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

export interface SmsMemberOption {
  id: string;
  name: string;
  phoneSuffix: string;
}

export const DEMO_SHG_MEMBERS: SmsMemberOption[] = [
  { id: "member-01", name: "Sunita Jadhav", phoneSuffix: "••4101" },
  { id: "member-02", name: "Kavita Pawar", phoneSuffix: "••4102" },
  { id: "member-03", name: "Meena Shinde", phoneSuffix: "••4103" },
  { id: "member-04", name: "Rekha More", phoneSuffix: "••4104" },
  { id: "member-05", name: "Asha Kulkarni", phoneSuffix: "••4105" },
  { id: "member-06", name: "Lata Deshmukh", phoneSuffix: "••4106" },
  { id: "member-07", name: "Priya Patil", phoneSuffix: "••4107" },
  { id: "member-08", name: "Savita Bhosale", phoneSuffix: "••4108" },
  { id: "member-09", name: "Mangal Sawant", phoneSuffix: "••4109" },
  { id: "member-10", name: "Usha Chavan", phoneSuffix: "••4110" },
  { id: "member-11", name: "Nanda Gaikwad", phoneSuffix: "••4111" },
  { id: "member-12", name: "Jyoti Kale", phoneSuffix: "••4112" },
];

export const DEFAULT_ELIGIBLE_MEMBERS = 12;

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

  const nowMs = (params.now ?? new Date()).getTime();
  const expiresMs = Date.parse(params.expiresAt);
  const isExpired = Boolean(
    params.forceExpired || (Number.isFinite(expiresMs) && nowMs >= expiresMs)
  );

  let status: ProposalStatus;
  let isApproved = false;
  let quorumReached = false;
  let reason: string;

  if (isExpired) {
    status = "expired";
    reason = "Approval window has expired; expired requests never auto-approve.";
  } else if (yesCount >= requiredApprovals) {
    status = "approved";
    isApproved = true;
    quorumReached = true;
    reason = `Quorum reached with ${yesCount} of ${totalEligibleMembers} explicit approvals.`;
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
    : `${quorum.requiredApprovals} of ${quorum.totalEligibleMembers} members are needed for majority approval. ${quorum.yesCount} have replied YES so far. Reply YES 1 to approve or NO 2 to reject.`;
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
  simulatorTitle: string;
  simulatorSubtitle: string;
  selectMemberLabel: string;
  quickButtonsLabel: string;
  smsInputLabel: string;
  smsInputPlaceholder: string;
  sendSmsButton: string;
  ledgerTitle: string;
  emptyLedger: string;
  statusLabels: Record<ProposalStatus, string>;
  typeLabels: Record<string, string>;
  duplicateMemberError: string;
  expiredBlockNotice: string;
  invalidSmsNotice: string;
  offlineQueuedNotice: string;
}

