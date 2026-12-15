import type { Locale } from "./i18n";

export type EvidenceProofCategory =
  | "batch_completion"
  | "packaging"
  | "dispatch_receipt";

export const IMAGE_COMPRESSION_THRESHOLD_BYTES = 100 * 1024;
export const MAX_EVIDENCE_COMPRESSED_BYTES = 600 * 1024;
export const DEFAULT_MAX_IMAGE_DIMENSION = 1280;

const ALLOWED_EVIDENCE_MIME_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
]);

export function validateEvidencePhotoBudget(photo: {
  mimeType: string;
  compressedBytes: number;
  dataUrl: string;
}): string | null {
  const mime = (photo.mimeType || "").trim().toLowerCase();
  if (!ALLOWED_EVIDENCE_MIME_TYPES.has(mime)) {
    return "Only JPEG, PNG, and WebP photos are supported for evidence proofs.";
  }
  if (photo.compressedBytes > MAX_EVIDENCE_COMPRESSED_BYTES) {
    return "Compressed photo exceeds the 600 KB storage budget. Please capture or choose a smaller image.";
  }
  const raw = (photo.dataUrl || "").trim();
  if (!raw.startsWith("data:image/")) {
    return "Invalid photo payload; please re-select the image.";
  }
  const header = raw.split(",", 1)[0]?.toLowerCase() ?? "";
  if (!header.includes(";base64")) {
    return "Invalid base64 image encoding.";
  }
  const approxBytes = estimateDataUrlBytes(raw);
  if (approxBytes > 650 * 1024) {
    return "Encoded photo payload exceeds 650 KB limit.";
  }
  return null;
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
  keptOriginal?: boolean;
  keptOriginalReason?: "below_threshold" | "no_reduction";
}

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
  const rawSavings = Math.round(((safeOrig - safeComp) / safeOrig) * 100);
  const savingsPercent = Math.max(0, Math.min(99, rawSavings)) || 0;
  return { originalKb, compressedKb, savingsPercent };
}

export function formatBandwidthSaved(savingsPercent: number): string {
  const clamped = Math.max(0, Math.min(99, Math.round(savingsPercent || 0))) || 0;
  return clamped === 0 ? "0%" : `-${clamped}%`;
}

export function readFileAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    if (typeof FileReader !== "undefined") {
      const reader = new FileReader();
      reader.onload = () =>
        resolve(typeof reader.result === "string" ? reader.result : "");
      reader.onerror = () =>
        reject(new Error("Could not read selected image file."));
      reader.readAsDataURL(file);
      return;
    }
    file
      .arrayBuffer()
      .then((buf) => {
        const bytes = new Uint8Array(buf);
        let binary = "";
        for (let i = 0; i < bytes.length; i += 1) {
          binary += String.fromCharCode(bytes[i]);
        }
        const mime = file.type || "image/jpeg";
        resolve(`data:${mime};base64,${btoa(binary)}`);
      })
      .catch(reject);
  });
}

export function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(",");
  const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  return Math.max(1, Math.floor((base64.length * 3) / 4));
}

