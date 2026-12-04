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
  memberName: string;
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

export function buildWhatsAppSummaryText(
  slip: ShareSlipData,
  options?: { upiId?: string; paymentRef?: string; locale?: Locale }
): string {
  const upiId = options?.upiId?.trim();
  const paymentRef = options?.paymentRef?.trim();

  if (slip.kind === "quote") {
    const header = slip.orderCode
      ? `*UNNATI Buyer Quote · ${slip.orderCode}*`
      : `*UNNATI Fair-Cost Buyer Quote*`;
    const rows = [
      header,
      `Order: ${slip.title}`,
      slip.buyerName ? `Buyer: ${slip.buyerName}` : "",
      slip.shgName ? `Group: ${slip.shgName}` : "Group: UNNATI Women's SHG",
      `Quantity: ${slip.quantitySummary}`,
      slip.dueDate ? `Target Due: ${slip.dueDate}` : "",
      "",
      "*Breakdown:*",
      ...slip.lines.map((l) => `• ${l.label}: ${l.value}`),
      "",
      `*Quoted Total: ${slip.totalAmountInr}*${
        slip.perUnitInr ? ` (${slip.perUnitInr} / unit)` : ""
      }`,
      slip.footerNote ? `Note: ${slip.footerNote}` : "",
      upiId ? `UPI ID: ${upiId}` : "",
      paymentRef ? `Payment Ref: ${paymentRef}` : "",
      upiId
        ? `Pay via UPI: ${buildUpiUri({
            upiId,
            payeeName: slip.shgName || "UNNATI SHG",
            amount: slip.totalAmountInr.replace(/[^\d.]/g, ""),
            note: slip.orderCode ? `Order ${slip.orderCode}` : slip.title,
          })}`
        : "",
      "",
      "Generated with UNNATI — Transparent SHG Bulk Orders",
    ].filter((line, idx, arr) => !(line === "" && arr[idx - 1] === ""));
    return rows.join("\n").trim();
  }

  const statusTags = [
    slip.qualityPassed ? "Quality Passed" : "Quality Pending",
    slip.buyerPaid ? "Buyer Paid" : "Awaiting Buyer Payment",
    slip.quorumApproved ? "Group Approved" : "Awaiting Group Approval",
  ].join(" · ");

  const rows = [
    `*UNNATI Member Payout Slip*`,
    `Order: ${slip.orderTitle}${slip.orderCode ? ` (${slip.orderCode})` : ""}`,
    `Member: ${slip.memberName}`,
    `Task: ${slip.taskName}`,
    "",
    `• Accepted: ${slip.acceptedUnits} ${slip.unitLabel} × ${slip.pieceRateInr}`,
    `• Gross Piece Earnings: ${slip.grossAmountInr}`,
    slip.bonusInr && slip.bonusInr !== "₹0.00" ? `• Bonus: ${slip.bonusInr}` : "",
    `• Deductions: ${slip.deductionsInr}`,
    slip.reworkUnits > 0 ? `• Rework Pending: ${slip.reworkUnits} ${slip.unitLabel}` : "",
    `*Net Payout: ${slip.netPayoutInr}*`,
    "",
    `Status: ${statusTags}`,
    `Explanation: ${slip.explanation}`,
    upiId ? `Member UPI ID: ${upiId}` : "",
    paymentRef ? `UTR / Payment Ref: ${paymentRef}` : "",
    "",
    "Generated with UNNATI — Human Approval at Every Money Decision",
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
