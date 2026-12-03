"""Integration tests for UNNATI FastAPI endpoints, SQLite persistence, auth, and audit trail."""

from __future__ import annotations

import base64
import json
import uuid

import pytest
from fastapi.testclient import TestClient

from app.db.database import UnnatiDatabase, get_db
from app.main import create_app
from app.mocks.seed_data import (
    GOLDEN_COST_ESTIMATE,
    GROUP_1_ID,
    GROUP_2_ID,
    MEMBER_G2_LEADER_ID,
    ORDER_G1_GARMENTS_ID,
    ORDER_G2_FOOD_ID,
    PROPOSAL_G1_GOLDEN_ID,
    PROPOSAL_G1_PAYOUT_ID,
)


def _make_client() -> tuple[TestClient, UnnatiDatabase]:
    db = UnnatiDatabase(db_path=":memory:")
    app = create_app()
    app.dependency_overrides[get_db] = lambda: db
    return TestClient(app), db


def _make_bearer_token(*, sub: str, group_id: str, role: str = "leader") -> str:
    header = base64.urlsafe_b64encode(
        json.dumps({"alg": "HS256", "typ": "JWT"}).encode("utf-8")
    ).rstrip(b"=").decode("ascii")
    payload = base64.urlsafe_b64encode(
        json.dumps({"sub": sub, "group_id": group_id, "role": role}).encode("utf-8")
    ).rstrip(b"=").decode("ascii")
    return f"{header}.{payload}.demo-signature"


def test_health_and_api_health_endpoints() -> None:
    client, _ = _make_client()

    for path in ("/health", "/api/health"):
        res = client.get(path)
        assert res.status_code == 200
        body = res.json()
        assert body["status"] == "ok"
        assert isinstance(body["mockMode"], bool)
        assert body["dbMode"] == "memory"
        assert body["timestamp"].endswith("Z")


def test_orders_crud_golden_scenario_and_audit() -> None:
    client, _ = _make_client()
    list_res = client.get("/api/orders")
    assert list_res.status_code == 200
    orders = list_res.json()
    assert len(orders) == 3
    categories = {o["category"] for o in orders}
    assert {"garments", "food", "crafts"} <= categories

    # Golden scenario precision check (exact INR strings)
    assert GOLDEN_COST_ESTIMATE.total_cost == "17000.00"
    assert GOLDEN_COST_ESTIMATE.recommended_price == "20400.00"
    assert GOLDEN_COST_ESTIMATE.expected_profit == "3400.00"
    assert GOLDEN_COST_ESTIMATE.price_per_unit == "204.00"

    create_res = client.post(
        "/api/orders",
        json={
            "title": "100 Bamboo Baskets",
            "category": "crafts",
            "categoryLabel": "Handmade crafts",
            "quantity": 100,
            "unit": "baskets",
            "deadlineDays": 12,
            "quotedRatePerUnit": "150.00",
            "qualityChecklist": [
                {"id": "chk-1", "label": "Rim weave tight and smooth", "required": True}
            ],
        },
    )
    assert create_res.status_code == 201
    created = create_res.json()
    uuid.UUID(created["id"])  # valid UUID
    assert created["status"] == "intake"
    assert created["quotedRatePerUnit"] == "150.00"
    assert created["totalAmount"] == "15000.00"
    assert created["fairWageFloorPerUnit"] == "120.00"
    assert created["unit"] == "baskets"
    assert len(created["qualityChecklist"]) == 1

    ready_res = client.get(f"/api/orders/{created['id']}/readiness")
    assert ready_res.status_code == 200
    assert ready_res.json()["readyForProduction"] is False

    # Verify audit_events captured order_created
    audits = client.get("/api/audit-events").json()
    assert any(
        a["entityId"] == created["id"] and a["action"] == "order_created"
        for a in audits
    )


