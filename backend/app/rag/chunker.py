"""Token-aware text chunker (400-600 token window with overlap) for UNNATI RAG."""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Mapping

_TOKEN_RE = re.compile(r"\S+")


@dataclass(frozen=True)
class DocumentInput:
    """Source document submitted for RAG ingestion."""

    doc_id: str
    title: str
    doc_type: str  # buyer_spec | group_rules | wage_notification | faq
    content: str
    language: str = "en"
    metadata: Mapping[str, str] = field(default_factory=dict)


@dataclass(frozen=True)
class DocumentChunk:
    """Indexed document chunk ready for embedding and retrieval."""

    chunk_id: str
    doc_id: str
    title: str
    doc_type: str
    language: str
    chunk_index: int
    section: str
    text: str
    token_count: int
    metadata: Mapping[str, str] = field(default_factory=dict)

    def to_dict(self) -> dict[str, object]:
        return {
            "chunk_id": self.chunk_id,
            "doc_id": self.doc_id,
            "title": self.title,
            "doc_type": self.doc_type,
            "language": self.language,
            "chunk_index": self.chunk_index,
            "section": self.section,
            "text": self.text,
            "token_count": self.token_count,
            "metadata": dict(self.metadata),
        }


def count_tokens(text: str) -> int:
    """Approximate token count using whitespace-delimited words/sub-units."""
    if not text or not text.strip():
        return 0
    return len(_TOKEN_RE.findall(text))


def _split_into_sections(text: str) -> list[tuple[str, str]]:
    """Split markdown/plain text into (section_heading, section_body) blocks."""
    lines = text.splitlines()
    sections: list[tuple[str, list[str]]] = []
    current_heading = "Overview"
    current_lines: list[str] = []

    for line in lines:
        stripped = line.strip()
        if stripped.startswith("#"):
            if current_lines and any(ln.strip() for ln in current_lines):
                sections.append((current_heading, current_lines))
            current_heading = stripped.lstrip("#").strip() or "Section"
            current_lines = [stripped]
        else:
            current_lines.append(line)

    if current_lines and any(ln.strip() for ln in current_lines):
        sections.append((current_heading, current_lines))

    return [(heading, "\n".join(body).strip()) for heading, body in sections if "\n".join(body).strip()]


def chunk_document(
    doc: DocumentInput,
    *,
    target_tokens: int = 450,
    max_tokens: int = 600,
    overlap_tokens: int = 75,
) -> list[DocumentChunk]:
    """Chunk a document into 400-600 token windows with overlap while keeping sections intact when smaller."""
    if not doc.doc_id.strip():
        raise ValueError("doc_id must not be empty.")
    if not doc.content or not doc.content.strip():
        raise ValueError(f"Document {doc.doc_id!r} content must not be empty.")
    if target_tokens <= 0 or max_tokens < target_tokens:
        raise ValueError("Require 0 < target_tokens <= max_tokens.")
    if overlap_tokens < 0 or overlap_tokens >= target_tokens:
        raise ValueError("overlap_tokens must satisfy 0 <= overlap_tokens < target_tokens.")

    sections = _split_into_sections(doc.content)
    chunks: list[DocumentChunk] = []
    chunk_idx = 0

    for section_title, section_text in sections:
        words = _TOKEN_RE.findall(section_text)
        if not words:
            continue

        if len(words) <= max_tokens:
            chunks.append(
                DocumentChunk(
                    chunk_id=f"{doc.doc_id}::chunk_{chunk_idx}",
                    doc_id=doc.doc_id,
                    title=doc.title,
                    doc_type=doc.doc_type,
                    language=doc.language,
                    chunk_index=chunk_idx,
                    section=section_title,
                    text=section_text,
                    token_count=len(words),
                    metadata=doc.metadata,
                )
            )
            chunk_idx += 1
            continue

        step = max(1, target_tokens - overlap_tokens)
        start = 0
        while start < len(words):
            end = min(len(words), start + target_tokens)
            window_words = words[start:end]
            chunk_text = " ".join(window_words)
            chunks.append(
                DocumentChunk(
                    chunk_id=f"{doc.doc_id}::chunk_{chunk_idx}",
                    doc_id=doc.doc_id,
                    title=doc.title,
                    doc_type=doc.doc_type,
                    language=doc.language,
                    chunk_index=chunk_idx,
                    section=section_title,
                    text=chunk_text,
                    token_count=len(window_words),
                    metadata=doc.metadata,
                )
            )
            chunk_idx += 1
            if end >= len(words):
                break
            start += step

    return chunks
