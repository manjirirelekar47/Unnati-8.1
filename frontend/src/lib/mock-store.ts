import { applyLocalWorkLogMaterialDeduction } from "./material-capacity";
import {
  calculateMemberQualityPayoutPaise,
  fromPaise,
  toPaise,
} from "./engines";
import {
  MOCK_AGENT_EVENTS,
  MOCK_ORDERS,
  MOCK_PAYOUTS,
  MOCK_PROPOSALS,
  MOCK_READINESS,
} from "./mock-data";
import {
  ANNOUNCEMENTS_CHANGED_EVENT,
  clearDismissedAnnouncements,
  notifyAnnouncementsChanged,
  sortAnnouncementsNewestFirst,
} from "./announcements";
import { parseApprovalSmsLocally, type ApprovalDecision } from "./approvals-quorum";
import {
  clearPilotCheckStore,
  QUALITY_PILOT_STORAGE_KEY,
} from "./quality-inspection";
import { clearWorkOfferResponses } from "./work-offers";
import type {
  AgentEvent,
  Announcement,
  BuyerPaymentRecord,
  CreateAnnouncementInput,
  CreateMemberPayload,
  DisputeRecord,
  DisputeResolveInput,
  MemberPayoutItem,
  MemberProgressResponse,
  MemberQualityInspectionItem,
  MemberQualitySummaryRow,
  MemberQualityUpdateInput,
  MemberRecord,
  Order,
  OrderMemberQualityResponse,
  OrderPayoutSummary,
  OrderReadiness,
  PayoutConfirmCashInput,
  PayoutFeeItem,
  PayoutSettleInput,
  PayoutSettlementActionResponse,
  ProfileMeResponse,
  ProgressDayTaskDetail,
  ProgressHeatmapDay,
  ProgressMemberOption,
  ProgressPaymentHistoryItem,
  ProgressWorkHistoryItem,
  Proposal,
  ProposalStatus,
  QualityCheck,
  ReworkRecord,
  RolePayoutOverviewResponse,
  SimpleCostingPayload,
  SimpleCostingResult,
  UpdateMemberPayload,
  WorkLogInput,
} from "../types/api";

export const CREATED_ORDERS_STORAGE_KEY = "unnati_created_orders_v1";
export const BUYER_PAYMENTS_STORAGE_KEY = "unnati_buyer_payments_v1";
export const PAYOUT_APPROVALS_STORAGE_KEY = "unnati_payout_approvals_v1";
const WORK_LOGS_STORAGE_KEY = "unnati_work_logs_v1";
const QUALITY_INSPECTIONS_STORAGE_KEY = "unnati_quality_inspections_v1";
const COSTING_SNAPSHOTS_STORAGE_KEY = "unnati_costing_snapshots_v1";
const CREATED_PROPOSALS_STORAGE_KEY = "unnati_created_proposals_v1";
const PROPOSAL_DECISIONS_STORAGE_KEY = "unnati_proposal_decisions_v1";
const ALLOCATION_PLANS_STORAGE_KEY = "unnati_allocation_plans_v1";
const EVIDENCE_PROOFS_STORAGE_KEY = "unnati_evidence_proofs_v1";
const MOCK_AGENT_EVENTS_STORAGE_KEY = "unnati_agent_events_v1";
const MOCK_MEMBERS_STORAGE_KEY = "unnati_members_v1";
const MOCK_REWORK_RESOLVED_STORAGE_KEY = "unnati_rework_resolved_v1";
const ORDER_COSTING_STORAGE_KEY = "unnati_order_costing_v1";
const MEMBER_QUALITY_STORAGE_KEY = "unnati_member_quality_v1";
const PAYOUT_SETTLEMENTS_STORAGE_KEY = "unnati_payout_settlements_v1";
export const ANNOUNCEMENTS_STORAGE_KEY = "unnati_announcements_v1";

export interface StoredOrderCostMetrics {
  orderId: string;
  orderQuantity: number;
  pieceRate: string;
  materialCostPerUnit: string;
  totalCost: string;
  fairQuote: string;
  projectedGroupProfit: string;
  leaderCoordinationFee?: string;
  qcInspectionFee?: string;
}

export interface StoredPayoutSettlement {
  orderId: string;
  recipientId: string;
  recipientRole: "member" | "quality_checker" | "leader";
  amount: string;
  paymentMode: "upi" | "cash";
  upiId?: string | null;
  utrReference?: string | null;
  settlementStatus: "pending" | "awaiting_cash_confirm" | "verified_paid";
  paidAt?: string | null;
  confirmedAt?: string | null;
}

const SEEDED_UPI_BY_ID: Record<string, { name: string; role: "leader" | "member" | "quality_checker"; upiId: string }> = {
  "22222222-2222-4222-8222-000000000001": {
    name: "Demo Leader (Group A)",
    role: "leader",
    upiId: "leader.shg@upi",
  },
  "22222222-2222-4222-8222-000000000002": {
    name: "Member A (Demo)",
    role: "member",
    upiId: "member.a@upi",
  },
  "22222222-2222-4222-8222-000000000003": {
    name: "Quality Checker (Demo)",
    role: "quality_checker",
    upiId: "checker.demo@upi",
  },
  "22222222-2222-4222-8222-000000000004": {
    name: "Member B (Demo)",
    role: "member",
    upiId: "member.b@upi",
  },
  "22222222-2222-4222-8222-000000000005": {
    name: "Member C (Demo)",
    role: "member",
    upiId: "member.c@upi",
  },
  "22222222-2222-4222-8222-000000000006": {
    name: "Member D (Demo)",
    role: "member",
    upiId: "member.d@upi",
  },
};

function readMockProfileUpiLookup(): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  for (const [id, meta] of Object.entries(SEEDED_UPI_BY_ID)) {
    out[id] = meta.upiId;
  }
  const profiles = readJson<Record<string, { user_id?: string; upi_id?: string | null }>>(
    "unnati_mock_profiles_v1",
    {}
  );
  for (const p of Object.values(profiles)) {
    if (p?.user_id) {
      out[p.user_id] = p.upi_id?.trim() || null;
    }
  }
  return out;
}

export const MOCK_DISPUTES_STORAGE_KEY = "unnati_mock_disputes_v1";

export function readMockDisputesMap(): Record<string, DisputeRecord[]> {
  return readJson<Record<string, DisputeRecord[]>>(MOCK_DISPUTES_STORAGE_KEY, {});
}

export function writeMockDisputesMap(next: Record<string, DisputeRecord[]>): void {
  writeJson(MOCK_DISPUTES_STORAGE_KEY, next);
}

export function resolveMockOrderDispute(
  orderId: string,
  disputeId: string,
  input: DisputeResolveInput
): DisputeRecord | null {
  const map = readMockDisputesMap();
  const list = map[orderId] ?? [];
  const idx = list.findIndex((d) => d.id === disputeId);
  if (idx < 0) return null;
  const target = list[idx];
  const bonusStr = Number(input.bonusAmount || 0).toFixed(2);
  const dedStr = Number(input.deductionAmount || 0).toFixed(2);
  const updated: DisputeRecord = {
    ...target,
    status: "resolved",
    resolutionNotes: input.resolutionNotes.trim(),
    resolvedBy: "22222222-2222-4222-8222-000000000001",
    bonusAmount: bonusStr,
    deductionAmount: dedStr,
    resolvedAt: new Date().toISOString(),
  };
  map[orderId] = list.map((d, i) => (i === idx ? updated : d));
  writeMockDisputesMap(map);
  return updated;
}

function readMockDisputeCounts(): {
  total: Record<string, number>;
  open: Record<string, number>;
} {
  const all = readMockDisputesMap();
  const total: Record<string, number> = {};
  const open: Record<string, number> = {};
  for (const [oid, arr] of Object.entries(all)) {
    const items = Array.isArray(arr) ? arr : [];
    total[oid] = items.length;
    open[oid] = items.filter((d) => d.status === "open").length;
  }
  return { total, open };
}

function readMockDisputeAdjustmentsPaise(
  orderId: string
): Record<string, { bonusPaise: number; dedPaise: number }> {
  const list = readMockDisputesMap()[orderId] ?? [];
  const out: Record<string, { bonusPaise: number; dedPaise: number }> = {};
  for (const d of list) {
    if (d.status !== "resolved") continue;
    const prev = out[d.memberId] ?? { bonusPaise: 0, dedPaise: 0 };
    out[d.memberId] = {
      bonusPaise: prev.bonusPaise + Math.max(0, toPaise(d.bonusAmount ?? "0.00")),
      dedPaise: prev.dedPaise + Math.max(0, toPaise(d.deductionAmount ?? "0.00")),
    };
  }
  return out;
}

export function readMockPayoutSettlements(): Record<string, StoredPayoutSettlement> {
  return readJson<Record<string, StoredPayoutSettlement>>(PAYOUT_SETTLEMENTS_STORAGE_KEY, {});
}

function writeMockPayoutSettlements(next: Record<string, StoredPayoutSettlement>): void {
  writeJson(PAYOUT_SETTLEMENTS_STORAGE_KEY, next);
}

export interface StoredMemberQualityRecord {
  orderId: string;
  stage: string;
  memberId: string;
  memberName: string;
  phone?: string | null;
  taskName: string;
  assignedQty: number;
  gradeAQty: number;
  reworkQty: number;
  rejectedQty: number;
  checklistResults: QualityCheck[];
  defectTags: string[];
  severity: "minor" | "major" | "critical";
  notes: string;
  inspectorName: string;
  updatedAt: string;
}

export const SEEDED_ANNOUNCEMENTS: Announcement[] = [
  {
    id: "83000000-0000-4000-8000-000000000831",
    groupId: "11111111-1111-4111-8111-000000000001",
    category: "new_order",
    title: "New Festival Order: 90 Terracotta Planters",
    message:
      "GreenCraft Homes confirmed 90 Hand-Painted Terracotta Festival Planters due Dec 18. Review checklist and member split before dispatch.",
    orderId: "10000000-0000-4000-8000-000000000103",
    orderCode: "ORD-2026-103",
    createdBy: "Manglatai (Group Leader)",
    createdByRole: "leader",
    createdAt: "2026-12-03T10:30:00Z",
  },
  {
    id: "83000000-0000-4000-8000-000000000832",
    groupId: "11111111-1111-4111-8111-000000000001",
    category: "payment_received",
    title: "Buyer Payment Received for ORD-2026-101",
    message:
      "District Craft Emporium settled ₹20,400.00 for 100 Handloom Cotton Tote Sets. Payout release is open for group majority approval.",
    orderId: "10000000-0000-4000-8000-000000000101",
    orderCode: "ORD-2026-101",
    createdBy: "Manglatai (Group Leader)",
    createdByRole: "leader",
    createdAt: "2026-12-02T16:15:00Z",
  },
  {
    id: "83000000-0000-4000-8000-000000000833",
    groupId: "11111111-1111-4111-8111-000000000001",
    category: "meeting_details",
    title: "Weekly SHG Meeting — Friday 4:00 PM",
    message:
      "All members and quality checkers meet at Savitribai Community Hall on Friday at 4:00 PM to review pickle jar labelling and cotton bag stock.",
    orderId: null,
    orderCode: null,
    createdBy: "Manglatai (Group Leader)",
    createdByRole: "leader",
    createdAt: "2026-12-01T11:00:00Z",
  },
];

export interface StoredBuyerPayment {
  paymentRef: string;
  payerName: string;
  paidAmount: string;
  confirmedAt: string;
  fullyPaid?: boolean;
  installments?: BuyerPaymentRecord[];
}

export function isStoredBuyerPaymentFullyPaid(
  entry: StoredBuyerPayment | undefined
): boolean {
  if (!entry) return false;
  return entry.fullyPaid ?? true;
}

export interface StoredWorkLogEntry {
  id: string;
  orderId: string;
  assignmentId?: string;
  memberId: string;
  memberName: string;
  taskName: string;
  quantity: number;
  unitLabel: string;
  notes?: string;
  timestamp: string;
}

export interface StoredQualityInspection {
  orderId: string;
  accepted: number;
  rework: number;
  rejected: number;
  gatePassed: boolean;
  checklist?: QualityCheck[];
  defectTags?: string[];
  severity?: string;
  notes?: string;
  timestamp: string;
}

export interface StoredCostSnapshot {
  version: number;
  createdAt: string;
  orderId?: string;
  orderName: string;
  orderQuantity: number;
  totalCost: number;
  recommendedPrice: number;
  buyerOffer: number | null;
  status: string;
}

export interface StoredProposalDecision {
  status: ProposalStatus;
  approvalsReceived: number;
  yesCount: number;
  noCount: number;
  votedMemberIds: string[];
}

export interface StoredAllocationPlan {
  id: string;
  orderId?: string;
  requiredSkill: string;
  quantityRequired: number;
  dueDate: string;
  allocatedTotal: number;
  shortfallQuantity: number;
  assignments: Array<{
    memberId: string;
    memberName: string;
    assignedQuantity: number;
    dueDate: string;
    status: string;
  }>;
  approvedAt: string;
}

export interface StoredEvidenceProof {
  id: string;
  orderId: string;
  orderTitle: string;
  proofType: string;
  caption: string;
  fileName: string;
  mimeType: string;
  originalBytes: number;
  compressedBytes: number;
  imageDataUrl?: string;
  uploadedByRole?: string;
  timestamp: string;
}

// In-memory fallback so Vitest / SSR environments without window.localStorage still persist state within a test run.
const memoryStore = new Map<string, string>();

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw =
      typeof window !== "undefined" && window.localStorage
        ? window.localStorage.getItem(key)
        : memoryStore.get(key) ?? null;
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  const serialized = JSON.stringify(value);
  memoryStore.set(key, serialized);
  if (typeof window !== "undefined" && window.localStorage) {
    try {
      window.localStorage.setItem(key, serialized);
    } catch {
      // Ignore storage quota errors
    }
  }
}