def test_proposals_sms_approval_and_audit() -> None:
    client, _ = _make_client()
    props = client.get("/api/proposals").json()
    golden_prop = next(p for p in props if p["id"] == PROPOSAL_G1_GOLDEN_ID)
    assert golden_prop["status"] == "pending"

    # 2/3 -> 3/3 reaches quorum via app decision
    res = client.post(
        f"/api/proposals/{golden_prop['id']}/decision",
        json={"decision": "approved", "channel": "app"},
    )
    assert res.status_code == 200
    assert res.json()["status"] == "approved"
    assert res.json()["approvalsCount"] == 3

    # 1/3 -> 2/3 stays pending until quorum; then SMS YES 1 completes 3/3
    second = client.post(
        f"/api/proposals/{PROPOSAL_G1_PAYOUT_ID}/decision",
        json={"decision": "approved", "channel": "app"},
    )
    assert second.status_code == 200
    assert second.json()["status"] == "pending"
    assert second.json()["approvalsCount"] == 2

    sms_res = client.post(
        "/api/approvals/sms",
        json={"proposalId": PROPOSAL_G1_PAYOUT_ID, "smsText": "YES 1"},
    )
    assert sms_res.status_code == 200
    assert sms_res.json()["decision"] == "approved"
    assert sms_res.json()["quorumReached"] is True

    audits = client.get("/api/audit-events").json()
    decision_audits = [a for a in audits if a["action"] == "proposal_decided"]
    assert len(decision_audits) >= 3


def test_payouts_approval_and_audit() -> None:
    client, _ = _make_client()
    payout_res = client.get(f"/api/orders/{ORDER_G1_GARMENTS_ID}/payouts")
    assert payout_res.status_code == 200
    payout_body = payout_res.json()
    assert payout_body["totalUnits"] == 100
    assert payout_body["totalNetPayout"] == "7000.00"

    approve_res = client.post(f"/api/orders/{ORDER_G1_GARMENTS_ID}/payouts/approve")
    assert approve_res.status_code == 200
    assert approve_res.json()["status"] == "approved"
    assert approve_res.json()["stage"] == "payout_approved"
    assert approve_res.json()["releaseAllowed"] is True

    audits = client.get("/api/audit-events").json()
    assert any(
        a["entityId"] == ORDER_G1_GARMENTS_ID and a["action"] == "payout_approved"
        for a in audits
    )


def test_work_log_idempotency_key_deduplication() -> None:
    client, db = _make_client()
    idem_key = str(uuid.uuid4())
    payload = {
        "orderId": ORDER_G1_GARMENTS_ID,
        "memberName": "Member A (Demo)",
        "unitsCompleted": 25,
        "unit": "sets",
        "hoursWorked": 3.5,
    }

    first = client.post(
        "/api/work-logs",
        json=payload,
        headers={"Idempotency-Key": idem_key},
    )
    assert first.status_code == 201
    first_body = first.json()
    assert first_body["deduplicated"] is False

    # Retry with exact same Idempotency-Key must return same ID and avoid duplicate DB rows
    retry = client.post(
        "/api/work-logs",
        json=payload,
        headers={"Idempotency-Key": idem_key},
    )
    assert retry.status_code == 201
    retry_body = retry.json()
    assert retry_body["id"] == first_body["id"]
    assert retry_body["deduplicated"] is True

    count_rows = db._conn.execute(
        "SELECT COUNT(*) FROM work_logs WHERE idempotency_key = ?", (idem_key,)
    ).fetchone()[0]
    assert count_rows == 1

    work_log_audits = [
        a
        for a in client.get("/api/audit-events").json()
        if a["entityId"] == first_body["id"] and a["action"] == "work_log_recorded"
    ]
    assert len(work_log_audits) == 1


def test_demo_reset_is_idempotent() -> None:
    client, _ = _make_client()

    # Mutate state first
    create_res = client.post(
        "/api/orders",
        json={
            "title": "Temporary Order",
            "category": "food",
            "quantity": 10,
            "unit": "kg",
            "quotedRatePerUnit": "100.00",
        },
    )
    assert create_res.status_code == 201
    assert len(client.get("/api/orders").json()) == 4

    # Reset twice; both should produce clean 3-order Group 1 state
    r1 = client.post("/api/demo/reset")
    assert r1.status_code == 200
    assert r1.json()["seededOrders"] == 3

    r2 = client.post("/api/demo/reset")
    assert r2.status_code == 200
    assert r2.json()["seededOrders"] == 3
    assert len(client.get("/api/orders").json()) == 3


