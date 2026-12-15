"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  ChevronRight,
  ClipboardCheck,
  Lock,
  PackageCheck,
  RefreshCw,
  ShieldCheck,
  Unlock,
  Users,
  Volume2,
  VolumeX,
  Wrench,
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
import { apiClient, isMockModeEnabled, isOfflineOrTransientError } from "@/lib/api";
import { useTranslatedTextLookup } from "@/lib/dynamic-translate";
import { type Locale, useI18n } from "@/lib/i18n";
import { MOCK_ORDERS, MOCK_READINESS } from "@/lib/mock-data";
import {
  computeMockOrderReadiness,
  getAllMockOrdersHydrated,
  getMockOrderMemberQuality,
  stripFinancialsForQualityRole,
} from "@/lib/mock-store";
import {
  buildQualityOverallReadAloud,
  evaluateQualityGate,
  pilotVerdictFromMemberItem,
  QUALITY_COPY,
  QUALITY_MEMBER_UI_COPY,
  readPilotCheckStore,
  resolveMemberTwoStepStatus,
  type MemberTwoStepStatus,
  type PilotVerdict,
  type StoredPilotCheckRecord,
} from "@/lib/quality-inspection";
import {
  doesOrderMatchQcSpecialties,
  formatSkillOrSpecialtyDisplay,
  getProfilePageCopy,
  type QcSpecialtyId,
} from "@/lib/profile-i18n";
import { usePageReadAloud, useReadAloud } from "@/lib/read-aloud-context";
import { useRole } from "@/lib/role-context";
import { localizeUnitLabel } from "@/lib/workspace-pages-i18n";
import type {
  Order,
  OrderMemberQualityResponse,
  OrderReadiness,
  ReworkRecord,
} from "@/types/api";

