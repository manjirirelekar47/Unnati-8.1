import type { Locale } from "./i18n";
import type {
  AgentEvent,
  Order,
  OrderPayoutSummary,
  OrderReadiness,
  ProfileMeResponse,
  Proposal,
} from "../types/api";
import type { CostCalculationOutput } from "./engines";

export interface ReadAloudHeaderCopy {
  idleLabel: string;
  loadingLabel: string;
  playingLabel: string;
  ariaIdle: string;
  ariaStop: string;
  emptyNotice: string;
  errorNotice: string;
}

export const READ_ALOUD_HEADER_COPY: Record<Locale, ReadAloudHeaderCopy> = {
  en: {
    idleLabel: "Read Aloud",
    loadingLabel: "Preparing...",
    playingLabel: "Stop",
    ariaIdle: "Read active screen aloud",
    ariaStop: "Stop reading aloud",
    emptyNotice: "Nothing readable is currently visible on this screen.",
    errorNotice: "Audio playback is unavailable in this browser.",
  },
  mr: {
    idleLabel: "मोठ्याने वाचा",
    loadingLabel: "तयार होत आहे...",
    playingLabel: "थांबवा",
    ariaIdle: "सध्याची स्क्रीन मोठ्याने ऐका",
    ariaStop: "वाचन थांबवा",
    emptyNotice: "या स्क्रीनवर वाचण्यायोग्य मजकूर उपलब्ध नाही.",
    errorNotice: "या ब्राउझरमध्ये आवाज उपलब्ध नाही.",
  },
  hi: {
    idleLabel: "सुनें",
    loadingLabel: "तैयार हो रहा है...",
    playingLabel: "रोकें",
    ariaIdle: "वर्तमान स्क्रीन सुनें",
    ariaStop: "बोलना रोकें",
    emptyNotice: "इस स्क्रीन पर पढ़ने के लिए कोई जानकारी उपलब्ध नहीं है।",
    errorNotice: "इस ब्राउज़र में ऑडियो प्लेबैक उपलब्ध नहीं है।",
  },
};

export function buildLoginReadAloudSummary(params: {
  locale: Locale;
  selectedRole: "leader" | "member" | "checker";
  subMode: string;
}): string {
  const { locale, selectedRole, subMode } = params;
  const roleNames: Record<Locale, Record<"leader" | "member" | "checker", string>> = {
    en: { leader: "Leader", member: "Member", checker: "Quality Checker" },
    mr: { leader: "नेता", member: "सदस्य", checker: "गुणवत्ता तपासनीस" },
    hi: { leader: "लीडर", member: "सदस्य", checker: "गुणवत्ता जांचकर्ता" },
  };
  const roleLabel = roleNames[locale][selectedRole];

  if (locale === "mr") {
    const modeNote =
      subMode === "create_shg"
        ? "तुम्ही नवीन बचत गट तयार करण्याचा पर्याय निवडला आहे."
        : subMode === "invite"
        ? "तुम्ही आमंत्रण कोडने सामील होण्याचा पर्याय निवडला आहे."
        : "तुम्ही थेट कार्यक्षेत्रात प्रवेश करण्याचा पर्याय निवडला आहे.";
    return `उन्नती लॉगिन स्क्रीनवर आपले स्वागत आहे. वरून तुम्ही इंग्रजी, मराठी किंवा हिंदी भाषा बदलू शकता. प्रथम नेता, सदस्य किंवा गुणवत्ता तपासनीस यापैकी तुमची भूमिका निवडा. सध्या निवडलेली भूमिका ${roleLabel} आहे. ${modeNote}`;
  }
  if (locale === "hi") {
    const modeNote =
      subMode === "create_shg"
        ? "आपने नया स्वयं सहायता समूह बनाने का विकल्प चुना है।"
        : subMode === "invite"
        ? "आपने आमंत्रण कोड से जुड़ने का विकल्प चुना है।"
        : "आपने सीधे कार्यक्षेत्र खोलने का विकल्प चुना है।";
    return `उन्नति लॉगिन स्क्रीन पर आपका स्वागत है। ऊपर से आप अंग्रेज़ी, मराठी या हिंदी भाषा चुन सकते हैं। पहले लीडर, सदस्य या गुणवत्ता जांचकर्ता में से अपनी भूमिका चुनें। अभी चुनी गई भूमिका ${roleLabel} है। ${modeNote}`;
  }
  const modeNote =
    subMode === "create_shg"
      ? "You have selected Create New SHG."
      : subMode === "invite"
      ? "You have selected Join with Invite Code."
      : "You have selected direct workspace access.";
  return `Welcome to UNNATI login. Use the top buttons to switch between English, Marathi, and Hindi anytime. First pick your role: Leader, Member, or Quality Checker. Currently selected role is ${roleLabel}. ${modeNote}`;
}

