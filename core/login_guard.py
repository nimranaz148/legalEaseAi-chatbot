"""
Brute-force protection for credential checks (password and 2FA codes).

Tracks failed attempts per key (e.g. "pwd:<email>", "2fa:<user_id>") in a
sliding window and locks the key once the limit is reached. State is held in
process memory: it protects a single API process. A multi-process or
multi-host deployment needs a shared store (e.g. Redis) behind this interface.
"""
import threading
import time
from collections import defaultdict, deque

from core.config import get_settings

_failures: dict[str, deque] = defaultdict(deque)
_lock = threading.Lock()


def _window_seconds() -> float:
    return get_settings().LOGIN_LOCKOUT_MINUTES * 60


def _prune(key: str, now: float) -> deque:
    window = _failures[key]
    horizon = _window_seconds()
    while window and now - window[0] > horizon:
        window.popleft()
    return window


def is_locked(key: str) -> bool:
    """True when the key has reached the failed-attempt limit inside the window."""
    limit = get_settings().LOGIN_MAX_FAILED_ATTEMPTS
    if limit <= 0:
        return False
    with _lock:
        return len(_prune(key, time.monotonic())) >= limit


def record_failure(key: str) -> None:
    with _lock:
        now = time.monotonic()
        _prune(key, now).append(now)


def reset(key: str) -> None:
    with _lock:
        _failures.pop(key, None)


def clear_all() -> None:
    """Test helper: forget every tracked key."""
    with _lock:
        _failures.clear()
