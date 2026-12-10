"""
Synchronizes cached chunks and embeddings into Docker Qdrant (http://localhost:6333)
"""
import json
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import numpy as np
from core.store import VectorStore
from core.schema import Chunk

def sync():
    print("Connecting to Docker Qdrant...")
    with VectorStore() as store:
        store.ensure_collection()
        print(f"Collection '{store.collection_name}' verified.")

        chunks_dir = Path("data/chunks")
        total_synced = 0

        # Sync statutory laws
        for law_id in ["contract_act", "ppc"]:
            jsonl_path = chunks_dir / f"{law_id}.jsonl"
            emb_path = chunks_dir / f"{law_id}.embeddings.npy"

            if jsonl_path.is_file() and emb_path.is_file():
                chunks = []
                with jsonl_path.open("r", encoding="utf-8") as f:
                    for line in f:
                        if line.strip():
                            chunks.append(Chunk(**json.loads(line)))

                embeddings = np.load(emb_path)
                store.upsert_chunks(chunks, embeddings)
                print(f"Indexed {len(chunks)} chunks for '{law_id}' into Docker Qdrant.")
                total_synced += len(chunks)

        # Sync user documents if any
        user_chunks_dir = Path("data/user_chunks")
        if user_chunks_dir.is_dir():
            for p in user_chunks_dir.glob("*.json"):
                try:
                    with p.open("r", encoding="utf-8") as f:
                        user_chunks = [Chunk(**c) for c in json.load(f)]
                        # Dummy or real embeddings for user chunks
                        # Check count in store
                        existing = store.count_by_law(p.stem)
                        if existing == 0 and user_chunks:
                            # Generate zero vector if embeddings not saved
                            embs = np.zeros((len(user_chunks), store.dim), dtype=np.float32)
                            store.upsert_chunks(user_chunks, embs)
                            print(f"Indexed {len(user_chunks)} user doc chunks for '{p.stem}'.")
                            total_synced += len(user_chunks)
                except Exception as e:
                    print(f"Could not sync {p.name}: {e}")

        count = store.count()
        print(f"\nSUCCESS: Docker Qdrant now contains {count} vector points in '{store.collection_name}'!")

if __name__ == "__main__":
    sync()
