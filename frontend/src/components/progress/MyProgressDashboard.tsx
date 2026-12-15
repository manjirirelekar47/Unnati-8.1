"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Clock3,
  IndianRupee,
  PackageCheck,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  TrendingUp,
  UserRound,
  Users,
  Wallet,
} from "lucide-react";
import { ContributionHeatmap } from "@/components/progress/ContributionHeatmap";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { apiClient } from "@/lib/api";
import { formatInrAmount, formatShortDate } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import {
  formatSkillOrSpecialtyDisplay,
  getProfilePageCopy,
  type ProfileSkillId,
} from "@/lib/profile-i18n";
import { formatMonthLabel, PROGRESS_COPY } from "@/lib/progress-i18n";
import { useRole } from "@/lib/role-context";
import { cn } from "@/lib/utils";
import {
  localizeOrderTitle,
  localizeUnitLabel,
} from "@/lib/workspace-pages-i18n";
import type {
  MemberProgressResponse,
  ProgressPaymentStatus,
  ProgressWorkQualityStatus,
} from "@/types/api";

async function resizePhotoToAvatarDataUrl(file: File): Promise<string> {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return "";
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Could not read selected image."));
      el.src = objectUrl;
    });
    const size = 192;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (!ctx) return "";
    const minSide = Math.min(img.width, img.height);
    const sx = (img.width - minSide) / 2;
    const sy = (img.height - minSide) / 2;
    ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
    return canvas.toDataURL("image/jpeg", 0.78);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function getInitials(name: string): string {
  const cleaned = (name || "")
    .replace(/\([^)]*\)/g, " ")
    .replace(/[^\p{L}\p{N}\s]/gu, " ");
  const parts = cleaned.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "U";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  const firstChar = Array.from(parts[0])[0] ?? "";
  const secondChar = Array.from(parts[parts.length - 1])[0] ?? "";
  return `${firstChar}${secondChar}`.toUpperCase();
}

const QUALITY_BADGE_CLASSES: Record<ProgressWorkQualityStatus, string> = {
  approved: "border-[#BDD3B9] bg-[#E6EFE4] text-[#244D32]",
  rework_pending: "border-[#E2C98A] bg-[#FBF2DB] text-[#7D510D]",
  rejected: "border-destructive/40 bg-destructive/10 text-destructive",
  pending_check: "border-border-warm bg-canvas-peach text-ink-plum",
};

const PAYMENT_BADGE_CLASSES: Record<ProgressPaymentStatus, string> = {
  verified_paid: "border-[#BDD3B9] bg-[#E6EFE4] text-[#244D32]",
  awaiting_cash_confirm: "border-[#E2C98A] bg-[#FBF2DB] text-[#7D510D]",
  pending: "border-accent-terracotta/50 bg-[#FDECEC] text-ink-plum",
  awaiting_group_approval: "border-border-warm bg-canvas-peach text-ink-body",
};

function pickNextSelectedDate(
  prev: string | null,
  heatmapDays: MemberProgressResponse["heatmapDays"]
): string | null {
  if (prev && heatmapDays.some((d) => d.date === prev)) {
    return prev;
  }
  const latestActive = [...heatmapDays]
    .reverse()
    .find((d) => d.unitsCompleted > 0);
  return latestActive?.date ?? heatmapDays[heatmapDays.length - 1]?.date ?? null;
}

