/**
 * Deterministic TypeScript mirror of UNNATI's Python money & allocation engines
 * (backend/app/engines/) for instant client preview and MOCK_MODE operation.
 */

export interface MaterialItemInput {
  id: string;
  name: string;
  quantity: number;
  unit: string;
  rate: number;
}

export type LabourMode = "fixed" | "piece" | "hourly";
export type PricingMode = "markup" | "margin";
export type SkillLevel = "unskilled" | "semi_skilled" | "skilled";

export interface CostCalculatorInput {
  orderName: string;
  orderQuantity: number;
  materials: MaterialItemInput[];
  labourMode: LabourMode;
  labourTotal: number;
  pieceRate: number;
  labourHours: number;
  hourlyRate: number;
  packagingCost: number;
  transportCost: number;
  utilitiesCost: number;
  sharedOverheadCost: number;
  leaderCoordinationFee?: number;
  qcInspectionFee?: number;
  expectedWastagePct: number;
  pricingMode: PricingMode;
  targetPct: number;
  buyerOffer: number | null;
  estimatedPersonDays: number;
  skillLevel: SkillLevel;
}

export interface WageFloorAssessment {
  notificationId: string;
  skillLevel: SkillLevel;
  floorDailyWage: number;
  floorHourlyWage: number;
  effectiveDailyWage: number;
  effectiveHourlyWage: number;
  shortfallPerDay: number;
  totalShortfall: number;
  isBelowFloor: boolean;
}

export interface BuyerOfferAssessment {
  buyerOffer: number;
  buyerOfferPerUnit: number;
  expectedProfit: number;
  actualMarkupPct: number;
  actualMarginPct: number;
  gapToRecommended: number;
  status: "above_target" | "below_target" | "below_cost";
}

export interface CostCalculationOutput {
  totalMaterialCost: number;
  totalLabourCost: number;
  otherOrderExpenses: number;
  leaderCoordinationFee: number;
  qcInspectionFee: number;
  wastageBufferCost: number;
  totalCost: number;
  costPerUnit: number;
  pieceRate: number;
  materialCostPerUnit: number;
  markupAmount: number;
  minimumViablePrice: number;
  recommendedPrice: number;
  pricePerUnit: number;
  expectedProfit: number;
  recommendedMarkupPct: number;
  recommendedMarginPct: number;
  buyerOfferAnalysis: BuyerOfferAssessment | null;
  wageFloorCheck: WageFloorAssessment | null;
}

export interface MemberQualityPayoutInput {
  assignedQty: number;
  gradeAQty: number;
  reworkQty: number;
  rejectedQty: number;
  pieceRate: number;
  materialCostPerUnit: number;
}

export interface MemberQualityPayoutComputed {
  assignedQty: number;
  gradeAQty: number;
  reworkQty: number;
  rejectedQty: number;
  uninspectedQty: number;
  pieceRate: number;
  materialCostPerUnit: number;
  gradeAPay: number;
  reworkPayableNow: number;
  reworkHeldPotential: number;
  rejectionAllowanceCap: number;
  stipendEligibleRejected: number;
  uncappedExcessRejected: number;
  stipendRatePerUnit: number;
  rejectedStipendPay: number;
  totalPayableNow: number;
  rejectedMaterialLoss: number;
  totalRejectionImpact: number;
}

export const WAGE_FLOOR_SCHEDULE: Record<SkillLevel, number> = {
  unskilled: 420,
  semi_skilled: 480,
  skilled: 540,
};

export const WAGE_NOTIFICATION_ID = "MH-MWA-2026-GARMENT-Z2";

export function toPaise(value: number | string): number {
  const n = typeof value === "string" ? Number(value) : value;
  if (!Number.isFinite(n)) return 0;
  return n >= 0 ? Math.round(n * 100 + 1e-9) : -Math.round(-n * 100 + 1e-9);
}

export function fromPaise(paise: number): number {
  return Math.round(paise) / 100;
}

function round2(n: number): number {
  return fromPaise(toPaise(n));
}

export function computeRejectionAllowanceCap(assignedQty: number): number {
  const qty = Math.max(0, Math.floor(Number(assignedQty) || 0));
  if (qty <= 0) return 0;
  if (qty <= 10) return 1;
  return Math.min(qty, Math.max(2, Math.floor((qty * 5) / 100)));
}

