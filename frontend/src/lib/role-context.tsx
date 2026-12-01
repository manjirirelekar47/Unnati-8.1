"use client";

import React, { createContext, useContext, useMemo } from "react";
import { isMockModeEnabled } from "@/lib/api";
import { usePersistedSetting } from "@/lib/persisted-store";

export type DemoRole = "leader" | "member" | "quality_checker";

export const DEMO_ROLES: DemoRole[] = ["leader", "member", "quality_checker"];

interface RoleContextValue {
  role: DemoRole;
  setRole: (next: DemoRole) => void;
  isMockMode: boolean;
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

  const value = useMemo<RoleContextValue>(
    () => ({
      role,
      setRole,
      isMockMode,
    }),
    [role, setRole, isMockMode]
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
