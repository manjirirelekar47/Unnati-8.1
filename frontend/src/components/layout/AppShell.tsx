"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { motion } from "framer-motion";
import {
  ArrowRight,
  ChevronDown,
  Compass,
  LockKeyhole,
  LogIn,
  LogOut,
  Megaphone,
  Menu,
  TrendingUp,
  UserCheck,
  UserRound,
  X,
} from "lucide-react";
import { cn } from "cn";
import { UnnatiLogo } from "@/components/brand/UnnatiLogo";
import { UnnatiMark } from "@/components/brand/UnnatiMark";
import { PolicyAssistantDrawer } from "@/components/assistant/PolicyAssistantDrawer";
import { HeaderReadAloudButton } from "@/components/layout/HeaderReadAloudButton";
import { Footer } from "@/components/layout/Footer";
import { TourWorkspaceMount } from "@/components/tour/TourWorkspaceMount";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import {
  ANNOUNCEMENTS_CHANGED_EVENT,
  ANNOUNCEMENTS_COPY,
  DISMISSED_ANNOUNCEMENTS_STORAGE_KEY,
  dismissAnnouncementsForUser,
  getUnseenAnnouncements,
  readDismissedAnnouncementIds,
} from "@/lib/announcements";
import { apiClient, flushOfflineQueueWithReplay, isMockModeEnabled } from "@/lib/api";
import { useTranslatedTextLookup } from "@/lib/dynamic-translate";
import { LOCALE_OPTIONS, type Locale, useI18n } from "@/lib/i18n";
import { ANNOUNCEMENTS_STORAGE_KEY, readMockAnnouncements } from "@/lib/mock-store";
import { NAV_GROUP_ORDER } from "@/lib/navigation";
import { useIsClientHydrated } from "@/lib/persisted-store";
import {
  canRoleAccessPath,
  getLoginHeaderTagline,
  getRoleNavigation,
  getRolesForPath,
  getRouteGuardCopy,
  getSwitchAccountCopy,
  toDemoRole,
} from "@/lib/role-access";
import { DEMO_ROLES, type DemoRole, useRole } from "@/lib/role-context";
import { useTour } from "@/lib/tour-context";
import type { Announcement } from "@/types/api";

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { locale, setLocale, t } = useI18n();
  const { isTourActive, currentStep, startTour, openWelcomeModal } = useTour();
  const {
    role,
    setRole,
    isAuthenticated,
    isHydrated,
    demoAccountName,
    groupName,
    logout,
    canSwitchRole,
  } = useRole();
  const [drawerPathname, setDrawerPathname] = useState<string | null>(null);
  const [morePathname, setMorePathname] = useState<string | null>(null);
  const tourWantsMoreOpen =
    isTourActive &&
    Boolean(currentStep?.openMoreMenu) &&
    pathname === currentStep?.route;
  const drawerOpen = drawerPathname === pathname;
  const moreOpen = morePathname === pathname || tourWantsMoreOpen;
  const setDrawerOpen = (next: boolean | ((prev: boolean) => boolean)) => {
    setDrawerPathname((prevPath) => {
      const prevOpen = prevPath === pathname;
      const resolved = typeof next === "function" ? next(prevOpen) : next;
      return resolved ? pathname : null;
    });
  };
  const setMoreOpen = (next: boolean | ((prev: boolean) => boolean)) => {
    setMorePathname((prevPath) => {
      const prevOpen = prevPath === pathname;
      const resolved = typeof next === "function" ? next(prevOpen) : next;
      return resolved ? pathname : null;
    });
  };
  const moreMenuRef = useRef<HTMLDivElement>(null);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [announcementSyncNonce, setAnnouncementSyncNonce] = useState(0);

  const componentHydrated = useIsClientHydrated();
  const readyForClientRole = isHydrated && componentHydrated;
  const effectiveRole: DemoRole = readyForClientRole ? role : "leader";
  const roleNav = getRoleNavigation(effectiveRole);
  const primaryDesktopNav = roleNav.primaryNav;
  const partnerRoutes = roleNav.moreNav;
  const mobilePrimaryNav = roleNav.mobileNav;
  const isHome = pathname === "/";
  const isLoginPage = pathname === "/login" || pathname.startsWith("/login/");
  const isBuyerPage = pathname === "/buyer" || pathname.startsWith("/buyer/");
  const isOrdersPath = pathname === "/orders" || pathname.startsWith("/orders/");
  const hideWorkspaceChrome = isLoginPage || isBuyerPage;
  const requiresAuth = !isLoginPage && !isBuyerPage;
  const isMemberRedirectingFromOrders =
    readyForClientRole &&
    isAuthenticated &&
    effectiveRole === "member" &&
    isOrdersPath;
  const showAuthPending =
    (requiresAuth && (!readyForClientRole || !isAuthenticated)) ||
    isMemberRedirectingFromOrders;
  const isAllowedRoute =
    isLoginPage ||
    isBuyerPage ||
    canRoleAccessPath(effectiveRole, pathname);

  useEffect(() => {
    if (readyForClientRole && requiresAuth && !isAuthenticated) {
      router.replace("/login");
    }
  }, [isAuthenticated, readyForClientRole, requiresAuth, router]);

  useEffect(() => {
    if (isMemberRedirectingFromOrders) {
      router.replace("/work-offers");
    }
  }, [isMemberRedirectingFromOrders, router]);

  const isSignedInSession = readyForClientRole && isAuthenticated;
  const switchCopy = getSwitchAccountCopy(locale, isSignedInSession);
  const guardCopy = getRouteGuardCopy(locale);
  const annCopy = ANNOUNCEMENTS_COPY[locale];
  const loginHeaderTagline = getLoginHeaderTagline(locale);
  const allowedRoleLabels = getRolesForPath(pathname)
    .map((candidate) => t.roles[toDemoRole(candidate)])
    .join(" / ");

  const isPartnerRouteActive = partnerRoutes.some(
    (item) => pathname === item.href || pathname.startsWith(`${item.href}/`)
  );
  const hasAnnouncementsInMore = partnerRoutes.some(
    (item) => item.href === "/announcements"
  );

  useEffect(() => {
    if (hideWorkspaceChrome || !isSignedInSession) return;
    let active = true;
    const loader = isMockModeEnabled()
      ? Promise.resolve(readMockAnnouncements())
      : apiClient
          .listAnnouncements({ role: effectiveRole, locale })
          .catch(() => readMockAnnouncements());
    void loader.then((items) => {
      if (active) {
        setAnnouncements(items);
      }
    });
    return () => {
      active = false;
    };
  }, [announcementSyncNonce, effectiveRole, hideWorkspaceChrome, isSignedInSession, locale]);

  useEffect(() => {
    if (hideWorkspaceChrome || !isSignedInSession) return;
    const handleCustomChange = () => {
      setAnnouncementSyncNonce((n) => n + 1);
    };
    const handleStorage = (event: StorageEvent) => {
      if (
        !event.key ||
        event.key === ANNOUNCEMENTS_STORAGE_KEY ||
        event.key === DISMISSED_ANNOUNCEMENTS_STORAGE_KEY
      ) {
        handleCustomChange();
      }
    };
    window.addEventListener(ANNOUNCEMENTS_CHANGED_EVENT, handleCustomChange);
    window.addEventListener("storage", handleStorage);
    return () => {
      window.removeEventListener(ANNOUNCEMENTS_CHANGED_EVENT, handleCustomChange);
      window.removeEventListener("storage", handleStorage);
    };
  }, [hideWorkspaceChrome, isSignedInSession]);

  // Global Service Worker registration + background/reconnect offline queue replay on every page
  useEffect(() => {
    if (typeof window === "undefined") return;
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }

    const triggerGlobalSync = () => {
      if (typeof navigator !== "undefined" && navigator.onLine === false) return;
      void flushOfflineQueueWithReplay({ role: effectiveRole, locale });
    };

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        triggerGlobalSync();
      }
    };

    const handleSwMessage = (event: MessageEvent) => {
      if (event.data && typeof event.data === "object" && (event.data as { type?: string }).type === "UNNATI_BG_SYNC") {
        triggerGlobalSync();
      }
    };

    triggerGlobalSync();
    window.addEventListener("online", triggerGlobalSync);
    document.addEventListener("visibilitychange", handleVisibility);
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.addEventListener("message", handleSwMessage);
    }
    return () => {
      window.removeEventListener("online", triggerGlobalSync);
      document.removeEventListener("visibilitychange", handleVisibility);
      if ("serviceWorker" in navigator) {
        navigator.serviceWorker.removeEventListener("message", handleSwMessage);
      }
    };
  }, [effectiveRole, locale]);

  const dismissedAnnouncementIds = useMemo(() => {
    void announcementSyncNonce;
    if (hideWorkspaceChrome || !isSignedInSession) return [];
    return readDismissedAnnouncementIds(effectiveRole, demoAccountName);
  }, [
    announcementSyncNonce,
    demoAccountName,
    effectiveRole,
    hideWorkspaceChrome,
    isSignedInSession,
  ]);

  const unseenAnnouncements = isSignedInSession
    ? getUnseenAnnouncements(announcements, dismissedAnnouncementIds)
    : [];
  const unreadAnnouncementCount = unseenAnnouncements.length;
  const latestUnseenAnnouncement = unseenAnnouncements[0] ?? null;
  const bannerTexts = useMemo(
    () =>
      latestUnseenAnnouncement
        ? [latestUnseenAnnouncement.title, latestUnseenAnnouncement.message]
        : [],
    [latestUnseenAnnouncement]
  );
  const txAnn = useTranslatedTextLookup(bannerTexts, locale);

  const handleDismissAnnouncementBanner = () => {
    if (unseenAnnouncements.length === 0) return;
    dismissAnnouncementsForUser(
      unseenAnnouncements.map((item) => item.id),
      effectiveRole,
      demoAccountName
    );
    setAnnouncementSyncNonce((n) => n + 1);
  };

  useEffect(() => {
    if (!moreOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (
        moreMenuRef.current &&
        !moreMenuRef.current.contains(event.target as Node)
      ) {
        setMorePathname(null);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMorePathname(null);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [moreOpen]);

  const renderDrawerNavigation = () => (
    <div className="space-y-5">
      {NAV_GROUP_ORDER.map((groupKey) => {
        const items = roleNav.allNav.filter((route) => route.group === groupKey);
        if (items.length === 0) return null;
        return (
          <div key={groupKey} className="space-y-1.5">
            <p className="px-3 text-xs font-semibold tracking-wider text-muted-foreground uppercase">
              {t.navGroups[groupKey]}
            </p>
            <nav className="space-y-1" aria-label={t.navGroups[groupKey]}>
              {items.map((item) => {
                const Icon = item.icon;
                const isActive =
                  item.href === "/"
                    ? pathname === "/"
                    : pathname === item.href || pathname.startsWith(`${item.href}/`);

                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setDrawerOpen(false)}
                    className={cn(
                      "flex min-h-11 items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum",
                      isActive
                        ? "bg-accent-terracotta text-white"
                        : "text-ink-body hover:bg-canvas-peach hover:text-ink-plum"
                    )}
                  >
                    <Icon className="size-4 shrink-0" />
                    <span>{t.nav[item.labelKey]}</span>
                    {item.href === "/announcements" && unreadAnnouncementCount > 0 && (
                      <span
                        aria-label={`${unreadAnnouncementCount} unread`}
                        className={cn(
                          "ml-auto inline-block size-2 shrink-0 rounded-full",
                          isActive ? "bg-surface-ivory" : "bg-accent-terracotta"
                        )}
                      />
                    )}
                  </Link>
                );
              })}
            </nav>
          </div>
        );
      })}
    </div>
  );

  return (
    <div className="flex min-h-screen flex-col overflow-x-clip bg-canvas-peach text-ink-body">
      {/* Clean 2-Row Workspace Header (1 slim compact row on /login & /buyer/*) */}
      <header
        className={cn(
          "sticky top-0 z-40 pt-[env(safe-area-inset-top)] transition-colors print:hidden",
          isLoginPage
            ? "border-b border-border-warm/40 bg-[#FBF2EC]/90 backdrop-blur-sm"
            : "border-b border-border-warm bg-surface-ivory"
        )}
      >
        {/* Row 1: Brand Lockup + Primary Navigation + User/Role Session & Logout */}
        <div className="mx-auto flex max-w-7xl flex-nowrap items-center justify-between gap-1.5 px-2.5 py-2 sm:gap-3 sm:px-6 sm:py-2.5 lg:flex-nowrap lg:px-8">
          {/* Left: Clean Brand Lockup with generous breathing room */}
          <div className="mr-1 flex min-w-0 shrink-0 items-center gap-2 sm:mr-4 sm:gap-3.5 lg:mr-6">
            <UnnatiLogo />
            {isLoginPage && (
              <span className="hidden border-l border-border-warm/90 pl-3.5 text-xs leading-snug font-medium text-ink-body sm:inline-block sm:max-w-[185px]">
                {loginHeaderTagline}
              </span>
            )}
          </div>

          {/* Center: Role-Filtered 5 Main Links + Clean "More" Dropdown (hidden on /login and /buyer) */}
          {!hideWorkspaceChrome && (
            <nav
              aria-label="Primary navigation"
              data-testid="desktop-primary-nav"
              className="hidden min-w-0 items-center justify-center gap-1.5 lg:flex"
            >
              {primaryDesktopNav.map((item) => {
                const isActive =
                  item.href === "/"
                    ? pathname === "/"
                    : pathname === item.href || pathname.startsWith(`${item.href}/`);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={cn(
                      "relative inline-flex min-h-10 shrink-0 items-center whitespace-nowrap rounded-full px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum xl:px-4",
                      isActive
                        ? "text-white"
                        : "text-ink-plum hover:bg-canvas-peach/70"
                    )}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="unnati-nav-pill"
                        transition={{ type: "spring", stiffness: 420, damping: 34 }}
                        className="absolute inset-0 rounded-full bg-accent-terracotta"
                        aria-hidden="true"
                      />
                    )}
                    <span className="relative z-10">{t.nav[item.labelKey]}</span>
                  </Link>
                );
              })}

              <div className="relative shrink-0" ref={moreMenuRef}>
                <button
                  type="button"
                  data-testid="more-menu-trigger"
                  aria-expanded={moreOpen}
                  aria-haspopup="menu"
                  onClick={() => setMoreOpen((prev) => !prev)}
                  className={cn(
                    "relative inline-flex min-h-10 items-center gap-1 whitespace-nowrap rounded-full px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum xl:px-4",
                    isPartnerRouteActive
                      ? "text-white"
                      : "text-ink-plum hover:bg-canvas-peach/70"
                  )}
                >
                  {isPartnerRouteActive && (
                    <motion.span
                      layoutId="unnati-nav-pill"
                      transition={{ type: "spring", stiffness: 420, damping: 34 }}
                      className="absolute inset-0 rounded-full bg-accent-terracotta"
                      aria-hidden="true"
                    />
                  )}
                  <span className="relative z-10">{t.moreLabel}</span>
                  {hasAnnouncementsInMore && unreadAnnouncementCount > 0 && (
                    <span
                      data-testid="more-announcements-unread-badge"
                      aria-label={`${unreadAnnouncementCount} unread`}
                      className={cn(
                        "relative z-10 inline-block size-2 shrink-0 rounded-full",
                        isPartnerRouteActive ? "bg-surface-ivory" : "bg-accent-terracotta"
                      )}
                    />
                  )}
                  <ChevronDown
                    className={cn(
                      "relative z-10 size-4 transition-transform duration-150",
                      moreOpen && "rotate-180"
                    )}
                    aria-hidden="true"
                  />
                </button>

                {moreOpen && (
                  <div
                    role="menu"
                    aria-label="Additional workspace pages"
                    data-testid="more-menu-dropdown"
                    className="absolute right-0 z-50 mt-2 w-64 rounded-2xl border border-border-warm bg-surface-ivory p-2 shadow-sm"
                  >
                    {partnerRoutes.map((item) => {
                      const Icon = item.icon;
                      const active =
                        pathname === item.href ||
                        pathname.startsWith(`${item.href}/`);
                      return (
                        <Link
                          key={item.href}
                          href={item.href}
                          role="menuitem"
                          onClick={() => setMoreOpen(false)}
                          className={cn(
                            "flex min-h-10 items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum",
                            active
                              ? "bg-canvas-peach text-ink-plum font-semibold"
                              : "text-ink-body hover:bg-canvas-peach/60 hover:text-ink-plum"
                          )}
                        >
                          <Icon className="size-4 shrink-0 text-accent-terracotta" />
                          <span>{t.nav[item.labelKey]}</span>
                          {item.href === "/announcements" && unreadAnnouncementCount > 0 && (
                            <span
                              data-testid="menu-announcements-unread-badge"
                              aria-label={`${unreadAnnouncementCount} unread`}
                              className="ml-auto inline-block size-2 shrink-0 rounded-full bg-accent-terracotta"
                            />
                          )}
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>
            </nav>
          )}

          {/* Row 1 Right: Minimal Controls (/login & /buyer show Locale + Read Aloud; Workspace shows Role/User Pill + Logout + Tablet Menu) */}
          <div
            className={cn(
              "flex min-w-0 shrink-0 items-center justify-end gap-1 sm:gap-2",
              hideWorkspaceChrome && isBuyerPage && "flex-wrap sm:flex-nowrap"
            )}
          >
            {hideWorkspaceChrome ? (
              <>
                <div
                  className="inline-flex shrink-0 items-center rounded-full border border-border-warm bg-surface-ivory p-0.5"
                  role="group"
                  aria-label={t.languageLabel}
                >
                  {LOCALE_OPTIONS.map((option) => {
                    const active = locale === option.code;
                    return (
                      <button
                        key={option.code}
                        type="button"
                        onClick={() => setLocale(option.code as Locale)}
                        aria-pressed={active}
                        className={cn(
                          "min-h-11 rounded-full px-1.5 text-[11px] font-semibold whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum sm:min-h-9 sm:px-3 sm:text-xs",
                          active
                            ? isLoginPage
                              ? "bg-accent-terracotta text-white"
                              : "bg-ink-plum text-surface-ivory"
                            : "text-ink-plum hover:bg-canvas-peach/70"
                        )}
                      >
                        {option.shortLabel === "EN" ? "EN" : option.nativeLabel}
                      </button>
                    );
                  })}
                </div>

                <HeaderReadAloudButton />

                {isBuyerPage && (
                  <span className="inline-flex h-9 items-center rounded-full border border-border-warm bg-canvas-peach/65 px-3 text-xs font-semibold text-ink-plum">
                    {t.buyerViewBadge}
                  </span>
                )}
              </>
            ) : (
              <>
              <div
                data-testid="header-account-controls"
                className="flex min-w-0 items-center gap-2"
              >
                {readyForClientRole && canSwitchRole ? (
                  <Select
                    value={effectiveRole}
                    onValueChange={(value) => {
                      if (value) setRole(value as DemoRole);
                    }}
                  >
                    <SelectTrigger
                      aria-label={t.roleLabel}
                      title={
                        groupName
                          ? `${t.roles[effectiveRole]} · ${groupName}`
                          : t.roles[effectiveRole]
                      }
                      className="min-h-11 min-w-0 shrink-0 whitespace-nowrap rounded-full border-border-warm bg-canvas-peach/70 px-2.5 text-[11px] font-semibold text-ink-plum focus-visible:ring-2 focus-visible:ring-ink-plum sm:h-9 sm:min-h-0 sm:px-3 sm:text-xs"
                    >
                      <span className="flex items-center gap-1.5 whitespace-nowrap">
                        <UserCheck className="size-3.5 shrink-0 text-accent-terracotta" />
                        <SelectValue>{t.roles[effectiveRole]}</SelectValue>
                      </span>
                    </SelectTrigger>
                    <SelectContent
                      align="end"
                      className="min-w-[210px] border-border-warm bg-surface-ivory"
                    >
                      {groupName && (
                        <div className="border-b border-border-warm px-2.5 py-1.5 text-[11px] font-semibold text-ink-body">
                          {demoAccountName ? `${demoAccountName} · ` : ""}
                          {groupName}
                        </div>
                      )}
                      {DEMO_ROLES.map((roleKey) => (
                        <SelectItem key={roleKey} value={roleKey} className="min-h-10">
                          {t.roles[roleKey]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : readyForClientRole ? (
                  <span
                    title={
                      groupName
                        ? `${demoAccountName || t.roles[effectiveRole]} · ${groupName}`
                        : t.roles[effectiveRole]
                    }
                    className="inline-flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-border-warm bg-canvas-peach/70 px-2.5 text-[11px] font-semibold text-ink-plum sm:h-9 sm:min-h-0 sm:px-3 sm:text-xs"
                  >
                    <UserCheck className="size-3.5 shrink-0 text-accent-terracotta" />
                    <span>{t.roles[effectiveRole]}</span>
                  </span>
                ) : null}

                {isSignedInSession ? (
                  <button
                    type="button"
                    data-testid="header-auth-btn"
                    onClick={() => {
                      logout();
                      router.push("/login");
                    }}
                    title={switchCopy.menuLabel}
                    aria-label={switchCopy.menuLabel}
                    className="inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border border-border-warm bg-surface-ivory px-3 text-xs font-semibold text-ink-plum transition-colors hover:bg-canvas-peach focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum sm:h-9 sm:min-h-0"
                  >
                    <LogOut className="size-3.5 text-accent-terracotta" />
                    <span className="hidden sm:inline">{switchCopy.shortLabel}</span>
                  </button>
                ) : (
                  <Link
                    href="/login"
                    data-testid="header-auth-btn"
                    title={switchCopy.menuLabel}
                    aria-label={switchCopy.menuLabel}
                    className="inline-flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-border-warm bg-surface-ivory px-3 text-xs font-semibold text-ink-plum transition-colors hover:bg-canvas-peach focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum sm:h-9 sm:min-h-0"
                  >
                    <LogIn className="size-3.5 text-accent-terracotta" />
                    <span className="hidden sm:inline">{switchCopy.shortLabel}</span>
                  </Link>
                )}
              </div>

                {/* Tablet Drawer Trigger (mobile <md uses bottom nav Menu button to avoid duplicates) */}
                <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
                  <div className="hidden md:block lg:hidden">
                    <SheetTrigger
                      render={
                        <Button
                          variant="outline"
                          size="icon-lg"
                          className="size-9 rounded-full border-border-warm bg-surface-ivory text-ink-plum hover:bg-canvas-peach"
                          aria-label={t.menuButtonLabel}
                        />
                      }
                    >
                      <Menu className="size-4" />
                    </SheetTrigger>
                  </div>
                  <SheetContent
                    side="left"
                    className="h-dvh max-h-dvh w-[86vw] max-w-xs border-border-warm bg-surface-ivory p-0"
                  >
                    <SheetHeader className="border-b border-border-warm px-4 py-4 pr-12">
                      <SheetTitle className="flex items-center gap-2.5 font-serif text-xl font-semibold text-ink-plum">
                        <UnnatiMark size={28} />
                        <span>{t.brandName}</span>
                      </SheetTitle>
                      <SheetDescription className="text-xs text-ink-body">
                        {t.brandTagline}
                      </SheetDescription>
                    </SheetHeader>
                    <div className="flex-1 overflow-y-auto px-3 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
                      {renderDrawerNavigation()}
                      <div className="mt-2 space-y-1 px-1">
                        <Link
                          href="/progress"
                          onClick={() => setDrawerOpen(false)}
                          className={cn(
                            "flex min-h-11 items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors",
                            pathname === "/progress"
                              ? "bg-accent-terracotta text-white font-semibold"
                              : "text-ink-plum hover:bg-canvas-peach"
                          )}
                        >
                          <TrendingUp className="size-4 shrink-0" />
                          <span>{t.nav.progress}</span>
                        </Link>
                        <Link
                          href="/profile"
                          onClick={() => setDrawerOpen(false)}
                          className={cn(
                            "flex min-h-11 items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors",
                            pathname === "/profile"
                              ? "bg-accent-terracotta text-white font-semibold"
                              : "text-ink-plum hover:bg-canvas-peach"
                          )}
                        >
                          <UserRound className="size-4 shrink-0" />
                          <span>{t.nav.profile}</span>
                        </Link>
                        <Link
                          href="/tour"
                          data-testid="drawer-tour-link"
                          onClick={() => setDrawerOpen(false)}
                          className={cn(
                            "flex min-h-11 items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors",
                            pathname === "/tour"
                              ? "bg-accent-terracotta text-white font-semibold"
                              : "text-ink-plum hover:bg-canvas-peach"
                          )}
                        >
                          <Compass
                            className={cn(
                              "size-4 shrink-0",
                              pathname === "/tour" ? "text-white" : "text-accent-terracotta"
                            )}
                          />
                          <span>{t.nav.tour}</span>
                        </Link>
                      </div>
                      <Separator className="my-5 bg-border-warm" />
                      <div className="space-y-3 rounded-xl bg-canvas-peach/65 p-3.5 text-xs">
                        <div>
                          <p className="font-semibold text-ink-plum">
                            {t.roleLabel}: {t.roles[effectiveRole]}
                          </p>
                          <p className="mt-1 leading-relaxed text-ink-body">
                            {t.roleDescriptions[effectiveRole]}
                          </p>
                        </div>
                        <Link
                          href="/login"
                          onClick={() => {
                            setDrawerOpen(false);
                            logout();
                          }}
                          className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full border border-border-warm bg-surface-ivory px-3 py-1.5 text-xs font-semibold text-ink-plum transition-colors hover:bg-canvas-peach focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum sm:min-h-9"
                        >
                          {isSignedInSession ? (
                            <LogOut className="size-3.5 text-accent-terracotta" />
                          ) : (
                            <LogIn className="size-3.5 text-accent-terracotta" />
                          )}
                          <span>{switchCopy.menuLabel}</span>
                        </Link>
                      </div>
                    </div>
                  </SheetContent>
                </Sheet>
              </>
            )}
          </div>
        </div>

        {/* Row 2: Slim Warm-Tinted Utility Strip (EN/MR/HI + Read Aloud on left; Tour + Policy Help + Profile on right) */}
        {!hideWorkspaceChrome && (
          <div className="border-t border-border-warm/60 bg-canvas-peach/35">
            <div
              data-testid="utility-strip"
              className="mx-auto flex max-w-7xl flex-nowrap items-center justify-between gap-1 px-2.5 py-1.5 sm:gap-2 sm:px-6 lg:px-8"
            >
              <div
                data-testid="header-locale-and-voice"
                className="flex min-w-0 shrink-0 items-center gap-1 sm:gap-2"
              >
                <div
                  className="inline-flex shrink-0 items-center rounded-full border border-border-warm bg-surface-ivory p-0.5"
                  role="group"
                  aria-label={t.languageLabel}
                >
                  {LOCALE_OPTIONS.map((option) => {
                    const active = locale === option.code;
                    return (
                      <button
                        key={option.code}
                        type="button"
                        onClick={() => setLocale(option.code as Locale)}
                        aria-pressed={active}
                        className={cn(
                          "min-h-11 rounded-full px-1.5 text-[11px] font-semibold whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum sm:min-h-8 sm:px-3 sm:text-xs",
                          active
                            ? "bg-ink-plum text-surface-ivory"
                            : "text-ink-plum hover:bg-canvas-peach/70"
                        )}
                      >
                        {option.shortLabel === "EN" ? "EN" : option.nativeLabel}
                      </button>
                    );
                  })}
                </div>

                <HeaderReadAloudButton />
              </div>

              <div
                data-testid="header-help-and-tour"
                className="flex min-w-0 shrink-0 items-center justify-end gap-1 sm:gap-2"
              >
                {readyForClientRole && isSignedInSession && (
                  <button
                    type="button"
                    onClick={() => {
                      if (typeof window !== "undefined" && window.innerWidth < 640) {
                        startTour(0);
                        return;
                      }
                      openWelcomeModal();
                    }}
                    data-testid="header-tour-btn"
                    aria-label={t.nav.tour}
                    className={cn(
                      "inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum sm:h-9 sm:min-h-0 sm:px-3",
                      pathname === "/tour"
                        ? "border-accent-terracotta bg-accent-terracotta text-white"
                        : "border-border-warm bg-surface-ivory text-ink-plum hover:bg-canvas-peach"
                    )}
                  >
                    <Compass
                      className={cn(
                        "size-3.5 shrink-0",
                        pathname === "/tour" ? "text-white" : "text-accent-terracotta"
                      )}
                      aria-hidden="true"
                    />
                    <span className="hidden sm:inline">{t.tourLabel}</span>
                  </button>
                )}

                <PolicyAssistantDrawer />

                {readyForClientRole && isSignedInSession && (
                  <>
                    <Link
                      href="/progress"
                      data-testid="header-progress-link"
                      aria-label={t.nav.progress}
                      className={cn(
                        "inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum sm:h-9 sm:min-h-0 sm:px-3",
                        pathname === "/progress"
                          ? "border-accent-terracotta bg-accent-terracotta text-white"
                          : "border-border-warm bg-surface-ivory text-ink-plum hover:bg-canvas-peach"
                      )}
                    >
                      <TrendingUp
                        className={cn(
                          "size-3.5 shrink-0",
                          pathname === "/progress" ? "text-white" : "text-accent-terracotta"
                        )}
                        aria-hidden="true"
                      />
                      <span className="hidden sm:inline">{t.nav.progress}</span>
                    </Link>
                    <Link
                      href="/profile"
                      data-testid="header-profile-link"
                      aria-label={t.nav.profile}
                      className={cn(
                        "inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum sm:h-9 sm:min-h-0 sm:px-3",
                        pathname === "/profile"
                          ? "border-accent-terracotta bg-accent-terracotta text-white"
                          : "border-border-warm bg-surface-ivory text-ink-plum hover:bg-canvas-peach"
                      )}
                    >
                      <UserRound
                        className={cn(
                          "size-3.5 shrink-0",
                          pathname === "/profile" ? "text-white" : "text-accent-terracotta"
                        )}
                        aria-hidden="true"
                      />
                      <span className="hidden sm:inline">{t.nav.profile}</span>
                    </Link>
                  </>
                )}
              </div>
            </div>
          </div>
        )}
      </header>

      {/* Top Pop-Up Announcement Banner (hidden on /login, /buyer/*, or once dismissed) */}
      {!hideWorkspaceChrome && isSignedInSession && latestUnseenAnnouncement && (
        <div
          role="region"
          aria-label={annCopy.bannerBadge}
          data-testid="announcement-popup-banner"
          className="border-b border-accent-terracotta/40 bg-ink-plum text-white shadow-sm print:hidden"
        >
          <div className="mx-auto flex max-w-7xl flex-col gap-2.5 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
            <div className="flex min-w-0 items-start gap-2.5 sm:items-center">
              <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-accent-terracotta text-white sm:mt-0">
                <Megaphone className="size-3.5" aria-hidden="true" />
              </span>
              <div className="min-w-0 space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center rounded-full bg-accent-terracotta px-2.5 py-0.5 text-[11px] font-bold tracking-wide text-white">
                    {annCopy.categories[latestUnseenAnnouncement.category]}
                  </span>
                  {latestUnseenAnnouncement.orderCode && (
                    <span className="rounded-full border border-white/25 bg-white/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-white">
                      {latestUnseenAnnouncement.orderCode}
                    </span>
                  )}
                  <p className="text-sm font-bold text-white">
                    {txAnn(latestUnseenAnnouncement.title)}
                  </p>
                </div>
                <p className="line-clamp-2 text-xs text-white/90 sm:line-clamp-1">
                  {txAnn(latestUnseenAnnouncement.message)}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center justify-end gap-2">
              <Link
                href="/announcements"
                data-testid="announcement-banner-view-all"
                className="inline-flex min-h-8 items-center gap-1 rounded-full bg-surface-ivory px-3.5 py-1 text-xs font-bold text-ink-plum transition-colors hover:bg-canvas-peach focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <span>{annCopy.bannerViewAll}</span>
                <ArrowRight className="size-3.5 text-accent-terracotta" />
              </Link>
              <button
                type="button"
                onClick={handleDismissAnnouncementBanner}
                aria-label={annCopy.bannerDismissAria}
                data-testid="dismiss-announcement-banner-btn"
                className="inline-flex size-8 items-center justify-center rounded-full border border-white/25 bg-white/10 text-white transition-colors hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <X className="size-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content (with login-first redirect & clean Role-Based Route Guard) */}
      <main
        className={cn(
          "w-full min-w-0 flex-1",
          isLoginPage
            ? "pb-[env(safe-area-inset-bottom)]"
            : isTourActive
            ? "pb-[calc(21rem+env(safe-area-inset-bottom))] md:pb-12"
            : "pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:pb-12",
          !isHome && !isLoginPage && "mx-auto max-w-7xl px-4 pt-8 sm:px-6 lg:px-8"
        )}
      >
        {showAuthPending ? (
          <div className="relative">
            <div className="pointer-events-none max-h-[70vh] overflow-hidden opacity-0" aria-hidden="true">
              {children}
            </div>
            <div className="absolute inset-0 flex min-h-[55vh] flex-col items-center justify-center gap-3 px-4 py-12 text-center">
              <UnnatiMark size={36} />
              <p className="text-sm font-medium text-ink-body">
                {loginHeaderTagline}
              </p>
            </div>
          </div>
        ) : isAllowedRoute ? (
          children
        ) : (
          <div className="mx-auto max-w-2xl py-6 sm:py-10">
            <Card className="rounded-2xl border-border-warm bg-surface-ivory shadow-none">
              <CardHeader className="space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <Badge
                    variant="outline"
                    className="border-accent-blush bg-accent-blush/20 px-3 py-1 text-xs font-semibold text-ink-plum"
                  >
                    <LockKeyhole className="mr-1.5 size-3.5 text-accent-terracotta" />
                    {guardCopy.badge}
                  </Badge>
                  <span className="font-mono text-xs font-semibold text-muted-foreground">
                    {pathname}
                  </span>
                </div>
                <CardTitle className="font-serif text-2xl font-bold text-ink-plum">
                  {guardCopy.title}
                </CardTitle>
                <CardDescription className="text-sm leading-relaxed text-ink-body">
                  {guardCopy.subtitle}
                </CardDescription>
              </CardHeader>

              <CardContent className="space-y-5">
                <div className="grid gap-3 rounded-2xl border border-border-warm/80 bg-canvas-peach/60 p-4 text-sm sm:grid-cols-2">
                  <div>
                    <p className="text-xs font-medium text-muted-foreground">
                      {guardCopy.currentRoleLabel}
                    </p>
                    <p className="mt-1 font-semibold text-ink-plum">
                      {t.roles[effectiveRole]}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs font-medium text-muted-foreground">
                      {guardCopy.allowedRolesLabel}
                    </p>
                    <p className="mt-1 font-semibold text-ink-plum">
                      {allowedRoleLabels || t.roles.leader}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <Button
                    size="lg"
                    nativeButton={false}
                    render={<Link href={roleNav.defaultHome} />}
                    className="h-11 rounded-full bg-accent-terracotta px-5 text-sm font-semibold text-white hover:bg-ink-plum"
                  >
                    <span>{guardCopy.workspaceCta}</span>
                    <ArrowRight className="ml-1.5 size-4" />
                  </Button>
                  <Button
                    variant="outline"
                    size="lg"
                    nativeButton={false}
                    onClick={() => logout()}
                    render={<Link href="/login" />}
                    className="h-11 rounded-full border-border-warm px-5 text-sm font-semibold text-ink-plum hover:bg-canvas-peach"
                  >
                    <LogIn className="mr-1.5 size-4 text-accent-terracotta" />
                    <span>{guardCopy.switchRoleCta}</span>
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>
        )}
      </main>

      {/* Interactive Onboarding Tour & Companion Pill (workspace only) */}
      {!hideWorkspaceChrome && isSignedInSession && <TourWorkspaceMount />}

      {/* Warm Editorial Footer (hidden during initial auth check and on print/PDF) */}
      {!showAuthPending && <Footer hasMobileBottomNav={!hideWorkspaceChrome} />}

      {/* Mobile Bottom Navigation (role-filtered, hidden on /login and /buyer) */}
      {!hideWorkspaceChrome && (
        <nav
          aria-label="Primary mobile navigation"
          className="fixed inset-x-0 bottom-0 z-40 border-t border-border-warm bg-surface-ivory pb-[env(safe-area-inset-bottom)] md:hidden print:hidden"
        >
          <div className="grid grid-cols-5 gap-0.5 px-1 py-1.5">
            {mobilePrimaryNav.map((item) => {
              const Icon = item.icon;
              const isActive =
                item.href === "/"
                  ? pathname === "/"
                  : pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "flex min-h-13 flex-col items-center justify-center gap-0.5 rounded-xl px-0.5 py-1 text-center text-[10px] leading-tight font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum",
                    isActive
                      ? "bg-accent-terracotta text-white"
                      : "text-ink-body hover:bg-canvas-peach hover:text-ink-plum"
                  )}
                >
                  <Icon className="size-4 shrink-0" />
                  <span className="line-clamp-2 max-w-full break-words">
                    {t.nav[item.labelKey]}
                  </span>
                </Link>
              );
            })}

            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="relative flex min-h-13 flex-col items-center justify-center gap-0.5 rounded-xl px-0.5 py-1 text-center text-[10px] leading-tight font-semibold text-ink-body transition-colors hover:bg-canvas-peach hover:text-ink-plum focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum"
            >
              <Menu className="size-4 shrink-0" />
              {unreadAnnouncementCount > 0 && (
                <span
                  aria-label={`${unreadAnnouncementCount} unread`}
                  className="absolute top-1.5 right-3 inline-block size-2 rounded-full bg-accent-terracotta"
                />
              )}
              <span className="line-clamp-2 max-w-full break-words">
                {t.menuButtonLabel}
              </span>
            </button>
          </div>
        </nav>
      )}
    </div>
  );
}
