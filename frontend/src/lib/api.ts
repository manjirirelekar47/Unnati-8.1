import { DEFAULT_ENTERPRISE_CATEGORIES, MOCK_ORDERS } from "./mock-data";
import { getMockState, updateMockState } from "./mock-store";
import type {
  AgentEvent,
  AllocationPlanRecord,
  ApprovalReplyRecord,
  CostSnapshotRecord,
  CreateOrderInput,
  EnterpriseCategoryConfig,
  EvidenceInput,
  EvidenceRecord,
  Order,
  OrderPayoutSummary,
  OrderReadiness,
  Proposal,
  QualityInspectionInput,
  QualityInspectionRecord,
  SmsApprovalInput,
  SmsApprovalResult,
  WorkLogInput,
  WorkLogRecord,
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
  timestamp: string;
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

  // Send X-Demo-Role strictly in MOCK_MODE so production auth relies on Bearer tokens.
  if (isMockModeEnabled() && role) {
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
      return getMockState().orders;
    }
    return apiRequest<Order[]>("/api/orders", { method: "GET", ...opts });
  },

  createOrder: async (
    input: CreateOrderInput,
    opts?: { role?: string; locale?: string }
  ): Promise<Order> => {
    if (isMockModeEnabled()) {
      const now = new Date().toISOString();
      const id = createIdempotencyKey();
      const totalQty = input.items.reduce((sum, it) => sum + it.quantity, 0);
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
      updateMockState((state) => ({
        ...state,
        orders: [created, ...state.orders],
        readiness: {
          ...state.readiness,
          [id]: {
            order_id: id,
            ordered_quantity: Math.max(1, totalQty),
            logged_quantity: 0,
            inspected_quantity: 0,
            accepted_quantity: 0,
            rework_quantity: 0,
            rejected_quantity: 0,
            pending_production_quantity: Math.max(1, totalQty),
            pending_inspection_quantity: 0,
            dispatch_ready: false,
            block_reasons: ["Order has just been recorded."],
          },
        },
        agentEvents: [
          {
            id: createIdempotencyKey(),
            orderId: id,
            orderTitle: created.title,
            agentName: "Order Intake",
            stepTitle: `Recorded new order (${created.code})`,
            plainExplanation: `Saved ${created.title} for ${created.buyerName} (${totalQty} ${input.items[0]?.unit.label ?? "units"}).`,
            status: "completed",
            timestamp: now,
          },
          ...state.agentEvents,
        ],
      }));
      return created;
    }
    return apiRequest<Order>("/api/orders", {
      method: "POST",
      body: input,
      ...opts,
    });
  },

  getOrderReadiness: async (
    orderId: string,
    opts?: { role?: string; locale?: string }
  ): Promise<OrderReadiness> => {
    if (isMockModeEnabled()) {
      return (
        getMockState().readiness[orderId] ?? {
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
      return getMockState().proposals;
    }
    return apiRequest<Proposal[]>("/api/proposals", { method: "GET", ...opts });
  },

  createProposal: async (
    payload: Record<string, unknown>,
    opts?: { role?: string; locale?: string }
  ): Promise<Proposal> => {
    if (isMockModeEnabled()) {
      const now = new Date().toISOString();
      const orderName = String(payload.orderName ?? "SHG Bulk Order");
      const qty = Number(payload.orderQuantity ?? 100);
      const totalCost = String(payload.totalCost ?? "0.00");
      const recPrice = String(payload.recommendedPrice ?? "0.00");
      const created: Proposal = {
        id: createIdempotencyKey(),
        orderId: typeof payload.orderId === "string" ? payload.orderId : undefined,
        type: "pricing_quote",
        title: `Suggested price for ${orderName}`,
        orderName,
        categoryLabel: "SHG Bulk Order",
        summary: `${qty} units · Cost ₹${totalCost}, Recommended ₹${recPrice}`,
        plainExplanation: `Fair quote ₹${recPrice} covering materials, wages, and group surplus.`,
        totalCost,
        recommendedPrice: recPrice,
        buyerOffer: typeof payload.buyerOffer === "string" ? payload.buyerOffer : null,
        quantity: qty,
        unitLabel: "units",
        warnings: Array.isArray(payload.warnings) ? payload.warnings.map(String) : [],
        status: "pending",
        approvalsReceived: 1,
        approvalsRequired: 7,
        expiresAt: new Date(Date.now() + 48 * 3600 * 1000).toISOString(),
        createdAt: now,
      };
      updateMockState((state) => ({
        ...state,
        proposals: [created, ...state.proposals],
      }));
      return created;
    }
    return apiRequest<Proposal>("/api/proposals", {
      method: "POST",
      body: payload,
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
      let updatedProposal: Proposal | null = null;
      const now = new Date().toISOString();
      updateMockState((state) => {
        const nextProposals = state.proposals.map((p) => {
          if (p.id !== proposalId) return p;
          const nextApprovals =
            decision === "approved"
              ? Math.max(p.approvalsReceived + 1, p.approvalsRequired)
              : p.approvalsReceived;
          updatedProposal = {
            ...p,
            status: decision,
            approvalsReceived: nextApprovals,
          };
          return updatedProposal;
        });
        const target = updatedProposal ?? state.proposals[0];
        const nextOrders =
          decision === "approved" && target?.orderId
            ? state.orders.map((ord) =>
                ord.id === target.orderId
                  ? { ...ord, quorumApproved: true, updatedAt: now }
                  : ord
              )
            : state.orders;
        const reply: ApprovalReplyRecord = {
          id: createIdempotencyKey(),
          proposalId,
          memberId: opts?.role ?? "leader",
          memberName: opts?.role === "member" ? "SHG Member" : "Group Leader",
          channel: "app",
          replyText: note || (decision === "approved" ? "Approved in app" : "Requested changes"),
          decision,
          timestamp: now,
        };
        return {
          ...state,
          proposals: nextProposals,
          orders: nextOrders,
          approvalReplies: [reply, ...state.approvalReplies],
          agentEvents: [
            {
              id: createIdempotencyKey(),
              orderId: target?.orderId,
              orderTitle: target?.orderName,
              agentName: "Approval Helper",
              stepTitle:
                decision === "approved"
                  ? "Group quorum approved proposal"
                  : "Proposal returned for changes",
              plainExplanation:
                decision === "approved"
                  ? `${target?.title ?? "Proposal"} received required group approval.`
                  : `${target?.title ?? "Proposal"} was sent back for revision.`,
              status: "completed",
              timestamp: now,
            },
            ...state.agentEvents,
          ],
        };
      });
      return updatedProposal ?? getMockState().proposals[0];
    }
    return apiRequest<Proposal>(`/api/proposals/${proposalId}/decision`, {
      method: "POST",
      body: { decision, note },
      ...opts,
    });
  },

  listApprovalReplies: async (proposalId?: string): Promise<ApprovalReplyRecord[]> => {
    if (isMockModeEnabled()) {
      const replies = getMockState().approvalReplies;
      return proposalId ? replies.filter((r) => r.proposalId === proposalId) : replies;
    }
    return [];
  },

  submitSmsApproval: async (
    input: SmsApprovalInput,
    opts?: { role?: string; locale?: string }
  ): Promise<SmsApprovalResult> => {
    if (isMockModeEnabled()) {
      const normalized = input.smsText.trim().toLowerCase();
      const isApprove = /^(yes|y|ok|approve|approved|hoy|haan|ha|होय|हां|मंजूर)\b/.test(normalized);
      const isReject = /^(no|n|reject|rejected|na|nahi|नाही|नहीं)\b/.test(normalized);
      const decision: SmsApprovalResult["decision"] = isApprove
        ? "approved"
        : isReject
        ? "rejected"
        : "invalid";

      const now = new Date().toISOString();
      let quorumReached = false;
      updateMockState((state) => {
        const nextReplies: ApprovalReplyRecord[] = [
          {
            id: createIdempotencyKey(),
            proposalId: input.proposalId,
            memberId: input.memberId,
            memberName: input.memberName || input.memberId,
            channel: "sms",
            replyText: input.smsText,
            decision,
            timestamp: now,
          },
          ...state.approvalReplies,
        ];
        const nextProposals = state.proposals.map((p) => {
          if (p.id !== input.proposalId) return p;
          if (decision === "invalid") return p;
          const nextCount = decision === "approved" ? p.approvalsReceived + 1 : p.approvalsReceived;
          const nextStatus =
            decision === "rejected"
              ? "rejected"
              : nextCount >= p.approvalsRequired
              ? "approved"
              : p.status;
          quorumReached = nextStatus === "approved";
          return {
            ...p,
            approvalsReceived: nextCount,
            status: nextStatus,
          };
        });
        return {
          ...state,
          proposals: nextProposals,
          approvalReplies: nextReplies,
        };
      });
      return {
        proposalId: input.proposalId,
        memberId: input.memberId,
        decision,
        quorumReached,
      };
    }
    return apiRequest<SmsApprovalResult>("/api/approvals/sms", {
      method: "POST",
      body: input,
      ...opts,
    });
  },

  getOrderPayouts: async (
    orderId: string,
    opts?: { role?: string; locale?: string }
  ): Promise<OrderPayoutSummary> => {
    if (isMockModeEnabled()) {
      return (
        getMockState().payouts[orderId] ?? {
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
      const releaseAllowed = current.quality_passed && current.buyer_paid;
      const updated: OrderPayoutSummary = {
        ...current,
        quorum_approved: true,
        release_allowed: releaseAllowed,
        stage: releaseAllowed ? "payout_approved" : current.stage,
      };
      const now = new Date().toISOString();
      updateMockState((state) => ({
        ...state,
        payouts: {
          ...state.payouts,
          [orderId]: updated,
        },
        orders: state.orders.map((ord) =>
          ord.id === orderId
            ? {
                ...ord,
                quorumApproved: true,
                status: releaseAllowed ? "completed" : ord.status,
                updatedAt: now,
              }
            : ord
        ),
        agentEvents: [
          {
            id: createIdempotencyKey(),
            orderId,
            orderTitle: current.order_title,
            agentName: "Payout Helper",
            stepTitle: releaseAllowed
              ? "Approved payout release"
              : "Recorded group payout sign-off",
            plainExplanation: releaseAllowed
              ? `Group quorum approved ₹${current.total_net_payout} payout release.`
              : "Recorded quorum approval; release waits until quality & buyer payment pass.",
            status: "completed",
            timestamp: now,
          },
          ...state.agentEvents,
        ],
      }));
      return updated;
    }
    return apiRequest<OrderPayoutSummary>(
      `/api/orders/${orderId}/payouts/approve`,
      { method: "POST", ...opts }
    );
  },

  listWorkLogs: async (
    orderId?: string,
    opts?: { role?: string; locale?: string }
  ): Promise<WorkLogRecord[]> => {
    if (isMockModeEnabled()) {
      const logs = getMockState().workLogs;
      return orderId ? logs.filter((w) => w.orderId === orderId) : logs;
    }
    const query = orderId ? `?orderId=${encodeURIComponent(orderId)}` : "";
    return apiRequest<WorkLogRecord[]>(`/api/work-logs${query}`, {
      method: "GET",
      ...opts,
    });
  },

  submitWorkLog: async (
    payload: WorkLogInput,
    opts?: { idempotencyKey?: string; role?: string; locale?: string }
  ): Promise<{ id: string; status: string }> => {
    const key = opts?.idempotencyKey ?? createIdempotencyKey();
    if (isMockModeEnabled()) {
      const now = new Date().toISOString();
      const id = createIdempotencyKey();
      updateMockState((state) => {
        const targetOrder = state.orders.find((o) => o.id === payload.orderId);
        const entry: WorkLogRecord = {
          id,
          orderId: payload.orderId,
          orderTitle: targetOrder?.title,
          memberId: payload.memberId,
          memberName: payload.memberName || payload.memberId,
          taskName: payload.taskName,
          unitsCompleted: payload.quantity,
          hoursWorked: payload.hoursWorked ?? 4,
          unitLabel: payload.unitLabel,
          notes: payload.notes ?? null,
          status: "recorded",
          createdAt: now,
        };
        const existingReadiness = state.readiness[payload.orderId];
        const nextReadiness = existingReadiness
          ? {
              ...existingReadiness,
              logged_quantity: existingReadiness.logged_quantity + payload.quantity,
              pending_production_quantity: Math.max(
                0,
                existingReadiness.ordered_quantity -
                  (existingReadiness.logged_quantity + payload.quantity)
              ),
              pending_inspection_quantity:
                existingReadiness.pending_inspection_quantity + payload.quantity,
            }
          : existingReadiness;
        return {
          ...state,
          workLogs: [entry, ...state.workLogs],
          readiness: nextReadiness
            ? { ...state.readiness, [payload.orderId]: nextReadiness }
            : state.readiness,
        };
      });
      return { id, status: "recorded" };
    }
    return apiRequest<{ id: string; status: string }>("/api/work-logs", {
      method: "POST",
      body: {
        orderId: payload.orderId,
        memberId: payload.memberId,
        memberName: payload.memberName || payload.memberId,
        unitsCompleted: payload.quantity,
        hoursWorked: payload.hoursWorked ?? 4,
        notes: payload.notes,
      },
      idempotencyKey: key,
      role: opts?.role,
      locale: opts?.locale,
    });
  },

  listQualityInspections: async (
    orderId?: string,
    opts?: { role?: string; locale?: string }
  ): Promise<QualityInspectionRecord[]> => {
    if (isMockModeEnabled()) {
      const all = getMockState().inspections;
      return orderId ? all.filter((i) => i.orderId === orderId) : all;
    }
    const query = orderId ? `?orderId=${encodeURIComponent(orderId)}` : "";
    return apiRequest<QualityInspectionRecord[]>(
      `/api/quality/inspections${query}`,
      { method: "GET", ...opts }
    );
  },

  submitQualityInspection: async (
    payload: QualityInspectionInput,
    opts?: { role?: string; locale?: string }
  ): Promise<QualityInspectionRecord> => {
    if (isMockModeEnabled()) {
      const now = new Date().toISOString();
      let created!: QualityInspectionRecord;
      updateMockState((state) => {
        const order = state.orders.find((o) => o.id === payload.orderId);
        created = {
          ...payload,
          id: createIdempotencyKey(),
          orderTitle: order?.title,
          createdAt: now,
        };
        const prevReadiness = state.readiness[payload.orderId];
        const nextAccepted = (prevReadiness?.accepted_quantity ?? 0) + payload.acceptedQuantity;
        const nextRework = (prevReadiness?.rework_quantity ?? 0) + payload.reworkQuantity;
        const nextRejected = (prevReadiness?.rejected_quantity ?? 0) + payload.rejectedQuantity;
        const nextInspected = nextAccepted + nextRework + nextRejected;
        const orderedQty = prevReadiness?.ordered_quantity ?? 100;
        const loggedQty = Math.max(prevReadiness?.logged_quantity ?? 0, nextInspected);
        const dispatchReady = payload.passed && nextAccepted >= orderedQty && nextRework === 0;
        const nextReadiness: OrderReadiness = {
          order_id: payload.orderId,
          ordered_quantity: orderedQty,
          logged_quantity: loggedQty,
          inspected_quantity: nextInspected,
          accepted_quantity: nextAccepted,
          rework_quantity: nextRework,
          rejected_quantity: nextRejected,
          pending_production_quantity: Math.max(0, orderedQty - loggedQty),
          pending_inspection_quantity: Math.max(0, loggedQty - nextInspected),
          dispatch_ready: dispatchReady,
          block_reasons: dispatchReady
            ? []
            : [
                ...(nextRework > 0 ? [`${nextRework} units marked for rework.`] : []),
                ...(nextAccepted < orderedQty
                  ? [`Accepted units (${nextAccepted}/${orderedQty}) below target.`]
                  : []),
              ],
        };
        const nextOrders = state.orders.map((ord) =>
          ord.id === payload.orderId
            ? {
                ...ord,
                qualityPassed: payload.passed,
                items: ord.items.map((it, idx) =>
                  idx === 0 && payload.checklist.length > 0
                    ? { ...it, qualityChecklist: payload.checklist }
                    : it
                ),
                updatedAt: now,
              }
            : ord
        );
        return {
          ...state,
          inspections: [created, ...state.inspections],
          readiness: { ...state.readiness, [payload.orderId]: nextReadiness },
          orders: nextOrders,
        };
      });
      return created;
    }
    return apiRequest<QualityInspectionRecord>("/api/quality/inspections", {
      method: "POST",
      body: payload,
      ...opts,
    });
  },

  listEvidence: async (
    orderId?: string,
    opts?: { role?: string; locale?: string }
  ): Promise<EvidenceRecord[]> => {
    if (isMockModeEnabled()) {
      const all = getMockState().evidence;
      return orderId ? all.filter((e) => e.orderId === orderId) : all;
    }
    const query = orderId ? `?orderId=${encodeURIComponent(orderId)}` : "";
    return apiRequest<EvidenceRecord[]>(`/api/evidence${query}`, {
      method: "GET",
      ...opts,
    });
  },

  submitEvidence: async (
    payload: EvidenceInput,
    opts?: { role?: string; locale?: string }
  ): Promise<EvidenceRecord> => {
    if (isMockModeEnabled()) {
      const now = new Date().toISOString();
      let created!: EvidenceRecord;
      updateMockState((state) => {
        const order = state.orders.find((o) => o.id === payload.orderId);
        created = {
          ...payload,
          id: createIdempotencyKey(),
          orderTitle: order?.title,
          createdAt: now,
        };
        return {
          ...state,
          evidence: [created, ...state.evidence],
        };
      });
      return created;
    }
    return apiRequest<EvidenceRecord>("/api/evidence", {
      method: "POST",
      body: payload,
      ...opts,
    });
  },

  listCostSnapshots: async (opts?: {
    role?: string;
    locale?: string;
  }): Promise<CostSnapshotRecord[]> => {
    if (isMockModeEnabled()) {
      return getMockState().costSnapshots;
    }
    return apiRequest<CostSnapshotRecord[]>("/api/costing/snapshots", {
      method: "GET",
      ...opts,
    });
  },

  saveCostSnapshot: async (
    payload: CostSnapshotRecord & { breakdown?: unknown },
    opts?: { role?: string; locale?: string }
  ): Promise<CostSnapshotRecord> => {
    if (isMockModeEnabled()) {
      const saved: CostSnapshotRecord = {
        ...payload,
        id: payload.id ?? createIdempotencyKey(),
      };
      updateMockState((state) => ({
        ...state,
        costSnapshots: [saved, ...state.costSnapshots],
      }));
      return saved;
    }
    return apiRequest<CostSnapshotRecord>("/api/costing/snapshots", {
      method: "POST",
      body: payload,
      ...opts,
    });
  },

  listAllocationPlans: async (opts?: {
    role?: string;
    locale?: string;
  }): Promise<AllocationPlanRecord[]> => {
    if (isMockModeEnabled()) {
      return getMockState().allocationPlans;
    }
    return apiRequest<AllocationPlanRecord[]>("/api/allocation/plans", {
      method: "GET",
      ...opts,
    });
  },

  approveAllocation: async (
    payload: AllocationPlanRecord,
    opts?: { role?: string; locale?: string }
  ): Promise<AllocationPlanRecord> => {
    if (isMockModeEnabled()) {
      const saved: AllocationPlanRecord = {
        ...payload,
        id: createIdempotencyKey(),
        status: "published",
        createdAt: new Date().toISOString(),
      };
      updateMockState((state) => ({
        ...state,
        allocationPlans: [saved, ...state.allocationPlans],
      }));
      return saved;
    }
    return apiRequest<AllocationPlanRecord>("/api/allocation/approve", {
      method: "POST",
      body: payload,
      ...opts,
    });
  },

  listAgentEvents: async (
    orderId?: string,
    opts?: { role?: string; locale?: string }
  ): Promise<AgentEvent[]> => {
    if (isMockModeEnabled()) {
      const events = getMockState().agentEvents;
      return orderId ? events.filter((e) => e.orderId === orderId) : events;
    }
    const query = orderId ? `?orderId=${encodeURIComponent(orderId)}` : "";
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

    const query = orderId ? `?orderId=${encodeURIComponent(orderId)}` : "";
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
};
