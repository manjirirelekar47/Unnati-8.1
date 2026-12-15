"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  Delete,
  Keyboard,
  Mic,
  MicOff,
  Send,
  ShieldAlert,
  Sparkles,
  Square,
  Volume2,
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
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  apiClient,
  createIdempotencyKey,
  getAuthToken,
  isMockModeEnabled,
  isOfflineOrTransientError,
} from "@/lib/api";
import { resolveActiveMemberIdentity } from "@/lib/approvals-quorum";
import { type Locale, useI18n } from "@/lib/i18n";
import { MOCK_ORDERS } from "@/lib/mock-data";
import { buildIdempotencyKey, enqueueOfflineItem } from "@/lib/offline-queue";
import { useTranslatedTextLookup } from "@/lib/dynamic-translate";
import { useRole } from "@/lib/role-context";
import Link from "next/link";
import {
  doesOrderMatchMemberSkills,
  getProfilePageCopy,
} from "@/lib/profile-i18n";
import { localizeCategoryLabel } from "@/lib/workspace-pages-i18n";
import {
  usePageReadAloud,
  useReadAloud,
} from "@/lib/read-aloud-context";
import {
  buildWorkLogReadback,
  extractWorkLogLocally,
  extractWorkLogWithFallback,
  getDefaultWorkLogPresetForOrder,
  localizeTaskName,
  localizeUnitName,
  QUICK_TASK_OPTIONS,
  VOICE_LOCALE_MAP,
  WORK_LOG_COPY,
  type ExtractedWorkLog,
} from "@/lib/work-log-voice";
import type { Order, OrderAssignmentItem, WorkLogInput } from "@/types/api";

interface BrowserSpeechRecognitionAlternative {
  transcript: string;
}

interface BrowserSpeechRecognitionResult {
  isFinal: boolean;
  0: BrowserSpeechRecognitionAlternative;
}

interface BrowserSpeechRecognitionEvent {
  results: ArrayLike<BrowserSpeechRecognitionResult>;
}

interface BrowserSpeechRecognitionErrorEvent {
  error: string;
}

