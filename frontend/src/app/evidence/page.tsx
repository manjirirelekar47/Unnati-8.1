"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import {
  AlertCircle,
  AlertTriangle,
  Award,
  Camera,
  CheckCircle2,
  ImagePlus,
  RefreshCw,
  Send,
  Sparkles,
  Upload,
  Volume2,
  VolumeX,
  WifiOff,
} from "lucide-react";
import { AsymmetricPhotoFrame } from "@/components/design-system/AsymmetricPhotoFrame";
import { EditorialCard } from "@/components/design-system/EditorialCard";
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
import { apiClient, isMockModeEnabled, isOfflineOrTransientError } from "@/lib/api";
import { useTranslatedTextLookup } from "@/lib/dynamic-translate";
import {
  buildEvidenceReadbackSentence,
  compressImageOnCanvas,
  computeCompressionStats,
  createDemoCompressedPhoto,
  DEFAULT_MAX_IMAGE_DIMENSION,
  EVIDENCE_COPY,
  formatBandwidthSaved,
  resolveProofUploaderRole,
  validateEvidencePhotoBudget,
  type CompressedPhotoResult,
  type EvidenceProofCategory,
} from "@/lib/evidence-scorecard";
import { type Locale, useI18n } from "@/lib/i18n";
import { MOCK_ORDERS, MOCK_READINESS } from "@/lib/mock-data";
import { buildIdempotencyKey, enqueueOfflineItem } from "@/lib/offline-queue";
import { useRole } from "@/lib/role-context";
import {
  usePageReadAloud,
  useReadAloud,
} from "@/lib/read-aloud-context";
import type { Order, OrderReadiness } from "@/types/api";

interface SavedEvidenceItem {
  id: string;
  orderId: string;
  orderTitle: string;
  proofType: EvidenceProofCategory;
  caption: string;
  photo: CompressedPhotoResult;
  queuedOffline: boolean;
  uploadedByRole?: string;
  timestamp: string;
}

const THUMB_CACHE_KEY = "unnati_evidence_thumb_cache_v1";

function thumbCacheEntryKey(orderId: string, fileName: string, compressedBytes: number): string {
  return `${orderId}::${fileName}::${compressedBytes}`;
}

function readCachedProofThumbnails(): Record<
  string,
  { dataUrl: string; uploadedByRole?: string }
> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(THUMB_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === "object"
      ? (parsed as Record<string, { dataUrl: string; uploadedByRole?: string }>)
      : {};
  } catch {
    return {};
  }
}

function writeCachedProofThumbnail(
  orderId: string,
  fileName: string,
  compressedBytes: number,
  dataUrl: string,
  uploadedByRole?: string
): void {
  if (typeof window === "undefined" || !dataUrl) return;
  const current = readCachedProofThumbnails();
  const key = thumbCacheEntryKey(orderId, fileName, compressedBytes);
  const next: Record<string, { dataUrl: string; uploadedByRole?: string }> = {
    ...current,
    [key]: { dataUrl, uploadedByRole },
  };
  let keys = Object.keys(next);
  while (keys.length > 15) {
    delete next[keys[0]];
    keys = Object.keys(next);
  }
  while (keys.length > 0) {
    try {
      window.localStorage.setItem(THUMB_CACHE_KEY, JSON.stringify(next));
      return;
    } catch {
      const evictKey = keys.find((k) => k !== key);
      if (!evictKey) {
        return;
      }
      delete next[evictKey];
      keys = Object.keys(next);
    }
  }
}

function fallbackThumbnailForProof(proofType: EvidenceProofCategory): string {
  if (proofType === "packaging") return "/images/shg-food.jpg";
  if (proofType === "dispatch_receipt") return "/images/shg-crafts.jpg";
  return "/images/shg-garments.jpg";
}

const VOICE_LOCALE_MAP: Record<Locale, string> = {
  mr: "mr-IN",
  hi: "hi-IN",
  kn: "kn-IN",
  en: "en-IN",
};

const SEEDED_PROOF_GALLERY: Array<{
  id: string;
  proofType: EvidenceProofCategory;
  orderTitle: string;
  caption: string;
  imageSrc: string;
  kb: number;
}> = [
  {
    id: "seed-proof-1",
    proofType: "batch_completion",
    orderTitle: "Hand-Printed Cotton Tote Sets",
    caption: "100 stitched & block-printed tote sets inspected and bundled",
    imageSrc: "/images/shg-garments.jpg",
    kb: 84,
  },
  {
    id: "seed-proof-2",
    proofType: "packaging",
    orderTitle: "Mango Pickle & Roasted Masala Jars",
    caption: "Sealed 500g glass jars with tamper-evident lids & batch labels",
    imageSrc: "/images/shg-food.jpg",
    kb: 79,
  },
  {
    id: "seed-proof-3",
    proofType: "dispatch_receipt",
    orderTitle: "Hand-Painted Terracotta Festival Planters",
    caption: "Cushioned bamboo & terracotta crates ready for courier pickup",
    imageSrc: "/images/shg-crafts.jpg",
    kb: 91,
  },
];

