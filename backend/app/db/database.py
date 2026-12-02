"""SQLite-backed repository with automatic schema creation and seed data."""

from __future__ import annotations

import json
import sqlite3
import uuid
from datetime import datetime, timezone
from pathlib import Path

from app.core.config import get_settings
from app.mocks.seed_data import (
    SEED_AGENT_EVENTS,
    SEED_ORDERS,
    SEED_PAYOUT_SUMMARIES,
    SEED_PROPOSALS,
)
from app.schemas.api import (
    AgentEvent,
    CreateOrderInput,
    Order,
    OrderPayoutSummary,
    OrderReadiness,
    Proposal,
    ProposalDecisionInput,
    WorkLogInput,
    WorkLogResponse,
)

SCHEMA_PATH = Path(__file__).resolve().parents[3] / "database" / "schema.sql"


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


class UnnatiDatabase:
    """Lightweight SQLite repository for UNNATI entities."""

    def __init__(self, db_path: str | None = None) -> None:
        settings = get_settings()
        self.db_path = db_path or settings.database_path
        if self.db_path != ":memory:":
            Path(self.db_path).parent.mkdir(parents=True, exist_ok=True)
        self._conn = sqlite3.connect(self.db_path, check_same_thread=False)
        self._conn.row_factory = sqlite3.Row
        self._payout_overrides: dict[str, OrderPayoutSummary] = {
            k: v.model_copy(deep=True) for k, v in SEED_PAYOUT_SUMMARIES.items()
        }
        self._init_schema()
        self._seed_if_empty()

    def _init_schema(self) -> None:
        if SCHEMA_PATH.exists():
            sql = SCHEMA_PATH.read_text(encoding="utf-8")
            self._conn.executescript(sql)
            self._conn.commit()

    def _seed_if_empty(self) -> None:
        cur = self._conn.cursor()
        count = cur.execute("SELECT COUNT(*) FROM orders").fetchone()[0]
        if count > 0:
            return
        for order in SEED_ORDERS:
            cur.execute(
                """
                INSERT INTO orders (
                    id, title, category, quantity, unit, deadline_days,
                    quoted_rate_per_unit, buyer_name, shg_name, status,
                    fair_wage_floor_per_unit, estimated_margin_pct, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    order.id,
                    order.title,
                    order.category,
                    order.quantity,
                    order.unit,
                    order.deadlineDays,
                    order.quotedRatePerUnit,
                    order.buyerName,
                    order.shgName,
                    order.status,
                    order.fairWageFloorPerUnit,
                    order.estimatedMarginPct,
                    order.createdAt,
                    order.updatedAt,
                ),
            )
        for prop in SEED_PROPOSALS:
            cur.execute(
                """
                INSERT INTO proposals (
                    id, order_id, title, summary, proposed_rate_per_unit,
                    fair_wage_floor_per_unit, status, approvals_count, required_quorum, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    prop.id,
                    prop.orderId,
                    prop.title,
                    prop.summary,
                    prop.proposedRatePerUnit,
                    prop.fairWageFloorPerUnit,
                    prop.status,
                    prop.approvalsCount,
                    prop.requiredQuorum,
                    prop.createdAt,
                ),
            )
        for evt in SEED_AGENT_EVENTS:
            cur.execute(
                """
                INSERT INTO agent_events (
                    id, order_id, agent_name, event_type, message, timestamp, metadata_json
                ) VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    evt.id,
                    evt.orderId,
                    evt.agentName,
                    evt.eventType,
                    evt.message,
                    evt.timestamp,
                    json.dumps(evt.metadata),
                ),
            )
        self._conn.commit()

    def list_orders(self) -> list[Order]:
        rows = self._conn.execute(
            "SELECT * FROM orders ORDER BY created_at DESC"
        ).fetchall()
        return [
            Order(
                id=r["id"],
                title=r["title"],
                category=r["category"],
                quantity=r["quantity"],
                unit=r["unit"],
                deadlineDays=r["deadline_days"],
                quotedRatePerUnit=r["quoted_rate_per_unit"],
                buyerName=r["buyer_name"],
                shgName=r["shg_name"],
                status=r["status"],
                fairWageFloorPerUnit=r["fair_wage_floor_per_unit"],
                estimatedMarginPct=r["estimated_margin_pct"],
                createdAt=r["created_at"],
                updatedAt=r["updated_at"],
            )
            for r in rows
        ]

    def get_order(self, order_id: str) -> Order | None:
        r = self._conn.execute(
            "SELECT * FROM orders WHERE id = ?", (order_id,)
        ).fetchone()
        if not r:
            return None
        return Order(
            id=r["id"],
            title=r["title"],
            category=r["category"],
            quantity=r["quantity"],
            unit=r["unit"],
            deadlineDays=r["deadline_days"],
            quotedRatePerUnit=r["quoted_rate_per_unit"],
            buyerName=r["buyer_name"],
            shgName=r["shg_name"],
            status=r["status"],
            fairWageFloorPerUnit=r["fair_wage_floor_per_unit"],
            estimatedMarginPct=r["estimated_margin_pct"],
            createdAt=r["created_at"],
            updatedAt=r["updated_at"],
        )

    def create_order(self, payload: CreateOrderInput) -> Order:
        now = _utc_now()
        order_id = f"ord-{uuid.uuid4().hex[:6]}"
        fair_floor = round(payload.quotedRatePerUnit * 0.8, 2)
        margin_pct = 20.0 if payload.quotedRatePerUnit > 0 else 0.0
        order = Order(
            id=order_id,
            title=payload.title,
            category=payload.category,
            quantity=payload.quantity,
            unit=payload.unit,
            deadlineDays=payload.deadlineDays,
            quotedRatePerUnit=payload.quotedRatePerUnit,
            buyerName=payload.buyerName,
            shgName=payload.shgName,
            status="intake",
            fairWageFloorPerUnit=fair_floor,
            estimatedMarginPct=margin_pct,
            createdAt=now,
            updatedAt=now,
        )
        self._conn.execute(
            """
            INSERT INTO orders (
                id, title, category, quantity, unit, deadline_days,
                quoted_rate_per_unit, buyer_name, shg_name, status,
                fair_wage_floor_per_unit, estimated_margin_pct, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                order.id,
                order.title,
                order.category,
                order.quantity,
                order.unit,
                order.deadlineDays,
                order.quotedRatePerUnit,
                order.buyerName,
                order.shgName,
                order.status,
                order.fairWageFloorPerUnit,
                order.estimatedMarginPct,
                order.createdAt,
                order.updatedAt,
            ),
        )
        self._conn.commit()
        return order

    def get_order_readiness(self, order_id: str) -> OrderReadiness | None:
        order = self.get_order(order_id)
        if not order:
            return None
        quorum_ok = order.status in {"in_production", "quality_check", "payout_ready", "completed"}
        blockers = [] if quorum_ok else ["Awaiting SHG member quorum approval"]
        return OrderReadiness(
            orderId=order.id,
            readyForProduction=quorum_ok,
            costingComplete=order.fairWageFloorPerUnit is not None,
            allocationComplete=quorum_ok,
            quorumApproved=quorum_ok,
            blockers=blockers,
        )

    def list_proposals(self) -> list[Proposal]:
        rows = self._conn.execute(
            "SELECT * FROM proposals ORDER BY created_at DESC"
        ).fetchall()
        return [
            Proposal(
                id=r["id"],
                orderId=r["order_id"],
                title=r["title"],
                summary=r["summary"],
                proposedRatePerUnit=r["proposed_rate_per_unit"],
                fairWageFloorPerUnit=r["fair_wage_floor_per_unit"],
                status=r["status"],
                approvalsCount=r["approvals_count"],
                requiredQuorum=r["required_quorum"],
                createdAt=r["created_at"],
            )
            for r in rows
        ]

    def decide_proposal(
        self, proposal_id: str, payload: ProposalDecisionInput
    ) -> Proposal | None:
        r = self._conn.execute(
            "SELECT * FROM proposals WHERE id = ?", (proposal_id,)
        ).fetchone()
        if not r:
            return None
        approvals = r["approvals_count"]
        status = r["status"]
        if payload.decision == "approved":
            approvals += 1
            if approvals >= r["required_quorum"]:
                status = "approved"
        else:
            status = "rejected"
        self._conn.execute(
            "UPDATE proposals SET approvals_count = ?, status = ? WHERE id = ?",
            (approvals, status, proposal_id),
        )
        self._conn.commit()
        return Proposal(
            id=r["id"],
            orderId=r["order_id"],
            title=r["title"],
            summary=r["summary"],
            proposedRatePerUnit=r["proposed_rate_per_unit"],
            fairWageFloorPerUnit=r["fair_wage_floor_per_unit"],
            status=status,
            approvalsCount=approvals,
            requiredQuorum=r["required_quorum"],
            createdAt=r["created_at"],
        )

    def get_payout_summary(self, order_id: str) -> OrderPayoutSummary | None:
        if order_id in self._payout_overrides:
            return self._payout_overrides[order_id]
        order = self.get_order(order_id)
        if not order:
            return None
        return OrderPayoutSummary(
            orderId=order.id,
            totalNetPayout=round(order.quantity * (order.fairWageFloorPerUnit or order.quotedRatePerUnit), 2),
            totalUnits=order.quantity,
            status="pending",
            members=[],
        )

    def approve_payout(self, order_id: str) -> OrderPayoutSummary | None:
        summary = self.get_payout_summary(order_id)
        if not summary:
            return None
        summary.status = "approved"
        for m in summary.members:
            m.status = "approved"
        self._payout_overrides[order_id] = summary
        return summary

    def record_work_log(self, payload: WorkLogInput) -> WorkLogResponse:
        log_id = f"wl-{uuid.uuid4().hex[:6]}"
        self._conn.execute(
            """
            INSERT INTO work_logs (
                id, order_id, member_id, member_name, units_completed, hours_worked, notes, status, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                log_id,
                payload.orderId,
                payload.memberId,
                payload.memberName,
                payload.unitsCompleted,
                payload.hoursWorked,
                payload.notes,
                "recorded",
                _utc_now(),
            ),
        )
        self._conn.commit()
        return WorkLogResponse(id=log_id, status="recorded")

    def list_agent_events(self, order_id: str | None = None) -> list[AgentEvent]:
        if order_id:
            rows = self._conn.execute(
                "SELECT * FROM agent_events WHERE order_id = ? ORDER BY timestamp DESC",
                (order_id,),
            ).fetchall()
        else:
            rows = self._conn.execute(
                "SELECT * FROM agent_events ORDER BY timestamp DESC"
            ).fetchall()
        return [
            AgentEvent(
                id=r["id"],
                orderId=r["order_id"],
                agentName=r["agent_name"],
                eventType=r["event_type"],
                message=r["message"],
                timestamp=r["timestamp"],
                metadata=json.loads(r["metadata_json"] or "{}"),
            )
            for r in rows
        ]


_DB_INSTANCE: UnnatiDatabase | None = None


def get_db() -> UnnatiDatabase:
    """Return singleton database instance."""
    global _DB_INSTANCE
    if _DB_INSTANCE is None:
        _DB_INSTANCE = UnnatiDatabase()
    return _DB_INSTANCE
