"""SQLite-backed repository with full UNNATI schema, idempotency, and audit trail."""

from __future__ import annotations

import asyncio
import hashlib
import hmac
import json
import secrets
import sqlite3
import threading
import uuid
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from pathlib import Path

from app.approvals import (
    ApprovalDecision,
    MemberReply,
    calculate_required_approvals,
    evaluate_quorum,
    parse_approval_reply,
)
from app.core.auth import RequestContext, create_session_token
from app.core.config import get_settings
from app.core.sms import (
    SmsDeliveryError,
    mask_mobile_number,
    normalize_indian_mobile,
    send_otp_sms,
    verify_twilio_service_otp,
)
from app.engines.allocation_engine import (
    MemberCapacityProfile,
    TaskAllocationRequest,
    recommend_allocation as engine_recommend_allocation,
)
from app.engines.cost_engine import (
    CostEstimateInput,
    MaterialLineItem,
    calculate_order_cost as engine_calculate_order_cost,
)
from app.engines.money import format_inr, round_money
from app.engines.payout_engine import (
    MemberWorkInput,
    calculate_payouts as engine_calculate_payouts,
)
from app.engines.wage_floor import check_wage_floor as engine_check_wage_floor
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
    SEED_MATERIAL_STOCK,
    SEED_MEMBERS,
    SEED_ORDERS,
    SEED_PAYOUT_SUMMARIES,
    SEED_PROPOSALS,
)
from app.schemas.api import (
    AgentEvent,
    AllocationApproveInput,
    AllocationApproveResponse,
    AllocationRequestInput,
    AllocationResponse,
    ApprovalRequestCreateInput,
    ApprovalRequestRecord,
    AssignmentPatchInput,
    AssignmentSchema,
    AuditEvent,
    BuyerMilestoneResponse,
    BuyerPaymentConfirmInput,
    CostEstimateRequest,
    CostEstimateResponse,
    CostingSnapshotCreateInput,
    CostingSnapshotResponse,
    CreateGroupInput,
    CreateMemberInput,
    CreateOrderInput,
    CreateProposalInput,
    DefectRecord,
    DemoResetResponse,
    DisputeCreateInput,
    DisputeRecord,
    EvidenceCreateInput,
    EvidenceProofRecord,
    GroupRegisterInput,
    GroupRegisterResponse,
    GroupSchema,
    MaterialStockItemSchema,
    MaterialStockPatchInput,
    MaterialStockUpsertInput,
    MemberSchema,
    Order,
    OrderItemSchema,
    OrderPayoutSummary,
    OrderReadiness,
    PayoutMemberItem,
    Proposal,
    ProposalDecisionInput,
    QualityCheckCreateInput,
    QualityCheckItem,
    QualityCheckMutationResponse,
    QualityCheckRecord,
    QualityChecksListResponse,
    ReworkRecord,
    ReworkResolveInput,
    SmsApprovalRequest,
    SmsApprovalResponse,
    UnitOption,
    UpdateMemberInput,
    WorkLogInput,
    WorkLogResponse,
)

SCHEMA_PATH = Path(__file__).resolve().parents[3] / "database" / "schema.sql"


class CrossGroupAccessError(PermissionError):
    """Raised when a caller attempts to read or mutate another SHG group's record."""


class RolePermissionError(PermissionError):
    """Raised when a caller's role is not permitted for a protected action."""


class DomainValidationError(ValueError):
    """Raised when domain input or capacity constraints are violated."""


