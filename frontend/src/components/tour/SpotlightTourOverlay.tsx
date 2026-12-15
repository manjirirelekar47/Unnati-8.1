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
  TrendingUp,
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
  trending: TrendingUp,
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

function getHeaderBottom(isDesktop: boolean): number {
  if (typeof document === "undefined") return isDesktop ? 108 : 116;
  const header = document.querySelector("header");
  if (!header) return isDesktop ? 108 : 116;
  return Math.max(0, Math.round(header.getBoundingClientRect().bottom));
}

function measureClampedTargetRect(
  el: HTMLElement,
  vw: number,
  vh: number
): TargetRect | null {
  const rect = el.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0 || rect.bottom <= 0 || rect.top >= vh) {
    return null;
  }
  const pad = 6;
  const top = Math.max(8, rect.top - pad);
  const left = Math.max(8, rect.left - pad);
  const width = Math.min(vw - left - 8, rect.width + pad * 2);
  const height = Math.min(vh - top - 8, rect.height + pad * 2);
  if (width <= 0 || height <= 0) return null;
  return { top, left, width, height };
}

function computeNonOverlappingCardStyle(
  targetRect: TargetRect | null,
  viewport: { width: number; height: number },
  headerHeight: number,
  measuredCardHeight: number
): React.CSSProperties {
  const cardWidth = Math.min(360, viewport.width - 32);
  const cardHeight = clamp(Math.round(measuredCardHeight || 320), 250, 410);
  const minGap = 16;
  const minTop = Math.max(minGap, Math.round(headerHeight) + minGap);
  const maxTop = Math.max(minTop, viewport.height - cardHeight - minGap);
  const maxLeft = Math.max(minGap, viewport.width - cardWidth - minGap);

  const bottomRightDock: React.CSSProperties = {
    top: clamp(viewport.height - cardHeight - 20, minTop, maxTop),
    left: clamp(viewport.width - cardWidth - 20, minGap, maxLeft),
    width: cardWidth,
  };

  // While transitioning routes or settling without a target rect, anchor calmly in bottom-right.
  if (!targetRect) {
    return bottomRightDock;
  }

  // Very large sections (full /profile, /costing, /proposals cards): dock cleanly at bottom-right
  // so inputs remain visible and unobstructed.
  const usableHeight = Math.max(200, viewport.height - minTop);
  const isLargeTarget =
    targetRect.width >= viewport.width * 0.55 &&
    targetRect.height >= usableHeight * 0.45;
  if (isLargeTarget) {
    return bottomRightDock;
  }

  const spaceBelow = viewport.height - (targetRect.top + targetRect.height) - minGap;
  const spaceAbove = targetRect.top - minTop - minGap;
  const spaceRight = viewport.width - (targetRect.left + targetRect.width) - minGap;
  const spaceLeft = targetRect.left - minGap;

  // 1. Cleanly below the highlighted element (>= 16px below target AND >= headerHeight + 16px)
  if (spaceBelow >= cardHeight) {
    const candidateTop = Math.max(minTop, targetRect.top + targetRect.height + minGap);
    if (candidateTop <= maxTop) {
      return {
        top: candidateTop,
        left: clamp(targetRect.left, minGap, maxLeft),
        width: cardWidth,
      };
    }
  }

  // 2. Cleanly to the right (>= 16px gap, clamped strictly below sticky header)
  if (spaceRight >= cardWidth) {
    return {
      top: clamp(targetRect.top, minTop, maxTop),
      left: clamp(targetRect.left + targetRect.width + minGap, minGap, maxLeft),
      width: cardWidth,
    };
  }

  // 3. Cleanly to the left (>= 16px gap, clamped strictly below sticky header)
  if (spaceLeft >= cardWidth) {
    return {
      top: clamp(targetRect.top, minTop, maxTop),
      left: clamp(targetRect.left - cardWidth - minGap, minGap, maxLeft),
      width: cardWidth,
    };
  }

  // 4. Cleanly above (>= 16px above target AND strictly below sticky header)
  if (spaceAbove >= cardHeight) {
    const candidateTop = targetRect.top - cardHeight - minGap;
    if (candidateTop >= minTop) {
      return {
        top: candidateTop,
        left: clamp(targetRect.left, minGap, maxLeft),
        width: cardWidth,
      };
    }
  }

  // 5. Fallback: bottom-right corner dock
  return bottomRightDock;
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

  const cardRef = useRef<HTMLDivElement>(null);
  const [viewport, setViewport] = useState<{ width: number; height: number }>(() =>
    typeof window !== "undefined"
      ? { width: window.innerWidth, height: window.innerHeight }
      : { width: 1280, height: 800 }
  );
  const [settledState, setSettledState] = useState<{
    stepId: string;
    rect: TargetRect;
    headerHeight: number;
    cardHeight: number;
  } | null>(null);

  const isRouteSynced =
    Boolean(currentStep) &&
    normalizePathname(pathname) === normalizePathname(currentStep?.route ?? "");

  const updateCurrentMeasurement = useCallback(() => {
    if (typeof window === "undefined" || !isTourActive || !currentStep || !isRouteSynced) {
      return;
    }
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    setViewport({ width: vw, height: vh });

    const el = findFirstVisibleTarget(currentStep.targetSelectors);
    if (!el) return;
    const rect = measureClampedTargetRect(el, vw, vh);
    if (!rect) return;
    const headerHeight = getHeaderBottom(vw >= 768);
    const cardHeight = cardRef.current?.getBoundingClientRect().height ?? 320;
    setSettledState({
      stepId: currentStep.id,
      rect,
      headerHeight,
      cardHeight,
    });
  }, [currentStep, isRouteSynced, isTourActive]);

  useEffect(() => {
    if (typeof window === "undefined" || !isTourActive || !currentStep || !isRouteSynced) {
      return;
    }

    let cancelled = false;
    let rafId = 0;
    let resizeObserver: ResizeObserver | null = null;
    let observedTarget: HTMLElement | null = null;
    const startMs = performance.now();

    const waitFrames = (count: number) =>
      new Promise<void>((resolve) => {
        let remaining = count;
        const tick = () => {
          if (cancelled) {
            resolve();
            return;
          }
          remaining -= 1;
          if (remaining <= 0) {
            resolve();
          } else {
            rafId = window.requestAnimationFrame(tick);
          }
        };
        rafId = window.requestAnimationFrame(tick);
      });

    const waitForScrollSettle = () =>
      new Promise<void>((resolve) => {
        const scrollStart = performance.now();
        let lastY = window.scrollY;
        let stableFrames = 0;

        const stepTick = () => {
          if (cancelled) {
            resolve();
            return;
          }
          const currentY = window.scrollY;
          if (Math.abs(currentY - lastY) < 0.75) {
            stableFrames += 1;
          } else {
            stableFrames = 0;
            lastY = currentY;
          }
          if (stableFrames >= 3 || performance.now() - scrollStart >= 520) {
            resolve();
            return;
          }
          rafId = window.requestAnimationFrame(stepTick);
        };
        rafId = window.requestAnimationFrame(stepTick);
      });

    const runLocateAndSettle = async () => {
      // Wait for target element to mount (handles Next.js App Router paint/hydration frames).
      let targetEl: HTMLElement | null = null;
      while (!cancelled && performance.now() - startMs < 1500) {
        targetEl = findFirstVisibleTarget(currentStep.targetSelectors);
        if (targetEl) break;
        await waitFrames(2);
      }

      if (cancelled || !targetEl) return;

      const vw = window.innerWidth;
      const vh = window.innerHeight;
      setViewport({ width: vw, height: vh });

      const headerBottom = getHeaderBottom(vw >= 768);
      const headerEl = document.querySelector("header");
      const isInHeader = Boolean(headerEl && headerEl.contains(targetEl));
      const initialRect = targetEl.getBoundingClientRect();

      let didScroll = false;
      if (!isInHeader) {
        if (vw < 768) {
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
            didScroll = true;
          }
        } else {
          const safeTop = headerBottom + 16;
          const safeBottom = vh - 32;
          if (initialRect.top < safeTop || initialRect.bottom > safeBottom) {
            const availHeight = Math.max(160, safeBottom - safeTop);
            const desiredTop =
              initialRect.height <= availHeight
                ? safeTop + Math.min(48, Math.max(16, (availHeight - initialRect.height) / 2))
                : safeTop;
            window.scrollBy({
              top: initialRect.top - desiredTop,
              behavior: "smooth",
            });
            didScroll = true;
          }
        }
      }

      if (didScroll) {
        await waitForScrollSettle();
      } else {
        await waitFrames(2);
      }

      if (cancelled) return;

      const latestVw = window.innerWidth;
      const latestVh = window.innerHeight;
      const finalEl = findFirstVisibleTarget(currentStep.targetSelectors) ?? targetEl;
      const rect = measureClampedTargetRect(finalEl, latestVw, latestVh);
      if (rect) {
        const hdr = getHeaderBottom(latestVw >= 768);
        const cardH = cardRef.current?.getBoundingClientRect().height ?? 320;
        setViewport({ width: latestVw, height: latestVh });
        setSettledState({
          stepId: currentStep.id,
          rect,
          headerHeight: hdr,
          cardHeight: cardH,
        });
      }

      if (typeof ResizeObserver !== "undefined") {
        observedTarget = finalEl;
        resizeObserver = new ResizeObserver(() => {
          if (!cancelled) {
            updateCurrentMeasurement();
          }
        });
        resizeObserver.observe(observedTarget);
        resizeObserver.observe(document.body);
      }
    };

    void runLocateAndSettle();

    const handleSync = () => {
      rafId = window.requestAnimationFrame(() => {
        if (!cancelled) updateCurrentMeasurement();
      });
    };
    window.addEventListener("scroll", handleSync, { passive: true });
    window.addEventListener("resize", handleSync);

    return () => {
      cancelled = true;
      if (rafId) window.cancelAnimationFrame(rafId);
      if (resizeObserver) resizeObserver.disconnect();
      window.removeEventListener("scroll", handleSync);
      window.removeEventListener("resize", handleSync);
    };
  }, [currentStep, isRouteSynced, isTourActive, updateCurrentMeasurement]);

  if (!isTourActive || !currentStep) return null;

  const isSettledForStep = isRouteSynced && settledState?.stepId === currentStep.id;
  const targetRect = isSettledForStep ? settledState.rect : null;
  const headerHeight = isSettledForStep
    ? settledState.headerHeight
    : getHeaderBottom(viewport.width >= 768);
  const measuredCardHeight = isSettledForStep ? settledState.cardHeight : 320;
  const isTransitioning = !isSettledForStep;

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
    ? computeNonOverlappingCardStyle(
        targetRect,
        viewport,
        headerHeight,
        measuredCardHeight
      )
    : undefined;

  return (
    <div
      data-testid="spotlight-tour-overlay"
      data-transitioning={isTransitioning ? "true" : "false"}
      className="fixed inset-0 z-50 print:hidden"
      aria-live="polite"
    >
      {/* Continuous Warm Light Backdrop + Crisp Terracotta Target Ring when settled */}
      {targetRect ? (
        <div
          key={currentStep.id}
          aria-hidden="true"
          onClick={skipTour}
          className="pointer-events-auto fixed rounded-2xl border-2 border-accent-terracotta ring-4 ring-accent-terracotta/35"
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
          className="fixed inset-0 backdrop-blur-[2px] transition-opacity duration-200"
        />
      )}

      {/* Compact Voice-First Card (bottom-right dock during transitions or large forms; non-overlapping side once settled) */}
      <div
        ref={cardRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="spotlight-step-title"
        data-testid="spotlight-step-card"
        style={isDesktop ? desktopCardStyle : undefined}
        className={cn(
          "fixed z-50 flex flex-col overflow-hidden border border-border-warm bg-surface-ivory shadow-[0_20px_50px_-12px_rgba(78,26,43,0.22)] transition-[top,left,opacity] duration-200",
          isDesktop
            ? "max-w-sm rounded-3xl"
            : "inset-x-3 bottom-[calc(76px+env(safe-area-inset-bottom))] max-h-[calc(100dvh-160px)] overflow-y-auto rounded-3xl",
          isTransitioning ? "opacity-80" : "opacity-100"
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
