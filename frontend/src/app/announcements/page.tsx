"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  Megaphone,
  PackagePlus,
  ReceiptIndianRupee,
  RefreshCw,
  Send,
  Sparkles,
  Volume2,
  VolumeX,
  Wallet,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ANNOUNCEMENT_CATEGORIES,
  ANNOUNCEMENTS_CHANGED_EVENT,
  ANNOUNCEMENTS_COPY,
  buildAnnouncementReadbackSentence,
  DISMISSED_ANNOUNCEMENTS_STORAGE_KEY,
  getUnseenAnnouncements,
  readDismissedAnnouncementIds,
} from "@/lib/announcements";
import { apiClient, isMockModeEnabled } from "@/lib/api";
import { useTranslatedTextLookup } from "@/lib/dynamic-translate";
import { useI18n } from "@/lib/i18n";
import { MOCK_ORDERS } from "@/lib/mock-data";
import {
  ANNOUNCEMENTS_STORAGE_KEY,
  readMockAnnouncements,
} from "@/lib/mock-store";
import { useIsClientHydrated } from "@/lib/persisted-store";
import { usePageReadAloud, useReadAloud } from "@/lib/read-aloud-context";
import { useRole } from "@/lib/role-context";
import type {
  Announcement,
  AnnouncementCategory,
  Order,
} from "@/types/api";

const CATEGORY_BADGE_STYLES: Record<AnnouncementCategory, string> = {
  new_order: "border-accent-terracotta/40 bg-accent-terracotta text-white",
  billing_status: "border-border-warm bg-canvas-peach text-ink-plum",
  payment_received: "border-[#BDD3B9] bg-[#E6EFE4] text-[#244D32]",
  meeting_details: "border-[#E2C98A] bg-[#FBF2DB] text-[#7D510D]",
  general: "border-border-warm bg-surface-ivory text-ink-plum",
};

function CategoryIcon({ category }: { category: AnnouncementCategory }) {
  switch (category) {
    case "new_order":
      return <PackagePlus className="size-3.5" aria-hidden="true" />;
    case "billing_status":
      return <ReceiptIndianRupee className="size-3.5" aria-hidden="true" />;
    case "payment_received":
      return <Wallet className="size-3.5" aria-hidden="true" />;
    case "meeting_details":
      return <CalendarClock className="size-3.5" aria-hidden="true" />;
    default:
      return <Megaphone className="size-3.5" aria-hidden="true" />;
  }
}

function formatAnnouncementTimestamp(iso: string, locale: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  try {
    const loc =
      locale === "mr"
        ? "mr-IN"
        : locale === "hi"
        ? "hi-IN"
        : locale === "kn"
        ? "kn-IN"
        : "en-IN";
    return parsed.toLocaleString(loc, {
      dateStyle: "medium",
      timeStyle: "short",
    });
  } catch {
    return parsed.toISOString().slice(0, 16).replace("T", " ");
  }
}

