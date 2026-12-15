import { formatInrAmount, formatInrAmountsInText } from "./format";
import type { Locale } from "./i18n";
import type {
  MemberPayoutItem,
  OrderStatus,
  PayoutStage,
  Proposal,
  ProposalStatus,
} from "../types/api";

const CATEGORY_TRANSLATIONS: Record<string, Record<Locale, string>> = {
  garments: { en: "Garments", mr: "कपडे", hi: "कपड़े", kn: "ಬಟ್ಟೆಗಳು" },
  food: { en: "Food products", mr: "खाद्यपदार्थ", hi: "खाद्य उत्पाद", kn: "ಆಹಾರ ಉತ್ಪನ್ನಗಳು" },
  "food products": { en: "Food products", mr: "खाद्यपदार्थ", hi: "खाद्य उत्पाद", kn: "ಆಹಾರ ಉತ್ಪನ್ನಗಳು" },
  crafts: { en: "Handmade crafts", mr: "हस्तकला", hi: "हस्तशिल्प", kn: "ಕೈಕಸುಬುಗಳು" },
  "handmade crafts": { en: "Handmade crafts", mr: "हस्तकला", hi: "हस्तशिल्प", kn: "ಕೈಕಸುಬುಗಳು" },
  "other shg goods": {
    en: "Other SHG Goods",
    mr: "इतर बचत गट उत्पादने",
    hi: "अन्य समूह उत्पाद",
    kn: "ಇತರೆ ಸ್ವಸಹಾಯ ಸಂಘದ ವಸ್ತುಗಳು",
  },
};

const UNIT_TRANSLATIONS: Record<string, Record<Locale, string>> = {
  pieces: { en: "pieces", mr: "नग", hi: "पीस", kn: "ಪೀಸ್‌ಗಳು" },
  pcs: { en: "pcs", mr: "नग", hi: "पीस", kn: "ಪೀಸ್" },
  kg: { en: "kg", mr: "किलो", hi: "किलो", kn: "ಕೆ.ಜಿ" },
  grams: { en: "grams", mr: "ग्रॅम", hi: "ग्राम", kn: "ಗ್ರಾಂ" },
  g: { en: "g", mr: "ग्रॅम", hi: "ग्राम", kn: "ಗ್ರಾಂ" },
  litres: { en: "litres", mr: "लिटर", hi: "लीटर", kn: "ಲೀಟರ್" },
  l: { en: "L", mr: "लि.", hi: "ली.", kn: "ಲೀ." },
  jars: { en: "jars", mr: "बरण्या", hi: "जार", kn: "ಜಾರ್‌ಗಳು" },
  packs: { en: "packs", mr: "पॅकेट्स", hi: "पैकेट", kn: "ಪ್ಯಾಕ್‌ಗಳು" },
  sets: { en: "sets", mr: "सेट", hi: "सेट", kn: "ಸೆಟ್‌ಗಳು" },
  dozens: { en: "dozens", mr: "डझन", hi: "दर्जन", kn: "ಡಜನ್" },
  doz: { en: "doz", mr: "डझन", hi: "दर्जन", kn: "ಡಜನ್" },
  units: { en: "units", mr: "नग", hi: "इकाइयां", kn: "ಘಟಕಗಳು" },
  "jars & kg": { en: "jars & kg", mr: "बरण्या व किलो", hi: "जार और किलो", kn: "ಜಾರ್‌ಗಳು ಮತ್ತು ಕೆ.ಜಿ" },
};

const ORDER_TITLE_TRANSLATIONS: Record<string, Record<Exclude<Locale, "en">, string>> = {
  "handloom cotton tote sets": {
    mr: "हातमाग कॉटन टोट बॅग सेट्स",
    hi: "हैंडलूम कॉटन टोट बैग सेट",
    kn: "ಕೈಮಗ್ಗದ ಹತ್ತಿ ಟೋಟ್ ಬ್ಯಾಗ್ ಸೆಟ್‌ಗಳು",
  },
  "hand-printed cotton tote sets": {
    mr: "हाताने छपाई केलेले कॉटन टोट सेट्स",
    hi: "हाथ से छपे कॉटन टोट सेट",
    kn: "ಕೈಯಿಂದ ಮುದ್ರಿಸಿದ ಹತ್ತಿ ಟೋಟ್ ಸೆಟ್‌ಗಳು",
  },
  "cotton tote sets": {
    mr: "कॉटन टोट बॅग सेट्स",
    hi: "कॉटन टोट बैग सेट",
    kn: "ಹತ್ತಿ ಟೋಟ್ ಬ್ಯಾಗ್ ಸೆಟ್‌ಗಳು",
  },
  "cotton tote bags": {
    mr: "कॉटन टोट बॅग्स",
    hi: "कॉटन टोट बैग्स",
    kn: "ಹತ್ತಿ ಟೋಟ್ ಬ್ಯಾಗ್‌ಗಳು",
  },
  "mango pickle jars & spice blends": {
    mr: "आंबा लोणचे बरण्या व मसाले",
    hi: "आम अचार जार और मसाले",
    kn: "ಮಾವಿನಕಾಯಿ ಉಪ್ಪಿನಕಾಯಿ ಜಾರ್‌ಗಳು ಮತ್ತು ಮಸಾಲೆಗಳು",
  },
  "mango pickle & roasted masala jars": {
    mr: "आंबा लोणचे व भाजलेला मसाला बरण्या",
    hi: "आम अचार और भुना मसाला जार",
    kn: "ಮಾವಿನಕಾಯಿ ಉಪ್ಪಿನಕಾಯಿ ಮತ್ತು ಹುರಿದ ಮಸಾಲಾ ಜಾರ್‌ಗಳು",
  },
  "500g mango pickle glass jars": {
    mr: "५०० ग्रॅम आंबा लोणचे काचेच्या बरण्या",
    hi: "500 ग्राम आम अचार कांच के जार",
    kn: "500 ಗ್ರಾಂ ಮಾವಿನಕಾಯಿ ಉಪ್ಪಿನಕಾಯಿ ಗಾಜಿನ ಜಾರ್‌ಗಳು",
  },
  "hand-painted terracotta planters": {
    mr: "हाताने रंगवलेल्या टेराकोटा कुंड्या",
    hi: "हाथ से रंगे टेराकोटा गमले",
    kn: "ಕೈಯಿಂದ ಬಣ್ಣ ಹಚ್ಚಿದ ಟೆರಾಕೋಟಾ ಕುಂಡಗಳು",
  },
  "hand-painted terracotta festival planters": {
    mr: "हाताने रंगवलेल्या सणासुदीच्या टेराकोटा कुंड्या",
    hi: "हाथ से रंगे उत्सव टेराकोटा गमले",
    kn: "ಕೈಯಿಂದ ಬಣ್ಣ ಹಚ್ಚಿದ ಹಬ್ಬದ ಟೆರಾಕೋಟಾ ಕುಂಡಗಳು",
  },
  "roasted millet snack packs": {
    mr: "भाजलेली बाजरी स्नॅक पॅकेट्स",
    hi: "भुने बाजरा स्नैक पैक",
    kn: "ಹುರಿದ ಸಿರಿಧಾನ್ಯದ ತಿಂಡಿ ಪ್ಯಾಕ್‌ಗಳು",
  },
  "millet snack packs": {
    mr: "बाजरी स्नॅक पॅकेट्स",
    hi: "बाजरा स्नैक पैक",
    kn: "ಸಿರಿಧಾನ್ಯದ ತಿಂಡಿ ಪ್ಯಾಕ್‌ಗಳು",
  },
  "new shg bulk order": {
    mr: "नवीन बचत गट मोठी ऑर्डर",
    hi: "नया समूह थोक ऑर्डर",
    kn: "ಹೊಸ ಸ್ವಸಹಾಯ ಸಂಘದ ಬೃಹತ್ ಆರ್ಡರ್",
  },
  "shg order": {
    mr: "बचत गट ऑर्डर",
    hi: "समूह ऑर्डर",
    kn: "ಸ್ವಸಹಾಯ ಸಂಘದ ಆರ್ಡರ್",
  },
};

const BUYER_NAME_TRANSLATIONS: Record<string, Record<Exclude<Locale, "en">, string>> = {
  "district craft emporium": {
    mr: "जिल्हा हस्तकला एम्पोरियम",
    hi: "जिला हस्तशिल्प एम्पोरियम",
    kn: "ಜಿಲ್ಲಾ ಕರಕುಶಲ ಎಂಪೋರಿಯಂ",
  },
  "sahyadri agro co-op": {
    mr: "सह्याद्री ॲग्रो को-ऑप",
    hi: "सह्याद्री एग्रो को-ऑप",
    kn: "ಸಹ್ಯಾದ್ರಿ ಆಗ್ರೋ ಕೋ-ಆಪ್",
  },
  "kala gram craft collective": {
    mr: "कला ग्राम हस्तकला समूह",
    hi: "कला ग्राम शिल्प समूह",
    kn: "ಕಲಾ ಗ್ರಾಮ ಕರಕುಶಲ ಸಮೂಹ",
  },
  "regional nutrition program": {
    mr: "प्रादेशिक पोषण प्रकल्प",
    hi: "क्षेत्रीय पोषण कार्यक्रम",
    kn: "ಪ್ರಾದೇಶಿಕ ಪೋಷಣಾ ಕಾರ್ಯಕ್ರಮ",
  },
  "sahyadri eco retail": {
    mr: "सह्याद्री इको रिटेल",
    hi: "सह्याद्री इको रिटेल",
    kn: "ಸಹ್ಯಾದ್ರಿ ಇಕೋ ರಿಟೇಲ್",
  },
  "sahyadri retail": {
    mr: "सह्याद्री रिटेल",
    hi: "सह्याद्री रिटेल",
    kn: "ಸಹ್ಯಾದ್ರಿ ರಿಟೇಲ್",
  },
  "janseva co-op store": {
    mr: "जनसेवा सहकारी भांडार",
    hi: "जनसेवा सहकारी भंडार",
    kn: "ಜನಸೇವಾ ಸಹಕಾರಿ ಮಳಿಗೆ",
  },
};

export function findStaticOrderTitleTranslation(
  raw: string,
  locale: Locale
): string | null {
  if (locale === "en") return raw;
  const key = raw.trim().toLowerCase();
  return ORDER_TITLE_TRANSLATIONS[key]?.[locale] ?? null;
}

export function localizeOrderTitle(raw: string, locale: Locale): string {
  return findStaticOrderTitleTranslation(raw, locale) ?? raw;
}

export function findStaticBuyerNameTranslation(
  raw: string,
  locale: Locale
): string | null {
  if (locale === "en") return raw;
  const key = raw.trim().toLowerCase();
  return BUYER_NAME_TRANSLATIONS[key]?.[locale] ?? null;
}

export function localizeBuyerName(raw: string, locale: Locale): string {
  return findStaticBuyerNameTranslation(raw, locale) ?? raw;
}

export function localizeCategoryLabel(raw: string, locale: Locale): string {
  const key = raw.trim().toLowerCase();
  return CATEGORY_TRANSLATIONS[key]?.[locale] ?? raw;
}

export function localizeUnitLabel(raw: string, locale: Locale): string {
  const key = raw.trim().toLowerCase();
  return UNIT_TRANSLATIONS[key]?.[locale] ?? raw;
}

export function findStaticBlockReasonTranslation(
  reason: string,
  locale: Locale
): string | null {
  const trimmed = reason.trim();
  if (/^awaiting shg member quorum approval\.?$/i.test(trimmed)) {
    if (locale === "en") return "Group Votes Needed before release.";
    if (locale === "kn") {
      return "ಬಿಡುಗಡೆಯ ಮೊದಲು ಸ್ವಸಹಾಯ ಸಂಘದ ಸದಸ್ಯರ ಬಹುಮತ ಅನುಮೋದನೆಗಾಗಿ ಕಾಯಲಾಗುತ್ತಿದೆ.";
    }
    return locale === "mr"
      ? "बचत गट सदस्यांच्या बहुमत मंजुरीची प्रतीक्षा आहे."
      : "स्वयं सहायता समूह सदस्यों की बहुमत मंजूरी की प्रतीक्षा है।";
  }
  const reworkInspectMatch = trimmed.match(
    /^(\d+)\s+units awaiting rework re-inspection\.?$/i
  );
  if (reworkInspectMatch) {
    const count = reworkInspectMatch[1];
    if (locale === "en") return `${count} units awaiting fix & re-check.`;
    if (locale === "kn") {
      return `${count} ಘಟಕಗಳು ಸರಿಪಡಿಸಿದ ನಂತರ ಮರು-ಪರಿಶೀಲನೆಗಾಗಿ ಕಾಯುತ್ತಿವೆ.`;
    }
    return locale === "mr"
      ? `${count} नग दुरुस्तीनंतर पुन्हा तपासणीसाठी प्रतीक्षेत आहेत.`
      : `${count} इकाइयां सुधार के बाद पुनः जांच की प्रतीक्षा में हैं।`;
  }
  if (locale === "en") return reason;
  const shortMatch = trimmed.match(
    /^accepted quantity\s*\((\d+)\s*\/\s*(\d+)\)\s*is short of target\.?$/i
  );
  if (shortMatch) {
    const [, done, total] = shortMatch;
    if (locale === "kn") {
      return `ಸ್ವೀಕರಿಸಿದ ಪ್ರಮಾಣ (${done}/${total}) ಗುರಿಗಿಂತ ಕಡಿಮೆಯಿದೆ.`;
    }
    return locale === "mr"
      ? `मंजूर नग (${done}/${total}) उद्दिष्टापेक्षा कमी आहेत.`
      : `स्वीकृत मात्रा (${done}/${total}) लक्ष्य से कम है।`;
  }
  const packMatch = trimmed.match(/^(\d+)\s+units still to be packed and logged\.?$/i);
  if (packMatch) {
    const count = packMatch[1];
    if (locale === "kn") {
      return `${count} ಘಟಕಗಳನ್ನು ಇನ್ನೂ ಪ್ಯಾಕ್ ಮಾಡಿ ದಾಖಲಿಸಬೇಕಾಗಿದೆ.`;
    }
    return locale === "mr"
      ? `${count} नग अजून पॅक करून नोंदवायचे बाकी आहेत.`
      : `${count} इकाइयां अभी पैक और दर्ज होना बाकी हैं।`;
  }
  const reworkMatch = trimmed.match(/^(\d+)\s+units marked for label rework before dispatch\.?$/i);
  if (reworkMatch) {
    const count = reworkMatch[1];
    if (locale === "kn") {
      return `ರವಾನೆಗೂ ಮುನ್ನ ${count} ಘಟಕಗಳನ್ನು ಲೇಬಲ್ ಸರಿಪಡಿಸುವಿಕೆಗಾಗಿ ಗುರುತಿಸಲಾಗಿದೆ.`;
    }
    return locale === "mr"
      ? `माल पाठवण्यापूर्वी ${count} नगांचे लेबल दुरुस्तीसाठी ठेवले आहेत.`
      : `डिस्पैच से पहले ${count} इकाइयां लेबल सुधार के लिए चिह्नित हैं।`;
  }
  if (/waiting for group approval to begin work/i.test(trimmed)) {
    if (locale === "kn") {
      return "ಕೆಲಸ ಪ್ರಾರಂಭಿಸಲು ಗುಂಪಿನ ಅನುಮೋದನೆಗಾಗಿ ಕಾಯಲಾಗುತ್ತಿದೆ.";
    }
    return locale === "mr"
      ? "काम सुरू करण्यासाठी गटाच्या मंजुरीची प्रतीक्षा आहे."
      : "काम शुरू करने के लिए समूह की मंजूरी की प्रतीक्षा है।";
  }
  return null;
}

export function localizeBlockReason(reason: string, locale: Locale): string {
  return findStaticBlockReasonTranslation(reason, locale) ?? reason;
}

export function localizePayoutExplanation(
  item: MemberPayoutItem,
  unitLabel: string,
  locale: Locale
): string {
  if (locale === "en") {
    return formatInrAmountsInText(
      item.plain_explanation ||
        `You completed ${item.accepted_quantity} accepted ${unitLabel} at ${formatInrAmount(
          item.piece_rate
        )} each, for a net payout of ${formatInrAmount(item.net_payout)}.`
    );
  }

  const bonusNum = Number(item.bonus || 0);
  const deductionsNum = Number(item.deductions || 0);
  const hasBonus = Number.isFinite(bonusNum) && bonusNum > 0;
  const hasDeductions = Number.isFinite(deductionsNum) && deductionsNum > 0;

  if (locale === "mr") {
    const parts: string[] = [
      `तुम्ही तपासणीत मंजूर झालेले ${item.accepted_quantity} ${unitLabel} प्रत्येकी ${formatInrAmount(
        item.piece_rate
      )} दराने पूर्ण केले (${formatInrAmount(
        item.grade_a_pay ?? item.gross_piece_earnings
      )}).`,
    ];
    if (item.rework_quantity > 0) {
      const heldPart = item.rework_held_potential
        ? ` (सध्या ₹०.०० रोखलेले; दुरुस्तीनंतर ${formatInrAmount(item.rework_held_potential)} मिळतील)`
        : "";
      parts.push(`${item.rework_quantity} ${unitLabel} दुरुस्तीसाठी बाकी आहेत${heldPart}.`);
    }
    if (item.rejected_quantity > 0) {
      const eligible = item.stipend_eligible_rejected ?? item.rejected_quantity;
      const stipendAmt = item.rejected_stipend_pay ?? "0.00";
      parts.push(
        `${eligible}/${item.rejected_quantity} नाकारलेल्या नगांवर १०% कष्ट मानधन = ${formatInrAmount(
          stipendAmt
        )}.`
      );
      if ((item.uncapped_excess_rejected ?? 0) > 0) {
        parts.push(`मर्यादेबाहेरील ${item.uncapped_excess_rejected} नग = ₹०.००.`);
      }
    }
    if (hasBonus) {
      parts.push(`बोनस: ${formatInrAmount(item.bonus)}.`);
    }
    parts.push(
      hasDeductions ? `कपात: ${formatInrAmount(item.deductions)}.` : "शून्य कपात."
    );
    parts.push(`आता एकूण देय मोबदला: ${formatInrAmount(item.net_payout)}.`);
    return parts.join(" ");
  }

  if (locale === "kn") {
    const parts: string[] = [
      `ಪರಿಶೀಲನೆಯಲ್ಲಿ ಅನುಮೋದಿಸಲಾದ ${item.accepted_quantity} ${unitLabel} ಅನ್ನು ತಲಾ ${formatInrAmount(
        item.piece_rate
      )} ದರದಲ್ಲಿ ಪೂರ್ಣಗೊಳಿಸಿದ್ದೀರಿ (${formatInrAmount(
        item.grade_a_pay ?? item.gross_piece_earnings
      )}).`,
    ];
    if (item.rework_quantity > 0) {
      const heldPart = item.rework_held_potential
        ? ` (ಪ್ರಸ್ತುತ ₹0.00 ತಡೆಹಿಡಿಯಲಾಗಿದೆ; ಸರಿಪಡಿಸಿದ ನಂತರ ${formatInrAmount(item.rework_held_potential)} ಸಿಗುತ್ತದೆ)`
        : "";
      parts.push(`${item.rework_quantity} ${unitLabel} ಸರಿಪಡಿಸಲು ಬಾಕಿ ಇವೆ${heldPart}.`);
    }
    if (item.rejected_quantity > 0) {
      const eligible = item.stipend_eligible_rejected ?? item.rejected_quantity;
      const stipendAmt = item.rejected_stipend_pay ?? "0.00";
      parts.push(
        `${eligible}/${item.rejected_quantity} ತಿರಸ್ಕೃತ ಘಟಕಗಳ ಮೇಲೆ 10% ಶ್ರಮ ಭತ್ಯೆ = ${formatInrAmount(
          stipendAmt
        )}.`
      );
      if ((item.uncapped_excess_rejected ?? 0) > 0) {
        parts.push(`ಮಿತಿಯನ್ನು ಮೀರಿದ ${item.uncapped_excess_rejected} ಘಟಕಗಳು = ₹0.00.`);
      }
    }
    if (hasBonus) {
      parts.push(`ಬೋನಸ್: ${formatInrAmount(item.bonus)}.`);
    }
    parts.push(
      hasDeductions ? `ಕಡಿತ: ${formatInrAmount(item.deductions)}.` : "ಯಾವುದೇ ಕಡಿತವಿಲ್ಲ."
    );
    parts.push(`ಈಗ ಪಾವತಿಸಬೇಕಾದ ಒಟ್ಟು ನಿವ್ವಳ ಮೊತ್ತ: ${formatInrAmount(item.net_payout)}.`);
    return parts.join(" ");
  }

  const parts: string[] = [
    `आपने जांच में स्वीकृत ${item.accepted_quantity} ${unitLabel} प्रति इकाई ${formatInrAmount(
      item.piece_rate
    )} की दर से पूरे किए (${formatInrAmount(
      item.grade_a_pay ?? item.gross_piece_earnings
    )})।`,
  ];
  if (item.rework_quantity > 0) {
    const heldPart = item.rework_held_potential
      ? ` (अभी ₹0.00 रोके गए; ठीक होने पर ${formatInrAmount(item.rework_held_potential)} मिलेंगे)`
      : "";
    parts.push(`${item.rework_quantity} ${unitLabel} सुधार के लिए बाकी हैं${heldPart}।`);
  }
  if (item.rejected_quantity > 0) {
    const eligible = item.stipend_eligible_rejected ?? item.rejected_quantity;
    const stipendAmt = item.rejected_stipend_pay ?? "0.00";
    parts.push(
      `${eligible}/${item.rejected_quantity} अस्वीकृत इकाइयों पर 10% श्रम भत्ता = ${formatInrAmount(
        stipendAmt
      )}।`
    );
    if ((item.uncapped_excess_rejected ?? 0) > 0) {
      parts.push(`सीमा से अधिक ${item.uncapped_excess_rejected} इकाइयां = ₹0.00।`);
    }
  }
  if (hasBonus) {
    parts.push(`बोनस: ${formatInrAmount(item.bonus)}।`);
  }
  parts.push(
    hasDeductions ? `कटौती: ${formatInrAmount(item.deductions)}।` : "कोई कटौती नहीं।"
  );
  parts.push(`अभी कुल शुद्ध भुगतान: ${formatInrAmount(item.net_payout)}।`);
  return parts.join(" ");
}

