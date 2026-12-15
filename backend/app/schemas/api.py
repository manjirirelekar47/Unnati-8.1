"""Pydantic v2 schemas matching UNNATI frontend contracts & deterministic engines."""

from __future__ import annotations

import re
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
    laborRatePerUnit: str | None = None
    estimatedMarginPct: str | None = None
    pieceRate: str = "0.00"
    materialCostPerUnit: str = "0.00"
    totalCost: str = "0.00"
    fairQuote: str = "0.00"
    projectedGroupProfit: str = "0.00"
    leaderCoordinationFee: str = "300.00"
    qcInspectionFee: str = "200.00"
    leader_coordination_fee: str | None = None
    qc_inspection_fee: str | None = None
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
    laborRatePerUnit: str | None = None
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
    laborRatePerUnit: str | int | float | None = None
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
    # 3-Tier Quality Payout breakdown
    assignedQuantity: int = 0
    gradeAPay: str = "0.00"
    reworkPayableNow: str = "0.00"
    reworkHeldPotential: str = "0.00"
    rejectionAllowanceCap: int = 0
    stipendEligibleRejected: int = 0
    uncappedExcessRejected: int = 0
    stipendRatePerUnit: str = "0.00"
    rejectedStipendPay: str = "0.00"
    totalPayableNow: str = "0.00"
    rejectedMaterialLoss: str = "0.00"
    recipientRole: Literal["member", "quality_checker", "leader"] = "member"
    paymentMode: Literal["upi", "cash"] = "cash"
    upiId: str | None = None
    utrReference: str | None = None
    settlementStatus: Literal[
        "pending", "awaiting_cash_confirm", "verified_paid"
    ] = "pending"
    paidAt: str | None = None
    confirmedAt: str | None = None
    settledAmount: str | None = None
    settlementDelta: str | None = None
    reconciliationRequired: bool = False
    coordinationFee: str = "0.00"
    productionPay: str = "0.00"
    inspectedUnits: int = 0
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
    grade_a_pay: str | None = None
    rework_payable_now: str | None = None
    rework_held_potential: str | None = None
    rejection_allowance_cap: int | None = None
    stipend_eligible_rejected: int | None = None
    uncapped_excess_rejected: int | None = None
    stipend_rate_per_unit: str | None = None
    rejected_stipend_pay: str | None = None
    total_payable_now: str | None = None
    rejected_material_loss: str | None = None
    recipient_role: Literal["member", "quality_checker", "leader"] | None = None
    payment_mode: Literal["upi", "cash"] | None = None
    upi_id: str | None = None
    utr_reference: str | None = None
    settlement_status: Literal[
        "pending", "awaiting_cash_confirm", "verified_paid"
    ] | None = None
    paid_at: str | None = None
    confirmed_at: str | None = None
    coordination_fee: str | None = None
    production_pay: str | None = None
    inspected_units: int | None = None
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
        self.grade_a_pay = self.grade_a_pay or self.gradeAPay
        self.rework_payable_now = self.rework_payable_now or self.reworkPayableNow
        self.rework_held_potential = self.rework_held_potential or self.reworkHeldPotential
        if self.rejection_allowance_cap is None:
            self.rejection_allowance_cap = self.rejectionAllowanceCap
        if self.stipend_eligible_rejected is None:
            self.stipend_eligible_rejected = self.stipendEligibleRejected
        if self.uncapped_excess_rejected is None:
            self.uncapped_excess_rejected = self.uncappedExcessRejected
        self.stipend_rate_per_unit = self.stipend_rate_per_unit or self.stipendRatePerUnit
        self.rejected_stipend_pay = self.rejected_stipend_pay or self.rejectedStipendPay
        self.total_payable_now = self.total_payable_now or self.totalPayableNow
        self.rejected_material_loss = self.rejected_material_loss or self.rejectedMaterialLoss
        self.recipient_role = self.recipient_role or self.recipientRole
        self.payment_mode = self.payment_mode or self.paymentMode
        self.upi_id = self.upi_id if self.upi_id is not None else self.upiId
        self.utr_reference = (
            self.utr_reference if self.utr_reference is not None else self.utrReference
        )
        self.settlement_status = self.settlement_status or self.settlementStatus
        self.paid_at = self.paid_at if self.paid_at is not None else self.paidAt
        self.confirmed_at = (
            self.confirmed_at if self.confirmed_at is not None else self.confirmedAt
        )
        self.coordination_fee = self.coordination_fee or self.coordinationFee
        self.production_pay = self.production_pay or self.productionPay
        if self.inspected_units is None:
            self.inspected_units = self.inspectedUnits
        if self.explanation_facts is None:
            self.explanation_facts = dict(self.explanationFacts)
        self.plain_explanation = (
            self.explanationText
            if self.plain_explanation is None
            else self.plain_explanation
        )
        return self


