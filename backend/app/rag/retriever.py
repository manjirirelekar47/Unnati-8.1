"""RAG retriever, cited group-rules Q&A, and buyer-spec-to-quality-checklist generator."""

from __future__ import annotations

import re
from dataclasses import dataclass

from app.llm import (
    LLMConfigurationError,
    LLMGateway,
    LLMGatewayError,
    ModelTier,
    get_llm_gateway,
)

from .embeddings import tokenize_for_search
from .seed_docs import build_seeded_rag_store
from .store import InMemoryVectorStore, ScoredChunk

NOT_FOUND_MESSAGES: dict[str, str] = {
    "en": "The answer is not in the documents.",
    "mr": "या प्रश्नाचे उत्तर उपलब्ध दस्तऐवजांमध्ये नाही.",
    "hi": "इस प्रश्न का उत्तर उपलब्ध दस्तावेज़ों में नहीं है।",
    "kn": "ಈ ಪ್ರಶ್ನೆಗೆ ಉತ್ತರ ಲಭ್ಯವಿರುವ ದಾಖಲೆಗಳಲ್ಲಿ ಇಲ್ಲ.",
}


@dataclass(frozen=True)
class Citation:
    """Source citation pointing back to the retrieved document chunk."""

    doc_id: str
    title: str
    doc_type: str
    section: str
    chunk_id: str
    score: float
    excerpt: str

    def to_dict(self) -> dict[str, object]:
        return {
            "doc_id": self.doc_id,
            "title": self.title,
            "doc_type": self.doc_type,
            "section": self.section,
            "chunk_id": self.chunk_id,
            "score": self.score,
            "excerpt": self.excerpt,
        }


@dataclass(frozen=True)
class RetrievalResponse:
    """Top-k retrieved chunks with similarity gate and citations."""

    query: str
    found: bool
    answer: str
    citations: tuple[Citation, ...]
    chunks: tuple[ScoredChunk, ...]

    def to_dict(self) -> dict[str, object]:
        return {
            "query": self.query,
            "found": self.found,
            "answer": self.answer,
            "citations": [c.to_dict() for c in self.citations],
        }


@dataclass(frozen=True)
class QualityChecklistItem:
    """Single actionable inspection check extracted from a buyer specification."""

    checkpoint_stage: str  # before_production | during_production | before_dispatch
    criterion: str
    source_doc_id: str
    source_section: str

    def to_dict(self) -> dict[str, object]:
        return {
            "checkpoint_stage": self.checkpoint_stage,
            "criterion": self.criterion,
            "source_doc_id": self.source_doc_id,
            "source_section": self.source_section,
        }


@dataclass(frozen=True)
class QualityChecklistResult:
    """Structured quality checklist grounded in buyer specification chunks."""

    query: str
    found: bool
    items: tuple[QualityChecklistItem, ...]
    citations: tuple[Citation, ...]
    message: str

    def to_dict(self) -> dict[str, object]:
        return {
            "query": self.query,
            "found": self.found,
            "items": [item.to_dict() for item in self.items],
            "citations": [c.to_dict() for c in self.citations],
            "message": self.message,
        }


def _to_citation(scored: ScoredChunk) -> Citation:
    snippet = " ".join(scored.chunk.text.split())
    if len(snippet) > 180:
        snippet = snippet[:177].rstrip() + "..."
    return Citation(
        doc_id=scored.chunk.doc_id,
        title=scored.chunk.title,
        doc_type=scored.chunk.doc_type,
        section=scored.chunk.section,
        chunk_id=scored.chunk.chunk_id,
        score=scored.score,
        excerpt=snippet,
    )


def retrieve_documents(
    query: str,
    *,
    store: InMemoryVectorStore | None = None,
    top_k: int = 4,
    min_score: float = 0.22,
    doc_type: str | None = None,
    language: str = "en",
) -> RetrievalResponse:
    """Retrieve top-4 relevant chunks passing threshold; refuse when nothing matches."""
    active_store = store or build_seeded_rag_store()
    matches = active_store.search(
        query,
        top_k=top_k,
        min_score=min_score,
        doc_type=doc_type,
    )
    lang = language if language in NOT_FOUND_MESSAGES else "en"
    if not matches:
        return RetrievalResponse(
            query=query,
            found=False,
            answer=NOT_FOUND_MESSAGES[lang],
            citations=(),
            chunks=(),
        )

    citations = tuple(_to_citation(m) for m in matches)
    return RetrievalResponse(
        query=query,
        found=True,
        answer="",
        citations=citations,
        chunks=tuple(matches),
    )


