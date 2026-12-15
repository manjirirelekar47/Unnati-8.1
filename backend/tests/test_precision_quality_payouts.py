"""Automated accuracy & cross-page consistency tests for Costing, 3-Tier Quality, and Payouts."""

from __future__ import annotations

from fastapi.testclient import TestClient

from app.db.database import UnnatiDatabase
from app.engines.precision_engine import (
    calculate_exact_costing,
    calculate_member_quality_payout,
    compute_rejection_allowance_cap,
)
from app.main import create_app


def _make_client() -> tuple[TestClient, UnnatiDatabase]:
    db = UnnatiDatabase(":memory:")
    app = create_app()
    from app.api import routes as api_routes

    app.dependency_overrides[api_routes.get_db] = lambda: db
    return TestClient(app), db


def test_exact_costing_accuracy_and_validation() -> None:
    res = calculate_exact_costing(
        order_quantity=100,
        material_cost="8000",
        labour_hours="112",
        hourly_rate="62.50",
        overhead_cost="2000",
        markup_percent="20",
        buyer_offer="19000",
    )
    assert res.total_labour_cost == "7000.00"
    assert res.total_cost == "17000.00"
    assert res.markup_amount == "3400.00"
    assert res.fair_quote == "20400.00"
    assert res.projected_group_profit == "3400.00"
    assert res.markup_percent == "20.00"
    assert res.profit_margin_percent == "16.67"
    assert res.piece_rate == "70.00"
    assert res.material_cost_per_unit == "80.00"
    assert res.daily_wage_equivalent == "500.00"
    assert res.min_wage_compliant is True
    assert res.buyer_offer_profit == "2000.00"
    assert res.buyer_offer_shortfall == "1400.00"
    assert res.buyer_offer_warning is True


def test_3_tier_member_quality_payout_cap_and_rework_unlock() -> None:
    # Step 1: 50 assigned, piece_rate=70.00, mat/unit=80.00 -> 42 A / 5 Rework / 3 Rejected
    tier1 = calculate_member_quality_payout(
        assigned_qty=50,
        grade_a_qty=42,
        rework_qty=5,
        rejected_qty=3,
        piece_rate="70.00",
        material_cost_per_unit="80.00",
    )
    assert tier1.rejection_allowance_cap == 2
    assert tier1.grade_a_pay == "2940.00"
    assert tier1.rework_payable_now == "0.00"
    assert tier1.rework_held_potential == "350.00"
    assert tier1.stipend_eligible_rejected == 2
    assert tier1.uncapped_excess_rejected == 1
    assert tier1.stipend_rate_per_unit == "7.00"
    assert tier1.rejected_stipend_pay == "14.00"
    assert tier1.total_payable_now == "2954.00"
    assert tier1.rejected_material_loss == "240.00"
    assert tier1.total_rejection_impact == "254.00"
    assert tier1.uninspected_qty == 0

    # Step 2: Move 5 rework units into Grade A (47 / 0 / 3) -> exact +₹350.00 unlock
    unlocked = calculate_member_quality_payout(
        assigned_qty=50,
        grade_a_qty=47,
        rework_qty=0,
        rejected_qty=3,
        piece_rate="70.00",
        material_cost_per_unit="80.00",
    )
    assert unlocked.grade_a_pay == "3290.00"
    assert unlocked.rework_held_potential == "0.00"
    assert unlocked.rejected_stipend_pay == "14.00"
    assert unlocked.total_payable_now == "3304.00"


def test_rounding_and_edge_cases() -> None:
    # Non-terminating piece rate 2000 / 30 -> 66.67 (ROUND_HALF_UP)
    non_term = calculate_exact_costing(
        order_quantity=30,
        material_cost="1500",
        labour_hours="32",
        hourly_rate="62.50",
        overhead_cost="0",
        markup_percent="15",
    )
    assert non_term.total_labour_cost == "2000.00"
    assert non_term.piece_rate == "66.67"

    # Tiny batch assigned=6 -> cap=1; assigned=0 -> cap=0
    assert compute_rejection_allowance_cap(6) == 1
    assert compute_rejection_allowance_cap(0) == 0
    assert compute_rejection_allowance_cap(50) == 2
    assert compute_rejection_allowance_cap(100) == 5

    # Zero-rejected batch
    clean_batch = calculate_member_quality_payout(
        assigned_qty=6,
        grade_a_qty=6,
        rework_qty=0,
        rejected_qty=0,
        piece_rate="66.67",
        material_cost_per_unit="50.00",
    )
    assert clean_batch.rejection_allowance_cap == 1
    assert clean_batch.rejected_stipend_pay == "0.00"
    assert clean_batch.total_payable_now == "400.02"
    assert clean_batch.rejected_material_loss == "0.00"


