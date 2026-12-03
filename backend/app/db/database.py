"""SQLite-backed repository with full UNNATI schema, idempotency, and audit trail."""

from __future__ import annotations

import json
import sqlite3
import threading
import uuid
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from pathlib import Path

from app.core.auth import RequestContext
from app.core.config import get_settings
from app.engines.money import format_inr, round_money
from app.mocks.seed_data import (
    GOLDEN_COST_ESTIMATE,
    GROUP_1_ID,
    GROUP_2_ID,
    MEMBER_G1_CHECKER_ID,
    MEMBER_G1_LEADER_ID,
    MEMBER_G1_M4_ID,
    MEMBER_G1_M5_ID,
    MEMBER_G1_M6_ID,
    MEMBER_G1_MEMBER_ID,
    ORDER_G1_CRAFTS_ID,
    ORDER_G1_FOOD_ID,
    ORDER_G1_GARMENTS_ID,
    ORDER_G2_FOOD_ID,
    PROPOSAL_G1_GOLDEN_ID,
    SEED_AGENT_EVENTS,
    SEED_GROUPS,
    SEED_MEMBERS,
    SEED_ORDERS,
    SEED_PAYOUT_SUMMARIES,
    SEED_PROPOSALS,
)
from app.schemas.api import (
    AgentEvent,
    AuditEvent,
    CreateOrderInput,
    DemoResetResponse,
    Order,
    OrderItemSchema,
    OrderPayoutSummary,
    OrderReadiness,
    PayoutMemberItem,
    Proposal,
    ProposalDecisionInput,
    QualityCheckItem,
    UnitOption,
    WorkLogInput,
    WorkLogResponse,
)

SCHEMA_PATH = Path(__file__).resolve().parents[3] / "database" / "schema.sql"


class CrossGroupAccessError(PermissionError):
    """Raised when a caller attempts to read or mutate another SHG group's record."""


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def _future_utc(days: int) -> str:
    return (
        (datetime.now(timezone.utc) + timedelta(days=days))
        .isoformat()
        .replace("+00:00", "Z")
    )