const MOCK_PROPOSAL_TRANSLATIONS: Record<
  string,
  Record<
    Locale,
    Pick<Proposal, "title" | "summary" | "plainExplanation" | "warnings">
  >
> = {
  "30000000-0000-4000-8000-000000000301": {
    en: {
      title: "Suggested Quote for 100 Cotton Tote Sets",
      summary:
        "100 sets: Fabric ₹80.00/unit, Labour ₹7,000.00, Packaging ₹500.00, Transport ₹500.00, Overhead ₹1,000.00.",
      plainExplanation:
        "Group profit: ₹3,400.00 after fair wages & costs (₹204.00/set at 20% markup).",
      warnings: [
        "Buyer offer is ₹1,400.00 below target — still covers cost, but lowers group profit.",
      ],
    },
    mr: {
      title: "१०० कॉटन टोट सेट्ससाठी सुचवलेला दर",
      summary:
        "१०० सेट्स: कापड ₹80.00/नग, मजुरी ₹7,000.00, पॅकिंग ₹500.00, वाहतूक ₹500.00, इतर खर्च ₹1,000.00.",
      plainExplanation:
        "रास्त मजुरी व खर्चानंतर गटाचा नफा: ₹3,400.00 (₹204.00/सेट).",
      warnings: [
        "खरेदीदाराची ऑफर लक्ष्य दरापेक्षा ₹1,400.00 कमी आहे — खर्च भागतो, पण गटाचा नफा कमी होतो.",
      ],
    },
    hi: {
      title: "100 कॉटन टोट सेट्स के लिए सुझाई गई कीमत",
      summary:
        "100 सेट: कपड़ा ₹80.00/इकाई, मजदूरी ₹7,000.00, पैकिंग ₹500.00, परिवहन ₹500.00, ऊपरी खर्च ₹1,000.00।",
      plainExplanation:
        "उचित मजदूरी और लागत के बाद समूह लाभ: ₹3,400.00 (₹204.00/सेट)।",
      warnings: [
        "खरीदार का ऑफर लक्ष्य कीमत से ₹1,400.00 कम है — लागत निकल आती है, पर समूह लाभ घटता है।",
      ],
    },
    kn: {
      title: "100 ಹತ್ತಿ ಟೋಟ್ ಸೆಟ್‌ಗಳಿಗೆ ಸೂಚಿಸಿದ ದರ",
      summary:
        "100 ಸೆಟ್‌ಗಳು: ಬಟ್ಟೆ ₹80.00/ಘಟಕ, ಕೂಲಿ ₹7,000.00, ಪ್ಯಾಕೇಜಿಂಗ್ ₹500.00, ಸಾರಿಗೆ ₹500.00, ಇತರೆ ವೆಚ್ಚ ₹1,000.00.",
      plainExplanation:
        "ನ್ಯಾಯಯುತ ಕೂಲಿ ಮತ್ತು ವೆಚ್ಚಗಳ ನಂತರ ಗುಂಪಿನ ಲಾಭ: ₹3,400.00 (20% ಮಾರ್ಕಪ್‌ನಲ್ಲಿ ₹204.00/ಸೆಟ್).",
      warnings: [
        "ಖರೀದಿದಾರರ ಕೊಡುಗೆ ಗುರಿಗಿಂತ ₹1,400.00 ಕಡಿಮೆಯಿದೆ — ವೆಚ್ಚ ಭರಿಸುತ್ತದೆ, ಆದರೆ ಗುಂಪಿನ ಲಾಭ ಕಡಿಮೆಯಾಗುತ್ತದೆ.",
      ],
    },
  },
  "30000000-0000-4000-8000-000000000302": {
    en: {
      title: "Suggested Quote for 90 Terracotta Planters",
      summary:
        "90 pieces: Clay & natural pigments, Kiln fuel, Packaging, Fair wages (6 members).",
      plainExplanation: "Group profit: ₹3,150.00 after fair wages & costs",
      warnings: [
        "Buyer offer is ₹1,250.00 below target — still covers cost, but lowers group profit.",
      ],
    },
    mr: {
      title: "९० टेराकोटा कुंड्यांसाठी सुचवलेला दर",
      summary:
        "९० नग: माती व नैसर्गिक रंग, भट्टीचे इंधन, पॅकिंग, रास्त मजुरी (६ सदस्य).",
      plainExplanation: "रास्त मजुरी व खर्चानंतर गटाचा नफा: ₹3,150.00",
      warnings: [
        "खरेदीदाराची ऑफर लक्ष्य दरापेक्षा ₹1,250.00 कमी आहे — खर्च भागतो, पण गटाचा नफा कमी होतो.",
      ],
    },
    hi: {
      title: "90 टेराकोटा गमलों के लिए सुझाई गई कीमत",
      summary:
        "90 पीस: मिट्टी व प्राकृतिक रंग, भट्ठी ईंधन, पैकिंग, उचित मजदूरी (6 सदस्य)।",
      plainExplanation: "उचित मजदूरी और लागत के बाद समूह लाभ: ₹3,150.00",
      warnings: [
        "खरीदार का ऑफर लक्ष्य कीमत से ₹1,250.00 कम है — लागत निकल आती है, पर समूह लाभ घटता है।",
      ],
    },
    kn: {
      title: "90 ಟೆರಾಕೋಟಾ ಕುಂಡಗಳಿಗೆ ಸೂಚಿಸಿದ ದರ",
      summary:
        "90 ಪೀಸ್‌ಗಳು: ಮಣ್ಣು ಮತ್ತು ನೈಸರ್ಗಿಕ ಬಣ್ಣಗಳು, ಆವಿಗೆ ಇಂಧನ, ಪ್ಯಾಕೇಜಿಂಗ್, ನ್ಯಾಯಯುತ ಕೂಲಿ (6 ಸದಸ್ಯರು).",
      plainExplanation: "ನ್ಯಾಯಯುತ ಕೂಲಿ ಮತ್ತು ವೆಚ್ಚಗಳ ನಂತರ ಗುಂಪಿನ ಲಾಭ: ₹3,150.00",
      warnings: [
        "ಖರೀದಿದಾರರ ಕೊಡುಗೆ ಗುರಿಗಿಂತ ₹1,250.00 ಕಡಿಮೆಯಿದೆ — ವೆಚ್ಚ ಭರಿಸುತ್ತದೆ, ಆದರೆ ಗುಂಪಿನ ಲಾಭ ಕಡಿಮೆಯಾಗುತ್ತದೆ.",
      ],
    },
  },
  "30000000-0000-4000-8000-000000000303": {
    en: {
      title: "Work Split for Mango Pickle & Spice Jars",
      summary:
        "Balanced jar filling, sealing, and weighing across 4 available members.",
      plainExplanation:
        "Leaves 20% capacity buffer per member before the 12 Dec deadline.",
      warnings: [],
    },
    mr: {
      title: "आंबा लोणचे व मसाला बरण्यांसाठी काम वाटप",
      summary:
        "४ उपलब्ध सदस्यांमध्ये बरण्या भरणे, सीलिंग आणि वजन यांचे संतुलित वाटप.",
      plainExplanation:
        "१२ डिसेंबरच्या अंतिम मुदतीपूर्वी प्रत्येक सदस्याकडे २०% राखीव क्षमता ठेवली आहे.",
      warnings: [],
    },
    hi: {
      title: "आम अचार और मसाला जार के लिए कार्य बंटवारा",
      summary:
        "4 उपलब्ध सदस्यों के बीच जार भरने, सील करने और वजन करने का संतुलित बंटवारा।",
      plainExplanation:
        "12 दिसंबर की समयसीमा से पहले प्रत्येक सदस्य के लिए 20% अतिरिक्त क्षमता रखी गई है।",
      warnings: [],
    },
    kn: {
      title: "ಮಾವಿನಕಾಯಿ ಉಪ್ಪಿನಕಾಯಿ ಮತ್ತು ಮಸಾಲೆ ಜಾರ್‌ಗಳಿಗೆ ಕೆಲಸ ಹಂಚಿಕೆ",
      summary:
        "ಲಭ್ಯವಿರುವ 4 ಸದಸ್ಯರ ನಡುವೆ ಜಾರ್ ತುಂಬುವುದು, ಸೀಲಿಂಗ್ ಮತ್ತು ತೂಕ ಮಾಡುವ ಸಮತೋಲಿತ ಹಂಚಿಕೆ.",
      plainExplanation:
        "ಡಿಸೆಂಬರ್ 12 ರ ಅಂತಿಮ ದಿನಾಂಕದ ಮೊದಲು ಪ್ರತಿ ಸದಸ್ಯರಿಗೆ 20% ಹೆಚ್ಚುವರಿ ಸಾಮರ್ಥ್ಯದ ಬಫರ್ ಇರಿಸಲಾಗಿದೆ.",
      warnings: [],
    },
  },
  "30000000-0000-4000-8000-000000000401": {
    en: {
      title: "Suggested Quote for 60 Millet Snack Packs",
      summary:
        "60 packs: Grains & spices, Roasting, Packaging, Fair member wages.",
      plainExplanation:
        "Group profit: ₹1,800.00 after fair wages & costs (₹150.00/pack).",
      warnings: [],
    },
    mr: {
      title: "६० बाजरी स्नॅक पॅकेट्ससाठी सुचवलेला दर",
      summary:
        "६० पॅकेट्स: धान्य व मसाले, भाजणी, पॅकिंग, रास्त मजुरी.",
      plainExplanation:
        "रास्त मजुरी व खर्चानंतर गटाचा नफा: ₹1,800.00 (₹150.00/पॅकेट).",
      warnings: [],
    },
    hi: {
      title: "60 बाजरा स्नैक पैक के लिए सुझाई गई कीमत",
      summary:
        "60 पैक: अनाज व मसाले, भुनाई, पैकिंग, उचित सदस्य मजदूरी।",
      plainExplanation:
        "उचित मजदूरी और लागत के बाद समूह लाभ: ₹1,800.00 (₹150.00/पैक)।",
      warnings: [],
    },
    kn: {
      title: "60 ಸಿರಿಧಾನ್ಯದ ತಿಂಡಿ ಪ್ಯಾಕ್‌ಗಳಿಗೆ ಸೂಚಿಸಿದ ದರ",
      summary:
        "60 ಪ್ಯಾಕ್‌ಗಳು: ಧಾನ್ಯಗಳು ಮತ್ತು ಮಸಾಲೆಗಳು, ಹುರಿಯುವುದು, ಪ್ಯಾಕೇಜಿಂಗ್, ನ್ಯಾಯಯುತ ಸದಸ್ಯರ ಕೂಲಿ.",
      plainExplanation:
        "ನ್ಯಾಯಯುತ ಕೂಲಿ ಮತ್ತು ವೆಚ್ಚಗಳ ನಂತರ ಗುಂಪಿನ ಲಾಭ: ₹1,800.00 (₹150.00/ಪ್ಯಾಕ್).",
      warnings: [],
    },
  },
  "33333333-3333-4333-8333-333333333301": {
    en: {
      title: "Suggested Quote for 90 Terracotta Planters",
      summary:
        "90 pieces: Clay & natural pigments, Kiln fuel, Safe packaging, Fair wages (6 members).",
      plainExplanation: "Group profit: ₹3,150.00 after fair wages & costs",
      warnings: [
        "Buyer offer is ₹1,250.00 below target — still covers cost, but lowers group profit.",
      ],
    },
    mr: {
      title: "९० टेराकोटा कुंड्यांसाठी सुचवलेला दर",
      summary:
        "९० नग: माती व नैसर्गिक रंग, भट्टीचे इंधन, सुरक्षित पॅकिंग, रास्त मजुरी (६ सदस्य).",
      plainExplanation: "रास्त मजुरी व खर्चानंतर गटाचा नफा: ₹3,150.00",
      warnings: [
        "खरेदीदाराची ऑफर लक्ष्य दरापेक्षा ₹1,250.00 कमी आहे — खर्च भागतो, पण गटाचा नफा कमी होतो.",
      ],
    },
    hi: {
      title: "90 टेराकोटा गमलों के लिए सुझाई गई कीमत",
      summary:
        "90 पीस: मिट्टी व प्राकृतिक रंग, भट्ठी ईंधन, सुरक्षित पैकिंग, उचित मजदूरी (6 सदस्य)।",
      plainExplanation: "उचित मजदूरी और लागत के बाद समूह लाभ: ₹3,150.00",
      warnings: [
        "खरीदार का ऑफर लक्ष्य कीमत से ₹1,250.00 कम है — लागत निकल आती है, पर समूह लाभ घटता है।",
      ],
    },
    kn: {
      title: "90 ಟೆರಾಕೋಟಾ ಕುಂಡಗಳಿಗೆ ಸೂಚಿಸಿದ ದರ",
      summary:
        "90 ಪೀಸ್‌ಗಳು: ಮಣ್ಣು ಮತ್ತು ನೈಸರ್ಗಿಕ ಬಣ್ಣಗಳು, ಆವಿಗೆ ಇಂಧನ, ಸುರಕ್ಷಿತ ಪ್ಯಾಕೇಜಿಂಗ್, ನ್ಯಾಯಯುತ ಕೂಲಿ (6 ಸದಸ್ಯರು).",
      plainExplanation: "ನ್ಯಾಯಯುತ ಕೂಲಿ ಮತ್ತು ವೆಚ್ಚಗಳ ನಂತರ ಗುಂಪಿನ ಲಾಭ: ₹3,150.00",
      warnings: [
        "ಖರೀದಿದಾರರ ಕೊಡುಗೆ ಗುರಿಗಿಂತ ₹1,250.00 ಕಡಿಮೆಯಿದೆ — ವೆಚ್ಚ ಭರಿಸುತ್ತದೆ, ಆದರೆ ಗುಂಪಿನ ಲಾಭ ಕಡಿಮೆಯಾಗುತ್ತದೆ.",
      ],
    },
  },
  "33333333-3333-4333-8333-333333333302": {
    en: {
      title: "Release Payout for Cotton Tote Sets",
      summary:
        "All 100 sets passed quality check and buyer payment is received. Ready for group approval.",
      plainExplanation:
        "Total net payout across 3 members: ₹14,200.00 (accepted units only).",
      warnings: [],
    },
    mr: {
      title: "कॉटन टोट बॅग सेट्सचे पेमेंट मोकळे करा",
      summary:
        "सर्व १०० सेट्स गुणवत्ता तपासणीत पास झाले आहेत आणि खरेदीदाराचे पेमेंट आले आहे. मोबदला देण्यासाठी गटाच्या अंतिम मंजुरीची प्रतीक्षा आहे.",
      plainExplanation:
        "फक्त मंजूर सेट्सनुसार ३ सदस्यांचा एकूण निव्वळ मोबदला ₹14,200.00 आहे.",
      warnings: [],
    },
    hi: {
      title: "कॉटन टोट सेट्स के लिए भुगतान जारी करें",
      summary:
        "सभी 100 सेट गुणवत्ता जांच में पास हो चुके हैं और खरीदार का भुगतान आ गया है। भुगतान जारी करने के लिए अंतिम समूह मंजूरी की प्रतीक्षा है।",
      plainExplanation:
        "केवल स्वीकृत सेट्स के आधार पर 3 सदस्यों का कुल शुद्ध भुगतान ₹14,200.00 है।",
      warnings: [],
    },
    kn: {
      title: "ಹತ್ತಿ ಟೋಟ್ ಸೆಟ್‌ಗಳಿಗೆ ಪಾವತಿ ಬಿಡುಗಡೆ ಮಾಡಿ",
      summary:
        "ಎಲ್ಲಾ 100 ಸೆಟ್‌ಗಳು ಗುಣಮಟ್ಟ ಪರಿಶೀಲನೆಯಲ್ಲಿ ತೇರ್ಗಡೆಯಾಗಿವೆ ಮತ್ತು ಖರೀದಿದಾರರ ಪಾವತಿ ಬಂದಿದೆ. ಗುಂಪಿನ ಅನುಮೋದನೆಗೆ ಸಿದ್ಧವಾಗಿದೆ.",
      plainExplanation:
        "3 ಸದಸ್ಯರ ಒಟ್ಟು ನಿವ್ವಳ ಪಾವತಿ: ₹14,200.00 (ಅನುಮೋದಿತ ಘಟಕಗಳಿಗೆ ಮಾತ್ರ).",
      warnings: [],
    },
  },
  "33333333-3333-4333-8333-333333333303": {
    en: {
      title: "Balanced Work Split for Pickle & Spice Order",
      summary:
        "Preparation, jar sanitizing, and spice packing split across 5 members based on available hours.",
      plainExplanation:
        "Leaves at least 20% time buffer per member before the delivery date.",
      warnings: [],
    },
    mr: {
      title: "लोणचे व मसाला ऑर्डरसाठी संतुलित काम वाटप",
      summary:
        "या आठवड्यातील उपलब्ध वेळ लक्षात घेऊन ५ सदस्यांमध्ये पूर्वतयारी, बरण्या निर्जंतुकीकरण आणि मसाला पॅकिंग वाटून दिले आहे.",
      plainExplanation:
        "वितरण तारखेपूर्वी कोणावरही जादा भार येऊ नये म्हणून प्रत्येक सदस्याकडे किमान २०% राखीव वेळ ठेवली आहे.",
      warnings: [],
    },
    hi: {
      title: "अचार और मसाला ऑर्डर के लिए संतुलित कार्य बंटवारा",
      summary:
        "इस सप्ताह के उपलब्ध समय के अनुसार 5 सदस्यों में तैयारी, जार स्वच्छता और मसाला पैकिंग का काम बांटा गया है।",
      plainExplanation:
        "डिलीवरी तिथि से पहले किसी पर अतिरिक्त बोझ न पड़े, इसलिए हर सदस्य के पास कम से कम 20% अतिरिक्त समय रखा गया है।",
      warnings: [],
    },
    kn: {
      title: "ಉಪ್ಪಿನಕಾಯಿ ಮತ್ತು ಮಸಾಲೆ ಆರ್ಡರ್‌ಗೆ ಸಮತೋಲಿತ ಕೆಲಸ ಹಂಚಿಕೆ",
      summary:
        "ಲಭ್ಯವಿರುವ ಗಂಟೆಗಳ ಆಧಾರದ ಮೇಲೆ 5 ಸದಸ್ಯರ ನಡುವೆ ಪೂರ್ವಸಿದ್ಧತೆ, ಜಾರ್ ಶುಚಿಗೊಳಿಸುವಿಕೆ ಮತ್ತು ಮಸಾಲೆ ಪ್ಯಾಕಿಂಗ್ ಹಂಚಲಾಗಿದೆ.",
      plainExplanation:
        "ವಿತರಣಾ ದಿನಾಂಕದ ಮೊದಲು ಪ್ರತಿ ಸದಸ್ಯರಿಗೆ ಕನಿಷ್ಠ 20% ಸಮಯದ ಬಫರ್ ಇರಿಸಲಾಗಿದೆ.",
      warnings: [],
    },
  },
};

