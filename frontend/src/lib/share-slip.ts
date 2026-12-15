import type { Locale } from "./i18n";

export interface QuoteSlipLine {
  label: string;
  value: string;
}

export interface QuoteSlipData {
  kind: "quote";
  orderCode?: string;
  title: string;
  buyerName?: string;
  shgName?: string;
  categoryLabel?: string;
  dueDate?: string;
  quantitySummary: string;
  totalAmountInr: string;
  perUnitInr?: string;
  lines: QuoteSlipLine[];
  footerNote?: string;
  defaultUpiId?: string;
  defaultUpiRef?: string;
}

export interface PayoutSlipData {
  kind: "payout";
  orderTitle: string;
  orderCode?: string;
  memberId?: string;
  memberName: string;
  memberPhone?: string;
  taskName: string;
  acceptedUnits: number;
  reworkUnits: number;
  unitLabel: string;
  pieceRateInr: string;
  grossAmountInr: string;
  bonusInr?: string;
  deductionsInr: string;
  netPayoutInr: string;
  stageLabel: string;
  explanation: string;
  qualityPassed: boolean;
  buyerPaid: boolean;
  quorumApproved: boolean;
  defaultUpiId?: string;
  defaultUpiRef?: string;
}

export type ShareSlipData = QuoteSlipData | PayoutSlipData;

export function buildUpiUri(params: {
  upiId: string;
  payeeName: string;
  amount: string | number;
  note?: string;
}): string {
  const pa = params.upiId.trim();
  if (!pa) return "";
  const pn = encodeURIComponent(params.payeeName.trim() || "UNNATI SHG");
  const numericAmount = Number(String(params.amount).replace(/,/g, ""));
  const am =
    Number.isFinite(numericAmount) && numericAmount > 0
      ? numericAmount.toFixed(2)
      : "";
  const tn = encodeURIComponent((params.note || "UNNATI Order Payment").slice(0, 80));
  const query = [
    `pa=${encodeURIComponent(pa)}`,
    `pn=${pn}`,
    am ? `am=${am}` : "",
    "cu=INR",
    `tn=${tn}`,
  ]
    .filter(Boolean)
    .join("&");
  return `upi://pay?${query}`;
}

const WHATSAPP_LABELS: Record<
  Locale,
  {
    quoteCodePrefix: string;
    quoteTitle: string;
    order: string;
    buyer: string;
    group: string;
    defaultShg: string;
    qty: string;
    due: string;
    breakdown: string;
    quotedTotal: string;
    perUnit: string;
    note: string;
    upiId: string;
    payRef: string;
    payViaUpi: string;
    quoteFooter: string;
    payoutTitle: string;
    member: string;
    task: string;
    accepted: string;
    grossEarnings: string;
    bonus: string;
    deductions: string;
    reworkPending: string;
    netPayout: string;
    status: string;
    explanation: string;
    memberUpiId: string;
    utrRef: string;
    qualityPassed: string;
    qualityPending: string;
    buyerPaid: string;
    awaitingBuyer: string;
    groupApproved: string;
    awaitingGroup: string;
    payoutFooter: string;
  }
