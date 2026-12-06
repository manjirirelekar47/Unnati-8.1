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

_STOPWORDS: frozenset[str] = frozenset(
    {
        "a",
        "an",
        "and",
        "are",
        "as",
        "at",
        "be",
        "been",
        "by",
        "can",
        "could",
        "did",
        "do",
        "does",
        "explain",
        "for",
        "from",
        "get",
        "has",
        "have",
        "how",
        "i",
        "in",
        "into",
        "is",
        "it",
        "its",
        "me",
        "my",
        "of",
        "on",
        "or",
        "our",
        "please",
        "tell",
        "that",
        "the",
        "their",
        "them",
        "they",
        "this",
        "to",
        "unnati",
        "us",
        "was",
        "we",
        "were",
        "what",
        "whats",
        "when",
        "where",
        "which",
        "who",
        "whom",
        "whose",
        "why",
        "will",
        "with",
        "work",
        "works",
        "would",
        "you",
        "your",
        # Marathi / Hindi common grammar words
        "काय",
        "कसे",
        "कसा",
        "कशी",
        "कोण",
        "कुठे",
        "केव्हा",
        "का",
        "आहे",
        "आहेत",
        "नाही",
        "मध्ये",
        "वर",
        "चा",
        "ची",
        "चे",
        "ला",
        "आणि",
        "किंवा",
        "करावे",
        "कशी",
        "क्या",
        "कैसे",
        "कैसा",
        "कैसी",
        "कौन",
        "कहाँ",
        "कब",
        "क्यों",
        "है",
        "हैं",
        "था",
        "थी",
        "थे",
        "का",
        "की",
        "के",
        "में",
        "को",
        "से",
        "पर",
        "और",
        "या",
        "होता",
        "होती",
        "होते",
        "करें",
    }
)

# Cross-lingual and domain normalization hints so queries in English, Marathi,
# or Hindi match core SHG policy and workflow chunks reliably in offline/mock mode.
_SYNONYM_BRIDGES: dict[str, tuple[str, ...]] = {
    "quality": ("check", "inspection", "grade", "rework", "defect", "checker"),
    "check": ("quality", "inspection", "checklist", "grade", "checker"),
    "inspect": ("quality", "inspection", "checker", "grade"),
    "inspection": ("quality", "check", "checker", "grade", "defect"),
    "checker": ("quality", "inspection", "grade", "rework", "role"),
    "rework": ("defect", "repair", "reject", "quality", "grade"),
    "reject": ("rework", "defect", "quality"),
    "grade": ("quality", "accepted", "rework"),
    "payout": ("pay", "payment", "earning", "piece", "stepper", "dispute"),
    "pay": ("payout", "payment", "earning", "wage"),
    "payment": ("payout", "pay", "buyer", "dispute"),
    "earning": ("payout", "pay", "piece", "accepted"),
    "wage": ("minimum", "floor", "labour", "daily", "hourly"),
    "salary": ("wage", "minimum", "floor", "payout"),
    "cost": ("costing", "price", "markup", "margin", "material", "underpricing"),
    "costing": ("cost", "price", "markup", "margin", "underpricing"),
    "price": ("costing", "cost", "quote", "markup", "margin", "floor"),
    "quorum": ("approval", "majority", "consent", "silence", "yes", "vote"),
    "approval": ("quorum", "majority", "consent", "proposal", "yes", "leader"),
    "approv": ("quorum", "approval", "proposal", "yes", "leader"),
    "consent": ("quorum", "silence", "approval", "yes"),
    "silence": ("consent", "quorum", "approval"),
    "allocat": ("allocation", "fairness", "skill", "capacity", "material", "balance"),
    "allocation": ("fairness", "skill", "capacity", "balance", "material"),
    "material": ("stock", "allocation", "cost", "raw", "wastage"),
    "dispute": ("payout", "question", "correction", "48"),
    "offline": ("queue", "sync", "dexie", "idempotency", "saved"),
    "voice": ("audio", "transcript", "readback", "keypad", "intake"),
    "buyer": ("portal", "milestone", "paid", "payment", "spec"),
    "role": ("leader", "member", "checker"),
    "leader": ("role", "coordinator", "approval", "override"),
    "member": ("role", "work", "payout", "consent"),
    "पावती": ("receipt", "payout"),
    "पैसे": ("payout", "payment", "wage", "money"),
    "मोबदला": ("payout", "payment", "earning", "piece"),
    "वेतन": ("wage", "minimum", "floor", "salary"),
    "किमान": ("minimum", "floor"),
    "मजुरी": ("wage", "labour", "floor"),
    "न्यूनतम": ("minimum", "floor"),
    "मजदूरी": ("wage", "labour", "floor"),
    "भुगतान": ("payout", "payment"),
    "गुणवत्ता": ("quality", "inspection", "defect", "rework", "check"),
    "तपासणी": ("quality", "check", "inspection"),
    "जांच": ("quality", "check", "inspection"),
    "पुनर्काम": ("rework", "defect"),
    "रीवर्क": ("rework", "defect"),
    "ऑफलाइन": ("offline", "queue", "sync"),
    "आवाज": ("voice", "speak", "transcript"),
    "मंजुरी": ("approval", "quorum", "consent", "yes"),
    "स्वीकृति": ("approval", "quorum", "consent", "yes"),
    "कोरम": ("quorum", "approval", "majority"),
    "तक्रार": ("dispute", "payout"),
    "विवाद": ("dispute", "payout"),
    "वाटप": ("allocation", "capacity", "skill"),
    "बंटवारा": ("allocation", "capacity", "skill"),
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


def _normalize_ascii_stem(tok: str) -> str:
    """Apply lightweight suffix stripping for English nouns/verbs."""
    if not tok.isascii() or len(tok) <= 3:
        return tok
    for suffix in ("ings", "ing", "ers", "ies", "ied", "ed", "es", "s"):
        if tok.endswith(suffix) and len(tok) - len(suffix) >= 3:
            if suffix == "ies":
                return tok[:-3] + "y"
            if suffix == "ied":
                return tok[:-3] + "y"
            return tok[: -len(suffix)]
    return tok


def tokenize_for_search(text: str, *, include_synonyms: bool = True) -> list[str]:
    """Tokenize Unicode text (Latin + Devanagari), drop stopwords, and attach stems/bridges."""
    normalized = unicodedata.normalize("NFC", text).lower()
    raw_tokens = _WORD_RE.findall(normalized)
    tokens: list[str] = []
    for tok in raw_tokens:
        if tok in _STOPWORDS:
            continue
        stem = _normalize_ascii_stem(tok)
        tokens.append(tok)
        if stem != tok:
            tokens.append(stem)
        if include_synonyms:
            for key in (tok, stem):
                if key in _SYNONYM_BRIDGES:
                    tokens.extend(_SYNONYM_BRIDGES[key])
    # Fallback only if all words were stopwords (keep query non-empty only if non-grammar)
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
