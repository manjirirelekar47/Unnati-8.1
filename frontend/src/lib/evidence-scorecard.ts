import type { Locale } from "./i18n";

export type EvidenceProofCategory =
  | "batch_completion"
  | "packaging"
  | "dispatch_receipt";

export interface EvalMetricsSummary {
  total: number;
  task_correct: number;
  quantity_correct: number;
  exact_matches: number;
  task_accuracy: number;
  quantity_accuracy: number;
  exact_match_accuracy: number;
}

export interface EvalSampleRow {
  id: string;
  language: Locale;
  transcript: string;
  predicted_task: string;
  predicted_quantity: number;
  predicted_unit: string;
  exact_match: boolean;
}

export interface VoiceEvalReportSnapshot {
  timestamp_utc: string;
  mock_mode: boolean;
  backend_unit_tests_passed: number;
  summary: EvalMetricsSummary;
  by_language: Record<Locale, EvalMetricsSummary>;
  featured_samples: EvalSampleRow[];
}

export interface CompressedPhotoResult {
  fileName: string;
  mimeType: string;
  originalBytes: number;
  compressedBytes: number;
  originalKb: number;
  compressedKb: number;
  savingsPercent: number;
  width: number;
  height: number;
  dataUrl: string;
}

export const VOICE_EVAL_REPORT_SNAPSHOT: VoiceEvalReportSnapshot = {
  timestamp_utc: "2026-12-02T04:38:26.696834+00:00",
  mock_mode: true,
  backend_unit_tests_passed: 47,
  summary: {
    total: 30,
    task_correct: 30,
    quantity_correct: 30,
    exact_matches: 30,
    task_accuracy: 1.0,
    quantity_accuracy: 1.0,
    exact_match_accuracy: 1.0,
  },
  by_language: {
    mr: {
      total: 10,
      task_correct: 10,
      quantity_correct: 10,
      exact_matches: 10,
      task_accuracy: 1.0,
      quantity_accuracy: 1.0,
      exact_match_accuracy: 1.0,
    },
    hi: {
      total: 10,
      task_correct: 10,
      quantity_correct: 10,
      exact_matches: 10,
      task_accuracy: 1.0,
      quantity_accuracy: 1.0,
      exact_match_accuracy: 1.0,
    },
    en: {
      total: 10,
      task_correct: 10,
      quantity_correct: 10,
      exact_matches: 10,
      task_accuracy: 1.0,
      quantity_accuracy: 1.0,
      exact_match_accuracy: 1.0,
    },
  },
  featured_samples: [
    {
      id: "mr-01",
      language: "mr",
      transcript: "आज मी २५ कापडी पिशव्या शिवल्या",
      predicted_task: "cotton_bag_stitching",
      predicted_quantity: 25,
      predicted_unit: "bags",
      exact_match: true,
    },
    {
      id: "mr-03",
      language: "mr",
      transcript: "सकाळी १२ लोणच्याच्या बरण्या भरल्या",
      predicted_task: "pickle_packaging",
      predicted_quantity: 12,
      predicted_unit: "jars",
      exact_match: true,
    },
    {
      id: "hi-03",
      language: "hi",
      transcript: "आज 15 अचार के जार पैक किए",
      predicted_task: "pickle_packaging",
      predicted_quantity: 15,
      predicted_unit: "jars",
      exact_match: true,
    },
    {
      id: "hi-05",
      language: "hi",
      transcript: "मैंने 45 दीये रंगे हैं",
      predicted_task: "diya_painting",
      predicted_quantity: 45,
      predicted_unit: "pieces",
      exact_match: true,
    },
    {
      id: "en-01",
      language: "en",
      transcript: "Stitched 18 cotton bags today",
      predicted_task: "cotton_bag_stitching",
      predicted_quantity: 18,
      predicted_unit: "bags",
      exact_match: true,
    },
    {
      id: "en-02",
      language: "en",
      transcript: "Rolled 75 papads in the morning shift",
      predicted_task: "papad_rolling",
      predicted_quantity: 75,
      predicted_unit: "pieces",
      exact_match: true,
    },
  ],
};