export function MyProgressDashboard() {
  const { locale, t } = useI18n();
  const { role } = useRole();
  const copy = PROGRESS_COPY[locale];
  const profileCopy = useMemo(() => getProfilePageCopy(locale), [locale]);

  const [selectedYear, setSelectedYear] = useState<number | null>(null);
  const [selectedMonth, setSelectedMonth] = useState<number | null>(null);
  const [selectedMemberId, setSelectedMemberId] = useState<string>("");
  const [selectedDate, setSelectedDate] = useState<string | null>(null);

  const [data, setData] = useState<MemberProgressResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [photoUploading, setPhotoUploading] = useState<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const effectiveMemberId = role === "leader" ? selectedMemberId : "";

  const loadProgress = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.getMemberProgress({
        memberId: effectiveMemberId || undefined,
        year: selectedYear,
        month: selectedMonth,
        role,
        locale,
      });
      setData(res);
      setSelectedDate((prev) => pickNextSelectedDate(prev, res.heatmapDays));
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : copy.errorTitle);
    } finally {
      setLoading(false);
    }
  }, [copy.errorTitle, effectiveMemberId, locale, role, selectedMonth, selectedYear]);

  useEffect(() => {
    let active = true;
    apiClient
      .getMemberProgress({
        memberId: effectiveMemberId || undefined,
        year: selectedYear,
        month: selectedMonth,
        role,
        locale,
      })
      .then((res) => {
        if (!active) return;
        setError(null);
        setData(res);
        setSelectedDate((prev) => pickNextSelectedDate(prev, res.heatmapDays));
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error && err.message ? err.message : copy.errorTitle);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [copy.errorTitle, effectiveMemberId, locale, role, selectedMonth, selectedYear]);

  const handlePhotoChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || photoUploading) return;
    setPhotoUploading(true);
    try {
      const dataUrl = await resizePhotoToAvatarDataUrl(file);
      if (dataUrl) {
        await apiClient.updateMyProfile({ photo_url: dataUrl }, { role, locale });
        await loadProgress();
      }
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : copy.errorTitle);
    } finally {
      setPhotoUploading(false);
    }
  };

  const isViewingSelf =
    !data?.canInspectGroup ||
    !effectiveMemberId ||
    effectiveMemberId === data.profile.memberId;

  const availableYearOptions = useMemo(() => {
    const years = data?.availableYears ?? [new Date().getFullYear()];
    return Array.from(new Set(years)).sort((a, b) => b - a);
  }, [data?.availableYears]);

  const roleDisplayLabel = useMemo(() => {
    if (!data) return "";
    if (data.profile.role === "leader") return t.roles.leader;
    if (data.profile.role === "checker") return t.roles.quality_checker;
    return t.roles.member;
  }, [data, t.roles]);

  const resolvedSkillLabels = useMemo(() => {
    if (!data) return [];
    return data.profile.skills.map(
      (s) =>
        profileCopy.skillLabels[s.name as ProfileSkillId] ??
        formatSkillOrSpecialtyDisplay(s.name)
    );
  }, [data, profileCopy.skillLabels]);

  const unapprovedEstimated = Number(
    data?.summary.unapprovedEstimatedEarnings ?? "0"
  );

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* Header + Monthly/Yearly Filter Controls */}
      <section className="flex flex-col gap-4 rounded-2xl border border-border-warm bg-surface-ivory p-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1.5">
          <Badge
            variant="outline"
            className="border-accent-blush bg-accent-blush/20 text-xs font-semibold text-ink-plum"
          >
            <TrendingUp className="mr-1.5 size-3.5 text-accent-terracotta" />
            {copy.eyebrow}
          </Badge>
          <h1 className="font-serif text-2xl font-bold tracking-tight text-ink-plum sm:text-3xl">
            {copy.title}
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-ink-body">
            {copy.subtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Year Filter */}
          <label className="sr-only" htmlFor="progress-year-filter">
            {copy.filters.yearLabel}
          </label>
          <select
            id="progress-year-filter"
            aria-label={copy.filters.yearLabel}
            data-testid="progress-year-filter"
            value={selectedYear === null ? "" : String(selectedYear)}
            onChange={(e) => {
              const raw = e.target.value;
              setSelectedYear(raw ? Number(raw) : null);
            }}
            className="h-11 rounded-full border border-border-warm bg-[#FFFDFB] px-3.5 text-xs font-semibold text-ink-plum focus:border-accent-terracotta focus:outline-none sm:h-9"
          >
            <option value="">{copy.filters.allYears}</option>
            {availableYearOptions.map((yr) => (
              <option key={yr} value={yr}>
                {yr}
              </option>
            ))}
          </select>

          {/* Month Filter */}
          <label className="sr-only" htmlFor="progress-month-filter">
            {copy.filters.monthLabel}
          </label>
          <select
            id="progress-month-filter"
            aria-label={copy.filters.monthLabel}
            data-testid="progress-month-filter"
            value={selectedMonth === null ? "" : String(selectedMonth)}
            onChange={(e) => {
              const raw = e.target.value;
              setSelectedMonth(raw ? Number(raw) : null);
            }}
            className="h-11 rounded-full border border-border-warm bg-[#FFFDFB] px-3.5 text-xs font-semibold text-ink-plum focus:border-accent-terracotta focus:outline-none sm:h-9"
          >
            <option value="">{copy.filters.allMonths}</option>
            {Array.from({ length: 12 }, (_, idx) => idx + 1).map((m) => (
              <option key={m} value={m}>
                {formatMonthLabel(m, locale)}
              </option>
            ))}
          </select>

          <Button
            type="button"
            variant="outline"
            onClick={() => void loadProgress()}
            disabled={loading}
            className="h-11 rounded-full border-border-warm bg-[#FFFDFB] px-4 text-xs font-semibold text-ink-plum hover:bg-canvas-peach sm:h-9"
          >
            <RefreshCw className={cn("size-3.5", loading && "animate-spin")} />
            <span>{copy.refreshBtn}</span>
          </Button>
        </div>
      </section>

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
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void loadProgress()}
            className="rounded-full"
          >
            {copy.retryBtn}
          </Button>
        </div>
      )}

      {loading && !data ? (
        <Card className="rounded-2xl border-border-warm bg-surface-ivory shadow-none">
          <CardContent className="py-12 text-center text-sm text-ink-body">
            {copy.loadingLabel}
          </CardContent>
        </Card>
      ) : (
        data && (
          <>
            {/* Member Profile Card + Leader SHG Switcher */}
            <Card
              data-testid="progress-member-profile-card"
              className="rounded-2xl border-border-warm bg-surface-ivory shadow-none"
            >
              <CardContent className="flex flex-col gap-5 pt-4 md:flex-row md:items-center md:justify-between">
                <div className="flex items-start gap-4">
                  {/* Member Photo / Monogram Portrait */}
                  <div className="relative shrink-0">
                    <div className="flex size-16 items-center justify-center overflow-hidden rounded-2xl border border-border-warm bg-canvas-peach text-lg font-bold text-ink-plum sm:size-20">
                      {data.profile.photoUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={data.profile.photoUrl}
                          alt={data.profile.name}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <span aria-hidden="true">
                          {getInitials(data.profile.name)}
                        </span>
                      )}
                    </div>
                    {isViewingSelf && (
                      <>
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept="image/*"
                          onChange={(e) => void handlePhotoChange(e)}
                          className="sr-only"
                          aria-label={copy.profile.uploadPhotoBtn}
                        />
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          disabled={photoUploading}
                          title={copy.profile.uploadPhotoBtn}
                          aria-label={copy.profile.uploadPhotoBtn}
                          className="mt-1.5 inline-flex w-full items-center justify-center gap-1 rounded-full border border-border-warm bg-surface-ivory px-2 py-1 text-[10px] font-semibold text-ink-plum hover:bg-canvas-peach"
                        >
                          <Camera className="size-3" />
                          <span>
                            {photoUploading
                              ? copy.profile.updatingPhoto
                              : copy.profile.uploadPhotoBtn}
                          </span>
                        </button>
                      </>
                    )}
                  </div>

                  {/* Name, SHG Group, Availability & Skills */}
                  <div className="min-w-0 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-xl font-bold text-ink-plum">
                        {data.profile.name}
                      </h2>
                      <Badge
                        variant="outline"
                        className="border-accent-terracotta/50 bg-accent-blush/20 text-xs font-semibold text-ink-plum"
                      >
                        {roleDisplayLabel}
                      </Badge>
                      <Badge
                        variant="outline"
                        className={
                          data.profile.availableForOrders
                            ? "border-[#BDD3B9] bg-[#E6EFE4] text-xs font-semibold text-[#244D32]"
                            : "border-border-warm bg-canvas-peach text-xs font-semibold text-ink-body"
                        }
                      >
                        {data.profile.availableForOrders
                          ? copy.profile.availableLabel
                          : copy.profile.onLeaveLabel}
                      </Badge>
                    </div>

                    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-body">
                      <span>
                        <strong className="font-semibold text-ink-plum">
                          {copy.profile.shgLabel}:
                        </strong>{" "}
                        {data.profile.shgName}
                        {data.profile.villageArea ? ` · ${data.profile.villageArea}` : ""}
                      </span>
                      <span>·</span>
                      <span>{copy.profile.dailyHoursLabel(data.profile.dailyHours)}</span>
                    </p>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-semibold text-ink-plum">
                        {copy.profile.skillsLabel}:
                      </span>
                      {resolvedSkillLabels.length === 0 ? (
                        <span className="text-xs text-muted-foreground">
                          {copy.profile.noSkillsYet}
                        </span>
                      ) : (
                        resolvedSkillLabels.map((label, idx) => (
                          <Badge
                            key={`${label}-${idx}`}
                            variant="outline"
                            className="border-border-warm bg-canvas-peach/65 text-xs font-medium text-ink-plum"
                          >
                            {label}
                          </Badge>
                        ))
                      )}
                    </div>
                  </div>
                </div>

                {/* Right Controls: Leader Member Switcher OR Profile Shortcut */}
                <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:items-center md:flex-col md:items-end">
                  {data.canInspectGroup && data.groupMembers.length > 0 && (
                    <div className="flex flex-col gap-1">
                      <label
                        htmlFor="progress-member-select"
                        className="text-[11px] font-semibold text-ink-plum"
                      >
                        <Users className="mr-1 inline size-3.5 text-accent-terracotta" />
                        {copy.filters.memberSwitchLabel}
                      </label>
                      <select
                        id="progress-member-select"
                        data-testid="progress-member-select"
                        value={selectedMemberId || data.profile.memberId}
                        onChange={(e) => setSelectedMemberId(e.target.value)}
                        className="h-11 rounded-xl border border-border-warm bg-[#FFFDFB] px-3 text-xs font-semibold text-ink-plum focus:border-accent-terracotta focus:outline-none sm:h-9"
                      >
                        {data.groupMembers.map((m) => (
                          <option key={m.memberId} value={m.memberId}>
                            {m.name} (
                            {m.role === "leader"
                              ? t.roles.leader
                              : m.role === "checker"
                              ? t.roles.quality_checker
                              : t.roles.member}
                            )
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <Button
                    variant="outline"
                    size="sm"
                    nativeButton={false}
                    render={<Link href="/profile" />}
                    className="h-11 rounded-full border-border-warm bg-[#FFFDFB] px-4 text-xs font-semibold text-ink-plum hover:bg-canvas-peach sm:h-9"
                  >
                    <UserRound className="size-3.5 text-accent-terracotta" />
                    <span>{copy.profile.editProfileLink}</span>
                  </Button>
                </div>
              </CardContent>
            </Card>

            {/* Authorized Leader SHG-Level Visibility Banner */}
            {data.canInspectGroup && data.shgOverview && (
              <Card
                data-testid="progress-shg-overview-card"
                className="rounded-2xl border-border-warm bg-canvas-peach/55 shadow-none"
              >
                <CardContent className="flex flex-col gap-3 pt-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-0.5">
                    <p className="flex items-center gap-1.5 text-xs font-bold text-ink-plum">
                      <Sparkles className="size-3.5 text-accent-terracotta" />
                      <span>{copy.shgBanner.title}</span>
                    </p>
                    <p className="text-xs text-ink-body">
                      {copy.shgBanner.membersCount(data.shgOverview.activeMembersCount)}
                    </p>
                  </div>
                  <div className="grid grid-cols-2 gap-3 text-xs sm:flex sm:flex-wrap sm:items-center sm:gap-5">
                    <div>
                      <p className="text-muted-foreground">{copy.shgBanner.workCompleted}</p>
                      <p className="font-bold text-ink-plum tabular-nums">
                        {data.shgOverview.totalWorkCompleted}
                      </p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">{copy.shgBanner.approvedEarnings}</p>
                      <p className="font-mono font-bold text-ink-plum tabular-nums">
                        {formatInrAmount(data.shgOverview.totalApprovedEarnings)}
                      </p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">{copy.shgBanner.received}</p>
                      <p className="font-mono font-bold text-[#244D32] tabular-nums">
                        {formatInrAmount(data.shgOverview.totalAmountReceived)}
                      </p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">{copy.shgBanner.pending}</p>
                      <p className="font-mono font-bold text-accent-terracotta tabular-nums">
                        {formatInrAmount(data.shgOverview.pendingBalance)}
                      </p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            )}

            {/* 4 Monthly / Filtered Summary KPI Cards */}
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Card
                data-testid="progress-card-work-completed"
                className="rounded-2xl border-border-warm bg-surface-ivory shadow-none"
              >
                <CardHeader className="pb-2">
                  <CardDescription className="flex items-center gap-1.5 text-xs font-semibold text-ink-body">
                    <PackageCheck className="size-4 text-[#244D32]" />
                    <span>{copy.cards.workCompletedTitle}</span>
                  </CardDescription>
                  <CardTitle className="font-mono text-2xl font-bold text-ink-plum tabular-nums">
                    {data.summary.totalWorkCompleted}
                  </CardTitle>
                </CardHeader>
                <CardContent className="text-xs text-muted-foreground">
                  {copy.cards.workCompletedHint(data.summary.totalAcceptedUnits)}
                </CardContent>
              </Card>

              <Card
                data-testid="progress-card-approved-earnings"
                className="rounded-2xl border-border-warm bg-surface-ivory shadow-none"
              >
                <CardHeader className="pb-2">
                  <CardDescription className="flex items-center gap-1.5 text-xs font-semibold text-ink-body">
                    <ClipboardCheck className="size-4 text-accent-terracotta" />
                    <span>{copy.cards.approvedEarningsTitle}</span>
                  </CardDescription>
                  <CardTitle className="font-mono text-2xl font-bold text-ink-plum tabular-nums">
                    {formatInrAmount(data.summary.totalApprovedEarnings)}
                  </CardTitle>
                </CardHeader>
                <CardContent className="text-xs text-muted-foreground">
                  {copy.cards.approvedEarningsHint}
                </CardContent>
              </Card>

              <Card
                data-testid="progress-card-amount-received"
                className="rounded-2xl border-[#BDD3B9] bg-[#E6EFE4]/55 shadow-none"
              >
                <CardHeader className="pb-2">
                  <CardDescription className="flex items-center gap-1.5 text-xs font-semibold text-[#244D32]">
                    <CheckCircle2 className="size-4 text-[#244D32]" />
                    <span>{copy.cards.amountReceivedTitle}</span>
                  </CardDescription>
                  <CardTitle className="font-mono text-2xl font-bold text-[#244D32] tabular-nums">
                    {formatInrAmount(data.summary.totalAmountReceived)}
                  </CardTitle>
                </CardHeader>
                <CardContent className="text-xs text-[#244D32]/85">
                  {copy.cards.amountReceivedHint}
                </CardContent>
              </Card>

              <Card
                data-testid="progress-card-pending-balance"
                className="rounded-2xl border-border-warm bg-surface-ivory shadow-none"
              >
                <CardHeader className="pb-2">
                  <CardDescription className="flex items-center gap-1.5 text-xs font-semibold text-ink-body">
                    <Wallet className="size-4 text-accent-terracotta" />
                    <span>{copy.cards.pendingBalanceTitle}</span>
                  </CardDescription>
                  <CardTitle className="font-mono text-2xl font-bold text-ink-plum tabular-nums">
                    {formatInrAmount(data.summary.pendingBalance)}
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-1 text-xs text-muted-foreground">
                  <p>{copy.cards.pendingBalanceHint}</p>
                  {unapprovedEstimated > 0 && (
                    <p className="text-[11px] font-medium text-[#7D510D]">
                      {copy.cards.unapprovedNote(formatInrAmount(unapprovedEstimated))}
                    </p>
                  )}
                </CardContent>
              </Card>
            </div>

            {/* GitHub-Style Calendar Contribution Graph */}
            <ContributionHeatmap
              days={data.heatmapDays}
              selectedDate={selectedDate}
              onSelectDate={setSelectedDate}
              locale={locale}
              copy={copy.heatmap}
            />

            {/* Work History */}
            <Card
              data-testid="progress-work-history-card"
              className="rounded-2xl border-border-warm bg-surface-ivory shadow-none"
            >
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-lg font-bold text-ink-plum">
                  <ClipboardCheck className="size-5 text-accent-terracotta" />
                  <span>{copy.workHistory.title}</span>
                </CardTitle>
                <CardDescription className="text-xs text-ink-body">
                  {copy.workHistory.subtitle}
                </CardDescription>
              </CardHeader>
              <CardContent>
                {data.workHistory.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-border-warm bg-canvas-peach/25 p-4 text-center text-xs text-muted-foreground">
                    {copy.workHistory.empty}
                  </p>
                ) : (
                  <>
                    {/* Mobile stacked cards */}
                    <div className="space-y-3 md:hidden">
                      {data.workHistory.map((item) => (
                        <article
                          key={item.id}
                          className="space-y-2 rounded-xl border border-border-warm bg-[#FFFDFB] p-3.5 text-xs"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="font-bold text-ink-plum">
                                {item.orderCode} ·{" "}
                                {localizeOrderTitle(item.orderTitle, locale)}
                              </p>
                              <p className="text-muted-foreground">
                                {formatShortDate(item.date, locale)} · {item.productName}
                              </p>
                            </div>
                            <Badge
                              variant="outline"
                              className={cn(
                                "shrink-0 text-[11px] font-semibold",
                                QUALITY_BADGE_CLASSES[item.qualityStatus]
                              )}
                            >
                              {copy.workHistory.statuses[item.qualityStatus]}
                            </Badge>
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-warm/60 pt-2">
                            <span>
                              {copy.workHistory.cols.quantity}:{" "}
                              <strong className="text-ink-plum">
                                {item.loggedQuantity}{" "}
                                {localizeUnitLabel(item.unitLabel, locale)}
                              </strong>{" "}
                              ({copy.workHistory.cols.accepted}: {item.acceptedQuantity})
                            </span>
                            <span className="font-mono font-bold text-ink-plum">
                              {formatInrAmount(item.estimatedEarnings)}
                            </span>
                          </div>
                        </article>
                      ))}
                    </div>

                    {/* Desktop semantic responsive table */}
                    <div
                      tabIndex={0}
                      role="region"
                      aria-label={copy.workHistory.title}
                      className="hidden overflow-x-auto md:block"
                    >
                      <table className="w-full border-collapse text-left text-xs">
                        <thead>
                          <tr className="border-b border-border-warm text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                            <th className="py-2.5 pr-4">{copy.workHistory.cols.date}</th>
                            <th className="py-2.5 pr-4">{copy.workHistory.cols.orderProduct}</th>
                            <th className="py-2.5 pr-4 text-right">{copy.workHistory.cols.quantity}</th>
                            <th className="py-2.5 pr-4 text-right">{copy.workHistory.cols.accepted}</th>
                            <th className="py-2.5 pr-4">{copy.workHistory.cols.qualityStatus}</th>
                            <th className="py-2.5 text-right">{copy.workHistory.cols.earnings}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border-warm/60">
                          {data.workHistory.map((item) => (
                            <tr key={item.id} className="hover:bg-canvas-peach/30">
                              <td className="py-3 pr-4 whitespace-nowrap text-ink-body">
                                {formatShortDate(item.date, locale)}
                              </td>
                              <td className="py-3 pr-4">
                                <p className="font-semibold text-ink-plum">
                                  {item.orderCode} ·{" "}
                                  {localizeOrderTitle(item.orderTitle, locale)}
                                </p>
                                <p className="text-[11px] text-muted-foreground">
                                  {item.productName}
                                </p>
                              </td>
                              <td className="py-3 pr-4 text-right font-mono font-semibold text-ink-plum tabular-nums">
                                {item.loggedQuantity}{" "}
                                {localizeUnitLabel(item.unitLabel, locale)}
                              </td>
                              <td className="py-3 pr-4 text-right font-mono font-semibold text-[#244D32] tabular-nums">
                                {item.acceptedQuantity}
                              </td>
                              <td className="py-3 pr-4">
                                <Badge
                                  variant="outline"
                                  className={cn(
                                    "text-[11px] font-semibold",
                                    QUALITY_BADGE_CLASSES[item.qualityStatus]
                                  )}
                                >
                                  {copy.workHistory.statuses[item.qualityStatus]}
                                </Badge>
                              </td>
                              <td className="py-3 text-right font-mono font-bold text-ink-plum tabular-nums">
                                {formatInrAmount(item.estimatedEarnings)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </CardContent>
            </Card>

            {/* Payment History */}
            <Card
              data-testid="progress-payment-history-card"
              className="rounded-2xl border-border-warm bg-surface-ivory shadow-none"
            >
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-lg font-bold text-ink-plum">
                  <IndianRupee className="size-5 text-[#244D32]" />
                  <span>{copy.paymentHistory.title}</span>
                </CardTitle>
                <CardDescription className="text-xs text-ink-body">
                  {copy.paymentHistory.subtitle}
                </CardDescription>
              </CardHeader>
              <CardContent>
                {data.paymentHistory.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-border-warm bg-canvas-peach/25 p-4 text-center text-xs text-muted-foreground">
                    {copy.paymentHistory.empty}
                  </p>
                ) : (
                  <>
                    {/* Mobile stacked cards */}
                    <div className="space-y-3 md:hidden">
                      {data.paymentHistory.map((p) => (
                        <article
                          key={p.id}
                          className="space-y-2 rounded-xl border border-border-warm bg-[#FFFDFB] p-3.5 text-xs"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="font-bold text-ink-plum">
                                {p.orderCode} ·{" "}
                                {localizeOrderTitle(p.orderTitle, locale)}
                              </p>
                              <p className="text-muted-foreground">
                                {formatShortDate(p.confirmedAt || p.paidAt || p.date, locale)}
                              </p>
                            </div>
                            <Badge
                              variant="outline"
                              className={cn(
                                "shrink-0 text-[11px] font-semibold",
                                PAYMENT_BADGE_CLASSES[p.status]
                              )}
                            >
                              {copy.paymentHistory.statuses[p.status]}
                            </Badge>
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-warm/60 pt-2">
                            <span className="text-muted-foreground">
                              {p.paymentMode === "upi"
                                ? copy.paymentHistory.modeUpi
                                : copy.paymentHistory.modeCash}
                              {p.utrReference ? ` · UTR ${p.utrReference}` : ""}
                            </span>
                            <span className="font-mono font-bold text-ink-plum">
                              {formatInrAmount(p.amount)}
                            </span>
                          </div>
                        </article>
                      ))}
                    </div>

                    {/* Desktop semantic table */}
                    <div
                      tabIndex={0}
                      role="region"
                      aria-label={copy.paymentHistory.title}
                      className="hidden overflow-x-auto md:block"
                    >
                      <table className="w-full border-collapse text-left text-xs">
                        <thead>
                          <tr className="border-b border-border-warm text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                            <th className="py-2.5 pr-4">{copy.paymentHistory.cols.date}</th>
                            <th className="py-2.5 pr-4">{copy.paymentHistory.cols.order}</th>
                            <th className="py-2.5 pr-4">{copy.paymentHistory.cols.modeRef}</th>
                            <th className="py-2.5 pr-4">{copy.paymentHistory.cols.status}</th>
                            <th className="py-2.5 text-right">{copy.paymentHistory.cols.amount}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border-warm/60">
                          {data.paymentHistory.map((p) => (
                            <tr key={p.id} className="hover:bg-canvas-peach/30">
                              <td className="py-3 pr-4 whitespace-nowrap text-ink-body">
                                {formatShortDate(p.confirmedAt || p.paidAt || p.date, locale)}
                              </td>
                              <td className="py-3 pr-4 font-semibold text-ink-plum">
                                {p.orderCode} ·{" "}
                                {localizeOrderTitle(p.orderTitle, locale)}
                              </td>
                              <td className="py-3 pr-4 text-ink-body">
                                <span className="font-medium">
                                  {p.paymentMode === "upi"
                                    ? copy.paymentHistory.modeUpi
                                    : copy.paymentHistory.modeCash}
                                </span>
                                {p.utrReference ? (
                                  <span className="ml-1.5 font-mono text-[11px] text-muted-foreground">
                                    ({p.utrReference})
                                  </span>
                                ) : p.upiId ? (
                                  <span className="ml-1.5 text-[11px] text-muted-foreground">
                                    ({p.upiId})
                                  </span>
                                ) : null}
                              </td>
                              <td className="py-3 pr-4">
                                <Badge
                                  variant="outline"
                                  className={cn(
                                    "inline-flex items-center gap-1 text-[11px] font-semibold",
                                    PAYMENT_BADGE_CLASSES[p.status]
                                  )}
                                >
                                  {p.status === "verified_paid" ? (
                                    <CheckCircle2 className="size-3" />
                                  ) : p.status === "awaiting_cash_confirm" ? (
                                    <Clock3 className="size-3" />
                                  ) : (
                                    <ShieldAlert className="size-3" />
                                  )}
                                  {copy.paymentHistory.statuses[p.status]}
                                </Badge>
                              </td>
                              <td className="py-3 text-right font-mono font-bold text-ink-plum tabular-nums">
                                {formatInrAmount(p.amount)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </CardContent>
            </Card>
          </>
        )
      )}
    </div>
  );
}
