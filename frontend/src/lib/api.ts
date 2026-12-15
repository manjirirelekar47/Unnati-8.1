import { validateEvidencePhotoBudget } from "./evidence-scorecard";
import {
  DEFAULT_ENTERPRISE_CATEGORIES,
  MOCK_ORDERS,
} from "./mock-data";
import {
  addLocalMaterialLot,
  readStoredMaterialStock,
  resetStoredMaterialStock,
  updateLocalMaterialLot,
} from "./material-capacity";
import {
  buildIdempotencyKey,
  clearOfflineQueue,
  enqueueOfflineItem,
  flushOfflineQueue,
  type FlushQueueResult,
  type OfflineQueueItem,
} from "./offline-queue";
import {
  appendMockAnnouncement,
  appendMockCreatedProposal,
  appendMockEvidenceProof,
  appendMockMember,
  appendMockWorkLog,
  applyMockProposalDecision,
  applyMockSmsApproval,
  clearAllMockStoreData,
  computeMockMemberProgress,
  computeMockOrderPayouts,
  computeMockOrderReadiness,
  confirmMockOrderCashReceipt,
  getAllMockOrdersHydrated,
  getAllMockProposals,
  getMockOrderMemberQuality,
  listMockReworkRecords,
  listMockRolePayouts,
  readMockAgentEvents,
  readMockAllocationPlans,
  readMockAnnouncements,
  readMockBuyerPayments,
  readMockCostingSnapshots,
  readMockCreatedOrders,
  readMockDisputesMap,
  readMockEvidenceProofs,
  readMockMembers,
  readMockPayoutApprovals,
  resolveMockOrderDispute,
  resolveMockRework,
  saveMockAllocationPlan,
  saveMockCostingSnapshot,
  saveMockMemberQualityInspection,
  saveMockQualityInspection,
  saveMockSimpleCosting,
  settleMockOrderPayout,
  stripFinancialsForQualityRole,
  updateMockMember,
  writeMockBuyerPayments,
  writeMockCreatedOrders,
  writeMockDisputesMap,
  writeMockPayoutApprovals,
  type StoredCostSnapshot,
  type StoredEvidenceProof,
} from "./mock-store";
import {
  clearMockCustomRagDocs,
  ingestMockRagDocument,
  listMockRagDocuments,
  queryMockRag,
} from "./rag-mock";
import {
  declineWorkOffer,
  readWorkOfferResponses,
  saveWorkOfferCommitment,
} from "./work-offers";
import type {
  AgentEvent,
  Announcement,
  AuthSessionResponse,
  BuyerMilestoneResponse,
  BuyerPaymentConfirmInput,
  BuyerPaymentLinkResponse,
  CreateAnnouncementInput,
  CreateKeypadMemberInput,
  CreateMemberPayload,
  CreateOrderInput,
  CreateShgGroupRequest,
  CreateShgGroupResponse,
  DisputeCreateInput,
  DisputeRecord,
  DisputeResolveInput,
  EnterpriseCategoryConfig,
  GroupInvitesResponse,
  GroupMemberSummary,
  GroupRegisterPayload,
  GroupRegisterResponse,
  JoinInviteRequest,
  JoinInviteResponse,
  KeypadMember,
  MaterialStockInput,
  MaterialStockItem,
  MemberItem,
  MemberProgressResponse,
  MemberQualityUpdateInput,
  MemberRecord,
  MonitorRunResponse,
  Order,
  OrderAssignmentItem,
  OrderMemberQualityResponse,
  OrderPayoutSummary,
  OrderReadiness,
  OtpSendResponse,
  PayoutConfirmCashInput,
  PayoutSettleInput,
  PayoutSettlementActionResponse,
  ProfileMeResponse,
  ProfileMeUpdateInput,
  Proposal,
  QualityCheck,
  QualityChecksListResponse,
  RagDocumentSummary,
  RagIngestResponse,
  RagQueryResponse,
  RolePayoutOverviewResponse,
  SimpleCostingPayload,
  SimpleCostingResult,
  SkillProficiencyItem,
  UpdateMemberPayload,
  VoiceAudioIntakeResponse,
  VoiceIntakeResponse,
  WorkLogInput,
  WorkOfferRecord,
  WorkOfferRespondInput,
} from "../types/api";

export interface ApiClientConfig {
  baseUrl: string;
  apiBaseUrl: string;
  mockMode: boolean;
}

export class ApiError extends Error {
  status: number;
  details?: unknown;

  constructor(message: string, status: number, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.details = details;
  }
}

export function isOfflineOrTransientError(err: unknown): boolean {
  if (err instanceof ApiError) {
    return err.status === 0 || err.status === 502 || err.status === 503 || err.status === 504;
  }
  return true;
}

export function normalizeIndianMobile(
  rawMobile: string | null | undefined
): string {
  const trimmed = rawMobile?.trim() ?? "";
  if (!trimmed) return "";
  const cleaned = trimmed.replace(/[\s\-()]+/g, "").replace(/^\+/, "");
  if (!/^\d+$/.test(cleaned)) {
    return cleaned;
  }
  if (cleaned.length === 12 && cleaned.startsWith("91")) {
    return cleaned.slice(2);
  }
  if (cleaned.length === 11 && cleaned.startsWith("0")) {
    return cleaned.slice(1);
  }
  return cleaned;
}

export function isValidIndianMobile10(
  rawMobile: string | null | undefined
): boolean {
  const normalized = normalizeIndianMobile(rawMobile);
  return /^[6-9]\d{9}$/.test(normalized);
}

export function isValidOptionalIndianMobile(
  rawMobile: string | null | undefined
): boolean {
  const normalized = normalizeIndianMobile(rawMobile);
  if (!normalized) return true;
  return /^[6-9]\d{9}$/.test(normalized);
}

const MOCK_JOINED_MEMBERS_KEY = "unnati_mock_joined_members";
const MOCK_KEYPAD_MEMBERS_KEY = "unnati_mock_keypad_members";
const MOCK_GROUP_INVITES_MAP_KEY = "unnati_mock_group_invites_map";
const MOCK_PROFILES_MAP_KEY = "unnati_mock_profiles_v1";

interface MockGroupInviteState {
  groupId: string;
  groupName: string;
  qcCode: string;
  memCode: string;
  createdAt: string;
}

const DEFAULT_MOCK_GROUP_INVITES: Record<string, MockGroupInviteState> = {
  "11111111-1111-4111-8111-000000000001": {
    groupId: "11111111-1111-4111-8111-000000000001",
    groupName: "Savitribai Mahila Bachat Gat",
    qcCode: "UNNATI-QC-482",
    memCode: "UNNATI-MEM-482",
    createdAt: "2026-11-20T08:05:00Z",
  },
  "11111111-1111-4111-8111-000000000002": {
    groupId: "11111111-1111-4111-8111-000000000002",
    groupName: "Sahyadri Udyogini SHG",
    qcCode: "UNNATI-QC-202",
    memCode: "UNNATI-MEM-202",
    createdAt: "2026-11-20T08:05:00Z",
  },
};

let memoryMockGroupInvitesMap: Record<string, MockGroupInviteState> | null = null;
let memoryMockProfilesMap: Record<string, ProfileMeResponse> | null = null;
const memoryMockLists: Record<string, unknown[]> = {};

function buildDefaultMockProfiles(): Record<string, ProfileMeResponse> {
  return {
    "22222222-2222-4222-8222-000000000001": {
      user_id: "22222222-2222-4222-8222-000000000001",
      group_id: "11111111-1111-4111-8111-000000000001",
      role: "leader",
      canonical_role: "leader",
      display_name: "Demo Leader (Group A)",
      phone: "9823011221",
      profile_completed: true,
      skills: [{ name: "packaging", level: "experienced", score: 85 }],
      daily_hours: 4.5,
      available_for_orders: true,
      upi_id: "leader.shg@upi",
      shg_name: "Demo Enterprise Collective A",
      village_area: "Baramati, Pune",
      group_upi_id: "unnati.shg@upi",
      does_production: false,
      inspection_specialties: [],
      invite_codes: {
        quality_checker: "UNNATI-QC-482",
        member: "UNNATI-MEM-482",
      },
      updated_at: "2026-11-20T08:05:00Z",
    },
    "22222222-2222-4222-8222-000000000002": {
      user_id: "22222222-2222-4222-8222-000000000002",
      group_id: "11111111-1111-4111-8111-000000000001",
      role: "member",
      canonical_role: "member",
      display_name: "Member A (Demo)",
      phone: "9823011222",
      profile_completed: true,
      skills: [
        { name: "stitching", level: "experienced", score: 85 },
        { name: "craft", level: "experienced", score: 85 },
        { name: "food_prep", level: "beginner", score: 60 },
      ],
      daily_hours: 7,
      available_for_orders: true,
      upi_id: "member.a@upi",
      shg_name: "Demo Enterprise Collective A",
      village_area: "Baramati, Pune",
      group_upi_id: "unnati.shg@upi",
      does_production: true,
      inspection_specialties: [],
      invite_codes: {},
      updated_at: "2026-11-20T08:05:00Z",
    },
    "22222222-2222-4222-8222-000000000003": {
      user_id: "22222222-2222-4222-8222-000000000003",
      group_id: "11111111-1111-4111-8111-000000000001",
      role: "quality_checker",
      canonical_role: "checker",
      display_name: "Quality Checker (Demo)",
      phone: "9823011223",
      profile_completed: true,
      skills: [],
      daily_hours: 4.5,
      available_for_orders: true,
      upi_id: "checker.demo@upi",
      shg_name: "Demo Enterprise Collective A",
      village_area: "Baramati, Pune",
      group_upi_id: "unnati.shg@upi",
      does_production: false,
      inspection_specialties: ["garments", "crafts"],
      invite_codes: {},
      updated_at: "2026-11-20T08:05:00Z",
    },
    "22222222-2222-4222-8222-000000000004": {
      user_id: "22222222-2222-4222-8222-000000000004",
      group_id: "11111111-1111-4111-8111-000000000001",
      role: "member",
      canonical_role: "member",
      display_name: "Member B (Demo)",
      phone: "9823011224",
      profile_completed: true,
      skills: [
        { name: "stitching", level: "expert", score: 100 },
        { name: "cutting", level: "experienced", score: 85 },
        { name: "packaging", level: "experienced", score: 85 },
      ],
      daily_hours: 7,
      available_for_orders: true,
      upi_id: "member.b@upi",
      shg_name: "Demo Enterprise Collective A",
      village_area: "Baramati, Pune",
      group_upi_id: "unnati.shg@upi",
      does_production: true,
      inspection_specialties: [],
      invite_codes: {},
      updated_at: "2026-11-20T08:05:00Z",
    },
    "22222222-2222-4222-8222-000000000005": {
      user_id: "22222222-2222-4222-8222-000000000005",
      group_id: "11111111-1111-4111-8111-000000000001",
      role: "member",
      canonical_role: "member",
      display_name: "Member C (Demo)",
      phone: "9823011225",
      profile_completed: true,
      skills: [
        { name: "stitching", level: "experienced", score: 85 },
        { name: "packaging", level: "expert", score: 100 },
        { name: "craft", level: "experienced", score: 85 },
      ],
      daily_hours: 4.5,
      available_for_orders: true,
      upi_id: "member.c@upi",
      shg_name: "Demo Enterprise Collective A",
      village_area: "Baramati, Pune",
      group_upi_id: "unnati.shg@upi",
      does_production: true,
      inspection_specialties: [],
      invite_codes: {},
      updated_at: "2026-11-20T08:05:00Z",
    },
    "22222222-2222-4222-8222-000000000006": {
      user_id: "22222222-2222-4222-8222-000000000006",
      group_id: "11111111-1111-4111-8111-000000000001",
      role: "member",
      canonical_role: "member",
      display_name: "Member D (Demo)",
      phone: "9823011226",
      profile_completed: true,
      skills: [
        { name: "food_prep", level: "expert", score: 100 },
        { name: "spice_grinding", level: "experienced", score: 85 },
        { name: "packaging", level: "experienced", score: 85 },
      ],
      daily_hours: 7,
      available_for_orders: true,
      upi_id: "member.d@upi",
      shg_name: "Demo Enterprise Collective A",
      village_area: "Baramati, Pune",
      group_upi_id: "unnati.shg@upi",
      does_production: true,
      inspection_specialties: [],
      invite_codes: {},
      updated_at: "2026-11-20T08:05:00Z",
    },
  };
}

function readMockProfilesMap(): Record<string, ProfileMeResponse> {
  const defaults = buildDefaultMockProfiles();
  if (typeof window === "undefined") {
    return memoryMockProfilesMap ?? defaults;
  }
  try {
    const raw = window.localStorage.getItem(MOCK_PROFILES_MAP_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Record<string, ProfileMeResponse>;
    return { ...defaults, ...parsed };
  } catch {
    return defaults;
  }
}

function writeMockProfilesMap(map: Record<string, ProfileMeResponse>): void {
  memoryMockProfilesMap = { ...map };
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(MOCK_PROFILES_MAP_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage access errors
  }
}

function resolveMockSessionUser(roleHint?: string): {
  userId: string;
  groupId: string;
  canonicalRole: "leader" | "member" | "checker";
} {
  const tok = getAuthToken();
  if (tok) {
    const parts = tok.split(".");
    if (parts.length >= 2) {
      try {
        const b64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
        const claims = JSON.parse(atob(b64)) as Record<string, unknown>;
        const sub = typeof claims.sub === "string" ? claims.sub : "";
        const gid = typeof claims.group_id === "string" ? claims.group_id : "";
        const rawRole = typeof claims.role === "string" ? claims.role : "";
        const canonical =
          rawRole === "leader"
            ? "leader"
            : rawRole === "checker" || rawRole === "quality_checker"
            ? "checker"
            : "member";
        if (sub && gid) {
          return { userId: sub, groupId: gid, canonicalRole: canonical };
        }
      } catch {
        // Fallback to roleHint below
      }
    }
  }
  const canonical =
    roleHint === "checker" || roleHint === "quality_checker"
      ? "checker"
      : roleHint === "member"
      ? "member"
      : "leader";
  const userId =
    canonical === "leader"
      ? "22222222-2222-4222-8222-000000000001"
      : canonical === "member"
      ? "22222222-2222-4222-8222-000000000002"
      : "22222222-2222-4222-8222-000000000003";
  return {
    userId,
    groupId: "11111111-1111-4111-8111-000000000001",
    canonicalRole: canonical,
  };
}

function readMockGroupInvitesMap(): Record<string, MockGroupInviteState> {
  if (typeof window === "undefined") {
    return memoryMockGroupInvitesMap ?? { ...DEFAULT_MOCK_GROUP_INVITES };
  }
  try {
    const raw = window.localStorage.getItem(MOCK_GROUP_INVITES_MAP_KEY);
    if (!raw) return { ...DEFAULT_MOCK_GROUP_INVITES };
    const parsed = JSON.parse(raw) as Record<string, MockGroupInviteState>;
    return { ...DEFAULT_MOCK_GROUP_INVITES, ...parsed };
  } catch {
    return { ...DEFAULT_MOCK_GROUP_INVITES };
  }
}

function writeMockGroupInvitesMap(map: Record<string, MockGroupInviteState>): void {
  memoryMockGroupInvitesMap = { ...map };
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(MOCK_GROUP_INVITES_MAP_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage access errors
  }
}

function generateDistinctMockSuffix(
  existingStates: MockGroupInviteState[],
  excludedCodes: Set<string> = new Set()
): string {
  for (let i = 0; i < 40; i += 1) {
    const candidate = String(Math.floor(100 + Math.random() * 900));
    const qc = `UNNATI-QC-${candidate}`;
    const mem = `UNNATI-MEM-${candidate}`;
    const collides =
      excludedCodes.has(qc) ||
      excludedCodes.has(mem) ||
      existingStates.some((st) => st.qcCode === qc || st.memCode === mem);
    if (!collides) return candidate;
  }
  return String(Math.floor(1000 + Math.random() * 8999));
}

function readStoredMockList<T>(key: string): T[] {
  if (typeof window === "undefined") {
    return (memoryMockLists[key] as T[] | undefined) ?? [];
  }
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function writeStoredMockList<T>(key: string, rows: T[]): void {
  memoryMockLists[key] = rows;
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(rows));
  } catch {
    // Ignore storage access errors
  }
}

