"""Deterministic order readiness and early-warning risk engines."""

from __future__ import annotations

from dataclasses import dataclass
from enum import Enum


class RiskLevel(str, Enum):
    """Early-warning risk classification for active orders."""

    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"
    CRITICAL = "critical"


@dataclass(frozen=True)
class OrderReadinessResult:
    """Tracks production, inspection, rework, and dispatch readiness gate."""

    order_id: str
    ordered_quantity: int
    logged_quantity: int
    inspected_quantity: int
    accepted_quantity: int
    rework_quantity: int
    rejected_quantity: int
    pending_production_quantity: int
    pending_inspection_quantity: int
    dispatch_ready: bool
    block_reasons: tuple[str, ...]

    def to_dict(self) -> dict[str, object]:
        return {
            "order_id": self.order_id,
            "ordered_quantity": self.ordered_quantity,
            "logged_quantity": self.logged_quantity,
            "inspected_quantity": self.inspected_quantity,
            "accepted_quantity": self.accepted_quantity,
            "rework_quantity": self.rework_quantity,
            "rejected_quantity": self.rejected_quantity,
            "pending_production_quantity": self.pending_production_quantity,
            "pending_inspection_quantity": self.pending_inspection_quantity,
            "dispatch_ready": self.dispatch_ready,
            "block_reasons": list(self.block_reasons),
        }


@dataclass(frozen=True)
class OrderRiskResult:
    """Early-warning assessment for the Monitor agent (Section 5.5 N9)."""

    order_id: str
    risk_level: RiskLevel
    risk_score: int
    completion_pct: float
    rework_rate_pct: float
    days_remaining: int
    stalled_assignment_count: int
    buyer_payment_overdue: bool
    alerts: tuple[str, ...]
    recommended_rescue_actions: tuple[str, ...]

    def to_dict(self) -> dict[str, object]:
        return {
            "order_id": self.order_id,
            "risk_level": self.risk_level.value,
            "risk_score": self.risk_score,
            "completion_pct": self.completion_pct,
            "rework_rate_pct": self.rework_rate_pct,
            "days_remaining": self.days_remaining,
            "stalled_assignment_count": self.stalled_assignment_count,
            "buyer_payment_overdue": self.buyer_payment_overdue,
            "alerts": list(self.alerts),
            "recommended_rescue_actions": list(self.recommended_rescue_actions),
        }


def check_order_readiness(
    *,
    order_id: str,
    ordered_quantity: int,
    logged_quantity: int,
    accepted_quantity: int,
    rework_quantity: int = 0,
    rejected_quantity: int = 0,
    checkpoints_passed: bool = True,
) -> OrderReadinessResult:
    """Compute readiness metrics and block dispatch until accepted_quantity meets target."""
    if ordered_quantity <= 0:
        raise ValueError("ordered_quantity must be positive.")
    for name, val in (
        ("logged_quantity", logged_quantity),
        ("accepted_quantity", accepted_quantity),
        ("rework_quantity", rework_quantity),
        ("rejected_quantity", rejected_quantity),
    ):
        if val < 0:
            raise ValueError(f"{name} cannot be negative.")

    inspected_quantity = accepted_quantity + rework_quantity + rejected_quantity
    if inspected_quantity > logged_quantity:
        raise ValueError("inspected_quantity cannot exceed logged_quantity.")

    pending_production = max(0, ordered_quantity - logged_quantity)
    pending_inspection = max(0, logged_quantity - inspected_quantity)

    block_reasons: list[str] = []
    if accepted_quantity < ordered_quantity:
        shortfall = ordered_quantity - accepted_quantity
        block_reasons.append(
            f"Accepted quantity ({accepted_quantity}/{ordered_quantity}) is short by {shortfall} units."
        )
    if rework_quantity > 0:
        block_reasons.append(
            f"{rework_quantity} units are marked for rework and must pass re-inspection."
        )
    if not checkpoints_passed:
        block_reasons.append("Required production/dispatch quality checkpoints are incomplete.")

    dispatch_ready = (
        accepted_quantity >= ordered_quantity
        and rework_quantity == 0
        and checkpoints_passed
    )

    return OrderReadinessResult(
        order_id=order_id,
        ordered_quantity=ordered_quantity,
        logged_quantity=logged_quantity,
        inspected_quantity=inspected_quantity,
        accepted_quantity=accepted_quantity,
        rework_quantity=rework_quantity,
        rejected_quantity=rejected_quantity,
        pending_production_quantity=pending_production,
        pending_inspection_quantity=pending_inspection,
        dispatch_ready=dispatch_ready,
        block_reasons=tuple(block_reasons),
    )


def evaluate_order_risk(
    *,
    order_id: str,
    ordered_quantity: int,
    accepted_quantity: int,
    rework_quantity: int,
    days_remaining: int,
    stalled_assignment_count: int = 0,
    buyer_payment_overdue: bool = False,
) -> OrderRiskResult:
    """Score deadline, rework, stalled-task, and unpaid-buyer risk deterministically."""
    if ordered_quantity <= 0:
        raise ValueError("ordered_quantity must be positive.")

    completion_pct = round(min(100.0, (accepted_quantity / ordered_quantity) * 100.0), 2)
    inspected = max(1, accepted_quantity + rework_quantity)
    rework_rate_pct = round((rework_quantity / inspected) * 100.0, 2)

    score = 0
    alerts: list[str] = []
    rescues: list[str] = []

    if days_remaining <= 1 and completion_pct < 90.0:
        score += 45
        alerts.append(f"Only {days_remaining} day(s) left with {completion_pct:.0f}% accepted.")
        rescues.append("Reallocate remaining units to high-capacity skilled members immediately.")
    elif days_remaining <= 3 and completion_pct < 70.0:
        score += 30
        alerts.append(f"Deadline approaching ({days_remaining} days) at {completion_pct:.0f}% completion.")
        rescues.append("Propose shifting stalled tasks to available members or splitting dispatch.")

    if stalled_assignment_count > 0:
        score += min(25, stalled_assignment_count * 10)
        alerts.append(f"{stalled_assignment_count} member assignment(s) show no progress.")
        rescues.append("Send leader check-in or redistribute stalled task cards.")

    if rework_rate_pct >= 15.0:
        score += 20
        alerts.append(f"Elevated rework rate ({rework_rate_pct:.1f}%).")
        rescues.append("Run mid-batch quality check against buyer specification checklist.")

    if buyer_payment_overdue:
        score += 20
        alerts.append("Buyer payment is overdue; member payouts remain blocked at Buyer Paid gate.")
        rescues.append("Send payment reminder to buyer before releasing dispatch.")

    score = min(100, score)
    if score >= 70:
        level = RiskLevel.CRITICAL
    elif score >= 45:
        level = RiskLevel.HIGH
    elif score >= 20:
        level = RiskLevel.MEDIUM
    else:
        level = RiskLevel.LOW

    return OrderRiskResult(
        order_id=order_id,
        risk_level=level,
        risk_score=score,
        completion_pct=completion_pct,
        rework_rate_pct=rework_rate_pct,
        days_remaining=days_remaining,
        stalled_assignment_count=stalled_assignment_count,
        buyer_payment_overdue=buyer_payment_overdue,
        alerts=tuple(alerts),
        recommended_rescue_actions=tuple(rescues),
    )
