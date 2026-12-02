"use client";

import React from "react";
import Link from "next/link";
import { ArrowLeft, Server } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { getApiConfig } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { NAV_ROUTES } from "@/lib/navigation";
import { useRole } from "@/lib/role-context";

interface ModulePlaceholderProps {
  routeHref: string;
}

export function ModulePlaceholder({ routeHref }: ModulePlaceholderProps) {
  const { t, locale } = useI18n();
  const { role } = useRole();
  const apiConfig = getApiConfig();

  const routeMeta = NAV_ROUTES.find((item) => item.href === routeHref);
  const title = routeMeta ? t.nav[routeMeta.labelKey] : routeHref;
  const Icon = routeMeta?.icon;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          {Icon && (
            <div className="flex size-12 items-center justify-center rounded-2xl bg-surface-ivory text-accent-terracotta border border-border-warm">
              <Icon className="size-6" />
            </div>
          )}
          <div>
            <h1 className="font-sans text-2xl font-bold tracking-tight text-ink-plum sm:text-3xl">
              {title}
            </h1>
            {routeMeta && (
              <p className="text-sm text-ink-body">{routeMeta.summary}</p>
            )}
          </div>
        </div>
        <Badge
          variant="outline"
          className="border-border-warm bg-surface-ivory px-3 py-1 text-xs font-semibold text-ink-plum"
        >
          {t.placeholder.statusBadge}
        </Badge>
      </div>

      <Card className="border-border-warm bg-surface-ivory shadow-none">
        <CardHeader className="space-y-1.5">
          <CardTitle className="font-sans text-lg font-semibold text-ink-plum">
            {t.placeholder.comingSoonTitle}
          </CardTitle>
          <CardDescription className="text-sm leading-relaxed text-ink-body">
            {t.placeholder.comingSoonBody}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid gap-3 rounded-2xl bg-canvas-peach/50 p-4 sm:grid-cols-2">
            <div>
              <p className="text-xs font-medium text-muted-foreground">
                {t.placeholder.ownerLabel}
              </p>
              <p className="mt-1 text-base font-semibold text-ink-plum">
                {routeMeta?.owner ?? "UNNATI Team"}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-muted-foreground">
                {t.placeholder.routeLabel}
              </p>
              <p className="mt-1 font-mono text-sm font-semibold text-ink-plum">
                {routeHref}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-canvas-peach/35 px-4 py-3 text-xs">
            <div className="flex items-center gap-2 text-ink-body">
              <Server className="size-4 text-accent-terracotta" />
              <span>
                API:{" "}
                <code className="font-mono font-semibold text-ink-plum">
                  {apiConfig.apiBaseUrl}
                </code>
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="secondary">Role: {t.roles[role]}</Badge>
              <Badge variant="secondary">Lang: {locale.toUpperCase()}</Badge>
              <Badge variant="outline">
                {apiConfig.mockMode ? t.mockModeBadge : t.liveModeBadge}
              </Badge>
            </div>
          </div>

          <div>
            <Button
              variant="outline"
              size="lg"
              className="h-11 rounded-full border-border-warm px-5 text-ink-plum hover:bg-canvas-peach"
              nativeButton={false}
              render={<Link href="/" />}
            >
              <ArrowLeft className="size-4" />
              {t.placeholder.backToOverview}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
