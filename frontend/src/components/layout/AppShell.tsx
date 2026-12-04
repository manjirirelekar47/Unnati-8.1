"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "framer-motion";
import { ChevronDown, Menu, UserCheck } from "lucide-react";
import { cn } from "cn";
import { UnnatiLogo } from "@/components/brand/UnnatiLogo";
import { UnnatiMark } from "@/components/brand/UnnatiMark";
import { Button } from "@/components/ui/button";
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
import { LOCALE_OPTIONS, type Locale, useI18n } from "@/lib/i18n";
import { NAV_GROUP_ORDER, NAV_ROUTES } from "@/lib/navigation";
import { DEMO_ROLES, type DemoRole, useRole } from "@/lib/role-context";

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { locale, setLocale, t } = useI18n();
  const { role, setRole, isMockMode } = useRole();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const moreMenuRef = useRef<HTMLDivElement>(null);

  const primaryDesktopNav = NAV_ROUTES.filter((item) => item.primaryDesktop);
  const partnerRoutes = NAV_ROUTES.filter(
    (item) => item.href !== "/" && !item.primaryDesktop
  );
  const mobilePrimaryNav = NAV_ROUTES.filter((item) => item.primaryMobile);
  const isHome = pathname === "/";

  const isPartnerRouteActive = partnerRoutes.some(
    (item) => pathname === item.href || pathname.startsWith(`${item.href}/`)
  );

  useEffect(() => {
    if (!moreOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (
        moreMenuRef.current &&
        !moreMenuRef.current.contains(event.target as Node)
      ) {
        setMoreOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMoreOpen(false);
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
        const items = NAV_ROUTES.filter((route) => route.group === groupKey);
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
    <div className="min-h-screen overflow-x-hidden bg-canvas-peach text-ink-body">
      {/* Single Sticky Solid Ivory Top Header */}
      <header className="sticky top-0 z-40 border-b border-border-warm bg-surface-ivory print:hidden">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
          {/* Left: Clean Brand Lockup */}
          <UnnatiLogo />

          {/* Center: Home + 4 Main Links + Clean "More" Dropdown for Teammate Routes */}
          <nav
            aria-label="Primary navigation"
            className="hidden items-center gap-1 lg:flex"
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
                    "relative inline-flex min-h-10 items-center rounded-full px-4 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum",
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

            <div className="relative" ref={moreMenuRef}>
              <button
                type="button"
                aria-expanded={moreOpen}
                aria-haspopup="menu"
                onClick={() => setMoreOpen((prev) => !prev)}
                className={cn(
                  "relative inline-flex min-h-10 items-center gap-1 rounded-full px-4 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum",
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
                  className="absolute right-0 z-50 mt-2 w-60 rounded-2xl border border-border-warm bg-surface-ivory p-2 shadow-sm"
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
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          </nav>

          {/* Right: Compact Language Switcher, Demo Role Switcher & Mobile Drawer */}
          <div className="flex items-center gap-2">
            <div
              className="inline-flex items-center rounded-full border border-border-warm bg-surface-ivory p-0.5"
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
                      "min-h-9 rounded-full px-2.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum sm:px-3",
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

            {isMockMode && (
              <Select
                value={role}
                onValueChange={(value) => {
                  if (value) setRole(value as DemoRole);
                }}
              >
                <SelectTrigger
                  aria-label={t.roleLabel}
                  className="h-10 min-w-[118px] rounded-full border-border-warm bg-canvas-peach/70 px-3 text-xs font-semibold text-ink-plum focus-visible:ring-2 focus-visible:ring-ink-plum sm:min-w-[136px] sm:text-sm"
                >
                  <span className="flex items-center gap-1.5">
                    <UserCheck className="size-3.5 shrink-0 text-accent-terracotta" />
                    <SelectValue>{t.roles[role]}</SelectValue>
                  </span>
                </SelectTrigger>
                <SelectContent
                  align="end"
                  className="min-w-[190px] border-border-warm bg-surface-ivory"
                >
                  {DEMO_ROLES.map((roleKey) => (
                    <SelectItem key={roleKey} value={roleKey} className="min-h-10">
                      {t.roles[roleKey]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}

            {/* Mobile/Tablet Drawer Trigger */}
            <div className="lg:hidden">
              <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
                <SheetTrigger
                  render={
                    <Button
                      variant="outline"
                      size="icon-lg"
                      className="size-10 rounded-full border-border-warm bg-surface-ivory text-ink-plum hover:bg-canvas-peach"
                      aria-label={t.menuButtonLabel}
                    />
                  }
                >
                  <Menu className="size-4" />
                </SheetTrigger>
                <SheetContent
                  side="left"
                  className="w-[86vw] max-w-xs border-border-warm bg-surface-ivory p-0"
                >
                  <SheetHeader className="border-b border-border-warm px-4 py-4">
                    <SheetTitle className="flex items-center gap-2.5 font-serif text-xl font-semibold text-ink-plum">
                      <UnnatiMark size={28} />
                      <span>{t.brandName}</span>
                    </SheetTitle>
                    <SheetDescription className="text-xs text-ink-body">
                      {t.brandTagline}
                    </SheetDescription>
                  </SheetHeader>
                  <div className="flex-1 overflow-y-auto px-3 py-4">
                    {renderDrawerNavigation()}
                    <Separator className="my-5 bg-border-warm" />
                    <div className="rounded-xl bg-canvas-peach/65 p-3.5 text-xs">
                      <p className="font-semibold text-ink-plum">
                        {t.roleLabel}: {t.roles[role]}
                      </p>
                      <p className="mt-1 leading-relaxed text-ink-body">
                        {t.roleDescriptions[role]}
                      </p>
                    </div>
                  </div>
                </SheetContent>
              </Sheet>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main
        className={cn(
          "min-w-0 pb-24 md:pb-12",
          !isHome && "mx-auto max-w-7xl px-4 pt-8 sm:px-6 lg:px-8"
        )}
      >
        {children}
      </main>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Primary mobile navigation"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-border-warm bg-surface-ivory md:hidden print:hidden"
      >
        <div className="grid grid-cols-5 gap-1 px-1.5 py-1.5">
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
                  "flex min-h-13 flex-col items-center justify-center gap-1 rounded-xl px-1 py-1.5 text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum",
                  isActive
                    ? "bg-accent-terracotta text-white"
                    : "text-ink-body hover:bg-canvas-peach hover:text-ink-plum"
                )}
              >
                <Icon className="size-4 shrink-0" />
                <span className="max-w-full truncate">{t.nav[item.labelKey]}</span>
              </Link>
            );
          })}

          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className="flex min-h-13 flex-col items-center justify-center gap-1 rounded-xl px-1 py-1.5 text-[11px] font-semibold text-ink-body transition-colors hover:bg-canvas-peach hover:text-ink-plum focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum"
          >
            <Menu className="size-4 shrink-0" />
            <span>{t.menuButtonLabel}</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
