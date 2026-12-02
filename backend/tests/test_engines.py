"""Unit and golden-number regression tests for UNNATI deterministic money engines."""

from __future__ import annotations

import sys
from pathlib import Path

import pytest

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.engines import (
    AllocationStatus,
    AllocationWeights,
    BuyerOfferStatus,
    CostEstimateInput,
    MaterialLineItem,
    MemberCapacityProfile,
    MemberWorkInput,
    PayoutGateError,
    PayoutStage,
    RiskLevel,
    TaskAllocationRequest,
    calculate_order_cost,
    calculate_payouts,
    check_order_readiness,
    check_wage_floor,
    evaluate_order_risk,
    format_inr,
    from_paise,
    recommend_allocation,
    release_payout,
    to_paise,
    validate_manual_override,
)


def test_money_precision_and_paise_roundtrip() -> None:
    assert format_inr("17000") == "17000.00"
    assert format_inr("10.005") == "10.01"
    assert to_paise("204.00") == 20400
    assert from_paise(20400) == "204.00"

    with pytest.raises(ValueError):
        format_inr(True)  # type: ignore[arg-type]
    with pytest.raises(ValueError):
        format_inr("not-a-number")


def test_cost_engine_golden_example_exact_match() -> None:
    """Section 8.3 Golden Example:
    100 units of fabric at 80.00, labour 7000, packaging 500, transport 500, overhead 1000,
    20% markup -> total cost 17000.00, recommended price 20400.00, expected profit 3400.00,
    price per unit 204.00. Buyer offer 19000.00 -> below_target with low-margin warning.
    """
    result = calculate_order_cost(
        CostEstimateInput(
            order_quantity=100,
            materials=[MaterialLineItem(name="Cotton Fabric", quantity=100, rate="80.00", unit="meters")],
            labour_total="7000.00",
            packaging_cost="500.00",
            transport_cost="500.00",
            shared_overhead_cost="1000.00",
            pricing_mode="markup",
            target_pct="20",
            buyer_offer="19000.00",
            estimated_person_days="14",
            skill_level="semi_skilled",
        )
    )

    assert result.total_material_cost == "8000.00"
    assert result.total_labour_cost == "7000.00"
    assert result.other_order_expenses == "2000.00"
    assert result.total_cost == "17000.00"
    assert result.cost_per_unit == "170.00"
    assert result.minimum_viable_price == "17000.00"
    assert result.recommended_price == "20400.00"
    assert result.expected_profit == "3400.00"
    assert result.price_per_unit == "204.00"
    assert result.recommended_markup_pct == "20.00"
    assert result.recommended_margin_pct == "16.67"

    assert result.buyer_offer_analysis is not None
    assert result.buyer_offer_analysis.status is BuyerOfferStatus.BELOW_TARGET
    assert result.buyer_offer_analysis.is_below_target is True
    assert result.buyer_offer_analysis.is_below_cost is False
    assert result.buyer_offer_analysis.expected_profit == "2000.00"
    assert "Low-margin warning" in result.buyer_offer_analysis.warning_message

    assert result.wage_floor_check is not None
    assert result.wage_floor_check.effective_daily_wage == "500.00"
    assert result.wage_floor_check.is_below_floor is False
    assert len(result.snapshot_hash) == 16


def test_cost_engine_distinguishes_margin_vs_markup_and_below_cost_offer() -> None:
    margin_res = calculate_order_cost(
        CostEstimateInput(
            order_quantity=100,
            materials=[MaterialLineItem(name="Fabric", quantity=100, rate="80.00")],
            labour_total="7000.00",
            packaging_cost="500.00",
            transport_cost="500.00",
            shared_overhead_cost="1000.00",
            pricing_mode="margin",
            target_pct="20",
            buyer_offer="15500.00",
        )
    )
    # 20% profit margin means price = 17000 / 0.80 = 21250.00 (25% markup).
    assert margin_res.recommended_price == "21250.00"
    assert margin_res.expected_profit == "4250.00"
    assert margin_res.recommended_margin_pct == "20.00"
    assert margin_res.recommended_markup_pct == "25.00"
    assert margin_res.buyer_offer_analysis is not None
    assert margin_res.buyer_offer_analysis.status is BuyerOfferStatus.BELOW_COST
    assert margin_res.buyer_offer_analysis.is_below_cost is True
    assert margin_res.buyer_offer_analysis.expected_profit == "-1500.00"


