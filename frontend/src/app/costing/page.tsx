"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Calculator,
  CheckCircle2,
  History,
  Plus,
  RotateCcw,
  Save,
  Send,
  Share2,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import { OfflineQueueBanner } from "@/components/offline/OfflineQueueBanner";
import { ShareSlipModal } from "@/components/share/ShareSlipModal";
import type { QuoteSlipData } from "@/lib/share-slip";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { apiClient } from "@/lib/api";
import {
  COSTING_ALLOCATION_COPY,
  COSTING_EXTRA_COPY,
} from "@/lib/costing-allocation-i18n";
import {
  calculateCostEstimate,
  formatInr,
  GOLDEN_COST_PRESET,
  WAGE_FLOOR_SCHEDULE,
  WAGE_NOTIFICATION_ID,
  type CostCalculatorInput,
  type LabourMode,
  type MaterialItemInput,
  type PricingMode,
  type SkillLevel,
} from "@/lib/engines";
import { useI18n } from "@/lib/i18n";
import { usePageReadAloud } from "@/lib/read-aloud-context";
import { buildCostingReadAloudSummary } from "@/lib/read-aloud-summaries";
import { enqueueOfflineItem } from "@/lib/offline-queue";
import { DEFAULT_GROUP_ID, useRole } from "@/lib/role-context";
import type { Order } from "@/types/api";

interface SavedCostSnapshot {
  version: number;
  createdAt: string;
  orderName: string;
  orderQuantity: number;
  totalCost: number;
  recommendedPrice: number;
  buyerOffer: number | null;
  status: string;
}

interface WorkerPaymentRow {
  id: string;
  name: string;
  daysOrUnits: number;
  dailyRate: number;
}

const CUSTOM_PAY_UI_COPY = {
  en: {
    skillCustomOption: "Custom Rate (₹/day)",
    customDailyRateLabel: "Custom Daily Rate / Floor (₹/day)",
    customFloorSubtitle: (rate: string) => `Custom SHG daily rate: ₹${rate}/day`,
    wageFloorConfigurableNote:
      "Default: ₹480/day (Maharashtra SHG benchmark — editable per state/craft)",
    editFloorBtn: "Edit ₹/day",
    applyRateToLabour: "Apply Rate × Days",
    teamPaymentsTitle: "Payment Breakdown for Everyone (Members / Roles)",
    teamPaymentsHint:
      "Add payment rows for each member, helper, leader, or Q.C. — total labour & person-days update automatically.",
    addPaymentBtn: "Add Person / Payment",
    personRoleLabel: "Member / Role",
    personRolePlaceholder: "e.g. Member / Helper",
    daysQtyLabel: "Days / Qty",
    dailyRateLabel: "Rate (₹)",
    rowTotalLabel: "Pay (₹)",
    autoSyncedBadge: "Auto-summed from team payments",
  },
  mr: {
    skillCustomOption: "सानुकूल दर (₹/दिवस)",
    customDailyRateLabel: "सानुकूल दैनिक दर / किमान वेतन (₹/दिवस)",
    customFloorSubtitle: (rate: string) => `सानुकूल SHG दैनिक दर: ₹${rate}/दिवस`,
    wageFloorConfigurableNote:
      "मूळ मानक: ₹४८०/दिवस (महाराष्ट्र बचत गट दर — राज्य किंवा कामानुसार बदलता येतो)",
    editFloorBtn: "दर बदला",
    applyRateToLabour: "दर × दिवस लागू करा",
    teamPaymentsTitle: "प्रत्येकासाठी वेतन तपशील (सदस्य / भूमिका)",
    teamPaymentsHint:
      "प्रत्येक सदस्य, मदतनीस, प्रमुख किंवा गुणवत्ता तपासणीसाठी वेतन जोडा — एकूण मजुरी आपोआप मोजली जाईल.",
    addPaymentBtn: "सदस्य / वेतन जोडा",
    personRoleLabel: "सदस्य / भूमिका",
    personRolePlaceholder: "उदा. सदस्य / मदतनीस",
    daysQtyLabel: "दिवस / संख्या",
    dailyRateLabel: "दर (₹)",
    rowTotalLabel: "एकूण (₹)",
    autoSyncedBadge: "वेतन यादीतून आपोआप जोडलेले",
  },
  hi: {
    skillCustomOption: "कस्टम दर (₹/दिन)",
    customDailyRateLabel: "कस्टम दैनिक दर / न्यूनतम मजदूरी (₹/दिन)",
    customFloorSubtitle: (rate: string) => `कस्टम SHG दैनिक दर: ₹${rate}/दिन`,
    wageFloorConfigurableNote:
      "डिफ़ॉल्ट: ₹480/दिन (महाराष्ट्र SHG मानक — राज्य या काम के अनुसार बदलने योग्य)",
    editFloorBtn: "दर बदलें",
    applyRateToLabour: "दर × दिन लागू करें",
    teamPaymentsTitle: "सभी के लिए भुगतान विवरण (सदस्य / भूमिका)",
    teamPaymentsHint:
      "प्रत्येक सदस्य, सहायक, प्रमुख या Q.C. के लिए भुगतान जोड़ें — कुल मजदूरी और व्यक्ति-दिन अपने आप जुड़ जाएंगे।",
    addPaymentBtn: "व्यक्ति / भुगतान जोड़ें",
    personRoleLabel: "सदस्य / भूमिका",
    personRolePlaceholder: "उदा. सदस्य / सहायक",
    daysQtyLabel: "दिन / मात्रा",
    dailyRateLabel: "दर (₹)",
    rowTotalLabel: "भुगतान (₹)",
    autoSyncedBadge: "भुगतान सूची से स्वतः जोड़ा गया",
  },
  kn: {
    skillCustomOption: "ಕಸ್ಟಮ್ ದರ (₹/ದಿನ)",
    customDailyRateLabel: "ಕಸ್ಟಮ್ ದೈನಂದಿನ ದರ / ಕನಿಷ್ಠ ಕೂಲಿ (₹/ದಿನ)",
    customFloorSubtitle: (rate: string) => `ಕಸ್ಟಮ್ SHG ದೈನಂದಿನ ದರ: ₹${rate}/ದಿನ`,
    wageFloorConfigurableNote:
      "ಡೀಫಾಲ್ಟ್: ₹480/ದಿನ (ಮಹಾರಾಷ್ಟ್ರ SHG ಮಾನದಂಡ — ರಾಜ್ಯ ಅಥವಾ ಕೆಲಸಕ್ಕೆ ತಕ್ಕಂತೆ ಬದಲಾಯಿಸಬಹುದು)",
    editFloorBtn: "₹/ದಿನ ಬದಲಿಸಿ",
    applyRateToLabour: "ದರ × ದಿನಗಳನ್ನು ಅನ್ವಯಿಸಿ",
    teamPaymentsTitle: "ಎಲ್ಲರಿಗೂ ಪಾವತಿ ವಿವರಗಳು (ಸದಸ್ಯರು / ಪಾತ್ರಗಳು)",
    teamPaymentsHint:
      "ಪ್ರತಿ ಸದಸ್ಯರು, ಸಹಾಯಕರು, ಮುಖ್ಯಸ್ಥರು ಅಥವಾ Q.C. ಗಾಗಿ ಪಾವತಿ ಸಾಲುಗಳನ್ನು ಸೇರಿಸಿ — ಒಟ್ಟು ಕೂಲಿ ಮತ್ತು ವ್ಯಕ್ತಿ-ದಿನಗಳು ಸ್ವಯಂಚಾಲಿತವಾಗಿ ನವೀಕರಣಗೊಳ್ಳುತ್ತವೆ.",
    addPaymentBtn: "ವ್ಯಕ್ತಿ / ಪಾವತಿ ಸೇರಿಸಿ",
    personRoleLabel: "ಸದಸ್ಯರು / ಪಾತ್ರ",
    personRolePlaceholder: "ಉದಾ. ಸದಸ್ಯರು / ಸಹಾಯಕರು",
    daysQtyLabel: "ದಿನಗಳು / ಪ್ರಮಾಣ",
    dailyRateLabel: "ದರ (₹)",
    rowTotalLabel: "ಪಾವತಿ (₹)",
    autoSyncedBadge: "ತಂಡದ ಪಾವತಿಗಳಿಂದ ಸ್ವಯಂ-ಒಟ್ಟುಗೂಡಿಸಲಾಗಿದೆ",
  },
} as const;

