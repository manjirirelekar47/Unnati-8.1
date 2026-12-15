import type { Locale } from "./i18n";
import type {
  MemberQualityInspectionItem,
  Order,
  OrderMemberQualityResponse,
  QualityCheck,
} from "../types/api";

export type CheckpointStage =
  | "before_production"
  | "during_production"
  | "before_dispatch";

export type DefectSeverity = "minor" | "major" | "critical";

export type QualityGateStatus = "passed" | "blocked" | "incomplete";

export interface DefectCategoryTag {
  id: string;
  defaultSeverity: DefectSeverity;
  labels: Record<Locale, string>;
}

export const DEFECT_CATEGORY_TAGS: DefectCategoryTag[] = [
  {
    id: "seal_leak",
    defaultSeverity: "major",
    labels: {
      en: "Loose / Leaking Seal",
      mr: "झाकण सैल / गळती",
      hi: "ढीला ढक्कन / रिसाव",
      kn: "ಸಡಿಲ ಮುಚ್ಚಳ / ಸೋರಿಕೆ",
    },
  },
  {
    id: "label_missing",
    defaultSeverity: "minor",
    labels: {
      en: "Missing / Blurred Label",
      mr: "लेबल गहाळ / अस्पष्ट",
      hi: "लेबल गायब / धुंधला",
      kn: "ಕಾಣೆಯಾದ / ಮಸುಕಾದ ಲೇಬಲ್",
    },
  },
  {
    id: "stitch_defect",
    defaultSeverity: "major",
    labels: {
      en: "Uneven Seam / Stitch",
      mr: "शिलाई सैल / वाकडी",
      hi: "सिलाई ढीली / टेढ़ी",
      kn: "ಅಸಮ ಹೊಲಿಗೆ / ಸಡಿಲ ಸೀಮ್",
    },
  },
  {
    id: "weight_mismatch",
    defaultSeverity: "critical",
    labels: {
      en: "Net Weight Shortfall",
      mr: "वजन कमी आहे",
      hi: "वजन कम है",
      kn: "ನಿವ್ವಳ ತೂಕ ಕಡಿಮೆ ಇದೆ",
    },
  },
  {
    id: "surface_crack",
    defaultSeverity: "major",
    labels: {
      en: "Surface Chip / Crack",
      mr: "तडा / पृष्ठभाग खराब",
      hi: "दरार / सतह खराब",
      kn: "ಮೇಲ್ಮೈ ಒಡೆತ / ಬಿರುಕು",
    },
  },
  {
    id: "packaging_damage",
    defaultSeverity: "minor",
    labels: {
      en: "Outer Packing Tear",
      mr: "पॅकिंग फाटलेले",
      hi: "बाहरी पैकिंग फटी",
      kn: "ಹೊರ ಪ್ಯಾಕಿಂಗ್ ಹರಿದಿದೆ",
    },
  },
];

export interface BatchReconciliation {
  batchQuantity: number;
  accepted: number;
  rework: number;
  rejected: number;
  inspected: number;
  remaining: number;
  isOverAllocated: boolean;
  isZeroInspected: boolean;
  isFullyReconciled: boolean;
  isValid: boolean;
  acceptedPct: number;
  inspectedPct: number;
  reworkRatePct: number;
}

export interface QualityGateEvaluation {
  gateStatus: QualityGateStatus;
  dispatchReady: boolean;
  payoutStageUnlocked: boolean;
  requiredTotal: number;
  requiredPassed: number;
  reconciliation: BatchReconciliation;
  blockReasons: string[];
}

export function reconcileBatchQuantities(params: {
  batchQuantity: number;
  accepted: number;
  rework: number;
  rejected: number;
}): BatchReconciliation {
  const batchQuantity = Math.max(0, Math.round(params.batchQuantity));
  const accepted = Math.max(0, Math.round(params.accepted));
  const rework = Math.max(0, Math.round(params.rework));
  const rejected = Math.max(0, Math.round(params.rejected));

  const inspected = accepted + rework + rejected;
  const remaining = Math.max(0, batchQuantity - inspected);
  const isOverAllocated = inspected > batchQuantity;
  const isZeroInspected = inspected === 0;
  const isFullyReconciled = batchQuantity > 0 && inspected === batchQuantity;
  const isValid = !isOverAllocated && !isZeroInspected;

  const denom = Math.max(1, batchQuantity);
  const acceptedPct = Math.min(100, Math.round((accepted / denom) * 100));
  const inspectedPct = Math.min(100, Math.round((inspected / denom) * 100));
  const reworkRatePct =
    inspected > 0 ? Math.round((rework / inspected) * 1000) / 10 : 0;

  return {
    batchQuantity,
    accepted,
    rework,
    rejected,
    inspected,
    remaining,
    isOverAllocated,
    isZeroInspected,
    isFullyReconciled,
    isValid,
    acceptedPct,
    inspectedPct,
    reworkRatePct,
  };
}

export function evaluateQualityGate(params: {
  batchQuantity: number;
  accepted: number;
  rework: number;
  rejected: number;
  checklist: QualityCheck[];
  locale?: Locale;
}): QualityGateEvaluation {
  const locale = params.locale ?? "en";
  const reconciliation = reconcileBatchQuantities(params);
  const requiredItems = params.checklist.filter((c) => c.required);
  const requiredPassed = requiredItems.filter((c) => c.passed === true).length;
  const requiredTotal = requiredItems.length;
  const allRequiredPassed = requiredPassed === requiredTotal;

  const blockReasons: string[] = [];

  if (reconciliation.isOverAllocated) {
    const excess = reconciliation.inspected - reconciliation.batchQuantity;
    blockReasons.push(
      locale === "mr"
        ? `तपासलेले नग (${reconciliation.inspected}) बॅचपेक्षा ${excess} ने जास्त आहेत.`
        : locale === "hi"
        ? `जांची गई इकाइयां (${reconciliation.inspected}) बैच से ${excess} अधिक हैं।`
        : locale === "kn"
        ? `ಪರಿಶೀಲಿಸಿದ ಘಟಕಗಳು (${reconciliation.inspected}) ಬ್ಯಾಚ್ ಪ್ರಮಾಣಕ್ಕಿಂತ ${excess} ಹೆಚ್ಚು ಇವೆ.`
        : `Inspected units (${reconciliation.inspected}) exceed batch quantity by ${excess} units.`
    );
  }

  if (reconciliation.remaining > 0) {
    blockReasons.push(
      locale === "mr"
        ? `अजून ${reconciliation.remaining} नगांची तपासणी बाकी आहे.`
        : locale === "hi"
        ? `अभी ${reconciliation.remaining} इकाइयों की जांच बाकी है।`
        : locale === "kn"
        ? `ರವಾನೆಗೆ ಮುನ್ನ ಇನ್ನೂ ${reconciliation.remaining} ಘಟಕಗಳ ಪರಿಶೀಲನೆ ಬಾಕಿ ಇದೆ.`
        : `${reconciliation.remaining} units still pending inspection before dispatch.`
    );
  }

  if (reconciliation.rework > 0) {
    blockReasons.push(
      locale === "mr"
        ? `${reconciliation.rework} नग दुरुस्तीसाठी (Rework) आहेत — दुरुस्तीनंतर पुन्हा तपासणी आवश्यक आहे.`
        : locale === "hi"
        ? `${reconciliation.rework} इकाइयां सुधार (Rework) में हैं — दोबारा जांच जरूरी है।`
        : locale === "kn"
        ? `${reconciliation.rework} ಘಟಕಗಳನ್ನು ದುರಸ್ತಿಗೆ (Rework) ಗುರುತಿಸಲಾಗಿದೆ — ದುರಸ್ತಿಯಾಗುವವರೆಗೆ ಪಾವತಿಯಲ್ಲಿ ಸೇರಿಸಲಾಗುವುದಿಲ್ಲ.`
        : `${reconciliation.rework} units marked for rework — rework units never count toward payout until fixed.`
    );
  }

  if (reconciliation.rejected > 0) {
    blockReasons.push(
      locale === "mr"
        ? `${reconciliation.rejected} नग नाकारले आहेत; पूर्ण ऑर्डर संख्या पूर्ण करण्यासाठी पर्यायी नग हवेत.`
        : locale === "hi"
        ? `${reconciliation.rejected} इकाइयां अस्वीकृत हैं; पूर्ण ऑर्डर मात्रा पूरी होनी चाहिए।`
        : locale === "kn"
        ? `${reconciliation.rejected} ಘಟಕಗಳನ್ನು ತಿರಸ್ಕರಿಸಲಾಗಿದೆ — ಅಂಗೀಕೃತ ಘಟಕಗಳು (${reconciliation.accepted}/${reconciliation.batchQuantity}) ಪೂರ್ಣ ಆರ್ಡರ್ ಪ್ರಮಾಣವನ್ನು ಪೂರೈಸುವುದಿಲ್ಲ.`
        : `${reconciliation.rejected} units rejected — accepted units (${reconciliation.accepted}/${reconciliation.batchQuantity}) do not cover the full order.`
    );
  }

  if (!allRequiredPassed) {
    const missing = requiredTotal - requiredPassed;
    blockReasons.push(
      locale === "mr"
        ? `गुणवत्ता यादीतील ${missing} आवश्यक मुद्दे अद्याप पास झालेले नाहीत.`
        : locale === "hi"
        ? `जांच सूची के ${missing} अनिवार्य बिंदु अभी पूरे नहीं हुए हैं।`
        : locale === "kn"
        ? `ಗುಣಮಟ್ಟ ಪರಿಶೀಲನಾ ಪಟ್ಟಿಯ ${missing} ಕಡ್ಡಾಯ ಅಂಶಗಳು ಇನ್ನೂ ತೇರ್ಗಡೆಯಾಗಿಲ್ಲ.`
        : `${missing} required quality checklist item(s) are not marked passed.`
    );
  }

  const dispatchReady =
    !reconciliation.isOverAllocated &&
    !reconciliation.isZeroInspected &&
    reconciliation.accepted >= reconciliation.batchQuantity &&
    reconciliation.rework === 0 &&
    reconciliation.rejected === 0 &&
    allRequiredPassed;

  const gateStatus: QualityGateStatus = dispatchReady
    ? "passed"
    : reconciliation.rework > 0 ||
      reconciliation.rejected > 0 ||
      reconciliation.isOverAllocated
    ? "blocked"
    : "incomplete";

  return {
    gateStatus,
    dispatchReady,
    payoutStageUnlocked: dispatchReady,
    requiredTotal,
    requiredPassed,
    reconciliation,
    blockReasons,
  };
}

export function buildQualityVerdictReadback(params: {
  orderTitle: string;
  unitLabel: string;
  evaluation: QualityGateEvaluation;
  locale: Locale;
}): string {
  const { orderTitle, unitLabel, evaluation, locale } = params;
  const { accepted, rework, rejected, batchQuantity } = evaluation.reconciliation;

  if (locale === "mr") {
    const verdict = evaluation.dispatchReady
      ? "गुणवत्ता तपासणी यशस्वी झाली आहे. माल पाठवण्यासाठी आणि पेमेंट टप्पा दोनसाठी तयार आहे."
      : `माल पाठवणे आणि पेमेंट सध्या थांबवले आहे. ${evaluation.blockReasons[0] ?? ""}`;
    return `ऑर्डर ${orderTitle}: ${batchQuantity} ${unitLabel} पैकी ${accepted} मंजूर, ${rework} दुरुस्तीसाठी आणि ${rejected} नाकारले आहेत. ${verdict}`;
  }

  if (locale === "hi") {
    const verdict = evaluation.dispatchReady
      ? "गुणवत्ता जांच सफल रही। ऑर्डर डिस्पैच और भुगतान चरण दो के लिए तैयार है।"
      : `डिस्पैच और भुगतान अभी रुका हुआ है। ${evaluation.blockReasons[0] ?? ""}`;
    return `ऑर्डर ${orderTitle}: ${batchQuantity} ${unitLabel} में से ${accepted} स्वीकृत, ${rework} सुधार के लिए और ${rejected} अस्वीकृत हैं। ${verdict}`;
  }

  if (locale === "kn") {
    const verdict = evaluation.dispatchReady
      ? "ಗುಣಮಟ್ಟ ಪರಿಶೀಲನೆ ತೇರ್ಗಡೆಯಾಗಿದೆ. ರವಾನೆ ಸಿದ್ಧತೆ ಮತ್ತು ಪಾವತಿ ಹಂತ 2 ತೆರೆಯಲಾಗಿದೆ."
      : `ರವಾನೆ ಮತ್ತು ಪಾವತಿ ಬಿಡುಗಡೆಯನ್ನು ತಡೆಹಿಡಿಯಲಾಗಿದೆ. ${evaluation.blockReasons[0] ?? ""}`;
    return `ಆರ್ಡರ್ ${orderTitle}: ಒಟ್ಟು ${batchQuantity} ${unitLabel} ರಲ್ಲಿ ${accepted} ಅಂಗೀಕರಿಸಲಾಗಿದೆ, ${rework} ದುರಸ್ತಿಗೆ ಗುರುತಿಸಲಾಗಿದೆ ಮತ್ತು ${rejected} ತಿರಸ್ಕರಿಸಲಾಗಿದೆ. ${verdict}`;
  }

  const verdict = evaluation.dispatchReady
    ? "Inspection passed. Dispatch readiness and Payout Stage 2 are unlocked."
    : `Dispatch and payout release are blocked. ${evaluation.blockReasons[0] ?? ""}`;
  return `Order ${orderTitle}: Out of ${batchQuantity} ${unitLabel}, ${accepted} accepted, ${rework} marked for rework, and ${rejected} rejected. ${verdict}`;
}

