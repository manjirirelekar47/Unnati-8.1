import type { Locale } from "./i18n";
import { NAV_ROUTES, type NavRouteItem } from "./navigation";
import type { DemoRole } from "./role-context";

export type CanonicalRole = "leader" | "member" | "checker";

export interface RoleAccessDefinition {
  role: CanonicalRole;
  demoRole: DemoRole;
  defaultHome: string;
  primaryPaths: string[];
  morePaths: string[];
  allowedRoutes: string[];
}

export const POST_LOGIN_HOME = "/";

export interface RoleNavigationResult {
  role: CanonicalRole;
  demoRole: DemoRole;
  postLoginHome: string;
  defaultHome: string;
  primaryNav: NavRouteItem[];
  moreNav: NavRouteItem[];
  mobileNav: NavRouteItem[];
  allNav: NavRouteItem[];
  allowedRoutes: string[];
}

const ROUTE_BY_HREF = new Map<string, NavRouteItem>(
  NAV_ROUTES.map((item) => [item.href, item])
);

function resolveNavItems(paths: string[]): NavRouteItem[] {
  const resolved: NavRouteItem[] = [];
  for (const path of paths) {
    const item = ROUTE_BY_HREF.get(path);
    if (item) {
      resolved.push(item);
    }
  }
  return resolved;
}

export function normalizeRoleKey(
  role: string | DemoRole | null | undefined
): CanonicalRole {
  const cleaned = (role || "").trim().toLowerCase();
  if (cleaned === "member") return "member";
  if (
    cleaned === "checker" ||
    cleaned === "quality_checker" ||
    cleaned === "qc"
  ) {
    return "checker";
  }
  return "leader";
}

export function toDemoRole(
  role: string | DemoRole | null | undefined
): DemoRole {
  const key = normalizeRoleKey(role);
  return key === "checker" ? "quality_checker" : key;
}

function buildRoleDefinition(
  role: CanonicalRole,
  demoRole: DemoRole,
  defaultHome: string,
  primaryPaths: string[],
  morePaths: string[]
): RoleAccessDefinition {
  const allowedSet = new Set<string>([
    "/",
    "/login",
    ...primaryPaths,
    ...morePaths,
  ]);
  return {
    role,
    demoRole,
    defaultHome,
    primaryPaths,
    morePaths,
    allowedRoutes: Array.from(allowedSet),
  };
}

export const ROLE_ACCESS_MAP: Record<CanonicalRole, RoleAccessDefinition> = {
  leader: buildRoleDefinition(
    "leader",
    "leader",
    "/orders",
    ["/", "/orders", "/proposals", "/payouts", "/agents"],
    ["/costing", "/allocation", "/approvals", "/announcements", "/evidence"]
  ),
  member: buildRoleDefinition(
    "member",
    "member",
    "/work-log",
    ["/", "/work-log", "/payouts", "/approvals"],
    ["/work-offers", "/announcements", "/agents"]
  ),
  checker: buildRoleDefinition(
    "checker",
    "quality_checker",
    "/quality",
    ["/", "/quality", "/orders", "/payouts", "/agents"],
    ["/announcements", "/evidence"]
  ),
};

export function normalizePathname(pathname: string): string {
  const raw = (pathname || "/").split("?")[0]?.split("#")[0] ?? "/";
  if (!raw || raw === "/") return "/";
  const trimmed = raw.replace(/\/+$/, "");
  return trimmed || "/";
}

export function canRoleAccessPath(
  role: string | DemoRole | null | undefined,
  pathname: string
): boolean {
  const normalizedPath = normalizePathname(pathname);
  if (normalizedPath === "/buyer" || normalizedPath.startsWith("/buyer/")) {
    return true;
  }
  if (normalizedPath === "/profile" || normalizedPath.startsWith("/profile/")) {
    return true;
  }
  if (normalizedPath === "/tour" || normalizedPath.startsWith("/tour/")) {
    return true;
  }
  if (normalizedPath === "/progress" || normalizedPath.startsWith("/progress/")) {
    return true;
  }
  const key = normalizeRoleKey(role);
  const allowed = ROLE_ACCESS_MAP[key].allowedRoutes;
  return allowed.some((route) => {
    if (route === "/") {
      return normalizedPath === "/";
    }
    return (
      normalizedPath === route || normalizedPath.startsWith(`${route}/`)
    );
  });
}

export function getRoleNavigation(
  role: string | DemoRole | null | undefined
): RoleNavigationResult {
  const key = normalizeRoleKey(role);
  const def = ROLE_ACCESS_MAP[key];
  const primaryNav = resolveNavItems(def.primaryPaths);
  const moreNav = resolveNavItems(def.morePaths);
  return {
    role: def.role,
    demoRole: def.demoRole,
    postLoginHome: POST_LOGIN_HOME,
    defaultHome: def.defaultHome,
    primaryNav,
    moreNav,
    mobileNav: primaryNav.slice(0, 4),
    allNav: [...primaryNav, ...moreNav],
    allowedRoutes: def.allowedRoutes,
  };
}

export function getRolesForPath(pathname: string): CanonicalRole[] {
  const roles: CanonicalRole[] = ["leader", "member", "checker"];
  return roles.filter((candidate) => canRoleAccessPath(candidate, pathname));
}