function cleanProposalTitle(title: string): string {
  const cleaned = title
    .replace(/^Golden\s+Fair-Price\s+Quote\s+for\s+/i, "Suggested Quote for ")
    .replace(/^Golden\s+/i, "");
  return formatInrAmountsInText(cleaned);
}

function cleanProposalWarning(
  warning: string,
  proposal: Proposal,
  locale: Locale
): string {
  const rec = Number(proposal.recommendedPrice);
  const cost = Number(proposal.totalCost);
  const offer = Number(proposal.buyerOffer);
  const isLowOffer =
    /below target|below recommended|below suggested/i.test(warning) &&
    Number.isFinite(rec) &&
    Number.isFinite(offer) &&
    offer < rec;

  if (isLowOffer && Number.isFinite(cost) && offer >= cost) {
    const gap = formatInrAmount(rec - offer);
    if (locale === "mr") {
      return `खरेदीदाराची ऑफर लक्ष्य दरापेक्षा ${gap} कमी आहे — खर्च भागतो, पण गटाचा नफा कमी होतो.`;
    }
    if (locale === "hi") {
      return `खरीदार का ऑफर लक्ष्य कीमत से ${gap} कम है — लागत निकल आती है, पर समूह लाभ घटता है।`;
    }
    if (locale === "kn") {
      return `ಖರೀದಿದಾರರ ಕೊಡುಗೆ ಗುರಿಗಿಂತ ${gap} ಕಡಿಮೆಯಿದೆ — ವೆಚ್ಚ ಭರಿಸುತ್ತದೆ, ಆದರೆ ಗುಂಪಿನ ಲಾಭ ಕಡಿಮೆಯಾಗುತ್ತದೆ.`;
    }
    return `Buyer offer is ${gap} below target — still covers cost, but lowers group profit.`;
  }

  return formatInrAmountsInText(warning);
}

export function extractCostBreakdownPills(summary: string): string[] | null {
  if (!summary) return null;
  const colonMatch = summary.match(/^[^:]{2,45}:\s*(.+?)[.।]?$/);
  const body = colonMatch ? colonMatch[1] : summary;
  if (!colonMatch && !/₹/.test(body)) {
    return null;
  }
  const parts = body
    .split(/,\s+(?![0-9])/)
    .map((part) => formatInrAmountsInText(part.trim().replace(/[.।]+$/, "")))
    .map((part) => part.replace(/^[a-z]/, (c) => c.toUpperCase()))
    .filter(Boolean);
  return parts.length >= 2 ? parts : null;
}

export function localizeProposalContent(proposal: Proposal, locale: Locale): Proposal {
  const match = MOCK_PROPOSAL_TRANSLATIONS[proposal.id]?.[locale];
  if (match) {
    return {
      ...proposal,
      orderName: localizeOrderTitle(proposal.orderName, locale),
      title: match.title,
      summary: formatInrAmountsInText(match.summary),
      plainExplanation: formatInrAmountsInText(match.plainExplanation),
      warnings: match.warnings.map((w) => formatInrAmountsInText(w)),
    };
  }

  let plainExplanation = formatInrAmountsInText(
    proposal.plainExplanation.replace(
      /as collective surplus after fair labour/gi,
      "after fair wages & costs"
    )
  );
  const cost = Number(proposal.totalCost);
  const rec = Number(proposal.recommendedPrice);
  if (
    (proposal.type === "pricing_quote" || proposal.type === "buyer_counter") &&
    Number.isFinite(cost) &&
    Number.isFinite(rec) &&
    cost > 0 &&
    rec > 0 &&
    (/collective surplus|total cost is|suggested price|buyer offered|cost per unit is/i.test(
      proposal.plainExplanation
    ) ||
      !proposal.plainExplanation.trim())
  ) {
    const profit = rec - cost;
    if (profit >= 0) {
      plainExplanation =
        locale === "mr"
          ? `रास्त मजुरी व खर्चानंतर गटाचा नफा: ${formatInrAmount(profit)}`
          : locale === "hi"
          ? `उचित मजदूरी और लागत के बाद समूह लाभ: ${formatInrAmount(profit)}`
          : locale === "kn"
          ? `ನ್ಯಾಯಯುತ ಕೂಲಿ ಮತ್ತು ವೆಚ್ಚಗಳ ನಂತರ ಗುಂಪಿನ ಲಾಭ: ${formatInrAmount(profit)}`
          : `Group profit: ${formatInrAmount(profit)} after fair wages & costs`;
    } else {
      const loss = formatInrAmount(Math.abs(profit));
      plainExplanation =
        locale === "mr"
          ? `खर्चापेक्षा ${loss} तूट`
          : locale === "hi"
          ? `लागत से ${loss} कम`
          : locale === "kn"
          ? `ವೆಚ್ಚಕ್ಕಿಂತ ${loss} ಕಡಿಮೆ`
          : `Below cost by ${loss}`;
    }
  }

  return {
    ...proposal,
    orderName: localizeOrderTitle(proposal.orderName, locale),
    title: cleanProposalTitle(proposal.title),
    summary: formatInrAmountsInText(proposal.summary),
    plainExplanation,
    warnings: proposal.warnings.map((w) =>
      cleanProposalWarning(w, proposal, locale)
    ),
  };
}

export interface OrdersPageCopy {
  pageTitle: string;
  pageSubtitle: string;
  refresh: string;
  closeForm: string;
  recordNewOrder: string;
  loadError: string;
  saveError: string;
  tryAgain: string;
  statusLabels: Record<OrderStatus, string>;
  form: {
    title: string;
    subtitle: string;
    buyerLabel: string;
    buyerPlaceholder: string;
    orderTitleLabel: string;
    orderTitlePlaceholder: string;
    enterpriseTypeLabel: string;
    otherGoodsOption: string;
    otherGoodsDefault: string;
    customCategoryLabel: string;
    customCategoryPlaceholder: string;
    productLabel: string;
    productPlaceholder: string;
    dueDateLabel: string;
    quantityLabel: string;
    unitLabel: string;
    customUnitOption: string;
    customUnitLabel: string;
    customUnitPlaceholder: string;
    customUnitDefault: string;
    quotedValueLabel: string;
    checklistTitle: string;
    defaultCheckLabel: string;
    removeCheckPrefix: string;
    addCheckPlaceholder: string;
    addCheckBtn: string;
    cancel: string;
    saving: string;
    saveOrder: string;
  };
  empty: {
    title: string;
    description: string;
    cta: string;
  };
  details: {
    duePrefix: string;
    buyerPrefix: string;
    orderValue: string;
    workLogged: string;
    qualityAccepted: string;
    itemsTitle: string;
    requiredTag: string;
    openCostCalc: string;
    openQualityInspection: string;
    shareQuote: string;
    buyerMilestoneLink: string;
    openBuyerPortal: string;
    sendLinkViaSms: string;
    copyBuyerLink: string;
    linkCopiedToast: string;
    viewPayoutStatus: string;
    statusPrefix: string;
  };
}

export const ORDERS_PAGE_COPY: Record<Locale, OrdersPageCopy> = {
  en: {
    pageTitle: "Orders",
    pageSubtitle:
      "Leader sets fair price & assigns work → tasks appear for each Member.",
    refresh: "Refresh",
    closeForm: "Close Form",
    recordNewOrder: "Record New Order",
    loadError: "Could not load orders right now. Please try again.",
    saveError: "Could not save order. Please try again.",
    tryAgain: "Try again",
    statusLabels: {
      enquiry: "New Enquiry",
      proposed: "Waiting for Group Approval",
      in_progress: "Work in Progress",
      quality_review: "Quality Check",
      ready_for_dispatch: "Ready to Dispatch",
      completed: "Completed",
    },
    form: {
      title: "Record a Bulk Order",
      subtitle:
        "Works for garments, food products, handmade crafts, or any other enterprise.",
      buyerLabel: "Buyer / Partner Name",
      buyerPlaceholder: "e.g. Janseva Co-op Store",
      orderTitleLabel: "Order Title",
      orderTitlePlaceholder: "e.g. Millet Laddoo & Spice Gift Boxes",
      enterpriseTypeLabel: "Enterprise Type",
      otherGoodsOption: "Other local goods",
      otherGoodsDefault: "Other SHG Goods",
      customCategoryLabel: "Custom Enterprise Label",
      customCategoryPlaceholder: "e.g. Herbal Soaps",
      productLabel: "Product / Batch Item",
      productPlaceholder: "e.g. 250g Spice Jars",
      dueDateLabel: "Target Delivery Date",
      quantityLabel: "Quantity",
      unitLabel: "Unit",
      customUnitOption: "Custom unit…",
      customUnitLabel: "Custom Unit Name",
      customUnitPlaceholder: "e.g. bundles, trays",
      customUnitDefault: "units",
      quotedValueLabel: "Quoted Order Value (₹ INR)",
      checklistTitle: "Order-Specific Quality Checklist",
      defaultCheckLabel: "Visual quality & quantity count verified",
      removeCheckPrefix: "Remove",
      addCheckPlaceholder: "Add a custom quality check for this product…",
      addCheckBtn: "Add Check",
      cancel: "Cancel",
      saving: "Saving…",
      saveOrder: "Save Order",
    },
    empty: {
      title: "No orders recorded yet",
      description:
        "Record your group’s first bulk order to plan pricing, work split, and payouts.",
      cta: "Record First Order",
    },
    details: {
      duePrefix: "Due",
      buyerPrefix: "Buyer",
      orderValue: "Order Value",
      workLogged: "Work Logged",
      qualityAccepted: "Quality Accepted",
      itemsTitle: "Items & Supplied Quality Checks",
      requiredTag: "(Required)",
      openCostCalc: "Open Cost Calculator",
      openQualityInspection: "Open Quality Inspection",
      shareQuote: "Share Quote",
      buyerMilestoneLink: "Buyer Milestone Link",
      openBuyerPortal: "Open Buyer Portal",
      sendLinkViaSms: "Send Link via SMS",
      copyBuyerLink: "Copy Link",
      linkCopiedToast: "Buyer tracking link copied",
      viewPayoutStatus: "View Payout Status",
      statusPrefix: "Status",
    },
  },
  mr: {
    pageTitle: "ऑर्डर्स",
    pageSubtitle:
      "प्रमुख रास्त दर ठरवतात आणि काम वाटतात → प्रत्येक सदस्याकडे स्वतःची कामे दिसतात.",
    refresh: "रिफ्रेश",
    closeForm: "फॉर्म बंद करा",
    recordNewOrder: "नवीन ऑर्डर नोंदवा",
    loadError: "सध्या ऑर्डर्स लोड करता आल्या नाहीत. कृपया पुन्हा प्रयत्न करा.",
    saveError: "ऑर्डर जतन करता आली नाही. कृपया पुन्हा प्रयत्न करा.",
    tryAgain: "पुन्हा प्रयत्न करा",
    statusLabels: {
      enquiry: "नवीन चौकशी",
      proposed: "गट मंजुरीसाठी प्रतीक्षेत",
      in_progress: "काम सुरू आहे",
      quality_review: "गुणवत्ता तपासणी",
      ready_for_dispatch: "पाठवण्यासाठी तयार",
      completed: "पूर्ण",
    },
    form: {
      title: "मोठी ऑर्डर नोंदवा",
      subtitle:
        "कपडे, खाद्यपदार्थ, हस्तकला किंवा इतर कोणत्याही बचत गट व्यवसायासाठी उपयुक्त.",
      buyerLabel: "खरेदीदार / भागीदाराचे नाव",
      buyerPlaceholder: "उदा. जनसेवा सहकारी भांडार",
      orderTitleLabel: "ऑर्डरचे नाव",
      orderTitlePlaceholder: "उदा. नाचणी लाडू व मसाला भेट बॉक्स",
      enterpriseTypeLabel: "व्यवसाय प्रकार",
      otherGoodsOption: "इतर स्थानिक उत्पादने",
      otherGoodsDefault: "इतर बचत गट उत्पादने",
      customCategoryLabel: "व्यवसायाचे नाव लिहा",
      customCategoryPlaceholder: "उदा. हर्बल साबण",
      productLabel: "उत्पादन / बॅच वस्तू",
      productPlaceholder: "उदा. २५० ग्रॅम मसाला बरण्या",
      dueDateLabel: "वितरण अंतिम तारीख",
      quantityLabel: "प्रमाण",
      unitLabel: "मोजमाप एकक",
      customUnitOption: "इतर एकक…",
      customUnitLabel: "नवीन एककाचे नाव",
      customUnitPlaceholder: "उदा. गठ्ठे, ट्रे",
      customUnitDefault: "नग",
      quotedValueLabel: "ऑर्डरची एकूण किंमत (₹ INR)",
      checklistTitle: "ऑर्डरनुसार गुणवत्ता तपासणी यादी",
      defaultCheckLabel: "दिसणारी गुणवत्ता व नग संख्या तपासली",
      removeCheckPrefix: "काढा",
      addCheckPlaceholder: "या उत्पादनासाठी नवीन तपासणी मुद्दा जोडा…",
      addCheckBtn: "मुद्दा जोडा",
      cancel: "रद्द करा",
      saving: "जतन होत आहे…",
      saveOrder: "ऑर्डर जतन करा",
    },
    empty: {
      title: "अद्याप कोणतीही ऑर्डर नोंदवलेली नाही",
      description:
        "दर ठरवण्यासाठी, काम वाटण्यासाठी आणि पेमेंटसाठी गटाची पहिली ऑर्डर नोंदवा.",
      cta: "पहिली ऑर्डर नोंदवा",
    },
    details: {
      duePrefix: "अंतिम तारीख",
      buyerPrefix: "खरेदीदार",
      orderValue: "ऑर्डर रक्कम",
      workLogged: "नोंदवलेले काम",
      qualityAccepted: "मंजूर गुणवत्ता",
      itemsTitle: "वस्तू आणि गुणवत्ता तपासणी मुद्दे",
      requiredTag: "(आवश्यक)",
      openCostCalc: "खर्च हिशोब उघडा",
      openQualityInspection: "गुणवत्ता तपासणी उघडा",
      shareQuote: "दरपत्रक पाठवा",
      buyerMilestoneLink: "खरेदीदार प्रगती लिंक",
      openBuyerPortal: "खरेदीदार पोर्टल उघडा",
      sendLinkViaSms: "लिंक SMS ने पाठवा",
      copyBuyerLink: "लिंक कॉपी करा",
      linkCopiedToast: "खरेदीदार लिंक कॉपी केली",
      viewPayoutStatus: "पेमेंट स्थिती पहा",
      statusPrefix: "स्थिती",
    },
  },
  hi: {
    pageTitle: "ऑर्डर",
    pageSubtitle:
      "लीडर उचित कीमत तय करते हैं और काम बांटते हैं → हर सदस्य को अपने कार्य दिखते हैं।",
    refresh: "रीफ्रेश",
    closeForm: "फ़ॉर्म बंद करें",
    recordNewOrder: "नया ऑर्डर दर्ज करें",
    loadError: "अभी ऑर्डर लोड नहीं हो सके। कृपया फिर से कोशिश करें।",
    saveError: "ऑर्डर सहेजा नहीं जा सका। कृपया फिर से कोशिश करें।",
    tryAgain: "फिर कोशिश करें",
    statusLabels: {
      enquiry: "नई पूछताछ",
      proposed: "समूह मंजूरी की प्रतीक्षा",
      in_progress: "काम जारी है",
      quality_review: "गुणवत्ता जांच",
      ready_for_dispatch: "भेजने के लिए तैयार",
      completed: "पूर्ण",
    },
    form: {
      title: "थोक ऑर्डर दर्ज करें",
      subtitle:
        "कपड़े, खाद्य उत्पाद, हस्तशिल्प या किसी भी अन्य समूह उद्यम के लिए उपयोगी।",
      buyerLabel: "खरीदार / साझेदार का नाम",
      buyerPlaceholder: "उदा. जनसेवा सहकारी भंडार",
      orderTitleLabel: "ऑर्डर का नाम",
      orderTitlePlaceholder: "उदा. रागी लड्डू और मसाला गिफ्ट बॉक्स",
      enterpriseTypeLabel: "उद्यम प्रकार",
      otherGoodsOption: "अन्य स्थानीय उत्पाद",
      otherGoodsDefault: "अन्य समूह उत्पाद",
      customCategoryLabel: "कस्टम उद्यम नाम",
      customCategoryPlaceholder: "उदा. हर्बल साबुन",
      productLabel: "उत्पाद / बैच आइटम",
      productPlaceholder: "उदा. 250 ग्राम मसाला जार",
      dueDateLabel: "लक्ष्य डिलीवरी तिथि",
      quantityLabel: "मात्रा",
      unitLabel: "इकाई",
      customUnitOption: "कस्टम इकाई…",
      customUnitLabel: "कस्टम इकाई का नाम",
      customUnitPlaceholder: "उदा. बंडल, ट्रे",
      customUnitDefault: "इकाइयां",
      quotedValueLabel: "अनुमानित ऑर्डर मूल्य (₹ INR)",
      checklistTitle: "ऑर्डर के अनुसार गुणवत्ता जांच सूची",
      defaultCheckLabel: "दृश्य गुणवत्ता और गिनती सत्यापित",
      removeCheckPrefix: "हटाएं",
      addCheckPlaceholder: "इस उत्पाद के लिए कस्टम गुणवत्ता जांच जोड़ें…",
      addCheckBtn: "जांच जोड़ें",
      cancel: "रद्द करें",
      saving: "सहेजा जा रहा है…",
      saveOrder: "ऑर्डर सहेजें",
    },
    empty: {
      title: "अभी तक कोई ऑर्डर दर्ज नहीं है",
      description:
        "कीमत, काम बंटवारे और भुगतान की योजना के लिए समूह का पहला थोक ऑर्डर दर्ज करें।",
      cta: "पहला ऑर्डर दर्ज करें",
    },
    details: {
      duePrefix: "अंतिम तिथि",
      buyerPrefix: "खरीदार",
      orderValue: "ऑर्डर मूल्य",
      workLogged: "दर्ज किया गया काम",
      qualityAccepted: "गुणवत्ता स्वीकृत",
      itemsTitle: "आइटम और गुणवत्ता जांच बिंदु",
      requiredTag: "(आवश्यक)",
      openCostCalc: "लागत कैलकुलेटर खोलें",
      openQualityInspection: "गुणवत्ता जांच खोलें",
      shareQuote: "कोटेशन साझा करें",
      buyerMilestoneLink: "खरीदार प्रगति लिंक",
      openBuyerPortal: "खरीदार पोर्टल खोलें",
      sendLinkViaSms: "लिंक SMS से भेजें",
      copyBuyerLink: "लिंक कॉपी करें",
      linkCopiedToast: "खरीदार लिंक कॉपी हो गई",
      viewPayoutStatus: "भुगतान स्थिति देखें",
      statusPrefix: "स्थिति",
    },
  },
  kn: {
    pageTitle: "ಆರ್ಡರ್‌ಗಳು",
    pageSubtitle:
      "ನಾಯಕಿ ನ್ಯಾಯಯುತ ಬೆಲೆ ನಿಗದಿಪಡಿಸಿ ಕೆಲಸ ಹಂಚುತ್ತಾರೆ → ಪ್ರತಿ ಸದಸ್ಯರಿಗೆ ಕೆಲಸಗಳು ಕಾಣಿಸುತ್ತವೆ.",
    refresh: "ರಿಫ್ರೆಶ್",
    closeForm: "ಫಾರ್ಮ್ ಮುಚ್ಚಿ",
    recordNewOrder: "ಹೊಸ ಆರ್ಡರ್ ದಾಖಲಿಸಿ",
    loadError: "ಈಗ ಆರ್ಡರ್‌ಗಳನ್ನು ಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.",
    saveError: "ಆರ್ಡರ್ ಉಳಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.",
    tryAgain: "ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ",
    statusLabels: {
      enquiry: "ಹೊಸ ವಿಚಾರಣೆ",
      proposed: "ಗುಂಪಿನ ಅನುಮೋದನೆಗೆ ಕಾಯುತ್ತಿದೆ",
      in_progress: "ಕೆಲಸ ಪ್ರಗತಿಯಲ್ಲಿದೆ",
      quality_review: "ಗುಣಮಟ್ಟ ಪರಿಶೀಲನೆ",
      ready_for_dispatch: "ರವಾನೆಗೆ ಸಿದ್ಧ",
      completed: "ಪೂರ್ಣಗೊಂಡಿದೆ",
    },
    form: {
      title: "ಬೃಹತ್ ಆರ್ಡರ್ ದಾಖಲಿಸಿ",
      subtitle:
        "ಬಟ್ಟೆಗಳು, ಆಹಾರ ಉತ್ಪನ್ನಗಳು, ಕೈಕಸುಬುಗಳು ಅಥವಾ ಇತರ ಯಾವುದೇ ಉದ್ಯಮಕ್ಕೆ ಸೂಕ್ತವಾಗಿದೆ.",
      buyerLabel: "ಖರೀದಿದಾರರು / ಪಾಲುದಾರರ ಹೆಸರು",
      buyerPlaceholder: "ಉದಾ. ಜನಸೇವಾ ಸಹಕಾರಿ ಮಳಿಗೆ",
      orderTitleLabel: "ಆರ್ಡರ್ ಶೀರ್ಷಿಕೆ",
      orderTitlePlaceholder: "ಉದಾ. ಸಿರಿಧಾನ್ಯ ಲಡ್ಡು ಮತ್ತು ಮಸಾಲೆ ಗಿಫ್ಟ್ ಬಾಕ್ಸ್‌ಗಳು",
      enterpriseTypeLabel: "ಉದ್ಯಮದ ಪ್ರಕಾರ",
      otherGoodsOption: "ಇತರ ಸ್ಥಳೀಯ ವಸ್ತುಗಳು",
      otherGoodsDefault: "ಇತರೆ ಸ್ವಸಹಾಯ ಸಂಘದ ವಸ್ತುಗಳು",
      customCategoryLabel: "ಕಸ್ಟಮ್ ಉದ್ಯಮದ ಹೆಸರು",
      customCategoryPlaceholder: "ಉದಾ. ಹರ್ಬಲ್ ಸೋಪುಗಳು",
      productLabel: "ಉತ್ಪನ್ನ / ಬ್ಯಾಚ್ ವಸ್ತು",
      productPlaceholder: "ಉದಾ. 250 ಗ್ರಾಂ ಮಸಾಲೆ ಜಾರ್‌ಗಳು",
      dueDateLabel: "ಗುರಿ ವಿತರಣಾ ದಿನಾಂಕ",
      quantityLabel: "ಪ್ರಮಾಣ",
      unitLabel: "ಘಟಕ",
      customUnitOption: "ಕಸ್ಟಮ್ ಘಟಕ…",
      customUnitLabel: "ಕಸ್ಟಮ್ ಘಟಕದ ಹೆಸರು",
      customUnitPlaceholder: "ಉದಾ. ಕಟ್ಟುಗಳು, ಟ್ರೇಗಳು",
      customUnitDefault: "ಘಟಕಗಳು",
      quotedValueLabel: "ನಮೂದಿಸಿದ ಆರ್ಡರ್ ಮೌಲ್ಯ (₹ INR)",
      checklistTitle: "ಆರ್ಡರ್-ನಿರ್ದಿಷ್ಟ ಗುಣಮಟ್ಟ ಪರಿಶೀಲನಾ ಪಟ್ಟಿ",
      defaultCheckLabel: "ದೃಶ್ಯ ಗುಣಮಟ್ಟ ಮತ್ತು ಪ್ರಮಾಣ ಎಣಿಕೆ ಪರಿಶೀಲಿಸಲಾಗಿದೆ",
      removeCheckPrefix: "ತೆಗೆದುಹಾಕಿ",
      addCheckPlaceholder: "ಈ ಉತ್ಪನ್ನಕ್ಕೆ ಕಸ್ಟಮ್ ಗುಣಮಟ್ಟ ಪರಿಶೀಲನೆ ಸೇರಿಸಿ…",
      addCheckBtn: "ಪರಿಶೀಲನೆ ಸೇರಿಸಿ",
      cancel: "ರದ್ದುಮಾಡಿ",
      saving: "ಉಳಿಸಲಾಗುತ್ತಿದೆ…",
      saveOrder: "ಆರ್ಡರ್ ಉಳಿಸಿ",
    },
    empty: {
      title: "ಇನ್ನೂ ಯಾವುದೇ ಆರ್ಡರ್ ದಾಖಲಾಗಿಲ್ಲ",
      description:
        "ಬೆಲೆ, ಕೆಲಸ ಹಂಚಿಕೆ ಮತ್ತು ಪಾವತಿಗಳನ್ನು ಯೋಜಿಸಲು ನಿಮ್ಮ ಗುಂಪಿನ ಮೊದಲ ಬೃಹತ್ ಆರ್ಡರ್ ದಾಖಲಿಸಿ.",
      cta: "ಮೊದಲ ಆರ್ಡರ್ ದಾಖಲಿಸಿ",
    },
    details: {
      duePrefix: "ಕೊನೆಯ ದಿನಾಂಕ",
      buyerPrefix: "ಖರೀದಿದಾರರು",
      orderValue: "ಆರ್ಡರ್ ಮೌಲ್ಯ",
      workLogged: "ದಾಖಲಾದ ಕೆಲಸ",
      qualityAccepted: "ಗುಣಮಟ್ಟ ಸ್ವೀಕೃತ",
      itemsTitle: "ವಸ್ತುಗಳು ಮತ್ತು ಒದಗಿಸಿದ ಗುಣಮಟ್ಟ ಪರಿಶೀಲನೆಗಳು",
      requiredTag: "(ಅಗತ್ಯ)",
      openCostCalc: "ವೆಚ್ಚ ಲೆಕ್ಕಾಚಾರ ತೆರೆಯಿರಿ",
      openQualityInspection: "ಗುಣಮಟ್ಟ ಪರಿಶೀಲನೆ ತೆರೆಯಿರಿ",
      shareQuote: "ದರ ಪಟ್ಟಿ ಹಂಚಿಕೊಳ್ಳಿ",
      buyerMilestoneLink: "ಖರೀದಿದಾರರ ಹಂತದ ಲಿಂಕ್",
      openBuyerPortal: "ಖರೀದಿದಾರರ ಪೋರ್ಟಲ್ ತೆರೆಯಿರಿ",
      sendLinkViaSms: "SMS ಮೂಲಕ ಲಿಂಕ್ ಕಳುಹಿಸಿ",
      copyBuyerLink: "ಲಿಂಕ್ ನಕಲಿಸಿ",
      linkCopiedToast: "ಖರೀದಿದಾರರ ಟ್ರ್ಯಾಕಿಂಗ್ ಲಿಂಕ್ ನಕಲಿಸಲಾಗಿದೆ",
      viewPayoutStatus: "ಪಾವತಿ ಸ್ಥಿತಿ ನೋಡಿ",
      statusPrefix: "ಸ್ಥಿತಿ",
    },
  },
};

