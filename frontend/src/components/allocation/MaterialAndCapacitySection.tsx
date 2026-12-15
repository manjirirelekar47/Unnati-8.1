"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  Package,
  Plus,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { apiClient, isMockModeEnabled } from "@/lib/api";
import type { ShgMemberProfile } from "@/lib/engines";
import type { Locale } from "@/lib/i18n";
import { useI18n } from "@/lib/i18n";
import {
  analyzeMultiOrderCapacity,
  resolveSkillForOrder,
  SEEDED_CONCURRENT_COMMITMENTS,
  type ConcurrentOrderCommitment,
} from "@/lib/material-capacity";
import { useRole } from "@/lib/role-context";
import type { MaterialStockItem, Order } from "@/types/api";

interface MaterialAndCapacitySectionProps {
  members: ShgMemberProfile[];
  draftAssignments: Array<{ memberId: string; assignedQty: number }>;
  dueDate: string;
  requiredSkill?: string;
  activeOrderId?: string;
  section?: "all" | "capacity" | "stock" | "none";
  onSummaryChange?: (summary: {
    conflictCount: number;
    lowStockCount: number;
  }) => void;
}

const MATERIAL_UNIT_SINGULAR: Record<string, string> = {
  jars: "jar",
  sets: "set",
  meters: "meter",
  metres: "metre",
  pieces: "piece",
  units: "unit",
  packs: "pack",
  packets: "packet",
  boxes: "box",
  bags: "bag",
  bottles: "bottle",
  sheets: "sheet",
  rolls: "roll",
  liters: "liter",
  litres: "litre",
  kilograms: "kg",
};

function singularizeUnit(rawUnit: string): string {
  const cleaned = rawUnit.trim();
  const lower = cleaned.toLowerCase();
  if (MATERIAL_UNIT_SINGULAR[lower]) return MATERIAL_UNIT_SINGULAR[lower];
  if (lower.endsWith("ies") && lower.length > 3) {
    return `${cleaned.slice(0, -3)}y`;
  }
  if (lower.endsWith("s") && !lower.endsWith("ss") && lower.length > 2) {
    return cleaned.slice(0, -1);
  }
  return cleaned || "unit";
}

interface MaterialCapacityCopy {
  calendarTitle: string;
  calendarSubtitle: (dueDate: string) => string;
  conflictBadge: (count: number) => string;
  noConflictBadge: string;
  showAllMembers: string;
  filterConflicts: string;
  unitsWord: string;
  otherOrdersLabel: string;
  thisDraftLabel: string;
  stockTitle: string;
  stockSubtitle: string;
  selectOrderAria: string;
  addMaterialBtn: string;
  shortfallBanner: (count: number) => string;
  materialNameLabel: string;
  materialNamePlaceholder: string;
  unitLabel: string;
  purchasedQtyLabel: string;
  consumedQtyLabel: string;
  unitCostLabel: string;
  supplierLabel: string;
  supplierPlaceholder: string;
  saveLotBtn: string;
  loadingStock: string;
  emptyStock: string;
  deficitPrefix: string;
  lowStockPrefix: string;
  leftWord: string;
  supplierPrefix: string;
  unitCostPrefix: string;
  purchasedPrefix: string;
  consumedPrefix: string;
  plusUsedBtn: string;
  plusBoughtBtn: string;
}

