import { describe, expect, it } from "vitest";
import { extractVisibleMainText } from "../read-aloud-dom";
import {
  READ_ALOUD_HEADER_COPY,
  buildAgentsReadAloudSummary,
  buildAllocationReadAloudSummary,
  buildCostingReadAloudSummary,
  buildHomeReadAloudSummary,
  buildLoginReadAloudSummary,
  buildOrdersReadAloudSummary,
  buildPayoutsReadAloudSummary,
  buildProfileReadAloudSummary,
  buildProposalsReadAloudSummary,
} from "../read-aloud-summaries";
import { calculateCostEstimate, GOLDEN_COST_PRESET } from "../engines";
import { stripTextForSpeech } from "../tts";

describe("Global Read Aloud Voice System (Zero-Hardcoding + DOM Fallback)", () => {
  it("provides localized Header Read Aloud button labels in EN, MR, and HI", () => {
    expect(READ_ALOUD_HEADER_COPY.en.idleLabel).toBe("Read Aloud");
    expect(READ_ALOUD_HEADER_COPY.en.loadingLabel).toBe("Preparing...");
    expect(READ_ALOUD_HEADER_COPY.en.playingLabel).toBe("Stop");

    expect(READ_ALOUD_HEADER_COPY.mr.idleLabel).toBe("मोठ्याने वाचा");
    expect(READ_ALOUD_HEADER_COPY.mr.loadingLabel).toBe("तयार होत आहे...");
    expect(READ_ALOUD_HEADER_COPY.mr.playingLabel).toBe("थांबवा");

    expect(READ_ALOUD_HEADER_COPY.hi.idleLabel).toBe("सुनें");
    expect(READ_ALOUD_HEADER_COPY.hi.loadingLabel).toBe("तैयार हो रहा है...");
    expect(READ_ALOUD_HEADER_COPY.hi.playingLabel).toBe("रोकें");
  });

  it("generates zero-hardcoding empty-workspace summaries using the live SHG name across all 3 languages", () => {
    for (const locale of ["en", "mr", "hi"] as const) {
      const homeText = buildHomeReadAloudSummary({
        locale,
        groupName: "Krantijyoti Mahila SHG",
        role: "leader",
        ordersCount: 0,
        hasInviteCodes: true,
      });
      expect(homeText).toContain("Krantijyoti Mahila SHG");
      expect(homeText).not.toMatch(/Sakhi|Cotton Tote|Mango Pickle/i);

      const ordersEmpty = buildOrdersReadAloudSummary({
        locale,
        groupName: "Krantijyoti Mahila SHG",
        ordersCount: 0,
        selectedOrder: null,
        selectedOrderTitle: "",
        selectedBuyerName: "",
        checklistLabels: [],
      });
      expect(ordersEmpty).toContain("Krantijyoti Mahila SHG");
      expect(ordersEmpty).not.toMatch(/Sakhi|Cotton Tote|Terracotta/i);

      const proposalsEmpty = buildProposalsReadAloudSummary({
        locale,
        proposals: [],
      });
      expect(proposalsEmpty.length).toBeGreaterThan(20);
      expect(proposalsEmpty).not.toMatch(/Cotton Tote|Terracotta/i);
    }
  });

  it("interpolates live custom orders, costing inputs, and profile data dynamically without hardcoded demo figures", () => {
    const customCostResult = calculateCostEstimate({
      ...GOLDEN_COST_PRESET,
      orderName: "Bamboo Spice Baskets",
      orderQuantity: 45,
      labourTotal: 4500,
      buyerOffer: 9500,
    });

    const costingMr = buildCostingReadAloudSummary({
      locale: "mr",
      orderName: "Bamboo Spice Baskets",
      quantity: 45,
      result: customCostResult,
      buyerOffer: 9500,
    });
    expect(costingMr).toContain("Bamboo Spice Baskets");
    expect(costingMr).toContain("45");
    expect(costingMr).toContain(String(customCostResult.totalCost));
    expect(costingMr).not.toContain("17000");

    const profileHi = buildProfileReadAloudSummary({
      locale: "hi",
      profile: {
        user_id: "u1",
        group_id: "g1",
        role: "member",
        canonical_role: "member",
        display_name: "Meera Deshmukh",
        profile_completed: true,
        skills: [{ name: "craft", level: "expert", score: 100 }],
        daily_hours: 7,
        available_for_orders: true,
        shg_name: "Krantijyoti Mahila SHG",
        village_area: "Satara",
        does_production: true,
        inspection_specialties: [],
        invite_codes: {},
        updated_at: "2026-12-10T00:00:00Z",
      },
      roleTitle: "सदस्य प्रोफ़ाइल",
      selectedSkillLabels: ["शिल्प"],
      selectedHoursLabel: "6–8 घंटे",
      selectedSpecialtyLabels: [],
      availableForOrders: true,
      shgName: "Krantijyoti Mahila SHG",
      villageArea: "Satara",
      doesProduction: true,
    });
    expect(profileHi).toContain("Meera Deshmukh");
    expect(profileHi).toContain("शिल्प");
    expect(profileHi).toContain("6–8 घंटे");

    const loginEn = buildLoginReadAloudSummary({
      locale: "en",
      selectedRole: "checker",
      subMode: "invite",
    });
    expect(loginEn).toContain("Quality Checker");

    const allocEn = buildAllocationReadAloudSummary({
      locale: "en",
      orderTitle: "Bamboo Spice Baskets",
      requiredSkill: "craft",
      quantityRequired: 45,
      totalAllocated: 45,
      assignments: [{ memberName: "Meera Deshmukh", finalQty: 45 }],
      excludedCount: 1,
    });
    expect(allocEn).toContain("Meera Deshmukh 45");

    const payoutsEmpty = buildPayoutsReadAloudSummary({
      locale: "mr",
      orderTitle: "",
      summary: null,
      isMemberRole: false,
    });
    expect(payoutsEmpty).toContain("पेमेंट");

    const agentsEmpty = buildAgentsReadAloudSummary({
      locale: "hi",
      events: [],
      eventSummaries: [],
    });
    expect(agentsEmpty).toContain("एजेंट");
  });

  it("strips markdown, emojis, and currency symbols cleanly for speech synthesis", () => {
    expect(stripTextForSpeech("**Quote** ₹2,500.00 ✅", "en")).toBe(
      "Quote 2500 rupees"
    );
    expect(stripTextForSpeech("**नफा** ₹1,250.00 ✅", "mr")).toBe(
      "नफा १२५० रुपये"
    );
    expect(stripTextForSpeech("## कुल ₹3,400 🎉", "hi")).toBe("कुल 3400 रुपए");
  });

  it("extracts visible headings and paragraphs in live DOM fallback while skipping navbars and hidden elements", () => {
    const fakeMain = {
      nodeType: 1,
      tagName: "MAIN",
      getAttribute: () => null,
      hasAttribute: () => false,
      childNodes: [
        {
          nodeType: 1,
          tagName: "NAV",
          getAttribute: () => null,
          hasAttribute: () => false,
          textContent: "Ignored Nav Link",
          childNodes: [],
        },
        {
          nodeType: 1,
          tagName: "H1",
          getAttribute: () => null,
          hasAttribute: () => false,
          textContent: "Custom Cooperative Hub",
          childNodes: [],
        },
        {
          nodeType: 1,
          tagName: "P",
          getAttribute: (name: string) =>
            name === "aria-hidden" ? "true" : null,
          hasAttribute: () => false,
          textContent: "Hidden screenreader noise",
          childNodes: [],
        },
        {
          nodeType: 1,
          tagName: "P",
          getAttribute: () => null,
          hasAttribute: () => false,
          textContent: "45 orders active with 98% quality rate.",
          childNodes: [],
        },
      ],
      textContent: "",
    } as unknown as ParentNode;

    const extracted = extractVisibleMainText(fakeMain);
    expect(extracted).toContain("Custom Cooperative Hub");
    expect(extracted).toContain("45 orders active with 98% quality rate.");
    expect(extracted).not.toContain("Ignored Nav Link");
    expect(extracted).not.toContain("Hidden screenreader noise");
  });
});
