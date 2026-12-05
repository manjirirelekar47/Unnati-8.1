"""Application settings loaded from environment variables."""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path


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
    auth_secret: str = field(
        default_factory=lambda: os.getenv(
            "UNNATI_AUTH_SECRET",
            "unnati-local-dev-secret-change-in-prod",
        ).strip()
    )


def get_settings() -> Settings:
    """Return current application settings from environment variables."""
    return Settings()
