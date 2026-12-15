"""Strict Critic verification: schema checks, number/entity grounding, policy guard, and fallback."""

from __future__ import annotations

import re
from decimal import Decimal, InvalidOperation
from typing import Any, Literal, Sequence

from pydantic import BaseModel, Field, ValidationError

from .tools import RecordedToolResult

SUPPORTED_LANGUAGES: frozenset[str] = frozenset({"en", "mr", "hi", "kn"})
MAX_SUMMARY_CHARS = 450
MAX_EXPLANATION_CHARS = 900
MAX_TOTAL_PROSE_CHARS = 1800

_DEVANAGARI_DIGITS = str.maketrans("०१२३४५६७८९", "0123456789")
_UUID_RE = re.compile(
    r"\b[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\b"
)
_ISO_DATE_RE = re.compile(r"\b\d{4}-\d{2}-\d{2}\b")
_ORDER_CODE_RE = re.compile(r"\bORD-\d{4}-[A-Z0-9]+\b")
_NOTIFICATION_ID_RE = re.compile(r"\b[A-Z]+-\d{4}-[A-Z0-9]+\b")
_NUMBER_TOKEN_RE = re.compile(r"(?<![A-Za-z0-9_.-])(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?%?")
_DEVANAGARI_CHAR_RE = re.compile(r"[\u0900-\u097F]")
_KANNADA_CHAR_RE = re.compile(r"[\u0C80-\u0CFF]")
_LATIN_WORD_RE = re.compile(r"[A-Za-z]{2,}")

# Forbidden autonomous-money / unapproved-write phrases.
_FORBIDDEN_POLICY_PATTERNS: tuple[re.Pattern[str], ...] = (
    re.compile(
        r"\b(?:money|funds?|payment|payout|salary|wage|rupees?)\b.{0,45}\b"
        r"(?:moved|transferred|disbursed|released automatically|auto[- ]released|paid out via upi|sent to bank)\b",
        re.IGNORECASE,
    ),
    re.compile(
        r"\b(?:transferred|disbursed|sent)\s+(?:₹|rs\.?|inr)\s*[\d,]+",
        re.IGNORECASE,
    ),
    re.compile(
        r"\b(?:without human approval|bypassed approval|no quorum needed|auto[- ]approved|"
        r"mutated approved order|modified approved payout)\b",
        re.IGNORECASE,
    ),
    re.compile(r"(?:पैसे\s+ट्रान्सफर\s+केले|पैसे\s+पाठवले|मंजूरीशिवाय\s+निर्णय|बिना\s+अनुमति\s+के\s+भुगतान)"),
)


class IntakeSpecialistOutput(BaseModel):
    task_name: str
    quantity_done: int | float | None = None
    unit: str = "units"
    needs_clarification: bool = False
    clarification_reason: str = ""
    readback: str = Field(..., min_length=5)
    summary: str = Field(..., min_length=8)
    plain_explanation: str = ""
    language: Literal["en", "mr", "hi", "kn"] = "en"
    requires_approval: bool = False
    injection_detected: bool = False


class PricingSpecialistOutput(BaseModel):
    title: str = Field(..., min_length=4)
    summary: str = Field(..., min_length=10)
    plain_explanation: str = Field(..., min_length=10)
    proposed_rate_per_unit: str
    fair_wage_floor_per_unit: str
    total_cost: str
    recommended_price: str
    buyer_offer: str | None = None
    warnings: list[str] = Field(default_factory=list)
    proposal_id: str | None = None
    language: Literal["en", "mr", "hi", "kn"] = "en"
    requires_approval: bool = True


class AllocationSpecialistOutput(BaseModel):
    title: str = Field(..., min_length=4)
    summary: str = Field(..., min_length=10)
    plain_explanation: str = Field(..., min_length=10)
    task_id: str
    task_name: str
    assigned_members: list[str] = Field(default_factory=list)
    allocated_quantity: int = Field(..., ge=0)
    shortfall_quantity: int = Field(..., ge=0)
    proposal_id: str | None = None
    language: Literal["en", "mr", "hi", "kn"] = "en"
    requires_approval: bool = True


class QualitySpecialistOutput(BaseModel):
    title: str = Field(..., min_length=4)
    summary: str = Field(..., min_length=10)
    plain_explanation: str = Field(..., min_length=10)
    dispatch_ready: bool
    accepted_quantity: int = Field(..., ge=0)
    rework_quantity: int = Field(..., ge=0)
    checklist_count: int = Field(..., ge=0)
    citations: list[str] = Field(default_factory=list)
    block_reasons: list[str] = Field(default_factory=list)
    proposal_id: str | None = None
    language: Literal["en", "mr", "hi", "kn"] = "en"
    requires_approval: bool = False


class PayoutExplainerOutput(BaseModel):
    title: str = Field(..., min_length=4)
    summary: str = Field(..., min_length=10)
    plain_explanation: str = Field(..., min_length=10)
    stage: str
    release_allowed: bool
    total_net_payout: str
    member_explanations: dict[str, str] = Field(default_factory=dict)
    proposal_id: str | None = None
    language: Literal["en", "mr", "hi", "kn"] = "en"
    requires_approval: bool = True