export interface ProposalsPageCopy {
  pageTitle: string;
  pageSubtitle: string;
  refresh: string;
  loadError: string;
  decisionError: string;
  tryAgain: string;
  tabs: {
    all: string;
    pending: string;
    approved: string;
    rejected: string;
  };
  statusLabels: Record<ProposalStatus, string>;
  emptyTitle: string;
  emptyDescription: string;
  estimatedCost: string;
  suggestedPrice: string;
  buyerOffer: string;
  repliesProgress: (received: number, required: number) => string;
  openUntil: (formattedDate: string) => string;
  requestChanges: string;
  saving: string;
  approve: string;
}

export const PROPOSALS_PAGE_COPY: Record<Locale, ProposalsPageCopy> = {
  en: {
    pageTitle: "Proposals Inbox",
    pageSubtitle:
      "Suggested prices, work plans, and payout requests waiting for your group’s decision.",
    refresh: "Refresh",
    loadError: "Could not load proposals right now.",
    decisionError: "Could not record your response. Please try again.",
    tryAgain: "Try again",
    tabs: {
      all: "All",
      pending: "Waiting",
      approved: "Approved",
      rejected: "Returned",
    },
    statusLabels: {
      pending: "Waiting for group approval",
      approved: "Approved by group",
      rejected: "Changes requested",
      expired: "Approval window closed",
    },
    emptyTitle: "Nothing waiting in this view",
    emptyDescription:
      "New suggested quotes and payout requests will appear here for group review.",
    estimatedCost: "Estimated Cost",
    suggestedPrice: "Suggested Price",
    buyerOffer: "Buyer’s Offer",
    repliesProgress: (received, required) =>
      `Group replies (${received} of ${required} needed)`,
    openUntil: (formattedDate) =>
      `Open until ${formattedDate} · Silence never counts as approval`,
    requestChanges: "Request Changes",
    saving: "Saving…",
    approve: "Approve",
  },
  mr: {
    pageTitle: "प्रस्ताव इनबॉक्स",
    pageSubtitle:
      "गटाच्या निर्णयासाठी प्रलंबित असलेले सुचवलेले दर, काम वाटप आराखडे आणि पेमेंट विनंत्या.",
    refresh: "रिफ्रेश",
    loadError: "सध्या प्रस्ताव लोड करता आले नाहीत.",
    decisionError: "तुमचा निर्णय नोंदवता आला नाही. कृपया पुन्हा प्रयत्न करा.",
    tryAgain: "पुन्हा प्रयत्न करा",
    tabs: {
      all: "सर्व",
      pending: "प्रतीक्षेत",
      approved: "मंजूर",
      rejected: "बदलासाठी परत",
    },
    statusLabels: {
      pending: "गट मंजुरीसाठी प्रतीक्षेत",
      approved: "गटाने मंजूर केले",
      rejected: "बदल सुचवले आहेत",
      expired: "मंजुरीची मुदत संपली",
    },
    emptyTitle: "या विभागात काहीही प्रलंबित नाही",
    emptyDescription:
      "नवीन सुचवलेले दर व पेमेंट विनंत्या गटाच्या तपासणीसाठी येथे दिसतील.",
    estimatedCost: "अंदाजित खर्च",
    suggestedPrice: "सुचवलेला दर",
    buyerOffer: "खरेदीदाराची ऑफर",
    repliesProgress: (received, required) =>
      `गटाची मते (${required} पैकी ${received} मिळाली)`,
    openUntil: (formattedDate) =>
      `${formattedDate} पर्यंत खुले · मौन म्हणजे संमती नाही`,
    requestChanges: "बदल सुचवा",
    saving: "जतन होत आहे…",
    approve: "मंजूर करा",
  },
  hi: {
    pageTitle: "प्रस्ताव इनबॉक्स",
    pageSubtitle:
      "आपके समूह के निर्णय के लिए प्रतीक्षारत सुझाई गई कीमतें, कार्य योजनाएं और भुगतान अनुरोध।",
    refresh: "रीफ्रेश",
    loadError: "अभी प्रस्ताव लोड नहीं हो सके।",
    decisionError: "आपकी प्रतिक्रिया दर्ज नहीं हो सकी। कृपया फिर कोशिश करें।",
    tryAgain: "फिर कोशिश करें",
    tabs: {
      all: "सभी",
      pending: "प्रतीक्षारत",
      approved: "स्वीकृत",
      rejected: "बदलाव हेतु वापस",
    },
    statusLabels: {
      pending: "समूह मंजूरी की प्रतीक्षा",
      approved: "समूह द्वारा स्वीकृत",
      rejected: "बदलाव मांगे गए",
      expired: "मंजूरी समय समाप्त",
    },
    emptyTitle: "इस दृश्य में कोई प्रस्ताव लंबित नहीं है",
    emptyDescription:
      "समूह की समीक्षा के लिए नए सुझाए गए कोटेशन और भुगतान अनुरोध यहां दिखाई देंगे।",
    estimatedCost: "अनुमानित लागत",
    suggestedPrice: "सुझाया गया मूल्य",
    buyerOffer: "खरीदार का प्रस्ताव",
    repliesProgress: (received, required) =>
      `समूह के उत्तर (${required} में से ${received} प्राप्त)`,
    openUntil: (formattedDate) =>
      `${formattedDate} तक खुला · चुप्पी को सहमति नहीं माना जाता`,
    requestChanges: "बदलाव मांगें",
    saving: "सहेजा जा रहा है…",
    approve: "मंजूर करें",
  },
  kn: {
    pageTitle: "ಪ್ರಸ್ತಾವನೆಗಳ ಇನ್‌ಬಾಕ್ಸ್",
    pageSubtitle:
      "ನಿಮ್ಮ ಗುಂಪಿನ ನಿರ್ಧಾರಕ್ಕಾಗಿ ಕಾಯುತ್ತಿರುವ ಸೂಚಿಸಿದ ಬೆಲೆಗಳು, ಕೆಲಸದ ಯೋಜನೆಗಳು ಮತ್ತು ಪಾವತಿ ವಿನಂತಿಗಳು.",
    refresh: "ರಿಫ್ರೆಶ್",
    loadError: "ಈಗ ಪ್ರಸ್ತಾವನೆಗಳನ್ನು ಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.",
    decisionError: "ನಿಮ್ಮ ಪ್ರತಿಕ್ರಿಯೆಯನ್ನು ದಾಖಲಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.",
    tryAgain: "ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ",
    tabs: {
      all: "ಎಲ್ಲಾ",
      pending: "ಕಾಯುತ್ತಿದೆ",
      approved: "ಅನುಮೋದಿತ",
      rejected: "ಬದಲಾವಣೆಗೆ ಹಿಂತಿರುಗಿಸಲಾಗಿದೆ",
    },
    statusLabels: {
      pending: "ಗುಂಪಿನ ಅನುಮೋದನೆಗಾಗಿ ಕಾಯುತ್ತಿದೆ",
      approved: "ಗುಂಪಿನಿಂದ ಅನುಮೋದಿತ",
      rejected: "ಬದಲಾವಣೆಗಳನ್ನು ಕೋರಲಾಗಿದೆ",
      expired: "ಅನುಮೋದನೆ ಅವಧಿ ಮುಗಿದಿದೆ",
    },
    emptyTitle: "ಈ ವಿಭಾಗದಲ್ಲಿ ಏನೂ ಬಾಕಿ ಇಲ್ಲ",
    emptyDescription:
      "ಗುಂಪಿನ ಪರಿಶೀಲನೆಗಾಗಿ ಹೊಸ ಸೂಚಿಸಿದ ದರಗಳು ಮತ್ತು ಪಾವತಿ ವಿನಂತಿಗಳು ಇಲ್ಲಿ ಕಾಣಿಸುತ್ತವೆ.",
    estimatedCost: "ಅಂದಾಜು ವೆಚ್ಚ",
    suggestedPrice: "ಸೂಚಿಸಿದ ಬೆಲೆ",
    buyerOffer: "ಖರೀದಿದಾರರ ಕೊಡುಗೆ",
    repliesProgress: (received, required) =>
      `ಗುಂಪಿನ ಉತ್ತರಗಳು (${required} ರಲ್ಲಿ ${received} ಅಗತ್ಯವಿದೆ)`,
    openUntil: (formattedDate) =>
      `${formattedDate} ರವರೆಗೆ ತೆರೆದಿದೆ · ಮೌನವನ್ನು ಎಂದಿಗೂ ಅನುಮೋದನೆ ಎಂದು ಗಣಿಸಲಾಗುವುದಿಲ್ಲ`,
    requestChanges: "ಬದಲಾವಣೆ ಕೋರಿ",
    saving: "ಉಳಿಸಲಾಗುತ್ತಿದೆ…",
    approve: "ಅನುಮೋದಿಸಿ",
  },
};

