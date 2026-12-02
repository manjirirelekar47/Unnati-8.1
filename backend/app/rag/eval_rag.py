"""15-pair retrieval & citation evaluation runner for the UNNATI RAG pipeline."""

from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

BACKEND_DIR = Path(__file__).resolve().parents[2]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.rag.retriever import answer_question_with_rag
from app.rag.seed_docs import build_seeded_rag_store

DEFAULT_RAG_DATASET_PATH = Path(__file__).resolve().parent / "eval_dataset.json"
DEFAULT_RAG_REPORT_PATH = Path(__file__).resolve().parent / "eval_report.json"


def run_rag_evaluation(
    *,
    dataset_path: Path | str = DEFAULT_RAG_DATASET_PATH,
    output_path: Path | str | None = DEFAULT_RAG_REPORT_PATH,
    top_k: int = 4,
    min_score: float = 0.22,
) -> dict[str, Any]:
    """Evaluate top-k hit rate, citation coverage, and keyword grounding across 15 Q&A pairs."""
    ds_path = Path(dataset_path)
    pairs = json.loads(ds_path.read_text(encoding="utf-8"))
    store = build_seeded_rag_store(mock_mode=True)

    rows: list[dict[str, Any]] = []
    doc_hits = 0
    citation_hits = 0
    keyword_hits = 0

    for item in pairs:
        response = answer_question_with_rag(
            item["query"],
            store=store,
            top_k=top_k,
            min_score=min_score,
            language=item.get("language", "en"),
        )
        retrieved_doc_ids = [c.doc_id for c in response.citations]
        doc_hit = response.found and item["expected_doc_id"] in retrieved_doc_ids
        has_citations = len(response.citations) > 0

        combined_text = (
            response.answer + " " + " ".join(c.excerpt for c in response.citations)
        ).lower()
        kw_hit = all(kw.lower() in combined_text for kw in item.get("expected_keywords", []))

        if doc_hit:
            doc_hits += 1
        if has_citations:
            citation_hits += 1
        if kw_hit:
            keyword_hits += 1

        rows.append(
            {
                "id": item["id"],
                "category": item.get("category", ""),
                "query": item["query"],
                "expected_doc_id": item["expected_doc_id"],
                "retrieved_doc_ids": retrieved_doc_ids,
                "doc_hit": doc_hit,
                "has_citations": has_citations,
                "keyword_hit": kw_hit,
                "top_score": response.citations[0].score if response.citations else 0.0,
                "answer": response.answer,
            }
        )

    total = len(pairs)
    report: dict[str, Any] = {
        "timestamp_utc": datetime.now(timezone.utc).isoformat(),
        "dataset_path": str(ds_path),
        "summary": {
            "total": total,
            "doc_hits": doc_hits,
            "citation_hits": citation_hits,
            "keyword_hits": keyword_hits,
            "hit_rate": round(doc_hits / total, 4) if total else 0.0,
            "citation_rate": round(citation_hits / total, 4) if total else 0.0,
            "keyword_match_rate": round(keyword_hits / total, 4) if total else 0.0,
        },
        "results": rows,
    }

    if output_path is not None:
        out_path = Path(output_path)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")

    return report


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Run UNNATI 15-pair RAG retrieval evaluation.")
    parser.add_argument("--dataset", type=Path, default=DEFAULT_RAG_DATASET_PATH)
    parser.add_argument("--output", type=Path, default=DEFAULT_RAG_REPORT_PATH)
    args = parser.parse_args(argv)

    report = run_rag_evaluation(dataset_path=args.dataset, output_path=args.output)
    s = report["summary"]
    print(
        f"Evaluated {s['total']} RAG pairs: hit_rate={s['hit_rate']:.2%}, "
        f"citation_rate={s['citation_rate']:.2%}, keyword_match_rate={s['keyword_match_rate']:.2%}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