class PayoutFeeItem(BaseModel):
    recipientId: str
    recipientName: str
    recipientRole: Literal["quality_checker", "leader"]
    taskName: str
    amount: str
    coordinationFee: str = "0.00"
    productionPay: str = "0.00"
    inspectedUnits: int = 0
    paymentMode: Literal["upi", "cash"] = "cash"
    upiId: str | None = None
    utrReference: str | None = None
    settlementStatus: Literal[
        "pending", "awaiting_cash_confirm", "verified_paid"
    ] = "pending"
    paidAt: str | None = None
    confirmedAt: str | None = None
    settledAmount: str | None = None
    settlementDelta: str | None = None
    reconciliationRequired: bool = False
    explanationText: str = ""
    explanationFacts: dict[str, Any] = Field(default_factory=dict)
    # Mirrored snake_case
    recipient_id: str | None = None
    recipient_name: str | None = None
    recipient_role: Literal["quality_checker", "leader"] | None = None
    task_name: str | None = None
    coordination_fee: str | None = None
    production_pay: str | None = None
    inspected_units: int | None = None
    payment_mode: Literal["upi", "cash"] | None = None
    upi_id: str | None = None
    utr_reference: str | None = None
    settlement_status: Literal[
        "pending", "awaiting_cash_confirm", "verified_paid"
    ] | None = None
    paid_at: str | None = None
    confirmed_at: str | None = None
    plain_explanation: str | None = None
    explanation_facts: dict[str, Any] | None = None

    @model_validator(mode="after")
    def _sync_fee_item_aliases(self) -> PayoutFeeItem:
        self.recipient_id = self.recipient_id or self.recipientId
        self.recipient_name = self.recipient_name or self.recipientName
        self.recipient_role = self.recipient_role or self.recipientRole
        self.task_name = self.task_name or self.taskName
        self.coordination_fee = self.coordination_fee or self.coordinationFee
        self.production_pay = self.production_pay or self.productionPay
        if self.inspected_units is None:
            self.inspected_units = self.inspectedUnits
        self.payment_mode = self.payment_mode or self.paymentMode
        self.upi_id = self.upi_id if self.upi_id is not None else self.upiId
        self.utr_reference = (
            self.utr_reference if self.utr_reference is not None else self.utrReference
        )
        self.settlement_status = self.settlement_status or self.settlementStatus
        self.paid_at = self.paid_at if self.paid_at is not None else self.paidAt
        self.confirmed_at = (
            self.confirmed_at if self.confirmed_at is not None else self.confirmedAt
        )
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
    profit_protection: dict[str, Any] | None = None
    orderCode: str | None = None
    orderStatus: str | None = None
    dueDate: str | None = None
    leaderCoordinationFee: str | None = None
    qcInspectionFee: str | None = None
    totalOrderPayout: str | None = None
    inspectedUnits: int | None = None
    qcFeeItem: PayoutFeeItem | None = None
    leaderFeeItem: PayoutFeeItem | None = None
    disputeCount: int = 0
    openDisputeCount: int = 0
    order_code: str | None = None
    order_status: str | None = None
    due_date: str | None = None
    leader_coordination_fee: str | None = None
    qc_inspection_fee: str | None = None
    total_order_payout: str | None = None
    inspected_units: int | None = None
    qc_fee_item: PayoutFeeItem | None = None
    leader_fee_item: PayoutFeeItem | None = None
    dispute_count: int | None = None
    open_dispute_count: int | None = None

    @model_validator(mode="after")
    def _sync_payout_summary_aliases(self) -> OrderPayoutSummary:
        self.order_id = self.order_id or self.orderId
        self.order_code = self.order_code or self.orderCode
        self.order_status = self.order_status or self.orderStatus
        self.due_date = self.due_date or self.dueDate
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
        if self.leader_coordination_fee is None and self.leaderCoordinationFee is not None:
            self.leader_coordination_fee = self.leaderCoordinationFee
        if self.qc_inspection_fee is None and self.qcInspectionFee is not None:
            self.qc_inspection_fee = self.qcInspectionFee
        if self.total_order_payout is None and self.totalOrderPayout is not None:
            self.total_order_payout = self.totalOrderPayout
        if self.inspected_units is None and self.inspectedUnits is not None:
            self.inspected_units = self.inspectedUnits
        if self.qc_fee_item is None and self.qcFeeItem is not None:
            self.qc_fee_item = self.qcFeeItem
        if self.leader_fee_item is None and self.leaderFeeItem is not None:
            self.leader_fee_item = self.leaderFeeItem
        if self.dispute_count is None:
            self.dispute_count = self.disputeCount
        if self.open_dispute_count is None:
            self.open_dispute_count = self.openDisputeCount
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


