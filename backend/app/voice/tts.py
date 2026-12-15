"""Neural Text-to-Speech synthesis pipeline with Gemini TTS, edge-tts fallback, and SHA-256 cache."""

from __future__ import annotations

import asyncio
import base64
import hashlib
import io
import logging
import os
import re
import threading
import wave
from collections import OrderedDict
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Awaitable, Callable, Literal

logger = logging.getLogger(__name__)

TtsLanguage = Literal["en", "mr", "hi", "kn"]

GEMINI_TTS_MODEL = "gemini-3.8-flash-lite-tts"
GEMINI_TTS_VOICE = "Kore"
MAX_TTS_CHARS = 1200
_MAX_MEMORY_CACHE = 256
_DEFAULT_CACHE_DIR = Path(__file__).resolve().parents[2] / ".tts_cache"

EDGE_TTS_VOICES: dict[TtsLanguage, str] = {
    "mr": "mr-IN-AarohiNeural",
    "hi": "hi-IN-SwaraNeural",
    "kn": "kn-IN-SapnaNeural",
    "en": "en-IN-NeerjaNeural",
}

_DEVANAGARI_DIGITS_MAP = str.maketrans("0123456789", "०१२३४५६७८९")
_ORDER_CODE_RE = re.compile(r"\bORD-(?:\d{4}-)?(\d+)\b", re.IGNORECASE)
_RUPEE_AMOUNT_RE = re.compile(r"₹\s*([0-9०-९,]+(?:\.[0-9०-९]+)?)")
_MARKDOWN_LINK_RE = re.compile(r"\[([^\]]+)\]\([^)]+\)")
_MARKDOWN_SYNTAX_RE = re.compile(r"[*_`~#>]+")
_EMOJI_RE = re.compile(
    "["
    "\U0001F300-\U0001F9FF"
    "\U0001FA00-\U0001FAFF"
    "\u2600-\u27BF"
    "\uFE0F"
    "\u200D"
    "]+",
    flags=re.UNICODE,
)


@dataclass(frozen=True)
class TtsSynthesisResult:
    """Binary audio response bundle with media type and provider provenance."""

    audio_bytes: bytes
    media_type: str
    provider: Literal["cache", "gemini", "edge-tts"]
    cleaned_text: str
    cache_key: str


_MEMORY_CACHE: OrderedDict[str, tuple[bytes, str]] = OrderedDict()
_CACHE_LOCK = threading.Lock()


def clear_tts_cache() -> None:
    """Clear the in-memory TTS cache (used between isolated tests)."""
    with _CACHE_LOCK:
        _MEMORY_CACHE.clear()


def normalize_tts_language(lang_or_code: str | None) -> TtsLanguage:
    """Resolve explicit language code or BCP-47 locale into 'en', 'mr', 'hi', or 'kn'."""
    cleaned = (lang_or_code or "").strip().lower()
    if cleaned.startswith("mr"):
        return "mr"
    if cleaned.startswith("hi"):
        return "hi"
    if cleaned.startswith("kn"):
        return "kn"
    return "en"


def _strip_clean_rupees(raw_amount: str) -> str:
    cleaned = raw_amount.replace(",", "").strip()
    if cleaned.endswith(".00") or cleaned.endswith(".००"):
        cleaned = cleaned[:-3]
    return cleaned


