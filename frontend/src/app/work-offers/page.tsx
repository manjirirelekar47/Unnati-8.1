"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Briefcase,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  Copy,
  ExternalLink,
  MessageSquare,
  Minus,
  Pencil,
  Plus,
  RefreshCw,
  Share2,
  Volume2,
  VolumeX,
  XCircle,
} from "lucide-react";
import { ShareSlipModal } from "@/components/share/ShareSlipModal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { apiClient, isMockModeEnabled } from "@/lib/api";
import { useTranslatedTextLookup } from "@/lib/dynamic-translate";
import { formatInrAmount } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import {
  computeMockOrderReadiness,
  getAllMockOrdersHydrated,
} from "@/lib/mock-store";
import { useIsClientHydrated } from "@/lib/persisted-store";
import { useRole } from "@/lib/role-context";
import { copyTextToClipboard, type QuoteSlipData } from "@/lib/share-slip";
import { buildBuyerLinkSmsText, triggerSmsShare } from "@/lib/sms-share";
import { playTtsReadback, stopTtsPlayback } from "@/lib/tts";
import {
  buildWorkOfferReadbackSentence,
  clampCommittedUnits,
  declineWorkOffer,
  formatOfferDeadline,
  getCanonicalWorkOfferOrders,
  getQualityParametersForOrder,
  getRemainingOrderUnits,
  getRequiredSkillsForOrder,
  getTotalOrderUnits,
  getWorkOfferStatus,
  readWorkOfferResponses,
  saveWorkOfferCommitment,
  shouldShowWorkOfferActions,
  WORK_OFFERS_COPY,
} from "@/lib/work-offers";
import {
  localizeBuyerName,
  localizeCategoryLabel,
  localizeOrderTitle,
  localizeUnitLabel,
  ORDERS_PAGE_COPY,
} from "@/lib/workspace-pages-i18n";
import type { Order, OrderReadiness } from "@/types/api";