export function computeCompressionStats(
  originalBytes: number,
  compressedBytes: number
): {
  originalKb: number;
  compressedKb: number;
  savingsPercent: number;
} {
  const safeOrig = Math.max(1, Math.round(originalBytes));
  const safeComp = Math.max(1, Math.round(compressedBytes));
  const originalKb = Math.max(1, Math.round(safeOrig / 1024));
  const compressedKb = Math.max(1, Math.round(safeComp / 1024));
  const savingsPercent = Math.max(
    0,
    Math.min(99, Math.round(((safeOrig - safeComp) / safeOrig) * 100))
  );
  return { originalKb, compressedKb, savingsPercent };
}

export function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(",");
  const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  return Math.max(1, Math.floor((base64.length * 3) / 4));
}

export function scaleDimensions(
  width: number,
  height: number,
  maxDimension = 1024
): { width: number; height: number } {
  if (width <= 0 || height <= 0) {
    return { width: maxDimension, height: Math.round(maxDimension * 0.75) };
  }
  const largest = Math.max(width, height);
  if (largest <= maxDimension) {
    return { width: Math.round(width), height: Math.round(height) };
  }
  const scale = maxDimension / largest;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

export async function compressImageOnCanvas(
  file: File,
  options?: { maxDimension?: number; quality?: number }
): Promise<CompressedPhotoResult> {
  const maxDimension = options?.maxDimension ?? 1024;
  const quality = options?.quality ?? 0.72;

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Could not decode selected image."));
      el.src = objectUrl;
    });

    const target = scaleDimensions(
      img.naturalWidth || img.width,
      img.naturalHeight || img.height,
      maxDimension
    );

    const canvas = document.createElement("canvas");
    canvas.width = target.width;
    canvas.height = target.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Canvas 2D context is unavailable.");
    }
    ctx.drawImage(img, 0, 0, target.width, target.height);

    const dataUrl = canvas.toDataURL("image/jpeg", quality);
    const compressedBytes = estimateDataUrlBytes(dataUrl);
    const stats = computeCompressionStats(file.size, compressedBytes);

    return {
      fileName: file.name,
      mimeType: "image/jpeg",
      originalBytes: file.size,
      compressedBytes,
      ...stats,
      width: target.width,
      height: target.height,
      dataUrl,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function createDemoCompressedPhoto(params: {
  orderCode: string;
  categoryLabel: string;
  proofType: EvidenceProofCategory;
}): CompressedPhotoResult {
  const simulatedOriginalBytes = 1_450_000;
  if (typeof document === "undefined") {
    const stats = computeCompressionStats(simulatedOriginalBytes, 78_000);
    return {
      fileName: `${params.orderCode}-${params.proofType}.jpg`,
      mimeType: "image/jpeg",
      originalBytes: simulatedOriginalBytes,
      compressedBytes: 78_000,
      ...stats,
      width: 1024,
      height: 768,
      dataUrl: "",
    };
  }

  const canvas = document.createElement("canvas");
  canvas.width = 960;
  canvas.height = 640;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#F7EAE1";
    ctx.fillRect(0, 0, 960, 640);
    ctx.fillStyle = "#FFFBF8";
    ctx.fillRect(44, 44, 872, 552);
    ctx.strokeStyle = "#C9736D";
    ctx.lineWidth = 6;
    ctx.strokeRect(44, 44, 872, 552);
    ctx.fillStyle = "#4E1A2B";
    ctx.font = "bold 36px sans-serif";
    ctx.fillText(`UNNATI SHG Proof • ${params.orderCode}`, 84, 130);
    ctx.fillStyle = "#393136";
    ctx.font = "28px sans-serif";
    ctx.fillText(`Type: ${params.proofType.replace("_", " ").toUpperCase()}`, 84, 210);
    ctx.fillText(`Category: ${params.categoryLabel}`, 84, 265);
    ctx.fillText(`Captured: ${new Date().toLocaleString()}`, 84, 320);
    ctx.fillStyle = "#244D32";
    ctx.font = "bold 26px sans-serif";
    ctx.fillText("Client-side <canvas> compressed for low-bandwidth SHG sync", 84, 430);
  }
  const dataUrl = canvas.toDataURL("image/jpeg", 0.72);
  const compressedBytes = estimateDataUrlBytes(dataUrl);
  const stats = computeCompressionStats(simulatedOriginalBytes, compressedBytes);

  return {
    fileName: `${params.orderCode.toLowerCase()}-${params.proofType}.jpg`,
    mimeType: "image/jpeg",
    originalBytes: simulatedOriginalBytes,
    compressedBytes,
    ...stats,
    width: 960,
    height: 640,
    dataUrl,
  };
}

