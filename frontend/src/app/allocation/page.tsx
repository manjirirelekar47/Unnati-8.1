"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  History,
  MessageSquare,
  Package,
  SlidersHorizontal,
  UserCheck,
  UserX,
  Users,
} from "lucide-react";
import { OfflineQueueBanner } from "@/components/offline/OfflineQueueBanner";
import { MaterialAndCapacitySection } from "@/components/allocation/MaterialAndCapacitySection";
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
import { apiClient } from "@/lib/api";
import {
  COSTING_ALLOCATION_COPY,
  COSTING_EXTRA_COPY,
} from "@/lib/costing-allocation-i18n";
import {
  computeAllocationRecommendation,
  SEEDED_SHG_MEMBERS,
  type ShgMemberProfile,
} from "@/lib/engines";
import { useI18n } from "@/lib/i18n";
import { usePageReadAloud } from "@/lib/read-aloud-context";
import { buildAllocationReadAloudSummary } from "@/lib/read-aloud-summaries";
import { enqueueOfflineItem } from "@/lib/offline-queue";
import { useRole } from "@/lib/role-context";
import {
  analyzeMultiOrderCapacity,
  resolveSkillForOrder,
} from "@/lib/material-capacity";
import {
  buildTaskAssignmentSmsText,
  resolveMemberPhone,
  triggerSmsShare,
} from "@/lib/sms-share";
import {
  localizeOrderTitle,
  localizeUnitLabel,
  SMS_SHARE_COPY,
} from "@/lib/workspace-pages-i18n";
import {
  expandSkillAliases,
  formatSkillOrSpecialtyDisplay,
  getProfilePageCopy,
  PROFILE_SKILL_IDS,
  type ProfileSkillId,
} from "@/lib/profile-i18n";
import type { Order } from "@/types/api";

interface AuditEditEntry {
  id: string;
  timestamp: string;
  memberName: string;
  previousQty: number;
  newQty: number;
  reason: string;
}

type WorkspaceTab = "work_split" | "capacity" | "stock";
type TeamAuditSubTab = "availability" | "excluded" | "audit";

const ALLOCATION_TABS_COPY = {
  en: {
    workSplitTab: "Work Split & Tasks",
    capacityTab: "Capacity & Conflicts",
    stockTab: "Material Stock",
    unitsBadge: (alloc: number, req: number) => `${alloc}/${req} units`,
    conflictsBadge: (n: number) =>
      n > 0 ? `${n} conflict${n === 1 ? "" : "s"}` : "All Clear",
    lowStockBadge: (n: number) => `${n} low`,
    teamAuditTitle: "Team & Audit",
    teamAuditSubtitle: "Manage availability, blocked rules, and manual edits.",
    availabilitySubTab: "Availability",
    excludedSubTab: "Excluded",
    auditSubTab: "Audit Log",
    availabilityHint:
      "Toggle leave or availability status to recompute the fair split immediately.",
    availableBadge: "Available",
    onLeaveBadge: "On Leave",
    unitsRemaining: "units left",
  },
  mr: {
    workSplitTab: "काम वाटप व कार्ये",
    capacityTab: "क्षमता व ताण",
    stockTab: "कच्चा माल साठा",
    unitsBadge: (alloc: number, req: number) => `${alloc}/${req} नग`,
    conflictsBadge: (n: number) => (n > 0 ? `${n} ताण` : "सर्व ठीक"),
    lowStockBadge: (n: number) => `${n} कमी`,
    teamAuditTitle: "संघ व नोंदी",
    teamAuditSubtitle: "उपलब्धता, नियम आणि हाताने केलेले बदल तपासा.",
    availabilitySubTab: "उपलब्धता",
    excludedSubTab: "वगळलेले",
    auditSubTab: "बदल नोंद",
    availabilityHint:
      "रजा किंवा उपलब्धता बदलल्यास काम वाटप लगेच अद्ययावत होते.",
    availableBadge: "उपलब्ध",
    onLeaveBadge: "रजेवर",
    unitsRemaining: "नग शिल्लक",
  },
  hi: {
    workSplitTab: "काम बंटवारा और कार्य",
    capacityTab: "क्षमता और टकराव",
    stockTab: "कच्चा माल स्टॉक",
    unitsBadge: (alloc: number, req: number) => `${alloc}/${req} इकाई`,
    conflictsBadge: (n: number) => (n > 0 ? `${n} टकराव` : "सब ठीक"),
    lowStockBadge: (n: number) => `${n} कम`,
    teamAuditTitle: "टीम और ऑडिट",
    teamAuditSubtitle: "उपलब्धता, नियम और मैनुअल बदलाव देखें।",
    availabilitySubTab: "उपलब्धता",
    excludedSubTab: "बाहर रखे",
    auditSubTab: "ऑडिट लॉग",
    availabilityHint:
      "छुट्टी या उपलब्धता बदलते ही सही काम बंटवारा तुरंत अपडेट हो जाता है।",
    availableBadge: "उपलब्ध",
    onLeaveBadge: "छुट्टी पर",
    unitsRemaining: "इकाई शेष",
  },
  kn: {
    workSplitTab: "ಕೆಲಸ ಹಂಚಿಕೆ ಮತ್ತು ಕಾರ್ಯಗಳು",
    capacityTab: "ಸಾಮರ್ಥ್ಯ ಮತ್ತು ಘರ್ಷಣೆಗಳು",
    stockTab: "ಕಚ್ಚಾ ಸಾಮಗ್ರಿ ದಾಸ್ತಾನು",
    unitsBadge: (alloc: number, req: number) => `${alloc}/${req} ಘಟಕಗಳು`,
    conflictsBadge: (n: number) => (n > 0 ? `${n} ಘರ್ಷಣೆ` : "ಎಲ್ಲಾ ಸರಿ"),
    lowStockBadge: (n: number) => `${n} ಕಡಿಮೆ`,
    teamAuditTitle: "ತಂಡ ಮತ್ತು ಲೆಕ್ಕ ಪರಿಶೀಲನೆ",
    teamAuditSubtitle: "ಲಭ್ಯತೆ, ನಿರ್ಬಂಧಿತ ನಿಯಮಗಳು ಮತ್ತು ಕೈಯಾರೆ ಬದಲಾವಣೆಗಳನ್ನು ನಿರ್ವಹಿಸಿ.",
    availabilitySubTab: "ಲಭ್ಯತೆ",
    excludedSubTab: "ಹೊರಗಿಟ್ಟವರು",
    auditSubTab: "ತಿದ್ದುಪಡಿ ದಾಖಲೆ",
    availabilityHint:
      "ರಜೆ ಅಥವಾ ಲಭ್ಯತೆಯ ಸ್ಥಿತಿಯನ್ನು ಬದಲಾಯಿಸಿದ ತಕ್ಷಣ ನ್ಯಾಯಯುತ ಕೆಲಸ ಹಂಚಿಕೆ ಮರುಲೆಕ್ಕಾಚಾರವಾಗುತ್ತದೆ.",
    availableBadge: "ಲಭ್ಯವಿದೆ",
    onLeaveBadge: "ರಜೆಯಲ್ಲಿದ್ದಾರೆ",
    unitsRemaining: "ಘಟಕಗಳು ಬಾಕಿ",
  },
} as const;