function formatDispatchDate(isoDate: string, locale: Locale): string {
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return isoDate.slice(0, 10);
  try {
    const loc =
      locale === "mr"
        ? "mr-IN"
        : locale === "hi"
        ? "hi-IN"
        : locale === "kn"
        ? "kn-IN"
        : "en-IN";
    return parsed.toLocaleDateString(loc, {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  } catch {
    return isoDate.slice(0, 10);
  }
}

function statusBadgeStyle(status: MemberTwoStepStatus): string {
  switch (status) {
    case "inspection_complete":
      return "border-[#BDD3B9] bg-[#E6EFE4] text-[#244D32]";
    case "pilot_approved_pending_final":
      return "border-[#E2C98A] bg-[#FBF2DB] text-[#7D510D]";
    case "rework_needed":
      return "border-destructive/35 bg-[#F9EBEC] text-[#8E1E1B]";
    case "pending_pilot":
    default:
      return "border-border-warm bg-canvas-peach/65 text-ink-plum";
  }
}

function QualityLandingContent() {
  const searchParams = useSearchParams();
  const requestedOrderId = searchParams.get("orderId");

  const { locale, t } = useI18n();
  const { role, userProfile, demoAccountName } = useRole();
  const copy = QUALITY_COPY[locale];
  const mCopy = QUALITY_MEMBER_UI_COPY[locale];
  const wf = t.qualityWorkflow;
  const profileCopy = getProfilePageCopy(locale);

  const inspectorDisplayName =
    userProfile?.display_name || demoAccountName || profileCopy.checker.title;
  const qcSpecialties = useMemo(
    () => userProfile?.inspection_specialties ?? [],
    [userProfile?.inspection_specialties]
  );

  const [orders, setOrders] = useState<Order[]>(() => getAllMockOrdersHydrated());
  const [pickedOrderId, setPickedOrderId] = useState<string | null>(null);
  const selectedOrderId = useMemo(() => {
    if (pickedOrderId && orders.some((o) => o.id === pickedOrderId)) {
      return pickedOrderId;
    }
    if (requestedOrderId && orders.some((o) => o.id === requestedOrderId)) {
      return requestedOrderId;
    }
    return orders[0]?.id ?? MOCK_ORDERS[0].id;
  }, [orders, pickedOrderId, requestedOrderId]);

  const [readinessByOrder, setReadinessByOrder] = useState<Record<string, OrderReadiness>>(
    MOCK_READINESS
  );
  const [memberQuality, setMemberQuality] = useState<OrderMemberQualityResponse | null>(() => {
    const initialOrderId =
      requestedOrderId && MOCK_ORDERS.some((o) => o.id === requestedOrderId)
        ? requestedOrderId
        : MOCK_ORDERS[0].id;
    return stripFinancialsForQualityRole(
      getMockOrderMemberQuality(initialOrderId, "before_dispatch"),
      role
    );
  });
  const [pilotRecords, setPilotRecords] = useState<Record<string, StoredPilotCheckRecord>>(
    () => readPilotCheckStore()
  );
  const [backendPilotMap, setBackendPilotMap] = useState<Record<string, PilotVerdict | null>>({});
  const [reworkRecords, setReworkRecords] = useState<ReworkRecord[]>([]);
  const [resolvingReworkId, setResolvingReworkId] = useState<string | null>(null);
  const [reworkFeedback, setReworkFeedback] = useState<{
    kind: "passed" | "blocked" | "error";
    text: string;
  } | null>(null);

  const [simulatedOffline, setSimulatedOffline] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const {
    speak,
    stop,
    isSpeaking: globalIsSpeaking,
    isLoading: globalIsLoading,
    activeId: globalActiveId,
  } = useReadAloud();
  const speaking =
    (globalIsSpeaking || globalIsLoading) && globalActiveId === "quality-summary-card";

  const dynamicQualityTexts = useMemo(
    () => [
      ...orders.flatMap((ord) => [
        ord.title,
        ...ord.items.flatMap((it) => it.qualityChecklist.map((c) => c.label)),
      ]),
      ...(memberQuality
        ? [
            memberQuality.order_title,
            ...(memberQuality.overall_summary?.member_rows.map((r) => r.task_name) ?? []),
            ...memberQuality.member_inspections.flatMap((m) => [
              m.task_name,
              m.notes ?? "",
              ...(m.checklist_results?.map((c) => c.label) ?? []),
            ]),
          ]
        : []),
      ...reworkRecords.map((rw) => rw.followUpNotes || "Waiting for fix & re-check"),
    ],
    [memberQuality, orders, reworkRecords]
  );
  const tx = useTranslatedTextLookup(dynamicQualityTexts, locale);

  const fetchOrderBundle = useCallback(
    async (orderId: string) => {
      const [readinessRes, mqFinalRes, mqPilotRes, qcRes] = await Promise.all([
        apiClient.getOrderReadiness(orderId, { role, locale }),
        apiClient.getOrderMemberQuality(orderId, "before_dispatch", { role, locale }),
        apiClient
          .getOrderMemberQuality(orderId, "before_production", { role, locale })
          .catch(() => null),
        apiClient.listQualityChecks(orderId, { role, locale }).catch(() => null),
      ]);
      return { readinessRes, mqFinalRes, mqPilotRes, qcRes };
    },
    [locale, role]
  );

  const buildOfflineFallback = useCallback(
    (targetOrderId?: string) => {
      const hydrated = getAllMockOrdersHydrated();
      const preferred =
        targetOrderId && hydrated.some((o) => o.id === targetOrderId)
          ? targetOrderId
          : requestedOrderId && hydrated.some((o) => o.id === requestedOrderId)
          ? requestedOrderId
          : hydrated[0]?.id ?? MOCK_ORDERS[0].id;
      const readinessRes = computeMockOrderReadiness(preferred);
      const mqFinalRes = stripFinancialsForQualityRole(
        getMockOrderMemberQuality(preferred, "before_dispatch"),
        role
      );
      const mqPilotRes = stripFinancialsForQualityRole(
        getMockOrderMemberQuality(preferred, "before_production"),
        role
      );
      return {
        fetched: hydrated,
        nextSelectedId: preferred,
        bundle: {
          readinessRes,
          mqFinalRes,
          mqPilotRes,
          qcRes: null,
        },
        usedFallback: true,
      };
    },
    [requestedOrderId, role]
  );

  const loadAll = useCallback(
    async (targetOrderId?: string) => {
      try {
        const fetched = await apiClient.listOrders({ role, locale });
        if (fetched.length === 0) {
          if (isMockModeEnabled()) {
            return buildOfflineFallback(targetOrderId);
          }
          return {
            fetched: [] as Order[],
            nextSelectedId: "",
            bundle: null,
            usedFallback: false,
          };
        }
        const preferred =
          targetOrderId && fetched.some((o) => o.id === targetOrderId)
            ? targetOrderId
            : requestedOrderId && fetched.some((o) => o.id === requestedOrderId)
            ? requestedOrderId
            : fetched[0].id;
        const bundle = await fetchOrderBundle(preferred);
        return { fetched, nextSelectedId: preferred, bundle, usedFallback: false };
      } catch (err) {
        if (isOfflineOrTransientError(err) || isMockModeEnabled()) {
          return buildOfflineFallback(targetOrderId);
        }
        throw err;
      }
    },
    [buildOfflineFallback, fetchOrderBundle, locale, requestedOrderId, role]
  );

  useEffect(() => {
    let active = true;
    loadAll(selectedOrderId)
      .then((res) => {
        if (!active || !res) return;
        setLoadError(null);
        setPilotRecords(readPilotCheckStore());
        if (res.fetched.length === 0 && isMockModeEnabled()) return;
        setOrders(res.fetched);
        if (res.bundle) {
          if (res.bundle.readinessRes && res.nextSelectedId) {
            const nextReadiness = res.bundle.readinessRes;
            const nextId = res.nextSelectedId;
            setReadinessByOrder((prev) => ({
              ...prev,
              [nextId]: nextReadiness,
            }));
          }
          setMemberQuality(res.bundle.mqFinalRes);
          setReworkRecords(res.bundle.qcRes?.reworkRecords ?? []);
          const nextPilotMap: Record<string, PilotVerdict | null> = {};
          for (const item of res.bundle.mqPilotRes?.member_inspections ?? []) {
            if (item.stage === "before_production") {
              nextPilotMap[item.member_id] = pilotVerdictFromMemberItem(item);
            }
          }
          setBackendPilotMap(nextPilotMap);
        }
      })
      .catch((err) => {
        if (!active) return;
        const fallback = buildOfflineFallback(selectedOrderId);
        setOrders(fallback.fetched);
        setMemberQuality(fallback.bundle.mqFinalRes);
        setPilotRecords(readPilotCheckStore());
        setLoadError(
          err instanceof Error && err.message
            ? err.message
            : locale === "mr"
            ? "बॅकएंडवरून ऑर्डर्स आणि गुणवत्ता स्थिती लोड करता आली नाही."
            : locale === "hi"
            ? "बैकएंड से ऑर्डर और गुणवत्ता स्थिति लोड नहीं हो सकी।"
            : locale === "kn"
            ? "ಬ್ಯಾಕೆಂಡ್‌ನಿಂದ ಆರ್ಡರ್‌ಗಳು ಮತ್ತು ಗುಣಮಟ್ಟದ ಸ್ಥಿತಿಯನ್ನು ಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ."
            : "Could not load orders and quality status from backend."
        );
      });
    return () => {
      active = false;
    };
  }, [buildOfflineFallback, loadAll, locale, selectedOrderId]);

  const handleRefresh = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await loadAll(selectedOrderId);
      setPilotRecords(readPilotCheckStore());
      if (res.fetched.length === 0 && isMockModeEnabled()) return;
      setOrders(res.fetched);
      if (res.bundle) {
        if (res.bundle.readinessRes && res.nextSelectedId) {
          const nextReadiness = res.bundle.readinessRes;
          const nextId = res.nextSelectedId;
          setReadinessByOrder((prev) => ({
            ...prev,
            [nextId]: nextReadiness,
          }));
        }
        setMemberQuality(res.bundle.mqFinalRes);
        setReworkRecords(res.bundle.qcRes?.reworkRecords ?? []);
        const nextPilotMap: Record<string, PilotVerdict | null> = {};
        for (const item of res.bundle.mqPilotRes?.member_inspections ?? []) {
          if (item.stage === "before_production") {
            nextPilotMap[item.member_id] = pilotVerdictFromMemberItem(item);
          }
        }
        setBackendPilotMap(nextPilotMap);
      }
    } catch (err) {
      setLoadError(
        err instanceof Error && err.message
          ? err.message
          : locale === "mr"
          ? "बॅकएंडवरून ऑर्डर्स आणि गुणवत्ता स्थिती लोड करता आली नाही."
          : locale === "hi"
          ? "बैकएंड से ऑर्डर और गुणवत्ता स्थिति लोड नहीं हो सकी।"
          : locale === "kn"
          ? "ಬ್ಯಾಕೆಂಡ್‌ನಿಂದ ಆರ್ಡರ್‌ಗಳು ಮತ್ತು ಗುಣಮಟ್ಟದ ಸ್ಥಿತಿಯನ್ನು ಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ."
          : "Could not load orders and quality status from backend."
      );
    } finally {
      setLoading(false);
    }
  }, [loadAll, locale, selectedOrderId]);

  const handleResolveRework = async (rw: ReworkRecord) => {
    if (!selectedOrder || resolvingReworkId) return;
    const pendingUnits = Math.max(0, rw.reworkQuantity - rw.resolvedQuantity);
    if (pendingUnits <= 0) return;
    setResolvingReworkId(rw.id);
    try {
      const updated = await apiClient.resolveOrderRework(
        selectedOrder.id,
        rw.id,
        {
          acceptedQuantity: pendingUnits,
          rejectedQuantity: 0,
          notes: "Passed follow-up re-inspection.",
        },
        { role, locale }
      );
      setReworkRecords(updated.reworkRecords ?? []);
      if (updated.readiness) {
        setReadinessByOrder((prev) => ({
          ...prev,
          [selectedOrder.id]: updated.readiness,
        }));
      }
      const mqRes = await apiClient
        .getOrderMemberQuality(selectedOrder.id, "before_dispatch", { role, locale })
        .catch(() => null);
      if (mqRes) setMemberQuality(mqRes);
      setReworkFeedback({
        kind: updated.readiness?.dispatch_ready ? "passed" : "blocked",
        text:
          locale === "mr"
            ? `${pendingUnits} दुरुस्त नग पुन्हा तपासून मंजूर केले.`
            : locale === "hi"
            ? `${pendingUnits} सुधारित नग पुनः जांच में पास किए गए।`
            : locale === "kn"
            ? `ದುರಸ್ತಿಗೊಳಿಸಿದ ${pendingUnits} ಘಟಕಗಳ ಮರುಪರಿಶೀಲನೆ ತೇರ್ಗಡೆಯಾಗಿದೆ.`
            : `Passed follow-up check for ${pendingUnits} reworked units.`,
      });
    } catch (err) {
      setReworkFeedback({
        kind: "error",
        text: err instanceof Error ? err.message : copy.overAllocatedError,
      });
    } finally {
      setResolvingReworkId(null);
    }
  };

  const selectedOrder = orders.find((o) => o.id === selectedOrderId) ?? orders[0];

  const selectedOrderMatchesSpecialty = selectedOrder
    ? doesOrderMatchQcSpecialties(selectedOrder, qcSpecialties)
    : false;

  const linkedMembers = memberQuality?.member_inspections ?? [];

  const orderBatchQty = selectedOrder
    ? selectedOrder.items.reduce((sum, it) => sum + (it.quantity || 0), 0)
    : 0;

  const rawUnitLabel = memberQuality?.unit || selectedOrder?.items[0]?.unit.label || "units";
  const unitLabel = localizeUnitLabel(rawUnitLabel, locale);

  const orderChecklist = selectedOrder
    ? selectedOrder.items.flatMap((it) => it.qualityChecklist ?? [])
    : [];

  const overallEvaluation = (() => {
    const overall = memberQuality?.overall_summary;
    const orderedQty = orderBatchQty || overall?.total_assigned || 100;
    const fallbackReadiness = selectedOrder ? readinessByOrder[selectedOrder.id] : undefined;
    const accepted = overall ? overall.total_grade_a : fallbackReadiness?.accepted_quantity ?? 0;
    const rework = overall ? overall.total_rework : fallbackReadiness?.rework_quantity ?? 0;
    const rejected = overall ? overall.total_rejected : fallbackReadiness?.rejected_quantity ?? 0;

    const firstMemberChecklist = linkedMembers[0]?.checklist_results;
    const checklist = (firstMemberChecklist?.length ? firstMemberChecklist : orderChecklist).map(
      (c) => ({
        ...c,
        passed: memberQuality?.quality_passed ? true : c.passed,
      })
    );

    return evaluateQualityGate({
      batchQuantity: overall?.total_assigned || orderedQty,
      accepted,
      rework,
      rejected,
      checklist,
      locale,
    });
  })();

  const summaryReadAloud = useMemo(() => {
    if (memberQuality) {
      return buildQualityOverallReadAloud(
        {
          ...memberQuality,
          order_title: tx(memberQuality.order_title),
          unit: localizeUnitLabel(memberQuality.unit, locale),
        },
        locale
      );
    }
    return "";
  }, [locale, memberQuality, tx]);

  usePageReadAloud(summaryReadAloud);

  if (orders.length === 0) {
    return (
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
        <section className="space-y-1.5">
          <h1 className="text-2xl font-bold tracking-tight text-ink-plum sm:text-3xl">
            {copy.title}
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-ink-body">{copy.subtitle}</p>
        </section>
        <Card className="border-border-warm bg-surface-ivory shadow-none">
          <CardHeader>
            <CardTitle className="font-sans text-lg font-bold text-ink-plum">
              {locale === "mr"
                ? "तपासणीसाठी अद्याप कोणतीही ऑर्डर नाही"
                : locale === "hi"
                ? "जांच के लिए अभी कोई ऑर्डर नहीं है"
                : locale === "kn"
                ? "ಪರಿಶೀಲನೆಗೆ ಇನ್ನೂ ಯಾವುದೇ ಆರ್ಡರ್‌ಗಳಿಲ್ಲ"
                : "No orders available for inspection yet"}
            </CardTitle>
            <CardDescription className="text-ink-body">
              {locale === "mr"
                ? "ऑर्डर्स तयार झाल्यानंतर येथे सदस्यनिहाय गुणवत्ता तपासणी करता येईल."
                : locale === "hi"
                ? "ऑर्डर बनने के बाद यहां सदस्य-वार गुणवत्ता जांच की जा सकेगी।"
                : locale === "kn"
                ? "ಆರ್ಡರ್ ರಚಿಸಿ ನಿಯೋಜಿಸಿದ ನಂತರ, ಸದಸ್ಯ-ವಾರು ಗುಣಮಟ್ಟದ ಪರಿಶೀಲನೆಗಳು ಇಲ್ಲಿ ಕಾಣಿಸುತ್ತವೆ."
                : "Once an order is created and assigned, member-wise quality checks appear here."}
            </CardDescription>
          </CardHeader>
        </Card>
      </div>
    );
  }

  const gateReady = memberQuality ? memberQuality.quality_passed : overallEvaluation.dispatchReady;
  const overall = memberQuality?.overall_summary;
  const totalAssigned = overall?.total_assigned ?? orderBatchQty;
  const totalInspected = overall?.total_inspected ?? 0;
  const totalGradeA = overall?.total_grade_a ?? 0;
  const totalRework = overall?.total_rework ?? 0;
  const totalRejected = overall?.total_rejected ?? 0;
  const inspectedPct =
    totalAssigned > 0 ? Math.min(100, Math.round((totalInspected / totalAssigned) * 100)) : 0;
  const passedPct =
    totalAssigned > 0 ? Math.min(100, Math.round((totalGradeA / totalAssigned) * 100)) : 0;

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      {/* Page Title Bar */}
      <section className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Badge
              variant="outline"
              className="w-fit border-border-warm bg-surface-ivory text-ink-plum"
            >
              {copy.eyebrow}
            </Badge>
            {selectedOrderMatchesSpecialty && (
              <Badge
                data-testid="qc-specialty-match-badge"
                variant="outline"
                className="h-auto border-[#C2DEC8] bg-[#EEF6F0] py-1 text-left text-xs font-semibold whitespace-normal text-[#244D32]"
              >
                {profileCopy.ordersIntegration.qcHighlightBadge}
              </Badge>
            )}
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-ink-plum sm:text-3xl">
            {copy.title}
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-ink-body">{copy.subtitle}</p>
          {qcSpecialties.length > 0 && (
            <div
              data-testid="qc-inspector-specialties-strip"
              className="flex flex-wrap items-center gap-1.5 pt-1"
            >
              <span className="text-xs font-semibold text-ink-plum">
                {profileCopy.ordersIntegration.qcInspectorTag}: {inspectorDisplayName} ·{" "}
                {profileCopy.ordersIntegration.qcActiveSpecialtiesLabel}
              </span>
              {qcSpecialties.map((sp) => {
                const key = sp.trim().toLowerCase() as QcSpecialtyId;
                const label =
                  profileCopy.specialtyLabels[key]?.title ?? formatSkillOrSpecialtyDisplay(sp);
                return (
                  <Badge
                    key={sp}
                    variant="outline"
                    className="border-border-warm bg-surface-ivory text-[11px] font-semibold text-ink-plum"
                  >
                    {label}
                  </Badge>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {role === "leader" && (
            <Link
              href="/payouts"
              data-testid="quality-leader-payout-link"
              className="inline-flex h-11 items-center rounded-full border border-accent-terracotta/45 bg-canvas-peach/70 px-4 text-xs font-semibold text-ink-plum transition-colors hover:bg-canvas-peach"
            >
              {mCopy.viewPayoutMarginLink}
            </Link>
          )}
          <Button
            type="button"
            variant="outline"
            onClick={() => void handleRefresh()}
            disabled={loading}
            className="h-11 rounded-full border-border-warm bg-surface-ivory px-4 text-ink-plum hover:bg-canvas-peach"
          >
            <RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} />
            <span>
              {locale === "mr"
                ? "ताजे करा"
                : locale === "hi"
                ? "रीफ़्रेश"
                : locale === "kn"
                ? "ರಿಫ್ರೆಶ್"
                : "Refresh"}
            </span>
          </Button>
        </div>
      </section>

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
            className="min-h-11 rounded-full sm:min-h-8"
          >
            {locale === "mr"
              ? "पुन्हा प्रयत्न करा"
              : locale === "hi"
              ? "पुनः प्रयास करें"
              : locale === "kn"
              ? "ಮರುಪ್ರಯತ್ನಿಸಿ"
              : "Retry"}
          </Button>
        </div>
      )}

      {/* 1. ACTIVE WORK HEADER (Top) */}
      <Card
        data-testid="quality-active-work-header"
        className="rounded-2xl border-border-warm bg-surface-ivory shadow-none"
      >
        <CardContent className="flex flex-col gap-4 pt-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold tracking-wide text-accent-terracotta uppercase">
                {wf.activeOrderEyebrow}
              </span>
              {selectedOrder?.code && (
                <Badge
                  variant="outline"
                  className="border-border-warm bg-canvas-peach/60 font-mono text-xs font-semibold text-ink-plum"
                >
                  {wf.orderCodeLabel}: {selectedOrder.code}
                </Badge>
              )}
            </div>

            <h2 className="font-serif text-xl font-bold text-ink-plum sm:text-2xl">
              {selectedOrder ? tx(selectedOrder.title) : "—"}
            </h2>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs font-medium text-ink-body">
              <span className="inline-flex items-center gap-1.5">
                <PackageCheck className="size-4 text-accent-terracotta" />
                <span>
                  {wf.batchQuantityLabel}:{" "}
                  <strong className="font-mono text-ink-plum">
                    {orderBatchQty} {unitLabel}
                  </strong>
                </span>
              </span>
              {selectedOrder?.dueDate && (
                <span className="inline-flex items-center gap-1.5">
                  <Calendar className="size-4 text-accent-terracotta" />
                  <span>
                    {wf.targetDispatchLabel}:{" "}
                    <strong className="text-ink-plum">
                      {formatDispatchDate(selectedOrder.dueDate, locale)}
                    </strong>
                  </span>
                </span>
              )}
            </div>
          </div>

          {orders.length > 0 && (
            <div className="w-full shrink-0 space-y-1.5 sm:w-72">
              <label className="block text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                {orders.length > 1 ? wf.switchOrderLabel : copy.orderPickerLabel}
              </label>
              <Select
                value={selectedOrderId}
                onValueChange={(value) => {
                  if (value) {
                    setPickedOrderId(value);
                    setReworkFeedback(null);
                    const nextMq = stripFinancialsForQualityRole(
                      getMockOrderMemberQuality(value, "before_dispatch"),
                      role
                    );
                    setMemberQuality(nextMq);
                  }
                }}
              >
                <SelectTrigger
                  aria-label={copy.orderPickerLabel}
                  data-testid="quality-order-select"
                  className="h-11 w-full rounded-xl border-border-warm bg-canvas-peach/50 px-3.5 text-sm font-semibold text-ink-plum"
                >
                  <SelectValue>
                    {selectedOrder?.title
                      ? `${selectedOrder.code} — ${tx(selectedOrder.title)}`
                      : copy.orderPickerLabel}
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
          )}
        </CardContent>
      </Card>

      {/* 2. REQUIRED QUALITY CHECKS BANNER (Directly Below Active Work Header) */}
      <Card
        data-testid="required-quality-checks-banner"
        className="rounded-2xl border-border-warm bg-[#FFFBF7] shadow-none"
      >
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ClipboardCheck className="size-5 text-accent-terracotta" />
              <CardTitle className="font-serif text-lg font-bold text-ink-plum">
                {wf.requiredChecksBannerTitle}
              </CardTitle>
            </div>
            <Badge
              variant="outline"
              className="border-border-warm bg-canvas-peach/65 font-mono text-xs text-ink-plum"
            >
              {orderChecklist.filter((c) => c.required).length} {copy.requiredLabel}
            </Badge>
          </div>
          <CardDescription className="text-xs text-ink-body">
            {wf.requiredChecksBannerSubtitle}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {orderChecklist.length === 0 ? (
            <p className="text-xs text-muted-foreground">{copy.checklistSubtitle}</p>
          ) : (
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {orderChecklist.map((check, idx) => (
                <div
                  key={check.id || idx}
                  className="flex items-start gap-2.5 rounded-xl border border-border-warm bg-surface-ivory px-3.5 py-2.5"
                >
                  <CheckCircle2
                    className={`mt-0.5 size-4 shrink-0 ${
                      check.required ? "text-accent-terracotta" : "text-muted-foreground"
                    }`}
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="text-xs font-semibold leading-snug text-ink-plum">
                      {tx(check.label)}
                    </p>
                    <span
                      className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        check.required
                          ? "bg-canvas-peach text-ink-plum"
                          : "bg-muted text-muted-foreground"
                      }`}
                    >
                      {check.required ? copy.requiredLabel : copy.optionalLabel}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Pending Rework Follow-Up Resolution (if any) */}
      {reworkRecords.some(
        (rw) => !rw.recheckPassed && rw.reworkQuantity - rw.resolvedQuantity > 0
      ) && (
        <Card
          data-testid="pending-rework-card"
          className="rounded-2xl border-[#E5B88B] bg-[#FFF8F0] shadow-none"
        >
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base font-bold text-[#7A3E0A]">
              <Wrench className="size-4" />
              {locale === "mr"
                ? "प्रलंबित दुरुस्ती बॅचेस"
                : locale === "hi"
                ? "लंबित सुधार बैच"
                : locale === "kn"
                ? "ಬಾಕಿ ಇರುವ ದುರಸ್ತಿ ಬ್ಯಾಚ್‌ಗಳು"
                : "Needs Fix — Waiting Re-Check"}
            </CardTitle>
            <CardDescription className="text-xs text-[#8C531E]">
              {locale === "mr"
                ? "दुरुस्ती पूर्ण झाल्यावर पुन्हा तपासून मंजूर करा म्हणजे डिस्पॅच तयार होईल."
                : locale === "hi"
                ? "सुधार पूरा होने पर पुनः जांच कर पास करें ताकि डिस्पैच तैयार हो सके।"
                : locale === "kn"
                ? "ರವಾನೆ ಸಿದ್ಧತೆಯನ್ನು ಅನ್‌ಲಾಕ್ ಮಾಡಲು ದುರಸ್ತಿ ಮಾಡಿದ ಘಟಕಗಳ ಮರುಪರಿಶೀಲನೆಯನ್ನು ಪೂರ್ಣಗೊಳಿಸಿ."
                : "Pass follow-up inspection once reworked units are fixed to unlock dispatch readiness."}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {reworkRecords
              .filter(
                (rw) => !rw.recheckPassed && rw.reworkQuantity - rw.resolvedQuantity > 0
              )
              .map((rw) => {
                const remainingUnits = Math.max(
                  0,
                  rw.reworkQuantity - rw.resolvedQuantity
                );
                return (
                  <div
                    key={rw.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E5C9A8] bg-white px-3.5 py-2.5"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-ink-plum">
                        {remainingUnits} {unitLabel}
                      </p>
                      <p className="text-xs text-ink-body">
                        {tx(rw.followUpNotes || "Waiting for fix & re-check")}
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      disabled={resolvingReworkId === rw.id}
                      onClick={() => void handleResolveRework(rw)}
                      data-testid={`resolve-rework-btn-${rw.id}`}
                      className="min-h-11 w-full rounded-full bg-[#244D32] px-4 text-xs font-semibold text-white hover:bg-[#1a3824] sm:h-9 sm:min-h-0 sm:w-auto"
                    >
                      <CheckCircle2 className="size-3.5" />
                      <span>
                        {locale === "mr"
                          ? "दुरुस्ती मंजूर करा"
                          : locale === "hi"
                          ? "सुधार पास करें"
                          : locale === "kn"
                          ? "ದುರಸ್ತಿ ಅನುಮೋದಿಸಿ"
                          : "Pass Fix Check"}
                      </span>
                    </Button>
                  </div>
                );
              })}
            {reworkFeedback && (
              <p
                role="status"
                className={`text-xs font-semibold ${
                  reworkFeedback.kind === "passed"
                    ? "text-[#244D32]"
                    : reworkFeedback.kind === "error"
                    ? "text-destructive"
                    : "text-[#7D510D]"
                }`}
              >
                {reworkFeedback.text}
              </p>
            )}
          </CardContent>
        </Card>
      )}

      {/* 3. CONTRIBUTING MEMBERS LIST */}
      {linkedMembers.length === 0 ? (
        <Card
          data-testid="empty-linked-members-card"
          className="rounded-2xl border-border-warm bg-surface-ivory shadow-none"
        >
          <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
            <Users className="size-10 text-accent-terracotta" />
            <div className="space-y-1">
              <h2 className="font-serif text-lg font-bold text-ink-plum">
                {mCopy.emptyLinkedMembersTitle}
              </h2>
              <p className="max-w-md text-sm text-ink-body">
                {mCopy.emptyLinkedMembersDesc}
              </p>
            </div>
            <Link
              href="/allocation"
              className="mt-1 inline-flex h-11 items-center rounded-full bg-accent-terracotta px-5 text-sm font-semibold text-white hover:bg-ink-plum"
            >
              {mCopy.goToAllocationBtn}
            </Link>
          </CardContent>
        </Card>
      ) : (
        <Card
          data-testid="contributing-members-list"
          className="rounded-2xl border-border-warm bg-surface-ivory shadow-none"
        >
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="font-serif text-xl font-bold text-ink-plum">
                  {wf.contributingMembersTitle}
                </CardTitle>
                <CardDescription className="text-xs text-ink-body">
                  {wf.contributingMembersSubtitle}
                </CardDescription>
              </div>
              <Badge
                variant="outline"
                className="border-border-warm bg-canvas-peach/65 font-mono text-xs text-ink-plum"
              >
                {linkedMembers.length} {wf.totalContributingMembersLabel}
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {linkedMembers.map((member) => {
              const storedPilot =
                selectedOrder
                  ? pilotRecords[`${selectedOrder.id}::${member.member_id}`]
                  : undefined;
              const pilotVerdict: PilotVerdict | null =
                storedPilot?.verdict ?? backendPilotMap[member.member_id] ?? null;

              const statusKey = resolveMemberTwoStepStatus({
                assignedQty: member.assigned_qty,
                gradeAQty: member.grade_a_qty,
                reworkQty: member.rework_qty,
                rejectedQty: member.rejected_qty,
                pilotVerdict,
                checklistResults: member.checklist_results,
              });
              const statusLabel = wf.statusBadges[statusKey];
              const inspectHref = selectedOrder
                ? `/quality/inspect/${encodeURIComponent(member.member_id)}?orderId=${encodeURIComponent(
                    selectedOrder.id
                  )}`
                : `/quality/inspect/${encodeURIComponent(member.member_id)}`;

              return (
                <div
                  key={member.member_id}
                  data-testid={`member-quality-row-${member.member_id}`}
                  className="flex flex-col gap-3 rounded-2xl border border-border-warm bg-[#FFFBF7] p-4 transition-colors hover:border-accent-terracotta/50 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h3 className="text-base font-bold text-ink-plum">
                        {member.member_name}
                      </h3>
                      <Badge
                        variant="outline"
                        data-testid={`member-status-badge-${member.member_id}`}
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${statusBadgeStyle(
                          statusKey
                        )}`}
                      >
                        {statusLabel}
                      </Badge>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-body">
                      <span>
                        {mCopy.taskCol}:{" "}
                        <strong className="font-semibold text-ink-plum">
                          {tx(member.task_name)}
                        </strong>
                      </span>
                      <span>
                        {mCopy.assignedCol}:{" "}
                        <strong className="font-mono text-ink-plum">
                          {member.assigned_qty} {unitLabel}
                        </strong>
                      </span>
                      <span className="font-mono text-[11px]">
                        <span className="font-semibold text-[#244D32]">
                          {mCopy.gradeACol}: {member.grade_a_qty}
                        </span>
                        {" · "}
                        <span className="font-semibold text-[#7D510D]">
                          {mCopy.reworkCol}: {member.rework_qty}
                        </span>
                        {" · "}
                        <span className="font-semibold text-[#8E1E1B]">
                          {mCopy.rejectedCol}: {member.rejected_qty}
                        </span>
                      </span>
                    </div>
                  </div>

                  <Link
                    href={inspectHref}
                    data-testid={`inspect-member-btn-${member.member_id}`}
                    className="inline-flex min-h-11 w-full shrink-0 items-center justify-center gap-1.5 rounded-full bg-accent-terracotta px-5 text-xs font-semibold text-white transition-colors hover:bg-ink-plum sm:w-auto"
                  >
                    <span>{wf.inspectAction}</span>
                    <ChevronRight className="size-4" />
                  </Link>
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}

      {/* 4. TOTAL BATCH SUMMARY BLOCK (Directly Below Contributing Members List) */}
      <Card
        data-testid="total-batch-summary-block"
        className="rounded-2xl border-border-warm bg-surface-ivory shadow-none"
      >
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <CardTitle className="font-serif text-xl font-bold text-ink-plum">
                {wf.summaryBlockTitle}
              </CardTitle>
              <CardDescription className="text-xs text-ink-body">
                {wf.summaryBlockSubtitle}
              </CardDescription>
            </div>
            {summaryReadAloud && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-testid="quality-listen-btn"
                onClick={() => {
                  if (speaking) {
                    stop();
                  } else {
                    void speak(summaryReadAloud, "quality-summary-card");
                  }
                }}
                className="h-10 rounded-full border-border-warm bg-canvas-peach/50 px-4 text-xs font-semibold text-ink-plum hover:bg-canvas-peach"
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
            )}
          </div>
        </CardHeader>

        <CardContent className="space-y-5">
          {/* 6 Aggregate KPI Tiles */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <div className="min-w-0 rounded-2xl border border-border-warm bg-[#FFFBF7] p-3.5">
              <p className="text-[11px] font-medium text-muted-foreground">
                {wf.totalContributingMembersLabel}
              </p>
              <p
                data-testid="summary-contributing-members"
                className="mt-1 font-mono text-2xl font-bold text-ink-plum tabular-nums"
              >
                {linkedMembers.length}
              </p>
            </div>

            <div className="min-w-0 rounded-2xl border border-border-warm bg-[#FFFBF7] p-3.5">
              <p className="text-[11px] font-medium text-muted-foreground">
                {wf.totalAssignedUnitsLabel}
              </p>
              <p
                data-testid="summary-total-assigned"
                className="mt-1 font-mono text-2xl font-bold text-ink-plum tabular-nums"
              >
                {totalAssigned}
              </p>
              <p className="text-[11px] text-muted-foreground">{unitLabel}</p>
            </div>

            <div className="min-w-0 rounded-2xl border border-border-warm bg-canvas-peach/50 p-3.5">
              <p className="text-[11px] font-semibold text-ink-plum">
                {wf.totalInspectedUnitsLabel}
              </p>
              <p
                data-testid="summary-total-inspected"
                className="mt-1 font-mono text-2xl font-bold text-accent-terracotta tabular-nums"
              >
                {totalInspected} / {totalAssigned}
              </p>
              <p className="text-[11px] text-ink-body">{unitLabel}</p>
            </div>

            <div className="min-w-0 rounded-2xl border border-[#BDD3B9] bg-[#E6EFE4]/70 p-3.5">
              <p className="text-[11px] font-semibold text-[#244D32]">
                {wf.gradeAPassedLabel}
              </p>
              <p
                data-testid="summary-total-grade-a"
                className="mt-1 font-mono text-2xl font-bold text-[#244D32] tabular-nums"
              >
                {totalGradeA}
              </p>
              <p className="text-[11px] text-[#244D32]">{unitLabel}</p>
            </div>

            <div className="min-w-0 rounded-2xl border border-[#E2C98A] bg-[#FBF2DB]/80 p-3.5">
              <p className="text-[11px] font-semibold text-[#7D510D]">
                {wf.gradeBReworkLabel}
              </p>
              <p
                data-testid="summary-total-rework"
                className="mt-1 font-mono text-2xl font-bold text-[#7D510D] tabular-nums"
              >
                {totalRework}
              </p>
              <p className="text-[11px] text-[#7D510D]">{unitLabel}</p>
            </div>

            <div className="min-w-0 rounded-2xl border border-destructive/35 bg-[#F9EBEC] p-3.5">
              <p className="text-[11px] font-semibold text-[#8E1E1B]">
                {wf.rejectedUnitsLabel}
              </p>
              <p
                data-testid="summary-total-rejected"
                className="mt-1 font-mono text-2xl font-bold text-[#8E1E1B] tabular-nums"
              >
                {totalRejected}
              </p>
              <p className="text-[11px] text-[#8E1E1B]">
                {mCopy.rejectionRateLabel}:{" "}
                {overall?.rejection_rate_percent ?? overall?.rejection_rate_pct ?? "0.0"}%
              </p>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <ProgressMetric
              label={`${wf.totalInspectedUnitsLabel} (${totalInspected}/${totalAssigned})`}
              percent={inspectedPct}
              tone="terra"
            />
            <ProgressMetric
              label={`${wf.gradeAPassedLabel} (${totalGradeA}/${totalAssigned})`}
              percent={passedPct}
              tone="plum"
            />
          </div>

          {/* Overall Dispatch Readiness Gate */}
          <div
            role="status"
            data-testid="dispatch-gate-banner"
            className={`flex flex-col gap-3 rounded-2xl border p-4 sm:flex-row sm:items-center sm:justify-between ${
              gateReady
                ? "border-[#BDD3B9] bg-[#E6EFE4]"
                : overallEvaluation.gateStatus === "blocked"
                ? "border-destructive/35 bg-[#F9EBEC]"
                : "border-[#E2C98A] bg-[#FBF2DB]"
            }`}
          >
            <div className="flex items-start gap-3">
              {gateReady ? (
                <Unlock className="mt-0.5 size-6 shrink-0 text-[#244D32]" />
              ) : (
                <Lock
                  className={`mt-0.5 size-6 shrink-0 ${
                    overallEvaluation.gateStatus === "blocked"
                      ? "text-destructive"
                      : "text-[#7D510D]"
                  }`}
                />
              )}
              <div className="space-y-1">
                <p className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                  {wf.dispatchReadinessLabel}
                </p>
                <p
                  className={`text-sm font-bold ${
                    gateReady
                      ? "text-[#244D32]"
                      : overallEvaluation.gateStatus === "blocked"
                      ? "text-ink-plum"
                      : "text-[#7D510D]"
                  }`}
                >
                  {gateReady ? copy.gateBannerPassedTitle : copy.gateBannerBlockedTitle}
                </p>
                {overallEvaluation.blockReasons.length > 0 && !gateReady && (
                  <ul className="list-disc space-y-0.5 pl-4 text-xs text-ink-body">
                    {overallEvaluation.blockReasons.map((reason, idx) => (
                      <li key={idx}>{reason}</li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            <Badge
              data-testid="dispatch-gate-badge"
              className={`w-fit shrink-0 rounded-full px-3.5 py-1 text-xs font-semibold ${
                gateReady
                  ? "bg-[#244D32] text-white"
                  : overallEvaluation.gateStatus === "blocked"
                  ? "bg-destructive text-white"
                  : "bg-[#C9861F] text-white"
              }`}
            >
              {gateReady
                ? copy.gatePassedBadge
                : overallEvaluation.gateStatus === "blocked"
                ? copy.gateBlockedBadge
                : copy.gateIncompleteBadge}
            </Badge>
          </div>
        </CardContent>
      </Card>

      {/* Editorial 3-Tier Quality Rules Reference (Consistent Neutral Styling) */}
      <div className="grid gap-4 md:grid-cols-3">
        <EditorialCard
          title={mCopy.gradeATitle}
          subtitle={`${mCopy.qcGradeABadge} — ${mCopy.qcGradeASub}`}
          icon={<ClipboardCheck className="size-7" />}
        />
        <EditorialCard
          title={mCopy.reworkTitle}
          subtitle={`${mCopy.qcReworkBadge} — ${mCopy.qcReworkSub}`}
          icon={<Wrench className="size-7" />}
        />
        <EditorialCard
          title={mCopy.rejectedTitle}
          subtitle={mCopy.qcPureHint}
          icon={<ShieldCheck className="size-7" />}
        />
      </div>
    </div>
  );
}

export default function QualityPage() {
  return (
    <Suspense fallback={null}>
      <QualityLandingContent />
    </Suspense>
  );
}
