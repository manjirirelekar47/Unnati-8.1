"""Exact-precision Decimal financial calculation engine for Costing, 3-Tier Quality, and Payouts."""

from __future__ import annotations

from dataclasses import dataclass
from decimal import Decimal
from typing import Any

from .money import MoneyInput, format_inr, round_money, to_decimal

HUNDRED = Decimal("100")
STATUTORY_DAILY_WAGE_FLOOR = Decimal("480.00")
REJECTION_STIPEND_FRACTION = Decimal("0.10")


def _validate_non_negative_decimal(value: MoneyInput, *, field_name: str) -> Decimal:
    dec = to_decimal(value, field_name=field_name)
    if dec < Decimal("0"):
        raise ValueError(f"{field_name} cannot be negative.")
    return dec


@dataclass(frozen=True)
class ExactCostingResult:
    """Single-source-of-truth costing output rounded with ROUND_HALF_UP."""

    order_quantity: int
    material_cost: str
    labour_hours: str
    hourly_rate: str
    total_labour_cost: str
    overhead_cost: str
    leader_coordination_fee: str
    qc_inspection_fee: str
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

    def to_dict(self) -> dict[str, Any]:
        return {
            "order_quantity": self.order_quantity,
            "material_cost": self.material_cost,
            "labour_hours": self.labour_hours,
            "hourly_rate": self.hourly_rate,
            "total_labour_cost": self.total_labour_cost,
            "overhead_cost": self.overhead_cost,
            "leader_coordination_fee": self.leader_coordination_fee,
            "qc_inspection_fee": self.qc_inspection_fee,
            "total_cost": self.total_cost,
            "markup_percent": self.markup_percent,
            "markup_amount": self.markup_amount,
            "fair_quote": self.fair_quote,
            "projected_group_profit": self.projected_group_profit,
            "profit_margin_percent": self.profit_margin_percent,
            "piece_rate": self.piece_rate,
            "material_cost_per_unit": self.material_cost_per_unit,
            "daily_wage_equivalent": self.daily_wage_equivalent,
            "min_wage_compliant": self.min_wage_compliant,
            "buyer_offer": self.buyer_offer,
            "buyer_offer_profit": self.buyer_offer_profit,
            "buyer_offer_shortfall": self.buyer_offer_shortfall,
            "buyer_offer_warning": self.buyer_offer_warning,
        }


