"""Cached Marathi/Hindi translation helper for user-entered SHG order/buyer/checklist text."""

from __future__ import annotations

import dataclasses
import json
import os
import re
import threading
from typing import Literal

from app.llm.gateway import (
    LLMGateway,
    LLMGatewayError,
    ModelTier,
    _strip_code_fences,
    get_llm_gateway,
)

TargetLocale = Literal["en", "mr", "hi"]

_DEVANAGARI_RE = re.compile(r"[\u0900-\u097F]")
_MAX_CACHE_ENTRIES = 2000
_CACHE_LOCK = threading.Lock()
_TRANSLATION_CACHE: dict[tuple[str, str], str] = {}

_BUILTIN_TRANSLATIONS: dict[str, dict[str, str]] = {
    "handloom cotton tote sets": {
        "mr": "हातमाग कॉटन टोट बॅग सेट्स",
        "hi": "हैंडलूम कॉटन टोट बैग सेट",
    },
    "hand-printed cotton tote sets": {
        "mr": "हाताने छपाई केलेले कॉटन टोट सेट्स",
        "hi": "हाथ से छपे कॉटन टोट सेट",
    },
    "mango pickle jars & spice blends": {
        "mr": "आंबा लोणचे बरण्या व मसाले",
        "hi": "आम अचार जार और मसाले",
    },
    "500g mango pickle glass jars": {
        "mr": "५०० ग्रॅम आंबा लोणचे काचेच्या बरण्या",
        "hi": "500 ग्राम आम अचार कांच के जार",
    },
    "hand-painted terracotta planters": {
        "mr": "हाताने रंगवलेल्या टेराकोटा कुंड्या",
        "hi": "हाथ से रंगे टेराकोटा गमले",
    },
    "roasted millet snack packs": {
        "mr": "भाजलेली बाजरी स्नॅक पॅकेट्स",
        "hi": "भुने बाजरा स्नैक पैक",
    },
    "district craft emporium": {
        "mr": "जिल्हा हस्तकला एम्पोरियम",
        "hi": "जिला हस्तशिल्प एम्पोरियम",
    },
    "sahyadri agro co-op": {
        "mr": "सह्याद्री ॲग्रो को-ऑप",
        "hi": "सह्याद्री एग्रो को-ऑप",
    },
    "kala gram craft collective": {
        "mr": "कला ग्राम हस्तकला समूह",
        "hi": "कला ग्राम शिल्प समूह",
    },
    "regional nutrition program": {
        "mr": "प्रादेशिक पोषण प्रकल्प",
        "hi": "क्षेत्रीय पोषण कार्यक्रम",
    },
    "janseva co-op store": {
        "mr": "जनसेवा सहकारी भांडार",
        "hi": "जनसेवा सहकारी भंडार",
    },
    "kiln surface even and crack-free": {
        "mr": "भट्टीतील पृष्ठभाग एकसमान आणि तडे-रहित",
        "hi": "भट्टी की सतह समतल और दरार-रहित",
    },
    "protective paper-pulp sleeve wrapped": {
        "mr": "संरक्षक कागदी पल्प आवरण लावले आहे",
        "hi": "सुरक्षात्मक पेपर-पल्प आवरण लपेटा गया",
    },
    "moisture-proof pouch heat seal intact": {
        "mr": "ओलावा-प्रतिरोधक पाऊच हीट सील अबाधित आहे",
        "hi": "नमी-रोधी पाउच हीट सील सुरक्षित है",
    },
    "visual quality & quantity count verified": {
        "mr": "दिसणारी गुणवत्ता आणि नग संख्या तपासली",
        "hi": "दृश्य गुणवत्ता और गिनती सत्यापित",
    },
}

_TRANSLATE_SYSTEM_PROMPT = (
    "You translate short English texts for an Indian women's Self-Help Group (SHG) app into "
    "natural Marathi (mr) or Hindi (hi) in Devanagari script. "
    "Translate descriptive product titles, order names, and quality checklist items naturally. "
    "Transliterate proper business, buyer, shop, or brand names accurately into Devanagari script. "
    "Preserve numbers, units, and codes verbatim. "
    "Return valid JSON only as a single object mapping each exact English input string to its translation."
)


def clear_translation_cache() -> None:
    """Clear the in-memory dynamic translation cache."""
    with _CACHE_LOCK:
        _TRANSLATION_CACHE.clear()


