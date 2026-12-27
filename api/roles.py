"""
FastAPI Router for Role Management and Permission Matrix (RBAC).
Provides endpoints for:
- GET    /roles
- POST   /roles
- PUT    /roles/{role_id}
- DELETE /roles/{role_id}
- GET    /roles/{role_id}/permissions
- PUT    /roles/{role_id}/permissions
"""
from typing import Optional, List, Dict, Any
from fastapi import APIRouter, HTTPException, status, Depends, Query, Header
from pydantic import BaseModel

from api.auth import get_current_user
from core.rbac_db import (
    get_all_roles,
    get_role_by_id,
    get_role_by_name,
    create_role,
    update_role,
    delete_role,
    get_role_permissions,
    update_role_permissions_batch,
    check_user_permission,
    get_system_permissions,
    update_system_permission,
)
from core.user_db import (
    get_user_by_id,
    get_all_users,
    update_user_role,
)
from core.logs_db import log_role_activity, log_user_detail_change
from core.revisions_db import PERMISSION_MATRIX, SYSTEM_PERMISSION, record_revision


def _matrix_snapshot(matrix: List[Dict[str, Any]]) -> Dict[str, Any]:
    keys = ("can_view", "can_insert", "can_edit", "can_delete")
    rows = [{"resource": m["resource"], **{k: bool(m.get(k, False)) for k in keys}} for m in matrix]
    return {"permissions": sorted(rows, key=lambda r: r["resource"])}

roles_router = APIRouter()


# ================= Flexible Auth Dependency =================
def get_current_user_flexible(authorization: Optional[str] = Header(None)) -> Dict[str, Any]:
    """Require a valid access token; never elevate anonymous or invalid sessions."""
    return get_current_user(authorization)



# ================= Pydantic Schemas =================
class RoleResponse(BaseModel):
    id: str
    name: str
    is_active: bool
    created_at: str
    updated_at: str


class CreateRoleRequest(BaseModel):
    name: str
    is_active: bool = True


class UpdateRoleRequest(BaseModel):
    is_active: Optional[bool] = None


class PermissionItem(BaseModel):
    resource: str
    can_view: bool = False
    can_insert: bool = False
    can_edit: bool = False
    can_delete: bool = False


class RolePermissionResponse(BaseModel):
    id: Optional[str] = None
    role_id: str
    resource: str
    can_view: bool
    can_insert: bool
    can_edit: bool
    can_delete: bool
    updated_at: str


class UpdatePermissionsBatchRequest(BaseModel):
    permissions: List[PermissionItem]


class AssignRoleRequest(BaseModel):
    role: str


class UserRoleSummary(BaseModel):
    id: str
    email: str
    full_name: str
    role: str
    created_at: str
    updated_at: Optional[str] = None


class SystemPermissionItem(BaseModel):
    resource: str
    is_enabled: bool


class UpdateSystemPermissionRequest(BaseModel):
    resource: str
    is_enabled: bool


# ================= Endpoints: Role Management & Assignment =================

@roles_router.get("/current-session", response_model=UserRoleSummary)
def get_current_session_role(current_user: Dict[str, Any] = Depends(get_current_user_flexible)):
    """Returns the currently authenticated user session, email, name, and assigned role."""
    return UserRoleSummary(
        id=str(current_user["id"]),
        email=current_user["email"],
        full_name=current_user["full_name"],
        role=current_user.get("role", "user"),
        created_at=str(current_user["created_at"]),
        updated_at=str(current_user.get("updated_at") or current_user["created_at"]),
    )