export const APPROVALS_COPY: Record<Locale, ApprovalsConsoleCopy> = {
  en: {
    eyebrow: "Group Consent & SMS Voting • Screen 2",
    title: "Group Approvals Console",
    subtitle:
      "Every quote, work plan, and payout needs explicit majority consent. Members without smartphones can vote by simple SMS replies.",
    guardrailBannerTitle: "Core Guardrail: Silence Never Counts as Consent",
    guardrailBannerBody:
      "Non-replies, unclear text, and expired windows never auto-approve. Explicit YES 1 / 1 replies must reach the majority threshold before the deadline.",
    rules: [
      {
        title: "Silence Is Never Consent",
        subtitle: "Unanswered messages stay pending and never count toward approval.",
      },
      {
        title: "Strict >50% Majority",
        subtitle: "For 12 eligible members, at least 7 explicit YES votes are required.",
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
    simulatorTitle: "Interactive SMS Reply Simulator",
    simulatorSubtitle:
      "Test how feature-phone members reply YES 1, NO 2, or 1 / 2 without needing the app.",
    selectMemberLabel: "Replying SHG Member",
    quickButtonsLabel: "1-Tap SMS Keypad Replies",
    smsInputLabel: "Or Type Any SMS Reply (try 'yes', 'NO 2', or 'maybe')",
    smsInputPlaceholder: "e.g. YES 1, yes, 1, NO 2, no, 2…",
    sendSmsButton: "Send Simulated SMS",
    ledgerTitle: "Recorded SMS & App Votes",
    emptyLedger: "No simulated replies sent in this session yet. Send a reply above to see live quorum updates.",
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
    duplicateMemberError: "This member has already voted on the selected proposal.",
    expiredBlockNotice:
      "This approval window has expired. Expired requests never auto-approve or accept late votes.",
    invalidSmsNotice:
      "Unrecognized or empty reply — it was recorded as invalid and did NOT count as approval.",
    offlineQueuedNotice:
      "Offline mode active: SMS vote saved to OfflineQueueBanner and will sync via Idempotency-Key.",
  },
  mr: {
    eyebrow: "गट संमती आणि SMS मतदान • स्क्रीन २",
    title: "गट मंजुरी केंद्र",
    subtitle:
      "प्रत्येक दर, काम वाटप आणि मोबदल्यासाठी स्पष्ट बहुमत आवश्यक आहे. साधा फोन असलेल्या सदस्यांनाही SMS द्वारे मत देता येते.",
    guardrailBannerTitle: "मुख्य नियम: शांत राहणे म्हणजे संमती नाही",
    guardrailBannerBody:
      "उत्तर न देणे, अस्पष्ट मजकूर किंवा मुदत संपलेला प्रस्ताव कधीही आपोआप मंजूर होत नाही. मुदतीपूर्वी स्पष्ट YES 1 / 1 मते बहुमतापर्यंत पोहोचणे आवश्यक आहे.",
    rules: [
      {
        title: "शांतता म्हणजे होकार नाही",
        subtitle: "उत्तर न दिलेल्या सदस्यांची मते कधीही संमती मानली जात नाहीत.",
      },
      {
        title: "स्पष्ट >५०% बहुमत",
        subtitle: "१२ पात्र सदस्यांपैकी किमान ७ सदस्यांचा स्पष्ट होकार आवश्यक आहे.",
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
    simulatorTitle: "SMS उत्तर सिम्युलेटर",
    simulatorSubtitle:
      "स्मार्टफोन नसलेले सदस्य YES 1, NO 2 किंवा 1 / 2 पाठवून कसे मत देतात ते पहा.",
    selectMemberLabel: "उत्तर देणारी सदस्य",
    quickButtonsLabel: "१-टॅप SMS कीपॅड उत्तरे",
    smsInputLabel: "किंवा कोणताही SMS मजकूर लिहा (उदा. 'yes', 'NO 2', 'maybe')",
    smsInputPlaceholder: "उदा. YES 1, yes, 1, NO 2…",
    sendSmsButton: "SMS उत्तर पाठवा",
    ledgerTitle: "नोंदवलेली SMS व अॅप मते",
    emptyLedger: "या सत्रात अद्याप SMS उत्तर पाठवलेले नाही. थेट प्रगती पाहण्यासाठी वर मत पाठवा.",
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
    duplicateMemberError: "या सदस्याने या प्रस्तावावर आधीच मत दिले आहे.",
    expiredBlockNotice:
      "या प्रस्तावाची मुदत संपली आहे. मुदत संपलेले प्रस्ताव कधीही आपोआप मंजूर होत नाहीत.",
    invalidSmsNotice:
      "अस्पष्ट किंवा रिकामा मजकूर — हा अमान्य म्हणून नोंदवला गेला आणि संमती मानला नाही.",
    offlineQueuedNotice:
      "ऑफलाइन मोड सुरू आहे: SMS मत रांगेत जतन झाले असून इंटरनेट आल्यावर सिंक होईल.",
  },
  hi: {
    eyebrow: "समूह सहमति और SMS मतदान • स्क्रीन 2",
    title: "समूह स्वीकृति कंसोल",
    subtitle:
      "हर कीमत, कार्य बंटवारे और भुगतान के लिए स्पष्ट बहुमत जरूरी है। बिना स्मार्टफोन वाले सदस्य भी SMS भेजकर वोट दे सकते हैं।",
    guardrailBannerTitle: "मुख्य नियम: चुप्पी को कभी सहमति नहीं माना जाता",
    guardrailBannerBody:
      "जवाब न देना, अस्पष्ट संदेश या समय-सीमा समाप्त होना कभी अपने आप मंजूरी नहीं बनता। समय से पहले स्पष्ट YES 1 / 1 वोट बहुमत तक पहुंचना जरूरी है।",
    rules: [
      {
        title: "चुप्पी सहमति नहीं है",
        subtitle: "बिना जवाब वाले सदस्यों को कभी सहमति में नहीं गिना जाता।",
      },
      {
        title: "स्पष्ट >50% बहुमत",
        subtitle: "12 पात्र सदस्यों में से कम से कम 7 स्पष्ट हाँ वोट जरूरी हैं।",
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
    simulatorTitle: "इंटरैक्टिव SMS उत्तर सिम्युलेटर",
    simulatorSubtitle:
      "देखें कि बिना स्मार्टफोन वाले सदस्य YES 1, NO 2 या 1 / 2 भेजकर कैसे वोट देते हैं।",
    selectMemberLabel: "उत्तर देने वाली सदस्य",
    quickButtonsLabel: "1-टैप SMS कीपैड उत्तर",
    smsInputLabel: "या कोई भी SMS संदेश लिखें (जैसे 'yes', 'NO 2', 'maybe')",
    smsInputPlaceholder: "जैसे YES 1, yes, 1, NO 2…",
    sendSmsButton: "सिम्युलेटेड SMS भेजें",
    ledgerTitle: "दर्ज किए गए SMS और ऐप वोट",
    emptyLedger: "इस सत्र में अभी कोई SMS उत्तर नहीं भेजा गया है। लाइव प्रगति देखने के लिए ऊपर वोट भेजें।",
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
    duplicateMemberError: "इस सदस्य ने इस प्रस्ताव पर पहले ही वोट दे दिया है।",
    expiredBlockNotice:
      "इस प्रस्ताव की समय-सीमा समाप्त हो गई है। समाप्त प्रस्ताव कभी अपने आप मंजूर नहीं होते।",
    invalidSmsNotice:
      "अस्पष्ट या खाली संदेश — इसे अमान्य दर्ज किया गया और मंजूरी नहीं माना गया।",
    offlineQueuedNotice:
      "ऑफ़लाइन मोड सक्रिय: SMS वोट कतार में सहेजा गया है और ऑनलाइन होने पर सिंक होगा।",
  },
};