def test_cross_page_fresh_workspace_costing_quality_payout_reconciliation() -> None:
    client, _ = _make_client()

    # 1. Create a brand-new SHG workspace (no demo data)
    grp_res = client.post(
        "/api/groups/create",
        json={
            "group_name": "Pragati Artisan SHG",
            "leader_name": "Sunita Jadhav",
            "phone": "9823011223",
            "preferred_language": "mr",
        },
    )
    assert grp_res.status_code == 201
    grp_data = grp_res.json()
    leader_headers = {"Authorization": f"Bearer {grp_data['accessToken']}"}

    mem_code = grp_data["invites"]["member"]
    qc_code = grp_data["invites"]["quality_checker"]

    join_mem = client.post(
        "/api/auth/join-invite",
        json={
            "invite_code": mem_code,
            "member_name": "Meena Kulkarni",
            "phone": "9823011224",
            "preferred_language": "mr",
        },
    )
    assert join_mem.status_code == 200
    member_id = join_mem.json()["member_id"]
    member_headers = {"Authorization": f"Bearer {join_mem.json()['accessToken']}"}

    join_qc = client.post(
        "/api/auth/join-invite",
        json={
            "invite_code": qc_code,
            "member_name": "Asha Patil",
            "phone": "9823011225",
            "preferred_language": "mr",
        },
    )
    assert join_qc.status_code == 200
    qc_headers = {"Authorization": f"Bearer {join_qc.json()['accessToken']}"}

    # Enable Craft skill & hours on Meena so allocation links her cleanly
    upd_prof = client.put(
        "/api/profile/me",
        headers=member_headers,
        json={
            "skills": [{"name": "craft", "level": "expert", "score": 100}],
            "daily_hours": 7,
            "available_for_orders": True,
        },
    )
    assert upd_prof.status_code == 200

    # 2. Leader creates a new 50-piece order -> initially 0 linked members on /api/quality/{order_id}
    ord_res = client.post(
        "/api/orders",
        headers=leader_headers,
        json={
            "title": "Handwoven Bamboo Baskets",
            "category": "crafts",
            "quantity": 50,
            "unit": "pieces",
            "buyerName": "Satara Co-op",
            "totalAmount": "10200.00",
        },
    )
    assert ord_res.status_code == 201
    order_id = ord_res.json()["id"]

    empty_qc = client.get(f"/api/quality/{order_id}", headers=qc_headers)
    assert empty_qc.status_code == 200
    assert empty_qc.json()["member_inspections"] == []

    # 3. Leader saves precision costing: 50 pcs, materials=4000 (80/pc), hours=56 * rate=62.50 = 3500 (70/pc), overhead=1000, markup=20%
    cost_res = client.post(
        "/api/costing",
        headers=leader_headers,
        json={
            "order_id": order_id,
            "order_quantity": 50,
            "material_cost": "4000",
            "labour_hours": "56",
            "hourly_rate": "62.50",
            "overhead_cost": "1000",
            "markup_percent": "20",
        },
    )
    assert cost_res.status_code == 200
    c_body = cost_res.json()
    assert c_body["total_labour_cost"] == "3500.00"
    assert c_body["total_cost"] == "8500.00"
    assert c_body["fair_quote"] == "10200.00"
    assert c_body["projected_group_profit"] == "1700.00"
    assert c_body["piece_rate"] == "70.00"
    assert c_body["material_cost_per_unit"] == "80.00"
    assert c_body["min_wage_compliant"] is True

    # 4. Allocate 50 pcs to Meena
    alloc_res = client.post(
        f"/api/orders/{order_id}/allocate",
        headers=leader_headers,
        json={"requiredSkill": "craft", "quantityRequired": 50, "createProposal": False},
    )
    assert alloc_res.status_code == 200
    assert alloc_res.json()["assignments"][0]["memberId"] == member_id
    assert alloc_res.json()["assignments"][0]["assignedQuantity"] == 50

    # Overflow guard check: 45 + 5 + 1 = 51 > 50 must return 400
    bad_qc = client.put(
        f"/api/quality/{order_id}/member/{member_id}",
        headers=qc_headers,
        json={"grade_a_qty": 45, "rework_qty": 5, "rejected_qty": 1},
    )
    assert bad_qc.status_code == 400

    # 5. QC saves 42 Grade A / 5 Rework / 3 Rejected for Meena
    qc_save1 = client.put(
        f"/api/quality/{order_id}/member/{member_id}",
        headers=qc_headers,
        json={
            "grade_a_qty": 42,
            "rework_qty": 5,
            "rejected_qty": 3,
            "notes": "Fix loose weaving on 5 baskets",
            "inspector_name": "Asha Patil",
        },
    )
    assert qc_save1.status_code == 200
    q1_qc = qc_save1.json()
    assert q1_qc["quality_passed"] is False
    assert len(q1_qc["member_inspections"]) == 1
    m1_qc = q1_qc["member_inspections"][0]
    assert m1_qc["member_name"] == "Meena Kulkarni"
    assert m1_qc["task_name"]
    assert m1_qc["payout"]["rejection_allowance_cap"] == 2
    assert m1_qc["payout"]["stipend_eligible_rejected"] == 2
    assert m1_qc["payout"]["uncapped_excess_rejected"] == 1
    # Strict QC privacy: financial rupee fields must be omitted from JSON for checker role
    for hidden_key in ("piece_rate", "grade_a_pay", "rework_held_potential", "rejected_stipend_pay", "total_payable_now"):
        assert hidden_key not in m1_qc["payout"]
    ov1_qc = q1_qc["overall_summary"]
    assert ov1_qc["rejection_rate_percent"] == "6.0"
    for hidden_ov_key in ("projected_group_profit", "adjusted_group_profit", "revised_group_profit", "total_rejected_material_loss", "total_rejected_stipend", "total_member_payout_now"):
        assert hidden_ov_key not in ov1_qc

    # Leader view of /api/quality & /payouts sees full reconciled financial metrics
    q1 = client.get(f"/api/quality/{order_id}", headers=leader_headers).json()
    m1 = q1["member_inspections"][0]
    assert m1["payout"]["grade_a_pay"] == "2940.00"
    assert m1["payout"]["rework_held_potential"] == "350.00"
    assert m1["payout"]["rejected_stipend_pay"] == "14.00"
    assert m1["payout"]["total_payable_now"] == "2954.00"
    assert m1["payout"]["rejected_material_loss"] == "240.00"

    ov1 = q1["overall_summary"]
    assert ov1["total_assigned"] == 50
    assert ov1["total_grade_a"] == 42
    assert ov1["total_rework"] == 5
    assert ov1["total_rejected"] == 3
    assert ov1["rejection_rate_percent"] == "6.0"
    assert ov1["total_member_payout_now"] == "2954.00"
    assert ov1["total_rejected_material_loss"] == "240.00"
    assert ov1["total_rejected_stipend"] == "14.00"
    assert ov1["adjusted_group_profit"] == "1446.00"  # 1700.00 - 240.00 - 14.00
    assert ov1["revised_group_profit"] == "1446.00"

    # Check Leader /payouts includes profit_protection strip + members
    pay1_leader = client.get(f"/api/orders/{order_id}/payouts", headers=leader_headers).json()
    assert pay1_leader["totalNetPayout"] == "2954.00"
    assert pay1_leader["profit_protection"]["revised_group_profit"] == "1446.00"

    # Member sees ONLY self payout and zero profit_protection
    pay1 = client.get(f"/api/orders/{order_id}/payouts", headers=member_headers).json()
    assert pay1["totalNetPayout"] == "2954.00"
    assert pay1["stage"] == "work_done"
    assert len(pay1["members"]) == 1
    assert pay1["members"][0]["memberId"] == member_id
    assert pay1["members"][0]["gradeAPay"] == "2940.00"
    assert pay1["members"][0]["reworkHeldPotential"] == "350.00"
    assert pay1["members"][0]["rejectedStipendPay"] == "14.00"
    assert pay1["members"][0]["totalPayableNow"] == "2954.00"
    assert "profit_protection" not in pay1

    # 6. Move 5 rework units -> Grade A (47 / 0 / 3)
    qc_save2 = client.put(
        f"/api/quality/{order_id}/member/{member_id}",
        headers=qc_headers,
        json={"grade_a_qty": 47, "rework_qty": 0, "rejected_qty": 3},
    )
    assert qc_save2.status_code == 200
    assert qc_save2.json()["quality_passed"] is True

    q2_leader = client.get(f"/api/quality/{order_id}", headers=leader_headers).json()
    assert q2_leader["overall_summary"]["total_member_payout_now"] == "3304.00"
    assert q2_leader["overall_summary"]["total_rework_held"] == "0.00"

    pay2 = client.get(f"/api/orders/{order_id}/payouts", headers=member_headers).json()
    assert pay2["totalNetPayout"] == "3304.00"
    assert pay2["stage"] == "quality_passed"
    assert pay2["qualityPassed"] is True


