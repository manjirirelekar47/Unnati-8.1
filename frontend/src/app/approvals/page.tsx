"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  MessageSquare,
  RefreshCw,
  ShieldAlert,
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { apiClient } from "@/lib/api";
import { SEEDED_SHG_MEMBERS } from "@/lib/engines";
import { EXECUTION_COPY } from "@/lib/execution-i18n";
import { formatShortDate, formatTimeAgoOrClock } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { useRole } from "@/lib/role-context";
import type { ApprovalReplyRecord, Proposal } from "@/types/api";

export default function ApprovalsPage() {
  const { locale } = useI18n();
  const { role } = useRole();
  const copy = EXECUTION_COPY[locale];

  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [selectedProposalId, setSelectedProposalId] = useState<string>("");
  const [replies, setReplies] = useState<ApprovalReplyRecord[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [busy, setBusy] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // SMS simulator form
  const [smsMemberId, setSmsMemberId] = useState<string>(
    SEEDED_SHG_MEMBERS[4]?.memberId ?? "m-05"
  );
  const [smsText, setSmsText] = useState<string>("HOY");

  const activeProposal = useMemo(
    () =>
      proposals.find((p) => p.id === selectedProposalId) ?? proposals[0] ?? null,
    [proposals, selectedProposalId]
  );

  const loadApprovalsData = useCallback(
    async (proposalId?: string) => {
      setLoading(true);
      setErrorMessage(null);
      try {
        const list = await apiClient.listProposals({ role, locale });
        setProposals(list);
        const resolvedId = proposalId || selectedProposalId || list[0]?.id || "";
        if (resolvedId) {
          setSelectedProposalId(resolvedId);
          const rep = await apiClient.listApprovalReplies(resolvedId);
          setReplies(rep);
        }
      } catch (err) {
        setErrorMessage(
          err instanceof Error ? err.message : "Could not load approvals."
        );
      } finally {
        setLoading(false);
      }
    },
    [locale, role, selectedProposalId]
  );

  useEffect(() => {
    let active = true;
    const init = async () => {
      try {
        const list = await apiClient.listProposals({ role, locale });
        if (!active) return;
        setProposals(list);
        const firstId = list[0]?.id ?? "";
        if (firstId) {
          setSelectedProposalId(firstId);
          const rep = await apiClient.listApprovalReplies(firstId);
          if (!active) return;
          setReplies(rep);
        }
      } catch (err) {
        if (!active) return;
        setErrorMessage(
          err instanceof Error ? err.message : "Could not load approvals."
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

  const handleProposalDecision = async (decision: "approved" | "rejected") => {
    if (!activeProposal) return;
    setBusy(true);
    setStatusMessage(null);
    setErrorMessage(null);
    try {
      await apiClient.decideProposal(activeProposal.id, decision, undefined, {
        role,
        locale,
      });
      await loadApprovalsData(activeProposal.id);
      setStatusMessage(
        decision === "approved"
          ? copy.approvals.approvedTag
          : copy.approvals.rejectedTag
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Could not record decision."
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSmsSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!activeProposal || !smsText.trim()) return;
    setBusy(true);
    setStatusMessage(null);
    setErrorMessage(null);
    try {
      const member = SEEDED_SHG_MEMBERS.find((m) => m.memberId === smsMemberId);
      const res = await apiClient.submitSmsApproval(
        {
          proposalId: activeProposal.id,
          memberId: smsMemberId,
          memberName: member?.name ?? smsMemberId,
          smsText: smsText.trim(),
        },
        { role, locale }
      );
      await loadApprovalsData(activeProposal.id);
      setStatusMessage(
        res.decision === "invalid"
          ? `${copy.approvals.invalidTag}: ${copy.approvals.noConsentNote}`
          : `${member?.name ?? smsMemberId}: ${res.decision.toUpperCase()}`
      );
      setSmsText("");
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Could not process SMS reply."
      );
    } finally {
      setBusy(false);
    }
  };

  const quorumPct =
    activeProposal && activeProposal.approvalsRequired > 0
      ? Math.min(
          100,
          Math.round(
            (activeProposal.approvalsReceived / activeProposal.approvalsRequired) *
              100
          )
        )
      : 0;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="flex size-12 shrink-0 items-center justify-center rounded-2xl border border-border-warm bg-surface-ivory text-accent-terracotta">
            <CheckCircle2 className="size-6" />
          </div>
          <div>
            <h1 className="font-sans text-2xl font-bold tracking-tight text-ink-plum sm:text-3xl">
              {copy.approvals.title}
            </h1>
            <p className="mt-1 max-w-2xl text-sm text-ink-body">
              {copy.approvals.subtitle}
            </p>
          </div>
        </div>

        <Button
          type="button"
          variant="outline"
          size="lg"
          onClick={() => void loadApprovalsData(selectedProposalId)}
          className="h-11 rounded-full border-border-warm bg-surface-ivory px-4 text-ink-plum hover:bg-surface-ivory/80"
        >
          <RefreshCw className="size-4" />
          {copy.common.refresh}
        </Button>
      </div>

      {/* Silence is Never Consent Safety Rule */}
      <div className="flex items-start gap-3 rounded-2xl border border-accent-terracotta/50 bg-[#F9EBEC] p-4 text-sm text-ink-plum">
        <ShieldAlert className="mt-0.5 size-5 shrink-0 text-accent-terracotta" />
        <div>
          <p className="font-semibold">{copy.approvals.ruleBannerTitle}</p>
          <p className="mt-0.5 text-xs leading-relaxed text-ink-body">
            {copy.approvals.ruleBannerBody}
          </p>
        </div>
      </div>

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

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-6">
          <Card className="border-border-warm bg-surface-ivory shadow-none">
            <CardHeader>
              <CardTitle className="font-sans text-lg font-semibold text-ink-plum">
                {copy.approvals.quorumProgress}
              </CardTitle>
              <CardDescription className="text-xs text-ink-body">
                {copy.approvals.selectProposal}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              {proposals.length > 0 && (
                <Select
                  value={selectedProposalId}
                  onValueChange={(val) => {
                    if (val) void loadApprovalsData(val);
                  }}
                >
                  <SelectTrigger
                    aria-label={copy.approvals.selectProposal}
                    className="h-11 w-full rounded-full border-border-warm bg-canvas-peach/45 px-4 text-ink-plum"
                  >
                    <SelectValue placeholder={copy.approvals.selectProposal} />
                  </SelectTrigger>
                  <SelectContent className="border-border-warm bg-surface-ivory">
                    {proposals.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.title} ({p.approvalsReceived}/{p.approvalsRequired})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}

              {loading ? (
                <p className="text-sm text-ink-body">{copy.common.loading}</p>
              ) : activeProposal ? (
                <div className="space-y-4">
                  <div className="rounded-2xl bg-canvas-peach/45 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-semibold text-ink-plum">
                        {activeProposal.title}
                      </p>
                      <Badge
                        variant="outline"
                        className="border-border-warm bg-surface-ivory text-xs uppercase text-ink-plum"
                      >
                        {activeProposal.status}
                      </Badge>
                    </div>
                    <p className="mt-1.5 text-sm text-ink-body">
                      {activeProposal.plainExplanation}
                    </p>
                    <p className="mt-2 text-xs text-muted-foreground">
                      Expires: {formatShortDate(activeProposal.expiresAt)}
                    </p>
                  </div>

                  <ProgressMetric
                    label={`${activeProposal.approvalsReceived} / ${activeProposal.approvalsRequired} approvals`}
                    percent={quorumPct}
                    tone="terra"
                  />

                  <div className="flex flex-wrap gap-3">
                    <Button
                      type="button"
                      disabled={busy || activeProposal.status === "approved"}
                      onClick={() => void handleProposalDecision("approved")}
                      className="min-h-11 flex-1 rounded-full bg-accent-terracotta px-5 text-sm font-semibold text-white hover:opacity-95"
                    >
                      <CheckCircle2 className="size-4" />
                      {copy.approvals.approveBtn}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={busy || activeProposal.status === "rejected"}
                      onClick={() => void handleProposalDecision("rejected")}
                      className="min-h-11 flex-1 rounded-full border-border-warm bg-surface-ivory px-5 text-sm font-semibold text-ink-plum hover:bg-canvas-peach"
                    >
                      <XCircle className="size-4" />
                      {copy.approvals.rejectBtn}
                    </Button>
                  </div>
                </div>
              ) : null}
            </CardContent>
          </Card>

          <Card className="border-border-warm bg-surface-ivory shadow-none">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 font-sans text-lg font-semibold text-ink-plum">
                <MessageSquare className="size-5 text-accent-terracotta" />
                {copy.approvals.smsTitle}
              </CardTitle>
              <CardDescription className="text-xs text-ink-body">
                {copy.approvals.smsSubtitle}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSmsSubmit} className="space-y-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="sms-member"
                    className="block text-sm font-medium text-ink-plum"
                  >
                    {copy.approvals.memberLabel}
                  </label>
                  <select
                    id="sms-member"
                    name="memberId"
                    value={smsMemberId}
                    onChange={(e) => setSmsMemberId(e.target.value)}
                    className="min-h-12 w-full rounded-xl border border-border-warm bg-canvas-peach/40 px-3.5 text-base text-ink-plum"
                  >
                    {SEEDED_SHG_MEMBERS.map((m) => (
                      <option key={m.memberId} value={m.memberId}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="sms-text"
                    className="block text-sm font-medium text-ink-plum"
                  >
                    {copy.approvals.smsInputLabel}
                  </label>
                  <input
                    id="sms-text"
                    name="smsText"
                    type="text"
                    required
                    aria-describedby="sms-help-text"
                    value={smsText}
                    onChange={(e) => setSmsText(e.target.value)}
                    className="min-h-12 w-full rounded-xl border border-border-warm bg-canvas-peach/40 px-3.5 text-base text-ink-plum"
                  />
                  <p id="sms-help-text" className="text-xs text-muted-foreground">
                    {copy.approvals.smsHelp}
                  </p>
                </div>

                <Button
                  type="submit"
                  disabled={busy || !activeProposal}
                  className="min-h-12 w-full rounded-full bg-ink-plum px-6 text-sm font-semibold text-white hover:opacity-95"
                >
                  {copy.approvals.smsSendBtn}
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>

        <Card className="border-border-warm bg-surface-ivory shadow-none lg:col-span-6">
          <CardHeader>
            <CardTitle className="font-sans text-lg font-semibold text-ink-plum">
              {copy.approvals.repliesTitle}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {replies.length === 0 ? (
              <p className="rounded-2xl bg-canvas-peach/45 p-4 text-sm text-ink-body">
                {copy.approvals.emptyReplies}
              </p>
            ) : (
              replies.map((rep) => (
                <div
                  key={rep.id}
                  className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-border-warm/70 bg-canvas-peach/35 p-4"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-ink-plum">
                        {rep.memberName}
                      </span>
                      <Badge
                        variant="outline"
                        className="border-border-warm bg-surface-ivory text-[11px] uppercase text-ink-body"
                      >
                        {rep.channel}
                      </Badge>
                    </div>
                    <p className="font-mono text-xs text-ink-body">
                      “{rep.replyText}”
                    </p>
                  </div>
                  <div className="text-right">
                    <Badge
                      className={`rounded-full text-xs font-semibold ${
                        rep.decision === "approved"
                          ? "bg-canvas-peach text-ink-plum"
                          : rep.decision === "rejected"
                          ? "bg-surface-ivory text-destructive border border-destructive/40"
                          : "bg-muted text-muted-foreground"
                      }`}
                    >
                      {rep.decision === "approved"
                        ? copy.approvals.approvedTag
                        : rep.decision === "rejected"
                        ? copy.approvals.rejectedTag
                        : copy.approvals.invalidTag}
                    </Badge>
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      {formatTimeAgoOrClock(rep.timestamp)}
                    </p>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
