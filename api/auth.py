"""
Authentication Router for Legal Assistant.
Provides endpoints for custom JWT authentication:
- POST /auth/register
- POST /auth/login
- POST /auth/refresh
- GET  /auth/me
- PUT  /auth/profile
Law-agnostic and fully independent of Supabase Auth service.
"""
from typing import Optional, Dict, Any, List, Union
from fastapi import APIRouter, HTTPException, status, Depends, Header, Request, Response
from pydantic import BaseModel
import jwt

from core.security import (
    hash_password,
    verify_password,
    create_access_token,
    create_refresh_token,
    decode_token,
    generate_totp_secret,
    verify_totp,
    get_totp_uri,
    create_2fa_temp_token,
    decode_2fa_temp_token,
)
from core.config import get_settings
from core.rbac_db import check_user_permission
from core.user_db import (
    get_user_by_email,
    get_user_by_id,
    create_user,
    update_user_profile,
    save_refresh_token,
    set_user_2fa,
    log_login_attempt,
    get_login_logs,
)
from core.logs_db import log_user_detail_change
from core import login_guard

auth_router = APIRouter()

ADMIN_ROLES = {"super_admin", "admin"}


def _too_many_attempts() -> HTTPException:
    minutes = get_settings().LOGIN_LOCKOUT_MINUTES
    return HTTPException(
        status_code=status.HTTP_429_TOO_MANY_REQUESTS,
        detail=f"Too many failed attempts. Try again in {minutes} minutes.",
    )


# ================= Pydantic Schemas =================

class UserProfile(BaseModel):
    id: str
    email: str
    full_name: str
    role: str
    bar_license_no: Optional[str] = None
    phone: Optional[str] = None
    organization: Optional[str] = None
    created_at: str
    updated_at: Optional[str] = None


class RegisterRequest(BaseModel):
    email: str
    password: str
    full_name: str
    bar_license_no: Optional[str] = None
    phone: Optional[str] = None
    organization: Optional[str] = None


class LoginRequest(BaseModel):
    email: str
    password: str
    code: Optional[str] = None


class LoginChallengeResponse(BaseModel):
    two_factor_required: bool = True
    is_setup: bool = False
    temp_token: str
    secret: Optional[str] = None
    totp_uri: Optional[str] = None
    user_id: str
    email: str


class TwoFactorVerifyRequest(BaseModel):
    temp_token: str
    code: str


class LoginLogResponse(BaseModel):
    id: str
    user_id: str
    email: str
    status: str
    ip_address: Optional[str] = None
    user_agent: Optional[str] = None
    login_time: str


class RefreshRequest(BaseModel):
    refresh_token: str


class AuthResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    user: UserProfile


class TokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"


class UpdateProfileRequest(BaseModel):
    full_name: Optional[str] = None
    bar_license_no: Optional[str] = None
    phone: Optional[str] = None
    organization: Optional[str] = None


# ================= Dependencies =================

def get_current_user(authorization: Optional[str] = Header(None)) -> Dict[str, Any]:
    """Extracts and validates JWT Bearer access token from Authorization header."""
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing or invalid Authorization header. Expected 'Bearer <token>'.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    token = authorization.split(" ")[1].strip()
    try:
        payload = decode_token(token)
        if payload.get("type") != "access":
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid token type. Expected access token.",
            )
        user_id = payload.get("sub")
        if not user_id:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Token subject missing.",
            )
    except jwt.ExpiredSignatureError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Access token has expired. Please refresh your token.",
        )
    except jwt.PyJWTError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Could not validate credentials.",
        )

    user = get_user_by_id(user_id)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found.",
        )
    return user


def get_optional_user(authorization: Optional[str] = Header(None)) -> Optional[Dict[str, Any]]:
    """Returns the authenticated user, or None for anonymous / invalid sessions.
    For public endpoints that show extra (owned) data to signed-in users."""
    if not authorization:
        return None
    try:
        return get_current_user(authorization)
    except HTTPException:
        return None


def is_admin_user(user: Optional[Dict[str, Any]]) -> bool:
    return bool(user) and (user.get("role") or "").strip().lower() in ADMIN_ROLES


