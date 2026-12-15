"use client";

import React, { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import QRCode from "qrcode";
import {
  Check,
  Copy,
  Download,
  FileSpreadsheet,
  MessageCircle,
  MessageSquare,
  Printer,
  QrCode,
  X,
} from "lucide-react";
import { UnnatiMark } from "@/components/brand/UnnatiMark";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n";
import {
  buildPayoutSlipCsv,
  buildSimplePdfBytes,
  buildSlipPdfLines,
  triggerDownload,
} from "@/lib/payout-exports";
import {
  buildUpiUri,
  buildWhatsAppSummaryText,
  copyTextToClipboard,
  getWhatsAppShareUrl,
  type ShareSlipData,
} from "@/lib/share-slip";
import {
  buildSlipSmsText,
  resolveMemberPhone,
  triggerSmsShare,
} from "@/lib/sms-share";
import { SHARE_SLIP_MODAL_COPY } from "@/lib/workspace-pages-i18n";

interface ShareSlipModalProps {
  slip: ShareSlipData | null;
  onClose: () => void;
}

function getSlipKey(slip: ShareSlipData): string {
  return slip.kind === "quote"
    ? `quote-${slip.orderCode ?? slip.title}-${slip.totalAmountInr}`
    : `payout-${slip.orderTitle}-${slip.memberName}-${slip.netPayoutInr}`;
}

export function ShareSlipModal({ slip, onClose }: ShareSlipModalProps) {
  if (!slip || typeof document === "undefined") {
    return null;
  }
  return (
    <ShareSlipDialogContent
      key={getSlipKey(slip)}
      slip={slip}
      onClose={onClose}
    />
  );
}

function ShareSlipDialogContent({
  slip,
  onClose,
}: {
  slip: ShareSlipData;
  onClose: () => void;
}) {
  const { locale } = useI18n();
  const copy = SHARE_SLIP_MODAL_COPY[locale];
  const [upiId, setUpiId] = useState<string>(
    () =>
      slip.defaultUpiId ??
      (slip.kind === "quote" ? "unnati.shg@upi" : "")
  );
  const [paymentRef, setPaymentRef] = useState<string>(
    () => slip.defaultUpiRef ?? ""
  );
  const [qrState, setQrState] = useState<{ uri: string; url: string } | null>(
    null
  );
  const [copied, setCopied] = useState<boolean>(false);
  const [smsCopied, setSmsCopied] = useState<boolean>(false);

  // Mark body while modal is open so @media print prints only the slip portal
  useEffect(() => {
    document.body.classList.add("unnati-printing-slip");
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => {
      document.body.classList.remove("unnati-printing-slip");
      window.removeEventListener("keydown", handleKey);
    };
  }, [onClose]);

  const numericAmount = useMemo(() => {
    const raw =
      slip.kind === "quote" ? slip.totalAmountInr : slip.netPayoutInr;
    return raw.replace(/[^\d.]/g, "");
  }, [slip]);

  const upiUri = useMemo(() => {
    if (!upiId.trim()) return "";
    return buildUpiUri({
      upiId,
      payeeName:
        slip.kind === "quote"
          ? slip.shgName || "UNNATI Women SHG"
          : slip.memberName,
      amount: numericAmount,
      note:
        slip.kind === "quote"
          ? slip.orderCode
            ? `Quote ${slip.orderCode}`
            : slip.title
          : `Payout ${slip.orderTitle}`,
    });
  }, [numericAmount, slip, upiId]);

  useEffect(() => {
    if (!upiUri) return;
    let active = true;
    QRCode.toDataURL(upiUri, {
      width: 168,
      margin: 1,
      color: {
        dark: "#4E1A2B",
        light: "#FFFBF8",
      },
    })
      .then((url) => {
        if (active) setQrState({ uri: upiUri, url });
      })
      .catch(() => {
        if (active) setQrState(null);
      });
    return () => {
      active = false;
    };
  }, [upiUri]);

  const qrDataUrl = upiUri && qrState?.uri === upiUri ? qrState.url : "";

  const whatsAppText = useMemo(
    () => buildWhatsAppSummaryText(slip, { upiId, paymentRef, locale }),
    [locale, paymentRef, slip, upiId]
  );

  const whatsAppHref = useMemo(
    () => getWhatsAppShareUrl(whatsAppText),
    [whatsAppText]
  );

  const smsBody = useMemo(
    () => buildSlipSmsText(slip, { upiId, paymentRef, locale }),
    [locale, paymentRef, slip, upiId]
  );

  const smsRecipientPhone = useMemo(() => {
    if (slip.kind !== "payout") return "";
    return resolveMemberPhone(slip.memberId, slip.memberName, slip.memberPhone);
  }, [slip]);

  const handleCopy = async () => {
    const ok = await copyTextToClipboard(whatsAppText);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  };

  const handleSmsShare = async () => {
    await triggerSmsShare({
      body: smsBody,
      phone: smsRecipientPhone || undefined,
    });
    setSmsCopied(true);
    setTimeout(() => setSmsCopied(false), 3200);
  };

  const handlePrint = () => {
    window.print();
  };

  const handleDownloadCsv = () => {
    const csv = buildPayoutSlipCsv(slip, locale);
    const slug = (
      slip.kind === "quote"
        ? `quote-${slip.orderCode || slip.title}`
        : `payout-${slip.orderCode || slip.orderTitle}-${slip.memberName}`
    )
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    triggerDownload(csv, `${slug || "unnati-slip"}.csv`, "text/csv;charset=utf-8");
  };

  const handleDownloadPdf = () => {
    const { title, subtitle, lines } = buildSlipPdfLines(slip);
    const bytes = buildSimplePdfBytes(title, subtitle, lines);
    const slug = (
      slip.kind === "quote"
        ? `quote-${slip.orderCode || slip.title}`
        : `payout-${slip.orderCode || slip.orderTitle}-${slip.memberName}`
    )
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    const copyBuffer = new Uint8Array(bytes).buffer;
    triggerDownload(copyBuffer, `${slug || "unnati-slip"}.pdf`, "application/pdf");
  };

  const intlLocale =
    locale === "mr"
      ? "mr-IN"
      : locale === "hi"
      ? "hi-IN"
      : locale === "kn"
      ? "kn-IN"
      : "en-IN";
  const generatedDate = new Date().toLocaleDateString(intlLocale, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

  const modalContent = (
    <div
      id="unnati-print-portal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#393136]/55 p-3 pb-[max(1rem,env(safe-area-inset-bottom))] backdrop-blur-[2px] sm:p-4 print:static print:block print:bg-white print:p-0"
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-slip-heading"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="max-h-[90dvh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-border-warm bg-surface-ivory p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-xl sm:p-7 print:max-h-none print:max-w-none print:overflow-visible print:rounded-none print:border-0 print:bg-white print:p-0 print:shadow-none">
        {/* Modal Header (hidden in PDF print) */}
        <div className="mb-4 flex items-center justify-between gap-3 border-b border-border-warm pb-3 print:hidden">
          <div className="min-w-0 flex-1">
            <h2
              id="share-slip-heading"
              className="font-sans text-lg font-bold text-ink-plum"
            >
              {slip.kind === "quote"
                ? copy.quoteHeading
                : copy.payoutHeading}
            </h2>
            <p className="text-xs text-ink-body">
              {copy.subtitle}
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label={copy.closeAria}
            onClick={onClose}
            className="size-11 shrink-0 rounded-full border-border-warm text-ink-plum sm:size-9"
          >
            <X className="size-4" />
          </Button>
        </div>

        {/* Optional UPI & Payment Reference Inputs (hidden in PDF print) */}
        <div className="mb-5 grid gap-3 rounded-2xl border border-border-warm/80 bg-canvas-peach/45 p-4 sm:grid-cols-2 print:hidden">
          <div className="space-y-1">
            <label
              htmlFor="slip-upi-id"
              className="block text-xs font-semibold text-ink-plum"
            >
              {copy.upiLabel}
            </label>
            <input
              id="slip-upi-id"
              type="text"
              value={upiId}
              onChange={(e) => setUpiId(e.target.value)}
              placeholder={copy.upiPlaceholder}
              className="h-11 w-full rounded-xl border border-border-warm bg-surface-ivory px-3 text-sm text-ink-plum sm:h-10"
            />
          </div>
          <div className="space-y-1">
            <label
              htmlFor="slip-payment-ref"
              className="block text-xs font-semibold text-ink-plum"
            >
              {copy.refLabel}
            </label>
            <input
              id="slip-payment-ref"
              type="text"
              value={paymentRef}
              onChange={(e) => setPaymentRef(e.target.value)}
              placeholder={copy.refPlaceholder}
              className="h-11 w-full rounded-xl border border-border-warm bg-surface-ivory px-3 text-sm text-ink-plum sm:h-10"
            />
          </div>
        </div>

        {/* Printable Document Body */}
        <article
          data-testid="printable-slip-card"
          className="space-y-5 rounded-2xl border border-border-warm bg-white p-3.5 sm:p-6 print:border-border-warm/80"
        >
          {/* Slip Header */}
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border-warm pb-4">
            <div className="flex min-w-0 items-center gap-3">
              <UnnatiMark size={36} />
              <div className="min-w-0">
                <p className="font-serif text-lg font-bold tracking-tight text-ink-plum">
                  {copy.brandTitle}
                </p>
                <p className="text-xs text-ink-body">
                  {copy.brandSubtitle}
                </p>
              </div>
            </div>
            <div className="text-left sm:text-right">
              <Badge
                variant="outline"
                className="h-auto border-accent-terracotta/50 bg-[#F9EBEC] text-left text-[11px] font-bold tracking-wider whitespace-normal text-ink-plum uppercase"
              >
                {slip.kind === "quote" ? copy.quoteBadge : copy.payoutBadge}
              </Badge>
              <p className="mt-1 text-xs text-muted-foreground">
                {copy.datePrefix}: {generatedDate}
              </p>
            </div>
          </div>

          {slip.kind === "quote" ? (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <p className="text-xs text-muted-foreground">{copy.orderLabel}</p>
                  <p className="font-semibold text-ink-plum">
                    {slip.orderCode ? `${slip.orderCode} · ` : ""}
                    {slip.title}
                  </p>
                  {slip.categoryLabel && (
                    <p className="text-xs text-ink-body">{slip.categoryLabel}</p>
                  )}
                </div>
                <div className="sm:text-right">
                  {slip.buyerName && (
                    <p className="text-sm font-medium text-ink-plum">
                      {copy.buyerPrefix}: {slip.buyerName}
                    </p>
                  )}
                  <p className="text-xs text-ink-body">
                    {copy.quantityPrefix}: {slip.quantitySummary}
                  </p>
                  {slip.dueDate && (
                    <p className="text-xs text-muted-foreground">
                      {copy.duePrefix}: {slip.dueDate}
                    </p>
                  )}
                </div>
              </div>

              <div className="space-y-2 rounded-xl border border-border-warm/80 bg-canvas-peach/25 p-4 text-sm">
                {slip.lines.map((line) => (
                  <div
                    key={line.label}
                    className="flex items-center justify-between gap-3"
                  >
                    <span className="min-w-0 flex-1 text-ink-body">{line.label}</span>
                    <span className="shrink-0 font-mono font-semibold text-ink-plum tabular-nums">
                      {line.value}
                    </span>
                  </div>
                ))}
                <div className="mt-2 flex items-center justify-between gap-3 border-t border-border-warm pt-2.5 text-base font-bold text-ink-plum">
                  <span>{copy.totalQuotedPrice}</span>
                  <span className="shrink-0 font-mono text-lg tabular-nums">
                    {slip.totalAmountInr}
                  </span>
                </div>
                {slip.perUnitInr && (
                  <p className="text-right text-xs text-muted-foreground tabular-nums">
                    ({slip.perUnitInr} {copy.perUnitSuffix})
                  </p>
                )}
              </div>

              {slip.footerNote && (
                <p className="text-xs leading-relaxed text-ink-body">
                  {slip.footerNote}
                </p>
              )}
            </>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <p className="text-xs text-muted-foreground">{copy.memberLabel}</p>
                  <p className="text-base font-bold text-ink-plum">
                    {slip.memberName}
                  </p>
                  <p className="text-xs text-ink-body">{slip.taskName}</p>
                </div>
                <div className="sm:text-right">
                  <p className="text-xs text-muted-foreground">{copy.orderLabel}</p>
                  <p className="text-sm font-semibold text-ink-plum">
                    {slip.orderTitle}
                  </p>
                  <p className="text-xs text-accent-terracotta">
                    {copy.stagePrefix}: {slip.stageLabel}
                  </p>
                </div>
              </div>

              <div className="space-y-2 rounded-xl border border-border-warm/80 bg-canvas-peach/25 p-4 text-sm">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0 text-ink-body">
                    {copy.acceptedPrefix} ({slip.acceptedUnits} {slip.unitLabel} ×{" "}
                    {slip.pieceRateInr})
                  </span>
                  <span className="shrink-0 font-mono font-semibold text-ink-plum tabular-nums">
                    {slip.grossAmountInr}
                  </span>
                </div>
                {slip.bonusInr && slip.bonusInr !== "₹0.00" && (
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="min-w-0 text-ink-body">{copy.bonusLabel}</span>
                    <span className="shrink-0 font-mono font-semibold text-ink-plum tabular-nums">
                      {slip.bonusInr}
                    </span>
                  </div>
                )}
                <div className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0 text-ink-body">{copy.deductionsLabel}</span>
                  <span className="shrink-0 font-mono font-semibold text-ink-plum tabular-nums">
                    {slip.deductionsInr}
                  </span>
                </div>
                {slip.reworkUnits > 0 && (
                  <div className="flex items-baseline justify-between gap-3 text-xs text-accent-terracotta">
                    <span className="min-w-0">{copy.pendingRework}</span>
                    <span className="shrink-0 tabular-nums">
                      {slip.reworkUnits} {slip.unitLabel}
                    </span>
                  </div>
                )}
                <div className="mt-2 flex items-center justify-between gap-3 border-t border-border-warm pt-2.5 text-base font-bold text-ink-plum">
                  <span>{copy.netPayout}</span>
                  <span className="shrink-0 font-mono text-lg tabular-nums">
                    {slip.netPayoutInr}
                  </span>
                </div>
              </div>

              <div className="rounded-xl border border-border-warm/70 bg-surface-ivory p-3.5 text-xs leading-relaxed text-ink-body">
                <span className="font-semibold text-ink-plum">
                  {copy.explanationPrefix}{" "}
                </span>
                {slip.explanation}
              </div>

              <div className="flex flex-wrap gap-2 text-[11px]">
                <Badge variant="outline" className="h-auto whitespace-normal text-left">
                  {slip.qualityPassed ? copy.qualityPassed : copy.qualityPending}
                </Badge>
                <Badge variant="outline" className="h-auto whitespace-normal text-left">
                  {slip.buyerPaid ? copy.buyerPaid : copy.buyerPending}
                </Badge>
                <Badge variant="outline" className="h-auto whitespace-normal text-left">
                  {slip.quorumApproved
                    ? copy.groupApproved
                    : copy.groupPending}
                </Badge>
              </div>
            </>
          )}

          {/* Optional UPI QR + Payment Reference Footer */}
          {(qrDataUrl || paymentRef.trim()) && (
            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-border-warm pt-4">
              <div className="min-w-0 space-y-1 text-xs">
                <p className="flex items-center gap-1.5 font-semibold text-ink-plum">
                  <QrCode className="size-4 shrink-0 text-accent-terracotta" />
                  {copy.upiRefTitle}
                </p>
                {upiId.trim() && (
                  <p className="font-mono break-all text-ink-body">
                    {copy.upiIdPrefix}: {upiId.trim()}
                  </p>
                )}
                {paymentRef.trim() && (
                  <p className="font-mono break-all text-ink-body">
                    {copy.refPrefix}: {paymentRef.trim()}
                  </p>
                )}
              </div>
              {qrDataUrl && (
                <div className="rounded-xl border border-border-warm bg-surface-ivory p-2 text-center">
                  <Image
                    src={qrDataUrl}
                    alt={`UPI QR code for ${upiId}`}
                    width={112}
                    height={112}
                    unoptimized
                  />
                  <p className="mt-1 text-[10px] font-medium text-muted-foreground">
                    {copy.scanHint}
                  </p>
                </div>
              )}
            </div>
          )}
        </article>

        {/* Utility row: Copy summary + SMS status */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 print:hidden">
          <button
            type="button"
            onClick={() => void handleCopy()}
            data-testid="copy-whatsapp-btn"
            className="inline-flex min-h-11 items-center gap-1.5 text-xs font-medium text-muted-foreground underline-offset-4 hover:text-ink-plum hover:underline sm:min-h-8"
          >
            {copied ? (
              <>
                <Check className="size-3.5 text-accent-terracotta" />
                {copy.copied}
              </>
            ) : (
              <>
                <Copy className="size-3.5" />
                {copy.copySummary}
              </>
            )}
          </button>

          {smsCopied && (
            <p
              role="status"
              data-testid="share-slip-sms-feedback"
              className="text-xs font-medium text-[#244D32]"
            >
              {copy.smsCopiedNotice}
            </p>
          )}
        </div>

        {/* Clean 3-button primary action row (hidden in PDF print) */}
        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3 print:hidden">
          <a
            href={whatsAppHref}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="open-whatsapp-link"
            className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-full border border-border-warm bg-[#E6EFE4] px-4 text-sm font-semibold text-[#244D32] transition-opacity hover:opacity-90"
          >
            <MessageCircle className="size-4 shrink-0" />
            <span className="truncate">{copy.whatsapp}</span>
          </a>

          <Button
            type="button"
            variant="outline"
            onClick={() => void handleSmsShare()}
            data-testid="share-slip-sms-btn"
            className="h-11 w-full rounded-full border-border-warm bg-[#FBF2DB] px-4 text-sm font-semibold text-ink-plum hover:bg-[#F5E7C3]"
          >
            <MessageSquare className="size-4 shrink-0 text-accent-terracotta" />
            <span className="truncate">
              {smsCopied ? copy.smsCopiedNotice : copy.sms}
            </span>
          </Button>

          <Button
            type="button"
            onClick={handlePrint}
            data-testid="print-pdf-btn"
            className="h-11 w-full rounded-full bg-accent-terracotta px-4 text-sm font-semibold text-white hover:opacity-95"
          >
            <Printer className="size-4 shrink-0" />
            <span className="truncate">{copy.printPdf}</span>
          </Button>
        </div>

        {/* Downloadable CSV & PDF File Exports (hidden in print view) */}
        <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2 print:hidden">
          <Button
            type="button"
            variant="outline"
            onClick={handleDownloadCsv}
            data-testid="download-csv-btn"
            className="min-h-11 w-full rounded-full border-border-warm bg-white px-4 text-xs font-semibold text-ink-plum hover:bg-canvas-peach/40 sm:h-10 sm:min-h-0"
          >
            <FileSpreadsheet className="size-4 shrink-0 text-accent-terracotta" />
            <span className="truncate">{copy.downloadCsv}</span>
          </Button>

          <Button
            type="button"
            variant="outline"
            onClick={handleDownloadPdf}
            data-testid="download-pdf-btn"
            className="min-h-11 w-full rounded-full border-border-warm bg-white px-4 text-xs font-semibold text-ink-plum hover:bg-canvas-peach/40 sm:h-10 sm:min-h-0"
          >
            <Download className="size-4 shrink-0 text-accent-terracotta" />
            <span className="truncate">{copy.downloadPdf}</span>
          </Button>
        </div>
      </div>
    </div>
  );

  return createPortal(modalContent, document.body);
}
