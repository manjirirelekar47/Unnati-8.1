"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  Compass,
  Layers,
  Smartphone,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { useIsClientHydrated } from "@/lib/persisted-store";
import { useReadAloud } from "@/lib/read-aloud-context";
import {
  LOGIN_SPOTLIGHT_STEPS,
  LOGIN_TOUR_HELP_COPY,
  LOGIN_TOUR_SEEN_STORAGE_KEY,
} from "@/lib/tour-data";
import { cn } from "@/lib/utils";

interface LoginSpotlightOverlayProps {
  onEnsureDirectMode: () => void;
  onActiveChange?: (active: boolean) => void;
}

interface TargetRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

function clamp(value: number, min: number, max: number): number {
  if (max < min) return min;
  return Math.min(max, Math.max(min, value));
}

function computeClampedCardStyle(
  targetRect: TargetRect | null,
  viewport: { width: number; height: number }
): React.CSSProperties {
  const cardWidth = Math.min(350, viewport.width - 32);
  const approxCardHeight = 280;
  const margin = 16;
  const maxTop = Math.max(margin, viewport.height - approxCardHeight - margin);
  const maxLeft = Math.max(margin, viewport.width - cardWidth - margin);

  if (!targetRect) {
    return {
      top: clamp(Math.round((viewport.height - approxCardHeight) / 2), margin, maxTop),
      left: clamp(Math.round((viewport.width - cardWidth) / 2), margin, maxLeft),
      width: cardWidth,
    };
  }

  const spaceLeft = targetRect.left - margin;
  if (spaceLeft >= cardWidth + 14) {
    return {
      top: clamp(targetRect.top - 24, margin, maxTop),
      left: clamp(targetRect.left - cardWidth - 14, margin, maxLeft),
      width: cardWidth,
    };
  }

  const spaceBelow = viewport.height - (targetRect.top + targetRect.height) - margin;
  if (spaceBelow >= approxCardHeight + 12) {
    return {
      top: clamp(targetRect.top + targetRect.height + 12, margin, maxTop),
      left: clamp(targetRect.left, margin, maxLeft),
      width: cardWidth,
    };
  }

  return {
    bottom: margin,
    left: clamp(targetRect.left, margin, maxLeft),
    width: cardWidth,
  };
}

