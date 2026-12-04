"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  CheckSquare,
  ExternalLink,
  Plus,
  RefreshCw,
  Share2,
  ShoppingBag,
  Trash2,
} from "lucide-react";
import { ProgressMetric } from "@/components/design-system/ProgressMetric";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { apiClient, createIdempotencyKey } from "@/lib/api";
import { formatInrAmount, formatShortDate } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import {
  DEFAULT_ENTERPRISE_CATEGORIES,
  STANDARD_UNIT_OPTIONS,
} from "@/lib/mock-data";
import { useRole } from "@/lib/role-context";
import type {
  EnterpriseCategoryConfig,
  Order,
  OrderReadiness,
  QualityCheck,
  UnitOption,
} from "@/types/api";

const STATUS_LABELS: Record<Order["status"], string> = {
  enquiry: "New Enquiry",
  proposed: "Waiting for Group Approval",
  in_progress: "Work in Progress",
  quality_review: "Quality Check",
  ready_for_dispatch: "Ready to Dispatch",
  completed: "Completed",
};

export default function OrdersPage() {
  const { locale } = useI18n();
  const { role } = useRole();

  const [orders, setOrders] = useState<Order[]>([]);
  const [readinessByOrder, setReadinessByOrder] = useState<
    Record<string, OrderReadiness>
  >({});
  const [categories, setCategories] = useState<EnterpriseCategoryConfig[]>(
    DEFAULT_ENTERPRISE_CATEGORIES
  );
  const [selectedOrderId, setSelectedOrderId] = useState<string>("");
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [activeSlip, setActiveSlip] = useState<QuoteSlipData | null>(null);

  // Create order form state
  const [showForm, setShowForm] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [buyerName, setBuyerName] = useState<string>("");
  const [orderTitle, setOrderTitle] = useState<string>("");
  const [categoryId, setCategoryId] = useState<string>("food");
  const [customCategoryLabel, setCustomCategoryLabel] = useState<string>("");
  const [productName, setProductName] = useState<string>("");
  const [quantity, setQuantity] = useState<string>("50");
  const [unitId, setUnitId] = useState<string>("kg");
  const [customUnitLabel, setCustomUnitLabel] = useState<string>("");
  const [dueDate, setDueDate] = useState<string>("2026-12-20");
  const [totalAmount, setTotalAmount] = useState<string>("12500.00");
  const [checklist, setChecklist] = useState<QualityCheck[]>(
    DEFAULT_ENTERPRISE_CATEGORIES[1].suggestedChecks
  );
  const [newCheckText, setNewCheckText] = useState<string>("");

  const fetchOrdersData = useCallback(async () => {
    const [fetchedOrders, fetchedCategories] = await Promise.all([
      apiClient.listOrders({ role, locale }),
      apiClient
        .getEnterpriseCategories()
        .catch(() => DEFAULT_ENTERPRISE_CATEGORIES),
    ]);
    const readinessEntries = await Promise.all(
      fetchedOrders.map(async (order) => {
        try {
          const r = await apiClient.getOrderReadiness(order.id, {
            role,
            locale,
          });
          return [order.id, r] as const;
        } catch {
          return [order.id, null] as const;
        }
      })
    );
    const map: Record<string, OrderReadiness> = {};
    for (const [id, data] of readinessEntries) {
      if (data) map[id] = data;
    }
    return { fetchedOrders, fetchedCategories, map };
  }, [locale, role]);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { fetchedOrders, fetchedCategories, map } = await fetchOrdersData();
      setOrders(fetchedOrders);
      if (fetchedCategories.length > 0) {
        setCategories(fetchedCategories);
      }
      if (fetchedOrders.length > 0) {
        setSelectedOrderId((prev) =>
          fetchedOrders.some((o) => o.id === prev) ? prev : fetchedOrders[0].id
        );
      }
      setReadinessByOrder(map);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not load orders right now. Please try again."
      );
    } finally {
      setLoading(false);
    }
  }, [fetchOrdersData]);

  useEffect(() => {
    let active = true;
    const init = async () => {
      try {
        const { fetchedOrders, fetchedCategories, map } =
          await fetchOrdersData();
        if (!active) return;
        setError(null);
        setOrders(fetchedOrders);
        if (fetchedCategories.length > 0) {
          setCategories(fetchedCategories);
        }
        if (fetchedOrders.length > 0) {
          setSelectedOrderId((prev) =>
            fetchedOrders.some((o) => o.id === prev)
              ? prev
              : fetchedOrders[0].id
          );
        }
        setReadinessByOrder(map);
      } catch (err) {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : "Could not load orders right now. Please try again."
        );
      } finally {
        if (active) setLoading(false);
      }
    };
    void init();
    return () => {
      active = false;
    };
  }, [fetchOrdersData]);

  const handleCategoryChange = (nextId: string) => {
    setCategoryId(nextId);
    const match = categories.find((c) => c.id === nextId);
    if (match) {
      if (match.defaultUnits[0]) setUnitId(match.defaultUnits[0].id);
      setChecklist(match.suggestedChecks.map((c) => ({ ...c })));
    } else {
      setChecklist([
        {
          id: createIdempotencyKey(),
          label: "Visual quality & quantity count verified",
          required: true,
        },
      ]);
    }
  };

  const handleAddCheck = () => {
    const trimmed = newCheckText.trim();
    if (!trimmed) return;
    setChecklist((prev) => [
      ...prev,
      { id: createIdempotencyKey(), label: trimmed, required: true },
    ]);
    setNewCheckText("");
  };

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!buyerName.trim() || !orderTitle.trim() || !productName.trim()) return;

    setSubmitting(true);
    setError(null);
    try {
      const catMatch = categories.find((c) => c.id === categoryId);
      const resolvedCategoryLabel =
        categoryId === "other"
          ? customCategoryLabel.trim() || "Other SHG Goods"
          : catMatch?.title ?? categoryId;

      const selectedUnit: UnitOption =
        unitId === "custom"
          ? {
              id: (customUnitLabel.trim() || "units").toLowerCase(),
              label: customUnitLabel.trim() || "units",
              abbreviation: customUnitLabel.trim() || "units",
            }
          : STANDARD_UNIT_OPTIONS.find((u) => u.id === unitId) ??
            STANDARD_UNIT_OPTIONS[0];

      const created = await apiClient.createOrder(
        {
          buyerName: buyerName.trim(),
          title: orderTitle.trim(),
          categoryLabel: resolvedCategoryLabel,
          dueDate: new Date(`${dueDate}T12:00:00Z`).toISOString(),
          totalAmount: Number(totalAmount || 0).toFixed(2),
          items: [
            {
              productCategoryId: categoryId,
              categoryLabel: resolvedCategoryLabel,
              productName: productName.trim(),
              quantity: Math.max(1, Number(quantity) || 1),
              unit: selectedUnit,
              qualityChecklist: checklist,
            },
          ],
        },
        { role, locale }
      );

      setOrders((prev) => [created, ...prev]);
      setSelectedOrderId(created.id);
      setBuyerName("");
      setOrderTitle("");
      setProductName("");
      setShowForm(false);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not save order. Please try again."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const selectedOrder =
    orders.find((o) => o.id === selectedOrderId) ?? orders[0] ?? null;
  const selectedReadiness = selectedOrder
    ? readinessByOrder[selectedOrder.id]
    : undefined;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-sans text-2xl font-bold tracking-tight text-ink-plum sm:text-3xl">
            Orders
          </h1>
          <p className="mt-1 text-sm text-ink-body">
            Record bulk orders in any product unit with custom quality checklists.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="lg"
            onClick={() => void loadOrders()}
            className="h-11 rounded-full border-border-warm bg-surface-ivory px-4 text-ink-plum hover:bg-surface-ivory/80"
          >
            <RefreshCw className="size-4" />
            Refresh
          </Button>
          <Button
            size="lg"
            onClick={() => setShowForm((v) => !v)}
            className="h-11 rounded-full bg-accent-terracotta px-5 text-white hover:opacity-95"
          >
            <Plus className="size-4" />
            {showForm ? "Close Form" : "Record New Order"}
          </Button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-destructive/40 bg-surface-ivory p-4 text-sm text-destructive"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="size-4 shrink-0" />
            <span>{error}</span>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void loadOrders()}
            className="rounded-full"
          >
            Try again
          </Button>
        </div>
      )}

      {showForm && (
        <Card className="border-border-warm bg-surface-ivory shadow-none">
          <CardHeader className="space-y-1">
            <CardTitle className="font-sans text-xl font-semibold text-ink-plum">
              Record a Bulk Order
            </CardTitle>
            <CardDescription className="text-ink-body">
              Works for garments, food products, handmade crafts, or any other enterprise.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreateOrder} className="space-y-6">
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="space-y-1.5 text-sm font-medium text-ink-plum">
                  <span>Buyer / Partner Name</span>
                  <input
                    required
                    value={buyerName}
                    onChange={(e) => setBuyerName(e.target.value)}
                    placeholder="e.g. Janseva Co-op Store"
                    className="h-11 w-full rounded-xl border border-input bg-white px-3 text-sm text-ink-body focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum"
                  />
                </label>
                <label className="space-y-1.5 text-sm font-medium text-ink-plum">
                  <span>Order Title</span>
                  <input
                    required
                    value={orderTitle}
                    onChange={(e) => setOrderTitle(e.target.value)}
                    placeholder="e.g. Millet Laddoo & Spice Gift Boxes"
                    className="h-11 w-full rounded-xl border border-input bg-white px-3 text-sm text-ink-body focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum"
                  />
                </label>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div className="space-y-1.5 text-sm font-medium text-ink-plum">
                  <span>Enterprise Type</span>
                  <Select
                    value={categoryId}
                    onValueChange={(val) => {
                      if (val) handleCategoryChange(val);
                    }}
                  >
                    <SelectTrigger className="h-11 w-full rounded-xl border-input bg-white">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="border-border-warm bg-surface-ivory">
                      {categories.map((cat) => (
                        <SelectItem key={cat.id} value={cat.id}>
                          {cat.title}
                        </SelectItem>
                      ))}
                      <SelectItem value="other">Other local goods</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {categoryId === "other" && (
                  <label className="space-y-1.5 text-sm font-medium text-ink-plum">
                    <span>Custom Enterprise Label</span>
                    <input
                      value={customCategoryLabel}
                      onChange={(e) => setCustomCategoryLabel(e.target.value)}
                      placeholder="e.g. Herbal Soaps"
                      className="h-11 w-full rounded-xl border border-input bg-white px-3 text-sm text-ink-body"
                    />
                  </label>
                )}

                <label className="space-y-1.5 text-sm font-medium text-ink-plum">
                  <span>Product / Batch Item</span>
                  <input
                    required
                    value={productName}
                    onChange={(e) => setProductName(e.target.value)}
                    placeholder="e.g. 250g Spice Jars"
                    className="h-11 w-full rounded-xl border border-input bg-white px-3 text-sm text-ink-body"
                  />
                </label>

                <label className="space-y-1.5 text-sm font-medium text-ink-plum">
                  <span>Target Delivery Date</span>
                  <input
                    type="date"
                    required
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="h-11 w-full rounded-xl border border-input bg-white px-3 text-sm text-ink-body"
                  />
                </label>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <label className="space-y-1.5 text-sm font-medium text-ink-plum">
                  <span>Quantity</span>
                  <input
                    type="number"
                    min={1}
                    required
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    className="h-11 w-full rounded-xl border border-input bg-white px-3 text-sm text-ink-body tabular-nums"
                  />
                </label>

                <div className="space-y-1.5 text-sm font-medium text-ink-plum">
                  <span>Unit</span>
                  <Select
                    value={unitId}
                    onValueChange={(val) => {
                      if (val) setUnitId(val);
                    }}
                  >
                    <SelectTrigger className="h-11 w-full rounded-xl border-input bg-white">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="border-border-warm bg-surface-ivory">
                      {STANDARD_UNIT_OPTIONS.map((u) => (
                        <SelectItem key={u.id} value={u.id}>
                          {u.label} ({u.abbreviation})
                        </SelectItem>
                      ))}
                      <SelectItem value="custom">Custom unit…</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {unitId === "custom" ? (
                  <label className="space-y-1.5 text-sm font-medium text-ink-plum">
                    <span>Custom Unit Name</span>
                    <input
                      value={customUnitLabel}
                      onChange={(e) => setCustomUnitLabel(e.target.value)}
                      placeholder="e.g. bundles, trays"
                      className="h-11 w-full rounded-xl border border-input bg-white px-3 text-sm text-ink-body"
                    />
                  </label>
                ) : (
                  <label className="space-y-1.5 text-sm font-medium text-ink-plum">
                    <span>Quoted Order Value (₹ INR)</span>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      required
                      value={totalAmount}
                      onChange={(e) => setTotalAmount(e.target.value)}
                      className="h-11 w-full rounded-xl border border-input bg-white px-3 text-sm text-ink-body tabular-nums"
                    />
                  </label>
                )}
              </div>

              <div className="space-y-3 rounded-2xl bg-[#F7EAE1]/55 p-4">
                <p className="text-sm font-semibold text-ink-plum">
                  Order-Specific Quality Checklist
                </p>
                <div className="space-y-2">
                  {checklist.map((chk) => (
                    <div
                      key={chk.id}
                      className="flex items-center justify-between gap-2 rounded-xl bg-surface-ivory px-3 py-2 text-sm"
                    >
                      <span className="text-ink-body">{chk.label}</span>
                      <button
                        type="button"
                        aria-label={`Remove ${chk.label}`}
                        onClick={() =>
                          setChecklist((prev) => prev.filter((item) => item.id !== chk.id))
                        }
                        className="rounded-lg p-1.5 text-muted-foreground hover:bg-canvas-peach hover:text-destructive"
                      >
                        <Trash2 className="size-4" />
                      </button>
                    </div>
                  ))}
                </div>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    value={newCheckText}
                    onChange={(e) => setNewCheckText(e.target.value)}
                    placeholder="Add a custom quality check for this product…"
                    className="h-11 flex-1 rounded-xl border border-input bg-white px-3 text-sm text-ink-body"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleAddCheck}
                    className="h-11 rounded-xl border-border-warm bg-surface-ivory px-4 text-ink-plum"
                  >
                    Add Check
                  </Button>
                </div>
              </div>

              <div className="flex justify-end gap-3">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setShowForm(false)}
                  className="h-11 rounded-full border-border-warm px-5"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={submitting}
                  className="h-11 rounded-full bg-accent-terracotta px-6 text-white hover:opacity-95"
                >
                  {submitting ? "Saving…" : "Save Order"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {loading ? (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="h-64 animate-pulse rounded-2xl bg-surface-ivory lg:col-span-5" />
          <div className="h-64 animate-pulse rounded-2xl bg-surface-ivory lg:col-span-7" />
        </div>
      ) : orders.length === 0 ? (
        <Card className="border-border-warm bg-surface-ivory text-center shadow-none">
          <CardContent className="space-y-4 py-12">
            <ShoppingBag className="mx-auto size-10 text-accent-terracotta" />
            <div className="space-y-1">
              <h2 className="font-sans text-xl font-semibold text-ink-plum">
                No orders recorded yet
              </h2>
              <p className="text-sm text-ink-body">
                Record your group’s first bulk order to plan pricing, work split, and payouts.
              </p>
            </div>
            <Button
              onClick={() => setShowForm(true)}
              className="h-11 rounded-full bg-accent-terracotta px-6 text-white"
            >
              Record First Order
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Orders List */}
          <div className="space-y-4 lg:col-span-5">
            {orders.map((order) => {
              const active = selectedOrder?.id === order.id;
              return (
                <button
                  key={order.id}
                  type="button"
                  onClick={() => setSelectedOrderId(order.id)}
                  className={`w-full rounded-2xl border p-6 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum ${
                    active
                      ? "border-accent-terracotta bg-surface-ivory"
                      : "border-border-warm bg-surface-ivory/85 hover:bg-surface-ivory"
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-sans text-xs font-medium text-muted-foreground">
                        {order.code} · {order.categoryLabel}
                      </p>
                      <h2 className="mt-1.5 font-sans text-base font-semibold text-ink-plum">
                        {order.title}
                      </h2>
                      <p className="mt-1 text-xs text-ink-body">{order.buyerName}</p>
                    </div>
                    <Badge
                      variant="outline"
                      className={
                        active
                          ? "border-accent-terracotta bg-accent-terracotta text-white"
                          : "border-border-warm bg-canvas-peach text-ink-plum"
                      }
                    >
                      {STATUS_LABELS[order.status]}
                    </Badge>
                  </div>
                  <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-border-warm/60 pt-3.5 text-xs text-ink-body">
                    <span className="tabular-nums font-medium">
                      {order.items
                        .map((item) => `${item.quantity} ${item.unit.label}`)
                        .join(" + ")}
                    </span>
                    <span className="font-sans text-sm tabular-nums font-bold text-ink-plum">
                      {formatInrAmount(order.totalAmount)}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Selected Order Detail */}
          {selectedOrder && (
            <Card className="bg-surface-ivory shadow-none lg:col-span-7">
              <CardHeader className="pb-1">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1">
                    <p className="font-sans text-xs font-medium text-muted-foreground">
                      {selectedOrder.code} · Due{" "}
                      {formatShortDate(selectedOrder.dueDate, locale)}
                    </p>
                    <CardTitle className="font-sans text-xl font-bold text-ink-plum sm:text-2xl">
                      {selectedOrder.title}
                    </CardTitle>
                    <CardDescription className="text-ink-body">
                      Buyer: {selectedOrder.buyerName} · {selectedOrder.categoryLabel}
                    </CardDescription>
                  </div>
                  <div className="rounded-2xl bg-[#F7EAE1]/60 px-4 py-3 text-right">
                    <p className="text-xs text-muted-foreground">Order Value</p>
                    <p className="mt-0.5 font-sans text-xl font-bold text-ink-plum tabular-nums sm:text-2xl">
                      {formatInrAmount(selectedOrder.totalAmount)}
                    </p>
                  </div>
                </div>
              </CardHeader>

              <CardContent className="space-y-6">
                {selectedReadiness && (
                  <div className="space-y-4 rounded-2xl bg-[#F7EAE1]/50 p-5 sm:p-6">
                    <ProgressMetric
                      label="Work Logged"
                      percent={
                        selectedReadiness.ordered_quantity > 0
                          ? (selectedReadiness.logged_quantity /
                              selectedReadiness.ordered_quantity) *
                            100
                          : 0
                      }
                      tone="terra"
                    />
                    <ProgressMetric
                      label="Quality Accepted"
                      percent={
                        selectedReadiness.ordered_quantity > 0
                          ? (selectedReadiness.accepted_quantity /
                              selectedReadiness.ordered_quantity) *
                            100
                          : 0
                      }
                      tone="plum"
                    />
                    {selectedReadiness.block_reasons.length > 0 && (
                      <ul className="space-y-1 text-xs text-ink-body">
                        {selectedReadiness.block_reasons.map((reason) => (
                          <li key={reason}>• {reason}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}

                <div className="space-y-4">
                  <h3 className="font-sans text-base font-semibold text-ink-plum">
                    Items & Supplied Quality Checks
                  </h3>
                  {selectedOrder.items.map((item) => (
                    <section
                      key={item.id}
                      className="space-y-3 rounded-2xl bg-[#F7EAE1]/45 p-5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h4 className="font-sans font-semibold text-ink-plum">
                            {item.productName}
                          </h4>
                          <p className="text-xs text-muted-foreground">
                            {item.categoryLabel}
                          </p>
                        </div>
                        <Badge
                          variant="outline"
                          className="border-border-warm bg-surface-ivory text-ink-plum tabular-nums"
                        >
                          {item.quantity} {item.unit.label}
                        </Badge>
                      </div>

                      <div className="space-y-2">
                        {item.qualityChecklist.map((check) => (
                          <div
                            key={check.id}
                            className="flex items-center gap-2.5 text-sm text-ink-body"
                          >
                            <CheckSquare
                              className={`size-4 shrink-0 ${
                                check.passed
                                  ? "text-accent-terracotta"
                                  : "text-muted-foreground"
                              }`}
                            />
                            <span>{check.label}</span>
                            {check.required && (
                              <span className="text-[11px] font-medium text-muted-foreground">
                                (Required)
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    </section>
                  ))}
                </div>

                <div className="flex flex-wrap gap-3 pt-1">
                  <Button
                    variant="outline"
                    className="h-11 rounded-full border-border-warm px-5 text-ink-plum"
                    nativeButton={false}
                    render={<Link href="/costing" />}
                  >
                    Open Cost Calculator
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    data-testid="share-order-quote-btn"
                    onClick={() =>
                      setActiveSlip({
                        kind: "quote",
                        orderCode: selectedOrder.code,
                        title: selectedOrder.title,
                        buyerName: selectedOrder.buyerName,
                        categoryLabel: selectedOrder.categoryLabel,
                        dueDate: formatShortDate(selectedOrder.dueDate, locale),
                        quantitySummary: selectedOrder.items
                          .map((it) => `${it.quantity} ${it.unit.label}`)
                          .join(" + "),
                        totalAmountInr: formatInrAmount(selectedOrder.totalAmount),
                        lines: selectedOrder.items.map((it) => ({
                          label: it.productName,
                          value: `${it.quantity} ${it.unit.label}`,
                        })),
                        footerNote: `Status: ${STATUS_LABELS[selectedOrder.status]}.`,
                      })
                    }
                    className="h-11 rounded-full border-border-warm px-5 text-ink-plum hover:bg-canvas-peach"
                  >
                    <Share2 className="size-4" />
                    Share Quote (WhatsApp / PDF)
                  </Button>
                  <Button
                    variant="outline"
                    data-testid="open-buyer-milestone-btn"
                    className="h-11 rounded-full border-border-warm px-5 text-ink-plum"
                    nativeButton={false}
                    render={<Link href={`/buyer/${selectedOrder.id}`} />}
                  >
                    <ExternalLink className="size-4" />
                    Buyer Milestone Link
                  </Button>
                  <Button
                    className="h-11 rounded-full bg-accent-terracotta px-5 text-white"
                    nativeButton={false}
                    render={<Link href="/payouts" />}
                  >
                    View Payout Status
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      <ShareSlipModal slip={activeSlip} onClose={() => setActiveSlip(null)} />
    </div>
  );
}
