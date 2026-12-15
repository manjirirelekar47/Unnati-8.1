import type { ShgMemberProfile } from "./engines";
import type { MaterialStockInput, MaterialStockItem, Order } from "../types/api";

export interface ConcurrentOrderCommitment {
  orderId: string;
  orderCode: string;
  orderTitle: string;
  startDate: string;
  dueDate: string;
  skill: string;
  memberAllocations: Array<{
    memberId: string;
    units: number;
  }>;
}

export interface MemberCapacityConflict {
  memberId: string;
  memberName: string;
  availableCapacity: number;
  concurrentUnits: number;
  draftUnits: number;
  totalCommittedUnits: number;
  utilizationPct: number;
  status: "ok" | "near_limit" | "conflict";
  overlappingOrders: Array<{
    orderCode: string;
    orderTitle: string;
    dueDate: string;
    units: number;
  }>;
  suggestion?: string;
}

export interface MultiOrderCapacitySummary {
  overlappingOrderCount: number;
  conflictCount: number;
  nearLimitCount: number;
  memberRows: MemberCapacityConflict[];
}

export const SEEDED_CONCURRENT_COMMITMENTS: ConcurrentOrderCommitment[] = [
  {
    orderId: "10000000-0000-4000-8000-000000000101",
    orderCode: "ORD-2026-101",
    orderTitle: "Handloom Cotton Tote Sets",
    startDate: "2026-12-01",
    dueDate: "2026-12-16",
    skill: "stitching",
    memberAllocations: [
      { memberId: "m-01", units: 6 },
      { memberId: "m-03", units: 8 },
      { memberId: "m-05", units: 9 },
      { memberId: "m-06", units: 6 },
    ],
  },
  {
    orderId: "10000000-0000-4000-8000-000000000102",
    orderCode: "ORD-2026-102",
    orderTitle: "Mango Pickle Jars & Spice Blends",
    startDate: "2026-12-03",
    dueDate: "2026-12-12",
    skill: "packaging",
    memberAllocations: [
      { memberId: "m-01", units: 4 },
      { memberId: "m-02", units: 4 },
      { memberId: "m-04", units: 4 },
      { memberId: "m-07", units: 5 },
      { memberId: "m-09", units: 8 },
    ],
  },
  {
    orderId: "10000000-0000-4000-8000-000000000103",
    orderCode: "ORD-2026-103",
    orderTitle: "Hand-Painted Terracotta Planters",
    startDate: "2026-12-08",
    dueDate: "2026-12-18",
    skill: "finishing",
    memberAllocations: [
      { memberId: "m-03", units: 5 },
      { memberId: "m-08", units: 4 },
      { memberId: "m-10", units: 6 },
    ],
  },
];

export const SEEDED_MATERIAL_STOCK: Record<string, MaterialStockItem[]> = {
  "10000000-0000-4000-8000-000000000101": [
    {
      id: "mat-seed-201",
      orderId: "10000000-0000-4000-8000-000000000101",
      materialName: "240 GSM Unbleached Organic Cotton Canvas",
      unit: "meters",
      purchasedQty: 110,
      consumedQty: 100,
      remainingQty: 10,
      unitCost: "80.00",
      supplier: "Ichalkaranji Loom Co-op",
      updatedAt: "2026-12-01T15:00:00Z",
    },
    {
      id: "mat-seed-202",
      orderId: "10000000-0000-4000-8000-000000000101",
      materialName: "3-Ply Cotton Stitching Thread Cones",
      unit: "cones",
      purchasedQty: 24,
      consumedQty: 18,
      remainingQty: 6,
      unitCost: "45.00",
      supplier: "Kala Yarn Depot",
      updatedAt: "2026-12-01T15:10:00Z",
    },
  ],
  "10000000-0000-4000-8000-000000000102": [
    {
      id: "mat-seed-101",
      orderId: "10000000-0000-4000-8000-000000000102",
      materialName: "500g Food-Grade Glass Jars & Lids",
      unit: "jars",
      purchasedQty: 130,
      consumedQty: 118,
      remainingQty: 12,
      unitCost: "24.00",
      supplier: "Pune Pack Traders",
      updatedAt: "2026-12-02T09:00:00Z",
    },
    {
      id: "mat-seed-102",
      orderId: "10000000-0000-4000-8000-000000000102",
      materialName: "Cold-Pressed Mustard Oil & Whole Spices",
      unit: "kg",
      purchasedQty: 35,
      consumedQty: 32,
      remainingQty: 3,
      unitCost: "220.00",
      supplier: "Sahyadri Agro Mandi",
      updatedAt: "2026-12-02T09:15:00Z",
    },
    {
      id: "mat-seed-103",
      orderId: "10000000-0000-4000-8000-000000000102",
      materialName: "Tamper-Proof Shrink Neck Bands & Batch Stickers",
      unit: "sets",
      purchasedQty: 120,
      consumedQty: 120,
      remainingQty: 0,
      unitCost: "4.50",
      supplier: "Local Print Hub",
      updatedAt: "2026-12-02T09:20:00Z",
    },
  ],
  "10000000-0000-4000-8000-000000000103": [
    {
      id: "mat-seed-301",
      orderId: "10000000-0000-4000-8000-000000000103",
      materialName: "Filtered River Terracotta Clay",
      unit: "kg",
      purchasedQty: 120,
      consumedQty: 15,
      remainingQty: 105,
      unitCost: "28.00",
      supplier: "Kumbharwada Co-op",
      updatedAt: "2026-12-02T08:00:00Z",
    },
    {
      id: "mat-seed-302",
      orderId: "10000000-0000-4000-8000-000000000103",
      materialName: "Natural Mineral Pigment & Paper-Pulp Sleeves",
      unit: "sets",
      purchasedQty: 95,
      consumedQty: 10,
      remainingQty: 85,
      unitCost: "32.00",
      supplier: "Kala Gram Supplies",
      updatedAt: "2026-12-02T08:05:00Z",
    },
  ],
};

