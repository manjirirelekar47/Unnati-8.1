import type { Locale } from "./i18n";
import type { Order, SkillLevelKey, SkillProficiencyItem } from "../types/api";

export type SkillCategoryId =
  | "all"
  | "textiles"
  | "food"
  | "crafts"
  | "packing";

export type ProfileSkillId =
  | "stitching_tailoring"
  | "fabric_cutting"
  | "embroidery_handwork"
  | "ironing_finishing"
  | "handloom_weaving"
  | "spice_grinding"
  | "papad_pickles"
  | "terracotta_clay"
  | "candles_agarbatti"
  | "crochet_jute"
  | "jewelry_beadwork"
  | "packaging_labeling";

export type QcSpecialtyId =
  | "garments"
  | "food"
  | "crafts"
  | "handloom_embroidery"
  | "jute_paper_bags"
  | "candles_agarbatti"
  | "jewelry_beadwork"
  | "packaging_dispatch";

export const SKILL_CATEGORY_IDS: SkillCategoryId[] = [
  "all",
  "textiles",
  "food",
  "crafts",
  "packing",
];

export const PROFILE_SKILL_CATALOG: Array<{
  id: ProfileSkillId;
  category: Exclude<SkillCategoryId, "all">;
}> = [
  { id: "stitching_tailoring", category: "textiles" },
  { id: "fabric_cutting", category: "textiles" },
  { id: "embroidery_handwork", category: "textiles" },
  { id: "ironing_finishing", category: "textiles" },
  { id: "handloom_weaving", category: "textiles" },
  { id: "spice_grinding", category: "food" },
  { id: "papad_pickles", category: "food" },
  { id: "terracotta_clay", category: "crafts" },
  { id: "candles_agarbatti", category: "crafts" },
  { id: "crochet_jute", category: "crafts" },
  { id: "jewelry_beadwork", category: "crafts" },
  { id: "packaging_labeling", category: "packing" },
];

export const PROFILE_SKILL_IDS: ProfileSkillId[] = PROFILE_SKILL_CATALOG.map(
  (item) => item.id
);

export const QC_SPECIALTY_IDS: QcSpecialtyId[] = [
  "garments",
  "food",
  "crafts",
  "handloom_embroidery",
  "jute_paper_bags",
  "candles_agarbatti",
  "jewelry_beadwork",
  "packaging_dispatch",
];

const LEGACY_TO_CATALOG_SKILL: Record<string, ProfileSkillId> = {
  stitching: "stitching_tailoring",
  tailoring: "stitching_tailoring",
  overlock: "stitching_tailoring",
  cutting: "fabric_cutting",
  embroidery: "embroidery_handwork",
  ironing: "ironing_finishing",
  finishing: "ironing_finishing",
  handloom: "handloom_weaving",
  weaving: "handloom_weaving",
  spice_grinding: "spice_grinding",
  food_prep: "papad_pickles",
  pickling: "papad_pickles",
  food_processing: "papad_pickles",
  roasting: "papad_pickles",
  jar_sealing: "papad_pickles",
  craft: "terracotta_clay",
  crafts: "terracotta_clay",
  pottery_painting: "terracotta_clay",
  basket_weaving: "crochet_jute",
  packaging: "packaging_labeling",
  labeling: "packaging_labeling",
};

export function normalizeSkillToCatalogOrCustom(rawName: string): string {
  const trimmed = rawName.trim();
  if (!trimmed) return "";
  const lower = trimmed.toLowerCase();
  if ((PROFILE_SKILL_IDS as string[]).includes(lower)) {
    return lower;
  }
  return LEGACY_TO_CATALOG_SKILL[lower] ?? trimmed;
}

export function normalizeLoadedSkillsForProfile(
  items: SkillProficiencyItem[]
): SkillProficiencyItem[] {
  const byName = new Map<string, SkillProficiencyItem>();
  for (const item of items) {
    const normalized = normalizeSkillToCatalogOrCustom(item.name);
    if (!normalized) continue;
    const key = normalized.toLowerCase();
    const existing = byName.get(key);
    if (!existing || item.score > existing.score) {
      byName.set(key, { ...item, name: normalized });
    }
  }
  return Array.from(byName.values());
}

export function formatSkillOrSpecialtyDisplay(raw: string): string {
  const trimmed = raw.trim().replace(/_/g, " ");
  if (!trimmed) return "";
  return trimmed.replace(/\b[a-z]/g, (ch) => ch.toUpperCase());
}

export const SKILL_LEVEL_OPTIONS: Array<{
  level: SkillLevelKey;
  score: 60 | 85 | 100;
}> = [
  { level: "beginner", score: 60 },
  { level: "experienced", score: 85 },
  { level: "expert", score: 100 },
];

export const DAILY_HOUR_OPTIONS: Array<{
  hours: 2.5 | 4.5 | 7;
  key: "h2_3" | "h4_5" | "h6_8";
}> = [
  { hours: 2.5, key: "h2_3" },
  { hours: 4.5, key: "h4_5" },
  { hours: 7, key: "h6_8" },
];

const SKILL_ALIAS_MAP: Record<string, string[]> = {
  stitching: ["stitching", "stitching_tailoring", "garments", "tailoring", "overlock", "embroidery"],
  stitching_tailoring: ["stitching_tailoring", "stitching", "garments", "tailoring", "overlock"],
  cutting: ["cutting", "fabric_cutting", "garments", "stitching"],
  fabric_cutting: ["fabric_cutting", "cutting", "garments", "stitching"],
  embroidery: ["embroidery", "embroidery_handwork", "garments", "handwork"],
  embroidery_handwork: ["embroidery_handwork", "embroidery", "garments", "handwork"],
  ironing: ["ironing", "ironing_finishing", "garments", "finishing", "pressing"],
  ironing_finishing: ["ironing_finishing", "ironing", "garments", "finishing", "pressing"],
  handloom_weaving: ["handloom_weaving", "handloom", "weaving", "garments", "crafts"],
  spice_grinding: ["spice_grinding", "food", "food_prep", "spices"],
  papad_pickles: ["papad_pickles", "food_prep", "food", "pickling", "food_processing", "jar_sealing", "roasting"],
  food_prep: ["food_prep", "papad_pickles", "spice_grinding", "food", "pickling", "food_processing", "jar_sealing"],
  craft: ["craft", "terracotta_clay", "crafts", "finishing", "pottery_painting", "basket_weaving", "terracotta", "planter", "clay"],
  terracotta_clay: ["terracotta_clay", "craft", "crafts", "finishing", "pottery_painting", "terracotta", "planter", "clay"],
  candles_agarbatti: ["candles_agarbatti", "craft", "crafts", "candles", "agarbatti", "diya"],
  crochet_jute: ["crochet_jute", "craft", "crafts", "basket_weaving", "crochet", "jute"],
  jewelry_beadwork: ["jewelry_beadwork", "craft", "crafts", "jewelry", "beadwork"],
  packaging: ["packaging", "packaging_labeling", "labeling", "packing", "bundle"],
  packaging_labeling: ["packaging_labeling", "packaging", "labeling", "packing", "bundle"],
};

export function expandSkillAliases(skills: string[]): string[] {
  const expanded = new Set<string>();
  for (const raw of skills) {
    const clean = raw.trim().toLowerCase();
    if (!clean) continue;
    expanded.add(clean);
    for (const alias of SKILL_ALIAS_MAP[clean] ?? []) {
      expanded.add(alias);
    }
  }
  return Array.from(expanded);
}

export function resolveOrderCategoryKey(
  order: Pick<Order, "code" | "title" | "categoryLabel">
): "garments" | "food" | "crafts" {
  const text = `${order.code} ${order.title} ${order.categoryLabel}`.toLowerCase();
  if (/pickle|spice|food|jar|snack|papad|102/.test(text)) {
    return "food";
  }
  if (/terracotta|planter|craft|pottery|clay|basket|candle|agarbatti|jewelry|103/.test(text)) {
    return "crafts";
  }
  return "garments";
}