def _extract_best_sentences(
    query: str,
    matches: tuple[ScoredChunk, ...],
    max_sentences: int = 3,
) -> str:
    """Synthesize a clean, grounded multi-sentence answer from top retrieved chunks."""
    q_tokens = set(tokenize_for_search(query, include_synonyms=True))
    core_tokens = set(tokenize_for_search(query, include_synonyms=False))
    candidates: list[tuple[float, str, ScoredChunk]] = []

    for rank, scored in enumerate(matches):
        lines = [
            ln.strip()
            for ln in re.split(r"(?<=[.!?।])\s+|\n+", scored.chunk.text)
            if ln.strip() and not ln.strip().startswith("#")
        ]
        section_tokens = set(
            tokenize_for_search(
                f"{scored.chunk.title} {scored.chunk.section}",
                include_synonyms=False,
            )
        )
        section_overlap = len(core_tokens & section_tokens)
        for line_idx, line in enumerate(lines):
            line_tokens = set(tokenize_for_search(line, include_synonyms=False))
            core_overlap = len(core_tokens & line_tokens)
            syn_overlap = len((q_tokens - core_tokens) & line_tokens)
            score = (
                core_overlap * 2.0
                + syn_overlap * 0.9
                + section_overlap * 0.4
                + scored.score
                - (rank * 0.08)
                - (line_idx * 0.02)
            )
            candidates.append((score, line, scored))

    candidates.sort(key=lambda row: -row[0])
    chosen: list[str] = []
    seen: set[str] = set()
    for _, line, scored in candidates:
        if line in seen:
            continue
        seen.add(line)
        chosen.append(f"{line} [{scored.chunk.doc_id} · {scored.chunk.section}]")
        if len(chosen) >= max_sentences:
            break

    return " ".join(chosen)


def _synthesize_grounded_mock_answer(
    query: str,
    retrieval: RetrievalResponse,
) -> RetrievalResponse:
    grounded_answer = _extract_best_sentences(query, retrieval.chunks)
    if not grounded_answer:
        top_chunk = retrieval.chunks[0].chunk
        grounded_answer = f"{top_chunk.text} [{top_chunk.doc_id} · {top_chunk.section}]"
    return RetrievalResponse(
        query=query,
        found=True,
        answer=grounded_answer,
        citations=retrieval.citations,
        chunks=retrieval.chunks,
    )


def answer_question_with_rag(
    query: str,
    *,
    store: InMemoryVectorStore | None = None,
    top_k: int = 4,
    min_score: float = 0.22,
    doc_type: str | None = None,
    language: str = "en",
    gateway: LLMGateway | None = None,
) -> RetrievalResponse:
    """Answer group-rules / spec / wage / FAQ questions strictly from retrieved documents."""
    retrieval = retrieve_documents(
        query,
        store=store,
        top_k=top_k,
        min_score=min_score,
        doc_type=doc_type,
        language=language,
    )
    if not retrieval.found:
        return retrieval

    active_gateway = gateway or get_llm_gateway()
    if active_gateway.config.mock_mode or not active_gateway.config.google_api_key:
        return _synthesize_grounded_mock_answer(query, retrieval)

    context_blocks = "\n\n".join(
        f"[{m.chunk.doc_id} | {m.chunk.section}]\n{m.chunk.text}"
        for m in retrieval.chunks
    )
    system_prompt = (
        "You answer UNNATI SHG questions strictly from the provided <documents> context. "
        "Cite sources inline as [doc_id · section]. Never invent numbers or rules. "
        f"If the context does not answer the question, respond exactly with: {NOT_FOUND_MESSAGES['en']}"
    )
    user_prompt = f"Language: {language}\nQuestion: {query}\n\n<documents>\n{context_blocks}\n</documents>"
    try:
        response = active_gateway.generate_text(
            user_prompt,
            system_prompt=system_prompt,
            model=ModelTier.FAST,
        )
    except (LLMConfigurationError, LLMGatewayError):
        return _synthesize_grounded_mock_answer(query, retrieval)

    return RetrievalResponse(
        query=query,
        found=True,
        answer=response.text.strip(),
        citations=retrieval.citations,
        chunks=retrieval.chunks,
    )


def _infer_stage(section_name: str) -> str:
    lowered = section_name.lower()
    if "before production" in lowered:
        return "before_production"
    if "during production" in lowered:
        return "during_production"
    if "before dispatch" in lowered or "packaging" in lowered:
        return "before_dispatch"
    return "during_production"


def build_quality_checklist_from_spec(
    query: str,
    *,
    store: InMemoryVectorStore | None = None,
    min_score: float = 0.20,
) -> QualityChecklistResult:
    """Convert retrieved buyer specification chunks into a 3-stage quality checklist."""
    retrieval = retrieve_documents(
        query,
        store=store,
        top_k=4,
        min_score=min_score,
        doc_type="buyer_spec",
    )
    if not retrieval.found:
        return QualityChecklistResult(
            query=query,
            found=False,
            items=(),
            citations=(),
            message=NOT_FOUND_MESSAGES["en"],
        )

    items: list[QualityChecklistItem] = []
    for scored in retrieval.chunks:
        stage = _infer_stage(scored.chunk.section)
        for line in scored.chunk.text.splitlines():
            clean = line.strip()
            if not clean or clean.startswith("#"):
                continue
            if ":" in clean or len(clean) >= 20:
                items.append(
                    QualityChecklistItem(
                        checkpoint_stage=stage,
                        criterion=clean,
                        source_doc_id=scored.chunk.doc_id,
                        source_section=scored.chunk.section,
                    )
                )

    return QualityChecklistResult(
        query=query,
        found=True,
        items=tuple(items),
        citations=retrieval.citations,
        message=f"Generated {len(items)} quality checklist items from {len(retrieval.citations)} spec chunks.",
    )