class PayoutSettleInput(BaseModel):
    recipientId: str | None = None
    recipient_id: str | None = None
    recipientRole: Literal["member", "quality_checker", "leader"] = "member"
    recipient_role: Literal["member", "quality_checker", "leader"] | None = None
    paymentMode: Literal["upi", "cash"] = "upi"
    payment_mode: Literal["upi", "cash"] | None = None
    upiId: str | None = None
    upi_id: str | None = None
    utrReference: str | None = None
    utr_reference: str | None = None

    @property
    def resolved_recipient_id(self) -> str:
        rid = (self.recipient_id or self.recipientId or "").strip()
        if not rid:
            raise ValueError("recipientId is required.")
        return rid

    @property
    def resolved_recipient_role(
        self,
    ) -> Literal["member", "quality_checker", "leader"]:
        return self.recipient_role or self.recipientRole

    @property
    def resolved_payment_mode(self) -> Literal["upi", "cash"]:
        return self.payment_mode or self.paymentMode

    @property
    def resolved_upi_id(self) -> str | None:
        raw = self.upi_id if self.upi_id is not None else self.upiId
        cleaned = (raw or "").strip()
        return cleaned or None

    @property
    def resolved_utr_reference(self) -> str | None:
        raw = (
            self.utr_reference
            if self.utr_reference is not None
            else self.utrReference
        )
        cleaned = (raw or "").strip()
        return cleaned or None


class PayoutConfirmCashInput(BaseModel):
    recipientId: str | None = None
    recipient_id: str | None = None
    recipientRole: Literal["member", "quality_checker", "leader"] | None = None
    recipient_role: Literal["member", "quality_checker", "leader"] | None = None

    @property
    def resolved_recipient_id(self) -> str | None:
        raw = self.recipient_id if self.recipient_id is not None else self.recipientId
        cleaned = (raw or "").strip()
        return cleaned or None

    @property
    def resolved_recipient_role(
        self,
    ) -> Literal["member", "quality_checker", "leader"] | None:
        return self.recipient_role or self.recipientRole


class PayoutSettlementActionResponse(BaseModel):
    orderId: str
    recipientId: str
    recipientRole: Literal["member", "quality_checker", "leader"]
    paymentMode: Literal["upi", "cash"]
    upiId: str | None = None
    utrReference: str | None = None
    settlementStatus: Literal[
        "pending", "awaiting_cash_confirm", "verified_paid"
    ]
    paidAt: str | None = None
    confirmedAt: str | None = None
    summary: OrderPayoutSummary


class RolePayoutOverviewResponse(BaseModel):
    role: Literal["leader", "member", "quality_checker"]
    totalPaidOut: str = "0.00"
    pendingRelease: str = "0.00"
    upiPaidTotal: str = "0.00"
    cashPaidTotal: str = "0.00"
    orders: list[OrderPayoutSummary] = Field(default_factory=list)


class WorkLogInput(BaseModel):
    orderId: str
    itemId: str | None = None
    assignmentId: str | None = None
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


class VoiceAudioIntakeRequest(BaseModel):
    audioBase64: str = Field(..., min_length=4)
    mimeType: str = Field(default="audio/webm", min_length=3, max_length=80)
    locale: str = Field(default="hi-IN")


class VoiceIntakeResponse(BaseModel):
    transcript: str
    locale: str
    intent: str
    extracted: dict[str, Any] = Field(default_factory=dict)


class TtsRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=4000)
    language: Literal["en", "mr", "hi", "kn"] | None = None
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
    language: Literal["en", "mr", "hi", "kn"] = "en"
    content: str = Field(..., min_length=10)
    metadata: dict[str, Any] = Field(default_factory=dict)


class RagIngestResponse(BaseModel):
    docId: str
    title: str
    docType: str
    chunksCreated: int
    totalDocuments: int


class RagDocumentSummary(BaseModel):
    docId: str
    title: str
    docType: str
    language: str
    source: Literal["seeded", "uploaded"] = "uploaded"
    createdAt: str | None = None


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
    primaryLanguage: Literal["en", "mr", "hi", "kn"] = "en"
    fairnessWeights: dict[str, float] | None = None
    leaderName: str | None = None
    leaderMobile: str | None = None


class GroupSchema(BaseModel):
    id: str
    name: str
    primaryLanguage: Literal["en", "mr", "hi", "kn"] = "en"
    fairnessWeights: dict[str, float] = Field(default_factory=dict)
    createdAt: str
    leaderMemberId: str | None = None
    accessToken: str | None = None


class GroupRegisterInput(BaseModel):
    groupName: str = Field(..., min_length=2, max_length=120)
    primaryLanguage: Literal["en", "mr", "hi", "kn"] = "mr"
    leaderName: str = Field(..., min_length=2, max_length=120)
    leaderMobile: str = Field(..., min_length=10, max_length=24)
    otpChallengeId: str | None = None
    otp: str | None = None


class GroupRegisterResponse(BaseModel):
    group: GroupSchema
    leader: "MemberSchema"
    session: "AuthSessionResponse"


class CreateMemberInput(BaseModel):
    name: str = Field(..., min_length=1)
    role: Literal["leader", "member", "checker"] = "member"
    mobileNumber: str | None = None
    skills: list[str] = Field(default_factory=list)
    availableCapacity: int = Field(default=30, ge=0)
    currentAssignedLoad: int = Field(default=0, ge=0)
    isAvailable: bool = True
    language: Literal["en", "mr", "hi", "kn"] = "mr"


