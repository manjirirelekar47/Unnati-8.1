import type { Locale } from "./i18n";
import type { Order, QualityCheck } from "../types/api";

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
    },
  },
  {
    id: "label_missing",
    defaultSeverity: "minor",
    labels: {
      en: "Missing / Blurred Label",
      mr: "लेबल गहाळ / अस्पष्ट",
      hi: "लेबल गायब / धुंधला",
    },
  },
  {
    id: "stitch_defect",
    defaultSeverity: "major",
    labels: {
      en: "Uneven Seam / Stitch",
      mr: "शिलाई सैल / वाकडी",
      hi: "सिलाई ढीली / टेढ़ी",
    },
  },
  {
    id: "weight_mismatch",
    defaultSeverity: "critical",
    labels: {
      en: "Net Weight Shortfall",
      mr: "वजन कमी आहे",
      hi: "वजन कम है",
    },
  },
  {
    id: "surface_crack",
    defaultSeverity: "major",
    labels: {
      en: "Surface Chip / Crack",
      mr: "तडा / पृष्ठभाग खराब",
      hi: "दरार / सतह खराब",
    },
  },
  {
    id: "packaging_damage",
    defaultSeverity: "minor",
    labels: {
      en: "Outer Packing Tear",
      mr: "पॅकिंग फाटलेले",
      hi: "बाहरी पैकिंग फटी",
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
        : `Inspected units (${reconciliation.inspected}) exceed batch quantity by ${excess} units.`
    );
  }

  if (reconciliation.remaining > 0) {
    blockReasons.push(
      locale === "mr"
        ? `अजून ${reconciliation.remaining} नगांची तपासणी बाकी आहे.`
        : locale === "hi"
        ? `अभी ${reconciliation.remaining} इकाइयों की जांच बाकी है।`
        : `${reconciliation.remaining} units still pending inspection before dispatch.`
    );
  }

  if (reconciliation.rework > 0) {
    blockReasons.push(
      locale === "mr"
        ? `${reconciliation.rework} नग दुरुस्तीसाठी (Rework) आहेत — दुरुस्तीनंतर पुन्हा तपासणी आवश्यक आहे.`
        : locale === "hi"
        ? `${reconciliation.rework} इकाइयां सुधार (Rework) में हैं — दोबारा जांच जरूरी है।`
        : `${reconciliation.rework} units marked for rework — rework units never count toward payout until fixed.`
    );
  }

  if (reconciliation.rejected > 0) {
    blockReasons.push(
      locale === "mr"
        ? `${reconciliation.rejected} नग नाकारले आहेत; पूर्ण ऑर्डर संख्या पूर्ण करण्यासाठी पर्यायी नग हवेत.`
        : locale === "hi"
        ? `${reconciliation.rejected} इकाइयां अस्वीकृत हैं; पूर्ण ऑर्डर मात्रा पूरी होनी चाहिए।`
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

  const verdict = evaluation.dispatchReady
    ? "Inspection passed. Dispatch readiness and Payout Stage 2 are unlocked."
    : `Dispatch and payout release are blocked. ${evaluation.blockReasons[0] ?? ""}`;
  return `Order ${orderTitle}: Out of ${batchQuantity} ${unitLabel}, ${accepted} accepted, ${rework} marked for rework, and ${rejected} rejected. ${verdict}`;
}

const SEEDED_CHECKLIST_TRANSLATIONS: Record<
  string,
  Record<"mr" | "hi", string>
> = {
  "size & measurements match order sheet": {
    mr: "आकार आणि मोजमाप ऑर्डर पत्रकानुसार अचूक आहेत",
    hi: "आकार और माप ऑर्डर शीट के अनुसार सटीक हैं",
  },
  "clean seams and pressed finish": {
    mr: "स्वच्छ शिलाई आणि नीटनेटके फिनिशिंग पूर्ण",
    hi: "साफ सिलाई और प्रेस की हुई फिनिश पूरी",
  },
  "folded and labelled per bundle": {
    mr: "प्रत्येक बंडलची घडी व लेबलिंग पूर्ण",
    hi: "हर बंडल की तह और लेबलिंग पूरी",
  },
  "airtight seal and tamper check passed": {
    mr: "हवाबंद सील आणि सुरक्षा तपासणी पास",
    hi: "एयरटाइट सील और सुरक्षा जांच पास",
  },
  "net weight matches label": {
    mr: "निव्वळ वजन लेबलप्रमाणे अचूक आहे",
    hi: "शुद्ध वजन लेबल के अनुसार सही है",
  },
  "batch & best-before date stamped clearly": {
    mr: "बॅच आणि अंतिम वापर तारीख स्पष्ट छापलेली आहे",
    hi: "बैच और उपयोग अवधि तारीख स्पष्ट छपी है",
  },
  "surface finish even and crack-free": {
    mr: "पृष्ठभाग गुळगुळीत व तडे नसलेला आहे",
    hi: "सतह चिकनी और दरार-रहित है",
  },
  "protective wrapping ready for transit": {
    mr: "वाहतुकीसाठी संरक्षक पॅकिंग तयार आहे",
    hi: "परिवहन के लिए सुरक्षित पैकिंग तैयार है",
  },
  "handle load & reinforced seam check": {
    mr: "हँडलची ताकद आणि मजबूत शिलाई तपासणी",
    hi: "हैंडल क्षमता और मजबूत सिलाई जांच",
  },
  "dimensions and dye consistency verified": {
    mr: "माप आणि रंगाची एकसारखपणा तपासली",
    hi: "आकार और रंग की एकरूपता सत्यापित",
  },
  "airtight jar seal and zero oil leakage": {
    mr: "हवाबंद बरणी सील आणि तेल गळती शून्य",
    hi: "एयरटाइट जार सील और शून्य तेल रिसाव",
  },
  "net weight 500g and batch date label verified": {
    mr: "५०० ग्रॅम वजन आणि बॅच तारीख लेबल तपासले",
    hi: "500 ग्राम शुद्ध वजन और बैच तारीख लेबल जांच",
  },
  "kiln surface even and crack-free": {
    mr: "भट्टीतील पृष्ठभाग एकसमान आणि तडे-रहित",
    hi: "भट्टी की सतह समतल और दरार-रहित",
  },
  "protective paper-pulp sleeve wrapped": {
    mr: "संरक्षक कागदी पल्प आवरण लावले आहे",
    hi: "सुरक्षात्मक पेपर-पल्प आवरण लपेटा गया",
  },
  "moisture-proof pouch heat seal intact": {
    mr: "ओलावा-प्रतिरोधक पाऊच हीट सील अबाधित आहे",
    hi: "नमी-रोधी पाउच हीट सील सुरक्षित है",
  },
  "visual quality & quantity count verified": {
    mr: "दिसणारी गुणवत्ता आणि नग संख्या तपासली",
    hi: "दृश्य गुणवत्ता और गिनती सत्यापित",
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
    return "e.g. 6 jars have smudged batch date stickers or loose lids; re-seal and recheck.";
  }

  return QUALITY_COPY[locale].notesPlaceholder;
}
