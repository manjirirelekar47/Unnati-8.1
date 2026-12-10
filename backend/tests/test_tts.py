"""Unit and API tests for /api/tts Gemini TTS primary, edge-tts fallback, and SHA-256 caching."""

from __future__ import annotations

import asyncio
import io
import sys
import types
import wave
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.main import create_app
from app.voice.tts import (
    MAX_TTS_CHARS,
    clear_tts_cache,
    pcm_to_wav_bytes,
    prepare_tts_transcript,
    synthesize_tts_audio,
)


@pytest.fixture(autouse=True)
def _reset_tts_cache() -> None:
    clear_tts_cache()


def test_prepare_tts_transcript_normalizes_currency_markdown_emojis_and_length() -> None:
    en_clean = prepare_tts_transcript("## **SHG Quote**: ₹3,400.00 ✅ for QC (`4 hrs`)", "en")
    assert "*" not in en_clean
    assert "#" not in en_clean
    assert "`" not in en_clean
    assert "✅" not in en_clean
    assert "₹" not in en_clean
    assert "3400 rupees" in en_clean
    assert "self-help group" in en_clean.lower()
    assert "quality check" in en_clean.lower()
    assert "hours" in en_clean.lower()

    mr_clean = prepare_tts_transcript("ORD-2026-101 • बचत गट नफा ₹1,250.00 🎉", "mr")
    assert "ऑर्डर १०१" in mr_clean
    assert "1250 रुपये" in mr_clean
    assert "🎉" not in mr_clean

    hi_clean = prepare_tts_transcript("समूह लाभ ₹2,500.50 📊", "hi")
    assert "2500.50 रुपए" in hi_clean
    assert "📊" not in hi_clean

    long_input = "Hello order summary sentence. " * 100
    capped = prepare_tts_transcript(long_input, "en")
    assert len(capped) <= MAX_TTS_CHARS


def test_pcm_to_wav_bytes_produces_valid_wav_header() -> None:
    pcm = b"\x00\x01" * 400
    wav_data = pcm_to_wav_bytes(pcm, sample_rate=24000, channels=1, sample_width=2)
    assert wav_data[:4] == b"RIFF"
    with wave.open(io.BytesIO(wav_data), "rb") as reader:
        assert reader.getnchannels() == 1
        assert reader.getsampwidth() == 2
        assert reader.getframerate() == 24000
        assert reader.readframes(reader.getnframes()) == pcm


def test_gemini_tts_primary_and_sha256_cache(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    monkeypatch.setenv("GEMINI_API_KEY", "test-gemini-tts-key")
    monkeypatch.setenv("UNNATI_TTS_CACHE_DIR", str(tmp_path))

    calls: list[tuple[str, str]] = []

    def fake_gemini(text: str, key: str) -> tuple[bytes, str]:
        calls.append((text, key))
        return pcm_to_wav_bytes(b"\x01\x00" * 160), "audio/wav"

    first = asyncio.run(
        synthesize_tts_audio(
            "**Order Quote** ₹1,200.00",
            "en",
            gemini_synthesizer=fake_gemini,
        )
    )
    assert first.provider == "gemini"
    assert first.media_type == "audio/wav"
    assert first.audio_bytes[:4] == b"RIFF"
    assert len(calls) == 1

    # Second identical call hits in-memory SHA-256 cache without calling Gemini
    second = asyncio.run(
        synthesize_tts_audio(
            "**Order Quote** ₹1,200.00",
            "en",
            gemini_synthesizer=fake_gemini,
        )
    )
    assert second.provider == "cache"
    assert second.audio_bytes == first.audio_bytes
    assert len(calls) == 1

    # Clear memory cache -> disk cache hit returns cache without calling Gemini
    clear_tts_cache()
    third = asyncio.run(
        synthesize_tts_audio(
            "**Order Quote** ₹1,200.00",
            "en",
            gemini_synthesizer=fake_gemini,
        )
    )
    assert third.provider == "cache"
    assert third.audio_bytes == first.audio_bytes
    assert len(calls) == 1


def test_tts_route_falls_back_immediately_from_gemini_429_to_edge_tts(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("GEMINI_API_KEY", "test-gemini-rate-limited")

    class FakeGenaiClient:
        def __init__(self, api_key: str, http_options: dict[str, str]) -> None:
            assert api_key == "test-gemini-rate-limited"
            assert http_options["api_version"] == "v1beta"
            self.models = self

        def generate_content(self, **_kwargs):
            raise RuntimeError("429 RESOURCE_EXHAUSTED")

    fake_genai_mod = types.ModuleType("google.genai")
    fake_genai_mod.Client = FakeGenaiClient  # type: ignore[attr-defined]
    fake_types_mod = types.SimpleNamespace(
        GenerateContentConfig=lambda **kw: kw,
        SpeechConfig=lambda **kw: kw,
        VoiceConfig=lambda **kw: kw,
        PrebuiltVoiceConfig=lambda **kw: kw,
    )
    fake_google_pkg = types.ModuleType("google")
    fake_google_pkg.genai = fake_genai_mod  # type: ignore[attr-defined]
    fake_genai_mod.types = fake_types_mod  # type: ignore[attr-defined]

    monkeypatch.setitem(sys.modules, "google", fake_google_pkg)
    monkeypatch.setitem(sys.modules, "google.genai", fake_genai_mod)
    monkeypatch.setitem(sys.modules, "google.genai.types", fake_types_mod)

    edge_calls: list[tuple[str, str]] = []

    class FakeCommunicate:
        def __init__(self, text: str, voice: str) -> None:
            edge_calls.append((text, voice))

        async def stream(self):
            yield {"type": "audio", "data": b"ID3-FALLBACK-MP3"}

    monkeypatch.setitem(
        sys.modules,
        "edge_tts",
        types.SimpleNamespace(Communicate=FakeCommunicate),
    )

    client = TestClient(create_app())
    first = client.post(
        "/api/tts",
        json={"text": "नवीन ऑर्डर ₹500 ✅", "language": "mr"},
    )
    assert first.status_code == 200
    assert first.headers["X-TTS-Provider"] == "edge-tts"
    assert first.headers["content-type"].startswith("audio/mpeg")
    assert first.content == b"ID3-FALLBACK-MP3"
    assert edge_calls[-1] == ("नवीन ऑर्डर 500 रुपये", "mr-IN-AarohiNeural")

    # Repeated click served directly from cache
    second = client.post(
        "/api/tts",
        json={"text": "नवीन ऑर्डर ₹500", "language": "mr"},
    )
    assert second.status_code == 200
    assert second.headers["X-TTS-Provider"] == "cache"
    assert len(edge_calls) == 1

    # Markdown/emoji-only text returns 400 cleanly
    bad = client.post(
        "/api/tts",
        json={"text": "*** 😊 ###", "language": "en"},
    )
    assert bad.status_code == 400