export function clearAllMockStoreData(): void {
  const keys = [
    CREATED_ORDERS_STORAGE_KEY,
    BUYER_PAYMENTS_STORAGE_KEY,
    PAYOUT_APPROVALS_STORAGE_KEY,
    WORK_LOGS_STORAGE_KEY,
    QUALITY_INSPECTIONS_STORAGE_KEY,
    COSTING_SNAPSHOTS_STORAGE_KEY,
    CREATED_PROPOSALS_STORAGE_KEY,
    PROPOSAL_DECISIONS_STORAGE_KEY,
    ALLOCATION_PLANS_STORAGE_KEY,
    EVIDENCE_PROOFS_STORAGE_KEY,
    MOCK_AGENT_EVENTS_STORAGE_KEY,
    MOCK_MEMBERS_STORAGE_KEY,
    MOCK_REWORK_RESOLVED_STORAGE_KEY,
    ORDER_COSTING_STORAGE_KEY,
    MEMBER_QUALITY_STORAGE_KEY,
    PAYOUT_SETTLEMENTS_STORAGE_KEY,
    ANNOUNCEMENTS_STORAGE_KEY,
    MOCK_DISPUTES_STORAGE_KEY,
    QUALITY_PILOT_STORAGE_KEY,
  ];
  for (const k of keys) {
    memoryStore.delete(k);
    if (typeof window !== "undefined" && window.localStorage) {
      try {
        window.localStorage.removeItem(k);
      } catch {
        // Ignore storage errors
      }
    }
  }
  clearDismissedAnnouncements();
  clearWorkOfferResponses();
  clearPilotCheckStore();
}

export function readMockCreatedOrders(): Order[] {
  return readJson<Order[]>(CREATED_ORDERS_STORAGE_KEY, []);
}

export function writeMockCreatedOrders(next: Order[]): void {
  writeJson(CREATED_ORDERS_STORAGE_KEY, next);
}

export function readMockBuyerPayments(): Record<string, StoredBuyerPayment> {
  return readJson<Record<string, StoredBuyerPayment>>(BUYER_PAYMENTS_STORAGE_KEY, {});
}

export function writeMockBuyerPayments(next: Record<string, StoredBuyerPayment>): void {
  writeJson(BUYER_PAYMENTS_STORAGE_KEY, next);
}

export function readMockPayoutApprovals(): Record<string, boolean> {
  return readJson<Record<string, boolean>>(PAYOUT_APPROVALS_STORAGE_KEY, {});
}

export function writeMockPayoutApprovals(next: Record<string, boolean>): void {
  writeJson(PAYOUT_APPROVALS_STORAGE_KEY, next);
}

export function readMockWorkLogs(): StoredWorkLogEntry[] {
  return readJson<StoredWorkLogEntry[]>(WORK_LOGS_STORAGE_KEY, []);
}

export function appendMockWorkLog(
  payload: WorkLogInput,
  id: string
): StoredWorkLogEntry {
  const logs = readMockWorkLogs();
  const baseOrder = getAllMockOrdersHydrated().find((o) => o.id === payload.orderId);
  const orderedQty =
    baseOrder?.items.reduce((sum, it) => sum + (it.quantity || 0), 0) ||
    MOCK_READINESS[payload.orderId]?.ordered_quantity ||
    0;
  const qty = Math.max(1, Math.round(payload.quantity));
  if (orderedQty > 0) {
    const existingAdded = logs
      .filter((w) => w.orderId === payload.orderId)
      .reduce((sum, w) => sum + Math.max(0, w.quantity), 0);
    if (existingAdded + qty > orderedQty) {
      throw new Error(
        `Logged production (${existingAdded + qty}) cannot exceed order quantity (${orderedQty}).`
      );
    }
  }
  const entry: StoredWorkLogEntry = {
    id,
    orderId: payload.orderId,
    assignmentId: payload.assignmentId,
    memberId: payload.memberId,
    memberName: payload.memberId === "22222222-2222-4222-8222-000000000002"
      ? "SHG Member (Demo)"
      : payload.memberId === "22222222-2222-4222-8222-000000000001"
      ? "Group Coordinator (Demo)"
      : "SHG Member",
    taskName: payload.taskName,
    quantity: qty,
    unitLabel: payload.unitLabel || "units",
    notes: payload.notes,
    timestamp: new Date().toISOString(),
  };
  writeJson(WORK_LOGS_STORAGE_KEY, [entry, ...logs]);
  const allMockOrders = [...MOCK_ORDERS, ...readMockCreatedOrders()];
  const targetOrder = allMockOrders.find((o) => o.id === payload.orderId);
  const totalOrderUnits = targetOrder
    ? targetOrder.items.reduce((s, it) => s + (Number(it.quantity) || 0), 0)
    : Math.max(1, entry.quantity);
  applyLocalWorkLogMaterialDeduction(payload.orderId, entry.quantity, totalOrderUnits);
  appendMockAgentEvent({
    id: `evt-wl-${Date.now()}`,
    orderId: payload.orderId,
    agentName: "Work Log Helper",
    eventType: "work_log_recorded",
    stepTitle: `Logged ${entry.quantity} ${entry.unitLabel} for ${entry.taskName}`,
    plainExplanation: `Recorded ${entry.quantity} ${entry.unitLabel} completed (${entry.taskName}).`,
    status: "completed",
    timestamp: entry.timestamp,
  });
  return entry;
}

export function readMockQualityInspections(): Record<string, StoredQualityInspection> {
  return readJson<Record<string, StoredQualityInspection>>(
    QUALITY_INSPECTIONS_STORAGE_KEY,
    {}
  );
}

export function saveMockQualityInspection(
  orderId: string,
  insp: Omit<StoredQualityInspection, "orderId" | "timestamp">
): StoredQualityInspection {
  const map = readMockQualityInspections();
  const record: StoredQualityInspection = {
    ...insp,
    orderId,
    timestamp: new Date().toISOString(),
  };
  map[orderId] = record;
  writeJson(QUALITY_INSPECTIONS_STORAGE_KEY, map);
  appendMockAgentEvent({
    id: `evt-qc-${Date.now()}`,
    orderId,
    agentName: "Quality Monitor",
    eventType: record.gatePassed ? "quality_passed" : "quality_rework_flagged",
    stepTitle: record.gatePassed
      ? `Quality check passed (${record.accepted} accepted)`
      : `Quality rework flagged (${record.rework} rework, ${record.rejected} rejected)`,
    plainExplanation: record.gatePassed
      ? `All required checks passed with ${record.accepted} accepted units.`
      : `${record.accepted} accepted, ${record.rework} rework, ${record.rejected} rejected.`,
    status: record.gatePassed ? "completed" : "waiting_human",
    requiresApproval: !record.gatePassed,
    timestamp: record.timestamp,
  });
  return record;
}

export function readMockCostingSnapshots(orderKey = "default"): StoredCostSnapshot[] {
  const all = readJson<Record<string, StoredCostSnapshot[]>>(
    COSTING_SNAPSHOTS_STORAGE_KEY,
    {}
  );
  return all[orderKey] ?? [];
}

export function saveMockCostingSnapshot(
  snapshot: StoredCostSnapshot,
  orderKey?: string
): StoredCostSnapshot[] {
  const resolvedKey = orderKey || snapshot.orderId || "default";
  const all = readJson<Record<string, StoredCostSnapshot[]>>(
    COSTING_SNAPSHOTS_STORAGE_KEY,
    {}
  );
  const existing = all[resolvedKey] ?? [];
  const next = [snapshot, ...existing];
  all[resolvedKey] = next;
  writeJson(COSTING_SNAPSHOTS_STORAGE_KEY, all);
  return next;
}

export function readMockCreatedProposals(): Proposal[] {
  return readJson<Proposal[]>(CREATED_PROPOSALS_STORAGE_KEY, []);
}

export function appendMockCreatedProposal(proposal: Proposal): Proposal {
  const existing = readMockCreatedProposals();
  writeJson(CREATED_PROPOSALS_STORAGE_KEY, [proposal, ...existing]);
  appendMockAgentEvent({
    id: `evt-prop-${Date.now()}`,
    orderId: proposal.orderId,
    orderTitle: proposal.orderName,
    agentName: "Pricing Helper",
    eventType: "proposal_created",
    stepTitle: `Created proposal: ${proposal.title}`,
    plainExplanation: proposal.plainExplanation,
    status: "waiting_human",
    requiresApproval: true,
    timestamp: proposal.createdAt,
  });
  return proposal;
}

export function readMockProposalDecisions(): Record<string, StoredProposalDecision> {
  return readJson<Record<string, StoredProposalDecision>>(
    PROPOSAL_DECISIONS_STORAGE_KEY,
    {}
  );
}

export function getAllMockProposals(): Proposal[] {
  const created = readMockCreatedProposals();
  const decisions = readMockProposalDecisions();
  const merged = [...created, ...MOCK_PROPOSALS];
  return merged.map((prop) => {
    const ov = decisions[prop.id];
    if (!ov) return prop;
    return {
      ...prop,
      status: ov.status,
      approvalsReceived: ov.approvalsReceived,
    };
  });
}

export function applyMockProposalDecision(
  proposalId: string,
  decision: "approved" | "rejected"
): Proposal {
  const all = getAllMockProposals();
  const target = all.find((p) => p.id === proposalId) ?? MOCK_PROPOSALS[0];
  const decisions = readMockProposalDecisions();
  const prev = decisions[proposalId];
  const nextApprovals =
    decision === "approved"
      ? Math.max((prev?.approvalsReceived ?? target.approvalsReceived) + 1, target.approvalsRequired)
      : prev?.approvalsReceived ?? target.approvalsReceived;

  decisions[proposalId] = {
    status: decision,
    approvalsReceived: nextApprovals,
    yesCount: decision === "approved" ? nextApprovals : prev?.yesCount ?? target.approvalsReceived,
    noCount: decision === "rejected" ? (prev?.noCount ?? 0) + 1 : prev?.noCount ?? 0,
    votedMemberIds: prev?.votedMemberIds ?? [],
  };
  writeJson(PROPOSAL_DECISIONS_STORAGE_KEY, decisions);

  if (decision === "approved" && target.type === "payout_release" && target.orderId) {
    const approvedMap = readMockPayoutApprovals();
    approvedMap[target.orderId] = true;
    writeMockPayoutApprovals(approvedMap);
  }

  return {
    ...target,
    id: proposalId,
    status: decision,
    approvalsReceived: nextApprovals,
  };
}

export function applyMockSmsApproval(params: {
  proposalId: string;
  memberId: string;
  smsText: string;
  eligibleMembersCount?: number;
}): {
  proposalId: string;
  memberId: string;
  decision: ApprovalDecision;
  quorumStatus: ProposalStatus;
  quorumReached: boolean;
  yesCount: number;
  noCount: number;
  requiredApprovals: number;
  totalEligibleMembers: number;
  pendingCount: number;
} {
  const all = getAllMockProposals();
  const target = all.find((p) => p.id === params.proposalId) ?? MOCK_PROPOSALS[0];
  const parsed = parseApprovalSmsLocally(params.smsText);
  const decisions = readMockProposalDecisions();
  const prev = decisions[params.proposalId];

  const totalEligible = Math.max(
    params.eligibleMembersCount ?? 6,
    target.approvalsRequired * 2 - 2
  );
  const required = Math.max(target.approvalsRequired, Math.floor(totalEligible / 2) + 1);

  const votedIds = new Set(prev?.votedMemberIds ?? []);
  let yesCount = prev?.yesCount ?? target.approvalsReceived;
  let noCount = prev?.noCount ?? 0;

  if (parsed.decision !== "invalid" && !votedIds.has(params.memberId)) {
    votedIds.add(params.memberId);
    if (parsed.decision === "approved") yesCount += 1;
    if (parsed.decision === "rejected") noCount += 1;
  }

  let quorumStatus: ProposalStatus = prev?.status ?? target.status;
  if (quorumStatus === "pending") {
    if (yesCount >= required) {
      quorumStatus = "approved";
    } else if (noCount > totalEligible - required) {
      quorumStatus = "rejected";
    }
  }

  decisions[params.proposalId] = {
    status: quorumStatus,
    approvalsReceived: yesCount,
    yesCount,
    noCount,
    votedMemberIds: Array.from(votedIds),
  };
  writeJson(PROPOSAL_DECISIONS_STORAGE_KEY, decisions);

  if (quorumStatus === "approved" && target.type === "payout_release" && target.orderId) {
    const approvedMap = readMockPayoutApprovals();
    approvedMap[target.orderId] = true;
    writeMockPayoutApprovals(approvedMap);
  }

  return {
    proposalId: params.proposalId,
    memberId: params.memberId,
    decision: parsed.decision,
    quorumStatus,
    quorumReached: quorumStatus === "approved",
    yesCount,
    noCount,
    requiredApprovals: required,
    totalEligibleMembers: totalEligible,
    pendingCount: Math.max(0, totalEligible - yesCount - noCount),
  };
}

export function readMockAllocationPlans(): Record<string, StoredAllocationPlan> {
  return readJson<Record<string, StoredAllocationPlan>>(
    ALLOCATION_PLANS_STORAGE_KEY,
    {}
  );
}

export function saveMockAllocationPlan(plan: StoredAllocationPlan): StoredAllocationPlan {
  const map = readMockAllocationPlans();
  const key = plan.orderId || plan.id;
  map[key] = plan;
  writeJson(ALLOCATION_PLANS_STORAGE_KEY, map);
  appendMockAgentEvent({
    id: `evt-alloc-${Date.now()}`,
    orderId: plan.orderId,
    agentName: "Allocation Helper",
    eventType: "allocation_approved",
    stepTitle: `Published ${plan.assignments.length} task cards (${plan.allocatedTotal}/${plan.quantityRequired} units)`,
    plainExplanation: `Allocated ${plan.allocatedTotal} units across ${plan.assignments.length} SHG members.`,
    status: "completed",
    timestamp: plan.approvedAt,
  });
  return plan;
}

export const MOCK_EVIDENCE_MAX_ITEMS = 15;
let evidenceQuotaNoticeCount = 0;

export function consumeMockEvidenceQuotaNotice(): number {
  const count = evidenceQuotaNoticeCount;
  evidenceQuotaNoticeCount = 0;
  return count;
}

export function readMockEvidenceProofs(): StoredEvidenceProof[] {
  return readJson<StoredEvidenceProof[]>(EVIDENCE_PROOFS_STORAGE_KEY, []);
}