def calculate_exact_costing(
    *,
    order_quantity: int,
    material_cost: MoneyInput = "0.00",
    labour_hours: MoneyInput = "0",
    hourly_rate: MoneyInput = "0",
    overhead_cost: MoneyInput = "0.00",
    leader_coordination_fee: MoneyInput = "0.00",
    qc_inspection_fee: MoneyInput = "0.00",
    markup_percent: MoneyInput = "20",
    buyer_offer: MoneyInput | None = None,
    labour_total_override: MoneyInput | None = None,
) -> ExactCostingResult:
    """Compute exact costing using Decimal + ROUND_HALF_UP with zero floating-point drift."""
    if isinstance(order_quantity, bool) or not isinstance(order_quantity, int) or order_quantity <= 0:
        raise ValueError("order_quantity must be a positive integer.")

    qty_dec = Decimal(order_quantity)
    mat_dec = round_money(
        _validate_non_negative_decimal(material_cost, field_name="material_cost"),
        field_name="material_cost",
    )
    hours_dec = _validate_non_negative_decimal(labour_hours, field_name="labour_hours")
    rate_dec = _validate_non_negative_decimal(hourly_rate, field_name="hourly_rate")
    overhead_dec = round_money(
        _validate_non_negative_decimal(overhead_cost, field_name="overhead_cost"),
        field_name="overhead_cost",
    )
    leader_fee_dec = round_money(
        _validate_non_negative_decimal(
            leader_coordination_fee, field_name="leader_coordination_fee"
        ),
        field_name="leader_coordination_fee",
    )
    qc_fee_dec = round_money(
        _validate_non_negative_decimal(
            qc_inspection_fee, field_name="qc_inspection_fee"
        ),
        field_name="qc_inspection_fee",
    )
    markup_pct_dec = round_money(
        _validate_non_negative_decimal(markup_percent, field_name="markup_percent"),
        field_name="markup_percent",
    )

    if labour_total_override is not None:
        total_labour = round_money(
            _validate_non_negative_decimal(
                labour_total_override, field_name="labour_total_override"
            ),
            field_name="total_labour_cost",
        )
        effective_hourly = (
            round_money(total_labour / hours_dec, field_name="hourly_rate")
            if hours_dec > Decimal("0")
            else rate_dec
        )
    else:
        total_labour = round_money(hours_dec * rate_dec, field_name="total_labour_cost")
        effective_hourly = rate_dec

    total_cost = round_money(
        mat_dec + total_labour + overhead_dec + leader_fee_dec + qc_fee_dec,
        field_name="total_cost",
    )
    markup_amount = round_money(
        total_cost * (markup_pct_dec / HUNDRED), field_name="markup_amount"
    )
    fair_quote = round_money(total_cost + markup_amount, field_name="fair_quote")
    projected_profit = round_money(
        fair_quote - total_cost, field_name="projected_group_profit"
    )
    profit_margin_pct = (
        round_money(
            (projected_profit / fair_quote) * HUNDRED,
            field_name="profit_margin_percent",
        )
        if fair_quote > Decimal("0")
        else Decimal("0.00")
    )
    piece_rate = round_money(total_labour / qty_dec, field_name="piece_rate")
    material_per_unit = round_money(
        mat_dec / qty_dec, field_name="material_cost_per_unit"
    )
    daily_wage = round_money(
        effective_hourly * Decimal("8"), field_name="daily_wage_equivalent"
    )
    min_wage_compliant = daily_wage >= STATUTORY_DAILY_WAGE_FLOOR

    buyer_offer_str: str | None = None
    buyer_profit_str: str | None = None
    buyer_shortfall_str: str | None = None
    buyer_warning = False
    if buyer_offer is not None:
        offer_dec = round_money(
            _validate_non_negative_decimal(buyer_offer, field_name="buyer_offer"),
            field_name="buyer_offer",
        )
        offer_profit = round_money(
            offer_dec - total_cost, field_name="buyer_offer_profit"
        )
        offer_shortfall = round_money(
            max(Decimal("0.00"), fair_quote - offer_dec),
            field_name="buyer_offer_shortfall",
        )
        buyer_offer_str = format_inr(offer_dec)
        buyer_profit_str = format_inr(offer_profit)
        buyer_shortfall_str = format_inr(offer_shortfall)
        buyer_warning = offer_dec < fair_quote

    return ExactCostingResult(
        order_quantity=order_quantity,
        material_cost=format_inr(mat_dec),
        labour_hours=format_inr(hours_dec),
        hourly_rate=format_inr(effective_hourly),
        total_labour_cost=format_inr(total_labour),
        overhead_cost=format_inr(overhead_dec),
        leader_coordination_fee=format_inr(leader_fee_dec),
        qc_inspection_fee=format_inr(qc_fee_dec),
        total_cost=format_inr(total_cost),
        markup_percent=format_inr(markup_pct_dec),
        markup_amount=format_inr(markup_amount),
        fair_quote=format_inr(fair_quote),
        projected_group_profit=format_inr(projected_profit),
        profit_margin_percent=format_inr(profit_margin_pct),
        piece_rate=format_inr(piece_rate),
        material_cost_per_unit=format_inr(material_per_unit),
        daily_wage_equivalent=format_inr(daily_wage),
        min_wage_compliant=min_wage_compliant,
        buyer_offer=buyer_offer_str,
        buyer_offer_profit=buyer_profit_str,
        buyer_offer_shortfall=buyer_shortfall_str,
        buyer_offer_warning=buyer_warning,
    )


