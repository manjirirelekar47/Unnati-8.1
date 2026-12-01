"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Globe, Menu, UserCheck } from "lucide-react";
import { cn } from "cn";
import { Badge } from "@/components/ui/badge";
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

const ROLE_BADGE_STYLES: Record<DemoRole, string> = {
  leader: "bg-[#FAE6DC] text-[#8F3518] border-[#E4B8A3]",
  member: "bg-[#E6EFE4] text-[#244D32] border-[#BDD3B9]",
  quality_checker: "bg-[#F6ECD2] text-[#7D510D] border-[#E2C98A]",
};

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { locale, setLocale, t } = useI18n();
  const { role, setRole, isMockMode } = useRole();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const mobilePrimaryNav = NAV_ROUTES.filter((item) => item.primaryMobile);

  const renderGroupedNavigation = (onNavigate?: () => void) => (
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
                    onClick={onNavigate}
                    className={cn(
                      "flex min-h-11 items-center justify-between gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors",
                      isActive
                        ? "bg-primary text-primary-foreground shadow-xs"
                        : "text-foreground/85 hover:bg-sidebar-accent hover:text-foreground"
                    )}
                  >
                    <span className="flex items-center gap-3">
                      <Icon className="size-4 shrink-0" />
                      <span>{t.nav[item.labelKey]}</span>
                    </span>
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 text-[11px] font-medium",
                        isActive
                          ? "bg-primary-foreground/20 text-primary-foreground"
                          : "bg-muted text-muted-foreground"
                      )}
                    >
                      {item.owner}
                    </span>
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
    <div className="min-h-screen bg-background text-foreground">
      {/* Top Sticky Header */}
      <header className="sticky top-0 z-40 border-b border-border bg-card/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 lg:px-6">
          {/* Left: Brand & SHG identity */}
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="flex min-h-11 items-center gap-3 rounded-xl pr-2 transition-opacity hover:opacity-90"
            >
              <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary text-lg font-bold text-primary-foreground shadow-xs">
                उ
              </div>
              <div className="leading-tight">
                <div className="flex items-center gap-2">
                  <span className="text-lg font-bold tracking-tight text-foreground">
                    {t.brandName}
                  </span>
                  <Badge
                    variant="outline"
                    className={cn(
                      "text-[10px] font-semibold tracking-wide",
                      isMockMode
                        ? "border-[#E2C98A] bg-[#FBF2DB] text-[#7D510D]"
                        : "border-[#BDD3B9] bg-[#E6EFE4] text-[#244D32]"
                    )}
                  >
                    {isMockMode ? t.mockModeBadge : t.liveModeBadge}
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground">{t.shgGroupName}</p>
              </div>
            </Link>
          </div>

          {/* Right: Language Switcher + Demo Role Switcher + Mobile Drawer Trigger */}
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            {/* Language Switcher (English | मराठी | हिंदी) */}
            <div
              className="flex items-center rounded-xl border border-border bg-muted/70 p-1"
              role="group"
              aria-label={t.languageLabel}
            >
              <Globe className="mx-1.5 hidden size-4 text-muted-foreground sm:block" />
              {LOCALE_OPTIONS.map((option) => {
                const active = locale === option.code;
                return (
                  <button
                    key={option.code}
                    type="button"
                    onClick={() => setLocale(option.code as Locale)}
                    aria-pressed={active}
                    className={cn(
                      "min-h-9 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors sm:px-3 sm:text-sm",
                      active
                        ? "bg-primary text-primary-foreground shadow-xs"
                        : "text-foreground/80 hover:bg-card hover:text-foreground"
                    )}
                  >
                    {option.nativeLabel}
                  </button>
                );
              })}
            </div>

            {/* Demo Role Switcher (Leader | Member | Quality Checker) */}
            <div className="flex items-center gap-1.5">
              <Select
                value={role}
                onValueChange={(value) => {
                  if (value) setRole(value as DemoRole);
                }}
              >
                <SelectTrigger
                  aria-label={t.roleLabel}
                  className={cn(
                    "h-11 min-w-[148px] rounded-xl border px-3 text-xs font-semibold sm:min-w-[172px] sm:text-sm",
                    ROLE_BADGE_STYLES[role]
                  )}
                >
                  <span className="flex items-center gap-2">
                    <UserCheck className="size-4 shrink-0" />
                    <SelectValue>{t.roles[role]}</SelectValue>
                  </span>
                </SelectTrigger>
                <SelectContent align="end" className="min-w-[200px]">
                  {DEMO_ROLES.map((roleKey) => (
                    <SelectItem key={roleKey} value={roleKey} className="min-h-10">
                      {t.roles[roleKey]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Mobile full navigation sheet */}
            <div className="md:hidden">
              <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
                <SheetTrigger
                  render={
                    <Button
                      variant="outline"
                      size="lg"
                      className="h-11 rounded-xl border-border bg-card px-3"
                      aria-label={t.menuButtonLabel}
                    />
                  }
                >
                  <Menu className="size-5" />
                  <span className="sr-only sm:not-sr-only">{t.menuButtonLabel}</span>
                </SheetTrigger>
                <SheetContent side="left" className="w-[85vw] max-w-xs bg-sidebar p-0">
                  <SheetHeader className="border-b border-sidebar-border px-4 py-4">
                    <SheetTitle className="flex items-center gap-2 text-base font-bold">
                      <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-sm text-primary-foreground">
                        उ
                      </span>
                      {t.brandName}
                    </SheetTitle>
                    <SheetDescription className="text-xs text-muted-foreground">
                      {t.brandTagline}
                    </SheetDescription>
                  </SheetHeader>
                  <div className="flex-1 overflow-y-auto px-3 py-4">
                    {renderGroupedNavigation(() => setMobileMenuOpen(false))}
                  </div>
                </SheetContent>
              </Sheet>
            </div>
          </div>
        </div>
      </header>

      {/* Main Responsive Layout: Sidebar (Desktop) + Content */}
      <div className="mx-auto flex max-w-7xl">
        <aside className="hidden w-68 shrink-0 border-r border-border bg-sidebar/70 md:block">
          <div className="sticky top-[73px] max-h-[calc(100vh-73px)] overflow-y-auto px-3 py-5">
            {renderGroupedNavigation()}
            <Separator className="my-5" />
            <div className="rounded-xl border border-border bg-card p-3.5 text-xs">
              <p className="font-semibold text-foreground">{t.roles[role]}</p>
              <p className="mt-1 leading-relaxed text-muted-foreground">
                {t.roleDescriptions[role]}
              </p>
            </div>
          </div>
        </aside>

        <main className="min-w-0 flex-1 px-4 pt-5 pb-24 sm:px-6 md:pb-10 lg:px-8">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Primary mobile navigation"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card/95 backdrop-blur-sm md:hidden"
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
                  "flex min-h-13 flex-col items-center justify-center gap-1 rounded-xl px-1 py-1.5 text-[11px] font-semibold transition-colors",
                  isActive
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                )}
              >
                <Icon className="size-4 shrink-0" />
                <span className="truncate max-w-full">{t.nav[item.labelKey]}</span>
              </Link>
            );
          })}

          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="flex min-h-13 flex-col items-center justify-center gap-1 rounded-xl px-1 py-1.5 text-[11px] font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <Menu className="size-4 shrink-0" />
            <span>{t.menuButtonLabel}</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
