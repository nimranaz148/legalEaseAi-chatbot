"""
HTTP helpers shared by the API routers: client IP resolution behind trusted
proxies, and size-limited upload reading.
"""
from fastapi import HTTPException, Request, UploadFile, status

from core.config import get_settings

_READ_CHUNK = 1024 * 1024


def _trusted_proxies() -> set[str]:
    return {p.strip() for p in get_settings().TRUSTED_PROXIES.split(",") if p.strip()}


def get_client_ip(request: Request) -> str:
    """The real client IP.

    X-Forwarded-For is client-controlled, so it is only honoured when the direct
    peer is a trusted proxy (by default the local Next.js server). The chain is
    walked right-to-left and the first hop that is not a trusted proxy wins, so
    a spoofed left-most entry cannot be used to pick an arbitrary IP.
    """
    peer = request.client.host if request.client else ""
    trusted = _trusted_proxies()
    if peer not in trusted:
        return peer or "unknown"
    hops = [h.strip() for h in request.headers.get("x-forwarded-for", "").split(",") if h.strip()]
    for hop in reversed(hops):
        if hop not in trusted:
            return hop
    return peer or "unknown"


async def read_upload_limited(file: UploadFile) -> bytes:
    """Reads an upload, rejecting it with 413 once it exceeds MAX_UPLOAD_MB,
    without buffering more than the limit (+1 chunk) in memory."""
    limit = get_settings().MAX_UPLOAD_MB * 1024 * 1024
    buf = bytearray()
    while True:
        chunk = await file.read(_READ_CHUNK)
        if not chunk:
            break
        buf.extend(chunk)
        if len(buf) > limit:
            raise HTTPException(
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                detail=f"File is too large. Maximum upload size is {get_settings().MAX_UPLOAD_MB} MB.",
            )
    return bytes(buf)


def is_quota_error(exc: Exception) -> bool:
    msg = str(exc).lower()
    return "429" in msg or "quota" in msg or "resource_exhausted" in msg


def error_response(exc: Exception, action: str, logger) -> HTTPException:
    """Maps an unexpected exception to a client-safe HTTPException.

    Internal details (stack messages, SQL, URLs, keys in error strings) are
    logged server-side only. ValueError is reserved for messages our own code
    writes for the user (e.g. "Uploaded file is empty.") and is passed through.
    """
    if isinstance(exc, HTTPException):
        return exc
    if is_quota_error(exc):
        return HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Gemini API rate limit reached. Please wait a moment and retry.",
        )
    if isinstance(exc, ValueError):
        return HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"{action}: {exc}")
    logger.exception("%s failed", action)
    return HTTPException(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        detail=f"{action}. Please try again later.",
    )
