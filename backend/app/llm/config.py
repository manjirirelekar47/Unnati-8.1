"""Configuration models and environment loaders for the UNNATI LLM Gateway."""

from __future__ import annotations

import os
from dataclasses import dataclass
from enum import Enum
from typing import Mapping

MAIN_MODEL = "gemini-3.8-flash"
FAST_MODEL = "gemini-3.5-flash-lite"

_TRUTHY_VALUES = {"1", "true", "yes", "on"}
_FALSY_VALUES = {"0", "false", "no", "off"}

_PROVIDER_KEY_ENV_MAP: dict[str, tuple[str, ...]] = {
    "google": ("GOOGLE_API_KEY", "GEMINI_API_KEY"),
    "openai": ("OPENAI_API_KEY",),
    "anthropic": ("ANTHROPIC_API_KEY",),
    "groq": ("GROQ_API_KEY",),
    "ollama": (),
}


class ModelTier(str, Enum):
    """Logical model tiers mapped to configured Gemini models."""

    MAIN = "main"
    FAST = "fast"


@dataclass(frozen=True)
class LLMConfig:
    """Immutable configuration for the LLM Gateway."""

    google_api_key: str | None = None
    mock_mode: bool = True
    main_model: str = MAIN_MODEL
    fast_model: str = FAST_MODEL
    temperature: float = 0.2
    max_tokens: int | None = None
    timeout_seconds: float = 30.0
    max_retries: int = 2
    cache_enabled: bool = True
    cache_max_size: int = 256
    fallback_provider: str | None = None
    fallback_model: str | None = None
    fallback_api_key: str | None = None

    def resolve_model(self, model: str | ModelTier = ModelTier.MAIN) -> str:
        """Resolve a logical tier ('main'/'fast') or explicit model ID to a model name."""
        key = model.value if isinstance(model, ModelTier) else str(model).strip()
        lowered = key.lower()
        if lowered == ModelTier.MAIN.value:
            return self.main_model
        if lowered == ModelTier.FAST.value:
            return self.fast_model
        if not key:
            raise ValueError("Model name must not be empty.")
        return key


def _parse_bool(raw: str | None, *, default: bool) -> bool:
    if raw is None or not raw.strip():
        return default
    normalized = raw.strip().lower()
    if normalized in _TRUTHY_VALUES:
        return True
    if normalized in _FALSY_VALUES:
        return False
    return default


def _parse_float(raw: str | None, *, default: float) -> float:
    if raw is None or not raw.strip():
        return default
    try:
        return float(raw.strip())
    except ValueError:
        return default


def _parse_optional_int(raw: str | None, *, default: int | None) -> int | None:
    if raw is None or not raw.strip():
        return default
    try:
        value = int(raw.strip())
    except ValueError:
        return default
    return value if value > 0 else default


def _parse_int(raw: str | None, *, default: int, minimum: int = 0) -> int:
    if raw is None or not raw.strip():
        return default
    try:
        value = int(raw.strip())
    except ValueError:
        return default
    return max(value, minimum)


def _first_non_empty(env: Mapping[str, str], keys: tuple[str, ...]) -> str | None:
    for key in keys:
        value = env.get(key)
        if value and value.strip():
            return value.strip()
    return None


def resolve_model_name(
    model: str | ModelTier = ModelTier.MAIN,
    config: LLMConfig | None = None,
) -> str:
    """Resolve a tier or model identifier using the provided or default config."""
    active_config = config or load_llm_config()
    return active_config.resolve_model(model)


def load_llm_config(env: Mapping[str, str] | None = None) -> LLMConfig:
    """Load LLMConfig from environment variables (defaults to MOCK_MODE=True without an API key)."""
    source = os.environ if env is None else env

    google_api_key = _first_non_empty(source, ("GOOGLE_API_KEY", "GEMINI_API_KEY"))
    default_mock_mode = google_api_key is None
    mock_mode = _parse_bool(source.get("MOCK_MODE"), default=default_mock_mode)

    main_model = _first_non_empty(source, ("LLM_MAIN_MODEL",)) or MAIN_MODEL
    fast_model = _first_non_empty(source, ("LLM_FAST_MODEL",)) or FAST_MODEL

    fallback_provider = _first_non_empty(source, ("LLM_FALLBACK_PROVIDER",))
    if fallback_provider is not None:
        fallback_provider = fallback_provider.lower()

    fallback_model = _first_non_empty(source, ("LLM_FALLBACK_MODEL",))
    fallback_api_key = _first_non_empty(source, ("LLM_FALLBACK_API_KEY",))
    if fallback_api_key is None and fallback_provider in _PROVIDER_KEY_ENV_MAP:
        fallback_api_key = _first_non_empty(source, _PROVIDER_KEY_ENV_MAP[fallback_provider])

    return LLMConfig(
        google_api_key=google_api_key,
        mock_mode=mock_mode,
        main_model=main_model,
        fast_model=fast_model,
        temperature=_parse_float(source.get("LLM_TEMPERATURE"), default=0.2),
        max_tokens=_parse_optional_int(source.get("LLM_MAX_TOKENS"), default=None),
        timeout_seconds=_parse_float(source.get("LLM_TIMEOUT_SECONDS"), default=30.0),
        max_retries=_parse_int(source.get("LLM_MAX_RETRIES"), default=2, minimum=0),
        cache_enabled=_parse_bool(source.get("LLM_CACHE_ENABLED"), default=True),
        cache_max_size=_parse_int(source.get("LLM_CACHE_MAX_SIZE"), default=256, minimum=1),
        fallback_provider=fallback_provider,
        fallback_model=fallback_model,
        fallback_api_key=fallback_api_key,
    )
