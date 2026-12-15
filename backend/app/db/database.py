"""SQLite-backed repository with full UNNATI schema, idempotency, and audit trail."""

from __future__ import annotations

import asyncio
import calendar
import hashlib
import hmac
import json
import secrets
import sqlite3
import threading
import uuid
from datetime import date, datetime, timedelta, timezone
from decimal import ROUND_HALF_UP, Decimal
from pathlib import Path
from typing import Any

from app.approvals import (
    ApprovalDecision,
    MemberReply,
    calculate_required_approvals,
    evaluate_quorum,
    parse_approval_reply,
)
from app.core.auth import (
    DEMO_ACCOUNTS,
    DEMO_GROUP_ID,
    RequestContext,
    create_session_token,
    normalize_role,
)
from app.core.config import get_settings
from app.core.sms import (
    SmsDeliveryError,
    mask_mobile_number,
    normalize_indian_mobile,
    send_otp_sms,
    verify_twilio_service_otp,
)
from app.db.pg_adapter import PostgresConnectionAdapter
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
from app.engines.precision_engine import (
    calculate_exact_costing,
    calculate_member_quality_payout,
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
    AnnouncementCreateInput,
    AnnouncementSchema,
    ApprovalRequestCreateInput,
    ApprovalRequestRecord,
    AssignmentPatchInput,
    AssignmentSchema,
    AuditEvent,
    BuyerMilestoneResponse,
    BuyerPaymentConfirmInput,
    BuyerPaymentRecord,
    CostEstimateRequest,
    CostEstimateResponse,
    CostingSnapshotCreateInput,
    CostingSnapshotResponse,
    CreateGroupInput,
    CreateMemberInput,
    CreateOrderInput,
    CreateProposalInput,
    CreateShgGroupRequest,
    DefectRecord,
    DemoResetResponse,
    DisputeCreateInput,
    DisputeRecord,
    DisputeResolveInput,
    EvidenceCreateInput,
    EvidenceProofRecord,
    GroupCreateWithInvitesResponse,
    GroupInvitesResponse,
    GroupRegisterInput,
    GroupRegisterResponse,
    GroupSchema,
    InviteCodeItem,
    JoinInviteResponse,
    KeypadMemberSchema,
    MaterialStockItemSchema,
    MaterialStockPatchInput,
    MaterialStockUpsertInput,
    MemberProgressResponse,
    MemberQualityInspectionItem,
    MemberQualityPayoutBreakdown,
    MemberQualitySummaryRow,
    MemberQualityUpdateInput,
    MemberSchema,
    Order,
    OrderItemSchema,
    OrderMemberQualityResponse,
    OrderPayoutSummary,
    OrderReadiness,
    OverallQualitySummary,
    PayoutConfirmCashInput,
    PayoutFeeItem,
    PayoutMemberItem,
    PayoutSettleInput,
    PayoutSettlementActionResponse,
    ProfileMeResponse,
    ProfileMeUpdateInput,
    ProgressDayTaskDetail,
    ProgressHeatmapDay,
    ProgressMemberOption,
    ProgressMemberProfile,
    ProgressPaymentHistoryItem,
    ProgressShgOverview,
    ProgressSummaryCards,
    ProgressWorkHistoryItem,
    Proposal,
    ProposalDecisionInput,
    QualityCheckCreateInput,
    QualityCheckItem,
    QualityCheckMutationResponse,
    QualityCheckRecord,
    QualityChecksListResponse,
    ReworkRecord,
    ReworkResolveInput,
    RolePayoutOverviewResponse,
    SimpleCostingRequest,
    SimpleCostingResponse,
    SkillProficiencyItem,
    SmsApprovalRequest,
    SmsApprovalResponse,
    UnitOption,
    UpdateMemberInput,
    WorkLogInput,
    WorkLogResponse,
    WorkOfferRecord,
    WorkOfferRespondInput,
)

SCHEMA_PATH = Path(__file__).resolve().parents[3] / "database" / "schema.sql"
POSTGRES_SCHEMA_PATH = (
    Path(__file__).resolve().parents[3] / "database" / "supabase_postgres_schema.sql"
)


class CrossGroupAccessError(PermissionError):
    """Raised when a caller attempts to read or mutate another SHG group's record."""


class RolePermissionError(PermissionError):
    """Raised when a caller's role is not permitted for a protected action."""


class DomainValidationError(ValueError):
    """Raised when domain input or capacity constraints are violated."""


class PayoutGateError(ValueError):
    """Raised when quality, buyer payment, or quorum approval gates block payout release."""


class DomainConflictError(ValueError):
    """Raised when an action conflicts with existing account or resource state (HTTP 409)."""


