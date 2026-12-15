"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { apiClient } from "./api";
import { findStaticAnnouncementTranslation } from "./announcements";
import type { Locale } from "./i18n";
import { findStaticChecklistTranslation } from "./quality-inspection";
import {
  findStaticBlockReasonTranslation,
  findStaticBuyerNameTranslation,
  findStaticOrderTitleTranslation,
} from "./workspace-pages-i18n";

export const DYNAMIC_TRANSLATION_STORAGE_KEY = "unnati_dynamic_i18n_v1";

const HAS_DEVANAGARI_RE = /[\u0900-\u097F]/;
const HAS_KANNADA_RE = /[\u0C80-\u0CFF]/;

type DynamicCachePayload = Record<Exclude<Locale, "en">, Record<string, string>>;

const memoryFallbackCache: DynamicCachePayload = {
  mr: {},
  hi: {},
  kn: {},
};

/**
 * Layer 1 deterministic translation lookup for seeded titles, buyers,
 * readiness blockers, and quality checklist labels. Returns `null` for
 * unknown custom strings so Layer 2 dynamic translation can handle them.
 */
export function resolveStaticTranslation(
  text: string,
  locale: Locale
): string | null {
  if (!text) return text;
  if (locale === "en") return text;
  const trimmed = text.trim();
  if (!trimmed) return text;
  if ((locale === "mr" || locale === "hi") && HAS_DEVANAGARI_RE.test(trimmed)) return text;
  if (locale === "kn" && HAS_KANNADA_RE.test(trimmed)) return text;

  return (
    findStaticOrderTitleTranslation(trimmed, locale) ??
    findStaticBuyerNameTranslation(trimmed, locale) ??
    findStaticBlockReasonTranslation(trimmed, locale) ??
    findStaticChecklistTranslation(trimmed, locale) ??
    findStaticAnnouncementTranslation(trimmed, locale) ??
    null
  );
}

function readAllCachedTranslations(): DynamicCachePayload {
  if (typeof window === "undefined") {
    return {
      mr: { ...memoryFallbackCache.mr },
      hi: { ...memoryFallbackCache.hi },
      kn: { ...memoryFallbackCache.kn },
    };
  }
  try {
    const raw = window.localStorage.getItem(DYNAMIC_TRANSLATION_STORAGE_KEY);
    if (!raw) {
      return {
        mr: { ...memoryFallbackCache.mr },
        hi: { ...memoryFallbackCache.hi },
        kn: { ...memoryFallbackCache.kn },
      };
    }
    const parsed = JSON.parse(raw) as Partial<DynamicCachePayload> | null;
    return {
      mr:
        parsed?.mr && typeof parsed.mr === "object"
          ? { ...memoryFallbackCache.mr, ...parsed.mr }
          : { ...memoryFallbackCache.mr },
      hi:
        parsed?.hi && typeof parsed.hi === "object"
          ? { ...memoryFallbackCache.hi, ...parsed.hi }
          : { ...memoryFallbackCache.hi },
      kn:
        parsed?.kn && typeof parsed.kn === "object"
          ? { ...memoryFallbackCache.kn, ...parsed.kn }
          : { ...memoryFallbackCache.kn },
    };
  } catch {
    return {
      mr: { ...memoryFallbackCache.mr },
      hi: { ...memoryFallbackCache.hi },
      kn: { ...memoryFallbackCache.kn },
    };
  }
}

export function readDynamicTranslationCache(
  locale: Locale
): Record<string, string> {
  if (locale === "en") return {};
  return readAllCachedTranslations()[locale];
}

export function writeDynamicTranslationCache(
  locale: Locale,
  entries: Record<string, string>
): void {
  if (locale === "en" || !entries) return;
  const filtered: Record<string, string> = {};
  for (const [key, val] of Object.entries(entries)) {
    const cleanKey = key.trim();
    const cleanVal = typeof val === "string" ? val.trim() : "";
    if (cleanKey && cleanVal && cleanVal !== cleanKey) {
      filtered[cleanKey] = cleanVal;
    }
  }
  if (Object.keys(filtered).length === 0) return;

  memoryFallbackCache[locale] = {
    ...memoryFallbackCache[locale],
    ...filtered,
  };

  if (typeof window !== "undefined") {
    try {
      const current = readAllCachedTranslations();
      const next: DynamicCachePayload = {
        ...current,
        [locale]: {
          ...current[locale],
          ...filtered,
        },
      };
      window.localStorage.setItem(
        DYNAMIC_TRANSLATION_STORAGE_KEY,
        JSON.stringify(next)
      );
    } catch {
      // Ignore storage quota issues cleanly
    }
  }
}

