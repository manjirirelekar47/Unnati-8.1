import type { Locale } from "./i18n";
import { normalizeRoleKey, type CanonicalRole } from "./role-access";

export const LOGIN_TOUR_SEEN_STORAGE_KEY = "unnati_login_tour_seen_v1";
export const INTRO_SEEN_STORAGE_KEY = LOGIN_TOUR_SEEN_STORAGE_KEY;
export const TOUR_VOICE_PREF_STORAGE_KEY = "unnati_tour_voice_v1";

export function getWelcomeSeenStorageKey(role: string | CanonicalRole): string {
  return `unnati_tour_welcome_${normalizeRoleKey(role)}_v1`;
}

export function getTourProgressStorageKey(role: string | CanonicalRole): string {
  return `unnati_tour_progress_${normalizeRoleKey(role)}_v1`;
}

export const TOUR_ROLE_PORTRAIT: Record<CanonicalRole, string> = {
  leader: "/images/tour/role-leader.png",
  member: "/images/tour/role-member.png",
  checker: "/images/tour/role-qc.png",
};

export const TOUR_WELCOME_HERO_IMAGE = "/images/tour/welcome-hero.png";

export interface PreLoginOptionCardCopy {
  id: "demo" | "create";
  badge: string;
  title: string;
  description: string;
}

export interface PreLoginSlideCopy {
  id: string;
  badge: string;
  title: string;
  description: string;
  highlights: string[];
  loginOptions?: [PreLoginOptionCardCopy, PreLoginOptionCardCopy];
}

export interface LoginSpotlightStep {
  id: string;
  targetSelector: string;
  secondarySelector?: string;
  ensureDirectMode?: boolean;
  iconKey: "roles" | "tabs" | "create" | "enter";
  copy: Record<
    Locale,
    {
      badgeLabel: string;
      title: string;
      description: string;
    }
  >;
}

export interface TourStepDefinition {
  id: string;
  route: string;
  openMoreMenu?: boolean;
  iconKey:
    | "users"
    | "bag"
    | "calc"
    | "file"
    | "split"
    | "vote"
    | "wallet"
    | "radar"
    | "user"
    | "offer"
    | "mic"
    | "bell"
    | "shield"
    | "camera"
    | "menu"
    | "sliders";
  ownerRole: CanonicalRole;
  targetSelectors: string[];
  nextHandoffRole: CanonicalRole | null;
  copy: Record<
    Locale,
    {
      title: string;
      description: string;
      handoffShort: string;
      pageLabel: string;
      areaLabel: string;
    }
  >;
}

export interface TourQuickJumpCard {
  id: string;
  route: string;
  isSpotlightStep: boolean;
  copy: Record<
    Locale,
    {
      tabName: string;
      summary: string;
      areaLabel: string;
      cta: string;
    }
  >;
}

export interface OrderJourneyStage {
  stepNumber: string;
  route: string;
  role: CanonicalRole;
  iconKey: "bag" | "calc" | "split" | "mic" | "shield" | "vote" | "wallet";
  copy: Record<
    Locale,
    {
      shortLabel: string;
      sampleStat: string;
    }
  >;
}

export const PRELOGIN_INTRO_COPY: Record<
  Locale,
  {
    skip: string;
    back: string;
    next: string;
    getStarted: string;
    slideCounter: (idx: number, total: number) => string;
    listenSlide: string;
    stopListening: string;
    inviteFlowMemCode: string;
    inviteFlowQcCode: string;
    slides: [PreLoginSlideCopy, PreLoginSlideCopy, PreLoginSlideCopy];
  }
> = {
  en: {
    skip: "Skip",
    back: "Back",
    next: "Next →",
    getStarted: "Get Started → Login",
    slideCounter: (idx, total) => `${idx} / ${total}`,
    listenSlide: "Listen",
    stopListening: "Stop",
    inviteFlowMemCode: "UNNATI-MEM-...",
    inviteFlowQcCode: "UNNATI-QC-...",
    slides: [
      {
        id: "intro-1",
        badge: "Welcome",
        title: "Welcome to UNNATI",
        description:
          "Bulk orders, fair work, and transparent pay for Women's Self-Help Groups.",
        highlights: [
          "Voice & keypad work logging",
          "Invite codes or keypad SMS",
          "English · मराठी · हिंदी",
        ],
      },
      {
        id: "intro-2",
        badge: "Login Options",
        title: "Choose How to Enter",
        description: "Pick demo login in 1 click, or create your own Self-Help Group.",
        loginOptions: [
          {
            id: "demo",
            badge: "Demo / OTP",
            title: "Open Workspace",
            description:
              "Try UNNATI in 1 click, or sign in with your 10-digit mobile number.",
          },
          {
            id: "create",
            badge: "Group Leader",
            title: "Create New SHG",
            description:
              "Start a brand-new Self-Help Group workspace with fresh join codes.",
          },
        ],
        highlights: [
          "Blank mobile = 1-click demo",
          "10-digit mobile = SMS OTP",
          "Leader creates group codes",
        ],
      },
      {
        id: "intro-3",
        badge: "Team Join",
        title: "How Members & Checkers Join",
        description:
          "Leader shares an invite code so Members and Quality Checkers join directly.",
        highlights: [
          "UNNATI-MEM-... joins as Member",
          "UNNATI-QC-... joins as Checker",
          "Tap Join with Invite Code on Login",
        ],
      },
    ],
  },
  mr: {
    skip: "वगळा",
    back: "मागे",
    next: "पुढे →",
    getStarted: "सुरू करा → लॉगिन",
    slideCounter: (idx, total) => `${idx} / ${total}`,
    listenSlide: "ऐका",
    stopListening: "थांबवा",
    inviteFlowMemCode: "UNNATI-MEM-...",
    inviteFlowQcCode: "UNNATI-QC-...",
    slides: [
      {
        id: "intro-1",
        badge: "स्वागत",
        title: "उन्नतीमध्ये स्वागत",
        description:
          "महिला बचत गटांसाठी मोठ्या ऑर्डर्स, योग्य काम आणि पारदर्शक पेमेंट.",
        highlights: [
          "आवाज व कीपॅडने काम नोंद",
          "कोड किंवा साधा SMS प्रवेश",
          "English · मराठी · हिंदी",
        ],
      },
      {
        id: "intro-2",
        badge: "प्रवेश पर्याय",
        title: "प्रवेशाचा मार्ग निवडा",
        description: "१ क्लिकमध्ये डेमो पहा, किंवा तुमचा नवीन बचत गट सुरू करा.",
        loginOptions: [
          {
            id: "demo",
            badge: "डेमो / OTP",
            title: "कामाची जागा उघडा",
            description:
              "१ क्लिकने डेमो पहा किंवा तुमचा १०-अंकी मोबाईल नंबर टाका.",
          },
          {
            id: "create",
            badge: "गट प्रमुख",
            title: "नवीन बचत गट तयार करा",
            description:
              "तुमच्या गटासाठी नवीन कार्यक्षेत्र व सदस्य प्रवेश कोड तयार करा.",
          },
        ],
        highlights: [
          "नंबर रिकामा = १-क्लिक डेमो",
          "१०-अंकी नंबर = SMS OTP",
          "प्रमुख नवीन गट कोड बनवतात",
        ],
      },
      {
        id: "intro-3",
        badge: "गटात सामील",
        title: "सदस्य व तपासणीस कसे जोडतात",
        description:
          "प्रमुख छोटा कोड देतात; सदस्य व तपासणीस थेट आपल्या गटात सामील होतात.",
        highlights: [
          "UNNATI-MEM-... सदस्य प्रवेशासाठी",
          "UNNATI-QC-... तपासणीस प्रवेशासाठी",
          "कोडने सामील व्हा बटनावर टॅप करा",
        ],
      },
    ],
  },
  hi: {
    skip: "छोड़ें",
    back: "पीछे",
    next: "आगे →",
    getStarted: "शुरू करें → लॉगिन",
    slideCounter: (idx, total) => `${idx} / ${total}`,
    listenSlide: "सुनें",
    stopListening: "रोकें",
    inviteFlowMemCode: "UNNATI-MEM-...",
    inviteFlowQcCode: "UNNATI-QC-...",
    slides: [
      {
        id: "intro-1",
        badge: "स्वागत",
        title: "उन्नति में आपका स्वागत है",
        description:
          "महिला स्वयं सहायता समूहों के लिए थोक ऑर्डर, सही काम और साफ भुगतान।",
        highlights: [
          "आवाज़ और कीपैड से काम लॉग",
          "कोड या साधारण SMS से जुड़ें",
          "English · मराठी · हिंदी",
        ],
      },
      {
        id: "intro-2",
        badge: "लॉगिन विकल्प",
        title: "लॉगिन तरीका चुनें",
        description: "1 क्लिक में डेमो खोलें या अपना नया स्वयं सहायता समूह बनाएं।",
        loginOptions: [
          {
            id: "demo",
            badge: "डेमो / OTP",
            title: "कार्यक्षेत्र खोलें",
            description:
              "1 क्लिक में डेमो आज़माएं या अपना 10 अंकों का मोबाइल नंबर डालें।",
          },
          {
            id: "create",
            badge: "समूह प्रमुख",
            title: "नया SHG बनाएं",
            description:
              "नया स्वयं सहायता समूह कार्यक्षेत्र और ताज़ा इनवाइट कोड बनाएं।",
          },
        ],
        highlights: [
          "मोबाइल खाली = 1-क्लिक डेमो",
          "10 अंक का नंबर = SMS OTP",
          "प्रमुख समूह कोड बनाती हैं",
        ],
      },
      {
        id: "intro-3",
        badge: "टीम प्रवेश",
        title: "सदस्य और निरीक्षक कैसे जुड़ें",
        description:
          "प्रमुख छोटा कोड देती हैं ताकि सदस्य और निरीक्षक सीधे समूह से जुड़ सकें।",
        highlights: [
          "UNNATI-MEM-... सदस्य प्रवेश कोड",
          "UNNATI-QC-... निरीक्षक प्रवेश कोड",
          "लॉगिन पर कोड से जुड़ें चुनें",
        ],
      },
    ],
  },
};

