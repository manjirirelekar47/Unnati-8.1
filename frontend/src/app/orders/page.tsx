"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  CheckSquare,
  ChevronDown,
  Copy,
  ExternalLink,
  MessageSquare,
  Mic,
  Plus,
  RefreshCw,
  Share2,
  ShoppingBag,
  Sparkles,
  Trash2,
} from "lucide-react";
import { ProgressMetric } from "@/components/design-system/ProgressMetric";
import { ShareSlipModal } from "@/components/share/ShareSlipModal";
import { copyTextToClipboard, type QuoteSlipData } from "@/lib/share-slip";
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
import {
  apiClient,
  createIdempotencyKey,
  isMockModeEnabled,
} from "@/lib/api";
import { useTranslatedTextLookup } from "@/lib/dynamic-translate";
import { formatInrAmount, formatShortDate } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import {
  DEFAULT_ENTERPRISE_CATEGORIES,
  STANDARD_UNIT_OPTIONS,
} from "@/lib/mock-data";
import { useRole } from "@/lib/role-context";
import { usePageReadAloud } from "@/lib/read-aloud-context";
import { buildOrdersReadAloudSummary } from "@/lib/read-aloud-summaries";
import {
  doesOrderMatchMemberSkills,
  getProfilePageCopy,
} from "@/lib/profile-i18n";
import {
  localizeBlockReason,
  localizeCategoryLabel,
  localizeUnitLabel,
  ORDERS_PAGE_COPY,
  SMS_SHARE_COPY,
} from "@/lib/workspace-pages-i18n";
import {
  buildBuyerLinkSmsText,
  triggerSmsShare,
} from "@/lib/sms-share";
import type {
  EnterpriseCategoryConfig,
  MemberRecord,
  Order,
  OrderReadiness,
  QualityCheck,
  UnitOption,
} from "@/types/api";

