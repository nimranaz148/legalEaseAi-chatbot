"""
Knowledge Bases API Router for Legal Assistant.
Provides endpoints for per-user isolated knowledge bases:
- GET    /knowledge-bases          (List current user's collections)
- POST   /knowledge-bases          (Create a new named collection in Qdrant & DB)
- POST   /knowledge-bases/{id}/upload (Upload PDF into specific collection)
- GET    /knowledge-bases/{id}/chunks (Inspect chunks in specific collection)
- DELETE /knowledge-bases/{id}     (Permanently delete collection from Qdrant & DB)
100% Law-agnostic and enforces strict user isolation.
"""
import logging
from typing import Optional, List, Dict, Any
from fastapi import APIRouter, File, HTTPException, status, Depends, UploadFile, Header
from pydantic import BaseModel

from api.auth import get_current_user
from core.rbac_db import check_user_permission
from core.store import VectorStore
from core.user_docs import index_user_document, get_document_chunks
from core.user_db import (
    create_knowledge_base,
    get_user_knowledge_bases,
    get_knowledge_base_by_id,
    update_knowledge_base_counts,
    delete_knowledge_base,
)
from core.logs_db import log_kb_activity

logger = logging.getLogger(__name__)

kb_router = APIRouter()


def get_current_user_flexible(authorization: Optional[str] = Header(None)) -> Dict[str, Any]:
    """Require a valid access token; never fall back to a privileged account."""
    return get_current_user(authorization)


def require_knowledge_base_permission(user: Dict[str, Any], action: str) -> None:
    if not check_user_permission(user.get("role", "user"), "knowledge_base", action):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Access denied: knowledge_base {action} permission required.",
        )


class CreateKBRequest(BaseModel):
    display_name: str


class KnowledgeBaseResponse(BaseModel):
    id: str
    user_id: str
    collection_name: str
    display_name: str
    doc_count: int
    chunk_count: int
    created_at: str


@kb_router.get("", response_model=List[KnowledgeBaseResponse])
def list_knowledge_bases(current_user: Dict[str, Any] = Depends(get_current_user_flexible)):
    """Lists all knowledge bases owned exclusively by the authenticated user."""
    require_knowledge_base_permission(current_user, "view")
    user_id = current_user["id"]
    kbs = get_user_knowledge_bases(user_id)

    # Enrich with live Qdrant points count if available
    try:
        with VectorStore() as store:
            for kb in kbs:
                col_name = kb.get("collection_name")
                if col_name:
                    pts = store.get_collection_count(col_name)
                    if pts > 0 and pts != kb.get("chunk_count"):
                        kb["chunk_count"] = pts
                        update_knowledge_base_counts(kb["id"], kb.get("doc_count", 1), pts)
    except Exception as e:
        logger.debug("Notice enriching KB count from Qdrant: %s", e)

    return kbs


@kb_router.post("", response_model=KnowledgeBaseResponse)
def create_new_knowledge_base(
    payload: CreateKBRequest,
    current_user: Dict[str, Any] = Depends(get_current_user_flexible)
):
    """Creates a new dedicated collection in Docker Qdrant and records it in DB under user_id."""
    require_knowledge_base_permission(current_user, "insert")
    clean_name = payload.display_name.strip()
    if not clean_name:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Knowledge base name cannot be empty."
        )

    user_id = current_user["id"]

    # 1. Register in database
    kb_record = create_knowledge_base(user_id=user_id, display_name=clean_name)
    col_name = kb_record["collection_name"]

    # 2. Create collection in Qdrant
    try:
        with VectorStore(collection_name=col_name) as store:
            store.ensure_collection(col_name)
    except Exception as e:
        logger.error("Failed to create collection '%s' in Qdrant: %s", col_name, e)
        # Note: Record is created; Qdrant will retry on first document upload

    logger.info("Created user knowledge base '%s' (col: %s) for user %s", clean_name, col_name, user_id)
    log_kb_activity(
        kb_name=clean_name,
        action="CREATE_VAULT",
        details=f"Created isolated vault '{clean_name}' (collection: {col_name})",
        performed_by=current_user.get("email", "advocate"),
        kb_id=kb_record.get("id"),
    )
    return kb_record


