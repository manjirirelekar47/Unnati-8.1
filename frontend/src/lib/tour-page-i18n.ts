import type { Locale } from "./i18n";

export interface TourPageCopy {
  eyebrow: string;
  pageTitle: string;
  pageSubtitle: string;
  startSpotlightBtn: string;
  replayIntroBtn: string;
  journeyHeading: string;
  journeySampleBadge: string;
  rolesSectionTitle: string;
  spotlightStepsHeading: string;
  supportingPagesHeading: string;
  completedBadge: string;
  practiceSectionTitle: string;
  practiceModeBadge: string;
  costingPractice: {
    title: string;
    caption: string;
    materialLabel: string;
    quoteLabel: string;
    pieceRateLabel: string;
    wageSafeBadge: string;
  };
  availabilityPractice: {
    title: string;
    caption: string;
    toggleBtnAvailable: string;
    toggleBtnLeave: string;
    statusAvailable: string;
    statusLeave: string;
    unitsWord: string;
  };
  quorumPractice: {
    title: string;
    caption: string;
    yesBtn: string;
    noBtn: string;
    resetBtn: string;
    majorityPassed: string;
    majorityNeeded: string;
  };
}

export const TOUR_PAGE_COPY: Record<Locale, TourPageCopy> = {
  en: {
    eyebrow: "Visual Guide",
    pageTitle: "How UNNATI Works",
    pageSubtitle: "7 clear steps from order to payout — tap below to explore or practice.",
    startSpotlightBtn: "Start Guided Tour",
    replayIntroBtn: "Replay Intro",
    journeyHeading: "Order Journey",
    journeySampleBadge: "Sample · ORD-2026-101",
    rolesSectionTitle: "Pick a Role",
    spotlightStepsHeading: "Main Tour Steps",
    supportingPagesHeading: "Extra Quick Pages",
    completedBadge: "Done",
    practiceSectionTitle: "Try It Yourself",
    practiceModeBadge: "Practice Mode · Safe Sandbox",
    costingPractice: {
      title: "1. Price & Pay per Item",
      caption: "Tap - / + on material cost to see fair quote & pay per item.",
      materialLabel: "Material Cost",
      quoteLabel: "Fair Quote",
      pieceRateLabel: "Pay per Item",
      wageSafeBadge: "₹480+/day Wage Safe",
    },
    availabilityPractice: {
      title: "2. Leave & Fair Split",
      caption: "Toggle Meena's leave to watch 100 sets rebalance.",
      toggleBtnAvailable: "Toggle Meena Leave",
      toggleBtnLeave: "Toggle Meena Back",
      statusAvailable: "Active",
      statusLeave: "Leave",
      unitsWord: "sets",
    },
    quorumPractice: {
      title: "3. Group Vote (4/6)",
      caption: "Tap YES or NO. Silence never counts as consent.",
      yesBtn: "YES",
      noBtn: "NO",
      resetBtn: "Reset",
      majorityPassed: "Quorum Passed (4+ YES)",
      majorityNeeded: "Needs 4 / 6 YES",
    },
  },
  mr: {
    eyebrow: "सोपे मार्गदर्शन",
    pageTitle: "उन्नती कसे काम करते",
    pageSubtitle: "ऑर्डरपासून पेमेंटपर्यंत ७ सोपे टप्पे — खाली पाहून सराव करा.",
    startSpotlightBtn: "सहल सुरू करा",
    replayIntroBtn: "पुन्हा ओळख पहा",
    journeyHeading: "ऑर्डरचा प्रवास",
    journeySampleBadge: "नमुना · ORD-2026-101",
    rolesSectionTitle: "भूमिका निवडा",
    spotlightStepsHeading: "मुख्य सहल टप्पे",
    supportingPagesHeading: "इतर जलद पाने",
    completedBadge: "पूर्ण",
    practiceSectionTitle: "स्वतः करून पहा",
    practiceModeBadge: "सराव मोड · सुरक्षित",
    costingPractice: {
      title: "१. दर आणि प्रति नग",
      caption: "माल खर्च बदलून सुचवलेला दर व प्रति नग मजुरी पहा.",
      materialLabel: "माल खर्च",
      quoteLabel: "योग्य दर",
      pieceRateLabel: "प्रति नग",
      wageSafeBadge: "₹४८०+/दिवस सुरक्षित",
    },
    availabilityPractice: {
      title: "२. रजा व समान वाटप",
      caption: "मीनाची रजा बदलून १०० सेट्सचे वाटप पहा.",
      toggleBtnAvailable: "मीना रजेवर",
      toggleBtnLeave: "मीना उपलब्ध",
      statusAvailable: "उपलब्ध",
      statusLeave: "रजेवर",
      unitsWord: "सेट्स",
    },
    quorumPractice: {
      title: "३. गट मतदान (४/६)",
      caption: "YES किंवा NO दाबा. मौन म्हणजे होकार नाही.",
      yesBtn: "होय (YES)",
      noBtn: "नाही (NO)",
      resetBtn: "रीसेट",
      majorityPassed: "कोरम पूर्ण (४+ होय)",
      majorityNeeded: "४ / ६ होय आवश्यक",
    },
  },
  hi: {
    eyebrow: "विज़ुअल गाइड",
    pageTitle: "उन्नति कैसे काम करता है",
    pageSubtitle: "ऑर्डर से भुगतान तक 7 आसान कदम — नीचे देखें और अभ्यास करें।",
    startSpotlightBtn: "टूर शुरू करें",
    replayIntroBtn: "परिचय फिर देखें",
    journeyHeading: "ऑर्डर की यात्रा",
    journeySampleBadge: "नमूना · ORD-2026-101",
    rolesSectionTitle: "भूमिका चुनें",
    spotlightStepsHeading: "मुख्य टूर कदम",
    supportingPagesHeading: "अन्य त्वरित पेज",
    completedBadge: "पूरा",
    practiceSectionTitle: "खुद आज़माएं",
    practiceModeBadge: "अभ्यास मोड · सुरक्षित",
    costingPractice: {
      title: "1. दाम और प्रति पीस",
      caption: "माल खर्च बदलें और सही भाव व प्रति-पीस दर देखें।",
      materialLabel: "माल खर्च",
      quoteLabel: "सही भाव",
      pieceRateLabel: "प्रति पीस",
      wageSafeBadge: "₹480+/दिन सुरक्षित",
    },
    availabilityPractice: {
      title: "2. छुट्टी व बंटवारा",
      caption: "मीना की छुट्टी बदलकर 100 सेट का बंटवारा देखें।",
      toggleBtnAvailable: "मीना छुट्टी पर",
      toggleBtnLeave: "मीना वापस",
      statusAvailable: "उपलब्ध",
      statusLeave: "छुट्टी",
      unitsWord: "सेट",
    },
    quorumPractice: {
      title: "3. समूह वोट (4/6)",
      caption: "YES या NO दबाएं। चुप्पी कभी सहमति नहीं होती।",
      yesBtn: "हाँ (YES)",
      noBtn: "नहीं (NO)",
      resetBtn: "रीसेट",
      majorityPassed: "कोरम पास (4+ हाँ)",
      majorityNeeded: "4 / 6 हाँ ज़रूरी",
    },
  },
  kn: {
    eyebrow: "ದೃಶ್ಯ ಮಾರ್ಗದರ್ಶಿ",
    pageTitle: "ಉನ್ನತಿ ಹೇಗೆ ಕೆಲಸ ಮಾಡುತ್ತದೆ",
    pageSubtitle: "ಆರ್ಡರ್‌ನಿಂದ ಪಾವತಿಯವರೆಗೆ 7 ಸ್ಪಷ್ಟ ಹಂತಗಳು — ನೋಡಲು ಅಥವಾ ಅಭ್ಯಾಸ ಮಾಡಲು ಕೆಳಗೆ ಒತ್ತಿರಿ.",
    startSpotlightBtn: "ಮಾರ್ಗದರ್ಶಿ ಪ್ರವಾಸ ಪ್ರಾರಂಭಿಸಿ",
    replayIntroBtn: "ಪರಿಚಯವನ್ನು ಮತ್ತೆ ನೋಡಿ",
    journeyHeading: "ಆರ್ಡರ್ ಪಯಣ",
    journeySampleBadge: "ಮಾದರಿ · ORD-2026-101",
    rolesSectionTitle: "ಪಾತ್ರವನ್ನು ಆಯ್ಕೆಮಾಡಿ",
    spotlightStepsHeading: "ಮುಖ್ಯ ಪ್ರವಾಸ ಹಂತಗಳು",
    supportingPagesHeading: "ಹೆಚ್ಚುವರಿ ತ್ವರಿತ ಪುಟಗಳು",
    completedBadge: "ಪೂರ್ಣ",
    practiceSectionTitle: "ನೀವೇ ಪ್ರಯತ್ನಿಸಿ",
    practiceModeBadge: "ಅಭ್ಯಾಸ ಮೋಡ್ · ಸುರಕ್ಷಿತ",
    costingPractice: {
      title: "1. ಬೆಲೆ ಮತ್ತು ಪ್ರತಿ ವಸ್ತು ಪಾವತಿ",
      caption: "ನ್ಯಾಯಯುತ ದರ ಮತ್ತು ಪ್ರತಿ ವಸ್ತುವಿನ ಕೂಲಿ ನೋಡಲು ವಸ್ತು ವೆಚ್ಚದ ಮೇಲೆ - / + ಒತ್ತಿರಿ.",
      materialLabel: "ವಸ್ತು ವೆಚ್ಚ",
      quoteLabel: "ನ್ಯಾಯಯುತ ದರ",
      pieceRateLabel: "ಪ್ರತಿ ವಸ್ತುವಿಗೆ",
      wageSafeBadge: "₹480+/ದಿನ ಕೂಲಿ ಸುರಕ್ಷಿತ",
    },
    availabilityPractice: {
      title: "2. ರಜೆ ಮತ್ತು ನ್ಯಾಯಯುತ ಹಂಚಿಕೆ",
      caption: "100 ಸೆಟ್‌ಗಳ ಮರುಹಂಚಿಕೆಯನ್ನು ನೋಡಲು ಮೀನಾ ರಜೆಯನ್ನು ಬದಲಿಸಿ.",
      toggleBtnAvailable: "ಮೀನಾ ರಜೆಯಲ್ಲಿ",
      toggleBtnLeave: "ಮೀನಾ ವಾಪಸ್",
      statusAvailable: "ಲಭ್ಯ",
      statusLeave: "ರಜೆ",
      unitsWord: "ಸೆಟ್‌ಗಳು",
    },
    quorumPractice: {
      title: "3. ಗುಂಪು ಮತ (4/6)",
      caption: "YES ಅಥವಾ NO ಒತ್ತಿರಿ. ಮೌನವು ಎಂದಿಗೂ ಸಮ್ಮತಿಯಲ್ಲ.",
      yesBtn: "ಹೌದು (YES)",
      noBtn: "ಇಲ್ಲ (NO)",
      resetBtn: "ಮರುಹೊಂದಿಸಿ",
      majorityPassed: "ಕೋರಮ್ ಪೂರ್ಣ (4+ ಹೌದು)",
      majorityNeeded: "4 / 6 ಹೌದು ಅಗತ್ಯವಿದೆ",
    },
  },
};
