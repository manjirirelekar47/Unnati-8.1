"""Deterministic local embeddings + optional Gemini embedding adapter."""

from __future__ import annotations

import hashlib
import math
import os
import re
import unicodedata
from typing import Sequence

DEFAULT_EMBEDDING_DIM = 256

_WORD_RE = re.compile(r"[\w\u0900-\u097F]+", re.UNICODE)

# Cross-lingual normalization hints for Marathi/Hindi -> English core SHG terms
# so queries in Marathi/Hindi or English match domain chunks reliably in offline mode.
_SYNONYM_BRIDGES: dict[str, tuple[str, ...]] = {
    "पावती": ("receipt", "payout"),
    "पैसे": ("payout", "payment", "wage", "money"),
    "वेतन": ("wage", "minimum", "floor", "salary"),
    "किमान": ("minimum", "floor"),
    "मजुरी": ("wage", "labour", "floor"),
    "न्यूनतम": ("minimum", "floor"),
    "मजदूरी": ("wage", "labour", "floor"),
    "भुगतान": ("payout", "payment"),
    "गुणवत्ता": ("quality", "inspection", "defect", "rework"),
    "पुनर्काम": ("rework", "defect"),
    "ऑफलाइन": ("offline", "queue", "sync"),
    "आवाज": ("voice", "speak", "transcript"),
    "होय": ("yes", "approval", "quorum"),
    "नाही": ("no", "reject", "approval"),
    "हां": ("yes", "approval", "quorum"),
    "नहीं": ("no", "reject", "approval"),
    "पिशवी": ("bag", "bags", "tote", "cotton"),
    "पिशव्या": ("bag", "bags", "tote", "cotton"),
    "थैला": ("bag", "bags", "tote", "cotton"),
    "थैले": ("bag", "bags", "tote", "cotton"),
    "टाके": ("stitch", "stitching", "seam"),
    "सिलाई": ("stitch", "stitching", "seam"),
}


def tokenize_for_search(text: str) -> list[str]:
    """Tokenize Unicode text (Latin + Devanagari) and attach bilingual bridge terms."""
    normalized = unicodedata.normalize("NFC", text).lower()
    raw_tokens = _WORD_RE.findall(normalized)
    tokens: list[str] = []
    for tok in raw_tokens:
        tokens.append(tok)
        if tok in _SYNONYM_BRIDGES:
            tokens.extend(_SYNONYM_BRIDGES[tok])
    return tokens


def embed_text_local(text: str, *, dim: int = DEFAULT_EMBEDDING_DIM) -> list[float]:
    """Produce a deterministic L2-normalized dense vector using hashed word + 3-gram features."""
    if dim <= 0:
        raise ValueError("Embedding dimension must be positive.")

    vec = [0.0] * dim
    tokens = tokenize_for_search(text)
    if not tokens:
        return vec

    for tok in tokens:
        idx = int.from_bytes(hashlib.blake2b(tok.encode("utf-8"), digest_size=4).digest(), "big") % dim
        sign = 1.0 if (hashlib.md5(tok.encode("utf-8")).digest()[0] % 2 == 0) else -1.0
        vec[idx] += sign * 2.0

        # Add character 3-grams for morphological tolerance across inflections.
        if len(tok) >= 3:
            padded = f"^{tok}$"
            for i in range(len(padded) - 2):
                gram = padded[i : i + 3]
                g_idx = int.from_bytes(hashlib.blake2b(gram.encode("utf-8"), digest_size=4).digest(), "big") % dim
                vec[g_idx] += 0.5

    norm = math.sqrt(sum(v * v for v in vec))
    if norm == 0.0:
        return vec
    return [round(v / norm, 6) for v in vec]


def cosine_similarity(a: Sequence[float], b: Sequence[float]) -> float:
    """Compute cosine similarity between two equal-length vectors."""
    if len(a) != len(b):
        raise ValueError(f"Vector dimensions do not match: {len(a)} vs {len(b)}.")
    dot = sum(x * y for x, y in zip(a, b))
    norm_a = math.sqrt(sum(x * x for x in a))
    norm_b = math.sqrt(sum(y * y for y in b))
    if norm_a == 0.0 or norm_b == 0.0:
        return 0.0
    return max(-1.0, min(1.0, dot / (norm_a * norm_b)))


def embed_text(text: str, *, dim: int = DEFAULT_EMBEDDING_DIM, mock_mode: bool | None = None) -> list[float]:
    """Embed text using deterministic local vectors in mock mode or Gemini embeddings when live."""
    use_mock = (
        mock_mode
        if mock_mode is not None
        else (os.environ.get("MOCK_MODE", "true").strip().lower() not in {"0", "false", "no"})
    )
    if use_mock or not (os.environ.get("GOOGLE_API_KEY") or os.environ.get("GEMINI_API_KEY")):
        return embed_text_local(text, dim=dim)

    try:
        from langchain_google_genai import GoogleGenerativeAIEmbeddings

        api_key = os.environ.get("GOOGLE_API_KEY") or os.environ.get("GEMINI_API_KEY")
        embedder = GoogleGenerativeAIEmbeddings(
            model="models/text-embedding-004",
            google_api_key=api_key,
        )
        return list(embedder.embed_query(text))
    except Exception:
        return embed_text_local(text, dim=dim)
