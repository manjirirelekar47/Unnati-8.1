import type { Locale } from "./i18n";
import { copyTextToClipboard, type ShareSlipData } from "./share-slip";

const DEVANAGARI_DIGITS_MAP: Record<string, string> = {
  "०": "0",
  "१": "1",
  "२": "2",
  "३": "3",
  "४": "4",
  "५": "5",
  "६": "6",
  "७": "7",
  "८": "8",
  "९": "9",
};

function toAsciiDigits(raw: string): string {
  return raw.replace(/[०-९]/g, (ch) => DEVANAGARI_DIGITS_MAP[ch] ?? ch);
}

/**
 * Deterministic demo member mobile directory so "Send via SMS" buttons
 * pre-address basic feature-phone numbers cleanly when live API records omit PII phones.
 */
const MEMBER_DEMO_PHONES_BY_ID: Record<string, string> = {
  "m-01": "+919823011001",
  "m-02": "+919823011002",
  "m-03": "+919823011003",
  "m-04": "+919823011004",
  "m-05": "+919823011005",
  "m-06": "+919823011006",
  "m-07": "+919823011007",
  "m-08": "+919823011008",
  "m-09": "+919823011009",
  "m-10": "+919823011010",
  "m-11": "+919823011011",
  "m-12": "+919823011012",
  "22222222-2222-4222-8222-000000000001": "+919823011221",
  "22222222-2222-4222-8222-000000000002": "+919823011222",
  "22222222-2222-4222-8222-000000000003": "+919823011223",
  "22222222-2222-4222-8222-000000000004": "+919823011224",
  "22222222-2222-4222-8222-000000000005": "+919823011225",
  "22222222-2222-4222-8222-000000000006": "+919823011226",
  "22222222-2222-4222-8222-000000000101": "+919823011301",
  "22222222-2222-4222-8222-000000000102": "+919823011302",
  "22222222-2222-4222-8222-000000000103": "+919823011303",
};

const MEMBER_DEMO_PHONES_BY_NAME: Record<string, string> = {
  "sunita deshmukh": "+919823011221",
  "kavita shinde": "+919823011222",
  "meena kulkarni": "+919823011223",
  "mangalatai shinde": "+919823011001",
  "sunita jadhav": "+919823011002",
  "kavita pawar": "+919823011003",
  "anita kulkarni": "+919823011004",
  "pooja deshpande": "+919823011005",
  "meena more": "+919823011006",
  "savita bhosale": "+919823011007",
  "rekha gaikwad": "+919823011008",
  "lata chavan": "+919823011009",
  "asha kamble": "+919823011010",
  "usha thorat": "+919823011011",
  "nirmala kale": "+919823011012",
  "member a (demo)": "+919823011222",
  "member b (demo)": "+919823011224",
  "member c (demo)": "+919823011225",
  "member d (demo)": "+919823011226",
};

/**
 * Normalize Indian mobile numbers to E.164 (`+91XXXXXXXXXX`) for `sms:` links.
 * Returns `""` when blank or unparseable so group broadcasts open `sms:?body=...`.
 */
export function normalizeIndianPhoneForSms(raw?: string | null): string {
  if (!raw || !raw.trim()) return "";
  const trimmed = toAsciiDigits(raw.trim());
  const startsWithPlus = trimmed.startsWith("+");
  const digits = trimmed.replace(/\D/g, "");
  if (!digits) return "";

  let tenDigit = digits;
  if (tenDigit.length === 12 && tenDigit.startsWith("91")) {
    tenDigit = tenDigit.slice(2);
  } else if (tenDigit.length === 11 && tenDigit.startsWith("0")) {
    tenDigit = tenDigit.slice(1);
  }

  if (tenDigit.length === 10 && /^[6-9]/.test(tenDigit)) {
    return `+91${tenDigit}`;
  }

  if (startsWithPlus && digits.length >= 7 && digits.length <= 15) {
    return `+${digits}`;
  }

  return "";
}

