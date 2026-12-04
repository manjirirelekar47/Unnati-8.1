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


def test_categories_costing_allocation_quality_and_evidence_endpoints() -> None:
    client = _make_client()

    cat_res = client.get("/api/categories")
    assert cat_res.status_code == 200
    assert len(cat_res.json()) >= 3

    est_res = client.post(
        "/api/costing/estimate",
        json={
            "orderQuantity": 100,
            "materials": [{"name": "Canvas", "quantity": 100, "rate": 80, "unit": "meters"}],
            "labourTotal": 7000,
            "packagingCost": 500,
            "transportCost": 500,
            "sharedOverheadCost": 1000,
            "pricingMode": "markup",
            "targetPct": 20,
            "buyerOffer": 19000,
            "estimatedPersonDays": 14,
            "skillLevel": "semi_skilled",
        },
    )
    assert est_res.status_code == 200
    assert est_res.json()["total_cost"] == "17000.00"
    assert est_res.json()["recommended_price"] == "20400.00"

    snap_res = client.post(
        "/api/costing/snapshots",
        json={
            "orderName": "100 Tote Bags",
            "orderQuantity": 100,
            "version": 1,
            "totalCost": 17000.0,
            "recommendedPrice": 20400.0,
            "buyerOffer": 19000.0,
            "status": "below_target",
        },
    )
    assert snap_res.status_code == 201
    assert len(client.get("/api/costing/snapshots").json()) == 1

    alloc_res = client.post(
        "/api/allocation/recommend",
        json={
            "requiredSkill": "stitching",
            "quantityRequired": 20,
            "members": [
                {
                    "memberId": "m-1",
                    "name": "Asha",
                    "skills": ["stitching"],
                    "availableCapacity": 30,
                }
            ],
        },
    )
    assert alloc_res.status_code == 200
    assert alloc_res.json()["allocated_quantity"] == 20

    approve_alloc = client.post(
        "/api/allocation/approve",
        json={
            "requiredSkill": "stitching",
            "quantityRequired": 20,
            "allocatedTotal": 20,
            "shortfallQuantity": 0,
            "dueDate": "2026-12-12",
            "assignments": [{"memberId": "m-1", "assignedQuantity": 20}],
        },
    )
    assert approve_alloc.status_code == 201
    assert len(client.get("/api/allocation/plans").json()) == 1

    qc_res = client.post(
        "/api/quality/inspections",
        json={
            "orderId": "ord-101",
            "inspectorName": "Sunita Tai",
            "acceptedQuantity": 45,
            "reworkQuantity": 5,
            "rejectedQuantity": 0,
            "passed": True,
        },
    )
    assert qc_res.status_code == 201
    assert len(client.get("/api/quality/inspections?orderId=ord-101").json()) == 1

    ev_res = client.post(
        "/api/evidence",
        json={
            "orderId": "ord-101",
            "title": "Packed Cartons",
            "category": "packaging",
            "capturedBy": "Kavita Patil",
            "notes": "Batch sealed",
        },
    )
    assert ev_res.status_code == 201
    assert len(client.get("/api/evidence?orderId=ord-101").json()) == 1

    # Verify both orderId and order_id query params work
    assert len(client.get("/api/agents/events?order_id=ord-101").json()) >= 1
    assert len(client.get("/api/work-logs?orderId=ord-101").json()) == 0
