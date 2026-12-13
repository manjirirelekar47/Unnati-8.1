"""Allow-listed deterministic tools wrapping UNNATI engines, RAG, voice, and DB."""

from __future__ import annotations

import re
from dataclasses import asdict, dataclass, field
from datetime import datetime, timezone
from decimal import Decimal
from typing import Any, Callable, Sequence

from app.db.database import UnnatiDatabase, get_db
from app.engines.allocation_engine import (
    AllocationWeights,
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
from app.engines.readiness_engine import (
    check_order_readiness as engine_check_order_readiness,
    evaluate_order_risk as engine_evaluate_order_risk,
)
from app.engines.wage_floor import check_wage_floor as engine_check_wage_floor
from app.llm import LLMGateway
from app.rag.chunker import DocumentInput
from app.rag.retriever import build_quality_checklist_from_spec, retrieve_documents
from app.rag.seed_docs import build_seeded_rag_store
from app.rag.store import InMemoryVectorStore
from app.voice.intake import process_voice_intake as engine_process_voice_intake
from app.voice.intake import sanitize_transcript_data
from app.voice.readback import generate_readback

AGENT_TOOL_ALLOWLIST: frozenset[str] = frozenset(
    {
        "calculate_cost",
        "check_wage_floor",
        "recommend_allocation",
        "check_order_readiness",
        "calculate_payout",
        "search_documents",
        "parse_voice_intake",
        "lookup_order_and_members",
        "check_order_risk",
        "create_pending_proposal",
    }
)

# Per-specialist least-privilege subsets (all strictly within AGENT_TOOL_ALLOWLIST).
SPECIALIST_TOOL_SCOPES: dict[str, frozenset[str]] = {
    "intake": frozenset(
        {"parse_voice_intake", "lookup_order_and_members", "check_order_readiness"}
    ),
    "pricing": frozenset(
        {
            "lookup_order_and_members",
            "calculate_cost",
            "check_wage_floor",
            "search_documents",
            "create_pending_proposal",
        }
    ),
    "allocation": frozenset(
        {
            "lookup_order_and_members",
            "recommend_allocation",
            "create_pending_proposal",
        }
    ),
    "quality": frozenset(
        {
            "lookup_order_and_members",
            "search_documents",
            "check_order_readiness",
            "create_pending_proposal",
        }
    ),
    "payout": frozenset(
        {
            "lookup_order_and_members",
            "check_order_readiness",
            "calculate_payout",
            "create_pending_proposal",
        }
    ),
    "monitor": frozenset(
        {
            "lookup_order_and_members",
            "check_order_risk",
            "check_order_readiness",
            "recommend_allocation",
            "create_pending_proposal",
        }
    ),
}

_RESERVED_CONTEXT_KEYS: frozenset[str] = frozenset(
    {"group_id", "groupId", "user_id", "userId", "actor_id", "actor_role"}
)


class AgentToolPermissionError(PermissionError):
    """Raised when an agent attempts to call a disallowed tool or forge context."""


@dataclass(frozen=True)
class ToolExecutionContext:
    """Server-side authenticated context injected into every agent tool execution."""

    group_id: str
    user_id: str
    role: str = "leader"
    agent_run_id: str | None = None
    language: str = "en"
    allowed_tools: frozenset[str] | None = None


@dataclass
class RecordedToolResult:
    """Captured tool output used for DB auditing and Critic number/entity grounding."""

    agent_name: str
    tool_name: str
    arguments: dict[str, Any]
    result: dict[str, Any]
    status: str = "succeeded"


def wrap_untrusted_text(raw_text: str, *, label: str = "untrusted_data") -> tuple[str, bool]:
    """Strip prompt-injection markers and fence free-text inputs as untrusted data."""
    if not raw_text:
        return f"<{label}></{label}>", False
    sanitized, injection_detected = sanitize_transcript_data(raw_text)
    cleaned = sanitized or ""
    # Prevent tag-breakout attempts targeting our fence markers.
    tag_safe = re.sub(r"</?\s*untrusted[^>]*>", "", cleaned, flags=re.IGNORECASE).strip()
    return f"<{label}>\n{tag_safe}\n</{label}>", injection_detected


def _parse_days_remaining(due_date: str | None, fallback_days: int) -> int:
    if not due_date:
        return max(0, int(fallback_days))
    try:
        iso_str = due_date.replace("Z", "+00:00")
        target = datetime.fromisoformat(iso_str)
        if target.tzinfo is None:
            target = target.replace(tzinfo=timezone.utc)
        delta_seconds = (target - datetime.now(timezone.utc)).total_seconds()
        return int(delta_seconds // 86400)
    except ValueError:
        return max(0, int(fallback_days))


def calculate_cost(
    *,
    order_quantity: int,
    materials: Sequence[dict[str, Any] | MaterialLineItem] = (),
    labour_total: str | float | int | Decimal | None = None,
    piece_rate: str | float | int | Decimal | None = None,
    labour_hours: str | float | int | Decimal | None = None,
    hourly_rate: str | float | int | Decimal | None = None,
    packaging_cost: str | float | int | Decimal = "0.00",
    transport_cost: str | float | int | Decimal = "0.00",
    utilities_cost: str | float | int | Decimal = "0.00",
    shared_overhead_cost: str | float | int | Decimal = "0.00",
    expected_wastage_pct: str | float | int | Decimal = "0",
    pricing_mode: str = "markup",
    target_pct: str | float | int | Decimal = "20",
    buyer_offer: str | float | int | Decimal | None = None,
    estimated_person_days: str | float | int | Decimal | None = None,
    skill_level: str = "semi_skilled",
    version: int = 1,
) -> dict[str, Any]:
    """Run deterministic fair-cost calculation using app.engines.cost_engine."""
    parsed_materials: list[MaterialLineItem] = []
    for row in materials:
        if isinstance(row, MaterialLineItem):
            parsed_materials.append(row)
        else:
            parsed_materials.append(
                MaterialLineItem(
                    name=str(row.get("name") or "material"),
                    quantity=row.get("quantity", 1),
                    rate=row.get("rate", "0.00"),
                    unit=str(row.get("unit") or "units"),
                )
            )

    mode = "margin" if str(pricing_mode).lower() == "margin" else "markup"
    spec = CostEstimateInput(
        order_quantity=int(order_quantity),
        materials=tuple(parsed_materials),
        labour_total=labour_total,
        piece_rate=piece_rate,
        labour_hours=labour_hours,
        hourly_rate=hourly_rate,
        packaging_cost=packaging_cost,
        transport_cost=transport_cost,
        utilities_cost=utilities_cost,
        shared_overhead_cost=shared_overhead_cost,
        expected_wastage_pct=expected_wastage_pct,
        pricing_mode=mode,  # type: ignore[arg-type]
        target_pct=target_pct,
        buyer_offer=buyer_offer,
        estimated_person_days=estimated_person_days,
        skill_level=skill_level,
        version=int(version),
    )
    return engine_calculate_order_cost(spec).to_dict()


def check_wage_floor(
    *,
    total_labour_cost: str | float | int | Decimal,
    person_days: str | float | int | Decimal | None = None,
    total_hours: str | float | int | Decimal | None = None,
    skill_level: str = "semi_skilled",
) -> dict[str, Any]:
    """Run deterministic minimum-wage floor check via app.engines.wage_floor."""
    return engine_check_wage_floor(
        total_labour_cost=total_labour_cost,
        person_days=person_days,
        total_hours=total_hours,
        skill_level=skill_level,
    ).to_dict()


def recommend_allocation(
    *,
    context: ToolExecutionContext,
    task_id: str,
    task_name: str,
    required_skill: str,
    quantity_required: int,
    due_date: str,
    db: UnnatiDatabase | None = None,
    fairness_vs_speed: float | None = None,
) -> dict[str, Any]:
    """Recommend fair member allocation strictly from server-scoped SHG group members."""
    database = db or get_db()
    group_members = database.list_group_members(group_id=context.group_id)
    profiles = [
        MemberCapacityProfile(
            member_id=str(m["id"]),
            name=str(m["name"]),
            skills=tuple(str(s) for s in m.get("skills", [])),
            available_capacity=int(m.get("available_capacity", 0)),
            current_assigned_load=int(m.get("current_assigned_load", 0)),
            is_available=bool(m.get("is_available", True)),
            language=str(m.get("language", "mr")),
        )
        for m in group_members
    ]
    task = TaskAllocationRequest(
        task_id=task_id,
        task_name=task_name,
        required_skill=required_skill,
        quantity_required=int(quantity_required),
        due_date=due_date,
    )
    plan = engine_recommend_allocation(
        task,
        profiles,
        fairness_vs_speed=fairness_vs_speed,
    )
    return plan.to_dict()


def check_order_readiness(
    *,
    context: ToolExecutionContext,
    order_id: str,
    db: UnnatiDatabase | None = None,
    checkpoints_passed: bool | None = None,
) -> dict[str, Any]:
    """Check order production and dispatch readiness strictly inside context.group_id."""
    database = db or get_db()
    work_ctx = database.get_order_work_context(order_id, group_id=context.group_id)
    if not work_ctx:
        raise ValueError(f"Order '{order_id}' not found in group '{context.group_id}'.")

    order_dict: dict[str, Any] = work_ctx["order"]  # type: ignore[assignment]
    db_readiness: dict[str, Any] = work_ctx["readiness"]  # type: ignore[assignment]
    qcs: list[dict[str, Any]] = work_ctx["quality_checks"]  # type: ignore[assignment]

    ordered_qty = int(db_readiness["orderedQuantity"])
    accepted_qty = int(db_readiness["acceptedQuantity"])
    rework_qty = int(db_readiness["reworkQuantity"])
    rejected_qty = int(db_readiness["rejectedQuantity"])
    logged_qty = max(
        int(db_readiness["loggedQuantity"]),
        accepted_qty + rework_qty + rejected_qty,
    )

    if checkpoints_passed is None:
        checkpoints_ok = bool(order_dict.get("qualityPassed", False)) or (
            bool(qcs) and all(bool(qc.get("passed", False)) for qc in qcs)
        )
    else:
        checkpoints_ok = bool(checkpoints_passed)

    engine_result = engine_check_order_readiness(
        order_id=order_id,
        ordered_quantity=ordered_qty,
        logged_quantity=logged_qty,
        accepted_quantity=accepted_qty,
        rework_quantity=rework_qty,
        rejected_quantity=rejected_qty,
        checkpoints_passed=checkpoints_ok,
    )
    return {
        **engine_result.to_dict(),
        "order_code": order_dict.get("code", ""),
        "order_title": order_dict.get("title", ""),
        "order_status": order_dict.get("status", ""),
        "quorum_approved": bool(db_readiness.get("quorumApproved", False)),
        "buyer_paid": bool(order_dict.get("buyerPaid", False)),
        "quality_passed": bool(order_dict.get("qualityPassed", False)),
        "db_blockers": list(db_readiness.get("blockers", [])),
    }


def calculate_payout(
    *,
    context: ToolExecutionContext,
    order_id: str,
    db: UnnatiDatabase | None = None,
) -> dict[str, Any]:
    """Compute member payouts via app.engines.payout_engine from verified DB records."""
    database = db or get_db()
    work_ctx = database.get_order_work_context(order_id, group_id=context.group_id)
    if not work_ctx:
        raise ValueError(f"Order '{order_id}' not found in group '{context.group_id}'.")

    order_dict: dict[str, Any] = work_ctx["order"]  # type: ignore[assignment]
    payout_summary: dict[str, Any] = work_ctx["payout_summary"]  # type: ignore[assignment]
    members_rows: list[dict[str, Any]] = payout_summary.get("members", [])

    # Safety gates are ALWAYS read from authoritative DB state, never LLM params.
    quality_passed = bool(order_dict.get("qualityPassed", False))
    buyer_paid = bool(order_dict.get("buyerPaid", False))
    quorum_approved = bool(order_dict.get("quorumApproved", False))

    entries: list[MemberWorkInput] = []
    if members_rows:
        for row in members_rows:
            entries.append(
                MemberWorkInput(
                    member_id=str(row["memberId"]),
                    member_name=str(row["memberName"]),
                    task_name=str(row.get("taskName") or order_dict.get("title", "Order work")),
                    logged_quantity=int(row.get("loggedQuantity", 0)),
                    accepted_quantity=int(row.get("acceptedQuantity", 0)),
                    rework_quantity=int(row.get("reworkQuantity", 0)),
                    rejected_quantity=int(row.get("rejectedQuantity", 0)),
                    piece_rate=str(
                        row.get("pieceRate")
                        or order_dict.get("laborRatePerUnit")
                        or order_dict.get("fairWageFloorPerUnit")
                        or order_dict.get("quotedRatePerUnit")
                        or "0.00"
                    ),
                    bonus=str(row.get("bonus") or "0.00"),
                    deductions=str(row.get("deductions") or "0.00"),
                )
            )
    else:
        # Synthesize entries strictly from recorded work logs & assignments when payout rows do not yet exist.
        piece_rate = str(
            order_dict.get("laborRatePerUnit")
            or order_dict.get("fairWageFloorPerUnit")
            or order_dict.get("quotedRatePerUnit")
            or "0.00"
        )
        work_logs: list[dict[str, Any]] = work_ctx.get("work_logs", [])  # type: ignore[assignment]
        by_member: dict[str, dict[str, Any]] = {}
        for log in work_logs:
            mid = str(log["member_id"])
            bucket = by_member.setdefault(
                mid,
                {
                    "member_id": mid,
                    "member_name": str(log.get("member_name") or "SHG Member"),
                    "logged": 0,
                },
            )
            bucket["logged"] += int(log.get("units_completed", 0))

        readiness: dict[str, Any] = work_ctx.get("readiness") or {}  # type: ignore[assignment]
        total_logged = sum(b["logged"] for b in by_member.values())
        total_accepted = int(readiness.get("acceptedQuantity", 0))
        total_rework = int(readiness.get("reworkQuantity", 0))

        for bucket in by_member.values():
            logged = bucket["logged"]
            if total_logged > 0 and total_accepted > 0:
                accepted = min(
                    logged,
                    round((logged / total_logged) * total_accepted),
                )
            else:
                accepted = logged if quality_passed else 0
            rework = (
                min(max(0, logged - accepted), round((logged / max(1, total_logged)) * total_rework))
                if total_rework > 0
                else 0
            )
            entries.append(
                MemberWorkInput(
                    member_id=bucket["member_id"],
                    member_name=bucket["member_name"],
                    task_name=str(order_dict.get("title", "Order work")),
                    logged_quantity=logged,
                    accepted_quantity=accepted,
                    rework_quantity=rework,
                    rejected_quantity=0,
                    piece_rate=piece_rate,
                )
            )

    if not entries:
        return {
            "order_id": order_id,
            "order_code": order_dict.get("code", ""),
            "order_title": order_dict.get("title", ""),
            "stage": payout_summary.get("stage", "work_done"),
            "quality_passed": quality_passed,
            "buyer_paid": buyer_paid,
            "quorum_approved": quorum_approved,
            "release_allowed": quality_passed and buyer_paid and quorum_approved,
            "total_logged_units": 0,
            "total_accepted_units": 0,
            "total_rework_units": 0,
            "total_rejected_units": 0,
            "total_gross_payout": "0.00",
            "total_deductions": "0.00",
            "total_net_payout": "0.00",
            "items": [],
        }

    engine_result = engine_calculate_payouts(
        order_id=order_id,
        entries=entries,
        quality_passed=quality_passed,
        buyer_paid=buyer_paid,
        quorum_approved=quorum_approved,
    )
    return {
        **engine_result.to_dict(),
        "order_code": order_dict.get("code", ""),
        "order_title": order_dict.get("title", ""),
    }


def _build_group_rag_store(
    *,
    db: UnnatiDatabase | None = None,
    group_id: str | None = None,
) -> InMemoryVectorStore | None:
    if db is None:
        return None
    store = build_seeded_rag_store()
    rows = db.list_rag_documents(group_id=group_id if group_id and group_id != "global" else None)
    for row in rows:
        store.ingest_document(
            DocumentInput(
                doc_id=row["docId"],
                title=row["title"],
                doc_type=row["docType"],
                language=row["language"],
                content=row["content"],
                metadata=row.get("metadata") or {},
            )
        )
    return store


def search_documents(
    *,
    query: str,
    top_k: int = 4,
    min_score: float = 0.20,
    doc_type: str | None = None,
    language: str = "en",
    include_checklist: bool = True,
    context: ToolExecutionContext | None = None,
    db: UnnatiDatabase | None = None,
) -> dict[str, Any]:
    """Query buyer specs and group policies via app.rag.retriever."""
    active_db = db or (get_db() if context is not None else None)
    group_store = _build_group_rag_store(
        db=active_db,
        group_id=context.group_id if context else None,
    )
    retrieval = retrieve_documents(
        query,
        store=group_store,
        top_k=max(1, min(10, int(top_k))),
        min_score=float(min_score),
        doc_type=doc_type,
        language=language,
    )
    payload: dict[str, Any] = {
        "query": retrieval.query,
        "found": retrieval.found,
        "answer": retrieval.answer,
        "citations": [c.to_dict() for c in retrieval.citations],
        "checklist_items": [],
        "checklist_found": False,
        "checklist_message": "",
    }
    if include_checklist:
        checklist = build_quality_checklist_from_spec(
            query, store=group_store, min_score=float(min_score)
        )
        if not checklist.found:
            checklist = build_quality_checklist_from_spec(
                f"{query} quality checkpoint packaging rework",
                store=group_store,
                min_score=0.05,
            )
        payload["checklist_found"] = checklist.found
        payload["checklist_items"] = [it.to_dict() for it in checklist.items]
        payload["checklist_message"] = checklist.message
        if not payload["citations"] and checklist.citations:
            payload["citations"] = [c.to_dict() for c in checklist.citations]
    return payload


def parse_voice_intake(
    *,
    transcript: str,
    language: str = "en",
    gateway: LLMGateway | None = None,
) -> dict[str, Any]:
    """Parse voice/SMS work-log transcript using app.voice.intake with prompt-injection guards."""
    result = engine_process_voice_intake(
        transcript=transcript,
        language=language,
        gateway=gateway,
    )
    readback = generate_readback(result, language=result.language)
    fenced_transcript, _ = wrap_untrusted_text(
        result.transcript, label="untrusted_transcript"
    )
    return {
        **asdict(result),
        "readback": readback,
        "fenced_transcript": fenced_transcript,
    }


def lookup_order_and_members(
    *,
    context: ToolExecutionContext,
    order_id: str | None = None,
    db: UnnatiDatabase | None = None,
) -> dict[str, Any]:
    """Read verified orders, members, tasks, quality, and pricing from DB inside group_id."""
    database = db or get_db()
    members = database.list_group_members(group_id=context.group_id)
    active_orders = [
        o.model_dump() for o in database.list_active_orders_for_group(group_id=context.group_id)
    ]
    order_context: dict[str, Any] | None = None
    if order_id:
        order_context = database.get_order_work_context(order_id, group_id=context.group_id)
    return {
        "group_id": context.group_id,
        "members": members,
        "active_orders": active_orders,
        "order_context": order_context,
    }


def check_order_risk(
    *,
    context: ToolExecutionContext,
    order_id: str | None = None,
    db: UnnatiDatabase | None = None,
    days_remaining_override: int | None = None,
    stalled_assignment_count_override: int | None = None,
    buyer_payment_overdue_override: bool | None = None,
) -> dict[str, Any]:
    """Evaluate deadline, stalled-task, rework, and unpaid-buyer risk deterministically."""
    database = db or get_db()
    orders_to_scan: list[str] = []
    if order_id:
        orders_to_scan = [order_id]
    else:
        orders_to_scan = [
            o.id for o in database.list_active_orders_for_group(group_id=context.group_id)
        ]

    risk_reports: list[dict[str, Any]] = []
    for target_id in orders_to_scan:
        work_ctx = database.get_order_work_context(target_id, group_id=context.group_id)
        if not work_ctx:
            continue
        order_dict: dict[str, Any] = work_ctx["order"]  # type: ignore[assignment]
        readiness: dict[str, Any] = work_ctx["readiness"]  # type: ignore[assignment]
        assignments: list[dict[str, Any]] = work_ctx.get("assignments", [])  # type: ignore[assignment]
        work_logs: list[dict[str, Any]] = work_ctx.get("work_logs", [])  # type: ignore[assignment]

        ordered_qty = max(1, int(readiness.get("orderedQuantity") or order_dict.get("quantity") or 1))
        accepted_qty = int(readiness.get("acceptedQuantity", 0))
        rework_qty = int(readiness.get("reworkQuantity", 0))

        days_remaining = (
            int(days_remaining_override)
            if days_remaining_override is not None
            else _parse_days_remaining(
                order_dict.get("dueDate"), int(order_dict.get("deadlineDays", 7))
            )
        )

        if stalled_assignment_count_override is not None:
            stalled_count = int(stalled_assignment_count_override)
        else:
            logged_member_ids = {str(w["member_id"]) for w in work_logs}
            stalled_count = sum(
                1
                for a in assignments
                if (
                    str(a.get("status", "")) in {"stalled", "not_started"}
                    or (
                        str(a.get("status", "")) == "in_progress"
                        and str(a.get("member_id", "")) not in logged_member_ids
                        and days_remaining <= 3
                    )
                )
            )
            if not assignments and str(order_dict.get("status", "")) in {"planned", "in_production"} and days_remaining <= 3:
                stalled_count = max(stalled_count, 1)

        if buyer_payment_overdue_override is not None:
            buyer_overdue = bool(buyer_payment_overdue_override)
        else:
            buyer_overdue = (
                str(order_dict.get("status", "")) in {"quality_check", "payout_ready"}
                and not bool(order_dict.get("buyerPaid", False))
                and days_remaining <= 2
            )

        risk_res = engine_evaluate_order_risk(
            order_id=target_id,
            ordered_quantity=ordered_qty,
            accepted_quantity=accepted_qty,
            rework_quantity=rework_qty,
            days_remaining=days_remaining,
            stalled_assignment_count=stalled_count,
            buyer_payment_overdue=buyer_overdue,
        )
        risk_reports.append(
            {
                **risk_res.to_dict(),
                "order_code": order_dict.get("code", ""),
                "order_title": order_dict.get("title", ""),
                "order_status": order_dict.get("status", ""),
                "days_remaining": days_remaining,
                "stalled_assignment_count": stalled_count,
                "buyer_payment_overdue": buyer_overdue,
                "accepted_quantity": accepted_qty,
                "ordered_quantity": ordered_qty,
                "rework_quantity": rework_qty,
                "due_date": order_dict.get("dueDate", ""),
            }
        )

    risk_reports.sort(key=lambda r: -int(r.get("risk_score", 0)))
    highest = risk_reports[0] if risk_reports else None
    return {
        "group_id": context.group_id,
        "scanned_count": len(risk_reports),
        "highest_risk": highest,
        "reports": risk_reports,
    }


def create_pending_proposal(
    *,
    context: ToolExecutionContext,
    order_id: str,
    proposal_type: str,
    title: str,
    summary: str,
    plain_explanation: str = "",
    proposed_rate_per_unit: str | float | int | Decimal,
    fair_wage_floor_per_unit: str | float | int | Decimal,
    total_cost: str | float | int | Decimal | None = None,
    recommended_price: str | float | int | Decimal | None = None,
    buyer_offer: str | float | int | Decimal | None = None,
    warnings: list[str] | None = None,
    payload: dict[str, Any] | None = None,
    required_quorum: int = 3,
    expires_days: int = 7,
    db: UnnatiDatabase | None = None,
) -> dict[str, Any]:
    """Create a pending group-approval proposal. Never mutates approved orders or payouts."""
    database = db or get_db()
    proposal = database.create_pending_proposal(
        group_id=context.group_id,
        order_id=order_id,
        proposal_type=proposal_type,
        title=title,
        summary=summary,
        plain_explanation=plain_explanation,
        proposed_rate_per_unit=proposed_rate_per_unit,
        fair_wage_floor_per_unit=fair_wage_floor_per_unit,
        total_cost=total_cost,
        recommended_price=recommended_price,
        buyer_offer=buyer_offer,
        warnings=warnings or [],
        payload=payload or {},
        required_quorum=required_quorum,
        expires_days=expires_days,
        actor_id=context.user_id,
        actor_role=context.role,
    )
    return {
        "proposal": proposal.model_dump(),
        "requires_human_approval": True,
        "status": proposal.status,
    }


class ToolExecutor:
    """Enforces allow-list, server-side tenant context, and persistent tool_calls audit."""

    def __init__(
        self,
        *,
        db: UnnatiDatabase | None = None,
        gateway: LLMGateway | None = None,
        context: ToolExecutionContext,
    ) -> None:
        self.db = db or get_db()
        self.gateway = gateway
        self.context = context
        self.recorded_calls: list[RecordedToolResult] = []
        self._registry: dict[str, Callable[..., dict[str, Any]]] = {
            "calculate_cost": self._run_calculate_cost,
            "check_wage_floor": self._run_check_wage_floor,
            "recommend_allocation": self._run_recommend_allocation,
            "check_order_readiness": self._run_check_order_readiness,
            "calculate_payout": self._run_calculate_payout,
            "search_documents": self._run_search_documents,
            "parse_voice_intake": self._run_parse_voice_intake,
            "lookup_order_and_members": self._run_lookup_order_and_members,
            "check_order_risk": self._run_check_order_risk,
            "create_pending_proposal": self._run_create_pending_proposal,
        }

    def execute(
        self,
        tool_name: str,
        arguments: dict[str, Any] | None = None,
        *,
        agent_name: str,
    ) -> dict[str, Any]:
        """Validate allow-list, strip forged identity args, run tool, and log to tool_calls."""
        raw_args = dict(arguments or {})

        # Reject caller attempts to override server-injected group/user IDs if mismatched.
        for key in ("group_id", "groupId"):
            if key in raw_args and str(raw_args[key]) != self.context.group_id:
                self._persist_tool_log(
                    agent_name=agent_name,
                    tool_name=tool_name,
                    arguments=raw_args,
                    result={"error": "Cross-group or forged context argument rejected."},
                    status="blocked",
                )
                raise AgentToolPermissionError(
                    f"Tool '{tool_name}' cannot accept caller-controlled '{key}'."
                )

        sanitized_args = {
            k: v for k, v in raw_args.items() if k not in _RESERVED_CONTEXT_KEYS
        }

        allowed_scope = (
            self.context.allowed_tools
            if self.context.allowed_tools is not None
            else AGENT_TOOL_ALLOWLIST
        )
        if tool_name not in AGENT_TOOL_ALLOWLIST or tool_name not in allowed_scope:
            error_msg = f"Tool '{tool_name}' is not permitted for agent '{agent_name}'."
            self._persist_tool_log(
                agent_name=agent_name,
                tool_name=tool_name,
                arguments=sanitized_args,
                result={"error": error_msg},
                status="blocked",
            )
            raise AgentToolPermissionError(error_msg)

        handler = self._registry[tool_name]
        try:
            result = handler(**sanitized_args)
        except Exception as exc:
            self._persist_tool_log(
                agent_name=agent_name,
                tool_name=tool_name,
                arguments=sanitized_args,
                result={"error": str(exc)},
                status="failed",
            )
            raise

        self._persist_tool_log(
            agent_name=agent_name,
            tool_name=tool_name,
            arguments=sanitized_args,
            result=result,
            status="succeeded",
        )
        return result

    def _persist_tool_log(
        self,
        *,
        agent_name: str,
        tool_name: str,
        arguments: dict[str, Any],
        result: dict[str, Any],
        status: str,
    ) -> None:
        self.recorded_calls.append(
            RecordedToolResult(
                agent_name=agent_name,
                tool_name=tool_name,
                arguments=arguments,
                result=result,
                status=status,
            )
        )
        if self.context.agent_run_id:
            self.db.record_tool_call(
                group_id=self.context.group_id,
                agent_run_id=self.context.agent_run_id,
                agent_name=agent_name,
                tool_name=tool_name,
                arguments=arguments,
                result=result,
                status=status,
            )

    def _run_calculate_cost(self, **kwargs: Any) -> dict[str, Any]:
        return calculate_cost(**kwargs)

    def _run_check_wage_floor(self, **kwargs: Any) -> dict[str, Any]:
        return check_wage_floor(**kwargs)

    def _run_recommend_allocation(self, **kwargs: Any) -> dict[str, Any]:
        return recommend_allocation(context=self.context, db=self.db, **kwargs)

    def _run_check_order_readiness(self, **kwargs: Any) -> dict[str, Any]:
        return check_order_readiness(context=self.context, db=self.db, **kwargs)

    def _run_calculate_payout(self, **kwargs: Any) -> dict[str, Any]:
        return calculate_payout(context=self.context, db=self.db, **kwargs)

    def _run_search_documents(self, **kwargs: Any) -> dict[str, Any]:
        return search_documents(context=self.context, db=self.db, **kwargs)

    def _run_parse_voice_intake(self, **kwargs: Any) -> dict[str, Any]:
        return parse_voice_intake(gateway=self.gateway, **kwargs)

    def _run_lookup_order_and_members(self, **kwargs: Any) -> dict[str, Any]:
        return lookup_order_and_members(context=self.context, db=self.db, **kwargs)

    def _run_check_order_risk(self, **kwargs: Any) -> dict[str, Any]:
        return check_order_risk(context=self.context, db=self.db, **kwargs)

    def _run_create_pending_proposal(self, **kwargs: Any) -> dict[str, Any]:
        return create_pending_proposal(context=self.context, db=self.db, **kwargs)