class UpdateMemberInput(BaseModel):
    name: str | None = Field(default=None, min_length=1)
    role: Literal["leader", "member", "checker"] | None = None
    mobileNumber: str | None = None
    skills: list[str] | None = None
    availableCapacity: int | None = Field(default=None, ge=0)
    isAvailable: bool | None = None
    isActive: bool | None = None
    language: Literal["en", "mr", "hi", "kn"] | None = None


class SkillProficiencyItem(BaseModel):
    name: str = Field(..., min_length=1)
    level: Literal["beginner", "experienced", "expert"] = "experienced"
    score: int = 85

    @model_validator(mode="after")
    def _sync_score_from_level(self) -> SkillProficiencyItem:
        level_scores = {"beginner": 60, "experienced": 85, "expert": 100}
        self.name = self.name.strip().lower()
        self.score = level_scores[self.level]
        return self


class ProfileMeResponse(BaseModel):
    user_id: str
    group_id: str
    role: Literal["leader", "member", "quality_checker"]
    canonical_role: Literal["leader", "member", "checker"]
    display_name: str
    phone: str | None = None
    profile_completed: bool = False
    skills: list[SkillProficiencyItem] = Field(default_factory=list)
    daily_hours: float = 4.5
    available_for_orders: bool = True
    upi_id: str | None = None
    shg_name: str = ""
    village_area: str = ""
    group_upi_id: str | None = None
    does_production: bool = False
    inspection_specialties: list[str] = Field(default_factory=list)
    invite_codes: dict[str, str] = Field(default_factory=dict)
    photo_url: str | None = None
    updated_at: str = ""


class ProfileMeUpdateInput(BaseModel):
    skills: list[SkillProficiencyItem] | None = None
    daily_hours: float | None = Field(default=None, ge=1.0, le=12.0)
    available_for_orders: bool | None = None
    upi_id: str | None = None
    shg_name: str | None = None
    village_area: str | None = None
    group_upi_id: str | None = None
    does_production: bool | None = None
    inspection_specialties: list[str] | None = None
    display_name: str | None = None
    photo_url: str | None = Field(default=None, max_length=500_000)

    @model_validator(mode="after")
    def _validate_photo_url(self) -> ProfileMeUpdateInput:
        if self.photo_url is None:
            return self
        cleaned = self.photo_url.strip()
        if not cleaned:
            self.photo_url = ""
            return self
        if not (
            cleaned.startswith("data:image/")
            or cleaned.startswith("https://")
            or cleaned.startswith("/")
        ):
            raise ValueError("photo_url must be a valid image data URI, relative path, or https URL.")
        self.photo_url = cleaned
        return self


class MemberSchema(BaseModel):
    id: str
    groupId: str
    name: str
    role: Literal["leader", "member", "checker"]
    mobileNumber: str | None = None
    skills: list[str] = Field(default_factory=list)
    skillProfiles: list[SkillProficiencyItem] = Field(default_factory=list)
    availableCapacity: int
    currentAssignedLoad: int
    remainingCapacity: int
    dailyHours: float = 4.5
    isAvailable: bool
    isAvailable: bool
    isActive: bool = True
    availableForOrders: bool = True
    doesProduction: bool = True
    profileCompleted: bool = False
    upiId: str | None = None
    inspectionSpecialties: list[str] = Field(default_factory=list)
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
    laborRatePerUnit: str | None = None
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
    language: Literal["en", "mr", "hi", "kn"] = "en"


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
    workLogId: str | None = None
    assignmentId: str | None = None
    memberId: str | None = None
    assignedMemberId: str | None = None
    notes: str | None = None

    @model_validator(mode="after")
    def _resolve_grade_quantities(self) -> QualityCheckCreateInput:
        if self.memberId and not self.assignedMemberId:
            self.assignedMemberId = self.memberId
        elif self.assignedMemberId and not self.memberId:
            self.memberId = self.assignedMemberId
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
    workLogId: str | None = None
    assignmentId: str | None = None
    memberId: str | None = None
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
    workLogId: str | None = None
    assignmentId: str | None = None
    memberId: str | None = None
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
    resolvedQuantity: int = 0
    rejectedQuantity: int = 0
    followUpNotes: str | None = None
    recheckPassed: bool = False
    recheckBy: str | None = None
    createdAt: str
    resolvedAt: str | None = None


class ReworkResolveInput(BaseModel):
    acceptedQuantity: int = Field(..., ge=0)
    rejectedQuantity: int = Field(default=0, ge=0)
    notes: str | None = None

    @model_validator(mode="after")
    def _validate_positive_resolution(self) -> ReworkResolveInput:
        if self.acceptedQuantity + self.rejectedQuantity <= 0:
            raise ValueError(
                "Provide at least 1 accepted or rejected unit when resolving rework."
            )
        return self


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