class OtpRequiredError(PermissionError):
    """Raised when SMS OTP verification is required in live mode (HTTP 401)."""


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

    def __init__(
        self,
        db_path: str | None = None,
        *,
        database_url: str | None = None,
        pg_connector: Any | None = None,
    ) -> None:
        settings = get_settings()
        explicit_pg = (
            database_url.strip()
            if database_url is not None
            else ("" if db_path == ":memory:" else settings.database_url)
        )
        self.database_url = explicit_pg
        self._is_postgres = explicit_pg.startswith(("postgres://", "postgresql://"))
        self.db_path = explicit_pg if self._is_postgres else (db_path or settings.database_path)
        self._lock = threading.RLock()
        self._subscribers: list[
            tuple[asyncio.AbstractEventLoop, asyncio.Queue[AgentEvent], str, str | None]
        ] = []

        if self._is_postgres:
            self._conn = PostgresConnectionAdapter(
                explicit_pg, connector=pg_connector
            )
        else:
            if self.db_path != ":memory:":
                Path(self.db_path).parent.mkdir(parents=True, exist_ok=True)
            self._conn = sqlite3.connect(self.db_path, check_same_thread=False)
            self._conn.row_factory = sqlite3.Row
            self._conn.execute("PRAGMA foreign_keys = ON;")

        self._init_schema()
        self._seed_if_empty()

    @property
    def db_mode(self) -> str:
        if self._is_postgres:
            return "postgres"
        return "memory" if self.db_path == ":memory:" else "sqlite"

    def _init_schema(self) -> None:
        if self._is_postgres:
            row = self._conn.execute(
                "SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'groups' LIMIT 1"
            ).fetchone()
            if row is None and POSTGRES_SCHEMA_PATH.exists():
                pg_sql = POSTGRES_SCHEMA_PATH.read_text(encoding="utf-8")
                self._conn.executescript(pg_sql)
        elif SCHEMA_PATH.exists():
            sql = SCHEMA_PATH.read_text(encoding="utf-8")
            self._conn.executescript(sql)
        # Forward-compatible column migrations for existing local SQLite databases.
        migrations = (
            ("members", "mobile_e164", "TEXT"),
            ("members", "is_active", "INTEGER NOT NULL DEFAULT 1"),
            ("orders", "labor_rate_per_unit", "TEXT"),
            ("quality_checks", "work_log_id", "TEXT"),
            ("quality_checks", "assignment_id", "TEXT"),
            ("quality_checks", "member_id", "TEXT"),
            ("defects", "work_log_id", "TEXT"),
            ("defects", "assignment_id", "TEXT"),
            ("defects", "member_id", "TEXT"),
            ("rework_records", "resolved_quantity", "INTEGER NOT NULL DEFAULT 0"),
            ("rework_records", "rejected_quantity", "INTEGER NOT NULL DEFAULT 0"),
            ("disputes", "resolved_by", "TEXT"),
            ("disputes", "bonus_amount", "TEXT NOT NULL DEFAULT '0.00'"),
            ("disputes", "deduction_amount", "TEXT NOT NULL DEFAULT '0.00'"),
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
        self._conn.execute(
            """
            UPDATE members
            SET mobile_e164 = phone
            WHERE (mobile_e164 IS NULL OR TRIM(mobile_e164) = '')
              AND phone IS NOT NULL
              AND TRIM(phone) != ''
            """
        )
        self._conn.execute(
            """
            UPDATE members
            SET phone = mobile_e164
            WHERE (phone IS NULL OR TRIM(phone) = '')
              AND mobile_e164 IS NOT NULL
              AND TRIM(mobile_e164) != ''
            """
        )
        self._conn.commit()
        self._ensure_invite_schema_migrations()
        self._ensure_profile_schema_migrations()
        self._ensure_quality_costing_migrations()

    def _ensure_quality_costing_migrations(self) -> None:
        """Add persisted order costing columns and member_quality_inspections table."""
        cur = self._conn.cursor()
        order_cols = {
            str(row["name"])
            for row in cur.execute("PRAGMA table_info(orders)").fetchall()
        }
        for col_name, col_default in (
            ("piece_rate", "'0.00'"),
            ("material_cost_per_unit", "'0.00'"),
            ("total_cost", "'0.00'"),
            ("fair_quote", "'0.00'"),
            ("projected_group_profit", "'0.00'"),
            ("leader_coordination_fee", "'300.00'"),
            ("qc_inspection_fee", "'200.00'"),
        ):
            if col_name not in order_cols:
                cur.execute(
                    f"ALTER TABLE orders ADD COLUMN {col_name} TEXT NOT NULL DEFAULT {col_default}"
                )
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS payout_settlements (
                id TEXT PRIMARY KEY,
                group_id TEXT NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
                order_id TEXT NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
                recipient_id TEXT NOT NULL,
                recipient_role TEXT NOT NULL,
                amount TEXT NOT NULL DEFAULT '0.00',
                payment_mode TEXT NOT NULL DEFAULT 'cash',
                upi_id TEXT,
                utr_reference TEXT,
                settlement_status TEXT NOT NULL DEFAULT 'pending',
                paid_at TEXT,
                confirmed_at TEXT,
                settled_by TEXT,
                updated_at TEXT NOT NULL,
                UNIQUE (group_id, order_id, recipient_id, recipient_role)
            )
            """
        )
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS member_quality_inspections (
                id TEXT PRIMARY KEY,
                group_id TEXT NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
                order_id TEXT NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
                member_id TEXT NOT NULL REFERENCES members (id) ON DELETE CASCADE,
                stage TEXT NOT NULL DEFAULT 'before_dispatch',
                assigned_qty INTEGER NOT NULL DEFAULT 0,
                grade_a_qty INTEGER NOT NULL DEFAULT 0,
                rework_qty INTEGER NOT NULL DEFAULT 0,
                rejected_qty INTEGER NOT NULL DEFAULT 0,
                checklist_results_json TEXT NOT NULL DEFAULT '[]',
                defect_tags_json TEXT NOT NULL DEFAULT '[]',
                severity TEXT NOT NULL DEFAULT 'minor',
                notes TEXT,
                inspector_name TEXT,
                updated_by TEXT,
                updated_at TEXT NOT NULL,
                UNIQUE (group_id, order_id, member_id, stage)
            )
            """
        )
        for seed_order in SEED_ORDERS:
            cur.execute(
                """
                UPDATE orders
                SET piece_rate = ?,
                    material_cost_per_unit = ?,
                    total_cost = ?,
                    fair_quote = ?,
                    projected_group_profit = ?
                WHERE id = ? AND piece_rate = '0.00'
                """,
                (
                    seed_order.pieceRate,
                    seed_order.materialCostPerUnit,
                    seed_order.totalCost,
                    seed_order.fairQuote,
                    seed_order.projectedGroupProfit,
                    seed_order.id,
                ),
            )
        mq_row = cur.execute("SELECT COUNT(*) AS cnt FROM member_quality_inspections").fetchone()
        existing_mq_cnt = int(mq_row["cnt"] or 0) if mq_row else 0
        if existing_mq_cnt == 0:
            has_seed_garments = cur.execute(
                "SELECT 1 FROM orders WHERE id = ?", (ORDER_G1_GARMENTS_ID,)
            ).fetchone()
            if has_seed_garments:
                seeded_member_qc = [
                    ("66000000-0000-4000-8000-000000000661", ORDER_G1_GARMENTS_ID, MEMBER_G1_MEMBER_ID, "before_dispatch", 35, 35, 0, 0, "All 35 sets accepted"),
                    ("66000000-0000-4000-8000-000000000662", ORDER_G1_GARMENTS_ID, MEMBER_G1_M4_ID, "before_dispatch", 35, 35, 0, 0, "All 35 sets accepted"),
                    ("66000000-0000-4000-8000-000000000663", ORDER_G1_GARMENTS_ID, MEMBER_G1_M5_ID, "before_dispatch", 30, 30, 0, 0, "All 30 sets accepted"),
                    ("66000000-0000-4000-8000-000000000664", ORDER_G1_FOOD_ID, MEMBER_G1_M6_ID, "during_production", 104, 90, 6, 0, "6 jars need re-labeling"),
                ]
                for mqc_id, oid, mid, stg, asg, ga, rw, rj, mnotes in seeded_member_qc:
                    cur.execute(
                        """
                        INSERT OR IGNORE INTO member_quality_inspections (
                            id, group_id, order_id, member_id, stage, assigned_qty,
                            grade_a_qty, rework_qty, rejected_qty, checklist_results_json,
                            defect_tags_json, severity, notes, inspector_name, updated_by, updated_at
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', '[]', 'minor', ?, 'Quality Checker (Demo)', ?, ?)
                        """,
                        (mqc_id, GROUP_1_ID, oid, mid, stg, asg, ga, rw, rj, mnotes, MEMBER_G1_CHECKER_ID, "2026-12-03T09:15:00Z"),
                    )
        self._conn.commit()

    def _ensure_profile_schema_migrations(self) -> None:
        """Keep existing SQLite DB files compatible with Role-Based Profile columns."""
        cur = self._conn.cursor()
        group_cols = {
            str(row["name"])
            for row in cur.execute("PRAGMA table_info(groups)").fetchall()
        }
        if "village_area" not in group_cols:
            cur.execute("ALTER TABLE groups ADD COLUMN village_area TEXT NOT NULL DEFAULT ''")
        if "group_upi_id" not in group_cols:
            cur.execute("ALTER TABLE groups ADD COLUMN group_upi_id TEXT")

        member_cols = {
            str(row["name"])
            for row in cur.execute("PRAGMA table_info(members)").fetchall()
        }
        if "skills_profile_json" not in member_cols:
            cur.execute("ALTER TABLE members ADD COLUMN skills_profile_json TEXT NOT NULL DEFAULT '[]'")
        if "daily_hours" not in member_cols:
            cur.execute("ALTER TABLE members ADD COLUMN daily_hours TEXT NOT NULL DEFAULT '4.5'")
        if "available_for_orders" not in member_cols:
            cur.execute("ALTER TABLE members ADD COLUMN available_for_orders INTEGER NOT NULL DEFAULT 1")
        if "upi_id" not in member_cols:
            cur.execute("ALTER TABLE members ADD COLUMN upi_id TEXT")
        if "does_production" not in member_cols:
            cur.execute("ALTER TABLE members ADD COLUMN does_production INTEGER NOT NULL DEFAULT 0")
        if "inspection_specialties_json" not in member_cols:
            cur.execute("ALTER TABLE members ADD COLUMN inspection_specialties_json TEXT NOT NULL DEFAULT '[]'")
        if "profile_completed" not in member_cols:
            cur.execute("ALTER TABLE members ADD COLUMN profile_completed INTEGER NOT NULL DEFAULT 0")
        self._conn.commit()

    def _ensure_invite_schema_migrations(self) -> None:
        """Keep SQLite DB files created before invite onboarding compatible without migration downtime."""
        cur = self._conn.cursor()
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS group_invite_codes (
                code TEXT PRIMARY KEY,
                group_id TEXT NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
                role TEXT NOT NULL CHECK (role IN ('quality_checker', 'member')),
                created_at TEXT NOT NULL,
                UNIQUE (group_id, role)
            )
            """
        )
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS keypad_members (
                id TEXT PRIMARY KEY,
                group_id TEXT NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
                member_name TEXT NOT NULL,
                phone_e164 TEXT NOT NULL,
                phone_10 TEXT NOT NULL,
                preferred_language TEXT NOT NULL DEFAULT 'mr' CHECK (preferred_language IN ('en', 'mr', 'hi')),
                created_by TEXT,
                created_at TEXT NOT NULL,
                UNIQUE (group_id, phone_e164)
            )
            """
        )
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS announcements (
                id TEXT PRIMARY KEY,
                group_id TEXT NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
                category TEXT NOT NULL CHECK (category IN ('new_order', 'billing_status', 'payment_received', 'meeting_details', 'general')),
                title TEXT NOT NULL,
                message TEXT NOT NULL,
                order_id TEXT REFERENCES orders (id) ON DELETE SET NULL,
                order_code TEXT,
                created_by TEXT NOT NULL,
                created_by_role TEXT NOT NULL,
                created_at TEXT NOT NULL
            )
            """
        )
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS work_offers (
                id TEXT PRIMARY KEY,
                group_id TEXT NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
                order_id TEXT NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
                order_code TEXT NOT NULL,
                member_id TEXT NOT NULL REFERENCES members (id) ON DELETE CASCADE,
                member_name TEXT NOT NULL DEFAULT '',
                status TEXT NOT NULL CHECK (status IN ('accepted', 'declined')),
                committed_units INTEGER NOT NULL DEFAULT 0,
                unit_label TEXT NOT NULL DEFAULT 'units',
                idempotency_key TEXT UNIQUE,
                responded_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                UNIQUE (group_id, order_id, member_id)
            )
            """
        )
        cols = {str(row["name"]) for row in cur.execute("PRAGMA table_info(members)").fetchall()}
        if "phone" not in cols:
            cur.execute("ALTER TABLE members ADD COLUMN phone TEXT")
        if "photo_url" not in cols:
            cur.execute("ALTER TABLE members ADD COLUMN photo_url TEXT")
        self._conn.commit()
        group_rows = cur.execute("SELECT id FROM groups").fetchall()
        for gr in group_rows:
            self._ensure_group_invites_locked(str(gr["id"]), cur=cur)
        self._conn.commit()

    def _seed_if_empty(self) -> None:
        row = self._conn.execute("SELECT COUNT(*) AS cnt FROM groups").fetchone()
        count = int(row["cnt"] or 0) if row else 0
        if count == 0:
            self._insert_seed_data()

    def reset_demo_data(self, *, group_id: str = GROUP_1_ID) -> DemoResetResponse:
        """Idempotently reset one SHG group's tables and re-seed clean demo state."""
        group_scoped_tables = (
            "http_idempotency_records",
            "rag_documents",
            "announcements",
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
            "payout_settlements",
            "payout_items",
            "rework_records",
            "defects",
            "member_quality_inspections",
            "quality_checks",
            "work_offers",
            "work_logs",
            "assignments",
            "tasks",
            "cost_estimates",
            "proposals",
            "audit_events",
            "orders",
            "keypad_members",
            "group_invite_codes",
            "members",
        )
        with self._lock:
            cur = self._conn.cursor()
            for tbl in group_scoped_tables:
                cur.execute(f"DELETE FROM {tbl} WHERE group_id = ?", (group_id,))
            cur.execute("DELETE FROM groups WHERE id = ?", (group_id,))
            self._conn.commit()
            self._insert_seed_data(only_group_id=group_id)
            orders_cnt = int(
                (
                    cur.execute(
                        "SELECT COUNT(*) AS cnt FROM orders WHERE group_id = ?", (group_id,)
                    ).fetchone()
                    or {"cnt": 0}
                )["cnt"]
            )
            proposals_cnt = int(
                (
                    cur.execute(
                        "SELECT COUNT(*) AS cnt FROM proposals WHERE group_id = ?", (group_id,)
                    ).fetchone()
                    or {"cnt": 0}
                )["cnt"]
            )
            members_cnt = int(
                (
                    cur.execute(
                        "SELECT COUNT(*) AS cnt FROM members WHERE group_id = ?", (group_id,)
                    ).fetchone()
                    or {"cnt": 0}
                )["cnt"]
            )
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
                INSERT INTO groups (id, name, primary_language, village_area, group_upi_id, created_at)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (
                    grp["id"],
                    grp["name"],
                    grp["primary_language"],
                    grp.get("village_area", ""),
                    grp.get("group_upi_id"),
                    grp["created_at"],
                ),
            )
            self._ensure_group_invites_locked(grp["id"], cur=cur)

        for m in SEED_MEMBERS:
            if only_group_id and m["group_id"] != only_group_id:
                continue
            avail_orders = bool(m.get("available_for_orders", True))
            cur.execute(
                """
                INSERT INTO members (
                    id, group_id, name, role, mobile_e164, skills_json, skills_profile_json,
                    available_capacity, current_assigned_load, daily_hours,
                    is_available, is_active, available_for_orders, upi_id, does_production,
                    inspection_specialties_json, profile_completed, language,
                    consent_recorded, consent_recorded_at, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    m["id"],
                    m["group_id"],
                    m["name"],
                    m["role"],
                    m.get("mobile_e164"),
                    json.dumps(m["skills"]),
                    json.dumps(m.get("skills_profile", [])),
                    m["available_capacity"],
                    m["current_assigned_load"],
                    float(m.get("daily_hours", 4.5)),
                    1 if avail_orders else 0,
                    1,
                    1 if avail_orders else 0,
                    m.get("upi_id"),
                    1 if m.get("does_production", False) else 0,
                    json.dumps(m.get("inspection_specialties", [])),
                    1 if m.get("profile_completed", True) else 0,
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
                    estimated_margin_pct, piece_rate, material_cost_per_unit,
                    total_cost, fair_quote, projected_group_profit,
                    leader_coordination_fee, qc_inspection_fee,
                    quality_checklist_json, items_json,
                    buyer_paid, quality_passed, quorum_approved, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
                    order.pieceRate,
                    order.materialCostPerUnit,
                    order.totalCost,
                    order.fairQuote,
                    order.projectedGroupProfit,
                    order.leaderCoordinationFee,
                    order.qcInspectionFee,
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

        # Seed member-wise quality inspections for Orders 1 & 2
        if not only_group_id or only_group_id == GROUP_1_ID:
            seeded_member_qc = [
                ("66000000-0000-4000-8000-000000000661", ORDER_G1_GARMENTS_ID, MEMBER_G1_MEMBER_ID, "before_dispatch", 35, 35, 0, 0, "All 35 sets accepted"),
                ("66000000-0000-4000-8000-000000000662", ORDER_G1_GARMENTS_ID, MEMBER_G1_M4_ID, "before_dispatch", 35, 35, 0, 0, "All 35 sets accepted"),
                ("66000000-0000-4000-8000-000000000663", ORDER_G1_GARMENTS_ID, MEMBER_G1_M5_ID, "before_dispatch", 30, 30, 0, 0, "All 30 sets accepted"),
                ("66000000-0000-4000-8000-000000000664", ORDER_G1_FOOD_ID, MEMBER_G1_M6_ID, "during_production", 104, 90, 6, 0, "6 jars need re-labeling"),
            ]
            for mqc_id, oid, mid, stg, asg, ga, rw, rj, mnotes in seeded_member_qc:
                cur.execute(
                    """
                    INSERT INTO member_quality_inspections (
                        id, group_id, order_id, member_id, stage, assigned_qty,
                        grade_a_qty, rework_qty, rejected_qty, checklist_results_json,
                        defect_tags_json, severity, notes, inspector_name, updated_by, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', '[]', 'minor', ?, 'Quality Checker (Demo)', ?, ?)
                    """,
                    (mqc_id, GROUP_1_ID, oid, mid, stg, asg, ga, rw, rj, mnotes, MEMBER_G1_CHECKER_ID, "2026-12-03T09:15:00Z"),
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
                "YES",
                "2026-12-02T10:00:00Z",
            ),
            (
                "81000000-0000-4000-8000-000000000812",
                MEMBER_G1_M4_ID,
                "sms",
                "YES",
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
                "Reply YES or 1 to approve, or NO or 2 to reject quote ₹20400.00 for Cotton Tote Sets.",
                "sent",
                "2026-12-02T09:32:00Z",
            ),
        )

        seeded_announcements = [
            (
                "83000000-0000-4000-8000-000000000831",
                GROUP_1_ID,
                "new_order",
                "New Festival Order: 90 Terracotta Planters",
                "GreenCraft Homes confirmed 90 Hand-Painted Terracotta Festival Planters due Dec 18. Review checklist and member split before dispatch.",
                ORDER_G1_CRAFTS_ID,
                "ORD-2026-103",
                "Manglatai (Group Leader)",
                "leader",
                "2026-12-03T10:30:00Z",
            ),
            (
                "83000000-0000-4000-8000-000000000832",
                GROUP_1_ID,
                "payment_received",
                "Buyer Payment Received for ORD-2026-101",
                "District Craft Emporium settled ₹20,400.00 for 100 Handloom Cotton Tote Sets. Payout release is open for group majority approval.",
                ORDER_G1_GARMENTS_ID,
                "ORD-2026-101",
                "Manglatai (Group Leader)",
                "leader",
                "2026-12-02T16:15:00Z",
            ),
            (
                "83000000-0000-4000-8000-000000000833",
                GROUP_1_ID,
                "meeting_details",
                "Weekly SHG Meeting — Friday 4:00 PM",
                "All members and quality checkers meet at Savitribai Community Hall on Friday at 4:00 PM to review pickle jar labelling and cotton bag stock.",
                None,
                None,
                "Manglatai (Group Leader)",
                "leader",
                "2026-12-01T11:00:00Z",
            ),
        ]
        for (
            ann_id,
            grp_id,
            category,
            title,
            message,
            order_id,
            order_code,
            created_by,
            created_by_role,
            created_at,
        ) in seeded_announcements:
            cur.execute(
                """
                INSERT INTO announcements (
                    id, group_id, category, title, message, order_id, order_code,
                    created_by, created_by_role, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    ann_id,
                    grp_id,
                    category,
                    title,
                    message,
                    order_id,
                    order_code,
                    created_by,
                    created_by_role,
                    created_at,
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
        row_keys = set(r.keys())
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
            pieceRate=(str(r["piece_rate"]) if "piece_rate" in row_keys and r["piece_rate"] else "0.00"),
            materialCostPerUnit=(
                str(r["material_cost_per_unit"])
                if "material_cost_per_unit" in row_keys and r["material_cost_per_unit"]
                else "0.00"
            ),
            totalCost=(str(r["total_cost"]) if "total_cost" in row_keys and r["total_cost"] else "0.00"),
            fairQuote=(str(r["fair_quote"]) if "fair_quote" in row_keys and r["fair_quote"] else "0.00"),
            projectedGroupProfit=(
                str(r["projected_group_profit"])
                if "projected_group_profit" in row_keys and r["projected_group_profit"]
                else "0.00"
            ),
            leaderCoordinationFee=(
                str(r["leader_coordination_fee"])
                if "leader_coordination_fee" in row_keys and r["leader_coordination_fee"] is not None
                else "300.00"
            ),
            qcInspectionFee=(
                str(r["qc_inspection_fee"])
                if "qc_inspection_fee" in row_keys and r["qc_inspection_fee"] is not None
                else "200.00"
            ),
            leader_coordination_fee=(
                str(r["leader_coordination_fee"])
                if "leader_coordination_fee" in row_keys and r["leader_coordination_fee"] is not None
                else "300.00"
            ),
            qc_inspection_fee=(
                str(r["qc_inspection_fee"])
                if "qc_inspection_fee" in row_keys and r["qc_inspection_fee"] is not None
                else "200.00"
            ),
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
        if ctx.role != "leader":
            raise RolePermissionError("Only an SHG leader can create new group orders.")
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
            pieceRate="0.00",
            materialCostPerUnit="0.00",
            totalCost="0.00",
            fairQuote="0.00",
            projectedGroupProfit="0.00",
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
                estimated_margin_pct, piece_rate, material_cost_per_unit,
                total_cost, fair_quote, projected_group_profit,
                quality_checklist_json, items_json,
                buyer_paid, quality_passed, quorum_approved, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
                order.pieceRate,
                order.materialCostPerUnit,
                order.totalCost,
                order.fairQuote,
                order.projectedGroupProfit,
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

        mqc_rows = self._conn.execute(
            """
            SELECT member_id, grade_a_qty, rework_qty, rejected_qty, updated_at
            FROM member_quality_inspections
            WHERE order_id = ? AND group_id = ?
            ORDER BY CASE WHEN stage = 'before_dispatch' THEN 0 ELSE 1 END, updated_at DESC
            """,
            (order_id, group_id),
        ).fetchall()
        qc_row = self._conn.execute(
            """
            SELECT
                COALESCE(SUM(inspected_quantity), 0) AS inspected,
                COALESCE(SUM(accepted_quantity), 0) AS accepted,
                COALESCE(SUM(rework_quantity), 0) AS rework,
                COALESCE(SUM(rejected_quantity), 0) AS rejected,
                COALESCE(MAX(created_at), '') AS latest_ts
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
        mqc_latest_ts = max(
            (str(mr["updated_at"] or "") for mr in mqc_rows),
            default="",
        )
        qc_latest_ts = str(qc_row["latest_ts"] or "") if qc_row else ""
        qc_inspected_val = int(qc_row["inspected"] or 0) if qc_row else 0
        using_mqc = bool(mqc_rows and (qc_inspected_val == 0 or mqc_latest_ts >= qc_latest_ts))
        if using_mqc:
            seen_mqc: dict[str, sqlite3.Row] = {}
            for mr in mqc_rows:
                mk = str(mr["member_id"])
                if mk not in seen_mqc:
                    seen_mqc[mk] = mr
            raw_accepted = sum(int(r["grade_a_qty"] or 0) for r in seen_mqc.values())
            raw_rework = sum(int(r["rework_qty"] or 0) for r in seen_mqc.values())
            raw_rejected = sum(int(r["rejected_qty"] or 0) for r in seen_mqc.values())
            inspected_qty = raw_accepted + raw_rework + raw_rejected
            accepted_qty = raw_accepted
            rework_qty = raw_rework
            rejected_qty = raw_rejected
        else:
            inspected_qty = qc_inspected_val
            raw_accepted = int(qc_row["accepted"] or 0) if qc_row else 0
            raw_rework = int(qc_row["rework"] or 0) if qc_row else 0
            raw_rejected = int(qc_row["rejected"] or 0) if qc_row else 0
            rw_resolved = int(rw_row["resolved"] or 0) if rw_row else 0
            rw_rejected_raw = int(rw_row["rew_rejected"] or 0) if rw_row else 0
            rw_applied = min(raw_rework, rw_resolved)
            rw_rejected = min(rw_applied, rw_rejected_raw)
            rw_accepted = max(0, rw_applied - rw_rejected)
            accepted_qty = raw_accepted + rw_accepted
            rework_qty = max(0, raw_rework - rw_applied)
            rejected_qty = raw_rejected + rw_rejected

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
        rejected_qty: int = 0,
        unit_label: str,
        piece_rate: str,
        bonus: str,
        deductions: str,
        net_payout: str,
        stage: str,
        language: str = "en",
        grade_a_pay: str | None = None,
        rework_held: str | None = None,
        rejected_stipend_pay: str | None = None,
        stipend_eligible_rejected: int = 0,
        stipend_rate_per_unit: str = "0.00",
        rejection_allowance_cap: int = 0,
    ) -> str:
        lang = (language or "en").split("-")[0].strip().lower()
        ga_pay = grade_a_pay or net_payout
        rew_held = rework_held or "0.00"
        rej_pay = rejected_stipend_pay or "0.00"
        if lang == "mr":
            parts = [
                f"{member_name}: स्वीकारलेले (दर्जा A) {accepted_qty} x ₹{piece_rate} (100%) = ₹{ga_pay}",
            ]
            if rework_qty > 0:
                parts.append(
                    f"दुरुस्ती (दर्जा B): {rework_qty} {unit_label} — सध्या ₹0 (दुरुस्तीनंतर ₹{rew_held} मिळतील)"
                )
            if rejected_qty > 0:
                excess = max(0, rejected_qty - stipend_eligible_rejected)
                extra_note = f", मर्यादेबाहेर {excess} साठी ₹0" if excess > 0 else ""
                parts.append(
                    f"नाकारलेले भत्ता (10% कमाल {rejection_allowance_cap}): {stipend_eligible_rejected}/{rejected_qty} x ₹{stipend_rate_per_unit} = ₹{rej_pay}{extra_note}"
                )
            parts.append(f"आता देय रक्कम: ₹{net_payout} (टप्पा: {stage})")
            return ". ".join(parts) + "."
        if lang == "hi":
            parts = [
                f"{member_name}: स्वीकृत (ग्रेड A) {accepted_qty} x ₹{piece_rate} (100%) = ₹{ga_pay}",
            ]
            if rework_qty > 0:
                parts.append(
                    f"सुधार (ग्रेड B): {rework_qty} {unit_label} — अभी ₹0 (ठीक होने पर ₹{rew_held} मिलेंगे)"
                )
            if rejected_qty > 0:
                excess = max(0, rejected_qty - stipend_eligible_rejected)
                extra_note = f", सीमा से ऊपर {excess} पर ₹0" if excess > 0 else ""
                parts.append(
                    f"अस्वीकृत भत्ता (10% अधिकतम {rejection_allowance_cap}): {stipend_eligible_rejected}/{rejected_qty} x ₹{stipend_rate_per_unit} = ₹{rej_pay}{extra_note}"
                )
            parts.append(f"अभी देय राशि: ₹{net_payout} (चरण: {stage})")
            return ". ".join(parts) + "."
        if lang == "kn":
            parts = [
                f"{member_name}: ಅಂಗೀಕೃತ (ಗ್ರೇಡ್ A) {accepted_qty} x ₹{piece_rate} (100%) = ₹{ga_pay}",
            ]
            if rework_qty > 0:
                parts.append(
                    f"ಮರುಕೆಲಸ (ಗ್ರೇಡ್ B): {rework_qty} {unit_label} — ಈಗ ₹0 (ಸರಿಪಡಿಸಿದ ನಂತರ ₹{rew_held} ಸಿಗುತ್ತದೆ)"
                )
            if rejected_qty > 0:
                excess = max(0, rejected_qty - stipend_eligible_rejected)
                extra_note = f", ಮಿತಿ ಮೀರಿದ {excess} ಕ್ಕೆ ₹0" if excess > 0 else ""
                parts.append(
                    f"ತಿರಸ್ಕೃತ ಭತ್ಯೆ (10% ಗರಿಷ್ಠ {rejection_allowance_cap}): {stipend_eligible_rejected}/{rejected_qty} x ₹{stipend_rate_per_unit} = ₹{rej_pay}{extra_note}"
                )
            parts.append(f"ಈಗ ಪಾವತಿಸಬೇಕಾದ ಮೊತ್ತ: ₹{net_payout} (ಹಂತ: {stage})")
            return ". ".join(parts) + "."
        parts = [
            f"{member_name}: Accepted (Grade A) {accepted_qty} x ₹{piece_rate} (100%) = ₹{ga_pay}",
        ]
        if rework_qty > 0:
            parts.append(
                f"Rework (Grade B): {rework_qty} {unit_label} — ₹0 now (₹{rew_held} unlocks once fixed)"
            )
        if rejected_qty > 0:
            excess = max(0, rejected_qty - stipend_eligible_rejected)
            extra_note = f", {excess} over cap = ₹0" if excess > 0 else ""
            parts.append(
                f"Rejected Stipend (10% capped at {rejection_allowance_cap}): {stipend_eligible_rejected}/{rejected_qty} x ₹{stipend_rate_per_unit} = ₹{rej_pay}{extra_note}"
            )
        parts.append(f"Total Payable Now: ₹{net_payout} (stage: {stage})")
        return ". ".join(parts) + "."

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

    def _resolve_order_cost_metrics_locked(
        self, order: Order
    ) -> tuple[str, str, str]:
        """Return exact (piece_rate, material_cost_per_unit, projected_group_profit) for an order."""
        piece_rate = Decimal(order.pieceRate or "0.00")
        mat_unit = Decimal(order.materialCostPerUnit or "0.00")
        profit = Decimal(order.projectedGroupProfit or "0.00")
        if piece_rate > Decimal("0") or mat_unit > Decimal("0") or Decimal(order.totalCost or "0.00") > Decimal("0"):
            return format_inr(piece_rate), format_inr(mat_unit), format_inr(profit)

        ce = self._conn.execute(
            """
            SELECT order_quantity, total_material_cost, total_labour_cost, expected_profit
            FROM cost_estimates
            WHERE order_id = ? AND group_id = ?
            ORDER BY version DESC, created_at DESC LIMIT 1
            """,
            (order.id, order.groupId),
        ).fetchone()
        if ce and int(ce["order_quantity"] or 0) > 0:
            qty_dec = Decimal(int(ce["order_quantity"]))
            calc_rate = round_money(Decimal(str(ce["total_labour_cost"] or "0.00")) / qty_dec)
            calc_mat = round_money(Decimal(str(ce["total_material_cost"] or "0.00")) / qty_dec)
            calc_profit = round_money(Decimal(str(ce["expected_profit"] or "0.00")))
            return format_inr(calc_rate), format_inr(calc_mat), format_inr(calc_profit)

        return "0.00", "0.00", "0.00"

    def _default_order_task_label_locked(self, order_id: str, group_id: str) -> str:
        row = self._conn.execute(
            "SELECT category, title FROM orders WHERE id = ? AND group_id = ?",
            (order_id, group_id),
        ).fetchone()
        if not row:
            return "Production task"
        cat = str(row["category"] or "").strip().lower()
        if cat == "garments":
            return "Stitching & Tailoring"
        if cat == "food":
            return "Food Prep & Packaging"
        if cat == "crafts":
            return "Crafts & Finishing"
        return str(row["title"] or "").strip() or "Production task"

    def _get_order_linked_members_locked(
        self, order_id: str, group_id: str
    ) -> list[dict[str, Any]]:
        """Dynamically fetch ONLY members linked to this order via assignments or work logs."""
        fallback_task = self._default_order_task_label_locked(order_id, group_id)
        assign_rows = self._conn.execute(
            """
            SELECT
                a.member_id,
                COALESCE(m.name, a.member_id) AS member_name,
                COALESCE(m.role, 'member') AS member_role,
                COALESCE(t.title, '') AS task_title,
                SUM(a.assigned_quantity) AS assigned_total
            FROM assignments a
            LEFT JOIN members m ON m.id = a.member_id
            LEFT JOIN tasks t ON t.id = a.task_id
            WHERE a.order_id = ? AND a.group_id = ?
            GROUP BY a.member_id
            ORDER BY MIN(a.created_at) ASC
            """,
            (order_id, group_id),
        ).fetchall()

        work_rows = self._conn.execute(
            """
            SELECT
                w.member_id,
                COALESCE(m.name, MAX(w.member_name)) AS member_name,
                COALESCE(m.role, 'member') AS member_role,
                MAX(COALESCE(w.notes, '')) AS task_title,
                SUM(w.units_completed) AS logged_total
            FROM work_logs w
            LEFT JOIN members m ON m.id = w.member_id
            WHERE w.order_id = ? AND w.group_id = ?
            GROUP BY w.member_id
            ORDER BY MIN(w.created_at) ASC
            """,
            (order_id, group_id),
        ).fetchall()

        linked: dict[str, dict[str, Any]] = {}
        for row in assign_rows:
            mid = str(row["member_id"])
            assigned_qty = max(0, int(row["assigned_total"] or 0))
            linked[mid] = {
                "member_id": mid,
                "member_name": str(row["member_name"]),
                "role": str(row["member_role"] or "member"),
                "task_name": str(row["task_title"] or "").strip() or fallback_task,
                "assigned_qty": assigned_qty,
                "logged_qty": 0,
            }

        for row in work_rows:
            mid = str(row["member_id"])
            logged_qty = max(0, int(row["logged_total"] or 0))
            if mid in linked:
                linked[mid]["logged_qty"] = logged_qty
                if logged_qty > linked[mid]["assigned_qty"]:
                    linked[mid]["assigned_qty"] = logged_qty
            else:
                linked[mid] = {
                    "member_id": mid,
                    "member_name": str(row["member_name"]),
                    "role": str(row["member_role"] or "member"),
                    "task_name": str(row["task_title"] or "").strip() or fallback_task,
                    "assigned_qty": logged_qty,
                    "logged_qty": logged_qty,
                }
        return list(linked.values())

    def _allocate_member_quality_counts_locked(
        self,
        *,
        order_id: str,
        group_id: str,
        linked: list[dict[str, Any]],
        total_accepted: int,
        total_rework: int,
        total_rejected: int,
    ) -> dict[str, tuple[int, int, int, int]]:
        """Resolve per-member (assigned_qty, accepted, rework, rejected) favoring direct lot attribution."""
        insp_rows = self._conn.execute(
            """
            SELECT * FROM member_quality_inspections
            WHERE order_id = ? AND group_id = ?
            ORDER BY CASE WHEN stage = 'before_dispatch' THEN 0 ELSE 1 END, updated_at DESC
            """,
            (order_id, group_id),
        ).fetchall()
        insp_by_member: dict[str, sqlite3.Row] = {}
        mqc_latest_ts = ""
        for ir in insp_rows:
            mid = str(ir["member_id"])
            ts = str(ir["updated_at"] or "")
            if ts > mqc_latest_ts:
                mqc_latest_ts = ts
            if mid not in insp_by_member:
                insp_by_member[mid] = ir

        qc_rows = self._conn.execute(
            """
            SELECT member_id,
                   COALESCE(SUM(accepted_quantity), 0) AS accepted,
                   COALESCE(SUM(rework_quantity), 0) AS rework,
                   COALESCE(SUM(rejected_quantity), 0) AS rejected,
                   COALESCE(MAX(created_at), '') AS latest_ts
            FROM quality_checks
            WHERE order_id = ? AND group_id = ? AND member_id IS NOT NULL AND member_id != ''
            GROUP BY member_id
            """,
            (order_id, group_id),
        ).fetchall()
        qc_overall_ts_row = self._conn.execute(
            "SELECT COALESCE(MAX(created_at), '') AS latest_ts FROM quality_checks WHERE order_id = ? AND group_id = ?",
            (order_id, group_id),
        ).fetchone()
        qc_latest_ts = str(qc_overall_ts_row["latest_ts"] or "") if qc_overall_ts_row else ""

        rw_rows = self._conn.execute(
            """
            SELECT assigned_member_id AS member_id,
                   COALESCE(SUM(rework_quantity), 0) AS rework_total,
                   COALESCE(SUM(resolved_quantity), 0) AS resolved,
                   COALESCE(SUM(rejected_quantity), 0) AS rew_rejected
            FROM rework_records
            WHERE order_id = ? AND group_id = ? AND assigned_member_id IS NOT NULL AND assigned_member_id != ''
            GROUP BY assigned_member_id
            """,
            (order_id, group_id),
        ).fetchall()
        rw_by_member = {str(r["member_id"]): r for r in rw_rows}

        att_qc_by_member: dict[str, tuple[int, int, int]] = {}
        for qr in qc_rows:
            mid = str(qr["member_id"])
            raw_acc = int(qr["accepted"] or 0)
            raw_rew = int(qr["rework"] or 0)
            raw_rej = int(qr["rejected"] or 0)
            rwr = rw_by_member.get(mid)
            if rwr is not None:
                applied = min(raw_rew, int(rwr["resolved"] or 0))
                rw_rej = min(applied, int(rwr["rew_rejected"] or 0))
                rw_acc = max(0, applied - rw_rej)
                att_qc_by_member[mid] = (
                    raw_acc + rw_acc,
                    max(0, raw_rew - applied),
                    raw_rej + rw_rej,
                )
            else:
                att_qc_by_member[mid] = (raw_acc, raw_rew, raw_rej)

        use_mqc = bool(insp_by_member) and (not qc_latest_ts or mqc_latest_ts >= qc_latest_ts)
        allocated: dict[str, list[int]] = {}
        rem_acc = max(0, total_accepted)
        rem_rew = max(0, total_rework)
        rem_rej = max(0, total_rejected)

        # Pass 1: Lock directly attributed member inspections, QC checks, or rework records
        for b in linked:
            mid = str(b["member_id"])
            cap = max(int(b["assigned_qty"]), int(b["logged_qty"]))
            acc = rew = rej = 0
            if use_mqc and mid in insp_by_member:
                insp = insp_by_member[mid]
                raw_acc = int(insp["grade_a_qty"])
                raw_rew = int(insp["rework_qty"])
                raw_rej = int(insp["rejected_qty"])
                rwr = rw_by_member.get(mid)
                if rwr is not None:
                    applied = min(raw_rew, int(rwr["resolved"] or 0))
                    rw_rej = min(applied, int(rwr["rew_rejected"] or 0))
                    rw_acc = max(0, applied - rw_rej)
                    acc = raw_acc + rw_acc
                    rew = max(0, raw_rew - applied)
                    rej = raw_rej + rw_rej
                else:
                    acc, rew, rej = raw_acc, raw_rew, raw_rej
                cap = max(cap, acc + rew + rej)
            elif mid in att_qc_by_member:
                att_acc, att_rew, att_rej = att_qc_by_member[mid]
                rew = min(att_rew, rem_rew) if rem_rew > 0 else att_rew
                rej = min(att_rej, rem_rej) if rem_rej > 0 else att_rej
                acc = min(att_acc, rem_acc) if rem_acc > 0 else att_acc
                cap = max(cap, acc + rew + rej)
            elif mid in rw_by_member:
                rwr = rw_by_member[mid]
                pending_rw = max(
                    0,
                    int(rwr["rework_total"] or 0) - int(rwr["resolved"] or 0),
                )
                rw_rej = int(rwr["rew_rejected"] or 0)
                rew = min(cap, pending_rw, rem_rew)
                rej = min(max(0, cap - rew), rw_rej, rem_rej)

            rem_acc = max(0, rem_acc - acc)
            rem_rew = max(0, rem_rew - rew)
            rem_rej = max(0, rem_rej - rej)
            allocated[mid] = [cap, acc, rew, rej]

        # Pass 2: Distribute only genuinely unattributed remainder across remaining slack capacity
        slack_members = [
            b
            for b in linked
            if max(0, allocated[str(b["member_id"])][0] - sum(allocated[str(b["member_id"])][1:])) > 0
            and not (use_mqc and str(b["member_id"]) in insp_by_member)
        ]
        total_slack = sum(
            max(0, allocated[str(b["member_id"])][0] - sum(allocated[str(b["member_id"])][1:]))
            for b in slack_members
        )
        if total_slack > 0 and (rem_acc > 0 or rem_rew > 0 or rem_rej > 0):
            for idx, b in enumerate(slack_members):
                mid = str(b["member_id"])
                cap, cur_acc, cur_rew, cur_rej = allocated[mid]
                free_cap = max(0, cap - (cur_acc + cur_rew + cur_rej))
                if idx == len(slack_members) - 1:
                    add_acc = min(free_cap, rem_acc)
                    add_rew = min(max(0, free_cap - add_acc), rem_rew)
                    add_rej = min(max(0, free_cap - add_acc - add_rew), rem_rej)
                else:
                    share = Decimal(free_cap) / Decimal(total_slack)
                    add_acc = min(free_cap, int(round(float(share * rem_acc))))
                    add_rew = min(max(0, free_cap - add_acc), int(round(float(share * rem_rew))))
                    add_rej = min(
                        max(0, free_cap - add_acc - add_rew),
                        int(round(float(share * rem_rej))),
                    )
                rem_acc = max(0, rem_acc - add_acc)
                rem_rew = max(0, rem_rew - add_rew)
                rem_rej = max(0, rem_rej - add_rej)
                allocated[mid] = [cap, cur_acc + add_acc, cur_rew + add_rew, cur_rej + add_rej]

        return {mid: (vals[0], vals[1], vals[2], vals[3]) for mid, vals in allocated.items()}

    def _get_dispute_adjustments_by_member_locked(
        self, order_id: str, group_id: str
    ) -> dict[str, tuple[Decimal, Decimal]]:
        rows = self._conn.execute(
            """
            SELECT member_id, bonus_amount, deduction_amount
            FROM disputes
            WHERE order_id = ? AND group_id = ? AND status = 'resolved'
            """,
            (order_id, group_id),
        ).fetchall()
        adjustments: dict[str, tuple[Decimal, Decimal]] = {}
        for r in rows:
            mid = str(r["member_id"])
            prev_b, prev_d = adjustments.get(mid, (Decimal("0.00"), Decimal("0.00")))
            b_val = Decimal(str(r["bonus_amount"] or "0.00")) if "bonus_amount" in r.keys() else Decimal("0.00")
            d_val = Decimal(str(r["deduction_amount"] or "0.00")) if "deduction_amount" in r.keys() else Decimal("0.00")
            adjustments[mid] = (prev_b + b_val, prev_d + d_val)
        return adjustments

    def _recompute_order_payouts_locked(
        self, order_id: str, group_id: str
    ) -> None:
        """Recalculate persisted payout_items whenever costing, quality, or resolved disputes change."""
        order = self.get_order(order_id, group_id=group_id)
        if not order:
            return
        piece_rate, mat_unit, _ = self._resolve_order_cost_metrics_locked(order)
        linked = self._get_order_linked_members_locked(order_id, group_id)
        if not linked:
            return
        dispute_adj = self._get_dispute_adjustments_by_member_locked(order_id, group_id)

        has_mqc = self._conn.execute(
            "SELECT 1 FROM member_quality_inspections WHERE order_id = ? AND group_id = ? LIMIT 1",
            (order_id, group_id),
        ).fetchone()
        has_att_qc = self._conn.execute(
            "SELECT 1 FROM quality_checks WHERE order_id = ? AND group_id = ? AND member_id IS NOT NULL AND member_id != '' LIMIT 1",
            (order_id, group_id),
        ).fetchone()

        existing_payouts = {
            str(r["member_id"]): r
            for r in self._conn.execute(
                "SELECT * FROM payout_items WHERE order_id = ? AND group_id = ?",
                (order_id, group_id),
            ).fetchall()
        }

        if not has_mqc and not has_att_qc and not existing_payouts:
            return

        readiness = self.get_order_readiness(order_id, group_id=group_id)
        tot_acc = int(readiness.acceptedQuantity) if readiness else 0
        tot_rew = int(readiness.reworkQuantity) if readiness else 0
        tot_rej = int(readiness.rejectedQuantity) if readiness else 0
        per_member = self._allocate_member_quality_counts_locked(
            order_id=order_id,
            group_id=group_id,
            linked=linked,
            total_accepted=tot_acc,
            total_rework=tot_rew,
            total_rejected=tot_rej,
        )

        stage = "work_done"
        if order.quorumApproved and order.buyerPaid and order.qualityPassed:
            stage = "payout_approved"
        elif order.buyerPaid and order.qualityPassed:
            stage = "buyer_paid"
        elif order.qualityPassed:
            stage = "quality_passed"

        now = _utc_now()
        for mem in linked:
            mid = str(mem["member_id"])
            assigned_qty = int(mem["assigned_qty"])
            logged_qty = max(int(mem["logged_qty"]), assigned_qty)
            prev = existing_payouts.get(mid)
            if has_mqc or has_att_qc:
                eff_assigned, ga, rw, rj = per_member.get(mid, (assigned_qty, 0, 0, 0))
            elif prev is not None:
                ga = int(prev["accepted_quantity"])
                rw = int(prev["rework_quantity"])
                rj = int(prev["rejected_quantity"])
                eff_assigned = max(assigned_qty, int(prev["logged_quantity"]), ga + rw + rj)
            else:
                ga = rw = rj = 0
                eff_assigned = assigned_qty

            calc = calculate_member_quality_payout(
                assigned_qty=eff_assigned,
                grade_a_qty=ga,
                rework_qty=rw,
                rejected_qty=rj,
                piece_rate=piece_rate,
                material_cost_per_unit=mat_unit,
            )
            disp_bonus, disp_ded = dispute_adj.get(mid, (Decimal("0.00"), Decimal("0.00")))
            eff_bonus_str = format_inr(Decimal(calc.rejected_stipend_pay) + disp_bonus)
            eff_ded_str = format_inr(disp_ded)
            eff_net_str = format_inr(
                max(Decimal("0.00"), Decimal(calc.total_payable_now) + disp_bonus - disp_ded)
            )
            expl = self._format_payout_explanation(
                member_name=str(mem["member_name"]),
                accepted_qty=calc.grade_a_qty,
                rework_qty=calc.rework_qty,
                rejected_qty=calc.rejected_qty,
                unit_label=order.unit,
                piece_rate=calc.piece_rate,
                bonus=eff_bonus_str,
                deductions=eff_ded_str,
                net_payout=eff_net_str,
                stage=stage,
                language="en",
                grade_a_pay=calc.grade_a_pay,
                rework_held=calc.rework_held_potential,
                rejected_stipend_pay=calc.rejected_stipend_pay,
                stipend_eligible_rejected=calc.stipend_eligible_rejected,
                stipend_rate_per_unit=calc.stipend_rate_per_unit,
                rejection_allowance_cap=calc.rejection_allowance_cap,
            )
            facts = {
                **calc.to_dict(),
                "dispute_bonus": format_inr(disp_bonus),
                "dispute_deductions": eff_ded_str,
                "total_payable_now": eff_net_str,
                "member_name": mem["member_name"],
                "task_name": mem["task_name"],
                "stage": stage,
            }
            if prev is not None:
                cur_status = str(prev["status"])
                if order.quorumApproved and order.buyerPaid and order.qualityPassed:
                    cur_status = "approved"
                elif cur_status == "approved" and not order.qualityPassed:
                    cur_status = "pending"
                self._conn.execute(
                    """
                    UPDATE payout_items
                    SET logged_quantity = ?, accepted_quantity = ?, rework_quantity = ?,
                        rejected_quantity = ?, piece_rate = ?, gross_piece_earnings = ?,
                        bonus = ?, deductions = ?, net_payout = ?, stage = ?, status = ?,
                        explanation_text = ?, explanation_facts_json = ?, updated_at = ?
                    WHERE id = ? AND group_id = ?
                    """,
                    (
                        max(logged_qty, eff_assigned),
                        calc.grade_a_qty,
                        calc.rework_qty,
                        calc.rejected_qty,
                        calc.piece_rate,
                        calc.grade_a_pay,
                        eff_bonus_str,
                        eff_ded_str,
                        eff_net_str,
                        stage,
                        cur_status,
                        expl,
                        json.dumps(facts),
                        now,
                        prev["id"],
                        group_id,
                    ),
                )
            else:
                self._conn.execute(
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
                        str(uuid.uuid4()),
                        group_id,
                        order_id,
                        mid,
                        str(mem["member_name"]),
                        str(mem["task_name"]),
                        max(logged_qty, eff_assigned),
                        calc.grade_a_qty,
                        calc.rework_qty,
                        calc.rejected_qty,
                        order.unit,
                        calc.piece_rate,
                        calc.grade_a_pay,
                        eff_bonus_str,
                        eff_ded_str,
                        eff_net_str,
                        stage,
                        "approved" if (order.quorumApproved and order.buyerPaid and order.qualityPassed) else "pending",
                        expl,
                        json.dumps(facts),
                        now,
                        now,
                    ),
                )

    def _compute_order_payout_members_from_logs(
        self, order: Order, *, group_id: str, language: str = "en"
    ) -> OrderPayoutSummary:
        linked = self._get_order_linked_members_locked(order.id, group_id)
        readiness = self.get_order_readiness(order.id, group_id=group_id)

        stage = "work_done"
        if order.quorumApproved and order.buyerPaid and order.qualityPassed:
            stage = "payout_approved"
        elif order.buyerPaid and order.qualityPassed:
            stage = "buyer_paid"
        elif order.qualityPassed:
            stage = "quality_passed"

        if not linked:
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

        total_accepted = int(readiness.acceptedQuantity) if readiness else 0
        total_rework = int(readiness.reworkQuantity) if readiness else 0
        total_rejected = int(readiness.rejectedQuantity) if readiness else 0

        piece_rate, mat_unit, _ = self._resolve_order_cost_metrics_locked(order)
        if Decimal(piece_rate or "0.00") <= Decimal("0"):
            piece_rate = str(
                order.laborRatePerUnit
                or order.fairWageFloorPerUnit
                or order.quotedRatePerUnit
                or "0.00"
            )
        per_member = self._allocate_member_quality_counts_locked(
            order_id=order.id,
            group_id=group_id,
            linked=linked,
            total_accepted=total_accepted,
            total_rework=total_rework,
            total_rejected=total_rejected,
        )

        dispute_adj = self._get_dispute_adjustments_by_member_locked(order.id, group_id)
        member_items: list[PayoutMemberItem] = []
        sum_gross = Decimal("0.00")
        sum_deductions = Decimal("0.00")
        sum_net = Decimal("0.00")
        sum_accepted_units = 0

        for b in linked:
            mid = str(b["member_id"])
            assigned_qty, acc, rew, rej = per_member.get(
                mid,
                (max(int(b["assigned_qty"]), int(b["logged_qty"])), 0, 0, 0),
            )

            calc = calculate_member_quality_payout(
                assigned_qty=assigned_qty,
                grade_a_qty=acc,
                rework_qty=rew,
                rejected_qty=rej,
                piece_rate=piece_rate,
                material_cost_per_unit=mat_unit,
            )
            disp_bonus, disp_ded = dispute_adj.get(mid, (Decimal("0.00"), Decimal("0.00")))
            eff_bonus_str = format_inr(Decimal(calc.rejected_stipend_pay) + disp_bonus)
            eff_ded_str = format_inr(disp_ded)
            eff_net_dec = max(
                Decimal("0.00"), Decimal(calc.total_payable_now) + disp_bonus - disp_ded
            )
            eff_net_str = format_inr(eff_net_dec)
            expl = self._format_payout_explanation(
                member_name=str(b["member_name"]),
                accepted_qty=calc.grade_a_qty,
                rework_qty=calc.rework_qty,
                rejected_qty=calc.rejected_qty,
                unit_label=order.unit,
                piece_rate=calc.piece_rate,
                bonus=eff_bonus_str,
                deductions=eff_ded_str,
                net_payout=eff_net_str,
                stage=stage,
                language=language,
                grade_a_pay=calc.grade_a_pay,
                rework_held=calc.rework_held_potential,
                rejected_stipend_pay=calc.rejected_stipend_pay,
                stipend_eligible_rejected=calc.stipend_eligible_rejected,
                stipend_rate_per_unit=calc.stipend_rate_per_unit,
                rejection_allowance_cap=calc.rejection_allowance_cap,
            )
            facts = {
                **calc.to_dict(),
                "dispute_bonus": format_inr(disp_bonus),
                "dispute_deductions": eff_ded_str,
                "total_payable_now": eff_net_str,
                "member_name": b["member_name"],
                "task_name": b["task_name"],
                "stage": stage,
            }
            member_items.append(
                PayoutMemberItem(
                    memberId=mid,
                    memberName=str(b["member_name"]),
                    taskName=str(b["task_name"]),
                    loggedQuantity=max(int(b["logged_qty"]), assigned_qty),
                    acceptedQuantity=calc.grade_a_qty,
                    reworkQuantity=calc.rework_qty,
                    rejectedQuantity=calc.rejected_qty,
                    unitLabel=order.unit,
                    pieceRate=calc.piece_rate,
                    grossAmount=calc.grade_a_pay,
                    bonus=eff_bonus_str,
                    deductions=eff_ded_str,
                    netAmount=eff_net_str,
                    stage=stage,  # type: ignore[arg-type]
                    status="approved" if order.quorumApproved else "pending",
                    explanationText=expl,
                    explanationFacts=facts,
                    assignedQuantity=calc.assigned_qty,
                    gradeAPay=calc.grade_a_pay,
                    reworkPayableNow=calc.rework_payable_now,
                    reworkHeldPotential=calc.rework_held_potential,
                    rejectionAllowanceCap=calc.rejection_allowance_cap,
                    stipendEligibleRejected=calc.stipend_eligible_rejected,
                    uncappedExcessRejected=calc.uncapped_excess_rejected,
                    stipendRatePerUnit=calc.stipend_rate_per_unit,
                    rejectedStipendPay=calc.rejected_stipend_pay,
                    totalPayableNow=eff_net_str,
                    rejectedMaterialLoss=calc.rejected_material_loss,
                )
            )
            sum_gross += Decimal(calc.grade_a_pay)
            sum_deductions += disp_ded
            sum_net += eff_net_dec
            sum_accepted_units += calc.grade_a_qty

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
            totalGrossPayout=format_inr(sum_gross),
            totalDeductions=format_inr(sum_deductions),
            totalNetPayout=format_inr(sum_net),
            totalUnits=sum_accepted_units,
            status="approved" if order.quorumApproved else "pending",
            members=member_items,
        )

    def _enrich_payout_summary_with_fees_and_settlements_locked(
        self,
        summary: OrderPayoutSummary,
        *,
        order: Order,
        group_id: str,
    ) -> OrderPayoutSummary:
        member_rows = self._conn.execute(
            "SELECT id, name, role, upi_id, does_production FROM members WHERE group_id = ?",
            (group_id,),
        ).fetchall()
        member_map: dict[str, dict[str, Any]] = {}
        leader_row: dict[str, Any] | None = None
        checker_row: dict[str, Any] | None = None
        for mr in member_rows:
            rec = {
                "id": str(mr["id"]),
                "name": str(mr["name"]),
                "role": str(mr["role"]),
                "upi_id": (str(mr["upi_id"]).strip() if mr["upi_id"] else None),
                "does_production": bool(mr["does_production"]) if "does_production" in mr.keys() else False,
            }
            member_map[rec["id"]] = rec
            if rec["role"] == "leader" and leader_row is None:
                leader_row = rec
            if rec["role"] in ("checker", "quality_checker") and checker_row is None:
                checker_row = rec

        if leader_row is None:
            leader_row = {
                "id": f"leader-{group_id[:8]}",
                "name": "SHG Leader",
                "role": "leader",
                "upi_id": None,
            }
        if checker_row is None:
            checker_row = {
                "id": f"checker-{group_id[:8]}",
                "name": "Quality Checker",
                "role": "checker",
                "upi_id": None,
            }

        settle_rows = self._conn.execute(
            "SELECT * FROM payout_settlements WHERE order_id = ? AND group_id = ?",
            (order.id, group_id),
        ).fetchall()
        settle_map: dict[tuple[str, str], sqlite3.Row] = {
            (str(sr["recipient_id"]), str(sr["recipient_role"])): sr
            for sr in settle_rows
        }

        mq_sum_row = self._conn.execute(
            """
            SELECT COALESCE(SUM(grade_a_qty + rework_qty + rejected_qty), 0) AS insp
            FROM member_quality_inspections
            WHERE order_id = ? AND group_id = ?
            """,
            (order.id, group_id),
        ).fetchone()
        inspected_units = int(mq_sum_row["insp"] or 0) if mq_sum_row else 0
        if inspected_units == 0:
            readiness = self.get_order_readiness(order.id, group_id=group_id)
            inspected_units = int(readiness.inspectedQuantity) if readiness else 0
        if inspected_units == 0 and order.qualityPassed:
            inspected_units = int(order.quantity or 0)

        dispute_cnt_row = self._conn.execute(
            """
            SELECT
                COUNT(*) AS cnt,
                COALESCE(SUM(CASE WHEN status = 'open' THEN 1 ELSE 0 END), 0) AS open_cnt
            FROM disputes
            WHERE order_id = ? AND group_id = ?
            """,
            (order.id, group_id),
        ).fetchone()
        dispute_cnt = int(dispute_cnt_row["cnt"] or 0) if dispute_cnt_row else 0
        open_dispute_cnt = int(dispute_cnt_row["open_cnt"] or 0) if dispute_cnt_row else 0

        def _apply_settlement(recipient_id: str, recipient_role: str, target: Any) -> None:
            srow = settle_map.get((recipient_id, recipient_role))
            if srow is None and recipient_role == "quality_checker":
                srow = settle_map.get((recipient_id, "checker"))
            prof_upi = (member_map.get(recipient_id, {}) or {}).get("upi_id")
            if srow is not None:
                eff_upi = (str(srow["upi_id"]).strip() if srow["upi_id"] else None) or prof_upi
                pmode_raw = str(srow["payment_mode"] or ("upi" if eff_upi else "cash"))
                pmode: str = "upi" if pmode_raw == "upi" else "cash"
                utr = str(srow["utr_reference"]).strip() if srow["utr_reference"] else None
                sstatus = str(srow["settlement_status"] or "pending")
                paid_at = str(srow["paid_at"]) if srow["paid_at"] else None
                conf_at = str(srow["confirmed_at"]) if srow["confirmed_at"] else None
            else:
                eff_upi = prof_upi
                pmode = "upi" if eff_upi else "cash"
                utr = None
                sstatus = "pending"
                paid_at = None
                conf_at = None

            target.paymentMode = pmode
            target.payment_mode = pmode
            target.upiId = eff_upi
            target.upi_id = eff_upi
            target.utrReference = utr
            target.utr_reference = utr
            target.settlementStatus = sstatus
            target.settlement_status = sstatus
            target.paidAt = paid_at
            target.paid_at = paid_at
            target.confirmedAt = conf_at
            target.confirmed_at = conf_at

            if srow is not None and hasattr(target, "settledAmount"):
                settled_dec = round_money(Decimal(str(srow["amount"] or "0.00")))
                raw_payable = (
                    getattr(target, "totalPayableNow", None)
                    or getattr(target, "netAmount", None)
                    or getattr(target, "amount", "0.00")
                    or "0.00"
                )
                payable_dec = round_money(Decimal(str(raw_payable)))
                delta_dec = round_money(payable_dec - settled_dec)
                target.settledAmount = format_inr(settled_dec)
                target.settlementDelta = f"{delta_dec:.2f}"
                target.reconciliationRequired = bool(
                    sstatus == "verified_paid" and abs(delta_dec) >= Decimal("0.01")
                )
            elif hasattr(target, "settledAmount"):
                target.settledAmount = None
                target.settlementDelta = None
                target.reconciliationRequired = False

        leader_id = str(leader_row["id"])
        leader_coord_dec = round_money(Decimal(order.leaderCoordinationFee or "300.00"))
        qc_fee_dec = round_money(Decimal(order.qcInspectionFee or "200.00"))
        leader_prod_dec = Decimal("0.00")

        for m in summary.members:
            mem_meta = member_map.get(m.memberId, {})
            is_leader_member = (m.memberId == leader_id) or (mem_meta.get("role") == "leader")
            if is_leader_member:
                leader_prod_dec += Decimal(m.totalPayableNow or m.netAmount or "0.00")
                m.recipientRole = "leader"
                m.recipient_role = "leader"
                m.coordinationFee = format_inr(leader_coord_dec)
                m.coordination_fee = m.coordinationFee
                m.productionPay = m.totalPayableNow
                m.production_pay = m.totalPayableNow
                _apply_settlement(m.memberId, "leader", m)
            else:
                m.recipientRole = "member"
                m.recipient_role = "member"
                m.coordinationFee = "0.00"
                m.coordination_fee = "0.00"
                m.productionPay = m.totalPayableNow
                m.production_pay = m.totalPayableNow
                _apply_settlement(m.memberId, "member", m)

        total_member_payout_now = sum(
            (Decimal(m.totalPayableNow or m.netAmount or "0.00") for m in summary.members),
            Decimal("0.00"),
        )
        # Note: leader_prod_dec is already included once inside total_member_payout_now if leader produced.
        total_order_payout_dec = round_money(
            total_member_payout_now + qc_fee_dec + leader_coord_dec
        )

        qc_id = str(checker_row["id"])
        qc_item = PayoutFeeItem(
            recipientId=qc_id,
            recipientName=str(checker_row["name"]),
            recipientRole="quality_checker",
            taskName="Quality Inspection Fee",
            amount=format_inr(qc_fee_dec),
            coordinationFee="0.00",
            productionPay="0.00",
            inspectedUnits=inspected_units,
            explanationText=(
                f"Quality inspection fee of INR {format_inr(qc_fee_dec)} "
                f"for {inspected_units} inspected {order.unit}."
            ),
            explanationFacts={
                "order_id": order.id,
                "order_code": order.code,
                "inspected_units": inspected_units,
                "unit_label": order.unit,
                "qc_inspection_fee": format_inr(qc_fee_dec),
            },
        )
        _apply_settlement(qc_id, "quality_checker", qc_item)

        leader_total_dec = round_money(leader_coord_dec + leader_prod_dec)
        leader_task = (
            "Order Coordination + Production"
            if leader_prod_dec > Decimal("0.00")
            else "Order Coordination Fee"
        )
        leader_expl = (
            f"Coordination Fee INR {format_inr(leader_coord_dec)} + Production Pay INR {format_inr(leader_prod_dec)} = INR {format_inr(leader_total_dec)}."
            if leader_prod_dec > Decimal("0.00")
            else f"Order Coordination Fee of INR {format_inr(leader_coord_dec)}."
        )
        leader_item = PayoutFeeItem(
            recipientId=leader_id,
            recipientName=str(leader_row["name"]),
            recipientRole="leader",
            taskName=leader_task,
            amount=format_inr(leader_total_dec),
            coordinationFee=format_inr(leader_coord_dec),
            productionPay=format_inr(leader_prod_dec),
            inspectedUnits=0,
            explanationText=leader_expl,
            explanationFacts={
                "order_id": order.id,
                "order_code": order.code,
                "coordination_fee": format_inr(leader_coord_dec),
                "production_pay": format_inr(leader_prod_dec),
                "total_leader_payout": format_inr(leader_total_dec),
            },
        )
        _apply_settlement(leader_id, "leader", leader_item)

        summary.orderCode = order.code
        summary.order_code = order.code
        summary.orderStatus = order.status
        summary.order_status = order.status
        summary.dueDate = order.dueDate
        summary.due_date = order.dueDate
        summary.leaderCoordinationFee = format_inr(leader_coord_dec)
        summary.leader_coordination_fee = summary.leaderCoordinationFee
        summary.qcInspectionFee = format_inr(qc_fee_dec)
        summary.qc_inspection_fee = summary.qcInspectionFee
        summary.totalOrderPayout = format_inr(total_order_payout_dec)
        summary.total_order_payout = summary.totalOrderPayout
        summary.inspectedUnits = inspected_units
        summary.inspected_units = inspected_units
        summary.qcFeeItem = qc_item
        summary.qc_fee_item = qc_item
        summary.leaderFeeItem = leader_item
        summary.leader_fee_item = leader_item
        summary.disputeCount = dispute_cnt
        summary.dispute_count = dispute_cnt
        summary.openDisputeCount = open_dispute_cnt
        summary.open_dispute_count = open_dispute_cnt
        return summary

    def _apply_payout_role_privacy_locked(
        self,
        summary: OrderPayoutSummary,
        *,
        order_id: str,
        group_id: str,
        caller_role: str,
        caller_user_id: str | None,
    ) -> OrderPayoutSummary:
        if caller_role == "leader":
            mq = self.get_order_member_quality(
                order_id, group_id=group_id, caller_role="leader"
            )
            summary.profit_protection = (
                mq.overall_summary.model_dump() if mq else None
            )
            return summary

        if caller_role == "member":
            own_members = [
                m for m in summary.members if m.memberId == caller_user_id
            ]
            tot_gross = sum((Decimal(m.grossAmount) for m in own_members), Decimal("0.00"))
            tot_ded = sum((Decimal(m.deductions) for m in own_members), Decimal("0.00"))
            tot_net = sum((Decimal(m.netAmount) for m in own_members), Decimal("0.00"))
            tot_acc = sum(m.acceptedQuantity for m in own_members)
            tot_rew = sum(m.reworkQuantity for m in own_members)
            tot_rej = sum(m.rejectedQuantity for m in own_members)
            tot_log = sum(m.loggedQuantity for m in own_members)
            summary.members = own_members
            summary.items = own_members
            summary.totalGrossPayout = format_inr(tot_gross)
            summary.totalDeductions = format_inr(tot_ded)
            summary.totalNetPayout = format_inr(tot_net)
            summary.totalUnits = tot_acc
            summary.total_gross_payout = summary.totalGrossPayout
            summary.total_deductions = summary.totalDeductions
            summary.total_net_payout = summary.totalNetPayout
            summary.total_accepted_units = tot_acc
            summary.total_rework_units = tot_rew
            summary.total_rejected_units = tot_rej
            summary.total_logged_units = tot_log
            summary.leaderCoordinationFee = None
            summary.leader_coordination_fee = None
            summary.qcInspectionFee = None
            summary.qc_inspection_fee = None
            summary.totalOrderPayout = None
            summary.total_order_payout = None
            summary.qcFeeItem = None
            summary.qc_fee_item = None
            summary.leaderFeeItem = None
            summary.leader_fee_item = None
            summary.inspectedUnits = None
            summary.inspected_units = None
            summary.profit_protection = None
            return summary

        # Checker role on payouts sees ONLY her own inspection fee for inspected orders
        has_inspected = ((summary.inspectedUnits or 0) > 0) or summary.qualityPassed
        qc_item = summary.qcFeeItem if has_inspected else None
        qc_amount = qc_item.amount if qc_item else "0.00"
        summary.members = []
        summary.items = []
        summary.totalGrossPayout = qc_amount
        summary.totalDeductions = "0.00"
        summary.totalNetPayout = qc_amount
        summary.totalUnits = 0
        summary.total_gross_payout = qc_amount
        summary.total_deductions = "0.00"
        summary.total_net_payout = qc_amount
        summary.total_accepted_units = 0
        summary.total_rework_units = 0
        summary.total_rejected_units = 0
        summary.total_logged_units = 0
        summary.leaderCoordinationFee = None
        summary.leader_coordination_fee = None
        summary.leaderFeeItem = None
        summary.leader_fee_item = None
        summary.totalOrderPayout = None
        summary.total_order_payout = None
        summary.qcFeeItem = qc_item
        summary.qc_fee_item = qc_item
        summary.qcInspectionFee = qc_amount
        summary.qc_inspection_fee = qc_amount
        summary.profit_protection = None
        return summary

    def get_payout_summary(
        self,
        order_id: str,
        *,
        group_id: str,
        language: str = "en",
        caller_role: str = "leader",
        caller_user_id: str | None = None,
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
                computed = self._compute_order_payout_members_from_logs(
                    order, group_id=group_id, language=language
                )
                enriched = self._enrich_payout_summary_with_fees_and_settlements_locked(
                    computed, order=order, group_id=group_id
                )
                return self._apply_payout_role_privacy_locked(
                    enriched,
                    order_id=order_id,
                    group_id=group_id,
                    caller_role=caller_role,
                    caller_user_id=caller_user_id,
                )

            norm_lang = (language or "en").split("-")[0].strip().lower()
            order_rate, order_mat_unit, _ = self._resolve_order_cost_metrics_locked(order)
            stage = "work_done"
            if order.quorumApproved and order.buyerPaid and order.qualityPassed:
                stage = "payout_approved"
            elif order.buyerPaid and order.qualityPassed:
                stage = "buyer_paid"
            elif order.qualityPassed:
                stage = "quality_passed"

            dispute_adj = self._get_dispute_adjustments_by_member_locked(order_id, group_id)
            members: list[PayoutMemberItem] = []
            for r in rows:
                acc = int(r["accepted_quantity"])
                rew = int(r["rework_quantity"])
                rej = int(r["rejected_quantity"])
                logged = int(r["logged_quantity"])
                assigned = max(logged, acc + rew + rej)
                eff_rate = str(order_rate) if Decimal(order_rate) > Decimal("0") else str(r["piece_rate"] or "0.00")
                calc = calculate_member_quality_payout(
                    assigned_qty=assigned,
                    grade_a_qty=acc,
                    rework_qty=rew,
                    rejected_qty=rej,
                    piece_rate=eff_rate,
                    material_cost_per_unit=order_mat_unit,
                )
                mid = str(r["member_id"])
                disp_bonus, disp_ded = dispute_adj.get(mid, (Decimal("0.00"), Decimal("0.00")))
                row_ded_dec = max(Decimal(str(r["deductions"] or "0.00")), disp_ded)
                eff_bonus_str = format_inr(Decimal(calc.rejected_stipend_pay) + disp_bonus)
                eff_ded_str = format_inr(row_ded_dec)
                eff_net_str = format_inr(
                    max(Decimal("0.00"), Decimal(calc.total_payable_now) + disp_bonus - row_ded_dec)
                )
                expl = self._format_payout_explanation(
                    member_name=str(r["member_name"]),
                    accepted_qty=calc.grade_a_qty,
                    rework_qty=calc.rework_qty,
                    rejected_qty=calc.rejected_qty,
                    unit_label=str(r["unit_label"] or order.unit),
                    piece_rate=calc.piece_rate,
                    bonus=eff_bonus_str,
                    deductions=eff_ded_str,
                    net_payout=eff_net_str,
                    stage=stage,
                    language=norm_lang,
                    grade_a_pay=calc.grade_a_pay,
                    rework_held=calc.rework_held_potential,
                    rejected_stipend_pay=calc.rejected_stipend_pay,
                    stipend_eligible_rejected=calc.stipend_eligible_rejected,
                    stipend_rate_per_unit=calc.stipend_rate_per_unit,
                    rejection_allowance_cap=calc.rejection_allowance_cap,
                )
                facts = {
                    **calc.to_dict(),
                    "dispute_bonus": format_inr(disp_bonus),
                    "dispute_deductions": eff_ded_str,
                    "total_payable_now": eff_net_str,
                    "member_name": str(r["member_name"]),
                    "task_name": str(r["task_name"]),
                    "stage": stage,
                }
                members.append(
                    PayoutMemberItem(
                        memberId=mid,
                        memberName=r["member_name"],
                        taskName=r["task_name"],
                        loggedQuantity=logged,
                        acceptedQuantity=calc.grade_a_qty,
                        reworkQuantity=calc.rework_qty,
                        rejectedQuantity=calc.rejected_qty,
                        unitLabel=r["unit_label"],
                        pieceRate=calc.piece_rate,
                        grossAmount=calc.grade_a_pay,
                        bonus=eff_bonus_str,
                        deductions=eff_ded_str,
                        netAmount=eff_net_str,
                        stage=stage,  # type: ignore[arg-type]
                        status=r["status"],
                        explanationText=expl,
                        explanationFacts=facts,
                        assignedQuantity=calc.assigned_qty,
                        gradeAPay=calc.grade_a_pay,
                        reworkPayableNow=calc.rework_payable_now,
                        reworkHeldPotential=calc.rework_held_potential,
                        rejectionAllowanceCap=calc.rejection_allowance_cap,
                        stipendEligibleRejected=calc.stipend_eligible_rejected,
                        uncappedExcessRejected=calc.uncapped_excess_rejected,
                        stipendRatePerUnit=calc.stipend_rate_per_unit,
                        rejectedStipendPay=calc.rejected_stipend_pay,
                        totalPayableNow=eff_net_str,
                        rejectedMaterialLoss=calc.rejected_material_loss,
                    )
                )

            total_gross = sum((Decimal(m.grossAmount) for m in members), Decimal("0.00"))
            total_ded = sum((Decimal(m.deductions) for m in members), Decimal("0.00"))
            total_net = sum((Decimal(m.netAmount) for m in members), Decimal("0.00"))
            total_units = sum(m.acceptedQuantity for m in members)
            all_approved = all(m.status in {"approved", "paid"} for m in members)

            summary = OrderPayoutSummary(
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
            enriched = self._enrich_payout_summary_with_fees_and_settlements_locked(
                summary, order=order, group_id=group_id
            )
            return self._apply_payout_role_privacy_locked(
                enriched,
                order_id=order_id,
                group_id=group_id,
                caller_role=caller_role,
                caller_user_id=caller_user_id,
            )

    def list_role_payout_summaries(
        self, *, ctx: RequestContext, language: str = "en"
    ) -> RolePayoutOverviewResponse:
        orders = self.list_orders(group_id=ctx.group_id)
        role_norm: Literal["leader", "member", "quality_checker"] = (
            "quality_checker"
            if ctx.role in ("checker", "quality_checker")
            else ("leader" if ctx.role == "leader" else "member")
        )
        summaries: list[OrderPayoutSummary] = []
        paid_out = Decimal("0.00")
        pending_rel = Decimal("0.00")
        upi_paid = Decimal("0.00")
        cash_paid = Decimal("0.00")

        for order in orders:
            s = self.get_payout_summary(
                order.id,
                group_id=ctx.group_id,
                language=language,
                caller_role=role_norm,
                caller_user_id=ctx.user_id,
            )
            if not s:
                continue
            if role_norm == "member":
                if not s.members:
                    continue
                for m in s.members:
                    amt = Decimal(m.totalPayableNow or m.netAmount or "0.00")
                    if m.settlementStatus == "verified_paid":
                        paid_out += amt
                        if m.paymentMode == "upi":
                            upi_paid += amt
                        else:
                            cash_paid += amt
                    else:
                        pending_rel += amt
                summaries.append(s)
            elif role_norm == "quality_checker":
                if not s.qcFeeItem or ((s.inspectedUnits or 0) <= 0 and not s.qualityPassed):
                    continue
                amt = Decimal(s.qcFeeItem.amount or "0.00")
                if s.qcFeeItem.settlementStatus == "verified_paid":
                    paid_out += amt
                    if s.qcFeeItem.paymentMode == "upi":
                        upi_paid += amt
                    else:
                        cash_paid += amt
                else:
                    pending_rel += amt
                summaries.append(s)
            else:
                # Leader sees pure members + Q.C. + Leader (no double counting)
                pure_members = [m for m in s.members if m.recipientRole != "leader"]
                for m in pure_members:
                    amt = Decimal(m.totalPayableNow or m.netAmount or "0.00")
                    if m.settlementStatus == "verified_paid":
                        paid_out += amt
                        if m.paymentMode == "upi":
                            upi_paid += amt
                        else:
                            cash_paid += amt
                    else:
                        pending_rel += amt
                if s.qcFeeItem:
                    amt = Decimal(s.qcFeeItem.amount or "0.00")
                    if s.qcFeeItem.settlementStatus == "verified_paid":
                        paid_out += amt
                        if s.qcFeeItem.paymentMode == "upi":
                            upi_paid += amt
                        else:
                            cash_paid += amt
                    else:
                        pending_rel += amt
                if s.leaderFeeItem:
                    amt = Decimal(s.leaderFeeItem.amount or "0.00")
                    if s.leaderFeeItem.settlementStatus == "verified_paid":
                        paid_out += amt
                        if s.leaderFeeItem.paymentMode == "upi":
                            upi_paid += amt
                        else:
                            cash_paid += amt
                    else:
                        pending_rel += amt
                summaries.append(s)

        return RolePayoutOverviewResponse(
            role=role_norm,
            totalPaidOut=format_inr(round_money(paid_out)),
            pendingRelease=format_inr(round_money(pending_rel)),
            upiPaidTotal=format_inr(round_money(upi_paid)),
            cashPaidTotal=format_inr(round_money(cash_paid)),
            orders=summaries,
        )

    def settle_payout_recipient(
        self,
        order_id: str,
        payload: PayoutSettleInput,
        *,
        ctx: RequestContext,
        language: str = "en",
    ) -> PayoutSettlementActionResponse | None:
        if ctx.role != "leader":
            raise RolePermissionError(
                "Only an SHG leader can record payout settlements."
            )

        with self._lock:
            order = self.get_order(order_id, group_id=ctx.group_id)
            if not order:
                return None

            if not order.qualityPassed:
                raise PayoutGateError(
                    "Cannot settle payout before quality inspection passes."
                )
            if not order.buyerPaid:
                raise PayoutGateError(
                    "Cannot settle payout before buyer payment is received."
                )

            unapproved_proposal = self._conn.execute(
                """
                SELECT status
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
                SELECT status
                FROM approval_requests
                WHERE group_id = ? AND order_id = ? AND request_type = 'payout_release'
                ORDER BY created_at DESC LIMIT 1
                """,
                (ctx.group_id, order_id),
            ).fetchone()
            if unapproved_req and unapproved_req["status"] != "approved":
                raise PayoutGateError(
                    "Group SMS/app quorum approval is required before payout settlement; silence is never consent."
                )
            if not order.quorumApproved:
                raise PayoutGateError(
                    "Cannot settle payout before final payout release approval is completed."
                )

            open_disputes_row = self._conn.execute(
                "SELECT COUNT(*) AS cnt FROM disputes WHERE group_id = ? AND order_id = ? AND status = 'open'",
                (ctx.group_id, order_id),
            ).fetchone()
            open_disputes = int(open_disputes_row["cnt"] or 0) if open_disputes_row else 0
            if open_disputes > 0:
                raise PayoutGateError(
                    f"Cannot settle payout while {open_disputes} open dispute(s) remain unresolved."
                )

        # Compute full leader summary first to validate recipient & amount
        leader_summary = self.get_payout_summary(
            order_id,
            group_id=ctx.group_id,
            language=language,
            caller_role="leader",
            caller_user_id=ctx.user_id,
        )
        if not leader_summary:
            return None

        rid = payload.resolved_recipient_id
        rrole = payload.resolved_recipient_role
        pmode = payload.resolved_payment_mode
        utr = payload.resolved_utr_reference
        req_upi = payload.resolved_upi_id

        target_amount: str | None = None
        default_upi: str | None = None
        if rrole == "leader" and leader_summary.leaderFeeItem and leader_summary.leaderFeeItem.recipientId == rid:
            target_amount = leader_summary.leaderFeeItem.amount
            default_upi = leader_summary.leaderFeeItem.upiId
        elif rrole == "quality_checker" and leader_summary.qcFeeItem and leader_summary.qcFeeItem.recipientId == rid:
            target_amount = leader_summary.qcFeeItem.amount
            default_upi = leader_summary.qcFeeItem.upiId
        else:
            for m in leader_summary.members:
                if m.memberId == rid:
                    target_amount = m.totalPayableNow or m.netAmount
                    default_upi = m.upiId
                    if m.recipientRole == "leader":
                        rrole = "leader"
                        if leader_summary.leaderFeeItem:
                            target_amount = leader_summary.leaderFeeItem.amount
                    break

        if target_amount is None:
            raise DomainValidationError("Recipient not found for this order payout.")

        eff_upi = req_upi or default_upi
        now = _utc_now()
        if pmode == "upi":
            if not utr or len(utr.strip()) < 6:
                raise DomainValidationError(
                    "Enter a valid UPI UTR / transaction reference (at least 6 characters)."
                )
            next_status: Literal["pending", "awaiting_cash_confirm", "verified_paid"] = "verified_paid"
            paid_at = now
            confirmed_at: str | None = now
        else:
            utr = None
            is_self_leader = rrole == "leader" or rid == ctx.user_id
            next_status = "verified_paid" if is_self_leader else "awaiting_cash_confirm"
            paid_at = now
            confirmed_at = now if is_self_leader else None

        with self._lock:
            self._conn.execute(
                """
                INSERT INTO payout_settlements (
                    id, group_id, order_id, recipient_id, recipient_role,
                    amount, payment_mode, upi_id, utr_reference, settlement_status,
                    paid_at, confirmed_at, settled_by, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT (group_id, order_id, recipient_id, recipient_role)
                DO UPDATE SET
                    amount = excluded.amount,
                    payment_mode = excluded.payment_mode,
                    upi_id = excluded.upi_id,
                    utr_reference = excluded.utr_reference,
                    settlement_status = excluded.settlement_status,
                    paid_at = excluded.paid_at,
                    confirmed_at = excluded.confirmed_at,
                    settled_by = excluded.settled_by,
                    updated_at = excluded.updated_at
                """,
                (
                    str(uuid.uuid4()),
                    ctx.group_id,
                    order_id,
                    rid,
                    rrole,
                    target_amount,
                    pmode,
                    eff_upi,
                    utr,
                    next_status,
                    paid_at,
                    confirmed_at,
                    ctx.user_id,
                    now,
                ),
            )
            self._write_audit_event(
                group_id=ctx.group_id,
                entity_type="payout",
                entity_id=order_id,
                action="payout_settled",
                actor_id=ctx.user_id,
                actor_role=ctx.role,
                details={
                    "recipientId": rid,
                    "recipientRole": rrole,
                    "paymentMode": pmode,
                    "settlementStatus": next_status,
                    "utrReference": utr,
                    "amount": target_amount,
                },
                timestamp=now,
            )
            self._conn.commit()

        updated_summary = self.get_payout_summary(
            order_id,
            group_id=ctx.group_id,
            language=language,
            caller_role=ctx.role,
            caller_user_id=ctx.user_id,
        )
        assert updated_summary is not None
        return PayoutSettlementActionResponse(
            orderId=order_id,
            recipientId=rid,
            recipientRole=rrole,
            paymentMode=pmode,
            upiId=eff_upi,
            utrReference=utr,
            settlementStatus=next_status,
            paidAt=paid_at,
            confirmedAt=confirmed_at,
            summary=updated_summary,
        )

    def confirm_cash_receipt(
        self,
        order_id: str,
        payload: PayoutConfirmCashInput,
        *,
        ctx: RequestContext,
        language: str = "en",
    ) -> PayoutSettlementActionResponse | None:
        with self._lock:
            order = self.get_order(order_id, group_id=ctx.group_id)
            if not order:
                return None

        leader_summary = self.get_payout_summary(
            order_id,
            group_id=ctx.group_id,
            language=language,
            caller_role="leader",
            caller_user_id=ctx.user_id,
        )
        if not leader_summary:
            return None

        caller_norm = (
            "quality_checker"
            if ctx.role in ("checker", "quality_checker")
            else ("leader" if ctx.role == "leader" else "member")
        )
        req_id = payload.resolved_recipient_id
        if req_id and req_id != ctx.user_id:
            raise RolePermissionError(
                "You can only confirm cash receipt for your own payout."
            )

        if caller_norm == "quality_checker":
            target_role: Literal["member", "quality_checker", "leader"] = "quality_checker"
            target_id = (
                leader_summary.qcFeeItem.recipientId
                if leader_summary.qcFeeItem and leader_summary.qcFeeItem.recipientId == ctx.user_id
                else ctx.user_id
            )
        elif caller_norm == "member":
            target_role = "member"
            target_id = ctx.user_id
        else:
            req_role = payload.resolved_recipient_role
            if req_role in {"member", "quality_checker"}:
                raise RolePermissionError(
                    "Only the payout recipient may confirm cash receipt."
                )
            target_role = "leader"
            target_id = ctx.user_id

        now = _utc_now()
        with self._lock:
            existing = self._conn.execute(
                """
                SELECT * FROM payout_settlements
                WHERE group_id = ? AND order_id = ? AND recipient_id = ? AND recipient_role = ?
                """,
                (ctx.group_id, order_id, target_id, target_role),
            ).fetchone()
            if not existing and target_role == "quality_checker":
                existing = self._conn.execute(
                    """
                    SELECT * FROM payout_settlements
                    WHERE group_id = ? AND order_id = ? AND recipient_role = 'quality_checker'
                    LIMIT 1
                    """,
                    (ctx.group_id, order_id),
                ).fetchone()
                if existing:
                    target_id = str(existing["recipient_id"])

            if not existing:
                raise DomainValidationError(
                    "Leader has not recorded a cash payment for this item yet."
                )
            if str(existing["payment_mode"]) != "cash":
                raise DomainValidationError("This payout is recorded as UPI, not Cash.")

            paid_at = str(existing["paid_at"] or now)
            self._conn.execute(
                """
                UPDATE payout_settlements
                SET settlement_status = 'verified_paid',
                    confirmed_at = COALESCE(confirmed_at, ?),
                    updated_at = ?
                WHERE id = ?
                """,
                (now, now, existing["id"]),
            )
            self._write_audit_event(
                group_id=ctx.group_id,
                entity_type="payout",
                entity_id=order_id,
                action="cash_receipt_confirmed",
                actor_id=ctx.user_id,
                actor_role=ctx.role,
                details={
                    "recipientId": target_id,
                    "recipientRole": target_role,
                    "amount": str(existing["amount"]),
                },
                timestamp=now,
            )
            self._conn.commit()
            confirmed_at = str(existing["confirmed_at"] or now)

        updated_summary = self.get_payout_summary(
            order_id,
            group_id=ctx.group_id,
            language=language,
            caller_role=caller_norm,
            caller_user_id=ctx.user_id,
        )
        assert updated_summary is not None
        return PayoutSettlementActionResponse(
            orderId=order_id,
            recipientId=target_id,
            recipientRole=target_role,
            paymentMode="cash",
            upiId=str(existing["upi_id"]) if existing["upi_id"] else None,
            utrReference=None,
            settlementStatus="verified_paid",
            paidAt=paid_at,
            confirmedAt=confirmed_at,
            summary=updated_summary,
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

            open_disputes_row = self._conn.execute(
                "SELECT COUNT(*) AS cnt FROM disputes WHERE group_id = ? AND order_id = ? AND status = 'open'",
                (ctx.group_id, order_id),
            ).fetchone()
            open_disputes = int(open_disputes_row["cnt"] or 0) if open_disputes_row else 0
            if open_disputes > 0:
                raise PayoutGateError(
                    f"Cannot approve payout release while {open_disputes} open dispute(s) remain unresolved."
                )

            now = _utc_now()
            existing_items_row = self._conn.execute(
                "SELECT COUNT(*) AS cnt FROM payout_items WHERE order_id = ? AND group_id = ?",
                (order_id, ctx.group_id),
            ).fetchone()
            existing_items = int(existing_items_row["cnt"] or 0) if existing_items_row else 0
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

        if ctx.role not in {"leader", "member"}:
            raise RolePermissionError(
                "Quality checkers cannot log production work."
            )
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
            else:
                candidate_rows = self._conn.execute(
                    """
                    SELECT * FROM assignments
                    WHERE order_id = ? AND group_id = ? AND member_id = ?
                    ORDER BY created_at ASC
                    """,
                    (payload.orderId, ctx.group_id, member_id),
                ).fetchall()
                for cand in candidate_rows:
                    cand_logged_row = self._conn.execute(
                        "SELECT COALESCE(SUM(units_completed), 0) AS total FROM work_logs WHERE assignment_id = ? AND group_id = ?",
                        (cand["id"], ctx.group_id),
                    ).fetchone()
                    cand_logged = int(cand_logged_row["total"] or 0) if cand_logged_row else 0
                    if cand_logged + units <= int(cand["assigned_quantity"]):
                        resolved_assignment_id = str(cand["id"])
                        resolved_task_id = str(cand["task_id"]) if cand["task_id"] else None
                        break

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
            # Proportionally auto-deduct material stock lots tied to this order, capped at purchased_qty.
            self._deduct_order_material_stock_locked(
                order_id=payload.orderId,
                group_id=ctx.group_id,
                units_delta=units,
                total_order_qty=order.quantity,
                now=now,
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

    @staticmethod
    def _parse_skill_profiles(
        skills_profile_raw: str | None, fallback_skills: list[str]
    ) -> list[SkillProficiencyItem]:
        level_scores = {"beginner": 60, "experienced": 85, "expert": 100}
        try:
            raw_list = json.loads(skills_profile_raw or "[]")
        except Exception:
            raw_list = []
        items: list[SkillProficiencyItem] = []
        if isinstance(raw_list, list):
            for entry in raw_list:
                if isinstance(entry, dict) and entry.get("name"):
                    lvl = str(entry.get("level") or "experienced").strip().lower()
                    if lvl not in level_scores:
                        lvl = "experienced"
                    items.append(
                        SkillProficiencyItem(
                            name=str(entry["name"]).strip().lower(),
                            level=lvl,  # type: ignore[arg-type]
                            score=level_scores[lvl],
                        )
                    )
        if not items and fallback_skills:
            for sk in fallback_skills:
                clean = str(sk).strip().lower()
                if clean and clean not in {"coordination", "costing", "quality_inspection"}:
                    items.append(
                        SkillProficiencyItem(name=clean, level="experienced", score=85)
                    )
        return items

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
            skills_list = json.loads(r["skills_json"] or "[]")
            skill_profiles = self._parse_skill_profiles(
                r["skills_profile_json"] if "skills_profile_json" in r.keys() else "[]",
                skills_list,
            )
            avail_orders = (
                bool(r["available_for_orders"])
                if "available_for_orders" in r.keys()
                else bool(r["is_available"])
            )
            members.append(
                {
                    "id": r["id"],
                    "group_id": r["group_id"],
                    "name": r["name"],
                    "role": r["role"],
                    "mobile_e164": r["mobile_e164"] if "mobile_e164" in r.keys() else None,
                    "skills": skills_list,
                    "skill_profiles": [sp.model_dump() for sp in skill_profiles],
                    "available_capacity": int(r["available_capacity"]),
                    "current_assigned_load": int(r["current_assigned_load"]),
                    "daily_hours": float(r["daily_hours"]) if "daily_hours" in r.keys() else 4.5,
                    "is_available": avail_orders and bool(r["is_available"]),
                    "available_for_orders": avail_orders,
                    "is_active": bool(r["is_active"]) if "is_active" in r.keys() else True,
                    "does_production": (
                        bool(r["does_production"])
                        if "does_production" in r.keys()
                        else (str(r["role"]) != "leader")
                    ),
                    "profile_completed": (
                        bool(r["profile_completed"])
                        if "profile_completed" in r.keys()
                        else False
                    ),
                    "upi_id": r["upi_id"] if "upi_id" in r.keys() else None,
                    "inspection_specialties": (
                        json.loads(r["inspection_specialties_json"] or "[]")
                        if "inspection_specialties_json" in r.keys()
                        else []
                    ),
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

            if proposal_type in ("rescue_plan", "capacity_rebalance", "dispatch_readiness"):
                existing_pending = self._conn.execute(
                    """
                    SELECT * FROM proposals
                    WHERE group_id = ?
                      AND order_id = ?
                      AND proposal_type = ?
                      AND status = 'pending'
                      AND expires_at > ?
                    ORDER BY created_at DESC
                    LIMIT 1
                    """,
                    (group_id, order_id, proposal_type, now),
                ).fetchone()
                if existing_pending:
                    self._conn.execute(
                        "UPDATE proposals SET summary = ?, updated_at = ? WHERE id = ? AND group_id = ?",
                        (summary, now, existing_pending["id"], group_id),
                    )
                    self._conn.commit()
                    refreshed = self._conn.execute(
                        "SELECT * FROM proposals WHERE id = ?",
                        (existing_pending["id"],),
                    ).fetchone()
                    return self._row_to_proposal(refreshed)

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

    def _row_to_member_schema(self, r: sqlite3.Row) -> MemberSchema:
        cap = int(r["available_capacity"])
        load = int(r["current_assigned_load"])
        skills_list = json.loads(r["skills_json"] or "[]")
        skill_profiles = self._parse_skill_profiles(
            r["skills_profile_json"] if "skills_profile_json" in r.keys() else "[]",
            skills_list,
        )
        avail_orders = (
            bool(r["available_for_orders"])
            if "available_for_orders" in r.keys()
            else bool(r["is_available"])
        )
        is_avail = avail_orders and bool(r["is_available"])
        is_act = bool(r["is_active"]) if "is_active" in r.keys() else True
        mobile_val = r["mobile_e164"] if "mobile_e164" in r.keys() else None
        return MemberSchema(
            id=r["id"],
            groupId=r["group_id"],
            name=r["name"],
            role=r["role"],
            mobileNumber=mask_mobile_number(mobile_val) if mobile_val else None,
            skills=skills_list,
            skillProfiles=skill_profiles,
            availableCapacity=cap,
            currentAssignedLoad=load,
            remainingCapacity=max(0, cap - load) if (is_avail and is_act) else 0,
            dailyHours=float(r["daily_hours"]) if "daily_hours" in r.keys() else 4.5,
            isAvailable=is_avail,
            availableForOrders=avail_orders,
            isActive=is_act,
            doesProduction=(
                bool(r["does_production"])
                if "does_production" in r.keys()
                else (str(r["role"]) != "leader")
            ),
            profileCompleted=(
                bool(r["profile_completed"])
                if "profile_completed" in r.keys()
                else False
            ),
            upiId=r["upi_id"] if "upi_id" in r.keys() else None,
            inspectionSpecialties=(
                json.loads(r["inspection_specialties_json"] or "[]")
                if "inspection_specialties_json" in r.keys()
                else []
            ),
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
            self._ensure_group_invites_locked(gid)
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
        if not get_settings().mock_mode:
            if (
                not payload.otpChallengeId
                or not payload.otpChallengeId.strip()
                or not payload.otp
                or not payload.otp.strip()
            ):
                raise OtpRequiredError(
                    "SMS OTP verification is required before registering an SHG group in live mode."
                )
            self.verify_otp_challenge(
                challenge_id=payload.otpChallengeId.strip(),
                mobile_number=payload.leaderMobile,
                otp_code=payload.otp.strip(),
            )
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
                    id, group_id, name, role, phone, mobile_e164, skills_json, available_capacity,
                    current_assigned_load, is_available, is_active, language, consent_recorded,
                    consent_recorded_at, created_at
                ) VALUES (?, ?, ?, 'leader', ?, ?, ?, 40, 0, 1, 1, ?, 1, ?, ?)
                """,
                (
                    leader_mid,
                    gid,
                    leader_name,
                    mobile_e164,
                    mobile_e164,
                    json.dumps(["coordination", "costing"]),
                    payload.primaryLanguage,
                    now,
                    now,
                ),
            )
            self._ensure_group_invites_locked(gid)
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

    def _generate_random_invite_suffix_locked(
        self,
        cur: sqlite3.Cursor,
        *,
        exclude_codes: set[str] | None = None,
    ) -> str:
        alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
        excluded = exclude_codes or set()
        for _ in range(64):
            candidate = "".join(secrets.choice(alphabet) for _ in range(8))
            qc_code = f"UNNATI-QC-{candidate}"
            mem_code = f"UNNATI-MEM-{candidate}"
            if qc_code in excluded or mem_code in excluded:
                continue
            taken = cur.execute(
                "SELECT 1 FROM group_invite_codes WHERE code IN (?, ?)",
                (qc_code, mem_code),
            ).fetchone()
            if not taken:
                return candidate
        return uuid.uuid4().hex[:10].upper()

    def _invite_suffix_for_group_locked(self, group_id: str, cur: sqlite3.Cursor) -> str:
        if group_id == GROUP_1_ID:
            return "482"
        if group_id == GROUP_2_ID:
            return "202"
        return self._generate_random_invite_suffix_locked(cur)

    def _ensure_group_invites_locked(
        self,
        group_id: str,
        *,
        cur: sqlite3.Cursor | None = None,
    ) -> list[InviteCodeItem]:
        own_cursor = cur is None
        cursor = cur or self._conn.cursor()
        existing_rows = cursor.execute(
            "SELECT code, group_id, role, created_at FROM group_invite_codes WHERE group_id = ?",
            (group_id,),
        ).fetchall()
        by_role: dict[str, InviteCodeItem] = {
            str(r["role"]): InviteCodeItem(
                code=str(r["code"]),
                groupId=str(r["group_id"]),
                role=str(r["role"]),  # type: ignore[arg-type]
                createdAt=str(r["created_at"]),
            )
            for r in existing_rows
        }
        if "quality_checker" not in by_role or "member" not in by_role:
            suffix = self._invite_suffix_for_group_locked(group_id, cursor)
            now = _utc_now()
            defaults = (
                ("quality_checker", f"UNNATI-QC-{suffix}"),
                ("member", f"UNNATI-MEM-{suffix}"),
            )
            for role_key, code_val in defaults:
                if role_key not in by_role:
                    cursor.execute(
                        """
                        INSERT INTO group_invite_codes (code, group_id, role, created_at)
                        VALUES (?, ?, ?, ?)
                        """,
                        (code_val, group_id, role_key, now),
                    )
                    by_role[role_key] = InviteCodeItem(
                        code=code_val,
                        groupId=group_id,
                        role=role_key,  # type: ignore[arg-type]
                        createdAt=now,
                    )
            if own_cursor:
                self._conn.commit()
        ordered: list[InviteCodeItem] = []
        for role_key in ("quality_checker", "member"):
            if role_key in by_role:
                ordered.append(by_role[role_key])
        return ordered

    def _verify_live_onboarding_otp(
        self,
        *,
        phone: str,
        otp_challenge_id: str | None,
        otp_code: str | None,
    ) -> None:
        if get_settings().mock_mode:
            return
        if (
            not otp_challenge_id
            or not otp_challenge_id.strip()
            or not otp_code
            or not otp_code.strip()
        ):
            raise OtpRequiredError(
                "SMS OTP verification is required before registering or joining a group in live mode."
            )
        self.verify_otp_challenge(
            challenge_id=otp_challenge_id.strip(),
            mobile_number=phone,
            otp_code=otp_code.strip(),
        )

    def create_group_with_invites(
        self, payload: CreateShgGroupRequest
    ) -> GroupCreateWithInvitesResponse:
        clean_group = (payload.group_name or "").strip()
        clean_leader = (payload.leader_name or "").strip()
        if not clean_group:
            raise DomainValidationError("SHG group name is required.")
        if not clean_leader:
            raise DomainValidationError("Leader name is required.")
        if payload.preferred_language not in {"en", "mr", "hi", "kn"}:
            raise DomainValidationError("Preferred language must be en, mr, hi, or kn.")
        phone_e164, phone_10 = normalize_indian_mobile(payload.phone)
        self._verify_live_onboarding_otp(
            phone=payload.phone,
            otp_challenge_id=payload.otpChallengeId,
            otp_code=payload.otp,
        )

        with self._lock:
            existing_mobile = self._conn.execute(
                """
                SELECT id FROM members
                WHERE (mobile_e164 = ? OR phone = ?) AND COALESCE(is_active, 1) = 1
                LIMIT 1
                """,
                (phone_e164, phone_e164),
            ).fetchone()
            if existing_mobile:
                raise DomainValidationError(
                    "This mobile number is already registered with an active SHG account. Sign in via SMS OTP instead."
                )

            gid = str(uuid.uuid4())
            leader_id = str(uuid.uuid4())
            now = _utc_now()
            weights = {
                "skill_weight": 0.4,
                "capacity_weight": 0.35,
                "balance_weight": 0.25,
            }
            self._conn.execute(
                """
                INSERT INTO groups (
                    id, name, primary_language, fairness_weights_json,
                    village_area, group_upi_id, created_at
                ) VALUES (?, ?, ?, ?, '', NULL, ?)
                """,
                (gid, clean_group, payload.preferred_language, json.dumps(weights), now),
            )
            self._conn.execute(
                """
                INSERT INTO members (
                    id, group_id, name, role, skills_json, skills_profile_json,
                    available_capacity, current_assigned_load, daily_hours,
                    is_available, available_for_orders, does_production,
                    inspection_specialties_json, profile_completed,
                    language, phone, mobile_e164, consent_recorded, consent_recorded_at, created_at
                ) VALUES (?, ?, ?, 'leader', ?, '[]', 45, 0, 4.5, 1, 1, 0, '[]', 0, ?, ?, ?, 1, ?, ?)
                """,
                (
                    leader_id,
                    gid,
                    clean_leader,
                    json.dumps(["coordination"]),
                    payload.preferred_language,
                    phone_e164,
                    phone_e164,
                    now,
                    now,
                ),
            )
            codes = self._ensure_group_invites_locked(gid)
            invites_map = {item.role: item.code for item in codes}
            self._write_audit_event(
                group_id=gid,
                entity_type="group",
                entity_id=gid,
                action="shg_group_created",
                actor_id=leader_id,
                actor_role="leader",
                details={
                    "groupName": clean_group,
                    "leaderName": clean_leader,
                    "preferredLanguage": payload.preferred_language,
                    "invites": invites_map,
                },
                timestamp=now,
            )
            self._conn.commit()

        token = create_session_token(
            user_id=leader_id,
            group_id=gid,
            role="leader",
            display_name=clean_leader,
        )
        return GroupCreateWithInvitesResponse(
            group_id=gid,
            group_name=clean_group,
            leader_id=leader_id,
            leader_name=clean_leader,
            role="leader",
            preferred_language=payload.preferred_language,
            phone=phone_10,
            profile_completed=False,
            invites=invites_map,
            inviteCodes=invites_map,
            codes=codes,
            accessToken=token,
            createdAt=now,
        )

    def rotate_group_invites(
        self, *, group_id: str, ctx: RequestContext
    ) -> GroupInvitesResponse:
        if ctx.group_id != group_id:
            raise CrossGroupAccessError("Cannot rotate invite codes for another SHG group.")
        if ctx.role != "leader":
            raise RolePermissionError("Only an SHG leader can generate new invite codes.")

        with self._lock:
            grp_row = self._conn.execute(
                "SELECT id, name FROM groups WHERE id = ?",
                (group_id,),
            ).fetchone()
            if not grp_row:
                raise DomainValidationError("SHG group not found.")

            cur = self._conn.cursor()
            prev_rows = cur.execute(
                "SELECT code FROM group_invite_codes WHERE group_id = ?",
                (group_id,),
            ).fetchall()
            previous_codes = {str(r["code"]) for r in prev_rows}

            chosen_suffix = self._generate_random_invite_suffix_locked(
                cur, exclude_codes=previous_codes
            )

            now = _utc_now()
            new_qc_code = f"UNNATI-QC-{chosen_suffix}"
            new_mem_code = f"UNNATI-MEM-{chosen_suffix}"

            cur.execute("DELETE FROM group_invite_codes WHERE group_id = ?", (group_id,))
            cur.execute(
                """
                INSERT INTO group_invite_codes (code, group_id, role, created_at)
                VALUES (?, ?, 'quality_checker', ?)
                """,
                (new_qc_code, group_id, now),
            )
            cur.execute(
                """
                INSERT INTO group_invite_codes (code, group_id, role, created_at)
                VALUES (?, ?, 'member', ?)
                """,
                (new_mem_code, group_id, now),
            )
            self._write_audit_event(
                group_id=group_id,
                entity_type="group",
                entity_id=group_id,
                action="group_invites_rotated",
                actor_id=ctx.user_id,
                actor_role=ctx.role,
                details={
                    "previousCodes": sorted(previous_codes),
                    "newCodes": [new_qc_code, new_mem_code],
                },
                timestamp=now,
            )
            self._conn.commit()
        return self.get_group_invites(group_id=group_id, ctx=ctx)

    def get_group_invites(
        self, *, group_id: str, ctx: RequestContext
    ) -> GroupInvitesResponse:
        if ctx.group_id != group_id:
            raise CrossGroupAccessError("Cannot view invite codes for another SHG group.")
        if ctx.role != "leader":
            raise RolePermissionError("Only an SHG leader can view group invite codes.")
        with self._lock:
            grp_row = self._conn.execute(
                "SELECT id, name FROM groups WHERE id = ?",
                (group_id,),
            ).fetchone()
            if not grp_row:
                raise DomainValidationError("SHG group not found.")
            codes = self._ensure_group_invites_locked(group_id)
            members = self.list_member_schemas(group_id=group_id)
            kp_rows = self._conn.execute(
                "SELECT * FROM keypad_members WHERE group_id = ? ORDER BY created_at DESC, id ASC",
                (group_id,),
            ).fetchall()
        keypad_members = [
            KeypadMemberSchema(
                id=str(r["id"]),
                groupId=str(r["group_id"]),
                memberName=str(r["member_name"]),
                phone=str(r["phone_10"]),
                phoneE164=str(r["phone_e164"]),
                preferredLanguage=str(r["preferred_language"]),  # type: ignore[arg-type]
                createdAt=str(r["created_at"]),
            )
            for r in kp_rows
        ]
        return GroupInvitesResponse(
            groupId=str(grp_row["id"]),
            groupName=str(grp_row["name"]),
            inviteCodes={item.role: item.code for item in codes},
            codes=codes,
            members=members,
            keypadMembers=keypad_members,
        )

    def join_by_invite(
        self,
        *,
        invite_code: str,
        member_name: str,
        phone: str,
        preferred_language: str = "mr",
        expected_role: str | None = None,
        otp_challenge_id: str | None = None,
        otp_code: str | None = None,
    ) -> JoinInviteResponse:
        normalized_code = (invite_code or "").strip().upper()
        clean_name = (member_name or "").strip()
        if not normalized_code:
            raise DomainValidationError("Invite code is required.")
        if not clean_name:
            raise DomainValidationError("Member name is required.")
        if preferred_language not in {"en", "mr", "hi", "kn"}:
            raise DomainValidationError("Preferred language must be en, mr, hi, or kn.")
        phone_e164, phone_10 = normalize_indian_mobile(phone)
        self._verify_live_onboarding_otp(
            phone=phone,
            otp_challenge_id=otp_challenge_id,
            otp_code=otp_code,
        )

        with self._lock:
            code_row = self._conn.execute(
                """
                SELECT c.code, c.group_id, c.role, g.name AS group_name
                FROM group_invite_codes c
                JOIN groups g ON g.id = c.group_id
                WHERE UPPER(c.code) = ?
                """,
                (normalized_code,),
            ).fetchone()
            if not code_row:
                raise DomainValidationError(
                    "Invalid invite code. Please check the code shared by your SHG Leader."
                )

            group_id = str(code_row["group_id"])
            group_name = str(code_row["group_name"])
            invite_role = str(code_row["role"])
            canonical_role = normalize_role(invite_role)
            if expected_role is not None:
                expected_canonical = normalize_role(expected_role)
                if expected_canonical != canonical_role:
                    if canonical_role == "checker":
                        raise DomainValidationError(
                            "This invite code is for a Quality Checker. Please switch your role to Quality Checker or enter a Member invite code."
                        )
                    raise DomainValidationError(
                        "This invite code is for an SHG Member. Please switch your role to Member or enter a Quality Checker invite code."
                    )
            now = _utc_now()

            existing = self._conn.execute(
                """
                SELECT id, is_active, profile_completed FROM members
                WHERE group_id = ? AND (mobile_e164 = ? OR phone = ?)
                LIMIT 1
                """,
                (group_id, phone_e164, phone_e164),
            ).fetchone()

            if existing:
                is_active_flag = int(
                    existing["is_active"] if existing["is_active"] is not None else 1
                )
                if is_active_flag == 0:
                    raise RolePermissionError(
                        "This account has been deactivated by your SHG leader and cannot be reactivated via an invite link."
                    )
                raise DomainConflictError(
                    "An account with this mobile number already exists in this SHG group. Please sign in via SMS OTP instead."
                )

            member_id = str(uuid.uuid4())
            profile_completed = False
            self._conn.execute(
                """
                INSERT INTO members (
                    id, group_id, name, role, skills_json, skills_profile_json,
                    available_capacity, current_assigned_load, daily_hours,
                    is_available, available_for_orders, does_production,
                    inspection_specialties_json, profile_completed,
                    language, phone, mobile_e164, consent_recorded, consent_recorded_at, created_at
                ) VALUES (?, ?, ?, ?, '[]', '[]', 45, 0, 4.5, 1, 1, ?, '[]', 0, ?, ?, ?, 1, ?, ?)
                """,
                (
                    member_id,
                    group_id,
                    clean_name,
                    canonical_role,
                    1 if canonical_role == "member" else 0,
                    preferred_language,
                    phone_e164,
                    phone_e164,
                    now,
                    now,
                ),
            )

            self._write_audit_event(
                group_id=group_id,
                entity_type="member",
                entity_id=member_id,
                action="member_joined_via_invite",
                actor_id=member_id,
                actor_role=canonical_role,
                details={
                    "inviteCode": str(code_row["code"]),
                    "inviteRole": invite_role,
                    "memberName": clean_name,
                    "preferredLanguage": preferred_language,
                },
                timestamp=now,
            )
            self._conn.commit()

        token = create_session_token(
            user_id=member_id,
            group_id=group_id,
            role=canonical_role,
            display_name=clean_name,
        )
        return JoinInviteResponse(
            group_id=group_id,
            group_name=group_name,
            member_id=member_id,
            member_name=clean_name,
            role=invite_role,  # type: ignore[arg-type]
            canonical_role=canonical_role,  # type: ignore[arg-type]
            preferred_language=preferred_language,  # type: ignore[arg-type]
            phone=phone_10,
            profile_completed=profile_completed,
            accessToken=token,
        )

    def add_keypad_member(
        self,
        *,
        group_id: str,
        member_name: str,
        phone: str,
        preferred_language: str,
        ctx: RequestContext,
    ) -> KeypadMemberSchema:
        if ctx.group_id != group_id:
            raise CrossGroupAccessError("Cannot register keypad members in another SHG group.")
        if ctx.role != "leader":
            raise RolePermissionError("Only an SHG leader can add keypad-phone members.")
        clean_name = (member_name or "").strip()
        if not clean_name:
            raise DomainValidationError("Member name is required.")
        if preferred_language not in {"en", "mr", "hi", "kn"}:
            raise DomainValidationError("Preferred language must be en, mr, hi, or kn.")
        phone_e164, phone_10 = normalize_indian_mobile(phone)

        with self._lock:
            grp_row = self._conn.execute(
                "SELECT id FROM groups WHERE id = ?",
                (group_id,),
            ).fetchone()
            if not grp_row:
                raise DomainValidationError("SHG group not found.")

            now = _utc_now()
            existing = self._conn.execute(
                "SELECT id, created_at FROM keypad_members WHERE group_id = ? AND phone_e164 = ?",
                (group_id, phone_e164),
            ).fetchone()
            if existing:
                kid = str(existing["id"])
                created_at = str(existing["created_at"])
                self._conn.execute(
                    """
                    UPDATE keypad_members
                    SET member_name = ?, phone_10 = ?, preferred_language = ?
                    WHERE id = ?
                    """,
                    (clean_name, phone_10, preferred_language, kid),
                )
            else:
                kid = str(uuid.uuid4())
                created_at = now
                self._conn.execute(
                    """
                    INSERT INTO keypad_members (
                        id, group_id, member_name, phone_e164, phone_10,
                        preferred_language, created_by, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        kid,
                        group_id,
                        clean_name,
                        phone_e164,
                        phone_10,
                        preferred_language,
                        ctx.user_id,
                        created_at,
                    ),
                )

            self._write_audit_event(
                group_id=group_id,
                entity_type="keypad_member",
                entity_id=kid,
                action="keypad_member_registered",
                actor_id=ctx.user_id,
                actor_role=ctx.role,
                details={
                    "memberName": clean_name,
                    "phone10": phone_10,
                    "preferredLanguage": preferred_language,
                },
                timestamp=now,
            )
            self._conn.commit()
            return KeypadMemberSchema(
                id=kid,
                groupId=group_id,
                memberName=clean_name,
                phone=phone_10,
                phoneE164=phone_e164,
                preferredLanguage=preferred_language,  # type: ignore[arg-type]
                createdAt=created_at,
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

    def is_member_profile_completed(self, *, member_id: str, group_id: str) -> bool:
        with self._lock:
            row = self._conn.execute(
                "SELECT profile_completed FROM members WHERE id = ? AND group_id = ?",
                (member_id, group_id),
            ).fetchone()
        return bool(row["profile_completed"]) if row else True

    def get_my_profile(self, *, ctx: RequestContext) -> ProfileMeResponse:
        with self._lock:
            member_row = self._conn.execute(
                "SELECT * FROM members WHERE id = ? AND group_id = ?",
                (ctx.user_id, ctx.group_id),
            ).fetchone()
            if not member_row:
                raise DomainValidationError(
                    "Profile record not found for the authenticated user."
                )
            grp_row = self._conn.execute(
                "SELECT * FROM groups WHERE id = ?",
                (ctx.group_id,),
            ).fetchone()
            if not grp_row:
                raise DomainValidationError("SHG group not found.")

            skills_list = json.loads(member_row["skills_json"] or "[]")
            skill_profiles = self._parse_skill_profiles(
                member_row["skills_profile_json"],
                skills_list,
            )
            canonical_role = normalize_role(str(member_row["role"]))
            ui_role: str = (
                "quality_checker" if canonical_role == "checker" else canonical_role
            )
            invite_codes = (
                {
                    item.role: item.code
                    for item in self._ensure_group_invites_locked(ctx.group_id)
                }
                if canonical_role == "leader"
                else {}
            )
            raw_phone = str(member_row["phone"] or "") if "phone" in member_row.keys() else ""
            phone_10 = raw_phone[-10:] if raw_phone else None

            return ProfileMeResponse(
                user_id=str(member_row["id"]),
                group_id=str(member_row["group_id"]),
                role=ui_role,  # type: ignore[arg-type]
                canonical_role=canonical_role,  # type: ignore[arg-type]
                display_name=str(member_row["name"]),
                phone=phone_10,
                profile_completed=bool(member_row["profile_completed"]),
                skills=skill_profiles,
                daily_hours=float(member_row["daily_hours"] or 4.5),
                available_for_orders=bool(member_row["available_for_orders"]),
                upi_id=member_row["upi_id"],
                shg_name=str(grp_row["name"]),
                village_area=str(grp_row["village_area"] or ""),
                group_upi_id=grp_row["group_upi_id"],
                does_production=bool(member_row["does_production"]),
                inspection_specialties=json.loads(
                    member_row["inspection_specialties_json"] or "[]"
                ),
                invite_codes=invite_codes,
                photo_url=(
                    str(member_row["photo_url"])
                    if "photo_url" in member_row.keys() and member_row["photo_url"]
                    else None
                ),
                updated_at=str(
                    member_row["consent_recorded_at"] or member_row["created_at"]
                ),
            )

    def update_my_profile(
        self, payload: ProfileMeUpdateInput, *, ctx: RequestContext
    ) -> ProfileMeResponse:
        now = _utc_now()
        with self._lock:
            member_row = self._conn.execute(
                "SELECT * FROM members WHERE id = ? AND group_id = ?",
                (ctx.user_id, ctx.group_id),
            ).fetchone()
            if not member_row:
                raise DomainValidationError(
                    "Profile record not found for the authenticated user."
                )
            grp_row = self._conn.execute(
                "SELECT * FROM groups WHERE id = ?",
                (ctx.group_id,),
            ).fetchone()
            if not grp_row:
                raise DomainValidationError("SHG group not found.")

            canonical_role = normalize_role(str(member_row["role"]))
            display_name = (
                payload.display_name.strip()
                if payload.display_name is not None and payload.display_name.strip()
                else str(member_row["name"])
            )

            existing_skills_list = json.loads(member_row["skills_json"] or "[]")
            existing_profiles = self._parse_skill_profiles(
                member_row["skills_profile_json"], existing_skills_list
            )
            if payload.skills is not None:
                seen_skills: set[str] = set()
                next_profiles: list[SkillProficiencyItem] = []
                for item in payload.skills:
                    if item.name and item.name not in seen_skills:
                        seen_skills.add(item.name)
                        next_profiles.append(item)
                next_skills_flat = [item.name for item in next_profiles]
            else:
                next_profiles = existing_profiles
                next_skills_flat = existing_skills_list

            next_daily_hours = (
                float(payload.daily_hours)
                if payload.daily_hours is not None
                else float(member_row["daily_hours"] or 4.5)
            )
            next_available = (
                bool(payload.available_for_orders)
                if payload.available_for_orders is not None
                else bool(member_row["available_for_orders"])
            )
            next_upi = (
                (payload.upi_id.strip() or None)
                if payload.upi_id is not None
                else member_row["upi_id"]
            )
            next_does_production = (
                bool(payload.does_production)
                if (canonical_role == "leader" and payload.does_production is not None)
                else bool(member_row["does_production"])
            )
            existing_photo = (
                str(member_row["photo_url"])
                if "photo_url" in member_row.keys() and member_row["photo_url"]
                else None
            )
            next_photo_url = (
                (payload.photo_url.strip() or None)
                if payload.photo_url is not None
                else existing_photo
            )
            next_specialties = (
                list(
                    dict.fromkeys(
                        s.strip().lower()
                        for s in payload.inspection_specialties
                        if s.strip()
                    )
                )
                if (canonical_role == "checker" and payload.inspection_specialties is not None)
                else json.loads(member_row["inspection_specialties_json"] or "[]")
            )

            next_capacity = int(member_row["available_capacity"])
            if payload.daily_hours is not None:
                next_capacity = max(10, int(round(next_daily_hours * 10)))

            if canonical_role == "leader":
                next_shg_name = (
                    payload.shg_name.strip()
                    if payload.shg_name is not None and payload.shg_name.strip()
                    else str(grp_row["name"])
                )
                next_village = (
                    payload.village_area.strip()
                    if payload.village_area is not None
                    else str(grp_row["village_area"] or "")
                )
                next_group_upi = (
                    (payload.group_upi_id.strip() or None)
                    if payload.group_upi_id is not None
                    else grp_row["group_upi_id"]
                )
                self._conn.execute(
                    """
                    UPDATE groups
                    SET name = ?, village_area = ?, group_upi_id = ?
                    WHERE id = ?
                    """,
                    (next_shg_name, next_village, next_group_upi, ctx.group_id),
                )
                self._conn.execute(
                    "UPDATE orders SET shg_name = ?, updated_at = ? WHERE group_id = ?",
                    (next_shg_name, now, ctx.group_id),
                )

            self._conn.execute(
                """
                UPDATE members
                SET name = ?,
                    skills_json = ?,
                    skills_profile_json = ?,
                    available_capacity = ?,
                    daily_hours = ?,
                    is_available = ?,
                    available_for_orders = ?,
                    upi_id = ?,
                    does_production = ?,
                    inspection_specialties_json = ?,
                    photo_url = ?,
                    profile_completed = 1,
                    consent_recorded_at = ?
                WHERE id = ? AND group_id = ?
                """,
                (
                    display_name,
                    json.dumps(next_skills_flat),
                    json.dumps([p.model_dump() for p in next_profiles]),
                    next_capacity,
                    next_daily_hours,
                    1 if next_available else 0,
                    1 if next_available else 0,
                    next_upi,
                    1 if next_does_production else 0,
                    json.dumps(next_specialties),
                    next_photo_url,
                    now,
                    ctx.user_id,
                    ctx.group_id,
                ),
            )
            self._write_audit_event(
                group_id=ctx.group_id,
                entity_type="profile",
                entity_id=ctx.user_id,
                action="profile_updated",
                actor_id=ctx.user_id,
                actor_role=canonical_role,
                details={
                    "role": canonical_role,
                    "skillCount": len(next_profiles),
                    "dailyHours": next_daily_hours,
                    "availableForOrders": next_available,
                    "doesProduction": next_does_production,
                },
                timestamp=now,
            )
            self._conn.commit()
        return self.get_my_profile(ctx=ctx)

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
        if ctx.role != "leader":
            raise RolePermissionError("Only an SHG leader can save order cost estimates.")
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
            qty_dec = Decimal(max(1, est.order_quantity))
            labor_rate_str = format_inr(
                round_money(Decimal(est.total_labour_cost) / qty_dec),
                field_name="laborRatePerUnit",
            )
            persisted_piece_rate = labor_rate_str
            persisted_mat_unit = format_inr(
                round_money(Decimal(est.total_material_cost) / qty_dec)
            )
            next_status = "costing" if order.status == "intake" else order.status
            next_fair_wage_floor = (
                est.cost_per_unit
                if order.status in {"intake", "costing"}
                else order.fairWageFloorPerUnit
            )
            self._conn.execute(
                """
                UPDATE orders
                SET status = ?, fair_wage_floor_per_unit = ?,
                    labor_rate_per_unit = ?, estimated_margin_pct = ?, piece_rate = ?,
                    material_cost_per_unit = ?, total_cost = ?,
                    fair_quote = ?, projected_group_profit = ?,
                    updated_at = ?
                WHERE id = ? AND group_id = ?
                """,
                (
                    next_status,
                    next_fair_wage_floor,
                    labor_rate_str,
                    est.recommended_margin_pct,
                    persisted_piece_rate,
                    persisted_mat_unit,
                    est.total_cost,
                    est.recommended_price,
                    est.expected_profit,
                    now,
                    order_id,
                    ctx.group_id,
                ),
            )
            self._recompute_order_payouts_locked(order_id, ctx.group_id)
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
        if ctx.role != "leader":
            raise RolePermissionError("Only an SHG leader can run or save order work allocations.")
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
            skill_alias_groups = {
                "craft": ("craft", "finishing", "pottery_painting", "basket_weaving"),
                "finishing": ("finishing", "craft", "pottery_painting", "basket_weaving"),
                "pottery_painting": ("pottery_painting", "craft", "finishing"),
                "basket_weaving": ("basket_weaving", "craft", "finishing"),
                "food_prep": ("food_prep", "pickling", "spice_grinding", "food_processing"),
                "pickling": ("pickling", "food_prep", "spice_grinding", "food_processing"),
                "spice_grinding": ("spice_grinding", "food_prep", "pickling"),
            }
            profiles: list[MemberCapacityProfile] = []
            for m in members:
                raw_skills = [str(s).strip().lower() for s in m["skills"]]  # type: ignore[attr-defined]
                expanded_skills: list[str] = []
                proficiency_map: dict[str, float] = {}
                for sp in m.get("skill_profiles", []):  # type: ignore[attr-defined]
                    if isinstance(sp, dict) and sp.get("name"):
                        sname = str(sp["name"]).strip().lower()
                        sratio = float(sp.get("score", 85)) / 100.0
                        proficiency_map[sname] = sratio
                        if sname not in expanded_skills:
                            expanded_skills.append(sname)
                        for alias in skill_alias_groups.get(sname, ()):
                            if alias not in expanded_skills:
                                expanded_skills.append(alias)
                            proficiency_map.setdefault(alias, sratio)
                for sname in raw_skills:
                    if sname and sname not in expanded_skills:
                        expanded_skills.append(sname)
                    for alias in skill_alias_groups.get(sname, ()):
                        if alias not in expanded_skills:
                            expanded_skills.append(alias)
                        if sname in proficiency_map:
                            proficiency_map.setdefault(alias, proficiency_map[sname])
                profiles.append(
                    MemberCapacityProfile(
                        member_id=str(m["id"]),
                        name=str(m["name"]),
                        skills=tuple(expanded_skills),
                        available_capacity=int(m["available_capacity"]),  # type: ignore[arg-type]
                        current_assigned_load=int(m["current_assigned_load"]),  # type: ignore[arg-type]
                        is_available=bool(m["is_available"]),
                        language=str(m["language"]),
                        skill_proficiency=proficiency_map,
                        role=str(m["role"]),
                        does_production=bool(m.get("does_production", str(m["role"]) != "leader")),
                    )
                )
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

            resolved_wl_id: str | None = None
            resolved_assign_id: str | None = None
            resolved_member_id: str | None = None

            if payload.workLogId:
                wl_row = self._conn.execute(
                    "SELECT * FROM work_logs WHERE id = ?",
                    (payload.workLogId,),
                ).fetchone()
                if not wl_row:
                    raise DomainValidationError("Referenced workLogId does not exist.")
                if wl_row["group_id"] != ctx.group_id:
                    raise CrossGroupAccessError("Work log belongs to another SHG group.")
                if wl_row["order_id"] != order_id:
                    raise DomainValidationError("Work log does not belong to this order.")
                wl_insp_row = self._conn.execute(
                    "SELECT COALESCE(SUM(inspected_quantity), 0) AS total FROM quality_checks WHERE work_log_id = ? AND group_id = ?",
                    (payload.workLogId, ctx.group_id),
                ).fetchone()
                wl_insp = int(wl_insp_row["total"] or 0) if wl_insp_row else 0
                if wl_insp + inspected_qty > int(wl_row["units_completed"]):
                    raise DomainValidationError(
                        f"Inspected units ({wl_insp + inspected_qty}) exceed work log lot quantity ({wl_row['units_completed']})."
                    )
                resolved_wl_id = str(wl_row["id"])
                resolved_member_id = str(wl_row["member_id"])
                if wl_row["assignment_id"]:
                    resolved_assign_id = str(wl_row["assignment_id"])

            if payload.assignmentId:
                assign_row = self._conn.execute(
                    "SELECT * FROM assignments WHERE id = ?",
                    (payload.assignmentId,),
                ).fetchone()
                if not assign_row:
                    raise DomainValidationError("Referenced assignmentId does not exist.")
                if assign_row["group_id"] != ctx.group_id:
                    raise CrossGroupAccessError("Assignment belongs to another SHG group.")
                if assign_row["order_id"] != order_id:
                    raise DomainValidationError("Assignment does not belong to this order.")
                if resolved_assign_id and resolved_assign_id != str(assign_row["id"]):
                    raise DomainValidationError("workLogId and assignmentId point to different assignments.")
                resolved_assign_id = str(assign_row["id"])
                assign_mid = str(assign_row["member_id"])
                if resolved_member_id and resolved_member_id != assign_mid:
                    raise DomainValidationError("workLogId and assignmentId belong to different members.")
                resolved_member_id = assign_mid

            requested_member = payload.memberId or payload.assignedMemberId
            if requested_member:
                if resolved_member_id and resolved_member_id != requested_member:
                    raise DomainValidationError("Specified memberId does not match the referenced work log / assignment.")
                m_exists = self._conn.execute(
                    "SELECT id FROM members WHERE id = ? AND group_id = ?",
                    (requested_member, ctx.group_id),
                ).fetchone()
                if not m_exists:
                    raise DomainValidationError("Attributed member does not belong to this SHG group.")
                resolved_member_id = requested_member

            passed = (
                payload.reworkQuantity == 0
                and payload.rejectedQuantity == 0
                and payload.acceptedQuantity > 0
            )
            self._conn.execute(
                """
                INSERT INTO quality_checks (
                    id, group_id, order_id, checkpoint_stage, checklist_item_id,
                    work_log_id, assignment_id, member_id,
                    label, required, passed, inspected_quantity, accepted_quantity,
                    rework_quantity, rejected_quantity, checked_by, notes, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    qc_id,
                    ctx.group_id,
                    order_id,
                    payload.checkpointStage,
                    payload.checklistItemId,
                    resolved_wl_id,
                    resolved_assign_id,
                    resolved_member_id,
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
                        id, group_id, order_id, quality_check_id,
                        work_log_id, assignment_id, member_id,
                        issue_type, affected_quantity, severity, notes, reported_by, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        defect_id,
                        ctx.group_id,
                        order_id,
                        qc_id,
                        resolved_wl_id,
                        resolved_assign_id,
                        resolved_member_id,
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
                    workLogId=resolved_wl_id,
                    assignmentId=resolved_assign_id,
                    memberId=resolved_member_id,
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
                            resolved_member_id,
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
                        assignedMemberId=resolved_member_id,
                        reworkQuantity=payload.reworkQuantity,
                        followUpNotes=payload.notes,
                        recheckPassed=False,
                        recheckBy=None,
                        createdAt=now,
                        resolvedAt=None,
                    )

            if payload.rejectedQuantity > 0:
                self._deduct_order_material_stock_locked(
                    order_id=order_id,
                    group_id=ctx.group_id,
                    units_delta=payload.rejectedQuantity,
                    total_order_qty=order.quantity,
                    now=now,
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
            self._recompute_order_payouts_locked(order_id, ctx.group_id)
            self._write_audit_event(
                group_id=ctx.group_id,
                entity_type="quality_check",
                entity_id=qc_id,
                action="quality_check_recorded",
                actor_id=ctx.user_id,
                actor_role=ctx.role,
                details={
                    "orderId": order_id,
                    "workLogId": resolved_wl_id,
                    "assignmentId": resolved_assign_id,
                    "memberId": resolved_member_id,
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
                    workLogId=resolved_wl_id,
                    assignmentId=resolved_assign_id,
                    memberId=resolved_member_id,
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
                    workLogId=r["work_log_id"] if "work_log_id" in r.keys() else None,
                    assignmentId=r["assignment_id"] if "assignment_id" in r.keys() else None,
                    memberId=r["member_id"] if "member_id" in r.keys() else None,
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
                    workLogId=r["work_log_id"] if "work_log_id" in r.keys() else None,
                    assignmentId=r["assignment_id"] if "assignment_id" in r.keys() else None,
                    memberId=r["member_id"] if "member_id" in r.keys() else None,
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
            if payload.rejectedQuantity > 0:
                self._deduct_order_material_stock_locked(
                    order_id=order_id,
                    group_id=ctx.group_id,
                    units_delta=payload.rejectedQuantity,
                    total_order_qty=order.quantity,
                    now=now,
                )

            # Sync resolved rework units into member_quality_inspections so Grade A unlocks immediately on /quality and /payouts
            assigned_mid = (
                str(rw["assigned_member_id"])
                if "assigned_member_id" in rw.keys() and rw["assigned_member_id"]
                else None
            )
            if assigned_mid:
                mq_targets = self._conn.execute(
                    """
                    SELECT * FROM member_quality_inspections
                    WHERE order_id = ? AND group_id = ? AND member_id = ? AND rework_qty > 0
                    ORDER BY CASE WHEN stage = 'before_dispatch' THEN 0 ELSE 1 END, updated_at DESC
                    """,
                    (order_id, ctx.group_id, assigned_mid),
                ).fetchall()
            else:
                mq_targets = self._conn.execute(
                    """
                    SELECT * FROM member_quality_inspections
                    WHERE order_id = ? AND group_id = ? AND rework_qty > 0
                    ORDER BY CASE WHEN stage = 'before_dispatch' THEN 0 ELSE 1 END, updated_at DESC
                    """,
                    (order_id, ctx.group_id),
                ).fetchall()

            rem_acc = int(payload.acceptedQuantity)
            rem_rej = int(payload.rejectedQuantity)
            for mq_row in mq_targets:
                if rem_acc <= 0 and rem_rej <= 0:
                    break
                cur_ga = int(mq_row["grade_a_qty"] or 0)
                cur_rw = int(mq_row["rework_qty"] or 0)
                cur_rj = int(mq_row["rejected_qty"] or 0)
                take_acc = min(cur_rw, rem_acc)
                take_rej = min(cur_rw - take_acc, rem_rej)
                if take_acc == 0 and take_rej == 0:
                    continue
                rem_acc -= take_acc
                rem_rej -= take_rej
                self._conn.execute(
                    """
                    UPDATE member_quality_inspections
                    SET grade_a_qty = ?,
                        rework_qty = ?,
                        rejected_qty = ?,
                        notes = COALESCE(?, notes),
                        updated_by = ?
                    WHERE id = ? AND group_id = ?
                    """,
                    (
                        cur_ga + take_acc,
                        max(0, cur_rw - take_acc - take_rej),
                        cur_rj + take_rej,
                        notes_val,
                        ctx.user_id,
                        mq_row["id"],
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
            self._recompute_order_payouts_locked(order_id, ctx.group_id)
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
                resolvedBy=r["resolved_by"] if "resolved_by" in r.keys() else None,
                bonusAmount=(
                    format_inr(r["bonus_amount"])
                    if "bonus_amount" in r.keys() and r["bonus_amount"] is not None
                    else "0.00"
                ),
                deductionAmount=(
                    format_inr(r["deduction_amount"])
                    if "deduction_amount" in r.keys() and r["deduction_amount"] is not None
                    else "0.00"
                ),
                createdAt=r["created_at"],
                resolvedAt=r["resolved_at"],
            )
            for r in rows
        ]

    def resolve_dispute(
        self,
        order_id: str,
        dispute_id: str,
        payload: DisputeResolveInput,
        *,
        ctx: RequestContext,
    ) -> DisputeRecord | None:
        if ctx.role != "leader":
            raise RolePermissionError(
                "Only an SHG group leader can resolve payout disputes."
            )
        with self._lock:
            order = self.get_order(order_id, group_id=ctx.group_id)
            if not order:
                return None
            disp_row = self._conn.execute(
                "SELECT * FROM disputes WHERE id = ? AND order_id = ?",
                (dispute_id, order_id),
            ).fetchone()
            if not disp_row:
                return None
            if disp_row["group_id"] != ctx.group_id:
                raise CrossGroupAccessError(
                    "Dispute belongs to another SHG group."
                )
            if str(disp_row["status"]) == "resolved":
                raise DomainValidationError("This dispute has already been resolved.")

            now = _utc_now()
            notes_clean = payload.resolutionNotes.strip()
            bonus_str = format_inr(payload.bonusAmount, field_name="bonusAmount")
            ded_str = format_inr(payload.deductionAmount, field_name="deductionAmount")
            self._conn.execute(
                """
                UPDATE disputes
                SET status = 'resolved',
                    resolution_notes = ?,
                    resolved_by = ?,
                    bonus_amount = ?,
                    deduction_amount = ?,
                    resolved_at = ?
                WHERE id = ? AND group_id = ?
                """,
                (
                    notes_clean,
                    ctx.user_id,
                    bonus_str,
                    ded_str,
                    now,
                    dispute_id,
                    ctx.group_id,
                ),
            )
            self._recompute_order_payouts_locked(order_id, ctx.group_id)
            self._write_audit_event(
                group_id=ctx.group_id,
                entity_type="dispute",
                entity_id=dispute_id,
                action="dispute_resolved",
                actor_id=ctx.user_id,
                actor_role=ctx.role,
                details={
                    "orderId": order_id,
                    "memberId": str(disp_row["member_id"]),
                    "bonusAmount": bonus_str,
                    "deductionAmount": ded_str,
                    "resolutionNotes": notes_clean,
                },
                timestamp=now,
            )
            self._conn.commit()
            return DisputeRecord(
                id=dispute_id,
                groupId=ctx.group_id,
                orderId=order_id,
                memberId=str(disp_row["member_id"]),
                payoutItemId=disp_row["payout_item_id"],
                reason=str(disp_row["reason"]),
                status="resolved",
                resolutionNotes=notes_clean,
                resolvedBy=ctx.user_id,
                bonusAmount=bonus_str,
                deductionAmount=ded_str,
                createdAt=str(disp_row["created_at"]),
                resolvedAt=now,
            )

    def create_approval_request(
        self, payload: ApprovalRequestCreateInput, *, ctx: RequestContext
    ) -> ApprovalRequestRecord | None:
        if ctx.role != "leader":
            raise RolePermissionError("Only an SHG leader can create group approval requests.")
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

            cnt_row = self._conn.execute(
                "SELECT COUNT(*) AS cnt FROM members WHERE group_id = ? AND COALESCE(is_active, 1) = 1",
                (ctx.group_id,),
            ).fetchone()
            active_cnt = max(1, int(cnt_row["cnt"] or 3))
            eligible = payload.totalEligibleMembers
            if eligible is None or eligible < min(active_cnt, 3):
                eligible = active_cnt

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
        if ctx.role not in {"leader", "member"}:
            raise RolePermissionError("Quality checkers cannot submit member consent votes.")
        if payload.memberId and payload.memberId != ctx.user_id and ctx.role != "leader":
            raise RolePermissionError(
                "Only an SHG group leader can record SMS approvals on behalf of another member."
            )
        parsed = parse_approval_reply(
            payload.smsText, expected_request_id=payload.approvalRequestId
        )
        if parsed.decision is ApprovalDecision.INVALID:
            raise DomainValidationError(
                "Unrecognized SMS reply; silence or invalid text never counts as consent."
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
            pay_rows = self._conn.execute(
                """
                SELECT id, payment_ref, payer_name, paid_amount, notes, confirmed_at
                FROM buyer_payments
                WHERE order_id = ?
                ORDER BY confirmed_at ASC, rowid ASC
                """,
                (order.id,),
            ).fetchall()
            order_total = Decimal(str(order.totalAmount or "0.00"))
            payments = [
                BuyerPaymentRecord(
                    id=str(pr["id"]),
                    paymentRef=str(pr["payment_ref"]),
                    payerName=str(pr["payer_name"]),
                    paidAmount=format_inr(pr["paid_amount"]),
                    notes=pr["notes"],
                    confirmedAt=str(pr["confirmed_at"]),
                )
                for pr in pay_rows
            ]
            if payments:
                total_paid_dec = sum(
                    (Decimal(p.paidAmount) for p in payments), Decimal("0.00")
                )
            elif order.buyerPaid:
                total_paid_dec = order_total
            else:
                total_paid_dec = Decimal("0.00")

            remaining_dec = max(Decimal("0.00"), order_total - total_paid_dec)
            if order.buyerPaid or (order_total > Decimal("0.00") and total_paid_dec >= order_total):
                pay_status: Literal["unpaid", "partial", "paid"] = "paid"
            elif total_paid_dec > Decimal("0.00"):
                pay_status = "partial"
            else:
                pay_status = "unpaid"
            latest = payments[-1] if payments else None
            return BuyerMilestoneResponse(
                order=order,
                readiness=readiness,
                qualityPassed=order.qualityPassed,
                buyerPaid=order.buyerPaid,
                quorumApproved=order.quorumApproved,
                paymentStatus=pay_status,
                totalPaidAmount=format_inr(total_paid_dec),
                remainingBalance=format_inr(remaining_dec),
                paymentRef=latest.paymentRef if latest else None,
                payerName=latest.payerName if latest else None,
                paidAmount=latest.paidAmount if latest else None,
                paymentConfirmedAt=latest.confirmedAt if latest else None,
                payments=payments,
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
            order_total = Decimal(str(order.totalAmount or "0.00"))
            existing_rows = self._conn.execute(
                "SELECT paid_amount, payment_ref FROM buyer_payments WHERE order_id = ?",
                (order.id,),
            ).fetchall()
            existing_paid_dec = sum(
                (Decimal(str(r["paid_amount"] or "0.00")) for r in existing_rows),
                Decimal("0.00"),
            )
            if order.buyerPaid or existing_paid_dec >= order_total:
                raise DomainValidationError(
                    "Buyer payment has already been confirmed for this order."
                )

            ref = payload.paymentRef.strip()
            if sum(ch.isdigit() for ch in ref) < 2:
                raise DomainValidationError(
                    "Payment reference must include at least 2 transaction digits (e.g. UTR-43289102)."
                )
            dup_ref = self._conn.execute(
                "SELECT 1 FROM buyer_payments WHERE order_id = ? AND LOWER(payment_ref) = LOWER(?)",
                (order.id, ref),
            ).fetchone()
            if dup_ref:
                raise DomainValidationError(
                    f"Payment reference '{ref}' has already been recorded for this order."
                )

            remaining_due = max(Decimal("0.00"), order_total - existing_paid_dec)
            paid_amt_dec = (
                Decimal(str(payload.paidAmount))
                if payload.paidAmount is not None
                else remaining_due
            )
            if paid_amt_dec <= Decimal("0.00"):
                raise DomainValidationError("Payment amount must be greater than 0.00.")
            if paid_amt_dec > remaining_due:
                raise DomainValidationError(
                    f"Payment amount (₹{format_inr(paid_amt_dec)}) exceeds remaining order balance (₹{format_inr(remaining_due)})."
                )

            now = _utc_now()
            paid_amt_str = format_inr(paid_amt_dec)
            payer = payload.payerName.strip() or order.buyerName
            new_total_paid = existing_paid_dec + paid_amt_dec
            fully_paid = new_total_paid >= order_total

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
                    paid_amt_str,
                    payload.notes,
                    now,
                ),
            )
            if fully_paid:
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
            else:
                self._conn.execute(
                    "UPDATE orders SET updated_at = ? WHERE id = ?",
                    (now, order.id),
                )
            self._write_audit_event(
                group_id=order.groupId,
                entity_type="buyer_payment",
                entity_id=order.id,
                action="buyer_payment_confirmed" if fully_paid else "buyer_installment_recorded",
                actor_id="buyer-portal",
                actor_role=actor_role,
                details={
                    "paymentRef": ref,
                    "payerName": payer,
                    "paidAmount": paid_amt_str,
                    "totalPaidAmount": format_inr(new_total_paid),
                    "fullyPaid": fully_paid,
                },
                timestamp=now,
            )
            self._conn.commit()
            self.record_agent_event(
                group_id=order.groupId,
                order_id=order.id,
                agent_name="payout",
                event_type="buyer_payment_confirmed" if fully_paid else "buyer_installment_recorded",
                message=(
                    f"Buyer confirmed full payment ({ref}) for {order.title}."
                    if fully_paid
                    else f"Buyer recorded partial installment ₹{paid_amt_str} ({ref}) for {order.title}."
                ),
                status="waiting_human" if (fully_paid and order.qualityPassed) else "completed",
                requires_approval=bool(fully_paid and order.qualityPassed),
                metadata={
                    "paymentRef": ref,
                    "paidAmount": paid_amt_str,
                    "totalPaidAmount": format_inr(new_total_paid),
                    "fullyPaid": fully_paid,
                },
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
        if ctx.role != "leader":
            raise RolePermissionError("Only an SHG leader can add material stock lots.")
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

    def list_announcements(self, *, group_id: str) -> list[AnnouncementSchema]:
        with self._lock:
            rows = self._conn.execute(
                """
                SELECT * FROM announcements
                WHERE group_id = ?
                ORDER BY created_at DESC
                """,
                (group_id,),
            ).fetchall()
            return [
                AnnouncementSchema(
                    id=str(r["id"]),
                    groupId=str(r["group_id"]),
                    category=str(r["category"]),
                    title=str(r["title"]),
                    message=str(r["message"]),
                    orderId=str(r["order_id"]) if r["order_id"] else None,
                    orderCode=str(r["order_code"]) if r["order_code"] else None,
                    createdBy=str(r["created_by"]),
                    createdByRole=str(r["created_by_role"]),
                    createdAt=str(r["created_at"]),
                )
                for r in rows
            ]

    def create_announcement(
        self,
        payload: AnnouncementCreateInput,
        *,
        ctx: RequestContext,
    ) -> AnnouncementSchema:
        if ctx.role != "leader":
            raise RolePermissionError(
                "Only group leaders can publish announcements."
            )
        clean_title = payload.title.strip()
        clean_message = payload.message.strip()
        if not clean_title:
            raise DomainValidationError("Announcement title cannot be empty.")
        if not clean_message:
            raise DomainValidationError("Announcement message cannot be empty.")

        with self._lock:
            resolved_order_id = payload.orderId.strip() if payload.orderId else None
            resolved_order_code = payload.orderCode.strip() if payload.orderCode else None
            if resolved_order_id:
                order = self.get_order(resolved_order_id, group_id=ctx.group_id)
                if not order:
                    raise DomainValidationError("Linked order was not found in this group.")
                resolved_order_code = resolved_order_code or order.code

            ann_id = f"ann-{uuid.uuid4().hex[:12]}"
            now = _utc_now()
            actor_row = self._conn.execute(
                "SELECT name FROM members WHERE id = ? AND group_id = ? LIMIT 1",
                (ctx.user_id, ctx.group_id),
            ).fetchone()
            created_by = (
                str(actor_row["name"]).strip()
                if actor_row and str(actor_row["name"] or "").strip()
                else "Group Leader"
            )
            self._conn.execute(
                """
                INSERT INTO announcements (
                    id, group_id, category, title, message, order_id, order_code,
                    created_by, created_by_role, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    ann_id,
                    ctx.group_id,
                    payload.category,
                    clean_title,
                    clean_message,
                    resolved_order_id,
                    resolved_order_code,
                    created_by,
                    ctx.role,
                    now,
                ),
            )
            self._write_audit_event(
                group_id=ctx.group_id,
                entity_type="announcement",
                entity_id=ann_id,
                action="announcement_published",
                actor_id=ctx.user_id,
                actor_role=ctx.role,
                details={
                    "category": payload.category,
                    "title": clean_title,
                    "orderId": resolved_order_id,
                    "orderCode": resolved_order_code,
                },
                timestamp=now,
            )
            self._conn.commit()
            return AnnouncementSchema(
                id=ann_id,
                groupId=ctx.group_id,
                category=payload.category,
                title=clean_title,
                message=clean_message,
                orderId=resolved_order_id,
                orderCode=resolved_order_code,
                createdBy=created_by,
                createdByRole=ctx.role,
                createdAt=now,
            )

    def patch_material_stock(
        self,
        material_id: str,
        payload: MaterialStockPatchInput,
        *,
        ctx: RequestContext,
    ) -> MaterialStockItemSchema | None:
        if ctx.role != "leader":
            raise RolePermissionError("Only an SHG leader can update material stock lots.")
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
        if ctx.role != "leader":
            raise RolePermissionError("Only an SHG leader can save costing snapshots.")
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
                bd = payload.breakdown if isinstance(payload.breakdown, dict) else {}
                qty_dec = Decimal(max(1, int(payload.orderQuantity or 0)))
                labour_tot = bd.get("totalLabourCost", bd.get("total_labour_cost"))
                mat_tot = bd.get("totalMaterialCost", bd.get("total_material_cost"))
                labor_rate_val: str | None = None
                if labour_tot is not None and int(payload.orderQuantity or 0) > 0:
                    try:
                        labor_rate_val = format_inr(
                            round_money(Decimal(str(labour_tot)) / qty_dec),
                            field_name="laborRatePerUnit",
                        )
                    except Exception:
                        labor_rate_val = None
                if labour_tot is not None or mat_tot is not None:
                    p_rate = format_inr(
                        round_money(Decimal(str(labour_tot or "0")) / qty_dec)
                    )
                    m_unit = format_inr(
                        round_money(Decimal(str(mat_tot or "0")) / qty_dec)
                    )
                    proj_profit = format_inr(
                        round_money(
                            Decimal(rec_price_str) - Decimal(total_cost_str)
                        )
                    )
                    self._conn.execute(
                        """
                        UPDATE orders
                        SET status = CASE WHEN status = 'intake' THEN 'costing' ELSE status END,
                            labor_rate_per_unit = COALESCE(?, labor_rate_per_unit),
                            piece_rate = ?, material_cost_per_unit = ?,
                            total_cost = ?, fair_quote = ?,
                            projected_group_profit = ?, updated_at = ?
                        WHERE id = ? AND group_id = ?
                        """,
                        (
                            labor_rate_val,
                            p_rate,
                            m_unit,
                            total_cost_str,
                            rec_price_str,
                            proj_profit,
                            now,
                            resolved_order_id,
                            ctx.group_id,
                        ),
                    )
                    self._recompute_order_payouts_locked(resolved_order_id, ctx.group_id)
                else:
                    self._conn.execute(
                        """
                        UPDATE orders
                        SET status = CASE WHEN status = 'intake' THEN 'costing' ELSE status END,
                            updated_at = ?
                        WHERE id = ? AND group_id = ?
                        """,
                        (now, resolved_order_id, ctx.group_id),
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
        if ctx.role != "leader":
            raise RolePermissionError("Only an SHG leader can create group proposals.")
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
            active_row = self._conn.execute(
                "SELECT COUNT(*) AS cnt FROM members WHERE group_id = ? AND COALESCE(is_active, 1) = 1",
                (ctx.group_id,),
            ).fetchone()
            active_members_cnt = max(1, int(active_row["cnt"] or 1)) if active_row else 1
            server_quorum = calculate_required_approvals(active_members_cnt)
            req_quorum = (
                max(server_quorum, int(payload.requiredQuorum or server_quorum))
                if active_members_cnt >= 2
                else 1
            )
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
                required_quorum=req_quorum,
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
                        imageDataUrl=existing["image_data_url"] or "",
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
                imageDataUrl=payload.imageDataUrl,
                uploadedBy=ctx.user_id,
                deduplicated=False,
                createdAt=now,
            )

    def list_evidence_proofs(self, *, group_id: str) -> list[EvidenceProofRecord]:
        with self._lock:
            rows = self._conn.execute(
                """
                SELECT id, group_id, order_id, proof_type, caption, file_name,
                       mime_type, original_bytes, compressed_bytes, image_data_url,
                       uploaded_by, created_at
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
                    imageDataUrl=r["image_data_url"] or "",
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
        purpose: str = "login",
        invite_code: str | None = None,
        group_id: str | None = None,
    ) -> dict[str, object]:
        mobile_e164, mobile_10 = normalize_indian_mobile(mobile_number)
        now_dt = datetime.now(timezone.utc)
        now_iso = now_dt.isoformat().replace("+00:00", "Z")
        cooldown_cutoff = (now_dt - timedelta(seconds=30)).isoformat().replace("+00:00", "Z")
        burst_cutoff = (now_dt - timedelta(minutes=15)).isoformat().replace("+00:00", "Z")
        settings = get_settings()

        with self._lock:
            resolved_role = role
            resolved_member_id: str | None = None
            resolved_group_id: str | None = None

            if purpose == "onboarding":
                if invite_code and invite_code.strip():
                    code_row = self._conn.execute(
                        "SELECT group_id, role FROM group_invite_codes WHERE UPPER(code) = ?",
                        (invite_code.strip().upper(),),
                    ).fetchone()
                    if not code_row:
                        raise DomainValidationError(
                            "Invalid invite code. Please check the code shared by your SHG Leader."
                        )
                    resolved_group_id = str(code_row["group_id"])
                    resolved_role = normalize_role(str(code_row["role"]))
                else:
                    resolved_role = normalize_role(role)
            else:
                matched_member = None
                if group_id and group_id.strip():
                    matched_member = self._conn.execute(
                        """
                        SELECT id, group_id, role FROM members
                        WHERE (mobile_e164 = ? OR phone = ?) AND group_id = ? AND COALESCE(is_active, 1) = 1
                        LIMIT 1
                        """,
                        (mobile_e164, mobile_e164, group_id.strip()),
                    ).fetchone()
                elif member_id and member_id.strip():
                    matched_member = self._conn.execute(
                        """
                        SELECT id, group_id, role FROM members
                        WHERE id = ? AND (mobile_e164 = ? OR phone = ?) AND COALESCE(is_active, 1) = 1
                        LIMIT 1
                        """,
                        (member_id.strip(), mobile_e164, mobile_e164),
                    ).fetchone()
                if matched_member is None:
                    matched_member = self._conn.execute(
                        """
                        SELECT id, group_id, role FROM members
                        WHERE (mobile_e164 = ? OR phone = ?) AND COALESCE(is_active, 1) = 1
                        ORDER BY created_at ASC LIMIT 1
                        """,
                        (mobile_e164, mobile_e164),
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
                else:
                    norm = normalize_role(role)
                    resolved_role = norm
                    resolved_member_id = DEMO_ACCOUNTS[norm][0]
                    resolved_group_id = DEMO_GROUP_ID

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

    def save_simple_costing(
        self,
        payload: SimpleCostingRequest,
        *,
        ctx: RequestContext,
    ) -> SimpleCostingResponse:
        """Compute exact precision costing and persist derived metrics onto the linked order."""
        if ctx.role != "leader":
            raise RolePermissionError("Only an SHG leader can save order costing.")
        qty = payload.resolved_quantity
        calc = calculate_exact_costing(
            order_quantity=qty,
            material_cost=payload.resolved_material_cost,
            labour_hours=payload.resolved_labour_hours,
            hourly_rate=payload.resolved_hourly_rate,
            overhead_cost=payload.resolved_overhead_cost,
            leader_coordination_fee=payload.resolved_leader_coordination_fee,
            qc_inspection_fee=payload.resolved_qc_inspection_fee,
            markup_percent=payload.resolved_markup_percent,
            buyer_offer=payload.resolved_buyer_offer,
            labour_total_override=payload.resolved_labour_override,
        )
        order_id = payload.resolved_order_id
        if order_id:
            with self._lock:
                order = self.get_order(order_id, group_id=ctx.group_id)
                if not order:
                    raise DomainValidationError("Order not found")

                now = _utc_now()
                max_ver = self._conn.execute(
                    "SELECT COALESCE(MAX(version), 0) AS v FROM cost_estimates WHERE order_id = ?",
                    (order_id,),
                ).fetchone()["v"]
                next_ver = int(max_ver or 0) + 1
                ce_id = str(uuid.uuid4())
                qty_dec = Decimal(qty)
                cost_per_unit = format_inr(
                    round_money(Decimal(calc.total_cost) / qty_dec)
                )
                price_per_unit = format_inr(
                    round_money(Decimal(calc.fair_quote) / qty_dec)
                )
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
                    ) VALUES (?, ?, ?, ?, ?, 'markup', ?, ?, ?, '0.00', '0.00', '0.00', ?, ?, '0.00', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', ?, ?, ?)
                    """,
                    (
                        ce_id,
                        ctx.group_id,
                        order_id,
                        next_ver,
                        qty,
                        calc.markup_percent,
                        calc.material_cost,
                        calc.total_labour_cost,
                        calc.overhead_cost,
                        calc.overhead_cost,
                        calc.total_cost,
                        cost_per_unit,
                        calc.total_cost,
                        calc.fair_quote,
                        price_per_unit,
                        calc.projected_group_profit,
                        calc.markup_percent,
                        calc.profit_margin_percent,
                        calc.buyer_offer,
                        "below_target" if calc.buyer_offer_warning else ("above_target" if calc.buyer_offer else None),
                        1 if calc.min_wage_compliant else 0,
                        hashlib.sha256(f"{order_id}:{next_ver}:{calc.total_cost}".encode("utf-8")).hexdigest()[:16],
                        json.dumps(calc.to_dict()),
                        now,
                    ),
                )
                next_status = "costing" if order.status == "intake" else order.status
                self._conn.execute(
                    """
                    UPDATE orders
                    SET status = ?, fair_wage_floor_per_unit = ?,
                        estimated_margin_pct = ?, piece_rate = ?,
                        material_cost_per_unit = ?, total_cost = ?,
                        fair_quote = ?, projected_group_profit = ?,
                        leader_coordination_fee = ?, qc_inspection_fee = ?,
                        updated_at = ?
                    WHERE id = ? AND group_id = ?
                    """,
                    (
                        next_status,
                        cost_per_unit,
                        calc.profit_margin_percent,
                        calc.piece_rate,
                        calc.material_cost_per_unit,
                        calc.total_cost,
                        calc.fair_quote,
                        calc.projected_group_profit,
                        calc.leader_coordination_fee,
                        calc.qc_inspection_fee,
                        now,
                        order_id,
                        ctx.group_id,
                    ),
                )
                self._recompute_order_payouts_locked(order_id, ctx.group_id)
                self._conn.commit()

        return SimpleCostingResponse(order_id=order_id, **calc.to_dict())

    def get_order_member_quality(
        self,
        order_id: str,
        *,
        group_id: str,
        stage: str = "before_dispatch",
        exact_stage: bool = False,
        caller_role: str = "leader",
    ) -> OrderMemberQualityResponse | None:
        """Return dynamic linked members, unit metrics, and (for Leaders) 3-tier quality payouts."""
        with self._lock:
            order = self.get_order(order_id, group_id=group_id)
            if not order:
                return None

            hide_financials = caller_role != "leader"
            piece_rate, mat_unit, proj_profit = self._resolve_order_cost_metrics_locked(order)
            linked = self._get_order_linked_members_locked(order_id, group_id)

            all_insp_rows = self._conn.execute(
                """
                SELECT * FROM member_quality_inspections
                WHERE order_id = ? AND group_id = ?
                ORDER BY updated_at DESC
                """,
                (order_id, group_id),
            ).fetchall()

            stage_insp: dict[str, sqlite3.Row] = {}
            fallback_insp: dict[str, sqlite3.Row] = {}
            for ir in all_insp_rows:
                mid = str(ir["member_id"])
                if str(ir["stage"]) == stage and mid not in stage_insp:
                    stage_insp[mid] = ir
                if mid not in fallback_insp:
                    fallback_insp[mid] = ir

            member_items: list[MemberQualityInspectionItem] = []
            member_rows: list[MemberQualitySummaryRow] = []

            sum_assigned = 0
            sum_grade_a = 0
            sum_rework = 0
            sum_rejected = 0
            sum_uninspected = 0
            sum_grade_a_pay = Decimal("0.00")
            sum_rework_held = Decimal("0.00")
            sum_rejected_stipend = Decimal("0.00")
            sum_member_payout_now = Decimal("0.00")
            sum_rejected_mat_loss = Decimal("0.00")

            for mem in linked:
                mid = str(mem["member_id"])
                assigned_qty = int(mem["assigned_qty"])
                row = stage_insp.get(mid) if exact_stage else (stage_insp.get(mid) or fallback_insp.get(mid))

                ga = int(row["grade_a_qty"]) if row is not None else 0
                rw = int(row["rework_qty"]) if row is not None else 0
                rj = int(row["rejected_qty"]) if row is not None else 0
                eff_assigned = max(assigned_qty, ga + rw + rj)
                checklist_res = (
                    json.loads(str(row["checklist_results_json"] or "[]"))
                    if row is not None
                    else [c.model_dump() for c in order.qualityChecklist]
                )
                defect_tags = (
                    json.loads(str(row["defect_tags_json"] or "[]"))
                    if row is not None
                    else []
                )
                severity_val = str(row["severity"]) if row is not None else "minor"
                if severity_val not in {"minor", "major", "critical"}:
                    severity_val = "minor"

                calc = calculate_member_quality_payout(
                    assigned_qty=eff_assigned,
                    grade_a_qty=ga,
                    rework_qty=rw,
                    rejected_qty=rj,
                    piece_rate=piece_rate,
                    material_cost_per_unit=mat_unit,
                )
                row_status: str = (
                    "needs_rework"
                    if calc.rework_qty > 0
                    else ("passed" if calc.uninspected_qty == 0 and calc.grade_a_qty > 0 else "pending")
                )

                if hide_financials:
                    payout_model = MemberQualityPayoutBreakdown(
                        assigned_qty=calc.assigned_qty,
                        grade_a_qty=calc.grade_a_qty,
                        rework_qty=calc.rework_qty,
                        rejected_qty=calc.rejected_qty,
                        uninspected_qty=calc.uninspected_qty,
                        rejection_allowance_cap=calc.rejection_allowance_cap,
                        stipend_eligible_rejected=calc.stipend_eligible_rejected,
                        uncapped_excess_rejected=calc.uncapped_excess_rejected,
                    )
                else:
                    payout_model = MemberQualityPayoutBreakdown(**calc.to_dict())

                member_items.append(
                    MemberQualityInspectionItem(
                        member_id=mid,
                        member_name=str(mem["member_name"]),
                        role=str(mem["role"]),
                        task_name=str(mem["task_name"]),
                        stage=str(row["stage"]) if row is not None else stage,
                        assigned_qty=calc.assigned_qty,
                        grade_a_qty=calc.grade_a_qty,
                        rework_qty=calc.rework_qty,
                        rejected_qty=calc.rejected_qty,
                        uninspected_qty=calc.uninspected_qty,
                        checklist_results=checklist_res,
                        defect_tags=defect_tags,
                        severity=severity_val,  # type: ignore[arg-type]
                        notes=str(row["notes"]) if row is not None and row["notes"] else None,
                        inspector_name=(
                            str(row["inspector_name"])
                            if row is not None and row["inspector_name"]
                            else None
                        ),
                        updated_at=str(row["updated_at"]) if row is not None else None,
                        payout=payout_model,
                    )
                )
                member_rows.append(
                    MemberQualitySummaryRow(
                        member_id=mid,
                        member_name=str(mem["member_name"]),
                        task_name=str(mem["task_name"]),
                        status=row_status,  # type: ignore[arg-type]
                        assigned_qty=calc.assigned_qty,
                        grade_a_qty=calc.grade_a_qty,
                        rework_qty=calc.rework_qty,
                        rejected_qty=calc.rejected_qty,
                        uninspected_qty=calc.uninspected_qty,
                        grade_a_pay=None if hide_financials else calc.grade_a_pay,
                        rework_held_potential=None if hide_financials else calc.rework_held_potential,
                        rejection_allowance_cap=calc.rejection_allowance_cap,
                        stipend_eligible_rejected=calc.stipend_eligible_rejected,
                        uncapped_excess_rejected=calc.uncapped_excess_rejected,
                        rejected_stipend_pay=None if hide_financials else calc.rejected_stipend_pay,
                        total_payable_now=None if hide_financials else calc.total_payable_now,
                        rejected_material_loss=None if hide_financials else calc.rejected_material_loss,
                    )
                )

                sum_assigned += calc.assigned_qty
                sum_grade_a += calc.grade_a_qty
                sum_rework += calc.rework_qty
                sum_rejected += calc.rejected_qty
                sum_uninspected += calc.uninspected_qty
                sum_grade_a_pay += Decimal(calc.grade_a_pay)
                sum_rework_held += Decimal(calc.rework_held_potential)
                sum_rejected_stipend += Decimal(calc.rejected_stipend_pay)
                sum_member_payout_now += Decimal(calc.total_payable_now)
                sum_rejected_mat_loss += Decimal(calc.rejected_material_loss)

            sum_inspected = sum_grade_a + sum_rework + sum_rejected
            if sum_assigned > 0:
                rej_pct_dec = (
                    (Decimal(sum_rejected) * Decimal("100")) / Decimal(sum_assigned)
                ).quantize(Decimal("0.1"), rounding=ROUND_HALF_UP)
                pass_pct_dec = (
                    (Decimal(sum_grade_a) * Decimal("100")) / Decimal(sum_assigned)
                ).quantize(Decimal("0.1"), rounding=ROUND_HALF_UP)
            else:
                rej_pct_dec = Decimal("0.0")
                pass_pct_dec = Decimal("0.0")

            proj_dec = round_money(Decimal(proj_profit))
            total_rejection_impact = round_money(sum_rejected_mat_loss + sum_rejected_stipend)
            adjusted_profit = round_money(proj_dec - total_rejection_impact)

            overall = OverallQualitySummary(
                total_assigned=sum_assigned,
                total_inspected=sum_inspected,
                total_grade_a=sum_grade_a,
                total_rework=sum_rework,
                total_rejected=sum_rejected,
                total_uninspected=sum_uninspected,
                batch_quality_pass_pct=f"{pass_pct_dec}",
                rejection_rate_pct=f"{rej_pct_dec}",
                rejection_rate_percent=f"{rej_pct_dec}",
                total_grade_a_pay=None if hide_financials else format_inr(sum_grade_a_pay),
                total_rework_held=None if hide_financials else format_inr(sum_rework_held),
                total_rejected_stipend=None if hide_financials else format_inr(sum_rejected_stipend),
                total_member_payout_now=None if hide_financials else format_inr(sum_member_payout_now),
                total_rejected_material_loss=None if hide_financials else format_inr(sum_rejected_mat_loss),
                total_rejection_impact=None if hide_financials else format_inr(total_rejection_impact),
                projected_group_profit=None if hide_financials else format_inr(proj_dec),
                adjusted_group_profit=None if hide_financials else format_inr(adjusted_profit),
                revised_group_profit=None if hide_financials else format_inr(adjusted_profit),
                member_rows=member_rows,
            )

            return OrderMemberQualityResponse(
                order_id=order.id,
                order_title=order.title,
                unit=order.unit,
                stage=stage,
                piece_rate=None if hide_financials else piece_rate,
                material_cost_per_unit=None if hide_financials else mat_unit,
                projected_group_profit=None if hide_financials else format_inr(proj_dec),
                quality_passed=order.qualityPassed,
                overall_summary=overall,
                member_inspections=member_items,
            )

    def upsert_member_quality_inspection(
        self,
        order_id: str,
        member_id: str,
        payload: MemberQualityUpdateInput,
        *,
        ctx: RequestContext,
    ) -> OrderMemberQualityResponse | None:
        """Persist member-wise 3-tier quality counts and sync order/payout summaries."""
        if ctx.role == "member":
            raise RolePermissionError(
                "Only a quality checker or SHG leader can save member inspections."
            )
        with self._lock:
            order = self.get_order(order_id, group_id=ctx.group_id)
            if not order:
                return None

            linked = self._get_order_linked_members_locked(order_id, ctx.group_id)
            target_member = next(
                (m for m in linked if str(m["member_id"]) == member_id), None
            )
            if target_member is None:
                raise DomainValidationError(
                    "Member is not assigned or linked to this order."
                )

            assigned_qty = max(
                int(target_member["assigned_qty"]),
                int(target_member["logged_qty"]),
            )
            ga = payload.resolved_grade_a
            rw = payload.resolved_rework
            rj = payload.resolved_rejected
            piece_rate, mat_unit, _ = self._resolve_order_cost_metrics_locked(order)

            calc = calculate_member_quality_payout(
                assigned_qty=assigned_qty,
                grade_a_qty=ga,
                rework_qty=rw,
                rejected_qty=rj,
                piece_rate=piece_rate,
                material_cost_per_unit=mat_unit,
            )

            now = _utc_now()
            prev_row = self._conn.execute(
                """
                SELECT rejected_qty
                FROM member_quality_inspections
                WHERE group_id = ? AND order_id = ? AND member_id = ? AND stage = ?
                """,
                (ctx.group_id, order_id, member_id, payload.stage),
            ).fetchone()
            prev_rejected = int(prev_row["rejected_qty"] or 0) if prev_row else 0
            insp_id = str(uuid.uuid4())
            self._conn.execute(
                """
                INSERT INTO member_quality_inspections (
                    id, group_id, order_id, member_id, stage, assigned_qty,
                    grade_a_qty, rework_qty, rejected_qty, checklist_results_json,
                    defect_tags_json, severity, notes, inspector_name, updated_by, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(group_id, order_id, member_id, stage) DO UPDATE SET
                    assigned_qty = excluded.assigned_qty,
                    grade_a_qty = excluded.grade_a_qty,
                    rework_qty = excluded.rework_qty,
                    rejected_qty = excluded.rejected_qty,
                    checklist_results_json = excluded.checklist_results_json,
                    defect_tags_json = excluded.defect_tags_json,
                    severity = excluded.severity,
                    notes = excluded.notes,
                    inspector_name = excluded.inspector_name,
                    updated_by = excluded.updated_by,
                    updated_at = excluded.updated_at
                """,
                (
                    insp_id,
                    ctx.group_id,
                    order_id,
                    member_id,
                    payload.stage,
                    assigned_qty,
                    calc.grade_a_qty,
                    calc.rework_qty,
                    calc.rejected_qty,
                    json.dumps(payload.resolved_checklist_results),
                    json.dumps(payload.resolved_defect_tags),
                    payload.severity,
                    payload.notes,
                    payload.resolved_inspector_name,
                    ctx.user_id,
                    now,
                ),
            )
            delta_rejected = max(0, calc.rejected_qty - prev_rejected)
            if delta_rejected > 0:
                self._deduct_order_material_stock_locked(
                    order_id=order_id,
                    group_id=ctx.group_id,
                    units_delta=delta_rejected,
                    total_order_qty=order.quantity,
                    now=now,
                )

            # Sync summary quality_checks / orders.quality_passed across all linked members
            agg_rows = self._conn.execute(
                """
                SELECT member_id, stage, grade_a_qty, rework_qty, rejected_qty
                FROM member_quality_inspections
                WHERE order_id = ? AND group_id = ?
                ORDER BY CASE WHEN stage = ? THEN 0 ELSE 1 END, updated_at DESC
                """,
                (order_id, ctx.group_id, payload.stage),
            ).fetchall()
            latest_by_mem: dict[str, sqlite3.Row] = {}
            for ar in agg_rows:
                mid_k = str(ar["member_id"])
                if mid_k not in latest_by_mem:
                    latest_by_mem[mid_k] = ar

            tot_assigned = sum(max(int(m["assigned_qty"]), int(m["logged_qty"])) for m in linked)
            tot_ga = sum(int(latest_by_mem[str(m["member_id"])]["grade_a_qty"]) for m in linked if str(m["member_id"]) in latest_by_mem)
            tot_rw = sum(int(latest_by_mem[str(m["member_id"])]["rework_qty"]) for m in linked if str(m["member_id"]) in latest_by_mem)
            tot_rj = sum(int(latest_by_mem[str(m["member_id"])]["rejected_qty"]) for m in linked if str(m["member_id"]) in latest_by_mem)

            quality_passed = (
                tot_assigned > 0
                and tot_ga > 0
                and tot_rw == 0
                and (tot_ga + tot_rj) >= tot_assigned
            )
            self._conn.execute(
                "UPDATE orders SET quality_passed = ?, updated_at = ? WHERE id = ? AND group_id = ?",
                (1 if quality_passed else 0, now, order_id, ctx.group_id),
            )
            self._recompute_order_payouts_locked(order_id, ctx.group_id)
            self._write_audit_event(
                group_id=ctx.group_id,
                entity_type="member_quality_inspection",
                entity_id=f"{order_id}:{member_id}",
                action="member_quality_updated",
                actor_id=ctx.user_id,
                actor_role=ctx.role,
                details={
                    "orderId": order_id,
                    "memberId": member_id,
                    "stage": payload.stage,
                    "gradeAQty": calc.grade_a_qty,
                    "reworkQty": calc.rework_qty,
                    "rejectedQty": calc.rejected_qty,
                    "totalPayableNow": calc.total_payable_now,
                    "qualityPassed": quality_passed,
                },
                timestamp=now,
            )
            self._conn.commit()

        return self.get_order_member_quality(
            order_id,
            group_id=ctx.group_id,
            stage=payload.stage,
            exact_stage=True,
            caller_role=ctx.role,
        )

    def execute_idempotent(
        self,
        idempotency_key: str | None,
        *,
        group_id: str,
        method: str,
        path: str,
        status_code: int,
        model_cls: type[Any],
        fn: Any,
    ) -> Any:
        """Execute `fn()` at most once per `Idempotency-Key` + endpoint across retries."""
        cleaned_key = (idempotency_key or "").strip()
        if not cleaned_key:
            return fn()

        norm_method = method.upper().strip()
        norm_path = path.strip()
        with self._lock:
            existing = self._conn.execute(
                """
                SELECT group_id, method, path, response_json
                FROM http_idempotency_records
                WHERE idempotency_key = ?
                """,
                (cleaned_key,),
            ).fetchone()
            if existing is not None:
                if str(existing["group_id"]) != group_id:
                    raise CrossGroupAccessError(
                        "Idempotency-Key belongs to another SHG group."
                    )
                if str(existing["method"]) != norm_method or str(existing["path"]) != norm_path:
                    raise DomainValidationError(
                        "Idempotency-Key was already used for a different action."
                    )
                return model_cls.model_validate_json(str(existing["response_json"]))

            result = fn()
            if result is None:
                return None
            payload_json = (
                result.model_dump_json()
                if hasattr(result, "model_dump_json")
                else json.dumps(result)
            )
            self._conn.execute(
                """
                INSERT INTO http_idempotency_records (
                    idempotency_key, group_id, method, path, status_code, response_json, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    cleaned_key,
                    group_id,
                    norm_method,
                    norm_path,
                    status_code,
                    payload_json,
                    _utc_now(),
                ),
            )
            self._conn.commit()
            return result

    def save_rag_document(
        self,
        *,
        doc_id: str,
        group_id: str | None,
        title: str,
        doc_type: str,
        language: str,
        content: str,
        metadata: dict[str, Any] | None = None,
    ) -> str:
        created_at = _utc_now()
        with self._lock:
            self._conn.execute(
                """
                INSERT OR REPLACE INTO rag_documents (
                    doc_id, group_id, title, doc_type, language, content, metadata_json, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    doc_id,
                    group_id,
                    title,
                    doc_type,
                    language,
                    content,
                    json.dumps(metadata or {}),
                    created_at,
                ),
            )
            self._conn.commit()
        return created_at

    def list_rag_documents(self, *, group_id: str | None = None) -> list[dict[str, Any]]:
        with self._lock:
            if group_id:
                rows = self._conn.execute(
                    """
                    SELECT doc_id, group_id, title, doc_type, language, content, metadata_json, created_at
                    FROM rag_documents
                    WHERE group_id IS NULL OR group_id = ?
                    ORDER BY created_at DESC
                    """,
                    (group_id,),
                ).fetchall()
            else:
                rows = self._conn.execute(
                    """
                    SELECT doc_id, group_id, title, doc_type, language, content, metadata_json, created_at
                    FROM rag_documents
                    ORDER BY created_at DESC
                    """
                ).fetchall()
        out: list[dict[str, Any]] = []
        for row in rows:
            try:
                meta = json.loads(str(row["metadata_json"] or "{}"))
            except Exception:
                meta = {}
            out.append(
                {
                    "docId": str(row["doc_id"]),
                    "groupId": str(row["group_id"]) if row["group_id"] else None,
                    "title": str(row["title"]),
                    "docType": str(row["doc_type"]),
                    "language": str(row["language"]),
                    "content": str(row["content"]),
                    "metadata": meta,
                    "createdAt": str(row["created_at"]),
                }
            )
        return out

    def _deduct_order_material_stock_locked(
        self,
        *,
        order_id: str,
        group_id: str,
        units_delta: int,
        total_order_qty: int,
        now: str,
    ) -> None:
        if units_delta <= 0:
            return
        stock_rows = self._conn.execute(
            "SELECT id, purchased_qty, consumed_qty FROM material_stock WHERE order_id = ? AND group_id = ?",
            (order_id, group_id),
        ).fetchall()
        for sr in stock_rows:
            purchased = max(0.0, float(sr["purchased_qty"] or 0.0))
            consumed = max(0.0, float(sr["consumed_qty"] or 0.0))
            if consumed >= purchased:
                continue
            delta = round(purchased * (units_delta / max(1, total_order_qty)), 2)
            if delta > 0:
                new_consumed = min(purchased, round(consumed + delta, 2))
                self._conn.execute(
                    "UPDATE material_stock SET consumed_qty = ?, updated_at = ? WHERE id = ? AND group_id = ?",
                    (str(new_consumed), now, sr["id"], group_id),
                )

    def _row_to_work_offer(self, r: sqlite3.Row) -> WorkOfferRecord:
        return WorkOfferRecord(
            id=str(r["id"]),
            groupId=str(r["group_id"]),
            orderId=str(r["order_id"]),
            orderCode=str(r["order_code"]),
            memberId=str(r["member_id"]),
            memberName=str(r["member_name"] or ""),
            status=str(r["status"]),  # type: ignore[arg-type]
            committedUnits=int(r["committed_units"] or 0),
            unitLabel=str(r["unit_label"] or "units"),
            respondedAt=str(r["responded_at"]),
            updatedAt=str(r["updated_at"]),
        )

    def list_work_offers(
        self,
        *,
        group_id: str,
        order_id: str | None = None,
        ctx: RequestContext,
    ) -> list[WorkOfferRecord]:
        with self._lock:
            clauses = ["group_id = ?"]
            params: list[Any] = [group_id]
            if order_id:
                clauses.append("order_id = ?")
                params.append(order_id)
            if ctx.role == "member":
                clauses.append("member_id = ?")
                params.append(ctx.user_id)
            where_sql = " AND ".join(clauses)
            rows = self._conn.execute(
                f"""
                SELECT * FROM work_offers
                WHERE {where_sql}
                ORDER BY updated_at DESC
                """,
                tuple(params),
            ).fetchall()
        return [self._row_to_work_offer(r) for r in rows]

    def respond_to_work_offer(
        self,
        order_id: str,
        payload: WorkOfferRespondInput,
        *,
        ctx: RequestContext,
        idempotency_key: str | None = None,
    ) -> WorkOfferRecord | None:
        if ctx.role not in {"leader", "member"}:
            raise RolePermissionError("Quality checkers cannot commit to production work offers.")
        with self._lock:
            order = self.get_order(order_id, group_id=ctx.group_id)
            if not order:
                return None
            if order.status == "completed":
                raise DomainValidationError(
                    "Cannot respond to work offers for a completed order."
                )

            target_member_id = payload.memberId or ctx.user_id
            if target_member_id != ctx.user_id and ctx.role != "leader":
                raise RolePermissionError(
                    "Only the SHG leader may submit a work-offer commitment on behalf of another member."
                )
            mem_row = self._conn.execute(
                "SELECT id, name FROM members WHERE id = ? AND group_id = ?",
                (target_member_id, ctx.group_id),
            ).fetchone()
            if not mem_row:
                raise DomainValidationError(
                    "Member does not belong to this SHG group."
                )
            if payload.status == "accepted" and payload.committedUnits > order.quantity:
                raise DomainValidationError(
                    f"Committed units ({payload.committedUnits}) cannot exceed order quantity ({order.quantity})."
                )

            now = _utc_now()
            offer_id = str(uuid.uuid4())
            committed = payload.committedUnits if payload.status == "accepted" else 0
            member_name = str(mem_row["name"] or "SHG Member")
            self._conn.execute(
                """
                INSERT INTO work_offers (
                    id, group_id, order_id, order_code, member_id, member_name,
                    status, committed_units, unit_label, idempotency_key, responded_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(group_id, order_id, member_id) DO UPDATE SET
                    member_name = excluded.member_name,
                    status = excluded.status,
                    committed_units = excluded.committed_units,
                    unit_label = excluded.unit_label,
                    idempotency_key = COALESCE(excluded.idempotency_key, work_offers.idempotency_key),
                    responded_at = excluded.responded_at,
                    updated_at = excluded.updated_at
                """,
                (
                    offer_id,
                    ctx.group_id,
                    order_id,
                    order.code,
                    target_member_id,
                    member_name,
                    payload.status,
                    committed,
                    payload.unitLabel,
                    idempotency_key,
                    now,
                    now,
                ),
            )
            saved = self._conn.execute(
                """
                SELECT * FROM work_offers
                WHERE group_id = ? AND order_id = ? AND member_id = ?
                """,
                (ctx.group_id, order_id, target_member_id),
            ).fetchone()
            self._write_audit_event(
                group_id=ctx.group_id,
                entity_type="work_offer",
                entity_id=str(saved["id"]) if saved else offer_id,
                action="work_offer_responded",
                actor_id=ctx.user_id,
                actor_role=ctx.role,
                details={
                    "orderId": order_id,
                    "memberId": target_member_id,
                    "status": payload.status,
                    "committedUnits": committed,
                },
                timestamp=now,
            )
            self._conn.commit()
        assert saved is not None
        return self._row_to_work_offer(saved)

    def acquire_scheduler_lease(
        self,
        *,
        group_id: str,
        lease_key: str,
        owner_id: str,
        ttl_seconds: int = 120,
    ) -> bool:
        """Acquire or renew an expiring distributed lease stored in agent_memory."""
        with self._lock:
            now_dt = datetime.now(timezone.utc)
            now = now_dt.isoformat().replace("+00:00", "Z")
            expires_dt = now_dt + timedelta(seconds=max(5, int(ttl_seconds)))
            expires_at = expires_dt.isoformat().replace("+00:00", "Z")
            row = self._conn.execute(
                """
                SELECT memory_value_json
                FROM agent_memory
                WHERE group_id = ? AND memory_key = ?
                """,
                (group_id, lease_key),
            ).fetchone()
            if row and row["memory_value_json"]:
                try:
                    data = json.loads(str(row["memory_value_json"]))
                except Exception:
                    data = {}
                existing_owner = str(data.get("owner") or "")
                existing_exp = str(data.get("expiresAt") or "")
                if existing_exp and existing_owner and existing_owner != owner_id:
                    try:
                        exp_dt = datetime.fromisoformat(existing_exp.replace("Z", "+00:00"))
                        if exp_dt > now_dt:
                            return False
                    except ValueError:
                        pass
            self._conn.execute(
                """
                INSERT INTO agent_memory (id, group_id, memory_key, memory_value_json, updated_at)
                VALUES (?, ?, ?, ?, ?)
                ON CONFLICT(group_id, memory_key) DO UPDATE SET
                    memory_value_json = excluded.memory_value_json,
                    updated_at = excluded.updated_at
                """,
                (
                    str(uuid.uuid4()),
                    group_id,
                    lease_key,
                    json.dumps({"owner": owner_id, "expiresAt": expires_at, "acquiredAt": now}),
                    now,
                ),
            )
            self._conn.commit()
            return True

    @staticmethod
    def _ist_date_str(iso_ts: str | None) -> str:
        raw = (iso_ts or "").strip()
        if not raw:
            return datetime.now(timezone(timedelta(hours=5, minutes=30))).date().isoformat()
        try:
            dt = datetime.fromisoformat(raw.replace("Z", "+00:00"))
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=timezone.utc)
            ist_dt = dt.astimezone(timezone(timedelta(hours=5, minutes=30)))
            return ist_dt.date().isoformat()
        except ValueError:
            return raw[:10] if len(raw) >= 10 else datetime.now(timezone.utc).date().isoformat()

    @staticmethod
    def _matches_year_month(date_str: str, year: int | None, month: int | None) -> bool:
        if len(date_str) < 10:
            return False
        if year is not None and not date_str.startswith(f"{year:04d}-"):
            return False
        if month is not None:
            try:
                if int(date_str[5:7]) != month:
                    return False
            except ValueError:
                return False
        return True

    def _compute_member_progress_locked(
        self,
        *,
        member_row: Any,
        group_id: str,
        orders: list[Order],
        order_summaries: dict[str, OrderPayoutSummary],
        year: int | None,
        month: int | None,
        all_years_acc: set[int],
    ) -> tuple[
        ProgressSummaryCards,
        list[ProgressHeatmapDay],
        list[ProgressWorkHistoryItem],
        list[ProgressPaymentHistoryItem],
    ]:
        target_id = str(member_row["id"])
        order_by_id = {o.id: o for o in orders}

        wl_rows = self._conn.execute(
            """
            SELECT * FROM work_logs
            WHERE group_id = ? AND member_id = ?
            ORDER BY created_at DESC
            """,
            (group_id, target_id),
        ).fetchall()

        wl_qc_rows = self._conn.execute(
            """
            SELECT work_log_id,
                   COALESCE(SUM(accepted_quantity), 0) AS acc,
                   COALESCE(SUM(rework_quantity), 0) AS rew,
                   COALESCE(SUM(rejected_quantity), 0) AS rej
            FROM quality_checks
            WHERE group_id = ? AND work_log_id IS NOT NULL
            GROUP BY work_log_id
            """,
            (group_id,),
        ).fetchall()
        qc_by_wl: dict[str, tuple[int, int, int]] = {
            str(r["work_log_id"]): (int(r["acc"] or 0), int(r["rew"] or 0), int(r["rej"] or 0))
            for r in wl_qc_rows
        }

        payout_item_rows = self._conn.execute(
            """
            SELECT order_id, status, updated_at
            FROM payout_items
            WHERE group_id = ? AND member_id = ?
            """,
            (group_id, target_id),
        ).fetchall()
        payout_item_by_order: dict[str, tuple[str, str]] = {
            str(r["order_id"]): (str(r["status"] or "pending"), str(r["updated_at"] or ""))
            for r in payout_item_rows
        }

        wl_by_order: dict[str, list[Any]] = {}
        for r in wl_rows:
            wl_by_order.setdefault(str(r["order_id"]), []).append(r)

        per_order_approved: dict[str, bool] = {}
        per_order_member_item: dict[str, PayoutMemberItem | None] = {}
        per_order_fee_item: dict[str, PayoutFeeItem | None] = {}
        per_order_date: dict[str, str] = {}

        for ord_obj in orders:
            summary = order_summaries.get(ord_obj.id)
            if not summary:
                continue
            mem_item = next((m for m in summary.members if m.memberId == target_id), None)
            fee_item: PayoutFeeItem | None = None
            if summary.leaderFeeItem and summary.leaderFeeItem.recipientId == target_id:
                fee_item = summary.leaderFeeItem
            elif summary.qcFeeItem and summary.qcFeeItem.recipientId == target_id:
                fee_item = summary.qcFeeItem

            if not mem_item and not fee_item:
                continue

            pi_status, pi_updated = payout_item_by_order.get(ord_obj.id, ("pending", ""))
            is_approved = bool(ord_obj.quorumApproved or pi_status == "approved")
            per_order_approved[ord_obj.id] = is_approved
            per_order_member_item[ord_obj.id] = mem_item
            per_order_fee_item[ord_obj.id] = fee_item

            settle_ts = (
                (fee_item.confirmedAt or fee_item.paidAt)
                if fee_item
                else (mem_item.confirmedAt or mem_item.paidAt if mem_item else None)
            )
            order_logs = wl_by_order.get(ord_obj.id, [])
            latest_log_ts = str(order_logs[0]["created_at"]) if order_logs else None
            eff_date = self._ist_date_str(
                settle_ts or pi_updated or latest_log_ts or ord_obj.updatedAt or ord_obj.createdAt
            )
            per_order_date[ord_obj.id] = eff_date
            try:
                all_years_acc.add(int(eff_date[:4]))
            except ValueError:
                pass

        for r in wl_rows:
            d_str = self._ist_date_str(str(r["created_at"]))
            try:
                all_years_acc.add(int(d_str[:4]))
            except ValueError:
                pass

        effective_year = year
        if month is not None and effective_year is None:
            effective_year = (
                max(all_years_acc)
                if all_years_acc
                else datetime.now(timezone(timedelta(hours=5, minutes=30))).year
            )

        # Allocate per-log quality & earnings proportionally to order outcomes
        work_history: list[ProgressWorkHistoryItem] = []
        heatmap_buckets: dict[str, dict[str, Any]] = {}
        total_work_completed = 0
        total_accepted_units = 0

        for ord_obj in orders:
            logs_for_ord = wl_by_order.get(ord_obj.id, [])
            if not logs_for_ord:
                continue
            mem_item = per_order_member_item.get(ord_obj.id)
            is_approved = per_order_approved.get(ord_obj.id, False)
            ord_logged_total = max(
                1,
                sum(int(lr["units_completed"] or 0) for lr in logs_for_ord),
            )
            ord_net_total = (
                Decimal(mem_item.totalPayableNow or mem_item.netAmount or "0.00")
                if mem_item
                else Decimal("0.00")
            )
            ord_acc_total = int(mem_item.acceptedQuantity) if mem_item else 0
            ord_rew_total = int(mem_item.reworkQuantity) if mem_item else 0
            ord_rej_total = int(mem_item.rejectedQuantity) if mem_item else 0

            product_name = (
                ord_obj.items[0].productName if ord_obj.items else ord_obj.title
            )
            piece_rate_dec = Decimal(
                (mem_item.pieceRate if mem_item else None)
                or ord_obj.laborRatePerUnit
                or ord_obj.pieceRate
                or "0.00"
            )

            for lr in logs_for_ord:
                wl_id = str(lr["id"])
                wl_units = max(0, int(lr["units_completed"] or 0))
                d_str = self._ist_date_str(str(lr["created_at"]))

                if wl_id in qc_by_wl:
                    acc_q, rew_q, rej_q = qc_by_wl[wl_id]
                else:
                    ratio = Decimal(wl_units) / Decimal(ord_logged_total)
                    acc_q = min(wl_units, int((Decimal(ord_acc_total) * ratio).to_integral_value(rounding=ROUND_HALF_UP)))
                    rew_q = min(max(0, wl_units - acc_q), int((Decimal(ord_rew_total) * ratio).to_integral_value(rounding=ROUND_HALF_UP)))
                    rej_q = min(max(0, wl_units - acc_q - rew_q), int((Decimal(ord_rej_total) * ratio).to_integral_value(rounding=ROUND_HALF_UP)))

                if ord_net_total > Decimal("0.00"):
                    log_earn_dec = round_money(
                        ord_net_total * (Decimal(wl_units) / Decimal(ord_logged_total))
                    )
                else:
                    log_earn_dec = round_money(Decimal(acc_q) * piece_rate_dec)

                if rej_q > 0 and acc_q == 0 and rew_q == 0:
                    q_status: str = "rejected"
                elif rew_q > 0:
                    q_status = "rework_pending"
                elif ord_obj.qualityPassed or (acc_q > 0 and acc_q + rej_q >= wl_units):
                    q_status = "approved"
                elif acc_q > 0:
                    q_status = "approved"
                else:
                    q_status = "pending_check"

                if self._matches_year_month(d_str, effective_year, month):
                    total_work_completed += wl_units
                    total_accepted_units += acc_q
                    work_history.append(
                        ProgressWorkHistoryItem(
                            id=wl_id,
                            orderId=ord_obj.id,
                            orderCode=ord_obj.code,
                            orderTitle=ord_obj.title,
                            productName=product_name,
                            category=ord_obj.categoryLabel or ord_obj.category,
                            date=d_str,
                            createdAt=str(lr["created_at"]),
                            loggedQuantity=wl_units,
                            acceptedQuantity=acc_q,
                            reworkQuantity=rew_q,
                            rejectedQuantity=rej_q,
                            unitLabel=str(lr["unit"] or ord_obj.unit or "units"),
                            qualityStatus=q_status,  # type: ignore[arg-type]
                            estimatedEarnings=format_inr(log_earn_dec),
                            payoutApproved=is_approved,
                        )
                    )

                    bucket = heatmap_buckets.setdefault(
                        d_str,
                        {
                            "units": 0,
                            "accepted": 0,
                            "earnings": Decimal("0.00"),
                            "approved_earnings": Decimal("0.00"),
                            "tasks": [],
                        },
                    )
                    bucket["units"] += wl_units
                    bucket["accepted"] += acc_q
                    bucket["earnings"] += log_earn_dec
                    if is_approved:
                        bucket["approved_earnings"] += log_earn_dec
                    bucket["tasks"].append(
                        ProgressDayTaskDetail(
                            orderId=ord_obj.id,
                            orderCode=ord_obj.code,
                            orderTitle=ord_obj.title,
                            productName=product_name,
                            unitsCompleted=wl_units,
                            acceptedQuantity=acc_q,
                            unitLabel=str(lr["unit"] or ord_obj.unit or "units"),
                            earnings=format_inr(log_earn_dec),
                            approved=is_approved,
                        )
                    )

        work_history.sort(key=lambda item: item.createdAt, reverse=True)

        # Approved Earnings vs Verified Payments vs Payment History
        approved_earnings_dec = Decimal("0.00")
        unapproved_est_dec = Decimal("0.00")
        verified_paid_dec = Decimal("0.00")
        payment_history: list[ProgressPaymentHistoryItem] = []

        for ord_id, eff_date in per_order_date.items():
            ord_obj = order_by_id[ord_id]
            if not self._matches_year_month(eff_date, effective_year, month):
                continue
            mem_item = per_order_member_item.get(ord_id)
            fee_item = per_order_fee_item.get(ord_id)
            is_approved = per_order_approved.get(ord_id, False)

            # Use fee_item if leader/checker fee item applies without double-counting leader production
            if fee_item is not None and (
                fee_item.recipientRole == "leader"
                or mem_item is None
            ):
                amount_dec = round_money(Decimal(fee_item.amount or "0.00"))
                if fee_item.recipientRole == "quality_checker" and mem_item is not None:
                    amount_dec = round_money(
                        amount_dec + Decimal(mem_item.totalPayableNow or mem_item.netAmount or "0.00")
                    )
                s_status = fee_item.settlementStatus
                pmode = fee_item.paymentMode
                upi_id = fee_item.upiId
                utr = fee_item.utrReference
                paid_at = fee_item.paidAt
                conf_at = fee_item.confirmedAt
            elif mem_item is not None:
                amount_dec = round_money(
                    Decimal(mem_item.totalPayableNow or mem_item.netAmount or "0.00")
                )
                s_status = mem_item.settlementStatus
                pmode = mem_item.paymentMode
                upi_id = mem_item.upiId
                utr = mem_item.utrReference
                paid_at = mem_item.paidAt
                conf_at = mem_item.confirmedAt
            else:
                continue

            if is_approved:
                approved_earnings_dec += amount_dec
                if s_status == "verified_paid":
                    verified_paid_dec += amount_dec
                    tx_status: str = "verified_paid"
                elif s_status == "awaiting_cash_confirm":
                    tx_status = "awaiting_cash_confirm"
                else:
                    tx_status = "pending"
            else:
                unapproved_est_dec += amount_dec
                tx_status = "awaiting_group_approval"

            payment_history.append(
                ProgressPaymentHistoryItem(
                    id=f"pay-{ord_id}-{target_id}",
                    orderId=ord_id,
                    orderCode=ord_obj.code,
                    orderTitle=ord_obj.title,
                    date=eff_date,
                    paidAt=paid_at,
                    confirmedAt=conf_at,
                    amount=format_inr(amount_dec),
                    paymentMode=pmode,
                    upiId=upi_id,
                    utrReference=utr,
                    status=tx_status,  # type: ignore[arg-type]
                    payoutApproved=is_approved,
                )
            )

        payment_history.sort(
            key=lambda p: (p.confirmedAt or p.paidAt or p.date), reverse=True
        )

        pending_dec = max(
            Decimal("0.00"), round_money(approved_earnings_dec - verified_paid_dec)
        )
        summary_cards = ProgressSummaryCards(
            totalWorkCompleted=total_work_completed,
            totalAcceptedUnits=total_accepted_units,
            totalApprovedEarnings=format_inr(round_money(approved_earnings_dec)),
            totalAmountReceived=format_inr(round_money(verified_paid_dec)),
            pendingBalance=format_inr(pending_dec),
            unapprovedEstimatedEarnings=format_inr(round_money(unapproved_est_dec)),
        )

        # Build calendar range for GitHub-style heatmap
        ist_today = datetime.now(timezone(timedelta(hours=5, minutes=30))).date()
        if effective_year is not None and month is not None:
            last_dom = calendar.monthrange(effective_year, month)[1]
            start_day = date(effective_year, month, 1)
            end_day = date(effective_year, month, last_dom)
        elif effective_year is not None:
            start_day = date(effective_year, 1, 1)
            end_day = date(effective_year, 12, 31)
        else:
            max_log_day = ist_today
            for d_str in heatmap_buckets:
                try:
                    parsed_d = date.fromisoformat(d_str)
                    if parsed_d > max_log_day:
                        max_log_day = parsed_d
                except ValueError:
                    pass
            end_day = max_log_day
            start_day = end_day - timedelta(days=364)

        max_units = max(
            (int(b["units"]) for b in heatmap_buckets.values()),
            default=0,
        )
        heatmap_days: list[ProgressHeatmapDay] = []
        cursor_day = start_day
        while cursor_day <= end_day:
            iso_d = cursor_day.isoformat()
            b = heatmap_buckets.get(iso_d)
            if not b or int(b["units"]) <= 0:
                heatmap_days.append(ProgressHeatmapDay(date=iso_d, level=0))
            else:
                u_cnt = int(b["units"])
                ratio = (u_cnt / max_units) if max_units > 0 else 1.0
                if ratio >= 0.75:
                    lvl: Literal[0, 1, 2, 3, 4] = 4
                elif ratio >= 0.50:
                    lvl = 3
                elif ratio >= 0.25:
                    lvl = 2
                else:
                    lvl = 1
                heatmap_days.append(
                    ProgressHeatmapDay(
                        date=iso_d,
                        unitsCompleted=u_cnt,
                        acceptedQuantity=int(b["accepted"]),
                        earnings=format_inr(round_money(b["earnings"])),
                        approvedEarnings=format_inr(round_money(b["approved_earnings"])),
                        level=lvl,
                        tasks=list(b["tasks"]),
                    )
                )
            cursor_day += timedelta(days=1)

        return summary_cards, heatmap_days, work_history, payment_history

    def get_member_progress(
        self,
        *,
        ctx: RequestContext,
        member_id: str | None = None,
        year: int | None = None,
        month: int | None = None,
        language: str = "en",
    ) -> MemberProgressResponse:
        with self._lock:
            grp_row = self._conn.execute(
                "SELECT * FROM groups WHERE id = ?",
                (ctx.group_id,),
            ).fetchone()
            if not grp_row:
                raise DomainValidationError("SHG group not found.")

            if ctx.role != "leader":
                if member_id and member_id != ctx.user_id:
                    raise RolePermissionError(
                        "Members and quality checkers may only access their own progress dashboard."
                    )
                target_id = ctx.user_id
            elif member_id and member_id.strip():
                target_id = member_id.strip()
            else:
                # Default a leader view to the most active SHG member when the leader has 0 logs,
                # avoiding an all-zero screen while keeping self/others selectable via dropdown.
                leader_logs_cnt = int(
                    self._conn.execute(
                        "SELECT COUNT(*) FROM work_logs WHERE group_id = ? AND member_id = ?",
                        (ctx.group_id, ctx.user_id),
                    ).fetchone()[0]
                    or 0
                )
                if leader_logs_cnt > 0:
                    target_id = ctx.user_id
                else:
                    top_worker = self._conn.execute(
                        """
                        SELECT w.member_id
                        FROM work_logs w
                        JOIN members m ON m.id = w.member_id
                        WHERE w.group_id = ? AND m.group_id = ? AND m.is_active = 1
                        GROUP BY w.member_id
                        ORDER BY SUM(w.units_completed) DESC, w.member_id ASC
                        LIMIT 1
                        """,
                        (ctx.group_id, ctx.group_id),
                    ).fetchone()
                    target_id = (
                        str(top_worker["member_id"])
                        if top_worker
                        else ctx.user_id
                    )

            target_row = self._conn.execute(
                "SELECT * FROM members WHERE id = ?",
                (target_id,),
            ).fetchone()
            if not target_row:
                raise DomainValidationError("Member not found in this SHG group.")
            if str(target_row["group_id"]) != ctx.group_id:
                raise CrossGroupAccessError(
                    "Cannot view member progress outside your own SHG group."
                )

            orders = self.list_orders(group_id=ctx.group_id)
            order_summaries: dict[str, OrderPayoutSummary] = {}
            for o in orders:
                s = self.get_payout_summary(
                    o.id,
                    group_id=ctx.group_id,
                    language=language,
                    caller_role="leader",
                    caller_user_id=target_id,
                )
                if s:
                    order_summaries[o.id] = s

            all_years_set: set[int] = set()
            summary_cards, heatmap_days, work_history, payment_history = (
                self._compute_member_progress_locked(
                    member_row=target_row,
                    group_id=ctx.group_id,
                    orders=orders,
                    order_summaries=order_summaries,
                    year=year,
                    month=month,
                    all_years_acc=all_years_set,
                )
            )

            # Build profile
            skills_raw = json.loads(target_row["skills_json"] or "[]")
            skill_profiles = self._parse_skill_profiles(
                target_row["skills_profile_json"],
                skills_raw,
            )
            canonical_role = normalize_role(str(target_row["role"]))
            photo_val = (
                str(target_row["photo_url"])
                if "photo_url" in target_row.keys() and target_row["photo_url"]
                else None
            )
            profile_obj = ProgressMemberProfile(
                memberId=str(target_row["id"]),
                groupId=str(target_row["group_id"]),
                name=str(target_row["name"]),
                role=canonical_role,  # type: ignore[arg-type]
                shgName=str(grp_row["name"]),
                villageArea=str(grp_row["village_area"] or ""),
                photoUrl=photo_val,
                skills=skill_profiles,
                dailyHours=float(target_row["daily_hours"] or 4.5),
                availableForOrders=bool(target_row["available_for_orders"]),
                upiId=target_row["upi_id"],
            )

            group_members_opts: list[ProgressMemberOption] = []
            shg_overview: ProgressShgOverview | None = None
            if ctx.role == "leader":
                member_rows = self._conn.execute(
                    """
                    SELECT * FROM members
                    WHERE group_id = ? AND COALESCE(is_active, 1) = 1
                    ORDER BY CASE WHEN role = 'leader' THEN 0 WHEN role = 'checker' THEN 1 ELSE 2 END, name ASC
                    """,
                    (ctx.group_id,),
                ).fetchall()
                shg_work = 0
                shg_acc = 0
                shg_app_dec = Decimal("0.00")
                shg_rec_dec = Decimal("0.00")
                for mr in member_rows:
                    mr_skills = json.loads(mr["skills_json"] or "[]")
                    mr_photo = (
                        str(mr["photo_url"])
                        if "photo_url" in mr.keys() and mr["photo_url"]
                        else None
                    )
                    group_members_opts.append(
                        ProgressMemberOption(
                            memberId=str(mr["id"]),
                            name=str(mr["name"]),
                            role=normalize_role(str(mr["role"])),  # type: ignore[arg-type]
                            photoUrl=mr_photo,
                            skills=[str(x) for x in mr_skills],
                        )
                    )
                    m_cards, _, _, _ = self._compute_member_progress_locked(
                        member_row=mr,
                        group_id=ctx.group_id,
                        orders=orders,
                        order_summaries=order_summaries,
                        year=year,
                        month=month,
                        all_years_acc=all_years_set,
                    )
                    shg_work += m_cards.totalWorkCompleted
                    shg_acc += m_cards.totalAcceptedUnits
                    shg_app_dec += Decimal(m_cards.totalApprovedEarnings)
                    shg_rec_dec += Decimal(m_cards.totalAmountReceived)

                shg_pend_dec = max(
                    Decimal("0.00"), round_money(shg_app_dec - shg_rec_dec)
                )
                shg_overview = ProgressShgOverview(
                    activeMembersCount=len(member_rows),
                    totalWorkCompleted=shg_work,
                    totalAcceptedUnits=shg_acc,
                    totalApprovedEarnings=format_inr(round_money(shg_app_dec)),
                    totalAmountReceived=format_inr(round_money(shg_rec_dec)),
                    pendingBalance=format_inr(shg_pend_dec),
                )

            current_yr = datetime.now(timezone(timedelta(hours=5, minutes=30))).year
            all_years_set.add(current_yr)
            avail_years = sorted(all_years_set, reverse=True)
            resolved_year = year if year is not None else (
                max(all_years_set) if month is not None else None
            )
            viewer_ui_role: Literal["leader", "member", "quality_checker"] = (
                "quality_checker"
                if ctx.role in ("checker", "quality_checker")
                else ("leader" if ctx.role == "leader" else "member")
            )

            return MemberProgressResponse(
                profile=profile_obj,
                summary=summary_cards,
                heatmapDays=heatmap_days,
                workHistory=work_history,
                paymentHistory=payment_history,
                availableYears=avail_years,
                selectedYear=resolved_year,
                selectedMonth=month,
                viewerRole=viewer_ui_role,
                canInspectGroup=(ctx.role == "leader"),
                groupMembers=group_members_opts,
                shgOverview=shg_overview,
            )


_DB_INSTANCE: UnnatiDatabase | None = None


def get_db() -> UnnatiDatabase:
    """Return singleton database instance."""
    global _DB_INSTANCE
    if _DB_INSTANCE is None:
        _DB_INSTANCE = UnnatiDatabase()
    return _DB_INSTANCE