export function scaleDimensions(
  width: number,
  height: number,
  maxDimension = DEFAULT_MAX_IMAGE_DIMENSION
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
  if (file.size <= IMAGE_COMPRESSION_THRESHOLD_BYTES) {
    const originalDataUrl = await readFileAsDataUrl(file);
    const stats = computeCompressionStats(file.size, file.size);
    return {
      fileName: file.name,
      mimeType: file.type || "image/jpeg",
      originalBytes: file.size,
      compressedBytes: file.size,
      ...stats,
      width: 0,
      height: 0,
      dataUrl: originalDataUrl,
      keptOriginal: true,
      keptOriginalReason: "below_threshold",
    };
  }

  const maxDimension = options?.maxDimension ?? DEFAULT_MAX_IMAGE_DIMENSION;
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

    const encodeAttempt = async (q: number): Promise<{ dataUrl: string; bytes: number }> => {
      const blob =
        typeof canvas.toBlob === "function"
          ? await new Promise<Blob | null>((resolve) =>
              canvas.toBlob((result) => resolve(result), "image/jpeg", q)
            )
          : null;
      if (blob) {
        return {
          bytes: blob.size,
          dataUrl: await readFileAsDataUrl(blob),
        };
      }
      const dUrl = canvas.toDataURL("image/jpeg", q);
      return {
        dataUrl: dUrl,
        bytes: estimateDataUrlBytes(dUrl),
      };
    };

    let { dataUrl, bytes: compressedBytes } = await encodeAttempt(quality);
    for (const fallbackQuality of [0.55, 0.4, 0.3]) {
      if (compressedBytes <= MAX_EVIDENCE_COMPRESSED_BYTES) {
        break;
      }
      if (fallbackQuality >= quality) continue;
      ({ dataUrl, bytes: compressedBytes } = await encodeAttempt(fallbackQuality));
    }

    if (compressedBytes >= file.size && file.size <= MAX_EVIDENCE_COMPRESSED_BYTES) {
      const originalDataUrl = await readFileAsDataUrl(file);
      const stats = computeCompressionStats(file.size, file.size);
      return {
        fileName: file.name,
        mimeType: file.type || "image/jpeg",
        originalBytes: file.size,
        compressedBytes: file.size,
        ...stats,
        width: target.width,
        height: target.height,
        dataUrl: originalDataUrl,
        keptOriginal: true,
        keptOriginalReason: "no_reduction",
      };
    }

    if (compressedBytes > MAX_EVIDENCE_COMPRESSED_BYTES) {
      throw new Error("Compressed photo still exceeds 600 KB storage limit.");
    }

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
      keptOriginal: false,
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
  locale: Locale;
}): string {
  const { orderTitle, acceptedQty, orderedQty, proofCount, locale } = params;

  if (locale === "mr") {
    return `ऑर्डर ${orderTitle}: ${orderedQty} पैकी ${acceptedQty} नग गुणवत्ता पास झाले आहेत आणि ${proofCount} फोटो पुरावे जोडले आहेत.`;
  }
  if (locale === "hi") {
    return `ऑर्डर ${orderTitle}: ${orderedQty} में से ${acceptedQty} इकाइयां गुणवत्ता पास हैं और ${proofCount} फोटो प्रमाण सहेजे गए हैं।`;
  }
  if (locale === "kn") {
    return `ಆರ್ಡರ್ ${orderTitle}: ${orderedQty} ರಲ್ಲಿ ${acceptedQty} ಘಟಕಗಳು ಗುಣಮಟ್ಟ ಪರಿಶೀಲನೆಯಲ್ಲಿ ತೇರ್ಗಡೆಯಾಗಿವೆ ಮತ್ತು ${proofCount} ಫೋಟೋ ಪುರಾವೆ ದಾಖಲೆಗಳನ್ನು ಉಳಿಸಲಾಗಿದೆ.`;
  }
  return `Order ${orderTitle}: ${acceptedQty} of ${orderedQty} units passed quality checks with ${proofCount} photo proof records saved.`;
}

