"""Integration and RBAC tests for the My Progress (/api/progress) feature."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from decimal import Decimal

from fastapi.testclient import TestClient

from app.core.auth import create_session_token, normalize_role
from app.db.database import UnnatiDatabase, get_db
from app.main import create_app
from app.mocks.seed_data import (
    GROUP_1_ID,
    GROUP_2_ID,
    MEMBER_G1_CHECKER_ID,
    MEMBER_G1_LEADER_ID,
    MEMBER_G1_MEMBER_ID,
    MEMBER_G2_LEADER_ID,
)


def _make_client() -> tuple[TestClient, UnnatiDatabase]:
    db = UnnatiDatabase(db_path=":memory:")
    app = create_app()
    app.dependency_overrides[get_db] = lambda: db
    return TestClient(app), db


def _auth_headers(member_id: str, group_id: str, role: str) -> dict[str, str]:
    token = create_session_token(
        user_id=member_id,
        group_id=group_id,
        role=normalize_role(role),
    )
    return {"Authorization": f"Bearer {token}"}


def test_member_progress_rbac_isolation_and_leader_shg_visibility() -> None:
    client, _ = _make_client()
    member_headers = _auth_headers(MEMBER_G1_MEMBER_ID, GROUP_1_ID, "member")
    checker_headers = _auth_headers(MEMBER_G1_CHECKER_ID, GROUP_1_ID, "checker")
    leader_headers = _auth_headers(MEMBER_G1_LEADER_ID, GROUP_1_ID, "leader")

    # Member can read own progress, cannot inspect group roster
    own_res = client.get("/api/progress", headers=member_headers)
    assert own_res.status_code == 200
    own_body = own_res.json()
    assert own_body["profile"]["memberId"] == MEMBER_G1_MEMBER_ID
    assert own_body["viewerRole"] == "member"
    assert own_body["canInspectGroup"] is False
    assert own_body["groupMembers"] == []
    assert own_body["shgOverview"] is None

    # Member cannot read another SHG member's progress
    forbidden_member = client.get(
        f"/api/progress?member_id={MEMBER_G1_LEADER_ID}",
        headers=member_headers,
    )
    assert forbidden_member.status_code == 403

    # Quality checker cannot read another SHG member's progress
    forbidden_checker = client.get(
        f"/api/progress?member_id={MEMBER_G1_MEMBER_ID}",
        headers=checker_headers,
    )
    assert forbidden_checker.status_code == 403

    # Leader querying without member_id defaults to an active SHG worker with real work logs (not 0-unit leader)
    leader_default = client.get("/api/progress", headers=leader_headers)
    assert leader_default.status_code == 200
    leader_default_body = leader_default.json()
    assert leader_default_body["canInspectGroup"] is True
    assert leader_default_body["summary"]["totalWorkCompleted"] > 0

    # Leader can still inspect self explicitly
    leader_self = client.get(
        f"/api/progress?member_id={MEMBER_G1_LEADER_ID}",
        headers=leader_headers,
    )
    assert leader_self.status_code == 200
    assert leader_self.json()["profile"]["memberId"] == MEMBER_G1_LEADER_ID

    # Leader has authorized SHG-level visibility into active Group 1 members
    leader_inspect = client.get(
        f"/api/progress?member_id={MEMBER_G1_MEMBER_ID}",
        headers=leader_headers,
    )
    assert leader_inspect.status_code == 200
    leader_body = leader_inspect.json()
    assert leader_body["profile"]["memberId"] == MEMBER_G1_MEMBER_ID
    assert leader_body["viewerRole"] == "leader"
    assert leader_body["canInspectGroup"] is True
    assert len(leader_body["groupMembers"]) >= 3
    assert leader_body["shgOverview"] is not None
    assert leader_body["shgOverview"]["activeMembersCount"] >= 3

    # Group 1 leader cannot inspect Group 2 members
    cross_group = client.get(
        f"/api/progress?member_id={MEMBER_G2_LEADER_ID}",
        headers=leader_headers,
    )
    assert cross_group.status_code == 403


def test_member_progress_photo_persistence_heatmap_pending_balance_and_filters() -> None:
    client, db = _make_client()
    ldr_headers = _auth_headers(MEMBER_G1_LEADER_ID, GROUP_1_ID, "leader")
    mem_headers = _auth_headers(MEMBER_G1_MEMBER_ID, GROUP_1_ID, "member")
    qc_headers = _auth_headers(MEMBER_G1_CHECKER_ID, GROUP_1_ID, "checker")

    # 1. Persist member profile photo_url via /api/profile/me and verify it surfaces on /api/progress
    sample_photo = "data:image/jpeg;base64,PROGRESS_PHOTO_TEST"
    upd_res = client.put(
        "/api/profile/me",
        headers=mem_headers,
        json={"photo_url": sample_photo},
    )
    assert upd_res.status_code == 200
    assert upd_res.json()["photo_url"] == sample_photo

    baseline_res = client.get("/api/progress", headers=mem_headers)
    assert baseline_res.status_code == 200
    baseline = baseline_res.json()
    assert baseline["profile"]["photoUrl"] == sample_photo
    assert baseline["profile"]["shgName"]
    assert len(baseline["profile"]["skills"]) >= 1

    base_work = baseline["summary"]["totalWorkCompleted"]
    base_accepted = baseline["summary"]["totalAcceptedUnits"]
    base_approved = Decimal(baseline["summary"]["totalApprovedEarnings"])
    base_received = Decimal(baseline["summary"]["totalAmountReceived"])
    base_pending = Decimal(baseline["summary"]["pendingBalance"])
    assert base_pending == max(Decimal("0.00"), base_approved - base_received)

    # 2. Create a 20-unit order, cost it (piece_rate = 70.00), log 20 units today, pass QC (20 Grade A)
    ord_res = client.post(
        "/api/orders",
        headers=ldr_headers,
        json={
            "title": "Progress Tracking Cotton Pouches",
            "category": "garments",
            "quantity": 20,
            "unit": "pieces",
            "quotedRatePerUnit": "204.00",
            "buyerName": "Progress Craft Buyer",
        },
    )
    assert ord_res.status_code == 201
    oid = ord_res.json()["id"]

    cost_res = client.post(
        "/api/costing",
        headers=ldr_headers,
        json={
            "order_id": oid,
            "order_quantity": 20,
            "material_cost": "1600",
            "labour_hours": "22.4",
            "hourly_rate": "62.50",
            "overhead_cost": "200",
            "leader_coordination_fee": "120",
            "qc_inspection_fee": "80",
            "markup_percent": "20",
        },
    )
    assert cost_res.status_code == 200
    assert cost_res.json()["piece_rate"] == "70.00"

    alloc_res = client.post(
        "/api/allocation/approve",
        headers=ldr_headers,
        json={
            "orderId": oid,
            "requiredSkill": "stitching",
            "quantityRequired": 20,
            "dueDate": "2026-12-30",
            "assignments": [
                {
                    "memberId": MEMBER_G1_MEMBER_ID,
                    "memberName": "Member A (Demo)",
                    "assignedQuantity": 20,
                }
            ],
        },
    )
    assert alloc_res.status_code == 201

    wl_res = client.post(
        "/api/work-logs",
        headers=mem_headers,
        json={
            "orderId": oid,
            "memberId": MEMBER_G1_MEMBER_ID,
            "memberName": "Member A (Demo)",
            "unitsCompleted": 20,
            "unit": "pieces",
        },
    )
    assert wl_res.status_code == 201
    wl_id = wl_res.json()["id"]

    qc_res = client.post(
        f"/api/orders/{oid}/quality-checks",
        headers=qc_headers,
        json={
            "workLogId": wl_id,
            "checkpointStage": "before_dispatch",
            "label": "Batch Audit",
            "memberId": MEMBER_G1_MEMBER_ID,
            "acceptedQuantity": 20,
            "reworkQuantity": 0,
            "rejectedQuantity": 0,
        },
    )
    assert qc_res.status_code == 201

    assert (
        client.put(
            f"/api/quality/{oid}/member/{MEMBER_G1_MEMBER_ID}",
            headers=qc_headers,
            json={"grade_a_qty": 20, "rework_qty": 0, "rejected_qty": 0},
        ).status_code
        == 200
    )

    # 3. Before quorum/payout approval: work and heatmap update, unapproved earnings stay OUT of approved/pendingBalance
    ist_today = (datetime.now(timezone.utc) + timedelta(hours=5, minutes=30)).date()
    today_str = ist_today.isoformat()

    pre_approve = client.get("/api/progress", headers=mem_headers).json()
    assert pre_approve["summary"]["totalWorkCompleted"] == base_work + 20
    assert pre_approve["summary"]["totalAcceptedUnits"] == base_accepted + 20
    assert Decimal(pre_approve["summary"]["totalApprovedEarnings"]) == base_approved
    assert Decimal(pre_approve["summary"]["totalAmountReceived"]) == base_received
    assert Decimal(pre_approve["summary"]["pendingBalance"]) == base_pending
    assert Decimal(pre_approve["summary"]["unapprovedEstimatedEarnings"]) >= Decimal("1400.00")

    today_cells = [d for d in pre_approve["heatmapDays"] if d["date"] == today_str]
    assert len(today_cells) == 1
    assert today_cells[0]["unitsCompleted"] >= 20
    assert today_cells[0]["level"] >= 1
    assert any(t["orderId"] == oid and t["unitsCompleted"] == 20 for t in today_cells[0]["tasks"])

    order_history_rows = [w for w in pre_approve["workHistory"] if w["orderId"] == oid]
    assert len(order_history_rows) == 1
    assert order_history_rows[0]["qualityStatus"] == "approved"
    assert order_history_rows[0]["payoutApproved"] is False
    assert order_history_rows[0]["estimatedEarnings"] == "1400.00"

    # 4. Complete buyer payment + quorum + payout release -> pendingBalance rises by exact approved 1400.00
    assert (
        client.post(
            f"/api/buyer/orders/{oid}/confirm-payment",
            json={
                "payerName": "Progress Craft Buyer",
                "paymentRef": "UTR-PROG-4080",
                "paidAmount": "4080.00",
            },
        ).status_code
        == 200
    )

    prop_res = client.post(
        "/api/proposals",
        headers=ldr_headers,
        json={
            "orderId": oid,
            "orderName": "Progress Tracking Cotton Pouches",
            "orderQuantity": 20,
            "recommendedPrice": "4080.00",
        },
    )
    assert prop_res.status_code == 201
    prop_id = prop_res.json()["id"]

    # Record majority member approvals directly via SMS approval endpoint (or member votes)
    with db._lock:
        active_ids = [
            r["id"]
            for r in db._conn.execute(
                "SELECT id FROM members WHERE group_id = ? AND is_active = 1",
                (GROUP_1_ID,),
            ).fetchall()
        ]
    for mid in active_ids:
        client.post(
            f"/api/proposals/{prop_id}/decision",
            headers=_auth_headers(mid, GROUP_1_ID, "member"),
            json={"decision": "approved"},
        )

    rel_res = client.post(f"/api/orders/{oid}/payouts/approve", headers=ldr_headers, json={})
    assert rel_res.status_code == 200, rel_res.text
    assert rel_res.json()["quorumApproved"] is True

    after_release = client.get("/api/progress", headers=mem_headers).json()
    assert Decimal(after_release["summary"]["totalApprovedEarnings"]) == base_approved + Decimal("1400.00")
    assert Decimal(after_release["summary"]["totalAmountReceived"]) == base_received
    assert Decimal(after_release["summary"]["pendingBalance"]) == base_pending + Decimal("1400.00")

    # 5. Cash handover (awaiting_cash_confirm) must NOT reduce pendingBalance until member confirms receipt
    cash_init = client.post(
        f"/api/payouts/{oid}/settle",
        headers=ldr_headers,
        json={
            "recipientId": MEMBER_G1_MEMBER_ID,
            "recipientRole": "member",
            "paymentMode": "cash",
        },
    )
    assert cash_init.status_code == 200
    assert cash_init.json()["settlementStatus"] == "awaiting_cash_confirm"

    during_cash = client.get("/api/progress", headers=mem_headers).json()
    assert Decimal(during_cash["summary"]["totalAmountReceived"]) == base_received
    assert Decimal(during_cash["summary"]["pendingBalance"]) == base_pending + Decimal("1400.00")
    cash_rows = [p for p in during_cash["paymentHistory"] if p["orderId"] == oid]
    assert len(cash_rows) == 1
    assert cash_rows[0]["status"] == "awaiting_cash_confirm"

    # Member confirms cash receipt -> settlement becomes verified_paid and pendingBalance decreases
    cash_ok = client.post(
        f"/api/payouts/{oid}/confirm-cash",
        headers=mem_headers,
        json={},
    )
    assert cash_ok.status_code == 200
    assert cash_ok.json()["settlementStatus"] == "verified_paid"

    after_cash = client.get("/api/progress", headers=mem_headers).json()
    assert Decimal(after_cash["summary"]["totalAmountReceived"]) == base_received + Decimal("1400.00")
    assert Decimal(after_cash["summary"]["pendingBalance"]) == base_pending
    verified_rows = [p for p in after_cash["paymentHistory"] if p["orderId"] == oid]
    assert len(verified_rows) == 1
    assert verified_rows[0]["status"] == "verified_paid"

    # 6. Verify yearly & monthly filters isolate period data cleanly
    filtered_hit = client.get(
        f"/api/progress?year={ist_today.year}&month={ist_today.month}",
        headers=mem_headers,
    )
    assert filtered_hit.status_code == 200
    hit_body = filtered_hit.json()
    assert hit_body["selectedYear"] == ist_today.year
    assert hit_body["selectedMonth"] == ist_today.month
    assert any(w["orderId"] == oid for w in hit_body["workHistory"])
    assert any(p["orderId"] == oid for p in hit_body["paymentHistory"])
    assert all(
        d["date"].startswith(f"{ist_today.year:04d}-{ist_today.month:02d}-")
        for d in hit_body["heatmapDays"]
    )

    filtered_empty = client.get(
        "/api/progress?year=2020&month=1",
        headers=mem_headers,
    )
    assert filtered_empty.status_code == 200
    empty_body = filtered_empty.json()
    assert empty_body["summary"]["totalWorkCompleted"] == 0
    assert empty_body["summary"]["totalApprovedEarnings"] == "0.00"
    assert empty_body["summary"]["pendingBalance"] == "0.00"
    assert empty_body["workHistory"] == []
    assert empty_body["paymentHistory"] == []