export function appendMockEvidenceProof(proof: StoredEvidenceProof): StoredEvidenceProof[] {
  const existing = readMockEvidenceProofs();
  let next = [proof, ...existing].slice(0, MOCK_EVIDENCE_MAX_ITEMS);
  memoryStore.set(EVIDENCE_PROOFS_STORAGE_KEY, JSON.stringify(next));

  if (typeof window !== "undefined" && window.localStorage) {
    let persisted = false;
    let candidate = next.map((item) => ({ ...item }));
    while (!persisted && candidate.length > 0) {
      try {
        window.localStorage.setItem(EVIDENCE_PROOFS_STORAGE_KEY, JSON.stringify(candidate));
        next = candidate;
        memoryStore.set(EVIDENCE_PROOFS_STORAGE_KEY, JSON.stringify(candidate));
        persisted = true;
      } catch {
        // Evict oldest thumbnail data first, then drop oldest entry if still tight
        const oldestWithImgIdx = (() => {
          for (let i = candidate.length - 1; i >= 1; i -= 1) {
            if (candidate[i].imageDataUrl) return i;
          }
          return -1;
        })();
        if (oldestWithImgIdx >= 1) {
          candidate[oldestWithImgIdx] = { ...candidate[oldestWithImgIdx], imageDataUrl: "" };
          evidenceQuotaNoticeCount += 1;
        } else if (candidate.length > 1) {
          candidate = candidate.slice(0, candidate.length - 1);
          evidenceQuotaNoticeCount += 1;
        } else {
          // Even single newest entry exceeds storage quota -> keep metadata cleanly without crashing
          candidate[0] = { ...candidate[0], imageDataUrl: "" };
          evidenceQuotaNoticeCount += 1;
          try {
            window.localStorage.setItem(EVIDENCE_PROOFS_STORAGE_KEY, JSON.stringify(candidate));
            next = candidate;
            memoryStore.set(EVIDENCE_PROOFS_STORAGE_KEY, JSON.stringify(candidate));
          } catch {
            throw new Error("Browser storage quota exceeded while saving evidence proof.");
          }
          persisted = true;
        }
      }
    }
  }
  return next;
}

export function readMockAgentEvents(): AgentEvent[] {
  const custom = readJson<AgentEvent[]>(MOCK_AGENT_EVENTS_STORAGE_KEY, []);
  return [...custom, ...MOCK_AGENT_EVENTS];
}

export function appendMockAgentEvent(event: AgentEvent): void {
  const custom = readJson<AgentEvent[]>(MOCK_AGENT_EVENTS_STORAGE_KEY, []);
  writeJson(MOCK_AGENT_EVENTS_STORAGE_KEY, [event, ...custom].slice(0, 50));
}

export function readMockOrderCostings(): Record<string, StoredOrderCostMetrics> {
  return readJson<Record<string, StoredOrderCostMetrics>>(ORDER_COSTING_STORAGE_KEY, {});
}

export function saveMockSimpleCosting(payload: SimpleCostingPayload): SimpleCostingResult {
  const qty = Math.max(1, Math.round(Number(payload.order_quantity) || 1));
  const materialPaise = Math.max(0, toPaise(payload.material_cost));
  const labourHours = Math.max(0, Number(payload.labour_hours) || 0);
  const hourlyRatePaise = Math.max(0, toPaise(payload.hourly_rate));
  const totalLabourPaise =
    payload.labour_total_override != null
      ? Math.max(0, toPaise(payload.labour_total_override))
      : toPaise(labourHours * fromPaise(hourlyRatePaise));
  const overheadPaise = Math.max(0, toPaise(payload.overhead_cost));
  const leaderFeePaise = Math.max(0, toPaise(payload.leader_coordination_fee ?? 0));
  const qcFeePaise = Math.max(0, toPaise(payload.qc_inspection_fee ?? 0));
  const totalCostPaise = materialPaise + totalLabourPaise + overheadPaise + leaderFeePaise + qcFeePaise;
  const markupPct = Math.max(0, Number(payload.markup_percent) || 0);
  const markupAmountPaise = Math.round((totalCostPaise * markupPct) / 100 + 1e-9);
  const fairQuotePaise = totalCostPaise + markupAmountPaise;
  const projectedProfitPaise = fairQuotePaise - totalCostPaise;
  const profitMarginPct =
    fairQuotePaise > 0 ? ((projectedProfitPaise / fairQuotePaise) * 100).toFixed(2) : "0.00";
  const pieceRatePaise = Math.round(totalLabourPaise / qty + 1e-9);
  const materialPerUnitPaise = Math.round(materialPaise / qty + 1e-9);
  const dailyWagePaise = hourlyRatePaise * 8;
  const minWageCompliant = dailyWagePaise >= 48000;

  let buyerOfferStr: string | null = null;
  let buyerOfferProfitStr: string | null = null;
  let buyerOfferShortfallStr: string | null = null;
  let buyerOfferWarning = false;
  if (payload.buyer_offer !== null && payload.buyer_offer !== undefined) {
    const offerPaise = Math.max(0, toPaise(payload.buyer_offer));
    buyerOfferStr = fromPaise(offerPaise).toFixed(2);
    buyerOfferProfitStr = fromPaise(offerPaise - totalCostPaise).toFixed(2);
    buyerOfferShortfallStr = fromPaise(Math.max(0, fairQuotePaise - offerPaise)).toFixed(2);
    buyerOfferWarning = offerPaise < fairQuotePaise;
  }

  const pieceRate = fromPaise(pieceRatePaise).toFixed(2);
  const materialCostPerUnit = fromPaise(materialPerUnitPaise).toFixed(2);
  const totalCost = fromPaise(totalCostPaise).toFixed(2);
  const fairQuote = fromPaise(fairQuotePaise).toFixed(2);
  const projectedGroupProfit = fromPaise(projectedProfitPaise).toFixed(2);
  const leaderCoordinationFee = fromPaise(leaderFeePaise).toFixed(2);
  const qcInspectionFee = fromPaise(qcFeePaise).toFixed(2);

  if (payload.order_id) {
    const all = readMockOrderCostings();
    all[payload.order_id] = {
      orderId: payload.order_id,
      orderQuantity: qty,
      pieceRate,
      materialCostPerUnit,
      totalCost,
      fairQuote,
      projectedGroupProfit,
      leaderCoordinationFee,
      qcInspectionFee,
    };
    writeJson(ORDER_COSTING_STORAGE_KEY, all);
  }

  return {
    order_id: payload.order_id ?? null,
    order_quantity: qty,
    material_cost: fromPaise(materialPaise).toFixed(2),
    labour_hours: labourHours.toFixed(2),
    hourly_rate: fromPaise(hourlyRatePaise).toFixed(2),
    total_labour_cost: fromPaise(totalLabourPaise).toFixed(2),
    overhead_cost: fromPaise(overheadPaise).toFixed(2),
    leader_coordination_fee: leaderCoordinationFee,
    qc_inspection_fee: qcInspectionFee,
    total_cost: totalCost,
    markup_percent: markupPct.toFixed(2),
    markup_amount: fromPaise(markupAmountPaise).toFixed(2),
    fair_quote: fairQuote,
    projected_group_profit: projectedGroupProfit,
    profit_margin_percent: profitMarginPct,
    piece_rate: pieceRate,
    material_cost_per_unit: materialCostPerUnit,
    daily_wage_equivalent: fromPaise(dailyWagePaise).toFixed(2),
    min_wage_compliant: minWageCompliant,
    buyer_offer: buyerOfferStr,
    buyer_offer_profit: buyerOfferProfitStr,
    buyer_offer_shortfall: buyerOfferShortfallStr,
    buyer_offer_warning: buyerOfferWarning,
  };
}

function resolveMockOrderCostMetrics(order: Order | undefined): {
  pieceRate: string;
  materialCostPerUnit: string;
  totalCost: string;
  fairQuote: string;
  projectedGroupProfit: string;
} {
  if (!order) {
    return {
      pieceRate: "70.00",
      materialCostPerUnit: "80.00",
      totalCost: "0.00",
      fairQuote: "0.00",
      projectedGroupProfit: "0.00",
    };
  }
  const stored = readMockOrderCostings()[order.id];
  if (stored) {
    return stored;
  }
  const qty = Math.max(
    1,
    order.items.reduce((sum, it) => sum + (it.quantity || 0), 0) || 1
  );
  const fairQuotePaise = toPaise(order.fairQuote || order.totalAmount || "0");
  const seededCostDefaults: Record<string, { pieceRate: string; matPerUnit: string; totalCost: string; profit: string }> = {
    "10000000-0000-4000-8000-000000000101": {
      pieceRate: "70.00",
      matPerUnit: "80.00",
      totalCost: "17000.00",
      profit: "3400.00",
    },
    "10000000-0000-4000-8000-000000000102": {
      pieceRate: "75.00",
      matPerUnit: "95.00",
      totalCost: "21600.00",
      profit: "4800.00",
    },
    "10000000-0000-4000-8000-000000000103": {
      pieceRate: "65.00",
      matPerUnit: "55.00",
      totalCost: "12600.00",
      profit: "3150.00",
    },
  };
  const preset = seededCostDefaults[order.id];
  if (preset) {
    return {
      pieceRate: order.pieceRate || preset.pieceRate,
      materialCostPerUnit: order.materialCostPerUnit || preset.matPerUnit,
      totalCost: order.totalCost || preset.totalCost,
      fairQuote: order.fairQuote || fromPaise(fairQuotePaise).toFixed(2),
      projectedGroupProfit: order.projectedGroupProfit || preset.profit,
    };
  }
  const totalCostPaise = Math.round(fairQuotePaise / 1.2 + 1e-9);
  const labourPaise = Math.round(totalCostPaise * 0.45 + 1e-9);
  const matPaise = Math.round(totalCostPaise * 0.45 + 1e-9);
  return {
    pieceRate: order.pieceRate || fromPaise(Math.round(labourPaise / qty + 1e-9)).toFixed(2),
    materialCostPerUnit:
      order.materialCostPerUnit || fromPaise(Math.round(matPaise / qty + 1e-9)).toFixed(2),
    totalCost: order.totalCost || fromPaise(totalCostPaise).toFixed(2),
    fairQuote: order.fairQuote || fromPaise(fairQuotePaise).toFixed(2),
    projectedGroupProfit:
      order.projectedGroupProfit || fromPaise(fairQuotePaise - totalCostPaise).toFixed(2),
  };
}

function readMockMemberQualityStore(): Record<string, StoredMemberQualityRecord> {
  return readJson<Record<string, StoredMemberQualityRecord>>(MEMBER_QUALITY_STORAGE_KEY, {});
}

function resolveMockLinkedMembers(orderId: string): Array<{
  memberId: string;
  memberName: string;
  phone?: string | null;
  taskName: string;
  assignedQty: number;
  defaultGradeA: number;
  defaultRework: number;
  defaultRejected: number;
}> {
  const byId = new Map<
    string,
    {
      memberId: string;
      memberName: string;
      phone?: string | null;
      taskName: string;
      assignedQty: number;
      defaultGradeA: number;
      defaultRework: number;
      defaultRejected: number;
    }
  >();

  const allocPlan = readMockAllocationPlans()[orderId];
  if (allocPlan) {
    for (const a of allocPlan.assignments) {
      byId.set(a.memberId, {
        memberId: a.memberId,
        memberName: a.memberName,
        taskName: allocPlan.requiredSkill || "Production task",
        assignedQty: Math.max(0, Math.round(a.assignedQuantity || 0)),
        defaultGradeA: 0,
        defaultRework: 0,
        defaultRejected: 0,
      });
    }
  } else {
    const seededPayout = MOCK_PAYOUTS[orderId];
    if (seededPayout?.items?.length) {
      for (const item of seededPayout.items) {
        const assigned = Math.max(
          item.logged_quantity,
          item.accepted_quantity + item.rework_quantity + item.rejected_quantity
        );
        byId.set(item.member_id, {
          memberId: item.member_id,
          memberName: item.member_name,
          taskName: item.task_name,
          assignedQty: assigned,
          defaultGradeA: item.accepted_quantity,
          defaultRework: item.rework_quantity,
          defaultRejected: item.rejected_quantity,
        });
      }
    }
  }

  const loggedByMember = new Map<
    string,
    { memberName: string; taskName: string; loggedTotal: number }
  >();
  for (const log of readMockWorkLogs()) {
    if (log.orderId !== orderId) continue;
    const prevLog = loggedByMember.get(log.memberId);
    const qty = Math.max(0, Math.round(log.quantity || 0));
    if (prevLog) {
      prevLog.loggedTotal += qty;
    } else {
      loggedByMember.set(log.memberId, {
        memberName: log.memberName,
        taskName: log.taskName || "Production task",
        loggedTotal: qty,
      });
    }
  }

  for (const [mid, loggedMeta] of loggedByMember.entries()) {
    const prev = byId.get(mid);
    if (prev) {
      prev.assignedQty = Math.max(prev.assignedQty, loggedMeta.loggedTotal);
    } else {
      byId.set(mid, {
        memberId: mid,
        memberName: loggedMeta.memberName,
        taskName: loggedMeta.taskName,
        assignedQty: loggedMeta.loggedTotal,
        defaultGradeA: 0,
        defaultRework: 0,
        defaultRejected: 0,
      });
    }
  }

  return Array.from(byId.values());
}