export interface PayoutsPageCopy {
  pageTitle: string;
  pageSubtitle: string;
  selectOrderLabel: string;
  chooseOrderPlaceholder: string;
  refresh: string;
  loadError: string;
  loadOrderError: string;
  approveError: string;
  tryAgain: string;
  speechUnsupported: string;
  speechReadingNow: (memberName: string) => string;
  speechAudioFallback: (memberName: string) => string;
  emptyTitle: string;
  emptyDescription: string;
  stepperTitle: string;
  stepperSubtitle: string;
  totalNetPayout: string;
  completedAria: string;
  waitingAria: string;
  steps: Array<{
    key: PayoutStage;
    title: string;
    subtitle: string;
  }>;
  gates: {
    released: string;
    waitingQuality: string;
    waitingBuyer: string;
    openBuyerLink: string;
    readyForQuorum: string;
  };
  approving: string;
  approveReleaseBtn: string;
  breakdownTitle: string;
  noVerifiedLogs: string;
  netPayoutLabel: string;
  acceptedLabel: string;
  ratePerUnitLabel: string;
  reworkLabel: string;
  whyHeading: string;
  yourPayoutBadge: string;
  shareSlipBtn: string;
  stopSpeechBtn: string;
  readAloudBtn: string;
  tierBreakdown: {
    gradeALabel: string;
    reworkHeldLabel: string;
    reworkHeldSuffix: (heldAmt: string) => string;
    rejectedStipendLabel: string;
    excessRejectedNote: (excess: number) => string;
    totalPayableNowLabel: string;
  };
  profitProtection: {
    title: string;
    healthyNote: string;
    alertNote: string;
    projectedProfit: string;
    materialLoss: string;
    effortStipend: string;
    revisedProfit: string;
    rejectionRateLabel: string;
  };
  payoutRollup: {
    title: string;
    memberCol: string;
    taskCol: string;
    gradeACol: string;
    reworkHeldCol: string;
    rejectedCapCol: string;
    payableNowCol: string;
    totalRow: string;
    qcRestrictedTitle: string;
    qcRestrictedDesc: string;
    openQualityLink: string;
    memberSelfSubtitle: string;
  };
  disputes: {
    title: string;
    subtitle: string;
    raiseBtn: string;
    cancelBtn: string;
    memberLabel: string;
    generalOrderOption: string;
    reasonLabel: string;
    reasonPlaceholder: string;
    quickReasons: string[];
    submitBtn: string;
    submittingBtn: string;
    emptyList: string;
    statusOpen: string;
    statusResolved: string;
    minReasonError: string;
    submitSuccess: string;
    submitError: string;
    resolveBtn: string;
    resolvingBtn: string;
    resolutionNotesLabel: string;
    resolutionNotesPlaceholder: string;
    bonusInputLabel: string;
    deductionInputLabel: string;
    resolveSuccess: string;
    resolveError: string;
    resolvedByPrefix: string;
    bonusAppliedPrefix: string;
    deductionAppliedPrefix: string;
    openDisputeBlocker: (count: number) => string;
  };
  tracker: {
    leaderSubtitle: string;
    memberSubtitle: string;
    checkerSubtitle: string;
    kpiPaidOut: string;
    kpiPendingRelease: string;
    kpiUpiCashSplit: string;
    kpiOrdersAssigned: string;
    kpiQcPaid: string;
    kpiQcPending: string;
    totalOrderPayoutLabel: string;
    membersQcLeaderHint: string;
    viewDetails: string;
    hideDetails: string;
    groupMembers: string;
    groupQc: string;
    groupLeader: string;
    coordPlusProd: (coord: string, prod: string) => string;
    coordOnlyLabel: string;
    inspectedUnitsPill: (count: number, unit: string) => string;
    modeUpi: string;
    modeCash: string;
    statusPending: string;
    statusAwaitingCash: string;
    statusVerifiedPaid: string;
    utrTag: (utr: string) => string;
    payUpiBtn: string;
    markCashBtn: string;
    detailsToggle: string;
    confirmCashBtn: (amountInr: string) => string;
    confirmingCash: string;
    upiModalTitle: string;
    upiModalRecipient: string;
    upiModalAmount: string;
    upiIdLabel: string;
    upiIdPlaceholder: string;
    copyUpiBtn: string;
    copiedUpi: string;
    openUpiAppBtn: string;
    upiQrScanHint: string;
    upiInvalidHint: string;
    utrInputLabel: string;
    utrInputPlaceholder: string;
    utrMinError: string;
    confirmUpiPaidBtn: string;
    settlingBtn: string;
    settlementSuccess: string;
    settlementError: string;
    qcOrdersHeading: string;
    qcEmptyTitle: string;
    qcEmptyDesc: string;
    memberEmptyDesc: string;
    exportPayrollCsv: string;
    exportPayrollPdf: string;
    exportOrderCsv: string;
    exportOrderPdf: string;
  };
}

