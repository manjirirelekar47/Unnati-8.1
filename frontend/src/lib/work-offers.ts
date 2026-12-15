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
export type WorkOfferDisplayStatus = "pending" | "accepted" | "declined";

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

export function getWorkOfferStatus(
  response?: StoredWorkOfferResponse | null
): WorkOfferDisplayStatus {
  if (!response) return "pending";
  return response.status;
}

export function shouldShowWorkOfferActions(
  response?: StoredWorkOfferResponse | null
): boolean {
  return getWorkOfferStatus(response) === "accepted";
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

/**
 * Single source of truth: Member /work-offers displays the exact canonical orders
 * shown to Leader and Quality Checker on /orders with zero mismatch across roles.
 */
export function getCanonicalWorkOfferOrders(orders: Order[]): Order[] {
  return [...orders];
}

export function filterActiveWorkOfferOrders(
  orders: Order[],
  readinessMap?: Record<string, OrderReadiness>
): Order[] {
  return orders.filter((order) => {
    const isCompleted =
      order.status === "completed" || order.status === "ready_for_dispatch";
    if (isCompleted) return false;
    const readiness = readinessMap?.[order.id];
    const readyNow = readiness?.dispatch_ready ?? order.qualityPassed;
    return !readyNow;
  });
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
    if (locale === "kn") return ["ಹೊಲಿಗೆ", "ಕಟಿಂಗ್", "ಫಿನಿಶಿಂಗ್"];
    return ["Stitching", "Cutting", "Finishing"];
  }
  if (isFood) {
    if (locale === "mr") return ["निवड व मसाला", "बरणी भरणे व सील", "लेबलिंग"];
    if (locale === "hi") return ["छंटाई व मसाला", "जार पैकिंग व सील", "लेबलिंग"];
    if (locale === "kn") return ["ವಿಂಗಡಣೆ ಮತ್ತು ಮಿಶ್ರಣ", "ತುಂಬುವಿಕೆ ಮತ್ತು ಸೀಲಿಂಗ್", "ಲೇಬಲಿಂಗ್"];
    return ["Sorting & Mixing", "Filling & Sealing", "Labelling"];
  }
  if (isCrafts) {
    if (locale === "mr") return ["मातीकाम / आकार", "हात रंगकाम", "सुरक्षित पॅकिंग"];
    if (locale === "hi") return ["आकार देना", "हाथ से पेंटिंग", "सुरक्षित पैकिंग"];
    if (locale === "kn") return ["ಆಕಾರ ನೀಡುವುದು", "ಕೈಯಿಂದ ಬಣ್ಣ ಹಚ್ಚುವುದು", "ಸುರಕ್ಷಿತ ಪ್ಯಾಕಿಂಗ್"];
    return ["Shaping", "Hand Painting", "Protective Packing"];
  }
  if (locale === "mr") return ["तयारी", "उत्पादन", "पॅकिंग"];
  if (locale === "hi") return ["तैयारी", "उत्पादन", "पैकिंग"];
  if (locale === "kn") return ["ತಯಾರಿ", "ಉತ್ಪಾದನೆ", "ಫಿನಿಶಿಂಗ್"];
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
  if (locale === "kn") {
    return ["ಮೊದಲ 5 ಪೀಸ್‌ಗಳ ಪೈಲಟ್ ಪರಿಶೀಲನೆ", "ಸ್ವಚ್ಛ ಅಂಚುಗಳು ಮತ್ತು ಏಕರೂಪದ ಫಿನಿಶ್"];
  }
  return ["First-5 pilot check", "Clean edges and consistent finish"];
}