@kb_router.post("/{kb_id}/upload")
async def upload_document_to_knowledge_base(
    kb_id: str,
    file: UploadFile = File(...),
    current_user: Dict[str, Any] = Depends(get_current_user_flexible)
):
    """Uploads, extracts, semantically chunks, and embeds a PDF into the specified collection."""
    require_knowledge_base_permission(current_user, "insert")
    user_id = current_user["id"]
    kb = get_knowledge_base_by_id(kb_id, user_id=user_id)
    if not kb:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Knowledge base not found or access denied."
        )

    content = await file.read()
    if len(content) == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file is empty."
        )

    col_name = kb["collection_name"]

    try:
        # Run extraction, OCR, chunking, and embedding into this collection
        doc_record = index_user_document(
            content_bytes=content,
            filename=file.filename,
            collection_name=col_name,
            owner_id=str(current_user["id"]),
        )

        # Update knowledge base stats
        new_doc_count = kb.get("doc_count", 0) + 1
        new_chunk_count = kb.get("chunk_count", 0) + doc_record.get("chunk_count", 0)
        updated_kb = update_knowledge_base_counts(kb_id, new_doc_count, new_chunk_count)

        log_kb_activity(
            kb_name=kb.get("display_name", "Vault"),
            action="UPLOAD_PDF",
            details=f"Indexed document '{file.filename}' (+{doc_record.get('chunk_count', 0)} chunks)",
            performed_by=current_user.get("email", "advocate"),
            kb_id=kb_id,
        )

        return {
            "success": True,
            "filename": file.filename,
            "chunk_count": doc_record.get("chunk_count", 0),
            "collection_name": col_name,
            "knowledge_base": updated_kb
        }
    except Exception as e:
        logger.exception("Error indexing document into KB %s: %s", kb_id, e)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to process and index document: {str(e)}"
        )


@kb_router.get("/{kb_id}/chunks")
def inspect_knowledge_base_chunks(
    kb_id: str,
    current_user: Dict[str, Any] = Depends(get_current_user_flexible)
):
    """Retrieves all vector chunks for this knowledge base from Qdrant."""
    require_knowledge_base_permission(current_user, "view")
    user_id = current_user["id"]
    kb = get_knowledge_base_by_id(kb_id, user_id=user_id)
    if not kb:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Knowledge base not found or access denied."
        )

    col_name = kb["collection_name"]
    chunks = get_document_chunks(doc_id=kb_id, collection_name=col_name)
    return {
        "knowledge_base_id": kb_id,
        "display_name": kb["display_name"],
        "collection_name": col_name,
        "total_chunks": len(chunks),
        "chunks": [c.model_dump() for c in chunks]
    }


@kb_router.delete("/{kb_id}")
def delete_user_knowledge_base(
    kb_id: str,
    current_user: Dict[str, Any] = Depends(get_current_user_flexible)
):
    """Permanently deletes the knowledge base from Qdrant vector engine and Supabase."""
    require_knowledge_base_permission(current_user, "delete")
    user_id = current_user["id"]
    deleted_kb = delete_knowledge_base(kb_id, user_id=user_id)
    if not deleted_kb:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Knowledge base not found or access denied."
        )

    col_name = deleted_kb.get("collection_name")
    if col_name:
        try:
            with VectorStore(collection_name=col_name) as store:
                store.delete_collection(col_name)
        except Exception as e:
            logger.warning("Error deleting collection %s from Qdrant: %s", col_name, e)

    log_kb_activity(
        kb_name=deleted_kb.get("display_name", "Vault"),
        action="DELETE_VAULT",
        details=f"Permanently purged collection '{col_name}' from Qdrant & DB",
        performed_by=current_user.get("email", "advocate"),
        kb_id=kb_id,
    )

    return {
        "success": True,
        "message": f"Knowledge base '{deleted_kb.get('display_name')}' deleted successfully."
    }
