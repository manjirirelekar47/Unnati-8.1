"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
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
import { apiClient } from "@/lib/api";
import type { ShgMemberProfile } from "@/lib/engines";
import { useI18n } from "@/lib/i18n";
import {
  analyzeMultiOrderCapacity,
  SEEDED_CONCURRENT_COMMITMENTS,
} from "@/lib/material-capacity";
import { useRole } from "@/lib/role-context";
import type { MaterialStockItem, Order } from "@/types/api";

interface MaterialAndCapacitySectionProps {
  members: ShgMemberProfile[];
  draftAssignments: Array<{ memberId: string; assignedQty: number }>;
  dueDate: string;
  requiredSkill?: string;
}

export function MaterialAndCapacitySection({
  members,
  draftAssignments,
  dueDate,
  requiredSkill,
}: MaterialAndCapacitySectionProps) {
  const { locale } = useI18n();
  const { role } = useRole();

  const [showConflictsOnly, setShowConflictsOnly] = useState<boolean>(false);
  const [orders, setOrders] = useState<Order[]>([]);
  const [selectedOrderId, setSelectedOrderId] = useState<string>("");
  const [materials, setMaterials] = useState<MaterialStockItem[]>([]);
  const [loadingMaterials, setLoadingMaterials] = useState<boolean>(true);
  const [showAddForm, setShowAddForm] = useState<boolean>(false);

  // Add material form
  const [materialName, setMaterialName] = useState<string>("");
  const [unit, setUnit] = useState<string>("kg");
  const [purchasedQty, setPurchasedQty] = useState<string>("50");
  const [consumedQty, setConsumedQty] = useState<string>("0");
  const [unitCost, setUnitCost] = useState<string>("85.00");
  const [supplier, setSupplier] = useState<string>("");

  const capacitySummary = useMemo(
    () =>
      analyzeMultiOrderCapacity({
        members,
        draftAssignments,
        targetDueDate: dueDate,
        requiredSkill,
      }),
    [draftAssignments, dueDate, members, requiredSkill]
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
        const firstId = orderList[0]?.id ?? "";
        if (firstId) {
          setSelectedOrderId(firstId);
          const mats = await apiClient.listOrderMaterials(firstId, {
            role,
            locale,
          });
          if (active) setMaterials(mats);
        }
      } finally {
        if (active) setLoadingMaterials(false);
      }
    };
    void init();
    return () => {
      active = false;
    };
  }, [locale, role]);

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

  return (
    <div className="space-y-6 pt-2">
      {/* 1. Multi-Order Capacity Calendar & Overlap Conflict Monitor */}
      <Card
        data-testid="multi-order-capacity-card"
        className="border-border bg-card shadow-xs"
      >
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-lg">
                <CalendarDays className="size-5 text-primary" />
                Multi-Order Capacity Calendar & Conflict Monitor
              </CardTitle>
              <CardDescription>
                Checks overlapping bulk orders around due date {dueDate} and flags member over-commitments.
              </CardDescription>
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
                  ? `${capacitySummary.conflictCount} Capacity Conflict(s)`
                  : "No Overlapping Conflicts"}
              </Badge>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setShowConflictsOnly((p) => !p)}
                className="rounded-full"
              >
                {showConflictsOnly ? "Show All Members" : "Filter Conflicts / Near Limit"}
              </Button>
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-5">
          {/* Active Overlapping Order Timeline Chips */}
          <div className="grid gap-3 md:grid-cols-3">
            {SEEDED_CONCURRENT_COMMITMENTS.map((ord) => {
              const totalCommitted = ord.memberAllocations.reduce(
                (s, a) => s + a.units,
                0
              );
              return (
                <div
                  key={ord.orderId}
                  className="rounded-xl border border-border bg-muted/35 p-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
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
                      {totalCommitted} units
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
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-foreground">
                      {row.memberName}
                    </span>
                    <Badge variant="outline" className={badgeClass}>
                      {row.totalCommittedUnits} / {row.availableCapacity} units (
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
                      Other orders: {row.concurrentUnits} · This draft:{" "}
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

      {/* 2. Raw Material Stock (Purchased vs Consumed per Order) */}
      <Card
        data-testid="raw-material-stock-card"
        className="border-border bg-card shadow-xs"
      >
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-lg">
                <Package className="size-5 text-primary" />
                Raw Material Stock (Purchased vs Consumed)
              </CardTitle>
              <CardDescription>
                Track materials purchased, consumed, and remaining stock per bulk order.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {orders.length > 0 && (
                <select
                  aria-label="Select order for material stock"
                  value={selectedOrderId}
                  onChange={(e) => void handleSelectOrder(e.target.value)}
                  className="h-10 rounded-xl border border-input bg-background px-3 text-xs font-medium text-foreground"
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
                className="h-10 rounded-xl"
              >
                <Plus className="size-4" />
                Add Material Purchase
              </Button>
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {stockShortfalls > 0 && (
            <div className="flex items-center gap-2 rounded-xl border border-[#E5A9A6] bg-[#FDECEC] px-4 py-2.5 text-xs font-medium text-[#8E1E1B]">
              <AlertTriangle className="size-4 shrink-0" />
              <span>
                {stockShortfalls} material lot(s) have exceeded purchased stock — restock needed before next batch.
              </span>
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
                  Material Name
                </label>
                <input
                  id="mat-name-input"
                  required
                  value={materialName}
                  onChange={(e) => setMaterialName(e.target.value)}
                  placeholder="e.g. Cotton Canvas 240 GSM"
                  className="mt-1 h-10 w-full rounded-lg border border-input bg-background px-3 text-xs"
                />
              </div>
              <div>
                <label
                  htmlFor="mat-unit-input"
                  className="block text-[11px] font-semibold text-muted-foreground"
                >
                  Unit
                </label>
                <input
                  id="mat-unit-input"
                  required
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  className="mt-1 h-10 w-full rounded-lg border border-input bg-background px-3 text-xs"
                />
              </div>
              <div>
                <label
                  htmlFor="mat-purchased-input"
                  className="block text-[11px] font-semibold text-muted-foreground"
                >
                  Purchased Qty
                </label>
                <input
                  id="mat-purchased-input"
                  type="number"
                  min={0}
                  step="0.5"
                  required
                  value={purchasedQty}
                  onChange={(e) => setPurchasedQty(e.target.value)}
                  className="mt-1 h-10 w-full rounded-lg border border-input bg-background px-3 font-mono text-xs"
                />
              </div>
              <div>
                <label
                  htmlFor="mat-consumed-input"
                  className="block text-[11px] font-semibold text-muted-foreground"
                >
                  Consumed Qty
                </label>
                <input
                  id="mat-consumed-input"
                  type="number"
                  min={0}
                  step="0.5"
                  value={consumedQty}
                  onChange={(e) => setConsumedQty(e.target.value)}
                  className="mt-1 h-10 w-full rounded-lg border border-input bg-background px-3 font-mono text-xs"
                />
              </div>
              <div>
                <label
                  htmlFor="mat-cost-input"
                  className="block text-[11px] font-semibold text-muted-foreground"
                >
                  Unit Cost (₹)
                </label>
                <input
                  id="mat-cost-input"
                  type="number"
                  min={0}
                  step="0.01"
                  required
                  value={unitCost}
                  onChange={(e) => setUnitCost(e.target.value)}
                  className="mt-1 h-10 w-full rounded-lg border border-input bg-background px-3 font-mono text-xs"
                />
              </div>
              <div>
                <label
                  htmlFor="mat-supplier-input"
                  className="block text-[11px] font-semibold text-muted-foreground"
                >
                  Supplier
                </label>
                <input
                  id="mat-supplier-input"
                  type="text"
                  value={supplier}
                  onChange={(e) => setSupplier(e.target.value)}
                  placeholder="e.g. Pune Pack Traders"
                  className="mt-1 h-10 w-full rounded-lg border border-input bg-background px-3 text-xs"
                />
              </div>
              <div className="flex items-end sm:col-span-2 lg:col-span-7 lg:justify-end">
                <Button type="submit" className="h-10 w-full rounded-lg px-5 text-xs lg:w-auto">
                  Save Lot
                </Button>
              </div>
            </form>
          )}

          {loadingMaterials ? (
            <p className="text-xs text-muted-foreground">Loading material stock…</p>
          ) : materials.length === 0 ? (
            <p className="rounded-xl border border-border bg-muted/25 p-4 text-xs text-muted-foreground">
              No material stock recorded for this order yet. Click &ldquo;Add Material Purchase&rdquo; to log raw materials.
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
                            Deficit: {item.remainingQty} {item.unit}
                          </Badge>
                        ) : isLow ? (
                          <Badge
                            variant="outline"
                            className="border-[#E2C98A] bg-[#FBF2DB] text-[#7D510D]"
                          >
                            Low Stock: {item.remainingQty} {item.unit} left
                          </Badge>
                        ) : (
                          <Badge
                            variant="outline"
                            className="border-[#BDD3B9] bg-[#E6EFE4] text-[#244D32]"
                          >
                            <CheckCircle2 className="mr-1 size-3" />
                            {item.remainingQty} {item.unit} left
                          </Badge>
                        )}
                      </div>
                      <p className="text-[11px] text-muted-foreground">
                        {item.supplier ? `Supplier: ${item.supplier} · ` : ""}
                        Unit Cost: ₹{item.unitCost}/{item.unit}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 font-mono">
                      <span className="rounded-lg bg-muted/50 px-2.5 py-1 text-[11px]">
                        Purchased: <strong>{item.purchasedQty}</strong> {item.unit}
                      </span>
                      <span className="rounded-lg bg-muted/50 px-2.5 py-1 text-[11px]">
                        Consumed: <strong>{item.consumedQty}</strong> {item.unit}
                      </span>
                      <Button
                        type="button"
                        variant="outline"
                        size="xs"
                        onClick={() =>
                          void handleAdjustMaterial(item, {
                            consumedQty: item.consumedQty + 5,
                          })
                        }
                      >
                        +5 Used
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="xs"
                        onClick={() =>
                          void handleAdjustMaterial(item, {
                            purchasedQty: item.purchasedQty + 10,
                          })
                        }
                      >
                        +10 Bought
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
