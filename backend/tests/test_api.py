"""Integration tests for UNNATI FastAPI endpoints and SQLite repository."""

from __future__ import annotations

from fastapi.testclient import TestClient

from app.db.database import UnnatiDatabase, get_db
from app.main import create_app


def _make_client() -> TestClient:
    db = UnnatiDatabase(db_path=":memory:")
    app = create_app()
    app.dependency_overrides[get_db] = lambda: db
    return TestClient(app)


def test_health_endpoint() -> None:
    client = _make_client()
    res = client.get("/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"
    assert isinstance(body["mockMode"], bool)
    assert body["timestamp"]


def test_orders_crud_and_readiness() -> None:
    client = _make_client()
    list_res = client.get("/api/orders")
    assert list_res.status_code == 200
    assert len(list_res.json()) >= 2

    create_res = client.post(
        "/api/orders",
        json={
            "title": "100 Bamboo Baskets",
            "category": "Handicrafts",
            "quantity": 100,
            "unit": "baskets",
            "deadlineDays": 12,
            "quotedRatePerUnit": 150.0,
        },
    )
    assert create_res.status_code == 201
    created = create_res.json()
    assert created["status"] == "intake"
    assert created["fairWageFloorPerUnit"] == 120.0

    ready_res = client.get(f"/api/orders/{created['id']}/readiness")
    assert ready_res.status_code == 200
    assert ready_res.json()["readyForProduction"] is False


def test_proposals_and_sms_approval() -> None:
    client = _make_client()
    props = client.get("/api/proposals").json()
    pending = next(p for p in props if p["status"] == "pending")

    res = client.post(
        f"/api/proposals/{pending['id']}/decision",
        json={"decision": "approved", "memberId": "mem-9", "channel": "app"},
    )
    assert res.status_code == 200
    assert res.json()["status"] == "approved"


def test_payouts_work_logs_and_agent_events() -> None:
    client = _make_client()
    payout_res = client.get("/api/orders/ord-101/payouts")
    assert payout_res.status_code == 200
    assert payout_res.json()["totalUnits"] == 500

    approve_res = client.post("/api/orders/ord-101/payouts/approve")
    assert approve_res.status_code == 200
    assert approve_res.json()["status"] == "approved"

    wl_res = client.post(
        "/api/work-logs",
        json={
            "orderId": "ord-101",
            "memberId": "mem-1",
            "memberName": "Sunita Devi",
            "unitsCompleted": 25,
            "hoursWorked": 3.5,
        },
    )
    assert wl_res.status_code == 201
    assert wl_res.json()["status"] == "recorded"

    events_res = client.get("/api/agents/events?orderId=ord-101")
    assert events_res.status_code == 200
    assert len(events_res.json()) >= 1


def test_voice_and_rag_endpoints() -> None:
    client = _make_client()
    v_res = client.post(
        "/api/voice/intake",
        json={"transcript": "Need 300 cotton bags in 10 days", "locale": "en-IN"},
    )
    assert v_res.status_code == 200
    assert v_res.json()["intent"] == "create_order"

    r_res = client.post("/api/rag/query", json={"query": "fair wage floor", "topK": 1})
    assert r_res.status_code == 200
    assert len(r_res.json()["matches"]) == 1
