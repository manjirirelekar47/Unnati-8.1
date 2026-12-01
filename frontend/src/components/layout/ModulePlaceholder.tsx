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
import { Separator } from "@/components/ui/separator";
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
            <div className="flex size-12 items-center justify-center rounded-2xl bg-secondary text-primary">
              <Icon className="size-6" />
            </div>
          )}
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              {title}
            </h1>
            {routeMeta && (
              <p className="text-sm text-muted-foreground">{routeMeta.summary}</p>
            )}
          </div>
        </div>
        <Badge variant="outline" className="border-[#BDD3B9] bg-[#E6EFE4] px-3 py-1 text-xs font-semibold text-[#244D32]">
          {t.placeholder.statusBadge}
        </Badge>
      </div>

      <Card className="border-border bg-card shadow-xs">
        <CardHeader>
          <CardTitle className="text-lg">{t.placeholder.comingSoonTitle}</CardTitle>
          <CardDescription className="text-sm leading-relaxed">
            {t.placeholder.comingSoonBody}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-border bg-muted/40 p-3.5">
              <p className="text-xs font-medium text-muted-foreground">
                {t.placeholder.ownerLabel}
              </p>
              <p className="mt-1 text-base font-semibold text-foreground">
                {routeMeta?.owner ?? "UNNATI Team"}
              </p>
            </div>
            <div className="rounded-xl border border-border bg-muted/40 p-3.5">
              <p className="text-xs font-medium text-muted-foreground">
                {t.placeholder.routeLabel}
              </p>
              <p className="mt-1 font-mono text-sm font-semibold text-foreground">
                {routeHref}
              </p>
            </div>
          </div>

          <Separator />

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-secondary/50 p-3.5 text-xs">
            <div className="flex items-center gap-2 text-foreground">
              <Server className="size-4 text-primary" />
              <span>
                API: <code className="font-mono font-semibold">{apiConfig.baseUrl}</code>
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

          <div className="pt-2">
            <Button
              variant="outline"
              size="lg"
              className="h-11 rounded-xl"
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
