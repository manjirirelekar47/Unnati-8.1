import { describe, expect, it } from "vitest";
import { canRoleAccessPath } from "../role-access";
import {
  getTourStepsForRole,
  LOGIN_SPOTLIGHT_STEPS,
  LOGIN_TOUR_HELP_COPY,
  LOGIN_TOUR_SEEN_STORAGE_KEY,
  ORDER_JOURNEY_STRIP,
  PRELOGIN_INTRO_COPY,
  ROLE_DIRECTORY_CARDS,
  TOUR_CHROME_COPY,
  TOUR_ROLE_PORTRAIT,
  TOUR_WELCOME_HERO_IMAGE,
} from "../tour-data";
import { TOUR_PAGE_COPY } from "../tour-page-i18n";

describe("UNNATI Guided Tour & /tour Visual Journey", () => {
  it("allows /tour access for leader, member, and quality_checker while keeping /quality excluded for leader", () => {
    expect(canRoleAccessPath("leader", "/tour")).toBe(true);
    expect(canRoleAccessPath("member", "/tour")).toBe(true);
    expect(canRoleAccessPath("quality_checker", "/tour")).toBe(true);
    expect(canRoleAccessPath("checker", "/tour")).toBe(true);

    expect(canRoleAccessPath("leader", "/quality")).toBe(false);
  });

  it("keeps live spotlight tours crisp (8 Leader, 6 Member, 5 Checker) while showing all 14 Leader cards on /tour", () => {
    const leaderSteps = getTourStepsForRole("leader");
    const memberSteps = getTourStepsForRole("member");
    const checkerSteps = getTourStepsForRole("quality_checker");

    expect(leaderSteps).toHaveLength(8);
    expect(memberSteps).toHaveLength(6);
    expect(checkerSteps).toHaveLength(5);

    expect(leaderSteps.map((s) => s.route)).toEqual([
      "/",
      "/orders",
      "/costing",
      "/proposals",
      "/allocation",
      "/approvals",
      "/payouts",
      "/agents",
    ]);
    expect(memberSteps.map((s) => s.route)).toEqual([
      "/profile",
      "/work-offers",
      "/work-log",
      "/approvals",
      "/payouts",
      "/announcements",
    ]);
    expect(checkerSteps.map((s) => s.route)).toEqual([
      "/profile",
      "/orders",
      "/quality",
      "/evidence",
      "/payouts",
    ]);

    for (const step of leaderSteps) {
      expect(canRoleAccessPath("leader", step.route)).toBe(true);
    }
    for (const step of memberSteps) {
      expect(canRoleAccessPath("member", step.route)).toBe(true);
    }
    for (const step of checkerSteps) {
      expect(canRoleAccessPath("quality_checker", step.route)).toBe(true);
    }

    expect(ROLE_DIRECTORY_CARDS.leader).toHaveLength(14);
    expect(new Set(ROLE_DIRECTORY_CARDS.leader.map((c) => c.id)).size).toBe(14);
  });

  it("defines the 4-step interactive /login spotlight and localized EN, MR, and HI copy", () => {
    expect(LOGIN_TOUR_SEEN_STORAGE_KEY).toBe("unnati_login_tour_seen_v1");
    expect(LOGIN_SPOTLIGHT_STEPS).toHaveLength(4);
    expect(LOGIN_SPOTLIGHT_STEPS.map((s) => s.id)).toEqual([
      "login-role-group",
      "login-open-workspace",
      "login-create-shg",
      "login-enter-continue",
    ]);

    expect(TOUR_WELCOME_HERO_IMAGE).toBe("/images/tour/welcome-hero.png");
    expect(TOUR_ROLE_PORTRAIT.leader).toBe("/images/tour/role-leader.png");
    expect(TOUR_ROLE_PORTRAIT.member).toBe("/images/tour/role-member.png");
    expect(TOUR_ROLE_PORTRAIT.checker).toBe("/images/tour/role-qc.png");
    expect(ORDER_JOURNEY_STRIP).toHaveLength(7);

    for (const locale of ["en", "mr", "hi"] as const) {
      expect(PRELOGIN_INTRO_COPY[locale].slides).toHaveLength(3);
      expect(PRELOGIN_INTRO_COPY[locale].getStarted.length).toBeGreaterThan(0);
      expect(LOGIN_TOUR_HELP_COPY[locale].howToLoginBtn.length).toBeGreaterThan(0);
      expect(TOUR_CHROME_COPY[locale].welcomeStartBtn.length).toBeGreaterThan(0);
      expect(TOUR_PAGE_COPY[locale].practiceModeBadge.length).toBeGreaterThan(0);
    }
  });
});