export function clearDynamicTranslationCache(): void {
  memoryFallbackCache.mr = {};
  memoryFallbackCache.hi = {};
  memoryFallbackCache.kn = {};
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(DYNAMIC_TRANSLATION_STORAGE_KEY);
    } catch {
      // Ignore cleanly
    }
  }
}

export type TranslateRequester = (
  texts: string[],
  targetLocale: Locale
) => Promise<Record<string, string>>;

export async function translateTextsWithCache(
  texts: string[],
  locale: Locale,
  requester?: TranslateRequester
): Promise<Record<string, string>> {
  const unique = Array.from(
    new Set(texts.map((t) => t.trim()).filter(Boolean))
  );
  if (unique.length === 0) return {};

  if (locale === "en") {
    return Object.fromEntries(unique.map((t) => [t, t]));
  }

  const cached = readDynamicTranslationCache(locale);
  const resolved: Record<string, string> = {};
  const uncached: string[] = [];

  for (const item of unique) {
    const staticHit = resolveStaticTranslation(item, locale);
    if (staticHit !== null) {
      resolved[item] = staticHit;
    } else if (cached[item]) {
      resolved[item] = cached[item];
    } else {
      uncached.push(item);
    }
  }

  if (uncached.length === 0) {
    return resolved;
  }

  try {
    const fetchFn: TranslateRequester =
      requester ?? ((items, loc) => apiClient.translateTexts(items, loc));
    const remote = await fetchFn(uncached, locale);
    if (remote && typeof remote === "object") {
      writeDynamicTranslationCache(locale, remote);
      for (const item of uncached) {
        const candidate = remote[item];
        resolved[item] =
          typeof candidate === "string" && candidate.trim()
            ? candidate.trim()
            : item;
      }
    }
  } catch {
    for (const item of uncached) {
      resolved[item] = item;
    }
  }

  return resolved;
}

/**
 * React hook combining instant Layer 1 deterministic lookup, localStorage cache,
 * and batched POST /api/translate fallback for unmapped user-entered strings.
 */
export function useTranslatedTextLookup(
  texts: string[],
  locale: Locale
): (raw: string | undefined | null) => string {
  const [asyncMapByLocale, setAsyncMapByLocale] = useState<
    Partial<Record<Locale, Record<string, string>>>
  >({});

  const normalizedKey = useMemo(() => {
    const unique = Array.from(
      new Set(texts.map((t) => t.trim()).filter(Boolean))
    ).sort();
    return unique.join("\n");
  }, [texts]);

  useEffect(() => {
    if (locale === "en" || !normalizedKey) return;
    const unique = normalizedKey.split("\n");
    let active = true;
    void translateTextsWithCache(unique, locale).then((fetched) => {
      if (!active || !fetched) return;
      const updates: Record<string, string> = {};
      for (const [k, v] of Object.entries(fetched)) {
        if (v && v !== k) {
          updates[k] = v;
        }
      }
      if (Object.keys(updates).length === 0) return;
      setAsyncMapByLocale((prev) => ({
        ...prev,
        [locale]: {
          ...(prev[locale] ?? {}),
          ...updates,
        },
      }));
    });
    return () => {
      active = false;
    };
  }, [locale, normalizedKey]);

  const localCache = useMemo(() => {
    if (locale === "en") return {};
    return {
      ...readDynamicTranslationCache(locale),
      ...(asyncMapByLocale[locale] ?? {}),
    };
  }, [asyncMapByLocale, locale]);

  return useCallback(
    (raw: string | undefined | null): string => {
      if (!raw) return "";
      const staticHit = resolveStaticTranslation(raw, locale);
      if (staticHit !== null) return staticHit;
      return localCache[raw.trim()] ?? raw;
    },
    [localCache, locale]
  );
}
