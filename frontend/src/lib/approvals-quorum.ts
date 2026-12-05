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
  } else if (tokens.length === 2) {
    const [keyword, code] = tokens;
    if (keyword === "yes" && (code === "1" || (expectedNorm && code === expectedNorm))) {
      return {
        decision: "approved",
        rawText: replyText,
        normalizedText: normalized,
        reason: "Explicit YES reply received.",
      };
    }
    if (keyword === "no" && (code === "2" || (expectedNorm && code === expectedNorm))) {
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

  if (locale === "mr") {
    const amountPart = amountText ? ` रक्कम ${amountText} आहे.` : "";
    const statusPart = quorum.isExpired
      ? "या प्रस्तावाची मुदत संपली आहे; न बोललेल्या सदस्यांची संमती ग्राह्य धरली जात नाही."
      : quorum.isApproved
      ? `बहुमत पूर्ण झाले आहे (${quorum.yesCount}/${quorum.requiredApprovals} होकार).`
      : `मंजुरीसाठी ${quorum.totalEligibleMembers} पैकी ${quorum.requiredApprovals} सदस्यांचा होकार हवा आहे. आतापर्यंत ${quorum.yesCount} होकार आले आहेत. मंजुरीसाठी YES 1 किंवा नकारासाठी NO 2 पाठवा.`;
    return `प्रस्ताव: ${proposal.title}. ऑर्डर: ${proposal.orderName}.${amountPart} ${statusPart}`;
  }

  if (locale === "hi") {
    const amountPart = amountText ? ` कुल राशि ${amountText} है।` : "";
    const statusPart = quorum.isExpired
      ? "इस प्रस्ताव की समय-सीमा समाप्त हो चुकी है; चुप रहने को कभी सहमति नहीं माना जाता।"
      : quorum.isApproved
      ? `समूह बहुमत पूरा हो गया है (${quorum.yesCount}/${quorum.requiredApprovals} हाँ)।`
      : `मंजूरी के लिए ${quorum.totalEligibleMembers} में से ${quorum.requiredApprovals} सदस्यों की सहमति जरूरी है। अभी तक ${quorum.yesCount} हाँ मिले हैं। मंजूरी के लिए YES 1 या अस्वीकृति के लिए NO 2 भेजें।`;
    return `प्रस्ताव: ${proposal.title}। ऑर्डर: ${proposal.orderName}।${amountPart} ${statusPart}`;
  }

  const amountPart = amountText ? ` Amount: ${amountText}.` : "";
  const statusPart = quorum.isExpired
    ? "This approval window has expired, and silence never counts as consent."
    : quorum.isApproved
    ? `Quorum is complete with ${quorum.yesCount} of ${quorum.requiredApprovals} approvals.`
    : `${quorum.requiredApprovals} of ${quorum.totalEligibleMembers} members are needed for majority approval. ${quorum.yesCount} have replied YES so far. Tap Approve (YES 1) or Reject (NO 2).`;
  return `Proposal: ${proposal.title} for ${proposal.orderName}.${amountPart} ${statusPart}`;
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
  invalidSmsNotice: string;
  offlineQueuedNotice: string;
}

export const APPROVALS_COPY: Record<Locale, ApprovalsConsoleCopy> = {
  en: {
    eyebrow: "Group Consent & Member Voting • Screen 2",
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
        subtitle: "Once expires_at passes, proposals close automatically without auto-approval.",
      },
    ],
    proposalListTitle: "Active Proposals & Votes",
    quorumCardTitle: "Live Quorum Tally",
    quorumMathLabel: "Majority Quorum Rule",
    progressLabel: "Explicit Approvals Toward Quorum",
    yesVotesLabel: "Approved (YES 1)",
    noVotesLabel: "Rejected (NO 2)",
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
      "Members on basic phones can reply YES 1, yes, or 1 to approve, or NO 2, no, or 2 to reject.",
    smsInputLabel: "Enter SMS / Keypad Reply",
    smsInputPlaceholder: "e.g. YES 1, 1, NO 2, 2…",
    sendSmsButton: "Submit SMS Code",
    myVoteStatusTitle: "Your Recorded Vote Status",
    notVotedYet: "You have not voted on this proposal yet — silence does not count as approval.",
    statusLabels: {
      pending: "Pending Quorum",
      approved: "Approved by Quorum",
      rejected: "Rejected by Group",
      expired: "Expired (Not Approved)",
    },
    typeLabels: {
      pricing_quote: "Fair Price Quote",
      payout_release: "Payout Release",
      allocation_plan: "Work Allocation",
      buyer_counter: "Buyer Counter-Offer",
      quality_rework: "Quality Rework",
      rescue_plan: "Rescue Plan",
    },
    duplicateMemberError: "Your vote has already been recorded for this proposal.",
    expiredBlockNotice:
      "This approval window has expired. Expired requests never auto-approve or accept late votes.",
    invalidSmsNotice:
      "Unrecognized or empty reply — it was ignored and did NOT count as approval.",
    offlineQueuedNotice:
      "Offline mode active: your vote was saved to OfflineQueueBanner and will sync via Idempotency-Key.",
  },
  mr: {
    eyebrow: "गट संमती आणि सदस्य मतदान • स्क्रीन २",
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
    yesVotesLabel: "मंजूर (YES 1)",
    noVotesLabel: "नकार (NO 2)",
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
      "साध्या फोनवरून मंजुरीसाठी YES 1, yes किंवा 1, आणि नकारासाठी NO 2, no किंवा 2 पाठवता येते.",
    smsInputLabel: "SMS / कीपॅड उत्तर लिहा",
    smsInputPlaceholder: "उदा. YES 1, 1, NO 2, 2…",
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
    invalidSmsNotice:
      "अस्पष्ट किंवा रिकामा मजकूर — हा अमान्य म्हणून वगळला गेला आणि संमती मानला नाही.",
    offlineQueuedNotice:
      "ऑफलाइन मोड सुरू आहे: तुमचे मत रांगेत जतन झाले असून इंटरनेट आल्यावर सिंक होईल.",
  },
  hi: {
    eyebrow: "समूह सहमति और सदस्य मतदान • स्क्रीन 2",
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
    yesVotesLabel: "मंजूर (YES 1)",
    noVotesLabel: "अस्वीकृत (NO 2)",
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
      "साधारण फोन से मंजूरी के लिए YES 1, yes या 1 और अस्वीकृति के लिए NO 2, no या 2 भेजा जा सकता है।",
    smsInputLabel: "SMS / कीपैड उत्तर लिखें",
    smsInputPlaceholder: "जैसे YES 1, 1, NO 2, 2…",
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
    invalidSmsNotice:
      "अस्पष्ट या खाली संदेश — इसे अमान्य मानकर अनदेखा किया गया और मंजूरी नहीं गिना गया।",
    offlineQueuedNotice:
      "ऑफ़लाइन मोड सक्रिय: आपका वोट कतार में सहेजा गया है और ऑनलाइन होने पर सिंक होगा।",
  },
};
