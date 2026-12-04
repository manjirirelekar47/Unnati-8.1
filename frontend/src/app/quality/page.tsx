"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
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
import { apiClient } from "@/lib/api";
import { EXECUTION_COPY } from "@/lib/execution-i18n";
import { formatTimeAgoOrClock } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { buildIdempotencyKey, enqueueOfflineItem } from "@/lib/offline-queue";
import { useRole } from "@/lib/role-context";
import type {
  Order,
  OrderReadiness,
  QualityCheck,
  QualityInspectionRecord,
} from "@/types/api";

export default function QualityPage() {
  const { locale } = useI18n();
  const { role } = useRole();
  const copy = EXECUTION_COPY[locale];

  const [orders, setOrders] = useState<Order[]>([]);
  const [selectedOrderId, setSelectedOrderId] = useState<string>("");
  const [readiness, setReadiness] = useState<OrderReadiness | null>(null);
  const [inspections, setInspections] = useState<QualityInspectionRecord[]>([]);
  const [checklist, setChecklist] = useState<QualityCheck[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [simulatedOffline, setSimulatedOffline] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [inspectorName, setInspectorName] = useState<string>(
    "Sunita Tai (Quality Checker)"
  );
  const [acceptedQty, setAcceptedQty] = useState<string>("20");
  const [reworkQty, setReworkQty] = useState<string>("0");
  const [rejectedQty, setRejectedQty] = useState<string>("0");
  const [notes, setNotes] = useState<string>("");

  const selectedOrder = useMemo(
    () => orders.find((o) => o.id === selectedOrderId) ?? orders[0] ?? null,
    [orders, selectedOrderId]
  );

  const syncChecklistFromOrder = (order: Order | null) => {
    const checks =
      order?.items.flatMap((it) => it.qualityChecklist) ?? [];
    setChecklist(checks.map((c) => ({ ...c, passed: Boolean(c.passed) })));
  };

  const loadQualityContext = useCallback(
    async (orderId?: string) => {
      setLoading(true);
      setErrorMessage(null);
      try {
        const orderList = await apiClient.listOrders({ role, locale });
        setOrders(orderList);
        const resolvedId = orderId || selectedOrderId || orderList[0]?.id || "";
        const targetOrder =
          orderList.find((o) => o.id === resolvedId) ?? orderList[0] ?? null;
        syncChecklistFromOrder(targetOrder);
        if (resolvedId) {
          setSelectedOrderId(resolvedId);
          const [orderReadiness, history] = await Promise.all([
            apiClient.getOrderReadiness(resolvedId, { role, locale }),
            apiClient.listQualityInspections(resolvedId, { role, locale }),
          ]);
          setReadiness(orderReadiness);
          setInspections(history);
        }
      } catch (err) {
        setErrorMessage(
          err instanceof Error ? err.message : "Could not load quality inspections."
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
        const first = orderList[0] ?? null;
        syncChecklistFromOrder(first);
        if (first) {
          setSelectedOrderId(first.id);
          const [orderReadiness, history] = await Promise.all([
            apiClient.getOrderReadiness(first.id, { role, locale }),
            apiClient.listQualityInspections(first.id, { role, locale }),
          ]);
          if (!active) return;
          setReadiness(orderReadiness);
          setInspections(history);
        }
      } catch (err) {
        if (!active) return;
        setErrorMessage(
          err instanceof Error ? err.message : "Could not load quality inspections."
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

  const handleToggleCheck = (checkId: string) => {
    setChecklist((prev) =>
      prev.map((item) =>
        item.id === checkId ? { ...item, passed: !item.passed } : item
      )
    );
  };

  const allRequiredPassed = checklist
    .filter((c) => c.required)
    .every((c) => Boolean(c.passed));

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMessage(null);
    setStatusMessage(null);
    if (!selectedOrder) return;

    const accepted = Number.parseInt(acceptedQty, 10) || 0;
    const rework = Number.parseInt(reworkQty, 10) || 0;
    const rejected = Number.parseInt(rejectedQty, 10) || 0;
    if (accepted < 0 || rework < 0 || rejected < 0 || accepted + rework + rejected <= 0) {
      setErrorMessage(copy.quality.validationError);
      return;
    }

    const passed = allRequiredPassed && rework === 0 && rejected === 0;
    const payload = {
      orderId: selectedOrder.id,
      inspectorName: inspectorName.trim() || "Quality Checker",
      acceptedQuantity: accepted,
      reworkQuantity: rework,
      rejectedQuantity: rejected,
      checklist,
      notes: notes.trim() || undefined,
      passed,
    };

    const isOffline =
      simulatedOffline ||
      (typeof navigator !== "undefined" && !navigator.onLine);

    setSubmitting(true);
    try {
      if (isOffline) {
        const key = buildIdempotencyKey("quality_inspection", selectedOrder.id, {
          ...payload,
          bucket: Math.floor(Date.now() / 1000),
        });
        await enqueueOfflineItem({
          actionType: "quality_inspection",
          endpoint: "/api/quality/inspections",
          payload,
          idempotencyKey: key,
        });
        setStatusMessage(copy.quality.queuedOffline);
        setNotes("");
        return;
      }

      await apiClient.submitQualityInspection(payload, { role, locale });
      setStatusMessage(copy.quality.recordedSuccess);
      setNotes("");
      await loadQualityContext(selectedOrder.id);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Could not save inspection."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="flex size-12 shrink-0 items-center justify-center rounded-2xl border border-border-warm bg-surface-ivory text-accent-terracotta">
            <ShieldCheck className="size-6" />
          </div>
          <div>
            <h1 className="font-sans text-2xl font-bold tracking-tight text-ink-plum sm:text-3xl">
              {copy.quality.title}
            </h1>
            <p className="mt-1 max-w-2xl text-sm text-ink-body">
              {copy.quality.subtitle}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {orders.length > 0 && (
            <Select
              value={selectedOrderId}
              onValueChange={(val) => {
                if (val) void loadQualityContext(val);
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
            onClick={() => void loadQualityContext(selectedOrderId)}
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

      {readiness && (
        <div
          className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-sm ${
            readiness.dispatch_ready
              ? "border-border-warm bg-surface-ivory text-ink-plum"
              : "border-accent-terracotta/50 bg-[#F9EBEC] text-ink-plum"
          }`}
        >
          <div className="flex items-center gap-2 font-medium">
            {readiness.dispatch_ready ? (
              <CheckCircle2 className="size-4 text-accent-terracotta" />
            ) : (
              <AlertTriangle className="size-4 text-accent-terracotta" />
            )}
            <span>
              {readiness.dispatch_ready
                ? copy.quality.dispatchReady
                : copy.quality.dispatchBlocked}
            </span>
          </div>
          <div className="flex flex-wrap gap-2 text-xs tabular-nums">
            <Badge variant="outline" className="bg-surface-ivory">
              Accepted: {readiness.accepted_quantity}/{readiness.ordered_quantity}
            </Badge>
            <Badge variant="outline" className="bg-surface-ivory">
              Rework: {readiness.rework_quantity}
            </Badge>
            <Badge variant="outline" className="bg-surface-ivory">
              Pending Check: {readiness.pending_inspection_quantity}
            </Badge>
          </div>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="border-border-warm bg-surface-ivory shadow-none lg:col-span-6">
          <CardHeader>
            <CardTitle className="font-sans text-lg font-semibold text-ink-plum">
              {copy.quality.formTitle}
            </CardTitle>
            <CardDescription className="text-xs text-ink-body">
              {copy.quality.checklistHelp}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-5">
              <fieldset className="space-y-2 rounded-2xl border border-border-warm/80 bg-canvas-peach/35 p-4">
                <legend className="px-1 text-sm font-semibold text-ink-plum">
                  {copy.quality.checklistTitle}
                </legend>
                {checklist.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    {copy.common.noOrders}
                  </p>
                ) : (
                  checklist.map((chk) => (
                    <label
                      key={chk.id}
                      htmlFor={`chk-${chk.id}`}
                      className="flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-xl px-2 py-1.5 hover:bg-surface-ivory/70"
                    >
                      <span className="flex items-center gap-3 text-sm text-ink-plum">
                        <input
                          id={`chk-${chk.id}`}
                          name={`chk-${chk.id}`}
                          type="checkbox"
                          checked={Boolean(chk.passed)}
                          onChange={() => handleToggleCheck(chk.id)}
                          className="size-5 accent-[#C9736D]"
                        />
                        <span>{chk.label}</span>
                      </span>
                      <Badge
                        variant="outline"
                        className="border-border-warm bg-surface-ivory text-[11px] text-ink-body"
                      >
                        {chk.required
                          ? copy.quality.requiredTag
                          : copy.quality.optionalTag}
                      </Badge>
                    </label>
                  ))
                )}
              </fieldset>

              <div className="space-y-1.5">
                <label
                  htmlFor="qc-inspector"
                  className="block text-sm font-medium text-ink-plum"
                >
                  {copy.quality.inspectorLabel}
                </label>
                <input
                  id="qc-inspector"
                  name="inspectorName"
                  type="text"
                  required
                  value={inspectorName}
                  onChange={(e) => setInspectorName(e.target.value)}
                  className="min-h-12 w-full rounded-xl border border-border-warm bg-canvas-peach/40 px-3.5 text-base text-ink-plum focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <label
                    htmlFor="qc-accepted"
                    className="block text-xs font-semibold text-ink-plum"
                  >
                    {copy.quality.acceptedLabel}
                  </label>
                  <input
                    id="qc-accepted"
                    name="acceptedQuantity"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    value={acceptedQty}
                    onChange={(e) => setAcceptedQty(e.target.value)}
                    className="min-h-12 w-full rounded-xl border border-border-warm bg-canvas-peach/40 px-3 text-base text-ink-plum tabular-nums"
                  />
                </div>
                <div className="space-y-1.5">
                  <label
                    htmlFor="qc-rework"
                    className="block text-xs font-semibold text-ink-plum"
                  >
                    {copy.quality.reworkLabel}
                  </label>
                  <input
                    id="qc-rework"
                    name="reworkQuantity"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    value={reworkQty}
                    onChange={(e) => setReworkQty(e.target.value)}
                    className="min-h-12 w-full rounded-xl border border-border-warm bg-canvas-peach/40 px-3 text-base text-ink-plum tabular-nums"
                  />
                </div>
                <div className="space-y-1.5">
                  <label
                    htmlFor="qc-rejected"
                    className="block text-xs font-semibold text-ink-plum"
                  >
                    {copy.quality.rejectedLabel}
                  </label>
                  <input
                    id="qc-rejected"
                    name="rejectedQuantity"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    value={rejectedQty}
                    onChange={(e) => setRejectedQty(e.target.value)}
                    className="min-h-12 w-full rounded-xl border border-border-warm bg-canvas-peach/40 px-3 text-base text-ink-plum tabular-nums"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="qc-notes"
                  className="block text-sm font-medium text-ink-plum"
                >
                  {copy.quality.notesLabel}
                </label>
                <textarea
                  id="qc-notes"
                  name="notes"
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={copy.quality.notesPlaceholder}
                  className="w-full rounded-xl border border-border-warm bg-canvas-peach/40 p-3 text-base text-ink-plum"
                />
              </div>

              <Button
                type="submit"
                disabled={submitting || !selectedOrder}
                className="min-h-12 w-full rounded-full bg-accent-terracotta px-6 text-base font-semibold text-white hover:opacity-95"
              >
                {submitting ? copy.quality.submittingBtn : copy.quality.submitBtn}
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card className="border-border-warm bg-surface-ivory shadow-none lg:col-span-6">
          <CardHeader>
            <CardTitle className="font-sans text-lg font-semibold text-ink-plum">
              {copy.quality.historyTitle}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {loading ? (
              <p className="text-sm text-ink-body">{copy.common.loading}</p>
            ) : inspections.length === 0 ? (
              <p className="rounded-2xl bg-canvas-peach/45 p-4 text-sm text-ink-body">
                {copy.quality.emptyHistory}
              </p>
            ) : (
              inspections.map((item) => (
                <div
                  key={item.id}
                  className="space-y-2 rounded-2xl border border-border-warm/70 bg-canvas-peach/35 p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-ink-plum">
                      {item.inspectorName}
                    </span>
                    <Badge
                      className={`rounded-full text-xs font-semibold ${
                        item.passed
                          ? "bg-canvas-peach text-ink-plum"
                          : "bg-[#F9EBEC] text-accent-terracotta"
                      }`}
                    >
                      {item.passed
                        ? copy.quality.passedBadge
                        : copy.quality.reworkBadge}
                    </Badge>
                  </div>
                  <div className="flex flex-wrap gap-3 text-xs text-ink-body tabular-nums">
                    <span>Accepted: {item.acceptedQuantity}</span>
                    <span>Rework: {item.reworkQuantity}</span>
                    <span>Rejected: {item.rejectedQuantity}</span>
                  </div>
                  {item.notes && (
                    <p className="text-xs text-muted-foreground">{item.notes}</p>
                  )}
                  <p className="text-[11px] text-muted-foreground">
                    {formatTimeAgoOrClock(item.createdAt)}
                  </p>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
