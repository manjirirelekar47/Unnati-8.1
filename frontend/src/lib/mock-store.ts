import {
  MOCK_AGENT_EVENTS,
  MOCK_ORDERS,
  MOCK_PAYOUTS,
  MOCK_PROPOSALS,
  MOCK_READINESS,
} from "./mock-data";
import type {
  AgentEvent,
  AllocationPlanRecord,
  ApprovalReplyRecord,
  CostSnapshotRecord,
  EvidenceRecord,
  Order,
  OrderPayoutSummary,
  OrderReadiness,
  Proposal,
  QualityInspectionRecord,
  WorkLogRecord,
} from "@/types/api";

export interface MockState {
  orders: Order[];
  readiness: Record<string, OrderReadiness>;
  proposals: Proposal[];
  payouts: Record<string, OrderPayoutSummary>;
  agentEvents: AgentEvent[];
  workLogs: WorkLogRecord[];
  inspections: QualityInspectionRecord[];
  approvalReplies: ApprovalReplyRecord[];
  evidence: EvidenceRecord[];
  costSnapshots: CostSnapshotRecord[];
  allocationPlans: AllocationPlanRecord[];
}

const STORAGE_KEY = "unnati_mock_state_v1";

const SEED_WORK_LOGS: WorkLogRecord[] = [
  {
    id: "wl-seed-1",
    orderId: "11111111-1111-4111-8111-111111111101",
    orderTitle: "Mango Pickle & Roasted Masala Jars",
    memberId: "44444444-4444-4444-8444-444444444404",
    memberName: "Member D (Jar Filling & Sealing)",
    taskName: "Pickling, jar filling & lid sealing",
    unitsCompleted: 70,
    hoursWorked: 6,
    unitLabel: "jars",
    notes: "Batch 1 sealed and labelled.",
    status: "verified",
    createdAt: "2026-12-01T14:20:00Z",
  },
  {
    id: "wl-seed-2",
    orderId: "11111111-1111-4111-8111-111111111101",
    orderTitle: "Mango Pickle & Roasted Masala Jars",
    memberId: "44444444-4444-4444-8444-444444444405",
    memberName: "Member E (Spice Roasting & Packing)",
    taskName: "Spice roasting, grinding & weighing",
    unitsCompleted: 56,
    hoursWorked: 5.5,
    unitLabel: "packs",
    notes: "Roasted batch packed in 500g moisture-proof pouches.",
    status: "recorded",
    createdAt: "2026-12-02T09:10:00Z",
  },
  {
    id: "wl-seed-3",
    orderId: "11111111-1111-4111-8111-111111111102",
    orderTitle: "Hand-Printed Cotton Tote Sets",
    memberId: "44444444-4444-4444-8444-444444444401",
    memberName: "Member A (Block Printing)",
    taskName: "Block printing & curing",
    unitsCompleted: 30,
    hoursWorked: 7,
    unitLabel: "sets",
    notes: "Completed ahead of deadline.",
    status: "verified",
    createdAt: "2026-11-30T16:45:00Z",
  },
];

const SEED_INSPECTIONS: QualityInspectionRecord[] = [
  {
    id: "qc-seed-1",
    orderId: "11111111-1111-4111-8111-111111111101",
    orderTitle: "Mango Pickle & Roasted Masala Jars",
    inspectorName: "Sunita Tai (Quality Checker)",
    acceptedQuantity: 112,
    reworkQuantity: 6,
    rejectedQuantity: 0,
    checklist: MOCK_ORDERS[0].items[0].qualityChecklist,
    notes: "6 jars need fresh batch-date stickers before dispatch.",
    passed: false,
    createdAt: "2026-12-02T09:18:00Z",
  },
  {
    id: "qc-seed-2",
    orderId: "11111111-1111-4111-8111-111111111102",
    orderTitle: "Hand-Printed Cotton Tote Sets",
    inspectorName: "Sunita Tai (Quality Checker)",
    acceptedQuantity: 100,
    reworkQuantity: 0,
    rejectedQuantity: 0,
    checklist: MOCK_ORDERS[1].items[0].qualityChecklist,
    notes: "All 100 tote sets passed handle stitch and print check.",
    passed: true,
    createdAt: "2026-12-01T17:00:00Z",
  },
];