@roles_router.get("/my-permissions")
def get_my_permissions(current_user: Dict[str, Any] = Depends(get_current_user_flexible)):
    """Returns the current user's role and computed permissions across all 4 resources."""
    user_role = (current_user.get("role") or "user").strip().lower()
    is_super = user_role == "super_admin"

    role_obj = get_role_by_name(user_role)
    raw_perms = get_role_permissions(role_obj["id"]) if role_obj else []

    perm_map = {}
    for res in ["user_detail", "knowledge_base", "role_management", "permission_matrix"]:
        if is_super:
            perm_map[res] = {"can_view": True, "can_insert": True, "can_edit": True, "can_delete": True}
        else:
            p = next((x for x in raw_perms if x["resource"] == res), None)
            if p:
                perm_map[res] = {
                    "can_view": bool(p["can_view"]),
                    "can_insert": bool(p["can_insert"]),
                    "can_edit": bool(p["can_edit"]),
                    "can_delete": bool(p["can_delete"]),
                }
            else:
                perm_map[res] = {"can_view": False, "can_insert": False, "can_edit": False, "can_delete": False}

    return {
        "role": user_role,
        "is_super_admin": is_super,
        "permissions": perm_map,
    }



@roles_router.get("/users/list", response_model=List[UserRoleSummary])
def list_system_users(current_user: Dict[str, Any] = Depends(get_current_user_flexible)):
    """Lists the current account, or all accounts for authorized role managers."""
    user_role = (current_user.get("role") or "user").strip().lower()
    if not check_user_permission(user_role, "user_detail", "view"):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied: user detail view permission required.")

    if not check_user_permission(user_role, "role_management", "view"):
        return [
            UserRoleSummary(
                id=str(current_user["id"]),
                email=current_user["email"],
                full_name=current_user["full_name"],
                role=user_role,
                created_at=str(current_user["created_at"]),
                updated_at=str(current_user.get("updated_at") or current_user["created_at"]),
            )
        ]

    users = get_all_users()
    return [
        UserRoleSummary(
            id=str(u["id"]),
            email=u["email"],
            full_name=u["full_name"],
            role=u.get("role", "user"),
            created_at=str(u["created_at"]),
            updated_at=str(u.get("updated_at") or u["created_at"]),
        )
        for u in users
    ]


@roles_router.put("/users/{user_id}/assign-role", response_model=UserRoleSummary)
def assign_role_to_user(
    user_id: str,
    payload: AssignRoleRequest,
    current_user: Dict[str, Any] = Depends(get_current_user_flexible)
):
    """
    Assigns an RBAC role to a user.
    Validates that the target role exists and is active.
    Prevents assigning inactive roles.
    Enforces that only super_admin can grant super_admin privileges.
    """
    user_role = current_user.get("role", "user")
    if not check_user_permission(user_role, "role_management", "edit"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Access Denied: Role '{user_role}' cannot assign roles to users."
        )

    clean_role = payload.role.strip().lower().replace(" ", "_")
    if clean_role == "super_admin" and user_role != "super_admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access Denied: Only a 'super_admin' can grant 'super_admin' privileges."
        )

    target_user = get_user_by_id(user_id)
    if not target_user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Target user not found."
        )

    role_obj = get_role_by_name(clean_role)
    if not role_obj:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Role '{clean_role}' does not exist in the system."
        )

    if not role_obj.get("is_active", True):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Role '{clean_role}' is inactive and cannot be assigned to users."
        )

    updated = update_user_role(user_id, clean_role)
    if not updated:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to assign role to user."
        )

    # Audit trail
    log_role_activity(
        role_name=clean_role,
        action="ASSIGN_ROLE",
        details=f"Assigned role '{clean_role}' to user {target_user.get('email')}",
        performed_by=current_user.get("email", "admin"),
        role_id=str(role_obj.get("id", ""))
    )
    log_user_detail_change(
        user_id=user_id,
        email=target_user.get("email", ""),
        field_name="role",
        old_val=target_user.get("role", "user"),
        new_val=clean_role,
        changed_by=current_user.get("email", "admin"),
    )

    return UserRoleSummary(
        id=str(updated["id"]),
        email=updated["email"],
        full_name=updated["full_name"],
        role=updated["role"],
        created_at=str(updated["created_at"]),
        updated_at=str(updated.get("updated_at") or updated["created_at"]),
    )



