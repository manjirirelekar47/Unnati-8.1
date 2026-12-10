"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Clock,
  MessageSquare,
  RefreshCw,
  Scale,
  Send,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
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
import { Separator } from "@/components/ui/separator";
import {
  apiClient,
  getAuthToken,
  isMockModeEnabled,
  isOfflineOrTransientError,
} from "@/lib/api";
import {
  APPROVALS_COPY,
  buildApprovalListenSentence,
  DEFAULT_ELIGIBLE_MEMBERS,
  evaluateQuorumLocally,
  parseApprovalSmsLocally,
  pickDefaultOpenProposalId,
  resolveActiveMemberIdentity,
  type ApprovalDecision,
} from "@/lib/approvals-quorum";
import { formatInrAmount, formatShortDate } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import {
  localizeProposalContent,
  SMS_SHARE_COPY,
} from "@/lib/workspace-pages-i18n";
import { buildQuorumReminderSmsText, triggerSmsShare } from "@/lib/sms-share";
import { MOCK_PROPOSALS } from "@/lib/mock-data";
import { readMockProposalDecisions } from "@/lib/mock-store";
import { buildIdempotencyKey, enqueueOfflineItem } from "@/lib/offline-queue";
import { useRole } from "@/lib/role-context";
import {
  usePageReadAloud,
  useReadAloud,
} from "@/lib/read-aloud-context";
import type { Proposal, ProposalStatus } from "@/types/api";

interface ProposalVoteState {
  yesCount: number;
  noCount: number;
  invalidCount: number;
  totalEligibleMembers: number;
  votedMemberIds: string[];
  forceExpired: boolean;
}