const SEEDED_CHECKLIST_TRANSLATIONS: Record<
  string,
  Record<"mr" | "hi" | "kn", string>
> = {
  "size & measurements match order sheet": {
    mr: "आकार आणि मोजमाप ऑर्डर पत्रकानुसार अचूक आहेत",
    hi: "आकार और माप ऑर्डर शीट के अनुसार सटीक हैं",
    kn: "ಗಾತ್ರ ಮತ್ತು ಅಳತೆಗಳು ಆರ್ಡರ್ ಪಟ್ಟಿಯಂತೆ ನಿಖರವಾಗಿವೆ",
  },
  "clean seams and pressed finish": {
    mr: "स्वच्छ शिलाई आणि नीटनेटके फिनिशिंग पूर्ण",
    hi: "साफ सिलाई और प्रेस की हुई फिनिश पूरी",
    kn: "ಸ್ವಚ್ಛ ಹೊಲಿಗೆ ಮತ್ತು ಅಂದವಾದ ಫಿನಿಶಿಂಗ್ ಪೂರ್ಣಗೊಂಡಿದೆ",
  },
  "folded and labelled per bundle": {
    mr: "प्रत्येक बंडलची घडी व लेबलिंग पूर्ण",
    hi: "हर बंडल की तह और लेबलिंग पूरी",
    kn: "ಪ್ರತಿ ಬಂಡಲ್‌ಗೂ ಮಡಿಸಿ ಲೇಬಲ್ ಅಂಟಿಸಲಾಗಿದೆ",
  },
  "airtight seal and tamper check passed": {
    mr: "हवाबंद सील आणि सुरक्षा तपासणी पास",
    hi: "एयरटाइट सील और सुरक्षा जांच पास",
    kn: "ಗಾಳಿಯಾಡದ ಸೀಲ್ ಮತ್ತು ಸುರಕ್ಷತಾ ಪರಿಶೀಲನೆ ತೇರ್ಗಡೆಯಾಗಿದೆ",
  },
  "net weight matches label": {
    mr: "निव्वळ वजन लेबलप्रमाणे अचूक आहे",
    hi: "शुद्ध वजन लेबल के अनुसार सही है",
    kn: "ನಿವ್ವಳ ತೂಕ ಲೇಬಲ್‌ಗೆ ಸರಿಯಾಗಿ ಹೊಂದಿಕೆಯಾಗುತ್ತದೆ",
  },
  "batch & best-before date stamped clearly": {
    mr: "बॅच आणि अंतिम वापर तारीख स्पष्ट छापलेली आहे",
    hi: "बैच और उपयोग अवधि तारीख स्पष्ट छपी है",
    kn: "ಬ್ಯಾಚ್ ಮತ್ತು ಬಳಕೆಯ ಅಂತಿಮ ದಿನಾಂಕ ಸ್ಪಷ್ಟವಾಗಿ ಮುದ್ರಿತವಾಗಿದೆ",
  },
  "surface finish even and crack-free": {
    mr: "पृष्ठभाग गुळगुळीत व तडे नसलेला आहे",
    hi: "सतह चिकनी और दरार-रहित है",
    kn: "ಮೇಲ್ಮೈ ನಯವಾಗಿದೆ ಮತ್ತು ಬಿರುಕುಗಳಿಲ್ಲ",
  },
  "protective wrapping ready for transit": {
    mr: "वाहतुकीसाठी संरक्षक पॅकिंग तयार आहे",
    hi: "परिवहन के लिए सुरक्षित पैकिंग तैयार है",
    kn: "ಸಾಗಣೆಗೆ ಸುರಕ್ಷಿತ ಪ್ಯಾಕಿಂಗ್ ಸಿದ್ಧವಾಗಿದೆ",
  },
  "handle load & reinforced seam check": {
    mr: "हँडलची ताकद आणि मजबूत शिलाई तपासणी",
    hi: "हैंडल क्षमता और मजबूत सिलाई जांच",
    kn: "ಹ್ಯಾಂಡಲ್ ಸಾಮರ್ಥ್ಯ ಮತ್ತು ಬಲವಾದ ಹೊಲಿಗೆ ಪರಿಶೀಲನೆ",
  },
  "dimensions and dye consistency verified": {
    mr: "माप आणि रंगाची एकसारखपणा तपासली",
    hi: "आकार और रंग की एकरूपता सत्यापित",
    kn: "ಅಳತೆಗಳು ಮತ್ತು ಬಣ್ಣದ ಏಕರೂಪತೆಯನ್ನು ದೃಢೀಕರಿಸಲಾಗಿದೆ",
  },
  "airtight jar seal and zero oil leakage": {
    mr: "हवाबंद बरणी सील आणि तेल गळती शून्य",
    hi: "एयरटाइट जार सील और शून्य तेल रिसाव",
    kn: "ಗಾಳಿಯಾಡದ ಜಾರ್ ಸೀಲ್ ಮತ್ತು ಶೂನ್ಯ ಎಣ್ಣೆ ಸೋರಿಕೆ",
  },
  "net weight 500g and batch date label verified": {
    mr: "५०० ग्रॅम वजन आणि बॅच तारीख लेबल तपासले",
    hi: "500 ग्राम शुद्ध वजन और बैच तारीख लेबल जांच",
    kn: "500 ಗ್ರಾಂ ನಿವ್ವಳ ತೂಕ ಮತ್ತು ಬ್ಯಾಚ್ ದಿನಾಂಕ ಲೇಬಲ್ ದೃಢೀಕರಿಸಲಾಗಿದೆ",
  },
  "kiln surface even and crack-free": {
    mr: "भट्टीतील पृष्ठभाग एकसमान आणि तडे-रहित",
    hi: "भट्टी की सतह समतल और दरार-रहित",
    kn: "ಭಟ್ಟಿಯ ಮೇಲ್ಮೈ ಸಮತಟ್ಟಾಗಿದೆ ಮತ್ತು ಬಿರುಕುಗಳಿಲ್ಲ",
  },
  "protective paper-pulp sleeve wrapped": {
    mr: "संरक्षक कागदी पल्प आवरण लावले आहे",
    hi: "सुरक्षात्मक पेपर-पल्प आवरण लपेटा गया",
    kn: "ಸುರಕ್ಷಿತ ಕಾಗದದ ಪಲ್ಪ್ ಕವರ್ ಸುತ್ತಲಾಗಿದೆ",
  },
  "moisture-proof pouch heat seal intact": {
    mr: "ओलावा-प्रतिरोधक पाऊच हीट सील अबाधित आहे",
    hi: "नमी-रोधी पाउच हीट सील सुरक्षित है",
    kn: "ತೇವಾಂಶ-ನಿರೋಧಕ ಪೌಚ್ ಹೀಟ್ ಸೀಲ್ ಭದ್ರವಾಗಿದೆ",
  },
  "visual quality & quantity count verified": {
    mr: "दिसणारी गुणवत्ता आणि नग संख्या तपासली",
    hi: "दृश्य गुणवत्ता और गिनती सत्यापित",
    kn: "ನೋಟದ ಗುಣಮಟ್ಟ ಮತ್ತು ಘಟಕಗಳ ಎಣಿಕೆ ದೃಢೀಕರಿಸಲಾಗಿದೆ",
  },
  "cut & panel preparation": {
    mr: "कापड कापणी आणि पॅनेल तयारी",
    hi: "कपड़ा कटाई और पैनल तैयारी",
    kn: "ಬಟ್ಟೆ ಕತ್ತರಿಸುವುದು ಮತ್ತು ಪ್ಯಾನಲ್ ತಯಾರಿ",
  },
  "assembly & finishing": {
    mr: "शिलाई जोडणी आणि फिनिशिंग",
    hi: "सिलाई जोड़ाई और फिनिशिंग",
    kn: "ಜೋಡಣೆ ಮತ್ತು ಫಿನಿಶಿಂಗ್",
  },
  "labeling & bundle packing": {
    mr: "लेबलिंग आणि बंडल पॅकिंग",
    hi: "लेबलिंग और बंडल पैकिंग",
    kn: "ಲೇಬಲಿಂಗ್ ಮತ್ತು ಬಂಡಲ್ ಪ್ಯಾಕಿಂಗ್",
  },
  "jar filling and lid sealing completed": {
    mr: "बरणी भरणे व झाकण सील करणे पूर्ण",
    hi: "जार भरना और ढक्कन सील करना पूरा",
    kn: "ಜಾರ್ ತುಂಬಿಸುವಿಕೆ ಮತ್ತು ಮುಚ್ಚಳ ಸೀಲಿಂಗ್ ಪೂರ್ಣಗೊಂಡಿದೆ",
  },
  "stitching & tailoring": {
    mr: "शिलाई आणि टेलरिंग",
    hi: "सिलाई और टेलरिंग",
    kn: "ಹೊಲಿಗೆ ಮತ್ತು ಟೈಲರಿಂಗ್",
  },
  "production task": {
    mr: "उत्पादन काम",
    hi: "उत्पादन कार्य",
    kn: "ಉತ್ಪಾದನಾ ಕೆಲಸ",
  },
  "pending rework re-inspection": {
    mr: "दुरुस्तीनंतर पुन्हा तपासणी बाकी आहे",
    hi: "सुधार के बाद पुनः जांच बाकी है",
    kn: "ದುರಸ್ತಿ ಮರು-ಪರಿಶೀಲನೆ ಬಾಕಿ ಇದೆ",
  },
  "waiting for fix & re-check": {
    mr: "दुरुस्ती आणि पुन्हा तपासणीची प्रतीक्षा आहे",
    hi: "सुधार और पुनः जांच की प्रतीक्षा है",
    kn: "ದುರಸ್ತಿ ಮತ್ತು ಮರು-ಪರಿಶೀಲನೆಗಾಗಿ ಕಾಯಲಾಗುತ್ತಿದೆ",
  },
  "passed follow-up re-inspection.": {
    mr: "पुढील पुन्हा तपासणी यशस्वीरित्या पास झाली.",
    hi: "अनुवर्ती पुनः जांच सफलतापूर्वक पास हुई।",
    kn: "ಅನುಸರಣಾ ಮರು-ಪರಿಶೀಲನೆ ಯಶಸ್ವಿಯಾಗಿ ತೇರ್ಗಡೆಯಾಗಿದೆ.",
  },
  "checklist passed cleanly with no defects recorded.": {
    mr: "सर्व तपासणी निकष कोणताही दोष न नोंदवता पूर्ण झाले.",
    hi: "बिना किसी दोष के जांच सूची पूरी तरह पास हुई।",
    kn: "ಯಾವುದೇ ದೋಷಗಳಿಲ್ಲದೆ ಪರಿಶೀಲನಾ ಪಟ್ಟಿ ಸ್ವಚ್ಛವಾಗಿ ತೇರ್ಗಡೆಯಾಗಿದೆ.",
  },
  "quality checker": {
    mr: "गुणवत्ता तपासणीस",
    hi: "गुणवत्ता जांचकर्ता",
    kn: "ಗುಣಮಟ್ಟ ಪರಿಶೀಲಕಿ",
  },
};

export function findStaticChecklistTranslation(
  label: string,
  locale: Locale
): string | null {
  if (locale === "en") return label;
  const hit = SEEDED_CHECKLIST_TRANSLATIONS[label.trim().toLowerCase()];
  return hit ? hit[locale] : null;
}

export function localizeChecklistItemLabel(label: string, locale: Locale): string {
  return findStaticChecklistTranslation(label, locale) ?? label;
}

