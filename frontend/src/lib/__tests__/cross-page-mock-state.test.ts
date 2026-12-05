import { afterEach, describe, expect, it, vi } from "vitest";
import { apiClient, setAuthToken } from "../api";
import { MOCK_ORDERS } from "../mock-data";

describe("Cross-page persistent mock state & SSE auth", () => {
  afterEach(async () => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    setAuthToken(null);
    await apiClient.resetDemoData();
  });

  it("persists created orders, work logs, quality checks, and recomputes payouts across calls", async () => {
    const orderId = MOCK_ORDERS[1].id; // 10000000-...102 (120 jars, 104 logged, 90 accepted, 6 rework)

    // 1. Submit work log -> updates readiness & payout logged units
    await apiClient.submitWorkLog({
      orderId,
      memberId: "22222222-2222-4222-8222-000000000002",
      taskName: "Jar sealing",
      quantity: 16,
      unitLabel: "jars",
    });

    const readinessAfterWork = await apiClient.getOrderReadiness(orderId);
    expect(readinessAfterWork.logged_quantity).toBe(120);
    expect(readinessAfterWork.pending_production_quantity).toBe(0);

    const payoutsAfterWork = await apiClient.getOrderPayouts(orderId);
    expect(payoutsAfterWork.total_logged_units).toBe(120);

    // 2. Pass quality inspection -> updates order qualityPassed, readiness, and payouts
    const qcRes = await apiClient.submitQualityCheck(orderId, {
      checkpointStage: "before_dispatch",
      label: "All 120 jars passed",
      acceptedQuantity: 120,
      reworkQuantity: 0,
      rejectedQuantity: 0,
      gatePassed: true,
    });
    expect(qcRes.readiness?.dispatch_ready).toBe(true);

    const orders = await apiClient.listOrders();
    const updatedOrder = orders.find((o) => o.id === orderId);
    expect(updatedOrder?.qualityPassed).toBe(true);
    expect(updatedOrder?.status).toBe("quality_review");

    // 3. Buyer payment + quorum approval -> persists quorum_approved & sets release_allowed=true
    await apiClient.confirmBuyerPayment(orderId, {
      paymentRef: "UTR-CROSS-102",
      paidAmount: "26400.00",
    });
    await apiClient.approvePayoutRelease(orderId);

    const finalPayouts = await apiClient.getOrderPayouts(orderId);
    expect(finalPayouts.quality_passed).toBe(true);
    expect(finalPayouts.buyer_paid).toBe(true);
    expect(finalPayouts.quorum_approved).toBe(true);
    expect(finalPayouts.release_allowed).toBe(true);
    expect(finalPayouts.stage).toBe("payout_approved");
  });

  it("persists costing snapshots, newly created proposals, and SMS/app approvals across pages", async () => {
    const orderId = MOCK_ORDERS[0].id;
    await apiClient.saveCostingSnapshot({
      version: 2,
      createdAt: "10:15 AM",
      orderId,
      orderName: "Handloom Cotton Tote Sets",
      orderQuantity: 100,
      totalCost: 17500,
      recommendedPrice: 21000,
      buyerOffer: 19500,
      status: "below_target",
    });

    const snapshots = await apiClient.listCostingSnapshots(orderId);
    expect(snapshots).toHaveLength(1);
    expect(snapshots[0].version).toBe(2);

    const createdProposal = await apiClient.createProposal({
      orderId,
      orderName: "Handloom Cotton Tote Sets",
      orderQuantity: 100,
      totalCost: "17500.00",
      recommendedPrice: "21000.00",
      buyerOffer: "19500.00",
    });

    const listed = await apiClient.listProposals();
    expect(listed.some((p) => p.id === createdProposal.id)).toBe(true);

    await apiClient.submitSmsApproval({
      proposalId: createdProposal.id,
      memberId: "22222222-2222-4222-8222-000000000001",
      smsText: "YES 1",
    });
    await apiClient.submitSmsApproval({
      proposalId: createdProposal.id,
      memberId: "22222222-2222-4222-8222-000000000002",
      smsText: "YES",
    });
    await apiClient.submitSmsApproval({
      proposalId: createdProposal.id,
      memberId: "22222222-2222-4222-8222-000000000003",
      smsText: "1",
    });
    const fourth = await apiClient.submitSmsApproval({
      proposalId: createdProposal.id,
      memberId: "22222222-2222-4222-8222-000000000004",
      smsText: "YES 1",
    });
    expect(fourth.quorumReached).toBe(true);

    const afterVotes = await apiClient.listProposals();
    const matched = afterVotes.find((p) => p.id === createdProposal.id);
    expect(matched?.status).toBe("approved");
  });

  it("persists quorum_approved even before buyer payment and recomputes release_allowed dynamically", async () => {
    const orderId = MOCK_ORDERS[1].id;
    const before = await apiClient.approvePayoutRelease(orderId);
    expect(before.quorum_approved).toBe(true);
    expect(before.release_allowed).toBe(false);

    // Re-read without calling approve again: quorum_approved must remain true
    const reloaded = await apiClient.getOrderPayouts(orderId);
    expect(reloaded.quorum_approved).toBe(true);
    expect(reloaded.release_allowed).toBe(false);
  });

  it("sends Authorization Bearer header via fetch when subscribing to live SSE stream", async () => {
    const store = new Map<string, string>();
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => store.set(k, v),
        removeItem: (k: string) => store.delete(k),
      },
    });
    vi.stubEnv("NEXT_PUBLIC_MOCK_MODE", "false");
    setAuthToken("header.payload.sig");

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      body: new ReadableStream({
        start(controller) {
          controller.enqueue(
            new TextEncoder().encode(
              'data: {"id":"evt-1","agentName":"Monitor","stepTitle":"OK","plainExplanation":"Done","status":"completed","timestamp":"2026-12-05T10:00:00Z"}\n\n'
            )
          );
          controller.close();
        },
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const received: string[] = [];
    const unsubscribe = apiClient.subscribeAgentEvents(
      (evt) => received.push(evt.id),
      undefined,
      undefined,
      { role: "leader", locale: "en" }
    );

    await new Promise((r) => setTimeout(r, 20));
    unsubscribe();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain("/api/agents/stream");
    expect(url).not.toContain("token=");
    const headers = new Headers(init.headers);
    expect(headers.get("Authorization")).toBe("Bearer header.payload.sig");
    expect(received).toEqual(["evt-1"]);
  });
});