const MATERIAL_CAPACITY_COPY: Record<Locale, MaterialCapacityCopy> = {
  en: {
    calendarTitle: "Multi-Order Capacity Calendar & Conflict Monitor",
    calendarSubtitle: (d) =>
      `Checks overlapping bulk orders around due date ${d} and flags member over-commitments.`,
    conflictBadge: (count) => `${count} Capacity Conflict(s)`,
    noConflictBadge: "No Overlapping Conflicts",
    showAllMembers: "Show All Members",
    filterConflicts: "Filter Conflicts / Near Limit",
    unitsWord: "units",
    otherOrdersLabel: "Other orders",
    thisDraftLabel: "This draft",
    stockTitle: "Raw Material Stock (Purchased vs Consumed)",
    stockSubtitle:
      "Track materials purchased, consumed, and remaining stock per bulk order.",
    selectOrderAria: "Select order for material stock",
    addMaterialBtn: "Add Material Purchase",
    shortfallBanner: (count) =>
      `${count} material lot(s) have exceeded purchased stock — restock needed before next batch.`,
    materialNameLabel: "Material Name",
    materialNamePlaceholder: "e.g. Cotton Canvas 240 GSM",
    unitLabel: "Unit",
    purchasedQtyLabel: "Purchased Qty",
    consumedQtyLabel: "Consumed Qty",
    unitCostLabel: "Unit Cost (₹)",
    supplierLabel: "Supplier",
    supplierPlaceholder: "e.g. Pune Pack Traders",
    saveLotBtn: "Save Lot",
    loadingStock: "Loading material stock…",
    emptyStock:
      'No material stock recorded for this order yet. Click "Add Material Purchase" to log raw materials.',
    deficitPrefix: "Deficit",
    lowStockPrefix: "Low Stock",
    leftWord: "left",
    supplierPrefix: "Supplier",
    unitCostPrefix: "Unit Cost",
    purchasedPrefix: "Purchased",
    consumedPrefix: "Consumed",
    plusUsedBtn: "+5 Used",
    plusBoughtBtn: "+10 Bought",
  },
  mr: {
    calendarTitle: "बहु-ऑर्डर क्षमता दिनदर्शिका व ताण तपासणी",
    calendarSubtitle: (d) =>
      `${d} या अंतिम तारखेजवळच्या एकत्रित ऑर्डर्स तपासून सदस्यांवरील अतिरिक्त काम दाखवते.`,
    conflictBadge: (count) => `${count} क्षमता अडचण(णी)`,
    noConflictBadge: "अतिरिक्त ताण नाही",
    showAllMembers: "सर्व सदस्य दाखवा",
    filterConflicts: "फक्त ताण / मर्यादेजवळ",
    unitsWord: "नग",
    otherOrdersLabel: "इतर ऑर्डर्स",
    thisDraftLabel: "सध्याचे वाटप",
    stockTitle: "कच्चा माल साठा (खरेदी विरुद्ध वापर)",
    stockSubtitle:
      "प्रत्येक मोठ्या ऑर्डरसाठी खरेदी केलेला, वापरलेला आणि शिल्लक माल नोंदवा.",
    selectOrderAria: "माल साठ्यासाठी ऑर्डर निवडा",
    addMaterialBtn: "नवीन माल खरेदी जोडा",
    shortfallBanner: (count) =>
      `${count} मालाच्या नोंदी खरेदीपेक्षा जास्त वापरल्या आहेत — पुढील बॅचपूर्वी माल भरा.`,
    materialNameLabel: "मालाचे नाव",
    materialNamePlaceholder: "उदा. कॉटन कॅनव्हास २४० GSM",
    unitLabel: "एकक",
    purchasedQtyLabel: "खरेदी संख्या",
    consumedQtyLabel: "वापरलेली संख्या",
    unitCostLabel: "प्रति नग दर (₹)",
    supplierLabel: "पुरवठादार",
    supplierPlaceholder: "उदा. पुणे पॅक ट्रेडर्स",
    saveLotBtn: "साठा जतन करा",
    loadingStock: "माल साठा लोड होत आहे…",
    emptyStock:
      'या ऑर्डरसाठी अद्याप कच्चा माल नोंदवलेला नाही. नोंदवण्यासाठी "नवीन माल खरेदी जोडा" दाबा.',
    deficitPrefix: "कमतरता",
    lowStockPrefix: "कमी साठा",
    leftWord: "शिल्लक",
    supplierPrefix: "पुरवठादार",
    unitCostPrefix: "प्रति एकक दर",
    purchasedPrefix: "खरेदी",
    consumedPrefix: "वापर",
    plusUsedBtn: "+५ वापरले",
    plusBoughtBtn: "+१० खरेदी",
  },
  hi: {
    calendarTitle: "मल्टी-ऑर्डर क्षमता कैलेंडर व ओवरलोड जांच",
    calendarSubtitle: (d) =>
      `${d} की अंतिम तिथि के आसपास चल रहे ऑर्डर जांचकर सदस्यों का अतिरिक्त कार्यभार दिखाता है।`,
    conflictBadge: (count) => `${count} क्षमता टकराव`,
    noConflictBadge: "कोई ओवरलोड टकराव नहीं",
    showAllMembers: "सभी सदस्य दिखाएं",
    filterConflicts: "ओवरलोड / सीमा के पास दिखाएं",
    unitsWord: "इकाई",
    otherOrdersLabel: "अन्य ऑर्डर",
    thisDraftLabel: "यह आवंटन",
    stockTitle: "कच्चा माल स्टॉक (खरीद बनाम उपयोग)",
    stockSubtitle:
      "प्रत्येक बल्क ऑर्डर के लिए खरीदा गया, उपयोग हुआ और शेष कच्चा माल ट्रैक करें।",
    selectOrderAria: "स्टॉक के लिए ऑर्डर चुनें",
    addMaterialBtn: "नई सामग्री खरीद जोड़ें",
    shortfallBanner: (count) =>
      `${count} सामग्री लॉट खरीदे गए स्टॉक से अधिक उपयोग हो चुके हैं — अगले बैच से पहले स्टॉक भरें।`,
    materialNameLabel: "सामग्री का नाम",
    materialNamePlaceholder: "जैसे कॉटन कैनवास 240 GSM",
    unitLabel: "इकाई",
    purchasedQtyLabel: "खरीदी मात्रा",
    consumedQtyLabel: "उपयोग मात्रा",
    unitCostLabel: "प्रति इकाई लागत (₹)",
    supplierLabel: "सप्लायर",
    supplierPlaceholder: "जैसे पुणे पैक ट्रेडर्स",
    saveLotBtn: "स्टॉक सहेजें",
    loadingStock: "सामग्री स्टॉक लोड हो रहा है…",
    emptyStock:
      'इस ऑर्डर के लिए अभी कोई कच्चा माल दर्ज नहीं है। जोड़ने के लिए "नई सामग्री खरीद जोड़ें" दबाएं।',
    deficitPrefix: "कमी",
    lowStockPrefix: "कम स्टॉक",
    leftWord: "शेष",
    supplierPrefix: "सप्लायर",
    unitCostPrefix: "इकाई लागत",
    purchasedPrefix: "खरीद",
    consumedPrefix: "उपयोग",
    plusUsedBtn: "+5 उपयोग",
    plusBoughtBtn: "+10 खरीद",
  },
  kn: {
    calendarTitle: "ಬಹು-ಆರ್ಡರ್ ಸಾಮರ್ಥ್ಯ ಕ್ಯಾಲೆಂಡರ್ ಮತ್ತು ಒತ್ತಡ ಮೇಲ್ವಿಚಾರಣೆ",
    calendarSubtitle: (d) =>
      `${d} ಕೊನೆಯ ದಿನಾಂಕದ ಸುತ್ತಲಿನ ಬಲ್ಕ್ ಆರ್ಡರ್‌ಗಳನ್ನು ಪರಿಶೀಲಿಸಿ ಸದಸ್ಯರ ಹೆಚ್ಚುವರಿ ಕೆಲಸದ ಹೊಣೆಯನ್ನು ತೋರಿಸುತ್ತದೆ.`,
    conflictBadge: (count) => `${count} ಸಾಮರ್ಥ್ಯ ಸಂಘರ್ಷ(ಗಳು)`,
    noConflictBadge: "ಯಾವುದೇ ಅತಿಕ್ರಮಣ ಸಂಘರ್ಷಗಳಿಲ್ಲ",
    showAllMembers: "ಎಲ್ಲಾ ಸದಸ್ಯರನ್ನು ತೋರಿಸಿ",
    filterConflicts: "ಸಂಘರ್ಷಗಳು / ಮಿತಿಗೆ ಹತ್ತಿರವಿರುವವರನ್ನು ಫಿಲ್ಟರ್ ಮಾಡಿ",
    unitsWord: "ಘಟಕಗಳು",
    otherOrdersLabel: "ಇತರ ಆರ್ಡರ್‌ಗಳು",
    thisDraftLabel: "ಈ ಕರಡು",
    stockTitle: "ಕಚ್ಚಾ ಸಾಮಗ್ರಿ ದಾಸ್ತಾನು (ಖರೀದಿ vs ಬಳಕೆ)",
    stockSubtitle:
      "ಪ್ರತಿ ಬಲ್ಕ್ ಆರ್ಡರ್‌ಗೆ ಖರೀದಿಸಿದ, ಬಳಸಿದ ಮತ್ತು ಉಳಿದಿರುವ ಸಾಮಗ್ರಿಗಳನ್ನು ಟ್ರ್ಯಾಕ್ ಮಾಡಿ.",
    selectOrderAria: "ಸಾಮಗ್ರಿ ದಾಸ್ತಾನಿಗಾಗಿ ಆರ್ಡರ್ ಆಯ್ಕೆಮಾಡಿ",
    addMaterialBtn: "ಸಾಮಗ್ರಿ ಖರೀದಿ ಸೇರಿಸಿ",
    shortfallBanner: (count) =>
      `${count} ಸಾಮಗ್ರಿ ಬ್ಯಾಚ್‌ಗಳು ಖರೀದಿಸಿದ ದಾಸ್ತಾನಿಗಿಂತ ಹೆಚ್ಚು ಬಳಕೆಯಾಗಿವೆ — ಮುಂದಿನ ಬ್ಯಾಚ್‌ಗೆ ಮೊದಲು ಮರುಭರ್ತಿ ಮಾಡಬೇಕಾಗಿದೆ.`,
    materialNameLabel: "ಸಾಮಗ್ರಿಯ ಹೆಸರು",
    materialNamePlaceholder: "ಉದಾ. ಕಾಟನ್ ಕ್ಯಾನ್ವಾಸ್ 240 GSM",
    unitLabel: "ಘಟಕ",
    purchasedQtyLabel: "ಖರೀದಿಸಿದ ಪ್ರಮಾಣ",
    consumedQtyLabel: "ಬಳಸಿದ ಪ್ರಮಾಣ",
    unitCostLabel: "ಘಟಕ ವೆಚ್ಚ (₹)",
    supplierLabel: "ಪೂರೈಕೆದಾರರು",
    supplierPlaceholder: "ಉದಾ. ಪುಣೆ ಪ್ಯಾಕ್ ಟ್ರೇಡರ್ಸ್",
    saveLotBtn: "ಬ್ಯಾಚ್ ಉಳಿಸಿ",
    loadingStock: "ಸಾಮಗ್ರಿ ದಾಸ್ತಾನು ಲೋಡ್ ಆಗುತ್ತಿದೆ…",
    emptyStock:
      'ಈ ಆರ್ಡರ್‌ಗೆ ಇನ್ನೂ ಯಾವುದೇ ಸಾಮಗ್ರಿ ದಾಸ್ತಾನು ದಾಖಲಾಗಿಲ್ಲ. ಕಚ್ಚಾ ಸಾಮಗ್ರಿಗಳನ್ನು ದಾಖಲಿಸಲು "ಸಾಮಗ್ರಿ ಖರೀದಿ ಸೇರಿಸಿ" ಕ್ಲಿಕ್ ಮಾಡಿ.',
    deficitPrefix: "ಕೊರತೆ",
    lowStockPrefix: "ಕಡಿಮೆ ದಾಸ್ತಾನು",
    leftWord: "ಬಾಕಿ",
    supplierPrefix: "ಪೂರೈಕೆದಾರರು",
    unitCostPrefix: "ಘಟಕ ವೆಚ್ಚ",
    purchasedPrefix: "ಖರೀದಿ",
    consumedPrefix: "ಬಳಕೆ",
    plusUsedBtn: "+5 ಬಳಸಲಾಗಿದೆ",
    plusBoughtBtn: "+10 ಖರೀದಿಸಲಾಗಿದೆ",
  },
};