export default function AnnouncementsPage() {
  const { locale } = useI18n();
  const { role, demoAccountName } = useRole();
  const copy = ANNOUNCEMENTS_COPY[locale];

  const [announcements, setAnnouncements] = useState<Announcement[]>(() =>
    readMockAnnouncements()
  );
  const [orders, setOrders] = useState<Order[]>(MOCK_ORDERS);
  const [syncNonce, setSyncNonce] = useState<number>(0);
  const hydrated = useIsClientHydrated();

  // Leader composer state
  const [category, setCategory] = useState<AnnouncementCategory>("new_order");
  const [linkedOrderId, setLinkedOrderId] = useState<string>("none");
  const [title, setTitle] = useState<string>("");
  const [message, setMessage] = useState<string>("");
  const [publishing, setPublishing] = useState<boolean>(false);
  const [composerFeedback, setComposerFeedback] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  // Feed filter & TTS state
  const [filterCategory, setFilterCategory] = useState<
    AnnouncementCategory | "all"
  >("all");
  const [loading, setLoading] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const dynamicAnnouncementTexts = useMemo(
    () => [
      ...announcements.flatMap((a) => [
        a.title,
        a.message,
        a.createdBy || "Group Leader",
      ]),
      ...orders.map((o) => o.title),
    ],
    [announcements, orders]
  );
  const tx = useTranslatedTextLookup(dynamicAnnouncementTexts, locale);
  const {
    speak,
    stop,
    isSpeaking: globalIsSpeaking,
    isLoading: globalIsLoading,
    activeId: globalActiveId,
    error: globalTtsError,
  } = useReadAloud();
  const speakingId =
    (globalIsSpeaking || globalIsLoading) && globalActiveId?.startsWith("ann-")
      ? globalActiveId.slice("ann-".length)
      : null;
  const ttsNoticeId = globalTtsError && speakingId ? speakingId : null;

  const refreshFromBackend = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [fetchedAnnouncements, fetchedOrders] = await Promise.all([
        apiClient.listAnnouncements({ role, locale }),
        apiClient.listOrders({ role, locale }),
      ]);
      setAnnouncements(fetchedAnnouncements);
      if (!isMockModeEnabled() || fetchedOrders.length > 0) {
        setOrders(fetchedOrders);
      }
      setSyncNonce((n) => n + 1);
    } catch (err) {
      setAnnouncements(readMockAnnouncements());
      setLoadError(
        err instanceof Error && err.message
          ? err.message
          : locale === "mr"
          ? "बॅकएंडवरून घोषणा ताज्या करता आल्या नाहीत."
          : locale === "hi"
          ? "बैकएंड से घोषणाएं रीफ़्रेश नहीं हो सकीं।"
          : locale === "kn"
          ? "ಬ್ಯಾಕೆಂಡ್‌ನಿಂದ ಪ್ರಕಟಣೆಗಳನ್ನು ರಿಫ್ರೆಶ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ."
          : "Could not refresh announcements from backend."
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    Promise.all([
      apiClient.listAnnouncements({ role, locale }),
      apiClient.listOrders({ role, locale }),
    ])
      .then(([fetchedAnnouncements, fetchedOrders]) => {
        if (!active) return;
        setLoadError(null);
        setAnnouncements(fetchedAnnouncements);
        if (!isMockModeEnabled() || fetchedOrders.length > 0) {
          setOrders(fetchedOrders);
        }
      })
      .catch((err) => {
        if (!active) return;
        setAnnouncements(readMockAnnouncements());
        setLoadError(
          err instanceof Error && err.message
            ? err.message
            : locale === "mr"
            ? "बॅकएंडवरून घोषणा ताज्या करता आल्या नाहीत."
            : locale === "hi"
            ? "बैकएंड से घोषणाएं रीफ़्रेश नहीं हो सकीं।"
            : locale === "kn"
            ? "ಬ್ಯಾಕೆಂಡ್‌ನಿಂದ ಪ್ರಕಟಣೆಗಳನ್ನು ರಿಫ್ರೆಶ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ."
            : "Could not refresh announcements from backend."
        );
      });
    return () => {
      active = false;
    };
  }, [locale, role, syncNonce]);

  useEffect(() => {
    const syncLocal = () => {
      setSyncNonce((n) => n + 1);
      if (isMockModeEnabled()) {
        setAnnouncements(readMockAnnouncements());
      }
    };
    const handleStorage = (event: StorageEvent) => {
      if (
        !event.key ||
        event.key === ANNOUNCEMENTS_STORAGE_KEY ||
        event.key === DISMISSED_ANNOUNCEMENTS_STORAGE_KEY
      ) {
        syncLocal();
      }
    };
    window.addEventListener(ANNOUNCEMENTS_CHANGED_EVENT, syncLocal);
    window.addEventListener("storage", handleStorage);
    return () => {
      window.removeEventListener(ANNOUNCEMENTS_CHANGED_EVENT, syncLocal);
      window.removeEventListener("storage", handleStorage);
    };
  }, []);

  const announcementsSummaryText = useMemo(() => {
    const count = announcements.length;
    const latest = announcements[0];
    const latestTitle = latest ? tx(latest.title) : "";
    const latestMsg = latest ? tx(latest.message) : "";
    if (locale === "mr") {
      return `${copy.title}. गटाच्या एकूण ${count} सूचना आहेत.${
        latest ? ` ताजी सूचना: ${latestTitle}. ${latestMsg}` : ""
      }`;
    }
    if (locale === "hi") {
      return `${copy.title}। समूह की कुल ${count} सूचनाएं हैं।${
        latest ? ` ताज़ा सूचना: ${latestTitle}। ${latestMsg}` : ""
      }`;
    }
    if (locale === "kn") {
      return `${copy.title}. ಒಟ್ಟು ${count} ಗುಂಪಿನ ಪ್ರಕಟಣೆಗಳಿವೆ.${
        latest ? ` ಇತ್ತೀಚಿನದು: ${latestTitle}. ${latestMsg}` : ""
      }`;
    }
    return `${copy.title}. ${count} group announcements.${
      latest ? ` Latest: ${latestTitle}. ${latestMsg}` : ""
    }`;
  }, [announcements, copy.title, locale, tx]);

  usePageReadAloud(announcementsSummaryText);

  const dismissedIds = useMemo(() => {
    void syncNonce;
    if (!hydrated) return [];
    return readDismissedAnnouncementIds(role, demoAccountName);
  }, [demoAccountName, hydrated, role, syncNonce]);

  const unseenIds = useMemo(
    () =>
      new Set(
        getUnseenAnnouncements(announcements, dismissedIds).map((a) => a.id)
      ),
    [announcements, dismissedIds]
  );

  const filteredAnnouncements = useMemo(() => {
    if (filterCategory === "all") return announcements;
    return announcements.filter((a) => a.category === filterCategory);
  }, [announcements, filterCategory]);

  const handlePublish = async (event: React.FormEvent) => {
    event.preventDefault();
    setComposerFeedback(null);

    if (!title.trim() || !message.trim()) {
      setComposerFeedback({ kind: "error", text: copy.validationWarning });
      return;
    }

    const matchedOrder =
      linkedOrderId !== "none"
        ? orders.find((o) => o.id === linkedOrderId)
        : undefined;

    setPublishing(true);
    try {
      const created = await apiClient.createAnnouncement(
        {
          category,
          title: title.trim(),
          message: message.trim(),
          orderId: matchedOrder?.id ?? null,
          orderCode: matchedOrder?.code ?? null,
        },
        {
          role,
          locale,
          authorName: demoAccountName || "Group Leader",
        }
      );
      setAnnouncements((prev) => [
        created,
        ...prev.filter((item) => item.id !== created.id),
      ]);
      setTitle("");
      setMessage("");
      setLinkedOrderId("none");
      setComposerFeedback({ kind: "success", text: copy.publishedSuccess });
    } catch (err) {
      setComposerFeedback({
        kind: "error",
        text:
          err instanceof Error && err.message
            ? err.message
            : copy.validationWarning,
      });
    } finally {
      setPublishing(false);
    }
  };

  const handleSpeakAnnouncement = (item: Announcement) => {
    const trackId = `ann-${item.id}`;
    if ((globalIsSpeaking || globalIsLoading) && globalActiveId === trackId) {
      stop();
      return;
    }

    const spokenText = buildAnnouncementReadbackSentence(
      {
        ...item,
        title: tx(item.title),
        message: tx(item.message),
      },
      locale
    );
    void speak(spokenText, trackId);
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1.5">
          <Badge
            variant="outline"
            className="border-accent-blush bg-accent-blush/20 text-xs font-semibold text-ink-plum"
          >
            <Megaphone className="mr-1.5 size-3.5 text-accent-terracotta" />
            {copy.eyebrow}
          </Badge>
          <h1 className="text-2xl font-bold tracking-tight text-ink-plum sm:text-3xl">
            {copy.title}
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-ink-body">
            {copy.subtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => void refreshFromBackend()}
            disabled={loading}
            className="h-11 rounded-full border-border-warm bg-surface-ivory px-4 text-ink-plum hover:bg-canvas-peach"
          >
            <RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} />
            <span>
              {locale === "mr"
                ? "ताजे करा"
                : locale === "hi"
                ? "रीफ़्रेश"
                : locale === "kn"
                ? "ರಿಫ್ರೆಶ್"
                : "Refresh"}
            </span>
          </Button>
        </div>
      </div>

      {loadError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-2xl border border-destructive/40 bg-surface-ivory p-4 text-sm text-destructive"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="size-4 shrink-0" />
            <span>{loadError}</span>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void refreshFromBackend()}
            className="min-h-11 rounded-full sm:min-h-8"
          >
            {locale === "mr"
              ? "पुन्हा प्रयत्न करा"
              : locale === "hi"
              ? "पुनः प्रयास करें"
              : locale === "kn"
              ? "ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ"
              : "Retry"}
          </Button>
        </div>
      )}

      {/* Leader-Only Composer Card */}
      {role === "leader" && (
        <Card
          data-testid="leader-announcement-composer"
          className="rounded-2xl border-border-warm bg-surface-ivory shadow-none"
        >
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg font-bold text-ink-plum">
              <Sparkles className="size-5 text-accent-terracotta" />
              <span>{copy.composerTitle}</span>
            </CardTitle>
            <CardDescription className="text-xs text-ink-body">
              {copy.composerSubtitle}
            </CardDescription>
          </CardHeader>

          <CardContent>
            <form onSubmit={(e) => void handlePublish(e)} className="space-y-4">
              {/* Category Pills */}
              <div className="space-y-2">
                <span className="block text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                  {copy.categoryLabel}
                </span>
                <div className="-mx-1 flex flex-nowrap items-center justify-start gap-2 overflow-x-auto px-1 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0">
                  {ANNOUNCEMENT_CATEGORIES.map((cat) => {
                    const selected = category === cat;
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setCategory(cat)}
                        aria-pressed={selected}
                        data-testid={`announcement-cat-${cat}`}
                        className={`inline-flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum sm:min-h-10 ${
                          selected
                            ? "border-accent-terracotta bg-accent-terracotta text-white"
                            : "border-border-warm bg-canvas-peach/55 text-ink-plum hover:bg-canvas-peach"
                        }`}
                      >
                        <CategoryIcon category={cat} />
                        <span>{copy.categories[cat]}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid gap-4 md:grid-cols-12">
                {/* Headline Input */}
                <div className="min-w-0 space-y-1.5 md:col-span-7">
                  <label
                    htmlFor="announcement-title-input"
                    className="block text-xs font-semibold tracking-wide text-muted-foreground uppercase"
                  >
                    {copy.titleLabel}
                  </label>
                  <input
                    id="announcement-title-input"
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder={copy.titlePlaceholder}
                    data-testid="announcement-title-input"
                    className="h-11 w-full rounded-xl border border-border-warm bg-canvas-peach/40 px-3.5 text-sm text-ink-plum placeholder:text-muted-foreground focus:border-accent-terracotta focus:outline-none focus:ring-2 focus:ring-ink-plum/20"
                  />
                </div>

                {/* Optional Linked Order */}
                <div className="min-w-0 space-y-1.5 md:col-span-5">
                  <label className="block text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                    {copy.orderLabel}
                  </label>
                  <Select
                    value={linkedOrderId}
                    onValueChange={(value) => {
                      if (value) setLinkedOrderId(value);
                    }}
                  >
                    <SelectTrigger
                      aria-label={copy.orderLabel}
                      className="h-11 w-full rounded-xl border-border-warm bg-canvas-peach/40 px-3.5 text-sm font-medium text-ink-plum"
                    >
                      <SelectValue>
                        {linkedOrderId === "none"
                          ? copy.noOrderOption
                          : (() => {
                              const found = orders.find(
                                (o) => o.id === linkedOrderId
                              );
                              return found
                                ? `${found.code} — ${tx(found.title)}`
                                : copy.noOrderOption;
                            })()}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent className="border-border-warm bg-surface-ivory">
                      <SelectItem value="none" className="min-h-10">
                        {copy.noOrderOption}
                      </SelectItem>
                      {orders.map((ord) => (
                        <SelectItem
                          key={ord.id}
                          value={ord.id}
                          className="min-h-10"
                        >
                          {ord.code} — {tx(ord.title)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Message Textarea */}
              <div className="space-y-1.5">
                <label
                  htmlFor="announcement-message-input"
                  className="block text-xs font-semibold tracking-wide text-muted-foreground uppercase"
                >
                  {copy.messageLabel}
                </label>
                <textarea
                  id="announcement-message-input"
                  rows={3}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder={copy.messagePlaceholder}
                  data-testid="announcement-message-input"
                  className="w-full rounded-xl border border-border-warm bg-canvas-peach/40 px-3.5 py-2.5 text-sm leading-relaxed text-ink-plum placeholder:text-muted-foreground focus:border-accent-terracotta focus:outline-none focus:ring-2 focus:ring-ink-plum/20"
                />
              </div>

              {composerFeedback && (
                <div
                  role="status"
                  data-testid="announcement-composer-feedback"
                  className={`flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
                    composerFeedback.kind === "success"
                      ? "border-[#BDD3B9] bg-[#E6EFE4] text-[#244D32]"
                      : "border-destructive/40 bg-destructive/10 text-destructive"
                  }`}
                >
                  {composerFeedback.kind === "success" ? (
                    <CheckCircle2 className="size-4 shrink-0" />
                  ) : (
                    <AlertCircle className="size-4 shrink-0" />
                  )}
                  <span>{composerFeedback.text}</span>
                </div>
              )}

              <div className="flex justify-end">
                <Button
                  type="submit"
                  size="lg"
                  disabled={publishing}
                  data-testid="publish-announcement-btn"
                  className="h-11 rounded-full bg-accent-terracotta px-6 text-sm font-semibold text-white hover:bg-ink-plum"
                >
                  <Send className="size-4" />
                  <span>
                    {publishing ? copy.publishingButton : copy.publishButton}
                  </span>
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Chronological Feed for All Roles */}
      <section className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-xl font-bold text-ink-plum">
              {copy.feedTitle}
            </h2>
            <p className="text-xs text-ink-body">
              {copy.feedSubtitle}
            </p>
          </div>

          <div className="-mx-1 flex min-w-0 w-full flex-nowrap items-center justify-start gap-1.5 overflow-x-auto px-1 pb-1 sm:mx-0 sm:w-auto sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0">
            <button
              type="button"
              onClick={() => setFilterCategory("all")}
              className={`min-h-11 shrink-0 rounded-full border px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition-colors sm:min-h-8 sm:px-3 sm:py-1 ${
                filterCategory === "all"
                  ? "border-ink-plum bg-ink-plum text-white"
                  : "border-border-warm bg-surface-ivory text-ink-plum hover:bg-canvas-peach"
              }`}
            >
              {locale === "mr"
                ? "सर्व"
                : locale === "hi"
                ? "सभी"
                : locale === "kn"
                ? "ಎಲ್ಲಾ"
                : "All"}{" "}
              (
              {announcements.length})
            </button>
            {ANNOUNCEMENT_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setFilterCategory(cat)}
                className={`min-h-11 shrink-0 rounded-full border px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition-colors sm:min-h-8 sm:px-3 sm:py-1 ${
                  filterCategory === cat
                    ? "border-accent-terracotta bg-accent-terracotta text-white"
                    : "border-border-warm bg-surface-ivory text-ink-plum hover:bg-canvas-peach"
                }`}
              >
                {copy.categories[cat]}
              </button>
            ))}
          </div>
        </div>

        {filteredAnnouncements.length === 0 ? (
          <Card className="rounded-2xl border-border-warm bg-surface-ivory p-8 text-center shadow-none">
            <p className="text-sm text-muted-foreground">
              {copy.emptyFeed}
            </p>
          </Card>
        ) : (
          <div className="space-y-4">
            {filteredAnnouncements.map((item) => {
              const isUnseen = unseenIds.has(item.id);
              const isSpeaking = speakingId === item.id;
              return (
                <Card
                  key={item.id}
                  data-testid={`announcement-card-${item.id}`}
                  className={`rounded-2xl shadow-none transition-colors ${
                    isUnseen
                      ? "border-accent-terracotta/60 bg-surface-ivory ring-1 ring-accent-terracotta/20"
                      : "border-border-warm bg-surface-ivory"
                  }`}
                >
                  <CardContent className="space-y-3 pt-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge
                          variant="outline"
                          className={`h-auto gap-1.5 rounded-full px-3 py-0.5 text-left text-xs font-semibold whitespace-normal ${
                            CATEGORY_BADGE_STYLES[item.category]
                          }`}
                        >
                          <CategoryIcon category={item.category} />
                          <span>{copy.categories[item.category]}</span>
                        </Badge>
                        {item.orderCode && (
                          <Badge
                            variant="outline"
                            className="h-auto rounded-full border-border-warm bg-canvas-peach/50 text-left font-mono text-[11px] font-semibold whitespace-normal text-ink-plum"
                          >
                            {copy.orderChipPrefix}: {item.orderCode}
                          </Badge>
                        )}
                        {isUnseen && (
                          <Badge className="h-auto rounded-full bg-ink-plum px-2.5 py-0.5 text-[11px] font-semibold whitespace-normal text-white">
                            {copy.newBadge}
                          </Badge>
                        )}
                      </div>

                      <span className="font-mono text-[11px] text-muted-foreground">
                        {formatAnnouncementTimestamp(item.createdAt, locale)}
                      </span>
                    </div>

                    <div className="space-y-1.5">
                      <h3 className="text-lg font-bold text-ink-plum">
                        {tx(item.title)}
                      </h3>
                      <p className="text-sm leading-relaxed text-ink-body">
                        {tx(item.message)}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-warm/70 pt-3">
                      <p className="text-xs text-muted-foreground">
                        {copy.postedByPrefix}{" "}
                        <span className="font-semibold text-ink-plum">
                          {tx(item.createdBy || "Group Leader")}
                        </span>
                      </p>

                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => handleSpeakAnnouncement(item)}
                        data-testid={`announcement-listen-btn-${item.id}`}
                        className={`min-h-11 w-full rounded-full border-border-warm px-4 text-xs font-semibold transition-colors sm:h-10 sm:min-h-0 sm:w-auto ${
                          isSpeaking
                            ? "border-accent-terracotta bg-accent-terracotta text-white hover:bg-ink-plum"
                            : "bg-canvas-peach/50 text-ink-plum hover:bg-canvas-peach"
                        }`}
                      >
                        {isSpeaking ? (
                          <>
                            <VolumeX className="size-4" />
                            <span>{copy.stopListeningButton}</span>
                          </>
                        ) : (
                          <>
                            <Volume2 className="size-4 text-accent-terracotta" />
                            <span>{copy.listenButton}</span>
                          </>
                        )}
                      </Button>
                    </div>

                    {ttsNoticeId === item.id && (
                      <p className="text-xs text-muted-foreground">
                        {copy.ttsUnavailable}
                      </p>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
