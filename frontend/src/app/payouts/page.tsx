"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  Flag,
  Lock,
  RefreshCw,
  Share2,
  ShieldCheck,
  Volume2,
  VolumeX,
  Wallet,
} from "lucide-react";
import { ShareSlipModal } from "@/components/share/ShareSlipModal";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { apiClient, getAuthToken, isMockModeEnabled } from "@/lib/api";
import { resolveActiveMemberIdentity } from "@/lib/approvals-quorum";
import { useTranslatedTextLookup } from "@/lib/dynamic-translate";
import { formatInrAmount, formatTimeAgoOrClock } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import {
  usePageReadAloud,
  useReadAloud,
} from "@/lib/read-aloud-context";
import { buildPayoutsReadAloudSummary } from "@/lib/read-aloud-summaries";
import { useRole } from "@/lib/role-context";
import {
  localizePayoutExplanation,
  localizeUnitLabel,
  PAYOUTS_PAGE_COPY,
} from "@/lib/workspace-pages-i18n";
import { resolveMemberPhone } from "@/lib/sms-share";
import type {
  DisputeRecord,
  Order,
  OrderPayoutSummary,
  PayoutStage,
} from "@/types/api";

const STAGE_INDEX: Record<PayoutStage, number> = {
  work_done: 0,
  quality_passed: 1,
  buyer_paid: 2,
  payout_approved: 3,
};

