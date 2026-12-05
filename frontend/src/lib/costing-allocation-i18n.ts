import type { Locale } from "@/lib/i18n";

export const COSTING_ALLOCATION_COPY: Record<
  Locale,
  {
    costing: {
      title: string;
      subtitle: string;
      loadGolden: string;
      resetBlank: string;
      orderDetails: string;
      orderName: string;
      orderQty: string;
      materialsTitle: string;
      addMaterial: string;
      labourTitle: string;
      personDays: string;
      skillLevel: string;
      expensesTitle: string;
      packaging: string;
      transport: string;
      utilities: string;
      overhead: string;
      wastagePct: string;
      pricingTitle: string;
      markupLabel: string;
      marginLabel: string;
      buyerOffer: string;
      summaryTitle: string;
      totalCost: string;
      costPerUnit: string;
      recommendedPrice: string;
      expectedProfit: string;
      saveSnapshot: string;
      sendProposal: string;
      snapshotHistory: string;
      wageFloorTitle: string;
    };
    allocation: {
      title: string;
      subtitle: string;
      taskConfig: string;
      requiredSkill: string;
      quantityRequired: string;
      dueDate: string;
      fairnessSlider: string;
      fairnessFirst: string;
      balancedDefault: string;
      speedFirst: string;
      recommendedCards: string;
      excludedMembers: string;
      auditLog: string;
      approveAllocation: string;
    };
    offline: {
      savedOfflineBadge: string;
      onlineBadge: string;
      offlineBadge: string;
      simulateOffline: string;
      goOnline: string;
      syncNow: string;
      pendingCount: string;
    };
  }