export const LOGIN_SPOTLIGHT_STEPS: LoginSpotlightStep[] = [
  {
    id: "login-role-group",
    targetSelector: '[data-testid="login-role-cards-section"]',
    iconKey: "roles",
    copy: {
      en: {
        badgeLabel: "Step 1 · Role",
        title: "Pick Your Role",
        description: "Choose Leader, Member, or Quality Checker.",
      },
      mr: {
        badgeLabel: "पायरी १ · भूमिका",
        title: "तुमची भूमिका निवडा",
        description: "प्रमुख, सदस्य किंवा गुणवत्ता तपासणीस निवडा.",
      },
      hi: {
        badgeLabel: "कदम 1 · भूमिका",
        title: "अपनी भूमिका चुनें",
        description: "प्रमुख, सदस्य या गुणवत्ता निरीक्षक चुनें।",
      },
    },
  },
  {
    id: "login-open-workspace",
    targetSelector: '[data-tour="login-mobile-box"]',
    secondarySelector: '[data-tour="open-workspace-btn"]',
    ensureDirectMode: true,
    iconKey: "tabs",
    copy: {
      en: {
        badgeLabel: "Step 2 · Demo / OTP",
        title: "Open Workspace (Demo or OTP)",
        description:
          "Leave blank for 1-click demo, or enter your 10-digit mobile number.",
      },
      mr: {
        badgeLabel: "पायरी २ · डेमो / OTP",
        title: "कामाची जागा उघडा (डेमो किंवा OTP)",
        description:
          "१-क्लिक डेमोसाठी रिकामा ठेवा, किंवा तुमचा १०-अंकी मोबाईल नंबर टाका.",
      },
      hi: {
        badgeLabel: "कदम 2 · डेमो / OTP",
        title: "कार्यक्षेत्र खोलें (डेमो या OTP)",
        description:
          "1-क्लिक डेमो के लिए खाली छोड़ें, या अपना 10 अंकों का मोबाइल नंबर डालें।",
      },
    },
  },
  {
    id: "login-create-shg",
    targetSelector: '[data-tour="create-shg-btn"]',
    ensureDirectMode: true,
    iconKey: "create",
    copy: {
      en: {
        badgeLabel: "Step 3 · New SHG",
        title: "Create New SHG",
        description:
          "Starting a new group? Tap Create New SHG to register your SHG and get Member & Quality Checker invite codes.",
      },
      mr: {
        badgeLabel: "पायरी ३ · नवीन बचत गट",
        title: "Create New SHG",
        description:
          "नवीन गट सुरू करताय? Create New SHG दाबा आणि सदस्य व तपासणीसांसाठी आमंत्रण कोड मिळवा.",
      },
      hi: {
        badgeLabel: "कदम 3 · नया समूह",
        title: "Create New SHG",
        description:
          "नया समूह शुरू कर रहे हैं? Create New SHG दबाएं और सदस्य व निरीक्षक के लिए इनवाइट कोड पाएं।",
      },
    },
  },
  {
    id: "login-enter-continue",
    targetSelector: '[data-tour="login-continue-btn"]',
    ensureDirectMode: true,
    iconKey: "enter",
    copy: {
      en: {
        badgeLabel: "Step 4 · Enter",
        title: "Enter in 1 Tap",
        description:
          "Tap Continue to enter right away—and Members or Quality Checkers can join using their Leader's invite code.",
      },
      mr: {
        badgeLabel: "पायरी ४ · प्रवेश",
        title: "१ टॅपमध्ये प्रवेश करा",
        description:
          "आत जाण्यासाठी पुढे जा दाबा; सदस्य व तपासणीस प्रमुखाच्या आमंत्रण कोडने सामील होऊ शकतात.",
      },
      hi: {
        badgeLabel: "कदम 4 · प्रवेश",
        title: "1 टैप में प्रवेश करें",
        description:
          "प्रवेश करने के लिए आगे बढ़ें दबाएं; सदस्य और निरीक्षक प्रमुख के इनवाइट कोड से जुड़ सकते हैं।",
      },
    },
  },
];

