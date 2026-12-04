"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Users,
} from "lucide-react";
import { UnnatiMark } from "@/components/brand/UnnatiMark";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { apiClient } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import {
  type CanonicalRole,
  getLoginPageCopy,
  getRoleNavigation,
  normalizeRoleKey,
} from "@/lib/role-access";
import { useRole } from "@/lib/role-context";
import { cn } from "cn";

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
    displayName: "Sunita Deshmukh (Demo Leader)",
    demoOnly: true,
  },
  {
    memberId: "22222222-2222-4222-8222-000000000002",
    groupId: "11111111-1111-4111-8111-000000000001",
    role: "member",
    displayName: "Kavita Shinde (Demo Member)",
    demoOnly: true,
  },
  {
    memberId: "22222222-2222-4222-8222-000000000003",
    groupId: "11111111-1111-4111-8111-000000000001",
    role: "checker",
    displayName: "Meena Kulkarni (Demo Checker)",
    demoOnly: true,
  },
];

const ROLE_ORDER: CanonicalRole[] = ["leader", "member", "checker"];

const ROLE_ICONS: Record<CanonicalRole, React.ComponentType<{ className?: string }>> = {
  leader: UserCheck,
  member: ClipboardList,
  checker: ShieldCheck,
};

export default function DemoLoginPage() {
  const router = useRouter();
  const { locale } = useI18n();
  const { role, demoSessionActive, loginWithRole } = useRole();
  const copy = useMemo(() => getLoginPageCopy(locale), [locale]);
  const activeRoleKey = normalizeRoleKey(role);

  const [accounts, setAccounts] = useState<DemoAccountSummary[]>(FALLBACK_ACCOUNTS);
  const [usingFallback, setUsingFallback] = useState(false);

  useEffect(() => {
    let active = true;
    apiClient
      .getDemoAccounts()
      .then((res) => {
        if (!active || !res?.accounts?.length) return;
        const normalized: DemoAccountSummary[] = res.accounts.map((acc) => ({
          memberId: acc.memberId,
          groupId: acc.groupId,
          role: normalizeRoleKey(acc.role),
          displayName: acc.displayName,
          demoOnly: acc.demoOnly,
        }));
        setAccounts(normalized);
        setUsingFallback(false);
      })
      .catch(() => {
        if (active) {
          setAccounts(FALLBACK_ACCOUNTS);
          setUsingFallback(true);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const accountByRole = useMemo(() => {
    const map = new Map<CanonicalRole, DemoAccountSummary>();
    for (const acc of accounts) {
      if (!map.has(acc.role)) {
        map.set(acc.role, acc);
      }
    }
    return map;
  }, [accounts]);

  const handleSelectRole = (targetRole: CanonicalRole, displayName?: string) => {
    loginWithRole(targetRole, displayName);
    const { defaultHome } = getRoleNavigation(targetRole);
    router.push(defaultHome);
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
      <div className="mx-auto max-w-2xl text-center">
        <div className="inline-flex items-center gap-2 rounded-full border border-border-warm bg-surface-ivory px-3.5 py-1.5 text-xs font-semibold text-ink-plum">
          <UnnatiMark size={18} />
          <span>{copy.eyebrow}</span>
        </div>

        <h1 className="mt-4 font-serif text-3xl font-bold tracking-tight text-ink-plum sm:text-4xl">
          {copy.pageTitle}
        </h1>
        <p className="mt-3 text-base leading-relaxed text-ink-body">
          {copy.pageSubtitle}
        </p>

        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          <Badge
            variant="outline"
            className="border-accent-blush bg-accent-blush/20 px-3 py-1 text-xs font-semibold text-ink-plum"
          >
            <Sparkles className="mr-1.5 size-3.5 text-accent-terracotta" />
            {copy.demoDisclaimerBadge}
          </Badge>
          {usingFallback && (
            <Badge
              variant="outline"
              className="border-border-warm bg-surface-ivory px-3 py-1 text-xs text-ink-body"
            >
              {copy.offlineFallbackNote}
            </Badge>
          )}
        </div>
      </div>

      <div className="mt-8 grid gap-5 md:grid-cols-3">
        {ROLE_ORDER.map((roleKey) => {
          const cardCopy = copy.roleCards[roleKey];
          const Icon = ROLE_ICONS[roleKey];
          const liveAccount = accountByRole.get(roleKey);
          const isCurrent = demoSessionActive && activeRoleKey === roleKey;

          return (
            <Card
              key={roleKey}
              className={cn(
                "flex flex-col justify-between rounded-2xl border bg-surface-ivory shadow-none transition-colors",
                isCurrent
                  ? "border-accent-terracotta ring-1 ring-accent-terracotta/40"
                  : "border-border-warm hover:border-accent-terracotta/70"
              )}
            >
              <CardHeader className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex size-11 items-center justify-center rounded-2xl border border-border-warm bg-canvas-peach/80 text-accent-terracotta">
                    <Icon className="size-5" />
                  </div>
                  <Badge
                    variant="outline"
                    className={cn(
                      "px-2.5 py-0.5 text-[11px] font-semibold",
                      isCurrent
                        ? "border-accent-terracotta/40 bg-accent-blush/25 text-ink-plum"
                        : "border-border-warm bg-canvas-peach/60 text-ink-body"
                    )}
                  >
                    {isCurrent ? copy.activeBadge : cardCopy.workspaceBadge}
                  </Badge>
                </div>

                <div>
                  <CardTitle className="font-sans text-xl font-bold text-ink-plum">
                    {cardCopy.title}
                  </CardTitle>
                  <p className="mt-0.5 text-xs font-semibold tracking-wide text-accent-terracotta uppercase">
                    {cardCopy.subtitle}
                  </p>
                </div>

                <CardDescription className="text-sm leading-relaxed text-ink-body">
                  {cardCopy.description}
                </CardDescription>
              </CardHeader>

              <CardContent className="space-y-4 pt-0">
                {liveAccount?.displayName && (
                  <div className="flex items-center gap-2 rounded-xl border border-border-warm/80 bg-canvas-peach/50 px-3 py-2 text-xs text-ink-body">
                    <CheckCircle2 className="size-3.5 shrink-0 text-accent-terracotta" />
                    <span className="truncate font-medium text-ink-plum">
                      {liveAccount.displayName}
                    </span>
                  </div>
                )}

                <Button
                  type="button"
                  size="lg"
                  onClick={() =>
                    handleSelectRole(roleKey, liveAccount?.displayName)
                  }
                  className="h-11 w-full rounded-full bg-accent-terracotta text-sm font-semibold text-white hover:bg-ink-plum"
                >
                  <span>{cardCopy.cta}</span>
                  <ArrowRight className="ml-1.5 size-4" />
                </Button>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <div className="mt-8 flex flex-col items-center justify-between gap-4 rounded-2xl border border-border-warm bg-surface-ivory px-5 py-4 sm:flex-row">
        <div className="flex items-center gap-2.5 text-sm text-ink-body">
          <Users className="size-4 shrink-0 text-accent-terracotta" />
          <span>{copy.sharedGroupNote}</span>
        </div>

        <Button
          variant="outline"
          size="sm"
          nativeButton={false}
          render={<Link href="/" />}
          className="h-9 shrink-0 rounded-full border-border-warm px-4 text-xs font-semibold text-ink-plum hover:bg-canvas-peach"
        >
          <ArrowLeft className="mr-1.5 size-3.5" />
          {copy.backHome}
        </Button>
      </div>
    </div>
  );
}