export interface QualityPageCopy {
  eyebrow: string;
  title: string;
  subtitle: string;
  rules: Array<{ title: string; subtitle: string }>;
  orderPickerLabel: string;
  stageLabel: string;
  stages: Record<CheckpointStage, string>;
  gatePassedBadge: string;
  gateBlockedBadge: string;
  gateIncompleteBadge: string;
  gateBannerPassedTitle: string;
  gateBannerBlockedTitle: string;
  checklistTitle: string;
  checklistSubtitle: string;
  markAllRequired: string;
  requiredLabel: string;
  optionalLabel: string;
  passedLabel: string;
  needsFixLabel: string;
  countersTitle: string;
  countersSubtitle: string;
  acceptedLabel: string;
  reworkLabel: string;
  rejectedLabel: string;
  reconciledLabel: string;
  overAllocatedError: string;
  fillRemainingAccepted: string;
  defectsTitle: string;
  defectsSubtitle: string;
  severityLabel: string;
  severities: Record<DefectSeverity, string>;
  notesLabel: string;
  notesPlaceholder: string;
  verdictReadbackTitle: string;
  listenButton: string;
  stopListeningButton: string;
  ttsUnavailable: string;
  submitOnline: string;
  submitOffline: string;
  submittingLabel: string;
  historyTitle: string;
  emptyHistory: string;
  savedOnlineMsg: string;
  savedOfflineMsg: string;
  invalidBatchMsg: string;
}

