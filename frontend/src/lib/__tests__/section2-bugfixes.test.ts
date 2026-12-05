import { describe, expect, it } from "vitest";
import { ApiError, apiClient } from "../api";
import { evaluateQuorumLocally } from "../approvals-quorum";
import { COSTING_ALLOCATION_COPY } from "../costing-allocation-i18n";
import { SEEDED_SHG_MEMBERS } from "../engines";
import { analyzeMultiOrderCapacity } from "../material-capacity";
import { MOCK_PAYOUTS, MOCK_PROPOSALS } from "../mock-data";

describe("Section 2 logic & consistency bugfixes", () => {
  it("preserves already-approved proposals instead of marking them expired in approvals quorum", () => {
    const approvedProp = MOCK_PROPOSALS[2];
    const evalApproved = evaluateQuorumLocally({
      totalEligibleMembers: 12,
      yesCount: approvedProp.approvalsReceived,
      noCount: 0,
      expiresAt: "2020-01-01T00:00:00Z",
      initialStatus: approvedProp.status,
      now: new Date("2026-12-05T12:00:00Z"),
    });
    expect(evalApproved.status).toBe("approved");
    expect(evalApproved.isApproved).toBe(true);
    expect(evalApproved.isExpired).toBe(false);
  });

  it("matches contributor count on Handloom Cotton Tote Sets payout ledger", () => {
    const ledger = MOCK_PAYOUTS["10000000-0000-4000-8000-000000000101"];
    expect(ledger.items).toHaveLength(3);
  });

  it("filters multi-order conflict rescue suggestions by requiredSkill", () => {
    const summary = analyzeMultiOrderCapacity({
      members: SEEDED_SHG_MEMBERS,
      draftAssignments: [{ memberId: "m-01", assignedQty: 20 }],
      targetDueDate: "2026-12-10",
      requiredSkill: "stitching",
    });

    const overloadedRow = summary.memberRows.find((r) => r.memberId === "m-01");
    expect(overloadedRow?.status).toBe("conflict");
    expect(overloadedRow?.suggestion).toBeDefined();
    expect(overloadedRow?.suggestion).not.toContain("Nirmala Kale");
  });

  it("throws 404 instead of falling back to MOCK_ORDERS[0] on unknown buyer orderId", async () => {
    await expect(
      apiClient.getBuyerOrderMilestone("nonexistent-order-id")
    ).rejects.toBeInstanceOf(ApiError);

    await expect(
      apiClient.confirmBuyerPayment("nonexistent-order-id", {
        paymentRef: "UTR-TEST",
      })
    ).rejects.toThrow(/Order not found/i);
  });

  it("provides Go Online labels for offline toggle across all locales", () => {
    for (const locale of ["en", "mr", "hi"] as const) {
      expect(COSTING_ALLOCATION_COPY[locale].offline.goOnline.length).toBeGreaterThan(0);
    }
  });
});
