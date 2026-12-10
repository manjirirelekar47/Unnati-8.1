"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  Box,
  Check,
  Copy,
  Flame,
  FlameKindling,
  Gem,
  KeyRound,
  Layers,
  Loader2,
  Package,
  Palette,
  Plus,
  Ruler,
  Scissors,
  ShieldCheck,
  Shirt,
  ShoppingBag,
  ShoppingBasket,
  Sparkles,
  UtensilsCrossed,
  Volume2,
  X,
} from "lucide-react";
import { apiClient } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import {
  DAILY_HOUR_OPTIONS,
  formatSkillOrSpecialtyDisplay,
  getProfilePageCopy,
  normalizeLoadedSkillsForProfile,
  PROFILE_SKILL_CATALOG,
  PROFILE_SKILL_IDS,
  type ProfileSkillId,
  QC_SPECIALTY_IDS,
  type QcSpecialtyId,
  SKILL_CATEGORY_IDS,
  type SkillCategoryId,
  SKILL_LEVEL_OPTIONS,
} from "@/lib/profile-i18n";
import {
  usePageReadAloud,
  useReadAloud,
} from "@/lib/read-aloud-context";
import { buildProfileReadAloudSummary } from "@/lib/read-aloud-summaries";
import { useRole } from "@/lib/role-context";
import { copyTextToClipboard } from "@/lib/share-slip";
import { cn } from "@/lib/utils";
import type {
  ProfileMeResponse,
  SkillLevelKey,
  SkillProficiencyItem,
} from "@/types/api";

const SKILL_ICONS: Record<ProfileSkillId, typeof Scissors> = {
  stitching_tailoring: Scissors,
  fabric_cutting: Ruler,
  embroidery_handwork: Sparkles,
  ironing_finishing: Shirt,
  handloom_weaving: Layers,
  spice_grinding: Flame,
  papad_pickles: UtensilsCrossed,
  terracotta_clay: Palette,
  candles_agarbatti: FlameKindling,
  crochet_jute: ShoppingBasket,
  jewelry_beadwork: Gem,
  packaging_labeling: Package,
};

const SPECIALTY_ICONS: Record<QcSpecialtyId, typeof Shirt> = {
  garments: Shirt,
  food: UtensilsCrossed,
  crafts: Palette,
  handloom_embroidery: Layers,
  jute_paper_bags: ShoppingBag,
  candles_agarbatti: FlameKindling,
  jewelry_beadwork: Gem,
  packaging_dispatch: Box,
};

const STANDARD_SPECIALTY_SET = new Set<string>(QC_SPECIALTY_IDS);
const STANDARD_SKILL_SET = new Set<string>(PROFILE_SKILL_IDS);