export function buildHomeReadAloudSummary(params: {
  locale: Locale;
  groupName: string;
  role: string;
  ordersCount: number;
  activeOrderTitle?: string;
  productionPct?: number;
  qualityPct?: number;
  pendingProposalsCount?: number;
  alertCount?: number;
  hasInviteCodes?: boolean;
}): string {
  const {
    locale,
    groupName,
    role,
    ordersCount,
    activeOrderTitle,
    productionPct = 0,
    qualityPct = 0,
    pendingProposalsCount = 0,
    alertCount = 0,
    hasInviteCodes = false,
  } = params;
  const safeGroup = groupName.trim() || (locale === "mr" ? "तुमचा बचत गट" : locale === "hi" ? "आपका समूह" : "your group");

  if (ordersCount === 0) {
    if (locale === "mr") {
      return `${safeGroup} मध्ये आपले स्वागत आहे. सध्या कोणतीही ऑर्डर जोडलेली नाही. पहिली मोठ्या प्रमाणातील ऑर्डर तयार करण्यासाठी नवीन ऑर्डर वर क्लिक करा. ${hasInviteCodes ? "तुमचे सदस्य आणि तपासनीस आमंत्रण कोड गटासाठी तयार आहेत." : ""}`;
    }
    if (locale === "hi") {
      return `${safeGroup} में आपका स्वागत है। अभी तक कोई ऑर्डर नहीं जोड़ा गया है। पहला थोक ऑर्डर बनाने के लिए नया ऑर्डर पर टैप करें। ${hasInviteCodes ? "आपके सदस्य और जांचकर्ता आमंत्रण कोड साझा करने के लिए तैयार हैं।" : ""}`;
    }
    return `Welcome to ${safeGroup}. No orders have been added yet. Tap Orders or New Order to create your first bulk order. ${hasInviteCodes ? "Group invite codes are ready to share with your members and quality checker." : ""}`;
  }

  if (locale === "mr") {
    return `${safeGroup} मुख्य डॅशबोर्ड. गटाकडे सध्या ${ordersCount} ऑर्डर्स आहेत. ${activeOrderTitle ? `मुख्य ऑर्डर ${activeOrderTitle} आहे, काम पूर्ण ${productionPct} टक्के आणि गुणवत्ता पास ${qualityPct} टक्के आहे.` : ""} ${pendingProposalsCount > 0 ? `${pendingProposalsCount} प्रस्ताव मंजुरीच्या प्रतीक्षेत आहेत.` : "सध्या कोणताही प्रलंबित प्रस्ताव नाही."} ${alertCount > 0 ? `${alertCount} सूचना उपलब्ध आहेत.` : ""} ${role === "leader" && hasInviteCodes ? "नेत्याचे आमंत्रण कोड कार्ड खाली उपलब्ध आहे." : ""}`;
  }
  if (locale === "hi") {
    return `${safeGroup} मुख्य डैशबोर्ड। समूह में अभी ${ordersCount} ऑर्डर हैं। ${activeOrderTitle ? `प्रमुख ऑर्डर ${activeOrderTitle} है, जिसमें कार्य प्रगति ${productionPct} प्रतिशत और गुणवत्ता पास ${qualityPct} प्रतिशत है।` : ""} ${pendingProposalsCount > 0 ? `${pendingProposalsCount} प्रस्ताव मंजूरी के लिए प्रतीक्षारत हैं।` : "कोई लंबित प्रस्ताव नहीं है।"} ${alertCount > 0 ? `${alertCount} सक्रिय अलर्ट उपलब्ध हैं।` : ""} ${role === "leader" && hasInviteCodes ? "लीडर आमंत्रण कोड नीचे उपलब्ध हैं।" : ""}`;
  }
  return `${safeGroup} dashboard. There are currently ${ordersCount} active group orders. ${activeOrderTitle ? `Current highlighted order is ${activeOrderTitle}, with ${productionPct} percent work logged and ${qualityPct} percent quality passed.` : ""} ${pendingProposalsCount > 0 ? `${pendingProposalsCount} proposal waiting for approval.` : "No proposals pending."} ${alertCount > 0 ? `${alertCount} alerts active.` : ""} ${role === "leader" && hasInviteCodes ? "Leader invite codes are available below." : ""}`;
}

