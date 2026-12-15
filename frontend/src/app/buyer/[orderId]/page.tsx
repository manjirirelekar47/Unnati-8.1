"use client";

import React, { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  CheckSquare,
  Clock,
  CreditCard,
  ExternalLink,
  ShieldCheck,
  ShoppingBag,
} from "lucide-react";
import { ProgressMetric } from "@/components/design-system/ProgressMetric";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { apiClient } from "@/lib/api";
import { useTranslatedTextLookup } from "@/lib/dynamic-translate";
import { formatInrAmount, formatShortDate, formatTimeAgoOrClock } from "@/lib/format";
import { type Locale, useI18n } from "@/lib/i18n";
import { useRole } from "@/lib/role-context";
import { localizeCategoryLabel } from "@/lib/workspace-pages-i18n";
import type { BuyerMilestoneResponse } from "@/types/api";

const BUYER_COPY: Record<
  Locale,
  {
    portalTitle: string;
    portalSubtitle: string;
    loading: string;
    notFound: string;
    orderValue: string;
    milestonesTitle: string;
    stepOrder: string;
    stepProd: string;
    stepQuality: string;
    stepPayment: string;
    progressTitle: string;
    workLogged: string;
    qualityAccepted: string;
    qualityChecksTitle: string;
    paymentTitle: string;
    paymentSubtitle: string;
    payerLabel: string;
    refLabel: string;
    refPlaceholder: string;
    amountLabel: string;
    notesLabel: string;
    confirmBtn: string;
    confirmingBtn: string;
    confirmedTitle: string;
    confirmedBody: string;
    refPrefix: string;
    payerPrefix: string;
    confirmedAtPrefix: string;
    viewPayoutStepper: string;
    invalidAmountError: string;
    confirmError: string;
    backHome: string;
  }