@roles_router.get("", response_model=List[RoleResponse])
def list_roles(active_only: bool = Query(False, description="Filter for active roles only"), current_user: Dict[str, Any] = Depends(get_current_user_flexible)):
    """Lists all roles. If active_only=True, excludes inactive roles for Permission Matrix tabs."""
    user_role = current_user.get("role", "user")
    if active_only:
        if not check_user_permission(user_role, "permission_matrix", "view"):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied: permission_matrix view permission required.")
    elif not (
        check_user_permission(user_role, "role_management", "view")
        or check_user_permission(user_role, "role_management", "edit")
    ):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied: role_management view permission required.")
    return get_all_roles(active_only=active_only)


@roles_router.post("", response_model=RoleResponse, status_code=status.HTTP_201_CREATED)
def add_new_role(
    payload: CreateRoleRequest,
    current_user: Dict[str, Any] = Depends(get_current_user_flexible)
):
    """Creates a new role and initializes its permission matrix with all 4 resources."""
    user_role = current_user.get("role", "user")
    if not check_user_permission(user_role, "role_management", "insert"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Access Denied: Role '{user_role}' cannot create new roles. This action requires super_admin."
        )

    clean_name = payload.name.strip().lower().replace(" ", "_")
    if not clean_name:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Role name cannot be empty."
        )

    existing = get_role_by_name(clean_name)
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Role '{clean_name}' already exists."
        )

    new_role = create_role(name=clean_name, is_active=payload.is_active)
    log_role_activity(
        role_name=clean_name,
        action="CREATE_ROLE",
        details=f"Created new role '{clean_name}' (active: {payload.is_active})",
        performed_by=current_user.get("email", "admin"),
        role_id=str(new_role["id"])
    )
    return new_role


# ================= Endpoints: Permissions List (Enable / Disable) =================

@roles_router.get("/permissions-list", response_model=List[SystemPermissionItem])
def get_permissions_list_endpoint(current_user: Dict[str, Any] = Depends(get_current_user_flexible)):
    """Returns system-wide Enable/Disable status for all 4 resources (Permissions List view)."""
    return get_system_permissions()


@roles_router.put("/permissions-list", response_model=SystemPermissionItem)
def update_permission_item_endpoint(
    payload: UpdateSystemPermissionRequest,
    current_user: Dict[str, Any] = Depends(get_current_user_flexible)
):
    """Updates Enable/Disable status for a specific resource."""
    user_role = (current_user.get("role") or "user").strip().lower()
    if not (user_role == "super_admin" or check_user_permission(user_role, "permission_matrix", "edit")):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access Denied: Only super_admin or authorized users can toggle system permissions."
        )
    previous = {p["resource"]: bool(p["is_enabled"]) for p in get_system_permissions()}
    updated = update_system_permission(payload.resource, payload.is_enabled)
    if payload.resource in previous:
        record_revision(
            title=f"Resource '{payload.resource}' {'enabled' if payload.is_enabled else 'disabled'}",
            author=current_user.get("email", "admin"),
            target_type=SYSTEM_PERMISSION,
            target_id=payload.resource,
            before_state={"is_enabled": previous[payload.resource]},
            after_state={"is_enabled": bool(payload.is_enabled)},
        )
    log_role_activity(
        role_name="System",
        action="TOGGLE_RESOURCE",
        details=f"Resource '{payload.resource}' status set to {'Enabled' if payload.is_enabled else 'Disabled'}",
        performed_by=current_user.get("email", "admin")
    )
    return updated