class DisputeResolveInput(BaseModel):
    resolutionNotes: str = Field(..., min_length=3, max_length=1000)
    bonusAmount: str | int | float = "0.00"
    deductionAmount: str | int | float = "0.00"
    payoutItemId: str | None = None

    @field_validator("bonusAmount", mode="before")
    @classmethod
    def _validate_bonus(cls, v: Any) -> str:
        formatted = _to_inr(v if v is not None else "0.00", field_name="bonusAmount")
        if to_decimal(formatted, field_name="bonusAmount") < 0:
            raise ValueError("bonusAmount must be non-negative.")
        return formatted

    @field_validator("deductionAmount", mode="before")
    @classmethod
    def _validate_deduction(cls, v: Any) -> str:
        formatted = _to_inr(v if v is not None else "0.00", field_name="deductionAmount")
        if to_decimal(formatted, field_name="deductionAmount") < 0:
            raise ValueError("deductionAmount must be non-negative.")
        return formatted


class DisputeRecord(BaseModel):
    id: str
    groupId: str
    orderId: str
    memberId: str
    payoutItemId: str | None = None
    reason: str
    status: Literal["open", "resolved"] = "open"
    resolutionNotes: str | None = None
    resolvedBy: str | None = None
    bonusAmount: str = "0.00"
    deductionAmount: str = "0.00"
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
    language: Literal["en", "mr", "hi", "kn"] = "en"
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
    language: Literal["en", "mr", "hi", "kn"] = "en"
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


MAX_EVIDENCE_COMPRESSED_BYTES = 650_000
MAX_EVIDENCE_DATA_URL_CHARS = 950_000


class EvidenceCreateInput(BaseModel):
    orderId: str = Field(..., min_length=1)
    proofType: Literal["batch_completion", "packaging", "dispatch_receipt"]
    caption: str = Field(default="", max_length=500)
    fileName: str = Field(..., min_length=1, max_length=260)
    mimeType: Literal["image/jpeg", "image/jpg", "image/png", "image/webp"] = "image/jpeg"
    originalBytes: int = Field(..., ge=0, le=25_000_000)
    compressedBytes: int = Field(..., ge=0, le=MAX_EVIDENCE_COMPRESSED_BYTES)
    imageDataUrl: str = Field(..., min_length=1, max_length=MAX_EVIDENCE_DATA_URL_CHARS)

    @model_validator(mode="after")
    def _validate_image_payload(self) -> EvidenceCreateInput:
        raw = self.imageDataUrl.strip()
        if not raw.startswith("data:image/"):
            raise ValueError("imageDataUrl must be a base64 raster image data URL.")
        header, _, b64_part = raw.partition(",")
        if not b64_part or ";base64" not in header.lower():
            raise ValueError("imageDataUrl must include a valid base64 image header.")
        mime_part = header[5:].split(";", 1)[0].strip().lower()
        if mime_part not in {"image/jpeg", "image/jpg", "image/png", "image/webp"}:
            raise ValueError(
                "Only JPEG, PNG, and WebP raster images are permitted for evidence proofs."
            )
        decoded_approx = (len(b64_part) * 3) // 4
        if decoded_approx > MAX_EVIDENCE_COMPRESSED_BYTES:
            raise ValueError(
                f"Compressed evidence image ({decoded_approx} bytes) exceeds 650 KB limit."
            )
        self.imageDataUrl = raw
        return self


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
    imageDataUrl: str = ""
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
    profileCompleted: bool = True


class OtpSendRequest(BaseModel):
    mobileNumber: str = Field(..., min_length=10, max_length=24)
    role: Literal["leader", "member", "checker", "quality_checker"] = "leader"
    memberId: str | None = None
    purpose: Literal["login", "onboarding"] = "login"
    inviteCode: str | None = None
    groupId: str | None = None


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
    paymentRef: str = Field(..., min_length=4, max_length=120)
    payerName: str = Field(default="", max_length=120)
    paidAmount: str | int | float | None = None
    notes: str | None = None
    paymentToken: str | None = Field(default=None, max_length=512)

    @field_validator("paymentRef", mode="before")
    @classmethod
    def _validate_payment_ref(cls, v: Any) -> str:
        cleaned = str(v or "").strip()
        if len(cleaned) < 4:
            raise ValueError("Please enter a valid UTR / transaction reference (min 4 chars).")
        if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._:/-]{3,119}", cleaned):
            raise ValueError(
                "Payment reference may only contain letters, digits, '-', '_', '.', '/', and ':' without spaces."
            )
        return cleaned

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


class BuyerPaymentRecord(BaseModel):
    id: str
    paymentRef: str
    payerName: str
    paidAmount: str
    notes: str | None = None
    confirmedAt: str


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
    paymentStatus: Literal["unpaid", "partial", "paid"] = "unpaid"
    totalPaidAmount: str = "0.00"
    remainingBalance: str = "0.00"
    paymentRef: str | None = None
    payerName: str | None = None
    paidAmount: str | None = None
    paymentConfirmedAt: str | None = None
    payments: list[BuyerPaymentRecord] = Field(default_factory=list)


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


GroupRegisterResponse.model_rebuild()