function hydratePhotoMeta(params: {
  dataUrl: string;
  fileName: string;
  mimeType: string;
  originalBytes: number;
  compressedBytes: number;
}): CompressedPhotoResult {
  const stats = computeCompressionStats(params.originalBytes, params.compressedBytes);
  return {
    dataUrl: params.dataUrl,
    fileName: params.fileName,
    mimeType: params.mimeType,
    originalBytes: params.originalBytes,
    compressedBytes: params.compressedBytes,
    originalKb: stats.originalKb,
    compressedKb: stats.compressedKb,
    savingsPercent: stats.savingsPercent,
    width: 640,
    height: 480,
  };
}

export default function EvidencePage() {
  const { locale } = useI18n();
  const { role } = useRole();
  const copy = EVIDENCE_COPY[locale];

  const [orders, setOrders] = useState<Order[]>(MOCK_ORDERS);
  const [selectedOrderId, setSelectedOrderId] = useState<string>(MOCK_ORDERS[1].id);
  const [readinessByOrder, setReadinessByOrder] = useState<
    Record<string, OrderReadiness>
  >({});
  const [proofType, setProofType] =
    useState<EvidenceProofCategory>("batch_completion");
  const [caption, setCaption] = useState<string>("");
  const [compressedPhoto, setCompressedPhoto] =
    useState<CompressedPhotoResult | null>(null);
  const [savedProofs, setSavedProofs] = useState<SavedEvidenceItem[]>([]);

  const [simulatedOffline, setSimulatedOffline] = useState<boolean>(false);
  const [browserOnline, setBrowserOnline] = useState<boolean>(true);
  const [compressing, setCompressing] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState<number>(0);
  const {
    speak,
    stop,
    isSpeaking: globalIsSpeaking,
    isLoading: globalIsLoading,
    activeId: globalActiveId,
    error: readAloudError,
  } = useReadAloud();
  const speaking =
    (globalIsSpeaking || globalIsLoading) && globalActiveId === "evidence-card";
  const ttsNotice = readAloudError;
  const [feedback, setFeedback] = useState<{
    kind: "success" | "offline" | "error";
    text: string;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const syncOnline = () => {
      if (typeof navigator !== "undefined") {
        setBrowserOnline(navigator.onLine);
      }
    };
    syncOnline();
    window.addEventListener("online", syncOnline);
    window.addEventListener("offline", syncOnline);
    return () => {
      window.removeEventListener("online", syncOnline);
      window.removeEventListener("offline", syncOnline);
    };
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      apiClient.listOrders({ role, locale }),
      apiClient.getEvidence({ role, locale }),
      apiClient.listEvidenceProofs(),
    ])
      .then(([fetchedOrders, evidencePayload, localProofs]) => {
        if (!active) return;
        setLoadError(null);
        if (!isMockModeEnabled() || fetchedOrders.length > 0) {
          setOrders(fetchedOrders);
          setSelectedOrderId((prev) =>
            fetchedOrders.some((o) => o.id === prev) ? prev : fetchedOrders[0]?.id ?? ""
          );
        }
        if (evidencePayload) {
          const backendProofs = Array.isArray(evidencePayload.proofs)
            ? (evidencePayload.proofs as Array<{
                id: string;
                orderId: string;
                proofType: string;
                caption: string;
                fileName: string;
                mimeType: string;
                originalBytes: number;
                compressedBytes: number;
                imageDataUrl?: string;
                uploadedBy?: string;
                createdAt: string;
              }>)
            : [];
          if (localProofs.length === 0 && backendProofs.length > 0) {
            const orderTitleMap = new Map(fetchedOrders.map((o) => [o.id, o.title]));
            const thumbCache = readCachedProofThumbnails();
            setSavedProofs(
              backendProofs.map((p) => {
                const cached =
                  thumbCache[thumbCacheEntryKey(p.orderId, p.fileName, p.compressedBytes)];
                const category = p.proofType as EvidenceProofCategory;
                const resolvedDataUrl =
                  (p.imageDataUrl && p.imageDataUrl.trim()) ||
                  cached?.dataUrl ||
                  fallbackThumbnailForProof(category);
                if (p.imageDataUrl && p.imageDataUrl.trim()) {
                  writeCachedProofThumbnail(
                    p.orderId,
                    p.fileName,
                    p.compressedBytes,
                    p.imageDataUrl.trim(),
                    p.uploadedBy
                  );
                }
                return {
                  id: p.id,
                  orderId: p.orderId,
                  orderTitle: orderTitleMap.get(p.orderId) ?? "SHG Order",
                  proofType: category,
                  caption: p.caption,
                  photo: hydratePhotoMeta({
                    dataUrl: resolvedDataUrl,
                    fileName: p.fileName,
                    mimeType: p.mimeType,
                    originalBytes: p.originalBytes,
                    compressedBytes: p.compressedBytes,
                  }),
                  queuedOffline: false,
                  uploadedByRole: cached?.uploadedByRole ?? p.uploadedBy,
                  timestamp: new Date(p.createdAt).toLocaleTimeString(),
                };
              })
            );
          }
        }
        if (localProofs.length > 0) {
          const orderTitleMap = new Map(fetchedOrders.map((o) => [o.id, o.title]));
          setSavedProofs(
            localProofs.map((p) => {
              const category = p.proofType as EvidenceProofCategory;
              return {
                id: p.id,
                orderId: p.orderId,
                orderTitle: orderTitleMap.get(p.orderId) ?? p.orderTitle,
                proofType: category,
                caption: p.caption,
                photo: hydratePhotoMeta({
                  dataUrl: p.imageDataUrl || fallbackThumbnailForProof(category),
                  fileName: p.fileName,
                  mimeType: p.mimeType,
                  originalBytes: p.originalBytes,
                  compressedBytes: p.compressedBytes,
                }),
                queuedOffline: false,
                uploadedByRole: p.uploadedByRole,
                timestamp: p.timestamp,
              };
            })
          );
        }
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(
          err instanceof Error && err.message
            ? err.message
            : locale === "mr"
            ? "बॅकएंडवरून पुरावे व ऑर्डर्स लोड करता आले नाहीत."
            : locale === "hi"
            ? "बैकएंड से प्रमाण और ऑर्डर लोड नहीं हो सके।"
            : locale === "kn"
            ? "ಬ್ಯಾಕೆಂಡ್‌ನಿಂದ ಪುರಾವೆ ಮತ್ತು ಆರ್ಡರ್‌ಗಳನ್ನು ಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ."
            : "Could not load evidence and orders from backend."
        );
      });
    return () => {
      active = false;
    };
  }, [locale, reloadNonce, role]);

  useEffect(() => {
    if (!selectedOrderId) return;
    let active = true;
    apiClient
      .getOrderReadiness(selectedOrderId, { role, locale })
      .then((res) => {
        if (!active || !res) return;
        setReadinessByOrder((prev) => ({
          ...prev,
          [selectedOrderId]: res,
        }));
      })
      .catch(() => {
        // Handled cleanly via selectedReadiness fallback if order readiness is unavailable
      });
    return () => {
      active = false;
    };
  }, [locale, reloadNonce, role, selectedOrderId]);

  const handleRefresh = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [, fetchedOrders] = await Promise.all([
        apiClient.getEvidence({ role, locale }),
        apiClient.listOrders({ role, locale }),
      ]);
      if (!isMockModeEnabled() || fetchedOrders.length > 0) {
        setOrders(fetchedOrders);
      }
      if (selectedOrderId) {
        const orderReadiness = await apiClient
          .getOrderReadiness(selectedOrderId, { role, locale })
          .catch(() => null);
        if (orderReadiness) {
          setReadinessByOrder((prev) => ({
            ...prev,
            [selectedOrderId]: orderReadiness,
          }));
        }
      }
    } catch (err) {
      setLoadError(
        err instanceof Error && err.message
          ? err.message
          : locale === "mr"
          ? "बॅकएंडवरून पुरावे व ऑर्डर्स लोड करता आले नाहीत."
          : locale === "hi"
          ? "बैकएंड से प्रमाण और ऑर्डर लोड नहीं हो सके।"
          : locale === "kn"
          ? "ಬ್ಯಾಕೆಂಡ್‌ನಿಂದ ಪುರಾವೆ ಮತ್ತು ಆರ್ಡರ್‌ಗಳನ್ನು ಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ."
          : "Could not load evidence and orders from backend."
      );
    } finally {
      setLoading(false);
    }
  };

  const effectiveOffline = simulatedOffline || !browserOnline;

  const selectedOrder = useMemo(
    () => orders.find((o) => o.id === selectedOrderId) ?? orders[0],
    [orders, selectedOrderId]
  );

  const showSeededGallery = isMockModeEnabled();

  const dynamicEvidenceTexts = useMemo(
    () => [
      ...orders.map((o) => o.title),
      ...savedProofs.map((p) => p.orderTitle),
      ...(showSeededGallery ? SEEDED_PROOF_GALLERY.map((s) => s.orderTitle) : []),
    ],
    [orders, savedProofs, showSeededGallery]
  );
  const tx = useTranslatedTextLookup(dynamicEvidenceTexts, locale);

  const selectedReadiness = useMemo(() => {
    if (!selectedOrder) return { accepted: 0, ordered: 0 };
    const live = readinessByOrder[selectedOrder.id];
    if (live) {
      return {
        accepted: live.accepted_quantity,
        ordered: live.ordered_quantity,
      };
    }
    const r = isMockModeEnabled() ? MOCK_READINESS[selectedOrder.id] : undefined;
    if (r) {
      return {
        accepted: r.accepted_quantity,
        ordered: r.ordered_quantity,
      };
    }
    const qty = selectedOrder.items.reduce((acc, it) => acc + it.quantity, 0);
    return {
      accepted: selectedOrder.qualityPassed ? qty : 0,
      ordered: Math.max(1, qty),
    };
  }, [readinessByOrder, selectedOrder]);

  const totalProofCount = (showSeededGallery ? SEEDED_PROOF_GALLERY.length : 0) + savedProofs.length;

  const readbackSentence = useMemo(
    () =>
      buildEvidenceReadbackSentence({
        orderTitle: selectedOrder?.title ?? "SHG Order",
        acceptedQty: selectedReadiness.accepted,
        orderedQty: selectedReadiness.ordered,
        proofCount: totalProofCount,
        locale,
      }),
    [
      locale,
      selectedOrder?.title,
      selectedReadiness.accepted,
      selectedReadiness.ordered,
      totalProofCount,
    ]
  );

  usePageReadAloud(readbackSentence);

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setFeedback(null);
    setCompressing(true);
    try {
      const result = await compressImageOnCanvas(file, {
        maxDimension: DEFAULT_MAX_IMAGE_DIMENSION,
        quality: 0.72,
      });
      setCompressedPhoto(result);
    } catch (err) {
      setFeedback({
        kind: "error",
        text: err instanceof Error ? err.message : "Failed to compress photo.",
      });
    } finally {
      setCompressing(false);
    }
  };

  const handleGenerateSamplePhoto = () => {
    setFeedback(null);
    const sample = createDemoCompressedPhoto({
      orderCode: selectedOrder?.code ?? "ORD-2026-042",
      categoryLabel: selectedOrder?.categoryLabel ?? "Garments",
      proofType,
    });
    setCompressedPhoto(sample);
  };

  const handleSavePhotoProof = async () => {
    setFeedback(null);
    if (!compressedPhoto) {
      setFeedback({ kind: "error", text: copy.needPhotoWarning });
      return;
    }
    const budgetError = validateEvidencePhotoBudget(compressedPhoto);
    if (budgetError) {
      setFeedback({ kind: "error", text: budgetError });
      return;
    }

    const orderId = selectedOrder?.id ?? MOCK_ORDERS[0].id;
    const finalCaption =
      caption.trim() ||
      `${copy.proofTypes[proofType]} — ${selectedOrder?.title ?? "SHG Batch"}`;

    const payload = {
      orderId,
      proofType,
      caption: finalCaption,
      fileName: compressedPhoto.fileName,
      mimeType: compressedPhoto.mimeType,
      originalBytes: compressedPhoto.originalBytes,
      compressedBytes: compressedPhoto.compressedBytes,
      imageDataUrl: compressedPhoto.dataUrl,
    };

    const idempotencyKey = buildIdempotencyKey("work_log", orderId, {
      fileName: compressedPhoto.fileName,
      proofType,
      compressedBytes: compressedPhoto.compressedBytes,
      slot: new Date().toISOString().slice(0, 16),
    });

    const addSavedItem = (queuedOffline: boolean) => {
      writeCachedProofThumbnail(
        orderId,
        compressedPhoto.fileName,
        compressedPhoto.compressedBytes,
        compressedPhoto.dataUrl,
        role
      );
      setSavedProofs((prev) => [
        {
          id: `${idempotencyKey}-${Date.now()}`,
          orderId,
          orderTitle: selectedOrder?.title ?? "SHG Order",
          proofType,
          caption: finalCaption,
          photo: compressedPhoto,
          queuedOffline,
          uploadedByRole: role,
          timestamp: new Date().toLocaleTimeString(),
        },
        ...prev,
      ]);
      setCompressedPhoto(null);
      setCaption("");
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    };

    setSubmitting(true);
    try {
      if (effectiveOffline) {
        await enqueueOfflineItem({
          actionType: "evidence_proof",
          endpoint: "/api/evidence",
          method: "POST",
          payload,
          idempotencyKey,
        });
        addSavedItem(true);
        setFeedback({ kind: "offline", text: copy.savedOfflineMsg });
        return;
      }

      try {
        await apiClient.submitEvidenceProof(
          {
            ...payload,
            orderTitle: selectedOrder?.title ?? "SHG Order",
          },
          {
            role,
            locale,
            idempotencyKey,
          }
        );
        addSavedItem(false);
        setFeedback({ kind: "success", text: copy.savedOnlineMsg });
        return;
      } catch (err) {
        if (!isOfflineOrTransientError(err)) {
          setFeedback({
            kind: "error",
            text: err instanceof Error ? err.message : copy.needPhotoWarning,
          });
          return;
        }
        await enqueueOfflineItem({
          actionType: "evidence_proof",
          endpoint: "/api/evidence",
          method: "POST",
          payload,
          idempotencyKey,
        });
        addSavedItem(true);
        setFeedback({ kind: "offline", text: copy.savedOfflineMsg });
        return;
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSpeakSummary = () => {
    if (speaking) {
      stop();
      return;
    }
    void speak(readbackSentence, "evidence-card");
  };

  return (
    <div className="space-y-6">
      {/* Header + Language Switcher */}
      <section className="flex flex-col gap-4 rounded-2xl border border-border-warm bg-surface-ivory p-5 sm:p-6 lg:flex-row lg:items-center lg:justify-between">
        <div className="space-y-1.5">
          <Badge
            variant="outline"
            className="border-accent-blush bg-accent-blush/20 text-xs font-semibold text-ink-plum"
          >
            <Camera className="mr-1.5 size-3.5 text-accent-terracotta" />
            {copy.eyebrow}
          </Badge>
          <h1 className="text-2xl font-bold tracking-tight text-ink-plum sm:text-3xl">
            {copy.title}
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-ink-body">
            {copy.subtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => void handleRefresh()}
            disabled={loading}
            className="h-11 rounded-full border-border-warm bg-surface-ivory px-4 text-ink-plum hover:bg-canvas-peach"
          >
            <RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} />
            <span>
              {locale === "mr"
                ? "ताजे करा"
                : locale === "hi"
                ? "रीफ़्रेश"
                : locale === "kn"
                ? "ರಿಫ್ರೆಶ್"
                : "Refresh"}
            </span>
          </Button>
        </div>
      </section>

      {/* 3 Editorial Guardrail & Benchmark Cards */}
      <div className="grid gap-4 md:grid-cols-3">
        <EditorialCard
          title={copy.rules[0].title}
          subtitle={copy.rules[0].subtitle}
          icon={<Camera className="size-7" />}
        />
        <EditorialCard
          title={copy.rules[1].title}
          subtitle={copy.rules[1].subtitle}
          icon={<WifiOff className="size-7" />}
        />
        <EditorialCard
          title={copy.rules[2].title}
          subtitle={copy.rules[2].subtitle}
          icon={<Award className="size-7" />}
        />
      </div>

      {/* Offline Queue Banner */}
      <OfflineQueueBanner
        simulatedOffline={simulatedOffline}
        onToggleSimulatedOffline={setSimulatedOffline}
      />

      {loadError && (
        <div
          role="alert"
          data-testid="evidence-error-banner"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-destructive/40 bg-surface-ivory p-4 text-sm text-destructive"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="size-4 shrink-0" />
            <span>{loadError}</span>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setLoadError(null);
              setReloadNonce((n) => n + 1);
            }}
            disabled={loading}
            className="min-h-11 rounded-full sm:min-h-8"
          >
            {locale === "mr"
              ? "पुन्हा प्रयत्न करा"
              : locale === "hi"
              ? "पुनः प्रयास करें"
              : locale === "kn"
              ? "ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ"
              : "Retry"}
          </Button>
        </div>
      )}

      {/* Showcase Strip with Manjiri's AsymmetricPhotoFrame */}
      <Card className="rounded-2xl border-border-warm bg-surface-ivory shadow-none">
        <CardContent className="grid items-center gap-6 pt-2 lg:grid-cols-12">
          <div className="min-w-0 space-y-3 lg:col-span-5">
            <Badge
              variant="outline"
              className="h-auto border-border-warm bg-canvas-peach/70 py-1 text-left text-xs font-semibold whitespace-normal text-ink-plum"
            >
              <Sparkles className="mr-1.5 size-3.5 text-accent-terracotta" />
              {locale === "mr"
                ? `${totalProofCount} पडताळलेले फोटो पुरावे`
                : locale === "hi"
                ? `${totalProofCount} सत्यापित फोटो प्रमाण`
                : locale === "kn"
                ? `${totalProofCount} ಪರಿಶೀಲಿಸಿದ ದೃಶ್ಯ ದಾಖಲೆಗಳು`
                : `${totalProofCount} Verified Visual Records`}
            </Badge>
            <h2 className="text-xl font-bold text-ink-plum">
              {copy.showcaseTitle}
            </h2>
            <p className="text-sm leading-relaxed text-ink-body">
              {copy.showcaseSubtitle}
            </p>

            {/* Browser TTS Summary Read-Back */}
            <div className="space-y-2.5 rounded-2xl border border-border-warm bg-canvas-peach/65 p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold tracking-wide text-ink-plum uppercase">
                  {copy.readbackTitle}
                </p>
                <Badge
                  variant="outline"
                  className="border-border-warm bg-surface-ivory font-mono text-[11px] text-ink-plum"
                >
                  {VOICE_LOCALE_MAP[locale]}
                </Badge>
              </div>
              <p
                data-testid="evidence-readback-sentence"
                className="text-xs leading-relaxed font-medium text-ink-plum"
              >
                “{readbackSentence}”
              </p>
              <Button
                type="button"
                variant="outline"
                onClick={handleSpeakSummary}
                data-testid="evidence-listen-btn"
                className="h-11 w-full rounded-full border-border-warm bg-surface-ivory font-semibold text-ink-plum hover:bg-canvas-peach"
              >
                {speaking ? (
                  <>
                    <VolumeX className="size-4 text-accent-terracotta" />
                    <span>{copy.stopListeningButton}</span>
                  </>
                ) : (
                  <>
                    <Volume2 className="size-4 text-accent-terracotta" />
                    <span>{copy.listenButton}</span>
                  </>
                )}
              </Button>
              {ttsNotice && (
                <p className="text-xs text-muted-foreground">{ttsNotice}</p>
              )}
            </div>
          </div>

          <div className="min-w-0 lg:col-span-7">
            <AsymmetricPhotoFrame
              panels={[
                {
                  src: "/images/shg-garments.jpg",
                  alt: "Garments batch completion proof",
                },
                {
                  src: "/images/shg-food.jpg",
                  alt: "Food packaging seal proof",
                },
                {
                  src: "/images/shg-crafts.jpg",
                  alt: "Handmade crafts dispatch proof",
                },
              ]}
            />
          </div>
        </CardContent>
      </Card>

      {/* Main Two-Column Grid: Left Photo Uploader, Right Saved Proofs */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Client-Compressed Photo Evidence Uploader */}
        <div className="min-w-0 space-y-5 lg:col-span-6">
          <Card className="rounded-2xl border-border-warm bg-surface-ivory shadow-none">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg font-bold text-ink-plum">
                <ImagePlus className="size-5 text-accent-terracotta" />
                <span>{copy.uploaderTitle}</span>
              </CardTitle>
              <CardDescription className="text-xs text-ink-body">
                {copy.uploaderSubtitle}
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-4">
              {/* Linked Order Picker */}
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                  {copy.orderLabel}
                </label>
                <Select
                  value={selectedOrderId}
                  onValueChange={(value) => {
                    if (value) setSelectedOrderId(value);
                  }}
                >
                  <SelectTrigger
                    aria-label={copy.orderLabel}
                    className="h-11 w-full rounded-xl border-border-warm bg-canvas-peach/50 px-3.5 text-sm font-semibold text-ink-plum"
                  >
                    <SelectValue>
                      {selectedOrder?.title
                        ? tx(selectedOrder.title)
                        : locale === "mr"
                        ? "ऑर्डर निवडा"
                        : locale === "hi"
                        ? "ऑर्डर चुनें"
                        : locale === "kn"
                        ? "ಆರ್ಡರ್ ಆಯ್ಕೆಮಾಡಿ"
                        : "Select Order"}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent className="border-border-warm bg-surface-ivory">
                    {orders.map((ord) => (
                      <SelectItem
                        key={ord.id}
                        value={ord.id}
                        className="min-h-10"
                      >
                        {ord.code} — {tx(ord.title)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Proof Type Pills */}
              <div className="space-y-1.5">
                <span className="block text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                  {copy.proofTypeLabel}
                </span>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  {(
                    [
                      "batch_completion",
                      "packaging",
                      "dispatch_receipt",
                    ] as EvidenceProofCategory[]
                  ).map((cat) => {
                    const active = proofType === cat;
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setProofType(cat)}
                        aria-pressed={active}
                        data-testid={`proof-type-${cat}`}
                        className={`min-h-11 rounded-xl border px-2.5 py-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum ${
                          active
                            ? "border-accent-terracotta bg-accent-terracotta text-white"
                            : "border-border-warm bg-canvas-peach/50 text-ink-plum hover:bg-canvas-peach"
                        }`}
                      >
                        {copy.proofTypes[cat]}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* File Picker + Demo Sample Generator */}
              <div className="flex flex-col gap-2.5 sm:flex-row">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={(e) => void handleFileChange(e)}
                  className="hidden"
                  data-testid="evidence-file-input"
                />
                <Button
                  type="button"
                  variant="outline"
                  disabled={compressing}
                  onClick={() => fileInputRef.current?.click()}
                  className="h-11 flex-1 rounded-xl border-border-warm bg-canvas-peach/55 font-semibold text-ink-plum hover:bg-canvas-peach"
                >
                  <Upload className="size-4 text-accent-terracotta" />
                  <span>{copy.pickPhotoBtn}</span>
                </Button>

                <Button
                  type="button"
                  variant="secondary"
                  disabled={compressing}
                  onClick={handleGenerateSamplePhoto}
                  data-testid="generate-sample-photo-btn"
                  className="h-11 flex-1 rounded-xl font-semibold text-ink-plum"
                >
                  <Camera className="size-4 text-accent-terracotta" />
                  <span>{copy.demoSampleBtn}</span>
                </Button>
              </div>

              {/* Compression Preview & Metrics */}
              {compressedPhoto && (
                <div
                  data-testid="compressed-photo-preview"
                  className="space-y-3 rounded-2xl border border-border-warm bg-canvas-peach/50 p-3.5"
                >
                  {compressedPhoto.dataUrl && (
                    <div className="relative aspect-[3/2] w-full overflow-hidden rounded-xl border border-border-warm bg-surface-ivory">
                      <Image
                        src={compressedPhoto.dataUrl}
                        alt={compressedPhoto.fileName}
                        fill
                        unoptimized
                        className="object-cover"
                      />
                    </div>
                  )}
                  <div className="grid grid-cols-2 gap-2 text-center text-xs sm:grid-cols-3">
                    <div className="min-w-0 rounded-lg border border-border-warm bg-surface-ivory p-2">
                      <p className="text-[11px] text-muted-foreground">
                        {copy.originalSizeLabel}
                      </p>
                      <p className="mt-0.5 font-mono font-bold text-ink-plum">
                        {compressedPhoto.originalKb} KB
                      </p>
                    </div>
                    <div className="min-w-0 rounded-lg border border-[#BDD3B9] bg-[#E6EFE4] p-2">
                      <p className="text-[11px] text-[#244D32]">
                        {compressedPhoto.keptOriginal
                          ? copy.keptOriginalSizeLabel
                          : copy.compressedSizeLabel}
                      </p>
                      <p className="mt-0.5 font-mono font-bold text-[#244D32]">
                        {compressedPhoto.compressedKb} KB
                      </p>
                    </div>
                    <div className="col-span-2 min-w-0 rounded-lg border border-border-warm bg-surface-ivory p-2 sm:col-span-1">
                      <p className="text-[11px] text-muted-foreground">
                        {copy.savingsLabel}
                      </p>
                      <p
                        data-testid="compression-savings-value"
                        className="mt-0.5 font-mono font-bold text-accent-terracotta"
                      >
                        {formatBandwidthSaved(compressedPhoto.savingsPercent)}
                      </p>
                    </div>
                  </div>
                  {compressedPhoto.keptOriginal && (
                    <p
                      data-testid="kept-original-note"
                      className="text-center text-xs font-medium text-[#244D32]"
                    >
                      {compressedPhoto.keptOriginalReason === "below_threshold"
                        ? copy.keptOriginalThresholdNote
                        : copy.keptOriginalNoReductionNote}
                    </p>
                  )}
                </div>
              )}

              {/* Caption Input */}
              <div className="space-y-1.5">
                <label
                  htmlFor="evidence-caption-input"
                  className="block text-xs font-semibold tracking-wide text-muted-foreground uppercase"
                >
                  {copy.captionLabel}
                </label>
                <input
                  id="evidence-caption-input"
                  type="text"
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  placeholder={copy.captionPlaceholder}
                  className="h-11 w-full rounded-xl border border-border-warm bg-canvas-peach/40 px-3.5 text-sm text-ink-plum placeholder:text-muted-foreground focus:border-accent-terracotta focus:outline-none focus:ring-2 focus:ring-ink-plum/20"
                />
              </div>

              <Button
                type="button"
                size="lg"
                disabled={submitting || compressing}
                onClick={() => void handleSavePhotoProof()}
                data-testid="save-evidence-btn"
                className="h-12 w-full rounded-full bg-accent-terracotta text-sm font-semibold text-white hover:bg-ink-plum"
              >
                <Send className="size-4" />
                <span>
                  {effectiveOffline ? copy.saveProofOffline : copy.saveProofOnline}
                </span>
              </Button>

              {feedback && (
                <div
                  role="status"
                  data-testid="evidence-submit-feedback"
                  className={`flex items-start gap-2 rounded-xl border p-3 text-xs font-medium ${
                    feedback.kind === "success"
                      ? "border-[#BDD3B9] bg-[#E6EFE4] text-[#244D32]"
                      : feedback.kind === "offline"
                      ? "border-[#E2C98A] bg-[#FBF2DB] text-[#7D510D]"
                      : "border-destructive/40 bg-destructive/10 text-destructive"
                  }`}
                >
                  {feedback.kind === "error" ? (
                    <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                  ) : (
                    <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
                  )}
                  <span>{feedback.text}</span>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Right: Saved Batch & Dispatch Proofs List */}
        <div className="min-w-0 space-y-5 lg:col-span-6">
          <Card className="rounded-2xl border-border-warm bg-surface-ivory shadow-none">
            <CardHeader>
              <CardTitle className="text-base font-bold text-ink-plum">
                {copy.savedProofsTitle}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {savedProofs.map((item) => {
                const thumbSrc =
                  item.photo.dataUrl || fallbackThumbnailForProof(item.proofType);
                const roleKey = resolveProofUploaderRole(
                  item.proofType,
                  item.uploadedByRole
                );
                const roleLabel = copy.uploaderRoles[roleKey];
                return (
                  <div
                    key={item.id}
                    data-testid="saved-proof-card"
                    className="flex flex-col gap-2.5 rounded-xl border border-border-warm bg-canvas-peach/45 p-3 text-xs sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div
                        data-testid="saved-proof-thumbnail"
                        className="relative size-12 shrink-0 overflow-hidden rounded-lg border border-border-warm bg-surface-ivory"
                      >
                        <Image
                          src={thumbSrc}
                          alt={item.caption}
                          fill
                          unoptimized
                          sizes="48px"
                          className="object-cover"
                        />
                      </div>
                      <div className="min-w-0 space-y-0.5">
                        <p className="truncate font-bold text-ink-plum">
                          {copy.proofTypes[item.proofType]} •{" "}
                          {tx(
                            item.orderTitle ||
                              orders.find((o) => o.id === item.orderId)?.title ||
                              item.orderId
                          )}
                        </p>
                        <p className="truncate text-ink-body">{item.caption}</p>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground">
                          <span>
                            {copy.uploadedByPrefix}{" "}
                            <strong className="font-semibold text-ink-plum">
                              {roleLabel}
                            </strong>
                          </span>
                          <span>·</span>
                          <span>{copy.sharedVisibilityLabel}</span>
                        </div>
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-1.5 sm:flex-col sm:items-end">
                      <Badge
                        variant="outline"
                        className={
                          item.queuedOffline
                            ? "border-[#E2C98A] bg-[#FBF2DB] text-[#7D510D]"
                            : "border-[#BDD3B9] bg-[#E6EFE4] text-[#244D32]"
                        }
                      >
                        {item.queuedOffline
                          ? copy.queuedOfflineBadgeLabel
                          : copy.savedBadgeLabel}
                      </Badge>
                      <Badge
                        variant="outline"
                        data-testid="compression-metric-badge"
                        className="h-auto max-w-full border-border-warm bg-surface-ivory text-left font-mono text-[11px] whitespace-normal text-ink-plum"
                      >
                        {item.photo.originalKb} KB → {item.photo.compressedKb} KB (
                        {formatBandwidthSaved(item.photo.savingsPercent)})
                      </Badge>
                    </div>
                  </div>
                );
              })}

              {!showSeededGallery && savedProofs.length === 0 && (
                <p className="rounded-xl border border-dashed border-border-warm bg-canvas-peach/20 p-4 text-center text-xs text-muted-foreground">
                  {locale === "mr"
                    ? "अद्याप कोणताही फोटो पुरावा अपलोड केलेला नाही. डावीकडून फोटो जोडा."
                    : locale === "hi"
                    ? "अभी तक कोई फ़ोटो प्रमाण अपलोड नहीं हुआ है। बाईं ओर से फ़ोटो जोड़ें।"
                    : locale === "kn"
                    ? "ಇನ್ನೂ ಯಾವುದೇ ಉಳಿಸಿದ ಫೋಟೋ ಪುರಾವೆಗಳಿಲ್ಲ. ಎಡಭಾಗದ ಪ್ಯಾನೆಲ್‌ನಿಂದ ಪುರಾವೆ ಫೋಟೋ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ."
                    : "No saved photo proofs yet. Upload a proof photo from the panel on the left."}
                </p>
              )}

              {showSeededGallery &&
                SEEDED_PROOF_GALLERY.map((seed) => {
                const seedRoleKey = resolveProofUploaderRole(seed.proofType);
                const seedRoleLabel = copy.uploaderRoles[seedRoleKey];
                return (
                  <div
                    key={seed.id}
                    className="flex flex-col gap-2.5 rounded-xl border border-border-warm bg-canvas-peach/30 p-3 text-xs sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="relative size-12 shrink-0 overflow-hidden rounded-lg border border-border-warm">
                        <Image
                          src={seed.imageSrc}
                          alt={seed.caption}
                          fill
                          sizes="48px"
                          className="object-cover"
                        />
                      </div>
                      <div className="min-w-0 space-y-0.5">
                        <p className="truncate font-semibold text-ink-plum">
                          {copy.proofTypes[seed.proofType]} • {tx(seed.orderTitle)}
                        </p>
                        <p className="truncate text-muted-foreground">
                          {seed.caption}
                        </p>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground">
                          <span>
                            {copy.uploadedByPrefix}{" "}
                            <strong className="font-semibold text-ink-plum">
                              {seedRoleLabel}
                            </strong>
                          </span>
                          <span>·</span>
                          <span>{copy.sharedVisibilityLabel}</span>
                        </div>
                      </div>
                    </div>
                    <Badge
                      variant="outline"
                      className="self-start shrink-0 border-border-warm bg-surface-ivory font-mono text-[11px] text-ink-plum sm:self-center"
                    >
                      {seed.kb} KB
                    </Badge>
                  </div>
                );
              })}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