export function buildProfileReadAloudSummary(params: {
  locale: Locale;
  profile: ProfileMeResponse | null;
  roleTitle: string;
  selectedSkillLabels: string[];
  selectedHoursLabel: string;
  selectedSpecialtyLabels: string[];
  availableForOrders: boolean;
  shgName: string;
  villageArea: string;
  doesProduction: boolean;
}): string {
  const {
    locale,
    profile,
    roleTitle,
    selectedSkillLabels,
    selectedHoursLabel,
    selectedSpecialtyLabels,
    availableForOrders,
    shgName,
    villageArea,
    doesProduction,
  } = params;
  const userName = profile?.display_name?.trim() || roleTitle;
  const role = profile?.canonical_role ?? "member";

  if (role === "leader") {
    const groupText = shgName.trim() || profile?.shg_name || "";
    const villageText = villageArea.trim();
    if (locale === "mr") {
      return `${roleTitle}: ${userName}. ${groupText ? `बचत गटाचे नाव ${groupText}.` : ""} ${villageText ? `गाव किंवा परिसर ${villageText}.` : ""} ${doesProduction ? `तुम्ही उत्पादनात सहभागी आहात. निवडलेली कौशल्ये: ${selectedSkillLabels.join(", ") || "अद्याप निवडलेली नाहीत"}, दररोज ${selectedHoursLabel}.` : "तुम्ही फक्त समन्वयक म्हणून कार्य करत आहात."} जतन करा दाबून कार्यक्षेत्र उघडा.`;
    }
    if (locale === "hi") {
      return `${roleTitle}: ${userName}। ${groupText ? `समूह का नाम ${groupText}।` : ""} ${villageText ? `गांव या क्षेत्र ${villageText}।` : ""} ${doesProduction ? `आप उत्पादन कार्य में भी शामिल हैं। चुने गए कौशल: ${selectedSkillLabels.join(", ") || "अभी चुने नहीं गए"}, प्रतिदिन ${selectedHoursLabel}।` : "आप केवल समन्वयक के रूप में काम कर रही हैं।"} सेव करें दबाकर कार्यक्षेत्र खोलें।`;
    }
    return `${roleTitle} for ${userName}. ${groupText ? `Group name is ${groupText}.` : ""} ${villageText ? `Village or area is ${villageText}.` : ""} ${doesProduction ? `You also take production work. Selected skills: ${selectedSkillLabels.join(", ") || "none yet"}, working ${selectedHoursLabel}.` : "Set as coordinator only in work allocation."} Save to open workspace.`;
  }

  if (role === "checker") {
    if (locale === "mr") {
      return `${roleTitle}: ${userName}. निवडलेले तपासणी प्रकार: ${selectedSpecialtyLabels.join(", ") || "अद्याप निवडलेले नाहीत"}. स्वतंत्र गुणवत्ता तपासनीस स्थिती सक्रिय आहे. जतन करा दाबून गुणवत्ता डेस्क उघडा.`;
    }
    if (locale === "hi") {
      return `${roleTitle}: ${userName}। चुनी गई जांच श्रेणियां: ${selectedSpecialtyLabels.join(", ") || "अभी चुनी नहीं गईं"}। स्वतंत्र गुणवत्ता जांचकर्ता बैज सक्रिय है। सेव करें दबाकर गुणवत्ता डेस्क खोलें।`;
    }
    return `${roleTitle} for ${userName}. Inspection specialties: ${selectedSpecialtyLabels.join(", ") || "none selected yet"}. Independent Inspector mode is active. Save to open Quality Desk.`;
  }

  if (locale === "mr") {
    return `${roleTitle}: ${userName}. निवडलेली कौशल्ये: ${selectedSkillLabels.join(", ") || "कोणतेही कौशल्य निवडलेले नाही"}. दररोज कामाचे तास ${selectedHoursLabel}. सध्याची उपलब्धता: ${availableForOrders ? "ऑर्डर्ससाठी उपलब्ध" : "या आठवड्यात व्यस्त"}. जतन करून जुळणाऱ्या ऑर्डर्स पहा.`;
  }
  if (locale === "hi") {
    return `${roleTitle}: ${userName}। चुने गए कौशल: ${selectedSkillLabels.join(", ") || "अभी कोई कौशल नहीं चुना गया"}। प्रतिदिन कार्य समय ${selectedHoursLabel}। वर्तमान उपलब्धता: ${availableForOrders ? "ऑर्डर के लिए उपलब्ध" : "इस सप्ताह व्यस्त"}। सेव करके अपने कौशल से जुड़े ऑर्डर देखें।`;
  }
  return `${roleTitle} for ${userName}. Selected skills: ${selectedSkillLabels.join(", ") || "none selected yet"}. Daily hours: ${selectedHoursLabel}. Status: ${availableForOrders ? "Available for Orders" : "Busy This Week"}. Save to see matching orders.`;
}