class PayoutGateError(ValueError):
    """Raised when quality, buyer payment, or quorum approval gates block payout release."""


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
        self._subscribers: list[
            tuple[asyncio.AbstractEventLoop, asyncio.Queue[AgentEvent], str, str | None]
        ] = []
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
        # Forward-compatible column migrations for existing local SQLite databases.
        migrations = (
            ("members", "mobile_e164", "TEXT"),
            ("members", "is_active", "INTEGER NOT NULL DEFAULT 1"),
            ("orders", "labor_rate_per_unit", "TEXT"),
            ("rework_records", "resolved_quantity", "INTEGER NOT NULL DEFAULT 0"),
            ("rework_records", "rejected_quantity", "INTEGER NOT NULL DEFAULT 0"),
            ("otp_challenges", "group_id", "TEXT"),
        )
        for tbl, col, ddl in migrations:
            existing_cols = {
                str(r["name"])
                for r in self._conn.execute(f"PRAGMA table_info({tbl})").fetchall()
            }
            if existing_cols and col not in existing_cols:
                self._conn.execute(f"ALTER TABLE {tbl} ADD COLUMN {col} {ddl}")
        self._conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_members_mobile_e164 ON members (mobile_e164)"
        )
        self._conn.commit()

    def _seed_if_empty(self) -> None:
        count = self._conn.execute("SELECT COUNT(*) FROM groups").fetchone()[0]
        if count == 0:
            self._insert_seed_data()

    def reset_demo_data(self, *, group_id: str = GROUP_1_ID) -> DemoResetResponse:
        """Idempotently reset one SHG group's tables and re-seed clean demo state."""
        group_scoped_tables = (
            "evidence_proofs",
            "allocation_approvals",
            "costing_snapshots",
            "material_stock",
            "buyer_payments",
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
        )
        with self._lock:
            cur = self._conn.cursor()
            for tbl in group_scoped_tables:
                cur.execute(f"DELETE FROM {tbl} WHERE group_id = ?", (group_id,))
            cur.execute("DELETE FROM groups WHERE id = ?", (group_id,))
            self._conn.commit()
            self._insert_seed_data(only_group_id=group_id)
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

    def _insert_seed_data(self, *, only_group_id: str | None = None) -> None:
        cur = self._conn.cursor()
        for grp in SEED_GROUPS:
            if only_group_id and grp["id"] != only_group_id:
                continue
            cur.execute(
                """
                INSERT INTO groups (id, name, primary_language, created_at)
                VALUES (?, ?, ?, ?)
                """,
                (grp["id"], grp["name"], grp["primary_language"], grp["created_at"]),
            )

        for m in SEED_MEMBERS:
            if only_group_id and m["group_id"] != only_group_id:
                continue
            cur.execute(
                """
                INSERT INTO members (
                    id, group_id, name, role, mobile_e164, skills_json, available_capacity,
                    current_assigned_load, is_available, is_active, language, consent_recorded,
                    consent_recorded_at, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    m["id"],
                    m["group_id"],
                    m["name"],
                    m["role"],
                    m.get("mobile_e164"),
                    json.dumps(m["skills"]),
                    m["available_capacity"],
                    m["current_assigned_load"],
                    1,
                    1,
                    m["language"],
                    1,
                    "2026-11-20T08:05:00Z",
                    "2026-11-20T08:05:00Z",
                ),
            )

        for order in SEED_ORDERS:
            if only_group_id and order.groupId != only_group_id:
                continue
            cur.execute(
                """
                INSERT INTO orders (
                    id, group_id, code, title, category, category_label, quantity, unit,
                    unit_json, deadline_days, due_date, quoted_rate_per_unit, total_amount,
                    buyer_name, shg_name, status, fair_wage_floor_per_unit, labor_rate_per_unit,
                    estimated_margin_pct, quality_checklist_json, items_json,
                    buyer_paid, quality_passed, quorum_approved, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
                    order.laborRatePerUnit,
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

        for order_id, summary in SEED_PAYOUT_SUMMARIES.items():
            if only_group_id and summary.groupId != only_group_id:
                continue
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

        for prop in SEED_PROPOSALS:
            if only_group_id and prop.groupId != only_group_id:
                continue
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

        for mat in SEED_MATERIAL_STOCK:
            if only_group_id and mat["group_id"] != only_group_id:
                continue
            cur.execute(
                """
                INSERT INTO material_stock (
                    id, group_id, order_id, material_name, unit,
                    purchased_qty, consumed_qty, unit_cost, supplier, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    mat["id"],
                    mat["group_id"],
                    mat["order_id"],
                    mat["material_name"],
                    mat["unit"],
                    mat["purchased_qty"],
                    mat["consumed_qty"],
                    mat["unit_cost"],
                    mat["supplier"],
                    mat["updated_at"],
                ),
            )

        for evt in SEED_AGENT_EVENTS:
            if only_group_id and evt.groupId != only_group_id:
                continue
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

        if only_group_id not in (None, GROUP_1_ID):
            self._conn.commit()
            return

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
        assign_id_1 = "61000000-0000-4000-8000-000000000611"
        assign_id_2 = "61000000-0000-4000-8000-000000000612"
        assign_id_3 = "61000000-0000-4000-8000-000000000613"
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
        garments_assignments = [
            (
                assign_id_1,
                MEMBER_G1_MEMBER_ID,
                35,
                "0.93",
                "Cut & panel preparation — skill match and balanced workload",
            ),
            (
                assign_id_2,
                MEMBER_G1_M4_ID,
                35,
                "0.92",
                "Assembly & finishing — skill match and balanced workload",
            ),
            (
                assign_id_3,
                MEMBER_G1_M5_ID,
                30,
                "0.90",
                "Labeling & bundle packing — skill match and balanced workload",
            ),
        ]
        for aid, mid, qty, comp_score, reason in garments_assignments:
            cur.execute(
                """
                INSERT INTO assignments (
                    id, group_id, order_id, task_id, member_id, assigned_quantity,
                    unit, due_date, status, skill_score, capacity_score, balance_score,
                    composite_score, reason, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    aid,
                    GROUP_1_ID,
                    ORDER_G1_GARMENTS_ID,
                    task_id,
                    mid,
                    qty,
                    "sets",
                    "2026-12-14T12:00:00Z",
                    "done",
                    "1.00",
                    "0.90",
                    "0.85",
                    comp_score,
                    reason,
                    "2026-12-01T10:05:00Z",
                    "2026-12-02T17:00:00Z",
                ),
            )

        garments_work_logs = [
            (
                "62000000-0000-4000-8000-000000000621",
                assign_id_1,
                MEMBER_G1_MEMBER_ID,
                "Member A (Demo)",
                35,
                "6.00",
                "Cut & panel preparation",
                "seed-idem-garments-1",
                "2026-12-02T16:30:00Z",
            ),
            (
                "62000000-0000-4000-8000-000000000623",
                assign_id_2,
                MEMBER_G1_M4_ID,
                "Member B (Demo)",
                35,
                "6.00",
                "Assembly & finishing",
                "seed-idem-garments-2",
                "2026-12-02T16:40:00Z",
            ),
            (
                "62000000-0000-4000-8000-000000000624",
                assign_id_3,
                MEMBER_G1_M5_ID,
                "Member C (Demo)",
                30,
                "5.00",
                "Labeling & bundle packing",
                "seed-idem-garments-3",
                "2026-12-02T16:50:00Z",
            ),
        ]
        for wlid, aid, mid, mname, units, hrs, notes, idem, ts in garments_work_logs:
            cur.execute(
                """
                INSERT INTO work_logs (
                    id, group_id, order_id, task_id, assignment_id, member_id,
                    member_name, units_completed, unit, hours_worked, notes,
                    status, idempotency_key, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    wlid,
                    GROUP_1_ID,
                    ORDER_G1_GARMENTS_ID,
                    task_id,
                    aid,
                    mid,
                    mname,
                    units,
                    "sets",
                    hrs,
                    notes,
                    "verified",
                    idem,
                    ts,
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
                _future_utc(7),
                "2026-12-02T09:30:00Z",
            ),
        )
        seeded_approvals = [
            (
                "81000000-0000-4000-8000-000000000811",
                MEMBER_G1_LEADER_ID,
                "app",
                "YES 1",
                "2026-12-02T10:00:00Z",
            ),
            (
                "81000000-0000-4000-8000-000000000812",
                MEMBER_G1_M4_ID,
                "sms",
                "YES 1",
                "2026-12-02T10:15:00Z",
            ),
        ]
        for app_id, mid, channel, raw_reply, replied_at in seeded_approvals:
            cur.execute(
                """
                INSERT INTO approvals (
                    id, group_id, approval_request_id, member_id, channel,
                    raw_reply, decision, replied_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    app_id,
                    GROUP_1_ID,
                    req_id,
                    mid,
                    channel,
                    raw_reply,
                    "approved",
                    replied_at,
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
            laborRatePerUnit=(
                r["labor_rate_per_unit"]
                if "labor_rate_per_unit" in r.keys()
                else None
            ),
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
                buyer_name, shg_name, status, fair_wage_floor_per_unit, labor_rate_per_unit,
                estimated_margin_pct, quality_checklist_json, items_json,
                buyer_paid, quality_passed, quorum_approved, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
                order.laborRatePerUnit,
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
        rw_row = self._conn.execute(
            """
            SELECT
                COALESCE(SUM(resolved_quantity), 0) AS resolved,
                COALESCE(SUM(rejected_quantity), 0) AS rew_rejected
            FROM rework_records
            WHERE order_id = ? AND group_id = ?
            """,
            (order_id, group_id),
        ).fetchone()
        inspected_qty = int(qc_row["inspected"] or 0)
        rw_resolved = int(rw_row["resolved"] or 0) if rw_row else 0
        rw_rejected = int(rw_row["rew_rejected"] or 0) if rw_row else 0
        rw_accepted = max(0, rw_resolved - rw_rejected)
        accepted_qty = int(qc_row["accepted"] or 0) + rw_accepted
        rework_qty = max(0, int(qc_row["rework"] or 0) - rw_resolved)
        rejected_qty = int(qc_row["rejected"] or 0) + rw_rejected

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

    def subscribe_agent_events(
        self,
        *,
        loop: asyncio.AbstractEventLoop,
        group_id: str,
        order_id: str | None = None,
    ) -> asyncio.Queue[AgentEvent]:
        queue: asyncio.Queue[AgentEvent] = asyncio.Queue(maxsize=256)
        with self._lock:
            self._subscribers.append((loop, queue, group_id, order_id))
        return queue

    def unsubscribe_agent_events(self, queue: asyncio.Queue[AgentEvent]) -> None:
        with self._lock:
            self._subscribers = [
                sub for sub in self._subscribers if sub[1] is not queue
            ]

    def _notify_subscribers(self, event: AgentEvent) -> None:
        with self._lock:
            subs = list(self._subscribers)
        for loop, queue, sub_group_id, sub_order_id in subs:
            if sub_group_id != event.groupId:
                continue
            if sub_order_id and event.orderId and event.orderId != sub_order_id:
                continue
            try:
                if not loop.is_closed():
                    loop.call_soon_threadsafe(queue.put_nowait, event)
            except Exception:
                # Drop or skip saturated/closed loops safely
                pass

    @staticmethod
    def _format_payout_explanation(
        *,
        member_name: str,
        accepted_qty: int,
        rework_qty: int,
        unit_label: str,
        piece_rate: str,
        bonus: str,
        deductions: str,
        net_payout: str,
        stage: str,
        language: str = "en",
    ) -> str:
        lang = (language or "en").split("-")[0].strip().lower()
        if lang == "mr":
            text = (
                f"{member_name}: स्वीकारलेले {accepted_qty} {unit_label} x ₹{piece_rate} = "
                f"₹{net_payout} (बोनस ₹{bonus}, कपात ₹{deductions}, टप्पा: {stage})."
            )
            if rework_qty > 0:
                text += f" {rework_qty} {unit_label} दुरुस्तीसाठी बाकी आहेत."
            return text
        if lang == "hi":
            text = (
                f"{member_name}: स्वीकृत {accepted_qty} {unit_label} x ₹{piece_rate} = "
                f"₹{net_payout} (बोनस ₹{bonus}, कटौती ₹{deductions}, चरण: {stage})."
            )
            if rework_qty > 0:
                text += f" {rework_qty} {unit_label} रीवर्क के लिए लंबित हैं।"
            return text
        text = (
            f"{member_name}: {accepted_qty} accepted {unit_label} at ₹{piece_rate}/{unit_label} = "
            f"₹{net_payout} (bonus ₹{bonus}, deductions ₹{deductions}, stage: {stage})."
        )
        if rework_qty > 0:
            text += f" {rework_qty} {unit_label} excluded pending rework inspection."
        return text

    def _row_to_proposal(self, r: sqlite3.Row) -> Proposal:
        order_row = self._conn.execute(
            "SELECT title, category_label, quantity, unit FROM orders WHERE id = ?",
            (r["order_id"],),
        ).fetchone()
        try:
            payload_dict = json.loads(r["payload_json"] or "{}")
        except Exception:
            payload_dict = {}
        return Proposal(
            id=r["id"],
            groupId=r["group_id"],
            orderId=r["order_id"],
            proposalType=r["proposal_type"],
            title=r["title"],
            orderName=order_row["title"] if order_row else r["title"],
            categoryLabel=order_row["category_label"] if order_row else "General",
            summary=r["summary"],
            plainExplanation=r["plain_explanation"],
            proposedRatePerUnit=r["proposed_rate_per_unit"],
            fairWageFloorPerUnit=r["fair_wage_floor_per_unit"],
            totalCost=r["total_cost"],
            recommendedPrice=r["recommended_price"],
            buyerOffer=r["buyer_offer"],
            laborRatePerUnit=(
                str(payload_dict["laborRatePerUnit"])
                if isinstance(payload_dict, dict) and payload_dict.get("laborRatePerUnit")
                else None
            ),
            quantity=int(order_row["quantity"]) if order_row else None,
            unitLabel=order_row["unit"] if order_row else None,
            warnings=json.loads(r["warnings_json"] or "[]"),
            status=r["status"],
            approvalsCount=r["approvals_count"],
            requiredQuorum=r["required_quorum"],
            expiresAt=r["expires_at"],
            createdAt=r["created_at"],
            updatedAt=r["updated_at"],
        )

    def list_proposals(self, *, group_id: str) -> list[Proposal]:
        with self._lock:
            rows = self._conn.execute(
                "SELECT * FROM proposals WHERE group_id = ? ORDER BY created_at DESC",
                (group_id,),
            ).fetchall()
            return [self._row_to_proposal(r) for r in rows]

    def _apply_approved_proposal_locked(
        self,
        *,
        proposal_row: sqlite3.Row,
        now: str,
        ctx: RequestContext,
    ) -> None:
        order_id = proposal_row["order_id"]
        group_id = proposal_row["group_id"]
        ptype = proposal_row["proposal_type"]
        payload = json.loads(proposal_row["payload_json"] or "{}")

        order_row = self._conn.execute(
            "SELECT * FROM orders WHERE id = ? AND group_id = ?",
            (order_id, group_id),
        ).fetchone()
        if not order_row:
            return

        if ptype in {"pricing_quote", "buyer_counter"}:
            qty = max(1, int(order_row["quantity"]))
            rate_dec = round_money(
                proposal_row["proposed_rate_per_unit"],
                field_name="proposedRatePerUnit",
            )
            floor_dec = round_money(
                proposal_row["fair_wage_floor_per_unit"],
                field_name="fairWageFloorPerUnit",
            )
            total_str = (
                format_inr(
                    round_money(proposal_row["recommended_price"], field_name="totalAmount")
                )
                if proposal_row["recommended_price"]
                else format_inr(rate_dec * Decimal(qty))
            )
            new_status = (
                "awaiting_approval"
                if order_row["status"] in {"intake", "costing"}
                else order_row["status"]
            )
            labor_rate_val = (
                payload.get("laborRatePerUnit")
                or (
                    order_row["labor_rate_per_unit"]
                    if "labor_rate_per_unit" in order_row.keys()
                    else None
                )
            )
            self._conn.execute(
                """
                UPDATE orders
                SET quoted_rate_per_unit = ?, fair_wage_floor_per_unit = ?,
                    labor_rate_per_unit = COALESCE(?, labor_rate_per_unit),
                    total_amount = ?, status = ?, updated_at = ?
                WHERE id = ? AND group_id = ?
                """,
                (
                    format_inr(rate_dec),
                    format_inr(floor_dec),
                    str(labor_rate_val) if labor_rate_val is not None else None,
                    total_str,
                    new_status,
                    now,
                    order_id,
                    group_id,
                ),
            )
        elif ptype in {"allocation_plan", "rescue_plan"}:
            alloc_plan = payload.get("allocation_plan") or {}
            assignments = alloc_plan.get("assignments") or []
            task_id = str(alloc_plan.get("task_id") or "")
            if assignments and task_id:
                existing_task = self._conn.execute(
                    "SELECT id FROM tasks WHERE id = ?", (task_id,)
                ).fetchone()
                if not existing_task:
                    self._conn.execute(
                        """
                        INSERT INTO tasks (
                            id, group_id, order_id, title, required_skill,
                            quantity_required, unit, due_date, status, created_at
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'in_progress', ?)
                        """,
                        (
                            task_id,
                            group_id,
                            order_id,
                            str(alloc_plan.get("task_name") or order_row["title"]),
                            str(alloc_plan.get("required_skill") or "stitching"),
                            int(alloc_plan.get("quantity_required") or order_row["quantity"]),
                            str(order_row["unit"]),
                            str(order_row["due_date"]),
                            now,
                        ),
                    )
                for a in assignments:
                    member_id = str(a.get("member_id") or "")
                    if not member_id:
                        continue
                    dup = self._conn.execute(
                        """
                        SELECT id FROM assignments
                        WHERE group_id = ? AND order_id = ? AND task_id = ? AND member_id = ?
                        """,
                        (group_id, order_id, task_id, member_id),
                    ).fetchone()
                    if dup:
                        continue
                    qty_assigned = int(a.get("assigned_quantity") or 0)
                    self._conn.execute(
                        """
                        INSERT INTO assignments (
                            id, group_id, order_id, task_id, member_id,
                            assigned_quantity, unit, due_date, status,
                            skill_score, capacity_score, balance_score,
                            composite_score, reason, created_at, updated_at
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'not_started', ?, ?, ?, ?, ?, ?, ?)
                        """,
                        (
                            str(uuid.uuid4()),
                            group_id,
                            order_id,
                            task_id,
                            member_id,
                            qty_assigned,
                            str(order_row["unit"]),
                            str(a.get("due_date") or order_row["due_date"]),
                            f"{float(a.get('skill_score', 1.0)):.2f}",
                            f"{float(a.get('capacity_score', 1.0)):.2f}",
                            f"{float(a.get('balance_score', 1.0)):.2f}",
                            f"{float(a.get('composite_score', 1.0)):.2f}",
                            str(a.get("reason") or "Approved allocation proposal"),
                            now,
                            now,
                        ),
                    )
                    if qty_assigned > 0:
                        self._conn.execute(
                            """
                            UPDATE members
                            SET current_assigned_load = current_assigned_load + ?
                            WHERE id = ? AND group_id = ?
                            """,
                            (qty_assigned, member_id, group_id),
                        )
            if order_row["status"] in {"intake", "costing", "awaiting_approval"}:
                self._conn.execute(
                    "UPDATE orders SET status = 'in_production', updated_at = ? WHERE id = ?",
                    (now, order_id),
                )
        elif ptype == "payout_release":
            self._conn.execute(
                "UPDATE orders SET quorum_approved = 1, updated_at = ? WHERE id = ?",
                (now, order_id),
            )
            if bool(order_row["quality_passed"]) and bool(order_row["buyer_paid"]):
                self._conn.execute(
                    """
                    UPDATE payout_items
                    SET status = 'approved', stage = 'payout_approved', updated_at = ?
                    WHERE order_id = ? AND group_id = ?
                    """,
                    (now, order_id, group_id),
                )

        self._write_audit_event(
            group_id=group_id,
            entity_type="proposal",
            entity_id=proposal_row["id"],
            action="proposal_applied",
            actor_id=ctx.user_id,
            actor_role=ctx.role,
            details={"orderId": order_id, "proposalType": ptype},
            timestamp=now,
        )

    def decide_proposal(
        self,
        proposal_id: str,
        payload: ProposalDecisionInput,
        *,
        ctx: RequestContext,
        voter_id: str | None = None,
    ) -> Proposal | None:
        if ctx.role not in {"leader", "member"}:
            raise RolePermissionError(
                "Only an SHG group leader or member can vote on proposals."
            )
        effective_voter_id = voter_id or ctx.user_id
        event_to_emit: AgentEvent | None = None
        with self._lock:
            r = self._conn.execute(
                "SELECT * FROM proposals WHERE id = ?", (proposal_id,)
            ).fetchone()
            if not r:
                return None
            if r["group_id"] != ctx.group_id:
                raise CrossGroupAccessError("Proposal belongs to another SHG group.")
            if r["status"] != "pending":
                raise DomainValidationError(
                    f"Proposal is already '{r['status']}' and cannot be decided again."
                )
            if r["expires_at"]:
                exp_dt: datetime | None = None
                try:
                    exp_dt = datetime.fromisoformat(
                        str(r["expires_at"]).replace("Z", "+00:00")
                    )
                except ValueError:
                    exp_dt = None
                if exp_dt is not None and datetime.now(timezone.utc) >= exp_dt:
                    raise DomainValidationError(
                        f"Proposal '{proposal_id}' has expired and can no longer receive votes."
                    )

            existing_votes = self._conn.execute(
                """
                SELECT actor_id, details_json FROM audit_events
                WHERE group_id = ? AND entity_type = 'proposal'
                  AND entity_id = ? AND action = 'proposal_decided'
                """,
                (ctx.group_id, proposal_id),
            ).fetchall()
            for vrow in existing_votes:
                prior_voter = vrow["actor_id"]
                try:
                    parsed_details = json.loads(vrow["details_json"] or "{}")
                    if isinstance(parsed_details, dict) and parsed_details.get("voterId"):
                        prior_voter = str(parsed_details["voterId"])
                except Exception:
                    pass
                if prior_voter == effective_voter_id:
                    raise DomainValidationError(
                        f"Member '{effective_voter_id}' has already voted on proposal '{proposal_id}'."
                    )

            now = _utc_now()
            approvals = int(r["approvals_count"])
            status = r["status"]
            was_pending = status == "pending"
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
            comment = payload.effective_comment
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
                    "comment": comment,
                    "status": status,
                    "approvalsCount": approvals,
                    "voterId": effective_voter_id,
                },
                timestamp=now,
            )
            if status == "approved" and was_pending:
                self._apply_approved_proposal_locked(
                    proposal_row=r, now=now, ctx=ctx
                )

            eid = str(uuid.uuid4())
            evt_msg = (
                f"Proposal '{r['title']}' {status} ({approvals}/{r['required_quorum']}) via {payload.channel}."
            )
            evt_meta = {
                "proposal_id": proposal_id,
                "decision": payload.decision,
                "channel": payload.channel,
                "status": status,
            }
            self._conn.execute(
                """
                INSERT INTO agent_events (
                    id, group_id, order_id, agent_name, event_type,
                    message, status, requires_approval, timestamp, metadata_json
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    eid,
                    ctx.group_id,
                    r["order_id"],
                    "Proposal Gate",
                    "proposal_decided",
                    evt_msg,
                    "completed" if status != "pending" else "waiting_human",
                    1 if status == "pending" else 0,
                    now,
                    json.dumps(evt_meta),
                ),
            )
            order_title_row = self._conn.execute(
                "SELECT title FROM orders WHERE id = ?", (r["order_id"],)
            ).fetchone()
            event_to_emit = AgentEvent(
                id=eid,
                groupId=ctx.group_id,
                orderId=r["order_id"],
                orderTitle=order_title_row["title"] if order_title_row else None,
                agentName="Proposal Gate",
                eventType="proposal_decided",
                message=evt_msg,
                status="completed" if status != "pending" else "waiting_human",
                requiresApproval=status == "pending",
                timestamp=now,
                metadata=evt_meta,
            )
            self._conn.commit()
            updated = self._conn.execute(
                "SELECT * FROM proposals WHERE id = ?", (proposal_id,)
            ).fetchone()
            proposal_out = self._row_to_proposal(updated)
        if event_to_emit is not None:
            self._notify_subscribers(event_to_emit)
        return proposal_out

    def _compute_order_payout_members_from_logs(
        self, order: Order, *, group_id: str, language: str = "en"
    ) -> OrderPayoutSummary:
        work_logs = self._conn.execute(
            "SELECT * FROM work_logs WHERE order_id = ? AND group_id = ? ORDER BY created_at ASC",
            (order.id, group_id),
        ).fetchall()
        readiness = self.get_order_readiness(order.id, group_id=group_id)

        stage = "work_done"
        if order.quorumApproved and order.buyerPaid and order.qualityPassed:
            stage = "payout_approved"
        elif order.buyerPaid and order.qualityPassed:
            stage = "buyer_paid"
        elif order.qualityPassed:
            stage = "quality_passed"

        if not work_logs:
            return OrderPayoutSummary(
                orderId=order.id,
                groupId=order.groupId,
                order_title=order.title,
                unit_label=order.unit,
                stage=stage,  # type: ignore[arg-type]
                qualityPassed=order.qualityPassed,
                buyerPaid=order.buyerPaid,
                quorumApproved=order.quorumApproved,
                releaseAllowed=(
                    order.qualityPassed and order.buyerPaid and order.quorumApproved
                ),
                totalGrossPayout="0.00",
                totalDeductions="0.00",
                totalNetPayout="0.00",
                totalUnits=0,
                status="approved" if order.quorumApproved else "pending",
                members=[],
            )

        by_member: dict[str, dict[str, object]] = {}
        for w in work_logs:
            mid = str(w["member_id"])
            bucket = by_member.setdefault(
                mid,
                {
                    "member_id": mid,
                    "member_name": str(w["member_name"]),
                    "logged": 0,
                    "task_name": str(w["notes"] or order.title),
                },
            )
            bucket["logged"] = int(bucket["logged"]) + int(w["units_completed"])

        total_logged = sum(int(b["logged"]) for b in by_member.values())
        total_accepted = int(readiness.acceptedQuantity) if readiness else 0
        total_rework = int(readiness.reworkQuantity) if readiness else 0
        total_rejected = int(readiness.rejectedQuantity) if readiness else 0

        piece_rate = order.laborRatePerUnit
        if not piece_rate:
            ce_row = self._conn.execute(
                """
                SELECT total_labour_cost, order_quantity
                FROM cost_estimates
                WHERE order_id = ? AND group_id = ?
                ORDER BY version DESC LIMIT 1
                """,
                (order.id, order.groupId),
            ).fetchone()
            if ce_row and int(ce_row["order_quantity"] or 0) > 0:
                piece_rate = format_inr(
                    Decimal(str(ce_row["total_labour_cost"]))
                    / Decimal(int(ce_row["order_quantity"])),
                    field_name="laborRatePerUnit",
                )
        if not piece_rate:
            piece_rate = str(
                order.fairWageFloorPerUnit or order.quotedRatePerUnit or "0.00"
            )
        entries: list[MemberWorkInput] = []
        remaining_acc = total_accepted
        remaining_rew = total_rework
        remaining_rej = total_rejected
        member_buckets = list(by_member.values())

        for idx, b in enumerate(member_buckets):
            logged = int(b["logged"])
            is_last = idx == len(member_buckets) - 1
            if total_logged <= 0:
                acc = rew = rej = 0
            elif is_last:
                acc = min(logged, remaining_acc)
                rew = min(max(0, logged - acc), remaining_rew)
                rej = min(max(0, logged - acc - rew), remaining_rej)
            else:
                share = Decimal(logged) / Decimal(total_logged)
                acc = min(logged, int(round(float(share * total_accepted))))
                rew = min(max(0, logged - acc), int(round(float(share * total_rework))))
                rej = min(max(0, logged - acc - rew), int(round(float(share * total_rejected))))
                remaining_acc = max(0, remaining_acc - acc)
                remaining_rew = max(0, remaining_rew - rew)
                remaining_rej = max(0, remaining_rej - rej)

            entries.append(
                MemberWorkInput(
                    member_id=str(b["member_id"]),
                    member_name=str(b["member_name"]),
                    task_name=str(b["task_name"]),
                    logged_quantity=logged,
                    accepted_quantity=acc,
                    rework_quantity=rew,
                    rejected_quantity=rej,
                    piece_rate=piece_rate,
                )
            )

        engine_summary = engine_calculate_payouts(
            order_id=order.id,
            entries=entries,
            quality_passed=order.qualityPassed,
            buyer_paid=order.buyerPaid,
            quorum_approved=order.quorumApproved,
        )
        member_items: list[PayoutMemberItem] = []
        for it in engine_summary.items:
            expl = self._format_payout_explanation(
                member_name=it.member_name,
                accepted_qty=it.accepted_quantity,
                rework_qty=it.rework_quantity,
                unit_label=order.unit,
                piece_rate=it.piece_rate,
                bonus=it.bonus,
                deductions=it.deductions,
                net_payout=it.net_payout,
                stage=it.stage.value,
                language=language,
            )
            member_items.append(
                PayoutMemberItem(
                    memberId=it.member_id,
                    memberName=it.member_name,
                    taskName=it.task_name,
                    loggedQuantity=it.logged_quantity,
                    acceptedQuantity=it.accepted_quantity,
                    reworkQuantity=it.rework_quantity,
                    rejectedQuantity=it.rejected_quantity,
                    unitLabel=order.unit,
                    pieceRate=it.piece_rate,
                    grossAmount=it.gross_piece_earnings,
                    bonus=it.bonus,
                    deductions=it.deductions,
                    netAmount=it.net_payout,
                    stage=it.stage.value,  # type: ignore[arg-type]
                    status="approved" if order.quorumApproved else "pending",
                    explanationText=expl,
                    explanationFacts=it.explanation_facts,
                )
            )

        return OrderPayoutSummary(
            orderId=order.id,
            groupId=order.groupId,
            order_title=order.title,
            unit_label=order.unit,
            stage=engine_summary.stage.value,  # type: ignore[arg-type]
            qualityPassed=engine_summary.quality_passed,
            buyerPaid=engine_summary.buyer_paid,
            quorumApproved=engine_summary.quorum_approved,
            releaseAllowed=engine_summary.release_allowed,
            totalGrossPayout=engine_summary.total_gross_payout,
            totalDeductions=engine_summary.total_deductions,
            totalNetPayout=engine_summary.total_net_payout,
            totalUnits=engine_summary.total_accepted_units,
            status="approved" if order.quorumApproved else "pending",
            members=member_items,
        )

    def get_payout_summary(
        self, order_id: str, *, group_id: str, language: str = "en"
    ) -> OrderPayoutSummary | None:
        with self._lock:
            order = self.get_order(order_id, group_id=group_id)
            if not order:
                return None

            rows = self._conn.execute(
                "SELECT * FROM payout_items WHERE order_id = ? AND group_id = ? ORDER BY id",
                (order_id, group_id),
            ).fetchall()

            if not rows:
                return self._compute_order_payout_members_from_logs(
                    order, group_id=group_id, language=language
                )

            norm_lang = (language or "en").split("-")[0].strip().lower()
            members: list[PayoutMemberItem] = []
            for r in rows:
                expl = str(r["explanation_text"] or "")
                if norm_lang in {"mr", "hi"} or not expl:
                    expl = self._format_payout_explanation(
                        member_name=r["member_name"],
                        accepted_qty=int(r["accepted_quantity"]),
                        rework_qty=int(r["rework_quantity"]),
                        unit_label=r["unit_label"],
                        piece_rate=r["piece_rate"],
                        bonus=r["bonus"],
                        deductions=r["deductions"],
                        net_payout=r["net_payout"],
                        stage=r["stage"],
                        language=norm_lang,
                    )
                members.append(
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
                        explanationText=expl,
                        explanationFacts=json.loads(r["explanation_facts_json"] or "{}"),
                    )
                )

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
                order_title=order.title,
                unit_label=order.unit,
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
        with self._lock:
            order = self.get_order(order_id, group_id=ctx.group_id)
            if not order:
                return None

            if ctx.role != "leader":
                raise RolePermissionError(
                    "Only an SHG leader can approve final payout release."
                )

            if not order.qualityPassed:
                raise PayoutGateError(
                    "Cannot approve payout before quality inspection passes."
                )
            if not order.buyerPaid:
                raise PayoutGateError(
                    "Cannot approve payout before buyer payment is received."
                )

            unapproved_proposal = self._conn.execute(
                """
                SELECT id, status, approvals_count, required_quorum
                FROM proposals
                WHERE group_id = ? AND order_id = ? AND proposal_type = 'payout_release'
                ORDER BY created_at DESC LIMIT 1
                """,
                (ctx.group_id, order_id),
            ).fetchone()
            if unapproved_proposal and unapproved_proposal["status"] != "approved":
                raise PayoutGateError(
                    "Pending payout release quorum has not been approved; silence never counts as consent."
                )

            unapproved_req = self._conn.execute(
                """
                SELECT id, status
                FROM approval_requests
                WHERE group_id = ? AND order_id = ? AND request_type = 'payout_release'
                ORDER BY created_at DESC LIMIT 1
                """,
                (ctx.group_id, order_id),
            ).fetchone()
            if unapproved_req and unapproved_req["status"] != "approved":
                raise PayoutGateError(
                    "Group SMS/app quorum approval is required before payout release; silence is never consent."
                )

            now = _utc_now()
            existing_items = self._conn.execute(
                "SELECT COUNT(*) FROM payout_items WHERE order_id = ? AND group_id = ?",
                (order_id, ctx.group_id),
            ).fetchone()[0]
            if int(existing_items) == 0:
                computed = self._compute_order_payout_members_from_logs(
                    order, group_id=ctx.group_id, language="en"
                )
                for m in computed.members:
                    self._conn.execute(
                        """
                        INSERT INTO payout_items (
                            id, group_id, order_id, member_id, member_name, task_name,
                            logged_quantity, accepted_quantity, rework_quantity, rejected_quantity,
                            unit_label, piece_rate, gross_piece_earnings, bonus, deductions,
                            net_payout, stage, status, explanation_text, explanation_facts_json,
                            created_at, updated_at
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'payout_approved', 'approved', ?, ?, ?, ?)
                        """,
                        (
                            str(uuid.uuid4()),
                            ctx.group_id,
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
                            m.explanationText,
                            json.dumps(m.explanationFacts),
                            now,
                            now,
                        ),
                    )
            else:
                self._conn.execute(
                    """
                    UPDATE payout_items
                    SET status = 'approved', stage = 'payout_approved', updated_at = ?
                    WHERE order_id = ? AND group_id = ?
                    """,
                    (now, order_id, ctx.group_id),
                )

            self._conn.execute(
                """
                UPDATE orders
                SET quorum_approved = 1, status = 'payout_ready', updated_at = ?
                WHERE id = ? AND group_id = ?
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

        if payload.memberId and payload.memberId != ctx.user_id and ctx.role != "leader":
            raise RolePermissionError(
                "Only an SHG group leader can record work logs for another member."
            )

        now = _utc_now()
        log_id = str(uuid.uuid4())
        member_id = payload.memberId or ctx.user_id
        resolved_member_name = payload.memberName
        with self._lock:
            existing_logged_row = self._conn.execute(
                "SELECT COALESCE(SUM(units_completed), 0) AS total FROM work_logs WHERE order_id = ? AND group_id = ?",
                (payload.orderId, ctx.group_id),
            ).fetchone()
            existing_logged = int(existing_logged_row["total"] or 0) if existing_logged_row else 0
            units = int(payload.unitsCompleted or 1)
            if existing_logged + units > order.quantity:
                raise DomainValidationError(
                    f"Logged production ({existing_logged + units}) cannot exceed order quantity ({order.quantity})."
                )

            resolved_task_id: str | None = None
            resolved_assignment_id: str | None = None
            if payload.assignmentId:
                assign_row = self._conn.execute(
                    "SELECT * FROM assignments WHERE id = ?",
                    (payload.assignmentId,),
                ).fetchone()
                if not assign_row:
                    raise DomainValidationError("Referenced assignment does not exist.")
                if assign_row["group_id"] != ctx.group_id:
                    raise CrossGroupAccessError("Assignment belongs to another SHG group.")
                if assign_row["order_id"] != payload.orderId:
                    raise DomainValidationError("Assignment does not belong to this order.")
                if ctx.role != "leader" and assign_row["member_id"] != member_id:
                    raise RolePermissionError("Members can only log work against their own assignment.")
                assign_logged_row = self._conn.execute(
                    "SELECT COALESCE(SUM(units_completed), 0) AS total FROM work_logs WHERE assignment_id = ? AND group_id = ?",
                    (payload.assignmentId, ctx.group_id),
                ).fetchone()
                assign_logged = int(assign_logged_row["total"] or 0) if assign_logged_row else 0
                if assign_logged + units > int(assign_row["assigned_quantity"]):
                    raise DomainValidationError(
                        f"Logged units ({assign_logged + units}) exceed assigned quota ({assign_row['assigned_quantity']})."
                    )
                resolved_assignment_id = str(assign_row["id"])
                resolved_task_id = str(assign_row["task_id"])

            if resolved_member_name == "SHG Member":
                m_row = self._conn.execute(
                    "SELECT name FROM members WHERE id = ? AND group_id = ?",
                    (member_id, ctx.group_id),
                ).fetchone()
                if m_row:
                    resolved_member_name = m_row["name"]
            unit_str = str(payload.unit or "units")
            hours_str = format_inr(payload.hoursWorked, field_name="hoursWorked")
            notes_val = payload.notes if payload.notes is not None else payload.taskName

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
                    resolved_task_id,
                    resolved_assignment_id,
                    member_id,
                    resolved_member_name,
                    units,
                    unit_str,
                    hours_str,
                    notes_val,
                    "recorded",
                    idempotency_key,
                    now,
                ),
            )
            # Proportionally auto-deduct material stock lots tied to this order.
            stock_rows = self._conn.execute(
                "SELECT id, purchased_qty, consumed_qty FROM material_stock WHERE order_id = ? AND group_id = ?",
                (payload.orderId, ctx.group_id),
            ).fetchall()
            for sr in stock_rows:
                purchased = float(sr["purchased_qty"])
                consumed = float(sr["consumed_qty"])
                delta = round(purchased * (units / max(1, order.quantity)), 2)
                if delta > 0:
                    new_consumed = round(consumed + delta, 2)
                    self._conn.execute(
                        "UPDATE material_stock SET consumed_qty = ?, updated_at = ? WHERE id = ? AND group_id = ?",
                        (str(new_consumed), now, sr["id"], ctx.group_id),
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
                    "unitsCompleted": units,
                    "unit": unit_str,
                    "idempotencyKey": idempotency_key,
                },
                timestamp=now,
            )
            self._conn.commit()
        return WorkLogResponse(
            id=log_id,
            orderId=payload.orderId,
            groupId=ctx.group_id,
            unitsCompleted=units,
            status="recorded",
            deduplicated=False,
        )

    def list_agent_events(
        self, *, group_id: str, order_id: str | None = None
    ) -> list[AgentEvent]:
        with self._lock:
            if order_id:
                self.get_order(order_id, group_id=group_id)
                rows = self._conn.execute(
                    """
                    SELECT e.*, o.title AS order_title
                    FROM agent_events e
                    LEFT JOIN orders o ON e.order_id = o.id
                    WHERE e.group_id = ? AND e.order_id = ?
                    ORDER BY e.timestamp DESC
                    """,
                    (group_id, order_id),
                ).fetchall()
            else:
                rows = self._conn.execute(
                    """
                    SELECT e.*, o.title AS order_title
                    FROM agent_events e
                    LEFT JOIN orders o ON e.order_id = o.id
                    WHERE e.group_id = ?
                    ORDER BY e.timestamp DESC
                    """,
                    (group_id,),
                ).fetchall()
        return [
            AgentEvent(
                id=r["id"],
                groupId=r["group_id"],
                orderId=r["order_id"],
                orderTitle=r["order_title"],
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
                WHERE group_id = ? AND COALESCE(is_active, 1) = 1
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
                    "mobile_e164": r["mobile_e164"] if "mobile_e164" in r.keys() else None,
                    "skills": json.loads(r["skills_json"] or "[]"),
                    "available_capacity": int(r["available_capacity"]),
                    "current_assigned_load": int(r["current_assigned_load"]),
                    "is_available": bool(r["is_available"]),
                    "is_active": bool(r["is_active"]) if "is_active" in r.keys() else True,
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
            run_row = self._conn.execute(
                "SELECT order_id FROM agent_runs WHERE id = ?", (agent_run_id,)
            ).fetchone()
            self._conn.commit()
            entry = {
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
        order_id = run_row["order_id"] if run_row else None
        evt_status = (
            "failed" if status in {"failed", "blocked"} else "completed"
        )
        msg = (
            f"Critic verification {'passed' if status == 'succeeded' else 'flagged issues'}."
            if tool_name == "critic_verify"
            else f"Executed {tool_name} ({status})."
        )
        self._notify_subscribers(
            AgentEvent(
                id=f"tc-{cid}",
                groupId=group_id,
                orderId=order_id,
                agentName=agent_name,
                eventType="critic_check" if tool_name.startswith("critic") else f"tool_{tool_name}",
                message=msg,
                status=evt_status,  # type: ignore[arg-type]
                requiresApproval=False,
                timestamp=now,
                metadata={"agent_run_id": agent_run_id, "tool_name": tool_name, "tool_status": status},
            )
        )
        return entry

    def find_paused_thread_for_proposal(
        self, *, group_id: str, proposal_id: str
    ) -> str | None:
        with self._lock:
            rows = self._conn.execute(
                """
                SELECT metadata_json
                FROM agent_events
                WHERE group_id = ? AND status = 'waiting_human'
                ORDER BY timestamp DESC
                """,
                (group_id,),
            ).fetchall()
        for r in rows:
            meta = json.loads(r["metadata_json"] or "{}")
            if meta.get("proposal_id") == proposal_id and meta.get("thread_id"):
                return str(meta["thread_id"])
        return None

    def mark_run_events_settled(
        self,
        *,
        group_id: str,
        run_id: str,
        settled_status: str = "completed",
    ) -> None:
        with self._lock:
            rows = self._conn.execute(
                """
                SELECT id, metadata_json
                FROM agent_events
                WHERE group_id = ? AND status = 'running' AND event_type = 'workflow_started'
                """,
                (group_id,),
            ).fetchall()
            for r in rows:
                meta = json.loads(r["metadata_json"] or "{}")
                if meta.get("run_id") == run_id:
                    self._conn.execute(
                        "UPDATE agent_events SET status = ? WHERE id = ?",
                        (settled_status, r["id"]),
                    )
            self._conn.commit()

    def list_timeline_events(
        self, *, group_id: str, order_id: str | None = None
    ) -> list[AgentEvent]:
        events = self.list_agent_events(group_id=group_id, order_id=order_id)
        with self._lock:
            runs = self.list_agent_runs(group_id=group_id, order_id=order_id)
            run_order_map = {str(r["id"]): r.get("order_id") for r in runs}
            run_status_map = {str(r["id"]): str(r["status"]) for r in runs}
            tc_rows = self._conn.execute(
                """
                SELECT tc.*, ar.order_id AS run_order_id, o.title AS order_title
                FROM tool_calls tc
                LEFT JOIN agent_runs ar ON tc.agent_run_id = ar.id
                LEFT JOIN orders o ON ar.order_id = o.id
                WHERE tc.group_id = ?
                ORDER BY tc.created_at DESC
                LIMIT 50
                """,
                (group_id,),
            ).fetchall()

        # Prevent finished runs' workflow_started cards from remaining stuck on 'running'
        for evt in events:
            if evt.eventType == "workflow_started" and evt.status == "running":
                rid = str(evt.metadata.get("run_id") or "")
                if rid and run_status_map.get(rid) in {"waiting_human", "completed", "failed"}:
                    evt.status = "completed"

        seen_ids = {e.id for e in events}
        for r in tc_rows:
            run_oid = r["run_order_id"] or run_order_map.get(r["agent_run_id"])
            if order_id and run_oid != order_id:
                continue
            tid = f"tc-{r['id']}"
            if tid in seen_ids:
                continue
            tname = str(r["tool_name"])
            tstatus = str(r["status"])
            msg = (
                f"Critic check {'passed' if tstatus == 'succeeded' else 'triggered retry/fallback'}."
                if tname.startswith("critic")
                else f"Tool {tname} completed with status {tstatus}."
            )
            events.append(
                AgentEvent(
                    id=tid,
                    groupId=r["group_id"],
                    orderId=run_oid,
                    orderTitle=r["order_title"],
                    agentName=r["agent_name"],
                    eventType="critic_check" if tname.startswith("critic") else f"tool_{tname}",
                    message=msg,
                    status="failed" if tstatus in {"failed", "blocked"} else "completed",
                    requiresApproval=False,
                    timestamp=r["created_at"],
                    metadata={
                        "agent_run_id": r["agent_run_id"],
                        "agent_key": r["agent_name"],
                        "event_kind": "critic_check" if tname.startswith("critic") else "tool_call",
                        "tool_name": tname,
                        "tool_status": tstatus,
                    },
                )
            )
        events.sort(key=lambda e: e.timestamp, reverse=True)
        return events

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
            order_title: str | None = None
            if order_id:
                row = self._conn.execute(
                    "SELECT title FROM orders WHERE id = ?", (order_id,)
                ).fetchone()
                if row:
                    order_title = row["title"]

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
            evt = AgentEvent(
                id=eid,
                groupId=group_id,
                orderId=order_id,
                orderTitle=order_title,
                agentName=agent_name,
                eventType=event_type,
                message=message,
                status=status,  # type: ignore[arg-type]
                requiresApproval=requires_approval,
                timestamp=now,
                metadata=meta,
            )
        self._notify_subscribers(evt)
        return evt

    # ------------------------------------------------------------------
    # Step 3 API operations: Groups, Members, Costing, Allocation,
    # Quality/Rework, Disputes, Approval Requests & SMS Quorum
    # ------------------------------------------------------------------

    def list_groups(
        self, *, group_id: str, user_id: str | None = None
    ) -> list[GroupSchema]:
        with self._lock:
            group_ids = [group_id]
            if user_id:
                m_row = self._conn.execute(
                    "SELECT mobile_e164 FROM members WHERE id = ? AND group_id = ?",
                    (user_id, group_id),
                ).fetchone()
                mobile_e164 = (
                    m_row["mobile_e164"]
                    if m_row and "mobile_e164" in m_row.keys()
                    else None
                )
                if mobile_e164:
                    extra_rows = self._conn.execute(
                        """
                        SELECT DISTINCT group_id FROM members
                        WHERE mobile_e164 = ? AND COALESCE(is_active, 1) = 1
                        """,
                        (mobile_e164,),
                    ).fetchall()
                    for er in extra_rows:
                        if er["group_id"] not in group_ids:
                            group_ids.append(str(er["group_id"]))
            placeholders = ",".join("?" for _ in group_ids)
            rows = self._conn.execute(
                f"SELECT * FROM groups WHERE id IN ({placeholders}) ORDER BY created_at ASC",
                tuple(group_ids),
            ).fetchall()
        return [
            GroupSchema(
                id=r["id"],
                name=r["name"],
                primaryLanguage=r["primary_language"],
                fairnessWeights=json.loads(r["fairness_weights_json"] or "{}"),
                createdAt=r["created_at"],
            )
            for r in rows
        ]

    @staticmethod
    def _row_to_member_schema(r: sqlite3.Row) -> MemberSchema:
        cap = int(r["available_capacity"])
        load = int(r["current_assigned_load"])
        is_avail = bool(r["is_available"])
        is_act = bool(r["is_active"]) if "is_active" in r.keys() else True
        mobile_val = r["mobile_e164"] if "mobile_e164" in r.keys() else None
        return MemberSchema(
            id=r["id"],
            groupId=r["group_id"],
            name=r["name"],
            role=r["role"],
            mobileNumber=mask_mobile_number(mobile_val) if mobile_val else None,
            skills=json.loads(r["skills_json"] or "[]"),
            availableCapacity=cap,
            currentAssignedLoad=load,
            remainingCapacity=max(0, cap - load) if (is_avail and is_act) else 0,
            isAvailable=is_avail,
            isActive=is_act,
            language=r["language"],
            consentRecorded=bool(r["consent_recorded"]),
            createdAt=r["created_at"],
        )

    def create_group(
        self, payload: CreateGroupInput, *, ctx: RequestContext
    ) -> GroupSchema:
        if ctx.role != "leader":
            raise RolePermissionError("Only an SHG leader can create a group.")
        leader_mobile_e164: str | None = None
        if payload.leaderMobile and payload.leaderMobile.strip():
            leader_mobile_e164, _ = normalize_indian_mobile(payload.leaderMobile)

        with self._lock:
            gid = str(uuid.uuid4())
            now = _utc_now()
            weights = payload.fairnessWeights or {
                "skill_weight": 0.4,
                "capacity_weight": 0.35,
                "balance_weight": 0.25,
            }
            self._conn.execute(
                """
                INSERT INTO groups (id, name, primary_language, fairness_weights_json, created_at)
                VALUES (?, ?, ?, ?, ?)
                """,
                (gid, payload.name, payload.primaryLanguage, json.dumps(weights), now),
            )
            actor_row = self._conn.execute(
                "SELECT name, mobile_e164 FROM members WHERE id = ? AND group_id = ?",
                (ctx.user_id, ctx.group_id),
            ).fetchone()
            leader_name = (
                payload.leaderName.strip()
                if payload.leaderName and payload.leaderName.strip()
                else (str(actor_row["name"]) if actor_row else "Group Coordinator")
            )
            if not leader_mobile_e164 and actor_row and "mobile_e164" in actor_row.keys():
                leader_mobile_e164 = actor_row["mobile_e164"]

            leader_mid = str(uuid.uuid4())
            self._conn.execute(
                """
                INSERT INTO members (
                    id, group_id, name, role, mobile_e164, skills_json, available_capacity,
                    current_assigned_load, is_available, is_active, language, consent_recorded,
                    consent_recorded_at, created_at
                ) VALUES (?, ?, ?, 'leader', ?, ?, 40, 0, 1, 1, ?, 1, ?, ?)
                """,
                (
                    leader_mid,
                    gid,
                    leader_name,
                    leader_mobile_e164,
                    json.dumps(["coordination", "costing"]),
                    payload.primaryLanguage,
                    now,
                    now,
                ),
            )
            self._write_audit_event(
                group_id=gid,
                entity_type="group",
                entity_id=gid,
                action="group_created",
                actor_id=leader_mid,
                actor_role="leader",
                details={
                    "name": payload.name,
                    "primaryLanguage": payload.primaryLanguage,
                    "leaderMemberId": leader_mid,
                },
                timestamp=now,
            )
            self._conn.commit()
            token = create_session_token(
                user_id=leader_mid,
                group_id=gid,
                role="leader",
                display_name=leader_name,
            )
            return GroupSchema(
                id=gid,
                name=payload.name,
                primaryLanguage=payload.primaryLanguage,
                fairnessWeights=weights,
                createdAt=now,
                leaderMemberId=leader_mid,
                accessToken=token,
            )

    def register_group_and_leader(
        self, payload: GroupRegisterInput
    ) -> GroupRegisterResponse:
        mobile_e164, _ = normalize_indian_mobile(payload.leaderMobile)
        with self._lock:
            existing = self._conn.execute(
                """
                SELECT id FROM members
                WHERE mobile_e164 = ? AND COALESCE(is_active, 1) = 1
                """,
                (mobile_e164,),
            ).fetchone()
            if existing:
                raise DomainValidationError(
                    "This mobile number is already registered with an active SHG account. Sign in via SMS OTP instead."
                )

            gid = str(uuid.uuid4())
            leader_mid = str(uuid.uuid4())
            now = _utc_now()
            weights = {
                "skill_weight": 0.4,
                "capacity_weight": 0.35,
                "balance_weight": 0.25,
            }
            group_name = payload.groupName.strip()
            leader_name = payload.leaderName.strip()

            self._conn.execute(
                """
                INSERT INTO groups (id, name, primary_language, fairness_weights_json, created_at)
                VALUES (?, ?, ?, ?, ?)
                """,
                (gid, group_name, payload.primaryLanguage, json.dumps(weights), now),
            )
            self._conn.execute(
                """
                INSERT INTO members (
                    id, group_id, name, role, mobile_e164, skills_json, available_capacity,
                    current_assigned_load, is_available, is_active, language, consent_recorded,
                    consent_recorded_at, created_at
                ) VALUES (?, ?, ?, 'leader', ?, ?, 40, 0, 1, 1, ?, 1, ?, ?)
                """,
                (
                    leader_mid,
                    gid,
                    leader_name,
                    mobile_e164,
                    json.dumps(["coordination", "costing"]),
                    payload.primaryLanguage,
                    now,
                    now,
                ),
            )
            self._write_audit_event(
                group_id=gid,
                entity_type="group",
                entity_id=gid,
                action="group_registered",
                actor_id=leader_mid,
                actor_role="leader",
                details={"name": group_name, "leaderName": leader_name},
                timestamp=now,
            )
            self._conn.commit()
            leader_row = self._conn.execute(
                "SELECT * FROM members WHERE id = ?", (leader_mid,)
            ).fetchone()
            leader_schema = self._row_to_member_schema(leader_row)
            token = create_session_token(
                user_id=leader_mid,
                group_id=gid,
                role="leader",
                display_name=leader_name,
            )
            return GroupRegisterResponse(
                group=GroupSchema(
                    id=gid,
                    name=group_name,
                    primaryLanguage=payload.primaryLanguage,
                    fairnessWeights=weights,
                    createdAt=now,
                    leaderMemberId=leader_mid,
                    accessToken=token,
                ),
                leader=leader_schema,
                session={
                    "accessToken": token,
                    "tokenType": "bearer",
                    "expiresIn": 86400,
                    "memberId": leader_mid,
                    "groupId": gid,
                    "role": "leader",
                    "displayName": leader_name,
                },
            )

    def list_member_schemas(self, *, group_id: str) -> list[MemberSchema]:
        with self._lock:
            rows = self._conn.execute(
                """
                SELECT * FROM members
                WHERE group_id = ? AND COALESCE(is_active, 1) = 1
                ORDER BY created_at ASC, id ASC
                """,
                (group_id,),
            ).fetchall()
        return [self._row_to_member_schema(r) for r in rows]

    def create_member(
        self, payload: CreateMemberInput, *, ctx: RequestContext
    ) -> MemberSchema:
        if ctx.role != "leader":
            raise RolePermissionError("Only an SHG leader can onboard a member.")
        mobile_e164: str | None = None
        if payload.mobileNumber and payload.mobileNumber.strip():
            mobile_e164, _ = normalize_indian_mobile(payload.mobileNumber)

        with self._lock:
            if mobile_e164:
                dup = self._conn.execute(
                    """
                    SELECT id FROM members
                    WHERE mobile_e164 = ? AND COALESCE(is_active, 1) = 1
                    """,
                    (mobile_e164,),
                ).fetchone()
                if dup:
                    raise DomainValidationError(
                        "An active SHG member is already registered with this mobile number."
                    )
            mid = str(uuid.uuid4())
            now = _utc_now()
            self._conn.execute(
                """
                INSERT INTO members (
                    id, group_id, name, role, mobile_e164, skills_json, available_capacity,
                    current_assigned_load, is_available, is_active, language, consent_recorded,
                    consent_recorded_at, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 1, ?, ?)
                """,
                (
                    mid,
                    ctx.group_id,
                    payload.name.strip(),
                    payload.role,
                    mobile_e164,
                    json.dumps(list(payload.skills)),
                    payload.availableCapacity,
                    payload.currentAssignedLoad,
                    1 if payload.isAvailable else 0,
                    payload.language,
                    now,
                    now,
                ),
            )
            self._write_audit_event(
                group_id=ctx.group_id,
                entity_type="member",
                entity_id=mid,
                action="member_created",
                actor_id=ctx.user_id,
                actor_role=ctx.role,
                details={
                    "name": payload.name.strip(),
                    "role": payload.role,
                    "hasMobile": bool(mobile_e164),
                },
                timestamp=now,
            )
            self._conn.commit()
            row = self._conn.execute(
                "SELECT * FROM members WHERE id = ?", (mid,)
            ).fetchone()
            return self._row_to_member_schema(row)

    def update_member(
        self,
        member_id: str,
        payload: UpdateMemberInput,
        *,
        ctx: RequestContext,
    ) -> MemberSchema | None:
        if ctx.role != "leader":
            raise RolePermissionError("Only an SHG leader can update member profiles.")
        mobile_e164: str | None = None
        clear_mobile = False
        if payload.mobileNumber is not None:
            cleaned = payload.mobileNumber.strip()
            if cleaned:
                mobile_e164, _ = normalize_indian_mobile(cleaned)
            else:
                clear_mobile = True

        with self._lock:
            row = self._conn.execute(
                "SELECT * FROM members WHERE id = ?", (member_id,)
            ).fetchone()
            if not row:
                return None
            if row["group_id"] != ctx.group_id:
                raise CrossGroupAccessError("Member belongs to another SHG group.")

            if mobile_e164:
                dup = self._conn.execute(
                    """
                    SELECT id FROM members
                    WHERE mobile_e164 = ? AND id != ? AND COALESCE(is_active, 1) = 1
                    """,
                    (mobile_e164, member_id),
                ).fetchone()
                if dup:
                    raise DomainValidationError(
                        "Another active SHG member is already registered with this mobile number."
                    )

            next_name = (
                payload.name.strip()
                if payload.name is not None and payload.name.strip()
                else str(row["name"])
            )
            next_role = payload.role if payload.role is not None else str(row["role"])
            next_skills = (
                json.dumps(list(payload.skills))
                if payload.skills is not None
                else str(row["skills_json"])
            )
            next_cap = (
                int(payload.availableCapacity)
                if payload.availableCapacity is not None
                else int(row["available_capacity"])
            )
            next_avail = (
                1
                if payload.isAvailable
                else 0
                if payload.isAvailable is not None
                else int(row["is_available"])
            )
            next_active = (
                1
                if payload.isActive
                else 0
                if payload.isActive is not None
                else (int(row["is_active"]) if "is_active" in row.keys() else 1)
            )
            if member_id == ctx.user_id and next_active == 0:
                raise DomainValidationError(
                    "You cannot deactivate your own active leader account."
                )
            next_lang = payload.language if payload.language is not None else str(row["language"])
            next_mobile = (
                None
                if clear_mobile
                else (
                    mobile_e164
                    if mobile_e164 is not None
                    else (row["mobile_e164"] if "mobile_e164" in row.keys() else None)
                )
            )

            self._conn.execute(
                """
                UPDATE members
                SET name = ?, role = ?, mobile_e164 = ?, skills_json = ?,
                    available_capacity = ?, is_available = ?, is_active = ?, language = ?
                WHERE id = ? AND group_id = ?
                """,
                (
                    next_name,
                    next_role,
                    next_mobile,
                    next_skills,
                    next_cap,
                    next_avail,
                    next_active,
                    next_lang,
                    member_id,
                    ctx.group_id,
                ),
            )
            self._write_audit_event(
                group_id=ctx.group_id,
                entity_type="member",
                entity_id=member_id,
                action="member_updated",
                actor_id=ctx.user_id,
                actor_role=ctx.role,
                details={
                    "name": next_name,
                    "role": next_role,
                    "isAvailable": bool(next_avail),
                    "isActive": bool(next_active),
                },
                timestamp=_utc_now(),
            )
            self._conn.commit()
            updated = self._conn.execute(
                "SELECT * FROM members WHERE id = ?", (member_id,)
            ).fetchone()
            return self._row_to_member_schema(updated)

    def deactivate_member(
        self, member_id: str, *, ctx: RequestContext
    ) -> MemberSchema | None:
        return self.update_member(
            member_id,
            UpdateMemberInput(isAvailable=False, isActive=False),
            ctx=ctx,
        )

    def save_cost_estimate(
        self,
        order_id: str,
        payload: CostEstimateRequest,
        *,
        ctx: RequestContext,
    ) -> CostEstimateResponse | None:
        with self._lock:
            order = self.get_order(order_id, group_id=ctx.group_id)
            if not order:
                return None

            max_ver = self._conn.execute(
                "SELECT COALESCE(MAX(version), 0) AS v FROM cost_estimates WHERE order_id = ?",
                (order_id,),
            ).fetchone()["v"]
            next_version = int(max_ver or 0) + 1
            qty = int(payload.orderQuantity or order.quantity)

            materials = [
                MaterialLineItem(
                    name=m.name,
                    quantity=m.quantity,
                    rate=m.rate,
                    unit=m.unit,
                )
                for m in payload.materials
            ]
            spec = CostEstimateInput(
                order_quantity=qty,
                materials=materials,
                labour_total=payload.labourTotal,
                piece_rate=payload.pieceRate,
                labour_hours=payload.labourHours,
                hourly_rate=payload.hourlyRate,
                packaging_cost=payload.packagingCost,
                transport_cost=payload.transportCost,
                utilities_cost=payload.utilitiesCost,
                shared_overhead_cost=payload.sharedOverheadCost,
                expected_wastage_pct=payload.expectedWastagePct,
                pricing_mode=payload.pricingMode,
                target_pct=payload.targetPct,
                buyer_offer=payload.buyerOffer,
                estimated_person_days=payload.estimatedPersonDays,
                skill_level=payload.skillLevel,
                version=next_version,
            )
            est = engine_calculate_order_cost(spec)
            wf_dict = est.wage_floor_check.to_dict() if est.wage_floor_check else None
            if wf_dict is None and payload.estimatedPersonDays is not None:
                wf_dict = engine_check_wage_floor(
                    total_labour_cost=est.total_labour_cost,
                    person_days=payload.estimatedPersonDays,
                    skill_level=payload.skillLevel,
                ).to_dict()
            wage_ok = not bool(wf_dict and wf_dict.get("is_below_floor"))

            ce_id = str(uuid.uuid4())
            now = _utc_now()
            boa_dict = est.buyer_offer_analysis.to_dict() if est.buyer_offer_analysis else None
            self._conn.execute(
                """
                INSERT INTO cost_estimates (
                    id, group_id, order_id, version, order_quantity, pricing_mode,
                    target_pct, total_material_cost, total_labour_cost, packaging_cost,
                    transport_cost, utilities_cost, shared_overhead_cost,
                    other_order_expenses, wastage_buffer_cost, total_cost, cost_per_unit,
                    minimum_viable_price, recommended_price, price_per_unit,
                    expected_profit, recommended_markup_pct, recommended_margin_pct,
                    buyer_offer, buyer_offer_status, wage_floor_ok, warnings_json,
                    snapshot_hash, breakdown_json, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    ce_id,
                    ctx.group_id,
                    order_id,
                    est.version,
                    est.order_quantity,
                    est.pricing_mode,
                    est.target_pct,
                    est.total_material_cost,
                    est.total_labour_cost,
                    est.packaging_cost,
                    est.transport_cost,
                    est.utilities_cost,
                    est.shared_overhead_cost,
                    est.other_order_expenses,
                    est.wastage_buffer_cost,
                    est.total_cost,
                    est.cost_per_unit,
                    est.minimum_viable_price,
                    est.recommended_price,
                    est.price_per_unit,
                    est.expected_profit,
                    est.recommended_markup_pct,
                    est.recommended_margin_pct,
                    boa_dict["buyer_offer"] if boa_dict else None,
                    boa_dict["status"] if boa_dict else None,
                    1 if wage_ok else 0,
                    json.dumps(list(est.warnings)),
                    est.snapshot_hash,
                    json.dumps(
                        {
                            **est.to_dict(),
                            "materials": [
                                {
                                    "name": m.name,
                                    "quantity": m.quantity,
                                    "rate": m.rate,
                                    "unit": m.unit,
                                }
                                for m in payload.materials
                            ],
                        },
                        default=str,
                    ),
                    now,
                ),
            )
            labor_rate_str = format_inr(
                Decimal(est.total_labour_cost) / Decimal(max(1, est.order_quantity)),
                field_name="laborRatePerUnit",
            )
            if order.status in {"intake", "costing"}:
                next_status = "costing"
                self._conn.execute(
                    """
                    UPDATE orders
                    SET status = ?, fair_wage_floor_per_unit = ?,
                        labor_rate_per_unit = ?, estimated_margin_pct = ?, updated_at = ?
                    WHERE id = ? AND group_id = ?
                    """,
                    (
                        next_status,
                        est.cost_per_unit,
                        labor_rate_str,
                        est.recommended_margin_pct,
                        now,
                        order_id,
                        ctx.group_id,
                    ),
                )
            else:
                self._conn.execute(
                    """
                    UPDATE orders
                    SET labor_rate_per_unit = ?, estimated_margin_pct = ?, updated_at = ?
                    WHERE id = ? AND group_id = ?
                    """,
                    (
                        labor_rate_str,
                        est.recommended_margin_pct,
                        now,
                        order_id,
                        ctx.group_id,
                    ),
                )
            self._write_audit_event(
                group_id=ctx.group_id,
                entity_type="cost_estimate",
                entity_id=ce_id,
                action="cost_estimate_saved",
                actor_id=ctx.user_id,
                actor_role=ctx.role,
                details={
                    "orderId": order_id,
                    "version": est.version,
                    "totalCost": est.total_cost,
                    "recommendedPrice": est.recommended_price,
                    "laborRatePerUnit": labor_rate_str,
                    "snapshotHash": est.snapshot_hash,
                },
                timestamp=now,
            )
            self._conn.commit()
            return CostEstimateResponse(
                id=ce_id,
                groupId=ctx.group_id,
                orderId=order_id,
                version=est.version,
                orderQuantity=est.order_quantity,
                pricingMode=est.pricing_mode,  # type: ignore[arg-type]
                targetPct=est.target_pct,
                totalMaterialCost=est.total_material_cost,
                totalLabourCost=est.total_labour_cost,
                packagingCost=est.packaging_cost,
                transportCost=est.transport_cost,
                utilitiesCost=est.utilities_cost,
                sharedOverheadCost=est.shared_overhead_cost,
                wastageBufferCost=est.wastage_buffer_cost,
                totalCost=est.total_cost,
                costPerUnit=est.cost_per_unit,
                laborRatePerUnit=labor_rate_str,
                minimumViablePrice=est.minimum_viable_price,
                recommendedPrice=est.recommended_price,
                pricePerUnit=est.price_per_unit,
                expectedProfit=est.expected_profit,
                recommendedMarkupPct=est.recommended_markup_pct,
                recommendedMarginPct=est.recommended_margin_pct,
                buyerOffer=boa_dict["buyer_offer"] if boa_dict else None,
                buyerOfferAnalysis=boa_dict,
                wageFloorOk=wage_ok,
                wageFloorCheck=wf_dict,
                warnings=list(est.warnings),
                snapshotHash=est.snapshot_hash,
                createdAt=now,
            )

    def list_cost_estimates(
        self, order_id: str, *, group_id: str
    ) -> list[CostEstimateResponse] | None:
        with self._lock:
            order = self.get_order(order_id, group_id=group_id)
            if not order:
                return None
            rows = self._conn.execute(
                "SELECT * FROM cost_estimates WHERE order_id = ? AND group_id = ? ORDER BY version DESC",
                (order_id, group_id),
            ).fetchall()
        results: list[CostEstimateResponse] = []
        for r in rows:
            bd = json.loads(r["breakdown_json"] or "{}")
            results.append(
                CostEstimateResponse(
                    id=r["id"],
                    groupId=r["group_id"],
                    orderId=r["order_id"],
                    version=int(r["version"]),
                    orderQuantity=int(r["order_quantity"]),
                    pricingMode=r["pricing_mode"],
                    targetPct=r["target_pct"],
                    totalMaterialCost=r["total_material_cost"],
                    totalLabourCost=r["total_labour_cost"],
                    packagingCost=r["packaging_cost"],
                    transportCost=r["transport_cost"],
                    utilitiesCost=r["utilities_cost"],
                    sharedOverheadCost=r["shared_overhead_cost"],
                    wastageBufferCost=r["wastage_buffer_cost"],
                    totalCost=r["total_cost"],
                    costPerUnit=r["cost_per_unit"],
                    minimumViablePrice=r["minimum_viable_price"],
                    recommendedPrice=r["recommended_price"],
                    pricePerUnit=r["price_per_unit"],
                    expectedProfit=r["expected_profit"],
                    recommendedMarkupPct=r["recommended_markup_pct"],
                    recommendedMarginPct=r["recommended_margin_pct"],
                    buyerOffer=r["buyer_offer"],
                    buyerOfferAnalysis=bd.get("buyer_offer_analysis"),
                    wageFloorOk=bool(r["wage_floor_ok"]),
                    wageFloorCheck=bd.get("wage_floor_check"),
                    warnings=json.loads(r["warnings_json"] or "[]"),
                    snapshotHash=r["snapshot_hash"],
                    createdAt=r["created_at"],
                )
            )
        return results

    def list_order_assignments(
        self, order_id: str, *, group_id: str
    ) -> list[AssignmentSchema] | None:
        with self._lock:
            order = self.get_order(order_id, group_id=group_id)
            if not order:
                return None
            rows = self._conn.execute(
                """
                SELECT a.*, m.name AS member_name
                FROM assignments a
                LEFT JOIN members m ON a.member_id = m.id
                WHERE a.order_id = ? AND a.group_id = ?
                ORDER BY a.created_at ASC
                """,
                (order_id, group_id),
            ).fetchall()
        return [
            AssignmentSchema(
                id=r["id"],
                groupId=r["group_id"],
                orderId=r["order_id"],
                taskId=r["task_id"],
                memberId=r["member_id"],
                memberName=r["member_name"] or "SHG Member",
                assignedQuantity=int(r["assigned_quantity"]),
                unit=r["unit"],
                dueDate=r["due_date"],
                status=r["status"],
                skillScore=r["skill_score"],
                capacityScore=r["capacity_score"],
                balanceScore=r["balance_score"],
                compositeScore=r["composite_score"],
                reason=r["reason"],
                createdAt=r["created_at"],
                updatedAt=r["updated_at"],
            )
            for r in rows
        ]

    def allocate_order(
        self,
        order_id: str,
        payload: AllocationRequestInput,
        *,
        ctx: RequestContext,
        proposal_id: str | None = None,
    ) -> AllocationResponse | None:
        with self._lock:
            order = self.get_order(order_id, group_id=ctx.group_id)
            if not order:
                return None

            members = self.list_group_members(group_id=ctx.group_id)
            cat_defaults = {
                "garments": "stitching",
                "food": "pickling",
                "crafts": "basket_weaving",
            }
            req_skill = (
                payload.requiredSkill
                or cat_defaults.get(order.category.lower(), "stitching")
            )
            profiles = [
                MemberCapacityProfile(
                    member_id=str(m["id"]),
                    name=str(m["name"]),
                    skills=tuple(str(s) for s in m["skills"]),  # type: ignore[arg-type]
                    available_capacity=int(m["available_capacity"]),  # type: ignore[arg-type]
                    current_assigned_load=int(m["current_assigned_load"]),  # type: ignore[arg-type]
                    is_available=bool(m["is_available"]),
                    language=str(m["language"]),
                )
                for m in members
            ]
            task_id = payload.taskId or str(uuid.uuid4())
            task_name = payload.taskName or f"{order.title} Execution"
            qty_req = int(payload.quantityRequired or order.quantity)
            due_date = payload.dueDate or order.dueDate

            plan = engine_recommend_allocation(
                TaskAllocationRequest(
                    task_id=task_id,
                    task_name=task_name,
                    required_skill=req_skill,
                    quantity_required=qty_req,
                    due_date=due_date,
                ),
                profiles,
                fairness_vs_speed=payload.fairnessVsSpeed,
            )
            now = _utc_now()
            existing_task = self._conn.execute(
                "SELECT id FROM tasks WHERE id = ?", (task_id,)
            ).fetchone()
            if not existing_task:
                self._conn.execute(
                    """
                    INSERT INTO tasks (
                        id, group_id, order_id, title, required_skill,
                        quantity_required, unit, due_date, status, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'in_progress', ?)
                    """,
                    (
                        task_id,
                        ctx.group_id,
                        order_id,
                        task_name,
                        req_skill,
                        qty_req,
                        order.unit,
                        due_date,
                        now,
                    ),
                )

            created_assignments: list[AssignmentSchema] = []
            for a in plan.assignments:
                aid = str(uuid.uuid4())
                self._conn.execute(
                    """
                    INSERT INTO assignments (
                        id, group_id, order_id, task_id, member_id, assigned_quantity,
                        unit, due_date, status, skill_score, capacity_score,
                        balance_score, composite_score, reason, created_at, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'not_started', ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        aid,
                        ctx.group_id,
                        order_id,
                        task_id,
                        a.member_id,
                        a.assigned_quantity,
                        order.unit,
                        a.due_date,
                        f"{a.skill_score:.2f}",
                        f"{a.capacity_score:.2f}",
                        f"{a.balance_score:.2f}",
                        f"{a.composite_score:.2f}",
                        a.reason,
                        now,
                        now,
                    ),
                )
                if a.assigned_quantity > 0:
                    self._conn.execute(
                        """
                        UPDATE members
                        SET current_assigned_load = current_assigned_load + ?
                        WHERE id = ? AND group_id = ?
                        """,
                        (int(a.assigned_quantity), a.member_id, ctx.group_id),
                    )
                created_assignments.append(
                    AssignmentSchema(
                        id=aid,
                        groupId=ctx.group_id,
                        orderId=order_id,
                        taskId=task_id,
                        memberId=a.member_id,
                        memberName=a.member_name,
                        assignedQuantity=a.assigned_quantity,
                        unit=order.unit,
                        dueDate=a.due_date,
                        status="not_started",
                        skillScore=f"{a.skill_score:.2f}",
                        capacityScore=f"{a.capacity_score:.2f}",
                        balanceScore=f"{a.balance_score:.2f}",
                        compositeScore=f"{a.composite_score:.2f}",
                        reason=a.reason,
                        createdAt=now,
                        updatedAt=now,
                    )
                )

            if payload.createProposal and proposal_id is None:
                prop = self.create_pending_proposal(
                    group_id=ctx.group_id,
                    order_id=order_id,
                    proposal_type="allocation_plan",
                    title=f"Allocation Plan: {task_name}",
                    summary=plan.summary,
                    plain_explanation=plan.summary,
                    proposed_rate_per_unit=order.quotedRatePerUnit,
                    fair_wage_floor_per_unit=order.fairWageFloorPerUnit or order.quotedRatePerUnit,
                    warnings=list(plan.rescue_options),
                    payload={"allocation_plan": plan.to_dict()},
                    actor_id=ctx.user_id,
                    actor_role=ctx.role,
                )
                proposal_id = prop.id

            self._write_audit_event(
                group_id=ctx.group_id,
                entity_type="allocation",
                entity_id=task_id,
                action="order_allocated",
                actor_id=ctx.user_id,
                actor_role=ctx.role,
                details={
                    "orderId": order_id,
                    "requiredSkill": req_skill,
                    "allocatedQuantity": plan.allocated_quantity,
                    "shortfallQuantity": plan.shortfall_quantity,
                    "proposalId": proposal_id,
                },
                timestamp=now,
            )
            self._conn.commit()
            return AllocationResponse(
                orderId=order_id,
                taskId=plan.task_id,
                taskName=plan.task_name,
                requiredSkill=plan.required_skill,
                quantityRequired=plan.quantity_required,
                allocatedQuantity=plan.allocated_quantity,
                shortfallQuantity=plan.shortfall_quantity,
                status=plan.status.value,
                isFeasible=plan.is_feasible,
                summary=plan.summary,
                rescueOptions=list(plan.rescue_options),
                assignments=created_assignments,
                excludedMembers=[e.to_dict() for e in plan.excluded_members],
                proposalId=proposal_id,
            )

    def patch_assignment(
        self,
        assignment_id: str,
        payload: AssignmentPatchInput,
        *,
        ctx: RequestContext,
    ) -> AssignmentSchema | None:
        with self._lock:
            row = self._conn.execute(
                "SELECT * FROM assignments WHERE id = ?", (assignment_id,)
            ).fetchone()
            if not row:
                return None
            if row["group_id"] != ctx.group_id:
                raise CrossGroupAccessError("Assignment belongs to another SHG group.")
            if payload.assignedQuantity is not None and ctx.role != "leader":
                raise RolePermissionError(
                    "Only an SHG leader may edit assigned member quantities."
                )

            new_qty = (
                int(payload.assignedQuantity)
                if payload.assignedQuantity is not None
                else int(row["assigned_quantity"])
            )
            member_row = self._conn.execute(
                "SELECT * FROM members WHERE id = ? AND group_id = ?",
                (row["member_id"], ctx.group_id),
            ).fetchone()
            if member_row:
                cap = int(member_row["available_capacity"])
                other_load = max(
                    0,
                    int(member_row["current_assigned_load"]) - int(row["assigned_quantity"]),
                )
                if payload.assignedQuantity is not None and (other_load + new_qty) > cap:
                    raise DomainValidationError(
                        f"Assigned quantity ({new_qty}) exceeds member remaining capacity ({max(0, cap - other_load)})."
                    )

            new_status = payload.status or row["status"]
            new_reason = payload.reason if payload.reason is not None else row["reason"]
            now = _utc_now()
            self._conn.execute(
                """
                UPDATE assignments
                SET assigned_quantity = ?, status = ?, reason = ?, updated_at = ?
                WHERE id = ? AND group_id = ?
                """,
                (new_qty, new_status, new_reason, now, assignment_id, ctx.group_id),
            )
            if member_row:
                old_qty = int(row["assigned_quantity"])
                was_done = str(row["status"]) == "done"
                now_done = str(new_status) == "done"
                if not was_done and now_done:
                    load_delta = -old_qty
                elif was_done and not now_done:
                    load_delta = new_qty
                elif not now_done:
                    load_delta = new_qty - old_qty
                else:
                    load_delta = 0
                if load_delta != 0:
                    self._conn.execute(
                        """
                        UPDATE members
                        SET current_assigned_load = MAX(0, current_assigned_load + ?)
                        WHERE id = ? AND group_id = ?
                        """,
                        (load_delta, row["member_id"], ctx.group_id),
                    )
            self._write_audit_event(
                group_id=ctx.group_id,
                entity_type="assignment",
                entity_id=assignment_id,
                action="assignment_updated",
                actor_id=ctx.user_id,
                actor_role=ctx.role,
                details={
                    "assignedQuantity": new_qty,
                    "status": new_status,
                    "reason": new_reason,
                },
                timestamp=now,
            )
            self._conn.commit()
            updated = self._conn.execute(
                """
                SELECT a.*, m.name AS member_name
                FROM assignments a
                LEFT JOIN members m ON a.member_id = m.id
                WHERE a.id = ?
                """,
                (assignment_id,),
            ).fetchone()
            return AssignmentSchema(
                id=updated["id"],
                groupId=updated["group_id"],
                orderId=updated["order_id"],
                taskId=updated["task_id"],
                memberId=updated["member_id"],
                memberName=updated["member_name"] or "SHG Member",
                assignedQuantity=int(updated["assigned_quantity"]),
                unit=updated["unit"],
                dueDate=updated["due_date"],
                status=updated["status"],
                skillScore=updated["skill_score"],
                capacityScore=updated["capacity_score"],
                balanceScore=updated["balance_score"],
                compositeScore=updated["composite_score"],
                reason=updated["reason"],
                createdAt=updated["created_at"],
                updatedAt=updated["updated_at"],
            )

    def record_quality_check(
        self,
        order_id: str,
        payload: QualityCheckCreateInput,
        *,
        ctx: RequestContext,
    ) -> QualityCheckMutationResponse | None:
        if ctx.role == "member":
            raise RolePermissionError(
                "Only a quality checker or SHG leader can record formal inspection outcomes."
            )
        with self._lock:
            order = self.get_order(order_id, group_id=ctx.group_id)
            if not order:
                return None

            now = _utc_now()
            qc_id = str(uuid.uuid4())
            inspected_qty = (
                payload.acceptedQuantity
                + payload.reworkQuantity
                + payload.rejectedQuantity
            )
            logged_row = self._conn.execute(
                "SELECT COALESCE(SUM(units_completed), 0) AS total FROM work_logs WHERE order_id = ? AND group_id = ?",
                (order_id, ctx.group_id),
            ).fetchone()
            logged_qty = int(logged_row["total"] or 0) if logged_row else 0
            inspected_sum_row = self._conn.execute(
                "SELECT COALESCE(SUM(inspected_quantity), 0) AS total FROM quality_checks WHERE order_id = ? AND group_id = ?",
                (order_id, ctx.group_id),
            ).fetchone()
            already_inspected = (
                int(inspected_sum_row["total"] or 0) if inspected_sum_row else 0
            )
            if already_inspected + inspected_qty > logged_qty:
                raise DomainValidationError(
                    f"Total inspected units ({already_inspected + inspected_qty}) cannot exceed logged production ({logged_qty})."
                )
            passed = (
                payload.reworkQuantity == 0
                and payload.rejectedQuantity == 0
                and payload.acceptedQuantity > 0
            )
            self._conn.execute(
                """
                INSERT INTO quality_checks (
                    id, group_id, order_id, checkpoint_stage, checklist_item_id,
                    label, required, passed, inspected_quantity, accepted_quantity,
                    rework_quantity, rejected_quantity, checked_by, notes, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    qc_id,
                    ctx.group_id,
                    order_id,
                    payload.checkpointStage,
                    payload.checklistItemId,
                    payload.label,
                    1 if passed else 0,
                    inspected_qty,
                    payload.acceptedQuantity,
                    payload.reworkQuantity,
                    payload.rejectedQuantity,
                    ctx.user_id,
                    payload.notes,
                    now,
                ),
            )

            defect_rec: DefectRecord | None = None
            rework_rec: ReworkRecord | None = None
            if payload.reworkQuantity > 0 or payload.rejectedQuantity > 0:
                defect_id = str(uuid.uuid4())
                issue_type = payload.defectType or (
                    "rework_required" if payload.reworkQuantity > 0 else "rejected_batch"
                )
                affected = payload.reworkQuantity + payload.rejectedQuantity
                self._conn.execute(
                    """
                    INSERT INTO defects (
                        id, group_id, order_id, quality_check_id, issue_type,
                        affected_quantity, severity, notes, reported_by, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        defect_id,
                        ctx.group_id,
                        order_id,
                        qc_id,
                        issue_type,
                        affected,
                        payload.severity,
                        payload.notes,
                        ctx.user_id,
                        now,
                    ),
                )
                defect_rec = DefectRecord(
                    id=defect_id,
                    groupId=ctx.group_id,
                    orderId=order_id,
                    qualityCheckId=qc_id,
                    issueType=issue_type,
                    affectedQuantity=affected,
                    severity=payload.severity,
                    notes=payload.notes,
                    reportedBy=ctx.user_id,
                    createdAt=now,
                )

                if payload.reworkQuantity > 0:
                    rew_id = str(uuid.uuid4())
                    self._conn.execute(
                        """
                        INSERT INTO rework_records (
                            id, group_id, order_id, defect_id, assigned_member_id,
                            rework_quantity, follow_up_notes, recheck_passed, created_at
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)
                        """,
                        (
                            rew_id,
                            ctx.group_id,
                            order_id,
                            defect_id,
                            payload.assignedMemberId,
                            payload.reworkQuantity,
                            payload.notes or "Rework required before counts can be accepted.",
                            now,
                        ),
                    )
                    rework_rec = ReworkRecord(
                        id=rew_id,
                        groupId=ctx.group_id,
                        orderId=order_id,
                        defectId=defect_id,
                        assignedMemberId=payload.assignedMemberId,
                        reworkQuantity=payload.reworkQuantity,
                        followUpNotes=payload.notes,
                        recheckPassed=False,
                        recheckBy=None,
                        createdAt=now,
                        resolvedAt=None,
                    )

            readiness = self.get_order_readiness(order_id, group_id=ctx.group_id)
            all_passed = bool(
                readiness
                and readiness.acceptedQuantity >= order.quantity
                and readiness.reworkQuantity == 0
            )
            self._conn.execute(
                "UPDATE orders SET quality_passed = ?, updated_at = ? WHERE id = ? AND group_id = ?",
                (1 if all_passed else 0, now, order_id, ctx.group_id),
            )
            self._write_audit_event(
                group_id=ctx.group_id,
                entity_type="quality_check",
                entity_id=qc_id,
                action="quality_check_recorded",
                actor_id=ctx.user_id,
                actor_role=ctx.role,
                details={
                    "orderId": order_id,
                    "acceptedQuantity": payload.acceptedQuantity,
                    "reworkQuantity": payload.reworkQuantity,
                    "rejectedQuantity": payload.rejectedQuantity,
                    "orderQualityPassed": all_passed,
                },
                timestamp=now,
            )
            self._conn.commit()
            refreshed_readiness = self.get_order_readiness(order_id, group_id=ctx.group_id)
            assert refreshed_readiness is not None
            return QualityCheckMutationResponse(
                qualityCheck=QualityCheckRecord(
                    id=qc_id,
                    groupId=ctx.group_id,
                    orderId=order_id,
                    checkpointStage=payload.checkpointStage,
                    checklistItemId=payload.checklistItemId,
                    label=payload.label,
                    required=True,
                    passed=passed,
                    inspectedQuantity=inspected_qty,
                    acceptedQuantity=payload.acceptedQuantity,
                    reworkQuantity=payload.reworkQuantity,
                    rejectedQuantity=payload.rejectedQuantity,
                    checkedBy=ctx.user_id,
                    notes=payload.notes,
                    createdAt=now,
                ),
                defect=defect_rec,
                rework=rework_rec,
                readiness=refreshed_readiness,
            )

    def list_quality_checks(
        self, order_id: str, *, group_id: str
    ) -> QualityChecksListResponse | None:
        with self._lock:
            order = self.get_order(order_id, group_id=group_id)
            if not order:
                return None
            qc_rows = self._conn.execute(
                "SELECT * FROM quality_checks WHERE order_id = ? AND group_id = ? ORDER BY created_at DESC",
                (order_id, group_id),
            ).fetchall()
            def_rows = self._conn.execute(
                "SELECT * FROM defects WHERE order_id = ? AND group_id = ? ORDER BY created_at DESC",
                (order_id, group_id),
            ).fetchall()
            rew_rows = self._conn.execute(
                "SELECT * FROM rework_records WHERE order_id = ? AND group_id = ? ORDER BY created_at DESC",
                (order_id, group_id),
            ).fetchall()
            readiness = self.get_order_readiness(order_id, group_id=group_id)
            assert readiness is not None

        return QualityChecksListResponse(
            orderId=order_id,
            qualityChecks=[
                QualityCheckRecord(
                    id=r["id"],
                    groupId=r["group_id"],
                    orderId=r["order_id"],
                    checkpointStage=r["checkpoint_stage"],
                    checklistItemId=r["checklist_item_id"],
                    label=r["label"],
                    required=bool(r["required"]),
                    passed=bool(r["passed"]),
                    inspectedQuantity=int(r["inspected_quantity"]),
                    acceptedQuantity=int(r["accepted_quantity"]),
                    reworkQuantity=int(r["rework_quantity"]),
                    rejectedQuantity=int(r["rejected_quantity"]),
                    checkedBy=r["checked_by"],
                    notes=r["notes"],
                    createdAt=r["created_at"],
                )
                for r in qc_rows
            ],
            defects=[
                DefectRecord(
                    id=r["id"],
                    groupId=r["group_id"],
                    orderId=r["order_id"],
                    qualityCheckId=r["quality_check_id"],
                    issueType=r["issue_type"],
                    affectedQuantity=int(r["affected_quantity"]),
                    severity=r["severity"],
                    notes=r["notes"],
                    reportedBy=r["reported_by"],
                    createdAt=r["created_at"],
                )
                for r in def_rows
            ],
            reworkRecords=[
                ReworkRecord(
                    id=r["id"],
                    groupId=r["group_id"],
                    orderId=r["order_id"],
                    defectId=r["defect_id"],
                    assignedMemberId=r["assigned_member_id"],
                    reworkQuantity=int(r["rework_quantity"]),
                    resolvedQuantity=(
                        int(r["resolved_quantity"] or 0)
                        if "resolved_quantity" in r.keys()
                        else 0
                    ),
                    rejectedQuantity=(
                        int(r["rejected_quantity"] or 0)
                        if "rejected_quantity" in r.keys()
                        else 0
                    ),
                    followUpNotes=r["follow_up_notes"],
                    recheckPassed=bool(r["recheck_passed"]),
                    recheckBy=r["recheck_by"],
                    createdAt=r["created_at"],
                    resolvedAt=r["resolved_at"],
                )
                for r in rew_rows
            ],
            readiness=readiness,
        )

    def resolve_rework(
        self,
        order_id: str,
        rework_id: str,
        payload: ReworkResolveInput,
        *,
        ctx: RequestContext,
    ) -> QualityChecksListResponse | None:
        if ctx.role == "member":
            raise RolePermissionError(
                "Only a quality checker or SHG leader may resolve rework batches."
            )
        with self._lock:
            order = self.get_order(order_id, group_id=ctx.group_id)
            if not order:
                return None
            rw = self._conn.execute(
                "SELECT * FROM rework_records WHERE id = ? AND order_id = ?",
                (rework_id, order_id),
            ).fetchone()
            if not rw:
                return None
            if rw["group_id"] != ctx.group_id:
                raise CrossGroupAccessError(
                    "Rework record belongs to another SHG group."
                )

            rework_total = int(rw["rework_quantity"])
            already_resolved = (
                int(rw["resolved_quantity"] or 0)
                if "resolved_quantity" in rw.keys()
                else 0
            )
            already_rejected = (
                int(rw["rejected_quantity"] or 0)
                if "rejected_quantity" in rw.keys()
                else 0
            )
            remaining = max(0, rework_total - already_resolved)
            if bool(rw["recheck_passed"]) or remaining <= 0:
                raise DomainValidationError(
                    "This rework batch has already been resolved."
                )

            delta_total = payload.acceptedQuantity + payload.rejectedQuantity
            if delta_total > remaining:
                raise DomainValidationError(
                    f"Resolved units ({delta_total}) exceed remaining rework ({remaining})."
                )

            new_resolved = already_resolved + delta_total
            new_rejected = already_rejected + payload.rejectedQuantity
            fully_cleared = new_resolved >= rework_total
            now = _utc_now()
            notes_val = (
                payload.notes.strip()
                if payload.notes and payload.notes.strip()
                else rw["follow_up_notes"]
            )
            self._conn.execute(
                """
                UPDATE rework_records
                SET resolved_quantity = ?,
                    rejected_quantity = ?,
                    follow_up_notes = ?,
                    recheck_passed = ?,
                    recheck_by = ?,
                    resolved_at = ?
                WHERE id = ? AND group_id = ?
                """,
                (
                    new_resolved,
                    new_rejected,
                    notes_val,
                    1 if fully_cleared else 0,
                    ctx.user_id,
                    now if fully_cleared else rw["resolved_at"],
                    rework_id,
                    ctx.group_id,
                ),
            )
            readiness = self.get_order_readiness(order_id, group_id=ctx.group_id)
            all_passed = bool(
                readiness
                and readiness.acceptedQuantity >= order.quantity
                and readiness.reworkQuantity == 0
            )
            self._conn.execute(
                "UPDATE orders SET quality_passed = ?, updated_at = ? WHERE id = ? AND group_id = ?",
                (1 if all_passed else 0, now, order_id, ctx.group_id),
            )
            self._write_audit_event(
                group_id=ctx.group_id,
                entity_type="rework_record",
                entity_id=rework_id,
                action="rework_resolved",
                actor_id=ctx.user_id,
                actor_role=ctx.role,
                details={
                    "orderId": order_id,
                    "acceptedQuantity": payload.acceptedQuantity,
                    "rejectedQuantity": payload.rejectedQuantity,
                    "recheckPassed": fully_cleared,
                    "orderQualityPassed": all_passed,
                },
                timestamp=now,
            )
            self._conn.commit()
        return self.list_quality_checks(order_id, group_id=ctx.group_id)

    def create_dispute(
        self,
        order_id: str,
        payload: DisputeCreateInput,
        *,
        ctx: RequestContext,
    ) -> DisputeRecord | None:
        if payload.memberId and payload.memberId != ctx.user_id and ctx.role != "leader":
            raise RolePermissionError(
                "Only an SHG group leader can file a dispute on behalf of another member."
            )
        with self._lock:
            order = self.get_order(order_id, group_id=ctx.group_id)
            if not order:
                return None
            did = str(uuid.uuid4())
            now = _utc_now()
            member_id = payload.memberId or ctx.user_id
            self._conn.execute(
                """
                INSERT INTO disputes (
                    id, group_id, order_id, member_id, payout_item_id, reason, status, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, 'open', ?)
                """,
                (
                    did,
                    ctx.group_id,
                    order_id,
                    member_id,
                    payload.payoutItemId,
                    payload.reason,
                    now,
                ),
            )
            self._write_audit_event(
                group_id=ctx.group_id,
                entity_type="dispute",
                entity_id=did,
                action="dispute_created",
                actor_id=ctx.user_id,
                actor_role=ctx.role,
                details={"orderId": order_id, "memberId": member_id, "reason": payload.reason},
                timestamp=now,
            )
            self._conn.commit()
            return DisputeRecord(
                id=did,
                groupId=ctx.group_id,
                orderId=order_id,
                memberId=member_id,
                payoutItemId=payload.payoutItemId,
                reason=payload.reason,
                status="open",
                createdAt=now,
            )

    def list_disputes(
        self, order_id: str, *, group_id: str
    ) -> list[DisputeRecord] | None:
        with self._lock:
            order = self.get_order(order_id, group_id=group_id)
            if not order:
                return None
            rows = self._conn.execute(
                "SELECT * FROM disputes WHERE order_id = ? AND group_id = ? ORDER BY created_at DESC",
                (order_id, group_id),
            ).fetchall()
        return [
            DisputeRecord(
                id=r["id"],
                groupId=r["group_id"],
                orderId=r["order_id"],
                memberId=r["member_id"],
                payoutItemId=r["payout_item_id"],
                reason=r["reason"],
                status=r["status"],
                resolutionNotes=r["resolution_notes"],
                createdAt=r["created_at"],
                resolvedAt=r["resolved_at"],
            )
            for r in rows
        ]

    def create_approval_request(
        self, payload: ApprovalRequestCreateInput, *, ctx: RequestContext
    ) -> ApprovalRequestRecord | None:
        with self._lock:
            order = self.get_order(payload.orderId, group_id=ctx.group_id)
            if not order:
                return None
            if payload.proposalId:
                prop_row = self._conn.execute(
                    "SELECT group_id FROM proposals WHERE id = ?",
                    (payload.proposalId,),
                ).fetchone()
                if prop_row and prop_row["group_id"] != ctx.group_id:
                    raise CrossGroupAccessError("Proposal belongs to another SHG group.")

            eligible = payload.totalEligibleMembers
            if eligible is None:
                cnt_row = self._conn.execute(
                    "SELECT COUNT(*) AS cnt FROM members WHERE group_id = ?",
                    (ctx.group_id,),
                ).fetchone()
                eligible = max(1, int(cnt_row["cnt"] or 3))

            required = calculate_required_approvals(
                eligible, quorum_percentage=payload.quorumPercentage
            )
            req_id = str(uuid.uuid4())
            now = _utc_now()
            expires_at = (
                (datetime.now(timezone.utc) + timedelta(hours=payload.windowHours))
                .isoformat()
                .replace("+00:00", "Z")
            )
            self._conn.execute(
                """
                INSERT INTO approval_requests (
                    id, group_id, order_id, proposal_id, request_type, title,
                    total_eligible_members, required_approvals, quorum_percentage,
                    status, expires_at, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)
                """,
                (
                    req_id,
                    ctx.group_id,
                    payload.orderId,
                    payload.proposalId,
                    payload.requestType,
                    payload.title,
                    eligible,
                    required,
                    f"{payload.quorumPercentage:.1f}",
                    expires_at,
                    now,
                ),
            )
            self._write_audit_event(
                group_id=ctx.group_id,
                entity_type="approval_request",
                entity_id=req_id,
                action="approval_request_created",
                actor_id=ctx.user_id,
                actor_role=ctx.role,
                details={
                    "orderId": payload.orderId,
                    "proposalId": payload.proposalId,
                    "totalEligibleMembers": eligible,
                    "requiredApprovals": required,
                    "expiresAt": expires_at,
                },
                timestamp=now,
            )
            self._conn.commit()
            return ApprovalRequestRecord(
                id=req_id,
                groupId=ctx.group_id,
                orderId=payload.orderId,
                proposalId=payload.proposalId,
                requestType=payload.requestType,
                title=payload.title,
                totalEligibleMembers=eligible,
                requiredApprovals=required,
                quorumPercentage=f"{payload.quorumPercentage:.1f}",
                status="pending",
                expiresAt=expires_at,
                createdAt=now,
            )

    def record_sms_approval(
        self, payload: SmsApprovalRequest, *, ctx: RequestContext
    ) -> SmsApprovalResponse | None:
        parsed = parse_approval_reply(
            payload.smsText, expected_request_id=payload.approvalRequestId
        )
        if parsed.decision is ApprovalDecision.INVALID:
            raise DomainValidationError(
                "Unrecognized SMS reply; silence or invalid text never counts as consent."
            )

        if payload.memberId and payload.memberId != ctx.user_id and ctx.role != "leader":
            raise RolePermissionError(
                "Only an SHG group leader can record SMS approvals on behalf of another member."
            )
        decision_str = (
            "approved" if parsed.decision is ApprovalDecision.APPROVED else "rejected"
        )
        member_id = payload.memberId or ctx.user_id

        with self._lock:
            req_row: sqlite3.Row | None = None
            if payload.approvalRequestId:
                req_row = self._conn.execute(
                    "SELECT * FROM approval_requests WHERE id = ?",
                    (payload.approvalRequestId,),
                ).fetchone()
                if not req_row:
                    return None
                if req_row["group_id"] != ctx.group_id:
                    raise CrossGroupAccessError(
                        "Approval request belongs to another SHG group."
                    )
            elif payload.proposalId:
                req_row = self._conn.execute(
                    """
                    SELECT * FROM approval_requests
                    WHERE proposal_id = ? AND group_id = ?
                    ORDER BY created_at DESC LIMIT 1
                    """,
                    (payload.proposalId, ctx.group_id),
                ).fetchone()

            if req_row is not None:
                req_id = req_row["id"]
                now = _utc_now()
                dup = self._conn.execute(
                    "SELECT id FROM approvals WHERE approval_request_id = ? AND member_id = ?",
                    (req_id, member_id),
                ).fetchone()
                if dup:
                    raise DomainValidationError(
                        f"Member '{member_id}' has already voted on approval request '{req_id}'."
                    )

                self._conn.execute(
                    """
                    INSERT INTO approvals (
                        id, group_id, approval_request_id, member_id,
                        channel, raw_reply, decision, replied_at
                    ) VALUES (?, ?, ?, ?, 'sms', ?, ?, ?)
                    """,
                    (
                        str(uuid.uuid4()),
                        ctx.group_id,
                        req_id,
                        member_id,
                        payload.smsText,
                        decision_str,
                        now,
                    ),
                )
                vote_rows = self._conn.execute(
                    "SELECT * FROM approvals WHERE approval_request_id = ?",
                    (req_id,),
                ).fetchall()
                replies = [
                    MemberReply(
                        member_id=vr["member_id"],
                        reply_text=vr["raw_reply"],
                        replied_at=datetime.fromisoformat(
                            vr["replied_at"].replace("Z", "+00:00")
                        ),
                    )
                    for vr in vote_rows
                ]
                quorum_res = evaluate_quorum(
                    total_eligible_members=int(req_row["total_eligible_members"]),
                    replies=replies,
                    expires_at=datetime.fromisoformat(
                        req_row["expires_at"].replace("Z", "+00:00")
                    ),
                    now=datetime.now(timezone.utc),
                    quorum_percentage=float(req_row["quorum_percentage"]),
                    expected_request_id=req_id,
                )
                new_status = quorum_res.status.value
                self._conn.execute(
                    "UPDATE approval_requests SET status = ? WHERE id = ?",
                    (new_status, req_id),
                )
                prop_id = req_row["proposal_id"] or payload.proposalId
                if prop_id:
                    prop_row = self._conn.execute(
                        "SELECT * FROM proposals WHERE id = ? AND group_id = ?",
                        (prop_id, ctx.group_id),
                    ).fetchone()
                    if prop_row:
                        was_pending = prop_row["status"] == "pending"
                        self._conn.execute(
                            """
                            UPDATE proposals
                            SET approvals_count = ?, status = ?, updated_at = ?
                            WHERE id = ?
                            """,
                            (quorum_res.approved_count, new_status, now, prop_id),
                        )
                        if new_status == "approved" and was_pending:
                            self._apply_approved_proposal_locked(
                                proposal_row=prop_row, now=now, ctx=ctx
                            )

                self._write_audit_event(
                    group_id=ctx.group_id,
                    entity_type="approval_request",
                    entity_id=req_id,
                    action="sms_approval_recorded",
                    actor_id=ctx.user_id,
                    actor_role=ctx.role,
                    details={
                        "memberId": member_id,
                        "decision": decision_str,
                        "quorumStatus": new_status,
                        "yesCount": quorum_res.approved_count,
                        "requiredApprovals": quorum_res.required_approvals,
                    },
                    timestamp=now,
                )
                self._conn.commit()
                return SmsApprovalResponse(
                    proposalId=prop_id,
                    approvalRequestId=req_id,
                    memberId=member_id,
                    decision=decision_str,
                    quorumStatus=new_status,
                    quorumReached=new_status == "approved",
                    yesCount=quorum_res.approved_count,
                    noCount=quorum_res.rejected_count,
                    requiredApprovals=quorum_res.required_approvals,
                    totalEligibleMembers=quorum_res.total_eligible_members,
                    pendingCount=quorum_res.non_reply_count,
                )

        # Fallback to proposal-level SMS decision when no explicit approval_request exists.
        assert payload.proposalId is not None
        updated = self.decide_proposal(
            payload.proposalId,
            ProposalDecisionInput(decision=decision_str, channel="sms"),  # type: ignore[arg-type]
            ctx=ctx,
            voter_id=member_id,
        )
        if not updated:
            return None
        return SmsApprovalResponse(
            proposalId=payload.proposalId,
            approvalRequestId=None,
            memberId=member_id,
            decision=decision_str,
            quorumStatus=updated.status,
            quorumReached=updated.status == "approved",
            yesCount=updated.approvalsCount,
            noCount=1 if decision_str == "rejected" else 0,
            requiredApprovals=updated.requiredQuorum,
            totalEligibleMembers=updated.requiredQuorum,
            pendingCount=max(0, updated.requiredQuorum - updated.approvalsCount),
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

    def get_buyer_milestone_view(
        self, order_id: str
    ) -> BuyerMilestoneResponse | None:
        with self._lock:
            row = self._conn.execute(
                "SELECT * FROM orders WHERE id = ?", (order_id,)
            ).fetchone()
            if not row:
                return None
            order = self._row_to_order(row)
            readiness = self.get_order_readiness(order.id, group_id=order.groupId)
            if not readiness:
                return None
            pay_row = self._conn.execute(
                """
                SELECT payment_ref, payer_name, paid_amount, confirmed_at
                FROM buyer_payments
                WHERE order_id = ?
                ORDER BY confirmed_at DESC LIMIT 1
                """,
                (order.id,),
            ).fetchone()
            return BuyerMilestoneResponse(
                order=order,
                readiness=readiness,
                qualityPassed=order.qualityPassed,
                buyerPaid=order.buyerPaid,
                quorumApproved=order.quorumApproved,
                paymentRef=pay_row["payment_ref"] if pay_row else None,
                payerName=pay_row["payer_name"] if pay_row else None,
                paidAmount=pay_row["paid_amount"] if pay_row else None,
                paymentConfirmedAt=pay_row["confirmed_at"] if pay_row else None,
            )

    def confirm_buyer_payment(
        self, order_id: str, payload: BuyerPaymentConfirmInput, actor_role: str = "buyer"
    ) -> BuyerMilestoneResponse | None:
        with self._lock:
            row = self._conn.execute(
                "SELECT * FROM orders WHERE id = ?", (order_id,)
            ).fetchone()
            if not row:
                return None
            order = self._row_to_order(row)
            if order.buyerPaid:
                raise DomainValidationError(
                    "Buyer payment has already been confirmed for this order."
                )
            now = _utc_now()
            paid_amt = payload.paidAmount or order.totalAmount
            payer = payload.payerName.strip() or order.buyerName
            ref = payload.paymentRef.strip() or f"BUYER-{uuid.uuid4().hex[:8].upper()}"

            self._conn.execute(
                """
                INSERT INTO buyer_payments (
                    id, group_id, order_id, payment_ref, payer_name, paid_amount, notes, confirmed_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    str(uuid.uuid4()),
                    order.groupId,
                    order.id,
                    ref,
                    payer,
                    str(paid_amt),
                    payload.notes,
                    now,
                ),
            )
            self._conn.execute(
                """
                UPDATE orders
                SET buyer_paid = 1, updated_at = ?
                WHERE id = ?
                """,
                (now, order.id),
            )
            if order.qualityPassed:
                self._conn.execute(
                    """
                    UPDATE payout_items
                    SET stage = 'buyer_paid', updated_at = ?
                    WHERE order_id = ? AND stage IN ('work_done', 'quality_passed')
                    """,
                    (now, order.id),
                )
            self._write_audit_event(
                group_id=order.groupId,
                entity_type="buyer_payment",
                entity_id=order.id,
                action="buyer_payment_confirmed",
                actor_id="buyer-portal",
                actor_role=actor_role,
                details={"paymentRef": ref, "payerName": payer, "paidAmount": paid_amt},
                timestamp=now,
            )
            self._conn.commit()
            self.record_agent_event(
                group_id=order.groupId,
                order_id=order.id,
                agent_name="payout",
                event_type="buyer_payment_confirmed",
                message=f"Buyer confirmed payment ({ref}) for {order.title}.",
                status="waiting_human" if order.qualityPassed else "completed",
                requires_approval=order.qualityPassed,
                metadata={"paymentRef": ref, "paidAmount": paid_amt},
            )
            return self.get_buyer_milestone_view(order.id)

    def _row_to_material_stock(self, r: sqlite3.Row) -> MaterialStockItemSchema:
        purchased = float(r["purchased_qty"])
        consumed = float(r["consumed_qty"])
        return MaterialStockItemSchema(
            id=r["id"],
            groupId=r["group_id"],
            orderId=r["order_id"],
            materialName=r["material_name"],
            unit=r["unit"],
            purchasedQty=purchased,
            consumedQty=consumed,
            remainingQty=round(purchased - consumed, 2),
            unitCost=str(r["unit_cost"]),
            supplier=r["supplier"],
            updatedAt=r["updated_at"],
        )

    def list_material_stock(
        self, order_id: str, *, group_id: str
    ) -> list[MaterialStockItemSchema] | None:
        with self._lock:
            order = self.get_order(order_id, group_id=group_id)
            if not order:
                return None
            rows = self._conn.execute(
                """
                SELECT * FROM material_stock
                WHERE order_id = ? AND group_id = ?
                ORDER BY updated_at DESC
                """,
                (order_id, group_id),
            ).fetchall()
            return [self._row_to_material_stock(r) for r in rows]

    def upsert_material_stock(
        self,
        order_id: str,
        payload: MaterialStockUpsertInput,
        *,
        ctx: RequestContext,
    ) -> MaterialStockItemSchema | None:
        with self._lock:
            order = self.get_order(order_id, group_id=ctx.group_id)
            if not order:
                return None
            now = _utc_now()
            mat_id = f"mat-{uuid.uuid4().hex[:8]}"
            self._conn.execute(
                """
                INSERT INTO material_stock (
                    id, group_id, order_id, material_name, unit,
                    purchased_qty, consumed_qty, unit_cost, supplier, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    mat_id,
                    ctx.group_id,
                    order_id,
                    payload.materialName.strip(),
                    payload.unit.strip(),
                    str(float(payload.purchasedQty)),
                    str(float(payload.consumedQty)),
                    payload.unitCost,
                    payload.supplier,
                    now,
                ),
            )
            self._conn.commit()
            row = self._conn.execute(
                "SELECT * FROM material_stock WHERE id = ?", (mat_id,)
            ).fetchone()
            return self._row_to_material_stock(row)

    def patch_material_stock(
        self,
        material_id: str,
        payload: MaterialStockPatchInput,
        *,
        ctx: RequestContext,
    ) -> MaterialStockItemSchema | None:
        with self._lock:
            row = self._conn.execute(
                "SELECT * FROM material_stock WHERE id = ?", (material_id,)
            ).fetchone()
            if not row:
                return None
            if row["group_id"] != ctx.group_id:
                raise CrossGroupAccessError(
                    "Material lot belongs to another SHG group."
                )
            purchased = (
                float(payload.purchasedQty)
                if payload.purchasedQty is not None
                else float(row["purchased_qty"])
            )
            consumed = (
                float(payload.consumedQty)
                if payload.consumedQty is not None
                else float(row["consumed_qty"])
            )
            now = _utc_now()
            self._conn.execute(
                """
                UPDATE material_stock
                SET purchased_qty = ?, consumed_qty = ?, updated_at = ?
                WHERE id = ?
                """,
                (str(purchased), str(consumed), now, material_id),
            )
            self._conn.commit()
            updated = self._conn.execute(
                "SELECT * FROM material_stock WHERE id = ?", (material_id,)
            ).fetchone()
            return self._row_to_material_stock(updated)

    def save_costing_snapshot(
        self,
        payload: CostingSnapshotCreateInput,
        *,
        ctx: RequestContext,
    ) -> CostingSnapshotResponse | None:
        with self._lock:
            resolved_order_id: str | None = None
            if payload.orderId:
                order = self.get_order(payload.orderId, group_id=ctx.group_id)
                if not order:
                    return None
                resolved_order_id = order.id

            snap_id = str(uuid.uuid4())
            now = _utc_now()
            total_cost_str = str(payload.totalCost)
            rec_price_str = str(payload.recommendedPrice)
            buyer_offer_str = (
                str(payload.buyerOffer) if payload.buyerOffer is not None else None
            )
            self._conn.execute(
                """
                INSERT INTO costing_snapshots (
                    id, group_id, order_id, version, order_name, order_quantity,
                    total_cost, recommended_price, buyer_offer, status,
                    breakdown_json, client_created_at, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    snap_id,
                    ctx.group_id,
                    resolved_order_id,
                    payload.version,
                    payload.orderName.strip(),
                    payload.orderQuantity,
                    total_cost_str,
                    rec_price_str,
                    buyer_offer_str,
                    payload.status,
                    json.dumps(payload.breakdown or {}, default=str),
                    payload.createdAt,
                    now,
                ),
            )
            if resolved_order_id:
                bd = payload.breakdown or {}
                raw_labour = bd.get("totalLabourCost") or bd.get("total_labour_cost")
                labor_rate_val: str | None = None
                if raw_labour is not None and int(payload.orderQuantity or 0) > 0:
                    try:
                        labor_rate_val = format_inr(
                            Decimal(str(raw_labour)) / Decimal(int(payload.orderQuantity)),
                            field_name="laborRatePerUnit",
                        )
                    except Exception:
                        labor_rate_val = None
                self._conn.execute(
                    """
                    UPDATE orders
                    SET status = CASE WHEN status = 'intake' THEN 'costing' ELSE status END,
                        labor_rate_per_unit = COALESCE(?, labor_rate_per_unit),
                        updated_at = ?
                    WHERE id = ? AND group_id = ?
                    """,
                    (labor_rate_val, now, resolved_order_id, ctx.group_id),
                )
            self._write_audit_event(
                group_id=ctx.group_id,
                entity_type="costing_snapshot",
                entity_id=snap_id,
                action="cost_snapshot_saved",
                actor_id=ctx.user_id,
                actor_role=ctx.role,
                details={
                    "orderId": resolved_order_id,
                    "orderName": payload.orderName.strip(),
                    "version": payload.version,
                    "orderQuantity": payload.orderQuantity,
                    "totalCost": total_cost_str,
                    "recommendedPrice": rec_price_str,
                    "buyerOffer": buyer_offer_str,
                    "status": payload.status,
                },
                timestamp=now,
            )
            self._conn.commit()
            return CostingSnapshotResponse(
                id=snap_id,
                groupId=ctx.group_id,
                orderId=resolved_order_id,
                version=payload.version,
                orderName=payload.orderName.strip(),
                orderQuantity=payload.orderQuantity,
                totalCost=total_cost_str,
                recommendedPrice=rec_price_str,
                buyerOffer=buyer_offer_str,
                status=payload.status,
                breakdown=dict(payload.breakdown or {}),
                clientCreatedAt=payload.createdAt,
                createdAt=now,
            )

    def list_costing_snapshots(
        self,
        *,
        group_id: str,
        order_id: str | None = None,
    ) -> list[CostingSnapshotResponse]:
        with self._lock:
            if order_id:
                rows = self._conn.execute(
                    """
                    SELECT * FROM costing_snapshots
                    WHERE group_id = ? AND order_id = ?
                    ORDER BY version DESC, created_at DESC
                    """,
                    (group_id, order_id),
                ).fetchall()
            else:
                rows = self._conn.execute(
                    """
                    SELECT * FROM costing_snapshots
                    WHERE group_id = ?
                    ORDER BY created_at DESC
                    """,
                    (group_id,),
                ).fetchall()
        return [
            CostingSnapshotResponse(
                id=r["id"],
                groupId=r["group_id"],
                orderId=r["order_id"],
                version=int(r["version"]),
                orderName=r["order_name"],
                orderQuantity=int(r["order_quantity"]),
                totalCost=r["total_cost"],
                recommendedPrice=r["recommended_price"],
                buyerOffer=r["buyer_offer"],
                status=r["status"],
                breakdown=json.loads(r["breakdown_json"] or "{}"),
                clientCreatedAt=r["client_created_at"],
                createdAt=r["created_at"],
            )
            for r in rows
        ]

    def create_proposal(
        self,
        payload: CreateProposalInput,
        *,
        ctx: RequestContext,
    ) -> Proposal | None:
        with self._lock:
            order: Order | None = None
            if payload.orderId:
                order = self.get_order(payload.orderId, group_id=ctx.group_id)
                if not order:
                    return None
            else:
                group_orders = self.list_orders(group_id=ctx.group_id)
                if payload.orderName:
                    target_name = payload.orderName.strip().lower()
                    for candidate in group_orders:
                        if candidate.title.strip().lower() == target_name:
                            order = candidate
                            break
                    if order is None:
                        for candidate in group_orders:
                            cand_title = candidate.title.strip().lower()
                            if cand_title in target_name or target_name in cand_title:
                                order = candidate
                                break
                if order is None and group_orders:
                    order = group_orders[0]
                if order is None:
                    raise DomainValidationError(
                        "No order found in group to attach proposal."
                    )

            qty = int(payload.resolved_quantity or order.quantity)
            ptype = payload.resolved_proposal_type
            rec_price_str = payload.recommendedPrice or order.totalAmount
            rec_price_dec = round_money(rec_price_str, field_name="recommendedPrice")
            total_cost_str = payload.totalCost
            total_cost_dec = (
                round_money(total_cost_str, field_name="totalCost")
                if total_cost_str is not None
                else None
            )
            proposed_rate_str = payload.proposedRatePerUnit or format_inr(
                rec_price_dec / Decimal(qty), field_name="proposedRatePerUnit"
            )
            if payload.fairWageFloorPerUnit is not None:
                floor_str = str(payload.fairWageFloorPerUnit)
            elif total_cost_dec is not None:
                floor_str = format_inr(
                    total_cost_dec / Decimal(qty), field_name="fairWageFloorPerUnit"
                )
            else:
                floor_str = order.fairWageFloorPerUnit or order.quotedRatePerUnit

            display_order_name = (payload.orderName or "").strip() or order.title
            title = (payload.title or "").strip() or (
                f"Pricing Quote: {display_order_name}"
                if ptype == "pricing_quote"
                else f"{ptype.replace('_', ' ').title()}: {display_order_name}"
            )
            if payload.summary and payload.summary.strip():
                summary = payload.summary.strip()
            elif total_cost_dec is not None:
                summary = (
                    f"Quote INR {format_inr(rec_price_dec)} for {qty} units "
                    f"(total cost INR {format_inr(total_cost_dec)})."
                )
            else:
                summary = f"Quote INR {format_inr(rec_price_dec)} for {qty} units."

            plain_explanation = (payload.plainExplanation or "").strip() or summary
            if payload.warnings and not payload.plainExplanation:
                plain_explanation = f"{summary} Warnings: {' '.join(payload.warnings)}"

            labor_rate_prop = (
                str(payload.laborRatePerUnit)
                if payload.laborRatePerUnit is not None
                else order.laborRatePerUnit
            )
            merged_payload = {
                **dict(payload.payload or {}),
                "orderName": display_order_name,
                "orderQuantity": qty,
                **({"laborRatePerUnit": labor_rate_prop} if labor_rate_prop else {}),
            }
            proposal = self.create_pending_proposal(
                group_id=ctx.group_id,
                order_id=order.id,
                proposal_type=ptype,
                title=title,
                summary=summary,
                plain_explanation=plain_explanation,
                proposed_rate_per_unit=proposed_rate_str,
                fair_wage_floor_per_unit=floor_str,
                total_cost=total_cost_str,
                recommended_price=rec_price_str,
                buyer_offer=payload.buyerOffer,
                warnings=list(payload.warnings),
                payload=merged_payload,
                required_quorum=payload.requiredQuorum,
                actor_id=ctx.user_id,
                actor_role=ctx.role,
            )

        self.record_agent_event(
            group_id=ctx.group_id,
            order_id=order.id,
            agent_name="costing" if ptype == "pricing_quote" else "proposal",
            event_type="proposal_created",
            message=f"Created {ptype} proposal '{proposal.title}' awaiting quorum approval.",
            status="waiting_human",
            requires_approval=True,
            metadata={"proposal_id": proposal.id, "proposal_type": ptype},
        )
        return proposal

    def approve_allocation(
        self,
        payload: AllocationApproveInput,
        *,
        ctx: RequestContext,
    ) -> AllocationApproveResponse | None:
        with self._lock:
            if ctx.role != "leader":
                raise RolePermissionError(
                    "Only an SHG leader may approve and publish an allocation plan."
                )

            resolved_order_id: str | None = None
            resolved_unit = "units"
            if payload.orderId:
                order = self.get_order(payload.orderId, group_id=ctx.group_id)
                if not order:
                    return None
                resolved_order_id = order.id
                resolved_unit = order.unit

            for item in payload.assignments:
                member_row = self._conn.execute(
                    "SELECT group_id FROM members WHERE id = ?", (item.memberId,)
                ).fetchone()
                if member_row and member_row["group_id"] != ctx.group_id:
                    raise CrossGroupAccessError(
                        f"Member '{item.memberId}' belongs to another SHG group."
                    )

            allocated_total = (
                int(payload.allocatedTotal)
                if payload.allocatedTotal is not None
                else sum(int(a.assignedQuantity) for a in payload.assignments)
            )
            shortfall = (
                int(payload.shortfallQuantity)
                if payload.shortfallQuantity is not None
                else max(0, int(payload.quantityRequired) - allocated_total)
            )

            approval_id = str(uuid.uuid4())
            now = _utc_now()
            assignments_dump = [a.model_dump() for a in payload.assignments]
            audit_dump = [e.model_dump() for e in payload.auditLog]

            self._conn.execute(
                """
                INSERT INTO allocation_approvals (
                    id, group_id, order_id, required_skill, quantity_required,
                    due_date, weights_json, allocated_total, shortfall_quantity,
                    assignments_json, audit_log_json, approved_by, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    approval_id,
                    ctx.group_id,
                    resolved_order_id,
                    payload.requiredSkill.strip(),
                    payload.quantityRequired,
                    payload.dueDate,
                    json.dumps(payload.weights or {}),
                    allocated_total,
                    shortfall,
                    json.dumps(assignments_dump),
                    json.dumps(audit_dump),
                    ctx.user_id,
                    now,
                ),
            )

            if resolved_order_id:
                group_member_ids = {
                    str(r["id"])
                    for r in self._conn.execute(
                        "SELECT id FROM members WHERE group_id = ?", (ctx.group_id,)
                    ).fetchall()
                }
                matching_items = [
                    a for a in payload.assignments if a.memberId in group_member_ids
                ]
                if matching_items:
                    task_id = str(uuid.uuid4())
                    self._conn.execute(
                        """
                        INSERT INTO tasks (
                            id, group_id, order_id, title, required_skill,
                            quantity_required, unit, due_date, status, created_at
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'in_progress', ?)
                        """,
                        (
                            task_id,
                            ctx.group_id,
                            resolved_order_id,
                            f"{payload.requiredSkill.strip().title()} Allocation",
                            payload.requiredSkill.strip(),
                            payload.quantityRequired,
                            resolved_unit,
                            payload.dueDate,
                            now,
                        ),
                    )
                    for item in matching_items:
                        self._conn.execute(
                            """
                            INSERT INTO assignments (
                                id, group_id, order_id, task_id, member_id,
                                assigned_quantity, unit, due_date, status,
                                skill_score, capacity_score, balance_score,
                                composite_score, reason, created_at, updated_at
                            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '1.00', '1.00', '1.00', '1.00', ?, ?, ?)
                            """,
                            (
                                str(uuid.uuid4()),
                                ctx.group_id,
                                resolved_order_id,
                                task_id,
                                item.memberId,
                                item.assignedQuantity,
                                resolved_unit,
                                item.dueDate or payload.dueDate,
                                item.status,
                                "Approved in allocation plan",
                                now,
                                now,
                            ),
                        )
                        if int(item.assignedQuantity) > 0:
                            self._conn.execute(
                                """
                                UPDATE members
                                SET current_assigned_load = current_assigned_load + ?
                                WHERE id = ? AND group_id = ?
                                """,
                                (int(item.assignedQuantity), item.memberId, ctx.group_id),
                            )
                self._conn.execute(
                    """
                    UPDATE orders
                    SET status = CASE
                        WHEN status IN ('intake', 'costing', 'awaiting_approval') THEN 'in_production'
                        ELSE status
                    END,
                    updated_at = ?
                    WHERE id = ? AND group_id = ?
                    """,
                    (now, resolved_order_id, ctx.group_id),
                )

            self._write_audit_event(
                group_id=ctx.group_id,
                entity_type="allocation_approval",
                entity_id=approval_id,
                action="allocation_approved",
                actor_id=ctx.user_id,
                actor_role=ctx.role,
                details={
                    "orderId": resolved_order_id,
                    "requiredSkill": payload.requiredSkill.strip(),
                    "quantityRequired": payload.quantityRequired,
                    "allocatedTotal": allocated_total,
                    "shortfallQuantity": shortfall,
                    "assignmentsCount": len(payload.assignments),
                    "auditLog": audit_dump,
                },
                timestamp=now,
            )
            self._conn.commit()

        self.record_agent_event(
            group_id=ctx.group_id,
            order_id=resolved_order_id,
            agent_name="allocation",
            event_type="allocation_approved",
            message=(
                f"Approved allocation plan for {payload.requiredSkill.strip()}: "
                f"{allocated_total}/{payload.quantityRequired} units across "
                f"{len(payload.assignments)} members."
            ),
            status="completed",
            requires_approval=False,
            metadata={
                "approval_id": approval_id,
                "allocated_total": allocated_total,
                "shortfall_quantity": shortfall,
            },
        )
        return AllocationApproveResponse(
            id=approval_id,
            groupId=ctx.group_id,
            orderId=resolved_order_id,
            requiredSkill=payload.requiredSkill.strip(),
            quantityRequired=payload.quantityRequired,
            dueDate=payload.dueDate,
            weights=dict(payload.weights or {}),
            allocatedTotal=allocated_total,
            shortfallQuantity=shortfall,
            status="approved",
            assignmentsCount=len(payload.assignments),
            assignments=list(payload.assignments),
            auditLogCount=len(payload.auditLog),
            approvedBy=ctx.user_id,
            createdAt=now,
        )

    def record_evidence_proof(
        self,
        payload: EvidenceCreateInput,
        *,
        ctx: RequestContext,
        idempotency_key: str | None = None,
    ) -> EvidenceProofRecord | None:
        with self._lock:
            if idempotency_key:
                existing = self._conn.execute(
                    "SELECT * FROM evidence_proofs WHERE idempotency_key = ?",
                    (idempotency_key,),
                ).fetchone()
                if existing:
                    if existing["group_id"] != ctx.group_id:
                        raise CrossGroupAccessError(
                            "Idempotency-Key belongs to another SHG group."
                        )
                    return EvidenceProofRecord(
                        id=existing["id"],
                        groupId=existing["group_id"],
                        orderId=existing["order_id"],
                        proofType=existing["proof_type"],
                        caption=existing["caption"],
                        fileName=existing["file_name"],
                        mimeType=existing["mime_type"],
                        originalBytes=int(existing["original_bytes"]),
                        compressedBytes=int(existing["compressed_bytes"]),
                        uploadedBy=existing["uploaded_by"],
                        deduplicated=True,
                        createdAt=existing["created_at"],
                    )

            order = self.get_order(payload.orderId, group_id=ctx.group_id)
            if not order:
                return None

            proof_id = str(uuid.uuid4())
            now = _utc_now()
            cleaned_caption = payload.caption.strip() or (
                f"{payload.proofType.replace('_', ' ').title()} — {order.title}"
            )
            self._conn.execute(
                """
                INSERT INTO evidence_proofs (
                    id, group_id, order_id, proof_type, caption, file_name,
                    mime_type, original_bytes, compressed_bytes, image_data_url,
                    uploaded_by, idempotency_key, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    proof_id,
                    ctx.group_id,
                    order.id,
                    payload.proofType,
                    cleaned_caption,
                    payload.fileName.strip(),
                    payload.mimeType.strip(),
                    payload.originalBytes,
                    payload.compressedBytes,
                    payload.imageDataUrl,
                    ctx.user_id,
                    idempotency_key,
                    now,
                ),
            )
            self._write_audit_event(
                group_id=ctx.group_id,
                entity_type="evidence_proof",
                entity_id=proof_id,
                action="evidence_uploaded",
                actor_id=ctx.user_id,
                actor_role=ctx.role,
                details={
                    "orderId": order.id,
                    "proofType": payload.proofType,
                    "fileName": payload.fileName.strip(),
                    "originalBytes": payload.originalBytes,
                    "compressedBytes": payload.compressedBytes,
                    "idempotencyKey": idempotency_key,
                },
                timestamp=now,
            )
            self._conn.commit()
            return EvidenceProofRecord(
                id=proof_id,
                groupId=ctx.group_id,
                orderId=order.id,
                proofType=payload.proofType,
                caption=cleaned_caption,
                fileName=payload.fileName.strip(),
                mimeType=payload.mimeType.strip(),
                originalBytes=payload.originalBytes,
                compressedBytes=payload.compressedBytes,
                uploadedBy=ctx.user_id,
                deduplicated=False,
                createdAt=now,
            )

    def list_evidence_proofs(self, *, group_id: str) -> list[EvidenceProofRecord]:
        with self._lock:
            rows = self._conn.execute(
                """
                SELECT id, group_id, order_id, proof_type, caption, file_name,
                       mime_type, original_bytes, compressed_bytes, uploaded_by, created_at
                FROM evidence_proofs
                WHERE group_id = ?
                ORDER BY created_at DESC
                """,
                (group_id,),
            ).fetchall()
            return [
                EvidenceProofRecord(
                    id=r["id"],
                    groupId=r["group_id"],
                    orderId=r["order_id"],
                    proofType=r["proof_type"],
                    caption=r["caption"],
                    fileName=r["file_name"],
                    mimeType=r["mime_type"],
                    originalBytes=int(r["original_bytes"]),
                    compressedBytes=int(r["compressed_bytes"]),
                    uploadedBy=r["uploaded_by"],
                    deduplicated=False,
                    createdAt=r["created_at"],
                )
                for r in rows
            ]

    @staticmethod
    def _hash_otp(challenge_id: str, mobile_e164: str, otp_code: str) -> str:
        secret = get_settings().auth_secret.encode("utf-8")
        msg = f"{challenge_id}:{mobile_e164}:{otp_code}".encode("utf-8")
        return hmac.new(secret, msg, hashlib.sha256).hexdigest()

    def create_otp_challenge(
        self,
        *,
        mobile_number: str,
        role: str,
        member_id: str | None = None,
    ) -> dict[str, object]:
        mobile_e164, mobile_10 = normalize_indian_mobile(mobile_number)
        now_dt = datetime.now(timezone.utc)
        now_iso = now_dt.isoformat().replace("+00:00", "Z")
        cooldown_cutoff = (now_dt - timedelta(seconds=30)).isoformat().replace("+00:00", "Z")
        burst_cutoff = (now_dt - timedelta(minutes=15)).isoformat().replace("+00:00", "Z")
        settings = get_settings()

        with self._lock:
            resolved_role = role
            resolved_member_id = member_id
            resolved_group_id: str | None = None
            matched_member = self._conn.execute(
                """
                SELECT id, group_id, role FROM members
                WHERE mobile_e164 = ? AND COALESCE(is_active, 1) = 1
                ORDER BY created_at ASC LIMIT 1
                """,
                (mobile_e164,),
            ).fetchone()
            if not settings.mock_mode:
                if not matched_member:
                    raise RolePermissionError(
                        "No active SHG member is registered with this mobile number. Ask your SHG leader to add your number or register a new group."
                    )
                resolved_role = str(matched_member["role"])
                resolved_member_id = str(matched_member["id"])
                resolved_group_id = str(matched_member["group_id"])
            elif matched_member:
                resolved_role = str(matched_member["role"])
                resolved_member_id = str(matched_member["id"])
                resolved_group_id = str(matched_member["group_id"])

            recent = self._conn.execute(
                """
                SELECT created_at FROM otp_challenges
                WHERE mobile_e164 = ? AND consumed = 0 AND created_at > ?
                ORDER BY created_at DESC LIMIT 1
                """,
                (mobile_e164, cooldown_cutoff),
            ).fetchone()
            if recent:
                raise DomainValidationError(
                    "Please wait 30 seconds before requesting another OTP."
                )

            burst_row = self._conn.execute(
                """
                SELECT COUNT(*) FROM otp_challenges
                WHERE mobile_e164 = ? AND created_at > ?
                """,
                (mobile_e164, burst_cutoff),
            ).fetchone()
            if burst_row and int(burst_row[0]) >= 5:
                raise DomainValidationError(
                    "Too many OTP requests for this mobile number. Please wait 15 minutes and try again."
                )

        challenge_id = str(uuid.uuid4())
        otp_code = f"{secrets.randbelow(900000) + 100000:06d}"
        # Perform external SMS HTTP dispatch outside self._lock so DB reads/writes never block.
        dispatch = send_otp_sms(
            mobile_e164=mobile_e164,
            mobile_10=mobile_10,
            otp_code=otp_code,
        )
        otp_hash = (
            "twilio_verify"
            if dispatch.uses_provider_verify
            else self._hash_otp(challenge_id, mobile_e164, otp_code)
        )
        expires_iso = (now_dt + timedelta(minutes=5)).isoformat().replace("+00:00", "Z")

        with self._lock:
            race_recent = self._conn.execute(
                """
                SELECT created_at FROM otp_challenges
                WHERE mobile_e164 = ? AND consumed = 0 AND created_at > ?
                ORDER BY created_at DESC LIMIT 1
                """,
                (mobile_e164, cooldown_cutoff),
            ).fetchone()
            if race_recent:
                raise DomainValidationError(
                    "Please wait 30 seconds before requesting another OTP."
                )

            self._conn.execute(
                """
                UPDATE otp_challenges
                SET consumed = 1
                WHERE mobile_e164 = ? AND consumed = 0
                """,
                (mobile_e164,),
            )
            self._conn.execute(
                """
                INSERT INTO otp_challenges (
                    id, mobile_e164, otp_hash, role, member_id, group_id,
                    provider, external_sid, expires_at, attempts, consumed, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?)
                """,
                (
                    challenge_id,
                    mobile_e164,
                    otp_hash,
                    resolved_role,
                    resolved_member_id,
                    resolved_group_id,
                    dispatch.provider,
                    dispatch.external_sid,
                    expires_iso,
                    now_iso,
                ),
            )
            self._conn.commit()

        return {
            "challengeId": challenge_id,
            "maskedMobile": mask_mobile_number(mobile_e164),
            "provider": dispatch.provider,
            "expiresInSeconds": 300,
            "cooldownSeconds": 30,
            "devOtp": otp_code if settings.mock_mode else None,
        }

    def verify_otp_challenge(
        self,
        *,
        challenge_id: str,
        mobile_number: str,
        otp_code: str,
    ) -> tuple[str, str | None, str | None]:
        mobile_e164, _ = normalize_indian_mobile(mobile_number)
        now_dt = datetime.now(timezone.utc)

        with self._lock:
            row = self._conn.execute(
                "SELECT * FROM otp_challenges WHERE id = ?",
                (challenge_id,),
            ).fetchone()
            if not row:
                raise DomainValidationError("OTP session not found. Please request a new OTP.")
            if row["mobile_e164"] != mobile_e164:
                raise DomainValidationError("Mobile number does not match this OTP request.")
            if int(row["consumed"]) == 1:
                raise DomainValidationError("This OTP has already been used. Please request a new one.")
            if int(row["attempts"]) >= 5:
                raise DomainValidationError("Too many incorrect OTP attempts. Please request a new OTP.")

            expires_dt = datetime.fromisoformat(str(row["expires_at"]).replace("Z", "+00:00"))
            if now_dt >= expires_dt:
                raise DomainValidationError("OTP has expired. Please request a new OTP.")

            stored_hash = str(row["otp_hash"])
            role = str(row["role"])
            member_id = str(row["member_id"]) if row["member_id"] else None
            group_id = (
                str(row["group_id"])
                if ("group_id" in row.keys() and row["group_id"])
                else None
            )

        # Verify outside self._lock so Twilio Verify network calls never stall SQLite writes.
        if stored_hash == "twilio_verify":
            ok = verify_twilio_service_otp(mobile_e164=mobile_e164, otp_code=otp_code)
        else:
            expected_hash = self._hash_otp(challenge_id, mobile_e164, otp_code)
            ok = hmac.compare_digest(expected_hash, stored_hash)

        with self._lock:
            latest = self._conn.execute(
                "SELECT consumed, attempts FROM otp_challenges WHERE id = ?",
                (challenge_id,),
            ).fetchone()
            if not latest or int(latest["consumed"]) == 1:
                raise DomainValidationError("This OTP has already been used. Please request a new one.")
            if int(latest["attempts"]) >= 5:
                raise DomainValidationError("Too many incorrect OTP attempts. Please request a new OTP.")

            if not ok:
                self._conn.execute(
                    "UPDATE otp_challenges SET attempts = attempts + 1 WHERE id = ? AND consumed = 0",
                    (challenge_id,),
                )
                self._conn.commit()
                raise DomainValidationError("Invalid OTP code. Please check your SMS and try again.")

            cur = self._conn.execute(
                "UPDATE otp_challenges SET consumed = 1 WHERE id = ? AND consumed = 0",
                (challenge_id,),
            )
            self._conn.commit()
            if cur.rowcount != 1:
                raise DomainValidationError("This OTP has already been used. Please request a new one.")
            return role, member_id, group_id


_DB_INSTANCE: UnnatiDatabase | None = None


def get_db() -> UnnatiDatabase:
    """Return singleton database instance."""
    global _DB_INSTANCE
    if _DB_INSTANCE is None:
        _DB_INSTANCE = UnnatiDatabase()
    return _DB_INSTANCE
