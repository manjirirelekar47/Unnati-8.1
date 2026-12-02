"""Unit tests for the Approval-by-Reply Parser and Quorum Checker."""

from __future__ import annotations

import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.approvals import (
    ApprovalDecision,
    MemberReply,
    QuorumStatus,
    calculate_required_approvals,
    evaluate_quorum,
    parse_approval_reply,
)


@pytest.mark.parametrize("raw", ["YES 1", "  yes   1  ", "Yes", "yes", "1", "  1  "])
def test_parse_valid_yes_replies(raw: str) -> None:
    parsed = parse_approval_reply(raw)
    assert parsed.decision is ApprovalDecision.APPROVED
    assert parsed.is_approved is True
    assert parsed.is_rejected is False
    assert parsed.is_valid is True


@pytest.mark.parametrize("raw", ["NO 2", "  no   2  ", "No", "no", "2", "  2  "])
def test_parse_valid_no_replies(raw: str) -> None:
    parsed = parse_approval_reply(raw)
    assert parsed.decision is ApprovalDecision.REJECTED
    assert parsed.is_rejected is True
    assert parsed.is_approved is False
    assert parsed.is_valid is True


@pytest.mark.parametrize(
    "raw",
    ["", "   \t\n ", None, "maybe", "ok", "3", "YES 2", "NO 1", "yes?", "yes no", "yes please"],
)
def test_parse_invalid_and_empty_replies_never_approve(raw: str | None) -> None:
    parsed = parse_approval_reply(raw)
    assert parsed.decision is ApprovalDecision.INVALID
    assert parsed.is_approved is False
    assert parsed.is_valid is False


def test_parse_with_expected_request_id() -> None:
    approved = parse_approval_reply("  yes  ord-42 ", expected_request_id="ORD-42")
    assert approved.decision is ApprovalDecision.APPROVED
    assert approved.request_id == "ORD-42"

    rejected = parse_approval_reply("no ord-42", expected_request_id="ORD-42")
    assert rejected.decision is ApprovalDecision.REJECTED
    assert rejected.request_id == "ORD-42"

    mismatched = parse_approval_reply("yes ord-99", expected_request_id="ORD-42")
    assert mismatched.decision is ApprovalDecision.INVALID


def test_quorum_reached_strict_majority_and_configurable_threshold() -> None:
    now = datetime(2026, 12, 2, 10, 0, tzinfo=timezone.utc)
    expires_at = now + timedelta(hours=4)

    result = evaluate_quorum(
        total_eligible_members=4,
        expires_at=expires_at,
        now=now,
        replies={
            "m1": "YES 1",
            "m2": "yes",
            "m3": "1",
        },
    )
    assert result.status is QuorumStatus.APPROVED
    assert result.is_approved is True
    assert result.quorum_reached is True
    assert result.required_approvals == 3
    assert result.approved_count == 3
    assert result.non_reply_count == 1

    custom_result = evaluate_quorum(
        total_eligible_members=5,
        quorum_percentage=60.0,
        expires_at=expires_at,
        now=now,
        replies={"m1": "1", "m2": "yes", "m3": "YES 1"},
    )
    assert custom_result.status is QuorumStatus.APPROVED
    assert custom_result.required_approvals == 3


def test_quorum_not_reached_and_silence_is_never_consent() -> None:
    now = datetime(2026, 12, 2, 10, 0, tzinfo=timezone.utc)
    expires_at = now + timedelta(hours=2)

    # 2/4 = 50%, which does NOT exceed >50% majority; remaining 2 silent members do not consent.
    result = evaluate_quorum(
        total_eligible_members=4,
        expires_at=expires_at,
        now=now,
        replies={
            "m1": "YES 1",
            "m2": "1",
            "m3": "maybe",
        },
    )
    assert result.status is QuorumStatus.PENDING
    assert result.is_approved is False
    assert result.quorum_reached is False
    assert result.required_approvals == 3
    assert result.approved_count == 2
    assert result.invalid_count == 1
    assert result.non_reply_count == 1


def test_quorum_rejected_when_no_replies_make_threshold_unreachable() -> None:
    now = datetime(2026, 12, 2, 10, 0, tzinfo=timezone.utc)
    expires_at = now + timedelta(hours=2)

    result = evaluate_quorum(
        total_eligible_members=4,
        expires_at=expires_at,
        now=now,
        replies={
            "m1": "YES 1",
            "m2": "NO 2",
            "m3": "2",
        },
    )
    assert result.status is QuorumStatus.REJECTED
    assert result.is_approved is False
    assert result.quorum_reached is False
    assert result.rejected_count == 2


def test_expired_window_never_auto_approves() -> None:
    now = datetime(2026, 12, 2, 12, 0, tzinfo=timezone.utc)
    expired_at = now - timedelta(minutes=1)

    # Even with non-replies or explicit approvals, expired requests must never auto-approve.
    silent_expired = evaluate_quorum(
        total_eligible_members=3,
        expires_at=expired_at,
        now=now,
        replies={"m1": "YES 1"},
    )
    assert silent_expired.status is QuorumStatus.EXPIRED
    assert silent_expired.is_approved is False
    assert silent_expired.quorum_reached is False
    assert silent_expired.is_expired is True

    majority_expired = evaluate_quorum(
        total_eligible_members=3,
        expires_at=expired_at,
        now=now,
        replies={"m1": "YES 1", "m2": "yes", "m3": "1"},
    )
    assert majority_expired.status is QuorumStatus.EXPIRED
    assert majority_expired.is_approved is False
    assert majority_expired.quorum_reached is False


def test_late_reply_and_member_deduplication() -> None:
    now = datetime(2026, 12, 2, 10, 0, tzinfo=timezone.utc)
    expires_at = now + timedelta(hours=1)

    replies = [
        MemberReply(member_id="m1", reply_text="NO 2", replied_at=now - timedelta(minutes=10)),
        MemberReply(member_id="m1", reply_text="YES 1", replied_at=now - timedelta(minutes=5)),
        MemberReply(member_id="m2", reply_text="1", replied_at=now - timedelta(minutes=2)),
        MemberReply(member_id="m3", reply_text="YES 1", replied_at=expires_at + timedelta(seconds=1)),
    ]
    result = evaluate_quorum(
        total_eligible_members=4,
        expires_at=expires_at,
        now=now,
        replies=replies,
    )
    # m1's latest reply is YES, m2 is YES, m3 arrived after expires_at so counts as invalid.
    assert result.approved_count == 2
    assert result.invalid_count == 1
    assert result.status is QuorumStatus.PENDING
    assert result.is_approved is False


def test_calculate_required_approvals_validation() -> None:
    assert calculate_required_approvals(5, 50.0) == 3
    assert calculate_required_approvals(4, 50.0) == 3
    assert calculate_required_approvals(4, 75.0) == 3
    assert calculate_required_approvals(4, 100.0) == 4

    with pytest.raises(ValueError):
        calculate_required_approvals(0, 50.0)
    with pytest.raises(ValueError):
        calculate_required_approvals(4, 0.0)
    with pytest.raises(ValueError):
        calculate_required_approvals(4, 105.0)
