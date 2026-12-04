"""API routes for UNNATI orders, proposals, payouts, work logs, agents, voice, and RAG."""

from __future__ import annotations

import json
from typing import AsyncIterator

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse

from app.approvals import ApprovalDecision, parse_approval_reply
from app.db.database import UnnatiDatabase, get_db
from app.engines.allocation_engine import (
    AllocationWeights,
    MemberCapacityProfile,
    TaskAllocationRequest,
    recommend_allocation as compute_allocation_plan,
)
from app.engines.cost_engine import (
    CostEstimateInput,
    MaterialLineItem,
    calculate_order_cost,
)
from app.rag import answer_question_with_rag, build_seeded_rag_store
from app.voice import normalize_language, sanitize_transcript_data
from app.schemas.api import (
    AgentEvent,
    AllocationApproveInput,
    AllocationPlanRecord,
    AllocationRecommendRequest,
    CostEstimateRequest,
    CostSnapshotInput,
    CostSnapshotRecord,
    CreateOrderInput,
    CreateProposalInput,
    EnterpriseCategoryConfig,
    EvidenceInput,
    EvidenceRecord,
    Order,
    OrderPayoutSummary,
    OrderReadiness,
    Proposal,
    ProposalDecisionInput,
    QualityCheckSchema,
    QualityInspectionInput,
    QualityInspectionRecord,
    RagQueryRequest,
    RagQueryResponse,
    SmsApprovalRequest,
    SmsApprovalResponse,
    UnitOptionSchema,
    VoiceIntakeRequest,
    VoiceIntakeResponse,
    WorkLogInput,
    WorkLogRecord,
    WorkLogResponse,
)

router = APIRouter()

DEFAULT_CATEGORIES: list[EnterpriseCategoryConfig] = [
    EnterpriseCategoryConfig(
        id="garments",
        title="Garments",
        description="School uniforms, cotton totes, handloom stoles, and tailored batch orders.",
        image="/images/shg-garments.jpg",
        defaultUnits=[
            UnitOptionSchema(id="pieces", label="pieces", abbreviation="pcs"),
            UnitOptionSchema(id="sets", label="sets", abbreviation="sets"),
            UnitOptionSchema(id="dozens", label="dozens", abbreviation="doz"),
        ],
        suggestedChecks=[
            QualityCheckSchema(id="chk-size", label="Size & measurements match order sheet", required=True),
            QualityCheckSchema(id="chk-finish", label="Clean seams and pressed finish", required=True),
            QualityCheckSchema(id="chk-pack", label="Folded and labelled per bundle", required=False),
        ],
    ),
    EnterpriseCategoryConfig(
        id="food",
        title="Food products",
        description="Pickles, papad, spice blends, millet snacks, and dry packaged staples.",
        image="/images/shg-food.jpg",
        defaultUnits=[
            UnitOptionSchema(id="jars", label="jars", abbreviation="jars"),
            UnitOptionSchema(id="kg", label="kg", abbreviation="kg"),
            UnitOptionSchema(id="packs", label="packs", abbreviation="packs"),
            UnitOptionSchema(id="litres", label="litres", abbreviation="L"),
        ],
        suggestedChecks=[
            QualityCheckSchema(id="chk-seal", label="Airtight seal and tamper check passed", required=True),
            QualityCheckSchema(id="chk-weight", label="Net weight matches label", required=True),
            QualityCheckSchema(id="chk-date", label="Batch & best-before date stamped clearly", required=True),
        ],
    ),
    EnterpriseCategoryConfig(
        id="crafts",
        title="Handmade crafts",
        description="Woven baskets, painted pottery, natural-fibre decor, and gift sets.",
        image="/images/shg-crafts.jpg",
        defaultUnits=[
            UnitOptionSchema(id="pieces", label="pieces", abbreviation="pcs"),
            UnitOptionSchema(id="sets", label="sets", abbreviation="sets"),
        ],
        suggestedChecks=[
            QualityCheckSchema(id="chk-surface", label="Surface finish even and crack-free", required=True),
            QualityCheckSchema(id="chk-cushion", label="Protective wrapping ready for transit", required=True),
        ],
    ),
]


@router.get("/categories", response_model=list[EnterpriseCategoryConfig])
def list_categories() -> list[EnterpriseCategoryConfig]:
    return DEFAULT_CATEGORIES


@router.get("/orders", response_model=list[Order])
def list_orders(db: UnnatiDatabase = Depends(get_db)) -> list[Order]:
    return db.list_orders()


@router.post("/orders", response_model=Order, status_code=201)
def create_order(
    payload: CreateOrderInput, db: UnnatiDatabase = Depends(get_db)
) -> Order:
    return db.create_order(payload)


