import { fromPaise, toPaise } from "./engines";
import type { Locale } from "./i18n";
import type {
  ProgressHeatmapDay,
  ProgressPaymentStatus,
  ProgressWorkQualityStatus,
} from "../types/api";

export interface HeatmapWeekColumn {
  weekIndex: number;
  days: Array<ProgressHeatmapDay | null>;
}

export interface HeatmapMonthMarker {
  label: string;
  weekIndex: number;
}

/**
 * Computes `max(0, approvedEarnings - verifiedPayments)` in exact paise so UI
 * helpers match backend Decimal calculations.
 */
export function calculatePendingBalanceFromApproved(
  approvedEarnings: string | number,
  verifiedReceived: string | number
): string {
  const approvedPaise = Math.max(0, toPaise(approvedEarnings));
  const receivedPaise = Math.max(0, toPaise(verifiedReceived));
  return fromPaise(Math.max(0, approvedPaise - receivedPaise)).toFixed(2);
}

/**
 * Aligns daily contribution cells into Sunday-start GitHub-style week columns
 * along with localized month header markers.
 */
export function buildContributionCalendarGrid(
  days: ProgressHeatmapDay[],
  locale: Locale = "en"
): {
  weeks: HeatmapWeekColumn[];
  monthMarkers: HeatmapMonthMarker[];
} {
  if (!days || days.length === 0) {
    return { weeks: [], monthMarkers: [] };
  }

  const sorted = [...days].sort((a, b) => a.date.localeCompare(b.date));
  const firstDate = new Date(`${sorted[0].date}T00:00:00`);
  const leadingBlanks = Number.isNaN(firstDate.getTime())
    ? 0
    : firstDate.getDay();

  const padded: Array<ProgressHeatmapDay | null> = [
    ...Array.from({ length: leadingBlanks }, () => null),
    ...sorted,
  ];
  while (padded.length % 7 !== 0) {
    padded.push(null);
  }

  const weeks: HeatmapWeekColumn[] = [];
  const monthMarkers: HeatmapMonthMarker[] = [];
  const intlLocale =
    locale === "mr"
      ? "mr-IN"
      : locale === "hi"
      ? "hi-IN"
      : locale === "kn"
      ? "kn-IN"
      : "en-IN";
  const monthFmt = new Intl.DateTimeFormat(intlLocale, { month: "short" });
  let lastMonthKey = "";

  for (let i = 0; i < padded.length; i += 7) {
    const weekSlice = padded.slice(i, i + 7);
    const weekIndex = i / 7;
    weeks.push({ weekIndex, days: weekSlice });

    const firstReal = weekSlice.find((d): d is ProgressHeatmapDay => d !== null);
    if (firstReal) {
      const ym = firstReal.date.slice(0, 7);
      if (ym !== lastMonthKey) {
        const dt = new Date(`${firstReal.date}T00:00:00`);
        const label = Number.isNaN(dt.getTime())
          ? ym
          : monthFmt.format(dt);
        monthMarkers.push({ label, weekIndex });
        lastMonthKey = ym;
      }
    }
  }

  return { weeks, monthMarkers };
}

export function formatMonthLabel(month: number, locale: Locale): string {
  const intlLocale =
    locale === "mr"
      ? "mr-IN"
      : locale === "hi"
      ? "hi-IN"
      : locale === "kn"
      ? "kn-IN"
      : "en-IN";
  const dt = new Date(2026, Math.max(0, Math.min(11, month - 1)), 1);
  return new Intl.DateTimeFormat(intlLocale, { month: "long" }).format(dt);
}

