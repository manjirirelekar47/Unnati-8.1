import type { Locale } from "./i18n";

function resolveTtsEndpoint(): string {
  const raw = process.env.NEXT_PUBLIC_API_URL?.trim();
  const rootUrl = raw
    ? raw.replace(/\/+$/, "").replace(/\/api$/, "")
    : "http://localhost:8000";
  return `${rootUrl}/api/tts`;
}

export const TTS_LOCALE_MAP: Record<Locale, string> = {
  mr: "mr-IN",
  hi: "hi-IN",
  en: "en-IN",
};

const ASCII_TO_DEVANAGARI: Record<string, string> = {
  "0": "०",
  "1": "१",
  "2": "२",
  "3": "३",
  "4": "४",
  "5": "५",
  "6": "६",
  "7": "७",
  "8": "८",
  "9": "९",
};

function toDevanagariDigits(value: string): string {
  return value.replace(/[0-9]/g, (digit) => ASCII_TO_DEVANAGARI[digit] ?? digit);
}

/**
 * Normalize text before TTS playback.
 * For Marathi, converts alphanumeric order codes (e.g. ORD-2026-101 -> "ऑर्डर १०१")
 * and ASCII digits into Devanagari so voices pronounce numbers and order IDs naturally.
 */
export function sanitizeTextForTts(text: string, locale: Locale): string {
  let cleaned = text.replace(/\s+/g, " ").trim();
  if (!cleaned) return "";

  if (locale === "mr") {
    cleaned = cleaned.replace(
      /\bORD-(?:\d{4}-)?(\d+)\b/gi,
      (_match, numStr: string) => {
        const normalizedNum = String(Number.parseInt(numStr, 10));
        return `ऑर्डर ${toDevanagariDigits(normalizedNum)}`;
      }
    );
    cleaned = toDevanagariDigits(cleaned);
    cleaned = cleaned.replace(/[•·]/g, ",");
  }

  return cleaned.replace(/\s+/g, " ").trim();
}

export interface SpeechVoiceLike {
  lang: string;
  name?: string;
}

/**
 * Select the best browser SpeechSynthesis voice for offline fallback.
 * For Marathi, prefers mr-IN and falls back to hi-IN — never selects an English voice.
 */
export function selectFallbackSpeechVoice<T extends SpeechVoiceLike>(
  voices: T[],
  locale: Locale
): T | null {
  if (!Array.isArray(voices) || voices.length === 0) return null;

  const findByPrefix = (exact: string, prefix: string): T | null =>
    voices.find((v) => v.lang.toLowerCase() === exact) ??
    voices.find((v) => v.lang.toLowerCase().startsWith(prefix)) ??
    null;

  if (locale === "mr") {
    return findByPrefix("mr-in", "mr") ?? findByPrefix("hi-in", "hi");
  }
  if (locale === "hi") {
    return findByPrefix("hi-in", "hi");
  }
  return findByPrefix("en-in", "en");
}

let activeAudio: HTMLAudioElement | null = null;
let activeObjectUrl: string | null = null;
let activeFetchController: AbortController | null = null;
let playbackToken = 0;

function cleanupAudioElement(): void {
  if (activeAudio) {
    activeAudio.onended = null;
    activeAudio.onerror = null;
    try {
      activeAudio.pause();
      activeAudio.currentTime = 0;
    } catch {
      // Ignore audio pause errors in non-DOM test environments
    }
    activeAudio = null;
  }
  if (activeObjectUrl && typeof URL !== "undefined") {
    try {
      URL.revokeObjectURL(activeObjectUrl);
    } catch {
      // Ignore revoke errors
    }
    activeObjectUrl = null;
  }
}

export function stopTtsPlayback(): void {
  playbackToken += 1;
  if (activeFetchController) {
    activeFetchController.abort();
    activeFetchController = null;
  }
  cleanupAudioElement();
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore speechSynthesis cancel errors
    }
  }
}

export interface PlayTtsOptions {
  text: string;
  locale: Locale;
  offline?: boolean;
  fetchImpl?: typeof fetch;
  onStart?: () => void;
  onEnd?: () => void;
  onUnsupported?: () => void;
}

