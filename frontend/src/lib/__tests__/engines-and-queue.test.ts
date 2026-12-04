import { beforeEach, describe, expect, it } from "vitest";
import { apiClient } from "../api";
import { resetMockState } from "../mock-store";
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