export const QUALITY_COPY: Record<Locale, QualityPageCopy> = {
  en: {
    eyebrow: "Pre-Dispatch Inspection",
    title: "Per-Order Quality Checker",
    subtitle:
      "Checker grades batches (Grade A / Rework) → only Grade A units count toward payouts.",
    rules: [
      {
        title: "Order-Specific Checklist",
        subtitle: "Every product uses its own seal, weight, stitch, or finish checks.",
      },
      {
        title: "Rework Never Counts as Paid",
        subtitle: "Grade B rework and rejected units stay excluded until fixed and re-checked.",
      },
      {
        title: "Gates Dispatch & Payouts",
        subtitle: "Dispatch & Payout Stage 2 unlock only when all required checks pass.",
      },
    ],
    orderPickerLabel: "Order Under Inspection",
    stageLabel: "Checkpoint Stage",
    stages: {
      before_production: "Before Production",
      during_production: "During Production",
      before_dispatch: "Before Dispatch",
    },
    gatePassedBadge: "Dispatch & Payout Gate: PASSED",
    gateBlockedBadge: "Dispatch & Payout Gate: BLOCKED",
    gateIncompleteBadge: "Inspection Incomplete",
    gateBannerPassedTitle: "Quality Passed — Dispatch & Payout Stage 2 Unlocked",
    gateBannerBlockedTitle: "Dispatch & Payout Release Blocked Until Resolved",
    checklistTitle: "Per-Order Quality Checklist",
    checklistSubtitle: "Tap each item to mark Passed or Needs Fix",
    markAllRequired: "Mark All Required Passed",
    requiredLabel: "Required",
    optionalLabel: "Optional",
    passedLabel: "Passed",
    needsFixLabel: "Needs Fix",
    countersTitle: "Batch Unit Counters & Reconciliation",
    countersSubtitle: "Accepted + Rework + Rejected must reconcile with batch quantity",
    acceptedLabel: "Accepted (Grade A)",
    reworkLabel: "Rework (Grade B)",
    rejectedLabel: "Rejected",
    reconciledLabel: "Reconciled",
    overAllocatedError: "Total inspected units exceed batch quantity! Reduce counts to reconcile.",
    fillRemainingAccepted: "Mark Remaining as Accepted",
    defectsTitle: "Defect Category Tags & Notes",
    defectsSubtitle: "Tag issues in plain words so members know exactly what to fix",
    severityLabel: "Severity",
    severities: {
      minor: "Minor",
      major: "Major",
      critical: "Critical",
    },
    notesLabel: "Plain-Language Defect / Rework Notes",
    notesPlaceholder: "e.g. 6 jars have smudged batch date stickers; re-stick labels and recheck.",
    verdictReadbackTitle: "Inspection Verdict Read-Back (Text-to-Speech)",
    listenButton: "Listen (Read Verdict Aloud)",
    stopListeningButton: "Stop Reading",
    ttsUnavailable: "Browser speech synthesis is unavailable here — read the summary above.",
    submitOnline: "Save Quality Inspection",
    submitOffline: "Save Inspection Offline",
    submittingLabel: "Saving Inspection…",
    historyTitle: "Recorded Inspection Checks",
    emptyHistory: "No inspections recorded in this session yet. Verify quantities and save above.",
    savedOnlineMsg: "Inspection saved and readiness gate updated!",
    savedOfflineMsg: "Inspection saved offline — it will sync automatically when back online.",
    invalidBatchMsg: "Inspected units must be > 0 and cannot exceed batch quantity.",
  },
  mr: {
    eyebrow: "पाठवण्यापूर्वी तपासणी",
    title: "प्रत्येक ऑर्डरसाठी गुणवत्ता तपासणी",
    subtitle:
      "तपासनीस बॅचची तपासणी करतात (दर्जा A / दुरुस्ती) → फक्त दर्जा A नग मोबदल्यात मोजले जातात.",
    rules: [
      {
        title: "ऑर्डरनुसार तपासणी यादी",
        subtitle: "प्रत्येक उत्पादनासाठी सील, वजन, शिलाई किंवा फिनिशचे स्वतःचे निकष असतात.",
      },
      {
        title: "दुरुस्तीच्या मालावर पेमेंट नाही",
        subtitle: "दुरुस्ती आणि नाकारलेले नग दुरुस्त होईपर्यंत मोबदल्यात मोजले जात नाहीत.",
      },
      {
        title: "माल पाठवणे व पेमेंट गेट",
        subtitle: "सर्व आवश्यक मुद्दे पास झाल्यावरच डिस्पॅच व पेमेंट टप्पा २ उघडतो.",
      },
    ],
    orderPickerLabel: "तपासणीसाठी ऑर्डर निवडा",
    stageLabel: "तपासणी टप्पा",
    stages: {
      before_production: "कामापूर्वी",
      during_production: "कामादरम्यान",
      before_dispatch: "पाठवण्यापूर्वी",
    },
    gatePassedBadge: "डिस्पॅच व पेमेंट गेट: पास",
    gateBlockedBadge: "डिस्पॅच व पेमेंट गेट: थांबवले",
    gateIncompleteBadge: "तपासणी अपूर्ण",
    gateBannerPassedTitle: "गुणवत्ता पास — डिस्पॅच आणि पेमेंट टप्पा २ खुला झाला",
    gateBannerBlockedTitle: "अडचणी सुटेपर्यंत डिस्पॅच आणि पेमेंट थांबवले आहे",
    checklistTitle: "ऑर्डर गुणवत्ता तपासणी यादी",
    checklistSubtitle: "पास किंवा दुरुस्ती हवी हे निवडण्यासाठी टॅप करा",
    markAllRequired: "सर्व आवश्यक पास करा",
    requiredLabel: "आवश्यक",
    optionalLabel: "ऐच्छिक",
    passedLabel: "पास",
    needsFixLabel: "दुरुस्ती हवी",
    countersTitle: "बॅच नग मोजणी व ताळमेळ",
    countersSubtitle: "मंजूर + दुरुस्ती + नाकारलेले यांची बेरीज बॅच संख्येइतकी असावी",
    acceptedLabel: "मंजूर (Grade A)",
    reworkLabel: "दुरुस्ती (Grade B)",
    rejectedLabel: "नाकारलेले",
    reconciledLabel: "जुळलेले नग",
    overAllocatedError: "तपासलेले नग बॅच संख्येपेक्षा जास्त आहेत! कृपया संख्या कमी करा.",
    fillRemainingAccepted: "उरलेले सर्व मंजूर करा",
    defectsTitle: "दोषांचे प्रकार आणि सोप्या नोंदी",
    defectsSubtitle: "काय दुरुस्त करायचे ते सदस्यांना सोप्या शब्दांत कळवा",
    severityLabel: "तीव्रता",
    severities: {
      minor: "किरकोळ",
      major: "मोठा",
      critical: "गंभीर",
    },
    notesLabel: "दोष / दुरुस्तीबद्दल सोपी टीप",
    notesPlaceholder: "उदा. ६ बरण्यांवर तारखेचे लेबल पुसट आहे; नवीन लेबल लावून पुन्हा तपासा.",
    verdictReadbackTitle: "तपासणी निकाल ऐका (Text-to-Speech)",
    listenButton: "ऐका (निकाल वाचून दाखवा)",
    stopListeningButton: "वाचणे थांबवा",
    ttsUnavailable: "या ब्राउझरमध्ये आवाज वाचन उपलब्ध नाही — वरील मजकूर वाचा.",
    submitOnline: "गुणवत्ता तपासणी जतन करा",
    submitOffline: "ऑफलाइन रांगेत जतन करा",
    submittingLabel: "जतन होत आहे…",
    historyTitle: "नोंदवलेल्या तपासण्या",
    emptyHistory: "या सत्रात अद्याप तपासणी जतन केलेली नाही.",
    savedOnlineMsg: "तपासणी जतन झाली आणि डिस्पॅच स्थिती अद्ययावत झाली!",
    savedOfflineMsg: "ऑफलाइन जतन झाले — इंटरनेट आल्यावर सिंक होईल.",
    invalidBatchMsg: "तपासलेले नग ० पेक्षा जास्त आणि बॅच संख्येपेक्षा कमी किंवा समान असावेत.",
  },
  hi: {
    eyebrow: "डिस्पैच-पूर्व जांच",
    title: "ऑर्डर गुणवत्ता जांच",
    subtitle:
      "जांचकर्ता बैच की जांच करते हैं (ग्रेड A / सुधार) → केवल ग्रेड A इकाइयां भुगतान में गिनी जाती हैं।",
    rules: [
      {
        title: "ऑर्डर के अनुसार जांच सूची",
        subtitle: "हर उत्पाद की अपनी सील, वजन, सिलाई या फिनिश जांच होती है।",
      },
      {
        title: "सुधार माल पर भुगतान नहीं",
        subtitle: "सुधार (Rework) और अस्वीकृत इकाइयां ठीक होने तक कमाई में नहीं गिनी जातीं।",
      },
      {
        title: "डिस्पैच और भुगतान गेट",
        subtitle: "सभी अनिवार्य जांच पास होने पर ही डिस्पैच व भुगतान चरण 2 खुलता है।",
      },
    ],
    orderPickerLabel: "जांच के लिए ऑर्डर चुनें",
    stageLabel: "जांच चरण",
    stages: {
      before_production: "उत्पादन से पहले",
      during_production: "उत्पादन के दौरान",
      before_dispatch: "डिस्पैच से पहले",
    },
    gatePassedBadge: "डिस्पैच व भुगतान गेट: पास",
    gateBlockedBadge: "डिस्पैच व भुगतान गेट: रुका हुआ",
    gateIncompleteBadge: "जांच अधूरी",
    gateBannerPassedTitle: "गुणवत्ता पास — डिस्पैच और भुगतान चरण 2 खुला",
    gateBannerBlockedTitle: "कमियां दूर होने तक डिस्पैच और भुगतान रुका है",
    checklistTitle: "ऑर्डर गुणवत्ता जांच सूची",
    checklistSubtitle: "पास या सुधार आवश्यक चुनने के लिए टैप करें",
    markAllRequired: "सभी अनिवार्य पास करें",
    requiredLabel: "अनिवार्य",
    optionalLabel: "वैकल्पिक",
    passedLabel: "पास",
    needsFixLabel: "सुधार जरूरी",
    countersTitle: "बैच इकाई गणना और मिलान",
    countersSubtitle: "स्वीकृत + सुधार + अस्वीकृत का जोड़ बैच मात्रा के बराबर होना चाहिए",
    acceptedLabel: "स्वीकृत (Grade A)",
    reworkLabel: "सुधार (Grade B)",
    rejectedLabel: "अस्वीकृत",
    reconciledLabel: "मिलान इकाइयां",
    overAllocatedError: "जांची गई इकाइयां बैच मात्रा से अधिक हैं! कृपया संख्या कम करें।",
    fillRemainingAccepted: "शेष इकाइयां स्वीकृत करें",
    defectsTitle: "दोष श्रेणी टैग और टिप्पणियां",
    defectsSubtitle: "सरल शब्दों में बताएं कि किस हिस्से में सुधार चाहिए",
    severityLabel: "गंभीरता",
    severities: {
      minor: "मामूली",
      major: "बड़ा",
      critical: "गंभीर",
    },
    notesLabel: "सरल भाषा में दोष / सुधार टिप्पणी",
    notesPlaceholder: "जैसे 6 जार पर तारीख का लेबल धुंधला है; नया लेबल लगाकर दोबारा जांचें।",
    verdictReadbackTitle: "जांच परिणाम सुनें (Text-to-Speech)",
    listenButton: "सुनें (परिणाम पढ़कर सुनाएं)",
    stopListeningButton: "पढ़ना रोकें",
    ttsUnavailable: "इस ब्राउज़र में स्पीच सिंथेसिस उपलब्ध नहीं है — ऊपर लिखा सारांश पढ़ें।",
    submitOnline: "गुणवत्ता जांच सहेजें",
    submitOffline: "ऑफ़लाइन कतार में सहेजें",
    submittingLabel: "सहेजा जा रहा है…",
    historyTitle: "दर्ज की गई गुणवत्ता जांच",
    emptyHistory: "इस सत्र में अभी कोई जांच सहेजी नहीं गई है।",
    savedOnlineMsg: "जांच सहेजी गई और डिस्पैच गेट अपडेट हुआ!",
    savedOfflineMsg: "ऑफ़लाइन सहेजा गया — ऑनलाइन होने पर सिंक हो जाएगा।",
    invalidBatchMsg: "जांची गई इकाइयां 0 से अधिक और बैच मात्रा से कम या बराबर होनी चाहिए।",
  },
  kn: {
    eyebrow: "ರವಾನೆ-ಪೂರ್ವ ಪರಿಶೀಲನೆ",
    title: "ಪ್ರತಿ ಆರ್ಡರ್‌ನ ಗುಣಮಟ್ಟ ಪರಿಶೀಲಕ",
    subtitle:
      "ಪರಿಶೀಲಕರು ಬ್ಯಾಚ್‌ಗಳನ್ನು ವರ್ಗೀಕರಿಸುತ್ತಾರೆ (ಗ್ರೇಡ್ A / ದುರಸ್ತಿ) → ಕೇವಲ ಗ್ರೇಡ್ A ಘಟಕಗಳನ್ನು ಮಾತ್ರ ಪಾವತಿಗೆ ಲೆಕ್ಕಹಾಕಲಾಗುತ್ತದೆ.",
    rules: [
      {
        title: "ಆರ್ಡರ್-ನಿರ್ದಿಷ್ಟ ಪರಿಶೀಲನಾ ಪಟ್ಟಿ",
        subtitle: "ಪ್ರತಿ ಉತ್ಪನ್ನಕ್ಕೂ ತನ್ನದೇ ಆದ ಸೀಲ್, ತೂಕ, ಹೊಲಿಗೆ ಅಥವಾ ಫಿನಿಶ್ ಪರಿಶೀಲನೆಗಳಿರುತ್ತವೆ.",
      },
      {
        title: "ದುರಸ್ತಿ ಮಾಲಿಗೆ ಪಾವತಿ ಇಲ್ಲ",
        subtitle: "ದುರಸ್ತಿ (Grade B) ಮತ್ತು ತಿರಸ್ಕೃತ ಘಟಕಗಳು ಸರಿಪಡಿಸಿ ಮರು-ಪರಿಶೀಲಿಸುವವರೆಗೆ ಪಾವತಿಯಿಂದ ಹೊರಗಿಡಲ್ಪಡುತ್ತವೆ.",
      },
      {
        title: "ರವಾನೆ ಮತ್ತು ಪಾವತಿ ನಿಯಂತ್ರಣ",
        subtitle: "ಎಲ್ಲಾ ಕಡ್ಡಾಯ ಪರಿಶೀಲನೆಗಳು ತೇರ್ಗಡೆಯಾದಾಗ ಮಾತ್ರ ರವಾನೆ ಮತ್ತು ಪಾವತಿ ಹಂತ 2 ತೆರೆಯುತ್ತದೆ.",
      },
    ],
    orderPickerLabel: "ಪರಿಶೀಲನೆಯಲ್ಲಿರುವ ಆರ್ಡರ್",
    stageLabel: "ಪರಿಶೀಲನಾ ಹಂತ",
    stages: {
      before_production: "ಉತ್ಪಾದನೆಗೆ ಮುನ್ನ",
      during_production: "ಉತ್ಪಾದನೆಯ ಸಮಯದಲ್ಲಿ",
      before_dispatch: "ರವಾನೆಗೆ ಮುನ್ನ",
    },
    gatePassedBadge: "ರವಾನೆ ಮತ್ತು ಪಾವತಿ ಗೇಟ್: ತೇರ್ಗಡೆ",
    gateBlockedBadge: "ರವಾನೆ ಮತ್ತು ಪಾವತಿ ಗೇಟ್: ತಡೆಹಿಡಿಯಲಾಗಿದೆ",
    gateIncompleteBadge: "ಪರಿಶೀಲನೆ ಅಪೂರ್ಣವಾಗಿದೆ",
    gateBannerPassedTitle: "ಗುಣಮಟ್ಟ ತೇರ್ಗಡೆ — ರವಾನೆ ಮತ್ತು ಪಾವತಿ ಹಂತ 2 ತೆರೆಯಲಾಗಿದೆ",
    gateBannerBlockedTitle: "ಸಮಸ್ಯೆ ಬಗೆಹರಿಯುವವರೆಗೆ ರವಾನೆ ಮತ್ತು ಪಾವತಿ ಬಿಡುಗಡೆ ತಡೆಹಿಡಿಯಲಾಗಿದೆ",
    checklistTitle: "ಪ್ರತಿ ಆರ್ಡರ್ ಗುಣಮಟ್ಟ ಪರಿಶೀಲನಾ ಪಟ್ಟಿ",
    checklistSubtitle: "ತೇರ್ಗಡೆ ಅಥವಾ ದುರಸ್ತಿ ಬೇಕು ಎಂದು ಗುರುತಿಸಲು ಪ್ರತಿ ಅಂಶವನ್ನು ಟ್ಯಾಪ್ ಮಾಡಿ",
    markAllRequired: "ಎಲ್ಲಾ ಕಡ್ಡಾಯ ಅಂಶಗಳನ್ನು ತೇರ್ಗಡೆ ಎಂದು ಗುರುತಿಸಿ",
    requiredLabel: "ಕಡ್ಡಾಯ",
    optionalLabel: "ಐಚ್ಛಿಕ",
    passedLabel: "ತೇರ್ಗಡೆ",
    needsFixLabel: "ದುರಸ್ತಿ ಬೇಕು",
    countersTitle: "ಬ್ಯಾಚ್ ಘಟಕ ಎಣಿಕೆ ಮತ್ತು ಹೊಂದಾಣಿಕೆ",
    countersSubtitle: "ಅಂಗೀಕೃತ + ದುರಸ್ತಿ + ತಿರಸ್ಕೃತ ಒಟ್ಟು ಸಂಖ್ಯೆ ಬ್ಯಾಚ್ ಪ್ರಮಾಣಕ್ಕೆ ಸಮನಾಗಿರಬೇಕು",
    acceptedLabel: "ಅಂಗೀಕೃತ (Grade A)",
    reworkLabel: "ದುರಸ್ತಿ (Grade B)",
    rejectedLabel: "ತಿರಸ್ಕೃತ",
    reconciledLabel: "ಹೊಂದಾಣಿಕೆಯಾದ ಘಟಕಗಳು",
    overAllocatedError: "ಒಟ್ಟು ಪರಿಶೀಲಿಸಿದ ಘಟಕಗಳು ಬ್ಯಾಚ್ ಪ್ರಮಾಣವನ್ನು ಮೀರಿವೆ! ಹೊಂದಾಣಿಕೆ ಮಾಡಲು ಎಣಿಕೆಯನ್ನು ಕಡಿಮೆ ಮಾಡಿ.",
    fillRemainingAccepted: "ಉಳಿದವನ್ನು ಅಂಗೀಕೃತ ಎಂದು ಗುರುತಿಸಿ",
    defectsTitle: "ದೋಷ ವರ್ಗದ ಟ್ಯಾಗ್‌ಗಳು ಮತ್ತು ಟಿಪ್ಪಣಿಗಳು",
    defectsSubtitle: "ಸದಸ್ಯರಿಗೆ ಏನು ಸರಿಪಡಿಸಬೇಕು ಎಂದು ಸ್ಪಷ್ಟವಾಗಿ ತಿಳಿಯಲು ಸರಳ ಪದಗಳಲ್ಲಿ ಗುರುತಿಸಿ",
    severityLabel: "ತೀವ್ರತೆ",
    severities: {
      minor: "ಸಣ್ಣದು",
      major: "ದೊಡ್ಡದು",
      critical: "ಗಂಭೀರ",
    },
    notesLabel: "ಸರಳ ಭಾಷೆಯಲ್ಲಿ ದೋಷ / ದುರಸ್ತಿ ಟಿಪ್ಪಣಿಗಳು",
    notesPlaceholder: "ಉದಾ. 6 ಜಾರ್‌ಗಳ ಮೇಲಿನ ಬ್ಯಾಚ್ ದಿನಾಂಕದ ಸ್ಟಿಕ್ಕರ್ ಮಸುಕಾಗಿದೆ; ಹೊಸ ಲೇಬಲ್ ಅಂಟಿಸಿ ಮರು-ಪರಿಶೀಲಿಸಿ.",
    verdictReadbackTitle: "ಪರಿಶೀಲನಾ ಫಲಿತಾಂಶ ಓದು (Text-to-Speech)",
    listenButton: "ಕೇಳಿ (ಫಲಿತಾಂಶವನ್ನು ಗಟ್ಟಿಯಾಗಿ ಓದಿ)",
    stopListeningButton: "ಓದುವುದನ್ನು ನಿಲ್ಲಿಸಿ",
    ttsUnavailable: "ಈ ಬ್ರೌಸರ್‌ನಲ್ಲಿ ಧ್ವನಿ ವಾಚನ ಲಭ್ಯವಿಲ್ಲ — ದಯವಿಟ್ಟು ಮೇಲಿನ ಸಾರಾಂಶವನ್ನು ಓದಿ.",
    submitOnline: "ಗುಣಮಟ್ಟ ಪರಿಶೀಲನೆ ಉಳಿಸಿ",
    submitOffline: "ಆಫ್‌ಲೈನ್‌ನಲ್ಲಿ ಪರಿಶೀಲನೆ ಉಳಿಸಿ",
    submittingLabel: "ಪರಿಶೀಲನೆ ಉಳಿಸಲಾಗುತ್ತಿದೆ…",
    historyTitle: "ದಾಖಲಿಸಿದ ಪರಿಶೀಲನೆಗಳು",
    emptyHistory: "ಈ ಅವಧಿಯಲ್ಲಿ ಇನ್ನೂ ಯಾವುದೇ ಪರಿಶೀಲನೆ ದಾಖಲಾಗಿಲ್ಲ. ಪ್ರಮಾಣವನ್ನು ದೃಢೀಕರಿಸಿ ಮೇಲಿನಿಂದ ಉಳಿಸಿ.",
    savedOnlineMsg: "ಪರಿಶೀಲನೆ ಉಳಿಸಲಾಗಿದೆ ಮತ್ತು ರವಾನೆ ಸಿದ್ಧತಾ ಗೇಟ್ ನವೀಕರಿಸಲಾಗಿದೆ!",
    savedOfflineMsg: "ಪರಿಶೀಲನೆಯನ್ನು ಆಫ್‌ಲೈನ್‌ನಲ್ಲಿ ಉಳಿಸಲಾಗಿದೆ — ಆನ್‌ಲೈನ್ ಆದ ತಕ್ಷಣ ಸ್ವಯಂಚಾಲಿತವಾಗಿ ಸಿಂಕ್ ಆಗುತ್ತದೆ.",
    invalidBatchMsg: "ಪರಿಶೀಲಿಸಿದ ಘಟಕಗಳು 0 ಗಿಂತ ಹೆಚ್ಚಿರಬೇಕು ಮತ್ತು ಬ್ಯಾಚ್ ಪ್ರಮಾಣವನ್ನು ಮೀರಬಾರದು.",
  },
};