export function resolveProofUploaderRole(
  proofType: EvidenceProofCategory,
  uploadedBy?: string | null
): "leader" | "quality_checker" | "member" {
  const raw = (uploadedBy || "").trim().toLowerCase();
  if (raw === "leader" || raw.includes("leader")) return "leader";
  if (raw === "quality_checker" || raw === "checker" || raw.includes("checker")) {
    return "quality_checker";
  }
  if (raw === "member" || raw.includes("member")) return "member";
  return proofType === "dispatch_receipt" ? "leader" : "quality_checker";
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
  uploaderRoles: Record<"leader" | "quality_checker" | "member", string>;
  uploadedByPrefix: string;
  sharedVisibilityLabel: string;
  savedBadgeLabel: string;
  queuedOfflineBadgeLabel: string;
  pickPhotoBtn: string;
  demoSampleBtn: string;
  originalSizeLabel: string;
  compressedSizeLabel: string;
  keptOriginalSizeLabel: string;
  keptOriginalThresholdNote: string;
  keptOriginalNoReductionNote: string;
  savingsLabel: string;
  captionLabel: string;
  captionPlaceholder: string;
  saveProofOnline: string;
  saveProofOffline: string;
  savedProofsTitle: string;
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
    eyebrow: "Product Quality Proof & Order Readiness",
    title: "Product Quality Proofs",
    subtitle:
      "Compress batch, packaging, and dispatch photos right in the browser for rural connectivity and order readiness.",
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
        title: "Order Readiness Audit Trail",
        subtitle: "Links batch completion, packaging, and dispatch proofs directly to inspected orders.",
      },
    ],
    showcaseTitle: "SHG Production & Proof Gallery",
    showcaseSubtitle: "Real enterprise batch standards across garments, food products, and crafts",
    uploaderTitle: "Upload Batch or Dispatch Photo",
    uploaderSubtitle:
      "Uploaded by Quality Checker or Leader · Visible to your group & linked buyer · Auto-compressed for slow networks.",
    orderLabel: "Linked Order",
    proofTypeLabel: "Evidence Type",
    proofTypes: {
      batch_completion: "Batch Completion",
      packaging: "Packaging",
      dispatch_receipt: "Dispatch Receipt",
    },
    uploaderRoles: {
      leader: "Leader",
      quality_checker: "Checker",
      member: "Member",
    },
    uploadedByPrefix: "Uploaded by",
    sharedVisibilityLabel: "Shared with Group & Buyer",
    savedBadgeLabel: "Saved",
    queuedOfflineBadgeLabel: "Queued Offline",
    pickPhotoBtn: "Capture / Upload Photo",
    demoSampleBtn: "Generate Sample Compressed Photo",
    originalSizeLabel: "Original Size",
    compressedSizeLabel: "Compressed (<canvas>)",
    keptOriginalSizeLabel: "Kept Original",
    keptOriginalThresholdNote: "Kept original (already < 100 KB)",
    keptOriginalNoReductionNote: "Kept original (already optimal)",
    savingsLabel: "Bandwidth Saved",
    captionLabel: "Photo Note / Receipt Reference",
    captionPlaceholder: "e.g. 100 tote sets sealed in 4 waterproof cartons, LR #4021",
    saveProofOnline: "Save Photo Proof",
    saveProofOffline: "Queue Photo Proof Offline",
    savedProofsTitle: "Saved Batch & Dispatch Proofs",
    readbackTitle: "Summary Read-Back (Text-to-Speech)",
    listenButton: "Listen (Read Quality Proof Summary)",
    stopListeningButton: "Stop Reading",
    ttsUnavailable: "Browser speech synthesis is unavailable here — read the summary above.",
    savedOnlineMsg: "Compressed photo proof saved for order audit trail!",
    savedOfflineMsg: "Compressed photo proof queued offline — ready to sync when online.",
    needPhotoWarning: "Please upload a photo or generate a sample photo before saving.",
  },
  mr: {
    eyebrow: "उत्पादन गुणवत्ता पुरावे आणि तयारी",
    title: "उत्पादन गुणवत्ता पुरावे",
    subtitle:
      "मोबाईल डेटा वाचवण्यासाठी बॅच, पॅकिंग आणि पाठवल्याच्या पावतीचे फोटो ब्राउझरमध्येच लहान करा आणि ऑर्डर तयारीशी जोडा.",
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
        title: "ऑर्डर तयारी पुरावा नोंद",
        subtitle: "बॅच पूर्णता, पॅकिंग आणि पाठवल्याचे फोटो थेट तपासलेल्या ऑर्डर्सशी जोडले जातात.",
      },
    ],
    showcaseTitle: "बचत गट काम आणि पुरावा दालन",
    showcaseSubtitle: "कपडे, खाद्यपदार्थ आणि हस्तकला बॅचेसचे नमुना पुरावे",
    uploaderTitle: "बॅच किंवा पावतीचा फोटो अपलोड करा",
    uploaderSubtitle:
      "गुणवत्ता तपासनीस किंवा प्रमुख अपलोड करतात · गट आणि खरेदीदाराला दिसते · कमी नेटवर्कसाठी आपोआप लहान होते.",
    orderLabel: "संबंधित ऑर्डर",
    proofTypeLabel: "पुराव्याचा प्रकार",
    proofTypes: {
      batch_completion: "बॅच पूर्ण",
      packaging: "पॅकिंग",
      dispatch_receipt: "पाठवल्याची पावती",
    },
    uploaderRoles: {
      leader: "प्रमुख",
      quality_checker: "तपासनीस",
      member: "सदस्य",
    },
    uploadedByPrefix: "अपलोड:",
    sharedVisibilityLabel: "गट आणि खरेदीदारासोबत शेअर केले",
    savedBadgeLabel: "जतन झाले",
    queuedOfflineBadgeLabel: "ऑफलाइन रांगेत",
    pickPhotoBtn: "फोटो काढा / निवडा",
    demoSampleBtn: "नमुना कॉम्प्रेस्ड फोटो तयार करा",
    originalSizeLabel: "मूळ आकार",
    compressedSizeLabel: "कॉम्प्रेस्ड (<canvas>)",
    keptOriginalSizeLabel: "मूळ फोटो कायम",
    keptOriginalThresholdNote: "मूळ फोटो कायम (आधीच < 100 KB)",
    keptOriginalNoReductionNote: "मूळ फोटो कायम (आधीच अनुकूल आकार)",
    savingsLabel: "डेटा बचत",
    captionLabel: "फोटो टीप / पावती क्रमांक",
    captionPlaceholder: "उदा. १०० बॅग सेट ४ बॉक्समध्ये पॅक केले, पावती #4021",
    saveProofOnline: "फोटो पुरावा जतन करा",
    saveProofOffline: "ऑफलाइन रांगेत जतन करा",
    savedProofsTitle: "जतन केलेले बॅच आणि पावती पुरावे",
    readbackTitle: "सारांश ऐका (Text-to-Speech)",
    listenButton: "ऐका (गुणवत्ता पुरावा सारांश)",
    stopListeningButton: "वाचणे थांबवा",
    ttsUnavailable: "या ब्राउझरमध्ये आवाज वाचन उपलब्ध नाही — वरील सारांश वाचा.",
    savedOnlineMsg: "कॉम्प्रेस्ड फोटो पुरावा ऑर्डर रेकॉर्डमध्ये जतन झाला!",
    savedOfflineMsg: "फोटो पुरावा ऑफलाइन रांगेत जतन झाला — इंटरनेट आल्यावर सिंक होईल.",
    needPhotoWarning: "जतन करण्यापूर्वी कृपया फोटो निवडा किंवा नमुना फोटो तयार करा.",
  },
  hi: {
    eyebrow: "उत्पाद गुणवत्ता प्रमाण और ऑर्डर तैयारी",
    title: "उत्पाद गुणवत्ता प्रमाण",
    subtitle:
      "मोबाइल डेटा बचाने के लिए बैच, पैकिंग और डिस्पैच के फोटो ब्राउज़र में ही कंप्रेस करें और ऑर्डर तैयारी से जोड़ें।",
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
        title: "ऑर्डर तैयारी प्रमाण रिकॉर्ड",
        subtitle: "बैच पूर्णता, पैकिंग और डिस्पैच के फोटो सीधे जांचे गए ऑर्डर से जुड़ते हैं।",
      },
    ],
    showcaseTitle: "समूह उत्पादन और प्रमाण गैलरी",
    showcaseSubtitle: "कपड़े, खाद्य उत्पाद और हस्तशिल्प बैच के उदाहरण",
    uploaderTitle: "बैच या डिस्पैच का फोटो अपलोड करें",
    uploaderSubtitle:
      "गुणवत्ता जांचकर्ता या लीडर अपलोड करते हैं · समूह और खरीदार को दिखता है · धीमे नेटवर्क के लिए स्वतः छोटा होता है।",
    orderLabel: "संबद्ध ऑर्डर",
    proofTypeLabel: "प्रमाण प्रकार",
    proofTypes: {
      batch_completion: "बैच पूर्ण",
      packaging: "पैकिंग",
      dispatch_receipt: "डिस्पैच रसीद",
    },
    uploaderRoles: {
      leader: "लीडर",
      quality_checker: "जांचकर्ता",
      member: "सदस्य",
    },
    uploadedByPrefix: "अपलोडकर्ता:",
    sharedVisibilityLabel: "समूह और खरीदार के साथ साझा",
    savedBadgeLabel: "सहेजा गया",
    queuedOfflineBadgeLabel: "ऑफ़लाइन कतार में",
    pickPhotoBtn: "फोटो लें / अपलोड करें",
    demoSampleBtn: "नमूना कंप्रेस्ड फोटो बनाएं",
    originalSizeLabel: "मूल आकार",
    compressedSizeLabel: "कंप्रेस्ड (<canvas>)",
    keptOriginalSizeLabel: "मूल फ़ोटो रखा गया",
    keptOriginalThresholdNote: "मूल फ़ोटो रखा गया (पहले से < 100 KB)",
    keptOriginalNoReductionNote: "मूल फ़ोटो रखा गया (पहले से उपयुक्त आकार)",
    savingsLabel: "डेटा बचत",
    captionLabel: "फोटो टिप्पणी / रसीद नंबर",
    captionPlaceholder: "जैसे 100 टोट सेट 4 कार्टन में पैक, रसीद #4021",
    saveProofOnline: "फोटो प्रमाण सहेजें",
    saveProofOffline: "ऑफ़लाइन कतार में सहेजें",
    savedProofsTitle: "सहेजे गए बैच और डिस्पैच प्रमाण",
    readbackTitle: "सारांश सुनें (Text-to-Speech)",
    listenButton: "सुनें (गुणवत्ता प्रमाण सारांश)",
    stopListeningButton: "पढ़ना रोकें",
    ttsUnavailable: "इस ब्राउज़र में स्पीच सिंथेसिस उपलब्ध नहीं है — ऊपर लिखा सारांश पढ़ें।",
    savedOnlineMsg: "कंप्रेस्ड फोटो प्रमाण ऑर्डर रिकॉर्ड में सहेजा गया!",
    savedOfflineMsg: "फोटो प्रमाण ऑफ़लाइन कतार में सहेजा गया — ऑनलाइन होने पर सिंक होगा।",
    needPhotoWarning: "सहेजने से पहले कृपया एक फोटो चुनें या नमूना फोटो बनाएं।",
  },
  kn: {
    eyebrow: "ಉತ್ಪನ್ನ ಗುಣಮಟ್ಟ ಪುರಾವೆ ಮತ್ತು ಆರ್ಡರ್ ಸಿದ್ಧತೆ",
    title: "ಉತ್ಪನ್ನ ಗುಣಮಟ್ಟ ಪುರಾವೆಗಳು",
    subtitle:
      "ಗ್ರಾಮೀಣ ಸಂಪರ್ಕ ಮತ್ತು ಆರ್ಡರ್ ಸಿದ್ಧತೆಗಾಗಿ ಬ್ಯಾಚ್, ಪ್ಯಾಕಿಂಗ್ ಮತ್ತು ರವಾನೆ ಫೋಟೋಗಳನ್ನು ಬ್ರೌಸರ್‌ನಲ್ಲಿಯೇ ಕುಗ್ಗಿಸಿ.",
    rules: [
      {
        title: "ಸಾಧನದಲ್ಲೇ ಕ್ಯಾನ್ವಾಸ್ ಕಂಪ್ರೆಷನ್",
        subtitle: "ಗ್ರಾಮೀಣ ಮೊಬೈಲ್ ಡೇಟಾ ಉಳಿಸಲು ಅಪ್‌ಲೋಡ್‌ಗೆ ಮುನ್ನವೇ ಫೋನ್ ಫೋಟೋಗಳನ್ನು ಸಾಧನದಲ್ಲೇ ಚಿಕ್ಕದಾಗಿಸುತ್ತದೆ.",
      },
      {
        title: "ಆಫ್‌ಲೈನ್-ಮೊದಲ ಪುರಾವೆ ಸರದಿ",
        subtitle: "ಬ್ಯಾಚ್ ಮತ್ತು ರವಾನೆ ರಸೀದಿಗಳನ್ನು ಆಫ್‌ಲೈನ್‌ನಲ್ಲಿ ಉಳಿಸುತ್ತದೆ ಮತ್ತು ಸಂಪರ್ಕ ಬಂದಾಗ ಸಿಂಕ್ ಮಾಡುತ್ತದೆ.",
      },
      {
        title: "ಆರ್ಡರ್ ಸಿದ್ಧತೆ ಆಡಿಟ್ ದಾಖಲೆ",
        subtitle: "ಬ್ಯಾಚ್ ಪೂರ್ಣತೆ, ಪ್ಯಾಕಿಂಗ್ ಮತ್ತು ರವಾನೆ ಪುರಾವೆಗಳನ್ನು ನೇರವಾಗಿ ಪರಿಶೀಲಿಸಿದ ಆರ್ಡರ್‌ಗಳಿಗೆ ಜೋಡಿಸುತ್ತದೆ.",
      },
    ],
    showcaseTitle: "ಸ್ವಸಹಾಯ ಸಂಘದ ಉತ್ಪಾದನೆ ಮತ್ತು ಪುರಾವೆ ಗ್ಯಾಲರಿ",
    showcaseSubtitle: "ಬಟ್ಟೆ, ಆಹಾರ ಉತ್ಪನ್ನಗಳು ಮತ್ತು ಕೈಕಸುಬುಗಳಲ್ಲಿ ನೈಜ ಉದ್ಯಮ ಬ್ಯಾಚ್ ಮಾನದಂಡಗಳು",
    uploaderTitle: "ಬ್ಯಾಚ್ ಅಥವಾ ರವಾನೆ ಫೋಟೋ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ",
    uploaderSubtitle:
      "ಗುಣಮಟ್ಟ ಪರಿಶೀಲಕರು ಅಥವಾ ನಾಯಕಿ ಅಪ್‌ಲೋಡ್ ಮಾಡುತ್ತಾರೆ · ನಿಮ್ಮ ಗುಂಪು ಮತ್ತು ಖರೀದಿದಾರರಿಗೆ ಕಾಣಿಸುತ್ತದೆ · ನಿಧಾನ ನೆಟ್‌ವರ್ಕ್‌ಗಾಗಿ ಸ್ವಯಂಚಾಲಿತವಾಗಿ ಚಿಕ್ಕದಾಗುತ್ತದೆ.",
    orderLabel: "ಸಂಬಂಧಿತ ಆರ್ಡರ್",
    proofTypeLabel: "ಪುರಾವೆ ಪ್ರಕಾರ",
    proofTypes: {
      batch_completion: "ಬ್ಯಾಚ್ ಪೂರ್ಣಗೊಂಡಿದೆ",
      packaging: "ಪ್ಯಾಕಿಂಗ್",
      dispatch_receipt: "ರವಾನೆ ರಸೀದಿ",
    },
    uploaderRoles: {
      leader: "ನಾಯಕಿ",
      quality_checker: "ಪರಿಶೀಲಕರು",
      member: "ಸದಸ್ಯೆ",
    },
    uploadedByPrefix: "ಅಪ್‌ಲೋಡ್ ಮಾಡಿದವರು",
    sharedVisibilityLabel: "ಗುಂಪು ಮತ್ತು ಖರೀದಿದಾರರೊಂದಿಗೆ ಹಂಚಲಾಗಿದೆ",
    savedBadgeLabel: "ಉಳಿಸಲಾಗಿದೆ",
    queuedOfflineBadgeLabel: "ಆಫ್‌ಲೈನ್ ಸರದಿಯಲ್ಲಿದೆ",
    pickPhotoBtn: "ಫೋಟೋ ತೆಗೆಯಿರಿ / ಅಪ್‌ಲೋಡ್ ಮಾಡಿ",
    demoSampleBtn: "ಮಾದರಿ ಕಂಪ್ರೆಸ್ ಮಾಡಿದ ಫೋಟೋ ರಚಿಸಿ",
    originalSizeLabel: "ಮೂಲ ಗಾತ್ರ",
    compressedSizeLabel: "ಕಂಪ್ರೆಸ್ ಮಾಡಿದ್ದು (<canvas>)",
    keptOriginalSizeLabel: "ಮೂಲ ಫೋಟೋ ಉಳಿಸಿಕೊಳ್ಳಲಾಗಿದೆ",
    keptOriginalThresholdNote: "ಮೂಲ ಫೋಟೋ ಉಳಿಸಿಕೊಳ್ಳಲಾಗಿದೆ (ಈಗಾಗಲೇ < 100 KB)",
    keptOriginalNoReductionNote: "ಮೂಲ ಫೋಟೋ ಉಳಿಸಿಕೊಳ್ಳಲಾಗಿದೆ (ಈಗಾಗಲೇ ಸೂಕ್ತ ಗಾತ್ರದಲ್ಲಿದೆ)",
    savingsLabel: "ಉಳಿತಾಯವಾದ ಡೇಟಾ",
    captionLabel: "ಫೋಟೋ ಟಿಪ್ಪಣಿ / ರಸೀದಿ ಉಲ್ಲೇಖ",
    captionPlaceholder: "ಉದಾ. 100 ಟೋಟ್ ಸೆಟ್‌ಗಳನ್ನು 4 ಜಲನಿರೋಧಕ ಬಾಕ್ಸ್‌ಗಳಲ್ಲಿ ಸೀಲ್ ಮಾಡಲಾಗಿದೆ, LR #4021",
    saveProofOnline: "ಫೋಟೋ ಪುರಾವೆ ಉಳಿಸಿ",
    saveProofOffline: "ಫೋಟೋ ಪುರಾವೆಯನ್ನು ಆಫ್‌ಲೈನ್‌ನಲ್ಲಿ ಉಳಿಸಿ",
    savedProofsTitle: "ಉಳಿಸಿದ ಬ್ಯಾಚ್ ಮತ್ತು ರವಾನೆ ಪುರಾವೆಗಳು",
    readbackTitle: "ಸಾರಾಂಶ ಓದು (Text-to-Speech)",
    listenButton: "ಕೇಳಿ (ಗುಣಮಟ್ಟ ಪುರಾವೆ ಸಾರಾಂಶ ಓದಿ)",
    stopListeningButton: "ಓದುವುದನ್ನು ನಿಲ್ಲಿಸಿ",
    ttsUnavailable: "ಈ ಬ್ರೌಸರ್‌ನಲ್ಲಿ ಧ್ವನಿ ವಾಚನ ಲಭ್ಯವಿಲ್ಲ — ಮೇಲಿನ ಸಾರಾಂಶವನ್ನು ಓದಿ.",
    savedOnlineMsg: "ಕಂಪ್ರೆಸ್ ಮಾಡಿದ ಫೋಟೋ ಪುರಾವೆಯನ್ನು ಆರ್ಡರ್ ಆಡಿಟ್ ದಾಖಲೆಗಾಗಿ ಉಳಿಸಲಾಗಿದೆ!",
    savedOfflineMsg: "ಕಂಪ್ರೆಸ್ ಮಾಡಿದ ಫೋಟೋ ಪುರಾವೆಯನ್ನು ಆಫ್‌ಲೈನ್ ಸರದಿಯಲ್ಲಿ ಉಳಿಸಲಾಗಿದೆ — ಆನ್‌ಲೈನ್ ಆದಾಗ ಸಿಂಕ್ ಆಗಲು ಸಿದ್ಧವಾಗಿದೆ.",
    needPhotoWarning: "ಉಳಿಸುವ ಮೊದಲು ದಯವಿಟ್ಟು ಫೋಟೋ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ ಅಥವಾ ಮಾದರಿ ಫೋಟೋ ರಚಿಸಿ.",
  },
};
