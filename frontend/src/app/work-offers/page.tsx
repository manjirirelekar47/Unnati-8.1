"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Briefcase,
  Building2,
  CalendarClock,
  CheckCircle2,
  Minus,
  Package,
  Plus,
  RefreshCw,
  ShieldCheck,
  UserCheck,
  Volume2,
  VolumeX,
  XCircle,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { apiClient, isMockModeEnabled } from "@/lib/api";
import { useTranslatedTextLookup } from "@/lib/dynamic-translate";
import { useI18n } from "@/lib/i18n";
import {
  computeMockOrderReadiness,
  getAllMockOrdersHydrated,
} from "@/lib/mock-store";
import { useIsClientHydrated } from "@/lib/persisted-store";
import { useRole } from "@/lib/role-context";
import { playTtsReadback, stopTtsPlayback } from "@/lib/tts";
import {
  buildWorkOfferReadbackSentence,
  clampCommittedUnits,
  filterActiveWorkOfferOrders,
  formatOfferDeadline,
  getQualityParametersForOrder,
  getRemainingOrderUnits,
  getRequiredSkillsForOrder,
  getTotalOrderUnits,
  getWorkOfferMemberKey,
  readWorkOfferResponses,
  WORK_OFFERS_COPY,
  type StoredWorkOfferResponse,
} from "@/lib/work-offers";
import {
  localizeBuyerName,
  localizeOrderTitle,
  localizeUnitLabel,
} from "@/lib/workspace-pages-i18n";
import type { Order, OrderReadiness, WorkOfferRecord } from "@/types/api";