export function getOrderDefectNotesPlaceholder(
  order: Pick<Order, "code" | "title" | "categoryLabel"> | undefined,
  locale: Locale
): string {
  if (!order) return QUALITY_COPY[locale].notesPlaceholder;
  const text = `${order.code} ${order.title} ${order.categoryLabel}`.toLowerCase();

  if (
    order.code === "ORD-2026-101" ||
    /tote|cotton|bag|garment/.test(text)
  ) {
    if (locale === "mr") {
      return "उदा. ५ कापडी पिशव्यांची हँडल शिलाई सैल आहे; मजबूत शिलाई करून पुन्हा तपासा.";
    }
    if (locale === "hi") {
      return "जैसे 5 थैलों के हैंडल की सिलाई ढीली है; सिलाई मजबूत करके दोबारा जांचें।";
    }
    if (locale === "kn") {
      return "ಉದಾ. 5 ಟೋಟ್ ಬ್ಯಾಗ್‌ಗಳ ಹ್ಯಾಂಡಲ್ ಹೊಲಿಗೆ ಸಡಿಲವಾಗಿದೆ; ಹ್ಯಾಂಡಲ್ ಬಲಪಡಿಸಿ ಮರು-ಪರಿಶೀಲಿಸಿ.";
    }
    return "e.g. 5 tote bags have loose handle stitching; reinforce handles and recheck.";
  }

  if (
    order.code === "ORD-2026-103" ||
    /terracotta|planter|clay|pottery|craft/.test(text)
  ) {
    if (locale === "mr") {
      return "उदा. ४ कुंड्यांवर रंग असमान आहे किंवा बारीक तडा दिसतो; दुरुस्त करून पुन्हा तपासा.";
    }
    if (locale === "hi") {
      return "जैसे 4 गमलों पर रंग असमान है या हल्की दरार दिख रही है; ठीक करके दोबारा जांचें।";
    }
    if (locale === "kn") {
      return "ಉದಾ. 4 ಕುಂಡಗಳ ಮೇಲೆ ಬಣ್ಣ ಅಸಮವಾಗಿದೆ ಅಥವಾ ಸಣ್ಣ ಬಿರುಕು ಕಾಣುತ್ತಿದೆ; ಸರಿಪಡಿಸಿ ಮರು-ಪರಿಶೀಲಿಸಿ.";
    }
    return "e.g. 4 planters show uneven paint glaze or hairline kiln marks; touch up and recheck.";
  }

  if (
    order.code === "ORD-2026-102" ||
    /pickle|spice|jar|food/.test(text)
  ) {
    if (locale === "mr") {
      return "उदा. ६ बरण्यांवर तारखेचे लेबल पुसट आहे किंवा झाकण सैल आहे; पुन्हा तपासा.";
    }
    if (locale === "hi") {
      return "जैसे 6 जार पर तारीख का लेबल धुंधला है या ढक्कन ढीला है; ठीक करके दोबारा जांचें।";
    }
    if (locale === "kn") {
      return "ಉದಾ. 6 ಜಾರ್‌ಗಳ ಮೇಲಿನ ದಿನಾಂಕದ ಸ್ಟಿಕ್ಕರ್ ಮಸುಕಾಗಿದೆ ಅಥವಾ ಮುಚ್ಚಳ ಸಡಿಲವಾಗಿದೆ; ಮರು-ಸೀಲ್ ಮಾಡಿ ಪರಿಶೀಲಿಸಿ.";
    }
    return "e.g. 6 jars have smudged batch date stickers or loose lids; re-seal and recheck.";
  }

  return QUALITY_COPY[locale].notesPlaceholder;
}

export interface QualityMemberUiCopy {
  overallSummaryTab: string;
  emptyLinkedMembersTitle: string;
  emptyLinkedMembersDesc: string;
  goToAllocationBtn: string;
  totalAssignedLabel: string;
  gradeAAcceptedLabel: string;
  reworkHeldLabel: string;
  rejectedLabel: string;
  batchQualityPassLabel: string;
  memberPayoutDueLabel: string;
  rollupTitle: string;
  rollupSubtitle: string;
  qcRollupSubtitle: string;
  memberCol: string;
  taskCol: string;
  assignedCol: string;
  gradeACol: string;
  reworkCol: string;
  rejectedCol: string;
  statusCol: string;
  statusPassed: string;
  statusNeedsRework: string;
  statusPending: string;
  payableNowCol: string;
  actionCol: string;
  inspectBtn: string;
  totalsRowLabel: string;
  viewPayoutMarginLink: string;
  qcPureHint: string;
  qcGradeABadge: string;
  qcGradeASub: string;
  qcReworkBadge: string;
  qcReworkSub: string;
  qcRejectedBadge: (cap: number) => string;
  qcRejectedSub: (cap: number) => string;
  qcUnitsFormulaTitle: string;
  qcUnitsFormulaLine: (inspected: number, assigned: number, uninspected: number, unit: string) => string;
  profitProtectionTitle: string;
  profitProtectionHealthy: string;
  profitProtectionAlert: string;
  projectedOrderProfit: string;
  rejectedMaterialLoss: string;
  rejectedEffortStipend: string;
  revisedGroupProfit: string;
  rejectionRateLabel: string;
  taskLabel: string;
  assignedQtyLabel: string;
  pieceRateLabel: string;
  rejectionCapBadge: (cap: number) => string;
  gradeATitle: string;
  gradeABadge: string;
  gradeASub: string;
  reworkTitle: string;
  reworkBadge: string;
  reworkSub: string;
  rejectedTitle: string;
  rejectedBadge: string;
  rejectedSub: (cap: number, stipendRate: string) => string;
  capOverflowWarning: (cap: number, excess: number) => string;
  livePayoutFormulaTitle: string;
  gradeACalcLabel: string;
  reworkHeldCalcLabel: string;
  rejectedStipendCalcLabel: string;
  excessZeroNote: (excess: number) => string;
  totalPayableNowLabel: string;
  remainingUninspected: (remaining: number, unit: string) => string;
  notesForMemberLabel: (memberName: string) => string;
  notesForMemberPlaceholder: (memberName: string) => string;
  saveForMemberBtn: (memberName: string) => string;
  sendReworkSmsToMemberBtn: (memberName: string) => string;
  memberSavedOnline: (memberName: string) => string;
  noNotesProvided: string;
}