export function buildOrdersReadAloudSummary(params: {
  locale: Locale;
  groupName: string;
  ordersCount: number;
  selectedOrder: Order | null;
  selectedOrderTitle: string;
  selectedBuyerName: string;
  readiness?: OrderReadiness;
  checklistLabels: string[];
}): string {
  const {
    locale,
    groupName,
    ordersCount,
    selectedOrder,
    selectedOrderTitle,
    selectedBuyerName,
    readiness,
    checklistLabels,
  } = params;
  const safeGroup = groupName.trim() || (locale === "mr" ? "तुमचा बचत गट" : locale === "hi" ? "आपका समूह" : "your group");

  if (ordersCount === 0 || !selectedOrder) {
    if (locale === "mr") {
      return `${safeGroup} ऑर्डर यादी रिकामी आहे. अद्याप कोणतीही ऑर्डर नोंदवलेली नाही. पहिली ऑर्डर तयार करण्यासाठी नवीन ऑर्डर नोंदवा बटण वापरा.`;
    }
    if (locale === "hi") {
      return `${safeGroup} की ऑर्डर सूची खाली है। अभी कोई ऑर्डर दर्ज नहीं किया गया है। पहला ऑर्डर जोड़ने के लिए नया ऑर्डर दर्ज करें बटन दबाएं।`;
    }
    return `${safeGroup} has no orders yet. Tap Record New Order to create your first bulk order.`;
  }

  const totalUnits = selectedOrder.items.reduce((sum, it) => sum + it.quantity, 0);
  const unitName = selectedOrder.items[0]?.unit.label ?? "units";
  const logged = readiness?.logged_quantity ?? 0;
  const accepted = readiness?.accepted_quantity ?? 0;
  const statusText = selectedOrder.status.replace(/_/g, " ");
  const checksSummary = checklistLabels.slice(0, 3).join(", ");

  if (locale === "mr") {
    return `एकूण ${ordersCount} ऑर्डर्स. निवडलेली ऑर्डर: ${selectedOrderTitle}, खरेदीदार ${selectedBuyerName}. प्रमाण ${totalUnits} ${unitName}, मूल्य ₹${selectedOrder.totalAmount}, स्थिती ${statusText}. नोंदवलेले काम ${logged} आणि मंजूर ${accepted} नग. ${checksSummary ? `गुणवत्ता निकष: ${checksSummary}.` : ""}`;
  }
  if (locale === "hi") {
    return `कुल ${ordersCount} ऑर्डर। चुना गया ऑर्डर: ${selectedOrderTitle}, खरीदार ${selectedBuyerName}। मात्रा ${totalUnits} ${unitName}, कुल राशि ₹${selectedOrder.totalAmount}, स्थिति ${statusText}। दर्ज कार्य ${logged} और स्वीकृत ${accepted} इकाइयां। ${checksSummary ? `गुणवत्ता जांच बिंदु: ${checksSummary}।` : ""}`;
  }
  return `Showing ${ordersCount} orders. Selected order is ${selectedOrderTitle} for ${selectedBuyerName}, quantity ${totalUnits} ${unitName}, total value ₹${selectedOrder.totalAmount}, status ${statusText}. Progress: ${logged} logged and ${accepted} accepted. ${checksSummary ? `Quality checklist includes ${checksSummary}.` : ""}`;
}

