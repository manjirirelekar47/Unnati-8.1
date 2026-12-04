"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ClipboardList,
  Clock,
  Plus,
  RefreshCw,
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { apiClient, createIdempotencyKey } from "@/lib/api";
import { SEEDED_SHG_MEMBERS } from "@/lib/engines";
import { EXECUTION_COPY } from "@/lib/execution-i18n";
import { formatTimeAgoOrClock } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { buildIdempotencyKey, enqueueOfflineItem } from "@/lib/offline-queue";
import { useRole } from "@/lib/role-context";
import type { Order, OrderReadiness, WorkLogRecord } from "@/types/api";

export default function WorkLogPage() {
  const { locale } = useI18n();
  const { role } = useRole();
  const copy = EXECUTION_COPY[locale];

  const [orders, setOrders] = useState<Order[]>([]);
  const [selectedOrderId, setSelectedOrderId] = useState<string>("");
  const [readiness, setReadiness] = useState<OrderReadiness | null>(null);
  const [workLogs, setWorkLogs] = useState<WorkLogRecord[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [simulatedOffline, setSimulatedOffline] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Form state
  const [memberId, setMemberId] = useState<string>(SEEDED_SHG_MEMBERS[0].memberId);
  const [taskName, setTaskName] = useState<string>("Production & packing");
  const [unitsCompleted, setUnitsCompleted] = useState<string>("15");
  const [hoursWorked, setHoursWorked] = useState<string>("4");
  const [notes, setNotes] = useState<string>("");

  const selectedOrder = useMemo(
    () => orders.find((o) => o.id === selectedOrderId) ?? orders[0] ?? null,
    [orders, selectedOrderId]
  );

  const activeUnitLabel =
    selectedOrder?.items[0]?.unit.label ?? copy.common.units;

  const loadOrderContext = useCallback(
    async (orderId?: string) => {
      setLoading(true);
      setErrorMessage(null);
      try {
        const orderList = await apiClient.listOrders({ role, locale });
        setOrders(orderList);
        const resolvedId = orderId || selectedOrderId || orderList[0]?.id || "";
        if (resolvedId) {
          setSelectedOrderId(resolvedId);
          const [orderReadiness, logs] = await Promise.all([
            apiClient.getOrderReadiness(resolvedId, { role, locale }),
            apiClient.listWorkLogs(resolvedId, { role, locale }),
          ]);
          setReadiness(orderReadiness);
          setWorkLogs(logs);
        } else {
          setReadiness(null);
          setWorkLogs([]);
        }
      } catch (err) {
        setErrorMessage(
          err instanceof Error ? err.message : "Could not load work logs."
        );
      } finally {
        setLoading(false);
      }
    },
    [locale, role, selectedOrderId]
  );

  useEffect(() => {
    let active = true;
    const init = async () => {
      try {
        const orderList = await apiClient.listOrders({ role, locale });
        if (!active) return;
        setOrders(orderList);
        const firstId = orderList[0]?.id ?? "";
        if (firstId) {
          setSelectedOrderId(firstId);
          const [orderReadiness, logs] = await Promise.all([
            apiClient.getOrderReadiness(firstId, { role, locale }),
            apiClient.listWorkLogs(firstId, { role, locale }),
          ]);
          if (!active) return;
          setReadiness(orderReadiness);
          setWorkLogs(logs);
        }
      } catch (err) {
        if (!active) return;
        setErrorMessage(
          err instanceof Error ? err.message : "Could not load work logs."
        );
      } finally {
        if (active) setLoading(false);
      }
    };
    void init();
    return () => {
      active = false;
    };
  }, [locale, role]);

  const handleSelectOrder = async (nextId: string) => {
    setSelectedOrderId(nextId);
    setStatusMessage(null);
    await loadOrderContext(nextId);
  };

  const handleQuickUnits = (delta: number) => {
    const current = Number.parseInt(unitsCompleted, 10);
    const base = Number.isFinite(current) && current > 0 ? current : 0;
    setUnitsCompleted(String(base + delta));
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMessage(null);
    setStatusMessage(null);

    if (!selectedOrder) return;
    const qty = Number.parseInt(unitsCompleted, 10);
    const hrs = Number.parseFloat(hoursWorked);
    if (!Number.isFinite(qty) || qty <= 0 || !Number.isFinite(hrs) || hrs <= 0) {
      setErrorMessage(copy.workLog.validationError);
      return;
    }

    const member = SEEDED_SHG_MEMBERS.find((m) => m.memberId === memberId);
    const payload = {
      orderId: selectedOrder.id,
      itemId: selectedOrder.items[0]?.id,
      memberId,
      memberName: member?.name ?? memberId,
      taskName: taskName.trim() || "Production batch",
      quantity: qty,
      hoursWorked: hrs,
      unitLabel: activeUnitLabel,
      notes: notes.trim() || undefined,
    };

    const isOffline =
      simulatedOffline ||
      (typeof navigator !== "undefined" && !navigator.onLine);

    setSubmitting(true);
    try {
      if (isOffline) {
        const key = buildIdempotencyKey("work_log", `${selectedOrder.id}:${memberId}`, {
          ...payload,
          bucket: Math.floor(Date.now() / 1000),
        });
        await enqueueOfflineItem({
          actionType: "work_log",
          endpoint: "/api/work-logs",
          payload,
          idempotencyKey: key,
        });
        setStatusMessage(copy.workLog.queuedOffline);
        setNotes("");
        return;
      }

      await apiClient.submitWorkLog(payload, {
        idempotencyKey: createIdempotencyKey(),
        role,
        locale,
      });
      setStatusMessage(copy.workLog.recordedSuccess);
      setNotes("");
      await loadOrderContext(selectedOrder.id);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Could not save work log."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const progressPct =
    readiness && readiness.ordered_quantity > 0
      ? Math.min(
          100,
          Math.round((readiness.logged_quantity / readiness.ordered_quantity) * 100)
        )
      : 0;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="flex size-12 shrink-0 items-center justify-center rounded-2xl border border-border-warm bg-surface-ivory text-accent-terracotta">
            <ClipboardList className="size-6" />
          </div>
          <div>
            <h1 className="font-sans text-2xl font-bold tracking-tight text-ink-plum sm:text-3xl">
              {copy.workLog.title}
            </h1>
            <p className="mt-1 max-w-2xl text-sm text-ink-body">
              {copy.workLog.subtitle}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {orders.length > 0 && (
            <Select
              value={selectedOrderId}
              onValueChange={(val) => {
                if (val) void handleSelectOrder(val);
              }}
            >
              <SelectTrigger
                aria-label={copy.common.selectOrder}
                className="h-11 min-w-[240px] rounded-full border-border-warm bg-surface-ivory px-4 text-ink-plum"
              >
                <SelectValue placeholder={copy.common.selectOrder} />
              </SelectTrigger>
              <SelectContent className="border-border-warm bg-surface-ivory">
                {orders.map((order) => (
                  <SelectItem key={order.id} value={order.id}>
                    {order.code} — {order.title}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <Button
            type="button"
            variant="outline"
            size="lg"
            onClick={() => void loadOrderContext(selectedOrderId)}
            className="h-11 rounded-full border-border-warm bg-surface-ivory px-4 text-ink-plum hover:bg-surface-ivory/80"
          >
            <RefreshCw className="size-4" />
            {copy.common.refresh}
          </Button>
        </div>
      </div>

      <OfflineQueueBanner
        simulatedOffline={simulatedOffline}
        onToggleSimulatedOffline={setSimulatedOffline}
      />

      {statusMessage && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center gap-2 rounded-2xl border border-border-warm bg-surface-ivory px-4 py-3 text-sm font-medium text-ink-plum"
        >
          <CheckCircle2 className="size-4 shrink-0 text-accent-terracotta" />
          <span>{statusMessage}</span>
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-2xl border border-destructive/40 bg-surface-ivory px-4 py-3 text-sm font-medium text-destructive"
        >
          <AlertCircle className="size-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Log Work Form */}
        <Card className="border-border-warm bg-surface-ivory shadow-none lg:col-span-5">
          <CardHeader>
            <CardTitle className="font-sans text-lg font-semibold text-ink-plum">
              {copy.workLog.formTitle}
            </CardTitle>
            {selectedOrder && (
              <CardDescription className="text-xs text-ink-body">
                {selectedOrder.code} · {selectedOrder.title}
              </CardDescription>
            )}
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="wl-member"
                  className="block text-sm font-medium text-ink-plum"
                >
                  {copy.workLog.memberLabel}
                </label>
                <select
                  id="wl-member"
                  name="memberId"
                  value={memberId}
                  onChange={(e) => setMemberId(e.target.value)}
                  className="min-h-12 w-full rounded-xl border border-border-warm bg-canvas-peach/40 px-3.5 text-base text-ink-plum focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum"
                >
                  {SEEDED_SHG_MEMBERS.map((m) => (
                    <option key={m.memberId} value={m.memberId}>
                      {m.name} ({m.skills.join(", ")})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="wl-task"
                  className="block text-sm font-medium text-ink-plum"
                >
                  {copy.workLog.taskLabel}
                </label>
                <input
                  id="wl-task"
                  name="taskName"
                  type="text"
                  required
                  value={taskName}
                  onChange={(e) => setTaskName(e.target.value)}
                  className="min-h-12 w-full rounded-xl border border-border-warm bg-canvas-peach/40 px-3.5 text-base text-ink-plum focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label
                    htmlFor="wl-units"
                    className="block text-sm font-medium text-ink-plum"
                  >
                    {copy.workLog.unitsLabel} ({activeUnitLabel})
                  </label>
                  <input
                    id="wl-units"
                    name="unitsCompleted"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    required
                    value={unitsCompleted}
                    onChange={(e) => setUnitsCompleted(e.target.value)}
                    className="min-h-12 w-full rounded-xl border border-border-warm bg-canvas-peach/40 px-3.5 text-base text-ink-plum tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum"
                  />
                </div>
                <div className="space-y-1.5">
                  <label
                    htmlFor="wl-hours"
                    className="block text-sm font-medium text-ink-plum"
                  >
                    {copy.workLog.hoursLabel}
                  </label>
                  <input
                    id="wl-hours"
                    name="hoursWorked"
                    type="number"
                    inputMode="decimal"
                    step="0.5"
                    min={0.5}
                    required
                    value={hoursWorked}
                    onChange={(e) => setHoursWorked(e.target.value)}
                    className="min-h-12 w-full rounded-xl border border-border-warm bg-canvas-peach/40 px-3.5 text-base text-ink-plum tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {[5, 10, 25].map((delta) => (
                  <Button
                    key={delta}
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => handleQuickUnits(delta)}
                    className="min-h-10 rounded-full border-border-warm bg-canvas-peach/50 px-3.5 text-xs font-semibold text-ink-plum hover:bg-canvas-peach"
                  >
                    <Plus className="size-3.5" />
                    {delta} {activeUnitLabel}
                  </Button>
                ))}
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="wl-notes"
                  className="block text-sm font-medium text-ink-plum"
                >
                  {copy.workLog.notesLabel}
                </label>
                <textarea
                  id="wl-notes"
                  name="notes"
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={copy.workLog.notesPlaceholder}
                  className="w-full rounded-xl border border-border-warm bg-canvas-peach/40 p-3 text-base text-ink-plum focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum"
                />
              </div>

              <Button
                type="submit"
                disabled={submitting || !selectedOrder}
                className="min-h-12 w-full rounded-full bg-accent-terracotta px-6 text-base font-semibold text-white hover:opacity-95"
              >
                {submitting ? copy.workLog.submittingBtn : copy.workLog.submitBtn}
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Right: Progress + Recent Entries */}
        <div className="space-y-6 lg:col-span-7">
          <Card className="border-border-warm bg-surface-ivory shadow-none">
            <CardHeader>
              <CardTitle className="font-sans text-lg font-semibold text-ink-plum">
                {copy.workLog.progressTitle}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {loading ? (
                <p className="text-sm text-ink-body">{copy.common.loading}</p>
              ) : readiness ? (
                <>
                  <ProgressMetric
                    label={copy.workLog.loggedLabel}
                    percent={progressPct}
                    tone="terra"
                  />
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div className="rounded-2xl bg-canvas-peach/55 p-3.5">
                      <p className="text-xs text-muted-foreground">
                        {copy.workLog.loggedLabel}
                      </p>
                      <p className="mt-1 text-xl font-bold text-ink-plum tabular-nums">
                        {readiness.logged_quantity} {activeUnitLabel}
                      </p>
                    </div>
                    <div className="rounded-2xl bg-canvas-peach/55 p-3.5">
                      <p className="text-xs text-muted-foreground">
                        {copy.workLog.targetLabel}
                      </p>
                      <p className="mt-1 text-xl font-bold text-ink-plum tabular-nums">
                        {readiness.ordered_quantity} {activeUnitLabel}
                      </p>
                    </div>
                    <div className="rounded-2xl bg-canvas-peach/55 p-3.5">
                      <p className="text-xs text-muted-foreground">
                        {copy.workLog.pendingLabel}
                      </p>
                      <p className="mt-1 text-xl font-bold text-ink-plum tabular-nums">
                        {readiness.pending_production_quantity} {activeUnitLabel}
                      </p>
                    </div>
                  </div>
                </>
              ) : (
                <p className="text-sm text-ink-body">{copy.common.noOrders}</p>
              )}
            </CardContent>
          </Card>

          <Card className="border-border-warm bg-surface-ivory shadow-none">
            <CardHeader>
              <CardTitle className="font-sans text-lg font-semibold text-ink-plum">
                {copy.workLog.recentTitle}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {workLogs.length === 0 ? (
                <p className="rounded-2xl bg-canvas-peach/45 p-4 text-sm text-ink-body">
                  {copy.workLog.emptyLogs}
                </p>
              ) : (
                workLogs.map((entry) => (
                  <div
                    key={entry.id}
                    className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-border-warm/70 bg-canvas-peach/35 p-4"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-ink-plum">
                          {entry.memberName}
                        </span>
                        <Badge
                          variant="outline"
                          className="border-border-warm bg-surface-ivory text-xs text-ink-plum"
                        >
                          {entry.unitsCompleted} {entry.unitLabel ?? activeUnitLabel}
                        </Badge>
                        <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                          <Clock className="size-3" />
                          {entry.hoursWorked} {copy.common.hours}
                        </span>
                      </div>
                      {entry.taskName && (
                        <p className="text-sm text-ink-body">{entry.taskName}</p>
                      )}
                      {entry.notes && (
                        <p className="text-xs text-muted-foreground">{entry.notes}</p>
                      )}
                    </div>
                    <div className="text-right">
                      <Badge className="rounded-full bg-canvas-peach text-xs font-semibold text-ink-plum">
                        {entry.status}
                      </Badge>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {formatTimeAgoOrClock(entry.createdAt)}
                      </p>
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
