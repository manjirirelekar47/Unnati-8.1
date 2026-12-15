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
  pieceRate?: MoneyString;
  materialCostPerUnit?: MoneyString;
  totalCost?: MoneyString;
  fairQuote?: MoneyString;
  projectedGroupProfit?: MoneyString;
  leaderCoordinationFee?: MoneyString;
  qcInspectionFee?: MoneyString;
  leader_coordination_fee?: MoneyString;
  qc_inspection_fee?: MoneyString;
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
  assigned_quantity?: number;
  logged_quantity: number;
  accepted_quantity: number;
  rework_quantity: number;
  rejected_quantity: number;
  uninspected_quantity?: number;
  unit_label?: string;
  piece_rate: MoneyString;
  material_cost_per_unit?: MoneyString;
  grade_a_pay?: MoneyString;
  rework_payable_now?: MoneyString;
  rework_held_potential?: MoneyString;
  rejection_allowance_cap?: number;
  stipend_eligible_rejected?: number;
  uncapped_excess_rejected?: number;
  stipend_rate_per_unit?: MoneyString;
  rejected_stipend_pay?: MoneyString;
  total_payable_now?: MoneyString;
  rejected_material_loss?: MoneyString;
  gross_piece_earnings: MoneyString;
  bonus: MoneyString;
  deductions: MoneyString;
  net_payout: MoneyString;
  stage: PayoutStage;
  explanation_facts: Record<string, unknown>;
  plain_explanation?: string;
  recipientRole?: "member" | "quality_checker" | "leader";
  recipient_role?: "member" | "quality_checker" | "leader";
  paymentMode?: "upi" | "cash";
  payment_mode?: "upi" | "cash";
  upiId?: string | null;
  upi_id?: string | null;
  utrReference?: string | null;
  utr_reference?: string | null;
  settlementStatus?: "pending" | "awaiting_cash_confirm" | "verified_paid";
  settlement_status?: "pending" | "awaiting_cash_confirm" | "verified_paid";
  paidAt?: string | null;
  paid_at?: string | null;
  confirmedAt?: string | null;
  confirmed_at?: string | null;
  coordinationFee?: MoneyString;
  coordination_fee?: MoneyString;
  productionPay?: MoneyString;
  production_pay?: MoneyString;
  inspectedUnits?: number;
  inspected_units?: number;
};

export type PayoutFeeItem = {
  recipientId: UUID;
  recipientName: string;
  recipientRole: "quality_checker" | "leader";
  taskName: string;
  amount: MoneyString;
  coordinationFee: MoneyString;
  productionPay: MoneyString;
  inspectedUnits: number;
  paymentMode: "upi" | "cash";
  upiId?: string | null;
  utrReference?: string | null;
  settlementStatus: "pending" | "awaiting_cash_confirm" | "verified_paid";
  paidAt?: string | null;
  confirmedAt?: string | null;
  explanationText?: string;
  explanationFacts?: Record<string, unknown>;
};

/** Mirrors backend/app/engines/payout_engine.py OrderPayoutSummary */
export type OrderPayoutSummary = {
  order_id: UUID;
  order_code?: string;
  order_title?: string;
  order_status?: string;
  due_date?: ISODateTimeString;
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
  profit_protection?: OverallQualitySummary | null;
  leaderCoordinationFee?: MoneyString | null;
  leader_coordination_fee?: MoneyString | null;
  qcInspectionFee?: MoneyString | null;
  qc_inspection_fee?: MoneyString | null;
  totalOrderPayout?: MoneyString | null;
  total_order_payout?: MoneyString | null;
  inspectedUnits?: number | null;
  inspected_units?: number | null;
  qcFeeItem?: PayoutFeeItem | null;
  qc_fee_item?: PayoutFeeItem | null;
  leaderFeeItem?: PayoutFeeItem | null;
  leader_fee_item?: PayoutFeeItem | null;
  disputeCount?: number;
  dispute_count?: number;
  openDisputeCount?: number;
  open_dispute_count?: number;
};

export type RolePayoutOverviewResponse = {
  role: "leader" | "member" | "quality_checker";
  totalPaidOut: MoneyString;
  pendingRelease: MoneyString;
  upiPaidTotal: MoneyString;
  cashPaidTotal: MoneyString;
  orders: OrderPayoutSummary[];
};