> = {
  en: {
    portalTitle: "Buyer Order Milestone & Payment Confirmation",
    portalSubtitle:
      "Read-only live view of production progress, quality inspection checks, and payment confirmation for the Women’s Self-Help Group.",
    loading: "Loading order milestones…",
    notFound: "We could not find this order link. Please check the order ID with the SHG coordinator.",
    orderValue: "Total Order Value",
    milestonesTitle: "Order Progress Milestones",
    stepOrder: "Order Recorded",
    stepProd: "Production Progress",
    stepQuality: "Quality Inspection",
    stepPayment: "Buyer Payment",
    progressTitle: "Live Production & Quality Readiness",
    workLogged: "Units Logged",
    qualityAccepted: "Quality Accepted",
    qualityChecksTitle: "Product Quality Checklist & Inspection Proof",
    paymentTitle: "Confirm Buyer Payment",
    paymentSubtitle:
      "Confirming payment unlocks the 'Buyer Paid' gate so the SHG can proceed with group-approved member payouts.",
    payerLabel: "Buyer / Organisation Name",
    refLabel: "Payment / UTR Reference",
    refPlaceholder: "e.g. UTR-43289102 or NEFT Ref",
    amountLabel: "Amount Paid (INR)",
    notesLabel: "Payment Note (optional)",
    confirmBtn: "Confirm Payment Sent",
    confirmingBtn: "Recording confirmation…",
    confirmedTitle: "Buyer Payment Confirmed",
    confirmedBody:
      "Thank you! The 'Buyer Paid' gate is now verified for this order.",
    refPrefix: "Payment Ref",
    payerPrefix: "Paid By",
    confirmedAtPrefix: "Confirmed",
    viewPayoutStepper: "View SHG Payout Stepper",
    invalidAmountError: "Please enter a valid positive INR payment amount.",
    confirmError: "Could not confirm payment.",
    backHome: "Visit UNNATI Overview",
  },
  mr: {
    portalTitle: "खरेदीदार ऑर्डर प्रगती आणि पेमेंट पुष्टी",
    portalSubtitle:
      "महिला बचत गटाच्या कामाची प्रगती, गुणवत्ता तपासणी आणि पेमेंट पुष्टी पाहण्यासाठी सुरक्षित पान.",
    loading: "ऑर्डर माहिती लोड होत आहे…",
    notFound: "ही ऑर्डर सापडली नाही. कृपया गट प्रमुखाकडे लिंक तपासा.",
    orderValue: "एकूण ऑर्डर रक्कम",
    milestonesTitle: "ऑर्डर टप्पे",
    stepOrder: "ऑर्डर नोंदवली",
    stepProd: "उत्पादन प्रगती",
    stepQuality: "गुणवत्ता तपासणी",
    stepPayment: "खरेदीदार पेमेंट",
    progressTitle: "उत्पादन आणि गुणवत्ता स्थिती",
    workLogged: "नोंदवलेले नग",
    qualityAccepted: "मंजूर नग",
    qualityChecksTitle: "गुणवत्ता तपासणी यादी आणि पुरावा",
    paymentTitle: "पेमेंट झाल्याची पुष्टी करा",
    paymentSubtitle:
      "पेमेंट पुष्टी केल्यानंतर बचत गटाच्या सदस्यांना मोबदला वितरित करण्याचा टप्पा खुला होतो.",
    payerLabel: "खरेदीदार / संस्थेचे नाव",
    refLabel: "पेमेंट / UTR संदर्भ क्रमांक",
    refPlaceholder: "उदा. UTR-43289102",
    amountLabel: "भरलेली रक्कम (INR)",
    notesLabel: "टीप (ऐच्छिक)",
    confirmBtn: "पेमेंट झाल्याची पुष्टी करा",
    confirmingBtn: "जतन करत आहे…",
    confirmedTitle: "पेमेंट पुष्टी पूर्ण झाली",
    confirmedBody: "धन्यवाद! या ऑर्डरसाठी खरेदीदार पेमेंट टप्पा पूर्ण झाला आहे.",
    refPrefix: "संदर्भ क्रमांक",
    payerPrefix: "पेमेंट करणारे",
    confirmedAtPrefix: "पुष्टी वेळ",
    viewPayoutStepper: "बचत गट मोबदला प्रगती पहा",
    invalidAmountError: "कृपया शून्यापेक्षा जास्त वैध INR रक्कम टाका.",
    confirmError: "पेमेंट पुष्टी नोंदवता आली नाही.",
    backHome: "उन्नती मुख्यपृष्ठ पहा",
  },
  hi: {
    portalTitle: "खरीदार ऑर्डर प्रगति और भुगतान पुष्टि",
    portalSubtitle:
      "महिला स्वयं सहायता समूह के उत्पादन, गुणवत्ता जांच और भुगतान पुष्टि को देखने के लिए सुरक्षित पेज।",
    loading: "ऑर्डर विवरण लोड हो रहा है…",
    notFound: "यह ऑर्डर नहीं मिला। कृपया समूह समन्वयक से लिंक जांचें।",
    orderValue: "कुल ऑर्डर मूल्य",
    milestonesTitle: "ऑर्डर प्रगति चरण",
    stepOrder: "ऑर्डर दर्ज",
    stepProd: "उत्पादन प्रगति",
    stepQuality: "गुणवत्ता जांच",
    stepPayment: "खरीदार भुगतान",
    progressTitle: "लाइव उत्पादन और गुणवत्ता स्थिति",
    workLogged: "दर्ज इकाइयाँ",
    qualityAccepted: "स्वीकृत इकाइयाँ",
    qualityChecksTitle: "गुणवत्ता जांच सूची और प्रमाण",
    paymentTitle: "खरीदार भुगतान की पुष्टि करें",
    paymentSubtitle:
      "भुगतान पुष्टि होने से 'खरीदार भुगतान' चरण पूरा होता है और समूह सदस्यों के भुगतान की प्रक्रिया आगे बढ़ती है।",
    payerLabel: "खरीदार / संस्था का नाम",
    refLabel: "भुगतान / UTR संदर्भ संख्या",
    refPlaceholder: "जैसे UTR-43289102",
    amountLabel: "भुगतान राशि (INR)",
    notesLabel: "टिप्पणी (वैकल्पिक)",
    confirmBtn: "भुगतान भेजने की पुष्टि करें",
    confirmingBtn: "पुष्टि सहेजी जा रही है…",
    confirmedTitle: "खरीदार भुगतान की पुष्टि हो गई",
    confirmedBody: "धन्यवाद! इस ऑर्डर के लिए खरीदार भुगतान चरण सत्यापित हो गया है।",
    refPrefix: "भुगतान संदर्भ",
    payerPrefix: "भुगतानकर्ता",
    confirmedAtPrefix: "पुष्टि समय",
    viewPayoutStepper: "समूह भुगतान प्रगति देखें",
    invalidAmountError: "कृपया 0 से अधिक सही INR भुगतान राशि दर्ज करें।",
    confirmError: "भुगतान की पुष्टि नहीं हो सकी।",
    backHome: "उन्नति होमपेज देखें",
  },
  kn: {
    portalTitle: "ಖರೀದಿದಾರರ ಆರ್ಡರ್ ಮೈಲಿಗಲ್ಲು ಮತ್ತು ಪಾವತಿ ದೃಢೀಕರಣ",
    portalSubtitle:
      "ಮಹಿಳಾ ಸ್ವ-ಸಹಾಯ ಗುಂಪಿನ ಉತ್ಪಾದನಾ ಪ್ರಗತಿ, ಗುಣಮಟ್ಟ ತಪಾಸಣೆ ಮತ್ತು ಪಾವತಿ ದೃಢೀಕರಣದ ಸುರಕ್ಷಿತ ನೇರ ನೋಟ.",
    loading: "ಆರ್ಡರ್ ಮೈಲಿಗಲ್ಲುಗಳನ್ನು ಲೋಡ್ ಮಾಡಲಾಗುತ್ತಿದೆ…",
    notFound: "ಈ ಆರ್ಡರ್ ಲಿಂಕ್ ಸಿಗಲಿಲ್ಲ. ದಯವಿಟ್ಟು SHG ಸಂಯೋಜಕರೊಂದಿಗೆ ಆರ್ಡರ್ ID ಪರಿಶೀಲಿಸಿ.",
    orderValue: "ಒಟ್ಟು ಆರ್ಡರ್ ಮೌಲ್ಯ",
    milestonesTitle: "ಆರ್ಡರ್ ಪ್ರಗತಿ ಮೈಲಿಗಲ್ಲುಗಳು",
    stepOrder: "ಆರ್ಡರ್ ದಾಖಲಾಗಿದೆ",
    stepProd: "ಉತ್ಪಾದನಾ ಪ್ರಗತಿ",
    stepQuality: "ಗುಣಮಟ್ಟ ತಪಾಸಣೆ",
    stepPayment: "ಖರೀದಿದಾರರ ಪಾವತಿ",
    progressTitle: "ನೇರ ಉತ್ಪಾದನೆ ಮತ್ತು ಗುಣಮಟ್ಟ ಸಿದ್ಧತೆ",
    workLogged: "ದಾಖಲಿಸಿದ ಘಟಕಗಳು",
    qualityAccepted: "ಗುಣಮಟ್ಟ ಸ್ವೀಕೃತ",
    qualityChecksTitle: "ಉತ್ಪನ್ನ ಗುಣಮಟ್ಟ ಪರಿಶೀಲನಾ ಪಟ್ಟಿ ಮತ್ತು ತಪಾಸಣೆ ಪುರಾವೆ",
    paymentTitle: "ಖರೀದಿದಾರರ ಪಾವತಿಯನ್ನು ದೃಢೀಕರಿಸಿ",
    paymentSubtitle:
      "ಪಾವತಿಯನ್ನು ದೃಢೀಕರಿಸುವುದರಿಂದ 'ಖರೀದಿದಾರರು ಪಾವತಿಸಿದ್ದಾರೆ' ಹಂತವು ಅನ್‌ಲಾಕ್ ಆಗುತ್ತದೆ ಮತ್ತು SHG ಗುಂಪು-ಅನುಮೋದಿತ ಸದಸ್ಯರ ಪಾವತಿಗಳನ್ನು ಮುಂದುವರಿಸಬಹುದು.",
    payerLabel: "ಖರೀದಿದಾರರು / ಸಂಸ್ಥೆಯ ಹೆಸರು",
    refLabel: "ಪಾವತಿ / UTR ಉಲ್ಲೇಖ",
    refPlaceholder: "ಉದಾ. UTR-43289102 ಅಥವಾ NEFT ಉಲ್ಲೇಖ",
    amountLabel: "ಪಾವತಿಸಿದ ಮೊತ್ತ (INR)",
    notesLabel: "ಪಾವತಿ ಟಿಪ್ಪಣಿ (ಐಚ್ಛಿಕ)",
    confirmBtn: "ಪಾವತಿ ಕಳುಹಿಸಿದನ್ನು ದೃಢೀಕರಿಸಿ",
    confirmingBtn: "ದೃಢೀಕರಣವನ್ನು ದಾಖಲಿಸಲಾಗುತ್ತಿದೆ…",
    confirmedTitle: "ಖರೀದಿದಾರರ ಪಾವತಿ ದೃಢೀಕರಿಸಲಾಗಿದೆ",
    confirmedBody:
      "ಧನ್ಯವಾದಗಳು! ಈ ಆರ್ಡರ್‌ಗಾಗಿ 'ಖರೀದಿದಾರರು ಪಾವತಿಸಿದ್ದಾರೆ' ಹಂತವು ಈಗ ಪರಿಶೀಲಿಸಲ್ಪಟ್ಟಿದೆ.",
    refPrefix: "ಪಾವತಿ ಉಲ್ಲೇಖ",
    payerPrefix: "ಪಾವತಿಸಿದವರು",
    confirmedAtPrefix: "ದೃಢೀಕರಿಸಿದ ಸಮಯ",
    viewPayoutStepper: "SHG ಪಾವತಿ ಹಂತಗಳನ್ನು ನೋಡಿ",
    invalidAmountError: "ದಯವಿಟ್ಟು ಮಾನ್ಯವಾದ ಧನಾತ್ಮಕ INR ಪಾವತಿ ಮೊತ್ತವನ್ನು ನಮೂದಿಸಿ.",
    confirmError: "ಪಾವತಿಯನ್ನು ದೃಢೀಕರಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.",
    backHome: "UNNATI ಮುಖಪುಟವನ್ನು ನೋಡಿ",
  },
};

