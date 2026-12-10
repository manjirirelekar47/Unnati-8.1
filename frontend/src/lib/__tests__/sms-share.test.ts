import { describe, expect, it } from "vitest";
import type { Locale } from "../i18n";
import {
  buildBuyerLinkSmsText,
  buildMemberPayoutSmsText,
  buildQuorumReminderSmsText,
  buildQuoteSmsText,
  buildReworkSmsText,
  buildSlipSmsText,
  buildSmsUri,
  buildTaskAssignmentSmsText,
  normalizeIndianPhoneForSms,
  resolveMemberPhone,
  stripMarkdownForSms,
} from "../sms-share";
import {
  ORDERS_PAGE_COPY,
  SHARE_SLIP_MODAL_COPY,
  SMS_SHARE_COPY,
} from "../workspace-pages-i18n";

const LOCALES: Locale[] = ["en", "mr", "hi"];
const HAS_DEVANAGARI = /[\u0900-\u097F]/;

describe("SMS share formatting, phone normalization, and sms: URIs", () => {
  it("normalizes Indian mobile numbers cleanly and handles blank or invalid values", () => {
    expect(normalizeIndianPhoneForSms("9823011001")).toBe("+919823011001");
    expect(normalizeIndianPhoneForSms("098230 11001")).toBe("+919823011001");
    expect(normalizeIndianPhoneForSms("+91-98230-11001")).toBe("+919823011001");
    expect(normalizeIndianPhoneForSms("९८२३०११००१")).toBe("+919823011001");
    expect(normalizeIndianPhoneForSms("12345")).toBe("");
    expect(normalizeIndianPhoneForSms("")).toBe("");
    expect(normalizeIndianPhoneForSms(null)).toBe("");
  });

  it("resolves demo phone numbers from explicit phone, member ID, or member name", () => {
    expect(resolveMemberPhone("m-01", "Mangalatai Shinde", "9876543210")).toBe(
      "+919876543210"
    );
    expect(resolveMemberPhone("m-01", "Unknown")).toBe("+919823011001");
    expect(resolveMemberPhone(null, "Sunita Deshmukh")).toBe("+919823011221");
    expect(resolveMemberPhone(null, "Nonexistent Member")).toBe("");
  });

  it("strips Markdown formatting so basic phones receive clean plain text", () => {
    const raw =
      "## **UNNATI Quote**\n*Total:* `₹17,000.00`\n__Reply__ **YES** or **NO**";
    const cleaned = stripMarkdownForSms(raw);
    expect(cleaned).not.toContain("**");
    expect(cleaned).not.toContain("##");
    expect(cleaned).not.toContain("`");
    expect(cleaned).not.toContain("__");
    expect(cleaned).toContain("UNNATI Quote");
    expect(cleaned).toContain("Reply YES or NO");
  });

  it("builds addressed sms:<phone>?body=... and broadcast sms:?body=... URIs", () => {
    const addressed = buildSmsUri("**Hello** Sunita", "9823011002");
    expect(addressed.startsWith("sms:+919823011002?body=")).toBe(true);
    expect(decodeURIComponent(addressed.split("?body=")[1])).toBe("Hello Sunita");

    const broadcast = buildSmsUri("Group quorum reminder", "");
    expect(broadcast.startsWith("sms:?body=")).toBe(true);
    expect(decodeURIComponent(broadcast.split("?body=")[1])).toBe(
      "Group quorum reminder"
    );
  });

  it("formats quote, buyer link, task, quorum, payout, and rework SMS in en, mr, and hi without Markdown", () => {
    for (const locale of LOCALES) {
      const quote = buildQuoteSmsText(
        {
          orderCode: "ORD-2026-101",
          title: "Handloom Cotton Tote Sets",
          buyerName: "Kala Gram",
          quantitySummary: "100 sets",
          totalAmountInr: "₹20,400.00",
          dueDate: "20 Dec 2026",
        },
        locale
      );
      expect(quote).toContain("ORD-2026-101");
      expect(quote).toContain("₹20,400.00");
      expect(quote).toContain("YES");
      expect(quote).toContain("NO");
      expect(quote).not.toContain("YES 1");
      expect(quote).not.toContain("NO 2");
      expect(quote).not.toContain("**");

      const linkSms = buildBuyerLinkSmsText(
        {
          orderCode: "ORD-2026-101",
          title: "Handloom Cotton Tote Sets",
          buyerName: "Kala Gram",
          url: "http://localhost:3000/buyer/ord-101",
        },
        locale
      );
      expect(linkSms).toContain("http://localhost:3000/buyer/ord-101");
      expect(linkSms).not.toContain("#");

      const taskSms = buildTaskAssignmentSmsText(
        {
          memberName: "Sunita Deshmukh",
          orderTitle: "Handloom Cotton Tote Sets",
          taskName: "Stitching",
          quantity: 40,
          unitLabel: "sets",
          dueDate: "2026-12-20",
        },
        locale
      );
      expect(taskSms).toContain("Sunita Deshmukh");
      expect(taskSms).toContain("40");

      const quorumSms = buildQuorumReminderSmsText(
        {
          proposalTitle: "Suggested Quote",
          summary: "Group profit ₹3,400.00",
          deadline: "18 Dec 2026",
          yesCount: 2,
          requiredApprovals: 3,
        },
        locale
      );
      expect(quorumSms).toContain("2/3");
      expect(quorumSms).toContain("YES");
      expect(quorumSms).toContain("NO");
      expect(quorumSms).not.toContain("YES 1");
      expect(quorumSms).not.toContain("NO 2");

      const payoutSms = buildMemberPayoutSmsText(
        {
          memberName: "Kavita Shinde",
          orderTitle: "Cotton Tote Sets",
          acceptedUnits: 38,
          unitLabel: "sets",
          pieceRateInr: "₹70.00",
          netPayoutInr: "₹2,660.00",
          statusLabel: "Approved",
        },
        locale
      );
      expect(payoutSms).toContain("Kavita Shinde");
      expect(payoutSms).toContain("38");
      expect(payoutSms).toContain("₹2,660.00");

      const reworkSms = buildReworkSmsText(
        {
          memberName: "Mangalatai Shinde",
          orderTitle: "Cotton Tote Sets",
          reworkQuantity: 4,
          unitLabel: "sets",
          defectNote: "Loose stitch",
        },
        locale
      );
      expect(reworkSms).toContain("Mangalatai Shinde");
      expect(reworkSms).toContain("4");
      expect(reworkSms).toContain("Loose stitch");

      if (locale === "mr" || locale === "hi") {
        expect(HAS_DEVANAGARI.test(quote)).toBe(true);
        expect(HAS_DEVANAGARI.test(linkSms)).toBe(true);
        expect(HAS_DEVANAGARI.test(taskSms)).toBe(true);
        expect(HAS_DEVANAGARI.test(quorumSms)).toBe(true);
        expect(HAS_DEVANAGARI.test(payoutSms)).toBe(true);
        expect(HAS_DEVANAGARI.test(reworkSms)).toBe(true);
      }

      expect(SMS_SHARE_COPY[locale].sendPaySms.length).toBeGreaterThan(3);
      expect(SHARE_SLIP_MODAL_COPY[locale].sms).toBe("SMS");
      expect(SHARE_SLIP_MODAL_COPY[locale].quoteHeading).not.toContain("(WhatsApp / PDF)");
      expect(SHARE_SLIP_MODAL_COPY[locale].payoutHeading).not.toContain("(WhatsApp / PDF)");
      expect(ORDERS_PAGE_COPY[locale].details.openBuyerPortal.length).toBeGreaterThan(3);
      expect(ORDERS_PAGE_COPY[locale].details.sendLinkViaSms.length).toBeGreaterThan(3);
      expect(ORDERS_PAGE_COPY[locale].details.copyBuyerLink.length).toBeGreaterThan(3);
    }
  });

  it("formats ShareSlipData objects cleanly for both quote and payout slips", () => {
    const payoutSlipSms = buildSlipSmsText(
      {
        kind: "payout",
        orderTitle: "Cotton Tote Sets",
        memberId: "m-01",
        memberName: "Mangalatai Shinde",
        taskName: "Stitching",
        acceptedUnits: 40,
        reworkUnits: 2,
        unitLabel: "sets",
        pieceRateInr: "₹70.00",
        grossAmountInr: "₹2,800.00",
        deductionsInr: "₹0.00",
        netPayoutInr: "₹2,800.00",
        stageLabel: "Quorum Approved",
        explanation: "40 accepted units",
        qualityPassed: true,
        buyerPaid: true,
        quorumApproved: true,
      },
      { paymentRef: "UTR123456", locale: "en" }
    );
    expect(payoutSlipSms).toContain("Mangalatai Shinde");
    expect(payoutSlipSms).toContain("₹2,800.00");
    expect(payoutSlipSms).toContain("Ref: UTR123456");
  });
});
