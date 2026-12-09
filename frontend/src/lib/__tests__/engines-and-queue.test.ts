import { beforeEach, describe, expect, it } from "vitest";
import {
  buildUpiUri,
  buildWhatsAppSummaryText,
  getWhatsAppShareUrl,
} from "../share-slip";
import {
  addLocalMaterialLot,
  analyzeMultiOrderCapacity,
  resolveSkillForOrder,
  updateLocalMaterialLot,
} from "../material-capacity";
import { queryMockRag } from "../rag-mock";
import { canRoleAccessPath } from "../role-access";
import {
  calculateCostEstimate,
  computeAllocationRecommendation,
  GOLDEN_COST_PRESET,
  SEEDED_SHG_MEMBERS,
} from "../engines";
import {
  buildIdempotencyKey,
  clearOfflineQueue,
  enqueueOfflineItem,
  flushOfflineQueue,
  listPendingOfflineItems,
  listQueuedItems,
} from "../offline-queue";

describe("UNNATI Frontend Cost & Allocation Engines", () => {
  it("matches the golden costing example exactly", () => {
    const out = calculateCostEstimate(GOLDEN_COST_PRESET);
    expect(out.totalMaterialCost).toBe(8000);
    expect(out.totalLabourCost).toBe(7000);
    expect(out.otherOrderExpenses).toBe(2000);
    expect(out.totalCost).toBe(17000);
    expect(out.costPerUnit).toBe(170);
    expect(out.recommendedPrice).toBe(20400);
    expect(out.pricePerUnit).toBe(204);
    expect(out.expectedProfit).toBe(3400);
    expect(out.buyerOfferAnalysis?.status).toBe("below_target");
    expect(out.wageFloorCheck?.isBelowFloor).toBe(false);
  });

  it("allocates strictly to skilled, available members within capacity", () => {
    const plan = computeAllocationRecommendation("stitching", 100, SEEDED_SHG_MEMBERS, 0.5);
    expect(plan.isFeasible).toBe(true);
    expect(plan.allocatedQuantity).toBe(100);
    expect(plan.shortfallQuantity).toBe(0);

    const assignedIds = new Set(plan.assignments.map((a) => a.memberId));
    expect(assignedIds.has("m-09")).toBe(false); // cutting/packaging only
    expect(assignedIds.has("m-11")).toBe(false); // unavailable
  });
});

describe("Offline Work-Log & Proposal Queue", () => {
  beforeEach(async () => {
    await clearOfflineQueue();
  });

  it("deduplicates by idempotency key and syncs pending items once", async () => {
    const key = buildIdempotencyKey("work_log", "m-01", { qty: 15, task: "cotton_bag_stitching" });
    const first = await enqueueOfflineItem({
      actionType: "work_log",
      endpoint: "/api/work-logs",
      payload: { qty: 15, task: "cotton_bag_stitching" },
      idempotencyKey: key,
    });
    const second = await enqueueOfflineItem({
      actionType: "work_log",
      endpoint: "/api/work-logs",
      payload: { qty: 15, task: "cotton_bag_stitching" },
      idempotencyKey: key,
    });

    expect(first.deduplicated).toBe(false);
    expect(second.deduplicated).toBe(true);
    expect((await listPendingOfflineItems()).length).toBe(1);

    const deliveredKeys: string[] = [];
    const flushRes = await flushOfflineQueue(async (item) => {
      deliveredKeys.push(item.idempotencyKey);
    });

    expect(flushRes.syncedCount).toBe(1);
    expect(flushRes.remainingPending).toBe(0);
    expect(deliveredKeys).toEqual([key]);

    // Flushing again does not re-send synced entries.
    const secondFlush = await flushOfflineQueue(async (item) => {
      deliveredKeys.push(item.idempotencyKey);
    });
    expect(secondFlush.syncedCount).toBe(0);
    expect(deliveredKeys).toEqual([key]);
    expect((await listQueuedItems())[0].status).toBe("synced");
  });
});

describe("WhatsApp & UPI Quote / Payout Slip Builders", () => {
  it("formats buyer quotes and payout slips with optional UPI deep links", () => {
    const upi = buildUpiUri({
      upiId: "unnati.shg@upi",
      payeeName: "UNNATI SHG",
      amount: "20,400.00",
      note: "Order ORD-2026-042",
    });
    expect(upi).toContain("upi://pay?");
    expect(upi).toContain("pa=unnati.shg%40upi");
    expect(upi).toContain("am=20400.00");
    expect(upi).toContain("cu=INR");

    const quoteMsg = buildWhatsAppSummaryText(
      {
        kind: "quote",
        orderCode: "ORD-2026-042",
        title: "Hand-Printed Cotton Tote Sets",
        buyerName: "Vidya Kendra Book Fair",
        quantitySummary: "100 sets",
        totalAmountInr: "₹20,400.00",
        perUnitInr: "₹204.00",
        lines: [{ label: "Total Cost", value: "₹17,000.00" }],
      },
      { upiId: "unnati.shg@upi", paymentRef: "REF-101" }
    );
    expect(quoteMsg).toContain("ORD-2026-042");
    expect(quoteMsg).toContain("₹20,400.00");
    expect(quoteMsg).toContain("UPI ID: unnati.shg@upi");
    expect(quoteMsg).toContain("Payment Ref: REF-101");

    const waUrl = getWhatsAppShareUrl(quoteMsg);
    expect(waUrl.startsWith("https://wa.me/?text=")).toBe(true);

    const payoutMsg = buildWhatsAppSummaryText(
      {
        kind: "payout",
        orderTitle: "Hand-Printed Cotton Tote Sets",
        memberName: "Member A",
        taskName: "Block printing",
        acceptedUnits: 30,
        reworkUnits: 0,
        unitLabel: "sets",
        pieceRateInr: "₹140.00",
        grossAmountInr: "₹4,200.00",
        bonusInr: "₹200.00",
        deductionsInr: "₹0.00",
        netPayoutInr: "₹4,400.00",
        stageLabel: "3. Buyer Paid",
        explanation: "30 sets at ₹140 plus ₹200 bonus.",
        qualityPassed: true,
        buyerPaid: true,
        quorumApproved: false,
      },
      { upiId: "membera@upi", paymentRef: "UTR-9988" }
    );
    expect(payoutMsg).toContain("Net Payout: ₹4,400.00");
    expect(payoutMsg).toContain("UTR / Payment Ref: UTR-9988");
  });
});

