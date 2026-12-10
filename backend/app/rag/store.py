"""Vector store abstraction (in-memory hybrid store + pgvector HNSW SQL helpers)."""

from __future__ import annotations

import math
from collections import Counter
from dataclasses import dataclass
from typing import Iterable, Sequence

from .chunker import DocumentChunk, DocumentInput, chunk_document
from .embeddings import DEFAULT_EMBEDDING_DIM, cosine_similarity, embed_text, tokenize_for_search

PGVECTOR_SCHEMA_SQL = """
-- Enable pgvector extension in Supabase PostgreSQL
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS documents (
    doc_id TEXT PRIMARY KEY,
    group_id UUID NULL,
    title TEXT NOT NULL,
    doc_type TEXT NOT NULL,
    language TEXT NOT NULL DEFAULT 'en',
    source_uri TEXT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS chunks (
    chunk_id TEXT PRIMARY KEY,
    doc_id TEXT NOT NULL REFERENCES documents(doc_id) ON DELETE CASCADE,
    doc_type TEXT NOT NULL,
    language TEXT NOT NULL DEFAULT 'en',
    chunk_index INTEGER NOT NULL,
    section TEXT NOT NULL,
    content TEXT NOT NULL,
    token_count INTEGER NOT NULL,
    embedding vector(256) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_chunks_embedding_hnsw
    ON chunks USING hnsw (embedding vector_cosine_ops)
    WITH (m = 16, ef_construction = 64);
""".strip()


@dataclass(frozen=True)
class StoredChunk:
    """Chunk paired with its embedding vector and search tokens."""

    chunk: DocumentChunk
    embedding: tuple[float, ...]
    tokens: tuple[str, ...]


@dataclass(frozen=True)
class ScoredChunk:
    """Search match with hybrid vector + lexical relevance score."""

    chunk: DocumentChunk
    score: float
    vector_score: float
    lexical_score: float


