"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { usePathname, useRouter } from "next/navigation";
import { useI18n } from "@/lib/i18n";
import { useIsClientHydrated, usePersistedSetting } from "@/lib/persisted-store";
import { useReadAloud } from "@/lib/read-aloud-context";
import {
  normalizePathname,
  normalizeRoleKey,
  type CanonicalRole,
} from "@/lib/role-access";
import { useRole } from "@/lib/role-context";
import {
  getTourProgressStorageKey,
  getTourStepsForRole,
  getWelcomeSeenStorageKey,
  INTRO_SEEN_STORAGE_KEY,
  LOGIN_TOUR_SEEN_STORAGE_KEY,
  TOUR_VOICE_PREF_STORAGE_KEY,
  type TourStepDefinition,
} from "@/lib/tour-data";

interface TourProgressState {
  completedStepIds: string[];
  skipped?: boolean;
}

interface TourRuntimeState {
  role: CanonicalRole;
  active: boolean;
  stepIndex: number;
  manualWelcomeOpen: boolean;
}

interface TourContextValue {
  canonicalRole: CanonicalRole;
  steps: TourStepDefinition[];
  isTourActive: boolean;
  currentStepIndex: number;
  currentStep: TourStepDefinition | null;
  completedStepIds: string[];
  completedCount: number;
  totalSteps: number;
  welcomeModalOpen: boolean;
  readStepsAloud: boolean;
  resetNotice: string | null;
  startTour: (stepIndex?: number) => void;
  nextStep: () => void;
  prevStep: () => void;
  skipTour: () => void;
  finishTour: () => void;
  openWelcomeModal: () => void;
  dismissWelcome: (choice: "tour" | "visual" | "explore") => void;
  toggleReadStepsAloud: () => void;
  replayAllTours: () => void;
  markStepCompleted: (stepId: string) => void;
  clearResetNotice: () => void;
}

const TourContext = createContext<TourContextValue | undefined>(undefined);

function readStoredProgress(role: CanonicalRole): TourProgressState {
  if (typeof window === "undefined") {
    return { completedStepIds: [] };
  }
  try {
    const raw = window.localStorage.getItem(getTourProgressStorageKey(role));
    if (!raw) return { completedStepIds: [] };
    const parsed = JSON.parse(raw) as Partial<TourProgressState>;
    return {
      completedStepIds: Array.isArray(parsed.completedStepIds)
        ? parsed.completedStepIds.filter((s): s is string => typeof s === "string")
        : [],
      skipped: Boolean(parsed.skipped),
    };
  } catch {
    return { completedStepIds: [] };
  }
}

function writeStoredProgress(role: CanonicalRole, state: TourProgressState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      getTourProgressStorageKey(role),
      JSON.stringify(state)
    );
  } catch {
    // Ignore storage quota errors
  }
}

function isVoicePref(value: string): value is "0" | "1" {
  return value === "0" || value === "1";
}