> = {
  en: {
    quoteCodePrefix: "UNNATI Buyer Quote",
    quoteTitle: "UNNATI Fair-Cost Buyer Quote",
    order: "Order",
    buyer: "Buyer",
    group: "Group",
    defaultShg: "UNNATI Women's SHG",
    qty: "Quantity",
    due: "Target Due",
    breakdown: "Breakdown:",
    quotedTotal: "Quoted Total",
    perUnit: "unit",
    note: "Note",
    upiId: "UPI ID",
    payRef: "Payment Ref",
    payViaUpi: "Pay via UPI",
    quoteFooter: "Generated with UNNATI — Transparent SHG Bulk Orders",
    payoutTitle: "UNNATI Member Payout Slip",
    member: "Member",
    task: "Task",
    accepted: "Accepted",
    grossEarnings: "Gross Piece Earnings",
    bonus: "Bonus",
    deductions: "Deductions",
    reworkPending: "Rework Pending",
    netPayout: "Net Payout",
    status: "Status",
    explanation: "Explanation",
    memberUpiId: "Member UPI ID",
    utrRef: "UTR / Payment Ref",
    qualityPassed: "Quality Passed",
    qualityPending: "Quality Pending",
    buyerPaid: "Buyer Paid",
    awaitingBuyer: "Awaiting Buyer Payment",
    groupApproved: "Group Approved",
    awaitingGroup: "Awaiting Group Approval",
    payoutFooter: "Generated with UNNATI — Human Approval at Every Money Decision",
  },
  mr: {
    quoteCodePrefix: "उन्नती खरेदीदार दरपत्रक",
    quoteTitle: "उन्नती योग्य-खर्च दरपत्रक",
    order: "ऑर्डर",
    buyer: "खरेदीदार",
    group: "बचत गट",
    defaultShg: "उन्नती महिला बचत गट",
    qty: "प्रमाण",
    due: "अंतिम तारीख",
    breakdown: "तपशील:",
    quotedTotal: "एकूण देऊ केलेली किंमत",
    perUnit: "नग",
    note: "टीप",
    upiId: "UPI आयडी",
    payRef: "पेमेंट संदर्भ",
    payViaUpi: "UPI ने पेमेंट करा",
    quoteFooter: "उन्नती — पारदर्शक महिला बचत गट ऑर्डर मंच",
    payoutTitle: "उन्नती सदस्य मोबदला पावती",
    member: "सदस्य",
    task: "काम",
    accepted: "मंजूर नग",
    grossEarnings: "एकूण मजुरी",
    bonus: "बोनस",
    deductions: "कपात",
    reworkPending: "दुरुस्ती बाकी",
    netPayout: "निव्वळ मोबदला",
    status: "स्थिती",
    explanation: "स्पष्टीकरण",
    memberUpiId: "सदस्य UPI आयडी",
    utrRef: "UTR / पेमेंट संदर्भ",
    qualityPassed: "गुणवत्ता पास",
    qualityPending: "गुणवत्ता प्रलंबित",
    buyerPaid: "खरेदीदार पेमेंट झाले",
    awaitingBuyer: "खरेदीदार पेमेंट बाकी",
    groupApproved: "गट मंजूर",
    awaitingGroup: "गट मंजुरी बाकी",
    payoutFooter: "उन्नती — प्रत्येक आर्थिक निर्णयावर मानवी संमती",
  },
  hi: {
    quoteCodePrefix: "उन्नति खरीदार कोटेशन",
    quoteTitle: "उन्नति उचित-लागत कोटेशन",
    order: "ऑर्डर",
    buyer: "खरीदार",
    group: "समूह",
    defaultShg: "उन्नति महिला स्वयं सहायता समूह",
    qty: "मात्रा",
    due: "लक्ष्य तिथि",
    breakdown: "विवरण:",
    quotedTotal: "कुल कोट की गई कीमत",
    perUnit: "इकाई",
    note: "नोट",
    upiId: "UPI आईडी",
    payRef: "भुगतान संदर्भ",
    payViaUpi: "UPI से भुगतान करें",
    quoteFooter: "उन्नति — पारदर्शी महिला समूह थोक ऑर्डर मंच",
    payoutTitle: "उन्नति सदस्य भुगतान स्लिप",
    member: "सदस्य",
    task: "कार्य",
    accepted: "स्वीकृत",
    grossEarnings: "कुल कार्य आय",
    bonus: "बोनस",
    deductions: "कटौती",
    reworkPending: "सुधार बाकी",
    netPayout: "शुद्ध भुगतान",
    status: "स्थिति",
    explanation: "स्पष्टीकरण",
    memberUpiId: "सदस्य UPI आईडी",
    utrRef: "UTR / भुगतान संदर्भ",
    qualityPassed: "गुणवत्ता पास",
    qualityPending: "गुणवत्ता लंबित",
    buyerPaid: "खरीदार भुगतान प्राप्त",
    awaitingBuyer: "खरीदार भुगतान बाकी",
    groupApproved: "समूह स्वीकृत",
    awaitingGroup: "समूह मंजूरी बाकी",
    payoutFooter: "उन्नति — हर पैसे के फैसले पर मानवीय मंजूरी",
  },
  kn: {
    quoteCodePrefix: "ಉನ್ನತಿ ಖರೀದಿದಾರರ ದರಪಟ್ಟಿ",
    quoteTitle: "ಉನ್ನತಿ ನ್ಯಾಯಯುತ-ವೆಚ್ಚ ಖರೀದಿದಾರರ ದರಪಟ್ಟಿ",
    order: "ಆರ್ಡರ್",
    buyer: "ಖರೀದಿದಾರರು",
    group: "ಗುಂಪು",
    defaultShg: "ಉನ್ನತಿ ಮಹಿಳಾ ಸ್ವಸಹಾಯ ಸಂಘ",
    qty: "ಪ್ರಮಾಣ",
    due: "ಕೊನೆಯ ದಿನಾಂಕ",
    breakdown: "ವಿವರ:",
    quotedTotal: "ಒಟ್ಟು ನೀಡಿದ ದರ",
    perUnit: "ಘಟಕ",
    note: "ಟಿಪ್ಪಣಿ",
    upiId: "UPI ಐಡಿ",
    payRef: "ಪಾವತಿ ಉಲ್ಲೇಖ",
    payViaUpi: "UPI ಮೂಲಕ ಪಾವತಿಸಿ",
    quoteFooter: "ಉನ್ನತಿಯಿಂದ ರಚಿಸಲಾಗಿದೆ — ಪಾರದರ್ಶಕ ಸ್ವಸಹಾಯ ಸಂಘ ಬೃಹತ್ ಆರ್ಡರ್‌ಗಳು",
    payoutTitle: "ಉನ್ನತಿ ಸದಸ್ಯರ ಪಾವತಿ ಚೀಟಿ",
    member: "ಸದಸ್ಯರು",
    task: "ಕೆಲಸ",
    accepted: "ಅಂಗೀಕೃತ",
    grossEarnings: "ಒಟ್ಟು ಕೆಲಸದ ಗಳಿಕೆ",
    bonus: "ಬೋನಸ್",
    deductions: "ಕಡಿತಗಳು",
    reworkPending: "ದುರಸ್ತಿ ಬಾಕಿ",
    netPayout: "ನಿವ್ವಳ ಪಾವತಿ",
    status: "ಸ್ಥಿತಿ",
    explanation: "ವಿವರಣೆ",
    memberUpiId: "ಸದಸ್ಯರ UPI ಐಡಿ",
    utrRef: "UTR / ಪಾವತಿ ಉಲ್ಲೇಖ",
    qualityPassed: "ಗುಣಮಟ್ಟ ತೇರ್ಗಡೆ",
    qualityPending: "ಗುಣಮಟ್ಟ ಬಾಕಿ",
    buyerPaid: "ಖರೀದಿದಾರರು ಪಾವತಿಸಿದ್ದಾರೆ",
    awaitingBuyer: "ಖರೀದಿದಾರರ ಪಾವತಿ ಬಾಕಿ ಇದೆ",
    groupApproved: "ಗುಂಪು ಅನುಮೋದಿಸಿದೆ",
    awaitingGroup: "ಗುಂಪು ಅನುಮೋದನೆ ಬಾಕಿ ಇದೆ",
    payoutFooter: "ಉನ್ನತಿಯಿಂದ ರಚಿಸಲಾಗಿದೆ — ಪ್ರತಿ ಹಣಕಾಸಿನ ನಿರ್ಧಾರದಲ್ಲೂ ಮಾನವ ಅನುಮೋದನೆ",
  },
};

