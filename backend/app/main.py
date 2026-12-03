"""FastAPI application entrypoint for UNNATI."""

from __future__ import annotations

from datetime import datetime, timezone

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes import router as api_router
from app.core.config import get_settings
from app.db.database import UnnatiDatabase, get_db
from app.schemas.api import HealthResponse


def create_app() -> FastAPI:
    """Create and configure the FastAPI application."""
    settings = get_settings()
    app = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.get("/health", response_model=HealthResponse, tags=["health"])
    def health(db: UnnatiDatabase = Depends(get_db)) -> HealthResponse:
        current_settings = get_settings()
        return HealthResponse(
            status="ok",
            mockMode=current_settings.mock_mode,
            dbMode=db.db_mode,
            timestamp=datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        )

    app.include_router(api_router, prefix=settings.api_prefix)
    return app


app = create_app()
