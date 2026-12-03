import {
  DEFAULT_ENTERPRISE_CATEGORIES,
  MOCK_AGENT_EVENTS,
  MOCK_ORDERS,
  MOCK_PAYOUTS,
  MOCK_PROPOSALS,
  MOCK_READINESS,
} from "@/lib/mock-data";
import type {
  AgentEvent,
  CreateOrderInput,
  EnterpriseCategoryConfig,
  Order,
  OrderPayoutSummary,
  OrderReadiness,
  Proposal,
  WorkLogInput,
} from "@/types/api";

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
      return MOCK_ORDERS;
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
      return {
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
      return (
        MOCK_READINESS[orderId] ?? {
          order_id: orderId,
          ordered_quantity: 100,
          logged_quantity: 0,
          inspected_quantity: 0,
          accepted_quantity: 0,
          rework_quantity: 0,
          rejected_quantity: 0,
          pending_production_quantity: 100,
          pending_inspection_quantity: 0,
          dispatch_ready: false,
          block_reasons: ["Order has just been recorded."],
        }
      );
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
      return MOCK_PROPOSALS;
    }
    return apiRequest<Proposal[]>("/api/proposals", { method: "GET", ...opts });
  },

  decideProposal: async (
    proposalId: string,
    decision: "approved" | "rejected",
    note?: string,
    opts?: { role?: string; locale?: string }
  ): Promise<Proposal> => {
    if (isMockModeEnabled()) {
      const target = MOCK_PROPOSALS.find((p) => p.id === proposalId) ?? MOCK_PROPOSALS[0];
      return {
        ...target,
        id: proposalId,
        status: decision,
        approvalsReceived:
          decision === "approved"
            ? Math.max(target.approvalsReceived + 1, target.approvalsRequired)
            : target.approvalsReceived,
      };
    }
    return apiRequest<Proposal>(`/api/proposals/${proposalId}/decision`, {
      method: "POST",
      body: { decision, note },
      ...opts,
    });
  },

  getOrderPayouts: async (
    orderId: string,
    opts?: { role?: string; locale?: string }
  ): Promise<OrderPayoutSummary> => {
    if (isMockModeEnabled()) {
      return (
        MOCK_PAYOUTS[orderId] ?? {
          order_id: orderId,
          stage: "work_done",
          quality_passed: false,
          buyer_paid: false,
          quorum_approved: false,
          release_allowed: false,
          total_logged_units: 0,
          total_accepted_units: 0,
          total_rework_units: 0,
          total_rejected_units: 0,
          total_gross_payout: "0.00",
          total_deductions: "0.00",
          total_net_payout: "0.00",
          items: [],
        }
      );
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
      const current = await apiClient.getOrderPayouts(orderId);
      return {
        ...current,
        quorum_approved: true,
        release_allowed: current.quality_passed && current.buyer_paid,
        stage:
          current.quality_passed && current.buyer_paid
            ? "payout_approved"
            : current.stage,
      };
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
      return { id: createIdempotencyKey(), status: "recorded" };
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
      return orderId
        ? MOCK_AGENT_EVENTS.filter((e) => e.orderId === orderId)
        : MOCK_AGENT_EVENTS;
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
    orderId?: string
  ): (() => void) => {
    if (isMockModeEnabled() || typeof EventSource === "undefined") {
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

    const query = orderId ? `?order_id=${encodeURIComponent(orderId)}` : "";
    const streamUrl = `${getApiBaseUrl()}/agents/stream${query}`;
    const source = new EventSource(streamUrl);

    source.onmessage = (message) => {
      try {
        const parsed = JSON.parse(message.data) as AgentEvent;
        onEvent(parsed);
      } catch {
        // Ignore malformed heartbeat frames
      }
    };
    source.onerror = (error) => {
      if (onError) onError(error);
    };

    return () => {
      source.close();
    };
  },

  resetDemoData: async (opts?: {
    role?: string;
    locale?: string;
  }): Promise<{ status: string; seededOrders: number }> => {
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
};
