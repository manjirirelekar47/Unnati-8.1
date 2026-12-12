"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  History,
  MessageSquare,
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
import { apiClient, isMockModeEnabled } from "@/lib/api";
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
import type { Order, WorkOfferRecord } from "@/types/api";

interface AuditEditEntry {
  id: string;
  timestamp: string;
  memberName: string;
  previousQty: number;
  newQty: number;
  reason: string;
}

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
  const [workOffersByMember, setWorkOffersByMember] = useState<
    Record<string, WorkOfferRecord>
  >({});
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
            language: m.language === "hi" || m.language === "en" ? m.language : "mr",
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

  useEffect(() => {
    let active = true;
    apiClient
      .listWorkOffers(selectedOrderId || undefined, { role, locale })
      .then((offers) => {
        if (!active) return;
        const map: Record<string, WorkOfferRecord> = {};
        for (const item of offers) {
          map[item.memberId] = item;
        }
        setWorkOffersByMember(map);
      })
      .catch(() => {
        if (active) setWorkOffersByMember({});
      });
    return () => {
      active = false;
    };
  }, [locale, reloadNonce, role, selectedOrderId]);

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
      commitments: isMockModeEnabled() ? undefined : [],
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
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-secondary text-primary">
            <Users className="size-6" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              {copy.title}
            </h1>
            <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{copy.subtitle}</p>
          </div>
        </div>
      </div>

      <OfflineQueueBanner
        simulatedOffline={simulatedOffline}
        onToggleSimulatedOffline={setSimulatedOffline}
      />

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

      {/* Summary & Shortfall Alert */}
      {(!recommendation.isFeasible || totalEffectiveAllocated < quantityRequired) && (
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
        <div className="min-w-0 space-y-4 lg:col-span-8">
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

                    {workOffersByMember[card.memberId] && (
                      <div className="flex items-center gap-1.5">
                        <Badge
                          variant={
                            workOffersByMember[card.memberId].status === "accepted"
                              ? "default"
                              : "outline"
                          }
                          className={
                            workOffersByMember[card.memberId].status === "accepted"
                              ? "bg-[#244D32]/15 text-[#244D32] hover:bg-[#244D32]/15 text-[11px]"
                              : "border-[#E6D7CF] text-muted-foreground text-[11px]"
                          }
                        >
                          {workOffersByMember[card.memberId].status === "accepted"
                            ? locale === "mr"
                              ? `सदस्य होकार: ${workOffersByMember[card.memberId].committedUnits} नग`
                              : locale === "hi"
                              ? `सदस्य सहमति: ${workOffersByMember[card.memberId].committedUnits} इकाइयां`
                              : `Member offered: ${workOffersByMember[card.memberId].committedUnits} units`
                            : locale === "mr"
                            ? "सदस्याने नकार दिला"
                            : locale === "hi"
                            ? "सदस्य ने अस्वीकार किया"
                            : "Member declined offer"}
                        </Badge>
                      </div>
                    )}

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

        {/* Right: Excluded Members + Availability Toggles + Audit Log */}
        <div className="min-w-0 space-y-5 lg:col-span-4">
          <Card className="border-border bg-card shadow-xs">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <UserX className="size-4 text-primary" />
                {copy.excludedMembers} ({recommendation.excludedMembers.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {recommendation.excludedMembers.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  {extra.allMembersEligibleMsg(members.length)}
                </p>
              ) : (
                recommendation.excludedMembers.map((ex) => (
                  <div
                    key={ex.memberId}
                    className="flex flex-wrap items-start justify-between gap-2 rounded-xl border border-border bg-muted/30 p-2.5 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-foreground">{ex.memberName}</p>
                      <p className="text-muted-foreground">{ex.reason}</p>
                    </div>
                    {ex.reasonCode === "unavailable" && (
                      <Button
                        type="button"
                        variant="outline"
                        size="xs"
                        className="min-h-11 px-3 sm:min-h-6 sm:px-2"
                        onClick={() => toggleAvailability(ex.memberId)}
                      >
                        {extra.markAvailableBtn}
                      </Button>
                    )}
                  </div>
                ))
              )}
              <div className="mt-3 space-y-1.5 border-t border-border pt-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  {locale === "mr"
                    ? "सदस्य उपलब्धता बदला"
                    : locale === "hi"
                    ? "सदस्य उपलब्धता बदलें"
                    : "Quick Availability Toggle"}
                </p>
                {members.map((m) => (
                  <div
                    key={m.memberId}
                    className="flex items-center justify-between gap-2 text-xs"
                  >
                    <span className="min-w-0 flex-1 truncate font-medium text-foreground">
                      {m.name} ({Math.max(0, m.availableCapacity - m.currentAssignedLoad)})
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      className="min-h-11 shrink-0 px-3 sm:min-h-6 sm:px-2"
                      onClick={() => void toggleAvailability(m.memberId)}
                    >
                      {m.isAvailable
                        ? locale === "mr"
                          ? "रजा नोंदवा"
                          : locale === "hi"
                          ? "छुट्टी चिह्नित करें"
                          : "Mark Leave"
                        : locale === "mr"
                        ? "उपलब्ध करा"
                        : locale === "hi"
                        ? "उपलब्ध करें"
                        : "Mark Available"}
                    </Button>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          <Card className="border-border bg-card shadow-xs">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <History className="size-4 text-primary" />
                {copy.auditLog} ({auditLog.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {auditLog.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  {locale === "mr"
                    ? "अद्याप कोणतेही बदल केलेले नाहीत. नोंद ठेवण्यासाठी कोणत्याही कार्डवरील संख्या बदला."
                    : locale === "hi"
                    ? "अभी कोई बदलाव नहीं किया गया है। ऑडिट लॉग के लिए किसी कार्ड की संख्या बदलें।"
                    : "No manual overrides yet. Edit any card quantity to record an audit entry."}
                </p>
              ) : (
                auditLog.map((entry) => (
                  <div
                    key={entry.id}
                    className="rounded-xl border border-border bg-muted/30 px-3 py-2 text-xs"
                  >
                    <p className="font-semibold text-foreground">{entry.memberName}</p>
                    <p className="text-muted-foreground">{entry.reason}</p>
                    <p className="mt-0.5 text-[10px] text-muted-foreground">{entry.timestamp}</p>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <MaterialAndCapacitySection
        members={syncedMembers}
        draftAssignments={effectiveCards.map((c) => ({
          memberId: c.memberId,
          assignedQty: c.finalQty,
        }))}
        dueDate={dueDate}
        requiredSkill={requiredSkill}
        activeOrderId={selectedOrderId || undefined}
      />
    </div>
  );
}
