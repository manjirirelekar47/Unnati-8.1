"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Lock,
  MessageSquare,
  Minus,
  Plus,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Tag,
  Unlock,
  Volume2,
  VolumeX,
  Wrench,
  XCircle,
} from "lucide-react";
import { EditorialCard } from "@/components/design-system/EditorialCard";
import { ProgressMetric } from "@/components/design-system/ProgressMetric";
import { OfflineQueueBanner } from "@/components/offline/OfflineQueueBanner";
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
import { Separator } from "@/components/ui/separator";
import { apiClient, isMockModeEnabled, isOfflineOrTransientError } from "@/lib/api";
import { useTranslatedTextLookup } from "@/lib/dynamic-translate";
import { type Locale, useI18n } from "@/lib/i18n";
import { MOCK_ORDERS, MOCK_READINESS } from "@/lib/mock-data";
import { buildIdempotencyKey, enqueueOfflineItem } from "@/lib/offline-queue";
import {
  buildQualityVerdictReadback,
  DEFECT_CATEGORY_TAGS,
  evaluateQualityGate,
  getOrderDefectNotesPlaceholder,
  QUALITY_COPY,
  type CheckpointStage,
  type DefectSeverity,
} from "@/lib/quality-inspection";
import { useRole } from "@/lib/role-context";
import { SEEDED_SHG_MEMBERS } from "@/lib/engines";
import {
  buildReworkSmsText,
  resolveMemberPhone,
  triggerSmsShare,
} from "@/lib/sms-share";
import {
  localizeOrderTitle,
  localizeUnitLabel,
  SMS_SHARE_COPY,
} from "@/lib/workspace-pages-i18n";
import { playTtsReadback, stopTtsPlayback } from "@/lib/tts";
import type { Order, OrderReadiness, QualityCheck } from "@/types/api";

interface OrderInspectionDraft {
  stage: CheckpointStage;
  checklist: QualityCheck[];
  accepted: number;
  rework: number;
  rejected: number;
  defectTags: string[];
  severity: DefectSeverity;
  notes: string;
}

interface RecordedInspectionEntry {
  id: string;
  orderTitle: string;
  stage: CheckpointStage;
  accepted: number;
  rework: number;
  rejected: number;
  gatePassed: boolean;
  defectTags: string[];
  queuedOffline: boolean;
  timestamp: string;
}

const VOICE_LOCALE_MAP: Record<Locale, string> = {
  mr: "mr-IN",
  hi: "hi-IN",
  en: "en-IN",
};

function getBatchInfo(
  order: Order,
  liveReadiness?: OrderReadiness
): { batchQty: number; unitLabel: string } {
  const readiness = liveReadiness ?? MOCK_READINESS[order.id];
  const itemQty = order.items.reduce((sum, it) => sum + it.quantity, 0);
  const batchQty = readiness?.ordered_quantity ?? (itemQty > 0 ? itemQty : 100);
  const unitLabel = order.items[0]?.unit.label ?? "units";
  return { batchQty, unitLabel };
}

function buildInitialDraft(
  order: Order,
  liveReadiness?: OrderReadiness
): OrderInspectionDraft {
  const readiness = liveReadiness ?? MOCK_READINESS[order.id];
  const checklist = order.items.flatMap((it) => it.qualityChecklist);
  const { batchQty } = getBatchInfo(order, readiness);

  const accepted = readiness
    ? readiness.accepted_quantity
    : order.qualityPassed
    ? batchQty
    : 0;
  const rework = readiness ? readiness.rework_quantity : 0;
  const rejected = readiness ? readiness.rejected_quantity : 0;

  return {
    stage: "before_dispatch",
    checklist: checklist.map((c) => ({ ...c })),
    accepted,
    rework,
    rejected,
    defectTags: rework > 0 ? ["label_missing"] : [],
    severity: rework > 0 ? "minor" : "minor",
    notes:
      rework > 0
        ? "6 jars need fresh batch-date label before dispatch."
        : "",
  };
}

function buildInitialDraftMap(
  orders: Order[],
  readinessMap: Record<string, OrderReadiness> = MOCK_READINESS
): Record<string, OrderInspectionDraft> {
  const map: Record<string, OrderInspectionDraft> = {};
  for (const order of orders) {
    map[order.id] = buildInitialDraft(order, readinessMap[order.id]);
  }
  return map;
}

