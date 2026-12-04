"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  MessageSquare,
  RefreshCw,
  Scale,
  Send,
  ShieldAlert,
  ShieldCheck,
  Users,
  Volume2,
  VolumeX,
  XCircle,
} from "lucide-react";
import { EditorialCard } from "@/components/design-system/EditorialCard";
import { ProgressMetric } from "@/components/design-system/ProgressMetric";
import { OfflineQueueBanner } from "@/components/offline/OfflineQueueBanner";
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
import { Separator } from "@/components/ui/separator";
import { apiClient, isMockModeEnabled } from "@/lib/api";
import {
  APPROVALS_COPY,
  buildApprovalListenSentence,
  DEFAULT_ELIGIBLE_MEMBERS,
  DEMO_SHG_MEMBERS,
  evaluateQuorumLocally,
  parseApprovalSmsLocally,
  type ApprovalDecision,
} from "@/lib/approvals-quorum";
import { formatInrAmount, formatShortDate } from "@/lib/format";
import { LOCALE_OPTIONS, type Locale, useI18n } from "@/lib/i18n";
import { MOCK_PROPOSALS } from "@/lib/mock-data";
import { buildIdempotencyKey, enqueueOfflineItem } from "@/lib/offline-queue";
import { useRole } from "@/lib/role-context";
import type { Proposal, ProposalStatus } from "@/types/api";

interface ProposalVoteState {
  yesCount: number;
  noCount: number;
  invalidCount: number;
  totalEligibleMembers: number;
  votedMemberIds: string[];
  forceExpired: boolean;
}

interface SmsVoteLedgerEntry {
  id: string;
  proposalId: string;
  proposalTitle: string;
  memberId: string;
  memberName: string;
  rawReply: string;
  decision: ApprovalDecision;
  queuedOffline: boolean;
  timestamp: string;
}

interface SmsApiResponse {
  proposalId?: string;
  approvalRequestId?: string;
  memberId: string;
  decision: string;
  quorumStatus: ProposalStatus;
  quorumReached: boolean;
  yesCount: number;
  noCount: number;
  requiredApprovals: number;
  totalEligibleMembers: number;
  pendingCount: number;
}

const VOICE_LOCALE_MAP: Record<Locale, string> = {
  mr: "mr-IN",
  hi: "hi-IN",
  en: "en-IN",
};

const STATUS_BADGE_CLASS: Record<ProposalStatus, string> = {
  pending: "border-[#E2C98A] bg-[#FBF2DB] text-[#7D510D]",
  approved: "border-[#BDD3B9] bg-[#E6EFE4] text-[#244D32]",
  rejected: "border-destructive/40 bg-destructive/10 text-destructive",
  expired: "border-border-warm bg-muted text-muted-foreground",
};

function buildInitialVoteMap(proposals: Proposal[]): Record<string, ProposalVoteState> {
  const map: Record<string, ProposalVoteState> = {};
  for (const prop of proposals) {
    const total = Math.max(DEFAULT_ELIGIBLE_MEMBERS, prop.approvalsRequired * 2 - 2);
    const yes = Math.max(0, prop.approvalsReceived);
    const preSeededVoters = DEMO_SHG_MEMBERS.slice(0, yes).map((m) => m.id);
    map[prop.id] = {
      yesCount: yes,
      noCount: prop.status === "rejected" ? Math.max(1, total - prop.approvalsRequired + 1) : 0,
      invalidCount: 0,
      totalEligibleMembers: total,
      votedMemberIds: preSeededVoters,
      forceExpired: prop.status === "expired",
    };
  }
  return map;
}

