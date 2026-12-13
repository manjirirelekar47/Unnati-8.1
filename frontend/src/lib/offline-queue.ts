import Dexie, { type Table } from "dexie";

export type OfflineActionType =
  | "work_log"
  | "cost_snapshot"
  | "allocation_approval"
  | "evidence_proof"
  | "order_create"
  | "proposal_decision"
  | "payout_approval"
  | "buyer_payment"
  | "material_stock"
  | "work_offer";
export type OfflineItemStatus = "saved_offline" | "syncing" | "synced" | "failed";

export interface OfflineQueueItem<TPayload = Record<string, unknown>> {
  idempotencyKey: string;
  actionType: OfflineActionType;
  endpoint: string;
  method: "POST" | "PUT" | "PATCH";
  payload: TPayload;
  status: OfflineItemStatus;
  attempts: number;
  createdAt: string;
  updatedAt: string;
  lastError?: string;
}

const FALLBACK_STORAGE_KEY = "unnati_offline_queue_v1";
const QUEUE_CHANGE_EVENT = "unnati-offline-queue-change";

class UnnatiOfflineDb extends Dexie {
  queue!: Table<OfflineQueueItem, string>;

  constructor() {
    super("unnati_offline_db");
    this.version(1).stores({
      queue: "&idempotencyKey, actionType, status, createdAt",
    });
  }
}

let dbInstance: UnnatiOfflineDb | null = null;

function hasIndexedDb(): boolean {
  return typeof window !== "undefined" && typeof window.indexedDB !== "undefined";
}

function getDb(): UnnatiOfflineDb | null {
  if (!hasIndexedDb()) return null;
  if (!dbInstance) {
    dbInstance = new UnnatiOfflineDb();
  }
  return dbInstance;
}

// In-memory store fallback when running in SSR or Node tests without IndexedDB/localStorage.
let memoryQueueStore: OfflineQueueItem[] = [];

function readFallbackItems(): OfflineQueueItem[] {
  if (typeof window === "undefined") {
    return [...memoryQueueStore];
  }
  try {
    const raw = window.localStorage.getItem(FALLBACK_STORAGE_KEY);
    if (!raw) return [...memoryQueueStore];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as OfflineQueueItem[]) : [];
  } catch {
    return [...memoryQueueStore];
  }
}

function writeFallbackItems(items: OfflineQueueItem[]): void {
  memoryQueueStore = [...items];
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(FALLBACK_STORAGE_KEY, JSON.stringify(items));
    } catch {
      // Ignore storage quota errors in restricted environments
    }
  }
}

function notifyQueueChanged(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(QUEUE_CHANGE_EVENT));
  }
}

async function registerBackgroundSyncTag(): Promise<void> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
  try {
    const reg = (await navigator.serviceWorker.ready) as ServiceWorkerRegistration & {
      sync?: { register: (tag: string) => Promise<void> };
    };
    if (reg?.sync && typeof reg.sync.register === "function") {
      await reg.sync.register("unnati-offline-sync");
    }
  } catch {
    // Background Sync API is unavailable or denied in this browser
  }
}

export function subscribeOfflineQueue(listener: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(QUEUE_CHANGE_EVENT, listener);
  return () => window.removeEventListener(QUEUE_CHANGE_EVENT, listener);
}

/**
 * Generate a deterministic idempotency key so offline retries never create duplicate records.
 */
