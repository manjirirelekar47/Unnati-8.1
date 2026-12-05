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
            className="h-9 border-border-warm bg-surface-ivory px-3 text-ink-plum"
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

      {!loading && events.length > 0 && (
        <div
          className="inline-flex flex-wrap items-center gap-1 rounded-full border border-border-warm bg-surface-ivory p-1"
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
                className={`min-h-9 rounded-full px-4 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum ${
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
            className="rounded-full"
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

                    <details className="group pt-1 text-xs text-muted-foreground">
                      <summary className="inline-flex cursor-pointer list-none items-center gap-1 font-medium text-ink-body hover:text-ink-plum focus-visible:outline-none">
                        <ChevronDown className="size-3.5 transition-transform group-open:rotate-180" />
                        <span>{copy.technicalDetails}</span>
                      </summary>
                      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 rounded-xl bg-canvas-peach/50 px-3 py-2 font-mono text-[11px] text-ink-body">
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
                    </details>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2 sm:flex-col sm:items-end">
                    <Badge variant="outline" className={badgeClass}>
                      {event.status === "completed" && (
                        <CheckCircle2 className="size-3.5" />
                      )}
                      {statusLabel}
                    </Badge>
                    {event.requiresApproval && (
                      <Button
                        size="sm"
                        className="h-9 rounded-full bg-accent-terracotta px-4 text-white"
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
