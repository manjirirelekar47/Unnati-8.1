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
      workSplitModeLabel: string;
      splitModes: {
        equalShare: { title: string; badge: string; description: string };
        smartBalance: { title: string; badge: string; description: string };
        urgentDelivery: { title: string; badge: string; description: string };
      };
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
      title: "Divide Work Fairly",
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
      workSplitModeLabel: "Work-Split Mode",
      splitModes: {
        equalShare: {
          title: "Equal Share",
          badge: "Fairness",
          description: "Divides work and income equally among all available members.",
        },
        smartBalance: {
          title: "Smart Balance",
          badge: "Recommended",
          description: "Balances skill match, free hours, and fair earnings.",
        },
        urgentDelivery: {
          title: "Urgent Delivery",
          badge: "Fastest",
          description: "Prioritizes fastest completion for tight deadlines.",
        },
      },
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
      workSplitModeLabel: "काम वाटप पद्धत",
      splitModes: {
        equalShare: {
          title: "समान वाटा",
          badge: "समता",
          description: "सर्व उपलब्ध सदस्यांमध्ये काम आणि उत्पन्न समान वाटते.",
        },
        smartBalance: {
          title: "स्मार्ट समतोल",
          badge: "शिफारस केलेले",
          description: "कौशल्य, मोकळे तास आणि योग्य कमाई यांचा समतोल राखते.",
        },
        urgentDelivery: {
          title: "तातडीचे वितरण",
          badge: "सर्वात वेगवान",
          description: "कमी वेळेतील ऑर्डर्ससाठी सर्वात जलद पूर्णतेला प्राधान्य देते.",
        },
      },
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
      workSplitModeLabel: "कार्य विभाजन मोड",
      splitModes: {
        equalShare: {
          title: "समान हिस्सा",
          badge: "निष्पक्षता",
          description: "सभी उपलब्ध सदस्यों में काम और कमाई बराबर बांटता है।",
        },
        smartBalance: {
          title: "स्मार्ट संतुलन",
          badge: "अनुशंसित",
          description: "कौशल, खाली समय और उचित कमाई के बीच संतुलन बनाता है।",
        },
        urgentDelivery: {
          title: "तत्काल डिलीवरी",
          badge: "सबसे तेज़",
          description: "कम समयसीमा के लिए सबसे तेज़ काम पूरा करने को प्राथमिकता देता है।",
        },
      },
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
  kn: {
    costing: {
      title: "ನ್ಯಾಯಯುತ ವೆಚ್ಚ ಲೆಕ್ಕಾಚಾರ",
      subtitle:
        "ಯಾವುದೇ ಸ್ವಸಹಾಯ ಸಂಘದ ಆರ್ಡರ್ ಒಪ್ಪಿಕೊಳ್ಳುವ ಮೊದಲು ಕಚ್ಚಾ ಸಾಮಗ್ರಿ, ನ್ಯಾಯಯುತ ಕೂಲಿ, ಇತರೆ ವೆಚ್ಚಗಳು ಮತ್ತು ಲಾಭವನ್ನು ಲೆಕ್ಕಹಾಕಿ.",
      loadGolden: "ಮಾದರಿ ಸನ್ನಿವೇಶ ಲೋಡ್ ಮಾಡಿ (100 ಟೋಟ್ ಬ್ಯಾಗ್‌ಗಳು)",
      resetBlank: "ಮರುಹೊಂದಿಸಿ",
      orderDetails: "ಆರ್ಡರ್ ಮತ್ತು ಪ್ರಮಾಣ",
      orderName: "ಆರ್ಡರ್ ಶೀರ್ಷಿಕೆ",
      orderQty: "ಆರ್ಡರ್ ಪ್ರಮಾಣ (ಘಟಕಗಳು)",
      materialsTitle: "ಕಚ್ಚಾ ಸಾಮಗ್ರಿಗಳು",
      addMaterial: "ಸಾಮಗ್ರಿ ಸೇರಿಸಿ",
      labourTitle: "ಕೂಲಿ ಮತ್ತು ಕನಿಷ್ಠ ವೇತನ ಪರಿಶೀಲನೆ",
      personDays: "ಅಂದಾಜು ಶ್ರಮ-ದಿನಗಳು",
      skillLevel: "ಕೌಶಲ್ಯ ವರ್ಗ (ಅಧಿಕೃತ ಅಧಿಸೂಚನೆ)",
      expensesTitle: "ಪ್ಯಾಕೇಜಿಂಗ್, ಸಾರಿಗೆ ಮತ್ತು ಇತರೆ ವೆಚ್ಚಗಳು",
      packaging: "ಪ್ಯಾಕೇಜಿಂಗ್ (₹)",
      transport: "ಸಾರಿಗೆ (₹)",
      utilities: "ವಿದ್ಯುತ್/ನೀರು (₹)",
      overhead: "ಹಂಚಿದ ಇತರೆ ವೆಚ್ಚ (₹)",
      wastagePct: "ನಿರೀಕ್ಷಿತ ವ್ಯರ್ಥ (%)",
      pricingTitle: "ಮಾರ್ಕಪ್ vs ಲಾಭಾಂಶ ಮತ್ತು ಖರೀದಿದಾರರ ದರ",
      markupLabel: "ಮಾರ್ಕಪ್ % (ವೆಚ್ಚದ ಮೇಲೆ)",
      marginLabel: "ಲಾಭಾಂಶ % (ಮಾರಾಟ ಬೆಲೆಯ ಮೇಲೆ)",
      buyerOffer: "ಖರೀದಿದಾರರ ಒಟ್ಟು ಕೊಡುಗೆ (₹)",
      summaryTitle: "ನಿಖರ ವೆಚ್ಚ ಮತ್ತು ದರ ವಿವರಣೆ",
      totalCost: "ಒಟ್ಟು ಆರ್ಡರ್ ವೆಚ್ಚ",
      costPerUnit: "ಲಾಭ-ನಷ್ಟ ರಹಿತ ದರ / ಘಟಕ",
      recommendedPrice: "ಶಿಫಾರಸು ಮಾಡಿದ ದರ",
      expectedProfit: "ನಿರೀಕ್ಷಿತ ಲಾಭ",
      saveSnapshot: "ವೆಚ್ಚದ ಆವೃತ್ತಿ ಉಳಿಸಿ",
      sendProposal: "ಬೆಲೆ ಪ್ರಸ್ತಾವನೆ ರಚಿಸಿ",
      snapshotHistory: "ಉಳಿಸಿದ ಅಂದಾಜು ಆವೃತ್ತಿಗಳು",
      wageFloorTitle: "ಕನಿಷ್ಠ ವೇತನ ಮಿತಿ ಪರಿಶೀಲನೆ",
    },
    allocation: {
      title: "ಕೆಲಸವನ್ನು ನ್ಯಾಯಯುತವಾಗಿ ಹಂಚಿ",
      subtitle:
        "ಕೌಶಲ್ಯ, ಸಾಮರ್ಥ್ಯ ಮತ್ತು ಕೆಲಸದ ಸಮತೋಲನದ ಆಧಾರದ ಮೇಲೆ ಕೆಲಸಗಳನ್ನು ಹಂಚಿ. ನಾಯಕಿಯ ಪ್ರತಿ ಬದಲಾವಣೆಯೂ ದಾಖಲಾಗುತ್ತದೆ.",
      taskConfig: "ಕೆಲಸದ ಬೇಡಿಕೆ ಮತ್ತು ನ್ಯಾಯಸಮ್ಮತ ನಿಯಂತ್ರಣಗಳು",
      requiredSkill: "ಅಗತ್ಯವಿರುವ ಕೌಶಲ್ಯ",
      quantityRequired: "ಹಂಚಿಕೆ ಮಾಡಬೇಕಾದ ಘಟಕಗಳು",
      dueDate: "ನಿಗದಿತ ಅಂತಿಮ ದಿನಾಂಕ",
      fairnessSlider: "ನ್ಯಾಯಸಮ್ಮತತೆ vs ವೇಗ ಸಮತೋಲನ",
      fairnessFirst: "ಗರಿಷ್ಠ ನ್ಯಾಯಸಮ್ಮತತೆ",
      balancedDefault: "ಡೀಫಾಲ್ಟ್ (40/35/25)",
      speedFirst: "ಗರಿಷ್ಠ ವೇಗ",
      workSplitModeLabel: "ಕೆಲಸ ಹಂಚಿಕೆ ವಿಧಾನ",
      splitModes: {
        equalShare: {
          title: "ಸಮಾನ ಪಾಲು",
          badge: "ನ್ಯಾಯಸಮ್ಮತತೆ",
          description: "ಲಭ್ಯವಿರುವ ಎಲ್ಲಾ ಸದಸ್ಯರ ನಡುವೆ ಕೆಲಸ ಮತ್ತು ಆದಾಯವನ್ನು ಸಮಾನವಾಗಿ ಹಂಚುತ್ತದೆ.",
        },
        smartBalance: {
          title: "ಸ್ಮಾರ್ಟ್ ಸಮತೋಲನ",
          badge: "ಶಿಫಾರಸು ಮಾಡಿದ್ದು",
          description: "ಕೌಶಲ್ಯ ಹೊಂದಾಣಿಕೆ, ಬಿಡುವಿನ ಸಮಯ ಮತ್ತು ನ್ಯಾಯಯುತ ಗಳಿಕೆಯನ್ನು ಸಮತೋಲನಗೊಳಿಸುತ್ತದೆ.",
        },
        urgentDelivery: {
          title: "ತುರ್ತು ವಿತರಣೆ",
          badge: "ಅತ್ಯಂತ ವೇಗ",
          description: "ಕಡಿಮೆ ಅವಧಿಯ ಗಡುವುಗಳಿಗಾಗಿ ವೇಗವಾಗಿ ಪೂರ್ಣಗೊಳಿಸಲು ಆದ್ಯತೆ ನೀಡುತ್ತದೆ.",
        },
      },
      recommendedCards: "ಶಿಫಾರಸು ಮಾಡಿದ ಸದಸ್ಯರ ಕೆಲಸದ ಕಾರ್ಡ್‌ಗಳು",
      excludedMembers: "ಹೊರಗಿಟ್ಟ ಸದಸ್ಯರು (ಸುರಕ್ಷತಾ ನಿಯಮಗಳು)",
      auditLog: "ನಾಯಕಿಯ ಬದಲಾವಣೆ ಆಡಿಟ್ ದಾಖಲೆ",
      approveAllocation: "ಅನುಮೋದಿಸಿ ಮತ್ತು ಕೆಲಸದ ಕಾರ್ಡ್‌ಗಳನ್ನು ಪ್ರಕಟಿಸಿ",
    },
    offline: {
      savedOfflineBadge: "ಆಫ್‌ಲೈನ್‌ನಲ್ಲಿ ಉಳಿಸಲಾಗಿದೆ",
      onlineBadge: "ಆನ್‌ಲೈನ್",
      offlineBadge: "ಆಫ್‌ಲೈನ್ ಮೋಡ್",
      simulateOffline: "ಆಫ್‌ಲೈನ್ ಪರೀಕ್ಷೆ",
      goOnline: "ಆನ್‌ಲೈನ್‌ಗೆ ಬನ್ನಿ",
      syncNow: "ಈಗ ಸಿಂಕ್ ಮಾಡಿ",
      pendingCount: "ಸಿಂಕ್ ಬಾಕಿ ಇದೆ",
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
  pieceRateRow: string;
  materialPerUnitRow: string;
  expensesRow: string;
  wastageRow: string;
  leaderFeeLabel: string;
  qcFeeLabel: string;
  operationalFeesHint: string;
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
  linkedOrderLabel: string;
  goldenSeedTimestamp: string;
  retryLabel: string;
  savingLabel: string;
  sendingLabel: string;
  publishingLabel: string;
  costingLoadError: string;
  costingSaveError: string;
  costingProposalError: string;
  costingSavedMsg: (version: number, totalInr: string) => string;
  costingSavedOfflineMsg: (version: number) => string;
  proposalCreatedMsg: (orderName: string, recommendedInr: string) => string;
  proposalSavedOfflineMsg: string;
  allocationLoadError: string;
  allocationApproveError: string;
  allocationSavedOfflineMsg: string;
  allocationPublishedMsg: (cards: number, allocated: number, required: number) => string;
  allocatedBadgeLabel: (allocated: number, required: number) => string;
  scoreCapacityLine: (score: string, remCap: number) => string;
  assignedUnitsLabel: string;
  exceedsCapacityError: (remCap: number) => string;
  allMembersEligibleMsg: (count: number) => string;
  noMatchingMembersMsg: (skill: string) => string;
  markAvailableBtn: string;
  shortfallTitle: (allocated: number, required: number, shortQty: number) => string;
  formulaCard: {
    title: string;
    subtitle: string;
    step1Title: string;
    step1Line: (params: {
      materials: string;
      labour: string;
      overhead: string;
      leaderFee: string;
      qcFee: string;
      totalCost: string;
    }) => string;
    step2Title: string;
    step2Line: (params: {
      totalCost: string;
      margin: string;
      quote: string;
      perUnit: string;
    }) => string;
    step3Title: string;
    step3Line: (params: { labour: string; qty: number; pieceRate: string }) => string;
    step3Note: string;
  };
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
    labourModePiece: "Pay per Item",
    labourModeHourly: "Hourly Rate",
    labourTotalInput: "Total Labour (₹)",
    pieceRateInput: "Pay per Item (₹)",
    totalHoursInput: "Total Hours",
    hourlyRateInput: "Hourly Rate (₹)",
    skillUnskilled: "Unskilled (₹420/day)",
    skillSemiSkilled: "Semi-Skilled (₹480/day)",
    skillSkilled: "Skilled (₹540/day)",
    pricingSubtitle:
      "Markup adds % on cost; Margin ensures % of final selling price is profit.",
    targetPctLabel: (isMarkup) =>
      `Target ${isMarkup ? "Markup" : "Margin"} (%)`,
    buyerOfferPlaceholder: "Optional e.g. 19000",
    summarySubtitle: "Verified formula-based costing (no guesswork)",
    perUnitSuffix: "/ unit",
    materialsRow: "Materials",
    labourRow: "Labour",
    pieceRateRow: "Derived Pay per Item",
    materialPerUnitRow: "Material Cost / Unit",
    expensesRow: "Packaging + Transport + Overhead",
    wastageRow: "Wastage Buffer",
    leaderFeeLabel: "Leader Coordination Fee (₹)",
    qcFeeLabel: "Q.C. Inspection Fee (₹)",
    operationalFeesHint: "Budgeted group oversight fees (editable to ₹0)",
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
    shareQuoteBtn: "Share Quote",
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
    linkedOrderLabel: "Linked Order",
    goldenSeedTimestamp: "Seeded Golden Scenario",
    retryLabel: "Retry",
    savingLabel: "Saving…",
    sendingLabel: "Creating…",
    publishingLabel: "Publishing…",
    costingLoadError: "Could not load live orders or saved cost estimates from backend.",
    costingSaveError: "Could not save cost snapshot. Please try again.",
    costingProposalError: "Could not create pricing proposal. Please try again.",
    costingSavedMsg: (version, totalInr) =>
      `Saved cost snapshot v${version} (₹${totalInr}).`,
    costingSavedOfflineMsg: (version) =>
      `Snapshot v${version} saved offline — queued for sync.`,
    proposalCreatedMsg: (orderName, recommendedInr) =>
      `Pricing proposal created for ${orderName} (Quote ₹${recommendedInr}) — added to Proposals & Approvals.`,
    proposalSavedOfflineMsg:
      "Pricing proposal saved offline and will sync automatically.",
    allocationLoadError: "Could not load live orders or SHG member capacity from backend.",
    allocationApproveError: "Could not publish allocation plan. Please try again.",
    allocationSavedOfflineMsg: "Allocation saved offline and queued for sync.",
    allocationPublishedMsg: (cards, allocated, required) =>
      `Published ${cards} task cards (${allocated}/${required} units).`,
    allocatedBadgeLabel: (allocated, required) =>
      `Allocated: ${allocated} / ${required} units`,
    scoreCapacityLine: (score, remCap) =>
      `Score ${score} · Capacity ${remCap} units`,
    assignedUnitsLabel: "Assigned Units",
    exceedsCapacityError: (remCap) =>
      `Exceeds safe remaining capacity (${remCap} units)!`,
    allMembersEligibleMsg: (count) => `All ${count} members are eligible.`,
    noMatchingMembersMsg: (skill) =>
      `No eligible available members match skill "${skill}".`,
    markAvailableBtn: "Mark Available",
    shortfallTitle: (allocated, required, shortQty) =>
      `Capacity Shortfall: ${allocated}/${required} units allocated (${shortQty} units short)`,
    formulaCard: {
      title: "Costing & Pay per Item Formula Breakdown",
      subtitle: "See exactly how total order cost, buyer quote, and pay per item are computed.",
      step1Title: "1. Production & Operational Cost",
      step1Line: ({ materials, labour, overhead, leaderFee, qcFee, totalCost }) =>
        `Materials (₹${materials}) + Member Labour (₹${labour}) + Overhead (₹${overhead}) + Leader Fee (₹${leaderFee}) + Q.C. Fee (₹${qcFee}) = Total Cost (₹${totalCost})`,
      step2Title: "2. Fair Buyer Quote",
      step2Line: ({ totalCost, margin, quote, perUnit }) =>
        `Total Cost (₹${totalCost}) + Group Margin (₹${margin}) = Buyer Quote (₹${quote}) (₹${perUnit}/unit)`,
      step3Title: "3. Worker Pay per Item",
      step3Line: ({ labour, qty, pieceRate }) =>
        `Member Labour (₹${labour}) ÷ Order Qty (${qty}) = ₹${pieceRate}/unit`,
      step3Note:
        "Operational fees stay separate so worker pay per item remains fair and transparent.",
    },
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
    skillUnskilled: "अकुशल (₹४२०/दिवस)",
    skillSemiSkilled: "अर्ध-कुशल (₹४८०/दिवस)",
    skillSkilled: "कुशल (₹५४०/दिवस)",
    pricingSubtitle:
      "मार्कअप म्हणजे खर्चावर नफा %; मार्जिन म्हणजे विक्री किमतीतील नफ्याचा वाटा %.",
    targetPctLabel: (isMarkup) =>
      isMarkup ? "अपेक्षित मार्कअप (%)" : "अपेक्षित नफा मार्जिन (%)",
    buyerOfferPlaceholder: "ऐच्छिक उदा. 19000",
    summarySubtitle: "नियमानुसार अचूक खर्च हिशोब",
    perUnitSuffix: "/ नग",
    materialsRow: "कच्चा माल",
    labourRow: "मजुरी",
    pieceRateRow: "प्रति नग मजुरी दर (Piece Rate)",
    materialPerUnitRow: "प्रति नग कच्चा माल खर्च",
    expensesRow: "पॅकिंग + वाहतूक + इतर खर्च",
    wastageRow: "अतिरिक्त घट राखीव",
    leaderFeeLabel: "प्रमुख समन्वय शुल्क (₹)",
    qcFeeLabel: "गुणवत्ता तपासणी शुल्क (₹)",
    operationalFeesHint: "ऑर्डर देखरेख शुल्क (गरजेनुसार ₹० करता येईल)",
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
    shareQuoteBtn: "दर पत्रक शेअर करा",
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
    linkedOrderLabel: "जोडलेली ऑर्डर",
    goldenSeedTimestamp: "नमुना प्रमाणित अंदाज",
    retryLabel: "पुन्हा प्रयत्न करा",
    savingLabel: "जतन करत आहे…",
    sendingLabel: "तयार करत आहे…",
    publishingLabel: "प्रसिद्ध करत आहे…",
    costingLoadError: "बॅकएंडवरून थेट ऑर्डर्स किंवा खर्च नोंदी लोड करता आल्या नाहीत.",
    costingSaveError: "खर्च नोंदी जतन करता आल्या नाहीत. कृपया पुन्हा प्रयत्न करा.",
    costingProposalError: "दर प्रस्ताव तयार करता आला नाही. कृपया पुन्हा प्रयत्न करा.",
    costingSavedMsg: (version, totalInr) =>
      `खर्च नोंद आवृत्ती v${version} जतन केली (₹${totalInr}).`,
    costingSavedOfflineMsg: (version) =>
      `आवृत्ती v${version} ऑफलाइन जतन झाली — नेटवर्क आल्यावर सिंक होईल.`,
    proposalCreatedMsg: (orderName, recommendedInr) =>
      `${orderName} साठी दर प्रस्ताव तयार केला (दर ₹${recommendedInr}) — प्रस्ताव व मंजुरी विभागात जोडला.`,
    proposalSavedOfflineMsg: "दर प्रस्ताव ऑफलाइन जतन झाला आणि आपोआप सिंक होईल.",
    allocationLoadError: "बॅकएंडवरून ऑर्डर्स किंवा सदस्यांची क्षमता माहिती लोड करता आली नाही.",
    allocationApproveError: "काम वाटप प्रसिद्ध करता आले नाही. कृपया पुन्हा प्रयत्न करा.",
    allocationSavedOfflineMsg: "काम वाटप ऑफलाइन जतन झाले आणि सिंकसाठी रांगेत आहे.",
    allocationPublishedMsg: (cards, allocated, required) =>
      `${cards} कामाचे कार्ड प्रसिद्ध केले (${allocated}/${required} नग).`,
    allocatedBadgeLabel: (allocated, required) =>
      `वाटप: ${allocated} / ${required} नग`,
    scoreCapacityLine: (score, remCap) =>
      `गुण ${score} · उर्वरित क्षमता ${remCap} नग`,
    assignedUnitsLabel: "नेमलेले नग",
    exceedsCapacityError: (remCap) =>
      `सुरक्षित उर्वरित क्षमतेपेक्षा (${remCap} नग) जास्त आहे!`,
    allMembersEligibleMsg: (count) => `सर्व ${count} सदस्य पात्र आहेत.`,
    noMatchingMembersMsg: (skill) =>
      `"${skill}" कौशल्यासाठी सध्या पात्र उपलब्ध सदस्य नाहीत.`,
    markAvailableBtn: "उपलब्ध करा",
    shortfallTitle: (allocated, required, shortQty) =>
      `क्षमता तुटवडा: ${allocated}/${required} नग वाटप (${shortQty} नग कमी)`,
    formulaCard: {
      title: "खर्च आणि प्रति नग मजुरी सूत्र तपशील",
      subtitle: "एकूण खर्च, खरेदीदार दर आणि सदस्यांची प्रति नग मजुरी कशी मोजली जाते ते पहा.",
      step1Title: "१. उत्पादन व व्यवस्थापन खर्च",
      step1Line: ({ materials, labour, overhead, leaderFee, qcFee, totalCost }) =>
        `कच्चा माल (₹${materials}) + सदस्य मजुरी (₹${labour}) + इतर खर्च (₹${overhead}) + प्रमुख शुल्क (₹${leaderFee}) + तपासणी शुल्क (₹${qcFee}) = एकूण खर्च (₹${totalCost})`,
      step2Title: "२. योग्य खरेदीदार दर",
      step2Line: ({ totalCost, margin, quote, perUnit }) =>
        `एकूण खर्च (₹${totalCost}) + गट नफा (₹${margin}) = खरेदीदार दर (₹${quote}) (₹${perUnit}/नग)`,
      step3Title: "३. कामगाराचा प्रति नग दर (Piece Rate)",
      step3Line: ({ labour, qty, pieceRate }) =>
        `सदस्य मजुरी (₹${labour}) ÷ ऑर्डर नग (${qty}) = ₹${pieceRate}/नग`,
      step3Note:
        "प्रमुख आणि गुणवत्ता तपासणी शुल्क वेगळे ठेवले जाते जेणेकरून सदस्यांचा प्रति नग दर पारदर्शक राहील.",
    },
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
    skillUnskilled: "अकुशल (₹420/दिन)",
    skillSemiSkilled: "अर्ध-कुशल (₹480/दिन)",
    skillSkilled: "कुशल (₹540/दिन)",
    pricingSubtitle:
      "मार्कअप लागत पर % जोड़ता है; मार्जिन बिक्री मूल्य में लाभ का % तय करता है।",
    targetPctLabel: (isMarkup) =>
      isMarkup ? "लक्ष्य मार्कअप (%)" : "लक्ष्य मार्जिन (%)",
    buyerOfferPlaceholder: "वैकल्पिक जैसे 19000",
    summarySubtitle: "नियम-आधारित सटीक लागत गणना",
    perUnitSuffix: "/ इकाई",
    materialsRow: "कच्चा माल",
    labourRow: "मजदूरी",
    pieceRateRow: "प्रति इकाई मजदूरी दर (Piece Rate)",
    materialPerUnitRow: "प्रति इकाई कच्चा माल लागत",
    expensesRow: "पैकेजिंग + परिवहन + ऊपरी खर्च",
    wastageRow: "अतिरिक्त बर्बादी बफर",
    leaderFeeLabel: "प्रमुख समन्वय शुल्क (₹)",
    qcFeeLabel: "गुणवत्ता जांच शुल्क (₹)",
    operationalFeesHint: "ऑर्डर देखरेख शुल्क (आवश्यकतानुसार ₹0 किया जा सकता है)",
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
    shareQuoteBtn: "कोटेशन साझा करें",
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
    linkedOrderLabel: "लिंक किया गया ऑर्डर",
    goldenSeedTimestamp: "मानक नमूना अनुमान",
    retryLabel: "पुनः प्रयास करें",
    savingLabel: "सहेजा जा रहा है…",
    sendingLabel: "बनाया जा रहा है…",
    publishingLabel: "प्रकाशित हो रहा है…",
    costingLoadError: "लाइव ऑर्डर या सहेजे गए लागत अनुमान बैकएंड से लोड नहीं हो सके।",
    costingSaveError: "लागत स्नैपशॉट सहेजा नहीं जा सका। कृपया पुनः प्रयास करें।",
    costingProposalError: "मूल्य प्रस्ताव बनाया नहीं जा सका। कृपया पुनः प्रयास करें।",
    costingSavedMsg: (version, totalInr) =>
      `लागत स्नैपशॉट v${version} सहेजा गया (₹${totalInr})।`,
    costingSavedOfflineMsg: (version) =>
      `स्नैपशॉट v${version} ऑफ़लाइन सहेजा गया — सिंक के लिए कतार में है।`,
    proposalCreatedMsg: (orderName, recommendedInr) =>
      `${orderName} के लिए मूल्य प्रस्ताव बनाया गया (कोट ₹${recommendedInr}) — प्रस्ताव और स्वीकृति में जोड़ा गया।`,
    proposalSavedOfflineMsg: "मूल्य प्रस्ताव ऑफ़लाइन सहेजा गया और अपने आप सिंक होगा।",
    allocationLoadError: "लाइव ऑर्डर या सदस्यों की क्षमता जानकारी बैकएंड से लोड नहीं हो सकी।",
    allocationApproveError: "कार्य बंटवारा योजना प्रकाशित नहीं हो सकी। कृपया पुनः प्रयास करें।",
    allocationSavedOfflineMsg: "कार्य बंटवारा ऑफ़लाइन सहेजा गया और सिंक के लिए कतार में है।",
    allocationPublishedMsg: (cards, allocated, required) =>
      `${cards} कार्य कार्ड प्रकाशित किए गए (${allocated}/${required} इकाइयाँ)।`,
    allocatedBadgeLabel: (allocated, required) =>
      `बंटवारा: ${allocated} / ${required} इकाइयाँ`,
    scoreCapacityLine: (score, remCap) =>
      `स्कोर ${score} · शेष क्षमता ${remCap} इकाइयाँ`,
    assignedUnitsLabel: "सौंपी गई इकाइयाँ",
    exceedsCapacityError: (remCap) =>
      `सुरक्षित शेष क्षमता (${remCap} इकाइयाँ) से अधिक है!`,
    allMembersEligibleMsg: (count) => `सभी ${count} सदस्य पात्र हैं।`,
    noMatchingMembersMsg: (skill) =>
      `"${skill}" कौशल से मेल खाने वाला कोई उपलब्ध सदस्य नहीं है।`,
    markAvailableBtn: "उपलब्ध चिह्नित करें",
    shortfallTitle: (allocated, required, shortQty) =>
      `क्षमता कमी: ${allocated}/${required} इकाइयाँ आवंटित (${shortQty} इकाइयाँ कम)`,
    formulaCard: {
      title: "लागत और प्रति इकाई मजदूरी सूत्र विवरण",
      subtitle: "देखें कि कुल ऑर्डर लागत, खरीदार कोट और श्रमिक दर की गणना कैसे की गई है।",
      step1Title: "1. उत्पादन और संचालन लागत",
      step1Line: ({ materials, labour, overhead, leaderFee, qcFee, totalCost }) =>
        `सामग्री (₹${materials}) + सदस्य मजदूरी (₹${labour}) + ऊपरी खर्च (₹${overhead}) + प्रमुख शुल्क (₹${leaderFee}) + जांच शुल्क (₹${qcFee}) = कुल लागत (₹${totalCost})`,
      step2Title: "2. उचित खरीदार कोट",
      step2Line: ({ totalCost, margin, quote, perUnit }) =>
        `कुल लागत (₹${totalCost}) + समूह मार्जिन (₹${margin}) = खरीदार कोट (₹${quote}) (₹${perUnit}/इकाई)`,
      step3Title: "3. श्रमिक प्रति इकाई दर (Piece Rate)",
      step3Line: ({ labour, qty, pieceRate }) =>
        `सदस्य मजदूरी (₹${labour}) ÷ ऑर्डर मात्रा (${qty}) = ₹${pieceRate}/इकाई`,
      step3Note:
        "संचालन शुल्क अलग रखे जाते हैं ताकि श्रमिकों की प्रति इकाई दर निष्पक्ष और पारदर्शी रहे।",
    },
  },
  kn: {
    materialTotalPrefix: "ಒಟ್ಟು",
    itemLabel: "ಸಾಮಗ್ರಿ",
    qtyLabel: "ಪ್ರಮಾಣ",
    unitLabel: "ಘಟಕ",
    rateLabel: "ದರ (₹)",
    removeAriaPrefix: "ತೆಗೆದುಹಾಕಿ",
    wageScheduleNote: (id, floor) =>
      `ಅಧಿಸೂಚನೆ ${id}: ಅರೆ-ಕುಶಲ ಕನಿಷ್ಠ ಕೂಲಿ ₹${floor}/ದಿನ`,
    labourModeFixed: "ಒಟ್ಟು ಕೂಲಿ (₹)",
    labourModePiece: "ಪ್ರತಿ ವಸ್ತುವಿನ ದರ",
    labourModeHourly: "ಗಂಟೆಯ ದರ",
    labourTotalInput: "ಒಟ್ಟು ಕೂಲಿ (₹)",
    pieceRateInput: "ಪ್ರತಿ ವಸ್ತುವಿನ ದರ (₹)",
    totalHoursInput: "ಒಟ್ಟು ಗಂಟೆಗಳು",
    hourlyRateInput: "ಗಂಟೆಯ ದರ (₹)",
    skillUnskilled: "ಅಕುಶಲ (₹420/ದಿನ)",
    skillSemiSkilled: "ಅರೆ-ಕುಶಲ (₹480/ದಿನ)",
    skillSkilled: "ಕುಶಲ (₹540/ದಿನ)",
    pricingSubtitle:
      "ಮಾರ್ಕಪ್ ವೆಚ್ಚದ ಮೇಲೆ % ಸೇರಿಸುತ್ತದೆ; ಮಾರ್ಜಿನ್ ಅಂತಿಮ ಮಾರಾಟ ಬೆಲೆಯಲ್ಲಿ ಲಾಭದ % ಅನ್ನು ಖಚಿತಪಡಿಸುತ್ತದೆ.",
    targetPctLabel: (isMarkup) =>
      `ಗುರಿ ${isMarkup ? "ಮಾರ್ಕಪ್" : "ಲಾಭಾಂಶ"} (%)`,
    buyerOfferPlaceholder: "ಐಚ್ಛಿಕ ಉದಾ. 19000",
    summarySubtitle: "ಪರಿಶೀಲಿಸಿದ ಸೂತ್ರ ಆಧಾರಿತ ವೆಚ್ಚ ಲೆಕ್ಕಾಚಾರ (ಊಹೆಯಿಲ್ಲ)",
    perUnitSuffix: "/ ಘಟಕ",
    materialsRow: "ಸಾಮಗ್ರಿಗಳು",
    labourRow: "ಕೂಲಿ",
    pieceRateRow: "ಪಡೆದ ಪ್ರತಿ ವಸ್ತುವಿನ ದರ",
    materialPerUnitRow: "ಸಾಮಗ್ರಿ ವೆಚ್ಚ / ಘಟಕ",
    expensesRow: "ಪ್ಯಾಕೇಜಿಂಗ್ + ಸಾರಿಗೆ + ಇತರೆ ವೆಚ್ಚ",
    wastageRow: "ವ್ಯರ್ಥ ಬಫರ್",
    leaderFeeLabel: "ನಾಯಕಿ ಸಮನ್ವಯ ಶುಲ್ಕ (₹)",
    qcFeeLabel: "ಗುಣಮಟ್ಟ ಪರಿಶೀಲನಾ ಶುಲ್ಕ (₹)",
    operationalFeesHint: "ಆರ್ಡರ್ ಮೇಲ್ವಿಚಾರಣಾ ಶುಲ್ಕಗಳು (₹0 ಗೆ ಬದಲಾಯಿಸಬಹುದು)",
    markupVsMarginLabel: "ಮಾರ್ಕಪ್ vs ಲಾಭಾಂಶ",
    markupSuffix: "ಮಾರ್ಕಪ್",
    marginSuffix: "ಲಾಭಾಂಶ",
    buyerOfferHeading: (offer, perUnit) =>
      `ಖರೀದಿದಾರರ ಕೊಡುಗೆ: ₹${offer} (₹${perUnit}/ಘಟಕ)`,
    buyerBelowCost: (loss) =>
      `ವೆಚ್ಚಕ್ಕಿಂತ ಕಡಿಮೆ! ಈ ಕೊಡುಗೆಯಲ್ಲಿ ಗುಂಪಿಗೆ ₹${loss} ನಷ್ಟವಾಗುತ್ತದೆ.`,
    buyerBelowTarget: (profit, actualMargin, targetMargin) =>
      `ಕಡಿಮೆ ಲಾಭಾಂಶ ಎಚ್ಚರಿಕೆ: ಲಾಭ ₹${profit} (${actualMargin}% ಲಾಭಾಂಶ vs ${targetMargin}% ಗುರಿ).`,
    buyerHealthy: (profit, actualMargin) =>
      `ಉತ್ತಮ ಕೊಡುಗೆ! ಲಾಭ ₹${profit} (${actualMargin}% ಲಾಭಾಂಶ).`,
    wageFloorLine: (daily, hourly, floor, shortfall) =>
      `ಪ್ರತ್ಯಕ್ಷ ದೈನಂದಿನ ಕೂಲಿ: ₹${daily}/ದಿನ (₹${hourly}/ಗಂಟೆ) vs ಕನಿಷ್ಠ ಮಿತಿ ₹${floor}/ದಿನ.${
        shortfall ? ` ಒಟ್ಟು ಕೊರತೆ: ₹${shortfall}.` : ""
      }`,
    shareQuoteBtn: "ದರ ಪಟ್ಟಿ ಹಂಚಿಕೊಳ್ಳಿ",
    slipUnitsSuffix: "ಘಟಕಗಳು",
    slipLineMaterials: "ಕಚ್ಚಾ ಸಾಮಗ್ರಿಗಳು",
    slipLineLabour: "ನ್ಯಾಯಯುತ ಕೂಲಿ",
    slipLineExpenses: "ಪ್ಯಾಕೇಜಿಂಗ್, ಸಾರಿಗೆ ಮತ್ತು ಇತರೆ ವೆಚ್ಚ",
    slipLineWastage: "ವ್ಯರ್ಥ ಬಫರ್",
    slipLineTotalCost: "ಒಟ್ಟು ಆರ್ಡರ್ ವೆಚ್ಚ",
    slipLineMargin: (pct) => `ಗುಂಪಿನ ಲಾಭಾಂಶ (${pct}%)`,
    slipWageNote: (id, daily) =>
      `ಕನಿಷ್ಠ ಕೂಲಿ ಪರಿಶೀಲಿಸಲಾಗಿದೆ (${id}): ₹${daily}/ದಿನ.`,
    snapshotCostPrefix: "ವೆಚ್ಚ",
    linkedOrderLabel: "ಸಂಬಂಧಿತ ಆರ್ಡರ್",
    goldenSeedTimestamp: "ಮಾದರಿ ಪ್ರಮಾಣಿತ ಅಂದಾಜು",
    retryLabel: "ಮರುಪ್ರಯತ್ನಿಸಿ",
    savingLabel: "ಉಳಿಸಲಾಗುತ್ತಿದೆ…",
    sendingLabel: "ರಚಿಸಲಾಗುತ್ತಿದೆ…",
    publishingLabel: "ಪ್ರಕಟಿಸಲಾಗುತ್ತಿದೆ…",
    costingLoadError: "ಬ್ಯಾಕೆಂಡ್‌ನಿಂದ ನೇರ ಆರ್ಡರ್‌ಗಳು ಅಥವಾ ಉಳಿಸಿದ ವೆಚ್ಚದ ಅಂದಾಜುಗಳನ್ನು ಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.",
    costingSaveError: "ವೆಚ್ಚದ ಸ್ನ್ಯಾಪ್‌ಶಾಟ್ ಉಳಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.",
    costingProposalError: "ಬೆಲೆ ಪ್ರಸ್ತಾವನೆಯನ್ನು ರಚಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.",
    costingSavedMsg: (version, totalInr) =>
      `ವೆಚ್ಚದ ಸ್ನ್ಯಾಪ್‌ಶಾಟ್ v${version} ಉಳಿಸಲಾಗಿದೆ (₹${totalInr}).`,
    costingSavedOfflineMsg: (version) =>
      `ಸ್ನ್ಯಾಪ್‌ಶಾಟ್ v${version} ಆಫ್‌ಲೈನ್‌ನಲ್ಲಿ ಉಳಿಸಲಾಗಿದೆ — ಸಿಂಕ್‌ಗಾಗಿ ಸರದಿಯಲ್ಲಿದೆ.`,
    proposalCreatedMsg: (orderName, recommendedInr) =>
      `${orderName} ಗಾಗಿ ಬೆಲೆ ಪ್ರಸ್ತಾವನೆ ರಚಿಸಲಾಗಿದೆ (ದರ ₹${recommendedInr}) — ಪ್ರಸ್ತಾವನೆಗಳು ಮತ್ತು ಅನುಮೋದನೆಗಳಿಗೆ ಸೇರಿಸಲಾಗಿದೆ.`,
    proposalSavedOfflineMsg:
      "ಬೆಲೆ ಪ್ರಸ್ತಾವನೆಯನ್ನು ಆಫ್‌ಲೈನ್‌ನಲ್ಲಿ ಉಳಿಸಲಾಗಿದೆ ಮತ್ತು ಸ್ವಯಂಚಾಲಿತವಾಗಿ ಸಿಂಕ್ ಆಗುತ್ತದೆ.",
    allocationLoadError: "ಬ್ಯಾಕೆಂಡ್‌ನಿಂದ ನೇರ ಆರ್ಡರ್‌ಗಳು ಅಥವಾ ಸದಸ್ಯರ ಸಾಮರ್ಥ್ಯವನ್ನು ಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.",
    allocationApproveError: "ಕೆಲಸ ಹಂಚಿಕೆ ಯೋಜನೆಯನ್ನು ಪ್ರಕಟಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.",
    allocationSavedOfflineMsg: "ಕೆಲಸ ಹಂಚಿಕೆಯನ್ನು ಆಫ್‌ಲೈನ್‌ನಲ್ಲಿ ಉಳಿಸಲಾಗಿದೆ ಮತ್ತು ಸಿಂಕ್‌ಗಾಗಿ ಸರದಿಯಲ್ಲಿದೆ.",
    allocationPublishedMsg: (cards, allocated, required) =>
      `${cards} ಕೆಲಸದ ಕಾರ್ಡ್‌ಗಳನ್ನು ಪ್ರಕಟಿಸಲಾಗಿದೆ (${allocated}/${required} ಘಟಕಗಳು).`,
    allocatedBadgeLabel: (allocated, required) =>
      `ಹಂಚಿಕೆ: ${allocated} / ${required} ಘಟಕಗಳು`,
    scoreCapacityLine: (score, remCap) =>
      `ಅಂಕ ${score} · ಉಳಿದ ಸಾಮರ್ಥ್ಯ ${remCap} ಘಟಕಗಳು`,
    assignedUnitsLabel: "ಹಂಚಲಾದ ಘಟಕಗಳು",
    exceedsCapacityError: (remCap) =>
      `ಸುರಕ್ಷಿತ ಉಳಿದ ಸಾಮರ್ಥ್ಯವನ್ನು (${remCap} ಘಟಕಗಳು) ಮೀರಿದೆ!`,
    allMembersEligibleMsg: (count) => `ಎಲ್ಲಾ ${count} ಸದಸ್ಯರು ಅರ್ಹರಾಗಿದ್ದಾರೆ.`,
    noMatchingMembersMsg: (skill) =>
      `"${skill}" ಕೌಶಲ್ಯಕ್ಕೆ ಹೊಂದಾಣಿಕೆಯಾಗುವ ಅರ್ಹ ಸದಸ್ಯರು ಲಭ್ಯವಿಲ್ಲ.`,
    markAvailableBtn: "ಲಭ್ಯವೆಂದು ಗುರುತಿಸಿ",
    shortfallTitle: (allocated, required, shortQty) =>
      `ಸಾಮರ್ಥ್ಯದ ಕೊರತೆ: ${allocated}/${required} ಘಟಕಗಳನ್ನು ಹಂಚಲಾಗಿದೆ (${shortQty} ಘಟಕಗಳು ಕಡಿಮೆ)`,
    formulaCard: {
      title: "ವೆಚ್ಚ ಮತ್ತು ಪ್ರತಿ ವಸ್ತುವಿನ ಕೂಲಿ ಸೂತ್ರ ವಿವರಣೆ",
      subtitle: "ಒಟ್ಟು ಆರ್ಡರ್ ವೆಚ್ಚ, ಖರೀದಿದಾರರ ದರ ಮತ್ತು ಪ್ರತಿ ವಸ್ತುವಿನ ಕೂಲಿಯನ್ನು ಹೇಗೆ ಲೆಕ್ಕಹಾಕಲಾಗುತ್ತದೆ ಎಂಬುದನ್ನು ನಿಖರವಾಗಿ ನೋಡಿ.",
      step1Title: "1. ಉತ್ಪಾದನೆ ಮತ್ತು ಕಾರ್ಯಾಚರಣೆ ವೆಚ್ಚ",
      step1Line: ({ materials, labour, overhead, leaderFee, qcFee, totalCost }) =>
        `ಸಾಮಗ್ರಿಗಳು (₹${materials}) + ಸದಸ್ಯರ ಕೂಲಿ (₹${labour}) + ಇತರೆ ವೆಚ್ಚ (₹${overhead}) + ನಾಯಕಿ ಶುಲ್ಕ (₹${leaderFee}) + ಗುಣಮಟ್ಟ ಶುಲ್ಕ (₹${qcFee}) = ಒಟ್ಟು ವೆಚ್ಚ (₹${totalCost})`,
      step2Title: "2. ನ್ಯಾಯಯುತ ಖರೀದಿದಾರರ ದರ",
      step2Line: ({ totalCost, margin, quote, perUnit }) =>
        `ಒಟ್ಟು ವೆಚ್ಚ (₹${totalCost}) + ಗುಂಪಿನ ಲಾಭಾಂಶ (₹${margin}) = ಖರೀದಿದಾರರ ದರ (₹${quote}) (₹${perUnit}/ಘಟಕ)`,
      step3Title: "3. ಕಾರ್ಮಿಕರ ಪ್ರತಿ ವಸ್ತುವಿನ ಕೂಲಿ",
      step3Line: ({ labour, qty, pieceRate }) =>
        `ಸದಸ್ಯರ ಕೂಲಿ (₹${labour}) ÷ ಆರ್ಡರ್ ಪ್ರಮಾಣ (${qty}) = ₹${pieceRate}/ಘಟಕ`,
      step3Note:
        "ಕಾರ್ಮಿಕರ ಪ್ರತಿ ವಸ್ತುವಿನ ಕೂಲಿ ನ್ಯಾಯಯುತವಾಗಿ ಮತ್ತು ಪಾರದರ್ಶಕವಾಗಿರಲು ಕಾರ್ಯಾಚರಣೆ ಶುಲ್ಕಗಳನ್ನು ಪ್ರತ್ಯೇಕವಾಗಿ ಇರಿಸಲಾಗುತ್ತದೆ.",
    },
  },
};
