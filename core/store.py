"""
Qdrant Local Disk Vector Store Integration.
Enforces deterministic UUID5 point IDs, cosine distance, and metadata payload indexing.
"""
import logging
from pathlib import Path
import time
from typing import Optional
import uuid
import numpy as np
from qdrant_client import QdrantClient
from qdrant_client.http import models
from core.config import get_settings
from core.schema import Chunk

logger = logging.getLogger(__name__)


def get_point_uuid(chunk_id: str) -> str:
    """Computes deterministic UUID5 for a chunk ID."""
    return str(uuid.uuid5(uuid.NAMESPACE_DNS, chunk_id))


class VectorStore:
    def __init__(self, qdrant_path: Optional[str] = None, collection_name: Optional[str] = None):
        settings = get_settings()
        self.path = qdrant_path or settings.QDRANT_PATH
        self.collection_name = collection_name or settings.COLLECTION_NAME
        self.dim = settings.EMBED_DIM
        self.client = None

        # 1. An explicit QDRANT_URL is the source of truth: if it is down we fail
        #    loudly instead of silently serving (or indexing into) a different,
        #    local copy. Without QDRANT_URL, a dev server on localhost:6333 is
        #    used when reachable, else local disk mode.
        explicit = bool(settings.QDRANT_URL)
        target_url = settings.QDRANT_URL or "http://localhost:6333"
        try:
            candidate = QdrantClient(
                url=target_url,
                api_key=settings.QDRANT_API_KEY or None,
                timeout=5 if explicit else 1.5
            )
            # Active ping to verify port is actually listening and healthy
            candidate.get_collections()
            self.client = candidate
            return
        except Exception as e:
            if explicit:
                raise RuntimeError(f"Qdrant server at QDRANT_URL is unreachable: {e}") from e
            logger.info("No Qdrant server at %s (%s); using local disk mode.", target_url, e)

        # 2. Fallback to local disk mode (qdrant_data/)
        Path(self.path).mkdir(parents=True, exist_ok=True)
        last_err = None
        for attempt in range(4):
            try:
                self.client = QdrantClient(path=self.path)
                break
            except Exception as e:
                last_err = e
                time.sleep(0.25 * (attempt + 1))
        
        if self.client is None:
            raise RuntimeError(
                f"Failed to open Qdrant in local disk mode at '{self.path}': {last_err}. "
                "Notice: Local mode holds a file lock. Stop the FastAPI server or any running ingest processes."
            )

    def close(self):
        if hasattr(self, "client") and self.client:
            self.client.close()

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc_val, exc_tb):
        self.close()

    def ensure_collection(self, collection_name: Optional[str] = None):
        """Creates collection if not present; validates dimensions if existing."""
        target_col = collection_name or self.collection_name
        collections = self.client.get_collections().collections
        exists = any(c.name == target_col for c in collections)

        if exists:
            info = self.client.get_collection(target_col)
            current_dim = info.config.params.vectors.size
            if current_dim != self.dim:
                raise ValueError(
                    f"Qdrant collection '{target_col}' has dimension {current_dim}, "
                    f"but EMBED_DIM is configured as {self.dim}. Never mix vector dimensions."
                )
            return

        logger.info("Creating Qdrant collection '%s' (dim=%d, Cosine)...", target_col, self.dim)
        self.client.create_collection(
            collection_name=target_col,
            vectors_config=models.VectorParams(size=self.dim, distance=models.Distance.COSINE)
        )

        # Create payload indexes for fast filtering
        try:
            self.client.create_payload_index(
                collection_name=target_col,
                field_name="law_id",
                field_schema=models.PayloadSchemaType.KEYWORD
            )
            self.client.create_payload_index(
                collection_name=target_col,
                field_name="section",
                field_schema=models.PayloadSchemaType.KEYWORD
            )
            self.client.create_payload_index(
                collection_name=target_col,
                field_name="status",
                field_schema=models.PayloadSchemaType.KEYWORD
            )
        except Exception as e:
            logger.debug("Payload index creation notice: %s", e)

    def upsert_chunks(self, chunks: list[Chunk], embeddings: np.ndarray, collection_name: Optional[str] = None):
        """Upserts chunks with deterministic UUID5 IDs and vector payloads."""
        if not chunks:
            return
        if len(chunks) != len(embeddings):
            # zip() would silently pair vectors with the wrong chunks.
            raise ValueError(f"{len(chunks)} chunks but {len(embeddings)} embeddings; refusing to upsert misaligned vectors.")

        target_col = collection_name or self.collection_name
        self.ensure_collection(target_col)
        points = []
        for chunk, vector in zip(chunks, embeddings):
            p_id = get_point_uuid(chunk.id)
            payload = chunk.model_dump()
            points.append(
                models.PointStruct(
                    id=p_id,
                    vector=vector.tolist(),
                    payload=payload
                )
            )

        # Upsert in batches of 100
        batch_size = 100
        for i in range(0, len(points), batch_size):
            batch = points[i:i + batch_size]
            self.client.upsert(collection_name=target_col, points=batch)

        logger.info("Upserted %d points into '%s'", len(points), target_col)

    def delete_collection(self, collection_name: str) -> bool:
        """Permanently deletes a collection from Qdrant."""
        try:
            collections = self.client.get_collections().collections
            if any(c.name == collection_name for c in collections):
                self.client.delete_collection(collection_name=collection_name)
                logger.info("Deleted Qdrant collection '%s'", collection_name)
                return True
        except Exception as e:
            logger.warning("Could not delete collection %s from Qdrant: %s", collection_name, e)
        return False

    def get_collection_chunks(self, collection_name: str, limit: int = 200) -> list[Chunk]:
        """Retrieves all chunks from a specific collection in Qdrant."""
        try:
            self.ensure_collection(collection_name)
            res, _ = self.client.scroll(
                collection_name=collection_name,
                limit=limit,
                with_payload=True,
                with_vectors=False
            )
            return [Chunk(**p.payload) for p in res if p.payload]
        except Exception as e:
            logger.warning("Error scrolling chunks from collection %s: %s", collection_name, e)
            return []

    def get_collection_count(self, collection_name: str) -> int:
        """Returns total vector count for a specific collection."""
        try:
            self.ensure_collection(collection_name)
            info = self.client.get_collection(collection_name)
            return info.points_count or 0
        except Exception:
            return 0

    def search(
        self,
        query_vector: list[float],
        top_k: int = 5,
        law_ids: Optional[list[str]] = None,
        min_score: float = 0.45
    ) -> list[tuple[Chunk, float]]:
        """Vector similarity search filtered by law_id and status=active."""
        self.ensure_collection()

        must_conditions: list[models.Condition] = [
            models.FieldCondition(key="status", match=models.MatchValue(value="active"))
        ]

        if law_ids:
            must_conditions.append(
                models.FieldCondition(
                    key="law_id",
                    match=models.MatchAny(any=law_ids) if len(law_ids) > 1 else models.MatchValue(value=law_ids[0])
                )
            )

        filter_query = models.Filter(must=must_conditions)

        results = []
        if hasattr(self.client, "query_points"):
            res = self.client.query_points(
                collection_name=self.collection_name,
                query=query_vector,
                limit=top_k,
                query_filter=filter_query,
                score_threshold=min_score
            )
            for hit in res.points:
                chunk = Chunk(**hit.payload)
                results.append((chunk, hit.score))
        else:
            res = self.client.search(
                collection_name=self.collection_name,
                query_vector=query_vector,
                limit=top_k,
                query_filter=filter_query,
                score_threshold=min_score
            )
            for hit in res:
                chunk = Chunk(**hit.payload)
                results.append((chunk, hit.score))
        return results

    def get_chunk(self, law_id: str, section: str) -> Optional[Chunk]:
        """Fetch a specific chunk by law_id and section number."""
        self.ensure_collection()
        res = self.client.scroll(
            collection_name=self.collection_name,
            scroll_filter=models.Filter(
                must=[
                    models.FieldCondition(key="law_id", match=models.MatchValue(value=law_id)),
                    models.FieldCondition(key="section", match=models.MatchValue(value=section))
                ]
            ),
            limit=1
        )
        points, _ = res
        if points:
            return Chunk(**points[0].payload)
        return None

    def get_chunks_by_law(self, law_id: str, limit: int = 150) -> list[Chunk]:
        """Retrieves all chunk payloads associated with a specific law_id or user document."""
        self.ensure_collection()
        try:
            res, _ = self.client.scroll(
                collection_name=self.collection_name,
                scroll_filter=models.Filter(
                    must=[models.FieldCondition(key="law_id", match=models.MatchValue(value=law_id))]
                ),
                limit=limit,
                with_payload=True,
                with_vectors=False
            )
            return [Chunk(**p.payload) for p in res if p.payload]
        except Exception as e:
            logger.warning("Error fetching chunks for law_id %s: %s", law_id, e)
            return []

    def delete_stale_points(self, law_id: str, keep_chunk_ids: set[str]) -> int:
        """Deletes this law's points whose chunk id is not in keep_chunk_ids
        (chunks that no longer exist after re-chunking). Returns how many."""
        self.ensure_collection()
        keep = {get_point_uuid(cid) for cid in keep_chunk_ids}
        law_filter = models.Filter(
            must=[models.FieldCondition(key="law_id", match=models.MatchValue(value=law_id))]
        )
        stale: list = []
        offset = None
        while True:
            points, offset = self.client.scroll(
                collection_name=self.collection_name,
                scroll_filter=law_filter,
                limit=256,
                offset=offset,
                with_payload=False,
                with_vectors=False,
            )
            stale.extend(p.id for p in points if str(p.id) not in keep)
            if offset is None:
                break
        if stale:
            self.client.delete(
                collection_name=self.collection_name,
                points_selector=models.PointIdsList(points=stale),
            )
        return len(stale)

    def delete_by_law(self, law_id: str) -> int:
        """Deletes all points associated with a specific law_id."""
        self.ensure_collection()
        self.client.delete(
            collection_name=self.collection_name,
            points_selector=models.Filter(
                must=[models.FieldCondition(key="law_id", match=models.MatchValue(value=law_id))]
            )
        )
        return 1

    def count_by_law(self, law_id: str) -> int:
        """Counts points for a specific law_id."""
        try:
            self.ensure_collection()
            res = self.client.count(
                collection_name=self.collection_name,
                count_filter=models.Filter(
                    must=[models.FieldCondition(key="law_id", match=models.MatchValue(value=law_id))]
                ),
                exact=True
            )
            return res.count
        except Exception:
            return 0