function matchesCustomTokens(
  order: Pick<Order, "code" | "title" | "categoryLabel"> & {
    items?: Array<{ productName?: string }>;
  },
  rawTags: string[]
): boolean {
  const haystack = `${order.code} ${order.title} ${order.categoryLabel} ${
    (order.items ?? []).map((i) => i.productName ?? "").join(" ")
  }`.toLowerCase();
  for (const tag of rawTags) {
    const clean = tag.trim().toLowerCase();
    if (!clean) continue;
    if (haystack.includes(clean)) return true;
    const words = clean.split(/[\s,/_-]+/).filter((w) => w.length >= 4);
    if (words.some((w) => haystack.includes(w))) return true;
  }
  return false;
}

export function doesOrderMatchMemberSkills(
  order: Pick<Order, "code" | "title" | "categoryLabel"> & {
    items?: Array<{ productName?: string }>;
  },
  skills: Array<SkillProficiencyItem | string>
): boolean {
  const skillNames = skills
    .map((item) => (typeof item === "string" ? item : item.name))
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (skillNames.length === 0) return false;

  const expanded = new Set(expandSkillAliases(skillNames));
  const category = resolveOrderCategoryKey(order);

  if (category === "garments") {
    if (
      [
        "stitching",
        "stitching_tailoring",
        "cutting",
        "fabric_cutting",
        "embroidery",
        "embroidery_handwork",
        "ironing",
        "ironing_finishing",
        "handloom_weaving",
        "packaging",
        "packaging_labeling",
        "garments",
        "overlock",
        "finishing",
      ].some((k) => expanded.has(k))
    ) {
      return true;
    }
  } else if (category === "food") {
    if (
      [
        "food_prep",
        "papad_pickles",
        "spice_grinding",
        "food",
        "packaging",
        "packaging_labeling",
        "pickling",
        "jar_sealing",
      ].some((k) => expanded.has(k))
    ) {
      return true;
    }
  } else {
    if (
      [
        "craft",
        "crafts",
        "terracotta_clay",
        "candles_agarbatti",
        "crochet_jute",
        "jewelry_beadwork",
        "handloom_weaving",
        "finishing",
        "pottery_painting",
        "basket_weaving",
        "packaging",
        "packaging_labeling",
      ].some((k) => expanded.has(k))
    ) {
      return true;
    }
  }

  return matchesCustomTokens(order, skillNames);
}

const QC_CATEGORY_MATCH_MAP: Record<"garments" | "food" | "crafts", string[]> = {
  garments: ["garments", "handloom_embroidery", "jute_paper_bags", "packaging_dispatch"],
  food: ["food", "packaging_dispatch"],
  crafts: [
    "crafts",
    "jute_paper_bags",
    "candles_agarbatti",
    "jewelry_beadwork",
    "handloom_embroidery",
    "packaging_dispatch",
  ],
};

export function doesOrderMatchQcSpecialties(
  order: Pick<Order, "code" | "title" | "categoryLabel"> & {
    items?: Array<{ productName?: string }>;
  },
  specialties: string[]
): boolean {
  const normalized = specialties.map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (normalized.length === 0) return false;
  const specSet = new Set(normalized);
  const cat = resolveOrderCategoryKey(order);
  if (QC_CATEGORY_MATCH_MAP[cat].some((key) => specSet.has(key))) {
    return true;
  }
  return matchesCustomTokens(order, normalized);
}

export interface ProfilePageCopy {
  setupHeading: string;
  setupSubheading: string;
  navLabel: string;
  readAloudLabel: string;
  stopSpeakingLabel: string;
  ttsUnavailableNotice: string;
  savingLabel: string;
  savedToast: string;
  loadError: string;
  saveError: string;
  retryBtn: string;
  copiedCodeToast: string;
  member: {
    title: string;
    subtitle: string;
    skillsTitle: string;
    skillsHint: string;
    hearSkillLabel: string;
    otherSkillTitle: string;
    otherSkillPlaceholder: string;
    addSkillBtn: string;
    customBadge: string;
    removeSkillAria: string;
    hoursTitle: string;
    availabilityTitle: string;
    availableOn: string;
    availableOnDesc: string;
    busyOff: string;
    busyOffDesc: string;
    upiTitle: string;
    upiPlaceholder: string;
    upiHelper: string;
    saveCta: string;
  };
  leader: {
    title: string;
    subtitle: string;
    shgNameLabel: string;
    shgNamePlaceholder: string;
    villageLabel: string;
    villagePlaceholder: string;
    groupUpiLabel: string;
    groupUpiPlaceholder: string;
    groupUpiHelper: string;
    shgNameRequired: string;
    villageRequired: string;
    groupUpiRequired: string;
    productionTitle: string;
    productionQuestion: string;
    yesLabel: string;
    noLabel: string;
    coordinatorOnlyNote: string;
    inviteStripTitle: string;
    qcCodeLabel: string;
    memCodeLabel: string;
    copyBtn: string;
    copiedBtn: string;
    saveCta: string;
  };
  checker: {
    title: string;
    subtitle: string;
    specialtiesTitle: string;
    specialtiesHint: string;
    otherSpecialtyTitle: string;
    otherSpecialtyDesc: string;
    otherSpecialtyInputLabel: string;
    otherSpecialtyPlaceholder: string;
    addSpecialtyBtn: string;
    selectedCustomLabel: string;
    inspectorBadge: string;
    upiTitle: string;
    upiPlaceholder: string;
    upiHelper: string;
    saveCta: string;
  };
  skillCategoryLabels: Record<SkillCategoryId, string>;
  skillLabels: Record<ProfileSkillId, string> & Record<string, string>;
  levelLabels: Record<SkillLevelKey, string>;
  hourLabels: Record<"h2_3" | "h4_5" | "h6_8", string>;
  specialtyLabels: Record<QcSpecialtyId, { title: string; desc: string }>;
  ordersIntegration: {
    matchingTab: string;
    allOrdersTab: string;
    matchesSkillBadge: string;
    noSkillsBanner: string;
    updateProfileCta: string;
    noMatchingTitle: string;
    noMatchingDesc: string;
    qcHighlightBadge: string;
    qcInspectorTag: string;
    qcActiveSpecialtiesLabel: string;
  };
  demoSection: {
    title: string;
    subtitle: string;
    resetBtn: string;
    resettingBtn: string;
    resetSuccess: string;
    resetError: string;
  };
}