@router.get("/orders/{order_id}/readiness", response_model=OrderReadiness)
def get_order_readiness(
    order_id: str, db: UnnatiDatabase = Depends(get_db)
) -> OrderReadiness:
    readiness = db.get_order_readiness(order_id)
    if not readiness:
        raise HTTPException(status_code=404, detail="Order not found")
    return readiness


@router.get("/proposals", response_model=list[Proposal])
def list_proposals(db: UnnatiDatabase = Depends(get_db)) -> list[Proposal]:
    return db.list_proposals()


@router.post("/proposals", response_model=Proposal, status_code=201)
def create_proposal(
    payload: CreateProposalInput, db: UnnatiDatabase = Depends(get_db)
) -> Proposal:
    return db.create_proposal(payload)


@router.post("/proposals/{proposal_id}/decision", response_model=Proposal)
def decide_proposal(
    proposal_id: str,
    payload: ProposalDecisionInput,
    db: UnnatiDatabase = Depends(get_db),
) -> Proposal:
    proposal = db.decide_proposal(proposal_id, payload)
    if not proposal:
        raise HTTPException(status_code=404, detail="Proposal not found")
    return proposal


@router.get("/orders/{order_id}/payouts", response_model=OrderPayoutSummary)
def get_order_payouts(
    order_id: str, db: UnnatiDatabase = Depends(get_db)
) -> OrderPayoutSummary:
    summary = db.get_payout_summary(order_id)
    if not summary:
        raise HTTPException(status_code=404, detail="Order not found")
    return summary


@router.post("/orders/{order_id}/payouts/approve", response_model=OrderPayoutSummary)
def approve_order_payouts(
    order_id: str, db: UnnatiDatabase = Depends(get_db)
) -> OrderPayoutSummary:
    summary = db.approve_payout(order_id)
    if not summary:
        raise HTTPException(status_code=404, detail="Order not found")
    return summary


@router.get("/work-logs", response_model=list[WorkLogRecord])
def list_work_logs(
    orderId: str | None = Query(default=None),
    db: UnnatiDatabase = Depends(get_db),
) -> list[WorkLogRecord]:
    return db.list_work_logs(order_id=orderId)


@router.post("/work-logs", response_model=WorkLogResponse, status_code=201)
def create_work_log(
    payload: WorkLogInput, db: UnnatiDatabase = Depends(get_db)
) -> WorkLogResponse:
    return db.record_work_log(payload)


@router.post("/costing/estimate")
def estimate_cost(payload: CostEstimateRequest) -> dict[str, object]:
    try:
        items = [
            MaterialLineItem(
                name=m.name,
                quantity=str(m.quantity),
                rate=str(m.rate),
                unit=m.unit,
            )
            for m in payload.materials
        ]
        result = calculate_order_cost(
            CostEstimateInput(
                order_quantity=payload.orderQuantity,
                materials=items,
                labour_total=str(payload.labourTotal) if payload.labourTotal is not None else None,
                piece_rate=str(payload.pieceRate) if payload.pieceRate is not None else None,
                labour_hours=str(payload.labourHours) if payload.labourHours is not None else None,
                hourly_rate=str(payload.hourlyRate) if payload.hourlyRate is not None else None,
                packaging_cost=str(payload.packagingCost),
                transport_cost=str(payload.transportCost),
                utilities_cost=str(payload.utilitiesCost),
                shared_overhead_cost=str(payload.sharedOverheadCost),
                expected_wastage_pct=str(payload.expectedWastagePct),
                pricing_mode=payload.pricingMode,
                target_pct=str(payload.targetPct),
                buyer_offer=str(payload.buyerOffer) if payload.buyerOffer is not None else None,
                estimated_person_days=(
                    str(payload.estimatedPersonDays)
                    if payload.estimatedPersonDays is not None
                    else None
                ),
                skill_level=payload.skillLevel,
                version=payload.version,
            )
        )
        return result.to_dict()
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.get("/costing/snapshots", response_model=list[CostSnapshotRecord])
def list_cost_snapshots(db: UnnatiDatabase = Depends(get_db)) -> list[CostSnapshotRecord]:
    return db.list_cost_snapshots()


@router.post("/costing/snapshots", response_model=CostSnapshotRecord, status_code=201)
def create_cost_snapshot(
    payload: CostSnapshotInput, db: UnnatiDatabase = Depends(get_db)
) -> CostSnapshotRecord:
    return db.save_cost_snapshot(payload)


