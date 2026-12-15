"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Inbox,
  RefreshCw,
  XCircle,
} from "lucide-react";
import { ProgressMetric } from "@/components/design-system/ProgressMetric";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { apiClient } from "@/lib/api";
import { useTranslatedTextLookup } from "@/lib/dynamic-translate";
import { formatInrAmount, formatShortDate } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { usePageReadAloud } from "@/lib/read-aloud-context";
import { buildProposalsReadAloudSummary } from "@/lib/read-aloud-summaries";
import { useRole } from "@/lib/role-context";
import {
  extractCostBreakdownPills,
  localizeCategoryLabel,
  localizeProposalContent,
  localizeUnitLabel,
  PROPOSALS_PAGE_COPY,
} from "@/lib/workspace-pages-i18n";
import type { Proposal, ProposalStatus } from "@/types/api";

const STATUS_BADGE: Record<ProposalStatus, string> = {
  pending: "border-accent-terracotta/40 bg-[#F9EBEC] text-ink-plum",
  approved: "border-border-warm bg-canvas-peach text-ink-plum",
  rejected: "border-destructive/40 bg-surface-ivory text-destructive",
  expired: "border-border-warm bg-muted text-muted-foreground",
};

export default function ProposalsPage() {
  const { locale } = useI18n();
  const { role } = useRole();
  const copy = PROPOSALS_PAGE_COPY[locale];

  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [filter, setFilter] = useState<"all" | ProposalStatus>("all");
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const proposalOrderTexts = useMemo(
    () => proposals.map((p) => p.orderName),
    [proposals]
  );
  const tx = useTranslatedTextLookup(proposalOrderTexts, locale);

  const loadProposals = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiClient.listProposals({ role, locale });
      setProposals(data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : copy.loadError
      );
    } finally {
      setLoading(false);
    }
  }, [copy.loadError, locale, role]);

  useEffect(() => {
    let active = true;
    const init = async () => {
      try {
        const data = await apiClient.listProposals({ role, locale });
        if (!active) return;
        setError(null);
        setProposals(data);
      } catch (err) {
        if (!active) return;
        setError(
          err instanceof Error ? err.message : copy.loadError
        );
      } finally {
        if (active) setLoading(false);
      }
    };
    void init();
    return () => {
      active = false;
    };
  }, [copy.loadError, locale, role]);

  const handleDecision = async (
    proposalId: string,
    decision: "approved" | "rejected"
  ) => {
    setBusyId(proposalId);
    setError(null);
    try {
      const updated = await apiClient.decideProposal(
        proposalId,
        decision,
        undefined,
        { role, locale }
      );
      setProposals((prev) =>
        prev.map((item) => (item.id === proposalId ? updated : item))
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : copy.decisionError
      );
    } finally {
      setBusyId(null);
    }
  };

  const visibleProposals =
    filter === "all"
      ? proposals
      : proposals.filter((p) => p.status === filter);

  const proposalsReadAloudText = useMemo(() => {
    const localized = proposals.map((p) => ({
      ...p,
      ...localizeProposalContent(p, locale),
    }));
    return buildProposalsReadAloudSummary({
      locale,
      proposals: localized,
    });
  }, [locale, proposals]);

  usePageReadAloud(proposalsReadAloudText);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-sans text-2xl font-bold tracking-tight text-ink-plum sm:text-3xl">
            {copy.pageTitle}
          </h1>
          <p className="mt-1 text-sm text-ink-body">
            {copy.pageSubtitle}
          </p>
        </div>
        <Button
          variant="outline"
          size="lg"
          onClick={() => void loadProposals()}
          className="h-11 rounded-full border-border-warm bg-surface-ivory px-4 text-ink-plum hover:bg-surface-ivory/80"
        >
          <RefreshCw className="size-4" />
          {copy.refresh}
        </Button>
      </div>

      <Tabs
        value={filter}
        onValueChange={(v) => setFilter(v as "all" | ProposalStatus)}
        className="min-w-0"
      >
        <TabsList className="-mx-1 flex h-auto w-full flex-nowrap items-center justify-start gap-1 overflow-x-auto rounded-full border border-border-warm bg-surface-ivory px-1 py-1 sm:mx-0 sm:inline-flex sm:w-auto sm:flex-wrap sm:justify-center sm:overflow-visible sm:p-1">
          <TabsTrigger
            value="all"
            className="min-h-11 flex-none shrink-0 rounded-full px-4 text-sm font-medium whitespace-nowrap text-ink-body data-active:bg-accent-terracotta data-active:text-white data-active:shadow-none sm:h-9 sm:min-h-0"
          >
            {copy.tabs.all} ({proposals.length})
          </TabsTrigger>
          <TabsTrigger
            value="pending"
            className="min-h-11 flex-none shrink-0 rounded-full px-4 text-sm font-medium whitespace-nowrap text-ink-body data-active:bg-accent-terracotta data-active:text-white data-active:shadow-none sm:h-9 sm:min-h-0"
          >
            {copy.tabs.pending} ({proposals.filter((p) => p.status === "pending").length})
          </TabsTrigger>
          <TabsTrigger
            value="approved"
            className="min-h-11 flex-none shrink-0 rounded-full px-4 text-sm font-medium whitespace-nowrap text-ink-body data-active:bg-accent-terracotta data-active:text-white data-active:shadow-none sm:h-9 sm:min-h-0"
          >
            {copy.tabs.approved} ({proposals.filter((p) => p.status === "approved").length})
          </TabsTrigger>
          <TabsTrigger
            value="rejected"
            className="min-h-11 flex-none shrink-0 rounded-full px-4 text-sm font-medium whitespace-nowrap text-ink-body data-active:bg-accent-terracotta data-active:text-white data-active:shadow-none sm:h-9 sm:min-h-0"
          >
            {copy.tabs.rejected} ({proposals.filter((p) => p.status === "rejected").length})
          </TabsTrigger>
        </TabsList>
      </Tabs>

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
            onClick={() => void loadProposals()}
            className="min-h-11 rounded-full sm:min-h-8"
          >
            {copy.tryAgain}
          </Button>
        </div>
      )}

      {loading ? (
        <div className="space-y-5">
          <div className="h-44 animate-pulse rounded-2xl bg-surface-ivory" />
          <div className="h-44 animate-pulse rounded-2xl bg-surface-ivory" />
        </div>
      ) : visibleProposals.length === 0 ? (
        <Card className="border-border-warm bg-surface-ivory text-center shadow-none">
          <CardContent className="space-y-3 py-12">
            <Inbox className="mx-auto size-10 text-accent-terracotta" />
            <h2 className="font-sans text-xl font-semibold text-ink-plum">
              {copy.emptyTitle}
            </h2>
            <p className="text-sm text-ink-body">
              {copy.emptyDescription}
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-6">
          {visibleProposals.map((rawProposal) => {
            const proposal = localizeProposalContent(rawProposal, locale);
            const breakdownPills = extractCostBreakdownPills(proposal.summary);
            const quorumPct =
              proposal.approvalsRequired > 0
                ? Math.min(
                    100,
                    Math.round(
                      (proposal.approvalsReceived / proposal.approvalsRequired) * 100
                    )
                  )
                : 0;

            return (
              <Card
                key={proposal.id}
                className="bg-surface-ivory shadow-none"
              >
                <CardHeader className="pb-1">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                    <div className="w-full min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        <span>{localizeCategoryLabel(proposal.categoryLabel, locale)}</span>
                        <span>·</span>
                        <span>{tx(proposal.orderName)}</span>
                        {proposal.quantity && proposal.unitLabel && (
                          <>
                            <span>·</span>
                            <span className="tabular-nums font-medium text-ink-plum">
                              {proposal.quantity} {localizeUnitLabel(proposal.unitLabel, locale)}
                            </span>
                          </>
                        )}
                      </div>
                      <CardTitle className="font-sans text-lg font-bold text-ink-plum sm:text-xl">
                        {proposal.title}
                      </CardTitle>
                      {breakdownPills ? (
                        <div
                          className="flex flex-wrap gap-1.5 pt-1"
                          data-testid="cost-breakdown-pills"
                        >
                          {breakdownPills.map((pill) => (
                            <span
                              key={pill}
                              className="inline-flex items-center rounded-full border border-border-warm/80 bg-[#F7EAE1]/70 px-2.5 py-1 text-xs font-medium text-ink-plum tabular-nums"
                            >
                              {pill}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <CardDescription className="text-sm leading-relaxed text-ink-body">
                          {proposal.summary}
                        </CardDescription>
                      )}
                    </div>
                    <Badge
                      variant="outline"
                      className={`h-auto w-fit shrink-0 whitespace-normal ${STATUS_BADGE[proposal.status]}`}
                    >
                      {copy.statusLabels[proposal.status]}
                    </Badge>
                  </div>
                </CardHeader>

                <CardContent className="space-y-5">
                  <div className="rounded-2xl bg-[#F7EAE1]/55 px-4 py-3.5 text-sm font-medium leading-relaxed text-ink-plum">
                    {proposal.plainExplanation}
                  </div>

                  {(proposal.totalCost || proposal.recommendedPrice || proposal.buyerOffer) && (
                    <div className="grid gap-5 rounded-2xl bg-[#F7EAE1]/40 p-5 sm:grid-cols-3">
                      {proposal.totalCost && (
                        <div className="min-w-0">
                          <p className="text-xs text-muted-foreground">{copy.estimatedCost}</p>
                          <p className="mt-1 font-sans text-lg font-bold text-ink-plum tabular-nums">
                            {formatInrAmount(proposal.totalCost)}
                          </p>
                        </div>
                      )}
                      {proposal.recommendedPrice && (
                        <div className="min-w-0">
                          <p className="text-xs text-muted-foreground">{copy.suggestedPrice}</p>
                          <p className="mt-1 font-sans text-lg font-bold text-ink-plum tabular-nums">
                            {formatInrAmount(proposal.recommendedPrice)}
                          </p>
                        </div>
                      )}
                      {proposal.buyerOffer && (
                        <div className="min-w-0">
                          <p className="text-xs text-muted-foreground">{copy.buyerOffer}</p>
                          <p className="mt-1 font-sans text-lg font-bold text-accent-terracotta tabular-nums">
                            {formatInrAmount(proposal.buyerOffer)}
                          </p>
                        </div>
                      )}
                    </div>
                  )}

                  {proposal.warnings.length > 0 && (
                    <div className="space-y-1.5 rounded-2xl bg-[#F9EBEC] p-4 text-xs text-ink-plum">
                      {proposal.warnings.map((warning) => (
                        <div key={warning} className="flex items-start gap-2">
                          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-accent-terracotta" />
                          <span>{warning}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="grid items-center gap-5 pt-2 md:grid-cols-12">
                    <div className="md:col-span-7">
                      <ProgressMetric
                        label={copy.repliesProgress(
                          proposal.approvalsReceived,
                          proposal.approvalsRequired
                        )}
                        percent={quorumPct}
                        tone="plum"
                      />
                      <p className="mt-2.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                        <Clock className="size-3.5" />
                        <span>
                          {copy.openUntil(formatShortDate(proposal.expiresAt, locale))}
                        </span>
                      </p>
                    </div>

                    <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:justify-end md:col-span-5">
                      {proposal.status === "pending" && (
                        <>
                          <Button
                            variant="outline"
                            size="lg"
                            disabled={busyId === proposal.id}
                            onClick={() =>
                              void handleDecision(proposal.id, "rejected")
                            }
                            className="min-h-11 h-auto w-full rounded-full border-border-warm px-4 py-2.5 whitespace-normal text-center text-ink-plum hover:bg-canvas-peach sm:w-auto"
                          >
                            <XCircle className="size-4 shrink-0" />
                            {copy.requestChanges}
                          </Button>
                          <Button
                            size="lg"
                            disabled={busyId === proposal.id}
                            onClick={() =>
                              void handleDecision(proposal.id, "approved")
                            }
                            className="min-h-11 h-auto w-full rounded-full bg-accent-terracotta px-5 py-2.5 whitespace-normal text-center text-white hover:opacity-95 sm:w-auto"
                          >
                            <CheckCircle2 className="size-4" />
                            {busyId === proposal.id ? copy.saving : copy.approve}
                          </Button>
                        </>
                      )}
                    </div>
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