export function LoginSpotlightOverlay({
  onEnsureDirectMode,
  onActiveChange,
}: LoginSpotlightOverlayProps) {
  const { locale } = useI18n();
  const mounted = useIsClientHydrated();
  const { speak, stop, isSpeaking, isLoading, activeId } = useReadAloud();

  const [open, setOpen] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    onActiveChange?.(mounted && open);
  }, [mounted, open, onActiveChange]);
  const [stepIndex, setStepIndex] = useState(0);
  const [rectState, setRectState] = useState<{
    stepId: string;
    rect: TargetRect;
    secondaryRect?: TargetRect | null;
  } | null>(null);
  const [viewport, setViewport] = useState<{ width: number; height: number }>({
    width: 1280,
    height: 800,
  });

  // First-visit interactive spotlight check + global replay listener
  useEffect(() => {
    if (!mounted || typeof window === "undefined") return;
    const checkFirstVisit = () => {
      try {
        const seen = window.localStorage.getItem(LOGIN_TOUR_SEEN_STORAGE_KEY);
        if (!seen) {
          setStepIndex(0);
          setOpen(true);
        }
      } catch {
        // Ignore storage errors
      }
    };
    const handleReplay = () => {
      setStepIndex(0);
      setOpen(true);
    };
    checkFirstVisit();
    window.addEventListener("unnati:replay-intro", handleReplay);
    window.addEventListener("unnati:open-login-intro", handleReplay);
    return () => {
      window.removeEventListener("unnati:replay-intro", handleReplay);
      window.removeEventListener("unnati:open-login-intro", handleReplay);
    };
  }, [mounted]);

  const step = LOGIN_SPOTLIGHT_STEPS[stepIndex] ?? LOGIN_SPOTLIGHT_STEPS[0];
  const helpCopy = LOGIN_TOUR_HELP_COPY[locale];
  const stepCopy = step.copy[locale];
  const listenKey = `login-spotlight-${step.id}`;
  const isListeningThis = (isSpeaking || isLoading) && activeId === listenKey;

  const measureTarget = useCallback(
    (shouldScroll: boolean) => {
      if (typeof window === "undefined" || !open) return;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      setViewport({ width: vw, height: vh });

      const el = document.querySelector<HTMLElement>(step.targetSelector);
      if (!el) return;

      if (shouldScroll) {
        const initialRect = el.getBoundingClientRect();
        if (vw < 768) {
          const headerBottom =
            document.querySelector("header")?.getBoundingClientRect().bottom ?? 72;
          const cardTop = cardRef.current?.getBoundingClientRect().top ?? 0;
          const sheetTop = cardTop > 120 ? cardTop : vh - 295;
          const safeTop = Math.min(headerBottom + 10, vh * 0.22);
          const safeBottom = Math.max(safeTop + 80, sheetTop - 14);
          if (initialRect.top < safeTop || initialRect.bottom > safeBottom) {
            const safeHeight = safeBottom - safeTop;
            const desiredTop =
              initialRect.height <= safeHeight
                ? safeTop + (safeHeight - initialRect.height) / 2
                : safeTop;
            window.scrollBy({
              top: initialRect.top - desiredTop,
              behavior: "smooth",
            });
          }
        } else if (initialRect.top < 72 || initialRect.bottom > vh - 160) {
          el.scrollIntoView({ behavior: "smooth", block: "center" });
        }
      }

      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0 || r.bottom <= 0 || r.top >= vh) return;
      const pad = 6;
      const top = Math.max(8, r.top - pad);
      const left = Math.max(8, r.left - pad);
      const width = Math.min(vw - 16, r.width + pad * 2);
      const height = Math.min(vh - top - 8, r.height + pad * 2);

      let secondaryRect: TargetRect | null = null;
      if (step.secondarySelector) {
        const secEl = document.querySelector<HTMLElement>(step.secondarySelector);
        if (secEl) {
          const sr = secEl.getBoundingClientRect();
          if (sr.width > 0 && sr.height > 0 && sr.bottom > 0 && sr.top < vh) {
            const sTop = Math.max(8, sr.top - 4);
            const sLeft = Math.max(8, sr.left - 4);
            secondaryRect = {
              top: sTop,
              left: sLeft,
              width: Math.min(vw - 16, sr.width + 8),
              height: Math.min(vh - sTop - 8, sr.height + 8),
            };
          }
        }
      }

      setRectState({
        stepId: step.id,
        rect: { top, left, width, height },
        secondaryRect,
      });
    },
    [open, step.id, step.secondarySelector, step.targetSelector]
  );

  useEffect(() => {
    if (!mounted || !open) return;
    if (step.ensureDirectMode) {
      onEnsureDirectMode();
    }
    const t0 = window.setTimeout(() => measureTarget(true), 100);
    const t1 = window.setTimeout(() => measureTarget(true), 360);
    const t2 = window.setTimeout(() => measureTarget(false), 750);
    const sync = () => measureTarget(false);
    window.addEventListener("scroll", sync, { passive: true });
    window.addEventListener("resize", sync);
    return () => {
      window.clearTimeout(t0);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.removeEventListener("scroll", sync);
      window.removeEventListener("resize", sync);
    };
  }, [measureTarget, mounted, onEnsureDirectMode, open, step.ensureDirectMode]);

  if (!mounted || !open) return null;

  const targetRect = rectState?.stepId === step.id ? rectState.rect : null;
  const secondaryRect =
    rectState?.stepId === step.id ? (rectState.secondaryRect ?? null) : null;
  const isDesktop = viewport.width >= 768;
  const StepIcon =
    step.iconKey === "roles"
      ? Users
      : step.iconKey === "tabs"
      ? Layers
      : step.iconKey === "create"
      ? UserPlus
      : Smartphone;

  const markSeenAndClose = () => {
    stop();
    try {
      window.localStorage.setItem(LOGIN_TOUR_SEEN_STORAGE_KEY, "1");
    } catch {
      // Ignore storage errors
    }
    setOpen(false);
    setStepIndex(0);
  };

  const handleListen = () => {
    if (isListeningThis) {
      stop();
      return;
    }
    void speak(`${stepCopy.title}. ${stepCopy.description}`, listenKey);
  };

  return (
    <div
      data-testid="login-spotlight-overlay"
      className="pointer-events-none fixed inset-0 z-50"
      aria-live="polite"
    >
      {targetRect ? (
        <div
          aria-hidden="true"
          onClick={markSeenAndClose}
          className="pointer-events-auto fixed rounded-2xl border-2 border-accent-terracotta ring-4 ring-accent-terracotta/35 transition-all duration-300"
          style={{
            top: targetRect.top,
            left: targetRect.left,
            width: targetRect.width,
            height: targetRect.height,
            boxShadow:
              "0 10px 30px -6px rgba(201, 115, 109, 0.28), 0 0 0 9999px rgba(78, 26, 43, 0.16)",
          }}
        />
      ) : (
        <div
          aria-hidden="true"
          onClick={markSeenAndClose}
          style={{ backgroundColor: "rgba(78, 26, 43, 0.16)" }}
          className="pointer-events-auto fixed inset-0 backdrop-blur-[2px]"
        />
      )}

      {secondaryRect && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed z-50 rounded-full border-2 border-accent-terracotta ring-4 ring-accent-terracotta/35 transition-all duration-300"
          style={{
            top: secondaryRect.top,
            left: secondaryRect.left,
            width: secondaryRect.width,
            height: secondaryRect.height,
          }}
        />
      )}

      <div
        ref={cardRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="login-spotlight-title"
        data-testid="login-spotlight-card"
        style={isDesktop ? computeClampedCardStyle(targetRect, viewport) : undefined}
        className={cn(
          "pointer-events-auto fixed z-50 flex flex-col overflow-hidden border border-border-warm bg-surface-ivory shadow-[0_20px_50px_-12px_rgba(78,26,43,0.24)]",
          isDesktop
            ? "max-w-sm rounded-3xl"
            : "inset-x-3 bottom-3 max-h-[58dvh] overflow-y-auto rounded-3xl pb-[env(safe-area-inset-bottom)]"
        )}
      >
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border-warm bg-canvas-peach/65 px-3.5 py-2 sm:px-4">
          <div className="flex items-center gap-1.5">
            <span className="inline-flex items-center rounded-full bg-accent-terracotta px-2.5 py-0.5 font-mono text-xs font-bold text-white">
              {helpCopy.stepBadge(stepIndex + 1, LOGIN_SPOTLIGHT_STEPS.length)}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-surface-ivory px-2 py-0.5 text-[11px] font-semibold text-ink-plum">
              <Compass className="size-3 text-accent-terracotta" aria-hidden="true" />
              {stepCopy.badgeLabel}
            </span>
          </div>

          <button
            type="button"
            onClick={markSeenAndClose}
            data-testid="login-spotlight-skip-btn"
            className="inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-full px-2.5 text-xs font-semibold text-ink-body transition-colors hover:bg-canvas-peach hover:text-ink-plum"
          >
            <span>{helpCopy.skip}</span>
            <X className="size-3.5" aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-2 p-3 sm:space-y-3 sm:p-4">
          <div className="flex items-center gap-2.5 sm:gap-3">
            <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-2xl bg-canvas-peach/70 text-accent-terracotta ring-1 ring-border-warm sm:size-10">
              <StepIcon className="size-4.5 sm:size-5" aria-hidden="true" />
            </span>
            <h3
              id="login-spotlight-title"
              className="font-serif text-base leading-snug font-bold text-ink-plum sm:text-lg"
            >
              {stepCopy.title}
            </h3>
          </div>

          <p className="text-xs leading-snug text-ink-body sm:text-sm">{stepCopy.description}</p>

          <button
            type="button"
            onClick={handleListen}
            data-testid="login-spotlight-listen-btn"
            className={cn(
              "flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-full border text-sm font-bold transition-colors",
              isListeningThis
                ? "border-accent-terracotta bg-accent-terracotta text-white"
                : "border-border-warm bg-canvas-peach/65 text-ink-plum hover:bg-canvas-peach"
            )}
          >
            {isListeningThis ? (
              <>
                <VolumeX className="size-4" aria-hidden="true" />
                <span>{helpCopy.stop}</span>
              </>
            ) : (
              <>
                <Volume2 className="size-4 text-accent-terracotta" aria-hidden="true" />
                <span>{helpCopy.listen}</span>
              </>
            )}
          </button>
        </div>

        <div className="flex shrink-0 items-center justify-between gap-2 border-t border-border-warm bg-canvas-peach/65 px-3.5 py-2 sm:px-4 sm:py-2.5">
          <button
            type="button"
            disabled={stepIndex === 0}
            onClick={() => {
              stop();
              setStepIndex((i) => Math.max(0, i - 1));
            }}
            data-testid="login-spotlight-back-btn"
            className="inline-flex min-h-11 cursor-pointer items-center gap-1 rounded-full border border-border-warm bg-surface-ivory px-3.5 text-xs font-semibold text-ink-plum hover:bg-canvas-peach disabled:cursor-not-allowed disabled:opacity-45 sm:min-h-10"
          >
            <ChevronLeft className="size-3.5" aria-hidden="true" />
            <span>{helpCopy.back}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              stop();
              if (stepIndex >= LOGIN_SPOTLIGHT_STEPS.length - 1) {
                markSeenAndClose();
              } else {
                setStepIndex((i) => i + 1);
              }
            }}
            data-testid="login-spotlight-next-btn"
            className="inline-flex min-h-11 cursor-pointer items-center gap-1 rounded-full bg-accent-terracotta px-5 text-xs font-bold text-white shadow-xs transition-colors hover:bg-ink-plum sm:min-h-10"
          >
            <span>
              {stepIndex >= LOGIN_SPOTLIGHT_STEPS.length - 1
                ? helpCopy.done
                : helpCopy.next}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