export default function WorkOffersPage() {
  const { locale } = useI18n();
  const { role, demoAccountName, userProfile, groupName } = useRole();
  const copy = WORK_OFFERS_COPY[locale];
  const ordersCopy = ORDERS_PAGE_COPY[locale];
  const hydrated = useIsClientHydrated();

  const [orders, setOrders] = useState<Order[]>(() => getAllMockOrdersHydrated());
  const [readinessByOrder, setReadinessByOrder] = useState<
    Record<string, OrderReadiness>
  >({});
  const [leaderName, setLeaderName] = useState<string>("");
  const [loading, setLoading] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState<number>(0);

  // Commitment & decision state
  const [draftUnitsByOrder, setDraftUnitsByOrder] = useState<Record<string, number>>(
    {}
  );
  const [editingOrderId, setEditingOrderId] = useState<string | null>(null);
  const [responseSyncNonce, setResponseSyncNonce] = useState<number>(0);
  const [feedbackByOrder, setFeedbackByOrder] = useState<Record<string, string>>(
    {}
  );

  // 4-action state (Share Quote modal & Buyer Milestone Link popover)
  const [activeSlip, setActiveSlip] = useState<QuoteSlipData | null>(null);
  const [buyerPortalPaths, setBuyerPortalPaths] = useState<Record<string, string>>(
    {}
  );
  const [openBuyerMenuOrderId, setOpenBuyerMenuOrderId] = useState<string | null>(
    null
  );
  const buyerMenuContainerRef = useRef<HTMLDivElement | null>(null);

  // TTS state
  const [speakingOrderId, setSpeakingOrderId] = useState<string | null>(null);
  const [ttsNoticeOrderId, setTtsNoticeOrderId] = useState<string | null>(null);

  const showOrderFeedback = useCallback((orderId: string, msg: string) => {
    setFeedbackByOrder((prev) => ({ ...prev, [orderId]: msg }));
    setTimeout(() => {
      setFeedbackByOrder((prev) => {
        if (prev[orderId] !== msg) return prev;
        const next = { ...prev };
        delete next[orderId];
        return next;
      });
    }, 3200);
  }, []);

  useEffect(() => {
    if (!openBuyerMenuOrderId) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (
        buyerMenuContainerRef.current &&
        !buyerMenuContainerRef.current.contains(event.target as Node)
      ) {
        setOpenBuyerMenuOrderId(null);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpenBuyerMenuOrderId(null);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [openBuyerMenuOrderId]);

  useEffect(() => {
    let active = true;
    Promise.all([
      apiClient.listOrders({ role, locale }),
      apiClient.getDemoAccounts().catch(() => null),
    ])
      .then(async ([fetchedOrders, demoPayload]) => {
        if (!active) return;
        setLoadError(null);
        const effectiveOrders =
          !isMockModeEnabled() || fetchedOrders.length > 0
            ? fetchedOrders
            : getAllMockOrdersHydrated();
        setOrders(effectiveOrders);

        const leaderAcc = demoPayload?.accounts?.find((a) => a.role === "leader");
        if (leaderAcc?.displayName && !leaderAcc.displayName.includes("(Demo)")) {
          setLeaderName(leaderAcc.displayName);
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
            : "Could not refresh work offers from backend."
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [locale, reloadNonce, role]);

  useEffect(() => {
    if (
      !openBuyerMenuOrderId ||
      isMockModeEnabled() ||
      buyerPortalPaths[openBuyerMenuOrderId]
    ) {
      return;
    }
    let active = true;
    apiClient
      .getBuyerPaymentLink(openBuyerMenuOrderId, { role, locale })
      .then((res) => {
        if (!active || !res?.path) return;
        setBuyerPortalPaths((prev) => ({
          ...prev,
          [openBuyerMenuOrderId]: res.path,
        }));
      })
      .catch(() => {
        // Fallback to /buyer/{id} if token endpoint is unavailable
      });
    return () => {
      active = false;
    };
  }, [buyerPortalPaths, locale, openBuyerMenuOrderId, role]);

  useEffect(() => {
    return () => {
      stopTtsPlayback();
    };
  }, []);

  const canonicalOrders = useMemo(
    () => getCanonicalWorkOfferOrders(orders),
    [orders]
  );

  const responsesByOrder = useMemo(() => {
    void responseSyncNonce;
    if (!hydrated) return {};
    return readWorkOfferResponses(demoAccountName);
  }, [demoAccountName, hydrated, responseSyncNonce]);

  const dynamicStrings = useMemo(() => {
    const strings: string[] = [];
    for (const ord of canonicalOrders) {
      strings.push(ord.title, ord.buyerName);
      for (const item of ord.items) {
        strings.push(item.productName);
        for (const qc of item.qualityChecklist ?? []) {
          strings.push(qc.label);
        }
      }
    }
    return strings;
  }, [canonicalOrders]);

  const tx = useTranslatedTextLookup(dynamicStrings, locale);
  const resolvedLeaderName = leaderName || copy.defaultLeaderName;

  const handleRefresh = () => {
    setLoading(true);
    setLoadError(null);
    setReloadNonce((n) => n + 1);
  };

  const handleAdjustUnits = (orderId: string, nextValue: number, maxUnits: number) => {
    const clamped = clampCommittedUnits(nextValue, maxUnits);
    setDraftUnitsByOrder((prev) => ({
      ...prev,
      [orderId]: clamped,
    }));
  };

  const handleAcceptOffer = (order: Order, maxUnits: number) => {
    const rawUnit = order.items[0]?.unit.label ?? "units";
    const unitLabel = localizeUnitLabel(rawUnit, locale);
    const existing = responsesByOrder[order.id];
    const defaultSuggested =
      existing?.status === "accepted"
        ? existing.committedUnits
        : Math.min(15, maxUnits);
    const chosenUnits = clampCommittedUnits(
      draftUnitsByOrder[order.id] ?? defaultSuggested,
      maxUnits
    );
    saveWorkOfferCommitment({
      orderId: order.id,
      orderCode: order.code,
      units: chosenUnits,
      maxUnits,
      unitLabel,
      memberName: demoAccountName,
    });
    setResponseSyncNonce((n) => n + 1);
    setEditingOrderId(null);
    showOrderFeedback(order.id, copy.updateNotice);
  };

  const handleDeclineOffer = (order: Order) => {
    const rawUnit = order.items[0]?.unit.label ?? "units";
    const unitLabel = localizeUnitLabel(rawUnit, locale);
    declineWorkOffer({
      orderId: order.id,
      orderCode: order.code,
      unitLabel,
      memberName: demoAccountName,
    });
    setResponseSyncNonce((n) => n + 1);
    if (editingOrderId === order.id) {
      setEditingOrderId(null);
    }
    if (openBuyerMenuOrderId === order.id) {
      setOpenBuyerMenuOrderId(null);
    }
    showOrderFeedback(order.id, copy.updateNotice);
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
    <div className="mx-auto max-w-5xl space-y-6 rounded-2xl bg-[#FDF8F5] px-4 py-5 font-sans sm:px-6 sm:py-6">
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
            className="rounded-full"
          >
            Retry
          </Button>
        </div>
      )}

      {canonicalOrders.length === 0 ? (
        <Card className="rounded-2xl border-[#E6D7CF] bg-[#FFFDFB] p-5 shadow-none sm:p-6">
          <p className="text-center text-sm text-muted-foreground">
            {copy.emptyOffers}
          </p>
        </Card>
      ) : (
        <div className="space-y-4">
          {canonicalOrders.map((order) => {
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
            const status = getWorkOfferStatus(savedResponse);
            const showActions = shouldShowWorkOfferActions(savedResponse);
            const isEditingAccepted =
              status === "accepted" && editingOrderId === order.id;

            const draftUnits = clampCommittedUnits(
              draftUnitsByOrder[order.id] ??
                (savedResponse?.status === "accepted"
                  ? savedResponse.committedUnits
                  : Math.min(15, remainingUnits)),
              remainingUnits
            );
            const isSpeaking = speakingOrderId === order.id;
            const orderBuyerPath =
              buyerPortalPaths[order.id] ?? `/buyer/${order.id}`;
            const isBuyerMenuOpen = openBuyerMenuOrderId === order.id;

            return (
              <Card
                key={order.id}
                data-testid={`work-offer-card-${order.id}`}
                className="rounded-2xl border-[#E6D7CF] bg-[#FFFDFB] p-5 shadow-none sm:p-6"
              >
                <CardContent className="space-y-4 p-0">
                  {/* ROW 1: Title, Total Quantity Badge, Status Pill & Order Value */}
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-muted-foreground">
                          {order.code}
                        </span>
                        <Badge
                          variant="outline"
                          data-testid={`work-offer-qty-badge-${order.id}`}
                          className="rounded-full border-[#E6D7CF] bg-[#FDF8F5] px-2.5 py-0.5 text-xs font-semibold text-ink-plum tabular-nums"
                        >
                          {totalUnits} {unitLabel}
                        </Badge>
                        {status === "pending" && (
                          <Badge
                            variant="outline"
                            data-testid={`work-offer-status-badge-${order.id}`}
                            className="rounded-full border-[#E2C98A] bg-[#FBF2DB] px-2.5 py-0.5 text-xs font-semibold text-[#7D510D]"
                          >
                            {copy.pendingBadge}
                          </Badge>
                        )}
                        {status === "accepted" && (
                          <Badge
                            data-testid={`work-offer-status-badge-${order.id}`}
                            className="gap-1 rounded-full bg-[#244D32] px-2.5 py-0.5 text-xs font-semibold text-white"
                          >
                            <CheckCircle2 className="size-3.5" aria-hidden="true" />
                            <span>{copy.acceptedBadge}</span>
                          </Badge>
                        )}
                        {status === "declined" && (
                          <Badge
                            variant="outline"
                            data-testid={`work-offer-status-badge-${order.id}`}
                            className="gap-1 rounded-full border-[#E6D7CF] bg-canvas-peach px-2.5 py-0.5 text-xs font-semibold text-ink-plum"
                          >
                            <XCircle className="size-3.5" aria-hidden="true" />
                            <span>{copy.declinedBadge}</span>
                          </Badge>
                        )}
                      </div>

                      <h2 className="font-serif text-xl font-bold text-ink-plum">
                        {orderTitle}
                      </h2>
                    </div>

                    <div className="flex shrink-0 items-center justify-between gap-3 sm:justify-end">
                      <div className="text-left sm:text-right">
                        <p className="text-[11px] font-medium text-muted-foreground">
                          {copy.orderValueLabel}
                        </p>
                        <p
                          data-testid={`work-offer-value-${order.id}`}
                          className="text-lg font-bold text-ink-plum tabular-nums"
                        >
                          {formatInrAmount(order.totalAmount)}
                        </p>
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
                        className={`h-10 shrink-0 rounded-full border-[#E6D7CF] px-3.5 text-xs font-semibold transition-colors ${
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
                  </div>

                  {ttsNoticeOrderId === order.id && (
                    <p className="text-xs text-muted-foreground">
                      {copy.ttsUnavailable}
                    </p>
                  )}

                  {/* ROW 2: Compact Inline Metadata + Quality Check Parameters */}
                  <div className="space-y-2.5 border-t border-[#E6D7CF]/70 pt-3">
                    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-body">
                      <span>
                        <strong className="font-semibold text-ink-plum">
                          {copy.buyerLabel}:
                        </strong>{" "}
                        {buyerName}
                      </span>
                      <span aria-hidden="true" className="text-muted-foreground">
                        ·
                      </span>
                      <span>
                        <strong className="font-semibold text-ink-plum">
                          {copy.duePrefix}:
                        </strong>{" "}
                        {deadlineLabel}
                      </span>
                      <span aria-hidden="true" className="text-muted-foreground">
                        ·
                      </span>
                      <span>
                        <strong className="font-semibold text-ink-plum">
                          {copy.assignedByLabel}:
                        </strong>{" "}
                        {resolvedLeaderName}
                      </span>
                    </p>

                    <div className="space-y-1">
                      <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                        {copy.qualityParamsLabel}
                      </p>
                      <ul className="space-y-1 text-sm text-ink-body">
                        {qualityParams.map((param, idx) => (
                          <li key={idx} className="flex items-start gap-2">
                            <CheckSquare
                              className="mt-0.5 size-4 shrink-0 text-accent-terracotta"
                              aria-hidden="true"
                            />
                            <span>{param}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                      <span className="text-xs font-semibold text-muted-foreground">
                        {copy.skillsLabel}:
                      </span>
                      {skills.map((skill) => (
                        <Badge
                          key={skill}
                          variant="outline"
                          className="rounded-full border-[#E6D7CF] bg-[#FDF8F5] px-2.5 py-0.5 text-xs font-medium text-ink-plum"
                        >
                          {skill}
                        </Badge>
                      ))}
                    </div>
                  </div>

                  {/* ROW 3: Commitment / Decision & Conditional 4 Action Buttons */}
                  <div className="space-y-3 border-t border-[#E6D7CF]/70 pt-3.5">
                    {(status === "pending" || isEditingAccepted) && (
                      <div
                        data-testid={`work-offer-decision-row-${order.id}`}
                        className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="flex flex-wrap items-center gap-2.5">
                          <label
                            htmlFor={`commit-units-${order.id}`}
                            className="text-sm font-semibold text-ink-plum"
                          >
                            {copy.unitsToCommitLabel}:
                          </label>
                          <div className="flex items-center gap-1.5">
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
                              aria-label={
                                locale === "mr"
                                  ? "नग कमी करा"
                                  : locale === "hi"
                                  ? "इकाइयाँ कम करें"
                                  : locale === "kn"
                                  ? "ಒಪ್ಪಿಕೊಂಡ ಘಟಕಗಳನ್ನು ಕಡಿಮೆ ಮಾಡಿ"
                                  : "Decrease committed units"
                              }
                              data-testid={`commitment-minus-btn-${order.id}`}
                              className="size-10 rounded-full border-[#E6D7CF] bg-[#FDF8F5] p-0 text-ink-plum hover:bg-canvas-peach"
                            >
                              <Minus className="size-4" />
                            </Button>
                            <input
                              id={`commit-units-${order.id}`}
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
                              data-testid={`commitment-input-${order.id}`}
                              className="h-10 w-20 rounded-xl border border-[#E6D7CF] bg-[#FDF8F5] px-2 text-center font-mono text-sm font-bold text-ink-plum focus:border-accent-terracotta focus:outline-none focus:ring-2 focus:ring-ink-plum/20"
                            />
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
                              aria-label={
                                locale === "mr"
                                  ? "नग वाढवा"
                                  : locale === "hi"
                                  ? "इकाइयाँ बढ़ाएँ"
                                  : locale === "kn"
                                  ? "ಒಪ್ಪಿಕೊಂಡ ಘಟಕಗಳನ್ನು ಹೆಚ್ಚಿಸಿ"
                                  : "Increase committed units"
                              }
                              data-testid={`commitment-plus-btn-${order.id}`}
                              className="size-10 rounded-full border-[#E6D7CF] bg-[#FDF8F5] p-0 text-ink-plum hover:bg-canvas-peach"
                            >
                              <Plus className="size-4" />
                            </Button>
                            <span className="text-xs font-medium text-muted-foreground">
                              / {remainingUnits} {unitLabel}
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            type="button"
                            onClick={() => handleAcceptOffer(order, remainingUnits)}
                            data-testid={`work-offer-accept-btn-${order.id}`}
                            className="h-11 rounded-full bg-accent-terracotta px-5 text-sm font-semibold text-white hover:bg-ink-plum"
                          >
                            <CheckCircle2 className="size-4" aria-hidden="true" />
                            <span>
                              {isEditingAccepted
                                ? copy.saveUpdatedUnitsButton
                                : copy.acceptButton}
                            </span>
                          </Button>
                          {isEditingAccepted ? (
                            <Button
                              type="button"
                              variant="outline"
                              onClick={() => setEditingOrderId(null)}
                              className="h-11 rounded-full border-[#E6D7CF] bg-[#FFFDFB] px-5 text-sm font-semibold text-ink-plum hover:bg-canvas-peach"
                            >
                              {copy.cancelButton}
                            </Button>
                          ) : (
                            <Button
                              type="button"
                              variant="outline"
                              onClick={() => handleDeclineOffer(order)}
                              data-testid={`work-offer-decline-btn-${order.id}`}
                              className="h-11 rounded-full border-[#E6D7CF] bg-[#FFFDFB] px-5 text-sm font-semibold text-ink-plum hover:bg-canvas-peach"
                            >
                              <XCircle className="size-4" aria-hidden="true" />
                              <span>{copy.declineButton}</span>
                            </Button>
                          )}
                        </div>
                      </div>
                    )}

                    {showActions && savedResponse && (
                      <div className="space-y-3">
                        {!isEditingAccepted && (
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span
                              data-testid={`work-offer-committed-count-${order.id}`}
                              className="inline-flex items-center gap-1.5 rounded-full border border-[#BDD3B9] bg-[#E6EFE4] px-3 py-1 text-xs font-semibold text-[#244D32]"
                            >
                              <CheckCircle2 className="size-3.5" aria-hidden="true" />
                              {copy.committedSummary(
                                savedResponse.committedUnits,
                                unitLabel
                              )}
                            </span>

                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setDraftUnitsByOrder((prev) => ({
                                  ...prev,
                                  [order.id]: savedResponse.committedUnits,
                                }));
                                setEditingOrderId(order.id);
                              }}
                              data-testid={`work-offer-adjust-btn-${order.id}`}
                              className="h-8 rounded-full px-3 text-xs font-semibold text-ink-plum hover:bg-canvas-peach"
                            >
                              <Pencil className="size-3.5" aria-hidden="true" />
                              <span>{copy.adjustUnitsButton}</span>
                            </Button>
                          </div>
                        )}

                        {/* 4 Action Buttons ported from /orders */}
                        <div
                          data-testid={`work-offer-actions-${order.id}`}
                          className="grid grid-cols-1 gap-2.5 sm:grid-cols-2"
                        >
                          <Button
                            variant="outline"
                            data-testid={`work-offer-log-work-btn-${order.id}`}
                            className="min-h-11 h-auto w-full rounded-full border-border-warm px-5 py-2 whitespace-normal text-center text-ink-plum hover:bg-canvas-peach"
                            nativeButton={false}
                            render={<Link href="/work-log" />}
                          >
                            {copy.logCompletedWorkButton}
                          </Button>

                          <Button
                            data-testid={`work-offer-payout-btn-${order.id}`}
                            className="min-h-11 h-auto w-full rounded-full bg-accent-terracotta px-5 py-2 whitespace-normal text-center text-white hover:opacity-95"
                            nativeButton={false}
                            render={<Link href="/payouts" />}
                          >
                            {copy.viewPayoutStatusButton}
                          </Button>

                          <Button
                            type="button"
                            variant="outline"
                            data-testid={`work-offer-share-quote-btn-${order.id}`}
                            onClick={() =>
                              setActiveSlip({
                                kind: "quote",
                                orderCode: order.code,
                                title: orderTitle,
                                buyerName,
                                shgName:
                                  userProfile?.shg_name || groupName || undefined,
                                defaultUpiId:
                                  userProfile?.group_upi_id || undefined,
                                categoryLabel: localizeCategoryLabel(
                                  order.categoryLabel,
                                  locale
                                ),
                                dueDate: deadlineLabel,
                                quantitySummary: order.items
                                  .map(
                                    (it) =>
                                      `${it.quantity} ${localizeUnitLabel(
                                        it.unit.label,
                                        locale
                                      )}`
                                  )
                                  .join(" + "),
                                totalAmountInr: formatInrAmount(order.totalAmount),
                                lines: order.items.map((it) => ({
                                  label: tx(it.productName),
                                  value: `${it.quantity} ${localizeUnitLabel(
                                    it.unit.label,
                                    locale
                                  )}`,
                                })),
                                footerNote: `${ordersCopy.details.statusPrefix}: ${
                                  ordersCopy.statusLabels[order.status]
                                }.`,
                              })
                            }
                            className="min-h-11 h-auto w-full rounded-full border-border-warm px-5 py-2 whitespace-normal text-center text-ink-plum hover:bg-canvas-peach"
                          >
                            <Share2 className="size-4 shrink-0" />
                            <span>{copy.shareQuoteButton}</span>
                          </Button>

                          <div
                            ref={isBuyerMenuOpen ? buyerMenuContainerRef : null}
                            className="relative"
                          >
                            <Button
                              type="button"
                              variant="outline"
                              data-testid={`work-offer-buyer-link-btn-${order.id}`}
                              aria-expanded={isBuyerMenuOpen}
                              aria-haspopup="menu"
                              onClick={() =>
                                setOpenBuyerMenuOrderId((prev) =>
                                  prev === order.id ? null : order.id
                                )
                              }
                              className="h-11 w-full justify-between rounded-full border-border-warm px-5 text-ink-plum hover:bg-canvas-peach"
                            >
                              <span className="inline-flex items-center gap-2 truncate">
                                <ExternalLink className="size-4 shrink-0" />
                                <span className="truncate">
                                  {copy.buyerMilestoneLinkButton}
                                </span>
                              </span>
                              <ChevronDown
                                className={`size-4 shrink-0 transition-transform ${
                                  isBuyerMenuOpen ? "rotate-180" : ""
                                }`}
                              />
                            </Button>

                            {isBuyerMenuOpen && (
                              <div
                                role="menu"
                                data-testid={`buyer-milestone-popover-${order.id}`}
                                className="absolute right-0 bottom-full z-20 mb-2 w-full min-w-0 max-w-[calc(100vw-2rem)] space-y-1 rounded-2xl border border-border-warm bg-surface-ivory p-1.5 shadow-lg sm:w-auto sm:min-w-[230px]"
                              >
                                <Link
                                  href={orderBuyerPath}
                                  role="menuitem"
                                  data-testid={`buyer-menu-open-portal-${order.id}`}
                                  onClick={() => setOpenBuyerMenuOrderId(null)}
                                  className="flex min-h-11 w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-ink-plum transition-colors hover:bg-canvas-peach"
                                >
                                  <ExternalLink className="size-4 shrink-0 text-accent-terracotta" />
                                  <span>{copy.openBuyerPortal}</span>
                                </Link>
                                <button
                                  type="button"
                                  role="menuitem"
                                  data-testid={`share-buyer-link-sms-btn-${order.id}`}
                                  onClick={async () => {
                                    const fullUrl =
                                      typeof window !== "undefined"
                                        ? `${window.location.origin}${orderBuyerPath}`
                                        : orderBuyerPath;
                                    const smsBody = buildBuyerLinkSmsText(
                                      {
                                        orderCode: order.code,
                                        title: orderTitle,
                                        buyerName,
                                        url: fullUrl,
                                      },
                                      locale
                                    );
                                    setOpenBuyerMenuOrderId(null);
                                    await triggerSmsShare({ body: smsBody });
                                    showOrderFeedback(order.id, copy.smsReadyToast);
                                  }}
                                  className="flex min-h-11 w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-ink-plum transition-colors hover:bg-[#FBF2DB]"
                                >
                                  <MessageSquare className="size-4 shrink-0 text-accent-terracotta" />
                                  <span>{copy.sendLinkViaSms}</span>
                                </button>
                                <button
                                  type="button"
                                  role="menuitem"
                                  data-testid={`buyer-menu-copy-link-${order.id}`}
                                  onClick={async () => {
                                    const fullUrl =
                                      typeof window !== "undefined"
                                        ? `${window.location.origin}${orderBuyerPath}`
                                        : orderBuyerPath;
                                    setOpenBuyerMenuOrderId(null);
                                    await copyTextToClipboard(fullUrl);
                                    showOrderFeedback(order.id, copy.linkCopiedToast);
                                  }}
                                  className="flex min-h-11 w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-ink-plum transition-colors hover:bg-canvas-peach"
                                >
                                  <Copy className="size-4 shrink-0 text-muted-foreground" />
                                  <span>{copy.copyBuyerLink}</span>
                                </button>
                              </div>
                            )}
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
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <ShareSlipModal slip={activeSlip} onClose={() => setActiveSlip(null)} />
    </div>
  );
}
