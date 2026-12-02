"""Evaluation runner for multilingual SHG voice work-log extraction."""

from __future__ import annotations

import argparse
import json
import sys
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.llm import LLMGateway, get_llm_gateway
from app.voice import process_voice_intake

DEFAULT_DATASET_PATH = Path(__file__).resolve().parent / "dataset.json"
DEFAULT_REPORT_PATH = Path(__file__).resolve().parent / "report.json"


def _compute_metrics(rows: list[dict[str, Any]]) -> dict[str, Any]:
    total = len(rows)
    if total == 0:
        return {
            "total": 0,
            "task_accuracy": 0.0,
            "quantity_accuracy": 0.0,
            "exact_match_accuracy": 0.0,
        }
    task_ok = sum(1 for r in rows if r["task_match"])
    qty_ok = sum(1 for r in rows if r["quantity_match"])
    exact_ok = sum(1 for r in rows if r["exact_match"])
    return {
        "total": total,
        "task_correct": task_ok,
        "quantity_correct": qty_ok,
        "exact_matches": exact_ok,
        "task_accuracy": round(task_ok / total, 4),
        "quantity_accuracy": round(qty_ok / total, 4),
        "exact_match_accuracy": round(exact_ok / total, 4),
    }


def run_evaluation(
    *,
    dataset_path: Path | str = DEFAULT_DATASET_PATH,
    output_path: Path | str | None = DEFAULT_REPORT_PATH,
    gateway: LLMGateway | None = None,
) -> dict[str, Any]:
    """Run work-log extraction across dataset.json and save a JSON summary report."""
    ds_path = Path(dataset_path)
    samples = json.loads(ds_path.read_text(encoding="utf-8"))
    active_gateway = gateway or get_llm_gateway()

    results: list[dict[str, Any]] = []
    by_lang: dict[str, list[dict[str, Any]]] = defaultdict(list)

    for item in samples:
        extraction = process_voice_intake(
            transcript=item["transcript"],
            language=item["language"],
            gateway=active_gateway,
        )
        task_match = extraction.task_name == item["expected_task"]
        quantity_match = extraction.quantity_done == item["expected_quantity"]
        exact_match = task_match and quantity_match

        row = {
            "id": item["id"],
            "language": item["language"],
            "transcript": item["transcript"],
            "expected_task": item["expected_task"],
            "expected_quantity": item["expected_quantity"],
            "predicted_task": extraction.task_name,
            "predicted_quantity": extraction.quantity_done,
            "predicted_unit": extraction.unit,
            "needs_clarification": extraction.needs_clarification,
            "task_match": task_match,
            "quantity_match": quantity_match,
            "exact_match": exact_match,
        }
        results.append(row)
        by_lang[item["language"]].append(row)

    overall = _compute_metrics(results)
    report: dict[str, Any] = {
        "timestamp_utc": datetime.now(timezone.utc).isoformat(),
        "mock_mode": active_gateway.config.mock_mode,
        "dataset_path": str(ds_path),
        "summary": overall,
        "by_language": {lang: _compute_metrics(rows) for lang, rows in sorted(by_lang.items())},
        "results": results,
    }

    if output_path is not None:
        out_path = Path(output_path)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")

    return report


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Run UNNATI multilingual voice intake evaluation.")
    parser.add_argument("--dataset", type=Path, default=DEFAULT_DATASET_PATH)
    parser.add_argument("--output", type=Path, default=DEFAULT_REPORT_PATH)
    args = parser.parse_args(argv)

    report = run_evaluation(dataset_path=args.dataset, output_path=args.output)
    summary = report["summary"]
    print(
        f"Evaluated {summary['total']} samples (mock_mode={report['mock_mode']}): "
        f"task_accuracy={summary['task_accuracy']:.2%}, "
        f"quantity_accuracy={summary['quantity_accuracy']:.2%}, "
        f"exact_match_accuracy={summary['exact_match_accuracy']:.2%}"
    )
    print(f"Saved JSON summary report to: {args.output}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
