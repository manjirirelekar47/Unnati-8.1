"""Pydantic v2 schemas matching UNNATI frontend contracts & deterministic engines."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field, field_validator

from app.engines.money import MoneyInput, format_inr


def _to_inr(value: MoneyInput, *, field_name: str = "amount") -> str:
    return format_inr(value, field_name=field_name)


class HealthResponse(BaseModel):
    status: Literal["ok", "degraded"] = "ok"
    mockMode: bool = True
    dbMode: str = "sqlite"
    timestamp: str


class DemoResetResponse(BaseModel):
    status: Literal["reset"] = "reset"
    groupId: str
    seededOrders: int
    seededProposals: int
    seededMembers: int
    timestamp: str


class UnitOption(BaseModel):
    id: str
    label: str
    abbreviation: str


class QualityCheckItem(BaseModel):
    id: str
    label: str
    required: bool = True
    passed: bool | None = None
    notes: str | None = None


class OrderItemSchema(BaseModel):
    id: str
    productCategoryId: str
    categoryLabel: str
    productName: str
    quantity: int = Field(..., gt=0)
    unit: UnitOption
    qualityChecklist: list[QualityCheckItem] = Field(default_factory=list)


class OrderItemInput(BaseModel):
    productCategoryId: str = "general"
    categoryLabel: str = "General"
    productName: str = Field(..., min_length=1)
    quantity: int = Field(..., gt=0)
    unit: UnitOption
    qualityChecklist: list[QualityCheckItem] = Field(default_factory=list)


class CreateOrderInput(BaseModel):
    title: str = Field(..., min_length=1)
    category: str = Field(default="General", min_length=1)
    categoryLabel: str | None = None
    quantity: int | None = Field(default=None, gt=0)
    unit: str | UnitOption = "units"
    deadlineDays: int = Field(default=14, gt=0)
    dueDate: str | None = None
    quotedRatePerUnit: str | int | float | None = None
    totalAmount: str | int | float | None = None
    buyerName: str = Field(default="Institutional Buyer")
    shgName: str = Field(default="Demo SHG")
    notes: str | None = None
    qualityChecklist: list[QualityCheckItem] = Field(default_factory=list)
    items: list[OrderItemInput] = Field(default_factory=list)

    @field_validator("quotedRatePerUnit")
    @classmethod
    def _validate_rate(cls, v: str | int | float | None) -> str | None:
        if v is None:
            return None
        return _to_inr(v, field_name="quotedRatePerUnit")

    @field_validator("totalAmount")
    @classmethod
    def _validate_total(cls, v: str | int | float | None) -> str | None:
        if v is None:
            return None
        return _to_inr(v, field_name="totalAmount")


class Order(BaseModel):
    id: str
    groupId: str
    code: str
    title: str
    category: str
    categoryLabel: str
    quantity: int
    unit: str
    unitMeta: UnitOption
    deadlineDays: int
    dueDate: str
    quotedRatePerUnit: str
    totalAmount: str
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
    fairWageFloorPerUnit: str | None = None
    estimatedMarginPct: str | None = None
    qualityChecklist: list[QualityCheckItem] = Field(default_factory=list)
    items: list[OrderItemSchema] = Field(default_factory=list)
    buyerPaid: bool = False
    qualityPassed: bool = False
    quorumApproved: bool = False
    createdAt: str
    updatedAt: str


class OrderReadiness(BaseModel):
    orderId: str
    orderedQuantity: int = 0
    loggedQuantity: int = 0
    inspectedQuantity: int = 0
    acceptedQuantity: int = 0
    reworkQuantity: int = 0
    rejectedQuantity: int = 0
    pendingProductionQuantity: int = 0
    pendingInspectionQuantity: int = 0
    readyForProduction: bool
    costingComplete: bool
    allocationComplete: bool
    quorumApproved: bool
    dispatchReady: bool = False
    blockers: list[str] = Field(default_factory=list)


class Proposal(BaseModel):
    id: str
    groupId: str
    orderId: str
    proposalType: Literal[
        "pricing_quote",
        "allocation_plan",
        "payout_release",
        "buyer_counter",
        "quality_rework",
        "rescue_plan",
    ] = "pricing_quote"
    title: str
    summary: str
    plainExplanation: str = ""
    proposedRatePerUnit: str
    fairWageFloorPerUnit: str
    totalCost: str | None = None
    recommendedPrice: str | None = None
    buyerOffer: str | None = None
    warnings: list[str] = Field(default_factory=list)
    status: Literal["pending", "approved", "rejected", "expired"]
    approvalsCount: int = 0
    requiredQuorum: int = 3
    expiresAt: str
    createdAt: str
    updatedAt: str


class ProposalDecisionInput(BaseModel):
    decision: Literal["approved", "rejected"]
    channel: Literal["app", "sms", "voice"] = "app"
    comment: str | None = None


class PayoutMemberItem(BaseModel):
    memberId: str
    memberName: str
    taskName: str = "Order contribution"
    loggedQuantity: int = 0
    acceptedQuantity: int = 0
    reworkQuantity: int = 0
    rejectedQuantity: int = 0
    unitLabel: str = "units"
    pieceRate: str
    grossAmount: str
    bonus: str = "0.00"
    deductions: str = "0.00"
    netAmount: str
    stage: Literal[
        "work_done", "quality_passed", "buyer_paid", "payout_approved"
    ] = "work_done"
    status: Literal["pending", "approved", "paid"] = "pending"
    explanationText: str = ""
    explanationFacts: dict[str, Any] = Field(default_factory=dict)


class OrderPayoutSummary(BaseModel):
    orderId: str
    groupId: str
    stage: Literal[
        "work_done", "quality_passed", "buyer_paid", "payout_approved"
    ] = "work_done"
    qualityPassed: bool = False
    buyerPaid: bool = False
    quorumApproved: bool = False
    releaseAllowed: bool = False
    totalGrossPayout: str
    totalDeductions: str = "0.00"
    totalNetPayout: str
    totalUnits: int
    status: Literal["pending", "approved", "disbursed"]
    members: list[PayoutMemberItem] = Field(default_factory=list)


class WorkLogInput(BaseModel):
    orderId: str
    memberId: str | None = None
    memberName: str = "SHG Member"
    unitsCompleted: int = Field(..., gt=0)
    unit: str = "units"
    hoursWorked: float = Field(default=4.0, gt=0)
    notes: str | None = None


class WorkLogResponse(BaseModel):
    id: str
    orderId: str
    groupId: str
    unitsCompleted: int
    status: Literal["recorded", "verified"] = "recorded"
    deduplicated: bool = False


class AgentEvent(BaseModel):
    id: str
    groupId: str
    orderId: str | None = None
    agentName: str
    eventType: str
    message: str
    status: Literal["running", "completed", "waiting_human", "failed"] = "completed"
    requiresApproval: bool = False
    timestamp: str
    metadata: dict[str, Any] = Field(default_factory=dict)


class AuditEvent(BaseModel):
    id: str
    groupId: str
    entityType: str
    entityId: str
    action: str
    actorId: str
    actorRole: str
    details: dict[str, Any] = Field(default_factory=dict)
    createdAt: str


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
    memberId: str | None = None
    smsText: str = Field(..., min_length=1)


class SmsApprovalResponse(BaseModel):
    proposalId: str
    memberId: str
    decision: str
    quorumReached: bool