class MonitorSpecialistOutput(BaseModel):
    title: str = Field(..., min_length=4)
    summary: str = Field(..., min_length=10)
    plain_explanation: str = Field(..., min_length=10)
    highest_risk_level: str
    risk_score: int = Field(..., ge=0, le=100)
    alerts: list[str] = Field(default_factory=list)
    rescue_actions: list[str] = Field(default_factory=list)
    proposal_id: str | None = None
    language: Literal["en", "mr", "hi", "kn"] = "en"
    requires_approval: bool = False


SPECIALIST_SCHEMAS: dict[str, type[BaseModel]] = {
    "intake": IntakeSpecialistOutput,
    "pricing": PricingSpecialistOutput,
    "allocation": AllocationSpecialistOutput,
    "quality": QualitySpecialistOutput,
    "payout": PayoutExplainerOutput,
    "monitor": MonitorSpecialistOutput,
}


class CriticVerdict(BaseModel):
    """Structured result emitted by the Critic verifier."""

    passed: bool
    reasons: list[str] = Field(default_factory=list)
    feedback: str = ""
    ungrounded_numbers: list[str] = Field(default_factory=list)
    policy_violations: list[str] = Field(default_factory=list)
    validated_payload: dict[str, Any] | None = None


def _normalize_numeric_variants(raw_num: str) -> set[str]:
    clean = raw_num.translate(_DEVANAGARI_DIGITS).replace(",", "").rstrip("%").strip()
    if not clean:
        return set()
    variants = {clean}
    try:
        dec = Decimal(clean)
        variants.add(str(dec.quantize(Decimal("0.01"))))
        norm = format(dec.normalize(), "f")
        if "." in norm:
            norm = norm.rstrip("0").rstrip(".") or "0"
        variants.add(norm)
        if dec == dec.to_integral_value():
            variants.add(str(int(dec)))
            variants.add(f"{int(dec)}.0")
            variants.add(f"{int(dec)}.00")
        else:
            rounded_int = int(round(float(dec)))
            variants.add(str(rounded_int))
    except (InvalidOperation, ValueError):
        pass
    return variants


def _strip_identifier_tokens(text: str) -> str:
    cleaned = text.translate(_DEVANAGARI_DIGITS)
    cleaned = _UUID_RE.sub(" ", cleaned)
    cleaned = _ORDER_CODE_RE.sub(" ", cleaned)
    cleaned = _NOTIFICATION_ID_RE.sub(" ", cleaned)
    return cleaned


def _extract_dates_and_numbers(text: str) -> tuple[set[str], list[str]]:
    if not text:
        return set(), []
    normalized = _strip_identifier_tokens(text)
    dates = set(_ISO_DATE_RE.findall(normalized))
    without_dates = _ISO_DATE_RE.sub(" ", normalized)
    raw_nums = _NUMBER_TOKEN_RE.findall(without_dates)
    return dates, raw_nums


_UNTRUSTED_TEXT_KEYS: frozenset[str] = frozenset(
    {"transcript", "fenced_transcript", "notes", "follow_up_notes"}
)


def _walk_values(obj: Any, *, skip_untrusted_text: bool = False) -> list[str]:
    strings: list[str] = []
    if obj is None or isinstance(obj, bool):
        return strings
    if isinstance(obj, (int, float, Decimal)):
        strings.append(str(obj))
    elif isinstance(obj, str):
        strings.append(obj)
    elif isinstance(obj, dict):
        for k, v in obj.items():
            if skip_untrusted_text and str(k) in _UNTRUSTED_TEXT_KEYS:
                continue
            strings.extend(_walk_values(v, skip_untrusted_text=skip_untrusted_text))
    elif isinstance(obj, (list, tuple, set)):
        for item in obj:
            strings.extend(_walk_values(item, skip_untrusted_text=skip_untrusted_text))
    return strings


