"""Deterministic Fair-Cost Calculator engine for UNNATI SHG orders."""

from __future__ import annotations

import hashlib
import json
from dataclasses import dataclass, field
from decimal import Decimal
from enum import Enum
from typing import Literal, Sequence

from .money import MoneyInput, format_inr, round_money, to_decimal
from .wage_floor import WageFloorResult, check_wage_floor

HUNDRED = Decimal("100")


class BuyerOfferStatus(str, Enum):
    """Assessment of a buyer's quoted price against cost and target pricing."""

    ABOVE_TARGET = "above_target"
    BELOW_TARGET = "below_target"
    BELOW_COST = "below_cost"


@dataclass(frozen=True)
class MaterialLineItem:
    """Single raw-material input row."""

    name: str
    quantity: MoneyInput
    rate: MoneyInput
    unit: str = "units"

    def line_total(self) -> Decimal:
        qty = to_decimal(self.quantity, field_name=f"material[{self.name}].quantity")
        rate = to_decimal(self.rate, field_name=f"material[{self.name}].rate")
        if qty < Decimal("0"):
            raise ValueError(f"Material quantity for {self.name!r} cannot be negative.")
        if rate < Decimal("0"):
            raise ValueError(f"Material rate for {self.name!r} cannot be negative.")
        return round_money(qty * rate, field_name=f"material[{self.name}].total")


@dataclass(frozen=True)
class CostEstimateInput:
    """Full input specification for fair-cost estimation."""

    order_quantity: int
    materials: Sequence[MaterialLineItem] = ()
    labour_total: MoneyInput | None = None
    piece_rate: MoneyInput | None = None
    labour_hours: MoneyInput | None = None
    hourly_rate: MoneyInput | None = None
    packaging_cost: MoneyInput = "0.00"
    transport_cost: MoneyInput = "0.00"
    utilities_cost: MoneyInput = "0.00"
    shared_overhead_cost: MoneyInput = "0.00"
    expected_wastage_pct: MoneyInput = "0"
    pricing_mode: Literal["markup", "margin"] = "markup"
    target_pct: MoneyInput = "20"
    buyer_offer: MoneyInput | None = None
    estimated_person_days: MoneyInput | None = None
    skill_level: str = "semi_skilled"
    version: int = 1


@dataclass(frozen=True)
class BuyerOfferAnalysis:
    """Comparison of a buyer offer against true order cost and target profit."""

    buyer_offer: str
    buyer_offer_per_unit: str
    expected_profit: str
    actual_markup_pct: str
    actual_margin_pct: str
    gap_to_recommended: str
    status: BuyerOfferStatus
    is_below_cost: bool
    is_below_target: bool
    warning_message: str

    def to_dict(self) -> dict[str, object]:
        return {
            "buyer_offer": self.buyer_offer,
            "buyer_offer_per_unit": self.buyer_offer_per_unit,
            "expected_profit": self.expected_profit,
            "actual_markup_pct": self.actual_markup_pct,
            "actual_margin_pct": self.actual_margin_pct,
            "gap_to_recommended": self.gap_to_recommended,
            "status": self.status.value,
            "is_below_cost": self.is_below_cost,
            "is_below_target": self.is_below_target,
            "warning_message": self.warning_message,
        }


@dataclass(frozen=True)
class CostEstimateResult:
    """Deterministic fair-cost breakdown, pricing guidance, and snapshot metadata."""

    version: int
    order_quantity: int
    total_material_cost: str
    total_labour_cost: str
    packaging_cost: str
    transport_cost: str
    utilities_cost: str
    shared_overhead_cost: str
    other_order_expenses: str
    wastage_buffer_cost: str
    total_cost: str
    cost_per_unit: str
    minimum_viable_price: str
    pricing_mode: str
    target_pct: str
    recommended_price: str
    price_per_unit: str
    expected_profit: str
    recommended_markup_pct: str
    recommended_margin_pct: str
    buyer_offer_analysis: BuyerOfferAnalysis | None = None
    wage_floor_check: WageFloorResult | None = None
    warnings: tuple[str, ...] = field(default_factory=tuple)
    snapshot_hash: str = ""

    def to_dict(self) -> dict[str, object]:
        return {
            "version": self.version,
            "order_quantity": self.order_quantity,
            "total_material_cost": self.total_material_cost,
            "total_labour_cost": self.total_labour_cost,
            "packaging_cost": self.packaging_cost,
            "transport_cost": self.transport_cost,
            "utilities_cost": self.utilities_cost,
            "shared_overhead_cost": self.shared_overhead_cost,
            "other_order_expenses": self.other_order_expenses,
            "wastage_buffer_cost": self.wastage_buffer_cost,
            "total_cost": self.total_cost,
            "cost_per_unit": self.cost_per_unit,
            "minimum_viable_price": self.minimum_viable_price,
            "pricing_mode": self.pricing_mode,
            "target_pct": self.target_pct,
            "recommended_price": self.recommended_price,
            "price_per_unit": self.price_per_unit,
            "expected_profit": self.expected_profit,
            "recommended_markup_pct": self.recommended_markup_pct,
            "recommended_margin_pct": self.recommended_margin_pct,
            "buyer_offer_analysis": (
                self.buyer_offer_analysis.to_dict() if self.buyer_offer_analysis else None
            ),
            "wage_floor_check": (
                self.wage_floor_check.to_dict() if self.wage_floor_check else None
            ),
            "warnings": list(self.warnings),
            "snapshot_hash": self.snapshot_hash,
        }