const PROFILE_COPY: Record<Locale, ProfilePageCopy> = {
  en: {
    setupHeading: "Set Up Your Profile",
    setupSubheading:
      "Personalize your role details to unlock fair order matching & payouts.",
    navLabel: "Profile",
    readAloudLabel: "Read Aloud",
    stopSpeakingLabel: "Stop Reading",
    ttsUnavailableNotice: "Audio playback is unavailable in this browser.",
    savingLabel: "Saving profile...",
    savedToast: "Profile saved cleanly.",
    loadError: "Could not load your profile details.",
    saveError: "Could not save profile changes. Please try again.",
    retryBtn: "Retry",
    copiedCodeToast: "Invite code copied.",
    member: {
      title: "Member Profile",
      subtitle: "Tell us your skills and availability.",
      skillsTitle: "1. Select Your Skills",
      skillsHint: "Filter by craft or tap cards you do well, then pick your comfort level.",
      hearSkillLabel: "Listen to skill name",
      otherSkillTitle: "Other — Add Your Own Skill",
      otherSkillPlaceholder: "e.g. Soap Making, Paper Bags",
      addSkillBtn: "+ Add",
      customBadge: "Custom",
      removeSkillAria: "Remove skill",
      hoursTitle: "2. Daily Hours You Can Work",
      availabilityTitle: "3. Weekly Order Availability",
      availableOn: "Available for Orders",
      availableOnDesc: "You appear in Leader work splits and matching group orders.",
      busyOff: "Busy This Week",
      busyOffDesc: "You are paused from new task assignments until you switch back.",
      upiTitle: "4. UPI ID (Optional)",
      upiPlaceholder: "yourname@upi",
      upiHelper: "Cash or UPI chosen per order",
      saveCta: "Save & See Matching Orders",
    },
    leader: {
      title: "Leader Profile",
      subtitle: "Set up your group and manage orders.",
      shgNameLabel: "SHG Name",
      shgNamePlaceholder: "e.g. Savitribai Mahila Bachat Gat",
      villageLabel: "Village / Area",
      villagePlaceholder: "e.g. Baramati, Pune",
      groupUpiLabel: "Group UPI ID",
      groupUpiPlaceholder: "e.g. unnati.shg@upi",
      groupUpiHelper: "Used to receive buyer payments and quotes.",
      shgNameRequired: "Please enter your SHG Name.",
      villageRequired: "Please enter your Village / Area.",
      groupUpiRequired: "Please enter your Group UPI ID.",
      productionTitle: "Production Participation",
      productionQuestion:
        "Do you also do production work? (e.g. stitching, packing, food prep, etc.)",
      yesLabel: "Yes",
      noLabel: "No",
      coordinatorOnlyNote: "Coordinator-only mode: You manage quotes & splits without production load.",
      inviteStripTitle: "Synced Group Invite Codes (Read-Only)",
      qcCodeLabel: "Quality Checker Code",
      memCodeLabel: "Member Code",
      copyBtn: "Copy",
      copiedBtn: "Copied",
      saveCta: "Save & Open Workspace",
    },
    checker: {
      title: "Quality Checker Profile",
      subtitle: "Set your inspection specialties and payment details.",
      specialtiesTitle: "1. Inspection Specialties",
      specialtiesHint: "Select all product categories you inspect for your SHG.",
      otherSpecialtyTitle: "Other (Specify Your Own)",
      otherSpecialtyDesc: "Add any specialty not listed above",
      otherSpecialtyInputLabel: "Custom Inspection Specialty",
      otherSpecialtyPlaceholder: "e.g. Herbal Soap, Bamboo Baskets",
      addSpecialtyBtn: "Add",
      selectedCustomLabel: "Added custom specialties:",
      inspectorBadge: "Independent Inspector — First-5 & Proof Stamp Active",
      upiTitle: "2. UPI ID (Optional)",
      upiPlaceholder: "yourname@upi",
      upiHelper: "For quality inspection fee (Cash or UPI chosen per order)",
      saveCta: "Save & Open Quality Desk",
    },
    skillCategoryLabels: {
      all: "All",
      textiles: "Textiles & Garments",
      food: "Food & Spices",
      crafts: "Crafts & Home",
      packing: "Packing & Support",
    },
    skillLabels: {
      stitching_tailoring: "Stitching & Tailoring",
      fabric_cutting: "Fabric Cutting",
      embroidery_handwork: "Embroidery & Handwork",
      ironing_finishing: "Ironing & Finishing",
      handloom_weaving: "Handloom & Weaving",
      spice_grinding: "Spice Grinding & Blending",
      papad_pickles: "Papad, Pickles & Snacks",
      terracotta_clay: "Terracotta & Clay Painting",
      candles_agarbatti: "Candles, Diya & Agarbatti",
      crochet_jute: "Crochet, Jute & Basketry",
      jewelry_beadwork: "Jewelry & Beadwork",
      packaging_labeling: "Packaging & Labeling",
      stitching: "Stitching & Tailoring",
      cutting: "Fabric Cutting",
      ironing: "Ironing & Finishing",
      packaging: "Packaging & Labeling",
      craft: "Terracotta & Clay Painting",
      food_prep: "Papad, Pickles & Snacks",
    },
    levelLabels: {
      beginner: "Beginner",
      experienced: "Experienced",
      expert: "Expert",
    },
    hourLabels: {
      h2_3: "2–3 hrs",
      h4_5: "4–5 hrs",
      h6_8: "6–8 hrs",
    },
    specialtyLabels: {
      garments: {
        title: "Garments & Stitching",
        desc: "Seams, handles, sizing & pressed finish",
      },
      food: {
        title: "Food, Spices & Hygiene",
        desc: "Seals, weight, freshness & clean labels",
      },
      crafts: {
        title: "Crafts, Terracotta & Decor",
        desc: "Surface finish, paint & safe wrapping",
      },
      handloom_embroidery: {
        title: "Handloom, Weaving & Embroidery",
        desc: "Weave tension, motifs & color fastness",
      },
      jute_paper_bags: {
        title: "Jute, Paper & Eco Bags",
        desc: "Handle strength, folds & print clarity",
      },
      candles_agarbatti: {
        title: "Home Care, Candles & Agarbatti",
        desc: "Count accuracy, fragrance & moisture check",
      },
      jewelry_beadwork: {
        title: "Jewelry, Beadwork & Accessories",
        desc: "Clasp strength, finish & matched pairs",
      },
      packaging_dispatch: {
        title: "Packaging & Final Dispatch",
        desc: "Box strength, batch labels & tamper seals",
      },
    },
    ordersIntegration: {
      matchingTab: "Matching Your Skills",
      allOrdersTab: "All Group Orders",
      matchesSkillBadge: "Matches your skill",
      noSkillsBanner: "Add your skills in Profile so UNNATI highlights orders suited to your work.",
      updateProfileCta: "Update Profile",
      noMatchingTitle: "No orders match your current skills yet",
      noMatchingDesc: "Switch to All Group Orders to view all SHG work, or add skills in Profile.",
      qcHighlightBadge: "Matches QC specialty",
      qcInspectorTag: "Inspector on Duty",
      qcActiveSpecialtiesLabel: "Specialties:",
    },
    demoSection: {
      title: "Demo Workspace",
      subtitle: "Restore sample orders, proposals, payouts, and tour progress.",
      resetBtn: "Reset Demo Data",
      resettingBtn: "Resetting Demo Data...",
      resetSuccess: "Demo data restored to a clean starting state.",
      resetError: "Could not reset demo data right now.",
    },
  },
  mr: {
    setupHeading: "तुमची प्रोफाइल पूर्ण करा",
    setupSubheading:
      "योग्य ऑर्डर जुळवणी आणि पारदर्शक पेमेंटसाठी तुमची माहिती अद्ययावत ठेवा.",
    navLabel: "प्रोफाइल",
    readAloudLabel: "मोठ्याने वाचा",
    stopSpeakingLabel: "वाचन थांबवा",
    ttsUnavailableNotice: "या ब्राउझरमध्ये ऑडिओ प्लेबॅक उपलब्ध नाही.",
    savingLabel: "प्रोफाइल जतन होत आहे...",
    savedToast: "तुमचे प्रोफाइल यशस्वीरित्या जतन झाले.",
    loadError: "तुमचे प्रोफाइल लोड करता आले नाही.",
    saveError: "प्रोफाइल जतन करता आले नाही. कृपया पुन्हा प्रयत्न करा.",
    retryBtn: "पुन्हा प्रयत्न करा",
    copiedCodeToast: "आमंत्रण कोड कॉपी झाला.",
    member: {
      title: "सदस्य प्रोफाइल",
      subtitle: "तुमची कौशल्ये आणि कामाची उपलब्धता सांगा.",
      skillsTitle: "१. तुमची कौशल्ये निवडा",
      skillsHint: "वर्गानुसार फिल्टर करा किंवा तुम्हाला येणारी कामे निवडा व पातळी ठरवा.",
      hearSkillLabel: "कौशल्याचे नाव ऐका",
      otherSkillTitle: "इतर — तुमचे स्वतःचे कौशल्य जोडा",
      otherSkillPlaceholder: "उदा. साबण बनवणे, कागदी पिशव्या",
      addSkillBtn: "+ जोडा",
      customBadge: "स्वतःचे",
      removeSkillAria: "कौशल्य काढा",
      hoursTitle: "२. दररोज कामाचे तास",
      availabilityTitle: "३. या आठवड्याची उपलब्धता",
      availableOn: "ऑर्डरसाठी उपलब्ध",
      availableOnDesc: "नवीन काम वाटप आणि जुळणाऱ्या ऑर्डर्समध्ये तुमचे नाव दिसेल.",
      busyOff: "या आठवड्यात व्यस्त",
      busyOffDesc: "पुन्हा सुरू करेपर्यंत नवीन कामाचे वाटप थांबवले जाईल.",
      upiTitle: "४. UPI आयडी (ऐच्छिक)",
      upiPlaceholder: "tumchenaav@upi",
      upiHelper: "प्रत्येक ऑर्डरनुसार रोख किंवा UPI निवडता येते",
      saveCta: "जतन करा आणि जुळणाऱ्या ऑर्डर्स पहा",
    },
    leader: {
      title: "प्रमुख प्रोफाइल",
      subtitle: "तुमचा बचत गट सेट करा आणि ऑर्डर्स सांभाळा.",
      shgNameLabel: "बचत गटाचे नाव",
      shgNamePlaceholder: "उदा. सावित्रीबाई महिला बचत गट",
      villageLabel: "गाव / परिसर",
      villagePlaceholder: "उदा. बारामती, पुणे",
      groupUpiLabel: "गट UPI आयडी",
      groupUpiPlaceholder: "उदा. unnati.shg@upi",
      groupUpiHelper: "खरेदीदारांचे पेमेंट आणि दरपत्रकांसाठी वापरले जाते.",
      shgNameRequired: "कृपया बचत गटाचे नाव लिहा.",
      villageRequired: "कृपया गाव किंवा परिसर लिहा.",
      groupUpiRequired: "कृपया गटाचा UPI आयडी लिहा.",
      productionTitle: "उत्पादन कामातील सहभाग",
      productionQuestion:
        "तुम्ही स्वतः उत्पादन कामही करता का? (उदा. शिलाई, पॅकिंग, खाद्यपदार्थ इ.)",
      yesLabel: "होय",
      noLabel: "नाही",
      coordinatorOnlyNote: "फक्त समन्वयक: तुम्ही काम वाटप व दरपत्रक सांभाळता (उत्पादन भार नाही).",
      inviteStripTitle: "गटाचे सक्रिय आमंत्रण कोड (फक्त पाहण्यासाठी)",
      qcCodeLabel: "गुणवत्ता तपासनीस कोड",
      memCodeLabel: "सदस्य कोड",
      copyBtn: "कॉपी",
      copiedBtn: "कॉपी झाले",
      saveCta: "जतन करा आणि कार्यक्षेत्र उघडा",
    },
    checker: {
      title: "गुणवत्ता तपासनीस प्रोफाइल",
      subtitle: "तुमची तपासणी कौशल्ये आणि पेमेंट माहिती नोंदवा.",
      specialtiesTitle: "१. तपासणीची विशेष क्षेत्रे",
      specialtiesHint: "गटासाठी तुम्ही कोणती उत्पादने तपासता ते निवडा.",
      otherSpecialtyTitle: "इतर (स्वतः नमूद करा)",
      otherSpecialtyDesc: "वरील यादीत नसलेले क्षेत्र येथे जोडा",
      otherSpecialtyInputLabel: "इतर तपासणी क्षेत्र जोडा",
      otherSpecialtyPlaceholder: "उदा. हर्बल साबण, बांबू टोपल्या",
      addSpecialtyBtn: "जोडा",
      selectedCustomLabel: "जोडलेली इतर क्षेत्रे:",
      inspectorBadge: "स्वतंत्र तपासनीस — पहिले-५ व पुरावा स्टॅम्प सक्रिय",
      upiTitle: "२. UPI आयडी (ऐच्छिक)",
      upiPlaceholder: "tumchenaav@upi",
      upiHelper: "गुणवत्ता तपासणी मानधनासाठी (ऑर्डरनुसार रोख किंवा UPI निवडता येते)",
      saveCta: "जतन करा आणि गुणवत्ता कक्ष उघडा",
    },
    skillCategoryLabels: {
      all: "सर्व",
      textiles: "वस्त्र व शिलाई",
      food: "खाद्य व मसाले",
      crafts: "हस्तकला व घरगुती",
      packing: "पॅकिंग व मदत",
    },
    skillLabels: {
      stitching_tailoring: "शिलाई व टेलरिंग",
      fabric_cutting: "कापड कटिंग",
      embroidery_handwork: "भरतकाम व हस्तकाम",
      ironing_finishing: "इस्त्री व फिनिशिंग",
      handloom_weaving: "हातमाग व विणकाम",
      spice_grinding: "मसाले दळण व मिश्रण",
      papad_pickles: "पापड, लोणचे व खाऊ",
      terracotta_clay: "मातीची भांडी व रंगकाम",
      candles_agarbatti: "मेणबत्ती, दिवे व अगरबत्ती",
      crochet_jute: "क्रोशे, ताग व टोपल्या",
      jewelry_beadwork: "दागिने व मणीकाम",
      packaging_labeling: "पॅकिंग व लेबलिंग",
      stitching: "शिलाई व टेलरिंग",
      cutting: "कापड कटिंग",
      ironing: "इस्त्री व फिनिशिंग",
      packaging: "पॅकिंग व लेबलिंग",
      craft: "मातीची भांडी व रंगकाम",
      food_prep: "पापड, लोणचे व खाऊ",
    },
    levelLabels: {
      beginner: "शिकाऊ",
      experienced: "अनुभवी",
      expert: "निपुण",
    },
    hourLabels: {
      h2_3: "२–३ तास",
      h4_5: "४–५ तास",
      h6_8: "६–८ तास",
    },
    specialtyLabels: {
      garments: {
        title: "वस्त्र व शिलाई",
        desc: "टाके, माप, बंद आणि नीटनेटकी फिनिशिंग",
      },
      food: {
        title: "खाद्यपदार्थ, मसाले व स्वच्छता",
        desc: "सीलिंग, वजन, ताजेपणा व स्वच्छ लेबल",
      },
      crafts: {
        title: "हस्तकला, मातीची भांडी व सजावट",
        desc: "पृष्ठभाग, रंगकाम आणि सुरक्षित पॅकिंग",
      },
      handloom_embroidery: {
        title: "हातमाग, विणकाम व भरतकाम",
        desc: "धाग्याचा ताण, नक्षी आणि रंगाची पकड",
      },
      jute_paper_bags: {
        title: "ताग, कागदी व इको पिशव्या",
        desc: "हँडलची ताकद, घडी आणि छपाईची स्पष्टता",
      },
      candles_agarbatti: {
        title: "मेणबत्ती, अगरबत्ती व घरगुती उत्पादने",
        desc: "सुगंध, अचूक संख्या आणि ओलावा तपासणी",
      },
      jewelry_beadwork: {
        title: "दागिने, मणीकाम व साहित्य",
        desc: "हुकची मजबुती, चमक आणि जोड्यांची जुळणी",
      },
      packaging_dispatch: {
        title: "पॅकिंग व अंतिम डिस्पॅच",
        desc: "मजबूत खोके, बॅच लेबल आणि सील तपासणी",
      },
    },
    ordersIntegration: {
      matchingTab: "तुमच्या कौशल्याशी जुळणाऱ्या",
      allOrdersTab: "सर्व गट ऑर्डर्स",
      matchesSkillBadge: "तुमच्या कौशल्याशी जुळते",
      noSkillsBanner: "तुमच्या कामाशी जुळणाऱ्या ऑर्डर्स दिसण्यासाठी प्रोफाइलमध्ये कौशल्ये निवडा.",
      updateProfileCta: "प्रोफाइल अपडेट करा",
      noMatchingTitle: "सध्याच्या कौशल्यांशी जुळणारी ऑर्डर नाही",
      noMatchingDesc: "सर्व गट ऑर्डर्स पहा किंवा प्रोफाइलमध्ये नवीन कौशल्ये जोडा.",
      qcHighlightBadge: "तुमच्या तपासणी क्षेत्राशी जुळते",
      qcInspectorTag: "तपासनीस",
      qcActiveSpecialtiesLabel: "तपासणी क्षेत्रे:",
    },
    demoSection: {
      title: "डेमो कार्यक्षेत्र",
      subtitle: "नमुना ऑर्डर्स, प्रस्ताव, मोबदला आणि टूर प्रगती पुन्हा सुरुवातीच्या स्थितीत आणा.",
      resetBtn: "डेमो डेटा रीसेट करा",
      resettingBtn: "डेमो डेटा रीसेट होत आहे...",
      resetSuccess: "डेमो डेटा पुन्हा स्वच्छ सुरुवातीच्या स्थितीत आणला आहे.",
      resetError: "सध्या डेमो डेटा रीसेट करता आला नाही.",
    },
  },
  hi: {
    setupHeading: "अपनी प्रोफ़ाइल सेट करें",
    setupSubheading:
      "सही ऑर्डर मिलान और पारदर्शी भुगतान के लिए अपनी जानकारी अपडेट रखें।",
    navLabel: "प्रोफ़ाइल",
    readAloudLabel: "ज़ोर से सुनें",
    stopSpeakingLabel: "पढ़ना बंद करें",
    ttsUnavailableNotice: "इस ब्राउज़र में ऑडियो प्लेबैक उपलब्ध नहीं है।",
    savingLabel: "प्रोफ़ाइल सहेजी जा रही है...",
    savedToast: "आपकी प्रोफ़ाइल सफलतापूर्वक सहेजी गई।",
    loadError: "आपकी प्रोफ़ाइल लोड नहीं हो सकी।",
    saveError: "प्रोफ़ाइल सहेजी नहीं जा सकी। कृपया पुनः प्रयास करें।",
    retryBtn: "पुनः प्रयास करें",
    copiedCodeToast: "आमंत्रण कोड कॉपी हो गया।",
    member: {
      title: "सदस्य प्रोफ़ाइल",
      subtitle: "अपने कौशल और काम की उपलब्धता बताएं।",
      skillsTitle: "१. अपने कौशल चुनें",
      skillsHint: "श्रेणी से फ़िल्टर करें या जो काम आप करती हैं उन्हें चुनकर स्तर तय करें।",
      hearSkillLabel: "कौशल का नाम सुनें",
      otherSkillTitle: "अन्य — अपना स्वयं का कौशल जोड़ें",
      otherSkillPlaceholder: "उदा. साबुन बनाना, कागज़ के बैग",
      addSkillBtn: "+ जोड़ें",
      customBadge: "कस्टम",
      removeSkillAria: "कौशल हटाएं",
      hoursTitle: "२. प्रतिदिन काम के घंटे",
      availabilityTitle: "३. इस सप्ताह की उपलब्धता",
      availableOn: "ऑर्डर के लिए उपलब्ध",
      availableOnDesc: "आप कार्य बँटवारे और मेल खाने वाले ऑर्डर्स में दिखेंगी।",
      busyOff: "इस सप्ताह व्यस्त",
      busyOffDesc: "वापस बदलने तक नए कार्य आवंटन से विराम रहेगा।",
      upiTitle: "४. UPI आईडी (वैकल्पिक)",
      upiPlaceholder: "aapkanaam@upi",
      upiHelper: "हर ऑर्डर पर नकद या UPI चुना जा सकता है",
      saveCta: "सहेजें और मेल खाते ऑर्डर देखें",
    },
    leader: {
      title: "प्रमुख प्रोफ़ाइल",
      subtitle: "अपना समूह सेट करें और ऑर्डर संभालें।",
      shgNameLabel: "समूह का नाम",
      shgNamePlaceholder: "उदा. सावित्रीबाई महिला बचत गट",
      villageLabel: "गाँव / क्षेत्र",
      villagePlaceholder: "उदा. बारामती, पुणे",
      groupUpiLabel: "समूह UPI आईडी",
      groupUpiPlaceholder: "उदा. unnati.shg@upi",
      groupUpiHelper: "खरीदार भुगतान और कोटेशन प्राप्त करने के लिए उपयोग होता है।",
      shgNameRequired: "कृपया समूह का नाम लिखें।",
      villageRequired: "कृपया गाँव / क्षेत्र लिखें।",
      groupUpiRequired: "कृपया समूह की UPI आईडी लिखें।",
      productionTitle: "उत्पादन कार्य भागीदारी",
      productionQuestion:
        "क्या आप स्वयं उत्पादन कार्य भी करती हैं? (जैसे सिलाई, पैकिंग, खाद्य तैयारी आदि)",
      yesLabel: "हाँ",
      noLabel: "नहीं",
      coordinatorOnlyNote: "केवल समन्वयक: आप कोट व कार्य बँटवारा संभालती हैं।",
      inviteStripTitle: "सक्रिय समूह आमंत्रण कोड (केवल देखने के लिए)",
      qcCodeLabel: "गुणवत्ता निरीक्षक कोड",
      memCodeLabel: "सदस्य कोड",
      copyBtn: "कॉपी",
      copiedBtn: "कॉपी हो गया",
      saveCta: "सहेजें और कार्यक्षेत्र खोलें",
    },
    checker: {
      title: "गुणवत्ता निरीक्षक प्रोफ़ाइल",
      subtitle: "अपनी जांच विशेषज्ञता और भुगतान विवरण सेट करें।",
      specialtiesTitle: "१. जांच विशेषज्ञता चुनें",
      specialtiesHint: "वे सभी उत्पाद श्रेणियाँ चुनें जिनकी आप जांच करती हैं।",
      otherSpecialtyTitle: "अन्य (स्वयं लिखें)",
      otherSpecialtyDesc: "सूची में न होने वाला क्षेत्र यहां जोड़ें",
      otherSpecialtyInputLabel: "अन्य जांच विशेषज्ञता जोड़ें",
      otherSpecialtyPlaceholder: "उदा. हर्बल साबुन, बांस की टोकरियां",
      addSpecialtyBtn: "जोड़ें",
      selectedCustomLabel: "जोड़ी गई अन्य विशेषज्ञताएं:",
      inspectorBadge: "स्वतंत्र निरीक्षक — फर्स्ट-5 और प्रमाण स्टैम्प सक्रिय",
      upiTitle: "२. UPI आईडी (वैकल्पिक)",
      upiPlaceholder: "aapkanaam@upi",
      upiHelper: "गुणवत्ता जांच शुल्क के लिए (ऑर्डर पर नकद या UPI चुना जाता है)",
      saveCta: "सहेजें और गुणवत्ता डेस्क खोलें",
    },
    skillCategoryLabels: {
      all: "सभी",
      textiles: "कपड़ा और सिलाई",
      food: "खाद्य और मसाले",
      crafts: "हस्तशिल्प और घरेलू",
      packing: "पैकिंग और सहायता",
    },
    skillLabels: {
      stitching_tailoring: "सिलाई और टेलरिंग",
      fabric_cutting: "कपड़ा कटिंग",
      embroidery_handwork: "कढ़ाई और हस्तकार्य",
      ironing_finishing: "इस्त्री और फिनिशिंग",
      handloom_weaving: "हथकरघा और बुनाई",
      spice_grinding: "मसाला पिसाई और मिश्रण",
      papad_pickles: "पापड़, अचार और नाश्ता",
      terracotta_clay: "टेराकोटा और मिट्टी चित्रकारी",
      candles_agarbatti: "मोमबत्ती, दीया और अगरबत्ती",
      crochet_jute: "क्रोशिया, जूट और टोकरी",
      jewelry_beadwork: "आभूषण और मनके का काम",
      packaging_labeling: "पैकेजिंग और लेबलिंग",
      stitching: "सिलाई और टेलरिंग",
      cutting: "कपड़ा कटिंग",
      ironing: "इस्त्री और फिनिशिंग",
      packaging: "पैकेजिंग और लेबलिंग",
      craft: "टेराकोटा और मिट्टी चित्रकारी",
      food_prep: "पापड़, अचार और नाश्ता",
    },
    levelLabels: {
      beginner: "शुरुआती",
      experienced: "अनुभवी",
      expert: "निपुण",
    },
    hourLabels: {
      h2_3: "२–३ घंटे",
      h4_5: "४–५ घंटे",
      h6_8: "६–८ घंटे",
    },
    specialtyLabels: {
      garments: {
        title: "वस्त्र और सिलाई",
        desc: "टांके, नाप, हैंडल और साफ फिनिशिंग",
      },
      food: {
        title: "खाद्य पदार्थ, मसाले और स्वच्छता",
        desc: "सीलिंग, वजन, ताजगी और साफ लेबल",
      },
      crafts: {
        title: "हस्तकला, मिट्टी के बर्तन और सजावट",
        desc: "सतह, पेंटिंग और सुरक्षित पैकिंग",
      },
      handloom_embroidery: {
        title: "हथकरघा, बुनाई और कढ़ाई",
        desc: "धागे की मजबूती, कढ़ाई और पक्का रंग",
      },
      jute_paper_bags: {
        title: "जूट, कागज़ और इको बैग",
        desc: "हैंडल की मजबूती, फोल्ड और साफ प्रिंट",
      },
      candles_agarbatti: {
        title: "मोमबत्ती, अगरबत्ती और घरेलू उत्पाद",
        desc: "खुशबू, सही गिनती और नमी की जांच",
      },
      jewelry_beadwork: {
        title: "आभूषण, मनके और एक्सेसरीज़",
        desc: "हुक की मजबूती, पॉलिश और सही जोड़ी",
      },
      packaging_dispatch: {
        title: "पैकिंग और अंतिम डिस्पैच",
        desc: "मजबूत बॉक्स, बैच लेबल और सील जांच",
      },
    },
    ordersIntegration: {
      matchingTab: "आपके कौशल से मेल खाते",
      allOrdersTab: "सभी समूह ऑर्डर",
      matchesSkillBadge: "आपके कौशल से मेल खाता है",
      noSkillsBanner: "मेल खाते ऑर्डर देखने के लिए प्रोफ़ाइल में अपने कौशल चुनें।",
      updateProfileCta: "प्रोफ़ाइल अपडेट करें",
      noMatchingTitle: "अभी आपके कौशल से मेल खाता कोई ऑर्डर नहीं है",
      noMatchingDesc: "सभी ऑर्डर देखें या प्रोफ़ाइल में और कौशल जोड़ें।",
      qcHighlightBadge: "आपकी जांच श्रेणी से मेल खाता है",
      qcInspectorTag: "निरीक्षक",
      qcActiveSpecialtiesLabel: "जांच विशेषज्ञता:",
    },
    demoSection: {
      title: "डेमो कार्यक्षेत्र",
      subtitle: "नमूना ऑर्डर, प्रस्ताव, भुगतान और टूर प्रगति को फिर से शुरुआती स्थिति में लाएं।",
      resetBtn: "डेमो डेटा रीसेट करें",
      resettingBtn: "डेमो डेटा रीसेट हो रहा है...",
      resetSuccess: "डेमो डेटा फिर से साफ शुरुआती स्थिति में आ गया है।",
      resetError: "अभी डेमो डेटा रीसेट नहीं हो सका।",
    },
  },
  kn: {
    setupHeading: "ನಿಮ್ಮ ಪ್ರೊಫೈಲ್ ಹೊಂದಿಸಿ",
    setupSubheading:
      "ನ್ಯಾಯಯುತ ಆರ್ಡರ್ ಹೊಂದಾಣಿಕೆ ಮತ್ತು ಪಾವತಿಗಳನ್ನು ಪಡೆಯಲು ನಿಮ್ಮ ಪಾತ್ರದ ವಿವರಗಳನ್ನು ವೈಯಕ್ತೀಕರಿಸಿ.",
    navLabel: "ಪ್ರೊಫೈಲ್",
    readAloudLabel: "ಗಟ್ಟಿಯಾಗಿ ಓದಿ",
    stopSpeakingLabel: "ಓದುವುದನ್ನು ನಿಲ್ಲಿಸಿ",
    ttsUnavailableNotice: "ಈ ಬ್ರೌಸರ್‌ನಲ್ಲಿ ಆಡಿಯೋ ಪ್ಲೇಬ್ಯಾಕ್ ಲಭ್ಯವಿಲ್ಲ.",
    savingLabel: "ಪ್ರೊಫೈಲ್ ಉಳಿಸಲಾಗುತ್ತಿದೆ...",
    savedToast: "ಪ್ರೊಫೈಲ್ ಯಶಸ್ವಿಯಾಗಿ ಉಳಿಸಲಾಗಿದೆ.",
    loadError: "ನಿಮ್ಮ ಪ್ರೊಫೈಲ್ ವಿವರಗಳನ್ನು ಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.",
    saveError: "ಪ್ರೊಫೈಲ್ ಬದಲಾವಣೆಗಳನ್ನು ಉಳಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.",
    retryBtn: "ಮರುಪ್ರಯತ್ನಿಸಿ",
    copiedCodeToast: "ಆಹ್ವಾನ ಕೋಡ್ ಕಾಪಿಯಾಗಿದೆ.",
    member: {
      title: "ಸದಸ್ಯರ ಪ್ರೊಫೈಲ್",
      subtitle: "ನಿಮ್ಮ ಕೌಶಲ್ಯಗಳು ಮತ್ತು ಲಭ್ಯತೆಯನ್ನು ನಮಗೆ ತಿಳಿಸಿ.",
      skillsTitle: "1. ನಿಮ್ಮ ಕೌಶಲ್ಯಗಳನ್ನು ಆಯ್ಕೆಮಾಡಿ",
      skillsHint: "ಕೌಶಲ್ಯದ ಪ್ರಕಾರ ಫಿಲ್ಟರ್ ಮಾಡಿ ಅಥವಾ ನಿಮಗೆ ಚೆನ್ನಾಗಿ ಬರುವ ಕೆಲಸಗಳನ್ನು ಟ್ಯಾಪ್ ಮಾಡಿ, ನಂತರ ನಿಮ್ಮ ಮಟ್ಟವನ್ನು ಆಯ್ಕೆಮಾಡಿ.",
      hearSkillLabel: "ಕೌಶಲ್ಯದ ಹೆಸರನ್ನು ಕೇಳಿ",
      otherSkillTitle: "ಇತರೆ — ನಿಮ್ಮದೇ ಕೌಶಲ್ಯವನ್ನು ಸೇರಿಸಿ",
      otherSkillPlaceholder: "ಉದಾ. ಸಾಬೂನು ತಯಾರಿಕೆ, ಕಾಗದದ ಚೀಲಗಳು",
      addSkillBtn: "+ ಸೇರಿಸಿ",
      customBadge: "ಕಸ್ಟಮ್",
      removeSkillAria: "ಕೌಶಲ್ಯ ತೆಗೆದುಹಾಕಿ",
      hoursTitle: "2. ನೀವು ದಿನಕ್ಕೆ ಕೆಲಸ ಮಾಡಬಹುದಾದ ಗಂಟೆಗಳು",
      availabilityTitle: "3. ವಾರದ ಆರ್ಡರ್ ಲಭ್ಯತೆ",
      availableOn: "ಆರ್ಡರ್‌ಗಳಿಗೆ ಲಭ್ಯ",
      availableOnDesc: "ನಾಯಕಿಯ ಕೆಲಸದ ಹಂಚಿಕೆ ಮತ್ತು ಹೊಂದಿಕೆಯಾಗುವ ಗುಂಪಿನ ಆರ್ಡರ್‌ಗಳಲ್ಲಿ ನೀವು ಕಾಣಿಸಿಕೊಳ್ಳುತ್ತೀರಿ.",
      busyOff: "ಈ ವಾರ ಕಾರ್ಯನಿರತ",
      busyOffDesc: "ನೀವು ಮತ್ತೆ ಬದಲಾಯಿಸುವವರೆಗೆ ಹೊಸ ಕೆಲಸಗಳ ಹಂಚಿಕೆಯಿಂದ ವಿರಾಮವಿರುತ್ತದೆ.",
      upiTitle: "4. UPI ಐಡಿ (ಐಚ್ಛಿಕ)",
      upiPlaceholder: "nimmahesaru@upi",
      upiHelper: "ಪ್ರತಿ ಆರ್ಡರ್‌ಗೆ ನಗದು ಅಥವಾ UPI ಆಯ್ಕೆ ಮಾಡಲಾಗುತ್ತದೆ",
      saveCta: "ಉಳಿಸಿ ಮತ್ತು ಹೊಂದಿಕೆಯಾಗುವ ಆರ್ಡರ್‌ಗಳನ್ನು ನೋಡಿ",
    },
    leader: {
      title: "ನಾಯಕಿಯ ಪ್ರೊಫೈಲ್",
      subtitle: "ನಿಮ್ಮ ಗುಂಪನ್ನು ಹೊಂದಿಸಿ ಮತ್ತು ಆರ್ಡರ್‌ಗಳನ್ನು ನಿರ್ವಹಿಸಿ.",
      shgNameLabel: "SHG ಹೆಸರು",
      shgNamePlaceholder: "ಉದಾ. ಸಾವಿತ್ರಿಬಾಯಿ ಮಹಿಳಾ ಬಚತ್ ಗಟ್",
      villageLabel: "ಗ್ರಾಮ / ಪ್ರದೇಶ",
      villagePlaceholder: "ಉದಾ. ಬಾರಾಮತಿ, ಪುಣೆ",
      groupUpiLabel: "ಗುಂಪಿನ UPI ಐಡಿ",
      groupUpiPlaceholder: "ಉದಾ. unnati.shg@upi",
      groupUpiHelper: "ಖರೀದಿದಾರರ ಪಾವತಿಗಳು ಮತ್ತು ದರಪಟ್ಟಿಗಳನ್ನು ಸ್ವೀಕರಿಸಲು ಬಳಸಲಾಗುತ್ತದೆ.",
      shgNameRequired: "ದಯವಿಟ್ಟು ನಿಮ್ಮ SHG ಹೆಸರನ್ನು ನಮೂದಿಸಿ.",
      villageRequired: "ದಯವಿಟ್ಟು ನಿಮ್ಮ ಗ್ರಾಮ / ಪ್ರದೇಶವನ್ನು ನಮೂದಿಸಿ.",
      groupUpiRequired: "ದಯವಿಟ್ಟು ನಿಮ್ಮ ಗುಂಪಿನ UPI ಐಡಿಯನ್ನು ನಮೂದಿಸಿ.",
      productionTitle: "ಉತ್ಪಾದನಾ ಭಾಗವಹಿಸುವಿಕೆ",
      productionQuestion:
        "ನೀವು ಉತ್ಪಾದನಾ ಕೆಲಸವನ್ನೂ ಮಾಡುತ್ತೀರಾ? (ಉದಾ. ಹೊಲಿಗೆ, ಪ್ಯಾಕಿಂಗ್, ಆಹಾರ ತಯಾರಿಕೆ ಇತ್ಯಾದಿ)",
      yesLabel: "ಹೌದು",
      noLabel: "ಇಲ್ಲ",
      coordinatorOnlyNote: "ಸಂಯೋಜಕಿ ಮಾತ್ರ ಮೋಡ್: ಉತ್ಪಾದನಾ ಹೊರೆ ಇಲ್ಲದೆ ನೀವು ದರಪಟ್ಟಿ ಮತ್ತು ಕೆಲಸದ ಹಂಚಿಕೆಯನ್ನು ನಿರ್ವಹಿಸುತ್ತೀರಿ.",
      inviteStripTitle: "ಸಿಂಕ್ ಆದ ಗುಂಪಿನ ಆಹ್ವಾನ ಕೋಡ್‌ಗಳು (ಓದಲು ಮಾತ್ರ)",
      qcCodeLabel: "ಗುಣಮಟ್ಟ ತಪಾಸಕಿ ಕೋಡ್",
      memCodeLabel: "ಸದಸ್ಯರ ಕೋಡ್",
      copyBtn: "ಕಾಪಿ",
      copiedBtn: "ಕಾಪಿಯಾಗಿದೆ",
      saveCta: "ಉಳಿಸಿ ಮತ್ತು ಕಾರ್ಯಕ್ಷೇತ್ರ ತೆರೆಯಿರಿ",
    },
    checker: {
      title: "ಗುಣಮಟ್ಟ ತಪಾಸಕಿಯ ಪ್ರೊಫೈಲ್",
      subtitle: "ನಿಮ್ಮ ತಪಾಸಣಾ ವಿಶೇಷತೆಗಳು ಮತ್ತು ಪಾವತಿ ವಿವರಗಳನ್ನು ಹೊಂದಿಸಿ.",
      specialtiesTitle: "1. ತಪಾಸಣಾ ವಿಶೇಷತೆಗಳು",
      specialtiesHint: "ನಿಮ್ಮ SHG ಗಾಗಿ ನೀವು ಪರಿಶೀಲಿಸುವ ಎಲ್ಲಾ ಉತ್ಪನ್ನ ವರ್ಗಗಳನ್ನು ಆಯ್ಕೆಮಾಡಿ.",
      otherSpecialtyTitle: "ಇತರೆ (ನಿಮ್ಮದೇ ನಮೂದಿಸಿ)",
      otherSpecialtyDesc: "ಮೇಲೆ ಪಟ್ಟಿ ಮಾಡದ ಯಾವುದೇ ವಿಶೇಷತೆಯನ್ನು ಸೇರಿಸಿ",
      otherSpecialtyInputLabel: "ಕಸ್ಟಮ್ ತಪಾಸಣಾ ವಿಶೇಷತೆ",
      otherSpecialtyPlaceholder: "ಉದಾ. ಗಿಡಮೂಲಿಕೆ ಸಾಬೂನು, ಬಿದಿರಿನ ಬುಟ್ಟಿಗಳು",
      addSpecialtyBtn: "ಸೇರಿಸಿ",
      selectedCustomLabel: "ಸೇರಿಸಿದ ಕಸ್ಟಮ್ ವಿಶೇಷತೆಗಳು:",
      inspectorBadge: "ಸ್ವತಂತ್ರ ತಪಾಸಕಿ — ಮೊದಲ-5 ಮತ್ತು ಪುರಾವೆ ಸ್ಟ್ಯಾಂಪ್ ಸಕ್ರಿಯವಾಗಿದೆ",
      upiTitle: "2. UPI ಐಡಿ (ಐಚ್ಛಿಕ)",
      upiPlaceholder: "nimmahesaru@upi",
      upiHelper: "ಗುಣಮಟ್ಟ ತಪಾಸಣೆ ಶುಲ್ಕಕ್ಕಾಗಿ (ಪ್ರತಿ ಆರ್ಡರ್‌ಗೆ ನಗದು ಅಥವಾ UPI ಆಯ್ಕೆ ಮಾಡಲಾಗುತ್ತದೆ)",
      saveCta: "ಉಳಿಸಿ ಮತ್ತು ಗುಣಮಟ್ಟ ಡೆಸ್ಕ್ ತೆರೆಯಿರಿ",
    },
    skillCategoryLabels: {
      all: "ಎಲ್ಲಾ",
      textiles: "ಬಟ್ಟೆ ಮತ್ತು ಉಡುಪು",
      food: "ಆಹಾರ ಮತ್ತು ಮಸಾಲೆ",
      crafts: "ಕರಕುಶಲ ಮತ್ತು ಮನೆ",
      packing: "ಪ್ಯಾಕಿಂಗ್ ಮತ್ತು ಬೆಂಬಲ",
    },
    skillLabels: {
      stitching_tailoring: "ಹೊಲಿಗೆ ಮತ್ತು ಟೈಲರಿಂಗ್",
      fabric_cutting: "ಬಟ್ಟೆ ಕತ್ತರಿಸುವುದು",
      embroidery_handwork: "ಕಸೂತಿ ಮತ್ತು ಕೈಕೆಲಸ",
      ironing_finishing: "ಇಸ್ತ್ರಿ ಮತ್ತು ಫಿನಿಶಿಂಗ್",
      handloom_weaving: "ಕೈಮಗ್ಗ ಮತ್ತು ನೇಯ್ಗೆ",
      spice_grinding: "ಮಸಾಲೆ ಬೀಸುವುದು ಮತ್ತು ಮಿಶ್ರಣ",
      papad_pickles: "ಹಪ್ಪಳ, ಉಪ್ಪಿನಕಾಯಿ ಮತ್ತು ತಿಂಡಿಗಳು",
      terracotta_clay: "ಟೆರಾಕೋಟಾ ಮತ್ತು ಮಣ್ಣಿನ ಚಿತ್ರಕಲೆ",
      candles_agarbatti: "ಮೇಣದಬತ್ತಿ, ದೀಪ ಮತ್ತು ಅಗರಬತ್ತಿ",
      crochet_jute: "ಕ್ರೋಶೆ, ಸೆಣಬು ಮತ್ತು ಬುಟ್ಟಿ ಹೆಣಿಗೆ",
      jewelry_beadwork: "ಆಭರಣ ಮತ್ತು ಮಣಿ ಕೆಲಸ",
      packaging_labeling: "ಪ್ಯಾಕಿಂಗ್ ಮತ್ತು ಲೇಬಲಿಂಗ್",
      stitching: "ಹೊಲಿಗೆ ಮತ್ತು ಟೈಲರಿಂಗ್",
      cutting: "ಬಟ್ಟೆ ಕತ್ತರಿಸುವುದು",
      ironing: "ಇಸ್ತ್ರಿ ಮತ್ತು ಫಿನಿಶಿಂಗ್",
      packaging: "ಪ್ಯಾಕಿಂಗ್ ಮತ್ತು ಲೇಬಲಿಂಗ್",
      craft: "ಟೆರಾಕೋಟಾ ಮತ್ತು ಮಣ್ಣಿನ ಚಿತ್ರಕಲೆ",
      food_prep: "ಹಪ್ಪಳ, ಉಪ್ಪಿನಕಾಯಿ ಮತ್ತು ತಿಂಡಿಗಳು",
    },
    levelLabels: {
      beginner: "ಆರಂಭಿಕ",
      experienced: "ಅನುಭವಿ",
      expert: "ಪರಿಣಿತ",
    },
    hourLabels: {
      h2_3: "2–3 ಗಂಟೆ",
      h4_5: "4–5 ಗಂಟೆ",
      h6_8: "6–8 ಗಂಟೆ",
    },
    specialtyLabels: {
      garments: {
        title: "ಉಡುಪುಗಳು ಮತ್ತು ಹೊಲಿಗೆ",
        desc: "ಹೊಲಿಗೆಗಳು, ಹಿಡಿಕೆಗಳು, ಅಳತೆ ಮತ್ತು ಇಸ್ತ್ರಿ ಫಿನಿಶ್",
      },
      food: {
        title: "ಆಹಾರ, ಮಸಾಲೆ ಮತ್ತು ನೈರ್ಮಲ್ಯ",
        desc: "ಸೀಲ್‌ಗಳು, ತೂಕ, ತಾಜಾತನ ಮತ್ತು ಸ್ವಚ್ಛ ಲೇಬಲ್‌ಗಳು",
      },
      crafts: {
        title: "ಕರಕುಶಲ, ಟೆರಾಕೋಟಾ ಮತ್ತು ಅಲಂಕಾರ",
        desc: "ಮೇಲ್ಮೈ ಫಿನಿಶ್, ಬಣ್ಣ ಮತ್ತು ಸುರಕ್ಷಿತ ಪ್ಯಾಕಿಂಗ್",
      },
      handloom_embroidery: {
        title: "ಕೈಮಗ್ಗ, ನೇಯ್ಗೆ ಮತ್ತು ಕಸೂತಿ",
        desc: "ನೇಯ್ಗೆಯ ಬಿಗಿತ, ವಿನ್ಯಾಸ ಮತ್ತು ಬಣ್ಣದ ಬಾಳಿಕೆ",
      },
      jute_paper_bags: {
        title: "ಸೆಣಬು, ಕಾಗದ ಮತ್ತು ಪರಿಸರ ಸ್ನೇಹಿ ಚೀಲಗಳು",
        desc: "ಹಿಡಿಕೆಯ ಬಲ, ಮಡಿಕೆಗಳು ಮತ್ತು ಮುದ್ರಣ ಸ್ಪಷ್ಟತೆ",
      },
      candles_agarbatti: {
        title: "ಮನೆ ಬಳಕೆ, ಮೇಣದಬತ್ತಿ ಮತ್ತು ಅಗರಬತ್ತಿ",
        desc: "ಎಣಿಕೆ ನಿಖರತೆ, ಸುಗಂಧ ಮತ್ತು ತೇವಾಂಶ ತಪಾಸಣೆ",
      },
      jewelry_beadwork: {
        title: "ಆಭರಣ, ಮಣಿ ಕೆಲಸ ಮತ್ತು ಸಾಮಗ್ರಿಗಳು",
        desc: "ಕ್ಲಾಸ್ಪ್ ಬಲ, ಫಿನಿಶ್ ಮತ್ತು ಜೋಡಿಗಳ ಹೊಂದಾಣಿಕೆ",
      },
      packaging_dispatch: {
        title: "ಪ್ಯಾಕಿಂಗ್ ಮತ್ತು ಅಂತಿಮ ರವಾನೆ",
        desc: "ಬಾಕ್ಸ್ ಬಲ, ಬ್ಯಾಚ್ ಲೇಬಲ್‌ಗಳು ಮತ್ತು ಟ್ಯಾಂಪರ್ ಸೀಲ್‌ಗಳು",
      },
    },
    ordersIntegration: {
      matchingTab: "ನಿಮ್ಮ ಕೌಶಲ್ಯಕ್ಕೆ ಹೊಂದಿಕೆಯಾಗುವವು",
      allOrdersTab: "ಎಲ್ಲಾ ಗುಂಪಿನ ಆರ್ಡರ್‌ಗಳು",
      matchesSkillBadge: "ನಿಮ್ಮ ಕೌಶಲ್ಯಕ್ಕೆ ಹೊಂದಿಕೆಯಾಗುತ್ತದೆ",
      noSkillsBanner: "ನಿಮ್ಮ ಕೆಲಸಕ್ಕೆ ಸೂಕ್ತವಾದ ಆರ್ಡರ್‌ಗಳನ್ನು UNNATI ತೋರಿಸಲು ಪ್ರೊಫೈಲ್‌ನಲ್ಲಿ ನಿಮ್ಮ ಕೌಶಲ್ಯಗಳನ್ನು ಸೇರಿಸಿ.",
      updateProfileCta: "ಪ್ರೊಫೈಲ್ ನವೀಕರಿಸಿ",
      noMatchingTitle: "ನಿಮ್ಮ ಪ್ರಸ್ತುತ ಕೌಶಲ್ಯಗಳಿಗೆ ಹೊಂದಿಕೆಯಾಗುವ ಆರ್ಡರ್‌ಗಳು ಇನ್ನೂ ಇಲ್ಲ",
      noMatchingDesc: "ಎಲ್ಲಾ SHG ಕೆಲಸಗಳನ್ನು ನೋಡಲು ಎಲ್ಲಾ ಗುಂಪಿನ ಆರ್ಡರ್‌ಗಳಿಗೆ ಬದಲಿಸಿ, ಅಥವಾ ಪ್ರೊಫೈಲ್‌ನಲ್ಲಿ ಕೌಶಲ್ಯಗಳನ್ನು ಸೇರಿಸಿ.",
      qcHighlightBadge: "QC ವಿಶೇಷತೆಗೆ ಹೊಂದಿಕೆಯಾಗುತ್ತದೆ",
      qcInspectorTag: "ಕರ್ತವ್ಯದಲ್ಲಿರುವ ತಪಾಸಕಿ",
      qcActiveSpecialtiesLabel: "ವಿಶೇಷತೆಗಳು:",
    },
    demoSection: {
      title: "ಡೆಮೋ ಕಾರ್ಯಕ್ಷೇತ್ರ",
      subtitle: "ಮಾದರಿ ಆರ್ಡರ್‌ಗಳು, ಪ್ರಸ್ತಾವನೆಗಳು, ಪಾವತಿಗಳು ಮತ್ತು ಪ್ರವಾಸ ಪ್ರಗತಿಯನ್ನು ಮರುಸ್ಥಾಪಿಸಿ.",
      resetBtn: "ಡೆಮೋ ಡೇಟಾ ಮರುಹೊಂದಿಸಿ",
      resettingBtn: "ಡೆಮೋ ಡೇಟಾ ಮರುಹೊಂದಿಸಲಾಗುತ್ತಿದೆ...",
      resetSuccess: "ಡೆಮೋ ಡೇಟಾವನ್ನು ಶುದ್ಧ ಆರಂಭಿಕ ಸ್ಥಿತಿಗೆ ಮರುಸ್ಥಾಪಿಸಲಾಗಿದೆ.",
      resetError: "ಸದ್ಯಕ್ಕೆ ಡೆಮೋ ಡೇಟಾವನ್ನು ಮರುಹೊಂದಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.",
    },
  },
};

export function getProfilePageCopy(locale: Locale): ProfilePageCopy {
  return PROFILE_COPY[locale] ?? PROFILE_COPY.en;
}
