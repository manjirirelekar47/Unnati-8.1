export type UUID = string;
export type ISODateTimeString = string;
/** INR decimal string e.g. "20400.00" */
export type MoneyString = string;

export type UnitOption = {
  id: string;
  label: string;
  abbreviation: string;
};

export type QualityCheck = {
  id: string;
  label: string;
  required: boolean;
  passed?: boolean;
  notes?: string;
};

export type OrderItem = {
  id: UUID;
  productCategoryId: string;
  categoryLabel: string;
  productName: string;
  quantity: number;
  unit: UnitOption;
  qualityChecklist: QualityCheck[];
};

export type OrderStatus =
  | "enquiry"
  | "proposed"
  | "in_progress"
  | "quality_review"
  | "ready_for_dispatch"
  | "completed";

export type Order = {
  id: UUID;
  code: string;
  buyerName: string;
  title: string;
  categoryLabel: string;
  status: OrderStatus;
  dueDate: ISODateTimeString;
  totalAmount: MoneyString;
  buyerPaid: boolean;
  qualityPassed: boolean;
  quorumApproved: boolean;
  items: OrderItem[];
  createdAt: ISODateTimeString;
  updatedAt: ISODateTimeString;
};

export type CreateOrderInput = {
  buyerName: string;
  title: string;
  categoryLabel: string;
  dueDate: ISODateTimeString;
  totalAmount: MoneyString;
  items: Array<{
    productCategoryId: string;
    categoryLabel: string;
    productName: string;
    quantity: number;
    unit: UnitOption;
    qualityChecklist: QualityCheck[];
  }>;
};

/** Mirrors backend/app/engines/readiness_engine.py OrderReadinessResult */
export type OrderReadiness = {
  order_id: UUID;
  ordered_quantity: number;
  logged_quantity: number;
  inspected_quantity: number;
  accepted_quantity: number;
  rework_quantity: number;
  rejected_quantity: number;
  pending_production_quantity: number;
  pending_inspection_quantity: number;
  dispatch_ready: boolean;
  block_reasons: string[];
};

export type ProposalType =
  | "pricing_quote"
  | "allocation_plan"
  | "payout_release"
  | "buyer_counter";

export type ProposalStatus = "pending" | "approved" | "rejected" | "expired";

export type Proposal = {
  id: UUID;
  orderId?: UUID;
  type: ProposalType;
  title: string;
  orderName: string;
  categoryLabel: string;
  summary: string;
  plainExplanation: string;
  totalCost?: MoneyString;
  recommendedPrice?: MoneyString;
  buyerOffer?: MoneyString | null;
  quantity?: number;
  unitLabel?: string;
  warnings: string[];
  status: ProposalStatus;
  approvalsReceived: number;
  approvalsRequired: number;
  expiresAt: ISODateTimeString;
  createdAt: ISODateTimeString;
};

/** Mirrors backend/app/engines/payout_engine.py PayoutStage */
export type PayoutStage =
  | "work_done"
  | "quality_passed"
  | "buyer_paid"
  | "payout_approved";

/** Mirrors backend/app/engines/payout_engine.py MemberPayoutItem */
export type MemberPayoutItem = {
  member_id: UUID;
  member_name: string;
  task_name: string;
  logged_quantity: number;
  accepted_quantity: number;
  rework_quantity: number;
  rejected_quantity: number;
  unit_label?: string;
  piece_rate: MoneyString;
  gross_piece_earnings: MoneyString;
  bonus: MoneyString;
  deductions: MoneyString;
  net_payout: MoneyString;
  stage: PayoutStage;
  explanation_facts: Record<string, unknown>;
  plain_explanation?: string;
};

