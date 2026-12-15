"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Calendar,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  MessageSquare,
  Minus,
  PackageCheck,
  Plus,
  Send,
  ShieldAlert,
  Tag,
  Trash2,
  Volume2,
  VolumeX,
  XCircle,
} from "lucide-react";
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
import { Separator } from "@/components/ui/separator";
import { apiClient, isMockModeEnabled, isOfflineOrTransientError } from "@/lib/api";
import { useTranslatedTextLookup } from "@/lib/dynamic-translate";
import { calculateMemberQualityPayoutPaise } from "@/lib/engines";
import {
  compressImageOnCanvas,
  formatBandwidthSaved,
  type CompressedPhotoResult,
} from "@/lib/evidence-scorecard";
import { type Locale, useI18n } from "@/lib/i18n";
import { MOCK_ORDERS } from "@/lib/mock-data";
import {
  getAllMockOrdersHydrated,
  getMockOrderMemberQuality,
  stripFinancialsForQualityRole,
} from "@/lib/mock-store";
import { buildIdempotencyKey, enqueueOfflineItem } from "@/lib/offline-queue";
import {
  buildTwoStepQualityMemberReadAloud,
  DEFECT_CATEGORY_TAGS,
  getOrderDefectNotesPlaceholder,
  getPilotCheckRecord,
  pilotVerdictFromMemberItem,
  QUALITY_COPY,
  QUALITY_MEMBER_UI_COPY,
  savePilotCheckRecord,
  type DefectSeverity,
  type PilotVerdict,
} from "@/lib/quality-inspection";
import { usePageReadAloud, useReadAloud } from "@/lib/read-aloud-context";
import { useRole } from "@/lib/role-context";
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
import type {
  MemberQualityInspectionItem,
  Order,
  OrderMemberQualityResponse,
  QualityCheck,
} from "@/types/api";

const VOICE_LOCALE_MAP: Record<Locale, string> = {
  mr: "mr-IN",
  hi: "hi-IN",
  kn: "kn-IN",
  en: "en-IN",
};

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

function optionCardClasses(verdict: PilotVerdict, isActive: boolean): string {
  if (!isActive) {
    return "border-border-warm bg-[#FFFBF7] text-ink-plum hover:bg-canvas-peach/50";
  }
  if (verdict === "grade_a") {
    return "border-2 border-[#244D32] bg-[#E6EFE4] text-[#244D32] shadow-xs";
  }
  if (verdict === "grade_b") {
    return "border-2 border-[#C9861F] bg-[#FBF2DB] text-[#7D510D] shadow-xs";
  }
  return "border-2 border-[#8E1E1B] bg-[#FDECEC] text-[#8E1E1B] shadow-xs";
}

function computeInitialMemberQuality(
  orderId: string,
  role: string
): OrderMemberQualityResponse {
  return stripFinancialsForQualityRole(
    getMockOrderMemberQuality(orderId, "before_dispatch"),
    role
  );
}

