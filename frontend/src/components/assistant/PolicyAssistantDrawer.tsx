"use client";

import React, { useState } from "react";
import {
  BookOpen,
  FileUp,
  HelpCircle,
  Send,
  Sparkles,
  Volume2,
  VolumeX,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { apiClient } from "@/lib/api";
import { type Locale, useI18n } from "@/lib/i18n";
import {
  usePageReadAloud,
  useReadAloud,
} from "@/lib/read-aloud-context";
import { useRole } from "@/lib/role-context";
import type { RagCitation } from "@/types/api";

interface ChatTurn {
  id: string;
  query: string;
  answer: string;
  found: boolean;
  citations: RagCitation[];
}

type TopicId = "all" | "wage_notification" | "group_rules" | "buyer_spec" | "faq";

const TOPIC_FILTERS: Array<{
  id: TopicId;
  label: Record<Locale, string>;
}> = [
  { id: "all", label: { en: "All Policies", mr: "सर्व नियम", hi: "सभी नियम", kn: "ಎಲ್ಲಾ ನೀತಿಗಳು" } },
  {
    id: "wage_notification",
    label: { en: "Wage Floor", mr: "किमान वेतन", hi: "न्यूनतम मजदूरी", kn: "ಕನಿಷ್ಠ ಕೂಲಿ" },
  },
  {
    id: "group_rules",
    label: { en: "Group Rules", mr: "गट नियम", hi: "समूह नियम", kn: "ಗುಂಪಿನ ನಿಯಮಗಳು" },
  },
  {
    id: "buyer_spec",
    label: { en: "Quality Specs", mr: "गुणवत्ता", hi: "गुणवत्ता", kn: "ಗುಣಮಟ್ಟ ನಿಯಮಗಳು" },
  },
  { id: "faq", label: { en: "How-To FAQ", mr: "मार्गदर्शक", hi: "मार्गदर्शिका", kn: "ಮಾರ್ಗದರ್ಶಿ FAQ" } },
];

const CATEGORY_SUGGESTIONS: Record<TopicId, Record<Locale, string[]>> = {
  all: {
    en: [
      "What is quality check?",
      "What is the minimum wage floor?",
      "How do payouts and quorum work?",
    ],
    mr: [
      "गुणवत्ता तपासणी कशी असते?",
      "किमान वेतन दर काय आहे?",
      "पेमेंट व गट कोरम कसे काम करते?",
    ],
    hi: [
      "गुणवत्ता जांच क्या है?",
      "न्यूनतम मजदूरी दर क्या है?",
      "भुगतान और कोरम कैसे काम करते हैं?",
    ],
    kn: [
      "ಗುಣಮಟ್ಟ ಪರಿಶೀಲನೆ ಎಂದರೇನು?",
      "ಕನಿಷ್ಠ ಕೂಲಿ ದರ ಎಷ್ಟು?",
      "ಪಾವತಿ ಮತ್ತು ಗುಂಪಿನ ಕೋರಂ ಹೇಗೆ ಕೆಲಸ ಮಾಡುತ್ತದೆ?",
    ],
  },
  wage_notification: {
    en: [
      "What is the minimum daily wage for semi-skilled work?",
      "What is the skilled tailor floor in MH-MWA-2026?",
      "How does Fair Costing warn about underpricing?",
    ],
    mr: [
      "अर्ध-कुशल कामासाठी किमान मजुरी किती आहे?",
      "MH-MWA-2026 नुसार कुशल दराची मर्यादा काय?",
      "कमी दराच्या ऑफरवर खर्च कॅल्क्युलेटर कशी चेतावणी देतो?",
    ],
    hi: [
      "अर्ध-कुशल कार्य के लिए न्यूनतम दैनिक मजदूरी क्या है?",
      "MH-MWA-2026 में कुशल कारीगर की न्यूनतम दर क्या है?",
      "कम कीमत वाले ऑफर पर लागत कैलकुलेटर कैसे चेतावनी देता है?",
    ],
    kn: [
      "ಅರ್ಧ-ಕುಶಲ ಕೆಲಸಕ್ಕೆ ಕನಿಷ್ಠ ದೈನಂದಿನ ಕೂಲಿ ಎಷ್ಟು?",
      "MH-MWA-2026 ನಲ್ಲಿ ಕುಶಲ ದರ್ಜಿಯ ಕನಿಷ್ಠ ದರ ಎಷ್ಟು?",
      "ಕಡಿಮೆ ಬೆಲೆಯ ಆಫರ್ ಕುರಿತು ನ್ಯಾಯಯುತ ವೆಚ್ಚ ಗಣಕವು ಹೇಗೆ ಎಚ್ಚರಿಸುತ್ತದೆ?",
    ],
  },
  group_rules: {
    en: [
      "How does group quorum (YES / NO) work?",
      "Who approves orders and payouts?",
      "How do member disputes and work allocation work?",
    ],
    mr: [
      "गट मंजुरी व कोरम (YES / NO) कसे काम करते?",
      "ऑर्डर आणि पेमेंटला कोण मंजुरी देते?",
      "काम वाटप नियम व मोबदला तक्रार कशी चालते?",
    ],
    hi: [
      "समूह कोरम (YES / NO) कैसे काम करता है?",
      "ऑर्डर और भुगतान को कौन मंजूरी देता है?",
      "कार्य बंटवारा नियम और विवाद दर्ज कैसे होते हैं?",
    ],
    kn: [
      "ಗುಂಪಿನ ಕೋರಂ (YES / NO) ಹೇಗೆ ಕೆಲಸ ಮಾಡುತ್ತದೆ?",
      "ಆರ್ಡರ್‌ಗಳು ಮತ್ತು ಪಾವತಿಗಳನ್ನು ಯಾರು ಅನುಮೋದಿಸುತ್ತಾರೆ?",
      "ಸದಸ್ಯರ ದೂರುಗಳು ಮತ್ತು ಕೆಲಸದ ಹಂಚಿಕೆ ಹೇಗೆ ನಡೆಯುತ್ತದೆ?",
    ],
  },
  buyer_spec: {
    en: [
      "What is quality check and Grade A vs Rework?",
      "What are the cotton tote bag quality checkpoints?",
      "When does dispatch readiness unlock?",
    ],
    mr: [
      "गुणवत्ता तपासणी व पुनर्काम नियम काय आहेत?",
      "कापडी पिशव्यांचे गुणवत्ता निकष कोणते आहेत?",
      "माल पाठवण्याची तयारी केव्हा पूर्ण होते?",
    ],
    hi: [
      "गुणवत्ता जांच और रीवर्क के नियम क्या हैं?",
      "कपड़े के थैलों के गुणवत्ता मानक क्या हैं?",
      "डिस्पैच तैयारी कब अनलॉक होती है?",
    ],
    kn: [
      "ಗುಣಮಟ್ಟ ಪರಿಶೀಲನೆ ಮತ್ತು ಗ್ರೇಡ್ A vs ಮರು-ಕೆಲಸ ಎಂದರೇನು?",
      "ಹತ್ತಿ ಟೋಟ್ ಬ್ಯಾಗ್‌ಗಳ ಗುಣಮಟ್ಟ ತಪಾಸಣೆ ಅಂಶಗಳು ಯಾವುವು?",
      "ರವಾನೆ ಸಿದ್ಧತೆ ಯಾವಾಗ ಅನ್‌ಲಾಕ್ ಆಗುತ್ತದೆ?",
    ],
  },
  faq: {
    en: [
      "How does offline work-log sync work?",
      "How does the 4-stage payout stepper work?",
      "What do Leader, Member, and Checker roles do?",
    ],
    mr: [
      "ऑफलाइन कामाची नोंद कशी सिंक होते?",
      "४-टप्प्यांची मोबदला प्रक्रिया कशी चालते?",
      "प्रमुख, सदस्य आणि तपासणीस भूमिकांचे काम काय?",
    ],
    hi: [
      "ऑफ़लाइन कार्य लॉग कैसे सिंक होता है?",
      "4-चरण भुगतान प्रक्रिया कैसे काम करती है?",
      "प्रमुख, सदस्य और निरीक्षक की क्या भूमिका है?",
    ],
    kn: [
      "ಆಫ್‌ಲೈನ್ ಕೆಲಸದ ಲಾಗ್ ಸಿಂಕ್ ಹೇಗೆ ಕೆಲಸ ಮಾಡುತ್ತದೆ?",
      "4-ಹಂತದ ಪಾವತಿ ಪ್ರಕ್ರಿಯೆ ಹೇಗೆ ಕೆಲಸ ಮಾಡುತ್ತದೆ?",
      "ನಾಯಕಿ, ಸದಸ್ಯರು ಮತ್ತು ಪರಿಶೀಲಕರ ಪಾತ್ರಗಳೇನು?",
    ],
  },
};

const CATEGORY_PLACEHOLDERS: Record<TopicId, Record<Locale, string>> = {
  all: {
    en: "Ask a policy question...",
    mr: "धोरणाबद्दल प्रश्न विचारा...",
    hi: "नीति से जुड़ा प्रश्न पूछें...",
    kn: "ನೀತಿಯ ಕುರಿತು ಪ್ರಶ್ನೆ ಕೇಳಿ...",
  },
  wage_notification: {
    en: "Ask about wage floors...",
    mr: "किमान मजुरीबद्दल विचारा...",
    hi: "न्यूनतम मजदूरी पूछें...",
    kn: "ಕನಿಷ್ಠ ಕೂಲಿಯ ಬಗ್ಗೆ ಕೇಳಿ...",
  },
  group_rules: {
    en: "Ask about group rules...",
    mr: "गट नियमांबद्दल विचारा...",
    hi: "समूह नियमों पर पूछें...",
    kn: "ಗುಂಪಿನ ನಿಯಮಗಳ ಬಗ್ಗೆ ಕೇಳಿ...",
  },
  buyer_spec: {
    en: "Ask about quality specs...",
    mr: "गुणवत्ता निकषांबद्दल विचारा...",
    hi: "गुणवत्ता मानकों पर पूछें...",
    kn: "ಗುಣಮಟ್ಟದ ನಿಯಮಗಳ ಬಗ್ಗೆ ಕೇಳಿ...",
  },
  faq: {
    en: "Ask a how-to question...",
    mr: "वापराबाबत प्रश्न विचारा...",
    hi: "उपयोग से जुड़ा प्रश्न पूछें...",
    kn: "ಬಳಕೆಯ ಕುರಿತು ಪ್ರಶ್ನೆ ಕೇಳಿ...",
  },
};

const DRAWER_COPY: Record<
  Locale,
  {
    triggerLabel: string;
    shortLabel: string;
    title: string;
    subtitle: string;
    inputLabel: string;
    placeholder: string;
    sendLabel: string;
    askingLabel: string;
    sourcesLabel: string;
    emptyTitle: string;
    emptyBody: string;
    suggestedPrefix: string;
    networkError: string;
    uploadToggle: string;
    uploadTitlePlaceholder: string;
    uploadTextPlaceholder: string;
    uploadSubmit: string;
    uploadingLabel: string;
    uploadSuccess: (title: string) => string;
    uploadError: string;
  }
> = {
  en: {
    triggerLabel: "Policy Help",
    shortLabel: "Help",
    title: "UNNATI Policy & Costing Assistant",
    subtitle:
      "Ask about minimum wage floors (MH-MWA-2026), quality specs, costing rules, or group quorum — answered from official SHG docs.",
    inputLabel: "Ask a policy or costing question",
    placeholder: "Ask a policy question...",
    sendLabel: "Ask",
    askingLabel: "Searching SHG docs…",
    sourcesLabel: "Cited Sources",
    emptyTitle: "Grounded answers with citations",
    emptyBody:
      "Tap a suggested question for this topic or type your own in English, मराठी, or हिंदी.",
    suggestedPrefix: "Suggested",
    networkError: "Could not reach the SHG knowledge base right now.",
    uploadToggle: "Upload Policy PDF / Doc",
    uploadTitlePlaceholder: "Document title (e.g. Buyer Stitching Spec)",
    uploadTextPlaceholder: "Or paste policy notes / buyer spec rules here...",
    uploadSubmit: "Add to Knowledge Base",
    uploadingLabel: "Indexing document…",
    uploadSuccess: (title) => `Added "${title}" to SHG policy search.`,
    uploadError: "Please choose a PDF/TXT file or enter policy text (min 10 chars).",
  },
  mr: {
    triggerLabel: "नियम मदत",
    shortLabel: "मदत",
    title: "उन्नती नियम व खर्च सहाय्यक",
    subtitle:
      "किमान वेतन दर (MH-MWA-2026), गुणवत्ता तपासणी, खर्च हिशोब किंवा गट कोरमबद्दल प्रश्न विचारा.",
    inputLabel: "नियम किंवा खर्चाबद्दल प्रश्न विचारा",
    placeholder: "धोरणाबद्दल प्रश्न विचारा...",
    sendLabel: "विचारा",
    askingLabel: "दस्तऐवज तपासत आहे…",
    sourcesLabel: "संदर्भ स्रोत",
    emptyTitle: "संदर्भासह अचूक उत्तरे",
    emptyBody: "या विषयातील प्रश्न निवडा किंवा तुमचा प्रश्न टाइप करा.",
    suggestedPrefix: "सुचवलेले प्रश्न",
    networkError: "सध्या बचत गट नियम माहितीकोशाशी संपर्क होऊ शकला नाही.",
    uploadToggle: "धोरण PDF / दस्तऐवज अपलोड करा",
    uploadTitlePlaceholder: "दस्तऐवजाचे नाव (उदा. खरेदीदार गुणवत्ता नियम)",
    uploadTextPlaceholder: "किंवा नियम / तपशील येथे पेस्ट करा...",
    uploadSubmit: "माहितीकोशात जोडा",
    uploadingLabel: "दस्तऐवज जोडत आहे…",
    uploadSuccess: (title) => `"${title}" धोरण माहितीकोशात यशस्वीरित्या जोडले.`,
    uploadError: "कृपया PDF/TXT फाईल निवडा किंवा किमान १० अक्षरांचा मजकूर लिहा.",
  },
  hi: {
    triggerLabel: "नियम सहायता",
    shortLabel: "सहायता",
    title: "उन्नति नीति और लागत सहायक",
    subtitle:
      "न्यूनतम मजदूरी (MH-MWA-2026), गुणवत्ता मानक, लागत नियम या समूह कोरम के बारे में पूछें।",
    inputLabel: "नीति या लागत से जुड़ा प्रश्न पूछें",
    placeholder: "नीति से जुड़ा प्रश्न पूछें...",
    sendLabel: "पूछें",
    askingLabel: "दस्तावेज़ खोजे जा रहे हैं…",
    sourcesLabel: "उद्धृत स्रोत",
    emptyTitle: "स्रोत के साथ सटीक उत्तर",
    emptyBody: "इस विषय का प्रश्न चुनें या अपना प्रश्न लिखें।",
    suggestedPrefix: "सुझाए गए प्रश्न",
    networkError: "अभी स्वयं सहायता समूह ज्ञान आधार से संपर्क नहीं हो पा रहा है।",
    uploadToggle: "नीति PDF / दस्तावेज़ अपलोड करें",
    uploadTitlePlaceholder: "दस्तावेज़ का नाम (उदा. खरीदार गुणवत्ता मानक)",
    uploadTextPlaceholder: "या नीति / गुणवत्ता नियम यहाँ पेस्ट करें...",
    uploadSubmit: "ज्ञान आधार में जोड़ें",
    uploadingLabel: "दस्तावेज़ जोड़ा जा रहा है…",
    uploadSuccess: (title) => `"${title}" नीति खोज में सफलतापूर्वक जोड़ा गया।`,
    uploadError: "कृपया PDF/TXT फ़ाइल चुनें या कम से कम 10 अक्षरों का पाठ लिखें।",
  },
  kn: {
    triggerLabel: "ನೀತಿ ಸಹಾಯ",
    shortLabel: "ಸಹಾಯ",
    title: "UNNATI ನೀತಿ ಮತ್ತು ವೆಚ್ಚ ಸಹಾಯಕ",
    subtitle:
      "ಕನಿಷ್ಠ ಕೂಲಿ ದರಗಳು (MH-MWA-2026), ಗುಣಮಟ್ಟದ ನಿಯಮಗಳು, ವೆಚ್ಚ ನಿಯಮಗಳು ಅಥವಾ ಗುಂಪಿನ ಕೋರಂ ಬಗ್ಗೆ ಕೇಳಿ — ಅಧಿಕೃತ SHG ದಾಖಲೆಗಳಿಂದ ಉತ್ತರಿಸಲಾಗುತ್ತದೆ.",
    inputLabel: "ನೀತಿ ಅಥವಾ ವೆಚ್ಚದ ಕುರಿತು ಪ್ರಶ್ನೆ ಕೇಳಿ",
    placeholder: "ನೀತಿಯ ಕುರಿತು ಪ್ರಶ್ನೆ ಕೇಳಿ...",
    sendLabel: "ಕೇಳಿ",
    askingLabel: "SHG ದಾಖಲೆಗಳನ್ನು ಹುಡುಕಲಾಗುತ್ತಿದೆ…",
    sourcesLabel: "ಉಲ್ಲೇಖಿಸಿದ ಮೂಲಗಳು",
    emptyTitle: "ಆಧಾರಿತ ಉತ್ತರಗಳು ಮತ್ತು ಉಲ್ಲೇಖಗಳು",
    emptyBody:
      "ಈ ವಿಷಯಕ್ಕೆ ಸೂಚಿಸಲಾದ ಪ್ರಶ್ನೆಯನ್ನು ಟ್ಯಾಪ್ ಮಾಡಿ ಅಥವಾ English, मराठी, हिंदी, ಅಥವಾ ಕನ್ನಡದಲ್ಲಿ ನಿಮ್ಮ ಪ್ರಶ್ನೆಯನ್ನು ಟೈಪ್ ಮಾಡಿ.",
    suggestedPrefix: "ಸೂಚಿಸಿದ ಪ್ರಶ್ನೆಗಳು",
    networkError: "ಈಗ SHG ಜ್ಞಾನ ಕೋಶವನ್ನು ತಲುಪಲು ಸಾಧ್ಯವಾಗುತ್ತಿಲ್ಲ.",
    uploadToggle: "ನೀತಿ PDF / ದಾಖಲೆ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ",
    uploadTitlePlaceholder: "ದಾಖಲೆಯ ಶೀರ್ಷಿಕೆ (ಉದಾ. ಖರೀದಿದಾರರ ಹೊಲಿಗೆ ನಿಯಮ)",
    uploadTextPlaceholder: "ಅಥವಾ ನೀತಿ ಟಿಪ್ಪಣಿಗಳು / ಖರೀದಿದಾರರ ನಿಯಮಗಳನ್ನು ಇಲ್ಲಿ ಅಂಟಿಸಿ...",
    uploadSubmit: "ಜ್ಞಾನ ಕೋಶಕ್ಕೆ ಸೇರಿಸಿ",
    uploadingLabel: "ದಾಖಲೆಯನ್ನು ಸೂಚ್ಯಂಕಗೊಳಿಸಲಾಗುತ್ತಿದೆ…",
    uploadSuccess: (title) => `"${title}" ಅನ್ನು SHG ನೀತಿ ಹುಡುಕಾಟಕ್ಕೆ ಸೇರಿಸಲಾಗಿದೆ.`,
    uploadError: "ದಯವಿಟ್ಟು PDF/TXT ಫೈಲ್ ಆಯ್ಕೆಮಾಡಿ ಅಥವಾ ಕನಿಷ್ಠ 10 ಅಕ್ಷರಗಳ ನೀತಿ ಪಠ್ಯವನ್ನು ನಮೂದಿಸಿ.",
  },
};

export function PolicyAssistantDrawer() {
  const { locale } = useI18n();
  const { role } = useRole();
  const copy = DRAWER_COPY[locale];

  const [open, setOpen] = useState(false);
  const [docType, setDocType] = useState<TopicId>("all");
  const [queryInput, setQueryInput] = useState<string>("");
  const [loading, setLoading] = useState<boolean>(false);
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [showUpload, setShowUpload] = useState<boolean>(false);
  const [uploadTitle, setUploadTitle] = useState<string>("");
  const [uploadText, setUploadText] = useState<string>("");
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadingDoc, setUploadingDoc] = useState<boolean>(false);
  const [uploadFeedback, setUploadFeedback] = useState<string | null>(null);

  const activeTopic = TOPIC_FILTERS.find((topic) => topic.id === docType) ?? TOPIC_FILTERS[0];
  const activeSuggestions = CATEGORY_SUGGESTIONS[docType][locale];
  const activePlaceholder = CATEGORY_PLACEHOLDERS[docType][locale] || copy.placeholder;

  const { speak, stop, isSpeaking, isLoading, activeId } = useReadAloud();
  const latestAnswer = turns.length > 0 ? turns[turns.length - 1].answer : "";
  usePageReadAloud(latestAnswer, {
    enabled: open && Boolean(latestAnswer.trim()),
    priority: 20,
  });

  const submitQuestion = async (rawQuestion: string) => {
    const trimmed = rawQuestion.trim();
    if (!trimmed || loading) return;

    setLoading(true);
    setQueryInput("");
    try {
      let res = await apiClient.queryRag(
        {
          query: trimmed,
          topK: 3,
          docType,
          language: locale,
        },
        { role, locale }
      );
      if (!res.found && docType !== "all") {
        res = await apiClient.queryRag(
          {
            query: trimmed,
            topK: 3,
            docType: "all",
            language: locale,
          },
          { role, locale }
        );
      }
      setTurns((prev) => [
        ...prev,
        {
          id: `rag-${Date.now()}`,
          query: trimmed,
          answer: res.answer,
          found: res.found,
          citations: res.citations ?? [],
        },
      ]);
    } catch (err) {
      setTurns((prev) => [
        ...prev,
        {
          id: `rag-err-${Date.now()}`,
          query: trimmed,
          answer:
            err instanceof Error &&
            err.message.trim() &&
            (locale === "en" ||
              !/failed to fetch|network|load failed|fetch/i.test(err.message))
              ? err.message
              : copy.networkError,
          found: false,
          citations: [],
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleFormSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    void submitQuestion(queryInput);
  };

  const handleUploadPolicy = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (uploadingDoc) return;
    setUploadFeedback(null);
    const cleanTitle = uploadTitle.trim();
    const cleanText = uploadText.trim();
    const targetDocType = docType === "all" ? "buyer_spec" : docType;

    if (!uploadFile && cleanText.length < 10) {
      setUploadFeedback(copy.uploadError);
      return;
    }

    setUploadingDoc(true);
    try {
      const res = uploadFile
        ? await apiClient.ingestRagPdf(
            {
              file: uploadFile,
              fileName: uploadFile.name,
              title: cleanTitle || uploadFile.name.replace(/\.[^.]+$/, ""),
              docType: targetDocType,
              language: locale,
            },
            { role, locale }
          )
        : await apiClient.ingestRagDocument(
            {
              title: cleanTitle || "SHG Custom Policy",
              docType: targetDocType,
              language: locale,
              content: cleanText,
            },
            { role, locale }
          );

      setUploadTitle("");
      setUploadText("");
      setUploadFile(null);
      setShowUpload(false);
      setUploadFeedback(copy.uploadSuccess(res.title));
    } catch (err) {
      setUploadFeedback(err instanceof Error ? err.message : copy.uploadError);
    } finally {
      setUploadingDoc(false);
    }
  };

  return (
    <Sheet
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen);
        if (!nextOpen && activeId?.startsWith("policy-")) {
          stop();
        }
      }}
    >
      <SheetTrigger
        render={
          <Button
            type="button"
            variant="outline"
            data-testid="open-policy-assistant-btn"
            aria-label={copy.triggerLabel}
            title={copy.triggerLabel}
            className="min-h-11 shrink-0 gap-1.5 rounded-full border-border-warm bg-surface-ivory px-2.5 text-xs font-semibold text-ink-plum hover:bg-canvas-peach sm:h-9 sm:min-h-0 sm:px-3"
          />
        }
      >
        <HelpCircle className="size-4 shrink-0 text-accent-terracotta" />
        <span className="hidden sm:inline">{copy.triggerLabel}</span>
      </SheetTrigger>

      <SheetContent
        side="right"
        className="flex h-dvh max-h-dvh w-[94vw] max-w-lg flex-col border-border-warm bg-surface-ivory p-0"
      >
        <SheetHeader className="max-h-[45dvh] shrink-0 overflow-y-auto border-b border-border-warm px-5 py-4 pr-12">
          <SheetTitle className="flex items-center gap-2 font-sans text-lg font-bold text-ink-plum">
            <Sparkles className="size-5 text-accent-terracotta" />
            <span>{copy.title}</span>
          </SheetTitle>
          <SheetDescription className="text-xs leading-relaxed text-ink-body">
            {copy.subtitle}
          </SheetDescription>

          <div className="flex flex-nowrap gap-1.5 overflow-x-auto pt-2 pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0">
            {TOPIC_FILTERS.map((topic) => (
              <button
                key={topic.id}
                type="button"
                aria-pressed={docType === topic.id}
                data-testid={`rag-topic-${topic.id}`}
                onClick={() => setDocType(topic.id)}
                className={`min-h-11 shrink-0 cursor-pointer rounded-full px-3 text-[11px] font-semibold whitespace-nowrap transition-colors sm:min-h-8 ${
                  docType === topic.id
                    ? "bg-ink-plum text-white"
                    : "border border-border-warm bg-canvas-peach/45 text-ink-plum hover:bg-canvas-peach"
                }`}
              >
                {topic.label[locale]}
              </button>
            ))}
          </div>

          {turns.length > 0 && (
            <div
              data-testid="rag-active-suggestions"
              className="space-y-1.5 border-t border-border-warm/60 pt-2.5"
            >
              <p className="text-[11px] font-semibold text-muted-foreground">
                {copy.suggestedPrefix}: {activeTopic.label[locale]}
              </p>
              <div className="flex flex-wrap gap-1.5">
                {activeSuggestions.map((q) => (
                  <button
                    key={`${docType}-${q}`}
                    type="button"
                    disabled={loading}
                    onClick={() => void submitQuestion(q)}
                    className="min-h-11 cursor-pointer rounded-full border border-border-warm bg-canvas-peach/55 px-3 py-2 text-left text-[11px] font-medium text-ink-plum transition-colors hover:bg-canvas-peach disabled:opacity-60 sm:min-h-7 sm:px-2.5 sm:py-1"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          )}
        </SheetHeader>

        {/* Scrollable Conversation Area */}
        <div
          className="flex-1 space-y-4 overflow-y-auto px-5 py-4"
          aria-live="polite"
        >
          {turns.length === 0 ? (
            <div
              data-testid="rag-empty-suggestions"
              className="space-y-4 rounded-2xl border border-border-warm/80 bg-canvas-peach/35 p-4"
            >
              <div>
                <p className="text-sm font-semibold text-ink-plum">
                  {copy.emptyTitle} · {activeTopic.label[locale]}
                </p>
                <p className="mt-0.5 text-xs text-ink-body">{copy.emptyBody}</p>
              </div>
              <div className="space-y-2">
                {activeSuggestions.map((q) => (
                  <button
                    key={`${docType}-${q}`}
                    type="button"
                    disabled={loading}
                    onClick={() => void submitQuestion(q)}
                    className="block w-full cursor-pointer rounded-xl border border-border-warm bg-surface-ivory px-3.5 py-2.5 text-left text-xs font-medium text-ink-plum transition-colors hover:bg-canvas-peach disabled:opacity-60"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            turns.map((turn) => (
              <div key={turn.id} className="space-y-2.5">
                <div className="ml-8 rounded-2xl rounded-tr-sm bg-ink-plum px-4 py-2.5 text-sm text-white">
                  {turn.query}
                </div>

                <div className="mr-4 space-y-3 rounded-2xl rounded-tl-sm border border-border-warm bg-canvas-peach/40 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm leading-relaxed text-ink-plum">
                      {turn.answer}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        const trackId = `policy-${turn.id}`;
                        if ((isSpeaking || isLoading) && activeId === trackId) {
                          stop();
                          return;
                        }
                        void speak(turn.answer, trackId);
                      }}
                      aria-label={
                        (isSpeaking || isLoading) && activeId === `policy-${turn.id}`
                          ? "Stop reading answer"
                          : "Read answer aloud"
                      }
                      className="mt-0.5 flex size-11 shrink-0 items-center justify-center rounded-full border border-border-warm bg-surface-ivory text-ink-plum transition-colors hover:bg-canvas-peach sm:size-8"
                    >
                      {(isSpeaking || isLoading) && activeId === `policy-${turn.id}` ? (
                        <VolumeX className="size-3.5 text-[#C25233]" />
                      ) : (
                        <Volume2 className="size-3.5 text-[#C25233]" />
                      )}
                    </button>
                  </div>

                  {turn.citations.length > 0 && (
                    <div className="space-y-2 border-t border-border-warm/70 pt-2.5">
                      <p className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                        <BookOpen className="size-3.5 text-accent-terracotta" />
                        {copy.sourcesLabel} ({turn.citations.length})
                      </p>
                      {turn.citations.map((cit, idx) => (
                        <div
                          key={`${cit.doc_id}-${idx}`}
                          className="rounded-xl border border-border-warm/70 bg-surface-ivory p-2.5 text-xs"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <p className="font-semibold text-ink-plum">
                              {cit.title}
                            </p>
                            <Badge
                              variant="outline"
                              className="shrink-0 text-[10px] tabular-nums"
                            >
                              {Math.round(cit.score * 100)}%
                            </Badge>
                          </div>
                          {cit.section && (
                            <p className="mt-0.5 text-[11px] font-medium text-accent-terracotta">
                              {cit.section}
                            </p>
                          )}
                          <p className="mt-1 text-[11px] leading-relaxed text-ink-body">
                            {cit.excerpt}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))
          )}

          {loading && (
            <p className="rounded-xl bg-canvas-peach/50 px-3.5 py-2.5 text-xs font-medium text-ink-plum">
              {copy.askingLabel}
            </p>
          )}
        </div>

        {/* Leader Policy Document / PDF Upload Panel */}
        {role === "leader" && (
          <div className="border-t border-border-warm bg-canvas-peach/25 px-4 py-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-testid="rag-upload-toggle"
                onClick={() => setShowUpload((v) => !v)}
                className="h-8 rounded-full border-border-warm bg-white px-3 text-[11px] font-semibold text-ink-plum"
              >
                <FileUp className="size-3.5 text-accent-terracotta" />
                <span>{copy.uploadToggle}</span>
              </Button>
              {uploadFeedback && (
                <p
                  data-testid="rag-upload-feedback"
                  className="text-[11px] font-medium text-[#244D32]"
                >
                  {uploadFeedback}
                </p>
              )}
            </div>

            {showUpload && (
              <form
                onSubmit={(e) => void handleUploadPolicy(e)}
                data-testid="rag-upload-form"
                className="mt-2.5 space-y-2 rounded-xl border border-border-warm bg-white p-3 text-xs"
              >
                <input
                  type="text"
                  value={uploadTitle}
                  onChange={(e) => setUploadTitle(e.target.value)}
                  placeholder={copy.uploadTitlePlaceholder}
                  data-testid="rag-upload-title"
                  className="h-8 w-full rounded-lg border border-border-warm px-2.5 text-xs text-ink-plum"
                />
                <input
                  type="file"
                  accept=".pdf,.txt,.md,application/pdf,text/plain"
                  data-testid="rag-upload-file"
                  onChange={(e) => setUploadFile(e.target.files?.[0] ?? null)}
                  className="block w-full text-[11px] text-ink-body"
                />
                {!uploadFile && (
                  <textarea
                    rows={2}
                    value={uploadText}
                    onChange={(e) => setUploadText(e.target.value)}
                    placeholder={copy.uploadTextPlaceholder}
                    data-testid="rag-upload-content"
                    className="w-full rounded-lg border border-border-warm p-2 text-xs text-ink-plum"
                  />
                )}
                <div className="flex justify-end">
                  <Button
                    type="submit"
                    size="sm"
                    disabled={uploadingDoc}
                    data-testid="rag-upload-submit"
                    className="h-8 rounded-full bg-ink-plum px-3.5 text-xs text-white"
                  >
                    {uploadingDoc ? copy.uploadingLabel : copy.uploadSubmit}
                  </Button>
                </div>
              </form>
            )}
          </div>
        )}

        {/* Question Form */}
        <form
          onSubmit={handleFormSubmit}
          className="border-t border-border-warm bg-surface-ivory p-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
        >
          <label htmlFor="rag-question-input" className="sr-only">
            {copy.inputLabel}
          </label>
          <div className="flex items-center gap-2">
            <input
              id="rag-question-input"
              name="query"
              type="text"
              value={queryInput}
              onChange={(e) => setQueryInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && e.nativeEvent.isComposing) {
                  e.preventDefault();
                }
              }}
              placeholder={activePlaceholder}
              className="min-h-11 min-w-0 flex-1 rounded-full border border-border-warm bg-canvas-peach/40 px-4 text-sm text-ink-plum focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum"
            />
            <Button
              type="submit"
              disabled={loading || !queryInput.trim()}
              data-testid="rag-send-btn"
              className="h-11 rounded-full bg-accent-terracotta px-5 text-sm font-semibold text-white hover:opacity-95"
            >
              <Send className="size-4" />
              <span>{copy.sendLabel}</span>
            </Button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  );
}
