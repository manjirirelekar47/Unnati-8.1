"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  Clock,
  Pause,
  Play,
  Radar,
  RefreshCw,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  type AgentFilterCategory,
  dedupeRoutineEvents,
  getAgentsPageCopy,
  presentAgentEvent,
} from "@/lib/agent-events-i18n";
import { apiClient, isMockModeEnabled } from "@/lib/api";
import { formatTimeAgoOrClock } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { usePageReadAloud } from "@/lib/read-aloud-context";
import { buildAgentsReadAloudSummary } from "@/lib/read-aloud-summaries";
import { useRole } from "@/lib/role-context";
import type { AgentEvent, AgentEventStatus } from "@/types/api";

const STATUS_BADGE_CLASSES: Record<AgentEventStatus, string> = {
  completed: "border-border-warm bg-canvas-peach text-ink-plum",
  waiting_human: "border-accent-terracotta/50 bg-[#F9EBEC] text-ink-plum",
  running: "border-accent-terracotta bg-accent-terracotta text-white",
  failed: "border-destructive/40 bg-surface-ivory text-destructive",
};

const FILTER_KEYS: AgentFilterCategory[] = ["all", "approval", "orders", "routine"];

export default function AgentsActivityPage() {
  const { locale } = useI18n();
  const { role } = useRole();
  const mockMode = isMockModeEnabled();
  const copy = useMemo(() => getAgentsPageCopy(locale), [locale]);

  const [events, setEvents] = useState<AgentEvent[]>([]);
  const [filter, setFilter] = useState<AgentFilterCategory>("all");
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [liveEnabled, setLiveEnabled] = useState<boolean>(true);
  const [streamWarning, setStreamWarning] = useState<string | null>(null);
  const [scanning, setScanning] = useState<boolean>(false);
  const [scanNotice, setScanNotice] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);
  const [expandedTechIds, setExpandedTechIds] = useState<Record<string, boolean>>({});

  const toggleTechnicalDetails = useCallback((eventId: string) => {
    setExpandedTechIds((prev) => ({ ...prev, [eventId]: !prev[eventId] }));
  }, []);

  const loadInitialEvents = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const initial = await apiClient.listAgentEvents(undefined, { role, locale });
      setEvents(dedupeRoutineEvents(initial));
    } catch (err) {
      setError(err instanceof Error ? err.message : copy.loadError);
    } finally {
      setLoading(false);
    }
  }, [copy.loadError, locale, role]);

  useEffect(() => {
    let active = true;
    const init = async () => {
      try {
        const initial = await apiClient.listAgentEvents(undefined, {
          role,
          locale,
        });
        if (!active) return;
        setError(null);
        setEvents(dedupeRoutineEvents(initial));
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : copy.loadError);
      } finally {
        if (active) setLoading(false);
      }
    };
    void init();
    return () => {
      active = false;
    };
  }, [copy.loadError, locale, role]);

  useEffect(() => {
    if (!liveEnabled) return;
    const unsubscribe = apiClient.subscribeAgentEvents(
      (incoming) => {
        setStreamWarning(null);
        setEvents((prev) => {
          if (prev.some((item) => item.id === incoming.id)) return prev;
          return dedupeRoutineEvents([incoming, ...prev]).slice(0, 40);
        });
      },
      () => {
        if (!mockMode) {
          setStreamWarning(copy.streamPausedWarn);
        }
      },
      undefined,
      { role, locale }
    );
    return unsubscribe;
  }, [copy.streamPausedWarn, liveEnabled, locale, mockMode, role]);

  const handleRunMonitorScan = async () => {
    if (scanning) return;
    setScanning(true);
    setScanNotice(null);
    try {
      const res = await apiClient.runMonitorScan(
        { language: locale },
        { role, locale }
      );
      setScanNotice({
        kind: "success",
        text: copy.monitorSuccess(
          res.scannedCount,
          res.highestRiskLevel,
          Boolean(res.proposalId)
        ),
      });
      if (mockMode) {
        const synthetic: AgentEvent = {
          id: `monitor-${res.runId}`,
          agentName: "Order Monitor",
          eventType: "monitor_scan",
          stepTitle: `Risk scan completed (${res.highestRiskLevel})`,
          plainExplanation:
            res.alerts[0] ||
            copy.monitorSuccess(
              res.scannedCount,
              res.highestRiskLevel,
              Boolean(res.proposalId)
            ),
          status: res.requiresHumanApproval ? "waiting_human" : "completed",
          timestamp: new Date().toISOString(),
          requiresApproval: res.requiresHumanApproval,
        };
        setEvents((prev) => dedupeRoutineEvents([synthetic, ...prev]).slice(0, 40));
      } else {
        const fresh = await apiClient
          .listAgentEvents(undefined, { role, locale })
          .catch(() => null);
        if (fresh) {
          setEvents(dedupeRoutineEvents(fresh));
        }
      }
    } catch (err) {
      setScanNotice({
        kind: "error",
        text:
          err instanceof Error && err.message ? err.message : copy.monitorError,
      });
    } finally {
      setScanning(false);
    }
  };

  const presentedEvents = useMemo(
    () =>
      events.map((event) => ({
        event,
        presented: presentAgentEvent(event, locale),
      })),
    [events, locale]
  );

  const categoryCounts = useMemo(() => {
    const counts: Record<AgentFilterCategory, number> = {
      all: presentedEvents.length,
      approval: 0,
      orders: 0,
      routine: 0,
    };
    for (const item of presentedEvents) {
      counts[item.presented.category] += 1;
    }
    return counts;
  }, [presentedEvents]);

  const visibleEvents = useMemo(
    () =>
      filter === "all"
        ? presentedEvents
        : presentedEvents.filter((item) => item.presented.category === filter),
    [filter, presentedEvents]
  );

  const agentsReadAloudText = useMemo(
    () =>
      buildAgentsReadAloudSummary({
        locale,
        events,
        eventSummaries: presentedEvents.map((item) => ({
          title: item.presented.title,
          summary: item.presented.explanation,
          needsAction:
            item.event.status === "waiting_human" ||
            Boolean(item.event.requiresApproval),
        })),
      }),
    [events, locale, presentedEvents]
  );

  usePageReadAloud(agentsReadAloudText);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-sans text-2xl font-bold tracking-tight text-ink-plum sm:text-3xl">
            {copy.pageTitle}
          </h1>
          <p className="mt-1 text-sm text-ink-body">{copy.pageSubtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Badge
            variant="outline"
            className="h-auto min-h-9 border-border-warm bg-surface-ivory px-3 py-1.5 text-left whitespace-normal text-ink-plum"
          >
            <span
              className={`size-2 rounded-full ${
                liveEnabled ? "bg-accent-terracotta" : "bg-muted-foreground"
              }`}
            />
            {liveEnabled
              ? mockMode
                ? copy.liveDemoOn
                : copy.liveStreamOn
              : copy.updatesPaused}
          </Badge>
          <Button
            variant="outline"
            size="lg"
            onClick={() => setLiveEnabled((prev) => !prev)}
            className="h-11 rounded-full border-border-warm bg-surface-ivory px-4 text-ink-plum hover:bg-surface-ivory/80"
          >
            {liveEnabled ? (
              <>
                <Pause className="size-4" />
                {copy.pause}
              </>
            ) : (
              <>
                <Play className="size-4" />
                {copy.resume}
              </>
            )}
          </Button>
          <Button
            type="button"
            size="lg"
            disabled={scanning}
            onClick={() => void handleRunMonitorScan()}
            data-testid="run-monitor-scan-btn"
            className="min-h-11 h-auto rounded-full bg-accent-terracotta px-4 py-2 whitespace-normal text-center text-white hover:opacity-95 disabled:opacity-70"
          >
            <Radar className={`size-4 ${scanning ? "animate-spin" : ""}`} />
            {scanning ? copy.runningMonitorScan : copy.runMonitorScan}
          </Button>
          <Button
            variant="outline"
            size="lg"
            onClick={() => void loadInitialEvents()}
            className="h-11 rounded-full border-border-warm bg-surface-ivory px-4 text-ink-plum hover:bg-surface-ivory/80"
          >
            <RefreshCw className="size-4" />
            {copy.refresh}
          </Button>
        </div>
      </div>

      {scanNotice && (
        <div
          role={scanNotice.kind === "error" ? "alert" : "status"}
          data-testid="monitor-scan-status"
          className={`flex items-center gap-2 rounded-2xl border px-4 py-3 text-sm font-medium ${
            scanNotice.kind === "error"
              ? "border-destructive/40 bg-surface-ivory text-destructive"
              : "border-[#BDD3B9] bg-[#E6EFE4] text-[#244D32]"
          }`}
        >
          {scanNotice.kind === "error" ? (
            <AlertCircle className="size-4 shrink-0" />
          ) : (
            <CheckCircle2 className="size-4 shrink-0" />
          )}
          <span>{scanNotice.text}</span>
        </div>
      )}

      {!loading && events.length > 0 && (
        <div
          className="flex w-full items-center gap-1 overflow-x-auto rounded-full border border-border-warm bg-surface-ivory p-1 sm:inline-flex sm:w-auto sm:flex-wrap sm:overflow-visible"
          role="tablist"
          aria-label={copy.pageTitle}
        >
          {FILTER_KEYS.map((key) => {
            const active = filter === key;
            return (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilter(key)}
                className={`min-h-11 shrink-0 rounded-full px-4 text-sm font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum sm:min-h-9 ${
                  active
                    ? "bg-accent-terracotta text-white"
                    : "text-ink-body hover:bg-canvas-peach/60 hover:text-ink-plum"
                }`}
              >
                {copy.filters[key]} ({categoryCounts[key]})
              </button>
            );
          })}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-destructive/40 bg-surface-ivory p-4 text-sm text-destructive"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="size-4 shrink-0" />
            <span>{error}</span>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void loadInitialEvents()}
            className="min-h-11 rounded-full sm:min-h-8"
          >
            {copy.tryAgain}
          </Button>
        </div>
      )}

      {streamWarning && (
        <p className="rounded-xl bg-surface-ivory px-4 py-2.5 text-xs text-ink-body">
          {streamWarning}
        </p>
      )}

      {loading ? (
        <div className="space-y-4">
          <div className="h-28 animate-pulse rounded-2xl bg-surface-ivory" />
          <div className="h-28 animate-pulse rounded-2xl bg-surface-ivory" />
          <div className="h-28 animate-pulse rounded-2xl bg-surface-ivory" />
        </div>
      ) : visibleEvents.length === 0 ? (
        <Card className="border-border-warm bg-surface-ivory text-center shadow-none">
          <CardContent className="space-y-3 py-12">
            <Activity className="mx-auto size-10 text-accent-terracotta" />
            <h2 className="font-sans text-xl font-semibold text-ink-plum">
              {copy.emptyTitle}
            </h2>
            <p className="text-sm text-ink-body">
              {events.length > 0 ? copy.emptyFilterDesc : copy.emptyDesc}
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-5">
          {visibleEvents.map(({ event, presented }) => {
            const statusLabel = copy.statuses[event.status] ?? event.status;
            const badgeClass = STATUS_BADGE_CLASSES[event.status];
            const isTechOpen = Boolean(expandedTechIds[event.id]);
            return (
              <Card key={event.id} className="bg-surface-ivory shadow-none">
                <CardContent className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      <span className="font-semibold text-ink-plum">
                        {presented.agentLabel}
                      </span>
                      {event.orderTitle && (
                        <>
                          <span>·</span>
                          <span>{event.orderTitle}</span>
                        </>
                      )}
                      <span>·</span>
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <Clock className="size-3" />
                        {formatTimeAgoOrClock(event.timestamp, locale)}
                      </span>
                    </div>
                    <h2 className="font-sans text-lg font-semibold text-ink-plum">
                      {presented.title}
                    </h2>
                    <p className="text-sm leading-relaxed text-ink-body">
                      {presented.explanation}
                    </p>

                    <div className="pt-1 text-xs text-muted-foreground">
                      <button
                        type="button"
                        aria-expanded={isTechOpen}
                        onClick={() => toggleTechnicalDetails(event.id)}
                        data-testid="toggle-technical-details"
                        className="inline-flex min-h-11 cursor-pointer items-center gap-1 rounded-md font-medium text-ink-body hover:text-ink-plum focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum sm:min-h-8"
                      >
                        <ChevronDown
                          className={`size-3.5 transition-transform ${
                            isTechOpen ? "rotate-180" : ""
                          }`}
                        />
                        <span>
                          {isTechOpen
                            ? copy.hideTechnicalDetails
                            : copy.showTechnicalDetails}
                        </span>
                      </button>
                      {isTechOpen && (
                        <div
                          data-testid="technical-details-panel"
                          className="mt-2 flex flex-wrap gap-x-4 gap-y-1 rounded-xl bg-canvas-peach/50 px-3 py-2 font-mono text-[11px] break-all text-ink-body"
                        >
                          <span>agent: {presented.rawAgent}</span>
                          <span>event: {presented.rawEventType}</span>
                          {presented.rawToolName && (
                            <span>tool: {presented.rawToolName}</span>
                          )}
                          {presented.rawToolStatus && (
                            <span>tool_status: {presented.rawToolStatus}</span>
                          )}
                          {presented.rawRunId && (
                            <span>run: {presented.rawRunId.slice(0, 8)}</span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex w-full shrink-0 flex-wrap items-center gap-2 sm:w-auto sm:flex-col sm:items-end">
                    <Badge variant="outline" className={`h-auto whitespace-normal ${badgeClass}`}>
                      {event.status === "completed" && (
                        <CheckCircle2 className="size-3.5 shrink-0" />
                      )}
                      {statusLabel}
                    </Badge>
                    {event.requiresApproval && (
                      <Button
                        size="sm"
                        className="min-h-11 w-full rounded-full bg-accent-terracotta px-4 text-white sm:h-9 sm:min-h-0 sm:w-auto"
                        nativeButton={false}
                        render={<Link href="/proposals" />}
                      >
                        {copy.reviewProposals}
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
