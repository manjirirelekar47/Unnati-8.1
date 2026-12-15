"use client";

import React, { useMemo } from "react";
import { CalendarDays, CheckCircle2, Clock3, Layers } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatInrAmount, formatShortDate } from "@/lib/format";
import type { Locale } from "@/lib/i18n";
import { buildContributionCalendarGrid, type ProgressCopy } from "@/lib/progress-i18n";
import { cn } from "@/lib/utils";
import { localizeOrderTitle, localizeUnitLabel } from "@/lib/workspace-pages-i18n";
import type { ProgressHeatmapDay } from "@/types/api";

interface ContributionHeatmapProps {
  days: ProgressHeatmapDay[];
  selectedDate: string | null;
  onSelectDate: (date: string) => void;
  locale: Locale;
  copy: ProgressCopy["heatmap"];
}

const HEATMAP_LEVEL_CLASSES: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: "bg-[#EFE5DE] border-[#E8C9BD]/70 hover:border-ink-plum/50",
  1: "bg-[#D7EBD8] border-[#B2DAB6] hover:border-[#244D32]",
  2: "bg-[#8CD196] border-[#5EB66B] hover:border-[#244D32]",
  3: "bg-[#3E8F50] border-[#2C723D] hover:border-[#183823]",
  4: "bg-[#244D32] border-[#183823] hover:border-ink-plum",
};

