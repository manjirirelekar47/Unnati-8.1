import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { apiClient } from "../api";
import { MOCK_ORDERS, MOCK_READINESS } from "../mock-data";
import { clearAllMockStoreData } from "../mock-store";
import { canRoleAccessPath, getRoleNavigation, getRolesForPath } from "../role-access";
import {
  buildWorkOfferReadbackSentence,
  clampCommittedUnits,
  clearWorkOfferResponses,
  declineWorkOffer,
  formatOfferDeadline,
  getCanonicalWorkOfferOrders,
  getQualityParametersForOrder,
  getRemainingOrderUnits,
  getRequiredSkillsForOrder,
  getWorkOfferStatus,
  readWorkOfferResponses,
  saveWorkOfferCommitment,
  shouldShowWorkOfferActions,
  WORK_OFFERS_COPY,
  WORK_OFFERS_STORAGE_KEY,
} from "../work-offers";

function installMockLocalStorage() {
  const store = new Map<string, string>();
  vi.stubGlobal("window", {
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
  });
  return store;
}

afterEach(() => {
  clearWorkOfferResponses();
  clearAllMockStoreData();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Member-Only Work Offers (/work-offers)", () => {
  it("restricts /work-offers exclusively to member inside the More menu", () => {
    expect(canRoleAccessPath("member", "/work-offers")).toBe(true);
    expect(canRoleAccessPath("leader", "/work-offers")).toBe(false);
    expect(canRoleAccessPath("checker", "/work-offers")).toBe(false);
    expect(canRoleAccessPath("quality_checker", "/work-offers")).toBe(false);
    expect(getRolesForPath("/work-offers")).toEqual(["member"]);

    const memberNav = getRoleNavigation("member");
    expect(memberNav.primaryNav.some((item) => item.href === "/work-offers")).toBe(
      false
    );
    expect(memberNav.moreNav.some((item) => item.href === "/work-offers")).toBe(
      true
    );

    const leaderNav = getRoleNavigation("leader");
    expect(leaderNav.allNav.some((item) => item.href === "/work-offers")).toBe(
      false
    );

    const checkerNav = getRoleNavigation("checker");
    expect(checkerNav.allNav.some((item) => item.href === "/work-offers")).toBe(
      false
    );

    const i18nSource = fs.readFileSync(
      path.resolve(__dirname, "../i18n.ts"),
      "utf-8"
    );
    expect(i18nSource).toContain('workOffers: "Work Offers"');
    expect(i18nSource).toContain('workOffers: "कामाच्या संधी"');
    expect(i18nSource).toContain('workOffers: "काम के प्रस्ताव"');
  });

  it("removes /orders for member, redirects member on /orders -> /work-offers, and updates Member Home CTA", () => {
    expect(canRoleAccessPath("member", "/orders")).toBe(false);
    expect(canRoleAccessPath("leader", "/orders")).toBe(true);
    expect(canRoleAccessPath("checker", "/orders")).toBe(true);
    expect(getRolesForPath("/orders")).toEqual(["leader", "checker"]);

    const memberNav = getRoleNavigation("member");
    expect(memberNav.allNav.some((item) => item.href === "/orders")).toBe(false);
    expect(memberNav.moreNav.some((item) => item.href === "/work-offers")).toBe(
      true
    );

    const leaderNav = getRoleNavigation("leader");
    expect(leaderNav.primaryNav.some((item) => item.href === "/orders")).toBe(
      true
    );

    const checkerNav = getRoleNavigation("checker");
    expect(checkerNav.primaryNav.some((item) => item.href === "/orders")).toBe(
      true
    );

    const i18nSource = fs.readFileSync(
      path.resolve(__dirname, "../i18n.ts"),
      "utf-8"
    );
    expect(i18nSource).toContain('memberPrimaryCta: "View Work Offers"');
    expect(i18nSource).toContain('memberPrimaryCta: "कामाच्या संधी पहा"');
    expect(i18nSource).toContain('memberPrimaryCta: "काम के प्रस्ताव देखें"');

    const homePageSource = fs.readFileSync(
      path.resolve(__dirname, "../../app/page.tsx"),
      "utf-8"
    );
    expect(homePageSource).toContain(
      'isClientHydrated && role === "member" ? "/work-offers" : "/orders"'
    );
    expect(homePageSource).toContain("t.landing.memberPrimaryCta");

    const appShellSource = fs.readFileSync(
      path.resolve(__dirname, "../../components/layout/AppShell.tsx"),
      "utf-8"
    );
    const normalizedAppShell = appShellSource.replace(/\s+/g, " ");
    expect(normalizedAppShell).toContain(
      'effectiveRole === "member" && isOrdersPath'
    );
    expect(normalizedAppShell).toContain('router.replace("/work-offers")');
  });

  it("uses exact canonical orders matching /orders, computes remaining units, and clamps committed units", () => {
    const canonical = getCanonicalWorkOfferOrders(MOCK_ORDERS);
    expect(canonical.map((o) => o.code)).toEqual(
      MOCK_ORDERS.map((o) => o.code)
    );
    expect(canonical.some((o) => o.code === "ORD-2026-101")).toBe(true);
    expect(canonical.some((o) => o.code === "ORD-2026-102")).toBe(true);
    expect(canonical.some((o) => o.code === "ORD-2026-103")).toBe(true);

    const craftsOrder = MOCK_ORDERS[2];
    expect(
      getRemainingOrderUnits(craftsOrder, MOCK_READINESS[craftsOrder.id])
    ).toBe(90);

    const foodOrder = MOCK_ORDERS[1];
    expect(getRemainingOrderUnits(foodOrder, MOCK_READINESS[foodOrder.id])).toBe(
      16
    );

    expect(clampCommittedUnits(0, 16)).toBe(1);
    expect(clampCommittedUnits(-5, 16)).toBe(1);
    expect(clampCommittedUnits(50, 16)).toBe(16);
    expect(clampCommittedUnits(12.8, 16)).toBe(12);
    expect(clampCommittedUnits(Number.NaN, 16)).toBe(1);
  });

  it("shows the 4 order action buttons only when an offer is Accepted (never Pending or Declined)", () => {
    expect(getWorkOfferStatus(undefined)).toBe("pending");
    expect(shouldShowWorkOfferActions(undefined)).toBe(false);

    installMockLocalStorage();
    const accepted = saveWorkOfferCommitment({
      orderId: MOCK_ORDERS[2].id,
      orderCode: MOCK_ORDERS[2].code,
      units: 25,
      maxUnits: 90,
      unitLabel: "pieces",
      memberName: "Sunita",
    });
    expect(getWorkOfferStatus(accepted)).toBe("accepted");
    expect(shouldShowWorkOfferActions(accepted)).toBe(true);

    const declined = declineWorkOffer({
      orderId: MOCK_ORDERS[1].id,
      orderCode: MOCK_ORDERS[1].code,
      unitLabel: "jars",
      memberName: "Sunita",
    });
    expect(getWorkOfferStatus(declined)).toBe("declined");
    expect(shouldShowWorkOfferActions(declined)).toBe(false);

    const workOffersPageSource = fs.readFileSync(
      path.resolve(__dirname, "../../app/work-offers/page.tsx"),
      "utf-8"
    );
    expect(workOffersPageSource).toContain("shouldShowWorkOfferActions(savedResponse)");
    expect(workOffersPageSource).toContain("showActions && savedResponse && (");
    expect(workOffersPageSource).toContain("copy.logCompletedWorkButton");
    expect(workOffersPageSource).toContain("copy.viewPayoutStatusButton");
    expect(workOffersPageSource).toContain("copy.shareQuoteButton");
    expect(workOffersPageSource).toContain("copy.buyerMilestoneLinkButton");
  });

  it("persists accept -> unit commitment and decline responses in localStorage per member", async () => {
    const store = installMockLocalStorage();

    const committed = saveWorkOfferCommitment({
      orderId: MOCK_ORDERS[2].id,
      orderCode: MOCK_ORDERS[2].code,
      units: 35,
      maxUnits: 90,
      unitLabel: "pieces",
      memberName: "Sunita",
    });
    expect(committed.status).toBe("accepted");
    expect(committed.committedUnits).toBe(35);
    expect(store.has(WORK_OFFERS_STORAGE_KEY)).toBe(true);

    const declined = declineWorkOffer({
      orderId: MOCK_ORDERS[1].id,
      orderCode: MOCK_ORDERS[1].code,
      unitLabel: "jars",
      memberName: "Sunita",
    });
    expect(declined.status).toBe("declined");
    expect(declined.committedUnits).toBe(0);

    const sunitaSaved = readWorkOfferResponses("Sunita");
    expect(sunitaSaved[MOCK_ORDERS[2].id]?.status).toBe("accepted");
    expect(sunitaSaved[MOCK_ORDERS[2].id]?.committedUnits).toBe(35);
    expect(sunitaSaved[MOCK_ORDERS[1].id]?.status).toBe("declined");

    // Different member account starts clean
    expect(readWorkOfferResponses("Asha")).toEqual({});

    await apiClient.resetDemoData({ role: "member", locale: "en" });
    expect(store.has(WORK_OFFERS_STORAGE_KEY)).toBe(false);
    expect(readWorkOfferResponses("Sunita")).toEqual({});
  });

  it("builds localized skills, quality parameters, and TTS readback across en/mr/hi", () => {
    const order = MOCK_ORDERS[0];
    for (const locale of ["en", "mr", "hi"] as const) {
      const copy = WORK_OFFERS_COPY[locale];
      expect(copy.acceptButton.length).toBeGreaterThan(0);
      expect(copy.declineButton.length).toBeGreaterThan(0);
      expect(copy.saveUpdatedUnitsButton.length).toBeGreaterThan(0);

      const skills = getRequiredSkillsForOrder(order, locale);
      const qualityParams = getQualityParametersForOrder(order, locale);
      expect(skills.length).toBeGreaterThan(0);
      expect(qualityParams.length).toBeGreaterThan(0);

      const deadlineLabel = formatOfferDeadline(order.dueDate, locale);
      const sentence = buildWorkOfferReadbackSentence({
        order,
        assignedBy: copy.defaultLeaderName,
        totalUnits: 100,
        remainingUnits: 40,
        deadlineLabel,
        qualityParams,
        skills,
        locale,
      });
      expect(sentence).toContain(order.code);
      expect(sentence.length).toBeGreaterThan(30);
    }
    expect(WORK_OFFERS_COPY.en.acceptButton).toBe("Accept Offer");
    expect(WORK_OFFERS_COPY.en.declineButton).toBe("Decline");
    expect(WORK_OFFERS_COPY.en.logCompletedWorkButton).toBe(
      "Log Completed Work"
    );
    expect(WORK_OFFERS_COPY.en.viewPayoutStatusButton).toBe(
      "View Payout Status"
    );
    expect(WORK_OFFERS_COPY.en.shareQuoteButton).toBe("Share Quote");
    expect(WORK_OFFERS_COPY.en.buyerMilestoneLinkButton).toBe(
      "Buyer Milestone Link"
    );
  });
});