def test_role_privacy_member_only_sees_self_on_multi_member_order() -> None:
    from app.mocks.seed_data import MEMBER_G1_M4_ID, MEMBER_G1_MEMBER_ID, ORDER_G1_GARMENTS_ID

    client, _ = _make_client()
    # Seeded Member A (MEMBER_G1_MEMBER_ID) vs Leader vs QC on ORD-2026-101 (3 members)
    ldr_sess = client.post("/api/auth/session", json={"role": "leader"}).json()
    mem_sess = client.post("/api/auth/session", json={"role": "member"}).json()
    qc_sess = client.post("/api/auth/session", json={"role": "quality_checker"}).json()

    ldr_res = client.get(
        f"/api/orders/{ORDER_G1_GARMENTS_ID}/payouts",
        headers={"Authorization": f"Bearer {ldr_sess['accessToken']}"},
    ).json()
    assert len(ldr_res["members"]) == 3
    assert ldr_res["totalNetPayout"] == "7000.00"
    assert ldr_res["profit_protection"]["projected_group_profit"] == "3400.00"
    assert ldr_res["profit_protection"]["revised_group_profit"] == "3400.00"
    assert ldr_res["profit_protection"]["rejection_rate_percent"] == "0.0"

    mem_res = client.get(
        f"/api/orders/{ORDER_G1_GARMENTS_ID}/payouts",
        headers={"Authorization": f"Bearer {mem_sess['accessToken']}"},
    ).json()
    assert len(mem_res["members"]) == 1
    assert mem_res["members"][0]["memberId"] == MEMBER_G1_MEMBER_ID
    assert all(m["memberId"] != MEMBER_G1_M4_ID for m in mem_res["members"])
    assert mem_res["totalNetPayout"] == "2450.00"
    assert "profit_protection" not in mem_res

    qc_pay_res = client.get(
        f"/api/orders/{ORDER_G1_GARMENTS_ID}/payouts",
        headers={"Authorization": f"Bearer {qc_sess['accessToken']}"},
    ).json()
    assert qc_pay_res["members"] == []
    assert qc_pay_res["totalNetPayout"] == "200.00"
    assert qc_pay_res["qcFeeItem"]["amount"] == "200.00"
    assert qc_pay_res["qcFeeItem"]["inspectedUnits"] == 100
    assert "profit_protection" not in qc_pay_res
    assert "leaderFeeItem" not in qc_pay_res
    assert "leaderCoordinationFee" not in qc_pay_res
    assert "totalOrderPayout" not in qc_pay_res


