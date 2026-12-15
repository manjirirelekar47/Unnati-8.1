"""Application settings loaded from environment variables."""

from __future__ import annotations

import logging
import os
import secrets
import sys
from dataclasses import dataclass, field
from pathlib import Path

_logger = logging.getLogger(__name__)
_INSECURE_DEFAULT_AUTH_SECRET = "unnati-local-dev-secret-change-in-prod"
_EPHEMERAL_RUNTIME_SECRET = secrets.token_urlsafe(48)


def _resolve_auth_secret() -> tuple[str, bool]:
    raw = (os.getenv("UNNATI_AUTH_SECRET") or os.getenv("AUTH_SECRET") or "").strip()
    if not raw or raw == _INSECURE_DEFAULT_AUTH_SECRET:
        return _EPHEMERAL_RUNTIME_SECRET, True
    return raw, False

try:
    from dotenv import load_dotenv

    if "pytest" not in sys.modules and not os.getenv("PYTEST_CURRENT_TEST"):
        _BACKEND_DOTENV = Path(__file__).resolve().parents[2] / ".env"
        if _BACKEND_DOTENV.is_file():
            load_dotenv(_BACKEND_DOTENV, override=False)
except Exception:
    pass


def _resolve_mock_mode() -> bool:
    raw = os.getenv("MOCK_MODE")
    if raw is None:
        raw = os.getenv("UNNATI_MOCK_MODE", "true")
    return raw.strip().lower() not in {"false", "0", "no"}


def _resolve_cors_origins() -> list[str]:
    raw = os.getenv("CORS_ORIGINS")
    if raw is None:
        raw = os.getenv("UNNATI_CORS_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000")
    origins: list[str] = ["http://localhost:3000"]
    for item in raw.split(","):
        cleaned = item.strip()
        if cleaned and cleaned not in origins:
            origins.append(cleaned)
    return origins


def _resolve_monitor_scheduler_enabled() -> bool:
    explicit = os.getenv("ENABLE_MONITOR_SCHEDULER")
    if explicit is None:
        explicit = os.getenv("UNNATI_MONITOR_SCHEDULER")
    if explicit is not None:
        return explicit.strip().lower() in {"1", "true", "yes", "on"}
    if os.getenv("PYTEST_CURRENT_TEST"):
        return False
    return True


def _resolve_monitor_interval_seconds() -> int:
    raw = os.getenv("MONITOR_INTERVAL_SECONDS", "1800")
    try:
        return max(10, int(raw))
    except ValueError:
        return 1800


def _resolve_sms_provider() -> str:
    explicit = os.getenv("SMS_PROVIDER", "").strip().lower()
    if explicit:
        return explicit
    if os.getenv("TWILIO_ACCOUNT_SID", "").strip() and os.getenv("TWILIO_AUTH_TOKEN", "").strip():
        if os.getenv("TWILIO_VERIFY_SERVICE_SID", "").strip() or os.getenv("TWILIO_FROM_NUMBER", "").strip():
            return "twilio"
    if os.getenv("MSG91_AUTH_KEY", "").strip() and os.getenv("MSG91_TEMPLATE_ID", "").strip():
        return "msg91"
    if os.getenv("FAST2SMS_API_KEY", "").strip():
        return "fast2sms"
    return "mock"


@dataclass(frozen=True)
class Settings:
    """Runtime configuration for the UNNATI FastAPI backend."""

    app_name: str = "UNNATI Agentic Order Platform API"
    app_version: str = "0.1.0"
    api_prefix: str = "/api"
    mock_mode: bool = field(default_factory=_resolve_mock_mode)
    database_url: str = field(default_factory=lambda: os.getenv("DATABASE_URL", "").strip())
    database_path: str = field(
        default_factory=lambda: os.getenv(
            "UNNATI_DB_PATH",
            str(Path(__file__).resolve().parents[3] / "database" / "unnati.db"),
        )
    )
    cors_origins: list[str] = field(default_factory=_resolve_cors_origins)
    monitor_scheduler_enabled: bool = field(
        default_factory=_resolve_monitor_scheduler_enabled
    )
    monitor_interval_seconds: int = field(
        default_factory=_resolve_monitor_interval_seconds
    )
    auth_secret: str = field(default_factory=lambda: _resolve_auth_secret()[0])
    auth_secret_is_ephemeral: bool = field(default_factory=lambda: _resolve_auth_secret()[1])
    sms_provider: str = field(default_factory=_resolve_sms_provider)
    twilio_account_sid: str = field(
        default_factory=lambda: os.getenv("TWILIO_ACCOUNT_SID", "").strip()
    )
    twilio_auth_token: str = field(
        default_factory=lambda: os.getenv("TWILIO_AUTH_TOKEN", "").strip()
    )
    twilio_from_number: str = field(
        default_factory=lambda: os.getenv("TWILIO_FROM_NUMBER", "").strip()
    )
    twilio_verify_service_sid: str = field(
        default_factory=lambda: os.getenv("TWILIO_VERIFY_SERVICE_SID", "").strip()
    )
    msg91_auth_key: str = field(
        default_factory=lambda: os.getenv("MSG91_AUTH_KEY", "").strip()
    )
    msg91_template_id: str = field(
        default_factory=lambda: os.getenv("MSG91_TEMPLATE_ID", "").strip()
    )
    fast2sms_api_key: str = field(
        default_factory=lambda: os.getenv("FAST2SMS_API_KEY", "").strip()
    )
    otp_app_domain: str = field(
        default_factory=lambda: os.getenv("OTP_APP_DOMAIN", "unnati-two.vercel.app").strip()
    )


def validate_runtime_security(settings: Settings) -> None:
    """Reject predictable default auth secrets when live mode runs in production."""
    if not settings.mock_mode and settings.auth_secret_is_ephemeral:
        env_name = (
            os.getenv("UNNATI_ENV")
            or os.getenv("ENVIRONMENT")
            or os.getenv("APP_ENV")
            or ""
        ).strip().lower()
        if env_name in {"prod", "production"}:
            raise RuntimeError(
                "UNNATI_AUTH_SECRET must be set to a strong custom secret when MOCK_MODE=false in production."
            )
        _logger.warning(
            "UNNATI_AUTH_SECRET is not configured while MOCK_MODE=false; using an ephemeral per-process CSPRNG key."
        )


def get_settings() -> Settings:
    """Return current application settings from environment variables."""
    return Settings()