def test_wage_floor_warning_triggered_for_underpaid_labour() -> None:
    res = check_wage_floor(
        total_labour_cost="4000.00",
        person_days="10",
        skill_level="semi_skilled",
    )
    assert res.is_below_floor is True
    assert res.effective_daily_wage == "400.00"
    assert res.floor_daily_wage == "480.00"
    assert res.shortfall_per_day == "80.00"
    assert res.total_wage_shortfall == "800.00"
    assert "MH-MWA-2026-GARMENT-Z2" in res.warning_message


def _sample_members() -> list[MemberCapacityProfile]:
    return [
        MemberCapacityProfile(
            member_id="m1",
            name="Mangalatai",
            skills=("stitching", "cutting"),
            available_capacity=35,
            current_assigned_load=5,
        ),
        MemberCapacityProfile(
            member_id="m2",
            name="Sunita",
            skills=("stitching", "overlock"),
            available_capacity=40,
            current_assigned_load=0,
        ),
        MemberCapacityProfile(
            member_id="m3",
            name="Kavita",
            skills=("stitching",),
            available_capacity=40,
            current_assigned_load=10,
        ),
        MemberCapacityProfile(
            member_id="m4",
            name="Rekha",
            skills=("packaging",),  # Wrong skill for stitching
            available_capacity=50,
            current_assigned_load=0,
        ),
        MemberCapacityProfile(
            member_id="m5",
            name="Asha",
            skills=("stitching",),
            available_capacity=30,
            current_assigned_load=0,
            is_available=False,  # Unavailable
        ),
    ]


def test_allocation_respects_skills_availability_and_capacity() -> None:
    task = TaskAllocationRequest(
        task_id="t-1",
        task_name="Stitch cotton tote bags",
        required_skill="stitching",
        quantity_required=80,
        due_date="2026-12-12",
    )
    plan = recommend_allocation(task, _sample_members())

    assert plan.status is AllocationStatus.FULLY_ALLOCATED
    assert plan.is_feasible is True
    assert plan.allocated_quantity == 80
    assert plan.shortfall_quantity == 0

    assigned_ids = {a.member_id for a in plan.assignments}
    assert "m4" not in assigned_ids  # wrong skill never assigned
    assert "m5" not in assigned_ids  # unavailable never assigned

    # Remaining capacity strictly respected for each member.
    member_by_id = {m.member_id: m for m in _sample_members()}
    for item in plan.assignments:
        assert item.assigned_quantity <= member_by_id[item.member_id].remaining_capacity
        assert item.remaining_capacity_after >= 0

    excluded_codes = {e.member_id: e.reason_code for e in plan.excluded_members}
    assert excluded_codes["m4"] == "wrong_skill"
    assert excluded_codes["m5"] == "unavailable"


def test_allocation_shortfall_and_wrong_skill_fail_safely() -> None:
    # Over-capacity shortfall: eligible remaining capacity = 30 + 40 + 30 = 100, demand = 130.
    over_demand = TaskAllocationRequest(
        task_id="t-2",
        task_name="Bulk stitching",
        required_skill="stitching",
        quantity_required=130,
        due_date="2026-12-12",
    )
    shortfall_plan = recommend_allocation(over_demand, _sample_members())
    assert shortfall_plan.status is AllocationStatus.SHORTFALL
    assert shortfall_plan.is_feasible is False
    assert shortfall_plan.allocated_quantity == 100
    assert shortfall_plan.shortfall_quantity == 30
    assert len(shortfall_plan.rescue_options) > 0

    # Zero eligible members with required skill: fails safely with 0 allocated.
    missing_skill = TaskAllocationRequest(
        task_id="t-3",
        task_name="Zari embroidery",
        required_skill="embroidery",
        quantity_required=20,
        due_date="2026-12-12",
    )
    no_skill_plan = recommend_allocation(missing_skill, _sample_members())
    assert no_skill_plan.status is AllocationStatus.NO_ELIGIBLE_MEMBERS
    assert no_skill_plan.is_feasible is False
    assert no_skill_plan.allocated_quantity == 0
    assert no_skill_plan.shortfall_quantity == 20
    assert len(no_skill_plan.assignments) == 0


