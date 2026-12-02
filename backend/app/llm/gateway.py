"""Unified LLM Gateway with Gemini routing, fallback provider support, caching, and mock mode."""

from __future__ import annotations

import copy
import dataclasses
import hashlib
import json
import logging
import re
import threading
import types
from collections import OrderedDict
from enum import Enum
from typing import Any, Callable, Literal, Union, get_args, get_origin, get_type_hints

from .config import LLMConfig, ModelTier, load_llm_config

logger = logging.getLogger(__name__)

_DEFAULT_FALLBACK_MODELS: dict[str, str] = {
    "openai": "gpt-4o-mini",
    "anthropic": "claude-3-5-haiku-latest",
    "groq": "llama-3.1-8b-instant",
    "ollama": "llama3.1",
    "google": "gemini-3.5-flash-lite",
}


class LLMGatewayError(Exception):
    """Base exception raised by the LLM Gateway."""


class LLMValidationError(LLMGatewayError, ValueError):
    """Raised when an invalid prompt, model, or schema argument is supplied."""


class LLMConfigurationError(LLMGatewayError):
    """Raised when required credentials or provider packages are missing."""


class LLMProviderError(LLMGatewayError):
    """Raised when both the primary Gemini model and any fallback provider fail."""


class LLMStructuredOutputError(LLMGatewayError):
    """Raised when an LLM response cannot be parsed or validated against the requested schema."""


class _ResponseCache:
    """Thread-safe bounded LRU cache for LLM responses."""

    def __init__(self, max_size: int = 256) -> None:
        self._max_size = max(1, max_size)
        self._store: OrderedDict[str, Any] = OrderedDict()
        self._lock = threading.Lock()
        self.hits = 0
        self.misses = 0

    def get(self, key: str) -> tuple[bool, Any]:
        with self._lock:
            if key not in self._store:
                self.misses += 1
                return False, None
            self._store.move_to_end(key)
            self.hits += 1
            return True, self._store[key]

    def set(self, key: str, value: Any) -> None:
        with self._lock:
            if key in self._store:
                self._store.move_to_end(key)
            self._store[key] = value
            while len(self._store) > self._max_size:
                self._store.popitem(last=False)

    def clear(self) -> None:
        with self._lock:
            self._store.clear()
            self.hits = 0
            self.misses = 0

    def stats(self) -> dict[str, int]:
        with self._lock:
            return {
                "size": len(self._store),
                "max_size": self._max_size,
                "hits": self.hits,
                "misses": self.misses,
            }


def _is_pydantic_model(obj: Any) -> bool:
    return isinstance(obj, type) and hasattr(obj, "model_validate") and hasattr(obj, "model_fields")


def _schema_signature(schema: Any) -> str:
    if schema is None:
        return "none"
    if _is_pydantic_model(schema):
        fields = {name: repr(info.annotation) for name, info in schema.model_fields.items()}
        return f"pydantic:{schema.__module__}.{schema.__qualname__}:{json.dumps(fields, sort_keys=True)}"
    if dataclasses.is_dataclass(schema) and isinstance(schema, type):
        fields = {f.name: repr(f.type) for f in dataclasses.fields(schema)}
        return f"dataclass:{schema.__module__}.{schema.__qualname__}:{json.dumps(fields, sort_keys=True)}"
    if isinstance(schema, dict):
        return f"dict:{json.dumps(schema, sort_keys=True, default=str)}"
    return f"other:{repr(schema)}"


def _build_cache_key(
    *,
    operation: str,
    model_name: str,
    prompt: str,
    system_prompt: str | None,
    schema: Any,
    temperature: float,
    max_tokens: int | None,
    mock_mode: bool,
) -> str:
    payload = {
        "operation": operation,
        "model": model_name,
        "prompt": prompt,
        "system_prompt": system_prompt or "",
        "schema": _schema_signature(schema),
        "temperature": temperature,
        "max_tokens": max_tokens,
        "mock_mode": mock_mode,
    }
    encoded = json.dumps(payload, sort_keys=True, ensure_ascii=False).encode("utf-8")
    return hashlib.sha256(encoded).hexdigest()


