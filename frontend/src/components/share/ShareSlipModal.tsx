"use client";

import React, { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import QRCode from "qrcode";
import {
  Check,
  Copy,
  MessageCircle,
  Printer,
  QrCode,
  X,
} from "lucide-react";
import { UnnatiMark } from "@/components/brand/UnnatiMark";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n";
import {
  buildUpiUri,
  buildWhatsAppSummaryText,
  copyTextToClipboard,
  getWhatsAppShareUrl,
  type ShareSlipData,
} from "@/lib/share-slip";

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

  const handleCopy = async () => {
    const ok = await copyTextToClipboard(whatsAppText);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const generatedDate = new Date().toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

  const modalContent = (
    <div
      id="unnati-print-portal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#393136]/55 p-4 backdrop-blur-[2px] print:static print:block print:bg-white print:p-0"
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-slip-heading"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-border-warm bg-surface-ivory p-5 shadow-xl sm:p-7 print:max-h-none print:max-w-none print:overflow-visible print:rounded-none print:border-0 print:bg-white print:p-0 print:shadow-none">
        {/* Modal Header (hidden in PDF print) */}
        <div className="mb-4 flex items-center justify-between gap-3 border-b border-border-warm pb-3 print:hidden">
          <div>
            <h2
              id="share-slip-heading"
              className="font-sans text-lg font-bold text-ink-plum"
            >
              {slip.kind === "quote"
                ? "Share Buyer Quote (WhatsApp / PDF)"
                : "Share Member Payout Slip (WhatsApp / PDF)"}
            </h2>
            <p className="text-xs text-ink-body">
              Add an optional UPI ID or payment reference, then share on WhatsApp or save as PDF.
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label="Close slip preview"
            onClick={onClose}
            className="size-9 rounded-full border-border-warm text-ink-plum"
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
              UPI ID for QR (optional)
            </label>
            <input
              id="slip-upi-id"
              type="text"
              value={upiId}
              onChange={(e) => setUpiId(e.target.value)}
              placeholder="e.g. unnati.shg@upi"
              className="h-10 w-full rounded-xl border border-border-warm bg-surface-ivory px-3 text-sm text-ink-plum"
            />
          </div>
          <div className="space-y-1">
            <label
              htmlFor="slip-payment-ref"
              className="block text-xs font-semibold text-ink-plum"
            >
              Payment / UTR Reference (optional)
            </label>
            <input
              id="slip-payment-ref"
              type="text"
              value={paymentRef}
              onChange={(e) => setPaymentRef(e.target.value)}
              placeholder="e.g. UTR-43289102"
              className="h-10 w-full rounded-xl border border-border-warm bg-surface-ivory px-3 text-sm text-ink-plum"
            />
          </div>
        </div>

        {/* Printable Document Body */}
        <article
          data-testid="printable-slip-card"
          className="space-y-5 rounded-2xl border border-border-warm bg-white p-5 sm:p-6 print:border-border-warm/80"
        >
          {/* Slip Header */}
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border-warm pb-4">
            <div className="flex items-center gap-3">
              <UnnatiMark size={36} />
              <div>
                <p className="font-serif text-lg font-bold tracking-tight text-ink-plum">
                  UNNATI
                </p>
                <p className="text-xs text-ink-body">
                  Women’s Self-Help Group Bulk Order Platform
                </p>
              </div>
            </div>
            <div className="text-right">
              <Badge
                variant="outline"
                className="border-accent-terracotta/50 bg-[#F9EBEC] text-[11px] font-bold tracking-wider text-ink-plum uppercase"
              >
                {slip.kind === "quote" ? "Buyer Quote" : "Payout Receipt"}
              </Badge>
              <p className="mt-1 text-xs text-muted-foreground">
                Date: {generatedDate}
              </p>
            </div>
          </div>

          {slip.kind === "quote" ? (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <p className="text-xs text-muted-foreground">Order</p>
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
                      Buyer: {slip.buyerName}
                    </p>
                  )}
                  <p className="text-xs text-ink-body">
                    Quantity: {slip.quantitySummary}
                  </p>
                  {slip.dueDate && (
                    <p className="text-xs text-muted-foreground">
                      Due: {slip.dueDate}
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
                    <span className="text-ink-body">{line.label}</span>
                    <span className="font-mono font-semibold text-ink-plum tabular-nums">
                      {line.value}
                    </span>
                  </div>
                ))}
                <div className="mt-2 flex items-center justify-between border-t border-border-warm pt-2.5 text-base font-bold text-ink-plum">
                  <span>Total Quoted Price</span>
                  <span className="font-mono text-lg tabular-nums">
                    {slip.totalAmountInr}
                  </span>
                </div>
                {slip.perUnitInr && (
                  <p className="text-right text-xs text-muted-foreground tabular-nums">
                    ({slip.perUnitInr} per unit)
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
                  <p className="text-xs text-muted-foreground">Member</p>
                  <p className="text-base font-bold text-ink-plum">
                    {slip.memberName}
                  </p>
                  <p className="text-xs text-ink-body">{slip.taskName}</p>
                </div>
                <div className="sm:text-right">
                  <p className="text-xs text-muted-foreground">Order</p>
                  <p className="text-sm font-semibold text-ink-plum">
                    {slip.orderTitle}
                  </p>
                  <p className="text-xs text-accent-terracotta">
                    Stage: {slip.stageLabel}
                  </p>
                </div>
              </div>

              <div className="space-y-2 rounded-xl border border-border-warm/80 bg-canvas-peach/25 p-4 text-sm">
                <div className="flex justify-between">
                  <span className="text-ink-body">
                    Accepted ({slip.acceptedUnits} {slip.unitLabel} ×{" "}
                    {slip.pieceRateInr})
                  </span>
                  <span className="font-mono font-semibold text-ink-plum tabular-nums">
                    {slip.grossAmountInr}
                  </span>
                </div>
                {slip.bonusInr && slip.bonusInr !== "₹0.00" && (
                  <div className="flex justify-between">
                    <span className="text-ink-body">Bonus</span>
                    <span className="font-mono font-semibold text-ink-plum tabular-nums">
                      {slip.bonusInr}
                    </span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-ink-body">Deductions</span>
                  <span className="font-mono font-semibold text-ink-plum tabular-nums">
                    {slip.deductionsInr}
                  </span>
                </div>
                {slip.reworkUnits > 0 && (
                  <div className="flex justify-between text-xs text-accent-terracotta">
                    <span>Pending Rework</span>
                    <span className="tabular-nums">
                      {slip.reworkUnits} {slip.unitLabel}
                    </span>
                  </div>
                )}
                <div className="mt-2 flex items-center justify-between border-t border-border-warm pt-2.5 text-base font-bold text-ink-plum">
                  <span>Net Payout</span>
                  <span className="font-mono text-lg tabular-nums">
                    {slip.netPayoutInr}
                  </span>
                </div>
              </div>

              <div className="rounded-xl border border-border-warm/70 bg-surface-ivory p-3.5 text-xs leading-relaxed text-ink-body">
                <span className="font-semibold text-ink-plum">
                  Plain-language explanation:{" "}
                </span>
                {slip.explanation}
              </div>

              <div className="flex flex-wrap gap-2 text-[11px]">
                <Badge variant="outline">
                  {slip.qualityPassed ? "✓ Quality Passed" : "Quality Pending"}
                </Badge>
                <Badge variant="outline">
                  {slip.buyerPaid ? "✓ Buyer Paid" : "Buyer Payment Pending"}
                </Badge>
                <Badge variant="outline">
                  {slip.quorumApproved
                    ? "✓ Group Approved"
                    : "Group Approval Pending"}
                </Badge>
              </div>
            </>
          )}

          {/* Optional UPI QR + Payment Reference Footer */}
          {(qrDataUrl || paymentRef.trim()) && (
            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-border-warm pt-4">
              <div className="space-y-1 text-xs">
                <p className="flex items-center gap-1.5 font-semibold text-ink-plum">
                  <QrCode className="size-4 text-accent-terracotta" />
                  UPI Payment Reference
                </p>
                {upiId.trim() && (
                  <p className="font-mono text-ink-body">UPI ID: {upiId.trim()}</p>
                )}
                {paymentRef.trim() && (
                  <p className="font-mono text-ink-body">
                    Ref / UTR: {paymentRef.trim()}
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
                    Scan with any UPI app
                  </p>
                </div>
              )}
            </div>
          )}
        </article>

        {/* Action Buttons (hidden in PDF print) */}
        <div className="mt-5 flex flex-wrap items-center justify-end gap-2.5 print:hidden">
          <Button
            type="button"
            variant="outline"
            onClick={() => void handleCopy()}
            data-testid="copy-whatsapp-btn"
            className="h-11 rounded-full border-border-warm px-4 text-ink-plum hover:bg-canvas-peach"
          >
            {copied ? (
              <>
                <Check className="size-4 text-accent-terracotta" />
                Copied!
              </>
            ) : (
              <>
                <Copy className="size-4" />
                Copy Summary
              </>
            )}
          </Button>

          <a
            href={whatsAppHref}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="open-whatsapp-link"
            className="inline-flex h-11 items-center justify-center gap-2 rounded-full border border-border-warm bg-[#E6EFE4] px-5 text-sm font-semibold text-[#244D32] transition-opacity hover:opacity-90"
          >
            <MessageCircle className="size-4" />
            WhatsApp
          </a>

          <Button
            type="button"
            onClick={handlePrint}
            data-testid="print-pdf-btn"
            className="h-11 rounded-full bg-accent-terracotta px-5 text-sm font-semibold text-white hover:opacity-95"
          >
            <Printer className="size-4" />
            Print / Save PDF
          </Button>
        </div>
      </div>
    </div>
  );

  return createPortal(modalContent, document.body);
}
