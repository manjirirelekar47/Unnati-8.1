"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Calculator,
  CheckCircle2,
  Compass,
  Mic,
  Minus,
  Play,
  Plus,
  RotateCcw,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Split,
  Users,
  Vote,
  Wallet,
  XCircle,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatInr } from "@/lib/engines";
import { useI18n } from "@/lib/i18n";
import { usePageReadAloud } from "@/lib/read-aloud-context";
import { canRoleAccessPath, type CanonicalRole } from "@/lib/role-access";
import { useRole } from "@/lib/role-context";
import { useTour } from "@/lib/tour-context";
import {
  ORDER_JOURNEY_STRIP,
  ROLE_DIRECTORY_CARDS,
  TOUR_CHROME_COPY,
  TOUR_ROLE_PORTRAIT,
  type OrderJourneyStage,
} from "@/lib/tour-data";
import { TOUR_PAGE_COPY } from "@/lib/tour-page-i18n";
import { cn } from "@/lib/utils";

const ROLE_TABS: CanonicalRole[] = ["leader", "member", "checker"];

const JOURNEY_ICONS: Record<OrderJourneyStage["iconKey"], typeof ShoppingBag> = {
  bag: ShoppingBag,
  calc: Calculator,
  split: Split,
  mic: Mic,
  shield: ShieldCheck,
  vote: Vote,
  wallet: Wallet,
};

const JOURNEY_TONES: Record<OrderJourneyStage["iconKey"], string> = {
  bag: "bg-canvas-peach text-ink-plum border-border-warm",
  calc: "bg-[#FBF2DB] text-[#8A5410] border-[#E7D099]",
  split: "bg-[#EDE6F5] text-[#5B3B8C] border-[#D7C7EA]",
  mic: "bg-[#E6EFE4] text-[#244D32] border-[#BCD4B8]",
  shield: "bg-accent-terracotta/15 text-ink-plum border-border-warm",
  vote: "bg-[#FBF2DB] text-[#8A5410] border-[#E7D099]",
  wallet: "bg-[#E6EFE4] text-[#244D32] border-[#BCD4B8]",
};

