"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import {
  ArrowRight,
  Bell,
  Briefcase,
  Calculator,
  Camera,
  CheckCircle2,
  ChevronLeft,
  FileText,
  Menu,
  Mic,
  Radar,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  Split,
  UserRound,
  Users,
  Vote,
  Volume2,
  VolumeX,
  Wallet,
  X,
} from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { useReadAloud } from "@/lib/read-aloud-context";
import { normalizePathname } from "@/lib/role-access";
import { useTour } from "@/lib/tour-context";
import {
  TOUR_CHROME_COPY,
  TOUR_ROLE_PORTRAIT,
  type TourStepDefinition,
} from "@/lib/tour-data";
import { cn } from "@/lib/utils";

interface TargetRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

const STEP_ICONS: Record<TourStepDefinition["iconKey"], typeof Users> = {
  users: Users,
  bag: ShoppingBag,
  calc: Calculator,
  file: FileText,
  split: Split,
  vote: Vote,
  wallet: Wallet,
  radar: Radar,
  user: UserRound,
  offer: Briefcase,
  mic: Mic,
  bell: Bell,
  shield: ShieldCheck,
  camera: Camera,
  menu: Menu,
  sliders: SlidersHorizontal,
};

function findFirstVisibleTarget(selectors: string[]): HTMLElement | null {
  if (typeof document === "undefined") return null;
  for (const selector of selectors) {
    try {
      const el = document.querySelector<HTMLElement>(selector);
      if (!el) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        return el;
      }
    } catch {
      // Ignore malformed selectors
    }
  }
  return null;
}

function clamp(value: number, min: number, max: number): number {
  if (max < min) return min;
  return Math.min(max, Math.max(min, value));
}

function computeNonOverlappingCardStyle(
  targetRect: TargetRect | null,
  viewport: { width: number; height: number }
): React.CSSProperties {
  const cardWidth = Math.min(360, viewport.width - 32);
  const approxCardHeight = 325;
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

  const spaceBelow = viewport.height - (targetRect.top + targetRect.height) - margin;
  const spaceAbove = targetRect.top - margin;
  const spaceRight = viewport.width - (targetRect.left + targetRect.width) - margin;
  const spaceLeft = targetRect.left - margin;

  // 1. Try cleanly below the highlighted element (clamped inside viewport)
  if (spaceBelow >= approxCardHeight + 12) {
    return {
      top: clamp(targetRect.top + targetRect.height + 12, margin, maxTop),
      left: clamp(targetRect.left, margin, maxLeft),
      width: cardWidth,
    };
  }

  // 2. Try cleanly above the highlighted element (clamped inside viewport)
  if (spaceAbove >= approxCardHeight + 12) {
    return {
      top: clamp(targetRect.top - approxCardHeight - 12, margin, maxTop),
      left: clamp(targetRect.left, margin, maxLeft),
      width: cardWidth,
    };
  }

  // 3. Try cleanly to the right of the highlighted element (clamped inside viewport)
  if (spaceRight >= cardWidth + 14) {
    return {
      top: clamp(targetRect.top, margin, maxTop),
      left: clamp(targetRect.left + targetRect.width + 14, margin, maxLeft),
      width: cardWidth,
    };
  }

  // 4. Try cleanly to the left of the highlighted element (clamped inside viewport)
  if (spaceLeft >= cardWidth + 14) {
    return {
      top: clamp(targetRect.top, margin, maxTop),
      left: clamp(targetRect.left - cardWidth - 14, margin, maxLeft),
      width: cardWidth,
    };
  }

  // 5. Large section fallback: dock calmly at bottom-right inside visible viewport
  return {
    bottom: margin,
    right: margin,
    width: cardWidth,
  };
}