export function getSwitchAccountCopy(
  locale: Locale,
  isAuthenticated: boolean = false
) {
  if (isAuthenticated) {
    if (locale === "mr") {
      return {
        menuLabel: "लॉगआउट / भूमिका बदला",
        shortLabel: "लॉगआउट",
      };
    }
    if (locale === "hi") {
      return {
        menuLabel: "लॉगआउट / भूमिका बदलें",
        shortLabel: "लॉगआउट",
      };
    }
    if (locale === "kn") {
      return {
        menuLabel: "ಲಾಗ್‌ಔಟ್ / ಪಾತ್ರ ಬದಲಿಸಿ",
        shortLabel: "ಲಾಗ್‌ಔಟ್",
      };
    }
    return {
      menuLabel: "Logout / Switch Role",
      shortLabel: "Logout",
    };
  }
  if (locale === "mr") {
    return {
      menuLabel: "खाते बदला / लॉगिन",
      shortLabel: "लॉगिन",
    };
  }
  if (locale === "hi") {
    return {
      menuLabel: "खाता बदलें / लॉगिन",
      shortLabel: "लॉगिन",
    };
  }
  if (locale === "kn") {
    return {
      menuLabel: "ಖಾತೆ ಬದಲಿಸಿ / ಲಾಗಿನ್",
      shortLabel: "ಲಾಗಿನ್",
    };
  }
  return {
    menuLabel: "Switch Account / Login",
    shortLabel: "Login",
  };
}

export function getRouteGuardCopy(locale: Locale) {
  if (locale === "mr") {
    return {
      badge: "भूमिकेनुसार प्रवेश",
      title: "हा विभाग वेगळ्या भूमिकेसाठी आहे",
      subtitle:
        "तुमचे सध्याचे खाते गटाच्या ज्या कामासाठी आहे, तेथे सर्व साधने उपलब्ध आहेत.",
      currentRoleLabel: "सध्याची भूमिका:",
      allowedRolesLabel: "कोणासाठी उपलब्ध:",
      requestedScreenLabel: "विनंती केलेले पान:",
      workspaceCta: "माझ्या कामाच्या जागेवर जा",
      switchRoleCta: "भूमिका बदला",
    };
  }
  if (locale === "hi") {
    return {
      badge: "भूमिका-आधारित पहुँच",
      title: "यह स्क्रीन किसी अन्य भूमिका के लिए है",
      subtitle:
        "आपकी वर्तमान भूमिका से जुड़े सभी कार्य और उपकरण आपके कार्यक्षेत्र में उपलब्ध हैं।",
      currentRoleLabel: "वर्तमान भूमिका:",
      allowedRolesLabel: "इन भूमिकाओं के लिए उपलब्ध:",
      requestedScreenLabel: "खोली गई स्क्रीन:",
      workspaceCta: "अपने कार्यक्षेत्र में जाएं",
      switchRoleCta: "भूमिका बदलें",
    };
  }
  if (locale === "kn") {
    return {
      badge: "ಪಾತ್ರ-ಆಧಾರಿತ ಪ್ರವೇಶ",
      title: "ಈ ಪರದೆಯು ಬೇರೆ ಪಾತ್ರಕ್ಕೆ ಸೇರಿದೆ",
      subtitle:
        "ಒಂದೇ ಲೈವ್ ಗುಂಪಿನ ಮಾಹಿತಿಯನ್ನು ಹಂಚಿಕೊಳ್ಳುತ್ತಲೇ, ನಿಮ್ಮ ಸಕ್ರಿಯ ಪಾತ್ರವು ತನ್ನ ದೈನಂದಿನ ಕಾರ್ಯಕ್ಷೇತ್ರದ ಮೇಲೆ ಕೇಂದ್ರೀಕೃತವಾಗಿರುತ್ತದೆ.",
      currentRoleLabel: "ಪ್ರಸ್ತುತ ಪಾತ್ರ:",
      allowedRolesLabel: "ಇವರಿಗೆ ಲಭ್ಯವಿದೆ:",
      requestedScreenLabel: "ಕೋರಿದ ಪರದೆ:",
      workspaceCta: "ನನ್ನ ಕಾರ್ಯಕ್ಷೇತ್ರಕ್ಕೆ ಹೋಗಿ",
      switchRoleCta: "ಪಾತ್ರ ಬದಲಿಸಿ",
    };
  }
  return {
    badge: "Role-Scoped Access",
    title: "This screen belongs to another role",
    subtitle:
      "Your active role stays focused on its own daily workspace while sharing the same live group data.",
    currentRoleLabel: "Current role:",
    allowedRolesLabel: "Accessible to:",
    requestedScreenLabel: "Requested screen:",
    workspaceCta: "Go to my workspace",
    switchRoleCta: "Switch Role",
  };
}

export interface RoleLoginCardCopy {
  title: string;
  subtitle: string;
  roleLabelFull: string;
  description: string;
  cta: string;
  workspaceBadge: string;
}

export function getLoginHeaderTagline(locale: Locale): string {
  if (locale === "mr") {
    return "महिला बचत गटांसाठी एकत्रित कार्यक्षेत्र";
  }
  if (locale === "hi") {
    return "महिला स्वयं सहायता समूहों के लिए साझा कार्यक्षेत्र";
  }
  if (locale === "kn") {
    return "ಮಹಿಳಾ ಸ್ವಸಹಾಯ ಗುಂಪುಗಳಿಗಾಗಿ ಹಂಚಿಕೆಯ ಕಾರ್ಯಕ್ಷೇತ್ರ";
  }
  return "A Workspace for Women’s Self-Help Groups";
}

