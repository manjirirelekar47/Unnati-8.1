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


@dataclass(frozen=True)
class Settings:
    """Runtime configuration for the UNNATI FastAPI backend."""

    app_name: str = "UNNATI Agentic Order Platform API"
    app_version: str = "0.1.0"
    api_prefix: str = "/api"
    mock_mode: bool = field(default_factory=_resolve_mock_mode)
    database_path: str = field(
        default_factory=lambda: os.getenv(
            "UNNATI_DB_PATH",
            str(Path(__file__).resolve().parents[3] / "database" / "unnati.db"),
        )
    )
    cors_origins: list[str] = field(
        default_factory=lambda: [
            origin.strip()
            for origin in os.getenv(
                "UNNATI_CORS_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000"
            ).split(",")
            if origin.strip()
        ]
    )


def get_settings() -> Settings:
    """Return current application settings from environment variables."""
    return Settings()