export function buildEvidenceReadbackSentence(params: {
  orderTitle: string;
  acceptedQty: number;
  orderedQty: number;
  proofCount: number;
  report: VoiceEvalReportSnapshot;
  locale: Locale;
}): string {
  const { orderTitle, acceptedQty, orderedQty, proofCount, report, locale } = params;
  const exactPct = Math.round(report.summary.exact_match_accuracy * 100);

  if (locale === "mr") {
    return `ऑर्डर ${orderTitle}: ${orderedQty} पैकी ${acceptedQty} नग गुणवत्ता पास झाले आहेत आणि ${proofCount} फोटो पुरावे जोडले आहेत. तसेच मराठी, हिंदी आणि इंग्रजीतील ३० वाक्यांच्या चाचणीत अचूकता ${exactPct}% आहे आणि ${report.backend_unit_tests_passed} बॅकएंड युनिट चाचण्या पास झाल्या आहेत.`;
  }
  if (locale === "hi") {
    return `ऑर्डर ${orderTitle}: ${orderedQty} में से ${acceptedQty} इकाइयां गुणवत्ता पास हैं और ${proofCount} फोटो प्रमाण सहेजे गए हैं। मराठी, हिंदी और अंग्रेज़ी के 30 वाक्यों के मूल्यांकन में सटीकता ${exactPct}% रही और ${report.backend_unit_tests_passed} बैकएंड यूनिट टेस्ट पास हुए हैं।`;
  }
  return `Order ${orderTitle}: ${acceptedQty} of ${orderedQty} units passed quality checks with ${proofCount} photo proof records saved. On our 30-phrase Marathi, Hindi, and English voice benchmark, exact-match accuracy is ${exactPct}% alongside ${report.backend_unit_tests_passed} passing backend unit tests.`;
}

export interface EvidencePageCopy {
  eyebrow: string;
  title: string;
  subtitle: string;
  rules: Array<{ title: string; subtitle: string }>;
  showcaseTitle: string;
  showcaseSubtitle: string;
  uploaderTitle: string;
  uploaderSubtitle: string;
  orderLabel: string;
  proofTypeLabel: string;
  proofTypes: Record<EvidenceProofCategory, string>;
  pickPhotoBtn: string;
  demoSampleBtn: string;
  originalSizeLabel: string;
  compressedSizeLabel: string;
  savingsLabel: string;
  captionLabel: string;
  captionPlaceholder: string;
  saveProofOnline: string;
  saveProofOffline: string;
  savedProofsTitle: string;
  scorecardTitle: string;
  scorecardSubtitle: string;
  taskAccuracyLabel: string;
  quantityAccuracyLabel: string;
  exactMatchLabel: string;
  backendTestsLabel: string;
  byLanguageTitle: string;
  samplesTitle: string;
  readbackTitle: string;
  listenButton: string;
  stopListeningButton: string;
  ttsUnavailable: string;
  savedOnlineMsg: string;
  savedOfflineMsg: string;
  needPhotoWarning: string;
}

