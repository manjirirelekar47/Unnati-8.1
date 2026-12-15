"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  CheckCircle2,
  ClipboardCheck,
  Clock3,
  IndianRupee,
  PackageCheck,
  RefreshCw,
  ShieldAlert,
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
  ProgressPaymentHistoryItem,
  ProgressPaymentStatus,
  ProgressWorkHistoryItem,
  ProgressWorkQualityStatus,
} from "@/types/api";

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

type LedgerTab = "combined" | "work" | "payments";

interface CombinedOrderRow {
  orderId: string;
  orderCode: string;
  orderTitle: string;
  productName: string;
  latestDate: string;
  loggedQuantity: number;
  acceptedQuantity: number;
  unitLabel: string;
  qualityStatus: ProgressWorkQualityStatus | null;
  workEarnings: string;
  payment: ProgressPaymentHistoryItem | null;
}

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
  const [ledgerTab, setLedgerTab] = useState<LedgerTab>("combined");

  const [data, setData] = useState<MemberProgressResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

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

  const combinedRows = useMemo<CombinedOrderRow[]>(() => {
    if (!data) return [];
    const byOrder = new Map<
      string,
      {
        workItems: ProgressWorkHistoryItem[];
        payment: ProgressPaymentHistoryItem | null;
      }
    >();

    for (const w of data.workHistory) {
      const existing = byOrder.get(w.orderId) ?? { workItems: [], payment: null };
      existing.workItems.push(w);
      byOrder.set(w.orderId, existing);
    }
    for (const p of data.paymentHistory) {
      const existing = byOrder.get(p.orderId) ?? { workItems: [], payment: null };
      existing.payment = p;
      byOrder.set(p.orderId, existing);
    }

    const rows: CombinedOrderRow[] = [];
    for (const [orderId, bucket] of byOrder.entries()) {
      const firstWork = bucket.workItems[0];
      const pay = bucket.payment;
      const loggedQuantity = bucket.workItems.reduce(
        (sum, it) => sum + it.loggedQuantity,
        0
      );
      const acceptedQuantity = bucket.workItems.reduce(
        (sum, it) => sum + it.acceptedQuantity,
        0
      );
      const earningsPaise = bucket.workItems.reduce(
        (sum, it) => sum + Math.round((Number(it.estimatedEarnings) || 0) * 100),
        0
      );
      const latestDate =
        pay?.confirmedAt ||
        pay?.paidAt ||
        firstWork?.date ||
        pay?.date ||
        "";

      rows.push({
        orderId,
        orderCode: firstWork?.orderCode ?? pay?.orderCode ?? "",
        orderTitle: firstWork?.orderTitle ?? pay?.orderTitle ?? "",
        productName: firstWork?.productName ?? pay?.orderTitle ?? "",
        latestDate,
        loggedQuantity,
        acceptedQuantity,
        unitLabel: firstWork?.unitLabel ?? "units",
        qualityStatus: firstWork?.qualityStatus ?? null,
        workEarnings: (earningsPaise / 100).toFixed(2),
        payment: pay,
      });
    }

    return rows.sort((a, b) => b.latestDate.localeCompare(a.latestDate));
  }, [data]);

  const unapprovedEstimated = Number(
    data?.summary.unapprovedEstimatedEarnings ?? "0"
  );

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      {/* Header + Yearly / Monthly Filters */}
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
            {/* Compact Member Context Strip + Leader Inspect SHG Member Selector */}
            <div
              data-testid="progress-member-profile-card"
              className="flex flex-col gap-3 rounded-2xl border border-border-warm bg-surface-ivory p-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border-warm bg-canvas-peach text-sm font-bold text-ink-plum">
                  {data.profile.photoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={data.profile.photoUrl}
                      alt={data.profile.name}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <span aria-hidden="true">{getInitials(data.profile.name)}</span>
                  )}
                </div>

                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="truncate text-base font-bold text-ink-plum">
                      {data.profile.name}
                    </h2>
                    <Badge
                      variant="outline"
                      className="border-accent-terracotta/45 bg-accent-blush/20 text-[11px] font-semibold text-ink-plum"
                    >
                      {roleDisplayLabel}
                    </Badge>
                    <span className="text-xs text-ink-body/80">
                      {data.profile.shgName}
                    </span>
                  </div>

                  {resolvedSkillLabels.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {resolvedSkillLabels.slice(0, 3).map((label, idx) => (
                        <span
                          key={`${label}-${idx}`}
                          className="rounded-full border border-border-warm/80 bg-canvas-peach/60 px-2 py-0.5 text-[11px] font-medium text-ink-plum"
                        >
                          {label}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                {data.canInspectGroup && data.groupMembers.length > 0 && (
                  <div className="flex items-center gap-2">
                    <label
                      htmlFor="progress-member-select"
                      className="text-xs font-semibold text-ink-plum whitespace-nowrap"
                    >
                      <Users className="mr-1 inline size-3.5 text-accent-terracotta" />
                      {copy.filters.memberSwitchLabel}:
                    </label>
                    <select
                      id="progress-member-select"
                      data-testid="progress-member-select"
                      value={selectedMemberId || data.profile.memberId}
                      onChange={(e) => setSelectedMemberId(e.target.value)}
                      className="h-11 rounded-full border border-border-warm bg-[#FFFDFB] px-3 text-xs font-semibold text-ink-plum focus:border-accent-terracotta focus:outline-none sm:h-9"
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

                <Link
                  href="/profile"
                  className="inline-flex min-h-11 items-center gap-1 rounded-full border border-border-warm bg-[#FFFDFB] px-3 text-xs font-semibold text-ink-plum transition hover:bg-canvas-peach sm:min-h-9"
                >
                  <UserRound className="size-3.5 text-accent-terracotta" />
                  <span>{copy.ledger.viewProfileLink}</span>
                </Link>
              </div>
            </div>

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
                <CardContent className="space-y-1 text-xs text-muted-foreground">
                  <p>{copy.cards.approvedEarningsHint}</p>
                  {unapprovedEstimated > 0 && (
                    <p className="text-[11px] font-medium text-[#7D510D]">
                      {copy.cards.unapprovedNote(formatInrAmount(unapprovedEstimated))}
                    </p>
                  )}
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
                <CardContent className="text-xs text-muted-foreground">
                  {copy.cards.pendingBalanceHint}
                </CardContent>
              </Card>
            </div>

            {/* Phone-First Monthly Green Activity Calendar */}
            <ContributionHeatmap
              days={data.heatmapDays}
              selectedDate={selectedDate}
              onSelectDate={setSelectedDate}
              locale={locale}
              copy={copy.heatmap}
            />

            {/* Unified Order Work & Payout Timeline (Eliminates Repeated Separate Tables) */}
            <Card
              data-testid="progress-unified-ledger-card"
              className="rounded-2xl border-border-warm bg-surface-ivory shadow-none"
            >
              <CardHeader className="pb-3">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-1">
                    <CardTitle className="flex items-center gap-2 text-lg font-bold text-ink-plum">
                      <IndianRupee className="size-5 text-[#244D32]" />
                      <span>{copy.ledger.title}</span>
                    </CardTitle>
                    <CardDescription className="text-xs text-ink-body">
                      {copy.ledger.subtitle}
                    </CardDescription>
                  </div>

                  <div
                    role="tablist"
                    aria-label={copy.ledger.title}
                    className="inline-flex rounded-full border border-border-warm bg-canvas-peach/45 p-1 text-xs"
                  >
                    {(
                      [
                        { id: "combined", label: copy.ledger.tabCombined },
                        { id: "work", label: copy.ledger.tabWork },
                        { id: "payments", label: copy.ledger.tabPayments },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={ledgerTab === tab.id}
                        onClick={() => setLedgerTab(tab.id)}
                        className={cn(
                          "rounded-full px-3 py-1.5 font-semibold transition",
                          ledgerTab === tab.id
                            ? "bg-ink-plum text-white shadow-2xs"
                            : "text-ink-plum hover:bg-surface-ivory/80"
                        )}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </div>
              </CardHeader>

              <CardContent>
                {ledgerTab === "combined" && (
                  <>
                    {combinedRows.length === 0 ? (
                      <p className="rounded-xl border border-dashed border-border-warm bg-canvas-peach/25 p-4 text-center text-xs text-muted-foreground">
                        {copy.ledger.empty}
                      </p>
                    ) : (
                      <div className="space-y-3">
                        {combinedRows.map((row) => (
                          <article
                            key={row.orderId}
                            className="flex flex-col gap-3 rounded-xl border border-border-warm bg-[#FFFDFB] p-4 text-xs sm:flex-row sm:items-center sm:justify-between"
                          >
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-bold text-ink-plum">
                                  {row.orderCode} ·{" "}
                                  {localizeOrderTitle(row.orderTitle, locale)}
                                </span>
                                <span className="text-muted-foreground">
                                  {formatShortDate(row.latestDate, locale)}
                                </span>
                              </div>

                              <div className="flex flex-wrap items-center gap-2 text-ink-body">
                                <span>
                                  {row.loggedQuantity}{" "}
                                  {localizeUnitLabel(row.unitLabel, locale)} (
                                  {copy.workHistory.cols.accepted}:{" "}
                                  <strong className="text-[#244D32]">
                                    {row.acceptedQuantity}
                                  </strong>
                                  )
                                </span>
                                {row.qualityStatus && (
                                  <Badge
                                    variant="outline"
                                    className={cn(
                                      "text-[11px] font-semibold",
                                      QUALITY_BADGE_CLASSES[row.qualityStatus]
                                    )}
                                  >
                                    {copy.workHistory.statuses[row.qualityStatus]}
                                  </Badge>
                                )}
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-warm/60 pt-2 sm:border-t-0 sm:pt-0 sm:flex-col sm:items-end">
                              <div className="flex items-center gap-2">
                                {row.payment && (
                                  <span className="text-[11px] text-muted-foreground">
                                    {row.payment.paymentMode === "upi"
                                      ? copy.paymentHistory.modeUpi
                                      : copy.paymentHistory.modeCash}
                                    {row.payment.utrReference
                                      ? ` · ${row.payment.utrReference}`
                                      : row.payment.upiId
                                      ? ` · ${row.payment.upiId}`
                                      : ""}
                                  </span>
                                )}
                                <span className="font-mono text-sm font-bold text-ink-plum tabular-nums">
                                  {formatInrAmount(
                                    row.payment?.amount ?? row.workEarnings
                                  )}
                                </span>
                              </div>

                              {row.payment && (
                                <Badge
                                  variant="outline"
                                  className={cn(
                                    "inline-flex items-center gap-1 text-[11px] font-semibold",
                                    PAYMENT_BADGE_CLASSES[row.payment.status]
                                  )}
                                >
                                  {row.payment.status === "verified_paid" ? (
                                    <CheckCircle2 className="size-3" />
                                  ) : row.payment.status ===
                                    "awaiting_cash_confirm" ? (
                                    <Clock3 className="size-3" />
                                  ) : (
                                    <ShieldAlert className="size-3" />
                                  )}
                                  {copy.paymentHistory.statuses[row.payment.status]}
                                </Badge>
                              )}
                            </div>
                          </article>
                        ))}
                      </div>
                    )}
                  </>
                )}

                {ledgerTab === "work" && (
                  <>
                    {data.workHistory.length === 0 ? (
                      <p className="rounded-xl border border-dashed border-border-warm bg-canvas-peach/25 p-4 text-center text-xs text-muted-foreground">
                        {copy.workHistory.empty}
                      </p>
                    ) : (
                      <div className="space-y-3">
                        {data.workHistory.map((item) => (
                          <article
                            key={item.id}
                            className="flex flex-col gap-2 rounded-xl border border-border-warm bg-[#FFFDFB] p-3.5 text-xs sm:flex-row sm:items-center sm:justify-between"
                          >
                            <div>
                              <p className="font-bold text-ink-plum">
                                {item.orderCode} ·{" "}
                                {localizeOrderTitle(item.orderTitle, locale)}
                              </p>
                              <p className="text-muted-foreground">
                                {formatShortDate(item.date, locale)} ·{" "}
                                {item.productName} · {item.loggedQuantity}{" "}
                                {localizeUnitLabel(item.unitLabel, locale)} (
                                {copy.workHistory.cols.accepted}:{" "}
                                {item.acceptedQuantity})
                              </p>
                            </div>
                            <div className="flex items-center gap-2">
                              <Badge
                                variant="outline"
                                className={cn(
                                  "text-[11px] font-semibold",
                                  QUALITY_BADGE_CLASSES[item.qualityStatus]
                                )}
                              >
                                {copy.workHistory.statuses[item.qualityStatus]}
                              </Badge>
                              <span className="font-mono font-bold text-ink-plum tabular-nums">
                                {formatInrAmount(item.estimatedEarnings)}
                              </span>
                            </div>
                          </article>
                        ))}
                      </div>
                    )}
                  </>
                )}

                {ledgerTab === "payments" && (
                  <>
                    {data.paymentHistory.length === 0 ? (
                      <p className="rounded-xl border border-dashed border-border-warm bg-canvas-peach/25 p-4 text-center text-xs text-muted-foreground">
                        {copy.paymentHistory.empty}
                      </p>
                    ) : (
                      <div className="space-y-3">
                        {data.paymentHistory.map((p) => (
                          <article
                            key={p.id}
                            className="flex flex-col gap-2 rounded-xl border border-border-warm bg-[#FFFDFB] p-3.5 text-xs sm:flex-row sm:items-center sm:justify-between"
                          >
                            <div>
                              <p className="font-bold text-ink-plum">
                                {p.orderCode} ·{" "}
                                {localizeOrderTitle(p.orderTitle, locale)}
                              </p>
                              <p className="text-muted-foreground">
                                {formatShortDate(
                                  p.confirmedAt || p.paidAt || p.date,
                                  locale
                                )}{" "}
                                ·{" "}
                                {p.paymentMode === "upi"
                                  ? copy.paymentHistory.modeUpi
                                  : copy.paymentHistory.modeCash}
                                {p.utrReference
                                  ? ` · UTR ${p.utrReference}`
                                  : p.upiId
                                  ? ` · ${p.upiId}`
                                  : ""}
                              </p>
                            </div>
                            <div className="flex items-center gap-2">
                              <Badge
                                variant="outline"
                                className={cn(
                                  "text-[11px] font-semibold",
                                  PAYMENT_BADGE_CLASSES[p.status]
                                )}
                              >
                                {copy.paymentHistory.statuses[p.status]}
                              </Badge>
                              <span className="font-mono font-bold text-ink-plum tabular-nums">
                                {formatInrAmount(p.amount)}
                              </span>
                            </div>
                          </article>
                        ))}
                      </div>
                    )}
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