@router.post("/allocation/recommend")
def recommend_allocation(payload: AllocationRecommendRequest) -> dict[str, object]:
    try:
        weights = AllocationWeights.from_fairness_slider(payload.fairnessVsSpeed)
        members = [
            MemberCapacityProfile(
                member_id=m.memberId,
                name=m.name,
                skills=tuple(m.skills),
                available_capacity=m.availableCapacity,
                current_assigned_load=m.currentAssignedLoad,
                is_available=m.isAvailable,
                language=m.language,
            )
            for m in payload.members
        ]
        result = compute_allocation_plan(
            TaskAllocationRequest(
                task_id=payload.taskId,
                task_name=payload.taskName,
                required_skill=payload.requiredSkill,
                quantity_required=payload.quantityRequired,
                due_date=payload.dueDate,
            ),
            members,
            weights=weights,
        )
        return result.to_dict()
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.get("/allocation/plans", response_model=list[AllocationPlanRecord])
def list_allocation_plans(db: UnnatiDatabase = Depends(get_db)) -> list[AllocationPlanRecord]:
    return db.list_allocation_plans()


@router.post("/allocation/approve", response_model=AllocationPlanRecord, status_code=201)
def approve_allocation_plan(
    payload: AllocationApproveInput, db: UnnatiDatabase = Depends(get_db)
) -> AllocationPlanRecord:
    return db.save_allocation_plan(payload)


@router.get("/quality/inspections", response_model=list[QualityInspectionRecord])
def list_quality_inspections(
    orderId: str | None = Query(default=None),
    db: UnnatiDatabase = Depends(get_db),
) -> list[QualityInspectionRecord]:
    return db.list_quality_inspections(order_id=orderId)


@router.post("/quality/inspections", response_model=QualityInspectionRecord, status_code=201)
def create_quality_inspection(
    payload: QualityInspectionInput, db: UnnatiDatabase = Depends(get_db)
) -> QualityInspectionRecord:
    return db.record_quality_inspection(payload)


@router.get("/evidence", response_model=list[EvidenceRecord])
def list_evidence(
    orderId: str | None = Query(default=None),
    db: UnnatiDatabase = Depends(get_db),
) -> list[EvidenceRecord]:
    return db.list_evidence(order_id=orderId)


@router.post("/evidence", response_model=EvidenceRecord, status_code=201)
def create_evidence(
    payload: EvidenceInput, db: UnnatiDatabase = Depends(get_db)
) -> EvidenceRecord:
    return db.record_evidence(payload)


@router.get("/agents/events", response_model=list[AgentEvent])
def list_agent_events(
    orderId: str | None = Query(default=None),
    order_id: str | None = Query(default=None),
    db: UnnatiDatabase = Depends(get_db),
) -> list[AgentEvent]:
    return db.list_agent_events(order_id=orderId or order_id)


@router.get("/agents/stream")
async def stream_agent_events(
    orderId: str | None = Query(default=None),
    order_id: str | None = Query(default=None),
    db: UnnatiDatabase = Depends(get_db),
) -> StreamingResponse:
    resolved_order_id = orderId or order_id

    async def event_generator() -> AsyncIterator[str]:
        events = db.list_agent_events(order_id=resolved_order_id)
        for evt in events:
            yield f"data: {json.dumps(evt.model_dump())}\n\n"

    return StreamingResponse(event_generator(), media_type="text/event-stream")


@router.post("/voice/intake", response_model=VoiceIntakeResponse)
def voice_intake(payload: VoiceIntakeRequest) -> VoiceIntakeResponse:
    cleaned, _ = sanitize_transcript_data(payload.transcript)
    lang = normalize_language(payload.locale.split("-")[0])
    intent = (
        "create_order"
        if any(w in cleaned.lower() for w in ("order", "bag", "kg", "turmeric"))
        else "general_query"
    )
    return VoiceIntakeResponse(
        transcript=cleaned,
        locale=lang,
        intent=intent,
        extracted={"rawLength": len(cleaned)},
    )


@router.post("/rag/query", response_model=RagQueryResponse)
def rag_query(payload: RagQueryRequest) -> RagQueryResponse:
    store = build_seeded_rag_store()
    result = answer_question_with_rag(
        payload.query, store=store, top_k=payload.topK
    )
    matches = [
        {
            "source": getattr(c, "title", getattr(c, "doc_id", "unknown")),
            "score": round(getattr(c, "score", 0.0), 4),
            "snippet": getattr(c, "excerpt", getattr(c, "text", "")),
        }
        for c in result.citations
    ]
    return RagQueryResponse(query=payload.query, matches=matches)


@router.post("/approvals/sms", response_model=SmsApprovalResponse)
def sms_approval(
    payload: SmsApprovalRequest, db: UnnatiDatabase = Depends(get_db)
) -> SmsApprovalResponse:
    parsed = parse_approval_reply(payload.smsText)
    decision = "approved" if parsed.decision == ApprovalDecision.APPROVE else "rejected"
    updated = db.decide_proposal(
        payload.proposalId,
        ProposalDecisionInput(decision=decision, memberId=payload.memberId, channel="sms"),
    )
    if not updated:
        raise HTTPException(status_code=404, detail="Proposal not found")
    return SmsApprovalResponse(
        proposalId=payload.proposalId,
        memberId=payload.memberId,
        decision=decision,
        quorumReached=updated.status == "approved",
    )
