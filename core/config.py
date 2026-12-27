from pathlib import Path
from typing import Optional
import yaml
from pydantic_settings import BaseSettings, SettingsConfigDict
from core.schema import LawConfig


class Settings(BaseSettings):
    GEMINI_API_KEY: str = ""
    GEMINI_LLM_MODEL: str = "gemini-2.5-flash"
    GEMINI_EMBED_MODEL: str = "gemini-embedding-001"
    EMBED_DIM: int = 768
    QDRANT_PATH: str = "qdrant_data"
    QDRANT_URL: str = ""
    QDRANT_API_KEY: str = ""
    COLLECTION_NAME: str = "legal_docs"
    API_URL: str = "http://127.0.0.1:8000"
    TOP_K: int = 5
    MIN_SCORE: float = 0.45
    OCR_PROVIDER: str = "gemini_vision"
    DISCLAIMER_TEXT: str = "Yeh sirf maloomati hai, qanooni mashwara nahi. This is general information, not legal advice."
    NO_DATA_TEXT: str = "Is bare mein mere paas data nahi hai. I do not have data on this in the loaded laws."
    SUPABASE_URL: str = ""
    SUPABASE_SECRET_KEY: str = ""
    SUPABASE_PUBLISHABLE_KEY: str = ""
    DATABASE_URL: Optional[str] = None
    # Source of truth for users, roles, permissions and audit logs:
    # 'auto' = Supabase when SUPABASE_URL + SUPABASE_SECRET_KEY are set, else SQLite;
    # 'sqlite' / 'supabase' force one. Supabase errors return HTTP 503 and never
    # fall back to SQLite (which let the two stores diverge).
    DATABASE_BACKEND: str = "auto"
    # Must be set in .env for any shared/deployed environment. If empty, an
    # ephemeral random secret is generated per process (tokens die on restart).
    JWT_SECRET: str = ""
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60
    REFRESH_TOKEN_EXPIRE_DAYS: int = 30
    # Comma-separated list of browser origins allowed to call the API.
    CORS_ORIGINS: str = "http://localhost:3000,http://127.0.0.1:3000"
    # Wireframe demo: seeds the 'new_user' account and lets role 'test_user'
    # skip 2FA. Never enable outside local demos.
    DEMO_MODE: bool = False
    # Per-IP limit for the public LLM-backed endpoints (/summarize, /draft).
    PUBLIC_LLM_RATE_LIMIT_PER_MINUTE: int = 10
    # Brute-force protection: failed password / 2FA attempts allowed per
    # account inside the lockout window before further attempts get HTTP 429.
    LOGIN_MAX_FAILED_ATTEMPTS: int = 5
    LOGIN_LOCKOUT_MINUTES: int = 15
    # Peers whose X-Forwarded-For header is trusted (comma-separated IPs).
    # Default: the local Next.js server that proxies /api/backend/*.
    TRUSTED_PROXIES: str = "127.0.0.1,::1"
    # Largest accepted upload (PDF / image / text) in megabytes.
    MAX_UPLOAD_MB: int = 20

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore"
    )


_settings: Optional[Settings] = None


def get_settings() -> Settings:
    global _settings
    if _settings is None:
        _settings = Settings()
        if not _settings.JWT_SECRET:
            import secrets
            import warnings

            warnings.warn(
                "JWT_SECRET is not set; using an ephemeral random secret. "
                "All tokens will be invalidated on restart. Set JWT_SECRET in .env.",
                stacklevel=2,
            )
            _settings.JWT_SECRET = secrets.token_urlsafe(48)
    return _settings


def load_laws(yaml_path: str = "laws.yaml") -> dict[str, LawConfig]:
    path = Path(yaml_path)
    if not path.is_file():
        raise FileNotFoundError(f"Law registry configuration file not found: {yaml_path}")

    with path.open("r", encoding="utf-8") as f:
        data = yaml.safe_load(f)

    if not isinstance(data, dict):
        raise ValueError(f"Invalid format in {yaml_path}: expected root mapping of law definitions.")

    laws: dict[str, LawConfig] = {}
    errors: list[str] = []

    for law_id, raw_cfg in data.items():
        if not isinstance(raw_cfg, dict):
            errors.append(f"Law '{law_id}' definition must be a dictionary.")
            continue
        try:
            laws[law_id] = LawConfig(**raw_cfg)
        except Exception as e:
            errors.append(f"Validation failed for law '{law_id}': {e}")

    if errors:
        raise ValueError("Configuration errors found in law registry:\n" + "\n".join(f" - {err}" for err in errors))

    return laws


def get_enabled_laws(yaml_path: str = "laws.yaml") -> dict[str, LawConfig]:
    all_laws = load_laws(yaml_path)
    return {law_id: cfg for law_id, cfg in all_laws.items() if cfg.enabled}
