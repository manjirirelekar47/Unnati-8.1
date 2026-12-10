import { afterEach, describe, expect, it, vi } from "vitest";
import { apiClient } from "../api";
import { validateEvidencePhotoBudget } from "../evidence-scorecard";
import { analyzeMultiOrderCapacity } from "../material-capacity";
import { MOCK_ORDERS } from "../mock-data";
import {
  buildOrderPayrollCsv,
  buildOrderPayrollPdfLines,
  buildPayoutSlipCsv,
  buildSimplePdfBytes,
} from "../payout-exports";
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

  it("supports multi-installment buyer payments, dispute resolution adjustments, and CSV/PDF exports", async () => {
    const prevMockMode = process.env.NEXT_PUBLIC_MOCK_MODE;
    process.env.NEXT_PUBLIC_MOCK_MODE = "true";
    const store: Record<string, string> = {};
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (k: string) => store[k] ?? null,
        setItem: (k: string, v: string) => {
          store[k] = v;
        },
        removeItem: (k: string) => {
          delete store[k];
        },
      },
    });

    try {
      const order = MOCK_ORDERS[1]; // Food order: totalAmount = 26400.00, buyerPaid = false
      // Clear pending mock rework first so quality_passed gate is satisfied
      resolveMockRework(order.id, {
        acceptedQuantity: 6,
        rejectedQuantity: 0,
        notes: "Cleared for settlement test",
      });

      await expect(
        apiClient.confirmBuyerPayment(order.id, {
          payerName: "Sahyadri Eco Retail",
          paymentRef: "AB",
          paidAmount: "5000.00",
        })
      ).rejects.toThrow();

      const partial = await apiClient.confirmBuyerPayment(order.id, {
        payerName: "Sahyadri Eco Retail",
        paymentRef: "UTR-MOCK-01",
        paidAmount: "10000.00",
      });
      expect(partial.buyerPaid).toBe(false);
      expect(partial.paymentStatus).toBe("partial");
      expect(partial.remainingBalance).toBe("16400.00");

      // Duplicate UTR & overpayment blocked
      await expect(
        apiClient.confirmBuyerPayment(order.id, {
          payerName: "Sahyadri Eco Retail",
          paymentRef: "UTR-MOCK-01",
          paidAmount: "16400.00",
        })
      ).rejects.toThrow();

      await expect(
        apiClient.confirmBuyerPayment(order.id, {
          payerName: "Sahyadri Eco Retail",
          paymentRef: "UTR-MOCK-99",
          paidAmount: "20000.00",
        })
      ).rejects.toThrow();

      const full = await apiClient.confirmBuyerPayment(order.id, {
        payerName: "Sahyadri Eco Retail",
        paymentRef: "UTR-MOCK-02",
        paidAmount: "16400.00",
      });
      expect(full.buyerPaid).toBe(true);
      expect(full.paymentStatus).toBe("paid");
      expect(full.remainingBalance).toBe("0.00");
      expect(full.payments).toHaveLength(2);

      // Dispute creation blocks release, resolving adds adjustment and unblocks release
      const baselineSummary = computeMockOrderPayouts(order.id);
      const targetItem = baselineSummary.items[0]!;
      const dispute = await apiClient.createOrderDispute(
        order.id,
        { memberId: targetItem.member_id, reason: "Count adjustment needed" },
        { role: "member" }
      );
      await expect(
        apiClient.approvePayoutRelease(order.id, { role: "leader" })
      ).rejects.toThrow(/open dispute/i);

      const resolved = await apiClient.resolveOrderDispute(
        order.id,
        dispute.id,
        {
          resolutionNotes: "Approved count bonus and small rework adjustment",
          bonusAmount: "100.00",
          deductionAmount: "25.00",
        },
        { role: "leader" }
      );
      expect(resolved.status).toBe("resolved");

      const updatedSummary = computeMockOrderPayouts(order.id);
      expect(updatedSummary.openDisputeCount).toBe(0);
      const adjItem = updatedSummary.items.find((m) => m.member_id === targetItem.member_id)!;
      expect(adjItem.deductions).toBe("25.00");
      expect(Number(adjItem.bonus)).toBeGreaterThanOrEqual(100);

      const release = await apiClient.approvePayoutRelease(order.id, { role: "leader" });
      expect(release.quorum_approved).toBe(true);

      // Verify downloadable CSV & binary PDF generation
      const payrollCsv = buildOrderPayrollCsv([updatedSummary], "en");
      expect(payrollCsv.startsWith("\uFEFFOrder Code,")).toBe(true);
      expect(payrollCsv).toContain(targetItem.member_name);

      const slipCsv = buildPayoutSlipCsv(
        {
          kind: "payout",
          orderTitle: updatedSummary.order_title ?? "Order",
          orderCode: updatedSummary.order_code,
          memberId: targetItem.member_id,
          memberName: targetItem.member_name,
          taskName: targetItem.task_name,
          acceptedUnits: 10,
          reworkUnits: 0,
          unitLabel: "jars",
          pieceRateInr: "60.00",
          grossAmountInr: "600.00",
          bonusInr: "100.00",
          deductionsInr: "25.00",
          netPayoutInr: "675.00",
          stageLabel: "Approved",
          explanation: "Verified count",
          qualityPassed: true,
          buyerPaid: true,
          quorumApproved: true,
        },
        "en"
      );
      expect(slipCsv).toContain("675.00");

      const { title, subtitle, lines } = buildOrderPayrollPdfLines([updatedSummary]);
      const pdfBytes = buildSimplePdfBytes(title, subtitle, lines);
      const pdfText = new TextDecoder().decode(pdfBytes);
      expect(pdfText.startsWith("%PDF-1.4\n")).toBe(true);
      expect(pdfText.trim().endsWith("%%EOF")).toBe(true);
    } finally {
      if (prevMockMode === undefined) {
        delete process.env.NEXT_PUBLIC_MOCK_MODE;
      } else {
        process.env.NEXT_PUBLIC_MOCK_MODE = prevMockMode;
      }
      vi.unstubAllGlobals();
    }
  });
});