export function buildCostingReadAloudSummary(params: {
  locale: Locale;
  orderName: string;
  quantity: number;
  result: CostCalculationOutput;
  buyerOffer: number | null;
}): string {
  const { locale, orderName, quantity, result, buyerOffer } = params;
  const title = orderName.trim() || (locale === "mr" ? "सध्याचे काम" : locale === "hi" ? "वर्तमान गणना" : "Current calculation");
  const offerWarning =
    result.buyerOfferAnalysis?.status === "below_cost"
      ? locale === "mr"
        ? `सावधान: खरेदीदाराची ₹${buyerOffer ?? 0} ऑफर एकूण खर्चापेक्षा कमी आहे.`
        : locale === "hi"
        ? `चेतावनी: खरीदार का ₹${buyerOffer ?? 0} प्रस्ताव कुल लागत से कम है।`
        : `Warning: Buyer offer of ₹${buyerOffer ?? 0} is below total cost.`
      : result.buyerOfferAnalysis?.status === "below_target"
      ? locale === "mr"
        ? `टीप: खरेदीदाराची ₹${buyerOffer ?? 0} ऑफर लक्ष्य नफ्यापेक्षा कमी आहे.`
        : locale === "hi"
        ? `सूचना: खरीदार का ₹${buyerOffer ?? 0} प्रस्ताव लक्ष्य लाभ से कम है।`
        : `Note: Buyer offer of ₹${buyerOffer ?? 0} is below target margin.`
      : "";

  const wageStatus = result.wageFloorCheck?.isBelowFloor
    ? locale === "mr"
      ? `मजुरी दर किमान वेतन मर्यादेपेक्षा कमी आहे, तफावत ₹${result.wageFloorCheck.totalShortfall} आहे.`
      : locale === "hi"
      ? `मजदूरी दर न्यूनतम वेतन सीमा से कम है, कुल अंतर ₹${result.wageFloorCheck.totalShortfall} है।`
      : `Labour rate is below minimum wage floor with a shortfall of ₹${result.wageFloorCheck.totalShortfall}.`
    : locale === "mr"
    ? "मजुरी दर किमान वेतन नियमांनुसार सुरक्षित आहे."
    : locale === "hi"
    ? "मजदूरी दर न्यूनतम वेतन नियमों के अनुसार सुरक्षित है।"
    : "Labour wage passes minimum wage floor check.";

  if (locale === "mr") {
    return `${title} साठी खर्च गणना, प्रमाण ${quantity} नग. साहित्य खर्च ₹${result.totalMaterialCost}, मजुरी ₹${result.totalLabourCost}, इतर खर्च ₹${result.otherOrderExpenses}. एकूण खर्च ₹${result.totalCost} आणि सुचवलेला योग्य दर ₹${result.recommendedPrice}. ${offerWarning} ${wageStatus}`;
  }
  if (locale === "hi") {
    return `${title} के लिए लागत गणना, मात्रा ${quantity} इकाइयां। सामग्री लागत ₹${result.totalMaterialCost}, मजदूरी ₹${result.totalLabourCost}, अन्य खर्च ₹${result.otherOrderExpenses}। कुल लागत ₹${result.totalCost} और उचित बिक्री मूल्य ₹${result.recommendedPrice}। ${offerWarning} ${wageStatus}`;
  }
  return `Costing calculation for ${title}, quantity ${quantity}. Material cost ₹${result.totalMaterialCost}, labour ₹${result.totalLabourCost}, other expenses ₹${result.otherOrderExpenses}. Total cost ₹${result.totalCost} and suggested fair quote ₹${result.recommendedPrice}. ${offerWarning} ${wageStatus}`;
}

