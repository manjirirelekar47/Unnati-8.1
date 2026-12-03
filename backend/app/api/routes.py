"""API routes for UNNATI orders, proposals, payouts, work logs, agents, audit, and demo reset."""

from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import AsyncIterator

from fastapi import APIRouter, Depends, Header, HTTPException, Query, status
from fastapi.responses import StreamingResponse

from app.approvals import ApprovalDecision, parse_approval_reply
from app.core.auth import RequestContext, get_request_context
from app.core.config import get_settings
from app.db.database import CrossGroupAccessError, UnnatiDatabase, get_db
from app.rag import answer_question_with_rag, build_seeded_rag_store
from app.schemas.api import (
    AgentEvent,
    AuditEvent,
    CreateOrderInput,
    DemoResetResponse,
    HealthResponse,
    Order,
    OrderPayoutSummary,
    OrderReadiness,
    Proposal,
    ProposalDecisionInput,
    RagQueryRequest,
    RagQueryResponse,
    SmsApprovalRequest,
    SmsApprovalResponse,
    VoiceIntakeRequest,
    VoiceIntakeResponse,
    WorkLogInput,
    WorkLogResponse,
)
from app.voice import normalize_language, sanitize_transcript_data

router = APIRouter()


@router.get("/health", response_model=HealthResponse, tags=["health"])
def api_health(db: UnnatiDatabase = Depends(get_db)) -> HealthResponse:
    settings = get_settings()
    return HealthResponse(
        status="ok",
        mockMode=settings.mock_mode,
        dbMode=db.db_mode,
        timestamp=datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
    )


@router.post("/demo/reset", response_model=DemoResetResponse, tags=["demo"])
def demo_reset(
    ctx: RequestContext = Depends(get_request_context),
    db: UnnatiDatabase = Depends(get_db),
) -> DemoResetResponse:
    return db.reset_demo_data(group_id=ctx.group_id)


@router.get("/orders", response_model=list[Order])
def list_orders(
    ctx: RequestContext = Depends(get_request_context),
    db: UnnatiDatabase = Depends(get_db),
) -> list[Order]:
    return db.list_orders(group_id=ctx.group_id)


@router.post("/orders", response_model=Order, status_code=status.HTTP_201_CREATED)
def create_order(
    payload: CreateOrderInput,
    ctx: RequestContext = Depends(get_request_context),
    db: UnnatiDatabase = Depends(get_db),
) -> Order:
    return db.create_order(payload, ctx=ctx)


@router.get("/orders/{order_id}/readiness", response_model=OrderReadiness)
def get_order_readiness(
    order_id: str,
    ctx: RequestContext = Depends(get_request_context),
    db: UnnatiDatabase = Depends(get_db),
) -> OrderReadiness:
    try:
        readiness = db.get_order_readiness(order_id, group_id=ctx.group_id)
    except CrossGroupAccessError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    if not readiness:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order not found")
    return readiness


@router.get("/proposals", response_model=list[Proposal])
def list_proposals(
    ctx: RequestContext = Depends(get_request_context),
    db: UnnatiDatabase = Depends(get_db),
) -> list[Proposal]:
    return db.list_proposals(group_id=ctx.group_id)


@router.post("/proposals/{proposal_id}/decision", response_model=Proposal)
def decide_proposal(
    proposal_id: str,
    payload: ProposalDecisionInput,
    ctx: RequestContext = Depends(get_request_context),
    db: UnnatiDatabase = Depends(get_db),
) -> Proposal:
    try:
        proposal = db.decide_proposal(proposal_id, payload, ctx=ctx)
    except CrossGroupAccessError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    if not proposal:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Proposal not found")
    return proposal


@router.get("/orders/{order_id}/payouts", response_model=OrderPayoutSummary)
def get_order_payouts(
    order_id: str,
    ctx: RequestContext = Depends(get_request_context),
    db: UnnatiDatabase = Depends(get_db),
) -> OrderPayoutSummary:
    try:
        summary = db.get_payout_summary(order_id, group_id=ctx.group_id)
    except CrossGroupAccessError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    if not summary:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order not found")
    return summary


@router.post("/orders/{order_id}/payouts/approve", response_model=OrderPayoutSummary)
def approve_order_payouts(
    order_id: str,
    ctx: RequestContext = Depends(get_request_context),
    db: UnnatiDatabase = Depends(get_db),
) -> OrderPayoutSummary:
    try:
        summary = db.approve_payout(order_id, ctx=ctx)
    except CrossGroupAccessError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    if not summary:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order not found")
    return summary


@router.post(
    "/work-logs",
    response_model=WorkLogResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_work_log(
    payload: WorkLogInput,
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
    ctx: RequestContext = Depends(get_request_context),
    db: UnnatiDatabase = Depends(get_db),
) -> WorkLogResponse:
    try:
        recorded = db.record_work_log(
            payload, ctx=ctx, idempotency_key=idempotency_key
        )
    except CrossGroupAccessError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    if not recorded:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order not found")
    return recorded


@router.get("/agents/events", response_model=list[AgentEvent])
def list_agent_events(
    orderId: str | None = Query(default=None),
    ctx: RequestContext = Depends(get_request_context),
    db: UnnatiDatabase = Depends(get_db),
) -> list[AgentEvent]:
    try:
        return db.list_agent_events(group_id=ctx.group_id, order_id=orderId)
    except CrossGroupAccessError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc


@router.get("/agents/stream")
async def stream_agent_events(
    orderId: str | None = Query(default=None),
    ctx: RequestContext = Depends(get_request_context),
    db: UnnatiDatabase = Depends(get_db),
) -> StreamingResponse:
    try:
        events = db.list_agent_events(group_id=ctx.group_id, order_id=orderId)
    except CrossGroupAccessError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc

    async def event_generator() -> AsyncIterator[str]:
        for evt in events:
            yield f"data: {json.dumps(evt.model_dump())}\n\n"

    return StreamingResponse(event_generator(), media_type="text/event-stream")


@router.get("/audit-events", response_model=list[AuditEvent])
def list_audit_events(
    ctx: RequestContext = Depends(get_request_context),
    db: UnnatiDatabase = Depends(get_db),
) -> list[AuditEvent]:
    return db.list_audit_events(group_id=ctx.group_id)


@router.post("/voice/intake", response_model=VoiceIntakeResponse)
def voice_intake(
    payload: VoiceIntakeRequest,
    ctx: RequestContext = Depends(get_request_context),
) -> VoiceIntakeResponse:
    del ctx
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
def rag_query(
    payload: RagQueryRequest,
    ctx: RequestContext = Depends(get_request_context),
) -> RagQueryResponse:
    del ctx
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
    payload: SmsApprovalRequest,
    ctx: RequestContext = Depends(get_request_context),
    db: UnnatiDatabase = Depends(get_db),
) -> SmsApprovalResponse:
    parsed = parse_approval_reply(payload.smsText)
    if parsed.decision is ApprovalDecision.INVALID:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unrecognized SMS reply; silence or invalid text never counts as consent.",
        )
    decision = "approved" if parsed.decision is ApprovalDecision.APPROVED else "rejected"
    try:
        updated = db.decide_proposal(
            payload.proposalId,
            ProposalDecisionInput(decision=decision, channel="sms"),
            ctx=ctx,
        )
    except CrossGroupAccessError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    if not updated:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Proposal not found")
    return SmsApprovalResponse(
        proposalId=payload.proposalId,
        memberId=payload.memberId or ctx.user_id,
        decision=decision,
        quorumReached=updated.status == "approved",
    )