class TranslateRequest(BaseModel):
    texts: list[str] = Field(default_factory=list, max_length=40)
    target_locale: Literal["en", "mr", "hi", "kn"] = "en"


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
    preferredLanguage: Literal["en", "mr", "hi", "kn"] = "mr"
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
    preferred_language: Literal["en", "mr", "hi", "kn"] = "mr"
    otpChallengeId: str | None = None
    otp: str | None = None


class GroupCreateWithInvitesResponse(BaseModel):
    group_id: str
    group_name: str
    leader_id: str
    leader_name: str
    role: Literal["leader"] = "leader"
    preferred_language: Literal["en", "mr", "hi", "kn"] = "mr"
    phone: str
    profile_completed: bool = False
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
    preferred_language: Literal["en", "mr", "hi", "kn"] = "mr"
    expected_role: Literal["member", "quality_checker", "checker"] | None = None
    otpChallengeId: str | None = None
    otp: str | None = None


class JoinInviteResponse(BaseModel):
    group_id: str
    group_name: str
    member_id: str
    member_name: str
    role: Literal["quality_checker", "member"]
    canonical_role: Literal["checker", "member"]
    preferred_language: Literal["en", "mr", "hi", "kn"]
    phone: str
    profile_completed: bool = False
    accessToken: str
    tokenType: str = "bearer"
    expiresIn: int = 86400


class CreateKeypadMemberInput(BaseModel):
    member_name: str = Field(..., min_length=1)
    phone: str = Field(..., min_length=1)
    preferred_language: Literal["en", "mr", "hi", "kn"] = "mr"


class SimpleCostingRequest(BaseModel):
    order_id: str | None = None
    orderId: str | None = None
    order_quantity: int | None = None
    orderQuantity: int | None = None
    labour_hours: str | int | float | None = None
    labourHours: str | int | float | None = None
    hourly_rate: str | int | float | None = None
    hourlyRate: str | int | float | None = None
    material_cost: str | int | float | None = None
    materialCost: str | int | float | None = None
    overhead_cost: str | int | float | None = None
    overheadCost: str | int | float | None = None
    leader_coordination_fee: str | int | float | None = None
    leaderCoordinationFee: str | int | float | None = None
    qc_inspection_fee: str | int | float | None = None
    qcInspectionFee: str | int | float | None = None
    markup_percent: str | int | float | None = None
    markupPercent: str | int | float | None = None
    buyer_offer: str | int | float | None = None
    buyerOffer: str | int | float | None = None
    labour_total_override: str | int | float | None = None
    labourTotal: str | int | float | None = None

    @property
    def resolved_order_id(self) -> str | None:
        return self.order_id if self.order_id is not None else self.orderId

    @property
    def resolved_quantity(self) -> int:
        val = self.order_quantity if self.order_quantity is not None else self.orderQuantity
        if val is None or isinstance(val, bool) or val <= 0:
            raise ValueError("order_quantity must be a positive integer.")
        return int(val)

    @property
    def resolved_labour_hours(self) -> str | int | float:
        v = self.labour_hours if self.labour_hours is not None else self.labourHours
        return 0 if v is None else v

    @property
    def resolved_hourly_rate(self) -> str | int | float:
        v = self.hourly_rate if self.hourly_rate is not None else self.hourlyRate
        return 0 if v is None else v

    @property
    def resolved_material_cost(self) -> str | int | float:
        v = self.material_cost if self.material_cost is not None else self.materialCost
        return "0.00" if v is None else v

    @property
    def resolved_overhead_cost(self) -> str | int | float:
        v = self.overhead_cost if self.overhead_cost is not None else self.overheadCost
        return "0.00" if v is None else v

    @property
    def resolved_leader_coordination_fee(self) -> str | int | float:
        v = (
            self.leader_coordination_fee
            if self.leader_coordination_fee is not None
            else self.leaderCoordinationFee
        )
        return "0.00" if v is None else v

    @property
    def resolved_qc_inspection_fee(self) -> str | int | float:
        v = (
            self.qc_inspection_fee
            if self.qc_inspection_fee is not None
            else self.qcInspectionFee
        )
        return "0.00" if v is None else v

    @property
    def resolved_markup_percent(self) -> str | int | float:
        v = self.markup_percent if self.markup_percent is not None else self.markupPercent
        return "20" if v is None else v

    @property
    def resolved_buyer_offer(self) -> str | int | float | None:
        return self.buyer_offer if self.buyer_offer is not None else self.buyerOffer

    @property
    def resolved_labour_override(self) -> str | int | float | None:
        return (
            self.labour_total_override
            if self.labour_total_override is not None
            else self.labourTotal
        )