export function ContributionHeatmap({
  days,
  selectedDate,
  onSelectDate,
  locale,
  copy,
}: ContributionHeatmapProps) {
  const { weeks, monthMarkers } = useMemo(
    () => buildContributionCalendarGrid(days, locale),
    [days, locale]
  );

  const activeDaysCount = useMemo(
    () => days.filter((d) => d.unitsCompleted > 0).length,
    [days]
  );

  const activeDay = useMemo(() => {
    if (selectedDate) {
      return days.find((d) => d.date === selectedDate) ?? null;
    }
    return null;
  }, [days, selectedDate]);

  const monthByWeek = useMemo(() => {
    const map = new Map<number, string>();
    for (const marker of monthMarkers) {
      map.set(marker.weekIndex, marker.label);
    }
    return map;
  }, [monthMarkers]);

  return (
    <Card
      data-testid="progress-contribution-heatmap"
      className="rounded-2xl border-border-warm bg-surface-ivory shadow-none"
    >
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <CardTitle className="flex items-center gap-2 text-lg font-bold text-ink-plum">
              <CalendarDays className="size-5 text-[#244D32]" aria-hidden="true" />
              <span>{copy.title}</span>
            </CardTitle>
            <CardDescription className="text-xs leading-relaxed text-ink-body">
              {copy.subtitle}
            </CardDescription>
          </div>
          <Badge
            variant="outline"
            className="border-[#BDD3B9] bg-[#E6EFE4] text-xs font-semibold text-[#244D32]"
          >
            {copy.activeDaysLabel(activeDaysCount)}
          </Badge>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {/* Scrollable GitHub-style calendar matrix */}
        <div
          tabIndex={0}
          role="region"
          aria-label={copy.title}
          className="overflow-x-auto pb-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum rounded-xl"
        >
          <div className="inline-flex min-w-max flex-col gap-1.5 px-1 py-1">
            {/* Month labels row */}
            <div className="flex items-center gap-[3px] pl-9">
              {weeks.map((w) => {
                const label = monthByWeek.get(w.weekIndex);
                return (
                  <div
                    key={`m-${w.weekIndex}`}
                    className="w-3.5 shrink-0 text-[10px] font-medium text-ink-body/80 whitespace-nowrap"
                  >
                    {label ?? ""}
                  </div>
                );
              })}
            </div>

            <div className="flex items-start gap-2">
              {/* Weekday axis labels (Mon / Wed / Fri aligned to rows 1, 3, 5) */}
              <div className="grid grid-rows-7 gap-[3px] pr-1 text-[10px] font-medium text-ink-body/75">
                <span className="h-3.5 leading-[14px]" />
                <span className="h-3.5 leading-[14px]">{copy.weekdays[0]}</span>
                <span className="h-3.5 leading-[14px]" />
                <span className="h-3.5 leading-[14px]">{copy.weekdays[1]}</span>
                <span className="h-3.5 leading-[14px]" />
                <span className="h-3.5 leading-[14px]">{copy.weekdays[2]}</span>
                <span className="h-3.5 leading-[14px]" />
              </div>

              {/* 7 x N week columns */}
              <div className="flex gap-[3px]">
                {weeks.map((week) => (
                  <div
                    key={`w-${week.weekIndex}`}
                    className="grid grid-rows-7 gap-[3px]"
                  >
                    {week.days.map((day, rowIdx) => {
                      if (!day) {
                        return (
                          <span
                            key={`empty-${week.weekIndex}-${rowIdx}`}
                            aria-hidden="true"
                            className="size-3.5 rounded-[3px]"
                          />
                        );
                      }
                      const isSelected = activeDay?.date === day.date;
                      const formattedDate = formatShortDate(day.date, locale);
                      const tooltip = `${formattedDate}: ${day.unitsCompleted} (${copy.acceptedLabel}: ${day.acceptedQuantity}) · ${formatInrAmount(day.earnings)}`;
                      return (
                        <button
                          key={day.date}
                          type="button"
                          onClick={() => onSelectDate(day.date)}
                          data-testid={`heatmap-day-${day.date}`}
                          data-level={day.level}
                          aria-label={tooltip}
                          aria-pressed={isSelected}
                          title={tooltip}
                          className={cn(
                            "size-3.5 rounded-[3px] border transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum focus-visible:ring-offset-1",
                            HEATMAP_LEVEL_CLASSES[day.level],
                            isSelected &&
                              "ring-2 ring-ink-plum ring-offset-1 scale-110 z-10"
                          )}
                        />
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Intensity legend */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-warm/60 pt-3 text-xs text-ink-body">
          <span className="text-[11px] text-muted-foreground">
            {copy.selectDatePrompt}
          </span>
          <div className="flex items-center gap-1.5" aria-hidden="true">
            <span className="text-[11px] font-medium text-ink-body/80">
              {copy.lessLabel}
            </span>
            {([0, 1, 2, 3, 4] as const).map((lvl) => (
              <span
                key={lvl}
                className={cn(
                  "inline-block size-3.5 rounded-[3px] border",
                  HEATMAP_LEVEL_CLASSES[lvl]
                )}
              />
            ))}
            <span className="text-[11px] font-medium text-ink-body/80">
              {copy.moreLabel}
            </span>
          </div>
        </div>

        {/* Selected Date Activity Details */}
        {activeDay && (
          <div
            data-testid="heatmap-selected-day-details"
            className="rounded-2xl border border-border-warm bg-canvas-peach/55 p-4 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-bold text-ink-plum">
                {copy.selectedDateHeading(formatShortDate(activeDay.date, locale))}
              </p>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Badge
                  variant="outline"
                  className="border-border-warm bg-surface-ivory font-semibold text-ink-plum"
                >
                  {copy.workDoneLabel}: {activeDay.unitsCompleted}
                </Badge>
                <Badge
                  variant="outline"
                  className="border-[#BDD3B9] bg-[#E6EFE4] font-semibold text-[#244D32]"
                >
                  {copy.acceptedLabel}: {activeDay.acceptedQuantity}
                </Badge>
                <Badge className="bg-ink-plum text-white hover:bg-ink-plum font-semibold">
                  {copy.earningsLabel}: {formatInrAmount(activeDay.earnings)}
                </Badge>
              </div>
            </div>

            {activeDay.tasks.length === 0 ? (
              <p className="text-xs text-muted-foreground">{copy.noWorkOnDay}</p>
            ) : (
              <div className="grid gap-2 sm:grid-cols-2">
                {activeDay.tasks.map((task, idx) => (
                  <div
                    key={`${task.orderId}-${idx}`}
                    className="flex items-start justify-between gap-3 rounded-xl border border-border-warm bg-surface-ivory p-3 text-xs"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <p className="truncate font-semibold text-ink-plum">
                        {task.orderCode} · {localizeOrderTitle(task.orderTitle, locale)}
                      </p>
                      <p className="truncate text-ink-body/80">
                        <Layers className="mr-1 inline size-3 text-accent-terracotta" />
                        {task.unitsCompleted} {localizeUnitLabel(task.unitLabel, locale)} (
                        {copy.acceptedLabel}: {task.acceptedQuantity})
                      </p>
                    </div>
                    <div className="shrink-0 text-right space-y-1">
                      <p className="font-mono font-bold text-ink-plum">
                        {formatInrAmount(task.earnings)}
                      </p>
                      <span
                        className={cn(
                          "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold",
                          task.approved
                            ? "bg-[#E6EFE4] text-[#244D32]"
                            : "bg-[#FBF2DB] text-[#7D510D]"
                        )}
                      >
                        {task.approved ? (
                          <CheckCircle2 className="size-3" />
                        ) : (
                          <Clock3 className="size-3" />
                        )}
                        {task.approved
                          ? copy.approvedBadge
                          : copy.awaitingApprovalBadge}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
