"use client";

import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import { apiClient, getAuthToken, isMockModeEnabled } from "@/lib/api";
import { usePersistedSetting } from "@/lib/persisted-store";

export type DemoRole = "leader" | "member" | "quality_checker";

export const DEMO_ROLES: DemoRole[] = ["leader", "member", "quality_checker"];

interface RoleContextValue {
  role: DemoRole;
  setRole: (next: DemoRole) => void;
  isMockMode: boolean;
  canSwitchRole: boolean;
}

const STORAGE_KEY = "unnati_demo_role";

function isValidRole(value: string): value is DemoRole {
  return value === "leader" || value === "member" || value === "quality_checker";
}

const RoleContext = createContext<RoleContextValue | undefined>(undefined);

export function RoleProvider({ children }: { children: React.ReactNode }) {
  const [role, setRole] = usePersistedSetting<DemoRole>(
    STORAGE_KEY,
    "leader",
    isValidRole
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
      isMockMode,
      canSwitchRole,
    }),
    [canSwitchRole, isMockMode, role, setRole]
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