export interface ProgressCopy {
  eyebrow: string;
  title: string;
  subtitle: string;
  refreshBtn: string;
  loadingLabel: string;
  errorTitle: string;
  retryBtn: string;
  filters: {
    yearLabel: string;
    monthLabel: string;
    allYears: string;
    allMonths: string;
    memberSwitchLabel: string;
    viewingSelfBadge: string;
    viewingShgMemberBadge: string;
  };
  profile: {
    shgLabel: string;
    skillsLabel: string;
    noSkillsYet: string;
    dailyHoursLabel: (hours: number) => string;
    availableLabel: string;
    onLeaveLabel: string;
    uploadPhotoBtn: string;
    updatingPhoto: string;
    editProfileLink: string;
  };
  shgBanner: {
    title: string;
    membersCount: (count: number) => string;
    workCompleted: string;
    approvedEarnings: string;
    received: string;
    pending: string;
  };
  cards: {
    workCompletedTitle: string;
    workCompletedHint: (accepted: number) => string;
    approvedEarningsTitle: string;
    approvedEarningsHint: string;
    amountReceivedTitle: string;
    amountReceivedHint: string;
    pendingBalanceTitle: string;
    pendingBalanceHint: string;
    unapprovedNote: (amt: string) => string;
  };
  heatmap: {
    title: string;
    subtitle: string;
    lessLabel: string;
    moreLabel: string;
    activeDaysLabel: (count: number) => string;
    selectDatePrompt: string;
    selectedDateHeading: (dateLabel: string) => string;
    workDoneLabel: string;
    acceptedLabel: string;
    earningsLabel: string;
    approvedBadge: string;
    awaitingApprovalBadge: string;
    noWorkOnDay: string;
    weekdays: [string, string, string];
  };
  workHistory: {
    title: string;
    subtitle: string;
    empty: string;
    cols: {
      date: string;
      orderProduct: string;
      quantity: string;
      accepted: string;
      qualityStatus: string;
      earnings: string;
    };
    statuses: Record<ProgressWorkQualityStatus, string>;
  };
  paymentHistory: {
    title: string;
    subtitle: string;
    empty: string;
    cols: {
      date: string;
      order: string;
      modeRef: string;
      amount: string;
      status: string;
    };
    modeUpi: string;
    modeCash: string;
    statuses: Record<ProgressPaymentStatus, string>;
  };
  ledger: {
    title: string;
    subtitle: string;
    tabCombined: string;
    tabWork: string;
    tabPayments: string;
    empty: string;
    viewProfileLink: string;
  };
}

