"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Flag,
  Lock,
  RefreshCw,
  Share2,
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
import { useRole } from "@/lib/role-context";
import { playTtsReadback, stopTtsPlayback } from "@/lib/tts";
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
  const { role, demoAccountName, isHydrated } = useRole();
  const copy = PAYOUTS_PAGE_COPY[locale];

  const [demoAccounts, setDemoAccounts] = useState<
    Array<{ memberId: string; role: string; displayName: string }>
  >([]);

  const [orders, setOrders] = useState<Order[]>([]);
  const [selectedOrderId, setSelectedOrderId] = useState<string>("");
  const orderTitleTexts = useMemo(() => orders.map((o) => o.title), [orders]);
  const tx = useTranslatedTextLookup(orderTitleTexts, locale);
  const [summary, setSummary] = useState<OrderPayoutSummary | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [approving, setApproving] = useState<boolean>(false);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [speechNote, setSpeechNote] = useState<string | null>(null);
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
    async (targetOrderId?: string) => {
      const orderList = await apiClient.listOrders({ role, locale });
      const resolvedId =
        targetOrderId ||
        orderList.find((o) => o.buyerPaid)?.id ||
        orderList[0]?.id ||
        "";
      const [payoutData, disputeList] = resolvedId
        ? await Promise.all([
            apiClient.getOrderPayouts(resolvedId, { role, locale }),
            apiClient
              .listOrderDisputes(resolvedId, { role, locale })
              .catch(() => [] as DisputeRecord[]),
          ])
        : [null, [] as DisputeRecord[]];
      return { orderList, resolvedId, payoutData, disputeList };
    },
    [locale, role]
  );

  const loadData = useCallback(
    async (targetOrderId?: string) => {
      setLoading(true);
      setError(null);
      try {
        const { orderList, resolvedId, payoutData, disputeList } =
          await fetchPayoutBundle(targetOrderId || selectedOrderId);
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
    [copy.loadError, fetchPayoutBundle, selectedOrderId]
  );

  useEffect(() => {
    let active = true;
    const init = async () => {
      try {
        const [{ orderList, resolvedId, payoutData, disputeList }, accountsRes] =
          await Promise.all([
            fetchPayoutBundle(),
            apiClient.getDemoAccounts().catch(() => null),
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
      stopTtsPlayback();
    };
  }, [clearSpeechTimer, copy.loadError, fetchPayoutBundle]);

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

  const handleOrderSelect = async (orderId: string) => {
    setSelectedOrderId(orderId);
    setLoading(true);
    setError(null);
    setDisputeNotice(null);
    setDisputeMemberId("");
    try {
      const [payoutData, disputeList] = await Promise.all([
        apiClient.getOrderPayouts(orderId, { role, locale }),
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

  const handleReadAloud = (memberId: string, memberName: string, text: string) => {
    clearSpeechTimer();
    speechGenRef.current += 1;
    const gen = speechGenRef.current;

    if (speakingId === memberId) {
      stopTtsPlayback();
      setSpeakingId(null);
      setSpeechNote(null);
      return;
    }

    const startVisualReadAlong = (note: string) => {
      setSpeakingId(memberId);
      setSpeechNote(note);
      clearSpeechTimer();
      speechFallbackTimerRef.current = setTimeout(() => {
        if (speechGenRef.current === gen) {
          setSpeakingId(null);
          setSpeechNote(null);
        }
      }, 6000);
    };

    const startedAt = Date.now();
    setSpeakingId(memberId);
    setSpeechNote(copy.speechReadingNow(memberName));

    void playTtsReadback({
      text,
      locale,
      onStart: () => {
        if (speechGenRef.current !== gen) return;
        setSpeakingId(memberId);
        setSpeechNote(copy.speechReadingNow(memberName));
      },
      onEnd: () => {
        if (speechGenRef.current !== gen) return;
        if (Date.now() - startedAt < 350) {
          startVisualReadAlong(copy.speechAudioFallback(memberName));
          return;
        }
        clearSpeechTimer();
        setSpeakingId(null);
        setSpeechNote(null);
      },
      onUnsupported: () => {
        if (speechGenRef.current !== gen) return;
        startVisualReadAlong(copy.speechAudioFallback(memberName));
      },
    });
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
                <div className="rounded-2xl bg-[#F7EAE1]/60 px-5 py-3 text-right">
                  <p className="text-xs text-muted-foreground">{copy.totalNetPayout}</p>
                  <p className="mt-0.5 font-sans text-2xl font-bold text-ink-plum tabular-nums">
                    {formatInrAmount(summary.total_net_payout)}
                  </p>
                </div>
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
                {!summary.quorum_approved && (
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

          {/* Member Earnings Breakdown + "Why you got this amount" + Read Aloud */}
          <div className="space-y-4">
            <h2 className="font-sans text-xl font-bold text-ink-plum sm:text-2xl">
              {copy.breakdownTitle}
            </h2>

            {summary.items.length === 0 ? (
              <Card className="border-border-warm bg-surface-ivory shadow-none">
                <CardContent className="py-8 text-center text-sm text-ink-body">
                  {copy.noVerifiedLogs}
                </CardContent>
              </Card>
            ) : (
              <div className="grid gap-6 md:grid-cols-2">
                {summary.items.map((item) => {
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
                      {summary.items.map((member) => (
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

              {disputes.length === 0 ? (
                <p className="rounded-xl bg-canvas-peach/35 px-4 py-3 text-xs text-ink-body">
                  {copy.disputes.emptyList}
                </p>
              ) : (
                <div className="space-y-2.5" data-testid="disputes-list">
                  {disputes.map((d) => {
                    const matchedMember = summary.items.find(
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

      <ShareSlipModal slip={activeSlip} onClose={() => setActiveSlip(null)} />
    </div>
  );
}