export default function BuyerOrderMilestonePage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-4xl space-y-5 py-4">
          <div className="h-32 animate-pulse rounded-3xl bg-surface-ivory" />
          <div className="h-64 animate-pulse rounded-3xl bg-surface-ivory" />
        </div>
      }
    >
      <BuyerOrderMilestoneContent />
    </Suspense>
  );
}

function BuyerOrderMilestoneContent() {
  const params = useParams<{ orderId: string }>();
  const orderId = params?.orderId ?? "";
  const { locale } = useI18n();
  const { isAuthenticated, isHydrated, role } = useRole();
  const copy = BUYER_COPY[locale];
  const canViewPayoutStepper =
    isHydrated && isAuthenticated && (role === "leader" || role === "member");

  const [data, setData] = useState<BuyerMilestoneResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);

  const [payerName, setPayerName] = useState<string>("");
  const [paymentRef, setPaymentRef] = useState<string>("");
  const [paidAmount, setPaidAmount] = useState<string>("");
  const [notes, setNotes] = useState<string>("");
  const [buyerToken, setBuyerToken] = useState<string | undefined>(undefined);
  const [formError, setFormError] = useState<string | null>(null);
  const dynamicBuyerTexts = useMemo(() => {
    if (!data?.order) return [];
    return [
      data.order.title,
      data.order.buyerName,
      ...data.order.items.flatMap((it) => it.qualityChecklist.map((c) => c.label)),
    ];
  }, [data]);
  const tx = useTranslatedTextLookup(dynamicBuyerTexts, locale);

  useEffect(() => {
    let active = true;
    const init = async () => {
      if (!orderId) {
        setLoading(false);
        return;
      }
      const queryToken =
        typeof window !== "undefined"
          ? new URLSearchParams(window.location.search).get("token")?.trim() || undefined
          : undefined;
      if (active) {
        setBuyerToken(queryToken);
      }
      try {
        const res = await apiClient.getBuyerOrderMilestone(orderId, {
          locale,
          token: queryToken,
        });
        if (!active) return;
        setData(res);
        setPayerName(res.order.buyerName);
        setPaidAmount(
          res.remainingBalance && Number(res.remainingBalance) > 0
            ? res.remainingBalance
            : res.order.totalAmount
        );
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : copy.notFound);
      } finally {
        if (active) setLoading(false);
      }
    };
    void init();
    return () => {
      active = false;
    };
  }, [copy.notFound, locale, orderId]);

  const handleConfirmPayment = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!data) return;
    setFormError(null);
    const cleanRef = paymentRef.trim();
    if (
      cleanRef.length < 4 ||
      !/^[A-Za-z0-9][A-Za-z0-9._:/-]{3,119}$/.test(cleanRef) ||
      (cleanRef.match(/\d/g)?.length ?? 0) < 2
    ) {
      setFormError(
        locale === "mr"
          ? "कृपया वैध UTR / बँक संदर्भ क्रमांक टाका (किमान ४ अक्षरे आणि २ अंक)."
          : locale === "hi"
          ? "कृपया मान्य UTR / बैंक संदर्भ संख्या दर्ज करें (कम से कम 4 अक्षर और 2 अंक)।"
          : locale === "kn"
          ? "ದಯವಿಟ್ಟು ಮಾನ್ಯವಾದ UTR / ಬ್ಯಾಂಕ್ ವಹಿವಾಟು ಉಲ್ಲೇಖವನ್ನು ನಮೂದಿಸಿ (ಕನಿಷ್ಠ 4 ಅಕ್ಷರಗಳು ಮತ್ತು ಕನಿಷ್ಠ 2 ಅಂಕಿಗಳು)."
          : "Please enter a valid UTR / bank transaction reference (min 4 characters with at least 2 digits)."
      );
      return;
    }
    const defaultAmt =
      data.remainingBalance && Number(data.remainingBalance) > 0
        ? data.remainingBalance
        : data.order.totalAmount;
    const trimmedAmt = paidAmount.trim() || defaultAmt;
    const parsedAmt = Number(trimmedAmt);
    if (!Number.isFinite(parsedAmt) || parsedAmt <= 0) {
      setFormError(copy.invalidAmountError);
      return;
    }

    setSubmitting(true);
    try {
      const updated = await apiClient.confirmBuyerPayment(
        data.order.id,
        {
          payerName: payerName.trim() || data.order.buyerName,
          paymentRef: cleanRef,
          paidAmount: parsedAmt.toFixed(2),
          notes: notes.trim() || undefined,
          paymentToken: buyerToken,
        },
        { locale, token: buyerToken }
      );
      setData(updated);
      setPaymentRef("");
      setNotes("");
      if (updated.remainingBalance && Number(updated.remainingBalance) > 0) {
        setPaidAmount(updated.remainingBalance);
      }
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : copy.confirmError
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl space-y-5 py-4">
        <div className="h-32 animate-pulse rounded-3xl bg-surface-ivory" />
        <div className="h-64 animate-pulse rounded-3xl bg-surface-ivory" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="mx-auto max-w-2xl py-8">
        <Card className="border-border-warm bg-surface-ivory shadow-none">
          <CardContent className="space-y-4 p-8 text-center">
            <AlertCircle className="mx-auto size-10 text-destructive" />
            <p className="text-base font-semibold text-ink-plum">
              {error ?? copy.notFound}
            </p>
            <Button
              variant="outline"
              className="min-h-11 rounded-full border-border-warm sm:min-h-9"
              nativeButton={false}
              render={<Link href="/" />}
            >
              {copy.backHome}
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const { order, readiness } = data;
  const prodPct =
    readiness.ordered_quantity > 0
      ? Math.min(
          100,
          Math.round((readiness.logged_quantity / readiness.ordered_quantity) * 100)
        )
      : 0;
  const qualPct =
    readiness.ordered_quantity > 0
      ? Math.min(
          100,
          Math.round((readiness.accepted_quantity / readiness.ordered_quantity) * 100)
        )
      : 0;

  const milestones = [
    { label: copy.stepOrder, done: true, icon: ShoppingBag },
    { label: copy.stepProd, done: prodPct >= 100, icon: Clock },
    { label: copy.stepQuality, done: data.qualityPassed, icon: ShieldCheck },
    { label: copy.stepPayment, done: data.buyerPaid, icon: CreditCard },
  ];

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      {/* Header Summary */}
      <Card className="border-border-warm bg-surface-ivory shadow-none">
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0 flex-1 space-y-1">
              <p className="text-xs font-semibold tracking-wider text-accent-terracotta uppercase">
                {copy.portalTitle}
              </p>
              <CardTitle className="font-sans text-2xl font-bold text-ink-plum">
                {order.code} — {tx(order.title)}
              </CardTitle>
              <CardDescription className="text-sm text-ink-body">
                {tx(order.buyerName)} · {localizeCategoryLabel(order.categoryLabel, locale)} ·{" "}
                {locale === "mr"
                  ? `अंतिम तारीख ${formatShortDate(order.dueDate, locale)}`
                  : locale === "hi"
                  ? `अंतिम तिथि ${formatShortDate(order.dueDate, locale)}`
                  : locale === "kn"
                  ? `ಕೊನೆಯ ದಿನಾಂಕ ${formatShortDate(order.dueDate, locale)}`
                  : `Due ${formatShortDate(order.dueDate, locale)}`}
              </CardDescription>
            </div>
            <div className="w-full rounded-2xl bg-canvas-peach/70 px-5 py-3 text-left sm:w-auto sm:text-right">
              <p className="text-xs text-muted-foreground">{copy.orderValue}</p>
              <p className="mt-0.5 font-sans text-2xl font-bold text-ink-plum tabular-nums">
                {formatInrAmount(order.totalAmount)}
              </p>
            </div>
          </div>
          <p className="pt-1 text-xs text-muted-foreground">{copy.portalSubtitle}</p>
        </CardHeader>
      </Card>

      {/* 4 Milestone Chips */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {milestones.map((step) => {
          const Icon = step.icon;
          return (
            <div
              key={step.label}
              className={`flex items-center gap-3 rounded-2xl border p-4 ${
                step.done
                  ? "border-accent-terracotta/50 bg-surface-ivory text-ink-plum"
                  : "border-border-warm/60 bg-surface-ivory/60 text-muted-foreground"
              }`}
            >
              <div
                className={`flex size-10 shrink-0 items-center justify-center rounded-full ${
                  step.done
                    ? "bg-accent-terracotta text-white"
                    : "bg-canvas-peach text-ink-body"
                }`}
              >
                <Icon className="size-4" />
              </div>
              <div>
                <p className="text-sm font-semibold text-ink-plum">{step.label}</p>
                <p className="text-xs">
                  {step.done
                    ? locale === "mr"
                      ? "पडताळणी पूर्ण"
                      : locale === "hi"
                      ? "सत्यापित"
                      : locale === "kn"
                      ? "ಪರಿಶೀಲಿಸಲಾಗಿದೆ"
                      : "Verified"
                    : locale === "mr"
                    ? "काम सुरू आहे"
                    : locale === "hi"
                    ? "प्रगति में"
                    : locale === "kn"
                    ? "ಪ್ರಗತಿಯಲ್ಲಿದೆ"
                    : "In progress"}
                </p>
              </div>
            </div>
          );
        })}
      </div>

      {/* Live Progress & Checklist */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="min-w-0 border-border-warm bg-surface-ivory shadow-none lg:col-span-6">
          <CardHeader>
            <CardTitle className="font-sans text-lg font-semibold text-ink-plum">
              {copy.progressTitle}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            <ProgressMetric
              label={`${copy.workLogged} (${readiness.logged_quantity}/${readiness.ordered_quantity})`}
              percent={prodPct}
              tone="terra"
            />
            <ProgressMetric
              label={`${copy.qualityAccepted} (${readiness.accepted_quantity}/${readiness.ordered_quantity})`}
              percent={qualPct}
              tone="plum"
            />
            <div className="space-y-2 border-t border-border-warm/70 pt-3">
              <p className="text-xs font-semibold tracking-wide text-ink-plum uppercase">
                {copy.qualityChecksTitle}
              </p>
              {order.items.map((item) => (
                <div key={item.id} className="space-y-1.5 rounded-xl bg-canvas-peach/35 p-3">
                  <p className="text-xs font-semibold text-ink-plum">
                    {item.productName} ({item.quantity} {item.unit.label})
                  </p>
                  {item.qualityChecklist.map((chk) => (
                    <div
                      key={chk.id}
                      className="flex items-center gap-2 text-xs text-ink-body"
                    >
                      <CheckSquare
                        className={`size-3.5 shrink-0 ${
                          chk.passed
                            ? "text-accent-terracotta"
                            : "text-muted-foreground"
                        }`}
                      />
                      <span>{tx(chk.label)}</span>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* Payment Confirmation Card */}
        <Card className="min-w-0 border-border-warm bg-surface-ivory shadow-none lg:col-span-6">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 font-sans text-lg font-semibold text-ink-plum">
              <CreditCard className="size-5 text-accent-terracotta" />
              {data.buyerPaid ? copy.confirmedTitle : copy.paymentTitle}
            </CardTitle>
            <CardDescription className="text-xs text-ink-body">
              {data.buyerPaid ? copy.confirmedBody : copy.paymentSubtitle}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {data.buyerPaid ? (
              <div
                data-testid="buyer-payment-confirmed-banner"
                className="space-y-3 rounded-2xl border border-[#BDD3B9] bg-[#E6EFE4] p-5 text-sm text-[#244D32]"
              >
                <div className="flex items-center gap-2 font-bold">
                  <CheckCircle2 className="size-5 shrink-0" />
                  <span>{copy.confirmedTitle}</span>
                </div>
                <div className="space-y-1 text-xs">
                  {data.payerName && (
                    <p>
                      <span className="font-semibold">{copy.payerPrefix}:</span>{" "}
                      {data.payerName}
                    </p>
                  )}
                  {data.paymentRef && (
                    <p className="font-mono break-all">
                      <span className="font-sans font-semibold">
                        {copy.refPrefix}:
                      </span>{" "}
                      {data.paymentRef}
                    </p>
                  )}
                  {data.paidAmount && (
                    <p className="tabular-nums">
                      <span className="font-semibold">{copy.amountLabel}:</span>{" "}
                      {formatInrAmount(data.paidAmount)}
                    </p>
                  )}
                  {data.paymentConfirmedAt && (
                    <p className="text-[11px] opacity-85">
                      {copy.confirmedAtPrefix} {formatTimeAgoOrClock(data.paymentConfirmedAt)}
                    </p>
                  )}
                </div>
                {canViewPayoutStepper && (
                  <div className="pt-2">
                    <Button
                      variant="outline"
                      size="sm"
                      className="min-h-11 w-full rounded-full border-[#244D32]/30 bg-white text-[#244D32] sm:min-h-8 sm:w-auto"
                      nativeButton={false}
                      render={<Link href="/payouts" />}
                    >
                      <ExternalLink className="size-3.5" />
                      {copy.viewPayoutStepper}
                    </Button>
                  </div>
                )}
              </div>
            ) : (
              <form onSubmit={handleConfirmPayment} className="space-y-4">
                {data.paymentStatus === "partial" && data.payments && data.payments.length > 0 && (
                  <div
                    data-testid="buyer-partial-installments-box"
                    className="space-y-2 rounded-2xl border border-[#E5B88B] bg-[#FFF8F0] p-3.5 text-xs text-[#7A3E0A]"
                  >
                    <p className="font-bold">
                      {locale === "mr"
                        ? `अंशतः पेमेंट भरले: ${formatInrAmount(data.totalPaidAmount || "0.00")} · बाकी: ${formatInrAmount(data.remainingBalance || data.order.totalAmount)}`
                        : locale === "hi"
                        ? `आंशिक भुगतान दर्ज: ${formatInrAmount(data.totalPaidAmount || "0.00")} · शेष: ${formatInrAmount(data.remainingBalance || data.order.totalAmount)}`
                        : locale === "kn"
                        ? `ಭಾಗಶಃ ಪಾವತಿ ದಾಖಲಾಗಿದೆ: ${formatInrAmount(data.totalPaidAmount || "0.00")} · ಬಾಕಿ ಮೊತ್ತ: ${formatInrAmount(data.remainingBalance || data.order.totalAmount)}`
                        : `Partial payment recorded: ${formatInrAmount(data.totalPaidAmount || "0.00")} · Remaining balance: ${formatInrAmount(data.remainingBalance || data.order.totalAmount)}`}
                    </p>
                    <ul className="space-y-1 text-[11px]">
                      {data.payments.map((inst) => (
                        <li key={inst.id} className="font-mono break-all">
                          • {inst.paymentRef} — {formatInrAmount(inst.paidAmount)}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                <div className="space-y-1.5">
                  <label
                    htmlFor="buyer-payer-name"
                    className="block text-xs font-semibold text-ink-plum"
                  >
                    {copy.payerLabel}
                  </label>
                  <input
                    id="buyer-payer-name"
                    name="payerName"
                    type="text"
                    required
                    value={payerName}
                    onChange={(e) => setPayerName(e.target.value)}
                    className="min-h-11 w-full rounded-xl border border-border-warm bg-canvas-peach/40 px-3.5 text-sm text-ink-plum"
                  />
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="buyer-payment-ref"
                      className="block text-xs font-semibold text-ink-plum"
                    >
                      {copy.refLabel}
                    </label>
                    <input
                      id="buyer-payment-ref"
                      name="paymentRef"
                      type="text"
                      required
                      minLength={4}
                      value={paymentRef}
                      onChange={(e) => {
                        setPaymentRef(e.target.value);
                        if (formError) setFormError(null);
                      }}
                      placeholder={copy.refPlaceholder}
                      className="min-h-11 w-full rounded-xl border border-border-warm bg-canvas-peach/40 px-3.5 font-mono text-sm text-ink-plum"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label
                      htmlFor="buyer-paid-amount"
                      className="block text-xs font-semibold text-ink-plum"
                    >
                      {copy.amountLabel}
                    </label>
                    <input
                      id="buyer-paid-amount"
                      name="paidAmount"
                      type="number"
                      min="0.01"
                      step="0.01"
                      required
                      inputMode="decimal"
                      value={paidAmount}
                      onChange={(e) => {
                        setPaidAmount(e.target.value);
                        if (formError) setFormError(null);
                      }}
                      className="min-h-11 w-full rounded-xl border border-border-warm bg-canvas-peach/40 px-3.5 font-mono text-sm text-ink-plum tabular-nums"
                    />
                  </div>
                </div>

                {formError && (
                  <p
                    role="alert"
                    className="rounded-xl border border-destructive/40 bg-destructive/10 px-3.5 py-2 text-xs font-medium text-destructive"
                  >
                    {formError}
                  </p>
                )}

                <div className="space-y-1.5">
                  <label
                    htmlFor="buyer-payment-notes"
                    className="block text-xs font-semibold text-ink-plum"
                  >
                    {copy.notesLabel}
                  </label>
                  <textarea
                    id="buyer-payment-notes"
                    name="notes"
                    rows={2}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="w-full rounded-xl border border-border-warm bg-canvas-peach/40 p-3 text-sm text-ink-plum"
                  />
                </div>

                <Button
                  type="submit"
                  disabled={submitting}
                  data-testid="confirm-buyer-payment-btn"
                  className="min-h-12 h-auto w-full rounded-full bg-accent-terracotta px-6 py-2.5 whitespace-normal text-center text-sm font-semibold text-white hover:opacity-95"
                >
                  {submitting ? copy.confirmingBtn : copy.confirmBtn}
                </Button>
              </form>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
