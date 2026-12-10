import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiClient, setAuthToken } from "../api";
import {
  computeAllocationRecommendation,
  type ShgMemberProfile,
} from "../engines";
import { MOCK_ORDERS } from "../mock-data";
import {
  doesOrderMatchMemberSkills,
  doesOrderMatchQcSpecialties,
  expandSkillAliases,
  formatSkillOrSpecialtyDisplay,
  getProfilePageCopy,
  normalizeLoadedSkillsForProfile,
  PROFILE_SKILL_IDS,
  QC_SPECIALTY_IDS,
} from "../profile-i18n";
import { buildProfileReadAloudSummary } from "../read-aloud-summaries";
import { AFTER_LOGIN_PROFILE_ROUTE } from "../role-context";

describe("Role-Based Profiles & Allocation/Order Matching", () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
    vi.stubEnv("NEXT_PUBLIC_MOCK_MODE", "true");
    if (typeof window !== "undefined") {
      window.localStorage.clear();
      window.sessionStorage.clear();
    }
    setAuthToken(null);
  });

  it("provides complete localized profile copy for 12 skills & 8+1 QC specialties across EN, MR, and HI", () => {
    expect(PROFILE_SKILL_IDS).toHaveLength(12);
    expect(QC_SPECIALTY_IDS).toHaveLength(8);
    for (const locale of ["en", "mr", "hi"] as const) {
      const copy = getProfilePageCopy(locale);
      expect(copy.setupHeading.length).toBeGreaterThan(0);
      expect(copy.setupSubheading.length).toBeGreaterThan(0);
      expect(copy.navLabel.length).toBeGreaterThan(0);
      expect(copy.readAloudLabel.length).toBeGreaterThan(0);
      expect(copy.member.title.length).toBeGreaterThan(0);
      expect(copy.member.otherSkillTitle.length).toBeGreaterThan(0);
      expect(copy.member.saveCta.length).toBeGreaterThan(0);
      expect(copy.leader.title.length).toBeGreaterThan(0);
      expect(copy.leader.saveCta.length).toBeGreaterThan(0);
      expect(copy.checker.title.length).toBeGreaterThan(0);
      expect(copy.checker.otherSpecialtyTitle.length).toBeGreaterThan(0);
      expect(copy.checker.saveCta.length).toBeGreaterThan(0);
      expect(copy.ordersIntegration.matchingTab.length).toBeGreaterThan(0);
      expect(copy.ordersIntegration.matchesSkillBadge.length).toBeGreaterThan(0);
      for (const sk of PROFILE_SKILL_IDS) {
        expect(copy.skillLabels[sk].length).toBeGreaterThan(0);
      }
      for (const sp of QC_SPECIALTY_IDS) {
        expect(copy.specialtyLabels[sp].title.length).toBeGreaterThan(0);
        expect(copy.specialtyLabels[sp].desc.length).toBeGreaterThan(0);
      }
    }
  });

  it("normalizes legacy skills, formats custom skills/specialties, and reflects them in Read Aloud", () => {
    const normalized = normalizeLoadedSkillsForProfile([
      { name: "stitching", level: "expert", score: 100 },
      { name: "Soap Making", level: "experienced", score: 85 },
    ]);
    expect(normalized.map((s) => s.name)).toEqual(["stitching_tailoring", "Soap Making"]);
    expect(formatSkillOrSpecialtyDisplay("herbal soap")).toBe("Herbal Soap");

    const mrSummary = buildProfileReadAloudSummary({
      locale: "mr",
      profile: {
        user_id: "u1",
        group_id: "g1",
        role: "quality_checker",
        canonical_role: "checker",
        display_name: "Meena",
        profile_completed: true,
        skills: [],
        daily_hours: 4.5,
        available_for_orders: true,
        shg_name: "UNNATI",
        village_area: "",
        does_production: false,
        inspection_specialties: ["garments", "herbal soap"],
        invite_codes: {},
        updated_at: "2026-12-10T00:00:00Z",
      },
      roleTitle: "गुणवत्ता तपासनीस प्रोफाइल",
      selectedSkillLabels: [],
      selectedHoursLabel: "४–५ तास",
      selectedSpecialtyLabels: ["वस्त्र व शिलाई", "Herbal Soap"],
      availableForOrders: true,
      shgName: "UNNATI",
      villageArea: "",
      doesProduction: false,
    });
    expect(mrSummary).toContain("Herbal Soap");
    expect(mrSummary).toContain("वस्त्र व शिलाई");
  });

  it("matches member skills and QC specialties accurately against orders", () => {
    const toteOrder = MOCK_ORDERS.find((o) => o.code === "ORD-2026-101") ?? MOCK_ORDERS[0];
    const pickleOrder = MOCK_ORDERS.find((o) => o.code === "ORD-2026-102") ?? MOCK_ORDERS[1];
    const craftOrder = MOCK_ORDERS.find((o) => o.code === "ORD-2026-103") ?? MOCK_ORDERS[2];

    expect(
      doesOrderMatchMemberSkills(toteOrder, [{ name: "stitching", level: "expert", score: 100 }])
    ).toBe(true);
    expect(
      doesOrderMatchMemberSkills(pickleOrder, [{ name: "stitching", level: "expert", score: 100 }])
    ).toBe(false);
    expect(
      doesOrderMatchMemberSkills(pickleOrder, [{ name: "food_prep", level: "experienced", score: 85 }])
    ).toBe(true);
    expect(
      doesOrderMatchMemberSkills(craftOrder, [{ name: "craft", level: "beginner", score: 60 }])
    ).toBe(true);

    expect(doesOrderMatchQcSpecialties(toteOrder, ["garments"])).toBe(true);
    expect(doesOrderMatchQcSpecialties(pickleOrder, ["garments"])).toBe(false);
    expect(doesOrderMatchQcSpecialties(craftOrder, ["crafts"])).toBe(true);
  });

  it("persists self-only profile updates in mock mode and reflects them in listMembers", async () => {
    const memberInitial = await apiClient.getMyProfile({ role: "member", locale: "en" });
    expect(memberInitial.canonical_role).toBe("member");

    const updated = await apiClient.updateMyProfile(
      {
        skills: [{ name: "stitching", level: "expert", score: 100 }],
        daily_hours: 7,
        available_for_orders: false,
        upi_id: "asha@upi",
      },
      { role: "member", locale: "en" }
    );
    expect(updated.available_for_orders).toBe(false);
    expect(updated.daily_hours).toBe(7);
    expect(updated.upi_id).toBe("asha@upi");
    expect(updated.skills[0].score).toBe(100);

    const members = await apiClient.listMembers({ role: "leader", locale: "en" });
    const memberRow = members.find((m) => m.id === updated.user_id);
    expect(memberRow).toBeDefined();
    expect(memberRow?.availableForOrders).toBe(false);
    expect(memberRow?.dailyHours).toBe(7);
    expect(memberRow?.upiId).toBe("asha@upi");
  });

  it("scores Expert higher than Beginner and excludes Busy members and Coordinator-only Leaders", () => {
    const profiles: ShgMemberProfile[] = [
      {
        memberId: "leader-coord",
        name: "Sunita (Leader)",
        role: "leader",
        doesProduction: false,
        skills: expandSkillAliases(["stitching"]),
        skillProficiency: { stitching: 100 },
        availableCapacity: 45,
        currentAssignedLoad: 0,
        dailyHours: 4.5,
        isAvailable: true,
        language: "mr",
      },
      {
        memberId: "mem-expert",
        name: "Kavita (Expert)",
        role: "member",
        doesProduction: true,
        skills: expandSkillAliases(["stitching"]),
        skillProficiency: { stitching: 100 },
        availableCapacity: 70,
        currentAssignedLoad: 0,
        dailyHours: 7,
        isAvailable: true,
        language: "mr",
      },
      {
        memberId: "mem-beginner",
        name: "Meena (Beginner)",
        role: "member",
        doesProduction: true,
        skills: expandSkillAliases(["stitching"]),
        skillProficiency: { stitching: 60 },
        availableCapacity: 45,
        currentAssignedLoad: 0,
        dailyHours: 4.5,
        isAvailable: true,
        language: "mr",
      },
      {
        memberId: "mem-busy",
        name: "Rani (Busy)",
        role: "member",
        doesProduction: true,
        skills: expandSkillAliases(["stitching"]),
        skillProficiency: { stitching: 100 },
        availableCapacity: 45,
        currentAssignedLoad: 0,
        dailyHours: 4.5,
        isAvailable: false,
        language: "mr",
      },
    ];

    const result = computeAllocationRecommendation("stitching", 60, profiles, 0.5);
    const expertCard = result.assignments.find((a) => a.memberId === "mem-expert");
    const beginnerCard = result.assignments.find((a) => a.memberId === "mem-beginner");
    expect(expertCard).toBeDefined();
    expect(beginnerCard).toBeDefined();
    expect(expertCard!.skillScore).toBeGreaterThan(beginnerCard!.skillScore);

    const coordExclusion = result.excludedMembers.find((e) => e.memberId === "leader-coord");
    expect(coordExclusion?.reasonCode).toBe("coordinator_only");
    expect(coordExclusion?.reason).toBe("Coordinator only");

    const busyExclusion = result.excludedMembers.find((e) => e.memberId === "mem-busy");
    expect(busyExclusion?.reasonCode).toBe("unavailable");
    expect(busyExclusion?.reason).toBe("Marked Busy this week");
  });

  it("redirects post-login to /profile and falls back cleanly offline for Vercel parity", async () => {
    expect(AFTER_LOGIN_PROFILE_ROUTE).toBe("/profile");

    vi.stubEnv("NEXT_PUBLIC_MOCK_MODE", "false");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValue(new TypeError("Failed to fetch"))
    );

    try {
      const profile = await apiClient.getMyProfile({ role: "member", locale: "en" });
      expect(profile.role).toBe("member");

      const updated = await apiClient.updateMyProfile(
        {
          skills: [{ name: "soap_making", level: "expert", score: 100 }],
          daily_hours: 7,
          available_for_orders: true,
        },
        { role: "member", locale: "en" }
      );
      expect(updated.skills.some((s) => s.name === "soap_making")).toBe(true);

      const members = await apiClient.listMembers({ role: "leader", locale: "en" });
      expect(members.length).toBeGreaterThanOrEqual(4);

      const qcQuality = await apiClient.getOrderMemberQuality(
        "10000000-0000-4000-8000-000000000101",
        "before_dispatch",
        { role: "quality_checker", locale: "en" }
      );
      expect(qcQuality.overall_summary.projected_group_profit).toBeNull();
      expect(qcQuality.overall_summary.rejection_rate_percent).toBe("0.0");

      const leaderPayout = await apiClient.getOrderPayouts(
        "10000000-0000-4000-8000-000000000101",
        { role: "leader", locale: "en" }
      );
      expect(leaderPayout.profit_protection?.revised_group_profit).toBe("3400.00");
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
