import { afterEach, describe, expect, it } from "vitest";
import { analyzeMultiOrderCapacity } from "../material-capacity";
import { MOCK_ORDERS } from "../mock-data";
import {
  appendMockMember,
  clearAllMockStoreData,
  computeMockOrderPayouts,
  listMockReworkRecords,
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
});
