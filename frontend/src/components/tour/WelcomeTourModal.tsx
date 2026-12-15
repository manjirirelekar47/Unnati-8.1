"use client";

import React from "react";
import { Compass, Map, Play, Sparkles, Volume2, X } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { useTour } from "@/lib/tour-context";
import {
  TOUR_CHROME_COPY,
  TOUR_ROLE_PORTRAIT,
  TOUR_WELCOME_HERO_IMAGE,
} from "@/lib/tour-data";

export function WelcomeTourModal() {
  const { locale } = useI18n();
  const {
    canonicalRole,
    welcomeModalOpen,
    readStepsAloud,
    toggleReadStepsAloud,
    dismissWelcome,
    totalSteps,
  } = useTour();

  if (!welcomeModalOpen) return null;

  const copy = TOUR_CHROME_COPY[locale];
  const roleLabel = copy.roleLabels[canonicalRole];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="welcome-tour-modal-title"
      data-testid="welcome-tour-modal"
      style={{ backgroundColor: "rgba(78, 26, 43, 0.16)" }}
      className="fixed inset-0 z-50 flex items-center justify-center p-3 backdrop-blur-[2px] sm:p-5 print:hidden"
    >
      <div className="relative max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-3xl border border-border-warm bg-surface-ivory shadow-[0_24px_60px_-14px_rgba(78,26,43,0.22)]">
        {/* Hero Header */}
        <div className="relative overflow-hidden border-b border-border-warm bg-canvas-peach">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={TOUR_WELCOME_HERO_IMAGE}
            alt={copy.welcomeTitle(roleLabel)}
            className="aspect-video w-full object-contain sm:h-56 sm:aspect-auto sm:object-cover sm:object-top"
          />
          <button
            type="button"
            aria-label={copy.skipTour}
            onClick={() => dismissWelcome("explore")}
            data-testid="welcome-tour-close-btn"
            className="absolute top-3 right-3 inline-flex size-9 cursor-pointer items-center justify-center rounded-full border border-border-warm bg-surface-ivory/95 text-ink-plum shadow-xs transition-colors hover:bg-canvas-peach"
          >
            <X className="size-4" aria-hidden="true" />
          </button>

          <div className="flex items-center gap-3 border-t border-border-warm bg-surface-ivory px-5 py-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={TOUR_ROLE_PORTRAIT[canonicalRole]}
              alt={roleLabel}
              className="size-11 shrink-0 rounded-full border border-border-warm object-cover object-top"
            />
            <div className="min-w-0">
              <span className="inline-flex items-center gap-1 rounded-full bg-accent-terracotta/15 px-2.5 py-0.5 text-[11px] font-bold text-ink-plum">
                <Sparkles className="size-3 text-accent-terracotta" aria-hidden="true" />
                <span>
                  {roleLabel} · {totalSteps}{" "}
                  {locale === "mr" ? "पायऱ्या" : locale === "hi" ? "कदम" : locale === "kn" ? "ಹಂತಗಳು" : "Steps"}
                </span>
              </span>
              <h2
                id="welcome-tour-modal-title"
                className="mt-0.5 font-serif text-xl font-bold text-ink-plum"
              >
                {copy.welcomeTitle(roleLabel)}
              </h2>
            </div>
          </div>
        </div>

        {/* Body & 3 Choices */}
        <div className="space-y-3.5 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          <p className="text-sm text-ink-body">{copy.welcomeSubtitle}</p>

          <label
            htmlFor="welcome-tour-voice-toggle"
            className="flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-2xl border border-border-warm bg-canvas-peach/55 px-3.5 py-2 text-xs font-semibold text-ink-plum"
          >
            <span className="flex items-center gap-2">
              <Volume2 className="size-4 shrink-0 text-accent-terracotta" aria-hidden="true" />
              <span>{copy.welcomeVoiceLabel}</span>
            </span>
            <input
              id="welcome-tour-voice-toggle"
              type="checkbox"
              checked={readStepsAloud}
              onChange={toggleReadStepsAloud}
              data-testid="welcome-voice-optin-checkbox"
              className="size-4 accent-accent-terracotta"
            />
          </label>

          <div className="space-y-2">
            <button
              type="button"
              onClick={() => dismissWelcome("tour")}
              data-testid="welcome-start-tour-btn"
              className="flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-accent-terracotta px-5 text-sm font-bold text-white shadow-xs transition-colors hover:bg-ink-plum"
            >
              <Play className="size-4 fill-current" aria-hidden="true" />
              <span>{copy.welcomeStartBtn}</span>
            </button>

            <button
              type="button"
              onClick={() => dismissWelcome("visual")}
              data-testid="welcome-open-visual-btn"
              className="flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-full border border-border-warm bg-surface-ivory px-5 text-sm font-semibold text-ink-plum transition-colors hover:bg-canvas-peach"
            >
              <Map className="size-4 text-accent-terracotta" aria-hidden="true" />
              <span>{copy.welcomeVisualBtn}</span>
            </button>

            <button
              type="button"
              onClick={() => dismissWelcome("explore")}
              data-testid="welcome-explore-btn"
              className="flex min-h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-full px-4 text-xs font-semibold text-ink-body transition-colors hover:bg-canvas-peach hover:text-ink-plum"
            >
              <Compass className="size-4 text-accent-terracotta" aria-hidden="true" />
              <span>{copy.welcomeExploreBtn}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
