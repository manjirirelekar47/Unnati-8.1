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
  setClientDemoSessionMode,
  warmUpBackend,
} from "./api";
import { toDemoRole } from "./role-access";
import type { ProfileMeResponse } from "../types/api";

export type DemoRole = "leader" | "member" | "quality_checker";

export const DEMO_ROLES: DemoRole[] = ["leader", "member", "quality_checker"];
export const DEFAULT_GROUP_ID = "11111111-1111-4111-8111-000000000001";
export const AFTER_LOGIN_PROFILE_ROUTE = "/profile";

interface RoleContextValue {
  role: DemoRole;
  setRole: (next: DemoRole) => void;
  isAuthenticated: boolean;
  isHydrated: boolean;
  demoSessionActive: boolean;
  demoAccountName: string;
  groupId: string;
  groupName: string;
  joinedViaInvite: boolean;
  userProfile: ProfileMeResponse | null;
  setUserProfile: (next: ProfileMeResponse | null) => void;
  refreshUserProfile: () => Promise<ProfileMeResponse | null>;
  loginWithRole: (nextRole: DemoRole | string, accountName?: string) => DemoRole;
  joinWithInviteSession: (session: {
    role: string;
    memberName: string;
    groupId: string;
    groupName: string;
    accessToken?: string;
  }) => DemoRole;
  startCreatedLeaderSession: (session: {
    leaderName: string;
    groupId: string;
    groupName: string;
    accessToken?: string;
  }) => DemoRole;
  logout: () => void;
  isMockMode: boolean;
  canSwitchRole: boolean;
}

const STORAGE_KEY = "unnati_demo_role";
const LOGGED_IN_KEY = "unnati_logged_in";
const LEGACY_SESSION_KEY = "unnati_demo_session";
const ACCOUNT_NAME_STORAGE_KEY = "unnati_demo_account_name";
const GROUP_ID_STORAGE_KEY = "unnati_group_id";
const GROUP_NAME_STORAGE_KEY = "unnati_group_name";
const INVITE_SESSION_KEY = "unnati_joined_via_invite";

function isValidRole(value: string | null): value is DemoRole {
  return value === "leader" || value === "member" || value === "quality_checker";
}

