import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiClient, setAuthToken } from "../api";
import { dictionaries } from "../i18n";
import {
  buildContributionCalendarGrid,
  calculatePendingBalanceFromApproved,
  formatMonthLabel,
  PROGRESS_COPY,
} from "../progress-i18n";
import { canRoleAccessPath } from "../role-access";

const LEADER_ID = "22222222-2222-4222-8222-000000000001";
const MEMBER_ID = "22222222-2222-4222-8222-000000000002";

describe("My Progress Dashboard & Helpers", () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.stubEnv("NEXT_PUBLIC_MOCK_MODE", "true");
    if (typeof window !== "undefined") {
      window.localStorage.clear();
      window.sessionStorage.clear();
    }
    setAuthToken(null);
  });

  it("provides full localized My Progress copy and nav labels across EN, MR, HI, and KN", () => {
    expect(dictionaries.en.nav.progress).toBe("My Progress");
    expect(dictionaries.mr.nav.progress).toBe("माझी प्रगती");
    expect(dictionaries.hi.nav.progress).toBe("मेरी प्रगति");
    expect(dictionaries.kn.nav.progress).toBe("ನನ್ನ ಪ್ರಗತಿ");

    for (const locale of ["en", "mr", "hi", "kn"] as const) {
      const copy = PROGRESS_COPY[locale];
      expect(copy.title.length).toBeGreaterThan(0);
      expect(copy.cards.workCompletedTitle.length).toBeGreaterThan(0);
      expect(copy.cards.approvedEarningsTitle.length).toBeGreaterThan(0);
      expect(copy.cards.amountReceivedTitle.length).toBeGreaterThan(0);
      expect(copy.cards.pendingBalanceTitle.length).toBeGreaterThan(0);
      expect(copy.heatmap.title.length).toBeGreaterThan(0);
      expect(copy.heatmap.weekdays).toHaveLength(3);
      expect(copy.workHistory.statuses.approved.length).toBeGreaterThan(0);
      expect(copy.paymentHistory.statuses.verified_paid.length).toBeGreaterThan(0);
      expect(copy.ledger.title.length).toBeGreaterThan(0);
      expect(copy.ledger.tabCombined.length).toBeGreaterThan(0);
      expect(formatMonthLabel(1, locale).length).toBeGreaterThan(0);
    }
  });

  it("computes pending balance strictly from approved earnings minus verified payments", () => {
    expect(calculatePendingBalanceFromApproved("1500.00", "450.50")).toBe("1049.50");
    expect(calculatePendingBalanceFromApproved("500.00", "750.00")).toBe("0.00");
    expect(calculatePendingBalanceFromApproved("0.00", "0.00")).toBe("0.00");
  });

  it("aligns contribution calendar days into Sunday-start columns with month markers", () => {
    // 2026-04-01 is a Wednesday (getDay() === 3) -> 3 leading nulls
    const days = [
      {
        date: "2026-04-01",
        unitsCompleted: 12,
        acceptedQuantity: 12,
        earnings: "840.00",
        approvedEarnings: "840.00",
        level: 2 as const,
        tasks: [],
      },
      {
        date: "2026-04-02",
        unitsCompleted: 0,
        acceptedQuantity: 0,
        earnings: "0.00",
        approvedEarnings: "0.00",
        level: 0 as const,
        tasks: [],
      },
      {
        date: "2026-04-03",
        unitsCompleted: 25,
        acceptedQuantity: 25,
        earnings: "1750.00",
        approvedEarnings: "1750.00",
        level: 4 as const,
        tasks: [],
      },
      {
        date: "2026-04-04",
        unitsCompleted: 5,
        acceptedQuantity: 5,
        earnings: "350.00",
        approvedEarnings: "350.00",
        level: 1 as const,
        tasks: [],
      },
      {
        date: "2026-04-05",
        unitsCompleted: 15,
        acceptedQuantity: 15,
        earnings: "1050.00",
        approvedEarnings: "1050.00",
        level: 3 as const,
        tasks: [],
      },
    ];

    const grid = buildContributionCalendarGrid(days, "en");
    expect(grid.weeks).toHaveLength(2);
    expect(grid.weeks[0].days.slice(0, 3)).toEqual([null, null, null]);
    expect(grid.weeks[0].days[3]?.date).toBe("2026-04-01");
    expect(grid.weeks[1].days[0]?.date).toBe("2026-04-05");
    expect(grid.monthMarkers.length).toBeGreaterThanOrEqual(1);
    expect(grid.monthMarkers[0].weekIndex).toBe(0);
  });

  it("allows /progress across leader, member, and checker roles", () => {
    for (const role of ["leader", "member", "checker"] as const) {
      expect(canRoleAccessPath(role, "/progress")).toBe(true);
      expect(canRoleAccessPath(role, "/progress/summary")).toBe(true);
    }
  });

  it("enforces member RBAC isolation, leader SHG visibility, photo sync, and filters in mock mode", async () => {
    // Self member view works and hides group inspector
    const own = await apiClient.getMemberProgress({ role: "member" });
    expect(own.profile.memberId).toBe(MEMBER_ID);
    expect(own.canInspectGroup).toBe(false);
    expect(own.groupMembers).toEqual([]);
    expect(own.shgOverview).toBeNull();

    const approvedNum = Number(own.summary.totalApprovedEarnings);
    const receivedNum = Number(own.summary.totalAmountReceived);
    const pendingNum = Number(own.summary.pendingBalance);
    expect(pendingNum.toFixed(2)).toBe(Math.max(0, approvedNum - receivedNum).toFixed(2));

    // Member cannot inspect another SHG member
    await expect(
      apiClient.getMemberProgress({ role: "member", memberId: LEADER_ID })
    ).rejects.toThrow();

    // Leader without explicit memberId defaults to an active worker with non-zero progress
    const leaderDefault = await apiClient.getMemberProgress({ role: "leader" });
    expect(leaderDefault.canInspectGroup).toBe(true);
    expect(leaderDefault.summary.totalWorkCompleted).toBeGreaterThan(0);

    // Leader can inspect another active SHG member and receives SHG overview
    const leaderView = await apiClient.getMemberProgress({
      role: "leader",
      memberId: MEMBER_ID,
    });
    expect(leaderView.profile.memberId).toBe(MEMBER_ID);
    expect(leaderView.canInspectGroup).toBe(true);
    expect(leaderView.groupMembers.length).toBeGreaterThanOrEqual(3);
    expect(leaderView.shgOverview).not.toBeNull();

    // Photo URL updated on /profile/me reflects in My Progress
    await apiClient.updateMyProfile(
      { photo_url: "data:image/jpeg;base64,VITEST_PHOTO" },
      { role: "member" }
    );
    const afterPhoto = await apiClient.getMemberProgress({ role: "member" });
    expect(afterPhoto.profile.photoUrl).toBe("data:image/jpeg;base64,VITEST_PHOTO");

    // Empty period filter resets filtered views cleanly
    const filteredEmpty = await apiClient.getMemberProgress({
      role: "member",
      year: 2020,
      month: 1,
    });
    expect(filteredEmpty.summary.totalWorkCompleted).toBe(0);
    expect(filteredEmpty.summary.pendingBalance).toBe("0.00");
    expect(filteredEmpty.workHistory).toEqual([]);
    expect(filteredEmpty.paymentHistory).toEqual([]);
  });

  it("calls live GET /api/progress with query params instead of mock data when NEXT_PUBLIC_MOCK_MODE=false", async () => {
    vi.stubEnv("NEXT_PUBLIC_MOCK_MODE", "false");
    const mockPayload = {
      profile: {
        memberId: MEMBER_ID,
        groupId: "g-live",
        name: "Live Worker",
        role: "member" as const,
        shgName: "Live SHG",
        villageArea: "Satara",
        photoUrl: null,
        skills: [],
        dailyHours: 4,
        availableForOrders: true,
        upiId: null,
      },
      summary: {
        totalWorkCompleted: 40,
        totalAcceptedUnits: 38,
        totalApprovedEarnings: "2660.00",
        totalAmountReceived: "1000.00",
        pendingBalance: "1660.00",
        unapprovedEstimatedEarnings: "0.00",
      },
      heatmapDays: [],
      workHistory: [],
      paymentHistory: [],
      availableYears: [2026],
      selectedYear: 2026,
      selectedMonth: 4,
      viewerRole: "member" as const,
      canInspectGroup: false,
      groupMembers: [],
      shgOverview: null,
    };

    const fetchSpy = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(mockPayload), {
        status: 200,
        headers: { "content-type": "application/json" },
      })
    );
    vi.stubGlobal("fetch", fetchSpy);

    const res = await apiClient.getMemberProgress({
      memberId: MEMBER_ID,
      year: 2026,
      month: 4,
      role: "member",
    });

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [calledUrl] = fetchSpy.mock.calls[0] as [string, RequestInit];
    expect(calledUrl).toContain("/api/progress?");
    expect(calledUrl).toContain(`member_id=${encodeURIComponent(MEMBER_ID)}`);
    expect(calledUrl).toContain("year=2026");
    expect(calledUrl).toContain("month=4");
    expect(res.summary.pendingBalance).toBe("1660.00");

    // In live mode, backend errors surface cleanly instead of falling back to hardcoded demo data
    fetchSpy.mockResolvedValueOnce(
      new Response(JSON.stringify({ detail: "Backend unavailable" }), {
        status: 503,
        headers: { "content-type": "application/json" },
      })
    );
    await expect(
      apiClient.getMemberProgress({ memberId: MEMBER_ID, role: "member" })
    ).rejects.toThrow("Backend unavailable");
  });
});
