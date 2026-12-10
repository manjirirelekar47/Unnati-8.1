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
import type {
  AgentEvent,
  Announcement,
  CreateAnnouncementInput,
  MemberPayoutItem,
  Order,
  OrderPayoutSummary,
  OrderReadiness,
  Proposal,
  ProposalStatus,
  QualityCheck,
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
export const ANNOUNCEMENTS_STORAGE_KEY = "unnati_announcements_v1";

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
}

export interface StoredWorkLogEntry {
  id: string;
  orderId: string;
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
    ANNOUNCEMENTS_STORAGE_KEY,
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
  const entry: StoredWorkLogEntry = {
    id,
    orderId: payload.orderId,
    memberId: payload.memberId,
    memberName: payload.memberId === "22222222-2222-4222-8222-000000000002"
      ? "SHG Member (Demo)"
      : payload.memberId === "22222222-2222-4222-8222-000000000001"
      ? "Group Coordinator (Demo)"
      : "SHG Member",
    taskName: payload.taskName,
    quantity: Math.max(1, Math.round(payload.quantity)),
    unitLabel: payload.unitLabel || "units",
    notes: payload.notes,
    timestamp: new Date().toISOString(),
  };
  writeJson(WORK_LOGS_STORAGE_KEY, [entry, ...logs]);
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

export function readMockEvidenceProofs(): StoredEvidenceProof[] {
  return readJson<StoredEvidenceProof[]>(EVIDENCE_PROOFS_STORAGE_KEY, []);
}

export function appendMockEvidenceProof(proof: StoredEvidenceProof): StoredEvidenceProof[] {
  const existing = readMockEvidenceProofs();
  const next = [proof, ...existing];
  writeJson(EVIDENCE_PROOFS_STORAGE_KEY, next);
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
  const workLogs = readMockWorkLogs();
  const allocations = readMockAllocationPlans();

  return [...readMockCreatedOrders(), ...MOCK_ORDERS].map((ord) => {
    const buyerPaid = Boolean(paidMap[ord.id] || ord.buyerPaid);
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

export function computeMockOrderPayouts(orderId: string): OrderPayoutSummary {
  const paidMap = readMockBuyerPayments();
  const approvedMap = readMockPayoutApprovals();
  const qualityMap = readMockQualityInspections();
  const workLogs = readMockWorkLogs().filter((w) => w.orderId === orderId);
  const matchedOrder = getAllMockOrdersHydrated().find((o) => o.id === orderId);

  const base: OrderPayoutSummary = MOCK_PAYOUTS[orderId] ?? {
    order_id: orderId,
    order_title: matchedOrder?.title ?? "SHG Order",
    unit_label: matchedOrder?.items[0]?.unit.label ?? "units",
    stage: "work_done",
    quality_passed: matchedOrder?.qualityPassed ?? false,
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
  };

  const qualityInsp = qualityMap[orderId];
  const qualityPassed = qualityInsp ? qualityInsp.gatePassed : base.quality_passed;
  const buyerPaid = Boolean(paidMap[orderId] || base.buyer_paid);
  const quorumApproved = Boolean(approvedMap[orderId] || base.quorum_approved);

  const defaultPieceRate =
    base.items[0]?.piece_rate ??
    (matchedOrder && matchedOrder.items[0]?.quantity
      ? ((Number(matchedOrder.totalAmount) * 0.7) / matchedOrder.items[0].quantity).toFixed(2)
      : "70.00");

  const items: MemberPayoutItem[] = base.items.map((it) => ({ ...it }));
  for (const log of workLogs) {
    const idx = items.findIndex((m) => m.member_id === log.memberId);
    const rate = Number(defaultPieceRate) || 70;
    if (idx >= 0) {
      const existing = items[idx];
      const nextLogged = existing.logged_quantity + log.quantity;
      const nextAccepted = qualityPassed
        ? Math.max(existing.accepted_quantity, nextLogged)
        : existing.accepted_quantity;
      const nextGross = (nextAccepted * Number(existing.piece_rate)).toFixed(2);
      const nextNet = Math.max(0, Number(nextGross) - Number(existing.deductions)).toFixed(2);
      items[idx] = {
        ...existing,
        logged_quantity: nextLogged,
        accepted_quantity: nextAccepted,
        gross_piece_earnings: nextGross,
        net_payout: nextNet,
      };
    } else {
      const accepted = qualityPassed ? log.quantity : 0;
      const net = (accepted * rate).toFixed(2);
      items.push({
        member_id: log.memberId,
        member_name: log.memberName,
        task_name: log.taskName,
        logged_quantity: log.quantity,
        accepted_quantity: accepted,
        rework_quantity: 0,
        rejected_quantity: 0,
        unit_label: log.unitLabel,
        piece_rate: defaultPieceRate,
        gross_piece_earnings: net,
        bonus: "0.00",
        deductions: "0.00",
        net_payout: net,
        stage: "work_done",
        explanation_facts: {
          logged: log.quantity,
          accepted,
          rate: defaultPieceRate,
        },
        plain_explanation: `Logged ${log.quantity} ${log.unitLabel} for ${log.taskName}.`,
      });
    }
  }

  const extraLogged = workLogs.reduce((s, w) => s + w.quantity, 0);
  const totalLogged = base.total_logged_units + extraLogged;
  const totalAccepted = qualityInsp ? qualityInsp.accepted : base.total_accepted_units;
  const totalRework = qualityInsp ? qualityInsp.rework : base.total_rework_units;
  const totalRejected = qualityInsp ? qualityInsp.rejected : base.total_rejected_units;

  let totalGross = items.reduce((s, m) => s + Number(m.gross_piece_earnings), 0);
  let totalDeductions = items.reduce((s, m) => s + Number(m.deductions), 0);
  if (items.length === 0 && totalAccepted > 0) {
    totalGross = totalAccepted * (Number(defaultPieceRate) || 70);
    totalDeductions = 0;
  }
  const totalNet = Math.max(0, totalGross - totalDeductions);

  const releaseAllowed = Boolean(qualityPassed && buyerPaid && quorumApproved);
  const nextStage: OrderPayoutSummary["stage"] = releaseAllowed
    ? "payout_approved"
    : qualityPassed && buyerPaid
    ? "buyer_paid"
    : qualityPassed
    ? "quality_passed"
    : "work_done";

  return {
    ...base,
    quality_passed: qualityPassed,
    buyer_paid: buyerPaid,
    quorum_approved: quorumApproved,
    release_allowed: releaseAllowed,
    stage: nextStage,
    total_logged_units: totalLogged,
    total_accepted_units: totalAccepted,
    total_rework_units: totalRework,
    total_rejected_units: totalRejected,
    total_gross_payout: totalGross.toFixed(2),
    total_deductions: totalDeductions.toFixed(2),
    total_net_payout: totalNet.toFixed(2),
    items: items.map((it) => ({ ...it, stage: nextStage })),
  };
}