export function MaterialAndCapacitySection({
  members,
  draftAssignments,
  dueDate,
  requiredSkill,
  activeOrderId,
  section = "all",
  onSummaryChange,
}: MaterialAndCapacitySectionProps) {
  const { locale } = useI18n();
  const { role } = useRole();
  const copy = MATERIAL_CAPACITY_COPY[locale];

  const [showConflictsOnly, setShowConflictsOnly] = useState<boolean>(false);
  const [orders, setOrders] = useState<Order[]>([]);
  const [concurrentCommitments, setConcurrentCommitments] = useState<
    ConcurrentOrderCommitment[]
  >([]);
  const [selectedOrderId, setSelectedOrderId] = useState<string>("");
  const [materials, setMaterials] = useState<MaterialStockItem[]>([]);
  const [loadingMaterials, setLoadingMaterials] = useState<boolean>(true);
  const [showAddForm, setShowAddForm] = useState<boolean>(false);
  const lastSyncedOrderRef = useRef<string | undefined>(undefined);

  // Add material form
  const [materialName, setMaterialName] = useState<string>("");
  const [unit, setUnit] = useState<string>("kg");
  const [purchasedQty, setPurchasedQty] = useState<string>("50");
  const [consumedQty, setConsumedQty] = useState<string>("0");
  const [unitCost, setUnitCost] = useState<string>("85.00");
  const [supplier, setSupplier] = useState<string>("");

  useEffect(() => {
    let active = true;
    const openOrders = orders.filter(
      (o) => o.status !== "completed" && o.id !== activeOrderId
    );
    Promise.all(
      openOrders.map(async (ord) => {
        const assigns = await apiClient
          .listOrderAssignments(ord.id, { role, locale })
          .catch(() => []);
        if (!Array.isArray(assigns) || assigns.length === 0) return null;
        const item: ConcurrentOrderCommitment = {
          orderId: ord.id,
          orderCode: ord.code,
          orderTitle: ord.title,
          startDate: (ord.createdAt || "").slice(0, 10) || ord.dueDate.slice(0, 10),
          dueDate: ord.dueDate.slice(0, 10),
          skill: resolveSkillForOrder(ord),
          memberAllocations: assigns.map((a) => ({
            memberId: a.memberId,
            units: a.assignedQuantity,
          })),
        };
        return item;
      })
    ).then((rows) => {
      if (!active) return;
      setConcurrentCommitments(
        rows.filter((r): r is ConcurrentOrderCommitment => r !== null)
      );
    });
    return () => {
      active = false;
    };
  }, [activeOrderId, locale, orders, role]);

  const effectiveCommitments = useMemo(() => {
    if (concurrentCommitments.length > 0) return concurrentCommitments;
    return isMockModeEnabled() ? SEEDED_CONCURRENT_COMMITMENTS : [];
  }, [concurrentCommitments]);

  const capacitySummary = useMemo(
    () =>
      analyzeMultiOrderCapacity({
        members,
        draftAssignments,
        targetDueDate: dueDate,
        requiredSkill,
        excludeOrderId: activeOrderId,
        commitments: effectiveCommitments,
        locale,
      }),
    [activeOrderId, draftAssignments, dueDate, effectiveCommitments, locale, members, requiredSkill]
  );

  const visibleMemberRows = useMemo(() => {
    if (!showConflictsOnly) return capacitySummary.memberRows;
    return capacitySummary.memberRows.filter((r) => r.status !== "ok");
  }, [capacitySummary.memberRows, showConflictsOnly]);

  const loadMaterialsForOrder = useCallback(
    async (orderId: string) => {
      if (!orderId) return;
      setLoadingMaterials(true);
      try {
        const list = await apiClient.listOrderMaterials(orderId, {
          role,
          locale,
        });
        setMaterials(list);
      } catch {
        // Ignore transient unauthenticated/offline fetch errors
      } finally {
        setLoadingMaterials(false);
      }
    },
    [locale, role]
  );

  useEffect(() => {
    let active = true;
    const init = async () => {
      try {
        const orderList = await apiClient.listOrders({ role, locale });
        if (!active) return;
        setOrders(orderList);
        const preferredId =
          activeOrderId && orderList.some((o) => o.id === activeOrderId)
            ? activeOrderId
            : orderList[0]?.id ?? "";
        if (preferredId) {
          lastSyncedOrderRef.current = activeOrderId || preferredId;
          setSelectedOrderId(preferredId);
          const mats = await apiClient.listOrderMaterials(preferredId, {
            role,
            locale,
          });
          if (active) setMaterials(mats);
        }
      } catch {
        // Ignore transient unauthenticated/offline fetch errors
      } finally {
        if (active) setLoadingMaterials(false);
      }
    };
    void init();
    return () => {
      active = false;
    };
  }, [activeOrderId, locale, role]);

  useEffect(() => {
    if (!activeOrderId || activeOrderId === lastSyncedOrderRef.current) return;
    lastSyncedOrderRef.current = activeOrderId;
    let active = true;
    const syncMaterials = async () => {
      setLoadingMaterials(true);
      try {
        const list = await apiClient.listOrderMaterials(activeOrderId, {
          role,
          locale,
        });
        if (!active) return;
        setSelectedOrderId(activeOrderId);
        setMaterials(list);
      } catch {
        // Ignore transient unauthenticated/offline fetch errors
      } finally {
        if (active) setLoadingMaterials(false);
      }
    };
    void syncMaterials();
    return () => {
      active = false;
    };
  }, [activeOrderId, locale, role]);

  const handleSelectOrder = async (orderId: string) => {
    setSelectedOrderId(orderId);
    await loadMaterialsForOrder(orderId);
  };

  const handleAdjustMaterial = async (
    item: MaterialStockItem,
    patch: { purchasedQty?: number; consumedQty?: number }
  ) => {
    if (!selectedOrderId) return;
    await apiClient.updateOrderMaterial(selectedOrderId, item.id, patch, {
      role,
      locale,
    });
    await loadMaterialsForOrder(selectedOrderId);
  };

  const handleAddMaterial = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!selectedOrderId || !materialName.trim()) return;
    await apiClient.addOrderMaterial(
      selectedOrderId,
      {
        materialName: materialName.trim(),
        unit: unit.trim() || "units",
        purchasedQty: Math.max(0, Number(purchasedQty) || 0),
        consumedQty: Math.max(0, Number(consumedQty) || 0),
        unitCost: unitCost.trim() || "0.00",
        supplier: supplier.trim() || undefined,
      },
      { role, locale }
    );
    setMaterialName("");
    setSupplier("");
    setConsumedQty("0");
    setShowAddForm(false);
    await loadMaterialsForOrder(selectedOrderId);
  };

  const stockShortfalls = materials.filter((m) => m.remainingQty < 0).length;
  const lowStockCount = materials.filter(
    (m) =>
      m.remainingQty < 0 ||
      (m.purchasedQty > 0 && m.remainingQty / m.purchasedQty < 0.15)
  ).length;

  useEffect(() => {
    onSummaryChange?.({
      conflictCount: capacitySummary.conflictCount,
      lowStockCount,
    });
  }, [capacitySummary.conflictCount, lowStockCount, onSummaryChange]);

  const showCapacity = section === "all" || section === "capacity";
  const showStock = section === "all" || section === "stock";

  if (!showCapacity && !showStock) {
    return null;
  }

  return (
    <div className="space-y-6">
      {/* 1. Multi-Order Capacity Calendar & Overlap Conflict Monitor */}
      {showCapacity && (
      <Card
        data-testid="multi-order-capacity-card"
        className="border-border bg-card shadow-xs"
      >
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-lg">
                <CalendarDays className="size-5 text-primary" />
                {copy.calendarTitle}
              </CardTitle>
              <CardDescription>{copy.calendarSubtitle(dueDate)}</CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge
                variant="outline"
                className={
                  capacitySummary.conflictCount > 0
                    ? "border-[#E5A9A6] bg-[#FDECEC] text-[#8E1E1B]"
                    : "border-[#BDD3B9] bg-[#E6EFE4] text-[#244D32]"
                }
              >
                {capacitySummary.conflictCount > 0
                  ? copy.conflictBadge(capacitySummary.conflictCount)
                  : copy.noConflictBadge}
              </Badge>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setShowConflictsOnly((p) => !p)}
                className="min-h-11 rounded-full sm:min-h-8"
              >
                {showConflictsOnly ? copy.showAllMembers : copy.filterConflicts}
              </Button>
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-5">
          {/* Active Overlapping Order Timeline Chips */}
          <div className="grid gap-3 md:grid-cols-3">
            {effectiveCommitments.filter(
              (ord) => ord.orderId !== activeOrderId
            ).map((ord) => {
              const totalCommitted = ord.memberAllocations.reduce(
                (s, a) => s + a.units,
                0
              );
              return (
                <div
                  key={ord.orderId}
                  className="rounded-xl border border-border bg-muted/35 p-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-primary">
                      {ord.orderCode}
                    </span>
                    <Badge variant="outline" className="text-[10px] capitalize">
                      {ord.skill}
                    </Badge>
                  </div>
                  <p className="mt-1 font-semibold text-foreground">
                    {ord.orderTitle}
                  </p>
                  <p className="mt-1 text-muted-foreground">
                    {ord.startDate} → {ord.dueDate} ·{" "}
                    <span className="font-mono font-medium">
                      {totalCommitted} {copy.unitsWord}
                    </span>
                  </p>
                </div>
              );
            })}
          </div>

          {/* Per-Member Capacity Utilization Bars */}
          <div className="grid gap-3 md:grid-cols-2">
            {visibleMemberRows.map((row) => {
              const barWidth = Math.min(100, row.utilizationPct);
              const badgeClass =
                row.status === "conflict"
                  ? "border-[#E5A9A6] bg-[#FDECEC] text-[#8E1E1B]"
                  : row.status === "near_limit"
                  ? "border-[#E2C98A] bg-[#FBF2DB] text-[#7D510D]"
                  : "border-[#BDD3B9] bg-[#E6EFE4] text-[#244D32]";

              return (
                <div
                  key={row.memberId}
                  className="space-y-2 rounded-xl border border-border bg-background p-3.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-foreground">
                      {row.memberName}
                    </span>
                    <Badge variant="outline" className={`h-auto whitespace-normal text-left ${badgeClass}`}>
                      {row.totalCommittedUnits} / {row.availableCapacity} {copy.unitsWord} (
                      {row.utilizationPct}%)
                    </Badge>
                  </div>

                  <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className={`h-full rounded-full transition-all ${
                        row.status === "conflict"
                          ? "bg-[#B4383B]"
                          : row.status === "near_limit"
                          ? "bg-[#B87D14]"
                          : "bg-primary"
                      }`}
                      style={{ width: `${barWidth}%` }}
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                    <span>
                      {copy.otherOrdersLabel}: {row.concurrentUnits} · {copy.thisDraftLabel}:{" "}
                      {row.draftUnits}
                    </span>
                    {row.overlappingOrders.length > 0 && (
                      <span>
                        {row.overlappingOrders
                          .map((o) => `${o.orderCode} (${o.units})`)
                          .join(", ")}
                      </span>
                    )}
                  </div>

                  {row.suggestion && (
                    <p className="flex items-start gap-1.5 rounded-lg bg-[#FDECEC] px-2.5 py-1.5 text-[11px] font-medium text-[#8E1E1B]">
                      <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                      <span>{row.suggestion}</span>
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>
      )}

      {/* 2. Raw Material Stock (Purchased vs Consumed per Order) */}
      {showStock && (
      <Card
        data-testid="raw-material-stock-card"
        className="border-border bg-card shadow-xs"
      >
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-lg">
                <Package className="size-5 text-primary" />
                {copy.stockTitle}
              </CardTitle>
              <CardDescription>{copy.stockSubtitle}</CardDescription>
            </div>
            <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center">
              {orders.length > 0 && (
                <select
                  aria-label={copy.selectOrderAria}
                  value={selectedOrderId}
                  onChange={(e) => void handleSelectOrder(e.target.value)}
                  className="h-11 w-full max-w-full min-w-0 rounded-xl border border-input bg-background px-3 text-xs font-medium text-foreground sm:h-10 sm:w-auto sm:max-w-xs"
                >
                  {orders.map((ord) => (
                    <option key={ord.id} value={ord.id}>
                      {ord.code} — {ord.title}
                    </option>
                  ))}
                </select>
              )}
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-testid="toggle-add-material-btn"
                onClick={() => setShowAddForm((p) => !p)}
                className="min-h-11 w-full rounded-xl sm:h-10 sm:min-h-0 sm:w-auto"
              >
                <Plus className="size-4" />
                {copy.addMaterialBtn}
              </Button>
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {stockShortfalls > 0 && (
            <div className="flex items-center gap-2 rounded-xl border border-[#E5A9A6] bg-[#FDECEC] px-4 py-2.5 text-xs font-medium text-[#8E1E1B]">
              <AlertTriangle className="size-4 shrink-0" />
              <span>{copy.shortfallBanner(stockShortfalls)}</span>
            </div>
          )}

          {showAddForm && (
            <form
              onSubmit={handleAddMaterial}
              className="grid gap-3 rounded-xl border border-border bg-muted/35 p-4 sm:grid-cols-2 lg:grid-cols-7"
            >
              <div className="lg:col-span-2">
                <label
                  htmlFor="mat-name-input"
                  className="block text-[11px] font-semibold text-muted-foreground"
                >
                  {copy.materialNameLabel}
                </label>
                <input
                  id="mat-name-input"
                  required
                  value={materialName}
                  onChange={(e) => setMaterialName(e.target.value)}
                  placeholder={copy.materialNamePlaceholder}
                  className="mt-1 h-11 w-full rounded-lg border border-input bg-background px-3 text-xs sm:h-10"
                />
              </div>
              <div>
                <label
                  htmlFor="mat-unit-input"
                  className="block text-[11px] font-semibold text-muted-foreground"
                >
                  {copy.unitLabel}
                </label>
                <input
                  id="mat-unit-input"
                  required
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  className="mt-1 h-11 w-full rounded-lg border border-input bg-background px-3 text-xs sm:h-10"
                />
              </div>
              <div>
                <label
                  htmlFor="mat-purchased-input"
                  className="block text-[11px] font-semibold text-muted-foreground"
                >
                  {copy.purchasedQtyLabel}
                </label>
                <input
                  id="mat-purchased-input"
                  type="number"
                  min={0}
                  step="0.5"
                  required
                  value={purchasedQty}
                  onChange={(e) => setPurchasedQty(e.target.value)}
                  className="mt-1 h-11 w-full rounded-lg border border-input bg-background px-3 font-mono text-xs sm:h-10"
                />
              </div>
              <div>
                <label
                  htmlFor="mat-consumed-input"
                  className="block text-[11px] font-semibold text-muted-foreground"
                >
                  {copy.consumedQtyLabel}
                </label>
                <input
                  id="mat-consumed-input"
                  type="number"
                  min={0}
                  step="0.5"
                  value={consumedQty}
                  onChange={(e) => setConsumedQty(e.target.value)}
                  className="mt-1 h-11 w-full rounded-lg border border-input bg-background px-3 font-mono text-xs sm:h-10"
                />
              </div>
              <div>
                <label
                  htmlFor="mat-cost-input"
                  className="block text-[11px] font-semibold text-muted-foreground"
                >
                  {copy.unitCostLabel}
                </label>
                <input
                  id="mat-cost-input"
                  type="number"
                  min={0}
                  step="0.01"
                  required
                  value={unitCost}
                  onChange={(e) => setUnitCost(e.target.value)}
                  className="mt-1 h-11 w-full rounded-lg border border-input bg-background px-3 font-mono text-xs sm:h-10"
                />
              </div>
              <div>
                <label
                  htmlFor="mat-supplier-input"
                  className="block text-[11px] font-semibold text-muted-foreground"
                >
                  {copy.supplierLabel}
                </label>
                <input
                  id="mat-supplier-input"
                  type="text"
                  value={supplier}
                  onChange={(e) => setSupplier(e.target.value)}
                  placeholder={copy.supplierPlaceholder}
                  className="mt-1 h-11 w-full rounded-lg border border-input bg-background px-3 text-xs sm:h-10"
                />
              </div>
              <div className="flex items-end sm:col-span-2 lg:col-span-7 lg:justify-end">
                <Button type="submit" className="h-11 w-full rounded-lg px-5 text-xs sm:h-10 lg:w-auto">
                  {copy.saveLotBtn}
                </Button>
              </div>
            </form>
          )}

          {loadingMaterials ? (
            <p className="text-xs text-muted-foreground">{copy.loadingStock}</p>
          ) : materials.length === 0 ? (
            <p className="rounded-xl border border-border bg-muted/25 p-4 text-xs text-muted-foreground">
              {copy.emptyStock}
            </p>
          ) : (
            <div className="space-y-2.5">
              {materials.map((item) => {
                const isDeficit = item.remainingQty < 0;
                const isLow =
                  !isDeficit &&
                  item.purchasedQty > 0 &&
                  item.remainingQty / item.purchasedQty < 0.15;
                return (
                  <div
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-background p-3.5 text-xs"
                  >
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-foreground">
                          {item.materialName}
                        </span>
                        {isDeficit ? (
                          <Badge
                            variant="outline"
                            className="border-[#E5A9A6] bg-[#FDECEC] text-[#8E1E1B]"
                          >
                            {copy.deficitPrefix}: {item.remainingQty} {item.unit}
                          </Badge>
                        ) : isLow ? (
                          <Badge
                            variant="outline"
                            className="border-[#E2C98A] bg-[#FBF2DB] text-[#7D510D]"
                          >
                            {copy.lowStockPrefix}: {item.remainingQty} {item.unit} {copy.leftWord}
                          </Badge>
                        ) : (
                          <Badge
                            variant="outline"
                            className="border-[#BDD3B9] bg-[#E6EFE4] text-[#244D32]"
                          >
                            <CheckCircle2 className="mr-1 size-3" />
                            {item.remainingQty} {item.unit} {copy.leftWord}
                          </Badge>
                        )}
                      </div>
                      <p className="text-[11px] text-muted-foreground">
                        {item.supplier ? `${copy.supplierPrefix}: ${item.supplier} · ` : ""}
                        {copy.unitCostPrefix}: ₹{item.unitCost}/{singularizeUnit(item.unit)}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 font-mono">
                      <span className="rounded-lg bg-muted/50 px-2.5 py-1 text-[11px]">
                        {copy.purchasedPrefix}: <strong>{item.purchasedQty}</strong> {item.unit}
                      </span>
                      <span className="rounded-lg bg-muted/50 px-2.5 py-1 text-[11px]">
                        {copy.consumedPrefix}: <strong>{item.consumedQty}</strong> {item.unit}
                      </span>
                      <Button
                        type="button"
                        variant="outline"
                        size="xs"
                        className="min-h-11 px-3 sm:min-h-6 sm:px-2"
                        onClick={() =>
                          void handleAdjustMaterial(item, {
                            consumedQty: item.consumedQty + 5,
                          })
                        }
                      >
                        {copy.plusUsedBtn}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="xs"
                        className="min-h-11 px-3 sm:min-h-6 sm:px-2"
                        onClick={() =>
                          void handleAdjustMaterial(item, {
                            purchasedQty: item.purchasedQty + 10,
                          })
                        }
                      >
                        {copy.plusBoughtBtn}
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
      )}
    </div>
  );
}
