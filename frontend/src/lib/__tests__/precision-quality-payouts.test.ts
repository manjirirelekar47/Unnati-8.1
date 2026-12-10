import { beforeEach, describe, expect, it } from "vitest";
import {
  calculateCostEstimate,
  calculateMemberQualityPayoutPaise,
  computeRejectionAllowanceCap,
  GOLDEN_COST_PRESET,
} from "../engines";
import {
  clearAllMockStoreData,
  computeMockOrderPayouts,
  getMockOrderMemberQuality,
  saveMockAllocationPlan,
  saveMockMemberQualityInspection,
  saveMockSimpleCosting,
  stripFinancialsForQualityRole,
  writeMockCreatedOrders,
} from "../mock-store";
import {
  buildQualityMemberReadAloud,
  buildQualityOverallReadAloud,
  QUALITY_MEMBER_UI_COPY,
} from "../quality-inspection";
import { buildPayoutsReadAloudSummary } from "../read-aloud-summaries";
import { localizePayoutExplanation, PAYOUTS_PAGE_COPY } from "../workspace-pages-i18n";

const HAS_DEVANAGARI = /[\u0900-\u097F]/;

describe("Exact Paise Costing, 3-Tier Quality Inspection & Payout Sync", () => {
  beforeEach(() => {
    clearAllMockStoreData();
  });

  it("computes exact costing metrics including pieceRate and materialCostPerUnit", () => {
    const out = calculateCostEstimate(GOLDEN_COST_PRESET);
    expect(out.totalMaterialCost).toBe(8000);
    expect(out.totalLabourCost).toBe(7000);
    expect(out.otherOrderExpenses).toBe(2000);
    expect(out.totalCost).toBe(17000);
    expect(out.pieceRate).toBe(70);
    expect(out.materialCostPerUnit).toBe(80);
    expect(out.markupAmount).toBe(3400);
    expect(out.recommendedPrice).toBe(20400);
    expect(out.expectedProfit).toBe(3400);
  });

  it("computes 3-tier member payout with 5% rejection cap and rework unlock", () => {
    // Assigned 50 -> cap = max(2, floor(2.5)) = 2
    expect(computeRejectionAllowanceCap(50)).toBe(2);
    expect(computeRejectionAllowanceCap(6)).toBe(1);
    expect(computeRejectionAllowanceCap(0)).toBe(0);

    const beforeUnlock = calculateMemberQualityPayoutPaise({
      assignedQty: 50,
      gradeAQty: 42,
      reworkQty: 5,
      rejectedQty: 3,
      pieceRate: 70,
      materialCostPerUnit: 80,
    });
    expect(beforeUnlock.rejectionAllowanceCap).toBe(2);
    expect(beforeUnlock.stipendEligibleRejected).toBe(2);
    expect(beforeUnlock.uncappedExcessRejected).toBe(1);
    expect(beforeUnlock.gradeAPay).toBe(2940);
    expect(beforeUnlock.reworkPayableNow).toBe(0);
    expect(beforeUnlock.reworkHeldPotential).toBe(350);
    expect(beforeUnlock.rejectedStipendPay).toBe(14);
    expect(beforeUnlock.totalPayableNow).toBe(2954);
    expect(beforeUnlock.rejectedMaterialLoss).toBe(240);
    expect(beforeUnlock.totalRejectionImpact).toBe(254);

    // Rework units repaired -> moved into Grade A
    const afterUnlock = calculateMemberQualityPayoutPaise({
      assignedQty: 50,
      gradeAQty: 47,
      reworkQty: 0,
      rejectedQty: 3,
      pieceRate: 70,
      materialCostPerUnit: 80,
    });
    expect(afterUnlock.gradeAPay).toBe(3290);
    expect(afterUnlock.reworkHeldPotential).toBe(0);
    expect(afterUnlock.rejectedStipendPay).toBe(14);
    expect(afterUnlock.totalPayableNow).toBe(3304);
  });

  it("handles non-terminating division and enforces assigned quantity overflow guard", () => {
    const out = calculateMemberQualityPayoutPaise({
      assignedQty: 30,
      gradeAQty: 25,
      reworkQty: 2,
      rejectedQty: 3,
      pieceRate: 66.67,
      materialCostPerUnit: 33.33,
    });
    expect(out.rejectionAllowanceCap).toBe(2);
    expect(out.stipendRatePerUnit).toBe(6.67);
    expect(out.gradeAPay).toBe(1666.75);
    expect(out.reworkHeldPotential).toBe(133.34);
    expect(out.rejectedStipendPay).toBe(13.34);
    expect(out.totalPayableNow).toBe(1680.09);

    expect(() =>
      calculateMemberQualityPayoutPaise({
        assignedQty: 10,
        gradeAQty: 8,
        reworkQty: 2,
        rejectedQty: 1,
        pieceRate: 50,
        materialCostPerUnit: 40,
      })
    ).toThrow();
  });

  it("syncs Costing -> Member Quality -> Payouts dynamically for new orders without hardcoded members", () => {
    const orderId = "ord-fresh-test-99";
    writeMockCreatedOrders([
      {
        id: orderId,
        code: "ORD-TEST-99",
        buyerName: "Fresh Buyer",
        title: "Custom Jute Folders",
        categoryLabel: "Handmade crafts",
        status: "in_progress",
        dueDate: "2026-12-28T12:00:00Z",
        totalAmount: "6600.00",
        buyerPaid: false,
        qualityPassed: false,
        quorumApproved: false,
        createdAt: "2026-12-10T08:00:00Z",
        updatedAt: "2026-12-10T08:00:00Z",
        items: [
          {
            id: "item-fresh-1",
            productCategoryId: "crafts",
            categoryLabel: "Handmade crafts",
            productName: "Custom Jute Folders",
            quantity: 40,
            unit: { id: "pieces", label: "pieces", abbreviation: "pcs" },
            qualityChecklist: [
              { id: "chk-1", label: "Stitching straight", required: true },
            ],
          },
        ],
      },
    ]);

    // Before allocation -> zero linked members
    const emptyMq = getMockOrderMemberQuality(orderId);
    expect(emptyMq.member_inspections).toHaveLength(0);
    expect(emptyMq.overall_summary.total_assigned).toBe(0);

    // Save costing: 40 pcs, mat 2000 (50/pc), labour 3200 (80/pc), overhead 300 -> total 5500, quote 6600, profit 1100
    const costRes = saveMockSimpleCosting({
      order_id: orderId,
      order_quantity: 40,
      material_cost: 2000,
      labour_hours: 40,
      hourly_rate: 80,
      overhead_cost: 300,
      markup_percent: 20,
    });
    expect(costRes.piece_rate).toBe("80.00");
    expect(costRes.material_cost_per_unit).toBe("50.00");
    expect(costRes.projected_group_profit).toBe("1100.00");

    // Allocate to Kavita (25) and Sunita (15)
    saveMockAllocationPlan({
      id: "alloc-fresh-1",
      orderId,
      requiredSkill: "Jute stitching",
      quantityRequired: 40,
      dueDate: "2026-12-28",
      allocatedTotal: 40,
      shortfallQuantity: 0,
      assignments: [
        { memberId: "mem-kavita", memberName: "Kavita", assignedQuantity: 25, dueDate: "2026-12-28", status: "assigned" },
        { memberId: "mem-sunita", memberName: "Sunita", assignedQuantity: 15, dueDate: "2026-12-28", status: "assigned" },
      ],
      approvedAt: "2026-12-10T09:00:00Z",
    });

    // Save member quality for Kavita: 20 Grade A, 3 Rework, 2 Rejected (cap for 25 = 2 -> stipend = 2 * 8 = 16, gradeA = 20 * 80 = 1600 -> 1616)
    const mqUpdated = saveMockMemberQualityInspection(orderId, "mem-kavita", {
      stage: "Final Quality Check",
      grade_a_qty: 20,
      rework_qty: 3,
      rejected_qty: 2,
      checklist_results: [{ id: "chk-1", label: "Stitching straight", required: true, passed: true }],
      defect_tags: [],
      severity: "minor",
      notes: "Rework 3 seams",
    });

    expect(mqUpdated.member_inspections.map((m) => m.member_name)).toEqual(["Kavita", "Sunita"]);
    expect(mqUpdated.overall_summary.total_grade_a).toBe(20);
    expect(mqUpdated.overall_summary.total_rework).toBe(3);
    expect(mqUpdated.overall_summary.total_rejected).toBe(2);
    expect(mqUpdated.overall_summary.total_member_payout_now).toBe("1616.00");
    expect(mqUpdated.overall_summary.total_rejected_material_loss).toBe("100.00");
    expect(mqUpdated.overall_summary.revised_group_profit).toBe("984.00");

    const payouts = computeMockOrderPayouts(orderId);
    expect(payouts.total_net_payout).toBe("1616.00");
    const kavitaPayout = payouts.items.find((i) => i.member_id === "mem-kavita");
    expect(kavitaPayout?.grade_a_pay).toBe("1600.00");
    expect(kavitaPayout?.rework_held_potential).toBe("240.00");
    expect(kavitaPayout?.rejected_stipend_pay).toBe("16.00");
    expect(kavitaPayout?.total_payable_now).toBe("1616.00");
  });

  it("provides full EN/MR/HI copy, dynamic Read Aloud, and 3-tier payout explanations", () => {
    expect(QUALITY_MEMBER_UI_COPY.en.overallSummaryTab).toBe("Overall Summary");
    expect(HAS_DEVANAGARI.test(QUALITY_MEMBER_UI_COPY.mr.overallSummaryTab)).toBe(true);
    expect(HAS_DEVANAGARI.test(QUALITY_MEMBER_UI_COPY.hi.overallSummaryTab)).toBe(true);
    expect(HAS_DEVANAGARI.test(PAYOUTS_PAGE_COPY.mr.tierBreakdown.rejectedStipendLabel)).toBe(true);
    expect(HAS_DEVANAGARI.test(PAYOUTS_PAGE_COPY.hi.tierBreakdown.rejectedStipendLabel)).toBe(true);

    const mq = getMockOrderMemberQuality("10000000-0000-4000-8000-000000000102");
    for (const loc of ["en", "mr", "hi"] as const) {
      const overallText = buildQualityOverallReadAloud(mq, loc);
      const memberText = buildQualityMemberReadAloud(mq.member_inspections[0], "jars", loc);
      expect(overallText.length).toBeGreaterThan(20);
      expect(memberText.length).toBeGreaterThan(20);
      if (loc !== "en") {
        expect(HAS_DEVANAGARI.test(overallText)).toBe(true);
        expect(HAS_DEVANAGARI.test(memberText)).toBe(true);
      }
    }

    const payout = computeMockOrderPayouts("10000000-0000-4000-8000-000000000101");
    const mrExpl = localizePayoutExplanation(payout.items[0], "सेट", "mr");
    expect(HAS_DEVANAGARI.test(mrExpl)).toBe(true);
    expect(mrExpl).toContain("₹2,450.00");
  });

  it("enforces role-based financial privacy across quality, payouts, and Read Aloud", () => {
    const orderId = "10000000-0000-4000-8000-000000000101";

    // 1. Quality Checker strips all financial fields while preserving unit metrics & task names
    const leaderQuality = getMockOrderMemberQuality(orderId);
    expect(leaderQuality.overall_summary.revised_group_profit).toBe("3400.00");
    expect(leaderQuality.overall_summary.rejection_rate_percent).toBe("0.0");
    expect(leaderQuality.overall_summary.member_rows[0].task_name.length).toBeGreaterThan(0);

    const qcQuality = stripFinancialsForQualityRole(leaderQuality, "quality_checker");
    expect(qcQuality.overall_summary.projected_group_profit).toBeNull();
    expect(qcQuality.overall_summary.adjusted_group_profit).toBeNull();
    expect(qcQuality.overall_summary.revised_group_profit).toBeNull();
    expect(qcQuality.overall_summary.total_rejected_material_loss).toBeNull();
    expect(qcQuality.overall_summary.total_rejected_stipend).toBeNull();
    expect(qcQuality.overall_summary.total_member_payout_now).toBeNull();
    expect(qcQuality.overall_summary.rejection_rate_percent).toBe("0.0");
    expect(qcQuality.overall_summary.member_rows[0].total_payable_now).toBeNull();
    expect(qcQuality.overall_summary.member_rows[0].task_name.length).toBeGreaterThan(0);
    expect(qcQuality.member_inspections[0].payout.grade_a_pay).toBeNull();
    expect(qcQuality.member_inspections[0].payout.total_payable_now).toBeNull();
    expect(qcQuality.member_inspections[0].payout.rejection_allowance_cap).toBeGreaterThan(0);

    // 2. Quality Read Aloud speaks zero rupees
    for (const loc of ["en", "mr", "hi"] as const) {
      const overallSpeech = buildQualityOverallReadAloud(qcQuality, loc);
      const memberSpeech = buildQualityMemberReadAloud(
        qcQuality.member_inspections[0],
        "sets",
        loc
      );
      for (const speech of [overallSpeech, memberSpeech]) {
        expect(speech).not.toMatch(/₹|rupee|रुपये|रुपए/i);
      }
    }

    // 3. Payouts API privacy: Leader gets full rollup + Profit Protection, Member gets self only, QC gets empty
    const leaderPayout = computeMockOrderPayouts(orderId, "leader");
    expect(leaderPayout.items.length).toBe(3);
    expect(leaderPayout.profit_protection?.revised_group_profit).toBe("3400.00");
    expect(leaderPayout.profit_protection?.rejection_rate_percent).toBe("0.0");

    const selfMemberId = leaderPayout.items[0].member_id;
    const memberPayout = computeMockOrderPayouts(orderId, "member", selfMemberId);
    expect(memberPayout.items).toHaveLength(1);
    expect(memberPayout.items[0].member_id).toBe(selfMemberId);
    expect(memberPayout.profit_protection).toBeNull();

    const checkerPayout = computeMockOrderPayouts(orderId, "quality_checker");
    expect(checkerPayout.items).toHaveLength(0);
    expect(checkerPayout.profit_protection).toBeNull();
    expect(checkerPayout.leaderFeeItem).toBeNull();
    expect(checkerPayout.totalOrderPayout).toBeNull();
    expect(checkerPayout.qcFeeItem?.amount).toBe("200.00");

    const qcPayoutSpeech = buildPayoutsReadAloudSummary({
      locale: "en",
      orderTitle: "Handloom Cotton Tote Sets",
      summary: checkerPayout,
      isMemberRole: false,
      isCheckerRole: true,
    });
    expect(qcPayoutSpeech).toContain("₹200.00");
    expect(qcPayoutSpeech).not.toMatch(/Member A|Group Profit|7,000|3,400/i);
  });

  it("handles Leader/QC fees in costing, lists role-scoped payouts, and settles UPI UTR & 2-step Cash cleanly", async () => {
    const {
      listMockRolePayouts,
      settleMockOrderPayout,
      confirmMockOrderCashReceipt,
    } = await import("../mock-store");
    const { calculateCostEstimate, GOLDEN_COST_PRESET } = await import("../engines");

    const golden = calculateCostEstimate(GOLDEN_COST_PRESET);
    expect(golden.totalCost).toBe(17000);
    expect(golden.leaderCoordinationFee).toBe(300);
    expect(golden.qcInspectionFee).toBe(200);
    expect(golden.recommendedPrice).toBe(20400);

    const orderId = "10000000-0000-4000-8000-000000000101";
    const leaderOv = listMockRolePayouts("leader");
    expect(leaderOv.orders.length).toBeGreaterThanOrEqual(3);
    const ord101 = leaderOv.orders.find((o) => o.order_id === orderId)!;
    expect(ord101.totalOrderPayout).toBe("7500.00");
    expect(ord101.qcFeeItem?.amount).toBe("200.00");
    expect(ord101.leaderFeeItem?.amount).toBe("300.00");

    const qcOv = listMockRolePayouts("quality_checker");
    // ORD-2026-103 has 0 inspected units and is omitted from Q.C. payouts
    expect(qcOv.orders.some((o) => o.order_id === orderId)).toBe(true);
    expect(
      qcOv.orders.some((o) => o.order_id === "10000000-0000-4000-8000-000000000103")
    ).toBe(false);

    // UPI UTR settlement
    const memId = "22222222-2222-4222-8222-000000000002";
    const upiRes = settleMockOrderPayout(orderId, {
      recipientId: memId,
      recipientRole: "member",
      paymentMode: "upi",
      utrReference: "429811023456",
    });
    expect(upiRes.settlementStatus).toBe("verified_paid");

    // 2-step Cash settlement for Quality Checker
    const qcId = "22222222-2222-4222-8222-000000000003";
    const cashStep1 = settleMockOrderPayout(orderId, {
      recipientId: qcId,
      recipientRole: "quality_checker",
      paymentMode: "cash",
    });
    expect(cashStep1.settlementStatus).toBe("awaiting_cash_confirm");

    const cashStep2 = confirmMockOrderCashReceipt(
      orderId,
      { recipientId: qcId, recipientRole: "quality_checker" },
      "quality_checker",
      qcId
    );
    expect(cashStep2.settlementStatus).toBe("verified_paid");

    const leaderAfter = listMockRolePayouts("leader");
    expect(leaderAfter.upiPaidTotal).toBe("2450.00");
    expect(leaderAfter.cashPaidTotal).toBe("200.00");
  });

  it("executes full golden-path accuracy chain: Costing -> Allocation -> Work Log cap -> Quality -> Rework Resolve -> Payouts & UPI URI", async () => {
    const {
      appendMockWorkLog,
      computeMockOrderPayouts,
      getMockOrderMemberQuality,
      resolveMockRework,
      saveMockAllocationPlan,
      saveMockMemberQualityInspection,
      saveMockSimpleCosting,
      writeMockCreatedOrders,
    } = await import("../mock-store");
    const { calculateCostEstimate } = await import("../engines");
    const { buildUpiPaymentUri } = await import("../upi");
    const { COSTING_EXTRA_COPY } = await import("../costing-allocation-i18n");

    const orderId = "golden-audit-order-50";
    const memberId = "22222222-2222-4222-8222-000000000002";
    writeMockCreatedOrders([
      {
        id: orderId,
        code: "ORD-AUDIT-50",
        buyerName: "Audit Buyer",
        title: "Golden Audit Shawls",
        categoryLabel: "Garments",
        status: "in_progress",
        dueDate: "2026-12-28T12:00:00Z",
        totalAmount: "10200.00",
        buyerPaid: true,
        qualityPassed: false,
        quorumApproved: true,
        createdAt: "2026-12-10T08:00:00Z",
        updatedAt: "2026-12-10T08:00:00Z",
        items: [
          {
            id: "item-audit-1",
            productCategoryId: "garments",
            categoryLabel: "Garments",
            productName: "Golden Audit Shawls",
            quantity: 50,
            unit: { id: "pieces", label: "pieces", abbreviation: "pcs" },
            qualityChecklist: [
              { id: "chk-1", label: "Hem straight", required: true },
            ],
          },
        ],
      },
    ]);

    // 1. Frontend Calculator vs Mock Backend Costing parity (including Leader & QC fees)
    const calcOut = calculateCostEstimate({
      orderName: "Golden Audit Shawls",
      orderQuantity: 50,
      materials: [{ id: "m1", name: "Wool Yarn", quantity: 50, unit: "pcs", rate: 80 }],
      labourMode: "hourly",
      labourTotal: 3500,
      pieceRate: 70,
      labourHours: 56,
      hourlyRate: 62.5,
      packagingCost: 200,
      transportCost: 100,
      utilitiesCost: 0,
      sharedOverheadCost: 200,
      leaderCoordinationFee: 300,
      qcInspectionFee: 200,
      expectedWastagePct: 0,
      pricingMode: "markup",
      targetPct: 20,
      buyerOffer: null,
      estimatedPersonDays: 7,
      skillLevel: "semi_skilled",
    });
    expect(calcOut.totalCost).toBe(8500);
    expect(calcOut.pieceRate).toBe(70); // Operational fees kept separate from worker piece rate!
    expect(calcOut.recommendedPrice).toBe(10200);
    expect(calcOut.expectedProfit).toBe(1700);

    const savedCost = saveMockSimpleCosting({
      order_id: orderId,
      order_quantity: 50,
      material_cost: 4000,
      labour_hours: 56,
      hourly_rate: 62.5,
      overhead_cost: 500,
      leader_coordination_fee: 300,
      qc_inspection_fee: 200,
      markup_percent: 20,
    });
    expect(savedCost.total_cost).toBe("8500.00");
    expect(savedCost.piece_rate).toBe("70.00");
    expect(savedCost.projected_group_profit).toBe("1700.00");

    // Verify Formula Card EN/MR/HI copy renders exact piece-rate division
    expect(
      COSTING_EXTRA_COPY.en.formulaCard.step3Line({
        labour: "3,500.00",
        qty: 50,
        pieceRate: "70.00",
      })
    ).toContain("₹70.00/unit");

    // 2. Allocate 50 units + log 50 units (no double-counting assignedQty=100, and block 51!)
    saveMockAllocationPlan({
      id: "alloc-audit-1",
      orderId,
      requiredSkill: "stitching",
      quantityRequired: 50,
      dueDate: "2026-12-28",
      allocatedTotal: 50,
      shortfallQuantity: 0,
      assignments: [
        {
          memberId,
          memberName: "Member A (Demo)",
          assignedQuantity: 50,
          dueDate: "2026-12-28",
          status: "assigned",
        },
      ],
      approvedAt: "2026-12-10T09:00:00Z",
    });

    appendMockWorkLog(
      {
        orderId,
        memberId,
        taskName: "Shawl stitching",
        quantity: 50,
        unitLabel: "pieces",
      },
      "wl-audit-50"
    );
    expect(() =>
      appendMockWorkLog(
        {
          orderId,
          memberId,
          taskName: "Extra",
          quantity: 1,
          unitLabel: "pieces",
        },
        "wl-audit-over"
      )
    ).toThrow(/exceed order quantity/);

    // 3. Quality Check under "before_dispatch" (matches /quality page!)
    const mq1 = saveMockMemberQualityInspection(orderId, memberId, {
      stage: "before_dispatch",
      grade_a_qty: 42,
      rework_qty: 5,
      rejected_qty: 3,
      checklist_results: [{ id: "chk-1", label: "Hem straight", required: true, passed: true }],
      defect_tags: [],
      severity: "minor",
      notes: "5 shawls need edge finish",
    });
    expect(mq1.member_inspections[0].assigned_qty).toBe(50); // NOT 100!
    expect(mq1.overall_summary.total_member_payout_now).toBe("2954.00");
    expect(mq1.overall_summary.revised_group_profit).toBe("1446.00");

    const p1 = computeMockOrderPayouts(orderId, "leader");
    expect(p1.total_net_payout).toBe("2954.00");
    expect(p1.totalOrderPayout).toBe("3454.00"); // 2954 + 200 QC + 300 Leader

    // 4. Resolve all 5 rework -> Grade A (47 / 0 / 3) => immediately unlocks +₹350.00 on /payouts!
    resolveMockRework(orderId, { acceptedQuantity: 5, rejectedQuantity: 0, notes: "Passed" });
    const mq2 = getMockOrderMemberQuality(orderId, "before_dispatch");
    expect(mq2.member_inspections[0].grade_a_qty).toBe(47);
    expect(mq2.member_inspections[0].rework_qty).toBe(0);
    expect(mq2.overall_summary.total_member_payout_now).toBe("3304.00");

    const p2 = computeMockOrderPayouts(orderId, "leader");
    expect(p2.total_net_payout).toBe("3304.00");
    expect(p2.totalOrderPayout).toBe("3804.00");
    expect(p2.profit_protection?.revised_group_profit).toBe("1446.00");

    // 5. UPI QR URI matches exact total_payable_now ("3304.00")
    const memberRow = p2.items.find((m) => m.member_id === memberId)!;
    const uri = buildUpiPaymentUri({
      upiId: memberRow.upiId || "member.a@upi",
      payeeName: memberRow.member_name,
      amount: memberRow.total_payable_now ?? memberRow.net_payout,
      orderId: p2.order_code || orderId,
    });
    expect(uri).toContain("am=3304.00");
    expect(uri).toContain("cu=INR");
  });
});
