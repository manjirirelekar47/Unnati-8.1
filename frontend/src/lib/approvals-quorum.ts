import type { Locale } from "./i18n";
import type { Proposal, ProposalStatus } from "../types/api";

export type ApprovalDecision = "approved" | "rejected" | "invalid";

export interface ParsedSmsReply {
  decision: ApprovalDecision;
  rawText: string;
  normalizedText: string;
  reason: string;
}

export interface QuorumEvaluation {
  status: ProposalStatus;
  isApproved: boolean;
  quorumReached: boolean;
  isExpired: boolean;
  totalEligibleMembers: number;
  requiredApprovals: number;
  quorumPercentage: number;
  yesCount: number;
  noCount: number;
  invalidCount: number;
  nonReplyCount: number;
  remainingNeeded: number;
  progressPercent: number;
  reason: string;
}

export interface ActiveMemberIdentity {
  memberId: string;
  displayName: string;
  canonicalRole: "leader" | "member" | "checker";
}

export const DEFAULT_ELIGIBLE_MEMBERS = 6;

const FALLBACK_ACTIVE_ACCOUNTS: Record<
  "leader" | "member" | "checker",
  ActiveMemberIdentity
> = {
  leader: {
    memberId: "22222222-2222-4222-8222-000000000001",
    displayName: "Sunita Deshmukh (Demo Leader)",
    canonicalRole: "leader",
  },
  member: {
    memberId: "22222222-2222-4222-8222-000000000002",
    displayName: "Kavita Shinde (Demo Member)",
    canonicalRole: "member",
  },
  checker: {
    memberId: "22222222-2222-4222-8222-000000000003",
    displayName: "Meena Kulkarni (Demo Checker)",
    canonicalRole: "checker",
  },
};

function normalizeRoleForIdentity(
  rawRole: string | null | undefined
): "leader" | "member" | "checker" {
  const cleaned = (rawRole ?? "").trim().toLowerCase();
  if (cleaned === "member") return "member";
  if (cleaned === "checker" || cleaned === "quality_checker" || cleaned === "qc") {
    return "checker";
  }
  return "leader";
}