> = {
  en: {
    costing: {
      title: "Fair-Cost Calculator",
      subtitle:
        "Calculate raw materials, fair labour, overheads, and margin before accepting any SHG order.",
      loadGolden: "Load Golden Scenario (100 Tote Bags)",
      resetBlank: "Reset",
      orderDetails: "Order & Quantity",
      orderName: "Order Title",
      orderQty: "Order Quantity (units)",
      materialsTitle: "Raw Materials",
      addMaterial: "Add Material",
      labourTitle: "Labour & Wage-Floor Inputs",
      personDays: "Estimated Person-Days",
      skillLevel: "Skill Category (Official Notification)",
      expensesTitle: "Packaging, Transport & Overheads",
      packaging: "Packaging (INR)",
      transport: "Transport (INR)",
      utilities: "Utilities (INR)",
      overhead: "Shared Overhead (INR)",
      wastagePct: "Expected Wastage (%)",
      pricingTitle: "Markup vs Margin & Buyer Offer",
      markupLabel: "Markup % (on cost)",
      marginLabel: "Profit Margin % (of selling price)",
      buyerOffer: "Buyer Offer Total (INR)",
      summaryTitle: "Deterministic Cost & Quote Breakdown",
      totalCost: "Total Order Cost",
      costPerUnit: "Break-Even / Unit",
      recommendedPrice: "Recommended Quote",
      expectedProfit: "Expected Profit",
      saveSnapshot: "Save Versioned Snapshot",
      sendProposal: "Create Pricing Proposal",
      snapshotHistory: "Versioned Estimate Snapshots",
      wageFloorTitle: "Minimum-Wage Floor Check",
    },
    allocation: {
      title: "Fair Work Allocation Review",
      subtitle:
        "Distribute tasks by skill, capacity, and workload balance. Every leader edit is audited.",
      taskConfig: "Task Demand & Fairness Controls",
      requiredSkill: "Required Skill",
      quantityRequired: "Units to Allocate",
      dueDate: "Target Due Date",
      fairnessSlider: "Fairness vs Speed Balance",
      fairnessFirst: "Max Fairness",
      balancedDefault: "Default (40/35/25)",
      speedFirst: "Max Speed",
      recommendedCards: "Recommended Member Task Cards",
      excludedMembers: "Excluded Members (Safety Rules)",
      auditLog: "Leader Edit Audit Log",
      approveAllocation: "Approve & Publish Task Cards",
    },
    offline: {
      savedOfflineBadge: "Saved offline",
      onlineBadge: "Online",
      offlineBadge: "Offline mode",
      simulateOffline: "Simulate Offline",
      goOnline: "Go Online",
      syncNow: "Sync Queue Now",
      pendingCount: "pending sync",
    },
  },
  mr: {
    costing: {
      title: "योग्य खर्च अंदाज (Fair-Cost Calculator)",
      subtitle:
        "कोणतीही ऑर्डर स्वीकारण्यापूर्वी कच्चा माल, योग्य मजुरी, इतर खर्च आणि नफा तपासा.",
      loadGolden: "नमुना ऑर्डर भरा (१०० कापडी पिशव्या)",
      resetBlank: "रीसेट करा",
      orderDetails: "ऑर्डर आणि प्रमाण",
      orderName: "ऑर्डरचे नाव",
      orderQty: "एकूण नग संख्या",
      materialsTitle: "कच्चा माल",
      addMaterial: "माल जोडा",
      labourTitle: "मजुरी आणि किमान वेतन तपासणी",
      personDays: "अंदाजे श्रम-दिवस (Person-Days)",
      skillLevel: "कौशल्य श्रेणी (अधिकृत अधिसूचना)",
      expensesTitle: "पॅकिंग, वाहतूक आणि इतर खर्च",
      packaging: "पॅकिंग (₹)",
      transport: "वाहतूक (₹)",
      utilities: "वीज/पाणी (₹)",
      overhead: "सामायिक खर्च (₹)",
      wastagePct: "अपेक्षित घट (%)",
      pricingTitle: "मार्कअप विरुद्ध नफा आणि खरेदीदार दर",
      markupLabel: "मार्कअप % (खर्चावर)",
      marginLabel: "नफा मार्जिन % (विक्री किमतीवर)",
      buyerOffer: "खरेदीदाराची ऑफर (₹)",
      summaryTitle: "अचूक खर्च आणि दर विश्लेषण",
      totalCost: "एकूण उत्पादन खर्च",
      costPerUnit: "किमान प्रति नग खर्च",
      recommendedPrice: "शिफारस केलेली किंमत",
      expectedProfit: "अपेक्षित नफा",
      saveSnapshot: "अंदाजाची आवृत्ती जतन करा",
      sendProposal: "दर प्रस्ताव पाठवा",
      snapshotHistory: "जतन केलेल्या अंदाज आवृत्त्या",
      wageFloorTitle: "किमान वेतन मर्यादा तपासणी",
    },
    allocation: {
      title: "न्याय्य काम वाटप आढावा",
      subtitle:
        "कौशल्य, क्षमता आणि कामाच्या समतोलावर आधारित वाटप. प्रत्येक बदलाची नोंद ठेवली जाते.",
      taskConfig: "कामाची गरज आणि समतोल नियंत्रण",
      requiredSkill: "आवश्यक कौशल्य",
      quantityRequired: "वाटपाचे एकूण नग",
      dueDate: "अंतिम तारीख",
      fairnessSlider: "समतोल विरुद्ध वेग",
      fairnessFirst: "जास्त समतोल",
      balancedDefault: "डीफॉल्ट (४०/३५/२५)",
      speedFirst: "जास्त वेग",
      recommendedCards: "शिफारस केलेले सदस्य टास्क कार्ड्स",
      excludedMembers: "वगळलेले सदस्य (सुरक्षा नियम)",
      auditLog: "प्रमुख बदल नोंदवही",
      approveAllocation: "मंजूर करा आणि टास्क कार्ड्स पाठवा",
    },
    offline: {
      savedOfflineBadge: "ऑफलाइन जतन",
      onlineBadge: "ऑनलाइन",
      offlineBadge: "ऑफलाइन मोड",
      simulateOffline: "ऑफलाइन चाचणी",
      goOnline: "ऑनलाइन या",
      syncNow: "आता सिंक करा",
      pendingCount: "सिंक बाकी",
    },
  },
  hi: {
    costing: {
      title: "उचित लागत कैलकुलेटर",
      subtitle:
        "किसी भी ऑर्डर को स्वीकार करने से पहले कच्चा माल, उचित मजदूरी, अन्य खर्च और मुनाफा जांचें।",
      loadGolden: "नमूना ऑर्डर भरें (100 कपड़े के थैले)",
      resetBlank: "रीसेट करें",
      orderDetails: "ऑर्डर और मात्रा",
      orderName: "ऑर्डर का नाम",
      orderQty: "कुल मात्रा (इकाई)",
      materialsTitle: "कच्चा माल",
      addMaterial: "सामग्री जोड़ें",
      labourTitle: "मजदूरी और न्यूनतम वेतन जांच",
      personDays: "अनुमानित श्रम-दिन",
      skillLevel: "कौशल श्रेणी (आधिकारिक अधिसूचना)",
      expensesTitle: "पैकेजिंग, परिवहन और ऊपरी खर्च",
      packaging: "पैकेजिंग (₹)",
      transport: "परिवहन (₹)",
      utilities: "बिजली/पानी (₹)",
      overhead: "साझा खर्च (₹)",
      wastagePct: "अनुमानित बर्बादी (%)",
      pricingTitle: "मार्कअप बनाम मार्जिन और खरीदार ऑफर",
      markupLabel: "मार्कअप % (लागत पर)",
      marginLabel: "लाभ मार्जिन % (बिक्री मूल्य पर)",
      buyerOffer: "खरीदार का ऑफर (₹)",
      summaryTitle: "सटीक लागत और मूल्य विवरण",
      totalCost: "कुल ऑर्डर लागत",
      costPerUnit: "न्यूनतम लागत / इकाई",
      recommendedPrice: "अनुशंसित मूल्य",
      expectedProfit: "अपेक्षित लाभ",
      saveSnapshot: "अनुमान स्नैपशॉट सहेजें",
      sendProposal: "मूल्य प्रस्ताव भेजें",
      snapshotHistory: "सहेजे गए अनुमान संस्करण",
      wageFloorTitle: "न्यूनतम मजदूरी सीमा जांच",
    },
    allocation: {
      title: "उचित कार्य आवंटन समीक्षा",
      subtitle:
        "कौशल, क्षमता और कार्य संतुलन के आधार पर कार्य वितरण। हर बदलाव का ऑडिट लॉग बनता है।",
      taskConfig: "कार्य मांग और संतुलन नियंत्रण",
      requiredSkill: "आवश्यक कौशल",
      quantityRequired: "आवंटित की जाने वाली मात्रा",
      dueDate: "अंतिम तिथि",
      fairnessSlider: "संतुलन बनाम गति",
      fairnessFirst: "अधिक संतुलन",
      balancedDefault: "डिफ़ॉल्ट (40/35/25)",
      speedFirst: "अधिक गति",
      recommendedCards: "अनुशंसित सदस्य कार्य कार्ड",
      excludedMembers: "बाहर रखे गए सदस्य (सुरक्षा नियम)",
      auditLog: "प्रमुख संपादन ऑडिट लॉग",
      approveAllocation: "स्वीकृत करें और कार्ड जारी करें",
    },
    offline: {
      savedOfflineBadge: "ऑफ़लाइन सहेजा",
      onlineBadge: "ऑनलाइन",
      offlineBadge: "ऑफ़लाइन मोड",
      simulateOffline: "ऑफ़लाइन जांच",
      goOnline: "ऑनलाइन आएं",
      syncNow: "अभी सिंक करें",
      pendingCount: "सिंक लंबित",
    },
  },
};