export function calculateMemberQualityPayoutPaise(
  input: MemberQualityPayoutInput
): MemberQualityPayoutComputed {
  const assignedQty = Math.max(0, Math.floor(Number(input.assignedQty) || 0));
  const gradeAQty = Math.max(0, Math.floor(Number(input.gradeAQty) || 0));
  const reworkQty = Math.max(0, Math.floor(Number(input.reworkQty) || 0));
  const rejectedQty = Math.max(0, Math.floor(Number(input.rejectedQty) || 0));
  if (gradeAQty + reworkQty + rejectedQty > assignedQty) {
    throw new Error(
      `Inspected units (${gradeAQty + reworkQty + rejectedQty}) cannot exceed assigned quantity (${assignedQty}).`
    );
  }
  const pieceRatePaise = Math.max(0, toPaise(input.pieceRate));
  const materialPerUnitPaise = Math.max(0, toPaise(input.materialCostPerUnit));

  const gradeAPayPaise = gradeAQty * pieceRatePaise;
  const reworkHeldPotentialPaise = reworkQty * pieceRatePaise;

  const rejectionAllowanceCap = computeRejectionAllowanceCap(assignedQty);
  const stipendEligibleRejected = Math.min(rejectedQty, rejectionAllowanceCap);
  const uncappedExcessRejected = Math.max(0, rejectedQty - rejectionAllowanceCap);
  const stipendRatePaise = Math.round((pieceRatePaise * 10) / 100 + 1e-9);
  const rejectedStipendPayPaise = stipendEligibleRejected * stipendRatePaise;

  const totalPayableNowPaise = gradeAPayPaise + rejectedStipendPayPaise;
  const uninspectedQty = assignedQty - (gradeAQty + reworkQty + rejectedQty);
  const rejectedMaterialLossPaise = rejectedQty * materialPerUnitPaise;
  const totalRejectionImpactPaise = rejectedMaterialLossPaise + rejectedStipendPayPaise;

  return {
    assignedQty,
    gradeAQty,
    reworkQty,
    rejectedQty,
    uninspectedQty,
    pieceRate: fromPaise(pieceRatePaise),
    materialCostPerUnit: fromPaise(materialPerUnitPaise),
    gradeAPay: fromPaise(gradeAPayPaise),
    reworkPayableNow: 0,
    reworkHeldPotential: fromPaise(reworkHeldPotentialPaise),
    rejectionAllowanceCap,
    stipendEligibleRejected,
    uncappedExcessRejected,
    stipendRatePerUnit: fromPaise(stipendRatePaise),
    rejectedStipendPay: fromPaise(rejectedStipendPayPaise),
    totalPayableNow: fromPaise(totalPayableNowPaise),
    rejectedMaterialLoss: fromPaise(rejectedMaterialLossPaise),
    totalRejectionImpact: fromPaise(totalRejectionImpactPaise),
  };
}