export default function ApprovalsPage() {
  const { locale, setLocale } = useI18n();
  const { role } = useRole();
  const copy = APPROVALS_COPY[locale];

  const [proposals, setProposals] = useState<Proposal[]>(MOCK_PROPOSALS);
  const [selectedProposalId, setSelectedProposalId] = useState<string>(
    MOCK_PROPOSALS[0].id
  );
  const [voteStates, setVoteStates] = useState<Record<string, ProposalVoteState>>(() =>
    buildInitialVoteMap(MOCK_PROPOSALS)
  );
  const [selectedMemberId, setSelectedMemberId] = useState<string>(
    DEMO_SHG_MEMBERS[4].id
  );
  const [smsInput, setSmsInput] = useState<string>("YES 1");
  const [ledger, setLedger] = useState<SmsVoteLedgerEntry[]>([]);

  const [simulatedOffline, setSimulatedOffline] = useState<boolean>(false);
  const [browserOnline, setBrowserOnline] = useState<boolean>(true);
  const [loading, setLoading] = useState<boolean>(false);
  const [submittingSms, setSubmittingSms] = useState<boolean>(false);
  const [speaking, setSpeaking] = useState<boolean>(false);
  const [ttsNotice, setTtsNotice] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    kind: "approved" | "rejected" | "invalid" | "offline" | "error";
    text: string;
  } | null>(null);

  useEffect(() => {
    const syncOnline = () => {
      if (typeof navigator !== "undefined") {
        setBrowserOnline(navigator.onLine);
      }
    };
    syncOnline();
    window.addEventListener("online", syncOnline);
    window.addEventListener("offline", syncOnline);
    return () => {
      window.removeEventListener("online", syncOnline);
      window.removeEventListener("offline", syncOnline);
    };
  }, []);

  useEffect(() => {
    return () => {
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const refreshProposals = useCallback(async () => {
    setLoading(true);
    try {
      const fetched = await apiClient.listProposals({ role, locale });
      if (fetched.length > 0) {
        setProposals(fetched);
        setSelectedProposalId((prev) =>
          fetched.some((p) => p.id === prev) ? prev : fetched[0].id
        );
        setVoteStates((prev) => {
          const base = buildInitialVoteMap(fetched);
          const merged: Record<string, ProposalVoteState> = {};
          for (const item of fetched) {
            merged[item.id] = prev[item.id] ?? base[item.id];
          }
          return merged;
        });
      }
    } catch {
      // Keep local/demo proposals smoothly
    } finally {
      setLoading(false);
    }
  }, [locale, role]);

  useEffect(() => {
    let active = true;
    apiClient
      .listProposals({ role, locale })
      .then((fetched) => {
        if (!active || fetched.length === 0) return;
        setProposals(fetched);
        setSelectedProposalId((prev) =>
          fetched.some((p) => p.id === prev) ? prev : fetched[0].id
        );
        setVoteStates((prev) => {
          const base = buildInitialVoteMap(fetched);
          const merged: Record<string, ProposalVoteState> = {};
          for (const item of fetched) {
            merged[item.id] = prev[item.id] ?? base[item.id];
          }
          return merged;
        });
      })
      .catch(() => {
        // Keep local/demo proposals smoothly
      });
    return () => {
      active = false;
    };
  }, [locale, role]);

  const effectiveOffline = simulatedOffline || !browserOnline;

  const selectedProposal = useMemo(
    () => proposals.find((p) => p.id === selectedProposalId) ?? proposals[0],
    [proposals, selectedProposalId]
  );

  const selectedVoteState: ProposalVoteState = useMemo(() => {
    if (!selectedProposal) {
      return {
        yesCount: 0,
        noCount: 0,
        invalidCount: 0,
        totalEligibleMembers: DEFAULT_ELIGIBLE_MEMBERS,
        votedMemberIds: [],
        forceExpired: false,
      };
    }
    return (
      voteStates[selectedProposal.id] ?? {
        yesCount: selectedProposal.approvalsReceived,
        noCount: 0,
        invalidCount: 0,
        totalEligibleMembers: DEFAULT_ELIGIBLE_MEMBERS,
        votedMemberIds: [],
        forceExpired: selectedProposal.status === "expired",
      }
    );
  }, [selectedProposal, voteStates]);

  const quorum = useMemo(
    () =>
      evaluateQuorumLocally({
        totalEligibleMembers: selectedVoteState.totalEligibleMembers,
        yesCount: selectedVoteState.yesCount,
        noCount: selectedVoteState.noCount,
        invalidCount: selectedVoteState.invalidCount,
        quorumPercentage: 50,
        expiresAt: selectedProposal?.expiresAt ?? "2099-01-01T00:00:00Z",
        forceExpired: selectedVoteState.forceExpired,
        // Use stable evaluation reference for demo future dates so pre-seeded proposals stay live
        now: new Date("2026-12-02T12:00:00Z"),
      }),
    [selectedProposal?.expiresAt, selectedVoteState]
  );

  const listenSentence = useMemo(() => {
    if (!selectedProposal) return "";
    return buildApprovalListenSentence(selectedProposal, quorum, locale);
  }, [locale, quorum, selectedProposal]);

  const handleToggleExpirySimulation = () => {
    if (!selectedProposal) return;
    setFeedback(null);
    setVoteStates((prev) => {
      const current = prev[selectedProposal.id] ?? selectedVoteState;
      return {
        ...prev,
        [selectedProposal.id]: {
          ...current,
          forceExpired: !current.forceExpired,
        },
      };
    });
  };

  const handleSpeakSummary = () => {
    setTtsNotice(null);
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      setTtsNotice(copy.ttsUnavailable);
      return;
    }

    const synth = window.speechSynthesis;
    if (speaking) {
      synth.cancel();
      setSpeaking(false);
      return;
    }

    try {
      synth.cancel();
      const utterance = new SpeechSynthesisUtterance(listenSentence);
      const targetLang = VOICE_LOCALE_MAP[locale];
      utterance.lang = targetLang;
      utterance.rate = 0.95;

      const voices = synth.getVoices();
      const match =
        voices.find((v) => v.lang.toLowerCase() === targetLang.toLowerCase()) ??
        voices.find((v) => v.lang.toLowerCase().startsWith(locale));
      if (match) {
        utterance.voice = match;
      }

      utterance.onstart = () => setSpeaking(true);
      utterance.onend = () => setSpeaking(false);
      utterance.onerror = () => {
        setSpeaking(false);
        setTtsNotice(copy.ttsUnavailable);
      };

      setSpeaking(true);
      synth.speak(utterance);
    } catch {
      setSpeaking(false);
      setTtsNotice(copy.ttsUnavailable);
    }
  };

  const handleSendSmsReply = async (overrideText?: string) => {
    if (!selectedProposal) return;
    setFeedback(null);

    if (quorum.isExpired) {
      setFeedback({ kind: "error", text: copy.expiredBlockNotice });
      return;
    }

    const rawReply = overrideText ?? smsInput;
    const member =
      DEMO_SHG_MEMBERS.find((m) => m.id === selectedMemberId) ?? DEMO_SHG_MEMBERS[0];

    if (selectedVoteState.votedMemberIds.includes(member.id)) {
      setFeedback({ kind: "error", text: copy.duplicateMemberError });
      return;
    }

    const parsed = parseApprovalSmsLocally(rawReply);

    if (parsed.decision === "invalid") {
      setVoteStates((prev) => {
        const current = prev[selectedProposal.id] ?? selectedVoteState;
        return {
          ...prev,
          [selectedProposal.id]: {
            ...current,
            invalidCount: current.invalidCount + 1,
          },
        };
      });
      setLedger((prev) => [
        {
          id: `sms-${Date.now()}`,
          proposalId: selectedProposal.id,
          proposalTitle: selectedProposal.title,
          memberId: member.id,
          memberName: member.name,
          rawReply: rawReply || "(empty)",
          decision: "invalid",
          queuedOffline: false,
          timestamp: new Date().toLocaleTimeString(),
        },
        ...prev,
      ]);
      setFeedback({ kind: "invalid", text: copy.invalidSmsNotice });
      return;
    }

    const smsPayload = {
      proposalId: selectedProposal.id,
      memberId: member.id,
      smsText: rawReply.trim(),
    };

    const applyVoteToState = (next: {
      yesCount?: number;
      noCount?: number;
      totalEligibleMembers?: number;
      decision: ApprovalDecision;
    }) => {
      setVoteStates((prev) => {
        const current = prev[selectedProposal.id] ?? selectedVoteState;
        const yesCount =
          next.yesCount ??
          current.yesCount + (next.decision === "approved" ? 1 : 0);
        const noCount =
          next.noCount ??
          current.noCount + (next.decision === "rejected" ? 1 : 0);
        return {
          ...prev,
          [selectedProposal.id]: {
            ...current,
            yesCount,
            noCount,
            totalEligibleMembers:
              next.totalEligibleMembers ?? current.totalEligibleMembers,
            votedMemberIds: [...current.votedMemberIds, member.id],
          },
        };
      });

      // Advance selected member to the next silent member for smooth live demos
      const nextSilent = DEMO_SHG_MEMBERS.find(
        (m) =>
          m.id !== member.id && !selectedVoteState.votedMemberIds.includes(m.id)
      );
      if (nextSilent) {
        setSelectedMemberId(nextSilent.id);
      }
    };

    setSubmittingSms(true);
    try {
      if (effectiveOffline) {
        const idempotencyKey = buildIdempotencyKey(
          "allocation_approval",
          selectedProposal.id,
          smsPayload
        );
        await enqueueOfflineItem({
          actionType: "allocation_approval",
          endpoint: "/api/approvals/sms",
          method: "POST",
          payload: smsPayload,
          idempotencyKey,
        });
        applyVoteToState({ decision: parsed.decision });
        setLedger((prev) => [
          {
            id: idempotencyKey,
            proposalId: selectedProposal.id,
            proposalTitle: selectedProposal.title,
            memberId: member.id,
            memberName: member.name,
            rawReply: rawReply.trim(),
            decision: parsed.decision,
            queuedOffline: true,
            timestamp: new Date().toLocaleTimeString(),
          },
          ...prev,
        ]);
        setFeedback({ kind: "offline", text: copy.offlineQueuedNotice });
        return;
      }

      if (!isMockModeEnabled()) {
        try {
          const res = await apiClient.post<SmsApiResponse>(
            "/api/approvals/sms",
            smsPayload,
            { role, locale, timeoutMs: 8000 }
          );
          applyVoteToState({
            yesCount: res.yesCount,
            noCount: res.noCount,
            totalEligibleMembers: res.totalEligibleMembers,
            decision: parsed.decision,
          });
          setLedger((prev) => [
            {
              id: `sms-${Date.now()}`,
              proposalId: selectedProposal.id,
              proposalTitle: selectedProposal.title,
              memberId: member.id,
              memberName: member.name,
              rawReply: rawReply.trim(),
              decision: parsed.decision,
              queuedOffline: false,
              timestamp: new Date().toLocaleTimeString(),
            },
            ...prev,
          ]);
          setFeedback({
            kind: parsed.decision === "approved" ? "approved" : "rejected",
            text: `${member.name}: "${rawReply.trim()}" → ${parsed.decision.toUpperCase()}`,
          });
          return;
        } catch {
          // Smooth local fallback if live backend is unreachable
        }
      }

      applyVoteToState({ decision: parsed.decision });
      setLedger((prev) => [
        {
          id: `sms-${Date.now()}`,
          proposalId: selectedProposal.id,
          proposalTitle: selectedProposal.title,
          memberId: member.id,
          memberName: member.name,
          rawReply: rawReply.trim(),
          decision: parsed.decision,
          queuedOffline: false,
          timestamp: new Date().toLocaleTimeString(),
        },
        ...prev,
      ]);
      setFeedback({
        kind: parsed.decision === "approved" ? "approved" : "rejected",
        text: `${member.name}: "${rawReply.trim()}" → ${parsed.decision.toUpperCase()}`,
      });
    } finally {
      setSubmittingSms(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header + Language Switcher */}
      <section className="flex flex-col gap-4 rounded-2xl border border-border-warm bg-surface-ivory p-5 sm:p-6 lg:flex-row lg:items-center lg:justify-between">
        <div className="space-y-1.5">
          <Badge
            variant="outline"
            className="border-accent-blush bg-accent-blush/20 text-xs font-semibold text-ink-plum"
          >
            <CheckCircle2 className="mr-1.5 size-3.5 text-accent-terracotta" />
            {copy.eyebrow}
          </Badge>
          <h1 className="text-2xl font-bold tracking-tight text-ink-plum sm:text-3xl">
            {copy.title}
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-ink-body">
            {copy.subtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Language"
            className="inline-flex items-center gap-1 rounded-full border border-border-warm bg-canvas-peach/70 p-1"
          >
            {LOCALE_OPTIONS.map((option) => {
              const active = locale === option.code;
              return (
                <button
                  key={option.code}
                  type="button"
                  onClick={() => setLocale(option.code)}
                  aria-pressed={active}
                  className={`min-h-9 rounded-full px-3.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum ${
                    active
                      ? "bg-accent-terracotta text-white"
                      : "text-ink-plum hover:bg-surface-ivory"
                  }`}
                >
                  {option.nativeLabel}
                </button>
              );
            })}
          </div>

          <Button
            type="button"
            variant="outline"
            onClick={() => void refreshProposals()}
            disabled={loading}
            className="h-11 rounded-full border-border-warm bg-surface-ivory px-4 text-ink-plum hover:bg-canvas-peach"
          >
            <RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </Button>
        </div>
      </section>

      {/* Core Guardrail Banner */}
      <div
        role="note"
        data-testid="silence-guardrail-banner"
        className="flex flex-col gap-3 rounded-2xl border border-accent-terracotta/40 bg-[#F9EBEC] p-4 sm:flex-row sm:items-center sm:justify-between"
      >
        <div className="flex items-start gap-3">
          <ShieldCheck className="mt-0.5 size-6 shrink-0 text-accent-terracotta" />
          <div>
            <p className="text-sm font-bold text-ink-plum">
              {copy.guardrailBannerTitle}
            </p>
            <p className="mt-0.5 text-xs leading-relaxed text-ink-body">
              {copy.guardrailBannerBody}
            </p>
          </div>
        </div>
        <Badge className="w-fit shrink-0 rounded-full bg-ink-plum px-3.5 py-1 text-xs font-semibold text-white">
          {quorum.requiredApprovals} / {quorum.totalEligibleMembers} Required
        </Badge>
      </div>

      {/* Editorial Guardrail Cards (Manjiri's Design System) */}
      <div className="grid gap-4 md:grid-cols-3">
        <EditorialCard
          title={copy.rules[0].title}
          subtitle={copy.rules[0].subtitle}
          icon={<ShieldAlert className="size-7" />}
          active
        />
        <EditorialCard
          title={copy.rules[1].title}
          subtitle={copy.rules[1].subtitle}
          icon={<Scale className="size-7" />}
        />
        <EditorialCard
          title={copy.rules[2].title}
          subtitle={copy.rules[2].subtitle}
          icon={<Clock className="size-7" />}
        />
      </div>

      {/* Offline Queue Banner */}
      <OfflineQueueBanner
        simulatedOffline={simulatedOffline}
        onToggleSimulatedOffline={setSimulatedOffline}
      />

      {/* Proposal List + Live Quorum & SMS Simulator */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Proposals Queue */}
        <div className="space-y-3 lg:col-span-5">
          <h2 className="text-sm font-bold tracking-wide text-ink-plum uppercase">
            {copy.proposalListTitle}
          </h2>
          {proposals.map((proposal) => {
            const state = voteStates[proposal.id] ?? {
              yesCount: proposal.approvalsReceived,
              noCount: 0,
              invalidCount: 0,
              totalEligibleMembers: DEFAULT_ELIGIBLE_MEMBERS,
              votedMemberIds: [],
              forceExpired: proposal.status === "expired",
            };
            const evalSummary = evaluateQuorumLocally({
              totalEligibleMembers: state.totalEligibleMembers,
              yesCount: state.yesCount,
              noCount: state.noCount,
              invalidCount: state.invalidCount,
              expiresAt: proposal.expiresAt,
              forceExpired: state.forceExpired,
              now: new Date("2026-12-02T12:00:00Z"),
            });
            const isSelected = selectedProposal?.id === proposal.id;
            return (
              <button
                key={proposal.id}
                type="button"
                onClick={() => {
                  setSelectedProposalId(proposal.id);
                  setFeedback(null);
                  setTtsNotice(null);
                }}
                data-testid={`proposal-card-${proposal.id}`}
                className={`w-full rounded-2xl border p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum ${
                  isSelected
                    ? "border-accent-terracotta bg-surface-ivory ring-2 ring-accent-terracotta/25"
                    : "border-border-warm bg-surface-ivory/80 hover:bg-surface-ivory"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Badge
                    variant="outline"
                    className="border-border-warm bg-canvas-peach/70 text-[11px] font-semibold text-ink-plum"
                  >
                    {copy.typeLabels[proposal.type] ?? proposal.type}
                  </Badge>
                  <Badge
                    variant="outline"
                    className={`text-[11px] font-semibold ${STATUS_BADGE_CLASS[evalSummary.status]}`}
                  >
                    {copy.statusLabels[evalSummary.status]}
                  </Badge>
                </div>

                <p className="mt-2.5 text-base font-bold text-ink-plum">
                  {proposal.title}
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {proposal.orderName} • Due {formatShortDate(proposal.expiresAt)}
                </p>

                <div className="mt-3 flex items-center justify-between text-xs font-semibold text-ink-plum">
                  <span>
                    {evalSummary.yesCount} / {evalSummary.requiredApprovals} YES
                    ({evalSummary.totalEligibleMembers} members)
                  </span>
                  {proposal.recommendedPrice && (
                    <span>₹{formatInrAmount(proposal.recommendedPrice)}</span>
                  )}
                </div>
              </button>
            );
          })}
        </div>

        {/* Right: Active Quorum Tally + Plain Summary + TTS + SMS Simulator */}
        <div className="space-y-5 lg:col-span-7">
          {selectedProposal && (
            <>
              {/* Live Quorum Tally Card */}
              <Card className="rounded-2xl border-border-warm bg-surface-ivory shadow-none">
                <CardHeader className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <CardTitle className="flex items-center gap-2 text-lg font-bold text-ink-plum">
                      <Users className="size-5 text-accent-terracotta" />
                      <span>{copy.quorumCardTitle}</span>
                    </CardTitle>
                    <Badge
                      data-testid="quorum-status-badge"
                      variant="outline"
                      className={`px-3 py-1 text-xs font-semibold ${STATUS_BADGE_CLASS[quorum.status]}`}
                    >
                      {copy.statusLabels[quorum.status]}
                    </Badge>
                  </div>
                  <CardDescription className="text-xs text-ink-body">
                    {copy.quorumMathLabel}:{" "}
                    <strong className="text-ink-plum">
                      {quorum.requiredApprovals} of {quorum.totalEligibleMembers} members required (&gt;50% majority)
                    </strong>
                  </CardDescription>
                </CardHeader>

                <CardContent className="space-y-4">
                  <ProgressMetric
                    label={`${copy.progressLabel} (${quorum.yesCount} / ${quorum.requiredApprovals})`}
                    percent={quorum.progressPercent}
                    tone={quorum.isApproved ? "plum" : "terra"}
                  />

                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div className="rounded-xl border border-[#BDD3B9] bg-[#E6EFE4]/70 p-3">
                      <p className="text-[11px] font-semibold text-[#244D32]">
                        {copy.yesVotesLabel}
                      </p>
                      <p
                        data-testid="quorum-yes-count"
                        className="mt-1 text-2xl font-bold tabular-nums text-[#244D32]"
                      >
                        {quorum.yesCount}
                      </p>
                    </div>

                    <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-3">
                      <p className="text-[11px] font-semibold text-destructive">
                        {copy.noVotesLabel}
                      </p>
                      <p
                        data-testid="quorum-no-count"
                        className="mt-1 text-2xl font-bold tabular-nums text-destructive"
                      >
                        {quorum.noCount}
                      </p>
                    </div>

                    <div className="rounded-xl border border-border-warm bg-canvas-peach/65 p-3">
                      <p className="text-[11px] font-semibold text-ink-plum">
                        {copy.silentMembersLabel}
                      </p>
                      <p
                        data-testid="quorum-silent-count"
                        className="mt-1 text-2xl font-bold tabular-nums text-ink-plum"
                      >
                        {quorum.nonReplyCount}
                      </p>
                    </div>

                    <div className="rounded-xl border border-[#E2C98A] bg-[#FBF2DB]/80 p-3">
                      <p className="text-[11px] font-semibold text-[#7D510D]">
                        {copy.invalidRepliesLabel}
                      </p>
                      <p
                        data-testid="quorum-invalid-count"
                        className="mt-1 text-2xl font-bold tabular-nums text-[#7D510D]"
                      >
                        {quorum.invalidCount}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border-warm bg-canvas-peach/45 px-3.5 py-2.5 text-xs">
                    <span className="font-medium text-ink-body">{quorum.reason}</span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleToggleExpirySimulation}
                      data-testid="toggle-expiry-btn"
                      className="h-8 rounded-full border-border-warm bg-surface-ivory text-xs font-semibold text-ink-plum hover:bg-canvas-peach"
                    >
                      <Clock className="size-3.5 text-accent-terracotta" />
                      <span>
                        {selectedVoteState.forceExpired
                          ? copy.restoreExpiryLabel
                          : copy.simulateExpiryLabel}
                      </span>
                    </Button>
                  </div>
                </CardContent>
              </Card>

              {/* Plain-Language Summary & Browser TTS Listen Card */}
              <Card className="rounded-2xl border-border-warm bg-surface-ivory shadow-none">
                <CardHeader className="pb-2">
                  <CardTitle className="text-base font-bold text-ink-plum">
                    {copy.plainSummaryTitle}
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="rounded-xl border border-border-warm bg-canvas-peach/50 p-4">
                    <p className="text-sm font-bold text-ink-plum">
                      {selectedProposal.title}
                    </p>
                    <p className="mt-1.5 text-sm leading-relaxed text-ink-body">
                      {selectedProposal.plainExplanation || selectedProposal.summary}
                    </p>
                    {selectedProposal.warnings.length > 0 && (
                      <div className="mt-2.5 flex items-start gap-2 rounded-lg border border-[#E2C98A] bg-[#FBF2DB] px-3 py-2 text-xs text-[#7D510D]">
                        <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                        <span>{selectedProposal.warnings[0]}</span>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-col gap-2.5 rounded-xl border border-border-warm bg-canvas-peach/70 p-3.5 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-xs leading-relaxed font-medium text-ink-plum">
                      “{listenSentence}”
                    </p>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={handleSpeakSummary}
                      data-testid="approvals-listen-btn"
                      className="h-11 shrink-0 rounded-full border-border-warm bg-surface-ivory px-4 font-semibold text-ink-plum hover:bg-canvas-peach"
                    >
                      {speaking ? (
                        <>
                          <VolumeX className="size-4 text-accent-terracotta" />
                          <span>{copy.stopListeningButton}</span>
                        </>
                      ) : (
                        <>
                          <Volume2 className="size-4 text-accent-terracotta" />
                          <span>{copy.listenButton}</span>
                        </>
                      )}
                    </Button>
                  </div>
                  {ttsNotice && (
                    <p className="text-xs text-muted-foreground">{ttsNotice}</p>
                  )}
                </CardContent>
              </Card>

              {/* Interactive SMS Reply Simulator */}
              <Card className="rounded-2xl border-border-warm bg-surface-ivory shadow-none">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base font-bold text-ink-plum">
                    <MessageSquare className="size-4 text-accent-terracotta" />
                    <span>{copy.simulatorTitle}</span>
                  </CardTitle>
                  <CardDescription className="text-xs text-ink-body">
                    {copy.simulatorSubtitle}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  {/* Member Picker */}
                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                      {copy.selectMemberLabel}
                    </label>
                    <Select
                      value={selectedMemberId}
                      onValueChange={(value) => {
                        if (value) setSelectedMemberId(value);
                      }}
                    >
                      <SelectTrigger
                        aria-label={copy.selectMemberLabel}
                        className="h-11 w-full rounded-xl border-border-warm bg-canvas-peach/50 px-3.5 text-sm font-semibold text-ink-plum"
                      >
                        <SelectValue>
                          {DEMO_SHG_MEMBERS.find((m) => m.id === selectedMemberId)
                            ?.name ?? "Select Member"}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent className="border-border-warm bg-surface-ivory">
                        {DEMO_SHG_MEMBERS.map((member) => {
                          const voted = selectedVoteState.votedMemberIds.includes(
                            member.id
                          );
                          return (
                            <SelectItem
                              key={member.id}
                              value={member.id}
                              className="min-h-10"
                            >
                              {member.name} ({member.phoneSuffix})
                              {voted ? " — Voted" : ""}
                            </SelectItem>
                          );
                        })}
                      </SelectContent>
                    </Select>
                  </div>

                  {/* 1-Tap SMS Keypad Buttons */}
                  <div className="space-y-2">
                    <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                      {copy.quickButtonsLabel}
                    </p>
                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                      <Button
                        type="button"
                        disabled={submittingSms}
                        onClick={() => void handleSendSmsReply("YES 1")}
                        data-testid="sms-quick-yes1"
                        className="h-12 rounded-xl bg-[#244D32] text-sm font-bold text-white hover:bg-[#1a3824]"
                      >
                        <CheckCircle2 className="size-4" />
                        <span>YES 1</span>
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        disabled={submittingSms}
                        onClick={() => void handleSendSmsReply("1")}
                        data-testid="sms-quick-1"
                        className="h-12 rounded-xl border-[#BDD3B9] bg-[#E6EFE4] text-sm font-bold text-[#244D32] hover:bg-[#d6e7d3]"
                      >
                        <span>Keypad: 1</span>
                      </Button>
                      <Button
                        type="button"
                        disabled={submittingSms}
                        onClick={() => void handleSendSmsReply("NO 2")}
                        data-testid="sms-quick-no2"
                        className="h-12 rounded-xl bg-destructive text-sm font-bold text-white hover:bg-destructive/90"
                      >
                        <XCircle className="size-4" />
                        <span>NO 2</span>
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        disabled={submittingSms}
                        onClick={() => void handleSendSmsReply("2")}
                        data-testid="sms-quick-2"
                        className="h-12 rounded-xl border-destructive/40 bg-destructive/5 text-sm font-bold text-destructive hover:bg-destructive/15"
                      >
                        <span>Keypad: 2</span>
                      </Button>
                    </div>
                  </div>

                  <Separator className="bg-border-warm" />

                  {/* Free-text SMS Input */}
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void handleSendSmsReply();
                    }}
                    className="space-y-2.5"
                  >
                    <label
                      htmlFor="sms-reply-input"
                      className="block text-xs font-semibold tracking-wide text-muted-foreground uppercase"
                    >
                      {copy.smsInputLabel}
                    </label>
                    <div className="flex flex-col gap-2.5 sm:flex-row">
                      <input
                        id="sms-reply-input"
                        type="text"
                        value={smsInput}
                        onChange={(e) => setSmsInput(e.target.value)}
                        placeholder={copy.smsInputPlaceholder}
                        className="h-11 flex-1 rounded-xl border border-border-warm bg-canvas-peach/40 px-3.5 text-sm font-medium text-ink-plum placeholder:text-muted-foreground focus:border-accent-terracotta focus:outline-none focus:ring-2 focus:ring-ink-plum/20"
                      />
                      <Button
                        type="submit"
                        disabled={submittingSms}
                        data-testid="send-sms-btn"
                        className="h-11 rounded-full bg-accent-terracotta px-5 text-sm font-semibold text-white hover:bg-ink-plum"
                      >
                        <Send className="size-4" />
                        <span>{copy.sendSmsButton}</span>
                      </Button>
                    </div>
                  </form>

                  {feedback && (
                    <div
                      role="status"
                      data-testid="sms-feedback-banner"
                      className={`flex items-start gap-2 rounded-xl border p-3 text-xs font-medium ${
                        feedback.kind === "approved"
                          ? "border-[#BDD3B9] bg-[#E6EFE4] text-[#244D32]"
                          : feedback.kind === "offline" || feedback.kind === "invalid"
                          ? "border-[#E2C98A] bg-[#FBF2DB] text-[#7D510D]"
                          : "border-destructive/40 bg-destructive/10 text-destructive"
                      }`}
                    >
                      {feedback.kind === "approved" ? (
                        <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
                      ) : (
                        <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                      )}
                      <span>{feedback.text}</span>
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Recorded SMS Votes Ledger */}
              <Card className="rounded-2xl border-border-warm bg-surface-ivory shadow-none">
                <CardHeader>
                  <CardTitle className="text-base font-bold text-ink-plum">
                    {copy.ledgerTitle}
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {ledger.length === 0 ? (
                    <p className="text-sm text-muted-foreground">{copy.emptyLedger}</p>
                  ) : (
                    <div className="space-y-2">
                      {ledger.map((item) => (
                        <div
                          key={item.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border-warm bg-canvas-peach/45 px-3.5 py-2.5 text-xs"
                        >
                          <div>
                            <p className="font-semibold text-ink-plum">
                              {item.memberName} •{" "}
                              <span className="font-mono">“{item.rawReply}”</span>
                            </p>
                            <p className="text-muted-foreground">
                              {item.proposalTitle} • {item.timestamp}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5">
                            {item.queuedOffline && (
                              <Badge className="bg-[#C9861F] text-[11px] text-white">
                                Queued Offline
                              </Badge>
                            )}
                            <Badge
                              variant="outline"
                              className={
                                item.decision === "approved"
                                  ? "border-[#BDD3B9] bg-[#E6EFE4] text-[#244D32]"
                                  : item.decision === "rejected"
                                  ? "border-destructive/40 bg-destructive/10 text-destructive"
                                  : "border-[#E2C98A] bg-[#FBF2DB] text-[#7D510D]"
                              }
                            >
                              {item.decision.toUpperCase()}
                            </Badge>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