def require_audit_log_access(current_user: Dict[str, Any] = Depends(get_current_user)) -> Dict[str, Any]:
    """Audit logs hold every user's email, IP and device: admins only, or a role
    granted both role_management and user_detail view (matches the admin UI)."""
    role = (current_user.get("role") or "user").strip().lower()
    if role in ADMIN_ROLES or (
        check_user_permission(role, "role_management", "view")
        and check_user_permission(role, "user_detail", "view")
    ):
        return current_user
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="Access denied: audit log access requires an administrator role.",
    )


def _format_user_profile(user: Dict[str, Any]) -> UserProfile:
    return UserProfile(
        id=str(user["id"]),
        email=user["email"],
        full_name=user["full_name"],
        role=user.get("role", "Advocate"),
        bar_license_no=user.get("bar_license_no") or None,
        phone=user.get("phone") or None,
        organization=user.get("organization") or None,
        created_at=str(user["created_at"]),
        updated_at=str(user.get("updated_at") or user["created_at"]),
    )


# ================= Route Handlers =================

@auth_router.post("/register", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
def register(request: RegisterRequest):
    """Registers a new user, hashes password, saves to Postgres DB, and issues JWT tokens."""
    clean_email = request.email.strip().lower()
    if not clean_email or "@" not in clean_email:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="A valid email address is required.",
        )
    if len(request.password) < 6:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Password must be at least 6 characters long.",
        )
    if not request.full_name.strip():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Full name is required.",
        )

    # Check if email is already registered
    existing = get_user_by_email(clean_email)
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email address already exists.",
        )

    # Hash password with bcrypt
    hashed_pwd = hash_password(request.password)

    # Create user in PostgreSQL
    created_user = create_user(
        email=clean_email,
        password_hash=hashed_pwd,
        full_name=request.full_name,
        role="user",
        bar_license_no=request.bar_license_no,
        phone=request.phone,
        organization=request.organization,
    )

    token_data = {
        "sub": str(created_user["id"]),
        "email": created_user["email"],
        "role": created_user["role"],
    }
    access_token = create_access_token(token_data)
    refresh_token = create_refresh_token(token_data)

    save_refresh_token(str(created_user["id"]), refresh_token)

    return AuthResponse(
        access_token=access_token,
        refresh_token=refresh_token,
        token_type="bearer",
        user=_format_user_profile(created_user),
    )


