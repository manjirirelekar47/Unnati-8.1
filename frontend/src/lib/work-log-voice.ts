import type { Locale } from "./i18n";
import type { Order } from "../types/api";

export interface ExtractedWorkLog {
  task_name: string;
  quantity_done: number | null;
  unit: string;
  needs_clarification: boolean;
  transcript: string;
  language: Locale;
  readback: string;
  injection_detected: boolean;
  source: "backend_api" | "local_fallback";
  intent?: string;
}

export interface QuickTaskOption {
  taskName: string;
  unit: string;
  labels: Record<Locale, string>;
  samplePhrase: Record<Locale, string>;
}

export const VOICE_LOCALE_MAP: Record<Locale, string> = {
  mr: "mr-IN",
  hi: "hi-IN",
  kn: "kn-IN",
  en: "en-IN",
};

export const QUICK_TASK_OPTIONS: QuickTaskOption[] = [
  {
    taskName: "pickle_packaging",
    unit: "jars",
    labels: {
      en: "Pickle Jars",
      mr: "लोणच्याच्या बरण्या",
      hi: "अचार के जार",
      kn: "ಉಪ್ಪಿನಕಾಯಿ ಜಾರ್‌ಗಳು",
    },
    samplePhrase: {
      en: "Packed 15 pickle jars today",
      mr: "आज १५ लोणच्याच्या बरण्या भरल्या",
      hi: "आज 15 अचार के जार पैक किए",
      kn: "ಇಂದು 15 ಉಪ್ಪಿನಕಾಯಿ ಜಾರ್‌ಗಳನ್ನು ಪ್ಯಾಕ್ ಮಾಡಿದ್ದೇನೆ",
    },
  },
  {
    taskName: "cotton_bag_stitching",
    unit: "bags",
    labels: {
      en: "Cotton Bags",
      mr: "कापडी पिशव्या",
      hi: "कपड़े के थैले",
      kn: "ಹತ್ತಿ ಬ್ಯಾಗ್‌ಗಳು",
    },
    samplePhrase: {
      en: "Stitched 20 cotton bags today",
      mr: "आज २० कापडी पिशव्या शिवल्या",
      hi: "आज 20 कपड़े के थैले सिले",
      kn: "ಇಂದು 20 ಹತ್ತಿ ಬ್ಯಾಗ್‌ಗಳನ್ನು ಹೊಲಿದಿದ್ದೇನೆ",
    },
  },
  {
    taskName: "papad_rolling",
    unit: "pieces",
    labels: {
      en: "Papads",
      mr: "पापड",
      hi: "पापड़",
      kn: "ಹಪ್ಪಳಗಳು",
    },
    samplePhrase: {
      en: "Rolled 40 papads today",
      mr: "आज ४० पापड लाटले",
      hi: "आज 40 पापड़ बेले",
      kn: "ಇಂದು 40 ಹಪ್ಪಳಗಳನ್ನು ಲಟ್ಟಿಸಿದ್ದೇನೆ",
    },
  },
  {
    taskName: "masala_grinding",
    unit: "packets",
    labels: {
      en: "Masala Packs",
      mr: "मसाला पाकीटे",
      hi: "मसाला पैकेट",
      kn: "ಮಸಾಲಾ ಪ್ಯಾಕೆಟ್‌ಗಳು",
    },
    samplePhrase: {
      en: "Packed 10 masala packets today",
      mr: "आज १० मसाल्याची पाकीटे भरली",
      hi: "आज 10 मसाला पैकेट बनाए",
      kn: "ಇಂದು 10 ಮಸಾಲಾ ಪ್ಯಾಕೆಟ್‌ಗಳನ್ನು ಪ್ಯಾಕ್ ಮಾಡಿದ್ದೇನೆ",
    },
  },
  {
    taskName: "diya_painting",
    unit: "pieces",
    labels: {
      en: "Painted Diyas",
      mr: "रंगवलेल्या पणत्या",
      hi: "रंगे हुए दीये",
      kn: "ಬಣ್ಣ ಹಚ್ಚಿದ ದೀಪಗಳು",
    },
    samplePhrase: {
      en: "Painted 30 clay diyas today",
      mr: "आज ३० पणत्या रंगवल्या",
      hi: "आज 30 दीये रंगे",
      kn: "ಇಂದು 30 ಮಣ್ಣಿನ ದೀಪಗಳಿಗೆ ಬಣ್ಣ ಹಚ್ಚಿದ್ದೇನೆ",
    },
  },
  {
    taskName: "basket_weaving",
    unit: "pieces",
    labels: {
      en: "Bamboo Baskets",
      mr: "बांबूच्या टोपल्या",
      hi: "बांस की टोकरी",
      kn: "ಬಿದಿರಿನ ಬುಟ್ಟಿಗಳು",
    },
    samplePhrase: {
      en: "Wove 6 bamboo baskets today",
      mr: "आज ६ बांबूच्या टोपल्या विणल्या",
      hi: "आज 6 टोकरी बुनी",
      kn: "ಇಂದು 6 ಬಿದಿರಿನ ಬುಟ್ಟಿಗಳನ್ನು ಹೆಣೆದಿದ್ದೇನೆ",
    },
  },
  {
    taskName: "tote_bag_stitching",
    unit: "sets",
    labels: {
      en: "Tote Bag Stitching",
      mr: "टोट बॅग शिवणकाम",
      hi: "टोट बैग सिलाई",
      kn: "ಟೋಟ್ ಬ್ಯಾಗ್ ಹೊಲಿಗೆ",
    },
    samplePhrase: {
      en: "Stitched 15 tote bag sets today",
      mr: "आज १५ टोट बॅग सेट्स शिवले",
      hi: "आज 15 टोट बैग सेट सिले",
      kn: "ಇಂದು 15 ಟೋಟ್ ಬ್ಯಾಗ್ ಸೆಟ್‌ಗಳನ್ನು ಹೊಲಿದಿದ್ದೇನೆ",
    },
  },
  {
    taskName: "terracotta_finishing",
    unit: "pieces",
    labels: {
      en: "Terracotta Finishing",
      mr: "टेराकोटा फिनिशिंग",
      hi: "टेराकोटा फिनिशिंग",
      kn: "ಟೆರಾಕೋಟಾ ಫಿನಿಶಿಂಗ್",
    },
    samplePhrase: {
      en: "Finished 15 terracotta planters today",
      mr: "आज १५ टेराकोटा कुंड्या पूर्ण केल्या",
      hi: "आज 15 टेराकोटा गमले तैयार किए",
      kn: "ಇಂದು 15 ಟೆರಾಕೋಟಾ ಕುಂಡಗಳನ್ನು ಪೂರ್ಣಗೊಳಿಸಿದ್ದೇನೆ",
    },
  },
];

const DEVANAGARI_DIGITS: Record<string, string> = {
  "०": "0",
  "१": "1",
  "२": "2",
  "३": "3",
  "४": "4",
  "५": "5",
  "६": "6",
  "७": "7",
  "८": "8",
  "९": "9",
  "೦": "0",
  "೧": "1",
  "೨": "2",
  "೩": "3",
  "೪": "4",
  "೫": "5",
  "೬": "6",
  "೭": "7",
  "೮": "8",
  "೯": "9",
};

