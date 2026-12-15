"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Compass, Map, Play, RotateCcw, Sparkles, X } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { useTour } from "@/lib/tour-context";
import { TOUR_CHROME_COPY } from "@/lib/tour-data";

export function TourCompanionPill() {
  const { locale } = useI18n();
  const {
    canonicalRole,
    isTourActive,
    welcomeModalOpen,
    completedCount,
    totalSteps,
    startTour,
    replayAllTours,
  } = useTour();

  const [menuOpen, setMenuOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKey);
    };
  }, [menuOpen]);

  if (isTourActive || welcomeModalOpen) return null;

  const copy = TOUR_CHROME_COPY[locale];

  return (
    <div
      ref={containerRef}
      className="fixed right-3 bottom-[calc(76px+env(safe-area-inset-bottom))] z-30 hidden sm:flex sm:flex-col sm:items-end md:right-5 md:bottom-5 print:hidden"
    >
      {menuOpen && (
        <div
          role="dialog"
          aria-label={copy.companionHeaderTitle}
          data-testid="tour-companion-menu"
          className="mb-2 w-64 max-w-[calc(100vw-1.5rem)] rounded-2xl border border-border-warm bg-surface-ivory p-2.5 shadow-[0_18px_40px_-12px_rgba(78,26,43,0.24)]"
        >
          <div className="mb-2 flex items-center justify-between border-b border-border-warm px-1.5 pb-2">
            <div className="flex items-center gap-1.5">
              <Sparkles className="size-3.5 text-accent-terracotta" aria-hidden="true" />
              <span className="text-xs font-bold text-ink-plum">
                {copy.companionHeaderTitle} · {copy.roleLabels[canonicalRole]}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setMenuOpen(false)}
              aria-label="Close guide menu"
              className="inline-flex size-6 cursor-pointer items-center justify-center rounded-full text-ink-body hover:bg-canvas-peach"
            >
              <X className="size-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="space-y-1">
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                startTour(completedCount > 0 && completedCount < totalSteps ? completedCount : 0);
              }}
              data-testid="companion-start-tour-btn"
              className="flex min-h-10 w-full cursor-pointer items-center gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-semibold text-ink-plum transition-colors hover:bg-canvas-peach"
            >
              <Play className="size-3.5 shrink-0 text-accent-terracotta" aria-hidden="true" />
              <span>
                {completedCount > 0 && completedCount < totalSteps
                  ? copy.companionResume
                  : copy.companionRestart}
              </span>
            </button>

            <Link
              href="/tour"
              onClick={() => setMenuOpen(false)}
              data-testid="companion-visual-link"
              className="flex min-h-10 w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-semibold text-ink-plum transition-colors hover:bg-canvas-peach"
            >
              <Map className="size-3.5 shrink-0 text-accent-terracotta" aria-hidden="true" />
              <span>{copy.companionOpenVisual}</span>
            </Link>

            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                replayAllTours();
              }}
              data-testid="companion-replay-intro-btn"
              className="flex min-h-10 w-full cursor-pointer items-center gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-semibold text-accent-terracotta transition-colors hover:bg-canvas-peach"
            >
              <RotateCcw className="size-3.5 shrink-0" aria-hidden="true" />
              <span>{copy.companionReplayIntro}</span>
            </button>
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={() => setMenuOpen((prev) => !prev)}
        data-testid="tour-companion-pill"
        aria-expanded={menuOpen}
        className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full border border-border-warm bg-surface-ivory px-3.5 py-1.5 text-xs font-bold text-ink-plum shadow-[0_8px_24px_-6px_rgba(78,26,43,0.18)] transition-colors hover:bg-canvas-peach"
      >
        <Compass className="size-3.5 shrink-0 text-accent-terracotta" aria-hidden="true" />
        <span>{copy.companionPill(completedCount, totalSteps)}</span>
      </button>
    </div>
  );
}
