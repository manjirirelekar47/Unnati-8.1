import { describe, expect, it } from "vitest";
import { presentAgentEvent } from "../agent-events-i18n";
import type { Locale } from "../i18n";
import { MOCK_AGENT_EVENTS, MOCK_PAYOUTS, MOCK_PROPOSALS } from "../mock-data";
import { buildWhatsAppSummaryText } from "../share-slip";
import {
  localizeCategoryLabel,
  localizePayoutExplanation,
  localizeProposalContent,
  localizeUnitLabel,
  ORDERS_PAGE_COPY,
  PAYOUTS_PAGE_COPY,
  PROPOSALS_PAGE_COPY,
  SHARE_SLIP_MODAL_COPY,
} from "../workspace-pages-i18n";

const LOCALES: Locale[] = ["en", "mr", "hi"];
const HAS_DEVANAGARI = /[\u0900-\u097F]/;

describe("Multilingual completeness across Orders, Proposals, Payouts & Agents", () => {
  it("provides full dictionaries for en, mr, and hi without leaking English in mr/hi", () => {
    for (const locale of LOCALES) {
      const ordersCopy = ORDERS_PAGE_COPY[locale];
      const proposalsCopy = PROPOSALS_PAGE_COPY[locale];
      const payoutsCopy = PAYOUTS_PAGE_COPY[locale];
      const slipCopy = SHARE_SLIP_MODAL_COPY[locale];

      expect(ordersCopy.pageTitle.length).toBeGreaterThan(0);
      expect(proposalsCopy.pageTitle.length).toBeGreaterThan(0);
      expect(payoutsCopy.pageTitle.length).toBeGreaterThan(0);
      expect(slipCopy.quoteHeading.length).toBeGreaterThan(0);

      if (locale === "mr" || locale === "hi") {
        expect(HAS_DEVANAGARI.test(ordersCopy.pageTitle)).toBe(true);
        expect(HAS_DEVANAGARI.test(ordersCopy.statusLabels.in_progress)).toBe(true);
        expect(HAS_DEVANAGARI.test(proposalsCopy.pageTitle)).toBe(true);
        expect(HAS_DEVANAGARI.test(proposalsCopy.statusLabels.pending)).toBe(true);
        expect(HAS_DEVANAGARI.test(payoutsCopy.pageTitle)).toBe(true);
        expect(HAS_DEVANAGARI.test(payoutsCopy.steps[0].title)).toBe(true);
        expect(HAS_DEVANAGARI.test(slipCopy.quoteBadge)).toBe(true);
      } else {
        expect(HAS_DEVANAGARI.test(ordersCopy.pageTitle)).toBe(false);
        expect(HAS_DEVANAGARI.test(proposalsCopy.pageTitle)).toBe(false);
        expect(HAS_DEVANAGARI.test(payoutsCopy.pageTitle)).toBe(false);
      }
    }
  });

  it("localizes categories, units, proposals, and payout explanations for mr and hi", () => {
    const sampleItem = MOCK_PAYOUTS["10000000-0000-4000-8000-000000000101"].items[0];
    const sampleProposal = MOCK_PROPOSALS[0];

    expect(localizeCategoryLabel("Food products", "mr")).toBe("खाद्यपदार्थ");
    expect(localizeCategoryLabel("Food products", "hi")).toBe("खाद्य उत्पाद");
    expect(localizeUnitLabel("jars", "mr")).toBe("बरण्या");
    expect(localizeUnitLabel("sets", "hi")).toBe("सेट");

    const mrProposal = localizeProposalContent(sampleProposal, "mr");
    const hiProposal = localizeProposalContent(sampleProposal, "hi");
    expect(HAS_DEVANAGARI.test(mrProposal.title)).toBe(true);
    expect(HAS_DEVANAGARI.test(hiProposal.title)).toBe(true);

    const mrExpl = localizePayoutExplanation(sampleItem, "सेट", "mr");
    const hiExpl = localizePayoutExplanation(sampleItem, "सेट", "hi");
    expect(HAS_DEVANAGARI.test(mrExpl)).toBe(true);
    expect(HAS_DEVANAGARI.test(hiExpl)).toBe(true);
    expect(mrExpl).toContain("35");
    expect(hiExpl).toContain("35");
  });

  it("translates all seeded agent events in Marathi and Hindi without falling back to English", () => {
    for (const evt of MOCK_AGENT_EVENTS) {
      const mrEvt = presentAgentEvent(evt, "mr");
      const hiEvt = presentAgentEvent(evt, "hi");
      const enEvt = presentAgentEvent(evt, "en");

      expect(HAS_DEVANAGARI.test(mrEvt.title)).toBe(true);
      expect(HAS_DEVANAGARI.test(mrEvt.explanation)).toBe(true);
      expect(HAS_DEVANAGARI.test(hiEvt.title)).toBe(true);
      expect(HAS_DEVANAGARI.test(hiEvt.explanation)).toBe(true);
      expect(HAS_DEVANAGARI.test(enEvt.title)).toBe(false);
      expect(HAS_DEVANAGARI.test(enEvt.explanation)).toBe(false);
    }
  });

  it("generates localized WhatsApp share summaries for mr and hi", () => {
    const mrText = buildWhatsAppSummaryText(
      {
        kind: "quote",
        orderCode: "ORD-2026-041",
        title: "Mango Pickle",
        quantitySummary: "120 बरण्या",
        totalAmountInr: "₹26,400.00",
        lines: [{ label: "Mango Pickle", value: "120 बरण्या" }],
      },
      { locale: "mr" }
    );
    expect(mrText).toContain("उन्नती खरेदीदार दरपत्रक");

    const hiText = buildWhatsAppSummaryText(
      {
        kind: "quote",
        orderCode: "ORD-2026-041",
        title: "Mango Pickle",
        quantitySummary: "120 जार",
        totalAmountInr: "₹26,400.00",
        lines: [{ label: "Mango Pickle", value: "120 जार" }],
      },
      { locale: "hi" }
    );
    expect(hiText).toContain("उन्नति खरीदार कोटेशन");
  });
});
