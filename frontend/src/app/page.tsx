"use client";

import React from "react";
import Link from "next/link";
import { ArrowRight, Sparkles } from "lucide-react";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useI18n } from "@/lib/i18n";
import { NAV_ROUTES } from "@/lib/navigation";
import { useRole } from "@/lib/role-context";

export default function DashboardPage() {
  const { t } = useI18n();
  const { role, isMockMode } = useRole();

  const coreModules = NAV_ROUTES.filter(
    (item) => item.href !== "/" && item.group === "core"
  );
  const partnerModules = NAV_ROUTES.filter(
    (item) => item.group === "planning" || item.group === "execution"
  );

  const summaryStats = [
    { label: t.dashboard.stats.activeOrders, value: "4", tone: "bg-[#FAE6DC] text-[#8F3518]" },
    { label: t.dashboard.stats.pendingProposals, value: "2", tone: "bg-[#F6ECD2] text-[#7D510D]" },
    { label: t.dashboard.stats.readyPayouts, value: "₹18,450", tone: "bg-[#E6EFE4] text-[#244D32]" },
    { label: t.dashboard.stats.activeMembers, value: "14", tone: "bg-secondary text-secondary-foreground" },
  ];

  const renderModuleGrid = (items: typeof NAV_ROUTES) => (
    <div className="grid gap-4 sm:grid-cols-2">
      {items.map((item) => {
        const Icon = item.icon;
        return (
          <Card
            key={item.href}
            className="border-border bg-card transition-shadow hover:shadow-sm"
          >
            <CardHeader className="pb-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-3">
                  <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-secondary text-primary">
                    <Icon className="size-5" />
                  </div>
                  <div>
                    <CardTitle className="text-base">{t.nav[item.labelKey]}</CardTitle>
                    <p className="font-mono text-xs text-muted-foreground">{item.href}</p>
                  </div>
                </div>
                <Badge variant="outline" className="text-xs font-medium">
                  {item.owner}
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-sm leading-relaxed text-muted-foreground">
                {item.summary}
              </p>
              <Button
                variant="outline"
                size="lg"
                className="h-11 w-full justify-between rounded-xl"
                nativeButton={false}
                render={<Link href={item.href} />}
              >
                <span>{t.nav[item.labelKey]}</span>
                <ArrowRight className="size-4" />
              </Button>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );

  return (
    <div className="space-y-6">
      {/* Hero / Role Context Banner */}
      <Card className="border-border bg-gradient-to-br from-[#FFFDF9] via-[#FDF4E7] to-[#F7E8D8] shadow-xs">
        <CardHeader className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge className="gap-1.5 bg-primary px-3 py-1 text-xs text-primary-foreground">
              <Sparkles className="size-3.5" />
              {t.dashboard.activeRoleBanner}: {t.roles[role]}
            </Badge>
            {isMockMode && (
              <Badge variant="outline" className="border-[#E2C98A] bg-[#FBF2DB] text-[#7D510D]">
                {t.mockModeBadge}
              </Badge>
            )}
          </div>
          <CardTitle className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            {t.dashboard.welcomeTitle}
          </CardTitle>
          <CardDescription className="max-w-2xl text-sm leading-relaxed text-foreground/80 sm:text-base">
            {t.dashboard.welcomeSubtitle}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <Separator />
          <p className="text-xs text-muted-foreground">
            {t.roleDescriptions[role]} · {t.dashboard.mockNote}
          </p>
        </CardContent>
      </Card>

      {/* Summary Metric Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {summaryStats.map((stat) => (
          <Card key={stat.label} className="border-border bg-card shadow-xs">
            <CardContent className="p-4">
              <p className="text-xs font-medium text-muted-foreground">{stat.label}</p>
              <div className="mt-2 flex items-baseline justify-between">
                <span className="text-2xl font-bold tracking-tight text-foreground">
                  {stat.value}
                </span>
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${stat.tone}`}>
                  {t.mockModeBadge}
                </span>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Module Directory Tabs */}
      <Tabs defaultValue="core" className="space-y-4">
        <TabsList className="h-auto w-full flex-wrap justify-start gap-1 rounded-xl bg-muted/80 p-1 sm:w-fit">
          <TabsTrigger value="core" className="min-h-10 rounded-lg px-4 text-sm font-semibold">
            {t.dashboard.quickActionsTitle} ({coreModules.length})
          </TabsTrigger>
          <TabsTrigger value="partners" className="min-h-10 rounded-lg px-4 text-sm font-semibold">
            {t.dashboard.teammateModulesTitle} ({partnerModules.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="core">{renderModuleGrid(coreModules)}</TabsContent>
        <TabsContent value="partners">{renderModuleGrid(partnerModules)}</TabsContent>
      </Tabs>
    </div>
  );
}
