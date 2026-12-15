"use client";

import React, { useMemo, useState } from "react";
import {
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Layers,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { formatInrAmount, formatShortDate } from "@/lib/format";
import type { Locale } from "@/lib/i18n";
import {
  buildContributionCalendarGrid,
  formatMonthLabel,
  type ProgressCopy,
} from "@/lib/progress-i18n";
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
  0: "bg-[#EFE5DE]/75 border-[#E8C9BD]/70 text-ink-body hover:border-ink-plum/50",
  1: "bg-[#D7EBD8] border-[#9FD0A4] text-[#1D4229] hover:border-[#244D32]",
  2: "bg-[#8CD196] border-[#4CA459] text-[#14331E] hover:border-[#244D32]",
  3: "bg-[#3E8F50] border-[#2C723D] text-white hover:border-[#183823]",
  4: "bg-[#244D32] border-[#183823] text-white hover:border-ink-plum",
};

function getLocalizedWeekdays(locale: Locale): string[] {
  const intlLocale =
    locale === "mr"
      ? "mr-IN"
      : locale === "hi"
      ? "hi-IN"
      : locale === "kn"
      ? "kn-IN"
      : "en-IN";
  const fmt = new Intl.DateTimeFormat(intlLocale, { weekday: "short" });
  // 2026-11-29 is a Sunday -> Sun..Sat
  return Array.from({ length: 7 }, (_, idx) =>
    fmt.format(new Date(Date.UTC(2026, 10, 29 + idx)))
  );
}

