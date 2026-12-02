"""Unit tests for the UNNATI LLM Gateway (MOCK_MODE and core behaviors)."""

from __future__ import annotations

import json
import sys
from dataclasses import dataclass
from pathlib import Path

import pytest

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.llm import (
    FAST_MODEL,
    MAIN_MODEL,
    LLMConfig,
    LLMConfigurationError,
    LLMGateway,
    LLMProviderError,
    LLMValidationError,
    ModelTier,
    clear_llm_cache,
    generate_structured,
    generate_text,
    get_llm_gateway,
    load_llm_config,
)


@pytest.fixture(autouse=True)
def _clean_env_and_cache(monkeypatch: pytest.MonkeyPatch) -> None:
    for key in (
        "GOOGLE_API_KEY",
        "GEMINI_API_KEY",
        "MOCK_MODE",
        "LLM_MAIN_MODEL",
        "LLM_FAST_MODEL",
        "LLM_FALLBACK_PROVIDER",
        "LLM_FALLBACK_MODEL",
        "LLM_FALLBACK_API_KEY",
    ):
        monkeypatch.delenv(key, raising=False)
    clear_llm_cache()


def test_default_config_enables_mock_mode_without_api_key() -> None:
    cfg = load_llm_config()
    assert cfg.mock_mode is True
    assert cfg.main_model == "gemini-3.8-flash"
    assert cfg.fast_model == "gemini-3.5-flash-lite"
    assert cfg.resolve_model(ModelTier.MAIN) == MAIN_MODEL
    assert cfg.resolve_model(ModelTier.FAST) == FAST_MODEL


def test_config_disables_mock_mode_when_api_key_present_unless_overridden(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("GOOGLE_API_KEY", "test-key")
    assert load_llm_config().mock_mode is False

    monkeypatch.setenv("MOCK_MODE", "true")
    assert load_llm_config().mock_mode is True


def test_generate_text_mock_mode_is_deterministic(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("MOCK_MODE", "true")

    main_first = generate_text("Allocate 50 handmade bags across 5 SHG members", model="main")
    main_second = generate_text("Allocate 50 handmade bags across 5 SHG members", model="main")
    fast_resp = generate_text("Explain why this order was approved", model=ModelTier.FAST)

    assert main_first == main_second
    assert MAIN_MODEL in main_first
    assert FAST_MODEL in fast_resp
    assert main_first != fast_resp


def test_generate_structured_mock_mode_returns_valid_json_and_schemas(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("MOCK_MODE", "true")

    default_obj = generate_structured("Summarize order #101", model="fast")
    assert isinstance(default_obj, dict)
    assert default_obj["status"] == "mock_ok"
    assert default_obj["model"] == FAST_MODEL
    assert json.loads(json.dumps(default_obj)) == default_obj

    json_schema = {
        "type": "object",
        "properties": {
            "approved": {"type": "boolean"},
            "confidence": {"type": "number"},
            "reason": {"type": "string"},
            "flags": {"type": "array", "items": {"type": "string"}},
        },
    }
    dict_result = generate_structured("Evaluate batch quality", schema=json_schema, model="fast")
    assert dict_result["approved"] is True
    assert isinstance(dict_result["confidence"], float)
    assert isinstance(dict_result["reason"], str) and dict_result["reason"]
    assert isinstance(dict_result["flags"], list)

    @dataclass
    class CriticVerdict:
        approved: bool
        score: float
        explanation: str

    dc_result = generate_structured("Critique costing breakdown", schema=CriticVerdict, model="fast")
    assert isinstance(dc_result, CriticVerdict)
    assert dc_result.approved is True
    assert isinstance(dc_result.score, float)
    assert "mock" in dc_result.explanation.lower()


def test_response_caching_and_mutation_isolation(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("MOCK_MODE", "true")
    gateway = get_llm_gateway()

    first = gateway.generate_structured("Check payout split", schema={"approved": "boolean"})
    stats_after_first = gateway.cache_stats()
    assert stats_after_first["misses"] == 1
    assert stats_after_first["hits"] == 0

    first["approved"] = False  # Mutate caller copy

    second = gateway.generate_structured("Check payout split", schema={"approved": "boolean"})
    stats_after_second = gateway.cache_stats()
    assert stats_after_second["hits"] == 1
    assert second["approved"] is True

    gateway.clear_cache()
    assert gateway.cache_stats()["size"] == 0


def test_validation_and_missing_key_errors(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("MOCK_MODE", "true")
    with pytest.raises(LLMValidationError):
        generate_text("   ")

    monkeypatch.setenv("MOCK_MODE", "false")
    with pytest.raises(LLMConfigurationError):
        generate_text("Live call without API key")


def test_optional_fallback_provider_used_when_primary_fails() -> None:
    class FailingClient:
        def invoke(self, _messages: object) -> object:
            raise RuntimeError("Primary Gemini timeout")

    class FallbackClient:
        def invoke(self, _messages: object) -> object:
            return type("Resp", (), {"content": '{"approved": true, "source": "fallback"}'})()

    gateway = LLMGateway(
        config=LLMConfig(google_api_key="dummy", mock_mode=False, fallback_provider="openai"),
        primary_client_factory=lambda *_args: FailingClient(),
        fallback_client_factory=lambda *_args: FallbackClient(),
    )

    result = gateway.generate_structured("Verify approval", schema={"approved": "boolean"})
    assert result == {"approved": True, "source": "fallback"}


def test_provider_error_when_primary_and_fallback_both_fail() -> None:
    class FailingClient:
        def invoke(self, _messages: object) -> object:
            raise RuntimeError("Downstream error")

    gateway = LLMGateway(
        config=LLMConfig(google_api_key="dummy", mock_mode=False, fallback_provider="openai"),
        primary_client_factory=lambda *_args: FailingClient(),
        fallback_client_factory=lambda *_args: FailingClient(),
    )

    with pytest.raises(LLMProviderError):
        gateway.generate_text("Hello")