export interface CostingExtraCopy {
  materialTotalPrefix: string;
  itemLabel: string;
  qtyLabel: string;
  unitLabel: string;
  rateLabel: string;
  removeAriaPrefix: string;
  wageScheduleNote: (notificationId: string, semiFloor: number) => string;
  labourModeFixed: string;
  labourModePiece: string;
  labourModeHourly: string;
  labourTotalInput: string;
  pieceRateInput: string;
  totalHoursInput: string;
  hourlyRateInput: string;
  skillUnskilled: string;
  skillSemiSkilled: string;
  skillSkilled: string;
  pricingSubtitle: string;
  targetPctLabel: (isMarkup: boolean) => string;
  buyerOfferPlaceholder: string;
  summarySubtitle: string;
  perUnitSuffix: string;
  materialsRow: string;
  labourRow: string;
  expensesRow: string;
  wastageRow: string;
  markupVsMarginLabel: string;
  markupSuffix: string;
  marginSuffix: string;
  buyerOfferHeading: (offer: string, perUnit: string) => string;
  buyerBelowCost: (loss: string) => string;
  buyerBelowTarget: (profit: string, actualMargin: string, targetMargin: string) => string;
  buyerHealthy: (profit: string, actualMargin: string) => string;
  wageFloorLine: (daily: string, hourly: string, floor: string, shortfall: string | null) => string;
  shareQuoteBtn: string;
  slipUnitsSuffix: string;
  slipLineMaterials: string;
  slipLineLabour: string;
  slipLineExpenses: string;
  slipLineWastage: string;
  slipLineTotalCost: string;
  slipLineMargin: (pct: string) => string;
  slipWageNote: (id: string, daily: string) => string;
  snapshotCostPrefix: string;
}