export function SpotlightTourOverlay() {
  const pathname = usePathname();
  const { locale } = useI18n();
  const { speak, stop, isSpeaking, isLoading, activeId } = useReadAloud();
  const {
    steps,
    isTourActive,
    currentStepIndex,
    currentStep,
    nextStep,
    prevStep,
    skipTour,
    finishTour,
  } = useTour();

  const [rectState, setRectState] = useState<{
    stepId: string;
    rect: TargetRect;
  } | null>(null);
  const [viewport, setViewport] = useState<{ width: number; height: number }>({
    width: 1280,
    height: 800,
  });
  const cardRef = useRef<HTMLDivElement>(null);

  const isRouteSynced =
    Boolean(currentStep) &&
    normalizePathname(pathname) === normalizePathname(currentStep?.route ?? "");

  const measureTarget = useCallback(
    (shouldScroll: boolean) => {
      if (typeof window === "undefined") return;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      setViewport({ width: vw, height: vh });

      if (!isTourActive || !currentStep || !isRouteSynced) {
        return;
      }

      const el = findFirstVisibleTarget(currentStep.targetSelectors);
      if (!el) {
        return;
      }

      if (shouldScroll) {
        const initialRect = el.getBoundingClientRect();
        if (vw < 768) {
          const headerBottom =
            document.querySelector("header")?.getBoundingClientRect().bottom ?? 116;
          const cardTop = cardRef.current?.getBoundingClientRect().top ?? 0;
          const sheetTop = cardTop > 140 ? cardTop : vh - 360;
          const safeTop = headerBottom + 12;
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
        } else if (initialRect.top < 96 || initialRect.bottom > vh - 160) {
          el.scrollIntoView({ behavior: "smooth", block: "center" });
        }
      }

      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0 || rect.bottom <= 0 || rect.top >= vh) {
        return;
      }
      const pad = 6;
      const top = Math.max(8, rect.top - pad);
      const left = Math.max(8, rect.left - pad);
      const width = Math.min(vw - 16, rect.width + pad * 2);
      const height = Math.min(vh - top - 8, rect.height + pad * 2);
      setRectState({ stepId: currentStep.id, rect: { top, left, width, height } });
    },
    [currentStep, isRouteSynced, isTourActive]
  );

  useEffect(() => {
    if (typeof window === "undefined" || !isTourActive || !currentStep || !isRouteSynced) {
      return;
    }

    const t0 = window.setTimeout(() => measureTarget(true), 120);
    const t1 = window.setTimeout(() => measureTarget(true), 420);
    const t2 = window.setTimeout(() => measureTarget(false), 900);
    const t3 = window.setTimeout(() => measureTarget(false), 1400);

    const handleSync = () => measureTarget(false);
    window.addEventListener("scroll", handleSync, { passive: true });
    window.addEventListener("resize", handleSync);
    return () => {
      window.clearTimeout(t0);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
      window.removeEventListener("scroll", handleSync);
      window.removeEventListener("resize", handleSync);
    };
  }, [currentStep, isRouteSynced, isTourActive, measureTarget]);

  if (!isTourActive || !currentStep || !isRouteSynced) return null;

  const targetRect = rectState?.stepId === currentStep.id ? rectState.rect : null;

  const chromeCopy = TOUR_CHROME_COPY[locale];
  const stepCopy = currentStep.copy[locale];
  const isLastStep = currentStepIndex === steps.length - 1;
  const isDesktop = viewport.width >= 768;
  const StepIcon = STEP_ICONS[currentStep.iconKey];

  const listenId = `tour-step-${currentStep.id}`;
  const isListeningThis = (isSpeaking || isLoading) && activeId === listenId;

  const handleToggleListen = () => {
    if (isListeningThis) {
      stop();
      return;
    }
    const text = `${stepCopy.title}. ${stepCopy.description}`;
    void speak(text, listenId);
  };

  const desktopCardStyle = isDesktop
    ? computeNonOverlappingCardStyle(targetRect, viewport)
    : undefined;

  return (
    <div
      data-testid="spotlight-tour-overlay"
      className="fixed inset-0 z-50 print:hidden"
      aria-live="polite"
    >
      {/* Warm Light Backdrop + Crisp Terracotta Target Ring (no dark/gray cutout) */}
      {targetRect ? (
        <div
          aria-hidden="true"
          onClick={skipTour}
          className="pointer-events-auto fixed rounded-2xl border-2 border-accent-terracotta ring-4 ring-accent-terracotta/35 transition-all duration-300 backdrop-blur-[0px]"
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
          onClick={skipTour}
          style={{ backgroundColor: "rgba(78, 26, 43, 0.16)" }}
          className="fixed inset-0 backdrop-blur-[2px]"
        />
      )}

      {/* Compact Voice-First Card (max-w-sm floating on desktop, bottom sheet on mobile) */}
      <div
        ref={cardRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="spotlight-step-title"
        data-testid="spotlight-step-card"
        style={isDesktop ? desktopCardStyle : undefined}
        className={cn(
          "fixed z-50 flex flex-col overflow-hidden border border-border-warm bg-surface-ivory shadow-[0_20px_50px_-12px_rgba(78,26,43,0.22)]",
          isDesktop
            ? "max-w-sm rounded-3xl"
            : "inset-x-3 bottom-[calc(76px+env(safe-area-inset-bottom))] max-h-[calc(100dvh-160px)] overflow-y-auto rounded-3xl"
        )}
      >
        {/* 1. Compact Top Row: Step pill + Skip */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border-warm bg-canvas-peach/65 px-3.5 py-2 sm:px-4">
          <span className="inline-flex items-center rounded-full bg-accent-terracotta px-2.5 py-0.5 font-mono text-xs font-bold text-white">
            {chromeCopy.stepBadge(currentStepIndex + 1, steps.length)}
          </span>

          <button
            type="button"
            onClick={skipTour}
            aria-label={chromeCopy.skipTour}
            data-testid="spotlight-skip-btn"
            className="inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-full px-2.5 text-xs font-semibold text-ink-body transition-colors hover:bg-canvas-peach hover:text-ink-plum"
          >
            <span>{chromeCopy.skipTour}</span>
            <X className="size-3.5" aria-hidden="true" />
          </button>
        </div>

        {/* 2-5. Visual Header + 1 Short Sentence + Prominent Listen + 1-Line Handoff */}
        <div className="space-y-2 p-3 sm:space-y-3 sm:p-4">
          {/* 2. Visual Header */}
          <div className="flex items-center gap-2.5 sm:gap-3">
            <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-2xl bg-canvas-peach/70 text-accent-terracotta ring-1 ring-border-warm sm:size-11">
              <StepIcon className="size-4.5 sm:size-5" aria-hidden="true" />
            </span>
            <h3
              id="spotlight-step-title"
              className="min-w-0 font-serif text-base leading-snug font-bold text-ink-plum sm:text-lg"
            >
              {stepCopy.title}
            </h3>
          </div>

          {/* 3. Single Short Sentence */}
          <p className="text-xs leading-snug text-ink-body sm:text-sm">
            {stepCopy.description}
          </p>

          {/* 4. Prominent Listen Pill */}
          <button
            type="button"
            onClick={handleToggleListen}
            data-testid="spotlight-listen-btn"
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
                <span>{chromeCopy.stopStep}</span>
              </>
            ) : (
              <>
                <Volume2 className="size-4 text-accent-terracotta" aria-hidden="true" />
                <span>{chromeCopy.listenStep}</span>
              </>
            )}
          </button>

          {/* 5. Compact 1-Line Handoff Pill */}
          <div className="flex items-center gap-2 rounded-full border border-border-warm bg-canvas-peach/60 px-3 py-1.5 text-xs font-semibold text-ink-plum">
            {currentStep.nextHandoffRole ? (
              <span className="flex shrink-0 items-center gap-1">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={TOUR_ROLE_PORTRAIT[currentStep.ownerRole]}
                  alt={chromeCopy.roleLabels[currentStep.ownerRole]}
                  className="size-6 rounded-full border border-border-warm object-cover object-top"
                />
                <ArrowRight className="size-3 text-accent-terracotta" aria-hidden="true" />
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={TOUR_ROLE_PORTRAIT[currentStep.nextHandoffRole]}
                  alt={chromeCopy.roleLabels[currentStep.nextHandoffRole]}
                  className="size-6 rounded-full border border-border-warm object-cover object-top"
                />
              </span>
            ) : (
              <CheckCircle2
                className="size-4 shrink-0 text-[#244D32]"
                aria-hidden="true"
              />
            )}
            <span className="truncate">{stepCopy.handoffShort}</span>
          </div>
        </div>

        {/* 6. Clean Footer: Back + Rose-Terracotta Next */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-t border-border-warm bg-canvas-peach/65 px-3.5 py-2 sm:px-4 sm:py-2.5">
          <button
            type="button"
            disabled={currentStepIndex === 0}
            onClick={prevStep}
            data-testid="spotlight-back-btn"
            className="inline-flex min-h-11 cursor-pointer items-center gap-1 rounded-full border border-border-warm bg-surface-ivory px-3.5 text-xs font-semibold text-ink-plum hover:bg-canvas-peach disabled:cursor-not-allowed disabled:opacity-45 sm:min-h-10"
          >
            <ChevronLeft className="size-3.5" aria-hidden="true" />
            <span>{chromeCopy.backStep}</span>
          </button>

          <button
            type="button"
            onClick={isLastStep ? finishTour : nextStep}
            data-testid="spotlight-next-btn"
            className="inline-flex min-h-11 cursor-pointer items-center gap-1 rounded-full bg-accent-terracotta px-5 text-xs font-bold text-white shadow-xs transition-colors hover:bg-ink-plum sm:min-h-10"
          >
            <span>{isLastStep ? chromeCopy.finishTour : chromeCopy.nextStep}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