export default function WorkOffersPage() {
  const { locale } = useI18n();
  const { role, demoAccountName } = useRole();
  const copy = WORK_OFFERS_COPY[locale];
  const hydrated = useIsClientHydrated();

  const [orders, setOrders] = useState<Order[]>(() => getAllMockOrdersHydrated());
  const [readinessByOrder, setReadinessByOrder] = useState<
    Record<string, OrderReadiness>
  >({});
  const [leaderName, setLeaderName] = useState<string>("");
  const [loading, setLoading] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState<number>(0);

  // Conditional commitment panel state
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);
  const [draftUnitsByOrder, setDraftUnitsByOrder] = useState<Record<string, number>>(
    {}
  );
  const [serverResponsesByOrder, setServerResponsesByOrder] = useState<
    Record<string, StoredWorkOfferResponse>
  >({});
  const [responseSyncNonce, setResponseSyncNonce] = useState<number>(0);
  const [submittingOrderId, setSubmittingOrderId] = useState<string | null>(null);
  const [feedbackByOrder, setFeedbackByOrder] = useState<Record<string, string>>(
    {}
  );

  // TTS state
  const [speakingOrderId, setSpeakingOrderId] = useState<string | null>(null);
  const [ttsNoticeOrderId, setTtsNoticeOrderId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      apiClient.listOrders({ role, locale }),
      apiClient.getDemoAccounts().catch(() => null),
      apiClient.listMembers({ role, locale }).catch(() => []),
      apiClient.listWorkOffers(undefined, { role, locale, memberName: demoAccountName }).catch(() => [] as WorkOfferRecord[]),
    ])
      .then(async ([fetchedOrders, demoPayload, fetchedMembers, fetchedOffers]) => {
        if (!active) return;
        setLoadError(null);
        const effectiveOrders =
          !isMockModeEnabled() || fetchedOrders.length > 0
            ? fetchedOrders
            : getAllMockOrdersHydrated();
        setOrders(effectiveOrders);

        const liveLeader = fetchedMembers.find((m) => m.role === "leader");
        const leaderAcc = demoPayload?.accounts?.find((a) => a.role === "leader");
        if (liveLeader?.name) {
          setLeaderName(liveLeader.name);
        } else if (leaderAcc?.displayName && !leaderAcc.displayName.includes("(Demo)")) {
          setLeaderName(leaderAcc.displayName);
        }

        if (Array.isArray(fetchedOffers) && fetchedOffers.length > 0) {
          const mapped: Record<string, StoredWorkOfferResponse> = {};
          for (const wo of fetchedOffers) {
            mapped[wo.orderId] = {
              orderId: wo.orderId,
              orderCode: wo.orderCode,
              status: wo.status,
              committedUnits: wo.committedUnits,
              unitLabel: wo.unitLabel,
              memberKey: getWorkOfferMemberKey(wo.memberName || demoAccountName),
              respondedAt: wo.respondedAt,
            };
          }
          setServerResponsesByOrder(mapped);
        } else if (!isMockModeEnabled()) {
          setServerResponsesByOrder({});
        }

        const readinessEntries = await Promise.all(
          effectiveOrders.map(async (ord) => {
            try {
              const r = await apiClient.getOrderReadiness(ord.id, { role, locale });
              return [ord.id, r] as const;
            } catch {
              return [ord.id, computeMockOrderReadiness(ord.id)] as const;
            }
          })
        );
        if (!active) return;
        setReadinessByOrder(Object.fromEntries(readinessEntries));
      })
      .catch((err) => {
        if (!active) return;
        setOrders(getAllMockOrdersHydrated());
        setLoadError(
          err instanceof Error && err.message
            ? err.message
            : copy.emptyOffers
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [copy.emptyOffers, demoAccountName, locale, reloadNonce, role]);

  useEffect(() => {
    return () => {
      stopTtsPlayback();
    };
  }, []);

  const activeOffers = useMemo(
    () => filterActiveWorkOfferOrders(orders, readinessByOrder),
    [orders, readinessByOrder]
  );

  const responsesByOrder = useMemo(() => {
    void responseSyncNonce;
    if (!hydrated) return {};
    const localMap = readWorkOfferResponses(demoAccountName);
    return isMockModeEnabled()
      ? localMap
      : { ...localMap, ...serverResponsesByOrder };
  }, [demoAccountName, hydrated, responseSyncNonce, serverResponsesByOrder]);

  const dynamicStrings = useMemo(() => {
    const strings: string[] = [];
    for (const ord of activeOffers) {
      strings.push(ord.title, ord.buyerName);
      for (const item of ord.items) {
        for (const qc of item.qualityChecklist ?? []) {
          strings.push(qc.label);
        }
      }
    }
    return strings;
  }, [activeOffers]);

  const tx = useTranslatedTextLookup(dynamicStrings, locale);

  const resolvedLeaderName = leaderName || copy.defaultLeaderName;

  const handleRefresh = () => {
    setLoading(true);
    setLoadError(null);
    setReloadNonce((n) => n + 1);
  };

  const handleOpenAcceptPanel = (order: Order, maxUnits: number) => {
    setFeedbackByOrder((prev) => {
      const next = { ...prev };
      delete next[order.id];
      return next;
    });
    const existing = responsesByOrder[order.id];
    const suggested =
      existing?.status === "accepted"
        ? clampCommittedUnits(existing.committedUnits, maxUnits)
        : clampCommittedUnits(Math.min(15, maxUnits), maxUnits);
    setDraftUnitsByOrder((prev) => ({
      ...prev,
      [order.id]: suggested,
    }));
    setExpandedOrderId((current) => (current === order.id ? null : order.id));
  };

  const handleAdjustUnits = (orderId: string, nextValue: number, maxUnits: number) => {
    const clamped = clampCommittedUnits(nextValue, maxUnits);
    setDraftUnitsByOrder((prev) => ({
      ...prev,
      [orderId]: clamped,
    }));
  };

  const handleConfirmCommitment = async (order: Order, maxUnits: number) => {
    if (submittingOrderId) return;
    const rawUnit = order.items[0]?.unit.label ?? "units";
    const unitLabel = localizeUnitLabel(rawUnit, locale);
    const chosenUnits = clampCommittedUnits(
      draftUnitsByOrder[order.id] ?? 1,
      maxUnits
    );
    setSubmittingOrderId(order.id);
    try {
      const saved = await apiClient.respondToWorkOffer(
        order.id,
        {
          status: "accepted",
          committedUnits: chosenUnits,
          unitLabel: rawUnit,
        },
        {
          role,
          locale,
          memberName: demoAccountName,
          orderCode: order.code,
          maxUnits,
        }
      );
      setServerResponsesByOrder((prev) => ({
        ...prev,
        [order.id]: {
          orderId: saved.orderId,
          orderCode: saved.orderCode,
          status: saved.status,
          committedUnits: saved.committedUnits,
          unitLabel,
          memberKey: getWorkOfferMemberKey(saved.memberName || demoAccountName),
          respondedAt: saved.respondedAt,
        },
      }));
      setResponseSyncNonce((n) => n + 1);
      setExpandedOrderId(null);
      setFeedbackByOrder((prev) => ({
        ...prev,
        [order.id]: copy.updateNotice,
      }));
    } catch (err) {
      setLoadError(
        err instanceof Error && err.message ? err.message : copy.emptyOffers
      );
    } finally {
      setSubmittingOrderId(null);
    }
  };

  const handleDeclineOffer = async (order: Order) => {
    if (submittingOrderId) return;
    const rawUnit = order.items[0]?.unit.label ?? "units";
    const unitLabel = localizeUnitLabel(rawUnit, locale);
    setSubmittingOrderId(order.id);
    try {
      const saved = await apiClient.respondToWorkOffer(
        order.id,
        {
          status: "declined",
          committedUnits: 0,
          unitLabel: rawUnit,
        },
        {
          role,
          locale,
          memberName: demoAccountName,
          orderCode: order.code,
        }
      );
      setServerResponsesByOrder((prev) => ({
        ...prev,
        [order.id]: {
          orderId: saved.orderId,
          orderCode: saved.orderCode,
          status: saved.status,
          committedUnits: 0,
          unitLabel,
          memberKey: getWorkOfferMemberKey(saved.memberName || demoAccountName),
          respondedAt: saved.respondedAt,
        },
      }));
      setResponseSyncNonce((n) => n + 1);
      if (expandedOrderId === order.id) {
        setExpandedOrderId(null);
      }
      setFeedbackByOrder((prev) => ({
        ...prev,
        [order.id]: copy.updateNotice,
      }));
    } catch (err) {
      setLoadError(
        err instanceof Error && err.message ? err.message : copy.emptyOffers
      );
    } finally {
      setSubmittingOrderId(null);
    }
  };

  const handleSpeakOffer = (params: {
    order: Order;
    totalUnits: number;
    remainingUnits: number;
    deadlineLabel: string;
    qualityParams: string[];
    skills: string[];
  }) => {
    const { order } = params;
    setTtsNoticeOrderId(null);
    if (speakingOrderId === order.id) {
      stopTtsPlayback();
      setSpeakingOrderId(null);
      return;
    }

    const spokenText = buildWorkOfferReadbackSentence({
      order,
      assignedBy: resolvedLeaderName,
      totalUnits: params.totalUnits,
      remainingUnits: params.remainingUnits,
      deadlineLabel: params.deadlineLabel,
      qualityParams: params.qualityParams,
      skills: params.skills,
      locale,
    });

    void playTtsReadback({
      text: spokenText,
      locale,
      onStart: () => setSpeakingOrderId(order.id),
      onEnd: () =>
        setSpeakingOrderId((current) => (current === order.id ? null : current)),
      onUnsupported: () => {
        setSpeakingOrderId(null);
        setTtsNoticeOrderId(order.id);
      },
    });
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 rounded-2xl bg-[#FDF8F5] px-2.5 py-4 font-sans sm:px-6 sm:py-6">
      {/* Page Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1.5">
          <Badge
            variant="outline"
            className="border-accent-blush bg-accent-blush/20 text-xs font-semibold text-ink-plum"
          >
            <Briefcase className="mr-1.5 size-3.5 text-accent-terracotta" />
            {copy.eyebrow}
          </Badge>
          <h1 className="font-serif text-2xl font-bold tracking-tight text-ink-plum sm:text-3xl">
            {copy.title}
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-ink-body">
            {copy.subtitle}
          </p>
        </div>

        <Button
          type="button"
          variant="outline"
          onClick={handleRefresh}
          disabled={loading}
          className="h-11 w-fit rounded-full border-[#E6D7CF] bg-[#FFFDFB] px-4 text-sm font-medium text-ink-plum hover:bg-canvas-peach"
        >
          <RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} />
          <span>{copy.refreshButton}</span>
        </Button>
      </div>

      {loadError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-destructive/40 bg-[#FFFDFB] p-4 text-sm text-destructive"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="size-4 shrink-0" />
            <span>{loadError}</span>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleRefresh}
            className="min-h-11 rounded-full sm:min-h-8"
          >
            {copy.retryButton}
          </Button>
        </div>
      )}

      {activeOffers.length === 0 ? (
        <Card className="rounded-2xl border-[#E6D7CF] bg-[#FFFDFB] p-5 shadow-none sm:p-6">
          <p className="text-center text-sm text-muted-foreground">
            {copy.emptyOffers}
          </p>
        </Card>
      ) : (
        <div className="space-y-5">
          {activeOffers.map((order) => {
            const totalUnits = getTotalOrderUnits(order);
            const remainingUnits = getRemainingOrderUnits(
              order,
              readinessByOrder[order.id]
            );
            const rawUnit = order.items[0]?.unit.label ?? "units";
            const unitLabel = localizeUnitLabel(rawUnit, locale);
            const orderTitle =
              locale === "en"
                ? order.title
                : localizeOrderTitle(order.title, locale) !== order.title
                ? localizeOrderTitle(order.title, locale)
                : tx(order.title);
            const buyerName =
              locale === "en"
                ? order.buyerName
                : localizeBuyerName(order.buyerName, locale) !== order.buyerName
                ? localizeBuyerName(order.buyerName, locale)
                : tx(order.buyerName);
            const deadlineLabel = formatOfferDeadline(order.dueDate, locale);
            const qualityParams = getQualityParametersForOrder(order, locale);
            const skills = getRequiredSkillsForOrder(order, locale);

            const savedResponse = responsesByOrder[order.id];
            const isExpanded = expandedOrderId === order.id;
            const draftUnits = clampCommittedUnits(
              draftUnitsByOrder[order.id] ?? Math.min(15, remainingUnits),
              remainingUnits
            );
            const isSpeaking = speakingOrderId === order.id;

            return (
              <Card
                key={order.id}
                data-testid={`work-offer-card-${order.id}`}
                className="rounded-2xl border-[#E6D7CF] bg-[#FFFDFB] p-4 shadow-none sm:p-6"
              >
                <CardHeader className="p-0 pb-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge
                          variant="outline"
                          className="h-auto rounded-full border-[#E6D7CF] bg-[#FDF8F5] text-left font-mono text-xs font-semibold whitespace-normal text-ink-plum"
                        >
                          {order.code}
                        </Badge>
                        {savedResponse?.status === "accepted" && (
                          <Badge
                            data-testid={`work-offer-status-badge-${order.id}`}
                            className="h-auto max-w-full gap-1 rounded-full bg-[#244D32] px-3 py-1 text-left text-xs font-semibold whitespace-normal text-white"
                          >
                            <CheckCircle2 className="size-3.5 shrink-0" aria-hidden="true" />
                            <span>
                              {copy.committedBadge(
                                savedResponse.committedUnits,
                                unitLabel
                              )}
                            </span>
                          </Badge>
                        )}
                        {savedResponse?.status === "declined" && (
                          <Badge
                            variant="outline"
                            data-testid={`work-offer-status-badge-${order.id}`}
                            className="h-auto max-w-full gap-1 rounded-full border-[#E6D7CF] bg-canvas-peach px-3 py-1 text-left text-xs font-semibold whitespace-normal text-ink-plum"
                          >
                            <XCircle className="size-3.5 shrink-0" aria-hidden="true" />
                            <span>{copy.declinedBadge}</span>
                          </Badge>
                        )}
                      </div>
                      <CardTitle className="font-serif text-xl font-bold text-ink-plum sm:text-2xl">
                        {order.code} • {totalUnits} {orderTitle}
                      </CardTitle>
                    </div>

                    <Button
                      type="button"
                      variant="outline"
                      onClick={() =>
                        handleSpeakOffer({
                          order,
                          totalUnits,
                          remainingUnits,
                          deadlineLabel,
                          qualityParams,
                          skills,
                        })
                      }
                      data-testid={`work-offer-listen-btn-${order.id}`}
                      className={`min-h-11 w-full shrink-0 rounded-full border-[#E6D7CF] px-4 text-xs font-semibold transition-colors sm:h-10 sm:min-h-0 sm:w-auto ${
                        isSpeaking
                          ? "border-accent-terracotta bg-accent-terracotta text-white hover:bg-ink-plum"
                          : "bg-[#FDF8F5] text-ink-plum hover:bg-canvas-peach"
                      }`}
                    >
                      {isSpeaking ? (
                        <>
                          <VolumeX className="size-4" aria-hidden="true" />
                          <span>{copy.stopListeningButton}</span>
                        </>
                      ) : (
                        <>
                          <Volume2
                            className="size-4 text-accent-terracotta"
                            aria-hidden="true"
                          />
                          <span>{copy.listenButton}</span>
                        </>
                      )}
                    </Button>
                  </div>
                </CardHeader>

                <CardContent className="space-y-5 p-0">
                  {ttsNoticeOrderId === order.id && (
                    <p className="text-xs text-muted-foreground">
                      {copy.ttsUnavailable}
                    </p>
                  )}

                  {/* Core Metadata Grid */}
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <div className="min-w-0 rounded-xl border border-[#E6D7CF] bg-[#FDF8F5] p-3.5">
                      <p className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                        <UserCheck
                          className="size-3.5 shrink-0 text-accent-terracotta"
                          aria-hidden="true"
                        />
                        <span>{copy.assignedByLabel}</span>
                      </p>
                      <p className="mt-1 text-sm font-semibold break-words text-ink-plum">
                        {resolvedLeaderName}
                      </p>
                    </div>

                    <div className="min-w-0 rounded-xl border border-[#E6D7CF] bg-[#FDF8F5] p-3.5">
                      <p className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                        <Building2
                          className="size-3.5 shrink-0 text-accent-terracotta"
                          aria-hidden="true"
                        />
                        <span>{copy.buyerLabel}</span>
                      </p>
                      <p className="mt-1 text-sm font-semibold break-words text-ink-plum">
                        {buyerName}
                      </p>
                    </div>

                    <div className="min-w-0 rounded-xl border border-[#E6D7CF] bg-[#FDF8F5] p-3.5">
                      <p className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                        <Package
                          className="size-3.5 shrink-0 text-accent-terracotta"
                          aria-hidden="true"
                        />
                        <span>{copy.totalUnitsLabel}</span>
                      </p>
                      <p className="mt-1 text-sm font-semibold text-ink-plum">
                        {totalUnits} {unitLabel}{" "}
                        <span className="text-xs font-normal text-muted-foreground">
                          ({remainingUnits} {copy.remainingUnitsLabel.toLowerCase()})
                        </span>
                      </p>
                    </div>

                    <div className="min-w-0 rounded-xl border border-[#E6D7CF] bg-[#FDF8F5] p-3.5">
                      <p className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                        <CalendarClock
                          className="size-3.5 shrink-0 text-accent-terracotta"
                          aria-hidden="true"
                        />
                        <span>{copy.deadlineLabel}</span>
                      </p>
                      <p className="mt-1 text-sm font-semibold text-ink-plum">
                        {deadlineLabel}
                      </p>
                    </div>
                  </div>

                  {/* Quality Parameters & Required Skills */}
                  <div className="grid gap-4 md:grid-cols-2">
                    <div className="min-w-0 space-y-2 rounded-xl border border-[#E6D7CF] bg-[#FDF8F5]/75 p-4">
                      <p className="flex items-center gap-1.5 text-xs font-bold tracking-wide text-ink-plum uppercase">
                        <ShieldCheck
                          className="size-4 shrink-0 text-accent-terracotta"
                          aria-hidden="true"
                        />
                        <span>{copy.qualityParamsLabel}</span>
                      </p>
                      <ul className="space-y-1.5 text-sm text-ink-body">
                        {qualityParams.map((param, idx) => (
                          <li key={idx} className="flex items-start gap-2">
                            <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-accent-terracotta" />
                            <span>{param}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="min-w-0 space-y-2.5 rounded-xl border border-[#E6D7CF] bg-[#FDF8F5]/75 p-4">
                      <p className="text-xs font-bold tracking-wide text-ink-plum uppercase">
                        {copy.skillsLabel}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {skills.map((skill) => (
                          <Badge
                            key={skill}
                            variant="outline"
                            className="h-auto max-w-full rounded-full border-[#E6D7CF] bg-[#FFFDFB] px-3 py-1 text-left text-xs font-semibold whitespace-normal text-ink-plum"
                          >
                            {skill}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Two Large Choice Buttons */}
                  <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2">
                    <Button
                      type="button"
                      onClick={() => handleOpenAcceptPanel(order, remainingUnits)}
                      aria-expanded={isExpanded}
                      data-testid={`work-offer-accept-btn-${order.id}`}
                      className="min-h-12 h-auto rounded-full bg-accent-terracotta px-5 py-2.5 whitespace-normal text-center text-sm font-semibold text-white hover:bg-ink-plum"
                    >
                      <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
                      <span>{copy.acceptButton}</span>
                    </Button>

                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => handleDeclineOffer(order)}
                      data-testid={`work-offer-decline-btn-${order.id}`}
                      className="min-h-12 h-auto rounded-full border-[#E6D7CF] bg-[#FFFDFB] px-5 py-2.5 whitespace-normal text-center text-sm font-semibold text-ink-plum hover:bg-canvas-peach"
                    >
                      <XCircle className="size-4" aria-hidden="true" />
                      <span>{copy.declineButton}</span>
                    </Button>
                  </div>

                  {/* Conditional Unit Commitment Panel */}
                  {isExpanded && (
                    <div
                      data-testid={`commitment-panel-${order.id}`}
                      className="space-y-4 rounded-2xl border border-accent-terracotta/45 bg-[#FDF8F5] p-4 sm:p-5"
                    >
                      <div className="space-y-1">
                        <p className="font-serif text-base font-bold text-ink-plum">
                          {copy.commitmentPrompt(deadlineLabel)}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {copy.commitmentHelper(remainingUnits, unitLabel)}
                        </p>
                      </div>

                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() =>
                              handleAdjustUnits(
                                order.id,
                                draftUnits - 1,
                                remainingUnits
                              )
                            }
                            aria-label="Decrease committed units"
                            data-testid={`commitment-minus-btn-${order.id}`}
                            className="size-11 shrink-0 rounded-full border-[#E6D7CF] bg-[#FFFDFB] p-0 text-ink-plum hover:bg-canvas-peach"
                          >
                            <Minus className="size-4" />
                          </Button>

                          <div className="flex items-center gap-2">
                            <input
                              type="number"
                              min={1}
                              max={remainingUnits}
                              value={draftUnits}
                              onChange={(e) =>
                                handleAdjustUnits(
                                  order.id,
                                  Number(e.target.value),
                                  remainingUnits
                                )
                              }
                              aria-label={copy.commitmentPrompt(deadlineLabel)}
                              data-testid={`commitment-input-${order.id}`}
                              className="h-11 w-[72px] rounded-xl border border-[#E6D7CF] bg-[#FFFDFB] px-2 text-center font-mono text-base font-bold text-ink-plum focus:border-accent-terracotta focus:outline-none focus:ring-2 focus:ring-ink-plum/20 sm:w-24 sm:px-3"
                            />
                            <span className="text-sm font-semibold text-ink-body">
                              {unitLabel}
                            </span>
                          </div>

                          <Button
                            type="button"
                            variant="outline"
                            onClick={() =>
                              handleAdjustUnits(
                                order.id,
                                draftUnits + 1,
                                remainingUnits
                              )
                            }
                            aria-label="Increase committed units"
                            data-testid={`commitment-plus-btn-${order.id}`}
                            className="size-11 shrink-0 rounded-full border-[#E6D7CF] bg-[#FFFDFB] p-0 text-ink-plum hover:bg-canvas-peach"
                          >
                            <Plus className="size-4" />
                          </Button>
                        </div>

                        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => setExpandedOrderId(null)}
                            className="min-h-11 h-auto w-full rounded-full border-[#E6D7CF] bg-[#FFFDFB] px-4 py-2.5 whitespace-normal text-center text-xs font-semibold text-ink-plum hover:bg-canvas-peach sm:w-auto"
                          >
                            {copy.cancelButton}
                          </Button>
                          <Button
                            type="button"
                            onClick={() =>
                              handleConfirmCommitment(order, remainingUnits)
                            }
                            data-testid={`confirm-commitment-btn-${order.id}`}
                            className="min-h-11 h-auto w-full rounded-full bg-accent-terracotta px-5 py-2.5 whitespace-normal text-center text-sm font-semibold text-white hover:bg-ink-plum sm:w-auto"
                          >
                            <CheckCircle2 className="size-4" aria-hidden="true" />
                            <span>{copy.confirmCommitmentButton}</span>
                          </Button>
                        </div>
                      </div>
                    </div>
                  )}

                  {feedbackByOrder[order.id] && (
                    <p
                      role="status"
                      className="text-xs font-medium text-[#244D32]"
                    >
                      {feedbackByOrder[order.id]}
                    </p>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
