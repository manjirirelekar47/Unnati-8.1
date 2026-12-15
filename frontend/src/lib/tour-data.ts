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
  leader: "/images/tour/role-leader.webp",
  member: "/images/tour/role-member.webp",
  checker: "/images/tour/role-qc.webp",
};

export const TOUR_WELCOME_HERO_IMAGE = "/images/tour/welcome-hero.webp";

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
    | "sliders"
    | "trending";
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
  kn: {
    skip: "ಬಿಟ್ಟುಬಿಡಿ",
    back: "ಹಿಂದೆ",
    next: "ಮುಂದೆ →",
    getStarted: "ಪ್ರಾರಂಭಿಸಿ → ಲಾಗಿನ್",
    slideCounter: (idx, total) => `${idx} / ${total}`,
    listenSlide: "ಕೇಳಿ",
    stopListening: "ನಿಲ್ಲಿಸಿ",
    inviteFlowMemCode: "UNNATI-MEM-...",
    inviteFlowQcCode: "UNNATI-QC-...",
    slides: [
      {
        id: "intro-1",
        badge: "ಸ್ವಾಗತ",
        title: "ಉನ್ನತಿಗೆ ಸ್ವಾಗತ",
        description:
          "ಮಹಿಳಾ ಸ್ವ-ಸಹಾಯ ಗುಂಪುಗಳಿಗೆ ಬೃಹತ್ ಆರ್ಡರ್‌ಗಳು, ನ್ಯಾಯಯುತ ಕೆಲಸ ಮತ್ತು ಪಾರದರ್ಶಕ ಪಾವತಿ.",
        highlights: [
          "ಧ್ವನಿ ಮತ್ತು ಕೀಪ್ಯಾಡ್ ಮೂಲಕ ಕೆಲಸದ ದಾಖಲೆ",
          "ಆಹ್ವಾನ ಕೋಡ್‌ಗಳು ಅಥವಾ ಕೀಪ್ಯಾಡ್ SMS",
          "English · मराठी · हिंदी · ಕನ್ನಡ",
        ],
      },
      {
        id: "intro-2",
        badge: "ಲಾಗಿನ್ ಆಯ್ಕೆಗಳು",
        title: "ಪ್ರವೇಶಿಸುವ ವಿಧಾನವನ್ನು ಆಯ್ಕೆಮಾಡಿ",
        description: "1 ಕ್ಲಿಕ್‌ನಲ್ಲಿ ಡೆಮೋ ಆಯ್ಕೆಮಾಡಿ, ಅಥವಾ ನಿಮ್ಮದೇ ಸ್ವ-ಸಹಾಯ ಗುಂಪನ್ನು ರಚಿಸಿ.",
        loginOptions: [
          {
            id: "demo",
            badge: "ಡೆಮೋ / OTP",
            title: "ಕಾರ್ಯಕ್ಷೇತ್ರ ತೆರೆಯಿರಿ",
            description:
              "1 ಕ್ಲಿಕ್‌ನಲ್ಲಿ ಉನ್ನತಿ ಪ್ರಯತ್ನಿಸಿ, ಅಥವಾ ನಿಮ್ಮ 10-ಅಂಕಿಯ ಮೊಬೈಲ್ ಸಂಖ್ಯೆಯೊಂದಿಗೆ ಸೈನ್ ಇನ್ ಮಾಡಿ.",
          },
          {
            id: "create",
            badge: "ಗುಂಪಿನ ನಾಯಕಿ",
            title: "ಹೊಸ SHG ರಚಿಸಿ",
            description:
              "ಹೊಸ ಸೇರ್ಪಡೆ ಕೋಡ್‌ಗಳೊಂದಿಗೆ ಬ್ರಾಂಡ್-ಹೊಸ ಸ್ವ-ಸಹಾಯ ಗುಂಪಿನ ಕಾರ್ಯಕ್ಷೇತ್ರವನ್ನು ಪ್ರಾರಂಭಿಸಿ.",
          },
        ],
        highlights: [
          "ಖಾಲಿ ಮೊಬೈಲ್ = 1-ಕ್ಲಿಕ್ ಡೆಮೋ",
          "10-ಅಂಕಿಯ ಮೊಬೈಲ್ = SMS OTP",
          "ನಾಯಕಿ ಗುಂಪಿನ ಕೋಡ್‌ಗಳನ್ನು ರಚಿಸುತ್ತಾರೆ",
        ],
      },
      {
        id: "intro-3",
        badge: "ತಂಡ ಸೇರ್ಪಡೆ",
        title: "ಸದಸ್ಯರು ಮತ್ತು ಪರೀಕ್ಷಕರು ಹೇಗೆ ಸೇರುತ್ತಾರೆ",
        description:
          "ನಾಯಕಿ ಆಹ್ವಾನ ಕೋಡ್ ಹಂಚಿಕೊಳ್ಳುತ್ತಾರೆ, ಇದರಿಂದ ಸದಸ್ಯರು ಮತ್ತು ಗುಣಮಟ್ಟ ಪರೀಕ್ಷಕರು ನೇರವಾಗಿ ಸೇರುತ್ತಾರೆ.",
        highlights: [
          "UNNATI-MEM-... ಸದಸ್ಯರಾಗಿ ಸೇರುತ್ತದೆ",
          "UNNATI-QC-... ಪರೀಕ್ಷಕರಾಗಿ ಸೇರುತ್ತದೆ",
          "ಲಾಗಿನ್‌ನಲ್ಲಿ ಆಹ್ವಾನ ಕೋಡ್‌ನಿಂದ ಸೇರಿ ಒತ್ತಿರಿ",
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
      kn: {
        badgeLabel: "ಹಂತ 1 · ಪಾತ್ರ",
        title: "ನಿಮ್ಮ ಪಾತ್ರವನ್ನು ಆಯ್ಕೆಮಾಡಿ",
        description: "ನಾಯಕಿ, ಸದಸ್ಯೆ ಅಥವಾ ಗುಣಮಟ್ಟ ಪರೀಕ್ಷಕರನ್ನು ಆಯ್ಕೆಮಾಡಿ.",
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
      kn: {
        badgeLabel: "ಹಂತ 2 · ಡೆಮೋ / OTP",
        title: "ಕಾರ್ಯಕ್ಷೇತ್ರ ತೆರೆಯಿರಿ (ಡೆಮೋ ಅಥವಾ OTP)",
        description:
          "1-ಕ್ಲಿಕ್ ಡೆಮೋಗಾಗಿ ಖಾಲಿ ಬಿಡಿ, ಅಥವಾ ನಿಮ್ಮ 10-ಅಂಕಿಯ ಮೊಬೈಲ್ ಸಂಖ್ಯೆಯನ್ನು ನಮೂದಿಸಿ.",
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
      kn: {
        badgeLabel: "ಹಂತ 3 · ಹೊಸ SHG",
        title: "ಹೊಸ SHG ರಚಿಸಿ",
        description:
          "ಹೊಸ ಗುಂಪು ಪ್ರಾರಂಭಿಸುತ್ತಿದ್ದೀರಾ? ನಿಮ್ಮ SHG ನೋಂದಾಯಿಸಲು ಮತ್ತು ಸದಸ್ಯ ಹಾಗೂ ಗುಣಮಟ್ಟ ಪರೀಕ್ಷಕರ ಆಹ್ವಾನ ಕೋಡ್‌ಗಳನ್ನು ಪಡೆಯಲು ಹೊಸ SHG ರಚಿಸಿ ಒತ್ತಿರಿ.",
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
      kn: {
        badgeLabel: "ಹಂತ 4 · ಪ್ರವೇಶ",
        title: "1 ಟ್ಯಾಪ್‌ನಲ್ಲಿ ಪ್ರವೇಶಿಸಿ",
        description:
          "ತಕ್ಷಣ ಪ್ರವೇಶಿಸಲು ಮುಂದುವರಿಸಿ ಒತ್ತಿರಿ—ಮತ್ತು ಸದಸ್ಯರು ಅಥವಾ ಗುಣಮಟ್ಟ ಪರೀಕ್ಷಕರು ತಮ್ಮ ನಾಯಕಿಯ ಆಹ್ವಾನ ಕೋಡ್ ಬಳಸಿ ಸೇರಬಹುದು.",
      },
    },
  },
];

export const LOGIN_TOUR_HELP_COPY: Record<
  Locale,
  {
    howToLoginBtn: string;
    needHelpTourBtn: string;
    guidePill: string;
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
    guidePill: "Guide",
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
    guidePill: "सहल",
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
    guidePill: "गाइड",
    stepBadge: (idx, total) => `${idx} / ${total}`,
    listen: "सुनें",
    stop: "रोकें",
    back: "पीछे",
    next: "आगे →",
    done: "समझ गई ✓",
    skip: "छोड़ें",
  },
  kn: {
    howToLoginBtn: "ಲಾಗಿನ್ ಮಾಡುವುದು ಹೇಗೆ?",
    needHelpTourBtn: "ಲಾಗಿನ್ ಮಾಡಲು ಸಹಾಯ ಬೇಕೇ? (ಪ್ರವಾಸ)",
    guidePill: "ಮಾರ್ಗದರ್ಶಿ",
    stepBadge: (idx, total) => `${idx} / ${total}`,
    listen: "ಕೇಳಿ",
    stop: "ನಿಲ್ಲಿಸಿ",
    back: "ಹಿಂದೆ",
    next: "ಮುಂದೆ →",
    done: "ತಿಳಿಯಿತು ✓",
    skip: "ಬಿಟ್ಟುಬಿಡಿ",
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
  kn: {
    tourTriggerLabel: "ಪ್ರವಾಸ",
    welcomeTitle: (roleLabel) => `ಸ್ವಾಗತ, ${roleLabel}!`,
    welcomeSubtitle: "ನಿಮ್ಮ ಪಾತ್ರಕ್ಕಾಗಿ 2-ನಿಮಿಷದ ಧ್ವನಿ-ಸ್ನೇಹಿ ಮಾರ್ಗದರ್ಶಿ.",
    welcomeVoiceLabel: "ಹಂತಗಳನ್ನು ಸ್ವಯಂಚಾಲಿತವಾಗಿ ಗಟ್ಟಿಯಾಗಿ ಓದಿ",
    welcomeStartBtn: "ಮಾರ್ಗದರ್ಶಿ ಪ್ರವಾಸ ಪ್ರಾರಂಭಿಸಿ",
    welcomeVisualBtn: "ದೃಶ್ಯ ಪಯಣ ತೆರೆಯಿರಿ",
    welcomeExploreBtn: "ನಾನೇ ಸ್ವತಃ ನೋಡುತ್ತೇನೆ",
    stepBadge: (step, total) => `${step} / ${total}`,
    listenStep: "ಕೇಳಿ",
    stopStep: "ನಿಲ್ಲಿಸಿ",
    skipTour: "ಬಿಟ್ಟುಬಿಡಿ",
    backStep: "ಹಿಂದೆ",
    nextStep: "ಮುಂದೆ →",
    finishTour: "ಪೂರ್ಣ ✓",
    companionPill: (done, total) => `ಮಾರ್ಗದರ್ಶಿ · ${done}/${total}`,
    companionResume: "ಮಾರ್ಗದರ್ಶಿ ಪ್ರವಾಸ ಮುಂದುವರಿಸಿ",
    companionRestart: "ಪಾತ್ರ ಪ್ರವಾಸ ಮರುಪ್ರಾರಂಭಿಸಿ",
    companionOpenVisual: "ದೃಶ್ಯ ಪಯಣ ತೆರೆಯಿರಿ",
    companionReplayIntro: "ಪರಿಚಯ ಮತ್ತು ಪ್ರವಾಸ ಮತ್ತೆ ನೋಡಿ",
    companionHeaderTitle: "ಉನ್ನತಿ ಮಾರ್ಗದರ್ಶಿ",
    roleLabels: {
      leader: "ನಾಯಕಿ",
      member: "ಸದಸ್ಯೆ",
      checker: "ಗುಣಮಟ್ಟ ಪರೀಕ್ಷಕಿ",
    },
  },
};

export const ROLE_SPOTLIGHT_STEPS: Record<CanonicalRole, TourStepDefinition[]> = {
  leader: [
    {
      id: "leader-profile",
      route: "/profile",
      iconKey: "user",
      ownerRole: "leader",
      targetSelectors: ['[data-testid="role-profile-card"]', "main section"],
      nextHandoffRole: null,
      copy: {
        en: {
          pageLabel: "Profile",
          areaLabel: "Utility Strip",
          title: "Set SHG Profile & UPI",
          description: "Set SHG name, village, Group UPI ID, and whether you also produce.",
          handoffShort: "Next: Share team invite codes",
        },
        mr: {
          pageLabel: "प्रोफाइल",
          areaLabel: "साधन पट्टी",
          title: "गट माहिती व UPI भरा",
          description: "बचत गटाचे नाव, गाव, UPI ID व तुम्ही काम करता का ते निवडा.",
          handoffShort: "पुढे: गटाचा आमंत्रण कोड शेअर करा",
        },
        hi: {
          pageLabel: "प्रोफ़ाइल",
          areaLabel: "सहायता पट्टी",
          title: "SHG प्रोफ़ाइल व UPI भरें",
          description: "समूह नाम, गाँव, UPI ID और खुद काम करने का विकल्प चुनें।",
          handoffShort: "आगे: टीम आमंत्रण कोड भेजें",
        },
        kn: {
          pageLabel: "ಪ್ರೊಫೈಲ್",
          areaLabel: "ಸಹಾಯ ಪಟ್ಟಿ",
          title: "SHG ಪ್ರೊಫೈಲ್ ಮತ್ತು UPI ಹೊಂದಿಸಿ",
          description: "SHG ಹೆಸರು, ಗ್ರಾಮ, ಗುಂಪಿನ UPI ID ಮತ್ತು ನೀವೂ ಉತ್ಪಾದಿಸುತ್ತೀರಾ ಎಂಬುದನ್ನು ಹೊಂದಿಸಿ.",
          handoffShort: "ಮುಂದೆ: ತಂಡದ ಆಹ್ವಾನ ಕೋಡ್‌ಗಳನ್ನು ಹಂಚಿಕೊಳ್ಳಿ",
        },
      },
    },
    {
      id: "leader-home-invite",
      route: "/",
      iconKey: "users",
      ownerRole: "leader",
      targetSelectors: ['[data-testid="leader-invite-roster-card"]', "main section"],
      nextHandoffRole: "member",
      copy: {
        en: {
          pageLabel: "Home & Invite",
          areaLabel: "Main Navigation",
          title: "Share Member & QC Codes",
          description: "Send invite codes via WhatsApp or SMS, and manage keypad members.",
          handoffShort: "Next: Record buyer bulk orders",
        },
        mr: {
          pageLabel: "मुख्यपृष्ठ व गट",
          areaLabel: "मुख्य मेनू",
          title: "सदस्य व तपासणीस जोडा",
          description: "WhatsApp किंवा SMS ने कोड पाठवा आणि कीपॅड सदस्य जोडा.",
          handoffShort: "पुढे: नवीन ऑर्डर नोंदवा",
        },
        hi: {
          pageLabel: "होम व आमंत्रण",
          areaLabel: "मुख्य मेनू",
          title: "सदस्य व निरीक्षक जोड़ें",
          description: "WhatsApp या SMS से कोड भेजें और कीपैड सदस्य जोड़ें।",
          handoffShort: "आगे: नया ऑर्डर दर्ज करें",
        },
        kn: {
          pageLabel: "ಮುಖಪುಟ ಮತ್ತು ಆಹ್ವಾನ",
          areaLabel: "ಮುಖ್ಯ ಮೆನು",
          title: "ಸದಸ್ಯ ಮತ್ತು ಪರೀಕ್ಷಕ ಕೋಡ್‌ಗಳನ್ನು ಹಂಚಿಕೊಳ್ಳಿ",
          description: "WhatsApp ಅಥವಾ SMS ಮೂಲಕ ಆಹ್ವಾನ ಕೋಡ್‌ಗಳನ್ನು ಕಳುಹಿಸಿ ಮತ್ತು ಕೀಪ್ಯಾಡ್ ಸದಸ್ಯರನ್ನು ನಿರ್ವಹಿಸಿ.",
          handoffShort: "ಮುಂದೆ: ಖರೀದಿದಾರರ ಬೃಹತ್ ಆರ್ಡರ್‌ಗಳನ್ನು ದಾಖಲಿಸಿ",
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
          description: "Record buyer bulk orders by form, track readiness, and share buyer links.",
          handoffShort: "Next: Price & check wage floor",
        },
        mr: {
          pageLabel: "ऑर्डर्स",
          areaLabel: "मुख्य मेनू",
          title: "नवीन ऑर्डर नोंदवा",
          description: "मोठ्या ऑर्डर नोंदवा, तयारीची प्रगती पहा आणि खरेदीदार लिंक द्या.",
          handoffShort: "पुढे: योग्य दर व मजुरी तपासा",
        },
        hi: {
          pageLabel: "ऑर्डर",
          areaLabel: "मुख्य मेनू",
          title: "नया ऑर्डर दर्ज करें",
          description: "थोक ऑर्डर जोड़ें, तैयारी देखें और खरीदार लिंक साझा करें।",
          handoffShort: "आगे: दाम व मजदूरी जांचें",
        },
        kn: {
          pageLabel: "ಆರ್ಡರ್‌ಗಳು",
          areaLabel: "ಮುಖ್ಯ ಮೆನು",
          title: "ಖರೀದಿದಾರರ ಆರ್ಡರ್‌ಗಳನ್ನು ದಾಖಲಿಸಿ",
          description: "ಫಾರ್ಮ್ ಮೂಲಕ ಬೃಹತ್ ಆರ್ಡರ್‌ಗಳನ್ನು ದಾಖಲಿಸಿ, ಸಿದ್ಧತೆಯನ್ನು ಗಮನಿಸಿ ಮತ್ತು ಖರೀದಿದಾರರ ಲಿಂಕ್‌ಗಳನ್ನು ಹಂಚಿಕೊಳ್ಳಿ.",
          handoffShort: "ಮುಂದೆ: ಬೆಲೆ ಮತ್ತು ಕನಿಷ್ಠ ಕೂಲಿ ಪರಿಶೀಲಿಸಿ",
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
          title: "Protect ₹480/Day Wage Floor",
          description: "Enter materials, labour, and fees so every worker meets wage law.",
          handoffShort: "Next: Check Quotes & Offers",
        },
        mr: {
          pageLabel: "खर्च",
          areaLabel: "More मेनू",
          title: "₹४८० किमान मजुरी संरक्षण",
          description: "कच्चा माल, मजुरी आणि शुल्क भरा म्हणजे रोजंदारी सुरक्षित राहील.",
          handoffShort: "पुढे: प्रस्तावात दर तपासा",
        },
        hi: {
          pageLabel: "लागत",
          areaLabel: "More मेनू",
          title: "₹480 न्यूनतम मजदूरी सुरक्षा",
          description: "सामग्री, श्रम व शुल्क भरें ताकि सही दिहाड़ी सुरक्षित रहे।",
          handoffShort: "आगे: प्रस्ताव में कोटेशन जांचें",
        },
        kn: {
          pageLabel: "ವೆಚ್ಚ",
          areaLabel: "ಇನ್ನಷ್ಟು ಮೆನು",
          title: "₹480/ದಿನ ಕನಿಷ್ಠ ಕೂಲಿ ರಕ್ಷಣೆ",
          description: "ಪ್ರತಿ ಕೆಲಸಗಾರರಿಗೆ ಕನಿಷ್ಠ ಕೂಲಿ ಕಾನೂನು ಪಾಲನೆಯಾಗಲು ಕಚ್ಚಾ ವಸ್ತುಗಳು, ಶ್ರಮ ಮತ್ತು ಶುಲ್ಕಗಳನ್ನು ನಮೂದಿಸಿ.",
          handoffShort: "ಮುಂದೆ: ದರಗಳು ಮತ್ತು ಪ್ರಸ್ತಾಪಗಳನ್ನು ಪರಿಶೀಲಿಸಿ",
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
          title: "Review Profit & Offers",
          description: "Check group profit, cost breakdown pills, and low-margin warnings.",
          handoffShort: "Next: Pick your work-split mode",
        },
        mr: {
          pageLabel: "प्रस्ताव",
          areaLabel: "मुख्य मेनू",
          title: "नफा व कोटेशन तपासा",
          description: "गटाचा नफा, खर्चाचे घटक आणि कमी दराची चेतावणी पहा.",
          handoffShort: "पुढे: काम वाटपाचा प्रकार निवडा",
        },
        hi: {
          pageLabel: "प्रस्ताव",
          areaLabel: "मुख्य मेनू",
          title: "मुनाफा व ऑफर जांचें",
          description: "समूह मुनाफा, लागत पिल्स और कम मार्जिन की चेतावनी देखें।",
          handoffShort: "आगे: काम बंटवारे का तरीका चुनें",
        },
        kn: {
          pageLabel: "ಪ್ರಸ್ತಾಪಗಳು",
          areaLabel: "ಮುಖ್ಯ ಮೆನು",
          title: "ಲಾಭ ಮತ್ತು ಕೊಡುಗೆಗಳನ್ನು ಪರಿಶೀಲಿಸಿ",
          description: "ಗುಂಪಿನ ಲಾಭ, ವೆಚ್ಚದ ವಿವರಗಳು ಮತ್ತು ಕಡಿಮೆ ಲಾಭಾಂಶದ ಎಚ್ಚರಿಕೆಗಳನ್ನು ಪರಿಶೀಲಿಸಿ.",
          handoffShort: "ಮುಂದೆ: ನಿಮ್ಮ ಕೆಲಸ ಹಂಚಿಕೆ ವಿಧಾನವನ್ನು ಆರಿಸಿ",
        },
      },
    },
    {
      id: "leader-work-split",
      route: "/allocation",
      iconKey: "sliders",
      ownerRole: "leader",
      targetSelectors: [
        '[data-testid="work-split-modes-grid"]',
        '[data-testid="workspace-tab-work_split"]',
        "main h1",
      ],
      nextHandoffRole: "member",
      copy: {
        en: {
          pageLabel: "Work Split",
          areaLabel: "More Menu",
          title: "Pick Fair Work-Split Mode",
          description: "Choose Equal Share, Smart Balance, or Urgent Delivery for your group.",
          handoffShort: "Next: Check Capacity & Material Stock",
        },
        mr: {
          pageLabel: "काम वाटप",
          areaLabel: "More मेनू",
          title: "योग्य काम वाटप निवडा",
          description: "समान वाटा, स्मार्ट समतोल किंवा जलद वितरण पर्याय निवडा.",
          handoffShort: "पुढे: वेळ व कच्चा माल तपासा",
        },
        hi: {
          pageLabel: "बंटवारा",
          areaLabel: "More मेनू",
          title: "सही काम बंटवारा चुनें",
          description: "बराबर हिस्सा, स्मार्ट संतुलन या तेज़ डिलीवरी विकल्प चुनें।",
          handoffShort: "आगे: क्षमता व कच्चा माल देखें",
        },
        kn: {
          pageLabel: "ಕೆಲಸ ಹಂಚಿಕೆ",
          areaLabel: "ಇನ್ನಷ್ಟು ಮೆನು",
          title: "ನ್ಯಾಯಯುತ ಕೆಲಸ-ಹಂಚಿಕೆ ವಿಧಾನ ಆರಿಸಿ",
          description: "ನಿಮ್ಮ ಗುಂಪಿಗಾಗಿ ಸಮಾನ ಹಂಚಿಕೆ, ಸ್ಮಾರ್ಟ್ ಸಮತೋಲನ ಅಥವಾ ತುರ್ತು ವಿತರಣೆಯನ್ನು ಆಯ್ಕೆಮಾಡಿ.",
          handoffShort: "ಮುಂದೆ: ಸಾಮರ್ಥ್ಯ ಮತ್ತು ಕಚ್ಚಾ ವಸ್ತು ದಾಸ್ತಾನು ಪರಿಶೀಲಿಸಿ",
        },
      },
    },
    {
      id: "leader-capacity-stock",
      route: "/allocation",
      iconKey: "split",
      ownerRole: "leader",
      targetSelectors: [
        '[data-testid="allocation-workspace-tablist"]',
        '[data-testid="workspace-tab-capacity"]',
        "main h1",
      ],
      nextHandoffRole: "member",
      copy: {
        en: {
          pageLabel: "Capacity & Stock",
          areaLabel: "More Menu",
          title: "Capacity & Material Stock",
          description: "Check multi-order date conflicts and track raw material inventory.",
          handoffShort: "Next: Collect YES / NO votes",
        },
        mr: {
          pageLabel: "क्षमता व साठा",
          areaLabel: "More मेनू",
          title: "क्षमता व कच्च्या मालाचा साठा",
          description: "इतर ऑर्डरशी वेळेची अडचण व कच्च्या मालाची शिल्लक तपासा.",
          handoffShort: "पुढे: गट मतदानास पाठवा",
        },
        hi: {
          pageLabel: "क्षमता व स्टॉक",
          areaLabel: "More मेनू",
          title: "क्षमता व कच्चा माल स्टॉक",
          description: "अन्य ऑर्डर के टकराव और कच्चे माल का स्टॉक जांचें।",
          handoffShort: "आगे: समूह वोट लें",
        },
        kn: {
          pageLabel: "ಸಾಮರ್ಥ್ಯ ಮತ್ತು ದಾಸ್ತಾನು",
          areaLabel: "ಇನ್ನಷ್ಟು ಮೆನು",
          title: "ಸಾಮರ್ಥ್ಯ ಮತ್ತು ಕಚ್ಚಾ ವಸ್ತು ದಾಸ್ತಾನು",
          description: "ಬಹು-ಆರ್ಡರ್ ದಿನಾಂಕ ಘರ್ಷಣೆಗಳನ್ನು ಪರಿಶೀಲಿಸಿ ಮತ್ತು ಕಚ್ಚಾ ವಸ್ತುಗಳ ದಾಸ್ತಾನು ಗಮನಿಸಿ.",
          handoffShort: "ಮುಂದೆ: YES / NO ಮತಗಳನ್ನು ಸಂಗ್ರಹಿಸಿ",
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
          description: "Collect transparent YES/NO majority votes via app or keypad SMS.",
          handoffShort: "Next: Upload batch & packaging photos",
        },
        mr: {
          pageLabel: "मान्यता",
          areaLabel: "More मेनू",
          title: "YES / NO मतदान घ्या",
          description: "ॲप किंवा साध्या SMS ने पारदर्शक बहुमत मतदान नोंदवा.",
          handoffShort: "पुढे: मालाचे फोटो जतन करा",
        },
        hi: {
          pageLabel: "मंजूरी",
          areaLabel: "More मेनू",
          title: "YES / NO वोट इकट्ठा करें",
          description: "ऐप या साधारण SMS से पारदर्शी बहुमत वोट इकट्ठा करें।",
          handoffShort: "आगे: बैच व पैकिंग फोटो डालें",
        },
        kn: {
          pageLabel: "ಅನುಮೋದನೆಗಳು",
          areaLabel: "ಇನ್ನಷ್ಟು ಮೆನು",
          title: "YES / NO ಮತಗಳನ್ನು ಸಂಗ್ರಹಿಸಿ",
          description: "ಆ್ಯಪ್ ಅಥವಾ ಕೀಪ್ಯಾಡ್ SMS ಮೂಲಕ ಪಾರದರ್ಶಕ YES/NO ಬಹುಮತ ಮತಗಳನ್ನು ಸಂಗ್ರಹಿಸಿ.",
          handoffShort: "ಮುಂದೆ: ಬ್ಯಾಚ್ ಮತ್ತು ಪ್ಯಾಕಿಂಗ್ ಫೋಟೋಗಳನ್ನು ಅಪ್‌ಲೋಡ್ ಮಾಡಿ",
        },
      },
    },
    {
      id: "leader-evidence",
      route: "/evidence",
      iconKey: "camera",
      ownerRole: "leader",
      targetSelectors: [
        '[data-testid="generate-sample-photo-btn"]',
        '[data-testid="save-evidence-btn"]',
        "main h1",
      ],
      nextHandoffRole: "checker",
      copy: {
        en: {
          pageLabel: "Proofs",
          areaLabel: "More Menu",
          title: "Batch & Dispatch Photos",
          description: "Upload auto-compressed packaging and dispatch receipt photos.",
          handoffShort: "Next: Pay via UPI QR or Cash",
        },
        mr: {
          pageLabel: "पुरावे",
          areaLabel: "More मेनू",
          title: "बैच व डिस्पॅच फोटो",
          description: "कमी डेटा लागणारे पॅकिंग व पाठवलेल्या मालाचे फोटो अपलोड करा.",
          handoffShort: "पुढे: UPI QR किंवा रोख पेमेंट करा",
        },
        hi: {
          pageLabel: "प्रमाण",
          areaLabel: "More मेनू",
          title: "बैच व डिस्पैच फोटो",
          description: "कम डेटा वाली पैकिंग और डिस्पैच रसीद फोटो अपलोड करें।",
          handoffShort: "आगे: UPI QR या नकद भुगतान करें",
        },
        kn: {
          pageLabel: "ಪುರಾವೆಗಳು",
          areaLabel: "ಇನ್ನಷ್ಟು ಮೆನು",
          title: "ಬ್ಯಾಚ್ ಮತ್ತು ರವಾನೆ ಫೋಟೋಗಳು",
          description: "ಸ್ವಯಂ-ಸಂಕುಚಿತ ಪ್ಯಾಕಿಂಗ್ ಮತ್ತು ರವಾನೆ ರಶೀದಿ ಫೋಟೋಗಳನ್ನು ಅಪ್‌ಲೋಡ್ ಮಾಡಿ.",
          handoffShort: "ಮುಂದೆ: UPI QR ಅಥವಾ ನಗದು ಮೂಲಕ ಪಾವತಿಸಿ",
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
      ],
      nextHandoffRole: "member",
      copy: {
        en: {
          pageLabel: "Payouts",
          areaLabel: "Main Navigation",
          title: "Release UPI QR or Cash",
          description: "Scan member UPI QR codes, enter UTR, or record 2-step Cash handoffs.",
          handoffShort: "Next: Broadcast group notices",
        },
        mr: {
          pageLabel: "पेमेंट",
          areaLabel: "मुख्य मेनू",
          title: "UPI QR किंवा रोख पेमेंट",
          description: "सदस्यांचा UPI QR स्कॅन करा, UTR भरा किंवा रोख व्यवहार नोंदवा.",
          handoffShort: "पुढे: गटाला निरोप पाठवा",
        },
        hi: {
          pageLabel: "भुगतान",
          areaLabel: "मुख्य मेनू",
          title: "UPI QR या नकद भुगतान",
          description: "सदस्य का UPI QR स्कैन करें, UTR भरें या नकद पुष्टि दर्ज करें।",
          handoffShort: "आगे: पूरे समूह को सूचना भेजें",
        },
        kn: {
          pageLabel: "ಪಾವತಿಗಳು",
          areaLabel: "ಮುಖ್ಯ ಮೆನು",
          title: "UPI QR ಅಥವಾ ನಗದು ಬಿಡುಗಡೆ ಮಾಡಿ",
          description: "ಸದಸ್ಯರ UPI QR ಕೋಡ್‌ಗಳನ್ನು ಸ್ಕ್ಯಾನ್ ಮಾಡಿ, UTR ನಮೂದಿಸಿ ಅಥವಾ 2-ಹಂತದ ನಗದು ಹಸ್ತಾಂತರ ದಾಖಲಿಸಿ.",
          handoffShort: "ಮುಂದೆ: ಗುಂಪಿನ ಸೂಚನೆಗಳನ್ನು ಪ್ರಸಾರ ಮಾಡಿ",
        },
      },
    },
    {
      id: "leader-progress",
      route: "/progress",
      iconKey: "trending",
      ownerRole: "leader",
      targetSelectors: [
        '[data-testid="progress-contribution-heatmap"]',
        '[data-testid="progress-unified-ledger-card"]',
        "main h1",
      ],
      nextHandoffRole: "member",
      copy: {
        en: {
          pageLabel: "My Progress",
          areaLabel: "More Menu / Profile",
          title: "Inspect Member Work & Pay",
          description:
            "Review any SHG member's monthly green work calendar, approved earnings, and exact pending balance.",
          handoffShort: "Next: Broadcast group notices",
        },
        mr: {
          pageLabel: "माझी प्रगती",
          areaLabel: "More मेनू / प्रोफाइल",
          title: "सदस्य काम व मोबदला पहा",
          description:
            "कोणत्याही गट सदस्याची मासिक कामकाज दिनदर्शिका, मंजूर कमाई आणि शिल्लक रक्कम तपासा.",
          handoffShort: "पुढे: गटाला निरोप पाठवा",
        },
        hi: {
          pageLabel: "मेरी प्रगति",
          areaLabel: "More मेनू / प्रोफ़ाइल",
          title: "सदस्य कार्य व कमाई देखें",
          description:
            "किसी भी समूह सदस्य का मासिक कार्य कैलेंडर, स्वीकृत कमाई और बकाया राशि देखें।",
          handoffShort: "आगे: पूरे समूह को सूचना भेजें",
        },
        kn: {
          pageLabel: "ನನ್ನ ಪ್ರಗತಿ",
          areaLabel: "More ಮೆನು / ಪ್ರೊಫೈಲ್",
          title: "ಸದಸ್ಯರ ಕೆಲಸ ಮತ್ತು ಪಾವತಿ ನೋಡಿ",
          description:
            "ಯಾವುದೇ SHG ಸದಸ್ಯರ ಮಾಸಿಕ ಕೆಲಸದ ಕ್ಯಾಲೆಂಡರ್, ಅನುಮೋದಿತ ಗಳಿಕೆ ಮತ್ತು ಬಾಕಿ ಮೊತ್ತವನ್ನು ಪರಿಶೀಲಿಸಿ.",
          handoffShort: "ಮುಂದೆ: ಗುಂಪಿನ ಸೂಚನೆಗಳನ್ನು ಪ್ರಸಾರ ಮಾಡಿ",
        },
      },
    },
    {
      id: "leader-announcements",
      route: "/announcements",
      iconKey: "bell",
      ownerRole: "leader",
      targetSelectors: [
        '[data-testid="leader-announcement-composer"]',
        '[data-testid^="announcement-card"]',
        "main h1",
      ],
      nextHandoffRole: "member",
      copy: {
        en: {
          pageLabel: "Notices",
          areaLabel: "More Menu",
          title: "Broadcast Group Notices",
          description: "Send alerts shown cleanly on the top banner for Members & Checkers.",
          handoffShort: "Next: Run early-warning scans",
        },
        mr: {
          pageLabel: "घोषणा",
          areaLabel: "More मेनू",
          title: "गटाला निरोप पाठवा",
          description: "सदस्य व तपासणीस यांच्यासाठी वरच्या पट्टीवर तात्काळ सूचना पाठवा.",
          handoffShort: "पुढे: दक्षता तपासणी पहा",
        },
        hi: {
          pageLabel: "घोषणाएं",
          areaLabel: "More मेनू",
          title: "समूह सूचना प्रसारित करें",
          description: "सभी सदस्यों व निरीक्षकों के लिए शीर्ष बैनर पर तुरंत सूचना भेजें।",
          handoffShort: "आगे: अर्ली-वॉर्निंग स्कैन चलाएं",
        },
        kn: {
          pageLabel: "ಸೂಚನೆಗಳು",
          areaLabel: "ಇನ್ನಷ್ಟು ಮೆನು",
          title: "ಗುಂಪಿನ ಸೂಚನೆಗಳನ್ನು ಪ್ರಸಾರ ಮಾಡಿ",
          description: "ಸದಸ್ಯರು ಮತ್ತು ಪರೀಕ್ಷಕರಿಗೆ ಮೇಲಿನ ಬ್ಯಾನರ್‌ನಲ್ಲಿ ಸ್ಪಷ್ಟವಾಗಿ ಕಾಣುವ ಎಚ್ಚರಿಕೆಗಳನ್ನು ಕಳುಹಿಸಿ.",
          handoffShort: "ಮುಂದೆ: ಮುಂಚಿತ ಎಚ್ಚರಿಕೆ ಸ್ಕ್ಯಾನ್‌ಗಳನ್ನು ನಡೆಸಿ",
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
          pageLabel: "Agents",
          areaLabel: "Main Navigation",
          title: "Run Early-Warning Scans",
          description: "Detect delays, quorum stalls, or low-margin risks in one tap.",
          handoffShort: "Next: Switch Language & Read Aloud",
        },
        mr: {
          pageLabel: "हालचाली",
          areaLabel: "मुख्य मेनू",
          title: "दक्षता व इशारा तपासणी",
          description: "उशीर, कमी नफा किंवा मतदानातील अडथळे एका क्लिकमध्ये ओळखा.",
          handoffShort: "पुढे: भाषा बदला व वाचून ऐका",
        },
        hi: {
          pageLabel: "गतिविधि",
          areaLabel: "मुख्य मेनू",
          title: "अर्ली-वॉर्निंग स्कैन चलाएं",
          description: "देरी, कम मार्जिन या वोट की रुकावट एक क्लिक में पकड़ें।",
          handoffShort: "आगे: भाषा बदलें व बोलकर सुनें",
        },
        kn: {
          pageLabel: "ಏಜೆಂಟ್‌ಗಳು",
          areaLabel: "ಮುಖ್ಯ ಮೆನು",
          title: "ಮುಂಚಿತ-ಎಚ್ಚರಿಕೆ ಸ್ಕ್ಯಾನ್‌ಗಳನ್ನು ನಡೆಸಿ",
          description: "ವಿಳಂಬಗಳು, ಕೋರಮ್ ತಡೆಗಳು ಅಥವಾ ಕಡಿಮೆ ಲಾಭಾಂಶದ ಅಪಾಯಗಳನ್ನು ಒಂದೇ ಟ್ಯಾಪ್‌ನಲ್ಲಿ ಪತ್ತೆಹಚ್ಚಿ.",
          handoffShort: "ಮುಂದೆ: ಭಾಷೆ ಬದಲಿಸಿ ಮತ್ತು ಗಟ್ಟಿಯಾಗಿ ಓದುವುದನ್ನು ಕೇಳಿ",
        },
      },
    },
    {
      id: "leader-language-voice",
      route: "/agents",
      iconKey: "mic",
      ownerRole: "leader",
      targetSelectors: [
        '[data-testid="header-locale-and-voice"]',
        '[data-testid="header-read-aloud-btn"]',
        '[data-testid="utility-strip"]',
      ],
      nextHandoffRole: null,
      copy: {
        en: {
          pageLabel: "Voice & Language",
          areaLabel: "Utility Strip",
          title: "Language & Read Aloud",
          description: "Switch between EN / मराठी / हिंदी and listen aloud on any screen.",
          handoffShort: "Next: Policy Help & Visual Tour",
        },
        mr: {
          pageLabel: "भाषा व आवाज",
          areaLabel: "साधन पट्टी",
          title: "भाषा निवडा व ऐका",
          description: "EN / मराठी / हिंदी मध्ये बदला आणि कोणतेही पान वाचून ऐका.",
          handoffShort: "पुढे: पॉलिसी मदत व व्हिज्युअल सहल",
        },
        hi: {
          pageLabel: "भाषा व आवाज़",
          areaLabel: "सहायता पट्टी",
          title: "भाषा बदलें व बोलकर सुनें",
          description: "EN / मराठी / हिंदी बदलें और किसी भी स्क्रीन को बोलकर सुनें।",
          handoffShort: "आगे: पॉलिसी मदद व विज़ुअल टूर",
        },
        kn: {
          pageLabel: "ಧ್ವನಿ ಮತ್ತು ಭಾಷೆ",
          areaLabel: "ಸಹಾಯ ಪಟ್ಟಿ",
          title: "ಭಾಷೆ ಮತ್ತು ಗಟ್ಟಿಯಾಗಿ ಓದುವುದು",
          description: "EN / मराठी / हिंदी / ಕನ್ನಡ ನಡುವೆ ಬದಲಿಸಿ ಮತ್ತು ಯಾವುದೇ ಪರದೆಯಲ್ಲಿ ಗಟ್ಟಿಯಾಗಿ ಕೇಳಿ.",
          handoffShort: "ಮುಂದೆ: ನೀತಿ ಸಹಾಯ ಮತ್ತು ದೃಶ್ಯ ಪ್ರವಾಸ",
        },
      },
    },
    {
      id: "leader-policy-tour",
      route: "/agents",
      iconKey: "menu",
      ownerRole: "leader",
      targetSelectors: [
        '[data-testid="header-help-and-tour"]',
        '[data-testid="open-policy-assistant-btn"]',
        '[data-testid="utility-strip"]',
      ],
      nextHandoffRole: null,
      copy: {
        en: {
          pageLabel: "Help & Tour",
          areaLabel: "Utility Strip",
          title: "Policy Help & Visual Tour",
          description: "Ask policy, wage, or quorum questions or open the /tour practice page.",
          handoffShort: "Leader tour complete!",
        },
        mr: {
          pageLabel: "मदत व सहल",
          areaLabel: "साधन पट्टी",
          title: "पॉलिसी मदत व व्हिज्युअल सहल",
          description: "मजुरी व नियमांबद्दल प्रश्न विचारा किंवा सरावासाठी सहल पान उघडा.",
          handoffShort: "प्रमुख सहल पूर्ण झाली!",
        },
        hi: {
          pageLabel: "मदद व टूर",
          areaLabel: "सहायता पट्टी",
          title: "पॉलिसी मदद व विज़ुअल टूर",
          description: "मजदूरी व नियमों पर सवाल पूछें या अभ्यास के लिए विज़ुअल टूर खोलें।",
          handoffShort: "प्रमुख टूर पूरा हुआ!",
        },
        kn: {
          pageLabel: "ಸಹಾಯ ಮತ್ತು ಪ್ರವಾಸ",
          areaLabel: "ಸಹಾಯ ಪಟ್ಟಿ",
          title: "ನೀತಿ ಸಹಾಯ ಮತ್ತು ದೃಶ್ಯ ಪ್ರವಾಸ",
          description: "ನೀತಿ, ಕೂಲಿ ಅಥವಾ ಕೋರಮ್ ಪ್ರಶ್ನೆಗಳನ್ನು ಕೇಳಿ ಅಥವಾ /tour ಅಭ್ಯಾಸ ಪುಟವನ್ನು ತೆರೆಯಿರಿ.",
          handoffShort: "ನಾಯಕಿಯ ಪ್ರವಾಸ ಪೂರ್ಣಗೊಂಡಿದೆ!",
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
          handoffShort: "Next: Track Home order readiness",
        },
        mr: {
          pageLabel: "प्रोफाइल",
          areaLabel: "साधन पट्टी",
          title: "कौशल्ये, वेळ व UPI निवडा",
          description: "तुमचे कौशल्य, रोजचे तास आणि UPI ID भरा म्हणजे काम मिळेल.",
          handoffShort: "पुढे: ऑर्डर प्रगती पहा",
        },
        hi: {
          pageLabel: "प्रोफ़ाइल",
          areaLabel: "सहायता पट्टी",
          title: "कौशल, घंटे व UPI चुनें",
          description: "सही काम पाने के लिए अपने कौशल, रोज़ के घंटे और UPI ID भरें।",
          handoffShort: "आगे: होम पर ऑर्डर तैयारी देखें",
        },
        kn: {
          pageLabel: "ಪ್ರೊಫೈಲ್",
          areaLabel: "ಸಹಾಯ ಪಟ್ಟಿ",
          title: "ಕೌಶಲ್ಯಗಳು, ಗಂಟೆಗಳು ಮತ್ತು UPI ಆರಿಸಿ",
          description: "ಹೊಂದಾಣಿಕೆಯ ಕೆಲಸಕ್ಕಾಗಿ ನಿಮ್ಮ ಕರಕುಶಲ ಕೌಶಲ್ಯಗಳು, ದೈನಂದಿನ ಗಂಟೆಗಳು ಮತ್ತು UPI ID ಆಯ್ಕೆಮಾಡಿ.",
          handoffShort: "ಮುಂದೆ: ಮುಖಪುಟದಲ್ಲಿ ಆರ್ಡರ್ ಸಿದ್ಧತೆ ಗಮನಿಸಿ",
        },
      },
    },
    {
      id: "member-home",
      route: "/",
      iconKey: "bag",
      ownerRole: "member",
      targetSelectors: ['[data-testid="home-primary-cta"]', "main section", "main h1"],
      nextHandoffRole: null,
      copy: {
        en: {
          pageLabel: "Home",
          areaLabel: "Main Navigation",
          title: "Order Progress & Quick Links",
          description: "See active SHG orders and jump straight to logging your work.",
          handoffShort: "Next: Accept matching work offers",
        },
        mr: {
          pageLabel: "मुख्यपृष्ठ",
          areaLabel: "मुख्य मेनू",
          title: "ऑर्डर स्थिती व थेट बटणे",
          description: "सुरू असलेल्या ऑर्डर्सची प्रगती पहा आणि काम नोंदीवर जा.",
          handoffShort: "पुढे: कामाच्या संधी पहा",
        },
        hi: {
          pageLabel: "होम",
          areaLabel: "मुख्य मेनू",
          title: "ऑर्डर प्रगति व तेज़ लिंक",
          description: "चालू ऑर्डर की तैयारी देखें और सीधे काम लॉग खोलें।",
          handoffShort: "आगे: काम के प्रस्ताव स्वीकार करें",
        },
        kn: {
          pageLabel: "ಮುಖಪುಟ",
          areaLabel: "ಮುಖ್ಯ ಮೆನು",
          title: "ಆರ್ಡರ್ ಪ್ರಗತಿ ಮತ್ತು ತ್ವರಿತ ಲಿಂಕ್‌ಗಳು",
          description: "ಸಕ್ರಿಯ SHG ಆರ್ಡರ್‌ಗಳನ್ನು ನೋಡಿ ಮತ್ತು ನೇರವಾಗಿ ನಿಮ್ಮ ಕೆಲಸವನ್ನು ದಾಖಲಿಸಲು ಹೋಗಿ.",
          handoffShort: "ಮುಂದೆ: ಹೊಂದಾಣಿಕೆಯ ಕೆಲಸದ ಕೊಡುಗೆಗಳನ್ನು ಸ್ವೀಕರಿಸಿ",
        },
      },
    },
    {
      id: "member-offers",
      route: "/work-offers",
      iconKey: "offer",
      ownerRole: "member",
      targetSelectors: [
        '[data-testid^="work-offer-accept-btn"]',
        '[data-testid^="work-offer-card"]',
        "main h1",
      ],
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
        kn: {
          pageLabel: "ಕೆಲಸದ ಕೊಡುಗೆಗಳು",
          areaLabel: "ಇನ್ನಷ್ಟು ಮೆನು",
          title: "ಹೊಂದಾಣಿಕೆಯ ಕೆಲಸ ಸ್ವೀಕರಿಸಿ",
          description: "ನಿಮ್ಮ ಕೌಶಲ್ಯಗಳಿಗೆ ನಿಯೋಜಿಸಲಾದ ಕಾರ್ಯಗಳನ್ನು ನೋಡಿ ಮತ್ತು ಒಂದೇ ಕ್ಲಿಕ್‌ನಲ್ಲಿ ಸ್ವೀಕರಿಸಿ ಒತ್ತಿರಿ.",
          handoffShort: "ಮುಂದೆ: ಪ್ರತಿದಿನ ಪೂರ್ಣಗೊಂಡ ವಸ್ತುಗಳನ್ನು ದಾಖಲಿಸಿ",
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
        kn: {
          pageLabel: "ಕೆಲಸದ ದಾಖಲೆ",
          areaLabel: "ಮುಖ್ಯ ಮೆನು",
          title: "ಮಾತನಾಡಿ ಅಥವಾ ವಸ್ತುಗಳನ್ನು ಟ್ಯಾಪ್ ಮಾಡಿ",
          description: "ನಿಮ್ಮ ಭಾಷೆಯಲ್ಲಿ ಮಾತನಾಡಿ ಅಥವಾ ಕೀಪ್ಯಾಡ್ ಬಳಸಿ; ಆಫ್‌ಲೈನ್‌ನಲ್ಲಿಯೂ ದಾಖಲೆಗಳು ಸಿಂಕ್ ಆಗುತ್ತವೆ.",
          handoffShort: "ಮುಂದೆ: ಅನುಮೋದನೆಗಳಿಗೆ YES / NO ಮತ ನೀಡಿ",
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
        kn: {
          pageLabel: "ಅನುಮೋದನೆಗಳು",
          areaLabel: "ಮುಖ್ಯ ಮೆನು",
          title: "ಹೌದು ಅಥವಾ ಇಲ್ಲ ಮತ ನೀಡಿ",
          description: "ದರ ವಿವರಗಳನ್ನು ಪರಿಶೀಲಿಸಿ, ಕೇಳಿ ಒತ್ತಿರಿ ಮತ್ತು ನಿಮ್ಮ ಖಾಸಗಿ ಗುಂಪಿನ ಮತವನ್ನು ಚಲಾಯಿಸಿ.",
          handoffShort: "ಮುಂದೆ: ನಿಮ್ಮ ವೈಯಕ್ತಿಕ ಗಳಿಕೆಯನ್ನು ಪರಿಶೀಲಿಸಿ",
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
        kn: {
          pageLabel: "ಪಾವತಿಗಳು",
          areaLabel: "ಮುಖ್ಯ ಮೆನು",
          title: "ನಿಮ್ಮ ಪಾವತಿಯನ್ನು ಮಾತ್ರ ಪರಿಶೀಲಿಸಿ",
          description: "ಪ್ರತಿ ರೂಪಾಯಿ ಏಕೆ ಬಂದಿತು ಎಂಬುದನ್ನು ನೋಡಿ, ಪಡೆದ ನಗದನ್ನು ದೃಢೀಕರಿಸಿ ಅಥವಾ ಆಕ್ಷೇಪಣೆ ಸಲ್ಲಿಸಿ.",
          handoffShort: "ಮುಂದೆ: ಗುಂಪಿನ ಸೂಚನೆಗಳನ್ನು ಕೇಳಿ",
        },
      },
    },
    {
      id: "member-progress",
      route: "/progress",
      iconKey: "trending",
      ownerRole: "member",
      targetSelectors: [
        '[data-testid="progress-contribution-heatmap"]',
        '[data-testid="progress-unified-ledger-card"]',
        "main h1",
      ],
      nextHandoffRole: null,
      copy: {
        en: {
          pageLabel: "My Progress",
          areaLabel: "More Menu / Profile",
          title: "Track Your Work & Balance",
          description:
            "See your monthly green activity calendar, approved earnings, and pending balance.",
          handoffShort: "Next: Hear group notices",
        },
        mr: {
          pageLabel: "माझी प्रगती",
          areaLabel: "More मेनू / प्रोफाइल",
          title: "तुमचे काम व शिल्लक पहा",
          description:
            "तुमची मासिक कामकाज दिनदर्शिका, मंजूर कमाई आणि शिल्लक रक्कम येथे पहा.",
          handoffShort: "पुढे: गटाच्या सूचना ऐका",
        },
        hi: {
          pageLabel: "मेरी प्रगति",
          areaLabel: "More मेनू / प्रोफ़ाइल",
          title: "अपना काम व बकाया देखें",
          description:
            "अपना मासिक कार्य कैलेंडर, स्वीकृत कमाई और बकाया राशि यहाँ देखें।",
          handoffShort: "आगे: समूह सूचनाएं सुनें",
        },
        kn: {
          pageLabel: "ನನ್ನ ಪ್ರಗತಿ",
          areaLabel: "More ಮೆನು / ಪ್ರೊಫೈಲ್",
          title: "ನಿಮ್ಮ ಕೆಲಸ ಮತ್ತು ಬಾಕಿ ಗಮನಿಸಿ",
          description:
            "ನಿಮ್ಮ ಮಾಸಿಕ ಕೆಲಸದ ಕ್ಯಾಲೆಂಡರ್, ಅನುಮೋದಿತ ಗಳಿಕೆ ಮತ್ತು ಬಾಕಿ ಮೊತ್ತವನ್ನು ಇಲ್ಲಿ ನೋಡಿ.",
          handoffShort: "ಮುಂದೆ: ಗುಂಪಿನ ಸೂಚನೆಗಳನ್ನು ಕೇಳಿ",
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
          description: "Read or listen to pickup alerts, deadlines, and top banner notices.",
          handoffShort: "Next: Check automated alerts",
        },
        mr: {
          pageLabel: "घोषणा",
          areaLabel: "More मेनू",
          title: "गटाच्या सूचना ऐका",
          description: "डिस्पॅच व कामाच्या सर्व महत्त्वाच्या सूचना वरच्या पट्टीत व येथे वाचा.",
          handoffShort: "पुढे: स्वयंचलित सूचना पहा",
        },
        hi: {
          pageLabel: "घोषणाएं",
          areaLabel: "More मेनू",
          title: "समूह सूचनाएं सुनें",
          description: "पिकअप व डेडलाइन की सभी सूचनाएं ऊपर बैनर और यहाँ सुनें।",
          handoffShort: "आगे: स्वचालित अलर्ट देखें",
        },
        kn: {
          pageLabel: "ಸೂಚನೆಗಳು",
          areaLabel: "ಇನ್ನಷ್ಟು ಮೆನು",
          title: "ಗುಂಪಿನ ಸೂಚನೆಗಳನ್ನು ಕೇಳಿ",
          description: "ಪಿಕಪ್ ಎಚ್ಚರಿಕೆಗಳು, ಅಂತಿಮ ದಿನಾಂಕಗಳು ಮತ್ತು ಮೇಲಿನ ಬ್ಯಾನರ್ ಸೂಚನೆಗಳನ್ನು ಓದಿ ಅಥವಾ ಕೇಳಿ.",
          handoffShort: "ಮುಂದೆ: ಸ್ವಯಂಚಾಲಿತ ಎಚ್ಚರಿಕೆಗಳನ್ನು ಪರಿಶೀಲಿಸಿ",
        },
      },
    },
    {
      id: "member-agents",
      route: "/agents",
      iconKey: "radar",
      ownerRole: "member",
      targetSelectors: ['[data-testid="run-monitor-scan-btn"]', "main h1"],
      nextHandoffRole: null,
      copy: {
        en: {
          pageLabel: "Agents",
          areaLabel: "More Menu",
          title: "Track Team Reminders",
          description: "See automatic alerts for order deadlines and vote windows.",
          handoffShort: "Next: Switch Language & Read Aloud",
        },
        mr: {
          pageLabel: "हालचाली",
          areaLabel: "More मेनू",
          title: "स्मरणपत्रे व सूचना पहा",
          description: "ऑर्डर मुदत आणि मतदानाच्या वेळेची स्वयंचलित सूचना येथे दिसते.",
          handoffShort: "पुढे: भाषा बदला व वाचून ऐका",
        },
        hi: {
          pageLabel: "गतिविधि",
          areaLabel: "More मेनू",
          title: "टीम रिमाइंडर देखें",
          description: "ऑर्डर की तारीख व वोट समय से जुड़े अलर्ट यहाँ देखें।",
          handoffShort: "आगे: भाषा बदलें व बोलकर सुनें",
        },
        kn: {
          pageLabel: "ಏಜೆಂಟ್‌ಗಳು",
          areaLabel: "ಇನ್ನಷ್ಟು ಮೆನು",
          title: "ತಂಡದ ಜ್ಞಾಪನೆಗಳನ್ನು ಗಮನಿಸಿ",
          description: "ಆರ್ಡರ್ ಗಡುವುಗಳು ಮತ್ತು ಮತದಾನದ ಸಮಯಗಳಿಗಾಗಿ ಸ್ವಯಂಚಾಲಿತ ಎಚ್ಚರಿಕೆಗಳನ್ನು ನೋಡಿ.",
          handoffShort: "ಮುಂದೆ: ಭಾಷೆ ಬದಲಿಸಿ ಮತ್ತು ಗಟ್ಟಿಯಾಗಿ ಓದುವುದನ್ನು ಕೇಳಿ",
        },
      },
    },
    {
      id: "member-language-voice",
      route: "/agents",
      iconKey: "mic",
      ownerRole: "member",
      targetSelectors: [
        '[data-testid="header-locale-and-voice"]',
        '[data-testid="header-read-aloud-btn"]',
        '[data-testid="utility-strip"]',
      ],
      nextHandoffRole: null,
      copy: {
        en: {
          pageLabel: "Voice & Language",
          areaLabel: "Utility Strip",
          title: "Language & Read Aloud",
          description: "Switch between EN / मराठी / हिंदी and listen aloud on any screen.",
          handoffShort: "Next: Policy Help & Visual Tour",
        },
        mr: {
          pageLabel: "भाषा व आवाज",
          areaLabel: "साधन पट्टी",
          title: "भाषा निवडा व ऐका",
          description: "EN / मराठी / हिंदी मध्ये बदला आणि कोणतेही पान वाचून ऐका.",
          handoffShort: "पुढे: पॉलिसी मदत व व्हिज्युअल सहल",
        },
        hi: {
          pageLabel: "भाषा व आवाज़",
          areaLabel: "सहायता पट्टी",
          title: "भाषा बदलें व बोलकर सुनें",
          description: "EN / मराठी / हिंदी बदलें और किसी भी स्क्रीन को बोलकर सुनें।",
          handoffShort: "आगे: पॉलिसी मदद व विज़ुअल टूर",
        },
        kn: {
          pageLabel: "ಧ್ವನಿ ಮತ್ತು ಭಾಷೆ",
          areaLabel: "ಸಹಾಯ ಪಟ್ಟಿ",
          title: "ಭಾಷೆ ಮತ್ತು ಗಟ್ಟಿಯಾಗಿ ಓದುವುದು",
          description: "EN / मराठी / हिंदी / ಕನ್ನಡ ನಡುವೆ ಬದಲಿಸಿ ಮತ್ತು ಯಾವುದೇ ಪರದೆಯಲ್ಲಿ ಗಟ್ಟಿಯಾಗಿ ಕೇಳಿ.",
          handoffShort: "ಮುಂದೆ: ನೀತಿ ಸಹಾಯ ಮತ್ತು ದೃಶ್ಯ ಪ್ರವಾಸ",
        },
      },
    },
    {
      id: "member-policy-tour",
      route: "/agents",
      iconKey: "menu",
      ownerRole: "member",
      targetSelectors: [
        '[data-testid="header-help-and-tour"]',
        '[data-testid="open-policy-assistant-btn"]',
        '[data-testid="utility-strip"]',
      ],
      nextHandoffRole: null,
      copy: {
        en: {
          pageLabel: "Help & Tour",
          areaLabel: "Utility Strip",
          title: "Policy Help & Visual Tour",
          description: "Ask policy or payout questions or open the /tour practice page.",
          handoffShort: "Member tour complete!",
        },
        mr: {
          pageLabel: "मदत व सहल",
          areaLabel: "साधन पट्टी",
          title: "पॉलिसी मदत व सहल",
          description: "नियम किंवा पगाराबद्दल विचारा किंवा सरावासाठी सहल पान उघडा.",
          handoffShort: "सदस्य सहल पूर्ण झाली!",
        },
        hi: {
          pageLabel: "मदद व टूर",
          areaLabel: "सहायता पट्टी",
          title: "पॉलिसी मदद व विज़ुअल टूर",
          description: "नियम या भुगतान से जुड़े सवाल पूछें या अभ्यास टूर खोलें।",
          handoffShort: "सदस्य टूर पूरा हुआ!",
        },
        kn: {
          pageLabel: "ಸಹಾಯ ಮತ್ತು ಪ್ರವಾಸ",
          areaLabel: "ಸಹಾಯ ಪಟ್ಟಿ",
          title: "ನೀತಿ ಸಹಾಯ ಮತ್ತು ದೃಶ್ಯ ಪ್ರವಾಸ",
          description: "ನೀತಿ ಅಥವಾ ಪಾವತಿ ಪ್ರಶ್ನೆಗಳನ್ನು ಕೇಳಿ ಅಥವಾ /tour ಅಭ್ಯಾಸ ಪುಟವನ್ನು ತೆರೆಯಿರಿ.",
          handoffShort: "ಸದಸ್ಯರ ಪ್ರವಾಸ ಪೂರ್ಣಗೊಂಡಿದೆ!",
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
          handoffShort: "Next: Track Home order readiness",
        },
        mr: {
          pageLabel: "प्रोफाइल",
          areaLabel: "साधन पट्टी",
          title: "तपासणी विभाग निवडा",
          description: "तुमचा तपासणी विभाग आणि स्वतःचा UPI ID येथे निवडा.",
          handoffShort: "पुढे: ऑर्डर तयारी पहा",
        },
        hi: {
          pageLabel: "प्रोफ़ाइल",
          areaLabel: "सहायता पट्टी",
          title: "जांच श्रेणियाँ चुनें",
          description: "अपनी जांच श्रेणियाँ और निजी UPI ID यहाँ चुनें।",
          handoffShort: "आगे: होम पर तैयारी देखें",
        },
        kn: {
          pageLabel: "ಪ್ರೊಫೈಲ್",
          areaLabel: "ಸಹಾಯ ಪಟ್ಟಿ",
          title: "ಪರಿಶೀಲನಾ ವಿಭಾಗಗಳನ್ನು ಆರಿಸಿ",
          description: "ಆಹಾರ, ಕರಕುಶಲ ಅಥವಾ ಹೊಲಿಗೆ ತಪಾಸಣೆಗಳು ಹಾಗೂ ನಿಮ್ಮ ವೈಯಕ್ತಿಕ UPI ID ಆಯ್ಕೆಮಾಡಿ.",
          handoffShort: "ಮುಂದೆ: ಮುಖಪುಟದಲ್ಲಿ ಆರ್ಡರ್ ಸಿದ್ಧತೆ ಗಮನಿಸಿ",
        },
      },
    },
    {
      id: "checker-home",
      route: "/",
      iconKey: "bag",
      ownerRole: "checker",
      targetSelectors: ['[data-testid="home-primary-cta"]', "main section", "main h1"],
      nextHandoffRole: null,
      copy: {
        en: {
          pageLabel: "Home",
          areaLabel: "Main Navigation",
          title: "Track Batch Readiness",
          description: "See which orders are logged and ready for quality grading.",
          handoffShort: "Next: Check buyer quality specs",
        },
        mr: {
          pageLabel: "मुख्यपृष्ठ",
          areaLabel: "मुख्य मेनू",
          title: "तयार मालाची स्थिती पहा",
          description: "कोणत्या ऑर्डर तपासणीसाठी तयार आहेत ते एका नजरेत पहा.",
          handoffShort: "पुढे: खरेदीदाराचे नियम पहा",
        },
        hi: {
          pageLabel: "होम",
          areaLabel: "मुख्य मेनू",
          title: "बैच तैयारी देखें",
          description: "देखें कौन से ऑर्डर गुणवत्ता जांच के लिए तैयार हैं।",
          handoffShort: "आगे: खरीदार गुणवत्ता नियम देखें",
        },
        kn: {
          pageLabel: "ಮುಖಪುಟ",
          areaLabel: "ಮುಖ್ಯ ಮೆನು",
          title: "ಬ್ಯಾಚ್ ಸಿದ್ಧತೆಯನ್ನು ಗಮನಿಸಿ",
          description: "ಯಾವ ಆರ್ಡರ್‌ಗಳು ದಾಖಲಾಗಿವೆ ಮತ್ತು ಗುಣಮಟ್ಟದ ಶ್ರೇಣೀಕರಣಕ್ಕೆ ಸಿದ್ಧವಾಗಿವೆ ಎಂಬುದನ್ನು ನೋಡಿ.",
          handoffShort: "ಮುಂದೆ: ಖರೀದಿದಾರರ ಗುಣಮಟ್ಟದ ನಿಯಮಗಳನ್ನು ಪರಿಶೀಲಿಸಿ",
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
        kn: {
          pageLabel: "ಆರ್ಡರ್‌ಗಳು",
          areaLabel: "ಮುಖ್ಯ ಮೆನು",
          title: "ಖರೀದಿದಾರರ ಗುಣಮಟ್ಟ ನಿಯಮಗಳನ್ನು ಪರಿಶೀಲಿಸಿ",
          description: "ಗುಣಮಟ್ಟ ತಪಾಸಣೆ ತೆರೆಯುವ ಮೊದಲು ಗುಣಮಟ್ಟ ಪರಿಶೀಲನಾ ಪಟ್ಟಿಗಳನ್ನು ಪರಿಶೀಲಿಸಿ.",
          handoffShort: "ಮುಂದೆ: ಸದಸ್ಯರ ಪ್ರಕಾರ ಬ್ಯಾಚ್‌ಗಳನ್ನು ಶ್ರೇಣೀಕರಿಸಿ",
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
          title: "Grade A / Needs Fix / Rejected",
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
        kn: {
          pageLabel: "ಗುಣಮಟ್ಟ",
          areaLabel: "ಮುಖ್ಯ ಮೆನು",
          title: "ಗ್ರೇಡ್ A / ಸರಿಪಡಿಸಬೇಕು / ತಿರಸ್ಕೃತ",
          description: "ರೂಪಾಯಿ ದರಗಳನ್ನು ನೋಡದೆ ಪ್ರತಿ ಸದಸ್ಯರನ್ನು ವಸ್ತುಗಳ ಸಂಖ್ಯೆಯಿಂದ ನಿಷ್ಪಕ್ಷಪಾತವಾಗಿ ಪರಿಶೀಲಿಸಿ.",
          handoffShort: "ಮುಂದೆ: ಸಂಕುಚಿತ ಬ್ಯಾಚ್ ಪುರಾವೆ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ",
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
        kn: {
          pageLabel: "ಪುರಾವೆಗಳು",
          areaLabel: "ಇನ್ನಷ್ಟು ಮೆನು",
          title: "ಬ್ಯಾಚ್ ಫೋಟೋಗಳನ್ನು ಅಪ್‌ಲೋಡ್ ಮಾಡಿ",
          description: "ನಿಮ್ಮ ಗುಂಪು ಮತ್ತು ಖರೀದಿದಾರರಿಗೆ ಕಾಣುವಂತೆ ಸಂಕುಚಿತ ಪ್ಯಾಕಿಂಗ್ ಫೋಟೋಗಳನ್ನು ಉಳಿಸಿ.",
          handoffShort: "ಮುಂದೆ: ನಿಮ್ಮ ತಪಾಸಣೆ ಶುಲ್ಕವನ್ನು ಗಮನಿಸಿ",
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
          handoffShort: "Next: Hear dispatch notices",
        },
        mr: {
          pageLabel: "पेमेंट",
          areaLabel: "मुख्य मेनू",
          title: "तुमची तपासणी फी पहा",
          description: "फक्त तुमचे स्वतःचे तपासणी शुल्क पहा आणि रोख रक्कम मिळाल्याची खात्री करा.",
          handoffShort: "पुढे: गटाच्या सूचना ऐका",
        },
        hi: {
          pageLabel: "भुगतान",
          areaLabel: "मुख्य मेनू",
          title: "अपना जांच शुल्क देखें",
          description: "सिर्फ अपना जांच शुल्क देखें और नकद प्राप्ति की पुष्टि करें।",
          handoffShort: "आगे: समूह सूचनाएं सुनें",
        },
        kn: {
          pageLabel: "ಪಾವತಿಗಳು",
          areaLabel: "ಮುಖ್ಯ ಮೆನು",
          title: "ನಿಮ್ಮ ತಪಾಸಣೆ ಶುಲ್ಕವನ್ನು ಗಮನಿಸಿ",
          description: "ಪ್ರತಿ ಆರ್ಡರ್‌ಗೆ ನಿಮ್ಮ ಸ್ವಂತ ತಪಾಸಣೆ ಶುಲ್ಕವನ್ನು ಮಾತ್ರ ನೋಡಿ ಮತ್ತು ನಗದು ಸ್ವೀಕೃತಿಗಳನ್ನು ದೃಢೀಕರಿಸಿ.",
          handoffShort: "ಮುಂದೆ: ರವಾನೆ ಸೂಚನೆಗಳನ್ನು ಕೇಳಿ",
        },
      },
    },
    {
      id: "checker-progress",
      route: "/progress",
      iconKey: "trending",
      ownerRole: "checker",
      targetSelectors: [
        '[data-testid="progress-contribution-heatmap"]',
        '[data-testid="progress-unified-ledger-card"]',
        "main h1",
      ],
      nextHandoffRole: null,
      copy: {
        en: {
          pageLabel: "My Progress",
          areaLabel: "More Menu / Profile",
          title: "Track Your Activity & Balance",
          description:
            "Review your monthly calendar, approved inspection fees, and pending payout balance.",
          handoffShort: "Next: Hear dispatch notices",
        },
        mr: {
          pageLabel: "माझी प्रगती",
          areaLabel: "More मेनू / प्रोफाइल",
          title: "तुमचे काम व शिल्लक पहा",
          description:
            "तुमची मासिक कामकाज दिनदर्शिका, मंजूर तपासणी फी आणि शिल्लक रक्कम पहा.",
          handoffShort: "पुढे: गटाच्या सूचना ऐका",
        },
        hi: {
          pageLabel: "मेरी प्रगति",
          areaLabel: "More मेनू / प्रोफ़ाइल",
          title: "अपनी गतिविधि व बकाया देखें",
          description:
            "अपना मासिक कैलेंडर, स्वीकृत जांच शुल्क और बकाया भुगतान राशि देखें।",
          handoffShort: "आगे: समूह सूचनाएं सुनें",
        },
        kn: {
          pageLabel: "ನನ್ನ ಪ್ರಗತಿ",
          areaLabel: "More ಮೆನು / ಪ್ರೊಫೈಲ್",
          title: "ನಿಮ್ಮ ಚಟುವಟಿಕೆ ಮತ್ತು ಬಾಕಿ ಗಮನಿಸಿ",
          description:
            "ನಿಮ್ಮ ಮಾಸಿಕ ಕ್ಯಾಲೆಂಡರ್, ಅನುಮೋದಿತ ತಪಾಸಣೆ ಶುಲ್ಕ ಮತ್ತು ಬಾಕಿ ಪಾವತಿ ಮೊತ್ತವನ್ನು ಪರಿಶೀಲಿಸಿ.",
          handoffShort: "ಮುಂದೆ: ರವಾನೆ ಸೂಚನೆಗಳನ್ನು ಕೇಳಿ",
        },
      },
    },
    {
      id: "checker-announcements",
      route: "/announcements",
      iconKey: "bell",
      ownerRole: "checker",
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
          title: "Hear Dispatch Notices",
          description: "Read or listen to dispatch dates and urgent quality alerts.",
          handoffShort: "Next: Check early-warning alerts",
        },
        mr: {
          pageLabel: "घोषणा",
          areaLabel: "More मेनू",
          title: "डिस्पॅच सूचना ऐका",
          description: "माल पाठवण्याच्या तारखा व महत्त्वाचे निरोप येथे ऐका.",
          handoffShort: "पुढे: दक्षता सूचना पहा",
        },
        hi: {
          pageLabel: "घोषणाएं",
          areaLabel: "More मेनू",
          title: "डिस्पैच सूचनाएं सुनें",
          description: "डिस्पैच की तारीखें और ज़रूरी गुणवत्ता सूचनाएं सुनें।",
          handoffShort: "आगे: अलर्ट मॉनिटर देखें",
        },
        kn: {
          pageLabel: "ಸೂಚನೆಗಳು",
          areaLabel: "ಇನ್ನಷ್ಟು ಮೆನು",
          title: "ರವಾನೆ ಸೂಚನೆಗಳನ್ನು ಕೇಳಿ",
          description: "ರವಾನೆ ದಿನಾಂಕಗಳು ಮತ್ತು ತುರ್ತು ಗುಣಮಟ್ಟ ಎಚ್ಚರಿಕೆಗಳನ್ನು ಓದಿ ಅಥವಾ ಕೇಳಿ.",
          handoffShort: "ಮುಂದೆ: ಮುಂಚಿತ-ಎಚ್ಚರಿಕೆಗಳನ್ನು ಪರಿಶೀಲಿಸಿ",
        },
      },
    },
    {
      id: "checker-agents",
      route: "/agents",
      iconKey: "radar",
      ownerRole: "checker",
      targetSelectors: ['[data-testid="run-monitor-scan-btn"]', "main h1"],
      nextHandoffRole: null,
      copy: {
        en: {
          pageLabel: "Agents",
          areaLabel: "Main Navigation",
          title: "Monitor Delay Warnings",
          description: "See automated bottleneck, stock, and rework alerts early.",
          handoffShort: "Next: Switch Language & Read Aloud",
        },
        mr: {
          pageLabel: "हालचाली",
          areaLabel: "मुख्य मेनू",
          title: "उशीर व अडचणींचे इशारे",
          description: "कच्चा माल कमी किंवा तपासणीत विलंब झाल्यास येथे इशारे पहा.",
          handoffShort: "पुढे: भाषा बदला व वाचून ऐका",
        },
        hi: {
          pageLabel: "गतिविधि",
          areaLabel: "मुख्य मेनू",
          title: "देरी व रुकावट अलर्ट देखें",
          description: "रीवर्क, स्टॉक की कमी या देरी की चेतावनी यहाँ देखें।",
          handoffShort: "आगे: भाषा बदलें व बोलकर सुनें",
        },
        kn: {
          pageLabel: "ಏಜೆಂಟ್‌ಗಳು",
          areaLabel: "ಮುಖ್ಯ ಮೆನು",
          title: "ವಿಳಂಬ ಎಚ್ಚರಿಕೆಗಳನ್ನು ಗಮನಿಸಿ",
          description: "ಸ್ವಯಂಚಾಲಿತ ಅಡಚಣೆ, ದಾಸ್ತಾನು ಮತ್ತು ಮರುಕೆಲಸ ಎಚ್ಚರಿಕೆಗಳನ್ನು ಮುಂಚಿತವಾಗಿ ನೋಡಿ.",
          handoffShort: "ಮುಂದೆ: ಭಾಷೆ ಬದಲಿಸಿ ಮತ್ತು ಗಟ್ಟಿಯಾಗಿ ಓದುವುದನ್ನು ಕೇಳಿ",
        },
      },
    },
    {
      id: "checker-language-voice",
      route: "/agents",
      iconKey: "mic",
      ownerRole: "checker",
      targetSelectors: [
        '[data-testid="header-locale-and-voice"]',
        '[data-testid="header-read-aloud-btn"]',
        '[data-testid="utility-strip"]',
      ],
      nextHandoffRole: null,
      copy: {
        en: {
          pageLabel: "Voice & Language",
          areaLabel: "Utility Strip",
          title: "Language & Read Aloud",
          description: "Switch between EN / मराठी / हिंदी and listen aloud on any screen.",
          handoffShort: "Next: Policy Help & Visual Tour",
        },
        mr: {
          pageLabel: "भाषा व आवाज",
          areaLabel: "साधन पट्टी",
          title: "भाषा निवडा व ऐका",
          description: "EN / मराठी / हिंदी मध्ये बदला आणि कोणतेही पान वाचून ऐका.",
          handoffShort: "पुढे: पॉलिसी मदत व व्हिज्युअल सहल",
        },
        hi: {
          pageLabel: "भाषा व आवाज़",
          areaLabel: "सहायता पट्टी",
          title: "भाषा बदलें व बोलकर सुनें",
          description: "EN / मराठी / हिंदी बदलें और किसी भी स्क्रीन को बोलकर सुनें।",
          handoffShort: "आगे: पॉलिसी मदद व विज़ुअल टूर",
        },
        kn: {
          pageLabel: "ಧ್ವನಿ ಮತ್ತು ಭಾಷೆ",
          areaLabel: "ಸಹಾಯ ಪಟ್ಟಿ",
          title: "ಭಾಷೆ ಮತ್ತು ಗಟ್ಟಿಯಾಗಿ ಓದುವುದು",
          description: "EN / मराठी / हिंदी / ಕನ್ನಡ ನಡುವೆ ಬದಲಿಸಿ ಮತ್ತು ಯಾವುದೇ ಪರದೆಯಲ್ಲಿ ಗಟ್ಟಿಯಾಗಿ ಕೇಳಿ.",
          handoffShort: "ಮುಂದೆ: ನೀತಿ ಸಹಾಯ ಮತ್ತು ದೃಶ್ಯ ಪ್ರವಾಸ",
        },
      },
    },
    {
      id: "checker-policy-tour",
      route: "/agents",
      iconKey: "menu",
      ownerRole: "checker",
      targetSelectors: [
        '[data-testid="header-help-and-tour"]',
        '[data-testid="open-policy-assistant-btn"]',
        '[data-testid="utility-strip"]',
      ],
      nextHandoffRole: null,
      copy: {
        en: {
          pageLabel: "Help & Tour",
          areaLabel: "Utility Strip",
          title: "Policy Help & Visual Tour",
          description: "Ask buyer spec & quality questions or open the /tour practice page.",
          handoffShort: "Checker tour complete!",
        },
        mr: {
          pageLabel: "मदत व सहल",
          areaLabel: "साधन पट्टी",
          title: "पॉलिसी मदत व सहल",
          description: "गुणवत्ता निकषांबद्दल विचारा किंवा सरावासाठी सहल पान उघडा.",
          handoffShort: "तपासणीस सहल पूर्ण झाली!",
        },
        hi: {
          pageLabel: "मदद व टूर",
          areaLabel: "सहायता पट्टी",
          title: "पॉलिसी मदद व विज़ुअल टूर",
          description: "गुणवत्ता मानकों पर सवाल पूछें या अभ्यास टूर खोलें।",
          handoffShort: "निरीक्षक टूर पूरा हुआ!",
        },
        kn: {
          pageLabel: "ಸಹಾಯ ಮತ್ತು ಪ್ರವಾಸ",
          areaLabel: "ಸಹಾಯ ಪಟ್ಟಿ",
          title: "ನೀತಿ ಸಹಾಯ ಮತ್ತು ದೃಶ್ಯ ಪ್ರವಾಸ",
          description: "ಖರೀದಿದಾರರ ನಿಯಮ ಮತ್ತು ಗುಣಮಟ್ಟದ ಪ್ರಶ್ನೆಗಳನ್ನು ಕೇಳಿ ಅಥವಾ /tour ಅಭ್ಯಾಸ ಪುಟವನ್ನು ತೆರೆಯಿರಿ.",
          handoffShort: "ಪರೀಕ್ಷಕರ ಪ್ರವಾಸ ಪೂರ್ಣಗೊಂಡಿದೆ!",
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
      kn: {
        tabName: step.copy.kn.pageLabel,
        summary: step.copy.kn.description,
        areaLabel: step.copy.kn.areaLabel,
        cta: "ತೆರೆಯಿರಿ →",
      },
    },
  };
}

export const ROLE_DIRECTORY_CARDS: Record<CanonicalRole, TourQuickJumpCard[]> = {
  leader: ROLE_SPOTLIGHT_STEPS.leader.map(mapStepToDirectoryCard),
  member: ROLE_SPOTLIGHT_STEPS.member.map(mapStepToDirectoryCard),
  checker: ROLE_SPOTLIGHT_STEPS.checker.map(mapStepToDirectoryCard),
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
      kn: { shortLabel: "1. ಆರ್ಡರ್", sampleStat: "100 ಸೆಟ್‌ಗಳು" },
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
      kn: { shortLabel: "2. ಬೆಲೆ", sampleStat: "₹20,400" },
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
      kn: { shortLabel: "3. ಹಂಚಿಕೆ", sampleStat: "40 / 30 / 30" },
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
      kn: { shortLabel: "4. ಕೆಲಸ", sampleStat: "100 ದಾಖಲಾಗಿದೆ" },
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
      kn: { shortLabel: "5. ಗುಣಮಟ್ಟ", sampleStat: "96 ಗ್ರೇಡ್ A" },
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
      kn: { shortLabel: "6. ಮತ", sampleStat: "4 / 6 ಹೌದು" },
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
      kn: { shortLabel: "7. ಪಾವತಿ", sampleStat: "₹70 / ಸೆಟ್" },
    },
  },
];

export function getTourStepsForRole(
  role: string | CanonicalRole | null | undefined
): TourStepDefinition[] {
  return ROLE_SPOTLIGHT_STEPS[normalizeRoleKey(role)];
}
