"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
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
  Users,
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
import { calculateMemberQualityPayoutPaise } from "@/lib/engines";
import { type Locale, useI18n } from "@/lib/i18n";
import { MOCK_ORDERS, MOCK_READINESS } from "@/lib/mock-data";
import { buildIdempotencyKey, enqueueOfflineItem } from "@/lib/offline-queue";
import {
  buildQualityMemberReadAloud,
  buildQualityOverallReadAloud,
  DEFECT_CATEGORY_TAGS,
  evaluateQualityGate,
  QUALITY_COPY,
  QUALITY_MEMBER_UI_COPY,
  type CheckpointStage,
  type DefectSeverity,
} from "@/lib/quality-inspection";
import {
  doesOrderMatchQcSpecialties,
  formatSkillOrSpecialtyDisplay,
  getProfilePageCopy,
  type QcSpecialtyId,
} from "@/lib/profile-i18n";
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
  OrderReadiness,
  QualityCheck,
  ReworkRecord,
} from "@/types/api";

interface MemberInspectionDraft {
  checklist: QualityCheck[];
  gradeAQty: number;
  reworkQty: number;
  rejectedQty: number;
  defectTags: string[];
  severity: DefectSeverity;
  notes: string;
}

interface RecordedInspectionEntry {
  id: string;
  orderTitle: string;
  memberName: string;
  stage: CheckpointStage;
  accepted: number;
  rework: number;
  rejected: number;
  gatePassed: boolean;
  defectTags: string[];
  queuedOffline: boolean;
  inspectorName?: string;
  timestamp: string;
}

const VOICE_LOCALE_MAP: Record<Locale, string> = {
  mr: "mr-IN",
  hi: "hi-IN",
  kn: "kn-IN",
  en: "en-IN",
};

const STAGE_BACKEND_MAP: Record<CheckpointStage, string> = {
  before_production: "before_production",
  during_production: "during_production",
  before_dispatch: "before_dispatch",
};

function draftKey(orderId: string, stage: CheckpointStage, memberId: string): string {
  return `${orderId}::${stage}::${memberId}`;
}

function buildDraftFromMember(member: MemberQualityInspectionItem): MemberInspectionDraft {
  return {
    checklist: member.checklist_results.map((c) => ({ ...c })),
    gradeAQty: member.grade_a_qty,
    reworkQty: member.rework_qty,
    rejectedQty: member.rejected_qty,
    defectTags: [...member.defect_tags],
    severity: member.severity ?? "minor",
    notes: member.notes ?? "",
  };
}

