import type { Locale } from "./i18n";
import { localizeChecklistItemLabel } from "./quality-inspection";
import {
  localizeBuyerName,
  localizeOrderTitle,
  localizeUnitLabel,
} from "./workspace-pages-i18n";
import type { Order, OrderReadiness } from "../types/api";

export const WORK_OFFERS_STORAGE_KEY = "unnati_member_work_offers_v1";

export type MemberWorkOfferDecision = "accepted" | "declined";

export interface StoredWorkOfferResponse {
  orderId: string;
  orderCode: string;
  status: MemberWorkOfferDecision;
  committedUnits: number;
  unitLabel: string;
  memberKey: string;
  respondedAt: string;
}

const memoryOfferStore: Record<string, Record<string, StoredWorkOfferResponse>> = {};

export function getWorkOfferMemberKey(memberName?: string | null): string {
  const cleaned = (memberName || "").trim().toLowerCase();
  return cleaned || "member-default";
}

function readOfferStoreMap(): Record<string, Record<string, StoredWorkOfferResponse>> {
  if (typeof window === "undefined" || !window.localStorage) {
    return { ...memoryOfferStore };
  }
  try {
    const raw = window.localStorage.getItem(WORK_OFFERS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    return parsed as Record<string, Record<string, StoredWorkOfferResponse>>;
  } catch {
    return { ...memoryOfferStore };
  }
}

function writeOfferStoreMap(
  map: Record<string, Record<string, StoredWorkOfferResponse>>
): void {
  for (const k of Object.keys(memoryOfferStore)) {
    delete memoryOfferStore[k];
  }
  Object.assign(memoryOfferStore, map);
  if (typeof window !== "undefined" && window.localStorage) {
    try {
      window.localStorage.setItem(WORK_OFFERS_STORAGE_KEY, JSON.stringify(map));
    } catch {
      // Ignore storage quota errors
    }
  }
}

export function readWorkOfferResponses(
  memberName?: string | null
): Record<string, StoredWorkOfferResponse> {
  const key = getWorkOfferMemberKey(memberName);
  const all = readOfferStoreMap();
  return all[key] ? { ...all[key] } : {};
}

export function clampCommittedUnits(raw: number, maxUnits: number): number {
  const cap = Math.max(1, Math.floor(Number.isFinite(maxUnits) ? maxUnits : 1));
  if (!Number.isFinite(raw)) return 1;
  return Math.max(1, Math.min(cap, Math.floor(raw)));
}

export function saveWorkOfferCommitment(params: {
  orderId: string;
  orderCode: string;
  units: number;
  maxUnits: number;
  unitLabel: string;
  memberName?: string | null;
  respondedAt?: string;
}): StoredWorkOfferResponse {
  const memberKey = getWorkOfferMemberKey(params.memberName);
  const committedUnits = clampCommittedUnits(params.units, params.maxUnits);
  const record: StoredWorkOfferResponse = {
    orderId: params.orderId,
    orderCode: params.orderCode,
    status: "accepted",
    committedUnits,
    unitLabel: params.unitLabel,
    memberKey,
    respondedAt: params.respondedAt ?? new Date().toISOString(),
  };

  const map = readOfferStoreMap();
  const prevForMember = map[memberKey] ?? {};
  map[memberKey] = {
    ...prevForMember,
    [params.orderId]: record,
  };
  writeOfferStoreMap(map);
  return record;
}

export function declineWorkOffer(params: {
  orderId: string;
  orderCode: string;
  unitLabel: string;
  memberName?: string | null;
  respondedAt?: string;
}): StoredWorkOfferResponse {
  const memberKey = getWorkOfferMemberKey(params.memberName);
  const record: StoredWorkOfferResponse = {
    orderId: params.orderId,
    orderCode: params.orderCode,
    status: "declined",
    committedUnits: 0,
    unitLabel: params.unitLabel,
    memberKey,
    respondedAt: params.respondedAt ?? new Date().toISOString(),
  };

  const map = readOfferStoreMap();
  const prevForMember = map[memberKey] ?? {};
  map[memberKey] = {
    ...prevForMember,
    [params.orderId]: record,
  };
  writeOfferStoreMap(map);
  return record;
}

export function clearWorkOfferResponses(): void {
  for (const k of Object.keys(memoryOfferStore)) {
    delete memoryOfferStore[k];
  }
  if (typeof window !== "undefined" && window.localStorage) {
    try {
      window.localStorage.removeItem(WORK_OFFERS_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }
}

export function getTotalOrderUnits(order: Order): number {
  const sum = order.items.reduce((acc, item) => acc + (item.quantity || 0), 0);
  return Math.max(1, sum);
}

export function getRemainingOrderUnits(
  order: Order,
  readiness?: OrderReadiness | null
): number {
  const total = getTotalOrderUnits(order);
  if (!readiness) return total;
  const remaining = Math.max(
    0,
    (readiness.ordered_quantity || total) - (readiness.logged_quantity || 0)
  );
  return remaining > 0 ? remaining : total;
}

export function filterActiveWorkOfferOrders(
  orders: Order[],
  readinessByOrder?: Record<string, OrderReadiness>
): Order[] {
  const openOrders = orders.filter((order) => {
    if (order.status === "completed" || order.status === "ready_for_dispatch") {
      return false;
    }
    if (order.qualityPassed) return false;
    const readiness = readinessByOrder?.[order.id];
    if (readiness) {
      const pending =
        readiness.pending_production_quantity ??
        Math.max(0, readiness.ordered_quantity - readiness.logged_quantity);
      return pending > 0;
    }
    return true;
  });

  if (openOrders.length > 0) return openOrders;
  const nonCompleted = orders.filter((o) => o.status !== "completed");
  return nonCompleted.length > 0 ? nonCompleted : orders;
}

export function getRequiredSkillsForOrder(order: Order, locale: Locale): string[] {
  const catId = (order.items[0]?.productCategoryId || "").toLowerCase();
  const catLabel = (order.categoryLabel || "").toLowerCase();

  const isGarments = catId === "garments" || catLabel.includes("garment");
  const isFood = catId === "food" || catLabel.includes("food");
  const isCrafts = catId === "crafts" || catLabel.includes("craft");

  if (isGarments) {
    if (locale === "mr") return ["शिलाई", "कटिंग", "फिनिशिंग"];
    if (locale === "hi") return ["सिलाई", "कटिंग", "फ़िनिशिंग"];
    return ["Stitching", "Cutting", "Finishing"];
  }
  if (isFood) {
    if (locale === "mr") return ["निवड व मसाला", "बरणी भरणे व सील", "लेबलिंग"];
    if (locale === "hi") return ["छंटाई व मसाला", "जार पैकिंग व सील", "लेबलिंग"];
    return ["Sorting & Mixing", "Filling & Sealing", "Labelling"];
  }
  if (isCrafts) {
    if (locale === "mr") return ["मातीकाम / आकार", "हात रंगकाम", "सुरक्षित पॅकिंग"];
    if (locale === "hi") return ["आकार देना", "हाथ से पेंटिंग", "सुरक्षित पैकिंग"];
    return ["Shaping", "Hand Painting", "Protective Packing"];
  }
  if (locale === "mr") return ["तयारी", "उत्पादन", "पॅकिंग"];
  if (locale === "hi") return ["तैयारी", "उत्पादन", "पैकिंग"];
  return ["Preparation", "Production", "Finishing"];
}

export function getQualityParametersForOrder(
  order: Order,
  locale: Locale
): string[] {
  const checklist = order.items.flatMap((it) => it.qualityChecklist ?? []);
  if (checklist.length > 0) {
    return checklist.map((item) => localizeChecklistItemLabel(item.label, locale));
  }
  if (locale === "mr") {
    return ["पहिले ५ नग पायलट तपासणी", "स्वच्छ कडा आणि एकसमान फिनिश"];
  }
  if (locale === "hi") {
    return ["पहले 5 पीस पायलट जांच", "साफ़ किनारे और एकसमान फ़िनिश"];
  }
  return ["First-5 pilot check", "Clean edges and consistent finish"];
}

export function formatOfferDeadline(isoDate: string, locale: Locale): string {
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  try {
    const loc = locale === "mr" ? "mr-IN" : locale === "hi" ? "hi-IN" : "en-IN";
    return parsed.toLocaleDateString(loc, {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  } catch {
    return isoDate.slice(0, 10);
  }
}

export interface WorkOffersCopy {
  eyebrow: string;
  title: string;
  subtitle: string;
  refreshButton: string;
  defaultLeaderName: string;
  assignedByLabel: string;
  buyerLabel: string;
  totalUnitsLabel: string;
  remainingUnitsLabel: string;
  deadlineLabel: string;
  qualityParamsLabel: string;
  skillsLabel: string;
  acceptButton: string;
  declineButton: string;
  commitmentPrompt: (deadline: string) => string;
  commitmentHelper: (maxUnits: number, unitLabel: string) => string;
  confirmCommitmentButton: string;
  cancelButton: string;
  committedBadge: (units: number, unitLabel: string) => string;
  declinedBadge: string;
  updateNotice: string;
  listenButton: string;
  stopListeningButton: string;
  ttsUnavailable: string;
  emptyOffers: string;
}

export const WORK_OFFERS_COPY: Record<Locale, WorkOffersCopy> = {
  en: {
    eyebrow: "Member Work Opportunities",
    title: "Work Offers",
    subtitle:
      "Review new bulk orders shared by your group leader, check quality requirements and deadlines, and commit the units you can comfortably complete.",
    refreshButton: "Refresh",
    defaultLeaderName: "Manglatai (Group Leader)",
    assignedByLabel: "Assigned By",
    buyerLabel: "Buyer / Company",
    totalUnitsLabel: "Total Order Units",
    remainingUnitsLabel: "Available to Commit",
    deadlineLabel: "Expected Completion Deadline",
    qualityParamsLabel: "Quality Parameters",
    skillsLabel: "Required Skills",
    acceptButton: "I Want to Work for This",
    declineButton: "I Don't Want to Work for This",
    commitmentPrompt: (deadline) =>
      `How many units can you commit to complete before ${deadline}?`,
    commitmentHelper: (maxUnits, unitLabel) =>
      `Choose between 1 and ${maxUnits} remaining ${unitLabel}.`,
    confirmCommitmentButton: "Confirm Commitment",
    cancelButton: "Cancel",
    committedBadge: (units, unitLabel) => `Committed: ${units} ${unitLabel}`,
    declinedBadge: "Declined",
    updateNotice: "Your response is saved locally for this order.",
    listenButton: "Read Aloud",
    stopListeningButton: "Stop Reading",
    ttsUnavailable:
      "Speech read-aloud is unavailable here — please review the details above.",
    emptyOffers: "No open work offers right now. Check back after the leader records a new order.",
  },
  mr: {
    eyebrow: "सदस्य कामाच्या संधी",
    title: "कामाच्या संधी",
    subtitle:
      "गट प्रमुखांनी दिलेली नवीन ऑर्डर पहा, गुणवत्ता अटी व अंतिम तारीख तपासा आणि तुम्ही पूर्ण करू शकता तेवढ्या नगांची खात्री नोंदवा.",
    refreshButton: "ताजे करा",
    defaultLeaderName: "मंगलाताई (गट प्रमुख)",
    assignedByLabel: "कोणी दिले",
    buyerLabel: "खरेदीदार / कंपनी",
    totalUnitsLabel: "एकूण ऑर्डर नग",
    remainingUnitsLabel: "शिल्लक नग",
    deadlineLabel: "पूर्ण करण्याची अंतिम तारीख",
    qualityParamsLabel: "गुणवत्तेचे निकष",
    skillsLabel: "आवश्यक कौशल्ये",
    acceptButton: "मला हे काम करायचे आहे",
    declineButton: "मला हे काम करायचे नाही",
    commitmentPrompt: (deadline) =>
      `${deadline} पूर्वी तुम्ही किती नग पूर्ण करण्याची जबाबदारी घेऊ शकता?`,
    commitmentHelper: (maxUnits, unitLabel) =>
      `१ ते ${maxUnits} ${unitLabel} या दरम्यान संख्या निवडा.`,
    confirmCommitmentButton: "माझी संख्या पक्की करा",
    cancelButton: "रद्द करा",
    committedBadge: (units, unitLabel) => `नोंदवले: ${units} ${unitLabel}`,
    declinedBadge: "नकार दिला",
    updateNotice: "तुमचा निर्णय या ऑर्डरसाठी सुरक्षित जतन केला आहे.",
    listenButton: "मोठ्याने ऐका",
    stopListeningButton: "वाचणे थांबवा",
    ttsUnavailable:
      "या ब्राउझरमध्ये आवाज वाचन उपलब्ध नाही — कृपया वरील माहिती वाचा.",
    emptyOffers: "सध्या कोणतीही नवीन कामाची संधी उपलब्ध नाही.",
  },
  hi: {
    eyebrow: "सदस्य कार्य अवसर",
    title: "काम के प्रस्ताव",
    subtitle:
      "समूह प्रमुख द्वारा साझा किए गए नए ऑर्डर देखें, गुणवत्ता नियम और अंतिम तारीख जांचें, और जितनी इकाइयां आप पूरी कर सकती हैं उनकी पुष्टि करें।",
    refreshButton: "रीफ़्रेश",
    defaultLeaderName: "मंगलाताई (समूह प्रमुख)",
    assignedByLabel: "द्वारा आवंटित",
    buyerLabel: "खरीदार / कंपनी",
    totalUnitsLabel: "कुल ऑर्डर इकाइयां",
    remainingUnitsLabel: "उपलब्ध इकाइयां",
    deadlineLabel: "अपेक्षित अंतिम तारीख",
    qualityParamsLabel: "गुणवत्ता मापदंड",
    skillsLabel: "आवश्यक कौशल",
    acceptButton: "मैं यह काम करना चाहती हूँ",
    declineButton: "मैं यह काम नहीं करना चाहती",
    commitmentPrompt: (deadline) =>
      `${deadline} से पहले आप कितनी इकाइयां पूरी करने की ज़िम्मेदारी ले सकती हैं?`,
    commitmentHelper: (maxUnits, unitLabel) =>
      `1 से ${maxUnits} ${unitLabel} के बीच संख्या चुनें।`,
    confirmCommitmentButton: "कमिटमेंट पक्का करें",
    cancelButton: "रद्द करें",
    committedBadge: (units, unitLabel) => `स्वीकृत: ${units} ${unitLabel}`,
    declinedBadge: "अस्वीकृत",
    updateNotice: "आपका उत्तर इस ऑर्डर के लिए सहेज लिया गया है।",
    listenButton: "ज़ोर से सुनें",
    stopListeningButton: "पढ़ना रोकें",
    ttsUnavailable:
      "इस ब्राउज़र में स्पीच सिंथेसिस उपलब्ध नहीं है — कृपया ऊपर लिखा विवरण पढ़ें।",
    emptyOffers: "अभी कोई नया काम उपलब्ध नहीं है।",
  },
};

export function buildWorkOfferReadbackSentence(params: {
  order: Order;
  assignedBy: string;
  totalUnits: number;
  remainingUnits: number;
  deadlineLabel: string;
  qualityParams: string[];
  skills: string[];
  locale: Locale;
}): string {
  const {
    order,
    assignedBy,
    totalUnits,
    remainingUnits,
    deadlineLabel,
    qualityParams,
    skills,
    locale,
  } = params;
  const orderTitle = localizeOrderTitle(order.title, locale);
  const buyerName = localizeBuyerName(order.buyerName, locale);
  const rawUnit = order.items[0]?.unit.label ?? "units";
  const unitLabel = localizeUnitLabel(rawUnit, locale);
  const qualitySummary = qualityParams.slice(0, 2).join(", ");
  const skillSummary = skills.join(", ");

  if (locale === "mr") {
    return `${order.code}: ${orderTitle}. खरेदीदार ${buyerName}, यांनी दिले: ${assignedBy}. एकूण ${totalUnits} ${unitLabel}, शिल्लक ${remainingUnits} ${unitLabel}. अंतिम तारीख ${deadlineLabel}. कौशल्ये: ${skillSummary}. गुणवत्ता अटी: ${qualitySummary}.`;
  }
  if (locale === "hi") {
    return `${order.code}: ${orderTitle}. खरीदार ${buyerName}, आवंटनकर्ता ${assignedBy}. कुल ${totalUnits} ${unitLabel}, शेष ${remainingUnits} ${unitLabel}. अंतिम तारीख ${deadlineLabel}. आवश्यक कौशल: ${skillSummary}. गुणवत्ता नियम: ${qualitySummary}.`;
  }
  return `${order.code}: ${orderTitle}. Buyer ${buyerName}, assigned by ${assignedBy}. ${totalUnits} total ${unitLabel}, ${remainingUnits} remaining before ${deadlineLabel}. Required skills: ${skillSummary}. Quality checks: ${qualitySummary}.`;
}
