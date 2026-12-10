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

export type MonitorRunResponse = {
  runId: string;
  scannedCount: number;
  highestRiskLevel: string;
  riskScore: number;
  requiresHumanApproval: boolean;
  proposalId?: string | null;
  proposal?: Proposal | null;
  alerts: string[];
  rescueActions: string[];
};

export type DisputeCreateInput = {
  memberId?: string;
  payoutItemId?: string;
  reason: string;
};

export type DisputeRecord = {
  id: UUID;
  groupId: UUID;
  orderId: UUID;
  memberId: UUID;
  payoutItemId?: UUID | null;
  reason: string;
  status: "open" | "resolved";
  resolutionNotes?: string | null;
  createdAt: ISODateTimeString;
  resolvedAt?: ISODateTimeString | null;
};

export type InviteCodeRole = "quality_checker" | "member";

export type InviteCodeItem = {
  code: string;
  groupId: UUID;
  role: InviteCodeRole;
  createdAt: ISODateTimeString;
};

export type GroupMemberSummary = {
  id: UUID;
  groupId: UUID;
  name: string;
  role: "leader" | "member" | "checker";
  skills: string[];
  availableCapacity: number;
  currentAssignedLoad: number;
  remainingCapacity: number;
  isAvailable: boolean;
  language: string;
  consentRecorded: boolean;
  createdAt: ISODateTimeString;
};

export type KeypadMember = {
  id: UUID;
  groupId: UUID;
  memberName: string;
  phone: string;
  phoneE164: string;
  preferredLanguage: "en" | "mr" | "hi";
  createdAt: ISODateTimeString;
};

export type GroupInvitesResponse = {
  groupId: UUID;
  groupName: string;
  inviteCodes: Record<string, string>;
  codes: InviteCodeItem[];
  members: GroupMemberSummary[];
  keypadMembers: KeypadMember[];
};

export type JoinInviteRequest = {
  invite_code: string;
  member_name: string;
  phone: string;
  preferred_language: "en" | "mr" | "hi";
  expected_role?: "member" | "quality_checker" | "checker";
};

export type JoinInviteResponse = {
  group_id: UUID;
  group_name: string;
  member_id: UUID;
  member_name: string;
  role: InviteCodeRole;
  canonical_role: "checker" | "member";
  preferred_language: "en" | "mr" | "hi";
  phone: string;
  accessToken: string;
  tokenType: string;
  expiresIn: number;
};

export type CreateKeypadMemberInput = {
  member_name: string;
  phone: string;
  preferred_language: "en" | "mr" | "hi";
};

export type CreateShgGroupRequest = {
  group_name: string;
  leader_name: string;
  phone: string;
  preferred_language: "en" | "mr" | "hi";
};

export type CreateShgGroupResponse = {
  group_id: UUID;
  group_name: string;
  leader_id: UUID;
  leader_name: string;
  role: "leader";
  preferred_language: "en" | "mr" | "hi";
  phone: string;
  invites: Record<string, string>;
  inviteCodes: Record<string, string>;
  codes: InviteCodeItem[];
  accessToken: string;
  tokenType: string;
  expiresIn: number;
  createdAt: ISODateTimeString;
};

export type AnnouncementCategory =
  | "new_order"
  | "billing_status"
  | "payment_received"
  | "meeting_details"
  | "general";

export type Announcement = {
  id: UUID;
  groupId?: UUID;
  category: AnnouncementCategory;
  title: string;
  message: string;
  orderId?: UUID | null;
  orderCode?: string | null;
  createdBy?: string;
  createdByRole?: string;
  createdAt: ISODateTimeString;
};

export type CreateAnnouncementInput = {
  category: AnnouncementCategory;
  title: string;
  message: string;
  orderId?: UUID | null;
  orderCode?: string | null;
};