export default function OrdersPage() {
  const { locale } = useI18n();
  const { role, userProfile, groupName } = useRole();
  const isChecker = role === "quality_checker";
  const isMember = role === "member";
  const canManageOrders = role === "leader";
  const copy = ORDERS_PAGE_COPY[locale];
  const profileCopy = getProfilePageCopy(locale);
  const [memberOrderFilter, setMemberOrderFilter] = useState<"matching" | "all">(
    "matching"
  );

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
  const [buyerPortalPaths, setBuyerPortalPaths] = useState<Record<string, string>>({});
  const [members, setMembers] = useState<MemberRecord[]>([]);
  const [showMemberForm, setShowMemberForm] = useState(false);
  const [newMemberName, setNewMemberName] = useState("");
  const [newMemberMobile, setNewMemberMobile] = useState("");
  const [newMemberRole, setNewMemberRole] = useState<"member" | "checker" | "leader">("member");
  const [newMemberSkills, setNewMemberSkills] = useState("stitching, packaging");
  const [newMemberCapacity, setNewMemberCapacity] = useState("35");
  const [memberSaving, setMemberSaving] = useState(false);
  const [memberFeedback, setMemberFeedback] = useState<string | null>(null);
  const [buyerMenuOpen, setBuyerMenuOpen] = useState<boolean>(false);
  const [smsNotice, setSmsNotice] = useState<string | null>(null);
  const buyerMenuRef = useRef<HTMLDivElement | null>(null);

  const smsCopy = SMS_SHARE_COPY[locale];

  const showActionFeedback = useCallback((message: string) => {
    setSmsNotice(message);
    setTimeout(() => setSmsNotice(null), 3200);
  }, []);

  useEffect(() => {
    if (!buyerMenuOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (
        buyerMenuRef.current &&
        !buyerMenuRef.current.contains(event.target as Node)
      ) {
        setBuyerMenuOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setBuyerMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [buyerMenuOpen]);

  // Create order form state
  const [showForm, setShowForm] = useState<boolean>(false);
  const [voiceOrderText, setVoiceOrderText] = useState<string>("");
  const [voiceOrderParsing, setVoiceOrderParsing] = useState<boolean>(false);
  const [voiceOrderHint, setVoiceOrderHint] = useState<string | null>(null);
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
    const [fetchedOrders, fetchedCategories, fetchedMembers] = await Promise.all([
      apiClient.listOrders({ role, locale }),
      apiClient
        .getEnterpriseCategories()
        .catch(() => DEFAULT_ENTERPRISE_CATEGORIES),
      apiClient.listMembers({ role, locale }).catch(() => [] as MemberRecord[]),
    ]);
    setMembers(fetchedMembers);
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
        err instanceof Error ? err.message : copy.loadError
      );
    } finally {
      setLoading(false);
    }
  }, [copy.loadError, fetchOrdersData]);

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
          err instanceof Error ? err.message : copy.loadError
        );
      } finally {
        if (active) setLoading(false);
      }
    };
    void init();
    return () => {
      active = false;
    };
  }, [copy.loadError, fetchOrdersData]);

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
          label: copy.form.defaultCheckLabel,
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
          ? customCategoryLabel.trim() || copy.form.otherGoodsDefault
          : catMatch?.title ?? categoryId;

      const selectedUnit: UnitOption =
        unitId === "custom"
          ? {
              id: (customUnitLabel.trim() || "units").toLowerCase(),
              label: customUnitLabel.trim() || copy.form.customUnitDefault,
              abbreviation: customUnitLabel.trim() || copy.form.customUnitDefault,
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
        err instanceof Error ? err.message : copy.saveError
      );
    } finally {
      setSubmitting(false);
    }
  };

  const memberSkills = useMemo(
    () => userProfile?.skills ?? [],
    [userProfile?.skills]
  );
  const hasMemberSkills = memberSkills.length > 0;
  const matchingOrders = useMemo(
    () =>
      hasMemberSkills
        ? orders.filter((order) => doesOrderMatchMemberSkills(order, memberSkills))
        : [],
    [hasMemberSkills, memberSkills, orders]
  );
  const displayedOrders = useMemo(() => {
    if (!isMember || memberOrderFilter === "all" || !hasMemberSkills) {
      return orders;
    }
    return matchingOrders;
  }, [hasMemberSkills, isMember, matchingOrders, memberOrderFilter, orders]);

  const selectedOrder =
    displayedOrders.find((o) => o.id === selectedOrderId) ??
    displayedOrders[0] ??
    null;
  const selectedReadiness = selectedOrder
    ? readinessByOrder[selectedOrder.id]
    : undefined;
  const selectedOrderBuyerPath = selectedOrder
    ? buyerPortalPaths[selectedOrder.id] ?? `/buyer/${selectedOrder.id}`
    : "/buyer";

  const dynamicOrderTexts = useMemo(() => {
    const texts: string[] = [];
    for (const ord of orders) {
      texts.push(ord.title, ord.buyerName);
      for (const item of ord.items) {
        texts.push(item.productName);
        for (const chk of item.qualityChecklist) {
          texts.push(chk.label);
        }
      }
      const ready = readinessByOrder[ord.id];
      if (ready) {
        for (const reason of ready.block_reasons) {
          texts.push(reason);
        }
      }
    }
    for (const chk of checklist) {
      texts.push(chk.label);
    }
    return texts;
  }, [checklist, orders, readinessByOrder]);

  const tx = useTranslatedTextLookup(dynamicOrderTexts, locale);

  const ordersReadAloudText = useMemo(() => {
    const checklistLabels = selectedOrder
      ? selectedOrder.items.flatMap((it) =>
          it.qualityChecklist.map((chk) => tx(chk.label))
        )
      : [];
    return buildOrdersReadAloudSummary({
      locale,
      groupName: userProfile?.shg_name || groupName || "",
      ordersCount: orders.length,
      selectedOrder,
      selectedOrderTitle: selectedOrder ? tx(selectedOrder.title) : "",
      selectedBuyerName: selectedOrder ? tx(selectedOrder.buyerName) : "",
      readiness: selectedReadiness,
      checklistLabels,
    });
  }, [
    groupName,
    locale,
    orders.length,
    selectedOrder,
    selectedReadiness,
    tx,
    userProfile?.shg_name,
  ]);

  usePageReadAloud(ordersReadAloudText);

  useEffect(() => {
    if (!selectedOrder || isMockModeEnabled() || buyerPortalPaths[selectedOrder.id]) {
      return;
    }
    let active = true;
    apiClient
      .getBuyerPaymentLink(selectedOrder.id, { role, locale })
      .then((res) => {
        if (!active || !res?.path) return;
        setBuyerPortalPaths((prev) => ({
          ...prev,
          [selectedOrder.id]: res.path,
        }));
      })
      .catch(() => {
        // Keep base /buyer/{id} path cleanly if link fetch is unavailable
      });
    return () => {
      active = false;
    };
  }, [buyerPortalPaths, locale, role, selectedOrder]);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-sans text-2xl font-bold tracking-tight text-ink-plum sm:text-3xl">
            {copy.pageTitle}
          </h1>
          <p className="mt-1 text-sm text-ink-body">
            {copy.pageSubtitle}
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
            {copy.refresh}
          </Button>
          {canManageOrders && (
            <Button
              size="lg"
              data-testid="record-new-order-btn"
              onClick={() => setShowForm((v) => !v)}
              className="h-11 rounded-full bg-accent-terracotta px-5 text-white hover:opacity-95"
            >
              <Plus className="size-4" />
              {showForm ? copy.closeForm : copy.recordNewOrder}
            </Button>
          )}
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
            {copy.tryAgain}
          </Button>
        </div>
      )}

      {isMember && !hasMemberSkills && (
        <div
          data-testid="member-no-skills-banner"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E2C98A] bg-[#FBF2DB]/80 px-4 py-3 text-sm text-[#7D510D]"
        >
          <div className="flex items-center gap-2">
            <Sparkles className="size-4 shrink-0 text-[#9B5F0D]" />
            <span>{profileCopy.ordersIntegration.noSkillsBanner}</span>
          </div>
          <Button
            variant="outline"
            size="sm"
            nativeButton={false}
            render={<Link href="/profile" />}
            className="min-h-11 h-auto rounded-full border-[#D6B46A] bg-white px-4 py-2 whitespace-normal text-center text-xs font-semibold text-[#5C3A06] hover:bg-[#FAF6F1] sm:h-9 sm:min-h-0 sm:py-0"
          >
            {profileCopy.ordersIntegration.updateProfileCta}
          </Button>
        </div>
      )}

      {isMember && orders.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="orders-tab-matching"
            onClick={() => setMemberOrderFilter("matching")}
            className={`min-h-11 h-auto rounded-full px-4 py-2 text-xs font-semibold transition-colors ${
              memberOrderFilter === "matching"
                ? "bg-accent-terracotta text-white"
                : "border border-border-warm bg-surface-ivory text-ink-plum hover:bg-canvas-peach"
            }`}
          >
            {profileCopy.ordersIntegration.matchingTab} ({matchingOrders.length})
          </button>
          <button
            type="button"
            data-testid="orders-tab-all"
            onClick={() => setMemberOrderFilter("all")}
            className={`min-h-11 h-auto rounded-full px-4 py-2 text-xs font-semibold transition-colors ${
              memberOrderFilter === "all"
                ? "bg-accent-terracotta text-white"
                : "border border-border-warm bg-surface-ivory text-ink-plum hover:bg-canvas-peach"
            }`}
          >
            {profileCopy.ordersIntegration.allOrdersTab} ({orders.length})
          </button>
        </div>
      )}

      {canManageOrders && showForm && (
        <Card className="border-border-warm bg-surface-ivory shadow-none">
          <CardHeader className="space-y-1">
            <CardTitle className="font-sans text-xl font-semibold text-ink-plum">
              {copy.form.title}
            </CardTitle>
            <CardDescription className="text-ink-body">
              {copy.form.subtitle}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreateOrder} className="space-y-6">
              <div
                data-testid="voice-order-intake-bar"
                className="rounded-2xl border border-border-warm bg-canvas-peach/45 p-3.5 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-ink-plum">
                    <Mic className="size-3.5 text-accent-terracotta" />
                    {locale === "mr"
                      ? "आवाज किंवा मजकुराद्वारे ऑर्डर भरा"
                      : locale === "hi"
                      ? "आवाज़ या टेक्स्ट से ऑर्डर भरें"
                      : locale === "kn"
                      ? "ಧ್ವನಿ / ತ್ವರಿತ ಪಠ್ಯ ಆರ್ಡರ್ ನಮೂದು"
                      : "Voice / Quick Text Order Intake"}
                  </span>
                  {voiceOrderHint && (
                    <span className="text-[11px] font-medium text-[#244D32]">
                      {voiceOrderHint}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={voiceOrderText}
                    onChange={(e) => setVoiceOrderText(e.target.value)}
                    placeholder={
                      locale === "mr"
                        ? "उदा. Need 300 cotton bags in 10 days किंवा ३०० कापडी पिशव्या ऑर्डर"
                        : locale === "hi"
                        ? "जैसे Need 300 cotton bags in 10 days या 300 कपड़े के बैग ऑर्डर"
                        : locale === "kn"
                        ? "ಉದಾ. Need 300 cotton bags in 10 days ಅಥವಾ 300 ಹತ್ತಿ ಚೀಲಗಳ ಆರ್ಡರ್"
                        : "e.g. Need 300 cotton bags in 10 days from Janseva Store"
                    }
                    className="h-10 min-w-[220px] flex-1 rounded-xl border border-input bg-white px-3 text-xs text-ink-body"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    disabled={voiceOrderParsing || !voiceOrderText.trim()}
                    onClick={async () => {
                      if (!voiceOrderText.trim() || voiceOrderParsing) return;
                      setVoiceOrderParsing(true);
                      setVoiceOrderHint(null);
                      try {
                        const parsed = await apiClient.parseVoiceIntake(
                          {
                            transcript: voiceOrderText.trim(),
                            locale:
                              locale === "mr"
                                ? "mr-IN"
                                : locale === "hi"
                                ? "hi-IN"
                                : locale === "kn"
                                ? "kn-IN"
                                : "en-IN",
                          },
                          { role, locale }
                        );
                        const ex = parsed.extracted ?? {};
                        const nextTitle = String(ex.orderTitle || ex.taskName || "").replace(/_/g, " ").trim();
                        if (nextTitle && nextTitle !== "unknown") {
                          setOrderTitle(nextTitle);
                          if (!productName.trim()) setProductName(nextTitle);
                        }
                        const nextQty = ex.quantity ?? ex.quantityDone;
                        if (typeof nextQty === "number" && Number.isFinite(nextQty) && nextQty > 0) {
                          setQuantity(String(Math.round(nextQty)));
                        }
                        if (ex.buyerName) {
                          setBuyerName(String(ex.buyerName));
                        }
                        const unitLower = String(ex.unit || "").toLowerCase();
                        const matchedUnit = STANDARD_UNIT_OPTIONS.find(
                          (u) => u.id === unitLower || u.label.toLowerCase() === unitLower
                        );
                        if (matchedUnit) {
                          setUnitId(matchedUnit.id);
                        } else if (unitLower && unitLower !== "units") {
                          setUnitId("custom");
                          setCustomUnitLabel(unitLower);
                        }
                        setVoiceOrderHint(
                          locale === "mr"
                            ? "फॉर्म मसुदा भरला — कृपया तपशील तपासा."
                            : locale === "hi"
                            ? "फ़ॉर्म भर दिया गया — कृपया विवरण जांचें।"
                            : locale === "kn"
                            ? "ಇನ್‌ಟೇಕ್‌ನಿಂದ ಕರಡು ತುಂಬಲಾಗಿದೆ — ದಯವಿಟ್ಟು ಕೆಳಗಿನ ವಿವರಗಳನ್ನು ಪರಿಶೀಲಿಸಿ."
                            : "Draft filled from intake — please review fields below."
                        );
                      } finally {
                        setVoiceOrderParsing(false);
                      }
                    }}
                    className="h-10 rounded-full border-border-warm bg-white px-4 text-xs font-semibold text-ink-plum hover:bg-canvas-peach"
                  >
                    {locale === "mr"
                      ? "ऑर्डर मसुदा भरा"
                      : locale === "hi"
                      ? "ऑर्डर ड्राफ्ट भरें"
                      : locale === "kn"
                      ? "ಆರ್ಡರ್ ಕರಡು ತುಂಬಿಸಿ"
                      : "Fill Order Draft"}
                  </Button>
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="space-y-1.5 text-sm font-medium text-ink-plum">
                  <span>{copy.form.buyerLabel}</span>
                  <input
                    required
                    value={buyerName}
                    onChange={(e) => setBuyerName(e.target.value)}
                    placeholder={copy.form.buyerPlaceholder}
                    className="h-11 w-full rounded-xl border border-input bg-white px-3 text-sm text-ink-body focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum"
                  />
                </label>
                <label className="space-y-1.5 text-sm font-medium text-ink-plum">
                  <span>{copy.form.orderTitleLabel}</span>
                  <input
                    required
                    value={orderTitle}
                    onChange={(e) => setOrderTitle(e.target.value)}
                    placeholder={copy.form.orderTitlePlaceholder}
                    className="h-11 w-full rounded-xl border border-input bg-white px-3 text-sm text-ink-body focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum"
                  />
                </label>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div className="space-y-1.5 text-sm font-medium text-ink-plum">
                  <span>{copy.form.enterpriseTypeLabel}</span>
                  <Select
                    value={categoryId}
                    onValueChange={(val) => {
                      if (val) handleCategoryChange(val);
                    }}
                  >
                    <SelectTrigger className="h-11 w-full rounded-xl border-input bg-white">
                      <SelectValue>
                        {categoryId === "other"
                          ? copy.form.otherGoodsOption
                          : localizeCategoryLabel(
                              categories.find((c) => c.id === categoryId)?.title ?? categoryId,
                              locale
                            )}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent className="border-border-warm bg-surface-ivory">
                      {categories.map((cat) => (
                        <SelectItem key={cat.id} value={cat.id}>
                          {localizeCategoryLabel(cat.title, locale)}
                        </SelectItem>
                      ))}
                      <SelectItem value="other">{copy.form.otherGoodsOption}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {categoryId === "other" && (
                  <label className="space-y-1.5 text-sm font-medium text-ink-plum">
                    <span>{copy.form.customCategoryLabel}</span>
                    <input
                      value={customCategoryLabel}
                      onChange={(e) => setCustomCategoryLabel(e.target.value)}
                      placeholder={copy.form.customCategoryPlaceholder}
                      className="h-11 w-full rounded-xl border border-input bg-white px-3 text-sm text-ink-body"
                    />
                  </label>
                )}

                <label className="space-y-1.5 text-sm font-medium text-ink-plum">
                  <span>{copy.form.productLabel}</span>
                  <input
                    required
                    value={productName}
                    onChange={(e) => setProductName(e.target.value)}
                    placeholder={copy.form.productPlaceholder}
                    className="h-11 w-full rounded-xl border border-input bg-white px-3 text-sm text-ink-body"
                  />
                </label>

                <label className="space-y-1.5 text-sm font-medium text-ink-plum">
                  <span>{copy.form.dueDateLabel}</span>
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
                  <span>{copy.form.quantityLabel}</span>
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
                  <span>{copy.form.unitLabel}</span>
                  <Select
                    value={unitId}
                    onValueChange={(val) => {
                      if (val) setUnitId(val);
                    }}
                  >
                    <SelectTrigger className="h-11 w-full rounded-xl border-input bg-white">
                      <SelectValue>
                        {unitId === "custom"
                          ? copy.form.customUnitOption
                          : localizeUnitLabel(
                              STANDARD_UNIT_OPTIONS.find((u) => u.id === unitId)?.label ?? unitId,
                              locale
                            )}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent className="border-border-warm bg-surface-ivory">
                      {STANDARD_UNIT_OPTIONS.map((u) => (
                        <SelectItem key={u.id} value={u.id}>
                          {localizeUnitLabel(u.label, locale)} ({localizeUnitLabel(u.abbreviation, locale)})
                        </SelectItem>
                      ))}
                      <SelectItem value="custom">{copy.form.customUnitOption}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {unitId === "custom" ? (
                  <label className="space-y-1.5 text-sm font-medium text-ink-plum">
                    <span>{copy.form.customUnitLabel}</span>
                    <input
                      value={customUnitLabel}
                      onChange={(e) => setCustomUnitLabel(e.target.value)}
                      placeholder={copy.form.customUnitPlaceholder}
                      className="h-11 w-full rounded-xl border border-input bg-white px-3 text-sm text-ink-body"
                    />
                  </label>
                ) : (
                  <label className="space-y-1.5 text-sm font-medium text-ink-plum">
                    <span>{copy.form.quotedValueLabel}</span>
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
                  {copy.form.checklistTitle}
                </p>
                <div className="space-y-2">
                  {checklist.map((chk) => (
                    <div
                      key={chk.id}
                      className="flex items-center justify-between gap-2 rounded-xl bg-surface-ivory px-3 py-2 text-sm"
                    >
                      <span className="min-w-0 flex-1 break-words text-ink-body">{tx(chk.label)}</span>
                      <button
                        type="button"
                        aria-label={`${copy.form.removeCheckPrefix} ${chk.label}`}
                        onClick={() =>
                          setChecklist((prev) => prev.filter((item) => item.id !== chk.id))
                        }
                        className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg p-1.5 text-muted-foreground hover:bg-canvas-peach hover:text-destructive sm:min-h-0 sm:min-w-0"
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
                    placeholder={copy.form.addCheckPlaceholder}
                    className="h-11 flex-1 rounded-xl border border-input bg-white px-3 text-sm text-ink-body"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleAddCheck}
                    className="h-11 rounded-xl border-border-warm bg-surface-ivory px-4 text-ink-plum"
                  >
                    {copy.form.addCheckBtn}
                  </Button>
                </div>
              </div>

              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end sm:gap-3">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setShowForm(false)}
                  className="h-11 rounded-full border-border-warm px-5"
                >
                  {copy.form.cancel}
                </Button>
                <Button
                  type="submit"
                  disabled={submitting}
                  className="h-11 rounded-full bg-accent-terracotta px-6 text-white hover:opacity-95"
                >
                  {submitting ? copy.form.saving : copy.form.saveOrder}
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
                {copy.empty.title}
              </h2>
              <p className="text-sm text-ink-body">
                {copy.empty.description}
              </p>
            </div>
            {canManageOrders && (
              <Button
                onClick={() => setShowForm(true)}
                className="h-11 rounded-full bg-accent-terracotta px-6 text-white"
              >
                {copy.empty.cta}
              </Button>
            )}
          </CardContent>
        </Card>
      ) : displayedOrders.length === 0 ? (
        <Card className="border-border-warm bg-surface-ivory text-center shadow-none">
          <CardContent className="space-y-4 py-10">
            <Sparkles className="mx-auto size-9 text-accent-terracotta" />
            <div className="space-y-1">
              <h2 className="font-sans text-lg font-semibold text-ink-plum">
                {profileCopy.ordersIntegration.noMatchingTitle}
              </h2>
              <p className="text-sm text-ink-body">
                {profileCopy.ordersIntegration.noMatchingDesc}
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setMemberOrderFilter("all")}
                className="h-10 rounded-full border-border-warm px-5 text-ink-plum"
              >
                {profileCopy.ordersIntegration.allOrdersTab} ({orders.length})
              </Button>
              <Button
                variant="outline"
                nativeButton={false}
                render={<Link href="/profile" />}
                className="h-10 rounded-full border-border-warm px-5 text-ink-plum"
              >
                {profileCopy.ordersIntegration.updateProfileCta}
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Orders List */}
          <div className="min-w-0 space-y-4 lg:col-span-5">
            {displayedOrders.map((order) => {
              const active = selectedOrder?.id === order.id;
              const matchesMemberSkill =
                isMember &&
                hasMemberSkills &&
                doesOrderMatchMemberSkills(order, memberSkills);
              return (
                <button
                  key={order.id}
                  type="button"
                  onClick={() => setSelectedOrderId(order.id)}
                  className={`w-full rounded-2xl border p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum sm:p-6 ${
                    active
                      ? "border-accent-terracotta bg-surface-ivory"
                      : "border-border-warm bg-surface-ivory/85 hover:bg-surface-ivory"
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2.5 sm:gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="font-sans text-xs font-medium text-muted-foreground">
                        {order.code} · {localizeCategoryLabel(order.categoryLabel, locale)}
                      </p>
                      <h2 className="mt-1.5 font-sans text-base font-semibold text-ink-plum">
                        {tx(order.title)}
                      </h2>
                      <p className="mt-1 text-xs text-ink-body">{tx(order.buyerName)}</p>
                      {matchesMemberSkill && (
                        <Badge
                          variant="outline"
                          className="mt-2 h-auto border-[#C2DEC8] bg-[#EEF6F0] py-0.5 text-left text-[11px] font-semibold whitespace-normal text-[#244D32]"
                        >
                          <Sparkles className="mr-1 size-3 shrink-0" />
                          {profileCopy.ordersIntegration.matchesSkillBadge}
                        </Badge>
                      )}
                    </div>
                    <Badge
                      variant="outline"
                      className={
                        active
                          ? "h-auto max-w-full border-accent-terracotta bg-accent-terracotta py-0.5 text-left whitespace-normal text-white"
                          : "h-auto max-w-full border-border-warm bg-canvas-peach py-0.5 text-left whitespace-normal text-ink-plum"
                      }
                    >
                      {copy.statusLabels[order.status]}
                    </Badge>
                  </div>
                  <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-border-warm/60 pt-3.5 text-xs text-ink-body">
                    <span className="tabular-nums font-medium">
                      {order.items
                        .map((item) => `${item.quantity} ${localizeUnitLabel(item.unit.label, locale)}`)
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
            <Card className="min-w-0 bg-surface-ivory shadow-none lg:col-span-7">
              <CardHeader className="pb-1">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="font-sans text-xs font-medium text-muted-foreground">
                      {selectedOrder.code} · {copy.details.duePrefix}{" "}
                      {formatShortDate(selectedOrder.dueDate, locale)}
                    </p>
                    <CardTitle className="font-sans text-xl font-bold text-ink-plum sm:text-2xl">
                      {tx(selectedOrder.title)}
                    </CardTitle>
                    {isMember &&
                      hasMemberSkills &&
                      doesOrderMatchMemberSkills(selectedOrder, memberSkills) && (
                        <Badge
                          variant="outline"
                          className="h-auto border-[#C2DEC8] bg-[#EEF6F0] py-0.5 text-left text-xs font-semibold whitespace-normal text-[#244D32]"
                        >
                          <Sparkles className="mr-1 size-3 shrink-0" />
                          {profileCopy.ordersIntegration.matchesSkillBadge}
                        </Badge>
                      )}
                    <CardDescription className="text-ink-body">
                      {copy.details.buyerPrefix}: {tx(selectedOrder.buyerName)} ·{" "}
                      {localizeCategoryLabel(selectedOrder.categoryLabel, locale)}
                    </CardDescription>
                  </div>
                  <div className="w-full rounded-2xl bg-[#F7EAE1]/60 px-4 py-3 text-left sm:w-auto sm:text-right">
                    <p className="text-xs text-muted-foreground">{copy.details.orderValue}</p>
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
                      label={copy.details.workLogged}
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
                      label={copy.details.qualityAccepted}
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
                          <li key={reason}>
                            • {(() => {
                              const staticTranslated = localizeBlockReason(reason, locale);
                              return staticTranslated !== reason ? staticTranslated : tx(reason);
                            })()}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}

                <div className="space-y-4">
                  <h3 className="font-sans text-base font-semibold text-ink-plum">
                    {copy.details.itemsTitle}
                  </h3>
                  {selectedOrder.items.map((item) => {
                    const unitLabel = localizeUnitLabel(item.unit.label, locale);
                    return (
                      <section
                        key={item.id}
                        className="space-y-3 rounded-2xl bg-[#F7EAE1]/45 p-5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <h4 className="font-sans font-semibold text-ink-plum">
                              {tx(item.productName)}
                            </h4>
                            <p className="text-xs text-muted-foreground">
                              {localizeCategoryLabel(item.categoryLabel, locale)}
                            </p>
                          </div>
                          <Badge
                            variant="outline"
                            className="border-border-warm bg-surface-ivory text-ink-plum tabular-nums"
                          >
                            {item.quantity} {unitLabel}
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
                              <span>{tx(check.label)}</span>
                              {check.required && (
                                <span className="text-[11px] font-medium text-muted-foreground">
                                  {copy.details.requiredTag}
                                </span>
                              )}
                            </div>
                          ))}
                        </div>
                      </section>
                    );
                  })}
                </div>

                <div className="grid grid-cols-1 gap-2.5 pt-1 sm:grid-cols-2">
                  {isChecker ? (
                    <Button
                      data-testid="open-quality-inspection-btn"
                      className="min-h-11 h-auto w-full rounded-full bg-accent-terracotta px-5 py-2 whitespace-normal text-center text-white hover:opacity-95"
                      nativeButton={false}
                      render={<Link href="/quality" />}
                    >
                      <CheckSquare className="size-4 shrink-0" />
                      {copy.details.openQualityInspection}
                    </Button>
                  ) : (
                    <>
                      {canManageOrders && (
                        <Button
                          variant="outline"
                          className="min-h-11 h-auto w-full rounded-full border-border-warm px-5 py-2 whitespace-normal text-center text-ink-plum hover:bg-canvas-peach"
                          nativeButton={false}
                          render={<Link href="/costing" />}
                        >
                          {copy.details.openCostCalc}
                        </Button>
                      )}
                      {isMember && (
                        <Button
                          variant="outline"
                          className="min-h-11 h-auto w-full rounded-full border-border-warm px-5 py-2 whitespace-normal text-center text-ink-plum hover:bg-canvas-peach"
                          nativeButton={false}
                          render={<Link href="/work-log" />}
                        >
                          {locale === "mr"
                            ? "काम नोंदवा"
                            : locale === "hi"
                            ? "काम दर्ज करें"
                            : locale === "kn"
                            ? "ಪೂರ್ಣಗೊಂಡ ಕೆಲಸವನ್ನು ದಾಖಲಿಸಿ"
                            : "Log Completed Work"}
                        </Button>
                      )}
                      <Button
                        className="min-h-11 h-auto w-full rounded-full bg-accent-terracotta px-5 py-2 whitespace-normal text-center text-white hover:opacity-95"
                        nativeButton={false}
                        render={<Link href="/payouts" />}
                      >
                        {copy.details.viewPayoutStatus}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        data-testid="share-order-quote-btn"
                        onClick={() =>
                          setActiveSlip({
                            kind: "quote",
                            orderCode: selectedOrder.code,
                            title: tx(selectedOrder.title),
                            buyerName: tx(selectedOrder.buyerName),
                            shgName: userProfile?.shg_name || groupName || undefined,
                            defaultUpiId: userProfile?.group_upi_id || undefined,
                            categoryLabel: localizeCategoryLabel(selectedOrder.categoryLabel, locale),
                            dueDate: formatShortDate(selectedOrder.dueDate, locale),
                            quantitySummary: selectedOrder.items
                              .map((it) => `${it.quantity} ${localizeUnitLabel(it.unit.label, locale)}`)
                              .join(" + "),
                            totalAmountInr: formatInrAmount(selectedOrder.totalAmount),
                            lines: selectedOrder.items.map((it) => ({
                              label: tx(it.productName),
                              value: `${it.quantity} ${localizeUnitLabel(it.unit.label, locale)}`,
                            })),
                            footerNote: `${copy.details.statusPrefix}: ${copy.statusLabels[selectedOrder.status]}.`,
                          })
                        }
                        className="min-h-11 h-auto w-full rounded-full border-border-warm px-5 py-2 whitespace-normal text-center text-ink-plum hover:bg-canvas-peach"
                      >
                        <Share2 className="size-4 shrink-0" />
                        {copy.details.shareQuote}
                      </Button>
                    </>
                  )}
                  <div ref={buyerMenuRef} className="relative">
                    <Button
                      type="button"
                      variant="outline"
                      data-testid="open-buyer-milestone-btn"
                      aria-expanded={buyerMenuOpen}
                      aria-haspopup="menu"
                      onClick={() => setBuyerMenuOpen((prev) => !prev)}
                      className="h-11 w-full justify-between rounded-full border-border-warm px-5 text-ink-plum hover:bg-canvas-peach"
                    >
                      <span className="inline-flex items-center gap-2 truncate">
                        <ExternalLink className="size-4 shrink-0" />
                        <span className="truncate">{copy.details.buyerMilestoneLink}</span>
                      </span>
                      <ChevronDown
                        className={`size-4 shrink-0 transition-transform ${
                          buyerMenuOpen ? "rotate-180" : ""
                        }`}
                      />
                    </Button>
                    {buyerMenuOpen && (
                      <div
                        role="menu"
                        data-testid="buyer-milestone-popover"
                        className="absolute right-0 bottom-full z-20 mb-2 w-full min-w-0 max-w-[calc(100vw-2rem)] space-y-1 rounded-2xl border border-border-warm bg-surface-ivory p-1.5 shadow-lg sm:w-auto sm:min-w-[230px]"
                      >
                        <Link
                          href={selectedOrderBuyerPath}
                          role="menuitem"
                          data-testid="buyer-menu-open-portal"
                          onClick={() => setBuyerMenuOpen(false)}
                          className="flex min-h-11 w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-ink-plum transition-colors hover:bg-canvas-peach"
                        >
                          <ExternalLink className="size-4 shrink-0 text-accent-terracotta" />
                          <span>{copy.details.openBuyerPortal}</span>
                        </Link>
                        <button
                          type="button"
                          role="menuitem"
                          data-testid="share-buyer-link-sms-btn"
                          onClick={async () => {
                            const fullUrl =
                              typeof window !== "undefined"
                                ? `${window.location.origin}${selectedOrderBuyerPath}`
                                : selectedOrderBuyerPath;
                            const smsBody = buildBuyerLinkSmsText(
                              {
                                orderCode: selectedOrder.code,
                                title: tx(selectedOrder.title),
                                buyerName: tx(selectedOrder.buyerName),
                                url: fullUrl,
                              },
                              locale
                            );
                            setBuyerMenuOpen(false);
                            await triggerSmsShare({ body: smsBody });
                            showActionFeedback(smsCopy.smsReadyToast);
                          }}
                          className="flex min-h-11 w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-ink-plum transition-colors hover:bg-[#FBF2DB]"
                        >
                          <MessageSquare className="size-4 shrink-0 text-accent-terracotta" />
                          <span>{copy.details.sendLinkViaSms}</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          data-testid="buyer-menu-copy-link"
                          onClick={async () => {
                            const fullUrl =
                              typeof window !== "undefined"
                                ? `${window.location.origin}${selectedOrderBuyerPath}`
                                : selectedOrderBuyerPath;
                            setBuyerMenuOpen(false);
                            await copyTextToClipboard(fullUrl);
                            showActionFeedback(copy.details.linkCopiedToast);
                          }}
                          className="flex min-h-11 w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-ink-plum transition-colors hover:bg-canvas-peach"
                        >
                          <Copy className="size-4 shrink-0 text-muted-foreground" />
                          <span>{copy.details.copyBuyerLink}</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
                {smsNotice && (
                  <p
                    role="status"
                    data-testid="orders-sms-feedback"
                    className="text-xs font-medium text-[#244D32]"
                  >
                    {smsNotice}
                  </p>
                )}
              </CardContent>
            </Card>
          )}
        </div>
      )}

      <ShareSlipModal slip={activeSlip} onClose={() => setActiveSlip(null)} />

      {/* Leader SHG Member Roster & Phone Onboarding */}
      {role === "leader" && (
        <Card
          data-testid="shg-member-roster-card"
          className="rounded-3xl border-border-warm bg-surface-ivory shadow-none"
        >
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <CardTitle className="font-serif text-lg text-ink-plum">
                {locale === "mr"
                  ? "बचत गट सदस्य व मोबाईल नोंदणी"
                  : locale === "hi"
                  ? "समूह सदस्य और मोबाइल पंजीकरण"
                  : locale === "kn"
                  ? "SHG ತಂಡದ ಪಟ್ಟಿ ಮತ್ತು ಫೋನ್ ನೋಂದಣಿ"
                  : "SHG Team Roster & Phone Onboarding"}
              </CardTitle>
              <CardDescription className="text-xs text-ink-body">
                {locale === "mr"
                  ? "SMS OTP प्रवेशासाठी सदस्यांचे मोबाईल नंबर जोडा, क्षमता पहा किंवा रजा नोंदवा."
                  : locale === "hi"
                  ? "SMS OTP लॉगिन के लिए सदस्यों के मोबाइल नंबर जोड़ें, क्षमता देखें या छुट्टी अपडेट करें।"
                  : locale === "kn"
                  ? "ಪರಿಶೀಲಿತ SMS OTP ಲಾಗಿನ್‌ಗಾಗಿ ಸದಸ್ಯರ ಮೊಬೈಲ್ ಸಂಖ್ಯೆಗಳನ್ನು ಸೇರಿಸಿ, ಉಳಿದ ಸಾಮರ್ಥ್ಯವನ್ನು ಟ್ರ್ಯಾಕ್ ಮಾಡಿ ಅಥವಾ ರಜೆ ಗುರುತಿಸಿ."
                  : "Add member mobile numbers for verified SMS OTP login, track remaining capacity, or mark leave."}
              </CardDescription>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid="toggle-add-member-btn"
              onClick={() => setShowMemberForm((prev) => !prev)}
              className="min-h-11 rounded-full border-border-warm px-4 text-xs font-semibold text-ink-plum sm:h-9 sm:min-h-0"
            >
              <Plus className="size-3.5" />
              <span>
                {locale === "mr"
                  ? "नवीन सदस्य जोडा"
                  : locale === "hi"
                  ? "नया सदस्य जोड़ें"
                  : locale === "kn"
                  ? "ಸದಸ್ಯರನ್ನು ಸೇರಿಸಿ"
                  : "Add Member"}
              </span>
            </Button>
          </CardHeader>
          <CardContent className="space-y-4">
            {showMemberForm && (
              <form
                data-testid="add-member-form"
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!newMemberName.trim() || memberSaving) return;
                  setMemberSaving(true);
                  setMemberFeedback(null);
                  try {
                    const created = await apiClient.createMember(
                      {
                        name: newMemberName.trim(),
                        role: newMemberRole,
                        mobileNumber: newMemberMobile.trim() || undefined,
                        skills: newMemberSkills
                          .split(",")
                          .map((s) => s.trim())
                          .filter(Boolean),
                        availableCapacity: Math.max(0, Number(newMemberCapacity) || 30),
                        language: locale,
                      },
                      { role, locale }
                    );
                    setMembers((prev) => [...prev, created]);
                    setNewMemberName("");
                    setNewMemberMobile("");
                    setShowMemberForm(false);
                    setMemberFeedback(
                      locale === "mr"
                        ? `${created.name} यांची बचत गट यादीत नोंद झाली.`
                        : locale === "hi"
                        ? `${created.name} को समूह सूची में जोड़ा गया।`
                        : locale === "kn"
                        ? `${created.name} ಅವರನ್ನು SHG ಪಟ್ಟಿಗೆ ಸೇರಿಸಲಾಗಿದೆ.`
                        : `Added ${created.name} to SHG roster.`
                    );
                  } catch (err) {
                    setMemberFeedback(
                      err instanceof Error
                        ? err.message
                        : locale === "mr"
                        ? "सदस्य जोडता आला नाही."
                        : locale === "hi"
                        ? "सदस्य जोड़ा नहीं जा सका।"
                        : locale === "kn"
                        ? "ಸದಸ್ಯರನ್ನು ಸೇರಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ."
                        : "Could not add member."
                    );
                  } finally {
                    setMemberSaving(false);
                  }
                }}
                className="grid gap-3 rounded-2xl border border-border-warm bg-canvas-peach/45 p-4 sm:grid-cols-2 lg:grid-cols-5"
              >
                <input
                  type="text"
                  required
                  value={newMemberName}
                  onChange={(e) => setNewMemberName(e.target.value)}
                  placeholder={
                    locale === "mr"
                      ? "सदस्याचे नाव"
                      : locale === "hi"
                      ? "सदस्य का नाम"
                      : locale === "kn"
                      ? "ಸದಸ್ಯರ ಹೆಸರು"
                      : "Member name"
                  }
                  className="h-11 rounded-xl border border-border-warm bg-white px-3 text-xs text-ink-plum sm:h-9"
                />
                <input
                  type="tel"
                  inputMode="tel"
                  value={newMemberMobile}
                  onChange={(e) => setNewMemberMobile(e.target.value)}
                  placeholder={
                    locale === "mr"
                      ? "१०-अंकी मोबाईल नंबर"
                      : locale === "hi"
                      ? "10 अंकों का मोबाइल नंबर"
                      : locale === "kn"
                      ? "10-ಅಂಕಿಯ ಮೊಬೈಲ್"
                      : "10-digit mobile"
                  }
                  className="h-11 rounded-xl border border-border-warm bg-white px-3 text-xs text-ink-plum sm:h-9"
                />
                <select
                  value={newMemberRole}
                  onChange={(e) =>
                    setNewMemberRole(e.target.value as "member" | "checker" | "leader")
                  }
                  className="h-11 w-full rounded-xl border border-border-warm bg-white px-2.5 text-xs text-ink-plum sm:h-9"
                >
                  <option value="member">
                    {locale === "mr" ? "सदस्य" : locale === "hi" ? "सदस्य" : locale === "kn" ? "ಸದಸ್ಯ" : "Member"}
                  </option>
                  <option value="checker">
                    {locale === "mr"
                      ? "गुणवत्ता तपासनीस"
                      : locale === "hi"
                      ? "गुणवत्ता जांचकर्ता"
                      : locale === "kn"
                      ? "ಗುಣಮಟ್ಟ ಪರಿಶೀಲಕರು"
                      : "Quality Checker"}
                  </option>
                  <option value="leader">
                    {locale === "mr" ? "गट प्रमुख" : locale === "hi" ? "समूह प्रमुख" : locale === "kn" ? "ನಾಯಕಿ" : "Leader"}
                  </option>
                </select>
                <input
                  type="text"
                  value={newMemberSkills}
                  onChange={(e) => setNewMemberSkills(e.target.value)}
                  placeholder={
                    locale === "mr"
                      ? "कौशल्ये (स्वल्पविरामाने विभक्त)"
                      : locale === "hi"
                      ? "कौशल (कॉमा से अलग)"
                      : locale === "kn"
                      ? "ಕೌಶಲ್ಯಗಳು (ಕಾಮಾದಿಂದ ಬೇರ್ಪಡಿಸಿ)"
                      : "Skills (comma separated)"
                  }
                  className="h-11 rounded-xl border border-border-warm bg-white px-3 text-xs text-ink-plum sm:h-9"
                />
                <div className="flex items-center gap-2 sm:col-span-2 lg:col-span-1">
                  <input
                    type="number"
                    min={0}
                    value={newMemberCapacity}
                    onChange={(e) => setNewMemberCapacity(e.target.value)}
                    aria-label={
                      locale === "mr"
                        ? "दैनिक क्षमता"
                        : locale === "hi"
                        ? "दैनिक क्षमता"
                        : locale === "kn"
                        ? "ದೈನಂದಿನ ಸಾಮರ್ಥ್ಯ"
                        : "Daily capacity"
                    }
                    className="h-11 w-20 rounded-xl border border-border-warm bg-white px-2.5 text-xs text-ink-plum sm:h-9"
                  />
                  <Button
                    type="submit"
                    size="sm"
                    disabled={memberSaving}
                    className="h-11 flex-1 rounded-full bg-accent-terracotta text-xs text-white sm:h-9"
                  >
                    {locale === "mr" ? "जतन करा" : locale === "hi" ? "सहेजें" : locale === "kn" ? "ಉಳಿಸಿ" : "Save"}
                  </Button>
                </div>
              </form>
            )}

            {memberFeedback && (
              <p className="text-xs font-medium text-ink-plum">{memberFeedback}</p>
            )}

            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {members.map((m) => (
                <div
                  key={m.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border-warm bg-white p-3 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-ink-plum">{m.name}</p>
                    <p className="text-[11px] text-ink-body">
                      {m.role === "leader"
                        ? locale === "mr"
                          ? "गट प्रमुख"
                          : locale === "hi"
                          ? "समूह प्रमुख"
                          : locale === "kn"
                          ? "ನಾಯಕಿ"
                          : "Leader"
                        : m.role === "checker"
                        ? locale === "mr"
                          ? "गुणवत्ता तपासनीस"
                          : locale === "hi"
                          ? "गुणवत्ता जांचकर्ता"
                          : locale === "kn"
                          ? "ಗುಣಮಟ್ಟ ಪರಿಶೀಲಕರು"
                          : "Quality Checker"
                        : locale === "mr"
                        ? "सदस्य"
                        : locale === "hi"
                        ? "सदस्य"
                        : locale === "kn"
                        ? "ಸದಸ್ಯ"
                        : "Member"}{" "}
                      ·{" "}
                      {m.mobileNumber ??
                        (locale === "mr"
                          ? "फोन नाही"
                          : locale === "hi"
                          ? "फ़ोन नहीं"
                          : locale === "kn"
                          ? "ಫೋನ್ ಇಲ್ಲ"
                          : "No phone")}{" "}
                      ·{" "}
                      {locale === "mr"
                        ? "क्षमता"
                        : locale === "hi"
                        ? "क्षमता"
                        : locale === "kn"
                        ? "ಸಾಮರ್ಥ್ಯ"
                        : "Cap"}{" "}
                      {m.remainingCapacity}/{m.availableCapacity}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      className="min-h-11 px-3 sm:min-h-6 sm:px-2"
                      onClick={async () => {
                        const updated = await apiClient
                          .updateMember(
                            m.id,
                            { isAvailable: !m.isAvailable },
                            { role, locale }
                          )
                          .catch(() => null);
                        if (updated) {
                          setMembers((prev) =>
                            prev.map((row) => (row.id === m.id ? updated : row))
                          );
                        }
                      }}
                    >
                      {m.isAvailable
                        ? locale === "mr"
                          ? "कामावर उपलब्ध"
                          : locale === "hi"
                          ? "ड्यूटी पर"
                          : locale === "kn"
                          ? "ಕರ್ತವ್ಯದಲ್ಲಿ"
                          : "On Duty"
                        : locale === "mr"
                        ? "रजेवर"
                        : locale === "hi"
                        ? "छुट्टी पर"
                        : locale === "kn"
                        ? "ರಜೆಯಲ್ಲಿ"
                        : "On Leave"}
                    </Button>
                    {m.role !== "leader" && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="xs"
                        className="min-h-11 min-w-11 sm:min-h-6 sm:min-w-6"
                        aria-label={
                          locale === "mr"
                            ? `${m.name} निष्क्रिय करा`
                            : locale === "hi"
                            ? `${m.name} को निष्क्रिय करें`
                            : locale === "kn"
                            ? `${m.name} ಅವರನ್ನು ನಿಷ್ಕ್ರಿಯಗೊಳಿಸಿ`
                            : `Deactivate ${m.name}`
                        }
                        onClick={async () => {
                          const removed = await apiClient
                            .deactivateMember(m.id, { role, locale })
                            .catch(() => null);
                          if (removed) {
                            setMembers((prev) => prev.filter((row) => row.id !== m.id));
                          }
                        }}
                      >
                        <Trash2 className="size-3.5 text-destructive" />
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
