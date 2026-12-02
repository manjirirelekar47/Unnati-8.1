# UNNATI End-to-End Tests (Playwright)

Covers:
1. `tests/golden-path.spec.ts` — Fair-Cost Calculator golden numbers (`₹17,000.00` cost, `₹20,400.00` quote, `₹19,000.00` low-margin alert), Wage-Floor guardrail (`MH-MWA-2026-GARMENT-Z2`), Offline queue (`Saved offline` badge + sync), and Fair Work Allocation review + audit log.
2. `tests/negative-paths.spec.ts` — Capacity shortfall & over-capacity edit blocking, below-cost offer protection, plus live-API checks for cross-group isolation, premature payout release, and silence-as-consent.

## Running locally

```bash
# Terminal 1: start frontend in mock mode
cd frontend
npm run dev

# Terminal 2: run Playwright from e2e/
cd e2e
npx playwright test --config=playwright.config.ts
```