export function getMockOrderMemberQuality(
  orderId: string,
  stage = "Final Quality Check"
): OrderMemberQualityResponse {
  const order = getAllMockOrdersHydrated().find((o) => o.id === orderId);
  const costMetrics = resolveMockOrderCostMetrics(order);
  const store = readMockMemberQualityStore();
  const legacyInsp = readMockQualityInspections()[orderId];
  const linked = resolveMockLinkedMembers(orderId);
  const defaultChecklist: QualityCheck[] = (order?.items[0]?.qualityChecklist ?? []).map((c) => ({
    ...c,
  }));

  const pieceRateNum = Number(costMetrics.pieceRate) || 0;
  const matPerUnitNum = Number(costMetrics.materialCostPerUnit) || 0;

  let totalAssigned = 0;
  let totalGradeA = 0;
  let totalRework = 0;
  let totalRejected = 0;
  let totalGradeAPayPaise = 0;
  let totalReworkHeldPaise = 0;
  let totalRejectedStipendPaise = 0;
  let totalPayableNowPaise = 0;
  let totalRejectedMatLossPaise = 0;
  let allRequiredPassed = linked.length > 0;

  const memberInspections: MemberQualityInspectionItem[] = [];
  const summaryRows: MemberQualitySummaryRow[] = [];

  for (const m of linked) {
    const key = `${orderId}::${stage}::${m.memberId}`;
    let saved: StoredMemberQualityRecord | undefined = store[key];
    if (!saved) {
      const stagePriority = [
        "before_dispatch",
        "during_production",
        "before_production",
        "Final Quality Check",
      ];
      for (const candidateStage of stagePriority) {
        const candidate = store[`${orderId}::${candidateStage}::${m.memberId}`];
        if (candidate) {
          saved = candidate;
          break;
        }
      }
      if (!saved) {
        saved = Object.values(store).find(
          (rec) => rec.orderId === orderId && rec.memberId === m.memberId
        );
      }
    }
    const legacyPassed = Boolean(!saved && legacyInsp?.gatePassed);
    const gradeA = saved
      ? Math.min(saved.gradeAQty, m.assignedQty)
      : legacyPassed
      ? m.assignedQty
      : m.defaultGradeA;
    const rework = saved
      ? Math.min(saved.reworkQty, Math.max(0, m.assignedQty - gradeA))
      : legacyPassed
      ? 0
      : m.defaultRework;
    const rejected = saved
      ? Math.min(saved.rejectedQty, Math.max(0, m.assignedQty - gradeA - rework))
      : legacyPassed
      ? 0
      : m.defaultRejected;
    const checklist = saved?.checklistResults?.length
      ? saved.checklistResults
      : defaultChecklist.map((c) => ({
          ...c,
          passed: legacyPassed ? true : c.passed ?? (order?.qualityPassed ? true : false),
        }));

    if (checklist.some((c) => c.required && c.passed !== true)) {
      allRequiredPassed = false;
    }

    const payout = calculateMemberQualityPayoutPaise({
      assignedQty: m.assignedQty,
      gradeAQty: gradeA,
      reworkQty: rework,
      rejectedQty: rejected,
      pieceRate: pieceRateNum,
      materialCostPerUnit: matPerUnitNum,
    });

    totalAssigned += payout.assignedQty;
    totalGradeA += payout.gradeAQty;
    totalRework += payout.reworkQty;
    totalRejected += payout.rejectedQty;
    totalGradeAPayPaise += toPaise(payout.gradeAPay);
    totalReworkHeldPaise += toPaise(payout.reworkHeldPotential);
    totalRejectedStipendPaise += toPaise(payout.rejectedStipendPay);
    totalPayableNowPaise += toPaise(payout.totalPayableNow);
    totalRejectedMatLossPaise += toPaise(payout.rejectedMaterialLoss);

    const payoutFormatted = {
      assigned_qty: payout.assignedQty,
      grade_a_qty: payout.gradeAQty,
      rework_qty: payout.reworkQty,
      rejected_qty: payout.rejectedQty,
      uninspected_qty: payout.uninspectedQty,
      piece_rate: costMetrics.pieceRate,
      material_cost_per_unit: costMetrics.materialCostPerUnit,
      grade_a_pay: payout.gradeAPay.toFixed(2),
      rework_payable_now: "0.00",
      rework_held_potential: payout.reworkHeldPotential.toFixed(2),
      rejection_allowance_cap: payout.rejectionAllowanceCap,
      stipend_eligible_rejected: payout.stipendEligibleRejected,
      uncapped_excess_rejected: payout.uncappedExcessRejected,
      stipend_rate_per_unit: payout.stipendRatePerUnit.toFixed(2),
      rejected_stipend_pay: payout.rejectedStipendPay.toFixed(2),
      total_payable_now: payout.totalPayableNow.toFixed(2),
      rejected_material_loss: payout.rejectedMaterialLoss.toFixed(2),
      total_rejection_impact: payout.totalRejectionImpact.toFixed(2),
    };

    const resolvedTaskName = saved?.taskName || m.taskName || "Stitching & Tailoring";
    const rowStatus: "passed" | "needs_rework" | "pending" =
      payout.reworkQty > 0
        ? "needs_rework"
        : payout.uninspectedQty === 0 && payout.gradeAQty > 0
        ? "passed"
        : "pending";

    summaryRows.push({
      member_id: m.memberId,
      member_name: m.memberName,
      phone: m.phone ?? null,
      task_name: resolvedTaskName,
      status: rowStatus,
      assigned_qty: payout.assignedQty,
      grade_a_qty: payout.gradeAQty,
      rework_qty: payout.reworkQty,
      rejected_qty: payout.rejectedQty,
      uninspected_qty: payout.uninspectedQty,
      grade_a_pay: payoutFormatted.grade_a_pay,
      rework_held_potential: payoutFormatted.rework_held_potential,
      rejected_stipend_pay: payoutFormatted.rejected_stipend_pay,
      total_payable_now: payoutFormatted.total_payable_now,
      rejected_material_loss: payoutFormatted.rejected_material_loss,
    });

    memberInspections.push({
      member_id: m.memberId,
      member_name: m.memberName,
      phone: m.phone ?? null,
      task_name: resolvedTaskName,
      stage: saved?.stage ?? stage,
      assigned_qty: payout.assignedQty,
      grade_a_qty: payout.gradeAQty,
      rework_qty: payout.reworkQty,
      rejected_qty: payout.rejectedQty,
      checklist_results: checklist,
      defect_tags: saved?.defectTags ?? [],
      severity: saved?.severity ?? "minor",
      notes: saved?.notes ?? "",
      inspector_name: saved?.inspectorName ?? "Quality Checker",
      updated_at: saved?.updatedAt ?? null,
      payout: payoutFormatted,
    });
  }

  const totalInspected = totalGradeA + totalRework + totalRejected;
  const totalUninspected = Math.max(0, totalAssigned - totalInspected);
  const totalRejectionImpactPaise = totalRejectedMatLossPaise + totalRejectedStipendPaise;
  const projectedProfitPaise = toPaise(costMetrics.projectedGroupProfit);
  const revisedProfitPaise = projectedProfitPaise - totalRejectionImpactPaise;
  const rejectionRatePct =
    totalAssigned > 0 ? ((totalRejected / totalAssigned) * 100).toFixed(1) : "0.0";
  const batchQualityPassPct =
    totalAssigned > 0 ? ((totalGradeA / totalAssigned) * 100).toFixed(1) : "0.0";
  const orderQty = order?.items.reduce((s, it) => s + (it.quantity || 0), 0) || totalAssigned;
  const qualityPassed =
    linked.length > 0 &&
    allRequiredPassed &&
    totalRework === 0 &&
    totalUninspected === 0 &&
    totalGradeA >= Math.max(1, orderQty - totalRejected) &&
    totalGradeA > 0;

  return {
    order_id: orderId,
    order_title: order?.title ?? "SHG Order",
    unit: order?.items[0]?.unit.abbreviation ?? order?.items[0]?.unit.label ?? "units",
    stage,
    piece_rate: costMetrics.pieceRate,
    material_cost_per_unit: costMetrics.materialCostPerUnit,
    projected_group_profit: costMetrics.projectedGroupProfit,
    quality_passed: qualityPassed,
    overall_summary: {
      total_assigned: totalAssigned,
      total_inspected: totalInspected,
      total_grade_a: totalGradeA,
      total_rework: totalRework,
      total_rejected: totalRejected,
      total_uninspected: totalUninspected,
      batch_quality_pass_pct: batchQualityPassPct,
      rejection_rate_pct: rejectionRatePct,
      rejection_rate_percent: rejectionRatePct,
      total_grade_a_pay: fromPaise(totalGradeAPayPaise).toFixed(2),
      total_rework_held: fromPaise(totalReworkHeldPaise).toFixed(2),
      total_rejected_stipend: fromPaise(totalRejectedStipendPaise).toFixed(2),
      total_member_payout_now: fromPaise(totalPayableNowPaise).toFixed(2),
      total_rejected_material_loss: fromPaise(totalRejectedMatLossPaise).toFixed(2),
      total_rejection_impact: fromPaise(totalRejectionImpactPaise).toFixed(2),
      projected_group_profit: costMetrics.projectedGroupProfit,
      adjusted_group_profit: fromPaise(revisedProfitPaise).toFixed(2),
      revised_group_profit: fromPaise(revisedProfitPaise).toFixed(2),
      member_rows: summaryRows,
    },
    member_inspections: memberInspections,
  };
}

export function stripFinancialsForQualityRole(
  res: OrderMemberQualityResponse,
  callerRole = "quality_checker"
): OrderMemberQualityResponse {
  if (callerRole === "leader") {
    return res;
  }
  return {
    ...res,
    piece_rate: null,
    material_cost_per_unit: null,
    projected_group_profit: null,
    overall_summary: {
      ...res.overall_summary,
      total_grade_a_pay: null,
      total_rework_held: null,
      total_rejected_stipend: null,
      total_member_payout_now: null,
      total_rejected_material_loss: null,
      total_rejection_impact: null,
      projected_group_profit: null,
      adjusted_group_profit: null,
      revised_group_profit: null,
      member_rows: res.overall_summary.member_rows.map((r) => ({
        ...r,
        grade_a_pay: null,
        rework_held_potential: null,
        rejected_stipend_pay: null,
        total_payable_now: null,
        rejected_material_loss: null,
      })),
    },
    member_inspections: res.member_inspections.map((m) => ({
      ...m,
      payout: {
        ...m.payout,
        piece_rate: null,
        material_cost_per_unit: null,
        grade_a_pay: null,
        rework_payable_now: null,
        rework_held_potential: null,
        stipend_rate_per_unit: null,
        rejected_stipend_pay: null,
        total_payable_now: null,
        rejected_material_loss: null,
        total_rejection_impact: null,
      },
    })),
  };
}

export function saveMockMemberQualityInspection(
  orderId: string,
  memberId: string,
  payload: MemberQualityUpdateInput
): OrderMemberQualityResponse {
  const current = getMockOrderMemberQuality(orderId, payload.stage);
  const member = current.member_inspections.find((m) => m.member_id === memberId);
  if (!member) {
    throw new Error("Member is not linked to this order.");
  }
  const sum = payload.grade_a_qty + payload.rework_qty + payload.rejected_qty;
  if (
    payload.grade_a_qty < 0 ||
    payload.rework_qty < 0 ||
    payload.rejected_qty < 0 ||
    sum > member.assigned_qty
  ) {
    throw new Error(
      `Inspected units (${sum}) cannot exceed assigned units (${member.assigned_qty}).`
    );
  }

  const store = readMockMemberQualityStore();
  const key = `${orderId}::${payload.stage}::${memberId}`;
  store[key] = {
    orderId,
    stage: payload.stage,
    memberId,
    memberName: member.member_name,
    phone: member.phone,
    taskName: member.task_name,
    assignedQty: member.assigned_qty,
    gradeAQty: payload.grade_a_qty,
    reworkQty: payload.rework_qty,
    rejectedQty: payload.rejected_qty,
    checklistResults: payload.checklist_results,
    defectTags: payload.defect_tags,
    severity: payload.severity,
    notes: payload.notes,
    inspectorName: payload.inspector_name || "Quality Checker",
    updatedAt: new Date().toISOString(),
  };
  writeJson(MEMBER_QUALITY_STORAGE_KEY, store);

  const updated = getMockOrderMemberQuality(orderId, payload.stage);
  saveMockQualityInspection(orderId, {
    accepted: updated.overall_summary.total_grade_a,
    rework: updated.overall_summary.total_rework,
    rejected: updated.overall_summary.total_rejected,
    gatePassed: updated.quality_passed,
    checklist: payload.checklist_results,
    defectTags: payload.defect_tags,
    severity: payload.severity,
    notes: payload.notes,
  });

  return updated;
}

export function readMockAnnouncements(): Announcement[] {
  const custom = readJson<Announcement[]>(ANNOUNCEMENTS_STORAGE_KEY, []);
  const byId = new Map<string, Announcement>();
  for (const item of [...custom, ...SEEDED_ANNOUNCEMENTS]) {
    if (!byId.has(item.id)) {
      byId.set(item.id, item);
    }
  }
  return sortAnnouncementsNewestFirst(Array.from(byId.values()));
}