const EMPTY_PRESET: CostCalculatorInput = {
  orderName: "",
  orderQuantity: 0,
  materials: [
    { id: "mat-blank-1", name: "", quantity: 0, unit: "", rate: 0 },
  ],
  labourMode: "fixed",
  labourTotal: 0,
  pieceRate: 0,
  labourHours: 0,
  hourlyRate: 0,
  packagingCost: 0,
  transportCost: 0,
  utilitiesCost: 0,
  sharedOverheadCost: 0,
  leaderCoordinationFee: 0,
  qcInspectionFee: 0,
  expectedWastagePct: 0,
  pricingMode: "markup",
  targetPct: 0,
  buyerOffer: null,
  estimatedPersonDays: 0,
  skillLevel: "semi_skilled",
};

const DEMO_SEEDED_ORDER_IDS = new Set([
  "10000000-0000-4000-8000-000000000101",
  "10000000-0000-4000-8000-000000000102",
  "10000000-0000-4000-8000-000000000103",
]);

function findPreferredGoldenOrderId(orderList: Order[]): string {
  const preferred =
    orderList.find(
      (o) =>
        o.code === "ORD-2026-101" ||
        o.id === "10000000-0000-4000-8000-000000000101" ||
        /cotton tote/i.test(o.title)
    ) ?? orderList[0];
  return preferred?.id ?? "";
}