describe("RAG Assistant, Buyer Route Access, Material Stock & Capacity Conflicts", () => {
  it("answers wage floor and Marathi policy queries with citations and refuses unrelated queries", () => {
    const wageRes = queryMockRag({
      query: "What is the minimum wage floor?",
      language: "en",
    });
    expect(wageRes.found).toBe(true);
    expect(wageRes.answer).toContain("480");
    expect(wageRes.citations.length).toBeGreaterThan(0);

    const mrRes = queryMockRag({
      query: "किमान वेतन दर काय आहे?",
      language: "mr",
    });
    expect(mrRes.found).toBe(true);
    expect(mrRes.citations[0].doc_id).toBe("doc_wage_notification");

    const unknownRes = queryMockRag({
      query: "quantum physics rocket fuel",
      language: "en",
    });
    expect(unknownRes.found).toBe(false);
    expect(unknownRes.citations).toEqual([]);
  });

  it("allows buyer milestone links for all roles", () => {
    expect(canRoleAccessPath("leader", "/buyer/123")).toBe(true);
    expect(canRoleAccessPath("member", "/buyer/123")).toBe(true);
    expect(canRoleAccessPath("checker", "/buyer/123")).toBe(true);
  });

  it("detects multi-order capacity conflicts and tracks material stock remaining", () => {
    const summary = analyzeMultiOrderCapacity({
      members: SEEDED_SHG_MEMBERS,
      draftAssignments: [{ memberId: "m-01", assignedQty: 20 }],
      targetDueDate: "2026-12-12",
    });
    const m01 = summary.memberRows.find((r) => r.memberId === "m-01");
    expect(m01).toBeDefined();
    // m-01 has 10 concurrent + 20 draft = 30 vs 25 availableCapacity -> conflict
    expect(m01?.status).toBe("conflict");
    expect(m01?.suggestion).toContain("Overbooked");

    const createdLot = addLocalMaterialLot("ord-test-mat", {
      materialName: "Organic Cotton Canvas",
      unit: "meters",
      purchasedQty: 100,
      consumedQty: 40,
    });
    expect(createdLot.remainingQty).toBe(60);

    const updatedLot = updateLocalMaterialLot("ord-test-mat", createdLot.id, {
      consumedQty: 110,
    });
    expect(updatedLot?.remainingQty).toBe(-10);
  });

  it("matches default skills by order and keeps allocation prior load aligned with other-order capacity", () => {
    expect(resolveSkillForOrder({ code: "ORD-2026-101", title: "Handloom Cotton Tote Sets", categoryLabel: "Garments" })).toBe("stitching");
    expect(resolveSkillForOrder({ code: "ORD-2026-102", title: "Mango Pickle Jars & Spice Blends", categoryLabel: "Food products" })).toBe("packaging");
    expect(resolveSkillForOrder({ code: "ORD-2026-103", title: "Hand-Painted Terracotta Planters", categoryLabel: "Handmade crafts" })).toBe("finishing");

    const order101Id = "10000000-0000-4000-8000-000000000101";
    const otherSummary = analyzeMultiOrderCapacity({
      members: SEEDED_SHG_MEMBERS,
      draftAssignments: [],
      targetDueDate: "2026-12-16",
      requiredSkill: "stitching",
      excludeOrderId: order101Id,
    });
    const concurrentById = Object.fromEntries(
      otherSummary.memberRows.map((r) => [r.memberId, r.concurrentUnits])
    );
    const syncedMembers = SEEDED_SHG_MEMBERS.map((m) => ({
      ...m,
      currentAssignedLoad: concurrentById[m.memberId] ?? 0,
    }));
    const plan = computeAllocationRecommendation("stitching", 100, syncedMembers, 0.5);
    expect(plan.isFeasible).toBe(true);
    expect(plan.allocatedQuantity).toBe(100);
    for (const card of plan.assignments) {
      expect(card.reason).toContain(`prior load ${concurrentById[card.memberId]} units`);
    }
  });
});