class UnnatiDatabase:
    """Zero-config SQLite repository supporting all UNNATI tables and audit guarantees."""

    def __init__(self, db_path: str | None = None) -> None:
        settings = get_settings()
        self.db_path = db_path or settings.database_path
        if self.db_path != ":memory:":
            Path(self.db_path).parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.RLock()
        self._conn = sqlite3.connect(self.db_path, check_same_thread=False)
        self._conn.row_factory = sqlite3.Row
        self._conn.execute("PRAGMA foreign_keys = ON;")
        self._init_schema()
        self._seed_if_empty()

    @property
    def db_mode(self) -> str:
        return "memory" if self.db_path == ":memory:" else "sqlite"

    def _init_schema(self) -> None:
        if SCHEMA_PATH.exists():
            sql = SCHEMA_PATH.read_text(encoding="utf-8")
            self._conn.executescript(sql)
            self._conn.commit()

    def _seed_if_empty(self) -> None:
        count = self._conn.execute("SELECT COUNT(*) FROM groups").fetchone()[0]
        if count == 0:
            self._insert_seed_data()

    def reset_demo_data(self, *, group_id: str = GROUP_1_ID) -> DemoResetResponse:
        """Idempotently clear all tables and re-seed clean demo state."""
        tables_delete_order = (
            "tool_calls",
            "agent_runs",
            "agent_memory",
            "agent_events",
            "approvals",
            "approval_requests",
            "notifications",
            "disputes",
            "payout_items",
            "rework_records",
            "defects",
            "quality_checks",
            "work_logs",
            "assignments",
            "tasks",
            "cost_estimates",
            "proposals",
            "audit_events",
            "orders",
            "members",
            "groups",
        )
        cur = self._conn.cursor()
        for tbl in tables_delete_order:
            cur.execute(f"DELETE FROM {tbl}")
        self._conn.commit()
        self._insert_seed_data()
        orders_cnt = cur.execute(
            "SELECT COUNT(*) FROM orders WHERE group_id = ?", (group_id,)
        ).fetchone()[0]
        proposals_cnt = cur.execute(
            "SELECT COUNT(*) FROM proposals WHERE group_id = ?", (group_id,)
        ).fetchone()[0]
        members_cnt = cur.execute(
            "SELECT COUNT(*) FROM members WHERE group_id = ?", (group_id,)
        ).fetchone()[0]
        return DemoResetResponse(
            status="reset",
            groupId=group_id,
            seededOrders=orders_cnt,
            seededProposals=proposals_cnt,
            seededMembers=members_cnt,
            timestamp=_utc_now(),
        )

    def _insert_seed_data(self) -> None:
        cur = self._conn.cursor()
        for grp in SEED_GROUPS:
            cur.execute(
                """
                INSERT INTO groups (id, name, primary_language, created_at)
                VALUES (?, ?, ?, ?)
                """,
                (grp["id"], grp["name"], grp["primary_language"], grp["created_at"]),
            )

        for m in SEED_MEMBERS:
            cur.execute(
                """
                INSERT INTO members (
                    id, group_id, name, role, skills_json, available_capacity,
                    current_assigned_load, is_available, language, consent_recorded,
                    consent_recorded_at, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    m["id"],
                    m["group_id"],
                    m["name"],
                    m["role"],
                    json.dumps(m["skills"]),
                    m["available_capacity"],
                    m["current_assigned_load"],
                    1,
                    m["language"],
                    1,
                    "2026-11-20T08:05:00Z",
                    "2026-11-20T08:05:00Z",
                ),
            )

        for order in SEED_ORDERS:
            cur.execute(
                """
                INSERT INTO orders (
                    id, group_id, code, title, category, category_label, quantity, unit,
                    unit_json, deadline_days, due_date, quoted_rate_per_unit, total_amount,
                    buyer_name, shg_name, status, fair_wage_floor_per_unit,
                    estimated_margin_pct, quality_checklist_json, items_json,
                    buyer_paid, quality_passed, quorum_approved, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    order.id,
                    order.groupId,
                    order.code,
                    order.title,
                    order.category,
                    order.categoryLabel,
                    order.quantity,
                    order.unit,
                    order.unitMeta.model_dump_json(),
                    order.deadlineDays,
                    order.dueDate,
                    order.quotedRatePerUnit,
                    order.totalAmount,
                    order.buyerName,
                    order.shgName,
                    order.status,
                    order.fairWageFloorPerUnit,
                    order.estimatedMarginPct,
                    json.dumps([c.model_dump() for c in order.qualityChecklist]),
                    json.dumps([i.model_dump() for i in order.items]),
                    1 if order.buyerPaid else 0,
                    1 if order.qualityPassed else 0,
                    1 if order.quorumApproved else 0,
                    order.createdAt,
                    order.updatedAt,
                ),
            )

        # Seed golden costing snapshot for ORDER_G1_GARMENTS_ID
        g = GOLDEN_COST_ESTIMATE
        cur.execute(
            """
            INSERT INTO cost_estimates (
                id, group_id, order_id, version, order_quantity, pricing_mode, target_pct,
                total_material_cost, total_labour_cost, packaging_cost, transport_cost,
                utilities_cost, shared_overhead_cost, other_order_expenses,
                wastage_buffer_cost, total_cost, cost_per_unit, minimum_viable_price,
                recommended_price, price_per_unit, expected_profit,
                recommended_markup_pct, recommended_margin_pct, buyer_offer,
                buyer_offer_status, wage_floor_ok, warnings_json, snapshot_hash,
                breakdown_json, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                "40000000-0000-4000-8000-000000000401",
                GROUP_1_ID,
                ORDER_G1_GARMENTS_ID,
                g.version,
                g.order_quantity,
                g.pricing_mode,
                g.target_pct,
                g.total_material_cost,
                g.total_labour_cost,
                g.packaging_cost,
                g.transport_cost,
                g.utilities_cost,
                g.shared_overhead_cost,
                g.other_order_expenses,
                g.wastage_buffer_cost,
                g.total_cost,
                g.cost_per_unit,
                g.minimum_viable_price,
                g.recommended_price,
                g.price_per_unit,
                g.expected_profit,
                g.recommended_markup_pct,
                g.recommended_margin_pct,
                g.buyer_offer_analysis.buyer_offer if g.buyer_offer_analysis else None,
                g.buyer_offer_analysis.status.value if g.buyer_offer_analysis else None,
                1 if (not g.wage_floor_check or not g.wage_floor_check.is_below_floor) else 0,
                json.dumps(list(g.warnings)),
                g.snapshot_hash,
                json.dumps(g.to_dict()),
                "2026-12-01T09:05:00Z",
            ),
        )

        # Seed tasks, assignments, work_logs, quality_checks, defects, rework_records
        task_id = "60000000-0000-4000-8000-000000000601"
        assign_id = "61000000-0000-4000-8000-000000000611"
        cur.execute(
            """
            INSERT INTO tasks (
                id, group_id, order_id, title, required_skill, quantity_required,
                unit, due_date, status, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                task_id,
                GROUP_1_ID,
                ORDER_G1_GARMENTS_ID,
                "Cut & panel assembly",
                "stitching",
                100,
                "sets",
                "2026-12-14T12:00:00Z",
                "done",
                "2026-12-01T10:00:00Z",
            ),
        )
        cur.execute(
            """
            INSERT INTO assignments (
                id, group_id, order_id, task_id, member_id, assigned_quantity,
                unit, due_date, status, skill_score, capacity_score, balance_score,
                composite_score, reason, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                assign_id,
                GROUP_1_ID,
                ORDER_G1_GARMENTS_ID,
                task_id,
                MEMBER_G1_MEMBER_ID,
                35,
                "sets",
                "2026-12-14T12:00:00Z",
                "done",
                "1.00",
                "0.90",
                "0.85",
                "0.93",
                "Skill match and balanced workload",
                "2026-12-01T10:05:00Z",
                "2026-12-02T17:00:00Z",
            ),
        )
        cur.execute(
            """
            INSERT INTO work_logs (
                id, group_id, order_id, task_id, assignment_id, member_id,
                member_name, units_completed, unit, hours_worked, notes,
                status, idempotency_key, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                "62000000-0000-4000-8000-000000000621",
                GROUP_1_ID,
                ORDER_G1_GARMENTS_ID,
                task_id,
                assign_id,
                MEMBER_G1_MEMBER_ID,
                "Member A (Demo)",
                35,
                "sets",
                "6.00",
                "Completed assigned batch",
                "verified",
                "seed-idem-garments-1",
                "2026-12-02T16:30:00Z",
            ),
        )
        cur.execute(
            """
            INSERT INTO work_logs (
                id, group_id, order_id, task_id, assignment_id, member_id,
                member_name, units_completed, unit, hours_worked, notes,
                status, idempotency_key, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                "62000000-0000-4000-8000-000000000622",
                GROUP_1_ID,
                ORDER_G1_FOOD_ID,
                None,
                None,
                MEMBER_G1_M6_ID,
                "Member D (Demo)",
                104,
                "jars",
                "8.00",
                "Jar filling and lid sealing completed",
                "recorded",
                "seed-idem-food-1",
                "2026-12-03T08:45:00Z",
            ),
        )

        qc_id = "63000000-0000-4000-8000-000000000631"
        defect_id = "64000000-0000-4000-8000-000000000641"
        cur.execute(
            """
            INSERT INTO quality_checks (
                id, group_id, order_id, checkpoint_stage, checklist_item_id,
                label, required, passed, inspected_quantity, accepted_quantity,
                rework_quantity, rejected_quantity, checked_by, notes, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                qc_id,
                GROUP_1_ID,
                ORDER_G1_GARMENTS_ID,
                "before_dispatch",
                "qc-g-1",
                "Handle load & reinforced seam check",
                1,
                1,
                100,
                100,
                0,
                0,
                MEMBER_G1_CHECKER_ID,
                "All 100 sets accepted",
                "2026-12-03T07:50:00Z",
            ),
        )
        cur.execute(
            """
            INSERT INTO quality_checks (
                id, group_id, order_id, checkpoint_stage, checklist_item_id,
                label, required, passed, inspected_quantity, accepted_quantity,
                rework_quantity, rejected_quantity, checked_by, notes, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                "63000000-0000-4000-8000-000000000632",
                GROUP_1_ID,
                ORDER_G1_FOOD_ID,
                "during_production",
                "qc-f-2",
                "Net weight 500g and batch date label verified",
                1,
                0,
                96,
                90,
                6,
                0,
                MEMBER_G1_CHECKER_ID,
                "6 jars need re-labeling",
                "2026-12-03T09:10:00Z",
            ),
        )
        cur.execute(
            """
            INSERT INTO defects (
                id, group_id, order_id, quality_check_id, issue_type,
                affected_quantity, severity, photo_url, notes, reported_by, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                defect_id,
                GROUP_1_ID,
                ORDER_G1_FOOD_ID,
                "63000000-0000-4000-8000-000000000632",
                "label_smudge",
                6,
                "minor",
                None,
                "Batch date stamp smudged on 6 jars",
                MEMBER_G1_CHECKER_ID,
                "2026-12-03T09:12:00Z",
            ),
        )
        cur.execute(
            """
            INSERT INTO rework_records (
                id, group_id, order_id, defect_id, assigned_member_id,
                rework_quantity, follow_up_notes, recheck_passed, recheck_by,
                created_at, resolved_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                "65000000-0000-4000-8000-000000000651",
                GROUP_1_ID,
                ORDER_G1_FOOD_ID,
                defect_id,
                MEMBER_G1_M6_ID,
                6,
                "Reprint and affix crisp batch labels",
                0,
                None,
                "2026-12-03T09:14:00Z",
                None,
            ),
        )

        # Seed payout_items from SEED_PAYOUT_SUMMARIES
        for order_id, summary in SEED_PAYOUT_SUMMARIES.items():
            for idx, m in enumerate(summary.members, start=1):
                cur.execute(
                    """
                    INSERT INTO payout_items (
                        id, group_id, order_id, member_id, member_name, task_name,
                        logged_quantity, accepted_quantity, rework_quantity, rejected_quantity,
                        unit_label, piece_rate, gross_piece_earnings, bonus, deductions,
                        net_payout, stage, status, explanation_text,
                        explanation_facts_json, created_at, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        f"70000000-0000-4000-8000-00000000070{idx}",
                        summary.groupId,
                        order_id,
                        m.memberId,
                        m.memberName,
                        m.taskName,
                        m.loggedQuantity,
                        m.acceptedQuantity,
                        m.reworkQuantity,
                        m.rejectedQuantity,
                        m.unitLabel,
                        m.pieceRate,
                        m.grossAmount,
                        m.bonus,
                        m.deductions,
                        m.netAmount,
                        m.stage,
                        m.status,
                        m.explanationText,
                        json.dumps(m.explanationFacts),
                        "2026-12-03T08:00:00Z",
                        "2026-12-03T08:00:00Z",
                    ),
                )

        # Seed proposals + approval_requests + approvals + notifications
        for prop in SEED_PROPOSALS:
            cur.execute(
                """
                INSERT INTO proposals (
                    id, group_id, order_id, proposal_type, title, summary,
                    plain_explanation, proposed_rate_per_unit, fair_wage_floor_per_unit,
                    total_cost, recommended_price, buyer_offer, warnings_json,
                    payload_json, status, approvals_count, required_quorum,
                    expires_at, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    prop.id,
                    prop.groupId,
                    prop.orderId,
                    prop.proposalType,
                    prop.title,
                    prop.summary,
                    prop.plainExplanation,
                    prop.proposedRatePerUnit,
                    prop.fairWageFloorPerUnit,
                    prop.totalCost,
                    prop.recommendedPrice,
                    prop.buyerOffer,
                    json.dumps(prop.warnings),
                    "{}",
                    prop.status,
                    prop.approvalsCount,
                    prop.requiredQuorum,
                    prop.expiresAt,
                    prop.createdAt,
                    prop.updatedAt,
                ),
            )

        req_id = "80000000-0000-4000-8000-000000000801"
        cur.execute(
            """
            INSERT INTO approval_requests (
                id, group_id, order_id, proposal_id, request_type, title,
                total_eligible_members, required_approvals, quorum_percentage,
                status, expires_at, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                req_id,
                GROUP_1_ID,
                ORDER_G1_GARMENTS_ID,
                PROPOSAL_G1_GOLDEN_ID,
                "pricing_quote",
                "Approve fair price for Handloom Cotton Tote Sets",
                6,
                3,
                "50.0",
                "pending",
                "2026-12-08T18:00:00Z",
                "2026-12-02T09:30:00Z",
            ),
        )
        cur.execute(
            """
            INSERT INTO approvals (
                id, group_id, approval_request_id, member_id, channel,
                raw_reply, decision, replied_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                "81000000-0000-4000-8000-000000000811",
                GROUP_1_ID,
                req_id,
                MEMBER_G1_LEADER_ID,
                "app",
                "YES 1",
                "approved",
                "2026-12-02T10:00:00Z",
            ),
        )
        cur.execute(
            """
            INSERT INTO notifications (
                id, group_id, member_id, channel, recipient, message, status, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                "82000000-0000-4000-8000-000000000821",
                GROUP_1_ID,
                MEMBER_G1_MEMBER_ID,
                "sms_sim",
                "Member A (Demo)",
                "Reply YES 1 or NO 2 to approve quote ₹20400.00 for Cotton Tote Sets.",
                "sent",
                "2026-12-02T09:32:00Z",
            ),
        )

        # Seed agent_runs, tool_calls, agent_memory, agent_events, and initial audit_events
        run_id = "90000000-0000-4000-8000-000000000901"
        cur.execute(
            """
            INSERT INTO agent_runs (
                id, group_id, order_id, trigger_event, supervisor_plan,
                status, critic_passed, started_at, completed_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                run_id,
                GROUP_1_ID,
                ORDER_G1_GARMENTS_ID,
                "order_created",
                "Run deterministic cost engine -> validate wage floor -> draft leader proposal",
                "completed",
                1,
                "2026-12-01T09:04:00Z",
                "2026-12-01T09:05:00Z",
            ),
        )
        cur.execute(
            """
            INSERT INTO tool_calls (
                id, group_id, agent_run_id, agent_name, tool_name,
                arguments_json, result_json, status, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                "91000000-0000-4000-8000-000000000911",
                GROUP_1_ID,
                run_id,
                "Pricing Helper",
                "calculate_order_cost",
                json.dumps({"order_quantity": 100, "target_pct": "20"}),
                json.dumps(
                    {
                        "total_cost": g.total_cost,
                        "recommended_price": g.recommended_price,
                        "expected_profit": g.expected_profit,
                    }
                ),
                "succeeded",
                "2026-12-01T09:04:30Z",
            ),
        )
        cur.execute(
            """
            INSERT INTO agent_memory (
                id, group_id, memory_key, memory_value_json, updated_at
            ) VALUES (?, ?, ?, ?, ?)
            """,
            (
                "92000000-0000-4000-8000-000000000921",
                GROUP_1_ID,
                "fairness_preferences",
                json.dumps(
                    {"skill_weight": 0.4, "capacity_weight": 0.35, "balance_weight": 0.25}
                ),
                "2026-11-20T08:00:00Z",
            ),
        )

        for evt in SEED_AGENT_EVENTS:
            cur.execute(
                """
                INSERT INTO agent_events (
                    id, group_id, order_id, agent_name, event_type, message,
                    status, requires_approval, timestamp, metadata_json
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    evt.id,
                    evt.groupId,
                    evt.orderId,
                    evt.agentName,
                    evt.eventType,
                    evt.message,
                    evt.status,
                    1 if evt.requiresApproval else 0,
                    evt.timestamp,
                    json.dumps(evt.metadata),
                ),
            )

        cur.execute(
            """
            INSERT INTO audit_events (
                id, group_id, entity_type, entity_id, action, actor_id,
                actor_role, details_json, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                "a0000000-0000-4000-8000-000000000001",
                GROUP_1_ID,
                "order",
                ORDER_G1_GARMENTS_ID,
                "seeded_golden_scenario",
                MEMBER_G1_LEADER_ID,
                "leader",
                json.dumps({"total_cost": g.total_cost, "recommended_price": g.recommended_price}),
                "2026-12-01T09:05:00Z",
            ),
        )
        self._conn.commit()

    def _write_audit_event(
        self,
        *,
        group_id: str,
        entity_type: str,
        entity_id: str,
        action: str,
        actor_id: str,
        actor_role: str,
        details: dict[str, object],
        timestamp: str | None = None,
    ) -> AuditEvent:
        evt = AuditEvent(
            id=str(uuid.uuid4()),
            groupId=group_id,
            entityType=entity_type,
            entityId=entity_id,
            action=action,
            actorId=actor_id,
            actorRole=actor_role,
            details=details,
            createdAt=timestamp or _utc_now(),
        )
        self._conn.execute(
            """
            INSERT INTO audit_events (
                id, group_id, entity_type, entity_id, action, actor_id,
                actor_role, details_json, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                evt.id,
                evt.groupId,
                evt.entityType,
                evt.entityId,
                evt.action,
                evt.actorId,
                evt.actorRole,
                json.dumps(evt.details),
                evt.createdAt,
            ),
        )
        return evt

    def list_audit_events(self, *, group_id: str) -> list[AuditEvent]:
        rows = self._conn.execute(
            "SELECT * FROM audit_events WHERE group_id = ? ORDER BY created_at DESC",
            (group_id,),
        ).fetchall()
        return [
            AuditEvent(
                id=r["id"],
                groupId=r["group_id"],
                entityType=r["entity_type"],
                entityId=r["entity_id"],
                action=r["action"],
                actorId=r["actor_id"],
                actorRole=r["actor_role"],
                details=json.loads(r["details_json"] or "{}"),
                createdAt=r["created_at"],
            )
            for r in rows
        ]

    @staticmethod
    def _row_to_order(r: sqlite3.Row) -> Order:
        unit_meta_raw = json.loads(r["unit_json"] or "{}")
        unit_meta = (
            UnitOption(**unit_meta_raw)
            if unit_meta_raw
            else UnitOption(id=r["unit"], label=r["unit"], abbreviation=r["unit"])
        )
        checklist = [
            QualityCheckItem(**item)
            for item in json.loads(r["quality_checklist_json"] or "[]")
        ]
        items = [
            OrderItemSchema(**item)
            for item in json.loads(r["items_json"] or "[]")
        ]
        return Order(
            id=r["id"],
            groupId=r["group_id"],
            code=r["code"],
            title=r["title"],
            category=r["category"],
            categoryLabel=r["category_label"],
            quantity=r["quantity"],
            unit=r["unit"],
            unitMeta=unit_meta,
            deadlineDays=r["deadline_days"],
            dueDate=r["due_date"],
            quotedRatePerUnit=r["quoted_rate_per_unit"],
            totalAmount=r["total_amount"],
            buyerName=r["buyer_name"],
            shgName=r["shg_name"],
            status=r["status"],
            fairWageFloorPerUnit=r["fair_wage_floor_per_unit"],
            estimatedMarginPct=r["estimated_margin_pct"],
            qualityChecklist=checklist,
            items=items,
            buyerPaid=bool(r["buyer_paid"]),
            qualityPassed=bool(r["quality_passed"]),
            quorumApproved=bool(r["quorum_approved"]),
            createdAt=r["created_at"],
            updatedAt=r["updated_at"],
        )

    def list_orders(self, *, group_id: str) -> list[Order]:
        rows = self._conn.execute(
            "SELECT * FROM orders WHERE group_id = ? ORDER BY created_at DESC",
            (group_id,),
        ).fetchall()
        return [self._row_to_order(r) for r in rows]

    def get_order(self, order_id: str, *, group_id: str) -> Order | None:
        r = self._conn.execute(
            "SELECT * FROM orders WHERE id = ?", (order_id,)
        ).fetchone()
        if not r:
            return None
        if r["group_id"] != group_id:
            raise CrossGroupAccessError("Order belongs to another SHG group.")
        return self._row_to_order(r)

    def create_order(self, payload: CreateOrderInput, *, ctx: RequestContext) -> Order:
        now = _utc_now()
        order_id = str(uuid.uuid4())
        code = f"ORD-{now[:4]}-{uuid.uuid4().hex[:4].upper()}"

        if payload.items:
            primary_item = payload.items[0]
            quantity = sum(it.quantity for it in payload.items)
            unit_meta = primary_item.unit
            unit_str = unit_meta.label
            category = primary_item.productCategoryId or payload.category
            category_label = payload.categoryLabel or primary_item.categoryLabel or category
            checklist = (
                list(payload.qualityChecklist)
                if payload.qualityChecklist
                else list(primary_item.qualityChecklist)
            )
            items = [
                OrderItemSchema(
                    id=str(uuid.uuid4()),
                    productCategoryId=it.productCategoryId,
                    categoryLabel=it.categoryLabel,
                    productName=it.productName,
                    quantity=it.quantity,
                    unit=it.unit,
                    qualityChecklist=it.qualityChecklist,
                )
                for it in payload.items
            ]
        else:
            quantity = payload.quantity or 1
            if isinstance(payload.unit, UnitOption):
                unit_meta = payload.unit
                unit_str = payload.unit.label
            else:
                unit_str = payload.unit
                unit_meta = UnitOption(
                    id=unit_str.lower(), label=unit_str, abbreviation=unit_str
                )
            category = payload.category
            category_label = payload.categoryLabel or payload.category
            checklist = list(payload.qualityChecklist)
            items = [
                OrderItemSchema(
                    id=str(uuid.uuid4()),
                    productCategoryId=category.lower(),
                    categoryLabel=category_label,
                    productName=payload.title,
                    quantity=quantity,
                    unit=unit_meta,
                    qualityChecklist=checklist,
                )
            ]

        if payload.totalAmount is not None and payload.quotedRatePerUnit is None:
            total_dec = round_money(payload.totalAmount, field_name="totalAmount")
            rate_dec = round_money(total_dec / Decimal(quantity), field_name="quotedRatePerUnit")
        elif payload.quotedRatePerUnit is not None:
            rate_dec = round_money(payload.quotedRatePerUnit, field_name="quotedRatePerUnit")
            total_dec = (
                round_money(payload.totalAmount, field_name="totalAmount")
                if payload.totalAmount is not None
                else round_money(rate_dec * Decimal(quantity), field_name="totalAmount")
            )
        else:
            rate_dec = Decimal("0.00")
            total_dec = Decimal("0.00")

        fair_floor_str = format_inr(rate_dec * Decimal("0.80"), field_name="fairWageFloor")
        margin_str = "20.00" if rate_dec > Decimal("0") else "0.00"
        due_date = payload.dueDate or _future_utc(payload.deadlineDays)

        grp_row = self._conn.execute(
            "SELECT name FROM groups WHERE id = ?", (ctx.group_id,)
        ).fetchone()
        shg_name = grp_row["name"] if grp_row else payload.shgName

        order = Order(
            id=order_id,
            groupId=ctx.group_id,
            code=code,
            title=payload.title,
            category=category,
            categoryLabel=category_label,
            quantity=quantity,
            unit=unit_str,
            unitMeta=unit_meta,
            deadlineDays=payload.deadlineDays,
            dueDate=due_date,
            quotedRatePerUnit=format_inr(rate_dec),
            totalAmount=format_inr(total_dec),
            buyerName=payload.buyerName,
            shgName=shg_name,
            status="intake",
            fairWageFloorPerUnit=fair_floor_str,
            estimatedMarginPct=margin_str,
            qualityChecklist=checklist,
            items=items,
            buyerPaid=False,
            qualityPassed=False,
            quorumApproved=False,
            createdAt=now,
            updatedAt=now,
        )
        self._conn.execute(
            """
            INSERT INTO orders (
                id, group_id, code, title, category, category_label, quantity, unit,
                unit_json, deadline_days, due_date, quoted_rate_per_unit, total_amount,
                buyer_name, shg_name, status, fair_wage_floor_per_unit,
                estimated_margin_pct, quality_checklist_json, items_json,
                buyer_paid, quality_passed, quorum_approved, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                order.id,
                order.groupId,
                order.code,
                order.title,
                order.category,
                order.categoryLabel,
                order.quantity,
                order.unit,
                order.unitMeta.model_dump_json(),
                order.deadlineDays,
                order.dueDate,
                order.quotedRatePerUnit,
                order.totalAmount,
                order.buyerName,
                order.shgName,
                order.status,
                order.fairWageFloorPerUnit,
                order.estimatedMarginPct,
                json.dumps([c.model_dump() for c in order.qualityChecklist]),
                json.dumps([i.model_dump() for i in order.items]),
                0,
                0,
                0,
                order.createdAt,
                order.updatedAt,
            ),
        )
        self._write_audit_event(
            group_id=ctx.group_id,
            entity_type="order",
            entity_id=order.id,
            action="order_created",
            actor_id=ctx.user_id,
            actor_role=ctx.role,
            details={
                "code": order.code,
                "quantity": order.quantity,
                "unit": order.unit,
                "totalAmount": order.totalAmount,
            },
            timestamp=now,
        )
        self._conn.commit()
        return order

    def get_order_readiness(
        self, order_id: str, *, group_id: str
    ) -> OrderReadiness | None:
        order = self.get_order(order_id, group_id=group_id)
        if not order:
            return None

        logged_row = self._conn.execute(
            "SELECT COALESCE(SUM(units_completed), 0) AS total FROM work_logs WHERE order_id = ? AND group_id = ?",
            (order_id, group_id),
        ).fetchone()
        logged_qty = int(logged_row["total"] or 0)

        qc_row = self._conn.execute(
            """
            SELECT
                COALESCE(SUM(inspected_quantity), 0) AS inspected,
                COALESCE(SUM(accepted_quantity), 0) AS accepted,
                COALESCE(SUM(rework_quantity), 0) AS rework,
                COALESCE(SUM(rejected_quantity), 0) AS rejected
            FROM quality_checks
            WHERE order_id = ? AND group_id = ?
            """,
            (order_id, group_id),
        ).fetchone()
        inspected_qty = int(qc_row["inspected"] or 0)
        accepted_qty = int(qc_row["accepted"] or 0)
        rework_qty = int(qc_row["rework"] or 0)
        rejected_qty = int(qc_row["rejected"] or 0)

        pending_prod = max(0, order.quantity - logged_qty)
        pending_insp = max(0, logged_qty - inspected_qty)

        quorum_ok = order.status in {
            "in_production",
            "quality_check",
            "payout_ready",
            "completed",
        }
        dispatch_ready = (
            accepted_qty >= order.quantity and rework_qty == 0 and order.qualityPassed
        )
        blockers: list[str] = []
        if not quorum_ok:
            blockers.append("Awaiting SHG member quorum approval")
        if accepted_qty < order.quantity:
            blockers.append(
                f"Accepted quantity ({accepted_qty}/{order.quantity}) is short of target"
            )
        if rework_qty > 0:
            blockers.append(f"{rework_qty} units awaiting rework re-inspection")

        return OrderReadiness(
            orderId=order.id,
            orderedQuantity=order.quantity,
            loggedQuantity=logged_qty,
            inspectedQuantity=inspected_qty,
            acceptedQuantity=accepted_qty,
            reworkQuantity=rework_qty,
            rejectedQuantity=rejected_qty,
            pendingProductionQuantity=pending_prod,
            pendingInspectionQuantity=pending_insp,
            readyForProduction=quorum_ok,
            costingComplete=order.fairWageFloorPerUnit is not None,
            allocationComplete=quorum_ok,
            quorumApproved=quorum_ok,
            dispatchReady=dispatch_ready,
            blockers=blockers,
        )

    @staticmethod
    def _row_to_proposal(r: sqlite3.Row) -> Proposal:
        return Proposal(
            id=r["id"],
            groupId=r["group_id"],
            orderId=r["order_id"],
            proposalType=r["proposal_type"],
            title=r["title"],
            summary=r["summary"],
            plainExplanation=r["plain_explanation"],
            proposedRatePerUnit=r["proposed_rate_per_unit"],
            fairWageFloorPerUnit=r["fair_wage_floor_per_unit"],
            totalCost=r["total_cost"],
            recommendedPrice=r["recommended_price"],
            buyerOffer=r["buyer_offer"],
            warnings=json.loads(r["warnings_json"] or "[]"),
            status=r["status"],
            approvalsCount=r["approvals_count"],
            requiredQuorum=r["required_quorum"],
            expiresAt=r["expires_at"],
            createdAt=r["created_at"],
            updatedAt=r["updated_at"],
        )

    def list_proposals(self, *, group_id: str) -> list[Proposal]:
        rows = self._conn.execute(
            "SELECT * FROM proposals WHERE group_id = ? ORDER BY created_at DESC",
            (group_id,),
        ).fetchall()
        return [self._row_to_proposal(r) for r in rows]

    def decide_proposal(
        self,
        proposal_id: str,
        payload: ProposalDecisionInput,
        *,
        ctx: RequestContext,
    ) -> Proposal | None:
        r = self._conn.execute(
            "SELECT * FROM proposals WHERE id = ?", (proposal_id,)
        ).fetchone()
        if not r:
            return None
        if r["group_id"] != ctx.group_id:
            raise CrossGroupAccessError("Proposal belongs to another SHG group.")

        now = _utc_now()
        approvals = int(r["approvals_count"])
        status = r["status"]
        if payload.decision == "approved":
            approvals += 1
            if approvals >= int(r["required_quorum"]):
                status = "approved"
        else:
            status = "rejected"

        self._conn.execute(
            "UPDATE proposals SET approvals_count = ?, status = ?, updated_at = ? WHERE id = ?",
            (approvals, status, now, proposal_id),
        )
        self._write_audit_event(
            group_id=ctx.group_id,
            entity_type="proposal",
            entity_id=proposal_id,
            action="proposal_decided",
            actor_id=ctx.user_id,
            actor_role=ctx.role,
            details={
                "decision": payload.decision,
                "channel": payload.channel,
                "status": status,
                "approvalsCount": approvals,
            },
            timestamp=now,
        )
        self._conn.commit()
        updated = self._conn.execute(
            "SELECT * FROM proposals WHERE id = ?", (proposal_id,)
        ).fetchone()
        return self._row_to_proposal(updated)

    def get_payout_summary(
        self, order_id: str, *, group_id: str
    ) -> OrderPayoutSummary | None:
        order = self.get_order(order_id, group_id=group_id)
        if not order:
            return None

        rows = self._conn.execute(
            "SELECT * FROM payout_items WHERE order_id = ? AND group_id = ? ORDER BY id",
            (order_id, group_id),
        ).fetchall()

        if not rows:
            rate_dec = round_money(
                order.fairWageFloorPerUnit or order.quotedRatePerUnit,
                field_name="pieceRate",
            )
            net_str = format_inr(rate_dec * Decimal(order.quantity))
            stage = "work_done"
            if order.quorumApproved and order.buyerPaid and order.qualityPassed:
                stage = "payout_approved"
            elif order.buyerPaid and order.qualityPassed:
                stage = "buyer_paid"
            elif order.qualityPassed:
                stage = "quality_passed"
            return OrderPayoutSummary(
                orderId=order.id,
                groupId=order.groupId,
                stage=stage,  # type: ignore[arg-type]
                qualityPassed=order.qualityPassed,
                buyerPaid=order.buyerPaid,
                quorumApproved=order.quorumApproved,
                releaseAllowed=(
                    order.qualityPassed and order.buyerPaid and order.quorumApproved
                ),
                totalGrossPayout=net_str,
                totalDeductions="0.00",
                totalNetPayout=net_str,
                totalUnits=order.quantity,
                status="approved" if order.quorumApproved else "pending",
                members=[],
            )

        members = [
            PayoutMemberItem(
                memberId=r["member_id"],
                memberName=r["member_name"],
                taskName=r["task_name"],
                loggedQuantity=r["logged_quantity"],
                acceptedQuantity=r["accepted_quantity"],
                reworkQuantity=r["rework_quantity"],
                rejectedQuantity=r["rejected_quantity"],
                unitLabel=r["unit_label"],
                pieceRate=r["piece_rate"],
                grossAmount=r["gross_piece_earnings"],
                bonus=r["bonus"],
                deductions=r["deductions"],
                netAmount=r["net_payout"],
                stage=r["stage"],
                status=r["status"],
                explanationText=r["explanation_text"],
                explanationFacts=json.loads(r["explanation_facts_json"] or "{}"),
            )
            for r in rows
        ]
        total_gross = sum((Decimal(m.grossAmount) for m in members), Decimal("0.00"))
        total_ded = sum((Decimal(m.deductions) for m in members), Decimal("0.00"))
        total_net = sum((Decimal(m.netAmount) for m in members), Decimal("0.00"))
        total_units = sum(m.acceptedQuantity for m in members)
        stage = "work_done"
        if order.quorumApproved and order.buyerPaid and order.qualityPassed:
            stage = "payout_approved"
        elif order.buyerPaid and order.qualityPassed:
            stage = "buyer_paid"
        elif order.qualityPassed:
            stage = "quality_passed"
        all_approved = all(m.status in {"approved", "paid"} for m in members)

        return OrderPayoutSummary(
            orderId=order.id,
            groupId=order.groupId,
            stage=stage,  # type: ignore[arg-type]
            qualityPassed=order.qualityPassed,
            buyerPaid=order.buyerPaid,
            quorumApproved=order.quorumApproved,
            releaseAllowed=(
                order.qualityPassed and order.buyerPaid and order.quorumApproved
            ),
            totalGrossPayout=format_inr(total_gross),
            totalDeductions=format_inr(total_ded),
            totalNetPayout=format_inr(total_net),
            totalUnits=total_units,
            status="approved" if (order.quorumApproved or all_approved) else "pending",
            members=members,
        )

    def approve_payout(
        self, order_id: str, *, ctx: RequestContext
    ) -> OrderPayoutSummary | None:
        order = self.get_order(order_id, group_id=ctx.group_id)
        if not order:
            return None

        now = _utc_now()
        self._conn.execute(
            """
            UPDATE orders
            SET quorum_approved = 1, buyer_paid = 1, quality_passed = 1,
                status = 'payout_ready', updated_at = ?
            WHERE id = ? AND group_id = ?
            """,
            (now, order_id, ctx.group_id),
        )
        self._conn.execute(
            """
            UPDATE payout_items
            SET status = 'approved', stage = 'payout_approved', updated_at = ?
            WHERE order_id = ? AND group_id = ?
            """,
            (now, order_id, ctx.group_id),
        )
        self._write_audit_event(
            group_id=ctx.group_id,
            entity_type="payout",
            entity_id=order_id,
            action="payout_approved",
            actor_id=ctx.user_id,
            actor_role=ctx.role,
            details={"orderCode": order.code, "approvedByRole": ctx.role},
            timestamp=now,
        )
        self._conn.commit()
        return self.get_payout_summary(order_id, group_id=ctx.group_id)

    def record_work_log(
        self,
        payload: WorkLogInput,
        *,
        ctx: RequestContext,
        idempotency_key: str | None = None,
    ) -> WorkLogResponse | None:
        if idempotency_key:
            existing = self._conn.execute(
                "SELECT id, order_id, group_id, units_completed, status FROM work_logs WHERE idempotency_key = ?",
                (idempotency_key,),
            ).fetchone()
            if existing:
                if existing["group_id"] != ctx.group_id:
                    raise CrossGroupAccessError(
                        "Idempotency-Key belongs to another SHG group."
                    )
                return WorkLogResponse(
                    id=existing["id"],
                    orderId=existing["order_id"],
                    groupId=existing["group_id"],
                    unitsCompleted=existing["units_completed"],
                    status=existing["status"],
                    deduplicated=True,
                )

        order = self.get_order(payload.orderId, group_id=ctx.group_id)
        if not order:
            return None

        now = _utc_now()
        log_id = str(uuid.uuid4())
        member_id = payload.memberId or ctx.user_id
        hours_str = format_inr(payload.hoursWorked, field_name="hoursWorked")

        self._conn.execute(
            """
            INSERT INTO work_logs (
                id, group_id, order_id, task_id, assignment_id, member_id,
                member_name, units_completed, unit, hours_worked, notes,
                status, idempotency_key, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                log_id,
                ctx.group_id,
                payload.orderId,
                None,
                None,
                member_id,
                payload.memberName,
                payload.unitsCompleted,
                payload.unit,
                hours_str,
                payload.notes,
                "recorded",
                idempotency_key,
                now,
            ),
        )
        self._write_audit_event(
            group_id=ctx.group_id,
            entity_type="work_log",
            entity_id=log_id,
            action="work_log_recorded",
            actor_id=ctx.user_id,
            actor_role=ctx.role,
            details={
                "orderId": payload.orderId,
                "unitsCompleted": payload.unitsCompleted,
                "unit": payload.unit,
                "idempotencyKey": idempotency_key,
            },
            timestamp=now,
        )
        self._conn.commit()
        return WorkLogResponse(
            id=log_id,
            orderId=payload.orderId,
            groupId=ctx.group_id,
            unitsCompleted=payload.unitsCompleted,
            status="recorded",
            deduplicated=False,
        )

    def list_agent_events(
        self, *, group_id: str, order_id: str | None = None
    ) -> list[AgentEvent]:
        if order_id:
            # Verify caller is allowed to view the target order when filtering by order_id
            self.get_order(order_id, group_id=group_id)
            rows = self._conn.execute(
                "SELECT * FROM agent_events WHERE group_id = ? AND order_id = ? ORDER BY timestamp DESC",
                (group_id, order_id),
            ).fetchall()
        else:
            rows = self._conn.execute(
                "SELECT * FROM agent_events WHERE group_id = ? ORDER BY timestamp DESC",
                (group_id,),
            ).fetchall()
        return [
            AgentEvent(
                id=r["id"],
                groupId=r["group_id"],
                orderId=r["order_id"],
                agentName=r["agent_name"],
                eventType=r["event_type"],
                message=r["message"],
                status=r["status"],
                requiresApproval=bool(r["requires_approval"]),
                timestamp=r["timestamp"],
                metadata=json.loads(r["metadata_json"] or "{}"),
            )
            for r in rows
        ]

    # ------------------------------------------------------------------
    # Group-scoped lookups & persistence helpers for UNNATI AI agents
    # ------------------------------------------------------------------

    def list_group_members(self, *, group_id: str) -> list[dict[str, object]]:
        with self._lock:
            rows = self._conn.execute(
                """
                SELECT * FROM members
                WHERE group_id = ?
                ORDER BY created_at ASC, id ASC
                """,
                (group_id,),
            ).fetchall()
        members: list[dict[str, object]] = []
        for r in rows:
            members.append(
                {
                    "id": r["id"],
                    "group_id": r["group_id"],
                    "name": r["name"],
                    "role": r["role"],
                    "skills": json.loads(r["skills_json"] or "[]"),
                    "available_capacity": int(r["available_capacity"]),
                    "current_assigned_load": int(r["current_assigned_load"]),
                    "is_available": bool(r["is_available"]),
                    "language": r["language"],
                    "consent_recorded": bool(r["consent_recorded"]),
                }
            )
        return members

    def list_active_orders_for_group(self, *, group_id: str) -> list[Order]:
        with self._lock:
            rows = self._conn.execute(
                """
                SELECT * FROM orders
                WHERE group_id = ? AND status != 'completed'
                ORDER BY deadline_days ASC, created_at DESC
                """,
                (group_id,),
            ).fetchall()
        return [self._row_to_order(r) for r in rows]

    def get_order_work_context(
        self, order_id: str, *, group_id: str
    ) -> dict[str, object] | None:
        with self._lock:
            order = self.get_order(order_id, group_id=group_id)
            if not order:
                return None

            grp_row = self._conn.execute(
                "SELECT * FROM groups WHERE id = ?", (group_id,)
            ).fetchone()
            group_info = (
                {
                    "id": grp_row["id"],
                    "name": grp_row["name"],
                    "primary_language": grp_row["primary_language"],
                    "fairness_weights": json.loads(
                        grp_row["fairness_weights_json"] or "{}"
                    ),
                }
                if grp_row
                else {
                    "id": group_id,
                    "name": order.shgName,
                    "primary_language": "en",
                    "fairness_weights": {},
                }
            )

            members = self.list_group_members(group_id=group_id)

            tasks_rows = self._conn.execute(
                "SELECT * FROM tasks WHERE order_id = ? AND group_id = ? ORDER BY created_at ASC",
                (order_id, group_id),
            ).fetchall()
            tasks = [
                {
                    "id": r["id"],
                    "order_id": r["order_id"],
                    "title": r["title"],
                    "required_skill": r["required_skill"],
                    "quantity_required": int(r["quantity_required"]),
                    "unit": r["unit"],
                    "due_date": r["due_date"],
                    "status": r["status"],
                }
                for r in tasks_rows
            ]

            assign_rows = self._conn.execute(
                "SELECT * FROM assignments WHERE order_id = ? AND group_id = ? ORDER BY created_at ASC",
                (order_id, group_id),
            ).fetchall()
            assignments = [
                {
                    "id": r["id"],
                    "task_id": r["task_id"],
                    "member_id": r["member_id"],
                    "assigned_quantity": int(r["assigned_quantity"]),
                    "unit": r["unit"],
                    "due_date": r["due_date"],
                    "status": r["status"],
                    "skill_score": r["skill_score"],
                    "capacity_score": r["capacity_score"],
                    "balance_score": r["balance_score"],
                    "composite_score": r["composite_score"],
                    "reason": r["reason"],
                }
                for r in assign_rows
            ]

            log_rows = self._conn.execute(
                "SELECT * FROM work_logs WHERE order_id = ? AND group_id = ? ORDER BY created_at DESC",
                (order_id, group_id),
            ).fetchall()
            work_logs = [
                {
                    "id": r["id"],
                    "member_id": r["member_id"],
                    "member_name": r["member_name"],
                    "units_completed": int(r["units_completed"]),
                    "unit": r["unit"],
                    "hours_worked": r["hours_worked"],
                    "notes": r["notes"] or "",
                    "status": r["status"],
                    "created_at": r["created_at"],
                }
                for r in log_rows
            ]

            qc_rows = self._conn.execute(
                "SELECT * FROM quality_checks WHERE order_id = ? AND group_id = ? ORDER BY created_at DESC",
                (order_id, group_id),
            ).fetchall()
            quality_checks = [
                {
                    "id": r["id"],
                    "checkpoint_stage": r["checkpoint_stage"],
                    "label": r["label"],
                    "passed": bool(r["passed"]),
                    "inspected_quantity": int(r["inspected_quantity"]),
                    "accepted_quantity": int(r["accepted_quantity"]),
                    "rework_quantity": int(r["rework_quantity"]),
                    "rejected_quantity": int(r["rejected_quantity"]),
                    "checked_by": r["checked_by"],
                    "notes": r["notes"] or "",
                }
                for r in qc_rows
            ]

            defect_rows = self._conn.execute(
                "SELECT * FROM defects WHERE order_id = ? AND group_id = ? ORDER BY created_at DESC",
                (order_id, group_id),
            ).fetchall()
            defects = [
                {
                    "id": r["id"],
                    "issue_type": r["issue_type"],
                    "affected_quantity": int(r["affected_quantity"]),
                    "severity": r["severity"],
                    "notes": r["notes"] or "",
                    "reported_by": r["reported_by"],
                }
                for r in defect_rows
            ]

            rework_rows = self._conn.execute(
                "SELECT * FROM rework_records WHERE order_id = ? AND group_id = ? ORDER BY created_at DESC",
                (order_id, group_id),
            ).fetchall()
            rework_records = [
                {
                    "id": r["id"],
                    "assigned_member_id": r["assigned_member_id"],
                    "rework_quantity": int(r["rework_quantity"]),
                    "follow_up_notes": r["follow_up_notes"] or "",
                    "recheck_passed": bool(r["recheck_passed"]),
                }
                for r in rework_rows
            ]

            ce_row = self._conn.execute(
                """
                SELECT * FROM cost_estimates
                WHERE order_id = ? AND group_id = ?
                ORDER BY version DESC LIMIT 1
                """,
                (order_id, group_id),
            ).fetchone()
            latest_cost_estimate = (
                {
                    "id": ce_row["id"],
                    "version": int(ce_row["version"]),
                    "order_quantity": int(ce_row["order_quantity"]),
                    "pricing_mode": ce_row["pricing_mode"],
                    "target_pct": ce_row["target_pct"],
                    "total_material_cost": ce_row["total_material_cost"],
                    "total_labour_cost": ce_row["total_labour_cost"],
                    "packaging_cost": ce_row["packaging_cost"],
                    "transport_cost": ce_row["transport_cost"],
                    "utilities_cost": ce_row["utilities_cost"],
                    "shared_overhead_cost": ce_row["shared_overhead_cost"],
                    "wastage_buffer_cost": ce_row["wastage_buffer_cost"],
                    "total_cost": ce_row["total_cost"],
                    "cost_per_unit": ce_row["cost_per_unit"],
                    "minimum_viable_price": ce_row["minimum_viable_price"],
                    "recommended_price": ce_row["recommended_price"],
                    "price_per_unit": ce_row["price_per_unit"],
                    "expected_profit": ce_row["expected_profit"],
                    "recommended_markup_pct": ce_row["recommended_markup_pct"],
                    "recommended_margin_pct": ce_row["recommended_margin_pct"],
                    "buyer_offer": ce_row["buyer_offer"],
                    "buyer_offer_status": ce_row["buyer_offer_status"],
                    "wage_floor_ok": bool(ce_row["wage_floor_ok"]),
                    "warnings": json.loads(ce_row["warnings_json"] or "[]"),
                    "breakdown": json.loads(ce_row["breakdown_json"] or "{}"),
                }
                if ce_row
                else None
            )

            readiness = self.get_order_readiness(order_id, group_id=group_id)
            payout = self.get_payout_summary(order_id, group_id=group_id)

        return {
            "order": order.model_dump(),
            "group": group_info,
            "members": members,
            "tasks": tasks,
            "assignments": assignments,
            "work_logs": work_logs,
            "quality_checks": quality_checks,
            "defects": defects,
            "rework_records": rework_records,
            "latest_cost_estimate": latest_cost_estimate,
            "readiness": readiness.model_dump() if readiness else None,
            "payout_summary": payout.model_dump() if payout else None,
        }

    def create_pending_proposal(
        self,
        *,
        group_id: str,
        order_id: str,
        proposal_type: str,
        title: str,
        summary: str,
        plain_explanation: str = "",
        proposed_rate_per_unit: str | Decimal | int | float,
        fair_wage_floor_per_unit: str | Decimal | int | float,
        total_cost: str | Decimal | int | float | None = None,
        recommended_price: str | Decimal | int | float | None = None,
        buyer_offer: str | Decimal | int | float | None = None,
        warnings: list[str] | None = None,
        payload: dict[str, object] | None = None,
        required_quorum: int = 3,
        expires_days: int = 7,
        actor_id: str = "unnati-agent",
        actor_role: str = "agent",
    ) -> Proposal:
        with self._lock:
            order = self.get_order(order_id, group_id=group_id)
            if not order:
                raise ValueError(f"Order '{order_id}' not found for group '{group_id}'.")

            now = _utc_now()
            expires_at = _future_utc(expires_days)
            proposal_id = str(uuid.uuid4())

            rate_str = format_inr(
                round_money(proposed_rate_per_unit, field_name="proposedRatePerUnit"),
                field_name="proposedRatePerUnit",
            )
            floor_str = format_inr(
                round_money(fair_wage_floor_per_unit, field_name="fairWageFloorPerUnit"),
                field_name="fairWageFloorPerUnit",
            )
            total_cost_str = (
                format_inr(
                    round_money(total_cost, field_name="totalCost"),
                    field_name="totalCost",
                )
                if total_cost is not None
                else None
            )
            rec_price_str = (
                format_inr(
                    round_money(recommended_price, field_name="recommendedPrice"),
                    field_name="recommendedPrice",
                )
                if recommended_price is not None
                else None
            )
            buyer_offer_str = (
                format_inr(
                    round_money(buyer_offer, field_name="buyerOffer"),
                    field_name="buyerOffer",
                )
                if buyer_offer is not None
                else None
            )

            self._conn.execute(
                """
                INSERT INTO proposals (
                    id, group_id, order_id, proposal_type, title, summary,
                    plain_explanation, proposed_rate_per_unit, fair_wage_floor_per_unit,
                    total_cost, recommended_price, buyer_offer, warnings_json,
                    payload_json, status, approvals_count, required_quorum,
                    expires_at, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 0, ?, ?, ?, ?)
                """,
                (
                    proposal_id,
                    group_id,
                    order_id,
                    proposal_type,
                    title,
                    summary,
                    plain_explanation,
                    rate_str,
                    floor_str,
                    total_cost_str,
                    rec_price_str,
                    buyer_offer_str,
                    json.dumps(list(warnings or [])),
                    json.dumps(dict(payload or {}), default=str),
                    max(1, int(required_quorum)),
                    expires_at,
                    now,
                    now,
                ),
            )
            self._write_audit_event(
                group_id=group_id,
                entity_type="proposal",
                entity_id=proposal_id,
                action="pending_proposal_created",
                actor_id=actor_id,
                actor_role=actor_role,
                details={
                    "orderId": order_id,
                    "proposalType": proposal_type,
                    "status": "pending",
                    "requiredQuorum": max(1, int(required_quorum)),
                },
                timestamp=now,
            )
            self._conn.commit()
            row = self._conn.execute(
                "SELECT * FROM proposals WHERE id = ?", (proposal_id,)
            ).fetchone()
            return self._row_to_proposal(row)

    def record_agent_run(
        self,
        *,
        run_id: str | None = None,
        group_id: str,
        order_id: str | None = None,
        trigger_event: str,
        supervisor_plan: str = "",
        status: str = "running",
        critic_passed: bool = False,
        started_at: str | None = None,
        completed_at: str | None = None,
    ) -> dict[str, object]:
        with self._lock:
            rid = run_id or str(uuid.uuid4())
            now = started_at or _utc_now()
            self._conn.execute(
                """
                INSERT INTO agent_runs (
                    id, group_id, order_id, trigger_event, supervisor_plan,
                    status, critic_passed, started_at, completed_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    rid,
                    group_id,
                    order_id,
                    trigger_event,
                    supervisor_plan,
                    status,
                    1 if critic_passed else 0,
                    now,
                    completed_at,
                ),
            )
            self._conn.commit()
            row = self._conn.execute(
                "SELECT * FROM agent_runs WHERE id = ?", (rid,)
            ).fetchone()
            return dict(row)

    def update_agent_run(
        self,
        *,
        run_id: str,
        group_id: str,
        supervisor_plan: str | None = None,
        status: str | None = None,
        critic_passed: bool | None = None,
        completed_at: str | None = None,
    ) -> dict[str, object] | None:
        with self._lock:
            existing = self._conn.execute(
                "SELECT * FROM agent_runs WHERE id = ?", (run_id,)
            ).fetchone()
            if not existing:
                return None
            if existing["group_id"] != group_id:
                raise CrossGroupAccessError("Agent run belongs to another SHG group.")

            new_plan = (
                supervisor_plan
                if supervisor_plan is not None
                else existing["supervisor_plan"]
            )
            new_status = status if status is not None else existing["status"]
            new_critic = (
                (1 if critic_passed else 0)
                if critic_passed is not None
                else existing["critic_passed"]
            )
            new_completed = (
                completed_at
                if completed_at is not None
                else existing["completed_at"]
            )
            self._conn.execute(
                """
                UPDATE agent_runs
                SET supervisor_plan = ?, status = ?, critic_passed = ?, completed_at = ?
                WHERE id = ?
                """,
                (new_plan, new_status, new_critic, new_completed, run_id),
            )
            self._conn.commit()
            updated = self._conn.execute(
                "SELECT * FROM agent_runs WHERE id = ?", (run_id,)
            ).fetchone()
            return dict(updated)

    def list_agent_runs(
        self, *, group_id: str, order_id: str | None = None
    ) -> list[dict[str, object]]:
        with self._lock:
            if order_id:
                self.get_order(order_id, group_id=group_id)
                rows = self._conn.execute(
                    "SELECT * FROM agent_runs WHERE group_id = ? AND order_id = ? ORDER BY started_at DESC",
                    (group_id, order_id),
                ).fetchall()
            else:
                rows = self._conn.execute(
                    "SELECT * FROM agent_runs WHERE group_id = ? ORDER BY started_at DESC",
                    (group_id,),
                ).fetchall()
            return [
                {
                    "id": r["id"],
                    "group_id": r["group_id"],
                    "order_id": r["order_id"],
                    "trigger_event": r["trigger_event"],
                    "supervisor_plan": r["supervisor_plan"],
                    "status": r["status"],
                    "critic_passed": bool(r["critic_passed"]),
                    "started_at": r["started_at"],
                    "completed_at": r["completed_at"],
                }
                for r in rows
            ]

    def record_tool_call(
        self,
        *,
        group_id: str,
        agent_run_id: str,
        agent_name: str,
        tool_name: str,
        arguments: dict[str, object],
        result: dict[str, object],
        status: str = "succeeded",
        call_id: str | None = None,
    ) -> dict[str, object]:
        with self._lock:
            cid = call_id or str(uuid.uuid4())
            now = _utc_now()
            self._conn.execute(
                """
                INSERT INTO tool_calls (
                    id, group_id, agent_run_id, agent_name, tool_name,
                    arguments_json, result_json, status, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    cid,
                    group_id,
                    agent_run_id,
                    agent_name,
                    tool_name,
                    json.dumps(arguments, default=str),
                    json.dumps(result, default=str),
                    status,
                    now,
                ),
            )
            self._conn.commit()
            return {
                "id": cid,
                "group_id": group_id,
                "agent_run_id": agent_run_id,
                "agent_name": agent_name,
                "tool_name": tool_name,
                "arguments": arguments,
                "result": result,
                "status": status,
                "created_at": now,
            }

    def list_tool_calls(
        self, *, group_id: str, agent_run_id: str | None = None
    ) -> list[dict[str, object]]:
        with self._lock:
            if agent_run_id:
                rows = self._conn.execute(
                    "SELECT * FROM tool_calls WHERE group_id = ? AND agent_run_id = ? ORDER BY created_at ASC",
                    (group_id, agent_run_id),
                ).fetchall()
            else:
                rows = self._conn.execute(
                    "SELECT * FROM tool_calls WHERE group_id = ? ORDER BY created_at ASC",
                    (group_id,),
                ).fetchall()
            return [
                {
                    "id": r["id"],
                    "group_id": r["group_id"],
                    "agent_run_id": r["agent_run_id"],
                    "agent_name": r["agent_name"],
                    "tool_name": r["tool_name"],
                    "arguments": json.loads(r["arguments_json"] or "{}"),
                    "result": json.loads(r["result_json"] or "{}"),
                    "status": r["status"],
                    "created_at": r["created_at"],
                }
                for r in rows
            ]

    def record_agent_event(
        self,
        *,
        group_id: str,
        order_id: str | None,
        agent_name: str,
        event_type: str,
        message: str,
        status: str = "completed",
        requires_approval: bool = False,
        metadata: dict[str, object] | None = None,
        event_id: str | None = None,
    ) -> AgentEvent:
        with self._lock:
            eid = event_id or str(uuid.uuid4())
            now = _utc_now()
            meta = dict(metadata or {})
            self._conn.execute(
                """
                INSERT INTO agent_events (
                    id, group_id, order_id, agent_name, event_type,
                    message, status, requires_approval, timestamp, metadata_json
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    eid,
                    group_id,
                    order_id,
                    agent_name,
                    event_type,
                    message,
                    status,
                    1 if requires_approval else 0,
                    now,
                    json.dumps(meta, default=str),
                ),
            )
            self._conn.commit()
            return AgentEvent(
                id=eid,
                groupId=group_id,
                orderId=order_id,
                agentName=agent_name,
                eventType=event_type,
                message=message,
                status=status,  # type: ignore[arg-type]
                requiresApproval=requires_approval,
                timestamp=now,
                metadata=meta,
            )

    def upsert_agent_memory(
        self, *, group_id: str, memory_key: str, memory_value: dict[str, object]
    ) -> None:
        with self._lock:
            now = _utc_now()
            existing = self._conn.execute(
                "SELECT id FROM agent_memory WHERE group_id = ? AND memory_key = ?",
                (group_id, memory_key),
            ).fetchone()
            if existing:
                self._conn.execute(
                    "UPDATE agent_memory SET memory_value_json = ?, updated_at = ? WHERE id = ?",
                    (json.dumps(memory_value, default=str), now, existing["id"]),
                )
            else:
                self._conn.execute(
                    """
                    INSERT INTO agent_memory (id, group_id, memory_key, memory_value_json, updated_at)
                    VALUES (?, ?, ?, ?, ?)
                    """,
                    (
                        str(uuid.uuid4()),
                        group_id,
                        memory_key,
                        json.dumps(memory_value, default=str),
                        now,
                    ),
                )
            self._conn.commit()

    def get_agent_memory(
        self, *, group_id: str, memory_key: str
    ) -> dict[str, object] | None:
        with self._lock:
            row = self._conn.execute(
                "SELECT memory_value_json FROM agent_memory WHERE group_id = ? AND memory_key = ?",
                (group_id, memory_key),
            ).fetchone()
            if not row:
                return None
            return json.loads(row["memory_value_json"] or "{}")


_DB_INSTANCE: UnnatiDatabase | None = None


def get_db() -> UnnatiDatabase:
    """Return singleton database instance."""
    global _DB_INSTANCE
    if _DB_INSTANCE is None:
        _DB_INSTANCE = UnnatiDatabase()
    return _DB_INSTANCE