async function clearClientMockDemoState(options?: {
  preserveAuth?: boolean;
}): Promise<void> {
  clearAllMockStoreData();
  clearMockCustomRagDocs();
  resetStoredMaterialStock();
  memoryMockGroupInvitesMap = null;
  memoryMockProfilesMap = null;
  for (const key of Object.keys(memoryMockLists)) {
    delete memoryMockLists[key];
  }
  if (typeof window !== "undefined") {
    try {
      const preservedKeys = new Set<string>(["unnati_locale"]);
      if (options?.preserveAuth) {
        preservedKeys.add(AUTH_TOKEN_KEY);
        preservedKeys.add(CLIENT_DEMO_SESSION_OVERRIDE_KEY);
      }
      for (const key of Object.keys(window.localStorage)) {
        if (key.startsWith("unnati_") && !preservedKeys.has(key)) {
          window.localStorage.removeItem(key);
        }
      }
      window.localStorage.removeItem("unnati_demo_mobile");
      window.localStorage.removeItem(MOCK_JOINED_MEMBERS_KEY);
      window.localStorage.removeItem(MOCK_KEYPAD_MEMBERS_KEY);
      window.localStorage.removeItem(MOCK_GROUP_INVITES_MAP_KEY);
      window.localStorage.removeItem(MOCK_PROFILES_MAP_KEY);
    } catch {
      // Ignore storage access errors
    }
  }
  await clearOfflineQueue();
}

export interface RequestOptions extends Omit<RequestInit, "body"> {
  body?: unknown;
  timeoutMs?: number;
  role?: string;
  locale?: string;
  idempotencyKey?: string;
  token?: string;
}

export interface HealthResponse {
  status: "ok" | "degraded";
  mockMode: boolean;
  dbMode?: string;
  timestamp: string;
}

const BACKEND_ORDER_STATUS_MAP: Record<string, Order["status"]> = {
  intake: "enquiry",
  costing: "enquiry",
  awaiting_approval: "proposed",
  in_production: "in_progress",
  quality_check: "quality_review",
  payout_ready: "ready_for_dispatch",
};

function adaptLiveOrder(order: Order): Order {
  const mappedStatus = BACKEND_ORDER_STATUS_MAP[order.status] ?? order.status;
  return mappedStatus === order.status
    ? order
    : { ...order, status: mappedStatus };
}

const AUTH_TOKEN_KEY = "unnati_auth_token";
const CLIENT_DEMO_SESSION_OVERRIDE_KEY = "unnati_demo_session_override";

export function setClientDemoSessionMode(active: boolean): void {
  if (typeof window === "undefined") return;
  try {
    if (active) {
      window.sessionStorage.setItem(CLIENT_DEMO_SESSION_OVERRIDE_KEY, "1");
    } else {
      window.sessionStorage.removeItem(CLIENT_DEMO_SESSION_OVERRIDE_KEY);
    }
  } catch {
    // Ignore storage access errors
  }
}

export function isClientDemoSessionMode(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.sessionStorage?.getItem(CLIENT_DEMO_SESSION_OVERRIDE_KEY) === "1";
  } catch {
    return false;
  }
}

export function getApiUrl(): string {
  const raw = process.env.NEXT_PUBLIC_API_URL?.trim();
  if (!raw) return "http://localhost:8000";
  return raw.replace(/\/+$/, "").replace(/\/api$/, "");
}

export function getApiBaseUrl(): string {
  return `${getApiUrl()}/api`;
}

export function isMockModeEnabled(): boolean {
  if (isClientDemoSessionMode() || getAuthToken()?.startsWith("demo.")) return true;
  const raw = process.env.NEXT_PUBLIC_MOCK_MODE?.trim().toLowerCase();
  if (!raw) return true;
  return raw !== "false" && raw !== "0" && raw !== "no";
}

export function getApiConfig(): ApiClientConfig {
  return {
    baseUrl: getApiUrl(),
    apiBaseUrl: getApiBaseUrl(),
    mockMode: isMockModeEnabled(),
  };
}

let memoryAuthToken: string | null = null;

export function getAuthToken(): string | null {
  if (typeof window === "undefined") return memoryAuthToken;
  try {
    return (
      window.sessionStorage.getItem(AUTH_TOKEN_KEY) ??
      window.localStorage.getItem(AUTH_TOKEN_KEY) ??
      memoryAuthToken
    );
  } catch {
    return memoryAuthToken;
  }
}

export function setAuthToken(token: string | null): void {
  memoryAuthToken = token;
  if (typeof window === "undefined") return;
  try {
    if (token) {
      window.sessionStorage.setItem(AUTH_TOKEN_KEY, token);
      window.localStorage.setItem(AUTH_TOKEN_KEY, token);
    } else {
      window.sessionStorage.removeItem(AUTH_TOKEN_KEY);
      window.localStorage.removeItem(AUTH_TOKEN_KEY);
      setClientDemoSessionMode(false);
    }
  } catch {
    // Ignore storage access errors
  }
}

