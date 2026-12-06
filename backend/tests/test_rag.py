"""Unit and 15-pair retrieval evaluation tests for UNNATI RAG pipeline."""

from __future__ import annotations

import json
import sys
from pathlib import Path

import pytest

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.rag import (
    NOT_FOUND_MESSAGES,
    PGVECTOR_SCHEMA_SQL,
    DocumentInput,
    InMemoryVectorStore,
    answer_question_with_rag,
    build_pgvector_search_query,
    build_quality_checklist_from_spec,
    build_seeded_rag_store,
    chunk_document,
    retrieve_documents,
)
from app.rag.eval_rag import DEFAULT_RAG_DATASET_PATH, run_rag_evaluation


def test_chunker_creates_overlapping_400_to_600_token_chunks() -> None:
    long_text = " ".join(f"cotton_bag_spec_token_{i}" for i in range(1100))
    doc = DocumentInput(
        doc_id="long-doc",
        title="Long Spec",
        doc_type="buyer_spec",
        content=long_text,
    )
    chunks = chunk_document(doc, target_tokens=450, max_tokens=600, overlap_tokens=75)
    assert len(chunks) == 3
    assert all(chunk.token_count <= 600 for chunk in chunks)
    # Overlap check: end of chunk 0 overlaps start of chunk 1.
    c0_tail = chunks[0].text.split()[-10:]
    c1_head = chunks[1].text.split()[:85]
    assert all(tok in c1_head for tok in c0_tail)


def test_rag_refuses_when_nothing_passes_threshold() -> None:
    store = build_seeded_rag_store(mock_mode=True)
    res = answer_question_with_rag(
        "What is the blockchain consensus algorithm for quantum satellites?",
        store=store,
        min_score=0.25,
    )
    assert res.found is False
    assert res.answer == NOT_FOUND_MESSAGES["en"]
    assert res.citations == ()

    mr_res = retrieve_documents(
        "quantum spacecraft launchpad schedule",
        store=store,
        min_score=0.25,
        language="mr",
    )
    assert mr_res.found is False
    assert mr_res.answer == NOT_FOUND_MESSAGES["mr"]


def test_rag_quality_checklist_extraction_from_buyer_spec() -> None:
    store = build_seeded_rag_store(mock_mode=True)
    checklist = build_quality_checklist_from_spec(
        "Cotton tote bags fabric GSM, stitching density, strap pull test, packaging",
        store=store,
    )
    assert checklist.found is True
    assert len(checklist.items) >= 6
    stages = {item.checkpoint_stage for item in checklist.items}
    assert {"before_production", "during_production", "before_dispatch"} <= stages
    assert all(c.doc_id == "doc_buyer_spec_cotton_bags" for c in checklist.citations)


def test_pgvector_schema_and_query_builder() -> None:
    assert "USING hnsw" in PGVECTOR_SCHEMA_SQL
    assert "vector_cosine_ops" in PGVECTOR_SCHEMA_SQL

    store = InMemoryVectorStore(mock_mode=True)
    store.ingest_document(
        DocumentInput(
            doc_id="custom",
            title="Custom",
            doc_type="group_rules",
            content="All members approve payouts by YES 1.",
        )
    )
    assert store.document_count == 1
    assert store.chunk_count == 1

    sql, params = build_pgvector_search_query(embedding=[0.1, 0.2, 0.3], top_k=4, doc_type="group_rules")
    assert "ORDER BY embedding <=> %(embedding)s::vector" in sql
    assert params["top_k"] == 4
    assert params["doc_type"] == "group_rules"


def test_rag_15_pair_evaluation_harness(tmp_path: Path) -> None:
    dataset = json.loads(DEFAULT_RAG_DATASET_PATH.read_text(encoding="utf-8"))
    assert len(dataset) == 15

    report_path = tmp_path / "rag_eval_report.json"
    report = run_rag_evaluation(output_path=report_path)
    assert report_path.exists()
    summary = report["summary"]
    assert summary["total"] == 15
    assert summary["citation_rate"] == 1.0
    assert summary["hit_rate"] >= 0.9
    assert summary["keyword_match_rate"] >= 0.85


def test_rag_natural_unnati_questions_succeed_in_mock_mode() -> None:
    store = build_seeded_rag_store(mock_mode=True)
    for query in (
        "what is quality check",
        "how do payouts work",
        "what is rework",
        "what is quorum",
        "who approves orders",
        "how does offline queue work",
        "what is the buyer portal",
    ):
        res = answer_question_with_rag(query, store=store, language="en")
        assert res.found is True, f"Expected grounded answer for: {query}"
        assert len(res.citations) >= 1
        assert res.answer and res.answer != NOT_FOUND_MESSAGES["en"]

    for off_topic in ("what is the weather forecast today", "who won the cricket match"):
        res = answer_question_with_rag(off_topic, store=store, language="en")
        assert res.found is False
        assert res.answer == NOT_FOUND_MESSAGES["en"]
        assert res.citations == ()