export function buildAllocationReadAloudSummary(params: {
  locale: Locale;
  orderTitle: string;
  requiredSkill: string;
  quantityRequired: number;
  totalAllocated: number;
  assignments: Array<{ memberName: string; finalQty: number }>;
  excludedCount: number;
}): string {
  const {
    locale,
    orderTitle,
    requiredSkill,
    quantityRequired,
    totalAllocated,
    assignments,
    excludedCount,
  } = params;
  const shortfall = Math.max(0, quantityRequired - totalAllocated);
  const namesList = assignments
    .slice(0, 4)
    .map((a) => `${a.memberName} ${a.finalQty}`)
    .join(", ");

  if (locale === "mr") {
    return `${orderTitle || "ऑर्डर"} साठी काम वाटप, आवश्यक कौशल्य ${requiredSkill}. मागणी ${quantityRequired} नग, सध्या वाटप ${totalAllocated} नग. ${namesList ? `सदस्य वाटप: ${namesList}.` : "कोणताही पात्र सदस्य उपलब्ध नाही."} ${excludedCount > 0 ? `${excludedCount} सदस्य या वाटपातून वगळलेले आहेत.` : ""} ${shortfall > 0 ? `सावधान: ${shortfall} नगांची कमतरता आहे.` : ""}`;
  }
  if (locale === "hi") {
    return `${orderTitle || "ऑर्डर"} के लिए कार्य बंटवारा, आवश्यक कौशल ${requiredSkill}। कुल मांग ${quantityRequired} इकाइयां, आवंटित ${totalAllocated} इकाइयां। ${namesList ? `सदस्य बंटवारा: ${namesList}।` : "कोई पात्र सदस्य उपलब्ध नहीं है।"} ${excludedCount > 0 ? `${excludedCount} सदस्य इस बंटवारे से बाहर रखे गए हैं।` : ""} ${shortfall > 0 ? `चेतावनी: ${shortfall} इकाइयों की कमी है।` : ""}`;
  }
  return `Work split for ${orderTitle || "selected order"}, skill ${requiredSkill}. ${totalAllocated} of ${quantityRequired} units allocated. ${namesList ? `Recommended split: ${namesList}.` : "No eligible members matched."} ${excludedCount > 0 ? `${excludedCount} members excluded by availability or skill rules.` : ""} ${shortfall > 0 ? `Shortfall alert: ${shortfall} units still unassigned.` : ""}`;
}

export function buildProposalsReadAloudSummary(params: {
  locale: Locale;
  proposals: Proposal[];
}): string {
  const { locale, proposals } = params;
  const pending = proposals.filter((p) => p.status === "pending");

  if (proposals.length === 0) {
    if (locale === "mr") {
      return "प्रस्ताव इनबॉक्स सध्या रिकामा आहे. नवीन किंमत किंवा काम वाटपाचा प्रस्ताव तयार झाल्यावर तो येथे दिसेल.";
    }
    if (locale === "hi") {
      return "प्रस्ताव इनबॉक्स अभी खाली है। नया मूल्य या कार्य बंटवारा प्रस्ताव बनने पर यहां दिखाई देगा।";
    }
    return "Your proposals inbox is currently empty. When costing or work split creates a proposal, it will appear here for review.";
  }

  const firstPending = pending[0] ?? proposals[0];
  if (locale === "mr") {
    return `एकूण ${proposals.length} प्रस्ताव, त्यापैकी ${pending.length} मंजुरीच्या प्रतीक्षेत आहेत. मुख्य प्रस्ताव: ${firstPending.title}, ${firstPending.summary}`;
  }
  if (locale === "hi") {
    return `कुल ${proposals.length} प्रस्ताव, जिनमें ${pending.length} मंजूरी की प्रतीक्षा में हैं। प्रमुख प्रस्ताव: ${firstPending.title}, ${firstPending.summary}`;
  }
  return `Proposals inbox has ${proposals.length} items, with ${pending.length} pending review. Highlighted proposal: ${firstPending.title}. ${firstPending.summary}`;
}

