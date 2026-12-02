"""Pydantic v2 schemas matching the UNNATI frontend & engine contracts."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field


class HealthResponse(BaseModel):
    status: Literal["ok", "degraded"] = "ok"
    mockMode: bool = True
    timestamp: str


class CreateOrderInput(BaseModel):
    title: str = Field(..., min_length=1)
    category: str = Field(..., min_length=1)
    quantity: int = Field(..., gt=0)
    unit: str = Field(default="units")
    deadlineDays: int = Field(default=14, gt=0)
    quotedRatePerUnit: float = Field(..., ge=0)
    buyerName: str = Field(default="Institutional Buyer")
    shgName: str = Field(default="Unnati Mahila SHG")
    notes: str | None = None


class Order(BaseModel):
    id: str
    title: str
    category: str
    quantity: int
    unit: str
    deadlineDays: int
    quotedRatePerUnit: float
    buyerName: str
    shgName: str
    status: Literal[
        "intake",
        "costing",
        "awaiting_approval",
        "in_production",
        "quality_check",
        "payout_ready",
        "completed",
    ]
    fairWageFloorPerUnit: float | None = None
    estimatedMarginPct: float | None = None
    createdAt: str
    updatedAt: str


class OrderReadiness(BaseModel):
    orderId: str
    readyForProduction: bool
    costingComplete: bool
    allocationComplete: bool
    quorumApproved: bool
    blockers: list[str] = Field(default_factory=list)


class Proposal(BaseModel):
    id: str
    orderId: str
    title: str
    summary: str
    proposedRatePerUnit: float
    fairWageFloorPerUnit: float
    status: Literal["pending", "approved", "rejected"]
    approvalsCount: int = 0
    requiredQuorum: int = 3
    createdAt: str


class ProposalDecisionInput(BaseModel):
    decision: Literal["approved", "rejected"]
    memberId: str = Field(default="member-1")
    channel: Literal["app", "sms", "voice"] = "app"
    comment: str | None = None


class PayoutMemberItem(BaseModel):
    memberId: str
    memberName: str
    unitsCompleted: int
    grossAmount: float
    deductions: float = 0.0
    netAmount: float
    status: Literal["pending", "approved", "paid"]


class OrderPayoutSummary(BaseModel):
    orderId: str
    totalNetPayout: float
    totalUnits: int
    status: Literal["pending", "approved", "disbursed"]
    members: list[PayoutMemberItem] = Field(default_factory=list)


class WorkLogInput(BaseModel):
    orderId: str
    memberId: str
    memberName: str = "SHG Member"
    unitsCompleted: int = Field(..., gt=0)
    hoursWorked: float = Field(default=4.0, gt=0)
    notes: str | None = None


class WorkLogResponse(BaseModel):
    id: str
    status: Literal["recorded", "verified"] = "recorded"


class AgentEvent(BaseModel):
    id: str
    orderId: str | None = None
    agentName: str
    eventType: str
    message: str
    timestamp: str
    metadata: dict[str, Any] = Field(default_factory=dict)


class VoiceIntakeRequest(BaseModel):
    transcript: str = Field(..., min_length=1)
    locale: str = Field(default="hi-IN")


class VoiceIntakeResponse(BaseModel):
    transcript: str
    locale: str
    intent: str
    extracted: dict[str, Any] = Field(default_factory=dict)


class RagQueryRequest(BaseModel):
    query: str = Field(..., min_length=1)
    topK: int = Field(default=3, ge=1, le=10)


class RagQueryResponse(BaseModel):
    query: str
    matches: list[dict[str, Any]] = Field(default_factory=list)


class SmsApprovalRequest(BaseModel):
    proposalId: str
    memberId: str
    smsText: str = Field(..., min_length=1)


class SmsApprovalResponse(BaseModel):
    proposalId: str
    memberId: str
    decision: str
    quorumReached: bool