class SimpleCostingResponse(BaseModel):
    order_id: str | None = None
    order_quantity: int
    material_cost: str
    labour_hours: str
    hourly_rate: str
    total_labour_cost: str
    overhead_cost: str
    leader_coordination_fee: str = "0.00"
    qc_inspection_fee: str = "0.00"
    total_cost: str
    markup_percent: str
    markup_amount: str
    fair_quote: str
    projected_group_profit: str
    profit_margin_percent: str
    piece_rate: str
    material_cost_per_unit: str
    daily_wage_equivalent: str
    min_wage_compliant: bool
    buyer_offer: str | None = None
    buyer_offer_profit: str | None = None
    buyer_offer_shortfall: str | None = None
    buyer_offer_warning: bool = False


class MemberQualityPayoutBreakdown(BaseModel):
    assigned_qty: int
    grade_a_qty: int
    rework_qty: int
    rejected_qty: int
    uninspected_qty: int
    piece_rate: str | None = None
    material_cost_per_unit: str | None = None
    grade_a_pay: str | None = None
    rework_payable_now: str | None = None
    rework_held_potential: str | None = None
    rejection_allowance_cap: int
    stipend_eligible_rejected: int
    uncapped_excess_rejected: int
    stipend_rate_per_unit: str | None = None
    rejected_stipend_pay: str | None = None
    total_payable_now: str | None = None
    rejected_material_loss: str | None = None
    total_rejection_impact: str | None = None


class MemberQualitySummaryRow(BaseModel):
    member_id: str
    member_name: str
    task_name: str
    status: Literal["passed", "needs_rework", "pending"] = "pending"
    assigned_qty: int
    grade_a_qty: int
    rework_qty: int
    rejected_qty: int
    uninspected_qty: int
    grade_a_pay: str | None = None
    rework_held_potential: str | None = None
    rejection_allowance_cap: int
    stipend_eligible_rejected: int
    uncapped_excess_rejected: int
    rejected_stipend_pay: str | None = None
    total_payable_now: str | None = None
    rejected_material_loss: str | None = None


class OverallQualitySummary(BaseModel):
    total_assigned: int
    total_inspected: int = 0
    total_grade_a: int
    total_rework: int
    total_rejected: int
    total_uninspected: int
    batch_quality_pass_pct: str = "0.0"
    rejection_rate_pct: str = "0.0"
    rejection_rate_percent: str = "0.0"
    total_grade_a_pay: str | None = None
    total_rework_held: str | None = None
    total_rejected_stipend: str | None = None
    total_member_payout_now: str | None = None
    total_rejected_material_loss: str | None = None
    total_rejection_impact: str | None = None
    projected_group_profit: str | None = None
    adjusted_group_profit: str | None = None
    revised_group_profit: str | None = None
    member_rows: list[MemberQualitySummaryRow] = Field(default_factory=list)


class MemberQualityInspectionItem(BaseModel):
    member_id: str
    member_name: str
    role: str
    task_name: str
    stage: str
    assigned_qty: int
    grade_a_qty: int
    rework_qty: int
    rejected_qty: int
    uninspected_qty: int
    checklist_results: list[dict[str, Any]] = Field(default_factory=list)
    defect_tags: list[str] = Field(default_factory=list)
    severity: Literal["minor", "major", "critical"] = "minor"
    notes: str | None = None
    inspector_name: str | None = None
    updated_at: str | None = None
    payout: MemberQualityPayoutBreakdown


class OrderMemberQualityResponse(BaseModel):
    order_id: str
    order_title: str
    unit: str
    stage: str
    piece_rate: str | None = None
    material_cost_per_unit: str | None = None
    projected_group_profit: str | None = None
    quality_passed: bool
    overall_summary: OverallQualitySummary
    member_inspections: list[MemberQualityInspectionItem] = Field(default_factory=list)


class MemberQualityUpdateInput(BaseModel):
    stage: str = "before_dispatch"
    grade_a_qty: int | None = None
    gradeAQty: int | None = None
    rework_qty: int | None = None
    reworkQty: int | None = None
    rejected_qty: int | None = None
    rejectedQty: int | None = None
    checklist_results: list[dict[str, Any]] | None = None
    checklistResults: list[dict[str, Any]] | None = None
    defect_tags: list[str] | None = None
    defectTags: list[str] | None = None
    severity: Literal["minor", "major", "critical"] = "minor"
    notes: str | None = None
    inspector_name: str | None = None
    inspectorName: str | None = None

    @property
    def resolved_grade_a(self) -> int:
        v = self.grade_a_qty if self.grade_a_qty is not None else self.gradeAQty
        if v is None or isinstance(v, bool) or v < 0:
            raise ValueError("grade_a_qty must be a non-negative integer.")
        return int(v)

    @property
    def resolved_rework(self) -> int:
        v = self.rework_qty if self.rework_qty is not None else self.reworkQty
        if v is None:
            return 0
        if isinstance(v, bool) or v < 0:
            raise ValueError("rework_qty must be a non-negative integer.")
        return int(v)

    @property
    def resolved_rejected(self) -> int:
        v = self.rejected_qty if self.rejected_qty is not None else self.rejectedQty
        if v is None:
            return 0
        if isinstance(v, bool) or v < 0:
            raise ValueError("rejected_qty must be a non-negative integer.")
        return int(v)

    @property
    def resolved_checklist_results(self) -> list[dict[str, Any]]:
        if self.checklist_results is not None:
            return self.checklist_results
        return self.checklistResults or []

    @property
    def resolved_defect_tags(self) -> list[str]:
        if self.defect_tags is not None:
            return self.defect_tags
        return self.defectTags or []

    @property
    def resolved_inspector_name(self) -> str | None:
        return (
            self.inspector_name
            if self.inspector_name is not None
            else self.inspectorName
        )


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