export function appendMockAnnouncement(
  input: CreateAnnouncementInput,
  opts?: {
    id?: string;
    createdBy?: string;
    createdByRole?: string;
    createdAt?: string;
  }
): Announcement {
  const created: Announcement = {
    id:
      opts?.id ??
      `ann-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    groupId: "11111111-1111-4111-8111-000000000001",
    category: input.category,
    title: input.title.trim(),
    message: input.message.trim(),
    orderId: input.orderId ?? null,
    orderCode: input.orderCode ?? null,
    createdBy: opts?.createdBy ?? "Group Leader",
    createdByRole: opts?.createdByRole ?? "leader",
    createdAt: opts?.createdAt ?? new Date().toISOString(),
  };
  const custom = readJson<Announcement[]>(ANNOUNCEMENTS_STORAGE_KEY, []).filter(
    (item) => item.id !== created.id
  );
  writeJson(ANNOUNCEMENTS_STORAGE_KEY, [created, ...custom]);
  notifyAnnouncementsChanged();
  return created;
}

export function syncCachedAnnouncements(items: Announcement[]): Announcement[] {
  const sorted = sortAnnouncementsNewestFirst(items);
  writeJson(ANNOUNCEMENTS_STORAGE_KEY, sorted);
  if (typeof window !== "undefined" && typeof window.dispatchEvent === "function") {
    try {
      window.dispatchEvent(new Event(ANNOUNCEMENTS_CHANGED_EVENT));
    } catch {
      // Ignore event dispatch errors
    }
  }
  return sorted;
}

export function getAllMockOrdersHydrated(): Order[] {
  const paidMap = readMockBuyerPayments();
  const approvedMap = readMockPayoutApprovals();
  const qualityMap = readMockQualityInspections();
  const costingMap = readMockOrderCostings();
  const workLogs = readMockWorkLogs();
  const allocations = readMockAllocationPlans();

  return [...readMockCreatedOrders(), ...MOCK_ORDERS].map((ord) => {
    const costOverride = costingMap[ord.id];
    const buyerPaid = Boolean(isStoredBuyerPaymentFullyPaid(paidMap[ord.id]) || ord.buyerPaid);
    const quorumApproved = Boolean(approvedMap[ord.id] || ord.quorumApproved);
    const qualityInsp = qualityMap[ord.id];
    const qualityPassed = qualityInsp ? qualityInsp.gatePassed : ord.qualityPassed;
    const hasWork = workLogs.some((w) => w.orderId === ord.id);
    const hasAlloc = Boolean(allocations[ord.id]);

    let status = ord.status;
    if (status !== "completed") {
      if (quorumApproved && qualityPassed && buyerPaid) {
        status = "ready_for_dispatch";
      } else if (qualityPassed) {
        status = "quality_review";
      } else if ((hasWork || hasAlloc) && (status === "enquiry" || status === "proposed")) {
        status = "in_progress";
      }
    }

    const updatedItems = qualityInsp?.checklist
      ? ord.items.map((item, idx) =>
          idx === 0 ? { ...item, qualityChecklist: qualityInsp.checklist! } : item
        )
      : ord.items;

    return {
      ...ord,
      pieceRate: costOverride?.pieceRate ?? ord.pieceRate,
      materialCostPerUnit: costOverride?.materialCostPerUnit ?? ord.materialCostPerUnit,
      totalCost: costOverride?.totalCost ?? ord.totalCost,
      fairQuote: costOverride?.fairQuote ?? ord.fairQuote,
      projectedGroupProfit: costOverride?.projectedGroupProfit ?? ord.projectedGroupProfit,
      leaderCoordinationFee:
        costOverride?.leaderCoordinationFee ?? ord.leaderCoordinationFee ?? "300.00",
      qcInspectionFee:
        costOverride?.qcInspectionFee ?? ord.qcInspectionFee ?? "200.00",
      status,
      buyerPaid,
      qualityPassed,
      quorumApproved,
      items: updatedItems,
    };
  });
}

export function computeMockOrderReadiness(orderId: string): OrderReadiness {
  const baseOrder = getAllMockOrdersHydrated().find((o) => o.id === orderId);
  const totalQty =
    baseOrder?.items.reduce((sum, it) => sum + it.quantity, 0) ||
    MOCK_READINESS[orderId]?.ordered_quantity ||
    100;

  const base: OrderReadiness = MOCK_READINESS[orderId]
    ? { ...MOCK_READINESS[orderId], block_reasons: [...MOCK_READINESS[orderId].block_reasons] }
    : {
        order_id: orderId,
        ordered_quantity: totalQty,
        logged_quantity: 0,
        inspected_quantity: 0,
        accepted_quantity: 0,
        rework_quantity: 0,
        rejected_quantity: 0,
        pending_production_quantity: totalQty,
        pending_inspection_quantity: 0,
        dispatch_ready: false,
        block_reasons: ["Order has just been recorded."],
      };

  const workLogs = readMockWorkLogs().filter((w) => w.orderId === orderId);
  const addedLogged = workLogs.reduce((sum, w) => sum + w.quantity, 0);
  const qualityInsp = readMockQualityInspections()[orderId];

  let loggedQty = base.logged_quantity + addedLogged;
  let inspectedQty = base.inspected_quantity;
  let acceptedQty = base.accepted_quantity;
  let reworkQty = base.rework_quantity;
  let rejectedQty = base.rejected_quantity;

  if (qualityInsp) {
    acceptedQty = qualityInsp.accepted;
    reworkQty = qualityInsp.rework;
    rejectedQty = qualityInsp.rejected;
    inspectedQty = acceptedQty + reworkQty + rejectedQty;
    loggedQty = Math.max(loggedQty, inspectedQty);
  }

  const pendingProd = Math.max(0, base.ordered_quantity - loggedQty);
  const pendingInsp = Math.max(0, loggedQty - inspectedQty);
  const dispatchReady =
    (qualityInsp ? qualityInsp.gatePassed : base.dispatch_ready) &&
    acceptedQty >= base.ordered_quantity &&
    reworkQty === 0 &&
    pendingInsp === 0;

  const reasons: string[] = [];
  if (acceptedQty < base.ordered_quantity) {
    reasons.push(
      `Accepted quantity (${acceptedQty}/${base.ordered_quantity}) is short of target`
    );
  }
  if (reworkQty > 0) {
    reasons.push(`${reworkQty} units awaiting rework re-inspection`);
  }
  if (pendingInsp > 0) {
    reasons.push(`${pendingInsp} logged units awaiting quality check`);
  }
  if (qualityInsp && !qualityInsp.gatePassed && reasons.length === 0) {
    reasons.push("Required quality checklist items are not all passed");
  }

  return {
    order_id: orderId,
    ordered_quantity: base.ordered_quantity,
    logged_quantity: loggedQty,
    inspected_quantity: inspectedQty,
    accepted_quantity: acceptedQty,
    rework_quantity: reworkQty,
    rejected_quantity: rejectedQty,
    pending_production_quantity: pendingProd,
    pending_inspection_quantity: pendingInsp,
    dispatch_ready: dispatchReady,
    block_reasons: dispatchReady ? [] : reasons,
  };
}

export function computeMockOrderPayouts(
  orderId: string,
  callerRole = "leader",
  callerMemberId = "22222222-2222-4222-8222-000000000002"
): OrderPayoutSummary {
  const paidMap = readMockBuyerPayments();
  const approvedMap = readMockPayoutApprovals();
  const matchedOrder = getAllMockOrdersHydrated().find((o) => o.id === orderId);
  const mq = getMockOrderMemberQuality(orderId);
  const unitLabel = mq.unit || matchedOrder?.items[0]?.unit.label || "units";

  const seededBase = MOCK_PAYOUTS[orderId];
  const qualityPassed = mq.quality_passed;
  const buyerPaid = Boolean(
    isStoredBuyerPaymentFullyPaid(paidMap[orderId]) ||
      seededBase?.buyer_paid ||
      matchedOrder?.buyerPaid
  );
  const quorumApproved = Boolean(
    approvedMap[orderId] || seededBase?.quorum_approved || matchedOrder?.quorumApproved
  );

  const releaseAllowed = Boolean(qualityPassed && buyerPaid && quorumApproved);
  const nextStage: OrderPayoutSummary["stage"] = releaseAllowed
    ? "payout_approved"
    : qualityPassed && buyerPaid
    ? "buyer_paid"
    : qualityPassed
    ? "quality_passed"
    : "work_done";

  const upiLookup = readMockProfileUpiLookup();
  const settlements = readMockPayoutSettlements();
  const disputeCounts = readMockDisputeCounts();
  const disputeAdj = readMockDisputeAdjustmentsPaise(orderId);

  const leaderId = "22222222-2222-4222-8222-000000000001";
  const checkerId = "22222222-2222-4222-8222-000000000003";
  const leaderCoordPaise = Math.max(0, toPaise(matchedOrder?.leaderCoordinationFee ?? "300.00"));
  const qcFeePaise = Math.max(0, toPaise(matchedOrder?.qcInspectionFee ?? "200.00"));

  const getSettlementFields = (
    recipientId: string,
    recipientRole: "member" | "quality_checker" | "leader"
  ) => {
    const key = `${orderId}::${recipientRole}::${recipientId}`;
    const stored = settlements[key];
    const profUpi = upiLookup[recipientId] ?? null;
    const effUpi = stored?.upiId ?? profUpi;
    const paymentMode: "upi" | "cash" = stored?.paymentMode ?? (effUpi ? "upi" : "cash");
    return {
      paymentMode,
      upiId: effUpi,
      utrReference: stored?.utrReference ?? null,
      settlementStatus: stored?.settlementStatus ?? ("pending" as const),
      paidAt: stored?.paidAt ?? null,
      confirmedAt: stored?.confirmedAt ?? null,
    };
  };

  let leaderProductionPaise = 0;
  let totalDisputeDedPaise = 0;
  const items: MemberPayoutItem[] = mq.member_inspections.map((mi) => {
    const p = mi.payout;
    const pieceRateStr = p.piece_rate ?? "0.00";
    const gradeAPayStr = p.grade_a_pay ?? "0.00";
    const reworkHeldStr = p.rework_held_potential ?? "0.00";
    const rejStipendStr = p.rejected_stipend_pay ?? "0.00";
    const adj = disputeAdj[mi.member_id] ?? { bonusPaise: 0, dedPaise: 0 };
    totalDisputeDedPaise += adj.dedPaise;
    const baseNetPaise = toPaise(p.total_payable_now ?? "0.00");
    const adjNetPaise = Math.max(0, baseNetPaise + adj.bonusPaise - adj.dedPaise);
    const totalPayableStr = fromPaise(adjNetPaise).toFixed(2);
    const totalBonusStr = fromPaise(toPaise(rejStipendStr) + adj.bonusPaise).toFixed(2);
    const totalDedStr = fromPaise(adj.dedPaise).toFixed(2);
    const isLeader = mi.member_id === leaderId;
    if (isLeader) {
      leaderProductionPaise += adjNetPaise;
    }
    const rRole: "member" | "leader" = isLeader ? "leader" : "member";
    const sMeta = getSettlementFields(mi.member_id, rRole);

    const parts: string[] = [
      `${p.grade_a_qty} accepted ${unitLabel} × ₹${pieceRateStr} = ₹${gradeAPayStr}`,
    ];
    if (p.rework_qty > 0) {
      parts.push(`${p.rework_qty} rework held (₹0 now, ₹${reworkHeldStr} once fixed)`);
    }
    if (p.rejected_qty > 0) {
      parts.push(
        `${p.stipend_eligible_rejected}/${p.rejected_qty} rejected 10% stipend = ₹${rejStipendStr}`
      );
      if (p.uncapped_excess_rejected > 0) {
        parts.push(`excess ${p.uncapped_excess_rejected} = ₹0`);
      }
    }
    const plainExplanation = `${parts.join("; ")}. Total payable now: ₹${totalPayableStr}.`;

    return {
      member_id: mi.member_id,
      member_name: mi.member_name,
      task_name: mi.task_name,
      assigned_quantity: p.assigned_qty,
      logged_quantity: Math.max(
        p.assigned_qty,
        p.grade_a_qty + p.rework_qty + p.rejected_qty
      ),
      accepted_quantity: p.grade_a_qty,
      rework_quantity: p.rework_qty,
      rejected_quantity: p.rejected_qty,
      uninspected_quantity: p.uninspected_qty,
      unit_label: unitLabel,
      piece_rate: pieceRateStr,
      material_cost_per_unit: p.material_cost_per_unit ?? "0.00",
      grade_a_pay: gradeAPayStr,
      rework_payable_now: p.rework_payable_now ?? "0.00",
      rework_held_potential: reworkHeldStr,
      rejection_allowance_cap: p.rejection_allowance_cap,
      stipend_eligible_rejected: p.stipend_eligible_rejected,
      uncapped_excess_rejected: p.uncapped_excess_rejected,
      stipend_rate_per_unit: p.stipend_rate_per_unit ?? "0.00",
      rejected_stipend_pay: rejStipendStr,
      total_payable_now: totalPayableStr,
      rejected_material_loss: p.rejected_material_loss ?? "0.00",
      gross_piece_earnings: gradeAPayStr,
      bonus: totalBonusStr,
      deductions: totalDedStr,
      net_payout: totalPayableStr,
      stage: nextStage,
      recipientRole: rRole,
      coordinationFee: isLeader ? fromPaise(leaderCoordPaise).toFixed(2) : "0.00",
      productionPay: totalPayableStr,
      ...sMeta,
      explanation_facts: {
        assigned_qty: p.assigned_qty,
        accepted_quantity: p.grade_a_qty,
        rework_quantity: p.rework_qty,
        rejected_quantity: p.rejected_qty,
        piece_rate: pieceRateStr,
        grade_a_pay: gradeAPayStr,
        rework_held_potential: reworkHeldStr,
        rejection_allowance_cap: p.rejection_allowance_cap,
        stipend_eligible_rejected: p.stipend_eligible_rejected,
        uncapped_excess_rejected: p.uncapped_excess_rejected,
        stipend_rate_per_unit: p.stipend_rate_per_unit ?? "0.00",
        rejected_stipend_pay: rejStipendStr,
        net_payout: totalPayableStr,
      },
      plain_explanation: plainExplanation,
    };
  });

  const inspectedUnits = mq.member_inspections.reduce(
    (sum, m) => sum + (m.grade_a_qty || 0) + (m.rework_qty || 0) + (m.rejected_qty || 0),
    0
  );
  const orderedQtyFallback =
    matchedOrder?.items.reduce((sum, it) => sum + it.quantity, 0) ?? 0;
  const effInspected = inspectedUnits > 0 ? inspectedUnits : qualityPassed ? orderedQtyFallback : 0;
  const totalMembersPayablePaise = items.reduce((s, m) => s + toPaise(m.net_payout), 0);
  const totalOrderPayoutPaise = totalMembersPayablePaise + qcFeePaise + leaderCoordPaise;

  const qcSettle = getSettlementFields(checkerId, "quality_checker");
  const qcFeeItem: PayoutFeeItem = {
    recipientId: checkerId,
    recipientName: SEEDED_UPI_BY_ID[checkerId].name,
    recipientRole: "quality_checker",
    taskName: "Quality Inspection Fee",
    amount: fromPaise(qcFeePaise).toFixed(2),
    coordinationFee: "0.00",
    productionPay: "0.00",
    inspectedUnits: effInspected,
    ...qcSettle,
    explanationText: `Quality inspection fee of ₹${fromPaise(qcFeePaise).toFixed(2)} for ${effInspected} inspected ${unitLabel}.`,
  };

  const leaderSettle = getSettlementFields(leaderId, "leader");
  const leaderTotalPaise = leaderCoordPaise + leaderProductionPaise;
  const leaderFeeItem: PayoutFeeItem = {
    recipientId: leaderId,
    recipientName: SEEDED_UPI_BY_ID[leaderId].name,
    recipientRole: "leader",
    taskName: leaderProductionPaise > 0 ? "Order Coordination + Production" : "Order Coordination Fee",
    amount: fromPaise(leaderTotalPaise).toFixed(2),
    coordinationFee: fromPaise(leaderCoordPaise).toFixed(2),
    productionPay: fromPaise(leaderProductionPaise).toFixed(2),
    inspectedUnits: 0,
    ...leaderSettle,
    explanationText:
      leaderProductionPaise > 0
        ? `Coordination Fee ₹${fromPaise(leaderCoordPaise).toFixed(2)} + Production Pay ₹${fromPaise(leaderProductionPaise).toFixed(2)} = ₹${fromPaise(leaderTotalPaise).toFixed(2)}.`
        : `Order Coordination Fee of ₹${fromPaise(leaderCoordPaise).toFixed(2)}.`,
  };

  const normRole =
    callerRole === "quality_checker" || callerRole === "checker"
      ? "quality_checker"
      : callerRole === "member"
      ? "member"
      : "leader";

  if (normRole === "quality_checker") {
    const hasInspected = effInspected > 0 || qualityPassed;
    const scopedQc = hasInspected ? qcFeeItem : null;
    const qcAmt = scopedQc ? scopedQc.amount : "0.00";
    return {
      order_id: orderId,
      order_code: matchedOrder?.code,
      order_title: matchedOrder?.title ?? mq.order_title ?? "SHG Order",
      order_status: matchedOrder?.status,
      due_date: matchedOrder?.dueDate,
      unit_label: unitLabel,
      stage: nextStage,
      quality_passed: qualityPassed,
      buyer_paid: buyerPaid,
      quorum_approved: quorumApproved,
      release_allowed: releaseAllowed,
      total_logged_units: 0,
      total_accepted_units: 0,
      total_rework_units: 0,
      total_rejected_units: 0,
      total_gross_payout: qcAmt,
      total_deductions: "0.00",
      total_net_payout: qcAmt,
      items: [],
      profit_protection: null,
      inspectedUnits: effInspected,
      qcInspectionFee: qcAmt,
      qcFeeItem: scopedQc,
      leaderCoordinationFee: null,
      leaderFeeItem: null,
      totalOrderPayout: null,
      disputeCount: disputeCounts.total[orderId] ?? 0,
      openDisputeCount: disputeCounts.open[orderId] ?? 0,
    };
  }

  if (normRole === "member") {
    const filteredItems = items.filter((it) => it.member_id === callerMemberId);
    const totalLogged = filteredItems.reduce((s, m) => s + m.logged_quantity, 0);
    const totalAccepted = filteredItems.reduce((s, m) => s + m.accepted_quantity, 0);
    const totalRework = filteredItems.reduce((s, m) => s + m.rework_quantity, 0);
    const totalRejected = filteredItems.reduce((s, m) => s + m.rejected_quantity, 0);
    const totalGrossPaise = filteredItems.reduce(
      (s, m) => s + toPaise(m.gross_piece_earnings),
      0
    );
    const totalDedPaise = filteredItems.reduce((s, m) => s + toPaise(m.deductions), 0);
    const totalNetPaise = filteredItems.reduce((s, m) => s + toPaise(m.net_payout), 0);
    const totalNet = fromPaise(totalNetPaise).toFixed(2);
    return {
      order_id: orderId,
      order_code: matchedOrder?.code,
      order_title: matchedOrder?.title ?? mq.order_title ?? "SHG Order",
      order_status: matchedOrder?.status,
      due_date: matchedOrder?.dueDate,
      unit_label: unitLabel,
      stage: nextStage,
      quality_passed: qualityPassed,
      buyer_paid: buyerPaid,
      quorum_approved: quorumApproved,
      release_allowed: releaseAllowed,
      total_logged_units: totalLogged,
      total_accepted_units: totalAccepted,
      total_rework_units: totalRework,
      total_rejected_units: totalRejected,
      total_gross_payout: fromPaise(totalGrossPaise).toFixed(2),
      total_deductions: fromPaise(totalDedPaise).toFixed(2),
      total_net_payout: totalNet,
      items: filteredItems,
      profit_protection: null,
      qcFeeItem: null,
      leaderFeeItem: null,
      leaderCoordinationFee: null,
      qcInspectionFee: null,
      totalOrderPayout: null,
      disputeCount: disputeCounts.total[orderId] ?? 0,
      openDisputeCount: disputeCounts.open[orderId] ?? 0,
    };
  }

  const totalLogged = items.reduce((s, m) => s + m.logged_quantity, 0);
  const totalAccepted = items.reduce((s, m) => s + m.accepted_quantity, 0);
  const totalRework = items.reduce((s, m) => s + m.rework_quantity, 0);
  const totalRejected = items.reduce((s, m) => s + m.rejected_quantity, 0);
  const totalGrossPaise = items.reduce((s, m) => s + toPaise(m.gross_piece_earnings), 0);
  const totalNet = fromPaise(totalMembersPayablePaise).toFixed(2);

  return {
    order_id: orderId,
    order_code: matchedOrder?.code,
    order_title: matchedOrder?.title ?? mq.order_title ?? "SHG Order",
    order_status: matchedOrder?.status,
    due_date: matchedOrder?.dueDate,
    unit_label: unitLabel,
    stage: nextStage,
    quality_passed: qualityPassed,
    buyer_paid: buyerPaid,
    quorum_approved: quorumApproved,
    release_allowed: releaseAllowed,
    total_logged_units: totalLogged,
    total_accepted_units: totalAccepted,
    total_rework_units: totalRework,
    total_rejected_units: totalRejected,
    total_gross_payout: fromPaise(totalGrossPaise).toFixed(2),
    total_deductions: fromPaise(totalDisputeDedPaise).toFixed(2),
    total_net_payout: totalNet,
    items,
    profit_protection: mq.overall_summary,
    leaderCoordinationFee: fromPaise(leaderCoordPaise).toFixed(2),
    qcInspectionFee: fromPaise(qcFeePaise).toFixed(2),
    totalOrderPayout: fromPaise(totalOrderPayoutPaise).toFixed(2),
    inspectedUnits: effInspected,
    qcFeeItem,
    leaderFeeItem,
    disputeCount: disputeCounts.total[orderId] ?? 0,
    openDisputeCount: disputeCounts.open[orderId] ?? 0,
  };
}

export function listMockRolePayouts(
  callerRole = "leader",
  callerMemberId = "22222222-2222-4222-8222-000000000002"
): RolePayoutOverviewResponse {
  const normRole: RolePayoutOverviewResponse["role"] =
    callerRole === "quality_checker" || callerRole === "checker"
      ? "quality_checker"
      : callerRole === "member"
      ? "member"
      : "leader";
  const orders = getAllMockOrdersHydrated();
  const summaries: OrderPayoutSummary[] = [];
  let paidOutPaise = 0;
  let pendingPaise = 0;
  let upiPaidPaise = 0;
  let cashPaidPaise = 0;

  for (const ord of orders) {
    const s = computeMockOrderPayouts(ord.id, normRole, callerMemberId);
    if (normRole === "member") {
      if (s.items.length === 0) continue;
      for (const m of s.items) {
        const amt = toPaise(m.total_payable_now ?? m.net_payout);
        if (m.settlementStatus === "verified_paid") {
          paidOutPaise += amt;
          if (m.paymentMode === "upi") upiPaidPaise += amt;
          else cashPaidPaise += amt;
        } else {
          pendingPaise += amt;
        }
      }
      summaries.push(s);
    } else if (normRole === "quality_checker") {
      if (!s.qcFeeItem || ((s.inspectedUnits ?? 0) <= 0 && !s.quality_passed)) {
        continue;
      }
      const amt = toPaise(s.qcFeeItem.amount);
      if (s.qcFeeItem.settlementStatus === "verified_paid") {
        paidOutPaise += amt;
        if (s.qcFeeItem.paymentMode === "upi") upiPaidPaise += amt;
        else cashPaidPaise += amt;
      } else {
        pendingPaise += amt;
      }
      summaries.push(s);
    } else {
      const pureMembers = s.items.filter((m) => m.recipientRole !== "leader");
      for (const m of pureMembers) {
        const amt = toPaise(m.total_payable_now ?? m.net_payout);
        if (m.settlementStatus === "verified_paid") {
          paidOutPaise += amt;
          if (m.paymentMode === "upi") upiPaidPaise += amt;
          else cashPaidPaise += amt;
        } else {
          pendingPaise += amt;
        }
      }
      if (s.qcFeeItem) {
        const amt = toPaise(s.qcFeeItem.amount);
        if (s.qcFeeItem.settlementStatus === "verified_paid") {
          paidOutPaise += amt;
          if (s.qcFeeItem.paymentMode === "upi") upiPaidPaise += amt;
          else cashPaidPaise += amt;
        } else {
          pendingPaise += amt;
        }
      }
      if (s.leaderFeeItem) {
        const amt = toPaise(s.leaderFeeItem.amount);
        if (s.leaderFeeItem.settlementStatus === "verified_paid") {
          paidOutPaise += amt;
          if (s.leaderFeeItem.paymentMode === "upi") upiPaidPaise += amt;
          else cashPaidPaise += amt;
        } else {
          pendingPaise += amt;
        }
      }
      summaries.push(s);
    }
  }

  return {
    role: normRole,
    totalPaidOut: fromPaise(paidOutPaise).toFixed(2),
    pendingRelease: fromPaise(pendingPaise).toFixed(2),
    upiPaidTotal: fromPaise(upiPaidPaise).toFixed(2),
    cashPaidTotal: fromPaise(cashPaidPaise).toFixed(2),
    orders: summaries,
  };
}

export function settleMockOrderPayout(
  orderId: string,
  payload: PayoutSettleInput,
  callerRole = "leader",
  callerUserId = "22222222-2222-4222-8222-000000000001"
): PayoutSettlementActionResponse {
  if (callerRole !== "leader") {
    throw new Error("Only an SHG leader can record payout settlements.");
  }
  const summary = computeMockOrderPayouts(orderId, "leader", callerUserId);
  let targetAmount: string | null = null;
  let defaultUpi: string | null = null;
  let rRole = payload.recipientRole;

  if (rRole === "leader" && summary.leaderFeeItem?.recipientId === payload.recipientId) {
    targetAmount = summary.leaderFeeItem.amount;
    defaultUpi = summary.leaderFeeItem.upiId ?? null;
  } else if (rRole === "quality_checker" && summary.qcFeeItem?.recipientId === payload.recipientId) {
    targetAmount = summary.qcFeeItem.amount;
    defaultUpi = summary.qcFeeItem.upiId ?? null;
  } else {
    const matched = summary.items.find((m) => m.member_id === payload.recipientId);
    if (matched) {
      targetAmount = matched.total_payable_now ?? matched.net_payout;
      defaultUpi = matched.upiId ?? null;
      if (matched.recipientRole === "leader") {
        rRole = "leader";
        targetAmount = summary.leaderFeeItem?.amount ?? targetAmount;
      }
    }
  }
  if (!targetAmount) {
    throw new Error("Recipient not found on this order.");
  }
  if (payload.paymentMode === "upi" && (!payload.utrReference || payload.utrReference.trim().length < 6)) {
    throw new Error("Enter a valid UPI UTR / transaction reference (at least 6 characters).");
  }
  const now = new Date().toISOString();
  const isSelfLeader = rRole === "leader" || payload.recipientId === callerUserId;
  const settlementStatus: StoredPayoutSettlement["settlementStatus"] =
    payload.paymentMode === "upi"
      ? "verified_paid"
      : isSelfLeader
      ? "verified_paid"
      : "awaiting_cash_confirm";
  const effUpi = payload.upiId ?? defaultUpi;
  const utr = payload.paymentMode === "upi" ? payload.utrReference!.trim() : null;
  const paidAt = now;
  const confirmedAt = settlementStatus === "verified_paid" ? now : null;

  const map = readMockPayoutSettlements();
  map[`${orderId}::${rRole}::${payload.recipientId}`] = {
    orderId,
    recipientId: payload.recipientId,
    recipientRole: rRole,
    amount: targetAmount,
    paymentMode: payload.paymentMode,
    upiId: effUpi,
    utrReference: utr,
    settlementStatus,
    paidAt,
    confirmedAt,
  };
  writeMockPayoutSettlements(map);

  return {
    orderId,
    recipientId: payload.recipientId,
    recipientRole: rRole,
    paymentMode: payload.paymentMode,
    upiId: effUpi,
    utrReference: utr,
    settlementStatus,
    paidAt,
    confirmedAt,
    summary: computeMockOrderPayouts(orderId, callerRole, callerUserId),
  };
}

export function confirmMockOrderCashReceipt(
  orderId: string,
  payload: PayoutConfirmCashInput,
  callerRole = "member",
  callerUserId = "22222222-2222-4222-8222-000000000002"
): PayoutSettlementActionResponse {
  const normRole: "member" | "quality_checker" | "leader" =
    callerRole === "quality_checker" || callerRole === "checker"
      ? "quality_checker"
      : callerRole === "leader"
      ? "leader"
      : "member";
  const targetRole = normRole === "leader" ? payload.recipientRole ?? "leader" : normRole;
  const targetId =
    normRole === "quality_checker"
      ? "22222222-2222-4222-8222-000000000003"
      : normRole === "leader"
      ? payload.recipientId ?? "22222222-2222-4222-8222-000000000001"
      : callerUserId;

  const map = readMockPayoutSettlements();
  const key = `${orderId}::${targetRole}::${targetId}`;
  const existing = map[key];
  if (!existing) {
    throw new Error("Leader has not recorded a cash payment for this item yet.");
  }
  const now = new Date().toISOString();
  const updated: StoredPayoutSettlement = {
    ...existing,
    settlementStatus: "verified_paid",
    confirmedAt: existing.confirmedAt ?? now,
  };
  map[key] = updated;
  writeMockPayoutSettlements(map);

  return {
    orderId,
    recipientId: targetId,
    recipientRole: targetRole,
    paymentMode: "cash",
    upiId: updated.upiId ?? null,
    utrReference: null,
    settlementStatus: "verified_paid",
    paidAt: updated.paidAt ?? now,
    confirmedAt: updated.confirmedAt ?? now,
    summary: computeMockOrderPayouts(orderId, normRole, callerUserId),
  };
}

const DEFAULT_SEEDED_MOCK_MEMBERS: MemberRecord[] = [
  {
    id: "22222222-2222-4222-8222-000000000001",
    groupId: "11111111-1111-4111-8111-000000000001",
    name: "Demo Leader (Group A)",
    role: "leader",
    mobileNumber: "+91******0001",
    skills: ["coordination", "costing", "packaging"],
    availableCapacity: 40,
    currentAssignedLoad: 10,
    remainingCapacity: 30,
    isAvailable: true,
    isActive: true,
    language: "mr",
    createdAt: "2026-11-20T08:05:00Z",
  },
  {
    id: "22222222-2222-4222-8222-000000000002",
    groupId: "11111111-1111-4111-8111-000000000001",
    name: "Member A (Demo)",
    role: "member",
    mobileNumber: "+91******0002",
    skills: ["stitching", "pickling", "pottery_painting"],
    availableCapacity: 50,
    currentAssignedLoad: 35,
    remainingCapacity: 15,
    isAvailable: true,
    isActive: true,
    language: "mr",
    createdAt: "2026-11-20T08:05:00Z",
  },
  {
    id: "22222222-2222-4222-8222-000000000003",
    groupId: "11111111-1111-4111-8111-000000000001",
    name: "Quality Checker (Demo)",
    role: "checker",
    mobileNumber: "+91******0003",
    skills: ["quality_inspection", "packaging"],
    availableCapacity: 45,
    currentAssignedLoad: 15,
    remainingCapacity: 30,
    isAvailable: true,
    isActive: true,
    language: "mr",
    createdAt: "2026-11-20T08:05:00Z",
  },
  {
    id: "22222222-2222-4222-8222-000000000004",
    groupId: "11111111-1111-4222-8222-000000000004",
    name: "Member B (Demo)",
    role: "member",
    mobileNumber: "+91******0004",
    skills: ["stitching", "spice_grinding"],
    availableCapacity: 50,
    currentAssignedLoad: 35,
    remainingCapacity: 15,
    isAvailable: true,
    isActive: true,
    language: "hi",
    createdAt: "2026-11-20T08:05:00Z",
  },
  {
    id: "22222222-2222-4222-8222-000000000005",
    groupId: "11111111-1111-4111-8111-000000000001",
    name: "Member C (Demo)",
    role: "member",
    mobileNumber: "+91******0005",
    skills: ["packaging", "labeling", "basket_weaving"],
    availableCapacity: 45,
    currentAssignedLoad: 30,
    remainingCapacity: 15,
    isAvailable: true,
    isActive: true,
    language: "mr",
    createdAt: "2026-11-20T08:05:00Z",
  },
  {
    id: "22222222-2222-4222-8222-000000000006",
    groupId: "11111111-1111-4111-8111-000000000001",
    name: "Member D (Demo)",
    role: "member",
    mobileNumber: "+91******0006",
    skills: ["pickling", "jar_sealing"],
    availableCapacity: 60,
    currentAssignedLoad: 40,
    remainingCapacity: 20,
    isAvailable: true,
    isActive: true,
    language: "en",
    createdAt: "2026-11-20T08:05:00Z",
  },
];

export function readMockMembers(): MemberRecord[] {
  const stored = readJson<MemberRecord[] | null>(MOCK_MEMBERS_STORAGE_KEY, null);
  const list = stored ?? DEFAULT_SEEDED_MOCK_MEMBERS;
  return list.filter((m) => m.isActive !== false);
}

export function appendMockMember(payload: CreateMemberPayload): MemberRecord {
  const all = readJson<MemberRecord[] | null>(MOCK_MEMBERS_STORAGE_KEY, null) ?? [
    ...DEFAULT_SEEDED_MOCK_MEMBERS,
  ];
  const digits = (payload.mobileNumber ?? "").replace(/\D/g, "");
  const masked =
    digits.length >= 10 ? `+91******${digits.slice(-4)}` : undefined;
  const created: MemberRecord = {
    id: `mock-mem-${Date.now()}`,
    groupId: "11111111-1111-4111-8111-000000000001",
    name: payload.name.trim(),
    role: payload.role,
    mobileNumber: masked ?? null,
    skills: payload.skills ?? [],
    availableCapacity: payload.availableCapacity ?? 30,
    currentAssignedLoad: 0,
    remainingCapacity: payload.isAvailable === false ? 0 : (payload.availableCapacity ?? 30),
    isAvailable: payload.isAvailable ?? true,
    isActive: true,
    language: payload.language ?? "mr",
    createdAt: new Date().toISOString(),
  };
  writeJson(MOCK_MEMBERS_STORAGE_KEY, [...all, created]);
  return created;
}

export function updateMockMember(
  memberId: string,
  patch: UpdateMemberPayload
): MemberRecord | null {
  const all = readJson<MemberRecord[] | null>(MOCK_MEMBERS_STORAGE_KEY, null) ?? [
    ...DEFAULT_SEEDED_MOCK_MEMBERS,
  ];
  const idx = all.findIndex((m) => m.id === memberId);
  if (idx < 0) return null;
  const prev = all[idx];
  const nextAvail = patch.isAvailable ?? prev.isAvailable;
  const nextActive = patch.isActive ?? prev.isActive;
  const nextCap = patch.availableCapacity ?? prev.availableCapacity;
  const updated: MemberRecord = {
    ...prev,
    ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
    ...(patch.role !== undefined ? { role: patch.role } : {}),
    ...(patch.skills !== undefined ? { skills: patch.skills } : {}),
    ...(patch.language !== undefined ? { language: patch.language } : {}),
    availableCapacity: nextCap,
    isAvailable: nextAvail,
    isActive: nextActive,
    remainingCapacity:
      nextAvail && nextActive ? Math.max(0, nextCap - prev.currentAssignedLoad) : 0,
  };
  const nextList = [...all];
  nextList[idx] = updated;
  writeJson(MOCK_MEMBERS_STORAGE_KEY, nextList);
  return updated;
}

export function listMockReworkRecords(orderId: string): ReworkRecord[] {
  const readiness = computeMockOrderReadiness(orderId);
  const resolvedMap = readJson<Record<string, boolean>>(
    MOCK_REWORK_RESOLVED_STORAGE_KEY,
    {}
  );
  if (resolvedMap[orderId]) return [];
  if (readiness.rework_quantity <= 0) return [];
  return [
    {
      id: `rework-${orderId}`,
      groupId: "11111111-1111-4111-8111-000000000001",
      orderId,
      reworkQuantity: readiness.rework_quantity,
      resolvedQuantity: 0,
      rejectedQuantity: 0,
      followUpNotes: "Pending rework re-inspection",
      recheckPassed: false,
      createdAt: new Date().toISOString(),
    },
  ];
}

export function resolveMockRework(
  orderId: string,
  input: { acceptedQuantity: number; rejectedQuantity?: number; notes?: string }
): OrderReadiness {
  const cur = computeMockOrderReadiness(orderId);
  const resolvedAccept = Math.max(0, input.acceptedQuantity);
  const resolvedReject = Math.max(0, input.rejectedQuantity ?? 0);
  const nextAccepted = cur.accepted_quantity + resolvedAccept;
  const nextRework = Math.max(0, cur.rework_quantity - (resolvedAccept + resolvedReject));
  const nextRejected = cur.rejected_quantity + resolvedReject;
  const gatePassed =
    nextAccepted >= cur.ordered_quantity &&
    nextRework === 0 &&
    cur.pending_inspection_quantity === 0;
  saveMockQualityInspection(orderId, {
    accepted: nextAccepted,
    rework: nextRework,
    rejected: nextRejected,
    gatePassed,
    notes: input.notes,
  });

  // Also sync member-level quality storage so /payouts unlocks Grade A pay immediately
  const memberStore = readMockMemberQualityStore();
  const mqSnapshot = getMockOrderMemberQuality(orderId);
  let remAcc = resolvedAccept;
  let remRej = resolvedReject;
  for (const mi of mqSnapshot.member_inspections) {
    if (remAcc <= 0 && remRej <= 0) break;
    if (mi.rework_qty <= 0) continue;
    const takeAcc = Math.min(mi.rework_qty, remAcc);
    const takeRej = Math.min(mi.rework_qty - takeAcc, remRej);
    if (takeAcc === 0 && takeRej === 0) continue;
    remAcc -= takeAcc;
    remRej -= takeRej;
    const targetStage = mi.stage || "before_dispatch";
    const mKey = `${orderId}::${targetStage}::${mi.member_id}`;
    const prevRec = memberStore[mKey];
    memberStore[mKey] = {
      orderId,
      stage: targetStage,
      memberId: mi.member_id,
      memberName: mi.member_name,
      phone: mi.phone,
      taskName: mi.task_name,
      assignedQty: mi.assigned_qty,
      gradeAQty: mi.grade_a_qty + takeAcc,
      reworkQty: Math.max(0, mi.rework_qty - takeAcc - takeRej),
      rejectedQty: mi.rejected_qty + takeRej,
      checklistResults: prevRec?.checklistResults ?? mi.checklist_results,
      defectTags: prevRec?.defectTags ?? mi.defect_tags,
      severity: prevRec?.severity ?? mi.severity,
      notes: input.notes || prevRec?.notes || mi.notes || "",
      inspectorName: prevRec?.inspectorName ?? mi.inspector_name ?? "Quality Checker",
      updatedAt: new Date().toISOString(),
    };
  }
  writeJson(MEMBER_QUALITY_STORAGE_KEY, memberStore);

  const resolvedMap = readJson<Record<string, boolean>>(
    MOCK_REWORK_RESOLVED_STORAGE_KEY,
    {}
  );
  if (nextRework === 0) {
    resolvedMap[orderId] = true;
    writeJson(MOCK_REWORK_RESOLVED_STORAGE_KEY, resolvedMap);
  }
  return computeMockOrderReadiness(orderId);
}

function toIstDateStr(isoTs?: string | null): string {
  const raw = (isoTs || "").trim();
  if (!raw) {
    return new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
  }
  const ms = Date.parse(raw);
  if (Number.isNaN(ms)) {
    return raw.length >= 10 ? raw.slice(0, 10) : new Date().toISOString().slice(0, 10);
  }
  return new Date(ms + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
}

function matchesYearMonth(dateStr: string, year: number | null, month: number | null): boolean {
  if (dateStr.length < 10) return false;
  if (year !== null && !dateStr.startsWith(`${String(year).padStart(4, "0")}-`)) {
    return false;
  }
  if (month !== null) {
    const m = Number(dateStr.slice(5, 7));
    if (m !== month) return false;
  }
  return true;
}

export function computeMockMemberProgress(params: {
  memberId: string;
  viewerRole: string;
  year?: number | null;
  month?: number | null;
  profilesMap?: Record<string, ProfileMeResponse>;
}): MemberProgressResponse {
  const normViewer: MemberProgressResponse["viewerRole"] =
    params.viewerRole === "quality_checker" || params.viewerRole === "checker"
      ? "quality_checker"
      : params.viewerRole === "leader"
      ? "leader"
      : "member";

  const allMembers = readMockMembers().filter((m) => m.isActive !== false);
  const profilesMap = params.profilesMap ?? {};
  const orders = getAllMockOrdersHydrated();
  const approvedMap = readMockPayoutApprovals();
  const allLogs = readMockWorkLogs();
  const settlements = readMockPayoutSettlements();

  const resolveDefaultLeaderTarget = (): string => {
    const leaderId = "22222222-2222-4222-8222-000000000001";
    const leaderHasLogs = allLogs.some((w) => w.memberId === leaderId);
    if (leaderHasLogs) return leaderId;

    const seededQtyByMember = new Map<string, number>();
    for (const w of allLogs) {
      seededQtyByMember.set(
        w.memberId,
        (seededQtyByMember.get(w.memberId) ?? 0) + w.quantity
      );
    }
    for (const ord of orders) {
      const ps = computeMockOrderPayouts(ord.id, "leader", leaderId);
      for (const it of ps.items) {
        if (it.logged_quantity > 0) {
          seededQtyByMember.set(
            it.member_id,
            Math.max(seededQtyByMember.get(it.member_id) ?? 0, it.logged_quantity)
          );
        }
      }
    }
    // Prefer a standard production worker with seeded work over an empty leader screen
    let bestId = "";
    let bestQty = 0;
    for (const m of allMembers) {
      if (m.role !== "member") continue;
      const qty = seededQtyByMember.get(m.id) ?? 0;
      if (qty > bestQty) {
        bestQty = qty;
        bestId = m.id;
      }
    }
    if (bestId) return bestId;
    return "22222222-2222-4222-8222-000000000002";
  };

  const targetId =
    normViewer === "leader" && params.memberId
      ? params.memberId
      : normViewer === "leader"
      ? resolveDefaultLeaderTarget()
      : normViewer === "quality_checker"
      ? "22222222-2222-4222-8222-000000000003"
      : "22222222-2222-4222-8222-000000000002";

  const yearsSet = new Set<number>();
  const currentIstYear = Number(toIstDateStr().slice(0, 4));
  yearsSet.add(currentIstYear);

  const computeForOneMember = (
    mid: string,
    yr: number | null,
    mo: number | null
  ) => {
    const memLogs = allLogs.filter((w) => w.memberId === mid);
    const workHistory: ProgressWorkHistoryItem[] = [];
    const paymentHistory: ProgressPaymentHistoryItem[] = [];
    const dayBuckets = new Map<
      string,
      {
        units: number;
        accepted: number;
        earningsPaise: number;
        approvedPaise: number;
        tasks: ProgressDayTaskDetail[];
      }
    >();

    let totalWork = 0;
    let totalAccepted = 0;
    let approvedPaise = 0;
    let verifiedPaise = 0;
    let unapprovedPaise = 0;

    for (const ord of orders) {
      const payoutSummary = computeMockOrderPayouts(ord.id, "leader", mid);
      const memItem = payoutSummary.items.find((it) => it.member_id === mid);
      const feeItem =
        payoutSummary.leaderFeeItem?.recipientId === mid
          ? payoutSummary.leaderFeeItem
          : payoutSummary.qcFeeItem?.recipientId === mid
          ? payoutSummary.qcFeeItem
          : undefined;
      const ordLogs = memLogs.filter((w) => w.orderId === ord.id);
      const isApproved = Boolean(
        approvedMap[ord.id] || payoutSummary.quorum_approved || ord.quorumApproved
      );

      // Gather log rows or seeded participation fallback in mock mode
      const effectiveEntries: Array<{
        id: string;
        date: string;
        createdAt: string;
        units: number;
        accepted: number;
        rework: number;
        rejected: number;
        unitLabel: string;
      }> = [];

      if (ordLogs.length > 0) {
        const sumUnits = Math.max(
          1,
          ordLogs.reduce((s, w) => s + w.quantity, 0)
        );
        const ordAcc = memItem?.accepted_quantity ?? 0;
        const ordRew = memItem?.rework_quantity ?? 0;
        const ordRej = memItem?.rejected_quantity ?? 0;
        for (const w of ordLogs) {
          const dStr = toIstDateStr(w.timestamp);
          yearsSet.add(Number(dStr.slice(0, 4)));
          const ratio = w.quantity / sumUnits;
          const acc = Math.min(w.quantity, Math.round(ordAcc * ratio));
          const rew = Math.min(Math.max(0, w.quantity - acc), Math.round(ordRew * ratio));
          const rej = Math.min(Math.max(0, w.quantity - acc - rew), Math.round(ordRej * ratio));
          effectiveEntries.push({
            id: w.id,
            date: dStr,
            createdAt: w.timestamp,
            units: w.quantity,
            accepted: acc,
            rework: rew,
            rejected: rej,
            unitLabel: w.unitLabel || ord.items[0]?.unit.label || "units",
          });
        }
      } else if (memItem && memItem.logged_quantity > 0) {
        const dStr = toIstDateStr(ord.updatedAt || ord.createdAt);
        yearsSet.add(Number(dStr.slice(0, 4)));
        effectiveEntries.push({
          id: `seed-wl-${ord.id}-${mid}`,
          date: dStr,
          createdAt: ord.updatedAt || ord.createdAt,
          units: memItem.logged_quantity,
          accepted: memItem.accepted_quantity,
          rework: memItem.rework_quantity,
          rejected: memItem.rejected_quantity,
          unitLabel: memItem.unit_label || ord.items[0]?.unit.label || "units",
        });
      }

      const ordNetPaise = memItem
        ? toPaise(memItem.total_payable_now ?? memItem.net_payout)
        : 0;
      const ordUnitsTotal = Math.max(
        1,
        effectiveEntries.reduce((s, e) => s + e.units, 0)
      );
      const productName = ord.items[0]?.productName ?? ord.title;
      const pieceRatePaise = toPaise(
        memItem?.piece_rate ?? ord.laborRatePerUnit ?? ord.pieceRate ?? "0.00"
      );

      for (const entry of effectiveEntries) {
        const earnPaise =
          ordNetPaise > 0
            ? Math.round((ordNetPaise * entry.units) / ordUnitsTotal)
            : entry.accepted * pieceRatePaise;
        const qStatus: ProgressWorkHistoryItem["qualityStatus"] =
          entry.rejected > 0 && entry.accepted === 0 && entry.rework === 0
            ? "rejected"
            : entry.rework > 0
            ? "rework_pending"
            : ord.qualityPassed || entry.accepted > 0
            ? "approved"
            : "pending_check";

        if (matchesYearMonth(entry.date, yr, mo)) {
          totalWork += entry.units;
          totalAccepted += entry.accepted;
          workHistory.push({
            id: entry.id,
            orderId: ord.id,
            orderCode: ord.code,
            orderTitle: ord.title,
            productName,
            category: ord.categoryLabel,
            date: entry.date,
            createdAt: entry.createdAt,
            loggedQuantity: entry.units,
            acceptedQuantity: entry.accepted,
            reworkQuantity: entry.rework,
            rejectedQuantity: entry.rejected,
            unitLabel: entry.unitLabel,
            qualityStatus: qStatus,
            estimatedEarnings: fromPaise(earnPaise).toFixed(2),
            payoutApproved: isApproved,
          });

          const prev = dayBuckets.get(entry.date) ?? {
            units: 0,
            accepted: 0,
            earningsPaise: 0,
            approvedPaise: 0,
            tasks: [],
          };
          prev.units += entry.units;
          prev.accepted += entry.accepted;
          prev.earningsPaise += earnPaise;
          if (isApproved) prev.approvedPaise += earnPaise;
          prev.tasks.push({
            orderId: ord.id,
            orderCode: ord.code,
            orderTitle: ord.title,
            productName,
            unitsCompleted: entry.units,
            acceptedQuantity: entry.accepted,
            unitLabel: entry.unitLabel,
            earnings: fromPaise(earnPaise).toFixed(2),
            approved: isApproved,
          });
          dayBuckets.set(entry.date, prev);
        }
      }

      if (!memItem && !feeItem) continue;

      const sKey = `${ord.id}::${
        feeItem?.recipientRole === "leader"
          ? "leader"
          : feeItem?.recipientRole === "quality_checker"
          ? "quality_checker"
          : memItem?.recipientRole === "leader"
          ? "leader"
          : "member"
      }::${mid}`;
      const storedSettle = settlements[sKey];
      const effDate = toIstDateStr(
        storedSettle?.confirmedAt ||
          storedSettle?.paidAt ||
          effectiveEntries[0]?.createdAt ||
          ord.updatedAt ||
          ord.createdAt
      );
      yearsSet.add(Number(effDate.slice(0, 4)));

      if (!matchesYearMonth(effDate, yr, mo)) continue;

      let amtPaise = 0;
      if (feeItem && (feeItem.recipientRole === "leader" || !memItem)) {
        amtPaise = toPaise(feeItem.amount);
        if (feeItem.recipientRole === "quality_checker" && memItem) {
          amtPaise += toPaise(memItem.total_payable_now ?? memItem.net_payout);
        }
      } else if (memItem) {
        amtPaise = toPaise(memItem.total_payable_now ?? memItem.net_payout);
      }

      const sStatus =
        storedSettle?.settlementStatus ??
        (feeItem?.settlementStatus ?? memItem?.settlementStatus ?? "pending");
      const txStatus: ProgressPaymentHistoryItem["status"] = !isApproved
        ? "awaiting_group_approval"
        : sStatus === "verified_paid"
        ? "verified_paid"
        : sStatus === "awaiting_cash_confirm"
        ? "awaiting_cash_confirm"
        : "pending";

      if (isApproved) {
        approvedPaise += amtPaise;
        if (txStatus === "verified_paid") {
          verifiedPaise += amtPaise;
        }
      } else {
        unapprovedPaise += amtPaise;
      }

      paymentHistory.push({
        id: `pay-${ord.id}-${mid}`,
        orderId: ord.id,
        orderCode: ord.code,
        orderTitle: ord.title,
        date: effDate,
        paidAt: storedSettle?.paidAt ?? feeItem?.paidAt ?? memItem?.paidAt ?? null,
        confirmedAt:
          storedSettle?.confirmedAt ??
          feeItem?.confirmedAt ??
          memItem?.confirmedAt ??
          null,
        amount: fromPaise(amtPaise).toFixed(2),
        paymentMode:
          storedSettle?.paymentMode ??
          feeItem?.paymentMode ??
          memItem?.paymentMode ??
          "cash",
        upiId: storedSettle?.upiId ?? feeItem?.upiId ?? memItem?.upiId ?? null,
        utrReference:
          storedSettle?.utrReference ??
          feeItem?.utrReference ??
          memItem?.utrReference ??
          null,
        status: txStatus,
        payoutApproved: isApproved,
      });
    }

    workHistory.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    paymentHistory.sort((a, b) =>
      (b.confirmedAt || b.paidAt || b.date).localeCompare(
        a.confirmedAt || a.paidAt || a.date
      )
    );

    const pendingPaise = Math.max(0, approvedPaise - verifiedPaise);
    return {
      totalWork,
      totalAccepted,
      approvedPaise,
      verifiedPaise,
      pendingPaise,
      unapprovedPaise,
      workHistory,
      paymentHistory,
      dayBuckets,
    };
  };

  // Pre-collect years across the target member first
  computeForOneMember(targetId, null, null);
  const resolvedYear =
    params.year !== undefined && params.year !== null
      ? params.year
      : params.month !== undefined && params.month !== null
      ? Math.max(...yearsSet)
      : null;
  const resolvedMonth =
    params.month !== undefined && params.month !== null ? params.month : null;

  const targetResult = computeForOneMember(targetId, resolvedYear, resolvedMonth);

  // Build heatmap day sequence
  let startStr = "";
  let endStr = "";
  if (resolvedYear !== null && resolvedMonth !== null) {
    const daysInMonth = new Date(resolvedYear, resolvedMonth, 0).getDate();
    startStr = `${resolvedYear}-${String(resolvedMonth).padStart(2, "0")}-01`;
    endStr = `${resolvedYear}-${String(resolvedMonth).padStart(2, "0")}-${String(
      daysInMonth
    ).padStart(2, "0")}`;
  } else if (resolvedYear !== null) {
    startStr = `${resolvedYear}-01-01`;
    endStr = `${resolvedYear}-12-31`;
  } else {
    let maxMs = Date.parse(`${toIstDateStr()}T00:00:00Z`);
    for (const dStr of targetResult.dayBuckets.keys()) {
      const ms = Date.parse(`${dStr}T00:00:00Z`);
      if (!Number.isNaN(ms) && ms > maxMs) maxMs = ms;
    }
    endStr = new Date(maxMs).toISOString().slice(0, 10);
    startStr = new Date(maxMs - 364 * 24 * 3600 * 1000).toISOString().slice(0, 10);
  }

  const maxUnits = Math.max(
    0,
    ...Array.from(targetResult.dayBuckets.values()).map((b) => b.units)
  );
  const heatmapDays: ProgressHeatmapDay[] = [];
  let cursorMs = Date.parse(`${startStr}T00:00:00Z`);
  const endMs = Date.parse(`${endStr}T00:00:00Z`);
  while (cursorMs <= endMs) {
    const iso = new Date(cursorMs).toISOString().slice(0, 10);
    const b = targetResult.dayBuckets.get(iso);
    if (!b || b.units <= 0) {
      heatmapDays.push({
        date: iso,
        unitsCompleted: 0,
        acceptedQuantity: 0,
        earnings: "0.00",
        approvedEarnings: "0.00",
        level: 0,
        tasks: [],
      });
    } else {
      const ratio = maxUnits > 0 ? b.units / maxUnits : 1;
      const level: 0 | 1 | 2 | 3 | 4 =
        ratio >= 0.75 ? 4 : ratio >= 0.5 ? 3 : ratio >= 0.25 ? 2 : 1;
      heatmapDays.push({
        date: iso,
        unitsCompleted: b.units,
        acceptedQuantity: b.accepted,
        earnings: fromPaise(b.earningsPaise).toFixed(2),
        approvedEarnings: fromPaise(b.approvedPaise).toFixed(2),
        level,
        tasks: b.tasks,
      });
    }
    cursorMs += 24 * 3600 * 1000;
  }

  const targetMem = allMembers.find((m) => m.id === targetId);
  const targetProf = profilesMap[targetId];
  const canonicalRole: "leader" | "member" | "checker" =
    targetMem?.role === "leader" || targetMem?.role === "checker"
      ? targetMem.role
      : targetProf?.canonical_role ??
        (targetId === "22222222-2222-4222-8222-000000000001"
          ? "leader"
          : targetId === "22222222-2222-4222-8222-000000000003"
          ? "checker"
          : "member");

  const leaderProf = profilesMap["22222222-2222-4222-8222-000000000001"];
  const shgName =
    targetProf?.shg_name ||
    leaderProf?.shg_name ||
    "Demo Enterprise Collective A";

  const skillsList = targetProf?.skills?.length
    ? targetProf.skills
    : (targetMem?.skills ?? []).map((s) => ({
        name: s,
        level: "experienced" as const,
        score: 85 as const,
      }));

  const groupMembers: ProgressMemberOption[] =
    normViewer === "leader"
      ? allMembers.map((m) => ({
          memberId: m.id,
          name: profilesMap[m.id]?.display_name || m.name,
          role: m.role,
          photoUrl: profilesMap[m.id]?.photo_url ?? null,
          skills: m.skills,
        }))
      : [];

  let shgOverview: MemberProgressResponse["shgOverview"] = null;
  if (normViewer === "leader") {
    let shgWork = 0;
    let shgAcc = 0;
    let shgApp = 0;
    let shgVer = 0;
    for (const m of allMembers) {
      const r = computeForOneMember(m.id, resolvedYear, resolvedMonth);
      shgWork += r.totalWork;
      shgAcc += r.totalAccepted;
      shgApp += r.approvedPaise;
      shgVer += r.verifiedPaise;
    }
    shgOverview = {
      activeMembersCount: allMembers.length,
      totalWorkCompleted: shgWork,
      totalAcceptedUnits: shgAcc,
      totalApprovedEarnings: fromPaise(shgApp).toFixed(2),
      totalAmountReceived: fromPaise(shgVer).toFixed(2),
      pendingBalance: fromPaise(Math.max(0, shgApp - shgVer)).toFixed(2),
    };
  }

  return {
    profile: {
      memberId: targetId,
      groupId:
        targetProf?.group_id ||
        leaderProf?.group_id ||
        "11111111-1111-4111-8111-000000000001",
      name:
        targetProf?.display_name ||
        targetMem?.name ||
        (canonicalRole === "leader"
          ? "Group Coordinator (Demo)"
          : canonicalRole === "checker"
          ? "Quality Checker (Demo)"
          : "SHG Member (Demo)"),
      role: canonicalRole,
      shgName,
      villageArea: targetProf?.village_area || leaderProf?.village_area || "",
      photoUrl: targetProf?.photo_url ?? null,
      skills: skillsList,
      dailyHours: targetProf?.daily_hours ?? 4.5,
      availableForOrders:
        targetProf?.available_for_orders ?? targetMem?.isAvailable ?? true,
      upiId: targetProf?.upi_id ?? null,
    },
    summary: {
      totalWorkCompleted: targetResult.totalWork,
      totalAcceptedUnits: targetResult.totalAccepted,
      totalApprovedEarnings: fromPaise(targetResult.approvedPaise).toFixed(2),
      totalAmountReceived: fromPaise(targetResult.verifiedPaise).toFixed(2),
      pendingBalance: fromPaise(targetResult.pendingPaise).toFixed(2),
      unapprovedEstimatedEarnings: fromPaise(targetResult.unapprovedPaise).toFixed(2),
    },
    heatmapDays,
    workHistory: targetResult.workHistory,
    paymentHistory: targetResult.paymentHistory,
    availableYears: Array.from(yearsSet).sort((a, b) => b - a),
    selectedYear: resolvedYear,
    selectedMonth: resolvedMonth,
    viewerRole: normViewer,
    canInspectGroup: normViewer === "leader",
    groupMembers,
    shgOverview,
  };
}