def test_costing_fees_leader_production_dedupe_and_hybrid_settlements() -> None:
    from app.mocks.seed_data import GROUP_1_ID, MEMBER_G1_LEADER_ID, MEMBER_G1_MEMBER_ID

    client, db = _make_client()

    # 1. Exact costing math with explicit Leader & QC fees
    res = calculate_exact_costing(
        order_quantity=100,
        material_cost="8000",
        labour_hours="112",
        hourly_rate="62.50",
        overhead_cost="1500",
        leader_coordination_fee="300",
        qc_inspection_fee="200",
        markup_percent="20",
    )
    assert res.total_cost == "17000.00"
    assert res.leader_coordination_fee == "300.00"
    assert res.qc_inspection_fee == "200.00"
    assert res.fair_quote == "20400.00"
    assert res.piece_rate == "70.00"

    # 2. Leader + Production no double-counting + QC inspection filter + hybrid UPI/Cash flow
    ldr_sess = client.post("/api/auth/session", json={"role": "leader"}).json()
    mem_sess = client.post("/api/auth/session", json={"role": "member"}).json()
    qc_sess = client.post("/api/auth/session", json={"role": "quality_checker"}).json()
    ldr_headers = {"Authorization": f"Bearer {ldr_sess['accessToken']}"}
    mem_headers = {"Authorization": f"Bearer {mem_sess['accessToken']}"}
    qc_headers = {"Authorization": f"Bearer {qc_sess['accessToken']}"}

    # Create fresh order and assign work to both Member A (20) and Leader (10)
    ord_res = client.post(
        "/api/orders",
        headers=ldr_headers,
        json={
            "title": "Embroidered Shawls",
            "category": "garments",
            "quantity": 30,
            "unit": "pieces",
            "deadlineDays": 10,
            "quotedRatePerUnit": "224.00",
            "buyerName": "Co-op Emporium",
        },
    )
    assert ord_res.status_code == 201
    oid = ord_res.json()["id"]

    cost_res = client.post(
        "/api/costing",
        headers=ldr_headers,
        json={
            "order_id": oid,
            "order_quantity": 30,
            "material_cost": 1500,
            "labour_hours": 48,
            "hourly_rate": 62.5,
            "overhead_cost": 500,
            "leader_coordination_fee": 350,
            "qc_inspection_fee": 250,
            "markup_percent": 20,
        },
    )
    assert cost_res.status_code == 200
    assert cost_res.json()["piece_rate"] == "100.00"
    assert cost_res.json()["leader_coordination_fee"] == "350.00"
    assert cost_res.json()["qc_inspection_fee"] == "250.00"

    # Leader and Member A both log work; QC grades 20 + 10 Grade A
    assert (
        client.post(
            "/api/work-logs",
            headers=mem_headers,
            json={"orderId": oid, "memberId": MEMBER_G1_MEMBER_ID, "memberName": "Member A (Demo)", "unitsCompleted": 20, "unit": "pieces"},
        ).status_code
        == 201
    )
    assert (
        client.post(
            "/api/work-logs",
            headers=ldr_headers,
            json={"orderId": oid, "memberId": MEMBER_G1_LEADER_ID, "memberName": "Demo Leader (Group A)", "unitsCompleted": 10, "unit": "pieces"},
        ).status_code
        == 201
    )
    assert (
        client.put(
            f"/api/quality/{oid}/member/{MEMBER_G1_MEMBER_ID}",
            headers=qc_headers,
            json={"grade_a_qty": 20, "rework_qty": 0, "rejected_qty": 0},
        ).status_code
        == 200
    )
    assert (
        client.put(
            f"/api/quality/{oid}/member/{MEMBER_G1_LEADER_ID}",
            headers=qc_headers,
            json={"grade_a_qty": 10, "rework_qty": 0, "rejected_qty": 0},
        ).status_code
        == 200
    )

    leader_summary = client.get(f"/api/orders/{oid}/payouts", headers=ldr_headers).json()
    # Member A = 2000.00, Leader production = 1000.00, Leader coord = 350.00, QC = 250.00 => 3600.00 (no double count!)
    assert leader_summary["leaderFeeItem"]["coordinationFee"] == "350.00"
    assert leader_summary["leaderFeeItem"]["productionPay"] == "1000.00"
    assert leader_summary["leaderFeeItem"]["amount"] == "1350.00"
    assert leader_summary["qcFeeItem"]["amount"] == "250.00"
    assert leader_summary["totalOrderPayout"] == "3600.00"

    # Check GET /api/payouts list filtering for QC (only inspected orders!)
    qc_overview = client.get("/api/payouts", headers=qc_headers).json()
    qc_order_ids = {o["orderId"] for o in qc_overview["orders"]}
    assert oid in qc_order_ids
    # ORD-2026-103 has 0 inspected units and qualityPassed=False -> hidden from QC
    assert "10000000-0000-4000-8000-000000000103" not in qc_order_ids

    # Satisfy buyer payment + quorum payout release gates before settling payouts
    buyer_info = client.get(f"/api/buyer/orders/{oid}", headers=ldr_headers).json()
    assert (
        client.post(
            f"/api/buyer/orders/{oid}/confirm-payment",
            headers=ldr_headers,
            json={
                "payerName": "Co-op Emporium",
                "paymentRef": "UTR-BUYER-COOP-01",
                "paidAmount": buyer_info["remainingBalance"],
            },
        ).status_code
        == 200
    )
    assert (
        client.post(f"/api/orders/{oid}/payouts/approve", headers=ldr_headers, json={}).status_code
        == 200
    )

    # UPI settlement requires valid UTR >= 6 chars
    bad_upi = client.post(
        f"/api/payouts/{oid}/settle",
        headers=ldr_headers,
        json={
            "recipientId": MEMBER_G1_MEMBER_ID,
            "recipientRole": "member",
            "paymentMode": "upi",
            "utrReference": "12",
        },
    )
    assert bad_upi.status_code == 400

    good_upi = client.post(
        f"/api/payouts/{oid}/settle",
        headers=ldr_headers,
        json={
            "recipientId": MEMBER_G1_MEMBER_ID,
            "recipientRole": "member",
            "paymentMode": "upi",
            "utrReference": "429811023456",
        },
    )
    assert good_upi.status_code == 200
    assert good_upi.json()["settlementStatus"] == "verified_paid"
    assert good_upi.json()["utrReference"] == "429811023456"

    # Cash 2-step settlement for QC fee: Leader marks Cash Paid -> awaiting_cash_confirm -> QC confirms
    qc_id = leader_summary["qcFeeItem"]["recipientId"]
    cash_step1 = client.post(
        f"/api/payouts/{oid}/settle",
        headers=ldr_headers,
        json={
            "recipientId": qc_id,
            "recipientRole": "quality_checker",
            "paymentMode": "cash",
        },
    )
    assert cash_step1.status_code == 200
    assert cash_step1.json()["settlementStatus"] == "awaiting_cash_confirm"

    # Member cannot confirm QC's cash receipt
    forbidden_confirm = client.post(
        f"/api/payouts/{oid}/confirm-cash",
        headers=mem_headers,
        json={"recipientId": qc_id, "recipientRole": "quality_checker"},
    )
    assert forbidden_confirm.status_code == 403

    cash_step2 = client.post(
        f"/api/payouts/{oid}/confirm-cash",
        headers=qc_headers,
        json={},
    )
    assert cash_step2.status_code == 200
    assert cash_step2.json()["settlementStatus"] == "verified_paid"
    assert cash_step2.json()["summary"]["qcFeeItem"]["settlementStatus"] == "verified_paid"

    # Verify KPI totals update for Leader (Member A 2000 UPI + QC 250 Cash = 2250 paid, Leader 1350 pending)
    ldr_overview = client.get("/api/payouts", headers=ldr_headers).json()
    assert float(ldr_overview["upiPaidTotal"]) >= 2000.0
    assert float(ldr_overview["cashPaidTotal"]) >= 250.0


