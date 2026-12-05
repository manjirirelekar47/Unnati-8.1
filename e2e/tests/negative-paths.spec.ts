import { expect, test, type Page } from "@playwright/test";

const API_URL = process.env.E2E_API_URL || "http://localhost:8000";

async function signInAsLeader(page: Page) {
  await page.goto("/login");
  await page.locator('button[type="submit"]').click();
  await page.waitForURL((url) => url.pathname === "/");
}

test.describe("UNNATI Five Negative Safety Paths", () => {
  test("1. Allocation blocks capacity overflow and shows shortfall alert", async ({ page }) => {
    await signInAsLeader(page);
    await page.goto("/allocation");

    // Demand 300 stitching units exceeds total skilled member capacity
    await page.locator("#alloc-qty").fill("300");
    await expect(page.getByTestId("allocation-shortfall-alert")).toContainText("Capacity Shortfall");
  });

  test("2. Leader manual over-capacity edit disables approval button safely", async ({ page }) => {
    await signInAsLeader(page);
    await page.goto("/allocation");

    // Set quantity above member's remaining capacity
    await page.locator("#qty-m-01").fill("99");
    await expect(page.getByText("Exceeds safe remaining capacity")).toBeVisible();
    await expect(page.getByTestId("approve-allocation-btn")).toBeDisabled();
  });

  test("3. Below-cost buyer offer triggers red loss alert on costing screen", async ({ page }) => {
    await signInAsLeader(page);
    await page.goto("/costing");

    await page.locator("#buyer-offer").fill("15000");
    await expect(page.getByTestId("buyer-offer-alert")).toContainText("Below cost!");
  });

  test("4. Cross-group access is rejected when live API is configured", async ({ request }) => {
    test.skip(!process.env.E2E_LIVE_API, "Runs when live FastAPI backend is running");
    const res = await request.get(`${API_URL}/api/orders/other-group-order`, {
      headers: { "X-Demo-Role": "member" },
    });
    expect([401, 403, 404]).toContain(res.status());
  });

  test("5. Payout before approval & silence-as-consent fail safely when live API is configured", async ({
    request,
  }) => {
    test.skip(!process.env.E2E_LIVE_API, "Runs when live FastAPI backend is running");
    const res = await request.post(
      `${API_URL}/api/orders/10000000-0000-4000-8000-000000000103/payouts/approve`,
      {
        headers: { "X-Demo-Role": "leader" },
      }
    );
    expect([400, 401, 403, 409, 422]).toContain(res.status());
  });
});
