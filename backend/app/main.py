"""FastAPI application entrypoint, CORS config, and APScheduler monitor lifespan."""

from __future__ import annotations

import logging
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from typing import AsyncIterator

from apscheduler.schedulers.background import BackgroundScheduler
from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.agents import run_agent_workflow
from app.api.routes import router as api_router
from app.core.auth import RequestContext
from app.core.config import get_settings
from app.db.database import UnnatiDatabase, get_db
from app.schemas.api import HealthResponse

logger = logging.getLogger(__name__)


def run_scheduled_monitor_pass(db: UnnatiDatabase | None = None) -> int:
    """Execute one periodic Monitor agent scan across active SHG groups."""
    database = db or get_db()
    settings = get_settings()
    with database._lock:
        group_rows = database._conn.execute(
            "SELECT id, primary_language FROM groups ORDER BY created_at ASC"
        ).fetchall()

    scanned_groups = 0
    for row in group_rows:
        group_id = str(row["id"])
        language = str(row["primary_language"] or "en")
        ctx = RequestContext(
            user_id="unnati-monitor-scheduler",
            group_id=group_id,
            role="leader",
            is_mock_mode=settings.mock_mode,
        )
        try:
            run_agent_workflow(
                trigger_event="monitor_scan",
                ctx=ctx,
                language=language if language in {"en", "mr", "hi"} else "en",
                db=database,
            )
            scanned_groups += 1
        except Exception as exc:
            logger.warning(
                "Scheduled monitor scan failed for group %s: %s", group_id, exc
            )
    return scanned_groups


def create_app() -> FastAPI:
    """Create and configure the FastAPI application."""
    settings = get_settings()

    @asynccontextmanager
    async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
        current_settings = get_settings()
        scheduler: BackgroundScheduler | None = None
        if current_settings.monitor_scheduler_enabled:
            scheduler = BackgroundScheduler(timezone="UTC")
            scheduler.add_job(
                run_scheduled_monitor_pass,
                trigger="interval",
                seconds=current_settings.monitor_interval_seconds,
                id="unnati_periodic_monitor_scan",
                replace_existing=True,
            )
            scheduler.start()
            logger.info(
                "APScheduler monitor scan enabled (interval=%ss).",
                current_settings.monitor_interval_seconds,
            )
        try:
            yield
        finally:
            if scheduler is not None and scheduler.running:
                scheduler.shutdown(wait=False)

    app = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        lifespan=lifespan,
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
