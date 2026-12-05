"use client";

import React, { useState } from "react";
import {
  BookOpen,
  HelpCircle,
  Send,
  Sparkles,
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
import { useRole } from "@/lib/role-context";
import type { RagCitation } from "@/types/api";

interface ChatTurn {
  id: string;
  query: string;
  answer: string;
  found: boolean;
  citations: RagCitation[];
}

const TOPIC_FILTERS: Array<{
  id: string;
  label: Record<Locale, string>;
}> = [
  { id: "all", label: { en: "All Policies", mr: "सर्व नियम", hi: "सभी नियम" } },
  {
    id: "wage_notification",
    label: { en: "Wage Floor", mr: "किमान वेतन", hi: "न्यूनतम मजदूरी" },
  },
  {
    id: "group_rules",
    label: { en: "Group Rules", mr: "गट नियम", hi: "समूह नियम" },
  },
  {
    id: "buyer_spec",
    label: { en: "Quality Specs", mr: "गुणवत्ता", hi: "गुणवत्ता" },
  },
  { id: "faq", label: { en: "How-To FAQ", mr: "मार्गदर्शक", hi: "मार्गदर्शिका" } },
];

const QUICK_QUESTIONS: Record<Locale, string[]> = {
  en: [
    "What is the minimum wage floor for semi-skilled work?",
    "How does group quorum approval work?",
    "Why does rework affect member payout?",
    "What are the cotton tote quality checkpoints?",
  ],
  mr: [
    "किमान वेतन दर काय आहे?",
    "गट मंजुरी व कोरम कसे काम करते?",
    "पुनर्कामाचा पेमेंटवर काय परिणाम होतो?",
    "ऑफलाइन कामाची नोंद कशी सिंक होते?",
  ],
  hi: [
    "न्यूनतम मजदूरी दर क्या है?",
    "समूह कोरम स्वीकृति कैसे काम करती है?",
    "रीवर्क का भुगतान पर क्या असर होता है?",
    "ऑफ़लाइन कार्य लॉग कैसे सिंक होता है?",
  ],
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
    networkError: string;
  }
> = {
  en: {
    triggerLabel: "Policy Help",
    shortLabel: "Help",
    title: "UNNATI Policy & Costing Assistant",
    subtitle:
      "Ask about minimum wage floors (MH-MWA-2026), quality specs, costing rules, or group quorum — answered from official SHG docs.",
    inputLabel: "Ask a policy or costing question",
    placeholder: "e.g. What is the daily floor for skilled tailors?",
    sendLabel: "Ask",
    askingLabel: "Searching SHG docs…",
    sourcesLabel: "Cited Sources",
    emptyTitle: "Grounded answers with citations",
    emptyBody:
      "Tap a question below or type your own in English, मराठी, or हिंदी.",
    networkError: "Could not reach the SHG knowledge base right now.",
  },
  mr: {
    triggerLabel: "नियम मदत",
    shortLabel: "मदत",
    title: "उन्नती नियम व खर्च सहाय्यक",
    subtitle:
      "किमान वेतन दर (MH-MWA-2026), गुणवत्ता तपासणी, खर्च हिशोब किंवा गट कोरमबद्दल प्रश्न विचारा.",
    inputLabel: "नियम किंवा खर्चाबद्दल प्रश्न विचारा",
    placeholder: "उदा. अर्ध-कुशल कामासाठी किमान मजुरी किती?",
    sendLabel: "विचारा",
    askingLabel: "दस्तऐवज तपासत आहे…",
    sourcesLabel: "संदर्भ स्रोत",
    emptyTitle: "संदर्भासह अचूक उत्तरे",
    emptyBody: "खालीलपैकी एखादा प्रश्न निवडा किंवा तुमचा प्रश्न टाइप करा.",
    networkError: "सध्या बचत गट नियम माहितीकोशाशी संपर्क होऊ शकला नाही.",
  },
  hi: {
    triggerLabel: "नियम सहायता",
    shortLabel: "सहायता",
    title: "उन्नति नीति और लागत सहायक",
    subtitle:
      "न्यूनतम मजदूरी (MH-MWA-2026), गुणवत्ता मानक, लागत नियम या समूह कोरम के बारे में पूछें।",
    inputLabel: "नीति या लागत से जुड़ा प्रश्न पूछें",
    placeholder: "जैसे अर्ध-कुशल कार्य के लिए न्यूनतम दैनिक मजदूरी क्या है?",
    sendLabel: "पूछें",
    askingLabel: "दस्तावेज़ खोजे जा रहे हैं…",
    sourcesLabel: "उद्धृत स्रोत",
    emptyTitle: "स्रोत के साथ सटीक उत्तर",
    emptyBody: "नीचे दिया प्रश्न चुनें या अपना प्रश्न लिखें।",
    networkError: "अभी स्वयं सहायता समूह ज्ञान आधार से संपर्क नहीं हो पा रहा है।",
  },
};

export function PolicyAssistantDrawer() {
  const { locale } = useI18n();
  const { role } = useRole();
  const copy = DRAWER_COPY[locale];

  const [open, setOpen] = useState(false);
  const [docType, setDocType] = useState<string>("all");
  const [queryInput, setQueryInput] = useState<string>("");
  const [loading, setLoading] = useState<boolean>(false);
  const [turns, setTurns] = useState<ChatTurn[]>([]);

  const submitQuestion = async (rawQuestion: string) => {
    const trimmed = rawQuestion.trim();
    if (!trimmed || loading) return;

    setLoading(true);
    setQueryInput("");
    try {
      const res = await apiClient.queryRag(
        {
          query: trimmed,
          topK: 3,
          docType,
          language: locale,
        },
        { role, locale }
      );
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

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        render={
          <Button
            type="button"
            variant="outline"
            data-testid="open-policy-assistant-btn"
            aria-label={copy.triggerLabel}
            className="h-10 shrink-0 gap-1.5 rounded-full border-border-warm bg-surface-ivory px-2.5 text-xs font-semibold text-ink-plum hover:bg-canvas-peach sm:px-3"
          />
        }
      >
        <HelpCircle className="size-4 shrink-0 text-accent-terracotta" />
        <span className="sm:hidden">{copy.shortLabel}</span>
        <span className="hidden sm:inline">{copy.triggerLabel}</span>
      </SheetTrigger>

      <SheetContent
        side="right"
        className="flex w-[94vw] max-w-lg flex-col border-border-warm bg-surface-ivory p-0"
      >
        <SheetHeader className="border-b border-border-warm px-5 py-4">
          <SheetTitle className="flex items-center gap-2 font-sans text-lg font-bold text-ink-plum">
            <Sparkles className="size-5 text-accent-terracotta" />
            <span>{copy.title}</span>
          </SheetTitle>
          <SheetDescription className="text-xs leading-relaxed text-ink-body">
            {copy.subtitle}
          </SheetDescription>

          <div className="flex flex-wrap gap-1.5 pt-2">
            {TOPIC_FILTERS.map((topic) => (
              <button
                key={topic.id}
                type="button"
                onClick={() => setDocType(topic.id)}
                className={`min-h-8 rounded-full px-3 text-[11px] font-semibold transition-colors ${
                  docType === topic.id
                    ? "bg-ink-plum text-white"
                    : "border border-border-warm bg-canvas-peach/45 text-ink-plum hover:bg-canvas-peach"
                }`}
              >
                {topic.label[locale]}
              </button>
            ))}
          </div>
        </SheetHeader>

        {/* Scrollable Conversation Area */}
        <div
          className="flex-1 space-y-4 overflow-y-auto px-5 py-4"
          aria-live="polite"
        >
          {turns.length === 0 ? (
            <div className="space-y-4 rounded-2xl border border-border-warm/80 bg-canvas-peach/35 p-4">
              <div>
                <p className="text-sm font-semibold text-ink-plum">
                  {copy.emptyTitle}
                </p>
                <p className="mt-0.5 text-xs text-ink-body">{copy.emptyBody}</p>
              </div>
              <div className="space-y-2">
                {QUICK_QUESTIONS[locale].map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => void submitQuestion(q)}
                    className="block w-full rounded-xl border border-border-warm bg-surface-ivory px-3.5 py-2.5 text-left text-xs font-medium text-ink-plum transition-colors hover:bg-canvas-peach"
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
                  <p className="text-sm leading-relaxed text-ink-plum">
                    {turn.answer}
                  </p>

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

        {/* Question Form */}
        <form
          onSubmit={handleFormSubmit}
          className="border-t border-border-warm bg-surface-ivory p-4"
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
              placeholder={copy.placeholder}
              className="min-h-11 flex-1 rounded-full border border-border-warm bg-canvas-peach/40 px-4 text-sm text-ink-plum focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum"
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