def test_end_to_end_golden_path_costing_rework_resolution_payouts() -> None:
    """Golden-path chain: Costing (w/ Leader+QC fees) -> Allocation -> Work Log cap -> Quality -> Rework Resolve -> Payouts."""
    from app.mocks.seed_data import MEMBER_G1_MEMBER_ID

    client, _ = _make_client()
    ldr_sess = client.post("/api/auth/session", json={"role": "leader"}).json()
    mem_sess = client.post("/api/auth/session", json={"role": "member"}).json()
    qc_sess = client.post("/api/auth/session", json={"role": "quality_checker"}).json()
    ldr_headers = {"Authorization": f"Bearer {ldr_sess['accessToken']}"}
    mem_headers = {"Authorization": f"Bearer {mem_sess['accessToken']}"}
    qc_headers = {"Authorization": f"Bearer {qc_sess['accessToken']}"}

    # 1. Create 50-unit order
    ord_res = client.post(
        "/api/orders",
        headers=ldr_headers,
        json={
            "title": "Golden Audit Shawls",
            "category": "garments",
            "quantity": 50,
            "unit": "pieces",
            "buyerName": "Audit Craft Store",
        },
    )
    assert ord_res.status_code == 201
    oid = ord_res.json()["id"]

    # 2. Costing with explicit Leader (300) + QC (200) fees:
    #    Mat 4000 (80/pc) + Labour 3500 (56*62.50 => 70/pc!) + Overhead 500 + Leader 300 + QC 200 = 8500 Total Cost
    #    Markup 20% = 1700 => Fair Quote 10200, Projected Profit 1700
    cost_res = client.post(
        "/api/costing",
        headers=ldr_headers,
        json={
            "order_id": oid,
            "order_quantity": 50,
            "material_cost": "4000",
            "labour_hours": "56",
            "hourly_rate": "62.50",
            "overhead_cost": "500",
            "leader_coordination_fee": "300",
            "qc_inspection_fee": "200",
            "markup_percent": "20",
        },
    )
    assert cost_res.status_code == 200
    c_body = cost_res.json()
    assert c_body["total_cost"] == "8500.00"
    assert c_body["fair_quote"] == "10200.00"
    assert c_body["projected_group_profit"] == "1700.00"
    assert c_body["piece_rate"] == "70.00"  # Operational fees MUST NOT inflate piece_rate!
    assert c_body["leader_coordination_fee"] == "300.00"
    assert c_body["qc_inspection_fee"] == "200.00"

    # 3. Allocate 50 units to Member A & verify work log cannot exceed order qty 50
    alloc_res = client.post(
        f"/api/orders/{oid}/allocate",
        headers=ldr_headers,
        json={
            "requiredSkill": "stitching",
            "quantityRequired": 50,
            "overrides": [{"memberId": MEMBER_G1_MEMBER_ID, "assignedQuantity": 50}],
            "createProposal": False,
        },
    )
    assert alloc_res.status_code == 200

    wl_ok = client.post(
        "/api/work-logs",
        headers=mem_headers,
        json={
            "orderId": oid,
            "memberId": MEMBER_G1_MEMBER_ID,
            "memberName": "Member A (Demo)",
            "unitsCompleted": 50,
            "unit": "pieces",
        },
    )
    assert wl_ok.status_code == 201

    wl_over = client.post(
        "/api/work-logs",
        headers=mem_headers,
        json={
            "orderId": oid,
            "memberId": MEMBER_G1_MEMBER_ID,
            "memberName": "Member A (Demo)",
            "unitsCompleted": 1,
            "unit": "pieces",
        },
    )
    assert wl_over.status_code == 400

    # 4. QC inspection cannot exceed logged units (50), then record 42 Grade A / 5 Rework / 3 Rejected
    qc_over = client.post(
        f"/api/orders/{oid}/quality-checks",
        headers=qc_headers,
        json={
            "checkpointStage": "before_dispatch",
            "label": "Batch Audit",
            "memberId": MEMBER_G1_MEMBER_ID,
            "acceptedQuantity": 45,
            "reworkQuantity": 5,
            "rejectedQuantity": 1,
        },
    )
    assert qc_over.status_code == 400

    qc_rec = client.post(
        f"/api/orders/{oid}/quality-checks",
        headers=qc_headers,
        json={
            "checkpointStage": "before_dispatch",
            "label": "Batch Audit",
            "memberId": MEMBER_G1_MEMBER_ID,
            "acceptedQuantity": 42,
            "reworkQuantity": 5,
            "rejectedQuantity": 3,
        },
    )
    assert qc_rec.status_code == 201
    rework_id = qc_rec.json()["rework"]["id"]

    # Keep member_quality_inspections synced at (42, 5, 3) before rework resolve
    assert (
        client.put(
            f"/api/quality/{oid}/member/{MEMBER_G1_MEMBER_ID}",
            headers=qc_headers,
            json={"grade_a_qty": 42, "rework_qty": 5, "rejected_qty": 3},
        ).status_code
        == 200
    )

    p1 = client.get(f"/api/orders/{oid}/payouts", headers=ldr_headers).json()
    assert p1["totalNetPayout"] == "2954.00"
    assert p1["totalOrderPayout"] == "3454.00"
    assert p1["profit_protection"]["revised_group_profit"] == "1446.00"

    # 5. Resolve all 5 rework units -> Grade A (47 / 0 / 3)
    rw_res = client.post(
        f"/api/orders/{oid}/rework/{rework_id}/resolve",
        headers=qc_headers,
        json={"acceptedQuantity": 5, "rejectedQuantity": 0, "notes": "Fixed and accepted"},
    )
    assert rw_res.status_code == 200
    assert rw_res.json()["readiness"]["acceptedQuantity"] == 47
    assert rw_res.json()["readiness"]["reworkQuantity"] == 0

    mq_after = client.get(f"/api/quality/{oid}", headers=ldr_headers).json()
    assert mq_after["member_inspections"][0]["grade_a_qty"] == 47
    assert mq_after["member_inspections"][0]["rework_qty"] == 0
    assert mq_after["overall_summary"]["total_member_payout_now"] == "3304.00"

    p2 = client.get(f"/api/orders/{oid}/payouts", headers=ldr_headers).json()
    assert p2["totalNetPayout"] == "3304.00"
    assert p2["totalOrderPayout"] == "3804.00"  # 3304 + 200 + 300
    assert p2["profit_protection"]["revised_group_profit"] == "1446.00"
