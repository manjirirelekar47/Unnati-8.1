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
  wastageBufferCost: number;
  totalCost: number;
  costPerUnit: number;
  minimumViablePrice: number;
  recommendedPrice: number;
  pricePerUnit: number;
  expectedProfit: number;
  recommendedMarkupPct: number;
  recommendedMarginPct: number;
  buyerOfferAnalysis: BuyerOfferAssessment | null;
  wageFloorCheck: WageFloorAssessment | null;
}

export const WAGE_FLOOR_SCHEDULE: Record<SkillLevel, number> = {
  unskilled: 420,
  semi_skilled: 480,
  skilled: 540,
};

export const WAGE_NOTIFICATION_ID = "MH-MWA-2026-GARMENT-Z2";

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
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

  const totalMaterialCost = round2(
    input.materials.reduce((sum, item) => {
      const q = Math.max(0, Number(item.quantity) || 0);
      const r = Math.max(0, Number(item.rate) || 0);
      return sum + round2(q * r);
    }, 0)
  );

  let totalLabourCost = 0;
  if (input.labourMode === "fixed") {
    totalLabourCost = round2(Math.max(0, Number(input.labourTotal) || 0));
  } else if (input.labourMode === "piece") {
    totalLabourCost = round2(qty * Math.max(0, Number(input.pieceRate) || 0));
  } else {
    totalLabourCost = round2(
      Math.max(0, Number(input.labourHours) || 0) * Math.max(0, Number(input.hourlyRate) || 0)
    );
  }

  const packaging = round2(Math.max(0, Number(input.packagingCost) || 0));
  const transport = round2(Math.max(0, Number(input.transportCost) || 0));
  const utilities = round2(Math.max(0, Number(input.utilitiesCost) || 0));
  const overhead = round2(Math.max(0, Number(input.sharedOverheadCost) || 0));
  const otherOrderExpenses = round2(packaging + transport + utilities + overhead);

  const wastagePct = Math.min(99, Math.max(0, Number(input.expectedWastagePct) || 0));
  const wastageBufferCost = round2((totalMaterialCost + totalLabourCost) * (wastagePct / 100));

  const totalCost = round2(totalMaterialCost + totalLabourCost + otherOrderExpenses + wastageBufferCost);
  const costPerUnit = round2(totalCost / qty);
  const minimumViablePrice = totalCost;

  const targetPct = Math.max(0, Number(input.targetPct) || 0);
  let recommendedPrice = totalCost;
  if (input.pricingMode === "markup") {
    recommendedPrice = round2(totalCost * (1 + targetPct / 100));
  } else {
    const safeMargin = Math.min(99, targetPct);
    recommendedPrice = round2(totalCost / (1 - safeMargin / 100));
  }

  const pricePerUnit = round2(recommendedPrice / qty);
  const expectedProfit = round2(recommendedPrice - totalCost);
  const recommendedMarkupPct =
    totalCost > 0 ? round2(((recommendedPrice - totalCost) / totalCost) * 100) : 0;
  const recommendedMarginPct =
    recommendedPrice > 0 ? round2(((recommendedPrice - totalCost) / recommendedPrice) * 100) : 0;

  let buyerOfferAnalysis: BuyerOfferAssessment | null = null;
  if (input.buyerOffer !== null && Number.isFinite(input.buyerOffer) && input.buyerOffer >= 0) {
    const offer = round2(input.buyerOffer);
    const offerPerUnit = round2(offer / qty);
    const offerProfit = round2(offer - totalCost);
    const actualMarkupPct = totalCost > 0 ? round2(((offer - totalCost) / totalCost) * 100) : 0;
    const actualMarginPct = offer > 0 ? round2(((offer - totalCost) / offer) * 100) : -100;
    const gapToRecommended = round2(recommendedPrice - offer);
    const status =
      offer < totalCost
        ? "below_cost"
        : offer < recommendedPrice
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
    wastageBufferCost,
    totalCost,
    costPerUnit,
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
  sharedOverheadCost: 1000,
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
  skills: string[];
  availableCapacity: number;
  currentAssignedLoad: number;
  isAvailable: boolean;
  language: "mr" | "hi" | "en";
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
  language: "mr" | "hi" | "en";
  reason: string;
}

export interface ExcludedMemberInfo {
  memberId: string;
  memberName: string;
  reasonCode: "wrong_skill" | "unavailable" | "at_capacity";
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
        reason: "Marked unavailable for this order window.",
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
      const skillScore = 1.0;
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
        reason: `Skill match 100%, remaining capacity ${row.remCap} units, prior load ${row.member.currentAssignedLoad} units.`,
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