export const PROGRESS_COPY: Record<Locale, ProgressCopy> = {
  en: {
    eyebrow: "Member Activity & Earnings",
    title: "My Progress",
    subtitle:
      "Track your daily work, quality-approved output, verified payments, and exact pending balance in one clear view.",
    refreshBtn: "Refresh",
    loadingLabel: "Loading your progress…",
    errorTitle: "Could not load progress records",
    retryBtn: "Retry",
    filters: {
      yearLabel: "Year",
      monthLabel: "Month",
      allYears: "All Years",
      allMonths: "All Months",
      memberSwitchLabel: "Inspect SHG Member",
      viewingSelfBadge: "My Dashboard",
      viewingShgMemberBadge: "SHG Member View",
    },
    profile: {
      shgLabel: "Self-Help Group",
      skillsLabel: "Skills",
      noSkillsYet: "No skills added yet",
      dailyHoursLabel: (hours) => `${hours} hrs/day capacity`,
      availableLabel: "Available for orders",
      onLeaveLabel: "On leave",
      uploadPhotoBtn: "Change Photo",
      updatingPhoto: "Saving…",
      editProfileLink: "Edit Profile",
    },
    shgBanner: {
      title: "SHG Group Summary (Leader Visibility)",
      membersCount: (count) => `${count} active members`,
      workCompleted: "Group Work",
      approvedEarnings: "Group Approved Pay",
      received: "Group Verified Paid",
      pending: "Group Pending Balance",
    },
    cards: {
      workCompletedTitle: "Total Work Completed",
      workCompletedHint: (accepted) => `${accepted} units quality-accepted`,
      approvedEarningsTitle: "Total Approved Earnings",
      approvedEarningsHint: "From group-approved orders only",
      amountReceivedTitle: "Amount Received",
      amountReceivedHint: "Verified UPI & cash payments",
      pendingBalanceTitle: "Pending Balance",
      pendingBalanceHint: "Approved earnings − verified payments",
      unapprovedNote: (amt) =>
        `${amt} estimated on orders still awaiting group approval (excluded from balance)`,
    },
    heatmap: {
      title: "Monthly Work Activity Calendar",
      subtitle:
        "Darker green days mean more units completed on that day. Tap any date square to see that day’s details.",
      lessLabel: "Less",
      moreLabel: "More",
      activeDaysLabel: (count) => `${count} active work days`,
      selectDatePrompt: "Tap any date square on the calendar to view daily work and earnings.",
      selectedDateHeading: (dateLabel) => `Activity on ${dateLabel}`,
      workDoneLabel: "Work Completed",
      acceptedLabel: "Accepted Qty",
      earningsLabel: "Earned",
      approvedBadge: "Payout Approved",
      awaitingApprovalBadge: "Pending Quorum",
      noWorkOnDay: "No work logged on this date.",
      weekdays: ["Mon", "Wed", "Fri"],
    },
    workHistory: {
      title: "Work History",
      subtitle: "Recent orders, products produced, and quality approval status.",
      empty: "No work logs recorded for the selected period.",
      cols: {
        date: "Date",
        orderProduct: "Order & Product",
        quantity: "Logged Qty",
        accepted: "Accepted",
        qualityStatus: "Quality Status",
        earnings: "Earnings",
      },
      statuses: {
        approved: "Quality Approved",
        rework_pending: "Rework Needed",
        rejected: "Rejected",
        pending_check: "Pending Check",
      },
    },
    paymentHistory: {
      title: "Payment History",
      subtitle: "Order payouts, payment mode, transaction references, and verification status.",
      empty: "No payout records found for the selected period.",
      cols: {
        date: "Date",
        order: "Order",
        modeRef: "Mode & Reference",
        amount: "Amount",
        status: "Transaction Status",
      },
      modeUpi: "UPI",
      modeCash: "Cash",
      statuses: {
        verified_paid: "Verified Paid",
        awaiting_cash_confirm: "Awaiting Cash Confirm",
        pending: "Approved · Ready to Pay",
        awaiting_group_approval: "Awaiting Group Approval",
      },
    },
    ledger: {
      title: "Member Order & Payout Timeline",
      subtitle:
        "Consolidated per-order work output, quality approval, and verified payout status for the selected member.",
      tabCombined: "Combined View",
      tabWork: "Work Log",
      tabPayments: "Payments",
      empty: "No work or payment records found for the selected period.",
      viewProfileLink: "Profile",
    },
  },
  mr: {
    eyebrow: "सदस्य कामकाज व कमाई",
    title: "माझी प्रगती",
    subtitle:
      "तुमचे दैनंदिन काम, गुणवत्तेत पास झालेले नग, मिळालेले पैसे आणि शिल्लक रक्कम एका सोप्या डॅशबोर्डवर पहा.",
    refreshBtn: "ताजे करा",
    loadingLabel: "तुमची प्रगती लोड होत आहे…",
    errorTitle: "प्रगती माहिती लोड होऊ शकली नाही",
    retryBtn: "पुन्हा प्रयत्न करा",
    filters: {
      yearLabel: "वर्ष",
      monthLabel: "महिना",
      allYears: "सर्व वर्षे",
      allMonths: "सर्व महिने",
      memberSwitchLabel: "गट सदस्य निवडा",
      viewingSelfBadge: "माझा डॅशबोर्ड",
      viewingShgMemberBadge: "सदस्य तपशील",
    },
    profile: {
      shgLabel: "बचत गट",
      skillsLabel: "कौशल्ये",
      noSkillsYet: "अद्याप कौशल्ये जोडलेली नाहीत",
      dailyHoursLabel: (hours) => `दररोज ${hours} तास क्षमता`,
      availableLabel: "ऑर्डरसाठी उपलब्ध",
      onLeaveLabel: "रजेवर",
      uploadPhotoBtn: "फोटो बदला",
      updatingPhoto: "जतन करत आहे…",
      editProfileLink: "प्रोफाइल बदला",
    },
    shgBanner: {
      title: "बचत गट एकत्रित प्रगती (प्रमुख दृश्य)",
      membersCount: (count) => `${count} सक्रिय सदस्य`,
      workCompleted: "एकूण गट काम",
      approvedEarnings: "मंजूर गट मोबदला",
      received: "पडताळलेले पेमेंट",
      pending: "गट शिल्लक रक्कम",
    },
    cards: {
      workCompletedTitle: "एकूण पूर्ण केलेले काम",
      workCompletedHint: (accepted) => `${accepted} नग गुणवत्तेत पास`,
      approvedEarningsTitle: "एकूण मंजूर कमाई",
      approvedEarningsHint: "फक्त गट मंजुरी मिळालेल्या ऑर्डर्समधून",
      amountReceivedTitle: "मिळालेली रक्कम",
      amountReceivedHint: "पडताळलेले UPI व रोख पेमेंट",
      pendingBalanceTitle: "येणे शिल्लक रक्कम",
      pendingBalanceHint: "मंजूर कमाई − मिळालेली रक्कम",
      unapprovedNote: (amt) =>
        `${amt} अंदाज गट मंजुरीच्या प्रतीक्षेत असलेल्या ऑर्डर्ससाठी (शिल्लकमध्ये मोजलेले नाही)`,
    },
    heatmap: {
      title: "मासिक कामकाज दिनदर्शिका",
      subtitle:
        "गडद हिरवा दिवस म्हणजे त्या दिवशी जास्त काम झाले. तपशील पाहण्यासाठी कोणत्याही तारखेवर टॅप करा.",
      lessLabel: "कमी",
      moreLabel: "जास्त",
      activeDaysLabel: (count) => `${count} कामाचे सक्रिय दिवस`,
      selectDatePrompt: "त्या दिवसाचे काम व कमाई पाहण्यासाठी कॅलेंडरमधील कोणत्याही तारखेवर टॅप करा.",
      selectedDateHeading: (dateLabel) => `${dateLabel} रोजीचे काम`,
      workDoneLabel: "पूर्ण काम",
      acceptedLabel: "पास झालेले नग",
      earningsLabel: "कमाई",
      approvedBadge: "मोबदला मंजूर",
      awaitingApprovalBadge: "मंजुरी बाकी",
      noWorkOnDay: "या दिवशी कोणतीही काम नोंद नाही.",
      weekdays: ["सोम", "बुध", "शुक्र"],
    },
    workHistory: {
      title: "कामाचा इतिहास",
      subtitle: "अलीकडील ऑर्डर्स, उत्पादने, नग संख्या आणि गुणवत्ता तपासणी स्थिती.",
      empty: "निवडलेल्या कालावधीसाठी कामकाजाची नोंद नाही.",
      cols: {
        date: "तारीख",
        orderProduct: "ऑर्डर व उत्पादन",
        quantity: "नोंदवलेले नग",
        accepted: "पास नग",
        qualityStatus: "गुणवत्ता स्थिती",
        earnings: "कमाई",
      },
      statuses: {
        approved: "गुणवत्ता पास",
        rework_pending: "दुरुस्ती आवश्यक",
        rejected: "नाकारलेले",
        pending_check: "तपासणी बाकी",
      },
    },
    paymentHistory: {
      title: "पेमेंट इतिहास",
      subtitle: "पेमेंट तारखा, रक्कम, UPI/रोख पद्धत आणि व्यवहार स्थिती.",
      empty: "निवडलेल्या कालावधीसाठी पेमेंट नोंद नाही.",
      cols: {
        date: "तारीख",
        order: "ऑर्डर",
        modeRef: "पद्धत व संदर्भ",
        amount: "रक्कम",
        status: "व्यवहार स्थिती",
      },
      modeUpi: "UPI",
      modeCash: "रोख",
      statuses: {
        verified_paid: "पेमेंट पूर्ण (पडताळलेले)",
        awaiting_cash_confirm: "रोख खात्री प्रतीक्षेत",
        pending: "मंजूर · पेमेंट बाकी",
        awaiting_group_approval: "गट मंजुरी प्रतीक्षेत",
      },
    },
    ledger: {
      title: "ऑर्डर काम व पेमेंट टाइमलाइन",
      subtitle:
        "निवडलेल्या सदस्याचे प्रत्येक ऑर्डरनुसार काम, गुणवत्ता मंजुरी आणि पेमेंट स्थिती एकत्र पहा.",
      tabCombined: "एकत्रित",
      tabWork: "कामाचा इतिहास",
      tabPayments: "पेमेंट इतिहास",
      empty: "निवडलेल्या कालावधीसाठी काम किंवा पेमेंट नोंदी आढळल्या नाहीत.",
      viewProfileLink: "प्रोफाइल",
    },
  },
  hi: {
    eyebrow: "सदस्य कार्य और कमाई",
    title: "मेरी प्रगति",
    subtitle:
      "अपना दैनिक काम, गुणवत्ता पास उत्पादन, प्राप्त भुगतान और बकाया राशि एक आसान डैशबोर्ड में देखें।",
    refreshBtn: "रीफ़्रेश",
    loadingLabel: "आपकी प्रगति लोड हो रही है…",
    errorTitle: "प्रगति विवरण लोड नहीं हो सका",
    retryBtn: "पुनः प्रयास करें",
    filters: {
      yearLabel: "वर्ष",
      monthLabel: "महीना",
      allYears: "सभी वर्ष",
      allMonths: "सभी महीने",
      memberSwitchLabel: "समूह सदस्य चुनें",
      viewingSelfBadge: "मेरा डैशबोर्ड",
      viewingShgMemberBadge: "सदस्य विवरण",
    },
    profile: {
      shgLabel: "स्वयं सहायता समूह",
      skillsLabel: "कौशल",
      noSkillsYet: "अभी कोई कौशल नहीं जोड़ा गया",
      dailyHoursLabel: (hours) => `${hours} घंटे/दिन क्षमता`,
      availableLabel: "ऑर्डर के लिए उपलब्ध",
      onLeaveLabel: "छुट्टी पर",
      uploadPhotoBtn: "फ़ोटो बदलें",
      updatingPhoto: "सहेजा जा रहा है…",
      editProfileLink: "प्रोफ़ाइल संपादित करें",
    },
    shgBanner: {
      title: "समूह कुल प्रगति (प्रमुख दृश्य)",
      membersCount: (count) => `${count} सक्रिय सदस्य`,
      workCompleted: "समूह कार्य",
      approvedEarnings: "स्वीकृत समूह कमाई",
      received: "सत्यापित भुगतान",
      pending: "समूह बकाया राशि",
    },
    cards: {
      workCompletedTitle: "कुल पूर्ण कार्य",
      workCompletedHint: (accepted) => `${accepted} इकाइयां गुणवत्ता पास`,
      approvedEarningsTitle: "कुल स्वीकृत कमाई",
      approvedEarningsHint: "केवल समूह द्वारा स्वीकृत ऑर्डर से",
      amountReceivedTitle: "प्राप्त राशि",
      amountReceivedHint: "सत्यापित UPI और नकद भुगतान",
      pendingBalanceTitle: "बकाया राशि",
      pendingBalanceHint: "स्वीकृत कमाई − सत्यापित भुगतान",
      unapprovedNote: (amt) =>
        `${amt} अनुमानित राशि समूह स्वीकृति की प्रतीक्षा में है (बकाया में शामिल नहीं)`,
    },
    heatmap: {
      title: "मासिक कार्य कैलेंडर",
      subtitle:
        "गहरा हरा दिन उस दिन अधिक काम को दर्शाता है। विवरण देखने के लिए किसी भी तारीख़ पर टैप करें।",
      lessLabel: "कम",
      moreLabel: "अधिक",
      activeDaysLabel: (count) => `${count} सक्रिय कार्य दिवस`,
      selectDatePrompt: "उस दिन का काम और कमाई देखने के लिए कैलेंडर में किसी तारीख़ पर टैप करें।",
      selectedDateHeading: (dateLabel) => `${dateLabel} का कार्य`,
      workDoneLabel: "पूर्ण कार्य",
      acceptedLabel: "स्वीकृत मात्रा",
      earningsLabel: "कमाई",
      approvedBadge: "भुगतान स्वीकृत",
      awaitingApprovalBadge: "स्वीकृति बाकी",
      noWorkOnDay: "इस तारीख़ को कोई काम दर्ज नहीं है।",
      weekdays: ["सोम", "बुध", "शुक्र"],
    },
    workHistory: {
      title: "कार्य इतिहास",
      subtitle: "हाल के ऑर्डर, उत्पाद, मात्रा और गुणवत्ता स्वीकृति स्थिति।",
      empty: "चुनी गई अवधि के लिए कोई कार्य लॉग नहीं मिला।",
      cols: {
        date: "तारीख़",
        orderProduct: "ऑर्डर और उत्पाद",
        quantity: "दर्ज मात्रा",
        accepted: "स्वीकृत",
        qualityStatus: "गुणवत्ता स्थिति",
        earnings: "कमाई",
      },
      statuses: {
        approved: "गुणवत्ता स्वीकृत",
        rework_pending: "सुधार आवश्यक",
        rejected: "अस्वीकृत",
        pending_check: "जांच बाकी",
      },
    },
    paymentHistory: {
      title: "भुगतान इतिहास",
      subtitle: "भुगतान तिथियां, राशि, भुगतान माध्यम और लेन-देन की स्थिति।",
      empty: "चुनी गई अवधि के लिए कोई भुगतान रिकॉर्ड नहीं मिला।",
      cols: {
        date: "तारीख़",
        order: "ऑर्डर",
        modeRef: "माध्यम व संदर्भ",
        amount: "राशि",
        status: "लेन-देन स्थिति",
      },
      modeUpi: "UPI",
      modeCash: "नकद",
      statuses: {
        verified_paid: "सत्यापित भुगतान",
        awaiting_cash_confirm: "नकद पुष्टि प्रतीक्षारत",
        pending: "स्वीकृत · भुगतान शेष",
        awaiting_group_approval: "समूह स्वीकृति प्रतीक्षारत",
      },
    },
    ledger: {
      title: "ऑर्डर कार्य और भुगतान समयरेखा",
      subtitle:
        "चुने गए सदस्य का प्रत्येक ऑर्डर के अनुसार कार्य, गुणवत्ता स्वीकृति और भुगतान स्थिति एक साथ देखें।",
      tabCombined: "संयुक्त दृश्य",
      tabWork: "कार्य इतिहास",
      tabPayments: "भुगतान इतिहास",
      empty: "चुनी गई अवधि के लिए कोई कार्य या भुगतान रिकॉर्ड नहीं मिला।",
      viewProfileLink: "प्रोफ़ाइल",
    },
  },
  kn: {
    eyebrow: "ಸದಸ್ಯರ ಚಟುವಟಿಕೆ ಮತ್ತು ಗಳಿಕೆ",
    title: "ನನ್ನ ಪ್ರಗತಿ",
    subtitle:
      "ನಿಮ್ಮ ದೈನಂದಿನ ಕೆಲಸ, ಗುಣಮಟ್ಟ ಅನುಮೋದಿತ ಉತ್ಪಾದನೆ, ಪರಿಶೀಲಿಸಿದ ಪಾವತಿಗಳು ಮತ್ತು ನಿಖರ ಬಾಕಿ ಮೊತ್ತವನ್ನು ಒಂದೇ ನೋಟದಲ್ಲಿ ನೋಡಿ.",
    refreshBtn: "ರಿಫ್ರೆಶ್",
    loadingLabel: "ನಿಮ್ಮ ಪ್ರಗತಿ ಲೋಡ್ ಆಗುತ್ತಿದೆ…",
    errorTitle: "ಪ್ರಗತಿ ದಾಖಲೆಗಳನ್ನು ಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ",
    retryBtn: "ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ",
    filters: {
      yearLabel: "ವರ್ಷ",
      monthLabel: "ತಿಂಗಳು",
      allYears: "ಎಲ್ಲಾ ವರ್ಷಗಳು",
      allMonths: "ಎಲ್ಲಾ ತಿಂಗಳುಗಳು",
      memberSwitchLabel: "SHG ಸದಸ್ಯರನ್ನು ಪರಿಶೀಲಿಸಿ",
      viewingSelfBadge: "ನನ್ನ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್",
      viewingShgMemberBadge: "SHG ಸದಸ್ಯರ ನೋಟ",
    },
    profile: {
      shgLabel: "ಸ್ವಸಹಾಯ ಸಂಘ",
      skillsLabel: "ಕೌಶಲ್ಯಗಳು",
      noSkillsYet: "ಇನ್ನೂ ಯಾವುದೇ ಕೌಶಲ್ಯಗಳನ್ನು ಸೇರಿಸಲಾಗಿಲ್ಲ",
      dailyHoursLabel: (hours) => `ದಿನಕ್ಕೆ ${hours} ಗಂಟೆಗಳ ಸಾಮರ್ಥ್ಯ`,
      availableLabel: "ಆರ್ಡರ್‌ಗಳಿಗೆ ಲಭ್ಯವಿದೆ",
      onLeaveLabel: "ಸದ್ಯ ವಿರಾಮದಲ್ಲಿದ್ದಾರೆ",
      uploadPhotoBtn: "ಫೋಟೋ ಬದಲಾಯಿಸಿ",
      updatingPhoto: "ಉಳಿಸಲಾಗುತ್ತಿದೆ…",
      editProfileLink: "ಪ್ರೊಫೈಲ್ ಸಂಪಾದಿಸಿ",
    },
    shgBanner: {
      title: "SHG ಗುಂಪು ಸಾರಾಂಶ",
      membersCount: (count) => `${count} ಸಕ್ರಿಯ ಸದಸ್ಯರು`,
      workCompleted: "ಪೂರ್ಣಗೊಂಡ ಒಟ್ಟು ಕೆಲಸ",
      approvedEarnings: "ಅನುಮೋದಿತ ಗಳಿಕೆ",
      received: "ಪರಿಶೀಲಿಸಿದ ಪಾವತಿ",
      pending: "ಬಾಕಿ ಮೊತ್ತ",
    },
    cards: {
      workCompletedTitle: "ಪೂರ್ಣಗೊಂಡ ಒಟ್ಟು ಕೆಲಸ",
      workCompletedHint: (accepted) => `${accepted} ಘಟಕಗಳು ಗುಣಮಟ್ಟ ಸ್ವೀಕೃತ`,
      approvedEarningsTitle: "ಒಟ್ಟು ಅನುಮೋದಿತ ಗಳಿಕೆ",
      approvedEarningsHint: "ಗುಂಪು ಅನುಮೋದಿಸಿದ ಆರ್ಡರ್‌ಗಳಿಂದ ಮಾತ್ರ",
      amountReceivedTitle: "ಪಡೆದ ಮೊತ್ತ",
      amountReceivedHint: "ಪರಿಶೀಲಿಸಿದ UPI ಮತ್ತು ನಗದು ಪಾವತಿಗಳು",
      pendingBalanceTitle: "ಬಾಕಿ ಮೊತ್ತ",
      pendingBalanceHint: "ಅನುಮೋದಿತ ಗಳಿಕೆ − ಪರಿಶೀಲಿಸಿದ ಪಾವತಿಗಳು",
      unapprovedNote: (amt) =>
        `ಗುಂಪಿನ ಅನುಮೋದನೆಗಾಗಿ ಕಾಯುತ್ತಿರುವ ಆರ್ಡರ್‌ಗಳಲ್ಲಿ ₹${amt} ಅಂದಾಜಿಸಲಾಗಿದೆ (ಬಾಕಿಯಲ್ಲಿ ಸೇರಿಸಲಾಗಿಲ್ಲ)`,
    },
    heatmap: {
      title: "ಮಾಸಿಕ ಕೆಲಸದ ಚಟುವಟಿಕೆ ಕ್ಯಾಲೆಂಡರ್",
      subtitle:
        "ಆ ದಿನ ಪೂರ್ಣಗೊಂಡ ಕೆಲಸ, ಸ್ವೀಕೃತ ಪ್ರಮಾಣ ಮತ್ತು ಗಳಿಕೆಯನ್ನು ನೋಡಲು ಯಾವುದೇ ದಿನವನ್ನು ಟ್ಯಾಪ್ ಮಾಡಿ.",
      lessLabel: "ಕಡಿಮೆ",
      moreLabel: "ಹೆಚ್ಚು",
      activeDaysLabel: (count) => `${count} ಸಕ್ರಿಯ ಕೆಲಸದ ದಿನಗಳು`,
      selectDatePrompt: "ದೈನಂದಿನ ವಿವರಗಳನ್ನು ನೋಡಲು ಹಸಿರು ಚೌಕವನ್ನು ಆರಿಸಿ.",
      selectedDateHeading: (dateLabel) => `${dateLabel} ರ ಚಟುವಟಿಕೆ`,
      workDoneLabel: "ಪೂರ್ಣಗೊಂಡ ಕೆಲಸ",
      acceptedLabel: "ಸ್ವೀಕೃತ ಪ್ರಮಾಣ",
      earningsLabel: "ಆ ದಿನದ ಗಳಿಕೆ",
      approvedBadge: "ಅನುಮೋದಿತ",
      awaitingApprovalBadge: "ಗುಂಪು ಅನುಮೋದನೆ ಬಾಕಿ",
      noWorkOnDay: "ಈ ದಿನಾಂಕದಂದು ಯಾವುದೇ ಕೆಲಸ ದಾಖಲಾಗಿಲ್ಲ.",
      weekdays: ["ಸೋಮ", "ಬುಧ", "ಶುಕ್ರ"],
    },
    workHistory: {
      title: "ಕೆಲಸದ ಇತಿಹಾಸ",
      subtitle: "ಇತ್ತೀಚಿನ ಆರ್ಡರ್‌ಗಳು, ಉತ್ಪನ್ನಗಳು, ಪ್ರಮಾಣಗಳು ಮತ್ತು ಗುಣಮಟ್ಟ ಅನುಮೋದನೆ ಸ್ಥಿತಿ.",
      empty: "ಆಯ್ಕೆ ಮಾಡಿದ ಅವಧಿಗೆ ಯಾವುದೇ ಕೆಲಸದ ದಾಖಲೆಗಳು ಕಂಡುಬಂದಿಲ್ಲ.",
      cols: {
        date: "ದಿನಾಂಕ",
        orderProduct: "ಆರ್ಡರ್ ಮತ್ತು ಉತ್ಪನ್ನ",
        quantity: "ದಾಖಲಿಸಿದ ಪ್ರಮಾಣ",
        accepted: "ಸ್ವೀಕೃತ",
        qualityStatus: "ಗುಣಮಟ್ಟ ಸ್ಥಿತಿ",
        earnings: "ಗಳಿಕೆ",
      },
      statuses: {
        approved: "ಗುಣಮಟ್ಟ ಅನುಮೋದಿತ",
        rework_pending: "ಮರುಪರಿಶೀಲನೆ ಬಾಕಿ",
        rejected: "ತಿರಸ್ಕೃತ",
        pending_check: "ಪರಿಶೀಲನೆ ಬಾಕಿ",
      },
    },
    paymentHistory: {
      title: "ಪಾವತಿ ಇತಿಹಾಸ",
      subtitle: "ಪಾವತಿ ದಿನಾಂಕಗಳು, ಮೊತ್ತಗಳು, ವಿಧಾನ ಮತ್ತು ವಹಿವಾಟು ಸ್ಥಿತಿ.",
      empty: "ಆಯ್ಕೆ ಮಾಡಿದ ಅವಧಿಗೆ ಯಾವುದೇ ಪಾವತಿ ದಾಖಲೆಗಳು ಕಂಡುಬಂದಿಲ್ಲ.",
      cols: {
        date: "ದಿನಾಂಕ",
        order: "ಆರ್ಡರ್",
        modeRef: "ವಿಧಾನ ಮತ್ತು ಉಲ್ಲೇಖ",
        amount: "ಮೊತ್ತ",
        status: "ವಹಿವಾಟು ಸ್ಥಿತಿ",
      },
      modeUpi: "UPI",
      modeCash: "ನಗದು",
      statuses: {
        verified_paid: "ಪರಿಶೀಲಿಸಿದ ಪಾವತಿ",
        awaiting_cash_confirm: "ನಗದು ದೃಢೀಕರಣ ಬಾಕಿ",
        pending: "ಅನುಮೋದಿತ · ಪಾವತಿ ಬಾಕಿ",
        awaiting_group_approval: "ಗುಂಪು ಅನುಮೋದನೆ ಬಾಕಿ",
      },
    },
    ledger: {
      title: "ಆರ್ಡರ್ ಕೆಲಸ ಮತ್ತು ಪಾವತಿ ವಿವರ",
      subtitle:
        "ಆಯ್ಕೆ ಮಾಡಿದ ಸದಸ್ಯರ ಪ್ರತಿ ಆರ್ಡರ್‌ನ ಕೆಲಸ, ಗುಣಮಟ್ಟ ಅನುಮೋದನೆ ಮತ್ತು ಪಾವತಿ ಸ್ಥಿತಿಯನ್ನು ಒಂದೇ ಕಡೆ ನೋಡಿ.",
      tabCombined: "ಒಟ್ಟು ನೋಟ",
      tabWork: "ಕೆಲಸದ ಇತಿಹಾಸ",
      tabPayments: "ಪಾವತಿ ಇತಿಹಾಸ",
      empty: "ಆಯ್ಕೆ ಮಾಡಿದ ಅವಧಿಗೆ ಯಾವುದೇ ಕೆಲಸ ಅಥವಾ ಪಾವತಿ ದಾಖಲೆಗಳು ಕಂಡುಬಂದಿಲ್ಲ.",
      viewProfileLink: "ಪ್ರೊಫೈಲ್",
    },
  },
};