export function formatInr(amount: number): string {
  const safe = Number.isFinite(amount) ? round2(amount) : 0;
  return safe.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function calculateCostEstimate(input: CostCalculatorInput): CostCalculationOutput {
  const qty = Math.max(1, Math.floor(input.orderQuantity || 1));

  const totalMaterialPaise = input.materials.reduce((sum, item) => {
    const q = Math.max(0, Number(item.quantity) || 0);
    const r = Math.max(0, Number(item.rate) || 0);
    return sum + toPaise(q * r);
  }, 0);
  const totalMaterialCost = fromPaise(totalMaterialPaise);

  let totalLabourPaise = 0;
  if (input.labourMode === "fixed") {
    totalLabourPaise = toPaise(Math.max(0, Number(input.labourTotal) || 0));
  } else if (input.labourMode === "piece") {
    totalLabourPaise = qty * toPaise(Math.max(0, Number(input.pieceRate) || 0));
  } else {
    totalLabourPaise = toPaise(
      Math.max(0, Number(input.labourHours) || 0) * Math.max(0, Number(input.hourlyRate) || 0)
    );
  }
  const totalLabourCost = fromPaise(totalLabourPaise);

  const packagingPaise = toPaise(Math.max(0, Number(input.packagingCost) || 0));
  const transportPaise = toPaise(Math.max(0, Number(input.transportCost) || 0));
  const utilitiesPaise = toPaise(Math.max(0, Number(input.utilitiesCost) || 0));
  const overheadPaise = toPaise(Math.max(0, Number(input.sharedOverheadCost) || 0));
  const baseExpensesPaise = packagingPaise + transportPaise + utilitiesPaise + overheadPaise;

  const leaderFeePaise = toPaise(Math.max(0, Number(input.leaderCoordinationFee) || 0));
  const qcFeePaise = toPaise(Math.max(0, Number(input.qcInspectionFee) || 0));
  const leaderCoordinationFee = fromPaise(leaderFeePaise);
  const qcInspectionFee = fromPaise(qcFeePaise);
  const otherExpensesPaise = baseExpensesPaise + leaderFeePaise + qcFeePaise;
  const otherOrderExpenses = fromPaise(otherExpensesPaise);

  const wastagePct = Math.min(99, Math.max(0, Number(input.expectedWastagePct) || 0));
  const wastageBufferPaise = Math.round(((totalMaterialPaise + totalLabourPaise) * wastagePct) / 100 + 1e-9);
  const wastageBufferCost = fromPaise(wastageBufferPaise);

  const totalCostPaise =
    totalMaterialPaise +
    totalLabourPaise +
    otherExpensesPaise +
    wastageBufferPaise;
  const totalCost = fromPaise(totalCostPaise);
  const costPerUnit = fromPaise(Math.round(totalCostPaise / qty + 1e-9));
  const pieceRate = fromPaise(Math.round(totalLabourPaise / qty + 1e-9));
  const materialCostPerUnit = fromPaise(Math.round(totalMaterialPaise / qty + 1e-9));
  const minimumViablePrice = totalCost;

  const targetPct = Math.max(0, Number(input.targetPct) || 0);
  let recommendedPricePaise = totalCostPaise;
  if (input.pricingMode === "markup") {
    recommendedPricePaise = Math.round((totalCostPaise * (100 + targetPct)) / 100 + 1e-9);
  } else {
    const safeMargin = Math.min(99, targetPct);
    recommendedPricePaise = Math.round(totalCostPaise / (1 - safeMargin / 100) + 1e-9);
  }
  const recommendedPrice = fromPaise(recommendedPricePaise);
  const markupAmountPaise = recommendedPricePaise - totalCostPaise;
  const markupAmount = fromPaise(markupAmountPaise);

  const pricePerUnit = fromPaise(Math.round(recommendedPricePaise / qty + 1e-9));
  const expectedProfit = fromPaise(markupAmountPaise);
  const recommendedMarkupPct =
    totalCostPaise > 0 ? round2((markupAmountPaise / totalCostPaise) * 100) : 0;
  const recommendedMarginPct =
    recommendedPricePaise > 0 ? round2((markupAmountPaise / recommendedPricePaise) * 100) : 0;

  let buyerOfferAnalysis: BuyerOfferAssessment | null = null;
  if (input.buyerOffer !== null && Number.isFinite(input.buyerOffer) && input.buyerOffer >= 0) {
    const offerPaise = toPaise(input.buyerOffer);
    const offer = fromPaise(offerPaise);
    const offerPerUnit = fromPaise(Math.round(offerPaise / qty + 1e-9));
    const offerProfitPaise = offerPaise - totalCostPaise;
    const offerProfit = fromPaise(offerProfitPaise);
    const actualMarkupPct =
      totalCostPaise > 0 ? round2((offerProfitPaise / totalCostPaise) * 100) : 0;
    const actualMarginPct =
      offerPaise > 0 ? round2((offerProfitPaise / offerPaise) * 100) : -100;
    const gapToRecommended = fromPaise(recommendedPricePaise - offerPaise);
    const status =
      offerPaise < totalCostPaise
        ? "below_cost"
        : offerPaise < recommendedPricePaise
        ? "below_target"
        : "above_target";

    buyerOfferAnalysis = {
      buyerOffer: offer,
      buyerOfferPerUnit: offerPerUnit,
      expectedProfit: offerProfit,
      actualMarkupPct,
      actualMarginPct,
      gapToRecommended,
      status,
    };
  }

  let wageFloorCheck: WageFloorAssessment | null = null;
  if (input.estimatedPersonDays > 0) {
    const days = Math.max(0.25, Number(input.estimatedPersonDays));
    const floorDailyWage = WAGE_FLOOR_SCHEDULE[input.skillLevel];
    const floorHourlyWage = round2(floorDailyWage / 8);
    const effectiveDailyWage = round2(totalLabourCost / days);
    const effectiveHourlyWage = round2(totalLabourCost / (days * 8));
    const isBelowFloor = effectiveDailyWage < floorDailyWage;
    const shortfallPerDay = isBelowFloor ? round2(floorDailyWage - effectiveDailyWage) : 0;
    const totalShortfall = isBelowFloor ? round2(Math.max(0, floorDailyWage * days - totalLabourCost)) : 0;

    wageFloorCheck = {
      notificationId: WAGE_NOTIFICATION_ID,
      skillLevel: input.skillLevel,
      floorDailyWage,
      floorHourlyWage,
      effectiveDailyWage,
      effectiveHourlyWage,
      shortfallPerDay,
      totalShortfall,
      isBelowFloor,
    };
  }

  return {
    totalMaterialCost,
    totalLabourCost,
    otherOrderExpenses,
    leaderCoordinationFee,
    qcInspectionFee,
    wastageBufferCost,
    totalCost,
    costPerUnit,
    pieceRate,
    materialCostPerUnit,
    markupAmount,
    minimumViablePrice,
    recommendedPrice,
    pricePerUnit,
    expectedProfit,
    recommendedMarkupPct,
    recommendedMarginPct,
    buyerOfferAnalysis,
    wageFloorCheck,
  };
}

export const GOLDEN_COST_PRESET: CostCalculatorInput = {
  orderName: "Sahyadri Eco Retail — 100 Cotton Tote Bags",
  orderQuantity: 100,
  materials: [
    {
      id: "mat-1",
      name: "Cotton Canvas Fabric (240 GSM)",
      quantity: 100,
      unit: "meters",
      rate: 80,
    },
  ],
  labourMode: "fixed",
  labourTotal: 7000,
  pieceRate: 70,
  labourHours: 112,
  hourlyRate: 62.5,
  packagingCost: 500,
  transportCost: 500,
  utilitiesCost: 0,
  sharedOverheadCost: 500,
  leaderCoordinationFee: 300,
  qcInspectionFee: 200,
  expectedWastagePct: 0,
  pricingMode: "markup",
  targetPct: 20,
  buyerOffer: 19000,
  estimatedPersonDays: 14,
  skillLevel: "semi_skilled",
};

// --- Allocation Engine Mirror ---

export interface ShgMemberProfile {
  memberId: string;
  name: string;
  role?: "leader" | "member" | "checker";
  doesProduction?: boolean;
  skills: string[];
  skillProficiency?: Record<string, number>;
  availableCapacity: number;
  currentAssignedLoad: number;
  dailyHours?: number;
  isAvailable: boolean;
  language: "mr" | "hi" | "kn" | "en";
}

export interface AllocationWeightsSpec {
  skillWeight: number;
  capacityWeight: number;
  balanceWeight: number;
}

export interface RecommendedAssignment {
  memberId: string;
  memberName: string;
  assignedQuantity: number;
  remainingCapacityBefore: number;
  remainingCapacityAfter: number;
  skillScore: number;
  capacityScore: number;
  balanceScore: number;
  compositeScore: number;
  language: "mr" | "hi" | "kn" | "en";
  reason: string;
}

export interface ExcludedMemberInfo {
  memberId: string;
  memberName: string;
  reasonCode: "wrong_skill" | "unavailable" | "at_capacity" | "coordinator_only";
  reason: string;
}

export interface AllocationRecommendation {
  status: "fully_allocated" | "shortfall" | "no_eligible_members";
  isFeasible: boolean;
  allocatedQuantity: number;
  shortfallQuantity: number;
  weights: AllocationWeightsSpec;
  assignments: RecommendedAssignment[];
  excludedMembers: ExcludedMemberInfo[];
  rescueOptions: string[];
}

export function weightsFromFairnessSlider(fairnessVsSpeed: number): AllocationWeightsSpec {
  const clamped = Math.min(1, Math.max(0, fairnessVsSpeed));
  if (clamped <= 0.5) {
    const t = clamped / 0.5;
    const skillWeight = Number((0.35 + 0.05 * t).toFixed(2));
    const capacityWeight = Number((0.15 + 0.2 * t).toFixed(2));
    const balanceWeight = Number((1 - skillWeight - capacityWeight).toFixed(2));
    return { skillWeight, capacityWeight, balanceWeight };
  }
  const t = (clamped - 0.5) / 0.5;
  const skillWeight = Number((0.4 - 0.05 * t).toFixed(2));
  const capacityWeight = Number((0.35 + 0.25 * t).toFixed(2));
  const balanceWeight = Number((1 - skillWeight - capacityWeight).toFixed(2));
  return { skillWeight, capacityWeight, balanceWeight };
}

export function computeAllocationRecommendation(
  requiredSkill: string,
  quantityRequired: number,
  members: ShgMemberProfile[],
  fairnessVsSpeed = 0.5
): AllocationRecommendation {
  const weights = weightsFromFairnessSlider(fairnessVsSpeed);
  const normSkill = requiredSkill.trim().toLowerCase();
  const demand = Math.max(1, Math.floor(quantityRequired || 1));

  const eligible: { member: ShgMemberProfile; remCap: number }[] = [];
  const excludedMembers: ExcludedMemberInfo[] = [];

  for (const m of members) {
    if (m.role === "leader" && m.doesProduction === false) {
      excludedMembers.push({
        memberId: m.memberId,
        memberName: m.name,
        reasonCode: "coordinator_only",
        reason: "Coordinator only",
      });
      continue;
    }
    const remCap = m.isAvailable ? Math.max(0, m.availableCapacity - m.currentAssignedLoad) : 0;
    const hasSkill = m.skills.some((s) => s.trim().toLowerCase() === normSkill);
    if (!hasSkill) {
      excludedMembers.push({
        memberId: m.memberId,
        memberName: m.name,
        reasonCode: "wrong_skill",
        reason: `Does not have '${requiredSkill}' skill.`,
      });
      continue;
    }
    if (!m.isAvailable) {
      excludedMembers.push({
        memberId: m.memberId,
        memberName: m.name,
        reasonCode: "unavailable",
        reason: "Marked Busy this week",
      });
      continue;
    }
    if (remCap <= 0) {
      excludedMembers.push({
        memberId: m.memberId,
        memberName: m.name,
        reasonCode: "at_capacity",
        reason: "Remaining capacity is 0 units.",
      });
      continue;
    }
    eligible.push({ member: m, remCap });
  }

  if (eligible.length === 0) {
    return {
      status: "no_eligible_members",
      isFeasible: false,
      allocatedQuantity: 0,
      shortfallQuantity: demand,
      weights,
      assignments: [],
      excludedMembers,
      rescueOptions: [
        `No available member has '${requiredSkill}'. Assign an upskilled member or split order.`,
      ],
    };
  }

  const maxRemCap = Math.max(...eligible.map((e) => e.remCap));
  const maxLoad = Math.max(...eligible.map((e) => e.member.currentAssignedLoad));

  const scored = eligible
    .map(({ member, remCap }) => {
      const rawProf = member.skillProficiency?.[normSkill];
      const skillScore =
        rawProf !== undefined
          ? Number(Math.max(0, Math.min(1, rawProf > 1 ? rawProf / 100 : rawProf)).toFixed(4))
          : 1.0;
      const capacityScore = maxRemCap > 0 ? Number((remCap / maxRemCap).toFixed(4)) : 0;
      const balanceScore =
        maxLoad > 0 ? Number((1 - member.currentAssignedLoad / maxLoad).toFixed(4)) : 1.0;
      const compositeScore = Number(
        (
          weights.skillWeight * skillScore +
          weights.capacityWeight * capacityScore +
          weights.balanceWeight * balanceScore
        ).toFixed(4)
      );
      return { member, remCap, skillScore, capacityScore, balanceScore, compositeScore };
    })
    .sort((a, b) => {
      if (b.compositeScore !== a.compositeScore) return b.compositeScore - a.compositeScore;
      if (a.member.currentAssignedLoad !== b.member.currentAssignedLoad) {
        return a.member.currentAssignedLoad - b.member.currentAssignedLoad;
      }
      return a.member.memberId.localeCompare(b.member.memberId);
    });

  const totalAvail = scored.reduce((sum, s) => sum + s.remCap, 0);
  const target = Math.min(demand, totalAvail);
  const allocMap: Record<string, number> = {};

  if (target === totalAvail) {
    for (const row of scored) {
      allocMap[row.member.memberId] = row.remCap;
    }
  } else {
    const scoreSum = scored.reduce((sum, s) => sum + s.compositeScore, 0) || scored.length;
    let remaining = target;
    for (const row of scored) {
      const share = Math.floor((row.compositeScore / scoreSum) * target);
      const capped = Math.min(share, row.remCap, remaining);
      allocMap[row.member.memberId] = capped;
      remaining -= capped;
    }
    while (remaining > 0) {
      let progressed = false;
      for (const row of scored) {
        if (remaining === 0) break;
        if ((allocMap[row.member.memberId] ?? 0) < row.remCap) {
          allocMap[row.member.memberId] = (allocMap[row.member.memberId] ?? 0) + 1;
          remaining -= 1;
          progressed = true;
        }
      }
      if (!progressed) break;
    }
  }

  const assignments: RecommendedAssignment[] = scored
    .filter((row) => (allocMap[row.member.memberId] ?? 0) > 0)
    .map((row) => {
      const qty = allocMap[row.member.memberId] ?? 0;
      return {
        memberId: row.member.memberId,
        memberName: row.member.name,
        assignedQuantity: qty,
        remainingCapacityBefore: row.remCap,
        remainingCapacityAfter: row.remCap - qty,
        skillScore: row.skillScore,
        capacityScore: row.capacityScore,
        balanceScore: row.balanceScore,
        compositeScore: row.compositeScore,
        language: row.member.language,
        reason: `Skill match ${Math.round(row.skillScore * 100)}%, remaining capacity ${row.remCap} units, prior load ${row.member.currentAssignedLoad} units.`,
      };
    });

  const allocatedQuantity = assignments.reduce((sum, a) => sum + a.assignedQuantity, 0);
  const shortfallQuantity = Math.max(0, demand - allocatedQuantity);

  return {
    status: shortfallQuantity === 0 ? "fully_allocated" : "shortfall",
    isFeasible: shortfallQuantity === 0,
    allocatedQuantity,
    shortfallQuantity,
    weights,
    assignments,
    excludedMembers,
    rescueOptions:
      shortfallQuantity > 0
        ? [
            `Shortfall of ${shortfallQuantity} units: split delivery into two batches.`,
            "Extend due date or toggle available standby members.",
          ]
        : [],
  };
}

export const SEEDED_SHG_MEMBERS: ShgMemberProfile[] = [
  { memberId: "m-01", name: "Mangalatai Shinde", skills: ["stitching", "cutting"], availableCapacity: 20, currentAssignedLoad: 4, isAvailable: true, language: "mr" },
  { memberId: "m-02", name: "Sunita Jadhav", skills: ["stitching", "overlock"], availableCapacity: 18, currentAssignedLoad: 0, isAvailable: true, language: "mr" },
  { memberId: "m-03", name: "Kavita Pawar", skills: ["stitching", "finishing"], availableCapacity: 18, currentAssignedLoad: 2, isAvailable: true, language: "mr" },
  { memberId: "m-04", name: "Anita Kulkarni", skills: ["stitching", "cutting"], availableCapacity: 16, currentAssignedLoad: 0, isAvailable: true, language: "mr" },
  { memberId: "m-05", name: "Pooja Deshpande", skills: ["stitching", "overlock"], availableCapacity: 15, currentAssignedLoad: 3, isAvailable: true, language: "hi" },
  { memberId: "m-06", name: "Meena More", skills: ["stitching", "packaging"], availableCapacity: 16, currentAssignedLoad: 2, isAvailable: true, language: "mr" },
  { memberId: "m-07", name: "Savita Bhosale", skills: ["stitching"], availableCapacity: 14, currentAssignedLoad: 0, isAvailable: true, language: "mr" },
  { memberId: "m-08", name: "Rekha Gaikwad", skills: ["stitching", "finishing"], availableCapacity: 14, currentAssignedLoad: 2, isAvailable: true, language: "hi" },
  { memberId: "m-09", name: "Lata Chavan", skills: ["cutting", "packaging"], availableCapacity: 25, currentAssignedLoad: 0, isAvailable: true, language: "mr" },
  { memberId: "m-10", name: "Asha Kamble", skills: ["packaging", "finishing"], availableCapacity: 25, currentAssignedLoad: 5, isAvailable: true, language: "mr" },
  { memberId: "m-11", name: "Usha Thorat", skills: ["stitching"], availableCapacity: 12, currentAssignedLoad: 0, isAvailable: false, language: "mr" },
  { memberId: "m-12", name: "Nirmala Kale", skills: ["overlock", "packaging"], availableCapacity: 20, currentAssignedLoad: 4, isAvailable: true, language: "en" },
];