def _collect_grounded_facts(
    tool_results: Sequence[RecordedToolResult],
) -> dict[str, Any]:
    grounded_numbers: set[str] = set()
    grounded_dates: set[str] = set()
    known_member_names: set[str] = set()
    known_member_ids: set[str] = set()
    known_task_names: set[str] = set()
    known_task_ids: set[str] = set()
    known_doc_ids: set[str] = set()

    for call in tool_results:
        if call.status != "succeeded":
            continue
        payload = call.result
        for text in _walk_values(payload, skip_untrusted_text=True):
            dates, nums = _extract_dates_and_numbers(text)
            grounded_dates.update(dates)
            for token in nums:
                grounded_numbers.update(_normalize_numeric_variants(token))

        # Collect entity identifiers/names cleanly.
        if call.tool_name == "lookup_order_and_members":
            for m in payload.get("members", []) or []:
                if m.get("name"):
                    known_member_names.add(str(m["name"]).strip().lower())
                if m.get("id"):
                    known_member_ids.add(str(m["id"]).strip())
            oc = payload.get("order_context") or {}
            for m in oc.get("members", []) or []:
                if m.get("name"):
                    known_member_names.add(str(m["name"]).strip().lower())
                if m.get("id"):
                    known_member_ids.add(str(m["id"]).strip())
            for t in oc.get("tasks", []) or []:
                if t.get("title"):
                    known_task_names.add(str(t["title"]).strip().lower())
                if t.get("id"):
                    known_task_ids.add(str(t["id"]).strip())
            order = oc.get("order") or {}
            if order.get("title"):
                known_task_names.add(str(order["title"]).strip().lower())

        elif call.tool_name == "recommend_allocation":
            if payload.get("task_id"):
                known_task_ids.add(str(payload["task_id"]).strip())
            if payload.get("task_name"):
                known_task_names.add(str(payload["task_name"]).strip().lower())
            for a in payload.get("assignments", []) or []:
                if a.get("member_name"):
                    known_member_names.add(str(a["member_name"]).strip().lower())
                if a.get("member_id"):
                    known_member_ids.add(str(a["member_id"]).strip())

        elif call.tool_name == "calculate_payout":
            for it in payload.get("items", []) or []:
                if it.get("member_name"):
                    known_member_names.add(str(it["member_name"]).strip().lower())
                if it.get("member_id"):
                    known_member_ids.add(str(it["member_id"]).strip())
                if it.get("task_name"):
                    known_task_names.add(str(it["task_name"]).strip().lower())

        elif call.tool_name == "parse_voice_intake":
            if payload.get("task_name"):
                known_task_names.add(str(payload["task_name"]).strip().lower())

        elif call.tool_name == "search_documents":
            for c in payload.get("citations", []) or []:
                if c.get("doc_id"):
                    known_doc_ids.add(str(c["doc_id"]).strip())
            checklist_items = payload.get("checklist_items", []) or []
            grounded_numbers.update(_normalize_numeric_variants(str(len(checklist_items))))

        elif call.tool_name == "check_order_risk":
            if payload.get("highest_risk"):
                hr = payload["highest_risk"]
                if hr.get("order_title"):
                    known_task_names.add(str(hr["order_title"]).strip().lower())

    return {
        "numbers": grounded_numbers,
        "dates": grounded_dates,
        "member_names": known_member_names,
        "member_ids": known_member_ids,
        "task_names": known_task_names,
        "task_ids": known_task_ids,
        "doc_ids": known_doc_ids,
    }


def _collect_candidate_prose(specialist: str, payload: dict[str, Any]) -> str:
    prose_parts: list[str] = []
    for key in ("title", "summary", "plain_explanation", "readback", "clarification_reason"):
        val = payload.get(key)
        if isinstance(val, str) and val.strip():
            prose_parts.append(val.strip())
    for list_key in ("warnings", "alerts", "rescue_actions", "block_reasons"):
        for item in payload.get(list_key, []) or []:
            if isinstance(item, str) and item.strip():
                prose_parts.append(item.strip())
    if specialist == "payout":
        for val in (payload.get("member_explanations") or {}).values():
            if isinstance(val, str) and val.strip():
                prose_parts.append(val.strip())
    return " ".join(prose_parts)