export function buildPayoutsReadAloudSummary(params: {
  locale: Locale;
  orderTitle: string;
  summary: OrderPayoutSummary | null;
  isMemberRole: boolean;
  isCheckerRole?: boolean;
  activeMemberId?: string;
}): string {
  const { locale, orderTitle, summary, isMemberRole, isCheckerRole, activeMemberId } = params;
  if (!summary) {
    if (locale === "mr") {
      return "पेमेंट हिशोब स्क्रीन. अद्याप कोणताही पेमेंट डेटा उपलब्ध नाही.";
    }
    if (locale === "hi") {
      return "भुगतान स्क्रीन। अभी कोई भुगतान डेटा उपलब्ध नहीं है।";
    }
    return "Payouts screen. No payout breakdown is available yet for an order.";
  }

  const stageText = summary.stage.replace(/_/g, " ");

  if (isCheckerRole) {
    const qcAmt = summary.qcFeeItem?.amount ?? summary.qcInspectionFee ?? "0.00";
    const qcUnits = summary.inspectedUnits ?? summary.qcFeeItem?.inspectedUnits ?? 0;
    const qcStatus = summary.qcFeeItem?.settlementStatus ?? "pending";
    const qcStatusMr =
      qcStatus === "verified_paid"
        ? "जमा झाले आहे"
        : qcStatus === "awaiting_cash_confirm"
        ? "तुमच्या रोख पुष्टीच्या प्रतीक्षेत आहे"
        : "प्रलंबित आहे";
    const qcStatusHi =
      qcStatus === "verified_paid"
        ? "सत्यापित भुगतान हो चुका है"
        : qcStatus === "awaiting_cash_confirm"
        ? "आपकी नकद पुष्टि बाकी है"
        : "लंबित है";
    const qcStatusEn =
      qcStatus === "verified_paid"
        ? "verified paid"
        : qcStatus === "awaiting_cash_confirm"
        ? "awaiting your cash confirmation"
        : "pending";
    if (locale === "mr") {
      return `${orderTitle} साठी तुमचे गुणवत्ता तपासणी शुल्क ₹${qcAmt} (${qcUnits} नग तपासले), स्थिती ${qcStatusMr}.`;
    }
    if (locale === "hi") {
      return `${orderTitle} के लिए आपका गुणवत्ता जांच शुल्क ₹${qcAmt} (${qcUnits} इकाइयाँ जांची गईं), स्थिति ${qcStatusHi}।`;
    }
    return `Your quality inspection fee for ${orderTitle} is ₹${qcAmt} for ${qcUnits} inspected units, currently ${qcStatusEn}.`;
  }

  const ownItem =
    (activeMemberId && summary.items.find((i) => i.member_id === activeMemberId)) ||
    (isMemberRole ? summary.items[0] : undefined);

  if (isMemberRole) {
    if (!ownItem) {
      if (locale === "mr") {
        return `${orderTitle} साठी सध्या तुमची कोणतीही पेमेंट नोंद उपलब्ध नाही. टप्पा: ${stageText}.`;
      }
      if (locale === "hi") {
        return `${orderTitle} के लिए अभी आपका कोई भुगतान विवरण उपलब्ध नहीं है। चरण: ${stageText}।`;
      }
      return `No personal payout entry is recorded for you yet on ${orderTitle}. Current stage is ${stageText}.`;
    }
    const reworkNoteMr = ownItem.rework_quantity > 0 ? ` ${ownItem.rework_quantity} नग दुरुस्तीसाठी रोखलेले आहेत.` : "";
    const reworkNoteHi = ownItem.rework_quantity > 0 ? ` ${ownItem.rework_quantity} इकाइयां सुधार के लिए रोकी गई हैं।` : "";
    const reworkNoteEn = ownItem.rework_quantity > 0 ? ` ${ownItem.rework_quantity} units held for rework.` : "";
    if (locale === "mr") {
      return `${orderTitle} साठी तुमचा पेमेंट सारांश. टप्पा: ${stageText}. ${ownItem.member_name} यांना ${ownItem.accepted_quantity} मंजूर नगांनुसार प्रति नग ₹${ownItem.piece_rate} दराने आता एकूण ₹${ownItem.total_payable_now ?? ownItem.net_payout} मिळतील.${reworkNoteMr}`;
    }
    if (locale === "hi") {
      return `${orderTitle} के लिए आपका भुगतान विवरण। चरण: ${stageText}। ${ownItem.member_name} को ${ownItem.accepted_quantity} स्वीकृत इकाइयों पर ₹${ownItem.piece_rate} प्रति इकाई दर से अभी कुल ₹${ownItem.total_payable_now ?? ownItem.net_payout} मिलेंगे।${reworkNoteHi}`;
    }
    return `Your personal payout for ${orderTitle}. Current stage is ${stageText}. ${ownItem.member_name} earns ₹${ownItem.total_payable_now ?? ownItem.net_payout} now for ${ownItem.accepted_quantity} Grade A units at ₹${ownItem.piece_rate} per unit.${reworkNoteEn}`;
  }

  const profitNoteMr = summary.profit_protection?.revised_group_profit
    ? ` सुधारित गट नफा ₹${summary.profit_protection.revised_group_profit} आहे.`
    : "";
  const profitNoteHi = summary.profit_protection?.revised_group_profit
    ? ` संशोधित समूह लाभ ₹${summary.profit_protection.revised_group_profit} है।`
    : "";
  const profitNoteEn = summary.profit_protection?.revised_group_profit
    ? ` Revised group profit is ₹${summary.profit_protection.revised_group_profit}.`
    : "";

  const totalLeaderPayout = summary.totalOrderPayout ?? summary.total_net_payout;
  if (locale === "mr") {
    return `${orderTitle} साठी गट पेमेंट स्थिती: ${stageText}. एकूण सदस्य ${summary.items.length}, प्रमुख व गुणवत्ता शुल्कासह एकूण वितरण ₹${totalLeaderPayout}.${profitNoteMr}`;
  }
  if (locale === "hi") {
    return `${orderTitle} के लिए समूह भुगतान स्थिति: ${stageText}। कुल सदस्य ${summary.items.length}, प्रमुख और गुणवत्ता शुल्क सहित कुल भुगतान ₹${totalLeaderPayout}।${profitNoteHi}`;
  }
  return `Group payouts for ${orderTitle}. Current stage is ${stageText}. Total order payout across members, quality checker, and leader is ₹${totalLeaderPayout}.${profitNoteEn}`;
}

