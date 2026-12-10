import { expect, test, type Page } from "@playwright/test";

async function signInAsLeader(page: Page) {
  await page.goto("/login");
  await page.locator('button[type="submit"]').click();
  await page.waitForURL((url) => url.pathname === "/");
}

test.describe("UNNATI Golden Path — Costing, Allocation & Offline Queue", () => {
  test("computes golden costing numbers, flags low-margin buyer offer, and saves snapshot", async ({
    page,
  }) => {
    await signInAsLeader(page);
    await page.goto("/costing");

    await expect(page.getByTestId("total-cost-value")).toContainText("17,000.00");
    await expect(page.getByTestId("recommended-price-value")).toContainText("20,400.00");
    await expect(page.getByTestId("expected-profit-value")).toContainText("3,400.00");

    // Golden buyer offer 19000.00 triggers low-margin warning
    await expect(page.getByTestId("buyer-offer-alert")).toContainText("Low-margin warning");

    // Minimum-wage floor check passes at 500/day vs 480/day floor
    await expect(page.getByTestId("wage-floor-card")).toContainText("MH-MWA-2026-GARMENT-Z2");

    // Simulate offline mode, save snapshot, and verify Saved offline badge appears
    await page.getByTestId("toggle-offline-btn").click();
    await page.getByTestId("save-snapshot-btn").click();
    await expect(page.getByTestId("saved-offline-badge")).toContainText("Saved offline (1)");

    // Come back online and sync queue
    await page.getByTestId("toggle-offline-btn").click();
    await page.getByTestId("sync-queue-btn").click();
    await expect(page.getByTestId("saved-offline-badge")).toHaveCount(0);
  });

  test("reviews fair work allocation, edits quantity with audit log, and publishes cards", async ({
    page,
  }) => {
    await signInAsLeader(page);
    await page.goto("/allocation");

    await expect(page.getByTestId("allocated-total-badge")).toContainText("100 / 100 units");

    // Edit Mangalatai's assigned quantity and check audit log records the change
    const qtyInput = page.locator("#qty-m-01");
    await qtyInput.fill("12");
    await expect(page.getByText("Leader adjusted quantity")).toBeVisible();

    await page.getByTestId("approve-allocation-btn").click();
    await expect(page.getByTestId("allocation-status-banner")).toContainText("Published");
  });
});