export function TourProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { locale } = useI18n();
  const { role, isAuthenticated, isHydrated } = useRole();
  const clientHydrated = useIsClientHydrated();
  const { speak, stop } = useReadAloud();

  const canonicalRole = normalizeRoleKey(role);
  const steps = useMemo(
    () => getTourStepsForRole(canonicalRole),
    [canonicalRole]
  );

  // Opt-in voice preference (default "0" — never auto-plays unless toggled on)
  const [voicePref, setVoicePref] = usePersistedSetting<"0" | "1">(
    TOUR_VOICE_PREF_STORAGE_KEY,
    "0",
    isVoicePref
  );
  const readStepsAloud = voicePref === "1";

  const [storageTick, setStorageTick] = useState(0);
  const [resetNotice, setResetNotice] = useState<string | null>(null);
  const [runtime, setRuntime] = useState<TourRuntimeState>({
    role: canonicalRole,
    active: false,
    stepIndex: 0,
    manualWelcomeOpen: false,
  });

  const isLoginOrBuyer =
    pathname === "/login" ||
    pathname.startsWith("/login/") ||
    pathname === "/buyer" ||
    pathname.startsWith("/buyer/");

  const ready = clientHydrated && isHydrated;

  // Derived active tour & welcome states (automatically resets cleanly when role switches)
  const isRoleMatched = runtime.role === canonicalRole;
  const isTourActive =
    ready && isAuthenticated && !isLoginOrBuyer && isRoleMatched && runtime.active;
  const currentStepIndex = isRoleMatched ? runtime.stepIndex : 0;

  const completedStepIds = useMemo(() => {
    void storageTick;
    if (!ready) return [];
    return readStoredProgress(canonicalRole).completedStepIds;
  }, [canonicalRole, ready, storageTick]);

  const welcomeSeenForRole = useMemo(() => {
    void storageTick;
    if (!ready || typeof window === "undefined") return true;
    try {
      return Boolean(
        window.localStorage.getItem(getWelcomeSeenStorageKey(canonicalRole))
      );
    } catch {
      return true;
    }
  }, [canonicalRole, ready, storageTick]);

  const welcomeModalOpen = useMemo(() => {
    if (!ready || !isAuthenticated || isLoginOrBuyer) return false;
    if (isRoleMatched && runtime.manualWelcomeOpen) return true;
    if (isTourActive || pathname === "/tour") return false;
    return !welcomeSeenForRole;
  }, [
    isAuthenticated,
    isLoginOrBuyer,
    isRoleMatched,
    isTourActive,
    pathname,
    ready,
    runtime.manualWelcomeOpen,
    welcomeSeenForRole,
  ]);

  const markStepCompleted = useCallback(
    (stepId: string) => {
      const existing = readStoredProgress(canonicalRole).completedStepIds;
      if (existing.includes(stepId)) return;
      writeStoredProgress(canonicalRole, {
        completedStepIds: [...existing, stepId],
      });
      setStorageTick((n) => n + 1);
    },
    [canonicalRole]
  );

  const currentStep =
    isTourActive && steps[currentStepIndex] ? steps[currentStepIndex] : null;

  // Speak step only when tour is active, route matches, AND user opted into Read steps aloud
  const lastSpokenStepKeyRef = useRef<string>("");
  useEffect(() => {
    if (
      !isTourActive ||
      !readStepsAloud ||
      !currentStep ||
      normalizePathname(pathname) !== normalizePathname(currentStep.route)
    ) {
      lastSpokenStepKeyRef.current = "";
      return;
    }
    const key = `${canonicalRole}:${currentStep.id}:${locale}`;
    if (lastSpokenStepKeyRef.current === key) return;
    lastSpokenStepKeyRef.current = key;
    const stepCopy = currentStep.copy[locale];
    const spoken = `${stepCopy.title}. ${stepCopy.description}`;
    void speak(spoken, `tour-step-${currentStep.id}`);
  }, [canonicalRole, currentStep, isTourActive, locale, pathname, readStepsAloud, speak]);

  const navigateIfNeeded = useCallback(
    (targetRoute: string) => {
      if (pathname !== targetRoute) {
        router.push(targetRoute);
      }
    },
    [pathname, router]
  );

  const startTour = useCallback(
    (stepIndex = 0) => {
      const bounded = Math.max(
        0,
        Math.min(stepIndex, Math.max(0, steps.length - 1))
      );
      const target = steps[bounded];
      if (!target) return;
      try {
        window.localStorage.setItem(getWelcomeSeenStorageKey(canonicalRole), "1");
      } catch {
        // Ignore storage error
      }
      markStepCompleted(target.id);
      setRuntime({
        role: canonicalRole,
        active: true,
        stepIndex: bounded,
        manualWelcomeOpen: false,
      });
      setStorageTick((n) => n + 1);
      navigateIfNeeded(target.route);
    },
    [canonicalRole, markStepCompleted, navigateIfNeeded, steps]
  );

  const finishTour = useCallback(() => {
    if (steps[currentStepIndex]) {
      markStepCompleted(steps[currentStepIndex].id);
    }
    stop();
    setRuntime({
      role: canonicalRole,
      active: false,
      stepIndex: 0,
      manualWelcomeOpen: false,
    });
  }, [canonicalRole, currentStepIndex, markStepCompleted, steps, stop]);

  const skipTour = useCallback(() => {
    const existing = readStoredProgress(canonicalRole).completedStepIds;
    writeStoredProgress(canonicalRole, {
      completedStepIds: existing,
      skipped: true,
    });
    stop();
    setRuntime({
      role: canonicalRole,
      active: false,
      stepIndex: 0,
      manualWelcomeOpen: false,
    });
    setStorageTick((n) => n + 1);
  }, [canonicalRole, stop]);

  const nextStep = useCallback(() => {
    const activeStep = steps[currentStepIndex];
    if (activeStep) {
      markStepCompleted(activeStep.id);
    }
    if (currentStepIndex + 1 >= steps.length) {
      stop();
      setRuntime({
        role: canonicalRole,
        active: false,
        stepIndex: 0,
        manualWelcomeOpen: false,
      });
      return;
    }
    const nextIdx = currentStepIndex + 1;
    const nextTarget = steps[nextIdx];
    setRuntime({
      role: canonicalRole,
      active: true,
      stepIndex: nextIdx,
      manualWelcomeOpen: false,
    });
    if (nextTarget) {
      markStepCompleted(nextTarget.id);
      navigateIfNeeded(nextTarget.route);
    }
  }, [
    canonicalRole,
    currentStepIndex,
    markStepCompleted,
    navigateIfNeeded,
    steps,
    stop,
  ]);

  const prevStep = useCallback(() => {
    if (currentStepIndex <= 0) return;
    const prevIdx = currentStepIndex - 1;
    const prevTarget = steps[prevIdx];
    setRuntime({
      role: canonicalRole,
      active: true,
      stepIndex: prevIdx,
      manualWelcomeOpen: false,
    });
    if (prevTarget) {
      navigateIfNeeded(prevTarget.route);
    }
  }, [canonicalRole, currentStepIndex, navigateIfNeeded, steps]);

  const openWelcomeModal = useCallback(() => {
    setRuntime({
      role: canonicalRole,
      active: false,
      stepIndex: 0,
      manualWelcomeOpen: true,
    });
  }, [canonicalRole]);

  const dismissWelcome = useCallback(
    (choice: "tour" | "visual" | "explore") => {
      try {
        window.localStorage.setItem(getWelcomeSeenStorageKey(canonicalRole), "1");
      } catch {
        // Ignore storage error
      }
      setStorageTick((n) => n + 1);
      if (choice === "tour") {
        startTour(0);
        return;
      }
      setRuntime({
        role: canonicalRole,
        active: false,
        stepIndex: 0,
        manualWelcomeOpen: false,
      });
      if (choice === "visual") {
        router.push("/tour");
      }
    },
    [canonicalRole, router, startTour]
  );

  const toggleReadStepsAloud = useCallback(() => {
    const next = voicePref === "1" ? "0" : "1";
    if (next === "0") {
      stop();
    }
    setVoicePref(next);
  }, [setVoicePref, stop, voicePref]);

  const replayAllTours = useCallback(() => {
    stop();
    setRuntime({
      role: canonicalRole,
      active: false,
      stepIndex: 0,
      manualWelcomeOpen: false,
    });
    if (typeof window !== "undefined") {
      try {
        window.localStorage.removeItem(LOGIN_TOUR_SEEN_STORAGE_KEY);
        window.localStorage.removeItem(INTRO_SEEN_STORAGE_KEY);
        window.localStorage.removeItem("unnati_intro_seen_v1");
        for (const candidate of ["leader", "member", "checker"] as const) {
          window.localStorage.removeItem(getWelcomeSeenStorageKey(candidate));
          window.localStorage.removeItem(getTourProgressStorageKey(candidate));
        }
      } catch {
        // Ignore storage errors
      }
    }
    setStorageTick((n) => n + 1);
    setResetNotice("replay_ready");
    if (pathname === "/login") {
      window.dispatchEvent(new Event("unnati:replay-intro"));
    } else {
      router.push("/login");
    }
  }, [canonicalRole, pathname, router, stop]);

  const clearResetNotice = useCallback(() => setResetNotice(null), []);

  const completedCount = useMemo(
    () => steps.filter((step) => completedStepIds.includes(step.id)).length,
    [completedStepIds, steps]
  );

  const value = useMemo<TourContextValue>(
    () => ({
      canonicalRole,
      steps,
      isTourActive,
      currentStepIndex,
      currentStep,
      completedStepIds,
      completedCount,
      totalSteps: steps.length,
      welcomeModalOpen,
      readStepsAloud,
      resetNotice,
      startTour,
      nextStep,
      prevStep,
      skipTour,
      finishTour,
      openWelcomeModal,
      dismissWelcome,
      toggleReadStepsAloud,
      replayAllTours,
      markStepCompleted,
      clearResetNotice,
    }),
    [
      canonicalRole,
      clearResetNotice,
      completedCount,
      completedStepIds,
      currentStep,
      currentStepIndex,
      dismissWelcome,
      finishTour,
      isTourActive,
      markStepCompleted,
      nextStep,
      openWelcomeModal,
      prevStep,
      readStepsAloud,
      replayAllTours,
      resetNotice,
      skipTour,
      startTour,
      steps,
      toggleReadStepsAloud,
      welcomeModalOpen,
    ]
  );

  return React.createElement(TourContext.Provider, { value }, children);
}

export function useTour(): TourContextValue {
  const ctx = useContext(TourContext);
  if (!ctx) {
    throw new Error("useTour must be used within a TourProvider");
  }
  return ctx;
}
