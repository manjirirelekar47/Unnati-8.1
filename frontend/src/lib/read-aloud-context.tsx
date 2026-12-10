"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { usePathname } from "next/navigation";
import { isMockModeEnabled } from "./api";
import { useI18n } from "./i18n";
import { extractVisibleMainText } from "./read-aloud-dom";
import {
  READ_ALOUD_HEADER_COPY,
  type ReadAloudHeaderCopy,
} from "./read-aloud-summaries";
import {
  resolveTtsEndpoint,
  speakWithBrowserSpeech,
  stopTtsPlayback,
  stripTextForSpeech,
  TTS_LOCALE_MAP,
} from "./tts";

export { READ_ALOUD_HEADER_COPY, type ReadAloudHeaderCopy };

interface RegisteredPageSummary {
  text: string;
  priority: number;
  order: number;
}

export interface ReadAloudContextValue {
  isLoading: boolean;
  isSpeaking: boolean;
  activeId: string | null;
  error: string | null;
  lastProvider: string | null;
  speak: (text: string, id?: string) => Promise<void>;
  stop: () => void;
  speakActivePage: () => Promise<void>;
  registerPageSummary: (key: string, entry: { text: string; priority?: number }) => void;
  unregisterPageSummary: (key: string) => void;
  getActivePageSummaryText: () => string;
}

const ReadAloudContext = createContext<ReadAloudContextValue | undefined>(undefined);

const MAX_CLIENT_AUDIO_CACHE = 40;