@auth_router.post("/login", response_model=Union[AuthResponse, LoginChallengeResponse])
def login(request: LoginRequest, req: Request):
    """Verifies credentials, logs attempt, and initiates mandatory 2FA challenge."""
    clean_email = request.email.strip().lower()
    if clean_email == "new_user":
        clean_email = "new_user@legalease.pk"
    client_ip = (req.headers.get("x-forwarded-for") or (req.client.host if req.client else "127.0.0.1")).split(",")[0]
    user_agent = req.headers.get("user-agent", "Browser")

    pwd_key = f"pwd:{clean_email}"
    if login_guard.is_locked(pwd_key):
        raise _too_many_attempts()

    user = get_user_by_email(clean_email)

    if not user or not verify_password(request.password, user.get("password_hash", "")):
        login_guard.record_failure(pwd_key)
        log_login_attempt(
            email=clean_email,
            status="failed",
            user_id=str(user["id"]) if user else None,
            ip_address=client_ip,
            user_agent=user_agent
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )

    login_guard.reset(pwd_key)
    user_id = str(user["id"])
    is_2fa_setup = bool(user.get("two_factor_enabled"))
    existing_secret = user.get("two_factor_secret")

    # Wireframe demo only: test_user skips 2FA when DEMO_MODE is enabled
    if get_settings().DEMO_MODE and user.get("role") == "test_user" and not is_2fa_setup:
        log_login_attempt(
            email=clean_email,
            status="success",
            user_id=user_id,
            ip_address=client_ip,
            user_agent=user_agent
        )
        token_data = {
            "sub": user_id,
            "email": user["email"],
            "role": user["role"],
        }
        access_token = create_access_token(token_data)
        refresh_token = create_refresh_token(token_data)
        save_refresh_token(user_id, refresh_token)
        return AuthResponse(
            access_token=access_token,
            refresh_token=refresh_token,
            token_type="bearer",
            user=_format_user_profile(user),
        )

    # If client supplied 2FA code directly in login (only valid once 2FA is enrolled)
    if request.code:
        if not (is_2fa_setup and existing_secret):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Two-factor authentication is not set up yet. Log in without a code to enroll.",
            )
        tfa_key = f"2fa:{user_id}"
        if login_guard.is_locked(tfa_key):
            raise _too_many_attempts()
        if not verify_totp(existing_secret, request.code):
            login_guard.record_failure(tfa_key)
            log_login_attempt(
                email=clean_email,
                status="2fa_code_failed",
                user_id=user_id,
                ip_address=client_ip,
                user_agent=user_agent
            )
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid or expired 2FA verification code.",
            )
        login_guard.reset(tfa_key)

        log_login_attempt(
            email=clean_email,
            status="success",
            user_id=user_id,
            ip_address=client_ip,
            user_agent=user_agent
        )
        token_data = {
            "sub": user_id,
            "email": user["email"],
            "role": user["role"],
        }
        access_token = create_access_token(token_data)
        refresh_token = create_refresh_token(token_data)
        save_refresh_token(user_id, refresh_token)
        return AuthResponse(
            access_token=access_token,
            refresh_token=refresh_token,
            token_type="bearer",
            user=_format_user_profile(user),
        )

    # Mandatory 2FA Flow: Return Challenge
    if is_2fa_setup and existing_secret:
        # Never embed an enrolled secret: the temp token is readable by the client.
        temp_token = create_2fa_temp_token(user_id, user["email"])
        log_login_attempt(
            email=clean_email,
            status="2fa_prompted",
            user_id=user_id,
            ip_address=client_ip,
            user_agent=user_agent
        )
        return LoginChallengeResponse(
            two_factor_required=True,
            is_setup=True,
            temp_token=temp_token,
            user_id=user_id,
            email=user["email"]
        )
    else:
        # First time setup
        new_secret = generate_totp_secret()
        totp_uri = get_totp_uri(new_secret, user["email"])
        temp_token = create_2fa_temp_token(user_id, user["email"], secret=new_secret)
        log_login_attempt(
            email=clean_email,
            status="2fa_setup_prompted",
            user_id=user_id,
            ip_address=client_ip,
            user_agent=user_agent
        )
        return LoginChallengeResponse(
            two_factor_required=True,
            is_setup=False,
            temp_token=temp_token,
            secret=new_secret,
            totp_uri=totp_uri,
            user_id=user_id,
            email=user["email"]
        )


@auth_router.post("/2fa/verify", response_model=AuthResponse)
def verify_two_factor(payload: TwoFactorVerifyRequest, req: Request):
    """Validates 6-digit TOTP code against temporary token, activates 2FA if new, and issues JWT tokens."""
    client_ip = (req.headers.get("x-forwarded-for") or (req.client.host if req.client else "127.0.0.1")).split(",")[0]
    user_agent = req.headers.get("user-agent", "Browser")

    try:
        token_payload = decode_2fa_temp_token(payload.temp_token)
    except jwt.PyJWTError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired 2FA session. Please log in again.",
        )

    user_id = token_payload.get("sub")
    email = token_payload.get("email")
    pending_secret = token_payload.get("pending_secret")

    user = get_user_by_id(user_id)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found."
        )

    # An enrolled user is always checked against the stored secret; a pending
    # secret from the token is only honoured during first-time enrollment.
    if user.get("two_factor_enabled") and user.get("two_factor_secret"):
        secret = user["two_factor_secret"]
    else:
        secret = pending_secret
    if not secret:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No 2FA secret found."
        )

    tfa_key = f"2fa:{user_id}"
    if login_guard.is_locked(tfa_key):
        raise _too_many_attempts()

    if not verify_totp(secret, payload.code):
        login_guard.record_failure(tfa_key)
        log_login_attempt(
            email=email,
            status="2fa_code_failed",
            user_id=user_id,
            ip_address=client_ip,
            user_agent=user_agent
        )
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired verification code. Please check your authenticator code."
        )

    login_guard.reset(tfa_key)

    # If not enabled yet, activate it now!
    if not user.get("two_factor_enabled"):
        set_user_2fa(user_id, secret, enabled=True)
        user["two_factor_enabled"] = True
        user["two_factor_secret"] = secret

    log_login_attempt(
        email=email,
        status="success",
        user_id=user_id,
        ip_address=client_ip,
        user_agent=user_agent
    )

    token_data = {
        "sub": user_id,
        "email": user["email"],
        "role": user["role"],
    }
    access_token = create_access_token(token_data)
    refresh_token = create_refresh_token(token_data)
    save_refresh_token(user_id, refresh_token)

    return AuthResponse(
        access_token=access_token,
        refresh_token=refresh_token,
        token_type="bearer",
        user=_format_user_profile(user),
    )