export const EVIDENCE_COPY: Record<Locale, EvidencePageCopy> = {
  en: {
    eyebrow: "Operational Proof & AI Benchmarks • Screen 4",
    title: "Evidence & Evals Scorecard",
    subtitle:
      "Compress batch & dispatch photos right in the browser for rural connectivity, and verify transparent AI evaluation accuracy.",
    rules: [
      {
        title: "Client-Side Canvas Compression",
        subtitle: "Shrinks phone photos on-device before upload to save rural mobile data.",
      },
      {
        title: "Offline-First Proof Queue",
        subtitle: "Saves batch & dispatch receipts offline and syncs once connected.",
      },
      {
        title: "Measured Multilingual Evals",
        subtitle: "30-phrase Marathi, Hindi & English scorecard + 47 passing backend unit tests.",
      },
    ],
    showcaseTitle: "SHG Production & Proof Gallery",
    showcaseSubtitle: "Real enterprise batch standards across garments, food products, and crafts",
    uploaderTitle: "Client-Compressed Photo Evidence Uploader",
    uploaderSubtitle: "Attach Batch Completion, Packaging, or Dispatch Receipt photos",
    orderLabel: "Linked Order",
    proofTypeLabel: "Evidence Type",
    proofTypes: {
      batch_completion: "Batch Completion",
      packaging: "Packaging",
      dispatch_receipt: "Dispatch Receipt",
    },
    pickPhotoBtn: "Capture / Upload Photo",
    demoSampleBtn: "Generate Sample Compressed Photo",
    originalSizeLabel: "Original Size",
    compressedSizeLabel: "Compressed (<canvas>)",
    savingsLabel: "Bandwidth Saved",
    captionLabel: "Photo Note / Receipt Reference",
    captionPlaceholder: "e.g. 100 tote sets sealed in 4 waterproof cartons, LR #4021",
    saveProofOnline: "Save Photo Proof",
    saveProofOffline: "Queue Photo Proof Offline",
    savedProofsTitle: "Saved Batch & Dispatch Proofs",
    scorecardTitle: "Voice & Extraction Evaluation Scorecard",
    scorecardSubtitle: "Results from backend/evals/report.json (30 SHG phrases across mr, hi, en)",
    taskAccuracyLabel: "Task Extraction Accuracy",
    quantityAccuracyLabel: "Quantity Extraction Accuracy",
    exactMatchLabel: "Exact Match Accuracy",
    backendTestsLabel: "Backend Unit Tests Passed",
    byLanguageTitle: "Per-Language Accuracy Breakdown",
    samplesTitle: "Evaluated Sample Phrases (mr / hi / en)",
    readbackTitle: "Summary Read-Back (Text-to-Speech)",
    listenButton: "Listen (Read Readiness & Evals)",
    stopListeningButton: "Stop Reading",
    ttsUnavailable: "Browser speech synthesis is unavailable here — read the summary above.",
    savedOnlineMsg: "Compressed photo proof saved for order audit trail!",
    savedOfflineMsg: "Compressed photo proof queued offline — ready to sync when online.",
    needPhotoWarning: "Please upload a photo or generate a sample photo before saving.",
  },
  mr: {
    eyebrow: "उत्पादन पुरावे आणि AI मूल्यांकन • स्क्रीन ४",
    title: "पुरावे आणि मूल्यांकन स्कोअरकार्ड",
    subtitle:
      "मोबाईल डेटा वाचवण्यासाठी फोटो ब्राउझरमध्येच लहान करा आणि मराठी, हिंदी व इंग्रजी AI अचूकतेची खात्री पहा.",
    rules: [
      {
        title: "डिव्हाइसवर फोटो कॉम्प्रेशन",
        subtitle: "ग्रामीण नेटवर्कसाठी फोटो अपलोडपूर्वी ब्राउझरमध्येच लहान केला जातो.",
      },
      {
        title: "ऑफलाइन पुरावा रांग",
        subtitle: "इंटरनेट नसतानाही पॅकिंग व पावतीचे फोटो जतन होतात.",
      },
      {
        title: "मोजलेली बहुभाषिक अचूकता",
        subtitle: "३० मराठी, हिंदी व इंग्रजी वाक्यांचा स्कोअरकार्ड आणि ४७ युनिट चाचण्या पास.",
      },
    ],
    showcaseTitle: "बचत गट काम आणि पुरावा दालन",
    showcaseSubtitle: "कपडे, खाद्यपदार्थ आणि हस्तकला बॅचेसचे नमुना पुरावे",
    uploaderTitle: "क्लायंट-कॉम्प्रेस्ड फोटो पुरावा अपलोडर",
    uploaderSubtitle: "पूर्ण बॅच, पॅकिंग किंवा पाठवल्याची पावती जोडा",
    orderLabel: "संबंधित ऑर्डर",
    proofTypeLabel: "पुराव्याचा प्रकार",
    proofTypes: {
      batch_completion: "बॅच पूर्ण",
      packaging: "पॅकिंग",
      dispatch_receipt: "पाठवल्याची पावती",
    },
    pickPhotoBtn: "फोटो काढा / निवडा",
    demoSampleBtn: "नमुना कॉम्प्रेस्ड फोटो तयार करा",
    originalSizeLabel: "मूळ आकार",
    compressedSizeLabel: "कॉम्प्रेस्ड (<canvas>)",
    savingsLabel: "डेटा बचत",
    captionLabel: "फोटो टीप / पावती क्रमांक",
    captionPlaceholder: "उदा. १०० बॅग सेट ४ बॉक्समध्ये पॅक केले, पावती #4021",
    saveProofOnline: "फोटो पुरावा जतन करा",
    saveProofOffline: "ऑफलाइन रांगेत जतन करा",
    savedProofsTitle: "जतन केलेले बॅच आणि पावती पुरावे",
    scorecardTitle: "आवाज व डेटा काढणी मूल्यांकन स्कोअरकार्ड",
    scorecardSubtitle: "backend/evals/report.json मधील निकाल (मराठी, हिंदी, इंग्रजीतील ३० वाक्ये)",
    taskAccuracyLabel: "काम ओळख अचूकता",
    quantityAccuracyLabel: "संख्या ओळख अचूकता",
    exactMatchLabel: "अचूक जुळणी (Exact Match)",
    backendTestsLabel: "बॅकएंड युनिट चाचण्या पास",
    byLanguageTitle: "भाषेनुसार अचूकता",
    samplesTitle: "तपासलेली नमुना वाक्ये (mr / hi / en)",
    readbackTitle: "सारांश ऐका (Text-to-Speech)",
    listenButton: "ऐका (तयारी आणि स्कोअरकार्ड वाचा)",
    stopListeningButton: "वाचणे थांबवा",
    ttsUnavailable: "या ब्राउझरमध्ये आवाज वाचन उपलब्ध नाही — वरील सारांश वाचा.",
    savedOnlineMsg: "कॉम्प्रेस्ड फोटो पुरावा ऑर्डर रेकॉर्डमध्ये जतन झाला!",
    savedOfflineMsg: "फोटो पुरावा ऑफलाइन रांगेत जतन झाला — इंटरनेट आल्यावर सिंक होईल.",
    needPhotoWarning: "जतन करण्यापूर्वी कृपया फोटो निवडा किंवा नमुना फोटो तयार करा.",
  },
  hi: {
    eyebrow: "उत्पादन प्रमाण और AI मूल्यांकन • स्क्रीन 4",
    title: "प्रमाण और मूल्यांकन स्कोरकार्ड",
    subtitle:
      "मोबाइल डेटा बचाने के लिए ब्राउज़र में ही फोटो कंप्रेस करें और मराठी, हिंदी व अंग्रेज़ी AI सटीकता देखें।",
    rules: [
      {
        title: "ऑन-डिवाइस फोटो कंप्रेशन",
        subtitle: "कम नेटवर्क में भी तेज़ अपलोड के लिए फोटो ब्राउज़र में छोटा होता है।",
      },
      {
        title: "ऑफ़लाइन प्रमाण कतार",
        subtitle: "नेटवर्क न होने पर भी पैकिंग व डिस्पैच रसीदें सुरक्षित रहती हैं।",
      },
      {
        title: "प्रमाणित बहुभाषी सटीकता",
        subtitle: "30 वाक्यों का स्कोरकार्ड और 47 पास बैकएंड यूनिट टेस्ट।",
      },
    ],
    showcaseTitle: "समूह उत्पादन और प्रमाण गैलरी",
    showcaseSubtitle: "कपड़े, खाद्य उत्पाद और हस्तशिल्प बैच के उदाहरण",
    uploaderTitle: "क्लाइंट-कंप्रेस्ड फोटो प्रमाण अपलोडर",
    uploaderSubtitle: "बैच पूर्णता, पैकिंग या डिस्पैच रसीद का फोटो जोड़ें",
    orderLabel: "संबद्ध ऑर्डर",
    proofTypeLabel: "प्रमाण प्रकार",
    proofTypes: {
      batch_completion: "बैच पूर्ण",
      packaging: "पैकिंग",
      dispatch_receipt: "डिस्पैच रसीद",
    },
    pickPhotoBtn: "फोटो लें / अपलोड करें",
    demoSampleBtn: "नमूना कंप्रेस्ड फोटो बनाएं",
    originalSizeLabel: "मूल आकार",
    compressedSizeLabel: "कंप्रेस्ड (<canvas>)",
    savingsLabel: "डेटा बचत",
    captionLabel: "फोटो टिप्पणी / रसीद नंबर",
    captionPlaceholder: "जैसे 100 टोट सेट 4 कार्टन में पैक, रसीद #4021",
    saveProofOnline: "फोटो प्रमाण सहेजें",
    saveProofOffline: "ऑफ़लाइन कतार में सहेजें",
    savedProofsTitle: "सहेजे गए बैच और डिस्पैच प्रमाण",
    scorecardTitle: "वॉइस और एक्सट्रैक्शन मूल्यांकन स्कोरकार्ड",
    scorecardSubtitle: "backend/evals/report.json से परिणाम (mr, hi, en में 30 वाक्य)",
    taskAccuracyLabel: "कार्य पहचान सटीकता",
    quantityAccuracyLabel: "मात्रा पहचान सटीकता",
    exactMatchLabel: "सटीक मिलान (Exact Match)",
    backendTestsLabel: "बैकएंड यूनिट टेस्ट पास",
    byLanguageTitle: "भाषा के अनुसार सटीकता",
    samplesTitle: "मूल्यांकित नमूना वाक्य (mr / hi / en)",
    readbackTitle: "सारांश सुनें (Text-to-Speech)",
    listenButton: "सुनें (तैयारी और स्कोरकार्ड पढ़ें)",
    stopListeningButton: "पढ़ना रोकें",
    ttsUnavailable: "इस ब्राउज़र में स्पीच सिंथेसिस उपलब्ध नहीं है — ऊपर लिखा सारांश पढ़ें।",
    savedOnlineMsg: "कंप्रेस्ड फोटो प्रमाण ऑर्डर रिकॉर्ड में सहेजा गया!",
    savedOfflineMsg: "फोटो प्रमाण ऑफ़लाइन कतार में सहेजा गया — ऑनलाइन होने पर सिंक होगा।",
    needPhotoWarning: "सहेजने से पहले कृपया एक फोटो चुनें या नमूना फोटो बनाएं।",
  },
};
