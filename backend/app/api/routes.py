"""API routes for UNNATI orders, proposals, payouts, work logs, agents, voice, and RAG."""

from __future__ import annotations

import json
from typing import AsyncIterator

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse

from app.approvals import ApprovalDecision, parse_approval_reply
from app.db.database import UnnatiDatabase, get_db
from app.rag import answer_question_with_rag, build_seeded_rag_store
from app.voice import normalize_language, sanitize_transcript_data
from app.schemas.api import (
    AgentEvent,
    CreateOrderInput,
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

router = APIRouter()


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


@router.post("/work-logs", response_model=WorkLogResponse, status_code=201)
def create_work_log(
    payload: WorkLogInput, db: UnnatiDatabase = Depends(get_db)
) -> WorkLogResponse:
    return db.record_work_log(payload)


@router.get("/agents/events", response_model=list[AgentEvent])
def list_agent_events(
    orderId: str | None = Query(default=None),
    db: UnnatiDatabase = Depends(get_db),
) -> list[AgentEvent]:
    return db.list_agent_events(order_id=orderId)


@router.get("/agents/stream")
async def stream_agent_events(
    orderId: str | None = Query(default=None),
    db: UnnatiDatabase = Depends(get_db),
) -> StreamingResponse:
    async def event_generator() -> AsyncIterator[str]:
        events = db.list_agent_events(order_id=orderId)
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
