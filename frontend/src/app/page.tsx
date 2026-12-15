"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  ArrowRight,
  Calculator,
  ClipboardList,
  LayoutGrid,
  Palette,
  ShieldCheck,
  Shirt,
  Users,
  UtensilsCrossed,
} from "lucide-react";
import { AsymmetricPhotoFrame } from "@/components/design-system/AsymmetricPhotoFrame";
import { EditorialCard } from "@/components/design-system/EditorialCard";
import { ProgressMetric } from "@/components/design-system/ProgressMetric";
import { WaveDivider } from "@/components/design-system/WaveDivider";
import { GroupInviteRosterCard } from "@/components/group/GroupInviteRosterCard";
import { apiClient, isMockModeEnabled } from "@/lib/api";
import { useTranslatedTextLookup } from "@/lib/dynamic-translate";
import { useI18n } from "@/lib/i18n";
import { useIsClientHydrated } from "@/lib/persisted-store";
import { usePageReadAloud } from "@/lib/read-aloud-context";
import { buildHomeReadAloudSummary } from "@/lib/read-aloud-summaries";
import { useRole } from "@/lib/role-context";
import { localizeUnitLabel } from "@/lib/workspace-pages-i18n";
import type { Order, OrderReadiness } from "@/types/api";

const PILLAR_ICONS = [
  <Calculator key="price" className="size-7" />,
  <ClipboardList key="record" className="size-7" />,
  <Users key="distribute" className="size-7" />,
  <ShieldCheck key="pay" className="size-7" />,
];

const HERO_CONTAINER_VARIANTS = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { staggerChildren: 0.08 },
  },
};

const HERO_ITEM_VARIANTS = {
  hidden: { opacity: 0, y: 12 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.4, ease: [0.22, 1, 0.36, 1] as const },
  },
};

