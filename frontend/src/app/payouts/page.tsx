"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Banknote,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Flag,
  Lock,
  RefreshCw,
  Share2,
  ShieldCheck,
  Smartphone,
  Volume2,
  VolumeX,
  Wallet,
  X,
} from "lucide-react";
import { ShareSlipModal } from "@/components/share/ShareSlipModal";
import { QRCodeSVG } from "qrcode.react";
import type { PayoutSlipData } from "@/lib/share-slip";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { apiClient, getAuthToken, isMockModeEnabled } from "@/lib/api";
import { resolveActiveMemberIdentity } from "@/lib/approvals-quorum";
import { useTranslatedTextLookup } from "@/lib/dynamic-translate";
import { formatInrAmount, formatTimeAgoOrClock } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { usePageReadAloud, useReadAloud } from "@/lib/read-aloud-context";
import { buildPayoutsReadAloudSummary } from "@/lib/read-aloud-summaries";
import { useRole } from "@/lib/role-context";
import { resolveMemberPhone } from "@/lib/sms-share";
import { buildUpiPaymentUri } from "@/lib/upi";
import {
  buildOrderPayrollCsv,
  buildOrderPayrollPdfLines,
  buildSimplePdfBytes,
  triggerDownload,
} from "@/lib/payout-exports";
import {
  localizePayoutExplanation,
  localizeUnitLabel,
  PAYOUTS_PAGE_COPY,
} from "@/lib/workspace-pages-i18n";
import type {
  DisputeRecord,
  MemberPayoutItem,
  OrderPayoutSummary,
  PayoutStage,
  RolePayoutOverviewResponse,
} from "@/types/api";

const STAGE_INDEX: Record<PayoutStage, number> = {
  work_done: 0,
  quality_passed: 1,
  buyer_paid: 2,
  payout_approved: 3,
};

interface ActiveUpiModalState {
  orderId: string;
  orderCode?: string;
  orderTitle: string;
  recipientId: string;
  recipientName: string;
  recipientRole: "member" | "quality_checker" | "leader";
  amount: string;
  upiId: string;
  utr: string;
}

function getOrderHeadlineStatus(
  summary: OrderPayoutSummary,
  role: "leader" | "member" | "quality_checker"
): "verified_paid" | "awaiting_cash_confirm" | "pending" {
  const statuses: string[] = [];
  if (role === "quality_checker") {
    if (summary.qcFeeItem) statuses.push(summary.qcFeeItem.settlementStatus);
  } else if (role === "member") {
    for (const m of summary.items) {
      statuses.push(m.settlementStatus ?? "pending");
    }
  } else {
    for (const m of summary.items.filter((it) => it.recipientRole !== "leader")) {
      statuses.push(m.settlementStatus ?? "pending");
    }
    if (summary.qcFeeItem) statuses.push(summary.qcFeeItem.settlementStatus);
    if (summary.leaderFeeItem) statuses.push(summary.leaderFeeItem.settlementStatus);
  }

  if (statuses.length === 0) return "pending";
  if (statuses.every((s) => s === "verified_paid")) return "verified_paid";
  if (statuses.some((s) => s === "awaiting_cash_confirm")) {
    return "awaiting_cash_confirm";
  }
  return "pending";
}

