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
import { clearWorkOfferResponses } from "./work-offers";
import type {
  AgentEvent,
  Announcement,
  CreateAnnouncementInput,
  MemberPayoutItem,
  MemberQualityInspectionItem,
  MemberQualitySummaryRow,
  MemberQualityUpdateInput,
  Order,
  OrderMemberQualityResponse,
  OrderPayoutSummary,
  OrderReadiness,
  Proposal,
  ProposalStatus,
  QualityCheck,
  SimpleCostingPayload,
  SimpleCostingResult,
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
const ORDER_COSTING_STORAGE_KEY = "unnati_order_costing_v1";
const MEMBER_QUALITY_STORAGE_KEY = "unnati_member_quality_v1";
export const ANNOUNCEMENTS_STORAGE_KEY = "unnati_announcements_v1";

export interface StoredOrderCostMetrics {
  orderId: string;
  orderQuantity: number;
  pieceRate: string;
  materialCostPerUnit: string;
  totalCost: string;
  fairQuote: string;
  projectedGroupProfit: string;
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
    ORDER_COSTING_STORAGE_KEY,
    MEMBER_QUALITY_STORAGE_KEY,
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
  clearWorkOfferResponses();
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
  const totalCostPaise = materialPaise + totalLabourPaise + overheadPaise;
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

  for (const log of readMockWorkLogs()) {
    if (log.orderId !== orderId) continue;
    const prev = byId.get(log.memberId);
    if (prev) {
      prev.assignedQty = prev.assignedQty + Math.max(0, log.quantity);
    } else {
      byId.set(log.memberId, {
        memberId: log.memberId,
        memberName: log.memberName,
        taskName: log.taskName || "Production task",
        assignedQty: Math.max(0, log.quantity),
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
    const saved = store[key];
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
      stage,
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
      pieceRate: costOverride?.pieceRate ?? ord.pieceRate,
      materialCostPerUnit: costOverride?.materialCostPerUnit ?? ord.materialCostPerUnit,
      totalCost: costOverride?.totalCost ?? ord.totalCost,
      fairQuote: costOverride?.fairQuote ?? ord.fairQuote,
      projectedGroupProfit: costOverride?.projectedGroupProfit ?? ord.projectedGroupProfit,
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
  const buyerPaid = Boolean(paidMap[orderId] || seededBase?.buyer_paid || matchedOrder?.buyerPaid);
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

  const items: MemberPayoutItem[] = mq.member_inspections.map((mi) => {
    const p = mi.payout;
    const pieceRateStr = p.piece_rate ?? "0.00";
    const gradeAPayStr = p.grade_a_pay ?? "0.00";
    const reworkHeldStr = p.rework_held_potential ?? "0.00";
    const rejStipendStr = p.rejected_stipend_pay ?? "0.00";
    const totalPayableStr = p.total_payable_now ?? "0.00";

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
      gross_piece_earnings: totalPayableStr,
      bonus: "0.00",
      deductions: "0.00",
      net_payout: totalPayableStr,
      stage: nextStage,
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

  const filteredItems =
    callerRole === "member"
      ? items.filter((it) => it.member_id === callerMemberId)
      : callerRole === "quality_checker" || callerRole === "checker"
      ? []
      : items;

  const totalLogged = filteredItems.reduce((s, m) => s + m.logged_quantity, 0);
  const totalAccepted = filteredItems.reduce((s, m) => s + m.accepted_quantity, 0);
  const totalRework = filteredItems.reduce((s, m) => s + m.rework_quantity, 0);
  const totalRejected = filteredItems.reduce((s, m) => s + m.rejected_quantity, 0);
  const totalNetPaise = filteredItems.reduce((s, m) => s + toPaise(m.net_payout), 0);
  const totalNet = fromPaise(totalNetPaise).toFixed(2);

  return {
    order_id: orderId,
    order_title: matchedOrder?.title ?? mq.order_title ?? "SHG Order",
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
    total_gross_payout: totalNet,
    total_deductions: "0.00",
    total_net_payout: totalNet,
    items: filteredItems,
    profit_protection: callerRole === "leader" ? mq.overall_summary : null,
  };
}
