"""Pydantic v2 schemas matching UNNATI frontend contracts & deterministic engines."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field, field_validator, model_validator

from app.engines.money import MoneyInput, format_inr, to_decimal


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
    # Mirrored snake_case fields matching frontend/src/types/api.ts OrderReadiness
    order_id: str | None = None
    ordered_quantity: int | None = None
    logged_quantity: int | None = None
    inspected_quantity: int | None = None
    accepted_quantity: int | None = None
    rework_quantity: int | None = None
    rejected_quantity: int | None = None
    pending_production_quantity: int | None = None
    pending_inspection_quantity: int | None = None
    dispatch_ready: bool | None = None
    block_reasons: list[str] | None = None

    @model_validator(mode="after")
    def _sync_readiness_aliases(self) -> OrderReadiness:
        self.order_id = self.order_id or self.orderId
        self.ordered_quantity = (
            self.orderedQuantity
            if self.ordered_quantity is None
            else self.ordered_quantity
        )
        self.logged_quantity = (
            self.loggedQuantity
            if self.logged_quantity is None
            else self.logged_quantity
        )
        self.inspected_quantity = (
            self.inspectedQuantity
            if self.inspected_quantity is None
            else self.inspected_quantity
        )
        self.accepted_quantity = (
            self.acceptedQuantity
            if self.accepted_quantity is None
            else self.accepted_quantity
        )
        self.rework_quantity = (
            self.reworkQuantity
            if self.rework_quantity is None
            else self.rework_quantity
        )
        self.rejected_quantity = (
            self.rejectedQuantity
            if self.rejected_quantity is None
            else self.rejected_quantity
        )
        self.pending_production_quantity = (
            self.pendingProductionQuantity
            if self.pending_production_quantity is None
            else self.pending_production_quantity
        )
        self.pending_inspection_quantity = (
            self.pendingInspectionQuantity
            if self.pending_inspection_quantity is None
            else self.pending_inspection_quantity
        )
        self.dispatch_ready = (
            self.dispatchReady
            if self.dispatch_ready is None
            else self.dispatch_ready
        )
        if self.block_reasons is None:
            self.block_reasons = list(self.blockers)
        return self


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
    type: str | None = None
    title: str
    orderName: str = ""
    categoryLabel: str = ""
    summary: str
    plainExplanation: str = ""
    proposedRatePerUnit: str
    fairWageFloorPerUnit: str
    totalCost: str | None = None
    recommendedPrice: str | None = None
    buyerOffer: str | None = None
    quantity: int | None = None
    unitLabel: str | None = None
    warnings: list[str] = Field(default_factory=list)
    status: Literal["pending", "approved", "rejected", "expired"]
    approvalsCount: int = 0
    requiredQuorum: int = 3
    approvalsReceived: int | None = None
    approvalsRequired: int | None = None
    expiresAt: str
    createdAt: str
    updatedAt: str

    @model_validator(mode="after")
    def _sync_proposal_aliases(self) -> Proposal:
        self.type = self.type or self.proposalType
        self.approvalsReceived = (
            self.approvalsCount
            if self.approvalsReceived is None
            else self.approvalsReceived
        )
        self.approvalsRequired = (
            self.requiredQuorum
            if self.approvalsRequired is None
            else self.approvalsRequired
        )
        return self


class CreateProposalInput(BaseModel):
    orderId: str | None = None
    proposalType: Literal[
        "pricing_quote",
        "allocation_plan",
        "payout_release",
        "buyer_counter",
        "quality_rework",
        "rescue_plan",
    ] | None = None
    type: Literal[
        "pricing_quote",
        "allocation_plan",
        "payout_release",
        "buyer_counter",
        "quality_rework",
        "rescue_plan",
    ] | None = None
    title: str | None = None
    orderName: str | None = None
    orderQuantity: int | None = Field(default=None, gt=0)
    quantity: int | None = Field(default=None, gt=0)
    summary: str | None = None
    plainExplanation: str | None = None
    proposedRatePerUnit: str | int | float | None = None
    fairWageFloorPerUnit: str | int | float | None = None
    totalCost: str | int | float | None = None
    recommendedPrice: str | int | float | None = None
    buyerOffer: str | int | float | None = None
    warnings: list[str] = Field(default_factory=list)
    requiredQuorum: int = Field(default=3, ge=1)
    payload: dict[str, Any] = Field(default_factory=dict)

    @field_validator("proposedRatePerUnit")
    @classmethod
    def _validate_proposed_rate(cls, v: str | int | float | None) -> str | None:
        if v is None:
            return None
        return _to_inr(v, field_name="proposedRatePerUnit")

    @field_validator("fairWageFloorPerUnit")
    @classmethod
    def _validate_floor_rate(cls, v: str | int | float | None) -> str | None:
        if v is None:
            return None
        return _to_inr(v, field_name="fairWageFloorPerUnit")

    @field_validator("totalCost")
    @classmethod
    def _validate_proposal_total_cost(cls, v: str | int | float | None) -> str | None:
        if v is None:
            return None
        return _to_inr(v, field_name="totalCost")

    @field_validator("recommendedPrice")
    @classmethod
    def _validate_proposal_recommended_price(
        cls, v: str | int | float | None
    ) -> str | None:
        if v is None:
            return None
        return _to_inr(v, field_name="recommendedPrice")

    @field_validator("buyerOffer")
    @classmethod
    def _validate_proposal_buyer_offer(cls, v: str | int | float | None) -> str | None:
        if v is None:
            return None
        return _to_inr(v, field_name="buyerOffer")

    @property
    def resolved_proposal_type(self) -> str:
        return self.proposalType or self.type or "pricing_quote"

    @property
    def resolved_quantity(self) -> int | None:
        return self.orderQuantity if self.orderQuantity is not None else self.quantity


class ProposalDecisionInput(BaseModel):
    decision: Literal["approved", "rejected"]
    channel: Literal["app", "sms", "voice"] = "app"
    comment: str | None = None
    note: str | None = None

    @property
    def effective_comment(self) -> str | None:
        return self.comment if self.comment is not None else self.note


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
    # Mirrored snake_case fields matching frontend/src/types/api.ts MemberPayoutItem
    member_id: str | None = None
    member_name: str | None = None
    task_name: str | None = None
    logged_quantity: int | None = None
    accepted_quantity: int | None = None
    rework_quantity: int | None = None
    rejected_quantity: int | None = None
    unit_label: str | None = None
    piece_rate: str | None = None
    gross_piece_earnings: str | None = None
    net_payout: str | None = None
    explanation_facts: dict[str, Any] | None = None
    plain_explanation: str | None = None

    @model_validator(mode="after")
    def _sync_member_payout_aliases(self) -> PayoutMemberItem:
        self.member_id = self.member_id or self.memberId
        self.member_name = self.member_name or self.memberName
        self.task_name = self.task_name or self.taskName
        self.logged_quantity = (
            self.loggedQuantity
            if self.logged_quantity is None
            else self.logged_quantity
        )
        self.accepted_quantity = (
            self.acceptedQuantity
            if self.accepted_quantity is None
            else self.accepted_quantity
        )
        self.rework_quantity = (
            self.reworkQuantity
            if self.rework_quantity is None
            else self.rework_quantity
        )
        self.rejected_quantity = (
            self.rejectedQuantity
            if self.rejected_quantity is None
            else self.rejected_quantity
        )
        self.unit_label = self.unit_label or self.unitLabel
        self.piece_rate = self.piece_rate or self.pieceRate
        self.gross_piece_earnings = self.gross_piece_earnings or self.grossAmount
        self.net_payout = self.net_payout or self.netAmount
        if self.explanation_facts is None:
            self.explanation_facts = dict(self.explanationFacts)
        self.plain_explanation = (
            self.explanationText
            if self.plain_explanation is None
            else self.plain_explanation
        )
        return self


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
    # Mirrored snake_case fields matching frontend/src/types/api.ts OrderPayoutSummary
    order_id: str | None = None
    order_title: str | None = None
    unit_label: str | None = None
    quality_passed: bool | None = None
    buyer_paid: bool | None = None
    quorum_approved: bool | None = None
    release_allowed: bool | None = None
    total_logged_units: int | None = None
    total_accepted_units: int | None = None
    total_rework_units: int | None = None
    total_rejected_units: int | None = None
    total_gross_payout: str | None = None
    total_deductions: str | None = None
    total_net_payout: str | None = None
    items: list[PayoutMemberItem] | None = None

    @model_validator(mode="after")
    def _sync_payout_summary_aliases(self) -> OrderPayoutSummary:
        self.order_id = self.order_id or self.orderId
        self.quality_passed = (
            self.qualityPassed if self.quality_passed is None else self.quality_passed
        )
        self.buyer_paid = (
            self.buyerPaid if self.buyer_paid is None else self.buyer_paid
        )
        self.quorum_approved = (
            self.quorumApproved
            if self.quorum_approved is None
            else self.quorum_approved
        )
        self.release_allowed = (
            self.releaseAllowed
            if self.release_allowed is None
            else self.release_allowed
        )
        self.total_gross_payout = self.total_gross_payout or self.totalGrossPayout
        self.total_deductions = self.total_deductions or self.totalDeductions
        self.total_net_payout = self.total_net_payout or self.totalNetPayout
        if self.items is None:
            self.items = list(self.members)
        if self.total_logged_units is None:
            self.total_logged_units = (
                sum(m.loggedQuantity for m in self.members)
                if self.members
                else self.totalUnits
            )
        if self.total_accepted_units is None:
            self.total_accepted_units = (
                sum(m.acceptedQuantity for m in self.members)
                if self.members
                else self.totalUnits
            )
        if self.total_rework_units is None:
            self.total_rework_units = sum(m.reworkQuantity for m in self.members)
        if self.total_rejected_units is None:
            self.total_rejected_units = sum(m.rejectedQuantity for m in self.members)
        return self


class WorkLogInput(BaseModel):
    orderId: str
    itemId: str | None = None
    memberId: str | None = None
    memberName: str = "SHG Member"
    taskName: str | None = None
    unitsCompleted: int | None = Field(default=None, gt=0)
    quantity: int | None = Field(default=None, gt=0)
    unit: str | None = None
    unitLabel: str | None = None
    hoursWorked: float = Field(default=4.0, gt=0)
    notes: str | None = None

    @model_validator(mode="after")
    def _resolve_quantity_and_unit(self) -> WorkLogInput:
        qty = self.unitsCompleted if self.unitsCompleted is not None else self.quantity
        if qty is None or qty <= 0:
            raise ValueError("Provide a positive unitsCompleted or quantity.")
        self.unitsCompleted = qty
        self.quantity = qty
        resolved_unit = (self.unit or self.unitLabel or "units").strip() or "units"
        self.unit = resolved_unit
        self.unitLabel = resolved_unit
        return self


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
    orderTitle: str | None = None
    agentName: str
    eventType: str
    stepTitle: str | None = None
    message: str
    plainExplanation: str | None = None
    status: Literal["running", "completed", "waiting_human", "failed"] = "completed"
    requiresApproval: bool = False
    timestamp: str
    metadata: dict[str, Any] = Field(default_factory=dict)

    @model_validator(mode="after")
    def _sync_agent_event_aliases(self) -> AgentEvent:
        if not self.stepTitle:
            self.stepTitle = self.eventType.replace("_", " ").strip().title()
        if self.plainExplanation is None:
            self.plainExplanation = self.message
        return self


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


class TtsRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=2000)
    lang: str = Field(default="mr-IN", min_length=2, max_length=20)


class RagQueryRequest(BaseModel):
    query: str = Field(..., min_length=1)
    topK: int = Field(default=3, ge=1, le=10)
    docType: str | None = None
    language: str = "en"


class RagQueryResponse(BaseModel):
    query: str
    found: bool = True
    answer: str = ""
    citations: list[dict[str, Any]] = Field(default_factory=list)
    matches: list[dict[str, Any]] = Field(default_factory=list)


class RagIngestRequest(BaseModel):
    docId: str | None = None
    title: str = Field(..., min_length=1)
    docType: Literal[
        "buyer_spec", "group_rules", "wage_notification", "faq", "general"
    ] = "buyer_spec"
    language: Literal["en", "mr", "hi"] = "en"
    content: str = Field(..., min_length=10)
    metadata: dict[str, Any] = Field(default_factory=dict)


class RagIngestResponse(BaseModel):
    docId: str
    title: str
    docType: str
    chunksCreated: int
    totalDocuments: int


class SmsApprovalRequest(BaseModel):
    proposalId: str | None = None
    approvalRequestId: str | None = None
    memberId: str | None = None
    smsText: str = Field(..., min_length=1)

    @model_validator(mode="after")
    def _require_target(self) -> SmsApprovalRequest:
        if not self.proposalId and not self.approvalRequestId:
            raise ValueError("Provide either proposalId or approvalRequestId.")
        return self


class SmsApprovalResponse(BaseModel):
    proposalId: str | None = None
    approvalRequestId: str | None = None
    memberId: str
    decision: str
    quorumStatus: str = "pending"
    quorumReached: bool
    yesCount: int = 0
    noCount: int = 0
    requiredApprovals: int = 0
    totalEligibleMembers: int = 0
    pendingCount: int = 0


# ---------------------------------------------------------------------------
# Step 3 Schemas: Categories, Groups/Members, Costing, Allocation, Quality,
# Disputes, Approval Requests, Agents, Risk/Monitor, Evidence & Demo Accounts
# ---------------------------------------------------------------------------


class EnterpriseCategoryConfig(BaseModel):
    id: str
    title: str
    description: str
    image: str
    defaultUnits: list[UnitOption] = Field(default_factory=list)
    suggestedChecks: list[QualityCheckItem] = Field(default_factory=list)


class CreateGroupInput(BaseModel):
    name: str = Field(..., min_length=1)
    primaryLanguage: Literal["en", "mr", "hi"] = "en"
    fairnessWeights: dict[str, float] | None = None


class GroupSchema(BaseModel):
    id: str
    name: str
    primaryLanguage: Literal["en", "mr", "hi"] = "en"
    fairnessWeights: dict[str, float] = Field(default_factory=dict)
    createdAt: str


class CreateMemberInput(BaseModel):
    name: str = Field(..., min_length=1)
    role: Literal["leader", "member", "checker"] = "member"
    skills: list[str] = Field(default_factory=list)
    availableCapacity: int = Field(default=30, ge=0)
    currentAssignedLoad: int = Field(default=0, ge=0)
    isAvailable: bool = True
    language: Literal["en", "mr", "hi"] = "mr"


class MemberSchema(BaseModel):
    id: str
    groupId: str
    name: str
    role: Literal["leader", "member", "checker"]
    skills: list[str] = Field(default_factory=list)
    availableCapacity: int
    currentAssignedLoad: int
    remainingCapacity: int
    isAvailable: bool
    language: str
    consentRecorded: bool = True
    createdAt: str


class MaterialLineInput(BaseModel):
    name: str = Field(..., min_length=1)
    quantity: str | int | float
    rate: str | int | float
    unit: str = "units"


class CostEstimateRequest(BaseModel):
    orderQuantity: int | None = Field(default=None, gt=0)
    materials: list[MaterialLineInput] = Field(default_factory=list)
    labourTotal: str | int | float | None = None
    pieceRate: str | int | float | None = None
    labourHours: str | int | float | None = None
    hourlyRate: str | int | float | None = None
    packagingCost: str | int | float = "0.00"
    transportCost: str | int | float = "0.00"
    utilitiesCost: str | int | float = "0.00"
    sharedOverheadCost: str | int | float = "0.00"
    expectedWastagePct: str | int | float = "0"
    pricingMode: Literal["markup", "margin"] = "markup"
    targetPct: str | int | float = "20"
    buyerOffer: str | int | float | None = None
    estimatedPersonDays: str | int | float | None = None
    skillLevel: str = "semi_skilled"


class CostEstimateResponse(BaseModel):
    id: str
    groupId: str
    orderId: str
    version: int
    orderQuantity: int
    pricingMode: Literal["markup", "margin"]
    targetPct: str
    totalMaterialCost: str
    totalLabourCost: str
    packagingCost: str
    transportCost: str
    utilitiesCost: str
    sharedOverheadCost: str
    wastageBufferCost: str
    totalCost: str
    costPerUnit: str
    minimumViablePrice: str
    recommendedPrice: str
    pricePerUnit: str
    expectedProfit: str
    recommendedMarkupPct: str
    recommendedMarginPct: str
    buyerOffer: str | None = None
    buyerOfferAnalysis: dict[str, Any] | None = None
    wageFloorOk: bool = True
    wageFloorCheck: dict[str, Any] | None = None
    warnings: list[str] = Field(default_factory=list)
    snapshotHash: str
    createdAt: str
    # Exact-named aliases for convenience
    total_cost: str | None = None
    cost_per_unit: str | None = None
    recommended_price: str | None = None
    price_per_unit: str | None = None
    expected_profit: str | None = None

    @model_validator(mode="after")
    def _sync_cost_aliases(self) -> CostEstimateResponse:
        self.total_cost = self.total_cost or self.totalCost
        self.cost_per_unit = self.cost_per_unit or self.costPerUnit
        self.recommended_price = self.recommended_price or self.recommendedPrice
        self.price_per_unit = self.price_per_unit or self.pricePerUnit
        self.expected_profit = self.expected_profit or self.expectedProfit
        return self


class AllocationRequestInput(BaseModel):
    taskId: str | None = None
    taskName: str | None = None
    requiredSkill: str | None = None
    quantityRequired: int | None = Field(default=None, gt=0)
    dueDate: str | None = None
    fairnessVsSpeed: float | None = Field(default=None, ge=0.0, le=1.0)
    createProposal: bool = True
    language: Literal["en", "mr", "hi"] = "en"


class AssignmentSchema(BaseModel):
    id: str
    groupId: str
    orderId: str
    taskId: str
    memberId: str
    memberName: str = ""
    assignedQuantity: int
    unit: str
    dueDate: str
    status: Literal["not_started", "in_progress", "done", "stalled"]
    skillScore: str
    capacityScore: str
    balanceScore: str
    compositeScore: str
    reason: str
    createdAt: str
    updatedAt: str


class AllocationResponse(BaseModel):
    orderId: str
    taskId: str
    taskName: str
    requiredSkill: str
    quantityRequired: int
    allocatedQuantity: int
    shortfallQuantity: int
    status: str
    isFeasible: bool
    summary: str
    rescueOptions: list[str] = Field(default_factory=list)
    assignments: list[AssignmentSchema] = Field(default_factory=list)
    excludedMembers: list[dict[str, Any]] = Field(default_factory=list)
    proposalId: str | None = None


class AssignmentPatchInput(BaseModel):
    assignedQuantity: int | None = Field(default=None, ge=0)
    status: Literal["not_started", "in_progress", "done", "stalled"] | None = None
    reason: str | None = None


class QualityCheckCreateInput(BaseModel):
    checkpointStage: Literal[
        "before_production", "during_production", "before_dispatch"
    ] = "before_dispatch"
    checklistItemId: str | None = None
    label: str = "Quality Inspection"
    grade: Literal["A", "B", "reject"] | None = None
    quantity: int | None = Field(default=None, gt=0)
    acceptedQuantity: int = Field(default=0, ge=0)
    reworkQuantity: int = Field(default=0, ge=0)
    rejectedQuantity: int = Field(default=0, ge=0)
    defectType: str | None = None
    severity: Literal["minor", "major", "critical"] = "minor"
    assignedMemberId: str | None = None
    notes: str | None = None

    @model_validator(mode="after")
    def _resolve_grade_quantities(self) -> QualityCheckCreateInput:
        if self.grade is not None and self.quantity is not None:
            if self.grade == "A":
                self.acceptedQuantity = self.quantity
                self.reworkQuantity = 0
                self.rejectedQuantity = 0
            elif self.grade == "B":
                # Grade B rework NEVER counts as accepted.
                self.acceptedQuantity = 0
                self.reworkQuantity = self.quantity
                self.rejectedQuantity = 0
            elif self.grade == "reject":
                self.acceptedQuantity = 0
                self.reworkQuantity = 0
                self.rejectedQuantity = self.quantity
        total = self.acceptedQuantity + self.reworkQuantity + self.rejectedQuantity
        if total <= 0:
            raise ValueError(
                "Inspection must record at least 1 accepted, rework, or rejected unit."
            )
        return self


class QualityCheckRecord(BaseModel):
    id: str
    groupId: str
    orderId: str
    checkpointStage: str
    checklistItemId: str | None = None
    label: str
    required: bool = True
    passed: bool
    inspectedQuantity: int
    acceptedQuantity: int
    reworkQuantity: int
    rejectedQuantity: int
    checkedBy: str | None = None
    notes: str | None = None
    createdAt: str


class DefectRecord(BaseModel):
    id: str
    groupId: str
    orderId: str
    qualityCheckId: str | None = None
    issueType: str
    affectedQuantity: int
    severity: str
    notes: str | None = None
    reportedBy: str | None = None
    createdAt: str


class ReworkRecord(BaseModel):
    id: str
    groupId: str
    orderId: str
    defectId: str | None = None
    assignedMemberId: str | None = None
    reworkQuantity: int
    followUpNotes: str | None = None
    recheckPassed: bool = False
    recheckBy: str | None = None
    createdAt: str
    resolvedAt: str | None = None


class QualityCheckMutationResponse(BaseModel):
    qualityCheck: QualityCheckRecord
    defect: DefectRecord | None = None
    rework: ReworkRecord | None = None
    readiness: OrderReadiness


class QualityChecksListResponse(BaseModel):
    orderId: str
    qualityChecks: list[QualityCheckRecord] = Field(default_factory=list)
    defects: list[DefectRecord] = Field(default_factory=list)
    reworkRecords: list[ReworkRecord] = Field(default_factory=list)
    readiness: OrderReadiness


class DisputeCreateInput(BaseModel):
    memberId: str | None = None
    payoutItemId: str | None = None
    reason: str = Field(..., min_length=3)


class DisputeRecord(BaseModel):
    id: str
    groupId: str
    orderId: str
    memberId: str
    payoutItemId: str | None = None
    reason: str
    status: Literal["open", "resolved"] = "open"
    resolutionNotes: str | None = None
    createdAt: str
    resolvedAt: str | None = None


class ApprovalRequestCreateInput(BaseModel):
    orderId: str
    proposalId: str | None = None
    requestType: Literal[
        "pricing_quote", "allocation_plan", "payout_release", "order_acceptance"
    ] = "payout_release"
    title: str = Field(..., min_length=3)
    totalEligibleMembers: int | None = Field(default=None, ge=1)
    quorumPercentage: float = Field(default=50.0, ge=50.0, le=100.0)
    windowHours: int = Field(default=24, ge=1, le=720)


class ApprovalRequestRecord(BaseModel):
    id: str
    groupId: str
    orderId: str
    proposalId: str | None = None
    requestType: str
    title: str
    totalEligibleMembers: int
    requiredApprovals: int
    quorumPercentage: str
    status: Literal["pending", "approved", "rejected", "expired"]
    expiresAt: str
    createdAt: str


class AgentRunRequest(BaseModel):
    triggerEvent: Literal[
        "order_created",
        "pricing_check",
        "allocation_request",
        "voice_entry",
        "quality_check",
        "payout_explain",
        "monitor_scan",
    ]
    orderId: str | None = None
    language: Literal["en", "mr", "hi"] = "en"
    inputPayload: dict[str, Any] = Field(default_factory=dict)


class AgentRunResponse(BaseModel):
    runId: str
    threadId: str
    specialist: str
    supervisorPlan: str
    status: str
    criticPassed: bool
    usedFallback: bool
    requiresHumanApproval: bool
    proposalId: str | None = None
    proposal: Proposal | None = None
    finalOutput: dict[str, Any] = Field(default_factory=dict)
    events: list[AgentEvent] = Field(default_factory=list)


class OrderRiskResponse(BaseModel):
    orderId: str
    riskLevel: str
    riskScore: int
    completionPct: float
    reworkRatePct: float
    daysRemaining: int
    stalledAssignmentCount: int
    buyerPaymentOverdue: bool
    alerts: list[str] = Field(default_factory=list)
    rescueOptions: list[str] = Field(default_factory=list)


class MonitorRunRequest(BaseModel):
    orderId: str | None = None
    language: Literal["en", "mr", "hi"] = "en"
    daysRemainingOverride: int | None = None
    stalledAssignmentCountOverride: int | None = None
    buyerPaymentOverdueOverride: bool | None = None


class MonitorRunResponse(BaseModel):
    runId: str
    scannedCount: int
    highestRiskLevel: str
    riskScore: int
    requiresHumanApproval: bool
    proposalId: str | None = None
    proposal: Proposal | None = None
    alerts: list[str] = Field(default_factory=list)
    rescueActions: list[str] = Field(default_factory=list)


class EvidenceCreateInput(BaseModel):
    orderId: str = Field(..., min_length=1)
    proofType: Literal["batch_completion", "packaging", "dispatch_receipt"]
    caption: str = ""
    fileName: str = Field(..., min_length=1)
    mimeType: str = Field(default="image/jpeg", min_length=1)
    originalBytes: int = Field(..., ge=0)
    compressedBytes: int = Field(..., ge=0)
    imageDataUrl: str = Field(..., min_length=1)


class EvidenceProofRecord(BaseModel):
    id: str
    groupId: str
    orderId: str
    proofType: Literal["batch_completion", "packaging", "dispatch_receipt"]
    caption: str
    fileName: str
    mimeType: str
    originalBytes: int
    compressedBytes: int
    uploadedBy: str
    deduplicated: bool = False
    createdAt: str


class EvidenceResponse(BaseModel):
    generatedAt: str
    ragEval: dict[str, Any] = Field(default_factory=dict)
    voiceLlmEval: dict[str, Any] = Field(default_factory=dict)
    recentAgentRuns: list[dict[str, Any]] = Field(default_factory=list)
    testSuites: list[dict[str, Any]] = Field(default_factory=list)
    proofs: list[EvidenceProofRecord] = Field(default_factory=list)


class CostingSnapshotCreateInput(BaseModel):
    orderId: str | None = None
    version: int = Field(default=1, ge=1)
    createdAt: str | None = None
    orderName: str = Field(..., min_length=1)
    orderQuantity: int = Field(..., gt=0)
    totalCost: str | int | float
    recommendedPrice: str | int | float
    buyerOffer: str | int | float | None = None
    status: str = "no_offer"
    breakdown: dict[str, Any] = Field(default_factory=dict)

    @field_validator("totalCost")
    @classmethod
    def _validate_snapshot_total_cost(cls, v: str | int | float) -> str:
        return _to_inr(v, field_name="totalCost")

    @field_validator("recommendedPrice")
    @classmethod
    def _validate_snapshot_recommended_price(cls, v: str | int | float) -> str:
        return _to_inr(v, field_name="recommendedPrice")

    @field_validator("buyerOffer")
    @classmethod
    def _validate_snapshot_buyer_offer(cls, v: str | int | float | None) -> str | None:
        if v is None:
            return None
        return _to_inr(v, field_name="buyerOffer")


class CostingSnapshotResponse(BaseModel):
    id: str
    groupId: str
    orderId: str | None = None
    version: int
    orderName: str
    orderQuantity: int
    totalCost: str
    recommendedPrice: str
    buyerOffer: str | None = None
    status: str
    breakdown: dict[str, Any] = Field(default_factory=dict)
    clientCreatedAt: str | None = None
    createdAt: str


class AllocationApproveAssignmentInput(BaseModel):
    memberId: str = Field(..., min_length=1)
    memberName: str = Field(default="SHG Member", min_length=1)
    assignedQuantity: int = Field(..., ge=0)
    dueDate: str | None = None
    status: Literal["not_started", "in_progress", "done", "stalled"] = "not_started"


class AllocationAuditEntryInput(BaseModel):
    id: str | None = None
    timestamp: str | None = None
    memberName: str = Field(..., min_length=1)
    previousQty: int = Field(..., ge=0)
    newQty: int = Field(..., ge=0)
    reason: str = ""


class AllocationApproveInput(BaseModel):
    orderId: str | None = None
    requiredSkill: str = Field(..., min_length=1)
    quantityRequired: int = Field(..., gt=0)
    dueDate: str = Field(..., min_length=1)
    weights: dict[str, float] = Field(default_factory=dict)
    allocatedTotal: int | None = Field(default=None, ge=0)
    shortfallQuantity: int | None = Field(default=None, ge=0)
    assignments: list[AllocationApproveAssignmentInput] = Field(..., min_length=1)
    auditLog: list[AllocationAuditEntryInput] = Field(default_factory=list)


class AllocationApproveResponse(BaseModel):
    id: str
    groupId: str
    orderId: str | None = None
    requiredSkill: str
    quantityRequired: int
    dueDate: str
    weights: dict[str, float] = Field(default_factory=dict)
    allocatedTotal: int
    shortfallQuantity: int
    status: Literal["approved"] = "approved"
    assignmentsCount: int
    assignments: list[AllocationApproveAssignmentInput] = Field(default_factory=list)
    auditLogCount: int
    approvedBy: str
    createdAt: str


class DemoAccountItem(BaseModel):
    memberId: str
    groupId: str
    role: Literal["leader", "member", "checker"]
    displayName: str
    language: str
    demoOnly: bool = True
    headerExample: dict[str, str] = Field(default_factory=dict)


class DemoAccountsResponse(BaseModel):
    demoOnly: bool = True
    mockMode: bool
    accounts: list[DemoAccountItem] = Field(default_factory=list)


class AuthSessionInput(BaseModel):
    role: Literal["leader", "member", "checker", "quality_checker"] = "leader"
    memberId: str | None = None
    mobileNumber: str | None = Field(default=None, max_length=24)

    @field_validator("mobileNumber", mode="before")
    @classmethod
    def _validate_mobile_number(cls, v: Any) -> str | None:
        if v is None:
            return None
        raw = str(v).strip()
        if not raw:
            return None
        digits = "".join(ch for ch in raw if ch.isdigit())
        if len(digits) == 12 and digits.startswith("91"):
            digits = digits[2:]
        if len(digits) != 10:
            raise ValueError("Mobile number must be a valid 10-digit Indian phone number.")
        return digits


class AuthSessionResponse(BaseModel):
    accessToken: str
    tokenType: Literal["bearer"] = "bearer"
    expiresIn: int = 86400
    memberId: str
    groupId: str
    role: Literal["leader", "member", "checker"]
    displayName: str


class OtpSendRequest(BaseModel):
    mobileNumber: str = Field(..., min_length=10, max_length=24)
    role: Literal["leader", "member", "checker", "quality_checker"] = "leader"
    memberId: str | None = None


class OtpSendResponse(BaseModel):
    challengeId: str
    maskedMobile: str
    provider: str
    expiresInSeconds: int = 300
    cooldownSeconds: int = 30
    devOtp: str | None = None


class OtpVerifyRequest(BaseModel):
    challengeId: str = Field(..., min_length=1)
    mobileNumber: str = Field(..., min_length=10, max_length=24)
    otp: str = Field(..., min_length=4, max_length=8)

    @field_validator("otp", mode="before")
    @classmethod
    def _clean_otp(cls, v: Any) -> str:
        digits = "".join(ch for ch in str(v or "") if ch.isdigit())
        if len(digits) != 6:
            raise ValueError("Please enter the 6-digit OTP sent to your mobile.")
        return digits


class BuyerPaymentConfirmInput(BaseModel):
    paymentRef: str = Field(default="", max_length=120)
    payerName: str = Field(default="", max_length=120)
    paidAmount: str | int | float | None = None
    notes: str | None = None
    paymentToken: str | None = Field(default=None, max_length=512)

    @field_validator("paidAmount", mode="before")
    @classmethod
    def _validate_paid_amount(cls, v: Any) -> str | None:
        if v is None:
            return None
        if isinstance(v, str) and not v.strip():
            return None
        formatted = _to_inr(v, field_name="paidAmount")
        if to_decimal(formatted, field_name="paidAmount") <= 0:
            raise ValueError("paidAmount must be greater than 0.00.")
        return formatted


class BuyerPaymentLinkResponse(BaseModel):
    orderId: str
    token: str
    path: str


class BuyerMilestoneResponse(BaseModel):
    order: Order
    readiness: OrderReadiness
    qualityPassed: bool
    buyerPaid: bool
    quorumApproved: bool
    paymentRef: str | None = None
    payerName: str | None = None
    paidAmount: str | None = None
    paymentConfirmedAt: str | None = None


class MaterialStockItemSchema(BaseModel):
    id: str
    groupId: str
    orderId: str
    materialName: str
    unit: str
    purchasedQty: float
    consumedQty: float
    remainingQty: float
    unitCost: str
    supplier: str | None = None
    updatedAt: str


class MaterialStockUpsertInput(BaseModel):
    materialName: str = Field(..., min_length=1)
    unit: str = Field(default="units", min_length=1)
    purchasedQty: float = Field(..., ge=0)
    consumedQty: float = Field(default=0.0, ge=0)
    unitCost: str | int | float = Field(default="0.00")
    supplier: str | None = None

    @field_validator("unitCost", mode="before")
    @classmethod
    def _validate_unit_cost(cls, v: Any) -> str:
        if v is None or (isinstance(v, str) and not v.strip()):
            return "0.00"
        formatted = _to_inr(v, field_name="unitCost")
        if to_decimal(formatted, field_name="unitCost") < 0:
            raise ValueError("unitCost cannot be negative.")
        return formatted


class MaterialStockPatchInput(BaseModel):
    purchasedQty: float | None = Field(default=None, ge=0)
    consumedQty: float | None = Field(default=None, ge=0)
    notes: str | None = None


class TranslateRequest(BaseModel):
    texts: list[str] = Field(default_factory=list, max_length=40)
    target_locale: Literal["en", "mr", "hi"] = "en"


class TranslateResponse(BaseModel):
    translations: dict[str, str] = Field(default_factory=dict)


class InviteCodeItem(BaseModel):
    code: str
    groupId: str
    role: Literal["quality_checker", "member"]
    createdAt: str


class KeypadMemberSchema(BaseModel):
    id: str
    groupId: str
    memberName: str
    phone: str
    phoneE164: str
    preferredLanguage: Literal["en", "mr", "hi"] = "mr"
    createdAt: str


class GroupInvitesResponse(BaseModel):
    groupId: str
    groupName: str
    inviteCodes: dict[str, str] = Field(default_factory=dict)
    codes: list[InviteCodeItem] = Field(default_factory=list)
    members: list[MemberSchema] = Field(default_factory=list)
    keypadMembers: list[KeypadMemberSchema] = Field(default_factory=list)


class CreateShgGroupRequest(BaseModel):
    group_name: str = Field(..., min_length=1)
    leader_name: str = Field(..., min_length=1)
    phone: str = Field(..., min_length=1)
    preferred_language: Literal["en", "mr", "hi"] = "mr"


class GroupCreateWithInvitesResponse(BaseModel):
    group_id: str
    group_name: str
    leader_id: str
    leader_name: str
    role: Literal["leader"] = "leader"
    preferred_language: Literal["en", "mr", "hi"] = "mr"
    phone: str
    invites: dict[str, str] = Field(default_factory=dict)
    inviteCodes: dict[str, str] = Field(default_factory=dict)
    codes: list[InviteCodeItem] = Field(default_factory=list)
    accessToken: str
    tokenType: str = "bearer"
    expiresIn: int = 86400
    createdAt: str


class JoinInviteRequest(BaseModel):
    invite_code: str = Field(..., min_length=1)
    member_name: str = Field(..., min_length=1)
    phone: str = Field(..., min_length=1)
    preferred_language: Literal["en", "mr", "hi"] = "mr"
    expected_role: Literal["member", "quality_checker", "checker"] | None = None


class JoinInviteResponse(BaseModel):
    group_id: str
    group_name: str
    member_id: str
    member_name: str
    role: Literal["quality_checker", "member"]
    canonical_role: Literal["checker", "member"]
    preferred_language: Literal["en", "mr", "hi"]
    phone: str
    accessToken: str
    tokenType: str = "bearer"
    expiresIn: int = 86400


class CreateKeypadMemberInput(BaseModel):
    member_name: str = Field(..., min_length=1)
    phone: str = Field(..., min_length=1)
    preferred_language: Literal["en", "mr", "hi"] = "mr"


AnnouncementCategory = Literal[
    "new_order",
    "billing_status",
    "payment_received",
    "meeting_details",
    "general",
]


class AnnouncementCreateInput(BaseModel):
    category: AnnouncementCategory = "general"
    title: str = Field(..., min_length=1, max_length=160)
    message: str = Field(..., min_length=1, max_length=1000)
    orderId: str | None = None
    orderCode: str | None = None


class AnnouncementSchema(BaseModel):
    id: str
    groupId: str
    category: AnnouncementCategory
    title: str
    message: str
    orderId: str | None = None
    orderCode: str | None = None
    createdBy: str
    createdByRole: str
    createdAt: str
