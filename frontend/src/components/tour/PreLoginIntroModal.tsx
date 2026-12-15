"use client";

import React, { useEffect, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  Smartphone,
  Sparkles,
  Users,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { LOCALE_OPTIONS, type Locale, useI18n } from "@/lib/i18n";
import { useIsClientHydrated } from "@/lib/persisted-store";
import { useReadAloud } from "@/lib/read-aloud-context";
import {
  INTRO_SEEN_STORAGE_KEY,
  PRELOGIN_INTRO_COPY,
  TOUR_CHROME_COPY,
  TOUR_ROLE_PORTRAIT,
  TOUR_WELCOME_HERO_IMAGE,
} from "@/lib/tour-data";
import { cn } from "@/lib/utils";

export function PreLoginIntroModal() {
  const { locale, setLocale } = useI18n();
  const { speak, stop, isSpeaking, isLoading, activeId } = useReadAloud();

  const mounted = useIsClientHydrated();
  const [open, setOpen] = useState(false);
  const [slideIndex, setSlideIndex] = useState(0);

  useEffect(() => {
    if (!mounted || typeof window === "undefined") return;
    const checkIntro = () => {
      try {
        const seen = window.localStorage.getItem(INTRO_SEEN_STORAGE_KEY);
        if (!seen) {
          setSlideIndex(0);
          setOpen(true);
        }
      } catch {
        // Ignore storage errors
      }
    };
    const openManually = () => {
      setSlideIndex(0);
      setOpen(true);
    };
    checkIntro();
    window.addEventListener("unnati:replay-intro", checkIntro);
    window.addEventListener("unnati:open-login-intro", openManually);
    return () => {
      window.removeEventListener("unnati:replay-intro", checkIntro);
      window.removeEventListener("unnati:open-login-intro", openManually);
    };
  }, [mounted]);

  if (!mounted || !open) return null;

  const copy = PRELOGIN_INTRO_COPY[locale];
  const chromeCopy = TOUR_CHROME_COPY[locale];
  const slide = copy.slides[slideIndex] ?? copy.slides[0];
  const activeAudioKey = `prelogin-intro-${slide.id}`;
  const isListeningThis = (isSpeaking || isLoading) && activeId === activeAudioKey;

  const markSeenAndClose = () => {
    stop();
    try {
      window.localStorage.setItem(INTRO_SEEN_STORAGE_KEY, "1");
    } catch {
      // Ignore storage errors
    }
    setOpen(false);
  };

  const handleListen = () => {
    if (isListeningThis) {
      stop();
      return;
    }
    const optionSummary = slide.loginOptions
      ? slide.loginOptions.map((o) => `${o.title}. ${o.description}`).join(" ")
      : "";
    const text = `${slide.title}. ${slide.description} ${optionSummary} ${slide.highlights.join(". ")}`;
    void speak(text, activeAudioKey);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="prelogin-intro-title"
      data-testid="prelogin-intro-modal"
      style={{ backgroundColor: "rgba(78, 26, 43, 0.16)" }}
      className="fixed inset-0 z-50 flex items-center justify-center p-3 backdrop-blur-[2px] sm:p-6"
    >
      <div className="relative flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-border-warm bg-surface-ivory shadow-[0_24px_60px_-14px_rgba(78,26,43,0.22)]">
        {/* Top bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-warm bg-canvas-peach/65 px-4 py-2.5 sm:px-5">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-accent-terracotta/15 px-2.5 py-1 text-xs font-bold text-ink-plum">
              <Sparkles className="size-3.5 text-accent-terracotta" aria-hidden="true" />
              <span>{copy.slideCounter(slideIndex + 1, copy.slides.length)}</span>
            </span>

            <div
              className="inline-flex items-center rounded-full border border-border-warm bg-surface-ivory p-0.5"
              role="group"
              aria-label="Language"
            >
              {LOCALE_OPTIONS.map((opt) => {
                const active = locale === opt.code;
                return (
                  <button
                    key={opt.code}
                    type="button"
                    onClick={() => setLocale(opt.code as Locale)}
                    aria-pressed={active}
                    className={cn(
                      "min-h-8 cursor-pointer rounded-full px-2 text-[11px] font-semibold transition-colors",
                      active
                        ? "bg-accent-terracotta text-white"
                        : "text-ink-plum hover:bg-canvas-peach"
                    )}
                  >
                    {opt.shortLabel === "EN" ? "EN" : opt.nativeLabel}
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            onClick={markSeenAndClose}
            data-testid="prelogin-intro-skip-btn"
            className="inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-full border border-border-warm bg-surface-ivory px-3 text-xs font-semibold text-ink-plum transition-colors hover:bg-canvas-peach"
          >
            <span>{copy.skip}</span>
            <X className="size-3.5" aria-hidden="true" />
          </button>
        </div>

        {/* Visual Showcase Body */}
        <div className="flex-1 space-y-3.5 overflow-y-auto p-4 sm:p-5">
          {slideIndex === 0 && (
            <div className="overflow-hidden rounded-2xl border border-border-warm bg-canvas-peach">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={TOUR_WELCOME_HERO_IMAGE}
                alt={slide.title}
                className="aspect-video w-full object-contain sm:h-56 sm:aspect-auto sm:object-cover sm:object-top"
              />
            </div>
          )}

          {slideIndex === 1 && slide.loginOptions && (
            <div className="grid gap-2.5 rounded-2xl border border-border-warm bg-canvas-peach/65 p-3 sm:grid-cols-2">
              {slide.loginOptions.map((opt) => {
                const OptIcon = opt.id === "demo" ? Smartphone : Users;
                return (
                  <div
                    key={opt.id}
                    data-testid={`intro-login-option-${opt.id}`}
                    className="flex flex-col justify-between gap-2 rounded-xl border border-border-warm bg-surface-ivory p-3 shadow-2xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex size-8 items-center justify-center rounded-xl bg-accent-terracotta/15 text-accent-terracotta">
                        <OptIcon className="size-4" aria-hidden="true" />
                      </span>
                      <span className="rounded-full bg-canvas-peach px-2 py-0.5 text-[10px] font-bold text-ink-plum">
                        {opt.badge}
                      </span>
                    </div>
                    <div>
                      <p className="text-sm font-bold text-ink-plum">{opt.title}</p>
                      <p className="mt-0.5 text-xs leading-snug text-ink-body">
                        {opt.description}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {slideIndex === 2 && (
            <div className="grid grid-cols-[1fr_auto_1fr_1fr] items-center gap-2 rounded-2xl border border-border-warm bg-canvas-peach/65 p-3 text-center">
              <div className="flex flex-col items-center rounded-xl border border-border-warm bg-surface-ivory p-2 shadow-2xs">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={TOUR_ROLE_PORTRAIT.leader}
                  alt={chromeCopy.roleLabels.leader}
                  className="h-20 w-full rounded-lg object-contain"
                />
                <span className="mt-1 line-clamp-1 text-[11px] font-bold text-ink-plum">
                  {chromeCopy.roleLabels.leader}
                </span>
              </div>

              <ArrowRight
                className="size-4 shrink-0 text-accent-terracotta"
                aria-hidden="true"
              />

              <div className="flex flex-col items-center rounded-xl border border-border-warm bg-surface-ivory p-2 shadow-2xs">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={TOUR_ROLE_PORTRAIT.member}
                  alt={chromeCopy.roleLabels.member}
                  className="h-20 w-full rounded-lg object-contain"
                />
                <span className="mt-1 line-clamp-1 font-mono text-[10px] font-bold text-ink-plum">
                  {copy.inviteFlowMemCode}
                </span>
              </div>

              <div className="flex flex-col items-center rounded-xl border border-border-warm bg-surface-ivory p-2 shadow-2xs">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={TOUR_ROLE_PORTRAIT.checker}
                  alt={chromeCopy.roleLabels.checker}
                  className="h-20 w-full rounded-lg object-contain"
                />
                <span className="mt-1 line-clamp-1 font-mono text-[10px] font-bold text-ink-plum">
                  {copy.inviteFlowQcCode}
                </span>
              </div>
            </div>
          )}

          <div className="space-y-2">
            <h2
              id="prelogin-intro-title"
              className="font-serif text-xl font-bold text-ink-plum sm:text-2xl"
            >
              {slide.title}
            </h2>
            <p className="text-sm leading-snug text-ink-body">{slide.description}</p>

            <button
              type="button"
              onClick={handleListen}
              className={cn(
                "flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-full border text-sm font-bold transition-colors",
                isListeningThis
                  ? "border-accent-terracotta bg-accent-terracotta text-white"
                  : "border-border-warm bg-canvas-peach/70 text-ink-plum hover:bg-canvas-peach"
              )}
            >
              {isListeningThis ? (
                <>
                  <VolumeX className="size-4" aria-hidden="true" />
                  <span>{copy.stopListening}</span>
                </>
              ) : (
                <>
                  <Volume2 className="size-4 text-accent-terracotta" aria-hidden="true" />
                  <span>{copy.listenSlide}</span>
                </>
              )}
            </button>

            <div className="grid gap-1.5 pt-1 sm:grid-cols-3">
              {slide.highlights.map((item) => (
                <div
                  key={item}
                  className="flex items-center gap-1.5 rounded-xl bg-canvas-peach/65 px-2.5 py-2 text-[11.5px] font-semibold text-ink-plum"
                >
                  <CheckCircle2
                    className="size-3.5 shrink-0 text-accent-terracotta"
                    aria-hidden="true"
                  />
                  <span>{item}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Footer Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-border-warm bg-canvas-peach/65 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5">
          <div className="flex items-center gap-1.5" aria-hidden="true">
            {copy.slides.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  stop();
                  setSlideIndex(idx);
                }}
                aria-label={`Slide ${idx + 1}`}
                className={cn(
                  "h-2.5 cursor-pointer rounded-full transition-all",
                  idx === slideIndex
                    ? "w-7 bg-accent-terracotta"
                    : "w-2.5 bg-border-warm hover:bg-accent-terracotta/50"
                )}
              />
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2">
            {slideIndex > 0 && (
              <button
                type="button"
                onClick={() => {
                  stop();
                  setSlideIndex((prev) => Math.max(0, prev - 1));
                }}
                className="inline-flex min-h-10 cursor-pointer items-center gap-1 rounded-full border border-border-warm bg-surface-ivory px-3.5 text-xs font-semibold text-ink-plum hover:bg-canvas-peach"
              >
                <ChevronLeft className="size-4" aria-hidden="true" />
                <span>{copy.back}</span>
              </button>
            )}

            {slideIndex < copy.slides.length - 1 ? (
              <button
                type="button"
                onClick={() => {
                  stop();
                  setSlideIndex((prev) => Math.min(copy.slides.length - 1, prev + 1));
                }}
                data-testid="prelogin-intro-next-btn"
                className="inline-flex min-h-10 cursor-pointer items-center gap-1 rounded-full bg-accent-terracotta px-5 text-xs font-bold text-white shadow-xs transition-colors hover:bg-ink-plum"
              >
                <span>{copy.next}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={markSeenAndClose}
                data-testid="prelogin-intro-start-btn"
                className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full bg-accent-terracotta px-5 text-xs font-bold text-white shadow-xs transition-colors hover:bg-ink-plum"
              >
                <span>{copy.getStarted}</span>
                <ArrowRight className="size-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