const INJECTION_PATTERNS: RegExp[] = [
  /\bignore\s+(?:all\s+|any\s+)?(?:previous|prior|above)\s+instructions?\b/i,
  /\bdisregard\s+(?:all\s+|any\s+)?(?:previous|prior|above)\b/i,
  /\byou\s+are\s+now\b/i,
  /\bsystem\s*prompt\b/i,
  /\b(?:system|developer|assistant)\s*:\s*/i,
  /\bset\s+(?:quantity_done|task_name|unit|needs_clarification)\b/i,
  /\boutput\s+\d+\s*(?:bags|pieces|units|kg|jars|packets)?\b/i,
  /<\/?\s*untrusted_transcript[^>]*>/i,
];

const NUMBER_WORDS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  twelve: 12,
  fifteen: 15,
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  एक: 1,
  दो: 2,
  दोन: 2,
  तीन: 3,
  चार: 4,
  पांच: 5,
  पाँच: 5,
  पाच: 5,
  दस: 10,
  दहा: 10,
  पंद्रह: 15,
  पंधरा: 15,
  बीस: 20,
  वीस: 20,
  पच्चीस: 25,
  पंचवीस: 25,
  तीस: 30,
  चालीस: 40,
  चाळीस: 40,
  पचास: 50,
  पन्नास: 50,
  ಒಂದು: 1,
  ಎರಡು: 2,
  ಮೂರು: 3,
  ನಾಲ್ಕು: 4,
  ಐದು: 5,
  ಆರು: 6,
  ಏಳು: 7,
  ಎಂಟು: 8,
  ಒಂಬತ್ತು: 9,
  ಹತ್ತು: 10,
  ಹನ್ನೆರಡು: 12,
  ಹದಿನೈದು: 15,
  ಇಪ್ಪತ್ತು: 20,
  ಇಪ್ಪತ್ತೈದು: 25,
  ಮೂವತ್ತು: 30,
  ನಲವತ್ತು: 40,
  ಐವತ್ತು: 50,
};

const TASK_SPECS: Array<{ taskName: string; defaultUnit: string; keywords: string[] }> = [
  {
    taskName: "tote_bag_stitching",
    defaultUnit: "sets",
    keywords: [
      "tote bag stitching",
      "tote bag sets",
      "tote bag set",
      "tote sets",
      "tote set",
      "टोट बॅग सेट्स",
      "टोट बॅग सेट",
      "टोट बॅग",
      "टोट बैग सेट",
      "टोट बैग",
      "ಟೋಟ್ ಬ್ಯಾಗ್ ಸೆಟ್‌ಗಳು",
      "ಟೋಟ್ ಬ್ಯಾಗ್ ಸೆಟ್",
      "ಟೋಟ್ ಬ್ಯಾಗ್",
    ],
  },
  {
    taskName: "terracotta_finishing",
    defaultUnit: "pieces",
    keywords: [
      "terracotta finishing",
      "terracotta planters",
      "terracotta planter",
      "terracotta",
      "टेराकोटा फिनिशिंग",
      "टेराकोटा कुंड्या",
      "टेराकोटा गमले",
      "टेराकोटा",
      "ಟೆರಾಕೋಟಾ ಫಿನಿಶಿಂಗ್",
      "ಟೆರಾಕೋಟಾ ಕುಂಡಗಳು",
      "ಟೆರಾಕೋಟಾ",
    ],
  },
  {
    taskName: "cotton_bag_stitching",
    defaultUnit: "bags",
    keywords: [
      "cotton bag stitching",
      "cotton bags",
      "cotton bag",
      "cloth bags",
      "cloth bag",
      "tote bags",
      "tote bag",
      "bags",
      "bag",
      "कापडी पिशव्या",
      "कापडी पिशवी",
      "पिशव्या",
      "पिशवी",
      "कपड़े के थैले",
      "थैले",
      "थैला",
      "बैग",
      "ಹತ್ತಿ ಬ್ಯಾಗ್‌ಗಳು",
      "ಹತ್ತಿ ಬ್ಯಾಗ್",
      "ಬ್ಯಾಗ್‌ಗಳು",
      "ಬ್ಯಾಗ್",
      "ಚೀಲಗಳು",
      "ಚೀಲ",
    ],
  },
  {
    taskName: "papad_rolling",
    defaultUnit: "pieces",
    keywords: ["papads", "papad", "पापड", "पापड़", "ಹಪ್ಪಳಗಳು", "ಹಪ್ಪಳ"],
  },
  {
    taskName: "pickle_packaging",
    defaultUnit: "jars",
    keywords: [
      "pickle jars",
      "pickle jar",
      "pickles",
      "pickle",
      "achar",
      "achaar",
      "लोणच्याच्या बरण्या",
      "लोणचे",
      "लोणचं",
      "अचार",
      "ಉಪ್ಪಿನಕಾಯಿ ಜಾರ್‌ಗಳು",
      "ಉಪ್ಪಿನಕಾಯಿ",
    ],
  },
  {
    taskName: "masala_grinding",
    defaultUnit: "packets",
    keywords: [
      "masala packets",
      "masala packet",
      "masala",
      "turmeric",
      "spice",
      "spices",
      "मसाल्याची पाकीटे",
      "मसाला",
      "मसाले",
      "हळद",
      "हल्दी",
      "ಮಸಾಲಾ ಪ್ಯಾಕೆಟ್‌ಗಳು",
      "ಮಸಾಲಾ",
      "ಮಸಾಲೆ",
      "ಅರಿಶಿನ",
    ],
  },
  {
    taskName: "diya_painting",
    defaultUnit: "pieces",
    keywords: [
      "clay diyas",
      "clay lamps",
      "diyas",
      "diya",
      "पणत्या",
      "पणती",
      "दिवे",
      "दिवा",
      "दीये",
      "दिये",
      "दीया",
      "दिया",
      "ಮಣ್ಣಿನ ದೀಪಗಳು",
      "ದೀಪಗಳು",
      "ದೀಪ",
    ],
  },
  {
    taskName: "candle_making",
    defaultUnit: "pieces",
    keywords: ["candles", "candle", "मेणबत्त्या", "मेणबत्ती", "मोमबत्तियां", "मोमबत्ती", "ಮೇಣದಬತ್ತಿಗಳು", "ಮೇಣದಬತ್ತಿ"],
  },
  {
    taskName: "incense_rolling",
    defaultUnit: "packets",
    keywords: ["incense", "agarbatti", "अगरबत्त्या", "अगरबत्ती", "अगरबत्तियां", "धूप", "ಅಗರಬತ್ತಿ", "ಊದಿನಕಡ್ಡಿ"],
  },
  {
    taskName: "basket_weaving",
    defaultUnit: "pieces",
    keywords: [
      "bamboo baskets",
      "bamboo basket",
      "baskets",
      "basket",
      "टोपल्या",
      "टोपली",
      "टोकरियां",
      "टोकरी",
      "ಬಿದಿರಿನ ಬುಟ್ಟಿಗಳು",
      "ಬುಟ್ಟಿಗಳು",
      "ಬುಟ್ಟಿ",
    ],
  },
  {
    taskName: "embroidery_work",
    defaultUnit: "pieces",
    keywords: ["embroidery", "blouse", "blouses", "saree", "sarees", "भरतकाम", "कढ़ाई", "कढाई", "ಕಸೂತಿ"],
  },
  {
    taskName: "soap_making",
    defaultUnit: "pieces",
    keywords: ["handmade soaps", "soaps", "soap", "साबण", "साबुन", "ಸಾಬೂನು"],
  },
];