class InMemoryVectorStore:
    """Deterministic in-memory vector + lexical store for testing, evals, and mock mode."""

    def __init__(self, *, dim: int = DEFAULT_EMBEDDING_DIM, mock_mode: bool = True) -> None:
        self.dim = dim
        self.mock_mode = mock_mode
        self._documents: dict[str, DocumentInput] = {}
        self._chunks: dict[str, StoredChunk] = {}

    @property
    def document_count(self) -> int:
        return len(self._documents)

    @property
    def chunk_count(self) -> int:
        return len(self._chunks)

    def ingest_document(
        self,
        doc: DocumentInput,
        *,
        target_tokens: int = 450,
        max_tokens: int = 600,
        overlap_tokens: int = 75,
    ) -> list[DocumentChunk]:
        """Chunk, embed, and store a document (replaces any prior chunks for doc_id)."""
        self.delete_document(doc.doc_id)
        self._documents[doc.doc_id] = doc
        chunks = chunk_document(
            doc,
            target_tokens=target_tokens,
            max_tokens=max_tokens,
            overlap_tokens=overlap_tokens,
        )
        for chunk in chunks:
            embed_input = f"{chunk.title}\n{chunk.section}\n{chunk.text}"
            vector = embed_text(embed_input, dim=self.dim, mock_mode=self.mock_mode)
            tokens = tokenize_for_search(embed_input, include_synonyms=False)
            self._chunks[chunk.chunk_id] = StoredChunk(
                chunk=chunk,
                embedding=tuple(vector),
                tokens=tuple(tokens),
            )
        return chunks

    def ingest_many(self, docs: Iterable[DocumentInput]) -> int:
        total = 0
        for doc in docs:
            total += len(self.ingest_document(doc))
        return total

    def delete_document(self, doc_id: str) -> None:
        self._documents.pop(doc_id, None)
        to_remove = [cid for cid, sc in self._chunks.items() if sc.chunk.doc_id == doc_id]
        for cid in to_remove:
            del self._chunks[cid]

    def list_documents(self) -> list[DocumentInput]:
        return list(self._documents.values())

    def search(
        self,
        query: str,
        *,
        top_k: int = 4,
        min_score: float = 0.22,
        doc_type: str | None = None,
        language: str | None = None,
    ) -> list[ScoredChunk]:
        """Retrieve top-k chunks passing the similarity threshold."""
        if not query or not query.strip():
            return []
        if top_k <= 0:
            raise ValueError("top_k must be positive.")

        candidates = [
            sc
            for sc in self._chunks.values()
            if (doc_type is None or sc.chunk.doc_type == doc_type)
            and (language is None or sc.chunk.language == language)
        ]
        if not candidates:
            return []

        query_vec = embed_text(query, dim=self.dim, mock_mode=self.mock_mode)
        core_query_tokens = tokenize_for_search(query, include_synonyms=False)
        expanded_query_tokens = tokenize_for_search(query, include_synonyms=True)
        core_set = set(core_query_tokens)
        expanded_set = set(expanded_query_tokens)
        if not core_set:
            return []

        # Compute IDF across active chunks to keep lexical overlap accurate on domain terms.
        total_docs = len(candidates)
        df_counts: Counter[str] = Counter()
        for sc in candidates:
            for tok in set(sc.tokens):
                df_counts[tok] += 1

        max_core_idf = sum(
            math.log((total_docs + 1.0) / (df_counts.get(tok, 0) + 1.0)) + 1.0
            for tok in core_set
        ) or 1.0

        scored: list[ScoredChunk] = []
        for sc in candidates:
            vec_sim = max(0.0, cosine_similarity(query_vec, sc.embedding))

            chunk_token_set = set(sc.tokens)
            core_matches = core_set & chunk_token_set
            synonym_matches = (expanded_set - core_set) & chunk_token_set

            # Require direct or synonym lexical grounding for short/natural queries unless
            # dense vector similarity is independently strong.
            if not core_matches and not synonym_matches and vec_sim < 0.45:
                continue

            core_idf = sum(
                math.log((total_docs + 1.0) / (df_counts.get(tok, 0) + 1.0)) + 1.0
                for tok in core_matches
            )
            syn_idf = sum(
                (math.log((total_docs + 1.0) / (df_counts.get(tok, 0) + 1.0)) + 1.0) * 0.45
                for tok in synonym_matches
            )
            lex_sim = min(1.0, (core_idf + syn_idf) / max_core_idf)
            # Guard against 3+ word off-topic queries triggering on a single accidental homonym
            # (e.g., "cricket match" hitting "skill match", or "launchpad schedule" hitting "wage schedule").
            if len(core_set) >= 3 and len(core_matches) <= 1 and not synonym_matches:
                lex_sim *= 0.6

            heading_tokens = set(
                tokenize_for_search(f"{sc.chunk.title} {sc.chunk.section}", include_synonyms=False)
            )
            heading_matches = core_set & heading_tokens
            coverage = (len(core_matches) + 0.5 * len(synonym_matches)) / len(core_set)
            heading_bonus = (
                0.08 * min(1.0, len(heading_matches) / max(1, len(core_set) * 0.5))
                if heading_matches and (len(core_matches) >= 2 or coverage >= 0.5)
                else 0.0
            )

            # Combined similarity score (weighted towards domain/synonym precision + dense features).
            combined = round(min(1.0, 0.35 * vec_sim + 0.65 * lex_sim + heading_bonus), 4)
            if combined >= min_score:
                scored.append(
                    ScoredChunk(
                        chunk=sc.chunk,
                        score=combined,
                        vector_score=round(vec_sim, 4),
                        lexical_score=round(lex_sim, 4),
                    )
                )

        scored.sort(key=lambda item: (-item.score, item.chunk.doc_id, item.chunk.chunk_index))
        return scored[:top_k]


def build_pgvector_search_query(
    *,
    embedding: Sequence[float],
    top_k: int = 4,
    min_score: float = 0.22,
    doc_type: str | None = None,
) -> tuple[str, dict[str, object]]:
    """Build parameterized pgvector cosine similarity SQL query for Supabase deployment."""
    vector_literal = "[" + ",".join(f"{v:.6f}" for v in embedding) + "]"
    filters = ["1 - (embedding <=> %(embedding)s::vector) >= %(min_score)s"]
    params: dict[str, object] = {
        "embedding": vector_literal,
        "min_score": min_score,
        "top_k": top_k,
    }
    if doc_type:
        filters.append("doc_type = %(doc_type)s")
        params["doc_type"] = doc_type

    where_clause = " AND ".join(filters)
    sql = f"""
        SELECT chunk_id, doc_id, doc_type, language, chunk_index, section, content, token_count,
               1 - (embedding <=> %(embedding)s::vector) AS similarity
        FROM chunks
        WHERE {where_clause}
        ORDER BY embedding <=> %(embedding)s::vector
        LIMIT %(top_k)s;
    """.strip()
    return sql, params
