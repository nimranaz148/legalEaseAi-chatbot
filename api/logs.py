"""
API Endpoints for Multi-Category Activity and Audit Logs.
Provides endpoints for:
1. Login / Logout Logs
2. User Detail Changing Logs
3. Knowledge Base Activity Logs
4. Role Management Activity Logs
Each with full JSON listing and direct CSV export.
"""
from typing import Dict, Any, List, Optional
from fastapi import APIRouter, Depends, Query
from fastapi.responses import Response
from pydantic import BaseModel

from api.auth import require_audit_log_access
from core.user_db import get_login_logs
from core.logs_db import (
    get_user_detail_logs,
    get_kb_logs,
    get_role_activity_logs,
    export_logs_to_csv_string,
)

logs_router = APIRouter(prefix="/logs", tags=["Activity Logs"])


# ================= Response Models =================

class LoginLogItem(BaseModel):
    id: str
    user_id: str
    email: str
    status: str
    ip_address: Optional[str] = None
    user_agent: Optional[str] = None
    login_time: str


class UserDetailLogItem(BaseModel):
    id: str
    user_id: str
    email: str
    field_name: str
    old_value: Optional[str] = None
    new_value: Optional[str] = None
    changed_by: str
    created_at: str


class KbLogItem(BaseModel):
    id: str
    kb_id: Optional[str] = None
    kb_name: str
    action: str
    details: Optional[str] = None
    performed_by: str
    created_at: str


class RoleLogItem(BaseModel):
    id: str
    role_id: Optional[str] = None
    role_name: str
    action: str
    details: Optional[str] = None
    performed_by: str
    created_at: str


# ================= 1. Login / Logout Logs =================

@logs_router.get("/login", response_model=List[LoginLogItem])
def get_login_activity_logs(
    limit: int = Query(100, ge=1, le=500),
    current_user: Dict[str, Any] = Depends(require_audit_log_access),
):
    """Returns login and logout audit trail logs."""
    logs = get_login_logs(limit=limit)
    return [
        LoginLogItem(
            id=str(l["id"]),
            user_id=str(l.get("user_id", "anonymous")),
            email=l.get("email", ""),
            status=l.get("status", "unknown"),
            ip_address=l.get("ip_address"),
            user_agent=l.get("user_agent"),
            login_time=str(l.get("login_time", "")),
        )
        for l in logs
    ]


@logs_router.get("/login/export-csv")
def export_login_csv(current_user: Dict[str, Any] = Depends(require_audit_log_access)):
    """Exports login and logout logs as CSV."""
    csv_content = export_logs_to_csv_string("login")
    return Response(
        content=csv_content,
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="login_logs.csv"'},
    )


# ================= 2. User Detail Changing Logs =================

@logs_router.get("/user-detail", response_model=List[UserDetailLogItem])
def get_user_detail_activity_logs(
    limit: int = Query(100, ge=1, le=500),
    current_user: Dict[str, Any] = Depends(require_audit_log_access),
):
    """Returns audit trail for user detail changes."""
    logs = get_user_detail_logs(limit=limit)
    return [
        UserDetailLogItem(
            id=str(l["id"]),
            user_id=str(l["user_id"]),
            email=str(l["email"]),
            field_name=str(l["field_name"]),
            old_value=l.get("old_value"),
            new_value=l.get("new_value"),
            changed_by=str(l["changed_by"]),
            created_at=str(l["created_at"]),
        )
        for l in logs
    ]


@logs_router.get("/user-detail/export-csv")
def export_user_detail_csv(current_user: Dict[str, Any] = Depends(require_audit_log_access)):
    """Exports user detail changing logs as CSV."""
    csv_content = export_logs_to_csv_string("user_detail")
    return Response(
        content=csv_content,
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="user_detail_logs.csv"'},
    )


# ================= 3. Knowledge Base Logs =================

@logs_router.get("/knowledge-base", response_model=List[KbLogItem])
def get_knowledge_base_activity_logs(
    limit: int = Query(100, ge=1, le=500),
    current_user: Dict[str, Any] = Depends(require_audit_log_access),
):
    """Returns audit trail for Knowledge Base activities."""
    logs = get_kb_logs(limit=limit)
    return [
        KbLogItem(
            id=str(l["id"]),
            kb_id=l.get("kb_id"),
            kb_name=str(l["kb_name"]),
            action=str(l["action"]),
            details=l.get("details"),
            performed_by=str(l["performed_by"]),
            created_at=str(l["created_at"]),
        )
        for l in logs
    ]


@logs_router.get("/knowledge-base/export-csv")
def export_knowledge_base_csv(current_user: Dict[str, Any] = Depends(require_audit_log_access)):
    """Exports knowledge base activity logs as CSV."""
    csv_content = export_logs_to_csv_string("knowledge_base")
    return Response(
        content=csv_content,
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="knowledge_base_logs.csv"'},
    )


# ================= 4. Role Management Logs =================

@logs_router.get("/role-management", response_model=List[RoleLogItem])
def get_role_activity_logs_endpoint(
    limit: int = Query(100, ge=1, le=500),
    current_user: Dict[str, Any] = Depends(require_audit_log_access),
):
    """Returns audit trail for Role Management and Permission Matrix changes."""
    logs = get_role_activity_logs(limit=limit)
    return [
        RoleLogItem(
            id=str(l["id"]),
            role_id=l.get("role_id"),
            role_name=str(l["role_name"]),
            action=str(l["action"]),
            details=l.get("details"),
            performed_by=str(l["performed_by"]),
            created_at=str(l["created_at"]),
        )
        for l in logs
    ]


@logs_router.get("/role-management/export-csv")
def export_role_management_csv(current_user: Dict[str, Any] = Depends(require_audit_log_access)):
    """Exports role management activity logs as CSV."""
    csv_content = export_logs_to_csv_string("role_management")
    return Response(
        content=csv_content,
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="role_management_logs.csv"'},
    )
