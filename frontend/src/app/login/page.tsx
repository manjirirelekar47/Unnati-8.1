"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { MotionConfig, motion, useReducedMotion } from "framer-motion";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Coins,
  Compass,
  HelpCircle,
  KeyRound,
  Loader2,
  Package,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  UserRound,
  Users,
} from "lucide-react";
import { cn } from "cn";
import {
  apiClient,
  getApiUrl,
  isOfflineOrTransientError,
  isValidIndianMobile10,
  normalizeIndianMobile,
  warmUpBackend,
} from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { usePageReadAloud } from "@/lib/read-aloud-context";
import { buildLoginReadAloudSummary } from "@/lib/read-aloud-summaries";
import { LoginSpotlightOverlay } from "@/components/tour/LoginSpotlightOverlay";
import { LOGIN_TOUR_HELP_COPY } from "@/lib/tour-data";
import { getInviteOnboardingCopy } from "@/lib/invite-onboarding-i18n";
import {
  getRoleSampleInviteCode,
  type LoginRoleSubMode,
  resolveSubModeForRoleSwitch,
  validateInviteCodeForRole,
} from "@/lib/invite-onboarding-i18n";
import { useIsClientHydrated } from "@/lib/persisted-store";
import {
  type CanonicalRole,
  getLoginPageCopy,
  normalizeRoleKey,
} from "@/lib/role-access";
import {
  AFTER_LOGIN_PROFILE_ROUTE,
  useRole,
} from "@/lib/role-context";

interface DemoAccountSummary {
  memberId: string;
  groupId: string;
  role: CanonicalRole;
  displayName: string;
  demoOnly: boolean;
}

const FALLBACK_ACCOUNTS: DemoAccountSummary[] = [
  {
    memberId: "22222222-2222-4222-8222-000000000001",
    groupId: "11111111-1111-4111-8111-000000000001",
    role: "leader",
    displayName: "Group Coordinator (Demo)",
    demoOnly: true,
  },
  {
    memberId: "22222222-2222-4222-8222-000000000002",
    groupId: "11111111-1111-4111-8111-000000000001",
    role: "member",
    displayName: "SHG Member (Demo)",
    demoOnly: true,
  },
  {
    memberId: "22222222-2222-4222-8222-000000000003",
    groupId: "11111111-1111-4111-8111-000000000001",
    role: "checker",
    displayName: "Quality Checker (Demo)",
    demoOnly: true,
  },
];

const ROLE_ORDER: CanonicalRole[] = ["leader", "member", "checker"];

const ROLE_ICONS: Record<
  CanonicalRole,
  React.ComponentType<{ className?: string }>
> = {
  leader: Users,
  member: UserRound,
  checker: ClipboardCheck,
};

const PILLAR_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  orders: Package,
  distribution: Users,
  quality: ShieldCheck,
  payouts: Coins,
};

const EASE_EDITORIAL = [0.22, 1, 0.36, 1] as const;

