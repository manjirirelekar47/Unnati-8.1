"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  apiClient,
  getAuthToken,
  isMockModeEnabled,
  setAuthToken,
} from "@/lib/api";
import { toDemoRole } from "@/lib/role-access";

export type DemoRole = "leader" | "member" | "quality_checker";

export const DEMO_ROLES: DemoRole[] = ["leader", "member", "quality_checker"];

interface RoleContextValue {
  role: DemoRole;
  setRole: (next: DemoRole) => void;
  isAuthenticated: boolean;
  isHydrated: boolean;
  demoSessionActive: boolean;
  demoAccountName: string;
  loginWithRole: (nextRole: DemoRole | string, accountName?: string) => DemoRole;
  logout: () => void;
  isMockMode: boolean;
  canSwitchRole: boolean;
}

const STORAGE_KEY = "unnati_demo_role";
const LOGGED_IN_KEY = "unnati_logged_in";
const LEGACY_SESSION_KEY = "unnati_demo_session";
const ACCOUNT_NAME_STORAGE_KEY = "unnati_demo_account_name";

function isValidRole(value: string | null): value is DemoRole {
  return value === "leader" || value === "member" || value === "quality_checker";
}

function readStoredAuthState(): {
  role: DemoRole;
  isAuthenticated: boolean;
  accountName: string;
  hasToken: boolean;
} {
  if (typeof window === "undefined") {
    return {
      role: "leader",
      isAuthenticated: false,
      accountName: "",
      hasToken: false,
    };
  }
  try {
    const rawRole = window.localStorage.getItem(STORAGE_KEY);
    const loggedIn = window.sessionStorage.getItem(LOGGED_IN_KEY) === "true";
    const accountName =
      window.localStorage.getItem(ACCOUNT_NAME_STORAGE_KEY) ?? "";
    const hasToken = Boolean(getAuthToken());
    return {
      role: isValidRole(rawRole) ? rawRole : "leader",
      isAuthenticated: loggedIn,
      accountName,
      hasToken,
    };
  } catch {
    return {
      role: "leader",
      isAuthenticated: false,
      accountName: "",
      hasToken: false,
    };
  }
}

const RoleContext = createContext<RoleContextValue | undefined>(undefined);

export function RoleProvider({ children }: { children: React.ReactNode }) {
  // Always initialize identically on SSR and first client render to prevent hydration mismatches.
  const [role, setRoleState] = useState<DemoRole>("leader");
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [demoAccountName, setDemoAccountName] = useState<string>("");
  const [hasAuthToken, setHasAuthToken] = useState<boolean>(false);
  const [isHydrated, setIsHydrated] = useState<boolean>(false);

  const isMockMode = isMockModeEnabled();
  const [backendMockMode, setBackendMockMode] = useState<boolean | null>(null);

  useEffect(() => {
    let cancelled = false;
    const syncFromStorage = () => {
      if (cancelled) return;
      const stored = readStoredAuthState();
      setRoleState(stored.role);
      setIsAuthenticated(stored.isAuthenticated);
      setDemoAccountName(stored.accountName);
      setHasAuthToken(stored.hasToken);
      setIsHydrated(true);
    };

    // Defer storage hydration to next macrotask so React completes streaming/PPR hydration first
    const timerId = window.setTimeout(() => {
      try {
        window.localStorage.removeItem(LOGGED_IN_KEY);
        window.localStorage.removeItem(LEGACY_SESSION_KEY);
      } catch {
        // Ignore storage cleanup errors in restricted browsers
      }
      syncFromStorage();
    }, 0);

    const handleStorage = (event: StorageEvent) => {
      if (
        event.key === null ||
        event.key === STORAGE_KEY ||
        event.key === ACCOUNT_NAME_STORAGE_KEY
      ) {
        syncFromStorage();
      }
    };
    window.addEventListener("storage", handleStorage);
    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
      window.removeEventListener("storage", handleStorage);
    };
  }, []);

  useEffect(() => {
    if (isMockMode) return;
    let active = true;
    apiClient
      .healthCheck()
      .then((health) => {
        if (active) {
          setBackendMockMode(Boolean(health.mockMode));
        }
      })
      .catch(() => {
        if (active) {
          setBackendMockMode(null);
        }
      });
    return () => {
      active = false;
    };
  }, [isMockMode]);

  const setRole = useCallback((next: DemoRole) => {
    setRoleState(next);
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(STORAGE_KEY, next);
      } catch {
        // Ignore storage access errors in restricted browsers
      }
    }
  }, []);

  const loginWithRole = useCallback(
    (nextRole: DemoRole | string, accountName?: string): DemoRole => {
      const normalized = toDemoRole(nextRole);
      const trimmedName = accountName?.trim() || "";
      setRoleState(normalized);
      setIsAuthenticated(true);
      setDemoAccountName(trimmedName);
      setHasAuthToken(Boolean(getAuthToken()));

      if (typeof window !== "undefined") {
        try {
          window.localStorage.setItem(STORAGE_KEY, normalized);
          window.sessionStorage.setItem(LOGGED_IN_KEY, "true");
          window.sessionStorage.setItem(LEGACY_SESSION_KEY, "active");
          window.localStorage.removeItem(LOGGED_IN_KEY);
          window.localStorage.removeItem(LEGACY_SESSION_KEY);
          if (trimmedName) {
            window.localStorage.setItem(ACCOUNT_NAME_STORAGE_KEY, trimmedName);
          } else {
            window.localStorage.removeItem(ACCOUNT_NAME_STORAGE_KEY);
          }
        } catch {
          // Ignore storage access errors in restricted browsers
        }
      }
      return normalized;
    },
    []
  );

  const logout = useCallback(() => {
    setIsAuthenticated(false);
    setDemoAccountName("");
    setHasAuthToken(false);
    setAuthToken(null);
    if (typeof window !== "undefined") {
      try {
        window.sessionStorage.removeItem(LOGGED_IN_KEY);
        window.sessionStorage.removeItem(LEGACY_SESSION_KEY);
        window.localStorage.removeItem(LOGGED_IN_KEY);
        window.localStorage.removeItem(LEGACY_SESSION_KEY);
        window.localStorage.removeItem(ACCOUNT_NAME_STORAGE_KEY);
      } catch {
        // Ignore storage access errors
      }
    }
  }, []);

  const canSwitchRole = useMemo(() => {
    if (isMockMode) return true;
    if (!isHydrated) return false;
    if (backendMockMode === true) return true;
    if (backendMockMode === false) return false;
    return !hasAuthToken;
  }, [backendMockMode, hasAuthToken, isHydrated, isMockMode]);

  const value = useMemo<RoleContextValue>(
    () => ({
      role,
      setRole,
      isAuthenticated,
      isHydrated,
      demoSessionActive: isAuthenticated,
      demoAccountName,
      loginWithRole,
      logout,
      isMockMode,
      canSwitchRole,
    }),
    [
      canSwitchRole,
      demoAccountName,
      isAuthenticated,
      isHydrated,
      isMockMode,
      loginWithRole,
      logout,
      role,
      setRole,
    ]
  );

  return <RoleContext.Provider value={value}>{children}</RoleContext.Provider>;
}

export function useRole(): RoleContextValue {
  const ctx = useContext(RoleContext);
  if (!ctx) {
    throw new Error("useRole must be used within a RoleProvider");
  }
  return ctx;
}
