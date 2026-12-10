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
import { clearOfflineQueue } from "./offline-queue";
import {
  appendMockCreatedProposal,
  appendMockEvidenceProof,
  appendMockMember,
  appendMockWorkLog,
  applyMockProposalDecision,
  applyMockSmsApproval,
  clearAllMockStoreData,
  computeMockOrderPayouts,
  computeMockOrderReadiness,
  getAllMockOrdersHydrated,
  getAllMockProposals,
  listMockReworkRecords,
  readMockAgentEvents,
  readMockBuyerPayments,
  readMockCostingSnapshots,
  readMockCreatedOrders,
  readMockEvidenceProofs,
  readMockMembers,
  readMockPayoutApprovals,
  resolveMockRework,
  saveMockAllocationPlan,
  saveMockCostingSnapshot,
  saveMockQualityInspection,
  updateMockMember,
  writeMockBuyerPayments,
  writeMockCreatedOrders,
  writeMockPayoutApprovals,
  type StoredCostSnapshot,
  type StoredEvidenceProof,
} from "./mock-store";
import { queryMockRag } from "./rag-mock";
import type {
  AgentEvent,
  AuthSessionResponse,
  BuyerMilestoneResponse,
  BuyerPaymentConfirmInput,
  BuyerPaymentLinkResponse,
  CreateMemberPayload,
  CreateOrderInput,
  EnterpriseCategoryConfig,
  GroupRegisterPayload,
  GroupRegisterResponse,
  MaterialStockInput,
  MaterialStockItem,
  MemberRecord,
  Order,
  OrderPayoutSummary,
  OrderReadiness,
  OtpSendResponse,
  Proposal,
  QualityCheck,
  QualityChecksListResponse,
  RagQueryResponse,
  UpdateMemberPayload,
  WorkLogInput,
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
    return err.status >= 500 || err.status === 0;
  }
  return true;
}

export function isValidOptionalIndianMobile(
  rawMobile: string | null | undefined
): boolean {
  const trimmed = rawMobile?.trim() ?? "";
  if (!trimmed) return true;
  const digits = trimmed.replace(/\D/g, "");
  const normalizedDigits =
    digits.length === 12 && digits.startsWith("91") ? digits.slice(2) : digits;
  return normalizedDigits.length === 10;
}

