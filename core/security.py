"""
Security and JWT token management module for Legal Assistant.
Provides password hashing (bcrypt) and JWT access/refresh token issuing/decoding.
Law-agnostic and zero-dependency on external auth services.
"""
from datetime import datetime, timedelta, timezone
from typing import Optional, Dict, Any
import base64
import hashlib
import hmac
import secrets
import struct
import time
import urllib.parse
import bcrypt
import jwt
from core.config import get_settings


def hash_password(password: str) -> str:
    """Hashes a plaintext password using bcrypt."""
    salt = bcrypt.gensalt(rounds=12)
    pwd_bytes = password.encode("utf-8")
    hashed = bcrypt.hashpw(pwd_bytes, salt)
    return hashed.decode("utf-8")


def verify_password(plain_password: str, hashed_password: str) -> bool:
    """Verifies a plaintext password against a bcrypt hash."""
    try:
        return bcrypt.checkpw(
            plain_password.encode("utf-8"),
            hashed_password.encode("utf-8")
        )
    except Exception:
        return False


def create_access_token(data: Dict[str, Any], expires_delta: Optional[timedelta] = None) -> str:
    """
    Creates a signed JWT access token.
    Default expiry: 60 minutes.
    """
    settings = get_settings()
    to_encode = data.copy()
    now = datetime.now(timezone.utc)
    if expires_delta:
        expire = now + expires_delta
    else:
        expire = now + timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    
    to_encode.update({
        "exp": expire,
        "iat": now,
        "type": "access"
    })
    
    encoded_jwt = jwt.encode(
        to_encode,
        settings.JWT_SECRET,
        algorithm=settings.JWT_ALGORITHM
    )
    return encoded_jwt


def create_refresh_token(data: Dict[str, Any], expires_delta: Optional[timedelta] = None) -> str:
    """
    Creates a signed JWT refresh token.
    Default expiry: 30 days.
    """
    settings = get_settings()
    to_encode = data.copy()
    now = datetime.now(timezone.utc)
    if expires_delta:
        expire = now + expires_delta
    else:
        expire = now + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS)
    
    to_encode.update({
        "exp": expire,
        "iat": now,
        "type": "refresh"
    })
    
    encoded_jwt = jwt.encode(
        to_encode,
        settings.JWT_SECRET,
        algorithm=settings.JWT_ALGORITHM
    )
    return encoded_jwt


def decode_token(token: str) -> Dict[str, Any]:
    """
    Decodes and validates a JWT token.
    Raises jwt.PyJWTError if invalid or expired.
    """
    settings = get_settings()
    payload = jwt.decode(
        token,
        settings.JWT_SECRET,
        algorithms=[settings.JWT_ALGORITHM]
    )
    return payload


# ================= Two-Factor Authentication (TOTP RFC 6238) =================

def generate_totp_secret() -> str:
    """Generates standard base32 secret key (16 bytes = 26 base32 chars)."""
    return base64.b32encode(secrets.token_bytes(16)).decode("utf-8").replace("=", "")


def get_totp_token(secret: str, interval: int = 30) -> str:
    """Computes current 6-digit TOTP token according to RFC 6238."""
    # Ensure correct base32 padding
    clean_secret = secret.strip().upper()
    pad = len(clean_secret) % 8
    if pad != 0:
        clean_secret += "=" * (8 - pad)
    key = base64.b32decode(clean_secret, casefold=True)
    counter = int(time.time() // interval)
    msg = struct.pack(">Q", counter)
    h = hmac.new(key, msg, hashlib.sha1).digest()
    offset = h[19] & 0x0F
    truncated_hash = struct.unpack(">I", h[offset : offset + 4])[0] & 0x7FFFFFFF
    return str(truncated_hash % 1000000).zfill(6)


def verify_totp(secret: str, code: str, window: int = 1, interval: int = 30) -> bool:
    """Verifies a 6-digit TOTP code within a +/- window time steps."""
    clean_code = str(code).strip()
    if len(clean_code) != 6 or not clean_code.isdigit():
        return False

    clean_secret = secret.strip().upper()
    pad = len(clean_secret) % 8
    if pad != 0:
        clean_secret += "=" * (8 - pad)

    try:
        key = base64.b32decode(clean_secret, casefold=True)
    except Exception:
        return False

    current_step = int(time.time() // interval)
    for step in range(-window, window + 1):
        msg = struct.pack(">Q", current_step + step)
        h = hmac.new(key, msg, hashlib.sha1).digest()
        offset = h[19] & 0x0F
        truncated_hash = struct.unpack(">I", h[offset : offset + 4])[0] & 0x7FFFFFFF
        computed = str(truncated_hash % 1000000).zfill(6)
        if computed == clean_code:
            return True
    return False


def get_totp_uri(secret: str, email: str, issuer: str = "LegalEase AI") -> str:
    """Returns otpauth:// URI for QR code generation in Authenticator apps."""
    clean_secret = secret.strip().upper()
    encoded_issuer = urllib.parse.quote(issuer)
    encoded_email = urllib.parse.quote(email)
    return f"otpauth://totp/{encoded_issuer}:{encoded_email}?secret={clean_secret}&issuer={encoded_issuer}&algorithm=SHA1&digits=6&period=30"


def create_2fa_temp_token(user_id: str, email: str, secret: Optional[str] = None) -> str:
    """
    Creates a signed temporary JWT token for the 2FA verification step.
    Valid for 10 minutes only. Cannot be used to access protected API endpoints.

    The payload is signed, not encrypted: anyone holding the token can read it.
    Pass `secret` ONLY for first-time 2FA enrollment (the secret is shown to the
    user as a QR code anyway). Never pass an already-enrolled user's secret.
    """
    settings = get_settings()
    now = datetime.now(timezone.utc)
    expire = now + timedelta(minutes=10)
    payload = {
        "sub": user_id,
        "email": email,
        "type": "2fa_pending",
        "iat": now,
        "exp": expire,
    }
    if secret:
        payload["pending_secret"] = secret

    return jwt.encode(payload, settings.JWT_SECRET, algorithm=settings.JWT_ALGORITHM)


def decode_2fa_temp_token(temp_token: str) -> Dict[str, Any]:
    """Decodes and validates a temporary 2FA token."""
    settings = get_settings()
    payload = jwt.decode(temp_token, settings.JWT_SECRET, algorithms=[settings.JWT_ALGORITHM])
    if payload.get("type") != "2fa_pending":
        raise jwt.PyJWTError("Invalid token type. Expected 2fa_pending token.")
    return payload

