"""Tests for POST /api/translate fallback dictionary and in-memory LLM cache."""

from __future__ import annotations

import json
from dataclasses import dataclass

from fastapi.testclient import TestClient

from app.llm.gateway import LLMConfig, LLMGateway
from app.llm.translate import (
    clear_translation_cache,
    translate_texts,
    translation_cache_size,
)
from app.main import create_app


@dataclass
class _FakeResponse:
    content: str


def test_translate_endpoint_uses_builtin_and_safe_passthrough_in_mock_mode(
    monkeypatch,
) -> None:
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.delenv("GOOGLE_API_KEY", raising=False)
    clear_translation_cache()
    client = TestClient(create_app())

    res = client.post(
        "/api/translate",
        json={
            "texts": [
                "Hand-Painted Terracotta Planters",
                "Kala Gram Craft Collective",
                "Kiln surface even and crack-free",
                "Custom Bamboo Spice Basket",
            ],
            "target_locale": "mr",
        },
    )
    assert res.status_code == 200
    translations = res.json()["translations"]
    assert translations["Hand-Painted Terracotta Planters"] == "हाताने रंगवलेल्या टेराकोटा कुंड्या"
    assert translations["Kala Gram Craft Collective"] == "कला ग्राम हस्तकला समूह"
    assert translations["Kiln surface even and crack-free"] == "भट्टीतील पृष्ठभाग एकसमान आणि तडे-रहित"
    assert translations["Custom Bamboo Spice Basket"] == "Custom Bamboo Spice Basket"

    hi_res = client.post(
        "/api/translate",
        json={
            "texts": ["Sahyadri Agro Co-op"],
            "target_locale": "hi",
        },
    )
    assert hi_res.status_code == 200
    assert hi_res.json()["translations"]["Sahyadri Agro Co-op"] == "सह्याद्री एग्रो को-ऑप"


def test_translate_texts_caches_llm_results_and_avoids_repeat_calls() -> None:
    clear_translation_cache()
    calls: list[str] = []

    class _FakeModel:
        def invoke(self, messages: list[tuple[str, str]]) -> _FakeResponse:
            calls.append(messages[-1][1])
            return _FakeResponse(
                content=json.dumps(
                    {
                        "Green Harvest Store": "ग्रीन हार्वेस्ट स्टोअर",
                        "Organic Jaggery Blocks": "सेंद्रिय गूळ ढेपा",
                    },
                    ensure_ascii=False,
                )
            )

    gateway = LLMGateway(
        config=LLMConfig(mock_mode=False, cache_enabled=True),
        primary_client_factory=lambda _m, _t, _mx: _FakeModel(),
    )

    first = translate_texts(
        ["Green Harvest Store", "Organic Jaggery Blocks"],
        target_locale="mr",
        gateway=gateway,
    )
    assert first == {
        "Green Harvest Store": "ग्रीन हार्वेस्ट स्टोअर",
        "Organic Jaggery Blocks": "सेंद्रिय गूळ ढेपा",
    }
    assert len(calls) == 1
    assert translation_cache_size() == 2

    second = translate_texts(
        ["Green Harvest Store", "Organic Jaggery Blocks"],
        target_locale="mr",
        gateway=gateway,
    )
    assert second == first
    assert len(calls) == 1


def test_translate_runs_live_gemini_even_when_mock_mode_is_true() -> None:
    clear_translation_cache()
    used_models: list[str] = []

    class _FakeModel:
        def invoke(self, _messages: list[tuple[str, str]]) -> _FakeResponse:
            return _FakeResponse(
                content=json.dumps(
                    {"Sunita Organic Farm": "सुनीता ऑर्गॅनिक फार्म"},
                    ensure_ascii=False,
                )
            )

    def _factory(model_name: str, _temp: float, _max_tokens: int | None) -> _FakeModel:
        used_models.append(model_name)
        return _FakeModel()

    gateway = LLMGateway(
        config=LLMConfig(google_api_key="test-gemini-key", mock_mode=True, cache_enabled=True),
        primary_client_factory=_factory,
    )

    first = translate_texts(["Sunita Organic Farm"], target_locale="mr", gateway=gateway)
    assert first == {"Sunita Organic Farm": "सुनीता ऑर्गॅनिक फार्म"}
    assert used_models == ["gemini-3.5-flash-lite"]

    second = translate_texts(["Sunita Organic Farm"], target_locale="mr", gateway=gateway)
    assert second == first
    assert len(used_models) == 1


def test_translate_falls_back_safely_on_gemini_error() -> None:
    clear_translation_cache()

    class _FailingModel:
        def invoke(self, _messages: list[tuple[str, str]]) -> _FakeResponse:
            raise RuntimeError("429 Resource Exhausted")

    gateway = LLMGateway(
        config=LLMConfig(google_api_key="test-gemini-key", mock_mode=True),
        primary_client_factory=lambda *_args: _FailingModel(),
    )

    result = translate_texts(
        ["Hand-Painted Terracotta Planters", "Brand New Seller Shop"],
        target_locale="hi",
        gateway=gateway,
    )
    assert result["Hand-Painted Terracotta Planters"] == "हाथ से रंगे टेराकोटा गमले"
    assert result["Brand New Seller Shop"] == "Brand New Seller Shop"