export const LOGIN_TOUR_HELP_COPY: Record<
  Locale,
  {
    howToLoginBtn: string;
    needHelpTourBtn: string;
    stepBadge: (idx: number, total: number) => string;
    listen: string;
    stop: string;
    back: string;
    next: string;
    done: string;
    skip: string;
  }
> = {
  en: {
    howToLoginBtn: "How to Login?",
    needHelpTourBtn: "Need help logging in? (Tour)",
    stepBadge: (idx, total) => `${idx} / ${total}`,
    listen: "Listen",
    stop: "Stop",
    back: "Back",
    next: "Next →",
    done: "Got it ✓",
    skip: "Skip",
  },
  mr: {
    howToLoginBtn: "लॉगिन कसे करावे?",
    needHelpTourBtn: "लॉगिनसाठी मदत हवी? (सहल)",
    stepBadge: (idx, total) => `${idx} / ${total}`,
    listen: "ऐका",
    stop: "थांबवा",
    back: "मागे",
    next: "पुढे →",
    done: "समजले ✓",
    skip: "वगळा",
  },
  hi: {
    howToLoginBtn: "लॉगिन कैसे करें?",
    needHelpTourBtn: "लॉगिन में मदद चाहिए? (टूर)",
    stepBadge: (idx, total) => `${idx} / ${total}`,
    listen: "सुनें",
    stop: "रोकें",
    back: "पीछे",
    next: "आगे →",
    done: "समझ गई ✓",
    skip: "छोड़ें",
  },
};

export const TOUR_CHROME_COPY: Record<
  Locale,
  {
    tourTriggerLabel: string;
    welcomeTitle: (roleLabel: string) => string;
    welcomeSubtitle: string;
    welcomeVoiceLabel: string;
    welcomeStartBtn: string;
    welcomeVisualBtn: string;
    welcomeExploreBtn: string;
    stepBadge: (step: number, total: number) => string;
    listenStep: string;
    stopStep: string;
    skipTour: string;
    backStep: string;
    nextStep: string;
    finishTour: string;
    companionPill: (done: number, total: number) => string;
    companionResume: string;
    companionRestart: string;
    companionOpenVisual: string;
    companionReplayIntro: string;
    companionHeaderTitle: string;
    roleLabels: Record<CanonicalRole, string>;
  }
> = {
  en: {
    tourTriggerLabel: "Tour",
    welcomeTitle: (roleLabel) => `Welcome, ${roleLabel}!`,
    welcomeSubtitle: "2-minute voice-friendly guide for your role.",
    welcomeVoiceLabel: "Read steps aloud automatically",
    welcomeStartBtn: "Start Guided Tour",
    welcomeVisualBtn: "Open Visual Journey",
    welcomeExploreBtn: "Explore on My Own",
    stepBadge: (step, total) => `${step} / ${total}`,
    listenStep: "Listen",
    stopStep: "Stop",
    skipTour: "Skip",
    backStep: "Back",
    nextStep: "Next →",
    finishTour: "Done ✓",
    companionPill: (done, total) => `Guide · ${done}/${total}`,
    companionResume: "Resume Guided Tour",
    companionRestart: "Restart Role Tour",
    companionOpenVisual: "Open Visual Journey",
    companionReplayIntro: "Replay Intro & Tour",
    companionHeaderTitle: "UNNATI Guide",
    roleLabels: {
      leader: "Leader",
      member: "Member",
      checker: "Quality Checker",
    },
  },
  mr: {
    tourTriggerLabel: "सहल",
    welcomeTitle: (roleLabel) => `स्वागत, ${roleLabel}!`,
    welcomeSubtitle: "तुमच्या भूमिकेसाठी २ मिनिटांचे सोपे मार्गदर्शन.",
    welcomeVoiceLabel: "प्रत्येक पायरी आपोआप वाचून दाखवा",
    welcomeStartBtn: "मार्गदर्शक सहल सुरू करा",
    welcomeVisualBtn: "व्हिज्युअल प्रवास उघडा",
    welcomeExploreBtn: "मी स्वतः पाहते",
    stepBadge: (step, total) => `${step} / ${total}`,
    listenStep: "ऐका",
    stopStep: "थांबवा",
    skipTour: "वगळा",
    backStep: "मागे",
    nextStep: "पुढे →",
    finishTour: "पूर्ण ✓",
    companionPill: (done, total) => `सहल · ${done}/${total}`,
    companionResume: "सहल पुढे सुरू करा",
    companionRestart: "पुन्हा सहल सुरू करा",
    companionOpenVisual: "व्हिज्युअल प्रवास उघडा",
    companionReplayIntro: "ओळख व सहल पुन्हा दाखवा",
    companionHeaderTitle: "उन्नती मार्गदर्शक",
    roleLabels: {
      leader: "प्रमुख",
      member: "सदस्य",
      checker: "तपासणीस",
    },
  },
  hi: {
    tourTriggerLabel: "गाइड",
    welcomeTitle: (roleLabel) => `स्वागत, ${roleLabel}!`,
    welcomeSubtitle: "आपकी भूमिका के लिए 2 मिनट का आसान वॉयस गाइड।",
    welcomeVoiceLabel: "हर कदम अपने आप बोलकर सुनाएं",
    welcomeStartBtn: "गाइडेड टूर शुरू करें",
    welcomeVisualBtn: "विज़ुअल यात्रा खोलें",
    welcomeExploreBtn: "मैं खुद देखूंगी",
    stepBadge: (step, total) => `${step} / ${total}`,
    listenStep: "सुनें",
    stopStep: "रोकें",
    skipTour: "छोड़ें",
    backStep: "पीछे",
    nextStep: "आगे →",
    finishTour: "पूरा ✓",
    companionPill: (done, total) => `गाइड · ${done}/${total}`,
    companionResume: "टूर जारी रखें",
    companionRestart: "टूर फिर शुरू करें",
    companionOpenVisual: "विज़ुअल यात्रा खोलें",
    companionReplayIntro: "परिचय व टूर रीसेट करें",
    companionHeaderTitle: "उन्नति गाइड",
    roleLabels: {
      leader: "प्रमुख",
      member: "सदस्य",
      checker: "निरीक्षक",
    },
  },
};