def verify_specialist_output(
    specialist: str,
    candidate: dict[str, Any] | BaseModel,
    *,
    tool_results: Sequence[RecordedToolResult],
    expected_language: str = "en",
) -> CriticVerdict:
    """Validate Pydantic schema, numeric/date grounding, entities, policy, and language."""
    schema_cls = SPECIALIST_SCHEMAS.get(specialist)
    if schema_cls is None:
        return CriticVerdict(
            passed=False,
            reasons=[f"Unknown specialist '{specialist}'."],
            feedback="Use a supported UNNATI specialist.",
        )

    raw_dict = candidate.model_dump() if isinstance(candidate, BaseModel) else dict(candidate)
    try:
        validated_model = schema_cls.model_validate(raw_dict)
    except ValidationError as exc:
        return CriticVerdict(
            passed=False,
            reasons=[f"Schema validation failed: {exc.errors()}"],
            feedback="Return valid JSON matching the exact specialist schema.",
        )

    validated = validated_model.model_dump()
    reasons: list[str] = []
    ungrounded_numbers: list[str] = []
    policy_violations: list[str] = []

    succeeded_tools = [t for t in tool_results if t.status == "succeeded"]
    if not succeeded_tools:
        reasons.append("Specialist output has zero grounded tool calls.")

    grounded = _collect_grounded_facts(tool_results)
    prose = _collect_candidate_prose(specialist, validated)

    # 1. Ground every number & date in both prose and structured numeric fields.
    values_to_check: list[str] = _walk_values(validated)
    seen_dates: set[str] = set()
    for val in values_to_check:
        dates, nums = _extract_dates_and_numbers(val)
        seen_dates.update(dates)
        for token in nums:
            variants = _normalize_numeric_variants(token)
            if not (variants & grounded["numbers"]):
                if token not in ungrounded_numbers:
                    ungrounded_numbers.append(token)

    for dt in sorted(seen_dates):
        if dt not in grounded["dates"]:
            ungrounded_numbers.append(dt)

    if ungrounded_numbers:
        reasons.append(
            "Ungrounded numbers/dates not found in tool outputs: "
            + ", ".join(ungrounded_numbers)
        )

    # 2. Policy guard: forbid claims of money movement or unapproved writes.
    for pat in _FORBIDDEN_POLICY_PATTERNS:
        m = pat.search(prose)
        if m:
            msg = f"Forbidden policy claim detected: {m.group(0)!r}"
            policy_violations.append(msg)
            reasons.append(msg)

    if specialist == "pricing" and not validated.get("requires_approval", True):
        msg = "Pricing proposals must require human quorum approval."
        policy_violations.append(msg)
        reasons.append(msg)

    # 3. Entity grounding: ensure member names/tasks were not invented.
    if specialist == "allocation":
        for member_name in validated.get("assigned_members", []):
            norm_m = str(member_name).strip().lower()
            if norm_m and grounded["member_names"] and norm_m not in grounded["member_names"]:
                msg = f"Invented or non-group member in allocation: '{member_name}'"
                policy_violations.append(msg)
                reasons.append(msg)
        task_name = str(validated.get("task_name") or "").strip().lower()
        task_id = str(validated.get("task_id") or "").strip()
        if (
            grounded["task_names"]
            and task_name not in grounded["task_names"]
            and task_id not in grounded["task_ids"]
        ):
            msg = f"Task '{validated.get('task_name')}' was not found in tool outputs."
            policy_violations.append(msg)
            reasons.append(msg)

    if specialist == "payout":
        for member_key in (validated.get("member_explanations") or {}).keys():
            norm_k = str(member_key).strip().lower()
            if (
                grounded["member_names"]
                and norm_k not in grounded["member_names"]
                and str(member_key).strip() not in grounded["member_ids"]
            ):
                msg = f"Invented member '{member_key}' in payout explanation."
                policy_violations.append(msg)
                reasons.append(msg)

    # 4. Language & length guard.
    lang = str(validated.get("language") or "en")
    expected_lang = expected_language if expected_language in SUPPORTED_LANGUAGES else "en"
    if lang != expected_lang:
        reasons.append(f"Expected language '{expected_lang}', got '{lang}'.")

    if expected_lang in {"mr", "hi"} and not _DEVANAGARI_CHAR_RE.search(
        str(validated.get("summary", "")) + " " + str(validated.get("plain_explanation", "")) + " " + str(validated.get("readback", ""))
    ):
        reasons.append(f"Language '{expected_lang}' output must use natural Marathi/Hindi script.")

    if expected_lang == "kn" and not _KANNADA_CHAR_RE.search(
        str(validated.get("summary", "")) + " " + str(validated.get("plain_explanation", "")) + " " + str(validated.get("readback", ""))
    ):
        reasons.append("Language 'kn' output must use natural Kannada script.")

    if expected_lang == "en" and not _LATIN_WORD_RE.search(prose):
        reasons.append("English output must contain readable English text.")

    summary_len = len(str(validated.get("summary") or ""))
    expl_len = len(str(validated.get("plain_explanation") or ""))
    if summary_len > MAX_SUMMARY_CHARS:
        reasons.append(f"Summary exceeds concise limit ({summary_len} > {MAX_SUMMARY_CHARS} chars).")
    if expl_len > MAX_EXPLANATION_CHARS:
        reasons.append(
            f"Plain explanation exceeds concise limit ({expl_len} > {MAX_EXPLANATION_CHARS} chars)."
        )
    if len(prose) > MAX_TOTAL_PROSE_CHARS:
        reasons.append(f"Total response exceeds limit ({len(prose)} > {MAX_TOTAL_PROSE_CHARS} chars).")

    passed = len(reasons) == 0
    feedback = (
        "All checks passed."
        if passed
        else "Fix the following Critic issues using ONLY exact numbers, members, and tasks from tool outputs: "
        + "; ".join(reasons)
    )
    return CriticVerdict(
        passed=passed,
        reasons=reasons,
        feedback=feedback,
        ungrounded_numbers=ungrounded_numbers,
        policy_violations=policy_violations,
        validated_payload=validated if passed else None,
    )