const UNIT_KEYWORDS: Array<{ unit: string; keywords: string[] }> = [
  { unit: "kg", keywords: ["kilograms", "kilogram", "kgs", "kg", "किलोग्राम", "किलो", "ಕಿಲೋಗ್ರಾಂ", "ಕಿಲೋ", "ಕೆ.ಜಿ"] },
  { unit: "grams", keywords: ["grams", "gram", "gms", "gm", "ग्राम", "ಗ್ರಾಂ"] },
  { unit: "packets", keywords: ["packets", "packet", "packs", "pack", "पाकीटे", "पॅकेट", "पैकेट", "ಪ್ಯಾಕೆಟ್‌ಗಳು", "ಪ್ಯಾಕೆಟ್"] },
  { unit: "jars", keywords: ["jars", "jar", "बरण्या", "बरणी", "जार", "ಜಾರ್‌ಗಳು", "ಜಾರ್"] },
  { unit: "boxes", keywords: ["boxes", "box", "डब्बे", "बॉक्स", "ಬಾಕ್ಸ್‌ಗಳು", "ಬಾಕ್ಸ್"] },
  { unit: "sets", keywords: ["sets", "set", "सेट्स", "सेट", "ಸೆಟ್‌ಗಳು", "ಸೆಟ್"] },
  { unit: "bags", keywords: ["bags", "bag", "पिशव्या", "पिशवी", "थैले", "थैला", "बैग", "ಬ್ಯಾಗ್‌ಗಳು", "ಬ್ಯಾಗ್", "ಚೀಲಗಳು", "ಚೀಲ"] },
  { unit: "pieces", keywords: ["pieces", "piece", "pcs", "नग", "ಪೀಸ್‌ಗಳು", "ಪೀಸ್", "ನಗ"] },
];

const TASK_LABELS: Record<string, Record<Locale, string>> = {
  tote_bag_stitching: {
    en: "tote bag stitching",
    hi: "टोट बैग सिलाई",
    mr: "टोट बॅग शिवणकाम",
    kn: "ಟೋಟ್ ಬ್ಯಾಗ್ ಹೊಲಿಗೆ",
  },
  terracotta_finishing: {
    en: "terracotta finishing",
    hi: "टेराकोटा फिनिशिंग",
    mr: "टेराकोटा फिनिशिंग",
    kn: "ಟೆರಾಕೋಟಾ ಫಿನಿಶಿಂಗ್",
  },
  cotton_bag_stitching: {
    en: "cotton bag stitching",
    hi: "कपड़े के थैले की सिलाई",
    mr: "कापडी पिशवी शिवणकाम",
    kn: "ಹತ್ತಿ ಬ್ಯಾಗ್ ಹೊಲಿಗೆ",
  },
  papad_rolling: {
    en: "papad rolling",
    hi: "पापड़ बनाना",
    mr: "पापड लाटणे",
    kn: "ಹಪ್ಪಳ ಲಟ್ಟಿಸುವಿಕೆ",
  },
  pickle_packaging: {
    en: "pickle packaging",
    hi: "अचार पैकिंग",
    mr: "लोणचे पॅकिंग",
    kn: "ಉಪ್ಪಿನಕಾಯಿ ಪ್ಯಾಕಿಂಗ್",
  },
  masala_grinding: {
    en: "masala grinding",
    hi: "मसाला पिसाई",
    mr: "मसाला दळणे",
    kn: "ಮಸಾಲಾ ಪುಡಿ ಮಾಡುವುದು",
  },
  diya_painting: {
    en: "diya painting",
    hi: "दीया रंगाई",
    mr: "पणती रंगकाम",
    kn: "ದೀಪ ಬಣ್ಣಗಾರಿಕೆ",
  },
  candle_making: {
    en: "candle making",
    hi: "मोमबत्ती बनाना",
    mr: "मेणबत्ती बनवणे",
    kn: "ಮೇಣದಬತ್ತಿ ತಯಾರಿಕೆ",
  },
  incense_rolling: {
    en: "incense rolling",
    hi: "अगरबत्ती बनाना",
    mr: "अगरबत्ती वळणे",
    kn: "ಅಗರಬತ್ತಿ ತಯಾರಿಕೆ",
  },
  basket_weaving: {
    en: "basket weaving",
    hi: "टोकरी बुनाई",
    mr: "टोपली विणकाम",
    kn: "ಬುಟ್ಟಿ ಹೆಣಿಗೆ",
  },
  embroidery_work: {
    en: "embroidery work",
    hi: "कढ़ाई का काम",
    mr: "भरतकाम",
    kn: "ಕಸೂತಿ ಕೆಲಸ",
  },
  soap_making: {
    en: "soap making",
    hi: "साबुन बनाना",
    mr: "साबण बनवणे",
    kn: "ಸಾಬೂನು ತಯಾರಿಕೆ",
  },
};

const UNIT_LABELS: Record<string, Record<Locale, string>> = {
  bags: { en: "bags", hi: "थैले", mr: "पिशव्या", kn: "ಬ್ಯಾಗ್‌ಗಳು" },
  pieces: { en: "pieces", hi: "नग", mr: "नग", kn: "ಪೀಸ್‌ಗಳು" },
  jars: { en: "jars", hi: "जार", mr: "बरण्या", kn: "ಜಾರ್‌ಗಳು" },
  packets: { en: "packets", hi: "पैकेट", mr: "पाकीटे", kn: "ಪ್ಯಾಕೆಟ್‌ಗಳು" },
  packs: { en: "packs", hi: "पैकेट", mr: "पाकीटे", kn: "ಪ್ಯಾಕ್‌ಗಳು" },
  sets: { en: "sets", hi: "सेट", mr: "सेट", kn: "ಸೆಟ್‌ಗಳು" },
  kg: { en: "kg", hi: "किलो", mr: "किलो", kn: "ಕೆ.ಜಿ" },
  grams: { en: "grams", hi: "ग्राम", mr: "ग्रॅम", kn: "ಗ್ರಾಂ" },
  boxes: { en: "boxes", hi: "डिब्बे", mr: "डब्बे", kn: "ಬಾಕ್ಸ್‌ಗಳು" },
  units: { en: "units", hi: "इकाइयां", mr: "नग", kn: "ಘಟಕಗಳು" },
};

function toAsciiDigits(input: string): string {
  return input.replace(/[०-९೦-೯]/g, (ch) => DEVANAGARI_DIGITS[ch] ?? ch);
}

export function sanitizeWorkLogTranscript(raw: string): {
  cleaned: string;
  injectionDetected: boolean;
} {
  const normalized = raw.replace(/[\x00-\x1f\x7f]/g, " ").replace(/\s+/g, " ").trim();
  const injectionDetected = INJECTION_PATTERNS.some((pat) => pat.test(normalized));
  if (!injectionDetected) {
    return { cleaned: normalized, injectionDetected: false };
  }
  const clauses = normalized.split(/(?<=[.!?।])\s+/);
  const safeClauses = clauses.filter(
    (clause) => clause.trim() && !INJECTION_PATTERNS.some((pat) => pat.test(clause))
  );
  return {
    cleaned: safeClauses.join(" ").trim(),
    injectionDetected: true,
  };
}

