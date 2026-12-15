import type { Locale } from "@/lib/i18n";

export function formatInrAmount(value: string | number | undefined | null): string {
  if (value === undefined || value === null || value === "") return "₹0.00";
  const numeric = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(numeric)) return `₹${value}`;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(numeric);
}

/**
 * Normalizes any inline `₹12345.00` or `INR 12345.00` substrings in a sentence
 * into Indian comma-grouped `₹12,345.00` formatting.
 */
export function formatInrAmountsInText(text: string): string {
  if (!text) return text;
  return text.replace(
    /(?:₹\s*|INR\s+)(\d[\d,]*(?:\.\d+)?)/gi,
    (_full, rawNum: string) => formatInrAmount(rawNum.replace(/,/g, ""))
  );
}

export function formatShortDate(
  isoDate: string,
  locale: Locale = "en"
): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return isoDate;
  const intlLocale =
    locale === "mr"
      ? "mr-IN"
      : locale === "hi"
      ? "hi-IN"
      : locale === "kn"
      ? "kn-IN"
      : "en-IN";
  return new Intl.DateTimeFormat(intlLocale, {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}

export function formatTimeAgoOrClock(
  isoDate: string,
  locale: Locale = "en"
): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return isoDate;
  const intlLocale =
    locale === "mr"
      ? "mr-IN"
      : locale === "hi"
      ? "hi-IN"
      : locale === "kn"
      ? "kn-IN"
      : "en-IN";
  return new Intl.DateTimeFormat(intlLocale, {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}