def test_allocation_manual_override_validation_and_fairness_slider() -> None:
    weights_fair = AllocationWeights.from_fairness_slider(0.0)
    weights_fast = AllocationWeights.from_fairness_slider(1.0)
    assert weights_fair.balance_weight > weights_fast.balance_weight
    assert weights_fast.capacity_weight > weights_fair.capacity_weight

    ok, errs = validate_manual_override(
        proposed_quantities={"m1": 25, "m2": 35, "m4": 10},  # m4 lacks stitching
        members=_sample_members(),
        required_skill="stitching",
        quantity_required=80,
    )
    assert ok is False
    assert any("lacks required skill" in e for e in errs)

    over_ok, over_errs = validate_manual_override(
        proposed_quantities={"m1": 35},  # m1 remaining capacity is 30
        members=_sample_members(),
        required_skill="stitching",
        quantity_required=80,
    )
    assert over_ok is False
    assert any("exceeds remaining capacity" in e for e in over_errs)


def test_payout_engine_excludes_rework_and_enforces_approval_gate() -> None:
    entries = [
        MemberWorkInput(
            member_id="m1",
            member_name="Mangalatai",
            task_name="Cotton bag stitching",
            logged_quantity=30,
            accepted_quantity=25,
            rework_quantity=4,
            rejected_quantity=1,
            piece_rate="70.00",
        ),
        MemberWorkInput(
            member_id="m2",
            member_name="Sunita",
            task_name="Cotton bag stitching",
            logged_quantity=20,
            accepted_quantity=20,
            rework_quantity=0,
            rejected_quantity=0,
            piece_rate="70.00",
        ),
    ]

    # Before approval: calculated strictly on accepted units (25*70 = 1750, 20*70 = 1400), release blocked.
    pending = calculate_payouts(
        order_id="ord-100",
        entries=entries,
        quality_passed=True,
        buyer_paid=True,
        quorum_approved=False,
    )
    assert pending.stage is PayoutStage.BUYER_PAID
    assert pending.release_allowed is False
    assert pending.total_logged_units == 50
    assert pending.total_accepted_units == 45
    assert pending.total_rework_units == 4
    assert pending.total_rejected_units == 1
    assert pending.items[0].net_payout == "1750.00"  # Rework (4) & Reject (1) NEVER counted
    assert pending.total_net_payout == "3150.00"

    with pytest.raises(PayoutGateError):
        release_payout(pending)

    # After quorum approval: stage reaches PAYOUT_APPROVED and release succeeds.
    approved = calculate_payouts(
        order_id="ord-100",
        entries=entries,
        quality_passed=True,
        buyer_paid=True,
        quorum_approved=True,
    )
    assert approved.stage is PayoutStage.PAYOUT_APPROVED
    assert approved.release_allowed is True
    assert release_payout(approved).total_net_payout == "3150.00"


def test_readiness_and_order_risk_engines() -> None:
    blocked = check_order_readiness(
        order_id="ord-100",
        ordered_quantity=100,
        logged_quantity=100,
        accepted_quantity=92,
        rework_quantity=6,
        rejected_quantity=2,
    )
    assert blocked.dispatch_ready is False
    assert len(blocked.block_reasons) == 2

    ready = check_order_readiness(
        order_id="ord-100",
        ordered_quantity=100,
        logged_quantity=102,
        accepted_quantity=100,
        rework_quantity=0,
        rejected_quantity=2,
    )
    assert ready.dispatch_ready is True
    assert ready.block_reasons == ()

    risk = evaluate_order_risk(
        order_id="ord-100",
        ordered_quantity=100,
        accepted_quantity=45,
        rework_quantity=12,
        days_remaining=1,
        stalled_assignment_count=2,
        buyer_payment_overdue=True,
    )
    assert risk.risk_level is RiskLevel.CRITICAL
    assert risk.risk_score >= 70
    assert len(risk.alerts) >= 3
    assert len(risk.recommended_rescue_actions) >= 3