def _clone_cached_value(value: Any) -> Any:
    if isinstance(value, (dict, list)):
        return copy.deepcopy(value)
    if hasattr(value, "model_copy"):
        return value.model_copy(deep=True)
    if dataclasses.is_dataclass(value) and not isinstance(value, type):
        return copy.deepcopy(value)
    return value


def _extract_text_content(response: Any) -> str:
    if isinstance(response, str):
        return response
    content = getattr(response, "content", response)
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        parts: list[str] = []
        for item in content:
            if isinstance(item, str):
                parts.append(item)
            elif isinstance(item, dict) and "text" in item:
                parts.append(str(item["text"]))
        return "\n".join(part for part in parts if part)
    return str(content)


def _strip_code_fences(raw: str) -> str:
    stripped = raw.strip()
    match = re.match(r"^```(?:json)?\s*(.*?)\s*```$", stripped, flags=re.DOTALL | re.IGNORECASE)
    return match.group(1).strip() if match else stripped


def _short_digest(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()[:8]


_STR_ANNOTATION_MAP: dict[str, Any] = {
    "str": str,
    "int": int,
    "float": float,
    "bool": bool,
    "list": list,
    "dict": dict,
}


def _mock_value_for_field(name: str, annotation: Any, seed_text: str) -> Any:
    """Synthesize deterministic, schema-valid values for mock structured responses."""
    if isinstance(annotation, str):
        cleaned = annotation.split("|")[0].strip()
        if cleaned.startswith("list["):
            inner = cleaned[5:-1].strip()
            return [_mock_value_for_field(f"{name}_item", _STR_ANNOTATION_MAP.get(inner, str), seed_text)]
        annotation = _STR_ANNOTATION_MAP.get(cleaned, str)

    lowered = name.lower()
    origin = get_origin(annotation)
    args = get_args(annotation)

    if origin is Union or origin is getattr(types, "UnionType", None):
        non_none = [arg for arg in args if arg is not type(None)]
        if non_none:
            return _mock_value_for_field(name, non_none[0], seed_text)
        return None

    if origin is Literal and args:
        return args[0]

    if origin in (list, tuple, set):
        elem_type = args[0] if args else str
        item = _mock_value_for_field(f"{name}_item", elem_type, seed_text)
        if origin is tuple:
            return (item,)
        return [item]

    if origin is dict:
        val_type = args[1] if len(args) > 1 else str
        return {"sample_key": _mock_value_for_field(f"{name}_value", val_type, seed_text)}

    if isinstance(annotation, type) and issubclass(annotation, Enum):
        members = list(annotation)
        if members:
            return members[0].value

    if _is_pydantic_model(annotation):
        return _build_mock_payload_for_model(annotation, seed_text)

    if dataclasses.is_dataclass(annotation) and isinstance(annotation, type):
        return _build_mock_payload_for_dataclass(annotation, seed_text)

    if annotation is bool:
        return False if any(tok in lowered for tok in ("error", "rejected", "blocked", "flag")) else True
    if annotation is int:
        if "count" in lowered or "qty" in lowered or "quantity" in lowered:
            return 10
        if "score" in lowered or "percent" in lowered:
            return 85
        return 1
    if annotation is float:
        if any(tok in lowered for tok in ("confidence", "score", "rate", "ratio")):
            return 0.92
        return 100.0

    # String or unknown fallback
    digest = _short_digest(f"{name}:{seed_text}")
    if "status" in lowered:
        return "approved"
    if "language" in lowered or "lang" in lowered:
        return "en"
    if "summary" in lowered or "explanation" in lowered or "reason" in lowered:
        return f"Deterministic mock {name} for request {digest}."
    return f"mock_{name}_{digest}"


def _build_mock_payload_for_model(model_cls: type[Any], seed_text: str) -> dict[str, Any]:
    payload: dict[str, Any] = {}
    for field_name, field_info in model_cls.model_fields.items():
        payload[field_name] = _mock_value_for_field(field_name, field_info.annotation, seed_text)
    return payload


def _build_mock_payload_for_dataclass(dc_cls: type[Any], seed_text: str) -> dict[str, Any]:
    try:
        hints = get_type_hints(dc_cls)
    except Exception:
        hints = {}
    payload: dict[str, Any] = {}
    for field_obj in dataclasses.fields(dc_cls):
        annotation = hints.get(field_obj.name, field_obj.type)
        payload[field_obj.name] = _mock_value_for_field(field_obj.name, annotation, seed_text)
    return payload


def _mock_value_for_json_schema(name: str, prop_schema: Any, seed_text: str) -> Any:
    if not isinstance(prop_schema, dict):
        return _mock_value_for_field(name, str, seed_text)
    if "enum" in prop_schema and prop_schema["enum"]:
        return prop_schema["enum"][0]

    schema_type = prop_schema.get("type")
    if isinstance(schema_type, list):
        non_null = [t for t in schema_type if t != "null"]
        schema_type = non_null[0] if non_null else "string"

    if schema_type == "boolean":
        return _mock_value_for_field(name, bool, seed_text)
    if schema_type == "integer":
        return _mock_value_for_field(name, int, seed_text)
    if schema_type == "number":
        return _mock_value_for_field(name, float, seed_text)
    if schema_type == "array":
        items_schema = prop_schema.get("items", {"type": "string"})
        return [_mock_value_for_json_schema(f"{name}_item", items_schema, seed_text)]
    if schema_type == "object":
        props = prop_schema.get("properties")
        if isinstance(props, dict) and props:
            return {
                sub_name: _mock_value_for_json_schema(sub_name, sub_schema, seed_text)
                for sub_name, sub_schema in props.items()
            }
        return {"key": _mock_value_for_field(name, str, seed_text)}
    if schema_type in ("string", None):
        if "properties" in prop_schema and isinstance(prop_schema["properties"], dict):
            return {
                sub_name: _mock_value_for_json_schema(sub_name, sub_schema, seed_text)
                for sub_name, sub_schema in prop_schema["properties"].items()
            }
        return _mock_value_for_field(name, str, seed_text)

    # Support shorthand mapping dicts like {"approved": "boolean", "reason": "string"}
    return _mock_value_for_field(name, str, seed_text)


def _build_mock_payload_for_dict_schema(schema: dict[str, Any], seed_text: str) -> dict[str, Any]:
    if "properties" in schema and isinstance(schema["properties"], dict):
        return {
            prop_name: _mock_value_for_json_schema(prop_name, prop_def, seed_text)
            for prop_name, prop_def in schema["properties"].items()
        }
    shorthand_types = {
        "string": str,
        "str": str,
        "integer": int,
        "int": int,
        "number": float,
        "float": float,
        "boolean": bool,
        "bool": bool,
    }
    payload: dict[str, Any] = {}
    for key, spec in schema.items():
        if isinstance(spec, dict):
            payload[key] = _mock_value_for_json_schema(key, spec, seed_text)
        elif isinstance(spec, str) and spec.lower() in shorthand_types:
            payload[key] = _mock_value_for_field(key, shorthand_types[spec.lower()], seed_text)
        elif isinstance(spec, type):
            payload[key] = _mock_value_for_field(key, spec, seed_text)
        else:
            payload[key] = _mock_value_for_field(key, str, seed_text)
    return payload


def _validate_structured_payload(data: Any, schema: Any) -> Any:
    if schema is None:
        if isinstance(data, dict):
            return data
        return {"result": data}

    if _is_pydantic_model(schema):
        if isinstance(data, schema):
            return data
        return schema.model_validate(data)

    if dataclasses.is_dataclass(schema) and isinstance(schema, type):
        if isinstance(data, schema):
            return data
        if not isinstance(data, dict):
            raise LLMStructuredOutputError(
                f"Expected JSON object for dataclass {schema.__name__}, got {type(data).__name__}."
            )
        kwargs: dict[str, Any] = {}
        try:
            hints = get_type_hints(schema)
        except Exception:
            hints = {}
        for field_obj in dataclasses.fields(schema):
            if field_obj.name in data:
                val = data[field_obj.name]
                ann = hints.get(field_obj.name, field_obj.type)
                if dataclasses.is_dataclass(ann) and isinstance(ann, type) and isinstance(val, dict):
                    val = _validate_structured_payload(val, ann)
                elif _is_pydantic_model(ann) and isinstance(val, dict):
                    val = ann.model_validate(val)
                kwargs[field_obj.name] = val
        return schema(**kwargs)

    if isinstance(schema, dict):
        if not isinstance(data, dict):
            raise LLMStructuredOutputError(
                f"Expected JSON object for dict schema, got {type(data).__name__}."
            )
        return data

    raise LLMValidationError(f"Unsupported structured output schema: {schema!r}")


class LLMGateway:
    """Gateway managing Gemini models, optional fallback providers, caching, and mock mode."""

    def __init__(
        self,
        config: LLMConfig | None = None,
        *,
        primary_client_factory: Callable[[str, float, int | None], Any] | None = None,
        fallback_client_factory: Callable[[float, int | None], Any] | None = None,
    ) -> None:
        self.config = config or load_llm_config()
        self._cache = _ResponseCache(max_size=self.config.cache_max_size)
        self._primary_client_factory = primary_client_factory
        self._fallback_client_factory = fallback_client_factory

    def clear_cache(self) -> None:
        """Clear all cached responses and reset cache counters."""
        self._cache.clear()

    def cache_stats(self) -> dict[str, int]:
        """Return cache size, hits, and misses."""
        return self._cache.stats()

    def _build_primary_chat_model(
        self,
        model_name: str,
        *,
        temperature: float,
        max_tokens: int | None,
    ) -> Any:
        if self._primary_client_factory is not None:
            return self._primary_client_factory(model_name, temperature, max_tokens)

        if not self.config.google_api_key:
            raise LLMConfigurationError(
                "GOOGLE_API_KEY (or GEMINI_API_KEY) is required when MOCK_MODE is disabled."
            )

        try:
            from langchain_google_genai import ChatGoogleGenerativeAI
        except ImportError as exc:
            raise LLMConfigurationError(
                "langchain-google-genai is not installed. Install it or enable MOCK_MODE=true."
            ) from exc

        kwargs: dict[str, Any] = {
            "model": model_name,
            "google_api_key": self.config.google_api_key,
            "temperature": temperature,
            "max_retries": self.config.max_retries,
            "timeout": self.config.timeout_seconds,
        }
        if max_tokens is not None:
            kwargs["max_output_tokens"] = max_tokens

        return ChatGoogleGenerativeAI(**kwargs)

    def _has_fallback_configured(self) -> bool:
        return self._fallback_client_factory is not None or bool(self.config.fallback_provider)

    def _build_fallback_chat_model(
        self,
        *,
        temperature: float,
        max_tokens: int | None,
    ) -> Any:
        if self._fallback_client_factory is not None:
            return self._fallback_client_factory(temperature, max_tokens)

        provider = (self.config.fallback_provider or "").strip().lower()
        if not provider:
            raise LLMConfigurationError("No fallback LLM provider is configured.")

        model_name = self.config.fallback_model or _DEFAULT_FALLBACK_MODELS.get(provider)
        if not model_name:
            raise LLMConfigurationError(
                f"LLM_FALLBACK_MODEL is required for fallback provider '{provider}'."
            )

        if provider == "google":
            api_key = self.config.fallback_api_key or self.config.google_api_key
            if not api_key:
                raise LLMConfigurationError("API key missing for fallback provider 'google'.")
            try:
                from langchain_google_genai import ChatGoogleGenerativeAI
            except ImportError as exc:
                raise LLMConfigurationError("langchain-google-genai is not installed.") from exc
            kwargs: dict[str, Any] = {
                "model": model_name,
                "google_api_key": api_key,
                "temperature": temperature,
                "max_retries": self.config.max_retries,
                "timeout": self.config.timeout_seconds,
            }
            if max_tokens is not None:
                kwargs["max_output_tokens"] = max_tokens
            return ChatGoogleGenerativeAI(**kwargs)

        if provider == "openai":
            if not self.config.fallback_api_key:
                raise LLMConfigurationError("API key missing for fallback provider 'openai'.")
            try:
                from langchain_openai import ChatOpenAI
            except ImportError as exc:
                raise LLMConfigurationError("langchain-openai is not installed.") from exc
            kwargs = {
                "model": model_name,
                "api_key": self.config.fallback_api_key,
                "temperature": temperature,
                "max_retries": self.config.max_retries,
                "timeout": self.config.timeout_seconds,
            }
            if max_tokens is not None:
                kwargs["max_tokens"] = max_tokens
            return ChatOpenAI(**kwargs)

        if provider == "anthropic":
            if not self.config.fallback_api_key:
                raise LLMConfigurationError("API key missing for fallback provider 'anthropic'.")
            try:
                from langchain_anthropic import ChatAnthropic
            except ImportError as exc:
                raise LLMConfigurationError("langchain-anthropic is not installed.") from exc
            kwargs = {
                "model": model_name,
                "api_key": self.config.fallback_api_key,
                "temperature": temperature,
                "max_retries": self.config.max_retries,
                "timeout": self.config.timeout_seconds,
            }
            if max_tokens is not None:
                kwargs["max_tokens"] = max_tokens
            return ChatAnthropic(**kwargs)

        if provider == "groq":
            if not self.config.fallback_api_key:
                raise LLMConfigurationError("API key missing for fallback provider 'groq'.")
            try:
                from langchain_groq import ChatGroq
            except ImportError as exc:
                raise LLMConfigurationError("langchain-groq is not installed.") from exc
            kwargs = {
                "model": model_name,
                "api_key": self.config.fallback_api_key,
                "temperature": temperature,
                "max_retries": self.config.max_retries,
                "timeout": self.config.timeout_seconds,
            }
            if max_tokens is not None:
                kwargs["max_tokens"] = max_tokens
            return ChatGroq(**kwargs)

        if provider == "ollama":
            try:
                from langchain_ollama import ChatOllama
            except ImportError as exc:
                raise LLMConfigurationError("langchain-ollama is not installed.") from exc
            return ChatOllama(model=model_name, temperature=temperature)

        raise LLMConfigurationError(f"Unsupported fallback provider: '{provider}'.")

    def _build_messages(self, prompt: str, system_prompt: str | None) -> list[tuple[str, str]]:
        messages: list[tuple[str, str]] = []
        if system_prompt and system_prompt.strip():
            messages.append(("system", system_prompt.strip()))
        messages.append(("human", prompt))
        return messages

    def _mock_text_response(
        self,
        *,
        prompt: str,
        system_prompt: str | None,
        model_name: str,
    ) -> str:
        digest = _short_digest(f"{model_name}|{system_prompt or ''}|{prompt}")
        snippet = " ".join(prompt.strip().split())[:120]
        if model_name == self.config.fast_model:
            return f"[mock:{model_name}:{digest}] Fast summary/check for: {snippet}"
        return f"[mock:{model_name}:{digest}] Response for: {snippet}"

    def _mock_structured_response(
        self,
        *,
        prompt: str,
        system_prompt: str | None,
        model_name: str,
        schema: Any,
    ) -> Any:
        seed = f"{model_name}|{system_prompt or ''}|{prompt}"
        digest = _short_digest(seed)

        if schema is None:
            raw_payload: dict[str, Any] = {
                "status": "mock_ok",
                "model": model_name,
                "summary": f"Deterministic mock structured output for request {digest}.",
                "digest": digest,
            }
        elif _is_pydantic_model(schema):
            raw_payload = _build_mock_payload_for_model(schema, seed)
        elif dataclasses.is_dataclass(schema) and isinstance(schema, type):
            raw_payload = _build_mock_payload_for_dataclass(schema, seed)
        elif isinstance(schema, dict):
            raw_payload = _build_mock_payload_for_dict_schema(schema, seed)
        else:
            raise LLMValidationError(f"Unsupported structured output schema: {schema!r}")

        # Exercise a strict JSON serialization round-trip so mock mode guarantees valid JSON.
        serialized = json.dumps(raw_payload, ensure_ascii=False)
        parsed = json.loads(serialized)
        return _validate_structured_payload(parsed, schema)

    def _invoke_with_fallback(
        self,
        *,
        model_name: str,
        messages: list[tuple[str, str]],
        temperature: float,
        max_tokens: int | None,
        schema: Any = None,
    ) -> Any:
        def _run_client(client: Any) -> Any:
            if schema is not None and hasattr(client, "with_structured_output"):
                structured_client = client.with_structured_output(schema)
                return structured_client.invoke(messages)
            return client.invoke(messages)

        primary_error: Exception | None = None
        try:
            primary_client = self._build_primary_chat_model(
                model_name,
                temperature=temperature,
                max_tokens=max_tokens,
            )
            return _run_client(primary_client)
        except Exception as exc:
            primary_error = exc
            if not self._has_fallback_configured():
                if isinstance(exc, LLMGatewayError):
                    raise
                raise LLMProviderError(
                    f"Primary LLM '{model_name}' failed: {exc}"
                ) from exc
            logger.warning(
                "Primary LLM '%s' failed (%s); attempting fallback provider '%s'.",
                model_name,
                exc,
                self.config.fallback_provider or "custom",
            )

        try:
            fallback_client = self._build_fallback_chat_model(
                temperature=temperature,
                max_tokens=max_tokens,
            )
            return _run_client(fallback_client)
        except Exception as fallback_exc:
            raise LLMProviderError(
                f"Primary LLM '{model_name}' failed ({primary_error}); "
                f"fallback provider also failed ({fallback_exc})."
            ) from fallback_exc

    def generate_text(
        self,
        prompt: str,
        *,
        system_prompt: str | None = None,
        model: str | ModelTier = ModelTier.MAIN,
        temperature: float | None = None,
        max_tokens: int | None = None,
        use_cache: bool = True,
    ) -> str:
        """Generate a text completion using Gemini (or deterministic mock mode)."""
        if not isinstance(prompt, str) or not prompt.strip():
            raise LLMValidationError("prompt must be a non-empty string.")

        try:
            model_name = self.config.resolve_model(model)
        except ValueError as exc:
            raise LLMValidationError(str(exc)) from exc

        eff_temp = self.config.temperature if temperature is None else temperature
        eff_max_tokens = self.config.max_tokens if max_tokens is None else max_tokens
        cache_active = self.config.cache_enabled and use_cache

        cache_key = _build_cache_key(
            operation="text",
            model_name=model_name,
            prompt=prompt,
            system_prompt=system_prompt,
            schema=None,
            temperature=eff_temp,
            max_tokens=eff_max_tokens,
            mock_mode=self.config.mock_mode,
        )
        if cache_active:
            hit, cached = self._cache.get(cache_key)
            if hit:
                return str(cached)

        if self.config.mock_mode:
            result = self._mock_text_response(
                prompt=prompt,
                system_prompt=system_prompt,
                model_name=model_name,
            )
        else:
            messages = self._build_messages(prompt, system_prompt)
            raw_response = self._invoke_with_fallback(
                model_name=model_name,
                messages=messages,
                temperature=eff_temp,
                max_tokens=eff_max_tokens,
            )
            result = _extract_text_content(raw_response)

        if cache_active:
            self._cache.set(cache_key, result)
        return result

    def generate_structured(
        self,
        prompt: str,
        schema: Any = None,
        *,
        system_prompt: str | None = None,
        model: str | ModelTier = ModelTier.MAIN,
        temperature: float | None = None,
        max_tokens: int | None = None,
        use_cache: bool = True,
    ) -> Any:
        """Generate a structured JSON/model response matching the given schema."""
        if not isinstance(prompt, str) or not prompt.strip():
            raise LLMValidationError("prompt must be a non-empty string.")

        try:
            model_name = self.config.resolve_model(model)
        except ValueError as exc:
            raise LLMValidationError(str(exc)) from exc

        eff_temp = self.config.temperature if temperature is None else temperature
        eff_max_tokens = self.config.max_tokens if max_tokens is None else max_tokens
        cache_active = self.config.cache_enabled and use_cache

        cache_key = _build_cache_key(
            operation="structured",
            model_name=model_name,
            prompt=prompt,
            system_prompt=system_prompt,
            schema=schema,
            temperature=eff_temp,
            max_tokens=eff_max_tokens,
            mock_mode=self.config.mock_mode,
        )
        if cache_active:
            hit, cached = self._cache.get(cache_key)
            if hit:
                return _clone_cached_value(cached)

        if self.config.mock_mode:
            validated = self._mock_structured_response(
                prompt=prompt,
                system_prompt=system_prompt,
                model_name=model_name,
                schema=schema,
            )
        else:
            json_instruction = "Return only valid JSON matching the requested schema."
            merged_system = (
                f"{system_prompt.strip()}\n\n{json_instruction}"
                if system_prompt and system_prompt.strip()
                else json_instruction
            )
            messages = self._build_messages(prompt, merged_system)
            structured_arg = schema if (_is_pydantic_model(schema) or isinstance(schema, dict)) else None
            raw_response = self._invoke_with_fallback(
                model_name=model_name,
                messages=messages,
                temperature=eff_temp,
                max_tokens=eff_max_tokens,
                schema=structured_arg,
            )
            if isinstance(raw_response, dict) or (
                schema is not None and isinstance(schema, type) and isinstance(raw_response, schema)
            ):
                parsed = raw_response
            else:
                text = _strip_code_fences(_extract_text_content(raw_response))
                try:
                    parsed = json.loads(text)
                except json.JSONDecodeError as exc:
                    raise LLMStructuredOutputError(
                        f"Model '{model_name}' did not return valid JSON: {exc}"
                    ) from exc

            try:
                validated = _validate_structured_payload(parsed, schema)
            except Exception as exc:
                if isinstance(exc, LLMGatewayError):
                    raise
                raise LLMStructuredOutputError(
                    f"Structured output failed schema validation: {exc}"
                ) from exc

        if cache_active:
            self._cache.set(cache_key, _clone_cached_value(validated))
        return _clone_cached_value(validated)


_gateway_lock = threading.Lock()
_default_gateway: LLMGateway | None = None


def get_llm_gateway(config: LLMConfig | None = None) -> LLMGateway:
    """Return a shared LLMGateway for the active config, rebuilding if env config changed."""
    global _default_gateway
    if config is not None:
        return LLMGateway(config=config)

    current_config = load_llm_config()
    with _gateway_lock:
        if _default_gateway is None or _default_gateway.config != current_config:
            _default_gateway = LLMGateway(config=current_config)
        return _default_gateway


def clear_llm_cache() -> None:
    """Clear the default gateway's response cache if initialized."""
    with _gateway_lock:
        if _default_gateway is not None:
            _default_gateway.clear_cache()


def generate_text(
    prompt: str,
    *,
    system_prompt: str | None = None,
    model: str | ModelTier = ModelTier.MAIN,
    temperature: float | None = None,
    max_tokens: int | None = None,
    use_cache: bool = True,
) -> str:
    """Module-level helper to generate text via the shared LLMGateway."""
    return get_llm_gateway().generate_text(
        prompt,
        system_prompt=system_prompt,
        model=model,
        temperature=temperature,
        max_tokens=max_tokens,
        use_cache=use_cache,
    )


def generate_structured(
    prompt: str,
    schema: Any = None,
    *,
    system_prompt: str | None = None,
    model: str | ModelTier = ModelTier.MAIN,
    temperature: float | None = None,
    max_tokens: int | None = None,
    use_cache: bool = True,
) -> Any:
    """Module-level helper to generate structured JSON/model output via the shared LLMGateway."""
    return get_llm_gateway().generate_structured(
        prompt,
        schema=schema,
        system_prompt=system_prompt,
        model=model,
        temperature=temperature,
        max_tokens=max_tokens,
        use_cache=use_cache,
    )