export const PAYOUTS_PAGE_COPY: Record<Locale, PayoutsPageCopy> = {
  en: {
    pageTitle: "Payment Records & Stepper",
    pageSubtitle:
      "Group votes YES / NO → every member sees 'Why I got this'.",
    selectOrderLabel: "Select order",
    chooseOrderPlaceholder: "Choose an order",
    refresh: "Refresh",
    loadError: "Could not load payout details right now.",
    loadOrderError: "Could not load order payouts.",
    approveError: "Could not approve payout release.",
    tryAgain: "Try again",
    speechUnsupported: "Voice audio is unavailable in this browser — showing read-along highlight.",
    speechReadingNow: (memberName) => `Reading payout explanation for ${memberName}…`,
    speechAudioFallback: (memberName) =>
      `Voice audio is unavailable on this device — read-along active for ${memberName}.`,
    emptyTitle: "No payment records available yet",
    emptyDescription:
      "Once work is logged on an order, member earnings and approval steps appear here.",
    stepperTitle: "4-Stage Payout Stepper",
    stepperSubtitle:
      "Payouts are released only after quality passes, buyer pays, and the group approves.",
    totalNetPayout: "Total Net Payout",
    completedAria: "Completed",
    waitingAria: "Waiting",
    steps: [
      { key: "work_done", title: "1. Work Done", subtitle: "Units logged by members" },
      {
        key: "quality_passed",
        title: "2. Quality Passed",
        subtitle: "Order checklist verified",
      },
      { key: "buyer_paid", title: "3. Buyer Paid", subtitle: "Group payment received" },
      {
        key: "payout_approved",
        title: "4. Group Approved",
        subtitle: "Ready for release",
      },
    ],
    gates: {
      released:
        "All checks passed and group approved. Payouts are cleared for release.",
      waitingQuality:
        "Waiting for quality inspection to pass before payout release.",
      waitingBuyer: "Quality passed. Waiting for buyer payment confirmation.",
      openBuyerLink: "Open Buyer Payment Link",
      readyForQuorum:
        "Quality passed and buyer paid. Group Votes Needed before final release.",
    },
    approving: "Approving…",
    approveReleaseBtn: "Approve Group Payout",
    breakdownTitle: "Member Payout Breakdown",
    noVerifiedLogs: "No verified work logs recorded for this order yet.",
    netPayoutLabel: "Net Payout",
    acceptedLabel: "Accepted",
    ratePerUnitLabel: "Rate / unit",
    reworkLabel: "Needs Fix",
    whyHeading: "Why you got this amount",
    yourPayoutBadge: "Your Payout",
    shareSlipBtn: "Share Slip",
    stopSpeechBtn: "Stop",
    readAloudBtn: "Read Aloud",
    tierBreakdown: {
      gradeALabel: "Accepted Grade A (100%)",
      reworkHeldLabel: "Needs Fix held (0% now)",
      reworkHeldSuffix: (heldAmt) => `${heldAmt} once fixed`,
      rejectedStipendLabel: "Rejected 10% effort stipend",
      excessRejectedNote: (excess) => `Excess ${excess} over 5% cap = ₹0.00`,
      totalPayableNowLabel: "Total Payable Now",
    },
    profitProtection: {
      title: "Group Profit Protection Strip",
      healthyNote: "Material wastage is within safe limits.",
      alertNote: "Material & stipend deductions active on rejected units.",
      projectedProfit: "Projected Order Profit",
      materialLoss: "Rejected Material Loss",
      effortStipend: "Rejected Effort Stipend",
      revisedProfit: "Revised Group Profit",
      rejectionRateLabel: "Rejection Rate",
    },
    payoutRollup: {
      title: "Member-Wise Payout Rollup",
      memberCol: "Member",
      taskCol: "Task",
      gradeACol: "Grade A (100%)",
      reworkHeldCol: "Needs Fix (Held)",
      rejectedCapCol: "Rejected (10% Cap)",
      payableNowCol: "Payable Now",
      totalRow: "Order Total",
      qcRestrictedTitle: "Inspection Mode — Payment Records Restricted",
      qcRestrictedDesc:
        "Member earnings and group profit margins are visible only to the Group Leader and individual members.",
      openQualityLink: "Return to Quality Inspection →",
      memberSelfSubtitle: "Your personal earnings & transparency breakdown for this order.",
    },
    disputes: {
      title: "Payout Questions & Disputes",
      subtitle: "Flag any piece-count, rate, or deduction question for transparent group review.",
      raiseBtn: "Raise Dispute",
      cancelBtn: "Cancel",
      memberLabel: "Member",
      generalOrderOption: "Whole Order / Group Question",
      reasonLabel: "Reason / Question",
      reasonPlaceholder: "Describe the piece-count, rate, or deduction concern…",
      quickReasons: [
        "Accepted piece count mismatch",
        "Pay per item needs clarification",
        "Needs fix or deduction review",
      ],
      submitBtn: "Submit Dispute",
      submittingBtn: "Submitting…",
      emptyList: "No disputes raised for this order.",
      statusOpen: "Open",
      statusResolved: "Resolved",
      minReasonError: "Please enter at least 3 characters describing the concern.",
      submitSuccess: "Dispute recorded for transparent group review.",
      submitError: "Could not record dispute right now.",
      resolveBtn: "Resolve & Adjust",
      resolvingBtn: "Resolving…",
      resolutionNotesLabel: "Resolution Decision Notes",
      resolutionNotesPlaceholder: "Explain count verification, bonus, or deduction decision",
      bonusInputLabel: "Bonus (₹)",
      deductionInputLabel: "Deduction (₹)",
      resolveSuccess: "Dispute resolved and order payout summary updated.",
      resolveError: "Could not resolve dispute right now.",
      resolvedByPrefix: "Resolved by",
      bonusAppliedPrefix: "Bonus applied",
      deductionAppliedPrefix: "Deduction applied",
      openDisputeBlocker: (count) =>
        `${count} open dispute(s) must be resolved before releasing final group payout.`,
    },
    tracker: {
      leaderSubtitle:
        "Order-wise payouts across Members, Quality Checker & Leader — settle by UPI or Cash.",
      memberSubtitle:
        "Your personal pay per item earnings, why each rupee is paid, and cash receipt confirmations.",
      checkerSubtitle:
        "Your inspection fees across inspected orders. Member wages remain private.",
      kpiPaidOut: "Total Paid Out",
      kpiPendingRelease: "Pending Release",
      kpiUpiCashSplit: "UPI vs Cash Paid",
      kpiOrdersAssigned: "Orders Assigned",
      kpiQcPaid: "Inspection Fees Paid",
      kpiQcPending: "Pending Inspection Fees",
      totalOrderPayoutLabel: "Total Payout",
      membersQcLeaderHint: "Members + Q.C. + Leader",
      viewDetails: "Manage & Pay",
      hideDetails: "Collapse",
      groupMembers: "Production Members",
      groupQc: "Quality Checker",
      groupLeader: "SHG Leader",
      coordPlusProd: (coord, prod) => `Coordination ${coord} + Production ${prod}`,
      coordOnlyLabel: "Coordination Fee",
      inspectedUnitsPill: (count, unit) => `${count} ${unit} inspected`,
      modeUpi: "UPI",
      modeCash: "Cash",
      statusPending: "Pending",
      statusAwaitingCash: "Awaiting Cash Confirm",
      statusVerifiedPaid: "Verified Paid",
      utrTag: (utr) => `UTR: ${utr}`,
      payUpiBtn: "Pay via UPI",
      markCashBtn: "Mark Cash Paid",
      detailsToggle: "Details",
      confirmCashBtn: (amountInr) => `✓ Yes, I received ${amountInr} in Cash`,
      confirmingCash: "Confirming…",
      upiModalTitle: "Record UPI Payout & UTR",
      upiModalRecipient: "Recipient",
      upiModalAmount: "Payable Amount",
      upiIdLabel: "Recipient UPI ID",
      upiIdPlaceholder: "e.g. member@upi",
      copyUpiBtn: "Copy UPI ID",
      copiedUpi: "Copied!",
      openUpiAppBtn: "Open in UPI App",
      upiQrScanHint: "Scan with GPay, PhonePe, Paytm or BHIM",
      upiInvalidHint: "Enter a valid UPI ID (with @) to generate a scannable QR code.",
      utrInputLabel: "12-Digit UTR / Transaction Reference",
      utrInputPlaceholder: "Enter UTR number after paying in UPI app",
      utrMinError: "Enter a valid UTR reference (at least 6 characters).",
      confirmUpiPaidBtn: "Confirm UPI Paid",
      settlingBtn: "Saving…",
      settlementSuccess: "Payment status updated cleanly.",
      settlementError: "Could not record payment right now.",
      qcOrdersHeading: "My Inspected Orders & Fees",
      qcEmptyTitle: "No inspected orders yet",
      qcEmptyDesc: "Once you inspect units on an order in Quality Check, your inspection fee appears here.",
      memberEmptyDesc: "Once you log work or get assigned an order, your personal payout appears here.",
      exportPayrollCsv: "Payroll CSV",
      exportPayrollPdf: "Payroll PDF",
      exportOrderCsv: "Order CSV",
      exportOrderPdf: "Order PDF",
    },
  },
  mr: {
    pageTitle: "मोबदला नोंदवही व टप्पे",
    pageSubtitle:
      "गट YES / NO बहुमताने मंजुरी देतो → प्रत्येक सदस्याला 'हा मोबदला का मिळाला' दिसते.",
    selectOrderLabel: "ऑर्डर निवडा",
    chooseOrderPlaceholder: "ऑर्डर निवडा",
    refresh: "रिफ्रेश",
    loadError: "सध्या पेमेंट तपशील लोड करता आला नाही.",
    loadOrderError: "ऑर्डरचे पेमेंट लोड करता आले नाही.",
    approveError: "पेमेंट मंजुरी नोंदवता आली नाही.",
    tryAgain: "पुन्हा प्रयत्न करा",
    speechUnsupported: "या ब्राउझरमध्ये आवाज उपलब्ध नाही — वाचन पट्टी दाखवत आहे.",
    speechReadingNow: (memberName) => `${memberName} यांचे स्पष्टीकरण वाचून दाखवत आहे…`,
    speechAudioFallback: (memberName) =>
      `या डिव्हाइसवर आवाज उपलब्ध नाही — ${memberName} यांचे वाचन सुरू आहे.`,
    emptyTitle: "अद्याप पेमेंट नोंदवही तयार नाही",
    emptyDescription:
      "ऑर्डरचे काम नोंदवल्यावर सदस्यांचा मोबदला आणि मंजुरी टप्पे येथे दिसतील.",
    stepperTitle: "४-टप्प्यांची पेमेंट प्रक्रिया",
    stepperSubtitle:
      "गुणवत्ता पास, खरेदीदार पेमेंट आणि गटाची संमती पूर्ण झाल्यावरच मोबदला दिला जातो.",
    totalNetPayout: "एकूण निव्वळ मोबदला",
    completedAria: "पूर्ण",
    waitingAria: "प्रतीक्षेत",
    steps: [
      { key: "work_done", title: "१. काम पूर्ण", subtitle: "सदस्यांनी काम नोंदवले" },
      {
        key: "quality_passed",
        title: "२. गुणवत्ता पास",
        subtitle: "तपासणी यादी पूर्ण",
      },
      { key: "buyer_paid", title: "३. खरेदीदार पेमेंट", subtitle: "गटाला रक्कम मिळाली" },
      {
        key: "payout_approved",
        title: "४. गट मंजुरी",
        subtitle: "वितरणासाठी तयार",
      },
    ],
    gates: {
      released:
        "सर्व तपासण्या व गट मंजुरी पूर्ण झाली आहे. मोबदला वितरित करण्यासाठी मोकळा आहे.",
      waitingQuality:
        "मोबदला देण्यापूर्वी गुणवत्ता तपासणी पास होण्याची प्रतीक्षा आहे.",
      waitingBuyer: "गुणवत्ता पास झाली. खरेदीदाराच्या पेमेंट पुष्टीची प्रतीक्षा आहे.",
      openBuyerLink: "खरेदीदार पेमेंट लिंक उघडा",
      readyForQuorum:
        "गुणवत्ता पास आणि खरेदीदार पेमेंट पूर्ण झाले. अंतिम गट मंजुरीसाठी तयार.",
    },
    approving: "मंजुरी होत आहे…",
    approveReleaseBtn: "गट पेमेंट मंजूर करा",
    breakdownTitle: "सदस्यनिहाय मोबदला तपशील",
    noVerifiedLogs: "या ऑर्डरसाठी अद्याप तपासलेल्या कामाची नोंद नाही.",
    netPayoutLabel: "निव्वळ मोबदला",
    acceptedLabel: "मंजूर नग",
    ratePerUnitLabel: "दर / नग",
    reworkLabel: "दुरुस्ती",
    whyHeading: "हा मोबदला का मिळाला",
    yourPayoutBadge: "तुमचा मोबदला",
    shareSlipBtn: "पावती पाठवा",
    stopSpeechBtn: "थांबवा",
    readAloudBtn: "ऐका",
    tierBreakdown: {
      gradeALabel: "मंजूर ग्रेड A (१००%)",
      reworkHeldLabel: "दुरुस्ती रोखलेले (सध्या ₹०)",
      reworkHeldSuffix: (heldAmt) => `दुरुस्तीनंतर ${heldAmt}`,
      rejectedStipendLabel: "नाकारलेले १०% कष्ट मानधन",
      excessRejectedNote: (excess) => `मर्यादेबाहेरील ${excess} नग = ₹०.००`,
      totalPayableNowLabel: "आता एकूण देय रक्कम",
    },
    profitProtection: {
      title: "गट नफा संरक्षण पट्टी",
      healthyNote: "साहित्याचे नुकसान मर्यादेत आहे.",
      alertNote: "नाकारलेल्या नगांमुळे साहित्य नुकसान व मानधन कपात लागू आहे.",
      projectedProfit: "अपेक्षित ऑर्डर नफा",
      materialLoss: "नाकारलेले साहित्य नुकसान",
      effortStipend: "नाकारलेले कष्ट मानधन",
      revisedProfit: "सुधारित गट नफा",
      rejectionRateLabel: "नाकारण्याचे प्रमाण",
    },
    payoutRollup: {
      title: "सदस्यनिहाय मोबदला तक्ता",
      memberCol: "सदस्य",
      taskCol: "काम",
      gradeACol: "ग्रेड A (१००%)",
      reworkHeldCol: "दुरुस्ती (रोखलेले)",
      rejectedCapCol: "नाकारलेले (१०% मर्यादा)",
      payableNowCol: "आताचे देय",
      totalRow: "एकूण बेरीज",
      qcRestrictedTitle: "गुणवत्ता तपासणी कक्ष — मोबदला नोंदी मर्यादित",
      qcRestrictedDesc:
        "सदस्यांचा मोबदला आणि गटाचा नफा फक्त गट प्रमुख आणि संबंधित सदस्यालाच दिसतो.",
      openQualityLink: "गुणवत्ता तपासणीकडे परत जा →",
      memberSelfSubtitle: "या ऑर्डरसाठी तुमचा स्वतःचा मोबदला व पारदर्शक हिशोब.",
    },
    disputes: {
      title: "मोबदला शंका व तक्रारी",
      subtitle: "कामाचे नग, दर किंवा वजावटीबाबत कोणतीही शंका गट तपासणीसाठी नोंदवा.",
      raiseBtn: "तक्रार नोंदवा",
      cancelBtn: "रद्द करा",
      memberLabel: "सदस्य",
      generalOrderOption: "संपूर्ण ऑर्डर / गट शंका",
      reasonLabel: "तक्रारीचे कारण",
      reasonPlaceholder: "नग संख्या, दर किंवा वजावटीतील तफावत स्पष्ट करा…",
      quickReasons: [
        "मंजूर नगांच्या संख्येत तफावत",
        "प्रति नग दराबाबत स्पष्टीकरण हवे",
        "दुरुस्ती / वजावट तपासणी",
      ],
      submitBtn: "तक्रार पाठवा",
      submittingBtn: "नोंदवत आहे…",
      emptyList: "या ऑर्डरसाठी अद्याप कोणतीही तक्रार नोंदवलेली नाही.",
      statusOpen: "सुरू आहे",
      statusResolved: "निकाली निघाले",
      minReasonError: "कृपया तक्रारीचे वर्णन किमान ३ अक्षरांत लिहा.",
      submitSuccess: "तक्रार गट तपासणीसाठी यशस्वीरित्या नोंदवली आहे.",
      submitError: "सध्या तक्रार नोंदवता आली नाही.",
      resolveBtn: "निकाली काढा व समायोजन करा",
      resolvingBtn: "नोंद होत आहे…",
      resolutionNotesLabel: "निर्णय व स्पष्टीकरण नोंद",
      resolutionNotesPlaceholder: "मोजणी तपासणी, बोनस किंवा कपातीचा निर्णय लिहा",
      bonusInputLabel: "बोनस (₹)",
      deductionInputLabel: "कपात (₹)",
      resolveSuccess: "तक्रार निकाली निघाली आणि मोबदला हिशोब अद्ययावत झाला.",
      resolveError: "सध्या तक्रार निकाली काढता आली नाही.",
      resolvedByPrefix: "निर्णय",
      bonusAppliedPrefix: "बोनस जोडला",
      deductionAppliedPrefix: "कपात लागू",
      openDisputeBlocker: (count) =>
        `अंतिम गट पेमेंट मंजूर करण्यापूर्वी ${count} प्रलंबित तक्रार(री) निकाली काढणे आवश्यक आहे.`,
    },
    tracker: {
      leaderSubtitle:
        "ऑर्डरनिहाय सदस्य, गुणवत्ता तपासणीस व प्रमुख मानधन — UPI किंवा रोख स्वरूपात नोंदवा.",
      memberSubtitle:
        "तुमची स्वतःची मजुरी, स्पष्ट हिशोब आणि रोख पावतीची पुष्टी येथे पहा.",
      checkerSubtitle:
        "तपासलेल्या ऑर्डर्ससाठी तुमचे तपासणी शुल्क. सदस्यांचा मोबदला गोपनीय राहतो.",
      kpiPaidOut: "एकूण अदा केलेली रक्कम",
      kpiPendingRelease: "देणे बाकी रक्कम",
      kpiUpiCashSplit: "UPI विरुद्ध रोख भरणा",
      kpiOrdersAssigned: "नेमलेल्या ऑर्डर्स",
      kpiQcPaid: "मिळालेले तपासणी शुल्क",
      kpiQcPending: "येणे बाकी तपासणी शुल्क",
      totalOrderPayoutLabel: "एकूण वितरण",
      membersQcLeaderHint: "सदस्य + गुणवत्ता तपासणीस + प्रमुख",
      viewDetails: "पहा व अदा करा",
      hideDetails: "लपवा",
      groupMembers: "उत्पादन सदस्य",
      groupQc: "गुणवत्ता तपासणीस",
      groupLeader: "गट प्रमुख",
      coordPlusProd: (coord, prod) => `समन्वय ${coord} + उत्पादन ${prod}`,
      coordOnlyLabel: "समन्वय शुल्क",
      inspectedUnitsPill: (count, unit) => `${count} ${unit} तपासले`,
      modeUpi: "UPI",
      modeCash: "रोख",
      statusPending: "प्रलंबित",
      statusAwaitingCash: "रोख पुष्टी प्रतीक्षेत",
      statusVerifiedPaid: "प्रमाणित अदा",
      utrTag: (utr) => `UTR: ${utr}`,
      payUpiBtn: "UPI ने अदा करा",
      markCashBtn: "रोख दिले नोंदवा",
      detailsToggle: "तपशील",
      confirmCashBtn: (amountInr) => `✓ होय, मला ${amountInr} रोख मिळाले`,
      confirmingCash: "पुष्टी होत आहे…",
      upiModalTitle: "UPI पेमेंट आणि UTR नोंदवा",
      upiModalRecipient: "प्राप्तकर्ता",
      upiModalAmount: "देय रक्कम",
      upiIdLabel: "प्राप्तकर्त्याचा UPI ID",
      upiIdPlaceholder: "उदा. member@upi",
      copyUpiBtn: "UPI ID कॉपी करा",
      copiedUpi: "कॉपी झाले!",
      openUpiAppBtn: "UPI अ‍ॅपमध्ये उघडा",
      upiQrScanHint: "GPay, PhonePe, Paytm किंवा BHIM ने स्कॅन करा",
      upiInvalidHint: "स्कॅन करण्यायोग्य QR कोडसाठी वैध UPI ID (@ सह) प्रविष्ट करा.",
      utrInputLabel: "१२-अंकी UTR / व्यवहार क्रमांक",
      utrInputPlaceholder: "UPI अ‍ॅपमधून पेमेंट झाल्यावर UTR क्रमांक टाका",
      utrMinError: "कृपया किमान ६ अक्षरांचा वैध UTR क्रमांक टाका.",
      confirmUpiPaidBtn: "UPI पेमेंट पूर्ण नोंदवा",
      settlingBtn: "जतन होत आहे…",
      settlementSuccess: "पेमेंट स्थिती अद्ययावत झाली आहे.",
      settlementError: "सध्या पेमेंट नोंदवता आले नाही.",
      qcOrdersHeading: "माझ्या तपासलेल्या ऑर्डर्स व शुल्क",
      qcEmptyTitle: "अद्याप तपासलेली ऑर्डर नाही",
      qcEmptyDesc: "गुणवत्ता तपासणीत नगांची नोंद केल्यावर तुमचे तपासणी शुल्क येथे दिसेल.",
      memberEmptyDesc: "कामाची नोंद किंवा ऑर्डर वाटप झाल्यावर तुमचा मोबदला येथे दिसेल.",
      exportPayrollCsv: "पेमेंट CSV",
      exportPayrollPdf: "पेमेंट PDF",
      exportOrderCsv: "ऑर्डर CSV",
      exportOrderPdf: "ऑर्डर PDF",
    },
  },
  hi: {
    pageTitle: "भुगतान बही और चरण",
    pageSubtitle:
      "समूह YES / NO बहुमत से मंजूरी देता है → हर सदस्य को 'यह राशि क्यों मिली' दिखता है।",
    selectOrderLabel: "ऑर्डर चुनें",
    chooseOrderPlaceholder: "ऑर्डर चुनें",
    refresh: "रीफ्रेश",
    loadError: "अभी भुगतान विवरण लोड नहीं हो सका।",
    loadOrderError: "ऑर्डर का भुगतान लोड नहीं हो सका।",
    approveError: "भुगतान जारी करने की मंजूरी नहीं हो सकी।",
    tryAgain: "फिर कोशिश करें",
    speechUnsupported: "इस ब्राउज़र में आवाज़ उपलब्ध नहीं है — रीड-अलॉन्ग दिखाया जा रहा है।",
    speechReadingNow: (memberName) => `${memberName} का भुगतान विवरण पढ़ा जा रहा है…`,
    speechAudioFallback: (memberName) =>
      `इस डिवाइस पर वॉइस ऑडियो उपलब्ध नहीं है — ${memberName} के लिए रीड-अलॉन्ग चालू है।`,
    emptyTitle: "अभी कोई भुगतान विवरण उपलब्ध नहीं है",
    emptyDescription:
      "किसी ऑर्डर पर काम दर्ज होने के बाद सदस्यों की कमाई और मंजूरी चरण यहां दिखेंगे।",
    stepperTitle: "4-चरण भुगतान प्रक्रिया",
    stepperSubtitle:
      "गुणवत्ता पास होने, खरीदार के भुगतान और समूह की मंजूरी के बाद ही भुगतान जारी किया जाता है।",
    totalNetPayout: "कुल शुद्ध भुगतान",
    completedAria: "पूर्ण",
    waitingAria: "प्रतीक्षारत",
    steps: [
      { key: "work_done", title: "1. काम पूरा", subtitle: "सदस्यों ने काम दर्ज किया" },
      {
        key: "quality_passed",
        title: "2. गुणवत्ता पास",
        subtitle: "जांच सूची सत्यापित",
      },
      { key: "buyer_paid", title: "3. खरीदार भुगतान", subtitle: "समूह को भुगतान मिला" },
      {
        key: "payout_approved",
        title: "4. समूह मंजूरी",
        subtitle: "जारी करने के लिए तैयार",
      },
    ],
    gates: {
      released:
        "सभी जांच पूरी हुईं और समूह की मंजूरी मिल गई है। भुगतान जारी करने के लिए तैयार है।",
      waitingQuality:
        "भुगतान जारी करने से पहले गुणवत्ता जांच पास होने की प्रतीक्षा है।",
      waitingBuyer: "गुणवत्ता पास हो गई। खरीदार के भुगतान की पुष्टि बाकी है।",
      openBuyerLink: "खरीदार भुगतान लिंक खोलें",
      readyForQuorum:
        "गुणवत्ता पास और खरीदार भुगतान पूरा। अंतिम समूह मंजूरी के लिए तैयार।",
    },
    approving: "मंजूरी दी जा रही है…",
    approveReleaseBtn: "समूह भुगतान मंजूर करें",
    breakdownTitle: "सदस्य-वार भुगतान विवरण",
    noVerifiedLogs: "इस ऑर्डर के लिए अभी कोई सत्यापित कार्य लॉग दर्ज नहीं है।",
    netPayoutLabel: "शुद्ध भुगतान",
    acceptedLabel: "स्वीकृत",
    ratePerUnitLabel: "दर / इकाई",
    reworkLabel: "सुधार",
    whyHeading: "आपको यह राशि क्यों मिली",
    yourPayoutBadge: "आपका भुगतान",
    shareSlipBtn: "स्लिप साझा करें",
    stopSpeechBtn: "रोकें",
    readAloudBtn: "सुनें",
    tierBreakdown: {
      gradeALabel: "स्वीकृत ग्रेड A (100%)",
      reworkHeldLabel: "सुधार रोका गया (अभी ₹0)",
      reworkHeldSuffix: (heldAmt) => `ठीक होने पर ${heldAmt}`,
      rejectedStipendLabel: "अस्वीकृत 10% श्रम भत्ता",
      excessRejectedNote: (excess) => `सीमा से अधिक ${excess} इकाइयां = ₹0.00`,
      totalPayableNowLabel: "अभी कुल देय राशि",
    },
    profitProtection: {
      title: "समूह लाभ सुरक्षा पट्टी",
      healthyNote: "सामग्री नुकसान सुरक्षित सीमा के भीतर है।",
      alertNote: "अस्वीकृत इकाइयों पर सामग्री नुकसान और 10% भत्ता लागू है।",
      projectedProfit: "अनुमानित ऑर्डर लाभ",
      materialLoss: "अस्वीकृत सामग्री नुकसान",
      effortStipend: "अस्वीकृत श्रम भत्ता",
      revisedProfit: "संशोधित समूह लाभ",
      rejectionRateLabel: "अस्वीकृति दर",
    },
    payoutRollup: {
      title: "सदस्य-वार भुगतान तालिका",
      memberCol: "सदस्य",
      taskCol: "कार्य",
      gradeACol: "ग्रेड A (100%)",
      reworkHeldCol: "सुधार (रोका गया)",
      rejectedCapCol: "अस्वीकृत (10% सीमा)",
      payableNowCol: "अभी देय",
      totalRow: "कुल योग",
      qcRestrictedTitle: "निरीक्षण मोड — भुगतान विवरण सीमित",
      qcRestrictedDesc:
        "सदस्यों की कमाई और समूह लाभ केवल समूह प्रमुख और संबंधित सदस्य के लिए ही दृश्यमान हैं।",
      openQualityLink: "गुणवत्ता जांच पर लौटें →",
      memberSelfSubtitle: "इस ऑर्डर के लिए आपकी व्यक्तिगत कमाई और पारदर्शी विवरण।",
    },
    disputes: {
      title: "भुगतान प्रश्न और विवाद",
      subtitle: "इकाई गिनती, दर या कटौती से जुड़ा कोई भी प्रश्न समूह समीक्षा के लिए दर्ज करें।",
      raiseBtn: "विवाद दर्ज करें",
      cancelBtn: "रद्द करें",
      memberLabel: "सदस्य",
      generalOrderOption: "पूरा ऑर्डर / समूह प्रश्न",
      reasonLabel: "कारण / विवरण",
      reasonPlaceholder: "स्वीकृत इकाइयों, दर या कटौती के अंतर का विवरण लिखें…",
      quickReasons: [
        "स्वीकृत इकाइयों की संख्या में अंतर",
        "प्रति इकाई दर पर स्पष्टीकरण चाहिए",
        "रीवर्क / कटौती की समीक्षा",
      ],
      submitBtn: "विवाद सबमिट करें",
      submittingBtn: "सबमिट हो रहा है…",
      emptyList: "इस ऑर्डर के लिए अभी कोई विवाद दर्ज नहीं है।",
      statusOpen: "खुला है",
      statusResolved: "सुलझाया गया",
      minReasonError: "कृपया समस्या बताने के लिए कम से कम 3 अक्षर लिखें।",
      submitSuccess: "पारदर्शी समूह समीक्षा के लिए विवाद दर्ज कर लिया गया है।",
      submitError: "अभी विवाद दर्ज नहीं किया जा सका।",
      resolveBtn: "सुलझाएं व समायोजित करें",
      resolvingBtn: "सहेजा जा रहा है…",
      resolutionNotesLabel: "समाधान निर्णय नोट्स",
      resolutionNotesPlaceholder: "गिनती जांच, बोनस या कटौती का निर्णय लिखें",
      bonusInputLabel: "बोनस (₹)",
      deductionInputLabel: "कटौती (₹)",
      resolveSuccess: "विवाद सुलझ गया और ऑर्डर भुगतान विवरण अपडेट हो गया।",
      resolveError: "अभी विवाद सुलझाया नहीं जा सका।",
      resolvedByPrefix: "द्वारा सुलझाया गया",
      bonusAppliedPrefix: "बोनस जोड़ा गया",
      deductionAppliedPrefix: "कटौती लागू",
      openDisputeBlocker: (count) =>
        `अंतिम समूह भुगतान जारी करने से पहले ${count} लंबित विवाद सुलझाना आवश्यक है।`,
    },
    tracker: {
      leaderSubtitle:
        "ऑर्डर-वार सदस्य, गुणवत्ता जांचकर्ता और प्रमुख भुगतान — UPI या नकद से निपटाएं।",
      memberSubtitle:
        "आपकी व्यक्तिगत कमाई, पूरा हिसाब और नकद प्राप्ति की पुष्टि यहां देखें।",
      checkerSubtitle:
        "आपकी जांची गई ऑर्डर्स का निरीक्षण शुल्क। सदस्यों की मजदूरी निजी रहती है।",
      kpiPaidOut: "कुल भुगतान किया गया",
      kpiPendingRelease: "बाकी भुगतान",
      kpiUpiCashSplit: "UPI बनाम नकद भुगतान",
      kpiOrdersAssigned: "सौंपे गए ऑर्डर",
      kpiQcPaid: "मिला निरीक्षण शुल्क",
      kpiQcPending: "बकाया निरीक्षण शुल्क",
      totalOrderPayoutLabel: "कुल ऑर्डर भुगतान",
      membersQcLeaderHint: "सदस्य + गुणवत्ता जांचकर्ता + प्रमुख",
      viewDetails: "देखें व भुगतान करें",
      hideDetails: "छुपाएं",
      groupMembers: "उत्पादन सदस्य",
      groupQc: "गुणवत्ता जांचकर्ता",
      groupLeader: "समूह प्रमुख",
      coordPlusProd: (coord, prod) => `समन्वय ${coord} + उत्पादन ${prod}`,
      coordOnlyLabel: "समन्वय शुल्क",
      inspectedUnitsPill: (count, unit) => `${count} ${unit} जांचे गए`,
      modeUpi: "UPI",
      modeCash: "नकद",
      statusPending: "लंबित",
      statusAwaitingCash: "नकद पुष्टि बाकी",
      statusVerifiedPaid: "सत्यापित भुगतान",
      utrTag: (utr) => `UTR: ${utr}`,
      payUpiBtn: "UPI से भुगतान करें",
      markCashBtn: "नकद भुगतान दर्ज करें",
      detailsToggle: "विवरण",
      confirmCashBtn: (amountInr) => `✓ हां, मुझे ${amountInr} नकद मिले`,
      confirmingCash: "पुष्टि हो रही है…",
      upiModalTitle: "UPI भुगतान और UTR दर्ज करें",
      upiModalRecipient: "प्राप्तकर्ता",
      upiModalAmount: "देय राशि",
      upiIdLabel: "प्राप्तकर्ता UPI ID",
      upiIdPlaceholder: "उदा. member@upi",
      copyUpiBtn: "UPI ID कॉपी करें",
      copiedUpi: "कॉपी हो गया!",
      openUpiAppBtn: "UPI ऐप में खोलें",
      upiQrScanHint: "GPay, PhonePe, Paytm या BHIM से स्कैन करें",
      upiInvalidHint: "स्कैन करने योग्य QR कोड के लिए वैध UPI ID (@ सहित) दर्ज करें।",
      utrInputLabel: "12-अंकीय UTR / लेनदेन संदर्भ",
      utrInputPlaceholder: "UPI ऐप में भुगतान के बाद UTR नंबर दर्ज करें",
      utrMinError: "कम से कम 6 अक्षरों का वैध UTR संदर्भ दर्ज करें।",
      confirmUpiPaidBtn: "UPI भुगतान पक्का करें",
      settlingBtn: "सहेजा जा रहा है…",
      settlementSuccess: "भुगतान स्थिति सफलतापूर्वक अपडेट हुई।",
      settlementError: "अभी भुगतान दर्ज नहीं किया जा सका।",
      qcOrdersHeading: "मेरे जांचे गए ऑर्डर और शुल्क",
      qcEmptyTitle: "अभी कोई जांचा गया ऑर्डर नहीं",
      qcEmptyDesc: "जब आप गुणवत्ता जांच में इकाइयाँ जांचेंगी, आपका निरीक्षण शुल्क यहां दिखेगा।",
      memberEmptyDesc: "कार्य दर्ज होने या ऑर्डर मिलने के बाद आपका भुगतान यहां दिखाई देगा।",
      exportPayrollCsv: "पेरोल CSV",
      exportPayrollPdf: "पेरोल PDF",
      exportOrderCsv: "ऑर्डर CSV",
      exportOrderPdf: "ऑर्डर PDF",
    },
  },
  kn: {
    pageTitle: "ಪಾವತಿ ದಾಖಲೆಗಳು ಮತ್ತು ಹಂತಗಳು",
    pageSubtitle:
      "ಗುಂಪು YES / NO ಮತ ಚಲಾಯಿಸುತ್ತದೆ → ಪ್ರತಿ ಸದಸ್ಯರಿಗೂ 'ನನಗೆ ಇದು ಏಕೆ ಸಿಕ್ಕಿತು' ಎಂಬುದು ಕಾಣಿಸುತ್ತದೆ.",
    selectOrderLabel: "ಆರ್ಡರ್ ಆಯ್ಕೆಮಾಡಿ",
    chooseOrderPlaceholder: "ಒಂದು ಆರ್ಡರ್ ಆಯ್ಕೆಮಾಡಿ",
    refresh: "ರಿಫ್ರೆಶ್",
    loadError: "ಈಗ ಪಾವತಿ ವಿವರಗಳನ್ನು ಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.",
    loadOrderError: "ಆರ್ಡರ್ ಪಾವತಿಗಳನ್ನು ಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.",
    approveError: "ಪಾವತಿ ಬಿಡುಗಡೆಯನ್ನು ಅನುಮೋದಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.",
    tryAgain: "ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ",
    speechUnsupported: "ಈ ಬ್ರೌಸರ್‌ನಲ್ಲಿ ಧ್ವನಿ ಆಡಿಯೋ ಲಭ್ಯವಿಲ್ಲ — ಜೊತೆಗೆ ಓದುವ ಹೈಲೈಟ್ ತೋರಿಸಲಾಗುತ್ತಿದೆ.",
    speechReadingNow: (memberName) => `${memberName} ಅವರ ಪಾವತಿ ವಿವರಣೆಯನ್ನು ಓದಲಾಗುತ್ತಿದೆ…`,
    speechAudioFallback: (memberName) =>
      `ಈ ಸಾಧನದಲ್ಲಿ ಧ್ವನಿ ಆಡಿಯೋ ಲಭ್ಯವಿಲ್ಲ — ${memberName} ಅವರಿಗಾಗಿ ಜೊತೆಗೆ ಓದುವಿಕೆ ಸಕ್ರಿಯವಾಗಿದೆ.`,
    emptyTitle: "ಇನ್ನೂ ಯಾವುದೇ ಪಾವತಿ ದಾಖಲೆಗಳು ಲಭ್ಯವಿಲ್ಲ",
    emptyDescription:
      "ಆರ್ಡರ್‌ನಲ್ಲಿ ಕೆಲಸ ದಾಖಲಾದ ನಂತರ, ಸದಸ್ಯರ ಗಳಿಕೆ ಮತ್ತು ಅನುಮೋದನೆ ಹಂತಗಳು ಇಲ್ಲಿ ಕಾಣಿಸುತ್ತವೆ.",
    stepperTitle: "4-ಹಂತದ ಪಾವತಿ ಪ್ರಕ್ರಿಯೆ",
    stepperSubtitle:
      "ಗುಣಮಟ್ಟ ತೇರ್ಗಡೆಯಾದ ನಂತರ, ಖರೀದಿದಾರರು ಪಾವತಿಸಿದ ನಂತರ ಮತ್ತು ಗುಂಪು ಅನುಮೋದಿಸಿದ ನಂತರವೇ ಪಾವತಿ ಬಿಡುಗಡೆಯಾಗುತ್ತದೆ.",
    totalNetPayout: "ಒಟ್ಟು ನಿವ್ವಳ ಪಾವತಿ",
    completedAria: "ಪೂರ್ಣಗೊಂಡಿದೆ",
    waitingAria: "ಕಾಯುತ್ತಿದೆ",
    steps: [
      { key: "work_done", title: "1. ಕೆಲಸ ಪೂರ್ಣ", subtitle: "ಸದಸ್ಯರಿಂದ ಘಟಕಗಳು ದಾಖಲಾಗಿವೆ" },
      {
        key: "quality_passed",
        title: "2. ಗುಣಮಟ್ಟ ತೇರ್ಗಡೆ",
        subtitle: "ಆರ್ಡರ್ ಪರಿಶೀಲನಾ ಪಟ್ಟಿ ದೃಢೀಕರಿಸಲಾಗಿದೆ",
      },
      { key: "buyer_paid", title: "3. ಖರೀದಿದಾರರ ಪಾವತಿ", subtitle: "ಗುಂಪಿನ ಪಾವತಿ ಸ್ವೀಕೃತ" },
      {
        key: "payout_approved",
        title: "4. ಗುಂಪಿನ ಅನುಮೋದನೆ",
        subtitle: "ಬಿಡುಗಡೆಗೆ ಸಿದ್ಧ",
      },
    ],
    gates: {
      released:
        "ಎಲ್ಲಾ ಪರಿಶೀಲನೆಗಳು ತೇರ್ಗಡೆಯಾಗಿವೆ ಮತ್ತು ಗುಂಪು ಅನುಮೋದಿಸಿದೆ. ಪಾವತಿಗಳು ಬಿಡುಗಡೆಗೆ ಸಿದ್ಧವಾಗಿವೆ.",
      waitingQuality:
        "ಪಾವತಿ ಬಿಡುಗಡೆಯ ಮೊದಲು ಗುಣಮಟ್ಟ ಪರಿಶೀಲನೆ ತೇರ್ಗಡೆಯಾಗಲು ಕಾಯಲಾಗುತ್ತಿದೆ.",
      waitingBuyer: "ಗುಣಮಟ್ಟ ತೇರ್ಗಡೆಯಾಗಿದೆ. ಖರೀದಿದಾರರ ಪಾವತಿ ದೃಢೀಕರಣಕ್ಕಾಗಿ ಕಾಯಲಾಗುತ್ತಿದೆ.",
      openBuyerLink: "ಖರೀದಿದಾರರ ಪಾವತಿ ಲಿಂಕ್ ತೆರೆಯಿರಿ",
      readyForQuorum:
        "ಗುಣಮಟ್ಟ ತೇರ್ಗಡೆಯಾಗಿದೆ ಮತ್ತು ಖರೀದಿದಾರರು ಪಾವತಿಸಿದ್ದಾರೆ. ಅಂತಿಮ ಬಿಡುಗಡೆಯ ಮೊದಲು ಗುಂಪಿನ ಮತಗಳು ಅಗತ್ಯವಿದೆ.",
    },
    approving: "ಅನುಮೋದಿಸಲಾಗುತ್ತಿದೆ…",
    approveReleaseBtn: "ಗುಂಪಿನ ಪಾವತಿ ಅನುಮೋದಿಸಿ",
    breakdownTitle: "ಸದಸ್ಯವಾರು ಪಾವತಿ ವಿವರಣೆ",
    noVerifiedLogs: "ಈ ಆರ್ಡರ್‌ಗೆ ಇನ್ನೂ ಯಾವುದೇ ಪರಿಶೀಲಿಸಿದ ಕೆಲಸದ ದಾಖಲೆಗಳು ದಾಖಲಾಗಿಲ್ಲ.",
    netPayoutLabel: "ನಿವ್ವಳ ಪಾವತಿ",
    acceptedLabel: "ಸ್ವೀಕೃತ",
    ratePerUnitLabel: "ದರ / ಘಟಕ",
    reworkLabel: "ಸರಿಪಡಿಸುವಿಕೆ ಅಗತ್ಯ",
    whyHeading: "ನಿಮಗೆ ಈ ಮೊತ್ತ ಏಕೆ ಸಿಕ್ಕಿತು",
    yourPayoutBadge: "ನಿಮ್ಮ ಪಾವತಿ",
    shareSlipBtn: "ರಸೀದಿ ಹಂಚಿ",
    stopSpeechBtn: "ನಿಲ್ಲಿಸಿ",
    readAloudBtn: "ಗಟ್ಟಿಯಾಗಿ ಓದಿ",
    tierBreakdown: {
      gradeALabel: "ಸ್ವೀಕೃತ ಗ್ರೇಡ್ A (100%)",
      reworkHeldLabel: "ಸರಿಪಡಿಸುವಿಕೆಗೆ ತಡೆಹಿಡಿಯಲಾಗಿದೆ (ಈಗ 0%)",
      reworkHeldSuffix: (heldAmt) => `ಸರಿಪಡಿಸಿದ ನಂತರ ${heldAmt}`,
      rejectedStipendLabel: "ತಿರಸ್ಕೃತ 10% ಶ್ರಮ ಭತ್ಯೆ",
      excessRejectedNote: (excess) => `5% ಮಿತಿಗಿಂತ ಹೆಚ್ಚಾದ ${excess} = ₹0.00`,
      totalPayableNowLabel: "ಈಗ ಪಾವತಿಸಬೇಕಾದ ಒಟ್ಟು ಮೊತ್ತ",
    },
    profitProtection: {
      title: "ಗುಂಪಿನ ಲಾಭ ರಕ್ಷಣಾ ಪಟ್ಟಿ",
      healthyNote: "ಸಾಮಗ್ರಿ ವ್ಯರ್ಥವು ಸುರಕ್ಷಿತ ಮಿತಿಯಲ್ಲಿದೆ.",
      alertNote: "ತಿರಸ್ಕೃತ ಘಟಕಗಳ ಮೇಲೆ ಸಾಮಗ್ರಿ ಮತ್ತು ಭತ್ಯೆ ಕಡಿತಗಳು ಸಕ್ರಿಯವಾಗಿವೆ.",
      projectedProfit: "ನಿರೀಕ್ಷಿತ ಆರ್ಡರ್ ಲಾಭ",
      materialLoss: "ತಿರಸ್ಕೃತ ಸಾಮಗ್ರಿ ನಷ್ಟ",
      effortStipend: "ತಿರಸ್ಕೃತ ಶ್ರಮ ಭತ್ಯೆ",
      revisedProfit: "ಪರಿಷ್ಕೃತ ಗುಂಪಿನ ಲಾಭ",
      rejectionRateLabel: "ತಿರಸ್ಕರಣೆ ದರ",
    },
    payoutRollup: {
      title: "ಸದಸ್ಯವಾರು ಪಾವತಿ ಸಾರಾಂಶ ಪಟ್ಟಿ",
      memberCol: "ಸದಸ್ಯೆ",
      taskCol: "ಕೆಲಸ",
      gradeACol: "ಗ್ರೇಡ್ A (100%)",
      reworkHeldCol: "ಸರಿಪಡಿಸುವಿಕೆ (ತಡೆಹಿಡಿದದ್ದು)",
      rejectedCapCol: "ತಿರಸ್ಕೃತ (10% ಮಿತಿ)",
      payableNowCol: "ಈಗ ಪಾವತಿಸಬೇಕಾದದ್ದು",
      totalRow: "ಆರ್ಡರ್ ಒಟ್ಟು",
      qcRestrictedTitle: "ಪರಿಶೀಲನಾ ಮೋಡ್ — ಪಾವತಿ ದಾಖಲೆಗಳು ನಿರ್ಬಂಧಿತವಾಗಿವೆ",
      qcRestrictedDesc:
        "ಸದಸ್ಯರ ಗಳಿಕೆ ಮತ್ತು ಗುಂಪಿನ ಲಾಭಾಂಶಗಳು ಗುಂಪಿನ ನಾಯಕಿ ಮತ್ತು ಸಂಬಂಧಿತ ಸದಸ್ಯರಿಗೆ ಮಾತ್ರ ಗೋಚರಿಸುತ್ತವೆ.",
      openQualityLink: "ಗುಣಮಟ್ಟ ಪರಿಶೀಲನೆಗೆ ಹಿಂತಿರುಗಿ →",
      memberSelfSubtitle: "ಈ ಆರ್ಡರ್‌ಗಾಗಿ ನಿಮ್ಮ ವೈಯಕ್ತಿಕ ಗಳಿಕೆ ಮತ್ತು ಪಾರದರ್ಶಕ ವಿವರಣೆ.",
    },
    disputes: {
      title: "ಪಾವತಿ ಪ್ರಶ್ನೆಗಳು ಮತ್ತು ತಕರಾರುಗಳು",
      subtitle: "ಪಾರದರ್ಶಕ ಗುಂಪು ಪರಿಶೀಲನೆಗಾಗಿ ಯಾವುದೇ ಪೀಸ್-ಎಣಿಕೆ, ದರ ಅಥವಾ ಕಡಿತದ ಪ್ರಶ್ನೆಯನ್ನು ದಾಖಲಿಸಿ.",
      raiseBtn: "ತಕರಾರು ದಾಖಲಿಸಿ",
      cancelBtn: "ರದ್ದುಮಾಡಿ",
      memberLabel: "ಸದಸ್ಯೆ",
      generalOrderOption: "ಸಂಪೂರ್ಣ ಆರ್ಡರ್ / ಗುಂಪಿನ ಪ್ರಶ್ನೆ",
      reasonLabel: "ಕಾರಣ / ಪ್ರಶ್ನೆ",
      reasonPlaceholder: "ಪೀಸ್-ಎಣಿಕೆ, ದರ ಅಥವಾ ಕಡಿತದ ಕುರಿತು ವಿವರಿಸಿ…",
      quickReasons: [
        "ಸ್ವೀಕರಿಸಿದ ಪೀಸ್ ಸಂಖ್ಯೆಯಲ್ಲಿ ವ್ಯತ್ಯಾಸ",
        "ಪ್ರತಿ ವಸ್ತುವಿನ ಕೂಲಿ ಸ್ಪಷ್ಟೀಕರಣ ಬೇಕು",
        "ಸರಿಪಡಿಸುವಿಕೆ ಅಥವಾ ಕಡಿತ ಪರಿಶೀಲನೆ",
      ],
      submitBtn: "ತಕರಾರು ಸಲ್ಲಿಸಿ",
      submittingBtn: "ಸಲ್ಲಿಸಲಾಗುತ್ತಿದೆ…",
      emptyList: "ಈ ಆರ್ಡರ್‌ಗೆ ಯಾವುದೇ ತಕರಾರುಗಳನ್ನು ದಾಖಲಿಸಲಾಗಿಲ್ಲ.",
      statusOpen: "ತೆರೆದಿದೆ",
      statusResolved: "ಪರಿಹರಿಸಲಾಗಿದೆ",
      minReasonError: "ದಯವಿಟ್ಟು ಸಮಸ್ಯೆಯನ್ನು ವಿವರಿಸಲು ಕನಿಷ್ಠ 3 ಅಕ್ಷರಗಳನ್ನು ನಮೂದಿಸಿ.",
      submitSuccess: "ಪಾರದರ್ಶಕ ಗುಂಪು ಪರಿಶೀಲನೆಗಾಗಿ ತಕರಾರನ್ನು ದಾಖಲಿಸಲಾಗಿದೆ.",
      submitError: "ಈಗ ತಕರಾರನ್ನು ದಾಖಲಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.",
      resolveBtn: "ಪರಿಹರಿಸಿ ಮತ್ತು ಸರಿಹೊಂದಿಸಿ",
      resolvingBtn: "ಪರಿಹರಿಸಲಾಗುತ್ತಿದೆ…",
      resolutionNotesLabel: "ಪರಿಹಾರ ನಿರ್ಧಾರದ ಟಿಪ್ಪಣಿಗಳು",
      resolutionNotesPlaceholder: "ಎಣಿಕೆ ಪರಿಶೀಲನೆ, ಬೋನಸ್ ಅಥವಾ ಕಡಿತದ ನಿರ್ಧಾರವನ್ನು ವಿವರಿಸಿ",
      bonusInputLabel: "ಬೋನಸ್ (₹)",
      deductionInputLabel: "ಕಡಿತ (₹)",
      resolveSuccess: "ತಕರಾರು ಪರಿಹಾರವಾಗಿದೆ ಮತ್ತು ಆರ್ಡರ್ ಪಾವತಿ ಸಾರಾಂಶವನ್ನು ನವೀಕರಿಸಲಾಗಿದೆ.",
      resolveError: "ಈಗ ತಕರಾರನ್ನು ಪರಿಹರಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.",
      resolvedByPrefix: "ಪರಿಹರಿಸಿದವರು",
      bonusAppliedPrefix: "ಬೋನಸ್ ಅನ್ವಯಿಸಲಾಗಿದೆ",
      deductionAppliedPrefix: "ಕಡಿತ ಅನ್ವಯಿಸಲಾಗಿದೆ",
      openDisputeBlocker: (count) =>
        `ಅಂತಿಮ ಗುಂಪು ಪಾವತಿಯನ್ನು ಬಿಡುಗಡೆ ಮಾಡುವ ಮೊದಲು ${count} ತೆರೆದ ತಕರಾರು(ಗಳನ್ನು) ಪರಿಹರಿಸಬೇಕು.`,
    },
    tracker: {
      leaderSubtitle:
        "ಸದಸ್ಯರು, ಗುಣಮಟ್ಟ ಪರಿಶೀಲಕಿ ಮತ್ತು ನಾಯಕಿಯ ಆರ್ಡರ್-ವಾರು ಪಾವತಿಗಳು — UPI ಅಥವಾ ನಗದು ಮೂಲಕ ಇತ್ಯರ್ಥಪಡಿಸಿ.",
      memberSubtitle:
        "ಪ್ರತಿ ವಸ್ತುವಿನ ನಿಮ್ಮ ವೈಯಕ್ತಿಕ ಗಳಿಕೆ, ಪ್ರತಿ ರೂಪಾಯಿ ಪಾವತಿಯ ಕಾರಣ ಮತ್ತು ನಗದು ರಸೀದಿ ದೃಢೀಕರಣಗಳು.",
      checkerSubtitle:
        "ಪರಿಶೀಲಿಸಿದ ಆರ್ಡರ್‌ಗಳ ನಿಮ್ಮ ಪರಿಶೀಲನಾ ಶುಲ್ಕಗಳು. ಸದಸ್ಯರ ಕೂಲಿ ಗೌಪ್ಯವಾಗಿರುತ್ತದೆ.",
      kpiPaidOut: "ಒಟ್ಟು ಪಾವತಿಸಿದ ಮೊತ್ತ",
      kpiPendingRelease: "ಬಿಡುಗಡೆ ಬಾಕಿ",
      kpiUpiCashSplit: "UPI vs ನಗದು ಪಾವತಿ",
      kpiOrdersAssigned: "ಹಂಚಲಾದ ಆರ್ಡರ್‌ಗಳು",
      kpiQcPaid: "ಪಾವತಿಸಿದ ಪರಿಶೀಲನಾ ಶುಲ್ಕಗಳು",
      kpiQcPending: "ಬಾಕಿ ಇರುವ ಪರಿಶೀಲನಾ ಶುಲ್ಕಗಳು",
      totalOrderPayoutLabel: "ಒಟ್ಟು ಪಾವತಿ",
      membersQcLeaderHint: "ಸದಸ್ಯರು + ಗುಣಮಟ್ಟ ಪರಿಶೀಲಕಿ + ನಾಯಕಿ",
      viewDetails: "ನಿರ್ವಹಿಸಿ ಮತ್ತು ಪಾವತಿಸಿ",
      hideDetails: "ಕುಗ್ಗಿಸಿ",
      groupMembers: "ಉತ್ಪಾದನಾ ಸದಸ್ಯರು",
      groupQc: "ಗುಣಮಟ್ಟ ಪರಿಶೀಲಕಿ",
      groupLeader: "ಸ್ವಸಹಾಯ ಸಂಘದ ನಾಯಕಿ",
      coordPlusProd: (coord, prod) => `ಸಮನ್ವಯ ${coord} + ಉತ್ಪಾದನೆ ${prod}`,
      coordOnlyLabel: "ಸಮನ್ವಯ ಶುಲ್ಕ",
      inspectedUnitsPill: (count, unit) => `${count} ${unit} ಪರಿಶೀಲಿಸಲಾಗಿದೆ`,
      modeUpi: "UPI",
      modeCash: "ನಗದು",
      statusPending: "ಬಾಕಿ ಇದೆ",
      statusAwaitingCash: "ನಗದು ದೃಢೀಕರಣಕ್ಕೆ ಕಾಯುತ್ತಿದೆ",
      statusVerifiedPaid: "ದೃಢೀಕೃತ ಪಾವತಿ",
      utrTag: (utr) => `UTR: ${utr}`,
      payUpiBtn: "UPI ಮೂಲಕ ಪಾವತಿಸಿ",
      markCashBtn: "ನಗದು ಪಾವತಿಸಿದೆ ಎಂದು ಗುರುತಿಸಿ",
      detailsToggle: "ವಿವರಗಳು",
      confirmCashBtn: (amountInr) => `✓ ಹೌದು, ನನಗೆ ${amountInr} ನಗದು ಸಿಕ್ಕಿದೆ`,
      confirmingCash: "ದೃಢೀಕರಿಸಲಾಗುತ್ತಿದೆ…",
      upiModalTitle: "UPI ಪಾವತಿ ಮತ್ತು UTR ದಾಖಲಿಸಿ",
      upiModalRecipient: "ಸ್ವೀಕರಿಸುವವರು",
      upiModalAmount: "ಪಾವತಿಸಬೇಕಾದ ಮೊತ್ತ",
      upiIdLabel: "ಸ್ವೀಕರಿಸುವವರ UPI ID",
      upiIdPlaceholder: "ಉದಾ. member@upi",
      copyUpiBtn: "UPI ID ನಕಲಿಸಿ",
      copiedUpi: "ನಕಲಿಸಲಾಗಿದೆ!",
      openUpiAppBtn: "UPI ಆ್ಯಪ್‌ನಲ್ಲಿ ತೆರೆಯಿರಿ",
      upiQrScanHint: "GPay, PhonePe, Paytm ಅಥವಾ BHIM ಮೂಲಕ ಸ್ಕ್ಯಾನ್ ಮಾಡಿ",
      upiInvalidHint: "ಸ್ಕ್ಯಾನ್ ಮಾಡಬಹುದಾದ QR ಕೋಡ್ ರಚಿಸಲು ಮಾನ್ಯವಾದ UPI ID (@ ಸಹಿತ) ನಮೂದಿಸಿ.",
      utrInputLabel: "12-ಅಂಕಿಯ UTR / ವಹಿವಾಟು ಉಲ್ಲೇಖ",
      utrInputPlaceholder: "UPI ಆ್ಯಪ್‌ನಲ್ಲಿ ಪಾವತಿಸಿದ ನಂತರ UTR ಸಂಖ್ಯೆಯನ್ನು ನಮೂದಿಸಿ",
      utrMinError: "ಮಾನ್ಯವಾದ UTR ಉಲ್ಲೇಖವನ್ನು ನಮೂದಿಸಿ (ಕನಿಷ್ಠ 6 ಅಕ್ಷರಗಳು).",
      confirmUpiPaidBtn: "UPI ಪಾವತಿ ದೃಢೀಕರಿಸಿ",
      settlingBtn: "ಉಳಿಸಲಾಗುತ್ತಿದೆ…",
      settlementSuccess: "ಪಾವತಿ ಸ್ಥಿತಿಯನ್ನು ಯಶಸ್ವಿಯಾಗಿ ನವೀಕರಿಸಲಾಗಿದೆ.",
      settlementError: "ಈಗ ಪಾವತಿಯನ್ನು ದಾಖಲಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.",
      qcOrdersHeading: "ನಾನು ಪರಿಶೀಲಿಸಿದ ಆರ್ಡರ್‌ಗಳು ಮತ್ತು ಶುಲ್ಕಗಳು",
      qcEmptyTitle: "ಇನ್ನೂ ಯಾವುದೇ ಪರಿಶೀಲಿಸಿದ ಆರ್ಡರ್‌ಗಳಿಲ್ಲ",
      qcEmptyDesc: "ಗುಣಮಟ್ಟ ಪರಿಶೀಲನೆಯಲ್ಲಿ ನೀವು ಆರ್ಡರ್ ಘಟಕಗಳನ್ನು ಪರಿಶೀಲಿಸಿದ ನಂತರ, ನಿಮ್ಮ ಪರಿಶೀಲನಾ ಶುಲ್ಕ ಇಲ್ಲಿ ಕಾಣಿಸುತ್ತದೆ.",
      memberEmptyDesc: "ನೀವು ಕೆಲಸವನ್ನು ದಾಖಲಿಸಿದ ನಂತರ ಅಥವಾ ನಿಮಗೆ ಆರ್ಡರ್ ಹಂಚಿಕೆಯಾದ ನಂತರ, ನಿಮ್ಮ ವೈಯಕ್ತಿಕ ಪಾವತಿ ಇಲ್ಲಿ ಕಾಣಿಸುತ್ತದೆ.",
      exportPayrollCsv: "ಪಾವತಿ CSV",
      exportPayrollPdf: "ಪಾವತಿ PDF",
      exportOrderCsv: "ಆರ್ಡರ್ CSV",
      exportOrderPdf: "ಆರ್ಡರ್ PDF",
    },
  },
};

