"""
API Endpoints for Revisions Registry and Interactive Diff View / Rollback.
Enables inspection of system configuration changes, visual diffs,
and one-click 'reverse' rollback action.
"""
from typing import Dict, Any, List, Optional
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel

from api.auth import ADMIN_ROLES, get_current_user
from core.rbac_db import check_user_permission
from core.revisions_db import (
    get_all_revisions,
    compute_revision_diff,
    reverse_revision,
)

revisions_router = APIRouter(prefix="/revisions", tags=["Revisions & Diff"])


def _role(user: Dict[str, Any]) -> str:
    return (user.get("role") or "user").strip().lower()


def require_revision_view(current_user: Dict[str, Any] = Depends(get_current_user)) -> Dict[str, Any]:
    role = _role(current_user)
    if role in ADMIN_ROLES or check_user_permission(role, "role_management", "view"):
        return current_user
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="Access denied: revision history requires an administrator role.",
    )


def require_revision_reverse(current_user: Dict[str, Any] = Depends(get_current_user)) -> Dict[str, Any]:
    role = _role(current_user)
    if role == "super_admin" or check_user_permission(role, "role_management", "edit"):
        return current_user
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="Access denied: reversing a revision requires role_management edit permission.",
    )


# ================= Response Models =================

class RevisionListItem(BaseModel):
    id: str
    title: str
    description: Optional[str] = None
    author: str
    target_type: str
    target_id: Optional[str] = None
    is_reversed: bool
    reversed_at: Optional[str] = None
    reversed_by: Optional[str] = None
    created_at: str


class DiffLine(BaseModel):
    type: str  # 'header', 'range', 'added', 'removed', 'unchanged'
    text: str


class RevisionDiffResponse(BaseModel):
    revision_id: str
    title: str
    description: Optional[str] = None
    author: str
    target_type: str
    created_at: str
    is_reversed: bool
    reversed_at: Optional[str] = None
    reversed_by: Optional[str] = None
    before_state: Dict[str, Any]
    after_state: Dict[str, Any]
    diff_lines: List[DiffLine]


class ReverseResponse(BaseModel):
    success: bool
    message: str
    revision: Optional[Dict[str, Any]] = None


# ================= Endpoints =================

@revisions_router.get("", response_model=List[RevisionListItem])
def list_revisions(current_user: Dict[str, Any] = Depends(require_revision_view)):
    """Returns list of all recorded revisions with status and timestamp."""
    return get_all_revisions()


@revisions_router.get("/{revision_id}/diff", response_model=RevisionDiffResponse)
def get_diff(revision_id: str, current_user: Dict[str, Any] = Depends(require_revision_view)):
    """Computes structured line-by-line diff between revision's before and after states."""
    diff_data = compute_revision_diff(revision_id)
    if not diff_data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Revision {revision_id} not found."
        )
    return diff_data


@revisions_router.post("/{revision_id}/reverse", response_model=ReverseResponse)
def reverse_revision_endpoint(revision_id: str, current_user: Dict[str, Any] = Depends(require_revision_reverse)):
    """Executes rollback on revision and marks it reversed."""
    user_email = current_user.get("email", "admin")
    res = reverse_revision(revision_id, reversed_by=user_email)
    if not res.get("success"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=res.get("message", "Rollback failed.")
        )
    return res