export default function QualityPage() {
  const { locale } = useI18n();
  const { role, userProfile, demoAccountName } = useRole();
  const copy = QUALITY_COPY[locale];
  const mCopy = QUALITY_MEMBER_UI_COPY[locale];
  const smsCopy = SMS_SHARE_COPY[locale];
  const profileCopy = getProfilePageCopy(locale);

  const inspectorDisplayName =
    userProfile?.display_name || demoAccountName || profileCopy.checker.title;
  const qcSpecialties = useMemo(
    () => userProfile?.inspection_specialties ?? [],
    [userProfile?.inspection_specialties]
  );

  const [orders, setOrders] = useState<Order[]>(MOCK_ORDERS);
  const [selectedOrderId, setSelectedOrderId] = useState<string>(MOCK_ORDERS[0].id);
  const [selectedStage, setSelectedStage] = useState<CheckpointStage>("before_dispatch");
  const [activeMemberTab, setActiveMemberTab] = useState<string>("overall");

  const [readinessByOrder, setReadinessByOrder] = useState<Record<string, OrderReadiness>>(
    MOCK_READINESS
  );
  const [memberQuality, setMemberQuality] = useState<OrderMemberQualityResponse | null>(null);
  const [memberDrafts, setMemberDrafts] = useState<Record<string, MemberInspectionDraft>>({});
  const [history, setHistory] = useState<RecordedInspectionEntry[]>([]);

  const [simulatedOffline, setSimulatedOffline] = useState<boolean>(false);
  const [browserOnline, setBrowserOnline] = useState<boolean>(true);
  const [loading, setLoading] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [resolvingReworkId, setResolvingReworkId] = useState<string | null>(null);
  const [reworkRecords, setReworkRecords] = useState<ReworkRecord[]>([]);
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
    (globalIsSpeaking || globalIsLoading) && globalActiveId === "quality-card";
  const ttsNotice = readAloudError;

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

  const fetchOrderBundle = useCallback(
    async (orderId: string, stage: CheckpointStage) => {
      const stageStr = STAGE_BACKEND_MAP[stage];
      const [readinessRes, mqRes] = await Promise.all([
        apiClient.getOrderReadiness(orderId, { role, locale }),
        apiClient.getOrderMemberQuality(orderId, stageStr, { role, locale }),
      ]);
      return { readinessRes, mqRes };
    },
    [locale, role]
  );

  const loadAll = useCallback(
    async (targetOrderId?: string, targetStage?: CheckpointStage) => {
      const fetched = await apiClient.listOrders({ role, locale });
      if (fetched.length === 0) {
        return {
          fetched: [] as Order[],
          nextSelectedId: "",
          readinessRes: null as OrderReadiness | null,
          mqRes: null as OrderMemberQualityResponse | null,
        };
      }
      const nextSelectedId =
        targetOrderId && fetched.some((o) => o.id === targetOrderId)
          ? targetOrderId
          : fetched[0].id;
      const stageToUse = targetStage ?? selectedStage;
      const { readinessRes, mqRes } = await fetchOrderBundle(nextSelectedId, stageToUse);
      return { fetched, nextSelectedId, readinessRes, mqRes };
    },
    [fetchOrderBundle, locale, role, selectedStage]
  );

  useEffect(() => {
    let active = true;
    loadAll(selectedOrderId, selectedStage)
      .then((res) => {
        if (!active || !res) return;
        setLoadError(null);
        if (res.fetched.length === 0 && isMockModeEnabled()) return;
        setOrders(res.fetched);
        if (res.nextSelectedId !== selectedOrderId) {
          setSelectedOrderId(res.nextSelectedId);
        }
        if (res.readinessRes && res.nextSelectedId) {
          setReadinessByOrder((prev) => ({
            ...prev,
            [res.nextSelectedId]: res.readinessRes!,
          }));
        }
        setMemberQuality(res.mqRes);
        if (res.mqRes) {
          setActiveMemberTab((prev) =>
            prev === "overall" ||
            res.mqRes!.member_inspections.some((m) => m.member_id === prev)
              ? prev
              : "overall"
          );
        }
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
            : locale === "kn"
            ? "ಬ್ಯಾಕೆಂಡ್‌ನಿಂದ ಆರ್ಡರ್‌ಗಳು ಮತ್ತು ಗುಣಮಟ್ಟದ ಸ್ಥಿತಿಯನ್ನು ಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ."
            : "Could not load orders and quality status from backend."
        );
      });
    return () => {
      active = false;
    };
  }, [loadAll, locale, selectedOrderId, selectedStage]);

  const handleRefresh = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await loadAll(selectedOrderId, selectedStage);
      if (res.fetched.length === 0 && isMockModeEnabled()) return;
      setOrders(res.fetched);
      if (res.readinessRes && res.nextSelectedId) {
        setReadinessByOrder((prev) => ({
          ...prev,
          [res.nextSelectedId]: res.readinessRes!,
        }));
      }
      setMemberQuality(res.mqRes);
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
  }, [loadAll, locale, selectedOrderId, selectedStage]);

  const selectedOrder = useMemo(
    () => orders.find((o) => o.id === selectedOrderId) ?? orders[0],
    [orders, selectedOrderId]
  );

  const selectedOrderMatchesSpecialty = useMemo(
    () =>
      selectedOrder
        ? doesOrderMatchQcSpecialties(selectedOrder, qcSpecialties)
        : false,
    [qcSpecialties, selectedOrder]
  );

  const linkedMembers = useMemo(
    () => memberQuality?.member_inspections ?? [],
    [memberQuality]
  );

  const activeMember = useMemo(
    () =>
      activeMemberTab === "overall"
        ? null
        : linkedMembers.find((m) => m.member_id === activeMemberTab) ?? null,
    [activeMemberTab, linkedMembers]
  );

  const activeMemberDraft: MemberInspectionDraft | null = useMemo(() => {
    if (!selectedOrder || !activeMember) return null;
    const key = draftKey(selectedOrder.id, selectedStage, activeMember.member_id);
    return memberDrafts[key] ?? buildDraftFromMember(activeMember);
  }, [activeMember, memberDrafts, selectedOrder, selectedStage]);

  const pieceRateNum = Number(memberQuality?.piece_rate ?? selectedOrder?.pieceRate ?? "0") || 0;
  const materialPerUnitNum =
    Number(memberQuality?.material_cost_per_unit ?? selectedOrder?.materialCostPerUnit ?? "0") || 0;

  const liveMemberPayout = useMemo(() => {
    if (!activeMember || !activeMemberDraft) return null;
    const assigned = activeMember.assigned_qty;
    const g = Math.min(activeMemberDraft.gradeAQty, assigned);
    const rw = Math.min(activeMemberDraft.reworkQty, Math.max(0, assigned - g));
    const rj = Math.min(activeMemberDraft.rejectedQty, Math.max(0, assigned - g - rw));
    return calculateMemberQualityPayoutPaise({
      assignedQty: assigned,
      gradeAQty: g,
      reworkQty: rw,
      rejectedQty: rj,
      pieceRate: pieceRateNum,
      materialCostPerUnit: materialPerUnitNum,
    });
  }, [activeMember, activeMemberDraft, materialPerUnitNum, pieceRateNum]);

  const rawUnitLabel = memberQuality?.unit || selectedOrder?.items[0]?.unit.label || "units";
  const unitLabel = localizeUnitLabel(rawUnitLabel, locale);

  const overallEvaluation = useMemo(() => {
    const overall = memberQuality?.overall_summary;
    const orderedQty =
      selectedOrder?.items.reduce((sum, it) => sum + it.quantity, 0) ||
      overall?.total_assigned ||
      100;
    const fallbackReadiness = selectedOrder ? readinessByOrder[selectedOrder.id] : undefined;
    const accepted = overall ? overall.total_grade_a : fallbackReadiness?.accepted_quantity ?? 0;
    const rework = overall ? overall.total_rework : fallbackReadiness?.rework_quantity ?? 0;
    const rejected = overall ? overall.total_rejected : fallbackReadiness?.rejected_quantity ?? 0;
    const checklist = activeMemberDraft
      ? activeMemberDraft.checklist
      : (selectedOrder?.items.flatMap((it) => it.qualityChecklist) ?? []).map((c) => ({
          ...c,
          passed: memberQuality?.quality_passed ? true : c.passed,
        }));

    return evaluateQualityGate({
      batchQuantity: overall?.total_assigned || orderedQty,
      accepted,
      rework,
      rejected,
      checklist,
      locale,
    });
  }, [activeMemberDraft, locale, memberQuality, readinessByOrder, selectedOrder]);

  const memberVerdictSentence = useMemo(() => {
    if (activeMember && activeMemberDraft && liveMemberPayout) {
      const liveItem: MemberQualityInspectionItem = {
        ...activeMember,
        grade_a_qty: liveMemberPayout.gradeAQty,
        rework_qty: liveMemberPayout.reworkQty,
        rejected_qty: liveMemberPayout.rejectedQty,
        task_name: tx(activeMember.task_name),
        notes: activeMemberDraft.notes ? tx(activeMemberDraft.notes) : "",
        payout: {
          ...activeMember.payout,
          assigned_qty: liveMemberPayout.assignedQty,
          grade_a_qty: liveMemberPayout.gradeAQty,
          rework_qty: liveMemberPayout.reworkQty,
          rejected_qty: liveMemberPayout.rejectedQty,
          uninspected_qty: liveMemberPayout.uninspectedQty,
          grade_a_pay: liveMemberPayout.gradeAPay.toFixed(2),
          rework_payable_now: "0.00",
          rework_held_potential: liveMemberPayout.reworkHeldPotential.toFixed(2),
          rejection_allowance_cap: liveMemberPayout.rejectionAllowanceCap,
          stipend_eligible_rejected: liveMemberPayout.stipendEligibleRejected,
          uncapped_excess_rejected: liveMemberPayout.uncappedExcessRejected,
          stipend_rate_per_unit: liveMemberPayout.stipendRatePerUnit.toFixed(2),
          rejected_stipend_pay: liveMemberPayout.rejectedStipendPay.toFixed(2),
          total_payable_now: liveMemberPayout.totalPayableNow.toFixed(2),
          rejected_material_loss: liveMemberPayout.rejectedMaterialLoss.toFixed(2),
          total_rejection_impact: liveMemberPayout.totalRejectionImpact.toFixed(2),
        },
      };
      return buildQualityMemberReadAloud(liveItem, unitLabel, locale);
    }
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
  }, [activeMember, activeMemberDraft, liveMemberPayout, locale, memberQuality, tx, unitLabel]);

  usePageReadAloud(memberVerdictSentence);

  const effectiveOffline = simulatedOffline || !browserOnline;

  const updateActiveMemberDraft = (patch: Partial<MemberInspectionDraft>) => {
    if (!selectedOrder || !activeMember || !activeMemberDraft) return;
    setFeedback(null);
    const key = draftKey(selectedOrder.id, selectedStage, activeMember.member_id);
    setMemberDrafts((prev) => ({
      ...prev,
      [key]: {
        ...(prev[key] ?? activeMemberDraft),
        ...patch,
      },
    }));
  };

  const adjustMemberCounter = (
    field: "gradeAQty" | "reworkQty" | "rejectedQty",
    delta: number
  ) => {
    if (!activeMember || !activeMemberDraft) return;
    const assigned = activeMember.assigned_qty;
    const otherSum =
      (field === "gradeAQty" ? 0 : activeMemberDraft.gradeAQty) +
      (field === "reworkQty" ? 0 : activeMemberDraft.reworkQty) +
      (field === "rejectedQty" ? 0 : activeMemberDraft.rejectedQty);
    const maxForField = Math.max(0, assigned - otherSum);
    const nextVal = Math.min(maxForField, Math.max(0, activeMemberDraft[field] + delta));
    updateActiveMemberDraft({ [field]: nextVal });
  };

  const handleSetMemberCounter = (
    field: "gradeAQty" | "reworkQty" | "rejectedQty",
    rawVal: number
  ) => {
    if (!activeMember || !activeMemberDraft) return;
    const assigned = activeMember.assigned_qty;
    const otherSum =
      (field === "gradeAQty" ? 0 : activeMemberDraft.gradeAQty) +
      (field === "reworkQty" ? 0 : activeMemberDraft.reworkQty) +
      (field === "rejectedQty" ? 0 : activeMemberDraft.rejectedQty);
    const maxForField = Math.max(0, assigned - otherSum);
    const parsed = Number.isFinite(rawVal) ? Math.max(0, Math.floor(rawVal)) : 0;
    updateActiveMemberDraft({ [field]: Math.min(maxForField, parsed) });
  };

  const handleFillRemainingGradeA = () => {
    if (!activeMember || !activeMemberDraft) return;
    const usedNonAccepted = activeMemberDraft.reworkQty + activeMemberDraft.rejectedQty;
    const nextGradeA = Math.max(0, activeMember.assigned_qty - usedNonAccepted);
    updateActiveMemberDraft({ gradeAQty: nextGradeA });
  };

  const handleToggleChecklistItem = (checkId: string, passed: boolean) => {
    if (!activeMemberDraft) return;
    updateActiveMemberDraft({
      checklist: activeMemberDraft.checklist.map((item) =>
        item.id === checkId ? { ...item, passed } : item
      ),
    });
  };

  const handleMarkAllRequiredPassed = () => {
    if (!activeMemberDraft) return;
    updateActiveMemberDraft({
      checklist: activeMemberDraft.checklist.map((item) =>
        item.required ? { ...item, passed: true } : item
      ),
    });
  };

  useEffect(() => {
    if (!selectedOrderId) return;
    let active = true;
    apiClient
      .listQualityChecks(selectedOrderId, { role, locale })
      .then((res) => {
        if (!active) return;
        setReworkRecords(res.reworkRecords ?? []);
        if (res.readiness) {
          setReadinessByOrder((prev) => ({
            ...prev,
            [selectedOrderId]: res.readiness,
          }));
        }
      })
      .catch(() => {
        if (active) setReworkRecords([]);
      });
    return () => {
      active = false;
    };
  }, [locale, role, selectedOrderId]);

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
        .getOrderMemberQuality(selectedOrder.id, STAGE_BACKEND_MAP[selectedStage], {
          role,
          locale,
        })
        .catch(() => null);
      if (mqRes) {
        setMemberQuality(mqRes);
      }
      setFeedback({
        kind: updated.readiness?.dispatch_ready ? "passed" : "blocked",
        text:
          locale === "mr"
            ? `${pendingUnits} दुरुस्त नग पुन्हा तपासून मंजूर केले.`
            : locale === "hi"
            ? `${pendingUnits} सुधारित नग पुनः जांच में पास किए गए।`
            : locale === "kn"
            ? `${pendingUnits} ಸರಿಪಡಿಸಿದ ಘಟಕಗಳ ಮರು-ಪರಿಶೀಲನೆಯನ್ನು ಪಾಸ್ ಮಾಡಲಾಗಿದೆ.`
            : `Passed follow-up check for ${pendingUnits} reworked units.`,
      });
    } catch (err) {
      setFeedback({
        kind: "error",
        text: err instanceof Error ? err.message : copy.overAllocatedError,
      });
    } finally {
      setResolvingReworkId(null);
    }
  };
  const toggleDefectTag = (tagId: string, defaultSeverity: DefectSeverity) => {
    if (!activeMemberDraft) return;
    const exists = activeMemberDraft.defectTags.includes(tagId);
    const nextTags = exists
      ? activeMemberDraft.defectTags.filter((id) => id !== tagId)
      : [...activeMemberDraft.defectTags, tagId];
    updateActiveMemberDraft({
      defectTags: nextTags,
      severity: !exists ? defaultSeverity : activeMemberDraft.severity,
    });
  };

  const handleSpeakVerdict = () => {
    if (speaking) {
      stop();
      return;
    }
    if (memberVerdictSentence) {
      void speak(memberVerdictSentence, "quality-card");
    }
  };

  const handleSaveMemberInspection = async () => {
    if (!selectedOrder || !activeMember || !activeMemberDraft) return;
    const totalEntered =
      activeMemberDraft.gradeAQty +
      activeMemberDraft.reworkQty +
      activeMemberDraft.rejectedQty;
    if (totalEntered > activeMember.assigned_qty) {
      setFeedback({ kind: "error", text: copy.invalidBatchMsg });
      return;
    }

    const stageStr = STAGE_BACKEND_MAP[selectedStage];
    const payload = {
      stage: stageStr,
      grade_a_qty: activeMemberDraft.gradeAQty,
      rework_qty: activeMemberDraft.reworkQty,
      rejected_qty: activeMemberDraft.rejectedQty,
      checklist_results: activeMemberDraft.checklist,
      defect_tags: activeMemberDraft.defectTags,
      severity: activeMemberDraft.severity,
      notes: activeMemberDraft.notes.trim(),
      inspector_name: inspectorDisplayName,
    };
    const idempotencyKey = buildIdempotencyKey(
      "work_log",
      `/api/quality/${selectedOrder.id}/member/${activeMember.member_id}`,
      payload
    );

    const recordHistory = (queuedOffline: boolean, gatePassed: boolean) => {
      setHistory((prev) => [
        {
          id: idempotencyKey,
          orderTitle: tx(selectedOrder.title),
          memberName: activeMember.member_name,
          stage: selectedStage,
          accepted: activeMemberDraft.gradeAQty,
          rework: activeMemberDraft.reworkQty,
          rejected: activeMemberDraft.rejectedQty,
          gatePassed,
          defectTags: activeMemberDraft.defectTags,
          queuedOffline,
          inspectorName: inspectorDisplayName,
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
          endpoint: `/api/quality/${selectedOrder.id}/member/${activeMember.member_id}`,
          method: "PUT",
          payload,
          idempotencyKey,
        });
        recordHistory(true, activeMemberDraft.reworkQty === 0);
        setFeedback({ kind: "offline", text: copy.savedOfflineMsg });
        return;
      }

      try {
        const updated = await apiClient.updateMemberQuality(
          selectedOrder.id,
          activeMember.member_id,
          payload,
          { role, locale }
        );
        setMemberQuality(updated);
        const key = draftKey(selectedOrder.id, selectedStage, activeMember.member_id);
        const freshMember = updated.member_inspections.find(
          (m) => m.member_id === activeMember.member_id
        );
        if (freshMember) {
          setMemberDrafts((prev) => ({
            ...prev,
            [key]: buildDraftFromMember(freshMember),
          }));
        }
        const refreshedReadiness = await apiClient
          .getOrderReadiness(selectedOrder.id, { role, locale })
          .catch(() => null);
        if (refreshedReadiness) {
          setReadinessByOrder((prev) => ({
            ...prev,
            [selectedOrder.id]: refreshedReadiness,
          }));
        }
        setOrders((prev) =>
          prev.map((o) =>
            o.id === selectedOrder.id
              ? {
                  ...o,
                  qualityPassed: updated.quality_passed,
                  status: updated.quality_passed
                    ? o.buyerPaid && o.quorumApproved
                      ? "ready_for_dispatch"
                      : "quality_review"
                    : o.status,
                }
              : o
          )
        );
        recordHistory(false, updated.quality_passed);
        setFeedback({
          kind: updated.quality_passed ? "passed" : "blocked",
          text: mCopy.memberSavedOnline(activeMember.member_name),
        });
      } catch (err) {
        if (!isOfflineOrTransientError(err)) {
          setFeedback({
            kind: "error",
            text:
              err instanceof Error && err.message
                ? err.message
                : copy.invalidBatchMsg,
          });
          return;
        }
        await enqueueOfflineItem({
          actionType: "work_log",
          endpoint: `/api/quality/${selectedOrder.id}/member/${activeMember.member_id}`,
          method: "PUT",
          payload,
          idempotencyKey,
        });
        recordHistory(true, false);
        setFeedback({ kind: "offline", text: copy.savedOfflineMsg });
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (orders.length === 0) {
    return (
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
        <section className="space-y-1.5">
          <h1 className="text-2xl font-bold tracking-tight text-ink-plum sm:text-3xl">
            {copy.title}
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-ink-body">
            {copy.subtitle}
          </p>
        </section>
        <Card className="border-border-warm bg-surface-ivory shadow-none">
          <CardHeader>
            <CardTitle className="font-sans text-lg font-bold text-ink-plum">
              {locale === "mr"
                ? "तपासणीसाठी अद्याप कोणतीही ऑर्डर नाही"
                : locale === "hi"
                ? "जांच के लिए अभी कोई ऑर्डर नहीं है"
                : locale === "kn"
                ? "ತಪಾಸಣೆಗೆ ಇನ್ನೂ ಯಾವುದೇ ಆರ್ಡರ್‌ಗಳು ಲಭ್ಯವಿಲ್ಲ"
                : "No orders available for inspection yet"}
            </CardTitle>
            <CardDescription className="text-ink-body">
              {locale === "mr"
                ? "ऑर्डर्स तयार झाल्यानंतर येथे सदस्यनिहाय गुणवत्ता तपासणी करता येईल."
                : locale === "hi"
                ? "ऑर्डर बनने के बाद यहां सदस्य-वार गुणवत्ता जांच की जा सकेगी।"
                : locale === "kn"
                ? "ಆರ್ಡರ್ ರಚಿಸಿ ನಿಯೋಜಿಸಿದ ನಂತರ, ಸದಸ್ಯ-ವಾರು ಗುಣಮಟ್ಟ ತಪಾಸಣೆಗಳು ಇಲ್ಲಿ ಕಾಣಿಸುತ್ತವೆ."
                : "Once an order is created and assigned, member-wise quality checks appear here."}
            </CardDescription>
          </CardHeader>
        </Card>
      </div>
    );
  }

  const gateReady = memberQuality
    ? memberQuality.quality_passed
    : overallEvaluation.dispatchReady;
  const overall = memberQuality?.overall_summary;

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      {/* Header */}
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
          <p className="max-w-2xl text-sm leading-relaxed text-ink-body">
            {copy.subtitle}
          </p>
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
                  profileCopy.specialtyLabels[key]?.title ??
                  formatSkillOrSpecialtyDisplay(sp);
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

      {/* Dispatch & Payout Gate Status Banner */}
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

      {/* Editorial 3-Tier Quality Rules (Pure Quality Focus) */}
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
            className="min-h-11 rounded-full sm:min-h-8"
          >
            {locale === "mr"
              ? "पुन्हा प्रयत्न करा"
              : locale === "hi"
              ? "पुनः प्रयास करें"
              : locale === "kn"
              ? "ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ"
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
                  setActiveMemberTab("overall");
                  setFeedback(null);
                  setReworkSmsNotice(null);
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
                    : locale === "kn"
                    ? "ಆರ್ಡರ್ ಆಯ್ಕೆಮಾಡಿ"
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
                const active = selectedStage === stage;
                return (
                  <button
                    key={stage}
                    type="button"
                    onClick={() => {
                      setSelectedStage(stage);
                      setFeedback(null);
                    }}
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
                ? "ಸರಿಪಡಿಸುವಿಕೆ ಅಗತ್ಯವಿದೆ — ಮರು-ಪರಿಶೀಲನೆಗೆ ಕಾಯುತ್ತಿದೆ"
                : "Needs Fix — Waiting Re-Check"}
            </CardTitle>
            <CardDescription className="text-xs text-[#8C531E]">
              {locale === "mr"
                ? "दुरुस्ती पूर्ण झाल्यावर पुन्हा तपासून मंजूर करा म्हणजे डिस्पॅच तयार होईल."
                : locale === "hi"
                ? "सुधार पूरा होने पर पुनः जांच कर पास करें ताकि डिस्पैच तैयार हो सके।"
                : locale === "kn"
                ? "ರವಾನೆ ಸಿದ್ಧತೆಯನ್ನು ಅನ್‌ಲಾಕ್ ಮಾಡಲು ಸರಿಪಡಿಸಿದ ಘಟಕಗಳು ದುರಸ್ತಿಯಾದ ನಂತರ ಅನುಸರಣಾ ತಪಾಸಣೆಯನ್ನು ಪಾಸ್ ಮಾಡಿ."
                : "Pass follow-up inspection once reworked units are fixed to unlock dispatch readiness."}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {reworkRecords
              .filter(
                (rw) =>
                  !rw.recheckPassed && rw.reworkQuantity - rw.resolvedQuantity > 0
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
                          ? "ದುರಸ್ತಿ ಪರಿಶೀಲನೆ ಪಾಸ್ ಮಾಡಿ"
                          : "Pass Fix Check"}
                      </span>
                    </Button>
                  </div>
                );
              })}
          </CardContent>
        </Card>
      )}

      {/* Dynamic Member Inspection Tab Strip */}
      <div
        role="tablist"
        aria-label="Member Inspection Tabs"
        data-testid="quality-member-tablist"
        className="flex flex-nowrap items-center gap-2 overflow-x-auto rounded-2xl border border-border-warm bg-surface-ivory p-2 md:flex-wrap md:overflow-visible"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeMemberTab === "overall"}
          data-testid="quality-tab-overall"
          onClick={() => {
            setActiveMemberTab("overall");
            setFeedback(null);
          }}
          className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold whitespace-nowrap transition-colors md:min-h-10 ${
            activeMemberTab === "overall"
              ? "bg-accent-terracotta text-white shadow-xs"
              : "bg-canvas-peach/50 text-ink-plum hover:bg-canvas-peach"
          }`}
        >
          <span>{mCopy.overallSummaryTab}</span>
          {overall && (
            <span className="rounded-full bg-black/15 px-2 py-0.5 font-mono text-[11px]">
              {overall.total_grade_a}/{overall.total_assigned}
            </span>
          )}
        </button>

        {linkedMembers.map((member) => {
          const isSelected = activeMemberTab === member.member_id;
          return (
            <button
              key={member.member_id}
              type="button"
              role="tab"
              aria-selected={isSelected}
              data-testid={`quality-tab-${member.member_id}`}
              onClick={() => {
                setActiveMemberTab(member.member_id);
                setFeedback(null);
                setReworkSmsNotice(null);
              }}
              className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition-colors md:min-h-10 ${
                isSelected
                  ? "bg-ink-plum text-white shadow-xs"
                  : "bg-canvas-peach/50 text-ink-plum hover:bg-canvas-peach"
              }`}
            >
              <span>{member.member_name}</span>
              <span
                className={`rounded-full px-2 py-0.5 font-mono text-[11px] ${
                  isSelected
                    ? "bg-white/20 text-white"
                    : member.rework_qty > 0
                    ? "bg-[#FBF2DB] text-[#7D510D]"
                    : member.grade_a_qty >= member.assigned_qty && member.assigned_qty > 0
                    ? "bg-[#E6EFE4] text-[#244D32]"
                    : "bg-surface-ivory text-ink-plum"
                }`}
              >
                {member.grade_a_qty}/{member.assigned_qty}
              </span>
            </button>
          );
        })}
      </div>

      {/* Empty Linked Members State */}
      {linkedMembers.length === 0 ? (
        <Card
          data-testid="empty-linked-members-card"
          className="rounded-2xl border-border-warm bg-surface-ivory shadow-none"
        >
          <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
            <Users className="size-10 text-accent-terracotta" />
            <div className="space-y-1">
              <h2 className="text-lg font-bold text-ink-plum">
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
      ) : activeMemberTab === "overall" && overall && memberQuality ? (
        /* ================= OVERALL SUMMARY TAB (Pure Quality Totals View) ================= */
        <div data-testid="quality-overall-summary" className="space-y-5">
          {/* 5 Pure-Quality KPI Cards */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            <div className="min-w-0 rounded-2xl border border-border-warm bg-surface-ivory p-4">
              <p className="text-xs text-muted-foreground">{mCopy.totalAssignedLabel}</p>
              <p className="mt-1 font-mono text-2xl font-bold text-ink-plum tabular-nums">
                {overall.total_assigned}
              </p>
              <p className="text-[11px] text-muted-foreground">{unitLabel}</p>
            </div>
            <div className="min-w-0 rounded-2xl border border-[#BDD3B9] bg-[#E6EFE4]/70 p-4">
              <p className="text-xs font-semibold text-[#244D32]">{mCopy.gradeAAcceptedLabel}</p>
              <p className="mt-1 font-mono text-2xl font-bold text-[#244D32] tabular-nums">
                {overall.total_grade_a}
              </p>
              <p className="text-[11px] text-[#244D32]">{unitLabel}</p>
            </div>
            <div className="min-w-0 rounded-2xl border border-[#E2C98A] bg-[#FBF2DB]/80 p-4">
              <p className="text-xs font-semibold text-[#7D510D]">{mCopy.reworkHeldLabel}</p>
              <p className="mt-1 font-mono text-2xl font-bold text-[#7D510D] tabular-nums">
                {overall.total_rework}
              </p>
              <p className="text-[11px] text-[#7D510D]">{unitLabel}</p>
            </div>
            <div className="min-w-0 rounded-2xl border border-destructive/35 bg-[#F9EBEC] p-4">
              <p className="text-xs font-semibold text-[#8E1E1B]">{mCopy.rejectedLabel}</p>
              <p className="mt-1 font-mono text-2xl font-bold text-[#8E1E1B] tabular-nums">
                {overall.total_rejected}
              </p>
              <p className="text-[11px] text-[#8E1E1B]">
                {mCopy.rejectionRateLabel}:{" "}
                {overall.rejection_rate_percent ?? overall.rejection_rate_pct ?? "0.0"}%
              </p>
            </div>
            <div className="col-span-2 min-w-0 rounded-2xl border border-accent-terracotta/40 bg-canvas-peach/70 p-4 sm:col-span-1">
              <p className="text-xs font-semibold text-ink-plum">{mCopy.batchQualityPassLabel}</p>
              <p
                data-testid="overall-batch-pass-pct"
                className="mt-1 font-mono text-2xl font-bold text-accent-terracotta tabular-nums"
              >
                {overall.batch_quality_pass_pct ??
                  (overall.total_assigned > 0
                    ? ((overall.total_grade_a / overall.total_assigned) * 100).toFixed(1)
                    : "0.0")}
                %
              </p>
              <p className="text-[11px] text-ink-body">
                {overall.total_grade_a}/{overall.total_assigned} {unitLabel}
              </p>
            </div>
          </div>

          {/* Member-Wise Inspection Rollup Table (Zero Rupees) */}
          <Card className="rounded-2xl border-border-warm bg-surface-ivory shadow-none">
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle className="text-lg font-bold text-ink-plum">
                  {mCopy.rollupTitle}
                </CardTitle>
                <Badge
                  variant="outline"
                  data-testid="quality-rejection-rate-badge"
                  className={
                    overall.total_rejected > 0
                      ? "border-[#E5A9A6] bg-[#FDECEC] text-[#8E1E1B]"
                      : "border-[#BDD3B9] bg-[#E6EFE4] text-[#244D32]"
                  }
                >
                  {mCopy.rejectionRateLabel}:{" "}
                  {overall.rejection_rate_percent ?? overall.rejection_rate_pct ?? "0.0"}%
                </Badge>
              </div>
              <CardDescription className="text-xs text-ink-body">
                {mCopy.qcRollupSubtitle}
              </CardDescription>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full min-w-[640px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-border-warm text-muted-foreground">
                    <th className="py-2.5 pr-3 font-semibold">{mCopy.memberCol}</th>
                    <th className="py-2.5 pr-3 font-semibold">{mCopy.taskCol}</th>
                    <th className="py-2.5 pr-3 text-right font-semibold">{mCopy.assignedCol}</th>
                    <th className="py-2.5 pr-3 text-right font-semibold text-[#244D32]">{mCopy.gradeACol}</th>
                    <th className="py-2.5 pr-3 text-right font-semibold text-[#7D510D]">{mCopy.reworkCol}</th>
                    <th className="py-2.5 pr-3 text-right font-semibold text-[#8E1E1B]">{mCopy.rejectedCol}</th>
                    <th className="py-2.5 pr-3 text-center font-semibold">{mCopy.statusCol}</th>
                    <th className="py-2.5 text-right font-semibold">{mCopy.actionCol}</th>
                  </tr>
                </thead>
                <tbody>
                  {overall.member_rows.map((row) => {
                    const rowStatus =
                      row.status ??
                      (row.rework_qty > 0
                        ? "needs_rework"
                        : row.uninspected_qty === 0 && row.grade_a_qty > 0
                        ? "passed"
                        : "pending");
                    return (
                      <tr
                        key={row.member_id}
                        data-testid={`rollup-row-${row.member_id}`}
                        className="border-b border-border-warm/60"
                      >
                        <td className="py-3 pr-3 font-semibold text-ink-plum">{row.member_name}</td>
                        <td className="py-3 pr-3 text-ink-body">{tx(row.task_name)}</td>
                        <td className="py-3 pr-3 text-right font-mono tabular-nums">
                          {row.assigned_qty}
                        </td>
                        <td className="py-3 pr-3 text-right font-mono font-semibold text-[#244D32] tabular-nums">
                          {row.grade_a_qty}
                        </td>
                        <td className="py-3 pr-3 text-right font-mono font-semibold text-[#7D510D] tabular-nums">
                          {row.rework_qty}
                        </td>
                        <td className="py-3 pr-3 text-right font-mono font-semibold text-[#8E1E1B] tabular-nums">
                          {row.rejected_qty}
                        </td>
                        <td className="py-3 pr-3 text-center">
                          <Badge
                            variant="outline"
                            className={
                              rowStatus === "passed"
                                ? "border-[#BDD3B9] bg-[#E6EFE4] text-[10px] font-semibold text-[#244D32]"
                                : rowStatus === "needs_rework"
                                ? "border-[#E2C98A] bg-[#FBF2DB] text-[10px] font-semibold text-[#7D510D]"
                                : "border-border-warm bg-canvas-peach/50 text-[10px] font-semibold text-ink-plum"
                            }
                          >
                            {rowStatus === "passed"
                              ? mCopy.statusPassed
                              : rowStatus === "needs_rework"
                              ? mCopy.statusNeedsRework
                              : mCopy.statusPending}
                          </Badge>
                        </td>
                        <td className="py-3 text-right">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setActiveMemberTab(row.member_id)}
                            data-testid={`inspect-member-btn-${row.member_id}`}
                            className="min-h-11 rounded-full border-border-warm bg-canvas-peach/60 px-3.5 text-xs font-semibold text-ink-plum hover:bg-canvas-peach md:h-8 md:min-h-0 md:px-3"
                          >
                            {mCopy.inspectBtn}
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="bg-canvas-peach/45 font-bold text-ink-plum">
                    <td className="py-3 pr-3" colSpan={2}>
                      {mCopy.totalsRowLabel}
                    </td>
                    <td className="py-3 pr-3 text-right font-mono tabular-nums">
                      {overall.total_assigned}
                    </td>
                    <td className="py-3 pr-3 text-right font-mono text-[#244D32] tabular-nums">
                      {overall.total_grade_a}
                    </td>
                    <td className="py-3 pr-3 text-right font-mono text-[#7D510D] tabular-nums">
                      {overall.total_rework}
                    </td>
                    <td className="py-3 pr-3 text-right font-mono text-[#8E1E1B] tabular-nums">
                      {overall.total_rejected}
                    </td>
                    <td className="py-3 pr-3 text-center font-mono text-accent-terracotta tabular-nums">
                      {overall.batch_quality_pass_pct ?? "0.0"}%
                    </td>
                    <td />
                  </tr>
                </tfoot>
              </table>
            </CardContent>
          </Card>
        </div>
      ) : activeMember && activeMemberDraft && liveMemberPayout ? (
        /* ================= INDIVIDUAL MEMBER INSPECTION TAB ================= */
        <div
          data-testid={`member-inspection-panel-${activeMember.member_id}`}
          className="grid gap-6 lg:grid-cols-12"
        >
          {/* Left: Member Context, Checklist & Highlighted 3-Tier Unit Counters */}
          <div className="min-w-0 space-y-5 lg:col-span-7">
            {/* Member Context Header */}
            <Card className="rounded-2xl border-border-warm bg-gradient-to-br from-[#FFFDF9] to-[#F7ECDD] shadow-none">
              <CardContent className="flex flex-wrap items-center justify-between gap-3 py-4">
                <div className="min-w-0 flex-1">
                  <h2 className="text-lg font-bold text-ink-plum">
                    {activeMember.member_name}
                  </h2>
                  <p className="text-xs text-ink-body">
                    {mCopy.taskLabel}: <span className="font-semibold">{tx(activeMember.task_name)}</span>{" "}
                    · {mCopy.assignedQtyLabel}:{" "}
                    <span className="font-mono font-bold text-ink-plum">
                      {activeMember.assigned_qty} {unitLabel}
                    </span>
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge
                    variant="outline"
                    className="h-auto border-[#E5A9A6] bg-[#FDECEC] py-0.5 text-left font-mono text-xs font-semibold whitespace-normal text-[#8E1E1B]"
                  >
                    {mCopy.qcRejectedBadge(liveMemberPayout.rejectionAllowanceCap)}
                  </Badge>
                </div>
              </CardContent>
            </Card>

            {/* Per-Order Checklist */}
            <Card className="rounded-2xl border-border-warm bg-surface-ivory shadow-none">
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-lg font-bold text-ink-plum">
                    {copy.checklistTitle}
                  </CardTitle>
                  <CardDescription className="text-xs text-ink-body">
                    {copy.checklistSubtitle} (
                    {activeMemberDraft.checklist.filter((c) => c.required && c.passed === true).length}/
                    {activeMemberDraft.checklist.filter((c) => c.required).length}{" "}
                    {copy.requiredLabel})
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

              <CardContent className="space-y-3">
                {activeMemberDraft.checklist.map((item) => {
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
                          {item.required && (
                            <Badge
                              variant="outline"
                              className="border-border-warm bg-surface-ivory text-[10px] text-ink-body"
                            >
                              {copy.requiredLabel}
                            </Badge>
                          )}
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
              </CardContent>
            </Card>

            {/* Highlighted 3-Tier Unit Counters */}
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
                  onClick={handleFillRemainingGradeA}
                  data-testid="fill-remaining-btn"
                  className="min-h-11 rounded-full border-border-warm bg-canvas-peach/60 text-xs font-semibold text-ink-plum hover:bg-canvas-peach sm:h-9 sm:min-h-0"
                >
                  {copy.fillRemainingAccepted}
                </Button>
              </CardHeader>

              <CardContent className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-3">
                  {(
                    [
                      {
                        field: "gradeAQty" as const,
                        testSuffix: "accepted",
                        title: mCopy.gradeATitle,
                        policyBadge: mCopy.qcGradeABadge,
                        subText: mCopy.qcGradeASub,
                        value: activeMemberDraft.gradeAQty,
                        boxClass: "border-2 border-[#7EB889] bg-[#E6EFE4]/75",
                        badgeClass: "bg-[#244D32] text-white",
                        textClass: "text-[#244D32]",
                      },
                      {
                        field: "reworkQty" as const,
                        testSuffix: "rework",
                        title: mCopy.reworkTitle,
                        policyBadge: mCopy.qcReworkBadge,
                        subText: mCopy.qcReworkSub,
                        value: activeMemberDraft.reworkQty,
                        boxClass: "border-2 border-[#E2C98A] bg-[#FBF2DB]/85",
                        badgeClass: "bg-[#C9861F] text-white",
                        textClass: "text-[#7D510D]",
                      },
                      {
                        field: "rejectedQty" as const,
                        testSuffix: "rejected",
                        title: mCopy.rejectedTitle,
                        policyBadge: mCopy.qcRejectedBadge(
                          liveMemberPayout.rejectionAllowanceCap
                        ),
                        subText: mCopy.qcRejectedSub(
                          liveMemberPayout.rejectionAllowanceCap
                        ),
                        value: activeMemberDraft.rejectedQty,
                        boxClass: "border-2 border-[#E5A9A6] bg-[#FDECEC]/85",
                        badgeClass: "bg-[#8E1E1B] text-white",
                        textClass: "text-[#8E1E1B]",
                      },
                    ] as const
                  ).map((tier) => {
                    const totalChecked =
                      activeMemberDraft.gradeAQty +
                      activeMemberDraft.reworkQty +
                      activeMemberDraft.rejectedQty;
                    const atCap = totalChecked >= activeMember.assigned_qty;

                    return (
                      <div
                        key={tier.field}
                        className={`flex flex-col justify-between space-y-3 rounded-2xl p-3.5 ${tier.boxClass}`}
                      >
                        <div className="space-y-1.5">
                          <Badge className={`h-auto rounded-full px-2.5 py-0.5 text-left text-[10px] font-bold whitespace-normal ${tier.badgeClass}`}>
                            {tier.policyBadge}
                          </Badge>
                          <p className={`text-xs font-bold ${tier.textClass}`}>
                            {tier.title}
                          </p>
                          <p className="text-[11px] leading-snug text-ink-body">
                            {tier.subText}
                          </p>
                        </div>

                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <input
                              type="number"
                              min={0}
                              max={activeMember.assigned_qty}
                              aria-label={tier.title}
                              data-testid={`counter-input-${tier.testSuffix}`}
                              value={tier.value}
                              onChange={(e) =>
                                handleSetMemberCounter(
                                  tier.field,
                                  Number.parseInt(e.target.value, 10)
                                )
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
                              onClick={() => adjustMemberCounter(tier.field, -10)}
                              className="min-h-11 rounded-lg border-border-warm bg-surface-ivory px-1 text-xs font-semibold text-ink-plum lg:h-9 lg:min-h-0"
                            >
                              -10
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={tier.value <= 0}
                              onClick={() => adjustMemberCounter(tier.field, -1)}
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
                              onClick={() => adjustMemberCounter(tier.field, 1)}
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
                              onClick={() => adjustMemberCounter(tier.field, 10)}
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

                {/* Cap Overflow Warning (Units Only) */}
                {liveMemberPayout.uncappedExcessRejected > 0 && (
                  <div
                    role="alert"
                    data-testid="rejection-cap-warning"
                    className="flex items-start gap-2 rounded-xl border border-[#E5A9A6] bg-[#FDECEC] p-3 text-xs font-semibold text-[#8E1E1B]"
                  >
                    <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                    <span>
                      {mCopy.qcRejectedSub(liveMemberPayout.rejectionAllowanceCap)} (
                      +{liveMemberPayout.uncappedExcessRejected} {unitLabel})
                    </span>
                  </div>
                )}

                {/* Pure Quality Unit Reconciliation Bar (Zero Rupees) */}
                <div
                  data-testid="reconciliation-summary"
                  className="space-y-1.5 rounded-2xl border border-border-warm bg-canvas-peach/55 p-4 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold tracking-wide text-ink-plum uppercase">
                      {mCopy.qcUnitsFormulaTitle}
                    </span>
                    {liveMemberPayout.uninspectedQty > 0 && (
                      <Badge variant="outline" className="border-[#E2C98A] bg-[#FBF2DB] text-[11px] text-[#7D510D]">
                        {mCopy.remainingUninspected(liveMemberPayout.uninspectedQty, unitLabel)}
                      </Badge>
                    )}
                  </div>
                  <p className="text-sm font-semibold text-ink-plum">
                    {mCopy.qcUnitsFormulaLine(
                      liveMemberPayout.gradeAQty +
                        liveMemberPayout.reworkQty +
                        liveMemberPayout.rejectedQty,
                      liveMemberPayout.assignedQty,
                      liveMemberPayout.uninspectedQty,
                      unitLabel
                    )}
                  </p>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <ProgressMetric
                    label={`${copy.acceptedLabel} (${liveMemberPayout.gradeAQty}/${liveMemberPayout.assignedQty})`}
                    percent={
                      liveMemberPayout.assignedQty > 0
                        ? Math.round((liveMemberPayout.gradeAQty / liveMemberPayout.assignedQty) * 100)
                        : 0
                    }
                    tone="plum"
                  />
                  <ProgressMetric
                    label={`${
                      locale === "mr"
                        ? "तपासलेली बॅच"
                        : locale === "hi"
                        ? "जांचा गया बैच"
                        : locale === "kn"
                        ? "ನಿಯೋಜಿತ ತಪಾಸಣೆ"
                        : "Assigned Checked"
                    } (${liveMemberPayout.assignedQty - liveMemberPayout.uninspectedQty}/${
                      liveMemberPayout.assignedQty
                    })`}
                    percent={
                      liveMemberPayout.assignedQty > 0
                        ? Math.round(
                            ((liveMemberPayout.assignedQty - liveMemberPayout.uninspectedQty) /
                              liveMemberPayout.assignedQty) *
                              100
                          )
                        : 0
                    }
                    tone="terra"
                  />
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Right: Per-Member Defect Tags, Plain Notes, TTS & Save */}
          <div className="min-w-0 space-y-5 lg:col-span-5">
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
                    const selected = activeMemberDraft.defectTags.includes(tag.id);
                    return (
                      <button
                        key={tag.id}
                        type="button"
                        onClick={() => toggleDefectTag(tag.id, tag.defaultSeverity)}
                        aria-pressed={selected}
                        data-testid={`defect-tag-${tag.id}`}
                        className={`min-h-11 rounded-full border px-3.5 py-1.5 text-left text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum sm:min-h-10 ${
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
                    {(["minor", "major", "critical"] as DefectSeverity[]).map((sev) => {
                      const active = activeMemberDraft.severity === sev;
                      return (
                        <button
                          key={sev}
                          type="button"
                          onClick={() => updateActiveMemberDraft({ severity: sev })}
                          aria-pressed={active}
                          className={`min-h-11 rounded-xl border px-3 text-xs font-semibold transition-colors sm:min-h-10 ${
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
                    value={activeMemberDraft.notes}
                    onChange={(e) => updateActiveMemberDraft({ notes: e.target.value })}
                    placeholder={mCopy.notesForMemberPlaceholder(activeMember.member_name)}
                    className="w-full rounded-xl border border-border-warm bg-canvas-peach/40 px-3.5 py-2.5 text-sm text-ink-plum placeholder:text-muted-foreground focus:border-accent-terracotta focus:outline-none focus:ring-2 focus:ring-ink-plum/20"
                  />
                </div>

                {activeMemberDraft.reworkQty > 0 && (
                  <div
                    data-testid="quality-rework-sms-panel"
                    className="space-y-2 rounded-2xl border border-border-warm bg-[#FBF2DB]/65 p-4"
                  >
                    <Button
                      type="button"
                      variant="outline"
                      data-testid="send-rework-sms-btn"
                      onClick={async () => {
                        const tagLabels = activeMemberDraft.defectTags
                          .map(
                            (tagId) =>
                              DEFECT_CATEGORY_TAGS.find((t) => t.id === tagId)
                                ?.labels[locale] ?? tagId
                          )
                          .filter(Boolean);
                        const defectNote =
                          [tagLabels.join(", "), activeMemberDraft.notes.trim()]
                            .filter(Boolean)
                            .join(" — ") || activeMemberDraft.severity;
                        const phone =
                          activeMember.phone ||
                          resolveMemberPhone(
                            activeMember.member_id,
                            activeMember.member_name
                          );
                        const smsBody = buildReworkSmsText(
                          {
                            memberName: activeMember.member_name,
                            orderTitle: selectedOrder?.title
                              ? tx(selectedOrder.title)
                              : localizeOrderTitle("SHG Order", locale),
                            reworkQuantity: activeMemberDraft.reworkQty,
                            unitLabel: localizeUnitLabel(unitLabel, locale),
                            defectNote,
                          },
                          locale
                        );
                        await triggerSmsShare({ body: smsBody, phone });
                        setReworkSmsNotice(
                          smsCopy.smsReadyForRecipientToast(
                            activeMember.member_name,
                            phone
                          )
                        );
                        setTimeout(() => setReworkSmsNotice(null), 3200);
                      }}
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

                <Separator className="bg-border-warm" />

                {/* Read-Back Verdict */}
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
                    “{memberVerdictSentence}”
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
                  disabled={submitting}
                  onClick={() => void handleSaveMemberInspection()}
                  data-testid="submit-quality-btn"
                  className="min-h-12 h-auto w-full rounded-full bg-accent-terracotta py-2.5 whitespace-normal text-center text-sm font-semibold text-white hover:bg-ink-plum"
                >
                  <Send className="size-4" />
                  <span>
                    {submitting
                      ? copy.submittingLabel
                      : effectiveOffline
                      ? copy.submitOffline
                      : mCopy.saveForMemberBtn(activeMember.member_name)}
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
                            {entry.memberName} — {entry.orderTitle} ({copy.stages[entry.stage]})
                          </p>
                          <p className="text-muted-foreground">
                            {locale === "mr"
                              ? `मंजूर ${entry.accepted} • दुरुस्ती ${entry.rework} • नाकारलेले ${entry.rejected} • ${entry.timestamp}`
                              : locale === "hi"
                              ? `स्वीकृत ${entry.accepted} • सुधार ${entry.rework} • अस्वीकृत ${entry.rejected} • ${entry.timestamp}`
                              : locale === "kn"
                              ? `ಸ್ವೀಕೃತ ${entry.accepted} • ದುರಸ್ತಿ ಅಗತ್ಯ ${entry.rework} • ತಿರಸ್ಕೃತ ${entry.rejected} • ${entry.timestamp}`
                              : `Accepted ${entry.accepted} • Needs Fix ${entry.rework} • Rejected ${entry.rejected} • ${entry.timestamp}`}
                            {entry.inspectorName
                              ? ` • ${profileCopy.ordersIntegration.qcInspectorTag}: ${entry.inspectorName}`
                              : ""}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          {entry.queuedOffline && (
                            <Badge className="bg-[#C9861F] text-[11px] text-white">
                              {locale === "mr"
                                ? "ऑफलाइन रांगेत"
                                : locale === "hi"
                                ? "ऑफ़लाइन कतार"
                                : locale === "kn"
                                ? "ಆಫ್‌ಲೈನ್ ಸರತಿಯಲ್ಲಿದೆ"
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
                              : locale === "kn"
                              ? "ನಿರ್ಬಂಧಿಸಲಾಗಿದೆ"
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
      ) : null}
    </div>
  );
}