const MATERIAL_STORAGE_KEY = "unnati_material_stock_v1";
let memoryMaterialStore: Record<string, MaterialStockItem[]> | null = null;

export function readStoredMaterialStock(): Record<string, MaterialStockItem[]> {
  if (typeof window === "undefined") {
    if (!memoryMaterialStore) {
      memoryMaterialStore = structuredClone(SEEDED_MATERIAL_STOCK);
    }
    return memoryMaterialStore;
  }
  try {
    const raw = window.localStorage.getItem(MATERIAL_STORAGE_KEY);
    if (raw) {
      memoryMaterialStore = JSON.parse(raw) as Record<string, MaterialStockItem[]>;
      return memoryMaterialStore;
    }
  } catch {
    // Fallback to seed
  }
  if (!memoryMaterialStore) {
    memoryMaterialStore = structuredClone(SEEDED_MATERIAL_STOCK);
  }
  return memoryMaterialStore;
}

export function writeStoredMaterialStock(
  next: Record<string, MaterialStockItem[]>
): void {
  memoryMaterialStore = next;
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(MATERIAL_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
}

export function resetStoredMaterialStock(): void {
  memoryMaterialStore = null;
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(MATERIAL_STORAGE_KEY);
  } catch {
    // Ignore storage access errors
  }
}

