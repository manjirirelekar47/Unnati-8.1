"""Negative-path safety regression tests (Section 12: 5 mandatory negative paths).

Verifies that:
1. Cross-group access is blocked safely
2. Over-logging beyond assigned/accounted limits fails safely
3. Rework is never counted as accepted payable quantity
4. Payout release before quality/buyer-pay/group-approval fails safely
5. Silence / non-replies / expired windows never count as consent
"""

from __future__ import annotations

import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.approvals import QuorumStatus, evaluate_quorum
from app.engines import (
    AllocationStatus,
    MemberCapacityProfile,
    MemberWorkInput,
    PayoutGateError,
    TaskAllocationRequest,
    calculate_payouts,
    check_order_readiness,
    recommend_allocation,
    release_payout,
    validate_manual_override,
)


def test_negative_path_1_cross_group_and_wrong_skill_isolation() -> None:
    """Members outside the target skill/group roster cannot be allocated order tasks."""
    group_a_members = [
        MemberCapacityProfile(
            member_id="grpA-m1",
            name="Mangalatai",
            skills=("stitching",),
            available_capacity=20,
        )
    ]
    # Simulate wrong-group/wrong-skill member attempting manual override injection
    ok, errors = validate_manual_override(
        proposed_quantities={"grpB-outsider": 10},
        members=group_a_members,
        required_skill="stitching",
        quantity_required=20,
    )
    assert ok is False
    assert any("Unknown member grpB-outsider" in e for e in errors)

    no_match = recommend_allocation(
        TaskAllocationRequest("t-x", "Silk weaving", "weaving", 10, "2026-12-20"),
        group_a_members,
    )
    assert no_match.status is AllocationStatus.NO_ELIGIBLE_MEMBERS
    assert no_match.allocated_quantity == 0


def test_negative_path_2_over_logging_and_over_capacity_blocked() -> None:
    """Inspected/accepted quantities exceeding logged work or member capacity fail safely."""
    with pytest.raises(ValueError, match="exceeds logged_quantity"):
        calculate_payouts(
            order_id="ord-overlog",
            entries=[
                MemberWorkInput(
                    member_id="m1",
                    member_name="Mangalatai",
                    task_name="Stitching",
                    logged_quantity=10,
                    accepted_quantity=12,  # Over-logged / over-accepted
                    piece_rate="70.00",
                )
            ],
        )

    with pytest.raises(ValueError, match="inspected_quantity cannot exceed logged_quantity"):
        check_order_readiness(
            order_id="ord-overlog",
            ordered_quantity=100,
            logged_quantity=20,
            accepted_quantity=25,
        )


def test_negative_path_3_rework_never_counts_as_accepted() -> None:
    """Rework units are excluded from payable earnings and block dispatch readiness."""
    summary = calculate_payouts(
        order_id="ord-rework",
        entries=[
            MemberWorkInput(
                member_id="m1",
                member_name="Sunita",
                task_name="Cotton tote stitching",
                logged_quantity=30,
                accepted_quantity=20,
                rework_quantity=10,
                piece_rate="70.00",
            )
        ],
        quality_passed=False,
        buyer_paid=True,
        quorum_approved=True,
    )
    assert summary.total_accepted_units == 20
    assert summary.total_rework_units == 10
    assert summary.items[0].net_payout == "1400.00"  # 20 * 70, NOT 30 * 70

    readiness = check_order_readiness(
        order_id="ord-rework",
        ordered_quantity=30,
        logged_quantity=30,
        accepted_quantity=20,
        rework_quantity=10,
    )
    assert readiness.dispatch_ready is False


def test_negative_path_4_payout_before_approval_fails_safely() -> None:
    """Payout release raises PayoutGateError unless quality, buyer payment, and quorum all pass."""
    entries = [
        MemberWorkInput(
            member_id="m1",
            member_name="Mangalatai",
            task_name="Stitching",
            logged_quantity=25,
            accepted_quantity=25,
            piece_rate="70.00",
        )
    ]

    for flags in (
        dict(quality_passed=False, buyer_paid=True, quorum_approved=True),
        dict(quality_passed=True, buyer_paid=False, quorum_approved=True),
        dict(quality_passed=True, buyer_paid=True, quorum_approved=False),
    ):
        summary = calculate_payouts(order_id="ord-gate", entries=entries, **flags)
        assert summary.release_allowed is False
        with pytest.raises(PayoutGateError):
            release_payout(summary)


def test_negative_path_5_silence_is_never_consent() -> None:
    """Silent members and expired windows never auto-approve group payouts."""
    now = datetime(2026, 12, 2, 12, 0, tzinfo=timezone.utc)
    # 12 members total, only 6 replied YES 1 (50%, not >50% majority); 6 silent.
    result_50pct = evaluate_quorum(
        total_eligible_members=12,
        expires_at=now + timedelta(hours=2),
        now=now,
        replies={f"m{i}": "YES 1" for i in range(1, 7)},
    )
    assert result_50pct.status is QuorumStatus.PENDING
    assert result_50pct.is_approved is False
    assert result_50pct.non_reply_count == 6

    # Window expired even with 10 YES replies -> EXPIRED, never approved.
    expired = evaluate_quorum(
        total_eligible_members=12,
        expires_at=now - timedelta(seconds=1),
        now=now,
        replies={f"m{i}": "YES 1" for i in range(1, 11)},
    )
    assert expired.status is QuorumStatus.EXPIRED
    assert expired.is_approved is False