export default function LandingPage() {
  const { t, locale } = useI18n();
  const { role, groupName, userProfile } = useRole();
  const isClientHydrated = useIsClientHydrated();
  const showLeaderInviteBand = isClientHydrated && role === "leader";
  const mockMode = isMockModeEnabled();

  const [activeOrder, setActiveOrder] = useState<Order | null>(null);
  const [ordersCount, setOrdersCount] = useState<number>(0);
  const [pendingProposalsCount, setPendingProposalsCount] = useState<number>(0);
  const [readiness, setReadiness] = useState<OrderReadiness | null>(null);
  const [loadingReadiness, setLoadingReadiness] = useState<boolean>(true);
  const [loadFailed, setLoadFailed] = useState<boolean>(false);
  const [reloadNonce, setReloadNonce] = useState<number>(0);
  const activeOrderTexts = useMemo(
    () => (activeOrder ? [activeOrder.title] : []),
    [activeOrder]
  );
  const tx = useTranslatedTextLookup(activeOrderTexts, locale);

  useEffect(() => {
    let active = true;
    const loadLandingData = async () => {
      setLoadingReadiness(true);
      setLoadFailed(false);
      try {
        const [orders, proposals] = await Promise.all([
          apiClient.listOrders({ role, locale }),
          apiClient.listProposals({ role, locale }).catch(() => []),
        ]);
        if (!active) return;

        setOrdersCount(orders.length);
        setPendingProposalsCount(
          proposals.filter((p) => p.status === "pending").length
        );
        const primaryOrder = orders[0] ?? null;
        setActiveOrder(primaryOrder);

        if (primaryOrder) {
          const orderReadiness = await apiClient
            .getOrderReadiness(primaryOrder.id, { role, locale })
            .catch(() => null);
          if (active) {
            setReadiness(orderReadiness);
          }
        } else {
          setReadiness(null);
        }
      } catch {
        if (!active) return;
        setActiveOrder(null);
        setReadiness(null);
        setLoadFailed(true);
      } finally {
        if (active) {
          setLoadingReadiness(false);
        }
      }
    };
    void loadLandingData();
    return () => {
      active = false;
    };
  }, [locale, reloadNonce, role]);

  const productionPct =
    readiness && readiness.ordered_quantity > 0
      ? Math.min(
          100,
          Math.round((readiness.logged_quantity / readiness.ordered_quantity) * 100)
        )
      : 0;
  const qualityPct =
    readiness && readiness.ordered_quantity > 0
      ? Math.min(
          100,
          Math.round((readiness.accepted_quantity / readiness.ordered_quantity) * 100)
        )
      : 0;
  const approvalPct = activeOrder
    ? activeOrder.quorumApproved
      ? 100
      : activeOrder.buyerPaid && activeOrder.qualityPassed
      ? 75
      : activeOrder.qualityPassed
      ? 50
      : 25
    : 0;

  const homeReadAloudText = useMemo(
    () =>
      buildHomeReadAloudSummary({
        locale,
        groupName: userProfile?.shg_name || groupName || "",
        role,
        ordersCount,
        activeOrderTitle: activeOrder ? tx(activeOrder.title) : undefined,
        productionPct,
        qualityPct,
        pendingProposalsCount,
        alertCount: readiness?.block_reasons?.length ?? 0,
        hasInviteCodes: Boolean(
          userProfile?.invite_codes &&
            Object.keys(userProfile.invite_codes).length > 0
        ),
      }),
    [
      activeOrder,
      groupName,
      locale,
      ordersCount,
      pendingProposalsCount,
      productionPct,
      qualityPct,
      readiness,
      role,
      tx,
      userProfile,
    ]
  );

  usePageReadAloud(homeReadAloudText);

  const categoryPills = [
    {
      id: "garments",
      label: t.landing.categoryPills.garments,
      icon: Shirt,
    },
    {
      id: "food",
      label: t.landing.categoryPills.food,
      icon: UtensilsCrossed,
    },
    {
      id: "crafts",
      label: t.landing.categoryPills.crafts,
      icon: Palette,
    },
    {
      id: "more",
      label: t.landing.categoryPills.more,
      icon: LayoutGrid,
    },
  ];

  const heroTitleLines = t.landing.heroTitle.split(/(?<=[.।])\s+/);

  return (
    <div className="bg-[#FAF3EE]">
      {/* 1. Warm Cream (#FAF3EE) — Hero with 3-panel collage + 4 category pills */}
      <section aria-labelledby="hero-heading" className="bg-[#FAF3EE]">
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 py-12 sm:px-6 md:py-16 lg:grid-cols-12 lg:gap-10 lg:px-8 lg:py-20">
          <motion.div
            variants={HERO_CONTAINER_VARIANTS}
            initial="hidden"
            animate="visible"
            className="min-w-0 space-y-6 lg:col-span-5"
          >
            <motion.p
              variants={HERO_ITEM_VARIANTS}
              className="text-xs font-semibold tracking-widest text-accent-terracotta uppercase sm:text-sm"
            >
              {t.landing.eyebrow}
            </motion.p>
            <motion.h1
              id="hero-heading"
              variants={HERO_ITEM_VARIANTS}
              className="font-serif text-4xl leading-[1.1] font-semibold tracking-tight text-ink-plum sm:text-5xl lg:text-[3.35rem]"
            >
              {heroTitleLines.map((line) => (
                <span key={line} className="block">
                  {line}
                </span>
              ))}
            </motion.h1>
            <motion.p
              variants={HERO_ITEM_VARIANTS}
              className="max-w-xl text-base leading-relaxed text-ink-body sm:text-lg"
            >
              {t.landing.heroSubtitle}
            </motion.p>
            <motion.div
              variants={HERO_ITEM_VARIANTS}
              className="flex flex-col gap-3 pt-2 sm:flex-row sm:flex-wrap sm:items-center"
            >
              <Link
                href={isClientHydrated && role === "member" ? "/work-offers" : "/orders"}
                data-testid="home-primary-cta"
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-accent-terracotta px-7 py-3 text-sm font-semibold text-white transition-opacity hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum focus-visible:ring-offset-2 sm:text-base"
              >
                <span>
                  {isClientHydrated && role === "member"
                    ? t.landing.memberPrimaryCta
                    : t.landing.primaryCta}
                </span>
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
              <Link
                href="/proposals"
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full border border-border-warm bg-surface-ivory px-7 py-3 text-sm font-semibold text-ink-plum transition-colors hover:bg-surface-ivory/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum focus-visible:ring-offset-2 sm:text-base"
              >
                <span>{t.landing.secondaryCta}</span>
              </Link>
            </motion.div>
          </motion.div>

          <div className="min-w-0 space-y-5 lg:col-span-7">
            <AsymmetricPhotoFrame
              panels={[
                {
                  src: "/images/shg-garments.jpg",
                  alt: "Women SHG artisans inspecting folded cotton garments",
                },
                {
                  src: "/images/shg-food.jpg",
                  alt: "Women SHG members packing homemade pickle jars and spice bowls",
                },
                {
                  src: "/images/shg-crafts.jpg",
                  alt: "Women SHG artisans weaving cane baskets and painting pottery",
                },
              ]}
            />

            {/* 4 ivory category pills on a single clean horizontal row on desktop */}
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1 lg:flex-nowrap">
              {categoryPills.map((pill) => {
                const Icon = pill.icon;
                return (
                  <div
                    key={pill.id}
                    className="inline-flex items-center justify-center gap-1.5 rounded-full border border-border-warm bg-surface-ivory px-3 py-1.5 text-center text-xs font-medium text-ink-plum lg:whitespace-nowrap"
                  >
                    <Icon
                      className="size-3.5 shrink-0 text-accent-terracotta"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <span>{pill.label}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
        <WaveDivider to="white" />
      </section>

      {/* 2 (Leader only). Warm White (#FFFDFB) — Group Invite & Keypad Roster Band */}
      {showLeaderInviteBand && (
        <div className="bg-[#FFFDFB]">
          <GroupInviteRosterCard />
          <WaveDivider to="cream" />
        </div>
      )}

      {/* How UNNATI Works (Cream #FAF3EE for Leader, Warm White #FFFDFB for Member/QC) */}
      <section
        aria-labelledby="how-heading"
        className={showLeaderInviteBand ? "bg-[#FAF3EE]" : "bg-[#FFFDFB]"}
      >
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 md:py-24 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <h2
              id="how-heading"
              className="font-sans text-3xl font-bold tracking-tight text-ink-plum sm:text-4xl"
            >
              {t.landing.howTitle}
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-ink-body sm:text-base">
              {t.landing.howSubtitle}
            </p>
          </div>

          <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {t.landing.steps.map((item, idx) => (
              <motion.article
                key={item.step}
                initial={{ opacity: 0, y: 16 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{
                  duration: 0.4,
                  delay: idx * 0.08,
                  ease: [0.22, 1, 0.36, 1],
                }}
                className={
                  showLeaderInviteBand
                    ? "rounded-2xl border border-[#EEDBD0] bg-white p-5 shadow-xs sm:p-7"
                    : "rounded-2xl border border-[#E6CFC3] bg-[#FAF3EE]/70 p-5 sm:p-7"
                }
              >
                <span
                  className={
                    showLeaderInviteBand
                      ? "inline-flex rounded-full bg-[#FAF3EE] px-3 py-1 font-sans text-xs font-bold text-ink-plum tabular-nums"
                      : "inline-flex rounded-full bg-white px-3 py-1 font-sans text-xs font-bold text-ink-plum tabular-nums"
                  }
                >
                  {item.step}
                </span>
                <h3 className="mt-4 font-sans text-lg font-semibold text-ink-plum">
                  {item.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-ink-body">
                  {item.description}
                </p>
              </motion.article>
            ))}
          </div>
        </div>
        <WaveDivider to={showLeaderInviteBand ? "white" : "cream"} />
      </section>

      {/* The Four Pillars of UNNATI (Warm White #FFFDFB for Leader, Cream #FAF3EE for Member/QC) */}
      <section
        aria-labelledby="pillars-heading"
        className={showLeaderInviteBand ? "bg-[#FFFDFB]" : "bg-[#FAF3EE]"}
      >
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 md:py-24 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <h2
              id="pillars-heading"
              className="font-sans text-3xl font-bold tracking-tight text-ink-plum sm:text-4xl"
            >
              {t.landing.pillarsTitle}
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-ink-body sm:text-base">
              {t.landing.pillarsSubtitle}
            </p>
          </div>

          <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {t.landing.pillars.map((pillar, index) => (
              <Link
                key={pillar.id}
                href={pillar.href}
                className="block rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum focus-visible:ring-offset-2"
              >
                <EditorialCard
                  title={pillar.title}
                  subtitle={pillar.subtitle}
                  icon={PILLAR_ICONS[index]}
                  surfaceClassName={
                    showLeaderInviteBand
                      ? "border-[#E6CFC3] bg-[#FAF3EE]/70 shadow-xs"
                      : "border-[#EEDBD0] bg-white shadow-xs"
                  }
                />
              </Link>
            ))}
          </div>
        </div>
        <WaveDivider to={showLeaderInviteBand ? "cream" : "white"} />
      </section>

      {/* Order Readiness (Cream #FAF3EE for Leader, Warm White #FFFDFB for Member/QC) */}
      <section
        aria-labelledby="readiness-heading"
        className={showLeaderInviteBand ? "bg-[#FAF3EE]" : "bg-[#FFFDFB]"}
      >
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 md:py-24 lg:px-8">
          <div
            className={`grid items-center gap-8 rounded-3xl border p-5 sm:p-10 lg:grid-cols-12 lg:gap-12 ${
              showLeaderInviteBand
                ? "border-[#EEDBD0] bg-white shadow-xs"
                : "border-[#E6CFC3] bg-[#FAF3EE]/75"
            }`}
          >
            <div className="min-w-0 space-y-3 lg:col-span-5">
              <h2
                id="readiness-heading"
                className="font-sans text-3xl font-bold tracking-tight text-ink-plum"
              >
                {t.landing.readinessTitle}
              </h2>
              <p className="text-sm leading-relaxed text-ink-body sm:text-base">
                {t.landing.readinessSubtitle}
              </p>
              {activeOrder && (
                <div className="pt-2 text-xs text-ink-body">
                  <span className="font-semibold text-ink-plum">
                    {tx(activeOrder.title)}
                  </span>{" "}
                  ·{" "}
                  <span className="tabular-nums">
                    {activeOrder.items
                      .map((it) => `${it.quantity} ${localizeUnitLabel(it.unit.label, locale)}`)
                      .join(", ")}
                  </span>
                </div>
              )}
              {mockMode && !loadFailed && (
                <p className="inline-flex w-fit items-center gap-1.5 rounded-full border border-border-warm bg-surface-ivory px-3 py-1 text-xs font-medium text-ink-plum">
                  {t.landing.readinessDemoNote}
                </p>
              )}
            </div>

            <div className="min-w-0 space-y-5 lg:col-span-7">
              {loadingReadiness ? (
                <div className="space-y-4">
                  <div className="h-6 w-full animate-pulse rounded-full bg-surface-ivory" />
                  <div className="h-6 w-full animate-pulse rounded-full bg-surface-ivory" />
                  <div className="h-6 w-full animate-pulse rounded-full bg-surface-ivory" />
                </div>
              ) : loadFailed ? (
                <div
                  role="alert"
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-destructive/40 bg-surface-ivory p-5 text-sm text-destructive"
                >
                  <span>{t.landing.readinessOfflineNote}</span>
                  <button
                    type="button"
                    onClick={() => setReloadNonce((n) => n + 1)}
                    className="min-h-11 cursor-pointer rounded-full border border-border-warm bg-canvas-peach px-4 py-1.5 text-xs font-semibold text-ink-plum hover:bg-canvas-peach/80 sm:min-h-8"
                  >
                    {locale === "mr"
                      ? "पुन्हा प्रयत्न करा"
                      : locale === "hi"
                      ? "पुनः प्रयास करें"
                      : locale === "kn"
                      ? "ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ"
                      : "Retry"}
                  </button>
                </div>
              ) : activeOrder && readiness ? (
                <>
                  <ProgressMetric
                    label={t.landing.readinessProduction}
                    percent={productionPct}
                    tone="terra"
                  />
                  <ProgressMetric
                    label={t.landing.readinessQuality}
                    percent={qualityPct}
                    tone="plum"
                  />
                  <ProgressMetric
                    label={t.landing.readinessPayout}
                    percent={approvalPct}
                    tone="terra"
                  />
                </>
              ) : (
                <p className="rounded-2xl bg-surface-ivory p-5 text-sm text-ink-body">
                  {t.landing.readinessEmpty}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Quiet Trust Footer */}
        <footer className="border-t border-border-warm bg-surface-ivory">
          <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 py-8 text-center sm:flex-row sm:px-6 sm:text-left lg:px-8">
            <p className="text-xs leading-relaxed text-ink-body sm:text-sm">
              {t.landing.footerTrust}
            </p>
            <p className="font-sans text-sm font-semibold tracking-wide text-ink-plum uppercase">
              {t.landing.footerMotto}
            </p>
          </div>
        </footer>
      </section>
    </div>
  );
}