export function RoleProfileView() {
  const router = useRouter();
  const { locale } = useI18n();
  const { role, demoAccountName, groupName, setUserProfile } = useRole();
  const copy = useMemo(() => getProfilePageCopy(locale), [locale]);

  const [profile, setProfile] = useState<ProfileMeResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState<number>(0);

  // Editable form state synced from GET /api/profile/me
  const [skills, setSkills] = useState<SkillProficiencyItem[]>([]);
  const [skillCategory, setSkillCategory] = useState<SkillCategoryId>("all");
  const [customSkillInput, setCustomSkillInput] = useState<string>("");
  const [dailyHours, setDailyHours] = useState<number>(4.5);
  const [availableForOrders, setAvailableForOrders] = useState<boolean>(true);
  const [upiId, setUpiId] = useState<string>("");

  const [shgName, setShgName] = useState<string>("");
  const [villageArea, setVillageArea] = useState<string>("");
  const [groupUpiId, setGroupUpiId] = useState<string>("");
  const [doesProduction, setDoesProduction] = useState<boolean>(false);

  const [specialties, setSpecialties] = useState<string[]>([]);
  const [showOtherSpecialtyInput, setShowOtherSpecialtyInput] = useState<boolean>(false);
  const [customSpecialtyInput, setCustomSpecialtyInput] = useState<string>("");

  const [saving, setSaving] = useState<boolean>(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const { speak, stop, isSpeaking, isLoading, activeId } = useReadAloud();

  useEffect(() => {
    let active = true;
    apiClient
      .getMyProfile({ role, locale })
      .then((res) => {
        if (!active) return;
        setProfile(res);
        setUserProfile(res);
        setSkills(normalizeLoadedSkillsForProfile(res.skills ?? []));
        setDailyHours(Number(res.daily_hours || 4.5));
        setAvailableForOrders(Boolean(res.available_for_orders));
        setUpiId(res.upi_id ?? "");
        setShgName(res.shg_name || groupName || "");
        setVillageArea(res.village_area ?? "");
        setGroupUpiId(res.group_upi_id ?? "");
        setDoesProduction(Boolean(res.does_production));
        const loadedSpecs = res.inspection_specialties ?? [];
        setSpecialties(loadedSpecs);
        if (loadedSpecs.some((s) => !STANDARD_SPECIALTY_SET.has(s.trim().toLowerCase()))) {
          setShowOtherSpecialtyInput(true);
        }
        setLoadError(null);
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(
          err instanceof Error && err.message ? err.message : copy.loadError
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [copy.loadError, groupName, locale, reloadNonce, role, setUserProfile]);

  const effectiveRole: "leader" | "member" | "quality_checker" =
    profile?.role ?? role;

  const bannerConfig = useMemo(() => {
    if (effectiveRole === "leader") {
      return {
        title: copy.leader.title,
        subtitle: copy.leader.subtitle,
        image: "/images/profiles/leader-profile.webp",
      };
    }
    if (effectiveRole === "quality_checker") {
      return {
        title: copy.checker.title,
        subtitle: copy.checker.subtitle,
        image: "/images/profiles/qc-profile.webp",
      };
    }
    return {
      title: copy.member.title,
      subtitle: copy.member.subtitle,
      image: "/images/profiles/member-profile.webp",
    };
  }, [copy.checker, copy.leader, copy.member, effectiveRole]);

  const selectedSkillLabels = useMemo(
    () =>
      skills.map(
        (s) =>
          copy.skillLabels[s.name as ProfileSkillId] ??
          formatSkillOrSpecialtyDisplay(s.name)
      ),
    [copy.skillLabels, skills]
  );

  const selectedHoursLabel = useMemo(() => {
    const matched = DAILY_HOUR_OPTIONS.find((opt) => opt.hours === dailyHours);
    return matched ? copy.hourLabels[matched.key] : `${dailyHours} hrs`;
  }, [copy.hourLabels, dailyHours]);

  const selectedSpecialtyLabels = useMemo(
    () =>
      specialties.map(
        (sp) =>
          copy.specialtyLabels[sp.trim().toLowerCase() as QcSpecialtyId]?.title ??
          formatSkillOrSpecialtyDisplay(sp)
      ),
    [copy.specialtyLabels, specialties]
  );

  const profileSummaryText = useMemo(
    () =>
      buildProfileReadAloudSummary({
        locale,
        profile,
        roleTitle: bannerConfig.title,
        selectedSkillLabels,
        selectedHoursLabel,
        selectedSpecialtyLabels,
        availableForOrders,
        shgName,
        villageArea,
        doesProduction,
      }),
    [
      availableForOrders,
      bannerConfig.title,
      doesProduction,
      locale,
      profile,
      selectedHoursLabel,
      selectedSkillLabels,
      selectedSpecialtyLabels,
      shgName,
      villageArea,
    ]
  );

  // Sync live state directly to the single Header Read Aloud button
  usePageReadAloud(profileSummaryText);

  const speakText = useCallback(
    (text: string, id = "profile-skill") => {
      if ((isSpeaking || isLoading) && activeId === id) {
        stop();
        return;
      }
      void speak(text, id);
    },
    [activeId, isLoading, isSpeaking, speak, stop]
  );

  const toggleSkill = (skillName: string) => {
    setSaveError(null);
    setSaveSuccess(null);
    setSkills((prev) => {
      const exists = prev.some(
        (item) => item.name.trim().toLowerCase() === skillName.trim().toLowerCase()
      );
      if (exists) {
        return prev.filter(
          (item) => item.name.trim().toLowerCase() !== skillName.trim().toLowerCase()
        );
      }
      return [
        ...prev,
        { name: skillName, level: "experienced", score: 85 },
      ];
    });
  };

  const setSkillLevel = (
    skillName: string,
    level: SkillLevelKey,
    score: 60 | 85 | 100
  ) => {
    setSaveError(null);
    setSkills((prev) =>
      prev.map((item) =>
        item.name.trim().toLowerCase() === skillName.trim().toLowerCase()
          ? { ...item, level, score }
          : item
      )
    );
  };

  const handleAddCustomSkill = () => {
    const clean = customSkillInput.trim();
    if (!clean) return;
    setSaveError(null);
    setSaveSuccess(null);
    setSkills((prev) => {
      const exists = prev.some(
        (item) => item.name.trim().toLowerCase() === clean.toLowerCase()
      );
      if (exists) return prev;
      return [...prev, { name: clean, level: "experienced", score: 85 }];
    });
    setCustomSkillInput("");
  };

  const toggleSpecialty = (specId: string) => {
    setSaveError(null);
    setSaveSuccess(null);
    const norm = specId.trim().toLowerCase();
    setSpecialties((prev) =>
      prev.some((id) => id.trim().toLowerCase() === norm)
        ? prev.filter((id) => id.trim().toLowerCase() !== norm)
        : [...prev, norm]
    );
  };

  const handleAddCustomSpecialty = () => {
    const clean = customSpecialtyInput.trim();
    if (!clean) return;
    setSaveError(null);
    setSaveSuccess(null);
    const norm = clean.toLowerCase();
    setSpecialties((prev) =>
      prev.some((s) => s.trim().toLowerCase() === norm) ? prev : [...prev, clean]
    );
    setCustomSpecialtyInput("");
    setShowOtherSpecialtyInput(true);
  };

  const handleCopyInviteCode = async (key: string, code: string) => {
    const ok = await copyTextToClipboard(code);
    if (ok) {
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 2000);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaveError(null);
    setSaveSuccess(null);

    if (effectiveRole === "leader") {
      if (!shgName.trim()) {
        setSaveError(copy.leader.shgNameRequired);
        return;
      }
      if (!villageArea.trim()) {
        setSaveError(copy.leader.villageRequired);
        return;
      }
      if (!groupUpiId.trim()) {
        setSaveError(copy.leader.groupUpiRequired);
        return;
      }
    }

    setSaving(true);
    try {
      const payload =
        effectiveRole === "leader"
          ? {
              shg_name: shgName.trim(),
              village_area: villageArea.trim(),
              group_upi_id: groupUpiId.trim(),
              does_production: doesProduction,
              skills: doesProduction ? skills : [],
              daily_hours: doesProduction ? dailyHours : 4.5,
            }
          : effectiveRole === "quality_checker"
          ? {
              inspection_specialties: specialties,
              upi_id: upiId.trim() || null,
            }
          : {
              skills,
              daily_hours: dailyHours,
              available_for_orders: availableForOrders,
              upi_id: upiId.trim() || null,
            };

      const saved = await apiClient.updateMyProfile(payload, { role, locale });
      setProfile(saved);
      setUserProfile(saved);
      setSaveSuccess(copy.savedToast);

      window.setTimeout(() => {
        if (effectiveRole === "member") {
          router.push("/orders");
        } else if (effectiveRole === "quality_checker") {
          router.push("/quality");
        } else {
          router.push("/");
        }
      }, 350);
    } catch (err) {
      setSaveError(
        err instanceof Error && err.message ? err.message : copy.saveError
      );
      setSaving(false);
    }
  };

  const visibleCatalogSkills = useMemo(
    () =>
      skillCategory === "all"
        ? PROFILE_SKILL_CATALOG
        : PROFILE_SKILL_CATALOG.filter((item) => item.category === skillCategory),
    [skillCategory]
  );

  const customSkills = useMemo(
    () =>
      skills.filter(
        (item) => !STANDARD_SKILL_SET.has(item.name.trim().toLowerCase())
      ),
    [skills]
  );

  const customSpecialties = useMemo(
    () =>
      specialties.filter(
        (sp) => !STANDARD_SPECIALTY_SET.has(sp.trim().toLowerCase())
      ),
    [specialties]
  );

  const renderSkillsAndHoursSection = () => (
    <>
      {/* 1. Expanded 12-Skill Catalog + Category Pills + Custom Skill Entry */}
      <div className="space-y-4 rounded-2xl border border-border-warm bg-surface-ivory p-4 shadow-xs sm:p-5">
        <div>
          <h2 className="font-sans text-base font-bold text-ink-plum">
            {copy.member.skillsTitle}
          </h2>
          <p className="mt-0.5 text-xs text-ink-body">
            {copy.member.skillsHint}
          </p>
        </div>

        {/* Category Filter Pills */}
        <div
          className="flex flex-wrap gap-1.5"
          role="group"
          aria-label="Skill categories"
        >
          {SKILL_CATEGORY_IDS.map((catId) => {
            const active = skillCategory === catId;
            return (
              <button
                key={catId}
                type="button"
                data-testid={`skill-category-pill-${catId}`}
                aria-pressed={active}
                onClick={() => setSkillCategory(catId)}
                className={cn(
                  "min-h-8 cursor-pointer rounded-full border px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum",
                  active
                    ? "border-accent-terracotta bg-accent-terracotta text-white"
                    : "border-border-warm bg-canvas-peach/55 text-ink-plum hover:bg-canvas-peach"
                )}
              >
                {copy.skillCategoryLabels[catId]}
              </button>
            );
          })}
        </div>

        {/* 12 Visual Skill Cards */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {visibleCatalogSkills.map(({ id: skillId }) => {
            const Icon = SKILL_ICONS[skillId];
            const selectedItem = skills.find(
              (item) => item.name.trim().toLowerCase() === skillId
            );
            const isSelected = Boolean(selectedItem);
            const label = copy.skillLabels[skillId];

            return (
              <div
                key={skillId}
                role="button"
                tabIndex={0}
                aria-pressed={isSelected}
                data-testid={`profile-skill-card-${skillId}`}
                onClick={() => toggleSkill(skillId)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    toggleSkill(skillId);
                  }
                }}
                className={cn(
                  "relative flex min-h-28 cursor-pointer flex-col justify-between rounded-2xl border p-3 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum",
                  isSelected
                    ? "border-2 border-accent-terracotta bg-canvas-peach shadow-xs"
                    : "border-border-warm bg-surface-ivory hover:border-accent-terracotta/55 hover:bg-canvas-peach/40"
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <span
                    className={cn(
                      "inline-flex size-9 items-center justify-center rounded-xl",
                      isSelected
                        ? "bg-accent-terracotta text-white"
                        : "bg-canvas-peach text-accent-terracotta"
                    )}
                  >
                    <Icon className="size-4.5" aria-hidden="true" />
                  </span>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      aria-label={`${copy.member.hearSkillLabel}: ${label}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        speakText(label, `skill-${skillId}`);
                      }}
                      className="inline-flex size-7 cursor-pointer items-center justify-center rounded-full border border-border-warm/60 bg-surface-ivory text-ink-body transition-colors hover:border-accent-terracotta hover:text-accent-terracotta"
                    >
                      <Volume2 className="size-3.5" aria-hidden="true" />
                    </button>

                    {isSelected && (
                      <span
                        aria-hidden="true"
                        className="inline-flex size-6 items-center justify-center rounded-full bg-accent-terracotta text-white"
                      >
                        <Check className="size-3.5 stroke-[2.5]" />
                      </span>
                    )}
                  </div>
                </div>

                <div className="mt-2 space-y-2">
                  <p className="text-sm leading-snug font-bold text-ink-plum">
                    {label}
                  </p>

                  {isSelected && selectedItem && (
                    <div
                      className="grid grid-cols-3 gap-1"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {SKILL_LEVEL_OPTIONS.map((opt) => {
                        const activeLevel = selectedItem.level === opt.level;
                        return (
                          <button
                            key={opt.level}
                            type="button"
                            data-testid={`skill-level-${skillId}-${opt.level}`}
                            onClick={() =>
                              setSkillLevel(skillId, opt.level, opt.score)
                            }
                            className={cn(
                              "min-h-7 cursor-pointer rounded-lg px-1 text-[10px] font-bold transition-colors",
                              activeLevel
                                ? "bg-ink-plum text-white"
                                : "border border-border-warm bg-surface-ivory text-ink-plum hover:bg-canvas-peach/60"
                            )}
                          >
                            {copy.levelLabels[opt.level]}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Selected Custom Skills Chips */}
        {customSkills.length > 0 && (
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {customSkills.map((customItem) => {
              const displayLabel = formatSkillOrSpecialtyDisplay(customItem.name);
              return (
                <div
                  key={customItem.name}
                  data-testid={`custom-skill-card-${customItem.name}`}
                  className="flex flex-col justify-between gap-2 rounded-2xl border-2 border-accent-terracotta bg-canvas-peach p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="rounded-full bg-accent-terracotta px-2 py-0.5 text-[10px] font-bold text-white">
                        {copy.member.customBadge}
                      </span>
                      <span className="truncate text-sm font-bold text-ink-plum">
                        {displayLabel}
                      </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        aria-label={`${copy.member.hearSkillLabel}: ${displayLabel}`}
                        onClick={() => speakText(displayLabel, `skill-${customItem.name}`)}
                        className="inline-flex size-7 cursor-pointer items-center justify-center rounded-full border border-border-warm bg-surface-ivory text-ink-body hover:text-accent-terracotta"
                      >
                        <Volume2 className="size-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label={`${copy.member.removeSkillAria}: ${displayLabel}`}
                        onClick={() => toggleSkill(customItem.name)}
                        className="inline-flex size-7 cursor-pointer items-center justify-center rounded-full border border-border-warm bg-surface-ivory text-ink-plum hover:border-destructive hover:text-destructive"
                      >
                        <X className="size-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {SKILL_LEVEL_OPTIONS.map((opt) => {
                      const activeLevel = customItem.level === opt.level;
                      return (
                        <button
                          key={opt.level}
                          type="button"
                          onClick={() =>
                            setSkillLevel(customItem.name, opt.level, opt.score)
                          }
                          className={cn(
                            "min-h-7 cursor-pointer rounded-lg px-1 text-[10px] font-bold transition-colors",
                            activeLevel
                              ? "bg-ink-plum text-white"
                              : "border border-border-warm bg-surface-ivory text-ink-plum hover:bg-canvas-peach/60"
                          )}
                        >
                          {copy.levelLabels[opt.level]}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Other — Add Custom Skill Input */}
        <div className="rounded-2xl border border-border-warm bg-canvas-peach/35 p-3.5">
          <label
            htmlFor="custom-skill-input"
            className="mb-1.5 block text-xs font-bold text-ink-plum"
          >
            {copy.member.otherSkillTitle}
          </label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              id="custom-skill-input"
              type="text"
              data-testid="custom-skill-input"
              value={customSkillInput}
              onChange={(e) => setCustomSkillInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleAddCustomSkill();
                }
              }}
              placeholder={copy.member.otherSkillPlaceholder}
              className="h-10 flex-1 rounded-xl border border-border-warm bg-surface-ivory px-3 text-sm text-ink-plum placeholder:text-muted-foreground focus:border-accent-terracotta focus:outline-none focus:ring-2 focus:ring-ink-plum/15"
            />
            <button
              type="button"
              data-testid="add-custom-skill-btn"
              onClick={handleAddCustomSkill}
              disabled={!customSkillInput.trim()}
              className="inline-flex h-10 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-accent-terracotta px-4 text-xs font-bold text-white transition-colors hover:bg-ink-plum disabled:cursor-not-allowed disabled:opacity-55"
            >
              {copy.member.addSkillBtn}
            </button>
          </div>
        </div>
      </div>

      {/* Daily Hours Pills */}
      <div className="space-y-3 rounded-2xl border border-border-warm bg-surface-ivory p-4 shadow-xs sm:p-5">
        <h2 className="font-sans text-base font-bold text-ink-plum">
          {copy.member.hoursTitle}
        </h2>
        <div className="grid grid-cols-3 gap-2.5">
          {DAILY_HOUR_OPTIONS.map((opt) => {
            const active = Math.abs(dailyHours - opt.hours) < 0.25;
            return (
              <button
                key={opt.key}
                type="button"
                data-testid={`daily-hours-${opt.key}`}
                aria-pressed={active}
                onClick={() => {
                  setSaveError(null);
                  setDailyHours(opt.hours);
                }}
                className={cn(
                  "min-h-12 cursor-pointer rounded-2xl border px-3 py-2.5 text-sm font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum",
                  active
                    ? "border-2 border-accent-terracotta bg-canvas-peach text-ink-plum"
                    : "border-border-warm bg-canvas-peach/35 text-ink-body hover:border-accent-terracotta/55 hover:bg-canvas-peach/65"
                )}
              >
                {copy.hourLabels[opt.key]}
              </button>
            );
          })}
        </div>
      </div>
    </>
  );

  return (
    <div
      className="mx-auto max-w-3xl space-y-5"
      data-testid={`profile-view-${effectiveRole}`}
    >
      {/* Role-Specific Editorial Header Banner with Crisp Right Illustration */}
      <div className="relative overflow-hidden rounded-2xl border border-border-warm bg-surface-ivory shadow-xs">
        <div className="relative z-10 max-w-[64%] space-y-1.5 p-5 sm:max-w-[62%] sm:p-6">
          {(profile?.display_name || demoAccountName) && (
            <span className="inline-flex items-center rounded-full border border-border-warm bg-canvas-peach px-3 py-0.5 text-xs font-bold text-ink-plum">
              {profile?.display_name || demoAccountName}
            </span>
          )}
          <h1 className="font-serif text-2xl font-bold tracking-tight text-ink-plum sm:text-3xl">
            {bannerConfig.title}
          </h1>
          <p className="text-sm leading-snug text-ink-body">
            {bannerConfig.subtitle}
          </p>
        </div>

        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 w-44 sm:w-64"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={bannerConfig.image}
            alt={bannerConfig.title}
            className="h-full w-full object-cover object-right"
          />
          <div className="absolute inset-y-0 left-0 w-20 bg-gradient-to-r from-[#FFFBF8] via-[#FFFBF8]/55 to-transparent sm:w-24" />
        </div>
      </div>

      {loading ? (
        <div className="space-y-4">
          <div className="h-44 animate-pulse rounded-2xl border border-border-warm bg-surface-ivory" />
          <div className="h-28 animate-pulse rounded-2xl border border-border-warm bg-surface-ivory" />
        </div>
      ) : loadError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-destructive/40 bg-surface-ivory p-4 text-sm text-destructive"
        >
          <span className="inline-flex items-center gap-2">
            <AlertCircle className="size-4 shrink-0" />
            <span>{loadError}</span>
          </span>
          <button
            type="button"
            onClick={() => {
              setLoadError(null);
              setLoading(true);
              setReloadNonce((n) => n + 1);
            }}
            className="min-h-9 cursor-pointer rounded-full border border-destructive/40 px-4 text-xs font-bold"
          >
            {copy.retryBtn}
          </button>
        </div>
      ) : (
        <form onSubmit={handleSaveProfile} className="space-y-4">
          {/* A. MEMBER VIEW */}
          {effectiveRole === "member" && (
            <>
              {renderSkillsAndHoursSection()}

              {/* Availability Card */}
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border-warm bg-surface-ivory p-4 shadow-xs sm:p-5">
                <div className="min-w-0 flex-1 space-y-0.5">
                  <h2 className="font-sans text-base font-bold text-ink-plum">
                    {copy.member.availabilityTitle}
                  </h2>
                  <p className="text-sm font-semibold text-[#244D32]">
                    {availableForOrders
                      ? copy.member.availableOn
                      : copy.member.busyOff}
                  </p>
                  <p className="text-xs text-ink-body">
                    {availableForOrders
                      ? copy.member.availableOnDesc
                      : copy.member.busyOffDesc}
                  </p>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={availableForOrders}
                  data-testid="profile-availability-switch"
                  onClick={() => {
                    setSaveError(null);
                    setAvailableForOrders((prev) => !prev);
                  }}
                  className={cn(
                    "relative inline-flex h-11 w-20 shrink-0 cursor-pointer items-center rounded-full p-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum",
                    availableForOrders ? "bg-[#244D32]" : "bg-[#DFBFB2]"
                  )}
                >
                  <span
                    className={cn(
                      "inline-block size-9 rounded-full bg-surface-ivory shadow-sm transition-transform",
                      availableForOrders ? "translate-x-9" : "translate-x-0"
                    )}
                  />
                </button>
              </div>

              {/* Optional UPI ID */}
              <div className="space-y-2 rounded-2xl border border-border-warm bg-surface-ivory p-4 shadow-xs sm:p-5">
                <label
                  htmlFor="member-upi-input"
                  className="block font-sans text-base font-bold text-ink-plum"
                >
                  {copy.member.upiTitle}
                </label>
                <input
                  id="member-upi-input"
                  type="text"
                  value={upiId}
                  onChange={(e) => setUpiId(e.target.value)}
                  placeholder={copy.member.upiPlaceholder}
                  className="h-12 w-full rounded-xl border border-border-warm bg-canvas-peach/35 px-3.5 text-sm font-medium text-ink-plum placeholder:text-muted-foreground focus:border-accent-terracotta focus:bg-surface-ivory focus:outline-none focus:ring-2 focus:ring-ink-plum/15"
                />
                <p className="text-xs text-ink-body">{copy.member.upiHelper}</p>
              </div>
            </>
          )}

          {/* B. LEADER VIEW */}
          {effectiveRole === "leader" && (
            <>
              <div className="space-y-4 rounded-2xl border border-border-warm bg-surface-ivory p-4 shadow-xs sm:p-5">
                <div>
                  <label
                    htmlFor="leader-shg-name"
                    className="mb-1 block text-sm font-bold text-ink-plum"
                  >
                    {copy.leader.shgNameLabel} *
                  </label>
                  <input
                    id="leader-shg-name"
                    type="text"
                    required
                    value={shgName}
                    onChange={(e) => {
                      setShgName(e.target.value);
                      setSaveError(null);
                    }}
                    placeholder={copy.leader.shgNamePlaceholder}
                    className="h-12 w-full rounded-xl border border-border-warm bg-canvas-peach/35 px-3.5 text-sm font-medium text-ink-plum placeholder:text-muted-foreground focus:border-accent-terracotta focus:bg-surface-ivory focus:outline-none focus:ring-2 focus:ring-ink-plum/15"
                  />
                </div>

                <div>
                  <label
                    htmlFor="leader-village-area"
                    className="mb-1 block text-sm font-bold text-ink-plum"
                  >
                    {copy.leader.villageLabel} *
                  </label>
                  <input
                    id="leader-village-area"
                    type="text"
                    required
                    value={villageArea}
                    onChange={(e) => {
                      setVillageArea(e.target.value);
                      setSaveError(null);
                    }}
                    placeholder={copy.leader.villagePlaceholder}
                    className="h-12 w-full rounded-xl border border-border-warm bg-canvas-peach/35 px-3.5 text-sm font-medium text-ink-plum placeholder:text-muted-foreground focus:border-accent-terracotta focus:bg-surface-ivory focus:outline-none focus:ring-2 focus:ring-ink-plum/15"
                  />
                </div>

                <div>
                  <label
                    htmlFor="leader-group-upi"
                    className="mb-1 block text-sm font-bold text-ink-plum"
                  >
                    {copy.leader.groupUpiLabel} *
                  </label>
                  <input
                    id="leader-group-upi"
                    type="text"
                    required
                    value={groupUpiId}
                    onChange={(e) => {
                      setGroupUpiId(e.target.value);
                      setSaveError(null);
                    }}
                    placeholder={copy.leader.groupUpiPlaceholder}
                    className="h-12 w-full rounded-xl border border-border-warm bg-canvas-peach/35 px-3.5 text-sm font-medium text-ink-plum placeholder:text-muted-foreground focus:border-accent-terracotta focus:bg-surface-ivory focus:outline-none focus:ring-2 focus:ring-ink-plum/15"
                  />
                  <p className="mt-1 text-xs text-ink-body">
                    {copy.leader.groupUpiHelper}
                  </p>
                </div>
              </div>

              {/* Production Participation Toggle */}
              <div className="space-y-3 rounded-2xl border border-border-warm bg-surface-ivory p-4 shadow-xs sm:p-5">
                <h2 className="font-sans text-base font-bold text-ink-plum">
                  {copy.leader.productionTitle}
                </h2>
                <p className="text-sm text-ink-body">
                  {copy.leader.productionQuestion}
                </p>

                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    data-testid="leader-production-yes"
                    aria-pressed={doesProduction}
                    onClick={() => setDoesProduction(true)}
                    className={cn(
                      "min-h-12 cursor-pointer rounded-2xl border text-sm font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum",
                      doesProduction
                        ? "border-2 border-accent-terracotta bg-canvas-peach text-ink-plum"
                        : "border-border-warm bg-canvas-peach/35 text-ink-body hover:border-accent-terracotta/55 hover:bg-canvas-peach/65"
                    )}
                  >
                    {copy.leader.yesLabel}
                  </button>
                  <button
                    type="button"
                    data-testid="leader-production-no"
                    aria-pressed={!doesProduction}
                    onClick={() => setDoesProduction(false)}
                    className={cn(
                      "min-h-12 cursor-pointer rounded-2xl border text-sm font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum",
                      !doesProduction
                        ? "border-2 border-accent-terracotta bg-canvas-peach text-ink-plum"
                        : "border-border-warm bg-canvas-peach/35 text-ink-body hover:border-accent-terracotta/55 hover:bg-canvas-peach/65"
                    )}
                  >
                    {copy.leader.noLabel}
                  </button>
                </div>

                {!doesProduction && (
                  <p className="rounded-xl border border-border-warm/70 bg-canvas-peach/45 px-3.5 py-2.5 text-xs font-medium text-ink-plum">
                    {copy.leader.coordinatorOnlyNote}
                  </p>
                )}
              </div>

              {doesProduction && renderSkillsAndHoursSection()}

              {/* Synced Invite Codes Strip (Read-Only) */}
              {profile?.invite_codes &&
                Object.keys(profile.invite_codes).length > 0 && (
                  <div className="space-y-3 rounded-2xl border border-border-warm bg-surface-ivory p-4 shadow-xs sm:p-5">
                    <div className="flex items-center gap-2">
                      <KeyRound className="size-4 text-accent-terracotta" aria-hidden="true" />
                      <h2 className="font-sans text-sm font-bold text-ink-plum">
                        {copy.leader.inviteStripTitle}
                      </h2>
                    </div>

                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      {(
                        [
                          {
                            key: "quality_checker",
                            label: copy.leader.qcCodeLabel,
                            code: profile.invite_codes.quality_checker,
                          },
                          {
                            key: "member",
                            label: copy.leader.memCodeLabel,
                            code: profile.invite_codes.member,
                          },
                        ] as const
                      )
                        .filter((item) => Boolean(item.code))
                        .map((item) => (
                          <div
                            key={item.key}
                            className="flex items-center justify-between gap-2 rounded-xl border border-dashed border-accent-terracotta/50 bg-canvas-peach/50 px-3 py-2.5"
                          >
                            <div className="min-w-0">
                              <p className="text-[11px] font-semibold text-ink-body">
                                {item.label}
                              </p>
                              <p className="truncate font-mono text-sm font-bold text-ink-plum">
                                {item.code}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                void handleCopyInviteCode(item.key, item.code)
                              }
                              className="inline-flex min-h-9 shrink-0 cursor-pointer items-center gap-1 rounded-full border border-border-warm bg-surface-ivory px-3 text-xs font-bold text-ink-plum hover:bg-canvas-peach"
                            >
                              {copiedKey === item.key ? (
                                <Check className="size-3.5 text-[#244D32]" />
                              ) : (
                                <Copy className="size-3.5" />
                              )}
                              <span>
                                {copiedKey === item.key
                                  ? copy.leader.copiedBtn
                                  : copy.leader.copyBtn}
                              </span>
                            </button>
                          </div>
                        ))}
                    </div>
                  </div>
                )}
            </>
          )}

          {/* C. QUALITY CHECKER VIEW (8 Cards + Card #9 Other) */}
          {effectiveRole === "quality_checker" && (
            <>
              <div className="space-y-4 rounded-2xl border border-border-warm bg-surface-ivory p-4 shadow-xs sm:p-5">
                <div>
                  <h2 className="font-sans text-base font-bold text-ink-plum">
                    {copy.checker.specialtiesTitle}
                  </h2>
                  <p className="mt-0.5 text-xs text-ink-body">
                    {copy.checker.specialtiesHint}
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">
                  {QC_SPECIALTY_IDS.map((specId) => {
                    const Icon = SPECIALTY_ICONS[specId];
                    const isSelected = specialties.some(
                      (s) => s.trim().toLowerCase() === specId
                    );
                    const specCopy = copy.specialtyLabels[specId];
                    return (
                      <button
                        key={specId}
                        type="button"
                        data-testid={`qc-specialty-${specId}`}
                        aria-pressed={isSelected}
                        onClick={() => toggleSpecialty(specId)}
                        className={cn(
                          "relative flex min-h-28 cursor-pointer flex-col justify-between rounded-2xl border p-3.5 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum",
                          isSelected
                            ? "border-2 border-accent-terracotta bg-canvas-peach shadow-xs"
                            : "border-border-warm bg-surface-ivory hover:border-accent-terracotta/55 hover:bg-canvas-peach/40"
                        )}
                      >
                        <div className="flex items-start justify-between">
                          <span
                            className={cn(
                              "inline-flex size-10 items-center justify-center rounded-xl",
                              isSelected
                                ? "bg-accent-terracotta text-white"
                                : "bg-canvas-peach text-accent-terracotta"
                            )}
                          >
                            <Icon className="size-5" aria-hidden="true" />
                          </span>
                          {isSelected && (
                            <span
                              aria-hidden="true"
                              className="inline-flex size-6 items-center justify-center rounded-full bg-accent-terracotta text-white"
                            >
                              <Check className="size-3.5 stroke-[2.5]" />
                            </span>
                          )}
                        </div>
                        <div className="mt-2.5">
                          <p className="text-sm leading-snug font-bold text-ink-plum">
                            {specCopy.title}
                          </p>
                          <p className="mt-0.5 text-xs leading-snug text-ink-body">
                            {specCopy.desc}
                          </p>
                        </div>
                      </button>
                    );
                  })}

                  {/* Card #9: Other (Specify Your Own) */}
                  <button
                    type="button"
                    data-testid="qc-specialty-other"
                    aria-pressed={showOtherSpecialtyInput || customSpecialties.length > 0}
                    onClick={() => setShowOtherSpecialtyInput((prev) => !prev)}
                    className={cn(
                      "relative flex min-h-28 cursor-pointer flex-col justify-between rounded-2xl border p-3.5 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum",
                      showOtherSpecialtyInput || customSpecialties.length > 0
                        ? "border-2 border-accent-terracotta bg-canvas-peach shadow-xs"
                        : "border-dashed border-border-warm bg-canvas-peach/25 hover:border-accent-terracotta/60 hover:bg-canvas-peach/45"
                    )}
                  >
                    <div className="flex items-start justify-between">
                      <span
                        className={cn(
                          "inline-flex size-10 items-center justify-center rounded-xl",
                          showOtherSpecialtyInput || customSpecialties.length > 0
                            ? "bg-accent-terracotta text-white"
                            : "bg-canvas-peach text-accent-terracotta"
                        )}
                      >
                        <Plus className="size-5" aria-hidden="true" />
                      </span>
                      {customSpecialties.length > 0 && (
                        <span className="inline-flex min-w-6 items-center justify-center rounded-full bg-accent-terracotta px-2 py-0.5 text-[11px] font-bold text-white">
                          {customSpecialties.length}
                        </span>
                      )}
                    </div>
                    <div className="mt-2.5">
                      <p className="text-sm leading-snug font-bold text-ink-plum">
                        {copy.checker.otherSpecialtyTitle}
                      </p>
                      <p className="mt-0.5 text-xs leading-snug text-ink-body">
                        {copy.checker.otherSpecialtyDesc}
                      </p>
                    </div>
                  </button>
                </div>

                {/* Inline Other Specialty Input + Removable Custom Pills */}
                {(showOtherSpecialtyInput || customSpecialties.length > 0) && (
                  <div className="space-y-3 rounded-2xl border border-border-warm bg-canvas-peach/35 p-3.5">
                    <div>
                      <label
                        htmlFor="qc-custom-specialty-input"
                        className="mb-1.5 block text-xs font-bold text-ink-plum"
                      >
                        {copy.checker.otherSpecialtyInputLabel}
                      </label>
                      <div className="flex flex-col gap-2 sm:flex-row">
                        <input
                          id="qc-custom-specialty-input"
                          type="text"
                          data-testid="qc-custom-specialty-input"
                          value={customSpecialtyInput}
                          onChange={(e) => setCustomSpecialtyInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              handleAddCustomSpecialty();
                            }
                          }}
                          placeholder={copy.checker.otherSpecialtyPlaceholder}
                          className="h-10 flex-1 rounded-xl border border-border-warm bg-surface-ivory px-3 text-sm text-ink-plum placeholder:text-muted-foreground focus:border-accent-terracotta focus:outline-none focus:ring-2 focus:ring-ink-plum/15"
                        />
                        <button
                          type="button"
                          data-testid="add-custom-specialty-btn"
                          onClick={handleAddCustomSpecialty}
                          disabled={!customSpecialtyInput.trim()}
                          className="inline-flex h-10 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-accent-terracotta px-4 text-xs font-bold text-white transition-colors hover:bg-ink-plum disabled:cursor-not-allowed disabled:opacity-55"
                        >
                          {copy.checker.addSpecialtyBtn}
                        </button>
                      </div>
                    </div>

                    {customSpecialties.length > 0 && (
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-ink-body">
                          {copy.checker.selectedCustomLabel}
                        </span>
                        {customSpecialties.map((spec) => (
                          <span
                            key={spec}
                            data-testid={`custom-specialty-pill-${spec}`}
                            className="inline-flex items-center gap-1.5 rounded-full border border-accent-terracotta/50 bg-surface-ivory px-3 py-1 text-xs font-bold text-ink-plum"
                          >
                            <span>{formatSkillOrSpecialtyDisplay(spec)}</span>
                            <button
                              type="button"
                              aria-label={`${copy.member.removeSkillAria}: ${spec}`}
                              onClick={() => toggleSpecialty(spec)}
                              className="inline-flex size-4 cursor-pointer items-center justify-center rounded-full text-ink-plum hover:text-destructive"
                            >
                              <X className="size-3" aria-hidden="true" />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Independent Inspector Badge */}
              <div className="inline-flex w-full items-center gap-2.5 rounded-2xl border border-[#BDD3B9] bg-[#E6EFE4] px-4 py-3 text-sm font-bold text-[#244D32]">
                <ShieldCheck className="size-5 shrink-0" aria-hidden="true" />
                <span>{copy.checker.inspectorBadge}</span>
              </div>

              {/* Optional Q.C. UPI ID */}
              <div className="space-y-2 rounded-2xl border border-border-warm bg-surface-ivory p-4 shadow-xs sm:p-5">
                <label
                  htmlFor="qc-upi-input"
                  className="block font-sans text-base font-bold text-ink-plum"
                >
                  {copy.checker.upiTitle}
                </label>
                <input
                  id="qc-upi-input"
                  type="text"
                  value={upiId}
                  onChange={(e) => setUpiId(e.target.value)}
                  placeholder={copy.checker.upiPlaceholder}
                  className="h-12 w-full rounded-xl border border-border-warm bg-canvas-peach/35 px-3.5 text-sm font-medium text-ink-plum placeholder:text-muted-foreground focus:border-accent-terracotta focus:bg-surface-ivory focus:outline-none focus:ring-2 focus:ring-ink-plum/15"
                />
                <p className="text-xs text-ink-body">{copy.checker.upiHelper}</p>
              </div>
            </>
          )}

          {saveError && (
            <p
              role="alert"
              className="rounded-xl border border-destructive/40 bg-destructive/10 px-3.5 py-2.5 text-xs font-semibold text-destructive"
            >
              {saveError}
            </p>
          )}

          {saveSuccess && (
            <p
              role="status"
              data-testid="profile-save-toast"
              className="inline-flex w-full items-center gap-2 rounded-xl border border-[#BDD3B9] bg-[#E6EFE4] px-3.5 py-2.5 text-xs font-bold text-[#244D32]"
            >
              <Check className="size-4 shrink-0" aria-hidden="true" />
              <span>{saveSuccess}</span>
            </p>
          )}

          <button
            type="submit"
            disabled={saving}
            data-testid="profile-save-cta"
            className="inline-flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-accent-terracotta px-6 text-base font-bold text-white shadow-sm transition-colors hover:bg-ink-plum focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum disabled:opacity-75"
          >
            {saving ? (
              <>
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                <span>{copy.savingLabel}</span>
              </>
            ) : (
              <>
                <span>
                  {effectiveRole === "leader"
                    ? copy.leader.saveCta
                    : effectiveRole === "quality_checker"
                    ? copy.checker.saveCta
                    : copy.member.saveCta}
                </span>
                <ArrowRight className="size-4" aria-hidden="true" />
              </>
            )}
          </button>
        </form>
      )}
    </div>
  );
}
