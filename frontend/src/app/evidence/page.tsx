"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Image from "next/image";
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  RefreshCw,
} from "lucide-react";
import { OfflineQueueBanner } from "@/components/offline/OfflineQueueBanner";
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
import { apiClient } from "@/lib/api";
import { EXECUTION_COPY } from "@/lib/execution-i18n";
import { formatTimeAgoOrClock } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { buildIdempotencyKey, enqueueOfflineItem } from "@/lib/offline-queue";
import { useRole } from "@/lib/role-context";
import type { EvidenceCategory, EvidenceRecord, Order } from "@/types/api";

const EVIDENCE_CATEGORIES: EvidenceCategory[] = [
  "production",
  "quality",
  "packaging",
  "dispatch",
];

async function compressImageToDataUrl(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const maxWidth = 960;
  const scale = bitmap.width > maxWidth ? maxWidth / bitmap.width : 1;
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    bitmap.close();
    throw new Error("Canvas unavailable");
  }
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.72);
}

export default function EvidencePage() {
  const { locale } = useI18n();
  const { role } = useRole();
  const copy = EXECUTION_COPY[locale];

  const [orders, setOrders] = useState<Order[]>([]);
  const [selectedOrderId, setSelectedOrderId] = useState<string>("all");
  const [filterCategory, setFilterCategory] = useState<"all" | EvidenceCategory>(
    "all"
  );
  const [evidenceList, setEvidenceList] = useState<EvidenceRecord[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [simulatedOffline, setSimulatedOffline] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Upload form state
  const [formOrderId, setFormOrderId] = useState<string>("");
  const [title, setTitle] = useState<string>("");
  const [category, setCategory] = useState<EvidenceCategory>("packaging");
  const [capturedBy, setCapturedBy] = useState<string>("Sunita Tai");
  const [notes, setNotes] = useState<string>("");
  const [previewDataUrl, setPreviewDataUrl] = useState<string>("");

  const loadEvidenceData = useCallback(
    async (orderFilter?: string) => {
      setLoading(true);
      setErrorMessage(null);
      try {
        const targetFilter = orderFilter ?? selectedOrderId;
        const [orderList, items] = await Promise.all([
          apiClient.listOrders({ role, locale }),
          apiClient.listEvidence(
            targetFilter && targetFilter !== "all" ? targetFilter : undefined,
            { role, locale }
          ),
        ]);
        setOrders(orderList);
        if (orderList.length > 0 && !formOrderId) {
          setFormOrderId(orderList[0].id);
        }
        setEvidenceList(items);
      } catch (err) {
        setErrorMessage(
          err instanceof Error ? err.message : "Could not load evidence items."
        );
      } finally {
        setLoading(false);
      }
    },
    [formOrderId, locale, role, selectedOrderId]
  );

  useEffect(() => {
    let active = true;
    const init = async () => {
      try {
        const [orderList, items] = await Promise.all([
          apiClient.listOrders({ role, locale }),
          apiClient.listEvidence(undefined, { role, locale }),
        ]);
        if (!active) return;
        setOrders(orderList);
        if (orderList.length > 0) {
          setFormOrderId(orderList[0].id);
        }
        setEvidenceList(items);
      } catch (err) {
        if (!active) return;
        setErrorMessage(
          err instanceof Error ? err.message : "Could not load evidence items."
        );
      } finally {
        if (active) setLoading(false);
      }
    };
    void init();
    return () => {
      active = false;
    };
  }, [locale, role]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMessage(null);
    try {
      const compressed = await compressImageToDataUrl(file);
      setPreviewDataUrl(compressed);
    } catch {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === "string") {
          setPreviewDataUrl(reader.result);
        }
      };
      reader.readAsDataURL(file);
    }
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMessage(null);
    setStatusMessage(null);

    const targetOrderId = formOrderId || orders[0]?.id;
    if (!targetOrderId || !title.trim() || !capturedBy.trim()) {
      setErrorMessage(copy.evidence.validationError);
      return;
    }

    const payload = {
      orderId: targetOrderId,
      title: title.trim(),
      category,
      capturedBy: capturedBy.trim(),
      notes: notes.trim() || undefined,
      imageDataUrl: previewDataUrl || "/images/shg-food.jpg",
    };

    const isOffline =
      simulatedOffline ||
      (typeof navigator !== "undefined" && !navigator.onLine);

    setSubmitting(true);
    try {
      if (isOffline) {
        const key = buildIdempotencyKey("evidence_proof", targetOrderId, {
          title: payload.title,
          category: payload.category,
          bucket: Math.floor(Date.now() / 1000),
        });
        await enqueueOfflineItem({
          actionType: "evidence_proof",
          endpoint: "/api/evidence",
          payload,
          idempotencyKey: key,
        });
        setStatusMessage(copy.evidence.queuedOffline);
        setTitle("");
        setNotes("");
        setPreviewDataUrl("");
        return;
      }

      await apiClient.submitEvidence(payload, { role, locale });
      setStatusMessage(copy.evidence.uploadedSuccess);
      setTitle("");
      setNotes("");
      setPreviewDataUrl("");
      await loadEvidenceData(selectedOrderId);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Could not save photo proof."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const visibleItems = useMemo(() => {
    if (filterCategory === "all") return evidenceList;
    return evidenceList.filter((item) => item.category === filterCategory);
  }, [evidenceList, filterCategory]);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="flex size-12 shrink-0 items-center justify-center rounded-2xl border border-border-warm bg-surface-ivory text-accent-terracotta">
            <Camera className="size-6" />
          </div>
          <div>
            <h1 className="font-sans text-2xl font-bold tracking-tight text-ink-plum sm:text-3xl">
              {copy.evidence.title}
            </h1>
            <p className="mt-1 max-w-2xl text-sm text-ink-body">
              {copy.evidence.subtitle}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Select
            value={selectedOrderId}
            onValueChange={(val) => {
              if (val) {
                setSelectedOrderId(val);
                void loadEvidenceData(val);
              }
            }}
          >
            <SelectTrigger
              aria-label={copy.common.selectOrder}
              className="h-11 min-w-[220px] rounded-full border-border-warm bg-surface-ivory px-4 text-ink-plum"
            >
              <SelectValue placeholder={copy.common.selectOrder} />
            </SelectTrigger>
            <SelectContent className="border-border-warm bg-surface-ivory">
              <SelectItem value="all">All Orders</SelectItem>
              {orders.map((order) => (
                <SelectItem key={order.id} value={order.id}>
                  {order.code} — {order.title}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            type="button"
            variant="outline"
            size="lg"
            onClick={() => void loadEvidenceData(selectedOrderId)}
            className="h-11 rounded-full border-border-warm bg-surface-ivory px-4 text-ink-plum hover:bg-surface-ivory/80"
          >
            <RefreshCw className="size-4" />
            {copy.common.refresh}
          </Button>
        </div>
      </div>

      <OfflineQueueBanner
        simulatedOffline={simulatedOffline}
        onToggleSimulatedOffline={setSimulatedOffline}
      />

      {statusMessage && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center gap-2 rounded-2xl border border-border-warm bg-surface-ivory px-4 py-3 text-sm font-medium text-ink-plum"
        >
          <CheckCircle2 className="size-4 shrink-0 text-accent-terracotta" />
          <span>{statusMessage}</span>
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-2xl border border-destructive/40 bg-surface-ivory px-4 py-3 text-sm font-medium text-destructive"
        >
          <AlertCircle className="size-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="border-border-warm bg-surface-ivory shadow-none lg:col-span-5">
          <CardHeader>
            <CardTitle className="font-sans text-lg font-semibold text-ink-plum">
              {copy.evidence.formTitle}
            </CardTitle>
            <CardDescription className="text-xs text-ink-body">
              {copy.evidence.photoHelp}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4">
              {orders.length > 0 && (
                <div className="space-y-1.5">
                  <label
                    htmlFor="ev-order"
                    className="block text-sm font-medium text-ink-plum"
                  >
                    {copy.common.selectOrder}
                  </label>
                  <select
                    id="ev-order"
                    name="orderId"
                    value={formOrderId}
                    onChange={(e) => setFormOrderId(e.target.value)}
                    className="min-h-12 w-full rounded-xl border border-border-warm bg-canvas-peach/40 px-3.5 text-base text-ink-plum"
                  >
                    {orders.map((order) => (
                      <option key={order.id} value={order.id}>
                        {order.code} — {order.title}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="space-y-1.5">
                <label
                  htmlFor="ev-title"
                  className="block text-sm font-medium text-ink-plum"
                >
                  {copy.evidence.titleLabel}
                </label>
                <input
                  id="ev-title"
                  name="title"
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={copy.evidence.titlePlaceholder}
                  className="min-h-12 w-full rounded-xl border border-border-warm bg-canvas-peach/40 px-3.5 text-base text-ink-plum"
                />
              </div>

              <fieldset className="space-y-2">
                <legend className="text-sm font-medium text-ink-plum">
                  {copy.evidence.categoryLabel}
                </legend>
                <div className="grid grid-cols-2 gap-2">
                  {EVIDENCE_CATEGORIES.map((cat) => (
                    <label
                      key={cat}
                      htmlFor={`ev-cat-${cat}`}
                      className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-border-warm bg-canvas-peach/35 px-3 text-sm text-ink-plum"
                    >
                      <input
                        id={`ev-cat-${cat}`}
                        name="category"
                        type="radio"
                        value={cat}
                        checked={category === cat}
                        onChange={() => setCategory(cat)}
                        className="size-4 accent-[#C9736D]"
                      />
                      <span>{copy.evidence.categories[cat]}</span>
                    </label>
                  ))}
                </div>
              </fieldset>

              <div className="space-y-1.5">
                <label
                  htmlFor="ev-captured-by"
                  className="block text-sm font-medium text-ink-plum"
                >
                  {copy.evidence.capturedByLabel}
                </label>
                <input
                  id="ev-captured-by"
                  name="capturedBy"
                  type="text"
                  required
                  value={capturedBy}
                  onChange={(e) => setCapturedBy(e.target.value)}
                  className="min-h-12 w-full rounded-xl border border-border-warm bg-canvas-peach/40 px-3.5 text-base text-ink-plum"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="ev-photo"
                  className="block text-sm font-medium text-ink-plum"
                >
                  {copy.evidence.photoLabel}
                </label>
                <input
                  id="ev-photo"
                  name="photo"
                  type="file"
                  accept="image/*"
                  capture="environment"
                  aria-describedby="ev-photo-help"
                  onChange={handleFileChange}
                  className="block min-h-12 w-full rounded-xl border border-border-warm bg-canvas-peach/40 p-2.5 text-sm text-ink-plum file:mr-3 file:rounded-full file:border-0 file:bg-accent-terracotta file:px-4 file:py-1.5 file:text-xs file:font-semibold file:text-white"
                />
                <p id="ev-photo-help" className="text-xs text-muted-foreground">
                  {copy.evidence.photoHelp}
                </p>
                {previewDataUrl && (
                  <div className="relative mt-2 h-40 w-full overflow-hidden rounded-2xl border border-border-warm">
                    <Image
                      src={previewDataUrl}
                      alt={title || "Uploaded batch preview"}
                      fill
                      unoptimized
                      className="object-cover"
                    />
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="ev-notes"
                  className="block text-sm font-medium text-ink-plum"
                >
                  {copy.evidence.notesLabel}
                </label>
                <textarea
                  id="ev-notes"
                  name="notes"
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={copy.evidence.notesPlaceholder}
                  className="w-full rounded-xl border border-border-warm bg-canvas-peach/40 p-3 text-base text-ink-plum"
                />
              </div>

              <Button
                type="submit"
                disabled={submitting || orders.length === 0}
                className="min-h-12 w-full rounded-full bg-accent-terracotta px-6 text-base font-semibold text-white hover:opacity-95"
              >
                {submitting ? copy.evidence.submittingBtn : copy.evidence.submitBtn}
              </Button>
            </form>
          </CardContent>
        </Card>

        <div className="space-y-4 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-sans text-lg font-semibold text-ink-plum">
              {copy.evidence.galleryTitle} ({visibleItems.length})
            </h2>
            <div className="flex flex-wrap gap-1.5">
              {(["all", ...EVIDENCE_CATEGORIES] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setFilterCategory(cat)}
                  className={`min-h-9 rounded-full px-3.5 text-xs font-semibold transition-colors ${
                    filterCategory === cat
                      ? "bg-accent-terracotta text-white"
                      : "border border-border-warm bg-surface-ivory text-ink-plum hover:bg-canvas-peach"
                  }`}
                >
                  {copy.evidence.categories[cat]}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <p className="text-sm text-ink-body">{copy.common.loading}</p>
          ) : visibleItems.length === 0 ? (
            <Card className="border-border-warm bg-surface-ivory shadow-none">
              <CardContent className="p-6 text-sm text-ink-body">
                {copy.evidence.emptyGallery}
              </CardContent>
            </Card>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {visibleItems.map((item) => (
                <Card
                  key={item.id}
                  className="overflow-hidden border-border-warm bg-surface-ivory shadow-none"
                >
                  {item.imageDataUrl && (
                    <div className="relative h-44 w-full bg-canvas-peach">
                      <Image
                        src={item.imageDataUrl}
                        alt={item.title}
                        fill
                        unoptimized
                        className="object-cover"
                      />
                    </div>
                  )}
                  <CardContent className="space-y-2 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-sans text-base font-semibold text-ink-plum">
                        {item.title}
                      </h3>
                      <Badge
                        variant="outline"
                        className="shrink-0 border-border-warm bg-canvas-peach/50 text-[11px] text-ink-plum"
                      >
                        {copy.evidence.categories[item.category]}
                      </Badge>
                    </div>
                    {item.orderTitle && (
                      <p className="text-xs font-medium text-accent-terracotta">
                        {item.orderTitle}
                      </p>
                    )}
                    {item.notes && (
                      <p className="text-xs leading-relaxed text-ink-body">
                        {item.notes}
                      </p>
                    )}
                    <p className="text-[11px] text-muted-foreground">
                      {item.capturedBy} · {formatTimeAgoOrClock(item.createdAt)}
                    </p>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