export interface ShareSlipModalCopy {
  quoteHeading: string;
  payoutHeading: string;
  subtitle: string;
  closeAria: string;
  upiLabel: string;
  upiPlaceholder: string;
  refLabel: string;
  refPlaceholder: string;
  brandTitle: string;
  brandSubtitle: string;
  quoteBadge: string;
  payoutBadge: string;
  datePrefix: string;
  orderLabel: string;
  buyerPrefix: string;
  quantityPrefix: string;
  duePrefix: string;
  totalQuotedPrice: string;
  perUnitSuffix: string;
  memberLabel: string;
  stagePrefix: string;
  acceptedPrefix: string;
  bonusLabel: string;
  deductionsLabel: string;
  pendingRework: string;
  netPayout: string;
  explanationPrefix: string;
  qualityPassed: string;
  qualityPending: string;
  buyerPaid: string;
  buyerPending: string;
  groupApproved: string;
  groupPending: string;
  upiRefTitle: string;
  upiIdPrefix: string;
  refPrefix: string;
  scanHint: string;
  copied: string;
  copySummary: string;
  whatsapp: string;
  sms: string;
  smsCopiedNotice: string;
  printPdf: string;
  downloadCsv: string;
  downloadPdf: string;
}

export interface SmsShareCopy {
  shareViaSms: string;
  shareQuoteSms: string;
  shareLinkSms: string;
  sendTaskSms: string;
  sendQuorumSms: string;
  sendPaySms: string;
  sendReworkSms: string;
  reworkMemberLabel: string;
  smsReadyToast: string;
  smsReadyForRecipientToast: (recipient: string, phone?: string) => string;
}

