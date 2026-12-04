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


class UnitOptionSchema(BaseModel):
    id: str
    label: str
    abbreviation: str


class QualityCheckSchema(BaseModel):
    id: str
    label: str
    required: bool = True
    passed: bool | None = None
    notes: str | None = None


class EnterpriseCategoryConfig(BaseModel):
    id: str
    title: str
    description: str
    image: str
    defaultUnits: list[UnitOptionSchema] = Field(default_factory=list)
    suggestedChecks: list[QualityCheckSchema] = Field(default_factory=list)


class MaterialItemSchema(BaseModel):
    name: str
    quantity: float = Field(..., ge=0)
    rate: float = Field(..., ge=0)
    unit: str = "units"


class CostEstimateRequest(BaseModel):
    orderQuantity: int = Field(..., gt=0)
    materials: list[MaterialItemSchema] = Field(default_factory=list)
    labourTotal: float | None = Field(default=None, ge=0)
    pieceRate: float | None = Field(default=None, ge=0)
    labourHours: float | None = Field(default=None, ge=0)
    hourlyRate: float | None = Field(default=None, ge=0)
    packagingCost: float = Field(default=0.0, ge=0)
    transportCost: float = Field(default=0.0, ge=0)
    utilitiesCost: float = Field(default=0.0, ge=0)
    sharedOverheadCost: float = Field(default=0.0, ge=0)
    expectedWastagePct: float = Field(default=0.0, ge=0)
    pricingMode: Literal["markup", "margin"] = "markup"
    targetPct: float = Field(default=20.0, ge=0)
    buyerOffer: float | None = Field(default=None, ge=0)
    estimatedPersonDays: float | None = Field(default=None, gt=0)
    skillLevel: str = "semi_skilled"
    version: int = 1


class CostSnapshotInput(BaseModel):
    orderId: str | None = None
    orderName: str = Field(..., min_length=1)
    orderQuantity: int = Field(..., gt=0)
    version: int = 1
    totalCost: float = Field(..., ge=0)
    recommendedPrice: float = Field(..., ge=0)
    buyerOffer: float | None = None
    status: str = "no_offer"
    breakdown: dict[str, Any] = Field(default_factory=dict)


class CostSnapshotRecord(CostSnapshotInput):
    id: str
    createdAt: str


class CreateProposalInput(BaseModel):
    orderId: str | None = None
    type: str = "pricing_quote"
    orderName: str = Field(..., min_length=1)
    orderQuantity: int = Field(default=1, gt=0)
    totalCost: str | float | None = None
    recommendedPrice: str | float = 0
    buyerOffer: str | float | None = None
    warnings: list[str] = Field(default_factory=list)
    title: str | None = None
    summary: str | None = None


class AllocationMemberInput(BaseModel):
    memberId: str
    name: str
    skills: list[str] = Field(default_factory=list)
    availableCapacity: int = Field(..., ge=0)
    currentAssignedLoad: int = Field(default=0, ge=0)
    isAvailable: bool = True
    language: str = "mr"


class AllocationRecommendRequest(BaseModel):
    taskId: str = "task-1"
    taskName: str = "SHG Task"
    requiredSkill: str = Field(..., min_length=1)
    quantityRequired: int = Field(..., gt=0)
    dueDate: str = "2026-12-12"
    fairnessVsSpeed: float = Field(default=0.5, ge=0.0, le=1.0)
    members: list[AllocationMemberInput] = Field(default_factory=list)


class AllocationApproveInput(BaseModel):
    orderId: str | None = None
    requiredSkill: str = Field(..., min_length=1)
    quantityRequired: int = Field(..., gt=0)
    allocatedTotal: int = Field(..., ge=0)
    shortfallQuantity: int = Field(default=0, ge=0)
    dueDate: str
    weights: dict[str, Any] = Field(default_factory=dict)
    assignments: list[dict[str, Any]] = Field(default_factory=list)
    auditLog: list[dict[str, Any]] = Field(default_factory=list)


class AllocationPlanRecord(AllocationApproveInput):
    id: str
    status: str = "published"
    createdAt: str


class WorkLogRecord(BaseModel):
    id: str
    orderId: str
    memberId: str
    memberName: str
    unitsCompleted: int
    hoursWorked: float
    notes: str | None = None
    status: str = "recorded"
    createdAt: str


class QualityInspectionInput(BaseModel):
    orderId: str = Field(..., min_length=1)
    inspectorName: str = Field(..., min_length=1)
    acceptedQuantity: int = Field(..., ge=0)
    reworkQuantity: int = Field(default=0, ge=0)
    rejectedQuantity: int = Field(default=0, ge=0)
    checklist: list[QualityCheckSchema] = Field(default_factory=list)
    notes: str | None = None
    passed: bool = False


class QualityInspectionRecord(QualityInspectionInput):
    id: str
    createdAt: str


class EvidenceInput(BaseModel):
    orderId: str = Field(..., min_length=1)
    title: str = Field(..., min_length=1)
    category: Literal["production", "quality", "packaging", "dispatch"] = "production"
    capturedBy: str = Field(..., min_length=1)
    notes: str | None = None
    imageDataUrl: str | None = None


class EvidenceRecord(EvidenceInput):
    id: str
    createdAt: str