export const ROLE_SPOTLIGHT_STEPS: Record<CanonicalRole, TourStepDefinition[]> = {
  leader: [
    {
      id: "leader-home-invite",
      route: "/",
      iconKey: "users",
      ownerRole: "leader",
      targetSelectors: ['[data-testid="leader-invite-roster-card"]', "main section"],
      nextHandoffRole: "member",
      copy: {
        en: {
          pageLabel: "Home Invite",
          areaLabel: "Main Navigation",
          title: "Invite Your SHG Team",
          description: "Share join codes via SMS or WhatsApp, and add keypad-phone members.",
          handoffShort: "Next: Record buyer orders",
        },
        mr: {
          pageLabel: "मुख्यपृष्ठ व गट",
          areaLabel: "मुख्य मेनू",
          title: "तुमचा गट जोडा",
          description: "SMS किंवा WhatsApp ने कोड पाठवा आणि कीपॅड सदस्य जोडा.",
          handoffShort: "पुढे: नवीन ऑर्डर नोंदवा",
        },
        hi: {
          pageLabel: "होम व टीम",
          areaLabel: "मुख्य मेनू",
          title: "अपना समूह जोड़ें",
          description: "SMS या WhatsApp से कोड भेजें और कीपैड सदस्य जोड़ें।",
          handoffShort: "आगे: नया ऑर्डर दर्ज करें",
        },
      },
    },
    {
      id: "leader-orders",
      route: "/orders",
      iconKey: "bag",
      ownerRole: "leader",
      targetSelectors: ['[data-testid="record-new-order-btn"]', "main h1"],
      nextHandoffRole: null,
      copy: {
        en: {
          pageLabel: "Orders",
          areaLabel: "Main Navigation",
          title: "Record Buyer Orders",
          description: "Add new bulk orders, check readiness bars, and share buyer links.",
          handoffShort: "Next: Calculate fair price in Costing",
        },
        mr: {
          pageLabel: "ऑर्डर्स",
          areaLabel: "मुख्य मेनू",
          title: "नवीन ऑर्डर नोंदवा",
          description: "मोठ्या ऑर्डर जोडा, स्थिती तपासा आणि खरेदीदार लिंक शेअर करा.",
          handoffShort: "पुढे: खर्चात योग्य दर ठरवा",
        },
        hi: {
          pageLabel: "ऑर्डर",
          areaLabel: "मुख्य मेनू",
          title: "नया ऑर्डर दर्ज करें",
          description: "बड़ा ऑर्डर जोड़ें, तैयारी देखें और खरीदार लिंक भेजें।",
          handoffShort: "आगे: लागत में सही दाम निकालें",
        },
      },
    },
    {
      id: "leader-costing",
      route: "/costing",
      iconKey: "calc",
      ownerRole: "leader",
      targetSelectors: [
        '[data-testid="wage-floor-card"]',
        '[data-testid="send-pricing-proposal-btn"]',
        "main h1",
      ],
      nextHandoffRole: null,
      copy: {
        en: {
          pageLabel: "Costing",
          areaLabel: "More Menu",
          title: "Price & Protect Wages",
          description: "Set material, labour, and fee costs so daily pay meets wage laws.",
          handoffShort: "Next: Review buyer quotes in Proposals",
        },
        mr: {
          pageLabel: "खर्च",
          areaLabel: "More मेनू",
          title: "दर व किमान मजुरी",
          description: "कच्चा माल, मजुरी आणि शुल्क भरा म्हणजे रोजंदारी सुरक्षित राहील.",
          handoffShort: "पुढे: प्रस्तावात कोटेशन तपासा",
        },
        hi: {
          pageLabel: "लागत",
          areaLabel: "More मेनू",
          title: "भाव व न्यूनतम मजदूरी",
          description: "सामग्री, मजदूरी और शुल्क भरें ताकि सही दिहाड़ी सुरक्षित रहे।",
          handoffShort: "आगे: प्रस्ताव में कोटेशन जांचें",
        },
      },
    },
    {
      id: "leader-proposals",
      route: "/proposals",
      iconKey: "file",
      ownerRole: "leader",
      targetSelectors: ['[data-testid="cost-breakdown-pills"]', "main h1"],
      nextHandoffRole: null,
      copy: {
        en: {
          pageLabel: "Proposals",
          areaLabel: "Main Navigation",
          title: "Review Group Quotes",
          description: "Check buyer offers vs fair price, profit pills, and AI safety advice.",
          handoffShort: "Next: Split work across members",
        },
        mr: {
          pageLabel: "प्रस्ताव",
          areaLabel: "मुख्य मेनू",
          title: "गट कोटेशन तपासा",
          description: "खरेदीदाराचा भाव, नफा व खर्चाचे घटक एका नजरेत पहा.",
          handoffShort: "पुढे: सदस्यांत काम वाटा",
        },
        hi: {
          pageLabel: "प्रस्ताव",
          areaLabel: "मुख्य मेनू",
          title: "समूह कोटेशन जांचें",
          description: "खरीदार ऑफर, मुनाफा और लागत पिल्स एक नज़र में देखें।",
          handoffShort: "आगे: सदस्यों में काम बांटें",
        },
      },
    },
    {
      id: "leader-allocation",
      route: "/allocation",
      iconKey: "split",
      ownerRole: "leader",
      targetSelectors: ['[data-testid="allocation-workspace-tablist"]', "main h1"],
      nextHandoffRole: "member",
      copy: {
        en: {
          pageLabel: "Work Split",
          areaLabel: "More Menu",
          title: "Split Work & Stock",
          description: "Choose Equal, Smart, or Urgent split and track member calendar & stock.",
          handoffShort: "Next: Vote YES / NO in Approvals",
        },
        mr: {
          pageLabel: "काम वाटप",
          areaLabel: "More मेनू",
          title: "काम व साठा वाटप",
          description: "समान, स्मार्ट किंवा जलद पर्याय निवडा आणि साठा व वेळापत्रक पहा.",
          handoffShort: "पुढे: गट मतदानास पाठवा",
        },
        hi: {
          pageLabel: "बंटवारा",
          areaLabel: "More मेनू",
          title: "काम व स्टॉक बांटें",
          description: "बराबर, स्मार्ट या तेज़ विकल्प चुनें और स्टॉक व कैलेंडर देखें।",
          handoffShort: "आगे: समूह वोट से मंजूरी लें",
        },
      },
    },
    {
      id: "leader-approvals",
      route: "/approvals",
      iconKey: "vote",
      ownerRole: "leader",
      targetSelectors: [
        '[data-testid="decision-approve-btn"]',
        '[data-testid="quorum-status-badge"]',
        "main h1",
      ],
      nextHandoffRole: "member",
      copy: {
        en: {
          pageLabel: "Approvals",
          areaLabel: "More Menu",
          title: "Collect YES / NO Votes",
          description: "Proposals pass only when 4/6 members vote YES. Silence never counts.",
          handoffShort: "Next: Release verified payouts",
        },
        mr: {
          pageLabel: "मान्यता",
          areaLabel: "More मेनू",
          title: "YES / NO बहुमत घ्या",
          description: "४/६ सदस्यांनी होय म्हटल्यासच प्रस्ताव मंजूर होतो; मौन ग्राह्य नाही.",
          handoffShort: "पुढे: मोबदला पेमेंट करा",
        },
        hi: {
          pageLabel: "मंजूरी",
          areaLabel: "More मेनू",
          title: "YES / NO बहुमत लें",
          description: "4/6 सदस्यों के हाँ पर ही मंजूरी मिलती है; चुप्पी वोट नहीं होती।",
          handoffShort: "आगे: सुरक्षित भुगतान जारी करें",
        },
      },
    },
    {
      id: "leader-payouts",
      route: "/payouts",
      iconKey: "wallet",
      ownerRole: "leader",
      targetSelectors: [
        '[data-testid="payout-kpi-strip"]',
        '[data-testid="leader-orders-payout-list"]',
        "main h1",
        "main",
      ],
      nextHandoffRole: "member",
      copy: {
        en: {
          pageLabel: "Payouts",
          areaLabel: "Main Navigation",
          title: "Pay via UPI QR or Cash",
          description: "Scan member UPI QR codes, enter UTR, or record 2-step Cash handoffs.",
          handoffShort: "Next: Agents & Help tools",
        },
        mr: {
          pageLabel: "पेमेंट",
          areaLabel: "मुख्य मेनू",
          title: "UPI QR किंवा रोख पेमेंट",
          description: "सदस्यांचा UPI QR स्कॅन करा, UTR भरा किंवा रोख व्यवहार नोंदवा.",
          handoffShort: "पुढे: AI सूचना व मदत साधने",
        },
        hi: {
          pageLabel: "भुगतान",
          areaLabel: "मुख्य मेनू",
          title: "UPI QR या नकद भुगतान",
          description: "सदस्य का UPI QR स्कैन करें, UTR भरें या नकद पुष्टि दर्ज करें।",
          handoffShort: "आगे: AI अलर्ट व सहायता टूल",
        },
      },
    },
    {
      id: "leader-agents",
      route: "/agents",
      iconKey: "radar",
      ownerRole: "leader",
      targetSelectors: ['[data-testid="run-monitor-scan-btn"]', "main h1"],
      nextHandoffRole: null,
      copy: {
        en: {
          pageLabel: "Agents & Help",
          areaLabel: "Main Navigation",
          title: "Agents Alerts & Policy Help",
          description:
            "Run live monitor scans, or tap Read Aloud, Policy Help, and Profile in the top bar.",
          handoffShort: "Leader tour complete!",
        },
        mr: {
          pageLabel: "हालचाली व मदत",
          areaLabel: "मुख्य मेनू",
          title: "AI सूचना आणि पॉलिसी मदत",
          description:
            "दक्षता तपासणी करा किंवा वरच्या पट्टीतून वाचून ऐका, मदत आणि प्रोफाइल पहा.",
          handoffShort: "प्रमुख सहल पूर्ण झाली!",
        },
        hi: {
          pageLabel: "गतिविधि व मदद",
          areaLabel: "मुख्य मेनू",
          title: "AI अलर्ट व पॉलिसी मदद",
          description:
            "मॉनिटर स्कैन चलाएं या ऊपर पट्टी से सुनें, पॉलिसी मदद व प्रोफ़ाइल खोलें।",
          handoffShort: "प्रमुख टूर पूरा हुआ!",
        },
      },
    },
  ],
  member: [
    {
      id: "member-profile",
      route: "/profile",
      iconKey: "user",
      ownerRole: "member",
      targetSelectors: ['[data-testid="role-profile-card"]', "main section"],
      nextHandoffRole: "leader",
      copy: {
        en: {
          pageLabel: "Profile",
          areaLabel: "Utility Strip",
          title: "Pick Skills, Hours & UPI",
          description: "Select your craft skills, daily hours, and UPI ID for matching work.",
          handoffShort: "Next: Accept matching work offers",
        },
        mr: {
          pageLabel: "प्रोफाइल",
          areaLabel: "साधन पट्टी",
          title: "कौशल्ये, वेळ व UPI निवडा",
          description: "तुमचे कौशल्य, रोजचे तास आणि UPI ID भरा म्हणजे काम मिळेल.",
          handoffShort: "पुढे: कामाच्या संधी पहा",
        },
        hi: {
          pageLabel: "प्रोफ़ाइल",
          areaLabel: "सहायता पट्टी",
          title: "कौशल, घंटे व UPI चुनें",
          description: "सही काम पाने के लिए अपने कौशल, रोज़ के घंटे और UPI ID भरें।",
          handoffShort: "आगे: काम के प्रस्ताव स्वीकार करें",
        },
      },
    },
    {
      id: "member-offers",
      route: "/work-offers",
      iconKey: "offer",
      ownerRole: "member",
      targetSelectors: ['[data-testid^="work-offer-accept-btn"]', "main h1"],
      nextHandoffRole: null,
      copy: {
        en: {
          pageLabel: "Work Offers",
          areaLabel: "More Menu",
          title: "Accept Matching Work",
          description: "See tasks assigned for your skills and tap Accept with one click.",
          handoffShort: "Next: Log completed pieces daily",
        },
        mr: {
          pageLabel: "कामाच्या संधी",
          areaLabel: "More मेनू",
          title: "मिळालेले काम स्वीकारा",
          description: "तुमच्या कौशल्यानुसार दिलेले काम पहा आणि एका क्लिकने होय म्हणा.",
          handoffShort: "पुढे: दररोजचे काम नोंदवा",
        },
        hi: {
          pageLabel: "काम के प्रस्ताव",
          areaLabel: "More मेनू",
          title: "काम ऑफर स्वीकारें",
          description: "अपने कौशल से जुड़े काम देखें और एक क्लिक में स्वीकार करें।",
          handoffShort: "आगे: रोज़ किया काम दर्ज करें",
        },
      },
    },
    {
      id: "member-worklog",
      route: "/work-log",
      iconKey: "mic",
      ownerRole: "member",
      targetSelectors: [
        '[data-testid="tab-voice-mode"]',
        '[data-testid="submit-worklog-btn"]',
        "main h1",
      ],
      nextHandoffRole: "checker",
      copy: {
        en: {
          pageLabel: "Work Log",
          areaLabel: "Main Navigation",
          title: "Speak or Tap Pieces",
          description: "Speak in your language or use the keypad; logs sync even offline.",
          handoffShort: "Next: Vote YES / NO on approvals",
        },
        mr: {
          pageLabel: "काम नोंद",
          areaLabel: "मुख्य मेनू",
          title: "बोलून किंवा कीपॅडने नोंदवा",
          description: "तुमच्या भाषेत बोला किंवा कीपॅड दाबा; ऑफलाइन नोंदही जतन होते.",
          handoffShort: "पुढे: मतदानात तुमचे मत द्या",
        },
        hi: {
          pageLabel: "काम लॉग",
          areaLabel: "मुख्य मेनू",
          title: "बोलकर या कीपैड से दर्ज करें",
          description: "अपनी भाषा में बोलें या कीपैड दबाएं; ऑफलाइन काम भी सेव होता है।",
          handoffShort: "आगे: समूह मंजूरी वोट दें",
        },
      },
    },
    {
      id: "member-approvals",
      route: "/approvals",
      iconKey: "vote",
      ownerRole: "member",
      targetSelectors: [
        '[data-testid="decision-approve-btn"]',
        '[data-testid="quorum-status-badge"]',
        "main h1",
      ],
      nextHandoffRole: "leader",
      copy: {
        en: {
          pageLabel: "Approvals",
          areaLabel: "Main Navigation",
          title: "Vote YES or NO",
          description: "Check quote details, tap Listen, and cast your private group vote.",
          handoffShort: "Next: Check your personal earnings",
        },
        mr: {
          pageLabel: "मान्यता",
          areaLabel: "मुख्य मेनू",
          title: "होय किंवा नाही मतदान करा",
          description: "दर ऐका आणि तपासा, मग तुमचे स्वतःचे मत नोंदवा.",
          handoffShort: "पुढे: तुमचा स्वतःचा मोबदला पहा",
        },
        hi: {
          pageLabel: "मंजूरी",
          areaLabel: "मुख्य मेनू",
          title: "हाँ या नहीं वोट दें",
          description: "भाव सुनकर और पढ़कर अपना निजी समूह वोट दर्ज करें।",
          handoffShort: "आगे: अपनी निजी कमाई देखें",
        },
      },
    },
    {
      id: "member-payouts",
      route: "/payouts",
      iconKey: "wallet",
      ownerRole: "member",
      targetSelectors: [
        '[data-testid="member-self-payouts-list"]',
        '[data-testid="payout-kpi-strip"]',
        "main h1",
        "main",
      ],
      nextHandoffRole: null,
      copy: {
        en: {
          pageLabel: "Payouts",
          areaLabel: "Main Navigation",
          title: "Check Only Your Pay",
          description: "View why you got each rupee, confirm Cash received, or raise a dispute.",
          handoffShort: "Next: Hear group notices",
        },
        mr: {
          pageLabel: "पेमेंट",
          areaLabel: "मुख्य मेनू",
          title: "फक्त तुमचा मोबदला पहा",
          description: "तुमच्या प्रत्येक रुपयाचा हिशोब पहा, रोख खात्री करा किंवा हरकत नोंदवा.",
          handoffShort: "पुढे: गटाच्या सूचना ऐका",
        },
        hi: {
          pageLabel: "भुगतान",
          areaLabel: "मुख्य मेनू",
          title: "सिर्फ अपनी कमाई देखें",
          description: "अपने हर रुपये का हिसाब देखें, नकद पुष्टि करें या विवाद दर्ज करें।",
          handoffShort: "आगे: समूह सूचनाएं सुनें",
        },
      },
    },
    {
      id: "member-announcements",
      route: "/announcements",
      iconKey: "bell",
      ownerRole: "member",
      targetSelectors: [
        '[data-testid="announcement-popup-banner"]',
        '[data-testid^="announcement-card"]',
        "main h1",
      ],
      nextHandoffRole: null,
      copy: {
        en: {
          pageLabel: "Notices",
          areaLabel: "More Menu",
          title: "Hear Group Notices",
          description: "Read or listen to pickup alerts, deadlines, and top banner announcements.",
          handoffShort: "Member tour complete!",
        },
        mr: {
          pageLabel: "घोषणा",
          areaLabel: "More मेनू",
          title: "गटाच्या सूचना ऐका",
          description: "डिस्पॅच व कामाच्या सर्व महत्त्वाच्या सूचना वरच्या पट्टीत व येथे वाचा.",
          handoffShort: "सदस्य सहल पूर्ण झाली!",
        },
        hi: {
          pageLabel: "घोषणाएं",
          areaLabel: "More मेनू",
          title: "समूह सूचनाएं सुनें",
          description: "पिकअप व डेडलाइन की सभी सूचनाएं ऊपर बैनर और यहाँ सुनें।",
          handoffShort: "सदस्य टूर पूरा हुआ!",
        },
      },
    },
  ],
  checker: [
    {
      id: "checker-profile",
      route: "/profile",
      iconKey: "user",
      ownerRole: "checker",
      targetSelectors: ['[data-testid="role-profile-card"]', "main section"],
      nextHandoffRole: null,
      copy: {
        en: {
          pageLabel: "Profile",
          areaLabel: "Utility Strip",
          title: "Pick Inspection Categories",
          description: "Select food, crafts, or stitching checks plus your personal UPI ID.",
          handoffShort: "Next: Check buyer quality specs",
        },
        mr: {
          pageLabel: "प्रोफाइल",
          areaLabel: "साधन पट्टी",
          title: "तपासणी विभाग निवडा",
          description: "तुमचा तपासणी विभाग आणि स्वतःचा UPI ID येथे निवडा.",
          handoffShort: "पुढे: खरेदीदाराचे नियम पहा",
        },
        hi: {
          pageLabel: "प्रोफ़ाइल",
          areaLabel: "सहायता पट्टी",
          title: "जांच श्रेणियाँ चुनें",
          description: "अपनी जांच श्रेणियाँ और निजी UPI ID यहाँ चुनें।",
          handoffShort: "आगे: खरीदार गुणवत्ता नियम देखें",
        },
      },
    },
    {
      id: "checker-orders",
      route: "/orders",
      iconKey: "bag",
      ownerRole: "checker",
      targetSelectors: ['[data-testid="open-quality-inspection-btn"]', "main h1"],
      nextHandoffRole: null,
      copy: {
        en: {
          pageLabel: "Orders",
          areaLabel: "Main Navigation",
          title: "Check Buyer Quality Rules",
          description: "Review quality checklists before opening Quality Inspection.",
          handoffShort: "Next: Grade batches by member",
        },
        mr: {
          pageLabel: "ऑर्डर्स",
          areaLabel: "मुख्य मेनू",
          title: "खरेदीदार नियम तपासा",
          description: "मालाची तपासणी करण्यापूर्वी खरेदीदाराची अटी व तपासणी यादी पहा.",
          handoffShort: "पुढे: सदस्यानुसार तपासणी करा",
        },
        hi: {
          pageLabel: "ऑर्डर",
          areaLabel: "मुख्य मेनू",
          title: "खरीदार गुणवत्ता नियम देखें",
          description: "जांच शुरू करने से पहले खरीदार की चेकलिस्ट देखें।",
          handoffShort: "आगे: सदस्य के अनुसार जांच करें",
        },
      },
    },
    {
      id: "checker-quality",
      route: "/quality",
      iconKey: "shield",
      ownerRole: "checker",
      targetSelectors: [
        '[data-testid="quality-member-tablist"]',
        '[data-testid="dispatch-gate-banner"]',
        "main h1",
      ],
      nextHandoffRole: "leader",
      copy: {
        en: {
          pageLabel: "Quality",
          areaLabel: "Main Navigation",
          title: "Grade A / Rework / Rejected",
          description: "Check each member cleanly by piece counts without seeing rupee rates.",
          handoffShort: "Next: Upload compressed batch proof",
        },
        mr: {
          pageLabel: "गुणवत्ता",
          areaLabel: "मुख्य मेनू",
          title: "Grade A / Rework तपासा",
          description: "सदस्यानुसार नगांची निष्पक्ष तपासणी करा (दर येथे लपवलेले असतात).",
          handoffShort: "पुढे: मालाचे फोटो अपलोड करा",
        },
        hi: {
          pageLabel: "गुणवत्ता",
          areaLabel: "मुख्य मेनू",
          title: "Grade A / Rework जांचें",
          description: "हर सदस्य के पीस निष्पक्ष गिनें (पैसे की जानकारी यहाँ गोपनीय रहती है)।",
          handoffShort: "आगे: बैच फोटो अपलोड करें",
        },
      },
    },
    {
      id: "checker-evidence",
      route: "/evidence",
      iconKey: "camera",
      ownerRole: "checker",
      targetSelectors: [
        '[data-testid="generate-sample-photo-btn"]',
        '[data-testid="save-evidence-btn"]',
        "main h1",
      ],
      nextHandoffRole: null,
      copy: {
        en: {
          pageLabel: "Proofs",
          areaLabel: "More Menu",
          title: "Upload Batch Photos",
          description: "Save compressed packaging photos visible to your group and buyer.",
          handoffShort: "Next: Track your inspection fee",
        },
        mr: {
          pageLabel: "पुरावे",
          areaLabel: "More मेनू",
          title: "मालाचे फोटो अपलोड करा",
          description: "तपासलेल्या मालाचे कमी डेटा फोटो गट व खरेदीदारासाठी जतन करा.",
          handoffShort: "पुढे: तुमची तपासणी फी पहा",
        },
        hi: {
          pageLabel: "प्रमाण",
          areaLabel: "More मेनू",
          title: "बैच फोटो अपलोड करें",
          description: "जांचे गए बैच की कम डेटा फोटो समूह व खरीदार के लिए सहेजें।",
          handoffShort: "आगे: अपना जांच शुल्क देखें",
        },
      },
    },
    {
      id: "checker-payouts",
      route: "/payouts",
      iconKey: "wallet",
      ownerRole: "checker",
      targetSelectors: [
        '[data-testid="qc-inspected-orders-list"]',
        '[data-testid="payout-kpi-strip"]',
        "main h1",
        "main",
      ],
      nextHandoffRole: null,
      copy: {
        en: {
          pageLabel: "Payouts",
          areaLabel: "Main Navigation",
          title: "Track Your Inspection Fees",
          description: "See only your own inspection fee per order and confirm Cash receipts.",
          handoffShort: "Checker tour complete!",
        },
        mr: {
          pageLabel: "पेमेंट",
          areaLabel: "मुख्य मेनू",
          title: "तुमची तपासणी फी पहा",
          description: "फक्त तुमचे स्वतःचे तपासणी शुल्क पहा आणि रोख रक्कम मिळाल्याची खात्री करा.",
          handoffShort: "तपासणीस सहल पूर्ण झाली!",
        },
        hi: {
          pageLabel: "भुगतान",
          areaLabel: "मुख्य मेनू",
          title: "अपना जांच शुल्क देखें",
          description: "सिर्फ अपना जांच शुल्क देखें और नकद प्राप्ति की पुष्टि करें।",
          handoffShort: "निरीक्षक टूर पूरा हुआ!",
        },
      },
    },
  ],
};

