import type { Locale } from "./i18n";

export function resolveTtsEndpoint(): string {
  const raw = process.env.NEXT_PUBLIC_API_URL?.trim();
  const rootUrl = raw
    ? raw.replace(/\/+$/, "").replace(/\/api$/, "")
    : "http://localhost:8000";
  return `${rootUrl}/api/tts`;
}

export const TTS_LOCALE_MAP: Record<Locale, string> = {
  mr: "mr-IN",
  hi: "hi-IN",
  kn: "kn-IN",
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
  } else if (locale === "kn") {
    cleaned = cleaned.replace(
      /\bORD-(?:\d{4}-)?(\d+)\b/gi,
      (_match, numStr: string) => {
        const normalizedNum = String(Number.parseInt(numStr, 10));
        return `ಆರ್ಡರ್ ${normalizedNum}`;
      }
    );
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
  if (locale === "kn") {
    return findByPrefix("kn-in", "kn");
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

export function stripTextForSpeech(text: string, locale: Locale): string {
  let cleaned = (text || "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[*_`~#>]+/g, " ")
    .replace(/[\u{1F300}-\u{1FAFF}\u2600-\u27BF\uFE0F]/gu, " ")
    .replace(/[•·|→]+/g, ", ")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned) return "";
  cleaned = cleaned.replace(/₹\s*([0-9०-९,]+(?:\.[0-9०-९]+)?)/g, (_m, amt: string) => {
    let num = amt.replace(/,/g, "");
    if (num.endsWith(".00") || num.endsWith(".००")) {
      num = num.slice(0, -3);
    }
    if (locale === "mr") return `${num} रुपये`;
    if (locale === "hi") return `${num} रुपए`;
    if (locale === "kn") return `${num} ರೂಪಾಯಿ`;
    return `${num} rupees`;
  });
  return sanitizeTextForTts(cleaned, locale);
}

export function speakWithBrowserSpeech(params: {
  spokenText: string;
  locale: Locale;
  isCurrent?: () => boolean;
  onStart?: () => void;
  onEnd?: () => void;
  onUnsupported?: () => void;
}): boolean {
  const { spokenText, locale, isCurrent, onStart, onEnd, onUnsupported } = params;
  const checkCurrent = () => (isCurrent ? isCurrent() : true);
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
      if (checkCurrent()) onStart?.();
    };
    utterance.onend = () => {
      if (checkCurrent()) onEnd?.();
    };
    utterance.onerror = () => {
      if (checkCurrent()) {
        onEnd?.();
        onUnsupported?.();
      }
    };

    if (checkCurrent()) onStart?.();
    synth.speak(utterance);
    return true;
  } catch {
    if (checkCurrent()) {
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

  if (!browserOffline && fetchImpl && typeof Audio !== "undefined") {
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
        speakWithBrowserSpeech({
          spokenText,
          locale,
          isCurrent: () => token === playbackToken,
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
  speakWithBrowserSpeech({
    spokenText,
    locale,
    isCurrent: () => token === playbackToken,
    onStart,
    onEnd,
    onUnsupported,
  });
}