export default function PayoutsPage() {
  const { locale } = useI18n();
  const { role, demoAccountName, isHydrated, userProfile } = useRole();
  const copy = PAYOUTS_PAGE_COPY[locale];

  const [demoAccounts, setDemoAccounts] = useState<
    Array<{ memberId: string; role: string; displayName: string }>
  >([]);
  const [memberUpiById, setMemberUpiById] = useState<Record<string, string>>({});

  const [orders, setOrders] = useState<Order[]>([]);
  const [selectedOrderId, setSelectedOrderId] = useState<string>("");
  const orderTitleTexts = useMemo(() => orders.map((o) => o.title), [orders]);
  const tx = useTranslatedTextLookup(orderTitleTexts, locale);
  const [summary, setSummary] = useState<OrderPayoutSummary | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [approving, setApproving] = useState<boolean>(false);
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
  const speechNote = speakingId ? speechBanner : null;
  const [activeSlip, setActiveSlip] = useState<PayoutSlipData | null>(null);
  const [buyerPortalPaths, setBuyerPortalPaths] = useState<Record<string, string>>({});
  const [disputes, setDisputes] = useState<DisputeRecord[]>([]);
  const [showDisputeForm, setShowDisputeForm] = useState<boolean>(false);
  const [disputeMemberId, setDisputeMemberId] = useState<string>("");
  const [disputeReason, setDisputeReason] = useState<string>("");
  const [submittingDispute, setSubmittingDispute] = useState<boolean>(false);
  const [disputeNotice, setDisputeNotice] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);
  const speechGenRef = useRef<number>(0);
  const speechFallbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearSpeechTimer = useCallback(() => {
    if (speechFallbackTimerRef.current !== null) {
      clearTimeout(speechFallbackTimerRef.current);
      speechFallbackTimerRef.current = null;
    }
  }, []);

  const fetchPayoutBundle = useCallback(
    async (targetOrderId?: string, memberIdOverride?: string) => {
      const orderList = await apiClient.listOrders({ role, locale });
      const resolvedId =
        targetOrderId ||
        orderList.find((o) => o.buyerPaid)?.id ||
        orderList[0]?.id ||
        "";
      const resolvedMemberId =
        memberIdOverride ||
        userProfile?.user_id ||
        resolveActiveMemberIdentity({
          role,
          demoAccountName,
          authToken: typeof window !== "undefined" ? getAuthToken() : null,
        }).memberId;
      const [payoutData, disputeList] = resolvedId
        ? await Promise.all([
            apiClient.getOrderPayouts(resolvedId, {
              role,
              locale,
              memberId: resolvedMemberId,
            }),
            apiClient
              .listOrderDisputes(resolvedId, { role, locale })
              .catch(() => [] as DisputeRecord[]),
          ])
        : [null, [] as DisputeRecord[]];
      return { orderList, resolvedId, payoutData, disputeList };
    },
    [demoAccountName, locale, role, userProfile?.user_id]
  );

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

  const loadData = useCallback(
    async (targetOrderId?: string) => {
      setLoading(true);
      setError(null);
      try {
        const { orderList, resolvedId, payoutData, disputeList } =
          await fetchPayoutBundle(
            targetOrderId || selectedOrderId,
            effectiveMemberId
          );
        setOrders(orderList);
        if (resolvedId) setSelectedOrderId(resolvedId);
        setSummary(payoutData);
        setDisputes(disputeList);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : copy.loadError
        );
      } finally {
        setLoading(false);
      }
    },
    [copy.loadError, effectiveMemberId, fetchPayoutBundle, selectedOrderId]
  );

  useEffect(() => {
    let active = true;
    const init = async () => {
      try {
        const [{ orderList, resolvedId, payoutData, disputeList }, accountsRes, membersRes] =
          await Promise.all([
            fetchPayoutBundle(),
            apiClient.getDemoAccounts().catch(() => null),
            apiClient.listMembers({ role, locale }).catch(() => []),
          ]);
        if (!active) return;
        setError(null);
        setOrders(orderList);
        if (resolvedId) setSelectedOrderId(resolvedId);
        setSummary(payoutData);
        setDisputes(disputeList);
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
            if (m.upiId?.trim()) {
              upiMap[m.id] = m.upiId.trim();
            }
          }
          setMemberUpiById(upiMap);
        }
      } catch (err) {
        if (!active) return;
        setError(
          err instanceof Error ? err.message : copy.loadError
        );
      } finally {
        if (active) setLoading(false);
      }
    };
    void init();
    return () => {
      active = false;
      clearSpeechTimer();
    };
  }, [clearSpeechTimer, copy.loadError, fetchPayoutBundle, locale, role]);

  const handleOrderSelect = async (orderId: string) => {
    setSelectedOrderId(orderId);
    setLoading(true);
    setError(null);
    setDisputeNotice(null);
    setDisputeMemberId("");
    try {
      const [payoutData, disputeList] = await Promise.all([
        apiClient.getOrderPayouts(orderId, {
          role,
          locale,
          memberId: effectiveMemberId,
        }),
        apiClient
          .listOrderDisputes(orderId, { role, locale })
          .catch(() => [] as DisputeRecord[]),
      ]);
      setSummary(payoutData);
      setDisputes(disputeList);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : copy.loadOrderError
      );
    } finally {
      setLoading(false);
    }
  };

  const handleCreateDispute = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!selectedOrderId || submittingDispute) return;
    const trimmed = disputeReason.trim();
    if (trimmed.length < 3) {
      setDisputeNotice({ kind: "error", text: copy.disputes.minReasonError });
      return;
    }

    setSubmittingDispute(true);
    setDisputeNotice(null);
    try {
      const created = await apiClient.createOrderDispute(
        selectedOrderId,
        {
          ...(disputeMemberId ? { memberId: disputeMemberId } : {}),
          reason: trimmed,
        },
        { role, locale }
      );
      setDisputes((prev) => [created, ...prev]);
      setDisputeReason("");
      setShowDisputeForm(false);
      setDisputeNotice({ kind: "success", text: copy.disputes.submitSuccess });
    } catch (err) {
      setDisputeNotice({
        kind: "error",
        text:
          err instanceof Error && err.message
            ? err.message
            : copy.disputes.submitError,
      });
    } finally {
      setSubmittingDispute(false);
    }
  };

  const handleApproveRelease = async () => {
    if (!selectedOrderId) return;
    setApproving(true);
    setError(null);
    try {
      const updated = await apiClient.approvePayoutRelease(selectedOrderId, {
        role,
        locale,
      });
      setSummary(updated);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : copy.approveError
      );
    } finally {
      setApproving(false);
    }
  };

  const payoutsPageSummary = useMemo(() => {
    const selectedOrd = orders.find((o) => o.id === selectedOrderId);
    const resolvedTitle = selectedOrd
      ? tx(selectedOrd.title)
      : summary?.order_title || "";
    return buildPayoutsReadAloudSummary({
      locale,
      orderTitle: resolvedTitle,
      summary,
      isMemberRole: role === "member",
      isCheckerRole: role === "quality_checker",
      activeMemberId: effectiveMemberId,
    });
  }, [effectiveMemberId, locale, orders, role, selectedOrderId, summary, tx]);

  const isLeader = role === "leader";
  const isChecker = role === "quality_checker";
  const isMember = role === "member";

  const visiblePayoutItems = useMemo(() => {
    if (!summary || isChecker) return [];
    if (isMember) {
      return summary.items.filter(
        (item) =>
          item.member_id === effectiveMemberId ||
          item.member_name.trim().toLowerCase() ===
            activeMember.displayName.trim().toLowerCase()
      );
    }
    return summary.items;
  }, [activeMember.displayName, effectiveMemberId, isChecker, isMember, summary]);

  const visibleDisputes = useMemo(() => {
    if (isChecker) return [];
    if (isMember) {
      return disputes.filter(
        (d) => !d.memberId || d.memberId === effectiveMemberId
      );
    }
    return disputes;
  }, [disputes, effectiveMemberId, isChecker, isMember]);

  usePageReadAloud(payoutsPageSummary);

  const handleReadAloud = (memberId: string, memberName: string, text: string) => {
    clearSpeechTimer();
    speechGenRef.current += 1;
    const trackId = `payout-${memberId}`;

    if ((globalIsSpeaking || globalIsLoading) && globalActiveId === trackId) {
      stop();
      setSpeechBanner(null);
      return;
    }

    setSpeechBanner(copy.speechReadingNow(memberName));
    void speak(text, trackId);
  };

  const currentStageIdx = summary ? STAGE_INDEX[summary.stage] : 0;
  const selectedOrderRecord = orders.find((o) => o.id === selectedOrderId);
  const selectedBuyerPath = selectedOrderId
    ? buyerPortalPaths[selectedOrderId] ?? `/buyer/${selectedOrderId}`
    : "/buyer";

  useEffect(() => {
    if (!selectedOrderId || isMockModeEnabled() || buyerPortalPaths[selectedOrderId]) {
      return;
    }
    let active = true;
    apiClient
      .getBuyerPaymentLink(selectedOrderId, { role, locale })
      .then((res) => {
        if (!active || !res?.path) return;
        setBuyerPortalPaths((prev) => ({
          ...prev,
          [selectedOrderId]: res.path,
        }));
      })
      .catch(() => {
        // Keep base /buyer/{id} path cleanly if unavailable
      });
    return () => {
      active = false;
    };
  }, [buyerPortalPaths, locale, role, selectedOrderId]);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-sans text-2xl font-bold tracking-tight text-ink-plum sm:text-3xl">
            {copy.pageTitle}
          </h1>
          <p className="mt-1 text-sm text-ink-body">
            {copy.pageSubtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {orders.length > 0 && (
            <Select
              value={selectedOrderId}
              onValueChange={(val) => {
                if (val) void handleOrderSelect(val);
              }}
            >
              <SelectTrigger
                aria-label={copy.selectOrderLabel}
                className="h-11 w-full rounded-full border-border-warm bg-surface-ivory px-4 text-ink-plum sm:w-auto sm:min-w-[240px]"
              >
                <SelectValue placeholder={copy.chooseOrderPlaceholder}>
                  {selectedOrderRecord
                    ? `${selectedOrderRecord.code} — ${tx(selectedOrderRecord.title)}`
                    : copy.chooseOrderPlaceholder}
                </SelectValue>
              </SelectTrigger>
              <SelectContent className="border-border-warm bg-surface-ivory">
                {orders.map((order) => (
                  <SelectItem key={order.id} value={order.id}>
                    {order.code} — {tx(order.title)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <Button
            variant="outline"
            size="lg"
            onClick={() => void loadData(selectedOrderId)}
            className="h-11 rounded-full border-border-warm bg-surface-ivory px-4 text-ink-plum hover:bg-surface-ivory/80"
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
            onClick={() => void loadData(selectedOrderId)}
            className="rounded-full"
          >
            {copy.tryAgain}
          </Button>
        </div>
      )}

      {speechNote && (
        <p className="rounded-xl bg-surface-ivory px-4 py-2.5 text-xs text-ink-body">
          {speechNote}
        </p>
      )}

      {loading ? (
        <div className="space-y-5">
          <div className="h-32 animate-pulse rounded-2xl bg-surface-ivory" />
          <div className="h-64 animate-pulse rounded-2xl bg-surface-ivory" />
        </div>
      ) : !summary ? (
        <Card className="border-border-warm bg-surface-ivory text-center shadow-none">
          <CardContent className="space-y-3 py-12">
            <Wallet className="mx-auto size-10 text-accent-terracotta" />
            <h2 className="font-sans text-xl font-semibold text-ink-plum">
              {copy.emptyTitle}
            </h2>
            <p className="text-sm text-ink-body">
              {copy.emptyDescription}
            </p>
          </CardContent>
        </Card>
      ) : (
        <>
          {/* 4-Stage Payout Stepper */}
          <Card className="bg-surface-ivory shadow-none">
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <CardTitle className="font-sans text-xl font-bold text-ink-plum">
                    {copy.stepperTitle}
                  </CardTitle>
                  <CardDescription className="mt-1 text-ink-body">
                    {copy.stepperSubtitle}
                  </CardDescription>
                </div>
                {!isChecker && (
                  <div className="rounded-2xl bg-[#F7EAE1]/60 px-5 py-3 text-right">
                    <p className="text-xs text-muted-foreground">
                      {isMember ? copy.yourPayoutBadge : copy.totalNetPayout}
                    </p>
                    <p className="mt-0.5 font-sans text-2xl font-bold text-ink-plum tabular-nums">
                      {formatInrAmount(
                        isMember
                          ? visiblePayoutItems[0]?.net_payout ?? "0.00"
                          : summary.total_net_payout
                      )}
                    </p>
                  </div>
                )}
              </div>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {copy.steps.map((step, idx) => {
                  const done =
                    step.key === "work_done"
                      ? summary.total_logged_units > 0 || currentStageIdx >= idx
                      : step.key === "quality_passed"
                      ? summary.quality_passed
                      : step.key === "buyer_paid"
                      ? summary.buyer_paid
                      : summary.quorum_approved || summary.release_allowed;
                  return (
                    <div
                      key={step.key}
                      className={`rounded-2xl p-5 ${
                        done
                          ? "bg-canvas-peach text-ink-plum"
                          : "bg-[#F7EAE1]/35 text-ink-body"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-ink-plum">
                          {step.title}
                        </span>
                        {done ? (
                          <CheckCircle2
                            className="size-4 text-accent-terracotta"
                            aria-label={copy.completedAria}
                          />
                        ) : (
                          <Lock
                            className="size-4 text-muted-foreground"
                            aria-label={copy.waitingAria}
                          />
                        )}
                      </div>
                      <p className="mt-1 text-xs text-ink-body">{step.subtitle}</p>
                    </div>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#F7EAE1]/55 p-4">
                <div className="text-sm text-ink-body">
                  {summary.release_allowed ? (
                    <span className="font-semibold text-ink-plum">
                      {copy.gates.released}
                    </span>
                  ) : !summary.quality_passed ? (
                    <span>{copy.gates.waitingQuality}</span>
                  ) : !summary.buyer_paid ? (
                    <div className="flex flex-wrap items-center gap-3">
                      <span>{copy.gates.waitingBuyer}</span>
                      {selectedOrderId && (
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-9 rounded-full border-border-warm bg-surface-ivory px-3.5 text-ink-plum"
                          nativeButton={false}
                          render={<Link href={selectedBuyerPath} />}
                        >
                          <ExternalLink className="size-3.5" />
                          {copy.gates.openBuyerLink}
                        </Button>
                      )}
                    </div>
                  ) : (
                    <span>
                      {copy.gates.readyForQuorum}
                    </span>
                  )}
                </div>
                {isLeader && !summary.quorum_approved && (
                  <Button
                    size="lg"
                    disabled={
                      approving || !summary.quality_passed || !summary.buyer_paid
                    }
                    onClick={() => void handleApproveRelease()}
                    className="h-11 rounded-full bg-accent-terracotta px-5 text-white hover:opacity-95 disabled:opacity-50"
                  >
                    {approving ? copy.approving : copy.approveReleaseBtn}
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>

          {isChecker ? (
            <Card
              data-testid="qc-payout-restricted-card"
              className="border-border-warm bg-surface-ivory shadow-none"
            >
              <CardContent className="flex flex-col items-start justify-between gap-4 py-8 sm:flex-row sm:items-center">
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2 text-ink-plum">
                    <Lock className="size-4 text-accent-terracotta" />
                    <h2 className="font-sans text-lg font-bold">
                      {copy.payoutRollup.qcRestrictedTitle}
                    </h2>
                  </div>
                  <p className="text-sm text-ink-body">
                    {copy.payoutRollup.qcRestrictedDesc}
                  </p>
                </div>
                <Button
                  variant="outline"
                  className="h-10 shrink-0 rounded-full border-border-warm bg-canvas-cream px-4 font-semibold text-ink-plum hover:bg-canvas-peach"
                  nativeButton={false}
                  render={<Link href="/quality" />}
                >
                  {copy.payoutRollup.openQualityLink}
                </Button>
              </CardContent>
            </Card>
          ) : (
            <>
              {/* Leader-only Group Profit Protection Strip & Member-Wise Payout Rollup */}
              {isLeader && summary.profit_protection && (
                <Card
                  data-testid="profit-protection-strip"
                  className="border-border-warm bg-surface-ivory shadow-none"
                >
                  <CardHeader className="pb-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <ShieldCheck className="size-4 text-accent-terracotta" />
                        <CardTitle className="font-sans text-base font-bold text-ink-plum">
                          {copy.profitProtection.title}
                        </CardTitle>
                      </div>
                      <Badge
                        variant="outline"
                        data-testid="profit-rejection-rate-badge"
                        className="border-border-warm bg-canvas-peach/70 px-3 py-0.5 text-xs font-semibold text-ink-plum tabular-nums"
                      >
                        {copy.profitProtection.rejectionRateLabel}:{" "}
                        {summary.profit_protection.rejection_rate_percent ??
                          summary.profit_protection.rejection_rate_pct ??
                          "0.0"}
                        %
                      </Badge>
                    </div>
                    <CardDescription className="text-xs text-ink-body">
                      {summary.profit_protection.total_rejected > 0
                        ? copy.profitProtection.alertNote
                        : copy.profitProtection.healthyNote}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                      <div className="rounded-xl border border-border-warm/60 bg-canvas-cream/80 p-3">
                        <p className="text-[11px] font-medium text-muted-foreground">
                          {copy.profitProtection.projectedProfit}
                        </p>
                        <p className="mt-1 font-sans text-base font-bold text-ink-plum tabular-nums">
                          {formatInrAmount(
                            summary.profit_protection.projected_group_profit ?? "0.00"
                          )}
                        </p>
                      </div>
                      <div className="rounded-xl border border-border-warm/60 bg-canvas-cream/80 p-3">
                        <p className="text-[11px] font-medium text-muted-foreground">
                          {copy.profitProtection.materialLoss}
                        </p>
                        <p className="mt-1 font-sans text-base font-bold text-[#8E1E1B] tabular-nums">
                          {formatInrAmount(
                            summary.profit_protection.total_rejected_material_loss ?? "0.00"
                          )}
                        </p>
                      </div>
                      <div className="rounded-xl border border-border-warm/60 bg-canvas-cream/80 p-3">
                        <p className="text-[11px] font-medium text-muted-foreground">
                          {copy.profitProtection.effortStipend}
                        </p>
                        <p className="mt-1 font-sans text-base font-bold text-[#7D510D] tabular-nums">
                          {formatInrAmount(
                            summary.profit_protection.total_rejected_stipend ?? "0.00"
                          )}
                        </p>
                      </div>
                      <div className="rounded-xl border border-accent-terracotta/30 bg-[#F7EAE1]/70 p-3">
                        <p className="text-[11px] font-semibold text-ink-plum">
                          {copy.profitProtection.revisedProfit}
                        </p>
                        <p
                          data-testid="revised-group-profit-value"
                          className="mt-1 font-sans text-base font-bold text-ink-plum tabular-nums"
                        >
                          {formatInrAmount(
                            summary.profit_protection.revised_group_profit ??
                              summary.profit_protection.adjusted_group_profit ??
                              "0.00"
                          )}
                        </p>
                      </div>
                    </div>

                    {summary.items.length > 0 && (
                      <div
                        data-testid="leader-payout-rollup-table"
                        className="overflow-x-auto rounded-xl border border-border-warm/70"
                      >
                        <div className="border-b border-border-warm/60 bg-canvas-peach/45 px-4 py-2.5 text-xs font-bold tracking-wide text-ink-plum uppercase">
                          {copy.payoutRollup.title}
                        </div>
                        <table className="w-full min-w-[560px] text-left text-xs">
                          <thead className="border-b border-border-warm/60 bg-canvas-cream/60 text-[11px] font-semibold text-muted-foreground">
                            <tr>
                              <th className="px-4 py-2.5">{copy.payoutRollup.memberCol}</th>
                              <th className="px-4 py-2.5">{copy.payoutRollup.taskCol}</th>
                              <th className="px-4 py-2.5 text-right">{copy.payoutRollup.gradeACol}</th>
                              <th className="px-4 py-2.5 text-right">{copy.payoutRollup.reworkHeldCol}</th>
                              <th className="px-4 py-2.5 text-right">{copy.payoutRollup.rejectedCapCol}</th>
                              <th className="px-4 py-2.5 text-right">{copy.payoutRollup.payableNowCol}</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border-warm/50 bg-surface-ivory">
                            {summary.items.map((item) => (
                              <tr key={item.member_id}>
                                <td className="px-4 py-2.5 font-semibold text-ink-plum">
                                  {item.member_name}
                                </td>
                                <td className="px-4 py-2.5 text-ink-body">
                                  {item.task_name}
                                </td>
                                <td className="px-4 py-2.5 text-right font-mono text-[#244D32] tabular-nums">
                                  {formatInrAmount(item.grade_a_pay ?? item.gross_piece_earnings)}
                                </td>
                                <td className="px-4 py-2.5 text-right font-mono text-[#7D510D] tabular-nums">
                                  {formatInrAmount(item.rework_held_potential ?? "0.00")}
                                </td>
                                <td className="px-4 py-2.5 text-right font-mono text-[#8E1E1B] tabular-nums">
                                  {formatInrAmount(item.rejected_stipend_pay ?? "0.00")}
                                </td>
                                <td className="px-4 py-2.5 text-right font-mono font-bold text-ink-plum tabular-nums">
                                  {formatInrAmount(item.total_payable_now ?? item.net_payout)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                          <tfoot className="border-t border-border-warm bg-[#F7EAE1]/55 font-semibold text-ink-plum">
                            <tr>
                              <td colSpan={5} className="px-4 py-2.5 text-right">
                                {copy.payoutRollup.totalRow}
                              </td>
                              <td
                                data-testid="rollup-order-total-value"
                                className="px-4 py-2.5 text-right font-mono font-bold tabular-nums"
                              >
                                {formatInrAmount(summary.total_net_payout)}
                              </td>
                            </tr>
                          </tfoot>
                        </table>
                      </div>
                    )}
                  </CardContent>
                </Card>
              )}

              {/* Member Earnings Breakdown + "Why you got this amount" + Read Aloud */}
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-sans text-xl font-bold text-ink-plum sm:text-2xl">
                      {isMember ? copy.yourPayoutBadge : copy.breakdownTitle}
                    </h2>
                    {isMember && (
                      <p className="mt-0.5 text-xs text-ink-body sm:text-sm">
                        {copy.payoutRollup.memberSelfSubtitle}
                      </p>
                    )}
                  </div>
                  {isLeader && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-8 rounded-full px-3 text-xs font-semibold text-accent-terracotta hover:bg-canvas-peach"
                      nativeButton={false}
                      render={<Link href="/quality" />}
                    >
                      <ArrowRight className="size-3.5" />
                      {copy.payoutRollup.openQualityLink.replace(" →", "")}
                    </Button>
                  )}
                </div>

                {visiblePayoutItems.length === 0 ? (
                  <Card className="border-border-warm bg-surface-ivory shadow-none">
                    <CardContent className="py-8 text-center text-sm text-ink-body">
                      {copy.noVerifiedLogs}
                    </CardContent>
                  </Card>
                ) : (
                  <div className={isMember ? "grid gap-6 md:max-w-2xl" : "grid gap-6 md:grid-cols-2"}>
                    {visiblePayoutItems.map((item) => {
                  const rawUnitLabel = item.unit_label || summary.unit_label || "units";
                  const unitLabel = localizeUnitLabel(rawUnitLabel, locale);
                  const explanation = localizePayoutExplanation(
                    item,
                    unitLabel,
                    locale
                  );
                  const isOwnPayout =
                    role === "member" &&
                    (item.member_id === activeMember.memberId ||
                      item.member_name.trim().toLowerCase() ===
                        activeMember.displayName.trim().toLowerCase());
                  const canShareSlip = role !== "member" || isOwnPayout;

                  return (
                    <Card
                      key={item.member_id}
                      data-testid={`payout-member-card-${item.member_id}`}
                      className={
                        isOwnPayout
                          ? "border-accent-terracotta/70 bg-surface-ivory ring-2 ring-accent-terracotta/20 shadow-xs"
                          : "bg-surface-ivory shadow-none"
                      }
                    >
                      <CardHeader className="pb-1">
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <CardTitle className="font-sans text-lg font-bold text-ink-plum">
                                {item.member_name}
                              </CardTitle>
                              {isOwnPayout && (
                                <Badge
                                  variant="outline"
                                  data-testid="your-payout-badge"
                                  className="border-accent-terracotta/40 bg-[#F9EBEC] px-2.5 py-0.5 text-[11px] font-semibold text-ink-plum"
                                >
                                  {copy.yourPayoutBadge}
                                </Badge>
                              )}
                            </div>
                            <CardDescription className="text-ink-body">
                              {item.task_name}
                            </CardDescription>
                          </div>
                          <div className="text-right">
                            <p className="text-xs text-muted-foreground">{copy.netPayoutLabel}</p>
                            <p className="font-sans text-2xl font-bold text-ink-plum tabular-nums">
                              {formatInrAmount(item.net_payout)}
                            </p>
                          </div>
                        </div>
                      </CardHeader>

                      <CardContent className="space-y-5">
                        <div className="grid grid-cols-3 gap-3 rounded-2xl bg-[#F7EAE1]/50 p-4 text-center text-xs">
                          <div>
                            <p className="text-muted-foreground">{copy.acceptedLabel}</p>
                            <p className="mt-1 font-semibold text-ink-plum tabular-nums">
                              {item.accepted_quantity} {unitLabel}
                            </p>
                          </div>
                          <div>
                            <p className="text-muted-foreground">{copy.ratePerUnitLabel}</p>
                            <p className="mt-1 font-semibold text-ink-plum tabular-nums">
                              {formatInrAmount(item.piece_rate)}
                            </p>
                          </div>
                          <div>
                            <p className="text-muted-foreground">{copy.reworkLabel}</p>
                            <p className="mt-1 font-semibold text-ink-plum tabular-nums">
                              {item.rework_quantity} {unitLabel}
                            </p>
                          </div>
                        </div>

                        <div className="space-y-2.5 border-t border-border-warm/60 pt-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-semibold tracking-wide text-ink-plum uppercase">
                              {copy.whyHeading}
                            </span>
                            <div className="flex flex-wrap items-center gap-2">
                              {canShareSlip && (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  data-testid={`share-payout-slip-${item.member_id}`}
                                  onClick={() => {
                                    const selectedOrder = orders.find(
                                      (o) => o.id === selectedOrderId
                                    );
                                    const stageStep = copy.steps.find(
                                      (s) => s.key === summary.stage
                                    );
                                    const memberPhone = resolveMemberPhone(
                                      item.member_id,
                                      item.member_name
                                    );
                                    setActiveSlip({
                                      kind: "payout",
                                      orderTitle:
                                        summary.order_title ||
                                        selectedOrder?.title ||
                                        "SHG Order",
                                      orderCode: selectedOrder?.code,
                                      memberId: item.member_id,
                                      memberName: item.member_name,
                                      memberPhone,
                                      taskName: item.task_name,
                                      acceptedUnits: item.accepted_quantity,
                                      reworkUnits: item.rework_quantity,
                                      unitLabel,
                                      pieceRateInr: formatInrAmount(item.piece_rate),
                                      grossAmountInr: formatInrAmount(
                                        item.gross_piece_earnings
                                      ),
                                      bonusInr: formatInrAmount(item.bonus),
                                      deductionsInr: formatInrAmount(item.deductions),
                                      netPayoutInr: formatInrAmount(item.net_payout),
                                      stageLabel: stageStep?.title ?? summary.stage,
                                      explanation,
                                      qualityPassed: summary.quality_passed,
                                      buyerPaid: summary.buyer_paid,
                                      quorumApproved: summary.quorum_approved,
                                      defaultUpiId:
                                        memberUpiById[item.member_id] ||
                                        (item.member_id === userProfile?.user_id
                                          ? userProfile?.upi_id || undefined
                                          : undefined),
                                    });
                                  }}
                                  className="h-9 rounded-full border-border-warm bg-surface-ivory px-3.5 text-ink-plum hover:bg-canvas-peach"
                                >
                                  <Share2 className="size-4" />
                                  {copy.shareSlipBtn}
                                </Button>
                              )}
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                aria-pressed={speakingId === item.member_id}
                                onClick={() =>
                                  handleReadAloud(
                                    item.member_id,
                                    item.member_name,
                                    explanation
                                  )
                                }
                                className="h-9 rounded-full border-border-warm bg-surface-ivory px-3.5 text-ink-plum hover:bg-canvas-peach"
                              >
                                {speakingId === item.member_id ? (
                                  <>
                                    <VolumeX className="size-4" />
                                    {copy.stopSpeechBtn}
                                  </>
                                ) : (
                                  <>
                                    <Volume2 className="size-4" />
                                    {copy.readAloudBtn}
                                  </>
                                )}
                              </Button>
                            </div>
                          </div>
                          <div className="space-y-1.5 rounded-xl border border-border-warm/60 bg-[#FAF6F1] p-3 text-xs">
                            <div className="flex items-center justify-between gap-2 text-[#244D32]">
                              <span>
                                {copy.tierBreakdown.gradeALabel} ({item.accepted_quantity} ×{" "}
                                {formatInrAmount(item.piece_rate)})
                              </span>
                              <span className="font-mono font-semibold tabular-nums">
                                {formatInrAmount(item.grade_a_pay ?? item.gross_piece_earnings)}
                              </span>
                            </div>
                            {item.rework_quantity > 0 && (
                              <div className="flex items-center justify-between gap-2 text-[#7D510D]">
                                <span>
                                  {copy.tierBreakdown.reworkHeldLabel} ({item.rework_quantity}{" "}
                                  {unitLabel})
                                  {item.rework_held_potential
                                    ? ` · ${copy.tierBreakdown.reworkHeldSuffix(
                                        formatInrAmount(item.rework_held_potential)
                                      )}`
                                    : ""}
                                </span>
                                <span className="font-mono font-semibold tabular-nums">
                                  {formatInrAmount(item.rework_payable_now ?? "0.00")}
                                </span>
                              </div>
                            )}
                            {item.rejected_quantity > 0 && (
                              <div className="space-y-0.5 text-[#8E1E1B]">
                                <div className="flex items-center justify-between gap-2">
                                  <span>
                                    {copy.tierBreakdown.rejectedStipendLabel} (
                                    {item.stipend_eligible_rejected ?? item.rejected_quantity}/
                                    {item.rejected_quantity} ×{" "}
                                    {formatInrAmount(item.stipend_rate_per_unit ?? "0.00")})
                                  </span>
                                  <span className="font-mono font-semibold tabular-nums">
                                    {formatInrAmount(item.rejected_stipend_pay ?? "0.00")}
                                  </span>
                                </div>
                                {(item.uncapped_excess_rejected ?? 0) > 0 && (
                                  <p className="text-[11px] font-medium text-[#8E1E1B]/90">
                                    {copy.tierBreakdown.excessRejectedNote(
                                      item.uncapped_excess_rejected ?? 0
                                    )}
                                  </p>
                                )}
                              </div>
                            )}
                            <div className="flex items-center justify-between gap-2 border-t border-border-warm/60 pt-1.5 font-semibold text-ink-plum">
                              <span>{copy.tierBreakdown.totalPayableNowLabel}</span>
                              <span className="font-mono tabular-nums">
                                {formatInrAmount(item.total_payable_now ?? item.net_payout)}
                              </span>
                            </div>
                          </div>
                          <p className="text-sm leading-relaxed text-ink-body">
                            {explanation}
                          </p>
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            )}
          </div>

          {/* Payout Questions & Disputes */}
          <Card className="border-border-warm bg-surface-ivory shadow-none">
            <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1">
                <CardTitle className="flex items-center gap-2 font-sans text-lg font-bold text-ink-plum">
                  <Flag className="size-4 text-accent-terracotta" />
                  <span>{copy.disputes.title}</span>
                </CardTitle>
                <CardDescription className="text-xs text-ink-body sm:text-sm">
                  {copy.disputes.subtitle}
                </CardDescription>
              </div>
              <Button
                type="button"
                variant={showDisputeForm ? "outline" : "default"}
                onClick={() => {
                  setShowDisputeForm((v) => !v);
                  setDisputeNotice(null);
                }}
                data-testid="raise-dispute-toggle-btn"
                className={
                  showDisputeForm
                    ? "h-10 w-full rounded-full border-border-warm px-4 text-ink-plum sm:w-auto"
                    : "h-10 w-full rounded-full bg-ink-plum px-4 text-white hover:opacity-95 sm:w-auto"
                }
              >
                <Flag className="size-4" />
                {showDisputeForm ? copy.disputes.cancelBtn : copy.disputes.raiseBtn}
              </Button>
            </CardHeader>

            <CardContent className="space-y-4">
              {disputeNotice && (
                <div
                  role={disputeNotice.kind === "error" ? "alert" : "status"}
                  data-testid="dispute-status-banner"
                  className={`flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
                    disputeNotice.kind === "error"
                      ? "border-destructive/40 bg-destructive/5 text-destructive"
                      : "border-[#BDD3B9] bg-[#E6EFE4] text-[#244D32]"
                  }`}
                >
                  {disputeNotice.kind === "error" ? (
                    <AlertCircle className="size-4 shrink-0" />
                  ) : (
                    <CheckCircle2 className="size-4 shrink-0" />
                  )}
                  <span>{disputeNotice.text}</span>
                </div>
              )}

              {showDisputeForm && (
                <form
                  onSubmit={handleCreateDispute}
                  data-testid="raise-dispute-form"
                  className="space-y-4 rounded-2xl border border-border-warm bg-canvas-peach/45 p-4"
                >
                  <div className="space-y-1.5">
                    <label
                      htmlFor="dispute-member-select"
                      className="block text-xs font-semibold text-ink-plum"
                    >
                      {copy.disputes.memberLabel}
                    </label>
                    <select
                      id="dispute-member-select"
                      value={disputeMemberId}
                      onChange={(e) => setDisputeMemberId(e.target.value)}
                      className="h-10 w-full rounded-xl border border-border-warm bg-surface-ivory px-3 text-sm text-ink-plum"
                    >
                      <option value="">{copy.disputes.generalOrderOption}</option>
                      {visiblePayoutItems.map((member) => (
                        <option key={member.member_id} value={member.member_id}>
                          {member.member_name} — {member.task_name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-2">
                    <label
                      htmlFor="dispute-reason-input"
                      className="block text-xs font-semibold text-ink-plum"
                    >
                      {copy.disputes.reasonLabel}
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {copy.disputes.quickReasons.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setDisputeReason(preset)}
                          className="min-h-8 cursor-pointer rounded-full border border-border-warm bg-surface-ivory px-3 py-1 text-xs font-medium text-ink-plum transition-colors hover:bg-canvas-peach"
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                    <textarea
                      id="dispute-reason-input"
                      data-testid="dispute-reason-input"
                      rows={3}
                      required
                      minLength={3}
                      value={disputeReason}
                      onChange={(e) => setDisputeReason(e.target.value)}
                      placeholder={copy.disputes.reasonPlaceholder}
                      className="w-full rounded-xl border border-border-warm bg-surface-ivory p-3 text-sm text-ink-plum placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum"
                    />
                  </div>

                  <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setShowDisputeForm(false)}
                      className="h-10 w-full rounded-full border-border-warm sm:w-auto"
                    >
                      {copy.disputes.cancelBtn}
                    </Button>
                    <Button
                      type="submit"
                      disabled={submittingDispute}
                      data-testid="submit-dispute-btn"
                      className="h-10 w-full rounded-full bg-accent-terracotta px-5 text-white hover:opacity-95 sm:w-auto"
                    >
                      {submittingDispute
                        ? copy.disputes.submittingBtn
                        : copy.disputes.submitBtn}
                    </Button>
                  </div>
                </form>
              )}

              {visibleDisputes.length === 0 ? (
                <p className="rounded-xl bg-canvas-peach/35 px-4 py-3 text-xs text-ink-body">
                  {copy.disputes.emptyList}
                </p>
              ) : (
                <div className="space-y-2.5" data-testid="disputes-list">
                  {visibleDisputes.map((d) => {
                    const matchedMember = visiblePayoutItems.find(
                      (m) => m.member_id === d.memberId
                    );
                    return (
                      <div
                        key={d.id}
                        className="space-y-1.5 rounded-xl border border-border-warm/80 bg-canvas-peach/30 p-3.5 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-ink-plum">
                            {matchedMember?.member_name ?? copy.disputes.generalOrderOption}
                          </span>
                          <div className="flex items-center gap-2">
                            <Badge
                              variant="outline"
                              className={
                                d.status === "resolved"
                                  ? "border-[#BDD3B9] bg-[#E6EFE4] text-[#244D32]"
                                  : "border-[#E2C98A] bg-[#FBF2DB] text-[#7D510D]"
                              }
                            >
                              {d.status === "resolved"
                                ? copy.disputes.statusResolved
                                : copy.disputes.statusOpen}
                            </Badge>
                            <span className="text-[11px] text-muted-foreground">
                              {formatTimeAgoOrClock(d.createdAt)}
                            </span>
                          </div>
                        </div>
                        <p className="text-sm leading-relaxed text-ink-body">{d.reason}</p>
                        {d.resolutionNotes && (
                          <p className="rounded-lg bg-surface-ivory px-2.5 py-1.5 text-xs text-ink-plum">
                            {d.resolutionNotes}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
            </>
          )}
        </>
      )}

      <ShareSlipModal slip={activeSlip} onClose={() => setActiveSlip(null)} />
    </div>
  );
}