const AVAILABLE_SKILLS = [
  "stitching",
  "cutting",
  "overlock",
  "finishing",
  "ironing",
  "packaging",
  "craft",
  "food_prep",
  ...PROFILE_SKILL_IDS,
];

function findPreferredAllocationOrder(orderList: Order[]): Order | undefined {
  return (
    orderList.find(
      (o) =>
        o.code === "ORD-2026-101" ||
        o.id === "10000000-0000-4000-8000-000000000101" ||
        /cotton tote/i.test(o.title)
    ) ?? orderList[0]
  );
}

export default function AllocationPage() {
  const { locale } = useI18n();
  const { role } = useRole();
  const copy = COSTING_ALLOCATION_COPY[locale].allocation;
  const extra = COSTING_EXTRA_COPY[locale];
  const profileCopy = useMemo(() => getProfilePageCopy(locale), [locale]);

  const [members, setMembers] = useState<ShgMemberProfile[]>(SEEDED_SHG_MEMBERS);
  const [orders, setOrders] = useState<Order[]>([]);
  const [selectedOrderId, setSelectedOrderId] = useState<string>("");
  const [requiredSkill, setRequiredSkill] = useState<string>("stitching");
  const [quantityRequired, setQuantityRequired] = useState<number>(100);
  const [dueDate, setDueDate] = useState<string>("2026-12-12");
  const [fairnessVsSpeed, setFairnessVsSpeed] = useState<number>(0.5);
  const [manualOverrides, setManualOverrides] = useState<Record<string, number>>({});
  const [auditLog, setAuditLog] = useState<AuditEditEntry[]>([]);
  const [simulatedOffline, setSimulatedOffline] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState<number>(0);
  const [approving, setApproving] = useState<boolean>(false);
  const [workspaceTab, setWorkspaceTab] = useState<WorkspaceTab>("work_split");
  const [teamSubTabOverride, setTeamSubTabOverride] = useState<TeamAuditSubTab | null>(null);
  const [materialCapacitySummary, setMaterialCapacitySummary] = useState<{
    conflictCount: number;
    lowStockCount: number;
  }>({ conflictCount: 0, lowStockCount: 0 });
  const initializedOrderRef = useRef<boolean>(false);

  useEffect(() => {
    let active = true;
    apiClient
      .listOrders({ role, locale })
      .then((fetchedOrders) => {
        if (!active) return;
        setLoadError(null);
        setOrders(fetchedOrders);
        if (fetchedOrders.length > 0 && !initializedOrderRef.current) {
          const chosen = findPreferredAllocationOrder(fetchedOrders);
          if (chosen) {
            initializedOrderRef.current = true;
            setSelectedOrderId(chosen.id);
            setRequiredSkill(resolveSkillForOrder(chosen));
            const qty = chosen.items.reduce((s, it) => s + it.quantity, 0);
            if (qty > 0) setQuantityRequired(qty);
            if (chosen.dueDate) setDueDate(chosen.dueDate.slice(0, 10));
          }
        }
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(
          err instanceof Error && err.message ? err.message : extra.allocationLoadError
        );
      });

    apiClient
      .listMembers({ role, locale })
      .then((fetched) => {
        if (!active || !Array.isArray(fetched) || fetched.length === 0) return;
        const mapped: ShgMemberProfile[] = fetched.map((m) => {
          const baseSkills = Array.isArray(m.skills) ? m.skills : [];
          const expandedSkills = expandSkillAliases(baseSkills);
          const proficiencyMap: Record<string, number> = {};
          if (Array.isArray(m.skillProfiles) && m.skillProfiles.length > 0) {
            for (const sp of m.skillProfiles) {
              const key = sp.name.trim().toLowerCase();
              const score = Number(sp.score) || 85;
              proficiencyMap[key] = score;
              for (const alias of expandSkillAliases([key])) {
                proficiencyMap[alias] = Math.max(proficiencyMap[alias] ?? 0, score);
              }
            }
          }
          const canonicalRole =
            m.role === "leader" || m.role === "checker" || m.role === "member"
              ? m.role
              : "member";
          const cap =
            typeof m.dailyHours === "number" && m.dailyHours > 0
              ? Math.max(10, Math.round(m.dailyHours * 10))
              : Number(m.availableCapacity) || 0;
          return {
            memberId: m.id,
            name: m.name,
            role: canonicalRole,
            doesProduction: m.doesProduction !== false,
            skills: expandedSkills.length > 0 ? expandedSkills : baseSkills,
            skillProficiency:
              Object.keys(proficiencyMap).length > 0 ? proficiencyMap : undefined,
            availableCapacity: cap,
            currentAssignedLoad: Number(m.currentAssignedLoad) || 0,
            dailyHours: typeof m.dailyHours === "number" ? m.dailyHours : undefined,
            isAvailable:
              typeof m.availableForOrders === "boolean"
                ? m.availableForOrders
                : Boolean(m.isAvailable),
            language: m.language === "hi" || m.language === "en" || m.language === "kn" ? m.language : "mr",
          };
        });
        setMembers(mapped);
        setManualOverrides({});
      })
      .catch((err) => {
        if (!active) return;
        setLoadError((prev) =>
          prev ??
          (err instanceof Error && err.message ? err.message : extra.allocationLoadError)
        );
      });
    return () => {
      active = false;
    };
  }, [extra.allocationLoadError, locale, reloadNonce, role]);

  const skillOptions = useMemo(() => {
    const merged = new Set<string>(AVAILABLE_SKILLS);
    for (const m of members) {
      for (const s of m.skills) {
        const clean = s.trim().toLowerCase();
        if (clean) merged.add(clean);
      }
    }
    return Array.from(merged);
  }, [members]);

  const syncedMembers = useMemo(() => {
    const concurrentSummary = analyzeMultiOrderCapacity({
      members,
      draftAssignments: [],
      targetDueDate: dueDate,
      requiredSkill,
      excludeOrderId: selectedOrderId || undefined,
    });
    const concurrentByMember = new Map(
      concurrentSummary.memberRows.map((row) => [row.memberId, row.concurrentUnits])
    );
    return members.map((member) => ({
      ...member,
      currentAssignedLoad: concurrentByMember.get(member.memberId) ?? 0,
    }));
  }, [dueDate, members, requiredSkill, selectedOrderId]);

  const recommendation = useMemo(
    () =>
      computeAllocationRecommendation(
        requiredSkill,
        quantityRequired,
        syncedMembers,
        fairnessVsSpeed
      ),
    [fairnessVsSpeed, quantityRequired, requiredSkill, syncedMembers]
  );

  const memberMap = useMemo(
    () => Object.fromEntries(syncedMembers.map((m) => [m.memberId, m])),
    [syncedMembers]
  );

  const effectiveCards = useMemo(() => {
    return recommendation.assignments.map((item) => {
      const overridden = manualOverrides[item.memberId];
      const finalQty = overridden !== undefined ? overridden : item.assignedQuantity;
      const member = memberMap[item.memberId];
      const remCap = member ? Math.max(0, member.availableCapacity - member.currentAssignedLoad) : 0;
      const exceedsCapacity = finalQty > remCap;
      return {
        ...item,
        finalQty,
        remCap,
        exceedsCapacity,
        isEdited: overridden !== undefined && overridden !== item.assignedQuantity,
      };
    });
  }, [manualOverrides, memberMap, recommendation.assignments]);

  const totalEffectiveAllocated = effectiveCards.reduce((sum, c) => sum + c.finalQty, 0);
  const hasValidationErrors = effectiveCards.some((c) => c.exceedsCapacity || c.finalQty < 0);
  const hasShortfall =
    !recommendation.isFeasible || totalEffectiveAllocated < quantityRequired;
  const activeTeamSubTab: TeamAuditSubTab =
    teamSubTabOverride ??
    (hasShortfall && recommendation.excludedMembers.length > 0
      ? "excluded"
      : "availability");
  const tabCopy = ALLOCATION_TABS_COPY[locale];

  const handleQuantityEdit = (memberId: string, memberName: string, oldQty: number, nextRaw: number) => {
    const nextQty = Math.max(0, Math.floor(nextRaw || 0));
    setManualOverrides((prev) => ({ ...prev, [memberId]: nextQty }));
    if (nextQty !== oldQty) {
      setAuditLog((prev) => [
        {
          id: `edit-${Date.now()}-${memberId}`,
          timestamp: new Date().toLocaleTimeString(),
          memberName,
          previousQty: oldQty,
          newQty: nextQty,
          reason: `Leader adjusted quantity from ${oldQty} to ${nextQty}`,
        },
        ...prev.slice(0, 14),
      ]);
    }
  };

  const toggleAvailability = async (memberId: string) => {
    const target = members.find((m) => m.memberId === memberId);
    if (!target) return;
    const nextAvail = !target.isAvailable;
    setMembers((prev) =>
      prev.map((m) => (m.memberId === memberId ? { ...m, isAvailable: nextAvail } : m))
    );
    setManualOverrides({});
    await apiClient
      .updateMember(memberId, { isAvailable: nextAvail }, { role, locale })
      .catch(() => null);
  };

  const handleApproveAllocation = async () => {
    if (hasValidationErrors || approving) return;
    setApproving(true);
    setErrorMessage(null);
    setStatusMessage(null);

    const payload = {
      ...(selectedOrderId ? { orderId: selectedOrderId } : {}),
      requiredSkill,
      quantityRequired,
      dueDate,
      weights: recommendation.weights,
      allocatedTotal: totalEffectiveAllocated,
      shortfallQuantity: Math.max(0, quantityRequired - totalEffectiveAllocated),
      assignments: effectiveCards.map((c) => ({
        memberId: c.memberId,
        memberName: c.memberName,
        assignedQuantity: c.finalQty,
        dueDate,
        status: "not_started",
      })),
      auditLog,
    };

    try {
      const offline = simulatedOffline || (typeof navigator !== "undefined" && !navigator.onLine);
      if (offline) {
        await enqueueOfflineItem({
          actionType: "allocation_approval",
          endpoint: "/api/allocation/approve",
          payload,
        });
        setStatusMessage(extra.allocationSavedOfflineMsg);
        return;
      }

      await apiClient.approveAllocation(payload, { role, locale });
      setStatusMessage(
        extra.allocationPublishedMsg(
          effectiveCards.length,
          totalEffectiveAllocated,
          quantityRequired
        )
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error && err.message ? err.message : extra.allocationApproveError
      );
    } finally {
      setApproving(false);
    }
  };

  const [smsNotice, setSmsNotice] = useState<string | null>(null);
  const smsCopy = SMS_SHARE_COPY[locale];
  const activeAllocationOrder =
    orders.find((o) => o.id === selectedOrderId) ?? orders[0];

  const allocationReadAloudText = useMemo(
    () =>
      buildAllocationReadAloudSummary({
        locale,
        orderTitle: activeAllocationOrder
          ? localizeOrderTitle(activeAllocationOrder.title, locale)
          : "",
        requiredSkill,
        quantityRequired,
        totalAllocated: totalEffectiveAllocated,
        assignments: effectiveCards.map((c) => ({
          memberName: c.memberName,
          finalQty: c.finalQty,
        })),
        excludedCount: recommendation.excludedMembers.length,
      }),
    [
      activeAllocationOrder,
      effectiveCards,
      locale,
      quantityRequired,
      recommendation.excludedMembers.length,
      requiredSkill,
      totalEffectiveAllocated,
    ]
  );

  usePageReadAloud(allocationReadAloudText);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-secondary text-primary">
            <Users className="size-6" />
          </div>
          <div className="min-w-0">
            <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              {copy.title}
            </h1>
            <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{copy.subtitle}</p>
          </div>
        </div>
        <div className="shrink-0">
          <OfflineQueueBanner
            compact
            simulatedOffline={simulatedOffline}
            onToggleSimulatedOffline={setSimulatedOffline}
          />
        </div>
      </div>

      {(loadError || errorMessage) && (
        <div
          role="alert"
          data-testid="allocation-error-banner"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-destructive/40 bg-surface-ivory p-4 text-sm text-destructive"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="size-4 shrink-0" />
            <span>{errorMessage ?? loadError}</span>
          </div>
          {loadError && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setLoadError(null);
                setReloadNonce((n) => n + 1);
              }}
              className="min-h-11 rounded-full sm:min-h-8"
            >
              {extra.retryLabel}
            </Button>
          )}
        </div>
      )}

      {statusMessage && (
        <div
          data-testid="allocation-status-banner"
          className="flex items-center gap-2 rounded-xl border border-[#BDD3B9] bg-[#E6EFE4] px-4 py-3 text-sm font-medium text-[#244D32]"
        >
          <CheckCircle2 className="size-4 shrink-0" />
          <span>{statusMessage}</span>
        </div>
      )}

      {smsNotice && (
        <div
          role="status"
          data-testid="allocation-sms-feedback"
          className="flex items-center gap-2 rounded-xl border border-[#BDD3B9] bg-[#E6EFE4] px-4 py-3 text-sm font-medium text-[#244D32]"
        >
          <CheckCircle2 className="size-4 shrink-0" />
          <span>{smsNotice}</span>
        </div>
      )}

      {/* Controls Card */}
      <Card className="border-border bg-card shadow-xs">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <SlidersHorizontal className="size-5 text-primary" />
            {copy.taskConfig}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">
          {orders.length > 0 && (
            <div>
              <label className="text-xs font-semibold text-muted-foreground" htmlFor="alloc-order-select">
                {extra.linkedOrderLabel}
              </label>
              <select
                id="alloc-order-select"
                value={selectedOrderId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setSelectedOrderId(nextId);
                  setTeamSubTabOverride(null);
                  const ord = orders.find((o) => o.id === nextId);
                  if (ord) {
                    setRequiredSkill(resolveSkillForOrder(ord));
                    setManualOverrides({});
                    const qty = ord.items.reduce((s, it) => s + it.quantity, 0);
                    if (qty > 0) setQuantityRequired(qty);
                    if (ord.dueDate) setDueDate(ord.dueDate.slice(0, 10));
                  }
                }}
                className="mt-1.5 h-11 w-full rounded-xl border border-input bg-background px-3 text-sm"
              >
                {orders.map((ord) => (
                  <option key={ord.id} value={ord.id}>
                    {ord.code} — {ord.title}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="text-xs font-semibold text-muted-foreground" htmlFor="req-skill">
                {copy.requiredSkill}
              </label>
              <select
                id="req-skill"
                value={requiredSkill}
                onChange={(e) => {
                  setRequiredSkill(e.target.value);
                  setManualOverrides({});
                }}
                className="mt-1.5 h-11 w-full rounded-xl border border-input bg-background px-3 text-sm capitalize"
              >
                {skillOptions.map((sk) => (
                  <option key={sk} value={sk}>
                    {profileCopy.skillLabels[sk as ProfileSkillId] ??
                      formatSkillOrSpecialtyDisplay(sk)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-xs font-semibold text-muted-foreground" htmlFor="alloc-qty">
                {copy.quantityRequired}
              </label>
              <input
                id="alloc-qty"
                type="number"
                min={1}
                value={quantityRequired}
                onChange={(e) => {
                  setQuantityRequired(Math.max(1, Number(e.target.value) || 1));
                  setManualOverrides({});
                }}
                className="mt-1.5 h-11 w-full rounded-xl border border-input bg-background px-3 text-sm font-mono"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-muted-foreground" htmlFor="due-date">
                {copy.dueDate}
              </label>
              <input
                id="due-date"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="mt-1.5 h-11 w-full rounded-xl border border-input bg-background px-3 text-sm"
              />
            </div>
          </div>

          <Separator />

          {/* Simple 3-Mode Work Split Selector */}
          <div className="space-y-2.5">
            <p className="text-sm font-semibold text-ink-plum">
              {copy.workSplitModeLabel}
            </p>
            <div
              role="radiogroup"
              aria-label={copy.workSplitModeLabel}
              data-testid="work-split-modes-grid"
              className="grid grid-cols-1 gap-3 md:grid-cols-3"
            >
              {(
                [
                  {
                    key: "equal_share",
                    weightValue: 0,
                    testId: "split-mode-equal-share",
                    modeCopy: copy.splitModes.equalShare,
                  },
                  {
                    key: "smart_balance",
                    weightValue: 0.5,
                    testId: "split-mode-smart-balance",
                    modeCopy: copy.splitModes.smartBalance,
                  },
                  {
                    key: "urgent_delivery",
                    weightValue: 1,
                    testId: "split-mode-urgent-delivery",
                    modeCopy: copy.splitModes.urgentDelivery,
                  },
                ] as const
              ).map((option) => {
                const isActive = Math.abs(fairnessVsSpeed - option.weightValue) < 0.05;
                return (
                  <button
                    key={option.key}
                    type="button"
                    role="radio"
                    aria-checked={isActive}
                    data-testid={option.testId}
                    onClick={() => {
                      setFairnessVsSpeed(option.weightValue);
                      setManualOverrides({});
                    }}
                    className={`flex cursor-pointer flex-col items-start justify-between gap-2 rounded-2xl border p-4 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum ${
                      isActive
                        ? "border-accent-terracotta bg-[#FDF1EC] ring-1 ring-accent-terracotta/30 shadow-xs"
                        : "border-border-warm bg-surface-ivory hover:bg-canvas-peach/35"
                    }`}
                  >
                    <div className="flex w-full flex-wrap items-center justify-between gap-2">
                      <span className="font-sans text-sm font-bold text-ink-plum">
                        {option.modeCopy.title}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          isActive
                            ? "bg-accent-terracotta text-white"
                            : "bg-canvas-peach text-ink-plum"
                        }`}
                      >
                        {option.modeCopy.badge}
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed text-ink-body">
                      {option.modeCopy.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Workspace Section Tabs */}
      <div
        role="tablist"
        aria-label="Allocation workspace sections"
        data-testid="allocation-workspace-tablist"
        className="-mx-1 flex flex-nowrap items-center justify-start gap-2 overflow-x-auto px-1 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0"
      >
        <button
          type="button"
          role="tab"
          aria-selected={workspaceTab === "work_split"}
          data-testid="workspace-tab-work_split"
          onClick={() => setWorkspaceTab("work_split")}
          className={`flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-2xl border px-4 py-2 text-sm font-semibold transition-colors ${
            workspaceTab === "work_split"
              ? "border-primary bg-primary text-primary-foreground shadow-xs"
              : "border-border bg-card text-foreground hover:bg-muted/60"
          }`}
        >
          <Users className="size-4" />
          <span>{tabCopy.workSplitTab}</span>
          <span
            className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
              workspaceTab === "work_split"
                ? "bg-primary-foreground/20 text-primary-foreground"
                : hasShortfall
                ? "bg-[#FBF2DB] text-[#7D510D]"
                : "bg-secondary text-primary"
            }`}
          >
            {tabCopy.unitsBadge(totalEffectiveAllocated, quantityRequired)}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={workspaceTab === "capacity"}
          data-testid="workspace-tab-capacity"
          onClick={() => setWorkspaceTab("capacity")}
          className={`flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-2xl border px-4 py-2 text-sm font-semibold transition-colors ${
            workspaceTab === "capacity"
              ? "border-primary bg-primary text-primary-foreground shadow-xs"
              : "border-border bg-card text-foreground hover:bg-muted/60"
          }`}
        >
          <CalendarClock className="size-4" />
          <span>{tabCopy.capacityTab}</span>
          <span
            className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
              workspaceTab === "capacity"
                ? "bg-primary-foreground/20 text-primary-foreground"
                : materialCapacitySummary.conflictCount > 0
                ? "bg-[#FBF2DB] text-[#7D510D]"
                : "bg-[#E7F4EC] text-[#246141]"
            }`}
          >
            {tabCopy.conflictsBadge(materialCapacitySummary.conflictCount)}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={workspaceTab === "stock"}
          data-testid="workspace-tab-stock"
          onClick={() => setWorkspaceTab("stock")}
          className={`flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-2xl border px-4 py-2 text-sm font-semibold transition-colors ${
            workspaceTab === "stock"
              ? "border-primary bg-primary text-primary-foreground shadow-xs"
              : "border-border bg-card text-foreground hover:bg-muted/60"
          }`}
        >
          <Package className="size-4" />
          <span>{tabCopy.stockTab}</span>
          {materialCapacitySummary.lowStockCount > 0 && (
            <span
              className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                workspaceTab === "stock"
                  ? "bg-primary-foreground/20 text-primary-foreground"
                  : "bg-[#FBF2DB] text-[#7D510D]"
              }`}
            >
              {tabCopy.lowStockBadge(materialCapacitySummary.lowStockCount)}
            </span>
          )}
        </button>
      </div>

      {workspaceTab === "work_split" && (
        <>
          {/* Summary & Shortfall Alert */}
          {hasShortfall && (
            <div
              data-testid="allocation-shortfall-alert"
              className="rounded-2xl border border-[#E2C98A] bg-[#FBF2DB] p-4 text-sm text-[#7D510D]"
            >
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="mt-0.5 size-5 shrink-0" />
                <div className="space-y-1">
                  <p className="font-semibold">
                    {extra.shortfallTitle(
                      totalEffectiveAllocated,
                      quantityRequired,
                      Math.max(0, quantityRequired - totalEffectiveAllocated)
                    )}
                  </p>
                  <ul className="list-disc space-y-0.5 pl-4 text-xs">
                    {recommendation.rescueOptions.map((opt) => (
                      <li key={opt}>{opt}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          )}

          <div className="grid gap-6 lg:grid-cols-12">
            {/* Recommended Member Task Cards */}
            <div className="min-w-0 space-y-4 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold text-foreground">
              {copy.recommendedCards} ({effectiveCards.length})
            </h2>
            <Badge
              variant="outline"
              data-testid="allocated-total-badge"
              className="font-mono text-xs"
            >
              {extra.allocatedBadgeLabel(totalEffectiveAllocated, quantityRequired)}
            </Badge>
          </div>

          {effectiveCards.length === 0 ? (
            <Card className="border-border bg-card">
              <CardContent className="py-8 text-center text-sm text-muted-foreground">
                {extra.noMatchingMembersMsg(requiredSkill)}
              </CardContent>
            </Card>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {effectiveCards.map((card) => (
                <Card
                  key={card.memberId}
                  data-testid={`allocation-card-${card.memberId}`}
                  className={
                    card.exceedsCapacity
                      ? "border-[#E5A9A6] bg-[#FDECEC]/40"
                      : "border-border bg-card shadow-xs"
                  }
                >
                  <CardHeader className="pb-2">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <CardTitle className="flex items-center gap-2 text-base">
                          <UserCheck className="size-4 shrink-0 text-[#244D32]" />
                          <span className="break-words">{card.memberName}</span>
                        </CardTitle>
                        <CardDescription className="text-xs">
                          {extra.scoreCapacityLine(
                            (card.compositeScore * 100).toFixed(0),
                            card.remCap
                          )}
                        </CardDescription>
                      </div>
                      <Badge variant="secondary" className="uppercase text-[10px]">
                        {card.language}
                      </Badge>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <label
                        htmlFor={`qty-${card.memberId}`}
                        className="text-xs font-medium text-muted-foreground"
                      >
                        {extra.assignedUnitsLabel}
                      </label>
                      <input
                        id={`qty-${card.memberId}`}
                        type="number"
                        min={0}
                        max={card.remCap + 20}
                        value={card.finalQty}
                        onChange={(e) =>
                          handleQuantityEdit(
                            card.memberId,
                            card.memberName,
                            card.finalQty,
                            Number(e.target.value)
                          )
                        }
                        className="h-11 w-24 rounded-lg border border-input bg-background px-2.5 text-right font-mono text-sm font-semibold sm:h-10"
                      />
                    </div>

                    {card.exceedsCapacity && (
                      <p className="text-xs font-semibold text-destructive">
                        {extra.exceedsCapacityError(card.remCap)}
                      </p>
                    )}

                    <p className="text-xs leading-relaxed text-muted-foreground">{card.reason}</p>

                    <div className="pt-1">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        data-testid={`send-task-sms-${card.memberId}`}
                        onClick={async () => {
                          const phone = resolveMemberPhone(card.memberId, card.memberName);
                          const unit = localizeUnitLabel(
                            activeAllocationOrder?.items?.[0]?.unit?.label ?? "units",
                            locale
                          );
                          const smsBody = buildTaskAssignmentSmsText(
                            {
                              memberName: card.memberName,
                              orderTitle: localizeOrderTitle(
                                activeAllocationOrder?.title ?? requiredSkill,
                                locale
                              ),
                              taskName: requiredSkill,
                              quantity: card.finalQty,
                              unitLabel: unit,
                              dueDate,
                            },
                            locale
                          );
                          await triggerSmsShare({ body: smsBody, phone });
                          setSmsNotice(
                            smsCopy.smsReadyForRecipientToast(card.memberName, phone)
                          );
                          setTimeout(() => setSmsNotice(null), 3200);
                        }}
                        className="min-h-11 h-auto w-full rounded-full border-border-warm bg-[#FBF2DB] px-3.5 py-2 whitespace-normal text-center text-xs font-semibold text-ink-plum hover:bg-[#F5E7C3] sm:h-9 sm:min-h-0"
                      >
                        <MessageSquare className="size-3.5 text-accent-terracotta" />
                        {smsCopy.sendTaskSms}
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}

          <div className="pt-2">
            <Button
              type="button"
              size="lg"
              disabled={hasValidationErrors || effectiveCards.length === 0 || approving}
              onClick={() => void handleApproveAllocation()}
              className="min-h-12 h-auto w-full rounded-xl py-2.5 whitespace-normal text-center text-base sm:w-auto"
              data-testid="approve-allocation-btn"
            >
              <ClipboardCheck className="size-5" />
              {approving ? extra.publishingLabel : copy.approveAllocation}
            </Button>
          </div>
        </div>

        {/* Right: Unified Team & Audit Card */}
        <div className="min-w-0 lg:col-span-5">
          <Card
            data-testid="team-audit-card"
            className="border-border bg-card shadow-xs"
          >
            <CardHeader className="space-y-3 pb-3">
              <div>
                <CardTitle className="flex items-center gap-2 text-base">
                  <UserCheck className="size-4 text-primary" />
                  {tabCopy.teamAuditTitle}
                </CardTitle>
                <CardDescription className="mt-0.5 text-xs">
                  {tabCopy.teamAuditSubtitle}
                </CardDescription>
              </div>
              <div
                role="tablist"
                aria-label={tabCopy.teamAuditTitle}
                className="flex flex-wrap gap-1 rounded-xl border border-border bg-muted/40 p-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTeamSubTab === "availability"}
                  data-testid="subtab-availability"
                  onClick={() => setTeamSubTabOverride("availability")}
                  className={`flex min-h-10 flex-1 items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-xs font-semibold transition-colors sm:min-h-8 ${
                    activeTeamSubTab === "availability"
                      ? "bg-card text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <span>{tabCopy.availabilitySubTab}</span>
                  <span className="rounded-full bg-secondary px-1.5 py-0.5 text-[10px] font-bold text-primary">
                    {members.length}
                  </span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTeamSubTab === "excluded"}
                  data-testid="subtab-excluded"
                  onClick={() => setTeamSubTabOverride("excluded")}
                  className={`flex min-h-10 flex-1 items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-xs font-semibold transition-colors sm:min-h-8 ${
                    activeTeamSubTab === "excluded"
                      ? "bg-card text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <span>{tabCopy.excludedSubTab}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                      recommendation.excludedMembers.length > 0
                        ? "bg-[#FBF2DB] text-[#7D510D]"
                        : "bg-muted text-muted-foreground"
                    }`}
                  >
                    {recommendation.excludedMembers.length}
                  </span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTeamSubTab === "audit"}
                  data-testid="subtab-audit"
                  onClick={() => setTeamSubTabOverride("audit")}
                  className={`flex min-h-10 flex-1 items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-xs font-semibold transition-colors sm:min-h-8 ${
                    activeTeamSubTab === "audit"
                      ? "bg-card text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <span>{tabCopy.auditSubTab}</span>
                  <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-bold text-muted-foreground">
                    {auditLog.length}
                  </span>
                </button>
              </div>
            </CardHeader>

            <CardContent className="space-y-2.5">
              {activeTeamSubTab === "availability" && (
                <>
                  <p className="text-xs text-muted-foreground">
                    {tabCopy.availabilityHint}
                  </p>
                  <div className="space-y-2">
                    {members.map((m) => (
                      <div
                        key={m.memberId}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/20 px-3 py-2 text-xs"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="truncate font-semibold text-foreground">
                              {m.name}
                            </span>
                            <Badge
                              variant="outline"
                              className={`text-[10px] ${
                                m.isAvailable
                                  ? "border-[#9FD3B2] bg-[#E7F4EC] text-[#246141]"
                                  : "border-[#E2C98A] bg-[#FBF2DB] text-[#7D510D]"
                              }`}
                            >
                              {m.isAvailable ? tabCopy.availableBadge : tabCopy.onLeaveBadge}
                            </Badge>
                          </div>
                          <p className="mt-0.5 text-[11px] text-muted-foreground">
                            {Math.max(0, m.availableCapacity - m.currentAssignedLoad)}{" "}
                            {tabCopy.unitsRemaining}
                          </p>
                        </div>
                        <Button
                          type="button"
                          variant="outline"
                          size="xs"
                          className="min-h-10 shrink-0 px-3 sm:min-h-7 sm:px-2.5"
                          onClick={() => void toggleAvailability(m.memberId)}
                        >
                          {m.isAvailable
                            ? locale === "mr"
                              ? "रजा नोंदवा"
                              : locale === "hi"
                              ? "छुट्टी चिह्नित करें"
                              : locale === "kn"
                              ? "ರಜೆ ಗುರುತಿಸಿ"
                              : "Mark Leave"
                            : locale === "mr"
                            ? "उपलब्ध करा"
                            : locale === "hi"
                            ? "उपलब्ध करें"
                            : locale === "kn"
                            ? "ಲಭ್ಯವಿದೆ ಎಂದು ಗುರುತಿಸಿ"
                            : "Mark Available"}
                        </Button>
                      </div>
                    ))}
                  </div>
                </>
              )}

              {activeTeamSubTab === "excluded" && (
                <div className="space-y-2.5">
                  {recommendation.excludedMembers.length === 0 ? (
                    <div className="flex items-start gap-2 rounded-xl border border-[#9FD3B2] bg-[#E7F4EC]/50 p-3 text-xs text-[#246141]">
                      <UserCheck className="mt-0.5 size-4 shrink-0" />
                      <p>{extra.allMembersEligibleMsg(members.length)}</p>
                    </div>
                  ) : (
                    recommendation.excludedMembers.map((ex) => (
                      <div
                        key={ex.memberId}
                        className="flex flex-wrap items-start justify-between gap-2 rounded-xl border border-border bg-muted/30 p-2.5 text-xs"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="flex items-center gap-1.5 font-semibold text-foreground">
                            <UserX className="size-3.5 text-primary" />
                            <span>{ex.memberName}</span>
                          </p>
                          <p className="mt-0.5 text-muted-foreground">{ex.reason}</p>
                        </div>
                        {ex.reasonCode === "unavailable" && (
                          <Button
                            type="button"
                            variant="outline"
                            size="xs"
                            className="min-h-10 px-3 sm:min-h-7 sm:px-2.5"
                            onClick={() => void toggleAvailability(ex.memberId)}
                          >
                            {extra.markAvailableBtn}
                          </Button>
                        )}
                      </div>
                    ))
                  )}
                </div>
              )}

              {activeTeamSubTab === "audit" && (
                <div className="space-y-2">
                  {auditLog.length === 0 ? (
                    <div className="flex items-start gap-2 rounded-xl border border-border bg-muted/20 p-3 text-xs text-muted-foreground">
                      <History className="mt-0.5 size-4 shrink-0 text-primary" />
                      <p>
                        {locale === "mr"
                          ? "अद्याप कोणतेही बदल केलेले नाहीत. नोंद ठेवण्यासाठी कोणत्याही कार्डवरील संख्या बदला."
                          : locale === "hi"
                          ? "अभी कोई बदलाव नहीं किया गया है। ऑडिट लॉग के लिए किसी कार्ड की संख्या बदलें।"
                          : locale === "kn"
                          ? "ಇನ್ನೂ ಯಾವುದೇ ಹಸ್ತಚಾಲಿತ ಬದಲಾವಣೆಗಳಿಲ್ಲ. ಆಡಿಟ್ ನಮೂದನ್ನು ದಾಖಲಿಸಲು ಯಾವುದೇ ಕಾರ್ಡ್‌ನ ಪ್ರಮಾಣವನ್ನು ತಿದ್ದುಪಡಿ ಮಾಡಿ."
                          : "No manual overrides yet. Edit any card quantity to record an audit entry."}
                      </p>
                    </div>
                  ) : (
                    auditLog.map((entry) => (
                      <div
                        key={entry.id}
                        className="rounded-xl border border-border bg-muted/30 px-3 py-2 text-xs"
                      >
                        <p className="font-semibold text-foreground">{entry.memberName}</p>
                        <p className="text-muted-foreground">{entry.reason}</p>
                        <p className="mt-0.5 text-[10px] text-muted-foreground">
                          {entry.timestamp}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
        </>
      )}

      <MaterialAndCapacitySection
        members={syncedMembers}
        draftAssignments={effectiveCards.map((c) => ({
          memberId: c.memberId,
          assignedQty: c.finalQty,
        }))}
        dueDate={dueDate}
        requiredSkill={requiredSkill}
        activeOrderId={selectedOrderId || undefined}
        section={
          workspaceTab === "capacity"
            ? "capacity"
            : workspaceTab === "stock"
            ? "stock"
            : "none"
        }
        onSummaryChange={setMaterialCapacitySummary}
      />
    </div>
  );
}