def compute_rejection_allowance_cap(assigned_qty: int) -> int:
    """Compute maximum rejected units eligible for the 10% effort stipend."""
    if isinstance(assigned_qty, bool) or not isinstance(assigned_qty, int):
        raise ValueError("assigned_qty must be an integer.")
    if assigned_qty <= 0:
        return 0
    if assigned_qty <= 10:
        return 1
    return min(assigned_qty, max(2, (assigned_qty * 5) // 100))


@dataclass(frozen=True)
class MemberQualityPayoutResult:
    """Exact 3-tier member payout + group margin impact from quality counts."""

    assigned_qty: int
    grade_a_qty: int
    rework_qty: int
    rejected_qty: int
    uninspected_qty: int
    piece_rate: str
    material_cost_per_unit: str
    grade_a_pay: str
    rework_payable_now: str
    rework_held_potential: str
    rejection_allowance_cap: int
    stipend_eligible_rejected: int
    uncapped_excess_rejected: int
    stipend_rate_per_unit: str
    rejected_stipend_pay: str
    total_payable_now: str
    rejected_material_loss: str
    total_rejection_impact: str

    def to_dict(self) -> dict[str, Any]:
        return {
            "assigned_qty": self.assigned_qty,
            "grade_a_qty": self.grade_a_qty,
            "rework_qty": self.rework_qty,
            "rejected_qty": self.rejected_qty,
            "uninspected_qty": self.uninspected_qty,
            "piece_rate": self.piece_rate,
            "material_cost_per_unit": self.material_cost_per_unit,
            "grade_a_pay": self.grade_a_pay,
            "rework_payable_now": self.rework_payable_now,
            "rework_held_potential": self.rework_held_potential,
            "rejection_allowance_cap": self.rejection_allowance_cap,
            "stipend_eligible_rejected": self.stipend_eligible_rejected,
            "uncapped_excess_rejected": self.uncapped_excess_rejected,
            "stipend_rate_per_unit": self.stipend_rate_per_unit,
            "rejected_stipend_pay": self.rejected_stipend_pay,
            "total_payable_now": self.total_payable_now,
            "rejected_material_loss": self.rejected_material_loss,
            "total_rejection_impact": self.total_rejection_impact,
        }


def calculate_member_quality_payout(
    *,
    assigned_qty: int,
    grade_a_qty: int,
    rework_qty: int,
    rejected_qty: int,
    piece_rate: MoneyInput,
    material_cost_per_unit: MoneyInput = "0.00",
) -> MemberQualityPayoutResult:
    """Compute exact 3-tier member payout (Grade A 100%, Rework ₹0 held, Rejected 10% capped)."""
    for label, val in (
        ("assigned_qty", assigned_qty),
        ("grade_a_qty", grade_a_qty),
        ("rework_qty", rework_qty),
        ("rejected_qty", rejected_qty),
    ):
        if isinstance(val, bool) or not isinstance(val, int) or val < 0:
            raise ValueError(f"{label} must be a non-negative integer.")

    total_inspected = grade_a_qty + rework_qty + rejected_qty
    if total_inspected > assigned_qty:
        raise ValueError(
            f"Inspected quantities ({grade_a_qty} + {rework_qty} + {rejected_qty} = {total_inspected}) "
            f"exceed assigned_qty ({assigned_qty})."
        )

    rate_dec = round_money(
        _validate_non_negative_decimal(piece_rate, field_name="piece_rate"),
        field_name="piece_rate",
    )
    mat_unit_dec = round_money(
        _validate_non_negative_decimal(
            material_cost_per_unit, field_name="material_cost_per_unit"
        ),
        field_name="material_cost_per_unit",
    )

    grade_a_pay = round_money(Decimal(grade_a_qty) * rate_dec, field_name="grade_a_pay")
    rework_payable_now = Decimal("0.00")
    rework_held_potential = round_money(
        Decimal(rework_qty) * rate_dec, field_name="rework_held_potential"
    )

    cap = compute_rejection_allowance_cap(assigned_qty)
    stipend_eligible = min(rejected_qty, cap)
    uncapped_excess = max(0, rejected_qty - cap)
    stipend_rate = round_money(
        rate_dec * REJECTION_STIPEND_FRACTION, field_name="stipend_rate_per_unit"
    )
    rejected_stipend_pay = round_money(
        Decimal(stipend_eligible) * stipend_rate, field_name="rejected_stipend_pay"
    )

    total_payable_now = round_money(
        grade_a_pay + rejected_stipend_pay, field_name="total_payable_now"
    )
    uninspected_qty = assigned_qty - total_inspected
    rejected_material_loss = round_money(
        Decimal(rejected_qty) * mat_unit_dec, field_name="rejected_material_loss"
    )
    total_rejection_impact = round_money(
        rejected_material_loss + rejected_stipend_pay,
        field_name="total_rejection_impact",
    )

    return MemberQualityPayoutResult(
        assigned_qty=assigned_qty,
        grade_a_qty=grade_a_qty,
        rework_qty=rework_qty,
        rejected_qty=rejected_qty,
        uninspected_qty=uninspected_qty,
        piece_rate=format_inr(rate_dec),
        material_cost_per_unit=format_inr(mat_unit_dec),
        grade_a_pay=format_inr(grade_a_pay),
        rework_payable_now=format_inr(rework_payable_now),
        rework_held_potential=format_inr(rework_held_potential),
        rejection_allowance_cap=cap,
        stipend_eligible_rejected=stipend_eligible,
        uncapped_excess_rejected=uncapped_excess,
        stipend_rate_per_unit=format_inr(stipend_rate),
        rejected_stipend_pay=format_inr(rejected_stipend_pay),
        total_payable_now=format_inr(total_payable_now),
        rejected_material_loss=format_inr(rejected_material_loss),
        total_rejection_impact=format_inr(total_rejection_impact),
    )
