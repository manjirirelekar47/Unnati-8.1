import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ANNOUNCEMENT_CATEGORIES,
  ANNOUNCEMENTS_CHANGED_EVENT,
  ANNOUNCEMENTS_COPY,
  buildAnnouncementReadbackSentence,
  clearDismissedAnnouncements,
  DISMISSED_ANNOUNCEMENTS_STORAGE_KEY,
  dismissAnnouncementsForUser,
  getLatestUnseenAnnouncement,
  getUnseenAnnouncements,
  readDismissedAnnouncementIds,
} from "../announcements";
import { apiClient } from "../api";
import { resolveStaticTranslation } from "../dynamic-translate";
import {
  ANNOUNCEMENTS_STORAGE_KEY,
  clearAllMockStoreData,
  readMockAnnouncements,
  SEEDED_ANNOUNCEMENTS,
} from "../mock-store";
import { canRoleAccessPath, getRoleNavigation, getRolesForPath } from "../role-access";

function installMockWindow() {
  const store = new Map<string, string>();
  const dispatched: string[] = [];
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
    dispatchEvent: (evt: Event) => {
      dispatched.push(evt.type);
      return true;
    },
  });
  return { store, dispatched };
}

afterEach(() => {
  clearAllMockStoreData();
  clearDismissedAnnouncements();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Announcements Route, Persistence & Top Pop-Up Banner", () => {
  it("grants /announcements access in More menu (not primary desktop nav) for leader, member, and checker", () => {
    for (const role of ["leader", "member", "checker", "quality_checker"] as const) {
      expect(canRoleAccessPath(role, "/announcements")).toBe(true);
      const nav = getRoleNavigation(role);
      expect(nav.primaryNav.some((item) => item.href === "/announcements")).toBe(
        false
      );
      expect(nav.moreNav.some((item) => item.href === "/announcements")).toBe(
        true
      );
    }
    expect(getRolesForPath("/announcements")).toEqual([
      "leader",
      "member",
      "checker",
    ]);

    const i18nSource = fs.readFileSync(
      path.resolve(__dirname, "../i18n.ts"),
      "utf-8"
    );
    expect(i18nSource).toContain('announcements: "Announcements"');
    expect(i18nSource).toContain('announcements: "घोषणा"');
    expect(i18nSource).toContain('announcements: "घोषणाएं"');
  });

  it("seeds 3 announcements and persists newly published announcements in localStorage", async () => {
    const { store, dispatched } = installMockWindow();

    const seeded = await apiClient.listAnnouncements({ role: "member", locale: "en" });
    expect(seeded).toHaveLength(SEEDED_ANNOUNCEMENTS.length);
    expect(seeded.map((a) => a.category)).toEqual([
      "new_order",
      "payment_received",
      "meeting_details",
    ]);

    const created = await apiClient.createAnnouncement(
      {
        category: "billing_status",
        title: "Invoice #INV-101 Approved by Buyer",
        message: "Payment clearance is expected by Friday evening.",
        orderId: "10000000-0000-4000-8000-000000000101",
        orderCode: "ORD-2026-101",
      },
      { role: "leader", locale: "en", authorName: "Manglatai" }
    );

    expect(created.title).toBe("Invoice #INV-101 Approved by Buyer");
    expect(created.orderCode).toBe("ORD-2026-101");
    expect(store.has(ANNOUNCEMENTS_STORAGE_KEY)).toBe(true);
    expect(dispatched).toContain(ANNOUNCEMENTS_CHANGED_EVENT);

    const updatedFeed = readMockAnnouncements();
    expect(updatedFeed[0].id).toBe(created.id);
    expect(updatedFeed).toHaveLength(SEEDED_ANNOUNCEMENTS.length + 1);
  });

  it("tracks top banner dismissal per role/session and pops back up when a new announcement is posted", async () => {
    const { store } = installMockWindow();

    const initialList = readMockAnnouncements();
    const initialLeaderDismissed = readDismissedAnnouncementIds("leader", "Manglatai");
    expect(initialLeaderDismissed).toEqual([]);

    const leaderBanner = getLatestUnseenAnnouncement(initialList, initialLeaderDismissed);
    expect(leaderBanner?.id).toBe(SEEDED_ANNOUNCEMENTS[0].id);

    // Dismiss all current unseen announcements as leader
    const unseenAsLeader = getUnseenAnnouncements(initialList, initialLeaderDismissed);
    const nextLeaderDismissed = dismissAnnouncementsForUser(
      unseenAsLeader.map((a) => a.id),
      "leader",
      "Manglatai"
    );
    expect(store.has(DISMISSED_ANNOUNCEMENTS_STORAGE_KEY)).toBe(true);
    expect(getLatestUnseenAnnouncement(initialList, nextLeaderDismissed)).toBeNull();

    // Switching to member or checker still shows the unseen banner for their role
    const memberDismissed = readDismissedAnnouncementIds("member", "Sunita");
    expect(getLatestUnseenAnnouncement(initialList, memberDismissed)?.id).toBe(
      SEEDED_ANNOUNCEMENTS[0].id
    );

    // Publishing a new announcement immediately triggers a new unseen banner even for leader
    const newer = await apiClient.createAnnouncement(
      {
        category: "meeting_details",
        title: "Urgent Dispatch Check Tomorrow 9 AM",
        message: "Please assemble at the hall with stitched tote bundles.",
      },
      { role: "leader", locale: "en", authorName: "Manglatai" }
    );
    const afterPublishList = readMockAnnouncements();
    const afterLeaderBanner = getLatestUnseenAnnouncement(
      afterPublishList,
      readDismissedAnnouncementIds("leader", "Manglatai")
    );
    expect(afterLeaderBanner?.id).toBe(newer.id);

    await apiClient.resetDemoData({ role: "leader", locale: "en" });
    expect(store.has(ANNOUNCEMENTS_STORAGE_KEY)).toBe(false);
    expect(store.has(DISMISSED_ANNOUNCEMENTS_STORAGE_KEY)).toBe(false);
  });

  it("provides localized copy, TTS read-back, and AppShell top popup banner wiring", () => {
    expect(ANNOUNCEMENT_CATEGORIES).toEqual([
      "new_order",
      "billing_status",
      "payment_received",
      "meeting_details",
      "general",
    ]);

    for (const locale of ["en", "mr", "hi"] as const) {
      const copy = ANNOUNCEMENTS_COPY[locale];
      expect(copy.title.length).toBeGreaterThan(0);
      expect(copy.publishButton.length).toBeGreaterThan(0);
      expect(copy.bannerViewAll.length).toBeGreaterThan(0);
      for (const cat of ANNOUNCEMENT_CATEGORIES) {
        expect(copy.categories[cat].length).toBeGreaterThan(0);
      }
      const sentence = buildAnnouncementReadbackSentence(
        SEEDED_ANNOUNCEMENTS[0],
        locale
      );
      expect(sentence).toContain(SEEDED_ANNOUNCEMENTS[0].title);
      expect(sentence).toContain("ORD-2026-103");
    }

    const appShellSource = fs.readFileSync(
      path.resolve(__dirname, "../../components/layout/AppShell.tsx"),
      "utf-8"
    );
    expect(appShellSource).toContain('data-testid="announcement-popup-banner"');
    expect(appShellSource).toContain('data-testid="dismiss-announcement-banner-btn"');
    expect(appShellSource).toContain('href="/announcements"');
    expect(appShellSource).toContain("lg:flex-nowrap");
    expect(appShellSource).toContain("!hideWorkspaceChrome && isSignedInSession && latestUnseenAnnouncement");

    const announcementsPageSource = fs.readFileSync(
      path.resolve(__dirname, "../../app/announcements/page.tsx"),
      "utf-8"
    );
    expect(announcementsPageSource).not.toContain("mark-all-announcements-read-btn");
    expect(announcementsPageSource).not.toContain("Mark All Read");
    expect(announcementsPageSource).toContain("useTranslatedTextLookup");
    expect(appShellSource).toContain("txAnn(latestUnseenAnnouncement.title)");

    for (const loc of ["mr", "hi", "kn"] as const) {
      for (const seeded of SEEDED_ANNOUNCEMENTS) {
        const tTitle = resolveStaticTranslation(seeded.title, loc);
        const tMsg = resolveStaticTranslation(seeded.message, loc);
        const tAuthor = resolveStaticTranslation(seeded.createdBy ?? "", loc);
        expect(tTitle && tTitle !== seeded.title).toBe(true);
        expect(tMsg && tMsg !== seeded.message).toBe(true);
        expect(tAuthor && tAuthor !== seeded.createdBy).toBe(true);
      }
    }
  });
});