function readStoredAuthState(): {
  role: DemoRole;
  isAuthenticated: boolean;
  accountName: string;
  groupId: string;
  groupName: string;
  joinedViaInvite: boolean;
  hasToken: boolean;
} {
  if (typeof window === "undefined") {
    return {
      role: "leader",
      isAuthenticated: false,
      accountName: "",
      groupId: DEFAULT_GROUP_ID,
      groupName: "",
      joinedViaInvite: false,
      hasToken: false,
    };
  }
  try {
    const rawRole = window.localStorage.getItem(STORAGE_KEY);
    const loggedIn = window.sessionStorage.getItem(LOGGED_IN_KEY) === "true";
    const accountName =
      window.localStorage.getItem(ACCOUNT_NAME_STORAGE_KEY) ?? "";
    const groupId =
      window.localStorage.getItem(GROUP_ID_STORAGE_KEY) || DEFAULT_GROUP_ID;
    const groupName =
      window.localStorage.getItem(GROUP_NAME_STORAGE_KEY) ?? "";
    const joinedViaInvite =
      window.sessionStorage.getItem(INVITE_SESSION_KEY) === "true";
    const hasToken = Boolean(getAuthToken());
    return {
      role: isValidRole(rawRole) ? rawRole : "leader",
      isAuthenticated: loggedIn,
      accountName,
      groupId,
      groupName,
      joinedViaInvite,
      hasToken,
    };
  } catch {
    return {
      role: "leader",
      isAuthenticated: false,
      accountName: "",
      groupId: DEFAULT_GROUP_ID,
      groupName: "",
      joinedViaInvite: false,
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
  const [groupId, setGroupId] = useState<string>(DEFAULT_GROUP_ID);
  const [groupName, setGroupName] = useState<string>("");
  const [joinedViaInvite, setJoinedViaInvite] = useState<boolean>(false);
  const [userProfile, setUserProfileState] = useState<ProfileMeResponse | null>(null);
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
      setGroupId(stored.groupId);
      setGroupName(stored.groupName);
      setJoinedViaInvite(stored.joinedViaInvite);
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
        event.key === ACCOUNT_NAME_STORAGE_KEY ||
        event.key === GROUP_ID_STORAGE_KEY ||
        event.key === GROUP_NAME_STORAGE_KEY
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
    const controller = new AbortController();
    warmUpBackend({ signal: controller.signal })
      .then((health) => {
        if (active && health) {
          setBackendMockMode(Boolean(health.mockMode));
        } else if (active) {
          setBackendMockMode(null);
        }
      })
      .catch(() => {
        if (active) {
          setBackendMockMode(null);
        }
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [isMockMode]);

  const applyProfileToContext = useCallback((profile: ProfileMeResponse | null) => {
    setUserProfileState(profile);
    if (profile?.shg_name) {
      setGroupName(profile.shg_name);
      if (typeof window !== "undefined") {
        try {
          window.localStorage.setItem(GROUP_NAME_STORAGE_KEY, profile.shg_name);
        } catch {
          // Ignore storage errors
        }
      }
    }
  }, []);

  const refreshUserProfile = useCallback(async (): Promise<ProfileMeResponse | null> => {
    try {
      const profile = await apiClient.getMyProfile({ role });
      applyProfileToContext(profile);
      return profile;
    } catch {
      return null;
    }
  }, [applyProfileToContext, role]);

  useEffect(() => {
    if (!isHydrated || !isAuthenticated) {
      return;
    }
    let active = true;
    apiClient
      .getMyProfile({ role })
      .then((profile) => {
        if (!active) return;
        applyProfileToContext(profile);
      })
      .catch(() => {
        // Ignore profile preload failures when offline without token
      });
    return () => {
      active = false;
    };
  }, [applyProfileToContext, groupId, isAuthenticated, isHydrated, role]);

  const setRole = useCallback(
    (next: DemoRole) => {
      setRoleState(next);
      if (isMockModeEnabled()) {
        const mockId =
          next === "leader"
            ? "22222222-2222-4222-8222-000000000001"
            : next === "member"
            ? "22222222-2222-4222-8222-000000000002"
            : "22222222-2222-4222-8222-000000000003";
        const canonical = next === "quality_checker" ? "checker" : next;
        const tok = `demo.${btoa(
          JSON.stringify({ sub: mockId, group_id: DEFAULT_GROUP_ID, role: canonical })
        )}.demo`;
        setAuthToken(tok);
      } else if (!joinedViaInvite) {
        setAuthToken(null);
        setHasAuthToken(false);
      }
      if (typeof window !== "undefined") {
        try {
          window.localStorage.setItem(STORAGE_KEY, next);
        } catch {
          // Ignore storage access errors in restricted browsers
        }
      }
    },
    [joinedViaInvite]
  );

  const loginWithRole = useCallback(
    (nextRole: DemoRole | string, accountName?: string): DemoRole => {
      const normalized = toDemoRole(nextRole);
      const trimmedName = accountName?.trim() || "";
      setRoleState(normalized);
      setIsAuthenticated(true);
      setDemoAccountName(trimmedName);
      setGroupId(DEFAULT_GROUP_ID);
      setGroupName("");
      setJoinedViaInvite(false);
      setUserProfileState(null);
      setHasAuthToken(Boolean(getAuthToken()));

      if (typeof window !== "undefined") {
        try {
          window.localStorage.setItem(STORAGE_KEY, normalized);
          window.sessionStorage.setItem(LOGGED_IN_KEY, "true");
          window.sessionStorage.setItem(LEGACY_SESSION_KEY, "active");
          window.sessionStorage.removeItem(INVITE_SESSION_KEY);
          window.localStorage.removeItem(LOGGED_IN_KEY);
          window.localStorage.removeItem(LEGACY_SESSION_KEY);
          window.localStorage.setItem(GROUP_ID_STORAGE_KEY, DEFAULT_GROUP_ID);
          window.localStorage.removeItem(GROUP_NAME_STORAGE_KEY);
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

  const joinWithInviteSession = useCallback(
    (session: {
      role: string;
      memberName: string;
      groupId: string;
      groupName: string;
      accessToken?: string;
    }): DemoRole => {
      if (session.accessToken) {
        if (!session.accessToken.startsWith("demo.")) {
          setClientDemoSessionMode(false);
        }
        setAuthToken(session.accessToken);
      }
      const normalized = toDemoRole(session.role);
      const trimmedName = session.memberName.trim();
      const targetGroupId = session.groupId.trim() || DEFAULT_GROUP_ID;
      const targetGroupName = session.groupName.trim();
      setRoleState(normalized);
      setIsAuthenticated(true);
      setDemoAccountName(trimmedName);
      setGroupId(targetGroupId);
      setGroupName(targetGroupName);
      setJoinedViaInvite(true);
      setUserProfileState(null);
      setHasAuthToken(Boolean(getAuthToken()));

      if (typeof window !== "undefined") {
        try {
          window.localStorage.setItem(STORAGE_KEY, normalized);
          window.sessionStorage.setItem(LOGGED_IN_KEY, "true");
          window.sessionStorage.setItem(LEGACY_SESSION_KEY, "active");
          window.sessionStorage.setItem(INVITE_SESSION_KEY, "true");
          window.localStorage.setItem(GROUP_ID_STORAGE_KEY, targetGroupId);
          if (targetGroupName) {
            window.localStorage.setItem(GROUP_NAME_STORAGE_KEY, targetGroupName);
          }
          if (trimmedName) {
            window.localStorage.setItem(ACCOUNT_NAME_STORAGE_KEY, trimmedName);
          }
        } catch {
          // Ignore storage access errors in restricted browsers
        }
      }
      return normalized;
    },
    []
  );

  const startCreatedLeaderSession = useCallback(
    (session: {
      leaderName: string;
      groupId: string;
      groupName: string;
      accessToken?: string;
    }): DemoRole => {
      if (session.accessToken) {
        if (!session.accessToken.startsWith("demo.")) {
          setClientDemoSessionMode(false);
        }
        setAuthToken(session.accessToken);
      }
      const trimmedLeader = session.leaderName.trim();
      const targetGroupId = session.groupId.trim() || DEFAULT_GROUP_ID;
      const targetGroupName = session.groupName.trim();
      setRoleState("leader");
      setIsAuthenticated(true);
      setDemoAccountName(trimmedLeader);
      setGroupId(targetGroupId);
      setGroupName(targetGroupName);
      setJoinedViaInvite(false);
      setUserProfileState(null);
      setHasAuthToken(Boolean(getAuthToken()));

      if (typeof window !== "undefined") {
        try {
          window.localStorage.setItem(STORAGE_KEY, "leader");
          window.sessionStorage.setItem(LOGGED_IN_KEY, "true");
          window.sessionStorage.setItem(LEGACY_SESSION_KEY, "active");
          window.sessionStorage.removeItem(INVITE_SESSION_KEY);
          window.localStorage.setItem(GROUP_ID_STORAGE_KEY, targetGroupId);
          if (targetGroupName) {
            window.localStorage.setItem(GROUP_NAME_STORAGE_KEY, targetGroupName);
          }
          if (trimmedLeader) {
            window.localStorage.setItem(ACCOUNT_NAME_STORAGE_KEY, trimmedLeader);
          }
        } catch {
          // Ignore storage access errors in restricted browsers
        }
      }
      return "leader";
    },
    []
  );

  const logout = useCallback(() => {
    setIsAuthenticated(false);
    setDemoAccountName("");
    setGroupId(DEFAULT_GROUP_ID);
    setGroupName("");
    setJoinedViaInvite(false);
    setUserProfileState(null);
    setHasAuthToken(false);
    setAuthToken(null);
    if (typeof window !== "undefined") {
      try {
        window.sessionStorage.removeItem(LOGGED_IN_KEY);
        window.sessionStorage.removeItem(LEGACY_SESSION_KEY);
        window.sessionStorage.removeItem(INVITE_SESSION_KEY);
        window.localStorage.removeItem(LOGGED_IN_KEY);
        window.localStorage.removeItem(LEGACY_SESSION_KEY);
        window.localStorage.removeItem(ACCOUNT_NAME_STORAGE_KEY);
        window.localStorage.removeItem(GROUP_ID_STORAGE_KEY);
        window.localStorage.removeItem(GROUP_NAME_STORAGE_KEY);
      } catch {
        // Ignore storage access errors
      }
    }
  }, []);

  const canSwitchRole = useMemo(() => {
    if (joinedViaInvite) return false;
    if (isMockMode) return true;
    if (!isHydrated) return false;
    if (backendMockMode === true) return true;
    if (backendMockMode === false) return false;
    return !hasAuthToken;
  }, [backendMockMode, hasAuthToken, isHydrated, isMockMode, joinedViaInvite]);

  const value = useMemo<RoleContextValue>(
    () => ({
      role,
      setRole,
      isAuthenticated,
      isHydrated,
      demoSessionActive: isAuthenticated,
      demoAccountName,
      groupId,
      groupName,
      joinedViaInvite,
      userProfile,
      setUserProfile: applyProfileToContext,
      refreshUserProfile,
      loginWithRole,
      joinWithInviteSession,
      startCreatedLeaderSession,
      logout,
      isMockMode,
      canSwitchRole,
    }),
    [
      applyProfileToContext,
      canSwitchRole,
      demoAccountName,
      groupId,
      groupName,
      isAuthenticated,
      isHydrated,
      isMockMode,
      joinWithInviteSession,
      joinedViaInvite,
      loginWithRole,
      logout,
      refreshUserProfile,
      role,
      setRole,
      startCreatedLeaderSession,
      userProfile,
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
