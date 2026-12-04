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

export interface RoleNavigationResult {
  role: CanonicalRole;
  demoRole: DemoRole;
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
    ["/costing", "/allocation", "/approvals", "/evidence"]
  ),
  member: buildRoleDefinition(
    "member",
    "member",
    "/work-log",
    ["/", "/work-log", "/payouts", "/approvals"],
    ["/agents"]
  ),
  checker: buildRoleDefinition(
    "checker",
    "quality_checker",
    "/quality",
    ["/", "/quality", "/orders", "/agents"],
    ["/evidence"]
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

export function getSwitchAccountCopy(locale: Locale) {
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
  description: string;
  cta: string;
  workspaceBadge: string;
}

export function getLoginPageCopy(locale: Locale) {
  if (locale === "mr") {
    return {
      eyebrow: "सामायिक गट कार्यक्षेत्र • डेमो प्रवेश",
      pageTitle: "उन्नती डेमो लॉगिन",
      pageSubtitle:
        "एकाच थेट बचत गट ऑर्डरवर काम पाहण्यासाठी कोणतीही भूमिका निवडा. सर्व खाती काल्पनिक डेमो लॉगिन आहेत — पासवर्डची गरज नाही.",
      demoDisclaimerBadge: "फक्त डेमो खाती • पासवर्ड लागत नाही",
      activeBadge: "सध्या निवडलेली भूमिका",
      sharedGroupNote: "सर्व भूमिका एकाच थेट बचत गटाचा डेटा (Sahajeevan SHG) वापरतात.",
      backHome: "मुख्यपृष्ठावर जा",
      offlineFallbackNote: "डेमो खात्यांची स्थानिक यादी वापरत आहे.",
      roleCards: {
        leader: {
          title: "प्रमुख",
          subtitle: "गट समन्वयक",
          description:
            "थोक ऑर्डर्स, खर्च हिशोब, काम वाटप, प्रस्ताव आणि मोबदला मंजुरी सांभाळतात.",
          cta: "प्रमुख म्हणून पुढे जा",
          workspaceBadge: "ऑर्डर्स कार्यक्षेत्र",
        },
        member: {
          title: "सदस्य",
          subtitle: "बचत गट उत्पादक",
          description:
            "आवाज किंवा बटणांद्वारे काम नोंदवतात, मोबदल्याचे टप्पे पाहतात आणि YES 1 / NO 2 उत्तर देतात.",
          cta: "सदस्य म्हणून पुढे जा",
          workspaceBadge: "कामाची नोंद कार्यक्षेत्र",
        },
        checker: {
          title: "गुणवत्ता तपासणीस",
          subtitle: "पाठवण्यापूर्वी तपासणी",
          description:
            "तयार बॅच तपासतात, A / B / नकार ग्रेड देतात आणि माल पाठवण्याची तयारी तपासतात.",
          cta: "तपासणीस म्हणून पुढे जा",
          workspaceBadge: "गुणवत्ता कार्यक्षेत्र",
        },
      } as Record<CanonicalRole, RoleLoginCardCopy>,
    };
  }
  if (locale === "hi") {
    return {
      eyebrow: "साझा समूह कार्यक्षेत्र • डेमो प्रवेश",
      pageTitle: "उन्नति डेमो लॉगिन",
      pageSubtitle:
        "एक ही लाइव स्वयं सहायता समूह ऑर्डर डेटा देखने के लिए अपनी भूमिका चुनें। सभी खाते काल्पनिक डेमो लॉगिन हैं — पासवर्ड की आवश्यकता नहीं है।",
      demoDisclaimerBadge: "केवल डेमो खाते • पासवर्ड जरूरी नहीं",
      activeBadge: "वर्तमान में सक्रिय भूमिका",
      sharedGroupNote: "तीनों भूमिकाएं एक ही लाइव समूह डेटा (Sahajeevan SHG) साझा करती हैं।",
      backHome: "होम पेज पर लौटें",
      offlineFallbackNote: "ऑफलाइन डेमो खातों की सूची उपयोग की जा रही है।",
      roleCards: {
        leader: {
          title: "प्रमुख",
          subtitle: "समूह समन्वयक",
          description:
            "थोक ऑर्डर, लागत, कार्य बंटवारा, प्रस्ताव और भुगतान स्वीकृतियों का प्रबंधन करती हैं।",
          cta: "प्रमुख के रूप में जारी रखें",
          workspaceBadge: "ऑर्डर कार्यक्षेत्र",
        },
        member: {
          title: "सदस्य",
          subtitle: "समूह उत्पादक",
          description:
            "आवाज़ या कीपैड से काम दर्ज करती हैं, अपना भुगतान विवरण देखती हैं और YES 1 / NO 2 जवाब देती हैं।",
          cta: "सदस्य के रूप में जारी रखें",
          workspaceBadge: "कार्य लॉग कार्यक्षेत्र",
        },
        checker: {
          title: "गुणवत्ता निरीक्षक",
          subtitle: "डिस्पैच-पूर्व जांच",
          description:
            "बैच की जांच करती हैं, A / B / अस्वीकृत ग्रेड देती हैं और ऑर्डर की तैयारी ट्रैक करती हैं।",
          cta: "निरीक्षक के रूप में जारी रखें",
          workspaceBadge: "गुणवत्ता कार्यक्षेत्र",
        },
      } as Record<CanonicalRole, RoleLoginCardCopy>,
    };
  }
  return {
    eyebrow: "Shared SHG Workspace • Demo Sign-In",
    pageTitle: "UNNATI Demo Login",
    pageSubtitle:
      "Choose a role in one click to explore the same live group data through that role’s focused workspace. These are fictional demo accounts — no real password required.",
    demoDisclaimerBadge: "Fictional Demo Logins • No Password Required",
    activeBadge: "Currently Active",
    sharedGroupNote:
      "All three roles share the same live SHG order, proposal, work-log, and payout records.",
    backHome: "Explore Home Overview",
    offlineFallbackNote: "Using built-in offline demo accounts.",
    roleCards: {
      leader: {
        title: "Leader",
        subtitle: "Group Coordinator",
        description:
          "Manages orders, costing, allocation, proposals, and payout approvals.",
        cta: "Continue as Leader",
        workspaceBadge: "Opens Orders",
      },
      member: {
        title: "Member",
        subtitle: "SHG Contributor",
        description:
          "Logs work by voice or keypad, checks her payout stepper, and replies YES 1 / NO 2.",
        cta: "Continue as Member",
        workspaceBadge: "Opens Work Log",
      },
      checker: {
        title: "Quality Checker",
        subtitle: "Pre-Dispatch Inspector",
        description:
          "Inspects batches, grades A / B / Reject, and tracks order readiness.",
        cta: "Continue as Quality Checker",
        workspaceBadge: "Opens Quality",
      },
    } as Record<CanonicalRole, RoleLoginCardCopy>,
  };
}
