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
  fairWageFloorPerUnit?: MoneyString | null;
  laborRatePerUnit?: MoneyString | null;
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
  | "buyer_counter"
  | "quality_rework"
  | "rescue_plan";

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
  laborRatePerUnit?: MoneyString | null;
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
  eventType?: string;
  stepTitle: string;
  plainExplanation: string;
  status: AgentEventStatus;
  timestamp: ISODateTimeString;
  requiresApproval?: boolean;
  metadata?: Record<string, unknown>;
};

export type WorkLogInput = {
  orderId: UUID;
  itemId?: UUID;
  memberId: UUID;
  taskName: string;
  quantity: number;
  unitLabel: string;
  notes?: string;
};

export type EnterpriseCategoryConfig = {
  id: string;
  title: string;
  description: string;
  image: string;
  defaultUnits: UnitOption[];
  suggestedChecks: QualityCheck[];
};

export type RagCitation = {
  doc_id: string;
  title: string;
  doc_type: string;
  section: string;
  score: number;
  excerpt: string;
};

export type RagQueryMatch = {
  source: string;
  docId?: string;
  section?: string;
  score: number;
  snippet: string;
};

export type RagQueryResponse = {
  query: string;
  found: boolean;
  answer: string;
  citations: RagCitation[];
  matches: RagQueryMatch[];
};

export type AuthSessionResponse = {
  accessToken: string;
  tokenType: "bearer";
  expiresIn: number;
  memberId: string;
  groupId: string;
  role: "leader" | "member" | "checker";
  displayName: string;
};

export type OtpSendResponse = {
  challengeId: string;
  maskedMobile: string;
  provider: string;
  expiresInSeconds: number;
  cooldownSeconds: number;
  devOtp?: string | null;
};

export type BuyerPaymentConfirmInput = {
  paymentRef?: string;
  payerName?: string;
  paidAmount?: string;
  notes?: string;
  paymentToken?: string;
};

export type BuyerPaymentLinkResponse = {
  orderId: string;
  token: string;
  path: string;
};

export type BuyerMilestoneResponse = {
  order: Order;
  readiness: OrderReadiness;
  qualityPassed: boolean;
  buyerPaid: boolean;
  quorumApproved: boolean;
  paymentRef?: string | null;
  payerName?: string | null;
  paidAmount?: string | null;
  paymentConfirmedAt?: string | null;
};

export type MaterialStockItem = {
  id: string;
  groupId?: string;
  orderId: string;
  materialName: string;
  unit: string;
  purchasedQty: number;
  consumedQty: number;
  remainingQty: number;
  unitCost: string;
  supplier?: string | null;
  updatedAt: string;
};

export type MaterialStockInput = {
  materialName: string;
  unit: string;
  purchasedQty: number;
  consumedQty?: number;
  unitCost?: string;
  supplier?: string;
};

export type MemberRecord = {
  id: string;
  groupId: string;
  name: string;
  role: "leader" | "member" | "checker";
  mobileNumber?: string | null;
  skills: string[];
  availableCapacity: number;
  currentAssignedLoad: number;
  remainingCapacity: number;
  isAvailable: boolean;
  isActive: boolean;
  language: string;
  createdAt: string;
};

export type CreateMemberPayload = {
  name: string;
  role: "leader" | "member" | "checker";
  mobileNumber?: string;
  skills?: string[];
  availableCapacity?: number;
  isAvailable?: boolean;
  language?: "en" | "mr" | "hi";
};

export type UpdateMemberPayload = {
  name?: string;
  role?: "leader" | "member" | "checker";
  mobileNumber?: string;
  skills?: string[];
  availableCapacity?: number;
  isAvailable?: boolean;
  isActive?: boolean;
  language?: "en" | "mr" | "hi";
};

export type GroupRegisterPayload = {
  groupName: string;
  primaryLanguage: "en" | "mr" | "hi";
  leaderName: string;
  leaderMobile: string;
};

export type GroupRegisterResponse = {
  group: {
    id: string;
    name: string;
    primaryLanguage: "en" | "mr" | "hi";
    createdAt: string;
    leaderMemberId?: string | null;
    accessToken?: string | null;
  };
  leader: MemberRecord;
  session: AuthSessionResponse;
};

export type ReworkRecord = {
  id: string;
  groupId: string;
  orderId: string;
  defectId?: string | null;
  assignedMemberId?: string | null;
  reworkQuantity: number;
  resolvedQuantity: number;
  rejectedQuantity: number;
  followUpNotes?: string | null;
  recheckPassed: boolean;
  recheckBy?: string | null;
  createdAt: string;
  resolvedAt?: string | null;
};

export type QualityChecksListResponse = {
  orderId: string;
  qualityChecks: Array<{
    id: string;
    label: string;
    passed: boolean;
    inspectedQuantity: number;
    acceptedQuantity: number;
    reworkQuantity: number;
    rejectedQuantity: number;
    notes?: string | null;
    createdAt: string;
  }>;
  reworkRecords: ReworkRecord[];
  readiness: OrderReadiness;
};