export function ReadAloudProvider({ children }: { children: React.ReactNode }) {
  const { locale } = useI18n();
  const pathname = usePathname();
  const currentScope = `${pathname}::${locale}`;
  const copy = READ_ALOUD_HEADER_COPY[locale];

  const [isLoadingState, setIsLoadingState] = useState(false);
  const [isSpeakingState, setIsSpeakingState] = useState(false);
  const [activeIdState, setActiveIdState] = useState<string | null>(null);
  const [activeScopeState, setActiveScopeState] = useState<string>("");
  const [errorState, setErrorState] = useState<string | null>(null);
  const [lastProvider, setLastProvider] = useState<string | null>(null);

  const audioCacheRef = useRef<Map<string, string>>(new Map());
  const activeAudioRef = useRef<HTMLAudioElement | null>(null);
  const fetchAbortRef = useRef<AbortController | null>(null);
  const tokenRef = useRef<number>(0);
  const pageSummariesRef = useRef<Map<string, RegisteredPageSummary>>(new Map());
  const registrationSeqRef = useRef<number>(0);

  const stopActiveTrackOnly = useCallback(() => {
    tokenRef.current += 1;
    if (fetchAbortRef.current) {
      fetchAbortRef.current.abort();
      fetchAbortRef.current = null;
    }
    if (activeAudioRef.current) {
      activeAudioRef.current.onended = null;
      activeAudioRef.current.onerror = null;
      try {
        activeAudioRef.current.pause();
        activeAudioRef.current.currentTime = 0;
      } catch {
        // Ignore audio element pause issues
      }
      activeAudioRef.current = null;
    }
    stopTtsPlayback();
  }, []);

  const stop = useCallback(() => {
    stopActiveTrackOnly();
    setIsLoadingState(false);
    setIsSpeakingState(false);
    setActiveIdState(null);
    setActiveScopeState("");
  }, [stopActiveTrackOnly]);

  // Immediately stop external playback when route/tab or language changes
  useEffect(() => {
    stopActiveTrackOnly();
  }, [currentScope, stopActiveTrackOnly]);

  // Revoke cached blob URLs when unmounting root provider
  useEffect(() => {
    const cache = audioCacheRef.current;
    return () => {
      stopActiveTrackOnly();
      if (typeof URL !== "undefined") {
        for (const url of cache.values()) {
          try {
            URL.revokeObjectURL(url);
          } catch {
            // Ignore cleanup errors
          }
        }
      }
      cache.clear();
    };
  }, [stopActiveTrackOnly]);

  const registerPageSummary = useCallback(
    (key: string, entry: { text: string; priority?: number }) => {
      const cleaned = entry.text.trim();
      const prev = pageSummariesRef.current.get(key);
      const priority = entry.priority ?? 10;
      if (prev && prev.text === cleaned && prev.priority === priority) {
        return;
      }
      registrationSeqRef.current += 1;
      pageSummariesRef.current.set(key, {
        text: cleaned,
        priority,
        order: registrationSeqRef.current,
      });
    },
    []
  );

  const unregisterPageSummary = useCallback((key: string) => {
    pageSummariesRef.current.delete(key);
  }, []);

  const getActivePageSummaryText = useCallback(() => {
    let best: RegisteredPageSummary | null = null;
    for (const candidate of pageSummariesRef.current.values()) {
      if (!candidate.text) continue;
      if (
        !best ||
        candidate.priority > best.priority ||
        (candidate.priority === best.priority && candidate.order > best.order)
      ) {
        best = candidate;
      }
    }
    return best?.text ?? "";
  }, []);

  const playCachedOrBlobUrl = useCallback(
    async (
      objectUrl: string,
      token: number,
      id: string,
      fallbackText: string,
      scopeSnapshot: string
    ) => {
      const audio = new Audio(objectUrl);
      activeAudioRef.current = audio;

      audio.onended = () => {
        if (tokenRef.current !== token) return;
        activeAudioRef.current = null;
        setIsLoadingState(false);
        setIsSpeakingState(false);
        setActiveIdState(null);
      };
      audio.onerror = () => {
        if (tokenRef.current !== token) return;
        activeAudioRef.current = null;
        setIsLoadingState(false);
        speakWithBrowserSpeech({
          spokenText: fallbackText,
          locale,
          isCurrent: () => tokenRef.current === token,
          onStart: () => {
            setActiveScopeState(scopeSnapshot);
            setIsSpeakingState(true);
            setActiveIdState(id);
          },
          onEnd: () => {
            setIsSpeakingState(false);
            setActiveIdState(null);
          },
          onUnsupported: () => {
            setErrorState(copy.errorNotice);
          },
        });
      };

      await audio.play();
      if (tokenRef.current !== token) {
        audio.pause();
        return;
      }
      setActiveScopeState(scopeSnapshot);
      setIsLoadingState(false);
      setIsSpeakingState(true);
      setActiveIdState(id);
    },
    [copy.errorNotice, locale]
  );

  const speak = useCallback(
    async (rawText: string, id = "global") => {
      stopActiveTrackOnly();
      const scopeSnapshot = currentScope;
      setActiveScopeState(scopeSnapshot);
      setErrorState(null);

      const spokenText = stripTextForSpeech(rawText, locale);
      if (!spokenText) {
        setIsLoadingState(false);
        setIsSpeakingState(false);
        setActiveIdState(null);
        setErrorState(copy.emptyNotice);
        return;
      }

      const token = tokenRef.current;
      const cacheKey = `${locale}::${spokenText}`;
      const cachedUrl = audioCacheRef.current.get(cacheKey);
      const isOffline =
        typeof navigator !== "undefined" && navigator.onLine === false;

      if (cachedUrl && typeof Audio !== "undefined") {
        audioCacheRef.current.delete(cacheKey);
        audioCacheRef.current.set(cacheKey, cachedUrl);
        setLastProvider("client-cache");
        setIsLoadingState(false);
        setActiveIdState(id);
        try {
          await playCachedOrBlobUrl(cachedUrl, token, id, spokenText, scopeSnapshot);
          return;
        } catch {
          if (tokenRef.current !== token) return;
        }
      }

      if (!isOffline && !isMockModeEnabled() && typeof fetch !== "undefined" && typeof Audio !== "undefined") {
        const controller = new AbortController();
        fetchAbortRef.current = controller;
        const timeoutId = setTimeout(() => controller.abort(), 5000);
        setIsLoadingState(true);
        setIsSpeakingState(false);
        setActiveIdState(id);

        try {
          const response = await fetch(resolveTtsEndpoint(), {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Accept: "audio/wav, audio/mpeg",
            },
            body: JSON.stringify({
              text: spokenText,
              language: locale,
              lang: TTS_LOCALE_MAP[locale],
            }),
            signal: controller.signal,
          });

          clearTimeout(timeoutId);
          if (fetchAbortRef.current === controller) {
            fetchAbortRef.current = null;
          }
          if (tokenRef.current !== token) return;

          if (!response.ok) {
            throw new Error(`TTS HTTP ${response.status}`);
          }

          const providerHeader = response.headers.get("X-TTS-Provider");
          if (providerHeader) setLastProvider(providerHeader);

          const blob = await response.blob();
          if (tokenRef.current !== token) return;
          if (!blob || blob.size === 0) {
            throw new Error("Empty TTS audio response");
          }

          const objectUrl = URL.createObjectURL(blob);
          audioCacheRef.current.set(cacheKey, objectUrl);
          while (audioCacheRef.current.size > MAX_CLIENT_AUDIO_CACHE) {
            const oldest = audioCacheRef.current.entries().next().value as
              | [string, string]
              | undefined;
            if (!oldest) break;
            audioCacheRef.current.delete(oldest[0]);
            if (typeof URL !== "undefined") {
              try {
                URL.revokeObjectURL(oldest[1]);
              } catch {
                // Ignore revoke errors
              }
            }
          }

          await playCachedOrBlobUrl(objectUrl, token, id, spokenText, scopeSnapshot);
          return;
        } catch {
          clearTimeout(timeoutId);
          if (fetchAbortRef.current === controller) {
            fetchAbortRef.current = null;
          }
          if (tokenRef.current !== token) {
            return;
          }
        }
      }

      if (tokenRef.current !== token) return;
      setIsLoadingState(false);
      setLastProvider("browser-speech");
      speakWithBrowserSpeech({
        spokenText,
        locale,
        isCurrent: () => tokenRef.current === token,
        onStart: () => {
          setActiveScopeState(scopeSnapshot);
          setIsSpeakingState(true);
          setActiveIdState(id);
        },
        onEnd: () => {
          setIsSpeakingState(false);
          setActiveIdState(null);
        },
        onUnsupported: () => {
          setIsSpeakingState(false);
          setActiveIdState(null);
          setErrorState(copy.errorNotice);
        },
      });
    },
    [
      copy.emptyNotice,
      copy.errorNotice,
      currentScope,
      locale,
      playCachedOrBlobUrl,
      stopActiveTrackOnly,
    ]
  );

  const isScopeActive = activeScopeState === currentScope;
  const isLoading = isScopeActive && isLoadingState;
  const isSpeaking = isScopeActive && isSpeakingState;
  const activeId = isScopeActive ? activeIdState : null;
  const error = isScopeActive ? errorState : null;

  const speakActivePage = useCallback(async () => {
    if (isLoading || isSpeaking) {
      stop();
      return;
    }
    const candidate = getActivePageSummaryText() || extractVisibleMainText();
    if (!candidate.trim()) {
      setActiveScopeState(currentScope);
      setErrorState(copy.emptyNotice);
      return;
    }
    await speak(candidate, "header-page");
  }, [
    copy.emptyNotice,
    currentScope,
    getActivePageSummaryText,
    isLoading,
    isSpeaking,
    speak,
    stop,
  ]);

  const value = useMemo<ReadAloudContextValue>(
    () => ({
      isLoading,
      isSpeaking,
      activeId,
      error,
      lastProvider,
      speak,
      stop,
      speakActivePage,
      registerPageSummary,
      unregisterPageSummary,
      getActivePageSummaryText,
    }),
    [
      activeId,
      error,
      getActivePageSummaryText,
      isLoading,
      isSpeaking,
      lastProvider,
      registerPageSummary,
      speak,
      speakActivePage,
      stop,
      unregisterPageSummary,
    ]
  );

  return React.createElement(ReadAloudContext.Provider, { value }, children);
}

export function useReadAloud(): ReadAloudContextValue {
  const ctx = useContext(ReadAloudContext);
  if (!ctx) {
    throw new Error("useReadAloud must be used within a ReadAloudProvider");
  }
  return ctx;
}

export function useOptionalReadAloud(): ReadAloudContextValue | undefined {
  return useContext(ReadAloudContext);
}

export function usePageReadAloud(
  summaryText: string,
  options?: { priority?: number; enabled?: boolean }
): void {
  const ctx = useOptionalReadAloud();
  const key = useId();
  const enabled = options?.enabled ?? true;
  const priority = options?.priority ?? 10;

  useEffect(() => {
    if (!ctx) return;
    if (!enabled || !summaryText.trim()) {
      ctx.unregisterPageSummary(key);
      return;
    }
    ctx.registerPageSummary(key, { text: summaryText, priority });
    return () => {
      ctx.unregisterPageSummary(key);
    };
  }, [ctx, enabled, key, priority, summaryText]);
}
