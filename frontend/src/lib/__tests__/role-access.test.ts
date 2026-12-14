import { describe, expect, it } from "vitest";
import { apiClient, isValidOptionalIndianMobile } from "../api";
import { enqueueOfflineItem, listPendingOfflineItems } from "../offline-queue";
import {
  POST_LOGIN_HOME,
  canRoleAccessPath,
  getLoginPageCopy,
  getRoleNavigation,
  getRolesForPath,
  getRouteGuardCopy,
  getSwitchAccountCopy,
  normalizeRoleKey,
  toDemoRole,
} from "../role-access";

describe("Role-Based Access & Navigation", () => {
  it("normalizes checker/quality_checker consistently", () => {
    expect(normalizeRoleKey("checker")).toBe("checker");
    expect(normalizeRoleKey("quality_checker")).toBe("checker");
    expect(toDemoRole("checker")).toBe("quality_checker");
    expect(toDemoRole("quality_checker")).toBe("quality_checker");
    expect(toDemoRole("member")).toBe("member");
    expect(toDemoRole("leader")).toBe("leader");
  });

  it("routes post-login to / (Home) and keeps workspace homes + scoped navigation per role", () => {
    expect(POST_LOGIN_HOME).toBe("/");

    const leaderNav = getRoleNavigation("leader");
    expect(leaderNav.postLoginHome).toBe("/");
    expect(leaderNav.defaultHome).toBe("/orders");
    expect(leaderNav.primaryNav.map((n) => n.href)).toEqual([
      "/",
      "/orders",
      "/proposals",
      "/payouts",
      "/agents",
    ]);
    expect(leaderNav.moreNav.map((n) => n.href)).toEqual([
      "/costing",
      "/allocation",
      "/approvals",
      "/announcements",
      "/evidence",
    ]);

    const memberNav = getRoleNavigation("member");
    expect(memberNav.postLoginHome).toBe("/");
    expect(memberNav.defaultHome).toBe("/work-log");
    expect(memberNav.primaryNav.map((n) => n.href)).toEqual([
      "/",
      "/work-log",
      "/payouts",
      "/approvals",
    ]);
    expect(memberNav.moreNav.map((n) => n.href)).toEqual([
      "/work-offers",
      "/announcements",
      "/agents",
    ]);

    const checkerNav = getRoleNavigation("quality_checker");
    expect(checkerNav.postLoginHome).toBe("/");
    expect(checkerNav.defaultHome).toBe("/quality");
    expect(checkerNav.primaryNav.map((n) => n.href)).toEqual([
      "/",
      "/quality",
      "/orders",
      "/payouts",
      "/agents",
    ]);
    expect(checkerNav.moreNav.map((n) => n.href)).toEqual([
      "/announcements",
      "/evidence",
    ]);
  });

  it("enforces route guards cleanly across roles and subpaths", () => {
    expect(canRoleAccessPath("leader", "/costing")).toBe(true);
    expect(canRoleAccessPath("leader", "/work-log")).toBe(false);
    expect(canRoleAccessPath("leader", "/quality")).toBe(false);

    expect(canRoleAccessPath("member", "/work-log")).toBe(true);
    expect(canRoleAccessPath("member", "/payouts")).toBe(true);
    expect(canRoleAccessPath("member", "/approvals")).toBe(true);
    expect(canRoleAccessPath("member", "/costing")).toBe(false);
    expect(canRoleAccessPath("member", "/allocation")).toBe(false);
    expect(canRoleAccessPath("member", "/quality")).toBe(false);

    expect(canRoleAccessPath("checker", "/quality")).toBe(true);
    expect(canRoleAccessPath("checker", "/orders/123")).toBe(true);
    expect(canRoleAccessPath("checker", "/payouts")).toBe(true);
    expect(canRoleAccessPath("checker", "/costing")).toBe(false);

    expect(canRoleAccessPath("member", "/work-offers")).toBe(true);
    expect(canRoleAccessPath("leader", "/work-offers")).toBe(false);
    expect(canRoleAccessPath("checker", "/work-offers")).toBe(false);
    expect(getRolesForPath("/work-offers")).toEqual(["member"]);

    expect(canRoleAccessPath("member", "/orders")).toBe(false);
    expect(canRoleAccessPath("leader", "/orders")).toBe(true);
    expect(canRoleAccessPath("checker", "/orders")).toBe(true);
    expect(getRolesForPath("/orders")).toEqual(["leader", "checker"]);
    expect(canRoleAccessPath("member", "/profile")).toBe(true);
    expect(canRoleAccessPath("leader", "/profile")).toBe(true);
    expect(canRoleAccessPath("checker", "/profile")).toBe(true);
    expect(canRoleAccessPath("member", "/")).toBe(true);
    expect(canRoleAccessPath("checker", "/login")).toBe(true);
    expect(canRoleAccessPath("leader", "/announcements")).toBe(true);
    expect(canRoleAccessPath("member", "/announcements")).toBe(true);
    expect(canRoleAccessPath("checker", "/announcements")).toBe(true);

    expect(getRolesForPath("/costing")).toEqual(["leader"]);
    expect(getRolesForPath("/payouts")).toEqual(["leader", "member", "checker"]);
    expect(getRolesForPath("/quality")).toEqual(["checker"]);
    expect(getRolesForPath("/announcements")).toEqual([
      "leader",
      "member",
      "checker",
    ]);
  });

  it("provides full localized copy across EN, MR, and HI", () => {
    for (const locale of ["en", "mr", "hi"] as const) {
      const loginCopy = getLoginPageCopy(locale);
      const guardCopy = getRouteGuardCopy(locale);
      expect(loginCopy.pageTitle.length).toBeGreaterThan(0);
      expect(loginCopy.demoModeBadge.length).toBeGreaterThan(0);
      expect(loginCopy.resetDemoCta.length).toBeGreaterThan(0);
      expect(loginCopy.resetDemoSuccess.length).toBeGreaterThan(0);
      expect(loginCopy.resetDemoError.length).toBeGreaterThan(0);
      expect(loginCopy.mobileLabel.length).toBeGreaterThan(0);
      expect(loginCopy.mobileLabel).not.toMatch(/email|ईमेल/i);
      expect(loginCopy.mobilePlaceholder).not.toMatch(/email|ईमेल/i);
      expect(loginCopy.invalidMobileError.length).toBeGreaterThan(0);
      expect(loginCopy.roleCards.leader.title.length).toBeGreaterThan(0);
      expect(loginCopy.roleCards.member.title.length).toBeGreaterThan(0);
      expect(loginCopy.roleCards.checker.title.length).toBeGreaterThan(0);
      expect(loginCopy.roleCards.leader.cta.length).toBeGreaterThan(0);
      expect(loginCopy.roleCards.member.cta.length).toBeGreaterThan(0);
      expect(loginCopy.roleCards.checker.cta.length).toBeGreaterThan(0);
      expect(guardCopy.workspaceCta.length).toBeGreaterThan(0);
      expect(guardCopy.switchRoleCta.length).toBeGreaterThan(0);

      const signedOutCopy = getSwitchAccountCopy(locale, false);
      const signedInCopy = getSwitchAccountCopy(locale, true);
      expect(signedOutCopy.shortLabel).toBe(locale === "en" ? "Login" : "लॉगिन");
      expect(signedInCopy.shortLabel).toBe(locale === "en" ? "Logout" : "लॉगआउट");
      expect(signedInCopy.menuLabel.length).toBeGreaterThan(0);
    }
  });

  it("validates optional 10-digit Indian mobile numbers and clears client mock state on demo reset", async () => {
    expect(isValidOptionalIndianMobile("")).toBe(true);
    expect(isValidOptionalIndianMobile("9823011223")).toBe(true);
    expect(isValidOptionalIndianMobile("+91 9823011223")).toBe(true);
    expect(isValidOptionalIndianMobile("123")).toBe(false);
    expect(isValidOptionalIndianMobile("asha@example.com")).toBe(false);

    const store = new Map<string, string>();
    const prevWindow = (globalThis as { window?: unknown }).window;
    (globalThis as { window?: unknown }).window = {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
          store.set(k, v);
        },
        removeItem: (k: string) => {
          store.delete(k);
        },
      },
      dispatchEvent: () => true,
    };

    try {
      store.set("unnati_demo_mobile", "9823011223");
      store.set("unnati_buyer_payments_v1", "{}");
      store.set("unnati_material_stock_v1", "{}");
      await enqueueOfflineItem({
        actionType: "work_log",
        endpoint: "/api/work-logs",
        payload: { qty: 1 },
      });
      expect((await listPendingOfflineItems()).length).toBeGreaterThan(0);

      await apiClient.resetDemoData({ role: "leader", locale: "en" });
      expect(store.has("unnati_demo_mobile")).toBe(false);
      expect(store.has("unnati_buyer_payments_v1")).toBe(false);
      expect(store.has("unnati_material_stock_v1")).toBe(false);
      expect(await listPendingOfflineItems()).toHaveLength(0);
    } finally {
      (globalThis as { window?: unknown }).window = prevWindow;
    }
  });
});
