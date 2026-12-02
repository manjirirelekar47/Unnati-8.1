"""SMS reply parser for UNNATI approval-by-reply workflows."""

from __future__ import annotations

import re
from dataclasses import dataclass
from enum import Enum

_WHITESPACE_RE = re.compile(r"\s+")


class ApprovalDecision(str, Enum):
    """Structured decision parsed from a member's SMS reply."""

    APPROVED = "approved"
    REJECTED = "rejected"
    INVALID = "invalid"


@dataclass(frozen=True)
class ParsedApprovalReply:
    """Structured result from parsing an incoming approval reply."""

    decision: ApprovalDecision
    raw_text: str
    normalized_text: str
    request_id: str | None = None
    reason: str = ""

    @property
    def is_approved(self) -> bool:
        return self.decision is ApprovalDecision.APPROVED

    @property
    def is_rejected(self) -> bool:
        return self.decision is ApprovalDecision.REJECTED

    @property
    def is_valid(self) -> bool:
        return self.decision is not ApprovalDecision.INVALID


def _normalize_text(text: str) -> str:
    return _WHITESPACE_RE.sub(" ", text.strip()).lower()


def parse_approval_reply(
    reply_text: str | None,
    *,
    expected_request_id: str | None = None,
) -> ParsedApprovalReply:
    """Parse an SMS reply into approved, rejected, or invalid.

    Supported affirmative replies (case-insensitive, extra whitespace ignored):
    'YES', '1', 'YES 1' (or 'YES <expected_request_id>').
    Supported negative replies:
    'NO', '2', 'NO 2' (or 'NO <expected_request_id>').

    Unrecognized text or empty replies always return ApprovalDecision.INVALID
    and never count as approval.
    """
    if not isinstance(reply_text, str):
        return ParsedApprovalReply(
            decision=ApprovalDecision.INVALID,
            raw_text="" if reply_text is None else str(reply_text),
            normalized_text="",
            reason="Reply must be a non-empty string.",
        )

    normalized = _normalize_text(reply_text)
    if not normalized:
        return ParsedApprovalReply(
            decision=ApprovalDecision.INVALID,
            raw_text=reply_text,
            normalized_text="",
            reason="Empty reply cannot be treated as approval.",
        )

    expected_norm = (
        _normalize_text(expected_request_id)
        if isinstance(expected_request_id, str) and expected_request_id.strip()
        else None
    )

    tokens = normalized.split(" ")
    if len(tokens) == 1:
        token = tokens[0]
        if token in {"yes", "1"}:
            return ParsedApprovalReply(
                decision=ApprovalDecision.APPROVED,
                raw_text=reply_text,
                normalized_text=normalized,
                request_id=expected_request_id if expected_norm else None,
                reason="Explicit approval token received.",
            )
        if token in {"no", "2"}:
            return ParsedApprovalReply(
                decision=ApprovalDecision.REJECTED,
                raw_text=reply_text,
                normalized_text=normalized,
                request_id=expected_request_id if expected_norm else None,
                reason="Explicit rejection token received.",
            )

    elif len(tokens) == 2:
        keyword, code = tokens
        if keyword == "yes" and (code == "1" or (expected_norm is not None and code == expected_norm)):
            return ParsedApprovalReply(
                decision=ApprovalDecision.APPROVED,
                raw_text=reply_text,
                normalized_text=normalized,
                request_id=expected_request_id if expected_norm and code == expected_norm else None,
                reason="Explicit approval reply with option/request code received.",
            )
        if keyword == "no" and (code == "2" or (expected_norm is not None and code == expected_norm)):
            return ParsedApprovalReply(
                decision=ApprovalDecision.REJECTED,
                raw_text=reply_text,
                normalized_text=normalized,
                request_id=expected_request_id if expected_norm and code == expected_norm else None,
                reason="Explicit rejection reply with option/request code received.",
            )

    return ParsedApprovalReply(
        decision=ApprovalDecision.INVALID,
        raw_text=reply_text,
        normalized_text=normalized,
        reason="Unrecognized reply text; silence or unclear text is never consent.",
    )
