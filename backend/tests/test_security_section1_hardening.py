"""Security regression tests for Section 1 auth, invite, payout gate, and RBAC hardening."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.core.auth import create_session_token, normalize_role
from app.core.config import Settings, validate_runtime_security
from app.db.database import UnnatiDatabase, get_db
from app.main import create_app
from app.mocks.seed_data import (
    GROUP_1_ID,
    MEMBER_G1_CHECKER_ID,
    MEMBER_G1_LEADER_ID,
    MEMBER_G1_MEMBER_ID,
    ORDER_G1_GARMENTS_ID,
    PROPOSAL_G1_PAYOUT_ID,
)


def _make_client() -> tuple[TestClient, UnnatiDatabase]:
    db = UnnatiDatabase(db_path=":memory:")
    app = create_app()
    app.dependency_overrides[get_db] = lambda: db
    return TestClient(app), db


def _auth_headers(member_id: str, group_id: str, role: str) -> dict[str, str]:
    tok = create_session_token(
        user_id=member_id,
        group_id=group_id,
        role=normalize_role(role),
    )
    return {"Authorization": f"Bearer {tok}"}


def test_join_invite_blocks_account_takeover_and_deactivated_reactivation() -> None:
    client, _ = _make_client()
    ldr_headers = _auth_headers(MEMBER_G1_LEADER_ID, GROUP_1_ID, "leader")

    created = client.post(
        "/api/groups/create",
        json={
            "group_name": "Suraksha Bachat Gat",
            "leader_name": "Asha Pawar",
            "phone": "9822110001",
            "preferred_language": "mr",
        },
    )
    assert created.status_code == 201
    cbody = created.json()
    gid = cbody["group_id"]
    new_ldr_headers = {"Authorization": f"Bearer {cbody['accessToken']}"}
    mem_code = cbody["invites"]["member"]
    qc_code = cbody["invites"]["quality_checker"]

    # High-entropy 8-char invite tokens rather than 3-digit 100..999 numbers
    assert len(mem_code.removeprefix("UNNATI-MEM-")) >= 8
    assert len(qc_code.removeprefix("UNNATI-QC-")) >= 8

    # First join creates active member
    m1 = client.post(
        "/api/auth/join-invite",
        json={
            "invite_code": mem_code,
            "member_name": "Savita Original",
            "phone": "9822110002",
            "preferred_language": "mr",
        },
    )
    assert m1.status_code == 200
    m1_id = m1.json()["member_id"]

    # Trying to hijack existing leader's or member's phone via invite code returns 409 Conflict
    hijack_leader = client.post(
        "/api/auth/join-invite",
        json={
            "invite_code": qc_code,
            "member_name": "Attacker",
            "phone": "9822110001",
            "preferred_language": "en",
        },
    )
    assert hijack_leader.status_code == 409

    hijack_member = client.post(
        "/api/auth/join-invite",
        json={
            "invite_code": qc_code,
            "member_name": "Role Spoofer",
            "phone": "9822110002",
            "preferred_language": "hi",
        },
    )
    assert hijack_member.status_code == 409

    # Deactivated member cannot reactivate self via invite link (403)
    deact = client.patch(
        f"/api/members/{m1_id}",
        headers=new_ldr_headers,
        json={"isActive": False},
    )
    assert deact.status_code == 200
    assert deact.json()["isActive"] is False

    reactivate_attempt = client.post(
        "/api/auth/join-invite",
        json={
            "invite_code": mem_code,
            "member_name": "Savita Returned",
            "phone": "9822110002",
            "preferred_language": "mr",
        },
    )
    assert reactivate_attempt.status_code == 403

    # /auth/register-group also creates invite codes automatically
    reg = client.post(
        "/api/auth/register-group",
        json={
            "groupName": "Pragati Gat",
            "primaryLanguage": "mr",
            "leaderName": "Meera Kulkarni",
            "leaderMobile": "9822110009",
        },
    )
    assert reg.status_code == 201
    reg_body = reg.json()
    reg_inv = client.get(
        f"/api/groups/{reg_body['group']['id']}/invites",
        headers={"Authorization": f"Bearer {reg_body['session']['accessToken']}"},
    )
    assert reg_inv.status_code == 200
    assert len(reg_inv.json()["inviteCodes"]["member"].removeprefix("UNNATI-MEM-")) >= 8

    # Rate limiting protects /api/auth/join-invite against brute force (429)
    statuses = [
        client.post(
            "/api/auth/join-invite",
            json={
                "invite_code": f"UNNATI-MEM-BAD{idx:04d}",
                "member_name": "Tester",
                "phone": "9822119999",
                "preferred_language": "en",
            },
        ).status_code
        for idx in range(15)
    ]
    assert 429 in statuses
    _ = ldr_headers, gid


def test_cash_confirmation_and_payout_settlement_gates_and_reconciliation() -> None:
    client, _ = _make_client()
    ldr_headers = _auth_headers(MEMBER_G1_LEADER_ID, GROUP_1_ID, "leader")
    mem_headers = _auth_headers(MEMBER_G1_MEMBER_ID, GROUP_1_ID, "member")
    qc_headers = _auth_headers(MEMBER_G1_CHECKER_ID, GROUP_1_ID, "checker")

    # Create fresh 20-unit order
    oid = client.post(
        "/api/orders",
        headers=ldr_headers,
        json={
            "title": "Security Gate Test Bags",
            "category": "garments",
            "quantity": 20,
            "unit": "pieces",
            "quotedRatePerUnit": "204.00",
            "buyerName": "Gate Test Buyer",
        },
    ).json()["id"]

    assert (
        client.post(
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
        ).status_code
        == 200
    )
    assert (
        client.post(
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
        ).status_code
        == 201
    )
    wl_res = client.post(
        "/api/work-logs",
        headers=mem_headers,
        json={
            "orderId": oid,
            "memberId": MEMBER_G1_MEMBER_ID,
            "unitsCompleted": 20,
            "unit": "pieces",
        },
    )
    assert wl_res.status_code == 201
    wl_id = wl_res.json()["id"]

    # Gate 1: Cannot settle before quality inspection passes (409)
    assert (
        client.post(
            f"/api/payouts/{oid}/settle",
            headers=ldr_headers,
            json={
                "recipientId": MEMBER_G1_MEMBER_ID,
                "recipientRole": "member",
                "paymentMode": "cash",
            },
        ).status_code
        == 409
    )

    assert (
        client.post(
            f"/api/orders/{oid}/quality-checks",
            headers=qc_headers,
            json={
                "workLogId": wl_id,
                "memberId": MEMBER_G1_MEMBER_ID,
                "acceptedQuantity": 20,
                "reworkQuantity": 0,
                "rejectedQuantity": 0,
            },
        ).status_code
        == 201
    )

    # Gate 2: Cannot settle before buyer payment is received (409)
    assert (
        client.post(
            f"/api/payouts/{oid}/settle",
            headers=ldr_headers,
            json={
                "recipientId": MEMBER_G1_MEMBER_ID,
                "recipientRole": "member",
                "paymentMode": "cash",
            },
        ).status_code
        == 409
    )

    assert (
        client.post(
            f"/api/buyer/orders/{oid}/confirm-payment",
            json={
                "payerName": "Gate Test Buyer",
                "paymentRef": "UTR-GATE-4080",
                "paidAmount": "4080.00",
            },
        ).status_code
        == 200
    )

    # Gate 3: Cannot settle before quorum / final payout approval is completed (409)
    assert (
        client.post(
            f"/api/payouts/{oid}/settle",
            headers=ldr_headers,
            json={
                "recipientId": MEMBER_G1_MEMBER_ID,
                "recipientRole": "member",
                "paymentMode": "cash",
            },
        ).status_code
        == 409
    )

    # Gate 4: Open dispute blocks settle
    disp = client.post(
        f"/api/orders/{oid}/disputes",
        headers=mem_headers,
        json={"memberId": MEMBER_G1_MEMBER_ID, "reason": "Check piece tally"},
    )
    assert disp.status_code == 201
    did = disp.json()["id"]
    assert client.post(f"/api/orders/{oid}/payouts/approve", headers=ldr_headers, json={}).status_code == 409

    # Resolve dispute (bonus 0), approve payout, then test cash self-confirmation rule
    assert (
        client.post(
            f"/api/orders/{oid}/disputes/{did}/resolve",
            headers=ldr_headers,
            json={"resolutionNotes": "Verified tally", "bonusAmount": "0.00", "deductionAmount": "0.00"},
        ).status_code
        == 200
    )
    assert client.post(f"/api/orders/{oid}/payouts/approve", headers=ldr_headers, json={}).status_code == 200

    # Leader initiates cash payout -> awaiting_cash_confirm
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

    # Leader CANNOT confirm cash receipt on behalf of the member (403)
    leader_forged_confirm = client.post(
        f"/api/payouts/{oid}/confirm-cash",
        headers=ldr_headers,
        json={"recipientId": MEMBER_G1_MEMBER_ID, "recipientRole": "member"},
    )
    assert leader_forged_confirm.status_code == 403

    # Member confirms own cash receipt -> verified_paid
    mem_confirm = client.post(
        f"/api/payouts/{oid}/confirm-cash",
        headers=mem_headers,
        json={},
    )
    assert mem_confirm.status_code == 200
    assert mem_confirm.json()["settlementStatus"] == "verified_paid"

    # Post-settlement dispute adjustment flags settlement snapshot drift (reconciliationRequired)
    d2 = client.post(
        f"/api/orders/{oid}/disputes",
        headers=mem_headers,
        json={"memberId": MEMBER_G1_MEMBER_ID, "reason": "Late embroidery bonus"},
    ).json()["id"]
    assert (
        client.post(
            f"/api/orders/{oid}/disputes/{d2}/resolve",
            headers=ldr_headers,
            json={"resolutionNotes": "Added Rs 150 bonus", "bonusAmount": "150.00", "deductionAmount": "0.00"},
        ).status_code
        == 200
    )
    payouts_after = client.get(f"/api/orders/{oid}/payouts", headers=ldr_headers).json()
    m_item = next(m for m in payouts_after["members"] if m["memberId"] == MEMBER_G1_MEMBER_ID)
    assert m_item["settledAmount"] == "1400.00"
    assert m_item["settlementDelta"] == "150.00"
    assert m_item["reconciliationRequired"] is True


def test_route_rbac_server_quorum_tts_auth_and_live_secret_checks(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    client, _ = _make_client()
    mem_headers = _auth_headers(MEMBER_G1_MEMBER_ID, GROUP_1_ID, "member")
    qc_headers = _auth_headers(MEMBER_G1_CHECKER_ID, GROUP_1_ID, "checker")
    ldr_headers = _auth_headers(MEMBER_G1_LEADER_ID, GROUP_1_ID, "leader")

    # Non-leaders blocked from order, costing, allocation, proposal, approval request, materials, and monitor mutations
    for hdrs in (mem_headers, qc_headers):
        assert (
            client.post(
                "/api/orders",
                headers=hdrs,
                json={"title": "Unauth Order", "category": "garments", "quantity": 10},
            ).status_code
            == 403
        )
        assert (
            client.post(
                f"/api/orders/{ORDER_G1_GARMENTS_ID}/cost-estimate",
                headers=hdrs,
                json={"orderQuantity": 100, "materials": [], "labourTotal": "5000.00"},
            ).status_code
            == 403
        )
        assert (
            client.post(
                "/api/costing",
                headers=hdrs,
                json={"order_quantity": 10, "material_cost": "100", "labour_hours": "10", "hourly_rate": "62.50"},
            ).status_code
            == 403
        )
        assert (
            client.post(
                "/api/costing/snapshots",
                headers=hdrs,
                json={
                    "orderId": ORDER_G1_GARMENTS_ID,
                    "orderName": "Handloom Cotton Tote Sets",
                    "orderQuantity": 100,
                    "totalCost": "1000.00",
                    "recommendedPrice": "1200.00",
                },
            ).status_code
            == 403
        )
        assert (
            client.post(
                f"/api/orders/{ORDER_G1_GARMENTS_ID}/allocate",
                headers=hdrs,
                json={"requiredSkill": "stitching", "quantityRequired": 10},
            ).status_code
            == 403
        )
        assert (
            client.post(
                "/api/proposals",
                headers=hdrs,
                json={"orderId": ORDER_G1_GARMENTS_ID, "requiredQuorum": 1},
            ).status_code
            == 403
        )
        assert (
            client.post(
                "/api/approvals/requests",
                headers=hdrs,
                json={
                    "orderId": ORDER_G1_GARMENTS_ID,
                    "requestType": "payout_release",
                    "title": "Spoof",
                    "totalEligibleMembers": 1,
                },
            ).status_code
            == 403
        )
        assert (
            client.post(
                f"/api/orders/{ORDER_G1_GARMENTS_ID}/materials",
                headers=hdrs,
                json={"materialName": "Cloth", "unit": "meters", "purchasedQty": 10},
            ).status_code
            == 403
        )
        assert client.post("/api/monitor/run", headers=hdrs, json={}).status_code == 403
        assert (
            client.post(
                "/api/agents/run",
                headers=hdrs,
                json={"triggerEvent": "pricing_check", "orderId": ORDER_G1_GARMENTS_ID},
            ).status_code
            == 403
        )

    # Quality checker cannot log production work, vote in SMS approvals, or commit to work offers
    assert (
        client.post(
            "/api/work-logs",
            headers=qc_headers,
            json={"orderId": ORDER_G1_GARMENTS_ID, "unitsCompleted": 1},
        ).status_code
        == 403
    )
    assert (
        client.post(
            "/api/approvals/sms",
            headers=qc_headers,
            json={"proposalId": PROPOSAL_G1_PAYOUT_ID, "smsText": "YES"},
        ).status_code
        == 403
    )
    assert (
        client.post(
            f"/api/work-offers/{ORDER_G1_GARMENTS_ID}/respond",
            headers=qc_headers,
            json={"status": "accepted", "committedUnits": 5},
        ).status_code
        == 403
    )

    # Server enforces quorum floor even if leader passes requiredQuorum=1 / totalEligibleMembers=1
    prop_res = client.post(
        "/api/proposals",
        headers=ldr_headers,
        json={"orderId": ORDER_G1_GARMENTS_ID, "requiredQuorum": 1},
    )
    assert prop_res.status_code == 201
    assert prop_res.json()["requiredQuorum"] >= 3

    req_res = client.post(
        "/api/approvals/requests",
        headers=ldr_headers,
        json={
            "orderId": ORDER_G1_GARMENTS_ID,
            "requestType": "payout_release",
            "title": "Majority Quorum Floor",
            "totalEligibleMembers": 1,
        },
    )
    assert req_res.status_code == 201
    assert req_res.json()["totalEligibleMembers"] >= 6
    assert req_res.json()["requiredApprovals"] >= 4

    # Live mode requires Bearer auth for /tts and /translate, and rejects insecure prod secrets
    monkeypatch.setenv("MOCK_MODE", "false")
    assert client.post("/api/tts", json={"text": "Namaskar", "lang": "mr"}).status_code == 401
    assert (
        client.post("/api/translate", json={"texts": ["Cotton Tote"], "target_locale": "mr"}).status_code
        == 401
    )

    monkeypatch.delenv("UNNATI_AUTH_SECRET", raising=False)
    monkeypatch.delenv("AUTH_SECRET", raising=False)
    monkeypatch.setenv("UNNATI_ENV", "production")
    live_settings = Settings()
    assert live_settings.auth_secret != "unnati-local-dev-secret-change-in-prod"
    with pytest.raises(RuntimeError):
        validate_runtime_security(live_settings)