export const QUALITY_MEMBER_UI_COPY: Record<Locale, QualityMemberUiCopy> = {
  en: {
    overallSummaryTab: "Overall Summary",
    emptyLinkedMembersTitle: "No Members Assigned to This Order Yet",
    emptyLinkedMembersDesc:
      "Assign tasks in Divide Work or wait for members to log work before grading individual batches.",
    goToAllocationBtn: "Go to Divide Work",
    totalAssignedLabel: "Total Assigned",
    gradeAAcceptedLabel: "Accepted (Grade A)",
    reworkHeldLabel: "Needs Fix (Grade B)",
    rejectedLabel: "Rejected",
    batchQualityPassLabel: "Batch Quality Pass %",
    memberPayoutDueLabel: "Total Member Payout Due",
    rollupTitle: "Member-Wise Inspection Rollup",
    rollupSubtitle:
      "Click Inspect on any member tab to enter Grade A, Needs Fix, or Rejected counts.",
    qcRollupSubtitle:
      "Grade each member's batch accurately. Payouts and margins stay restricted to the Leader.",
    memberCol: "Member",
    taskCol: "Assigned Skill / Task",
    assignedCol: "Assigned Qty",
    gradeACol: "Grade A",
    reworkCol: "Needs Fix",
    rejectedCol: "Rejected",
    statusCol: "Status",
    statusPassed: "Passed",
    statusNeedsRework: "Needs Fix",
    statusPending: "Pending",
    payableNowCol: "Payable Now",
    actionCol: "Inspect",
    inspectBtn: "Inspect →",
    totalsRowLabel: "Order Total",
    viewPayoutMarginLink: "View Payout & Margin Impact →",
    qcPureHint: "Unbiased inspection mode: focus strictly on units and quality checks.",
    qcGradeABadge: "Grade A — Full Credit",
    qcGradeASub: "Meets all order quality specifications.",
    qcReworkBadge: "Needs Fix — Repair & Recheck",
    qcReworkSub: "Hold for repair and move to Grade A once fixed.",
    qcRejectedBadge: (cap) => `Rejected — Allowance Cap: ${cap} pcs`,
    qcRejectedSub: (cap) =>
      `Damaged beyond repair; 5% wastage allowance cap is ${cap} pcs.`,
    qcUnitsFormulaTitle: "Member Unit Inspection Reconciliation",
    qcUnitsFormulaLine: (inspected, assigned, uninspected, unit) =>
      `${inspected} of ${assigned} ${unit} inspected (${uninspected} remaining).`,
    profitProtectionTitle: "Group Profit Protection Strip",
    profitProtectionHealthy: "Material wastage is within safe limits.",
    profitProtectionAlert: "Material & stipend deductions active on rejected units.",
    projectedOrderProfit: "Projected Order Profit",
    rejectedMaterialLoss: "Rejected Material Loss",
    rejectedEffortStipend: "Rejected Effort Stipend",
    revisedGroupProfit: "Revised Group Profit",
    rejectionRateLabel: "Rejection Rate",
    taskLabel: "Task",
    assignedQtyLabel: "Assigned",
    pieceRateLabel: "Pay per Item",
    rejectionCapBadge: (cap) => `5% Stipend Cap: ${cap} units`,
    gradeATitle: "Grade A — Accepted",
    gradeABadge: "100% Pay",
    gradeASub: "Earn full pay per item for each accepted unit.",
    reworkTitle: "Grade B — Needs Fix",
    reworkBadge: "₹0 Held · 100% Once Fixed",
    reworkSub: "Held while repairing. Moves to 100% Grade A pay once fixed.",
    rejectedTitle: "Rejected (Damaged)",
    rejectedBadge: "10% Effort Stipend (Capped)",
    rejectedSub: (cap, stipendRate) =>
      `₹${stipendRate}/unit up to ${cap}-unit cap (prevents bulk wastage).`,
    capOverflowWarning: (cap, excess) =>
      `Cap reached (${cap} max) — excess ${excess} unit(s) earn ₹0.00 stipend.`,
    livePayoutFormulaTitle: "Live Member Payout Calculation",
    gradeACalcLabel: "Accepted (100% Pay)",
    reworkHeldCalcLabel: "Needs Fix Held (0% now)",
    rejectedStipendCalcLabel: "Rejected 10% Effort Stipend",
    excessZeroNote: (excess) => `Excess ${excess} over cap = ₹0.00`,
    totalPayableNowLabel: "Total Payable Now",
    remainingUninspected: (remaining, unit) =>
      `${remaining} ${unit} still uninspected`,
    notesForMemberLabel: (memberName) => `Inspection Note for ${memberName}`,
    notesForMemberPlaceholder: (memberName) =>
      `Note for ${memberName} (e.g., 3 units need handle reinforcement before dispatch)...`,
    saveForMemberBtn: (memberName) => `Save Inspection for ${memberName}`,
    sendReworkSmsToMemberBtn: (memberName) => `Send Rework SMS to ${memberName}`,
    memberSavedOnline: (memberName) =>
      `Saved inspection & synced payout for ${memberName}!`,
    noNotesProvided: "Checklist passed cleanly with no defects recorded.",
  },
  mr: {
    overallSummaryTab: "एकूण सारांश",
    emptyLinkedMembersTitle: "या ऑर्डरसाठी अद्याप सदस्य नेमलेले नाहीत",
    emptyLinkedMembersDesc:
      "प्रत्येक सदस्याची तपासणी करण्यासाठी प्रथम काम वाटप (Work Allocation) मध्ये कामे नेमा किंवा कामाची नोंद करा.",
    goToAllocationBtn: "काम वाटप उघडा",
    totalAssignedLabel: "एकूण नेमलेले",
    gradeAAcceptedLabel: "मंजूर (ग्रेड A)",
    reworkHeldLabel: "दुरुस्ती (ग्रेड B)",
    rejectedLabel: "नाकारलेले",
    batchQualityPassLabel: "गुणवत्ता पास प्रमाण",
    memberPayoutDueLabel: "एकूण देय मोबदला",
    rollupTitle: "सदस्यनिहाय गुणवत्ता तपासणी तक्ता",
    rollupSubtitle:
      "प्रत्येक सदस्याचे ग्रेड A, दुरुस्ती व नाकारलेले नग भरण्यासाठी 'तपासा' वर क्लिक करा.",
    qcRollupSubtitle:
      "नग संख्या व गुणवत्ता अचूक तपासा. मोबदला व नफ्याची माहिती फक्त गट प्रमुखांसाठी मर्यादित आहे.",
    memberCol: "सदस्य",
    taskCol: "नेमलेले काम / कौशल्य",
    assignedCol: "नेमलेले नग",
    gradeACol: "ग्रेड A",
    reworkCol: "दुरुस्ती",
    rejectedCol: "नाकारलेले",
    statusCol: "स्थिती",
    statusPassed: "पास",
    statusNeedsRework: "दुरुस्ती बाकी",
    statusPending: "प्रलंबित",
    payableNowCol: "आताचे देय",
    actionCol: "तपासा",
    inspectBtn: "तपासा →",
    totalsRowLabel: "एकूण बेरीज",
    viewPayoutMarginLink: "मोबदला व नफा परिणाम पहा →",
    qcPureHint: "निःपक्षपाती तपासणी: फक्त नग संख्या आणि गुणवत्तेवर लक्ष केंद्रित करा.",
    qcGradeABadge: "ग्रेड A — पूर्ण श्रेय",
    qcGradeASub: "सर्व गुणवत्ता निकष पूर्ण झाले आहेत.",
    qcReworkBadge: "दुरुस्ती — दुरुस्त करून पुन्हा तपासा",
    qcReworkSub: "दुरुस्ती पूर्ण झाल्यावर ग्रेड A मध्ये घ्या.",
    qcRejectedBadge: (cap) => `नाकारलेले — कमाल मर्यादा: ${cap} नग`,
    qcRejectedSub: (cap) =>
      `दुरुस्त न होणारे नग; ५% मर्यादा ${cap} नग आहे.`,
    qcUnitsFormulaTitle: "सदस्य नग तपासणी मेळ",
    qcUnitsFormulaLine: (inspected, assigned, uninspected, unit) =>
      `${assigned} ${unit} पैकी ${inspected} तपासले (${uninspected} बाकी).`,
    profitProtectionTitle: "गट नफा संरक्षण पट्टी",
    profitProtectionHealthy: "साहित्याचे नुकसान मर्यादेत आहे.",
    profitProtectionAlert: "नाकारलेल्या नगांमुळे साहित्य नुकसान आणि मानधन कपात लागू आहे.",
    projectedOrderProfit: "अपेक्षित ऑर्डर नफा",
    rejectedMaterialLoss: "नाकारलेले साहित्य नुकसान",
    rejectedEffortStipend: "नाकारलेले कष्ट मानधन",
    revisedGroupProfit: "सुधारित गट नफा",
    rejectionRateLabel: "नाकारण्याचे प्रमाण",
    taskLabel: "काम",
    assignedQtyLabel: "नेमलेले",
    pieceRateLabel: "प्रति नग दर",
    rejectionCapBadge: (cap) => `५% मानधन मर्यादा: ${cap} नग`,
    gradeATitle: "ग्रेड A — मंजूर",
    gradeABadge: "१००% मोबदला",
    gradeASub: "मंजूर प्रत्येक नगासाठी पूर्ण दर मिळतो.",
    reworkTitle: "ग्रेड B — दुरुस्ती",
    reworkBadge: "₹० रोखलेले · दुरुस्तीनंतर १००%",
    reworkSub: "दुरुस्ती होईपर्यंत रक्कम थांबवली जाते; दुरुस्त झाल्यावर १००% मिळतात.",
    rejectedTitle: "नाकारलेले (खराब)",
    rejectedBadge: "१०% कष्ट मानधन (मर्यादित)",
    rejectedSub: (cap, stipendRate) =>
      `कमाल ${cap} नगांपर्यंत ₹${stipendRate}/नग मानधन (जास्त नुकसान टाळण्यासाठी).`,
    capOverflowWarning: (cap, excess) =>
      `मर्यादा पूर्ण (कमाल ${cap}) — अतिरिक्त ${excess} नगांना ₹०.०० मानधन मिळेल.`,
    livePayoutFormulaTitle: "सदस्याचा थेट मोबदला हिशोब",
    gradeACalcLabel: "मंजूर (१००% मोबदला)",
    reworkHeldCalcLabel: "दुरुस्ती रोखलेले (सध्या ₹०)",
    rejectedStipendCalcLabel: "नाकारलेले १०% कष्ट मानधन",
    excessZeroNote: (excess) => `मर्यादेबाहेरील ${excess} नग = ₹०.००`,
    totalPayableNowLabel: "आता एकूण देय रक्कम",
    remainingUninspected: (remaining, unit) =>
      `${remaining} ${unit} तपासणी बाकी आहे`,
    notesForMemberLabel: (memberName) => `${memberName} साठी तपासणी नोंद`,
    notesForMemberPlaceholder: (memberName) =>
      `${memberName} साठी टीप लिहा (उदा. ३ नगांची शिलाई मजबूत करावी)...`,
    saveForMemberBtn: (memberName) => `${memberName} ची तपासणी जतन करा`,
    sendReworkSmsToMemberBtn: (memberName) => `${memberName} ला दुरुस्ती SMS पाठवा`,
    memberSavedOnline: (memberName) =>
      `${memberName} ची तपासणी जतन करून मोबदला अपडेट केला!`,
    noNotesProvided: "सर्व आवश्यक तपासण्या कोणताही दोष न सापडता पूर्ण झाल्या.",
  },
  hi: {
    overallSummaryTab: "कुल सारांश",
    emptyLinkedMembersTitle: "इस ऑर्डर के लिए अभी सदस्य नहीं जोड़े गए हैं",
    emptyLinkedMembersDesc:
      "व्यक्तिगत गुणवत्ता जांच के लिए पहले कार्य विभाजन (Work Allocation) में काम बांटें या कार्य लॉग दर्ज करें।",
    goToAllocationBtn: "कार्य विभाजन खोलें",
    totalAssignedLabel: "कुल आवंटित",
    gradeAAcceptedLabel: "स्वीकृत (ग्रेड A)",
    reworkHeldLabel: "सुधार (ग्रेड B)",
    rejectedLabel: "अस्वीकृत",
    batchQualityPassLabel: "बैच गुणवत्ता पास %",
    memberPayoutDueLabel: "कुल देय भुगतान",
    rollupTitle: "सदस्य-वार गुणवत्ता जांच तालिका",
    rollupSubtitle:
      "ग्रेड A, सुधार और अस्वीकृत इकाइयां दर्ज करने के लिए किसी भी सदस्य के 'जांचें' पर क्लिक करें।",
    qcRollupSubtitle:
      "इकाइयों और गुणवत्ता की निष्पक्ष जांच करें। भुगतान और लाभ विवरण केवल प्रमुख के लिए सीमित हैं।",
    memberCol: "सदस्य",
    taskCol: "आवंटित कौशल / कार्य",
    assignedCol: "आवंटित मात्रा",
    gradeACol: "ग्रेड A",
    reworkCol: "सुधार",
    rejectedCol: "अस्वीकृत",
    statusCol: "स्थिति",
    statusPassed: "पास",
    statusNeedsRework: "सुधार आवश्यक",
    statusPending: "लंबित",
    payableNowCol: "अभी देय",
    actionCol: "जांच",
    inspectBtn: "जांचें →",
    totalsRowLabel: "कुल योग",
    viewPayoutMarginLink: "भुगतान और लाभ प्रभाव देखें →",
    qcPureHint: "निष्पक्ष जांच मोड: केवल इकाइयों और गुणवत्ता पर ध्यान दें।",
    qcGradeABadge: "ग्रेड A — पूरा श्रेय",
    qcGradeASub: "ऑर्डर के सभी गुणवत्ता मानकों पर खरा।",
    qcReworkBadge: "सुधार — ठीक कर दोबारा जांचें",
    qcReworkSub: "सुधार होने पर इसे ग्रेड A में शामिल करें।",
    qcRejectedBadge: (cap) => `अस्वीकृत — भत्ता सीमा: ${cap} इकाइयां`,
    qcRejectedSub: (cap) =>
      `मरम्मत योग्य नहीं; 5% बर्बादी भत्ता सीमा ${cap} इकाइयां है।`,
    qcUnitsFormulaTitle: "सदस्य इकाई जांच मिलान",
    qcUnitsFormulaLine: (inspected, assigned, uninspected, unit) =>
      `${assigned} ${unit} में से ${inspected} की जांच पूरी (${uninspected} बाकी)।`,
    profitProtectionTitle: "समूह लाभ सुरक्षा पट्टी",
    profitProtectionHealthy: "सामग्री नुकसान सुरक्षित सीमा के भीतर है।",
    profitProtectionAlert: "अस्वीकृत इकाइयों पर सामग्री नुकसान और 10% भत्ता लागू है।",
    projectedOrderProfit: "अनुमानित ऑर्डर लाभ",
    rejectedMaterialLoss: "अस्वीकृत सामग्री नुकसान",
    rejectedEffortStipend: "अस्वीकृत श्रम भत्ता",
    revisedGroupProfit: "संशोधित समूह लाभ",
    rejectionRateLabel: "अस्वीकृति दर",
    taskLabel: "कार्य",
    assignedQtyLabel: "आवंटित",
    pieceRateLabel: "प्रति इकाई दर",
    rejectionCapBadge: (cap) => `5% भत्ता सीमा: ${cap} इकाइयां`,
    gradeATitle: "ग्रेड A — स्वीकृत",
    gradeABadge: "100% भुगतान",
    gradeASub: "हर स्वीकृत इकाई पर पूरा पीस-रेट मिलता है।",
    reworkTitle: "ग्रेड B — सुधार (Rework)",
    reworkBadge: "₹0 रोका गया · ठीक होने पर 100%",
    reworkSub: "सुधार तक रोका गया; ठीक होते ही पूरा 100% ग्रेड A भुगतान मिलेगा।",
    rejectedTitle: "अस्वीकृत (खराब)",
    rejectedBadge: "10% श्रम भत्ता (सीमित)",
    rejectedSub: (cap, stipendRate) =>
      `अधिकतम ${cap} इकाइयों तक ₹${stipendRate}/इकाई भत्ता (अधिक बर्बादी रोकने के लिए)।`,
    capOverflowWarning: (cap, excess) =>
      `सीमा पूरी (अधिकतम ${cap}) — अतिरिक्त ${excess} इकाइयों पर ₹0.00 भत्ता मिलेगा।`,
    livePayoutFormulaTitle: "सदस्य भुगतान की लाइव गणना",
    gradeACalcLabel: "स्वीकृत (100% भुगतान)",
    reworkHeldCalcLabel: "सुधार रोका गया (अभी ₹0)",
    rejectedStipendCalcLabel: "अस्वीकृत 10% श्रम भत्ता",
    excessZeroNote: (excess) => `सीमा से अधिक ${excess} इकाइयां = ₹0.00`,
    totalPayableNowLabel: "अभी कुल देय राशि",
    remainingUninspected: (remaining, unit) =>
      `${remaining} ${unit} की जांच अभी बाकी है`,
    notesForMemberLabel: (memberName) => `${memberName} के लिए जांच टिप्पणी`,
    notesForMemberPlaceholder: (memberName) =>
      `${memberName} के लिए नोट लिखें (जैसे 3 इकाइयों की सिलाई मजबूत करें)...`,
    saveForMemberBtn: (memberName) => `${memberName} की जांच सहेजें`,
    sendReworkSmsToMemberBtn: (memberName) => `${memberName} को सुधार SMS भेजें`,
    memberSavedOnline: (memberName) =>
      `${memberName} की जांच सहेजी गई और भुगतान अपडेट हो गया!`,
    noNotesProvided: "सभी आवश्यक जांच बिना किसी दोष के पूरी हुईं।",
  },
  kn: {
    overallSummaryTab: "ಒಟ್ಟು ಸಾರಾಂಶ",
    emptyLinkedMembersTitle: "ಈ ಆರ್ಡರ್‌ಗೆ ಇನ್ನೂ ಸದಸ್ಯರನ್ನು ನಿಯೋಜಿಸಲಾಗಿಲ್ಲ",
    emptyLinkedMembersDesc:
      "ವೈಯಕ್ತಿಕ ಬ್ಯಾಚ್‌ಗಳನ್ನು ಪರಿಶೀಲಿಸುವ ಮೊದಲು ಕೆಲಸ ಹಂಚಿಕೆಯಲ್ಲಿ ಕಾರ್ಯಗಳನ್ನು ನಿಯೋಜಿಸಿ ಅಥವಾ ಸದಸ್ಯರು ಕೆಲಸ ದಾಖಲಿಸುವವರೆಗೆ ಕಾಯಿರಿ.",
    goToAllocationBtn: "ಕೆಲಸ ಹಂಚಿಕೆಗೆ ಹೋಗಿ",
    totalAssignedLabel: "ಒಟ್ಟು ನಿಯೋಜಿತ",
    gradeAAcceptedLabel: "ಅಂಗೀಕೃತ (ಗ್ರೇಡ್ A)",
    reworkHeldLabel: "ದುರಸ್ತಿ ಬೇಕು (ಗ್ರೇಡ್ B)",
    rejectedLabel: "ತಿರಸ್ಕೃತ",
    batchQualityPassLabel: "ಬ್ಯಾಚ್ ಗುಣಮಟ್ಟ ತೇರ್ಗಡೆ %",
    memberPayoutDueLabel: "ಒಟ್ಟು ಸದಸ್ಯರಿಗೆ ಬಾಕಿ ಪಾವತಿ",
    rollupTitle: "ಸದಸ್ಯ-ವಾರು ಪರಿಶೀಲನಾ ಪಟ್ಟಿ",
    rollupSubtitle:
      "ಗ್ರೇಡ್ A, ದುರಸ್ತಿ ಬೇಕು, ಅಥವಾ ತಿರಸ್ಕೃತ ಸಂಖ್ಯೆಗಳನ್ನು ನಮೂದಿಸಲು ಯಾವುದೇ ಸದಸ್ಯರ 'ಪರಿಶೀಲಿಸಿ' ಮೇಲೆ ಕ್ಲಿಕ್ ಮಾಡಿ.",
    qcRollupSubtitle:
      "ಪ್ರತಿ ಸದಸ್ಯರ ಬ್ಯಾಚ್ ಅನ್ನು ನಿಖರವಾಗಿ ಪರಿಶೀಲಿಸಿ. ಪಾವತಿ ಮತ್ತು ಲಾಭದ ವಿವರಗಳು ನಾಯಕಿಗೆ ಮಾತ್ರ ಸೀಮಿತವಾಗಿರುತ್ತವೆ.",
    memberCol: "ಸದಸ್ಯರು",
    taskCol: "ನಿಯೋಜಿತ ಕೌಶಲ್ಯ / ಕೆಲಸ",
    assignedCol: "ನಿಯೋಜಿತ ಪ್ರಮಾಣ",
    gradeACol: "ಗ್ರೇಡ್ A",
    reworkCol: "ದುರಸ್ತಿ ಬೇಕು",
    rejectedCol: "ತಿರಸ್ಕೃತ",
    statusCol: "ಸ್ಥಿತಿ",
    statusPassed: "ತೇರ್ಗಡೆ",
    statusNeedsRework: "ದುರಸ್ತಿ ಬೇಕು",
    statusPending: "ಬಾಕಿ ಇದೆ",
    payableNowCol: "ಈಗ ಪಾವತಿಸಬೇಕಾದ್ದು",
    actionCol: "ಪರಿಶೀಲಿಸಿ",
    inspectBtn: "ಪರಿಶೀಲಿಸಿ →",
    totalsRowLabel: "ಆರ್ಡರ್ ಒಟ್ಟು",
    viewPayoutMarginLink: "ಪಾವತಿ ಮತ್ತು ಲಾಭದ ಪರಿಣಾಮ ನೋಡಿ →",
    qcPureHint: "ನಿಷ್ಪಕ್ಷಪಾತ ಪರಿಶೀಲನಾ ಮೋಡ್: ಕೇವಲ ಘಟಕಗಳು ಮತ್ತು ಗುಣಮಟ್ಟದ ಪರಿಶೀಲನೆಗಳ ಮೇಲೆ ಮಾತ್ರ ಗಮನಹರಿಸಿ.",
    qcGradeABadge: "ಗ್ರೇಡ್ A — ಪೂರ್ಣ ಶ್ರೇಯ",
    qcGradeASub: "ಆರ್ಡರ್‌ನ ಎಲ್ಲಾ ಗುಣಮಟ್ಟದ ಮಾನದಂಡಗಳನ್ನು ಪೂರೈಸುತ್ತದೆ.",
    qcReworkBadge: "ದುರಸ್ತಿ ಬೇಕು — ಸರಿಪಡಿಸಿ ಮರು-ಪರಿಶೀಲಿಸಿ",
    qcReworkSub: "ದುರಸ್ತಿಗಾಗಿ ತಡೆಹಿಡಿಯಿರಿ ಮತ್ತು ಸರಿಪಡಿಸಿದ ನಂತರ ಗ್ರೇಡ್ A ಗೆ ಸೇರಿಸಿ.",
    qcRejectedBadge: (cap) => `ತಿರಸ್ಕೃತ — ಭತ್ಯೆ ಮಿತಿ: ${cap} ಪೀಸ್`,
    qcRejectedSub: (cap) =>
      `ದುರಸ್ತಿಗೆ ಮೀರಿ ಹಾನಿಯಾಗಿದೆ; 5% ವ್ಯರ್ಥ ಭತ್ಯೆ ಮಿತಿ ${cap} ಪೀಸ್ ಆಗಿದೆ.`,
    qcUnitsFormulaTitle: "ಸದಸ್ಯರ ಘಟಕ ಪರಿಶೀಲನಾ ಹೊಂದಾಣಿಕೆ",
    qcUnitsFormulaLine: (inspected, assigned, uninspected, unit) =>
      `${assigned} ${unit} ರಲ್ಲಿ ${inspected} ಪರಿಶೀಲಿಸಲಾಗಿದೆ (${uninspected} ಬಾಕಿ ಇವೆ).`,
    profitProtectionTitle: "ಗುಂಪು ಲಾಭ ರಕ್ಷಣಾ ಪಟ್ಟಿ",
    profitProtectionHealthy: "ಕಚ್ಚಾ ಸಾಮಗ್ರಿ ವ್ಯರ್ಥವು ಸುರಕ್ಷಿತ ಮಿತಿಯಲ್ಲಿದೆ.",
    profitProtectionAlert: "ತಿರಸ್ಕೃತ ಘಟಕಗಳ ಮೇಲೆ ಕಚ್ಚಾ ಸಾಮಗ್ರಿ ಮತ್ತು ಭತ್ಯೆ ಕಡಿತ ಅನ್ವಯವಾಗಿದೆ.",
    projectedOrderProfit: "ನಿರೀಕ್ಷಿತ ಆರ್ಡರ್ ಲಾಭ",
    rejectedMaterialLoss: "ತಿರಸ್ಕೃತ ಸಾಮಗ್ರಿ ನಷ್ಟ",
    rejectedEffortStipend: "ತಿರಸ್ಕೃತ ಶ್ರಮ ಭತ್ಯೆ",
    revisedGroupProfit: "ಪರಿಷ್ಕೃತ ಗುಂಪು ಲಾಭ",
    rejectionRateLabel: "ತಿರಸ್ಕರಣೆ ದರ",
    taskLabel: "ಕೆಲಸ",
    assignedQtyLabel: "ನಿಯೋಜಿತ",
    pieceRateLabel: "ಪ್ರತಿ ವಸ್ತುವಿನ ದರ",
    rejectionCapBadge: (cap) => `5% ಭತ್ಯೆ ಮಿತಿ: ${cap} ಘಟಕಗಳು`,
    gradeATitle: "ಗ್ರೇಡ್ A — ಅಂಗೀಕೃತ",
    gradeABadge: "100% ಪಾವತಿ",
    gradeASub: "ಅಂಗೀಕೃತ ಪ್ರತಿ ಘಟಕಕ್ಕೆ ಪೂರ್ಣ ದರ ಪಡೆಯಿರಿ.",
    reworkTitle: "ಗ್ರೇಡ್ B — ದುರಸ್ತಿ ಬೇಕು",
    reworkBadge: "₹0 ತಡೆಹಿಡಿಯಲಾಗಿದೆ · ಸರಿಪಡಿಸಿದ ನಂತರ 100%",
    reworkSub: "ದುರಸ್ತಿ ಆಗುವವರೆಗೆ ತಡೆಹಿಡಿಯಲಾಗುತ್ತದೆ. ಸರಿಪಡಿಸಿದ ನಂತರ 100% ಗ್ರೇಡ್ A ಪಾವತಿಗೆ ಸೇರುತ್ತದೆ.",
    rejectedTitle: "ತಿರಸ್ಕೃತ (ಹಾನಿಗೊಳಗಾದ)",
    rejectedBadge: "10% ಶ್ರಮ ಭತ್ಯೆ (ಮಿತಿಗೊಳಪಡಿಸಲಾಗಿದೆ)",
    rejectedSub: (cap, stipendRate) =>
      `ಗರಿಷ್ಠ ${cap} ಘಟಕಗಳವರೆಗೆ ₹${stipendRate}/ಘಟಕ ಭತ್ಯೆ (ಹೆಚ್ಚಿನ ವ್ಯರ್ಥವನ್ನು ತಡೆಯಲು).`,
    capOverflowWarning: (cap, excess) =>
      `ಮಿತಿ ತಲುಪಿದೆ (ಗರಿಷ್ಠ ${cap}) — ಹೆಚ್ಚುವರಿ ${excess} ಘಟಕಗಳಿಗೆ ₹0.00 ಭತ್ಯೆ ಸಿಗುತ್ತದೆ.`,
    livePayoutFormulaTitle: "ನೇರ ಸದಸ್ಯ ಪಾವತಿ ಲೆಕ್ಕಾಚಾರ",
    gradeACalcLabel: "ಅಂಗೀಕೃತ (100% ಪಾವತಿ)",
    reworkHeldCalcLabel: "ದುರಸ್ತಿ ತಡೆಹಿಡಿಯಲಾಗಿದೆ (ಈಗ 0%)",
    rejectedStipendCalcLabel: "ತಿರಸ್ಕೃತ 10% ಶ್ರಮ ಭತ್ಯೆ",
    excessZeroNote: (excess) => `ಮಿತಿಗಿಂತ ಹೆಚ್ಚುವರಿ ${excess} = ₹0.00`,
    totalPayableNowLabel: "ಈಗ ಒಟ್ಟು ಪಾವತಿಸಬೇಕಾದ ಮೊತ್ತ",
    remainingUninspected: (remaining, unit) =>
      `ಇನ್ನೂ ${remaining} ${unit} ಪರಿಶೀಲನೆಯಾಗಿಲ್ಲ`,
    notesForMemberLabel: (memberName) => `${memberName} ಅವರಿಗಾಗಿ ಪರಿಶೀಲನಾ ಟಿಪ್ಪಣಿ`,
    notesForMemberPlaceholder: (memberName) =>
      `${memberName} ಅವರಿಗಾಗಿ ಟಿಪ್ಪಣಿ (ಉದಾ., ರವಾನೆಗೆ ಮುನ್ನ 3 ಘಟಕಗಳ ಹ್ಯಾಂಡಲ್ ಬಲಪಡಿಸಬೇಕು)...`,
    saveForMemberBtn: (memberName) => `${memberName} ಅವರ ಪರಿಶೀಲನೆ ಉಳಿಸಿ`,
    sendReworkSmsToMemberBtn: (memberName) => `${memberName} ಅವರಿಗೆ ದುರಸ್ತಿ SMS ಕಳುಹಿಸಿ`,
    memberSavedOnline: (memberName) =>
      `${memberName} ಅವರ ಪರಿಶೀಲನೆ ಉಳಿಸಿ ಪಾವತಿ ಸಿಂಕ್ ಮಾಡಲಾಗಿದೆ!`,
    noNotesProvided: "ಯಾವುದೇ ದೋಷಗಳಿಲ್ಲದೆ ಪರಿಶೀಲನಾ ಪಟ್ಟಿ ಸ್ವಚ್ಛವಾಗಿ ತೇರ್ಗಡೆಯಾಗಿದೆ.",
  },
};

