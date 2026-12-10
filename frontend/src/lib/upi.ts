export interface UpiPaymentParams {
  upiId: string;
  payeeName: string;
  amount: number | string;
  orderId: string;
  note?: string;
}

/**
 * Checks whether a string looks like a valid UPI VPA handle (contains `@` with local & provider parts).
 */
export function isValidUpiId(raw: string | null | undefined): boolean {
  const trimmed = (raw ?? "").trim();
  if (!trimmed || /\s/.test(trimmed)) return false;
  const atIndex = trimmed.indexOf("@");
  return atIndex > 0 && atIndex < trimmed.length - 1;
}

/**
 * Builds a standard NPCI UPI deep-link URI (`upi://pay?...`).
 * Returns `null` when `upiId` is missing/invalid (`@` check) or `amount` is not positive.
 */
export function buildUpiPaymentUri({
  upiId,
  payeeName,
  amount,
  orderId,
  note,
}: UpiPaymentParams): string | null {
  const trimmedUpi = (upiId ?? "").trim();
  if (!isValidUpiId(trimmedUpi)) {
    return null;
  }

  const numericAmount = typeof amount === "number" ? amount : Number(amount);
  if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
    return null;
  }

  const formattedAmount = numericAmount.toFixed(2);
  const cleanName = (payeeName ?? "").trim() || "SHG Member";
  const cleanOrderRef = (orderId ?? "").trim() || "Order";
  const cleanNote = (note ?? "").trim() || `UNNATI Payout ${cleanOrderRef}`;

  return `upi://pay?pa=${encodeURIComponent(trimmedUpi)}&pn=${encodeURIComponent(
    cleanName
  )}&am=${formattedAmount}&cu=INR&tn=${encodeURIComponent(cleanNote)}`;
}