export const COSTING_EXTRA_COPY: Record<Locale, CostingExtraCopy> = {
  en: {
    materialTotalPrefix: "Total",
    itemLabel: "Item",
    qtyLabel: "Qty",
    unitLabel: "Unit",
    rateLabel: "Rate (₹)",
    removeAriaPrefix: "Remove",
    wageScheduleNote: (id, floor) =>
      `Notification ${id}: Semi-skilled floor ₹${floor}/day`,
    labourModeFixed: "Total Labour (₹)",
    labourModePiece: "Piece Rate",
    labourModeHourly: "Hourly Rate",
    labourTotalInput: "Total Labour (₹)",
    pieceRateInput: "Piece Rate / Unit (₹)",
    totalHoursInput: "Total Hours",
    hourlyRateInput: "Hourly Rate (₹)",
    skillUnskilled: "Unskilled (Floor ₹420/day)",
    skillSemiSkilled: "Semi-Skilled (Floor ₹480/day)",
    skillSkilled: "Skilled (Floor ₹540/day)",
    pricingSubtitle:
      "Markup adds % on cost; Margin ensures % of final selling price is profit.",
    targetPctLabel: (isMarkup) =>
      `Target ${isMarkup ? "Markup" : "Margin"} (%)`,
    buyerOfferPlaceholder: "Optional e.g. 19000",
    summarySubtitle: "Verified formula-based costing (no guesswork)",
    perUnitSuffix: "/ unit",
    materialsRow: "Materials",
    labourRow: "Labour",
    expensesRow: "Packaging + Transport + Overhead",
    wastageRow: "Wastage Buffer",
    markupVsMarginLabel: "Markup vs Margin",
    markupSuffix: "markup",
    marginSuffix: "margin",
    buyerOfferHeading: (offer, perUnit) =>
      `Buyer Offer: ₹${offer} (₹${perUnit}/unit)`,
    buyerBelowCost: (loss) =>
      `Below cost! Group loses ₹${loss} on this offer.`,
    buyerBelowTarget: (profit, actualMargin, targetMargin) =>
      `Low-margin warning: profit ₹${profit} (${actualMargin}% margin vs ${targetMargin}% target).`,
    buyerHealthy: (profit, actualMargin) =>
      `Healthy offer! Profit ₹${profit} (${actualMargin}% margin).`,
    wageFloorLine: (daily, hourly, floor, shortfall) =>
      `Effective daily wage: ₹${daily}/day (₹${hourly}/hr) vs floor ₹${floor}/day.${
        shortfall ? ` Shortfall: ₹${shortfall} total.` : ""
      }`,
    shareQuoteBtn: "Share Quote (WhatsApp / PDF)",
    slipUnitsSuffix: "units",
    slipLineMaterials: "Raw Materials",
    slipLineLabour: "Fair Labour",
    slipLineExpenses: "Packaging, Transport & Overhead",
    slipLineWastage: "Wastage Buffer",
    slipLineTotalCost: "Total Order Cost",
    slipLineMargin: (pct) => `Group Margin (${pct}%)`,
    slipWageNote: (id, daily) =>
      `Wage floor verified (${id}): ₹${daily}/day.`,
    snapshotCostPrefix: "Cost",
  },
  mr: {
    materialTotalPrefix: "एकूण",
    itemLabel: "वस्तू",
    qtyLabel: "संख्या",
    unitLabel: "एकक",
    rateLabel: "दर (₹)",
    removeAriaPrefix: "काढा",
    wageScheduleNote: (id, floor) =>
      `अधिसूचना ${id}: अर्ध-कुशल किमान वेतन ₹${floor}/दिवस`,
    labourModeFixed: "एकूण मजुरी (₹)",
    labourModePiece: "प्रति नग दर",
    labourModeHourly: "तासाचा दर",
    labourTotalInput: "एकूण मजुरी (₹)",
    pieceRateInput: "प्रति नग मजुरी (₹)",
    totalHoursInput: "एकूण तास",
    hourlyRateInput: "तासाचा दर (₹)",
    skillUnskilled: "अकुशल (किमान ₹४२०/दिवस)",
    skillSemiSkilled: "अर्ध-कुशल (किमान ₹४८०/दिवस)",
    skillSkilled: "कुशल (किमान ₹५४०/दिवस)",
    pricingSubtitle:
      "मार्कअप म्हणजे खर्चावर नफा %; मार्जिन म्हणजे विक्री किमतीतील नफ्याचा वाटा %.",
    targetPctLabel: (isMarkup) =>
      isMarkup ? "अपेक्षित मार्कअप (%)" : "अपेक्षित नफा मार्जिन (%)",
    buyerOfferPlaceholder: "ऐच्छिक उदा. 19000",
    summarySubtitle: "नियमानुसार अचूक खर्च हिशोब",
    perUnitSuffix: "/ नग",
    materialsRow: "कच्चा माल",
    labourRow: "मजुरी",
    expensesRow: "पॅकिंग + वाहतूक + इतर खर्च",
    wastageRow: "अतिरिक्त घट राखीव",
    markupVsMarginLabel: "मार्कअप विरुद्ध नफा",
    markupSuffix: "मार्कअप",
    marginSuffix: "नफा",
    buyerOfferHeading: (offer, perUnit) =>
      `खरेदीदाराची ऑफर: ₹${offer} (₹${perUnit}/नग)`,
    buyerBelowCost: (loss) =>
      `खर्चापेक्षा कमी दर! या ऑफरवर गटाला ₹${loss} तोटा होईल.`,
    buyerBelowTarget: (profit, actualMargin, targetMargin) =>
      `कमी नफा इशारा: नफा ₹${profit} (${actualMargin}% नफा विरुद्ध ${targetMargin}% लक्ष्य).`,
    buyerHealthy: (profit, actualMargin) =>
      `चांगली ऑफर! नफा ₹${profit} (${actualMargin}% मार्जिन).`,
    wageFloorLine: (daily, hourly, floor, shortfall) =>
      `प्रत्यक्ष दैनिक मजुरी: ₹${daily}/दिवस (₹${hourly}/तास) विरुद्ध किमान दर ₹${floor}/दिवस.${
        shortfall ? ` एकूण कमतरता: ₹${shortfall}.` : ""
      }`,
    shareQuoteBtn: "दर पत्रक शेअर करा (WhatsApp / PDF)",
    slipUnitsSuffix: "नग",
    slipLineMaterials: "कच्चा माल",
    slipLineLabour: "योग्य मजुरी",
    slipLineExpenses: "पॅकिंग, वाहतूक व इतर खर्च",
    slipLineWastage: "अतिरिक्त घट राखीव",
    slipLineTotalCost: "एकूण ऑर्डर खर्च",
    slipLineMargin: (pct) => `गट नफा (${pct}%)`,
    slipWageNote: (id, daily) =>
      `किमान मजुरी तपासणी (${id}): ₹${daily}/दिवस.`,
    snapshotCostPrefix: "खर्च",
  },
  hi: {
    materialTotalPrefix: "कुल",
    itemLabel: "सामग्री",
    qtyLabel: "मात्रा",
    unitLabel: "इकाई",
    rateLabel: "दर (₹)",
    removeAriaPrefix: "हटाएं",
    wageScheduleNote: (id, floor) =>
      `अधिसूचना ${id}: अर्ध-कुशल न्यूनतम मजदूरी ₹${floor}/दिन`,
    labourModeFixed: "कुल मजदूरी (₹)",
    labourModePiece: "प्रति इकाई दर",
    labourModeHourly: "प्रति घंटा दर",
    labourTotalInput: "कुल मजदूरी (₹)",
    pieceRateInput: "प्रति इकाई दर (₹)",
    totalHoursInput: "कुल घंटे",
    hourlyRateInput: "प्रति घंटा दर (₹)",
    skillUnskilled: "अकुशल (न्यूनतम ₹420/दिन)",
    skillSemiSkilled: "अर्ध-कुशल (न्यूनतम ₹480/दिन)",
    skillSkilled: "कुशल (न्यूनतम ₹540/दिन)",
    pricingSubtitle:
      "मार्कअप लागत पर % जोड़ता है; मार्जिन बिक्री मूल्य में लाभ का % तय करता है।",
    targetPctLabel: (isMarkup) =>
      isMarkup ? "लक्ष्य मार्कअप (%)" : "लक्ष्य मार्जिन (%)",
    buyerOfferPlaceholder: "वैकल्पिक जैसे 19000",
    summarySubtitle: "नियम-आधारित सटीक लागत गणना",
    perUnitSuffix: "/ इकाई",
    materialsRow: "कच्चा माल",
    labourRow: "मजदूरी",
    expensesRow: "पैकेजिंग + परिवहन + ऊपरी खर्च",
    wastageRow: "अतिरिक्त बर्बादी बफर",
    markupVsMarginLabel: "मार्कअप बनाम मार्जिन",
    markupSuffix: "मार्कअप",
    marginSuffix: "मार्जिन",
    buyerOfferHeading: (offer, perUnit) =>
      `खरीदार ऑफर: ₹${offer} (₹${perUnit}/इकाई)`,
    buyerBelowCost: (loss) =>
      `लागत से कम! इस ऑफर पर समूह को ₹${loss} का नुकसान होगा।`,
    buyerBelowTarget: (profit, actualMargin, targetMargin) =>
      `कम मार्जिन चेतावनी: लाभ ₹${profit} (${actualMargin}% बनाम ${targetMargin}% लक्ष्य)।`,
    buyerHealthy: (profit, actualMargin) =>
      `लाभदायक ऑफर! लाभ ₹${profit} (${actualMargin}% मार्जिन)।`,
    wageFloorLine: (daily, hourly, floor, shortfall) =>
      `प्रभावी दैनिक मजदूरी: ₹${daily}/दिन (₹${hourly}/घंटा) बनाम न्यूनतम ₹${floor}/दिन।${
        shortfall ? ` कुल कमी: ₹${shortfall}।` : ""
      }`,
    shareQuoteBtn: "कोटेशन साझा करें (WhatsApp / PDF)",
    slipUnitsSuffix: "इकाई",
    slipLineMaterials: "कच्चा माल",
    slipLineLabour: "उचित मजदूरी",
    slipLineExpenses: "पैकेजिंग, परिवहन और ऊपरी खर्च",
    slipLineWastage: "बर्बादी बफर",
    slipLineTotalCost: "कुल ऑर्डर लागत",
    slipLineMargin: (pct) => `समूह मार्जिन (${pct}%)`,
    slipWageNote: (id, daily) =>
      `न्यूनतम मजदूरी सत्यापित (${id}): ₹${daily}/दिन।`,
    snapshotCostPrefix: "लागत",
  },
};