def prepare_tts_transcript(text: str, lang_or_code: str) -> str:
    """Strip markdown/emojis, normalize currency and abbreviations, and cap at ~1200 chars."""
    language = normalize_tts_language(lang_or_code)
    cleaned = _MARKDOWN_LINK_RE.sub(r"\1", text or "")
    cleaned = _EMOJI_RE.sub(" ", cleaned)
    cleaned = _MARKDOWN_SYNTAX_RE.sub(" ", cleaned)
    cleaned = cleaned.replace("•", ",").replace("·", ",").replace("|", ",").replace("→", ",")
    cleaned = cleaned.replace("—", ", ")
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    if not cleaned:
        return ""

    if language == "mr":
        cleaned = _ORDER_CODE_RE.sub(
            lambda m: f"ऑर्डर {str(int(m.group(1))).translate(_DEVANAGARI_DIGITS_MAP)}",
            cleaned,
        )
    elif language == "hi":
        cleaned = _ORDER_CODE_RE.sub(
            lambda m: f"ऑर्डर {int(m.group(1))}",
            cleaned,
        )
    elif language == "kn":
        cleaned = _ORDER_CODE_RE.sub(
            lambda m: f"ಆರ್ಡರ್ {int(m.group(1))}",
            cleaned,
        )
    else:
        cleaned = _ORDER_CODE_RE.sub(
            lambda m: f"Order {int(m.group(1))}",
            cleaned,
        )

    def _replace_rupee_amount(match: re.Match[str]) -> str:
        num = _strip_clean_rupees(match.group(1))
        if language == "mr":
            return f"{num} रुपये"
        if language == "hi":
            return f"{num} रुपए"
        if language == "kn":
            return f"{num} ರೂಪಾಯಿ"
        return f"{num} rupees"

    cleaned = _RUPEE_AMOUNT_RE.sub(_replace_rupee_amount, cleaned)
    if language == "mr":
        cleaned = cleaned.replace("₹", "रुपये ")
        cleaned = re.sub(r"\bQ\.?C\.?\b", "गुणवत्ता तपासणी", cleaned, flags=re.IGNORECASE)
        cleaned = re.sub(r"\bSHG\b", "बचत गट", cleaned, flags=re.IGNORECASE)
        cleaned = re.sub(r"\bUPI\b", "यूपीआय", cleaned, flags=re.IGNORECASE)
        cleaned = re.sub(r"\bhrs\b", "तास", cleaned, flags=re.IGNORECASE)
    elif language == "hi":
        cleaned = cleaned.replace("₹", "रुपए ")
        cleaned = re.sub(r"\bQ\.?C\.?\b", "गुणवत्ता जांच", cleaned, flags=re.IGNORECASE)
        cleaned = re.sub(r"\bSHG\b", "स्वयं सहायता समूह", cleaned, flags=re.IGNORECASE)
        cleaned = re.sub(r"\bUPI\b", "यूपीआई", cleaned, flags=re.IGNORECASE)
        cleaned = re.sub(r"\bhrs\b", "घंटे", cleaned, flags=re.IGNORECASE)
    elif language == "kn":
        cleaned = cleaned.replace("₹", "ರೂಪಾಯಿ ")
        cleaned = re.sub(r"\bQ\.?C\.?\b", "ಗುಣಮಟ್ಟ ಪರಿಶೀಲನೆ", cleaned, flags=re.IGNORECASE)
        cleaned = re.sub(r"\bSHG\b", "ಸ್ವಸಹಾಯ ಸಂಘ", cleaned, flags=re.IGNORECASE)
        cleaned = re.sub(r"\bUPI\b", "ಯುಪಿಐ", cleaned, flags=re.IGNORECASE)
        cleaned = re.sub(r"\bhrs\b", "ಗಂಟೆಗಳು", cleaned, flags=re.IGNORECASE)
    else:
        cleaned = cleaned.replace("₹", "rupees ")
        cleaned = re.sub(r"\bQ\.?C\.?\b", "quality check", cleaned, flags=re.IGNORECASE)
        cleaned = re.sub(r"\bSHG\b", "self-help group", cleaned, flags=re.IGNORECASE)
        cleaned = re.sub(r"\bUPI\b", "U P I", cleaned, flags=re.IGNORECASE)
        cleaned = re.sub(r"\bhrs\b", "hours", cleaned, flags=re.IGNORECASE)

    cleaned = re.sub(r"\s+,", ",", cleaned)
    cleaned = re.sub(r",\s*,+", ",", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()

    if len(cleaned) > MAX_TTS_CHARS:
        slice_part = cleaned[:MAX_TTS_CHARS]
        last_sep = max(
            slice_part.rfind("."),
            slice_part.rfind("।"),
            slice_part.rfind(","),
            slice_part.rfind(" "),
        )
        if last_sep >= MAX_TTS_CHARS // 2:
            slice_part = slice_part[:last_sep]
        cleaned = slice_part.strip()

    return cleaned


def compute_tts_cache_key(language: TtsLanguage, cleaned_text: str) -> str:
    """Compute SHA-256 digest of language + normalized transcript."""
    payload = f"{language}::{cleaned_text}".encode("utf-8")
    return hashlib.sha256(payload).hexdigest()


def pcm_to_wav_bytes(
    pcm_bytes: bytes,
    *,
    sample_rate: int = 24000,
    channels: int = 1,
    sample_width: int = 2,
) -> bytes:
    """Wrap raw 16-bit mono linear PCM audio bytes with a valid 44-byte RIFF/WAVE header."""
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wav_file:
        wav_file.setnchannels(channels)
        wav_file.setsampwidth(sample_width)
        wav_file.setframerate(sample_rate)
        wav_file.writeframes(pcm_bytes)
    return buf.getvalue()


def _resolve_disk_cache_dir() -> Path | None:
    explicit = os.getenv("UNNATI_TTS_CACHE_DIR", "").strip()
    if explicit:
        return Path(explicit)
    if os.getenv("PYTEST_CURRENT_TEST"):
        return None
    return _DEFAULT_CACHE_DIR


def _read_cache(cache_key: str) -> tuple[bytes, str] | None:
    with _CACHE_LOCK:
        cached = _MEMORY_CACHE.get(cache_key)
        if cached is not None:
            _MEMORY_CACHE.move_to_end(cache_key)
            return cached

    cache_dir = _resolve_disk_cache_dir()
    if cache_dir is not None and cache_dir.exists():
        for ext, mime in ((".wav", "audio/wav"), (".mp3", "audio/mpeg")):
            candidate = cache_dir / f"{cache_key}{ext}"
            if candidate.is_file():
                try:
                    data = candidate.read_bytes()
                    if data:
                        with _CACHE_LOCK:
                            _MEMORY_CACHE[cache_key] = (data, mime)
                            while len(_MEMORY_CACHE) > _MAX_MEMORY_CACHE:
                                _MEMORY_CACHE.popitem(last=False)
                        return data, mime
                except OSError:
                    pass
    return None


def _write_cache(cache_key: str, audio_bytes: bytes, media_type: str) -> None:
    with _CACHE_LOCK:
        _MEMORY_CACHE[cache_key] = (audio_bytes, media_type)
        _MEMORY_CACHE.move_to_end(cache_key)
        while len(_MEMORY_CACHE) > _MAX_MEMORY_CACHE:
            _MEMORY_CACHE.popitem(last=False)

    cache_dir = _resolve_disk_cache_dir()
    if cache_dir is not None:
        try:
            cache_dir.mkdir(parents=True, exist_ok=True)
            ext = ".wav" if "wav" in media_type.lower() else ".mp3"
            (cache_dir / f"{cache_key}{ext}").write_bytes(audio_bytes)
        except OSError as exc:
            logger.debug("Could not persist TTS cache file: %s", exc)


def _extract_gemini_audio_bytes(response: Any) -> tuple[bytes, str]:
    """Extract binary audio bytes & mime_type from google-genai GenerateContentResponse."""
    candidates = getattr(response, "candidates", None) or []
    for candidate in candidates:
        content = getattr(candidate, "content", None)
        parts = getattr(content, "parts", None) or []
        for part in parts:
            inline_data = getattr(part, "inline_data", None)
            if inline_data is None:
                continue
            raw_data = getattr(inline_data, "data", None)
            mime_type = str(getattr(inline_data, "mime_type", "") or "").lower()
            if not raw_data:
                continue
            if isinstance(raw_data, bytearray):
                audio = bytes(raw_data)
            elif isinstance(raw_data, bytes):
                audio = raw_data
            elif isinstance(raw_data, str):
                audio = base64.b64decode(raw_data)
            else:
                continue

            if audio[:4] == b"RIFF":
                return audio, "audio/wav"
            if "mpeg" in mime_type or "mp3" in mime_type or audio[:3] == b"ID3":
                return audio, "audio/mpeg"
            rate = 24000
            rate_match = re.search(r"rate=(\d+)", mime_type)
            if rate_match:
                try:
                    rate = int(rate_match.group(1))
                except ValueError:
                    rate = 24000
            return pcm_to_wav_bytes(audio, sample_rate=rate), "audio/wav"
    raise RuntimeError("Gemini TTS response contained no inline audio data.")


def _call_gemini_tts_sync(text: str, api_key: str) -> tuple[bytes, str]:
    from google import genai
    from google.genai import types

    client = genai.Client(api_key=api_key, http_options={"api_version": "v1beta"})
    response = client.models.generate_content(
        model=GEMINI_TTS_MODEL,
        contents=text,
        config=types.GenerateContentConfig(
            response_modalities=["AUDIO"],
            speech_config=types.SpeechConfig(
                voice_config=types.VoiceConfig(
                    prebuilt_voice_config=types.PrebuiltVoiceConfig(
                        voice_name=GEMINI_TTS_VOICE,
                    )
                )
            ),
        ),
    )
    return _extract_gemini_audio_bytes(response)


async def _call_edge_tts(text: str, language: TtsLanguage) -> tuple[bytes, str]:
    import edge_tts

    voice = EDGE_TTS_VOICES[language]
    communicate = edge_tts.Communicate(text, voice)
    chunks: list[bytes] = []
    async for chunk in communicate.stream():
        if chunk.get("type") == "audio" and chunk.get("data"):
            chunks.append(chunk["data"])
    audio_bytes = b"".join(chunks)
    if not audio_bytes:
        raise RuntimeError("edge-tts returned empty audio stream.")
    return audio_bytes, "audio/mpeg"


async def synthesize_tts_audio(
    text: str,
    lang_or_code: str,
    *,
    api_key: str | None = None,
    gemini_synthesizer: Callable[[str, str], tuple[bytes, str]] | None = None,
    edge_synthesizer: Callable[[str, TtsLanguage], Awaitable[tuple[bytes, str]]] | None = None,
) -> TtsSynthesisResult:
    """Synthesize speech using SHA-256 cache -> Gemini TTS (v1beta Kore) -> edge-tts fallback."""
    language = normalize_tts_language(lang_or_code)
    cleaned_text = prepare_tts_transcript(text, language)
    if not cleaned_text:
        raise ValueError("Text for TTS synthesis cannot be empty.")

    cache_key = compute_tts_cache_key(language, cleaned_text)
    cached = _read_cache(cache_key)
    if cached is not None:
        audio_bytes, media_type = cached
        return TtsSynthesisResult(
            audio_bytes=audio_bytes,
            media_type=media_type,
            provider="cache",
            cleaned_text=cleaned_text,
            cache_key=cache_key,
        )

    resolved_key = (
        api_key
        if api_key is not None
        else (
            os.getenv("GEMINI_API_KEY", "").strip()
            or os.getenv("GOOGLE_API_KEY", "").strip()
        )
    )

    if resolved_key:
        try:
            if gemini_synthesizer is not None:
                audio_bytes, media_type = await asyncio.wait_for(
                    asyncio.to_thread(gemini_synthesizer, cleaned_text, resolved_key),
                    timeout=12.0,
                )
            else:
                audio_bytes, media_type = await asyncio.wait_for(
                    asyncio.to_thread(_call_gemini_tts_sync, cleaned_text, resolved_key),
                    timeout=12.0,
                )
            if audio_bytes:
                _write_cache(cache_key, audio_bytes, media_type)
                return TtsSynthesisResult(
                    audio_bytes=audio_bytes,
                    media_type=media_type,
                    provider="gemini",
                    cleaned_text=cleaned_text,
                    cache_key=cache_key,
                )
        except Exception as exc:
            logger.warning(
                "Gemini TTS (%s) failed (%s); falling back immediately to edge-tts.",
                GEMINI_TTS_MODEL,
                exc,
            )

    edge_fn = edge_synthesizer or _call_edge_tts
    audio_bytes, media_type = await edge_fn(cleaned_text, language)
    _write_cache(cache_key, audio_bytes, media_type)
    return TtsSynthesisResult(
        audio_bytes=audio_bytes,
        media_type=media_type,
        provider="edge-tts",
        cleaned_text=cleaned_text,
        cache_key=cache_key,
    )
