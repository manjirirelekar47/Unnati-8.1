import { describe, expect, it } from "vitest";
import {
  APPROVALS_COPY,
  buildApprovalListenSentence,
  calculateRequiredApprovals,
  DEFAULT_ELIGIBLE_MEMBERS,
  evaluateQuorumLocally,
  parseApprovalSmsLocally,
  pickDefaultOpenProposalId,
  resolveActiveMemberIdentity,
} from "../approvals-quorum";
import { MOCK_PROPOSALS } from "../mock-data";
import type { Proposal } from "../../types/api";

describe("Approvals Quorum & Single-Member Voting Helpers", () => {
  it("resolves only the active signed-in member identity without switching", () => {
    const member = resolveActiveMemberIdentity({
      role: "member",
      demoAccountName: "Kavita Shinde (Demo Member)",
    });
    expect(member.memberId).toBe("22222222-2222-4222-8222-000000000002");
    expect(member.displayName).toBe("Kavita Shinde (Demo Member)");
    expect(member.canonicalRole).toBe("member");

    const leaderFallback = resolveActiveMemberIdentity({
      role: "leader",
      demoAccountName: "",
    });
    expect(leaderFallback.memberId).toBe("22222222-2222-4222-8222-000000000001");
    expect(leaderFallback.canonicalRole).toBe("leader");
  });

  it("parses valid YES/NO replies and rejects empty, combined, or ambiguous text", () => {
    expect(parseApprovalSmsLocally("YES").decision).toBe("approved");
    expect(parseApprovalSmsLocally("  yes ").decision).toBe("approved");
    expect(parseApprovalSmsLocally("1").decision).toBe("approved");
    expect(parseApprovalSmsLocally("  1 ").decision).toBe("approved");

    expect(parseApprovalSmsLocally("NO").decision).toBe("rejected");
    expect(parseApprovalSmsLocally(" no ").decision).toBe("rejected");
    expect(parseApprovalSmsLocally("2").decision).toBe("rejected");
    expect(parseApprovalSmsLocally("  2 ").decision).toBe("rejected");

    expect(parseApprovalSmsLocally("").decision).toBe("invalid");
    expect(parseApprovalSmsLocally("maybe").decision).toBe("invalid");
    expect(parseApprovalSmsLocally("YES 1").decision).toBe("invalid");
    expect(parseApprovalSmsLocally("NO 2").decision).toBe("invalid");
    expect(parseApprovalSmsLocally("YES 2").decision).toBe("invalid");
  });

  it("enforces >50% quorum and silence-is-never-consent rules", () => {
    expect(DEFAULT_ELIGIBLE_MEMBERS).toBe(6);
    expect(calculateRequiredApprovals(DEFAULT_ELIGIBLE_MEMBERS, 50)).toBe(4);
    expect(calculateRequiredApprovals(12, 50)).toBe(7);

    const pending = evaluateQuorumLocally({
      totalEligibleMembers: DEFAULT_ELIGIBLE_MEMBERS,
      yesCount: 3,
      noCount: 0,
      expiresAt: "2099-01-01T00:00:00Z",
    });
    expect(pending.status).toBe("pending");
    expect(pending.isApproved).toBe(false);
    expect(pending.nonReplyCount).toBe(3);

    const approved = evaluateQuorumLocally({
      totalEligibleMembers: DEFAULT_ELIGIBLE_MEMBERS,
      yesCount: 4,
      noCount: 0,
      expiresAt: "2099-01-01T00:00:00Z",
    });
    expect(approved.status).toBe("approved");
    expect(approved.quorumReached).toBe(true);

    const expired = evaluateQuorumLocally({
      totalEligibleMembers: DEFAULT_ELIGIBLE_MEMBERS,
      yesCount: 5,
      noCount: 0,
      expiresAt: "2020-01-01T00:00:00Z",
    });
    expect(expired.status).toBe("expired");
    expect(expired.isApproved).toBe(false);
  });

  it("builds bilingual TTS read-back sentences and localized copy", () => {
    const sampleProposal: Proposal = {
      id: "p-1",
      type: "payout_release",
      title: "Release payout for Cotton Tote Sets",
      orderName: "Hand-Printed Cotton Tote Sets",
      categoryLabel: "Garments",
      summary: "Summary",
      plainExplanation: "Plain explanation",
      recommendedPrice: "20400.00",
      warnings: [],
      status: "pending",
      approvalsReceived: 2,
      approvalsRequired: 4,
      expiresAt: "2099-01-01T00:00:00Z",
      createdAt: "2026-12-01T00:00:00Z",
    };
    const quorum = evaluateQuorumLocally({
      totalEligibleMembers: DEFAULT_ELIGIBLE_MEMBERS,
      yesCount: 2,
      noCount: 0,
      expiresAt: sampleProposal.expiresAt,
    });

    for (const locale of ["en", "mr", "hi"] as const) {
      const sentence = buildApprovalListenSentence(sampleProposal, quorum, locale);
      expect(sentence.length).toBeGreaterThan(20);
      expect(sentence).not.toContain("YES 1");
      expect(sentence).not.toContain("NO 2");
      expect(sentence).not.toContain("Hand-Printed Cotton Tote Sets");
      expect(APPROVALS_COPY[locale].votingClosedExpiredNotice.length).toBeGreaterThan(5);
      expect(APPROVALS_COPY[locale].votingClosedApprovedNotice.length).toBeGreaterThan(5);
      expect(APPROVALS_COPY[locale].votingAsLabel.length).toBeGreaterThan(0);
      expect(APPROVALS_COPY[locale].approveButton).not.toContain("YES 1");
      expect(APPROVALS_COPY[locale].rejectButton).not.toContain("NO 2");
      expect(APPROVALS_COPY[locale].smsHelperHint).not.toContain("YES 1");
      expect(APPROVALS_COPY[locale].smsHelperHint).not.toContain("NO 2");
      expect(APPROVALS_COPY[locale].smsInputPlaceholder).not.toContain("YES 1");
      expect(APPROVALS_COPY[locale].smsInputPlaceholder).not.toContain("NO 2");
      expect(APPROVALS_COPY[locale].yesVotesLabel).not.toContain("YES 1");
      expect(APPROVALS_COPY[locale].noVotesLabel).not.toContain("NO 2");
    }
    expect(APPROVALS_COPY.en.smsHelperHint).toBe(
      "Members on basic phones can reply YES or 1 to approve, or NO or 2 to reject."
    );
    expect(APPROVALS_COPY.en.approveButton).toBe("Approve");
    expect(APPROVALS_COPY.en.rejectButton).toBe("Reject");
    expect(APPROVALS_COPY.mr.approveButton).toBe("मंजूर करा");
    expect(APPROVALS_COPY.mr.rejectButton).toBe("नकार द्या");
    expect(APPROVALS_COPY.hi.approveButton).toBe("मंजूर करें");
    expect(APPROVALS_COPY.hi.rejectButton).toBe("अस्वीकार करें");
  });

  it("defaults to an open pending-quorum proposal instead of an expired or approved one", () => {
    const picked = pickDefaultOpenProposalId(
      MOCK_PROPOSALS,
      new Date("2026-12-09T12:00:00Z")
    );
    expect(picked).toBe("30000000-0000-4000-8000-000000000302");
  });
});