interface BrowserSpeechRecognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onresult: ((event: BrowserSpeechRecognitionEvent) => void) | null;
  onerror: ((event: BrowserSpeechRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionConstructor = new () => BrowserSpeechRecognition;

interface RecordedWorkLogItem {
  id: string;
  orderTitle: string;
  taskName: string;
  quantity: number;
  unitLabel: string;
  language: Locale;
  queuedOffline: boolean;
  timestamp: string;
}

function getSpeechRecognitionCtor(): SpeechRecognitionConstructor | null {
  if (typeof window === "undefined") return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

function findPreferredWorkLogOrder(orderList: Order[]): Order | undefined {
  return (
    orderList.find(
      (o) =>
        o.code === "ORD-2026-101" ||
        o.id === "10000000-0000-4000-8000-000000000101" ||
        /cotton tote/i.test(o.title)
    ) ?? orderList[0]
  );
}

export default function WorkLogPage() {
  const { locale } = useI18n();
  const { role, demoAccountName, isHydrated, userProfile } = useRole();
  const copy = WORK_LOG_COPY[locale];
  const profileCopy = getProfilePageCopy(locale);
  const isMember = role === "member";
  const memberSkills = useMemo(
    () => userProfile?.skills ?? [],
    [userProfile?.skills]
  );
  const hasMemberSkills = memberSkills.length > 0;

  const [demoAccounts, setDemoAccounts] = useState<
    Array<{ memberId: string; role: string; displayName: string }>
  >([]);
  const [orders, setOrders] = useState<Order[]>(MOCK_ORDERS);
  const [selectedOrderId, setSelectedOrderId] = useState<string>(MOCK_ORDERS[0].id);
  const dynamicOrderTexts = useMemo(
    () => orders.flatMap((ord) => [ord.title, ord.buyerName]),
    [orders]
  );
  const tx = useTranslatedTextLookup(dynamicOrderTexts, locale);
  const [simulatedOffline, setSimulatedOffline] = useState<boolean>(false);
  const [browserOnline, setBrowserOnline] = useState<boolean>(true);
  const [entryMode, setEntryMode] = useState<"voice" | "keypad">("voice");

  const initialPreset = useMemo(
    () => getDefaultWorkLogPresetForOrder(MOCK_ORDERS[0], locale),
    // Initial default derived on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );
  const [transcript, setTranscript] = useState<string>(initialPreset.samplePhrase);
  const [keypadQtyText, setKeypadQtyText] = useState<string>(
    String(initialPreset.quantity)
  );
  const [keypadTaskName, setKeypadTaskName] = useState<string>(
    initialPreset.taskName
  );
  const [keypadUnit, setKeypadUnit] = useState<string>(initialPreset.unit);

  const [extracted, setExtracted] = useState<ExtractedWorkLog>(() =>
    extractWorkLogLocally(initialPreset.samplePhrase, locale)
  );
  const [extracting, setExtracting] = useState<boolean>(false);
  const initializedOrderRef = useRef<boolean>(false);

  const [listeningMode, setListeningMode] = useState<"idle" | "speech" | "audio">("idle");
  const [voiceFeedback, setVoiceFeedback] = useState<string | null>(null);
  const [micFallbackActive, setMicFallbackActive] = useState<boolean>(false);
  const {
    speak,
    stop,
    isSpeaking: globalIsSpeaking,
    isLoading: globalIsLoading,
    activeId: globalActiveId,
    error: readAloudError,
  } = useReadAloud();
  const speaking =
    (globalIsSpeaking || globalIsLoading) && globalActiveId === "worklog-card";
  const ttsNotice = readAloudError;
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [submitFeedback, setSubmitFeedback] = useState<{
    kind: "success" | "offline" | "error";
    text: string;
  } | null>(null);

  const [recentLogs, setRecentLogs] = useState<RecordedWorkLogItem[]>([]);
  const [orderAssignments, setOrderAssignments] = useState<OrderAssignmentItem[]>([]);
  const [selectedAssignmentId, setSelectedAssignmentId] = useState<string>("");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState<number>(0);

  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  const applyOrderPreset = useCallback(
    (order: Order | undefined, nextLocale: Locale) => {
      if (!order) return;
      const preset = getDefaultWorkLogPresetForOrder(order, nextLocale);
      setSelectedOrderId(order.id);
      setKeypadTaskName(preset.taskName);
      setKeypadUnit(preset.unit);
      setKeypadQtyText(String(preset.quantity));
      setTranscript(preset.samplePhrase);
      setExtracted(extractWorkLogLocally(preset.samplePhrase, nextLocale));
    },
    []
  );

  useEffect(() => {
    let active = true;
    Promise.all([
      apiClient.listOrders({ role, locale }),
      apiClient.getDemoAccounts().catch(() => null),
    ])
      .then(([fetched, accountsRes]) => {
        if (!active) return;
        setLoadError(null);
        if (!isMockModeEnabled()) {
          setOrders(fetched);
          if (!initializedOrderRef.current) {
            const preferred = findPreferredWorkLogOrder(fetched);
            if (preferred) {
              initializedOrderRef.current = true;
              applyOrderPreset(preferred, locale);
            } else {
              setSelectedOrderId("");
            }
          } else {
            setSelectedOrderId((prev) =>
              fetched.some((order) => order.id === prev)
                ? prev
                : findPreferredWorkLogOrder(fetched)?.id ?? ""
            );
          }
        } else if (fetched.length > 0) {
          setOrders(fetched);
          if (!initializedOrderRef.current) {
            const preferred = findPreferredWorkLogOrder(fetched);
            if (preferred) {
              initializedOrderRef.current = true;
              applyOrderPreset(preferred, locale);
            }
          } else {
            setSelectedOrderId((prev) =>
              fetched.some((order) => order.id === prev)
                ? prev
                : findPreferredWorkLogOrder(fetched)?.id ?? ""
            );
          }
        }
        if (accountsRes?.accounts?.length) {
          setDemoAccounts(
            accountsRes.accounts.map((acc) => ({
              memberId: acc.memberId,
              role: acc.role,
              displayName: acc.displayName,
            }))
          );
        }
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(
          err instanceof Error && err.message
            ? err.message
            : locale === "mr"
            ? "बॅकएंडवरून ऑर्डर्स लोड करता आल्या नाहीत."
            : locale === "hi"
            ? "बैकएंड से ऑर्डर लोड नहीं हो सके।"
            : locale === "kn"
            ? "ಬ್ಯಾಕೆಂಡ್‌ನಿಂದ ಆರ್ಡರ್‌ಗಳನ್ನು ಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ."
            : "Could not load orders from backend."
        );
      });
    return () => {
      active = false;
    };
  }, [applyOrderPreset, locale, reloadNonce, role]);

  const activeMember = useMemo(
    () =>
      resolveActiveMemberIdentity({
        role,
        demoAccountName,
        authToken: isHydrated ? getAuthToken() : null,
        demoAccounts,
      }),
    [demoAccountName, demoAccounts, isHydrated, role]
  );

  useEffect(() => {
    const targetOrderId = selectedOrderId || orders[0]?.id;
    if (!targetOrderId) {
      return;
    }
    let active = true;
    apiClient
      .listOrderAssignments(targetOrderId, { role, locale })
      .then((rows) => {
        if (!active) return;
        setOrderAssignments(rows);
        const ownMatch =
          rows.find((a) => a.memberId === activeMember.memberId && a.status !== "done") ??
          rows.find((a) => a.memberId === activeMember.memberId);
        setSelectedAssignmentId(ownMatch?.id ?? "");
      })
      .catch(() => {
        if (!active) return;
        setOrderAssignments([]);
        setSelectedAssignmentId("");
      });
    return () => {
      active = false;
    };
  }, [activeMember.memberId, locale, orders, role, selectedOrderId]);

  useEffect(() => {
    const syncStatus = () => {
      if (typeof navigator !== "undefined") {
        setBrowserOnline(navigator.onLine);
      }
    };
    syncStatus();
    window.addEventListener("online", syncStatus);
    window.addEventListener("offline", syncStatus);
    return () => {
      window.removeEventListener("online", syncStatus);
      window.removeEventListener("offline", syncStatus);
    };
  }, []);

  const effectiveOffline = simulatedOffline || !browserOnline;

  const selectedOrder = useMemo(
    () => orders.find((o) => o.id === selectedOrderId) ?? orders[0],
    [orders, selectedOrderId]
  );

  const runExtraction = useCallback(
    async (textToParse: string) => {
      const trimmed = textToParse.trim();
      if (!trimmed) {
        setExtracted(extractWorkLogLocally("", locale));
        return;
      }
      const preset = getDefaultWorkLogPresetForOrder(selectedOrder, locale);
      if (trimmed === preset.samplePhrase) {
        setExtracted(extractWorkLogLocally(trimmed, locale));
        return;
      }
      setExtracting(true);
      try {
        const res = await extractWorkLogWithFallback({
          transcript: textToParse,
          locale,
          offline: effectiveOffline,
          mockMode: isMockModeEnabled(),
          requestBackendExtraction: (body) =>
            apiClient.post("/api/voice/intake", body, {
              role,
              locale,
              timeoutMs: 8000,
            }),
        });
        setExtracted(res);
      } finally {
        setExtracting(false);
      }
    },
    [effectiveOffline, locale, role, selectedOrder]
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      void runExtraction(transcript);
    }, 180);
    return () => clearTimeout(timer);
  }, [transcript, runExtraction]);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        mediaRecorderRef.current.stop();
      }
      mediaStreamRef.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  const applyKeypadState = useCallback(
    (nextQtyText: string, nextTaskName: string, nextUnit: string, nextLocale: Locale) => {
      const option = QUICK_TASK_OPTIONS.find((opt) => opt.taskName === nextTaskName);
      const taskLabel = option
        ? option.labels[nextLocale]
        : localizeTaskName(nextTaskName, nextLocale);
      const qtyNum = Number(nextQtyText);
      const phrase =
        Number.isFinite(qtyNum) && qtyNum > 0
          ? `${qtyNum} ${nextUnit} ${taskLabel}`
          : taskLabel;

      setTranscript(phrase);
      setExtracted({
        task_name: nextTaskName,
        quantity_done: Number.isFinite(qtyNum) && qtyNum > 0 ? qtyNum : null,
        unit: nextUnit,
        needs_clarification: !Number.isFinite(qtyNum) || qtyNum <= 0 || nextTaskName === "unknown",
        transcript: phrase,
        language: nextLocale,
        readback: buildWorkLogReadback(
          {
            task_name: nextTaskName,
            quantity_done: Number.isFinite(qtyNum) && qtyNum > 0 ? qtyNum : null,
            unit: nextUnit,
            needs_clarification:
              !Number.isFinite(qtyNum) || qtyNum <= 0 || nextTaskName === "unknown",
          },
          nextLocale
        ),
        injection_detected: false,
        source: "local_fallback",
      });
    },
    []
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      const matchingQuick = QUICK_TASK_OPTIONS.find((opt) =>
        Object.values(opt.samplePhrase).includes(transcript)
      );
      if (matchingQuick && transcript !== matchingQuick.samplePhrase[locale]) {
        setTranscript(matchingQuick.samplePhrase[locale]);
      } else if (entryMode === "keypad") {
        applyKeypadState(keypadQtyText, keypadTaskName, keypadUnit, locale);
      }
    }, 0);
    return () => clearTimeout(timer);
  }, [applyKeypadState, entryMode, keypadQtyText, keypadTaskName, keypadUnit, locale, transcript]);

  const stopActiveListening = useCallback(() => {
    if (recognitionRef.current) {
      recognitionRef.current.stop();
      recognitionRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
    setListeningMode("idle");
  }, []);

  const startAudioCaptureFallback = useCallback(async () => {
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== "function" ||
      typeof MediaRecorder === "undefined"
    ) {
      setMicFallbackActive(true);
      setVoiceFeedback(copy.micUnavailableNotice);
      setListeningMode("idle");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      audioChunksRef.current = [];

      const preferredMime = MediaRecorder.isTypeSupported("audio/webm")
        ? "audio/webm"
        : "";
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      recorder.ondataavailable = (event: BlobEvent) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        const mimeType = recorder.mimeType || "audio/webm";
        const blob = new Blob(audioChunksRef.current, { type: mimeType });
        stream.getTracks().forEach((track) => track.stop());
        mediaStreamRef.current = null;
        mediaRecorderRef.current = null;
        setListeningMode("idle");

        const fallbackOption =
          QUICK_TASK_OPTIONS.find((opt) => opt.taskName === keypadTaskName) ??
          QUICK_TASK_OPTIONS[0];
        const sizeKb = Math.max(1, Math.round(blob.size / 1024));

        if (blob.size <= 0 || effectiveOffline) {
          const sample = fallbackOption.samplePhrase[locale];
          setTranscript(sample);
          setVoiceFeedback(copy.micOfflineSampleNotice(sizeKb, mimeType));
          return;
        }

        setExtracting(true);
        void apiClient
          .transcribeVoiceAudio(
            {
              blob,
              mimeType,
              locale: VOICE_LOCALE_MAP[locale],
            },
            { role, locale }
          )
          .then((sttRes) => {
            const spoken = sttRes.transcript?.trim();
            if (spoken) {
              setTranscript(spoken);
            }
            const ext = sttRes.extracted;
            if (ext?.taskName && typeof ext.quantityDone === "number" && ext.quantityDone > 0) {
              setExtracted({
                task_name: ext.taskName,
                quantity_done: ext.quantityDone,
                unit: ext.unit || "units",
                needs_clarification: Boolean(ext.needsClarification),
                transcript: spoken || fallbackOption.samplePhrase[locale],
                language: locale,
                readback:
                  ext.readback ||
                  buildWorkLogReadback(
                    {
                      task_name: ext.taskName,
                      quantity_done: ext.quantityDone,
                      unit: ext.unit || "units",
                      needs_clarification: Boolean(ext.needsClarification),
                    },
                    locale
                  ),
                injection_detected: Boolean(ext.injectionDetected),
                source: "backend_api",
              });
            }
            setVoiceFeedback(copy.micTranscribedNotice(sizeKb, mimeType));
          })
          .catch(() => {
            const sample = fallbackOption.samplePhrase[locale];
            setTranscript(sample);
            setMicFallbackActive(true);
            setVoiceFeedback(copy.micQuickFallbackNotice(sizeKb, mimeType));
          })
          .finally(() => {
            setExtracting(false);
          });
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setListeningMode("audio");
      setMicFallbackActive(false);
      setVoiceFeedback(null);
    } catch {
      setListeningMode("idle");
      setMicFallbackActive(true);
      setVoiceFeedback(copy.micPermissionDeniedNotice);
    }
  }, [copy, effectiveOffline, keypadTaskName, locale, role]);

  const handleMicToggle = async () => {
    setSubmitFeedback(null);
    if (listeningMode !== "idle") {
      stopActiveListening();
      return;
    }

    const RecognitionCtor = getSpeechRecognitionCtor();
    if (!RecognitionCtor) {
      await startAudioCaptureFallback();
      return;
    }

    try {
      const recognition = new RecognitionCtor();
      recognition.lang = VOICE_LOCALE_MAP[locale];
      recognition.interimResults = true;
      recognition.continuous = false;
      recognition.maxAlternatives = 1;

      recognition.onresult = (event: BrowserSpeechRecognitionEvent) => {
        const pieces: string[] = [];
        for (let i = 0; i < event.results.length; i += 1) {
          const item = event.results[i]?.[0]?.transcript;
          if (item) pieces.push(item);
        }
        const combined = pieces.join(" ").trim();
        if (combined) {
          setTranscript(combined);
        }
      };

      recognition.onerror = (event: BrowserSpeechRecognitionErrorEvent) => {
        recognitionRef.current = null;
        setListeningMode("idle");
        if (event.error === "not-allowed" || event.error === "service-not-allowed") {
          setMicFallbackActive(true);
          setVoiceFeedback(copy.micPermissionDeniedNotice);
        } else {
          void startAudioCaptureFallback();
        }
      };

      recognition.onend = () => {
        recognitionRef.current = null;
        setListeningMode("idle");
      };

      recognitionRef.current = recognition;
      setMicFallbackActive(false);
      setVoiceFeedback(null);
      setListeningMode("speech");
      recognition.start();
    } catch {
      await startAudioCaptureFallback();
    }
  };

  const handleDigitTap = (digit: string) => {
    const next = keypadQtyText === "0" ? digit : `${keypadQtyText}${digit}`.slice(0, 4);
    setKeypadQtyText(next);
    applyKeypadState(next, keypadTaskName, keypadUnit, locale);
  };

  const handleIncrementTap = (delta: number) => {
    const current = Number(keypadQtyText) || 0;
    const next = String(Math.min(9999, current + delta));
    setKeypadQtyText(next);
    applyKeypadState(next, keypadTaskName, keypadUnit, locale);
  };

  const handleBackspaceTap = () => {
    const next = keypadQtyText.length > 1 ? keypadQtyText.slice(0, -1) : "0";
    setKeypadQtyText(next);
    applyKeypadState(next, keypadTaskName, keypadUnit, locale);
  };

  const handleClearKeypad = () => {
    setKeypadQtyText("0");
    applyKeypadState("0", keypadTaskName, keypadUnit, locale);
  };

  const handleQuickTaskPick = (taskName: string, unit: string) => {
    setKeypadTaskName(taskName);
    setKeypadUnit(unit);
    applyKeypadState(keypadQtyText, taskName, unit, locale);
  };

  const workLogPageSummary = useMemo(() => {
    const todayUnits = recentLogs.reduce((sum, l) => sum + (l.quantity || 0), 0);
    const activeTitle = selectedOrder?.title ? tx(selectedOrder.title) : "";
    if (locale === "mr") {
      return `${copy.title}. ${activeTitle ? `सध्याची ऑर्डर: ${activeTitle}. ` : ""}बोलून किंवा बटण पॅडने पूर्ण झालेले काम नोंदवा. ${extracted.readback}. आजच्या सत्रात ${todayUnits} नग नोंदवले आहेत.`;
    }
    if (locale === "hi") {
      return `${copy.title}। ${activeTitle ? `वर्तमान ऑर्डर: ${activeTitle}। ` : ""}आवाज़ या कीपैड बटन से पूरा किया गया काम दर्ज करें। ${extracted.readback}। आज इस सत्र में ${todayUnits} इकाइयां दर्ज की गई हैं।`;
    }
    if (locale === "kn") {
      return `${copy.title}. ${activeTitle ? `ಆಯ್ಕೆಮಾಡಿದ ಆರ್ಡರ್: ${activeTitle}. ` : ""}ಧ್ವನಿ ಅಥವಾ 1-ಟ್ಯಾಪ್ ಕೀಪ್ಯಾಡ್ ಮೂಲಕ ಪೂರ್ಣಗೊಂಡ ಕೆಲಸವನ್ನು ದಾಖಲಿಸಿ. ${extracted.readback}. ಇಂದು ದಾಖಲಾದ ಒಟ್ಟು ಘಟಕಗಳು: ${todayUnits}.`;
    }
    return `${copy.title}. ${activeTitle ? `Selected order: ${activeTitle}. ` : ""}Log completed work by voice or 1-tap keypad. ${extracted.readback}. Total units logged today: ${todayUnits}.`;
  }, [copy.title, extracted.readback, locale, recentLogs, selectedOrder, tx]);

  usePageReadAloud(workLogPageSummary);

  const handleSpeakReadback = () => {
    if (speaking) {
      stop();
      return;
    }
    void speak(extracted.readback, "worklog-card");
  };

  const handleSubmitWorkLog = async () => {
    setSubmitFeedback(null);
    if (
      extracted.needs_clarification ||
      extracted.task_name === "unknown" ||
      extracted.quantity_done === null ||
      extracted.quantity_done <= 0
    ) {
      setSubmitFeedback({ kind: "error", text: copy.clarificationWarning });
      return;
    }

    const quantity = Math.max(1, Math.round(extracted.quantity_done));
    const targetOrderId = selectedOrder?.id ?? MOCK_ORDERS[0].id;
    const payload: WorkLogInput = {
      orderId: targetOrderId,
      itemId: selectedOrder?.items[0]?.id,
      ...(selectedAssignmentId ? { assignmentId: selectedAssignmentId } : {}),
      memberId: activeMember.memberId,
      taskName: extracted.task_name,
      quantity,
      unitLabel: extracted.unit,
      notes: extracted.transcript,
    };

    const idempotencyKey = buildIdempotencyKey("work_log", targetOrderId, {
      ...payload,
      slot: new Date().toISOString().slice(0, 16),
    });

    setSubmitting(true);
    try {
      if (effectiveOffline) {
        await enqueueOfflineItem({
          actionType: "work_log",
          endpoint: "/api/work-logs",
          method: "POST",
          payload,
          idempotencyKey,
        });
        setRecentLogs((prev) => [
          {
            id: idempotencyKey,
            orderTitle: selectedOrder?.title ?? "SHG Order",
            taskName: extracted.task_name,
            quantity,
            unitLabel: extracted.unit,
            language: locale,
            queuedOffline: true,
            timestamp: new Date().toLocaleTimeString(),
          },
          ...prev,
        ]);
        setSubmitFeedback({ kind: "offline", text: copy.savedOfflineMessage });
        return;
      }

      try {
        const res = await apiClient.submitWorkLog(payload, {
          idempotencyKey,
          role,
          locale,
        });
        setRecentLogs((prev) => [
          {
            id: res.id || createIdempotencyKey(),
            orderTitle: selectedOrder?.title ?? "SHG Order",
            taskName: extracted.task_name,
            quantity,
            unitLabel: extracted.unit,
            language: locale,
            queuedOffline: false,
            timestamp: new Date().toLocaleTimeString(),
          },
          ...prev,
        ]);
        setSubmitFeedback({ kind: "success", text: copy.savedOnlineMessage });
      } catch (err) {
        if (!isOfflineOrTransientError(err)) {
          setSubmitFeedback({
            kind: "error",
            text: err instanceof Error ? err.message : copy.clarificationWarning,
          });
          return;
        }
        // Automatic offline resilience only if live backend is unreachable or transiently failed
        await enqueueOfflineItem({
          actionType: "work_log",
          endpoint: "/api/work-logs",
          method: "POST",
          payload,
          idempotencyKey,
        });
        setRecentLogs((prev) => [
          {
            id: idempotencyKey,
            orderTitle: selectedOrder?.title ?? "SHG Order",
            taskName: extracted.task_name,
            quantity,
            unitLabel: extracted.unit,
            language: locale,
            queuedOffline: true,
            timestamp: new Date().toLocaleTimeString(),
          },
          ...prev,
        ]);
        setSubmitFeedback({ kind: "offline", text: copy.savedOfflineMessage });
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & In-Page Language Switcher */}
      <section className="flex flex-col gap-4 rounded-2xl border border-border-warm bg-surface-ivory p-5 sm:p-6 lg:flex-row lg:items-center lg:justify-between">
        <div className="space-y-1.5">
          <Badge
            variant="outline"
            className="border-accent-blush bg-accent-blush/20 text-xs font-semibold text-ink-plum"
          >
            <ClipboardList className="mr-1.5 size-3.5 text-accent-terracotta" />
            {copy.eyebrow}
          </Badge>
          <h1 className="text-2xl font-bold tracking-tight text-ink-plum sm:text-3xl">
            {copy.title}
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-ink-body">
            {copy.subtitle}
          </p>
        </div>
      </section>

      {/* Offline Queue Banner */}
      <OfflineQueueBanner
        simulatedOffline={simulatedOffline}
        onToggleSimulatedOffline={setSimulatedOffline}
      />

      {isMember && !hasMemberSkills && (
        <div
          data-testid="work-log-no-skills-banner"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E2C98A] bg-[#FBF2DB]/80 px-4 py-3 text-sm text-[#7D510D]"
        >
          <div className="flex items-center gap-2">
            <Sparkles className="size-4 shrink-0 text-[#9B5F0D]" />
            <span>{profileCopy.ordersIntegration.noSkillsBanner}</span>
          </div>
          <Button
            type="button"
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

      {loadError && (
        <div
          role="alert"
          data-testid="work-log-error-banner"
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

      {/* Order Picker */}
      <Card className="rounded-2xl border-border-warm bg-surface-ivory shadow-none">
        <CardContent className="flex flex-col gap-3 pt-1 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                {copy.orderLabel}
              </p>
              {isMember &&
                hasMemberSkills &&
                selectedOrder &&
                doesOrderMatchMemberSkills(selectedOrder, memberSkills) && (
                  <Badge
                    variant="outline"
                    className="h-auto border-[#C2DEC8] bg-[#EEF6F0] py-0.5 text-left text-[10px] font-semibold whitespace-normal text-[#244D32]"
                  >
                    <Sparkles className="mr-1 size-3 shrink-0" />
                    {profileCopy.ordersIntegration.matchesSkillBadge}
                  </Badge>
                )}
            </div>
            <p className="text-sm font-medium text-ink-body">
              {tx(selectedOrder?.buyerName)} •{" "}
              {selectedOrder?.categoryLabel
                ? localizeCategoryLabel(selectedOrder.categoryLabel, locale)
                : ""}
            </p>
            {selectedAssignmentId && (
              <p
                data-testid="active-assignment-badge"
                className="text-xs font-medium text-[#244D32]"
              >
                {(() => {
                  const matched = orderAssignments.find(
                    (a) => a.id === selectedAssignmentId
                  );
                  if (!matched) return null;
                  return locale === "mr"
                    ? `नेमलेले काम: ${matched.assignedQuantity} ${localizeUnitName(matched.unit, locale)}`
                    : locale === "hi"
                    ? `सौंपा गया कार्य: ${matched.assignedQuantity} ${localizeUnitName(matched.unit, locale)}`
                    : locale === "kn"
                    ? `ನಿಯೋಜಿತ ಪ್ರಮಾಣ: ${matched.assignedQuantity} ${localizeUnitName(matched.unit, locale)}`
                    : `Assigned lot: ${matched.assignedQuantity} ${localizeUnitName(matched.unit, locale)}`;
                })()}
              </p>
            )}
          </div>
          <Select
            value={selectedOrderId}
            onValueChange={(value) => {
              if (!value) return;
              const matched = orders.find((o) => o.id === value);
              if (matched) {
                applyOrderPreset(matched, locale);
              } else {
                setSelectedOrderId(value);
              }
            }}
          >
            <SelectTrigger
              aria-label={copy.orderLabel}
              className="h-11 w-full rounded-xl border-border-warm bg-canvas-peach/50 px-3.5 text-sm font-semibold text-ink-plum sm:w-80"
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
              {orders.map((order) => {
                const isSkillMatch =
                  isMember &&
                  hasMemberSkills &&
                  doesOrderMatchMemberSkills(order, memberSkills);
                return (
                  <SelectItem key={order.id} value={order.id} className="min-h-10">
                    {isSkillMatch ? "★ " : ""}
                    {order.code} — {tx(order.title)}
                    {isSkillMatch
                      ? ` (${profileCopy.ordersIntegration.matchesSkillBadge})`
                      : ""}
                  </SelectItem>
                );
              })}
            </SelectContent>
          </Select>
        </CardContent>
      </Card>

      {/* Main Two-Column Input & Live Structured Confirmation Grid */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Voice Mic & 1-Tap Keypad */}
        <div className="min-w-0 space-y-5 lg:col-span-7">
          <Card className="rounded-2xl border-border-warm bg-surface-ivory shadow-none">
            <CardHeader className="pb-2">
              <Tabs
                value={entryMode}
                onValueChange={(value) => {
                  if (value === "voice" || value === "keypad") {
                    setEntryMode(value);
                    if (value === "keypad") {
                      applyKeypadState(keypadQtyText, keypadTaskName, keypadUnit, locale);
                    }
                  }
                }}
              >
                <TabsList className="grid min-h-[52px] h-auto w-full grid-cols-2 rounded-full border border-border-warm bg-canvas-peach/70 p-1">
                  <TabsTrigger
                    value="voice"
                    data-testid="tab-voice-mode"
                    className="min-h-11 h-auto rounded-full py-1.5 text-center text-sm leading-tight font-semibold whitespace-normal data-active:bg-accent-terracotta data-active:text-white lg:h-10"
                  >
                    <Mic className="size-4 shrink-0" />
                    <span>{copy.modeVoice}</span>
                  </TabsTrigger>
                  <TabsTrigger
                    value="keypad"
                    data-testid="tab-keypad-mode"
                    className={`min-h-11 h-auto rounded-full py-1.5 text-center text-sm leading-tight font-semibold whitespace-normal data-active:bg-accent-terracotta data-active:text-white lg:h-10 ${
                      micFallbackActive && entryMode === "voice"
                        ? "ring-2 ring-accent-terracotta/55 bg-accent-terracotta/10 text-ink-plum"
                        : ""
                    }`}
                  >
                    <Keyboard className="size-4 shrink-0" />
                    <span>{copy.modeKeypad}</span>
                  </TabsTrigger>
                </TabsList>

                {/* Voice Mic Tab */}
                <TabsContent value="voice" className="mt-5 space-y-5">
                  <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border-warm bg-canvas-peach/45 px-4 py-7 text-center">
                    <button
                      type="button"
                      onClick={() => void handleMicToggle()}
                      aria-pressed={listeningMode !== "idle"}
                      aria-label={
                        listeningMode === "idle" ? copy.micStart : copy.micStop
                      }
                      data-testid="voice-mic-btn"
                      className={`relative flex size-24 items-center justify-center rounded-full shadow-sm transition-transform active:scale-95 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ink-plum/40 ${
                        listeningMode !== "idle"
                          ? "bg-ink-plum text-white ring-8 ring-accent-blush/50"
                          : "bg-accent-terracotta text-white hover:bg-ink-plum"
                      }`}
                    >
                      {listeningMode !== "idle" ? (
                        <Square className="size-8 fill-current" />
                      ) : (
                        <Mic className="size-10" />
                      )}
                    </button>

                    <p className="mt-4 text-base font-semibold text-ink-plum">
                      {listeningMode === "speech"
                        ? copy.micListening
                        : listeningMode === "audio"
                        ? copy.micAudioCapturing
                        : copy.micStart}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {copy.micHint} ({VOICE_LOCALE_MAP[locale]})
                    </p>

                    {voiceFeedback && (
                      <div
                        role="status"
                        data-testid="worklog-mic-fallback-notice"
                        className="mt-3 flex items-center gap-2 rounded-xl border border-[#E6CFC3] bg-[#FFF8F2] px-3.5 py-2 text-left text-xs text-ink-body"
                      >
                        <MicOff className="size-4 shrink-0 text-accent-terracotta" />
                        <span>{voiceFeedback}</span>
                      </div>
                    )}
                  </div>

                  {/* Quick 1-Tap Phrases */}
                  <div
                    data-testid="worklog-quick-phrases-box"
                    className={`space-y-2 transition-all ${
                      micFallbackActive
                        ? "rounded-2xl border border-accent-terracotta/45 bg-canvas-peach/45 p-3 ring-2 ring-accent-terracotta/30"
                        : ""
                    }`}
                  >
                    <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                      {copy.quickPhrasesLabel}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {QUICK_TASK_OPTIONS.map((option) => (
                        <button
                          key={option.taskName}
                          type="button"
                          onClick={() => {
                            setTranscript(option.samplePhrase[locale]);
                            setKeypadTaskName(option.taskName);
                            setKeypadUnit(option.unit);
                            setMicFallbackActive(false);
                          }}
                          className={`min-h-11 rounded-full border px-3.5 py-1.5 text-left text-xs font-medium text-ink-plum transition-colors hover:border-accent-terracotta hover:bg-accent-terracotta hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum sm:min-h-10 ${
                            micFallbackActive
                              ? "border-accent-terracotta/55 bg-white shadow-2xs"
                              : "border-border-warm bg-canvas-peach/60"
                          }`}
                        >
                          {option.samplePhrase[locale]}
                        </button>
                      ))}
                    </div>
                  </div>
                </TabsContent>

                {/* 1-Tap Keypad & Quick-Phrase Mode */}
                <TabsContent value="keypad" className="mt-5 space-y-5">
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                        {copy.keypadQuantityLabel}
                      </span>
                      <span
                        data-testid="keypad-qty-display"
                        className="rounded-xl border border-border-warm bg-canvas-peach px-4 py-1.5 font-mono text-2xl font-bold tabular-nums text-ink-plum"
                      >
                        {keypadQtyText} {localizeUnitName(keypadUnit, locale)}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2.5">
                      {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((digit) => (
                        <Button
                          key={digit}
                          type="button"
                          variant="outline"
                          onClick={() => handleDigitTap(digit)}
                          className="h-13 rounded-2xl border-border-warm bg-surface-ivory text-lg font-bold text-ink-plum hover:bg-canvas-peach"
                        >
                          {digit}
                        </Button>
                      ))}
                      <Button
                        type="button"
                        variant="outline"
                        onClick={handleClearKeypad}
                        className="h-13 rounded-2xl border-border-warm bg-canvas-peach/60 text-sm font-semibold text-ink-plum hover:bg-canvas-peach"
                      >
                        {copy.keypadClear}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => handleDigitTap("0")}
                        className="h-13 rounded-2xl border-border-warm bg-surface-ivory text-lg font-bold text-ink-plum hover:bg-canvas-peach"
                      >
                        0
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={handleBackspaceTap}
                        aria-label="Backspace"
                        className="h-13 rounded-2xl border-border-warm bg-canvas-peach/60 text-ink-plum hover:bg-canvas-peach"
                      >
                        <Delete className="size-5" />
                      </Button>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={() => handleIncrementTap(5)}
                        className="h-11 rounded-xl font-semibold text-ink-plum"
                      >
                        +5 {localizeUnitName(keypadUnit, locale)}
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={() => handleIncrementTap(10)}
                        className="h-11 rounded-xl font-semibold text-ink-plum"
                      >
                        +10 {localizeUnitName(keypadUnit, locale)}
                      </Button>
                    </div>
                  </div>

                  <Separator className="bg-border-warm" />

                  <div className="space-y-2.5">
                    <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                      {copy.keypadTaskLabel}
                    </p>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {QUICK_TASK_OPTIONS.map((option) => {
                        const selected = keypadTaskName === option.taskName;
                        return (
                          <button
                            key={option.taskName}
                            type="button"
                            onClick={() =>
                              handleQuickTaskPick(option.taskName, option.unit)
                            }
                            aria-pressed={selected}
                            className={`flex min-h-12 items-center justify-between rounded-xl border px-3.5 py-2 text-left text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum ${
                              selected
                                ? "border-accent-terracotta bg-accent-terracotta text-white"
                                : "border-border-warm bg-canvas-peach/50 text-ink-plum hover:bg-canvas-peach"
                            }`}
                          >
                            <span>{option.labels[locale]}</span>
                            <span
                              className={`text-xs ${
                                selected ? "text-white/90" : "text-muted-foreground"
                              }`}
                            >
                              {localizeUnitName(option.unit, locale)}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </TabsContent>
              </Tabs>
            </CardHeader>

            <CardContent className="space-y-2 pt-2">
              <label
                htmlFor="worklog-transcript-input"
                className="block text-xs font-semibold tracking-wide text-muted-foreground uppercase"
              >
                {copy.transcriptLabel}
              </label>
              <textarea
                id="worklog-transcript-input"
                rows={2}
                value={transcript}
                onChange={(e) => setTranscript(e.target.value)}
                placeholder={copy.transcriptPlaceholder}
                className="w-full rounded-xl border border-border-warm bg-canvas-peach/40 px-3.5 py-2.5 text-sm text-ink-plum placeholder:text-muted-foreground focus:border-accent-terracotta focus:outline-none focus:ring-2 focus:ring-ink-plum/20"
              />
            </CardContent>
          </Card>
        </div>

        {/* Right: Live Structured Extraction, TTS Read-Back & Submit */}
        <div className="min-w-0 space-y-5 lg:col-span-5">
          <Card className="rounded-2xl border-border-warm bg-surface-ivory shadow-none">
            <CardHeader className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle className="flex items-center gap-2 text-lg font-bold text-ink-plum">
                  <Sparkles className="size-4 shrink-0 text-accent-terracotta" />
                  <span>{copy.extractedTitle}</span>
                </CardTitle>
                <Badge
                  variant="outline"
                  className={
                    extracted.needs_clarification
                      ? "h-auto whitespace-normal border-[#E2C98A] bg-[#FBF2DB] text-[#7D510D]"
                      : "h-auto whitespace-normal border-[#BDD3B9] bg-[#E6EFE4] text-[#244D32]"
                  }
                >
                  {extracted.needs_clarification
                    ? copy.clarificationNeededBadge
                    : copy.readyBadge}
                </Badge>
              </div>
              <CardDescription className="text-xs text-muted-foreground">
                {copy.extractedSubtitle} •{" "}
                {extracted.source === "backend_api"
                  ? copy.sourceBackendBadge
                  : copy.sourceFallbackBadge}
                {extracting ? " …" : ""}
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-4">
              {extracted.injection_detected && (
                <div className="flex items-start gap-2 rounded-xl border border-[#E2C98A] bg-[#FBF2DB] p-3 text-xs text-[#7D510D]">
                  <ShieldAlert className="mt-0.5 size-4 shrink-0" />
                  <span>{copy.injectionNotice}</span>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div className="min-w-0 rounded-xl border border-border-warm bg-canvas-peach/50 p-3">
                  <p className="text-[11px] font-semibold text-muted-foreground">
                    {copy.fieldTask}
                  </p>
                  <p
                    data-testid="extracted-task-name"
                    className="mt-1 text-sm font-bold break-words text-ink-plum"
                  >
                    {localizeTaskName(extracted.task_name, locale)}
                  </p>
                </div>

                <div className="min-w-0 rounded-xl border border-border-warm bg-canvas-peach/50 p-3">
                  <p className="text-[11px] font-semibold text-muted-foreground">
                    {copy.fieldQuantity}
                  </p>
                  <p
                    data-testid="extracted-quantity"
                    className="mt-1 text-2xl font-bold tabular-nums text-ink-plum"
                  >
                    {extracted.quantity_done ?? "—"}
                  </p>
                </div>

                <div className="min-w-0 rounded-xl border border-border-warm bg-canvas-peach/50 p-3">
                  <p className="text-[11px] font-semibold text-muted-foreground">
                    {copy.fieldUnit}
                  </p>
                  <p
                    data-testid="extracted-unit"
                    className="mt-1 text-sm font-bold break-words text-ink-plum"
                  >
                    {localizeUnitName(extracted.unit, locale)}
                  </p>
                </div>

                <div className="min-w-0 rounded-xl border border-border-warm bg-canvas-peach/50 p-3">
                  <p className="text-[11px] font-semibold text-muted-foreground">
                    {copy.fieldClarification}
                  </p>
                  <p
                    data-testid="extracted-clarification"
                    className="mt-1 text-sm font-bold text-ink-plum"
                  >
                    {extracted.needs_clarification
                      ? locale === "mr"
                        ? "होय"
                        : locale === "hi"
                        ? "हाँ"
                        : locale === "kn"
                        ? "ಹೌದು"
                        : "Yes"
                      : locale === "mr"
                      ? "नाही"
                      : locale === "hi"
                      ? "नहीं"
                      : locale === "kn"
                      ? "ಇಲ್ಲ"
                      : "No"}
                  </p>
                </div>
              </div>

              {extracted.intent === "create_order" && (
                <div
                  data-testid="voice-create-order-redirect"
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E2C98A] bg-[#FBF2DB] px-3.5 py-2.5 text-xs text-[#7D510D]"
                >
                  <span className="font-medium">
                    {locale === "mr"
                      ? "ही नवीन ऑर्डर नोंदणीची विनंती वाटते. थेट ऑर्डर्स पृष्ठावर ऑर्डर तयार करा."
                      : locale === "hi"
                      ? "यह नया बल्क ऑर्डर दर्ज करने जैसा लगता है। सीधे ऑर्डर पेज पर ऑर्डर बनाएं।"
                      : locale === "kn"
                      ? "ಇದು ಹೊಸ ಬಲ್ಕ್ ಆರ್ಡರ್ ವಿನಂತಿಯಂತೆ ತೋರುತ್ತದೆ. ಆರ್ಡರ್‌ಗಳ ಪುಟದಲ್ಲಿ ಆರ್ಡರ್ ರಚಿಸಿ."
                      : "This sounds like a new bulk order request. Create the order on the Orders page."}
                  </span>
                  <Link
                    href="/orders"
                    className="inline-flex h-8 items-center rounded-full border border-[#D6B46A] bg-white px-3 font-semibold text-[#5C3A06] hover:bg-[#FAF6F1]"
                  >
                    {locale === "mr"
                      ? "ऑर्डर्स उघडा →"
                      : locale === "hi"
                      ? "ऑर्डर खोलें →"
                      : locale === "kn"
                      ? "ಆರ್ಡರ್‌ಗಳನ್ನು ತೆರೆಯಿರಿ →"
                      : "Open Orders →"}
                  </Link>
                </div>
              )}

              <Separator className="bg-border-warm" />

              {/* Browser SpeechSynthesis Read-Back */}
              <div className="space-y-3 rounded-2xl border border-border-warm bg-canvas-peach/65 p-4">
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
                  data-testid="readback-sentence"
                  className="text-sm leading-relaxed font-medium text-ink-plum"
                >
                  “{extracted.readback}”
                </p>

                <div className="flex flex-col items-center pt-1 text-center">
                  <button
                    type="button"
                    onClick={handleSpeakReadback}
                    aria-pressed={speaking}
                    aria-label={
                      speaking ? copy.readbackStopButton : copy.readbackButton
                    }
                    data-testid="readback-aloud-btn"
                    className={`relative flex h-20 w-20 items-center justify-center rounded-full bg-primary text-white shadow-sm transition-all active:scale-95 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ink-plum/40 ${
                      speaking
                        ? "ring-8 ring-accent-blush/50 animate-pulse"
                        : "hover:bg-ink-plum hover:ring-4 hover:ring-accent-blush/40"
                    }`}
                  >
                    <Volume2 className="h-8 w-8 text-white" />
                  </button>

                  <p
                    className={`mt-3 text-base font-bold text-ink-plum ${
                      speaking ? "animate-pulse" : ""
                    }`}
                  >
                    {speaking ? copy.readbackPlayingLabel : copy.readbackButton}
                  </p>
                </div>

                {ttsNotice && (
                  <p className="text-xs text-muted-foreground">{ttsNotice}</p>
                )}
              </div>

              {/* Submit / Save Offline Button */}
              <Button
                type="button"
                size="lg"
                disabled={submitting}
                onClick={() => void handleSubmitWorkLog()}
                data-testid="submit-worklog-btn"
                className="h-12 w-full rounded-full bg-accent-terracotta text-sm font-semibold text-white hover:bg-ink-plum"
              >
                <Send className="size-4" />
                <span>
                  {submitting
                    ? copy.submittingLabel
                    : effectiveOffline
                    ? copy.submitOffline
                    : copy.submitOnline}
                </span>
              </Button>

              {submitFeedback && (
                <div
                  role="status"
                  data-testid="worklog-submit-feedback"
                  className={`flex items-start gap-2 rounded-xl border p-3 text-xs font-medium ${
                    submitFeedback.kind === "success"
                      ? "border-[#BDD3B9] bg-[#E6EFE4] text-[#244D32]"
                      : submitFeedback.kind === "offline"
                      ? "border-[#E2C98A] bg-[#FBF2DB] text-[#7D510D]"
                      : "border-destructive/40 bg-destructive/10 text-destructive"
                  }`}
                >
                  {submitFeedback.kind === "error" ? (
                    <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                  ) : (
                    <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
                  )}
                  <span>{submitFeedback.text}</span>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Today's Recorded Logs */}
      <Card className="rounded-2xl border-border-warm bg-surface-ivory shadow-none">
        <CardHeader>
          <CardTitle className="text-base font-bold text-ink-plum">
            {copy.recentLogsTitle}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {recentLogs.length === 0 ? (
            <p className="text-sm text-muted-foreground">{copy.emptyLogs}</p>
          ) : (
            <div className="space-y-2.5">
              {recentLogs.map((log) => (
                <div
                  key={log.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border-warm bg-canvas-peach/45 px-4 py-3"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold break-words text-ink-plum">
                      {localizeTaskName(log.taskName, locale)} — {log.quantity}{" "}
                      {localizeUnitName(log.unitLabel, locale)}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {log.orderTitle} • {log.timestamp}
                    </p>
                  </div>
                  <Badge
                    variant="outline"
                    className={
                      log.queuedOffline
                        ? "border-[#E2C98A] bg-[#FBF2DB] text-[#7D510D]"
                        : "border-[#BDD3B9] bg-[#E6EFE4] text-[#244D32]"
                    }
                  >
                    {log.queuedOffline ? "Queued Offline" : "Recorded"}
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