export default function DemoLoginPage() {
  const router = useRouter();
  const prefersReducedMotion = useReducedMotion();
  const { locale } = useI18n();
  const {
    role,
    isHydrated,
    loginWithRole,
    joinWithInviteSession,
    startCreatedLeaderSession,
  } = useRole();
  const copy = useMemo(() => getLoginPageCopy(locale), [locale]);
  const inviteCopy = useMemo(() => getInviteOnboardingCopy(locale), [locale]);
  const loginHelpCopy = LOGIN_TOUR_HELP_COPY[locale];

  const mounted = useIsClientHydrated();

  const [subMode, setSubMode] = useState<LoginRoleSubMode>("direct");
  const [inviteName, setInviteName] = useState("");
  const [invitePhone, setInvitePhone] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [isJoiningInvite, setIsJoiningInvite] = useState(false);

  const [shgGroupName, setShgGroupName] = useState("");
  const [shgLeaderName, setShgLeaderName] = useState("");
  const [shgPhone, setShgPhone] = useState("");
  const [createShgError, setCreateShgError] = useState<string | null>(null);
  const [isCreatingShg, setIsCreatingShg] = useState(false);
  const [pickedRole, setPickedRole] = useState<CanonicalRole | null>(null);
  const selectedRole: CanonicalRole =
    pickedRole ??
    (mounted && isHydrated ? normalizeRoleKey(role) : "leader");
  const effectiveSubMode: LoginRoleSubMode = resolveSubModeForRoleSwitch(
    selectedRole,
    selectedRole,
    subMode
  );
  const roleSampleInviteCode = getRoleSampleInviteCode(selectedRole);

  const loginReadAloudText = useMemo(
    () =>
      buildLoginReadAloudSummary({
        locale,
        selectedRole,
        subMode: effectiveSubMode,
      }),
    [effectiveSubMode, locale, selectedRole]
  );

  usePageReadAloud(loginReadAloudText);

  const mobileInputRef = useRef<HTMLInputElement>(null);
  const [mobileNumber, setMobileNumber] = useState("");
  const [otpChallengeId, setOtpChallengeId] = useState<string | null>(null);
  const [otpMaskedMobile, setOtpMaskedMobile] = useState<string>("");
  const [otpCode, setOtpCode] = useState("");
  const [otpDevHint, setOtpDevHint] = useState<string | null>(null);
  const [otpCooldown, setOtpCooldown] = useState(0);
  const [isSendingOtp, setIsSendingOtp] = useState(false);
  const [accounts, setAccounts] =
    useState<DemoAccountSummary[]>(FALLBACK_ACCOUNTS);
  const envMockRaw = process.env.NEXT_PUBLIC_MOCK_MODE?.trim().toLowerCase();
  const [isRedirecting, setIsRedirecting] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [isResetting, setIsResetting] = useState(false);
  const [resetStatus, setResetStatus] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);
  const [serverWaking, setServerWaking] = useState(false);
  const [showLeaderHelp, setShowLeaderHelp] = useState(false);
  const [isSpotlightActive, setIsSpotlightActive] = useState(false);

  const resetTransientSubmissionStates = useCallback(() => {
    setIsRedirecting(false);
    setIsSendingOtp(false);
    setIsCreatingShg(false);
    setIsJoiningInvite(false);
    setLoginError(null);
    setInviteError(null);
    setCreateShgError(null);
  }, []);

  const ensureDirectModeForTour = useCallback(() => {
    resetTransientSubmissionStates();
    setPickedRole("leader");
    setSubMode("direct");
  }, [resetTransientSubmissionStates]);

  const handleSelectRole = (nextRole: CanonicalRole) => {
    setPickedRole(nextRole);
    setSubMode((prev) => resolveSubModeForRoleSwitch(selectedRole, nextRole, prev));
    setOtpChallengeId(null);
    setOtpCode("");
    setOtpDevHint(null);
    setOtpCooldown(0);
    resetTransientSubmissionStates();
  };

  useEffect(() => {
    router.prefetch(AFTER_LOGIN_PROFILE_ROUTE);
  }, [router]);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();

    const loadAccounts = () => {
      apiClient
        .getDemoAccounts()
        .then((res) => {
          if (!active || !res) return;
          if (!res.accounts?.length) return;
          const normalized: DemoAccountSummary[] = res.accounts.map((acc) => ({
            memberId: acc.memberId,
            groupId: acc.groupId,
            role: normalizeRoleKey(acc.role),
            displayName: acc.displayName,
            demoOnly: acc.demoOnly,
          }));
          setAccounts(normalized);
        })
        .catch(() => {
          // Keep built-in offline demo accounts cleanly
        });
    };

    if (envMockRaw === "true") {
      loadAccounts();
      return () => {
        active = false;
      };
    }

    const wakeTimer = window.setTimeout(() => {
      if (active) setServerWaking(true);
    }, 2000);

    warmUpBackend({
      onWaking: () => {
        if (active) setServerWaking(true);
      },
      signal: controller.signal,
    })
      .then((health) => {
        if (!active) return;
        if (health) {
          loadAccounts();
        }
      })
      .catch(() => {
        // Keep built-in offline demo accounts cleanly
      })
      .finally(() => {
        window.clearTimeout(wakeTimer);
        if (active) setServerWaking(false);
      });

    return () => {
      active = false;
      window.clearTimeout(wakeTimer);
      controller.abort();
    };
  }, [envMockRaw]);

  const accountByRole = useMemo(() => {
    const map = new Map<CanonicalRole, DemoAccountSummary>();
    for (const acc of accounts) {
      if (!map.has(acc.role)) {
        map.set(acc.role, acc);
      }
    }
    return map;
  }, [accounts]);

  useEffect(() => {
    if (otpCooldown <= 0) return;
    const timer = setInterval(() => {
      setOtpCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [otpCooldown]);

  const getBackendOfflineMsg = (): string => {
    const apiUrl = getApiUrl();
    if (locale === "mr") {
      return `${apiUrl} येथील लोकल बॅकएंड सर्व्हर उपलब्ध नाही. थेट SMS OTP साठी uvicorn सुरू करा, किंवा १-क्लिक डेमो प्रवेशासाठी मोबाईल रिकामा ठेवा.`;
    }
    if (locale === "hi") {
      return `${apiUrl} पर लोकल बैकएंड सर्वर उपलब्ध नहीं है। लाइव SMS OTP के लिए uvicorn चालू करें, या 1-क्लिक डेमो लॉगिन के लिए मोबाइल खाली छोड़ें।`;
    }
    if (locale === "kn") {
      return `${apiUrl} ನಲ್ಲಿರುವ ಸ್ಥಳೀಯ ಬ್ಯಾಕೆಂಡ್ ಸರ್ವರ್ ತಲುಪಲು ಸಾಧ್ಯವಾಗುತ್ತಿಲ್ಲ. ಲೈವ್ SMS OTP ಪರಿಶೀಲಿಸಲು uvicorn ಪ್ರಾರಂಭಿಸಿ, ಅಥವಾ 1-ಕ್ಲಿಕ್ ಡೆಮೊ ಲಾಗಿನ್‌ಗಾಗಿ ಮೊಬೈಲ್ ಖಾಲಿ ಬಿಡಿ.`;
    }
    return `Cannot reach backend server at ${apiUrl}. Start uvicorn to verify live SMS OTP, or leave mobile blank for 1-click Demo Login.`;
  };

  const handleSendOtp = async (overrideRawMobile?: string) => {
    const rawValue =
      overrideRawMobile ?? mobileInputRef.current?.value ?? mobileNumber;
    const normalizedMobile = normalizeIndianMobile(rawValue);
    if (!normalizedMobile || isSendingOtp || isRedirecting) return;
    setLoginError(null);
    if (!isValidIndianMobile10(normalizedMobile)) {
      setLoginError(copy.invalidMobileError);
      mobileInputRef.current?.focus();
      return;
    }
    setIsSendingOtp(true);
    const matchedAccount = accountByRole.get(selectedRole);
    try {
      const res = await apiClient.sendLoginOtp({
        mobileNumber: normalizedMobile,
        role: selectedRole,
        memberId: matchedAccount?.memberId,
      });
      setOtpChallengeId(res.challengeId);
      setOtpMaskedMobile(res.maskedMobile);
      setOtpDevHint(res.devOtp ?? null);
      setOtpCooldown(res.cooldownSeconds || 30);
      setOtpCode("");
    } catch (err) {
      if (isOfflineOrTransientError(err)) {
        setLoginError(getBackendOfflineMsg());
      } else {
        const msg = err instanceof Error ? err.message : "";
        setLoginError(
          msg ||
            (locale === "mr"
              ? "SMS OTP पाठवता आला नाही. कृपया मोबाईल नंबर तपासा."
              : locale === "hi"
              ? "SMS OTP भेजा नहीं जा सका। कृपया मोबाइल नंबर जांचें।"
              : locale === "kn"
              ? "SMS OTP ಕಳುಹಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ದಯವಿಟ್ಟು ನಿಮ್ಮ ಮೊಬೈಲ್ ಸಂಖ್ಯೆಯನ್ನು ಪರಿಶೀಲಿಸಿ."
              : "Could not send SMS OTP. Please check your mobile number.")
        );
      }
    } finally {
      setIsSendingOtp(false);
    }
  };

  const handleContinue = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (isRedirecting || isSendingOtp) return;
    setLoginError(null);

    const rawValue = mobileInputRef.current?.value ?? mobileNumber;
    const normalizedMobile = normalizeIndianMobile(rawValue);
    if (rawValue !== mobileNumber) {
      setMobileNumber(rawValue);
    }

    if (rawValue.trim() && !isValidIndianMobile10(normalizedMobile)) {
      setLoginError(copy.invalidMobileError);
      mobileInputRef.current?.focus();
      return;
    }

    if (normalizedMobile && !otpChallengeId) {
      await handleSendOtp(normalizedMobile);
      return;
    }

    setIsRedirecting(true);
    const matchedAccount = accountByRole.get(selectedRole);
    try {
      const session =
        otpChallengeId
          ? await apiClient.verifyLoginOtp({
              challengeId: otpChallengeId,
              mobileNumber: normalizedMobile,
              otp: otpCode,
              role: selectedRole,
              memberId: matchedAccount?.memberId,
            })
          : await apiClient.createAuthSession({
              role: selectedRole,
              memberId: matchedAccount?.memberId,
            });
      loginWithRole(session.role, session.displayName);

      if (typeof window !== "undefined" && normalizedMobile) {
        try {
          window.localStorage.setItem("unnati_demo_mobile", normalizedMobile);
        } catch {
          // Ignore restricted storage errors
        }
      }

      router.push(AFTER_LOGIN_PROFILE_ROUTE);
    } catch (err) {
      if (isOfflineOrTransientError(err)) {
        setLoginError(getBackendOfflineMsg());
      } else {
        const msg = err instanceof Error ? err.message : "";
        setLoginError(
          msg ||
            (locale === "mr"
              ? "सध्या लॉगिन करता आले नाही. कृपया पुन्हा प्रयत्न करा."
              : locale === "hi"
              ? "अभी लॉगिन नहीं हो सका। कृपया पुनः प्रयास करें।"
              : locale === "kn"
              ? "ಈಗ ಸೈನ್ ಇನ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ದಯವಿಟ್ಟು ನಿಮ್ಮ ಮಾಹಿತಿಯನ್ನು ಪರಿಶೀಲಿಸಿ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ."
              : "Could not sign in right now. Please check your input and try again.")
        );
      }
    } finally {
      setIsRedirecting(false);
    }
  };

  const handleJoinInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isJoiningInvite) return;
    setInviteError(null);

    const trimmedName = inviteName.trim();
    const normalizedPhone = normalizeIndianMobile(invitePhone);
    const trimmedCode = inviteCode.trim().toUpperCase();

    if (!trimmedName) {
      setInviteError(inviteCopy.inviteForm.emptyNameError);
      return;
    }
    if (!normalizedPhone || !isValidIndianMobile10(normalizedPhone)) {
      setInviteError(inviteCopy.inviteForm.invalidPhoneError);
      return;
    }
    if (!trimmedCode) {
      setInviteError(inviteCopy.inviteForm.emptyCodeError);
      return;
    }

    const expectedInviteRole: "member" | "quality_checker" =
      selectedRole === "checker" ? "quality_checker" : "member";
    const mismatchMsg = validateInviteCodeForRole(
      selectedRole === "checker" ? "checker" : "member",
      trimmedCode,
      locale
    );
    if (mismatchMsg) {
      setInviteError(mismatchMsg);
      return;
    }

    setIsJoiningInvite(true);
    try {
      const res = await apiClient.joinWithInvite({
        invite_code: trimmedCode,
        member_name: trimmedName,
        phone: normalizedPhone,
        preferred_language: locale,
        expected_role: expectedInviteRole,
      });
      joinWithInviteSession({
        role: res.role,
        memberName: res.member_name,
        groupId: res.group_id,
        groupName: res.group_name,
        accessToken: res.accessToken,
      });
      router.push(AFTER_LOGIN_PROFILE_ROUTE);
    } catch (err) {
      setInviteError(
        err instanceof Error ? err.message : inviteCopy.inviteForm.joinFailedError
      );
    } finally {
      setIsJoiningInvite(false);
    }
  };

  const handleCreateShg = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isCreatingShg) return;
    setCreateShgError(null);

    const trimmedGroup = shgGroupName.trim();
    const trimmedLeader = shgLeaderName.trim();
    const normalizedPhone = normalizeIndianMobile(shgPhone);

    if (!trimmedGroup) {
      setCreateShgError(inviteCopy.createShgForm.emptyGroupError);
      return;
    }
    if (!trimmedLeader) {
      setCreateShgError(inviteCopy.createShgForm.emptyLeaderError);
      return;
    }
    if (!normalizedPhone || !isValidIndianMobile10(normalizedPhone)) {
      setCreateShgError(inviteCopy.createShgForm.invalidPhoneError);
      return;
    }

    setIsCreatingShg(true);
    try {
      const res = await apiClient.createShgGroup({
        group_name: trimmedGroup,
        leader_name: trimmedLeader,
        phone: normalizedPhone,
        preferred_language: locale,
      });
      startCreatedLeaderSession({
        leaderName: res.leader_name,
        groupId: res.group_id,
        groupName: res.group_name,
        accessToken: res.accessToken,
      });
      router.push(AFTER_LOGIN_PROFILE_ROUTE);
    } catch (err) {
      setCreateShgError(
        err instanceof Error ? err.message : inviteCopy.createShgForm.createFailedError
      );
    } finally {
      setIsCreatingShg(false);
    }
  };

  const handleResetDemo = async () => {
    if (isResetting || isRedirecting) return;
    setIsResetting(true);
    setResetStatus(null);
    try {
      await apiClient.resetDemoData({ role: selectedRole, locale });
      setMobileNumber("");
      setOtpChallengeId(null);
      setOtpCode("");
      setOtpDevHint(null);
      setOtpCooldown(0);
      const refreshed = await apiClient.getDemoAccounts().catch(() => null);
      if (refreshed?.accounts?.length) {
        setAccounts(
          refreshed.accounts.map((acc) => ({
            memberId: acc.memberId,
            groupId: acc.groupId,
            role: normalizeRoleKey(acc.role),
            displayName: acc.displayName,
            demoOnly: acc.demoOnly,
          }))
        );
      }
      setResetStatus({ kind: "success", text: copy.resetDemoSuccess });
      router.refresh();
    } catch {
      setResetStatus({ kind: "error", text: copy.resetDemoError });
    } finally {
      setIsResetting(false);
    }
  };

  const fadeUp = (delay = 0) =>
    prefersReducedMotion
      ? {}
      : {
          initial: { opacity: 0, y: 14 },
          animate: { opacity: 1, y: 0 },
          transition: { duration: 0.45, delay, ease: EASE_EDITORIAL },
        };

  return (
    <MotionConfig reducedMotion="user">
      {mounted && (
        <LoginSpotlightOverlay
          onEnsureDirectMode={ensureDirectModeForTour}
          onActiveChange={setIsSpotlightActive}
        />
      )}
      <section
        className={cn(
          "relative flex min-h-[calc(100vh-4.25rem)] flex-col justify-between overflow-x-clip bg-gradient-to-br from-[#FBF4EE] via-[#F7EAE1] to-[#F3DDD0]",
          isSpotlightActive ? "pb-64 md:pb-0" : "pb-20 sm:pb-6"
        )}
      >
        {/* Layered warm diagonal/wave backdrop matching editorial reference */}
        <svg
          viewBox="0 0 1440 340"
          preserveAspectRatio="none"
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-44 w-full sm:h-60"
        >
          <path
            d="M0,190 C280,105 560,255 920,185 C1150,140 1320,165 1440,195 L1440,340 L0,340 Z"
            fill="#F3DED1"
          />
          <path
            d="M0,290 C360,248 760,318 1180,275 C1310,262 1390,268 1440,278 L1440,340 L0,340 Z"
            fill="#FFFBF8"
            fillOpacity="0.68"
          />
        </svg>

        {/* Subtle botanical linework stem + corner leaves on bottom-left */}
        <svg
          viewBox="0 0 160 220"
          aria-hidden="true"
          className="unnati-ambient-float pointer-events-none absolute bottom-10 left-1 hidden h-40 w-28 text-[#BA8C7D]/50 xl:block"
          fill="none"
        >
          <path
            d="M42,210 C48,155 58,95 96,24"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          <path
            d="M54,158 C34,148 22,130 22,114 C40,118 54,132 54,158 Z"
            stroke="currentColor"
            strokeWidth="1.4"
          />
          <path
            d="M66,118 C88,108 106,96 112,76 C92,80 74,94 66,118 Z"
            stroke="currentColor"
            strokeWidth="1.4"
          />
          <path
            d="M78,76 C58,64 48,46 50,28 C66,34 78,52 78,76 Z"
            stroke="currentColor"
            strokeWidth="1.4"
          />
          <path
            d="M94,34 C112,28 128,18 134,6 C116,6 102,16 94,34 Z"
            stroke="currentColor"
            strokeWidth="1.4"
          />
        </svg>

        <svg
          viewBox="0 0 110 110"
          aria-hidden="true"
          className="pointer-events-none absolute bottom-0 left-0 hidden h-20 w-20 text-[#7E9258]/55 sm:block"
          fill="currentColor"
        >
          <path d="M-8,112 C6,80 28,58 58,48 C48,80 24,102 -8,112 Z" />
          <path
            d="M14,114 C32,94 56,82 86,82 C66,104 42,114 14,114 Z"
            fillOpacity="0.65"
          />
        </svg>

        <div className="relative z-10 mx-auto grid w-full max-w-7xl flex-1 items-start gap-6 px-4 pt-3 pb-4 sm:px-6 lg:grid-cols-[1.15fr_0.85fr] lg:gap-8 lg:px-8 lg:pt-5 lg:pb-0">
          {/* LEFT EDITORIAL COLUMN */}
          <div className="flex min-w-0 flex-col justify-between lg:sticky lg:top-6 lg:h-[calc(100vh-3rem)] lg:self-start lg:pt-2">
            <div className="relative z-20 max-w-[540px]">
              <motion.div {...fadeUp(0)} className="space-y-3">
                <h1 className="font-serif text-[2.1rem] leading-[1.06] font-bold tracking-tight text-ink-plum sm:text-5xl lg:text-[3.3rem]">
                  <span className="block">{copy.heroLine1}</span>
                  <span className="block">{copy.heroLine2}</span>
                  <span className="block">
                    <span>{copy.heroLine3Prefix}</span>
                    <span className="relative inline-block">
                      {copy.heroHighlight}
                      <svg
                        viewBox="0 0 210 18"
                        fill="none"
                        aria-hidden="true"
                        className="pointer-events-none absolute -bottom-1 left-0 h-2.5 w-full text-accent-terracotta sm:-bottom-1.5 sm:h-3"
                      >
                        <path
                          d="M3,11 C55,4 135,3 207,10"
                          stroke="currentColor"
                          strokeWidth="4.2"
                          strokeLinecap="round"
                          className="unnati-underline-stroke"
                        />
                      </svg>
                    </span>
                  </span>
                </h1>

                <p className="max-w-lg text-[15px] leading-relaxed text-ink-body sm:text-base">
                  {copy.heroSubtitle}
                </p>
              </motion.div>

              {/* Four Compact Feature Pillars with Responsive Grid & Vertical Dividers */}
              <motion.div
                {...fadeUp(0.08)}
                className="mt-5 grid max-w-[440px] grid-cols-2 items-start gap-2 sm:max-w-[405px] sm:grid-cols-4 sm:gap-0 sm:divide-x sm:divide-border-warm/80"
              >
                {copy.pillars.map((pillar) => {
                  const Icon = PILLAR_ICONS[pillar.id] ?? Package;
                  return (
                    <div
                      key={pillar.id}
                      className="group flex flex-col items-center rounded-xl border border-border-warm/60 bg-surface-ivory/40 px-2 py-2 text-center transition-transform duration-200 hover:-translate-y-0.5 motion-reduce:transition-none motion-reduce:hover:translate-y-0 sm:rounded-none sm:border-0 sm:bg-transparent sm:px-2.5 sm:py-0 sm:first:pl-0 sm:last:pr-0"
                    >
                      <Icon className="size-6 text-accent-terracotta stroke-[1.6] transition-transform duration-200 group-hover:scale-105 motion-reduce:transition-none motion-reduce:group-hover:scale-100" />
                      <span className="mt-1.5 text-[11px] leading-tight font-semibold text-ink-plum sm:text-xs">
                        {pillar.label}
                      </span>
                    </div>
                  );
                })}
              </motion.div>
            </div>

            {/* Grounded Editorial Group Composition (Overlapping gently upward beside pillars) */}
            <motion.div
              {...fadeUp(0.14)}
              className="relative mx-auto mt-4 w-full max-w-[660px] self-end lg:mx-0 lg:-mt-16 xl:-mt-20"
            >
              {/* Soft peach organic backdrop arch behind the three women */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute right-2 bottom-2 left-10 top-6 rounded-[58%_42%_46%_54%/64%_46%_54%_36%] bg-[#ECC8B7]/65 sm:top-10 sm:right-6"
              />

              {/* Hand-drawn cottage + sprout sketch floating behind right shoulder */}
              <svg
                viewBox="0 0 210 150"
                fill="none"
                aria-hidden="true"
                className="unnati-ambient-float pointer-events-none absolute -top-2 right-4 hidden h-28 w-40 text-[#A87A6D]/55 sm:block"
              >
                <path
                  d="M20,96 L88,48 L158,92"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path
                  d="M36,86 L36,126 L142,126 L142,84"
                  stroke="currentColor"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                />
                <path
                  d="M78,126 L78,98 L100,98 L100,126"
                  stroke="currentColor"
                  strokeWidth="1.3"
                />
                <path
                  d="M50,104 L66,104 L66,116 L50,116 Z"
                  stroke="currentColor"
                  strokeWidth="1.2"
                />
                <path
                  d="M114,104 L128,104 L128,116 L114,116 Z"
                  stroke="currentColor"
                  strokeWidth="1.2"
                />
                {/* Sprouting stem above cottage */}
                <path
                  d="M138,68 C142,46 154,28 172,14"
                  stroke="currentColor"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                />
                <path
                  d="M148,44 C132,38 124,26 128,14 C140,18 148,30 148,44 Z"
                  stroke="currentColor"
                  strokeWidth="1.3"
                />
                <path
                  d="M162,24 C178,20 192,12 198,2 C182,2 168,10 162,24 Z"
                  stroke="currentColor"
                  strokeWidth="1.3"
                />
              </svg>

              <Image
                src="/images/shg-login-hero.png"
                alt={copy.illustrationAlt}
                width={1376}
                height={598}
                priority
                sizes="(max-width: 1024px) 100vw, 660px"
                className="relative z-10 h-auto w-full object-contain object-bottom"
              />
            </motion.div>
          </div>

          {/* RIGHT LOGIN CARD */}
          <motion.div
            {...fadeUp(0.1)}
            className="mx-auto w-full min-w-0 max-w-[445px] lg:my-auto lg:pb-4"
          >
            <div className="rounded-[24px] border border-border-warm/80 bg-surface-ivory p-4 shadow-[0_20px_50px_-18px_rgba(78,26,43,0.16)] sm:px-7 sm:py-5">
              {/* Centered Welcome Lockup */}
              <div className="text-center">
                <div className="flex items-center justify-center gap-2.5 text-xs font-medium tracking-wide text-ink-body sm:text-sm">
                  <span
                    className="inline-flex items-center text-accent-terracotta/55"
                    aria-hidden="true"
                  >
                    <span className="h-px w-8 bg-border-warm" />
                    <span className="text-[10px] leading-none">→</span>
                  </span>
                  <span>{copy.welcomePrefix}</span>
                  <span
                    className="inline-flex items-center text-accent-terracotta/55"
                    aria-hidden="true"
                  >
                    <span className="text-[10px] leading-none">←</span>
                    <span className="h-px w-8 bg-border-warm" />
                  </span>
                </div>

                <h2 className="mt-0.5 font-serif text-[2rem] leading-tight font-bold tracking-wider text-ink-plum">
                  {copy.welcomeBrand}
                </h2>
                <p className="mt-0.5 text-xs text-ink-body sm:text-[13px]">
                  {copy.welcomeSubtitle}
                </p>

                <div className="mt-1.5 flex flex-wrap items-center justify-center gap-1.5">
                  <span
                    data-testid="login-demo-mode-badge"
                    className="inline-flex items-center gap-1.5 rounded-full border border-border-warm/80 bg-canvas-peach/75 px-2.5 py-0.5 text-[11px] font-medium text-ink-plum"
                  >
                    <span
                      className="size-1.5 rounded-full bg-accent-terracotta"
                      aria-hidden="true"
                    />
                    <span>{copy.demoModeBadge}</span>
                  </span>

                  {mounted && (
                    <button
                      type="button"
                      onClick={() => {
                        if (typeof window !== "undefined") {
                          window.dispatchEvent(new CustomEvent("unnati:open-login-intro"));
                        }
                      }}
                      data-testid="login-howto-btn"
                      className="inline-flex min-h-7 cursor-pointer items-center gap-1 rounded-full border border-border-warm bg-surface-ivory px-2.5 py-0.5 text-[11px] font-semibold text-ink-plum transition-colors hover:bg-canvas-peach focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum"
                    >
                      <HelpCircle
                        className="size-3 text-accent-terracotta"
                        aria-hidden="true"
                      />
                      <span>{loginHelpCopy.howToLoginBtn}</span>
                    </button>
                  )}

                  {mounted && serverWaking && (
                    <span
                      role="status"
                      aria-live="polite"
                      data-testid="login-server-waking-pill"
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#E5C59E] bg-[#FFF6E8] px-2.5 py-0.5 text-[11px] font-medium text-[#7D4B16]"
                    >
                      <Loader2
                        className="size-3 animate-spin motion-reduce:animate-none"
                        aria-hidden="true"
                      />
                      <span>{copy.serverWakingNotice}</span>
                    </span>
                  )}
                </div>
              </div>

              <div className="mt-3.5 space-y-3.5">
                {/* 1. Role Selection Radio Group (always visible) */}
                <div data-testid="login-role-cards-section">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <span
                      id="login-role-group-label"
                      className="text-sm font-bold text-ink-plum"
                    >
                      {copy.selectRoleLabel}
                    </span>
                    <span className="max-w-full rounded-full border border-border-warm/70 bg-canvas-peach/60 px-2.5 py-0.5 text-[11px] font-medium whitespace-normal text-ink-body sm:whitespace-nowrap">
                      {copy.activeBadge}: {copy.roleCards[selectedRole].title}
                    </span>
                  </div>

                  <div
                    role="radiogroup"
                    aria-labelledby="login-role-group-label"
                    className="space-y-2"
                  >
                    {ROLE_ORDER.map((roleKey) => {
                      const cardCopy = copy.roleCards[roleKey];
                      const Icon = ROLE_ICONS[roleKey];
                      const isSelected = selectedRole === roleKey;

                      return (
                        <button
                          key={roleKey}
                          type="button"
                          role="radio"
                          aria-checked={isSelected}
                          onClick={() => handleSelectRole(roleKey)}
                          className={cn(
                            "group flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum motion-reduce:transition-none",
                            isSelected
                              ? "border-accent-terracotta bg-[#FDF0EA] shadow-[0_2px_10px_-4px_rgba(201,115,109,0.35)]"
                              : "border-border-warm/80 bg-white/80 hover:border-accent-terracotta/55 hover:bg-canvas-peach/40"
                          )}
                        >
                          <div
                            className={cn(
                              "flex size-9.5 shrink-0 items-center justify-center rounded-xl border transition-colors duration-200",
                              isSelected
                                ? "border-accent-terracotta/30 bg-white text-accent-terracotta"
                                : "border-border-warm/70 bg-canvas-peach/50 text-accent-terracotta/85 group-hover:bg-white"
                            )}
                          >
                            <Icon className="size-4.5" />
                          </div>

                          <div className="min-w-0 flex-1">
                            <p className="text-[13.5px] leading-snug font-bold text-ink-plum">
                              {cardCopy.roleLabelFull}
                            </p>
                            <p className="mt-0.5 text-xs leading-snug text-ink-body">
                              {cardCopy.description}
                            </p>
                          </div>

                          {/* Custom Accessible Radio Indicator */}
                          <span
                            aria-hidden="true"
                            className={cn(
                              "flex size-5 shrink-0 items-center justify-center rounded-full border-2 transition-colors duration-200",
                              isSelected
                                ? "border-accent-terracotta"
                                : "border-[#CBB4A9] group-hover:border-accent-terracotta/70"
                            )}
                          >
                            <span
                              className={cn(
                                "size-2.5 rounded-full bg-accent-terracotta transition-transform duration-200 motion-reduce:transition-none",
                                isSelected ? "scale-100" : "scale-0"
                              )}
                            />
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 2. Contextual 2-Option Segmented Toggle for the Chosen Role */}
                <div
                  role="tablist"
                  aria-label={copy.selectRoleLabel}
                  data-testid="login-mode-tabs-section"
                  data-tour="login-mode-tabs"
                  className="grid grid-cols-1 gap-1 rounded-2xl border border-border-warm bg-canvas-peach/70 p-1 sm:grid-cols-2 sm:rounded-full"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={effectiveSubMode === "direct"}
                    data-testid="role-submode-primary"
                    data-tour="open-workspace-btn"
                    onClick={() => {
                      resetTransientSubmissionStates();
                      setPickedRole(selectedRole);
                      setSubMode("direct");
                    }}
                    className={cn(
                      "min-h-11 cursor-pointer rounded-xl px-3 text-xs font-semibold transition-colors sm:min-h-9 sm:rounded-full sm:text-[13px]",
                      effectiveSubMode === "direct"
                        ? "bg-surface-ivory text-ink-plum shadow-xs"
                        : "text-ink-body hover:text-ink-plum"
                    )}
                  >
                    {selectedRole === "leader"
                      ? inviteCopy.roleSubModes.openWorkspace
                      : inviteCopy.roleSubModes.directLogin}
                  </button>

                  {selectedRole === "leader" ? (
                    <button
                      type="button"
                      role="tab"
                      aria-selected={effectiveSubMode === "create_shg"}
                      data-testid="role-submode-secondary"
                      data-tour="create-shg-btn"
                      onClick={() => {
                        resetTransientSubmissionStates();
                        setPickedRole("leader");
                        setSubMode("create_shg");
                      }}
                      className={cn(
                        "inline-flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition-colors sm:min-h-9 sm:rounded-full sm:text-[13px]",
                        effectiveSubMode === "create_shg"
                          ? "bg-surface-ivory text-ink-plum shadow-xs"
                          : "text-ink-body hover:text-ink-plum"
                      )}
                    >
                      <Users
                        className="size-3.5 shrink-0 text-accent-terracotta"
                        aria-hidden="true"
                      />
                      <span>{inviteCopy.roleSubModes.createNewShg}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      role="tab"
                      aria-selected={effectiveSubMode === "invite"}
                      data-testid="role-submode-secondary"
                      onClick={() => {
                        resetTransientSubmissionStates();
                        setPickedRole(selectedRole);
                        setSubMode("invite");
                      }}
                      className={cn(
                        "inline-flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition-colors sm:min-h-9 sm:rounded-full sm:text-[13px]",
                        effectiveSubMode === "invite"
                          ? "bg-surface-ivory text-ink-plum shadow-xs"
                          : "text-ink-body hover:text-ink-plum"
                      )}
                    >
                      <KeyRound
                        className="size-3.5 shrink-0 text-accent-terracotta"
                        aria-hidden="true"
                      />
                      <span>{inviteCopy.roleSubModes.joinWithInvite}</span>
                    </button>
                  )}
                </div>

                {/* 3. Role + Sub-Mode Specific Form */}
                {selectedRole === "leader" && effectiveSubMode === "create_shg" ? (
                  <form
                    onSubmit={handleCreateShg}
                    className="space-y-3"
                    data-testid="create-shg-form"
                  >
                    <div className="rounded-xl border border-border-warm/80 bg-canvas-peach/50 px-3 py-2">
                      <p className="text-xs font-bold text-ink-plum">
                        {inviteCopy.createShgForm.heading}
                      </p>
                      <p className="mt-0.5 text-[11.5px] leading-snug text-ink-body">
                        {inviteCopy.createShgForm.subtitle}
                      </p>
                    </div>

                    <div>
                      <label
                        htmlFor="create-shg-group-name"
                        className="mb-1 block text-xs font-bold text-ink-plum"
                      >
                        {inviteCopy.createShgForm.groupNameLabel}
                      </label>
                      <input
                        id="create-shg-group-name"
                        type="text"
                        value={shgGroupName}
                        onChange={(e) => {
                          setShgGroupName(e.target.value);
                          if (createShgError) setCreateShgError(null);
                        }}
                        placeholder={inviteCopy.createShgForm.groupNamePlaceholder}
                        className="h-11 w-full rounded-xl border border-border-warm bg-white px-3 text-sm text-ink-plum placeholder:text-muted-foreground focus:border-accent-terracotta focus:outline-none sm:h-10"
                      />
                    </div>

                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="create-shg-leader-name"
                          className="mb-1 block text-xs font-bold text-ink-plum"
                        >
                          {inviteCopy.createShgForm.leaderNameLabel}
                        </label>
                        <input
                          id="create-shg-leader-name"
                          type="text"
                          value={shgLeaderName}
                          onChange={(e) => {
                            setShgLeaderName(e.target.value);
                            if (createShgError) setCreateShgError(null);
                          }}
                          placeholder={inviteCopy.createShgForm.leaderNamePlaceholder}
                          className="h-11 w-full rounded-xl border border-border-warm bg-white px-3 text-sm text-ink-plum placeholder:text-muted-foreground focus:border-accent-terracotta focus:outline-none sm:h-10"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="create-shg-phone"
                          className="mb-1 block text-xs font-bold text-ink-plum"
                        >
                          {inviteCopy.createShgForm.phoneLabel}
                        </label>
                        <input
                          id="create-shg-phone"
                          type="tel"
                          inputMode="tel"
                          autoComplete="tel"
                          value={shgPhone}
                          onChange={(e) => {
                            setShgPhone(e.target.value);
                            if (createShgError) setCreateShgError(null);
                          }}
                          onInput={(e) => {
                            setShgPhone(e.currentTarget.value);
                            if (createShgError) setCreateShgError(null);
                          }}
                          placeholder={inviteCopy.createShgForm.phonePlaceholder}
                          className="h-11 w-full rounded-xl border border-border-warm bg-white px-3 text-sm text-ink-plum placeholder:text-muted-foreground focus:border-accent-terracotta focus:outline-none sm:h-10"
                        />
                      </div>
                    </div>

                    {createShgError && (
                      <p
                        role="alert"
                        className="rounded-xl border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive"
                      >
                        {createShgError}
                      </p>
                    )}

                    <button
                      type="submit"
                      disabled={isCreatingShg}
                      data-testid="create-shg-submit-btn"
                      className="inline-flex h-11.5 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-accent-terracotta px-6 text-[15px] font-semibold text-white shadow-sm transition-all duration-200 hover:bg-[#B8615B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum focus-visible:ring-offset-2 disabled:opacity-75"
                    >
                      {isCreatingShg ? (
                        <>
                          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                          <span>{inviteCopy.createShgForm.submittingCta}</span>
                        </>
                      ) : (
                        <>
                          <span>{inviteCopy.createShgForm.submitCta}</span>
                          <ArrowRight className="size-4" aria-hidden="true" />
                        </>
                      )}
                    </button>

                    {mounted && serverWaking && isCreatingShg && (
                      <p
                        role="status"
                        aria-live="polite"
                        className="text-center text-[11.5px] font-medium text-[#7D4B16]"
                      >
                        {copy.serverWakingNotice}
                      </p>
                    )}
                  </form>
                ) : selectedRole !== "leader" && effectiveSubMode === "invite" ? (
                  <form
                    onSubmit={handleJoinInvite}
                    className="space-y-3"
                    data-testid="invite-join-form"
                  >
                    <div className="rounded-xl border border-border-warm/80 bg-canvas-peach/50 px-3 py-2">
                      <p className="text-xs font-bold text-ink-plum">
                        {inviteCopy.inviteForm.heading}
                      </p>
                      <p className="mt-0.5 text-[11.5px] leading-snug text-ink-body">
                        {inviteCopy.inviteForm.subtitle}
                      </p>
                    </div>

                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="invite-member-name"
                          className="mb-1 block text-xs font-bold text-ink-plum"
                        >
                          {inviteCopy.inviteForm.nameLabel}
                        </label>
                        <input
                          id="invite-member-name"
                          type="text"
                          value={inviteName}
                          onChange={(e) => {
                            setInviteName(e.target.value);
                            if (inviteError) setInviteError(null);
                          }}
                          placeholder={inviteCopy.inviteForm.namePlaceholder}
                          className="h-11 w-full rounded-xl border border-border-warm bg-white px-3 text-sm text-ink-plum placeholder:text-muted-foreground focus:border-accent-terracotta focus:outline-none sm:h-10"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="invite-member-phone"
                          className="mb-1 block text-xs font-bold text-ink-plum"
                        >
                          {inviteCopy.inviteForm.phoneLabel}
                        </label>
                        <input
                          id="invite-member-phone"
                          type="tel"
                          inputMode="tel"
                          autoComplete="tel"
                          value={invitePhone}
                          onChange={(e) => {
                            setInvitePhone(e.target.value);
                            if (inviteError) setInviteError(null);
                          }}
                          onInput={(e) => {
                            setInvitePhone(e.currentTarget.value);
                            if (inviteError) setInviteError(null);
                          }}
                          placeholder={inviteCopy.inviteForm.phonePlaceholder}
                          className="h-11 w-full rounded-xl border border-border-warm bg-white px-3 text-sm text-ink-plum placeholder:text-muted-foreground focus:border-accent-terracotta focus:outline-none sm:h-10"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <div>
                        <label
                          htmlFor="invite-code-input"
                          className="mb-1 block text-xs font-bold text-ink-plum"
                        >
                          {inviteCopy.inviteForm.codeLabel}
                        </label>
                        <input
                          id="invite-code-input"
                          type="text"
                          value={inviteCode}
                          onChange={(e) => {
                            setInviteCode(e.target.value.toUpperCase());
                            if (inviteError) setInviteError(null);
                          }}
                          placeholder={roleSampleInviteCode}
                          className="h-11 w-full rounded-xl border border-border-warm bg-white px-3 font-mono text-sm font-semibold tracking-wide text-ink-plum uppercase placeholder:font-sans placeholder:font-normal placeholder:normal-case placeholder:text-muted-foreground focus:border-accent-terracotta focus:outline-none sm:h-10"
                        />
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] font-medium text-ink-body">
                          {inviteCopy.inviteForm.sampleHintLabel}
                        </span>
                        <button
                          type="button"
                          data-testid="invite-sample-code-chip"
                          onClick={() => {
                            setInviteCode(roleSampleInviteCode);
                            if (inviteError) setInviteError(null);
                          }}
                          className="min-h-11 max-w-full cursor-pointer rounded-full border border-border-warm bg-canvas-peach/70 px-3 py-1.5 text-left font-mono text-[11px] font-semibold text-ink-plum hover:bg-canvas-peach sm:min-h-7 sm:px-2.5 sm:py-0.5"
                        >
                          {selectedRole === "checker"
                            ? inviteCopy.inviteForm.sampleQcLabel
                            : inviteCopy.inviteForm.sampleMemLabel}
                        </button>
                      </div>
                    </div>

                    {inviteError && (
                      <p
                        role="alert"
                        className="rounded-xl border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive"
                      >
                        {inviteError}
                      </p>
                    )}

                    <button
                      type="submit"
                      disabled={isJoiningInvite}
                      data-testid="invite-submit-btn"
                      className="inline-flex h-11.5 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-accent-terracotta px-6 text-[15px] font-semibold text-white shadow-sm transition-all duration-200 hover:bg-[#B8615B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum focus-visible:ring-offset-2 disabled:opacity-75"
                    >
                      {isJoiningInvite ? (
                        <>
                          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                          <span>{inviteCopy.inviteForm.submittingCta}</span>
                        </>
                      ) : (
                        <>
                          <span>{inviteCopy.inviteForm.submitCta}</span>
                          <ArrowRight className="size-4" aria-hidden="true" />
                        </>
                      )}
                    </button>

                    {mounted && serverWaking && isJoiningInvite && (
                      <p
                        role="status"
                        aria-live="polite"
                        className="text-center text-[11.5px] font-medium text-[#7D4B16]"
                      >
                        {copy.serverWakingNotice}
                      </p>
                    )}
                  </form>
                ) : (
                  <form
                    onSubmit={handleContinue}
                    data-testid="login-direct-submit-section"
                    className="space-y-3.5"
                  >
                    {/* Mobile Number Input & SMS OTP Verification */}
                    <div className="space-y-2" data-tour="login-mobile-box">
                      <div className="flex items-center justify-between gap-2">
                        <label
                          htmlFor="login-mobile-input"
                          className="text-sm font-bold text-ink-plum"
                        >
                          {copy.mobileLabel}
                        </label>
                        <span className="text-[11px] font-medium text-muted-foreground">
                          {mobileNumber.trim()
                            ? copy.mobileRequiredHint
                            : copy.mobileOptionalHint}
                        </span>
                      </div>

                      <div
                        className={cn(
                          "flex min-h-11 items-center gap-2.5 rounded-xl border bg-white px-3.5 transition-all focus-within:ring-2",
                          loginError
                            ? "border-destructive focus-within:border-destructive focus-within:ring-destructive/25"
                            : "border-border-warm focus-within:border-accent-terracotta focus-within:ring-accent-terracotta/25"
                        )}
                      >
                        <Smartphone
                          className="size-4 shrink-0 text-accent-terracotta"
                          aria-hidden="true"
                        />
                        <input
                          ref={mobileInputRef}
                          id="login-mobile-input"
                          type="tel"
                          inputMode="tel"
                          autoComplete="tel"
                          disabled={Boolean(otpChallengeId)}
                          aria-invalid={Boolean(loginError)}
                          aria-describedby={loginError ? "login-mobile-error" : undefined}
                          value={mobileNumber}
                          onChange={(e) => {
                            setMobileNumber(e.target.value);
                            if (loginError) setLoginError(null);
                          }}
                          onInput={(e) => {
                            setMobileNumber(e.currentTarget.value);
                            if (loginError) setLoginError(null);
                          }}
                          placeholder={copy.mobilePlaceholder}
                          className="h-full w-full bg-transparent text-sm text-ink-plum placeholder:text-muted-foreground focus:outline-none disabled:opacity-70"
                        />
                      </div>

                      <p className="text-[11px] leading-snug text-ink-body/90">
                        {copy.mobileOtpHelper}
                      </p>

                      {otpChallengeId && (
                        <div className="space-y-2 rounded-xl border border-border-warm bg-canvas-peach/45 p-3">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="font-medium text-ink-plum">
                              {copy.otpSentNote(otpMaskedMobile)}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setOtpChallengeId(null);
                                setOtpCode("");
                                setOtpDevHint(null);
                                setLoginError(null);
                              }}
                              className="inline-flex min-h-11 cursor-pointer items-center font-semibold text-accent-terracotta underline underline-offset-2 sm:min-h-0"
                            >
                              {copy.changeNumberCta}
                            </button>
                          </div>

                          {otpDevHint && (
                            <p
                              data-testid="login-dev-otp-hint"
                              className="rounded-lg bg-white/85 px-2.5 py-1.5 text-[11px] font-medium text-ink-plum"
                            >
                              {copy.otpMockNote(otpDevHint)}
                            </p>
                          )}

                          <div>
                            <label
                              htmlFor="login-otp-input"
                              className="text-xs font-semibold text-ink-plum"
                            >
                              {copy.otpLabel}
                            </label>
                            <div className="mt-1 flex flex-col gap-2 sm:flex-row sm:items-center">
                              <input
                                id="login-otp-input"
                                data-testid="login-otp-input"
                                type="text"
                                inputMode="numeric"
                                autoComplete="one-time-code"
                                maxLength={6}
                                value={otpCode}
                                onChange={(e) => {
                                  setOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6));
                                  if (loginError) setLoginError(null);
                                }}
                                placeholder={copy.otpPlaceholder}
                                className="h-11 w-full rounded-xl border border-border-warm bg-white px-3 font-mono text-sm tracking-widest text-ink-plum placeholder:tracking-normal focus:border-accent-terracotta focus:outline-none sm:h-10 sm:flex-1"
                              />
                              <button
                                type="button"
                                disabled={otpCooldown > 0 || isSendingOtp}
                                onClick={() => void handleSendOtp()}
                                className="h-11 w-full shrink-0 cursor-pointer rounded-xl border border-border-warm bg-white px-3 text-xs font-semibold text-ink-plum hover:bg-canvas-peach disabled:cursor-not-allowed disabled:opacity-60 sm:h-10 sm:w-auto"
                              >
                                {otpCooldown > 0
                                  ? `${copy.resendOtpCta} (${otpCooldown}s)`
                                  : copy.resendOtpCta}
                              </button>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>

                    {loginError && (
                      <p
                        id="login-mobile-error"
                        role="alert"
                        className="rounded-xl border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive"
                      >
                        {loginError}
                      </p>
                    )}

                    {/* Full-Width Terracotta Continue / Send OTP / Verify OTP CTA */}
                    <button
                      type="submit"
                      data-tour="login-continue-btn"
                      disabled={isRedirecting || isSendingOtp}
                      className="inline-flex h-11.5 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-accent-terracotta px-6 text-[15px] font-semibold text-white shadow-sm transition-all duration-200 hover:bg-[#B8615B] active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum focus-visible:ring-offset-2 disabled:cursor-wait disabled:opacity-85 motion-reduce:transition-none motion-reduce:active:scale-100"
                    >
                      {isSendingOtp ? (
                        <>
                          <Loader2
                            className="size-4 animate-spin motion-reduce:animate-none"
                            aria-hidden="true"
                          />
                          <span>{copy.sendingOtpCta}</span>
                        </>
                      ) : isRedirecting ? (
                        <>
                          <Loader2
                            className="size-4 animate-spin motion-reduce:animate-none"
                            aria-hidden="true"
                          />
                          <span>
                            {otpChallengeId ? copy.verifyingOtpCta : copy.continuingCta}
                          </span>
                        </>
                      ) : (
                        <>
                          <span>
                            {otpChallengeId
                              ? copy.verifyOtpCta
                              : normalizeIndianMobile(mobileNumber)
                              ? copy.sendOtpCta
                              : copy.roleCards[selectedRole].cta}
                          </span>
                          <ArrowRight className="size-4" aria-hidden="true" />
                        </>
                      )}
                    </button>

                    {mounted && serverWaking && (isRedirecting || isSendingOtp) && (
                      <p
                        role="status"
                        aria-live="polite"
                        className="text-center text-[11.5px] font-medium text-[#7D4B16]"
                      >
                        {copy.serverWakingNotice}
                      </p>
                    )}
                  </form>
                )}
              </div>

              {/* Footer Leader Contact & Sample Data Reset */}
              <div className="mt-3.5 space-y-2 text-center">
                <div className="flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 text-xs text-ink-body sm:text-[12.5px]">
                  <p>
                    <span>{copy.footerPrompt} </span>
                    <button
                      type="button"
                      onClick={() => setShowLeaderHelp((prev) => !prev)}
                      aria-expanded={showLeaderHelp}
                      className="inline-flex min-h-11 cursor-pointer items-center font-semibold text-accent-terracotta underline underline-offset-4 transition-colors hover:text-ink-plum focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum sm:min-h-0"
                    >
                      {copy.footerAction}
                    </button>
                  </p>
                  {mounted && (
                    <>
                      <span
                        className="hidden text-border-warm sm:inline"
                        aria-hidden="true"
                      >
                        •
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleResetDemo()}
                        disabled={isResetting || isRedirecting}
                        data-testid="login-reset-demo-btn"
                        className="inline-flex min-h-11 cursor-pointer items-center gap-1 font-medium text-ink-body underline decoration-border-warm underline-offset-4 transition-colors hover:text-ink-plum focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum disabled:cursor-wait disabled:opacity-65 sm:min-h-0"
                      >
                        <RotateCcw
                          className={cn(
                            "size-3",
                            isResetting && "animate-spin motion-reduce:animate-none"
                          )}
                          aria-hidden="true"
                        />
                        <span>
                          {isResetting ? copy.resettingDemoCta : copy.resetDemoCta}
                        </span>
                      </button>
                    </>
                  )}
                </div>

                {resetStatus && (
                  <p
                    role="status"
                    aria-live="polite"
                    data-testid="login-reset-status"
                    className={cn(
                      "inline-flex w-full items-center justify-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs leading-snug",
                      resetStatus.kind === "success"
                        ? "border-[#BDD3B9] bg-[#E6EFE4] text-[#244D32]"
                        : "border-[#E5A9A6] bg-[#FDECEC] text-[#8E1E1B]"
                    )}
                  >
                    {resetStatus.kind === "success" ? (
                      <CheckCircle2 className="size-3.5 shrink-0" aria-hidden="true" />
                    ) : (
                      <AlertCircle className="size-3.5 shrink-0" aria-hidden="true" />
                    )}
                    <span>{resetStatus.text}</span>
                  </p>
                )}

                {showLeaderHelp && (
                  <p className="rounded-xl border border-border-warm/80 bg-canvas-peach/65 px-3 py-2 text-xs leading-relaxed text-ink-body">
                    {copy.footerHelpNote}
                  </p>
                )}
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {mounted && !isSpotlightActive && (
        <div className="fixed right-4 bottom-[calc(1rem+env(safe-area-inset-bottom))] z-40 sm:right-6 sm:bottom-6 print:hidden">
          <button
            type="button"
            onClick={() => {
              if (typeof window !== "undefined") {
                window.dispatchEvent(new CustomEvent("unnati:open-login-intro"));
              }
            }}
            data-testid="login-guide-pill"
            aria-label={loginHelpCopy.howToLoginBtn}
            className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full border border-border-warm bg-surface-ivory px-3.5 py-1.5 text-xs font-bold text-ink-plum shadow-[0_8px_24px_-6px_rgba(78,26,43,0.18)] transition-colors hover:bg-canvas-peach focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum"
          >
            <Compass className="size-3.5 shrink-0 text-accent-terracotta" aria-hidden="true" />
            <span>{loginHelpCopy.guidePill}</span>
          </button>
        </div>
      )}
    </MotionConfig>
  );
}
