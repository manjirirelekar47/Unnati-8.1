"""Seed data and golden regression scenarios for UNNATI."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone


def _future_iso(days: int) -> str:
    return (
        (datetime.now(timezone.utc) + timedelta(days=days))
        .isoformat()
        .replace("+00:00", "Z")
    )

from app.engines.cost_engine import (
    CostEstimateInput,
    MaterialLineItem,
    calculate_order_cost,
)
from app.engines.payout_engine import MemberWorkInput, calculate_payouts
from app.schemas.api import (
    AgentEvent,
    Order,
    OrderItemSchema,
    OrderPayoutSummary,
    PayoutMemberItem,
    Proposal,
    QualityCheckItem,
    UnitOption,
)

# Deterministic UUIDs for repeatable seeding and demo reset
GROUP_1_ID = "11111111-1111-4111-8111-000000000001"
GROUP_2_ID = "11111111-1111-4111-8111-000000000002"

MEMBER_G1_LEADER_ID = "22222222-2222-4222-8222-000000000001"
MEMBER_G1_MEMBER_ID = "22222222-2222-4222-8222-000000000002"
MEMBER_G1_CHECKER_ID = "22222222-2222-4222-8222-000000000003"
MEMBER_G1_M4_ID = "22222222-2222-4222-8222-000000000004"
MEMBER_G1_M5_ID = "22222222-2222-4222-8222-000000000005"
MEMBER_G1_M6_ID = "22222222-2222-4222-8222-000000000006"

MEMBER_G2_LEADER_ID = "22222222-2222-4222-8222-000000000101"
MEMBER_G2_MEMBER_ID = "22222222-2222-4222-8222-000000000102"
MEMBER_G2_CHECKER_ID = "22222222-2222-4222-8222-000000000103"

ORDER_G1_GARMENTS_ID = "10000000-0000-4000-8000-000000000101"
ORDER_G1_FOOD_ID = "10000000-0000-4000-8000-000000000102"
ORDER_G1_CRAFTS_ID = "10000000-0000-4000-8000-000000000103"
ORDER_G2_FOOD_ID = "20000000-0000-4000-8000-000000000201"

PROPOSAL_G1_GOLDEN_ID = "30000000-0000-4000-8000-000000000301"
PROPOSAL_G1_PAYOUT_ID = "30000000-0000-4000-8000-000000000302"
PROPOSAL_G1_ALLOC_ID = "30000000-0000-4000-8000-000000000303"
PROPOSAL_G2_ID = "30000000-0000-4000-8000-000000000401"

# Golden Costing Regression Scenario (Report Section 8.3):
# 100 units, fabric 80.00/unit, labour 7000.00, packaging 500.00, transport 500.00,
# overhead 1000.00, 20% markup -> total cost "17000.00", recommended "20400.00",
# expected profit "3400.00", price per unit "204.00", buyer offer "19000.00".
GOLDEN_COST_ESTIMATE = calculate_order_cost(
    CostEstimateInput(
        order_quantity=100,
        materials=[
            MaterialLineItem(
                name="Handloom Cotton Fabric",
                quantity=100,
                rate="80.00",
                unit="meters",
            )
        ],
        labour_total="7000.00",
        packaging_cost="500.00",
        transport_cost="500.00",
        shared_overhead_cost="1000.00",
        pricing_mode="markup",
        target_pct="20",
        buyer_offer="19000.00",
        estimated_person_days="14",
        skill_level="semi_skilled",
        version=1,
    )
)

GOLDEN_PAYOUT_CALC = calculate_payouts(
    order_id=ORDER_G1_GARMENTS_ID,
    entries=[
        MemberWorkInput(
            member_id=MEMBER_G1_MEMBER_ID,
            member_name="Member A (Demo)",
            task_name="Cut & panel preparation",
            logged_quantity=35,
            accepted_quantity=35,
            piece_rate="70.00",
        ),
        MemberWorkInput(
            member_id=MEMBER_G1_M4_ID,
            member_name="Member B (Demo)",
            task_name="Assembly & finishing",
            logged_quantity=35,
            accepted_quantity=35,
            piece_rate="70.00",
        ),
        MemberWorkInput(
            member_id=MEMBER_G1_M5_ID,
            member_name="Member C (Demo)",
            task_name="Labeling & bundle packing",
            logged_quantity=30,
            accepted_quantity=30,
            piece_rate="70.00",
        ),
    ],
    quality_passed=True,
    buyer_paid=True,
    quorum_approved=False,
)

SEED_GROUPS: list[dict[str, str]] = [
    {
        "id": GROUP_1_ID,
        "name": "Demo Enterprise Collective A",
        "primary_language": "mr",
        "created_at": "2026-11-20T08:00:00Z",
    },
    {
        "id": GROUP_2_ID,
        "name": "Demo Enterprise Collective B",
        "primary_language": "hi",
        "created_at": "2026-11-22T09:00:00Z",
    },
]

SEED_MEMBERS: list[dict[str, object]] = [
    {
        "id": MEMBER_G1_LEADER_ID,
        "group_id": GROUP_1_ID,
        "name": "Demo Leader (Group A)",
        "role": "leader",
        "mobile_e164": "+919823000001",
        "skills": ["coordination", "costing", "packaging"],
        "available_capacity": 40,
        "current_assigned_load": 10,
        "language": "mr",
    },
    {
        "id": MEMBER_G1_MEMBER_ID,
        "group_id": GROUP_1_ID,
        "name": "Member A (Demo)",
        "role": "member",
        "mobile_e164": "+919823000002",
        "skills": ["stitching", "pickling", "pottery_painting"],
        "available_capacity": 50,
        "current_assigned_load": 35,
        "language": "mr",
    },
    {
        "id": MEMBER_G1_CHECKER_ID,
        "group_id": GROUP_1_ID,
        "name": "Quality Checker (Demo)",
        "role": "checker",
        "mobile_e164": "+919823000003",
        "skills": ["quality_inspection", "packaging"],
        "available_capacity": 45,
        "current_assigned_load": 15,
        "language": "mr",
    },
    {
        "id": MEMBER_G1_M4_ID,
        "group_id": GROUP_1_ID,
        "name": "Member B (Demo)",
        "role": "member",
        "mobile_e164": "+919823000004",
        "skills": ["stitching", "spice_grinding"],
        "available_capacity": 50,
        "current_assigned_load": 35,
        "language": "hi",
    },
    {
        "id": MEMBER_G1_M5_ID,
        "group_id": GROUP_1_ID,
        "name": "Member C (Demo)",
        "role": "member",
        "mobile_e164": "+919823000005",
        "skills": ["packaging", "labeling", "basket_weaving"],
        "available_capacity": 45,
        "current_assigned_load": 30,
        "language": "mr",
    },
    {
        "id": MEMBER_G1_M6_ID,
        "group_id": GROUP_1_ID,
        "name": "Member D (Demo)",
        "role": "member",
        "mobile_e164": "+919823000006",
        "skills": ["pickling", "jar_sealing"],
        "available_capacity": 60,
        "current_assigned_load": 40,
        "language": "en",
    },
    # Isolated Group B accounts
    {
        "id": MEMBER_G2_LEADER_ID,
        "group_id": GROUP_2_ID,
        "name": "Demo Leader (Group B)",
        "role": "leader",
        "mobile_e164": "+919823000007",
        "skills": ["coordination", "food_processing"],
        "available_capacity": 40,
        "current_assigned_load": 10,
        "language": "hi",
    },
    {
        "id": MEMBER_G2_MEMBER_ID,
        "group_id": GROUP_2_ID,
        "name": "Member B1 (Demo)",
        "role": "member",
        "mobile_e164": "+919823000008",
        "skills": ["packaging", "roasting"],
        "available_capacity": 45,
        "current_assigned_load": 20,
        "language": "hi",
    },
    {
        "id": MEMBER_G2_CHECKER_ID,
        "group_id": GROUP_2_ID,
        "name": "Quality Checker (Group B)",
        "role": "checker",
        "mobile_e164": "+919823000009",
        "skills": ["quality_inspection"],
        "available_capacity": 40,
        "current_assigned_load": 10,
        "language": "hi",
    },
]

SEED_ORDERS: list[Order] = [
    Order(
        id=ORDER_G1_GARMENTS_ID,
        groupId=GROUP_1_ID,
        code="ORD-2026-101",
        title="Handloom Cotton Tote Sets",
        category="garments",
        categoryLabel="Garments",
        quantity=100,
        unit="sets",
        unitMeta=UnitOption(id="sets", label="sets", abbreviation="sets"),
        deadlineDays=14,
        dueDate=_future_iso(14),
        quotedRatePerUnit="204.00",
        totalAmount="20400.00",
        buyerName="District Craft Emporium",
        shgName="Demo Enterprise Collective A",
        status="quality_check",
        fairWageFloorPerUnit="170.00",
        laborRatePerUnit="70.00",
        estimatedMarginPct="16.67",
        buyerPaid=True,
        qualityPassed=True,
        quorumApproved=False,
        qualityChecklist=[
            QualityCheckItem(
                id="qc-g-1",
                label="Handle load & reinforced seam check",
                required=True,
                passed=True,
            ),
            QualityCheckItem(
                id="qc-g-2",
                label="Dimensions and dye consistency verified",
                required=True,
                passed=True,
            ),
        ],
        items=[
            OrderItemSchema(
                id="10000000-0000-4000-8000-000000001101",
                productCategoryId="garments",
                categoryLabel="Garments",
                productName="Handloom Cotton Tote Sets",
                quantity=100,
                unit=UnitOption(id="sets", label="sets", abbreviation="sets"),
                qualityChecklist=[
                    QualityCheckItem(
                        id="qc-g-1",
                        label="Handle load & reinforced seam check",
                        required=True,
                        passed=True,
                    ),
                    QualityCheckItem(
                        id="qc-g-2",
                        label="Dimensions and dye consistency verified",
                        required=True,
                        passed=True,
                    ),
                ],
            )
        ],
        createdAt="2026-12-01T09:00:00Z",
        updatedAt="2026-12-03T08:00:00Z",
    ),
    Order(
        id=ORDER_G1_FOOD_ID,
        groupId=GROUP_1_ID,
        code="ORD-2026-102",
        title="Mango Pickle Jars & Spice Blends",
        category="food",
        categoryLabel="Food products",
        quantity=120,
        unit="jars",
        unitMeta=UnitOption(id="jars", label="jars", abbreviation="jars"),
        deadlineDays=10,
        dueDate=_future_iso(10),
        quotedRatePerUnit="220.00",
        totalAmount="26400.00",
        buyerName="Sahyadri Agro Co-op",
        shgName="Demo Enterprise Collective A",
        status="in_production",
        fairWageFloorPerUnit="180.00",
        laborRatePerUnit="75.00",
        estimatedMarginPct="18.18",
        buyerPaid=False,
        qualityPassed=False,
        quorumApproved=False,
        qualityChecklist=[
            QualityCheckItem(
                id="qc-f-1",
                label="Airtight jar seal and zero oil leakage",
                required=True,
                passed=True,
            ),
            QualityCheckItem(
                id="qc-f-2",
                label="Net weight 500g and batch date label verified",
                required=True,
                passed=False,
            ),
        ],
        items=[
            OrderItemSchema(
                id="10000000-0000-4000-8000-000000001102",
                productCategoryId="food",
                categoryLabel="Food products",
                productName="500g Mango Pickle Glass Jars",
                quantity=120,
                unit=UnitOption(id="jars", label="jars", abbreviation="jars"),
                qualityChecklist=[
                    QualityCheckItem(
                        id="qc-f-1",
                        label="Airtight jar seal and zero oil leakage",
                        required=True,
                        passed=True,
                    ),
                    QualityCheckItem(
                        id="qc-f-2",
                        label="Net weight 500g and batch date label verified",
                        required=True,
                        passed=False,
                    ),
                ],
            )
        ],
        createdAt="2026-12-02T08:15:00Z",
        updatedAt="2026-12-03T09:00:00Z",
    ),
    Order(
        id=ORDER_G1_CRAFTS_ID,
        groupId=GROUP_1_ID,
        code="ORD-2026-103",
        title="Hand-Painted Terracotta Planters",
        category="crafts",
        categoryLabel="Handmade crafts",
        quantity=90,
        unit="pieces",
        unitMeta=UnitOption(id="pieces", label="pieces", abbreviation="pcs"),
        deadlineDays=15,
        dueDate=_future_iso(15),
        quotedRatePerUnit="175.00",
        totalAmount="15750.00",
        buyerName="Kala Gram Craft Collective",
        shgName="Demo Enterprise Collective A",
        status="awaiting_approval",
        fairWageFloorPerUnit="140.00",
        laborRatePerUnit="80.00",
        estimatedMarginPct="20.00",
        buyerPaid=False,
        qualityPassed=False,
        quorumApproved=False,
        qualityChecklist=[
            QualityCheckItem(
                id="qc-c-1",
                label="Kiln surface even and crack-free",
                required=True,
                passed=None,
            ),
            QualityCheckItem(
                id="qc-c-2",
                label="Protective paper-pulp sleeve wrapped",
                required=True,
                passed=None,
            ),
        ],
        items=[
            OrderItemSchema(
                id="10000000-0000-4000-8000-000000001103",
                productCategoryId="crafts",
                categoryLabel="Handmade crafts",
                productName="Hand-Painted Terracotta Planters",
                quantity=90,
                unit=UnitOption(id="pieces", label="pieces", abbreviation="pcs"),
                qualityChecklist=[
                    QualityCheckItem(
                        id="qc-c-1",
                        label="Kiln surface even and crack-free",
                        required=True,
                        passed=None,
                    ),
                    QualityCheckItem(
                        id="qc-c-2",
                        label="Protective paper-pulp sleeve wrapped",
                        required=True,
                        passed=None,
                    ),
                ],
            )
        ],
        createdAt="2026-12-03T07:30:00Z",
        updatedAt="2026-12-03T09:10:00Z",
    ),
    # Isolated Group B Order
    Order(
        id=ORDER_G2_FOOD_ID,
        groupId=GROUP_2_ID,
        code="ORD-2026-201",
        title="Roasted Millet Snack Packs",
        category="food",
        categoryLabel="Food products",
        quantity=60,
        unit="packs",
        unitMeta=UnitOption(id="packs", label="packs", abbreviation="packs"),
        deadlineDays=8,
        dueDate=_future_iso(8),
        quotedRatePerUnit="150.00",
        totalAmount="9000.00",
        buyerName="Regional Nutrition Program",
        shgName="Demo Enterprise Collective B",
        status="in_production",
        fairWageFloorPerUnit="120.00",
        estimatedMarginPct="20.00",
        buyerPaid=False,
        qualityPassed=False,
        quorumApproved=False,
        qualityChecklist=[
            QualityCheckItem(
                id="qc-g2-1",
                label="Moisture-proof pouch heat seal intact",
                required=True,
                passed=True,
            )
        ],
        items=[
            OrderItemSchema(
                id="20000000-0000-4000-8000-000000002101",
                productCategoryId="food",
                categoryLabel="Food products",
                productName="Roasted Millet Snack Packs",
                quantity=60,
                unit=UnitOption(id="packs", label="packs", abbreviation="packs"),
                qualityChecklist=[
                    QualityCheckItem(
                        id="qc-g2-1",
                        label="Moisture-proof pouch heat seal intact",
                        required=True,
                        passed=True,
                    )
                ],
            )
        ],
        createdAt="2026-12-02T10:00:00Z",
        updatedAt="2026-12-03T08:30:00Z",
    ),
]

SEED_PROPOSALS: list[Proposal] = [
    Proposal(
        id=PROPOSAL_G1_GOLDEN_ID,
        groupId=GROUP_1_ID,
        orderId=ORDER_G1_GARMENTS_ID,
        proposalType="pricing_quote",
        title="Golden Fair-Price Quote for Cotton Tote Sets (100 sets)",
        summary="100 sets: fabric ₹80.00/unit, labour ₹7,000.00, packaging ₹500.00, transport ₹500.00, overhead ₹1,000.00.",
        plainExplanation=(
            f"Total cost is ₹{GOLDEN_COST_ESTIMATE.total_cost}. Suggested price at 20% markup is "
            f"₹{GOLDEN_COST_ESTIMATE.recommended_price} (₹{GOLDEN_COST_ESTIMATE.price_per_unit}/set) "
            f"for ₹{GOLDEN_COST_ESTIMATE.expected_profit} group profit. Buyer offered ₹19,000.00 (below target)."
        ),
        proposedRatePerUnit=GOLDEN_COST_ESTIMATE.price_per_unit,
        fairWageFloorPerUnit=GOLDEN_COST_ESTIMATE.cost_per_unit,
        totalCost=GOLDEN_COST_ESTIMATE.total_cost,
        recommendedPrice=GOLDEN_COST_ESTIMATE.recommended_price,
        buyerOffer="19000.00",
        warnings=list(GOLDEN_COST_ESTIMATE.warnings),
        status="pending",
        approvalsCount=2,
        requiredQuorum=3,
        expiresAt=(
            (datetime.now(timezone.utc) + timedelta(days=7))
            .isoformat()
            .replace("+00:00", "Z")
        ),
        createdAt="2026-12-02T09:30:00Z",
        updatedAt="2026-12-02T09:30:00Z",
    ),
    Proposal(
        id=PROPOSAL_G1_PAYOUT_ID,
        groupId=GROUP_1_ID,
        orderId=ORDER_G1_CRAFTS_ID,
        proposalType="pricing_quote",
        title="Suggested Quote for 90 Terracotta Planters",
        summary="90 pieces at ₹175.00/piece covering clay, natural pigments, kiln fuel, and fair wages.",
        plainExplanation="Suggested price ₹15,750.00 keeps ₹3,150.00 as collective surplus after fair labour.",
        proposedRatePerUnit="175.00",
        fairWageFloorPerUnit="140.00",
        totalCost="12600.00",
        recommendedPrice="15750.00",
        buyerOffer="14500.00",
        warnings=["Buyer's offer is ₹1,250.00 below the suggested quote, though still above cost."],
        status="pending",
        approvalsCount=1,
        requiredQuorum=3,
        expiresAt=(
            (datetime.now(timezone.utc) + timedelta(days=7))
            .isoformat()
            .replace("+00:00", "Z")
        ),
        createdAt="2026-12-03T07:45:00Z",
        updatedAt="2026-12-03T07:45:00Z",
    ),
    Proposal(
        id=PROPOSAL_G1_ALLOC_ID,
        groupId=GROUP_1_ID,
        orderId=ORDER_G1_FOOD_ID,
        proposalType="allocation_plan",
        title="Work Split for Mango Pickle & Spice Jars",
        summary="Balanced jar filling, sealing, and weighing across 4 available members.",
        plainExplanation="Leaves 20% capacity buffer per member before the 12 Dec deadline.",
        proposedRatePerUnit="220.00",
        fairWageFloorPerUnit="180.00",
        totalCost="21600.00",
        recommendedPrice="26400.00",
        warnings=[],
        status="approved",
        approvalsCount=4,
        requiredQuorum=3,
        expiresAt="2026-12-06T18:00:00Z",
        createdAt="2026-12-02T09:00:00Z",
        updatedAt="2026-12-02T14:00:00Z",
    ),
    Proposal(
        id=PROPOSAL_G2_ID,
        groupId=GROUP_2_ID,
        orderId=ORDER_G2_FOOD_ID,
        proposalType="pricing_quote",
        title="Group B Quote for Millet Snack Packs",
        summary="60 packs at ₹150.00/pack.",
        plainExplanation="Suggested price ₹9,000.00 for Group B.",
        proposedRatePerUnit="150.00",
        fairWageFloorPerUnit="120.00",
        totalCost="7200.00",
        recommendedPrice="9000.00",
        warnings=[],
        status="pending",
        approvalsCount=1,
        requiredQuorum=2,
        expiresAt=(
            (datetime.now(timezone.utc) + timedelta(days=7))
            .isoformat()
            .replace("+00:00", "Z")
        ),
        createdAt="2026-12-02T10:30:00Z",
        updatedAt="2026-12-02T10:30:00Z",
    ),
]

SEED_PAYOUT_SUMMARIES: dict[str, OrderPayoutSummary] = {
    ORDER_G1_GARMENTS_ID: OrderPayoutSummary(
        orderId=ORDER_G1_GARMENTS_ID,
        groupId=GROUP_1_ID,
        stage=GOLDEN_PAYOUT_CALC.stage.value,  # type: ignore[arg-type]
        qualityPassed=GOLDEN_PAYOUT_CALC.quality_passed,
        buyerPaid=GOLDEN_PAYOUT_CALC.buyer_paid,
        quorumApproved=GOLDEN_PAYOUT_CALC.quorum_approved,
        releaseAllowed=GOLDEN_PAYOUT_CALC.release_allowed,
        totalGrossPayout=GOLDEN_PAYOUT_CALC.total_gross_payout,
        totalDeductions=GOLDEN_PAYOUT_CALC.total_deductions,
        totalNetPayout=GOLDEN_PAYOUT_CALC.total_net_payout,
        totalUnits=GOLDEN_PAYOUT_CALC.total_accepted_units,
        status="pending",
        members=[
            PayoutMemberItem(
                memberId=item.member_id,
                memberName=item.member_name,
                taskName=item.task_name,
                loggedQuantity=item.logged_quantity,
                acceptedQuantity=item.accepted_quantity,
                reworkQuantity=item.rework_quantity,
                rejectedQuantity=item.rejected_quantity,
                unitLabel="sets",
                pieceRate=item.piece_rate,
                grossAmount=item.gross_piece_earnings,
                bonus=item.bonus,
                deductions=item.deductions,
                netAmount=item.net_payout,
                stage=item.stage.value,  # type: ignore[arg-type]
                status="pending",
                explanationText=(
                    f"Completed {item.accepted_quantity} accepted sets at ₹{item.piece_rate} "
                    f"per set for ₹{item.net_payout}."
                ),
                explanationFacts=dict(item.explanation_facts),
            )
            for item in GOLDEN_PAYOUT_CALC.items
        ],
    )
}

SEED_AGENT_EVENTS: list[AgentEvent] = [
    AgentEvent(
        id="50000000-0000-4000-8000-000000000501",
        groupId=GROUP_1_ID,
        orderId=ORDER_G1_GARMENTS_ID,
        agentName="Pricing Helper",
        eventType="costing_completed",
        message=(
            f"Golden cost estimate computed: total cost ₹{GOLDEN_COST_ESTIMATE.total_cost}, "
            f"suggested price ₹{GOLDEN_COST_ESTIMATE.recommended_price}."
        ),
        status="completed",
        requiresApproval=False,
        timestamp="2026-12-01T09:05:00Z",
        metadata={
            "total_cost": GOLDEN_COST_ESTIMATE.total_cost,
            "recommended_price": GOLDEN_COST_ESTIMATE.recommended_price,
            "snapshot_hash": GOLDEN_COST_ESTIMATE.snapshot_hash,
        },
    ),
    AgentEvent(
        id="50000000-0000-4000-8000-000000000502",
        groupId=GROUP_1_ID,
        orderId=ORDER_G1_FOOD_ID,
        agentName="Quality Monitor",
        eventType="quality_rework_flagged",
        message="90 jars passed checks; 6 jars flagged for label rework (8 awaiting inspection).",
        status="waiting_human",
        requiresApproval=True,
        timestamp="2026-12-03T09:15:00Z",
        metadata={"accepted_quantity": 90, "rework_quantity": 6, "pending_inspection": 8},
    ),
    AgentEvent(
        id="50000000-0000-4000-8000-000000000503",
        groupId=GROUP_2_ID,
        orderId=ORDER_G2_FOOD_ID,
        agentName="Pricing Helper",
        eventType="costing_completed",
        message="Computed cost check for Group B Millet Snack Packs.",
        status="completed",
        requiresApproval=False,
        timestamp="2026-12-02T10:15:00Z",
        metadata={},
    ),
]

SEED_MATERIAL_STOCK: list[dict[str, str]] = [
    {
        "id": "mat-seed-201",
        "group_id": GROUP_1_ID,
        "order_id": ORDER_G1_GARMENTS_ID,
        "material_name": "240 GSM Unbleached Organic Cotton Canvas",
        "unit": "meters",
        "purchased_qty": "110.0",
        "consumed_qty": "100.0",
        "unit_cost": "80.00",
        "supplier": "Ichalkaranji Loom Co-op",
        "updated_at": "2026-12-01T15:00:00Z",
    },
    {
        "id": "mat-seed-202",
        "group_id": GROUP_1_ID,
        "order_id": ORDER_G1_GARMENTS_ID,
        "material_name": "3-Ply Cotton Stitching Thread Cones",
        "unit": "cones",
        "purchased_qty": "24.0",
        "consumed_qty": "18.0",
        "unit_cost": "45.00",
        "supplier": "Kala Yarn Depot",
        "updated_at": "2026-12-01T15:10:00Z",
    },
    {
        "id": "mat-seed-101",
        "group_id": GROUP_1_ID,
        "order_id": ORDER_G1_FOOD_ID,
        "material_name": "500g Food-Grade Glass Jars & Lids",
        "unit": "jars",
        "purchased_qty": "130.0",
        "consumed_qty": "118.0",
        "unit_cost": "24.00",
        "supplier": "Pune Pack Traders",
        "updated_at": "2026-12-02T09:00:00Z",
    },
    {
        "id": "mat-seed-102",
        "group_id": GROUP_1_ID,
        "order_id": ORDER_G1_FOOD_ID,
        "material_name": "Cold-Pressed Mustard Oil & Whole Spices",
        "unit": "kg",
        "purchased_qty": "35.0",
        "consumed_qty": "32.0",
        "unit_cost": "220.00",
        "supplier": "Sahyadri Agro Mandi",
        "updated_at": "2026-12-02T09:15:00Z",
    },
    {
        "id": "mat-seed-103",
        "group_id": GROUP_1_ID,
        "order_id": ORDER_G1_FOOD_ID,
        "material_name": "Tamper-Proof Shrink Neck Bands & Batch Stickers",
        "unit": "sets",
        "purchased_qty": "120.0",
        "consumed_qty": "126.0",
        "unit_cost": "4.50",
        "supplier": "Local Print Hub",
        "updated_at": "2026-12-02T09:20:00Z",
    },
    {
        "id": "mat-seed-301",
        "group_id": GROUP_1_ID,
        "order_id": ORDER_G1_CRAFTS_ID,
        "material_name": "Filtered River Terracotta Clay",
        "unit": "kg",
        "purchased_qty": "120.0",
        "consumed_qty": "15.0",
        "unit_cost": "28.00",
        "supplier": "Kumbharwada Co-op",
        "updated_at": "2026-12-02T08:00:00Z",
    },
    {
        "id": "mat-seed-302",
        "group_id": GROUP_1_ID,
        "order_id": ORDER_G1_CRAFTS_ID,
        "material_name": "Natural Mineral Pigment & Paper-Pulp Sleeves",
        "unit": "sets",
        "purchased_qty": "95.0",
        "consumed_qty": "10.0",
        "unit_cost": "32.00",
        "supplier": "Kala Gram Supplies",
        "updated_at": "2026-12-02T08:05:00Z",
    },
]