export default function QualityPage() {
  const { locale } = useI18n();
  const { role } = useRole();
  const copy = QUALITY_COPY[locale];

  const [orders, setOrders] = useState<Order[]>(MOCK_ORDERS);
  const [selectedOrderId, setSelectedOrderId] = useState<string>(MOCK_ORDERS[0].id);
  const dynamicQualityTexts = useMemo(
    () =>
      orders.flatMap((ord) => [
        ord.title,
        ...ord.items.flatMap((it) => it.qualityChecklist.map((c) => c.label)),
      ]),
    [orders]
  );
  const tx = useTranslatedTextLookup(dynamicQualityTexts, locale);
  const [readinessByOrder, setReadinessByOrder] = useState<Record<string, OrderReadiness>>(
    MOCK_READINESS
  );
  const [drafts, setDrafts] = useState<Record<string, OrderInspectionDraft>>(() =>
    buildInitialDraftMap(MOCK_ORDERS, MOCK_READINESS)
  );
  const [history, setHistory] = useState<RecordedInspectionEntry[]>([]);

  const [simulatedOffline, setSimulatedOffline] = useState<boolean>(false);
  const [browserOnline, setBrowserOnline] = useState<boolean>(true);
  const [loading, setLoading] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [speaking, setSpeaking] = useState<boolean>(false);
  const [ttsNotice, setTtsNotice] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    kind: "passed" | "blocked" | "offline" | "error";
    text: string;
  } | null>(null);

  useEffect(() => {
    const syncOnline = () => {
      if (typeof navigator !== "undefined") {
        setBrowserOnline(navigator.onLine);
      }
    };
    syncOnline();
    window.addEventListener("online", syncOnline);
    window.addEventListener("offline", syncOnline);
    return () => {
      window.removeEventListener("online", syncOnline);
      window.removeEventListener("offline", syncOnline);
    };
  }, []);

  useEffect(() => {
    return () => {
      stopTtsPlayback();
    };
  }, []);

  const fetchOrdersAndReadiness = useCallback(async () => {
    const fetched = await apiClient.listOrders({ role, locale });
    if (fetched.length === 0) {
      return { fetched: [] as Order[], nextReadiness: {} as Record<string, OrderReadiness> };
    }

    const settled = await Promise.allSettled(
      fetched.map((ord) => apiClient.getOrderReadiness(ord.id, { role, locale }))
    );
    const nextReadiness: Record<string, OrderReadiness> = {};
    fetched.forEach((ord, idx) => {
      const res = settled[idx];
      if (res.status === "fulfilled" && res.value) {
        nextReadiness[ord.id] = res.value;
      }
    });
    return { fetched, nextReadiness };
  }, [locale, role]);

  useEffect(() => {
    let active = true;
    fetchOrdersAndReadiness()
      .then((result) => {
        if (!active || !result) return;
        setLoadError(null);
        const { fetched, nextReadiness } = result;
        if (fetched.length === 0 && isMockModeEnabled()) return;
        setOrders(fetched);
        setReadinessByOrder(nextReadiness);
        setSelectedOrderId((prev) =>
          fetched.some((o) => o.id === prev) ? prev : fetched[0]?.id ?? ""
        );
        setDrafts(buildInitialDraftMap(fetched, nextReadiness));
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(
          err instanceof Error && err.message
            ? err.message
            : locale === "mr"
            ? "बॅकएंडवरून ऑर्डर्स आणि गुणवत्ता स्थिती लोड करता आली नाही."
            : locale === "hi"
            ? "बैकएंड से ऑर्डर और गुणवत्ता स्थिति लोड नहीं हो सकी।"
            : "Could not load orders and quality status from backend."
        );
      });
    return () => {
      active = false;
    };
  }, [fetchOrdersAndReadiness, locale]);

  const handleRefresh = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const result = await fetchOrdersAndReadiness();
      if (!result) return;
      const { fetched, nextReadiness } = result;
      if (fetched.length === 0 && isMockModeEnabled()) return;
      setOrders(fetched);
      setReadinessByOrder(nextReadiness);
      setSelectedOrderId((prev) =>
        fetched.some((o) => o.id === prev) ? prev : fetched[0]?.id ?? ""
      );
      setDrafts((prev) => {
        const base = buildInitialDraftMap(fetched, nextReadiness);
        const merged: Record<string, OrderInspectionDraft> = {};
        for (const ord of fetched) {
          merged[ord.id] = prev[ord.id]
            ? {
                ...prev[ord.id],
                ...(nextReadiness[ord.id]
                  ? {
                      accepted: nextReadiness[ord.id].accepted_quantity,
                      rework: nextReadiness[ord.id].rework_quantity,
                      rejected: nextReadiness[ord.id].rejected_quantity,
                    }
                  : {}),
              }
            : base[ord.id];
        }
        return merged;
      });
    } catch (err) {
      setLoadError(
        err instanceof Error && err.message
          ? err.message
          : locale === "mr"
          ? "बॅकएंडवरून ऑर्डर्स आणि गुणवत्ता स्थिती लोड करता आली नाही."
          : locale === "hi"
          ? "बैकएंड से ऑर्डर और गुणवत्ता स्थिति लोड नहीं हो सकी।"
          : "Could not load orders and quality status from backend."
      );
    } finally {
      setLoading(false);
    }
  }, [fetchOrdersAndReadiness, locale]);

  const effectiveOffline = simulatedOffline || !browserOnline;
  const [reworkMemberId, setReworkMemberId] = useState<string>(
    SEEDED_SHG_MEMBERS[0]?.memberId ?? "m-01"
  );
  const [reworkSmsNotice, setReworkSmsNotice] = useState<string | null>(null);
  const smsCopy = SMS_SHARE_COPY[locale];

  const selectedOrder = useMemo(
    () => orders.find((o) => o.id === selectedOrderId) ?? orders[0],
    [orders, selectedOrderId]
  );

  const activeDraft: OrderInspectionDraft = useMemo(() => {
    if (!selectedOrder) {
      return {
        stage: "before_dispatch",
        checklist: [],
        accepted: 0,
        rework: 0,
        rejected: 0,
        defectTags: [],
        severity: "minor",
        notes: "",
      };
    }
    return (
      drafts[selectedOrder.id] ??
      buildInitialDraft(selectedOrder, readinessByOrder[selectedOrder.id])
    );
  }, [drafts, readinessByOrder, selectedOrder]);

  const { batchQty, unitLabel } = useMemo(
    () =>
      selectedOrder
        ? getBatchInfo(selectedOrder, readinessByOrder[selectedOrder.id])
        : { batchQty: 100, unitLabel: "units" },
    [readinessByOrder, selectedOrder]
  );

  const evaluation = useMemo(
    () =>
      evaluateQualityGate({
        batchQuantity: batchQty,
        accepted: activeDraft.accepted,
        rework: activeDraft.rework,
        rejected: activeDraft.rejected,
        checklist: activeDraft.checklist,
        locale,
      }),
    [activeDraft, batchQty, locale]
  );

  const verdictSentence = useMemo(
    () =>
      buildQualityVerdictReadback({
        orderTitle: selectedOrder?.title ?? "SHG Order",
        unitLabel,
        evaluation,
        locale,
      }),
    [evaluation, locale, selectedOrder?.title, unitLabel]
  );

  const updateDraft = (patch: Partial<OrderInspectionDraft>) => {
    if (!selectedOrder) return;
    setFeedback(null);
    setDrafts((prev) => ({
      ...prev,
      [selectedOrder.id]: {
        ...(prev[selectedOrder.id] ?? activeDraft),
        ...patch,
      },
    }));
  };

  const adjustCounter = (
    field: "accepted" | "rework" | "rejected",
    delta: number
  ) => {
    const nextVal = Math.max(0, activeDraft[field] + delta);
    updateDraft({ [field]: nextVal });
  };

  const handleToggleChecklistItem = (checkId: string, passed: boolean) => {
    updateDraft({
      checklist: activeDraft.checklist.map((item) =>
        item.id === checkId ? { ...item, passed } : item
      ),
    });
  };

  const handleMarkAllRequiredPassed = () => {
    updateDraft({
      checklist: activeDraft.checklist.map((item) =>
        item.required ? { ...item, passed: true } : item
      ),
    });
  };

  const handleFillRemainingAccepted = () => {
    const usedNonAccepted = activeDraft.rework + activeDraft.rejected;
    const nextAccepted = Math.max(0, batchQty - usedNonAccepted);
    updateDraft({ accepted: nextAccepted });
  };

  const toggleDefectTag = (tagId: string, defaultSeverity: DefectSeverity) => {
    const exists = activeDraft.defectTags.includes(tagId);
    const nextTags = exists
      ? activeDraft.defectTags.filter((id) => id !== tagId)
      : [...activeDraft.defectTags, tagId];
    updateDraft({
      defectTags: nextTags,
      severity: !exists ? defaultSeverity : activeDraft.severity,
    });
  };

  const handleSpeakVerdict = () => {
    setTtsNotice(null);
    if (speaking) {
      stopTtsPlayback();
      setSpeaking(false);
      return;
    }

    void playTtsReadback({
      text: verdictSentence,
      locale,
      offline: effectiveOffline,
      onStart: () => setSpeaking(true),
      onEnd: () => setSpeaking(false),
      onUnsupported: () => {
        setSpeaking(false);
        setTtsNotice(copy.ttsUnavailable);
      },
    });
  };

  const handleSubmitInspection = async () => {
    if (!selectedOrder) return;
    setFeedback(null);

    if (!evaluation.reconciliation.isValid) {
      setFeedback({ kind: "error", text: copy.invalidBatchMsg });
      return;
    }

    const defectLabel =
      activeDraft.defectTags.length > 0
        ? activeDraft.defectTags.join(", ")
        : activeDraft.rework > 0 || activeDraft.rejected > 0
        ? "quality_issue"
        : undefined;

    const payload = {
      checkpointStage: activeDraft.stage,
      checklistItemId: activeDraft.checklist[0]?.id,
      label: `${selectedOrder.title} (${copy.stages[activeDraft.stage]})`,
      acceptedQuantity: activeDraft.accepted,
      reworkQuantity: activeDraft.rework,
      rejectedQuantity: activeDraft.rejected,
      defectType: defectLabel,
      severity: activeDraft.severity,
      notes: activeDraft.notes.trim() || undefined,
    };

    const endpoint = `/api/orders/${selectedOrder.id}/quality-checks`;
    const idempotencyKey = buildIdempotencyKey(
      "work_log",
      selectedOrder.id,
      { ...payload, slot: new Date().toISOString().slice(0, 16) }
    );

    const recordEntry = (queuedOffline: boolean) => {
      setHistory((prev) => [
        {
          id: `${idempotencyKey}-${Date.now()}`,
          orderTitle: selectedOrder.title,
          stage: activeDraft.stage,
          accepted: activeDraft.accepted,
          rework: activeDraft.rework,
          rejected: activeDraft.rejected,
          gatePassed: evaluation.dispatchReady,
          defectTags: activeDraft.defectTags,
          queuedOffline,
          timestamp: new Date().toLocaleTimeString(),
        },
        ...prev,
      ]);
    };

    setSubmitting(true);
    try {
      if (effectiveOffline) {
        await enqueueOfflineItem({
          actionType: "work_log",
          endpoint,
          method: "POST",
          payload,
          idempotencyKey,
        });
        recordEntry(true);
        setFeedback({ kind: "offline", text: copy.savedOfflineMsg });
        return;
      }

      try {
        const response = await apiClient.submitQualityCheck(
          selectedOrder.id,
          {
            ...payload,
            checklist: activeDraft.checklist,
            gatePassed: evaluation.dispatchReady,
            defectTags: activeDraft.defectTags,
          },
          {
            role,
            locale,
            idempotencyKey,
          }
        );
        if (response?.readiness) {
          setReadinessByOrder((prev) => ({
            ...prev,
            [selectedOrder.id]: response.readiness as OrderReadiness,
          }));
        }
        setOrders((prev) =>
          prev.map((o) =>
            o.id === selectedOrder.id
              ? {
                  ...o,
                  qualityPassed: evaluation.dispatchReady,
                  status: evaluation.dispatchReady
                    ? o.buyerPaid && o.quorumApproved
                      ? "ready_for_dispatch"
                      : "quality_review"
                    : o.status,
                }
              : o
          )
        );
        recordEntry(false);
        setFeedback({
          kind: evaluation.dispatchReady ? "passed" : "blocked",
          text: copy.savedOnlineMsg,
        });
        return;
      } catch (err) {
        if (!isOfflineOrTransientError(err)) {
          setFeedback({
            kind: "error",
            text: err instanceof Error ? err.message : copy.overAllocatedError,
          });
          return;
        }
        // Queue offline seamlessly only if live request fails due to network/5xx
        await enqueueOfflineItem({
          actionType: "work_log",
          endpoint,
          method: "POST",
          payload,
          idempotencyKey,
        });
        recordEntry(true);
        setFeedback({ kind: "offline", text: copy.savedOfflineMsg });
        return;
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header + Language Switcher */}
      <section className="flex flex-col gap-4 rounded-2xl border border-border-warm bg-surface-ivory p-5 sm:p-6 lg:flex-row lg:items-center lg:justify-between">
        <div className="space-y-1.5">
          <Badge
            variant="outline"
            className="border-accent-blush bg-accent-blush/20 text-xs font-semibold text-ink-plum"
          >
            <ShieldCheck className="mr-1.5 size-3.5 text-accent-terracotta" />
            {copy.eyebrow}
          </Badge>
          <h1 className="text-2xl font-bold tracking-tight text-ink-plum sm:text-3xl">
            {copy.title}
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-ink-body">
            {copy.subtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => void handleRefresh()}
            disabled={loading}
            className="h-11 rounded-full border-border-warm bg-surface-ivory px-4 text-ink-plum hover:bg-canvas-peach"
          >
            <RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} />
            <span>
              {locale === "mr" ? "ताजे करा" : locale === "hi" ? "रीफ़्रेश" : "Refresh"}
            </span>
          </Button>
        </div>
      </section>

      {/* Dispatch & Payout Gate Status Banner */}
      <div
        role="status"
        data-testid="dispatch-gate-banner"
        className={`flex flex-col gap-3 rounded-2xl border p-4 sm:flex-row sm:items-center sm:justify-between ${
          evaluation.dispatchReady
            ? "border-[#BDD3B9] bg-[#E6EFE4]"
            : evaluation.gateStatus === "blocked"
            ? "border-destructive/35 bg-[#F9EBEC]"
            : "border-[#E2C98A] bg-[#FBF2DB]"
        }`}
      >
        <div className="flex items-start gap-3">
          {evaluation.dispatchReady ? (
            <Unlock className="mt-0.5 size-6 shrink-0 text-[#244D32]" />
          ) : (
            <Lock
              className={`mt-0.5 size-6 shrink-0 ${
                evaluation.gateStatus === "blocked"
                  ? "text-destructive"
                  : "text-[#7D510D]"
              }`}
            />
          )}
          <div className="space-y-1">
            <p
              className={`text-sm font-bold ${
                evaluation.dispatchReady
                  ? "text-[#244D32]"
                  : evaluation.gateStatus === "blocked"
                  ? "text-ink-plum"
                  : "text-[#7D510D]"
              }`}
            >
              {evaluation.dispatchReady
                ? copy.gateBannerPassedTitle
                : copy.gateBannerBlockedTitle}
            </p>
            {evaluation.blockReasons.length > 0 && (
              <ul className="list-disc space-y-0.5 pl-4 text-xs text-ink-body">
                {evaluation.blockReasons.map((reason, idx) => (
                  <li key={idx}>{reason}</li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <Badge
          data-testid="dispatch-gate-badge"
          className={`w-fit shrink-0 rounded-full px-3.5 py-1 text-xs font-semibold ${
            evaluation.dispatchReady
              ? "bg-[#244D32] text-white"
              : evaluation.gateStatus === "blocked"
              ? "bg-destructive text-white"
              : "bg-[#C9861F] text-white"
          }`}
        >
          {evaluation.dispatchReady
            ? copy.gatePassedBadge
            : evaluation.gateStatus === "blocked"
            ? copy.gateBlockedBadge
            : copy.gateIncompleteBadge}
        </Badge>
      </div>

      {/* Editorial Quality Rules (Manjiri's Design System) */}
      <div className="grid gap-4 md:grid-cols-3">
        <EditorialCard
          title={copy.rules[0].title}
          subtitle={copy.rules[0].subtitle}
          icon={<ClipboardCheck className="size-7" />}
          active
        />
        <EditorialCard
          title={copy.rules[1].title}
          subtitle={copy.rules[1].subtitle}
          icon={<Wrench className="size-7" />}
        />
        <EditorialCard
          title={copy.rules[2].title}
          subtitle={copy.rules[2].subtitle}
          icon={<ShieldCheck className="size-7" />}
        />
      </div>

      {/* Offline Queue Banner */}
      <OfflineQueueBanner
        simulatedOffline={simulatedOffline}
        onToggleSimulatedOffline={setSimulatedOffline}
      />

      {loadError && (
        <div
          role="alert"
          data-testid="quality-error-banner"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-destructive/40 bg-surface-ivory p-4 text-sm text-destructive"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="size-4 shrink-0" />
            <span>{loadError}</span>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void handleRefresh()}
            disabled={loading}
            className="rounded-full"
          >
            {locale === "mr"
              ? "पुन्हा प्रयत्न करा"
              : locale === "hi"
              ? "पुनः प्रयास करें"
              : "Retry"}
          </Button>
        </div>
      )}

      {/* Order & Stage Selector */}
      <Card className="rounded-2xl border-border-warm bg-surface-ivory shadow-none">
        <CardContent className="grid gap-4 pt-1 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold tracking-wide text-muted-foreground uppercase">
              {copy.orderPickerLabel}
            </label>
            <Select
              value={selectedOrderId}
              onValueChange={(value) => {
                if (value) {
                  setSelectedOrderId(value);
                  setFeedback(null);
                  setTtsNotice(null);
                }
              }}
            >
              <SelectTrigger
                aria-label={copy.orderPickerLabel}
                className="h-11 w-full rounded-xl border-border-warm bg-canvas-peach/50 px-3.5 text-sm font-semibold text-ink-plum"
              >
                <SelectValue>
                  {selectedOrder?.title
                    ? tx(selectedOrder.title)
                    : locale === "mr"
                    ? "ऑर्डर निवडा"
                    : locale === "hi"
                    ? "ऑर्डर चुनें"
                    : "Select Order"}
                </SelectValue>
              </SelectTrigger>
              <SelectContent className="border-border-warm bg-surface-ivory">
                {orders.map((ord) => (
                  <SelectItem key={ord.id} value={ord.id} className="min-h-10">
                    {ord.code} — {tx(ord.title)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold tracking-wide text-muted-foreground uppercase">
              {copy.stageLabel}
            </label>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {(
                [
                  "before_production",
                  "during_production",
                  "before_dispatch",
                ] as CheckpointStage[]
              ).map((stage) => {
                const active = activeDraft.stage === stage;
                return (
                  <button
                    key={stage}
                    type="button"
                    onClick={() => updateDraft({ stage })}
                    aria-pressed={active}
                    className={`min-h-11 rounded-xl border px-2.5 py-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum ${
                      active
                        ? "border-accent-terracotta bg-accent-terracotta text-white"
                        : "border-border-warm bg-canvas-peach/50 text-ink-plum hover:bg-canvas-peach"
                    }`}
                  >
                    {copy.stages[stage]}
                  </button>
                );
              })}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Main Two-Column Inspection Workspace */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Per-Order Checklist & Unit Counters */}
        <div className="space-y-5 lg:col-span-7">
          {/* Per-Order Checklist */}
          <Card className="rounded-2xl border-border-warm bg-surface-ivory shadow-none">
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="text-lg font-bold text-ink-plum">
                  {copy.checklistTitle}
                </CardTitle>
                <CardDescription className="text-xs text-ink-body">
                  {copy.checklistSubtitle} ({evaluation.requiredPassed}/
                  {evaluation.requiredTotal} {copy.requiredLabel})
                </CardDescription>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleMarkAllRequiredPassed}
                data-testid="mark-all-required-btn"
                className="h-9 rounded-full border-border-warm bg-canvas-peach/60 text-xs font-semibold text-ink-plum hover:bg-canvas-peach"
              >
                <CheckCircle2 className="size-3.5 text-[#244D32]" />
                <span>{copy.markAllRequired}</span>
              </Button>
            </CardHeader>

            <CardContent className="space-y-3">
              {activeDraft.checklist.map((item) => {
                const isPassed = item.passed === true;
                const isFailed = item.passed === false;
                return (
                  <div
                    key={item.id}
                    className="flex flex-col gap-3 rounded-2xl border border-border-warm bg-canvas-peach/45 p-3.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <Badge
                          variant="outline"
                          className="border-border-warm bg-surface-ivory text-[10px] font-semibold text-ink-plum"
                        >
                          {item.required ? copy.requiredLabel : copy.optionalLabel}
                        </Badge>
                      </div>
                      <p className="text-sm font-semibold text-ink-plum">
                        {tx(item.label)}
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant={isPassed ? "default" : "outline"}
                        onClick={() => handleToggleChecklistItem(item.id, true)}
                        data-testid={`check-pass-${item.id}`}
                        className={`h-10 rounded-xl px-3.5 text-xs font-semibold ${
                          isPassed
                            ? "bg-[#244D32] text-white hover:bg-[#1a3824]"
                            : "border-border-warm bg-surface-ivory text-ink-plum hover:bg-canvas-peach"
                        }`}
                      >
                        <CheckCircle2 className="size-3.5" />
                        <span>{copy.passedLabel}</span>
                      </Button>

                      <Button
                        type="button"
                        size="sm"
                        variant={isFailed ? "destructive" : "outline"}
                        onClick={() => handleToggleChecklistItem(item.id, false)}
                        data-testid={`check-fail-${item.id}`}
                        className={`h-10 rounded-xl px-3.5 text-xs font-semibold ${
                          isFailed
                            ? ""
                            : "border-border-warm bg-surface-ivory text-ink-plum hover:bg-canvas-peach"
                        }`}
                      >
                        <XCircle className="size-3.5" />
                        <span>{copy.needsFixLabel}</span>
                      </Button>
                    </div>
                  </div>
                );
              })}
            </CardContent>
          </Card>

          {/* Interactive Unit Counters */}
          <Card className="rounded-2xl border-border-warm bg-surface-ivory shadow-none">
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="text-lg font-bold text-ink-plum">
                  {copy.countersTitle}
                </CardTitle>
                <CardDescription className="text-xs text-ink-body">
                  {copy.countersSubtitle}
                </CardDescription>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleFillRemainingAccepted}
                data-testid="fill-remaining-btn"
                className="h-9 rounded-full border-border-warm bg-canvas-peach/60 text-xs font-semibold text-ink-plum hover:bg-canvas-peach"
              >
                {copy.fillRemainingAccepted}
              </Button>
            </CardHeader>

            <CardContent className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-3">
                {(
                  [
                    {
                      field: "accepted" as const,
                      label: copy.acceptedLabel,
                      value: activeDraft.accepted,
                      boxClass: "border-[#BDD3B9] bg-[#E6EFE4]/65",
                      textClass: "text-[#244D32]",
                    },
                    {
                      field: "rework" as const,
                      label: copy.reworkLabel,
                      value: activeDraft.rework,
                      boxClass: "border-[#E2C98A] bg-[#FBF2DB]/75",
                      textClass: "text-[#7D510D]",
                    },
                    {
                      field: "rejected" as const,
                      label: copy.rejectedLabel,
                      value: activeDraft.rejected,
                      boxClass: "border-destructive/35 bg-destructive/5",
                      textClass: "text-destructive",
                    },
                  ] as const
                ).map((counter) => (
                  <div
                    key={counter.field}
                    className={`space-y-3 rounded-2xl border p-3.5 ${counter.boxClass}`}
                  >
                    <p className={`text-xs font-bold ${counter.textClass}`}>
                      {counter.label}
                    </p>
                    <div className="flex items-center justify-between gap-2">
                      <input
                        type="number"
                        min={0}
                        max={batchQty * 2}
                        aria-label={counter.label}
                        data-testid={`counter-input-${counter.field}`}
                        value={counter.value}
                        onChange={(e) => {
                          const parsed = Number.parseInt(e.target.value, 10);
                          updateDraft({
                            [counter.field]: Number.isFinite(parsed)
                              ? Math.max(0, parsed)
                              : 0,
                          });
                        }}
                        className={`w-20 rounded-xl border border-border-warm bg-surface-ivory px-2.5 py-1.5 text-center font-mono text-xl font-bold tabular-nums ${counter.textClass}`}
                      />
                      <span className="text-xs font-medium text-muted-foreground">
                        {unitLabel}
                      </span>
                    </div>

                    <div className="grid grid-cols-4 gap-1">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => adjustCounter(counter.field, -10)}
                        className="h-9 rounded-lg border-border-warm bg-surface-ivory px-1 text-xs font-semibold text-ink-plum"
                      >
                        -10
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => adjustCounter(counter.field, -1)}
                        aria-label={`Decrease ${counter.field}`}
                        className="h-9 rounded-lg border-border-warm bg-surface-ivory px-1 text-ink-plum"
                      >
                        <Minus className="size-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => adjustCounter(counter.field, 1)}
                        aria-label={`Increase ${counter.field}`}
                        data-testid={`counter-inc-${counter.field}`}
                        className="h-9 rounded-lg border-border-warm bg-surface-ivory px-1 text-ink-plum"
                      >
                        <Plus className="size-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => adjustCounter(counter.field, 10)}
                        className="h-9 rounded-lg border-border-warm bg-surface-ivory px-1 text-xs font-semibold text-ink-plum"
                      >
                        +10
                      </Button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Reconciliation Validation Bar */}
              <div
                data-testid="reconciliation-summary"
                className={`rounded-xl border p-3.5 text-xs ${
                  evaluation.reconciliation.isOverAllocated
                    ? "border-destructive/40 bg-destructive/10 text-destructive"
                    : "border-border-warm bg-canvas-peach/50 text-ink-plum"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 font-semibold">
                  <span>
                    {copy.reconciledLabel}:{" "}
                    <span className="font-mono">
                      {evaluation.reconciliation.inspected} / {batchQty} {unitLabel}
                    </span>
                  </span>
                  <span>
                    {locale === "mr"
                      ? "दुरुस्ती प्रमाण:"
                      : locale === "hi"
                      ? "सुधार दर:"
                      : "Rework Rate:"}{" "}
                    <span className="font-mono">
                      {evaluation.reconciliation.reworkRatePct}%
                    </span>
                  </span>
                </div>
                {evaluation.reconciliation.isOverAllocated && (
                  <p className="mt-1.5 font-semibold">
                    {copy.overAllocatedError}
                  </p>
                )}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <ProgressMetric
                  label={`${
                    locale === "mr"
                      ? "मंजूर"
                      : locale === "hi"
                      ? "स्वीकृत"
                      : "Accepted"
                  } (${evaluation.reconciliation.accepted}/${batchQty})`}
                  percent={evaluation.reconciliation.acceptedPct}
                  tone="plum"
                />
                <ProgressMetric
                  label={`${
                    locale === "mr"
                      ? "तपासलेली बॅच"
                      : locale === "hi"
                      ? "जांचा गया बैच"
                      : "Batch Inspected"
                  } (${evaluation.reconciliation.inspected}/${batchQty})`}
                  percent={evaluation.reconciliation.inspectedPct}
                  tone="terra"
                />
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Right: Defect Category Tags, Plain Notes, TTS & Save */}
        <div className="space-y-5 lg:col-span-5">
          <Card className="rounded-2xl border-border-warm bg-surface-ivory shadow-none">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base font-bold text-ink-plum">
                <Tag className="size-4 text-accent-terracotta" />
                <span>{copy.defectsTitle}</span>
              </CardTitle>
              <CardDescription className="text-xs text-ink-body">
                {copy.defectsSubtitle}
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-4">
              <div className="flex flex-wrap gap-2">
                {DEFECT_CATEGORY_TAGS.map((tag) => {
                  const selected = activeDraft.defectTags.includes(tag.id);
                  return (
                    <button
                      key={tag.id}
                      type="button"
                      onClick={() => toggleDefectTag(tag.id, tag.defaultSeverity)}
                      aria-pressed={selected}
                      data-testid={`defect-tag-${tag.id}`}
                      className={`min-h-10 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum ${
                        selected
                          ? "border-accent-terracotta bg-accent-terracotta text-white"
                          : "border-border-warm bg-canvas-peach/55 text-ink-plum hover:bg-canvas-peach"
                      }`}
                    >
                      {tag.labels[locale]}
                    </button>
                  );
                })}
              </div>

              <div className="space-y-1.5">
                <span className="block text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                  {copy.severityLabel}
                </span>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  {(["minor", "major", "critical"] as DefectSeverity[]).map(
                    (sev) => {
                      const active = activeDraft.severity === sev;
                      return (
                        <button
                          key={sev}
                          type="button"
                          onClick={() => updateDraft({ severity: sev })}
                          aria-pressed={active}
                          className={`min-h-10 rounded-xl border px-3 text-xs font-semibold transition-colors ${
                            active
                              ? "border-ink-plum bg-ink-plum text-white"
                              : "border-border-warm bg-canvas-peach/50 text-ink-plum hover:bg-canvas-peach"
                          }`}
                        >
                          {copy.severities[sev]}
                        </button>
                      );
                    }
                  )}
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="quality-defect-notes"
                  className="block text-xs font-semibold tracking-wide text-muted-foreground uppercase"
                >
                  {copy.notesLabel}
                </label>
                <textarea
                  id="quality-defect-notes"
                  rows={3}
                  value={activeDraft.notes}
                  onChange={(e) => updateDraft({ notes: e.target.value })}
                  placeholder={getOrderDefectNotesPlaceholder(selectedOrder, locale)}
                  className="w-full rounded-xl border border-border-warm bg-canvas-peach/40 px-3.5 py-2.5 text-sm text-ink-plum placeholder:text-muted-foreground focus:border-accent-terracotta focus:outline-none focus:ring-2 focus:ring-ink-plum/20"
                />
              </div>

              {activeDraft.rework > 0 && (
                <div
                  data-testid="quality-rework-sms-panel"
                  className="space-y-2.5 rounded-2xl border border-border-warm bg-[#FBF2DB]/65 p-4"
                >
                  <label
                    htmlFor="rework-member-select"
                    className="block text-xs font-semibold tracking-wide text-ink-plum uppercase"
                  >
                    {smsCopy.reworkMemberLabel}
                  </label>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-[1fr_auto] sm:items-center">
                    <select
                      id="rework-member-select"
                      data-testid="rework-member-select"
                      value={reworkMemberId}
                      onChange={(e) => setReworkMemberId(e.target.value)}
                      className="h-10 w-full rounded-xl border border-border-warm bg-surface-ivory px-3 text-sm text-ink-plum"
                    >
                      {SEEDED_SHG_MEMBERS.map((member) => (
                        <option key={member.memberId} value={member.memberId}>
                          {member.name}
                        </option>
                      ))}
                    </select>
                    <Button
                      type="button"
                      variant="outline"
                      data-testid="send-rework-sms-btn"
                      onClick={async () => {
                        const targetMember =
                          SEEDED_SHG_MEMBERS.find(
                            (m) => m.memberId === reworkMemberId
                          ) ?? SEEDED_SHG_MEMBERS[0];
                        if (!targetMember) return;
                        const tagLabels = activeDraft.defectTags
                          .map(
                            (tagId) =>
                              DEFECT_CATEGORY_TAGS.find((t) => t.id === tagId)
                                ?.labels[locale] ?? tagId
                          )
                          .filter(Boolean);
                        const noteParts = [
                          tagLabels.join(", "),
                          activeDraft.notes.trim(),
                        ].filter(Boolean);
                        const defectNote =
                          noteParts.join(" — ") || activeDraft.severity;
                        const phone = resolveMemberPhone(
                          targetMember.memberId,
                          targetMember.name
                        );
                        const smsBody = buildReworkSmsText(
                          {
                            memberName: targetMember.name,
                            orderTitle: localizeOrderTitle(
                              selectedOrder?.title ?? "SHG Order",
                              locale
                            ),
                            reworkQuantity: activeDraft.rework,
                            unitLabel: localizeUnitLabel(unitLabel, locale),
                            defectNote,
                          },
                          locale
                        );
                        await triggerSmsShare({ body: smsBody, phone });
                        setReworkSmsNotice(
                          smsCopy.smsReadyForRecipientToast(
                            targetMember.name,
                            phone
                          )
                        );
                        setTimeout(() => setReworkSmsNotice(null), 3200);
                      }}
                      className="h-10 w-full shrink-0 rounded-full border-border-warm bg-surface-ivory px-4 text-xs font-semibold text-ink-plum hover:bg-canvas-peach sm:w-auto"
                    >
                      <MessageSquare className="size-4 shrink-0 text-accent-terracotta" />
                      {smsCopy.sendReworkSms}
                    </Button>
                  </div>
                  {reworkSmsNotice && (
                    <p
                      role="status"
                      data-testid="quality-rework-sms-feedback"
                      className="text-xs font-medium text-[#244D32]"
                    >
                      {reworkSmsNotice}
                    </p>
                  )}
                </div>
              )}

              <Separator className="bg-border-warm" />

              {/* Browser TTS Read-Back */}
              <div className="space-y-3 rounded-2xl border border-border-warm bg-canvas-peach/65 p-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold tracking-wide text-ink-plum uppercase">
                    {copy.verdictReadbackTitle}
                  </p>
                  <Badge
                    variant="outline"
                    className="border-border-warm bg-surface-ivory font-mono text-[11px] text-ink-plum"
                  >
                    {VOICE_LOCALE_MAP[locale]}
                  </Badge>
                </div>

                <p
                  data-testid="quality-verdict-sentence"
                  className="text-sm leading-relaxed font-medium text-ink-plum"
                >
                  “{verdictSentence}”
                </p>

                <Button
                  type="button"
                  variant="outline"
                  onClick={handleSpeakVerdict}
                  data-testid="quality-listen-btn"
                  className="h-11 w-full rounded-full border-border-warm bg-surface-ivory font-semibold text-ink-plum hover:bg-canvas-peach"
                >
                  {speaking ? (
                    <>
                      <VolumeX className="size-4 text-accent-terracotta" />
                      <span>{copy.stopListeningButton}</span>
                    </>
                  ) : (
                    <>
                      <Volume2 className="size-4 text-accent-terracotta" />
                      <span>{copy.listenButton}</span>
                    </>
                  )}
                </Button>

                {ttsNotice && (
                  <p className="text-xs text-muted-foreground">{ttsNotice}</p>
                )}
              </div>

              {/* Save / Submit Inspection */}
              <Button
                type="button"
                size="lg"
                disabled={submitting || !evaluation.reconciliation.isValid}
                onClick={() => void handleSubmitInspection()}
                data-testid="submit-quality-btn"
                className="h-12 w-full rounded-full bg-accent-terracotta text-sm font-semibold text-white hover:bg-ink-plum"
              >
                <Send className="size-4" />
                <span>
                  {submitting
                    ? copy.submittingLabel
                    : effectiveOffline
                    ? copy.submitOffline
                    : copy.submitOnline}
                </span>
              </Button>

              {feedback && (
                <div
                  role="status"
                  data-testid="quality-submit-feedback"
                  className={`flex items-start gap-2 rounded-xl border p-3 text-xs font-medium ${
                    feedback.kind === "passed"
                      ? "border-[#BDD3B9] bg-[#E6EFE4] text-[#244D32]"
                      : feedback.kind === "offline" || feedback.kind === "blocked"
                      ? "border-[#E2C98A] bg-[#FBF2DB] text-[#7D510D]"
                      : "border-destructive/40 bg-destructive/10 text-destructive"
                  }`}
                >
                  {feedback.kind === "passed" ? (
                    <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
                  ) : feedback.kind === "error" ? (
                    <ShieldAlert className="mt-0.5 size-4 shrink-0" />
                  ) : (
                    <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                  )}
                  <span>{feedback.text}</span>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Inspection History */}
          <Card className="rounded-2xl border-border-warm bg-surface-ivory shadow-none">
            <CardHeader>
              <CardTitle className="text-base font-bold text-ink-plum">
                {copy.historyTitle}
              </CardTitle>
            </CardHeader>
            <CardContent>
              {history.length === 0 ? (
                <p className="text-sm text-muted-foreground">{copy.emptyHistory}</p>
              ) : (
                <div className="space-y-2">
                  {history.map((entry) => (
                    <div
                      key={entry.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border-warm bg-canvas-peach/45 px-3.5 py-2.5 text-xs"
                    >
                      <div>
                        <p className="font-semibold text-ink-plum">
                          {entry.orderTitle} ({copy.stages[entry.stage]})
                        </p>
                        <p className="text-muted-foreground">
                          {locale === "mr"
                            ? `मंजूर ${entry.accepted} • दुरुस्ती ${entry.rework} • नाकारलेले ${entry.rejected} • ${entry.timestamp}`
                            : locale === "hi"
                            ? `स्वीकृत ${entry.accepted} • सुधार ${entry.rework} • अस्वीकृत ${entry.rejected} • ${entry.timestamp}`
                            : `Accepted ${entry.accepted} • Rework ${entry.rework} • Rejected ${entry.rejected} • ${entry.timestamp}`}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {entry.queuedOffline && (
                          <Badge className="bg-[#C9861F] text-[11px] text-white">
                            {locale === "mr"
                              ? "ऑफलाइन रांगेत"
                              : locale === "hi"
                              ? "ऑफ़लाइन कतार"
                              : "Queued Offline"}
                          </Badge>
                        )}
                        <Badge
                          variant="outline"
                          className={
                            entry.gatePassed
                              ? "border-[#BDD3B9] bg-[#E6EFE4] text-[#244D32]"
                              : "border-[#E2C98A] bg-[#FBF2DB] text-[#7D510D]"
                          }
                        >
                          {entry.gatePassed
                            ? copy.passedLabel.toUpperCase()
                            : locale === "mr"
                            ? "थांबवले"
                            : locale === "hi"
                            ? "रुका हुआ"
                            : "BLOCKED"}
                        </Badge>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
