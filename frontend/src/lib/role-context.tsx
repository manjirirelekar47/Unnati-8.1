"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { apiClient, getAuthToken, isMockModeEnabled } from "@/lib/api";
import { usePersistedSetting } from "@/lib/persisted-store";
import { toDemoRole } from "@/lib/role-access";

export type DemoRole = "leader" | "member" | "quality_checker";

export const DEMO_ROLES: DemoRole[] = ["leader", "member", "quality_checker"];

interface RoleContextValue {
  role: DemoRole;
  setRole: (next: DemoRole) => void;
  demoSessionActive: boolean;
  demoAccountName: string;
  loginWithRole: (nextRole: DemoRole | string, accountName?: string) => DemoRole;
  isMockMode: boolean;
  canSwitchRole: boolean;
}

const STORAGE_KEY = "unnati_demo_role";
const SESSION_STORAGE_KEY = "unnati_demo_session";
const ACCOUNT_NAME_STORAGE_KEY = "unnati_demo_account_name";

function isValidRole(value: string): value is DemoRole {
  return value === "leader" || value === "member" || value === "quality_checker";
}

function isValidSessionFlag(value: string): value is "active" | "none" {
  return value === "active" || value === "none";
}

function isNonEmptyString(value: string): value is string {
  return typeof value === "string";
}

const RoleContext = createContext<RoleContextValue | undefined>(undefined);

export function RoleProvider({ children }: { children: React.ReactNode }) {
  const [role, setRole] = usePersistedSetting<DemoRole>(
    STORAGE_KEY,
    "leader",
    isValidRole
  );
  const [sessionFlag, setSessionFlag] = usePersistedSetting<"active" | "none">(
    SESSION_STORAGE_KEY,
    "none",
    isValidSessionFlag
  );
  const [demoAccountName, setDemoAccountName] = usePersistedSetting<string>(
    ACCOUNT_NAME_STORAGE_KEY,
    "",
    isNonEmptyString
  );
  const isMockMode = isMockModeEnabled();
  const [backendMockMode, setBackendMockMode] = useState<boolean | null>(null);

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

  const loginWithRole = useCallback(
    (nextRole: DemoRole | string, accountName?: string): DemoRole => {
      const normalized = toDemoRole(nextRole);
      setRole(normalized);
      setSessionFlag("active");
      if (accountName && accountName.trim()) {
        setDemoAccountName(accountName.trim());
      } else {
        setDemoAccountName("");
      }
      return normalized;
    },
    [setDemoAccountName, setRole, setSessionFlag]
  );

  const canSwitchRole = useMemo(() => {
    if (isMockMode) return true;
    if (backendMockMode === true) return true;
    if (backendMockMode === false) return false;
    // Before health responds, allow switching in demo mode when no Bearer token is active
    return !getAuthToken();
  }, [backendMockMode, isMockMode]);

  const value = useMemo<RoleContextValue>(
    () => ({
      role,
      setRole,
      demoSessionActive: sessionFlag === "active",
      demoAccountName,
      loginWithRole,
      isMockMode,
      canSwitchRole,
    }),
    [
      canSwitchRole,
      demoAccountName,
      isMockMode,
      loginWithRole,
      role,
      sessionFlag,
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