function mapStepToDirectoryCard(step: TourStepDefinition): TourQuickJumpCard {
  return {
    id: step.id,
    route: step.route,
    isSpotlightStep: true,
    copy: {
      en: {
        tabName: step.copy.en.pageLabel,
        summary: step.copy.en.description,
        areaLabel: step.copy.en.areaLabel,
        cta: "Open →",
      },
      mr: {
        tabName: step.copy.mr.pageLabel,
        summary: step.copy.mr.description,
        areaLabel: step.copy.mr.areaLabel,
        cta: "उघडा →",
      },
      hi: {
        tabName: step.copy.hi.pageLabel,
        summary: step.copy.hi.description,
        areaLabel: step.copy.hi.areaLabel,
        cta: "खोलें →",
      },
    },
  };
}

export const ROLE_DIRECTORY_CARDS: Record<CanonicalRole, TourQuickJumpCard[]> = {
  leader: [
    ...ROLE_SPOTLIGHT_STEPS.leader.map(mapStepToDirectoryCard),
    {
      id: "leader-extra-proofs",
      route: "/evidence",
      isSpotlightStep: false,
      copy: {
        en: {
          tabName: "Proofs",
          summary: "Upload compressed batch & dispatch photos.",
          areaLabel: "More Menu",
          cta: "Open →",
        },
        mr: {
          tabName: "पुरावे",
          summary: "डिस्पॅच व पॅकिंगचे फोटो जतन करा.",
          areaLabel: "More मेनू",
          cta: "उघडा →",
        },
        hi: {
          tabName: "प्रमाण",
          summary: "पैकिंग और डिस्पैच की फोटो सहेजें।",
          areaLabel: "More मेनू",
          cta: "खोलें →",
        },
      },
    },
    {
      id: "leader-extra-notices",
      route: "/announcements",
      isSpotlightStep: false,
      copy: {
        en: {
          tabName: "Announcements",
          summary: "Send notices shown on the top group banner.",
          areaLabel: "More Menu",
          cta: "Open →",
        },
        mr: {
          tabName: "घोषणा",
          summary: "संपूर्ण गटासाठी निरोप प्रसिद्ध करा.",
          areaLabel: "More मेनू",
          cta: "उघडा →",
        },
        hi: {
          tabName: "घोषणाएं",
          summary: "पूरे समूह के लिए सूचना भेजें।",
          areaLabel: "More मेनू",
          cta: "खोलें →",
        },
      },
    },
    {
      id: "leader-extra-profile",
      route: "/profile",
      isSpotlightStep: false,
      copy: {
        en: {
          tabName: "Profile",
          summary: "Keep SHG details & Group UPI ID updated.",
          areaLabel: "Utility Strip",
          cta: "Open →",
        },
        mr: {
          tabName: "प्रोफाइल",
          summary: "गटाची माहिती व UPI ID अद्ययावत ठेवा.",
          areaLabel: "साधन पट्टी",
          cta: "उघडा →",
        },
        hi: {
          tabName: "प्रोफ़ाइल",
          summary: "समूह विवरण व UPI ID अपडेट रखें।",
          areaLabel: "सहायता पट्टी",
          cta: "खोलें →",
        },
      },
    },
    {
      id: "leader-extra-home-readiness",
      route: "/",
      isSpotlightStep: false,
      copy: {
        en: {
          tabName: "Order Readiness",
          summary: "Track live production progress per active order.",
          areaLabel: "Home Section",
          cta: "Open →",
        },
        mr: {
          tabName: "ऑर्डर तयारी",
          summary: "सुरू असलेल्या प्रत्येक ऑर्डरची प्रगती पहा.",
          areaLabel: "मुख्यपृष्ठ",
          cta: "उघडा →",
        },
        hi: {
          tabName: "ऑर्डर तैयारी",
          summary: "हर सक्रिय ऑर्डर की प्रगति देखें।",
          areaLabel: "होम स्क्रीन",
          cta: "खोलें →",
        },
      },
    },
    {
      id: "leader-extra-language-voice",
      route: "/",
      isSpotlightStep: false,
      copy: {
        en: {
          tabName: "Language & Voice",
          summary: "Switch EN / मराठी / हिंदी or tap Read Aloud anytime.",
          areaLabel: "Utility Strip",
          cta: "Open →",
        },
        mr: {
          tabName: "भाषा व आवाज",
          summary: "EN / मराठी / हिंदी निवडा किंवा वाचून ऐका.",
          areaLabel: "साधन पट्टी",
          cta: "उघडा →",
        },
        hi: {
          tabName: "भाषा व आवाज़",
          summary: "EN / मराठी / हिंदी चुनें या बोलकर सुनें।",
          areaLabel: "सहायता पट्टी",
          cta: "खोलें →",
        },
      },
    },
    {
      id: "leader-extra-policy-help",
      route: "/",
      isSpotlightStep: false,
      copy: {
        en: {
          tabName: "Policy Help",
          summary: "Ask wage floor, quality, or quorum questions.",
          areaLabel: "Utility Strip",
          cta: "Open →",
        },
        mr: {
          tabName: "धोरण मदत",
          summary: "मजुरी, गुणवत्ता व मतदानाचे नियम विचारा.",
          areaLabel: "साधन पट्टी",
          cta: "उघडा →",
        },
        hi: {
          tabName: "पॉलिसी मदद",
          summary: "मजदूरी, गुणवत्ता व मतदान नियम पूछें।",
          areaLabel: "सहायता पट्टी",
          cta: "खोलें →",
        },
      },
    },
  ],
  member: [
    ...ROLE_SPOTLIGHT_STEPS.member.map(mapStepToDirectoryCard),
    {
      id: "member-extra-home",
      route: "/",
      isSpotlightStep: false,
      copy: {
        en: {
          tabName: "Home",
          summary: "Track live order readiness bars.",
          areaLabel: "Main Navigation",
          cta: "Open →",
        },
        mr: {
          tabName: "मुख्यपृष्ठ",
          summary: "ऑर्डरची सद्यस्थिती पहा.",
          areaLabel: "मुख्य मेनू",
          cta: "उघडा →",
        },
        hi: {
          tabName: "होम",
          summary: "ऑर्डर की ताज़ा स्थिति देखें।",
          areaLabel: "मुख्य मेनू",
          cta: "खोलें →",
        },
      },
    },
    {
      id: "member-extra-agents",
      route: "/agents",
      isSpotlightStep: false,
      copy: {
        en: {
          tabName: "Agents",
          summary: "See automated reminders & alerts.",
          areaLabel: "More Menu",
          cta: "Open →",
        },
        mr: {
          tabName: "हालचाली",
          summary: "स्वयंचलित सूचना व स्मरणपत्रे पहा.",
          areaLabel: "More मेनू",
          cta: "उघडा →",
        },
        hi: {
          tabName: "गतिविधि",
          summary: "स्वचालित अलर्ट व रिमाइंडर देखें।",
          areaLabel: "More मेनू",
          cta: "खोलें →",
        },
      },
    },
  ],
  checker: [
    ...ROLE_SPOTLIGHT_STEPS.checker.map(mapStepToDirectoryCard),
    {
      id: "checker-extra-home",
      route: "/",
      isSpotlightStep: false,
      copy: {
        en: {
          tabName: "Home",
          summary: "Monitor batch completion & quality.",
          areaLabel: "Main Navigation",
          cta: "Open →",
        },
        mr: {
          tabName: "मुख्यपृष्ठ",
          summary: "पूर्ण झालेले काम व गुणवत्ता पहा.",
          areaLabel: "मुख्य मेनू",
          cta: "उघडा →",
        },
        hi: {
          tabName: "होम",
          summary: "पूरा हुआ काम व गुणवत्ता देखें।",
          areaLabel: "मुख्य मेनू",
          cta: "खोलें →",
        },
      },
    },
    {
      id: "checker-extra-notices",
      route: "/announcements",
      isSpotlightStep: false,
      copy: {
        en: {
          tabName: "Announcements",
          summary: "Hear dispatch deadlines & notices.",
          areaLabel: "More Menu",
          cta: "Open →",
        },
        mr: {
          tabName: "घोषणा",
          summary: "डिस्पॅच व कामाच्या सूचना ऐका.",
          areaLabel: "More मेनू",
          cta: "उघडा →",
        },
        hi: {
          tabName: "घोषणाएं",
          summary: "डिस्पैच की तारीखें और सूचनाएं सुनें।",
          areaLabel: "More मेनू",
          cta: "खोलें →",
        },
      },
    },
    {
      id: "checker-extra-agents",
      route: "/agents",
      isSpotlightStep: false,
      copy: {
        en: {
          tabName: "Agents",
          summary: "Check quality & stock bottleneck alerts.",
          areaLabel: "Main Navigation",
          cta: "Open →",
        },
        mr: {
          tabName: "हालचाली",
          summary: "अडथळे व तपासणी सूचना पहा.",
          areaLabel: "मुख्य मेनू",
          cta: "उघडा →",
        },
        hi: {
          tabName: "गतिविधि",
          summary: "रुकावट और गुणवत्ता अलर्ट देखें।",
          areaLabel: "मुख्य मेनू",
          cta: "खोलें →",
        },
      },
    },
  ],
};