export function buildQualityOverallReadAloud(
  data: OrderMemberQualityResponse,
  locale: Locale
): string {
  const s = data.overall_summary;
  const passPct = s.batch_quality_pass_pct ?? (s.total_assigned > 0 ? ((s.total_grade_a / s.total_assigned) * 100).toFixed(1) : "0.0");
  const rejPct = s.rejection_rate_percent ?? s.rejection_rate_pct ?? "0.0";
  const gateText = data.quality_passed
    ? locale === "mr"
      ? "गुणवत्ता तपासणी पूर्णपणे पास झाली आहे."
      : locale === "hi"
      ? "गुणवत्ता जांच पूरी तरह पास हो गई है।"
      : locale === "kn"
      ? "ಬ್ಯಾಚ್ ಗುಣಮಟ್ಟ ಪರಿಶೀಲನೆ ತೇರ್ಗಡೆಯಾಗಿದೆ."
      : "Batch quality inspection has passed."
    : locale === "mr"
    ? "तपासणी प्रलंबित किंवा दुरुस्ती आवश्यक आहे."
    : locale === "hi"
    ? "जांच लंबित है या सुधार आवश्यक है।"
    : locale === "kn"
    ? "ಪರಿಶೀಲನೆ ಇನ್ನೂ ಬಾಕಿ ಇದೆ ಅಥವಾ ದುರಸ್ತಿ ಅಗತ್ಯವಿದೆ."
    : "Inspection is still pending or requires rework.";

  if (locale === "mr") {
    return `${data.order_title} साठी गुणवत्ता सारांश. एकूण नेमलेले ${s.total_assigned} ${data.unit} पैकी ${s.total_grade_a} ग्रेड A मंजूर, ${s.total_rework} दुरुस्तीसाठी आणि ${s.total_rejected} नाकारलेले आहेत. गुणवत्ता पास प्रमाण ${passPct} टक्के आणि नाकारण्याचे प्रमाण ${rejPct} टक्के आहे. ${gateText}`;
  }
  if (locale === "hi") {
    return `${data.order_title} का गुणवत्ता सारांश। कुल आवंटित ${s.total_assigned} ${data.unit} में से ${s.total_grade_a} ग्रेड A स्वीकृत, ${s.total_rework} सुधार में और ${s.total_rejected} अस्वीकृत हैं। बैच पास दर ${passPct} प्रतिशत और अस्वीकृति दर ${rejPct} प्रतिशत है। ${gateText}`;
  }
  if (locale === "kn") {
    return `${data.order_title} ಗಾಗಿ ಗುಣಮಟ್ಟದ ಸಾರಾಂಶ. ನಿಯೋಜಿತ ${s.total_assigned} ${data.unit} ರಲ್ಲಿ, ${s.total_grade_a} ಗ್ರೇಡ್ A ಅಂಗೀಕರಿಸಲಾಗಿದೆ, ${s.total_rework} ದುರಸ್ತಿಗೆ ಗುರುತಿಸಲಾಗಿದೆ ಮತ್ತು ${s.total_rejected} ತಿರಸ್ಕರಿಸಲಾಗಿದೆ. ಬ್ಯಾಚ್ ಗುಣಮಟ್ಟ ತೇರ್ಗಡೆ ${passPct} ಶೇಕಡಾ ಮತ್ತು ತಿರಸ್ಕರಣೆ ದರ ${rejPct} ಶೇಕಡಾ ಆಗಿದೆ. ${gateText}`;
  }
  return `Quality summary for ${data.order_title}. Out of ${s.total_assigned} assigned ${data.unit}, ${s.total_grade_a} are Grade A accepted, ${s.total_rework} are marked for rework, and ${s.total_rejected} are rejected. Batch quality pass is ${passPct} percent and rejection rate is ${rejPct} percent. ${gateText}`;
}

