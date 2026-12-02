"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  Clock,
  Pause,
  Play,
  RefreshCw,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { apiClient, isMockModeEnabled } from "@/lib/api";
import { formatTimeAgoOrClock } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { useRole } from "@/lib/role-context";
import type { AgentEvent, AgentEventStatus } from "@/types/api";

const EVENT_STATUS_META: Record<
  AgentEventStatus,
  { label: string; badgeClass: string }
> = {
  completed: {
    label: "Completed",
    badgeClass: "border-border-warm bg-canvas-peach text-ink-plum",
  },
  waiting_human: {
    label: "Waiting for group approval",
    badgeClass: "border-accent-terracotta/50 bg-[#F9EBEC] text-ink-plum",
  },
  running: {
    label: "In progress",
    badgeClass: "border-accent-terracotta bg-accent-terracotta text-white",
  },
  failed: {
    label: "Needs attention",
    badgeClass: "border-destructive/40 bg-surface-ivory text-destructive",
  },
};

export default function AgentsActivityPage() {
  const { locale } = useI18n();
  const { role } = useRole();
  const mockMode = isMockModeEnabled();

  const [events, setEvents] = useState<AgentEvent[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [liveEnabled, setLiveEnabled] = useState<boolean>(true);
  const [streamWarning, setStreamWarning] = useState<string | null>(null);

  const loadInitialEvents = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const initial = await apiClient.listAgentEvents(undefined, { role, locale });
      setEvents(initial);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not load recent activity right now."
      );
    } finally {
      setLoading(false);
    }
  }, [locale, role]);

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
        setEvents(initial);
      } catch (err) {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : "Could not load recent activity right now."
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

  useEffect(() => {
    if (!liveEnabled) return;
    const unsubscribe = apiClient.subscribeAgentEvents(
      (incoming) => {
        setStreamWarning(null);
        setEvents((prev) => {
          if (prev.some((item) => item.id === incoming.id)) return prev;
          return [incoming, ...prev].slice(0, 30);
        });
      },
      () => {
        if (!mockMode) {
          setStreamWarning(
            "Live update connection paused — click Refresh to check again."
          );
        }
      }
    );
    return unsubscribe;
  }, [liveEnabled, mockMode]);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-sans text-2xl font-bold tracking-tight text-ink-plum sm:text-3xl">
            Activity Timeline
          </h1>
          <p className="mt-1 text-sm text-ink-body">
            Plain-language log of calculations, order checks, and steps waiting for group approval.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Badge
            variant="outline"
            className="h-9 rounded-full border-border-warm bg-surface-ivory px-3.5 text-xs font-semibold text-ink-plum"
          >
            {liveEnabled
              ? mockMode
                ? "Demo Live Updates On"
                : "Live Stream Connected"
              : "Updates Paused"}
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
                Pause
              </>
            ) : (
              <>
                <Play className="size-4" />
                Resume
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
            Refresh
          </Button>
        </div>
      </div>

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
            Try again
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
      ) : events.length === 0 ? (
        <Card className="border-border-warm bg-surface-ivory text-center shadow-none">
          <CardContent className="space-y-3 py-12">
            <Activity className="mx-auto size-10 text-accent-terracotta" />
            <h2 className="font-sans text-xl font-semibold text-ink-plum">
              No activity recorded yet
            </h2>
            <p className="text-sm text-ink-body">
              Cost checks, quality reminders, and approval requests appear here in real time.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-5">
          {events.map((event) => {
            const meta = EVENT_STATUS_META[event.status];
            return (
              <Card
                key={event.id}
                className="bg-surface-ivory shadow-none"
              >
                <CardContent className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      <span className="font-semibold text-ink-plum">
                        {event.agentName}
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
                      {event.stepTitle}
                    </h2>
                    <p className="text-sm leading-relaxed text-ink-body">
                      {event.plainExplanation}
                    </p>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2 sm:flex-col sm:items-end">
                    <Badge variant="outline" className={meta.badgeClass}>
                      {event.status === "completed" && (
                        <CheckCircle2 className="size-3.5" />
                      )}
                      {meta.label}
                    </Badge>
                    {event.requiresApproval && (
                      <Button
                        size="sm"
                        className="h-9 rounded-full bg-accent-terracotta px-4 text-white"
                        nativeButton={false}
                        render={<Link href="/proposals" />}
                      >
                        Review in Proposals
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