export const ORDER_JOURNEY_STRIP: OrderJourneyStage[] = [
  {
    stepNumber: "1",
    route: "/orders",
    role: "leader",
    iconKey: "bag",
    copy: {
      en: { shortLabel: "1. Order", sampleStat: "100 Sets" },
      mr: { shortLabel: "१. ऑर्डर", sampleStat: "१०० सेट" },
      hi: { shortLabel: "1. ऑर्डर", sampleStat: "100 सेट" },
    },
  },
  {
    stepNumber: "2",
    route: "/costing",
    role: "leader",
    iconKey: "calc",
    copy: {
      en: { shortLabel: "2. Price", sampleStat: "₹20,400" },
      mr: { shortLabel: "२. दर", sampleStat: "₹२०,४००" },
      hi: { shortLabel: "2. दाम", sampleStat: "₹20,400" },
    },
  },
  {
    stepNumber: "3",
    route: "/allocation",
    role: "leader",
    iconKey: "split",
    copy: {
      en: { shortLabel: "3. Split", sampleStat: "40 / 30 / 30" },
      mr: { shortLabel: "३. वाटप", sampleStat: "४० / ३० / ३०" },
      hi: { shortLabel: "3. बंटवारा", sampleStat: "40 / 30 / 30" },
    },
  },
  {
    stepNumber: "4",
    route: "/work-log",
    role: "member",
    iconKey: "mic",
    copy: {
      en: { shortLabel: "4. Work", sampleStat: "100 Logged" },
      mr: { shortLabel: "४. काम", sampleStat: "१०० नोंद" },
      hi: { shortLabel: "4. काम", sampleStat: "100 दर्ज" },
    },
  },
  {
    stepNumber: "5",
    route: "/quality",
    role: "checker",
    iconKey: "shield",
    copy: {
      en: { shortLabel: "5. Quality", sampleStat: "96 Grade A" },
      mr: { shortLabel: "५. तपासणी", sampleStat: "९६ Grade A" },
      hi: { shortLabel: "5. जांच", sampleStat: "96 Grade A" },
    },
  },
  {
    stepNumber: "6",
    route: "/approvals",
    role: "member",
    iconKey: "vote",
    copy: {
      en: { shortLabel: "6. Vote", sampleStat: "4 / 6 YES" },
      mr: { shortLabel: "६. मतदान", sampleStat: "४ / ६ होय" },
      hi: { shortLabel: "6. वोट", sampleStat: "4 / 6 हाँ" },
    },
  },
  {
    stepNumber: "7",
    route: "/payouts",
    role: "leader",
    iconKey: "wallet",
    copy: {
      en: { shortLabel: "7. Payout", sampleStat: "₹70 / set" },
      mr: { shortLabel: "७. पेमेंट", sampleStat: "₹७० / सेट" },
      hi: { shortLabel: "7. भुगतान", sampleStat: "₹70 / सेट" },
    },
  },
];

export function getTourStepsForRole(
  role: string | CanonicalRole | null | undefined
): TourStepDefinition[] {
  return ROLE_SPOTLIGHT_STEPS[normalizeRoleKey(role)];
}