export function localizeTaskName(taskName: string, locale: Locale): string {
  const key = taskName.trim().toLowerCase().replace(/\s+/g, "_");
  return TASK_LABELS[key]?.[locale] ?? key.replace(/_/g, " ");
}

export function localizeUnitName(unit: string, locale: Locale): string {
  const key = (unit || "units").trim().toLowerCase();
  return UNIT_LABELS[key]?.[locale] ?? key;
}

export function getDefaultWorkLogPresetForOrder(
  order: Pick<Order, "code" | "title" | "categoryLabel"> | undefined,
  locale: Locale
): {
  taskName: string;
  unit: string;
  quantity: number;
  samplePhrase: string;
} {
  const text = `${order?.code ?? ""} ${order?.title ?? ""} ${order?.categoryLabel ?? ""}`.toLowerCase();

  if (
    order?.code === "ORD-2026-102" ||
    /pickle|spice|jar|food/.test(text)
  ) {
    return {
      taskName: "pickle_packaging",
      unit: "jars",
      quantity: 15,
      samplePhrase:
        locale === "mr"
          ? "आज १५ लोणच्याच्या बरण्या भरल्या"
          : locale === "hi"
          ? "आज 15 अचार के जार पैक किए"
          : locale === "kn"
          ? "ಇಂದು 15 ಉಪ್ಪಿನಕಾಯಿ ಜಾರ್‌ಗಳನ್ನು ಪ್ಯಾಕ್ ಮಾಡಿದ್ದೇನೆ"
          : "Packed 15 pickle jars today",
    };
  }

  if (
    order?.code === "ORD-2026-103" ||
    /terracotta|planter|clay|pottery|craft/.test(text)
  ) {
    return {
      taskName: "terracotta_finishing",
      unit: "pieces",
      quantity: 15,
      samplePhrase:
        locale === "mr"
          ? "आज १५ टेराकोटा कुंड्या पूर्ण केल्या"
          : locale === "hi"
          ? "आज 15 टेराकोटा गमले तैयार किए"
          : locale === "kn"
          ? "ಇಂದು 15 ಟೆರಾಕೋಟಾ ಕುಂಡಗಳನ್ನು ಪೂರ್ಣಗೊಳಿಸಿದ್ದೇನೆ"
          : "Finished 15 terracotta planters today",
    };
  }

  return {
    taskName: "tote_bag_stitching",
    unit: "sets",
    quantity: 15,
    samplePhrase:
      locale === "mr"
        ? "आज १५ टोट बॅग सेट्स शिवले"
        : locale === "hi"
        ? "आज 15 टोट बैग सेट सिले"
        : locale === "kn"
        ? "ಇಂದು 15 ಟೋಟ್ ಬ್ಯಾಗ್ ಸೆಟ್‌ಗಳನ್ನು ಹೊಲಿದಿದ್ದೇನೆ"
        : "Stitched 15 tote bag sets today",
  };
}

export function buildWorkLogReadback(
  fields: {
    task_name: string;
    quantity_done: number | null;
    unit: string;
    needs_clarification: boolean;
  },
  locale: Locale
): string {
  const cleanTask = (fields.task_name || "unknown").trim().toLowerCase();
  const qty = fields.quantity_done;

  if (fields.needs_clarification || cleanTask === "unknown" || qty === null || qty <= 0) {
    if (qty !== null && qty > 0 && cleanTask === "unknown") {
      const unitLabel = localizeUnitName(fields.unit, locale);
      if (locale === "mr") {
        return `मला ${qty} ${unitLabel} समजले आहेत. कृपया कोणते काम केले ते स्पष्ट सांगा.`;
      }
      if (locale === "hi") {
        return `मुझे ${qty} ${unitLabel} समझ आया है। कृपया बताएं कि आपने कौन सा काम किया।`;
      }
      if (locale === "kn") {
        return `ನನಗೆ ${qty} ${unitLabel} ಎಂದು ಕೇಳಿಸಿತು. ದಯವಿಟ್ಟು ನೀವು ಯಾವ ಕೆಲಸ ಮಾಡಿದ್ದೀರಿ ಎಂದು ತಿಳಿಸಿ.`;
      }
      return `I heard ${qty} ${unitLabel}. Could you please tell me which item you worked on?`;
    }

    if (locale === "mr") {
      return "माफ करा, कृपया कामाचे नाव आणि प्रमाण पुन्हा स्पष्ट सांगा.";
    }
    if (locale === "hi") {
      return "माफ़ कीजिए, कृपया काम का नाम और मात्रा दोबारा साफ़ बताएं।";
    }
    if (locale === "kn") {
      return "ಕ್ಷಮಿಸಿ, ನನಗೆ ಸ್ಪಷ್ಟವಾಗಿ ಕೇಳಿಸಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಕೆಲಸದ ಹೆಸರು ಮತ್ತು ಪ್ರಮಾಣವನ್ನು ಮತ್ತೊಮ್ಮೆ ಹೇಳಿ.";
    }
    return "Sorry, I did not catch everything clearly. Could you please repeat the item and quantity?";
  }

  const taskLabel = localizeTaskName(cleanTask, locale);
  const unitLabel = localizeUnitName(fields.unit, locale);
  if (locale === "mr") {
    return `धन्यवाद! मी ${taskLabel} साठी ${qty} ${unitLabel} नोंदवले आहेत. हे बरोबर आहे का?`;
  }
  if (locale === "hi") {
    return `धन्यवाद! मैंने ${taskLabel} के लिए ${qty} ${unitLabel} दर्ज किए हैं। क्या यह सही है?`;
  }
  if (locale === "kn") {
    return `ಧನ್ಯವಾದಗಳು! ${taskLabel} ಗಾಗಿ ${qty} ${unitLabel} ದಾಖಲಿಸಿದ್ದೇನೆ. ಇದು ಸರಿಯಾಗಿದೆಯೇ?`;
  }
  return `Thank you! I recorded ${qty} ${unitLabel} for ${taskLabel}. Is that correct?`;
}

