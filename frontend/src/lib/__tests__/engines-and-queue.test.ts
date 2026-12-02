import { beforeEach, describe, expect, it } from "vitest";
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
