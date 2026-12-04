"use client";

import React, { useCallback, useEffect, useState } from "react";
import { CloudOff, RefreshCw, Wifi, WifiOff } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { apiClient, apiRequest, isMockModeEnabled } from "@/lib/api";
import { COSTING_ALLOCATION_COPY } from "@/lib/costing-allocation-i18n";
import { useI18n } from "@/lib/i18n";
import {
  flushOfflineQueue,
  listQueuedItems,
  subscribeOfflineQueue,
  type OfflineQueueItem,
} from "@/lib/offline-queue";
import { useRole } from "@/lib/role-context";

interface OfflineQueueBannerProps {
  simulatedOffline: boolean;
  onToggleSimulatedOffline: (next: boolean) => void;
}

export function OfflineQueueBanner({
  simulatedOffline,
  onToggleSimulatedOffline,
}: OfflineQueueBannerProps) {
  const { locale } = useI18n();
  const { role } = useRole();
  const copy = COSTING_ALLOCATION_COPY[locale].offline;

  const [browserOnline, setBrowserOnline] = useState<boolean>(true);
  const [items, setItems] = useState<OfflineQueueItem[]>([]);
  const [syncing, setSyncing] = useState<boolean>(false);

  const refreshItems = useCallback(async () => {
    const queued = await listQueuedItems();
    setItems(queued);
  }, []);

  const handleSync = useCallback(async () => {
    if (simulatedOffline || (typeof navigator !== "undefined" && !navigator.onLine)) {
      return;
    }
    setSyncing(true);
    try {
      await flushOfflineQueue(async (item) => {
        if (isMockModeEnabled()) {
          if (item.actionType === "work_log") {
            await apiClient.submitWorkLog(item.payload as never, {
              idempotencyKey: item.idempotencyKey,
              role,
              locale,
            });
          } else if (item.actionType === "cost_snapshot") {
            if (item.endpoint === "/api/proposals") {
              await apiClient.createProposal(item.payload, { role, locale });
            } else {
              await apiClient.saveCostSnapshot(item.payload as never, { role, locale });
            }
          } else if (item.actionType === "allocation_approval") {
            await apiClient.approveAllocation(item.payload as never, { role, locale });
          } else if (item.actionType === "quality_inspection") {
            await apiClient.submitQualityInspection(item.payload as never, { role, locale });
          } else if (item.actionType === "evidence_proof") {
            await apiClient.submitEvidence(item.payload as never, { role, locale });
          }
          return;
        }
        await apiRequest(item.endpoint, {
          method: item.method,
          body: item.payload,
          role,
          locale,
          headers: {
            "Idempotency-Key": item.idempotencyKey,
          },
        });
      });
    } finally {
      setSyncing(false);
      await refreshItems();
    }
  }, [locale, refreshItems, role, simulatedOffline]);

  useEffect(() => {
    let active = true;
    const syncInitial = async () => {
      if (typeof navigator !== "undefined" && active) {
        setBrowserOnline(navigator.onLine);
      }
      const queued = await listQueuedItems();
      if (active) setItems(queued);
    };
    void syncInitial();

    const onOnline = () => {
      setBrowserOnline(true);
      void handleSync();
    };
    const onOffline = () => setBrowserOnline(false);

    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    const unsub = subscribeOfflineQueue(() => {
      void refreshItems();
    });

    return () => {
      active = false;
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      unsub();
    };
  }, [handleSync, refreshItems]);

  const effectiveOffline = simulatedOffline || !browserOnline;
  const pendingItems = items.filter(
    (item) => item.status === "saved_offline" || item.status === "failed"
  );
  const syncedItems = items.filter((item) => item.status === "synced");

  return (
    <div
      data-testid="offline-queue-banner"
      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-3 shadow-xs"
    >
      <div className="flex flex-wrap items-center gap-2.5">
        <Badge
          variant="outline"
          className={
            effectiveOffline
              ? "border-[#E2C98A] bg-[#FBF2DB] text-[#7D510D]"
              : "border-[#BDD3B9] bg-[#E6EFE4] text-[#244D32]"
          }
        >
          {effectiveOffline ? (
            <WifiOff className="size-3.5" />
          ) : (
            <Wifi className="size-3.5" />
          )}
          <span>{effectiveOffline ? copy.offlineBadge : copy.onlineBadge}</span>
        </Badge>

        {pendingItems.length > 0 && (
          <Badge
            data-testid="saved-offline-badge"
            className="gap-1.5 bg-[#C9861F] text-white"
          >
            <CloudOff className="size-3.5" />
            <span>
              {copy.savedOfflineBadge} ({pendingItems.length})
            </span>
          </Badge>
        )}

        {pendingItems.length === 0 && syncedItems.length > 0 && (
          <span className="text-xs font-medium text-muted-foreground">
            {syncedItems.length} synced without duplicates
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant={simulatedOffline ? "default" : "outline"}
          size="sm"
          className="h-9 rounded-xl"
          onClick={() => onToggleSimulatedOffline(!simulatedOffline)}
          data-testid="toggle-offline-btn"
        >
          {copy.simulateOffline}
        </Button>

        {pendingItems.length > 0 && (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="h-9 rounded-xl"
            disabled={effectiveOffline || syncing}
            onClick={() => void handleSync()}
            data-testid="sync-queue-btn"
          >
            <RefreshCw className={syncing ? "size-3.5 animate-spin" : "size-3.5"} />
            <span>
              {copy.syncNow} ({pendingItems.length})
            </span>
          </Button>
        )}
      </div>
    </div>
  );
}