function decodeJwtPayload(token: string | null | undefined): Record<string, unknown> | null {
  if (!token || typeof token !== "string") return null;
  const parts = token.trim().split(".");
  if (parts.length !== 3 || !parts[1]) return null;
  try {
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
    const json =
      typeof atob === "function"
        ? atob(padded)
        : Buffer.from(padded, "base64").toString("utf-8");
    const parsed = JSON.parse(json);
    return typeof parsed === "object" && parsed !== null
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

export function resolveActiveMemberIdentity(params: {
  role?: string | null;
  demoAccountName?: string | null;
  authToken?: string | null;
  demoAccounts?: Array<{
    memberId: string;
    role: string;
    displayName: string;
  }>;
}): ActiveMemberIdentity {
  const canonicalRole = normalizeRoleForIdentity(params.role);

  const claims = decodeJwtPayload(params.authToken);
  if (claims && typeof claims.sub === "string" && claims.sub.trim()) {
    const claimName =
      (typeof claims.name === "string" && claims.name.trim()) ||
      (typeof claims.displayName === "string" && claims.displayName.trim()) ||
      params.demoAccountName?.trim() ||
      FALLBACK_ACTIVE_ACCOUNTS[canonicalRole].displayName;
    return {
      memberId: claims.sub.trim(),
      displayName: claimName,
      canonicalRole: normalizeRoleForIdentity(
        typeof claims.role === "string" ? claims.role : canonicalRole
      ),
    };
  }

  const matchedDemo = params.demoAccounts?.find(
    (acc) => normalizeRoleForIdentity(acc.role) === canonicalRole
  );
  const fallback = FALLBACK_ACTIVE_ACCOUNTS[canonicalRole];
  const resolvedName =
    (params.demoAccountName && params.demoAccountName.trim()) ||
    matchedDemo?.displayName ||
    fallback.displayName;

  return {
    memberId: matchedDemo?.memberId || fallback.memberId,
    displayName: resolvedName,
    canonicalRole,
  };
}

export function parseApprovalSmsLocally(
  replyText: string | null | undefined,
  expectedRequestId?: string
): ParsedSmsReply {
  if (typeof replyText !== "string") {
    return {
      decision: "invalid",
      rawText: "",
      normalizedText: "",
      reason: "Empty reply cannot be treated as approval.",
    };
  }

  const normalized = replyText.trim().replace(/\s+/g, " ").toLowerCase();
  if (!normalized) {
    return {
      decision: "invalid",
      rawText: replyText,
      normalizedText: "",
      reason: "Empty reply cannot be treated as approval.",
    };
  }

  const expectedNorm = expectedRequestId?.trim().replace(/\s+/g, " ").toLowerCase();
  const tokens = normalized.split(" ");

  if (tokens.length === 1) {
    if (tokens[0] === "yes" || tokens[0] === "1") {
      return {
        decision: "approved",
        rawText: replyText,
        normalizedText: normalized,
        reason: "Explicit approval reply received.",
      };
    }
    if (tokens[0] === "no" || tokens[0] === "2") {
      return {
        decision: "rejected",
        rawText: replyText,
        normalizedText: normalized,
        reason: "Explicit rejection reply received.",
      };
    }
  } else if (tokens.length === 2 && expectedNorm) {
    const [keyword, code] = tokens;
    if (keyword === "yes" && code === expectedNorm) {
      return {
        decision: "approved",
        rawText: replyText,
        normalizedText: normalized,
        reason: "Explicit YES reply received.",
      };
    }
    if (keyword === "no" && code === expectedNorm) {
      return {
        decision: "rejected",
        rawText: replyText,
        normalizedText: normalized,
        reason: "Explicit NO reply received.",
      };
    }
  }

  return {
    decision: "invalid",
    rawText: replyText,
    normalizedText: normalized,
    reason: "Unrecognized reply text; silence or unclear text never counts as consent.",
  };
}

export function calculateRequiredApprovals(
  totalEligibleMembers: number,
  quorumPercentage = 50
): number {
  if (totalEligibleMembers <= 0) {
    return 1;
  }
  const exact = (totalEligibleMembers * quorumPercentage) / 100;
  if (quorumPercentage === 50) {
    return Math.floor(exact) + 1;
  }
  return Math.ceil(exact);
}

export function evaluateQuorumLocally(params: {
  totalEligibleMembers: number;
  yesCount: number;
  noCount: number;
  invalidCount?: number;
  quorumPercentage?: number;
  expiresAt: string;
  forceExpired?: boolean;
  initialStatus?: ProposalStatus;
  now?: Date;
}): QuorumEvaluation {
  const totalEligibleMembers = Math.max(1, params.totalEligibleMembers);
  const quorumPercentage = params.quorumPercentage ?? 50;
  const requiredApprovals = calculateRequiredApprovals(
    totalEligibleMembers,
    quorumPercentage
  );
  const yesCount = Math.max(0, Math.min(totalEligibleMembers, params.yesCount));
  const noCount = Math.max(0, Math.min(totalEligibleMembers - yesCount, params.noCount));
  const invalidCount = Math.max(0, params.invalidCount ?? 0);
  const nonReplyCount = Math.max(0, totalEligibleMembers - yesCount - noCount);
  const remainingNeeded = Math.max(0, requiredApprovals - yesCount);

  const alreadyApproved =
    params.initialStatus === "approved" && !params.forceExpired;
  const nowMs = (params.now ?? new Date()).getTime();
  const expiresMs = Date.parse(params.expiresAt);
  const isExpired = Boolean(
    !alreadyApproved &&
      (params.forceExpired || (Number.isFinite(expiresMs) && nowMs >= expiresMs))
  );

  let status: ProposalStatus;
  let isApproved = false;
  let quorumReached = false;
  let reason: string;

  if (isExpired) {
    status = "expired";
    reason = "Approval window has expired; expired requests never auto-approve.";
  } else if (alreadyApproved || yesCount >= requiredApprovals) {
    status = "approved";
    isApproved = true;
    quorumReached = true;
    reason =
      yesCount >= requiredApprovals
        ? `Quorum reached with ${yesCount} of ${totalEligibleMembers} explicit approvals.`
        : "Proposal already approved by group quorum.";
  } else if (totalEligibleMembers - noCount < requiredApprovals) {
    status = "rejected";
    reason = `Quorum can no longer be reached (${noCount} rejections leave fewer than ${requiredApprovals} possible approvals).`;
  } else {
    status = "pending";
    reason = `Waiting for ${remainingNeeded} more explicit YES replies; silent members never count as consent.`;
  }

  const progressPercent = Math.min(
    100,
    Math.round((yesCount / Math.max(1, requiredApprovals)) * 100)
  );

  return {
    status,
    isApproved,
    quorumReached,
    isExpired,
    totalEligibleMembers,
    requiredApprovals,
    quorumPercentage,
    yesCount,
    noCount,
    invalidCount,
    nonReplyCount,
    remainingNeeded,
    progressPercent,
    reason,
  };
}

export function pickDefaultOpenProposalId(
  proposals: Proposal[],
  now?: Date
): string {
  if (proposals.length === 0) return "";
  const openPending = proposals.find((proposal) => {
    const evalResult = evaluateQuorumLocally({
      totalEligibleMembers: DEFAULT_ELIGIBLE_MEMBERS,
      yesCount: proposal.approvalsReceived,
      noCount: 0,
      expiresAt: proposal.expiresAt,
      forceExpired: proposal.status === "expired",
      initialStatus: proposal.status,
      now,
    });
    return evalResult.status === "pending";
  });
  return openPending?.id ?? proposals[0].id;
}

function hasOrderNameOverlap(title: string, orderName: string): boolean {
  const cleanTitle = title.trim().toLowerCase();
  const cleanOrder = orderName.trim().toLowerCase();
  if (!cleanOrder) return true;
  if (cleanTitle.includes(cleanOrder)) return true;

  const tokenize = (text: string) =>
    text
      .replace(/[^\p{L}\p{N}\s]/gu, " ")
      .split(/\s+/)
      .filter((w) => w.length >= 3);

  const titleWords = new Set(tokenize(cleanTitle));
  const orderWords = tokenize(cleanOrder);
  if (orderWords.length === 0) return true;

  const overlapCount = orderWords.filter((word) => titleWords.has(word)).length;
  return overlapCount >= 2 || overlapCount === orderWords.length;
}

export function buildApprovalListenSentence(
  proposal: Proposal,
  quorum: QuorumEvaluation,
  locale: Locale
): string {
  const amountText = proposal.recommendedPrice
    ? `₹${Number(proposal.recommendedPrice).toLocaleString("en-IN")}`
    : proposal.totalCost
    ? `₹${Number(proposal.totalCost).toLocaleString("en-IN")}`
    : null;
  const includeOrderName = !hasOrderNameOverlap(
    proposal.title,
    proposal.orderName ?? ""
  );

  if (locale === "mr") {
    const amountPart = amountText ? ` रक्कम ${amountText} आहे.` : "";
    const statusPart = quorum.isExpired
      ? "या प्रस्तावाची मुदत संपली आहे; न बोललेल्या सदस्यांची संमती ग्राह्य धरली जात नाही."
      : quorum.isApproved
      ? `बहुमत पूर्ण झाले आहे (${quorum.yesCount}/${quorum.requiredApprovals} होकार).`
      : `मंजुरीसाठी ${quorum.totalEligibleMembers} पैकी ${quorum.requiredApprovals} सदस्यांचा होकार हवा आहे. आतापर्यंत ${quorum.yesCount} होकार आले आहेत. मंजुरीसाठी YES किंवा 1, किंवा नकारासाठी NO किंवा 2 पाठवा.`;
    const orderPart = includeOrderName ? ` ऑर्डर: ${proposal.orderName}.` : "";
    return `प्रस्ताव: ${proposal.title}.${orderPart}${amountPart} ${statusPart}`;
  }

  if (locale === "hi") {
    const amountPart = amountText ? ` कुल राशि ${amountText} है।` : "";
    const statusPart = quorum.isExpired
      ? "इस प्रस्ताव की समय-सीमा समाप्त हो चुकी है; चुप रहने को कभी सहमति नहीं माना जाता।"
      : quorum.isApproved
      ? `समूह बहुमत पूरा हो गया है (${quorum.yesCount}/${quorum.requiredApprovals} हाँ)।`
      : `मंजूरी के लिए ${quorum.totalEligibleMembers} में से ${quorum.requiredApprovals} सदस्यों की सहमति जरूरी है। अभी तक ${quorum.yesCount} हाँ मिले हैं। मंजूरी के लिए YES या 1, या अस्वीकृति के लिए NO या 2 भेजें।`;
    const orderPart = includeOrderName ? ` ऑर्डर: ${proposal.orderName}।` : "";
    return `प्रस्ताव: ${proposal.title}।${orderPart}${amountPart} ${statusPart}`;
  }

  if (locale === "kn") {
    const amountPart = amountText ? ` ಒಟ್ಟು ಮೊತ್ತ ${amountText} ಆಗಿದೆ.` : "";
    const statusPart = quorum.isExpired
      ? "ಈ ಪ್ರಸ್ತಾವನೆಯ ಅನುಮೋದನೆ ಅವಧಿ ಮುಗಿದಿದೆ; ಮೌನವನ್ನು ಎಂದಿಗೂ ಒಪ್ಪಿಗೆ ಎಂದು ಪರಿಗಣಿಸಲಾಗುವುದಿಲ್ಲ."
      : quorum.isApproved
      ? `ಗುಂಪಿನ ಬಹುಮತ ಪೂರ್ಣಗೊಂಡಿದೆ (${quorum.yesCount}/${quorum.requiredApprovals} ಅನುಮೋದನೆಗಳು).`
      : `ಬಹುಮತದ ಅನುಮೋದನೆಗಾಗಿ ${quorum.totalEligibleMembers} ಸದಸ್ಯರಲ್ಲಿ ${quorum.requiredApprovals} ಸದಸ್ಯರ ಒಪ್ಪಿಗೆ ಅಗತ್ಯವಿದೆ. ಇದುವರೆಗೆ ${quorum.yesCount} ಸದಸ್ಯರು YES ಎಂದು ಉತ್ತರಿಸಿದ್ದಾರೆ. ಅನುಮೋದಿಸಲು YES ಅಥವಾ 1, ಅಥವಾ ತಿರಸ್ಕರಿಸಲು NO ಅಥವಾ 2 ಎಂದು ಕಳುಹಿಸಿ.`;
    const orderPart = includeOrderName ? ` ಆರ್ಡರ್: ${proposal.orderName}.` : "";
    return `ಪ್ರಸ್ತಾವನೆ: ${proposal.title}.${orderPart}${amountPart} ${statusPart}`;
  }

  const amountPart = amountText ? ` Amount: ${amountText}.` : "";
  const statusPart = quorum.isExpired
    ? "This approval window has expired, and silence never counts as consent."
    : quorum.isApproved
    ? `Quorum is complete with ${quorum.yesCount} of ${quorum.requiredApprovals} approvals.`
    : `${quorum.requiredApprovals} of ${quorum.totalEligibleMembers} members are needed for majority approval. ${quorum.yesCount} have replied YES so far. Tap Approve or Reject, or reply YES or 1 to approve, or NO or 2 to reject.`;
  const titleLead = includeOrderName
    ? `${proposal.title} for ${proposal.orderName}`
    : proposal.title;
  return `Proposal: ${titleLead}.${amountPart} ${statusPart}`;
}

export interface ApprovalsConsoleCopy {
  eyebrow: string;
  title: string;
  subtitle: string;
  guardrailBannerTitle: string;
  guardrailBannerBody: string;
  rules: Array<{ title: string; subtitle: string }>;
  proposalListTitle: string;
  quorumCardTitle: string;
  quorumMathLabel: string;
  progressLabel: string;
  yesVotesLabel: string;
  noVotesLabel: string;
  silentMembersLabel: string;
  invalidRepliesLabel: string;
  simulateExpiryLabel: string;
  restoreExpiryLabel: string;
  plainSummaryTitle: string;
  listenButton: string;
  stopListeningButton: string;
  ttsUnavailable: string;
  decisionTitle: string;
  decisionSubtitle: string;
  votingAsLabel: string;
  approveButton: string;
  rejectButton: string;
  alreadyVotedBadge: string;
  smsHelperToggle: string;
  smsHelperHint: string;
  smsInputLabel: string;
  smsInputPlaceholder: string;
  sendSmsButton: string;
  myVoteStatusTitle: string;
  notVotedYet: string;
  statusLabels: Record<ProposalStatus, string>;
  typeLabels: Record<string, string>;
  duplicateMemberError: string;
  expiredBlockNotice: string;
  votingClosedExpiredNotice: string;
  votingClosedApprovedNotice: string;
  votingClosedRejectedNotice: string;
  invalidSmsNotice: string;
  offlineQueuedNotice: string;
}

export const APPROVALS_COPY: Record<Locale, ApprovalsConsoleCopy> = {
  en: {
    eyebrow: "Group Consent & Member Voting",
    title: "Group Approvals Console",
    subtitle:
      "Every quote, work plan, and payout needs explicit majority consent. Review the plain-language summary and cast your own vote.",
    guardrailBannerTitle: "Core Guardrail: Silence Never Counts as Consent",
    guardrailBannerBody:
      "Non-replies, unclear text, and expired windows never auto-approve. Explicit approvals must reach the majority threshold before the deadline.",
    rules: [
      {
        title: "Silence Is Never Consent",
        subtitle: "Unanswered requests stay pending and never count toward approval.",
      },
      {
        title: "Strict >50% Majority",
        subtitle: "For 6 eligible members, at least 4 explicit YES votes are required.",
      },
      {
        title: "Hard Window Expiry",
        subtitle: "Once the approval deadline passes, proposals close automatically without auto-approval.",
      },
    ],
    proposalListTitle: "Active Proposals & Votes",
    quorumCardTitle: "Group Votes Needed",
    quorumMathLabel: "Group Votes Needed Rule",
    progressLabel: "YES Votes Toward Group Approval",
    yesVotesLabel: "Approved",
    noVotesLabel: "Rejected",
    silentMembersLabel: "Silent / Pending",
    invalidRepliesLabel: "Invalid Ignored",
    simulateExpiryLabel: "Simulate Expired Window",
    restoreExpiryLabel: "Restore Active Window",
    plainSummaryTitle: "What Is Being Voted On (Plain Language)",
    listenButton: "Listen (Read Proposal Aloud)",
    stopListeningButton: "Stop Reading",
    ttsUnavailable: "Browser speech synthesis is unavailable here — read the summary above.",
    decisionTitle: "Your Decision",
    decisionSubtitle:
      "You can vote once per proposal on your own behalf. No member can vote for someone else.",
    votingAsLabel: "Voting as",
    approveButton: "Approve",
    rejectButton: "Reject",
    alreadyVotedBadge: "Your vote is recorded",
    smsHelperToggle: "SMS / Keypad Code Helper (for feature phones)",
    smsHelperHint:
      "Members on basic phones can reply YES or 1 to approve, or NO or 2 to reject.",
    smsInputLabel: "Enter SMS / Keypad Reply",
    smsInputPlaceholder: "YES / 1",
    sendSmsButton: "Submit SMS Code",
    myVoteStatusTitle: "Your Recorded Vote Status",
    notVotedYet: "You have not voted on this proposal yet — silence does not count as approval.",
    statusLabels: {
      pending: "Group Votes Needed",
      approved: "Approved by Group",
      rejected: "Rejected by Group",
      expired: "Expired (Not Approved)",
    },
    typeLabels: {
      pricing_quote: "Fair Price Quote",
      payout_release: "Payout Release",
      allocation_plan: "Divide Work",
      buyer_counter: "Buyer Counter-Offer",
      quality_rework: "Quality Needs Fix",
      rescue_plan: "Rescue Plan",
    },
    duplicateMemberError: "Your vote has already been recorded for this proposal.",
    expiredBlockNotice:
      "This approval window has expired. Expired requests never auto-approve or accept late votes.",
    votingClosedExpiredNotice:
      "Voting closed — this approval window has expired.",
    votingClosedApprovedNotice:
      "Voting closed — quorum reached and already approved.",
    votingClosedRejectedNotice:
      "Voting closed — this proposal was rejected by group quorum.",
    invalidSmsNotice:
      "Unrecognized or empty reply — it was ignored and did NOT count as approval.",
    offlineQueuedNotice:
      "Offline mode active: your vote was saved locally and will sync automatically when back online.",
  },
  mr: {
    eyebrow: "गट संमती आणि सदस्य मतदान",
    title: "गट मंजुरी केंद्र",
    subtitle:
      "प्रत्येक दर, काम वाटप आणि मोबदल्यासाठी स्पष्ट बहुमत आवश्यक आहे. सोपा सारांश वाचून किंवा ऐकून स्वतःचे मत नोंदवा.",
    guardrailBannerTitle: "मुख्य नियम: शांत राहणे म्हणजे संमती नाही",
    guardrailBannerBody:
      "उत्तर न देणे, अस्पष्ट मजकूर किंवा मुदत संपलेला प्रस्ताव कधीही आपोआप मंजूर होत नाही. मुदतीपूर्वी स्पष्ट होकार बहुमतापर्यंत पोहोचणे आवश्यक आहे.",
    rules: [
      {
        title: "शांतता म्हणजे होकार नाही",
        subtitle: "उत्तर न दिलेल्या सदस्यांची मते कधीही संमती मानली जात नाहीत.",
      },
      {
        title: "स्पष्ट >५०% बहुमत",
        subtitle: "६ पात्र सदस्यांपैकी किमान ४ सदस्यांचा स्पष्ट होकार आवश्यक आहे.",
      },
      {
        title: "कडक अंतिम मुदत",
        subtitle: "मुदत संपल्यावर प्रस्ताव आपोआप मंजूर न होता बंद होतो.",
      },
    ],
    proposalListTitle: "सध्याचे प्रस्ताव आणि मतदान",
    quorumCardTitle: "थेट बहुमत मोजणी",
    quorumMathLabel: "बहुमत नियम",
    progressLabel: "मंजुरीसाठी आवश्यक स्पष्ट होकार",
    yesVotesLabel: "मंजूर",
    noVotesLabel: "नकार",
    silentMembersLabel: "उत्तर बाकी / शांत",
    invalidRepliesLabel: "अमान्य (वगळलेले)",
    simulateExpiryLabel: "मुदत संपल्याचे तपासा",
    restoreExpiryLabel: "सक्रिय मुदत परत आणा",
    plainSummaryTitle: "कशावर मतदान होत आहे (सोप्या भाषेत)",
    listenButton: "ऐका (प्रस्ताव वाचून दाखवा)",
    stopListeningButton: "वाचणे थांबवा",
    ttsUnavailable: "या ब्राउझरमध्ये आवाज वाचन उपलब्ध नाही — कृपया वरील सारांश वाचा.",
    decisionTitle: "तुमचा निर्णय",
    decisionSubtitle:
      "तुम्ही फक्त तुमच्या स्वतःच्या नावाने प्रत्येक प्रस्तावावर एकदाच मत देऊ शकता.",
    votingAsLabel: "मतदार",
    approveButton: "मंजूर करा",
    rejectButton: "नकार द्या",
    alreadyVotedBadge: "तुमचे मत नोंदवले आहे",
    smsHelperToggle: "SMS / कीपॅड कोड मदत (साध्या फोनसाठी)",
    smsHelperHint:
      "साध्या फोनवरून मंजुरीसाठी YES किंवा 1, आणि नकारासाठी NO किंवा 2 पाठवता येते.",
    smsInputLabel: "SMS / कीपॅड उत्तर लिहा",
    smsInputPlaceholder: "YES / 1",
    sendSmsButton: "SMS कोड पाठवा",
    myVoteStatusTitle: "तुमची नोंदवलेली मत स्थिती",
    notVotedYet: "तुम्ही अद्याप या प्रस्तावावर मत दिलेले नाही — शांतता म्हणजे संमती नाही.",
    statusLabels: {
      pending: "मंजुरी प्रतीक्षेत",
      approved: "बहुमताने मंजूर",
      rejected: "गटाने नाकारले",
      expired: "मुदत संपली (मंजूर नाही)",
    },
    typeLabels: {
      pricing_quote: "रास्त दर प्रस्ताव",
      payout_release: "मोबदला मंजुरी",
      allocation_plan: "काम वाटप योजना",
      buyer_counter: "खरेदीदार दर प्रस्ताव",
      quality_rework: "दुरुस्ती योजना",
      rescue_plan: "मदत योजना",
    },
    duplicateMemberError: "तुमचे मत या प्रस्तावावर आधीच नोंदवले गेले आहे.",
    expiredBlockNotice:
      "या प्रस्तावाची मुदत संपली आहे. मुदत संपलेले प्रस्ताव कधीही आपोआप मंजूर होत नाहीत.",
    votingClosedExpiredNotice:
      "मतदान बंद आहे — या प्रस्तावाची अंतिम मुदत संपली आहे.",
    votingClosedApprovedNotice:
      "मतदान बंद आहे — बहुमत पूर्ण होऊन प्रस्ताव आधीच मंजूर झाला आहे.",
    votingClosedRejectedNotice:
      "मतदान बंद आहे — हा प्रस्ताव गटाच्या बहुमताने नाकारला आहे.",
    invalidSmsNotice:
      "अस्पष्ट किंवा रिकामा मजकूर — हा अमान्य म्हणून वगळला गेला आणि संमती मानला नाही.",
    offlineQueuedNotice:
      "ऑफलाइन मोड सुरू आहे: तुमचे मत रांगेत जतन झाले असून इंटरनेट आल्यावर सिंक होईल.",
  },
  hi: {
    eyebrow: "समूह सहमति और सदस्य मतदान",
    title: "समूह स्वीकृति कंसोल",
    subtitle:
      "हर कीमत, कार्य बंटवारे और भुगतान के लिए स्पष्ट बहुमत जरूरी है। सरल सारांश पढ़कर या सुनकर अपना वोट दें।",
    guardrailBannerTitle: "मुख्य नियम: चुप्पी को कभी सहमति नहीं माना जाता",
    guardrailBannerBody:
      "जवाब न देना, अस्पष्ट संदेश या समय-सीमा समाप्त होना कभी अपने आप मंजूरी नहीं बनता। समय से पहले स्पष्ट हाँ वोट बहुमत तक पहुंचना जरूरी है।",
    rules: [
      {
        title: "चुप्पी सहमति नहीं है",
        subtitle: "बिना जवाब वाले सदस्यों को कभी सहमति में नहीं गिना जाता।",
      },
      {
        title: "स्पष्ट >50% बहुमत",
        subtitle: "6 पात्र सदस्यों में से कम से कम 4 स्पष्ट हाँ वोट जरूरी हैं।",
      },
      {
        title: "सख्त समय-सीमा",
        subtitle: "अंतिम समय बीतने के बाद प्रस्ताव कभी अपने आप मंजूर नहीं होता।",
      },
    ],
    proposalListTitle: "सक्रिय प्रस्ताव और मतदान",
    quorumCardTitle: "लाइव बहुमत गणना",
    quorumMathLabel: "बहुमत नियम",
    progressLabel: "मंजूरी के लिए स्पष्ट हाँ वोट",
    yesVotesLabel: "मंजूर",
    noVotesLabel: "अस्वीकृत",
    silentMembersLabel: "प्रतीक्षारत / मौन",
    invalidRepliesLabel: "अमान्य (अनदेखा)",
    simulateExpiryLabel: "समाप्त समय-सीमा जांचें",
    restoreExpiryLabel: "सक्रिय समय-सीमा वापस लाएं",
    plainSummaryTitle: "किस विषय पर मतदान हो रहा है (सरल भाषा में)",
    listenButton: "सुनें (प्रस्ताव पढ़कर सुनाएं)",
    stopListeningButton: "पढ़ना रोकें",
    ttsUnavailable: "इस ब्राउज़र में स्पीच सिंथेसिस उपलब्ध नहीं है — ऊपर लिखा सारांश पढ़ें।",
    decisionTitle: "आपका निर्णय",
    decisionSubtitle:
      "आप केवल अपने नाम से हर प्रस्ताव पर एक बार वोट दे सकती हैं। किसी और की ओर से वोट नहीं दिया जा सकता।",
    votingAsLabel: "मतदाता",
    approveButton: "मंजूर करें",
    rejectButton: "अस्वीकार करें",
    alreadyVotedBadge: "आपका वोट दर्ज हो चुका है",
    smsHelperToggle: "SMS / कीपैड कोड सहायता (साधारण फोन के लिए)",
    smsHelperHint:
      "साधारण फोन से मंजूरी के लिए YES या 1, और अस्वीकृति के लिए NO या 2 भेजा जा सकता है।",
    smsInputLabel: "SMS / कीपैड उत्तर लिखें",
    smsInputPlaceholder: "YES / 1",
    sendSmsButton: "SMS कोड भेजें",
    myVoteStatusTitle: "आपके दर्ज वोट की स्थिति",
    notVotedYet: "आपने अभी इस प्रस्ताव पर वोट नहीं दिया है — चुप्पी को सहमति नहीं माना जाता।",
    statusLabels: {
      pending: "बहुमत प्रतीक्षारत",
      approved: "बहुमत से मंजूर",
      rejected: "समूह द्वारा अस्वीकृत",
      expired: "समय समाप्त (मंजूर नहीं)",
    },
    typeLabels: {
      pricing_quote: "उचित मूल्य प्रस्ताव",
      payout_release: "भुगतान जारी स्वीकृति",
      allocation_plan: "कार्य बंटवारा योजना",
      buyer_counter: "खरीदार काउंटर प्रस्ताव",
      quality_rework: "गुणवत्ता सुधार",
      rescue_plan: "बचाव योजना",
    },
    duplicateMemberError: "इस प्रस्ताव पर आपका वोट पहले ही दर्ज हो चुका है।",
    expiredBlockNotice:
      "इस प्रस्ताव की समय-सीमा समाप्त हो गई है। समाप्त प्रस्ताव कभी अपने आप मंजूर नहीं होते।",
    votingClosedExpiredNotice:
      "मतदान बंद है — इस प्रस्ताव की समय-सीमा समाप्त हो चुकी है।",
    votingClosedApprovedNotice:
      "मतदान बंद है — बहुमत पूरा होने से प्रस्ताव पहले ही मंजूर हो चुका है।",
    votingClosedRejectedNotice:
      "मतदान बंद है — यह प्रस्ताव समूह के बहुमत से अस्वीकृत हो चुका है।",
    invalidSmsNotice:
      "अस्पष्ट या खाली संदेश — इसे अमान्य मानकर अनदेखा किया गया और मंजूरी नहीं गिना गया।",
    offlineQueuedNotice:
      "ऑफ़लाइन मोड सक्रिय: आपका वोट कतार में सहेजा गया है और ऑनलाइन होने पर सिंक होगा।",
  },
  kn: {
    eyebrow: "ಗುಂಪಿನ ಒಪ್ಪಿಗೆ ಮತ್ತು ಸದಸ್ಯರ ಮತದಾನ",
    title: "ಗುಂಪಿನ ಅನುಮೋದನೆ ಕೇಂದ್ರ",
    subtitle:
      "ಪ್ರತಿ ಬೆಲೆ ದರ, ಕೆಲಸದ ಯೋಜನೆ ಮತ್ತು ಪಾವತಿಗೂ ಸ್ಪಷ್ಟ ಬಹುಮತದ ಒಪ್ಪಿಗೆ ಅಗತ್ಯವಿದೆ. ಸರಳ ಭಾಷೆಯ ಸಾರಾಂಶವನ್ನು ಪರಿಶೀಲಿಸಿ ನಿಮ್ಮ ಸ್ವಂತ ಮತವನ್ನು ಚಲಾಯಿಸಿ.",
    guardrailBannerTitle: "ಮುಖ್ಯ ನಿಯಮ: ಮೌನವನ್ನು ಎಂದಿಗೂ ಒಪ್ಪಿಗೆ ಎಂದು ಪರಿಗಣಿಸಲಾಗುವುದಿಲ್ಲ",
    guardrailBannerBody:
      "ಉತ್ತರಿಸದಿರುವುದು, ಅಸ್ಪಷ್ಟ ಸಂದೇಶ ಮತ್ತು ಅವಧಿ ಮೀರಿದ ಪ್ರಸ್ತಾವನೆಗಳು ಎಂದಿಗೂ ಸ್ವಯಂಚಾಲಿತವಾಗಿ ಅನುಮೋದನೆಗೊಳ್ಳುವುದಿಲ್ಲ. ಕೊನೆಯ ದಿನಾಂಕದ ಮೊದಲು ಸ್ಪಷ್ಟ ಅನುಮೋದನೆಗಳು ಬಹುಮತದ ಮಿತಿಯನ್ನು ತಲುಪಬೇಕು.",
    rules: [
      {
        title: "ಮೌನವು ಎಂದಿಗೂ ಒಪ್ಪಿಗೆಯಲ್ಲ",
        subtitle: "ಉತ್ತರಿಸದ ವಿನಂತಿಗಳು ಬಾಕಿ ಉಳಿಯುತ್ತವೆ ಮತ್ತು ಎಂದಿಗೂ ಅನುಮೋದನೆಗೆ ಸೇರುವುದಿಲ್ಲ.",
      },
      {
        title: "ಕಟ್ಟುನಿಟ್ಟಾದ >50% ಬಹುಮತ",
        subtitle: "6 ಅರ್ಹ ಸದಸ್ಯರಲ್ಲಿ ಕನಿಷ್ಠ 4 ಸ್ಪಷ್ಟ YES ಮತಗಳು ಅಗತ್ಯವಿದೆ.",
      },
      {
        title: "ಕಠಿಣ ಅವಧಿ ಮುಕ್ತಾಯ",
        subtitle: "ಅನುಮೋದನೆ ಗಡುವು ಮೀರಿದ ನಂತರ, ಸ್ವಯಂ-ಅನುಮೋದನೆಯಿಲ್ಲದೆ ಪ್ರಸ್ತಾವನೆಗಳು ತಾನಾಗಿಯೇ ಮುಚ್ಚಲ್ಪಡುತ್ತವೆ.",
      },
    ],
    proposalListTitle: "ಸಕ್ರಿಯ ಪ್ರಸ್ತಾವನೆಗಳು ಮತ್ತು ಮತಗಳು",
    quorumCardTitle: "ಗುಂಪಿನ ಮತಗಳು ಅಗತ್ಯವಿದೆ",
    quorumMathLabel: "ಗುಂಪಿನ ಮತಗಳ ನಿಯಮ",
    progressLabel: "ಗುಂಪಿನ ಅನುಮೋದನೆಗೆ YES ಮತಗಳು",
    yesVotesLabel: "ಅನುಮೋದಿತ",
    noVotesLabel: "ತಿರಸ್ಕೃತ",
    silentMembersLabel: "ಮೌನ / ಬಾಕಿ",
    invalidRepliesLabel: "ಅಮಾನ್ಯ (ನಿರ್ಲಕ್ಷಿಸಲಾಗಿದೆ)",
    simulateExpiryLabel: "ಅವಧಿ ಮುಗಿದ ಪರೀಕ್ಷೆ ಮಾಡಿ",
    restoreExpiryLabel: "ಸಕ್ರಿಯ ಅವಧಿ ಮರುಸ್ಥಾಪಿಸಿ",
    plainSummaryTitle: "ಯಾವುದರ ಮೇಲೆ ಮತದಾನ ನಡೆಯುತ್ತಿದೆ (ಸರಳ ಭಾಷೆಯಲ್ಲಿ)",
    listenButton: "ಆಲಿಸಿ (ಪ್ರಸ್ತಾವನೆಯನ್ನು ಗಟ್ಟಿಯಾಗಿ ಓದಿ)",
    stopListeningButton: "ಓದುವುದನ್ನು ನಿಲ್ಲಿಸಿ",
    ttsUnavailable: "ಈ ಬ್ರೌಸರ್‌ನಲ್ಲಿ ಧ್ವನಿ ಓದುವಿಕೆ ಲಭ್ಯವಿಲ್ಲ — ಮೇಲಿನ ಸಾರಾಂಶವನ್ನು ಓದಿ.",
    decisionTitle: "ನಿಮ್ಮ ನಿರ್ಧಾರ",
    decisionSubtitle:
      "ಪ್ರತಿ ಪ್ರಸ್ತಾವನೆಯ ಮೇಲೆ ನಿಮ್ಮ ಪರವಾಗಿ ನೀವು ಒಮ್ಮೆ ಮಾತ್ರ ಮತ ಚಲಾಯಿಸಬಹುದು. ಬೇರೆ ಯಾರ ಪರವಾಗಿಯೂ ಮತ ಹಾಕುವಂತಿಲ್ಲ.",
    votingAsLabel: "ಮತದಾರರು",
    approveButton: "ಅನುಮೋದಿಸಿ",
    rejectButton: "ತಿರಸ್ಕರಿಸಿ",
    alreadyVotedBadge: "ನಿಮ್ಮ ಮತ ದಾಖಲಾಗಿದೆ",
    smsHelperToggle: "SMS / ಕೀಪ್ಯಾಡ್ ಕೋಡ್ ಸಹಾಯ (ಸಾಮಾನ್ಯ ಫೋನ್‌ಗಳಿಗಾಗಿ)",
    smsHelperHint:
      "ಸಾಮಾನ್ಯ ಫೋನ್‌ಗಳಲ್ಲಿರುವ ಸದಸ್ಯರು ಅನುಮೋದಿಸಲು YES ಅಥವಾ 1, ಮತ್ತು ತಿರಸ್ಕರಿಸಲು NO ಅಥವಾ 2 ಎಂದು ಉತ್ತರಿಸಬಹುದು.",
    smsInputLabel: "SMS / ಕೀಪ್ಯಾಡ್ ಉತ್ತರ ನಮೂದಿಸಿ",
    smsInputPlaceholder: "YES / 1",
    sendSmsButton: "SMS ಕೋಡ್ ಕಳುಹಿಸಿ",
    myVoteStatusTitle: "ನಿಮ್ಮ ದಾಖಲಾದ ಮತದ ಸ್ಥಿತಿ",
    notVotedYet: "ನೀವು ಇನ್ನೂ ಈ ಪ್ರಸ್ತಾವನೆಗೆ ಮತ ಹಾಕಿಲ್ಲ — ಮೌನವನ್ನು ಒಪ್ಪಿಗೆ ಎಂದು ಗಣಿಸಲಾಗುವುದಿಲ್ಲ.",
    statusLabels: {
      pending: "ಗುಂಪಿನ ಮತಗಳು ಅಗತ್ಯವಿದೆ",
      approved: "ಗುಂಪಿನಿಂದ ಅನುಮೋದಿತ",
      rejected: "ಗುಂಪಿನಿಂದ ತಿರಸ್ಕೃತ",
      expired: "ಅವಧಿ ಮುಗಿದಿದೆ (ಅನುಮೋದಿತವಲ್ಲ)",
    },
    typeLabels: {
      pricing_quote: "ನ್ಯಾಯಯುತ ಬೆಲೆ ಪ್ರಸ್ತಾವನೆ",
      payout_release: "ಪಾವತಿ ಬಿಡುಗಡೆ",
      allocation_plan: "ಕೆಲಸ ಹಂಚಿಕೆ ಯೋಜನೆ",
      buyer_counter: "ಖರೀದಿದಾರರ ಪ್ರತಿದರ",
      quality_rework: "ಗುಣಮಟ್ಟ ಸರಿಪಡಿಸುವಿಕೆ ಅಗತ್ಯ",
      rescue_plan: "ಪರಿಹಾರ ಯೋಜನೆ",
    },
    duplicateMemberError: "ಈ ಪ್ರಸ್ತಾವನೆಗೆ ನಿಮ್ಮ ಮತವು ಈಗಾಗಲೇ ದಾಖಲಾಗಿದೆ.",
    expiredBlockNotice:
      "ಈ ಅನುಮೋದನೆ ಅವಧಿ ಮುಗಿದಿದೆ. ಅವಧಿ ಮುಗಿದ ವಿನಂತಿಗಳು ಎಂದಿಗೂ ಸ್ವಯಂ-ಅನುಮೋದನೆಗೊಳ್ಳುವುದಿಲ್ಲ ಅಥವಾ ತಡವಾದ ಮತಗಳನ್ನು ಸ್ವೀಕರಿಸುವುದಿಲ್ಲ.",
    votingClosedExpiredNotice:
      "ಮತದಾನ ಮುಚ್ಚಲಾಗಿದೆ — ಈ ಅನುಮೋದನೆ ಅವಧಿ ಮುಗಿದಿದೆ.",
    votingClosedApprovedNotice:
      "ಮತದಾನ ಮುಚ್ಚಲಾಗಿದೆ — ಬಹುಮತ ತಲುಪಿದ್ದು ಈಗಾಗಲೇ ಅನುಮೋದಿಸಲಾಗಿದೆ.",
    votingClosedRejectedNotice:
      "ಮತದಾನ ಮುಚ್ಚಲಾಗಿದೆ — ಈ ಪ್ರಸ್ತಾವನೆಯನ್ನು ಗುಂಪಿನ ಬಹುಮತದಿಂದ ತಿರಸ್ಕರಿಸಲಾಗಿದೆ.",
    invalidSmsNotice:
      "ಗುರುತಿಸಲಾಗದ ಅಥವಾ ಖಾಲಿ ಉತ್ತರ — ಇದನ್ನು ನಿರ್ಲಕ್ಷಿಸಲಾಗಿದೆ ಮತ್ತು ಅನುಮೋದನೆಯಾಗಿ ಗಣಿಸಲಾಗಿಲ್ಲ.",
    offlineQueuedNotice:
      "ಆಫ್‌ಲೈನ್ ಮೋಡ್ ಸಕ್ರಿಯವಾಗಿದೆ: ನಿಮ್ಮ ಮತವನ್ನು ಸ್ಥಳೀಯವಾಗಿ ಉಳಿಸಲಾಗಿದೆ ಮತ್ತು ಆನ್‌ಲೈನ್ ಆದಾಗ ಸ್ವಯಂಚಾಲಿತವಾಗಿ ಸಿಂಕ್ ಆಗುತ್ತದೆ.",
  },
};