export function resolveMemberPhone(
  memberId?: string | null,
  memberName?: string | null,
  explicitPhone?: string | null
): string {
  const normalizedExplicit = normalizeIndianPhoneForSms(explicitPhone);
  if (normalizedExplicit) return normalizedExplicit;

  if (memberId && MEMBER_DEMO_PHONES_BY_ID[memberId]) {
    return MEMBER_DEMO_PHONES_BY_ID[memberId];
  }

  if (memberName) {
    const cleanName = memberName.trim().toLowerCase();
    if (MEMBER_DEMO_PHONES_BY_NAME[cleanName]) {
      return MEMBER_DEMO_PHONES_BY_NAME[cleanName];
    }
    const baseName = cleanName.replace(/\s*\(.*?\)\s*/g, "").trim();
    if (MEMBER_DEMO_PHONES_BY_NAME[baseName]) {
      return MEMBER_DEMO_PHONES_BY_NAME[baseName];
    }
  }

  return "";
}

/**
 * Strip Markdown emphasis (`**`, `*`, `__`, backticks) and leading heading hashes (`# `)
 * so SMS bodies stay clean on basic feature phones.
 */
export function stripMarkdownForSms(text: string): string {
  return text
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/\*([^*\n]+)\*/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function buildSmsUri(body: string, phone?: string | null): string {
  const cleanPhone = normalizeIndianPhoneForSms(phone);
  const cleanBody = stripMarkdownForSms(body);
  const encoded = encodeURIComponent(cleanBody);
  return cleanPhone ? `sms:${cleanPhone}?body=${encoded}` : `sms:?body=${encoded}`;
}

export function buildQuoteSmsText(
  params: {
    orderCode?: string;
    title: string;
    quantitySummary: string;
    totalAmountInr: string;
    dueDate?: string;
    buyerName?: string;
  },
  locale: Locale
): string {
  const idPart = params.orderCode ? `${params.orderCode} - ` : "";
  if (locale === "mr") {
    return stripMarkdownForSms(
      [
        `उन्नती ऑर्डर दरपत्रक: ${idPart}${params.title}`,
        params.buyerName ? `खरेदीदार: ${params.buyerName}` : "",
        `प्रमाण: ${params.quantitySummary}`,
        `एकूण रक्कम: ${params.totalAmountInr}`,
        params.dueDate ? `अंतिम तारीख: ${params.dueDate}` : "",
        `मंजुरीसाठी YES किंवा नकारासाठी NO पाठवा.`,
      ]
        .filter(Boolean)
        .join("\n")
    );
  }
  if (locale === "hi") {
    return stripMarkdownForSms(
      [
        `उन्नति ऑर्डर कोटेशन: ${idPart}${params.title}`,
        params.buyerName ? `खरीदार: ${params.buyerName}` : "",
        `मात्रा: ${params.quantitySummary}`,
        `कुल राशि: ${params.totalAmountInr}`,
        params.dueDate ? `लक्ष्य तिथि: ${params.dueDate}` : "",
        `सहमति के लिए YES या अस्वीकृति के लिए NO लिखकर भेजें।`,
      ]
        .filter(Boolean)
        .join("\n")
    );
  }
  return stripMarkdownForSms(
    [
      `UNNATI Order Quote: ${idPart}${params.title}`,
      params.buyerName ? `Buyer: ${params.buyerName}` : "",
      `Qty: ${params.quantitySummary}`,
      `Total: ${params.totalAmountInr}`,
      params.dueDate ? `Due: ${params.dueDate}` : "",
      `Reply YES to approve or NO to reject.`,
    ]
      .filter(Boolean)
      .join("\n")
  );
}

export function buildBuyerLinkSmsText(
  params: {
    orderCode?: string;
    title: string;
    buyerName?: string;
    url: string;
  },
  locale: Locale
): string {
  const idPart = params.orderCode ? `${params.orderCode} - ` : "";
  if (locale === "mr") {
    return stripMarkdownForSms(
      [
        `उन्नती ऑर्डर प्रगती व पेमेंट लिंक: ${idPart}${params.title}`,
        params.buyerName ? `नमस्कार ${params.buyerName},` : "",
        `ऑर्डरची स्थिती व पेमेंट पुष्टी येथे पहा: ${params.url}`,
      ]
        .filter(Boolean)
        .join("\n")
    );
  }
  if (locale === "hi") {
    return stripMarkdownForSms(
      [
        `उन्नति ऑर्डर प्रगति और भुगतान लिंक: ${idPart}${params.title}`,
        params.buyerName ? `नमस्ते ${params.buyerName},` : "",
        `ऑर्डर स्थिति और भुगतान पुष्टि यहां देखें: ${params.url}`,
      ]
        .filter(Boolean)
        .join("\n")
    );
  }
  return stripMarkdownForSms(
    [
      `UNNATI Order Milestone & Payment Link: ${idPart}${params.title}`,
      params.buyerName ? `Dear ${params.buyerName},` : "",
      `Track progress & confirm payment here: ${params.url}`,
    ]
      .filter(Boolean)
      .join("\n")
  );
}

export function buildTaskAssignmentSmsText(
  params: {
    memberName: string;
    orderTitle: string;
    taskName: string;
    quantity: number;
    unitLabel?: string;
    dueDate?: string;
  },
  locale: Locale
): string {
  const unit = params.unitLabel?.trim() || (locale === "mr" ? "नग" : locale === "hi" ? "इकाइयां" : "units");
  if (locale === "mr") {
    return stripMarkdownForSms(
      [
        `नमस्कार ${params.memberName}, उन्नती काम वाटप:`,
        `ऑर्डर: ${params.orderTitle}`,
        `काम: ${params.taskName}`,
        `लक्ष्य प्रमाण: ${params.quantity} ${unit}`,
        params.dueDate ? `अंतिम तारीख: ${params.dueDate}` : "",
        `पूर्ण झाल्यावर कामाची नोंद करा.`,
      ]
        .filter(Boolean)
        .join("\n")
    );
  }
  if (locale === "hi") {
    return stripMarkdownForSms(
      [
        `नमस्ते ${params.memberName}, उन्नति कार्य आवंटन:`,
        `ऑर्डर: ${params.orderTitle}`,
        `कार्य: ${params.taskName}`,
        `लक्ष्य मात्रा: ${params.quantity} ${unit}`,
        params.dueDate ? `अंतिम तिथि: ${params.dueDate}` : "",
        `पूरा होने पर कार्य दर्ज करें।`,
      ]
        .filter(Boolean)
        .join("\n")
    );
  }
  return stripMarkdownForSms(
    [
      `Hello ${params.memberName}, UNNATI Task Assigned:`,
      `Order: ${params.orderTitle}`,
      `Task: ${params.taskName}`,
      `Target Qty: ${params.quantity} ${unit}`,
      params.dueDate ? `Due Date: ${params.dueDate}` : "",
      `Please log completed units once ready.`,
    ]
      .filter(Boolean)
      .join("\n")
  );
}

export function buildQuorumReminderSmsText(
  params: {
    proposalTitle: string;
    summary: string;
    deadline: string;
    yesCount?: number;
    requiredApprovals?: number;
  },
  locale: Locale
): string {
  const tallyLine =
    typeof params.yesCount === "number" && typeof params.requiredApprovals === "number"
      ? locale === "mr"
        ? `सध्याची मते: ${params.yesCount}/${params.requiredApprovals}`
        : locale === "hi"
        ? `वर्तमान सहमति: ${params.yesCount}/${params.requiredApprovals}`
        : `Current votes: ${params.yesCount}/${params.requiredApprovals}`
      : "";
  if (locale === "mr") {
    return stripMarkdownForSms(
      [
        `उन्नती गट मंजुरी आठवण: ${params.proposalTitle}`,
        params.summary,
        tallyLine,
        `मुदत: ${params.deadline}`,
        `मंजुरीसाठी YES किंवा नकारासाठी NO असा SMS पाठवा.`,
      ]
        .filter(Boolean)
        .join("\n")
    );
  }
  if (locale === "hi") {
    return stripMarkdownForSms(
      [
        `उन्नति समूह मंजूरी अनुस्मारक: ${params.proposalTitle}`,
        params.summary,
        tallyLine,
        `अंतिम समय: ${params.deadline}`,
        `मंजूरी के लिए YES या अस्वीकृति के लिए NO लिखकर भेजें।`,
      ]
        .filter(Boolean)
        .join("\n")
    );
  }
  return stripMarkdownForSms(
    [
      `UNNATI Group Approval Reminder: ${params.proposalTitle}`,
      params.summary,
      tallyLine,
      `Deadline: ${params.deadline}`,
      `Reply YES to approve or NO to reject.`,
    ]
      .filter(Boolean)
      .join("\n")
  );
}

export function buildMemberPayoutSmsText(
  params: {
    memberName: string;
    orderTitle: string;
    acceptedUnits: number;
    unitLabel: string;
    pieceRateInr: string;
    netPayoutInr: string;
    statusLabel: string;
  },
  locale: Locale
): string {
  if (locale === "mr") {
    return stripMarkdownForSms(
      [
        `उन्नती मोबदला माहिती - ${params.memberName}`,
        `ऑर्डर: ${params.orderTitle}`,
        `मंजूर (दर्जा A): ${params.acceptedUnits} ${params.unitLabel} x ${params.pieceRateInr}`,
        `निव्वळ मोबदला: ${params.netPayoutInr}`,
        `स्थिती: ${params.statusLabel}`,
      ].join("\n")
    );
  }
  if (locale === "hi") {
    return stripMarkdownForSms(
      [
        `उन्नति भुगतान विवरण - ${params.memberName}`,
        `ऑर्डर: ${params.orderTitle}`,
        `स्वीकृत (ग्रेड A): ${params.acceptedUnits} ${params.unitLabel} x ${params.pieceRateInr}`,
        `शुद्ध भुगतान: ${params.netPayoutInr}`,
        `स्थिति: ${params.statusLabel}`,
      ].join("\n")
    );
  }
  return stripMarkdownForSms(
    [
      `UNNATI Payout Update - ${params.memberName}`,
      `Order: ${params.orderTitle}`,
      `Grade A Accepted: ${params.acceptedUnits} ${params.unitLabel} x ${params.pieceRateInr}`,
      `Net Payout: ${params.netPayoutInr}`,
      `Status: ${params.statusLabel}`,
    ].join("\n")
  );
}

export function buildReworkSmsText(
  params: {
    memberName: string;
    orderTitle: string;
    reworkQuantity: number;
    unitLabel: string;
    defectNote: string;
  },
  locale: Locale
): string {
  if (locale === "mr") {
    return stripMarkdownForSms(
      [
        `उन्नती गुणवत्ता दुरुस्ती सूचना - ${params.memberName}`,
        `ऑर्डर: ${params.orderTitle}`,
        `दुरुस्ती नग: ${params.reworkQuantity} ${params.unitLabel}`,
        `कारण: ${params.defectNote}`,
        `कृपया दुरुस्त करून पुन्हा गुणवत्ता तपासणीसाठी द्या.`,
      ].join("\n")
    );
  }
  if (locale === "hi") {
    return stripMarkdownForSms(
      [
        `उन्नति गुणवत्ता सुधार सूचना - ${params.memberName}`,
        `ऑर्डर: ${params.orderTitle}`,
        `सुधार मात्रा: ${params.reworkQuantity} ${params.unitLabel}`,
        `विवरण: ${params.defectNote}`,
        `कृपया सुधार करके दोबारा जांच के लिए दें।`,
      ].join("\n")
    );
  }
  return stripMarkdownForSms(
    [
      `UNNATI Quality Rework Notice - ${params.memberName}`,
      `Order: ${params.orderTitle}`,
      `Rework Qty: ${params.reworkQuantity} ${params.unitLabel}`,
      `Note: ${params.defectNote}`,
      `Please fix and submit for re-inspection.`,
    ].join("\n")
  );
}

export function buildSlipSmsText(
  slip: ShareSlipData,
  options?: { upiId?: string; paymentRef?: string; locale?: Locale }
): string {
  const locale = options?.locale ?? "en";
  if (slip.kind === "quote") {
    return buildQuoteSmsText(
      {
        orderCode: slip.orderCode,
        title: slip.title,
        buyerName: slip.buyerName,
        quantitySummary: slip.quantitySummary,
        totalAmountInr: slip.totalAmountInr,
        dueDate: slip.dueDate,
      },
      locale
    );
  }
  const extraRef = options?.paymentRef?.trim()
    ? `\nRef: ${options.paymentRef.trim()}`
    : "";
  return `${buildMemberPayoutSmsText(
    {
      memberName: slip.memberName,
      orderTitle: slip.orderTitle,
      acceptedUnits: slip.acceptedUnits,
      unitLabel: slip.unitLabel,
      pieceRateInr: slip.pieceRateInr,
      netPayoutInr: slip.netPayoutInr,
      statusLabel: slip.stageLabel,
    },
    locale
  )}${extraRef}`;
}

export async function triggerSmsShare(params: {
  body: string;
  phone?: string | null;
  launchUri?: boolean;
}): Promise<{ uri: string; cleanBody: string; copied: boolean }> {
  const cleanBody = stripMarkdownForSms(params.body);
  const uri = buildSmsUri(cleanBody, params.phone);
  const copied = await copyTextToClipboard(cleanBody);

  const shouldLaunch = params.launchUri ?? true;
  if (
    shouldLaunch &&
    typeof window !== "undefined" &&
    typeof document !== "undefined" &&
    !/jsdom/i.test(window.navigator?.userAgent || "")
  ) {
    try {
      const anchor = document.createElement("a");
      anchor.href = uri;
      anchor.style.display = "none";
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
    } catch {
      // Clipboard copy already succeeded cleanly for desktop fallback
    }
  }

  return { uri, cleanBody, copied };
}

export function buildInviteShareSmsText(
  params: {
    role: "quality_checker" | "member";
    inviteCode: string;
    groupName?: string;
    loginUrl?: string;
  },
  locale: Locale
): string {
  const group = params.groupName?.trim() || "UNNATI SHG";
  const urlLine = params.loginUrl?.trim() ? params.loginUrl.trim() : "";

  if (locale === "mr") {
    const roleLabel =
      params.role === "quality_checker" ? "गुणवत्ता तपासनीस" : "बचत गट सदस्य";
    return stripMarkdownForSms(
      [
        `उन्नती आमंत्रण (${group})`,
        `भूमिका: ${roleLabel}`,
        `तुमचा आमंत्रण कोड: ${params.inviteCode}`,
        urlLine ? `लॉगिन लिंक: ${urlLine}` : "",
        `लॉगिन पानावर हा कोड वापरून गटात सहभागी व्हा.`,
      ]
        .filter(Boolean)
        .join("\n")
    );
  }

  if (locale === "hi") {
    const roleLabel =
      params.role === "quality_checker" ? "गुणवत्ता निरीक्षक" : "समूह सदस्य";
    return stripMarkdownForSms(
      [
        `उन्नति आमंत्रण (${group})`,
        `भूमिका: ${roleLabel}`,
        `आपका आमंत्रण कोड: ${params.inviteCode}`,
        urlLine ? `लॉगिन लिंक: ${urlLine}` : "",
        `लॉगिन पेज पर इस कोड से समूह में जुड़ें।`,
      ]
        .filter(Boolean)
        .join("\n")
    );
  }

  const roleLabel =
    params.role === "quality_checker" ? "Quality Checker" : "SHG Member";
  return stripMarkdownForSms(
    [
      `UNNATI Group Invite (${group})`,
      `Role: ${roleLabel}`,
      `Invite Code: ${params.inviteCode}`,
      urlLine ? `Login link: ${urlLine}` : "",
      `Open UNNATI Login and enter this code under "Join with Group Invite Code".`,
    ]
      .filter(Boolean)
      .join("\n")
  );
}

export function buildInviteShareWhatsAppText(
  params: {
    role: "quality_checker" | "member";
    inviteCode: string;
    groupName?: string;
    loginUrl?: string;
  },
  locale: Locale
): string {
  const group = params.groupName?.trim() || "UNNATI SHG";
  const urlLine = params.loginUrl?.trim() ? params.loginUrl.trim() : "";

  if (locale === "mr") {
    const roleLabel =
      params.role === "quality_checker" ? "गुणवत्ता तपासनीस" : "बचत गट सदस्य";
    return [
      `*उन्नती गट आमंत्रण — ${group}*`,
      `भूमिका: ${roleLabel}`,
      `आमंत्रण कोड: *${params.inviteCode}*`,
      urlLine ? `लॉगिन: ${urlLine}` : "",
      `लॉगिन पानावर हा कोड टाकून गटात सामील व्हा.`,
    ]
      .filter(Boolean)
      .join("\n");
  }

  if (locale === "hi") {
    const roleLabel =
      params.role === "quality_checker" ? "गुणवत्ता निरीक्षक" : "समूह सदस्य";
    return [
      `*उन्नति समूह आमंत्रण — ${group}*`,
      `भूमिका: ${roleLabel}`,
      `आमंत्रण कोड: *${params.inviteCode}*`,
      urlLine ? `लॉगिन: ${urlLine}` : "",
      `लॉगिन पेज पर यह कोड डालकर समूह से जुड़ें।`,
    ]
      .filter(Boolean)
      .join("\n");
  }

  const roleLabel =
    params.role === "quality_checker" ? "Quality Checker" : "SHG Member";
  return [
    `*UNNATI SHG Invite — ${group}*`,
    `Role: ${roleLabel}`,
    `Invite Code: *${params.inviteCode}*`,
    urlLine ? `Login: ${urlLine}` : "",
    `Open UNNATI Login and enter this code to join the workspace.`,
  ]
    .filter(Boolean)
    .join("\n");
}