export default function CostingPage() {
  const { locale } = useI18n();
  const { role, userProfile, groupName, groupId, isHydrated, isMockMode } = useRole();
  const copy = COSTING_ALLOCATION_COPY[locale].costing;
  const extra = COSTING_EXTRA_COPY[locale];
  const payUiCopy = CUSTOM_PAY_UI_COPY[locale];
  const isNewShg = isHydrated && groupId !== DEFAULT_GROUP_ID;

  const goldenSeedSnapshot: SavedCostSnapshot = useMemo(
    () => ({
      version: 1,
      createdAt: extra.goldenSeedTimestamp,
      orderName: GOLDEN_COST_PRESET.orderName,
      orderQuantity: 100,
      totalCost: 17000,
      recommendedPrice: 20400,
      buyerOffer: 19000,
      status: "below_target",
    }),
    [extra.goldenSeedTimestamp]
  );

  const hasUserEditedRef = useRef(false);
  const nextPaymentSeqRef = useRef(0);
  const [form, setForm] = useState<CostCalculatorInput>(() =>
    groupId !== DEFAULT_GROUP_ID ? EMPTY_PRESET : GOLDEN_COST_PRESET
  );
  const [simulatedOffline, setSimulatedOffline] = useState(false);
  const [orders, setOrders] = useState<Order[]>([]);
  const [selectedOrderId, setSelectedOrderId] = useState<string>("");
  const [snapshots, setSnapshots] = useState<SavedCostSnapshot[]>(() =>
    groupId !== DEFAULT_GROUP_ID ? [] : [goldenSeedSnapshot]
  );
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState<number>(0);
  const [savingSnapshot, setSavingSnapshot] = useState<boolean>(false);
  const [creatingProposal, setCreatingProposal] = useState<boolean>(false);
  const [activeSlip, setActiveSlip] = useState<QuoteSlipData | null>(null);
  const [wageFloorMode, setWageFloorMode] = useState<"preset" | "custom">("preset");
  const [customDailyFloorRate, setCustomDailyFloorRate] = useState<number>(0);
  const [workerPayments, setWorkerPayments] = useState<WorkerPaymentRow[]>([]);

  const updateForm = (
    updater: CostCalculatorInput | ((prev: CostCalculatorInput) => CostCalculatorInput)
  ) => {
    hasUserEditedRef.current = true;
    setForm(updater);
  };

  useEffect(() => {
    if (!isHydrated) return;
    let active = true;
    apiClient
      .listOrders({ role, locale })
      .then((fetchedOrders) => {
        if (!active) return;
        const scopedOrders =
          isMockMode && isNewShg
            ? fetchedOrders.filter((o) => !DEMO_SEEDED_ORDER_IDS.has(o.id))
            : fetchedOrders;
        setLoadError(null);
        setOrders(scopedOrders);
        if (scopedOrders.length > 0) {
          const nextSelected =
            isNewShg
              ? scopedOrders[0].id
              : findPreferredGoldenOrderId(scopedOrders);
          setSelectedOrderId((prev) =>
            prev && scopedOrders.some((o) => o.id === prev) ? prev : nextSelected
          );
          if (isNewShg && !hasUserEditedRef.current) {
            const firstOrder = scopedOrders[0];
            const firstQty = firstOrder.items.reduce((s, it) => s + it.quantity, 0);
            setForm({
              ...EMPTY_PRESET,
              orderName: firstOrder.title,
              orderQuantity: firstQty > 0 ? firstQty : 0,
            });
          }
        } else {
          setSelectedOrderId("");
          if (isNewShg && !hasUserEditedRef.current) {
            setForm(EMPTY_PRESET);
          }
        }
      })
      .catch((err) => {
        if (!active) return;
        if (isNewShg && !hasUserEditedRef.current) {
          setForm(EMPTY_PRESET);
          setOrders([]);
          setSelectedOrderId("");
        }
        setLoadError(
          err instanceof Error && err.message ? err.message : extra.costingLoadError
        );
      });
    return () => {
      active = false;
    };
  }, [extra.costingLoadError, groupId, isHydrated, isMockMode, isNewShg, locale, reloadNonce, role]);

  useEffect(() => {
    if (!isHydrated) return;
    const snapshotQueryOrderId =
      selectedOrderId || (isNewShg && isMockMode ? `group:${groupId}` : undefined);
    if (!snapshotQueryOrderId && !isNewShg) return;
    let active = true;
    const matchedOrder = orders.find((o) => o.id === selectedOrderId);
    apiClient
      .listCostingSnapshots(snapshotQueryOrderId, { role, locale })
      .then((saved) => {
        if (!active) return;
        if (saved.length === 0) {
          if (isNewShg) {
            setSnapshots([]);
          } else if (
            selectedOrderId &&
            selectedOrderId === findPreferredGoldenOrderId(orders)
          ) {
            setSnapshots([goldenSeedSnapshot]);
          } else {
            setSnapshots([]);
          }
          return;
        }
        const hydrated = saved.map((est) => ({
          ...est,
          orderName: est.orderName || matchedOrder?.title || "",
        }));
        setSnapshots(hydrated);
      })
      .catch((err) => {
        if (!active) return;
        if (isNewShg) {
          setSnapshots([]);
        }
        setLoadError((prev) =>
          prev ??
          (err instanceof Error && err.message ? err.message : extra.costingLoadError)
        );
      });
    return () => {
      active = false;
    };
  }, [
    extra.costingLoadError,
    goldenSeedSnapshot,
    groupId,
    isHydrated,
    isMockMode,
    isNewShg,
    locale,
    orders,
    reloadNonce,
    role,
    selectedOrderId,
  ]);

  const result = useMemo(() => calculateCostEstimate(form), [form]);

  const effectiveWageFloorCheck = useMemo(() => {
    if (!result.wageFloorCheck) return null;
    if (wageFloorMode !== "custom") return result.wageFloorCheck;
    const floorDailyWage = Math.max(0, Number(customDailyFloorRate) || 0);
    const floorHourlyWage = Number((floorDailyWage / 8).toFixed(2));
    const days = Math.max(0.25, Number(form.estimatedPersonDays) || 1);
    const isBelowFloor = result.wageFloorCheck.effectiveDailyWage < floorDailyWage;
    const shortfallPerDay = isBelowFloor
      ? Number((floorDailyWage - result.wageFloorCheck.effectiveDailyWage).toFixed(2))
      : 0;
    const totalShortfall = isBelowFloor
      ? Number(Math.max(0, floorDailyWage * days - result.totalLabourCost).toFixed(2))
      : 0;
    return {
      ...result.wageFloorCheck,
      notificationId: "CUSTOM-SHG-RATE",
      floorDailyWage,
      floorHourlyWage,
      shortfallPerDay,
      totalShortfall,
      isBelowFloor,
    };
  }, [
    customDailyFloorRate,
    form.estimatedPersonDays,
    result.totalLabourCost,
    result.wageFloorCheck,
    wageFloorMode,
  ]);

  const teamPaymentsTotal = useMemo(
    () =>
      workerPayments.reduce(
        (sum, row) =>
          sum +
          Math.max(0, Number(row.daysOrUnits) || 0) * Math.max(0, Number(row.dailyRate) || 0),
        0
      ),
    [workerPayments]
  );

  const applyWorkerPayments = (nextRows: WorkerPaymentRow[]) => {
    setWorkerPayments(nextRows);
    if (nextRows.length > 0) {
      const totalPay = nextRows.reduce(
        (sum, row) =>
          sum +
          Math.max(0, Number(row.daysOrUnits) || 0) * Math.max(0, Number(row.dailyRate) || 0),
        0
      );
      const totalDays = nextRows.reduce(
        (sum, row) => sum + Math.max(0, Number(row.daysOrUnits) || 0),
        0
      );
      updateForm((prev) => ({
        ...prev,
        labourMode: "fixed",
        labourTotal: Number(totalPay.toFixed(2)),
        estimatedPersonDays: Number(totalDays.toFixed(2)),
      }));
    }
  };

  const addWorkerPayment = () => {
    nextPaymentSeqRef.current += 1;
    applyWorkerPayments([
      ...workerPayments,
      {
        id: `pay-${nextPaymentSeqRef.current}`,
        name: "",
        daysOrUnits: 0,
        dailyRate: wageFloorMode === "custom" ? Math.max(0, customDailyFloorRate) : 0,
      },
    ]);
  };

  const updateWorkerPayment = (id: string, patch: Partial<WorkerPaymentRow>) => {
    applyWorkerPayments(
      workerPayments.map((row) => (row.id === id ? { ...row, ...patch } : row))
    );
  };

  const removeWorkerPayment = (id: string) => {
    applyWorkerPayments(workerPayments.filter((row) => row.id !== id));
  };

  const costingReadAloudText = useMemo(
    () =>
      buildCostingReadAloudSummary({
        locale,
        orderName: form.orderName,
        quantity: form.orderQuantity,
        result,
        buyerOffer: form.buyerOffer,
      }),
    [form.buyerOffer, form.orderName, form.orderQuantity, locale, result]
  );

  usePageReadAloud(costingReadAloudText);

  const updateMaterial = (id: string, patch: Partial<MaterialItemInput>) => {
    updateForm((prev) => ({
      ...prev,
      materials: prev.materials.map((m) => (m.id === id ? { ...m, ...patch } : m)),
    }));
  };

  const addMaterial = () => {
    updateForm((prev) => ({
      ...prev,
      materials: [
        ...prev.materials,
        {
          id: `mat-${Date.now()}`,
          name: isNewShg ? "" : "Thread & Accessories",
          quantity: isNewShg ? 0 : prev.orderQuantity,
          unit: isNewShg ? "" : "sets",
          rate: isNewShg ? 0 : 5,
        },
      ],
    }));
  };

  const removeMaterial = (id: string) => {
    updateForm((prev) => ({
      ...prev,
      materials:
        prev.materials.length > 1
          ? prev.materials.filter((m) => m.id !== id)
          : prev.materials,
    }));
  };

  const handleSaveSnapshot = async () => {
    if (savingSnapshot) return;
    if (!form.orderName.trim() || form.orderQuantity < 1) {
      setErrorMessage(
        locale === "mr"
          ? "कृपया ऑर्डरचे नाव आणि किमान १ प्रमाण भरा."
          : locale === "hi"
          ? "कृपया ऑर्डर का नाम और कम से कम 1 मात्रा दर्ज करें।"
          : locale === "kn"
          ? "ಉಳಿಸುವ ಮೊದಲು ದಯವಿಟ್ಟು ಆರ್ಡರ್ ಹೆಸರು ಮತ್ತು ಕನಿಷ್ಠ 1 ಪ್ರಮಾಣವನ್ನು ನಮೂದಿಸಿ."
          : "Please enter an order title and quantity of at least 1 before saving."
      );
      return;
    }
    setSavingSnapshot(true);
    setErrorMessage(null);
    setStatusMessage(null);
    const nextVersion = snapshots.length + 1;
    const effectiveSnapshotOrderId =
      selectedOrderId || (isNewShg && isMockMode ? `group:${groupId}` : undefined);
    const snapshot: SavedCostSnapshot = {
      version: nextVersion,
      createdAt: new Date().toLocaleTimeString(),
      orderName: form.orderName,
      orderQuantity: form.orderQuantity,
      totalCost: result.totalCost,
      recommendedPrice: result.recommendedPrice,
      buyerOffer: form.buyerOffer,
      status: result.buyerOfferAnalysis?.status ?? "no_offer",
    };

    try {
      const offline = simulatedOffline || (typeof navigator !== "undefined" && !navigator.onLine);
      if (offline) {
        await enqueueOfflineItem({
          actionType: "cost_snapshot",
          endpoint: "/api/costing/snapshots",
          payload: {
            ...(effectiveSnapshotOrderId ? { orderId: effectiveSnapshotOrderId } : {}),
            ...snapshot,
            breakdown: result,
          },
        });
        setSnapshots((prev) => [snapshot, ...prev]);
        setStatusMessage(extra.costingSavedOfflineMsg(nextVersion));
        return;
      }

      await apiClient.saveCostingSnapshot(
        {
          ...(effectiveSnapshotOrderId ? { orderId: effectiveSnapshotOrderId } : {}),
          ...snapshot,
          breakdown: result,
        },
        { role, locale }
      );
      if (selectedOrderId) {
        const effHours =
          form.labourMode === "hourly"
            ? Math.max(0.5, Number(form.labourHours) || 0)
            : Math.max(0.25, Number(form.estimatedPersonDays) || 1) * 8;
        const effHourlyRate =
          form.labourMode === "hourly"
            ? Math.max(0, Number(form.hourlyRate) || 0)
            : Number((result.totalLabourCost / effHours).toFixed(2));
        await apiClient.saveCosting(
          {
            order_id: selectedOrderId,
            order_quantity: Math.max(1, Math.round(form.orderQuantity)),
            material_cost: result.totalMaterialCost,
            labour_hours: effHours,
            hourly_rate: effHourlyRate,
            overhead_cost: Number(
              (
                Math.max(
                  0,
                  result.otherOrderExpenses -
                    result.leaderCoordinationFee -
                    result.qcInspectionFee
                ) + result.wastageBufferCost
              ).toFixed(2)
            ),
            leader_coordination_fee: result.leaderCoordinationFee,
            qc_inspection_fee: result.qcInspectionFee,
            markup_percent: result.recommendedMarkupPct,
            buyer_offer: form.buyerOffer,
            labour_total_override: result.totalLabourCost,
          },
          { role, locale }
        );
        await apiClient
          .saveOrderCostEstimate(
            selectedOrderId,
            {
              orderQuantity: form.orderQuantity,
              materials: form.materials.map((m) => ({
                name: m.name,
                quantity: m.quantity,
                rate: m.rate,
                unit: m.unit,
              })),
              ...(form.labourMode === "fixed"
                ? { labourTotal: form.labourTotal }
                : form.labourMode === "piece"
                ? { pieceRate: form.pieceRate }
                : { labourTotal: result.totalLabourCost }),
              packagingCost: form.packagingCost,
              transportCost: form.transportCost,
              utilitiesCost: form.utilitiesCost,
              sharedOverheadCost: form.sharedOverheadCost,
              expectedWastagePct: form.expectedWastagePct,
              pricingMode: form.pricingMode,
              targetPct: form.targetPct,
              buyerOffer: form.buyerOffer,
              estimatedPersonDays: form.estimatedPersonDays,
              skillLevel: form.skillLevel,
            },
            { role, locale }
          )
          .catch(() => null);
        const refreshedOrders = await apiClient
          .listOrders({ role, locale })
          .catch(() => null);
        if (refreshedOrders && refreshedOrders.length > 0) {
          setOrders(refreshedOrders);
        }
      }
      setSnapshots((prev) => [snapshot, ...prev]);
      setStatusMessage(extra.costingSavedMsg(nextVersion, formatInr(result.totalCost)));
    } catch (err) {
      setErrorMessage(
        err instanceof Error && err.message ? err.message : extra.costingSaveError
      );
    } finally {
      setSavingSnapshot(false);
    }
  };

  const handleCreateProposal = async () => {
    if (creatingProposal) return;
    if (!form.orderName.trim() || form.orderQuantity < 1) {
      setErrorMessage(
        locale === "mr"
          ? "कृपया ऑर्डरचे नाव आणि किमान १ प्रमाण भरा."
          : locale === "hi"
          ? "कृपया ऑर्डर का नाम और कम से कम 1 मात्रा दर्ज करें।"
          : locale === "kn"
          ? "ಪ್ರಸ್ತಾವನೆ ರಚಿಸುವ ಮೊದಲು ದಯವಿಟ್ಟು ಆರ್ಡರ್ ಹೆಸರು ಮತ್ತು ಕನಿಷ್ಠ 1 ಪ್ರಮಾಣವನ್ನು ನಮೂದಿಸಿ."
          : "Please enter an order title and quantity of at least 1 before creating a proposal."
      );
      return;
    }
    setCreatingProposal(true);
    setErrorMessage(null);
    setStatusMessage(null);
    const matchedOrder = orders.find((o) => o.id === selectedOrderId);
    const warnings = [
      result.buyerOfferAnalysis?.status === "below_cost"
        ? "Buyer offer is below total order cost."
        : result.buyerOfferAnalysis?.status === "below_target"
        ? "Buyer offer is below target profit margin."
        : null,
      effectiveWageFloorCheck?.isBelowFloor
        ? `Effective daily wage ₹${formatInr(effectiveWageFloorCheck.effectiveDailyWage)} is below floor.`
        : null,
    ].filter((w): w is string => Boolean(w));

    const laborRatePerUnit = (
      result.totalLabourCost / Math.max(1, form.orderQuantity)
    ).toFixed(2);
    const payload = {
      ...(selectedOrderId ? { orderId: selectedOrderId } : {}),
      type: "pricing_quote" as const,
      orderName: form.orderName,
      categoryLabel: matchedOrder?.categoryLabel ?? "SHG Order",
      orderQuantity: form.orderQuantity,
      unitLabel: matchedOrder?.items[0]?.unit.label ?? "units",
      totalCost: result.totalCost.toFixed(2),
      recommendedPrice: result.recommendedPrice.toFixed(2),
      buyerOffer: form.buyerOffer !== null ? form.buyerOffer.toFixed(2) : null,
      laborRatePerUnit,
      warnings,
    };

    try {
      const offline = simulatedOffline || (typeof navigator !== "undefined" && !navigator.onLine);
      if (offline) {
        await enqueueOfflineItem({
          actionType: "cost_snapshot",
          endpoint: "/api/proposals",
          payload,
        });
        setStatusMessage(extra.proposalSavedOfflineMsg);
        return;
      }

      const created = await apiClient.createProposal(payload, { role, locale });
      setStatusMessage(
        extra.proposalCreatedMsg(created.orderName, formatInr(result.recommendedPrice))
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error && err.message ? err.message : extra.costingProposalError
      );
    } finally {
      setCreatingProposal(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-secondary text-primary">
            <Calculator className="size-6" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              {copy.title}
            </h1>
            <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{copy.subtitle}</p>
          </div>
        </div>

        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap">
          {!isNewShg && (
            <Button
              type="button"
              variant="outline"
              size="lg"
              className="min-h-11 h-auto w-full rounded-xl py-2 whitespace-normal text-center sm:w-auto"
              onClick={() => {
                updateForm(GOLDEN_COST_PRESET);
                setWorkerPayments([]);
                setWageFloorMode("preset");
                setCustomDailyFloorRate(0);
                const preferredId = findPreferredGoldenOrderId(orders);
                if (preferredId) setSelectedOrderId(preferredId);
              }}
              data-testid="load-golden-preset-btn"
            >
              {copy.loadGolden}
            </Button>
          )}
          <Button
            type="button"
            variant="ghost"
            size="lg"
            className="min-h-11 h-auto w-full rounded-xl py-2 whitespace-normal text-center sm:w-auto"
            onClick={() => {
              updateForm(EMPTY_PRESET);
              setWorkerPayments([]);
              setWageFloorMode("preset");
              setCustomDailyFloorRate(0);
              if (!isNewShg) {
                const preferredId = findPreferredGoldenOrderId(orders);
                if (preferredId) setSelectedOrderId(preferredId);
              }
            }}
          >
            <RotateCcw className="size-4" />
            {copy.resetBlank}
          </Button>
        </div>
      </div>

      <OfflineQueueBanner
        simulatedOffline={simulatedOffline}
        onToggleSimulatedOffline={setSimulatedOffline}
      />

      {(loadError || errorMessage) && (
        <div
          role="alert"
          data-testid="costing-error-banner"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-destructive/40 bg-surface-ivory p-4 text-sm text-destructive"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="size-4 shrink-0" />
            <span>{errorMessage ?? loadError}</span>
          </div>
          {loadError && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setLoadError(null);
                setReloadNonce((n) => n + 1);
              }}
              className="min-h-11 rounded-full sm:min-h-8"
            >
              {extra.retryLabel}
            </Button>
          )}
        </div>
      )}

      {statusMessage && (
        <div
          data-testid="costing-status-banner"
          className="flex items-center gap-2 rounded-xl border border-[#BDD3B9] bg-[#E6EFE4] px-4 py-3 text-sm font-medium text-[#244D32]"
        >
          <CheckCircle2 className="size-4 shrink-0" />
          <span>{statusMessage}</span>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Cost Inputs */}
        <div className="min-w-0 space-y-5 lg:col-span-7">
          {/* Order Details */}
          <Card className="border-border bg-card shadow-xs">
            <CardHeader>
              <CardTitle>{copy.orderDetails}</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {orders.length > 0 && (
                <div className="sm:col-span-2 lg:col-span-3">
                  <label className="text-xs font-semibold text-muted-foreground" htmlFor="costing-order-select">
                    {extra.linkedOrderLabel}
                  </label>
                  <select
                    id="costing-order-select"
                    value={selectedOrderId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setSelectedOrderId(nextId);
                      const ord = orders.find((o) => o.id === nextId);
                      if (ord) {
                        const qty = ord.items.reduce((s, it) => s + it.quantity, 0) || form.orderQuantity;
                        updateForm((p) => ({
                          ...p,
                          orderName: ord.title,
                          orderQuantity: qty,
                        }));
                      }
                    }}
                    className="mt-1.5 h-11 w-full rounded-xl border border-input bg-background px-3 text-sm"
                  >
                    {orders.map((ord) => (
                      <option key={ord.id} value={ord.id}>
                        {ord.code} — {ord.title}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div className="sm:col-span-2">
                <label className="text-xs font-semibold text-muted-foreground" htmlFor="order-name">
                  {copy.orderName}
                </label>
                <input
                  id="order-name"
                  type="text"
                  placeholder={copy.orderName}
                  value={form.orderName}
                  onChange={(e) => updateForm((p) => ({ ...p, orderName: e.target.value }))}
                  className="mt-1.5 h-11 w-full rounded-xl border border-input bg-background px-3 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-muted-foreground" htmlFor="order-qty">
                  {copy.orderQty}
                </label>
                <input
                  id="order-qty"
                  type="number"
                  min={0}
                  value={form.orderQuantity}
                  onChange={(e) =>
                    updateForm((p) => ({
                      ...p,
                      orderQuantity: Math.max(0, Number(e.target.value) || 0),
                    }))
                  }
                  className="mt-1.5 h-11 w-full rounded-xl border border-input bg-background px-3 text-sm font-mono"
                />
              </div>
            </CardContent>
          </Card>

          {/* Raw Materials */}
          <Card className="border-border bg-card shadow-xs">
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle>{copy.materialsTitle}</CardTitle>
                <CardDescription>
                  {extra.materialTotalPrefix}: ₹{formatInr(result.totalMaterialCost)}
                </CardDescription>
              </div>
              <Button type="button" variant="outline" size="sm" className="min-h-11 rounded-xl sm:h-9 sm:min-h-0" onClick={addMaterial}>
                <Plus className="size-4" />
                {copy.addMaterial}
              </Button>
            </CardHeader>
            <CardContent className="space-y-3">
              {form.materials.map((item) => (
                <div
                  key={item.id}
                  className="grid items-end gap-2 rounded-xl border border-border bg-muted/30 p-3 sm:grid-cols-12"
                >
                  <div className="sm:col-span-5">
                    <label className="text-[11px] font-medium text-muted-foreground">
                      {extra.itemLabel}
                    </label>
                    <input
                      type="text"
                      placeholder={extra.itemLabel}
                      value={item.name}
                      onChange={(e) => updateMaterial(item.id, { name: e.target.value })}
                      className="mt-1 h-11 w-full rounded-lg border border-input bg-background px-2.5 text-sm sm:h-10"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="text-[11px] font-medium text-muted-foreground">
                      {extra.qtyLabel}
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="0.5"
                      value={item.quantity}
                      onChange={(e) =>
                        updateMaterial(item.id, { quantity: Number(e.target.value) || 0 })
                      }
                      className="mt-1 h-11 w-full rounded-lg border border-input bg-background px-2.5 text-sm font-mono sm:h-10"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="text-[11px] font-medium text-muted-foreground">
                      {extra.unitLabel}
                    </label>
                    <input
                      type="text"
                      placeholder={extra.unitLabel}
                      value={item.unit}
                      onChange={(e) => updateMaterial(item.id, { unit: e.target.value })}
                      className="mt-1 h-11 w-full rounded-lg border border-input bg-background px-2.5 text-sm sm:h-10"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="text-[11px] font-medium text-muted-foreground">
                      {extra.rateLabel}
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="0.5"
                      value={item.rate}
                      onChange={(e) =>
                        updateMaterial(item.id, { rate: Number(e.target.value) || 0 })
                      }
                      className="mt-1 h-11 w-full rounded-lg border border-input bg-background px-2.5 text-sm font-mono sm:h-10"
                    />
                  </div>
                  <div className="flex justify-end sm:col-span-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-11 sm:size-8"
                      aria-label={`${extra.removeAriaPrefix} ${item.name}`}
                      onClick={() => removeMaterial(item.id)}
                      disabled={form.materials.length <= 1}
                    >
                      <Trash2 className="size-4 text-muted-foreground" />
                    </Button>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>

          {/* Labour & Wage Floor */}
          <Card className="border-border bg-card shadow-xs">
            <CardHeader>
              <CardTitle>{copy.labourTitle}</CardTitle>
              <CardDescription>
                {wageFloorMode === "custom"
                  ? payUiCopy.customFloorSubtitle(formatInr(customDailyFloorRate))
                  : extra.wageScheduleNote(
                      WAGE_NOTIFICATION_ID,
                      WAGE_FLOOR_SCHEDULE[form.skillLevel]
                    )}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-2">
                  {(["fixed", "piece", "hourly"] as LabourMode[]).map((mode) => (
                    <Button
                      key={mode}
                      type="button"
                      variant={form.labourMode === mode ? "default" : "outline"}
                      size="sm"
                      disabled={workerPayments.length > 0 && mode !== "fixed"}
                      className="min-h-11 h-auto rounded-xl whitespace-normal sm:h-9 sm:min-h-0"
                      onClick={() => updateForm((p) => ({ ...p, labourMode: mode }))}
                    >
                      {mode === "fixed"
                        ? extra.labourModeFixed
                        : mode === "piece"
                        ? extra.labourModePiece
                        : extra.labourModeHourly}
                    </Button>
                  ))}
                </div>
                {workerPayments.length > 0 && (
                  <Badge variant="outline" className="text-[11px]">
                    {payUiCopy.autoSyncedBadge}
                  </Badge>
                )}
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {form.labourMode === "fixed" && (
                  <div>
                    <label className="text-xs font-semibold text-muted-foreground" htmlFor="labour-total">
                      {extra.labourTotalInput}
                    </label>
                    <input
                      id="labour-total"
                      type="number"
                      min={0}
                      readOnly={workerPayments.length > 0}
                      value={form.labourTotal}
                      onChange={(e) =>
                        updateForm((p) => ({ ...p, labourTotal: Number(e.target.value) || 0 }))
                      }
                      className="mt-1.5 h-11 w-full rounded-xl border border-input bg-background px-3 text-sm font-mono read-only:bg-muted/40"
                    />
                  </div>
                )}

                {form.labourMode === "piece" && (
                  <div>
                    <label className="text-xs font-semibold text-muted-foreground" htmlFor="piece-rate">
                      {extra.pieceRateInput}
                    </label>
                    <input
                      id="piece-rate"
                      type="number"
                      min={0}
                      value={form.pieceRate}
                      onChange={(e) =>
                        updateForm((p) => ({ ...p, pieceRate: Number(e.target.value) || 0 }))
                      }
                      className="mt-1.5 h-11 w-full rounded-xl border border-input bg-background px-3 text-sm font-mono"
                    />
                  </div>
                )}

                {form.labourMode === "hourly" && (
                  <>
                    <div>
                      <label className="text-xs font-semibold text-muted-foreground" htmlFor="labour-hours">
                        {extra.totalHoursInput}
                      </label>
                      <input
                        id="labour-hours"
                        type="number"
                        min={0}
                        value={form.labourHours}
                        onChange={(e) =>
                          updateForm((p) => ({ ...p, labourHours: Number(e.target.value) || 0 }))
                        }
                        className="mt-1.5 h-11 w-full rounded-xl border border-input bg-background px-3 text-sm font-mono"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-muted-foreground" htmlFor="hourly-rate">
                        {extra.hourlyRateInput}
                      </label>
                      <input
                        id="hourly-rate"
                        type="number"
                        min={0}
                        value={form.hourlyRate}
                        onChange={(e) =>
                          updateForm((p) => ({ ...p, hourlyRate: Number(e.target.value) || 0 }))
                        }
                        className="mt-1.5 h-11 w-full rounded-xl border border-input bg-background px-3 text-sm font-mono"
                      />
                    </div>
                  </>
                )}

                <div>
                  <label className="text-xs font-semibold text-muted-foreground" htmlFor="person-days">
                    {copy.personDays}
                  </label>
                  <input
                    id="person-days"
                    type="number"
                    min={0}
                    step="0.5"
                    readOnly={workerPayments.length > 0}
                    value={form.estimatedPersonDays}
                    onChange={(e) =>
                      updateForm((p) => ({
                        ...p,
                        estimatedPersonDays: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    className="mt-1.5 h-11 w-full rounded-xl border border-input bg-background px-3 text-sm font-mono read-only:bg-muted/40"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-semibold text-muted-foreground" htmlFor="skill-level">
                      {copy.skillLevel}
                    </label>
                    {wageFloorMode !== "custom" && (
                      <button
                        type="button"
                        data-testid="edit-wage-floor-btn"
                        onClick={() => {
                          setCustomDailyFloorRate((prev) =>
                            prev > 0 ? prev : WAGE_FLOOR_SCHEDULE[form.skillLevel]
                          );
                          setWageFloorMode("custom");
                        }}
                        className="cursor-pointer text-[11px] font-semibold text-accent-terracotta underline underline-offset-2 hover:text-ink-plum"
                      >
                        {payUiCopy.editFloorBtn}
                      </button>
                    )}
                  </div>
                  <select
                    id="skill-level"
                    value={wageFloorMode === "custom" ? "custom" : form.skillLevel}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === "custom") {
                        setCustomDailyFloorRate((prev) =>
                          prev > 0 ? prev : WAGE_FLOOR_SCHEDULE[form.skillLevel]
                        );
                        setWageFloorMode("custom");
                      } else {
                        setWageFloorMode("preset");
                        updateForm((p) => ({ ...p, skillLevel: val as SkillLevel }));
                      }
                    }}
                    className="mt-1.5 h-11 w-full rounded-xl border border-input bg-background px-3 text-sm"
                  >
                    <option value="unskilled">{extra.skillUnskilled}</option>
                    <option value="semi_skilled">{extra.skillSemiSkilled}</option>
                    <option value="skilled">{extra.skillSkilled}</option>
                    <option value="custom">{payUiCopy.skillCustomOption}</option>
                  </select>
                  <p className="mt-1 text-[11px] leading-snug text-muted-foreground">
                    {payUiCopy.wageFloorConfigurableNote}
                  </p>
                </div>

                {wageFloorMode === "custom" && (
                  <div>
                    <label
                      className="text-xs font-semibold text-muted-foreground"
                      htmlFor="custom-daily-rate"
                    >
                      {payUiCopy.customDailyRateLabel}
                    </label>
                    <div className="mt-1.5 flex items-center gap-2">
                      <input
                        id="custom-daily-rate"
                        data-testid="custom-daily-rate-input"
                        type="number"
                        min={0}
                        value={customDailyFloorRate}
                        onChange={(e) =>
                          setCustomDailyFloorRate(Math.max(0, Number(e.target.value) || 0))
                        }
                        className="h-11 w-full rounded-xl border border-input bg-background px-3 text-sm font-mono"
                      />
                      {workerPayments.length === 0 &&
                        customDailyFloorRate > 0 &&
                        form.estimatedPersonDays > 0 && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-11 shrink-0 rounded-xl px-3 text-xs"
                            onClick={() =>
                              updateForm((p) => ({
                                ...p,
                                labourMode: "fixed",
                                labourTotal: Number(
                                  (customDailyFloorRate * p.estimatedPersonDays).toFixed(2)
                                ),
                              }))
                            }
                          >
                            {payUiCopy.applyRateToLabour}
                          </Button>
                        )}
                    </div>
                  </div>
                )}
              </div>

              <Separator />

              <div data-testid="team-payments-section" className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-foreground">
                      {payUiCopy.teamPaymentsTitle}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {payUiCopy.teamPaymentsHint}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    data-testid="add-payment-row-btn"
                    className="min-h-11 rounded-xl sm:h-9 sm:min-h-0"
                    onClick={addWorkerPayment}
                  >
                    <Plus className="size-4" />
                    {payUiCopy.addPaymentBtn}
                  </Button>
                </div>

                {workerPayments.length > 0 && (
                  <div className="space-y-2.5">
                    {workerPayments.map((row) => {
                      const rowPay =
                        Math.max(0, Number(row.daysOrUnits) || 0) *
                        Math.max(0, Number(row.dailyRate) || 0);
                      return (
                        <div
                          key={row.id}
                          className="grid items-end gap-2 rounded-xl border border-border bg-muted/30 p-3 sm:grid-cols-12"
                        >
                          <div className="sm:col-span-4">
                            <label className="text-[11px] font-medium text-muted-foreground">
                              {payUiCopy.personRoleLabel}
                            </label>
                            <input
                              type="text"
                              placeholder={payUiCopy.personRolePlaceholder}
                              value={row.name}
                              onChange={(e) =>
                                updateWorkerPayment(row.id, { name: e.target.value })
                              }
                              className="mt-1 h-11 w-full rounded-lg border border-input bg-background px-2.5 text-sm sm:h-10"
                            />
                          </div>
                          <div className="sm:col-span-2">
                            <label className="text-[11px] font-medium text-muted-foreground">
                              {payUiCopy.daysQtyLabel}
                            </label>
                            <input
                              type="number"
                              min={0}
                              step="0.5"
                              value={row.daysOrUnits}
                              onChange={(e) =>
                                updateWorkerPayment(row.id, {
                                  daysOrUnits: Math.max(0, Number(e.target.value) || 0),
                                })
                              }
                              className="mt-1 h-11 w-full rounded-lg border border-input bg-background px-2.5 text-sm font-mono sm:h-10"
                            />
                          </div>
                          <div className="sm:col-span-3">
                            <label className="text-[11px] font-medium text-muted-foreground">
                              {payUiCopy.dailyRateLabel}
                            </label>
                            <input
                              type="number"
                              min={0}
                              step="1"
                              value={row.dailyRate}
                              onChange={(e) =>
                                updateWorkerPayment(row.id, {
                                  dailyRate: Math.max(0, Number(e.target.value) || 0),
                                })
                              }
                              className="mt-1 h-11 w-full rounded-lg border border-input bg-background px-2.5 text-sm font-mono sm:h-10"
                            />
                          </div>
                          <div className="sm:col-span-2">
                            <p className="text-[11px] font-medium text-muted-foreground">
                              {payUiCopy.rowTotalLabel}
                            </p>
                            <p className="mt-1 flex h-11 items-center font-mono text-sm font-semibold text-foreground sm:h-10">
                              ₹{formatInr(rowPay)}
                            </p>
                          </div>
                          <div className="flex justify-end sm:col-span-1">
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="size-11 sm:size-8"
                              aria-label={`${extra.removeAriaPrefix} ${row.name || payUiCopy.personRoleLabel}`}
                              onClick={() => removeWorkerPayment(row.id)}
                            >
                              <Trash2 className="size-4 text-muted-foreground" />
                            </Button>
                          </div>
                        </div>
                      );
                    })}
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/70 bg-muted/20 px-3 py-2 text-xs">
                      <span className="font-medium text-muted-foreground">
                        {extra.labourRow} ({workerPayments.length})
                      </span>
                      <span className="font-mono font-semibold text-foreground">
                        ₹{formatInr(teamPaymentsTotal)}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Expenses & Pricing */}
          <Card className="border-border bg-card shadow-xs">
            <CardHeader>
              <CardTitle>{copy.expensesTitle}</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label className="text-xs font-semibold text-muted-foreground" htmlFor="packaging-cost">
                  {copy.packaging}
                </label>
                <input
                  id="packaging-cost"
                  type="number"
                  min={0}
                  value={form.packagingCost}
                  onChange={(e) =>
                    updateForm((p) => ({ ...p, packagingCost: Number(e.target.value) || 0 }))
                  }
                  className="mt-1.5 h-11 w-full rounded-xl border border-input bg-background px-3 text-sm font-mono"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-muted-foreground" htmlFor="transport-cost">
                  {copy.transport}
                </label>
                <input
                  id="transport-cost"
                  type="number"
                  min={0}
                  value={form.transportCost}
                  onChange={(e) =>
                    updateForm((p) => ({ ...p, transportCost: Number(e.target.value) || 0 }))
                  }
                  className="mt-1.5 h-11 w-full rounded-xl border border-input bg-background px-3 text-sm font-mono"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-muted-foreground" htmlFor="overhead-cost">
                  {copy.overhead}
                </label>
                <input
                  id="overhead-cost"
                  type="number"
                  min={0}
                  value={form.sharedOverheadCost}
                  onChange={(e) =>
                    updateForm((p) => ({ ...p, sharedOverheadCost: Number(e.target.value) || 0 }))
                  }
                  className="mt-1.5 h-11 w-full rounded-xl border border-input bg-background px-3 text-sm font-mono"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-muted-foreground" htmlFor="utilities-cost">
                  {copy.utilities}
                </label>
                <input
                  id="utilities-cost"
                  type="number"
                  min={0}
                  value={form.utilitiesCost}
                  onChange={(e) =>
                    updateForm((p) => ({ ...p, utilitiesCost: Number(e.target.value) || 0 }))
                  }
                  className="mt-1.5 h-11 w-full rounded-xl border border-input bg-background px-3 text-sm font-mono"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-muted-foreground" htmlFor="wastage-pct">
                  {copy.wastagePct}
                </label>
                <input
                  id="wastage-pct"
                  type="number"
                  min={0}
                  max={50}
                  value={form.expectedWastagePct}
                  onChange={(e) =>
                    updateForm((p) => ({ ...p, expectedWastagePct: Number(e.target.value) || 0 }))
                  }
                  className="mt-1.5 h-11 w-full rounded-xl border border-input bg-background px-3 text-sm font-mono"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-muted-foreground" htmlFor="leader-coord-fee">
                  {extra.leaderFeeLabel}
                </label>
                <input
                  id="leader-coord-fee"
                  data-testid="leader-coordination-fee-input"
                  type="number"
                  min={0}
                  value={form.leaderCoordinationFee ?? 0}
                  onChange={(e) =>
                    updateForm((p) => ({
                      ...p,
                      leaderCoordinationFee: Math.max(0, Number(e.target.value) || 0),
                    }))
                  }
                  className="mt-1.5 h-11 w-full rounded-xl border border-input bg-background px-3 text-sm font-mono"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-muted-foreground" htmlFor="qc-inspection-fee">
                  {extra.qcFeeLabel}
                </label>
                <input
                  id="qc-inspection-fee"
                  data-testid="qc-inspection-fee-input"
                  type="number"
                  min={0}
                  value={form.qcInspectionFee ?? 0}
                  onChange={(e) =>
                    updateForm((p) => ({
                      ...p,
                      qcInspectionFee: Math.max(0, Number(e.target.value) || 0),
                    }))
                  }
                  className="mt-1.5 h-11 w-full rounded-xl border border-input bg-background px-3 text-sm font-mono"
                />
              </div>
              <p className="text-[11px] text-muted-foreground sm:col-span-2 lg:col-span-3">
                {extra.operationalFeesHint}
              </p>
            </CardContent>
          </Card>

          <Card className="border-border bg-card shadow-xs">
            <CardHeader>
              <CardTitle>{copy.pricingTitle}</CardTitle>
              <CardDescription>{extra.pricingSubtitle}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap gap-2">
                {(["markup", "margin"] as PricingMode[]).map((mode) => (
                  <Button
                    key={mode}
                    type="button"
                    variant={form.pricingMode === mode ? "default" : "outline"}
                    size="sm"
                    className="min-h-11 h-auto rounded-xl whitespace-normal sm:h-9 sm:min-h-0"
                    onClick={() => updateForm((p) => ({ ...p, pricingMode: mode }))}
                  >
                    {mode === "markup" ? copy.markupLabel : copy.marginLabel}
                  </Button>
                ))}
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="text-xs font-semibold text-muted-foreground" htmlFor="target-pct">
                    {extra.targetPctLabel(form.pricingMode === "markup")}
                  </label>
                  <input
                    id="target-pct"
                    type="number"
                    min={0}
                    max={95}
                    value={form.targetPct}
                    onChange={(e) =>
                      updateForm((p) => ({ ...p, targetPct: Number(e.target.value) || 0 }))
                    }
                    className="mt-1.5 h-11 w-full rounded-xl border border-input bg-background px-3 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-muted-foreground" htmlFor="buyer-offer">
                    {copy.buyerOffer}
                  </label>
                  <input
                    id="buyer-offer"
                    type="number"
                    min={0}
                    placeholder={extra.buyerOfferPlaceholder}
                    value={form.buyerOffer ?? ""}
                    onChange={(e) =>
                      updateForm((p) => ({
                        ...p,
                        buyerOffer: e.target.value === "" ? null : Number(e.target.value),
                      }))
                    }
                    className="mt-1.5 h-11 w-full rounded-xl border border-input bg-background px-3 text-sm font-mono"
                  />
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Right: Deterministic Outputs, Warnings & Snapshots */}
        <div className="min-w-0 space-y-5 lg:col-span-5">
          <Card className="border-border bg-gradient-to-br from-[#FFFDF9] to-[#F7ECDD] shadow-xs">
            <CardHeader>
              <CardTitle>{copy.summaryTitle}</CardTitle>
              <CardDescription>{extra.summarySubtitle}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="min-w-0 rounded-xl border border-border bg-card p-3.5">
                  <p className="text-xs text-muted-foreground">{copy.totalCost}</p>
                  <p
                    data-testid="total-cost-value"
                    className="mt-1 font-mono text-xl font-bold break-words text-foreground"
                  >
                    ₹{formatInr(result.totalCost)}
                  </p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    ₹{formatInr(result.costPerUnit)} {extra.perUnitSuffix}
                  </p>
                </div>

                <div className="min-w-0 rounded-xl border border-border bg-card p-3.5">
                  <p className="text-xs text-muted-foreground">{copy.recommendedPrice}</p>
                  <p
                    data-testid="recommended-price-value"
                    className="mt-1 font-mono text-xl font-bold break-words text-primary"
                  >
                    ₹{formatInr(result.recommendedPrice)}
                  </p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    ₹{formatInr(result.pricePerUnit)} {extra.perUnitSuffix}
                  </p>
                </div>
              </div>

              <div className="space-y-2 rounded-xl border border-border bg-card p-3.5 text-sm">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="text-muted-foreground">{extra.materialsRow}</span>
                  <span className="shrink-0 font-mono font-medium tabular-nums">₹{formatInr(result.totalMaterialCost)}</span>
                </div>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="text-muted-foreground">{extra.labourRow}</span>
                  <span className="shrink-0 font-mono font-medium tabular-nums">₹{formatInr(result.totalLabourCost)}</span>
                </div>
                <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
                  <span className="text-muted-foreground">{extra.pieceRateRow}</span>
                  <span data-testid="derived-piece-rate-value" className="shrink-0 font-mono font-semibold text-primary tabular-nums">
                    ₹{formatInr(result.pieceRate)} {extra.perUnitSuffix}
                  </span>
                </div>
                <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
                  <span className="text-muted-foreground">{extra.materialPerUnitRow}</span>
                  <span data-testid="derived-material-per-unit-value" className="shrink-0 font-mono font-medium tabular-nums">
                    ₹{formatInr(result.materialCostPerUnit)} {extra.perUnitSuffix}
                  </span>
                </div>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="text-muted-foreground">{extra.expensesRow}</span>
                  <span className="shrink-0 font-mono font-medium tabular-nums">
                    ₹
                    {formatInr(
                      Math.max(
                        0,
                        result.otherOrderExpenses -
                          result.leaderCoordinationFee -
                          result.qcInspectionFee
                      )
                    )}
                  </span>
                </div>
                <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
                  <span className="text-muted-foreground">{extra.leaderFeeLabel}</span>
                  <span data-testid="leader-fee-summary-value" className="shrink-0 font-mono font-medium tabular-nums">
                    ₹{formatInr(result.leaderCoordinationFee)}
                  </span>
                </div>
                <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
                  <span className="text-muted-foreground">{extra.qcFeeLabel}</span>
                  <span data-testid="qc-fee-summary-value" className="shrink-0 font-mono font-medium tabular-nums">
                    ₹{formatInr(result.qcInspectionFee)}
                  </span>
                </div>
                {result.wastageBufferCost > 0 && (
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="text-muted-foreground">{extra.wastageRow}</span>
                    <span className="shrink-0 font-mono font-medium tabular-nums">₹{formatInr(result.wastageBufferCost)}</span>
                  </div>
                )}
                <Separator />
                <div className="flex flex-wrap items-baseline justify-between gap-2 font-semibold">
                  <span>{copy.expectedProfit}</span>
                  <span data-testid="expected-profit-value" className="shrink-0 font-mono text-[#244D32] tabular-nums">
                    ₹{formatInr(result.expectedProfit)}
                  </span>
                </div>
                <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs text-muted-foreground">
                  <span>{extra.markupVsMarginLabel}</span>
                  <span className="shrink-0 font-mono tabular-nums">
                    {result.recommendedMarkupPct.toFixed(2)}% {extra.markupSuffix} ·{" "}
                    {result.recommendedMarginPct.toFixed(2)}% {extra.marginSuffix}
                  </span>
                </div>
              </div>

              {/* Buyer Offer Alert */}
              {result.buyerOfferAnalysis && (
                <div
                  data-testid="buyer-offer-alert"
                  className={
                    result.buyerOfferAnalysis.status === "below_cost"
                      ? "rounded-xl border border-[#E5A9A6] bg-[#FDECEC] p-3.5 text-sm text-[#8E1E1B]"
                      : result.buyerOfferAnalysis.status === "below_target"
                      ? "rounded-xl border border-[#E2C98A] bg-[#FBF2DB] p-3.5 text-sm text-[#7D510D]"
                      : "rounded-xl border border-[#BDD3B9] bg-[#E6EFE4] p-3.5 text-sm text-[#244D32]"
                  }
                >
                  <div className="flex items-start gap-2.5">
                    {result.buyerOfferAnalysis.status === "above_target" ? (
                      <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
                    ) : (
                      <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                    )}
                    <div className="space-y-1">
                      <p className="font-semibold">
                        {extra.buyerOfferHeading(
                          formatInr(result.buyerOfferAnalysis.buyerOffer),
                          formatInr(result.buyerOfferAnalysis.buyerOfferPerUnit)
                        )}
                      </p>
                      <p className="text-xs leading-relaxed">
                        {result.buyerOfferAnalysis.status === "below_cost"
                          ? extra.buyerBelowCost(
                              formatInr(Math.abs(result.buyerOfferAnalysis.expectedProfit))
                            )
                          : result.buyerOfferAnalysis.status === "below_target"
                          ? extra.buyerBelowTarget(
                              formatInr(result.buyerOfferAnalysis.expectedProfit),
                              result.buyerOfferAnalysis.actualMarginPct.toFixed(2),
                              result.recommendedMarginPct.toFixed(2)
                            )
                          : extra.buyerHealthy(
                              formatInr(result.buyerOfferAnalysis.expectedProfit),
                              result.buyerOfferAnalysis.actualMarginPct.toFixed(2)
                            )}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* Minimum-Wage Floor Guardrail */}
              {effectiveWageFloorCheck && (
                <div
                  data-testid="wage-floor-card"
                  className={
                    effectiveWageFloorCheck.isBelowFloor
                      ? "rounded-xl border border-[#E5A9A6] bg-[#FDECEC] p-3.5 text-sm text-[#8E1E1B]"
                      : "rounded-xl border border-[#BDD3B9] bg-[#E6EFE4] p-3.5 text-sm text-[#244D32]"
                  }
                >
                  <div className="flex items-start gap-2.5">
                    <ShieldAlert className="mt-0.5 size-4 shrink-0" />
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold">{copy.wageFloorTitle}</span>
                        <Badge variant="outline" className="text-[10px]">
                          {effectiveWageFloorCheck.notificationId}
                        </Badge>
                      </div>
                      <p className="text-xs leading-relaxed">
                        {extra.wageFloorLine(
                          formatInr(effectiveWageFloorCheck.effectiveDailyWage),
                          formatInr(effectiveWageFloorCheck.effectiveHourlyWage),
                          formatInr(effectiveWageFloorCheck.floorDailyWage),
                          effectiveWageFloorCheck.isBelowFloor
                            ? formatInr(effectiveWageFloorCheck.totalShortfall)
                            : null
                        )}
                      </p>
                      <p className="text-[11px] opacity-85">
                        {payUiCopy.wageFloorConfigurableNote}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              <div className="grid gap-2 sm:grid-cols-2">
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  disabled={savingSnapshot || creatingProposal}
                  className="min-h-11 h-auto rounded-xl py-2 whitespace-normal text-center"
                  onClick={() => void handleSaveSnapshot()}
                  data-testid="save-snapshot-btn"
                >
                  <Save className="size-4 shrink-0" />
                  {savingSnapshot ? extra.savingLabel : copy.saveSnapshot}
                </Button>
                <Button
                  type="button"
                  size="lg"
                  disabled={savingSnapshot || creatingProposal}
                  className="min-h-11 h-auto rounded-xl py-2 whitespace-normal text-center"
                  onClick={() => void handleCreateProposal()}
                  data-testid="send-pricing-proposal-btn"
                >
                  <Send className="size-4 shrink-0" />
                  {creatingProposal ? extra.sendingLabel : copy.sendProposal}
                </Button>
              </div>

              <Button
                type="button"
                variant="outline"
                size="lg"
                className="min-h-11 h-auto w-full rounded-xl border-border-warm bg-surface-ivory py-2 whitespace-normal text-center text-ink-plum hover:bg-canvas-peach"
                data-testid="share-quote-btn"
                onClick={() =>
                  setActiveSlip({
                    kind: "quote",
                    title: form.orderName,
                    shgName: userProfile?.shg_name || groupName || undefined,
                    defaultUpiId: userProfile?.group_upi_id || undefined,
                    quantitySummary: `${form.orderQuantity} ${extra.slipUnitsSuffix}`,
                    totalAmountInr: `₹${formatInr(result.recommendedPrice)}`,
                    perUnitInr: `₹${formatInr(result.pricePerUnit)}`,
                    lines: [
                      {
                        label: extra.slipLineMaterials,
                        value: `₹${formatInr(result.totalMaterialCost)}`,
                      },
                      {
                        label: extra.slipLineLabour,
                        value: `₹${formatInr(result.totalLabourCost)}`,
                      },
                      {
                        label: extra.slipLineExpenses,
                        value: `₹${formatInr(
                          Math.max(
                            0,
                            result.otherOrderExpenses -
                              result.leaderCoordinationFee -
                              result.qcInspectionFee
                          )
                        )}`,
                      },
                      ...(result.leaderCoordinationFee > 0
                        ? [
                            {
                              label: extra.leaderFeeLabel,
                              value: `₹${formatInr(result.leaderCoordinationFee)}`,
                            },
                          ]
                        : []),
                      ...(result.qcInspectionFee > 0
                        ? [
                            {
                              label: extra.qcFeeLabel,
                              value: `₹${formatInr(result.qcInspectionFee)}`,
                            },
                          ]
                        : []),
                      ...(result.wastageBufferCost > 0
                        ? [
                            {
                              label: extra.slipLineWastage,
                              value: `₹${formatInr(result.wastageBufferCost)}`,
                            },
                          ]
                        : []),
                      {
                        label: extra.slipLineTotalCost,
                        value: `₹${formatInr(result.totalCost)}`,
                      },
                      {
                        label: extra.slipLineMargin(
                          result.recommendedMarginPct.toFixed(1)
                        ),
                        value: `₹${formatInr(result.expectedProfit)}`,
                      },
                    ],
                    footerNote: effectiveWageFloorCheck
                      ? extra.slipWageNote(
                          effectiveWageFloorCheck.notificationId,
                          formatInr(effectiveWageFloorCheck.effectiveDailyWage)
                        )
                      : undefined,
                  })
                }
              >
                <Share2 className="size-4" />
                {extra.shareQuoteBtn}
              </Button>
            </CardContent>
          </Card>

          {/* How This Costing & Piece Rate Is Calculated */}
          <Card
            data-testid="costing-formula-card"
            className="border-border-warm bg-[#FFFDFB] shadow-xs"
          >
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-base text-ink-plum">
                <Calculator className="size-4 shrink-0 text-accent-terracotta" />
                {extra.formulaCard.title}
              </CardTitle>
              <CardDescription className="text-xs text-ink-body">
                {extra.formulaCard.subtitle}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div className="rounded-xl border border-border-warm/80 bg-canvas-peach/30 p-3">
                <p className="font-semibold text-ink-plum">{extra.formulaCard.step1Title}</p>
                <p className="mt-1 font-mono text-xs leading-relaxed break-words text-ink-body sm:text-[11px]">
                  {extra.formulaCard.step1Line({
                    materials: formatInr(result.totalMaterialCost),
                    labour: formatInr(result.totalLabourCost),
                    overhead: formatInr(
                      Math.max(
                        0,
                        result.otherOrderExpenses -
                          result.leaderCoordinationFee -
                          result.qcInspectionFee +
                          result.wastageBufferCost
                      )
                    ),
                    leaderFee: formatInr(result.leaderCoordinationFee),
                    qcFee: formatInr(result.qcInspectionFee),
                    totalCost: formatInr(result.totalCost),
                  })}
                </p>
              </div>

              <div className="rounded-xl border border-border-warm/80 bg-canvas-peach/30 p-3">
                <p className="font-semibold text-ink-plum">{extra.formulaCard.step2Title}</p>
                <p className="mt-1 font-mono text-xs leading-relaxed break-words text-ink-body sm:text-[11px]">
                  {extra.formulaCard.step2Line({
                    totalCost: formatInr(result.totalCost),
                    margin: formatInr(result.expectedProfit),
                    quote: formatInr(result.recommendedPrice),
                    perUnit: formatInr(result.pricePerUnit),
                  })}
                </p>
              </div>

              <div className="rounded-xl border border-[#BDD3B9]/70 bg-[#E6EFE4]/45 p-3">
                <p className="font-semibold text-[#244D32]">{extra.formulaCard.step3Title}</p>
                <p
                  data-testid="formula-piece-rate-line"
                  className="mt-1 font-mono text-xs font-semibold leading-relaxed break-words text-[#244D32] sm:text-[11px]"
                >
                  {extra.formulaCard.step3Line({
                    labour: formatInr(result.totalLabourCost),
                    qty: Math.max(0, Math.round(form.orderQuantity || 0)),
                    pieceRate: formatInr(result.pieceRate),
                  })}
                </p>
                <p className="mt-1 text-[11px] text-ink-body">
                  {extra.formulaCard.step3Note}
                </p>
              </div>
            </CardContent>
          </Card>

          {/* Versioned Snapshots */}
          <Card className="border-border bg-card shadow-xs">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <History className="size-4 text-primary" />
                {copy.snapshotHistory}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {snapshots.length === 0 ? (
                <p className="rounded-xl border border-dashed border-border bg-muted/20 px-3 py-4 text-center text-xs text-muted-foreground">
                  {locale === "mr"
                    ? "अद्याप कोणताही अंदाज जतन केलेला नाही."
                    : locale === "hi"
                    ? "अभी तक कोई अनुमान स्नैपशॉट सहेजा नहीं गया है।"
                    : locale === "kn"
                    ? "ಇನ್ನೂ ಯಾವುದೇ ಅಂದಾಜು ಸ್ನ್ಯಾಪ್‌ಶಾಟ್‌ಗಳನ್ನು ಉಳಿಸಲಾಗಿಲ್ಲ."
                    : "No saved estimate snapshots yet."}
                </p>
              ) : (
                snapshots.map((snap) => (
                  <div
                    key={snap.version}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/30 px-3 py-2.5 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-foreground">
                        v{snap.version} · {snap.orderName}
                      </p>
                      <p className="text-muted-foreground">
                        {snap.createdAt} · {snap.orderQuantity} {extra.slipUnitsSuffix}
                      </p>
                    </div>
                    <div className="shrink-0 text-right font-mono">
                      <p className="font-semibold text-foreground">₹{formatInr(snap.recommendedPrice)}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {extra.snapshotCostPrefix} ₹{formatInr(snap.totalCost)}
                      </p>
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <ShareSlipModal slip={activeSlip} onClose={() => setActiveSlip(null)} />
    </div>
  );
}