export default function TourPage() {
  const { locale } = useI18n();
  const { role } = useRole();
  const { canonicalRole, completedStepIds, startTour, replayAllTours } = useTour();

  const copy = TOUR_PAGE_COPY[locale];
  const chromeCopy = TOUR_CHROME_COPY[locale];

  const [selectedRoleTab, setSelectedRoleTab] = useState<CanonicalRole>(canonicalRole);

  // Practice 1: Costing stepper (- / + ₹1,000)
  const [practiceMaterialCost, setPracticeMaterialCost] = useState<number>(8000);
  const practiceLabourTotal = 7000;
  const practiceOverheadFees = 2000;
  const practiceTotalCost =
    practiceMaterialCost + practiceLabourTotal + practiceOverheadFees;
  const practiceFairQuote = Math.round(practiceTotalCost * 1.2);
  const practicePieceRate = 70;

  // Practice 2: Member leave toggle
  const [meenaAvailable, setMeenaAvailable] = useState<boolean>(true);
  const practiceSplit = useMemo(() => {
    if (meenaAvailable) {
      return [
        { name: "Asha", units: 40, available: true },
        { name: "Meena", units: 30, available: true },
        { name: "Kavita", units: 30, available: true },
      ];
    }
    return [
      { name: "Asha", units: 50, available: true },
      { name: "Meena", units: 0, available: false },
      { name: "Kavita", units: 50, available: true },
    ];
  }, [meenaAvailable]);

  // Practice 3: Group vote (4/6 majority)
  const [yesVotes, setYesVotes] = useState<number>(2);
  const [noVotes, setNoVotes] = useState<number>(1);
  const totalGroupVoters = 6;
  const quorumRequired = 4;
  const quorumPassed = yesVotes >= quorumRequired;
  const yesPct = Math.round((yesVotes / totalGroupVoters) * 100);

  const pageReadAloudText = useMemo(
    () =>
      `${copy.pageTitle}. ${copy.pageSubtitle} ${ORDER_JOURNEY_STRIP.map(
        (s) => `${s.copy[locale].shortLabel}: ${s.copy[locale].sampleStat}`
      ).join(". ")}`,
    [copy.pageSubtitle, copy.pageTitle, locale]
  );

  usePageReadAloud(pageReadAloudText);

  const directoryCards = ROLE_DIRECTORY_CARDS[selectedRoleTab];
  const spotlightCards = directoryCards.filter((c) => c.isSpotlightStep);
  const supportingCards = directoryCards.filter((c) => !c.isSpotlightStep);

  return (
    <div className="min-w-0 space-y-9 pb-8" data-testid="tour-overview-page">
      {/* Header Hero Card */}
      <section className="min-w-0 rounded-3xl border border-border-warm bg-surface-ivory p-5 shadow-xs sm:p-7">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1.5">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-canvas-peach px-3 py-1 text-xs font-bold text-ink-plum">
              <Compass className="size-3.5 text-accent-terracotta" aria-hidden="true" />
              <span>{copy.eyebrow}</span>
            </span>
            <h1 className="font-serif text-2xl font-bold tracking-tight text-ink-plum sm:text-3xl">
              {copy.pageTitle}
            </h1>
            <p className="text-sm text-ink-body">{copy.pageSubtitle}</p>
          </div>

          <div className="flex flex-wrap gap-2.5 lg:shrink-0">
            <Button
              type="button"
              size="lg"
              onClick={() => startTour(0)}
              data-testid="tour-page-start-spotlight-btn"
              className="min-h-11 rounded-full bg-accent-terracotta px-5 text-sm font-bold text-white hover:bg-ink-plum"
            >
              <Play className="size-4 fill-current" aria-hidden="true" />
              <span>{copy.startSpotlightBtn}</span>
            </Button>

            <Button
              type="button"
              variant="outline"
              size="lg"
              onClick={replayAllTours}
              data-testid="tour-page-replay-intro-btn"
              className="min-h-11 rounded-full border-border-warm bg-canvas-peach/70 px-4 text-sm font-semibold text-ink-plum hover:bg-canvas-peach"
            >
              <RotateCcw className="size-4 text-accent-terracotta" aria-hidden="true" />
              <span>{copy.replayIntroBtn}</span>
            </Button>
          </div>
        </div>
      </section>

      {/* Clean Visual 7-Step Order Journey Timeline */}
      <section aria-labelledby="order-journey-heading" className="min-w-0 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2
            id="order-journey-heading"
            className="font-serif text-xl font-bold text-ink-plum sm:text-2xl"
          >
            {copy.journeyHeading}
          </h2>
          <Badge
            variant="outline"
            className="border-border-warm bg-surface-ivory px-3 py-1 font-mono text-xs font-semibold text-ink-plum"
          >
            {copy.journeySampleBadge}
          </Badge>
        </div>

        <div
          data-testid="order-journey-strip"
          className="flex w-full max-w-full snap-x snap-mandatory touch-pan-x gap-2.5 overflow-x-auto pb-2 lg:grid lg:grid-cols-7 lg:gap-2.5 lg:overflow-visible lg:pb-0"
        >
          {ORDER_JOURNEY_STRIP.map((stage, idx) => {
            const stageCopy = stage.copy[locale];
            const StageIcon = JOURNEY_ICONS[stage.iconKey];
            const canOpen = canRoleAccessPath(role, stage.route);
            const cardInner = (
              <div className="flex h-full flex-col items-center justify-between gap-2.5 rounded-2xl border border-border-warm bg-surface-ivory p-3.5 text-center shadow-2xs transition-colors hover:border-accent-terracotta">
                <span
                  className={cn(
                    "inline-flex size-12 items-center justify-center rounded-2xl border",
                    JOURNEY_TONES[stage.iconKey]
                  )}
                >
                  <StageIcon className="size-5" aria-hidden="true" />
                </span>

                <div className="space-y-1">
                  <p className="text-sm font-bold text-ink-plum">
                    {stageCopy.shortLabel}
                  </p>
                  <p className="font-mono text-xs font-bold text-accent-terracotta">
                    {stageCopy.sampleStat}
                  </p>
                </div>

                <div className="flex items-center gap-1.5 rounded-full bg-canvas-peach px-2.5 py-1">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={TOUR_ROLE_PORTRAIT[stage.role]}
                    alt={chromeCopy.roleLabels[stage.role]}
                    className="size-5 rounded-full object-cover object-top"
                  />
                  <span className="text-[11px] font-semibold text-ink-plum">
                    {chromeCopy.roleLabels[stage.role]}
                  </span>
                </div>
              </div>
            );

            return (
              <div
                key={stage.stepNumber}
                className="relative w-36 shrink-0 snap-start lg:w-auto"
              >
                {canOpen ? (
                  <Link href={stage.route} className="block h-full">
                    {cardInner}
                  </Link>
                ) : (
                  cardInner
                )}
                {idx < ORDER_JOURNEY_STRIP.length - 1 && (
                  <span
                    aria-hidden="true"
                    className="hidden lg:pointer-events-none lg:absolute lg:top-1/2 lg:-right-2.5 lg:z-10 lg:inline-flex lg:size-5 lg:-translate-y-1/2 lg:items-center lg:justify-center lg:rounded-full lg:border lg:border-border-warm lg:bg-canvas-peach lg:text-accent-terracotta"
                  >
                    <ArrowRight className="size-3" />
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Role Switcher Tabs + Portrait + Concise Quick Jumps */}
      <section aria-labelledby="tour-roles-heading" className="min-w-0 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2
            id="tour-roles-heading"
            className="font-serif text-xl font-bold text-ink-plum sm:text-2xl"
          >
            {copy.rolesSectionTitle}
          </h2>

          <div
            role="tablist"
            aria-label={copy.rolesSectionTitle}
            data-testid="tour-role-tablist"
            className="flex w-full flex-wrap gap-1.5 rounded-2xl border border-border-warm bg-surface-ivory p-1 sm:w-auto sm:rounded-full"
          >
            {ROLE_TABS.map((r) => {
              const active = selectedRoleTab === r;
              return (
                <button
                  key={r}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-testid={`tour-role-tab-${r}`}
                  onClick={() => setSelectedRoleTab(r)}
                  className={cn(
                    "inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full px-3.5 text-xs font-bold transition-colors sm:min-h-9",
                    active
                      ? "bg-accent-terracotta text-white"
                      : "text-ink-plum hover:bg-canvas-peach"
                  )}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={TOUR_ROLE_PORTRAIT[r]}
                    alt=""
                    aria-hidden="true"
                    className="size-5 rounded-full object-cover object-top"
                  />
                  <span>{chromeCopy.roleLabels[r]}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Main Tour Steps */}
        <div className="space-y-2.5">
          <h3 className="text-xs font-bold tracking-wide text-ink-body uppercase">
            {copy.spotlightStepsHeading} ({spotlightCards.length})
          </h3>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {spotlightCards.map((card, idx) => {
              const cardCopy = card.copy[locale];
              const canOpen = canRoleAccessPath(role, card.route);
              const isVisited =
                selectedRoleTab === canonicalRole &&
                completedStepIds.includes(card.id);

              return (
                <Card
                  key={`${selectedRoleTab}-spot-${card.id}`}
                  className="border-border-warm bg-surface-ivory shadow-none"
                >
                  <CardContent className="flex h-full flex-col justify-between gap-2.5 pt-4">
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1 rounded-full bg-canvas-peach px-2.5 py-0.5 text-xs font-bold text-ink-plum">
                          <span>{idx + 1}.</span>
                          <span>{cardCopy.tabName}</span>
                        </span>
                        {isVisited && (
                          <Badge className="bg-[#E6EFE4] text-[10px] font-bold text-[#244D32]">
                            <CheckCircle2 className="mr-0.5 size-3" aria-hidden="true" />
                            {copy.completedBadge}
                          </Badge>
                        )}
                      </div>
                      <p className="text-xs leading-snug text-ink-body">
                        {cardCopy.summary}
                      </p>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-ink-body/80">
                        {cardCopy.areaLabel}
                      </span>
                      {canOpen && (
                        <Link
                          href={card.route}
                          className="inline-flex min-h-8 items-center rounded-full bg-accent-terracotta px-3 text-xs font-bold text-white transition-colors hover:bg-ink-plum"
                        >
                          {cardCopy.cta}
                        </Link>
                      )}
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </div>

        {/* Extra Quick Pages (rendered only when separate supporting cards exist) */}
        {supportingCards.length > 0 && (
          <div className="space-y-2.5">
            <h3 className="text-xs font-bold tracking-wide text-ink-body uppercase">
              {copy.supportingPagesHeading}
            </h3>
            <div className="grid gap-3 sm:grid-cols-3">
              {supportingCards.map((card) => {
                const cardCopy = card.copy[locale];
                const canOpen = canRoleAccessPath(role, card.route);
                return (
                  <Card
                    key={`${selectedRoleTab}-supp-${card.id}`}
                    className="border-border-warm bg-canvas-peach/60 shadow-none"
                  >
                    <CardContent className="flex items-center justify-between gap-3 pt-4">
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-ink-plum">
                          {cardCopy.tabName}
                        </p>
                        <p className="text-xs text-ink-body">{cardCopy.summary}</p>
                      </div>
                      {canOpen && (
                        <Link
                          href={card.route}
                          className="inline-flex min-h-9 shrink-0 items-center rounded-full border border-border-warm bg-surface-ivory px-3 text-xs font-bold text-ink-plum hover:bg-canvas-peach"
                        >
                          {cardCopy.cta}
                        </Link>
                      )}
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* 3 Simple Visual Practice Cards */}
      <section aria-labelledby="practice-mode-heading" className="min-w-0 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2
            id="practice-mode-heading"
            className="font-serif text-xl font-bold text-ink-plum sm:text-2xl"
          >
            {copy.practiceSectionTitle}
          </h2>
          <Badge
            data-testid="practice-mode-badge"
            className="border border-[#E2C98A] bg-[#FBF2DB] px-3 py-1 text-xs font-bold text-[#7D510D]"
          >
            <Sparkles className="mr-1.5 size-3.5" aria-hidden="true" />
            {copy.practiceModeBadge}
          </Badge>
        </div>

        <div className="grid gap-4 lg:grid-cols-3">
          {/* Practice 1: Costing Stepper (- / +) */}
          <Card
            data-testid="practice-costing-card"
            className="border-border-warm bg-surface-ivory shadow-xs"
          >
            <CardHeader className="pb-2">
              <CardTitle className="text-base font-bold text-ink-plum">
                {copy.costingPractice.title}
              </CardTitle>
              <p className="text-xs text-ink-body">{copy.costingPractice.caption}</p>
            </CardHeader>
            <CardContent className="space-y-3.5">
              <div className="flex items-center justify-between gap-2 rounded-2xl bg-canvas-peach/70 p-2.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={practiceMaterialCost <= 4000}
                  onClick={() => setPracticeMaterialCost((v) => Math.max(4000, v - 1000))}
                  data-testid="practice-material-minus-btn"
                  className="size-11 min-h-[44px] min-w-[44px] shrink-0 rounded-full border-border-warm bg-surface-ivory p-0 text-ink-plum hover:bg-canvas-peach"
                >
                  <Minus className="size-4" />
                </Button>
                <div className="text-center">
                  <p className="text-[11px] font-semibold text-ink-body">
                    {copy.costingPractice.materialLabel}
                  </p>
                  <p
                    data-testid="practice-material-value"
                    className="font-mono text-2xl font-bold text-ink-plum"
                  >
                    {formatInr(practiceMaterialCost)}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={practiceMaterialCost >= 14000}
                  onClick={() => setPracticeMaterialCost((v) => Math.min(14000, v + 1000))}
                  data-testid="practice-material-plus-btn"
                  className="size-11 min-h-[44px] min-w-[44px] shrink-0 rounded-full border-border-warm bg-surface-ivory p-0 text-ink-plum hover:bg-canvas-peach"
                >
                  <Plus className="size-4" />
                </Button>
              </div>

              <div className="grid grid-cols-2 gap-2 text-center">
                <div className="rounded-2xl border border-border-warm bg-canvas-peach/50 p-2.5">
                  <p className="text-[11px] text-ink-body">
                    {copy.costingPractice.quoteLabel}
                  </p>
                  <p
                    data-testid="practice-fair-quote"
                    className="font-mono text-xl font-bold text-ink-plum"
                  >
                    {formatInr(practiceFairQuote)}
                  </p>
                </div>
                <div className="rounded-2xl border border-border-warm bg-[#E6EFE4]/55 p-2.5">
                  <p className="text-[11px] text-ink-body">
                    {copy.costingPractice.pieceRateLabel}
                  </p>
                  <p className="font-mono text-xl font-bold text-[#244D32]">
                    {formatInr(practicePieceRate)}
                  </p>
                </div>
              </div>

              <Badge className="bg-[#E6EFE4] text-[11px] font-bold text-[#244D32]">
                <ShieldCheck className="mr-1 size-3.5" aria-hidden="true" />
                {copy.costingPractice.wageSafeBadge}
              </Badge>
            </CardContent>
          </Card>

          {/* Practice 2: Availability Toggle */}
          <Card
            data-testid="practice-availability-card"
            className="border-border-warm bg-surface-ivory shadow-xs"
          >
            <CardHeader className="pb-2">
              <CardTitle className="text-base font-bold text-ink-plum">
                {copy.availabilityPractice.title}
              </CardTitle>
              <p className="text-xs text-ink-body">{copy.availabilityPractice.caption}</p>
            </CardHeader>
            <CardContent className="space-y-3">
              <Button
                type="button"
                onClick={() => setMeenaAvailable((prev) => !prev)}
                data-testid="practice-toggle-availability-btn"
                className="h-auto min-h-[44px] w-full whitespace-normal rounded-full bg-accent-terracotta px-4 py-2.5 text-center text-xs font-bold text-white hover:bg-ink-plum"
              >
                <Users className="size-4" aria-hidden="true" />
                <span>
                  {meenaAvailable
                    ? copy.availabilityPractice.toggleBtnAvailable
                    : copy.availabilityPractice.toggleBtnLeave}
                </span>
              </Button>

              <div className="grid grid-cols-3 gap-2 text-center">
                {practiceSplit.map((m) => (
                  <div
                    key={m.name}
                    className="rounded-2xl border border-border-warm bg-canvas-peach/65 p-2.5"
                  >
                    <p className="text-xs font-bold text-ink-plum">{m.name}</p>
                    <p
                      data-testid={`practice-split-${m.name.toLowerCase()}`}
                      className="mt-1 font-mono text-2xl font-bold text-ink-plum"
                    >
                      {m.units}
                    </p>
                    <span
                      className={cn(
                        "mt-1 inline-block rounded-full px-2 py-0.5 text-[10px] font-bold",
                        m.available
                          ? "bg-[#E6EFE4] text-[#244D32]"
                          : "bg-[#FBF2DB] text-[#7D510D]"
                      )}
                    >
                      {m.available
                        ? copy.availabilityPractice.statusAvailable
                        : copy.availabilityPractice.statusLeave}
                    </span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Practice 3: Group Vote (YES / NO) */}
          <Card
            data-testid="practice-quorum-card"
            className="border-border-warm bg-surface-ivory shadow-xs"
          >
            <CardHeader className="pb-2">
              <CardTitle className="text-base font-bold text-ink-plum">
                {copy.quorumPractice.title}
              </CardTitle>
              <p className="text-xs text-ink-body">{copy.quorumPractice.caption}</p>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex items-end justify-between">
                <span className="font-mono text-3xl font-bold text-ink-plum">
                  {yesVotes} / {totalGroupVoters}
                </span>
                <span
                  data-testid="practice-quorum-status"
                  className={cn(
                    "rounded-full px-3 py-1 text-xs font-bold",
                    quorumPassed
                      ? "bg-[#E6EFE4] text-[#244D32]"
                      : "bg-[#FBF2DB] text-[#7D510D]"
                  )}
                >
                  {quorumPassed
                    ? copy.quorumPractice.majorityPassed
                    : copy.quorumPractice.majorityNeeded}
                </span>
              </div>

              <div className="h-3 overflow-hidden rounded-full bg-border-warm/60">
                <div
                  className={cn(
                    "h-full rounded-full transition-all duration-300",
                    quorumPassed ? "bg-[#244D32]" : "bg-accent-terracotta"
                  )}
                  style={{ width: `${Math.min(100, yesPct)}%` }}
                />
              </div>

              <div className="grid grid-cols-2 gap-2 sm:flex">
                <Button
                  type="button"
                  disabled={yesVotes + noVotes >= totalGroupVoters}
                  onClick={() => setYesVotes((v) => Math.min(totalGroupVoters - noVotes, v + 1))}
                  data-testid="practice-vote-yes-btn"
                  className="min-h-[44px] flex-1 rounded-full bg-accent-terracotta text-xs font-bold text-white hover:bg-ink-plum"
                >
                  <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
                  <span>{copy.quorumPractice.yesBtn}</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={yesVotes + noVotes >= totalGroupVoters}
                  onClick={() => setNoVotes((v) => Math.min(totalGroupVoters - yesVotes, v + 1))}
                  data-testid="practice-vote-no-btn"
                  className="min-h-[44px] flex-1 rounded-full border-border-warm bg-surface-ivory text-xs font-bold text-ink-plum hover:bg-canvas-peach"
                >
                  <XCircle className="size-4 shrink-0" aria-hidden="true" />
                  <span>{copy.quorumPractice.noBtn}</span>
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    setYesVotes(2);
                    setNoVotes(1);
                  }}
                  className="col-span-2 min-h-[44px] rounded-full px-3 text-xs font-semibold text-ink-body hover:bg-canvas-peach sm:col-span-1"
                >
                  {copy.quorumPractice.resetBtn}
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </section>
    </div>
  );
}