/** Mirrors backend/app/engines/payout_engine.py OrderPayoutSummary */
export type OrderPayoutSummary = {
  order_id: UUID;
  order_title?: string;
  unit_label?: string;
  stage: PayoutStage;
  quality_passed: boolean;
  buyer_paid: boolean;
  quorum_approved: boolean;
  release_allowed: boolean;
  total_logged_units: number;
  total_accepted_units: number;
  total_rework_units: number;
  total_rejected_units: number;
  total_gross_payout: MoneyString;
  total_deductions: MoneyString;
  total_net_payout: MoneyString;
  items: MemberPayoutItem[];
};

export type AgentEventStatus =
  | "running"
  | "completed"
  | "waiting_human"
  | "failed";

export type AgentEvent = {
  id: UUID;
  orderId?: UUID;
  orderTitle?: string;
  agentName: string;
  stepTitle: string;
  plainExplanation: string;
  status: AgentEventStatus;
  timestamp: ISODateTimeString;
  requiresApproval?: boolean;
};

export type WorkLogInput = {
  orderId: UUID;
  itemId?: UUID;
  memberId: UUID;
  memberName?: string;
  taskName: string;
  quantity: number;
  hoursWorked?: number;
  unitLabel: string;
  notes?: string;
};

export type WorkLogRecord = {
  id: UUID;
  orderId: UUID;
  orderTitle?: string;
  memberId: UUID;
  memberName: string;
  taskName?: string;
  unitsCompleted: number;
  hoursWorked: number;
  unitLabel?: string;
  notes?: string | null;
  status: "recorded" | "verified";
  createdAt: ISODateTimeString;
};

export type QualityInspectionInput = {
  orderId: UUID;
  inspectorName: string;
  acceptedQuantity: number;
  reworkQuantity: number;
  rejectedQuantity: number;
  checklist: QualityCheck[];
  notes?: string;
  passed: boolean;
};

export type QualityInspectionRecord = QualityInspectionInput & {
  id: UUID;
  orderTitle?: string;
  createdAt: ISODateTimeString;
};

export type SmsApprovalInput = {
  proposalId: UUID;
  memberId: UUID;
  memberName?: string;
  smsText: string;
};

export type SmsApprovalResult = {
  proposalId: UUID;
  memberId: UUID;
  decision: "approved" | "rejected" | "invalid";
  quorumReached: boolean;
};

export type ApprovalReplyRecord = {
  id: UUID;
  proposalId: UUID;
  memberId: UUID;
  memberName: string;
  channel: "app" | "sms" | "voice";
  replyText: string;
  decision: "approved" | "rejected" | "invalid";
  timestamp: ISODateTimeString;
};

export type EvidenceCategory = "production" | "quality" | "packaging" | "dispatch";

export type EvidenceInput = {
  orderId: UUID;
  title: string;
  category: EvidenceCategory;
  capturedBy: string;
  notes?: string;
  imageDataUrl?: string;
};

export type EvidenceRecord = EvidenceInput & {
  id: UUID;
  orderTitle?: string;
  createdAt: ISODateTimeString;
};

export type CostSnapshotRecord = {
  id?: string;
  version: number;
  createdAt: string;
  orderId?: string | null;
  orderName: string;
  orderQuantity: number;
  totalCost: number;
  recommendedPrice: number;
  buyerOffer: number | null;
  status: string;
};

export type AllocationPlanRecord = {
  id?: string;
  orderId?: string | null;
  requiredSkill: string;
  quantityRequired: number;
  allocatedTotal: number;
  shortfallQuantity: number;
  dueDate: string;
  assignments: Array<{
    memberId: string;
    memberName: string;
    assignedQuantity: number;
    dueDate: string;
    status: string;
  }>;
  auditLog?: Array<{
    id: string;
    timestamp: string;
    memberName: string;
    previousQty: number;
    newQty: number;
    reason: string;
  }>;
  status?: string;
  createdAt?: string;
};

export type EnterpriseCategoryConfig = {
  id: string;
  title: string;
  description: string;
  image: string;
  defaultUnits: UnitOption[];
  suggestedChecks: QualityCheck[];
};
