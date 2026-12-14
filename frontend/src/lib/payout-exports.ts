import type { Locale } from "./i18n";
import type { ShareSlipData } from "./share-slip";
import type { OrderPayoutSummary } from "../types/api";

function csvEscape(value: string | number | null | undefined): string {
  const raw = value == null ? "" : String(value);
  if (/[",\r\n]/.test(raw)) {
    return `"${raw.replace(/"/g, '""')}"`;
  }
  return raw;
}

function toCsvLine(cells: Array<string | number | null | undefined>): string {
  return cells.map(csvEscape).join(",");
}

export function buildPayoutSlipCsv(
  slip: ShareSlipData,
  _locale: Locale = "en"
): string {
  void _locale;
  const rows: string[] = [];
  if (slip.kind === "quote") {
    rows.push(
      toCsvLine(["Type", "Order Code", "Order Title", "Buyer", "SHG", "Item", "Amount (INR)"])
    );
    for (const line of slip.lines) {
      rows.push(
        toCsvLine([
          "Quote Line",
          slip.orderCode ?? "",
          slip.title,
          slip.buyerName ?? "",
          slip.shgName ?? "UNNATI Women SHG",
          line.label,
          line.value.replace(/[^\d.,-]/g, "") || line.value,
        ])
      );
    }
    rows.push(
      toCsvLine([
        "Quoted Total",
        slip.orderCode ?? "",
        slip.title,
        slip.buyerName ?? "",
        slip.shgName ?? "UNNATI Women SHG",
        slip.quantitySummary,
        slip.totalAmountInr,
      ])
    );
  } else {
    rows.push(
      toCsvLine([
        "Order Code",
        "Order Title",
        "Member Name",
        "Task",
        "Accepted Units",
        "Needs Fix Units",
        "Unit",
        "Pay per Item (INR)",
        "Gross Pay (INR)",
        "Bonus (INR)",
        "Deductions (INR)",
        "Net Payout (INR)",
        "Stage",
        "UPI ID",
        "Payment Ref",
      ])
    );
    rows.push(
      toCsvLine([
        slip.orderCode ?? "",
        slip.orderTitle,
        slip.memberName,
        slip.taskName,
        slip.acceptedUnits,
        slip.reworkUnits,
        slip.unitLabel,
        slip.pieceRateInr,
        slip.grossAmountInr,
        slip.bonusInr ?? "0.00",
        slip.deductionsInr,
        slip.netPayoutInr,
        slip.stageLabel,
        slip.defaultUpiId ?? "",
        slip.defaultUpiRef ?? "",
      ])
    );
  }
  return `\uFEFF${rows.join("\r\n")}\r\n`;
}

export function buildOrderPayrollCsv(
  orders: OrderPayoutSummary[],
  _locale: Locale = "en"
): string {
  void _locale;
  const header = toCsvLine([
    "Order Code",
    "Order Title",
    "Recipient Name",
    "Role",
    "Task",
    "Accepted Units",
    "Needs Fix Units",
    "Rejected Units",
    "Unit",
    "Pay per Item (INR)",
    "Gross Pay (INR)",
    "Bonus (INR)",
    "Deductions (INR)",
    "Net Payout (INR)",
    "Payment Mode",
    "UPI ID",
    "UTR Reference",
    "Settlement Status",
    "Quality Passed",
    "Buyer Paid",
    "Group Approved",
  ]);
  const lines: string[] = [header];

  for (const ord of orders) {
    const unit = ord.unit_label || "units";
    const qcFee = ord.qcFeeItem ?? ord.qc_fee_item;
    const leaderFee = ord.leaderFeeItem ?? ord.leader_fee_item;

    for (const m of ord.items) {
      lines.push(
        toCsvLine([
          ord.order_code ?? ord.order_id,
          ord.order_title ?? "",
          m.member_name,
          m.recipientRole ?? "member",
          m.task_name,
          m.accepted_quantity,
          m.rework_quantity,
          m.rejected_quantity,
          unit,
          m.piece_rate,
          m.grade_a_pay ?? m.gross_piece_earnings,
          m.bonus,
          m.deductions,
          m.total_payable_now ?? m.net_payout,
          m.paymentMode ?? "cash",
          m.upiId ?? "",
          m.utrReference ?? "",
          m.settlementStatus ?? "pending",
          ord.quality_passed ? "Yes" : "No",
          ord.buyer_paid ? "Yes" : "No",
          ord.quorum_approved ? "Yes" : "No",
        ])
      );
    }

    if (qcFee) {
      lines.push(
        toCsvLine([
          ord.order_code ?? ord.order_id,
          ord.order_title ?? "",
          qcFee.recipientName,
          "quality_checker",
          qcFee.taskName,
          qcFee.inspectedUnits ?? 0,
          0,
          0,
          unit,
          "0.00",
          qcFee.amount,
          "0.00",
          "0.00",
          qcFee.amount,
          qcFee.paymentMode,
          qcFee.upiId ?? "",
          qcFee.utrReference ?? "",
          qcFee.settlementStatus,
          ord.quality_passed ? "Yes" : "No",
          ord.buyer_paid ? "Yes" : "No",
          ord.quorum_approved ? "Yes" : "No",
        ])
      );
    }

    if (leaderFee && Number(leaderFee.coordinationFee || leaderFee.amount) > 0) {
      lines.push(
        toCsvLine([
          ord.order_code ?? ord.order_id,
          ord.order_title ?? "",
          leaderFee.recipientName,
          "leader",
          leaderFee.taskName,
          0,
          0,
          0,
          unit,
          "0.00",
          leaderFee.coordinationFee || leaderFee.amount,
          "0.00",
          "0.00",
          leaderFee.coordinationFee || leaderFee.amount,
          leaderFee.paymentMode,
          leaderFee.upiId ?? "",
          leaderFee.utrReference ?? "",
          leaderFee.settlementStatus,
          ord.quality_passed ? "Yes" : "No",
          ord.buyer_paid ? "Yes" : "No",
          ord.quorum_approved ? "Yes" : "No",
        ])
      );
    }
  }

  return `\uFEFF${lines.join("\r\n")}\r\n`;
}

function toAsciiPdfSafe(input: string): string {
  return input
    .replace(/₹/g, "Rs. ")
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

/** Build a valid single/multi-line %PDF-1.4 binary document without external PDF libraries. */
export function buildSimplePdfBytes(
  title: string,
  subtitle: string,
  lines: string[]
): Uint8Array {
  const safeLines = [
    toAsciiPdfSafe(title).slice(0, 92),
    toAsciiPdfSafe(subtitle).slice(0, 98),
    "--------------------------------------------------------------------",
    ...lines.slice(0, 48).map((l) => toAsciiPdfSafe(l).slice(0, 98)),
  ];

  const streamOps: string[] = ["BT", "/F1 11 Tf", "48 770 Td", "15 TL"];
  safeLines.forEach((line, idx) => {
    if (idx === 0) {
      streamOps.push(`/F1 14 Tf (${line}) Tj T* /F1 10 Tf`);
    } else {
      streamOps.push(`(${line}) Tj T*`);
    }
  });
  streamOps.push("ET");
  const contentStream = streamOps.join("\n");

  const objects: string[] = [
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
    "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
    "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n",
    "4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
    `5 0 obj\n<< /Length ${contentStream.length} >>\nstream\n${contentStream}\nendstream\nendobj\n`,
  ];

  let body = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(body.length);
    body += obj;
  }
  const xrefPos = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i += 1) {
    body += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;

  const encoder = new TextEncoder();
  return encoder.encode(body);
}

export function buildSlipPdfLines(slip: ShareSlipData): {
  title: string;
  subtitle: string;
  lines: string[];
} {
  if (slip.kind === "quote") {
    return {
      title: `UNNATI Buyer Quote - ${slip.orderCode || slip.title}`,
      subtitle: `Buyer: ${slip.buyerName || "Buyer"} | Group: ${slip.shgName || "UNNATI SHG"}`,
      lines: [
        `Quantity: ${slip.quantitySummary}`,
        ...slip.lines.map((l) => `${l.label}: ${l.value}`),
        `Total Quoted Price: ${slip.totalAmountInr}`,
        ...(slip.defaultUpiId ? [`UPI ID: ${slip.defaultUpiId}`] : []),
        ...(slip.defaultUpiRef ? [`Reference: ${slip.defaultUpiRef}`] : []),
      ],
    };
  }
  return {
    title: `UNNATI Member Payout Slip - ${slip.memberName}`,
    subtitle: `Order: ${slip.orderTitle}${slip.orderCode ? ` (${slip.orderCode})` : ""}`,
    lines: [
      `Task: ${slip.taskName}`,
      `Stage: ${slip.stageLabel}`,
      `Accepted Units: ${slip.acceptedUnits} ${slip.unitLabel} @ ${slip.pieceRateInr}`,
      `Rework Pending: ${slip.reworkUnits} ${slip.unitLabel}`,
      `Gross Pay: ${slip.grossAmountInr}`,
      `Bonus / Stipend: ${slip.bonusInr || "0.00"}`,
      `Deductions: ${slip.deductionsInr}`,
      `Net Payable: ${slip.netPayoutInr}`,
      `Explanation: ${slip.explanation}`,
      ...(slip.defaultUpiId ? [`UPI ID: ${slip.defaultUpiId}`] : []),
      ...(slip.defaultUpiRef ? [`Payment Ref: ${slip.defaultUpiRef}`] : []),
    ],
  };
}

export function buildOrderPayrollPdfLines(orders: OrderPayoutSummary[]): {
  title: string;
  subtitle: string;
  lines: string[];
} {
  const firstTitle =
    orders.length === 1
      ? `${orders[0].order_code || orders[0].order_id} - ${orders[0].order_title || "Order Payroll"}`
      : `Batch Collective Payroll (${orders.length} orders)`;
  const lines: string[] = [];
  for (const ord of orders) {
    lines.push(
      `[ORDER ${ord.order_code || ord.order_id}] ${ord.order_title || ""} | Net Members: ${ord.total_net_payout} | Total: ${ord.totalOrderPayout || ord.total_net_payout}`
    );
    for (const m of ord.items) {
      lines.push(
        `  - ${m.member_name} (${m.task_name}): ${m.accepted_quantity} ok, ${m.rework_quantity} rw | Bonus ${m.bonus} | Ded ${m.deductions} | Net ${m.total_payable_now ?? m.net_payout} [${m.settlementStatus ?? "pending"}]`
      );
    }
    const qc = ord.qcFeeItem ?? ord.qc_fee_item;
    if (qc) {
      lines.push(
        `  - QC Fee (${qc.recipientName}): ${qc.amount} [${qc.settlementStatus}]`
      );
    }
    const ldr = ord.leaderFeeItem ?? ord.leader_fee_item;
    if (ldr && Number(ldr.coordinationFee || ldr.amount) > 0) {
      lines.push(
        `  - Leader Fee (${ldr.recipientName}): ${ldr.coordinationFee || ldr.amount} [${ldr.settlementStatus}]`
      );
    }
  }
  return {
    title: "UNNATI Collective SHG Payroll Sheet",
    subtitle: firstTitle,
    lines,
  };
}

export function triggerDownload(
  content: BlobPart,
  fileName: string,
  mimeType: string
): void {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  const blob =
    content instanceof Blob ? content : new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