export type PayoutSettleInput = {
  recipientId: UUID;
  recipientRole: "member" | "quality_checker" | "leader";
  paymentMode: "upi" | "cash";
  upiId?: string | null;
  utrReference?: string | null;
};

export type PayoutConfirmCashInput = {
  recipientId?: UUID;
  recipientRole?: "member" | "quality_checker" | "leader";
};

export type PayoutSettlementActionResponse = {
  orderId: UUID;
  recipientId: UUID;
  recipientRole: "member" | "quality_checker" | "leader";
  paymentMode: "upi" | "cash";
  upiId?: string | null;
  utrReference?: string | null;
  settlementStatus: "pending" | "awaiting_cash_confirm" | "verified_paid";
  paidAt?: string | null;
  confirmedAt?: string | null;
  summary: OrderPayoutSummary;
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
  assignmentId?: UUID;
  memberId: UUID;
  taskName: string;
  quantity: number;
  unitLabel: string;
  notes?: string;
};

export type OrderAssignmentItem = {
  id: UUID;
  groupId: UUID;
  orderId: UUID;
  taskId: UUID;
  memberId: UUID;
  memberName: string;
  assignedQuantity: number;
  unit: string;
  dueDate: string;
  status: "not_started" | "in_progress" | "done" | "stalled";
  reason?: string;
  createdAt: string;
  updatedAt: string;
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

export type RagIngestResponse = {
  docId: string;
  title: string;
  docType: string;
  chunksCreated: number;
  totalDocuments: number;
};

export type RagDocumentSummary = {
  docId: string;
  title: string;
  docType: string;
  language: string;
  source: "seeded" | "uploaded";
  createdAt?: string | null;
};

export type VoiceAudioIntakeResponse = {
  transcript: string;
  locale: string;
  intent: string;
  extracted: {
    rawLength?: number;
    audioBytes?: number;
    mimeType?: string;
    taskName?: string;
    quantityDone?: number | null;
    unit?: string;
    needsClarification?: boolean;
    injectionDetected?: boolean;
    readback?: string;
    source?: string;
    sourceType?: string;
    orderTitle?: string | null;
    quantity?: number | null;
    buyerName?: string | null;
  };
};

export type VoiceIntakeResponse = VoiceAudioIntakeResponse;

export type AuthSessionResponse = {
  accessToken: string;
  tokenType: "bearer";
  expiresIn: number;
  memberId: string;
  groupId: string;
  role: "leader" | "member" | "checker";
  displayName: string;
  profileCompleted?: boolean;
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

export type BuyerPaymentRecord = {
  id: string;
  paymentRef: string;
  payerName: string;
  paidAmount: MoneyString;
  notes?: string | null;
  confirmedAt: string;
};

export type BuyerMilestoneResponse = {
  order: Order;
  readiness: OrderReadiness;
  qualityPassed: boolean;
  buyerPaid: boolean;
  quorumApproved: boolean;
  paymentStatus?: "unpaid" | "partial" | "paid";
  totalPaidAmount?: MoneyString;
  remainingBalance?: MoneyString;
  paymentRef?: string | null;
  payerName?: string | null;
  paidAmount?: string | null;
  paymentConfirmedAt?: string | null;
  payments?: BuyerPaymentRecord[];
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

export type DisputeResolveInput = {
  resolutionNotes: string;
  bonusAmount?: string | number;
  deductionAmount?: string | number;
  payoutItemId?: string;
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
  resolvedBy?: string | null;
  bonusAmount?: MoneyString;
  deductionAmount?: MoneyString;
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
  mobileNumber?: string | null;
  skills: string[];
  availableCapacity: number;
  currentAssignedLoad: number;
  remainingCapacity: number;
  isAvailable: boolean;
  isActive?: boolean;
  consentRecorded?: boolean;
  language: string;
  createdAt: ISODateTimeString;
};

export type MemberRecord = MemberItem;

export type CreateMemberPayload = {
  name: string;
  role: "leader" | "member" | "checker";
  mobileNumber?: string;
  skills?: string[];
  availableCapacity?: number;
  isAvailable?: boolean;
  language?: "en" | "mr" | "hi" | "kn";
};

export type UpdateMemberPayload = {
  name?: string;
  role?: "leader" | "member" | "checker";
  mobileNumber?: string;
  skills?: string[];
  availableCapacity?: number;
  isAvailable?: boolean;
  isActive?: boolean;
  language?: "en" | "mr" | "hi" | "kn";
};

export type GroupRegisterPayload = {
  groupName: string;
  primaryLanguage: "en" | "mr" | "hi" | "kn";
  leaderName: string;
  leaderMobile: string;
};

export type GroupRegisterResponse = {
  group: {
    id: string;
    name: string;
    primaryLanguage: "en" | "mr" | "hi" | "kn";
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

export type KeypadMember = {
  id: UUID;
  groupId: UUID;
  memberName: string;
  phone: string;
  phoneE164: string;
  preferredLanguage: "en" | "mr" | "hi" | "kn";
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
  preferred_language: "en" | "mr" | "hi" | "kn";
  expected_role?: "member" | "quality_checker" | "checker";
};

export type JoinInviteResponse = {
  group_id: UUID;
  group_name: string;
  member_id: UUID;
  member_name: string;
  role: InviteCodeRole;
  canonical_role: "checker" | "member";
  preferred_language: "en" | "mr" | "hi" | "kn";
  phone: string;
  profile_completed?: boolean;
  accessToken: string;
  tokenType: string;
  expiresIn: number;
};

export type CreateKeypadMemberInput = {
  member_name: string;
  phone: string;
  preferred_language: "en" | "mr" | "hi" | "kn";
};

export type CreateShgGroupRequest = {
  group_name: string;
  leader_name: string;
  phone: string;
  preferred_language: "en" | "mr" | "hi" | "kn";
};

export type CreateShgGroupResponse = {
  group_id: UUID;
  group_name: string;
  leader_id: UUID;
  leader_name: string;
  role: "leader";
  preferred_language: "en" | "mr" | "hi" | "kn";
  phone: string;
  profile_completed?: boolean;
  invites: Record<string, string>;
  inviteCodes: Record<string, string>;
  codes: InviteCodeItem[];
  accessToken: string;
  tokenType: string;
  expiresIn: number;
  createdAt: ISODateTimeString;
};

export type SkillLevelKey = "beginner" | "experienced" | "expert";

export type SkillProficiencyItem = {
  name: string;
  level: SkillLevelKey;
  score: 60 | 85 | 100;
};

export type ProfileMeResponse = {
  user_id: string;
  group_id: string;
  role: "leader" | "member" | "quality_checker";
  canonical_role: "leader" | "member" | "checker";
  display_name: string;
  phone?: string | null;
  profile_completed: boolean;
  skills: SkillProficiencyItem[];
  daily_hours: number;
  available_for_orders: boolean;
  upi_id?: string | null;
  shg_name: string;
  village_area: string;
  group_upi_id?: string | null;
  does_production: boolean;
  inspection_specialties: string[];
  invite_codes: Record<string, string>;
  photo_url?: string | null;
  updated_at: string;
};

export type ProfileMeUpdateInput = {
  skills?: SkillProficiencyItem[];
  daily_hours?: number;
  available_for_orders?: boolean;
  upi_id?: string | null;
  shg_name?: string;
  village_area?: string;
  group_upi_id?: string | null;
  does_production?: boolean;
  inspection_specialties?: string[];
  display_name?: string;
  photo_url?: string | null;
};

export type MemberItem = GroupMemberSummary & {
  skillProfiles?: SkillProficiencyItem[];
  dailyHours?: number;
  availableForOrders?: boolean;
  doesProduction?: boolean;
  profileCompleted?: boolean;
  upiId?: string | null;
  inspectionSpecialties?: string[];
};

export type SimpleCostingPayload = {
  order_id?: UUID | null;
  order_quantity: number;
  material_cost: number;
  labour_hours: number;
  hourly_rate: number;
  overhead_cost: number;
  leader_coordination_fee?: number;
  qc_inspection_fee?: number;
  markup_percent: number;
  buyer_offer?: number | null;
  labour_total_override?: number | null;
};

export type SimpleCostingResult = {
  order_id?: UUID | null;
  order_quantity: number;
  material_cost: MoneyString;
  labour_hours: string;
  hourly_rate: MoneyString;
  total_labour_cost: MoneyString;
  overhead_cost: MoneyString;
  leader_coordination_fee?: MoneyString;
  qc_inspection_fee?: MoneyString;
  total_cost: MoneyString;
  markup_percent: string;
  markup_amount: MoneyString;
  fair_quote: MoneyString;
  projected_group_profit: MoneyString;
  profit_margin_percent: string;
  piece_rate: MoneyString;
  material_cost_per_unit: MoneyString;
  daily_wage_equivalent: MoneyString;
  min_wage_compliant: boolean;
  buyer_offer?: MoneyString | null;
  buyer_offer_profit?: MoneyString | null;
  buyer_offer_shortfall?: MoneyString | null;
  buyer_offer_warning?: boolean;
};

export type MemberQualityPayoutBreakdown = {
  assigned_qty: number;
  grade_a_qty: number;
  rework_qty: number;
  rejected_qty: number;
  uninspected_qty: number;
  piece_rate?: MoneyString | null;
  material_cost_per_unit?: MoneyString | null;
  grade_a_pay?: MoneyString | null;
  rework_payable_now?: MoneyString | null;
  rework_held_potential?: MoneyString | null;
  rejection_allowance_cap: number;
  stipend_eligible_rejected: number;
  uncapped_excess_rejected: number;
  stipend_rate_per_unit?: MoneyString | null;
  rejected_stipend_pay?: MoneyString | null;
  total_payable_now?: MoneyString | null;
  rejected_material_loss?: MoneyString | null;
  total_rejection_impact?: MoneyString | null;
};

export type MemberQualitySummaryRow = {
  member_id: UUID;
  member_name: string;
  phone?: string | null;
  task_name: string;
  status?: "passed" | "needs_rework" | "pending";
  assigned_qty: number;
  grade_a_qty: number;
  rework_qty: number;
  rejected_qty: number;
  uninspected_qty: number;
  grade_a_pay?: MoneyString | null;
  rework_held_potential?: MoneyString | null;
  rejected_stipend_pay?: MoneyString | null;
  total_payable_now?: MoneyString | null;
  rejected_material_loss?: MoneyString | null;
};

export type OverallQualitySummary = {
  total_assigned: number;
  total_inspected: number;
  total_grade_a: number;
  total_rework: number;
  total_rejected: number;
  total_uninspected: number;
  batch_quality_pass_pct?: string;
  rejection_rate_pct?: string;
  rejection_rate_percent?: string;
  total_grade_a_pay?: MoneyString | null;
  total_rework_held?: MoneyString | null;
  total_rejected_stipend?: MoneyString | null;
  total_member_payout_now?: MoneyString | null;
  total_rejected_material_loss?: MoneyString | null;
  total_rejection_impact?: MoneyString | null;
  projected_group_profit?: MoneyString | null;
  adjusted_group_profit?: MoneyString | null;
  revised_group_profit?: MoneyString | null;
  member_rows: MemberQualitySummaryRow[];
};

export type MemberQualityInspectionItem = {
  member_id: UUID;
  member_name: string;
  phone?: string | null;
  task_name: string;
  stage: string;
  assigned_qty: number;
  grade_a_qty: number;
  rework_qty: number;
  rejected_qty: number;
  checklist_results: QualityCheck[];
  defect_tags: string[];
  severity: "minor" | "major" | "critical";
  notes: string;
  inspector_name: string;
  updated_at?: string | null;
  payout: MemberQualityPayoutBreakdown;
};

export type OrderMemberQualityResponse = {
  order_id: UUID;
  order_title: string;
  unit: string;
  stage: string;
  piece_rate?: MoneyString | null;
  material_cost_per_unit?: MoneyString | null;
  projected_group_profit?: MoneyString | null;
  quality_passed: boolean;
  overall_summary: OverallQualitySummary;
  member_inspections: MemberQualityInspectionItem[];
};

export type MemberQualityUpdateInput = {
  stage: string;
  grade_a_qty: number;
  rework_qty: number;
  rejected_qty: number;
  checklist_results: QualityCheck[];
  defect_tags: string[];
  severity: "minor" | "major" | "critical";
  notes: string;
  inspector_name?: string;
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

export type WorkOfferStatus = "accepted" | "declined";

export type WorkOfferRespondInput = {
  status: WorkOfferStatus;
  committedUnits?: number;
  unitLabel?: string;
  memberId?: string | null;
};

export type WorkOfferRecord = {
  id: string;
  groupId: UUID;
  orderId: UUID;
  orderCode: string;
  memberId: string;
  memberName: string;
  status: WorkOfferStatus;
  committedUnits: number;
  unitLabel: string;
  respondedAt: string;
  updatedAt: string;
};

export type ProgressDayTaskDetail = {
  orderId: UUID;
  orderCode: string;
  orderTitle: string;
  productName: string;
  unitsCompleted: number;
  acceptedQuantity: number;
  unitLabel: string;
  earnings: MoneyString;
  approved: boolean;
};

export type ProgressHeatmapDay = {
  date: string;
  unitsCompleted: number;
  acceptedQuantity: number;
  earnings: MoneyString;
  approvedEarnings: MoneyString;
  level: 0 | 1 | 2 | 3 | 4;
  tasks: ProgressDayTaskDetail[];
};

export type ProgressSummaryCards = {
  totalWorkCompleted: number;
  totalAcceptedUnits: number;
  totalApprovedEarnings: MoneyString;
  totalAmountReceived: MoneyString;
  pendingBalance: MoneyString;
  unapprovedEstimatedEarnings?: MoneyString;
};

export type ProgressWorkQualityStatus =
  | "approved"
  | "rework_pending"
  | "rejected"
  | "pending_check";

export type ProgressWorkHistoryItem = {
  id: string;
  orderId: UUID;
  orderCode: string;
  orderTitle: string;
  productName: string;
  category: string;
  date: string;
  createdAt: ISODateTimeString;
  loggedQuantity: number;
  acceptedQuantity: number;
  reworkQuantity: number;
  rejectedQuantity: number;
  unitLabel: string;
  qualityStatus: ProgressWorkQualityStatus;
  estimatedEarnings: MoneyString;
  payoutApproved: boolean;
};

export type ProgressPaymentStatus =
  | "verified_paid"
  | "awaiting_cash_confirm"
  | "pending"
  | "awaiting_group_approval";

export type ProgressPaymentHistoryItem = {
  id: string;
  orderId: UUID;
  orderCode: string;
  orderTitle: string;
  date: string;
  paidAt?: ISODateTimeString | null;
  confirmedAt?: ISODateTimeString | null;
  amount: MoneyString;
  paymentMode: "upi" | "cash";
  upiId?: string | null;
  utrReference?: string | null;
  status: ProgressPaymentStatus;
  payoutApproved: boolean;
};

export type ProgressMemberOption = {
  memberId: string;
  name: string;
  role: "leader" | "member" | "checker";
  photoUrl?: string | null;
  skills: string[];
};

export type ProgressMemberProfile = {
  memberId: string;
  groupId: UUID;
  name: string;
  role: "leader" | "member" | "checker";
  shgName: string;
  villageArea: string;
  photoUrl?: string | null;
  skills: SkillProficiencyItem[];
  dailyHours: number;
  availableForOrders: boolean;
  upiId?: string | null;
};

export type ProgressShgOverview = {
  activeMembersCount: number;
  totalWorkCompleted: number;
  totalAcceptedUnits: number;
  totalApprovedEarnings: MoneyString;
  totalAmountReceived: MoneyString;
  pendingBalance: MoneyString;
};

export type MemberProgressResponse = {
  profile: ProgressMemberProfile;
  summary: ProgressSummaryCards;
  heatmapDays: ProgressHeatmapDay[];
  workHistory: ProgressWorkHistoryItem[];
  paymentHistory: ProgressPaymentHistoryItem[];
  availableYears: number[];
  selectedYear?: number | null;
  selectedMonth?: number | null;
  viewerRole: "leader" | "member" | "quality_checker";
  canInspectGroup: boolean;
  groupMembers: ProgressMemberOption[];
  shgOverview?: ProgressShgOverview | null;
};