export function createIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `idem-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function isLocalApiHost(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.hostname === "localhost" ||
      parsed.hostname === "127.0.0.1" ||
      parsed.hostname === "::1" ||
      parsed.hostname === "[::1]"
    );
  } catch {
    return false;
  }
}

const WARMUP_CACHE_TTL_MS = 60_000;
let warmUpInFlightPromise: Promise<HealthResponse | null> | null = null;
let warmUpTrackedBaseUrl: string | null = null;
let warmUpStartedAt = 0;
let warmUpSucceededAt = 0;
let warmUpCachedHealth: HealthResponse | null = null;
const warmUpWakingListeners = new Set<() => void>();

export function resetBackendWarmUpState(): void {
  warmUpInFlightPromise = null;
  warmUpTrackedBaseUrl = null;
  warmUpStartedAt = 0;
  warmUpSucceededAt = 0;
  warmUpCachedHealth = null;
  warmUpWakingListeners.clear();
}

export function isBackendWarm(): boolean {
  const baseUrl = getApiUrl();
  return (
    warmUpTrackedBaseUrl === baseUrl &&
    warmUpCachedHealth !== null &&
    Date.now() - warmUpSucceededAt < WARMUP_CACHE_TTL_MS
  );
}

function sleepWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

function raceWithAbort<T>(
  promise: Promise<T>,
  signal?: AbortSignal,
  onAbortValue?: T
): Promise<T> {
  if (!signal) return promise;
  if (signal.aborted) {
    return Promise.resolve(onAbortValue as T);
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => resolve(onAbortValue as T);
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(
      (val) => {
        signal.removeEventListener("abort", onAbort);
        resolve(val);
      },
      (err) => {
        signal.removeEventListener("abort", onAbort);
        reject(err);
      }
    );
  });
}

/**
 * Single-flight backend warm-up helper for Render cold starts.
 * Retries transient 502/503/504/network responses on remote hosts while staying single-shot on localhost.
 */
export async function warmUpBackend(options?: {
  maxWaitMs?: number;
  onWaking?: () => void;
  force?: boolean;
  signal?: AbortSignal;
}): Promise<HealthResponse | null> {
  const envMockRaw = process.env.NEXT_PUBLIC_MOCK_MODE?.trim().toLowerCase();
  if (
    envMockRaw === "true" ||
    (!envMockRaw && isMockModeEnabled()) ||
    typeof fetch === "undefined"
  ) {
    return null;
  }

  const baseUrl = getApiUrl();
  if (warmUpTrackedBaseUrl !== baseUrl) {
    warmUpInFlightPromise = null;
    warmUpTrackedBaseUrl = baseUrl;
    warmUpStartedAt = 0;
    warmUpSucceededAt = 0;
    warmUpCachedHealth = null;
  }

  if (
    !options?.force &&
    warmUpCachedHealth &&
    Date.now() - warmUpSucceededAt < WARMUP_CACHE_TTL_MS
  ) {
    return warmUpCachedHealth;
  }

  const notifyWaking = () => {
    for (const listener of warmUpWakingListeners) {
      try {
        listener();
      } catch {
        // Ignore UI listener errors
      }
    }
  };

  if (options?.onWaking) {
    warmUpWakingListeners.add(options.onWaking);
    if (warmUpInFlightPromise && Date.now() - warmUpStartedAt >= 2000) {
      try {
        options.onWaking();
      } catch {
        // Ignore UI listener errors
      }
    }
  }

  if (!warmUpInFlightPromise || options?.force) {
    const maxWaitMs = options?.maxWaitMs ?? 50_000;
    const isLocal = isLocalApiHost(baseUrl);
    warmUpStartedAt = Date.now();

    warmUpInFlightPromise = (async (): Promise<HealthResponse | null> => {
      const deadline = Date.now() + (isLocal ? 5_000 : maxWaitMs);
      const wakingTimer = setTimeout(notifyWaking, 2000);

      try {
        while (Date.now() < deadline) {
          const remaining = deadline - Date.now();
          if (remaining <= 0) break;
          const attemptTimeout = isLocal
            ? Math.min(5_000, remaining)
            : Math.min(18_000, remaining);
          const attemptController = new AbortController();
          const attemptTimer = setTimeout(() => attemptController.abort(), attemptTimeout);

          try {
            const response = await fetch(`${baseUrl}/api/health`, {
              method: "GET",
              headers: { Accept: "application/json" },
              signal: attemptController.signal,
            });
            clearTimeout(attemptTimer);

            if (response.ok) {
              const payload = (await response.json().catch(() => null)) as HealthResponse | null;
              if (payload && typeof payload === "object" && "status" in payload) {
                warmUpCachedHealth = payload;
                warmUpSucceededAt = Date.now();
                return payload;
              }
            }

            if (isLocal) {
              return null;
            }
            if (response.status >= 400 && response.status < 500) {
              return null;
            }
            notifyWaking();
          } catch {
            clearTimeout(attemptTimer);
            if (isLocal) {
              return null;
            }
            notifyWaking();
          }

          const pauseMs = Math.min(1_500, Math.max(0, deadline - Date.now()));
          if (pauseMs <= 0) break;
          await sleepWithAbort(pauseMs);
        }
        return null;
      } finally {
        clearTimeout(wakingTimer);
        warmUpInFlightPromise = null;
        warmUpWakingListeners.clear();
      }
    })();
  }

  const pending = warmUpInFlightPromise;
  try {
    return await raceWithAbort(pending, options?.signal, null);
  } finally {
    if (options?.onWaking) {
      warmUpWakingListeners.delete(options.onWaking);
    }
  }
}

async function requestWithColdStartRetry<T>(
  path: string,
  options: RequestOptions = {}
): Promise<T> {
  const baseUrl = getApiUrl();
  if (isLocalApiHost(baseUrl)) {
    return apiRequest<T>(path, options);
  }

  // If a warm-up ping is already booting a remote host (e.g. Render cold start), wait for it first
  if (warmUpInFlightPromise) {
    await Promise.race([warmUpInFlightPromise, sleepWithAbort(40_000)]);
  }

  const coldStartOptions: RequestOptions = {
    ...options,
    timeoutMs: Math.max(options.timeoutMs ?? 15_000, 45_000),
  };

  try {
    return await apiRequest<T>(path, coldStartOptions);
  } catch (err) {
    if (isOfflineOrTransientError(err)) {
      await sleepWithAbort(1_500);
      return apiRequest<T>(path, coldStartOptions);
    }
    throw err;
  }
}

function resolveEndpointUrl(path: string): string {
  const rootUrl = getApiUrl();
  const normalized = path.startsWith("/") ? path : `/${path}`;
  if (
    normalized === "/health" ||
    normalized === "/api" ||
    normalized.startsWith("/api/")
  ) {
    return `${rootUrl}${normalized}`;
  }
  return `${rootUrl}/api${normalized}`;
}

export async function apiRequest<T>(
  path: string,
  options: RequestOptions = {}
): Promise<T> {
  const {
    body,
    timeoutMs = 15000,
    role,
    locale,
    idempotencyKey,
    token,
    headers,
    ...rest
  } = options;
  const url = resolveEndpointUrl(path);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const mergedHeaders = new Headers(headers);
  if (!mergedHeaders.has("Accept")) {
    mergedHeaders.set("Accept", "application/json");
  }
  if (
    body !== undefined &&
    !(body instanceof FormData) &&
    !mergedHeaders.has("Content-Type")
  ) {
    mergedHeaders.set("Content-Type", "application/json");
  }

  const activeToken = token ?? getAuthToken();
  if (activeToken) {
    mergedHeaders.set("Authorization", `Bearer ${activeToken}`);
  }

  // Send X-Demo-Role when operating without a Bearer token; backend rejects it when MOCK_MODE=false.
  if (!activeToken && role) {
    mergedHeaders.set("X-Demo-Role", role);
  }
  if (locale) {
    mergedHeaders.set("Accept-Language", locale);
  }
  if (idempotencyKey) {
    mergedHeaders.set("Idempotency-Key", idempotencyKey);
  }

  try {
    const response = await fetch(url, {
      ...rest,
      headers: mergedHeaders,
      body:
        body === undefined
          ? undefined
          : body instanceof FormData
          ? body
          : JSON.stringify(body),
      signal: controller.signal,
    });

    const contentType = response.headers.get("content-type") ?? "";
    const isJson = contentType.includes("application/json");
    const payload = isJson
      ? await response.json().catch(() => null)
      : await response.text();

    if (!response.ok) {
      const message =
        typeof payload === "object" && payload !== null && "detail" in payload
          ? String((payload as { detail: unknown }).detail)
          : `Request failed with status ${response.status}`;
      throw new ApiError(message, response.status, payload);
    }

    return payload as T;
  } finally {
    clearTimeout(timer);
  }
}

const inFlightProfileRequests = new Map<string, Promise<ProfileMeResponse>>();

export const apiClient = {
  getConfig: getApiConfig,
  get: <T>(path: string, options?: Omit<RequestOptions, "method" | "body">) =>
    apiRequest<T>(path, { ...options, method: "GET" }),
  post: <T>(
    path: string,
    body?: unknown,
    options?: Omit<RequestOptions, "method" | "body">
  ) => apiRequest<T>(path, { ...options, method: "POST", body }),
  put: <T>(
    path: string,
    body?: unknown,
    options?: Omit<RequestOptions, "method" | "body">
  ) => apiRequest<T>(path, { ...options, method: "PUT", body }),
  patch: <T>(
    path: string,
    body?: unknown,
    options?: Omit<RequestOptions, "method" | "body">
  ) => apiRequest<T>(path, { ...options, method: "PATCH", body }),
  delete: <T>(path: string, options?: Omit<RequestOptions, "method" | "body">) =>
    apiRequest<T>(path, { ...options, method: "DELETE" }),

  healthCheck: async (): Promise<HealthResponse> => {
    if (isMockModeEnabled()) {
      return {
        status: "ok",
        mockMode: true,
        timestamp: new Date().toISOString(),
      };
    }
    return apiRequest<HealthResponse>("/health", { method: "GET" });
  },

  getEnterpriseCategories: async (): Promise<EnterpriseCategoryConfig[]> => {
    if (isMockModeEnabled()) {
      return DEFAULT_ENTERPRISE_CATEGORIES;
    }
    return apiRequest<EnterpriseCategoryConfig[]>("/api/categories", {
      method: "GET",
    });
  },

  listOrders: async (opts?: { role?: string; locale?: string }): Promise<Order[]> => {
    if (isMockModeEnabled()) {
      return getAllMockOrdersHydrated();
    }
    const orders = await apiRequest<Order[]>("/api/orders", {
      method: "GET",
      ...opts,
    });
    return orders.map(adaptLiveOrder);
  },

  createOrder: async (
    input: CreateOrderInput,
    opts?: { idempotencyKey?: string; role?: string; locale?: string }
  ): Promise<Order> => {
    const idempotencyKey =
      opts?.idempotencyKey ?? buildIdempotencyKey("order_create", "/api/orders", input);
    const runMock = (): Order => {
      const existing = readMockCreatedOrders().find((o) => o.id === idempotencyKey);
      if (existing) return existing;
      const now = new Date().toISOString();
      const created: Order = {
        id: idempotencyKey,
        code: `ORD-2026-${Math.floor(100 + Math.random() * 899)}`,
        buyerName: input.buyerName,
        title: input.title,
        categoryLabel: input.categoryLabel,
        status: "enquiry",
        dueDate: input.dueDate,
        totalAmount: input.totalAmount,
        buyerPaid: false,
        qualityPassed: false,
        quorumApproved: false,
        createdAt: now,
        updatedAt: now,
        items: input.items.map((item) => ({
          ...item,
          id: createIdempotencyKey(),
        })),
      };
      writeMockCreatedOrders([created, ...readMockCreatedOrders()]);
      return created;
    };
    if (isMockModeEnabled()) {
      return runMock();
    }
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      await enqueueOfflineItem({
        actionType: "order_create",
        endpoint: "/api/orders",
        method: "POST",
        payload: input as unknown as Record<string, unknown>,
        idempotencyKey,
      });
      return runMock();
    }
    const created = await apiRequest<Order>("/api/orders", {
      method: "POST",
      body: input,
      idempotencyKey,
      ...opts,
    });
    return adaptLiveOrder(created);
  },

  getOrderReadiness: async (
    orderId: string,
    opts?: { role?: string; locale?: string }
  ): Promise<OrderReadiness> => {
    if (isMockModeEnabled()) {
      return computeMockOrderReadiness(orderId);
    }
    return apiRequest<OrderReadiness>(`/api/orders/${orderId}/readiness`, {
      method: "GET",
      ...opts,
    });
  },

  listProposals: async (opts?: {
    role?: string;
    locale?: string;
  }): Promise<Proposal[]> => {
    if (isMockModeEnabled()) {
      return getAllMockProposals();
    }
    try {
      return await apiRequest<Proposal[]>("/api/proposals", { method: "GET", ...opts });
    } catch (err) {
      if (isClientDemoSessionMode() || getAuthToken()?.startsWith("demo.")) {
        return getAllMockProposals();
      }
      throw err;
    }
  },

  createProposal: async (
    input: {
      orderId?: string;
      type?: Proposal["type"];
      title?: string;
      orderName: string;
      categoryLabel?: string;
      orderQuantity?: number;
      unitLabel?: string;
      totalCost?: string;
      recommendedPrice?: string;
      buyerOffer?: string | null;
      laborRatePerUnit?: string;
      warnings?: string[];
      summary?: string;
      plainExplanation?: string;
    },
    opts?: { role?: string; locale?: string }
  ): Promise<Proposal> => {
    if (isMockModeEnabled()) {
      const now = new Date().toISOString();
      const qty = input.orderQuantity ?? 100;
      const recPrice = Number(input.recommendedPrice ?? "0") || 0;
      const totalCost = Number(input.totalCost ?? "0") || 0;
      const unitLabel = input.unitLabel ?? "units";
      const summary =
        input.summary ??
        `Quote ₹${recPrice.toFixed(2)} for ${qty} ${unitLabel} (total cost ₹${totalCost.toFixed(2)}).`;
      const created: Proposal = {
        id: createIdempotencyKey(),
        orderId: input.orderId,
        type: input.type ?? "pricing_quote",
        title: input.title ?? `Pricing Quote: ${input.orderName}`,
        orderName: input.orderName,
        categoryLabel: input.categoryLabel ?? "SHG Order",
        summary,
        plainExplanation: input.plainExplanation ?? summary,
        totalCost: input.totalCost,
        recommendedPrice: input.recommendedPrice,
        buyerOffer: input.buyerOffer ?? null,
        quantity: qty,
        unitLabel,
        warnings: input.warnings ?? [],
        status: "pending",
        approvalsReceived: 0,
        approvalsRequired: 3,
        expiresAt: new Date(Date.now() + 7 * 86400_000).toISOString(),
        createdAt: now,
      };
      return appendMockCreatedProposal(created);
    }
    return apiRequest<Proposal>("/api/proposals", {
      method: "POST",
      body: input,
      ...opts,
    });
  },

  decideProposal: async (
    proposalId: string,
    decision: "approved" | "rejected",
    note?: string,
    opts?: { idempotencyKey?: string; role?: string; locale?: string }
  ): Promise<Proposal> => {
    const body = { decision, note };
    const idempotencyKey =
      opts?.idempotencyKey ??
      buildIdempotencyKey("proposal_decision", proposalId, body);
    if (isMockModeEnabled()) {
      return applyMockProposalDecision(proposalId, decision);
    }
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      await enqueueOfflineItem({
        actionType: "proposal_decision",
        endpoint: `/api/proposals/${proposalId}/decision`,
        method: "POST",
        payload: body,
        idempotencyKey,
      });
      return applyMockProposalDecision(proposalId, decision);
    }
    return apiRequest<Proposal>(`/api/proposals/${proposalId}/decision`, {
      method: "POST",
      body,
      idempotencyKey,
      ...opts,
    });
  },

  submitSmsApproval: async (
    payload: {
      proposalId: string;
      memberId: string;
      smsText: string;
      eligibleMembersCount?: number;
    },
    opts?: { role?: string; locale?: string }
  ): Promise<{
    proposalId?: string;
    approvalRequestId?: string;
    memberId: string;
    decision: string;
    quorumStatus: Proposal["status"];
    quorumReached: boolean;
    yesCount: number;
    noCount: number;
    requiredApprovals: number;
    totalEligibleMembers: number;
    pendingCount: number;
  }> => {
    if (isMockModeEnabled()) {
      return applyMockSmsApproval(payload);
    }
    return apiRequest("/api/approvals/sms", {
      method: "POST",
      body: {
        proposalId: payload.proposalId,
        memberId: payload.memberId,
        smsText: payload.smsText,
      },
      ...opts,
    });
  },

  listCostingSnapshots: async (
    orderId?: string,
    opts?: { role?: string; locale?: string }
  ): Promise<StoredCostSnapshot[]> => {
    if (isMockModeEnabled()) {
      return readMockCostingSnapshots(orderId || "default");
    }
    const query = orderId ? `?orderId=${encodeURIComponent(orderId)}` : "";
    const snapshots = await apiRequest<
      Array<{
        version: number;
        createdAt: string;
        orderId?: string | null;
        orderName: string;
        orderQuantity: number;
        totalCost: string;
        recommendedPrice: string;
        buyerOffer: string | null;
        status: string;
      }>
    >(`/api/costing/snapshots${query}`, { method: "GET", ...opts }).catch(() => []);
    if (snapshots.length > 0) {
      return snapshots.map((s) => ({
        version: s.version,
        createdAt: new Date(s.createdAt).toLocaleTimeString(),
        orderId: s.orderId ?? orderId,
        orderName: s.orderName,
        orderQuantity: s.orderQuantity,
        totalCost: Number(s.totalCost),
        recommendedPrice: Number(s.recommendedPrice),
        buyerOffer: s.buyerOffer !== null ? Number(s.buyerOffer) : null,
        status: s.status || "no_offer",
      }));
    }
    if (!orderId) return [];
    const estimates = await apiRequest<
      Array<{
        version: number;
        createdAt: string;
        orderQuantity: number;
        totalCost: string;
        recommendedPrice: string;
        buyerOffer: string | null;
        buyerOfferAnalysis?: { status?: string } | null;
      }>
    >(`/api/orders/${orderId}/cost-estimates`, { method: "GET", ...opts });
    return estimates.map((est) => ({
      version: est.version,
      createdAt: new Date(est.createdAt).toLocaleTimeString(),
      orderId,
      orderName: "",
      orderQuantity: est.orderQuantity,
      totalCost: Number(est.totalCost),
      recommendedPrice: Number(est.recommendedPrice),
      buyerOffer: est.buyerOffer !== null ? Number(est.buyerOffer) : null,
      status:
        typeof est.buyerOfferAnalysis?.status === "string"
          ? est.buyerOfferAnalysis.status
          : "no_offer",
    }));
  },

  saveCostingSnapshot: async (
    snapshot: StoredCostSnapshot & { breakdown?: unknown },
    opts?: { role?: string; locale?: string }
  ): Promise<void> => {
    if (isMockModeEnabled()) {
      const { breakdown: _b, ...clean } = snapshot;
      void _b;
      saveMockCostingSnapshot(clean, snapshot.orderId || "default");
      return;
    }
    await apiRequest("/api/costing/snapshots", {
      method: "POST",
      body: snapshot,
      ...opts,
    });
  },

  saveOrderCostEstimate: async (
    orderId: string,
    input: {
      orderQuantity: number;
      materials: Array<{ name: string; quantity: number; rate: number; unit: string }>;
      labourTotal?: number;
      pieceRate?: number;
      packagingCost?: number;
      transportCost?: number;
      utilitiesCost?: number;
      sharedOverheadCost?: number;
      expectedWastagePct?: number;
      pricingMode?: "markup" | "margin";
      targetPct?: number;
      buyerOffer?: number | null;
      estimatedPersonDays?: number;
      skillLevel?: string;
    },
    opts?: { role?: string; locale?: string }
  ): Promise<Record<string, unknown>> => {
    if (isMockModeEnabled()) {
      return { orderId, ok: true };
    }
    return apiRequest<Record<string, unknown>>(
      `/api/orders/${orderId}/cost-estimate`,
      {
        method: "POST",
        body: input,
        ...opts,
      }
    );
  },

  listQualityChecks: async (
    orderId: string,
    opts?: { role?: string; locale?: string }
  ): Promise<QualityChecksListResponse> => {
    if (isMockModeEnabled()) {
      return {
        orderId,
        qualityChecks: [],
        reworkRecords: listMockReworkRecords(orderId),
        readiness: computeMockOrderReadiness(orderId),
      };
    }
    return apiRequest<QualityChecksListResponse>(
      `/api/orders/${orderId}/quality-checks`,
      { method: "GET", ...opts }
    );
  },

  resolveOrderRework: async (
    orderId: string,
    reworkId: string,
    input: { acceptedQuantity: number; rejectedQuantity?: number; notes?: string },
    opts?: { role?: string; locale?: string }
  ): Promise<QualityChecksListResponse> => {
    if (isMockModeEnabled()) {
      const readiness = resolveMockRework(orderId, input);
      return {
        orderId,
        qualityChecks: [],
        reworkRecords: listMockReworkRecords(orderId),
        readiness,
      };
    }
    return apiRequest<QualityChecksListResponse>(
      `/api/orders/${orderId}/rework/${reworkId}/resolve`,
      {
        method: "POST",
        body: input,
        ...opts,
      }
    );
  },

  approveAllocation: async (
    payload: {
      orderId?: string;
      requiredSkill: string;
      quantityRequired: number;
      dueDate: string;
      weights?: Record<string, number> | { skillWeight: number; capacityWeight: number; balanceWeight: number };
      allocatedTotal: number;
      shortfallQuantity: number;
      assignments: Array<{
        memberId: string;
        memberName: string;
        assignedQuantity: number;
        dueDate: string;
        status: string;
      }>;
      auditLog?: unknown[];
    },
    opts?: { role?: string; locale?: string }
  ): Promise<void> => {
    if (isMockModeEnabled()) {
      saveMockAllocationPlan({
        id: createIdempotencyKey(),
        orderId: payload.orderId,
        requiredSkill: payload.requiredSkill,
        quantityRequired: payload.quantityRequired,
        dueDate: payload.dueDate,
        allocatedTotal: payload.allocatedTotal,
        shortfallQuantity: payload.shortfallQuantity,
        assignments: payload.assignments,
        approvedAt: new Date().toISOString(),
      });
      return;
    }
    await apiRequest("/api/allocation/approve", {
      method: "POST",
      body: payload,
      ...opts,
    });
  },

  submitQualityCheck: async (
    orderId: string,
    payload: {
      checkpointStage: string;
      checklistItemId?: string;
      label: string;
      acceptedQuantity: number;
      reworkQuantity: number;
      rejectedQuantity: number;
      defectType?: string;
      severity?: string;
      notes?: string;
      checklist?: QualityCheck[];
      gatePassed?: boolean;
      defectTags?: string[];
    },
    opts?: { idempotencyKey?: string; role?: string; locale?: string }
  ): Promise<{ readiness?: OrderReadiness }> => {
    const key = opts?.idempotencyKey ?? createIdempotencyKey();
    if (isMockModeEnabled()) {
      const baseReadiness = computeMockOrderReadiness(orderId);
      const allReqPassed = (payload.checklist ?? []).every(
        (c) => !c.required || c.passed === true
      );
      const gatePassed =
        payload.gatePassed ??
        (allReqPassed &&
          payload.acceptedQuantity >= baseReadiness.ordered_quantity &&
          payload.reworkQuantity === 0);
      saveMockQualityInspection(orderId, {
        accepted: payload.acceptedQuantity,
        rework: payload.reworkQuantity,
        rejected: payload.rejectedQuantity,
        gatePassed,
        checklist: payload.checklist,
        defectTags: payload.defectTags,
        severity: payload.severity,
        notes: payload.notes,
      });
      return { readiness: computeMockOrderReadiness(orderId) };
    }
    return apiRequest<{ readiness?: OrderReadiness }>(
      `/api/orders/${orderId}/quality-checks`,
      {
        method: "POST",
        body: {
          checkpointStage: payload.checkpointStage,
          checklistItemId: payload.checklistItemId,
          label: payload.label,
          acceptedQuantity: payload.acceptedQuantity,
          reworkQuantity: payload.reworkQuantity,
          rejectedQuantity: payload.rejectedQuantity,
          defectType: payload.defectType,
          severity: payload.severity,
          notes: payload.notes,
        },
        idempotencyKey: key,
        role: opts?.role,
        locale: opts?.locale,
        timeoutMs: 8000,
      }
    );
  },

  saveCosting: async (
    payload: SimpleCostingPayload,
    opts?: { role?: string; locale?: string }
  ): Promise<SimpleCostingResult> => {
    if (isMockModeEnabled()) {
      return saveMockSimpleCosting(payload);
    }
    try {
      return await apiRequest<SimpleCostingResult>("/api/costing", {
        method: "POST",
        body: payload,
        ...opts,
      });
    } catch (err) {
      if (isOfflineOrTransientError(err)) {
        return saveMockSimpleCosting(payload);
      }
      throw err;
    }
  },

  getOrderMemberQuality: async (
    orderId: string,
    stage = "before_dispatch",
    opts?: { role?: string; locale?: string }
  ): Promise<OrderMemberQualityResponse> => {
    if (isMockModeEnabled()) {
      return stripFinancialsForQualityRole(
        getMockOrderMemberQuality(orderId, stage),
        opts?.role
      );
    }
    try {
      return await apiRequest<OrderMemberQualityResponse>(
        `/api/quality/${encodeURIComponent(orderId)}?stage=${encodeURIComponent(stage)}`,
        {
          method: "GET",
          ...opts,
        }
      );
    } catch (err) {
      if (isOfflineOrTransientError(err)) {
        return stripFinancialsForQualityRole(
          getMockOrderMemberQuality(orderId, stage),
          opts?.role
        );
      }
      throw err;
    }
  },

  updateMemberQuality: async (
    orderId: string,
    memberId: string,
    payload: MemberQualityUpdateInput,
    opts?: { role?: string; locale?: string }
  ): Promise<OrderMemberQualityResponse> => {
    if (isMockModeEnabled()) {
      return stripFinancialsForQualityRole(
        saveMockMemberQualityInspection(orderId, memberId, payload),
        opts?.role
      );
    }
    try {
      return await apiRequest<OrderMemberQualityResponse>(
        `/api/quality/${encodeURIComponent(orderId)}/member/${encodeURIComponent(memberId)}`,
        {
          method: "PUT",
          body: payload,
          ...opts,
        }
      );
    } catch (err) {
      if (isOfflineOrTransientError(err)) {
        return stripFinancialsForQualityRole(
          saveMockMemberQualityInspection(orderId, memberId, payload),
          opts?.role
        );
      }
      throw err;
    }
  },

  listEvidenceProofs: async (opts?: {
    role?: string;
    locale?: string;
    orderId?: string;
  }): Promise<StoredEvidenceProof[]> => {
    if (isMockModeEnabled()) {
      const local = readMockEvidenceProofs();
      return opts?.orderId
        ? local.filter((p) => p.orderId === opts.orderId)
        : local;
    }
    try {
      const res = await apiRequest<{
        proofs?: Array<Record<string, unknown>>;
      }>("/api/evidence", {
        method: "GET",
        ...opts,
      });
      const rawProofs = Array.isArray(res?.proofs) ? res.proofs : [];
      const mapped: StoredEvidenceProof[] = rawProofs.map((p) => ({
        id: String(p.id ?? createIdempotencyKey()),
        orderId: String(p.orderId ?? ""),
        orderTitle: String(p.orderTitle ?? ""),
        proofType: String(p.proofType ?? "batch_completion"),
        caption: String(p.caption ?? ""),
        fileName: String(p.fileName ?? "proof.jpg"),
        mimeType: String(p.mimeType ?? "image/jpeg"),
        originalBytes: Number(p.originalBytes ?? 0),
        compressedBytes: Number(p.compressedBytes ?? 0),
        imageDataUrl: String(p.imageDataUrl ?? ""),
        uploadedByRole: p.uploadedBy ? String(p.uploadedBy) : undefined,
        timestamp: String(p.createdAt ?? p.timestamp ?? ""),
      }));
      return opts?.orderId
        ? mapped.filter((p) => p.orderId === opts.orderId)
        : mapped;
    } catch (err) {
      if (isOfflineOrTransientError(err)) {
        const local = readMockEvidenceProofs();
        return opts?.orderId
          ? local.filter((p) => p.orderId === opts.orderId)
          : local;
      }
      throw err;
    }
  },

  submitEvidenceProof: async (
    payload: {
      orderId: string;
      orderTitle?: string;
      proofType: string;
      caption: string;
      fileName: string;
      mimeType: string;
      originalBytes: number;
      compressedBytes: number;
      imageDataUrl: string;
    },
    opts?: { idempotencyKey?: string; role?: string; locale?: string }
  ): Promise<void> => {
    const budgetError = validateEvidencePhotoBudget({
      mimeType: payload.mimeType,
      compressedBytes: payload.compressedBytes,
      dataUrl: payload.imageDataUrl,
    });
    if (budgetError) {
      throw new ApiError(budgetError, 400);
    }
    const key = opts?.idempotencyKey ?? createIdempotencyKey();
    if (isMockModeEnabled()) {
      appendMockEvidenceProof({
        id: key,
        orderId: payload.orderId,
        orderTitle: payload.orderTitle ?? "SHG Order",
        proofType: payload.proofType,
        caption: payload.caption,
        fileName: payload.fileName,
        mimeType: payload.mimeType,
        originalBytes: payload.originalBytes,
        compressedBytes: payload.compressedBytes,
        imageDataUrl: payload.imageDataUrl,
        uploadedByRole: opts?.role,
        timestamp: new Date().toLocaleTimeString(),
      });
      return;
    }
    await apiRequest("/api/evidence", {
      method: "POST",
      body: payload,
      idempotencyKey: key,
      role: opts?.role,
      locale: opts?.locale,
      timeoutMs: 8000,
    });
  },

  listRolePayouts: async (
    opts?: { role?: string; locale?: string; memberId?: string }
  ): Promise<RolePayoutOverviewResponse> => {
    if (isMockModeEnabled()) {
      return listMockRolePayouts(opts?.role, opts?.memberId);
    }
    try {
      return await apiRequest<RolePayoutOverviewResponse>("/api/payouts", {
        method: "GET",
        ...opts,
      });
    } catch (err) {
      if (isOfflineOrTransientError(err)) {
        return listMockRolePayouts(opts?.role, opts?.memberId);
      }
      throw err;
    }
  },

  settleOrderPayout: async (
    orderId: string,
    payload: PayoutSettleInput,
    opts?: { role?: string; locale?: string; memberId?: string }
  ): Promise<PayoutSettlementActionResponse> => {
    if (isMockModeEnabled()) {
      return settleMockOrderPayout(orderId, payload, opts?.role, opts?.memberId);
    }
    try {
      return await apiRequest<PayoutSettlementActionResponse>(
        `/api/payouts/${encodeURIComponent(orderId)}/settle`,
        {
          method: "POST",
          body: payload,
          ...opts,
        }
      );
    } catch (err) {
      if (isOfflineOrTransientError(err)) {
        return settleMockOrderPayout(orderId, payload, opts?.role, opts?.memberId);
      }
      throw err;
    }
  },

  confirmOrderCashReceipt: async (
    orderId: string,
    payload: PayoutConfirmCashInput = {},
    opts?: { role?: string; locale?: string; memberId?: string }
  ): Promise<PayoutSettlementActionResponse> => {
    if (isMockModeEnabled()) {
      return confirmMockOrderCashReceipt(orderId, payload, opts?.role, opts?.memberId);
    }
    try {
      return await apiRequest<PayoutSettlementActionResponse>(
        `/api/payouts/${encodeURIComponent(orderId)}/confirm-cash`,
        {
          method: "POST",
          body: payload,
          ...opts,
        }
      );
    } catch (err) {
      if (isOfflineOrTransientError(err)) {
        return confirmMockOrderCashReceipt(orderId, payload, opts?.role, opts?.memberId);
      }
      throw err;
    }
  },

  getOrderPayouts: async (
    orderId: string,
    opts?: { role?: string; locale?: string; memberId?: string }
  ): Promise<OrderPayoutSummary> => {
    if (isMockModeEnabled()) {
      return computeMockOrderPayouts(orderId, opts?.role, opts?.memberId);
    }
    try {
      return await apiRequest<OrderPayoutSummary>(`/api/orders/${orderId}/payouts`, {
        method: "GET",
        ...opts,
      });
    } catch (err) {
      if (isOfflineOrTransientError(err)) {
        return computeMockOrderPayouts(orderId, opts?.role, opts?.memberId);
      }
      throw err;
    }
  },

  approvePayoutRelease: async (
    orderId: string,
    opts?: { idempotencyKey?: string; role?: string; locale?: string }
  ): Promise<OrderPayoutSummary> => {
    const idempotencyKey =
      opts?.idempotencyKey ?? buildIdempotencyKey("payout_approval", orderId, {});
    const runMock = () => {
      const openDisputes = (readMockDisputesMap()[orderId] ?? []).filter(
        (d) => d.status === "open"
      );
      if (openDisputes.length > 0) {
        throw new ApiError(
          `Cannot approve payout release while ${openDisputes.length} open dispute(s) remain unresolved.`,
          400
        );
      }
      const approvedMap = readMockPayoutApprovals();
      approvedMap[orderId] = true;
      writeMockPayoutApprovals(approvedMap);
      return computeMockOrderPayouts(orderId, opts?.role);
    };
    if (isMockModeEnabled()) {
      return runMock();
    }
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      await enqueueOfflineItem({
        actionType: "payout_approval",
        endpoint: `/api/orders/${orderId}/payouts/approve`,
        method: "POST",
        payload: { orderId },
        idempotencyKey,
      });
      return runMock();
    }
    try {
      return await apiRequest<OrderPayoutSummary>(
        `/api/orders/${orderId}/payouts/approve`,
        { method: "POST", idempotencyKey, ...opts }
      );
    } catch (err) {
      if (isOfflineOrTransientError(err)) {
        await enqueueOfflineItem({
          actionType: "payout_approval",
          endpoint: `/api/orders/${orderId}/payouts/approve`,
          method: "POST",
          payload: { orderId },
          idempotencyKey,
        });
        return runMock();
      }
      throw err;
    }
  },

  listOrderDisputes: async (
    orderId: string,
    opts?: { role?: string; locale?: string }
  ): Promise<DisputeRecord[]> => {
    if (isMockModeEnabled()) {
      const all = readMockDisputesMap();
      return all[orderId] ?? [];
    }
    return apiRequest<DisputeRecord[]>(`/api/orders/${orderId}/disputes`, {
      method: "GET",
      ...opts,
    });
  },

  createOrderDispute: async (
    orderId: string,
    input: DisputeCreateInput,
    opts?: { role?: string; locale?: string }
  ): Promise<DisputeRecord> => {
    if (isMockModeEnabled()) {
      const all = readMockDisputesMap();
      const record: DisputeRecord = {
        id: createIdempotencyKey(),
        groupId: "11111111-1111-4111-8111-000000000001",
        orderId,
        memberId: input.memberId || "22222222-2222-4222-8222-000000000002",
        payoutItemId: input.payoutItemId ?? null,
        reason: input.reason.trim(),
        status: "open",
        resolutionNotes: null,
        createdAt: new Date().toISOString(),
        resolvedAt: null,
      };
      all[orderId] = [record, ...(all[orderId] ?? [])];
      writeMockDisputesMap(all);
      return record;
    }
    return apiRequest<DisputeRecord>(`/api/orders/${orderId}/disputes`, {
      method: "POST",
      body: input,
      ...opts,
    });
  },

  resolveOrderDispute: async (
    orderId: string,
    disputeId: string,
    input: DisputeResolveInput,
    opts?: { role?: string; locale?: string }
  ): Promise<DisputeRecord> => {
    if (isMockModeEnabled()) {
      const resolved = resolveMockOrderDispute(orderId, disputeId, input);
      if (!resolved) {
        throw new ApiError("Dispute not found.", 404);
      }
      return resolved;
    }
    return apiRequest<DisputeRecord>(
      `/api/orders/${orderId}/disputes/${disputeId}/resolve`,
      {
        method: "POST",
        body: input,
        ...opts,
      }
    );
  },

  listOrderAssignments: async (
    orderId: string,
    opts?: { role?: string; locale?: string }
  ): Promise<OrderAssignmentItem[]> => {
    const buildMock = (): OrderAssignmentItem[] => {
      const plan = readMockAllocationPlans()[orderId];
      if (!plan?.assignments?.length) return [];
      return plan.assignments.map((a, idx) => ({
        id: `mock-assign-${orderId}-${idx}-${a.memberId}`,
        groupId: "11111111-1111-4111-8111-000000000001",
        orderId,
        taskId: `mock-task-${orderId}`,
        memberId: a.memberId,
        memberName: a.memberName,
        assignedQuantity: a.assignedQuantity,
        unit: "units",
        dueDate: a.dueDate ?? "",
        status: "in_progress" as const,
        createdAt: plan.approvedAt,
        updatedAt: plan.approvedAt,
      }));
    };
    if (isMockModeEnabled()) {
      return buildMock();
    }
    try {
      return await apiRequest<OrderAssignmentItem[]>(
        `/api/orders/${orderId}/assignments`,
        {
          method: "GET",
          ...opts,
        }
      );
    } catch (err) {
      if (isOfflineOrTransientError(err)) {
        return buildMock();
      }
      return [];
    }
  },

  submitWorkLog: async (
    payload: WorkLogInput,
    opts?: { idempotencyKey?: string; role?: string; locale?: string }
  ): Promise<{ id: string; status: string }> => {
    const key = opts?.idempotencyKey ?? createIdempotencyKey();
    if (isMockModeEnabled()) {
      appendMockWorkLog(payload, key);
      return { id: key, status: "recorded" };
    }
    return apiRequest<{ id: string; status: string }>("/api/work-logs", {
      method: "POST",
      body: payload,
      idempotencyKey: key,
      role: opts?.role,
      locale: opts?.locale,
    });
  },

  listAgentEvents: async (
    orderId?: string,
    opts?: { role?: string; locale?: string }
  ): Promise<AgentEvent[]> => {
    if (isMockModeEnabled()) {
      const all = readMockAgentEvents();
      return orderId ? all.filter((e) => e.orderId === orderId) : all;
    }
    const query = orderId ? `?order_id=${encodeURIComponent(orderId)}` : "";
    return apiRequest<AgentEvent[]>(`/api/agents/events${query}`, {
      method: "GET",
      ...opts,
    });
  },

  runMonitorScan: async (
    params?: { orderId?: string; language?: string },
    opts?: { role?: string; locale?: string }
  ): Promise<MonitorRunResponse> => {
    if (isMockModeEnabled()) {
      const lang =
        params?.language === "mr" || params?.language === "hi" || params?.language === "kn"
          ? params.language
          : opts?.locale === "mr" || opts?.locale === "hi" || opts?.locale === "kn"
          ? opts.locale
          : "en";
      return {
        runId: createIdempotencyKey(),
        scannedCount: MOCK_ORDERS.length,
        highestRiskLevel: "medium",
        riskScore: 42,
        requiresHumanApproval: false,
        proposalId: null,
        proposal: null,
        alerts: [
          lang === "mr"
            ? "सर्व सक्रिय ऑर्डर्सची प्रगती आणि खरेदीदार पेमेंट स्थिती तपासली."
            : lang === "hi"
            ? "सभी सक्रिय ऑर्डर की प्रगति और खरीदार भुगतान स्थिति जांची गई।"
            : lang === "kn"
            ? "ಎಲ್ಲಾ ಸಕ್ರಿಯ ಆರ್ಡರ್‌ಗಳ ಪ್ರಗತಿ ಮತ್ತು ಖರೀದಿದಾರರ ಪಾವತಿ ಸ್ಥಿತಿಯನ್ನು ಪರಿಶೀಲಿಸಲಾಗಿದೆ."
            : "Scanned active orders for deadline risk and payment status.",
        ],
        rescueActions: [],
      };
    }
    return apiRequest<MonitorRunResponse>("/api/monitor/run", {
      method: "POST",
      body: {
        ...(params?.orderId ? { orderId: params.orderId } : {}),
        language:
          params?.language === "mr" || params?.language === "hi" || params?.language === "kn"
            ? params.language
            : opts?.locale === "mr" || opts?.locale === "hi" || opts?.locale === "kn"
            ? opts.locale
            : "en",
      },
      ...opts,
    });
  },

  subscribeAgentEvents: (
    onEvent: (event: AgentEvent) => void,
    onError?: (err: unknown) => void,
    orderId?: string,
    opts?: { role?: string; locale?: string }
  ): (() => void) => {
    if (isMockModeEnabled() || typeof fetch === "undefined") {
      // Gentle periodic demo event update in MOCK_MODE
      const timer = setInterval(() => {
        onEvent({
          id: createIdempotencyKey(),
          orderId: orderId ?? MOCK_ORDERS[0].id,
          orderTitle: MOCK_ORDERS[0].title,
          agentName: "Order Monitor",
          stepTitle: "Checked daily progress & quality queue",
          plainExplanation:
            "Verified latest batch logs against target delivery date. Ready for supervisor review.",
          status: "completed",
          timestamp: new Date().toISOString(),
        });
      }, 12000);
      return () => clearInterval(timer);
    }

    const params = new URLSearchParams();
    if (orderId) params.set("order_id", orderId);
    const qs = params.toString();
    const baseStreamUrl = `${getApiBaseUrl()}/agents/stream${qs ? `?${qs}` : ""}`;
    const controller = new AbortController();

    let lastEventId: string | null = null;
    const seenEventIds = new Set<string>();
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let backoffMs = 1000;

    const buildHeaders = (): Headers => {
      const headers = new Headers({ Accept: "text/event-stream" });
      const token = getAuthToken();
      if (token) {
        headers.set("Authorization", `Bearer ${token}`);
      } else if (opts?.role) {
        headers.set("X-Demo-Role", opts.role);
      }
      if (opts?.locale) {
        headers.set("Accept-Language", opts.locale);
      }
      if (lastEventId) {
        headers.set("Last-Event-ID", lastEventId);
      }
      return headers;
    };

    const connectLoop = async (): Promise<void> => {
      while (!controller.signal.aborted) {
        try {
          const res = await fetch(baseStreamUrl, {
            method: "GET",
            headers: buildHeaders(),
            signal: controller.signal,
          });
          if (!res.ok || !res.body) {
            throw new ApiError(
              `Event stream failed with status ${res.status}`,
              res.status
            );
          }
          backoffMs = 1000;
          const reader = res.body.getReader();
          const decoder = new TextDecoder();
          let buffer = "";
          while (!controller.signal.aborted) {
            const { value, done } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const frames = buffer.split("\n\n");
            buffer = frames.pop() ?? "";
            for (const frame of frames) {
              let frameId: string | null = null;
              const dataLines: string[] = [];
              for (const line of frame.split("\n")) {
                if (line.startsWith("id:")) {
                  frameId = line.slice(3).trim() || null;
                } else if (line.startsWith("data:")) {
                  dataLines.push(line.slice(5).trim());
                }
              }
              if (dataLines.length === 0) continue;
              try {
                const parsed = JSON.parse(dataLines.join("\n")) as AgentEvent;
                const effectiveId = frameId || parsed.id;
                if (effectiveId) {
                  lastEventId = effectiveId;
                  if (seenEventIds.has(effectiveId)) continue;
                  seenEventIds.add(effectiveId);
                }
                onEvent(parsed);
              } catch {
                // Ignore malformed heartbeat frames
              }
            }
          }
        } catch (err) {
          if (controller.signal.aborted) return;
          if (onError) onError(err);
        }

        if (controller.signal.aborted) return;
        await new Promise<void>((resolve) => {
          reconnectTimer = setTimeout(resolve, backoffMs);
        });
        backoffMs = Math.min(8000, backoffMs * 2);
      }
    };

    void connectLoop();

    return () => {
      controller.abort();
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
      }
    };
  },

  resetDemoData: async (opts?: {
    role?: string;
    locale?: string;
    preserveAuth?: boolean;
  }): Promise<{ status: string; seededOrders: number }> => {
    await clearClientMockDemoState({ preserveAuth: opts?.preserveAuth });
    if (isMockModeEnabled()) {
      return { status: "reset", seededOrders: MOCK_ORDERS.length };
    }
    return apiRequest<{ status: string; seededOrders: number }>(
      "/api/demo/reset",
      {
        method: "POST",
        role: opts?.role,
        locale: opts?.locale,
      }
    );
  },

  getEvidence: async (opts?: {
    role?: string;
    locale?: string;
  }): Promise<Record<string, unknown>> => {
    if (isMockModeEnabled()) {
      return { generatedAt: new Date().toISOString(), mockMode: true };
    }
    return apiRequest<Record<string, unknown>>("/api/evidence", {
      method: "GET",
      ...opts,
    });
  },

  getDemoAccounts: async (): Promise<{
    demoOnly: boolean;
    mockMode: boolean;
    accounts: Array<{
      memberId: string;
      groupId: string;
      role: string;
      displayName: string;
      language: string;
      demoOnly: boolean;
    }>;
  }> => {
    const runMock = () => ({
      demoOnly: true,
      mockMode: true,
      accounts: [
        {
          memberId: "22222222-2222-4222-8222-000000000001",
          groupId: "11111111-1111-4111-8111-000000000001",
          role: "leader",
          displayName: "Group Coordinator (Demo)",
          language: "mr",
          demoOnly: true,
        },
        {
          memberId: "22222222-2222-4222-8222-000000000002",
          groupId: "11111111-1111-4111-8111-000000000001",
          role: "member",
          displayName: "SHG Member (Demo)",
          language: "mr",
          demoOnly: true,
        },
        {
          memberId: "22222222-2222-4222-8222-000000000003",
          groupId: "11111111-1111-4111-8111-000000000001",
          role: "checker",
          displayName: "Quality Checker (Demo)",
          language: "mr",
          demoOnly: true,
        },
      ],
    });
    if (isMockModeEnabled()) {
      return runMock();
    }
    try {
      return await requestWithColdStartRetry("/api/demo/accounts", { method: "GET" });
    } catch (err) {
      if (isOfflineOrTransientError(err)) {
        return runMock();
      }
      throw err;
    }
  },

  queryRag: async (
    params: {
      query: string;
      topK?: number;
      docType?: string;
      language?: "en" | "mr" | "hi" | "kn";
    },
    opts?: { role?: string; locale?: string }
  ): Promise<RagQueryResponse> => {
    if (isMockModeEnabled()) {
      return queryMockRag(params);
    }
    return apiRequest<RagQueryResponse>("/api/rag/query", {
      method: "POST",
      body: {
        query: params.query,
        topK: params.topK ?? 3,
        docType:
          params.docType && params.docType !== "all" ? params.docType : undefined,
        language: params.language,
      },
      ...opts,
    });
  },

  listRagDocuments: async (opts?: {
    role?: string;
    locale?: string;
  }): Promise<RagDocumentSummary[]> => {
    if (isMockModeEnabled()) {
      return listMockRagDocuments();
    }
    return apiRequest<RagDocumentSummary[]>("/api/rag/documents", {
      method: "GET",
      ...opts,
    });
  },

  ingestRagDocument: async (
    input: {
      docId?: string;
      title: string;
      docType: string;
      language?: "en" | "mr" | "hi" | "kn";
      content: string;
    },
    opts?: { role?: string; locale?: string }
  ): Promise<RagIngestResponse> => {
    if (isMockModeEnabled()) {
      return ingestMockRagDocument(input);
    }
    return apiRequest<RagIngestResponse>("/api/rag/ingest", {
      method: "POST",
      body: input,
      ...opts,
    });
  },

  ingestRagPdf: async (
    input: {
      file: File | Blob;
      fileName: string;
      title?: string;
      docType: string;
      language?: "en" | "mr" | "hi" | "kn";
    },
    opts?: { role?: string; locale?: string }
  ): Promise<RagIngestResponse> => {
    if (isMockModeEnabled()) {
      const fallbackText =
        typeof input.file.text === "function"
          ? await input.file.text().catch(() => "")
          : "";
      const safeContent =
        fallbackText.trim().length >= 10 && !fallbackText.startsWith("%PDF-")
          ? fallbackText.trim()
          : `${input.title || input.fileName}: Official SHG policy & buyer specification uploaded from ${input.fileName}.`;
      return ingestMockRagDocument({
        title: input.title || input.fileName,
        docType: input.docType,
        language: input.language,
        content: safeContent,
      });
    }
    const formData = new FormData();
    formData.append("file", input.file, input.fileName);
    if (input.title?.trim()) formData.append("title", input.title.trim());
    formData.append("docType", input.docType || "buyer_spec");
    formData.append("language", input.language || "en");
    return apiRequest<RagIngestResponse>("/api/rag/ingest-pdf", {
      method: "POST",
      body: formData,
      ...opts,
    });
  },

  parseVoiceIntake: async (
    input: {
      transcript: string;
      locale: string;
    },
    opts?: { role?: string; locale?: string }
  ): Promise<VoiceIntakeResponse> => {
    const langCode = input.locale.split("-")[0]?.trim().toLowerCase() || "en";
    if (isMockModeEnabled()) {
      const cleaned = input.transcript.trim();
      const numMatch = cleaned.match(/\b(\d+)\b/);
      const qty = numMatch ? Number(numMatch[1]) : null;
      const lower = cleaned.toLowerCase();
      const unit = /jar|बरण|डिब्ब|ಜಾರ್/.test(lower)
        ? "jars"
        : /kg|किलो|ಕೆ\.?ಜಿ|ಕಿಲೋ/.test(lower)
        ? "kg"
        : /bag|थैल|पिशव|ಬ್ಯಾಗ್|ಚೀಲ/.test(lower)
        ? "bags"
        : /packet|पाकीट|ಪ್ಯಾಕೆಟ್/.test(lower)
        ? "packets"
        : "pieces";
      const hasDoneCue = /\b(completed|finished|stitched|packed|rolled)\b|शिवल्या|लाटले|भरल्या|सिले|ಹೊಲಿದ|ಪ್ಯಾಕ್ ಮಾಡಿದ|ಲಟ್ಟಿಸಿದ|ತುಂಬಿದ|ಪೂರ್ಣಗೊಳಿಸಿದ/.test(lower);
      const hasOrderCue = /\b(new order|create order|order|need \d+|want \d+|in \d+ days)\b|ऑर्डर|हवे|पाहिजे|चाहिए|ಆರ್ಡರ್|ಬೇಕು/.test(lower);
      const intent = hasOrderCue && !hasDoneCue ? "create_order" : qty !== null ? "work_log" : "general_query";
      return {
        transcript: cleaned,
        locale: langCode,
        intent,
        extracted: {
          rawLength: cleaned.length,
          taskName: unit === "bags" ? "cotton_bag_stitching" : unit === "jars" ? "pickle_packaging" : "custom_order",
          quantityDone: qty,
          unit,
          needsClarification: qty === null,
          injectionDetected: false,
          source: "mock",
          sourceType: "text",
          ...(intent === "create_order"
            ? {
                orderTitle: cleaned.slice(0, 80) || "SHG Bulk Order",
                quantity: qty,
                buyerName: null,
              }
            : {}),
        },
      };
    }
    return apiRequest<VoiceIntakeResponse>("/api/voice/intake", {
      method: "POST",
      body: input,
      role: opts?.role,
      locale: opts?.locale ?? input.locale,
    });
  },

  transcribeVoiceAudio: async (
    input: {
      blob: Blob;
      mimeType: string;
      locale: string;
    },
    opts?: { role?: string; locale?: string }
  ): Promise<VoiceAudioIntakeResponse> => {
    const langCode = input.locale.split("-")[0]?.trim().toLowerCase() || "en";
    if (isMockModeEnabled()) {
      const phrases: Record<string, Array<{ text: string; taskName: string; qty: number; unit: string }>> = {
        mr: [
          { text: "आज मी 15 कापडी पिशव्या शिवल्या", taskName: "cotton_bag_stitching", qty: 15, unit: "bags" },
          { text: "आज 40 पापड लाटले", taskName: "papad_rolling", qty: 40, unit: "pieces" },
          { text: "आज 12 लोणच्याच्या बरण्या भरल्या", taskName: "pickle_packaging", qty: 12, unit: "jars" },
        ],
        hi: [
          { text: "आज मैंने 15 कपड़े के थैले सिले", taskName: "cotton_bag_stitching", qty: 15, unit: "bags" },
          { text: "आज 40 पापड़ बेले", taskName: "papad_rolling", qty: 40, unit: "pieces" },
          { text: "आज 12 अचार के डिब्बे पैक किए", taskName: "pickle_packaging", qty: 12, unit: "jars" },
        ],
        kn: [
          { text: "ಇಂದು ನಾನು 15 ಹತ್ತಿ ಬ್ಯಾಗ್‌ಗಳನ್ನು ಹೊಲಿದಿದ್ದೇನೆ", taskName: "cotton_bag_stitching", qty: 15, unit: "bags" },
          { text: "ಇಂದು 40 ಹಪ್ಪಳಗಳನ್ನು ಲಟ್ಟಿಸಿದ್ದೇನೆ", taskName: "papad_rolling", qty: 40, unit: "pieces" },
          { text: "ಇಂದು 12 ಉಪ್ಪಿನಕಾಯಿ ಜಾರ್‌ಗಳನ್ನು ಪ್ಯಾಕ್ ಮಾಡಿದ್ದೇನೆ", taskName: "pickle_packaging", qty: 12, unit: "jars" },
        ],
        en: [
          { text: "Completed 15 cotton bags today", taskName: "cotton_bag_stitching", qty: 15, unit: "bags" },
          { text: "Rolled 40 papads today", taskName: "papad_rolling", qty: 40, unit: "pieces" },
          { text: "Packed 12 pickle jars today", taskName: "pickle_packaging", qty: 12, unit: "jars" },
        ],
      };
      const bucket = phrases[langCode] ?? phrases.en;
      const pick = bucket[input.blob.size % bucket.length];
      return {
        transcript: pick.text,
        locale: langCode,
        intent: "work_log",
        extracted: {
          audioBytes: input.blob.size,
          mimeType: input.mimeType,
          taskName: pick.taskName,
          quantityDone: pick.qty,
          unit: pick.unit,
          needsClarification: false,
          injectionDetected: false,
          source: "audio_mock",
          sourceType: "audio",
        },
      };
    }

    const formData = new FormData();
    formData.append("file", input.blob, "worklog-audio.webm");
    formData.append("mimeType", input.mimeType || "audio/webm");
    formData.append("locale", input.locale || "en-IN");
    return apiRequest<VoiceAudioIntakeResponse>("/api/voice/intake-audio", {
      method: "POST",
      body: formData,
      role: opts?.role,
      locale: opts?.locale ?? input.locale,
      timeoutMs: 25000,
    });
  },

  translateTexts: async (
    texts: string[],
    targetLocale: "en" | "mr" | "hi" | "kn"
  ): Promise<Record<string, string>> => {
    if (isMockModeEnabled() || targetLocale === "en" || texts.length === 0) {
      return Object.fromEntries(texts.map((t) => [t, t]));
    }
    try {
      const res = await apiRequest<{ translations: Record<string, string> }>(
        "/api/translate",
        {
          method: "POST",
          body: {
            texts,
            target_locale: targetLocale,
          },
          timeoutMs: 8000,
        }
      );
      return res?.translations ?? {};
    } catch {
      return {};
    }
  },

  createAuthSession: async (input: {
    role: string;
    memberId?: string;
    mobileNumber?: string;
  }): Promise<AuthSessionResponse> => {
    const normalizedMobile = normalizeIndianMobile(input.mobileNumber);
    if (!isValidOptionalIndianMobile(input.mobileNumber)) {
      throw new ApiError(
        "Please enter a valid 10-digit Indian mobile number (or leave it blank).",
        400
      );
    }
    const runMock = (): AuthSessionResponse => {
      const roleKey =
        input.role === "quality_checker" || input.role === "checker"
          ? "checker"
          : input.role === "member"
          ? "member"
          : "leader";
      const memberId =
        input.memberId ||
        (roleKey === "leader"
          ? "22222222-2222-4222-8222-000000000001"
          : roleKey === "member"
          ? "22222222-2222-4222-8222-000000000002"
          : "22222222-2222-4222-8222-000000000003");
      const mockToken = `demo.${btoa(
        JSON.stringify({ sub: memberId, group_id: "11111111-1111-4111-8111-000000000001", role: roleKey })
      )}.demo`;
      setAuthToken(mockToken);
      return {
        accessToken: mockToken,
        tokenType: "bearer",
        expiresIn: 86400,
        memberId,
        groupId: "11111111-1111-4111-8111-000000000001",
        role: roleKey,
        displayName:
          roleKey === "leader"
            ? "Group Coordinator (Demo)"
            : roleKey === "member"
            ? "SHG Member (Demo)"
            : "Quality Checker (Demo)",
        profileCompleted: true,
      };
    };
    if (isMockModeEnabled()) {
      return runMock();
    }
    try {
      const baseUrl = getApiUrl();
      const isBlankDemo = !normalizedMobile;
      const isRemoteColdBlankDemo =
        isBlankDemo && !isLocalApiHost(baseUrl) && !isBackendWarm();

      if (isRemoteColdBlankDemo && warmUpInFlightPromise) {
        // Give an in-flight warm-up up to 4.5s to finish so 1-click Demo Login never hangs for 15-45s
        await Promise.race([warmUpInFlightPromise, sleepWithAbort(4_500)]);
      }

      const sessionTimeoutMs =
        isRemoteColdBlankDemo && !isBackendWarm() ? 5_000 : 25_000;

      const res = await apiRequest<AuthSessionResponse>("/api/auth/session", {
        method: "POST",
        timeoutMs: sessionTimeoutMs,
        body: {
          ...input,
          mobileNumber: normalizedMobile || undefined,
        },
      });
      setClientDemoSessionMode(false);
      setAuthToken(res.accessToken);
      return res;
    } catch (err) {
      // Allow 1-click demo login (blank mobile) cleanly even when backend is offline or running with MOCK_MODE=false
      const isBlankDemoRequest = !normalizedMobile;
      const isDisabledDemoOnLiveServer =
        err instanceof ApiError && err.status === 403;
      if (isOfflineOrTransientError(err) || (isBlankDemoRequest && isDisabledDemoOnLiveServer)) {
        setClientDemoSessionMode(true);
        return runMock();
      }
      throw err;
    }
  },

  sendLoginOtp: async (input: {
    mobileNumber: string;
    role: string;
    memberId?: string;
  }): Promise<OtpSendResponse> => {
    const normalized = normalizeIndianMobile(input.mobileNumber);
    if (!isValidIndianMobile10(normalized)) {
      throw new ApiError(
        "Please enter a valid 10-digit Indian mobile number (e.g. 9823011223).",
        400
      );
    }

    if (isMockModeEnabled()) {
      const challengeId = createIdempotencyKey();
      const otpCode = "123456";
      if (typeof window !== "undefined") {
        try {
          window.sessionStorage.setItem(
            `unnati_otp_${challengeId}`,
            JSON.stringify({
              mobile: normalized,
              otp: otpCode,
              role: input.role,
              memberId: input.memberId,
              expiresAt: Date.now() + 5 * 60 * 1000,
            })
          );
        } catch {
          // Ignore storage restrictions
        }
      }
      return {
        challengeId,
        maskedMobile: `+91******${normalized.slice(-4)}`,
        provider: "mock",
        expiresInSeconds: 300,
        cooldownSeconds: 30,
        devOtp: otpCode,
      };
    }

    try {
      return await requestWithColdStartRetry<OtpSendResponse>("/api/auth/otp/send", {
        method: "POST",
        body: {
          mobileNumber: normalized,
          role: input.role,
          memberId: input.memberId,
        },
      });
    } catch (err) {
      if (isOfflineOrTransientError(err)) {
        throw new ApiError(
          `Cannot reach backend server at ${getApiUrl()}. Start uvicorn for live SMS OTP, or leave the mobile number blank for 1-click Demo Login.`,
          0
        );
      }
      throw err;
    }
  },

  verifyLoginOtp: async (input: {
    challengeId: string;
    mobileNumber: string;
    otp: string;
    role?: string;
    memberId?: string;
  }): Promise<AuthSessionResponse> => {
    const normalizedMobile = normalizeIndianMobile(input.mobileNumber);
    const cleanOtp = input.otp.replace(/\D/g, "");
    if (cleanOtp.length !== 6) {
      throw new ApiError("Please enter the 6-digit OTP.", 400);
    }

    if (isMockModeEnabled()) {
      let storedRole = input.role ?? "leader";
      let storedMemberId = input.memberId;
      let expectedOtp = "123456";
      if (typeof window !== "undefined") {
        try {
          const raw = window.sessionStorage.getItem(`unnati_otp_${input.challengeId}`);
          if (raw) {
            const parsed = JSON.parse(raw) as {
              otp: string;
              role: string;
              memberId?: string;
              expiresAt: number;
            };
            if (Date.now() > parsed.expiresAt) {
              throw new ApiError("OTP has expired. Please request a new OTP.", 400);
            }
            expectedOtp = parsed.otp;
            storedRole = parsed.role || storedRole;
            storedMemberId = parsed.memberId ?? storedMemberId;
          }
        } catch (err) {
          if (err instanceof ApiError) throw err;
        }
      }
      if (cleanOtp !== expectedOtp) {
        throw new ApiError("Invalid OTP code. Please try again.", 400);
      }
      if (typeof window !== "undefined") {
        try {
          window.sessionStorage.removeItem(`unnati_otp_${input.challengeId}`);
        } catch {
          // Ignore
        }
      }
      return apiClient.createAuthSession({
        role: storedRole,
        memberId: storedMemberId,
        mobileNumber: normalizedMobile,
      });
    }

    try {
      const res = await requestWithColdStartRetry<AuthSessionResponse>("/api/auth/otp/verify", {
        method: "POST",
        body: {
          challengeId: input.challengeId,
          mobileNumber: normalizedMobile,
          otp: cleanOtp,
        },
      });
      setClientDemoSessionMode(false);
      setAuthToken(res.accessToken);
      return res;
    } catch (err) {
      if (isOfflineOrTransientError(err)) {
        throw new ApiError(
          `Cannot reach backend server at ${getApiUrl()}. Start uvicorn to verify SMS OTP, or leave the mobile number blank for 1-click Demo Login.`,
          0
        );
      }
      throw err;
    }
  },

  getBuyerPaymentLink: async (
    orderId: string,
    opts?: { role?: string; locale?: string }
  ): Promise<BuyerPaymentLinkResponse> => {
    if (isMockModeEnabled()) {
      return {
        orderId,
        token: "",
        path: `/buyer/${orderId}`,
      };
    }
    return apiRequest<BuyerPaymentLinkResponse>(
      `/api/orders/${orderId}/buyer-link`,
      { method: "GET", ...opts }
    );
  },

  getBuyerOrderMilestone: async (
    orderId: string,
    opts?: { locale?: string; token?: string }
  ): Promise<BuyerMilestoneResponse> => {
    if (isMockModeEnabled()) {
      const paidMap = readMockBuyerPayments();
      const order = getAllMockOrdersHydrated().find((o) => o.id === orderId);
      if (!order) {
        throw new ApiError("Order not found.", 404);
      }
      const stored = paidMap[order.id];
      const readiness = computeMockOrderReadiness(order.id);
      const orderTotal = Number(order.totalAmount) || 0;
      const installments = stored?.installments?.length
        ? stored.installments
        : stored
        ? [
            {
              id: `pay-${order.id}`,
              paymentRef: stored.paymentRef,
              payerName: stored.payerName,
              paidAmount: stored.paidAmount,
              confirmedAt: stored.confirmedAt,
            },
          ]
        : order.buyerPaid
        ? [
            {
              id: `pay-seed-${order.id}`,
              paymentRef: "UTR-VERIFIED-042",
              payerName: order.buyerName,
              paidAmount: order.totalAmount,
              confirmedAt: order.updatedAt,
            },
          ]
        : [];
      const totalPaidNum = installments.reduce(
        (sum, p) => sum + (Number(p.paidAmount) || 0),
        0
      );
      const remainingNum = Math.max(0, orderTotal - totalPaidNum);
      const isPaid = Boolean(order.buyerPaid || (orderTotal > 0 && totalPaidNum >= orderTotal - 0.005));
      const payStatus: "unpaid" | "partial" | "paid" = isPaid
        ? "paid"
        : totalPaidNum > 0
        ? "partial"
        : "unpaid";
      const latest = installments[installments.length - 1] ?? null;
      return {
        order,
        readiness,
        qualityPassed: order.qualityPassed,
        buyerPaid: isPaid,
        quorumApproved: order.quorumApproved,
        paymentStatus: payStatus,
        totalPaidAmount: totalPaidNum.toFixed(2),
        remainingBalance: remainingNum.toFixed(2),
        paymentRef: latest?.paymentRef ?? null,
        payerName: latest?.payerName ?? null,
        paidAmount: latest?.paidAmount ?? null,
        paymentConfirmedAt: latest?.confirmedAt ?? null,
        payments: installments,
      };
    }
    const query = opts?.token ? `?token=${encodeURIComponent(opts.token)}` : "";
    return apiRequest<BuyerMilestoneResponse>(
      `/api/buyer/orders/${orderId}${query}`,
      {
        method: "GET",
        locale: opts?.locale,
      }
    );
  },

  confirmBuyerPayment: async (
    orderId: string,
    input: BuyerPaymentConfirmInput,
    opts?: { idempotencyKey?: string; locale?: string; token?: string }
  ): Promise<BuyerMilestoneResponse> => {
    const cleanRef = (input.paymentRef ?? "").trim();
    const idempotencyKey =
      opts?.idempotencyKey ??
      buildIdempotencyKey("buyer_payment", orderId, {
        paymentRef: cleanRef,
        paidAmount: input.paidAmount ?? "",
      });
    const mockTarget = isMockModeEnabled()
      ? getAllMockOrdersHydrated().find((o) => o.id === orderId)
      : undefined;
    if (isMockModeEnabled() && !mockTarget) {
      throw new ApiError("Order not found.", 404);
    }
    if (
      cleanRef.length < 4 ||
      !/^[A-Za-z0-9][A-Za-z0-9._:/-]{3,119}$/.test(cleanRef) ||
      (cleanRef.match(/\d/g)?.length ?? 0) < 2
    ) {
      throw new ApiError(
        "Please enter a valid UTR / bank reference (min 4 chars with at least 2 digits).",
        400
      );
    }
    if (input.paidAmount !== undefined && input.paidAmount.trim() !== "") {
      const parsedAmount = Number(input.paidAmount);
      if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
        throw new ApiError("Paid amount must be a valid positive INR value.", 400);
      }
    }
    if (mockTarget) {
      const target = mockTarget;
      const map = readMockBuyerPayments();
      const prevEntry = map[target.id];
      const existingInstallments = prevEntry?.installments?.length
        ? [...prevEntry.installments]
        : prevEntry
        ? [
            {
              id: `pay-${target.id}-0`,
              paymentRef: prevEntry.paymentRef,
              payerName: prevEntry.payerName,
              paidAmount: prevEntry.paidAmount,
              confirmedAt: prevEntry.confirmedAt,
            },
          ]
        : [];
      const orderTotal = Number(target.totalAmount) || 0;
      const existingPaid = existingInstallments.reduce(
        (sum, item) => sum + (Number(item.paidAmount) || 0),
        0
      );
      if (target.buyerPaid || (prevEntry?.fullyPaid ?? false) || (orderTotal > 0 && existingPaid >= orderTotal - 0.005)) {
        throw new ApiError(
          "Buyer payment has already been confirmed for this order.",
          400
        );
      }
      if (
        existingInstallments.some(
          (item) => item.paymentRef.toLowerCase() === cleanRef.toLowerCase()
        )
      ) {
        throw new ApiError(
          `Payment reference '${cleanRef}' has already been recorded for this order.`,
          400
        );
      }
      const remainingDue = Math.max(0, orderTotal - existingPaid);
      const installmentAmt =
        input.paidAmount && input.paidAmount.trim()
          ? Number(input.paidAmount)
          : remainingDue;
      if (installmentAmt > remainingDue + 0.005) {
        throw new ApiError(
          `Payment amount (₹${installmentAmt.toFixed(2)}) exceeds remaining balance (₹${remainingDue.toFixed(2)}).`,
          400
        );
      }
      const now = new Date().toISOString();
      const payer = input.payerName?.trim() || target.buyerName;
      const newInstallment = {
        id: `pay-${Date.now()}`,
        paymentRef: cleanRef,
        payerName: payer,
        paidAmount: installmentAmt.toFixed(2),
        notes: input.notes?.trim() || null,
        confirmedAt: now,
      };
      const allInstallments = [...existingInstallments, newInstallment];
      const newTotalPaid = existingPaid + installmentAmt;
      const fullyPaid = newTotalPaid >= orderTotal - 0.005;
      map[target.id] = {
        paymentRef: cleanRef,
        payerName: payer,
        paidAmount: newTotalPaid.toFixed(2),
        confirmedAt: now,
        fullyPaid,
        installments: allInstallments,
      };
      writeMockBuyerPayments(map);
      return apiClient.getBuyerOrderMilestone(target.id, opts);
    }
    const buyerToken = opts?.token || input.paymentToken;
    const query = buyerToken ? `?token=${encodeURIComponent(buyerToken)}` : "";
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      await enqueueOfflineItem({
        actionType: "buyer_payment",
        endpoint: `/api/buyer/orders/${orderId}/confirm-payment${query}`,
        method: "POST",
        payload: { orderId, ...input, paymentToken: buyerToken },
        idempotencyKey,
      });
      throw new ApiError(
        "Saved offline. Buyer payment confirmation will sync automatically when back online.",
        0
      );
    }
    return apiRequest<BuyerMilestoneResponse>(
      `/api/buyer/orders/${orderId}/confirm-payment${query}`,
      {
        method: "POST",
        body: { ...input, paymentToken: buyerToken },
        idempotencyKey,
        locale: opts?.locale,
      }
    );
  },

  listOrderMaterials: async (
    orderId: string,
    opts?: { role?: string; locale?: string }
  ): Promise<MaterialStockItem[]> => {
    if (isMockModeEnabled()) {
      const all = readStoredMaterialStock();
      return all[orderId] ?? [];
    }
    return apiRequest<MaterialStockItem[]>(`/api/orders/${orderId}/materials`, {
      method: "GET",
      ...opts,
    });
  },

  addOrderMaterial: async (
    orderId: string,
    input: MaterialStockInput,
    opts?: { idempotencyKey?: string; role?: string; locale?: string }
  ): Promise<MaterialStockItem> => {
    const idempotencyKey =
      opts?.idempotencyKey ?? buildIdempotencyKey("material_stock", orderId, input);
    if (isMockModeEnabled()) {
      return addLocalMaterialLot(orderId, input);
    }
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      await enqueueOfflineItem({
        actionType: "material_stock",
        endpoint: `/api/orders/${orderId}/materials`,
        method: "POST",
        payload: { orderId, ...input },
        idempotencyKey,
      });
      return addLocalMaterialLot(orderId, input);
    }
    return apiRequest<MaterialStockItem>(`/api/orders/${orderId}/materials`, {
      method: "POST",
      body: input,
      idempotencyKey,
      ...opts,
    });
  },

  updateOrderMaterial: async (
    orderId: string,
    materialId: string,
    patch: { purchasedQty?: number; consumedQty?: number },
    opts?: { idempotencyKey?: string; role?: string; locale?: string }
  ): Promise<MaterialStockItem | null> => {
    const idempotencyKey =
      opts?.idempotencyKey ??
      buildIdempotencyKey("material_stock", `${orderId}:${materialId}`, patch);
    if (isMockModeEnabled()) {
      return updateLocalMaterialLot(orderId, materialId, patch);
    }
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      await enqueueOfflineItem({
        actionType: "material_stock",
        endpoint: `/api/materials/${materialId}`,
        method: "PATCH",
        payload: { orderId, materialId, ...patch },
        idempotencyKey,
      });
      return updateLocalMaterialLot(orderId, materialId, patch);
    }
    return apiRequest<MaterialStockItem>(`/api/materials/${materialId}`, {
      method: "PATCH",
      body: patch,
      idempotencyKey,
      ...opts,
    });
  },

  registerGroup: async (
    input: GroupRegisterPayload
  ): Promise<GroupRegisterResponse> => {
    if (isMockModeEnabled()) {
      const gid = createIdempotencyKey();
      const now = new Date().toISOString();
      const leader = appendMockMember({
        name: input.leaderName,
        role: "leader",
        mobileNumber: input.leaderMobile,
        skills: ["coordination", "costing"],
        availableCapacity: 40,
        language: input.primaryLanguage,
      });
      const session = await apiClient.createAuthSession({
        role: "leader",
        memberId: leader.id,
        mobileNumber: input.leaderMobile,
      });
      return {
        group: {
          id: gid,
          name: input.groupName.trim(),
          primaryLanguage: input.primaryLanguage,
          createdAt: now,
          leaderMemberId: leader.id,
          accessToken: session.accessToken,
        },
        leader,
        session,
      };
    }
    const res = await apiRequest<GroupRegisterResponse>("/api/auth/register-group", {
      method: "POST",
      body: input,
    });
    setAuthToken(res.session.accessToken);
    return res;
  },

  getGroupInvites: async (
    groupId: string,
    opts?: { role?: string; locale?: string }
  ): Promise<GroupInvitesResponse> => {
    const runMock = (): GroupInvitesResponse => {
      const groupMap = readMockGroupInvitesMap();
      const groupState = groupMap[groupId] ?? {
        groupId,
        groupName: "Savitribai Mahila Bachat Gat",
        qcCode: "UNNATI-QC-482",
        memCode: "UNNATI-MEM-482",
        createdAt: "2026-11-20T08:05:00Z",
      };
      const joined = readStoredMockList<GroupMemberSummary>(MOCK_JOINED_MEMBERS_KEY).filter(
        (m) => m.groupId === groupId
      );
      const keypad = readStoredMockList<KeypadMember>(MOCK_KEYPAD_MEMBERS_KEY).filter(
        (k) => k.groupId === groupId
      );
      const defaultDemoMembers: GroupMemberSummary[] =
        groupId === "11111111-1111-4111-8111-000000000001"
          ? [
              {
                id: "22222222-2222-4222-8222-000000000001",
                groupId,
                name: "Sunita Deshmukh (Leader)",
                role: "leader",
                skills: ["costing", "coordination"],
                availableCapacity: 30,
                currentAssignedLoad: 10,
                remainingCapacity: 20,
                isAvailable: true,
                language: "mr",
                consentRecorded: true,
                createdAt: "2026-11-20T08:05:00Z",
              },
              {
                id: "22222222-2222-4222-8222-000000000002",
                groupId,
                name: "Member A (Demo)",
                role: "member",
                skills: ["stitching", "packaging"],
                availableCapacity: 30,
                currentAssignedLoad: 15,
                remainingCapacity: 15,
                isAvailable: true,
                language: "mr",
                consentRecorded: true,
                createdAt: "2026-11-20T08:05:00Z",
              },
              {
                id: "22222222-2222-4222-8222-000000000003",
                groupId,
                name: "Meena Kulkarni (Checker)",
                role: "checker",
                skills: ["quality_check"],
                availableCapacity: 30,
                currentAssignedLoad: 0,
                remainingCapacity: 30,
                isAvailable: true,
                language: "mr",
                consentRecorded: true,
                createdAt: "2026-11-20T08:05:00Z",
              },
            ]
          : [];
      const seenIds = new Set<string>();
      const mergedMembers = [...defaultDemoMembers, ...joined].filter((m) => {
        if (seenIds.has(m.id)) return false;
        seenIds.add(m.id);
        return true;
      });
      return {
        groupId,
        groupName: groupState.groupName,
        inviteCodes: {
          quality_checker: groupState.qcCode,
          member: groupState.memCode,
        },
        codes: [
          {
            code: groupState.qcCode,
            groupId,
            role: "quality_checker",
            createdAt: groupState.createdAt,
          },
          {
            code: groupState.memCode,
            groupId,
            role: "member",
            createdAt: groupState.createdAt,
          },
        ],
        members: mergedMembers,
        keypadMembers: keypad,
      };
    };

    if (isMockModeEnabled()) {
      return runMock();
    }
    try {
      return await apiRequest<GroupInvitesResponse>(`/api/groups/${groupId}/invites`, {
        method: "GET",
        ...opts,
      });
    } catch (err) {
      if (isOfflineOrTransientError(err)) {
        return runMock();
      }
      throw err;
    }
  },

  createShgGroup: async (
    input: CreateShgGroupRequest
  ): Promise<CreateShgGroupResponse> => {
    const cleanGroup = input.group_name.trim();
    const cleanLeader = input.leader_name.trim();
    const digits = input.phone.replace(/\D/g, "");
    const tenDigit =
      digits.length === 12 && digits.startsWith("91")
        ? digits.slice(2)
        : digits.length === 11 && digits.startsWith("0")
        ? digits.slice(1)
        : digits;

    if (!cleanGroup) {
      throw new ApiError("SHG group name is required.", 400);
    }
    if (!cleanLeader) {
      throw new ApiError("Leader name is required.", 400);
    }
    if (tenDigit.length !== 10 || !/^[6-9]/.test(tenDigit)) {
      throw new ApiError(
        "Please enter a valid 10-digit Indian mobile number (e.g. 9823011223).",
        400
      );
    }

    const runMock = (): CreateShgGroupResponse => {
      const groupId = createIdempotencyKey();
      const leaderId = createIdempotencyKey();
      const now = new Date().toISOString();
      const groupMap = readMockGroupInvitesMap();
      const suffix = generateDistinctMockSuffix(Object.values(groupMap));
      const qcCode = `UNNATI-QC-${suffix}`;
      const memCode = `UNNATI-MEM-${suffix}`;

      groupMap[groupId] = {
        groupId,
        groupName: cleanGroup,
        qcCode,
        memCode,
        createdAt: now,
      };
      writeMockGroupInvitesMap(groupMap);

      const existingMembers = readStoredMockList<GroupMemberSummary>(
        MOCK_JOINED_MEMBERS_KEY
      );
      existingMembers.push({
        id: leaderId,
        groupId,
        name: cleanLeader,
        role: "leader",
        skills: ["costing", "coordination"],
        availableCapacity: 30,
        currentAssignedLoad: 0,
        remainingCapacity: 30,
        isAvailable: true,
        language: input.preferred_language,
        consentRecorded: true,
        createdAt: now,
      });
      writeStoredMockList(MOCK_JOINED_MEMBERS_KEY, existingMembers);

      const mockToken = `demo.${btoa(
        JSON.stringify({ sub: leaderId, group_id: groupId, role: "leader" })
      )}.demo`;
      setAuthToken(mockToken);

      const invites = {
        quality_checker: qcCode,
        member: memCode,
      };
      const profilesMap = readMockProfilesMap();
      profilesMap[leaderId] = {
        user_id: leaderId,
        group_id: groupId,
        role: "leader",
        canonical_role: "leader",
        display_name: cleanLeader,
        phone: tenDigit,
        profile_completed: false,
        skills: [],
        daily_hours: 4.5,
        available_for_orders: true,
        upi_id: null,
        shg_name: cleanGroup,
        village_area: "",
        group_upi_id: null,
        does_production: false,
        inspection_specialties: [],
        invite_codes: invites,
        updated_at: now,
      };
      writeMockProfilesMap(profilesMap);

      return {
        group_id: groupId,
        group_name: cleanGroup,
        leader_id: leaderId,
        leader_name: cleanLeader,
        role: "leader",
        preferred_language: input.preferred_language,
        phone: tenDigit,
        profile_completed: false,
        invites,
        inviteCodes: invites,
        codes: [
          { code: qcCode, groupId, role: "quality_checker", createdAt: now },
          { code: memCode, groupId, role: "member", createdAt: now },
        ],
        accessToken: mockToken,
        tokenType: "bearer",
        expiresIn: 86400,
        createdAt: now,
      };
    };

    if (isMockModeEnabled()) {
      return runMock();
    }

    try {
      const res = await requestWithColdStartRetry<CreateShgGroupResponse>("/api/groups/create", {
        method: "POST",
        body: {
          group_name: cleanGroup,
          leader_name: cleanLeader,
          phone: tenDigit,
          preferred_language: input.preferred_language,
        },
      });
      setAuthToken(res.accessToken);
      return res;
    } catch (err) {
      if (isOfflineOrTransientError(err)) {
        return runMock();
      }
      throw err;
    }
  },

  rotateGroupInvites: async (
    groupId: string,
    opts?: { role?: string; locale?: string }
  ): Promise<GroupInvitesResponse> => {
    const runMock = () => {
      const groupMap = readMockGroupInvitesMap();
      const current = groupMap[groupId] ?? {
        groupId,
        groupName: "Savitribai Mahila Bachat Gat",
        qcCode: "UNNATI-QC-482",
        memCode: "UNNATI-MEM-482",
        createdAt: "2026-11-20T08:05:00Z",
      };
      const excluded = new Set<string>([current.qcCode, current.memCode]);
      const suffix = generateDistinctMockSuffix(Object.values(groupMap), excluded);
      const now = new Date().toISOString();
      groupMap[groupId] = {
        ...current,
        qcCode: `UNNATI-QC-${suffix}`,
        memCode: `UNNATI-MEM-${suffix}`,
        createdAt: now,
      };
      writeMockGroupInvitesMap(groupMap);
      return apiClient.getGroupInvites(groupId, opts);
    };
    if (isMockModeEnabled()) {
      return runMock();
    }
    try {
      return await apiRequest<GroupInvitesResponse>(
        `/api/groups/${groupId}/invites/rotate`,
        {
          method: "POST",
          ...opts,
        }
      );
    } catch (err) {
      if (isOfflineOrTransientError(err)) {
        return runMock();
      }
      throw err;
    }
  },

  joinWithInvite: async (input: JoinInviteRequest): Promise<JoinInviteResponse> => {
    const cleanCode = input.invite_code.trim().toUpperCase();
    const cleanName = input.member_name.trim();
    const digits = input.phone.replace(/\D/g, "");
    const tenDigit =
      digits.length === 12 && digits.startsWith("91")
        ? digits.slice(2)
        : digits.length === 11 && digits.startsWith("0")
        ? digits.slice(1)
        : digits;

    if (!cleanCode) {
      throw new ApiError("Invite code is required.", 400);
    }
    if (!cleanName) {
      throw new ApiError("Member name is required.", 400);
    }
    if (tenDigit.length !== 10 || !/^[6-9]/.test(tenDigit)) {
      throw new ApiError(
        "Please enter a valid 10-digit Indian mobile number (e.g. 9823011223).",
        400
      );
    }

    const runMock = (): JoinInviteResponse => {
      const groupMap = readMockGroupInvitesMap();
      let match:
        | { groupId: string; groupName: string; role: "quality_checker" | "member" }
        | undefined;
      for (const state of Object.values(groupMap)) {
        if (state.qcCode.toUpperCase() === cleanCode) {
          match = {
            groupId: state.groupId,
            groupName: state.groupName,
            role: "quality_checker",
          };
          break;
        }
        if (state.memCode.toUpperCase() === cleanCode) {
          match = {
            groupId: state.groupId,
            groupName: state.groupName,
            role: "member",
          };
          break;
        }
      }
      if (!match) {
        throw new ApiError(
          "Invalid invite code. Ask your SHG Leader for the current active code.",
          400
        );
      }
      const canonicalRole = match.role === "quality_checker" ? "checker" : "member";
      if (input.expected_role) {
        const expectedCanonical =
          input.expected_role === "quality_checker" ||
          input.expected_role === "checker"
            ? "checker"
            : "member";
        if (expectedCanonical !== canonicalRole) {
          throw new ApiError(
            canonicalRole === "checker"
              ? "This invite code is for a Quality Checker. Please switch your role to Quality Checker or enter a Member invite code."
              : "This invite code is for an SHG Member. Please switch your role to Member or enter a Quality Checker invite code.",
            400
          );
        }
      }
      const memberId = createIdempotencyKey();
      const now = new Date().toISOString();
      const existing = readStoredMockList<GroupMemberSummary>(
        MOCK_JOINED_MEMBERS_KEY
      ).filter((m) => m.name.toLowerCase() !== cleanName.toLowerCase());
      existing.push({
        id: memberId,
        groupId: match.groupId,
        name: cleanName,
        role: canonicalRole,
        skills:
          canonicalRole === "checker" ? ["quality_check"] : ["stitching", "packaging"],
        availableCapacity: 30,
        currentAssignedLoad: 0,
        remainingCapacity: 30,
        isAvailable: true,
        language: input.preferred_language,
        consentRecorded: true,
        createdAt: now,
      });
      writeStoredMockList(MOCK_JOINED_MEMBERS_KEY, existing);

      const mockToken = `demo.${btoa(
        JSON.stringify({ sub: memberId, group_id: match.groupId, role: canonicalRole })
      )}.demo`;
      setAuthToken(mockToken);

      const profilesMap = readMockProfilesMap();
      profilesMap[memberId] = {
        user_id: memberId,
        group_id: match.groupId,
        role: match.role,
        canonical_role: canonicalRole,
        display_name: cleanName,
        phone: tenDigit,
        profile_completed: false,
        skills: [],
        daily_hours: 4.5,
        available_for_orders: true,
        upi_id: null,
        shg_name: match.groupName,
        village_area: "",
        group_upi_id: null,
        does_production: canonicalRole === "member",
        inspection_specialties: [],
        invite_codes: {},
        updated_at: now,
      };
      writeMockProfilesMap(profilesMap);

      return {
        group_id: match.groupId,
        group_name: match.groupName,
        member_id: memberId,
        member_name: cleanName,
        role: match.role,
        canonical_role: canonicalRole,
        preferred_language: input.preferred_language,
        phone: tenDigit,
        profile_completed: false,
        accessToken: mockToken,
        tokenType: "bearer",
        expiresIn: 86400,
      };
    };

    if (isMockModeEnabled()) {
      return runMock();
    }

    try {
      const res = await requestWithColdStartRetry<JoinInviteResponse>("/api/auth/join-invite", {
        method: "POST",
        body: {
          invite_code: cleanCode,
          member_name: cleanName,
          phone: tenDigit,
          preferred_language: input.preferred_language,
          ...(input.expected_role ? { expected_role: input.expected_role } : {}),
        },
      });
      setAuthToken(res.accessToken);
      return res;
    } catch (err) {
      if (isOfflineOrTransientError(err)) {
        return runMock();
      }
      throw err;
    }
  },

  addKeypadMember: async (
    groupId: string,
    input: CreateKeypadMemberInput,
    opts?: { role?: string; locale?: string }
  ): Promise<KeypadMember> => {
    const cleanName = input.member_name.trim();
    const digits = input.phone.replace(/\D/g, "");
    const tenDigit =
      digits.length === 12 && digits.startsWith("91")
        ? digits.slice(2)
        : digits.length === 11 && digits.startsWith("0")
        ? digits.slice(1)
        : digits;

    if (!cleanName) {
      throw new ApiError("Member name is required.", 400);
    }
    if (tenDigit.length !== 10 || !/^[6-9]/.test(tenDigit)) {
      throw new ApiError(
        "Please enter a valid 10-digit Indian mobile number (e.g. 9823011223).",
        400
      );
    }

    if (isMockModeEnabled()) {
      const now = new Date().toISOString();
      const record: KeypadMember = {
        id: createIdempotencyKey(),
        groupId,
        memberName: cleanName,
        phone: tenDigit,
        phoneE164: `+91${tenDigit}`,
        preferredLanguage: input.preferred_language,
        createdAt: now,
      };
      const existing = readStoredMockList<KeypadMember>(
        MOCK_KEYPAD_MEMBERS_KEY
      ).filter((m) => m.phone !== tenDigit);
      writeStoredMockList(MOCK_KEYPAD_MEMBERS_KEY, [record, ...existing]);
      return record;
    }

    return apiRequest<KeypadMember>(`/api/groups/${groupId}/keypad-members`, {
      method: "POST",
      body: {
        member_name: cleanName,
        phone: tenDigit,
        preferred_language: input.preferred_language,
      },
      ...opts,
    });
  },

  getMyProfile: async (opts?: {
    role?: string;
    locale?: string;
  }): Promise<ProfileMeResponse> => {
    const runMock = (): ProfileMeResponse => {
      const { userId, groupId, canonicalRole } = resolveMockSessionUser(opts?.role);
      const profilesMap = readMockProfilesMap();
      const groupMap = readMockGroupInvitesMap();
      const grpState = groupMap[groupId];
      const existing = profilesMap[userId];
      if (existing) {
        return {
          ...existing,
          shg_name: grpState?.groupName ?? existing.shg_name,
          invite_codes:
            existing.canonical_role === "leader" && grpState
              ? {
                  quality_checker: grpState.qcCode,
                  member: grpState.memCode,
                }
              : existing.invite_codes,
        };
      }
      const fallbackRole =
        canonicalRole === "checker"
          ? "quality_checker"
          : canonicalRole === "leader"
          ? "leader"
          : "member";
      return {
        user_id: userId,
        group_id: groupId,
        role: fallbackRole,
        canonical_role: canonicalRole,
        display_name:
          canonicalRole === "leader"
            ? "Group Coordinator (Demo)"
            : canonicalRole === "checker"
            ? "Quality Checker (Demo)"
            : "SHG Member (Demo)",
        phone: null,
        profile_completed: true,
        skills: [],
        daily_hours: 4.5,
        available_for_orders: true,
        upi_id: null,
        shg_name: grpState?.groupName ?? "Demo Enterprise Collective A",
        village_area: "",
        group_upi_id: "unnati.shg@upi",
        does_production: canonicalRole === "member",
        inspection_specialties: [],
        invite_codes:
          canonicalRole === "leader" && grpState
            ? {
                quality_checker: grpState.qcCode,
                member: grpState.memCode,
              }
            : {},
        updated_at: new Date().toISOString(),
      };
    };

    if (isMockModeEnabled()) {
      return runMock();
    }
    const dedupeKey = `${getApiUrl()}::${getAuthToken() ?? ""}::${opts?.role ?? ""}::${opts?.locale ?? ""}`;
    const existingInFlight = inFlightProfileRequests.get(dedupeKey);
    if (existingInFlight) {
      return existingInFlight;
    }

    const requestPromise = (async () => {
      try {
        return await requestWithColdStartRetry<ProfileMeResponse>("/api/profile/me", {
          method: "GET",
          ...opts,
        });
      } catch (err) {
        if (isOfflineOrTransientError(err)) {
          return runMock();
        }
        throw err;
      }
    })().finally(() => {
      inFlightProfileRequests.delete(dedupeKey);
    });

    inFlightProfileRequests.set(dedupeKey, requestPromise);
    return requestPromise;
  },

  updateMyProfile: async (
    input: ProfileMeUpdateInput,
    opts?: { role?: string; locale?: string }
  ): Promise<ProfileMeResponse> => {
    const runMock = async (): Promise<ProfileMeResponse> => {
      const current = await apiClient.getMyProfile(opts);
      const profilesMap = readMockProfilesMap();
      const levelScores: Record<string, 60 | 85 | 100> = {
        beginner: 60,
        experienced: 85,
        expert: 100,
      };
      const normalizedSkills: SkillProficiencyItem[] = input.skills
        ? input.skills.map((item) => ({
            name: item.name.trim().toLowerCase(),
            level: item.level,
            score: levelScores[item.level] ?? 85,
          }))
        : current.skills;

      const updated: ProfileMeResponse = {
        ...current,
        display_name: input.display_name?.trim() || current.display_name,
        skills: normalizedSkills,
        daily_hours:
          input.daily_hours !== undefined ? input.daily_hours : current.daily_hours,
        available_for_orders:
          input.available_for_orders !== undefined
            ? input.available_for_orders
            : current.available_for_orders,
        upi_id:
          input.upi_id !== undefined
            ? input.upi_id?.trim() || null
            : current.upi_id,
        shg_name:
          current.canonical_role === "leader" && input.shg_name?.trim()
            ? input.shg_name.trim()
            : current.shg_name,
        village_area:
          current.canonical_role === "leader" && input.village_area !== undefined
            ? input.village_area.trim()
            : current.village_area,
        group_upi_id:
          current.canonical_role === "leader" && input.group_upi_id !== undefined
            ? input.group_upi_id?.trim() || null
            : current.group_upi_id,
        does_production:
          current.canonical_role === "leader" && input.does_production !== undefined
            ? input.does_production
            : current.does_production,
        inspection_specialties:
          current.canonical_role === "checker" && input.inspection_specialties
            ? Array.from(
                new Set(
                  input.inspection_specialties.map((s) => s.trim().toLowerCase()).filter(Boolean)
                )
              )
            : current.inspection_specialties,
        photo_url:
          input.photo_url !== undefined
            ? input.photo_url?.trim() || null
            : current.photo_url ?? null,
        profile_completed: true,
        updated_at: new Date().toISOString(),
      };
      profilesMap[current.user_id] = updated;
      writeMockProfilesMap(profilesMap);

      if (current.canonical_role === "leader" && updated.shg_name) {
        const gmap = readMockGroupInvitesMap();
        if (gmap[current.group_id]) {
          gmap[current.group_id] = {
            ...gmap[current.group_id],
            groupName: updated.shg_name,
          };
          writeMockGroupInvitesMap(gmap);
        }
      }
      return updated;
    };

    if (isMockModeEnabled()) {
      return runMock();
    }
    try {
      return await apiRequest<ProfileMeResponse>("/api/profile/me", {
        method: "PUT",
        body: input,
        ...opts,
      });
    } catch (err) {
      if (isOfflineOrTransientError(err)) {
        return runMock();
      }
      throw err;
    }
  },

  createMember: async (
    input: CreateMemberPayload,
    opts?: { role?: string; locale?: string }
  ): Promise<MemberRecord> => {
    if (isMockModeEnabled()) {
      return appendMockMember(input);
    }
    return apiRequest<MemberRecord>("/api/members", {
      method: "POST",
      body: input,
      ...opts,
    });
  },

  updateMember: async (
    memberId: string,
    patch: UpdateMemberPayload,
    opts?: { role?: string; locale?: string }
  ): Promise<MemberRecord | null> => {
    if (isMockModeEnabled()) {
      return updateMockMember(memberId, patch);
    }
    return apiRequest<MemberRecord>(`/api/members/${memberId}`, {
      method: "PATCH",
      body: patch,
      ...opts,
    });
  },

  deactivateMember: async (
    memberId: string,
    opts?: { role?: string; locale?: string }
  ): Promise<MemberRecord | null> => {
    if (isMockModeEnabled()) {
      return updateMockMember(memberId, { isAvailable: false, isActive: false });
    }
    return apiRequest<MemberRecord>(`/api/members/${memberId}`, {
      method: "DELETE",
      ...opts,
    });
  },

  listMembers: async (opts?: {
    role?: string;
    locale?: string;
  }): Promise<MemberItem[]> => {
    const runMock = (): MemberItem[] => {
      const profilesMap = readMockProfilesMap();
      const baseIds = new Set(Object.keys(profilesMap));
      const joined = readStoredMockList<GroupMemberSummary>(
        MOCK_JOINED_MEMBERS_KEY
      ).filter((m) => !baseIds.has(m.id));
      const extraMockMembers = readMockMembers();
      const extraById = new Map(extraMockMembers.map((m) => [m.id, m]));
      const allFromProfiles: MemberItem[] = Object.values(profilesMap).map((p) => {
        const cap = Math.max(10, Math.round((p.daily_hours || 4.5) * 10));
        const extra = extraById.get(p.user_id);
        return {
          id: p.user_id,
          groupId: p.group_id,
          name: p.display_name,
          role: p.canonical_role,
          mobileNumber: extra?.mobileNumber ?? p.phone ?? null,
          skills: p.skills.map((s) => s.name),
          skillProfiles: p.skills,
          availableCapacity: cap,
          currentAssignedLoad: p.user_id === "22222222-2222-4222-8222-000000000002" ? 15 : 0,
          remainingCapacity: p.available_for_orders ? cap : 0,
          dailyHours: p.daily_hours,
          isAvailable: (extra?.isActive ?? true) && p.available_for_orders,
          isActive: extra?.isActive ?? true,
          availableForOrders: p.available_for_orders,
          doesProduction: p.does_production,
          profileCompleted: p.profile_completed,
          upiId: p.upi_id,
          inspectionSpecialties: p.inspection_specialties,
          language: "mr",
          consentRecorded: true,
          createdAt: p.updated_at,
        };
      });
      const existingIds = new Set([...allFromProfiles.map((m) => m.id), ...joined.map((m) => m.id)]);
      const createdExtra = extraMockMembers.filter(
        (m) => !existingIds.has(m.id) && (m.isActive ?? true)
      );
      return [...allFromProfiles.filter((m) => m.isActive ?? true), ...joined, ...createdExtra];
    };

    if (isMockModeEnabled()) {
      return runMock();
    }
    try {
      return await apiRequest<MemberItem[]>("/api/members", {
        method: "GET",
        ...opts,
      });
    } catch (err) {
      if (isOfflineOrTransientError(err)) {
        return runMock();
      }
      throw err;
    }
  },

  listAnnouncements: async (opts?: {
    role?: string;
    locale?: string;
  }): Promise<Announcement[]> => {
    if (isMockModeEnabled()) {
      return readMockAnnouncements();
    }
    try {
      return await apiRequest<Announcement[]>("/api/announcements", {
        method: "GET",
        ...opts,
      });
    } catch (err) {
      if (isOfflineOrTransientError(err)) {
        return readMockAnnouncements();
      }
      throw err;
    }
  },

  createAnnouncement: async (
    input: CreateAnnouncementInput,
    opts?: { role?: string; locale?: string; authorName?: string }
  ): Promise<Announcement> => {
    const cleanTitle = input.title.trim();
    const cleanMessage = input.message.trim();
    if (!cleanTitle || !cleanMessage) {
      throw new ApiError("Title and message are required.", 400);
    }

    if (isMockModeEnabled()) {
      return appendMockAnnouncement(
        { ...input, title: cleanTitle, message: cleanMessage },
        { createdBy: opts?.authorName ?? "Group Leader", createdByRole: opts?.role ?? "leader" }
      );
    }

    try {
      const created = await apiRequest<Announcement>("/api/announcements", {
        method: "POST",
        body: {
          category: input.category,
          title: cleanTitle,
          message: cleanMessage,
          orderId: input.orderId ?? null,
          orderCode: input.orderCode ?? null,
        },
        ...opts,
        timeoutMs: 8000,
      });
      appendMockAnnouncement(
        {
          category: created.category,
          title: created.title,
          message: created.message,
          orderId: created.orderId ?? null,
          orderCode: created.orderCode ?? null,
        },
        {
          id: created.id,
          createdBy: created.createdBy,
          createdByRole: created.createdByRole,
          createdAt: created.createdAt,
        }
      );
      return created;
    } catch (err) {
      if (isOfflineOrTransientError(err)) {
        return appendMockAnnouncement(
          { ...input, title: cleanTitle, message: cleanMessage },
          { createdBy: opts?.authorName ?? "Group Leader", createdByRole: opts?.role ?? "leader" }
        );
      }
      throw err;
    }
  },

  listWorkOffers: async (
    orderId?: string,
    opts?: { role?: string; locale?: string; memberName?: string }
  ): Promise<WorkOfferRecord[]> => {
    if (isMockModeEnabled()) {
      const localMap = readWorkOfferResponses(opts?.memberName);
      return Object.values(localMap)
        .filter((r) => !orderId || r.orderId === orderId)
        .map((r) => ({
          id: `mock-wo-${r.orderId}-${r.memberKey}`,
          groupId: "11111111-1111-4111-8111-111111111111",
          orderId: r.orderId,
          orderCode: r.orderCode,
          memberId: "22222222-2222-4222-8222-000000000002",
          memberName: opts?.memberName || "SHG Member",
          status: r.status,
          committedUnits: r.committedUnits,
          unitLabel: r.unitLabel,
          respondedAt: r.respondedAt,
          updatedAt: r.respondedAt,
        }));
    }
    const qs = orderId ? `?order_id=${encodeURIComponent(orderId)}` : "";
    return apiRequest<WorkOfferRecord[]>(`/api/work-offers${qs}`, {
      method: "GET",
      ...opts,
    });
  },

  respondToWorkOffer: async (
    orderId: string,
    input: WorkOfferRespondInput,
    opts?: {
      idempotencyKey?: string;
      role?: string;
      locale?: string;
      memberName?: string;
      orderCode?: string;
      maxUnits?: number;
    }
  ): Promise<WorkOfferRecord> => {
    const idempotencyKey =
      opts?.idempotencyKey ?? buildIdempotencyKey("work_offer", orderId, input);
    const saveLocal = (): WorkOfferRecord => {
      const orderCode = opts?.orderCode || orderId;
      const unitLabel = input.unitLabel || "units";
      const stored =
        input.status === "accepted"
          ? saveWorkOfferCommitment({
              orderId,
              orderCode,
              units: Number(input.committedUnits || 1),
              maxUnits: Math.max(1, opts?.maxUnits ?? Number(input.committedUnits || 1)),
              unitLabel,
              memberName: opts?.memberName,
            })
          : declineWorkOffer({
              orderId,
              orderCode,
              unitLabel,
              memberName: opts?.memberName,
            });
      return {
        id: `mock-wo-${orderId}-${stored.memberKey}`,
        groupId: "11111111-1111-4111-8111-111111111111",
        orderId,
        orderCode,
        memberId: input.memberId || "22222222-2222-4222-8222-000000000002",
        memberName: opts?.memberName || "SHG Member",
        status: stored.status,
        committedUnits: stored.committedUnits,
        unitLabel: stored.unitLabel,
        respondedAt: stored.respondedAt,
        updatedAt: stored.respondedAt,
      };
    };

    if (isMockModeEnabled()) {
      return saveLocal();
    }
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      await enqueueOfflineItem({
        actionType: "work_offer",
        endpoint: `/api/work-offers/${orderId}/respond`,
        method: "POST",
        payload: { orderId, ...input },
        idempotencyKey,
      });
      return saveLocal();
    }
    const saved = await apiRequest<WorkOfferRecord>(
      `/api/work-offers/${orderId}/respond`,
      {
        method: "POST",
        body: {
          status: input.status,
          committedUnits: input.status === "accepted" ? Number(input.committedUnits || 1) : 0,
          unitLabel: input.unitLabel || "units",
          ...(input.memberId ? { memberId: input.memberId } : {}),
        },
        idempotencyKey,
        ...opts,
      }
    );
    if (saved.status === "accepted") {
      saveWorkOfferCommitment({
        orderId: saved.orderId,
        orderCode: saved.orderCode,
        units: saved.committedUnits,
        maxUnits: Math.max(1, opts?.maxUnits ?? saved.committedUnits),
        unitLabel: saved.unitLabel,
        memberName: opts?.memberName ?? saved.memberName,
        respondedAt: saved.respondedAt,
      });
    } else {
      declineWorkOffer({
        orderId: saved.orderId,
        orderCode: saved.orderCode,
        unitLabel: saved.unitLabel,
        memberName: opts?.memberName ?? saved.memberName,
        respondedAt: saved.respondedAt,
      });
    }
    return saved;
  },

  getMemberProgress: async (opts?: {
    memberId?: string | null;
    year?: number | null;
    month?: number | null;
    role?: string;
    locale?: string;
  }): Promise<MemberProgressResponse> => {
    const runMock = (): MemberProgressResponse => {
      const { userId, canonicalRole } = resolveMockSessionUser(opts?.role);
      const viewerRole =
        canonicalRole === "leader"
          ? "leader"
          : canonicalRole === "checker"
          ? "quality_checker"
          : "member";
      if (
        viewerRole !== "leader" &&
        opts?.memberId &&
        opts.memberId !== userId
      ) {
        throw new ApiError(
          "Members and quality checkers may only access their own progress dashboard.",
          403
        );
      }
      return computeMockMemberProgress({
        memberId: viewerRole === "leader" ? opts?.memberId || "" : userId,
        viewerRole,
        year: opts?.year ?? null,
        month: opts?.month ?? null,
        profilesMap: readMockProfilesMap(),
      });
    };

    if (isMockModeEnabled()) {
      return runMock();
    }

    const search = new URLSearchParams();
    if (opts?.memberId) search.set("member_id", opts.memberId);
    if (opts?.year !== undefined && opts?.year !== null) {
      search.set("year", String(opts.year));
    }
    if (opts?.month !== undefined && opts?.month !== null) {
      search.set("month", String(opts.month));
    }
    const qs = search.toString();
    return await apiRequest<MemberProgressResponse>(
      `/api/progress${qs ? `?${qs}` : ""}`,
      {
        method: "GET",
        role: opts?.role,
        locale: opts?.locale,
      }
    );
  },
};

export async function replayOfflineQueueItem(
  item: OfflineQueueItem,
  opts?: { role?: string; locale?: string }
): Promise<void> {
  if (!isMockModeEnabled()) {
    await apiRequest(item.endpoint, {
      method: item.method,
      body: item.payload,
      role: opts?.role,
      locale: opts?.locale,
      headers: {
        "Idempotency-Key": item.idempotencyKey,
      },
    });
    return;
  }

  const payload = (item.payload ?? {}) as Record<string, unknown>;
  const endpoint = item.endpoint;

  if (item.actionType === "evidence_proof" || endpoint === "/api/evidence") {
    const existing = readMockEvidenceProofs().some((e) => e.id === item.idempotencyKey);
    if (!existing) {
      appendMockEvidenceProof({
        id: item.idempotencyKey,
        orderId: String(payload.orderId || MOCK_ORDERS[0].id),
        orderTitle: String(payload.orderTitle || "SHG Order"),
        proofType: String(payload.proofType || "batch_completion"),
        caption: String(payload.caption || ""),
        fileName: String(payload.fileName || "proof.jpg"),
        mimeType: String(payload.mimeType || "image/jpeg"),
        originalBytes: Number(payload.originalBytes || 0),
        compressedBytes: Number(payload.compressedBytes || 0),
        imageDataUrl: String(payload.imageDataUrl || ""),
        uploadedByRole: opts?.role,
        timestamp: new Date().toLocaleTimeString(),
      });
    }
    return;
  }

  if (item.actionType === "work_log" || endpoint === "/api/work-logs") {
    appendMockWorkLog(payload as unknown as WorkLogInput, item.idempotencyKey);
    return;
  }

  if (item.actionType === "cost_snapshot" || endpoint === "/api/costing/snapshots") {
    saveMockCostingSnapshot(
      payload as unknown as StoredCostSnapshot,
      String(payload.orderId || "default")
    );
    return;
  }

  if (endpoint === "/api/approvals/sms") {
    applyMockSmsApproval({
      proposalId: String(payload.proposalId || ""),
      memberId: String(payload.memberId || ""),
      smsText: String(payload.smsText || ""),
    });
    return;
  }

  if (
    item.actionType === "allocation_approval" ||
    endpoint === "/api/allocation/approve"
  ) {
    const existing = Object.values(readMockAllocationPlans()).some(
      (p) => p.id === item.idempotencyKey
    );
    if (!existing) {
      saveMockAllocationPlan({
        id: item.idempotencyKey,
        orderId: payload.orderId ? String(payload.orderId) : undefined,
        requiredSkill: String(payload.requiredSkill || "stitching"),
        quantityRequired: Number(payload.quantityRequired || 0),
        dueDate: String(payload.dueDate || ""),
        allocatedTotal: Number(payload.allocatedTotal || 0),
        shortfallQuantity: Number(payload.shortfallQuantity || 0),
        assignments: Array.isArray(payload.assignments)
          ? (payload.assignments as Array<{
              memberId: string;
              memberName: string;
              assignedQuantity: number;
              dueDate: string;
              status: string;
            }>)
          : [],
        approvedAt: new Date().toISOString(),
      });
    }
    return;
  }

  if (item.actionType === "order_create" || endpoint === "/api/orders") {
    await apiClient.createOrder(payload as unknown as CreateOrderInput, {
      idempotencyKey: item.idempotencyKey,
      role: opts?.role,
      locale: opts?.locale,
    });
    return;
  }

  if (item.actionType === "proposal_decision" || /\/proposals\/[^/]+\/decision/.test(endpoint)) {
    const proposalId = endpoint.split("/proposals/")[1]?.split("/")[0] || "";
    const decision = payload.decision === "rejected" ? "rejected" : "approved";
    if (proposalId) {
      applyMockProposalDecision(proposalId, decision);
    }
    return;
  }

  if (item.actionType === "payout_approval" || /\/payouts\/approve$/.test(endpoint)) {
    const orderId =
      String(payload.orderId || "") ||
      endpoint.split("/orders/")[1]?.split("/")[0] ||
      "";
    if (orderId) {
      await apiClient.approvePayoutRelease(orderId, opts);
    }
    return;
  }

  if (item.actionType === "buyer_payment" || /\/confirm-payment$/.test(endpoint)) {
    const orderId =
      String(payload.orderId || "") ||
      endpoint.split("/orders/")[1]?.split("/")[0] ||
      "";
    if (orderId) {
      await apiClient.confirmBuyerPayment(
        orderId,
        payload as unknown as BuyerPaymentConfirmInput,
        opts
      );
    }
    return;
  }

  if (item.actionType === "material_stock") {
    const orderId = String(payload.orderId || "");
    if (item.method === "PATCH") {
      const materialId =
        String(payload.materialId || "") || endpoint.split("/materials/")[1] || "";
      updateLocalMaterialLot(orderId, materialId, {
        purchasedQty:
          payload.purchasedQty !== undefined ? Number(payload.purchasedQty) : undefined,
        consumedQty:
          payload.consumedQty !== undefined ? Number(payload.consumedQty) : undefined,
      });
    } else if (orderId) {
      addLocalMaterialLot(orderId, payload as unknown as MaterialStockInput);
    }
    return;
  }

  if (item.actionType === "work_offer" || /\/work-offers\/[^/]+\/respond$/.test(endpoint)) {
    const orderId =
      String(payload.orderId || "") ||
      endpoint.split("/work-offers/")[1]?.split("/")[0] ||
      "";
    const status = payload.status === "declined" ? "declined" : "accepted";
    if (orderId) {
      if (status === "accepted") {
        saveWorkOfferCommitment({
          orderId,
          orderCode: orderId,
          units: Math.max(1, Number(payload.committedUnits || 1)),
          maxUnits: Math.max(1, Number(payload.committedUnits || 1)),
          unitLabel: String(payload.unitLabel || "units"),
        });
      } else {
        declineWorkOffer({
          orderId,
          orderCode: orderId,
          unitLabel: String(payload.unitLabel || "units"),
        });
      }
    }
  }
}

export async function flushOfflineQueueWithReplay(opts?: {
  role?: string;
  locale?: string;
}): Promise<FlushQueueResult> {
  return flushOfflineQueue((item) => replayOfflineQueueItem(item, opts));
}
