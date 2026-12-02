"""Deterministic payout calculation and approval-gate enforcement engine."""

from __future__ import annotations

from dataclasses import dataclass
from decimal import Decimal
from enum import Enum
from typing import Sequence

from .money import MoneyInput, format_inr, round_money, to_decimal


class PayoutGateError(Exception):
    """Raised when attempting to release payouts before quality, buyer payment, or quorum approval."""


class PayoutStage(str, Enum):
    """Four-stage member payout stepper (Section 4.3)."""

    WORK_DONE = "work_done"
    QUALITY_PASSED = "quality_passed"
    BUYER_PAID = "buyer_paid"
    PAYOUT_APPROVED = "payout_approved"


@dataclass(frozen=True)
class MemberWorkInput:
    """Verified work and quality quantities for one member on an order."""

    member_id: str
    member_name: str
    task_name: str
    logged_quantity: int
    accepted_quantity: int
    rework_quantity: int = 0
    rejected_quantity: int = 0
    piece_rate: MoneyInput = "0.00"
    bonus: MoneyInput = "0.00"
    deductions: MoneyInput = "0.00"


@dataclass(frozen=True)
class MemberPayoutItem:
    """Calculated payout breakdown for a single member (rework never counts as accepted)."""

    member_id: str
    member_name: str
    task_name: str
    logged_quantity: int
    accepted_quantity: int
    rework_quantity: int
    rejected_quantity: int
    piece_rate: str
    gross_piece_earnings: str
    bonus: str
    deductions: str
    net_payout: str
    stage: PayoutStage
    explanation_facts: dict[str, object]

    def to_dict(self) -> dict[str, object]:
        return {
            "member_id": self.member_id,
            "member_name": self.member_name,
            "task_name": self.task_name,
            "logged_quantity": self.logged_quantity,
            "accepted_quantity": self.accepted_quantity,
            "rework_quantity": self.rework_quantity,
            "rejected_quantity": self.rejected_quantity,
            "piece_rate": self.piece_rate,
            "gross_piece_earnings": self.gross_piece_earnings,
            "bonus": self.bonus,
            "deductions": self.deductions,
            "net_payout": self.net_payout,
            "stage": self.stage.value,
            "explanation_facts": self.explanation_facts,
        }


@dataclass(frozen=True)
class OrderPayoutSummary:
    """Collective group payout calculation and approval status."""

    order_id: str
    stage: PayoutStage
    quality_passed: bool
    buyer_paid: bool
    quorum_approved: bool
    release_allowed: bool
    total_logged_units: int
    total_accepted_units: int
    total_rework_units: int
    total_rejected_units: int
    total_gross_payout: str
    total_deductions: str
    total_net_payout: str
    items: tuple[MemberPayoutItem, ...]

    def to_dict(self) -> dict[str, object]:
        return {
            "order_id": self.order_id,
            "stage": self.stage.value,
            "quality_passed": self.quality_passed,
            "buyer_paid": self.buyer_paid,
            "quorum_approved": self.quorum_approved,
            "release_allowed": self.release_allowed,
            "total_logged_units": self.total_logged_units,
            "total_accepted_units": self.total_accepted_units,
            "total_rework_units": self.total_rework_units,
            "total_rejected_units": self.total_rejected_units,
            "total_gross_payout": self.total_gross_payout,
            "total_deductions": self.total_deductions,
            "total_net_payout": self.total_net_payout,
            "items": [item.to_dict() for item in self.items],
        }


def determine_payout_stage(
    *,
    quality_passed: bool,
    buyer_paid: bool,
    quorum_approved: bool,
) -> PayoutStage:
    """Resolve the current 4-stage stepper milestone."""
    if quorum_approved and buyer_paid and quality_passed:
        return PayoutStage.PAYOUT_APPROVED
    if buyer_paid and quality_passed:
        return PayoutStage.BUYER_PAID
    if quality_passed:
        return PayoutStage.QUALITY_PASSED
    return PayoutStage.WORK_DONE