export function getLoginPageCopy(locale: Locale) {
  if (locale === "mr") {
    return {
      workspaceHeaderTagline: "महिला बचत गटांसाठी एकत्रित कार्यक्षेत्र",
      heroLine1: "एकत्र काम करू,",
      heroLine2: "प्रगती साधू आणि",
      heroLine3Prefix: "कमाऊ ",
      heroHighlight: "योग्य मोबदला.",
      heroSubtitle:
        "ऑर्डर्सचे नियोजन करा, कामाचे वाटप करा, गुणवत्ता राखा आणि पारदर्शक मोबदला मिळवा — सर्व काही एकाच ठिकाणी.",
      pillars: [
        { id: "orders", label: "ऑर्डर्स" },
        { id: "distribution", label: "काम वाटप" },
        { id: "quality", label: "गुणवत्ता तपासणी" },
        { id: "payouts", label: "मोबदला" },
      ],
      illustrationAlt:
        "तीन बचत गट महिला लॅपटॉपसमोर ऑर्डर, कापड, मसाल्याच्या बरण्या आणि हस्तकलेच्या टोपलीसोबत काम करताना",
      welcomePrefix: "स्वागत आहे",
      welcomeBrand: "उन्नती",
      welcomeSubtitle: "तुमच्या गट कार्यक्षेत्रात पुढे जा",
      demoModeBadge: "डेमो मोड · थेट नमुना माहिती",
      selectRoleLabel: "तुमची भूमिका निवडा",
      mobileLabel: "मोबाईल नंबर",
      mobileOptionalHint: "डेमोसाठी ऐच्छिक",
      mobileRequiredHint: "SMS OTP साठी आवश्यक",
      mobileOtpHelper:
        "१-क्लिक डेमो प्रवेशासाठी रिकामा ठेवा, किंवा SMS OTP तपासणीसाठी १०-अंकी नंबर टाका.",
      invalidMobileError:
        "कृपया वैध १०-अंकी मोबाईल नंबर टाका (किंवा रिकामा ठेवा).",
      mobileRequiredLiveError:
        "SMS OTP द्वारे प्रवेशासाठी कृपया तुमचा १०-अंकी मोबाईल नंबर टाका.",
      mobilePlaceholder: "उदा. 9823011223 किंवा +91 9823011223",
      continueCta: "पुढे जा",
      continuingCta: "कार्यक्षेत्र उघडत आहे...",
      sendOtpCta: "SMS द्वारे OTP पाठवा",
      sendingOtpCta: "OTP पाठवत आहे...",
      otpLabel: "६-अंकी SMS OTP टाका",
      otpPlaceholder: "६-अंकी OTP",
      verifyOtpCta: "OTP तपासा आणि प्रवेश करा",
      verifyingOtpCta: "तपासत आहे...",
      resendOtpCta: "पुन्हा OTP पाठवा",
      changeNumberCta: "नंबर बदला",
      otpSentNote: (masked: string) => `${masked} वर SMS द्वारे OTP पाठवला आहे.`,
      otpMockNote: (code: string) => `डेमो मोड SMS सिम्युलेशन · OTP: ${code}`,
      footerPrompt: "उन्नतीवर नवीन आहात?",
      footerAction: "तुमच्या गट प्रमुखांशी संपर्क साधा",
      footerHelpNote:
        "डेमो माहिती: येथे सर्व तीन भूमिका पासवर्डशिवाय तयार आहेत — वर कोणतीही भूमिका निवडा आणि 'पुढे जा' दाबा.",
      resetDemoCta: "डेमो डेटा रीसेट करा",
      resettingDemoCta: "डेमो डेटा रीसेट होत आहे...",
      resetDemoSuccess: "डेमो डेटा आणि टूर प्रगती पुन्हा स्वच्छ सुरुवातीच्या स्थितीत आणली आहे.",
      resetDemoError: "सध्या डेमो डेटा रीसेट करता आला नाही.",
      serverWakingNotice: "सर्व्हर सुरू होत आहे… (~२० सेकंद)",
      registerGroupToggle: "नवीन बचत गट नोंदवा",
      registerGroupTitle: "नवीन महिला बचत गट सुरू करा",
      registerGroupNameLabel: "बचत गटाचे नाव",
      registerLeaderNameLabel: "गट प्रमुखाचे नाव",
      registerLeaderMobileLabel: "प्रमुखाचा १०-अंकी मोबाईल नंबर",
      registerGroupCta: "नवीन गट तयार करा",
      registeringGroupCta: "गट तयार होत आहे...",
      eyebrow: "सामायिक गट कार्यक्षेत्र • डेमो प्रवेश",
      pageTitle: "उन्नती डेमो लॉगिन",
      pageSubtitle:
        "एकाच थेट बचत गट ऑर्डरवर काम पाहण्यासाठी कोणतीही भूमिका निवडा. सर्व खाती काल्पनिक डेमो लॉगिन आहेत — पासवर्डची गरज नाही.",
      demoDisclaimerBadge: "काल्पनिक डेमो लॉगिन • पासवर्ड लागत नाही",
      activeBadge: "सध्या निवडलेली",
      sharedGroupNote: "सर्व भूमिका एकाच थेट बचत गटाचा डेटा वापरतात.",
      backHome: "मुख्यपृष्ठावर जा",
      offlineFallbackNote: "स्थानिक डेमो खाती वापरली आहेत.",
      roleCards: {
        leader: {
          title: "प्रमुख",
          subtitle: "गट समन्वयक",
          roleLabelFull: "प्रमुख (गट समन्वयक)",
          description:
            "ऑर्डर्स, खर्च हिशोब, काम वाटप, प्रस्ताव आणि मोबदला सांभाळा",
          cta: "प्रमुख म्हणून पुढे जा",
          workspaceBadge: "ऑर्डर्स",
        },
        member: {
          title: "सदस्य",
          subtitle: "बचत गट उत्पादक",
          roleLabelFull: "सदस्य (बचत गट उत्पादक)",
          description:
            "तुमचे काम नोंदवा, प्रगती पहा आणि तुमची कमाई तपासा",
          cta: "सदस्य म्हणून पुढे जा",
          workspaceBadge: "कामाची नोंद",
        },
        checker: {
          title: "गुणवत्ता तपासणीस",
          subtitle: "पाठवण्यापूर्वी तपासणी",
          roleLabelFull: "गुणवत्ता तपासणीस (तपासणी प्रमुख)",
          description:
            "तयार वस्तू तपासा, गुणवत्ता ग्रेड द्या आणि पाठवण्याची तयारी पक्की करा",
          cta: "तपासणीस म्हणून पुढे जा",
          workspaceBadge: "गुणवत्ता",
        },
      } as Record<CanonicalRole, RoleLoginCardCopy>,
    };
  }
  if (locale === "hi") {
    return {
      workspaceHeaderTagline: "महिला स्वयं सहायता समूहों के लिए साझा कार्यक्षेत्र",
      heroLine1: "साथ मिलकर काम करें,",
      heroLine2: "आगे बढ़ें और",
      heroLine3Prefix: "पाएं ",
      heroHighlight: "उचित कमाई.",
      heroSubtitle:
        "ऑर्डर की योजना बनाएं, काम व्यवस्थित करें, गुणवत्ता सुनिश्चित करें और पारदर्शी भुगतान पाएं — सब कुछ एक ही स्थान पर।",
      pillars: [
        { id: "orders", label: "ऑर्डर" },
        { id: "distribution", label: "कार्य बंटवारा" },
        { id: "quality", label: "गुणवत्ता जांच" },
        { id: "payouts", label: "भुगतान" },
      ],
      illustrationAlt:
        "लैपटॉप के सामने फोल्ड किए कपड़े, अचार जार और बुनी हुई टोकरी के साथ काम करती तीन स्वयं सहायता समूह की महिलाएं",
      welcomePrefix: "आपका स्वागत है",
      welcomeBrand: "उन्नति",
      welcomeSubtitle: "अपने समूह कार्यक्षेत्र में आगे बढ़ें",
      demoModeBadge: "डेमो मोड · लाइव नमूना डेटा",
      selectRoleLabel: "अपनी भूमिका चुनें",
      mobileLabel: "मोबाइल नंबर",
      mobileOptionalHint: "डेमो में वैकल्पिक",
      mobileRequiredHint: "SMS OTP के लिए आवश्यक",
      mobileOtpHelper:
        "1-क्लिक डेमो प्रवेश के लिए खाली छोड़ें, या SMS OTP जांच के लिए 10-अंकों का नंबर दर्ज करें।",
      mobilePlaceholder: "जैसे 9823011223 या +91 9823011223",
      invalidMobileError:
        "कृपया सही 10-अंकों का मोबाइल नंबर दर्ज करें (या खाली छोड़ दें)।",
      mobileRequiredLiveError:
        "SMS OTP से लॉगिन करने के लिए कृपया अपना 10-अंकों का मोबाइल नंबर दर्ज करें।",
      continueCta: "जारी रखें",
      continuingCta: "कार्यक्षेत्र खुल रहा है...",
      sendOtpCta: "SMS से OTP भेजें",
      sendingOtpCta: "OTP भेजा जा रहा है...",
      otpLabel: "6-अंकीय SMS OTP दर्ज करें",
      otpPlaceholder: "6-अंकीय OTP",
      verifyOtpCta: "OTP सत्यापित करें और लॉगिन करें",
      verifyingOtpCta: "सत्यापित हो रहा है...",
      resendOtpCta: "OTP फिर से भेजें",
      changeNumberCta: "नंबर बदलें",
      otpSentNote: (masked: string) => `${masked} पर SMS द्वारा OTP भेजा गया है।`,
      otpMockNote: (code: string) => `डेमो मोड SMS सिमुलेशन · OTP: ${code}`,
      footerPrompt: "उन्नति पर नए हैं?",
      footerAction: "अपने समूह प्रमुख से संपर्क करें",
      footerHelpNote:
        "डेमो नोट: डेमो मोड में सभी तीन भूमिकाएं बिना पासवर्ड के उपलब्ध हैं — कोई भी भूमिका चुनें और जारी रखें।",
      resetDemoCta: "डेमो डेटा रीसेट करें",
      resettingDemoCta: "डेमो डेटा रीसेट हो रहा है...",
      resetDemoSuccess: "डेमो डेटा और टूर प्रगति फिर से साफ शुरुआती स्थिति में आ गई है।",
      resetDemoError: "अभी डेमो डेटा रीसेट नहीं हो सका।",
      serverWakingNotice: "वर्कस्पेस सर्वर शुरू हो रहा है… (~20 सेकंड)",
      registerGroupToggle: "नया समूह पंजीकृत करें",
      registerGroupTitle: "नया स्वयं सहायता समूह शुरू करें",
      registerGroupNameLabel: "स्वयं सहायता समूह का नाम",
      registerLeaderNameLabel: "समूह प्रमुख का नाम",
      registerLeaderMobileLabel: "प्रमुख का 10-अंकीय मोबाइल नंबर",
      registerGroupCta: "नया समूह बनाएं",
      registeringGroupCta: "समूह बन रहा है...",
      eyebrow: "साझा समूह कार्यक्षेत्र • डेमो प्रवेश",
      pageTitle: "उन्नति डेमो लॉगिन",
      pageSubtitle:
        "एक ही लाइव स्वयं सहायता समूह ऑर्डर डेटा देखने के लिए अपनी भूमिका चुनें। सभी खाते काल्पनिक डेमो लॉगिन हैं — पासवर्ड की आवश्यकता नहीं है।",
      demoDisclaimerBadge: "काल्पनिक डेमो लॉगिन • पासवर्ड जरूरी नहीं",
      activeBadge: "सक्रिय भूमिका",
      sharedGroupNote: "तीनों भूमिकाएं एक ही लाइव समूह डेटा साझा करती हैं।",
      backHome: "होम पेज पर लौटें",
      offlineFallbackNote: "ऑफलाइन डेमो खातों की सूची उपयोग की जा रही है।",
      roleCards: {
        leader: {
          title: "प्रमुख",
          subtitle: "समूह समन्वयक",
          roleLabelFull: "प्रमुख (समूह समन्वयक)",
          description:
            "ऑर्डर, लागत, कार्य बंटवारा, प्रस्ताव और भुगतान की देखरेख करें",
          cta: "प्रमुख के रूप में जारी रखें",
          workspaceBadge: "ऑर्डर",
        },
        member: {
          title: "सदस्य",
          subtitle: "समूह उत्पादक",
          roleLabelFull: "सदस्य (समूह उत्पादक)",
          description:
            "अपना काम दर्ज करें, प्रगति देखें और अपनी कमाई जांचें",
          cta: "सदस्य के रूप में जारी रखें",
          workspaceBadge: "कार्य लॉग",
        },
        checker: {
          title: "गुणवत्ता निरीक्षक",
          subtitle: "डिस्पैच-पूर्व जांच",
          roleLabelFull: "गुणवत्ता निरीक्षक (डिस्पैच जांच)",
          description:
            "तैयार उत्पादों की जांच करें, गुणवत्ता ग्रेड दें और डिस्पैच तैयारी पक्की करें",
          cta: "निरीक्षक के रूप में जारी रखें",
          workspaceBadge: "गुणवत्ता",
        },
      } as Record<CanonicalRole, RoleLoginCardCopy>,
    };
  }
  if (locale === "kn") {
    return {
      workspaceHeaderTagline: "ಮಹಿಳಾ ಸ್ವಸಹಾಯ ಗುಂಪುಗಳಿಗಾಗಿ ಹಂಚಿಕೆಯ ಕಾರ್ಯಕ್ಷೇತ್ರ",
      heroLine1: "ಒಟ್ಟಾಗಿ ನಾವು",
      heroLine2: "ಕೆಲಸ ಮಾಡೋಣ, ಬೆಳೆಯೋಣ",
      heroLine3Prefix: "ಮತ್ತು ಗಳಿಸೋಣ ",
      heroHighlight: "ನ್ಯಾಯಯುತ ಆದಾಯ.",
      heroSubtitle:
        "ಆರ್ಡರ್‌ಗಳನ್ನು ಯೋಜಿಸಿ, ಕೆಲಸವನ್ನು ವ್ಯವಸ್ಥಿತಗೊಳಿಸಿ, ಗುಣಮಟ್ಟವನ್ನು ಖಚಿತಪಡಿಸಿ ಮತ್ತು ಪಾರದರ್ಶಕ ಪಾವತಿ ಪಡೆಯಿರಿ — ಎಲ್ಲವೂ ಒಂದೇ ಸ್ಥಳದಲ್ಲಿ.",
      pillars: [
        { id: "orders", label: "ಆರ್ಡರ್‌ಗಳು" },
        { id: "distribution", label: "ಕೆಲಸದ ಹಂಚಿಕೆ" },
        { id: "quality", label: "ಗುಣಮಟ್ಟ ತಪಾಸಣೆ" },
        { id: "payouts", label: "ಪಾವತಿಗಳು" },
      ],
      illustrationAlt:
        "ಮಡಚಿದ ಕೈಮಗ್ಗದ ಬಟ್ಟೆಗಳು, ಗಾಜಿನ ಮಸಾಲೆ ಜಾರ್‌ಗಳು ಮತ್ತು ಹೆಣೆದ ಬುಟ್ಟಿಯೊಂದಿಗೆ ಲ್ಯಾಪ್‌ಟಾಪ್ ಸುತ್ತಲೂ ಕೆಲಸ ಮಾಡುತ್ತಿರುವ ಮೂವರು ಸ್ವಸಹಾಯ ಗುಂಪಿನ ಮಹಿಳೆಯರು",
      welcomePrefix: "ಸ್ವಾಗತ",
      welcomeBrand: "ಉನ್ನತಿ",
      welcomeSubtitle: "ನಿಮ್ಮ ಗುಂಪಿನ ಕಾರ್ಯಕ್ಷೇತ್ರಕ್ಕೆ ಮುಂದುವರಿಯಿರಿ",
      demoModeBadge: "ಡೆಮೊ ಮೋಡ್ · ಲೈವ್ ಮಾದರಿ ಡೇಟಾ",
      selectRoleLabel: "ನಿಮ್ಮ ಪಾತ್ರವನ್ನು ಆಯ್ಕೆಮಾಡಿ",
      mobileLabel: "ಮೊಬೈಲ್ ಸಂಖ್ಯೆ",
      mobileOptionalHint: "ಡೆಮೊದಲ್ಲಿ ಐಚ್ಛಿಕ",
      mobileRequiredHint: "SMS OTP ಗಾಗಿ ಅಗತ್ಯ",
      mobileOtpHelper:
        "ತಕ್ಷಣದ 1-ಕ್ಲಿಕ್ ಡೆಮೊ ಪ್ರವೇಶಕ್ಕಾಗಿ ಖಾಲಿ ಬಿಡಿ, ಅಥವಾ SMS OTP ಪರಿಶೀಲನೆಯನ್ನು ಪರೀಕ್ಷಿಸಲು 10-ಅಂಕಿಯ ಮೊಬೈಲ್ ಸಂಖ್ಯೆಯನ್ನು ನಮೂದಿಸಿ.",
      mobilePlaceholder: "ಉದಾ. 9823011223 ಅಥವಾ +91 9823011223",
      invalidMobileError:
        "ದಯವಿಟ್ಟು ಮಾನ್ಯವಾದ 10-ಅಂಕಿಯ ಭಾರತೀಯ ಮೊಬೈಲ್ ಸಂಖ್ಯೆಯನ್ನು ನಮೂದಿಸಿ (ಅಥವಾ ಖಾಲಿ ಬಿಡಿ).",
      mobileRequiredLiveError:
        "SMS OTP ಮೂಲಕ ಸೈನ್ ಇನ್ ಮಾಡಲು ದಯವಿಟ್ಟು ನಿಮ್ಮ 10-ಅಂಕಿಯ ಭಾರತೀಯ ಮೊಬೈಲ್ ಸಂಖ್ಯೆಯನ್ನು ನಮೂದಿಸಿ.",
      continueCta: "ಮುಂದುವರಿಸಿ",
      continuingCta: "ಕಾರ್ಯಕ್ಷೇತ್ರ ತೆರೆಯುತ್ತಿದೆ...",
      sendOtpCta: "SMS OTP ಕಳುಹಿಸಿ",
      sendingOtpCta: "OTP ಕಳುಹಿಸಲಾಗುತ್ತಿದೆ...",
      otpLabel: "6-ಅಂಕಿಯ SMS OTP ನಮೂದಿಸಿ",
      otpPlaceholder: "6-ಅಂಕಿಯ OTP",
      verifyOtpCta: "OTP ಪರಿಶೀಲಿಸಿ ಮತ್ತು ಮುಂದುವರಿಸಿ",
      verifyingOtpCta: "OTP ಪರಿಶೀಲಿಸಲಾಗುತ್ತಿದೆ...",
      resendOtpCta: "OTP ಮರುಕಳುಹಿಸಿ",
      changeNumberCta: "ಸಂಖ್ಯೆ ಬದಲಿಸಿ",
      otpSentNote: (masked: string) => `${masked} ಗೆ SMS OTP ಕಳುಹಿಸಲಾಗಿದೆ.`,
      otpMockNote: (code: string) => `ಡೆಮೊ ಮೋಡ್ SMS ಸಿಮ್ಯುಲೇಶನ್ · OTP: ${code}`,
      footerPrompt: "ಉನ್ನತಿಗೆ ಹೊಸಬರೇ?",
      footerAction: "ನಿಮ್ಮ ಗುಂಪಿನ ನಾಯಕರನ್ನು ಸಂಪರ್ಕಿಸಿ",
      footerHelpNote:
        "ಡೆಮೊ ಸೂಚನೆ: ಎಲ್ಲಾ ಮೂರು ಕಾಲ್ಪನಿಕ ಡೆಮೊ ಖಾತೆಗಳು ಪಾಸ್‌ವರ್ಡ್ ಇಲ್ಲದೆ ತಕ್ಷಣ ತೆರೆಯುತ್ತವೆ — ಮೇಲೆ ಯಾವುದೇ ಪಾತ್ರವನ್ನು ಆರಿಸಿ ಮುಂದುವರಿಸಿ ಒತ್ತಿರಿ.",
      resetDemoCta: "ಡೆಮೋ ಡೇಟಾ ಮರುಹೊಂದಿಸಿ",
      resettingDemoCta: "ಡೆಮೋ ಡೇಟಾ ಮರುಹೊಂದಿಸಲಾಗುತ್ತಿದೆ...",
      resetDemoSuccess: "ಡೆಮೋ ಡೇಟಾ ಮತ್ತು ಪ್ರವಾಸ ಪ್ರಗತಿಯನ್ನು ಶುದ್ಧ ಆರಂಭಿಕ ಸ್ಥಿತಿಗೆ ಮರುಸ್ಥಾಪಿಸಲಾಗಿದೆ.",
      resetDemoError: "ಈಗ ಡೆಮೋ ಡೇಟಾವನ್ನು ಮರುಹೊಂದಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.",
      serverWakingNotice: "ಕಾರ್ಯಕ್ಷೇತ್ರ ಸರ್ವರ್ ಪ್ರಾರಂಭವಾಗುತ್ತಿದೆ… (~20 ಸೆಕೆಂಡು)",
      registerGroupToggle: "ಹೊಸ SHG ಗುಂಪನ್ನು ನೋಂದಾಯಿಸಿ",
      registerGroupTitle: "ಹೊಸ SHG ಕಾರ್ಯಕ್ಷೇತ್ರವನ್ನು ರಚಿಸಿ",
      registerGroupNameLabel: "SHG ಗುಂಪಿನ ಹೆಸರು",
      registerLeaderNameLabel: "ನಾಯಕರ ಹೆಸರು",
      registerLeaderMobileLabel: "ನಾಯಕರ 10-ಅಂಕಿಯ ಮೊಬೈಲ್ ಸಂಖ್ಯೆ",
      registerGroupCta: "SHG ರಚಿಸಿ ಮತ್ತು ಮುಂದುವರಿಸಿ",
      registeringGroupCta: "ಗುಂಪನ್ನು ರಚಿಸಲಾಗುತ್ತಿದೆ...",
      eyebrow: "ಹಂಚಿಕೆಯ SHG ಕಾರ್ಯಕ್ಷೇತ್ರ • ಡೆಮೊ ಸೈನ್-ಇನ್",
      pageTitle: "ಉನ್ನತಿ ಡೆಮೊ ಲಾಗಿನ್",
      pageSubtitle:
        "ಆ ಪಾತ್ರದ ಕೇಂದ್ರೀಕೃತ ಕಾರ್ಯಕ್ಷೇತ್ರದ ಮೂಲಕ ಅದೇ ಲೈವ್ ಗುಂಪಿನ ಡೇಟಾವನ್ನು ಅನ್ವೇಷಿಸಲು ಒಂದು ಕ್ಲಿಕ್‌ನಲ್ಲಿ ಪಾತ್ರವನ್ನು ಆಯ್ಕೆಮಾಡಿ. ಇವು ಕಾಲ್ಪನಿಕ ಡೆಮೊ ಖಾತೆಗಳು — ನಿಜವಾದ ಪಾಸ್‌ವರ್ಡ್ ಅಗತ್ಯವಿಲ್ಲ.",
      demoDisclaimerBadge: "ಕಾಲ್ಪನಿಕ ಡೆಮೊ ಲಾಗಿನ್‌ಗಳು • ಪಾಸ್‌ವರ್ಡ್ ಅಗತ್ಯವಿಲ್ಲ",
      activeBadge: "ಸಕ್ರಿಯ",
      sharedGroupNote:
        "ಎಲ್ಲಾ ಮೂರು ಪಾತ್ರಗಳು ಒಂದೇ ಲೈವ್ SHG ಆರ್ಡರ್, ಪ್ರಸ್ತಾವನೆ, ಕೆಲಸದ ಲಾಗ್ ಮತ್ತು ಪಾವತಿ ದಾಖಲೆಗಳನ್ನು ಹಂಚಿಕೊಳ್ಳುತ್ತವೆ.",
      backHome: "ಮುಖಪುಟ ಅವಲೋಕನ ನೋಡಿ",
      offlineFallbackNote: "ಅಂತರ್ನಿರ್ಮಿತ ಆಫ್‌ಲೈನ್ ಡೆಮೊ ಖಾತೆಗಳನ್ನು ಬಳಸಲಾಗುತ್ತಿದೆ.",
      roleCards: {
        leader: {
          title: "ನಾಯಕಿ",
          subtitle: "ಗುಂಪಿನ ಸಂಯೋಜಕಿ",
          roleLabelFull: "ನಾಯಕಿ (ಗುಂಪಿನ ಸಂಯೋಜಕಿ)",
          description:
            "ಆರ್ಡರ್‌ಗಳು, ವೆಚ್ಚ ಲೆಕ್ಕಾಚಾರ, ಕೆಲಸದ ಹಂಚಿಕೆ, ಪ್ರಸ್ತಾವನೆಗಳು ಮತ್ತು ಪಾವತಿಗಳನ್ನು ನಿರ್ವಹಿಸಿ",
          cta: "ನಾಯಕಿಯಾಗಿ ಮುಂದುವರಿಸಿ",
          workspaceBadge: "ಆರ್ಡರ್‌ಗಳು",
        },
        member: {
          title: "ಸದಸ್ಯೆ",
          subtitle: "SHG ಕೊಡುಗೆದಾರರು",
          roleLabelFull: "ಸದಸ್ಯೆ (SHG ಕೊಡುಗೆದಾರರು)",
          description:
            "ನಿಮ್ಮ ಕೆಲಸವನ್ನು ದಾಖಲಿಸಿ, ಪ್ರಗತಿಯನ್ನು ಟ್ರ್ಯಾಕ್ ಮಾಡಿ ಮತ್ತು ನಿಮ್ಮ ಗಳಿಕೆಯನ್ನು ನೋಡಿ",
          cta: "ಸದಸ್ಯೆಯಾಗಿ ಮುಂದುವರಿಸಿ",
          workspaceBadge: "ಕೆಲಸದ ಲಾಗ್",
        },
        checker: {
          title: "ಗುಣಮಟ್ಟ ತಪಾಸಕಿ",
          subtitle: "ರವಾನೆ-ಪೂರ್ವ ತಪಾಸಕಿ",
          roleLabelFull: "ಗುಣಮಟ್ಟ ತಪಾಸಕಿ (ರವಾನೆ-ಪೂರ್ವ ತಪಾಸಕಿ)",
          description:
            "ಸಿದ್ಧ ಉತ್ಪನ್ನಗಳನ್ನು ಪರಿಶೀಲಿಸಿ, ಗುಣಮಟ್ಟ ಶ್ರೇಣಿ ನೀಡಿ ಮತ್ತು ರವಾನೆ ಸಿದ್ಧತೆಯನ್ನು ದೃಢೀಕರಿಸಿ",
          cta: "ಗುಣಮಟ್ಟ ತಪಾಸಕಿಯಾಗಿ ಮುಂದುವರಿಸಿ",
          workspaceBadge: "ಗುಣಮಟ್ಟ",
        },
      } as Record<CanonicalRole, RoleLoginCardCopy>,
    };
  }
  return {
    workspaceHeaderTagline: "A Workspace for Women’s Self-Help Groups",
    heroLine1: "Together We",
    heroLine2: "Work, Grow",
    heroLine3Prefix: "and Earn ",
    heroHighlight: "Fairly.",
    heroSubtitle:
      "Plan orders, organise work, ensure quality and get transparent payouts — all in one place.",
    pillars: [
      { id: "orders", label: "Orders" },
      { id: "distribution", label: "Work Distribution" },
      { id: "quality", label: "Quality Check" },
      { id: "payouts", label: "Payouts" },
    ],
    illustrationAlt:
      "Three Self-Help Group women collaborating around a laptop with folded handloom textiles, glass spice jars, and a woven basket",
    welcomePrefix: "Welcome to",
    welcomeBrand: "UNNATI",
    welcomeSubtitle: "Continue to your group workspace",
    demoModeBadge: "Demo Mode · Live Sample Data",
    selectRoleLabel: "Select your role",
    mobileLabel: "Mobile Number",
    mobileOptionalHint: "Optional in demo",
    mobileRequiredHint: "Required for SMS OTP",
    mobileOtpHelper:
      "Leave blank for instant 1-click demo access, or enter a 10-digit mobile number to test SMS OTP verification.",
    mobilePlaceholder: "e.g. 9823011223 or +91 9823011223",
    invalidMobileError:
      "Please enter a valid 10-digit Indian mobile number (or leave it blank).",
    mobileRequiredLiveError:
      "Please enter your 10-digit Indian mobile number to sign in via SMS OTP.",
    continueCta: "Continue",
    continuingCta: "Opening workspace...",
    sendOtpCta: "Send SMS OTP",
    sendingOtpCta: "Sending OTP...",
    otpLabel: "Enter 6-digit SMS OTP",
    otpPlaceholder: "6-digit OTP",
    verifyOtpCta: "Verify OTP & Continue",
    verifyingOtpCta: "Verifying OTP...",
    resendOtpCta: "Resend OTP",
    changeNumberCta: "Change number",
    otpSentNote: (masked: string) => `SMS OTP sent to ${masked}.`,
    otpMockNote: (code: string) => `Demo mode SMS simulation · OTP: ${code}`,
    footerPrompt: "New to UNNATI?",
    footerAction: "Contact your group leader",
    footerHelpNote:
      "Demo note: All three fictional demo accounts open immediately without a password — pick any role above and press Continue.",
    resetDemoCta: "Reset Demo Data",
    resettingDemoCta: "Resetting Demo Data...",
    resetDemoSuccess: "Demo data and tour progress restored to a clean starting state.",
    resetDemoError: "Could not reset demo data right now.",
    serverWakingNotice: "Waking up workspace server… (~20s)",
    registerGroupToggle: "Register a new SHG group",
    registerGroupTitle: "Create a New SHG Workspace",
    registerGroupNameLabel: "SHG Group Name",
    registerLeaderNameLabel: "Leader Name",
    registerLeaderMobileLabel: "Leader 10-digit Mobile Number",
    registerGroupCta: "Create SHG & Continue",
    registeringGroupCta: "Creating group...",
    eyebrow: "Shared SHG Workspace • Demo Sign-In",
    pageTitle: "UNNATI Demo Login",
    pageSubtitle:
      "Choose a role in one click to explore the same live group data through that role’s focused workspace. These are fictional demo accounts — no real password required.",
    demoDisclaimerBadge: "Fictional Demo Logins • No Password Required",
    activeBadge: "Active",
    sharedGroupNote:
      "All three roles share the same live SHG order, proposal, work-log, and payout records.",
    backHome: "Explore Home Overview",
    offlineFallbackNote: "Using built-in offline demo accounts.",
    roleCards: {
      leader: {
        title: "Leader",
        subtitle: "Group Coordinator",
        roleLabelFull: "Leader (Group Coordinator)",
        description:
          "Oversee orders, costing, divide work, proposals and payouts",
        cta: "Continue as Leader",
        workspaceBadge: "Orders",
      },
      member: {
        title: "Member",
        subtitle: "SHG Contributor",
        roleLabelFull: "Member (SHG Contributor)",
        description: "Log your work, track progress and view your earnings",
        cta: "Continue as Member",
        workspaceBadge: "Work Log",
      },
      checker: {
        title: "Quality Checker",
        subtitle: "Pre-Dispatch Inspector",
        roleLabelFull: "Quality Checker (Pre-Dispatch Inspector)",
        description:
          "Inspect finished products, grade quality and confirm dispatch readiness",
        cta: "Continue as Quality Checker",
        workspaceBadge: "Quality",
      },
    } as Record<CanonicalRole, RoleLoginCardCopy>,
  };
}
