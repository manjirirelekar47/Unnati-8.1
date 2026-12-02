"""Quorum evaluator for group approvals with strict silence-is-never-consent rules."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
from decimal import Decimal
from enum import Enum
from typing import Mapping, Sequence

from .parser import ApprovalDecision, ParsedApprovalReply, parse_approval_reply


class QuorumStatus(str, Enum):
    """Overall evaluation status for a group approval request."""

    APPROVED = "approved"
    REJECTED = "rejected"
    PENDING = "pending"
    EXPIRED = "expired"


@dataclass(frozen=True)
class MemberReply:
    """Recorded reply from an eligible SHG member."""

    member_id: str
    reply_text: str
    replied_at: datetime | None = None


@dataclass(frozen=True)
class QuorumResult:
    """Detailed outcome of evaluating group approval quorum."""

    status: QuorumStatus
    is_approved: bool
    quorum_reached: bool
    is_expired: bool
    total_eligible_members: int
    required_approvals: int
    quorum_percentage: float
    approved_count: int
    rejected_count: int
    invalid_count: int
    non_reply_count: int
    approved_members: tuple[str, ...]
    rejected_members: tuple[str, ...]
    invalid_members: tuple[str, ...]
    evaluated_at: datetime
    expires_at: datetime
    reason: str


def _to_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def calculate_required_approvals(
    total_eligible_members: int,
    quorum_percentage: float = 50.0,
    *,
    strict: bool | None = None,
) -> int:
    """Compute minimum affirmative votes needed for quorum.

    When strict is None, defaults to True for quorum_percentage == 50.0 (>50% majority)
    and False for all other thresholds (>= quorum_percentage).
    """
    if total_eligible_members <= 0:
        raise ValueError("total_eligible_members must be at least 1.")
    if not (0.0 < quorum_percentage <= 100.0):
        raise ValueError("quorum_percentage must be in the range (0, 100].")

    use_strict = (quorum_percentage == 50.0) if strict is None else strict
    if use_strict and quorum_percentage >= 100.0:
        raise ValueError("strict=True cannot be used when quorum_percentage >= 100.0.")

    exact = (Decimal(total_eligible_members) * Decimal(str(quorum_percentage))) / Decimal("100")
    whole = int(exact)
    has_fraction = exact > whole

    if use_strict:
        return whole + 1
    return whole + 1 if has_fraction else whole


def _normalize_replies(
    replies: Sequence[MemberReply] | Mapping[str, str],
) -> list[MemberReply]:
    if isinstance(replies, Mapping):
        return [
            MemberReply(member_id=str(member_id), reply_text=str(text))
            for member_id, text in replies.items()
        ]
    return list(replies)


def evaluate_quorum(
    *,
    total_eligible_members: int,
    expires_at: datetime,
    replies: Sequence[MemberReply] | Mapping[str, str],
    quorum_percentage: float = 50.0,
    strict: bool | None = None,
    now: datetime | None = None,
    expected_request_id: str | None = None,
) -> QuorumResult:
    """Evaluate group approval status while enforcing 'silence is never consent'.

    Non-replies, unrecognized/invalid replies, late replies (replied_at > expires_at),
    and expired requests never count toward approval or auto-approve.
    """
    required_approvals = calculate_required_approvals(
        total_eligible_members,
        quorum_percentage=quorum_percentage,
        strict=strict,
    )

    expires_utc = _to_utc(expires_at)
    evaluated_utc = _to_utc(now) if now is not None else datetime.now(timezone.utc)
    is_expired = evaluated_utc >= expires_utc

    # Deduplicate by member_id so later replies supersede earlier ones per member.
    latest_by_member: dict[str, tuple[MemberReply, ParsedApprovalReply]] = {}
    for entry in _normalize_replies(replies):
        member_id = entry.member_id.strip()
        if not member_id:
            raise ValueError("member_id must not be empty.")

        if entry.replied_at is not None and _to_utc(entry.replied_at) > expires_utc:
            parsed = ParsedApprovalReply(
                decision=ApprovalDecision.INVALID,
                raw_text=entry.reply_text,
                normalized_text="",
                reason="Reply received after approval window expired.",
            )
        else:
            parsed = parse_approval_reply(
                entry.reply_text,
                expected_request_id=expected_request_id,
            )

        latest_by_member[member_id] = (entry, parsed)

    if len(latest_by_member) > total_eligible_members:
        raise ValueError(
            f"Distinct replying members ({len(latest_by_member)}) exceed "
            f"total_eligible_members ({total_eligible_members})."
        )

    approved_members: list[str] = []
    rejected_members: list[str] = []
    invalid_members: list[str] = []

    for member_id, (_, parsed) in latest_by_member.items():
        if parsed.decision is ApprovalDecision.APPROVED:
            approved_members.append(member_id)
        elif parsed.decision is ApprovalDecision.REJECTED:
            rejected_members.append(member_id)
        else:
            invalid_members.append(member_id)

    approved_count = len(approved_members)
    rejected_count = len(rejected_members)
    invalid_count = len(invalid_members)
    non_reply_count = total_eligible_members - len(latest_by_member)

    if is_expired:
        status = QuorumStatus.EXPIRED
        is_approved = False
        quorum_reached = False
        reason = "Approval window has expired; expired requests never auto-approve."
    elif approved_count >= required_approvals:
        status = QuorumStatus.APPROVED
        is_approved = True
        quorum_reached = True
        reason = f"Quorum reached with {approved_count}/{total_eligible_members} explicit approvals."
    elif (total_eligible_members - rejected_count) < required_approvals:
        status = QuorumStatus.REJECTED
        is_approved = False
        quorum_reached = False
        reason = (
            f"Quorum can no longer be reached: {rejected_count} rejections leave fewer than "
            f"{required_approvals} possible approvals."
        )
    else:
        status = QuorumStatus.PENDING
        is_approved = False
        quorum_reached = False
        reason = (
            f"Quorum not reached ({approved_count}/{required_approvals} required); "
            "silent or invalid replies never count as consent."
        )

    return QuorumResult(
        status=status,
        is_approved=is_approved,
        quorum_reached=quorum_reached,
        is_expired=is_expired,
        total_eligible_members=total_eligible_members,
        required_approvals=required_approvals,
        quorum_percentage=quorum_percentage,
        approved_count=approved_count,
        rejected_count=rejected_count,
        invalid_count=invalid_count,
        non_reply_count=non_reply_count,
        approved_members=tuple(approved_members),
        rejected_members=tuple(rejected_members),
        invalid_members=tuple(invalid_members),
        evaluated_at=evaluated_utc,
        expires_at=expires_utc,
        reason=reason,
    )