export default function PayoutsPage() {
  const { locale } = useI18n();
  const { role, demoAccountName, isHydrated, userProfile } = useRole();
  const copy = PAYOUTS_PAGE_COPY[locale];

  const isLeader = role === "leader";
  const isChecker = role === "quality_checker";
  const isMember = role === "member";

  const [demoAccounts, setDemoAccounts] = useState<
    Array<{ memberId: string; role: string; displayName: string }>
  >([]);
  const [memberUpiById, setMemberUpiById] = useState<Record<string, string>>({});

  const [overview, setOverview] = useState<RolePayoutOverviewResponse | null>(null);
  const [expandedOrderId, setExpandedOrderId] = useState<string>("");
  const [expandedMemberKeys, setExpandedMemberKeys] = useState<Record<string, boolean>>({});
  const [expandedDisputesOrderId, setExpandedDisputesOrderId] = useState<string | null>(null);
  const [disputesByOrder, setDisputesByOrder] = useState<Record<string, DisputeRecord[]>>({});
  const [buyerPortalPaths, setBuyerPortalPaths] = useState<Record<string, string>>({});

  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  const [approvingOrderId, setApprovingOrderId] = useState<string | null>(null);
  const [settlingKey, setSettlingKey] = useState<string | null>(null);
  const [confirmingCashKey, setConfirmingCashKey] = useState<string | null>(null);

  const [upiModal, setUpiModal] = useState<ActiveUpiModalState | null>(null);
  const [copiedUpi, setCopiedUpi] = useState<boolean>(false);
  const [activeSlip, setActiveSlip] = useState<PayoutSlipData | null>(null);

  // Dispute composer & resolution state
  const [showDisputeForm, setShowDisputeForm] = useState<boolean>(false);
  const [disputeMemberId, setDisputeMemberId] = useState<string>("");
  const [disputeReason, setDisputeReason] = useState<string>("");
  const [submittingDispute, setSubmittingDispute] = useState<boolean>(false);
  const [resolveTargetId, setResolveTargetId] = useState<string | null>(null);
  const [resolveNotes, setResolveNotes] = useState<string>("");
  const [resolveBonus, setResolveBonus] = useState<string>("0.00");
  const [resolveDeduction, setResolveDeduction] = useState<string>("0.00");
  const [resolvingDisputeId, setResolvingDisputeId] = useState<string | null>(null);

  const {
    speak,
    stop,
    isSpeaking: globalIsSpeaking,
    isLoading: globalIsLoading,
    activeId: globalActiveId,
  } = useReadAloud();
  const [speechBanner, setSpeechBanner] = useState<string | null>(null);
  const speakingId =
    (globalIsSpeaking || globalIsLoading) && globalActiveId?.startsWith("payout-")
      ? globalActiveId.slice("payout-".length)
      : null;

  const activeMember = useMemo(
    () =>
      resolveActiveMemberIdentity({
        role,
        demoAccountName,
        authToken: isHydrated ? getAuthToken() : null,
        demoAccounts,
      }),
    [demoAccountName, demoAccounts, isHydrated, role]
  );
  const effectiveMemberId = userProfile?.user_id || activeMember.memberId;

  const orderTitles = useMemo(
    () => (overview?.orders ?? []).map((o) => o.order_title || ""),
    [overview?.orders]
  );
  const tx = useTranslatedTextLookup(orderTitles, locale);

  const loadDisputesForOrder = useCallback(
    async (orderId: string) => {
      if (!orderId) return;
      try {
        const list = await apiClient.listOrderDisputes(orderId, { role, locale });
        setDisputesByOrder((prev) => ({ ...prev, [orderId]: list }));
      } catch {
        // Keep current state cleanly
      }
    },
    [locale, role]
  );

  const fetchOverviewBundle = useCallback(async () => {
    const [ov, accountsRes, membersRes] = await Promise.all([
      apiClient.listRolePayouts({
        role,
        locale,
        memberId: effectiveMemberId,
      }),
      apiClient.getDemoAccounts().catch(() => null),
      apiClient.listMembers({ role, locale }).catch(() => []),
    ]);
    return { ov, accountsRes, membersRes };
  }, [effectiveMemberId, locale, role]);

  const applyOverviewBundle = useCallback(
    (
      bundle: {
        ov: RolePayoutOverviewResponse;
        accountsRes: Awaited<ReturnType<typeof apiClient.getDemoAccounts>> | null;
        membersRes: Awaited<ReturnType<typeof apiClient.listMembers>>;
      },
      preserveExpanded: boolean
    ) => {
      const { ov, accountsRes, membersRes } = bundle;
      setOverview(ov);
      if (accountsRes?.accounts?.length) {
        setDemoAccounts(
          accountsRes.accounts.map((acc) => ({
            memberId: acc.memberId,
            role: acc.role,
            displayName: acc.displayName,
          }))
        );
      }
      if (membersRes.length > 0) {
        const upiMap: Record<string, string> = {};
        for (const m of membersRes) {
          if (m.upiId?.trim()) upiMap[m.id] = m.upiId.trim();
        }
        setMemberUpiById(upiMap);
      }
      setExpandedOrderId((prev) => {
        if (preserveExpanded && prev && ov.orders.some((o) => o.order_id === prev)) {
          return prev;
        }
        const preferred = ov.orders.find((o) => o.buyer_paid) ?? ov.orders[0];
        return preferred?.order_id ?? "";
      });
    },
    []
  );

  const loadOverview = useCallback(
    async (preserveExpanded = true) => {
      setLoading(true);
      setError(null);
      try {
        const bundle = await fetchOverviewBundle();
        applyOverviewBundle(bundle, preserveExpanded);
      } catch (err) {
        setError(err instanceof Error ? err.message : copy.loadError);
      } finally {
        setLoading(false);
      }
    },
    [applyOverviewBundle, copy.loadError, fetchOverviewBundle]
  );

  useEffect(() => {
    let active = true;
    fetchOverviewBundle()
      .then((bundle) => {
        if (!active) return;
        setError(null);
        applyOverviewBundle(bundle, false);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : copy.loadError);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [applyOverviewBundle, copy.loadError, fetchOverviewBundle]);

  useEffect(() => {
    if (!expandedOrderId || isMockModeEnabled() || buyerPortalPaths[expandedOrderId]) {
      return;
    }
    if (!isLeader) return;
    let active = true;
    apiClient
      .getBuyerPaymentLink(expandedOrderId, { role, locale })
      .then((res) => {
        if (!active || !res?.path) return;
        setBuyerPortalPaths((prev) => ({ ...prev, [expandedOrderId]: res.path }));
      })
      .catch(() => {
        // Fallback path works automatically
      });
    return () => {
      active = false;
    };
  }, [buyerPortalPaths, expandedOrderId, isLeader, locale, role]);

  const activeSummary = useMemo(() => {
    const list = overview?.orders ?? [];
    return (
      list.find((o) => o.order_id === expandedOrderId) ??
      list[0] ??
      null
    );
  }, [expandedOrderId, overview?.orders]);

  const payoutsPageSummary = useMemo(() => {
    const title = activeSummary?.order_title ? tx(activeSummary.order_title) : "";
    return buildPayoutsReadAloudSummary({
      locale,
      orderTitle: title,
      summary: activeSummary,
      isMemberRole: isMember,
      isCheckerRole: isChecker,
      activeMemberId: effectiveMemberId,
    });
  }, [activeSummary, effectiveMemberId, isChecker, isMember, locale, tx]);

  usePageReadAloud(payoutsPageSummary);

  const handleReadAloud = (trackKey: string, speakerName: string, text: string) => {
    const trackId = `payout-${trackKey}`;
    if ((globalIsSpeaking || globalIsLoading) && globalActiveId === trackId) {
      stop();
      setSpeechBanner(null);
      return;
    }
    setSpeechBanner(copy.speechReadingNow(speakerName));
    void speak(text, trackId);
  };

  const handleApproveRelease = async (orderId: string) => {
    setApprovingOrderId(orderId);
    setNotice(null);
    try {
      await apiClient.approvePayoutRelease(orderId, { role, locale });
      await loadOverview(true);
    } catch (err) {
      setNotice({
        kind: "error",
        text: err instanceof Error ? err.message : copy.approveError,
      });
    } finally {
      setApprovingOrderId(null);
    }
  };

  const handleMarkCashPaid = async (
    orderId: string,
    recipientId: string,
    recipientRole: "member" | "quality_checker" | "leader",
    upiId?: string | null
  ) => {
    const key = `${orderId}::${recipientRole}::${recipientId}`;
    setSettlingKey(key);
    setNotice(null);
    try {
      await apiClient.settleOrderPayout(
        orderId,
        {
          recipientId,
          recipientRole,
          paymentMode: "cash",
          upiId: upiId ?? null,
        },
        { role, locale, memberId: effectiveMemberId }
      );
      await loadOverview(true);
      setNotice({ kind: "success", text: copy.tracker.settlementSuccess });
    } catch (err) {
      setNotice({
        kind: "error",
        text: err instanceof Error ? err.message : copy.tracker.settlementError,
      });
    } finally {
      setSettlingKey(null);
    }
  };

  const handleConfirmUpiSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!upiModal) return;
    const trimmedUtr = upiModal.utr.trim();
    if (trimmedUtr.length < 6) {
      setNotice({ kind: "error", text: copy.tracker.utrMinError });
      return;
    }
    const key = `${upiModal.orderId}::${upiModal.recipientRole}::${upiModal.recipientId}`;
    setSettlingKey(key);
    setNotice(null);
    try {
      await apiClient.settleOrderPayout(
        upiModal.orderId,
        {
          recipientId: upiModal.recipientId,
          recipientRole: upiModal.recipientRole,
          paymentMode: "upi",
          upiId: upiModal.upiId.trim() || null,
          utrReference: trimmedUtr,
        },
        { role, locale, memberId: effectiveMemberId }
      );
      setUpiModal(null);
      await loadOverview(true);
      setNotice({ kind: "success", text: copy.tracker.settlementSuccess });
    } catch (err) {
      setNotice({
        kind: "error",
        text: err instanceof Error ? err.message : copy.tracker.settlementError,
      });
    } finally {
      setSettlingKey(null);
    }
  };

  const handleConfirmCashReceipt = async (
    orderId: string,
    recipientId: string,
    recipientRole: "member" | "quality_checker" | "leader"
  ) => {
    const key = `${orderId}::${recipientRole}::${recipientId}`;
    setConfirmingCashKey(key);
    setNotice(null);
    try {
      await apiClient.confirmOrderCashReceipt(
        orderId,
        { recipientId, recipientRole },
        { role, locale, memberId: effectiveMemberId }
      );
      await loadOverview(true);
      setNotice({ kind: "success", text: copy.tracker.settlementSuccess });
    } catch (err) {
      setNotice({
        kind: "error",
        text: err instanceof Error ? err.message : copy.tracker.settlementError,
      });
    } finally {
      setConfirmingCashKey(null);
    }
  };

  const handleCreateDispute = async (
    e: React.FormEvent<HTMLFormElement>,
    orderId: string
  ) => {
    e.preventDefault();
    if (!orderId || submittingDispute) return;
    const trimmed = disputeReason.trim();
    if (trimmed.length < 3) {
      setNotice({ kind: "error", text: copy.disputes.minReasonError });
      return;
    }
    setSubmittingDispute(true);
    setNotice(null);
    try {
      const created = await apiClient.createOrderDispute(
        orderId,
        {
          ...(disputeMemberId ? { memberId: disputeMemberId } : {}),
          reason: trimmed,
        },
        { role, locale }
      );
      setDisputesByOrder((prev) => ({
        ...prev,
        [orderId]: [created, ...(prev[orderId] ?? [])],
      }));
      setDisputeReason("");
      setShowDisputeForm(false);
      await loadOverview(true);
      setNotice({ kind: "success", text: copy.disputes.submitSuccess });
    } catch (err) {
      setNotice({
        kind: "error",
        text: err instanceof Error ? err.message : copy.disputes.submitError,
      });
    } finally {
      setSubmittingDispute(false);
    }
  };

  const handleResolveDispute = async (
    e: React.FormEvent<HTMLFormElement>,
    orderId: string,
    disputeId: string
  ) => {
    e.preventDefault();
    if (!orderId || !disputeId || resolvingDisputeId) return;
    const notes = resolveNotes.trim();
    if (notes.length < 3) {
      setNotice({ kind: "error", text: copy.disputes.minReasonError });
      return;
    }
    setResolvingDisputeId(disputeId);
    setNotice(null);
    try {
      const updated = await apiClient.resolveOrderDispute(
        orderId,
        disputeId,
        {
          resolutionNotes: notes,
          bonusAmount: resolveBonus.trim() || "0.00",
          deductionAmount: resolveDeduction.trim() || "0.00",
        },
        { role, locale }
      );
      setDisputesByOrder((prev) => ({
        ...prev,
        [orderId]: (prev[orderId] ?? []).map((item) =>
          item.id === disputeId ? updated : item
        ),
      }));
      setResolveTargetId(null);
      setResolveNotes("");
      setResolveBonus("0.00");
      setResolveDeduction("0.00");
      await loadOverview(true);
      setNotice({ kind: "success", text: copy.disputes.resolveSuccess });
    } catch (err) {
      setNotice({
        kind: "error",
        text: err instanceof Error ? err.message : copy.disputes.resolveError,
      });
    } finally {
      setResolvingDisputeId(null);
    }
  };

  const handleExportPayrollCsv = (
    targetOrders: OrderPayoutSummary[],
    filePrefix: string
  ) => {
    if (targetOrders.length === 0) return;
    const csv = buildOrderPayrollCsv(targetOrders, locale);
    triggerDownload(csv, `${filePrefix}.csv`, "text/csv;charset=utf-8");
  };

  const handleExportPayrollPdf = (
    targetOrders: OrderPayoutSummary[],
    filePrefix: string
  ) => {
    if (targetOrders.length === 0) return;
    const { title, subtitle, lines } = buildOrderPayrollPdfLines(targetOrders);
    const bytes = buildSimplePdfBytes(title, subtitle, lines);
    triggerDownload(new Uint8Array(bytes).buffer, `${filePrefix}.pdf`, "application/pdf");
  };

  const openShareSlipForMember = (
    orderSummary: OrderPayoutSummary,
    item: MemberPayoutItem
  ) => {
    const unitName = localizeUnitLabel(
      item.unit_label || orderSummary.unit_label || "units",
      locale
    );
    const netNow = item.total_payable_now ?? item.net_payout;
    const stageIdx = STAGE_INDEX[orderSummary.stage];
    const stageLabel = copy.steps[stageIdx]?.title ?? orderSummary.stage;
    const explanation = localizePayoutExplanation(item, unitName, locale);
    const resolvedUpi =
      item.upiId ||
      memberUpiById[item.member_id] ||
      (item.member_id === effectiveMemberId ? userProfile?.upi_id || undefined : undefined);

    setActiveSlip({
      kind: "payout",
      orderTitle: tx(orderSummary.order_title || "SHG Order"),
      orderCode: orderSummary.order_code,
      memberId: item.member_id,
      memberName: item.member_name,
      memberPhone: resolveMemberPhone(item.member_id, item.member_name),
      taskName: item.task_name,
      acceptedUnits: item.accepted_quantity,
      reworkUnits: item.rework_quantity,
      unitLabel: unitName,
      pieceRateInr: formatInrAmount(item.piece_rate),
      grossAmountInr: formatInrAmount(item.grade_a_pay ?? item.gross_piece_earnings),
      bonusInr: formatInrAmount(item.rejected_stipend_pay ?? item.bonus),
      deductionsInr: formatInrAmount(item.deductions ?? "0.00"),
      netPayoutInr: formatInrAmount(netNow),
      stageLabel,
      explanation,
      qualityPassed: orderSummary.quality_passed,
      buyerPaid: orderSummary.buyer_paid,
      quorumApproved: orderSummary.quorum_approved,
      defaultUpiId: resolvedUpi,
      defaultUpiRef: item.utrReference ?? undefined,
    });
  };

  const renderSettlementBadge = (
    status: "pending" | "awaiting_cash_confirm" | "verified_paid" | undefined,
    mode: "upi" | "cash" | undefined,
    utr?: string | null
  ) => {
    if (status === "verified_paid") {
      return (
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge className="h-auto rounded-full bg-[#E6EFE4] px-2.5 py-0.5 text-left text-[11px] font-semibold whitespace-normal text-[#244D32] hover:bg-[#E6EFE4]">
            ✓ {copy.tracker.statusVerifiedPaid} ·{" "}
            {mode === "upi" ? copy.tracker.modeUpi : copy.tracker.modeCash}
          </Badge>
          {utr && (
            <span className="font-mono text-[11px] text-ink-body">
              {copy.tracker.utrTag(utr)}
            </span>
          )}
        </div>
      );
    }
    if (status === "awaiting_cash_confirm") {
      return (
        <Badge className="h-auto rounded-full bg-[#FBF2DB] px-2.5 py-0.5 text-left text-[11px] font-semibold whitespace-normal text-[#7D510D] hover:bg-[#FBF2DB]">
          {copy.tracker.statusAwaitingCash}
        </Badge>
      );
    }
    return (
      <Badge
        variant="outline"
        className="h-auto rounded-full border-border-warm bg-white px-2.5 py-0.5 text-left text-[11px] font-medium whitespace-normal text-ink-body"
      >
        {copy.tracker.statusPending} ·{" "}
        {mode === "upi" ? copy.tracker.modeUpi : copy.tracker.modeCash}
      </Badge>
    );
  };

  const ordersList = overview?.orders ?? [];
  const headerSubtitle = isChecker
    ? copy.tracker.checkerSubtitle
    : isMember
    ? copy.tracker.memberSubtitle
    : copy.tracker.leaderSubtitle;

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-sans text-2xl font-bold tracking-tight text-ink-plum sm:text-3xl">
            {copy.pageTitle}
          </h1>
          <p className="mt-1 text-sm text-ink-body">{headerSubtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isLeader && ordersList.length > 0 && (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-testid="export-batch-csv-btn"
                onClick={() => handleExportPayrollCsv(ordersList, "unnati-group-payroll")}
                className="min-h-11 rounded-full border-border-warm bg-white px-3.5 text-xs font-semibold text-ink-plum hover:bg-canvas-peach/40 sm:h-10 sm:min-h-0"
              >
                <FileSpreadsheet className="size-3.5 text-accent-terracotta" />
                {copy.tracker.exportPayrollCsv}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-testid="export-batch-pdf-btn"
                onClick={() => handleExportPayrollPdf(ordersList, "unnati-group-payroll")}
                className="min-h-11 rounded-full border-border-warm bg-white px-3.5 text-xs font-semibold text-ink-plum hover:bg-canvas-peach/40 sm:h-10 sm:min-h-0"
              >
                <FileText className="size-3.5 text-accent-terracotta" />
                {copy.tracker.exportPayrollPdf}
              </Button>
            </>
          )}
          <Button
            variant="outline"
            size="lg"
            onClick={() => void loadOverview(true)}
            className="min-h-11 rounded-full border-border-warm bg-surface-ivory px-4 text-ink-plum hover:bg-surface-ivory/80 sm:h-10 sm:min-h-0"
          >
            <RefreshCw className="size-4" />
            {copy.refresh}
          </Button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-destructive/40 bg-surface-ivory p-4 text-sm text-destructive"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="size-4 shrink-0" />
            <span>{error}</span>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void loadOverview(true)}
            className="min-h-11 rounded-full sm:min-h-8"
          >
            {copy.tryAgain}
          </Button>
        </div>
      )}

      {notice && (
        <div
          role={notice.kind === "error" ? "alert" : "status"}
          data-testid="payout-action-notice"
          className={`flex items-center justify-between gap-2 rounded-2xl border px-4 py-3 text-xs font-medium ${
            notice.kind === "error"
              ? "border-destructive/40 bg-[#FDECEC] text-[#8E1E1B]"
              : "border-[#BDD3B9] bg-[#E6EFE4] text-[#244D32]"
          }`}
        >
          <div className="flex min-w-0 flex-1 items-center gap-2">
            {notice.kind === "error" ? (
              <AlertCircle className="size-4 shrink-0" />
            ) : (
              <CheckCircle2 className="size-4 shrink-0" />
            )}
            <span>{notice.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="flex min-h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center opacity-70 hover:opacity-100 sm:min-h-8 sm:min-w-8"
          >
            <X className="size-3.5" />
          </button>
        </div>
      )}

      {speakingId && speechBanner && (
        <p className="rounded-xl bg-surface-ivory px-4 py-2.5 text-xs text-ink-body">
          {speechBanner}
        </p>
      )}

      {/* Privacy Notice Banner for Quality Checker */}
      {isChecker && (
        <Card
          className="border-[#EEDBD0] bg-[#FFFDFB] shadow-none"
          data-testid="qc-payout-restricted-card"
        >
          <CardContent className="flex flex-wrap items-center justify-between gap-3 py-3.5">
            <div className="flex items-center gap-2.5 text-xs text-ink-body">
              <Lock className="size-4 shrink-0 text-accent-terracotta" />
              <span>
                <strong className="text-ink-plum">
                  {copy.payoutRollup.qcRestrictedTitle}:
                </strong>{" "}
                {copy.payoutRollup.qcRestrictedDesc}
              </span>
            </div>
            <Link
              href="/quality"
              className="text-xs font-semibold text-accent-terracotta underline-offset-4 hover:underline"
            >
              {copy.payoutRollup.openQualityLink}
            </Link>
          </CardContent>
        </Card>
      )}

      {/* Top KPI Summary Strip */}
      {overview && (
        <div
          className={`grid gap-3 ${
            isChecker ? "sm:grid-cols-2" : "sm:grid-cols-3"
          }`}
          data-testid="payout-kpi-strip"
        >
          <Card className="min-w-0 border-border-warm bg-surface-ivory shadow-none">
            <CardContent className="p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-body">
                {isChecker ? copy.tracker.kpiQcPaid : copy.tracker.kpiPaidOut}
              </p>
              <p
                data-testid="kpi-paid-out-value"
                className="mt-1 font-mono text-2xl font-bold break-words text-[#244D32]"
              >
                {formatInrAmount(overview.totalPaidOut)}
              </p>
            </CardContent>
          </Card>

          <Card className="min-w-0 border-border-warm bg-surface-ivory shadow-none">
            <CardContent className="p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-body">
                {isChecker
                  ? copy.tracker.kpiQcPending
                  : copy.tracker.kpiPendingRelease}
              </p>
              <p
                data-testid="kpi-pending-release-value"
                className="mt-1 font-mono text-2xl font-bold break-words text-ink-plum"
              >
                {formatInrAmount(overview.pendingRelease)}
              </p>
            </CardContent>
          </Card>

          {!isChecker && (
            <Card className="min-w-0 border-border-warm bg-surface-ivory shadow-none">
              <CardContent className="p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-body">
                  {isLeader
                    ? copy.tracker.kpiUpiCashSplit
                    : copy.tracker.kpiOrdersAssigned}
                </p>
                {isLeader ? (
                  <p className="mt-1.5 font-mono text-sm font-semibold break-words text-ink-plum">
                    {copy.tracker.modeUpi} {formatInrAmount(overview.upiPaidTotal)} ·{" "}
                    {copy.tracker.modeCash} {formatInrAmount(overview.cashPaidTotal)}
                  </p>
                ) : (
                  <p className="mt-1 font-mono text-2xl font-bold text-ink-plum">
                    {ordersList.length}
                  </p>
                )}
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {/* Main Content */}
      {loading ? (
        <div className="space-y-4">
          <div className="h-24 animate-pulse rounded-2xl bg-surface-ivory" />
          <div className="h-48 animate-pulse rounded-2xl bg-surface-ivory" />
        </div>
      ) : ordersList.length === 0 ? (
        <Card className="border-border-warm bg-surface-ivory text-center shadow-none">
          <CardContent className="space-y-3 py-12">
            <Wallet className="mx-auto size-10 text-accent-terracotta" />
            <h2 className="font-sans text-xl font-semibold text-ink-plum">
              {isChecker ? copy.tracker.qcEmptyTitle : copy.emptyTitle}
            </h2>
            <p className="text-sm text-ink-body">
              {isChecker
                ? copy.tracker.qcEmptyDesc
                : isMember
                ? copy.tracker.memberEmptyDesc
                : copy.emptyDescription}
            </p>
          </CardContent>
        </Card>
      ) : isChecker ? (
        /* QUALITY CHECKER: Self-Only Inspected Orders & Fees */
        <div className="space-y-4" data-testid="qc-inspected-orders-list">
          <h2 className="font-sans text-lg font-bold text-ink-plum">
            {copy.tracker.qcOrdersHeading}
          </h2>
          {ordersList.map((ord) => {
            const feeItem = ord.qcFeeItem;
            if (!feeItem) return null;
            const unitLabel = localizeUnitLabel(ord.unit_label || "units", locale);
            const cashKey = `${ord.order_id}::quality_checker::${feeItem.recipientId}`;
            return (
              <Card
                key={ord.order_id}
                data-testid={`qc-fee-card-${ord.order_id}`}
                className="border-border-warm bg-surface-ivory shadow-none"
              >
                <CardContent className="space-y-3 p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        {ord.order_code && (
                          <span className="rounded-full bg-canvas-peach px-2.5 py-0.5 font-mono text-xs font-semibold text-ink-plum">
                            {ord.order_code}
                          </span>
                        )}
                        <h3 className="font-sans text-base font-bold text-ink-plum">
                          {tx(ord.order_title || "SHG Order")}
                        </h3>
                      </div>
                      <p className="mt-1 text-xs text-ink-body">
                        {copy.tracker.inspectedUnitsPill(
                          feeItem.inspectedUnits,
                          unitLabel
                        )}
                      </p>
                    </div>

                    <div className="text-left sm:text-right">
                      <p className="font-mono text-xl font-bold text-ink-plum">
                        {formatInrAmount(feeItem.amount)}
                      </p>
                      <div className="mt-1">
                        {renderSettlementBadge(
                          feeItem.settlementStatus,
                          feeItem.paymentMode,
                          feeItem.utrReference
                        )}
                      </div>
                    </div>
                  </div>

                  {feeItem.settlementStatus === "awaiting_cash_confirm" && (
                    <Button
                      type="button"
                      disabled={confirmingCashKey === cashKey}
                      data-testid={`confirm-cash-btn-${ord.order_id}`}
                      onClick={() =>
                        void handleConfirmCashReceipt(
                          ord.order_id,
                          feeItem.recipientId,
                          "quality_checker"
                        )
                      }
                      className="min-h-11 h-auto w-full rounded-full bg-accent-terracotta px-5 py-2.5 whitespace-normal text-center text-white hover:opacity-95 sm:w-auto"
                    >
                      <Banknote className="size-4" />
                      {confirmingCashKey === cashKey
                        ? copy.tracker.confirmingCash
                        : copy.tracker.confirmCashBtn(
                            formatInrAmount(feeItem.amount)
                          )}
                    </Button>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      ) : isMember ? (
        /* MEMBER: Self-Only Personal Job Cards */
        <div className="space-y-4" data-testid="member-self-payouts-list">
          {ordersList.map((ord) => {
            const ownItem = ord.items[0];
            if (!ownItem) return null;
            const unitLabel = localizeUnitLabel(
              ownItem.unit_label || ord.unit_label || "units",
              locale
            );
            const netNow = ownItem.total_payable_now ?? ownItem.net_payout;
            const cashKey = `${ord.order_id}::member::${ownItem.member_id}`;
            const detailKey = `${ord.order_id}::${ownItem.member_id}`;
            const detailsOpen = Boolean(expandedMemberKeys[detailKey]);
            const trackId = `member-${ord.order_id}`;
            const isSpeakingThis = speakingId === trackId;
            const explText = localizePayoutExplanation(ownItem, unitLabel, locale);
            const stageIdx = STAGE_INDEX[ord.stage];

            return (
              <Card
                key={ord.order_id}
                data-testid={`payout-member-card-${ownItem.member_id}`}
                className="border-border-warm bg-surface-ivory shadow-none"
              >
                <CardContent className="space-y-4 p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {ord.order_code && (
                          <span className="rounded-full bg-canvas-peach px-2.5 py-0.5 font-mono text-xs font-semibold text-ink-plum">
                            {ord.order_code}
                          </span>
                        )}
                        <h3 className="font-sans text-base font-bold text-ink-plum">
                          {tx(ord.order_title || "SHG Order")}
                        </h3>
                        <Badge
                          data-testid="your-payout-badge"
                          className="rounded-full bg-accent-terracotta/15 text-[11px] font-semibold text-accent-terracotta hover:bg-accent-terracotta/15"
                        >
                          {copy.yourPayoutBadge}
                        </Badge>
                      </div>
                      <p className="text-xs text-ink-body">
                        {ownItem.task_name} · {ownItem.accepted_quantity} {unitLabel}{" "}
                        {copy.acceptedLabel} @ {formatInrAmount(ownItem.piece_rate)}
                      </p>
                    </div>

                    <div className="text-left sm:text-right">
                      <p className="font-mono text-2xl font-bold text-ink-plum">
                        {formatInrAmount(netNow)}
                      </p>
                      <div className="mt-1">
                        {renderSettlementBadge(
                          ownItem.settlementStatus,
                          ownItem.paymentMode,
                          ownItem.utrReference
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Compact Stage Progress */}
                  <div className="flex flex-wrap items-center gap-2 rounded-xl bg-canvas-peach/45 px-3 py-2 text-[11px] text-ink-body">
                    {copy.steps.map((s, idx) => (
                      <span
                        key={s.key}
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 ${
                          idx <= stageIdx
                            ? "bg-[#E6EFE4] font-semibold text-[#244D32]"
                            : "bg-white/70 text-ink-body"
                        }`}
                      >
                        {idx <= stageIdx ? "✓" : "○"} {s.title}
                      </span>
                    ))}
                  </div>

                  {ownItem.settlementStatus === "awaiting_cash_confirm" && (
                    <Button
                      type="button"
                      disabled={confirmingCashKey === cashKey}
                      data-testid={`confirm-cash-btn-${ord.order_id}`}
                      onClick={() =>
                        void handleConfirmCashReceipt(
                          ord.order_id,
                          ownItem.member_id,
                          "member"
                        )
                      }
                      className="min-h-11 h-auto w-full rounded-full bg-accent-terracotta px-5 py-2.5 whitespace-normal text-center text-white hover:opacity-95 sm:w-auto"
                    >
                      <Banknote className="size-4 shrink-0" />
                      {confirmingCashKey === cashKey
                        ? copy.tracker.confirmingCash
                        : copy.tracker.confirmCashBtn(formatInrAmount(netNow))}
                    </Button>
                  )}

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setExpandedMemberKeys((prev) => ({
                          ...prev,
                          [detailKey]: !prev[detailKey],
                        }))
                      }
                      className="min-h-11 rounded-full border-border-warm bg-white px-3.5 text-xs text-ink-plum sm:h-9 sm:min-h-0"
                    >
                      {copy.whyHeading}
                      {detailsOpen ? (
                        <ChevronUp className="size-3.5" />
                      ) : (
                        <ChevronDown className="size-3.5" />
                      )}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      data-testid={`share-payout-slip-${ownItem.member_id}`}
                      onClick={() => openShareSlipForMember(ord, ownItem)}
                      className="min-h-11 rounded-full border-border-warm bg-white px-3.5 text-xs text-ink-plum sm:h-9 sm:min-h-0"
                    >
                      <Share2 className="size-3.5" />
                      {copy.shareSlipBtn}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        handleReadAloud(trackId, ownItem.member_name, explText)
                      }
                      className="min-h-11 rounded-full border-border-warm bg-white px-3.5 text-xs text-ink-plum sm:h-9 sm:min-h-0"
                    >
                      {isSpeakingThis ? (
                        <VolumeX className="size-3.5 text-accent-terracotta" />
                      ) : (
                        <Volume2 className="size-3.5 text-accent-terracotta" />
                      )}
                      {isSpeakingThis ? copy.stopSpeechBtn : copy.readAloudBtn}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        const openNext =
                          expandedDisputesOrderId === ord.order_id ? null : ord.order_id;
                        setExpandedDisputesOrderId(openNext);
                        if (openNext) {
                          setDisputeMemberId(ownItem.member_id);
                          setShowDisputeForm(true);
                          void loadDisputesForOrder(ord.order_id);
                        }
                      }}
                      className="min-h-11 rounded-full px-3 text-xs text-ink-body hover:text-ink-plum sm:h-9 sm:min-h-0"
                    >
                      <Flag className="size-3.5 text-accent-terracotta" />
                      {copy.disputes.raiseBtn}
                    </Button>
                  </div>

                  {expandedDisputesOrderId === ord.order_id && (
                    <form
                      onSubmit={(e) => void handleCreateDispute(e, ord.order_id)}
                      className="space-y-2.5 rounded-xl border border-border-warm bg-canvas-peach/35 p-3"
                    >
                      <textarea
                        rows={2}
                        required
                        minLength={3}
                        value={disputeReason}
                        onChange={(e) => setDisputeReason(e.target.value)}
                        placeholder={copy.disputes.reasonPlaceholder}
                        className="w-full rounded-xl border border-border-warm bg-white p-2.5 text-xs text-ink-plum"
                      />
                      <div className="flex justify-end gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setExpandedDisputesOrderId(null)}
                          className="min-h-11 rounded-full border-border-warm px-3.5 text-xs sm:h-8 sm:min-h-0"
                        >
                          {copy.disputes.cancelBtn}
                        </Button>
                        <Button
                          type="submit"
                          size="sm"
                          disabled={submittingDispute}
                          className="min-h-11 rounded-full bg-accent-terracotta px-4 text-xs text-white sm:h-8 sm:min-h-0"
                        >
                          {submittingDispute
                            ? copy.disputes.submittingBtn
                            : copy.disputes.submitBtn}
                        </Button>
                      </div>
                    </form>
                  )}

                  {detailsOpen && (
                    <div className="space-y-2 rounded-xl border border-border-warm/80 bg-white/80 p-3.5 text-xs text-ink-body">
                      <p className="font-medium text-ink-plum">{explText}</p>
                      <div className="grid gap-2 sm:grid-cols-3">
                        <div className="rounded-lg bg-canvas-peach/45 p-2.5">
                          <p className="text-[11px]">{copy.tierBreakdown.gradeALabel}</p>
                          <p className="font-mono font-bold text-ink-plum">
                            {formatInrAmount(ownItem.grade_a_pay ?? ownItem.gross_piece_earnings)}
                          </p>
                        </div>
                        <div className="rounded-lg bg-canvas-peach/45 p-2.5">
                          <p className="text-[11px]">{copy.tierBreakdown.reworkHeldLabel}</p>
                          <p className="font-mono font-bold text-ink-plum">
                            {ownItem.rework_quantity} {unitLabel} (
                            {formatInrAmount(ownItem.rework_held_potential ?? "0.00")})
                          </p>
                        </div>
                        <div className="rounded-lg bg-canvas-peach/45 p-2.5">
                          <p className="text-[11px]">
                            {copy.tierBreakdown.rejectedStipendLabel}
                          </p>
                          <p className="font-mono font-bold text-ink-plum">
                            {formatInrAmount(ownItem.rejected_stipend_pay ?? "0.00")}
                          </p>
                        </div>
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      ) : (
        /* LEADER VIEW: Order-First Headlines + Expandable Level-2 Drill-Down */
        <div className="space-y-4" data-testid="leader-orders-payout-list">
          {ordersList.map((ord) => {
            const isExpanded = expandedOrderId === ord.order_id;
            const headlineStatus = getOrderHeadlineStatus(ord, "leader");
            const totalOrderPayout = ord.totalOrderPayout ?? ord.total_net_payout;
            const revisedProfit =
              ord.profit_protection?.revised_group_profit ?? "0.00";
            const stageIdx = STAGE_INDEX[ord.stage];
            const buyerPath =
              buyerPortalPaths[ord.order_id] ?? `/buyer/${ord.order_id}`;

            const pureMembers = ord.items.filter(
              (m) => m.recipientRole !== "leader"
            );
            const qcFee = ord.qcFeeItem;
            const leaderFee = ord.leaderFeeItem;
            const orderDisputes = disputesByOrder[ord.order_id] ?? [];
            const disputesOpen = expandedDisputesOrderId === ord.order_id;
            const openDisputesCount =
              orderDisputes.length > 0
                ? orderDisputes.filter((d) => d.status === "open").length
                : ord.openDisputeCount ?? ord.open_dispute_count ?? 0;

            const renderActionButtons = (
              recipientId: string,
              recipientRole: "member" | "quality_checker" | "leader",
              recipientName: string,
              amount: string,
              upiId: string | null | undefined,
              settlementStatus:
                | "pending"
                | "awaiting_cash_confirm"
                | "verified_paid"
                | undefined
            ) => {
              if (settlementStatus === "verified_paid") return null;
              const rowKey = `${ord.order_id}::${recipientRole}::${recipientId}`;
              return (
                <div className="flex flex-wrap items-center gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    data-testid={`pay-upi-btn-${recipientRole}-${recipientId}`}
                    onClick={() => {
                      setCopiedUpi(false);
                      setUpiModal({
                        orderId: ord.order_id,
                        orderCode: ord.order_code,
                        orderTitle: tx(ord.order_title || "SHG Order"),
                        recipientId,
                        recipientName,
                        recipientRole,
                        amount,
                        upiId:
                          upiId ||
                          memberUpiById[recipientId] ||
                          "",
                        utr: "",
                      });
                    }}
                    className="min-h-11 h-auto rounded-full bg-accent-terracotta px-4 py-2 whitespace-normal text-[11px] text-white hover:opacity-95 md:h-8 md:min-h-0 md:px-3 md:py-0"
                  >
                    <Smartphone className="size-3 shrink-0" />
                    {copy.tracker.payUpiBtn}
                  </Button>
                  {settlementStatus !== "awaiting_cash_confirm" && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={settlingKey === rowKey}
                      data-testid={`mark-cash-btn-${recipientRole}-${recipientId}`}
                      onClick={() =>
                        void handleMarkCashPaid(
                          ord.order_id,
                          recipientId,
                          recipientRole,
                          upiId
                        )
                      }
                      className="min-h-11 h-auto rounded-full border-border-warm bg-white px-4 py-2 whitespace-normal text-[11px] text-ink-plum md:h-8 md:min-h-0 md:px-3 md:py-0"
                    >
                      <Banknote className="size-3" />
                      {settlingKey === rowKey
                        ? copy.tracker.settlingBtn
                        : copy.tracker.markCashBtn}
                    </Button>
                  )}
                </div>
              );
            };

            return (
              <Card
                key={ord.order_id}
                data-testid={`leader-order-headline-${ord.order_id}`}
                className={`border-border-warm bg-surface-ivory shadow-none transition-all ${
                  isExpanded ? "ring-1 ring-accent-terracotta/30" : ""
                }`}
              >
                {/* Level 1: Compact Order Headline Row */}
                <button
                  type="button"
                  onClick={() =>
                    setExpandedOrderId((prev) =>
                      prev === ord.order_id ? "" : ord.order_id
                    )
                  }
                  className="flex w-full cursor-pointer flex-wrap items-center justify-between gap-4 p-4 text-left hover:bg-canvas-peach/25 sm:p-5"
                >
                  <div className="w-full min-w-0 space-y-1 sm:w-auto sm:flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {ord.order_code && (
                        <span className="rounded-full bg-canvas-peach px-2.5 py-0.5 font-mono text-xs font-semibold text-ink-plum">
                          {ord.order_code}
                        </span>
                      )}
                      <h2 className="line-clamp-2 font-sans text-base font-bold text-ink-plum sm:truncate sm:text-lg">
                        {tx(ord.order_title || "SHG Order")}
                      </h2>
                      {renderSettlementBadge(
                        headlineStatus,
                        headlineStatus === "awaiting_cash_confirm" ? "cash" : "upi"
                      )}
                    </div>
                    <p className="text-xs text-ink-body">
                      {copy.steps[stageIdx]?.title} · {ord.items.length}{" "}
                      {copy.payoutRollup.memberCol}
                    </p>
                  </div>

                  <div className="flex w-full flex-wrap items-center justify-between gap-4 sm:w-auto sm:gap-7">
                    <div className="text-left sm:text-right">
                      <p className="text-[11px] font-medium text-ink-body">
                        {copy.tracker.totalOrderPayoutLabel}
                      </p>
                      <p className="font-mono text-lg font-bold text-ink-plum">
                        {formatInrAmount(totalOrderPayout)}
                      </p>
                      <p className="text-[10px] text-muted-foreground">
                        {copy.tracker.membersQcLeaderHint}
                      </p>
                    </div>

                    <div className="text-left sm:text-right">
                      <p className="text-[11px] font-medium text-ink-body">
                        {copy.profitProtection.revisedProfit}
                      </p>
                      <p className="font-mono text-lg font-bold text-[#244D32]">
                        {formatInrAmount(revisedProfit)}
                      </p>
                    </div>

                    <span className="inline-flex items-center gap-1 rounded-full border border-border-warm bg-white px-3 py-1.5 text-xs font-semibold text-ink-plum">
                      {isExpanded
                        ? copy.tracker.hideDetails
                        : copy.tracker.viewDetails}
                      {isExpanded ? (
                        <ChevronUp className="size-3.5" />
                      ) : (
                        <ChevronDown className="size-3.5" />
                      )}
                    </span>
                  </div>
                </button>

                {/* Level 2: Expanded Order Payout Management Panel */}
                {isExpanded && (
                  <CardContent className="space-y-5 border-t border-border-warm/80 bg-[#FFFDFB] p-4 sm:p-6">
                    {/* Compact 4-Stage Gate Bar */}
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border-warm bg-canvas-peach/35 p-3.5">
                      <div className="flex flex-wrap items-center gap-2">
                        {copy.steps.map((s, idx) => (
                          <span
                            key={s.key}
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs ${
                              idx <= stageIdx
                                ? "bg-[#E6EFE4] font-semibold text-[#244D32]"
                                : "bg-white text-ink-body"
                            }`}
                          >
                            {idx <= stageIdx ? "✓" : "○"} {s.title}
                          </span>
                        ))}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          data-testid={`export-order-csv-btn-${ord.order_id}`}
                          onClick={() =>
                            handleExportPayrollCsv(
                              [ord],
                              `payroll-${(ord.order_code || ord.order_id).toLowerCase()}`
                            )
                          }
                          className="min-h-11 rounded-full border-border-warm bg-white px-3 text-xs font-semibold text-ink-plum sm:h-9 sm:min-h-0"
                        >
                          <FileSpreadsheet className="size-3.5 text-accent-terracotta" />
                          {copy.tracker.exportOrderCsv}
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          data-testid={`export-order-pdf-btn-${ord.order_id}`}
                          onClick={() =>
                            handleExportPayrollPdf(
                              [ord],
                              `payroll-${(ord.order_code || ord.order_id).toLowerCase()}`
                            )
                          }
                          className="min-h-11 rounded-full border-border-warm bg-white px-3 text-xs font-semibold text-ink-plum sm:h-9 sm:min-h-0"
                        >
                          <Download className="size-3.5 text-accent-terracotta" />
                          {copy.tracker.exportOrderPdf}
                        </Button>
                        {!ord.buyer_paid && (
                          <Link
                            href={buyerPath}
                            data-testid={`open-buyer-portal-link-${ord.order_id}`}
                            className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-accent-terracotta px-4 text-xs font-semibold text-white hover:opacity-95 sm:h-9 sm:min-h-0"
                          >
                            <ExternalLink className="size-3.5" />
                            {copy.gates.openBuyerLink}
                          </Link>
                        )}
                        {ord.quality_passed &&
                          ord.buyer_paid &&
                          !ord.quorum_approved && (
                            <Button
                              size="sm"
                              data-testid="approve-release-btn"
                              disabled={
                                approvingOrderId === ord.order_id ||
                                openDisputesCount > 0
                              }
                              onClick={() => void handleApproveRelease(ord.order_id)}
                              className="min-h-11 rounded-full bg-accent-terracotta px-4 text-xs text-white hover:opacity-95 disabled:opacity-60 sm:h-9 sm:min-h-0"
                            >
                              <ShieldCheck className="size-3.5" />
                              {approvingOrderId === ord.order_id
                                ? copy.approving
                                : copy.approveReleaseBtn}
                            </Button>
                          )}
                      </div>
                    </div>

                    {openDisputesCount > 0 && !ord.quorum_approved && (
                      <div
                        role="alert"
                        data-testid="open-disputes-blocker"
                        className="flex items-center gap-2 rounded-2xl border border-[#E5B883] bg-[#FBF2DB] px-3.5 py-2.5 text-xs font-medium text-[#7D510D]"
                      >
                        <AlertCircle className="size-4 shrink-0" />
                        <span>{copy.disputes.openDisputeBlocker(openDisputesCount)}</span>
                      </div>
                    )}

                    {/* Inline Group Profit Protection Strip */}
                    {ord.profit_protection && (
                      <div
                        data-testid="profit-protection-strip"
                        className="rounded-2xl border border-[#EEDBD0] bg-canvas-peach/30 p-3.5"
                      >
                        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-bold text-ink-plum">
                            {copy.profitProtection.title}
                          </span>
                          <Badge
                            data-testid="profit-rejection-rate-badge"
                            variant="outline"
                            className="rounded-full border-border-warm bg-white font-mono text-[11px] text-ink-plum"
                          >
                            {copy.profitProtection.rejectionRateLabel}:{" "}
                            {ord.profit_protection.rejection_rate_percent ??
                              ord.profit_protection.rejection_rate_pct ??
                              "0.0"}
                            %
                          </Badge>
                        </div>
                        <div className="grid gap-2.5 sm:grid-cols-4">
                          <div className="rounded-xl bg-white p-2.5 text-xs">
                            <p className="text-[11px] text-ink-body">
                              {copy.profitProtection.projectedProfit}
                            </p>
                            <p className="font-mono font-bold text-ink-plum">
                              {formatInrAmount(
                                ord.profit_protection.projected_group_profit ??
                                  "0.00"
                              )}
                            </p>
                          </div>
                          <div className="rounded-xl bg-white p-2.5 text-xs">
                            <p className="text-[11px] text-ink-body">
                              {copy.profitProtection.materialLoss}
                            </p>
                            <p className="font-mono font-bold text-[#8E1E1B]">
                              -{formatInrAmount(
                                ord.profit_protection.total_rejected_material_loss ??
                                  "0.00"
                              )}
                            </p>
                          </div>
                          <div className="rounded-xl bg-white p-2.5 text-xs">
                            <p className="text-[11px] text-ink-body">
                              {copy.profitProtection.effortStipend}
                            </p>
                            <p className="font-mono font-bold text-[#7D510D]">
                              -{formatInrAmount(
                                ord.profit_protection.total_rejected_stipend ??
                                  "0.00"
                              )}
                            </p>
                          </div>
                          <div className="rounded-xl bg-[#E6EFE4]/75 p-2.5 text-xs">
                            <p className="text-[11px] text-[#244D32]">
                              {copy.profitProtection.revisedProfit}
                            </p>
                            <p
                              data-testid="revised-group-profit-value"
                              className="font-mono font-bold text-[#244D32]"
                            >
                              {formatInrAmount(revisedProfit)}
                            </p>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* ONE Unified Grouped Transaction Table */}
                    <div
                      data-testid="leader-payout-rollup-table"
                      className="overflow-hidden rounded-2xl border border-border-warm bg-white"
                    >
                      {/* Desktop Table */}
                      <div className="hidden overflow-x-auto md:block">
                        <table className="w-full text-left text-xs">
                          <thead className="border-b border-border-warm bg-canvas-peach/45 text-[11px] font-semibold uppercase tracking-wide text-ink-body">
                            <tr>
                              <th className="px-4 py-3">{copy.payoutRollup.memberCol}</th>
                              <th className="px-4 py-3">{copy.payoutRollup.taskCol}</th>
                              <th className="px-4 py-3 text-right">
                                {copy.payoutRollup.payableNowCol}
                              </th>
                              <th className="px-4 py-3">{copy.tracker.modeUpi} / {copy.tracker.modeCash}</th>
                              <th className="px-4 py-3 text-right">Actions</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border-warm/60">
                            {/* Group 1: Production Members */}
                            {pureMembers.length > 0 && (
                              <tr className="border-y border-border-warm/80 bg-[#F7ECE4]/80">
                                <td
                                  colSpan={5}
                                  className="px-4 py-2 text-xs font-bold uppercase tracking-wider text-ink-plum"
                                >
                                  {copy.tracker.groupMembers} ({pureMembers.length})
                                </td>
                              </tr>
                            )}
                            {pureMembers.map((m) => {
                              const unitLabel = localizeUnitLabel(
                                m.unit_label || ord.unit_label || "units",
                                locale
                              );
                              const netNow = m.total_payable_now ?? m.net_payout;
                              const detailKey = `${ord.order_id}::${m.member_id}`;
                              const open = Boolean(expandedMemberKeys[detailKey]);
                              const expl = localizePayoutExplanation(m, unitLabel, locale);
                              return (
                                <React.Fragment key={m.member_id}>
                                  <tr
                                    data-testid={`payout-member-card-${m.member_id}`}
                                    className="hover:bg-canvas-peach/15"
                                  >
                                    <td className="px-4 py-3 font-semibold text-ink-plum">
                                      <div>{m.member_name}</div>
                                      <div className="text-[11px] font-normal text-ink-body">
                                        {m.accepted_quantity} {unitLabel} {copy.acceptedLabel}
                                        {m.rework_quantity > 0
                                          ? ` · ${m.rework_quantity} ${copy.reworkLabel}`
                                          : ""}
                                      </div>
                                    </td>
                                    <td className="px-4 py-3 text-ink-body">
                                      {m.task_name}
                                    </td>
                                    <td className="px-4 py-3 text-right font-mono font-bold text-ink-plum">
                                      {formatInrAmount(netNow)}
                                    </td>
                                    <td className="px-4 py-3">
                                      {renderSettlementBadge(
                                        m.settlementStatus,
                                        m.paymentMode,
                                        m.utrReference
                                      )}
                                      {m.upiId && m.settlementStatus !== "verified_paid" && (
                                        <p className="mt-0.5 font-mono text-[10px] text-muted-foreground">
                                          {m.upiId}
                                        </p>
                                      )}
                                    </td>
                                    <td className="px-4 py-3">
                                      <div className="flex flex-wrap items-center justify-end gap-1.5">
                                        {renderActionButtons(
                                          m.member_id,
                                          "member",
                                          m.member_name,
                                          netNow,
                                          m.upiId,
                                          m.settlementStatus
                                        )}
                                        <Button
                                          type="button"
                                          variant="ghost"
                                          size="sm"
                                          onClick={() =>
                                            setExpandedMemberKeys((prev) => ({
                                              ...prev,
                                              [detailKey]: !prev[detailKey],
                                            }))
                                          }
                                          className="h-8 rounded-full px-2.5 text-[11px] text-ink-plum"
                                        >
                                          {copy.tracker.detailsToggle}
                                          {open ? (
                                            <ChevronUp className="size-3" />
                                          ) : (
                                            <ChevronDown className="size-3" />
                                          )}
                                        </Button>
                                      </div>
                                    </td>
                                  </tr>
                                  {open && (
                                    <tr className="bg-[#FFF9F5]">
                                      <td colSpan={5} className="px-4 py-3">
                                        <div className="flex flex-wrap items-center justify-between gap-3">
                                          <p className="text-xs text-ink-body">{expl}</p>
                                          <div className="flex items-center gap-2">
                                            <Button
                                              type="button"
                                              variant="outline"
                                              size="sm"
                                              data-testid={`share-payout-slip-${m.member_id}`}
                                              onClick={() => openShareSlipForMember(ord, m)}
                                              className="h-8 rounded-full border-border-warm bg-white px-3 text-[11px]"
                                            >
                                              <Share2 className="size-3" />
                                              {copy.shareSlipBtn}
                                            </Button>
                                            <Button
                                              type="button"
                                              variant="outline"
                                              size="sm"
                                              onClick={() =>
                                                handleReadAloud(
                                                  detailKey,
                                                  m.member_name,
                                                  expl
                                                )
                                              }
                                              className="h-8 rounded-full border-border-warm bg-white px-3 text-[11px]"
                                            >
                                              <Volume2 className="size-3 text-accent-terracotta" />
                                              {copy.readAloudBtn}
                                            </Button>
                                          </div>
                                        </div>
                                      </td>
                                    </tr>
                                  )}
                                </React.Fragment>
                              );
                            })}

                            {/* Group 2: Quality Checker */}
                            {qcFee && (
                              <>
                                <tr className="border-y border-border-warm/80 bg-[#F7ECE4]/80">
                                  <td
                                    colSpan={5}
                                    className="px-4 py-2 text-xs font-bold uppercase tracking-wider text-ink-plum"
                                  >
                                    {copy.tracker.groupQc}
                                  </td>
                                </tr>
                                <tr data-testid="leader-qc-fee-row">
                                  <td className="px-4 py-3 font-semibold text-ink-plum">
                                    {qcFee.recipientName}
                                  </td>
                                  <td className="px-4 py-3 text-ink-body">
                                    {qcFee.taskName} ·{" "}
                                    {copy.tracker.inspectedUnitsPill(
                                      qcFee.inspectedUnits,
                                      localizeUnitLabel(ord.unit_label || "units", locale)
                                    )}
                                  </td>
                                  <td className="px-4 py-3 text-right font-mono font-bold text-ink-plum">
                                    {formatInrAmount(qcFee.amount)}
                                  </td>
                                  <td className="px-4 py-3">
                                    {renderSettlementBadge(
                                      qcFee.settlementStatus,
                                      qcFee.paymentMode,
                                      qcFee.utrReference
                                    )}
                                    {qcFee.upiId &&
                                      qcFee.settlementStatus !== "verified_paid" && (
                                        <p className="mt-0.5 font-mono text-[10px] text-muted-foreground">
                                          {qcFee.upiId}
                                        </p>
                                      )}
                                  </td>
                                  <td className="px-4 py-3">
                                    <div className="flex justify-end">
                                      {renderActionButtons(
                                        qcFee.recipientId,
                                        "quality_checker",
                                        qcFee.recipientName,
                                        qcFee.amount,
                                        qcFee.upiId,
                                        qcFee.settlementStatus
                                      )}
                                    </div>
                                  </td>
                                </tr>
                              </>
                            )}

                            {/* Group 3: SHG Leader */}
                            {leaderFee && (
                              <>
                                <tr className="border-y border-border-warm/80 bg-[#F7ECE4]/80">
                                  <td
                                    colSpan={5}
                                    className="px-4 py-2 text-xs font-bold uppercase tracking-wider text-ink-plum"
                                  >
                                    {copy.tracker.groupLeader}
                                  </td>
                                </tr>
                                <tr data-testid="leader-coord-fee-row">
                                  <td className="px-4 py-3 font-semibold text-ink-plum">
                                    {leaderFee.recipientName}
                                  </td>
                                  <td className="px-4 py-3 text-ink-body">
                                    {Number(leaderFee.productionPay) > 0
                                      ? copy.tracker.coordPlusProd(
                                          formatInrAmount(leaderFee.coordinationFee),
                                          formatInrAmount(leaderFee.productionPay)
                                        )
                                      : copy.tracker.coordOnlyLabel}
                                  </td>
                                  <td className="px-4 py-3 text-right font-mono font-bold text-ink-plum">
                                    {formatInrAmount(leaderFee.amount)}
                                  </td>
                                  <td className="px-4 py-3">
                                    {renderSettlementBadge(
                                      leaderFee.settlementStatus,
                                      leaderFee.paymentMode,
                                      leaderFee.utrReference
                                    )}
                                    {leaderFee.upiId &&
                                      leaderFee.settlementStatus !== "verified_paid" && (
                                        <p className="mt-0.5 font-mono text-[10px] text-muted-foreground">
                                          {leaderFee.upiId}
                                        </p>
                                      )}
                                  </td>
                                  <td className="px-4 py-3">
                                    <div className="flex justify-end">
                                      {renderActionButtons(
                                        leaderFee.recipientId,
                                        "leader",
                                        leaderFee.recipientName,
                                        leaderFee.amount,
                                        leaderFee.upiId,
                                        leaderFee.settlementStatus
                                      )}
                                    </div>
                                  </td>
                                </tr>
                              </>
                            )}
                          </tbody>
                          <tfoot className="border-t border-border-warm bg-canvas-peach/50 font-bold text-ink-plum">
                            <tr>
                              <td colSpan={2} className="px-4 py-3">
                                {copy.tracker.totalOrderPayoutLabel} (
                                {copy.tracker.membersQcLeaderHint})
                              </td>
                              <td
                                data-testid="rollup-order-total-value"
                                className="px-4 py-3 text-right font-mono text-sm"
                              >
                                {formatInrAmount(totalOrderPayout)}
                              </td>
                              <td colSpan={2} className="px-4 py-3" />
                            </tr>
                          </tfoot>
                        </table>
                      </div>

                      {/* Mobile Stacked Transaction List (<md) */}
                      <div className="divide-y divide-border-warm/70 md:hidden">
                        {[
                          {
                            groupTitle: `${copy.tracker.groupMembers} (${pureMembers.length})`,
                            rows: pureMembers.map((m) => ({
                              id: m.member_id,
                              role: "member" as const,
                              name: m.member_name,
                              sub: m.task_name,
                              amount: m.total_payable_now ?? m.net_payout,
                              status: m.settlementStatus,
                              mode: m.paymentMode,
                              upiId: m.upiId,
                              utr: m.utrReference,
                            })),
                          },
                          {
                            groupTitle: copy.tracker.groupQc,
                            rows: qcFee
                              ? [
                                  {
                                    id: qcFee.recipientId,
                                    role: "quality_checker" as const,
                                    name: qcFee.recipientName,
                                    sub: qcFee.taskName,
                                    amount: qcFee.amount,
                                    status: qcFee.settlementStatus,
                                    mode: qcFee.paymentMode,
                                    upiId: qcFee.upiId,
                                    utr: qcFee.utrReference,
                                  },
                                ]
                              : [],
                          },
                          {
                            groupTitle: copy.tracker.groupLeader,
                            rows: leaderFee
                              ? [
                                  {
                                    id: leaderFee.recipientId,
                                    role: "leader" as const,
                                    name: leaderFee.recipientName,
                                    sub:
                                      Number(leaderFee.productionPay) > 0
                                        ? copy.tracker.coordPlusProd(
                                            formatInrAmount(leaderFee.coordinationFee),
                                            formatInrAmount(leaderFee.productionPay)
                                          )
                                        : copy.tracker.coordOnlyLabel,
                                    amount: leaderFee.amount,
                                    status: leaderFee.settlementStatus,
                                    mode: leaderFee.paymentMode,
                                    upiId: leaderFee.upiId,
                                    utr: leaderFee.utrReference,
                                  },
                                ]
                              : [],
                          },
                        ]
                          .filter((g) => g.rows.length > 0)
                          .map((group) => (
                            <React.Fragment key={group.groupTitle}>
                              <div className="bg-[#F7ECE4]/80 px-3.5 py-2 text-[11px] font-bold uppercase tracking-wider text-ink-plum">
                                {group.groupTitle}
                              </div>
                              {group.rows.map((row) => (
                                <div key={`${row.role}-${row.id}`} className="space-y-2 p-3.5 text-xs">
                                  <div className="flex items-start justify-between gap-2">
                                    <div className="min-w-0 flex-1">
                                      <p className="font-bold text-ink-plum">{row.name}</p>
                                      <p className="text-[11px] text-ink-body">{row.sub}</p>
                                    </div>
                                    <p className="shrink-0 font-mono text-sm font-bold text-ink-plum">
                                      {formatInrAmount(row.amount)}
                                    </p>
                                  </div>
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    {renderSettlementBadge(row.status, row.mode, row.utr)}
                                    {renderActionButtons(
                                      row.id,
                                      row.role,
                                      row.name,
                                      row.amount,
                                      row.upiId,
                                      row.status
                                    )}
                                  </div>
                                </div>
                              ))}
                            </React.Fragment>
                          ))}
                        <div className="flex items-center justify-between gap-2 bg-canvas-peach/45 p-3.5 text-xs font-bold text-ink-plum">
                          <span>{copy.tracker.totalOrderPayoutLabel}</span>
                          <span className="shrink-0 font-mono">{formatInrAmount(totalOrderPayout)}</span>
                        </div>
                      </div>
                    </div>

                    {/* Collapsible Disputes Footer */}
                    <div className="rounded-2xl border border-border-warm bg-white p-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            const next = disputesOpen ? null : ord.order_id;
                            setExpandedDisputesOrderId(next);
                            if (next) void loadDisputesForOrder(next);
                          }}
                          className="flex min-h-11 cursor-pointer items-center gap-2 text-xs font-semibold text-ink-plum sm:min-h-0"
                        >
                          <Flag className="size-3.5 text-accent-terracotta" />
                          <span>
                            {copy.disputes.title} (
                            {Math.max(orderDisputes.length, ord.disputeCount ?? 0)})
                          </span>
                          {disputesOpen ? (
                            <ChevronUp className="size-3.5" />
                          ) : (
                            <ChevronDown className="size-3.5" />
                          )}
                        </button>

                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          data-testid="raise-dispute-toggle-btn"
                          onClick={() => {
                            setExpandedDisputesOrderId(ord.order_id);
                            void loadDisputesForOrder(ord.order_id);
                            setShowDisputeForm((v) => !v);
                          }}
                          className="min-h-11 rounded-full border-border-warm px-3 text-[11px] text-ink-plum sm:h-8 sm:min-h-0"
                        >
                          <Flag className="size-3" />
                          {showDisputeForm
                            ? copy.disputes.cancelBtn
                            : copy.disputes.raiseBtn}
                        </Button>
                      </div>

                      {disputesOpen && (
                        <div className="mt-3 space-y-3 border-t border-border-warm/60 pt-3">
                          {showDisputeForm && (
                            <form
                              onSubmit={(e) => void handleCreateDispute(e, ord.order_id)}
                              data-testid="raise-dispute-form"
                              className="space-y-3 rounded-xl bg-canvas-peach/35 p-3"
                            >
                              <select
                                value={disputeMemberId}
                                onChange={(e) => setDisputeMemberId(e.target.value)}
                                className="h-11 w-full rounded-xl border border-border-warm bg-white px-3 text-xs text-ink-plum sm:h-9"
                              >
                                <option value="">
                                  {copy.disputes.generalOrderOption}
                                </option>
                                {ord.items.map((m) => (
                                  <option key={m.member_id} value={m.member_id}>
                                    {m.member_name} — {m.task_name}
                                  </option>
                                ))}
                              </select>
                              <textarea
                                data-testid="dispute-reason-input"
                                rows={2}
                                required
                                minLength={3}
                                value={disputeReason}
                                onChange={(e) => setDisputeReason(e.target.value)}
                                placeholder={copy.disputes.reasonPlaceholder}
                                className="w-full rounded-xl border border-border-warm bg-white p-2.5 text-xs text-ink-plum"
                              />
                              <div className="flex justify-end gap-2">
                                <Button
                                  type="submit"
                                  size="sm"
                                  disabled={submittingDispute}
                                  data-testid="submit-dispute-btn"
                                  className="min-h-11 rounded-full bg-accent-terracotta px-4 text-xs text-white sm:h-8 sm:min-h-0"
                                >
                                  {submittingDispute
                                    ? copy.disputes.submittingBtn
                                    : copy.disputes.submitBtn}
                                </Button>
                              </div>
                            </form>
                          )}

                          {orderDisputes.length === 0 ? (
                            <p className="text-xs text-ink-body">
                              {copy.disputes.emptyList}
                            </p>
                          ) : (
                            <div className="space-y-2" data-testid="disputes-list">
                              {orderDisputes.map((d) => {
                                const isResolved = d.status === "resolved";
                                const isResolvingForm = resolveTargetId === d.id;
                                return (
                                  <div
                                    key={d.id}
                                    data-testid={`dispute-row-${d.id}`}
                                    className="rounded-xl border border-border-warm/70 bg-canvas-peach/20 p-3 text-xs"
                                  >
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <div className="flex flex-wrap items-center gap-2">
                                        <span className="font-semibold text-ink-plum">
                                          {ord.items.find((m) => m.member_id === d.memberId)
                                            ?.member_name ??
                                            copy.disputes.generalOrderOption}
                                        </span>
                                        <Badge
                                          variant="outline"
                                          className={`rounded-full px-2 py-0 text-[10px] font-semibold ${
                                            isResolved
                                              ? "border-[#BDD3B9] bg-[#E6EFE4] text-[#244D32]"
                                              : "border-[#E5B883] bg-[#FBF2DB] text-[#7D510D]"
                                          }`}
                                        >
                                          {isResolved
                                            ? copy.disputes.statusResolved
                                            : copy.disputes.statusOpen}
                                        </Badge>
                                      </div>
                                      <span className="text-[11px] text-muted-foreground">
                                        {formatTimeAgoOrClock(d.createdAt)}
                                      </span>
                                    </div>
                                    <p className="mt-1 text-ink-body">{d.reason}</p>

                                    {isResolved && (
                                      <div className="mt-2 space-y-1 rounded-lg bg-white/90 p-2 text-[11px] text-ink-body">
                                        {d.resolutionNotes && (
                                          <p className="font-medium text-ink-plum">
                                            {d.resolutionNotes}
                                          </p>
                                        )}
                                        <div className="flex flex-wrap gap-2">
                                          {Number(d.bonusAmount ?? 0) > 0 && (
                                            <span className="rounded-full bg-[#E6EFE4] px-2 py-0.5 font-mono font-semibold text-[#244D32]">
                                              {copy.disputes.bonusAppliedPrefix}: +
                                              {formatInrAmount(d.bonusAmount ?? "0.00")}
                                            </span>
                                          )}
                                          {Number(d.deductionAmount ?? 0) > 0 && (
                                            <span className="rounded-full bg-[#FDECEC] px-2 py-0.5 font-mono font-semibold text-[#8E1E1B]">
                                              {copy.disputes.deductionAppliedPrefix}: -
                                              {formatInrAmount(d.deductionAmount ?? "0.00")}
                                            </span>
                                          )}
                                        </div>
                                      </div>
                                    )}

                                    {!isResolved && isLeader && (
                                      <div className="mt-2">
                                        {!isResolvingForm ? (
                                          <Button
                                            type="button"
                                            size="sm"
                                            variant="outline"
                                            data-testid={`open-resolve-dispute-${d.id}`}
                                            onClick={() => {
                                              setResolveTargetId(d.id);
                                              setResolveNotes("");
                                              setResolveBonus("0.00");
                                              setResolveDeduction("0.00");
                                            }}
                                            className="min-h-11 rounded-full border-border-warm bg-white px-3.5 text-[11px] text-ink-plum sm:h-7 sm:min-h-0 sm:px-3"
                                          >
                                            <CheckCircle2 className="size-3 text-accent-terracotta" />
                                            {copy.disputes.resolveBtn}
                                          </Button>
                                        ) : (
                                          <form
                                            onSubmit={(e) =>
                                              void handleResolveDispute(e, ord.order_id, d.id)
                                            }
                                            data-testid={`resolve-dispute-form-${d.id}`}
                                            className="mt-2 space-y-2 rounded-xl border border-border-warm bg-white p-2.5"
                                          >
                                            <label className="block space-y-1">
                                              <span className="text-[11px] font-medium text-ink-plum">
                                                {copy.disputes.resolutionNotesLabel}
                                              </span>
                                              <input
                                                type="text"
                                                required
                                                minLength={3}
                                                data-testid="resolve-dispute-notes-input"
                                                value={resolveNotes}
                                                onChange={(e) =>
                                                  setResolveNotes(e.target.value)
                                                }
                                                placeholder={
                                                  copy.disputes.resolutionNotesPlaceholder
                                                }
                                                className="h-11 w-full rounded-lg border border-border-warm px-2.5 text-xs text-ink-plum sm:h-8"
                                              />
                                            </label>
                                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                              <label className="block space-y-1">
                                                <span className="text-[11px] font-medium text-ink-plum">
                                                  {copy.disputes.bonusInputLabel}
                                                </span>
                                                <input
                                                  type="number"
                                                  step="0.01"
                                                  min="0"
                                                  data-testid="resolve-dispute-bonus-input"
                                                  value={resolveBonus}
                                                  onChange={(e) =>
                                                    setResolveBonus(e.target.value)
                                                  }
                                                  className="h-11 w-full rounded-lg border border-border-warm px-2.5 font-mono text-xs text-ink-plum sm:h-8"
                                                />
                                              </label>
                                              <label className="block space-y-1">
                                                <span className="text-[11px] font-medium text-ink-plum">
                                                  {copy.disputes.deductionInputLabel}
                                                </span>
                                                <input
                                                  type="number"
                                                  step="0.01"
                                                  min="0"
                                                  data-testid="resolve-dispute-deduction-input"
                                                  value={resolveDeduction}
                                                  onChange={(e) =>
                                                    setResolveDeduction(e.target.value)
                                                  }
                                                  className="h-11 w-full rounded-lg border border-border-warm px-2.5 font-mono text-xs text-ink-plum sm:h-8"
                                                />
                                              </label>
                                            </div>
                                            <div className="flex justify-end gap-2">
                                              <Button
                                                type="button"
                                                size="sm"
                                                variant="ghost"
                                                onClick={() => setResolveTargetId(null)}
                                                className="min-h-11 rounded-full px-3 text-[11px] sm:h-7 sm:min-h-0"
                                              >
                                                {copy.disputes.cancelBtn}
                                              </Button>
                                              <Button
                                                type="submit"
                                                size="sm"
                                                disabled={resolvingDisputeId === d.id}
                                                data-testid="submit-resolve-dispute-btn"
                                                className="min-h-11 rounded-full bg-accent-terracotta px-3 text-[11px] text-white sm:h-7 sm:min-h-0"
                                              >
                                                {resolvingDisputeId === d.id
                                                  ? copy.disputes.resolvingBtn
                                                  : copy.disputes.resolveBtn}
                                              </Button>
                                            </div>
                                          </form>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </CardContent>
                )}
              </Card>
            );
          })}
        </div>
      )}

      {/* UPI Settlement Modal */}
      {upiModal && (() => {
        const upiUri = buildUpiPaymentUri({
          upiId: upiModal.upiId,
          payeeName: upiModal.recipientName,
          amount: upiModal.amount,
          orderId: upiModal.orderCode || upiModal.orderId,
        });
        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-3 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-4"
            role="dialog"
            aria-modal="true"
            data-testid="upi-settle-modal"
          >
            <Card className="max-h-[90dvh] w-full max-w-md overflow-y-auto border-border-warm bg-[#FFFDFB] pb-[env(safe-area-inset-bottom)] shadow-xl">
              <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
                <div className="min-w-0 flex-1">
                  <CardTitle className="font-sans text-lg font-bold text-ink-plum">
                    {copy.tracker.upiModalTitle}
                  </CardTitle>
                  <CardDescription className="text-xs text-ink-body">
                    {upiModal.orderCode ? `${upiModal.orderCode} · ` : ""}
                    {upiModal.orderTitle}
                  </CardDescription>
                </div>
                <button
                  type="button"
                  onClick={() => setUpiModal(null)}
                  className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-ink-body hover:bg-canvas-peach sm:size-8"
                >
                  <X className="size-4" />
                </button>
              </CardHeader>

              <CardContent>
                <form onSubmit={handleConfirmUpiSubmit} className="space-y-4">
                  {/* Live Dynamic UPI QR Code Card */}
                  {upiUri ? (
                    <div
                      data-testid="upi-qr-card"
                      className="flex flex-col items-center rounded-2xl border border-[#EEDBD0] bg-white p-3.5 text-center shadow-sm sm:p-4"
                    >
                      <QRCodeSVG
                        value={upiUri}
                        size={196}
                        level="M"
                        marginSize={4}
                        className="mx-auto h-auto w-full max-w-[160px] sm:max-w-[196px]"
                        aria-label={`UPI QR code for ${upiModal.recipientName}`}
                      />
                      <p className="mt-2.5 text-xs font-bold text-ink-plum">
                        {upiModal.recipientName} ·{" "}
                        <span className="font-mono">
                          {formatInrAmount(upiModal.amount)}
                        </span>
                      </p>
                      <div className="mt-1.5 flex flex-wrap items-center justify-center gap-2">
                        <span
                          data-testid="upi-qr-id-caption"
                          className="max-w-full rounded-full bg-canvas-peach/50 px-2.5 py-0.5 font-mono text-[11px] break-all text-ink-plum"
                        >
                          {upiModal.upiId.trim()}
                        </span>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            void navigator.clipboard?.writeText(upiModal.upiId.trim());
                            setCopiedUpi(true);
                            setTimeout(() => setCopiedUpi(false), 1800);
                          }}
                          className="min-h-11 rounded-full border-border-warm px-3 text-[11px] sm:h-7 sm:min-h-0 sm:px-2.5"
                        >
                          <Copy className="size-3" />
                          {copiedUpi ? copy.tracker.copiedUpi : copy.tracker.copyUpiBtn}
                        </Button>
                      </div>
                      <p className="mt-2 text-[11px] text-ink-body">
                        {copy.tracker.upiQrScanHint}
                      </p>
                    </div>
                  ) : (
                    <div
                      data-testid="upi-qr-empty-hint"
                      className="rounded-2xl border border-dashed border-[#EEDBD0] bg-canvas-peach/25 p-4 text-center text-xs text-ink-body"
                    >
                      <p className="font-semibold text-ink-plum">
                        {upiModal.recipientName} ·{" "}
                        <span className="font-mono">
                          {formatInrAmount(upiModal.amount)}
                        </span>
                      </p>
                      <p className="mt-1 text-[11px]">{copy.tracker.upiInvalidHint}</p>
                    </div>
                  )}

                  {upiUri && (
                    <a
                      href={upiUri}
                      data-testid="open-upi-app-link"
                      className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-border-warm bg-canvas-peach/45 text-xs font-semibold text-ink-plum hover:bg-canvas-peach sm:h-10 sm:min-h-0"
                    >
                      <ExternalLink className="size-3.5" />
                      {copy.tracker.openUpiAppBtn}
                    </a>
                  )}

                  <div>
                    <label
                      htmlFor="modal-upi-id-input"
                      className="text-xs font-semibold text-ink-plum"
                    >
                      {copy.tracker.upiIdLabel}
                    </label>
                    <input
                      id="modal-upi-id-input"
                      data-testid="modal-upi-id-input"
                      type="text"
                      value={upiModal.upiId}
                      onChange={(e) =>
                        setUpiModal((p) => (p ? { ...p, upiId: e.target.value } : p))
                      }
                      placeholder={copy.tracker.upiIdPlaceholder}
                      className="mt-1 h-11 w-full rounded-xl border border-border-warm bg-white px-3 font-mono text-xs text-ink-plum sm:h-10"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="upi-utr-input"
                      className="text-xs font-semibold text-ink-plum"
                    >
                      {copy.tracker.utrInputLabel}
                    </label>
                    <input
                      id="upi-utr-input"
                      data-testid="upi-utr-input"
                      type="text"
                      required
                      minLength={6}
                      value={upiModal.utr}
                      onChange={(e) =>
                        setUpiModal((p) => (p ? { ...p, utr: e.target.value } : p))
                      }
                      placeholder={copy.tracker.utrInputPlaceholder}
                      className="mt-1 h-11 w-full rounded-xl border border-border-warm bg-white px-3 font-mono text-xs text-ink-plum sm:h-10"
                    />
                  </div>

                  <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setUpiModal(null)}
                      className="min-h-11 w-full rounded-full border-border-warm px-4 text-xs sm:h-10 sm:min-h-0 sm:w-auto"
                    >
                      {copy.disputes.cancelBtn}
                    </Button>
                    <Button
                      type="submit"
                      data-testid="confirm-upi-paid-btn"
                      disabled={
                        settlingKey ===
                        `${upiModal.orderId}::${upiModal.recipientRole}::${upiModal.recipientId}`
                      }
                      className="min-h-11 w-full rounded-full bg-accent-terracotta px-5 text-xs text-white hover:opacity-95 sm:h-10 sm:min-h-0 sm:w-auto"
                    >
                      {copy.tracker.confirmUpiPaidBtn}
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          </div>
        );
      })()}

      <ShareSlipModal slip={activeSlip} onClose={() => setActiveSlip(null)} />
    </div>
  );
}