export function buildIdempotencyKey(
  actionType: OfflineActionType,
  uniqueScope: string,
  payload: unknown
): string {
  const raw = `${actionType}|${uniqueScope}|${JSON.stringify(payload)}`;
  let hash = 2166136261;
  for (let i = 0; i < raw.length; i += 1) {
    hash ^= raw.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const hex = (hash >>> 0).toString(16).padStart(8, "0");
  return `unnati-${actionType}-${hex}-${raw.length}`;
}

export async function listQueuedItems(): Promise<OfflineQueueItem[]> {
  const db = getDb();
  if (db) {
    return db.queue.orderBy("createdAt").toArray();
  }
  return readFallbackItems().sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function listPendingOfflineItems(): Promise<OfflineQueueItem[]> {
  const all = await listQueuedItems();
  return all.filter((item) => item.status === "saved_offline" || item.status === "failed");
}

export async function enqueueOfflineItem<TPayload = Record<string, unknown>>(params: {
  actionType: OfflineActionType;
  endpoint: string;
  method?: "POST" | "PUT" | "PATCH";
  payload: TPayload;
  idempotencyKey?: string;
}): Promise<{ item: OfflineQueueItem<TPayload>; deduplicated: boolean }> {
  const now = new Date().toISOString();
  const key =
    params.idempotencyKey ??
    buildIdempotencyKey(params.actionType, params.endpoint, params.payload);

  const db = getDb();
  if (db) {
    const existing = await db.queue.get(key);
    if (existing) {
      return { item: existing as OfflineQueueItem<TPayload>, deduplicated: true };
    }
    const item: OfflineQueueItem<TPayload> = {
      idempotencyKey: key,
      actionType: params.actionType,
      endpoint: params.endpoint,
      method: params.method ?? "POST",
      payload: params.payload,
      status: "saved_offline",
      attempts: 0,
      createdAt: now,
      updatedAt: now,
    };
    await db.queue.put(item as OfflineQueueItem);
    notifyQueueChanged();
    void registerBackgroundSyncTag();
    return { item, deduplicated: false };
  }

  const items = readFallbackItems();
  const existing = items.find((i) => i.idempotencyKey === key);
  if (existing) {
    return { item: existing as OfflineQueueItem<TPayload>, deduplicated: true };
  }
  const item: OfflineQueueItem<TPayload> = {
    idempotencyKey: key,
    actionType: params.actionType,
    endpoint: params.endpoint,
    method: params.method ?? "POST",
    payload: params.payload,
    status: "saved_offline",
    attempts: 0,
    createdAt: now,
    updatedAt: now,
  };
  items.push(item as OfflineQueueItem);
  writeFallbackItems(items);
  notifyQueueChanged();
  void registerBackgroundSyncTag();
  return { item, deduplicated: false };
}

export async function updateQueuedItem(
  idempotencyKey: string,
  patch: Partial<OfflineQueueItem>
): Promise<void> {
  const db = getDb();
  if (db) {
    await db.queue.update(idempotencyKey, {
      ...patch,
      updatedAt: new Date().toISOString(),
    });
    notifyQueueChanged();
    return;
  }

  const items = readFallbackItems();
  const idx = items.findIndex((i) => i.idempotencyKey === idempotencyKey);
  if (idx >= 0) {
    items[idx] = {
      ...items[idx],
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    writeFallbackItems(items);
    notifyQueueChanged();
  }
}

export async function clearOfflineQueue(): Promise<void> {
  const db = getDb();
  if (db) {
    await db.queue.clear();
  } else {
    writeFallbackItems([]);
  }
  notifyQueueChanged();
}

export type OfflineSyncSender = (item: OfflineQueueItem) => Promise<void>;

export interface FlushQueueResult {
  syncedCount: number;
  failedCount: number;
  remainingPending: number;
}

let activeFlushPromise: Promise<FlushQueueResult> | null = null;

/**
 * Flush all pending offline entries exactly once per idempotency key.
 */
export async function flushOfflineQueue(sender: OfflineSyncSender): Promise<FlushQueueResult> {
  if (activeFlushPromise) {
    return activeFlushPromise;
  }

  activeFlushPromise = (async () => {
    const pending = await listPendingOfflineItems();
    let syncedCount = 0;
    let failedCount = 0;

    for (const item of pending) {
      await updateQueuedItem(item.idempotencyKey, {
        status: "syncing",
        attempts: item.attempts + 1,
      });
      try {
        await sender(item);
        await updateQueuedItem(item.idempotencyKey, {
          status: "synced",
          lastError: undefined,
        });
        syncedCount += 1;
      } catch (error) {
        const msg = error instanceof Error ? error.message : "Sync failed";
        await updateQueuedItem(item.idempotencyKey, {
          status: "failed",
          lastError: msg,
        });
        failedCount += 1;
      }
    }

    const remaining = await listPendingOfflineItems();
    return {
      syncedCount,
      failedCount,
      remainingPending: remaining.length,
    };
  })();

  try {
    return await activeFlushPromise;
  } finally {
    activeFlushPromise = null;
  }
}