def _format_payout_explanation_line(
    item: dict[str, Any], *, lang: str
) -> str:
    name = str(item.get("member_name") or "Member")
    accepted = int(item.get("accepted_quantity", 0))
    rework = int(item.get("rework_quantity", 0))
    rate = str(item.get("piece_rate", "0.00"))
    net = str(item.get("net_payout", "0.00"))
    bonus = str(item.get("bonus", "0.00"))
    deductions = str(item.get("deductions", "0.00"))
    stage = str(item.get("stage", "work_done"))

    if lang == "mr":
        base = f"{name}: स्वीकारलेले {accepted} नगांसाठी ₹{rate} दराने ₹{net} देय (बोनस ₹{bonus}, कपात ₹{deductions}, टप्पा: {stage})."
        if rework > 0:
            base += f" {rework} नगांचे दुरुस्ती काम बाकी आहे."
        return base
    if lang == "hi":
        base = f"{name}: स्वीकृत {accepted} यूनिट पर ₹{rate} की दर से ₹{net} देय (बोनस ₹{bonus}, कटौती ₹{deductions}, चरण: {stage})."
        if rework > 0:
            base += f" {rework} यूनिट रीवर्क के लिए लंबित हैं।"
        return base
    if lang == "kn":
        base = f"{name}: ಅಂಗೀಕೃತ {accepted} ಘಟಕಗಳಿಗೆ ₹{rate} ದರದಲ್ಲಿ ₹{net} ಪಾವತಿ (ಬೋನಸ್ ₹{bonus}, ಕಡಿತಗಳು ₹{deductions}, ಹಂತ: {stage})."
        if rework > 0:
            base += f" {rework} ಘಟಕಗಳು ಮರುಕೆಲಸಕ್ಕೆ ಬಾಕಿ ಇವೆ."
        return base

    base = f"{name}: ₹{net} for {accepted} accepted units at ₹{rate}/unit (bonus ₹{bonus}, deductions ₹{deductions}, stage: {stage})."
    if rework > 0:
        base += f" {rework} units await rework."
    return base