def test_auth_demo_role_gate_and_cross_group_isolation(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    client, _ = _make_client()

    # 1. When MOCK_MODE=false, X-Demo-Role without Bearer token MUST be rejected (401)
    monkeypatch.setenv("MOCK_MODE", "false")
    no_auth_res = client.get("/api/orders", headers={"X-Demo-Role": "leader"})
    assert no_auth_res.status_code == 401

    # 2. Group 2 authenticated caller only sees Group 2 records
    group2_token = _make_bearer_token(
        sub=MEMBER_G2_LEADER_ID, group_id=GROUP_2_ID, role="leader"
    )
    g2_headers = {"Authorization": f"Bearer {group2_token}"}

    g2_orders = client.get("/api/orders", headers=g2_headers)
    assert g2_orders.status_code == 200
    assert [o["id"] for o in g2_orders.json()] == [ORDER_G2_FOOD_ID]
    assert all(o["groupId"] == GROUP_2_ID for o in g2_orders.json())

    # 3. Cross-group read/write against Group 1 resources MUST return 403 Forbidden
    assert (
        client.get(
            f"/api/orders/{ORDER_G1_GARMENTS_ID}/readiness", headers=g2_headers
        ).status_code
        == 403
    )
    assert (
        client.get(
            f"/api/orders/{ORDER_G1_GARMENTS_ID}/payouts", headers=g2_headers
        ).status_code
        == 403
    )
    assert (
        client.post(
            f"/api/orders/{ORDER_G1_GARMENTS_ID}/payouts/approve", headers=g2_headers
        ).status_code
        == 403
    )
    assert (
        client.post(
            f"/api/proposals/{PROPOSAL_G1_GOLDEN_ID}/decision",
            json={"decision": "approved"},
            headers=g2_headers,
        ).status_code
        == 403
    )
    assert (
        client.post(
            "/api/work-logs",
            json={"orderId": ORDER_G1_GARMENTS_ID, "unitsCompleted": 5},
            headers=g2_headers,
        ).status_code
        == 403
    )

    # 4. Group 1 token succeeds on Group 1 order
    group1_token = _make_bearer_token(
        sub="22222222-2222-4222-8222-000000000001", group_id=GROUP_1_ID, role="leader"
    )
    g1_res = client.get(
        f"/api/orders/{ORDER_G1_GARMENTS_ID}/readiness",
        headers={"Authorization": f"Bearer {group1_token}"},
    )
    assert g1_res.status_code == 200


def test_voice_and_rag_endpoints() -> None:
    client, _ = _make_client()
    v_res = client.post(
        "/api/voice/intake",
        json={"transcript": "Need 300 cotton bags in 10 days", "locale": "en-IN"},
    )
    assert v_res.status_code == 200
    assert v_res.json()["intent"] == "create_order"

    r_res = client.post("/api/rag/query", json={"query": "fair wage floor", "topK": 1})
    assert r_res.status_code == 200
    assert len(r_res.json()["matches"]) == 1


def test_schema_files_enforce_inr_strings_and_supabase_rls() -> None:
    from pathlib import Path

    root = Path(__file__).resolve().parents[2]
    sqlite_sql = (root / "database" / "schema.sql").read_text(encoding="utf-8")
    sqlite_ddl = "\n".join(
        ln for ln in sqlite_sql.splitlines() if not ln.lstrip().startswith("--")
    )
    assert " REAL" not in sqlite_ddl.upper()
    assert "idempotency_key TEXT UNIQUE" in sqlite_sql
    assert "CREATE TABLE IF NOT EXISTS audit_events" in sqlite_sql

    pg_sql = (root / "database" / "supabase_postgres_schema.sql").read_text(
        encoding="utf-8"
    )
    pg_ddl = "\n".join(
        ln for ln in pg_sql.splitlines() if not ln.lstrip().startswith("--")
    )
    assert "CREATE EXTENSION IF NOT EXISTS vector;" in pg_sql
    assert "idx_chunks_embedding_hnsw" in pg_sql
    assert "ENABLE ROW LEVEL SECURITY" in pg_sql
    assert " REAL" not in pg_ddl.upper()