export const SMS_SHARE_COPY: Record<Locale, SmsShareCopy> = {
  en: {
    shareViaSms: "Share via SMS",
    shareQuoteSms: "Share Quote via SMS",
    shareLinkSms: "Share Link via SMS",
    sendTaskSms: "Send Task via SMS",
    sendQuorumSms: "Send Vote Reminder via SMS",
    sendPaySms: "Send Pay via SMS",
    sendReworkSms: "Send Needs Fix SMS",
    reworkMemberLabel: "Notify Member via SMS",
    smsReadyToast: "SMS ready & copied",
    smsReadyForRecipientToast: (recipient, phone) =>
      phone
        ? `SMS ready & copied for ${recipient} (${phone})`
        : `SMS ready & copied for ${recipient}`,
  },
  mr: {
    shareViaSms: "SMS द्वारे पाठवा",
    shareQuoteSms: "दरपत्रक SMS ने पाठवा",
    shareLinkSms: "लिंक SMS ने पाठवा",
    sendTaskSms: "काम SMS ने पाठवा",
    sendQuorumSms: "बहुमत आठवण SMS ने पाठवा",
    sendPaySms: "मोबदला SMS ने पाठवा",
    sendReworkSms: "दुरुस्ती SMS पाठवा",
    reworkMemberLabel: "सदस्याला SMS ने कळवा",
    smsReadyToast: "SMS तयार आणि कॉपी केला",
    smsReadyForRecipientToast: (recipient, phone) =>
      phone
        ? `${recipient} (${phone}) साठी SMS तयार आणि कॉपी केला`
        : `${recipient} साठी SMS तयार आणि कॉपी केला`,
  },
  hi: {
    shareViaSms: "SMS से भेजें",
    shareQuoteSms: "कोटेशन SMS से भेजें",
    shareLinkSms: "लिंक SMS से भेजें",
    sendTaskSms: "कार्य SMS से भेजें",
    sendQuorumSms: "बहुमत अनुस्मारक SMS से भेजें",
    sendPaySms: "भुगतान SMS से भेजें",
    sendReworkSms: "सुधार SMS भेजें",
    reworkMemberLabel: "सदस्य को SMS से सूचित करें",
    smsReadyToast: "SMS तैयार और कॉपी किया गया",
    smsReadyForRecipientToast: (recipient, phone) =>
      phone
        ? `${recipient} (${phone}) के लिए SMS तैयार और कॉपी किया गया`
        : `${recipient} के लिए SMS तैयार और कॉपी किया गया`,
  },
  kn: {
    shareViaSms: "SMS ಮೂಲಕ ಹಂಚಿಕೊಳ್ಳಿ",
    shareQuoteSms: "SMS ಮೂಲಕ ದರ ಪಟ್ಟಿ ಹಂಚಿ",
    shareLinkSms: "SMS ಮೂಲಕ ಲಿಂಕ್ ಹಂಚಿ",
    sendTaskSms: "SMS ಮೂಲಕ ಕೆಲಸ ಕಳುಹಿಸಿ",
    sendQuorumSms: "SMS ಮೂಲಕ ಮತದಾನ ಜ್ಞಾಪನೆ ಕಳುಹಿಸಿ",
    sendPaySms: "SMS ಮೂಲಕ ಪಾವತಿ ಕಳುಹಿಸಿ",
    sendReworkSms: "ಸರಿಪಡಿಸುವಿಕೆ SMS ಕಳುಹಿಸಿ",
    reworkMemberLabel: "SMS ಮೂಲಕ ಸದಸ್ಯರಿಗೆ ತಿಳಿಸಿ",
    smsReadyToast: "SMS ಸಿದ್ಧವಾಗಿದೆ ಮತ್ತು ನಕಲಿಸಲಾಗಿದೆ",
    smsReadyForRecipientToast: (recipient, phone) =>
      phone
        ? `${recipient} (${phone}) ಅವರಿಗಾಗಿ SMS ಸಿದ್ಧವಾಗಿದೆ ಮತ್ತು ನಕಲಿಸಲಾಗಿದೆ`
        : `${recipient} ಅವರಿಗಾಗಿ SMS ಸಿದ್ಧವಾಗಿದೆ ಮತ್ತು ನಕಲಿಸಲಾಗಿದೆ`,
  },
};

export const SHARE_SLIP_MODAL_COPY: Record<Locale, ShareSlipModalCopy> = {
  en: {
    quoteHeading: "Share Buyer Quote",
    payoutHeading: "Share Member Payout Slip",
    subtitle:
      "Add an optional UPI ID or payment reference, then share or save below.",
    closeAria: "Close slip preview",
    upiLabel: "UPI ID for QR (optional)",
    upiPlaceholder: "e.g. unnati.shg@upi",
    refLabel: "Payment / UTR Reference (optional)",
    refPlaceholder: "e.g. UTR-43289102",
    brandTitle: "UNNATI",
    brandSubtitle: "Women’s Self-Help Group Bulk Order Platform",
    quoteBadge: "Buyer Quote",
    payoutBadge: "Payout Receipt",
    datePrefix: "Date",
    orderLabel: "Order",
    buyerPrefix: "Buyer",
    quantityPrefix: "Quantity",
    duePrefix: "Due",
    totalQuotedPrice: "Total Quoted Price",
    perUnitSuffix: "per unit",
    memberLabel: "Member",
    stagePrefix: "Stage",
    acceptedPrefix: "Accepted",
    bonusLabel: "Bonus",
    deductionsLabel: "Deductions",
    pendingRework: "Needs Fix (Pending)",
    netPayout: "Net Payout",
    explanationPrefix: "Plain-language explanation:",
    qualityPassed: "✓ Quality Passed",
    qualityPending: "Quality Pending",
    buyerPaid: "✓ Buyer Paid",
    buyerPending: "Buyer Payment Pending",
    groupApproved: "✓ Group Approved",
    groupPending: "Group Approval Pending",
    upiRefTitle: "UPI Payment Reference",
    upiIdPrefix: "UPI ID",
    refPrefix: "Ref / UTR",
    scanHint: "Scan with any UPI app",
    copied: "Copied!",
    copySummary: "Copy Summary",
    whatsapp: "WhatsApp",
    sms: "SMS",
    smsCopiedNotice: "SMS ready & copied",
    printPdf: "Save PDF",
    downloadCsv: "Download CSV",
    downloadPdf: "Download PDF",
  },
  mr: {
    quoteHeading: "दरपत्रक पाठवा",
    payoutHeading: "सदस्य मोबदला पावती पाठवा",
    subtitle:
      "ऐच्छिक UPI आयडी किंवा पेमेंट संदर्भ जोडा, नंतर खालील पर्यायातून पाठवा किंवा जतन करा.",
    closeAria: "पावती बंद करा",
    upiLabel: "QR साठी UPI आयडी (ऐच्छिक)",
    upiPlaceholder: "उदा. unnati.shg@upi",
    refLabel: "पेमेंट / UTR संदर्भ (ऐच्छिक)",
    refPlaceholder: "उदा. UTR-43289102",
    brandTitle: "उन्नती",
    brandSubtitle: "महिला बचत गट एकत्रित ऑर्डर मंच",
    quoteBadge: "खरेदीदार दरपत्रक",
    payoutBadge: "मोबदला पावती",
    datePrefix: "दिनांक",
    orderLabel: "ऑर्डर",
    buyerPrefix: "खरेदीदार",
    quantityPrefix: "प्रमाण",
    duePrefix: "अंतिम तारीख",
    totalQuotedPrice: "एकूण देऊ केलेली किंमत",
    perUnitSuffix: "प्रति नग",
    memberLabel: "सदस्य",
    stagePrefix: "टप्पा",
    acceptedPrefix: "मंजूर",
    bonusLabel: "बोनस",
    deductionsLabel: "कपात",
    pendingRework: "दुरुस्ती बाकी",
    netPayout: "निव्वळ मोबदला",
    explanationPrefix: "सोप्या भाषेत स्पष्टीकरण:",
    qualityPassed: "✓ गुणवत्ता पास",
    qualityPending: "गुणवत्ता प्रलंबित",
    buyerPaid: "✓ खरेदीदार पेमेंट झाले",
    buyerPending: "खरेदीदार पेमेंट बाकी",
    groupApproved: "✓ गट मंजूर",
    groupPending: "गट मंजुरी बाकी",
    upiRefTitle: "UPI पेमेंट संदर्भ",
    upiIdPrefix: "UPI आयडी",
    refPrefix: "संदर्भ / UTR",
    scanHint: "कोणत्याही UPI अ‍ॅपने स्कॅन करा",
    copied: "कॉपी केले!",
    copySummary: "सारांश कॉपी करा",
    whatsapp: "WhatsApp",
    sms: "SMS",
    smsCopiedNotice: "SMS तयार आणि कॉपी केला",
    printPdf: "PDF जतन करा",
    downloadCsv: "CSV डाउनलोड करा",
    downloadPdf: "PDF डाउनलोड करा",
  },
  hi: {
    quoteHeading: "खरीदार कोटेशन साझा करें",
    payoutHeading: "सदस्य भुगतान स्लिप साझा करें",
    subtitle:
      "वैकल्पिक UPI आईडी या भुगतान संदर्भ जोड़ें, फिर नीचे से साझा करें या सहेजें।",
    closeAria: "स्लिप पूर्वावलोकन बंद करें",
    upiLabel: "QR के लिए UPI आईडी (वैकल्पिक)",
    upiPlaceholder: "उदा. unnati.shg@upi",
    refLabel: "भुगतान / UTR संदर्भ (वैकल्पिक)",
    refPlaceholder: "उदा. UTR-43289102",
    brandTitle: "उन्नति",
    brandSubtitle: "महिला स्वयं सहायता समूह थोक ऑर्डर मंच",
    quoteBadge: "खरीदार कोटेशन",
    payoutBadge: "भुगतान रसीद",
    datePrefix: "दिनांक",
    orderLabel: "ऑर्डर",
    buyerPrefix: "खरीदार",
    quantityPrefix: "मात्रा",
    duePrefix: "अंतिम तिथि",
    totalQuotedPrice: "कुल कोट की गई कीमत",
    perUnitSuffix: "प्रति इकाई",
    memberLabel: "सदस्य",
    stagePrefix: "चरण",
    acceptedPrefix: "स्वीकृत",
    bonusLabel: "बोनस",
    deductionsLabel: "कटौती",
    pendingRework: "सुधार बाकी",
    netPayout: "शुद्ध भुगतान",
    explanationPrefix: "सरल भाषा में विवरण:",
    qualityPassed: "✓ गुणवत्ता पास",
    qualityPending: "गुणवत्ता लंबित",
    buyerPaid: "✓ खरीदार भुगतान प्राप्त",
    buyerPending: "खरीदार भुगतान बाकी",
    groupApproved: "✓ समूह स्वीकृत",
    groupPending: "समूह मंजूरी बाकी",
    upiRefTitle: "UPI भुगतान संदर्भ",
    upiIdPrefix: "UPI आईडी",
    refPrefix: "संदर्भ / UTR",
    scanHint: "किसी भी UPI ऐप से स्कैन करें",
    copied: "कॉपी हो गया!",
    copySummary: "सारांश कॉपी करें",
    whatsapp: "WhatsApp",
    sms: "SMS",
    smsCopiedNotice: "SMS तैयार और कॉपी किया गया",
    printPdf: "PDF सहेजें",
    downloadCsv: "CSV डाउनलोड करें",
    downloadPdf: "PDF डाउनलोड करें",
  },
  kn: {
    quoteHeading: "ಖರೀದಿದಾರರ ದರ ಪಟ್ಟಿ ಹಂಚಿಕೊಳ್ಳಿ",
    payoutHeading: "ಸದಸ್ಯರ ಪಾವತಿ ರಸೀದಿ ಹಂಚಿಕೊಳ್ಳಿ",
    subtitle:
      "ಐಚ್ಛಿಕ UPI ID ಅಥವಾ ಪಾವತಿ ಉಲ್ಲೇಖವನ್ನು ಸೇರಿಸಿ, ನಂತರ ಕೆಳಗಿನಿಂದ ಹಂಚಿಕೊಳ್ಳಿ ಅಥವಾ ಉಳಿಸಿ.",
    closeAria: "ರಸೀದಿ ಮುನ್ನೋಟ ಮುಚ್ಚಿ",
    upiLabel: "QR ಗಾಗಿ UPI ID (ಐಚ್ಛಿಕ)",
    upiPlaceholder: "ಉದಾ. unnati.shg@upi",
    refLabel: "ಪಾವತಿ / UTR ಉಲ್ಲೇಖ (ಐಚ್ಛಿಕ)",
    refPlaceholder: "ಉದಾ. UTR-43289102",
    brandTitle: "ಉನ್ನತಿ",
    brandSubtitle: "ಮಹಿಳಾ ಸ್ವಸಹಾಯ ಸಂಘಗಳ ಬೃಹತ್ ಆರ್ಡರ್‌ಗಳ ವೇದಿಕೆ",
    quoteBadge: "ಖರೀದಿದಾರರ ದರ ಪಟ್ಟಿ",
    payoutBadge: "ಪಾವತಿ ರಸೀದಿ",
    datePrefix: "ದಿನಾಂಕ",
    orderLabel: "ಆರ್ಡರ್",
    buyerPrefix: "ಖರೀದಿದಾರರು",
    quantityPrefix: "ಪ್ರಮಾಣ",
    duePrefix: "ಕೊನೆಯ ದಿನಾಂಕ",
    totalQuotedPrice: "ಒಟ್ಟು ನಮೂದಿಸಿದ ಬೆಲೆ",
    perUnitSuffix: "ಪ್ರತಿ ಘಟಕ",
    memberLabel: "ಸದಸ್ಯೆ",
    stagePrefix: "ಹಂತ",
    acceptedPrefix: "ಸ್ವೀಕೃತ",
    bonusLabel: "ಬೋನಸ್",
    deductionsLabel: "ಕಡಿತಗಳು",
    pendingRework: "ಸರಿಪಡಿಸುವಿಕೆ ಅಗತ್ಯ (ಬಾಕಿ)",
    netPayout: "ನಿವ್ವಳ ಪಾವತಿ",
    explanationPrefix: "ಸರಳ ಭಾಷೆಯಲ್ಲಿ ವಿವರಣೆ:",
    qualityPassed: "✓ ಗುಣಮಟ್ಟ ತೇರ್ಗಡೆ",
    qualityPending: "ಗುಣಮಟ್ಟ ಬಾಕಿ",
    buyerPaid: "✓ ಖರೀದಿದಾರರ ಪಾವತಿ ಪೂರ್ಣ",
    buyerPending: "ಖರೀದಿದಾರರ ಪಾವತಿ ಬಾಕಿ",
    groupApproved: "✓ ಗುಂಪು ಅನುಮೋದಿತ",
    groupPending: "ಗುಂಪಿನ ಅನುಮೋದನೆ ಬಾಕಿ",
    upiRefTitle: "UPI ಪಾವತಿ ಉಲ್ಲೇಖ",
    upiIdPrefix: "UPI ID",
    refPrefix: "ಉಲ್ಲೇಖ / UTR",
    scanHint: "ಯಾವುದೇ UPI ಆ್ಯಪ್ ಮೂಲಕ ಸ್ಕ್ಯಾನ್ ಮಾಡಿ",
    copied: "ನಕಲಿಸಲಾಗಿದೆ!",
    copySummary: "ಸಾರಾಂಶ ನಕಲಿಸಿ",
    whatsapp: "WhatsApp",
    sms: "SMS",
    smsCopiedNotice: "SMS ಸಿದ್ಧವಾಗಿದೆ ಮತ್ತು ನಕಲಿಸಲಾಗಿದೆ",
    printPdf: "PDF ಉಳಿಸಿ",
    downloadCsv: "CSV ಡೌನ್‌ಲೋಡ್ ಮಾಡಿ",
    downloadPdf: "PDF ಡೌನ್‌ಲೋಡ್ ಮಾಡಿ",
  },
};
