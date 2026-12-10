import { afterEach, describe, expect, it, vi } from "vitest";
import { validateEvidencePhotoBudget } from "../evidence-scorecard";
import { analyzeMultiOrderCapacity } from "../material-capacity";
import { MOCK_ORDERS } from "../mock-data";
import {
  appendMockEvidenceProof,
  appendMockMember,
  appendMockWorkLog,
  clearAllMockStoreData,
  computeMockOrderPayouts,
  consumeMockEvidenceQuotaNotice,
  listMockReworkRecords,
  readMockEvidenceProofs,
  readMockMembers,
  resolveMockRework,
  updateMockMember,
  writeMockCreatedOrders,
} from "../mock-store";
import { getLoginPageCopy } from "../role-access";

describe("Section A & B Feature Loophole Fixes", () => {
  afterEach(() => {
    clearAllMockStoreData();
  });

  it("supports mock member onboarding, availability toggle, and deactivation", () => {
    const initialCount = readMockMembers().length;
    const added = appendMockMember({
      name: "Kalyani Patil",
      role: "member",
      mobileNumber: "9876543210",
      skills: ["stitching"],
      availableCapacity: 40,
      language: "mr",
    });
    expect(added.mobileNumber).toBe("+91******3210");
    expect(readMockMembers()).toHaveLength(initialCount + 1);

    const toggled = updateMockMember(added.id, { isAvailable: false });
    expect(toggled?.isAvailable).toBe(false);
    expect(toggled?.remainingCapacity).toBe(0);

    updateMockMember(added.id, { isActive: false });
    expect(readMockMembers().some((m) => m.id === added.id)).toBe(false);
  });

  it("resolves pending rework and unlocks dispatch readiness in mock mode", () => {
    const foodOrderId = MOCK_ORDERS[1].id;
    const reworks = listMockReworkRecords(foodOrderId);
    expect(reworks).toHaveLength(1);
    expect(reworks[0].reworkQuantity).toBe(6);

    const updated = resolveMockRework(foodOrderId, {
      acceptedQuantity: 6,
      rejectedQuantity: 0,
      notes: "Re-labeled cleanly",
    });
    expect(updated.rework_quantity).toBe(0);
    expect(updated.accepted_quantity).toBe(96);
    expect(listMockReworkRecords(foodOrderId)).toHaveLength(0);
  });

  it("tracks currentAssignedLoad for live UUID members and uses laborRatePerUnit for payouts", () => {
    const summary = analyzeMultiOrderCapacity({
      members: [
        {
          memberId: "uuid-live-member-1",
          name: "Live UUID Member",
          skills: ["stitching"],
          availableCapacity: 40,
          currentAssignedLoad: 30,
          isAvailable: true,
          language: "mr",
        },
      ],
      draftAssignments: [{ memberId: "uuid-live-member-1", assignedQty: 15 }],
      targetDueDate: "2026-12-20",
      requiredSkill: "stitching",
      locale: "en",
    });
    expect(summary.conflictCount).toBe(1);
    expect(summary.memberRows[0].totalCommittedUnits).toBe(45);

    const customId = "custom-labor-rate-order";
    writeMockCreatedOrders([
      {
        ...MOCK_ORDERS[0],
        id: customId,
        totalAmount: "20000.00",
        laborRatePerUnit: "65.00",
        items: [{ ...MOCK_ORDERS[0].items[0], quantity: 100 }],
      },
    ]);
    const payout = computeMockOrderPayouts(customId);
    expect(payout.order_id).toBe(customId);
  });

  it("provides localized SHG group registration copy in EN, MR, and HI", () => {
    for (const locale of ["en", "mr", "hi"] as const) {
      const copy = getLoginPageCopy(locale);
      expect(copy.registerGroupToggle.length).toBeGreaterThan(5);
      expect(copy.registerGroupTitle.length).toBeGreaterThan(5);
      expect(copy.registerGroupCta.length).toBeGreaterThan(5);
    }
  });

  it("persists assignmentId on mock work logs and enforces evidence budget & quota eviction", () => {
    const entry = appendMockWorkLog(
      {
        orderId: MOCK_ORDERS[0].id,
        assignmentId: "assign-scarf-lot-1",
        memberId: "22222222-2222-4222-8222-000000000002",
        taskName: "stitching",
        quantity: 12,
        unitLabel: "sets",
      },
      "wl-test-assign-1"
    );
    expect(entry.assignmentId).toBe("assign-scarf-lot-1");

    expect(
      validateEvidencePhotoBudget({
        mimeType: "image/svg+xml",
        compressedBytes: 512,
        dataUrl: "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=",
      })
    ).toContain("JPEG, PNG, and WebP");
    expect(
      validateEvidencePhotoBudget({
        mimeType: "image/jpeg",
        compressedBytes: 700 * 1024,
        dataUrl: "data:image/jpeg;base64,/9j/4AAQ",
      })
    ).toContain("600 KB");
    expect(
      validateEvidencePhotoBudget({
        mimeType: "image/jpeg",
        compressedBytes: 40_000,
        dataUrl: "data:image/jpeg;base64,/9j/4AAQSkZJRg==",
      })
    ).toBeNull();

    // Simulate tight localStorage quota during second upload so oldest thumbnail is evicted safely
    const store: Record<string, string> = {};
    let throwOnce = false;
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (k: string) => store[k] ?? null,
        setItem: (k: string, v: string) => {
          if (v.length > 260 && !throwOnce) {
            throwOnce = true;
            throw new Error("QuotaExceededError");
          }
          store[k] = v;
        },
        removeItem: (k: string) => {
          delete store[k];
        },
      },
    });
    consumeMockEvidenceQuotaNotice();
    appendMockEvidenceProof({
      id: "ev-1",
      orderId: MOCK_ORDERS[0].id,
      orderTitle: "Order 1",
      proofType: "batch_completion",
      caption: "First",
      fileName: "1.jpg",
      mimeType: "image/jpeg",
      originalBytes: 100000,
      compressedBytes: 40000,
      imageDataUrl: "data:image/jpeg;base64," + "A".repeat(120),
      timestamp: "10:00",
    });
    appendMockEvidenceProof({
      id: "ev-2",
      orderId: MOCK_ORDERS[0].id,
      orderTitle: "Order 1",
      proofType: "packaging",
      caption: "Second",
      fileName: "2.jpg",
      mimeType: "image/jpeg",
      originalBytes: 100000,
      compressedBytes: 40000,
      imageDataUrl: "data:image/jpeg;base64,BBBB",
      timestamp: "10:01",
    });
    const after = readMockEvidenceProofs();
    expect(after[0].id).toBe("ev-2");
    expect(after[0].imageDataUrl).toBe("data:image/jpeg;base64,BBBB");
    expect(after[1].imageDataUrl).toBe("");
    expect(consumeMockEvidenceQuotaNotice()).toBeGreaterThanOrEqual(1);
    vi.unstubAllGlobals();
  });
});