def calculate_payouts(
    *,
    order_id: str,
    entries: Sequence[MemberWorkInput],
    quality_passed: bool = False,
    buyer_paid: bool = False,
    quorum_approved: bool = False,
) -> OrderPayoutSummary:
    """Calculate member payouts strictly from accepted_quantity (never rework/rejects)."""
    if not order_id.strip():
        raise ValueError("order_id must not be empty.")

    stage = determine_payout_stage(
        quality_passed=quality_passed,
        buyer_paid=buyer_paid,
        quorum_approved=quorum_approved,
    )
    release_allowed = quality_passed and buyer_paid and quorum_approved

    items: list[MemberPayoutItem] = []
    total_logged = 0
    total_accepted = 0
    total_rework = 0
    total_rejected = 0
    total_gross = Decimal("0.00")
    total_deductions = Decimal("0.00")
    total_net = Decimal("0.00")

    for entry in entries:
        for field_name, qty in (
            ("logged_quantity", entry.logged_quantity),
            ("accepted_quantity", entry.accepted_quantity),
            ("rework_quantity", entry.rework_quantity),
            ("rejected_quantity", entry.rejected_quantity),
        ):
            if isinstance(qty, bool) or qty < 0:
                raise ValueError(f"{field_name} for {entry.member_id!r} cannot be negative.")

        accounted = entry.accepted_quantity + entry.rework_quantity + entry.rejected_quantity
        if accounted > entry.logged_quantity:
            raise ValueError(
                f"Member {entry.member_id!r}: accepted ({entry.accepted_quantity}) + "
                f"rework ({entry.rework_quantity}) + rejected ({entry.rejected_quantity}) "
                f"exceeds logged_quantity ({entry.logged_quantity})."
            )

        piece_rate = round_money(entry.piece_rate, field_name="piece_rate")
        bonus = round_money(entry.bonus, field_name="bonus")
        deduction = round_money(entry.deductions, field_name="deductions")
        if piece_rate < Decimal("0") or bonus < Decimal("0") or deduction < Decimal("0"):
            raise ValueError(f"Negative monetary values are not allowed for {entry.member_id!r}.")

        # Core invariant: ONLY accepted_quantity earns piece pay; rework_quantity never counts as accepted.
        gross_piece = round_money(Decimal(entry.accepted_quantity) * piece_rate, field_name="gross_piece_earnings")
        gross_with_bonus = round_money(gross_piece + bonus, field_name="gross_with_bonus")
        net = round_money(max(Decimal("0.00"), gross_with_bonus - deduction), field_name="net_payout")

        explanation_facts: dict[str, object] = {
            "member_name": entry.member_name,
            "task_name": entry.task_name,
            "logged_units": entry.logged_quantity,
            "accepted_units": entry.accepted_quantity,
            "rework_units_excluded": entry.rework_quantity,
            "rejected_units_excluded": entry.rejected_quantity,
            "piece_rate_inr": format_inr(piece_rate),
            "gross_piece_earnings_inr": format_inr(gross_piece),
            "bonus_inr": format_inr(bonus),
            "deductions_inr": format_inr(deduction),
            "net_payout_inr": format_inr(net),
            "stage": stage.value,
        }

        items.append(
            MemberPayoutItem(
                member_id=entry.member_id,
                member_name=entry.member_name,
                task_name=entry.task_name,
                logged_quantity=entry.logged_quantity,
                accepted_quantity=entry.accepted_quantity,
                rework_quantity=entry.rework_quantity,
                rejected_quantity=entry.rejected_quantity,
                piece_rate=format_inr(piece_rate),
                gross_piece_earnings=format_inr(gross_piece),
                bonus=format_inr(bonus),
                deductions=format_inr(deduction),
                net_payout=format_inr(net),
                stage=stage,
                explanation_facts=explanation_facts,
            )
        )

        total_logged += entry.logged_quantity
        total_accepted += entry.accepted_quantity
        total_rework += entry.rework_quantity
        total_rejected += entry.rejected_quantity
        total_gross += gross_with_bonus
        total_deductions += deduction
        total_net += net

    return OrderPayoutSummary(
        order_id=order_id,
        stage=stage,
        quality_passed=quality_passed,
        buyer_paid=buyer_paid,
        quorum_approved=quorum_approved,
        release_allowed=release_allowed,
        total_logged_units=total_logged,
        total_accepted_units=total_accepted,
        total_rework_units=total_rework,
        total_rejected_units=total_rejected,
        total_gross_payout=format_inr(total_gross),
        total_deductions=format_inr(total_deductions),
        total_net_payout=format_inr(total_net),
        items=tuple(items),
    )


def release_payout(summary: OrderPayoutSummary) -> OrderPayoutSummary:
    """Enforce human and quorum gates before releasing simulated payouts."""
    if not summary.quality_passed:
        raise PayoutGateError("Cannot release payout before quality inspection passes.")
    if not summary.buyer_paid:
        raise PayoutGateError("Cannot release payout before buyer payment is recorded.")
    if not summary.quorum_approved:
        raise PayoutGateError(
            "Cannot release payout before group quorum approval (silence is never consent)."
        )
    return summary