@roles_router.put("/{role_id}", response_model=RoleResponse)
def modify_role(
    role_id: str,
    payload: UpdateRoleRequest,
    current_user: Dict[str, Any] = Depends(get_current_user_flexible)
):
    """Updates role name or active/inactive status."""
    user_role = current_user.get("role", "user")
    if not check_user_permission(user_role, "role_management", "edit"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Access Denied: Role '{user_role}' cannot modify role definitions. This action requires super_admin."
        )

    role = get_role_by_id(role_id)
    if not role:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Role not found."
        )

    updated = update_role(
        role_id=role_id,
        is_active=payload.is_active,
    )
    if not updated:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to update role."
        )
    log_role_activity(
        role_name=role["name"],
        action="UPDATE_ROLE",
        details=f"Updated role '{role['name']}' status to {'active' if payload.is_active else 'inactive'}",
        performed_by=current_user.get("email", "admin"),
        role_id=role_id
    )
    return updated


@roles_router.delete("/{role_id}")
def remove_role(
    role_id: str,
    current_user: Dict[str, Any] = Depends(get_current_user_flexible)
):
    """Deletes a role and its associated permissions. Prevents deleting super_admin."""
    user_role = current_user.get("role", "user")
    if not check_user_permission(user_role, "role_management", "delete"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Access Denied: Role '{user_role}' cannot delete roles. This action requires super_admin."
        )

    role = get_role_by_id(role_id)
    if not role:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Role not found."
        )

    if role["name"] == "super_admin":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="The 'super_admin' role is system critical and cannot be deleted."
        )

    assigned_users = [u for u in get_all_users() if (u.get("role") or "").strip().lower() == role["name"]]
    if assigned_users:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Cannot delete a role assigned to users. Reassign those users first.")

    success = delete_role(role_id)
    if not success:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to delete role."
        )

    log_role_activity(
        role_name=role["name"],
        action="DELETE_ROLE",
        details=f"Deleted role '{role['name']}'",
        performed_by=current_user.get("email", "admin"),
        role_id=role_id
    )

    return {"success": True, "message": f"Role '{role['name']}' deleted successfully."}



# ================= Endpoints: Permission Matrix =================

@roles_router.get("/{role_id}/permissions", response_model=List[RolePermissionResponse])
def get_permissions_for_role(role_id: str, current_user: Dict[str, Any] = Depends(get_current_user_flexible)):
    """Retrieves 4-resource permission matrix for the specified role."""
    if not check_user_permission(current_user.get("role", "user"), "permission_matrix", "view"):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied: permission matrix view permission required.")
    role = get_role_by_id(role_id)
    if not role:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Role not found."
        )

    matrix = get_role_permissions(role_id)
    return matrix


@roles_router.put("/{role_id}/permissions", response_model=List[RolePermissionResponse])
def update_permissions_for_role(
    role_id: str,
    payload: UpdatePermissionsBatchRequest,
    current_user: Dict[str, Any] = Depends(get_current_user_flexible)
):
    """Updates the 4-resource permission matrix for the specified role."""
    user_role = current_user.get("role", "user")
    if not check_user_permission(user_role, "permission_matrix", "edit"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Access Denied: Role '{user_role}' cannot modify the permission matrix. Only super_admin can configure permissions."
        )

    role = get_role_by_id(role_id)
    if not role:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Role not found."
        )

    before = _matrix_snapshot(get_role_permissions(role_id))
    updated_matrix = update_role_permissions_batch(
        role_id=role_id,
        permissions=[p.model_dump() for p in payload.permissions]
    )
    record_revision(
        title=f"Permission matrix updated for role '{role['name']}'",
        author=current_user.get("email", "admin"),
        target_type=PERMISSION_MATRIX,
        target_id=role_id,
        before_state=before,
        after_state=_matrix_snapshot(get_role_permissions(role_id)),
        description=f"Changed resource permissions of role '{role['name']}'.",
    )
    log_role_activity(
        role_name=role["name"],
        action="UPDATE_PERMISSIONS",
        details=f"Updated 4-resource permissions matrix for role '{role['name']}'",
        performed_by=current_user.get("email", "admin"),
        role_id=role_id
    )
    return updated_matrix



