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

  it("covers all allowed tabs per role (15 Leader, 11 Member, 11 Checker) cleanly with zero forbidden routes", () => {
    const leaderSteps = getTourStepsForRole("leader");
    const memberSteps = getTourStepsForRole("member");
    const checkerSteps = getTourStepsForRole("quality_checker");

    expect(leaderSteps).toHaveLength(15);
    expect(memberSteps).toHaveLength(11);
    expect(checkerSteps).toHaveLength(11);

    expect(leaderSteps.map((s) => s.route)).toEqual([
      "/profile",
      "/",
      "/orders",
      "/costing",
      "/proposals",
      "/allocation",
      "/allocation",
      "/approvals",
      "/evidence",
      "/payouts",
      "/progress",
      "/announcements",
      "/agents",
      "/agents",
      "/agents",
    ]);
    expect(memberSteps.map((s) => s.route)).toEqual([
      "/profile",
      "/",
      "/work-offers",
      "/work-log",
      "/approvals",
      "/payouts",
      "/progress",
      "/announcements",
      "/agents",
      "/agents",
      "/agents",
    ]);
    expect(checkerSteps.map((s) => s.route)).toEqual([
      "/profile",
      "/",
      "/orders",
      "/quality",
      "/evidence",
      "/payouts",
      "/progress",
      "/announcements",
      "/agents",
      "/agents",
      "/agents",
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

    expect(ROLE_DIRECTORY_CARDS.leader).toHaveLength(15);
    expect(new Set(ROLE_DIRECTORY_CARDS.leader.map((c) => c.id)).size).toBe(15);
    expect(ROLE_DIRECTORY_CARDS.member).toHaveLength(11);
    expect(ROLE_DIRECTORY_CARDS.checker).toHaveLength(11);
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

    expect(TOUR_WELCOME_HERO_IMAGE).toBe("/images/tour/welcome-hero.webp");
    expect(TOUR_ROLE_PORTRAIT.leader).toBe("/images/tour/role-leader.webp");
    expect(TOUR_ROLE_PORTRAIT.member).toBe("/images/tour/role-member.webp");
    expect(TOUR_ROLE_PORTRAIT.checker).toBe("/images/tour/role-qc.webp");
    expect(ORDER_JOURNEY_STRIP).toHaveLength(7);

    for (const locale of ["en", "mr", "hi"] as const) {
      expect(PRELOGIN_INTRO_COPY[locale].slides).toHaveLength(3);
      expect(PRELOGIN_INTRO_COPY[locale].getStarted.length).toBeGreaterThan(0);
      expect(LOGIN_TOUR_HELP_COPY[locale].howToLoginBtn.length).toBeGreaterThan(0);
      expect(LOGIN_TOUR_HELP_COPY[locale].guidePill.length).toBeGreaterThan(0);
      expect(TOUR_CHROME_COPY[locale].welcomeStartBtn.length).toBeGreaterThan(0);
      expect(TOUR_PAGE_COPY[locale].practiceModeBadge.length).toBeGreaterThan(0);
    }
  });
});
