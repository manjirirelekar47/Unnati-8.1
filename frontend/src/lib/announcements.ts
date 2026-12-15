import type { Locale } from "./i18n";
import type { Announcement, AnnouncementCategory } from "../types/api";

export const ANNOUNCEMENT_CATEGORIES: AnnouncementCategory[] = [
  "new_order",
  "billing_status",
  "payment_received",
  "meeting_details",
  "general",
];

export const DISMISSED_ANNOUNCEMENTS_STORAGE_KEY =
  "unnati_dismissed_announcement_ids_v1";
export const ANNOUNCEMENTS_CHANGED_EVENT = "unnati-announcements-changed";

const memoryDismissedMap: Record<string, string[]> = {};

export function getDismissedScopeKey(
  role: string | null | undefined,
  accountName?: string | null
): string {
  const cleanRole = (role || "leader").trim().toLowerCase() || "leader";
  const cleanAccount = (accountName || "").trim().toLowerCase() || "default";
  return `${cleanRole}:${cleanAccount}`;
}

function readDismissedMap(): Record<string, string[]> {
  if (typeof window === "undefined" || !window.localStorage) {
    return { ...memoryDismissedMap };
  }
  try {
    const raw = window.localStorage.getItem(DISMISSED_ANNOUNCEMENTS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    return parsed as Record<string, string[]>;
  } catch {
    return { ...memoryDismissedMap };
  }
}

function writeDismissedMap(map: Record<string, string[]>): void {
  for (const k of Object.keys(memoryDismissedMap)) {
    delete memoryDismissedMap[k];
  }
  Object.assign(memoryDismissedMap, map);
  if (typeof window !== "undefined" && window.localStorage) {
    try {
      window.localStorage.setItem(
        DISMISSED_ANNOUNCEMENTS_STORAGE_KEY,
        JSON.stringify(map)
      );
    } catch {
      // Ignore quota errors
    }
  }
}

export function notifyAnnouncementsChanged(): void {
  if (typeof window !== "undefined" && typeof window.dispatchEvent === "function") {
    try {
      const evt =
        typeof CustomEvent === "function"
          ? new CustomEvent(ANNOUNCEMENTS_CHANGED_EVENT)
          : new Event(ANNOUNCEMENTS_CHANGED_EVENT);
      window.dispatchEvent(evt);
    } catch {
      // Ignore event dispatch errors in restricted environments
    }
  }
}

export function readDismissedAnnouncementIds(
  role: string | null | undefined,
  accountName?: string | null
): string[] {
  const scope = getDismissedScopeKey(role, accountName);
  const map = readDismissedMap();
  const list = map[scope];
  return Array.isArray(list) ? list.map(String) : [];
}

export function dismissAnnouncementsForUser(
  announcementIds: string[],
  role: string | null | undefined,
  accountName?: string | null
): string[] {
  const scope = getDismissedScopeKey(role, accountName);
  const map = readDismissedMap();
  const current = new Set(Array.isArray(map[scope]) ? map[scope].map(String) : []);
  for (const id of announcementIds) {
    if (id) current.add(id);
  }
  const next = Array.from(current);
  map[scope] = next;
  writeDismissedMap(map);
  notifyAnnouncementsChanged();
  return next;
}

export function clearDismissedAnnouncements(): void {
  for (const k of Object.keys(memoryDismissedMap)) {
    delete memoryDismissedMap[k];
  }
  if (typeof window !== "undefined" && window.localStorage) {
    try {
      window.localStorage.removeItem(DISMISSED_ANNOUNCEMENTS_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }
  notifyAnnouncementsChanged();
}

export function sortAnnouncementsNewestFirst(
  announcements: Announcement[]
): Announcement[] {
  return [...announcements].sort((a, b) => {
    const tA = Date.parse(a.createdAt) || 0;
    const tB = Date.parse(b.createdAt) || 0;
    return tB - tA;
  });
}

export function getUnseenAnnouncements(
  announcements: Announcement[],
  dismissedIds: string[]
): Announcement[] {
  const dismissedSet = new Set(dismissedIds);
  return sortAnnouncementsNewestFirst(announcements).filter(
    (item) => !dismissedSet.has(item.id)
  );
}

export function getLatestUnseenAnnouncement(
  announcements: Announcement[],
  dismissedIds: string[]
): Announcement | null {
  return getUnseenAnnouncements(announcements, dismissedIds)[0] ?? null;
}

export interface AnnouncementsScreenCopy {
  eyebrow: string;
  title: string;
  subtitle: string;
  categories: Record<AnnouncementCategory, string>;
  composerTitle: string;
  composerSubtitle: string;
  categoryLabel: string;
  orderLabel: string;
  noOrderOption: string;
  titleLabel: string;
  titlePlaceholder: string;
  messageLabel: string;
  messagePlaceholder: string;
  publishButton: string;
  publishingButton: string;
  validationWarning: string;
  publishedSuccess: string;
  feedTitle: string;
  feedSubtitle: string;
  newBadge: string;
  orderChipPrefix: string;
  postedByPrefix: string;
  listenButton: string;
  stopListeningButton: string;
  ttsUnavailable: string;
  emptyFeed: string;
  bannerBadge: string;
  bannerViewAll: string;
  bannerDismissAria: string;
}

export const ANNOUNCEMENTS_COPY: Record<Locale, AnnouncementsScreenCopy> = {
  en: {
    eyebrow: "Shared SHG Updates",
    title: "Group Announcements",
    subtitle:
      "Clear updates on new bulk orders, buyer payments, billing status, and weekly SHG meetings — shared across leaders, members, and quality checkers.",
    categories: {
      new_order: "New Order",
      billing_status: "Billing Status",
      payment_received: "Payment Received",
      meeting_details: "Meeting Details",
      general: "General",
    },
    composerTitle: "Publish New Announcement",
    composerSubtitle:
      "Only the group leader can post. Everyone in the group immediately receives a top alert banner.",
    categoryLabel: "Announcement Category",
    orderLabel: "Linked Order (Optional)",
    noOrderOption: "No specific order",
    titleLabel: "Headline",
    titlePlaceholder: "e.g. Dispatch scheduled for 100 Tote Sets tomorrow",
    messageLabel: "Short Message",
    messagePlaceholder:
      "Write clear, simple details that members and checkers can also listen to aloud…",
    publishButton: "Publish Announcement",
    publishingButton: "Publishing…",
    validationWarning: "Please enter both a headline and a short message.",
    publishedSuccess:
      "Announcement published! All group members will see the alert banner.",
    feedTitle: "Recent Group Updates",
    feedSubtitle:
      "Tap Read Aloud on any card to listen in English, Marathi, or Hindi.",
    newBadge: "New",
    orderChipPrefix: "Order",
    postedByPrefix: "Posted by",
    listenButton: "Read Aloud",
    stopListeningButton: "Stop Reading",
    ttsUnavailable:
      "Speech read-aloud is unavailable here — please read the card text above.",
    emptyFeed: "No announcements posted yet.",
    bannerBadge: "New Announcement",
    bannerViewAll: "View All",
    bannerDismissAria: "Dismiss announcement notification",
  },
  mr: {
    eyebrow: "बचत गट सूचना फलक",
    title: "गट घोषणा",
    subtitle:
      "नवीन ऑर्डर, बिलिंग स्थिती, खरेदीदार पेमेंट आणि साप्ताहिक बैठकीची सर्व माहिती — प्रमुख, सदस्य आणि गुणवत्ता तपासणीस यांच्यासाठी एकाच ठिकाणी.",
    categories: {
      new_order: "नवीन ऑर्डर",
      billing_status: "बिलिंग स्थिती",
      payment_received: "पेमेंट जमा",
      meeting_details: "बैठक तपशील",
      general: "सर्वसाधारण",
    },
    composerTitle: "नवीन घोषणा प्रसारित करा",
    composerSubtitle:
      "फक्त गट प्रमुख घोषणा पोस्ट करू शकतात. पोस्ट करताच संपूर्ण गटाला वर सूचना पट्टी दिसेल.",
    categoryLabel: "घोषणेचा प्रकार",
    orderLabel: "संबंधित ऑर्डर (ऐच्छिक)",
    noOrderOption: "कोणतीही विशिष्ट ऑर्डर नाही",
    titleLabel: "मुख्य विषय",
    titlePlaceholder: "उदा. उद्या १०० बॅग सेट रवाना होणार आहेत",
    messageLabel: "थोडक्यात संदेश",
    messagePlaceholder:
      "सदस्यांना वाचता व ऐकता येईल अशी सोपी आणि स्पष्ट माहिती लिहा…",
    publishButton: "घोषणा प्रसारित करा",
    publishingButton: "प्रसारित होत आहे…",
    validationWarning: "कृपया मुख्य विषय आणि संदेश दोन्ही लिहा.",
    publishedSuccess:
      "घोषणा प्रसारित झाली! सर्व सदस्यांना वर नवीन सूचना दिसेल.",
    feedTitle: "ताज्या गट घोषणा",
    feedSubtitle:
      "कोणतीही घोषणा ऐकण्यासाठी कार्डवरील 'मोठ्याने ऐका' बटण दाबा.",
    newBadge: "नवीन",
    orderChipPrefix: "ऑर्डर",
    postedByPrefix: "पोस्ट:",
    listenButton: "मोठ्याने ऐका",
    stopListeningButton: "वाचणे थांबवा",
    ttsUnavailable:
      "या ब्राउझरमध्ये आवाज वाचन उपलब्ध नाही — कृपया वरील माहिती वाचा.",
    emptyFeed: "अद्याप कोणतीही घोषणा नाही.",
    bannerBadge: "नवीन घोषणा",
    bannerViewAll: "सर्व पहा",
    bannerDismissAria: "घोषणा सूचना बंद करा",
  },
  hi: {
    eyebrow: "समूह सूचना पट्ट",
    title: "समूह घोषणाएं",
    subtitle:
      "नए थोक ऑर्डर, बिलिंग स्थिति, भुगतान प्राप्ति और साप्ताहिक बैठक की जानकारी — प्रमुख, सदस्य और गुणवत्ता जांचकर्ता सभी के लिए।",
    categories: {
      new_order: "नया ऑर्डर",
      billing_status: "बिलिंग स्थिति",
      payment_received: "भुगतान प्राप्त",
      meeting_details: "बैठक विवरण",
      general: "सामान्य",
    },
    composerTitle: "नई घोषणा प्रकाशित करें",
    composerSubtitle:
      "केवल समूह प्रमुख नई घोषणा जोड़ सकते हैं। प्रकाशित होते ही सभी सदस्यों को ऊपर सूचना पट्टी दिखेगी।",
    categoryLabel: "घोषणा श्रेणी",
    orderLabel: "संबद्ध ऑर्डर (वैकल्पिक)",
    noOrderOption: "कोई विशिष्ट ऑर्डर नहीं",
    titleLabel: "शीर्षक",
    titlePlaceholder: "जैसे कल 100 टोट बैग सेट डिस्पैच होंगे",
    messageLabel: "संक्षिप्त संदेश",
    messagePlaceholder:
      "सदस्यों के पढ़ने और सुनने के लिए सरल और स्पष्ट संदेश लिखें…",
    publishButton: "घोषणा प्रकाशित करें",
    publishingButton: "प्रकाशित हो रहा है…",
    validationWarning: "कृपया शीर्षक और संक्षिप्त संदेश दोनों लिखें।",
    publishedSuccess:
      "घोषणा प्रकाशित हो गई! समूह के सभी सदस्यों को ऊपर सूचना दिखेगी।",
    feedTitle: "ताज़ा समूह घोषणाएं",
    feedSubtitle:
      "किसी भी घोषणा को सुनने के लिए कार्ड पर 'ज़ोर से सुनें' बटन दबाएं।",
    newBadge: "नया",
    orderChipPrefix: "ऑर्डर",
    postedByPrefix: "द्वारा:",
    listenButton: "ज़ोर से सुनें",
    stopListeningButton: "पढ़ना रोकें",
    ttsUnavailable:
      "इस ब्राउज़र में स्पीच सिंथेसिस उपलब्ध नहीं है — कृपया ऊपर लिखा संदेश पढ़ें।",
    emptyFeed: "अभी तक कोई घोषणा नहीं की गई है।",
    bannerBadge: "नई घोषणा",
    bannerViewAll: "सभी देखें",
    bannerDismissAria: "घोषणा सूचना बंद करें",
  },
  kn: {
    eyebrow: "ಹಂಚಿದ ಸ್ವಸಹಾಯ ಸಂಘದ ಮಾಹಿತಿ",
    title: "ಗುಂಪಿನ ಪ್ರಕಟಣೆಗಳು",
    subtitle:
      "ಹೊಸ ಬೃಹತ್ ಆರ್ಡರ್‌ಗಳು, ಖರೀದಿದಾರರ ಪಾವತಿಗಳು, ಬಿಲ್ಲಿಂಗ್ ಸ್ಥಿತಿ ಮತ್ತು ಸಾಪ್ತಾಹಿಕ ಸ್ವಸಹಾಯ ಸಂಘದ ಸಭೆಗಳ ಸ್ಪಷ್ಟ ಮಾಹಿತಿ — ನಾಯಕಿಯರು, ಸದಸ್ಯರು ಮತ್ತು ಗುಣಮಟ್ಟ ಪರಿಶೀಲಕರಿಗೆ ಒಂದೇ ಸ್ಥಳದಲ್ಲಿ.",
    categories: {
      new_order: "ಹೊಸ ಆರ್ಡರ್",
      billing_status: "ಬಿಲ್ಲಿಂಗ್ ಸ್ಥಿತಿ",
      payment_received: "ಪಾವತಿ ಸ್ವೀಕೃತ",
      meeting_details: "ಸಭೆಯ ವಿವರಗಳು",
      general: "ಸಾಮಾನ್ಯ",
    },
    composerTitle: "ಹೊಸ ಪ್ರಕಟಣೆ ಪ್ರಕಟಿಸಿ",
    composerSubtitle:
      "ಗುಂಪಿನ ನಾಯಕಿ ಮಾತ್ರ ಪ್ರಕಟಿಸಬಹುದು. ಪ್ರಕಟಿಸಿದ ತಕ್ಷಣ ಗುಂಪಿನ ಎಲ್ಲರಿಗೂ ಮೇಲ್ಭಾಗದಲ್ಲಿ ಸೂಚನೆ ಕಾಣಿಸುತ್ತದೆ.",
    categoryLabel: "ಪ್ರಕಟಣೆಯ ವರ್ಗ",
    orderLabel: "ಸಂಬಂಧಿತ ಆರ್ಡರ್ (ಐಚ್ಛಿಕ)",
    noOrderOption: "ಯಾವುದೇ ನಿರ್ದಿಷ್ಟ ಆರ್ಡರ್ ಇಲ್ಲ",
    titleLabel: "ಶೀರ್ಷಿಕೆ",
    titlePlaceholder: "ಉದಾ. ನಾಳೆ 100 ಟೋಟ್ ಬ್ಯಾಗ್ ಸೆಟ್‌ಗಳ ರವಾನೆ ನಿಗದಿಯಾಗಿದೆ",
    messageLabel: "ಸಂಕ್ಷಿಪ್ತ ಸಂದೇಶ",
    messagePlaceholder:
      "ಸದಸ್ಯರು ಮತ್ತು ಪರಿಶೀಲಕರು ಓದಲು ಮತ್ತು ಗಟ್ಟಿಯಾಗಿ ಕೇಳಲು ಸಾಧ್ಯವಾಗುವಂತೆ ಸರಳ, ಸ್ಪಷ್ಟ ವಿವರಗಳನ್ನು ಬರೆಯಿರಿ…",
    publishButton: "ಪ್ರಕಟಣೆ ಪ್ರಕಟಿಸಿ",
    publishingButton: "ಪ್ರಕಟಿಸಲಾಗುತ್ತಿದೆ…",
    validationWarning: "ದಯವಿಟ್ಟು ಶೀರ್ಷಿಕೆ ಮತ್ತು ಸಂಕ್ಷಿಪ್ತ ಸಂದೇಶ ಎರಡನ್ನೂ ನಮೂದಿಸಿ.",
    publishedSuccess:
      "ಪ್ರಕಟಣೆ ಪ್ರಕಟವಾಗಿದೆ! ಗುಂಪಿನ ಎಲ್ಲಾ ಸದಸ್ಯರಿಗೆ ಸೂಚನಾ ಪಟ್ಟಿ ಕಾಣಿಸುತ್ತದೆ.",
    feedTitle: "ಇತ್ತೀಚಿನ ಗುಂಪಿನ ಮಾಹಿತಿಗಳು",
    feedSubtitle:
      "ಕನ್ನಡ, ಇಂಗ್ಲಿಷ್, ಮರಾಠಿ ಅಥವಾ ಹಿಂದಿಯಲ್ಲಿ ಕೇಳಲು ಯಾವುದೇ ಕಾರ್ಡ್‌ನಲ್ಲಿ 'ಗಟ್ಟಿಯಾಗಿ ಓದಿ' ಒತ್ತಿ.",
    newBadge: "ಹೊಸದು",
    orderChipPrefix: "ಆರ್ಡರ್",
    postedByPrefix: "ಪ್ರಕಟಿಸಿದವರು:",
    listenButton: "ಗಟ್ಟಿಯಾಗಿ ಓದಿ",
    stopListeningButton: "ಓದುವುದನ್ನು ನಿಲ್ಲಿಸಿ",
    ttsUnavailable:
      "ಧ್ವನಿ ಓದುವಿಕೆ ಇಲ್ಲಿ ಲಭ್ಯವಿಲ್ಲ — ದಯವಿಟ್ಟು ಮೇಲಿನ ಕಾರ್ಡ್ ಪಠ್ಯವನ್ನು ಓದಿ.",
    emptyFeed: "ಇನ್ನೂ ಯಾವುದೇ ಪ್ರಕಟಣೆಗಳನ್ನು ಪೋಸ್ಟ್ ಮಾಡಲಾಗಿಲ್ಲ.",
    bannerBadge: "ಹೊಸ ಪ್ರಕಟಣೆ",
    bannerViewAll: "ಎಲ್ಲಾ ನೋಡಿ",
    bannerDismissAria: "ಪ್ರಕಟಣೆ ಸೂಚನೆ ಮುಚ್ಚಿ",
  },
};

export const SEEDED_ANNOUNCEMENT_TRANSLATIONS: Record<
  string,
  Record<Exclude<Locale, "en">, string>
> = {
  "new festival order: 90 terracotta planters": {
    mr: "नवीन सणासुदीची ऑर्डर: ९० टेराकोटा कुंड्या",
    hi: "नया उत्सव ऑर्डर: 90 टेराकोटा गमले",
    kn: "ಹೊಸ ಹಬ್ಬದ ಆರ್ಡರ್: 90 ಟೆರಾಕೋಟಾ ಕುಂಡಗಳು",
  },
  "greencraft homes confirmed 90 hand-painted terracotta festival planters due dec 18. review checklist and member split before dispatch.": {
    mr: "ग्रीनक्राफ्ट होम्सने १८ डिसेंबरपर्यंत ९० हाताने रंगवलेल्या सणासुदीच्या टेराकोटा कुंड्यांची ऑर्डर निश्चित केली आहे. पाठवण्यापूर्वी तपासणी यादी आणि सदस्य वाटप तपासा.",
    hi: "ग्रीनक्राफ्ट होम्स ने 18 दिसंबर तक 90 हाथ से रंगे उत्सव टेराकोटा गमलों का ऑर्डर पक्का किया है। डिस्पैच से पहले जांच सूची और सदस्य बंटवारा देखें।",
    kn: "ಡಿಸೆಂಬರ್ 18 ರೊಳಗೆ ಪೂರೈಸಬೇಕಾದ 90 ಕೈಯಿಂದ ಬಣ್ಣ ಹಚ್ಚಿದ ಹಬ್ಬದ ಟೆರಾಕೋಟಾ ಕುಂಡಗಳನ್ನು ಗ್ರೀನ್‌ಕ್ರಾಫ್ಟ್ ಹೋಮ್ಸ್ ದೃಢಪಡಿಸಿದೆ. ರವಾನೆಗೆ ಮುನ್ನ ಪರಿಶೀಲನಾ ಪಟ್ಟಿ ಮತ್ತು ಸದಸ್ಯರ ಹಂಚಿಕೆಯನ್ನು ಪರಿಶೀಲಿಸಿ.",
  },
  "buyer payment received for ord-2026-101": {
    mr: "ORD-2026-101 साठी खरेदीदाराचे पेमेंट जमा झाले",
    hi: "ORD-2026-101 के लिए खरीदार का भुगतान प्राप्त हुआ",
    kn: "ORD-2026-101 ಗಾಗಿ ಖರೀದಿದಾರರ ಪಾವತಿ ಸ್ವೀಕೃತವಾಗಿದೆ",
  },
  "district craft emporium settled ₹20,400.00 for 100 handloom cotton tote sets. payout release is open for group majority approval.": {
    mr: "जिल्हा हस्तकला एम्पोरियमने १०० हातमाग कॉटन टोट बॅग सेट्ससाठी ₹२०,४००.०० जमा केले आहेत. पेमेंट सोडण्यासाठी गटाची बहुमत मंजुरी सुरू आहे.",
    hi: "जिला हस्तशिल्प एम्पोरियम ने 100 हैंडलूम कॉटन टोट बैग सेट के लिए ₹20,400.00 का भुगतान किया है। भुगतान जारी करने के लिए समूह की बहुमत मंजूरी खुली है।",
    kn: "ಜಿಲ್ಲಾ ಕರಕುಶಲ ಎಂಪೋರಿಯಂ 100 ಕೈಮಗ್ಗದ ಹತ್ತಿ ಟೋಟ್ ಬ್ಯಾಗ್ ಸೆಟ್‌ಗಳಿಗಾಗಿ ₹20,400.00 ಪಾವತಿಸಿದೆ. ಪಾವತಿ ಬಿಡುಗಡೆಗೆ ಗುಂಪಿನ ಬಹುಮತದ ಅನುಮೋದನೆ ತೆರೆದಿದೆ.",
  },
  "weekly shg meeting — friday 4:00 pm": {
    mr: "साप्ताहिक बचत गट बैठक — शुक्रवार सायं. ४:०० वा.",
    hi: "साप्ताहिक समूह बैठक — शुक्रवार शाम 4:00 बजे",
    kn: "ಸಾಪ್ತಾಹಿಕ ಸ್ವಸಹಾಯ ಸಂಘದ ಸಭೆ — ಶುಕ್ರವಾರ ಸಂಜೆ 4:00 ಗಂಟೆಗೆ",
  },
  "all members and quality checkers meet at savitribai community hall on friday at 4:00 pm to review pickle jar labelling and cotton bag stock.": {
    mr: "लोणचे बरण्यांचे लेबलिंग आणि कापडी पिशव्यांचा साठा तपासण्यासाठी सर्व सदस्य व गुणवत्ता तपासणीस शुक्रवारी सायंकाळी ४:०० वाजता सावित्रीबाई समाज मंदिरात भेटावेत.",
    hi: "अचार के जार की लेबलिंग और कपड़े के थैलों के स्टॉक की समीक्षा के लिए सभी सदस्य और गुणवत्ता जांचकर्ता शुक्रवार शाम 4:00 बजे सावित्रीबाई सामुदायिक भवन में मिलें।",
    kn: "ಉಪ್ಪಿನಕಾಯಿ ಜಾರ್ ಲೇಬಲಿಂಗ್ ಮತ್ತು ಹತ್ತಿ ಬ್ಯಾಗ್ ದಾಸ್ತಾನು ಪರಿಶೀಲಿಸಲು ಎಲ್ಲಾ ಸದಸ್ಯರು ಮತ್ತು ಗುಣಮಟ್ಟ ಪರಿಶೀಲಕರು ಶುಕ್ರವಾರ ಸಂಜೆ 4:00 ಗಂಟೆಗೆ ಸಾವಿತ್ರಿಬಾಯಿ ಸಮುದಾಯ ಭವನದಲ್ಲಿ ಸಭೆ ಸೇರಿ.",
  },
  "manglatai (group leader)": {
    mr: "मंगलाताई (गट प्रमुख)",
    hi: "मंगलाताई (समूह प्रमुख)",
    kn: "ಮಂಗಳತಾಯಿ (ಗುಂಪಿನ ನಾಯಕಿ)",
  },
  "group leader": {
    mr: "गट प्रमुख",
    hi: "समूह प्रमुख",
    kn: "ಗುಂಪಿನ ನಾಯಕಿ",
  },
};

export function findStaticAnnouncementTranslation(
  raw: string,
  locale: Locale
): string | null {
  if (locale === "en") return raw;
  const hit = SEEDED_ANNOUNCEMENT_TRANSLATIONS[raw.trim().toLowerCase()];
  return hit ? hit[locale] : null;
}

export function buildAnnouncementReadbackSentence(
  item: Announcement,
  locale: Locale
): string {
  const copy = ANNOUNCEMENTS_COPY[locale];
  const categoryLabel = copy.categories[item.category];
  const orderPart = item.orderCode
    ? locale === "mr"
      ? ` ${item.orderCode} साठी.`
      : locale === "hi"
      ? ` ${item.orderCode} के लिए।`
      : locale === "kn"
      ? ` ${item.orderCode} ಗಾಗಿ.`
      : ` for ${item.orderCode}.`
    : ".";
  if (locale === "mr") {
    return `${categoryLabel}${orderPart} ${item.title}. ${item.message}`;
  }
  if (locale === "hi") {
    return `${categoryLabel}${orderPart} ${item.title}। ${item.message}`;
  }
  if (locale === "kn") {
    return `${categoryLabel}${orderPart} ${item.title}. ${item.message}`;
  }
  return `${categoryLabel}${orderPart} ${item.title}. ${item.message}`;
}
