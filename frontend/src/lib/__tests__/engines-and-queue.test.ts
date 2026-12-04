import { beforeEach, describe, expect, it } from "vitest";
import { apiClient } from "../api";
import { resetMockState } from "../mock-store";
import {
  buildUpiUri,
  buildWhatsAppSummaryText,
  getWhatsAppShareUrl,
} from "../share-slip";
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

describe("Mock-mode State Persistence Across Pages", () => {
  beforeEach(() => {
    resetMockState();
  });

  it("persists created orders, proposal decisions, work logs, quality checks, and evidence", async () => {
    const initialOrders = await apiClient.listOrders();
    const created = await apiClient.createOrder({
      buyerName: "Test Buyer",
      title: "50 Cane Baskets",
      categoryLabel: "Handmade crafts",
      dueDate: "2026-12-25T12:00:00Z",
      totalAmount: "9000.00",
      items: [
        {
          productCategoryId: "crafts",
          categoryLabel: "Handmade crafts",
          productName: "Cane Baskets",
          quantity: 50,
          unit: { id: "pieces", label: "pieces", abbreviation: "pcs" },
          qualityChecklist: [{ id: "chk-1", label: "Smooth finish", required: true }],
        },
      ],
    });

    const afterCreate = await apiClient.listOrders();
    expect(afterCreate.length).toBe(initialOrders.length + 1);
    expect(afterCreate[0].id).toBe(created.id);

    await apiClient.submitWorkLog({
      orderId: created.id,
      memberId: "m-01",
      memberName: "Mangalatai Shinde",
      taskName: "Weaving",
      quantity: 20,
      unitLabel: "pieces",
    });
    const readiness = await apiClient.getOrderReadiness(created.id);
    expect(readiness.logged_quantity).toBe(20);
    expect(readiness.pending_production_quantity).toBe(30);

    await apiClient.submitQualityInspection({
      orderId: created.id,
      inspectorName: "Sunita Tai",
      acceptedQuantity: 20,
      reworkQuantity: 0,
      rejectedQuantity: 0,
      checklist: [{ id: "chk-1", label: "Smooth finish", required: true, passed: true }],
      passed: true,
    });
    const afterQc = await apiClient.listQualityInspections(created.id);
    expect(afterQc.length).toBe(1);
    expect(afterQc[0].passed).toBe(true);

    await apiClient.submitEvidence({
      orderId: created.id,
      title: "Basket batch photo",
      category: "packaging",
      capturedBy: "Mangalatai",
    });
    const ev = await apiClient.listEvidence(created.id);
    expect(ev.length).toBe(1);

    const props = await apiClient.listProposals();
    await apiClient.decideProposal(props[0].id, "approved");
    const updatedProps = await apiClient.listProposals();
    expect(updatedProps[0].status).toBe("approved");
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
