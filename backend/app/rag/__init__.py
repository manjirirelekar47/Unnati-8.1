"""UNNATI Retrieval-Augmented Generation (RAG) package."""

from .chunker import DocumentChunk, DocumentInput, chunk_document, count_tokens
from .embeddings import DEFAULT_EMBEDDING_DIM, cosine_similarity, embed_text, embed_text_local
from .pdf_extract import extract_pdf_text
from .retriever import (
    NOT_FOUND_MESSAGES,
    Citation,
    QualityChecklistItem,
    QualityChecklistResult,
    RetrievalResponse,
    answer_question_with_rag,
    build_quality_checklist_from_spec,
    retrieve_documents,
)
from .seed_docs import SEED_DOCUMENTS, build_seeded_rag_store
from .store import PGVECTOR_SCHEMA_SQL, InMemoryVectorStore, ScoredChunk, build_pgvector_search_query

__all__ = [
    "Citation",
    "DEFAULT_EMBEDDING_DIM",
    "DocumentChunk",
    "DocumentInput",
    "InMemoryVectorStore",
    "NOT_FOUND_MESSAGES",
    "PGVECTOR_SCHEMA_SQL",
    "QualityChecklistItem",
    "QualityChecklistResult",
    "RetrievalResponse",
    "SEED_DOCUMENTS",
    "ScoredChunk",
    "answer_question_with_rag",
    "build_pgvector_search_query",
    "build_quality_checklist_from_spec",
    "build_seeded_rag_store",
    "chunk_document",
    "cosine_similarity",
    "count_tokens",
    "embed_text",
    "embed_text_local",
    "extract_pdf_text",
    "retrieve_documents",
]