function MemberInspectionContent() {
  const params = useParams<{ memberId: string }>();
  const searchParams = useSearchParams();
  const router = useRouter();

  const rawMemberId = params?.memberId ?? "";
  const decodedMemberId = useMemo(() => {
    try {
      return decodeURIComponent(rawMemberId);
    } catch {
      return rawMemberId;
    }
  }, [rawMemberId]);
  const requestedOrderId = searchParams.get("orderId");

  const { locale, t } = useI18n();
  const { role, userProfile, demoAccountName } = useRole();
  const copy = QUALITY_COPY[locale];
  const mCopy = QUALITY_MEMBER_UI_COPY[locale];
  const wf = t.qualityWorkflow;
  const smsCopy = SMS_SHARE_COPY[locale];

  const inspectorDisplayName =
    userProfile?.display_name || demoAccountName || t.roles.quality_checker;

  const initialOrders = useMemo(() => getAllMockOrdersHydrated(), []);
  const initialOrderId = useMemo(
    () =>
      requestedOrderId && initialOrders.some((o) => o.id === requestedOrderId)
        ? requestedOrderId
        : initialOrders[0]?.id ?? MOCK_ORDERS[0].id,
    [initialOrders, requestedOrderId]
  );

  const initialMemberQuality = useMemo(
    () => computeInitialMemberQuality(initialOrderId, role),
    [initialOrderId, role]
  );
  const initialTarget = useMemo(
    () =>
      initialMemberQuality.member_inspections.find(
        (m) => m.member_id === decodedMemberId
      ) ?? null,
    [decodedMemberId, initialMemberQuality]
  );
  const initialPilotRecord = useMemo(
    () => getPilotCheckRecord(initialOrderId, decodedMemberId),
    [decodedMemberId, initialOrderId]
  );

  const [orders, setOrders] = useState<Order[]>(initialOrders);
  const [selectedOrderId, setSelectedOrderId] = useState<string>(initialOrderId);
  const [memberQuality, setMemberQuality] = useState<OrderMemberQualityResponse>(
    initialMemberQuality
  );
  const [pilotVerdict, setPilotVerdict] = useState<PilotVerdict | null>(
    () => initialPilotRecord?.verdict ?? null
  );
  const [finalOption, setFinalOption] = useState<PilotVerdict | null>(() => {
    if (!initialTarget) return null;
    if (
      initialTarget.rework_qty > 0 &&
      initialTarget.grade_a_qty === 0 &&
      initialTarget.rejected_qty === 0
    ) {
      return "grade_b";
    }
    if (
      initialTarget.rejected_qty > 0 &&
      initialTarget.grade_a_qty === 0 &&
      initialTarget.rework_qty === 0
    ) {
      return "rejected";
    }
    if (
      initialTarget.grade_a_qty > 0 &&
      initialTarget.rework_qty === 0 &&
      initialTarget.rejected_qty === 0
    ) {
      return "grade_a";
    }
    return null;
  });

  const [checklist, setChecklist] = useState<QualityCheck[]>(() =>
    initialTarget?.checklist_results?.length
      ? initialTarget.checklist_results.map((c) => ({ ...c }))
      : (initialPilotRecord?.checklistResults ?? []).map((c) => ({ ...c }))
  );
  const [gradeAQty, setGradeAQty] = useState<number>(initialTarget?.grade_a_qty ?? 0);
  const [reworkQty, setReworkQty] = useState<number>(initialTarget?.rework_qty ?? 0);
  const [rejectedQty, setRejectedQty] = useState<number>(initialTarget?.rejected_qty ?? 0);
  const [defectTags, setDefectTags] = useState<string[]>(() =>
    initialTarget ? [...initialTarget.defect_tags] : []
  );
  const [severity, setSeverity] = useState<DefectSeverity>(
    initialTarget?.severity ?? "minor"
  );
  const [notes, setNotes] = useState<string>(
    initialTarget?.notes || initialPilotRecord?.notes || ""
  );

  const [attachedPhoto, setAttachedPhoto] = useState<CompressedPhotoResult | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);

  const [simulatedOffline, setSimulatedOffline] = useState<boolean>(false);
  const [browserOnline, setBrowserOnline] = useState<boolean>(true);
  const [loading, setLoading] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [reworkSmsNotice, setReworkSmsNotice] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    kind: "passed" | "blocked" | "offline" | "error";
    text: string;
  } | null>(null);

  const {
    speak,
    stop,
    isSpeaking: globalIsSpeaking,
    isLoading: globalIsLoading,
    activeId: globalActiveId,
    error: readAloudError,
  } = useReadAloud();
  const speaking =
    (globalIsSpeaking || globalIsLoading) && globalActiveId === "quality-member-card";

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

  const dynamicTexts = useMemo(
    () => [
      ...orders.flatMap((ord) => [
        ord.title,
        ...ord.items.flatMap((it) => it.qualityChecklist.map((c) => c.label)),
      ]),
      memberQuality.order_title,
      ...(memberQuality.member_inspections.map((m) => m.task_name) ?? []),
      ...checklist.map((c) => c.label),
      notes,
    ],
    [checklist, memberQuality, notes, orders]
  );
  const tx = useTranslatedTextLookup(dynamicTexts, locale);

  const hydrateFromBundle = useCallback(
    (
      orderId: string,
      mqFinal: OrderMemberQualityResponse,
      mqPilot: OrderMemberQualityResponse | null
    ) => {
      setMemberQuality(mqFinal);
      const target = mqFinal.member_inspections.find(
        (m) => m.member_id === decodedMemberId
      );
      const pilotFromLocal = getPilotCheckRecord(orderId, decodedMemberId);
      const pilotFromBackend = mqPilot?.member_inspections.find(
        (m) => m.member_id === decodedMemberId && m.stage === "before_production"
      );

      if (target) {
        const nextChecklist =
          target.checklist_results.length > 0
            ? target.checklist_results.map((c) => ({ ...c }))
            : (pilotFromLocal?.checklistResults ?? []).map((c) => ({ ...c }));
        setChecklist(nextChecklist);
        setGradeAQty(target.grade_a_qty);
        setReworkQty(target.rework_qty);
        setRejectedQty(target.rejected_qty);
        setDefectTags([...target.defect_tags]);
        setSeverity(target.severity ?? "minor");
        setNotes(target.notes || pilotFromLocal?.notes || "");

        const resolvedPilot =
          pilotFromLocal?.verdict ?? pilotVerdictFromMemberItem(pilotFromBackend ?? null);
        setPilotVerdict(resolvedPilot);

        if (target.rework_qty > 0 && target.grade_a_qty === 0 && target.rejected_qty === 0) {
          setFinalOption("grade_b");
        } else if (
          target.rejected_qty > 0 &&
          target.grade_a_qty === 0 &&
          target.rework_qty === 0
        ) {
          setFinalOption("rejected");
        } else if (
          target.grade_a_qty > 0 &&
          target.rework_qty === 0 &&
          target.rejected_qty === 0
        ) {
          setFinalOption("grade_a");
        } else {
          setFinalOption(null);
        }
      }
    },
    [decodedMemberId]
  );

  useEffect(() => {
    let active = true;
    apiClient
      .listOrders({ role, locale })
      .then(async (fetched) => {
        if (!active) return;
        const orderList =
          fetched.length > 0 || !isMockModeEnabled()
            ? fetched
            : getAllMockOrdersHydrated();
        setOrders(orderList);
        const orderIdToUse =
          requestedOrderId && orderList.some((o) => o.id === requestedOrderId)
            ? requestedOrderId
            : orderList[0]?.id ?? "";
        if (!orderIdToUse) {
          setLoading(false);
          return;
        }
        setSelectedOrderId(orderIdToUse);
        const [mqFinal, mqPilot] = await Promise.all([
          apiClient.getOrderMemberQuality(orderIdToUse, "before_dispatch", {
            role,
            locale,
          }),
          apiClient
            .getOrderMemberQuality(orderIdToUse, "before_production", {
              role,
              locale,
            })
            .catch(() => null),
        ]);
        if (!active) return;
        hydrateFromBundle(orderIdToUse, mqFinal, mqPilot);
        setLoadError(null);
      })
      .catch((err) => {
        if (!active) return;
        if (isOfflineOrTransientError(err) || isMockModeEnabled()) {
          const mockOrders = getAllMockOrdersHydrated();
          const fallbackId =
            requestedOrderId && mockOrders.some((o) => o.id === requestedOrderId)
              ? requestedOrderId
              : mockOrders[0]?.id ?? MOCK_ORDERS[0].id;
          setOrders(mockOrders);
          setSelectedOrderId(fallbackId);
          hydrateFromBundle(
            fallbackId,
            computeInitialMemberQuality(fallbackId, role),
            null
          );
          setLoadError(null);
          return;
        }
        setLoadError(
          err instanceof Error && err.message
            ? err.message
            : locale === "mr"
            ? "सदस्य तपासणी तपशील लोड करता आले नाहीत."
            : locale === "hi"
            ? "सदस्य जांच विवरण लोड नहीं हो सके।"
            : locale === "kn"
            ? "ಸದಸ್ಯರ ಪರಿಶೀಲನೆ ವಿವರಗಳನ್ನು ಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ."
            : "Could not load member inspection details."
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [hydrateFromBundle, locale, requestedOrderId, role]);

  const selectedOrder = orders.find((o) => o.id === selectedOrderId) ?? orders[0];

  const activeMember: MemberQualityInspectionItem | null =
    memberQuality.member_inspections.find((m) => m.member_id === decodedMemberId) ?? null;

  const nextMember: MemberQualityInspectionItem | null = (() => {
    const list = memberQuality.member_inspections;
    if (list.length <= 1 || !activeMember) return null;
    const idx = list.findIndex((m) => m.member_id === activeMember.member_id);
    if (idx < 0) return null;
    return list[(idx + 1) % list.length] ?? null;
  })();

  const rawUnitLabel =
    memberQuality.unit || selectedOrder?.items[0]?.unit.label || "units";
  const unitLabel = localizeUnitLabel(rawUnitLabel, locale);

  const pieceRateNum =
    Number(memberQuality.piece_rate ?? selectedOrder?.pieceRate ?? "0") || 0;
  const materialPerUnitNum =
    Number(
      memberQuality.material_cost_per_unit ??
        selectedOrder?.materialCostPerUnit ??
        "0"
    ) || 0;

  const assignedQty = activeMember?.assigned_qty ?? 0;
  const pilotSampleSize = Math.min(5, Math.max(1, assignedQty));

  const liveMemberPayout = useMemo(() => {
    if (!activeMember) return null;
    const g = Math.min(gradeAQty, assignedQty);
    const rw = Math.min(reworkQty, Math.max(0, assignedQty - g));
    const rj = Math.min(rejectedQty, Math.max(0, assignedQty - g - rw));
    return calculateMemberQualityPayoutPaise({
      assignedQty,
      gradeAQty: g,
      reworkQty: rw,
      rejectedQty: rj,
      pieceRate: pieceRateNum,
      materialCostPerUnit: materialPerUnitNum,
    });
  }, [activeMember, assignedQty, gradeAQty, materialPerUnitNum, pieceRateNum, rejectedQty, reworkQty]);

  const totalEntered = gradeAQty + reworkQty + rejectedQty;
  const isSplitValid = totalEntered <= assignedQty;

  const liveBatchTotals = useMemo(() => {
    const baseAssigned = memberQuality.overall_summary.total_assigned;
    const others = memberQuality.member_inspections.filter(
      (m) => m.member_id !== decodedMemberId
    );
    const otherGA = others.reduce((s, m) => s + m.grade_a_qty, 0);
    const otherRW = others.reduce((s, m) => s + m.rework_qty, 0);
    const otherRJ = others.reduce((s, m) => s + m.rejected_qty, 0);
    const totGA = otherGA + gradeAQty;
    const totRW = otherRW + reworkQty;
    const totRJ = otherRJ + rejectedQty;
    return {
      totalAssigned: baseAssigned,
      totalInspected: totGA + totRW + totRJ,
      totalGradeA: totGA,
      totalRework: totRW,
      totalRejected: totRJ,
    };
  }, [decodedMemberId, gradeAQty, memberQuality, rejectedQty, reworkQty]);

  const verdictSentence = useMemo(() => {
    if (!activeMember) return "";
    return buildTwoStepQualityMemberReadAloud({
      memberName: activeMember.member_name,
      taskName: tx(activeMember.task_name),
      assignedQty,
      pilotVerdict,
      gradeAQty,
      reworkQty,
      rejectedQty,
      unitLabel,
      notes: notes ? tx(notes) : "",
      locale,
    });
  }, [
    activeMember,
    assignedQty,
    gradeAQty,
    locale,
    notes,
    pilotVerdict,
    rejectedQty,
    reworkQty,
    tx,
    unitLabel,
  ]);

  usePageReadAloud(verdictSentence);

  const effectiveOffline = simulatedOffline || !browserOnline;

  const handleToggleChecklistItem = (checkId: string, passed: boolean) => {
    setFeedback(null);
    setChecklist((prev) =>
      prev.map((item) => (item.id === checkId ? { ...item, passed } : item))
    );
  };

  const handleMarkAllRequiredPassed = () => {
    setFeedback(null);
    setChecklist((prev) =>
      prev.map((item) => (item.required ? { ...item, passed: true } : item))
    );
  };

  const handleSelectPilotOption = (verdict: PilotVerdict) => {
    setFeedback(null);
    setPilotVerdict(verdict);
    if (verdict === "grade_a") {
      setChecklist((prev) =>
        prev.map((c) => (c.required && c.passed !== false ? { ...c, passed: true } : c))
      );
    }
  };

  const handleSelectFinalOption = (option: PilotVerdict) => {
    setFeedback(null);
    setFinalOption(option);
    if (assignedQty <= 0) return;
    if (option === "grade_a") {
      setGradeAQty(assignedQty);
      setReworkQty(0);
      setRejectedQty(0);
    } else if (option === "grade_b") {
      setGradeAQty(0);
      setReworkQty(assignedQty);
      setRejectedQty(0);
    } else if (option === "rejected") {
      setGradeAQty(0);
      setReworkQty(0);
      setRejectedQty(assignedQty);
    }
  };

  const adjustCounter = (
    field: "gradeAQty" | "reworkQty" | "rejectedQty",
    delta: number
  ) => {
    setFeedback(null);
    setFinalOption(null);
    const curVal =
      field === "gradeAQty" ? gradeAQty : field === "reworkQty" ? reworkQty : rejectedQty;
    const otherSum =
      (field === "gradeAQty" ? 0 : gradeAQty) +
      (field === "reworkQty" ? 0 : reworkQty) +
      (field === "rejectedQty" ? 0 : rejectedQty);
    const maxForField = Math.max(0, assignedQty - otherSum);
    const nextVal = Math.min(maxForField, Math.max(0, curVal + delta));
    if (field === "gradeAQty") setGradeAQty(nextVal);
    else if (field === "reworkQty") setReworkQty(nextVal);
    else setRejectedQty(nextVal);
  };

  const setCounterDirect = (
    field: "gradeAQty" | "reworkQty" | "rejectedQty",
    rawVal: number
  ) => {
    setFeedback(null);
    setFinalOption(null);
    const otherSum =
      (field === "gradeAQty" ? 0 : gradeAQty) +
      (field === "reworkQty" ? 0 : reworkQty) +
      (field === "rejectedQty" ? 0 : rejectedQty);
    const maxForField = Math.max(0, assignedQty - otherSum);
    const parsed = Number.isFinite(rawVal) ? Math.max(0, Math.floor(rawVal)) : 0;
    const clamped = Math.min(maxForField, parsed);
    if (field === "gradeAQty") setGradeAQty(clamped);
    else if (field === "reworkQty") setReworkQty(clamped);
    else setRejectedQty(clamped);
  };

  const toggleDefectTag = (tagId: string, defaultSeverity: DefectSeverity) => {
    const exists = defectTags.includes(tagId);
    const nextTags = exists
      ? defectTags.filter((id) => id !== tagId)
      : [...defectTags, tagId];
    setDefectTags(nextTags);
    if (!exists) setSeverity(defaultSeverity);
  };

  const handleAttachPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setPhotoError(null);
    try {
      const compressed = await compressImageOnCanvas(file);
      setAttachedPhoto(compressed);
    } catch (err) {
      setPhotoError(
        err instanceof Error
          ? err.message
          : locale === "mr"
          ? "निवडलेला फोटो प्रक्रिया करता आला नाही."
          : locale === "hi"
          ? "चुनी गई फ़ोटो प्रोसेस नहीं हो सकी।"
          : locale === "kn"
          ? "ಆಯ್ಕೆಮಾಡಿದ ಫೋಟೋವನ್ನು ಪ್ರಕ್ರಿಯೆಗೊಳಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ."
          : "Could not process selected image."
      );
    }
  };

  const handleSendReworkSms = async () => {
    if (!activeMember) return;
    const tagLabels = defectTags
      .map((tagId) => DEFECT_CATEGORY_TAGS.find((tg) => tg.id === tagId)?.labels[locale] ?? tagId)
      .filter(Boolean);
    const defectNote =
      [tagLabels.join(", "), notes.trim()].filter(Boolean).join(" — ") || severity;
    const phone =
      activeMember.phone ||
      resolveMemberPhone(activeMember.member_id, activeMember.member_name);
    const smsCount = reworkQty > 0 ? reworkQty : pilotSampleSize;
    const smsBody = buildReworkSmsText(
      {
        memberName: activeMember.member_name,
        orderTitle: localizeOrderTitle(selectedOrder?.title ?? "SHG Order", locale),
        reworkQuantity: smsCount,
        unitLabel: localizeUnitLabel(unitLabel, locale),
        defectNote,
      },
      locale
    );
    await triggerSmsShare({ body: smsBody, phone });
    setReworkSmsNotice(
      smsCopy.smsReadyForRecipientToast(activeMember.member_name, phone)
    );
    setTimeout(() => setReworkSmsNotice(null), 3200);
  };

  const handleSubmitInspection = async (goToNextMember = false) => {
    if (!selectedOrder || !activeMember) return;
    if (!isSplitValid || totalEntered > assignedQty) {
      setFeedback({
        kind: "error",
        text: `${wf.splitValidationErrorPrefix} (${assignedQty} ${unitLabel}).`,
      });
      return;
    }

    setSubmitting(true);
    setFeedback(null);

    try {
      // 1. Save Section A (First 5-Item Pilot Check) locally + backend stage "before_production"
      const effectivePilot: PilotVerdict | null =
        pilotVerdict ??
        (reworkQty > 0
          ? "grade_b"
          : rejectedQty > 0 && gradeAQty === 0
          ? "rejected"
          : gradeAQty > 0
          ? "grade_a"
          : null);

      if (effectivePilot) {
        savePilotCheckRecord({
          orderId: selectedOrder.id,
          memberId: activeMember.member_id,
          verdict: effectivePilot,
          sampleSize: pilotSampleSize,
          checklistResults: checklist,
          notes: notes.trim(),
          inspectorName: inspectorDisplayName,
        });

        const pilotPayload = {
          stage: "before_production",
          grade_a_qty: effectivePilot === "grade_a" ? pilotSampleSize : 0,
          rework_qty: effectivePilot === "grade_b" ? pilotSampleSize : 0,
          rejected_qty: effectivePilot === "rejected" ? pilotSampleSize : 0,
          checklist_results: checklist,
          defect_tags: defectTags,
          severity,
          notes: notes.trim(),
          inspector_name: inspectorDisplayName,
        };

        if (effectiveOffline) {
          await enqueueOfflineItem({
            actionType: "work_log",
            endpoint: `/api/quality/${selectedOrder.id}/member/${activeMember.member_id}`,
            method: "PUT",
            payload: pilotPayload,
            idempotencyKey: buildIdempotencyKey(
              "work_log",
              `/api/quality/${selectedOrder.id}/member/${activeMember.member_id}:pilot`,
              pilotPayload
            ),
          });
        } else {
          await apiClient
            .updateMemberQuality(selectedOrder.id, activeMember.member_id, pilotPayload, {
              role,
              locale,
            })
            .catch(async (err) => {
              if (isOfflineOrTransientError(err)) {
                await enqueueOfflineItem({
                  actionType: "work_log",
                  endpoint: `/api/quality/${selectedOrder.id}/member/${activeMember.member_id}`,
                  method: "PUT",
                  payload: pilotPayload,
                  idempotencyKey: buildIdempotencyKey(
                    "work_log",
                    `/api/quality/${selectedOrder.id}/member/${activeMember.member_id}:pilot`,
                    pilotPayload
                  ),
                });
              }
            });
        }
      }

      // 2. Save Section B (Final Batch Check) to stage "before_dispatch"
      const finalPayload = {
        stage: "before_dispatch",
        grade_a_qty: gradeAQty,
        rework_qty: reworkQty,
        rejected_qty: rejectedQty,
        checklist_results: checklist,
        defect_tags: defectTags,
        severity,
        notes: notes.trim(),
        inspector_name: inspectorDisplayName,
      };
      const finalIdemKey = buildIdempotencyKey(
        "work_log",
        `/api/quality/${selectedOrder.id}/member/${activeMember.member_id}`,
        finalPayload
      );

      if (effectiveOffline) {
        await enqueueOfflineItem({
          actionType: "work_log",
          endpoint: `/api/quality/${selectedOrder.id}/member/${activeMember.member_id}`,
          method: "PUT",
          payload: finalPayload,
          idempotencyKey: finalIdemKey,
        });
      } else {
        try {
          await apiClient.updateMemberQuality(
            selectedOrder.id,
            activeMember.member_id,
            finalPayload,
            { role, locale }
          );
        } catch (err) {
          if (!isOfflineOrTransientError(err)) {
            setFeedback({
              kind: "error",
              text: err instanceof Error ? err.message : copy.invalidBatchMsg,
            });
            setSubmitting(false);
            return;
          }
          await enqueueOfflineItem({
            actionType: "work_log",
            endpoint: `/api/quality/${selectedOrder.id}/member/${activeMember.member_id}`,
            method: "PUT",
            payload: finalPayload,
            idempotencyKey: finalIdemKey,
          });
        }
      }

      // 3. Optional Defect / Proof Photo upload
      if (attachedPhoto) {
        const evidencePayload = {
          orderId: selectedOrder.id,
          orderTitle: tx(selectedOrder.title),
          proofType: "batch_completion",
          caption:
            notes.trim() ||
            `${activeMember.member_name} — Grade A ${gradeAQty}, Rework ${reworkQty}, Rejected ${rejectedQty}`,
          fileName: attachedPhoto.fileName,
          mimeType: attachedPhoto.mimeType,
          originalBytes: attachedPhoto.originalBytes,
          compressedBytes: attachedPhoto.compressedBytes,
          imageDataUrl: attachedPhoto.dataUrl,
        };
        const evKey = buildIdempotencyKey(
          "evidence_proof",
          "/api/evidence",
          evidencePayload
        );
        if (effectiveOffline) {
          await enqueueOfflineItem({
            actionType: "evidence_proof",
            endpoint: "/api/evidence",
            method: "POST",
            payload: evidencePayload,
            idempotencyKey: evKey,
          });
        } else {
          await apiClient
            .submitEvidenceProof(evidencePayload, {
              idempotencyKey: evKey,
              role,
              locale,
            })
            .catch(async () => {
              await enqueueOfflineItem({
                actionType: "evidence_proof",
                endpoint: "/api/evidence",
                method: "POST",
                payload: evidencePayload,
                idempotencyKey: evKey,
              });
            });
        }
      }

      if (goToNextMember && nextMember) {
        router.push(
          `/quality/inspect/${encodeURIComponent(nextMember.member_id)}?orderId=${encodeURIComponent(
            selectedOrder.id
          )}`
        );
      } else {
        router.push(`/quality?orderId=${encodeURIComponent(selectedOrder.id)}`);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const backHref = selectedOrder
    ? `/quality?orderId=${encodeURIComponent(selectedOrder.id)}`
    : "/quality";

  if (loading && !activeMember) {
    return (
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-5 py-4">
        <Link
          href={backHref}
          data-testid="back-to-members-btn"
          className="inline-flex w-fit items-center gap-2 rounded-full border border-border-warm bg-surface-ivory px-4 py-2 text-xs font-semibold text-ink-plum hover:bg-canvas-peach"
        >
          <ArrowLeft className="size-4" />
          <span>{wf.backToAllMembers}</span>
        </Link>
        <Card className="rounded-2xl border-border-warm bg-surface-ivory shadow-none">
          <CardContent className="py-10 text-center text-sm text-ink-body">
            {locale === "mr"
              ? "तपासणी तपशील लोड होत आहेत…"
              : locale === "hi"
              ? "जांच विवरण लोड हो रहे हैं…"
              : locale === "kn"
              ? "ಪರಿಶೀಲನೆ ವಿವರಗಳನ್ನು ಲೋಡ್ ಮಾಡಲಾಗುತ್ತಿದೆ…"
              : "Loading inspection details…"}
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!activeMember || !liveMemberPayout) {
    return (
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-5 py-4">
        <Link
          href={backHref}
          data-testid="back-to-members-btn"
          className="inline-flex w-fit items-center gap-2 rounded-full border border-border-warm bg-surface-ivory px-4 py-2 text-xs font-semibold text-ink-plum hover:bg-canvas-peach"
        >
          <ArrowLeft className="size-4" />
          <span>{wf.backToAllMembers}</span>
        </Link>
        <Card className="rounded-2xl border-border-warm bg-surface-ivory shadow-none">
          <CardHeader>
            <CardTitle className="font-serif text-lg text-ink-plum">
              {wf.memberNotFoundTitle}
            </CardTitle>
            <CardDescription className="text-ink-body">
              {loadError || wf.memberNotFoundDesc}
            </CardDescription>
          </CardHeader>
        </Card>
      </div>
    );
  }

  const pilotNeedReworkAlert =
    pilotVerdict === "grade_b" || pilotVerdict === "rejected";
  const showReworkSms = pilotNeedReworkAlert || reworkQty > 0;

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      {/* Top Back Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href={backHref}
          data-testid="back-to-members-btn"
          className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border-warm bg-surface-ivory px-4 py-2 text-xs font-semibold text-ink-plum transition-colors hover:bg-canvas-peach"
        >
          <ArrowLeft className="size-4" />
          <span>{wf.backToAllMembers}</span>
        </Link>

        <Badge
          variant="outline"
          className="border-border-warm bg-surface-ivory text-xs font-semibold text-ink-plum"
        >
          {wf.memberInspectionEyebrow}
        </Badge>
      </div>

      <OfflineQueueBanner
        simulatedOffline={simulatedOffline}
        onToggleSimulatedOffline={setSimulatedOffline}
      />

      {loadError && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-2xl border border-destructive/40 bg-surface-ivory p-4 text-sm text-destructive"
        >
          <AlertCircle className="size-4 shrink-0" />
          <span>{loadError}</span>
        </div>
      )}

      {/* Member & Order Context + Required Quality Checks Reference */}
      <Card
        data-testid="member-inspection-context-card"
        className="rounded-2xl border-border-warm bg-gradient-to-br from-[#FFFDF9] to-[#F7ECDD] shadow-none"
      >
        <CardContent className="space-y-4 pt-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0 flex-1 space-y-1">
              <p className="text-xs font-semibold tracking-wide text-accent-terracotta uppercase">
                {selectedOrder?.code} ·{" "}
                {selectedOrder
                  ? tx(selectedOrder.title)
                  : localizeOrderTitle("SHG Order", locale)}
              </p>
              <h1 className="font-serif text-2xl font-bold text-ink-plum">
                {activeMember.member_name}
              </h1>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-body">
                <span className="inline-flex items-center gap-1.5">
                  <PackageCheck className="size-4 text-accent-terracotta" />
                  <span>
                    {mCopy.taskLabel}:{" "}
                    <strong className="text-ink-plum">{tx(activeMember.task_name)}</strong>
                  </span>
                </span>
                <span>
                  {mCopy.assignedQtyLabel}:{" "}
                  <strong className="font-mono text-ink-plum">
                    {assignedQty} {unitLabel}
                  </strong>
                </span>
                {selectedOrder?.dueDate && (
                  <span className="inline-flex items-center gap-1.5">
                    <Calendar className="size-4 text-accent-terracotta" />
                    <span>{formatDispatchDate(selectedOrder.dueDate, locale)}</span>
                  </span>
                )}
              </div>
            </div>

            <Badge
              variant="outline"
              className="h-auto w-fit border-[#E5A9A6] bg-[#FDECEC] py-1 text-left font-mono text-xs font-semibold whitespace-normal text-[#8E1E1B]"
            >
              {mCopy.qcRejectedBadge(liveMemberPayout.rejectionAllowanceCap)}
            </Badge>
          </div>

          {checklist.length > 0 && (
            <div
              data-testid="reference-quality-checks"
              className="rounded-xl border border-border-warm bg-surface-ivory/85 px-3.5 py-2.5"
            >
              <p className="mb-1.5 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                {wf.referenceChecksLabel}
              </p>
              <div className="flex flex-wrap gap-2">
                {checklist.map((item) => (
                  <span
                    key={item.id}
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                      item.passed === true
                        ? "border-[#BDD3B9] bg-[#E6EFE4] text-[#244D32]"
                        : item.passed === false
                        ? "border-destructive/35 bg-[#F9EBEC] text-[#8E1E1B]"
                        : "border-border-warm bg-canvas-peach/50 text-ink-plum"
                    }`}
                  >
                    <CheckCircle2 className="size-3 shrink-0" />
                    <span>{tx(item.label)}</span>
                  </span>
                ))}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* PANEL A — SECTION A: FIRST 5-ITEM PILOT CHECK (EARLY GUARANTEE) */}
      <Card
        data-testid="section-a-pilot-panel"
        className="rounded-2xl border-border-warm bg-surface-ivory shadow-none"
      >
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Badge
                variant="outline"
                className="border-border-warm bg-canvas-peach/70 text-[11px] font-semibold text-ink-plum"
              >
                {wf.pilotSampleBadgePrefix} {pilotSampleSize} {wf.pilotSampleBadgeSuffix}
              </Badge>
              <Badge
                variant="outline"
                data-testid="pilot-verdict-badge"
                className={
                  pilotVerdict === "grade_a"
                    ? "border-[#BDD3B9] bg-[#E6EFE4] text-[#244D32]"
                    : pilotVerdict === "grade_b"
                    ? "border-[#E2C98A] bg-[#FBF2DB] text-[#7D510D]"
                    : pilotVerdict === "rejected"
                    ? "border-destructive/35 bg-[#F9EBEC] text-[#8E1E1B]"
                    : "border-border-warm bg-surface-ivory text-muted-foreground"
                }
              >
                {wf.pilotVerdictLabel}:{" "}
                {pilotVerdict ? wf.pilotOptions[pilotVerdict].title : wf.pilotNotGraded}
              </Badge>
            </div>
            <CardTitle className="font-serif text-xl font-bold text-ink-plum">
              {wf.sectionATitle}
            </CardTitle>
            <CardDescription className="text-xs text-ink-body">
              {wf.sectionASubtitle}
            </CardDescription>
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleMarkAllRequiredPassed}
            data-testid="mark-all-required-btn"
            className="min-h-11 rounded-full border-border-warm bg-canvas-peach/60 text-xs font-semibold text-ink-plum hover:bg-canvas-peach sm:h-9 sm:min-h-0"
          >
            <CheckCircle2 className="size-3.5 text-[#244D32]" />
            <span>{copy.markAllRequired}</span>
          </Button>
        </CardHeader>

        <CardContent className="space-y-5">
          {/* Interactive Required Checkpoints Checklist */}
          <div className="space-y-2.5">
            {checklist.map((item) => {
              const isPassed = item.passed === true;
              const isFailed = item.passed === false;
              return (
                <div
                  key={item.id}
                  className={`flex flex-col gap-3 rounded-2xl border p-3.5 sm:flex-row sm:items-center sm:justify-between ${
                    isPassed
                      ? "border-[#BDD3B9] bg-[#E6EFE4]/55"
                      : isFailed
                      ? "border-destructive/35 bg-[#F9EBEC]/70"
                      : "border-border-warm bg-canvas-peach/45"
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-ink-plum">
                        {tx(item.label)}
                      </span>
                      <Badge
                        variant="outline"
                        className="border-border-warm bg-surface-ivory text-[10px] text-ink-body"
                      >
                        {item.required ? copy.requiredLabel : copy.optionalLabel}
                      </Badge>
                    </div>
                  </div>

                  <div className="flex w-full shrink-0 items-center gap-2 sm:w-auto">
                    <Button
                      type="button"
                      size="sm"
                      variant={isPassed ? "default" : "outline"}
                      onClick={() => handleToggleChecklistItem(item.id, true)}
                      className={`min-h-11 flex-1 rounded-full px-3.5 text-xs font-semibold sm:h-9 sm:min-h-0 sm:flex-initial ${
                        isPassed
                          ? "bg-[#244D32] text-white hover:bg-[#1b3a25]"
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
                      className={`min-h-11 flex-1 rounded-full px-3.5 text-xs font-semibold sm:h-9 sm:min-h-0 sm:flex-initial ${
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
          </div>

          {/* 3 Clear Uniform Pilot Verdict Option Buttons */}
          <div className="grid gap-3 sm:grid-cols-3">
            {(["grade_a", "grade_b", "rejected"] as PilotVerdict[]).map((verdict) => {
              const isActive = pilotVerdict === verdict;
              const opt = wf.pilotOptions[verdict];
              return (
                <button
                  key={verdict}
                  type="button"
                  aria-pressed={isActive}
                  data-testid={`pilot-option-${verdict}`}
                  onClick={() => handleSelectPilotOption(verdict)}
                  className={`flex min-h-20 cursor-pointer flex-col items-start justify-between rounded-2xl border p-4 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum ${optionCardClasses(
                    verdict,
                    isActive
                  )}`}
                >
                  <span className="text-sm font-bold">{opt.title}</span>
                  <span className="mt-1 text-xs leading-snug opacity-90">{opt.sub}</span>
                </button>
              );
            })}
          </div>

          {pilotNeedReworkAlert && (
            <div
              role="alert"
              data-testid="pilot-rework-alert"
              className="space-y-3 rounded-2xl border border-[#E2C98A] bg-[#FBF2DB]/80 p-4 text-xs text-[#7D510D]"
            >
              <div className="flex items-start gap-2 font-semibold">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                <span>{wf.pilotReworkWarning}</span>
              </div>
              <Button
                type="button"
                variant="outline"
                data-testid="send-pilot-rework-sms-btn"
                onClick={() => void handleSendReworkSms()}
                className="min-h-10 rounded-full border-border-warm bg-surface-ivory px-4 text-xs font-semibold text-ink-plum hover:bg-canvas-peach"
              >
                <MessageSquare className="size-4 text-accent-terracotta" />
                <span>{mCopy.sendReworkSmsToMemberBtn(activeMember.member_name)}</span>
              </Button>
              {reworkSmsNotice && (
                <p role="status" className="text-xs font-semibold text-[#244D32]">
                  {reworkSmsNotice}
                </p>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* PANEL B — SECTION B: FINAL BATCH CHECK (BEFORE DISPATCH) */}
      <Card
        data-testid="section-b-final-panel"
        className="rounded-2xl border-border-warm bg-surface-ivory shadow-none"
      >
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="font-serif text-xl font-bold text-ink-plum">
                {wf.sectionBTitle}
              </CardTitle>
              <CardDescription className="text-xs text-ink-body">
                {wf.sectionBSubtitle}
              </CardDescription>
            </div>
            <Badge
              variant="outline"
              className="border-border-warm bg-canvas-peach/70 font-mono text-xs text-ink-plum"
            >
              {assignedQty} {unitLabel}
            </Badge>
          </div>
        </CardHeader>

        <CardContent className="space-y-5">
          {/* Exact Same Three Uniform Option Buttons (Quick-Fills Member Assigned Units) */}
          <div className="grid gap-3 sm:grid-cols-3">
            {(["grade_a", "grade_b", "rejected"] as PilotVerdict[]).map((option) => {
              const isActive = finalOption === option;
              const opt = wf.finalOptions[option];
              return (
                <button
                  key={option}
                  type="button"
                  aria-pressed={isActive}
                  data-testid={`final-option-${option}`}
                  onClick={() => handleSelectFinalOption(option)}
                  className={`flex min-h-20 cursor-pointer flex-col items-start justify-between rounded-2xl border p-4 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum ${optionCardClasses(
                    option,
                    isActive
                  )}`}
                >
                  <span className="text-sm font-bold">{opt.title}</span>
                  <span className="mt-1 text-xs leading-snug opacity-90">{opt.sub}</span>
                </button>
              );
            })}
          </div>

          {/* Numeric Steppers & Inputs (Grade A / Rework / Rejected) */}
          <div className="grid gap-3 sm:grid-cols-3">
            {(
              [
                {
                  field: "gradeAQty" as const,
                  testSuffix: "accepted",
                  label: copy.acceptedLabel,
                  subText: mCopy.qcGradeASub,
                  value: gradeAQty,
                  boxClass: "border-2 border-[#7EB889] bg-[#E6EFE4]/75",
                  textClass: "text-[#244D32]",
                },
                {
                  field: "reworkQty" as const,
                  testSuffix: "rework",
                  label: copy.reworkLabel,
                  subText: mCopy.qcReworkSub,
                  value: reworkQty,
                  boxClass: "border-2 border-[#E2C98A] bg-[#FBF2DB]/85",
                  textClass: "text-[#7D510D]",
                },
                {
                  field: "rejectedQty" as const,
                  testSuffix: "rejected",
                  label: copy.rejectedLabel,
                  subText: mCopy.qcRejectedSub(liveMemberPayout.rejectionAllowanceCap),
                  value: rejectedQty,
                  boxClass: "border-2 border-[#E5A9A6] bg-[#FDECEC]/85",
                  textClass: "text-[#8E1E1B]",
                },
              ] as const
            ).map((tier) => {
              const atCap = totalEntered >= assignedQty;
              return (
                <div
                  key={tier.field}
                  className={`flex flex-col justify-between space-y-3 rounded-2xl p-3.5 ${tier.boxClass}`}
                >
                  <div className="space-y-1">
                    <p className={`text-xs font-bold ${tier.textClass}`}>{tier.label}</p>
                    <p className="text-[11px] leading-snug text-ink-body">{tier.subText}</p>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <input
                        type="number"
                        min={0}
                        max={assignedQty}
                        aria-label={tier.label}
                        data-testid={`counter-input-${tier.testSuffix}`}
                        value={tier.value}
                        onChange={(e) =>
                          setCounterDirect(tier.field, Number.parseInt(e.target.value, 10))
                        }
                        className={`min-h-11 w-24 rounded-xl border border-border-warm bg-surface-ivory px-2.5 py-1.5 text-center font-mono text-xl font-bold tabular-nums sm:w-20 lg:min-h-10 ${tier.textClass}`}
                      />
                      <span className="text-xs font-medium text-muted-foreground">
                        {unitLabel}
                      </span>
                    </div>

                    <div className="grid grid-cols-4 gap-1.5 sm:gap-1">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={tier.value <= 0}
                        onClick={() => adjustCounter(tier.field, -10)}
                        className="min-h-11 rounded-lg border-border-warm bg-surface-ivory px-1 text-xs font-semibold text-ink-plum lg:h-9 lg:min-h-0"
                      >
                        -10
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={tier.value <= 0}
                        onClick={() => adjustCounter(tier.field, -1)}
                        aria-label={`Decrease ${tier.field}`}
                        className="min-h-11 rounded-lg border-border-warm bg-surface-ivory px-1 text-ink-plum lg:h-9 lg:min-h-0"
                      >
                        <Minus className="size-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={atCap}
                        onClick={() => adjustCounter(tier.field, 1)}
                        aria-label={`Increase ${tier.field}`}
                        data-testid={`counter-inc-${tier.testSuffix}`}
                        className="min-h-11 rounded-lg border-border-warm bg-surface-ivory px-1 text-ink-plum lg:h-9 lg:min-h-0"
                      >
                        <Plus className="size-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={atCap}
                        onClick={() => adjustCounter(tier.field, 10)}
                        className="min-h-11 rounded-lg border-border-warm bg-surface-ivory px-1 text-xs font-semibold text-ink-plum lg:h-9 lg:min-h-0"
                      >
                        +10
                      </Button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {!isSplitValid && (
            <p role="alert" className="text-xs font-semibold text-destructive">
              {wf.splitValidationErrorPrefix} ({assignedQty} {unitLabel}).
            </p>
          )}

          {liveMemberPayout.uncappedExcessRejected > 0 && (
            <div
              role="alert"
              data-testid="rejection-cap-warning"
              className="flex items-start gap-2 rounded-xl border border-[#E5A9A6] bg-[#FDECEC] p-3 text-xs font-semibold text-[#8E1E1B]"
            >
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              <span>
                {mCopy.qcRejectedSub(liveMemberPayout.rejectionAllowanceCap)} (+
                {liveMemberPayout.uncappedExcessRejected} {unitLabel})
              </span>
            </div>
          )}

          {/* Unit Reconciliation Summary */}
          <div
            data-testid="reconciliation-summary"
            className="space-y-1.5 rounded-2xl border border-border-warm bg-canvas-peach/55 p-4 text-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold tracking-wide text-ink-plum uppercase">
                {mCopy.qcUnitsFormulaTitle}
              </span>
              {liveMemberPayout.uninspectedQty > 0 && (
                <Badge
                  variant="outline"
                  className="border-[#E2C98A] bg-[#FBF2DB] text-[11px] text-[#7D510D]"
                >
                  {mCopy.remainingUninspected(liveMemberPayout.uninspectedQty, unitLabel)}
                </Badge>
              )}
            </div>
            <p className="text-sm font-semibold text-ink-plum">
              {mCopy.qcUnitsFormulaLine(
                totalEntered,
                liveMemberPayout.assignedQty,
                liveMemberPayout.uninspectedQty,
                unitLabel
              )}
            </p>
          </div>

          <Separator className="bg-border-warm" />

          {/* Defect Category Tags, Severity & Plain Notes */}
          <div className="space-y-4">
            <div className="space-y-1">
              <p className="flex items-center gap-2 text-sm font-bold text-ink-plum">
                <Tag className="size-4 text-accent-terracotta" />
                <span>{copy.defectsTitle}</span>
              </p>
              <p className="text-xs text-ink-body">{copy.defectsSubtitle}</p>
            </div>

            <div className="flex flex-wrap gap-2">
              {DEFECT_CATEGORY_TAGS.map((tag) => {
                const selected = defectTags.includes(tag.id);
                return (
                  <button
                    key={tag.id}
                    type="button"
                    onClick={() => toggleDefectTag(tag.id, tag.defaultSeverity)}
                    aria-pressed={selected}
                    data-testid={`defect-tag-${tag.id}`}
                    className={`min-h-10 rounded-full border px-3.5 py-1.5 text-left text-xs font-semibold transition-colors ${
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

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <span className="block text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                  {copy.severityLabel}
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {(["minor", "major", "critical"] as DefectSeverity[]).map((sev) => {
                    const active = severity === sev;
                    return (
                      <button
                        key={sev}
                        type="button"
                        onClick={() => setSeverity(sev)}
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
                  })}
                </div>
              </div>

              {/* Optional Photo Evidence Attachment */}
              <div className="space-y-1.5">
                <span className="block text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                  {wf.optionalEvidenceTitle}
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-full border border-border-warm bg-canvas-peach/55 px-4 text-xs font-semibold text-ink-plum transition-colors hover:bg-canvas-peach">
                    <Camera className="size-4 text-accent-terracotta" />
                    <span>{wf.attachPhotoBtn}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      capture="environment"
                      onChange={(e) => void handleAttachPhoto(e)}
                      className="sr-only"
                    />
                  </label>
                  {attachedPhoto && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setAttachedPhoto(null)}
                      className="h-9 rounded-full text-xs text-destructive"
                    >
                      <Trash2 className="size-3.5" />
                      <span>{wf.removePhotoBtn}</span>
                    </Button>
                  )}
                </div>
                <p className="text-[11px] text-muted-foreground">{wf.optionalEvidenceHint}</p>
                {photoError && <p className="text-xs text-destructive">{photoError}</p>}
                {attachedPhoto && (
                  <div className="flex items-center gap-3 rounded-xl border border-border-warm bg-canvas-peach/45 p-2.5">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={attachedPhoto.dataUrl}
                      alt={attachedPhoto.fileName}
                      className="size-12 rounded-lg object-cover"
                    />
                    <div className="min-w-0 flex-1 text-xs">
                      <p className="truncate font-semibold text-ink-plum">
                        {attachedPhoto.fileName}
                      </p>
                      <p className="text-[11px] text-ink-body">
                        {attachedPhoto.compressedKb} KB ({formatBandwidthSaved(attachedPhoto.savingsPercent)}) ·{" "}
                        {wf.photoSavedHint}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="quality-defect-notes"
                className="block text-xs font-semibold tracking-wide text-muted-foreground uppercase"
              >
                {mCopy.notesForMemberLabel(activeMember.member_name)}
              </label>
              <textarea
                id="quality-defect-notes"
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={getOrderDefectNotesPlaceholder(selectedOrder, locale)}
                className="w-full rounded-xl border border-border-warm bg-canvas-peach/40 px-3.5 py-2.5 text-sm text-ink-plum placeholder:text-muted-foreground focus:border-accent-terracotta focus:outline-none focus:ring-2 focus:ring-ink-plum/20"
              />
            </div>

            {showReworkSms && (
              <div
                data-testid="quality-rework-sms-panel"
                className="space-y-2 rounded-2xl border border-border-warm bg-[#FBF2DB]/65 p-4"
              >
                <Button
                  type="button"
                  variant="outline"
                  data-testid="send-rework-sms-btn"
                  onClick={() => void handleSendReworkSms()}
                  className="min-h-11 h-auto w-full rounded-full border-border-warm bg-surface-ivory px-4 py-2.5 whitespace-normal text-center text-xs font-semibold text-ink-plum hover:bg-canvas-peach"
                >
                  <MessageSquare className="size-4 shrink-0 text-accent-terracotta" />
                  <span>{mCopy.sendReworkSmsToMemberBtn(activeMember.member_name)}</span>
                </Button>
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
          </div>
        </CardContent>
      </Card>

      {/* SAVE & SUBMIT ACTION + LIVE TOTAL ROLLUP */}
      <Card
        data-testid="member-save-rollup-card"
        className="rounded-2xl border-border-warm bg-surface-ivory shadow-none"
      >
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2 font-serif text-lg font-bold text-ink-plum">
              <ClipboardCheck className="size-5 text-accent-terracotta" />
              <span>{wf.liveRollupTitle}</span>
            </CardTitle>
            <Badge
              variant="outline"
              className="border-border-warm bg-canvas-peach/65 font-mono text-[11px] text-ink-plum"
            >
              {VOICE_LOCALE_MAP[locale]}
            </Badge>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-border-warm bg-[#FFFBF7] p-3">
              <p className="text-[11px] text-muted-foreground">{wf.totalInspectedUnitsLabel}</p>
              <p className="mt-0.5 font-mono text-lg font-bold text-ink-plum tabular-nums">
                {liveBatchTotals.totalInspected} / {liveBatchTotals.totalAssigned}
              </p>
            </div>
            <div className="rounded-xl border border-[#BDD3B9] bg-[#E6EFE4]/70 p-3">
              <p className="text-[11px] font-semibold text-[#244D32]">{wf.gradeAPassedLabel}</p>
              <p className="mt-0.5 font-mono text-lg font-bold text-[#244D32] tabular-nums">
                {liveBatchTotals.totalGradeA}
              </p>
            </div>
            <div className="rounded-xl border border-[#E2C98A] bg-[#FBF2DB]/80 p-3">
              <p className="text-[11px] font-semibold text-[#7D510D]">{wf.gradeBReworkLabel}</p>
              <p className="mt-0.5 font-mono text-lg font-bold text-[#7D510D] tabular-nums">
                {liveBatchTotals.totalRework}
              </p>
            </div>
            <div className="rounded-xl border border-destructive/35 bg-[#F9EBEC] p-3">
              <p className="text-[11px] font-semibold text-[#8E1E1B]">{wf.rejectedUnitsLabel}</p>
              <p className="mt-0.5 font-mono text-lg font-bold text-[#8E1E1B] tabular-nums">
                {liveBatchTotals.totalRejected}
              </p>
            </div>
          </div>

          <ProgressMetric
            label={`${wf.totalInspectedUnitsLabel} (${liveBatchTotals.totalInspected}/${liveBatchTotals.totalAssigned})`}
            percent={
              liveBatchTotals.totalAssigned > 0
                ? Math.min(
                    100,
                    Math.round(
                      (liveBatchTotals.totalInspected / liveBatchTotals.totalAssigned) * 100
                    )
                  )
                : 0
            }
            tone="terra"
          />

          <div className="space-y-3 rounded-2xl border border-border-warm bg-canvas-peach/60 p-4">
            <p
              data-testid="quality-verdict-sentence"
              className="text-sm leading-relaxed font-medium text-ink-plum"
            >
              “{verdictSentence}”
            </p>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                if (speaking) stop();
                else if (verdictSentence) void speak(verdictSentence, "quality-member-card");
              }}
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
            {readAloudError && (
              <p className="text-xs text-muted-foreground">{readAloudError}</p>
            )}
          </div>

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
              <ShieldAlert className="mt-0.5 size-4 shrink-0" />
              <span>{feedback.text}</span>
            </div>
          )}

          <div className="flex flex-col gap-3 sm:flex-row">
            <Button
              type="button"
              size="lg"
              disabled={submitting || !isSplitValid}
              onClick={() => void handleSubmitInspection(false)}
              data-testid="submit-quality-btn"
              className="min-h-12 h-auto flex-1 rounded-full bg-accent-terracotta py-2.5 whitespace-normal text-center text-sm font-semibold text-white hover:bg-ink-plum"
            >
              <Send className="size-4" />
              <span>
                {submitting
                  ? wf.savingInspectionBtn
                  : `${wf.saveAndSubmitPrefix} ${activeMember.member_name}`}
              </span>
            </Button>

            {nextMember && (
              <Button
                type="button"
                variant="outline"
                size="lg"
                disabled={submitting || !isSplitValid}
                onClick={() => void handleSubmitInspection(true)}
                data-testid="submit-and-next-member-btn"
                className="min-h-12 h-auto rounded-full border-border-warm bg-surface-ivory px-5 py-2.5 text-sm font-semibold text-ink-plum hover:bg-canvas-peach"
              >
                <span>{wf.saveAndInspectNextBtn}</span>
              </Button>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

export default function MemberInspectionPage() {
  return (
    <Suspense fallback={null}>
      <MemberInspectionContent />
    </Suspense>
  );
}