interface RecordedSelfVote {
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

interface DemoAccountItem {
  memberId: string;
  role: string;
  displayName: string;
}

const STATUS_BADGE_CLASS: Record<ProposalStatus, string> = {
  pending: "border-[#E2C98A] bg-[#FBF2DB] text-[#7D510D]",
  approved: "border-[#BDD3B9] bg-[#E6EFE4] text-[#244D32]",
  rejected: "border-destructive/40 bg-destructive/10 text-destructive",
  expired: "border-border-warm bg-muted text-muted-foreground",
};

function buildInitialVoteMap(
  proposals: Proposal[],
  eligibleCount: number = DEFAULT_ELIGIBLE_MEMBERS
): Record<string, ProposalVoteState> {
  const persistedDecisions = isMockModeEnabled()
    ? readMockProposalDecisions()
    : {};
  const map: Record<string, ProposalVoteState> = {};
  for (const prop of proposals) {
    const total = Math.max(eligibleCount, prop.approvalsRequired * 2 - 2);
    const saved = persistedDecisions[prop.id];
    const yes = Math.max(0, saved ? saved.yesCount : prop.approvalsReceived);
    const no = saved
      ? saved.noCount
      : prop.status === "rejected"
      ? Math.max(1, total - prop.approvalsRequired + 1)
      : 0;
    map[prop.id] = {
      yesCount: yes,
      noCount: no,
      invalidCount: 0,
      totalEligibleMembers: total,
      votedMemberIds: saved?.votedMemberIds ?? [],
      forceExpired: prop.status === "expired",
    };
  }
  return map;
}

export default function ApprovalsPage() {
  const { locale } = useI18n();
  const { role, demoAccountName } = useRole();
  const copy = APPROVALS_COPY[locale];

  const [proposals, setProposals] = useState<Proposal[]>(MOCK_PROPOSALS);
  const [eligibleMembersCount, setEligibleMembersCount] = useState<number>(
    DEFAULT_ELIGIBLE_MEMBERS
  );
  const [selectedProposalId, setSelectedProposalId] = useState<string>(() =>
    pickDefaultOpenProposalId(MOCK_PROPOSALS)
  );
  const [voteStates, setVoteStates] = useState<Record<string, ProposalVoteState>>(() =>
    buildInitialVoteMap(MOCK_PROPOSALS, DEFAULT_ELIGIBLE_MEMBERS)
  );
  const [demoAccounts, setDemoAccounts] = useState<DemoAccountItem[]>([]);
  const [smsHelperOpen, setSmsHelperOpen] = useState<boolean>(false);
  const [smsInput, setSmsInput] = useState<string>("YES");
  const [selfVotes, setSelfVotes] = useState<RecordedSelfVote[]>([]);

  const [simulatedOffline, setSimulatedOffline] = useState<boolean>(false);
  const [browserOnline, setBrowserOnline] = useState<boolean>(true);
  const [loading, setLoading] = useState<boolean>(false);
  const [submittingVote, setSubmittingVote] = useState<boolean>(false);
  const {
    speak,
    stop,
    isSpeaking: globalIsSpeaking,
    isLoading: globalIsLoading,
    activeId: globalActiveId,
    error: readAloudError,
  } = useReadAloud();
  const speaking =
    (globalIsSpeaking || globalIsLoading) && globalActiveId === "approvals-card";
  const ttsNotice = readAloudError;
  const [smsNotice, setSmsNotice] = useState<string | null>(null);
  const smsCopy = SMS_SHARE_COPY[locale];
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
    let active = true;
    Promise.all([
      apiClient.listProposals({ role, locale }),
      apiClient.getDemoAccounts().catch(() => null),
      !isMockModeEnabled()
        ? apiClient.get<Array<{ id: string }>>("/api/members", { role, locale }).catch(() => null)
        : Promise.resolve(null),
    ])
      .then(([fetched, accountsRes, membersRes]) => {
        if (!active) return;
        const resolvedEligible =
          membersRes && membersRes.length > 0
            ? membersRes.length
            : DEFAULT_ELIGIBLE_MEMBERS;
        setEligibleMembersCount(resolvedEligible);
        if (!isMockModeEnabled() || fetched.length > 0) {
          setProposals(fetched);
          setSelectedProposalId((prev) =>
            fetched.some((p) => p.id === prev)
              ? prev
              : pickDefaultOpenProposalId(fetched)
          );
          setVoteStates((prev) => {
            const base = buildInitialVoteMap(fetched, resolvedEligible);
            const merged: Record<string, ProposalVoteState> = {};
            for (const item of fetched) {
              merged[item.id] = prev[item.id] ?? base[item.id];
            }
            return merged;
          });
        }
        if (accountsRes?.accounts?.length) {
          setDemoAccounts(
            accountsRes.accounts.map((acc) => ({
              memberId: acc.memberId,
              role: acc.role,
              displayName: acc.displayName,
            }))
          );
        }
      })
      .catch(() => {
        // Keep local/demo proposals smoothly
      });
    return () => {
      active = false;
    };
  }, [locale, role]);

  const refreshProposals = useCallback(async () => {
    setLoading(true);
    try {
      const fetched = await apiClient.listProposals({ role, locale });
      if (fetched.length > 0) {
        setProposals(fetched);
        setSelectedProposalId((prev) =>
          fetched.some((p) => p.id === prev)
            ? prev
            : pickDefaultOpenProposalId(fetched)
        );
          setVoteStates((prev) => {
            const base = buildInitialVoteMap(fetched, eligibleMembersCount);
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
    }, [eligibleMembersCount, locale, role]);

  const effectiveOffline = simulatedOffline || !browserOnline;

  const activeMember = useMemo(
    () =>
      resolveActiveMemberIdentity({
        role,
        demoAccountName,
        authToken: getAuthToken(),
        demoAccounts,
      }),
    [demoAccountName, demoAccounts, role]
  );

  const selectedProposal = useMemo(() => {
    const raw = proposals.find((p) => p.id === selectedProposalId) ?? proposals[0];
    return raw ? localizeProposalContent(raw, locale) : undefined;
  }, [locale, proposals, selectedProposalId]);

  const selectedVoteState: ProposalVoteState = useMemo(() => {
    if (!selectedProposal) {
      return {
        yesCount: 0,
        noCount: 0,
        invalidCount: 0,
        totalEligibleMembers: eligibleMembersCount,
        votedMemberIds: [],
        forceExpired: false,
      };
    }
    return (
      voteStates[selectedProposal.id] ?? {
        yesCount: selectedProposal.approvalsReceived,
        noCount: 0,
        invalidCount: 0,
        totalEligibleMembers: eligibleMembersCount,
        votedMemberIds: [],
        forceExpired: selectedProposal.status === "expired",
      }
    );
  }, [eligibleMembersCount, selectedProposal, voteStates]);

  const hasCurrentMemberVoted = useMemo(
    () => selectedVoteState.votedMemberIds.includes(activeMember.memberId),
    [activeMember.memberId, selectedVoteState.votedMemberIds]
  );

  const currentMemberVoteForProposal = useMemo(() => {
    if (!selectedProposal) return null;
    return (
      selfVotes.find(
        (v) =>
          v.proposalId === selectedProposal.id &&
          v.memberId === activeMember.memberId &&
          v.decision !== "invalid"
      ) ?? null
    );
  }, [activeMember.memberId, selectedProposal, selfVotes]);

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
        initialStatus: selectedProposal?.status,
      }),
    [selectedProposal?.expiresAt, selectedProposal?.status, selectedVoteState]
  );

  const isVotingClosed =
    quorum.isExpired || quorum.isApproved || quorum.status === "rejected";
  const votingClosedNotice = quorum.isExpired
    ? copy.votingClosedExpiredNotice
    : quorum.isApproved
    ? copy.votingClosedApprovedNotice
    : quorum.status === "rejected"
    ? copy.votingClosedRejectedNotice
    : null;

  const listenSentence = useMemo(() => {
    if (!selectedProposal) {
      if (locale === "mr") {
        return "गट मंजुरी स्क्रीन. सध्या मतदानासाठी कोणताही प्रस्ताव उपलब्ध नाही.";
      }
      if (locale === "hi") {
        return "समूह मंजूरी स्क्रीन। अभी मतदान के लिए कोई प्रस्ताव उपलब्ध नहीं है।";
      }
      return "Group approvals screen. No proposals are currently waiting for group voting.";
    }
    return buildApprovalListenSentence(selectedProposal, quorum, locale);
  }, [locale, quorum, selectedProposal]);

  usePageReadAloud(listenSentence);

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
    if (speaking) {
      stop();
      return;
    }
    void speak(listenSentence, "approvals-card");
  };

  const handleCastOwnVote = async (rawReply: string) => {
    if (!selectedProposal) return;
    setFeedback(null);

    if (quorum.isExpired) {
      setFeedback({ kind: "error", text: copy.expiredBlockNotice });
      return;
    }

    if (quorum.isApproved || quorum.status === "rejected") {
      setFeedback({
        kind: "error",
        text:
          quorum.isApproved
            ? copy.votingClosedApprovedNotice
            : copy.votingClosedRejectedNotice,
      });
      return;
    }

    if (hasCurrentMemberVoted) {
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
      setSelfVotes((prev) => [
        {
          id: `vote-${Date.now()}`,
          proposalId: selectedProposal.id,
          proposalTitle: selectedProposal.title,
          memberId: activeMember.memberId,
          memberName: activeMember.displayName,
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
      memberId: activeMember.memberId,
      smsText: rawReply.trim(),
    };

    const recordOwnVoteState = (next: {
      yesCount?: number;
      noCount?: number;
      totalEligibleMembers?: number;
      decision: ApprovalDecision;
      queuedOffline: boolean;
      id?: string;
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
            votedMemberIds: [...current.votedMemberIds, activeMember.memberId],
          },
        };
      });

      setSelfVotes((prev) => [
        {
          id: next.id ?? `vote-${Date.now()}`,
          proposalId: selectedProposal.id,
          proposalTitle: selectedProposal.title,
          memberId: activeMember.memberId,
          memberName: activeMember.displayName,
          rawReply: rawReply.trim(),
          decision: next.decision,
          queuedOffline: next.queuedOffline,
          timestamp: new Date().toLocaleTimeString(),
        },
        ...prev,
      ]);
    };

    setSubmittingVote(true);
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
        recordOwnVoteState({
          id: idempotencyKey,
          decision: parsed.decision,
          queuedOffline: true,
        });
        setFeedback({ kind: "offline", text: copy.offlineQueuedNotice });
        return;
      }

      try {
        const res = await apiClient.submitSmsApproval(
          {
            ...smsPayload,
            eligibleMembersCount,
          },
          { role, locale }
        );
        recordOwnVoteState({
          yesCount: res.yesCount,
          noCount: res.noCount,
          totalEligibleMembers: res.totalEligibleMembers,
          decision: parsed.decision,
          queuedOffline: false,
        });
        setProposals((prev) =>
          prev.map((p) =>
            p.id === selectedProposal.id
              ? {
                  ...p,
                  status: res.quorumStatus,
                  approvalsReceived: res.yesCount,
                }
              : p
          )
        );
        setFeedback({
          kind: parsed.decision === "approved" ? "approved" : "rejected",
          text: `${activeMember.displayName}: "${rawReply.trim()}" → ${parsed.decision.toUpperCase()}`,
        });
        return;
      } catch (err) {
        if (!isOfflineOrTransientError(err)) {
          setFeedback({
            kind: "error",
            text: err instanceof Error ? err.message : copy.invalidSmsNotice,
          });
          return;
        }
        // Smooth local fallback only if live backend is unreachable
        recordOwnVoteState({
          decision: parsed.decision,
          queuedOffline: false,
        });
        setFeedback({
          kind: parsed.decision === "approved" ? "approved" : "rejected",
          text: `${activeMember.displayName}: "${rawReply.trim()}" → ${parsed.decision.toUpperCase()}`,
        });
      }
    } finally {
      setSubmittingVote(false);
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
          <Button
            type="button"
            variant="outline"
            onClick={() => void refreshProposals()}
            disabled={loading}
            className="h-11 rounded-full border-border-warm bg-surface-ivory px-4 text-ink-plum hover:bg-canvas-peach"
          >
            <RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} />
            <span>
              {locale === "mr" ? "ताजे करा" : locale === "hi" ? "रीफ़्रेश" : "Refresh"}
            </span>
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
        <Badge className="h-auto w-fit shrink-0 rounded-full bg-ink-plum px-3.5 py-1 text-center text-xs font-semibold whitespace-normal text-white">
          {locale === "mr"
            ? `${quorum.totalEligibleMembers} पैकी ${quorum.requiredApprovals} आवश्यक`
            : locale === "hi"
            ? `${quorum.totalEligibleMembers} में से ${quorum.requiredApprovals} आवश्यक`
            : `${quorum.requiredApprovals} / ${quorum.totalEligibleMembers} Required`}
        </Badge>
      </div>

      {/* Editorial Guardrail Cards */}
      <div className="grid gap-4 md:grid-cols-3">
        <EditorialCard
          title={copy.rules[0].title}
          subtitle={copy.rules[0].subtitle}
          icon={<ShieldAlert className="size-7" />}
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

      {/* Proposal List + Live Quorum & Single-Member Voting */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Proposals Queue */}
        <div className="min-w-0 space-y-3 lg:col-span-5">
          <h2 className="text-sm font-bold tracking-wide text-ink-plum uppercase">
            {copy.proposalListTitle}
          </h2>
          {proposals.map((proposal) => {
            const state = voteStates[proposal.id] ?? {
              yesCount: proposal.approvalsReceived,
              noCount: 0,
              invalidCount: 0,
              totalEligibleMembers: eligibleMembersCount,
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
              initialStatus: proposal.status,
            });
            const displayProposal = localizeProposalContent(proposal, locale);
            const isSelected = selectedProposal?.id === proposal.id;
            return (
              <button
                key={proposal.id}
                type="button"
                onClick={() => {
                  setSelectedProposalId(proposal.id);
                  setFeedback(null);
                  setSmsNotice(null);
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
                    className="h-auto border-border-warm bg-canvas-peach/70 text-left text-[11px] font-semibold whitespace-normal text-ink-plum"
                  >
                    {copy.typeLabels[proposal.type] ?? proposal.type}
                  </Badge>
                  <Badge
                    variant="outline"
                    className={`h-auto text-left text-[11px] font-semibold whitespace-normal ${STATUS_BADGE_CLASS[evalSummary.status]}`}
                  >
                    {copy.statusLabels[evalSummary.status]}
                  </Badge>
                </div>

                <p className="mt-2.5 text-base font-bold text-ink-plum">
                  {displayProposal.title}
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {displayProposal.orderName} •{" "}
                  {locale === "mr"
                    ? `मुदत ${formatShortDate(proposal.expiresAt, locale)}`
                    : locale === "hi"
                    ? `अंतिम तिथि ${formatShortDate(proposal.expiresAt, locale)}`
                    : `Due ${formatShortDate(proposal.expiresAt, locale)}`}
                </p>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-ink-plum">
                  <span>
                    {locale === "mr"
                      ? `${evalSummary.yesCount} / ${evalSummary.requiredApprovals} होकार (${evalSummary.totalEligibleMembers} सदस्य)`
                      : locale === "hi"
                      ? `${evalSummary.yesCount} / ${evalSummary.requiredApprovals} हाँ (${evalSummary.totalEligibleMembers} सदस्य)`
                      : `${evalSummary.yesCount} / ${evalSummary.requiredApprovals} YES (${evalSummary.totalEligibleMembers} members)`}
                  </span>
                  {proposal.recommendedPrice && (
                    <span>{formatInrAmount(proposal.recommendedPrice)}</span>
                  )}
                </div>
              </button>
            );
          })}
        </div>

        {/* Right: Active Quorum Tally + Plain Summary + Single-Member Your Decision */}
        <div className="min-w-0 space-y-5 lg:col-span-7">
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
                      {locale === "mr"
                        ? `${quorum.totalEligibleMembers} पैकी ${quorum.requiredApprovals} सदस्यांची संमती आवश्यक (>५०% बहुमत)`
                        : locale === "hi"
                        ? `${quorum.totalEligibleMembers} में से ${quorum.requiredApprovals} सदस्यों की सहमति आवश्यक (>50% बहुमत)`
                        : `${quorum.requiredApprovals} of ${quorum.totalEligibleMembers} members required (>50% majority)`}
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
                    <div className="min-w-0 rounded-xl border border-[#BDD3B9] bg-[#E6EFE4]/70 p-3">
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

                    <div className="min-w-0 rounded-xl border border-destructive/30 bg-destructive/5 p-3">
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

                    <div className="min-w-0 rounded-xl border border-border-warm bg-canvas-peach/65 p-3">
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

                    <div className="min-w-0 rounded-xl border border-[#E2C98A] bg-[#FBF2DB]/80 p-3">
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
                      className="min-h-11 h-auto rounded-full border-border-warm bg-surface-ivory py-2 whitespace-normal text-xs font-semibold text-ink-plum hover:bg-canvas-peach sm:h-8 sm:min-h-0 sm:py-0"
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
                  {quorum.status === "pending" && (
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-end">
                      <Button
                        type="button"
                        variant="outline"
                        data-testid="send-quorum-sms-btn"
                        onClick={async () => {
                          const smsBody = buildQuorumReminderSmsText(
                            {
                              proposalTitle: selectedProposal.title,
                              summary: listenSentence,
                              deadline: formatShortDate(selectedProposal.expiresAt, locale),
                              yesCount: quorum.yesCount,
                            },
                            locale
                          );
                          await triggerSmsShare({ body: smsBody });
                          setSmsNotice(smsCopy.smsReadyToast);
                          setTimeout(() => setSmsNotice(null), 3200);
                        }}
                        className="min-h-11 h-auto w-full rounded-full border-border-warm bg-[#FBF2DB] px-4 py-2.5 whitespace-normal text-center text-xs font-semibold text-ink-plum hover:bg-[#F5E7C3] sm:w-auto"
                      >
                        <MessageSquare className="size-4 shrink-0 text-accent-terracotta" />
                        {smsCopy.sendQuorumSms}
                      </Button>
                    </div>
                  )}
                  {smsNotice && (
                    <p
                      role="status"
                      data-testid="approvals-sms-feedback"
                      className="text-xs font-medium text-[#244D32]"
                    >
                      {smsNotice}
                    </p>
                  )}
                </CardContent>
              </Card>

              {/* Clean Single-Member Your Decision Card */}
              <Card className="rounded-2xl border-border-warm bg-surface-ivory shadow-none">
                <CardHeader className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <CardTitle className="text-base font-bold text-ink-plum">
                      {copy.decisionTitle}
                    </CardTitle>
                    <Badge
                      variant="outline"
                      data-testid="voting-as-badge"
                      className="h-auto max-w-full border-border-warm bg-canvas-peach/70 px-3 py-1 text-left text-xs font-semibold whitespace-normal text-ink-plum"
                    >
                      <UserCheck className="mr-1.5 size-3.5 text-accent-terracotta" />
                      {copy.votingAsLabel}: {activeMember.displayName}
                    </Badge>
                  </div>
                  <CardDescription className="text-xs text-ink-body">
                    {copy.decisionSubtitle}
                  </CardDescription>
                </CardHeader>

                <CardContent className="space-y-4">
                  {votingClosedNotice && (
                    <div
                      role="status"
                      data-testid="voting-closed-notice"
                      className="flex items-center gap-2 rounded-xl border border-border-warm bg-canvas-peach/70 px-3.5 py-2.5 text-xs font-semibold text-ink-plum"
                    >
                      <Clock className="size-4 shrink-0 text-accent-terracotta" />
                      <span>{votingClosedNotice}</span>
                    </div>
                  )}

                  {/* Clear Primary Approve / Reject Buttons */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <Button
                      type="button"
                      disabled={
                        submittingVote || hasCurrentMemberVoted || isVotingClosed
                      }
                      onClick={() => void handleCastOwnVote("YES")}
                      data-testid="decision-approve-btn"
                      className="min-h-12 h-auto rounded-xl bg-[#244D32] py-2.5 whitespace-normal text-sm font-bold text-white hover:bg-[#1a3824] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <CheckCircle2 className="size-4 shrink-0" />
                      <span>{copy.approveButton}</span>
                    </Button>

                    <Button
                      type="button"
                      disabled={
                        submittingVote || hasCurrentMemberVoted || isVotingClosed
                      }
                      onClick={() => void handleCastOwnVote("NO")}
                      data-testid="decision-reject-btn"
                      className="min-h-12 h-auto rounded-xl bg-destructive py-2.5 whitespace-normal text-sm font-bold text-white hover:bg-destructive/90 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <XCircle className="size-4" />
                      <span>{copy.rejectButton}</span>
                    </Button>
                  </div>

                  {hasCurrentMemberVoted && currentMemberVoteForProposal && (
                    <div
                      data-testid="already-voted-banner"
                      className="flex items-center justify-between gap-2 rounded-xl border border-[#BDD3B9] bg-[#E6EFE4]/80 px-3.5 py-2.5 text-xs font-semibold text-[#244D32]"
                    >
                      <span>{copy.alreadyVotedBadge}</span>
                      <Badge className="bg-[#244D32] text-[11px] text-white">
                        {currentMemberVoteForProposal.decision.toUpperCase()}
                      </Badge>
                    </div>
                  )}

                  {/* Subtle Collapsible SMS / Keypad Code Helper */}
                  <div className="rounded-xl border border-border-warm bg-canvas-peach/40">
                    <button
                      type="button"
                      onClick={() => setSmsHelperOpen((prev) => !prev)}
                      aria-expanded={smsHelperOpen}
                      data-testid="sms-helper-toggle"
                      className="flex min-h-11 w-full items-center justify-between gap-2 px-3.5 py-2 text-left text-xs font-semibold text-ink-plum hover:bg-canvas-peach/60"
                    >
                      <span className="flex items-center gap-2">
                        <MessageSquare className="size-3.5 text-accent-terracotta" />
                        <span>{copy.smsHelperToggle}</span>
                      </span>
                      <ChevronDown
                        className={`size-4 transition-transform ${
                          smsHelperOpen ? "rotate-180" : ""
                        }`}
                      />
                    </button>

                    {smsHelperOpen && (
                      <div className="space-y-3 border-t border-border-warm px-3.5 py-3">
                        <p className="text-xs text-ink-body">{copy.smsHelperHint}</p>
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            void handleCastOwnVote(smsInput);
                          }}
                          className="space-y-2"
                        >
                          <label
                            htmlFor="sms-reply-input"
                            className="block text-[11px] font-semibold tracking-wide text-muted-foreground uppercase"
                          >
                            {copy.smsInputLabel}
                          </label>
                          <div className="flex flex-col gap-2 sm:flex-row">
                            <input
                              id="sms-reply-input"
                              type="text"
                              value={smsInput}
                              onChange={(e) => setSmsInput(e.target.value)}
                              placeholder={copy.smsInputPlaceholder}
                              disabled={
                                submittingVote ||
                                hasCurrentMemberVoted ||
                                isVotingClosed
                              }
                              className="h-11 flex-1 rounded-xl border border-border-warm bg-surface-ivory px-3 text-sm font-medium text-ink-plum placeholder:text-muted-foreground focus:border-accent-terracotta focus:outline-none focus:ring-2 focus:ring-ink-plum/20 sm:h-10"
                            />
                            <Button
                              type="submit"
                              variant="outline"
                              disabled={
                                submittingVote ||
                                hasCurrentMemberVoted ||
                                isVotingClosed
                              }
                              data-testid="send-sms-btn"
                              className="h-11 w-full rounded-full border-border-warm bg-surface-ivory px-4 text-xs font-semibold text-ink-plum hover:bg-canvas-peach sm:h-10 sm:w-auto"
                            >
                              <Send className="size-3.5 text-accent-terracotta" />
                              <span>{copy.sendSmsButton}</span>
                            </Button>
                          </div>
                        </form>
                      </div>
                    )}
                  </div>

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

              {/* Active Member's Own Recorded Vote Status Card */}
              <Card className="rounded-2xl border-border-warm bg-surface-ivory shadow-none">
                <CardHeader>
                  <CardTitle className="text-base font-bold text-ink-plum">
                    {copy.myVoteStatusTitle}
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border-warm bg-canvas-peach/50 px-3.5 py-3 text-xs">
                    <div>
                      <p className="font-bold text-ink-plum">
                        {activeMember.displayName}
                      </p>
                      <p className="mt-0.5 text-ink-body">
                        {currentMemberVoteForProposal
                          ? `${selectedProposal.title} • ${currentMemberVoteForProposal.timestamp}`
                          : copy.notVotedYet}
                      </p>
                    </div>
                    <Badge
                      data-testid="my-vote-status-badge"
                      variant="outline"
                      className={
                        currentMemberVoteForProposal?.decision === "approved"
                          ? "border-[#BDD3B9] bg-[#E6EFE4] text-[#244D32]"
                          : currentMemberVoteForProposal?.decision === "rejected"
                          ? "border-destructive/40 bg-destructive/10 text-destructive"
                          : "border-[#E2C98A] bg-[#FBF2DB] text-[#7D510D]"
                      }
                    >
                      {currentMemberVoteForProposal
                        ? currentMemberVoteForProposal.decision.toUpperCase()
                        : "PENDING"}
                    </Badge>
                  </div>

                  {selfVotes.length > 0 && (
                    <>
                      <Separator className="bg-border-warm" />
                      <div className="space-y-2">
                        {selfVotes.map((item) => (
                          <div
                            key={item.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border-warm bg-canvas-peach/35 px-3.5 py-2 text-xs"
                          >
                            <div>
                              <p className="font-semibold text-ink-plum">
                                {item.proposalTitle} •{" "}
                                <span className="font-mono">“{item.rawReply}”</span>
                              </p>
                              <p className="text-muted-foreground">
                                {item.memberName} • {item.timestamp}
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
                    </>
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