def translation_cache_size() -> int:
    """Return number of entries in the in-memory translation cache."""
    with _CACHE_LOCK:
        return len(_TRANSLATION_CACHE)


def _lookup_builtin(text: str, target_locale: TargetLocale) -> str | None:
    if target_locale == "en":
        return text
    hit = _BUILTIN_TRANSLATIONS.get(text.strip().lower())
    return hit.get(target_locale) if hit else None


def _store_in_cache(locale: str, items: dict[str, str]) -> None:
    if not items:
        return
    with _CACHE_LOCK:
        for src, translated in items.items():
            if len(_TRANSLATION_CACHE) >= _MAX_CACHE_ENTRIES:
                # Evict oldest inserted item deterministically
                oldest = next(iter(_TRANSLATION_CACHE))
                del _TRANSLATION_CACHE[oldest]
            _TRANSLATION_CACHE[(locale, src)] = translated


def translate_texts(
    texts: list[str],
    *,
    target_locale: TargetLocale,
    gateway: LLMGateway | None = None,
) -> dict[str, str]:
    """Translate unique strings into target_locale using cache, built-in dictionary, and fast Gemini."""
    ordered_unique: list[str] = []
    seen: set[str] = set()
    for raw in texts:
        cleaned = raw.strip()
        if not cleaned or cleaned in seen:
            continue
        seen.add(cleaned)
        ordered_unique.append(cleaned)

    if not ordered_unique:
        return {}

    if target_locale == "en":
        return {t: t for t in ordered_unique}

    resolved: dict[str, str] = {}
    pending: list[str] = []

    with _CACHE_LOCK:
        for item in ordered_unique:
            cached = _TRANSLATION_CACHE.get((target_locale, item))
            if cached is not None:
                resolved[item] = cached
            elif _DEVANAGARI_RE.search(item):
                resolved[item] = item
            else:
                builtin = _lookup_builtin(item, target_locale)
                if builtin is not None:
                    resolved[item] = builtin
                else:
                    pending.append(item)

    if not pending:
        return resolved

    gw = gateway or get_llm_gateway()
    env_key = (
        os.getenv("GEMINI_API_KEY", "").strip()
        or os.getenv("GOOGLE_API_KEY", "").strip()
        or None
    )
    api_key = gw.config.google_api_key or (env_key if gateway is None else None)
    has_custom_factory = gw._primary_client_factory is not None
    # Enable live Gemini translation whenever GEMINI_API_KEY / GOOGLE_API_KEY is configured,
    # even when MOCK_MODE=true stays enabled for the demo database.
    should_call_llm = bool(api_key) or (not gw.config.mock_mode and has_custom_factory)

    if should_call_llm:
        live_gw = (
            gw
            if not gw.config.mock_mode and gw.config.google_api_key == api_key
            else LLMGateway(
                config=dataclasses.replace(
                    gw.config,
                    google_api_key=api_key,
                    mock_mode=False,
                ),
                primary_client_factory=gw._primary_client_factory,
                fallback_client_factory=gw._fallback_client_factory,
            )
        )
        locale_name = "Marathi (mr)" if target_locale == "mr" else "Hindi (hi)"
        prompt = (
            f"Target language: {locale_name}.\n"
            f"Translate or transliterate every string in this JSON array and return ONLY a JSON object "
            f"mapping each input string to its translation:\n"
            f"{json.dumps(pending, ensure_ascii=False)}"
        )
        try:
            raw_reply = live_gw.generate_text(
                prompt,
                system_prompt=_TRANSLATE_SYSTEM_PROMPT,
                model=ModelTier.FAST,
                temperature=0.0,
                max_tokens=1024,
            )
            parsed = json.loads(_strip_code_fences(raw_reply))
            if isinstance(parsed, dict):
                newly_cached: dict[str, str] = {}
                for src in pending:
                    val = parsed.get(src)
                    if isinstance(val, str) and val.strip():
                        clean_val = val.strip()
                        resolved[src] = clean_val
                        newly_cached[src] = clean_val
                    else:
                        resolved[src] = src
                _store_in_cache(target_locale, newly_cached)
                return {t: resolved.get(t, t) for t in ordered_unique}
        except (LLMGatewayError, json.JSONDecodeError, TypeError, ValueError, Exception):
            pass

    # Safe deterministic fallback in mock mode or when LLM is unavailable: never fail 500
    for src in pending:
        resolved[src] = src
    return {t: resolved.get(t, t) for t in ordered_unique}