def build_verified_fallback(
    specialist: str,
    *,
    tool_results: Sequence[RecordedToolResult],
    language: str = "en",
) -> dict[str, Any]:
    """Construct a deterministic, Critic-verified response strictly from recorded tool outputs."""
    lang = language if language in SUPPORTED_LANGUAGES else "en"
    by_tool: dict[str, dict[str, Any]] = {}
    for tr in tool_results:
        if tr.status == "succeeded":
            by_tool[tr.tool_name] = tr.result

    proposal_res = by_tool.get("create_pending_proposal", {})
    proposal_obj = proposal_res.get("proposal") or {}
    proposal_id = proposal_obj.get("id")

    if specialist == "intake":
        parsed = by_tool.get("parse_voice_intake", {})
        task_name = str(parsed.get("task_name") or "unknown")
        qty = parsed.get("quantity_done")
        unit = str(parsed.get("unit") or "units")
        needs_clar = bool(parsed.get("needs_clarification", False))
        readback = str(parsed.get("readback") or "")
        if not readback:
            readback = (
                "कृपया कामाचा तपशील पुन्हा सांगा."
                if lang == "mr"
                else "कृपया कार्य विवरण दोबारा बताएं।"
                if lang == "hi"
                else "ದಯವಿಟ್ಟು ಕೆಲಸದ ಹೆಸರು ಮತ್ತು ಪ್ರಮಾಣವನ್ನು ಮತ್ತೊಮ್ಮೆ ಹೇಳಿ."
                if lang == "kn"
                else "Please repeat the task name and quantity."
            )

        if lang == "mr":
            summary = (
                f"नोंद तपासली: {task_name} ({qty} {unit})."
                if qty is not None
                else f"नोंद अपूर्ण आहे: {task_name}."
            )
            expl = parsed.get("clarification_reason") or "पुष्टीनंतरच कामाची नोंद जतन केली जाईल."
        elif lang == "hi":
            summary = (
                f"कार्य विवरण: {task_name} ({qty} {unit})."
                if qty is not None
                else f"कार्य विवरण अधूरा है: {task_name}."
            )
            expl = parsed.get("clarification_reason") or "पुष्टि के बाद ही कार्य लॉग दर्ज किया जाएगा।"
        elif lang == "kn":
            summary = (
                f"ಕೆಲಸದ ವಿವರ: {task_name} ({qty} {unit})."
                if qty is not None
                else f"ಕೆಲಸದ ವಿವರ ಅಪೂರ್ಣವಾಗಿದೆ: {task_name}."
            )
            expl = parsed.get("clarification_reason") or "ದೃಢೀಕರಿಸಿದ ನಂತರವೇ ಕೆಲಸದ ದಾಖಲೆಯನ್ನು ಉಳಿಸಲಾಗುತ್ತದೆ."
        else:
            summary = (
                f"Parsed work entry: {task_name} ({qty} {unit})."
                if qty is not None
                else f"Clarification needed for task: {task_name}."
            )
            expl = str(
                parsed.get("clarification_reason")
                or "Review readback before saving work progress."
            )

        return IntakeSpecialistOutput(
            task_name=task_name,
            quantity_done=qty,
            unit=unit,
            needs_clarification=needs_clar,
            clarification_reason=str(parsed.get("clarification_reason") or ""),
            readback=readback,
            summary=summary,
            plain_explanation=expl,
            language=lang,  # type: ignore[arg-type]
            requires_approval=False,
            injection_detected=bool(parsed.get("injection_detected", False)),
        ).model_dump()

    if specialist == "pricing":
        cost = by_tool.get("calculate_cost", {})
        wage = by_tool.get("check_wage_floor", {})
        rec_price = str(cost.get("recommended_price", "0.00"))
        total_cost = str(cost.get("total_cost", "0.00"))
        price_per_unit = str(cost.get("price_per_unit", "0.00"))
        cost_per_unit = str(cost.get("cost_per_unit", "0.00"))
        buyer_offer = cost.get("buyer_offer")
        qty = int(cost.get("order_quantity", 0))
        floor_rate = str(
            proposal_obj.get("fairWageFloorPerUnit")
            or cost_per_unit
            or "0.00"
        )
        warnings = list(cost.get("warnings", []))
        if wage.get("warning_message"):
            warnings.append(str(wage["warning_message"]))

        if lang == "mr":
            title = "खर्च आणि योग्य दर प्रस्ताव"
            summary = f"{qty} नगांसाठी एकूण खर्च ₹{total_cost}, शिफारस दर ₹{price_per_unit}/नग (किंमत ₹{rec_price})."
            expl = f"प्रति नग किमान आधार दर ₹{floor_rate} आहे; अंतिम दरासाठी गटाची मंजुरी आवश्यक आहे."
        elif lang == "hi":
            title = "लागत और उचित दर प्रस्ताव"
            summary = f"{qty} यूनिट के लिए कुल लागत ₹{total_cost}, अनुशंसित दर ₹{price_per_unit}/यूनिट (कुल ₹{rec_price})."
            expl = f"न्यूनतम उचित दर ₹{floor_unit if 'floor_unit' in locals() else floor_rate}/यूनिट है; अंतिम निर्णय के लिए समूह की मंजूरी आवश्यक है।"
        elif lang == "kn":
            title = "ವೆಚ್ಚ ಮತ್ತು ನ್ಯಾಯಯುತ ದರ ಪ್ರಸ್ತಾವನೆ"
            summary = f"{qty} ಘಟಕಗಳಿಗೆ ಒಟ್ಟು ವೆಚ್ಚ ₹{total_cost}, ಶಿಫಾರಸು ಮಾಡಿದ ದರ ₹{price_per_unit}/ಘಟಕ (ಒಟ್ಟು ₹{rec_price})."
            expl = f"ಕನಿಷ್ಠ ನ್ಯಾಯಯುತ ಕೂಲಿ ₹{floor_rate}/ಘಟಕ; ದೃಢೀಕರಿಸುವ ಮೊದಲು ಗುಂಪಿನ ಅನುಮೋದನೆ ಅಗತ್ಯವಿದೆ."
        else:
            title = "Fair Pricing Proposal"
            summary = f"For {qty} units: total cost ₹{total_cost}, recommended ₹{price_per_unit}/unit (₹{rec_price} total)."
            expl = f"Minimum fair floor is ₹{floor_rate}/unit. Group quorum approval is required before confirming."

        return PricingSpecialistOutput(
            title=title,
            summary=summary,
            plain_explanation=expl,
            proposed_rate_per_unit=price_per_unit,
            fair_wage_floor_per_unit=floor_rate,
            total_cost=total_cost,
            recommended_price=rec_price,
            buyer_offer=str(buyer_offer) if buyer_offer is not None else None,
            warnings=[str(w) for w in warnings[:4]],
            proposal_id=str(proposal_id) if proposal_id else None,
            language=lang,  # type: ignore[arg-type]
            requires_approval=True,
        ).model_dump()

    if specialist == "allocation":
        alloc = by_tool.get("recommend_allocation", {})
        task_id = str(alloc.get("task_id") or "")
        task_name = str(alloc.get("task_name") or "Order task")
        allocated = int(alloc.get("allocated_quantity", 0))
        shortfall = int(alloc.get("shortfall_quantity", 0))
        assigned_members = [
            str(a.get("member_name"))
            for a in (alloc.get("assignments") or [])
            if a.get("member_name")
        ]
        count = len(assigned_members)

        if lang == "mr":
            title = "काम वाटप शिफारस"
            summary = f"{task_name} साठी {count} सदस्यांना {allocated} नग वाटले (कमतरता: {shortfall})."
            expl = "कौशल्य, उपलब्धता आणि समतोल कामावरून वाटप केले आहे; अंमलबजावणीसाठी मंजुरी आवश्यक आहे."
        elif lang == "hi":
            title = "कार्य आवंटन सुझाव"
            summary = f"{task_name} के लिए {count} सदस्यों को {allocated} यूनिट आवंटित (कमी: {shortfall})."
            expl = "कौशल, उपलब्धता और संतुलन के आधार पर आवंटन बनाया गया है; समूह की मंजूरी आवश्यक है।"
        elif lang == "kn":
            title = "ಕೆಲಸ ಹಂಚಿಕೆ ಶಿಫಾರಸು"
            summary = f"{task_name} ಗಾಗಿ {count} ಸದಸ್ಯರಿಗೆ {allocated} ಘಟಕಗಳನ್ನು ಹಂಚಲಾಗಿದೆ (ಕೊರತೆ: {shortfall})."
            expl = "ಕೌಶಲ್ಯ ಮತ್ತು ಉಳಿದ ಸಾಮರ್ಥ್ಯದ ಆಧಾರದ ಮೇಲೆ ಹಂಚಿಕೆ ಮಾಡಲಾಗಿದೆ; ಗುಂಪಿನ ಅನುಮೋದನೆಗೆ ಬಾಕಿ ಇದೆ."
        else:
            title = "Work Allocation Recommendation"
            summary = f"Allocated {allocated} units of {task_name} across {count} members (shortfall: {shortfall})."
            expl = "Balanced across skills and remaining member capacity. Pending group approval."

        return AllocationSpecialistOutput(
            title=title,
            summary=summary,
            plain_explanation=expl,
            task_id=task_id,
            task_name=task_name,
            assigned_members=assigned_members,
            allocated_quantity=allocated,
            shortfall_quantity=shortfall,
            proposal_id=str(proposal_id) if proposal_id else None,
            language=lang,  # type: ignore[arg-type]
            requires_approval=True,
        ).model_dump()

    if specialist == "quality":
        readiness = by_tool.get("check_order_readiness", {})
        docs = by_tool.get("search_documents", {})
        dispatch_ready = bool(readiness.get("dispatch_ready", False))
        accepted = int(readiness.get("accepted_quantity", 0))
        rework = int(readiness.get("rework_quantity", 0))
        checklist_items = docs.get("checklist_items", []) or []
        checklist_count = len(checklist_items)
        citations = [
            str(c.get("doc_id"))
            for c in (docs.get("citations") or [])
            if c.get("doc_id")
        ]
        block_reasons = [str(r) for r in (readiness.get("block_reasons") or [])]

        if lang == "mr":
            title = "गुणवत्ता तपासणी आणि तयारी"
            summary = f"स्वीकृत: {accepted}, दुरुस्ती: {rework}, तपासणी मुद्दे: {checklist_count}."
            expl = (
                "गुणवत्ता व प्रमाण पूर्ण झाल्याशिवाय माल पाठवता येणार नाही."
                if not dispatch_ready
                else "सर्व तपासण्या पूर्ण असून माल पाठवण्यासाठी तयार आहे."
            )
        elif lang == "hi":
            title = "गुणवत्ता जांच और तैयारी"
            summary = f"स्वीकृत: {accepted}, रीवर्क: {rework}, चेकलिस्ट बिंदु: {checklist_count}."
            expl = (
                "गुणवत्ता और लक्ष्य मात्रा पूरी होने तक डिस्पैच रुका रहेगा।"
                if not dispatch_ready
                else "सभी गुणवत्ता जांच पूरी हैं और ऑर्डर भेजने के लिए तैयार है।"
            )
        elif lang == "kn":
            title = "ಗುಣಮಟ್ಟ ಪರಿಶೀಲನೆ ಮತ್ತು ಸಿದ್ಧತೆ"
            summary = f"ಅಂಗೀಕೃತ: {accepted}, ಮರುಕೆಲಸ: {rework}, ಪರಿಶೀಲನಾ ಅಂಶಗಳು: {checklist_count}."
            expl = (
                "ಮರುಕೆಲಸ ಮತ್ತು ಗುಣಮಟ್ಟದ ಪರಿಶೀಲನೆ ಪೂರ್ಣಗೊಳ್ಳುವವರೆಗೆ ರವಾನೆ ತಡೆಹಿಡಿಯಲಾಗಿದೆ."
                if not dispatch_ready
                else "ಎಲ್ಲಾ ಗುಣಮಟ್ಟ ಪರಿಶೀಲನೆಗಳು ಪೂರ್ಣಗೊಂಡಿವೆ; ಆರ್ಡರ್ ರವಾನೆಗೆ ಸಿದ್ಧವಾಗಿದೆ."
            )
        else:
            title = "Quality Check & Dispatch Readiness"
            summary = f"Accepted {accepted} units, rework {rework} units, checklist items: {checklist_count}."
            expl = (
                "Dispatch remains blocked until rework and acceptance checks pass."
                if not dispatch_ready
                else "All quality checkpoints passed; order is ready for dispatch."
            )

        return QualitySpecialistOutput(
            title=title,
            summary=summary,
            plain_explanation=expl,
            dispatch_ready=dispatch_ready,
            accepted_quantity=accepted,
            rework_quantity=rework,
            checklist_count=checklist_count,
            citations=citations,
            block_reasons=block_reasons,
            proposal_id=str(proposal_id) if proposal_id else None,
            language=lang,  # type: ignore[arg-type]
            requires_approval=bool(proposal_id),
        ).model_dump()

    if specialist == "payout":
        payout = by_tool.get("calculate_payout", {})
        stage = str(payout.get("stage", "work_done"))
        release_allowed = bool(payout.get("release_allowed", False))
        total_net = str(payout.get("total_net_payout", "0.00"))
        items = payout.get("items", []) or []
        explanations: dict[str, str] = {}
        for item in items:
            mname = str(item.get("member_name") or item.get("member_id") or "Member")
            explanations[mname] = _format_payout_explanation_line(item, lang=lang)

        if lang == "mr":
            title = "मोबदला स्पष्टीकरण"
            summary = f"एकूण निव्वळ मोबदला ₹{total_net} (टप्पा: {stage})."
            expl = (
                "सध्या मंजुरी बाकी आहे; गट मान्यता आणि ग्राहक पेमेंटनंतरच मोबदला दिला जाईल."
                if not release_allowed
                else "सर्व अटी पूर्ण आहेत; गटाच्या अंतिम मंजुरीनंतर मोबदला वितरित केला जाईल."
            )
        elif lang == "hi":
            title = "भुगतान विवरण"
            summary = f"कुल शुद्ध भुगतान ₹{total_net} (चरण: {stage})."
            expl = (
                "गुणवत्ता जांच, खरीदार भुगतान और समूह मंजूरी के बाद ही भुगतान जारी होगा।"
                if not release_allowed
                else "सभी शर्तें पूरी हैं; समूह की अंतिम मंजूरी के बाद भुगतान जारी किया जाएगा।"
            )
        elif lang == "kn":
            title = "ಪಾವತಿ ವಿವರಣೆ ಮತ್ತು ಹಂಚಿಕೆ"
            summary = f"ಒಟ್ಟು ನಿವ್ವಳ ಪಾವತಿ ₹{total_net} (ಹಂತ: {stage})."
            expl = (
                "ಗುಣಮಟ್ಟ ತೇರ್ಗಡೆ, ಖರೀದಿದಾರರ ಪಾವತಿ ಮತ್ತು ಗುಂಪಿನ ಅನುಮೋದನೆಯ ನಂತರವೇ ಪಾವತಿ ಬಿಡುಗಡೆಯಾಗುತ್ತದೆ."
                if not release_allowed
                else "ಎಲ್ಲಾ ಷರತ್ತುಗಳು ಪೂರ್ಣಗೊಂಡಿವೆ; ಗುಂಪಿನ ಅಂತಿಮ ಅನುಮೋದನೆಗಾಗಿ ಕಾಯುತ್ತಿದೆ."
            )
        else:
            title = "Payout Breakdown & Explanation"
            summary = f"Total net payout is ₹{total_net} (stage: {stage})."
            expl = (
                "Release is gated on quality pass, buyer payment, and group quorum approval."
                if not release_allowed
                else "All release gates satisfied; awaits final human payout approval."
            )

        return PayoutExplainerOutput(
            title=title,
            summary=summary,
            plain_explanation=expl,
            stage=stage,
            release_allowed=release_allowed,
            total_net_payout=total_net,
            member_explanations=explanations,
            proposal_id=str(proposal_id) if proposal_id else None,
            language=lang,  # type: ignore[arg-type]
            requires_approval=True,
        ).model_dump()

    # Monitor specialist fallback
    risk_bundle = by_tool.get("check_order_risk", {})
    highest = risk_bundle.get("highest_risk") or {}
    risk_level = str(highest.get("risk_level", "low"))
    risk_score = int(highest.get("risk_score", 0))
    alerts = [str(a) for a in (highest.get("alerts") or [])]
    rescues = [str(r) for r in (highest.get("rescue_options") or [])]
    scanned = int(risk_bundle.get("scanned_count", 0))

    if lang == "mr":
        title = "ऑर्डर धोका तपासणी"
        summary = f"{scanned} ऑर्डर तपासले; सर्वोच्च धोका पातळी {risk_level} (गुण {risk_score})."
        expl = "अडकलेली कामे किंवा वेळेचा धोका असल्यास मदतीसाठी प्रस्ताव तयार केला आहे."
    elif lang == "hi":
        title = "ऑर्डर जोखिम जांच"
        summary = f"{scanned} ऑर्डर जांचे गए; उच्चतम जोखिम स्तर {risk_level} (स्कोर {risk_score})."
        expl = "देरी या अटके कार्यों के समाधान के लिए मानवीय मंजूरी हेतु सुझाव तैयार है।"
    elif lang == "kn":
        title = "ಆರ್ಡರ್ ಅಪಾಯ ಮತ್ತು ಪರಿಹಾರ ಪರಿಶೀಲನೆ"
        summary = f"{scanned} ಆರ್ಡರ್‌ಗಳನ್ನು ಪರಿಶೀಲಿಸಲಾಗಿದೆ; ಗರಿಷ್ಠ ಅಪಾಯ ಮಟ್ಟ {risk_level} (ಅಂಕ {risk_score})."
        expl = "ಕಾರ್ಯ ಹಂಚಿಕೆಯನ್ನು ಬದಲಾಯಿಸುವ ಮೊದಲು ಗುಂಪಿನ ಪರಿಶೀಲನೆ ಅಗತ್ಯವಿದೆ."
    else:
        title = "Order Risk & Rescue Scan"
        summary = f"Scanned {scanned} orders; highest risk level {risk_level} (score {risk_score})."
        expl = "Rescue options require group review before changing any assignments."

    return MonitorSpecialistOutput(
        title=title,
        summary=summary,
        plain_explanation=expl,
        highest_risk_level=risk_level,
        risk_score=risk_score,
        alerts=alerts,
        rescue_actions=rescues,
        proposal_id=str(proposal_id) if proposal_id else None,
        language=lang,  # type: ignore[arg-type]
        requires_approval=bool(proposal_id),
    ).model_dump()
