"use client";

import React, { createContext, useContext, useMemo } from "react";
import { usePersistedSetting } from "@/lib/persisted-store";

export type Locale = "en" | "mr" | "hi";

export interface LocaleOption {
  code: Locale;
  label: string;
  nativeLabel: string;
}

export const LOCALE_OPTIONS: LocaleOption[] = [
  { code: "en", label: "English", nativeLabel: "English" },
  { code: "mr", label: "Marathi", nativeLabel: "मराठी" },
  { code: "hi", label: "Hindi", nativeLabel: "हिंदी" },
];

const dictionaries = {
  en: {
    brandName: "UNNATI",
    brandTagline: "SHG Agentic Order Platform",
    shgGroupName: "Savitribai Mahila Bachat Gat",
    mockModeBadge: "MOCK MODE",
    liveModeBadge: "LIVE API",
    languageLabel: "Language",
    roleLabel: "Demo Role",
    menuButtonLabel: "Menu",
    closeLabel: "Close",
    roles: {
      leader: "Leader",
      member: "Member",
      quality_checker: "Quality Checker",
    },
    roleDescriptions: {
      leader: "Reviews orders, approves proposals & releases group payouts",
      member: "Logs daily production work & tracks personal earnings",
      quality_checker: "Inspects finished batches & uploads verification evidence",
    },
    navGroups: {
      core: "Order & Payout Hub",
      planning: "Costing & Allocation",
      execution: "Work & Quality",
    },
    nav: {
      dashboard: "Overview",
      orders: "Orders",
      proposals: "Proposals",
      payouts: "Payouts",
      agents: "Agents",
      costing: "Costing",
      allocation: "Allocation",
      workLog: "Work Log",
      quality: "Quality",
      approvals: "Approvals",
      evidence: "Evidence",
    },
    dashboard: {
      welcomeTitle: "Namaste! Ready for today’s SHG orders",
      welcomeSubtitle:
        "Coordinate bulk orders, fair piece-rate costing, member work logs, and transparent payouts in one place.",
      activeRoleBanner: "Viewing workspace as",
      quickActionsTitle: "Core Modules",
      teammateModulesTitle: "Partner Modules",
      stats: {
        activeOrders: "Active Orders",
        pendingProposals: "Proposals Inbox",
        readyPayouts: "Pending Payouts",
        activeMembers: "Active Members",
      },
      mockNote: "Running in Mock Mode with sample SHG data until backend APIs connect.",
    },
    placeholder: {
      ownerLabel: "Module Owner",
      routeLabel: "Route",
      statusBadge: "Foundation Ready",
      comingSoonTitle: "Workspace ready for integration",
      comingSoonBody:
        "This route is wired into the shared UNNATI App Shell, i18n context, role switcher, and API client. Replace this placeholder with your feature module.",
      backToOverview: "Back to Overview",
    },
  },
  mr: {
    brandName: "उन्नती",
    brandTagline: "बचत गट ऑर्डर मंच",
    shgGroupName: "सावित्रीबाई महिला बचत गट",
    mockModeBadge: "मॉक मोड",
    liveModeBadge: "लाइव्ह API",
    languageLabel: "भाषा",
    roleLabel: "डेमो भूमिका",
    menuButtonLabel: "मेनू",
    closeLabel: "बंद करा",
    roles: {
      leader: "प्रमुख (Leader)",
      member: "सदस्य (Member)",
      quality_checker: "गुणवत्ता तपासणीस",
    },
    roleDescriptions: {
      leader: "ऑर्डर तपासणे, प्रस्ताव मंजूर करणे आणि गटाचे पेमेंट देणे",
      member: "दैनंदिन कामाची नोंद करणे आणि स्वतःचे उत्पन्न पाहणे",
      quality_checker: "तयार मालाची तपासणी करणे आणि पुरावे अपलोड करणे",
    },
    navGroups: {
      core: "ऑर्डर आणि पेमेंट केंद्र",
      planning: "खर्च आणि वाटप",
      execution: "काम आणि गुणवत्ता",
    },
    nav: {
      dashboard: "मुख्य पृष्ठ",
      orders: "ऑर्डर्स",
      proposals: "प्रस्ताव",
      payouts: "पेमेंट्स",
      agents: "एजंट्स",
      costing: "खर्च अंदाज",
      allocation: "काम वाटप",
      workLog: "कामाची नोंद",
      quality: "गुणवत्ता",
      approvals: "मंजुरी",
      evidence: "पुरावे",
    },
    dashboard: {
      welcomeTitle: "नमस्कार! आजच्या बचत गट ऑर्डर्ससाठी सज्ज",
      welcomeSubtitle:
        "मोठ्या ऑर्डर्स, योग्य दर निश्चिती, सदस्यांच्या कामाची नोंद आणि पारदर्शक पेमेंट एकाच ठिकाणी व्यवस्थापित करा.",
      activeRoleBanner: "सध्याची भूमिका",
      quickActionsTitle: "मुख्य विभाग",
      teammateModulesTitle: "सहकारी विभाग",
      stats: {
        activeOrders: "सक्रिय ऑर्डर्स",
        pendingProposals: "प्रलंबित प्रस्ताव",
        readyPayouts: "देय पेमेंट्स",
        activeMembers: "सक्रिय सदस्य",
      },
      mockNote: "बॅकएंड API जोडेपर्यंत नमुना बचत गट माहितीसह मॉक मोड सुरू आहे.",
    },
    placeholder: {
      ownerLabel: "विभाग प्रमुख",
      routeLabel: "मार्ग",
      statusBadge: "प्रारंभिक रचना तयार",
      comingSoonTitle: "हा विभाग जोडण्यासाठी तयार आहे",
      comingSoonBody:
        "हा मार्ग UNNATI अ‍ॅप शेल, भाषा निवड, भूमिका संदर्भ आणि API क्लायंटशी जोडलेला आहे. येथे तुमचे मुख्य पृष्ठ जोडा.",
      backToOverview: "मुख्य पृष्ठावर जा",
    },
  },
  hi: {
    brandName: "उन्नति",
    brandTagline: "स्वयं सहायता समूह ऑर्डर मंच",
    shgGroupName: "सावित्रीबाई महिला स्वयं सहायता समूह",
    mockModeBadge: "मॉक मोड",
    liveModeBadge: "लाइव API",
    languageLabel: "भाषा",
    roleLabel: "डेमो भूमिका",
    menuButtonLabel: "मेनू",
    closeLabel: "बंद करें",
    roles: {
      leader: "प्रमुख (Leader)",
      member: "सदस्य (Member)",
      quality_checker: "गुणवत्ता निरीक्षक",
    },
    roleDescriptions: {
      leader: "ऑर्डर की समीक्षा, प्रस्ताव स्वीकृति और समूह भुगतान जारी करना",
      member: "दैनिक उत्पादन कार्य दर्ज करना और अपनी आय देखना",
      quality_checker: "तैयार माल की जांच करना और प्रमाण अपलोड करना",
    },
    navGroups: {
      core: "ऑर्डर और भुगतान केंद्र",
      planning: "लागत और आवंटन",
      execution: "कार्य और गुणवत्ता",
    },
    nav: {
      dashboard: "मुख्य पृष्ठ",
      orders: "ऑर्डर",
      proposals: "प्रस्ताव",
      payouts: "भुगतान",
      agents: "एजेंट",
      costing: "लागत",
      allocation: "आवंटन",
      workLog: "कार्य लॉग",
      quality: "गुणवत्ता",
      approvals: "स्वीकृति",
      evidence: "प्रमाण",
    },
    dashboard: {
      welcomeTitle: "नमस्ते! आज के समूह ऑर्डर के लिए तैयार",
      welcomeSubtitle:
        "थोक ऑर्डर, उचित लागत गणना, सदस्यों के कार्य लॉग और पारदर्शी भुगतान को एक साथ संभालें।",
      activeRoleBanner: "वर्तमान डेमो भूमिका",
      quickActionsTitle: "मुख्य मॉड्यूल",
      teammateModulesTitle: "सहयोगी मॉड्यूल",
      stats: {
        activeOrders: "सक्रिय ऑर्डर",
        pendingProposals: "लंबित प्रस्ताव",
        readyPayouts: "लंबित भुगतान",
        activeMembers: "सक्रिय सदस्य",
      },
      mockNote: "बैकएंड API जुड़ने तक नमूना डेटा के साथ मॉक मोड सक्रिय है।",
    },
    placeholder: {
      ownerLabel: "मॉड्यूल स्वामी",
      routeLabel: "रूट",
      statusBadge: "आधार तैयार",
      comingSoonTitle: "यह मॉड्यूल एकीकरण के लिए तैयार है",
      comingSoonBody:
        "यह रूट साझा UNNATI ऐप शेल, भाषा संदर्भ, भूमिका स्विचर और API क्लायंट से जुड़ा है। यहां अपना फीचर पेज जोड़ें।",
      backToOverview: "मुख्य पृष्ठ पर लौटें",
    },
  },
} as const;

export type TranslationDictionary = (typeof dictionaries)["en"];

interface I18nContextValue {
  locale: Locale;
  setLocale: (next: Locale) => void;
  t: TranslationDictionary;
}

const STORAGE_KEY = "unnati_locale";

function isValidLocale(value: string): value is Locale {
  return value === "en" || value === "mr" || value === "hi";
}

const I18nContext = createContext<I18nContextValue | undefined>(undefined);

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocale] = usePersistedSetting<Locale>(
    STORAGE_KEY,
    "en",
    isValidLocale
  );

  const value = useMemo<I18nContextValue>(
    () => ({
      locale,
      setLocale,
      t: dictionaries[locale] as TranslationDictionary,
    }),
    [locale, setLocale]
  );

  return React.createElement(I18nContext.Provider, { value }, children);
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error("useI18n must be used within an I18nProvider");
  }
  return ctx;
}