export function buildWhatsAppSummaryText(
  slip: ShareSlipData,
  options?: { upiId?: string; paymentRef?: string; locale?: Locale }
): string {
  const upiId = options?.upiId?.trim();
  const paymentRef = options?.paymentRef?.trim();
  const l = WHATSAPP_LABELS[options?.locale ?? "en"];

  if (slip.kind === "quote") {
    const header = slip.orderCode
      ? `*${l.quoteCodePrefix} · ${slip.orderCode}*`
      : `*${l.quoteTitle}*`;
    const rows = [
      header,
      `${l.order}: ${slip.title}`,
      slip.buyerName ? `${l.buyer}: ${slip.buyerName}` : "",
      `${l.group}: ${slip.shgName || l.defaultShg}`,
      `${l.qty}: ${slip.quantitySummary}`,
      slip.dueDate ? `${l.due}: ${slip.dueDate}` : "",
      "",
      `*${l.breakdown}*`,
      ...slip.lines.map((line) => `• ${line.label}: ${line.value}`),
      "",
      `*${l.quotedTotal}: ${slip.totalAmountInr}*${
        slip.perUnitInr ? ` (${slip.perUnitInr} / ${l.perUnit})` : ""
      }`,
      slip.footerNote ? `${l.note}: ${slip.footerNote}` : "",
      upiId ? `${l.upiId}: ${upiId}` : "",
      paymentRef ? `${l.payRef}: ${paymentRef}` : "",
      upiId
        ? `${l.payViaUpi}: ${buildUpiUri({
            upiId,
            payeeName: slip.shgName || "UNNATI SHG",
            amount: slip.totalAmountInr.replace(/[^\d.]/g, ""),
            note: slip.orderCode ? `Order ${slip.orderCode}` : slip.title,
          })}`
        : "",
      "",
      l.quoteFooter,
    ].filter((line, idx, arr) => !(line === "" && arr[idx - 1] === ""));
    return rows.join("\n").trim();
  }

  const statusTags = [
    slip.qualityPassed ? l.qualityPassed : l.qualityPending,
    slip.buyerPaid ? l.buyerPaid : l.awaitingBuyer,
    slip.quorumApproved ? l.groupApproved : l.awaitingGroup,
  ].join(" · ");

  const rows = [
    `*${l.payoutTitle}*`,
    `${l.order}: ${slip.orderTitle}${slip.orderCode ? ` (${slip.orderCode})` : ""}`,
    `${l.member}: ${slip.memberName}`,
    `${l.task}: ${slip.taskName}`,
    "",
    `• ${l.accepted}: ${slip.acceptedUnits} ${slip.unitLabel} × ${slip.pieceRateInr}`,
    `• ${l.grossEarnings}: ${slip.grossAmountInr}`,
    slip.bonusInr && slip.bonusInr !== "₹0.00" ? `• ${l.bonus}: ${slip.bonusInr}` : "",
    `• ${l.deductions}: ${slip.deductionsInr}`,
    slip.reworkUnits > 0 ? `• ${l.reworkPending}: ${slip.reworkUnits} ${slip.unitLabel}` : "",
    `*${l.netPayout}: ${slip.netPayoutInr}*`,
    "",
    `${l.status}: ${statusTags}`,
    `${l.explanation}: ${slip.explanation}`,
    upiId ? `${l.memberUpiId}: ${upiId}` : "",
    paymentRef ? `${l.utrRef}: ${paymentRef}` : "",
    "",
    l.payoutFooter,
  ].filter((line, idx, arr) => !(line === "" && arr[idx - 1] === ""));

  return rows.join("\n").trim();
}

export function getWhatsAppShareUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below
    }
  }
  if (typeof document === "undefined") return false;
  try {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "true");
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}
