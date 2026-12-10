import { describe, expect, it } from "vitest";
import { getAgentsPageCopy, presentAgentEvent } from "../agent-events-i18n";
import {
  clearDynamicTranslationCache,
  resolveStaticTranslation,
  translateTextsWithCache,
} from "../dynamic-translate";
import type { Locale } from "../i18n";
import { MOCK_AGENT_EVENTS, MOCK_PAYOUTS, MOCK_PROPOSALS } from "../mock-data";
import { buildWhatsAppSummaryText } from "../share-slip";
import {
  extractCostBreakdownPills,
  localizeBlockReason,
  localizeBuyerName,
  localizeCategoryLabel,
  localizeOrderTitle,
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

  it("cleans proposal scannability, pills, warnings, and INR formatting across locales", () => {
    const legacyDbProposal = {
      ...MOCK_PROPOSALS[1],
      id: "custom-db-proposal",
      title: "Golden Fair-Price Quote for Cotton Tote Sets (100 sets)",
      plainExplanation:
        "Suggested price ₹15750.00 keeps ₹3150.00 as collective surplus after fair labour.",
      warnings: [
        "Buyer offer (₹14500.00) is below recommended price (₹15750.00); margin drops.",
      ],
    };
    const cleaned = localizeProposalContent(legacyDbProposal, "en");
    expect(cleaned.title).not.toContain("Golden");
    expect(cleaned.plainExplanation).toBe(
      "Group profit: ₹3,150.00 after fair wages & costs"
    );
    expect(cleaned.warnings[0]).toBe(
      "Buyer offer is ₹1,250.00 below target — still covers cost, but lowers group profit."
    );

    const pills = extractCostBreakdownPills(MOCK_PROPOSALS[0].summary);
    expect(pills).toEqual([
      "Fabric ₹80.00/unit",
      "Labour ₹7,000.00",
      "Packaging ₹500.00",
      "Transport ₹500.00",
      "Overhead ₹1,000.00",
    ]);
  });

  it("replaces raw tool strings and formats INR in timeline events with collapsible toggle copy", () => {
    const rawToolEvent = presentAgentEvent(
      {
        id: "evt-raw-tool",
        agentName: "pricing",
        eventType: "tool_calculate_order_cost",
        stepTitle: "Tool calculate_order_cost",
        plainExplanation: "Tool calculate_order_cost completed with status succeeded.",
        status: "completed",
        timestamp: "2026-12-03T10:00:00Z",
        metadata: { tool_name: "calculate_order_cost", tool_status: "succeeded" },
      },
      "en"
    );
    expect(rawToolEvent.explanation).toBe(
      "Calculated material, labour, and fair-price totals."
    );
    expect(rawToolEvent.rawToolName).toBe("calculate_order_cost");

    const goldenEvt = presentAgentEvent(MOCK_AGENT_EVENTS[0], "en");
    expect(goldenEvt.explanation).toContain("₹17,000.00");
    expect(goldenEvt.explanation).toContain("₹20,400.00");

    for (const locale of LOCALES) {
      const agentsCopy = getAgentsPageCopy(locale);
      expect(agentsCopy.showTechnicalDetails.length).toBeGreaterThan(0);
      expect(agentsCopy.hideTechnicalDetails.length).toBeGreaterThan(0);
    }
  });

  it("translates seeded order titles, buyers, checklists, and dynamic readiness blocker counts", () => {
    expect(localizeOrderTitle("Hand-Painted Terracotta Planters", "mr")).toBe(
      "हाताने रंगवलेल्या टेराकोटा कुंड्या"
    );
    expect(localizeOrderTitle("Mango Pickle Jars & Spice Blends", "hi")).toBe(
      "आम अचार जार और मसाले"
    );
    expect(localizeBuyerName("Kala Gram Craft Collective", "mr")).toBe(
      "कला ग्राम हस्तकला समूह"
    );
    expect(localizeBuyerName("District Craft Emporium", "hi")).toBe(
      "जिला हस्तशिल्प एम्पोरियम"
    );

    const mrShort = localizeBlockReason(
      "Accepted quantity (0/90) is short of target",
      "mr"
    );
    const hiShort = localizeBlockReason(
      "Accepted quantity (90/120) is short of target",
      "hi"
    );
    expect(mrShort).toContain("0/90");
    expect(HAS_DEVANAGARI.test(mrShort)).toBe(true);
    expect(hiShort).toContain("90/120");
    expect(HAS_DEVANAGARI.test(hiShort)).toBe(true);

    expect(
      HAS_DEVANAGARI.test(
        localizeBlockReason("Awaiting SHG member quorum approval", "mr")
      )
    ).toBe(true);
    expect(
      HAS_DEVANAGARI.test(
        localizeBlockReason("6 units awaiting rework re-inspection", "hi")
      )
    ).toBe(true);
  });

  it("caches dynamic user-entered order/buyer translations and avoids repeat API calls", async () => {
    clearDynamicTranslationCache();

    expect(resolveStaticTranslation("Handloom Cotton Tote Sets", "mr")).toBe(
      "हातमाग कॉटन टोट बॅग सेट्स"
    );
    expect(resolveStaticTranslation("Sunita Spices & Condiments", "mr")).toBeNull();

    const calls: string[][] = [];
    const requester = async (items: string[]) => {
      calls.push(items);
      return {
        "Sunita Spices & Condiments": "सुनीता स्पाइसेस अँड कॉन्डिमंट्स",
        "Turmeric Gift Boxes": "हळदीचे भेट बॉक्स",
      };
    };

    const first = await translateTextsWithCache(
      [
        "Handloom Cotton Tote Sets",
        "Sunita Spices & Condiments",
        "Turmeric Gift Boxes",
      ],
      "mr",
      requester
    );

    expect(calls).toHaveLength(1);
    expect(calls[0]).toEqual([
      "Sunita Spices & Condiments",
      "Turmeric Gift Boxes",
    ]);
    expect(first["Handloom Cotton Tote Sets"]).toBe("हातमाग कॉटन टोट बॅग सेट्स");
    expect(first["Sunita Spices & Condiments"]).toBe("सुनीता स्पाइसेस अँड कॉन्डिमंट्स");

    const second = await translateTextsWithCache(
      ["Sunita Spices & Condiments", "Turmeric Gift Boxes"],
      "mr",
      requester
    );
    expect(calls).toHaveLength(1);
    expect(second["Turmeric Gift Boxes"]).toBe("हळदीचे भेट बॉक्स");

    for (const locale of LOCALES) {
      expect(ORDERS_PAGE_COPY[locale].details.openQualityInspection.length).toBeGreaterThan(3);
      expect(PAYOUTS_PAGE_COPY[locale].yourPayoutBadge.length).toBeGreaterThan(3);
    }
  });
});