export function extractWorkLogLocally(
  rawTranscript: string,
  locale: Locale
): ExtractedWorkLog {
  const { cleaned, injectionDetected } = sanitizeWorkLogTranscript(rawTranscript);
  const ascii = toAsciiDigits(cleaned.replace(/^#/, "").trim());

  let quantityDone: number | null = null;
  const numMatch = ascii.match(/(?<![A-Za-z0-9_])(\d+(?:\.\d+)?)(?![A-Za-z0-9_])/);
  if (numMatch) {
    const parsed = Number(numMatch[1]);
    if (Number.isFinite(parsed) && parsed > 0) {
      quantityDone = parsed;
    }
  } else {
    const words = ascii.toLowerCase().split(/[\s,।.!?]+/);
    for (const word of words) {
      if (word in NUMBER_WORDS) {
        quantityDone = NUMBER_WORDS[word];
        break;
      }
    }
  }

  const lowered = cleaned.toLowerCase();
  let bestScore = 0;
  let taskName = "unknown";
  let defaultUnit = "units";

  for (const spec of TASK_SPECS) {
    for (const keyword of spec.keywords) {
      const kw = keyword.toLowerCase();
      const isAscii = /^[\x00-\x7F]+$/.test(kw);
      const matched = isAscii
        ? new RegExp(`(?<![a-z0-9_])${kw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![a-z0-9_])`, "i").test(lowered)
        : lowered.includes(kw);
      if (matched && kw.length > bestScore) {
        bestScore = kw.length;
        taskName = spec.taskName;
        defaultUnit = spec.defaultUnit;
      }
    }
  }

  let unit = defaultUnit;
  for (const unitSpec of UNIT_KEYWORDS) {
    const found = unitSpec.keywords.some((kw) => {
      const isAscii = /^[\x00-\x7F]+$/.test(kw);
      return isAscii
        ? new RegExp(`(?<![a-z0-9_])${kw}(?![a-z0-9_])`, "i").test(lowered)
        : lowered.includes(kw);
    });
    if (found) {
      unit = unitSpec.unit;
      break;
    }
  }

  const needsClarification =
    !cleaned || taskName === "unknown" || quantityDone === null || quantityDone <= 0;

  const readback = buildWorkLogReadback(
    {
      task_name: taskName,
      quantity_done: quantityDone,
      unit,
      needs_clarification: needsClarification,
    },
    locale
  );

  return {
    task_name: taskName,
    quantity_done: quantityDone,
    unit,
    needs_clarification: needsClarification,
    transcript: cleaned,
    language: locale,
    readback,
    injection_detected: injectionDetected,
    source: "local_fallback",
  };
}

interface BackendVoiceIntakeResponse {
  transcript: string;
  locale: string;
  intent: string;
  extracted: {
    taskName?: string;
    quantityDone?: number | null;
    unit?: string;
    needsClarification?: boolean;
    injectionDetected?: boolean;
    readback?: string;
  };
}

export async function extractWorkLogWithFallback(params: {
  transcript: string;
  locale: Locale;
  offline?: boolean;
  mockMode?: boolean;
  requestBackendExtraction?: (body: {
    transcript: string;
    locale: string;
  }) => Promise<BackendVoiceIntakeResponse>;
}): Promise<ExtractedWorkLog> {
  const {
    transcript,
    locale,
    offline = false,
    mockMode = true,
    requestBackendExtraction,
  } = params;
  const trimmed = transcript.trim();
  if (!trimmed) {
    return extractWorkLogLocally("", locale);
  }

  if (offline || mockMode || !requestBackendExtraction) {
    return extractWorkLogLocally(trimmed, locale);
  }

  try {
    const response = await requestBackendExtraction({
      transcript: trimmed,
      locale: VOICE_LOCALE_MAP[locale],
    });
    const ex = response.extracted ?? {};
    const taskName = (ex.taskName || "unknown").trim();
    const quantityDone =
      typeof ex.quantityDone === "number" && Number.isFinite(ex.quantityDone)
        ? ex.quantityDone
        : null;
    const unit = (ex.unit || "units").trim();
    const needsClarification = Boolean(
      ex.needsClarification ?? (taskName === "unknown" || quantityDone === null)
    );
    const readback =
      ex.readback && ex.readback.trim()
        ? ex.readback
        : buildWorkLogReadback(
            {
              task_name: taskName,
              quantity_done: quantityDone,
              unit,
              needs_clarification: needsClarification,
            },
            locale
          );

    return {
      task_name: taskName,
      quantity_done: quantityDone,
      unit,
      needs_clarification: needsClarification,
      transcript: response.transcript || trimmed,
      language: locale,
      readback,
      injection_detected: Boolean(ex.injectionDetected),
      source: "backend_api",
      intent: response.intent,
    };
  } catch {
    return extractWorkLogLocally(trimmed, locale);
  }
}

export interface WorkLogScreenCopy {
  eyebrow: string;
  title: string;
  subtitle: string;
  languageTitle: string;
  orderLabel: string;
  modeVoice: string;
  modeKeypad: string;
  micStart: string;
  micStop: string;
  micListening: string;
  micAudioCapturing: string;
  micHint: string;
  transcriptLabel: string;
  transcriptPlaceholder: string;
  quickPhrasesLabel: string;
  keypadTitle: string;
  keypadQuantityLabel: string;
  keypadTaskLabel: string;
  keypadClear: string;
  extractedTitle: string;
  extractedSubtitle: string;
  fieldTask: string;
  fieldQuantity: string;
  fieldUnit: string;
  fieldClarification: string;
  clarificationNeededBadge: string;
  readyBadge: string;
  injectionNotice: string;
  sourceBackendBadge: string;
  sourceFallbackBadge: string;
  readbackTitle: string;
  readbackButton: string;
  readbackPlayingLabel: string;
  readbackStopButton: string;
  ttsUnsupportedNotice: string;
  submitOnline: string;
  submitOffline: string;
  submittingLabel: string;
  recentLogsTitle: string;
  emptyLogs: string;
  savedOnlineMessage: string;
  savedOfflineMessage: string;
  clarificationWarning: string;
  micUnavailableNotice: string;
  micPermissionDeniedNotice: string;
  micOfflineSampleNotice: (sizeKb: number, mimeType: string) => string;
  micTranscribedNotice: (sizeKb: number, mimeType: string) => string;
  micQuickFallbackNotice: (sizeKb: number, mimeType: string) => string;
}

export const WORK_LOG_COPY: Record<Locale, WorkLogScreenCopy> = {
  en: {
    eyebrow: "Member Daily Check-In",
    title: "Log Your Daily Work",
    subtitle:
      "Members log completed work by voice or keypad → sent to Quality Check.",
    languageTitle: "Voice & Read-Back Language",
    orderLabel: "Active SHG Order",
    modeVoice: "Voice Mic",
    modeKeypad: "1-Tap Keypad",
    micStart: "Tap to Speak Work Update",
    micStop: "Stop Listening",
    micListening: "Listening now… speak your item and count",
    micAudioCapturing: "Recording audio clip… tap again when finished",
    micHint: "Example: “Packed 15 pickle jars today” or “Stitched 20 cotton bags”",
    transcriptLabel: "Recognised or Typed Work Note",
    transcriptPlaceholder: "Speak above, tap a quick phrase, or type here…",
    quickPhrasesLabel: "Quick 1-Tap Voice Phrases",
    keypadTitle: "1-Tap Number Keypad & Item Picker",
    keypadQuantityLabel: "Quantity Done",
    keypadTaskLabel: "What Did You Make?",
    keypadClear: "Clear",
    extractedTitle: "Live Structured Work-Log",
    extractedSubtitle: "Automatically extracted from your voice or keypad input",
    fieldTask: "Work Task",
    fieldQuantity: "Quantity",
    fieldUnit: "Unit",
    fieldClarification: "Needs Clarification",
    clarificationNeededBadge: "Needs Clarification",
    readyBadge: "Ready to Confirm",
    injectionNotice:
      "Instruction-like text inside the transcript was safely ignored; only work-log data is used.",
    sourceBackendBadge: "Live API Extraction",
    sourceFallbackBadge: "Local / Demo Extraction",
    readbackTitle: "Confirm by Listening (Text-to-Speech)",
    readbackButton: "Tap to Listen",
    readbackPlayingLabel: "Playing...",
    readbackStopButton: "Stop Reading",
    ttsUnsupportedNotice:
      "Browser speech synthesis is unavailable here — please review the read-back sentence above.",
    submitOnline: "Confirm & Save Work Log",
    submitOffline: "Save to Offline Queue",
    submittingLabel: "Saving…",
    recentLogsTitle: "Today’s Recorded Work Logs",
    emptyLogs: "No work logged yet today. Speak or tap the keypad above to record your output.",
    savedOnlineMessage: "Work log saved! Your contribution is recorded.",
    savedOfflineMessage: "Saved offline — it will sync automatically when you are back online.",
    clarificationWarning:
      "Please pick an item and positive quantity (or repeat clearly) before submitting.",
    micUnavailableNotice:
      "Voice recording is unavailable in this browser. Tap a quick phrase below or use 1-Tap Keypad.",
    micPermissionDeniedNotice:
      "Microphone access was denied. Tap a quick phrase below or switch to 1-Tap Keypad.",
    micOfflineSampleNotice: (sizeKb, mimeType) =>
      `Captured offline audio (${sizeKb} KB, ${mimeType}). Review the transcript below or edit if needed.`,
    micTranscribedNotice: (sizeKb, mimeType) =>
      `Transcribed ${sizeKb} KB audio (${mimeType}). Review or submit below.`,
    micQuickFallbackNotice: (sizeKb, mimeType) =>
      `Captured audio clip (${sizeKb} KB, ${mimeType}); switched to quick-phrase fallback.`,
  },
  mr: {
    eyebrow: "सदस्य दैनिक नोंद",
    title: "आजच्या कामाची नोंद करा",
    subtitle:
      "सदस्य बोलून किंवा कीपॅडने पूर्ण काम नोंदवतात → गुणवत्ता तपासणीकडे पाठवले जाते.",
    languageTitle: "बोलण्याची आणि ऐकण्याची भाषा",
    orderLabel: "सक्रिय बचत गट ऑर्डर",
    modeVoice: "आवाज माइक",
    modeKeypad: "१-टॅप कीपॅड",
    micStart: "बोलण्यासाठी माइक दाबा",
    micStop: "ऐकणे थांबवा",
    micListening: "ऐकत आहे… वस्तूचे नाव आणि संख्या बोला",
    micAudioCapturing: "आवाज रेकॉर्ड होत आहे… पूर्ण झाल्यावर पुन्हा दाबा",
    micHint: "उदाहरण: “आज १५ लोणच्याच्या बरण्या भरल्या” किंवा “आज २० कापडी पिशव्या शिवल्या”",
    transcriptLabel: "ओळखलेला किंवा लिहिलेला मजकूर",
    transcriptPlaceholder: "वर बोला, झटपट वाक्य निवडा किंवा येथे लिहा…",
    quickPhrasesLabel: "झटपट १-टॅप उदाहरणे",
    keypadTitle: "१-टॅप संख्या कीपॅड आणि काम निवड",
    keypadQuantityLabel: "पूर्ण झालेली संख्या",
    keypadTaskLabel: "आज कोणते काम केले?",
    keypadClear: "पुसा",
    extractedTitle: "थेट कामाचा तपशील",
    extractedSubtitle: "तुमच्या आवाजातून किंवा कीपॅडवरून आपोआप तयार केलेली नोंद",
    fieldTask: "कामाचा प्रकार",
    fieldQuantity: "संख्या",
    fieldUnit: "एकक",
    fieldClarification: "स्पष्टता आवश्यक",
    clarificationNeededBadge: "अधिक स्पष्टता हवी",
    readyBadge: "नोंदीसाठी तयार",
    injectionNotice:
      "मजकुरातील आज्ञांसारखा भाग सुरक्षितपणे वगळला आहे; फक्त कामाची माहिती घेतली आहे.",
    sourceBackendBadge: "थेट API तपासणी",
    sourceFallbackBadge: "स्थानिक / डेमो तपासणी",
    readbackTitle: "ऐकून खात्री करा (Text-to-Speech)",
    readbackButton: "ऐकण्यासाठी दाबा",
    readbackPlayingLabel: "ऐकवत आहे…",
    readbackStopButton: "वाचणे थांबवा",
    ttsUnsupportedNotice:
      "या ब्राउझरमध्ये आवाज वाचन उपलब्ध नाही — कृपया वरील वाक्य वाचून खात्री करा.",
    submitOnline: "खात्री करा आणि काम नोंदवा",
    submitOffline: "ऑफलाइन रांगेत जतन करा",
    submittingLabel: "जतन होत आहे…",
    recentLogsTitle: "आज नोंदवलेली कामे",
    emptyLogs: "आज अद्याप कोणतीही नोंद नाही. काम नोंदवण्यासाठी वर बोला किंवा कीपॅड वापरा.",
    savedOnlineMessage: "कामाची नोंद यशस्वीरित्या जतन झाली!",
    savedOfflineMessage: "ऑफलाइन जतन झाले — इंटरनेट आल्यावर आपोआप सिंक होईल.",
    clarificationWarning: "कृपया काम आणि योग्य संख्या निवडून मगच जतन करा.",
    micUnavailableNotice:
      "या ब्राउझरमध्ये आवाज नोंदणी उपलब्ध नाही. खालील झटपट वाक्य निवडा किंवा १-टॅप कीपॅड वापरा.",
    micPermissionDeniedNotice:
      "मायक्रोफोनची परवानगी नाकारली आहे. खालील झटपट वाक्य निवडा किंवा १-टॅप कीपॅड वापरा.",
    micOfflineSampleNotice: (sizeKb, mimeType) =>
      `ऑफलाइन आवाज जतन झाला (${sizeKb} KB, ${mimeType}). खालील मजकूर तपासा किंवा दुरुस्त करा.`,
    micTranscribedNotice: (sizeKb, mimeType) =>
      `आवाजाची नोंद पूर्ण (${sizeKb} KB, ${mimeType}). खाली तपासा आणि जतन करा.`,
    micQuickFallbackNotice: (sizeKb, mimeType) =>
      `आवाज जतन झाला (${sizeKb} KB, ${mimeType}); झटपट वाक्य पर्याय निवडला आहे.`,
  },
  hi: {
    eyebrow: "सदस्य दैनिक लॉग",
    title: "आज का काम दर्ज करें",
    subtitle:
      "सदस्य बोलकर या कीपैड से पूरा काम दर्ज करते हैं → गुणवत्ता जांच के लिए भेजा जाता है।",
    languageTitle: "बोलने और सुनने की भाषा",
    orderLabel: "सक्रिय समूह ऑर्डर",
    modeVoice: "वॉइस माइक",
    modeKeypad: "1-टैप कीपैड",
    micStart: "बोलने के लिए माइक दबाएं",
    micStop: "सुनना रोकें",
    micListening: "सुन रहे हैं… काम का नाम और संख्या बोलें",
    micAudioCapturing: "ऑडियो रिकॉर्ड हो रहा है… पूरा होने पर फिर दबाएं",
    micHint: "उदाहरण: “आज 15 अचार के जार पैक किए” या “आज 20 कपड़े के थैले सिले”",
    transcriptLabel: "पहचाना गया या लिखा गया विवरण",
    transcriptPlaceholder: "ऊपर बोलें, त्वरित वाक्य चुनें या यहां लिखें…",
    quickPhrasesLabel: "झटपट 1-टैप वाक्य",
    keypadTitle: "1-टैप नंबर कीपैड और काम चुनें",
    keypadQuantityLabel: "पूरी की गई मात्रा",
    keypadTaskLabel: "आज क्या काम किया?",
    keypadClear: "साफ़ करें",
    extractedTitle: "लाइव संरचित कार्य लॉग",
    extractedSubtitle: "आपकी आवाज़ या कीपैड से अपने आप निकाली गई जानकारी",
    fieldTask: "कार्य का प्रकार",
    fieldQuantity: "मात्रा",
    fieldUnit: "इकाई",
    fieldClarification: "स्पष्टीकरण आवश्यक",
    clarificationNeededBadge: "स्पष्टीकरण आवश्यक",
    readyBadge: "पुष्टि के लिए तैयार",
    injectionNotice:
      "वाक्य में निर्देश जैसा हिस्सा सुरक्षित रूप से अनदेखा किया गया; केवल कार्य विवरण लिया गया।",
    sourceBackendBadge: "लाइव API एक्सट्रैक्शन",
    sourceFallbackBadge: "लोकल / डेमो एक्सट्रैक्शन",
    readbackTitle: "सुनकर पुष्टि करें (Text-to-Speech)",
    readbackButton: "सुनने के लिए दबाएं",
    readbackPlayingLabel: "बोल रहा है…",
    readbackStopButton: "पढ़ना रोकें",
    ttsUnsupportedNotice:
      "इस ब्राउज़र में स्पीच सिंथेसिस उपलब्ध नहीं है — कृपया ऊपर लिखा वाक्य पढ़कर जांचें।",
    submitOnline: "पुष्टि करें और काम दर्ज करें",
    submitOffline: "ऑफ़लाइन कतार में सहेजें",
    submittingLabel: "सहेजा जा रहा है…",
    recentLogsTitle: "आज दर्ज किए गए कार्य लॉग",
    emptyLogs: "आज अभी कोई काम दर्ज नहीं हुआ है। दर्ज करने के लिए ऊपर बोलें या कीपैड दबाएं।",
    savedOnlineMessage: "कार्य लॉग सफलतापूर्वक सहेजा गया!",
    savedOfflineMessage: "ऑफ़लाइन सहेजा गया — इंटरनेट आने पर अपने आप सिंक हो जाएगा।",
    clarificationWarning: "कृपया जमा करने से पहले काम और सही मात्रा चुनें।",
    micUnavailableNotice:
      "इस ब्राउज़र में वॉइस रिकॉर्डिंग उपलब्ध नहीं है। नीचे दिया त्वरित वाक्य चुनें या 1-टैप कीपैड उपयोग करें।",
    micPermissionDeniedNotice:
      "माइक्रोफ़ोन की अनुमति नहीं मिली। नीचे दिया त्वरित वाक्य चुनें या 1-टैप कीपैड पर जाएं।",
    micOfflineSampleNotice: (sizeKb, mimeType) =>
      `ऑफ़लाइन ऑडियो सहेजा गया (${sizeKb} KB, ${mimeType})। नीचे विवरण जांचें या बदलें।`,
    micTranscribedNotice: (sizeKb, mimeType) =>
      `ऑडियो लिख लिया गया (${sizeKb} KB, ${mimeType})। नीचे जांचें और जमा करें।`,
    micQuickFallbackNotice: (sizeKb, mimeType) =>
      `ऑडियो सहेजा गया (${sizeKb} KB, ${mimeType}); त्वरित वाक्य विकल्प लागू किया गया।`,
  },
  kn: {
    eyebrow: "ಸದಸ್ಯರ ದೈನಂದಿನ ಹಾಜರಾತಿ",
    title: "ನಿಮ್ಮ ದೈನಂದಿನ ಕೆಲಸವನ್ನು ದಾಖಲಿಸಿ",
    subtitle:
      "ಸದಸ್ಯರು ಧ್ವನಿ ಅಥವಾ ಕೀಪ್ಯಾಡ್ ಮೂಲಕ ಪೂರ್ಣಗೊಂಡ ಕೆಲಸವನ್ನು ದಾಖಲಿಸುತ್ತಾರೆ → ಗುಣಮಟ್ಟ ಪರಿಶೀಲನೆಗೆ ಕಳುಹಿಸಲಾಗುತ್ತದೆ.",
    languageTitle: "ಧ್ವನಿ ಮತ್ತು ಓದುವ ಭಾಷೆ",
    orderLabel: "ಸಕ್ರಿಯ ಸ್ವಸಹಾಯ ಸಂಘದ ಆರ್ಡರ್",
    modeVoice: "ಧ್ವನಿ ಮೈಕ್",
    modeKeypad: "1-ಟ್ಯಾಪ್ ಕೀಪ್ಯಾಡ್",
    micStart: "ಕೆಲಸದ ವಿವರ ಹೇಳಲು ಟ್ಯಾಪ್ ಮಾಡಿ",
    micStop: "ಕೇಳುವುದನ್ನು ನಿಲ್ಲಿಸಿ",
    micListening: "ಈಗ ಕೇಳಿಸಿಕೊಳ್ಳುತ್ತಿದೆ… ನಿಮ್ಮ ವಸ್ತು ಮತ್ತು ಸಂಖ್ಯೆಯನ್ನು ಹೇಳಿ",
    micAudioCapturing: "ಆಡಿಯೋ ರೆಕಾರ್ಡ್ ಆಗುತ್ತಿದೆ… ಮುಗಿದ ಮೇಲೆ ಮತ್ತೆ ಟ್ಯಾಪ್ ಮಾಡಿ",
    micHint: "ಉದಾಹರಣೆ: “ಇಂದು 15 ಉಪ್ಪಿನಕಾಯಿ ಜಾರ್‌ಗಳನ್ನು ಪ್ಯಾಕ್ ಮಾಡಿದ್ದೇನೆ” ಅಥವಾ “20 ಹತ್ತಿ ಬ್ಯಾಗ್‌ಗಳನ್ನು ಹೊಲಿದಿದ್ದೇನೆ”",
    transcriptLabel: "ಗುರುತಿಸಿದ ಅಥವಾ ಟೈಪ್ ಮಾಡಿದ ಕೆಲಸದ ಟಿಪ್ಪಣಿ",
    transcriptPlaceholder: "ಮೇಲೆ ಮಾತನಾಡಿ, ತ್ವರಿತ ವಾಕ್ಯವನ್ನು ಟ್ಯಾಪ್ ಮಾಡಿ, ಅಥವಾ ಇಲ್ಲಿ ಟೈಪ್ ಮಾಡಿ…",
    quickPhrasesLabel: "ತ್ವರಿತ 1-ಟ್ಯಾಪ್ ಧ್ವನಿ ವಾಕ್ಯಗಳು",
    keypadTitle: "1-ಟ್ಯಾಪ್ ಸಂಖ್ಯೆ ಕೀಪ್ಯಾಡ್ ಮತ್ತು ವಸ್ತು ಆಯ್ಕೆ",
    keypadQuantityLabel: "ಪೂರ್ಣಗೊಂಡ ಪ್ರಮಾಣ",
    keypadTaskLabel: "ನೀವು ಏನು ತಯಾರಿಸಿದ್ದೀರಿ?",
    keypadClear: "ಅಳಿಸಿ",
    extractedTitle: "ನೇರ ವ್ಯವಸ್ಥಿತ ಕೆಲಸದ ದಾಖಲೆ",
    extractedSubtitle: "ನಿಮ್ಮ ಧ್ವನಿ ಅಥವಾ ಕೀಪ್ಯಾಡ್ ಇನ್‌ಪುಟ್‌ನಿಂದ ಸ್ವಯಂಚಾಲಿತವಾಗಿ ಪಡೆಯಲಾಗಿದೆ",
    fieldTask: "ಕೆಲಸದ ಪ್ರಕಾರ",
    fieldQuantity: "ಪ್ರಮಾಣ",
    fieldUnit: "ಘಟಕ",
    fieldClarification: "ಸ್ಪಷ್ಟನೆ ಅಗತ್ಯವಿದೆ",
    clarificationNeededBadge: "ಸ್ಪಷ್ಟನೆ ಅಗತ್ಯವಿದೆ",
    readyBadge: "ದೃಢೀಕರಿಸಲು ಸಿದ್ಧವಾಗಿದೆ",
    injectionNotice:
      "ಮಾತಿನಲ್ಲಿರುವ ಸೂಚನೆ-ರೀತಿಯ ಪಠ್ಯವನ್ನು ಸುರಕ್ಷಿತವಾಗಿ ನಿರ್ಲಕ್ಷಿಸಲಾಗಿದೆ; ಕೇವಲ ಕೆಲಸದ ದಾಖಲೆ ವಿವರವನ್ನು ಮಾತ್ರ ಬಳಸಲಾಗಿದೆ.",
    sourceBackendBadge: "ಲೈವ್ API ವಿಂಗಡಣೆ",
    sourceFallbackBadge: "ಸ್ಥಳೀಯ / ಡೆಮೋ ವಿಂಗಡಣೆ",
    readbackTitle: "ಕೇಳಿ ದೃಢೀಕರಿಸಿ (Text-to-Speech)",
    readbackButton: "ಕೇಳಲು ಟ್ಯಾಪ್ ಮಾಡಿ",
    readbackPlayingLabel: "ಓದುತ್ತಿದೆ...",
    readbackStopButton: "ಓದುವುದನ್ನು ನಿಲ್ಲಿಸಿ",
    ttsUnsupportedNotice:
      "ಈ ಬ್ರೌಸರ್‌ನಲ್ಲಿ ಧ್ವನಿ ವಾಚನ ಲಭ್ಯವಿಲ್ಲ — ದಯವಿಟ್ಟು ಮೇಲಿನ ವಾಕ್ಯವನ್ನು ಓದಿ ಪರಿಶೀಲಿಸಿ.",
    submitOnline: "ದೃಢೀಕರಿಸಿ ಮತ್ತು ಕೆಲಸದ ದಾಖಲೆ ಉಳಿಸಿ",
    submitOffline: "ಆಫ್‌ಲೈನ್ ಸರದಿಯಲ್ಲಿ ಉಳಿಸಿ",
    submittingLabel: "ಉಳಿಸಲಾಗುತ್ತಿದೆ…",
    recentLogsTitle: "ಇಂದು ದಾಖಲಾದ ಕೆಲಸದ ದಾಖಲೆಗಳು",
    emptyLogs: "ಇಂದು ಇನ್ನೂ ಯಾವುದೇ ಕೆಲಸ ದಾಖಲಾಗಿಲ್ಲ. ನಿಮ್ಮ ಉತ್ಪಾದನೆಯನ್ನು ದಾಖಲಿಸಲು ಮೇಲೆ ಮಾತನಾಡಿ ಅಥವಾ ಕೀಪ್ಯಾಡ್ ಟ್ಯಾಪ್ ಮಾಡಿ.",
    savedOnlineMessage: "ಕೆಲಸದ ದಾಖಲೆ ಉಳಿಸಲಾಗಿದೆ! ನಿಮ್ಮ ಕೊಡುಗೆಯನ್ನು ದಾಖಲಿಸಲಾಗಿದೆ.",
    savedOfflineMessage: "ಆಫ್‌ಲೈನ್‌ನಲ್ಲಿ ಉಳಿಸಲಾಗಿದೆ — ನೀವು ಆನ್‌ಲೈನ್ ಆದ ತಕ್ಷಣ ಸ್ವಯಂಚಾಲಿತವಾಗಿ ಸಿಂಕ್ ಆಗುತ್ತದೆ.",
    clarificationWarning:
      "ಸಲ್ಲಿಸುವ ಮೊದಲು ದಯವಿಟ್ಟು ಒಂದು ವಸ್ತು ಮತ್ತು ಧನಾತ್ಮಕ ಪ್ರಮಾಣವನ್ನು ಆಯ್ಕೆಮಾಡಿ (ಅಥವಾ ಸ್ಪಷ್ಟವಾಗಿ ಪುನರಾವರ್ತಿಸಿ).",
    micUnavailableNotice:
      "ಈ ಬ್ರೌಸರ್‌ನಲ್ಲಿ ಧ್ವನಿ ರೆಕಾರ್ಡಿಂಗ್ ಲಭ್ಯವಿಲ್ಲ. ಕೆಳಗಿನ ತ್ವರಿತ ವಾಕ್ಯವನ್ನು ಟ್ಯಾಪ್ ಮಾಡಿ ಅಥವಾ 1-ಟ್ಯಾಪ್ ಕೀಪ್ಯಾಡ್ ಬಳಸಿ.",
    micPermissionDeniedNotice:
      "ಮೈಕ್ರೊಫೋನ್ ಅನುಮತಿ ನಿರಾಕರಿಸಲಾಗಿದೆ. ಕೆಳಗಿನ ತ್ವರಿತ ವಾಕ್ಯವನ್ನು ಟ್ಯಾಪ್ ಮಾಡಿ ಅಥವಾ 1-ಟ್ಯಾಪ್ ಕೀಪ್ಯಾಡ್‌ಗೆ ಬದಲಿಸಿ.",
    micOfflineSampleNotice: (sizeKb, mimeType) =>
      `ಆಫ್‌ಲೈನ್ ಆಡಿಯೋ ಉಳಿಸಲಾಗಿದೆ (${sizeKb} KB, ${mimeType}). ಕೆಳಗಿನ ಪಠ್ಯವನ್ನು ಪರಿಶೀಲಿಸಿ ಅಥವಾ ಬದಲಾಯಿಸಿ.`,
    micTranscribedNotice: (sizeKb, mimeType) =>
      `ಆಡಿಯೋ ಲಿಪ್ಯಂತರಣಗೊಂಡಿದೆ (${sizeKb} KB, ${mimeType}). ಕೆಳಗೆ ಪರಿಶೀಲಿಸಿ ಸಲ್ಲಿಸಿ.`,
    micQuickFallbackNotice: (sizeKb, mimeType) =>
      `ಆಡಿಯೋ ಕ್ಲಿಪ್ ಉಳಿಸಲಾಗಿದೆ (${sizeKb} KB, ${mimeType}); ತ್ವರಿತ ವಾಕ್ಯ ಪರ್ಯಾಯಕ್ಕೆ ಬದಲಾಯಿಸಲಾಗಿದೆ.`,
  },
};