@auth_router.get("/logs", response_model=List[LoginLogResponse])
def get_system_login_logs(current_user: Dict[str, Any] = Depends(require_audit_log_access)):
    """Retrieves login history audit logs for the admin dashboard."""
    logs = get_login_logs(limit=100)
    return [
        LoginLogResponse(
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


@auth_router.get("/logs/export-csv")
def export_login_logs_csv(current_user: Dict[str, Any] = Depends(require_audit_log_access)):
    """Exports login logs as a standard CSV spreadsheet file."""
    logs = get_login_logs(limit=1000)
    lines = ["id,user_id,email,status,ip_address,user_agent,login_time"]
    for l in logs:
        ua_clean = (l.get("user_agent") or "").replace('"', '""')
        lines.append(
            f'"{l.get("id")}","{l.get("user_id")}","{l.get("email")}","{l.get("status")}","{l.get("ip_address")}","{ua_clean}","{l.get("login_time")}"'
        )
    csv_content = "\n".join(lines)
    return Response(
        content=csv_content,
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=login_logs.csv"}
    )



@auth_router.post("/refresh", response_model=TokenResponse)
def refresh_token_endpoint(request: RefreshRequest):
    """Validates refresh token and issues a new access token and refresh token."""
    try:
        payload = decode_token(request.refresh_token)
        if payload.get("type") != "refresh":
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid token type. Expected refresh token.",
            )
        user_id = payload.get("sub")
        if not user_id:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Token subject missing.",
            )
    except jwt.ExpiredSignatureError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Refresh token has expired. Please log in again.",
        )
    except jwt.PyJWTError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Could not validate refresh token.",
        )

    user = get_user_by_id(user_id)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found.",
        )

    # Check against stored refresh token
    if user.get("refresh_token") != request.refresh_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Refresh token has been revoked or invalidated.",
        )

    token_data = {
        "sub": str(user["id"]),
        "email": user["email"],
        "role": user["role"],
    }
    new_access_token = create_access_token(token_data)
    new_refresh_token = create_refresh_token(token_data)

    save_refresh_token(str(user["id"]), new_refresh_token)

    return TokenResponse(
        access_token=new_access_token,
        refresh_token=new_refresh_token,
        token_type="bearer",
    )


@auth_router.get("/me", response_model=UserProfile)
def get_me(current_user: Dict[str, Any] = Depends(get_current_user)):
    """Returns the authenticated user's profile."""
    return _format_user_profile(current_user)


@auth_router.post("/logout")
def logout_endpoint(req: Request, current_user: Dict[str, Any] = Depends(get_current_user)):
    """Logs user logout activity in the audit trail."""
    client_ip = (req.headers.get("x-forwarded-for") or (req.client.host if req.client else "127.0.0.1")).split(",")[0]
    user_agent = req.headers.get("user-agent", "Browser")
    log_login_attempt(
        email=current_user.get("email", ""),
        status="logout",
        user_id=str(current_user.get("id", "anonymous")),
        ip_address=client_ip,
        user_agent=user_agent,
    )
    return {"status": "success", "message": "Successfully logged out"}


@auth_router.put("/profile", response_model=UserProfile)
def update_profile(
    request: UpdateProfileRequest,
    current_user: Dict[str, Any] = Depends(get_current_user)
):
    """Updates profile details for the authenticated user in PostgreSQL."""
    if not check_user_permission(current_user.get("role", "user"), "user_detail", "edit"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: user_detail edit permission required.",
        )
    updates = {k: v for k, v in request.model_dump().items() if v is not None}
    
    # Audit trail: log changed fields
    for field, new_val in updates.items():
        old_val = current_user.get(field, "")
        if str(old_val) != str(new_val):
            log_user_detail_change(
                user_id=str(current_user["id"]),
                email=current_user.get("email", ""),
                field_name=field,
                old_val=str(old_val),
                new_val=str(new_val),
                changed_by=current_user.get("email", "self"),
            )

    updated_user = update_user_profile(str(current_user["id"]), updates)
    if not updated_user:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to update profile.",
        )
    return _format_user_profile(updated_user)