export function formatOfferDeadline(isoDate: string, locale: Locale): string {
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  try {
    const loc =
      locale === "mr"
        ? "mr-IN"
        : locale === "hi"
        ? "hi-IN"
        : locale === "kn"
        ? "kn-IN"
        : "en-IN";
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
  retryButton: string;
  defaultLeaderName: string;
  assignedByLabel: string;
  buyerLabel: string;
  duePrefix: string;
  orderValueLabel: string;
  qualityParamsLabel: string;
  skillsLabel: string;
  pendingBadge: string;
  acceptedBadge: string;
  declinedBadge: string;
  unitsToCommitLabel: string;
  acceptButton: string;
  declineButton: string;
  adjustUnitsButton: string;
  saveUpdatedUnitsButton: string;
  cancelButton: string;
  committedSummary: (units: number, unitLabel: string) => string;
  logCompletedWorkButton: string;
  viewPayoutStatusButton: string;
  shareQuoteButton: string;
  buyerMilestoneLinkButton: string;
  openBuyerPortal: string;
  sendLinkViaSms: string;
  copyBuyerLink: string;
  linkCopiedToast: string;
  smsReadyToast: string;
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
      "Review active group orders, commit the units you can complete before the deadline, and open your daily work log, payouts, or buyer links once accepted.",
    refreshButton: "Refresh",
    retryButton: "Retry",
    defaultLeaderName: "Manglatai (Group Leader)",
    assignedByLabel: "Assigned By",
    buyerLabel: "Buyer",
    duePrefix: "Due",
    orderValueLabel: "Order Value",
    qualityParamsLabel: "Quality Parameters",
    skillsLabel: "Required Skills",
    pendingBadge: "Pending",
    acceptedBadge: "Accepted",
    declinedBadge: "Declined",
    unitsToCommitLabel: "Units to commit",
    acceptButton: "Accept Offer",
    declineButton: "Decline",
    adjustUnitsButton: "Adjust units",
    saveUpdatedUnitsButton: "Update Commitment",
    cancelButton: "Cancel",
    committedSummary: (units, unitLabel) => `Committed: ${units} ${unitLabel}`,
    logCompletedWorkButton: "Log Completed Work",
    viewPayoutStatusButton: "View Payout Status",
    shareQuoteButton: "Share Quote",
    buyerMilestoneLinkButton: "Buyer Milestone Link",
    openBuyerPortal: "Open Buyer Portal",
    sendLinkViaSms: "Send Link via SMS",
    copyBuyerLink: "Copy Buyer Link",
    linkCopiedToast: "Buyer milestone link copied to clipboard.",
    smsReadyToast: "SMS message ready — check your messaging app or clipboard.",
    updateNotice: "Your response is saved for this order.",
    listenButton: "Read Aloud",
    stopListeningButton: "Stop Reading",
    ttsUnavailable:
      "Speech read-aloud is unavailable here — please review the details above.",
    emptyOffers: "No group orders are available yet.",
  },
  mr: {
    eyebrow: "सदस्य कामाच्या संधी",
    title: "कामाच्या संधी",
    subtitle:
      "गटाच्या सर्व ऑर्डर्स पहा, अंतिम तारखेपूर्वी तुम्ही पूर्ण करू शकता तेवढ्या नगांची खात्री नोंदवा आणि स्वीकारलेल्या ऑर्डरसाठी काम नोंद, पेमेंट किंवा खरेदीदार लिंक पहा.",
    refreshButton: "ताजे करा",
    retryButton: "पुन्हा प्रयत्न करा",
    defaultLeaderName: "मंगलाताई (गट प्रमुख)",
    assignedByLabel: "कोणी दिले",
    buyerLabel: "खरेदीदार",
    duePrefix: "अंतिम तारीख",
    orderValueLabel: "ऑर्डर रक्कम",
    qualityParamsLabel: "गुणवत्तेचे निकष",
    skillsLabel: "आवश्यक कौशल्ये",
    pendingBadge: "प्रलंबित",
    acceptedBadge: "स्वीकारले",
    declinedBadge: "नाकारले",
    unitsToCommitLabel: "पूर्ण करण्याची संख्या",
    acceptButton: "काम स्वीकारा",
    declineButton: "नकार द्या",
    adjustUnitsButton: "संख्या बदला",
    saveUpdatedUnitsButton: "संख्या अद्ययावत करा",
    cancelButton: "रद्द करा",
    committedSummary: (units, unitLabel) => `जबाबदारी: ${units} ${unitLabel}`,
    logCompletedWorkButton: "काम नोंदवा",
    viewPayoutStatusButton: "पेमेंट स्थिती पहा",
    shareQuoteButton: "दरपत्रक शेअर करा",
    buyerMilestoneLinkButton: "खरेदीदार टप्पा लिंक",
    openBuyerPortal: "खरेदीदार पोर्टल उघडा",
    sendLinkViaSms: "SMS ने लिंक पाठवा",
    copyBuyerLink: "खरेदीदार लिंक कॉपी करा",
    linkCopiedToast: "खरेदीदार लिंक क्लिपबोर्डवर कॉपी झाली.",
    smsReadyToast: "SMS संदेश तयार आहे.",
    updateNotice: "तुमचा निर्णय या ऑर्डरसाठी जतन केला आहे.",
    listenButton: "मोठ्याने ऐका",
    stopListeningButton: "वाचणे थांबवा",
    ttsUnavailable:
      "या ब्राउझरमध्ये आवाज वाचन उपलब्ध नाही — कृपया वरील माहिती वाचा.",
    emptyOffers: "सध्या कोणतीही ऑर्डर उपलब्ध नाही.",
  },
  hi: {
    eyebrow: "सदस्य कार्य अवसर",
    title: "काम के प्रस्ताव",
    subtitle:
      "समूह के सक्रिय ऑर्डर देखें, अंतिम तारीख से पहले पूरी की जाने वाली इकाइयों की पुष्टि करें और स्वीकार करने के बाद काम दर्ज करें, भुगतान स्थिति या खरीदार लिंक खोलें।",
    refreshButton: "रीफ़्रेश",
    retryButton: "पुनः प्रयास करें",
    defaultLeaderName: "मंगलाताई (समूह प्रमुख)",
    assignedByLabel: "द्वारा आवंटित",
    buyerLabel: "खरीदार",
    duePrefix: "अंतिम तारीख",
    orderValueLabel: "ऑर्डर मूल्य",
    qualityParamsLabel: "गुणवत्ता मापदंड",
    skillsLabel: "आवश्यक कौशल",
    pendingBadge: "लंबित",
    acceptedBadge: "स्वीकृत",
    declinedBadge: "अस्वीकृत",
    unitsToCommitLabel: "कितनी इकाइयां पूरी करेंगी",
    acceptButton: "प्रस्ताव स्वीकार करें",
    declineButton: "अस्वीकार करें",
    adjustUnitsButton: "मात्रा बदलें",
    saveUpdatedUnitsButton: "कमिटमेंट अपडेट करें",
    cancelButton: "रद्द करें",
    committedSummary: (units, unitLabel) => `स्वीकृत: ${units} ${unitLabel}`,
    logCompletedWorkButton: "काम दर्ज करें",
    viewPayoutStatusButton: "भुगतान स्थिति देखें",
    shareQuoteButton: "कोटेशन साझा करें",
    buyerMilestoneLinkButton: "खरीदार चरण लिंक",
    openBuyerPortal: "खरीदार पोर्टल खोलें",
    sendLinkViaSms: "SMS से लिंक भेजें",
    copyBuyerLink: "खरीदार लिंक कॉपी करें",
    linkCopiedToast: "खरीदार लिंक क्लिपबोर्ड पर कॉपी हो गई।",
    smsReadyToast: "SMS संदेश तैयार है।",
    updateNotice: "आपका उत्तर इस ऑर्डर के लिए सहेज लिया गया है।",
    listenButton: "ज़ोर से सुनें",
    stopListeningButton: "पढ़ना रोकें",
    ttsUnavailable:
      "इस ब्राउज़र में स्पीच सिंथेसिस उपलब्ध नहीं है — कृपया ऊपर लिखा विवरण पढ़ें।",
    emptyOffers: "अभी कोई समूह ऑर्डर उपलब्ध नहीं है।",
  },
  kn: {
    eyebrow: "ಸದಸ್ಯರ ಕೆಲಸದ ಅವಕಾಶಗಳು",
    title: "ಕೆಲಸದ ಅವಕಾಶಗಳು",
    subtitle:
      "ಸಕ್ರಿಯ ಗುಂಪು ಆರ್ಡರ್‌ಗಳನ್ನು ಪರಿಶೀಲಿಸಿ, ಕೊನೆಯ ದಿನಾಂಕದ ಮೊದಲು ನೀವು ಪೂರ್ಣಗೊಳಿಸಬಹುದಾದ ಘಟಕಗಳನ್ನು ಒಪ್ಪಿಕೊಳ್ಳಿ ಮತ್ತು ಒಪ್ಪಿಕೊಂಡ ನಂತರ ನಿಮ್ಮ ದೈನಂದಿನ ಕೆಲಸದ ದಾಖಲೆ, ಪಾವತಿಗಳು ಅಥವಾ ಖರೀದಿದಾರರ ಲಿಂಕ್‌ಗಳನ್ನು ತೆರೆಯಿರಿ.",
    refreshButton: "ರಿಫ್ರೆಶ್",
    retryButton: "ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ",
    defaultLeaderName: "ಮಂಗಳತಾಯಿ (ಗುಂಪು ನಾಯಕಿ)",
    assignedByLabel: "ನಿಯೋಜಿಸಿದವರು",
    buyerLabel: "ಖರೀದಿದಾರರು",
    duePrefix: "ಕೊನೆಯ ದಿನಾಂಕ",
    orderValueLabel: "ಆರ್ಡರ್ ಮೌಲ್ಯ",
    qualityParamsLabel: "ಗುಣಮಟ್ಟದ ಮಾನದಂಡಗಳು",
    skillsLabel: "ಅಗತ್ಯ ಕೌಶಲ್ಯಗಳು",
    pendingBadge: "ಬಾಕಿ ಇದೆ",
    acceptedBadge: "ಒಪ್ಪಿಕೊಳ್ಳಲಾಗಿದೆ",
    declinedBadge: "ನಿರಾಕರಿಸಲಾಗಿದೆ",
    unitsToCommitLabel: "ನೀವು ಪೂರ್ಣಗೊಳಿಸುವ ಘಟಕಗಳು",
    acceptButton: "ಅವಕಾಶ ಒಪ್ಪಿಕೊಳ್ಳಿ",
    declineButton: "ನಿರಾಕರಿಸಿ",
    adjustUnitsButton: "ಘಟಕಗಳನ್ನು ಬದಲಿಸಿ",
    saveUpdatedUnitsButton: "ಒಪ್ಪಿಗೆ ನವೀಕರಿಸಿ",
    cancelButton: "ರದ್ದುಮಾಡಿ",
    committedSummary: (units, unitLabel) => `ಒಪ್ಪಿಕೊಂಡಿದ್ದು: ${units} ${unitLabel}`,
    logCompletedWorkButton: "ಪೂರ್ಣಗೊಂಡ ಕೆಲಸ ದಾಖಲಿಸಿ",
    viewPayoutStatusButton: "ಪಾವತಿ ಸ್ಥಿತಿ ನೋಡಿ",
    shareQuoteButton: "ದರಪಟ್ಟಿ ಹಂಚಿಕೊಳ್ಳಿ",
    buyerMilestoneLinkButton: "ಖರೀದಿದಾರರ ಹಂತದ ಲಿಂಕ್",
    openBuyerPortal: "ಖರೀದಿದಾರರ ಪೋರ್ಟಲ್ ತೆರೆಯಿರಿ",
    sendLinkViaSms: "SMS ಮೂಲಕ ಲಿಂಕ್ ಕಳುಹಿಸಿ",
    copyBuyerLink: "ಖರೀದಿದಾರರ ಲಿಂಕ್ ನಕಲಿಸಿ",
    linkCopiedToast: "ಖರೀದಿದಾರರ ಹಂತದ ಲಿಂಕ್ ಕ್ಲಿಪ್‌ಬೋರ್ಡ್‌ಗೆ ನಕಲಿಸಲಾಗಿದೆ.",
    smsReadyToast: "SMS ಸಂದೇಶ ಸಿದ್ಧವಾಗಿದೆ — ನಿಮ್ಮ ಮೆಸೇಜಿಂಗ್ ಆ್ಯಪ್ ಅಥವಾ ಕ್ಲಿಪ್‌ಬೋರ್ಡ್ ಪರಿಶೀಲಿಸಿ.",
    updateNotice: "ಈ ಆರ್ಡರ್‌ಗಾಗಿ ನಿಮ್ಮ ಪ್ರತಿಕ್ರಿಯೆಯನ್ನು ಉಳಿಸಲಾಗಿದೆ.",
    listenButton: "ಗಟ್ಟಿಯಾಗಿ ಓದಿ",
    stopListeningButton: "ಓದುವುದನ್ನು ನಿಲ್ಲಿಸಿ",
    ttsUnavailable:
      "ಇಲ್ಲಿ ಧ್ವನಿ ಓದುವಿಕೆ ಲಭ್ಯವಿಲ್ಲ — ದಯವಿಟ್ಟು ಮೇಲಿನ ವಿವರಗಳನ್ನು ಪರಿಶೀಲಿಸಿ.",
    emptyOffers: "ಇನ್ನೂ ಯಾವುದೇ ಗುಂಪು ಆರ್ಡರ್‌ಗಳು ಲಭ್ಯವಿಲ್ಲ.",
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
  if (locale === "kn") {
    return `${order.code}: ${orderTitle}. ಖರೀದಿದಾರರು ${buyerName}, ನಿಯೋಜಿಸಿದವರು ${assignedBy}. ಒಟ್ಟು ${totalUnits} ${unitLabel}, ${deadlineLabel} ಒಳಗೆ ${remainingUnits} ${unitLabel} ಬಾಕಿ ಇವೆ. ಅಗತ್ಯ ಕೌಶಲ್ಯಗಳು: ${skillSummary}. ಗುಣಮಟ್ಟದ ಪರಿಶೀಲನೆಗಳು: ${qualitySummary}.`;
  }
  return `${order.code}: ${orderTitle}. Buyer ${buyerName}, assigned by ${assignedBy}. ${totalUnits} total ${unitLabel}, ${remainingUnits} remaining before ${deadlineLabel}. Required skills: ${skillSummary}. Quality checks: ${qualitySummary}.`;
}