export function buildQualityMemberReadAloud(
  member: MemberQualityInspectionItem,
  unit: string,
  locale: Locale
): string {
  const p = member.payout;
  if (locale === "mr") {
    return `${member.member_name}, काम ${member.task_name}. नेमलेले ${p.assigned_qty} ${unit} पैकी ${p.grade_a_qty} ग्रेड A मंजूर, ${p.rework_qty} दुरुस्तीसाठी आणि ${p.rejected_qty} नाकारलेले आहेत (कमाल मर्यादा ${p.rejection_allowance_cap} नग).${
      member.notes ? ` तपासणी टीप: ${member.notes}` : ""
    }`;
  }
  if (locale === "hi") {
    return `${member.member_name}, कार्य ${member.task_name}। आवंटित ${p.assigned_qty} ${unit} में से ${p.grade_a_qty} ग्रेड A स्वीकृत, ${p.rework_qty} सुधार के लिए और ${p.rejected_qty} अस्वीकृत हैं (भत्ता सीमा ${p.rejection_allowance_cap} इकाइयां)।${
      member.notes ? ` जांच टिप्पणी: ${member.notes}` : ""
    }`;
  }
  if (locale === "kn") {
    return `${member.member_name}, ಕೆಲಸ ${member.task_name}. ನಿಯೋಜಿತ ${p.assigned_qty} ${unit} ರಲ್ಲಿ, ${p.grade_a_qty} ಗ್ರೇಡ್ A ಅಂಗೀಕರಿಸಲಾಗಿದೆ, ${p.rework_qty} ದುರಸ್ತಿಗೆ ಗುರುತಿಸಲಾಗಿದೆ ಮತ್ತು ${p.rejected_qty} ತಿರಸ್ಕರಿಸಲಾಗಿದೆ, ಭತ್ಯೆ ಮಿತಿ ${p.rejection_allowance_cap} ಘಟಕಗಳು.${
      member.notes ? ` ಪರಿಶೀಲನಾ ಟಿಪ್ಪಣಿ: ${member.notes}` : ""
    }`;
  }
  return `${member.member_name}, task ${member.task_name}. Out of ${p.assigned_qty} assigned ${unit}, ${p.grade_a_qty} are Grade A accepted, ${p.rework_qty} are marked for rework, and ${p.rejected_qty} are rejected, with allowance cap ${p.rejection_allowance_cap} units.${
    member.notes ? ` Inspection note: ${member.notes}` : ""
  }`;
}

export type PilotVerdict = "grade_a" | "grade_b" | "rejected";

export type MemberTwoStepStatus =
  | "pending_pilot"
  | "pilot_approved_pending_final"
  | "inspection_complete"
  | "rework_needed";

export interface StoredPilotCheckRecord {
  orderId: string;
  memberId: string;
  verdict: PilotVerdict;
  sampleSize: number;
  checklistResults: QualityCheck[];
  notes: string;
  inspectorName: string;
  updatedAt: string;
}

export const QUALITY_PILOT_STORAGE_KEY = "unnati_quality_pilot_checks_v1";

const memoryPilotCheckStore: Record<string, StoredPilotCheckRecord> = {};

function pilotStorageKey(orderId: string, memberId: string): string {
  return `${orderId}::${memberId}`;
}

export function readPilotCheckStore(): Record<string, StoredPilotCheckRecord> {
  if (typeof window === "undefined" || !window.localStorage) {
    return { ...memoryPilotCheckStore };
  }
  try {
    const raw = window.localStorage.getItem(QUALITY_PILOT_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    return parsed as Record<string, StoredPilotCheckRecord>;
  } catch {
    return { ...memoryPilotCheckStore };
  }
}

export function getPilotCheckRecord(
  orderId: string,
  memberId: string
): StoredPilotCheckRecord | undefined {
  const store = readPilotCheckStore();
  return store[pilotStorageKey(orderId, memberId)];
}

export function savePilotCheckRecord(
  record: Omit<StoredPilotCheckRecord, "updatedAt"> & { updatedAt?: string }
): StoredPilotCheckRecord {
  const nextRecord: StoredPilotCheckRecord = {
    ...record,
    checklistResults: record.checklistResults.map((c) => ({ ...c })),
    updatedAt: record.updatedAt ?? new Date().toISOString(),
  };
  const key = pilotStorageKey(record.orderId, record.memberId);
  memoryPilotCheckStore[key] = nextRecord;
  if (typeof window !== "undefined" && window.localStorage) {
    try {
      const store = readPilotCheckStore();
      store[key] = nextRecord;
      window.localStorage.setItem(QUALITY_PILOT_STORAGE_KEY, JSON.stringify(store));
    } catch {
      // Ignore storage errors
    }
  }
  return nextRecord;
}

export function clearPilotCheckStore(): void {
  for (const k of Object.keys(memoryPilotCheckStore)) {
    delete memoryPilotCheckStore[k];
  }
  if (typeof window !== "undefined" && window.localStorage) {
    try {
      window.localStorage.removeItem(QUALITY_PILOT_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }
}

export function pilotVerdictFromMemberItem(
  item?: Pick<
    MemberQualityInspectionItem,
    "grade_a_qty" | "rework_qty" | "rejected_qty" | "checklist_results" | "stage" | "updated_at"
  > | null
): PilotVerdict | null {
  if (!item) return null;
  const hasCounts =
    item.grade_a_qty > 0 || item.rework_qty > 0 || item.rejected_qty > 0;
  if (!hasCounts && !item.updated_at) return null;
  if (item.rework_qty > 0) return "grade_b";
  if (item.rejected_qty > 0 && item.grade_a_qty === 0) return "rejected";
  if (item.grade_a_qty > 0) return "grade_a";
  return null;
}

export function resolveMemberTwoStepStatus(params: {
  assignedQty: number;
  gradeAQty: number;
  reworkQty: number;
  rejectedQty: number;
  pilotVerdict?: PilotVerdict | null;
  checklistResults?: QualityCheck[];
}): MemberTwoStepStatus {
  const assigned = Math.max(0, Math.round(params.assignedQty));
  const gradeA = Math.max(0, Math.round(params.gradeAQty));
  const rework = Math.max(0, Math.round(params.reworkQty));
  const rejected = Math.max(0, Math.round(params.rejectedQty));
  const inspected = gradeA + rework + rejected;
  const uninspected = Math.max(0, assigned - inspected);
  const pilotVerdict = params.pilotVerdict ?? null;

  if (rework > 0 || pilotVerdict === "grade_b" || pilotVerdict === "rejected") {
    return "rework_needed";
  }

  if (rejected > 0 && uninspected === 0 && gradeA + rejected <= assigned) {
    if (gradeA === 0) return "rework_needed";
  }

  const requiredFailed = (params.checklistResults ?? []).some(
    (c) => c.required && c.passed === false
  );
  if (requiredFailed) {
    return "rework_needed";
  }

  if (assigned > 0 && uninspected === 0 && gradeA > 0) {
    return "inspection_complete";
  }

  if (pilotVerdict === "grade_a" || (inspected > 0 && uninspected > 0 && gradeA > 0)) {
    return "pilot_approved_pending_final";
  }

  return "pending_pilot";
}

export function buildTwoStepQualityMemberReadAloud(params: {
  memberName: string;
  taskName: string;
  assignedQty: number;
  pilotVerdict: PilotVerdict | null;
  gradeAQty: number;
  reworkQty: number;
  rejectedQty: number;
  unitLabel: string;
  notes?: string;
  locale: Locale;
}): string {
  const {
    memberName,
    taskName,
    assignedQty,
    pilotVerdict,
    gradeAQty,
    reworkQty,
    rejectedQty,
    unitLabel,
    notes,
    locale,
  } = params;
  const pilotLabel =
    locale === "mr"
      ? pilotVerdict === "grade_a"
        ? "ग्रेड A मंजूर"
        : pilotVerdict === "grade_b"
        ? "ग्रेड B दुरुस्ती"
        : pilotVerdict === "rejected"
        ? "नाकारलेले"
        : "प्रलंबित"
      : locale === "hi"
      ? pilotVerdict === "grade_a"
        ? "ग्रेड A स्वीकृत"
        : pilotVerdict === "grade_b"
        ? "ग्रेड B सुधार"
        : pilotVerdict === "rejected"
        ? "अस्वीकृत"
        : "लंबित"
      : locale === "kn"
      ? pilotVerdict === "grade_a"
        ? "ಗ್ರೇಡ್ A ಅನುಮೋದಿತ"
        : pilotVerdict === "grade_b"
        ? "ಗ್ರೇಡ್ B ದುರಸ್ತಿ"
        : pilotVerdict === "rejected"
        ? "ತಿರಸ್ಕೃತ"
        : "ಬಾಕಿ ಇದೆ"
      : pilotVerdict === "grade_a"
      ? "Grade A Approved"
      : pilotVerdict === "grade_b"
      ? "Grade B Needs Rework"
      : pilotVerdict === "rejected"
      ? "Rejected"
      : "Pending";

  if (locale === "mr") {
    return `${memberName}, काम ${taskName}. पायलट तपासणी: ${pilotLabel}. अंतिम बॅच ${assignedQty} ${unitLabel} पैकी ${gradeAQty} ग्रेड A मंजूर, ${reworkQty} दुरुस्ती आणि ${rejectedQty} नाकारलेले आहेत.${
      notes?.trim() ? ` टीप: ${notes.trim()}` : ""
    }`;
  }
  if (locale === "hi") {
    return `${memberName}, कार्य ${taskName}। पायलट जांच: ${pilotLabel}। अंतिम बैच ${assignedQty} ${unitLabel} में से ${gradeAQty} ग्रेड A स्वीकृत, ${reworkQty} सुधार और ${rejectedQty} अस्वीकृत हैं।${
      notes?.trim() ? ` टिप्पणी: ${notes.trim()}` : ""
    }`;
  }
  if (locale === "kn") {
    return `${memberName}, ಕೆಲಸ ${taskName}. ಪೈಲಟ್ ಪರಿಶೀಲನೆ: ${pilotLabel}. ಅಂತಿಮ ಬ್ಯಾಚ್ ${assignedQty} ${unitLabel} ರಲ್ಲಿ ${gradeAQty} ಗ್ರೇಡ್ A ಅಂಗೀಕೃತ, ${reworkQty} ದುರಸ್ತಿ ಮತ್ತು ${rejectedQty} ತಿರಸ್ಕೃತ.${
      notes?.trim() ? ` ಟಿಪ್ಪಣಿ: ${notes.trim()}` : ""
    }`;
  }
  return `${memberName}, task ${taskName}. First-5 pilot check: ${pilotLabel}. Final batch out of ${assignedQty} ${unitLabel}: ${gradeAQty} Grade A accepted, ${reworkQty} Grade B rework, and ${rejectedQty} rejected.${
    notes?.trim() ? ` Note: ${notes.trim()}` : ""
  }`;
}
