"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  History,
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
import { apiClient, apiRequest, isMockModeEnabled } from "@/lib/api";
import { COSTING_ALLOCATION_COPY } from "@/lib/costing-allocation-i18n";
import {
  computeAllocationRecommendation,
  SEEDED_SHG_MEMBERS,
  type ShgMemberProfile,
} from "@/lib/engines";
import { useI18n } from "@/lib/i18n";
import { enqueueOfflineItem } from "@/lib/offline-queue";
import { useRole } from "@/lib/role-context";
import type { Order } from "@/types/api";

interface AuditEditEntry {
  id: string;
  timestamp: string;
  memberName: string;
  previousQty: number;
  newQty: number;
  reason: string;
}

interface BackendMemberItem {
  id: string;
  name: string;
  role: string;
  skills: string[];
  availableCapacity: number;
  currentAssignedLoad: number;
  isAvailable: boolean;
  language: string;
}

const AVAILABLE_SKILLS = ["stitching", "cutting", "overlock", "finishing", "packaging", "embroidery"];

export default function AllocationPage() {
  const { locale } = useI18n();
  const { role } = useRole();
  const copy = COSTING_ALLOCATION_COPY[locale].allocation;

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

  useEffect(() => {
    let active = true;
    apiClient
      .listOrders({ role, locale })
      .then((fetchedOrders) => {
        if (!active || fetchedOrders.length === 0) return;
        setOrders(fetchedOrders);
        setSelectedOrderId((prev) =>
          prev && fetchedOrders.some((o) => o.id === prev) ? prev : fetchedOrders[0].id
        );
      })
      .catch(() => {
        // Ignore order load fallback
      });

    if (isMockModeEnabled()) {
      return () => {
        active = false;
      };
    }
    apiRequest<BackendMemberItem[]>("/api/members", {
      method: "GET",
      role,
      locale,
    })
      .then((fetched) => {
        if (!active || !Array.isArray(fetched) || fetched.length === 0) return;
        const mapped: ShgMemberProfile[] = fetched.map((m) => ({
          memberId: m.id,
          name: m.name,
          skills: Array.isArray(m.skills) ? m.skills : [],
          availableCapacity: Number(m.availableCapacity) || 0,
          currentAssignedLoad: Number(m.currentAssignedLoad) || 0,
          isAvailable: Boolean(m.isAvailable),
          language: m.language === "hi" || m.language === "en" ? m.language : "mr",
        }));
        setMembers(mapped);
        setManualOverrides({});
      })
      .catch(() => {
        // Keep seeded fallback members gracefully when backend is unreachable
      });
    return () => {
      active = false;
    };
  }, [locale, role]);

  const skillOptions = useMemo(() => {
    const set = new Set<string>(AVAILABLE_SKILLS);
    for (const m of members) {
      for (const sk of m.skills) {
        if (sk && sk.trim()) set.add(sk.trim().toLowerCase());
      }
    }
    return Array.from(set);
  }, [members]);

  const recommendation = useMemo(
    () =>
      computeAllocationRecommendation(
        requiredSkill,
        quantityRequired,
        members,
        fairnessVsSpeed
      ),
    [fairnessVsSpeed, members, quantityRequired, requiredSkill]
  );

  const memberMap = useMemo(
    () => Object.fromEntries(members.map((m) => [m.memberId, m])),
    [members]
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
    if (hasValidationErrors) return;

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

    const offline = simulatedOffline || (typeof navigator !== "undefined" && !navigator.onLine);
    if (offline) {
      await enqueueOfflineItem({
        actionType: "allocation_approval",
        endpoint: "/api/allocation/approve",
        payload,
      });
      setStatusMessage("Allocation saved offline and queued for sync.");
      return;
    }

    await apiClient.approveAllocation(payload, { role, locale });
    setStatusMessage(
      `Published ${effectiveCards.length} task cards (${totalEffectiveAllocated}/${quantityRequired} units).`
    );
  };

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

      {statusMessage && (
        <div
          data-testid="allocation-status-banner"
          className="flex items-center gap-2 rounded-xl border border-[#BDD3B9] bg-[#E6EFE4] px-4 py-3 text-sm font-medium text-[#244D32]"
        >
          <CheckCircle2 className="size-4 shrink-0" />
          <span>{statusMessage}</span>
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
                Linked Order
              </label>
              <select
                id="alloc-order-select"
                value={selectedOrderId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setSelectedOrderId(nextId);
                  const ord = orders.find((o) => o.id === nextId);
                  if (ord) {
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
                    {sk}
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

          {/* Fairness vs Speed Slider */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="fairness-slider"
                className="text-sm font-semibold text-foreground"
              >
                {copy.fairnessSlider}
              </label>
              <span className="font-mono text-xs text-muted-foreground">
                Skill {Math.round(recommendation.weights.skillWeight * 100)}% · Capacity{" "}
                {Math.round(recommendation.weights.capacityWeight * 100)}% · Balance{" "}
                {Math.round(recommendation.weights.balanceWeight * 100)}%
              </span>
            </div>
            <input
              id="fairness-slider"
              type="range"
              min={0}
              max={1}
              step={0.1}
              value={fairnessVsSpeed}
              onChange={(e) => {
                setFairnessVsSpeed(Number(e.target.value));
                setManualOverrides({});
              }}
              className="w-full accent-[#b84a27]"
            />
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>{copy.fairnessFirst}</span>
              <span>{copy.balancedDefault}</span>
              <span>{copy.speedFirst}</span>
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
                Capacity Shortfall: {totalEffectiveAllocated}/{quantityRequired} units allocated (
                {Math.max(0, quantityRequired - totalEffectiveAllocated)} units short)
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
        <div className="space-y-4 lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold text-foreground">
              {copy.recommendedCards} ({effectiveCards.length})
            </h2>
            <Badge
              variant="outline"
              data-testid="allocated-total-badge"
              className="font-mono text-xs"
            >
              Allocated: {totalEffectiveAllocated} / {quantityRequired} units
            </Badge>
          </div>

          {effectiveCards.length === 0 ? (
            <Card className="border-border bg-card">
              <CardContent className="py-8 text-center text-sm text-muted-foreground">
                No eligible available members match skill &ldquo;{requiredSkill}&rdquo;.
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
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <CardTitle className="flex items-center gap-2 text-base">
                          <UserCheck className="size-4 text-[#244D32]" />
                          {card.memberName}
                        </CardTitle>
                        <CardDescription className="text-xs">
                          Score {(card.compositeScore * 100).toFixed(0)} · Capacity {card.remCap}{" "}
                          units
                        </CardDescription>
                      </div>
                      <Badge variant="secondary" className="uppercase text-[10px]">
                        {card.language}
                      </Badge>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <label
                        htmlFor={`qty-${card.memberId}`}
                        className="text-xs font-medium text-muted-foreground"
                      >
                        Assigned Units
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
                        className="h-10 w-24 rounded-lg border border-input bg-background px-2.5 text-right font-mono text-sm font-semibold"
                      />
                    </div>

                    {card.exceedsCapacity && (
                      <p className="text-xs font-semibold text-destructive">
                        Exceeds safe remaining capacity ({card.remCap} units)!
                      </p>
                    )}

                    <p className="text-xs leading-relaxed text-muted-foreground">{card.reason}</p>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}

          <div className="pt-2">
            <Button
              type="button"
              size="lg"
              disabled={hasValidationErrors || effectiveCards.length === 0}
              onClick={() => void handleApproveAllocation()}
              className="h-12 w-full rounded-xl text-base sm:w-auto"
              data-testid="approve-allocation-btn"
            >
              <ClipboardCheck className="size-5" />
              {copy.approveAllocation}
            </Button>
          </div>
        </div>

        {/* Right: Excluded Members + Availability Toggles + Audit Log */}
        <div className="space-y-5 lg:col-span-4">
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
                  All {members.length} members are eligible.
                </p>
              ) : (
                recommendation.excludedMembers.map((ex) => (
                  <div
                    key={ex.memberId}
                    className="flex items-start justify-between gap-2 rounded-xl border border-border bg-muted/30 p-2.5 text-xs"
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
                        onClick={() => toggleAvailability(ex.memberId)}
                      >
                        Mark Available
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
                    <span className="truncate font-medium text-foreground">
                      {m.name} ({Math.max(0, m.availableCapacity - m.currentAssignedLoad)})
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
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
                  No manual overrides yet. Edit any card quantity to record an audit entry.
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
        members={members}
        draftAssignments={effectiveCards.map((c) => ({
          memberId: c.memberId,
          assignedQty: c.finalQty,
        }))}
        dueDate={dueDate}
        requiredSkill={requiredSkill}
      />
    </div>
  );
}