function speakWithBrowserFallback(params: {
  spokenText: string;
  locale: Locale;
  token: number;
  onStart?: () => void;
  onEnd?: () => void;
  onUnsupported?: () => void;
}): boolean {
  const { spokenText, locale, token, onStart, onEnd, onUnsupported } = params;
  if (
    typeof window === "undefined" ||
    !("speechSynthesis" in window) ||
    typeof SpeechSynthesisUtterance === "undefined"
  ) {
    onEnd?.();
    onUnsupported?.();
    return false;
  }

  try {
    const synth = window.speechSynthesis;
    synth.cancel();

    const utterance = new SpeechSynthesisUtterance(spokenText);
    const targetBcp47 = TTS_LOCALE_MAP[locale];
    const voices = synth.getVoices();
    const matchedVoice = selectFallbackSpeechVoice(voices, locale);

    if (matchedVoice) {
      utterance.voice = matchedVoice;
      utterance.lang = matchedVoice.lang || targetBcp47;
    } else {
      utterance.lang = targetBcp47;
    }
    utterance.rate = 0.95;

    utterance.onstart = () => {
      if (token === playbackToken) onStart?.();
    };
    utterance.onend = () => {
      if (token === playbackToken) onEnd?.();
    };
    utterance.onerror = () => {
      if (token === playbackToken) {
        onEnd?.();
        onUnsupported?.();
      }
    };

    if (token === playbackToken) onStart?.();
    synth.speak(utterance);
    return true;
  } catch {
    if (token === playbackToken) {
      onEnd?.();
      onUnsupported?.();
    }
    return false;
  }
}

/**
 * Play read-aloud text.
 * Uses backend neural edge-tts (/api/tts) via HTML5 Audio for Marathi (mr-IN),
 * and falls back cleanly to browser speechSynthesis (mr-IN or hi-IN, never English) when offline/unreachable.
 */
export async function playTtsReadback(options: PlayTtsOptions): Promise<void> {
  const {
    text,
    locale,
    offline = false,
    fetchImpl = typeof fetch !== "undefined" ? fetch : undefined,
    onStart,
    onEnd,
    onUnsupported,
  } = options;

  stopTtsPlayback();
  const token = playbackToken;
  const spokenText = sanitizeTextForTts(text, locale);
  if (!spokenText) {
    onEnd?.();
    return;
  }

  const browserOffline =
    offline || (typeof navigator !== "undefined" && navigator.onLine === false);

  if (locale === "mr" && !browserOffline && fetchImpl && typeof Audio !== "undefined") {
    const controller = new AbortController();
    activeFetchController = controller;
    const timeoutId = setTimeout(() => controller.abort(), 8000);

    try {
      onStart?.();
      const response = await fetchImpl(resolveTtsEndpoint(), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "audio/mpeg",
        },
        body: JSON.stringify({
          text: spokenText,
          lang: TTS_LOCALE_MAP[locale],
        }),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);
      if (activeFetchController === controller) {
        activeFetchController = null;
      }
      if (token !== playbackToken) return;

      if (!response.ok) {
        throw new Error(`TTS HTTP ${response.status}`);
      }

      const blob = await response.blob();
      if (token !== playbackToken) return;
      if (!blob || blob.size === 0) {
        throw new Error("Empty TTS audio response");
      }

      const objectUrl = URL.createObjectURL(blob);
      activeObjectUrl = objectUrl;
      const audio = new Audio(objectUrl);
      activeAudio = audio;

      audio.onended = () => {
        if (token === playbackToken) {
          cleanupAudioElement();
          onEnd?.();
        }
      };
      audio.onerror = () => {
        if (token !== playbackToken) return;
        cleanupAudioElement();
        speakWithBrowserFallback({
          spokenText,
          locale,
          token,
          onStart,
          onEnd,
          onUnsupported,
        });
      };

      await audio.play();
      return;
    } catch (err) {
      clearTimeout(timeoutId);
      if (activeFetchController === controller) {
        activeFetchController = null;
      }
      if (token !== playbackToken) {
        // Canceled by user click or unmount
        return;
      }
      if (err instanceof Error && err.name === "AbortError" && token !== playbackToken) {
        return;
      }
      cleanupAudioElement();
    }
  }

  if (token !== playbackToken) return;
  speakWithBrowserFallback({
    spokenText,
    locale,
    token,
    onStart,
    onEnd,
    onUnsupported,
  });
}