async function clearClientMockDemoState(): Promise<void> {
  clearAllMockStoreData();
  resetStoredMaterialStock();
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem("unnati_demo_mobile");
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

export function getApiUrl(): string {
  const raw = process.env.NEXT_PUBLIC_API_URL?.trim();
  if (!raw) return "http://localhost:8000";
  return raw.replace(/\/+$/, "").replace(/\/api$/, "");
}

export function getApiBaseUrl(): string {
  return `${getApiUrl()}/api`;
}

export function isMockModeEnabled(): boolean {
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

export function getAuthToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(AUTH_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setAuthToken(token: string | null): void {
  if (typeof window === "undefined") return;
  try {
    if (token) {
      window.localStorage.setItem(AUTH_TOKEN_KEY, token);
    } else {
      window.localStorage.removeItem(AUTH_TOKEN_KEY);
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
    opts?: { role?: string; locale?: string }
  ): Promise<Order> => {
    if (isMockModeEnabled()) {
      const now = new Date().toISOString();
      const id = createIdempotencyKey();
      const created: Order = {
        id,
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
    }
    const created = await apiRequest<Order>("/api/orders", {
      method: "POST",
      body: input,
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
    return apiRequest<Proposal[]>("/api/proposals", { method: "GET", ...opts });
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
    opts?: { role?: string; locale?: string }
  ): Promise<Proposal> => {
    if (isMockModeEnabled()) {
      return applyMockProposalDecision(proposalId, decision);
    }
    return apiRequest<Proposal>(`/api/proposals/${proposalId}/decision`, {
      method: "POST",
      body: { decision, note },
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

  listEvidenceProofs: async (): Promise<StoredEvidenceProof[]> => {
    if (isMockModeEnabled()) {
      return readMockEvidenceProofs();
    }
    return [];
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

  getOrderPayouts: async (
    orderId: string,
    opts?: { role?: string; locale?: string }
  ): Promise<OrderPayoutSummary> => {
    if (isMockModeEnabled()) {
      return computeMockOrderPayouts(orderId);
    }
    return apiRequest<OrderPayoutSummary>(`/api/orders/${orderId}/payouts`, {
      method: "GET",
      ...opts,
    });
  },

  approvePayoutRelease: async (
    orderId: string,
    opts?: { role?: string; locale?: string }
  ): Promise<OrderPayoutSummary> => {
    if (isMockModeEnabled()) {
      const approvedMap = readMockPayoutApprovals();
      approvedMap[orderId] = true;
      writeMockPayoutApprovals(approvedMap);
      return computeMockOrderPayouts(orderId);
    }
    return apiRequest<OrderPayoutSummary>(
      `/api/orders/${orderId}/payouts/approve`,
      { method: "POST", ...opts }
    );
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
    const streamUrl = `${getApiBaseUrl()}/agents/stream${qs ? `?${qs}` : ""}`;
    const controller = new AbortController();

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

    void (async () => {
      try {
        const res = await fetch(streamUrl, {
          method: "GET",
          headers,
          signal: controller.signal,
        });
        if (!res.ok || !res.body) {
          throw new ApiError(
            `Event stream failed with status ${res.status}`,
            res.status
          );
        }
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split("\n\n");
          buffer = frames.pop() ?? "";
          for (const frame of frames) {
            const dataLines = frame
              .split("\n")
              .filter((line) => line.startsWith("data:"))
              .map((line) => line.slice(5).trim());
            if (dataLines.length === 0) continue;
            try {
              const parsed = JSON.parse(dataLines.join("\n")) as AgentEvent;
              onEvent(parsed);
            } catch {
              // Ignore malformed heartbeat frames
            }
          }
        }
      } catch (err) {
        if (!controller.signal.aborted && onError) {
          onError(err);
        }
      }
    })();

    return () => {
      controller.abort();
    };
  },

  resetDemoData: async (opts?: {
    role?: string;
    locale?: string;
  }): Promise<{ status: string; seededOrders: number }> => {
    await clearClientMockDemoState();
    if (isMockModeEnabled()) {
      return { status: "reset", seededOrders: MOCK_ORDERS.length };
    }
    return apiRequest<{ status: string; seededOrders: number }>(
      "/api/demo/reset",
      { method: "POST", ...opts }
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
    if (isMockModeEnabled()) {
      return {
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
      };
    }
    return apiRequest("/api/demo/accounts", { method: "GET" });
  },

  queryRag: async (
    params: {
      query: string;
      topK?: number;
      docType?: string;
      language?: "en" | "mr" | "hi";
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

  createAuthSession: async (input: {
    role: string;
    memberId?: string;
    mobileNumber?: string;
  }): Promise<AuthSessionResponse> => {
    if (!isValidOptionalIndianMobile(input.mobileNumber)) {
      throw new ApiError(
        "Please enter a valid 10-digit mobile number (or leave it blank).",
        400
      );
    }
    if (isMockModeEnabled()) {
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
      };
    }
    const res = await apiRequest<AuthSessionResponse>("/api/auth/session", {
      method: "POST",
      body: input,
    });
    setAuthToken(res.accessToken);
    return res;
  },

  sendLoginOtp: async (input: {
    mobileNumber: string;
    role: string;
    memberId?: string;
  }): Promise<OtpSendResponse> => {
    const digits = input.mobileNumber.replace(/\D/g, "");
    const normalized =
      digits.length === 12 && digits.startsWith("91")
        ? digits.slice(2)
        : digits.length === 11 && digits.startsWith("0")
        ? digits.slice(1)
        : digits;
    if (normalized.length !== 10 || !/^[6-9]/.test(normalized)) {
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

    return apiRequest<OtpSendResponse>("/api/auth/otp/send", {
      method: "POST",
      body: {
        mobileNumber: normalized,
        role: input.role,
        memberId: input.memberId,
      },
    });
  },

  verifyLoginOtp: async (input: {
    challengeId: string;
    mobileNumber: string;
    otp: string;
    role?: string;
    memberId?: string;
  }): Promise<AuthSessionResponse> => {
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
        mobileNumber: input.mobileNumber,
      });
    }

    const res = await apiRequest<AuthSessionResponse>("/api/auth/otp/verify", {
      method: "POST",
      body: {
        challengeId: input.challengeId,
        mobileNumber: input.mobileNumber,
        otp: cleanOtp,
      },
    });
    setAuthToken(res.accessToken);
    return res;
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
      const payment = paidMap[order.id];
      const readiness = computeMockOrderReadiness(order.id);
      return {
        order,
        readiness,
        qualityPassed: order.qualityPassed,
        buyerPaid: order.buyerPaid,
        quorumApproved: order.quorumApproved,
        paymentRef: payment?.paymentRef ?? (order.buyerPaid ? "UTR-VERIFIED-042" : null),
        payerName: payment?.payerName ?? (order.buyerPaid ? order.buyerName : null),
        paidAmount: payment?.paidAmount ?? (order.buyerPaid ? order.totalAmount : null),
        paymentConfirmedAt: payment?.confirmedAt ?? (order.buyerPaid ? order.updatedAt : null),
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
    opts?: { locale?: string; token?: string }
  ): Promise<BuyerMilestoneResponse> => {
    if (input.paidAmount !== undefined && input.paidAmount.trim() !== "") {
      const parsedAmount = Number(input.paidAmount);
      if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
        throw new ApiError("Paid amount must be a valid positive INR value.", 400);
      }
    }
    if (isMockModeEnabled()) {
      const target = getAllMockOrdersHydrated().find((o) => o.id === orderId);
      if (!target) {
        throw new ApiError("Order not found.", 404);
      }
      const map = readMockBuyerPayments();
      if (target.buyerPaid || map[target.id]) {
        throw new ApiError(
          "Buyer payment has already been confirmed for this order.",
          400
        );
      }
      const now = new Date().toISOString();
      map[target.id] = {
        paymentRef: input.paymentRef?.trim() || `BUYER-${Date.now().toString().slice(-6)}`,
        payerName: input.payerName?.trim() || target.buyerName,
        paidAmount:
          input.paidAmount && input.paidAmount.trim()
            ? Number(input.paidAmount).toFixed(2)
            : target.totalAmount,
        confirmedAt: now,
      };
      writeMockBuyerPayments(map);
      return apiClient.getBuyerOrderMilestone(target.id, opts);
    }
    const buyerToken = opts?.token || input.paymentToken;
    const query = buyerToken ? `?token=${encodeURIComponent(buyerToken)}` : "";
    return apiRequest<BuyerMilestoneResponse>(
      `/api/buyer/orders/${orderId}/confirm-payment${query}`,
      {
        method: "POST",
        body: { ...input, paymentToken: buyerToken },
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
    opts?: { role?: string; locale?: string }
  ): Promise<MaterialStockItem> => {
    if (isMockModeEnabled()) {
      return addLocalMaterialLot(orderId, input);
    }
    return apiRequest<MaterialStockItem>(`/api/orders/${orderId}/materials`, {
      method: "POST",
      body: input,
      ...opts,
    });
  },

  updateOrderMaterial: async (
    orderId: string,
    materialId: string,
    patch: { purchasedQty?: number; consumedQty?: number },
    opts?: { role?: string; locale?: string }
  ): Promise<MaterialStockItem | null> => {
    if (isMockModeEnabled()) {
      return updateLocalMaterialLot(orderId, materialId, patch);
    }
    return apiRequest<MaterialStockItem>(`/api/materials/${materialId}`, {
      method: "PATCH",
      body: patch,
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

  listMembers: async (opts?: {
    role?: string;
    locale?: string;
  }): Promise<MemberRecord[]> => {
    if (isMockModeEnabled()) {
      return readMockMembers();
    }
    return apiRequest<MemberRecord[]>("/api/members", {
      method: "GET",
      ...opts,
    });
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
};
