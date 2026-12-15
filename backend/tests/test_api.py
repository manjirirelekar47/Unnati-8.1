"""Integration tests for UNNATI FastAPI endpoints, SQLite persistence, auth, and audit trail."""

from __future__ import annotations

import base64
import json
import uuid

import pytest
from fastapi.testclient import TestClient

from app.core.auth import create_session_token, normalize_role
from app.db.database import UnnatiDatabase, get_db
from app.main import create_app
from app.mocks.seed_data import (
    GOLDEN_COST_ESTIMATE,
    GROUP_1_ID,
    GROUP_2_ID,
    MEMBER_G2_LEADER_ID,
    ORDER_G1_CRAFTS_ID,
    ORDER_G1_FOOD_ID,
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
    return create_session_token(
        user_id=sub,
        group_id=group_id,
        role=normalize_role(role),
    )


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

    # 1/3 -> 2/3 stays pending until quorum; then SMS YES completes 3/3
    second = client.post(
        f"/api/proposals/{PROPOSAL_G1_PAYOUT_ID}/decision",
        json={"decision": "approved", "channel": "app"},
    )
    assert second.status_code == 200
    assert second.json()["status"] == "pending"
    assert second.json()["approvalsCount"] == 2

    sms_res = client.post(
        "/api/approvals/sms",
        json={"proposalId": PROPOSAL_G1_PAYOUT_ID, "smsText": "YES"},
        headers={"X-Demo-Role": "member"},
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
        "orderId": ORDER_G1_CRAFTS_ID,
        "memberName": "Member A (Demo)",
        "unitsCompleted": 25,
        "unit": "pieces",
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


def test_step3_full_golden_lifecycle_end_to_end() -> None:
    from datetime import timedelta

    client, db = _make_client()

    # 1. Demo reset & categories & demo accounts
    reset_res = client.post("/api/demo/reset")
    assert reset_res.status_code == 200
    assert reset_res.json()["seededOrders"] == 3

    cat_res = client.get("/api/categories")
    assert cat_res.status_code == 200
    cats = cat_res.json()
    assert {c["id"] for c in cats} == {"garments", "food", "crafts"}
    assert all("defaultUnits" in c and "suggestedChecks" in c for c in cats)

    acct_res = client.get("/api/demo/accounts")
    assert acct_res.status_code == 200
    acct_body = acct_res.json()
    assert acct_body["demoOnly"] is True
    assert {a["role"] for a in acct_body["accounts"]} == {"leader", "member", "checker"}

    # Setup endpoints: groups and members
    groups_res = client.get("/api/groups")
    assert groups_res.status_code == 200
    assert groups_res.json()[0]["id"] == GROUP_1_ID

    new_member_res = client.post(
        "/api/members",
        json={
            "name": "Member E (Test Artisan)",
            "role": "member",
            "skills": ["stitching", "packaging"],
            "availableCapacity": 120,
            "currentAssignedLoad": 0,
            "language": "mr",
        },
    )
    assert new_member_res.status_code == 201
    new_member = new_member_res.json()
    assert new_member["remainingCapacity"] == 120

    # 2. Create order (frontend CreateOrderInput shape)
    create_res = client.post(
        "/api/orders",
        json={
            "buyerName": "Sahyadri Eco Mart",
            "title": "100 Handloom Tote Sets",
            "categoryLabel": "Garments",
            "dueDate": "2026-12-20T12:00:00Z",
            "totalAmount": "20400.00",
            "items": [
                {
                    "productCategoryId": "garments",
                    "categoryLabel": "Garments",
                    "productName": "Cotton Tote Set",
                    "quantity": 100,
                    "unit": {"id": "sets", "label": "sets", "abbreviation": "sets"},
                    "qualityChecklist": [
                        {"id": "chk-1", "label": "Reinforced handle stitches", "required": True}
                    ],
                }
            ],
        },
    )
    assert create_res.status_code == 201
    order = create_res.json()
    order_id = order["id"]

    # 3. Versioned Fair-Cost Estimate matching Golden Scenario (exact INR strings)
    ce_res = client.post(
        f"/api/orders/{order_id}/cost-estimate",
        json={
            "orderQuantity": 100,
            "materials": [
                {"name": "Handloom Cotton Fabric", "quantity": 100, "rate": "80.00", "unit": "meters"}
            ],
            "labourTotal": "7000.00",
            "packagingCost": "500.00",
            "transportCost": "500.00",
            "sharedOverheadCost": "1000.00",
            "pricingMode": "markup",
            "targetPct": "20",
            "buyerOffer": "19000.00",
            "estimatedPersonDays": "14",
            "skillLevel": "semi_skilled",
        },
    )
    assert ce_res.status_code == 201
    ce = ce_res.json()
    assert ce["totalCost"] == "17000.00"
    assert ce["recommendedPrice"] == "20400.00"
    assert ce["expectedProfit"] == "3400.00"
    assert ce["pricePerUnit"] == "204.00"
    assert ce["buyerOfferAnalysis"]["is_below_target"] is True
    assert ce["warnings"]

    ce_list = client.get(f"/api/orders/{order_id}/cost-estimates").json()
    assert len(ce_list) == 1
    assert ce_list[0]["version"] == 1

    # 4. Run Pricing Agent & decide pending proposal
    agent_res = client.post(
        "/api/agents/run",
        json={"triggerEvent": "pricing_check", "orderId": order_id, "language": "en"},
    )
    assert agent_res.status_code == 200
    agent_body = agent_res.json()
    assert agent_body["criticPassed"] is True
    assert agent_body["status"] == "waiting_human"
    assert agent_body["proposalId"] is not None
    assert agent_body["proposal"]["type"] == agent_body["proposal"]["proposalType"]

    prop_id = agent_body["proposalId"]
    voter_ids = [
        "22222222-2222-4222-8222-000000000001",
        "22222222-2222-4222-8222-000000000002",
        "22222222-2222-4222-8222-000000000004",
    ]
    for step, voter_id in enumerate(voter_ids):
        voter_role = "leader" if step == 0 else "member"
        voter_tok = _make_bearer_token(
            sub=voter_id, group_id=GROUP_1_ID, role=voter_role
        )
        dec = client.post(
            f"/api/proposals/{prop_id}/decision",
            json={"decision": "approved", "note": f"Quorum vote {step + 1}"},
            headers={"Authorization": f"Bearer {voter_tok}"},
        )
        assert dec.status_code == 200
    assert dec.json()["status"] == "approved"
    assert dec.json()["approvalsReceived"] == 3

    # 5. Allocate order & patch assignment with audit trail
    alloc_res = client.post(
        f"/api/orders/{order_id}/allocate",
        json={"requiredSkill": "stitching", "quantityRequired": 100},
    )
    assert alloc_res.status_code == 200
    alloc_body = alloc_res.json()
    assert alloc_body["allocatedQuantity"] > 0
    assert alloc_body["proposalId"] is not None

    assign_list = client.get(f"/api/orders/{order_id}/assignments").json()
    assert len(assign_list) >= 1
    first_assign = assign_list[0]
    patch_res = client.patch(
        f"/api/assignments/{first_assign['id']}",
        json={"status": "in_progress", "reason": "Confirmed by group coordinator"},
    )
    assert patch_res.status_code == 200
    assert patch_res.json()["status"] == "in_progress"

    # 6. Work log with Idempotency-Key & frontend fields (quantity / unitLabel)
    idem_key = str(uuid.uuid4())
    wl_res = client.post(
        "/api/work-logs",
        json={
            "orderId": order_id,
            "memberId": new_member["id"],
            "taskName": "Cotton Tote Stitching",
            "quantity": 100,
            "unitLabel": "sets",
        },
        headers={"Idempotency-Key": idem_key},
    )
    assert wl_res.status_code == 201
    assert wl_res.json()["unitsCompleted"] == 100

    # 7. Quality Checks: Grade B rework MUST NOT count as accepted & blocks dispatch & payout!
    rework_qc = client.post(
        f"/api/orders/{order_id}/quality-checks",
        json={
            "label": "Handle Stitch Check",
            "grade": "B",
            "quantity": 10,
            "defectType": "loose_stitch",
            "severity": "minor",
            "notes": "Re-stitch corner anchors",
        },
        headers={"X-Demo-Role": "checker"},
    )
    assert rework_qc.status_code == 201
    rw_body = rework_qc.json()
    assert rw_body["qualityCheck"]["acceptedQuantity"] == 0
    assert rw_body["qualityCheck"]["reworkQuantity"] == 10
    assert rw_body["rework"] is not None
    assert rw_body["readiness"]["accepted_quantity"] == 0
    assert rw_body["readiness"]["rework_quantity"] == 10
    assert rw_body["readiness"]["dispatch_ready"] is False

    # Payout approve before quality/buyerPaid/quorum MUST fail (409)
    blocked_payout = client.post(f"/api/orders/{order_id}/payouts/approve")
    assert blocked_payout.status_code == 409

    # Resolve quality & buyer payment on a clean order to verify SMS quorum -> payout flow
    # Use ORDER_G1_GARMENTS_ID where qualityPassed=True and buyerPaid=True
    req_res = client.post(
        "/api/approvals/requests",
        json={
            "orderId": ORDER_G1_GARMENTS_ID,
            "requestType": "payout_release",
            "title": "Release Group Payout for Tote Sets",
            "totalEligibleMembers": 3,
            "windowHours": 24,
        },
    )
    assert req_res.status_code == 201
    req_obj = req_res.json()
    assert req_obj["requiredApprovals"] == 2

    # Unrecognized SMS text must NEVER count as consent
    bad_sms = client.post(
        "/api/approvals/sms",
        json={"approvalRequestId": req_obj["id"], "memberId": "m-1", "smsText": "maybe later"},
    )
    assert bad_sms.status_code == 400

    # Blocked until quorum reached
    assert client.post(f"/api/orders/{ORDER_G1_GARMENTS_ID}/payouts/approve").status_code == 409

    # Vote 1 of 2 (member deduplication checked)
    v1 = client.post(
        "/api/approvals/sms",
        json={"approvalRequestId": req_obj["id"], "memberId": "m-1", "smsText": "YES"},
    )
    assert v1.status_code == 200
    assert v1.json()["quorumReached"] is False

    dup_v1 = client.post(
        "/api/approvals/sms",
        json={"approvalRequestId": req_obj["id"], "memberId": "m-1", "smsText": "YES"},
    )
    assert dup_v1.status_code == 400

    # Vote 2 of 2 reaches quorum
    v2 = client.post(
        "/api/approvals/sms",
        json={"approvalRequestId": req_obj["id"], "memberId": "m-2", "smsText": "1"},
    )
    assert v2.status_code == 200
    assert v2.json()["quorumReached"] is True
    assert v2.json()["yesCount"] == 2

    # Localized payout explanations (en, mr, hi) + final approval
    mr_payout = client.get(
        f"/api/orders/{ORDER_G1_GARMENTS_ID}/payouts",
        headers={"Accept-Language": "mr-IN"},
    )
    assert mr_payout.status_code == 200
    mr_body = mr_payout.json()
    assert mr_body["total_net_payout"] == "7000.00"
    assert len(mr_body["items"]) == 3
    assert any("स्वीकारलेले" in item["plain_explanation"] for item in mr_body["items"])

    hi_payout = client.get(
        f"/api/orders/{ORDER_G1_GARMENTS_ID}/payouts?lang=hi",
    )
    assert hi_payout.status_code == 200
    assert any("स्वीकृत" in item["plain_explanation"] for item in hi_payout.json()["items"])

    approved_payout = client.post(f"/api/orders/{ORDER_G1_GARMENTS_ID}/payouts/approve")
    assert approved_payout.status_code == 200
    assert approved_payout.json()["release_allowed"] is True
    assert approved_payout.json()["stage"] == "payout_approved"

    # Member dispute logging
    disp_res = client.post(
        f"/api/orders/{ORDER_G1_GARMENTS_ID}/disputes",
        json={"reason": "Verify bonus calculation on extra stitch run"},
        headers={"X-Demo-Role": "member"},
    )
    assert disp_res.status_code == 201
    assert len(client.get(f"/api/orders/{ORDER_G1_GARMENTS_ID}/disputes").json()) == 1

    # 8. RAG ingest & query
    ing_res = client.post(
        "/api/rag/ingest",
        json={
            "title": "Buyer Custom Ceramic Quality Spec",
            "docType": "buyer_spec",
            "language": "en",
            "content": "Terracotta glaze kiln firing temperature must hold 950 degrees Celsius for 4 hours cleanly.",
        },
    )
    assert ing_res.status_code == 201
    rag_res = client.post(
        "/api/rag/query",
        json={"query": "Terracotta glaze kiln firing temperature 950 degrees", "topK": 2},
    )
    assert rag_res.status_code == 200
    assert rag_res.json()["found"] is True
    assert rag_res.json()["matches"]

    # 9. Risk, Monitor run, Agent events & SSE stream
    risk_res = client.get(f"/api/orders/{order_id}/risk")
    assert risk_res.status_code == 200
    assert "riskLevel" in risk_res.json()

    mon_res = client.post(
        "/api/monitor/run",
        json={
            "orderId": order_id,
            "daysRemainingOverride": 1,
            "stalledAssignmentCountOverride": 2,
            "buyerPaymentOverdueOverride": True,
        },
    )
    assert mon_res.status_code == 200
    assert mon_res.json()["riskScore"] >= 30
    assert mon_res.json()["proposalId"] is not None

    events_res = client.get("/api/agents/events")
    assert events_res.status_code == 200
    events = events_res.json()
    assert len(events) >= 3
    assert all("stepTitle" in e and "plainExplanation" in e for e in events)

    stream_res = client.get("/api/agents/stream?once=true&maxEvents=3")
    assert stream_res.status_code == 200
    assert "text/event-stream" in stream_res.headers["content-type"]
    assert "data:" in stream_res.text

    # 10. Evidence report endpoint
    ev_res = client.get("/api/evidence")
    assert ev_res.status_code == 200
    ev = ev_res.json()
    assert ev["ragEval"]["hit_rate"] == 1.0
    assert ev["voiceLlmEval"]["exact_match_accuracy"] == 1.0
    assert len(ev["recentAgentRuns"]) >= 2
    assert len(ev["testSuites"]) >= 6

    # Verify DB cleanup timestamp helper import compatibility
    _ = timedelta(hours=1)


def test_cors_and_scheduled_monitor_pass(monkeypatch: pytest.MonkeyPatch) -> None:
    from app.main import run_scheduled_monitor_pass

    monkeypatch.setenv("CORS_ORIGINS", "https://unnati.example.com")
    client, db = _make_client()

    preflight = client.options(
        "/api/categories",
        headers={
            "Origin": "https://unnati.example.com",
            "Access-Control-Request-Method": "GET",
        },
    )
    assert preflight.status_code == 200
    assert (
        preflight.headers.get("access-control-allow-origin")
        == "https://unnati.example.com"
    )

    local_preflight = client.options(
        "/api/categories",
        headers={
            "Origin": "http://localhost:3000",
            "Access-Control-Request-Method": "GET",
        },
    )
    assert local_preflight.status_code == 200
    assert (
        local_preflight.headers.get("access-control-allow-origin")
        == "http://localhost:3000"
    )

    runs_before = len(db.list_agent_runs(group_id=GROUP_1_ID))

    # Scheduled monitor job runs cleanly across both seeded groups
    scanned_groups = run_scheduled_monitor_pass(db=db)
    assert scanned_groups == 2

    # Second consecutive low-risk scan is deduplicated (no duplicate spam rows)
    runs_after_first = len(db.list_agent_runs(group_id=GROUP_1_ID))
    events_after_first = len(db.list_agent_events(group_id=GROUP_1_ID))
    assert runs_after_first == runs_before + 1
    assert db.list_agent_runs(group_id=GROUP_1_ID)[0]["status"] in {
        "completed",
        "waiting_human",
    }
    # Scheduled monitor output uses English baseline (no Marathi leaking into English mode)
    assert all(
        "ऑर्डर तपासले" not in evt.message
        for evt in db.list_agent_events(group_id=GROUP_1_ID)
    )
    # Workflow started events are settled as completed once the run finishes
    assert all(
        evt.status != "running"
        for evt in db.list_timeline_events(group_id=GROUP_1_ID)
    )

    scanned_second = run_scheduled_monitor_pass(db=db)
    assert scanned_second == 2
    assert len(db.list_agent_runs(group_id=GROUP_1_ID)) == runs_after_first
    assert len(db.list_agent_events(group_id=GROUP_1_ID)) == events_after_first


def test_step3_security_negative_paths_and_live_sse() -> None:
    import asyncio
    from datetime import datetime, timedelta, timezone

    client, db = _make_client()

    # 1. Role gates: member cannot approve payouts, ingest RAG docs, or edit assignment qty
    assert (
        client.post(
            f"/api/orders/{ORDER_G1_GARMENTS_ID}/payouts/approve",
            headers={"X-Demo-Role": "member"},
        ).status_code
        == 403
    )
    assert (
        client.post(
            "/api/rag/ingest",
            json={
                "title": "Unauthorized Doc",
                "docType": "buyer_spec",
                "language": "en",
                "content": "Members cannot ingest official specs directly.",
            },
            headers={"X-Demo-Role": "member"},
        ).status_code
        == 403
    )

    alloc = client.post(
        f"/api/orders/{ORDER_G1_GARMENTS_ID}/allocate",
        json={"requiredSkill": "stitching", "quantityRequired": 20},
    ).json()
    aid = alloc["assignments"][0]["id"]
    assert (
        client.patch(
            f"/api/assignments/{aid}",
            json={"assignedQuantity": 10},
            headers={"X-Demo-Role": "member"},
        ).status_code
        == 403
    )

    # 2. Cross-group isolation across Step 3 endpoints
    g2_token = _make_bearer_token(
        sub=MEMBER_G2_LEADER_ID, group_id=GROUP_2_ID, role="leader"
    )
    g2_headers = {"Authorization": f"Bearer {g2_token}"}
    assert (
        client.post(
            f"/api/orders/{ORDER_G1_GARMENTS_ID}/cost-estimate",
            json={"labourTotal": "1000.00"},
            headers=g2_headers,
        ).status_code
        == 403
    )
    assert (
        client.get(
            f"/api/orders/{ORDER_G1_GARMENTS_ID}/risk",
            headers=g2_headers,
        ).status_code
        == 403
    )
    assert (
        client.post(
            f"/api/orders/{ORDER_G1_GARMENTS_ID}/quality-checks",
            json={"grade": "A", "quantity": 5},
            headers=g2_headers,
        ).status_code
        == 403
    )

    # 3. Expired approval window MUST NEVER auto-approve on silence or late reply
    req = client.post(
        "/api/approvals/requests",
        json={
            "orderId": ORDER_G1_GARMENTS_ID,
            "requestType": "payout_release",
            "title": "Expired Quorum Window Check",
            "totalEligibleMembers": 3,
            "windowHours": 1,
        },
    ).json()
    past_iso = (
        (datetime.now(timezone.utc) - timedelta(hours=2))
        .isoformat()
        .replace("+00:00", "Z")
    )
    db._conn.execute(
        "UPDATE approval_requests SET expires_at = ? WHERE id = ?",
        (past_iso, req["id"]),
    )
    db._conn.commit()

    late_sms = client.post(
        "/api/approvals/sms",
        json={"approvalRequestId": req["id"], "memberId": "m-late", "smsText": "YES"},
    )
    assert late_sms.status_code == 200
    assert late_sms.json()["quorumStatus"] == "expired"
    assert late_sms.json()["quorumReached"] is False
    assert (
        client.post(f"/api/orders/{ORDER_G1_GARMENTS_ID}/payouts/approve").status_code
        == 409
    )

    # 4. Live subscriber notification for newly emitted agent events
    received_ids: list[str] = []

    async def _probe_live_queue() -> None:
        loop = asyncio.get_running_loop()
        q = db.subscribe_agent_events(loop=loop, group_id=GROUP_1_ID)
        try:
            evt = db.record_agent_event(
                group_id=GROUP_1_ID,
                order_id=ORDER_G1_GARMENTS_ID,
                agent_name="monitor",
                event_type="live_probe",
                message="Live SSE event check",
            )
            pushed = await asyncio.wait_for(q.get(), timeout=1.0)
            received_ids.append(pushed.id)
            assert pushed.id == evt.id
        finally:
            db.unsubscribe_agent_events(q)

    asyncio.run(_probe_live_queue())
    assert len(received_ids) == 1


def test_buyer_milestone_payment_confirmation_and_material_stock() -> None:
    client, _ = _make_client()

    # 1. Read-only buyer milestone endpoint works for an order
    milestone = client.get(f"/api/buyer/orders/{ORDER_G1_FOOD_ID}")
    assert milestone.status_code == 200
    assert milestone.json()["order"]["id"] == ORDER_G1_FOOD_ID

    # 2. Confirm buyer payment flips buyerPaid=True and records payment reference
    confirm = client.post(
        f"/api/buyer/orders/{ORDER_G1_FOOD_ID}/confirm-payment",
        json={
            "payerName": "Sahyadri Eco Retail",
            "paymentRef": "UTR-909090",
            "paidAmount": "26400.00",
        },
    )
    assert confirm.status_code == 200
    assert confirm.json()["buyerPaid"] is True
    assert confirm.json()["paymentRef"] == "UTR-909090"

    # 3. Material stock CRUD works per order
    mat_add = client.post(
        f"/api/orders/{ORDER_G1_GARMENTS_ID}/materials",
        json={
            "materialName": "240 GSM Cotton Canvas",
            "unit": "meters",
            "purchasedQty": 120,
            "consumedQty": 40,
            "unitCost": "80.00",
        },
    )
    assert mat_add.status_code == 201
    mat_id = mat_add.json()["id"]
    assert mat_add.json()["remainingQty"] == 80.0

    mat_patch = client.patch(
        f"/api/materials/{mat_id}",
        json={"consumedQty": 130},
    )
    assert mat_patch.status_code == 200
    assert mat_patch.json()["remainingQty"] == -10.0

    mat_list = client.get(f"/api/orders/{ORDER_G1_GARMENTS_ID}/materials")
    assert mat_list.status_code == 200
    assert len(mat_list.json()) >= 1


def test_live_costing_snapshots_proposals_allocation_and_evidence_endpoints() -> None:
    client, db = _make_client()

    # 1. POST /api/costing/snapshots (exact costing/page.tsx payload shape)
    snap_payload = {
        "version": 2,
        "createdAt": "2:10:00 PM",
        "orderName": "Sahyadri Eco Retail — 100 Cotton Tote Bags",
        "orderQuantity": 100,
        "totalCost": 17000,
        "recommendedPrice": 20400,
        "buyerOffer": 19000,
        "status": "below_target",
        "breakdown": {
            "totalMaterialCost": 8000,
            "totalLabourCost": 7000,
            "otherOrderExpenses": 2000,
            "wastageBufferCost": 0,
            "totalCost": 17000,
            "costPerUnit": 170,
            "recommendedPrice": 20400,
            "pricePerUnit": 204,
            "expectedProfit": 3400,
        },
    }
    snap_res = client.post("/api/costing/snapshots", json=snap_payload)
    assert snap_res.status_code == 201
    snap_body = snap_res.json()
    uuid.UUID(snap_body["id"])
    assert snap_body["groupId"] == GROUP_1_ID
    assert snap_body["version"] == 2
    assert snap_body["totalCost"] == "17000.00"
    assert snap_body["recommendedPrice"] == "20400.00"
    assert snap_body["buyerOffer"] == "19000.00"
    assert snap_body["status"] == "below_target"
    assert (
        db._conn.execute(
            "SELECT COUNT(*) FROM costing_snapshots WHERE id = ?", (snap_body["id"],)
        ).fetchone()[0]
        == 1
    )

    # 2. POST /api/proposals (exact costing/page.tsx payload shape without orderId)
    prop_payload = {
        "type": "pricing_quote",
        "orderName": "Sahyadri Eco Retail — 100 Cotton Tote Bags",
        "orderQuantity": 100,
        "totalCost": "17000.00",
        "recommendedPrice": "20400.00",
        "buyerOffer": "19000.00",
        "warnings": ["Buyer offer is below target profit margin."],
    }
    prop_res = client.post("/api/proposals", json=prop_payload)
    assert prop_res.status_code == 201
    prop_body = prop_res.json()
    uuid.UUID(prop_body["id"])
    assert prop_body["proposalType"] == "pricing_quote"
    assert prop_body["type"] == "pricing_quote"
    assert prop_body["status"] == "pending"
    assert prop_body["totalCost"] == "17000.00"
    assert prop_body["recommendedPrice"] == "20400.00"
    assert prop_body["buyerOffer"] == "19000.00"
    assert prop_body["proposedRatePerUnit"] == "204.00"
    assert prop_body["fairWageFloorPerUnit"] == "170.00"
    assert prop_body["warnings"] == ["Buyer offer is below target profit margin."]
    assert any(p["id"] == prop_body["id"] for p in client.get("/api/proposals").json())

    # 3. POST /api/allocation/approve (exact allocation/page.tsx payload shape)
    alloc_payload = {
        "requiredSkill": "stitching",
        "quantityRequired": 100,
        "dueDate": "2026-12-12",
        "weights": {"skillWeight": 0.4, "capacityWeight": 0.35, "balanceWeight": 0.25},
        "allocatedTotal": 30,
        "shortfallQuantity": 70,
        "assignments": [
            {
                "memberId": "m-01",
                "memberName": "Mangalatai Shinde",
                "assignedQuantity": 16,
                "dueDate": "2026-12-12",
                "status": "not_started",
            },
            {
                "memberId": "m-02",
                "memberName": "Sunita Jadhav",
                "assignedQuantity": 14,
                "dueDate": "2026-12-12",
                "status": "not_started",
            },
        ],
        "auditLog": [
            {
                "id": "edit-1-m-01",
                "timestamp": "2:12:00 PM",
                "memberName": "Mangalatai Shinde",
                "previousQty": 14,
                "newQty": 16,
                "reason": "Leader adjusted quantity from 14 to 16",
            }
        ],
    }
    alloc_res = client.post("/api/allocation/approve", json=alloc_payload)
    assert alloc_res.status_code == 201
    alloc_body = alloc_res.json()
    uuid.UUID(alloc_body["id"])
    assert alloc_body["status"] == "approved"
    assert alloc_body["allocatedTotal"] == 30
    assert alloc_body["shortfallQuantity"] == 70
    assert alloc_body["assignmentsCount"] == 2
    assert alloc_body["auditLogCount"] == 1
    assert (
        db._conn.execute(
            "SELECT COUNT(*) FROM allocation_approvals WHERE id = ?", (alloc_body["id"],)
        ).fetchone()[0]
        == 1
    )

    # Member role is blocked from approving allocations (403)
    assert (
        client.post(
            "/api/allocation/approve",
            json=alloc_payload,
            headers={"X-Demo-Role": "member"},
        ).status_code
        == 403
    )

    # 4. POST /api/evidence (exact evidence/page.tsx payload + Idempotency-Key)
    ev_idem_key = f"unnati-evidence-{uuid.uuid4().hex[:8]}"
    ev_payload = {
        "orderId": ORDER_G1_GARMENTS_ID,
        "proofType": "batch_completion",
        "caption": "100 stitched tote sets ready for dispatch",
        "fileName": "proof-ORD-2026-101-batch_completion.jpg",
        "mimeType": "image/jpeg",
        "originalBytes": 420000,
        "compressedBytes": 64000,
        "imageDataUrl": "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/",
    }
    ev_res = client.post(
        "/api/evidence",
        json=ev_payload,
        headers={"Idempotency-Key": ev_idem_key, "X-Demo-Role": "checker"},
    )
    assert ev_res.status_code == 201
    ev_body = ev_res.json()
    uuid.UUID(ev_body["id"])
    assert ev_body["orderId"] == ORDER_G1_GARMENTS_ID
    assert ev_body["proofType"] == "batch_completion"
    assert ev_body["compressedBytes"] == 64000
    assert ev_body["deduplicated"] is False

    # Retry with same Idempotency-Key deduplicates safely
    ev_retry = client.post(
        "/api/evidence",
        json=ev_payload,
        headers={"Idempotency-Key": ev_idem_key, "X-Demo-Role": "checker"},
    )
    assert ev_retry.status_code == 201
    assert ev_retry.json()["id"] == ev_body["id"]
    assert ev_retry.json()["deduplicated"] is True
    assert (
        db._conn.execute(
            "SELECT COUNT(*) FROM evidence_proofs WHERE idempotency_key = ?",
            (ev_idem_key,),
        ).fetchone()[0]
        == 1
    )

    # Persisted proof shows up in GET /api/evidence
    ev_list = client.get("/api/evidence").json()
    assert any(p["id"] == ev_body["id"] for p in ev_list["proofs"])

    # Audit trail records all 4 actions
    audit_actions = {a["action"] for a in client.get("/api/audit-events").json()}
    assert {
        "cost_snapshot_saved",
        "pending_proposal_created",
        "allocation_approved",
        "evidence_uploaded",
    } <= audit_actions

    # Cross-group isolation and 404 checks
    g2_token = _make_bearer_token(
        sub=MEMBER_G2_LEADER_ID, group_id=GROUP_2_ID, role="leader"
    )
    g2_headers = {"Authorization": f"Bearer {g2_token}"}
    assert (
        client.post(
            "/api/costing/snapshots",
            json={**snap_payload, "orderId": ORDER_G1_GARMENTS_ID},
            headers=g2_headers,
        ).status_code
        == 403
    )
    assert (
        client.post(
            "/api/proposals",
            json={**prop_payload, "orderId": ORDER_G1_GARMENTS_ID},
            headers=g2_headers,
        ).status_code
        == 403
    )
    assert (
        client.post(
            "/api/allocation/approve",
            json={**alloc_payload, "orderId": ORDER_G1_GARMENTS_ID},
            headers=g2_headers,
        ).status_code
        == 403
    )
    assert (
        client.post(
            "/api/evidence",
            json=ev_payload,
            headers=g2_headers,
        ).status_code
        == 403
    )
    assert (
        client.post(
            "/api/evidence",
            json={**ev_payload, "orderId": ORDER_G2_FOOD_ID},
            headers={**g2_headers, "Idempotency-Key": ev_idem_key},
        ).status_code
        == 403
    )
    assert (
        client.post(
            "/api/evidence",
            json={**ev_payload, "orderId": "non-existent-order"},
        ).status_code
        == 404
    )

    # Demo reset clears new tables cleanly
    reset_res = client.post("/api/demo/reset")
    assert reset_res.status_code == 200
    assert (
        db._conn.execute("SELECT COUNT(*) FROM costing_snapshots").fetchone()[0] == 0
    )
    assert (
        db._conn.execute("SELECT COUNT(*) FROM allocation_approvals").fetchone()[0] == 0
    )
    assert db._conn.execute("SELECT COUNT(*) FROM evidence_proofs").fetchone()[0] == 0


def test_seeded_demo_data_parity_reconciliation() -> None:
    from app.mocks.seed_data import ORDER_G1_CRAFTS_ID, ORDER_G1_FOOD_ID

    client, db = _make_client()

    # 1. ORD-2026-101 has 3 assignments (35 + 35 + 30 = 100), 3 matching work_logs, 100 accepted, and ₹7000 payout
    assignments = client.get(f"/api/orders/{ORDER_G1_GARMENTS_ID}/assignments").json()
    assert len(assignments) == 3
    assert sorted(a["assignedQuantity"] for a in assignments) == [30, 35, 35]
    assert sum(a["assignedQuantity"] for a in assignments) == 100

    readiness = client.get(f"/api/orders/{ORDER_G1_GARMENTS_ID}/readiness").json()
    assert readiness["orderedQuantity"] == 100
    assert readiness["loggedQuantity"] == 100
    assert readiness["inspectedQuantity"] == 100
    assert readiness["acceptedQuantity"] == 100
    assert readiness["pendingProductionQuantity"] == 0
    assert readiness["dispatchReady"] is True

    payouts = client.get(f"/api/orders/{ORDER_G1_GARMENTS_ID}/payouts").json()
    assert payouts["totalNetPayout"] == "7000.00"
    assert len(payouts["members"]) == 3

    # 2. PROPOSAL_G1_GOLDEN_ID approvalsCount matches actual rows in approvals table
    golden_prop = next(
        p for p in client.get("/api/proposals").json() if p["id"] == PROPOSAL_G1_GOLDEN_ID
    )
    approval_rows_count = db._conn.execute(
        """
        SELECT COUNT(*)
        FROM approvals a
        JOIN approval_requests ar ON a.approval_request_id = ar.id
        WHERE ar.proposal_id = ? AND a.decision = 'approved'
        """,
        (PROPOSAL_G1_GOLDEN_ID,),
    ).fetchone()[0]
    assert golden_prop["approvalsCount"] == approval_rows_count == 2

    # 3. SEED_AGENT_EVENTS[1] matches quality_checks for ORD-2026-102 (90 accepted, 6 rework)
    food_qc = client.get(f"/api/orders/{ORDER_G1_FOOD_ID}/quality-checks").json()
    assert food_qc["readiness"]["acceptedQuantity"] == 90
    assert food_qc["readiness"]["reworkQuantity"] == 6
    assert food_qc["readiness"]["pendingInspectionQuantity"] == 8

    events = client.get("/api/agents/events").json()
    rework_evt = next(
        e for e in events if e["id"] == "50000000-0000-4000-8000-000000000502"
    )
    assert rework_evt["metadata"]["accepted_quantity"] == 90
    assert rework_evt["metadata"]["rework_quantity"] == 6
    assert rework_evt["metadata"]["pending_inspection"] == 8

    # 4. Initial material_stock lots are seeded across all 3 Group 1 orders
    assert len(client.get(f"/api/orders/{ORDER_G1_GARMENTS_ID}/materials").json()) == 2
    assert len(client.get(f"/api/orders/{ORDER_G1_FOOD_ID}/materials").json()) == 3
    assert len(client.get(f"/api/orders/{ORDER_G1_CRAFTS_ID}/materials").json()) == 2

    # Demo reset restores seeded material lots cleanly
    assert client.post("/api/demo/reset").status_code == 200
    assert len(client.get(f"/api/orders/{ORDER_G1_GARMENTS_ID}/materials").json()) == 2
    assert len(client.get(f"/api/orders/{ORDER_G1_FOOD_ID}/materials").json()) == 3
    assert len(client.get(f"/api/orders/{ORDER_G1_CRAFTS_ID}/materials").json()) == 2


def test_neural_tts_endpoint_uses_edge_tts_and_sanitizes_marathi_codes(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    import sys
    import types

    calls: list[tuple[str, str]] = []

    class FakeCommunicate:
        def __init__(self, text: str, voice: str) -> None:
            calls.append((text, voice))

        async def stream(self):
            yield {"type": "WordBoundary", "offset": 0}
            yield {"type": "audio", "data": b"ID3-MP3-"}
            yield {"type": "audio", "data": b"AUDIO-BYTES"}

    fake_edge_tts = types.SimpleNamespace(Communicate=FakeCommunicate)
    monkeypatch.setitem(sys.modules, "edge_tts", fake_edge_tts)

    client, _ = _make_client()

    mr_res = client.post(
        "/api/tts",
        json={
            "text": "ORD-2026-101 साठी २५ कापडी पिशव्या नोंदवल्या आहेत.",
            "lang": "mr-IN",
        },
    )
    assert mr_res.status_code == 200
    assert mr_res.headers["content-type"].startswith("audio/mpeg")
    assert mr_res.content == b"ID3-MP3-AUDIO-BYTES"
    assert calls[-1] == (
        "ऑर्डर १०१ साठी २५ कापडी पिशव्या नोंदवल्या आहेत.",
        "mr-IN-AarohiNeural",
    )

    hi_res = client.post(
        "/api/tts",
        json={"text": "ORD-2026-102 के लिए 15 जार दर्ज किए गए।", "lang": "hi-IN"},
    )
    assert hi_res.status_code == 200
    assert calls[-1][1] == "hi-IN-SwaraNeural"

    en_res = client.post(
        "/api/tts",
        json={"text": "Recorded 20 cotton bags.", "lang": "en-IN"},
    )
    assert en_res.status_code == 200
    assert calls[-1][1] == "en-IN-NeerjaNeural"

    empty_res = client.post("/api/tts", json={"text": "   ", "lang": "mr-IN"})
    assert empty_res.status_code == 400


def test_auth_session_token_issuance_and_live_mode_enforcement(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from fastapi import HTTPException
    from app.core import auth as core_auth

    client, _ = _make_client()

    bad_mobile = client.post(
        "/api/auth/session",
        json={"role": "leader", "mobileNumber": "12345"},
    )
    assert bad_mobile.status_code == 422

    session_res = client.post(
        "/api/auth/session",
        json={"role": "leader", "mobileNumber": "+91 9823011223"},
    )
    assert session_res.status_code == 200
    session_body = session_res.json()
    assert session_body["role"] == "leader"
    assert session_body["groupId"] == GROUP_1_ID
    assert session_body["accessToken"].count(".") == 2

    monkeypatch.setenv("MOCK_MODE", "false")

    assert client.get("/api/orders").status_code == 401
    authed_orders = client.get(
        "/api/orders",
        headers={"Authorization": f"Bearer {session_body['accessToken']}"},
    )
    assert authed_orders.status_code == 200
    assert len(authed_orders.json()) >= 1

    with pytest.raises(HTTPException) as exc_info:
        core_auth.get_stream_request_context(authorization=None, demo_role=None, token=None)
    assert exc_info.value.status_code == 401

    token_ctx = core_auth.get_stream_request_context(
        authorization=None, demo_role=None, token=session_body["accessToken"]
    )
    assert token_ctx.group_id == GROUP_1_ID
    assert token_ctx.role == "leader"


def test_buyer_payment_token_security_currency_and_duplicate_guards(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    client, _ = _make_client()

    # Cross-group cannot mint buyer payment links for another SHG
    g2_token = _make_bearer_token(
        sub=MEMBER_G2_LEADER_ID, group_id=GROUP_2_ID, role="leader"
    )
    assert (
        client.get(
            f"/api/orders/{ORDER_G1_FOOD_ID}/buyer-link",
            headers={"Authorization": f"Bearer {g2_token}"},
        ).status_code
        == 403
    )

    # Non-leader member cannot directly confirm buyer payment without signed buyer token
    assert (
        client.post(
            f"/api/buyer/orders/{ORDER_G1_FOOD_ID}/confirm-payment",
            json={"paymentRef": "UTR-MEMBER", "paidAmount": "26400.00"},
            headers={"X-Demo-Role": "member"},
        ).status_code
        == 403
    )

    link_res = client.get(
        f"/api/orders/{ORDER_G1_FOOD_ID}/buyer-link",
        headers={"X-Demo-Role": "leader"},
    )
    assert link_res.status_code == 200
    link_body = link_res.json()
    assert link_body["orderId"] == ORDER_G1_FOOD_ID
    assert f"/buyer/{ORDER_G1_FOOD_ID}?token=" in link_body["path"]
    payment_token = link_body["token"]

    monkeypatch.setenv("MOCK_MODE", "false")

    # Unauthenticated buyer portal reads/writes fail in live mode
    assert client.get(f"/api/buyer/orders/{ORDER_G1_FOOD_ID}").status_code == 401
    assert (
        client.post(
            f"/api/buyer/orders/{ORDER_G1_FOOD_ID}/confirm-payment",
            json={"paymentRef": "UTR-UNAUTH", "paidAmount": "26400.00"},
        ).status_code
        == 401
    )

    # Tampered token or cross-order token fails with 403
    assert (
        client.post(
            f"/api/buyer/orders/{ORDER_G1_FOOD_ID}/confirm-payment",
            json={
                "paymentRef": "UTR-BAD",
                "paidAmount": "26400.00",
                "paymentToken": f"{payment_token}tamper",
            },
        ).status_code
        == 403
    )
    assert (
        client.get(
            f"/api/buyer/orders/{ORDER_G1_GARMENTS_ID}",
            params={"token": payment_token},
        ).status_code
        == 403
    )

    # Valid signed buyer link allows read
    read_res = client.get(
        f"/api/buyer/orders/{ORDER_G1_FOOD_ID}",
        params={"token": payment_token},
    )
    assert read_res.status_code == 200
    assert read_res.json()["order"]["id"] == ORDER_G1_FOOD_ID

    # Invalid currency strings / non-positive paidAmount fail schema validation
    for bad_amount in ("0.00", "-250", "abc"):
        invalid_res = client.post(
            f"/api/buyer/orders/{ORDER_G1_FOOD_ID}/confirm-payment",
            json={
                "paymentRef": "UTR-ZERO",
                "paidAmount": bad_amount,
                "paymentToken": payment_token,
            },
        )
        assert invalid_res.status_code == 422

    # Valid signed buyer confirmation succeeds once, then rejects duplicates
    ok_res = client.post(
        f"/api/buyer/orders/{ORDER_G1_FOOD_ID}/confirm-payment",
        json={
            "paymentRef": "UTR-VALID-991",
            "paidAmount": "26400.00",
            "paymentToken": payment_token,
        },
    )
    assert ok_res.status_code == 200
    assert ok_res.json()["buyerPaid"] is True
    assert ok_res.json()["paymentRef"] == "UTR-VALID-991"

    dup_res = client.post(
        f"/api/buyer/orders/{ORDER_G1_FOOD_ID}/confirm-payment",
        json={
            "paymentRef": "UTR-DUP-992",
            "paidAmount": "26400.00",
            "paymentToken": payment_token,
        },
    )
    assert dup_res.status_code == 400
    assert "already" in dup_res.json()["detail"].lower()


def test_costing_snapshots_get_and_sse_bearer_auth(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    client, _ = _make_client()

    snap_res = client.post(
        "/api/costing/snapshots",
        json={
            "orderId": ORDER_G1_GARMENTS_ID,
            "version": 2,
            "orderName": "Handloom Cotton Tote Sets",
            "orderQuantity": 100,
            "totalCost": "17500.00",
            "recommendedPrice": "21000.00",
            "buyerOffer": "19500.00",
            "status": "below_target",
        },
    )
    assert snap_res.status_code == 201

    list_res = client.get(
        f"/api/costing/snapshots?orderId={ORDER_G1_GARMENTS_ID}"
    )
    assert list_res.status_code == 200
    snaps = list_res.json()
    assert len(snaps) == 1
    assert snaps[0]["version"] == 2
    assert snaps[0]["totalCost"] == "17500.00"

    monkeypatch.setenv("MOCK_MODE", "false")
    assert client.get("/api/agents/stream?once=true").status_code == 401

    token = _make_bearer_token(
        sub="22222222-2222-4222-8222-000000000001", group_id=GROUP_1_ID, role="leader"
    )
    stream_res = client.get(
        "/api/agents/stream?once=true&maxEvents=1",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert stream_res.status_code == 200
    assert "data:" in stream_res.text


def test_mobile_sms_otp_send_verify_and_provider_dispatch(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    import httpx

    client, _ = _make_client()

    # 1. Mock mode returns devOtp and rejects wrong OTP, accepts valid OTP once, enforces cooldown
    send_res = client.post(
        "/api/auth/otp/send",
        json={"mobileNumber": "+91 9823011223", "role": "member"},
    )
    assert send_res.status_code == 200
    send_body = send_res.json()
    assert send_body["maskedMobile"] == "+91******1223"
    assert send_body["provider"] == "mock"
    assert len(send_body["devOtp"]) == 6

    # Immediate resend hits 30s cooldown
    cooldown_res = client.post(
        "/api/auth/otp/send",
        json={"mobileNumber": "9823011223", "role": "member"},
    )
    assert cooldown_res.status_code == 400
    assert "wait" in cooldown_res.json()["detail"].lower()

    # Wrong OTP is rejected
    bad_verify = client.post(
        "/api/auth/otp/verify",
        json={
            "challengeId": send_body["challengeId"],
            "mobileNumber": "9823011223",
            "otp": "000000" if send_body["devOtp"] != "000000" else "111111",
        },
    )
    assert bad_verify.status_code == 400

    # Valid OTP issues a valid Bearer JWT and consumes the challenge
    ok_verify = client.post(
        "/api/auth/otp/verify",
        json={
            "challengeId": send_body["challengeId"],
            "mobileNumber": "9823011223",
            "otp": send_body["devOtp"],
        },
    )
    assert ok_verify.status_code == 200
    verify_body = ok_verify.json()
    assert verify_body["role"] == "member"
    assert verify_body["accessToken"].count(".") == 2

    # Replay of already-consumed OTP fails
    replay = client.post(
        "/api/auth/otp/verify",
        json={
            "challengeId": send_body["challengeId"],
            "mobileNumber": "9823011223",
            "otp": send_body["devOtp"],
        },
    )
    assert replay.status_code == 400

    # 2. Live SMS provider dispatch (Fast2SMS) hides devOtp and sends real HTTP POST
    monkeypatch.setenv("MOCK_MODE", "false")
    monkeypatch.setenv("SMS_PROVIDER", "fast2sms")
    monkeypatch.setenv("FAST2SMS_API_KEY", "test-fast2sms-key")

    sent_requests: list[dict[str, object]] = []

    class FakeResp:
        status_code = 200
        text = '{"return": true, "request_id": "f2s-123"}'

        def json(self) -> dict[str, object]:
            return {"return": True, "request_id": "f2s-123"}

    def fake_httpx_post(url: str, **kwargs: object) -> FakeResp:
        sent_requests.append({"url": url, **kwargs})
        return FakeResp()

    monkeypatch.setattr(httpx, "post", fake_httpx_post)

    live_send = client.post(
        "/api/auth/otp/send",
        json={"mobileNumber": "9823000001", "role": "leader"},
    )
    assert live_send.status_code == 200
    live_body = live_send.json()
    assert live_body["provider"] == "fast2sms"
    assert live_body["devOtp"] is None
    assert len(sent_requests) == 1
    assert sent_requests[0]["url"] == "https://www.fast2sms.com/dev/bulkV2"


def test_security_jwt_signature_live_otp_scoping_and_rbac_hardening(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from datetime import datetime, timedelta, timezone
    import httpx
    from app.core.auth import DEMO_ACCOUNTS

    client, db = _make_client()

    # 1. Demo reset is leader-only, mock-mode-only, and scoped to ctx.group_id
    assert (
        client.post("/api/demo/reset", headers={"X-Demo-Role": "member"}).status_code
        == 403
    )
    assert (
        client.post("/api/demo/reset", headers={"X-Demo-Role": "checker"}).status_code
        == 403
    )

    g2_before = db._conn.execute(
        "SELECT title FROM orders WHERE group_id = ?", (GROUP_2_ID,)
    ).fetchall()
    assert len(g2_before) >= 1
    db._conn.execute(
        "UPDATE orders SET title = ? WHERE id = ?",
        ("Group 2 Preserved Title", ORDER_G2_FOOD_ID),
    )
    db._conn.commit()
    assert client.post("/api/demo/reset").status_code == 200
    g2_after = db._conn.execute(
        "SELECT title FROM orders WHERE id = ?", (ORDER_G2_FOOD_ID,)
    ).fetchone()
    assert g2_after is not None and g2_after["title"] == "Group 2 Preserved Title"

    # 2. Proposal voting blocks checker (403), duplicate member votes (400), and post-decision edits (400)
    assert (
        client.post(
            f"/api/proposals/{PROPOSAL_G1_PAYOUT_ID}/decision",
            json={"decision": "approved", "channel": "app"},
            headers={"X-Demo-Role": "checker"},
        ).status_code
        == 403
    )
    first_vote = client.post(
        f"/api/proposals/{PROPOSAL_G1_PAYOUT_ID}/decision",
        json={"decision": "approved", "channel": "app"},
        headers={"X-Demo-Role": "member"},
    )
    assert first_vote.status_code == 200
    dup_vote = client.post(
        f"/api/proposals/{PROPOSAL_G1_PAYOUT_ID}/decision",
        json={"decision": "approved", "channel": "app"},
        headers={"X-Demo-Role": "member"},
    )
    assert dup_vote.status_code == 400
    assert "already voted" in dup_vote.json()["detail"].lower()

    # 3. Non-leader memberId spoofing is blocked across work logs, disputes, and SMS approvals
    leader_id, _ = DEMO_ACCOUNTS["leader"]
    member_id, _ = DEMO_ACCOUNTS["member"]
    assert (
        client.post(
            "/api/work-logs",
            json={
                "orderId": ORDER_G1_FOOD_ID,
                "taskName": "Labeling",
                "memberId": leader_id,
                "unitsCompleted": 5,
            },
            headers={"X-Demo-Role": "member"},
        ).status_code
        == 403
    )
    assert (
        client.post(
            "/api/work-logs",
            json={
                "orderId": ORDER_G1_FOOD_ID,
                "taskName": "Labeling",
                "memberId": member_id,
                "unitsCompleted": 5,
            },
            headers={"X-Demo-Role": "member"},
        ).status_code
        == 201
    )
    assert (
        client.post(
            f"/api/orders/{ORDER_G1_FOOD_ID}/disputes",
            json={"reason": "Rate mismatch", "memberId": leader_id},
            headers={"X-Demo-Role": "member"},
        ).status_code
        == 403
    )
    assert (
        client.post(
            "/api/approvals/sms",
            json={
                "proposalId": PROPOSAL_G1_PAYOUT_ID,
                "memberId": leader_id,
                "smsText": "YES 1",
            },
            headers={"X-Demo-Role": "member"},
        ).status_code
        == 403
    )

    # 4. OTP sends: prior unconsumed OTP invalidation & non-blocking HTTP dispatch outside db._lock
    first_otp = client.post(
        "/api/auth/otp/send",
        json={"mobileNumber": "9811002233", "role": "member"},
    ).json()
    past_created = (
        (datetime.now(timezone.utc) - timedelta(seconds=35))
        .isoformat()
        .replace("+00:00", "Z")
    )
    db._conn.execute(
        "UPDATE otp_challenges SET created_at = ? WHERE id = ?",
        (past_created, first_otp["challengeId"]),
    )
    db._conn.commit()
    second_otp = client.post(
        "/api/auth/otp/send",
        json={"mobileNumber": "9811002233", "role": "member"},
    ).json()
    assert second_otp["challengeId"] != first_otp["challengeId"]
    old_verify = client.post(
        "/api/auth/otp/verify",
        json={
            "challengeId": first_otp["challengeId"],
            "mobileNumber": "9811002233",
            "otp": first_otp["devOtp"],
        },
    )
    assert old_verify.status_code == 400
    assert "already been used" in old_verify.json()["detail"].lower()

    # 5. Live mode guards: forged JWTs (401), missing exp (401), /auth/session (403), /demo/reset (403), devOtp hidden, and lock released during HTTP SMS send
    monkeypatch.setenv("MOCK_MODE", "false")
    monkeypatch.setenv("SMS_PROVIDER", "mock")

    hdr = base64.urlsafe_b64encode(
        json.dumps({"alg": "HS256", "typ": "JWT"}).encode("utf-8")
    ).rstrip(b"=").decode("ascii")
    pay_no_exp = base64.urlsafe_b64encode(
        json.dumps({"sub": leader_id, "group_id": GROUP_1_ID, "role": "leader"}).encode("utf-8")
    ).rstrip(b"=").decode("ascii")
    forged = f"{hdr}.{pay_no_exp}.demo-signature"
    assert (
        client.get("/api/orders", headers={"Authorization": f"Bearer {forged}"}).status_code
        == 401
    )

    # Signed token without exp claim is also rejected
    from app.core.auth import _sign_hmac
    from app.core.config import get_settings

    signed_no_exp = f"{hdr}.{pay_no_exp}.{_sign_hmac(f'{hdr}.{pay_no_exp}', get_settings().auth_secret)}"
    assert (
        client.get(
            "/api/orders", headers={"Authorization": f"Bearer {signed_no_exp}"}
        ).status_code
        == 401
    )

    assert (
        client.post("/api/auth/session", json={"role": "leader"}).status_code == 403
    )
    valid_leader_tok = _make_bearer_token(
        sub=leader_id, group_id=GROUP_1_ID, role="leader"
    )
    assert (
        client.post(
            "/api/demo/reset",
            headers={"Authorization": f"Bearer {valid_leader_tok}"},
        ).status_code
        == 403
    )

    # Unregistered mobile is blocked in live mode (403)
    unreg_otp = client.post(
        "/api/auth/otp/send",
        json={"mobileNumber": "9822003344", "role": "leader"},
    )
    assert unreg_otp.status_code == 403

    # Registered member mobile hides devOtp even with SMS_PROVIDER=mock
    live_mock_otp = client.post(
        "/api/auth/otp/send",
        json={"mobileNumber": "9823000001", "role": "leader"},
    )
    assert live_mock_otp.status_code == 200
    assert live_mock_otp.json()["devOtp"] is None

    monkeypatch.setenv("SMS_PROVIDER", "fast2sms")
    monkeypatch.setenv("FAST2SMS_API_KEY", "test-fast2sms-key")
    lock_held_during_http: list[bool] = []

    class FakeResp2:
        status_code = 200
        text = '{"return": true}'

        def json(self) -> dict[str, object]:
            return {"return": True, "request_id": "f2s-lock-check"}

    def lock_checking_post(url: str, **kwargs: object) -> FakeResp2:
        lock_held_during_http.append(bool(db._lock._is_owned()))  # type: ignore[attr-defined]
        return FakeResp2()

    monkeypatch.setattr(httpx, "post", lock_checking_post)
    lock_test_res = client.post(
        "/api/auth/otp/send",
        json={"mobileNumber": "9823000002", "role": "member"},
    )
    assert lock_test_res.status_code == 200
    assert lock_held_during_http == [False]


def test_section_ab_onboarding_rework_resolution_caps_and_schema_parity(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from datetime import datetime, timedelta, timezone
    from pathlib import Path

    client, db = _make_client()

    # 1. Postgres schema parity check for all 6 operational tables & new columns
    root = Path(__file__).resolve().parents[2]
    pg_sql = (root / "database" / "supabase_postgres_schema.sql").read_text(
        encoding="utf-8"
    )
    for table_name in (
        "buyer_payments",
        "material_stock",
        "costing_snapshots",
        "allocation_approvals",
        "evidence_proofs",
        "otp_challenges",
    ):
        assert f"CREATE TABLE IF NOT EXISTS {table_name}" in pg_sql
        assert f"ALTER TABLE {table_name} ENABLE ROW LEVEL SECURITY" in pg_sql
    assert "mobile_e164 TEXT" in pg_sql
    assert "labor_rate_per_unit NUMERIC(14, 2)" in pg_sql
    assert "resolved_quantity INTEGER" in pg_sql

    # 2. Self-serve group registration + member onboarding/update/deactivation + live OTP binding
    reg_res = client.post(
        "/api/auth/register-group",
        json={
            "groupName": "Navchetna Mahila Bachat Gat",
            "primaryLanguage": "mr",
            "leaderName": "Sunita Tai",
            "leaderMobile": "9876500111",
        },
    )
    assert reg_res.status_code == 201
    reg_body = reg_res.json()
    new_gid = reg_body["group"]["id"]
    new_leader_tok = reg_body["session"]["accessToken"]
    new_headers = {"Authorization": f"Bearer {new_leader_tok}"}

    # New group sees only its own group, isolated from Group 1 orders
    assert client.get("/api/orders", headers=new_headers).json() == []
    assert client.get("/api/groups", headers=new_headers).json()[0]["id"] == new_gid

    # Onboard member with phone, update availability, then deactivate
    mem_res = client.post(
        "/api/members",
        json={
            "name": "Meena More",
            "role": "member",
            "mobileNumber": "9876500222",
            "skills": ["stitching"],
            "availableCapacity": 40,
            "language": "mr",
        },
        headers=new_headers,
    )
    assert mem_res.status_code == 201
    mem_obj = mem_res.json()
    assert mem_obj["mobileNumber"] == "+91******0222"

    patch_mem = client.patch(
        f"/api/members/{mem_obj['id']}",
        json={"isAvailable": False, "availableCapacity": 55},
        headers=new_headers,
    )
    assert patch_mem.status_code == 200
    assert patch_mem.json()["isAvailable"] is False
    assert patch_mem.json()["remainingCapacity"] == 0

    # Live mode OTP binds strictly to DB member role/group even if client claims role="leader"
    monkeypatch.setenv("MOCK_MODE", "false")
    assert (
        client.post(
            "/api/auth/otp/send",
            json={"mobileNumber": "9876599999", "role": "leader"},
        ).status_code
        == 403
    )

    send_mem = client.post(
        "/api/auth/otp/send",
        json={"mobileNumber": "9876500222", "role": "leader"},
    )
    assert send_mem.status_code == 200
    # Grab challenge code by hashing / or verify via db row in live mode test:
    chg_id = send_mem.json()["challengeId"]
    ok_otp = "456789"
    db._conn.execute(
        "UPDATE otp_challenges SET otp_hash = ? WHERE id = ?",
        (db._hash_otp(chg_id, "+919876500222", ok_otp), chg_id),
    )
    db._conn.commit()
    verify_mem = client.post(
        "/api/auth/otp/verify",
        json={"challengeId": chg_id, "mobileNumber": "9876500222", "otp": ok_otp},
    )
    assert verify_mem.status_code == 200
    v_body = verify_mem.json()
    assert v_body["role"] == "member"
    assert v_body["groupId"] == new_gid
    assert v_body["memberId"] == mem_obj["id"]

    # Deactivating member blocks future OTP login in live mode
    assert client.delete(f"/api/members/{mem_obj['id']}", headers=new_headers).status_code == 200
    assert (
        client.post(
            "/api/auth/otp/send",
            json={"mobileNumber": "9876500222", "role": "member"},
        ).status_code
        == 403
    )
    monkeypatch.setenv("MOCK_MODE", "true")

    # 3. Rework resolution unlocks ORD-2026-102 dispatch readiness
    food_qc = client.get(f"/api/orders/{ORDER_G1_FOOD_ID}/quality-checks").json()
    assert food_qc["readiness"]["rework_quantity"] == 6
    assert food_qc["readiness"]["dispatch_ready"] is False
    rw_id = food_qc["reworkRecords"][0]["id"]

    # Log remaining 16 jars (104 -> 120) and pass remaining 8 + 16 = 24 pending inspection
    assert (
        client.post(
            "/api/work-logs",
            json={"orderId": ORDER_G1_FOOD_ID, "unitsCompleted": 16, "unit": "jars"},
            headers={"X-Demo-Role": "member"},
        ).status_code
        == 201
    )
    assert (
        client.post(
            f"/api/orders/{ORDER_G1_FOOD_ID}/quality-checks",
            json={"grade": "A", "quantity": 24, "label": "Remaining Batch Inspection"},
            headers={"X-Demo-Role": "checker"},
        ).status_code
        == 201
    )
    # Resolving all 6 rework jars marks qualityPassed=True & dispatchReady=True
    resolved = client.post(
        f"/api/orders/{ORDER_G1_FOOD_ID}/rework/{rw_id}/resolve",
        json={"acceptedQuantity": 6, "rejectedQuantity": 0, "notes": "Clean labels re-applied"},
        headers={"X-Demo-Role": "checker"},
    )
    assert resolved.status_code == 200
    res_ready = resolved.json()["readiness"]
    assert res_ready["rework_quantity"] == 0
    assert res_ready["accepted_quantity"] == 120
    assert res_ready["dispatch_ready"] is True

    # 4. Over-reporting caps, material stock auto-deduction, labor vs COGS piece rate, allocation load, expired proposal
    ord_res = client.post(
        "/api/orders",
        json={
            "title": "Quilted Bags Batch",
            "category": "garments",
            "quantity": 50,
            "unit": "sets",
            "quotedRatePerUnit": "220.00",
        },
        headers=new_headers,
    )
    assert ord_res.status_code == 201
    new_oid = ord_res.json()["id"]

    # Cost estimate sets laborRatePerUnit = 80.00 (4000 / 50), separate from COGS 180.00
    ce_res = client.post(
        f"/api/orders/{new_oid}/cost-estimate",
        json={
            "orderQuantity": 50,
            "materials": [{"name": "Cotton", "quantity": 50, "rate": "80.00", "unit": "m"}],
            "labourTotal": "4000.00",
            "sharedOverheadCost": "1000.00",
        },
        headers=new_headers,
    )
    assert ce_res.status_code == 201
    assert ce_res.json()["laborRatePerUnit"] == "80.00"
    assert ce_res.json()["costPerUnit"] == "180.00"

    # Seed material stock and onboard worker, then verify allocation decrements remaining capacity & work log deducts stock
    client.post(
        f"/api/orders/{new_oid}/materials",
        json={"materialName": "Cotton Fabric", "unit": "m", "purchasedQty": 100, "consumedQty": 0, "unitCost": "80.00"},
        headers=new_headers,
    )
    worker = client.post(
        "/api/members",
        json={"name": "Sita Worker", "role": "member", "skills": ["stitching"], "availableCapacity": 50},
        headers=new_headers,
    ).json()

    alloc1 = client.post(
        f"/api/orders/{new_oid}/allocate",
        json={"requiredSkill": "stitching", "quantityRequired": 30},
        headers=new_headers,
    )
    assert alloc1.status_code == 200
    assert alloc1.json()["allocatedQuantity"] == 30

    # Concurrent second allocation for 30 units sees only 20 remaining capacity (cannot double-book 30 again)
    alloc2 = client.post(
        f"/api/orders/{new_oid}/allocate",
        json={"requiredSkill": "stitching", "quantityRequired": 30},
        headers=new_headers,
    )
    assert alloc2.status_code == 200
    assert alloc2.json()["allocatedQuantity"] == 20
    assert alloc2.json()["shortfallQuantity"] == 10

    # Work log > order.quantity blocked (400), valid 25 auto-deducts 50% of material stock (50m)
    assert (
        client.post(
            "/api/work-logs",
            json={"orderId": new_oid, "memberId": worker["id"], "unitsCompleted": 60, "unit": "sets"},
            headers=new_headers,
        ).status_code
        == 400
    )
    assert (
        client.post(
            "/api/work-logs",
            json={"orderId": new_oid, "memberId": worker["id"], "unitsCompleted": 25, "unit": "sets"},
            headers=new_headers,
        ).status_code
        == 201
    )
    mats_after = client.get(f"/api/orders/{new_oid}/materials", headers=new_headers).json()
    assert mats_after[0]["consumedQty"] == 50.0

    # QC inspection > logged units blocked (400)
    assert (
        client.post(
            f"/api/orders/{new_oid}/quality-checks",
            json={"grade": "A", "quantity": 30},
            headers=new_headers,
        ).status_code
        == 400
    )

    # Payout calculation uses worker piece rate 80.00, NOT COGS 180.00
    client.post(
        f"/api/orders/{new_oid}/quality-checks",
        json={"grade": "A", "quantity": 25},
        headers=new_headers,
    )
    payouts = client.get(f"/api/orders/{new_oid}/payouts", headers=new_headers).json()
    assert payouts["members"][0]["pieceRate"] == "80.00"
    assert payouts["totalNetPayout"] == "2000.00"

    # Expired proposal voting is blocked (400)
    exp_prop = client.post(
        "/api/proposals",
        json={"orderId": new_oid, "orderName": "Quilted Bags Batch", "orderQuantity": 50, "recommendedPrice": "11000.00"},
        headers=new_headers,
    ).json()
    past_iso = (
        (datetime.now(timezone.utc) - timedelta(hours=1))
        .isoformat()
        .replace("+00:00", "Z")
    )
    db._conn.execute("UPDATE proposals SET expires_at = ? WHERE id = ?", (past_iso, exp_prop["id"]))
    db._conn.commit()
    assert (
        client.post(
            f"/api/proposals/{exp_prop['id']}/decision",
            json={"decision": "approved"},
            headers=new_headers,
        ).status_code
        == 400
    )


def test_section_c_lot_defect_attribution_and_evidence_persistence() -> None:
    client, db = _make_client()

    # 1. Create a 2-worker order and allocate 50/50
    order_res = client.post(
        "/api/orders",
        json={
            "code": "ORD-SEC-C-1",
            "title": "Embroidered Scarves Batch",
            "category": "garments",
            "categoryLabel": "Garments & Stitching",
            "quantity": 100,
            "unit": "pieces",
            "deadlineDays": 12,
            "dueDate": "2026-12-28T10:00:00Z",
            "quotedRatePerUnit": "140.00",
            "buyerName": "LoomCraft Collective",
            "buyerType": "boutique",
        },
        headers={"X-Demo-Role": "leader"},
    )
    assert order_res.status_code == 201
    oid = order_res.json()["id"]

    assert (
        client.post(
            f"/api/orders/{oid}/cost-estimate",
            json={
                "orderQuantity": 100,
                "materials": [{"name": "Cotton silk", "quantity": 100, "rate": "30.00", "unit": "meters"}],
                "labourTotal": "6000.00",
            },
            headers={"X-Demo-Role": "leader"},
        ).status_code
        == 201
    )

    m_a = "22222222-2222-4222-8222-000000000002"
    m_b = "22222222-2222-4222-8222-000000000004"
    assert (
        client.post(
            "/api/allocation/approve",
            json={
                "orderId": oid,
                "requiredSkill": "stitching",
                "quantityRequired": 100,
                "dueDate": "2026-12-28",
                "assignments": [
                    {"memberId": m_a, "memberName": "Careful Worker A", "assignedQuantity": 50},
                    {"memberId": m_b, "memberName": "Worker B", "assignedQuantity": 50},
                ],
            },
            headers={"X-Demo-Role": "leader"},
        ).status_code
        == 201
    )
    assigns = client.get(f"/api/orders/{oid}/assignments").json()
    assign_by_member = {a["memberId"]: a["id"] for a in assigns}
    assert set(assign_by_member.keys()) == {m_a, m_b}

    # 2. Workers log against explicit assignmentId (quota enforced)
    assert (
        client.post(
            "/api/work-logs",
            json={
                "orderId": oid,
                "assignmentId": assign_by_member[m_a],
                "memberId": m_a,
                "unitsCompleted": 55,
                "unit": "pieces",
            },
            headers={"X-Demo-Role": "leader"},
        ).status_code
        == 400
    )
    wl_a = client.post(
        "/api/work-logs",
        json={
            "orderId": oid,
            "assignmentId": assign_by_member[m_a],
            "memberId": m_a,
            "unitsCompleted": 50,
            "unit": "pieces",
        },
        headers={"X-Demo-Role": "leader"},
    ).json()
    wl_b = client.post(
        "/api/work-logs",
        json={
            "orderId": oid,
            "assignmentId": assign_by_member[m_b],
            "memberId": m_b,
            "unitsCompleted": 50,
            "unit": "pieces",
        },
        headers={"X-Demo-Role": "leader"},
    ).json()

    # 3. QC inspects Worker A (50 A) and Worker B (40 A, 10 B rework) by workLogId
    assert (
        client.post(
            f"/api/orders/{oid}/quality-checks",
            json={"workLogId": wl_a["id"], "grade": "A", "quantity": 55},
            headers={"X-Demo-Role": "checker"},
        ).status_code
        == 400
    )
    assert (
        client.post(
            f"/api/orders/{oid}/quality-checks",
            json={"workLogId": wl_a["id"], "grade": "A", "quantity": 50},
            headers={"X-Demo-Role": "checker"},
        ).status_code
        == 201
    )
    qc_b_res = client.post(
        f"/api/orders/{oid}/quality-checks",
        json={
            "workLogId": wl_b["id"],
            "acceptedQuantity": 40,
            "reworkQuantity": 10,
            "rejectedQuantity": 0,
            "defectType": "hem_skip",
            "notes": "10 hems loose on B lot",
        },
        headers={"X-Demo-Role": "checker"},
    )
    assert qc_b_res.status_code == 201
    qc_b_body = qc_b_res.json()
    assert qc_b_body["qualityCheck"]["workLogId"] == wl_b["id"]
    assert qc_b_body["qualityCheck"]["assignmentId"] == assign_by_member[m_b]
    assert qc_b_body["qualityCheck"]["memberId"] == m_b
    assert qc_b_body["defect"]["workLogId"] == wl_b["id"]
    assert qc_b_body["defect"]["assignmentId"] == assign_by_member[m_b]
    assert qc_b_body["defect"]["memberId"] == m_b
    assert qc_b_body["rework"]["assignedMemberId"] == m_b

    # 4. Careful Worker A keeps full 50 accepted & 0 rework in payouts; only Worker B gets 10 rework
    payouts = client.get(f"/api/orders/{oid}/payouts", headers={"X-Demo-Role": "leader"}).json()
    payout_by_member = {m["memberId"]: m for m in payouts["members"]}
    assert payout_by_member[m_a]["acceptedQuantity"] == 50
    assert payout_by_member[m_a]["reworkQuantity"] == 0
    assert payout_by_member[m_a]["netAmount"] == "3000.00"
    assert payout_by_member[m_b]["acceptedQuantity"] == 40
    assert payout_by_member[m_b]["reworkQuantity"] == 10
    assert payout_by_member[m_b]["netAmount"] == "2400.00"

    # Resolving B's rework unlocks B's full 50 accepted payout without touching A
    rw_id = qc_b_body["rework"]["id"]
    assert (
        client.post(
            f"/api/orders/{oid}/rework/{rw_id}/resolve",
            json={"acceptedQuantity": 10, "rejectedQuantity": 0},
            headers={"X-Demo-Role": "checker"},
        ).status_code
        == 200
    )
    payouts_after = client.get(f"/api/orders/{oid}/payouts", headers={"X-Demo-Role": "leader"}).json()
    after_by_member = {m["memberId"]: m for m in payouts_after["members"]}
    assert after_by_member[m_a]["netAmount"] == "3000.00"
    assert after_by_member[m_b]["acceptedQuantity"] == 50
    assert after_by_member[m_b]["reworkQuantity"] == 0
    assert after_by_member[m_b]["netAmount"] == "3000.00"

    # 5. Evidence photo validation (blocks SVG & >650 KB bloat) and preserves imageDataUrl on reload
    assert (
        client.post(
            "/api/evidence",
            json={
                "orderId": oid,
                "proofType": "batch_completion",
                "caption": "Invalid SVG",
                "fileName": "bad.svg",
                "mimeType": "image/svg+xml",
                "originalBytes": 1200,
                "compressedBytes": 1200,
                "imageDataUrl": "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=",
            },
            headers={"X-Demo-Role": "checker"},
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/api/evidence",
            json={
                "orderId": oid,
                "proofType": "batch_completion",
                "caption": "Too huge",
                "fileName": "huge.jpg",
                "mimeType": "image/jpeg",
                "originalBytes": 2_000_000,
                "compressedBytes": 900_000,
                "imageDataUrl": "data:image/jpeg;base64," + ("A" * 1000),
            },
            headers={"X-Demo-Role": "checker"},
        ).status_code
        == 422
    )
    sample_url = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/"
    created_ev = client.post(
        "/api/evidence",
        json={
            "orderId": oid,
            "proofType": "batch_completion",
            "caption": "Packed scarves batch",
            "fileName": "scarves-batch.jpg",
            "mimeType": "image/jpeg",
            "originalBytes": 350000,
            "compressedBytes": 42000,
            "imageDataUrl": sample_url,
        },
        headers={"X-Demo-Role": "checker"},
    )
    assert created_ev.status_code == 201
    assert created_ev.json()["imageDataUrl"] == sample_url
    listed_ev = client.get("/api/evidence").json()["proofs"]
    matched_ev = next(p for p in listed_ev if p["id"] == created_ev.json()["id"])
    assert matched_ev["imageDataUrl"] == sample_url


def test_section_d_buyer_installments_disputes_and_payout_gate() -> None:
    client, _ = _make_client()
    member_id = "22222222-2222-4222-8222-000000000002"

    # 1. Create an order, set cost estimate (100 * 60.00 labour = 6000), allocate, log work, pass QC
    created = client.post(
        "/api/orders",
        json={
            "code": "ORD-SEC-D-1",
            "title": "Section D Settlement Batch",
            "category": "garments",
            "categoryLabel": "Garments & Stitching",
            "quantity": 100,
            "unit": "pieces",
            "deadlineDays": 12,
            "dueDate": "2026-12-30T10:00:00Z",
            "quotedRatePerUnit": "100.00",
            "buyerName": "Pune Mart",
            "buyerType": "boutique",
        },
        headers={"X-Demo-Role": "leader"},
    )
    assert created.status_code == 201
    oid = created.json()["id"]

    assert (
        client.post(
            f"/api/orders/{oid}/cost-estimate",
            json={
                "orderQuantity": 100,
                "materials": [{"name": "Fabric", "quantity": 100, "rate": "20.00", "unit": "meters"}],
                "labourTotal": "6000.00",
            },
            headers={"X-Demo-Role": "leader"},
        ).status_code
        == 201
    )
    assert (
        client.post(
            "/api/allocation/approve",
            json={
                "orderId": oid,
                "requiredSkill": "stitching",
                "quantityRequired": 100,
                "dueDate": "2026-12-30",
                "assignments": [
                    {"memberId": member_id, "memberName": "Sunita Jadhav", "assignedQuantity": 100}
                ],
            },
            headers={"X-Demo-Role": "leader"},
        ).status_code
        == 201
    )
    assign_id = client.get(f"/api/orders/{oid}/assignments").json()[0]["id"]
    wl_res = client.post(
        "/api/work-logs",
        json={
            "orderId": oid,
            "assignmentId": assign_id,
            "memberId": member_id,
            "unitsCompleted": 100,
            "unit": "pieces",
        },
        headers={"X-Demo-Role": "member"},
    )
    assert wl_res.status_code == 201
    wl_id = wl_res.json()["id"]

    assert (
        client.post(
            f"/api/orders/{oid}/quality-checks",
            json={
                "workLogId": wl_id,
                "acceptedQuantity": 100,
                "reworkQuantity": 0,
                "rejectedQuantity": 0,
            },
            headers={"X-Demo-Role": "checker"},
        ).status_code
        == 201
    )

    # 2. Buyer UTR validation & multi-installment accumulation (totalAmount = 10000.00)
    bad_empty = client.post(
        f"/api/buyer/orders/{oid}/confirm-payment",
        json={"payerName": "Pune Mart", "paymentRef": "   ", "paidAmount": "4000.00"},
    )
    assert bad_empty.status_code == 422

    bad_utr = client.post(
        f"/api/buyer/orders/{oid}/confirm-payment",
        json={"payerName": "Pune Mart", "paymentRef": "UTR-ABCD", "paidAmount": "4000.00"},
    )
    assert bad_utr.status_code == 400

    partial = client.post(
        f"/api/buyer/orders/{oid}/confirm-payment",
        json={"payerName": "Pune Mart", "paymentRef": "UTR-PART-01", "paidAmount": "4000.00"},
    )
    assert partial.status_code == 200
    p_body = partial.json()
    assert p_body["buyerPaid"] is False
    assert p_body["paymentStatus"] == "partial"
    assert p_body["totalPaidAmount"] == "4000.00"
    assert p_body["remainingBalance"] == "6000.00"
    assert len(p_body["payments"]) == 1

    # Duplicate reference & overpayment are rejected
    assert (
        client.post(
            f"/api/buyer/orders/{oid}/confirm-payment",
            json={"payerName": "Pune Mart", "paymentRef": "UTR-PART-01", "paidAmount": "6000.00"},
        ).status_code
        == 400
    )
    assert (
        client.post(
            f"/api/buyer/orders/{oid}/confirm-payment",
            json={"payerName": "Pune Mart", "paymentRef": "UTR-OVER-99", "paidAmount": "7000.00"},
        ).status_code
        == 400
    )

    settled = client.post(
        f"/api/buyer/orders/{oid}/confirm-payment",
        json={"payerName": "Pune Mart", "paymentRef": "UTR-BAL-02", "paidAmount": "6000.00"},
    )
    assert settled.status_code == 200
    s_body = settled.json()
    assert s_body["buyerPaid"] is True
    assert s_body["paymentStatus"] == "paid"
    assert s_body["totalPaidAmount"] == "10000.00"
    assert s_body["remainingBalance"] == "0.00"
    assert len(s_body["payments"]) == 2

    # 3. Open dispute blocks payout release; resolving updates bonus/deduction and unblocks release
    dispute_res = client.post(
        f"/api/orders/{oid}/disputes",
        json={"memberId": member_id, "reason": "Verify packaging bonus and jar deduction"},
        headers={"X-Demo-Role": "member"},
    )
    assert dispute_res.status_code == 201
    dispute_id = dispute_res.json()["id"]

    # Member cannot resolve own dispute
    assert (
        client.post(
            f"/api/orders/{oid}/disputes/{dispute_id}/resolve",
            json={"resolutionNotes": "Self approve", "bonusAmount": "500.00", "deductionAmount": "0.00"},
            headers={"X-Demo-Role": "member"},
        ).status_code
        == 403
    )

    # Approve payout is blocked while open dispute exists
    blocked_approve = client.post(
        f"/api/orders/{oid}/payouts/approve",
        json={},
        headers={"X-Demo-Role": "leader"},
    )
    assert blocked_approve.status_code == 409
    assert "open dispute" in blocked_approve.json()["detail"].lower()

    # Leader resolves dispute with Rs. 150 bonus & Rs. 50 deduction
    resolved = client.post(
        f"/api/orders/{oid}/disputes/{dispute_id}/resolve",
        json={
            "resolutionNotes": "Confirmed bonus for neat labels and small jar break deduction.",
            "bonusAmount": "150.00",
            "deductionAmount": "50.00",
        },
        headers={"X-Demo-Role": "leader"},
    )
    assert resolved.status_code == 200
    r_body = resolved.json()
    assert r_body["status"] == "resolved"
    assert r_body["bonusAmount"] == "150.00"
    assert r_body["deductionAmount"] == "50.00"

    payouts = client.get(f"/api/orders/{oid}/payouts", headers={"X-Demo-Role": "leader"}).json()
    assert payouts["openDisputeCount"] == 0
    m_item = next(m for m in payouts["members"] if m["memberId"] == member_id)
    assert m_item["bonus"] == "150.00"
    assert m_item["deductions"] == "50.00"
    # Base 100 * 60 = 6000.00 + 150.00 - 50.00 = 6100.00
    assert m_item["netAmount"] == "6100.00"

    # Now payout release approval succeeds cleanly
    approved = client.post(
        f"/api/orders/{oid}/payouts/approve",
        json={},
        headers={"X-Demo-Role": "leader"},
    )
    assert approved.status_code == 200
    assert approved.json()["quorumApproved"] is True


def test_section_e_offline_idempotency_voice_audio_persistent_checkpoints_rag_pdf_and_sse_reconnect(
    tmp_path,
) -> None:
    from pathlib import Path
    from app.agents import resume_agent_workflow, run_agent_workflow
    from app.core.auth import RequestContext

    # 1. Persistent file-backed SQLite DB to test restart durability across DB instances
    db_file = Path(tmp_path) / "unnati_restart.db"
    db1 = UnnatiDatabase(db_path=str(db_file))
    app1 = create_app()
    app1.dependency_overrides[get_db] = lambda: db1
    client1 = TestClient(app1)

    # 2. Idempotency-Key deduplication on /orders, /materials, /proposals/{id}/decision, and cross-group guard
    order_key = f"idem-order-{uuid.uuid4()}"
    order_payload = {
        "code": "ORD-SEC-E-1",
        "title": "Section E Idempotent Scarf Lot",
        "category": "garments",
        "categoryLabel": "Garments & Stitching",
        "quantity": 40,
        "unit": "pieces",
        "deadlineDays": 10,
        "dueDate": "2026-12-30T10:00:00Z",
        "quotedRatePerUnit": "120.00",
        "buyerName": "Satara Weavers",
        "buyerType": "boutique",
    }
    o1 = client1.post(
        "/api/orders",
        json=order_payload,
        headers={"X-Demo-Role": "leader", "Idempotency-Key": order_key},
    )
    assert o1.status_code == 201
    o2 = client1.post(
        "/api/orders",
        json=order_payload,
        headers={"X-Demo-Role": "leader", "Idempotency-Key": order_key},
    )
    assert o2.status_code == 201
    assert o1.json()["id"] == o2.json()["id"]
    oid = o1.json()["id"]

    # Reusing another group's Idempotency-Key is blocked with 403
    g2_token = _make_bearer_token(
        sub=MEMBER_G2_LEADER_ID, group_id=GROUP_2_ID, role="leader"
    )
    assert (
        client1.post(
            "/api/orders",
            json=order_payload,
            headers={
                "Authorization": f"Bearer {g2_token}",
                "Idempotency-Key": order_key,
            },
        ).status_code
        == 403
    )

    mat_key = f"idem-mat-{uuid.uuid4()}"
    m1 = client1.post(
        f"/api/orders/{oid}/materials",
        json={
            "materialName": "Khadi Cotton",
            "unit": "meters",
            "requiredQty": 50,
            "purchasedQty": 50,
            "consumedQty": 10,
            "costPerUnit": "40.00",
        },
        headers={"X-Demo-Role": "leader", "Idempotency-Key": mat_key},
    )
    m2 = client1.post(
        f"/api/orders/{oid}/materials",
        json={
            "materialName": "Khadi Cotton",
            "unit": "meters",
            "requiredQty": 50,
            "purchasedQty": 50,
            "consumedQty": 10,
            "costPerUnit": "40.00",
        },
        headers={"X-Demo-Role": "leader", "Idempotency-Key": mat_key},
    )
    assert m1.status_code == 201
    assert m2.status_code == 201
    assert m1.json()["id"] == m2.json()["id"]
    assert len(client1.get(f"/api/orders/{oid}/materials").json()) == 1

    # 3. Audio upload STT endpoint (/api/voice/intake-audio) handles recorded binary audio cleanly
    audio_res = client1.post(
        "/api/voice/intake-audio",
        files={"file": ("clip.webm", b"WEBM_FAKE_AUDIO_BYTES_123456", "audio/webm")},
        data={"locale": "mr-IN", "mimeType": "audio/webm"},
        headers={"X-Demo-Role": "member"},
    )
    assert audio_res.status_code == 200
    a_body = audio_res.json()
    assert a_body["locale"] == "mr"
    assert a_body["extracted"]["sourceType"] == "audio"
    assert a_body["extracted"]["audioBytes"] == len(b"WEBM_FAKE_AUDIO_BYTES_123456")
    assert a_body["extracted"]["quantityDone"] is not None

    # 4. Persistent SQLite LangGraph checkpoints & persistent RAG PDF upload across DB restart
    ctx1 = RequestContext(
        user_id="22222222-2222-4222-8222-000000000001",
        group_id=GROUP_1_ID,
        role="leader",
        is_mock_mode=True,
    )
    paused = run_agent_workflow(
        trigger_event="order_created",
        ctx=ctx1,
        order_id=oid,
        language="en",
        thread_id="thread-sec-e-restart",
        db=db1,
    )
    assert paused["status"] == "waiting_human"

    minimal_pdf = (
        b"%PDF-1.4\n"
        b"1 0 obj << /Type /Catalog >> endobj\n"
        b"2 0 obj << /Length 96 >> stream\n"
        b"BT /F1 12 Tf 72 720 Td (Solar Dryer Packaging Spec requires food grade foil bags and 400g net fill.) Tj ET\n"
        b"endstream endobj\n%%EOF"
    )
    ingest_res = client1.post(
        "/api/rag/ingest-pdf",
        files={"file": ("dryer-spec.pdf", minimal_pdf, "application/pdf")},
        data={
            "title": "Solar Dryer Packaging Manual",
            "docType": "buyer_spec",
            "language": "en",
        },
        headers={"X-Demo-Role": "leader"},
    )
    assert ingest_res.status_code == 201
    assert ingest_res.json()["chunksCreated"] >= 1

    # Simulate full process restart by opening a fresh UnnatiDatabase & FastAPI app on the same SQLite file
    db2 = UnnatiDatabase(db_path=str(db_file))
    app2 = create_app()
    app2.dependency_overrides[get_db] = lambda: db2
    client2 = TestClient(app2)

    resumed = resume_agent_workflow(
        thread_id="thread-sec-e-restart",
        decision="approved",
        ctx=ctx1,
        channel="app",
        comment="Approved after server restart",
        db=db2,
    )
    assert resumed["status"] == "completed"

    rag_res = client2.post(
        "/api/rag/query",
        json={
            "query": "What does Solar Dryer Packaging Spec require?",
            "topK": 3,
            "docType": "buyer_spec",
            "language": "en",
        },
        headers={"X-Demo-Role": "member"},
    )
    assert rag_res.status_code == 200
    assert rag_res.json()["found"] is True
    assert "foil" in rag_res.json()["answer"].lower()
    assert any(
        d["docId"] == ingest_res.json()["docId"]
        for d in client2.get("/api/rag/documents").json()
    )

    # 5. SSE Last-Event-ID reconnect skips previously received timeline events
    first_stream = client2.get(
        "/api/agents/stream",
        params={"orderId": oid, "once": "true"},
        headers={"X-Demo-Role": "leader"},
    )
    assert first_stream.status_code == 200
    id_lines = [
        line.split("id: ", 1)[1].strip()
        for line in first_stream.text.splitlines()
        if line.startswith("id: ")
    ]
    assert len(id_lines) >= 2
    resumed_stream = client2.get(
        "/api/agents/stream",
        params={"orderId": oid, "once": "true"},
        headers={"X-Demo-Role": "leader", "Last-Event-ID": id_lines[0]},
    )
    assert resumed_stream.status_code == 200
    resumed_ids = [
        line.split("id: ", 1)[1].strip()
        for line in resumed_stream.text.splitlines()
        if line.startswith("id: ")
    ]
    assert id_lines[0] not in resumed_ids
    assert resumed_ids == id_lines[1:]


def test_announcements_live_author_resolution_and_otp_phone_parity(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("MOCK_MODE", "false")
    monkeypatch.setenv("AUTH_SECRET", "test-secret-for-live-mode-part-a")
    db = UnnatiDatabase(db_path=":memory:")
    app = create_app()
    app.dependency_overrides[get_db] = lambda: db
    client = TestClient(app)

    leader_token = _make_bearer_token(
        sub="22222222-2222-4222-8222-000000000001",
        group_id=GROUP_1_ID,
        role="leader",
    )
    ann_res = client.post(
        "/api/announcements",
        json={
            "category": "general",
            "title": "Urgent Thread Restock",
            "message": "Collect dye cones by 4 PM.",
        },
        headers={"Authorization": f"Bearer {leader_token}"},
    )
    assert ann_res.status_code == 201
    assert ann_res.json()["createdBy"] == "Demo Leader (Group A)"

    # Group creation & invite join enforce live OTP when MOCK_MODE=false
    unverified_grp = client.post(
        "/api/groups/create",
        json={
            "group_name": "Kaveri Bachat Gat",
            "leader_name": "Kavita Shinde",
            "phone": "9822001122",
            "preferred_language": "mr",
        },
    )
    assert unverified_grp.status_code == 401

    otp_onboard_ldr = client.post(
        "/api/auth/otp/send",
        json={"mobileNumber": "9822001122", "purpose": "onboarding", "role": "leader"},
    )
    assert otp_onboard_ldr.status_code == 200
    ldr_chg = otp_onboard_ldr.json()["challengeId"]
    ldr_otp = "246810"
    db._conn.execute(
        "UPDATE otp_challenges SET otp_hash = ? WHERE id = ?",
        (db._hash_otp(ldr_chg, "+919822001122", ldr_otp), ldr_chg),
    )
    db._conn.commit()

    grp_res = client.post(
        "/api/groups/create",
        json={
            "group_name": "Kaveri Bachat Gat",
            "leader_name": "Kavita Shinde",
            "phone": "9822001122",
            "preferred_language": "mr",
            "otpChallengeId": ldr_chg,
            "otp": ldr_otp,
        },
    )
    assert grp_res.status_code == 201
    grp_body = grp_res.json()
    mem_code = (grp_body.get("inviteCodes") or grp_body.get("invites") or {})["member"]

    otp_onboard_mem = client.post(
        "/api/auth/otp/send",
        json={
            "mobileNumber": "9822001133",
            "purpose": "onboarding",
            "role": "member",
            "inviteCode": mem_code,
        },
    )
    assert otp_onboard_mem.status_code == 200
    mem_chg = otp_onboard_mem.json()["challengeId"]
    mem_otp = "135791"
    db._conn.execute(
        "UPDATE otp_challenges SET otp_hash = ? WHERE id = ?",
        (db._hash_otp(mem_chg, "+919822001133", mem_otp), mem_chg),
    )
    db._conn.commit()

    join_res = client.post(
        "/api/auth/join-invite",
        json={
            "invite_code": mem_code,
            "member_name": "Meena More",
            "phone": "9822001133",
            "preferred_language": "mr",
            "otpChallengeId": mem_chg,
            "otp": mem_otp,
        },
    )
    assert join_res.status_code == 200

    # Duplicate active-mobile group registration is rejected
    otp_dup = client.post(
        "/api/auth/otp/send",
        json={"mobileNumber": "9822001122", "purpose": "onboarding", "role": "leader"},
    )
    assert otp_dup.status_code == 200
    dup_chg = otp_dup.json()["challengeId"]
    dup_otp = "112233"
    db._conn.execute(
        "UPDATE otp_challenges SET otp_hash = ? WHERE id = ?",
        (db._hash_otp(dup_chg, "+919822001122", dup_otp), dup_chg),
    )
    db._conn.commit()

    dup_grp = client.post(
        "/api/groups/create",
        json={
            "group_name": "Duplicate Mobile Gat",
            "leader_name": "Someone Else",
            "phone": "9822001122",
            "preferred_language": "mr",
            "otpChallengeId": dup_chg,
            "otp": dup_otp,
        },
    )
    assert dup_grp.status_code == 400

    otp_leader = client.post(
        "/api/auth/otp/send",
        json={"mobileNumber": "9822001122"},
    )
    assert otp_leader.status_code == 200
    otp_member = client.post(
        "/api/auth/otp/send",
        json={"mobileNumber": "9822001133"},
    )
    assert otp_member.status_code == 200


def test_postgres_adapter_translation_and_connection_wiring() -> None:
    from app.db.pg_adapter import _rewrite_sqlite_sql_to_postgres

    pg_sql = _rewrite_sqlite_sql_to_postgres(
        "INSERT OR REPLACE INTO agent_memory (id, group_id, memory_key, memory_value_json, updated_at) "
        "VALUES (?, ?, ?, ?, ?)"
    )
    assert "%s" in pg_sql
    assert "ON CONFLICT (group_id, memory_key) DO UPDATE SET" in pg_sql

    pragma_sql = _rewrite_sqlite_sql_to_postgres("PRAGMA table_info(members)")
    assert "information_schema.columns" in pragma_sql

    class FakeCursor:
        def __init__(self, conn: "FakePgConn") -> None:
            self._conn = conn
            self._rows: list[dict[str, object]] = []
            self.rowcount = 1

        def execute(self, sql_str: str, params: tuple[object, ...] = ()) -> None:
            self._conn.executed.append((sql_str, params))
            if "COUNT(*)" in sql_str:
                self._rows = [{"cnt": 1}]
            elif "FROM groups" in sql_str:
                self._rows = [{"id": GROUP_1_ID}]
            elif "information_schema.columns" in sql_str:
                if "table_name = 'orders'" in sql_str:
                    self._rows = [
                        {"name": "id"},
                        {"name": "piece_rate"},
                        {"name": "material_cost_per_unit"},
                        {"name": "total_cost"},
                        {"name": "fair_quote"},
                        {"name": "projected_group_profit"},
                    ]
                else:
                    self._rows = [
                        {"name": "id"},
                        {"name": "phone"},
                        {"name": "mobile_e164"},
                        {"name": "daily_hours"},
                        {"name": "is_active"},
                        {"name": "available_for_orders"},
                        {"name": "upi_id"},
                        {"name": "does_production"},
                        {"name": "inspection_specialties_json"},
                        {"name": "profile_completed"},
                        {"name": "skills_profile_json"},
                    ]
            else:
                self._rows = []

        def fetchall(self) -> list[dict[str, object]]:
            return list(self._rows)

        def fetchone(self) -> dict[str, object] | None:
            return self._rows[0] if self._rows else None

        def close(self) -> None:
            return None

    class FakePgConn:
        def __init__(self) -> None:
            self.executed: list[tuple[str, tuple[object, ...]]] = []
            self.committed = 0

        def cursor(self) -> FakeCursor:
            return FakeCursor(self)

        def commit(self) -> None:
            self.committed += 1

        def rollback(self) -> None:
            return None

        def close(self) -> None:
            return None

    fake_conn = FakePgConn()
    pg_db = UnnatiDatabase(
        database_url="postgresql://user:pass@localhost:5432/unnati",
        pg_connector=lambda _url: fake_conn,
    )
    assert pg_db.db_mode == "postgres"
    assert len(fake_conn.executed) > 0


def test_capped_material_stock_deductions_and_work_offers() -> None:
    client, _ = _make_client()

    # 1. Capped proportional stock deduction on work logs + QC rejections never yields negative remainingQty
    new_ord = client.post(
        "/api/orders",
        json={
            "title": "Handloom Cotton Napkins",
            "buyerName": "Sahyadri Co-op",
            "category": "garments",
            "categoryLabel": "Garments",
            "quantity": 100,
            "unit": "pieces",
            "deadlineDays": 12,
            "quotedRatePerUnit": "120.00",
        },
        headers={"X-Demo-Role": "leader"},
    )
    assert new_ord.status_code == 201
    oid = new_ord.json()["id"]

    mat_add = client.post(
        f"/api/orders/{oid}/materials",
        json={
            "materialName": "Limited Canvas Roll",
            "unit": "meters",
            "purchasedQty": 100,
            "consumedQty": 98,
            "unitCost": "50.00",
        },
        headers={"X-Demo-Role": "leader"},
    )
    assert mat_add.status_code == 201
    mat_id = mat_add.json()["id"]

    wl = client.post(
        "/api/work-logs",
        json={
            "orderId": oid,
            "taskName": "Stitching",
            "unitsCompleted": 40,
            "unit": "pieces",
        },
        headers={"X-Demo-Role": "member"},
    )
    assert wl.status_code == 201
    wl_id = wl.json()["id"]

    qc = client.post(
        f"/api/orders/{oid}/quality-checks",
        json={
            "checkpointStage": "before_dispatch",
            "label": "Batch check",
            "workLogId": wl_id,
            "acceptedQuantity": 30,
            "reworkQuantity": 0,
            "rejectedQuantity": 10,
        },
        headers={"X-Demo-Role": "checker"},
    )
    assert qc.status_code == 201
    lots = client.get(f"/api/orders/{oid}/materials").json()
    target_lot = next(x for x in lots if x["id"] == mat_id)
    assert target_lot["consumedQty"] == 100.0
    assert target_lot["remainingQty"] == 0.0

    # 2. Work offer acceptance persists and enforces Idempotency-Key + role isolation
    offer_res = client.post(
        f"/api/work-offers/{ORDER_G1_CRAFTS_ID}/respond",
        json={"status": "accepted", "committedUnits": 25, "unitLabel": "pieces"},
        headers={"X-Demo-Role": "member", "Idempotency-Key": "wo-idem-1"},
    )
    assert offer_res.status_code == 200
    assert offer_res.json()["committedUnits"] == 25
    assert offer_res.json()["status"] == "accepted"

    replay_res = client.post(
        f"/api/work-offers/{ORDER_G1_CRAFTS_ID}/respond",
        json={"status": "accepted", "committedUnits": 10, "unitLabel": "pieces"},
        headers={"X-Demo-Role": "member", "Idempotency-Key": "wo-idem-1"},
    )
    assert replay_res.status_code == 200
    assert replay_res.json()["committedUnits"] == 25

    leader_offers = client.get(
        f"/api/work-offers?order_id={ORDER_G1_CRAFTS_ID}",
        headers={"X-Demo-Role": "leader"},
    )
    assert leader_offers.status_code == 200
    assert any(o["committedUnits"] == 25 for o in leader_offers.json())


def test_quorum_active_members_agent_rag_scheduler_lease_and_voice_intent() -> None:
    from app.agents.tools import ToolExecutionContext, search_documents
    from app.main import run_scheduled_monitor_pass

    client, db = _make_client()

    # 1. Quorum excludes inactive members
    members = client.get("/api/members", headers={"X-Demo-Role": "leader"}).json()
    active_non_leaders = [m for m in members if m["role"] != "leader"][:4]
    for m in active_non_leaders:
        assert (
            client.delete(
                f"/api/members/{m['id']}",
                headers={"X-Demo-Role": "leader"},
            ).status_code
            == 200
        )
    req_res = client.post(
        "/api/approvals/requests",
        json={
            "orderId": ORDER_G1_GARMENTS_ID,
            "requestType": "payout_release",
            "title": "Release Group Payout",
            "quorumPercentage": 60,
        },
        headers={"X-Demo-Role": "leader"},
    )
    assert req_res.status_code == 201
    assert req_res.json()["totalEligibleMembers"] == len(members) - len(active_non_leaders)

    # 2. Agent search_documents sees persisted group RAG doc
    db.save_rag_document(
        doc_id="custom-bamboo-spec",
        group_id=GROUP_1_ID,
        title="Bamboo Basket Moisture Spec",
        doc_type="buyer_spec",
        language="en",
        content="All woven bamboo baskets require silica-free neem curing and < 8% moisture content.",
    )
    rag_out = search_documents(
        query="neem curing moisture content bamboo baskets",
        context=ToolExecutionContext(group_id=GROUP_1_ID, user_id="agent", role="leader"),
        db=db,
    )
    assert rag_out["found"] is True
    assert any(c["doc_id"] == "custom-bamboo-spec" for c in rag_out["citations"])

    # 3. Scheduler lease blocks duplicate concurrent worker & rescue proposals dedupe per order
    p1 = db.create_pending_proposal(
        group_id=GROUP_1_ID,
        order_id=ORDER_G1_CRAFTS_ID,
        proposal_type="rescue_plan",
        title="Rescue 1",
        summary="Initial summary",
        proposed_rate_per_unit="120.00",
        fair_wage_floor_per_unit="100.00",
    )
    p2 = db.create_pending_proposal(
        group_id=GROUP_1_ID,
        order_id=ORDER_G1_CRAFTS_ID,
        proposal_type="rescue_plan",
        title="Rescue 2",
        summary="Refreshed summary",
        proposed_rate_per_unit="120.00",
        fair_wage_floor_per_unit="100.00",
    )
    assert p1.id == p2.id
    assert p2.summary == "Refreshed summary"

    assert run_scheduled_monitor_pass(db=db, lease_owner="worker-a") == 2
    assert run_scheduled_monitor_pass(db=db, lease_owner="worker-b") == 0

    # 4. Voice intent separates completed work logs from create_order
    wl_voice = client.post(
        "/api/voice/intake",
        json={"transcript": "Completed 15 cotton bags today", "locale": "en-IN"},
    )
    assert wl_voice.status_code == 200
    assert wl_voice.json()["intent"] == "work_log"

    order_voice = client.post(
        "/api/voice/intake",
        json={
            "transcript": "Need 300 cotton bags in 10 days from Janseva Store",
            "locale": "en-IN",
        },
    )
    assert order_voice.status_code == 200
    assert order_voice.json()["intent"] == "create_order"
    assert order_voice.json()["extracted"]["quantity"] == 300
    assert order_voice.json()["extracted"]["buyerName"] == "Janseva Store"






