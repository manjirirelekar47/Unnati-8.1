"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  Box,
  CalendarCheck2,
  Check,
  Copy,
  Flame,
  FlameKindling,
  Gem,
  IndianRupee,
  Info,
  KeyRound,
  Layers,
  Loader2,
  MapPin,
  Package,
  Palette,
  Plus,
  RotateCcw,
  Ruler,
  Scissors,
  ShieldCheck,
  Shirt,
  ShoppingBag,
  ShoppingBasket,
  Sparkles,
  TrendingUp,
  UserRound,
  Users,
  UtensilsCrossed,
  Volume2,
  Wallet,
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
  const { locale, t } = useI18n();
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
  const [resettingDemo, setResettingDemo] = useState<boolean>(false);
  const [resetDemoNotice, setResetDemoNotice] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);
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
        PillIcon: Users,
      };
    }
    if (effectiveRole === "quality_checker") {
      return {
        title: copy.checker.title,
        subtitle: copy.checker.subtitle,
        image: "/images/profiles/qc-profile.webp",
        PillIcon: ShieldCheck,
      };
    }
    return {
      title: copy.member.title,
      subtitle: copy.member.subtitle,
      image: "/images/profiles/member-profile.webp",
      PillIcon: UserRound,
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

  const handleResetDemoFromProfile = async () => {
    if (resettingDemo) return;
    setResettingDemo(true);
    setResetDemoNotice(null);
    try {
      await apiClient.resetDemoData({
        role,
        locale,
        preserveAuth: true,
      });
      setResetDemoNotice({
        kind: "success",
        text: copy.demoSection.resetSuccess,
      });
      setReloadNonce((n) => n + 1);
      router.refresh();
    } catch {
      setResetDemoNotice({
        kind: "error",
        text: copy.demoSection.resetError,
      });
    } finally {
      setResettingDemo(false);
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
    <div className="space-y-6">
      {/* 1. Expanded 12-Skill Catalog + Category Pills + Custom Skill Entry */}
      <div className="space-y-4 rounded-2xl border border-[#F2E3DA] bg-[#FFF7F2]/70 p-4 sm:p-5">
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
                  "min-h-11 cursor-pointer rounded-full border px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum sm:min-h-9",
                  active
                    ? "border-accent-terracotta bg-accent-terracotta text-white shadow-xs"
                    : "border-[#EEDBD0] bg-[#FFFDFB] text-ink-plum hover:bg-[#FCECE4]/60"
                )}
              >
                {copy.skillCategoryLabels[catId]}
              </button>
            );
          })}
        </div>

        {/* 12 Visual Skill Cards */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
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
                  "relative flex min-h-32 cursor-pointer flex-col justify-between rounded-2xl border p-3.5 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum",
                  isSelected
                    ? "border-2 border-accent-terracotta bg-[#FDF1EA] shadow-sm"
                    : "border-[#EEDBD0] bg-[#FFFDFB] hover:border-accent-terracotta/55 hover:bg-[#FFF7F2]"
                )}
              >
                {/* Top-right speaker + circular checkmark badge */}
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    aria-label={`${copy.member.hearSkillLabel}: ${label}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      speakText(label, `skill-${skillId}`);
                    }}
                    className="inline-flex size-11 cursor-pointer items-center justify-center rounded-full border border-[#EEDBD0] bg-[#FFFDFB] text-ink-body transition-colors hover:border-accent-terracotta hover:text-accent-terracotta sm:size-7"
                  >
                    <Volume2 className="size-3.5" aria-hidden="true" />
                  </button>

                  {isSelected && (
                    <span
                      aria-hidden="true"
                      className="inline-flex size-6 items-center justify-center rounded-full bg-accent-terracotta text-white shadow-xs"
                    >
                      <Check className="size-3.5 stroke-[2.5]" />
                    </span>
                  )}
                </div>

                {/* Centered Warm Icon + Skill Name */}
                <div className="my-2 flex flex-col items-center text-center">
                  <span
                    className={cn(
                      "inline-flex size-10 items-center justify-center rounded-xl transition-colors",
                      isSelected
                        ? "bg-accent-terracotta text-white"
                        : "bg-[#FCECE4] text-[#A84A32]"
                    )}
                  >
                    <Icon className="size-5" aria-hidden="true" />
                  </span>
                  <p className="mt-2 text-[13px] leading-snug font-bold text-ink-plum">
                    {label}
                  </p>
                </div>

                {/* Compact Filled Terracotta Comfort Level Pills */}
                {isSelected && selectedItem ? (
                  <div
                    className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_minmax(0,1fr)] gap-1 pt-1"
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
                            "min-h-11 cursor-pointer rounded-full px-1.5 text-[10px] font-bold transition-colors sm:min-h-7 sm:px-1",
                            activeLevel
                              ? "bg-accent-terracotta text-white shadow-xs"
                              : "border border-[#EEDBD0] bg-[#FFFDFB] text-ink-plum hover:bg-[#FCECE4]/70"
                          )}
                        >
                          {copy.levelLabels[opt.level]}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="h-1" aria-hidden="true" />
                )}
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
                  className="flex flex-col justify-between gap-2 rounded-2xl border-2 border-accent-terracotta bg-[#FDF1EA] p-3"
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
                        className="inline-flex size-11 cursor-pointer items-center justify-center rounded-full border border-[#EEDBD0] bg-[#FFFDFB] text-ink-body hover:text-accent-terracotta sm:size-7"
                      >
                        <Volume2 className="size-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label={`${copy.member.removeSkillAria}: ${displayLabel}`}
                        onClick={() => toggleSkill(customItem.name)}
                        className="inline-flex size-11 cursor-pointer items-center justify-center rounded-full border border-[#EEDBD0] bg-[#FFFDFB] text-ink-plum hover:border-destructive hover:text-destructive sm:size-7"
                      >
                        <X className="size-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_minmax(0,1fr)] gap-1">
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
                            "min-h-11 cursor-pointer rounded-full px-1.5 text-[10px] font-bold transition-colors sm:min-h-7 sm:px-1",
                            activeLevel
                              ? "bg-accent-terracotta text-white"
                              : "border border-[#EEDBD0] bg-[#FFFDFB] text-ink-plum hover:bg-[#FCECE4]/70"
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
        <div className="rounded-2xl border border-[#EEDBD0] bg-[#FFFDFB] p-3.5">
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
              className="h-11 flex-1 rounded-xl border border-[#EEDBD0] bg-[#FFF9F5] px-3 text-sm text-ink-plum placeholder:text-muted-foreground focus:border-accent-terracotta focus:bg-[#FFFDFB] focus:outline-none focus:ring-2 focus:ring-accent-terracotta/20 sm:h-10"
            />
            <button
              type="button"
              data-testid="add-custom-skill-btn"
              onClick={handleAddCustomSkill}
              disabled={!customSkillInput.trim()}
              className="inline-flex h-11 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-accent-terracotta px-4 text-xs font-bold text-white transition-colors hover:bg-[#B8615B] disabled:cursor-not-allowed disabled:opacity-55 sm:h-10"
            >
              {copy.member.addSkillBtn}
            </button>
          </div>
        </div>
      </div>

      {/* Daily Hours — Sleek 3-Segment Pill Bar */}
      <div className="space-y-3 border-t border-[#F2E3DA] pt-5">
        <h2 className="font-sans text-base font-bold text-ink-plum">
          {copy.member.hoursTitle}
        </h2>
        <div className="grid grid-cols-3 gap-1.5 rounded-full border border-[#EEDBD0] bg-[#FFF7F2] p-1">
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
                  "min-h-11 cursor-pointer rounded-full px-2 py-2 text-xs font-bold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum sm:text-sm",
                  active
                    ? "bg-accent-terracotta text-white shadow-sm"
                    : "text-ink-body hover:bg-[#FCECE4]/60 hover:text-ink-plum"
                )}
              >
                {copy.hourLabels[opt.key]}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );

  const RolePillIcon = bannerConfig.PillIcon;

  return (
    <div
      className="mx-auto w-full max-w-3xl space-y-6"
      data-testid={`profile-view-${effectiveRole}`}
    >
      {/* Centered Page Heading Above Card */}
      <div className="mx-auto max-w-xl space-y-2 text-center">
        <span className="mx-auto inline-flex size-11 items-center justify-center rounded-2xl border border-[#EEDBD0] bg-[#FCECE4] text-[#A84A32] shadow-xs">
          <RolePillIcon className="size-5" aria-hidden="true" />
        </span>
        <h1 className="font-serif text-2xl font-bold tracking-tight text-ink-plum sm:text-3xl">
          {copy.setupHeading}
        </h1>
        <p className="text-xs leading-relaxed text-ink-body sm:text-sm">
          {copy.setupSubheading}
        </p>
      </div>

      {/* Unified Elevated Card with Floating Role Pill */}
      <div className="pt-3">
        <div
          data-testid="role-profile-card"
          className="relative rounded-3xl border border-[#EEDBD0] bg-[#FFFDFB] shadow-[0_14px_36px_-10px_rgba(130,58,38,0.12)]"
        >
          {/* Floating Overlapping Role Pill Badge */}
          <div className="relative z-20 -mt-5 mx-auto flex w-fit max-w-[calc(100%-2rem)] items-center gap-2 rounded-full bg-accent-terracotta px-5 py-2 text-center text-xs font-bold tracking-wide text-white shadow-sm">
            <RolePillIcon className="size-4 shrink-0" aria-hidden="true" />
            <span>{bannerConfig.title}</span>
          </div>

          {/* Richer Hero Banner Inside Card Top */}
          <div className="relative -mt-5 overflow-hidden rounded-t-3xl border-b border-[#F2E3DA] bg-gradient-to-br from-[#FFF4EC] via-[#FDECE1] to-[#FFF9F5] pt-8 sm:pt-9">
            <div className="relative z-10 w-full space-y-2 px-5 pb-3 sm:max-w-[58%] sm:px-7 sm:pb-7">
              {(profile?.display_name || demoAccountName) && (
                <span className="inline-flex max-w-full items-center truncate rounded-full border border-[#EEDBD0] bg-[#FFFDFB] px-3 py-1 text-xs font-bold text-ink-plum shadow-2xs">
                  {profile?.display_name || demoAccountName}
                </span>
              )}
              <h2 className="font-serif text-2xl font-bold tracking-tight text-ink-plum sm:text-3xl">
                {bannerConfig.title}
              </h2>
              <p className="text-sm leading-snug text-ink-body">
                {bannerConfig.subtitle}
              </p>
              <div className="pt-1">
                <Link
                  href="/progress"
                  data-testid="profile-my-progress-link"
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-[#D4978C] bg-[#FFFBF8] px-3.5 py-1.5 text-xs font-bold text-[#7A3533] shadow-2xs transition hover:bg-[#FDF0EB] sm:min-h-9"
                >
                  <TrendingUp className="size-3.5 shrink-0" />
                  <span>{t.nav.progress}</span>
                </Link>
              </div>
            </div>

            <div
              aria-hidden="true"
              className="pointer-events-none mx-4 mb-4 aspect-video overflow-hidden rounded-2xl border border-[#F2E3DA]/80 bg-[#FFFDFB]/60 sm:mx-0 sm:mb-0 sm:aspect-auto sm:rounded-none sm:border-0 sm:bg-transparent sm:absolute sm:inset-y-0 sm:right-0 sm:w-64 md:w-72"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={bannerConfig.image}
                alt={bannerConfig.title}
                className="h-full w-full object-contain sm:object-cover sm:object-right"
              />
              <div className="hidden sm:block sm:absolute sm:inset-y-0 sm:left-0 sm:w-16 sm:bg-gradient-to-r sm:from-[#FDECE1]/85 sm:to-transparent" />
            </div>
          </div>

          {/* Unified Card Body */}
          <div className="p-5 sm:p-7">
            {loading ? (
              <div className="space-y-4">
                <div className="h-44 animate-pulse rounded-2xl border border-[#F2E3DA] bg-[#FFF7F2]" />
                <div className="h-28 animate-pulse rounded-2xl border border-[#F2E3DA] bg-[#FFF7F2]" />
              </div>
            ) : loadError ? (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-destructive/40 bg-[#FFF7F2] p-4 text-sm text-destructive"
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
              <form onSubmit={handleSaveProfile} className="space-y-6">
                {/* A. MEMBER VIEW */}
                {effectiveRole === "member" && (
                  <>
                    {renderSkillsAndHoursSection()}

                    {/* Soft Sage-Green Availability Strip */}
                    <div className="border-t border-[#F2E3DA] pt-5">
                      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#CFE4D1] bg-[#EDF6EE] p-4 sm:p-5">
                        <div className="flex min-w-0 flex-1 items-start gap-3">
                          <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-white/85 text-[#244D32] shadow-2xs">
                            <CalendarCheck2 className="size-5" aria-hidden="true" />
                          </span>
                          <div className="min-w-0 space-y-0.5">
                            <h2 className="font-sans text-base font-bold text-[#1E4029]">
                              {copy.member.availabilityTitle}
                            </h2>
                            <p className="text-sm font-bold text-[#244D32]">
                              {availableForOrders
                                ? copy.member.availableOn
                                : copy.member.busyOff}
                            </p>
                            <p className="text-xs text-[#2E5939]">
                              {availableForOrders
                                ? copy.member.availableOnDesc
                                : copy.member.busyOffDesc}
                            </p>
                          </div>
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
                            availableForOrders ? "bg-[#244D32]" : "bg-[#CBB4A9]"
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
                    </div>

                    {/* Optional Member UPI ID with Rupee Icon & Info Helper */}
                    <div className="space-y-2 border-t border-[#F2E3DA] pt-5">
                      <label
                        htmlFor="member-upi-input"
                        className="block font-sans text-base font-bold text-ink-plum"
                      >
                        {copy.member.upiTitle}
                      </label>
                      <div className="flex h-12 items-center gap-2.5 rounded-xl border border-[#EEDBD0] bg-[#FFF7F2]/65 px-3 focus-within:border-accent-terracotta focus-within:bg-[#FFFDFB] focus-within:ring-2 focus-within:ring-accent-terracotta/20">
                        <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-[#FCECE4] text-[#A84A32]">
                          <IndianRupee className="size-4" aria-hidden="true" />
                        </span>
                        <input
                          id="member-upi-input"
                          type="text"
                          value={upiId}
                          onChange={(e) => setUpiId(e.target.value)}
                          placeholder={copy.member.upiPlaceholder}
                          className="h-full w-full bg-transparent text-sm font-medium text-ink-plum placeholder:text-muted-foreground focus:outline-none"
                        />
                      </div>
                      <p className="inline-flex items-center gap-1.5 text-xs text-ink-body">
                        <Info className="size-3.5 shrink-0 text-accent-terracotta" aria-hidden="true" />
                        <span>{copy.member.upiHelper}</span>
                      </p>
                    </div>
                  </>
                )}

                {/* B. LEADER VIEW */}
                {effectiveRole === "leader" && (
                  <>
                    <div className="space-y-4 rounded-2xl border border-[#F2E3DA] bg-[#FFF7F2]/70 p-4 sm:p-5">
                      {/* SHG Name with Users Icon */}
                      <div className="flex items-start gap-3">
                        <span className="mt-6 inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-[#FCECE4] text-[#A84A32]">
                          <Users className="size-4.5" aria-hidden="true" />
                        </span>
                        <div className="min-w-0 flex-1">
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
                            className="h-11 w-full rounded-xl border border-[#EEDBD0] bg-[#FFFDFB] px-3.5 text-sm font-medium text-ink-plum placeholder:text-muted-foreground focus:border-accent-terracotta focus:outline-none focus:ring-2 focus:ring-accent-terracotta/20"
                          />
                        </div>
                      </div>

                      {/* Village / Area with MapPin Icon */}
                      <div className="flex items-start gap-3">
                        <span className="mt-6 inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-[#FCECE4] text-[#A84A32]">
                          <MapPin className="size-4.5" aria-hidden="true" />
                        </span>
                        <div className="min-w-0 flex-1">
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
                            className="h-11 w-full rounded-xl border border-[#EEDBD0] bg-[#FFFDFB] px-3.5 text-sm font-medium text-ink-plum placeholder:text-muted-foreground focus:border-accent-terracotta focus:outline-none focus:ring-2 focus:ring-accent-terracotta/20"
                          />
                        </div>
                      </div>

                      {/* Group UPI ID with Wallet Icon + Info Helper */}
                      <div className="flex items-start gap-3">
                        <span className="mt-6 inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-[#FCECE4] text-[#A84A32]">
                          <Wallet className="size-4.5" aria-hidden="true" />
                        </span>
                        <div className="min-w-0 flex-1">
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
                            className="h-11 w-full rounded-xl border border-[#EEDBD0] bg-[#FFFDFB] px-3.5 text-sm font-medium text-ink-plum placeholder:text-muted-foreground focus:border-accent-terracotta focus:outline-none focus:ring-2 focus:ring-accent-terracotta/20"
                          />
                          <p className="mt-1.5 inline-flex items-center gap-1.5 text-xs text-ink-body">
                            <Info className="size-3.5 shrink-0 text-accent-terracotta" aria-hidden="true" />
                            <span>{copy.leader.groupUpiHelper}</span>
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Production Participation Toggle with Scissors Icon */}
                    <div className="space-y-3.5 border-t border-[#F2E3DA] pt-5">
                      <div className="flex items-start gap-3">
                        <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-[#FCECE4] text-[#A84A32]">
                          <Scissors className="size-4.5" aria-hidden="true" />
                        </span>
                        <div>
                          <h2 className="font-sans text-base font-bold text-ink-plum">
                            {copy.leader.productionTitle}
                          </h2>
                          <p className="mt-0.5 text-sm text-ink-body">
                            {copy.leader.productionQuestion}
                          </p>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-3 rounded-full border border-[#EEDBD0] bg-[#FFF7F2] p-1">
                        <button
                          type="button"
                          data-testid="leader-production-yes"
                          aria-pressed={doesProduction}
                          onClick={() => setDoesProduction(true)}
                          className={cn(
                            "inline-flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-full text-sm font-bold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum",
                            doesProduction
                              ? "bg-accent-terracotta text-white shadow-sm"
                              : "text-ink-body hover:bg-[#FCECE4]/60 hover:text-ink-plum"
                          )}
                        >
                          {doesProduction && <Check className="size-4 stroke-[2.5]" aria-hidden="true" />}
                          <span>{copy.leader.yesLabel}</span>
                        </button>
                        <button
                          type="button"
                          data-testid="leader-production-no"
                          aria-pressed={!doesProduction}
                          onClick={() => setDoesProduction(false)}
                          className={cn(
                            "inline-flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-full text-sm font-bold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum",
                            !doesProduction
                              ? "bg-accent-terracotta text-white shadow-sm"
                              : "text-ink-body hover:bg-[#FCECE4]/60 hover:text-ink-plum"
                          )}
                        >
                          {!doesProduction && <Check className="size-4 stroke-[2.5]" aria-hidden="true" />}
                          <span>{copy.leader.noLabel}</span>
                        </button>
                      </div>

                      {!doesProduction && (
                        <p className="rounded-2xl border border-[#F2E3DA] bg-[#FFF7F2] px-4 py-2.5 text-xs font-medium text-ink-plum">
                          {copy.leader.coordinatorOnlyNote}
                        </p>
                      )}
                    </div>

                    {doesProduction && renderSkillsAndHoursSection()}

                    {/* Synced Invite Codes Strip (Read-Only) */}
                    {profile?.invite_codes &&
                      Object.keys(profile.invite_codes).length > 0 && (
                        <div className="space-y-3 border-t border-[#F2E3DA] pt-5">
                          <div className="flex items-center gap-3">
                            <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-[#FCECE4] text-[#A84A32]">
                              <KeyRound className="size-4.5" aria-hidden="true" />
                            </span>
                            <h2 className="font-sans text-sm font-bold text-ink-plum">
                              {copy.leader.inviteStripTitle}
                            </h2>
                          </div>

                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
                                  className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-dashed border-accent-terracotta/50 bg-[#FFF7F2] px-3.5 py-3"
                                >
                                  <div className="min-w-0">
                                    <p className="text-[11px] font-semibold text-ink-body">
                                      {item.label}
                                    </p>
                                    <span className="mt-1 inline-block max-w-full truncate rounded-full border border-[#EEDBD0] bg-[#FFFDFB] px-2.5 py-0.5 font-mono text-xs font-bold text-ink-plum">
                                      {item.code}
                                    </span>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleCopyInviteCode(item.key, item.code)
                                    }
                                    className="inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-1 rounded-full border border-[#EEDBD0] bg-[#FFFDFB] px-3 text-xs font-bold text-ink-plum hover:bg-[#FCECE4] sm:min-h-9"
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
                    <div className="space-y-4 rounded-2xl border border-[#F2E3DA] bg-[#FFF7F2]/70 p-4 sm:p-5">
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
                                "relative flex min-h-30 cursor-pointer flex-col justify-between rounded-2xl border p-3.5 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum",
                                isSelected
                                  ? "border-2 border-accent-terracotta bg-[#FDF1EA] shadow-sm"
                                  : "border-[#EEDBD0] bg-[#FFFDFB] hover:border-accent-terracotta/55 hover:bg-[#FFF7F2]"
                              )}
                            >
                              <div className="flex items-start justify-between">
                                <span
                                  className={cn(
                                    "inline-flex size-10 items-center justify-center rounded-xl transition-colors",
                                    isSelected
                                      ? "bg-accent-terracotta text-white"
                                      : "bg-[#FCECE4] text-[#A84A32]"
                                  )}
                                >
                                  <Icon className="size-5" aria-hidden="true" />
                                </span>
                                {isSelected && (
                                  <span
                                    aria-hidden="true"
                                    className="inline-flex size-6 items-center justify-center rounded-full bg-accent-terracotta text-white shadow-xs"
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
                            "relative flex min-h-30 cursor-pointer flex-col justify-between rounded-2xl border p-3.5 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum",
                            showOtherSpecialtyInput || customSpecialties.length > 0
                              ? "border-2 border-accent-terracotta bg-[#FDF1EA] shadow-sm"
                              : "border-dashed border-[#EEDBD0] bg-[#FFFDFB] hover:border-accent-terracotta/60 hover:bg-[#FFF7F2]"
                          )}
                        >
                          <div className="flex items-start justify-between">
                            <span
                              className={cn(
                                "inline-flex size-10 items-center justify-center rounded-xl",
                                showOtherSpecialtyInput || customSpecialties.length > 0
                                  ? "bg-accent-terracotta text-white"
                                  : "bg-[#FCECE4] text-[#A84A32]"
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
                        <div className="space-y-3 rounded-2xl border border-[#EEDBD0] bg-[#FFFDFB] p-3.5">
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
                                className="h-11 flex-1 rounded-xl border border-[#EEDBD0] bg-[#FFF9F5] px-3 text-sm text-ink-plum placeholder:text-muted-foreground focus:border-accent-terracotta focus:bg-[#FFFDFB] focus:outline-none focus:ring-2 focus:ring-accent-terracotta/20 sm:h-10"
                              />
                              <button
                                type="button"
                                data-testid="add-custom-specialty-btn"
                                onClick={handleAddCustomSpecialty}
                                disabled={!customSpecialtyInput.trim()}
                                className="inline-flex h-11 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-accent-terracotta px-4 text-xs font-bold text-white transition-colors hover:bg-[#B8615B] disabled:cursor-not-allowed disabled:opacity-55 sm:h-10"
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
                                  className="inline-flex items-center gap-1.5 rounded-full border border-accent-terracotta/50 bg-[#FFF7F2] px-3 py-1 text-xs font-bold text-ink-plum"
                                >
                                  <span>{formatSkillOrSpecialtyDisplay(spec)}</span>
                                  <button
                                    type="button"
                                    aria-label={`${copy.member.removeSkillAria}: ${spec}`}
                                    onClick={() => toggleSpecialty(spec)}
                                    className="inline-flex min-h-11 min-w-11 -my-2 -mr-1 cursor-pointer items-center justify-center rounded-full text-ink-plum hover:text-destructive sm:m-0 sm:size-5 sm:min-h-0 sm:min-w-0"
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

                    {/* Soft Sage-Green Independent Inspector Callout Card */}
                    <div className="border-t border-[#F2E3DA] pt-5">
                      <div className="flex items-center gap-3 rounded-2xl border border-[#CFE4D1] bg-[#EDF6EE] p-4 text-sm font-bold text-[#244D32]">
                        <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-white/85 text-[#244D32] shadow-2xs">
                          <ShieldCheck className="size-5" aria-hidden="true" />
                        </span>
                        <span>{copy.checker.inspectorBadge}</span>
                      </div>
                    </div>

                    {/* Optional Q.C. UPI ID with Rupee Icon & Info Helper */}
                    <div className="space-y-2 border-t border-[#F2E3DA] pt-5">
                      <label
                        htmlFor="qc-upi-input"
                        className="block font-sans text-base font-bold text-ink-plum"
                      >
                        {copy.checker.upiTitle}
                      </label>
                      <div className="flex h-12 items-center gap-2.5 rounded-xl border border-[#EEDBD0] bg-[#FFF7F2]/65 px-3 focus-within:border-accent-terracotta focus-within:bg-[#FFFDFB] focus-within:ring-2 focus-within:ring-accent-terracotta/20">
                        <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-[#FCECE4] text-[#A84A32]">
                          <IndianRupee className="size-4" aria-hidden="true" />
                        </span>
                        <input
                          id="qc-upi-input"
                          type="text"
                          value={upiId}
                          onChange={(e) => setUpiId(e.target.value)}
                          placeholder={copy.checker.upiPlaceholder}
                          className="h-full w-full bg-transparent text-sm font-medium text-ink-plum placeholder:text-muted-foreground focus:outline-none"
                        />
                      </div>
                      <p className="inline-flex items-center gap-1.5 text-xs text-ink-body">
                        <Info className="size-3.5 shrink-0 text-accent-terracotta" aria-hidden="true" />
                        <span>{copy.checker.upiHelper}</span>
                      </p>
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
                    className="inline-flex w-full items-center gap-2 rounded-xl border border-[#CFE4D1] bg-[#EDF6EE] px-3.5 py-2.5 text-xs font-bold text-[#244D32]"
                  >
                    <Check className="size-4 shrink-0" aria-hidden="true" />
                    <span>{saveSuccess}</span>
                  </p>
                )}

                <button
                  type="submit"
                  disabled={saving}
                  data-testid="profile-save-cta"
                  className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-accent-terracotta px-6 py-3.5 text-base font-bold text-white shadow-md transition-all hover:-translate-y-0.5 hover:bg-[#B8615B] hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum disabled:translate-y-0 disabled:opacity-75"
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

            {!loading && !loadError && (
              <div
                data-testid="profile-demo-reset-section"
                className="mt-6 border-t border-[#F2E3DA] pt-5"
              >
                <div className="flex flex-col gap-3 rounded-2xl border border-[#EEDBD0] bg-[#FFF7F2]/65 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-ink-plum">
                      {copy.demoSection.title}
                    </p>
                    <p className="mt-0.5 text-xs text-ink-body">
                      {copy.demoSection.subtitle}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={resettingDemo}
                    onClick={() => void handleResetDemoFromProfile()}
                    data-testid="profile-reset-demo-btn"
                    className="inline-flex min-h-11 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-[#E6CFC3] bg-[#FFFDFB] px-4 py-2 text-xs font-semibold text-ink-body transition-colors hover:border-accent-terracotta/50 hover:text-ink-plum focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum disabled:cursor-wait disabled:opacity-60 sm:min-h-9"
                  >
                    <RotateCcw
                      className={`size-3.5 ${resettingDemo ? "animate-spin" : ""}`}
                      aria-hidden="true"
                    />
                    <span>
                      {resettingDemo
                        ? copy.demoSection.resettingBtn
                        : copy.demoSection.resetBtn}
                    </span>
                  </button>
                </div>

                {resetDemoNotice && (
                  <p
                    role="status"
                    aria-live="polite"
                    data-testid="profile-reset-toast"
                    className={`mt-2.5 inline-flex w-full items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold ${
                      resetDemoNotice.kind === "success"
                        ? "border-[#CFE4D1] bg-[#EDF6EE] text-[#244D32]"
                        : "border-destructive/40 bg-destructive/10 text-destructive"
                    }`}
                  >
                    {resetDemoNotice.kind === "success" ? (
                      <Check className="size-3.5 shrink-0" aria-hidden="true" />
                    ) : (
                      <AlertCircle className="size-3.5 shrink-0" aria-hidden="true" />
                    )}
                    <span>{resetDemoNotice.text}</span>
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