const SEED_APPROVAL_REPLIES: ApprovalReplyRecord[] = [
  {
    id: "rep-seed-1",
    proposalId: "33333333-3333-4333-8333-333333333301",
    memberId: "m-01",
    memberName: "Mangalatai Shinde",
    channel: "sms",
    replyText: "HOY 15750",
    decision: "approved",
    timestamp: "2026-12-02T07:45:00Z",
  },
  {
    id: "rep-seed-2",
    proposalId: "33333333-3333-4333-8333-333333333301",
    memberId: "m-02",
    memberName: "Sunita Pawar",
    channel: "app",
    replyText: "Approved in app",
    decision: "approved",
    timestamp: "2026-12-02T08:05:00Z",
  },
  {
    id: "rep-seed-3",
    proposalId: "33333333-3333-4333-8333-333333333301",
    memberId: "m-03",
    memberName: "Kavita Jadhav",
    channel: "sms",
    replyText: "YES",
    decision: "approved",
    timestamp: "2026-12-02T08:12:00Z",
  },
  {
    id: "rep-seed-4",
    proposalId: "33333333-3333-4333-8333-333333333301",
    memberId: "m-04",
    memberName: "Rekha More",
    channel: "voice",
    replyText: "हां मंजूर",
    decision: "approved",
    timestamp: "2026-12-02T08:15:00Z",
  },
  {
    id: "rep-seed-5",
    proposalId: "33333333-3333-4333-8333-333333333302",
    memberId: "m-01",
    memberName: "Mangalatai Shinde",
    channel: "app",
    replyText: "Approved payout release",
    decision: "approved",
    timestamp: "2026-12-02T10:15:00Z",
  },
];

const SEED_EVIDENCE: EvidenceRecord[] = [
  {
    id: "ev-seed-1",
    orderId: "11111111-1111-4111-8111-111111111101",
    orderTitle: "Mango Pickle & Roasted Masala Jars",
    title: "Jar Sealing & Spice Batch Check",
    category: "quality",
    capturedBy: "Sunita Tai",
    notes: "500g glass jars checked for airtight seal and net weight.",
    imageDataUrl: "/images/shg-food.jpg",
    createdAt: "2026-12-02T09:20:00Z",
  },
  {
    id: "ev-seed-2",
    orderId: "11111111-1111-4111-8111-111111111102",
    orderTitle: "Hand-Printed Cotton Tote Sets",
    title: "Finished Tote Bundles Ready for Dispatch",
    category: "packaging",
    capturedBy: "Member C (Finishing & Packing)",
    notes: "100 cotton tote sets folded and bundled in sets of 10.",
    imageDataUrl: "/images/shg-garments.jpg",
    createdAt: "2026-12-02T10:00:00Z",
  },
  {
    id: "ev-seed-3",
    orderId: "11111111-1111-4111-8111-111111111103",
    orderTitle: "Hand-Painted Terracotta Festival Planters",
    title: "Sample Kiln Finish & Paint Reference",
    category: "production",
    capturedBy: "Kala Gram Lead",
    notes: "Pre-production sample approved by buyer.",
    imageDataUrl: "/images/shg-crafts.jpg",
    createdAt: "2026-12-01T11:30:00Z",
  },
];

const SEED_COST_SNAPSHOTS: CostSnapshotRecord[] = [
  {
    id: "snap-seed-1",
    version: 1,
    createdAt: "Seeded Golden Scenario",
    orderName: "100 Cotton Tote Bags (District Event)",
    orderQuantity: 100,
    totalCost: 17000,
    recommendedPrice: 20400,
    buyerOffer: 19000,
    status: "below_target",
  },
];

function createSeedState(): MockState {
  return structuredClone({
    orders: MOCK_ORDERS,
    readiness: MOCK_READINESS,
    proposals: MOCK_PROPOSALS,
    payouts: MOCK_PAYOUTS,
    agentEvents: MOCK_AGENT_EVENTS,
    workLogs: SEED_WORK_LOGS,
    inspections: SEED_INSPECTIONS,
    approvalReplies: SEED_APPROVAL_REPLIES,
    evidence: SEED_EVIDENCE,
    costSnapshots: SEED_COST_SNAPSHOTS,
    allocationPlans: [],
  });
}

let memoryState: MockState | null = null;

export function getMockState(): MockState {
  if (typeof window === "undefined") {
    if (!memoryState) memoryState = createSeedState();
    return memoryState;
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<MockState>;
      const base = createSeedState();
      return {
        orders: parsed.orders ?? base.orders,
        readiness: parsed.readiness ?? base.readiness,
        proposals: parsed.proposals ?? base.proposals,
        payouts: parsed.payouts ?? base.payouts,
        agentEvents: parsed.agentEvents ?? base.agentEvents,
        workLogs: parsed.workLogs ?? base.workLogs,
        inspections: parsed.inspections ?? base.inspections,
        approvalReplies: parsed.approvalReplies ?? base.approvalReplies,
        evidence: parsed.evidence ?? base.evidence,
        costSnapshots: parsed.costSnapshots ?? base.costSnapshots,
        allocationPlans: parsed.allocationPlans ?? base.allocationPlans,
      };
    }
  } catch {
    // Fallback to in-memory seed
  }
  if (!memoryState) memoryState = createSeedState();
  return memoryState;
}

export function saveMockState(next: MockState): void {
  memoryState = next;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota issues (e.g. large images)
    }
  }
}

export function updateMockState(updater: (current: MockState) => MockState): MockState {
  const current = getMockState();
  const next = updater(current);
  saveMockState(next);
  return next;
}

export function resetMockState(): MockState {
  const fresh = createSeedState();
  saveMockState(fresh);
  return fresh;
}