export function ContributionHeatmap({
  days,
  selectedDate,
  onSelectDate,
  locale,
  copy,
}: ContributionHeatmapProps) {
  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    for (const d of days) {
      if (d.date.length >= 7) set.add(d.date.slice(0, 7));
    }
    return Array.from(set).sort();
  }, [days]);

  const defaultActiveMonth = useMemo(() => {
    if (selectedDate && availableMonths.includes(selectedDate.slice(0, 7))) {
      return selectedDate.slice(0, 7);
    }
    const latestWithWork = [...days]
      .filter((d) => d.unitsCompleted > 0)
      .sort((a, b) => a.date.localeCompare(b.date))
      .pop();
    if (latestWithWork) {
      return latestWithWork.date.slice(0, 7);
    }
    return availableMonths[availableMonths.length - 1] ?? "";
  }, [availableMonths, days, selectedDate]);

  const [manualMonth, setManualMonth] = useState<string>("");
  const currentMonth =
    manualMonth && availableMonths.includes(manualMonth)
      ? manualMonth
      : defaultActiveMonth;

  const currentMonthDays = useMemo(
    () =>
      currentMonth
        ? days.filter((d) => d.date.startsWith(`${currentMonth}-`))
        : days,
    [currentMonth, days]
  );

  const { weeks } = useMemo(
    () => buildContributionCalendarGrid(currentMonthDays, locale),
    [currentMonthDays, locale]
  );

  const weekdayHeaders = useMemo(() => getLocalizedWeekdays(locale), [locale]);

  const activeDaysCount = useMemo(
    () => currentMonthDays.filter((d) => d.unitsCompleted > 0).length,
    [currentMonthDays]
  );

  const currentMonthLabel = useMemo(() => {
    if (!currentMonth || currentMonth.length < 7) return "";
    const [yrStr, moStr] = currentMonth.split("-");
    const yr = Number(yrStr);
    const mo = Number(moStr);
    if (!Number.isFinite(yr) || !Number.isFinite(mo)) return currentMonth;
    return `${formatMonthLabel(mo, locale)} ${yr}`;
  }, [currentMonth, locale]);

  const monthIdx = availableMonths.indexOf(currentMonth);
  const canGoPrev = monthIdx > 0;
  const canGoNext = monthIdx >= 0 && monthIdx < availableMonths.length - 1;

  const activeDay = useMemo(() => {
    if (selectedDate) {
      return (
        currentMonthDays.find((d) => d.date === selectedDate) ??
        days.find((d) => d.date === selectedDate) ??
        null
      );
    }
    return null;
  }, [currentMonthDays, days, selectedDate]);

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

          <div className="flex flex-wrap items-center gap-2">
            {availableMonths.length > 1 && (
              <div className="inline-flex items-center gap-1 rounded-full border border-border-warm bg-[#FFFDFB] p-0.5">
                <button
                  type="button"
                  disabled={!canGoPrev}
                  onClick={() => {
                    if (canGoPrev) setManualMonth(availableMonths[monthIdx - 1]);
                  }}
                  aria-label="Previous month"
                  className="inline-flex size-8 items-center justify-center rounded-full text-ink-plum transition hover:bg-canvas-peach disabled:opacity-35"
                >
                  <ChevronLeft className="size-4" />
                </button>
                <span className="px-2 text-xs font-bold text-ink-plum">
                  {currentMonthLabel}
                </span>
                <button
                  type="button"
                  disabled={!canGoNext}
                  onClick={() => {
                    if (canGoNext) setManualMonth(availableMonths[monthIdx + 1]);
                  }}
                  aria-label="Next month"
                  className="inline-flex size-8 items-center justify-center rounded-full text-ink-plum transition hover:bg-canvas-peach disabled:opacity-35"
                >
                  <ChevronRight className="size-4" />
                </button>
              </div>
            )}

            {availableMonths.length <= 1 && currentMonthLabel && (
              <span className="rounded-full border border-border-warm bg-[#FFFDFB] px-3 py-1 text-xs font-bold text-ink-plum">
                {currentMonthLabel}
              </span>
            )}

            <Badge
              variant="outline"
              className="border-[#BDD3B9] bg-[#E6EFE4] text-xs font-semibold text-[#244D32]"
            >
              {copy.activeDaysLabel(activeDaysCount)}
            </Badge>
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {/* Phone-Friendly Monthly Sun-Sat Green Activity Calendar */}
        <div
          role="region"
          aria-label={copy.title}
          className="space-y-1.5"
        >
          <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-semibold text-ink-body/80">
            {weekdayHeaders.map((wd, idx) => (
              <div key={`wd-${idx}`} className="py-1">
                {wd}
              </div>
            ))}
          </div>

          <div className="space-y-1.5">
            {weeks.map((week) => (
              <div
                key={`w-${week.weekIndex}`}
                className="grid grid-cols-7 gap-1.5"
              >
                {week.days.map((day, colIdx) => {
                  if (!day) {
                    return (
                      <div
                        key={`empty-${week.weekIndex}-${colIdx}`}
                        aria-hidden="true"
                        className="min-h-11 rounded-xl sm:min-h-12"
                      />
                    );
                  }
                  const isSelected = activeDay?.date === day.date;
                  const dayNum = Number(day.date.slice(8, 10));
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
                        "flex min-h-11 flex-col items-center justify-center rounded-xl border px-1 py-1 text-center transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum focus-visible:ring-offset-1 sm:min-h-12",
                        HEATMAP_LEVEL_CLASSES[day.level],
                        isSelected &&
                          "ring-2 ring-ink-plum ring-offset-1 font-bold shadow-xs"
                      )}
                    >
                      <span className="text-xs font-bold leading-none tabular-nums">
                        {dayNum}
                      </span>
                      {day.unitsCompleted > 0 && (
                        <span className="mt-0.5 text-[10px] font-semibold leading-none opacity-95 tabular-nums">
                          +{day.unitsCompleted}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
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
                  "inline-block size-3.5 rounded-[4px] border",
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
            className="space-y-3 rounded-2xl border border-border-warm bg-canvas-peach/55 p-4"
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
                <Badge className="bg-ink-plum font-semibold text-white hover:bg-ink-plum">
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
                    <div className="shrink-0 space-y-1 text-right">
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