def _resolve_labour_cost(inputs: CostEstimateInput) -> Decimal:
    if inputs.labour_total is not None:
        labour = round_money(inputs.labour_total, field_name="labour_total")
    elif inputs.piece_rate is not None:
        rate = to_decimal(inputs.piece_rate, field_name="piece_rate")
        labour = round_money(rate * Decimal(inputs.order_quantity), field_name="labour_from_piece_rate")
    elif inputs.labour_hours is not None and inputs.hourly_rate is not None:
        hours = to_decimal(inputs.labour_hours, field_name="labour_hours")
        rate = to_decimal(inputs.hourly_rate, field_name="hourly_rate")
        labour = round_money(hours * rate, field_name="labour_from_hours")
    else:
        labour = Decimal("0.00")

    if labour < Decimal("0"):
        raise ValueError("Labour cost cannot be negative.")
    return labour


def _pct_str(value: Decimal) -> str:
    return f"{round_money(value, field_name='percentage'):.2f}"


def calculate_order_cost(inputs: CostEstimateInput) -> CostEstimateResult:
    """Compute fair order cost, selling price, markup vs margin, and risk warnings."""
    if isinstance(inputs.order_quantity, bool) or inputs.order_quantity <= 0:
        raise ValueError("order_quantity must be a positive integer.")
    if inputs.version <= 0:
        raise ValueError("version must be a positive integer.")

    qty_dec = Decimal(inputs.order_quantity)

    material_total = Decimal("0.00")
    for item in inputs.materials:
        material_total += item.line_total()
    material_total = round_money(material_total, field_name="total_material_cost")

    labour_total = _resolve_labour_cost(inputs)

    packaging = round_money(inputs.packaging_cost, field_name="packaging_cost")
    transport = round_money(inputs.transport_cost, field_name="transport_cost")
    utilities = round_money(inputs.utilities_cost, field_name="utilities_cost")
    overhead = round_money(inputs.shared_overhead_cost, field_name="shared_overhead_cost")
    for label, val in (
        ("packaging_cost", packaging),
        ("transport_cost", transport),
        ("utilities_cost", utilities),
        ("shared_overhead_cost", overhead),
    ):
        if val < Decimal("0"):
            raise ValueError(f"{label} cannot be negative.")

    other_expenses = round_money(packaging + transport + utilities + overhead, field_name="other_order_expenses")

    wastage_pct = to_decimal(inputs.expected_wastage_pct, field_name="expected_wastage_pct")
    if wastage_pct < Decimal("0") or wastage_pct >= HUNDRED:
        raise ValueError("expected_wastage_pct must be between 0 and 99.99.")

    base_cost = material_total + labour_total + other_expenses
    wastage_buffer = round_money(
        (material_total + labour_total) * (wastage_pct / HUNDRED),
        field_name="wastage_buffer_cost",
    )
    total_cost = round_money(base_cost + wastage_buffer, field_name="total_cost")
    cost_per_unit = round_money(total_cost / qty_dec, field_name="cost_per_unit")
    minimum_viable_price = total_cost

    target_pct = to_decimal(inputs.target_pct, field_name="target_pct")
    if target_pct < Decimal("0"):
        raise ValueError("target_pct cannot be negative.")

    mode = inputs.pricing_mode.strip().lower()
    if mode == "markup":
        recommended_price = round_money(total_cost * (Decimal("1") + target_pct / HUNDRED), field_name="recommended_price")
    elif mode == "margin":
        if target_pct >= HUNDRED:
            raise ValueError("Target margin percentage must be strictly less than 100.")
        recommended_price = round_money(
            total_cost / (Decimal("1") - target_pct / HUNDRED),
            field_name="recommended_price",
        )
    else:
        raise ValueError(f"Unsupported pricing_mode {inputs.pricing_mode!r}; use 'markup' or 'margin'.")

    price_per_unit = round_money(recommended_price / qty_dec, field_name="price_per_unit")
    expected_profit = round_money(recommended_price - total_cost, field_name="expected_profit")

    recommended_markup_pct = (
        round_money(((recommended_price - total_cost) / total_cost) * HUNDRED, field_name="recommended_markup_pct")
        if total_cost > Decimal("0")
        else Decimal("0.00")
    )
    recommended_margin_pct = (
        round_money(((recommended_price - total_cost) / recommended_price) * HUNDRED, field_name="recommended_margin_pct")
        if recommended_price > Decimal("0")
        else Decimal("0.00")
    )

    warnings: list[str] = []

    buyer_analysis: BuyerOfferAnalysis | None = None
    if inputs.buyer_offer is not None:
        offer_dec = round_money(inputs.buyer_offer, field_name="buyer_offer")
        if offer_dec < Decimal("0"):
            raise ValueError("buyer_offer cannot be negative.")
        offer_per_unit = round_money(offer_dec / qty_dec, field_name="buyer_offer_per_unit")
        offer_profit = round_money(offer_dec - total_cost, field_name="offer_profit")
        offer_markup = (
            round_money(((offer_dec - total_cost) / total_cost) * HUNDRED, field_name="offer_markup_pct")
            if total_cost > Decimal("0")
            else Decimal("0.00")
        )
        offer_margin = (
            round_money(((offer_dec - total_cost) / offer_dec) * HUNDRED, field_name="offer_margin_pct")
            if offer_dec > Decimal("0")
            else Decimal("-100.00")
        )
        gap = round_money(recommended_price - offer_dec, field_name="gap_to_recommended")

        if offer_dec < total_cost:
            status = BuyerOfferStatus.BELOW_COST
            is_below_cost = True
            is_below_target = True
            warning_msg = (
                f"Below-cost warning: buyer offer INR {format_inr(offer_dec)} is below total order "
                f"cost INR {format_inr(total_cost)} (loss of INR {format_inr(abs(offer_profit))})."
            )
            warnings.append(warning_msg)
        elif offer_dec < recommended_price:
            status = BuyerOfferStatus.BELOW_TARGET
            is_below_cost = False
            is_below_target = True
            warning_msg = (
                f"Low-margin warning: buyer offer INR {format_inr(offer_dec)} is below target quote "
                f"INR {format_inr(recommended_price)} (margin {format_inr(offer_margin)}% vs target "
                f"{format_inr(recommended_margin_pct)}%)."
            )
            warnings.append(warning_msg)
        else:
            status = BuyerOfferStatus.ABOVE_TARGET
            is_below_cost = False
            is_below_target = False
            warning_msg = ""

        buyer_analysis = BuyerOfferAnalysis(
            buyer_offer=format_inr(offer_dec),
            buyer_offer_per_unit=format_inr(offer_per_unit),
            expected_profit=format_inr(offer_profit),
            actual_markup_pct=_pct_str(offer_markup),
            actual_margin_pct=_pct_str(offer_margin),
            gap_to_recommended=format_inr(gap),
            status=status,
            is_below_cost=is_below_cost,
            is_below_target=is_below_target,
            warning_message=warning_msg,
        )

    wage_check: WageFloorResult | None = None
    if inputs.estimated_person_days is not None:
        wage_check = check_wage_floor(
            total_labour_cost=labour_total,
            person_days=inputs.estimated_person_days,
            skill_level=inputs.skill_level,
        )
        if wage_check.is_below_floor:
            warnings.append(wage_check.warning_message)

    prelim = CostEstimateResult(
        version=inputs.version,
        order_quantity=inputs.order_quantity,
        total_material_cost=format_inr(material_total),
        total_labour_cost=format_inr(labour_total),
        packaging_cost=format_inr(packaging),
        transport_cost=format_inr(transport),
        utilities_cost=format_inr(utilities),
        shared_overhead_cost=format_inr(overhead),
        other_order_expenses=format_inr(other_expenses),
        wastage_buffer_cost=format_inr(wastage_buffer),
        total_cost=format_inr(total_cost),
        cost_per_unit=format_inr(cost_per_unit),
        minimum_viable_price=format_inr(minimum_viable_price),
        pricing_mode=mode,
        target_pct=_pct_str(target_pct),
        recommended_price=format_inr(recommended_price),
        price_per_unit=format_inr(price_per_unit),
        expected_profit=format_inr(expected_profit),
        recommended_markup_pct=_pct_str(recommended_markup_pct),
        recommended_margin_pct=_pct_str(recommended_margin_pct),
        buyer_offer_analysis=buyer_analysis,
        wage_floor_check=wage_check,
        warnings=tuple(warnings),
        snapshot_hash="",
    )
    canonical = json.dumps(prelim.to_dict(), sort_keys=True)
    digest = hashlib.sha256(canonical.encode("utf-8")).hexdigest()[:16]
    return CostEstimateResult(**{**prelim.__dict__, "snapshot_hash": digest})
