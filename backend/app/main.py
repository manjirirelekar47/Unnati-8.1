"""FastAPI application entrypoint, CORS config, and APScheduler monitor lifespan."""

from __future__ import annotations

import logging
import os
import threading
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from typing import AsyncIterator

from apscheduler.schedulers.background import BackgroundScheduler
from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.agents import run_agent_workflow
from app.agents.tools import ToolExecutionContext, check_order_risk
from app.api.routes import router as api_router
from app.core.auth import RequestContext
from app.core.config import get_settings, validate_runtime_security
from app.db.database import UnnatiDatabase, get_db
from app.schemas.api import HealthResponse

logger = logging.getLogger(__name__)


def run_scheduled_monitor_pass(
    db: UnnatiDatabase | None = None,
    *,
    lease_owner: str | None = None,
    enforce_lease: bool = True,
) -> int:
    """Execute one periodic Monitor agent scan across active SHG groups without duplicate spam."""
    database = db or get_db()
    settings = get_settings()
    owner_id = lease_owner or f"pid-{os.getpid()}-tid-{threading.get_ident()}"
    with database._lock:
        group_rows = database._conn.execute(
            "SELECT id FROM groups ORDER BY created_at ASC"
        ).fetchall()

    scanned_groups = 0
    for row in group_rows:
        group_id = str(row["id"])
        if enforce_lease and not database.acquire_scheduler_lease(
            group_id=group_id,
            lease_key="scheduler_monitor_lease",
            owner_id=owner_id,
            ttl_seconds=120,
        ):
            continue
        ctx = RequestContext(
            user_id="unnati-monitor-scheduler",
            group_id=group_id,
            role="leader",
            is_mock_mode=settings.mock_mode,
        )
        try:
            tool_ctx = ToolExecutionContext(
                group_id=group_id,
                user_id=ctx.user_id,
                role="leader",
                language="en",
            )
            risk_bundle = check_order_risk(context=tool_ctx, db=database)
            highest = risk_bundle.get("highest_risk") or {}
            risk_level = str(highest.get("risk_level") or "low")
            risk_score = int(highest.get("risk_score", 0))
            highest_order_id = str(highest.get("order_id") or "")
            scanned_count = int(risk_bundle.get("scanned_count", 0))
            signature = {
                "scanned_count": scanned_count,
                "risk_level": risk_level,
                "risk_score": risk_score,
                "highest_order_id": highest_order_id,
            }
            prev_signature = database.get_agent_memory(
                group_id=group_id, memory_key="last_monitor_scan_signature"
            )
            if isinstance(prev_signature, dict):
                prev_count = int(prev_signature.get("scanned_count", -1))
                prev_level = str(prev_signature.get("risk_level") or "")
                prev_order = str(prev_signature.get("highest_order_id") or "")
                prev_score = int(prev_signature.get("risk_score", 0))
                same_tier = (
                    prev_count == scanned_count
                    and prev_level == risk_level
                    and prev_order == highest_order_id
                    and abs(prev_score - risk_score) < 10
                )
                if prev_signature == signature or same_tier:
                    scanned_groups += 1
                    continue

            run_agent_workflow(
                trigger_event="monitor_scan",
                ctx=ctx,
                language="en",
                db=database,
            )
            database.upsert_agent_memory(
                group_id=group_id,
                memory_key="last_monitor_scan_signature",
                memory_value=signature,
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
    validate_runtime_security(settings)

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
        expose_headers=["X-TTS-Provider"],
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