export function buildAgentsReadAloudSummary(params: {
  locale: Locale;
  events: AgentEvent[];
  eventSummaries: Array<{ title: string; summary: string; needsAction: boolean }>;
}): string {
  const { locale, events, eventSummaries } = params;
  if (events.length === 0) {
    if (locale === "mr") {
      return "एजंट हालचाल नोंदी सध्या रिकाम्या आहेत. नवीन तपासणीसाठी मॉनिटर स्कॅन चालवा बटण दाबा.";
    }
    if (locale === "hi") {
      return "एजेंट गतिविधि समयरेखा अभी खाली है। नई जांच के लिए मॉनिटर स्कैन चलाएं बटन दबाएं।";
    }
    return "Agent activity timeline has no events yet. Tap Run Monitor Scan to check group orders and deadlines.";
  }

  const pendingCount = eventSummaries.filter((e) => e.needsAction).length;
  const latest = eventSummaries[0];

  if (locale === "mr") {
    return `एकूण ${events.length} सहाय्यक नोंदी, त्यापैकी ${pendingCount} नोंदींवर मानवी निर्णयाची प्रतीक्षा आहे. ताजी नोंद: ${latest.title}. ${latest.summary}`;
  }
  if (locale === "hi") {
    return `कुल ${events.length} एजेंट गतिविधियां, जिनमें ${pendingCount} में मानवी समीक्षा की आवश्यकता है। नवीनतम गतिविधि: ${latest.title}। ${latest.summary}`;
  }
  return `Agent activity shows ${events.length} updates, with ${pendingCount} waiting for human review. Latest update: ${latest.title}. ${latest.summary}`;
}