WorkOfferStatus = Literal["accepted", "declined"]


class WorkOfferRespondInput(BaseModel):
    status: WorkOfferStatus
    committedUnits: int = Field(default=0, ge=0)
    unitLabel: str = Field(default="units", min_length=1, max_length=60)
    memberId: str | None = None

    @model_validator(mode="after")
    def _validate_units(self) -> WorkOfferRespondInput:
        if self.status == "accepted" and self.committedUnits < 1:
            raise ValueError("committedUnits must be at least 1 when accepting a work offer.")
        if self.status == "declined":
            self.committedUnits = 0
        return self


class WorkOfferRecord(BaseModel):
    id: str
    groupId: str
    orderId: str
    orderCode: str
    memberId: str
    memberName: str
    status: WorkOfferStatus
    committedUnits: int
    unitLabel: str
    respondedAt: str
    updatedAt: str


class ProgressDayTaskDetail(BaseModel):
    orderId: str
    orderCode: str
    orderTitle: str
    productName: str
    unitsCompleted: int
    acceptedQuantity: int
    unitLabel: str
    earnings: str
    approved: bool


class ProgressHeatmapDay(BaseModel):
    date: str
    unitsCompleted: int = 0
    acceptedQuantity: int = 0
    earnings: str = "0.00"
    approvedEarnings: str = "0.00"
    level: Literal[0, 1, 2, 3, 4] = 0
    tasks: list[ProgressDayTaskDetail] = Field(default_factory=list)


class ProgressSummaryCards(BaseModel):
    totalWorkCompleted: int = 0
    totalAcceptedUnits: int = 0
    totalApprovedEarnings: str = "0.00"
    totalAmountReceived: str = "0.00"
    pendingBalance: str = "0.00"
    unapprovedEstimatedEarnings: str = "0.00"


ProgressWorkQualityStatus = Literal[
    "approved",
    "rework_pending",
    "rejected",
    "pending_check",
]


class ProgressWorkHistoryItem(BaseModel):
    id: str
    orderId: str
    orderCode: str
    orderTitle: str
    productName: str
    category: str
    date: str
    createdAt: str
    loggedQuantity: int
    acceptedQuantity: int
    reworkQuantity: int
    rejectedQuantity: int
    unitLabel: str
    qualityStatus: ProgressWorkQualityStatus
    estimatedEarnings: str
    payoutApproved: bool


ProgressPaymentStatus = Literal[
    "verified_paid",
    "awaiting_cash_confirm",
    "pending",
    "awaiting_group_approval",
]


class ProgressPaymentHistoryItem(BaseModel):
    id: str
    orderId: str
    orderCode: str
    orderTitle: str
    date: str
    paidAt: str | None = None
    confirmedAt: str | None = None
    amount: str
    paymentMode: Literal["upi", "cash"]
    upiId: str | None = None
    utrReference: str | None = None
    status: ProgressPaymentStatus
    payoutApproved: bool


class ProgressMemberOption(BaseModel):
    memberId: str
    name: str
    role: Literal["leader", "member", "checker"]
    photoUrl: str | None = None
    skills: list[str] = Field(default_factory=list)


class ProgressMemberProfile(BaseModel):
    memberId: str
    groupId: str
    name: str
    role: Literal["leader", "member", "checker"]
    shgName: str
    villageArea: str = ""
    photoUrl: str | None = None
    skills: list[SkillProficiencyItem] = Field(default_factory=list)
    dailyHours: float = 4.5
    availableForOrders: bool = True
    upiId: str | None = None


class ProgressShgOverview(BaseModel):
    activeMembersCount: int = 0
    totalWorkCompleted: int = 0
    totalAcceptedUnits: int = 0
    totalApprovedEarnings: str = "0.00"
    totalAmountReceived: str = "0.00"
    pendingBalance: str = "0.00"


class MemberProgressResponse(BaseModel):
    profile: ProgressMemberProfile
    summary: ProgressSummaryCards
    heatmapDays: list[ProgressHeatmapDay] = Field(default_factory=list)
    workHistory: list[ProgressWorkHistoryItem] = Field(default_factory=list)
    paymentHistory: list[ProgressPaymentHistoryItem] = Field(default_factory=list)
    availableYears: list[int] = Field(default_factory=list)
    selectedYear: int | None = None
    selectedMonth: int | None = None
    viewerRole: Literal["leader", "member", "quality_checker"]
    canInspectGroup: bool = False
    groupMembers: list[ProgressMemberOption] = Field(default_factory=list)
    shgOverview: ProgressShgOverview | None = None