export function addLocalMaterialLot(
  orderId: string,
  input: MaterialStockInput
): MaterialStockItem {
  const all = readStoredMaterialStock();
  const now = new Date().toISOString();
  const consumed = input.consumedQty ?? 0;
  const created: MaterialStockItem = {
    id: `mat-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
    orderId,
    materialName: input.materialName.trim(),
    unit: input.unit.trim() || "units",
    purchasedQty: input.purchasedQty,
    consumedQty: consumed,
    remainingQty: Number((input.purchasedQty - consumed).toFixed(2)),
    unitCost: input.unitCost ?? "0.00",
    supplier: input.supplier?.trim() || null,
    updatedAt: now,
  };
  const existing = all[orderId] ?? [];
  all[orderId] = [created, ...existing];
  writeStoredMaterialStock(all);
  return created;
}

export function updateLocalMaterialLot(
  orderId: string,
  materialId: string,
  patch: { purchasedQty?: number; consumedQty?: number }
): MaterialStockItem | null {
  const all = readStoredMaterialStock();
  const list = all[orderId] ?? [];
  let updated: MaterialStockItem | null = null;
  all[orderId] = list.map((item) => {
    if (item.id !== materialId) return item;
    const purchasedQty =
      patch.purchasedQty !== undefined ? patch.purchasedQty : item.purchasedQty;
    const consumedQty =
      patch.consumedQty !== undefined ? patch.consumedQty : item.consumedQty;
    updated = {
      ...item,
      purchasedQty,
      consumedQty,
      remainingQty: Number((purchasedQty - consumedQty).toFixed(2)),
      updatedAt: new Date().toISOString(),
    };
    return updated;
  });
  writeStoredMaterialStock(all);
  return updated;
}

export function applyLocalWorkLogMaterialDeduction(
  orderId: string,
  unitsLogged: number,
  orderTotalUnits: number
): void {
  if (unitsLogged <= 0) return;
  const all = readStoredMaterialStock();
  const list = all[orderId];
  if (!Array.isArray(list) || list.length === 0) return;
  const now = new Date().toISOString();
  const denom = Math.max(1, orderTotalUnits);
  all[orderId] = list.map((item) => {
    const purchased = Math.max(0, Number(item.purchasedQty) || 0);
    const consumed = Math.max(0, Number(item.consumedQty) || 0);
    if (consumed >= purchased) return item;
    const delta = Number((purchased * (unitsLogged / denom)).toFixed(2));
    if (delta <= 0) return item;
    const nextConsumed = Math.min(purchased, Number((consumed + delta).toFixed(2)));
    return {
      ...item,
      consumedQty: nextConsumed,
      remainingQty: Number((purchased - nextConsumed).toFixed(2)),
      updatedAt: now,
    };
  });
  writeStoredMaterialStock(all);
}

function datesOverlapWindow(
  orderStart: string,
  orderDue: string,
  targetDueDate: string
): boolean {
  const targetMs = Date.parse(targetDueDate);
  const startMs = Date.parse(orderStart);
  const dueMs = Date.parse(orderDue);
  if (Number.isNaN(targetMs) || Number.isNaN(startMs) || Number.isNaN(dueMs)) {
    return true;
  }
  // Treat active planning window as [targetDueDate - 7 days, targetDueDate]
  const targetStartMs = targetMs - 7 * 24 * 3600 * 1000;
  return startMs <= targetMs && dueMs >= targetStartMs;
}

export function resolveSkillForOrder(
  order?: Pick<Order, "code" | "title" | "categoryLabel">
): string {
  if (!order) return "stitching";
  if (order.code === "ORD-2026-101") return "stitching";
  if (order.code === "ORD-2026-102") return "packaging";
  if (order.code === "ORD-2026-103") return "finishing";

  const text = `${order.title} ${order.categoryLabel}`.toLowerCase();
  if (/pickle|spice|food|jar|snack/.test(text)) return "packaging";
  if (/terracotta|planter|craft|pottery|clay/.test(text)) return "finishing";
  return "stitching";
}

export function analyzeMultiOrderCapacity(params: {
  members: ShgMemberProfile[];
  draftAssignments: Array<{ memberId: string; assignedQty: number }>;
  targetDueDate: string;
  requiredSkill?: string;
  excludeOrderId?: string;
  commitments?: ConcurrentOrderCommitment[];
  locale?: "en" | "mr" | "hi" | "kn";
}): MultiOrderCapacitySummary {
  const commitments = params.commitments ?? SEEDED_CONCURRENT_COMMITMENTS;
  const overlapping = commitments.filter(
    (c) =>
      c.orderId !== params.excludeOrderId &&
      datesOverlapWindow(c.startDate, c.dueDate, params.targetDueDate)
  );
  const draftMap = new Map<string, number>();
  for (const d of params.draftAssignments) {
    draftMap.set(d.memberId, (draftMap.get(d.memberId) ?? 0) + d.assignedQty);
  }

  // Find spare members eligible for the active task skill for rescue suggestions
  const preliminaryTotals = params.members.map((m) => {
    const overlapSum = overlapping.reduce((sum, ord) => {
      const hit = ord.memberAllocations.find((a) => a.memberId === m.memberId);
      return sum + (hit?.units ?? 0);
    }, 0);
    const concurrent = overlapSum > 0 ? overlapSum : m.currentAssignedLoad;
    const draft = draftMap.get(m.memberId) ?? 0;
    return {
      member: m,
      spare: m.isAvailable ? Math.max(0, m.availableCapacity - (concurrent + draft)) : 0,
    };
  });

  const requiredSkill = params.requiredSkill?.trim().toLowerCase();
  const spareCandidates = preliminaryTotals
    .filter(
      (x) =>
        x.spare >= 3 &&
        (!requiredSkill ||
          x.member.skills.some((s) => s.toLowerCase() === requiredSkill))
    )
    .sort((a, b) => b.spare - a.spare);

  const memberRows: MemberCapacityConflict[] = params.members.map((m) => {
    const overlappingOrders: MemberCapacityConflict["overlappingOrders"] = [];
    let concurrentUnits = 0;

    for (const ord of overlapping) {
      const hit = ord.memberAllocations.find((a) => a.memberId === m.memberId);
      if (hit && hit.units > 0) {
        concurrentUnits += hit.units;
        overlappingOrders.push({
          orderCode: ord.orderCode,
          orderTitle: ord.orderTitle,
          dueDate: ord.dueDate,
          units: hit.units,
        });
      }
    }
    if (concurrentUnits === 0 && m.currentAssignedLoad > 0) {
      concurrentUnits = m.currentAssignedLoad;
      overlappingOrders.push({
        orderCode: "ACTIVE",
        orderTitle:
          params.locale === "mr"
            ? "सक्रिय ऑर्डर वाटप"
            : params.locale === "hi"
            ? "सक्रिय ऑर्डर कार्य"
            : params.locale === "kn"
            ? "ಸಕ್ರಿಯ ಆರ್ಡರ್ ಬದ್ಧತೆಗಳು"
            : "Active Order Commitments",
        dueDate: params.targetDueDate,
        units: m.currentAssignedLoad,
      });
    }

    const draftUnits = draftMap.get(m.memberId) ?? 0;
    const totalCommittedUnits = concurrentUnits + draftUnits;
    const utilizationPct =
      m.availableCapacity > 0
        ? Math.round((totalCommittedUnits / m.availableCapacity) * 100)
        : totalCommittedUnits > 0
        ? 100
        : 0;

    const status: MemberCapacityConflict["status"] =
      totalCommittedUnits > m.availableCapacity
        ? "conflict"
        : utilizationPct >= 85
        ? "near_limit"
        : "ok";

    const loc = params.locale ?? "en";
    let suggestion: string | undefined;
    if (status === "conflict") {
      const overflow = totalCommittedUnits - m.availableCapacity;
      const alt = spareCandidates.find((s) => s.member.memberId !== m.memberId);
      if (loc === "mr") {
        suggestion = alt
          ? `इतर ऑर्डर्ससह ${overflow} नग जास्त झाले — ${alt.member.name} कडे ${overflow} नग हलवा (${alt.spare} मोकळी क्षमता).`
          : `इतर ऑर्डर्ससह ${overflow} नग जास्त झाले — अंतिम तारीख वाढवा किंवा काम कमी करा.`;
      } else if (loc === "hi") {
        suggestion = alt
          ? `अन्य ऑर्डर के साथ ${overflow} इकाई अधिक हैं — ${alt.member.name} को ${overflow} इकाई सौंपें (${alt.spare} खाली क्षमता).`
          : `अन्य ऑर्डर के साथ ${overflow} इकाई अधिक हैं — अंतिम तिथि बढ़ाएं या भार कम करें।`;
      } else if (loc === "kn") {
        suggestion = alt
          ? `ಇತರ ಆರ್ಡರ್‌ಗಳೊಂದಿಗೆ ${overflow} ಘಟಕಗಳು ಹೆಚ್ಚಾಗಿವೆ — ${alt.member.name} ಅವರಿಗೆ ${overflow} ಘಟಕಗಳನ್ನು ವರ್ಗಾಯಿಸಿ (${alt.spare} ಖಾಲಿ ಸಾಮರ್ಥ್ಯ).`
          : `ಇತರ ಆರ್ಡರ್‌ಗಳೊಂದಿಗೆ ${overflow} ಘಟಕಗಳು ಹೆಚ್ಚಾಗಿವೆ — ಅಂತಿಮ ದಿನಾಂಕವನ್ನು ವಿಸ್ತರಿಸಿ ಅಥವಾ ಹೊರೆಯನ್ನು ಕಡಿಮೆ ಮಾಡಿ.`;
      } else {
        suggestion = alt
          ? `Overbooked by ${overflow} units across overlapping orders — shift ${overflow} units to ${alt.member.name} (${alt.spare} spare).`
          : `Overbooked by ${overflow} units across overlapping orders — extend due date or reduce load.`;
      }
    }

    return {
      memberId: m.memberId,
      memberName: m.name,
      availableCapacity: m.availableCapacity,
      concurrentUnits,
      draftUnits,
      totalCommittedUnits,
      utilizationPct,
      status,
      overlappingOrders,
      suggestion,
    };
  });

  return {
    overlappingOrderCount: overlapping.length,
    conflictCount: memberRows.filter((r) => r.status === "conflict").length,
    nearLimitCount: memberRows.filter((r) => r.status === "near_limit").length,
    memberRows,
  };
}
