import type { RagCitation, RagQueryResponse } from "../types/api";

interface SeedPolicyChunk {
  doc_id: string;
  title: string;
  doc_type: "wage_notification" | "group_rules" | "buyer_spec" | "faq";
  section: string;
  keywords: string[];
  excerpt: string;
  answerEn: string;
  answerMr: string;
  answerHi: string;
  answerKn: string;
}

const POLICY_CHUNKS: SeedPolicyChunk[] = [
  {
    doc_id: "doc_wage_notification",
    title: "Official Minimum Wages Notification (MH-MWA-2026-GARMENT-Z2)",
    doc_type: "wage_notification",
    section: "Statutory Daily & Hourly Wage Floors",
    keywords: [
      "wage",
      "minimum",
      "floor",
      "salary",
      "labour",
      "420",
      "480",
      "540",
      "daily",
      "hourly",
      "underpricing",
      "वेतन",
      "किमान",
      "मजुरी",
      "न्यूनतम",
      "मजदूरी",
      "ವೇತನ",
      "ಕನಿಷ್ಠ",
      "ಕೂಲಿ",
      "ಸಂಬಳ",
    ],
    excerpt:
      "Unskilled: ₹420/day (₹52.50/hr); Semi-skilled: ₹480/day (₹60.00/hr); Skilled: ₹540/day (₹67.50/hr) based on an 8-hour workday (MH-MWA-2026-GARMENT-Z2).",
    answerEn:
      "Under MH-MWA-2026-GARMENT-Z2 (Zone II), the statutory daily wage floors (8-hour day) are ₹420.00/day for unskilled helpers, ₹480.00/day for semi-skilled workers, and ₹540.00/day for skilled tailors/cutters. UNNATI's Fair-Cost Calculator warns automatically if effective daily labour falls below these floors.",
    answerMr:
      "MH-MWA-2026-GARMENT-Z2 नुसार ८ तासांच्या दिवसासाठी किमान वेतन दर: अकुशल ₹४२०/दिन, अर्ध-कुशल ₹४८०/दिन आणि कुशल ₹५४०/दिन. मजुरी यापेक्षा कमी असल्यास फेअर-कॉस्ट कॅल्क्युलेटर चेतावणी देतो.",
    answerHi:
      "MH-MWA-2026-GARMENT-Z2 के अनुसार 8 घंटे के कार्यदिवस के लिए न्यूनतम दैनिक मजदूरी: अकुशल ₹420/दिन, अर्ध-कुशल ₹480/दिन और कुशल ₹540/दिन है। इससे कम मजदूरी होने पर फेयर-कॉस्ट कैलकुलेटर चेतावनी देता है।",
    answerKn:
      "MH-MWA-2026-GARMENT-Z2 (ವಲಯ II) ಪ್ರಕಾರ, 8 ಗಂಟೆಗಳ ಕೆಲಸದ ದಿನಕ್ಕೆ ಶಾಸನಬದ್ಧ ಕನಿಷ್ಠ ದೈನಂದಿನ ಕೂಲಿ ಮಿತಿಗಳು: ಅಕುಶಲ ಸಹಾಯಕರಿಗೆ ₹420.00/ದಿನ, ಅರೆ-ಕುಶಲ ಕಾರ್ಮಿಕರಿಗೆ ₹480.00/ದಿನ ಮತ್ತು ಕುಶಲ ಟೈಲರ್‌ಗಳು/ಕಟ್ಟರ್‌ಗಳಿಗೆ ₹540.00/ದಿನ. ಪರಿಣಾಮಕಾರಿ ದೈನಂದಿನ ಕೂಲಿಯು ಈ ಮಿತಿಗಿಂತ ಕಡಿಮೆಯಾದರೆ UNNATI ಯ ನ್ಯಾಯಯುತ-ವೆಚ್ಚ ಲೆಕ್ಕಾಚಾರಕವು ಸ್ವಯಂಚಾಲಿತವಾಗಿ ಎಚ್ಚರಿಸುತ್ತದೆ.",
  },
  {
    doc_id: "doc_group_rules",
    title: "Savitribai Mahila Bachat Gat — Group Governance & Payout Rules",
    doc_type: "group_rules",
    section: "Group Approval & Quorum Rules",
    keywords: [
      "quorum",
      "approval",
      "silence",
      "consent",
      "sms",
      "yes",
      "no",
      "vote",
      "majority",
      "who",
      "approves",
      "approve",
      "leader",
      "member",
      "मंजुरी",
      "कोरम",
      "होय",
      "नाही",
      "सहमति",
      "हां",
      "नहीं",
      "ಅನುಮೋದನೆ",
      "ಕೋರಮ್",
      "ಒಪ್ಪಿಗೆ",
      "ಹೌದು",
      "ಇಲ್ಲ",
      "ಮೌನ",
    ],
    excerpt:
      "Silence is never consent: A quote or payout passes only when strictly >50% of eligible members explicitly reply YES within the approval window. Non-replies and expired windows never auto-approve.",
    answerEn:
      "Silence is never consent. Orders and payouts are never auto-approved by AI: the Leader opens the proposal, and strictly >50% of eligible members must reply YES (or NO to object) via app or SMS within the approval window. Non-replies never count as yes.",
    answerMr:
      "मौन म्हणजे कधीही संमती नाही. ऑर्डर व पेमेंटसाठी प्रमुखाने प्रस्ताव मांडल्यानंतर पात्र सदस्यांपैकी ५०% पेक्षा जास्त सदस्यांनी अ‍ॅप किंवा SMS ('YES' / 'होय') द्वारे स्पष्ट संमती देणे आवश्यक आहे. उत्तर न दिल्यास प्रस्ताव मंजूर होत नाही.",
    answerHi:
      "चुप्पी को कभी सहमति नहीं माना जाता। ऑर्डर और भुगतान एआई द्वारा स्वतः स्वीकृत नहीं होते: प्रमुख प्रस्ताव खोलते हैं और पात्र सदस्यों में से 50% से अधिक को ऐप या SMS ('YES' / 'हां') से स्पष्ट स्वीकृति देनी होती है।",
    answerKn:
      "ಮೌನವು ಎಂದಿಗೂ ಒಪ್ಪಿಗೆಯಲ್ಲ. ಆರ್ಡರ್‌ಗಳು ಮತ್ತು ಪಾವತಿಗಳನ್ನು AI ಎಂದಿಗೂ ಸ್ವಯಂಚಾಲಿತವಾಗಿ ಅನುಮೋದಿಸುವುದಿಲ್ಲ: ನಾಯಕಿ ಪ್ರಸ್ತಾವನೆಯನ್ನು ತೆರೆಯುತ್ತಾರೆ ಮತ್ತು ಅನುಮೋದನೆ ಅವಧಿಯೊಳಗೆ ಅರ್ಹ ಸದಸ್ಯರಲ್ಲಿ ಕಟ್ಟುನಿಟ್ಟಾಗಿ >50% ಜನರು ಆ್ಯಪ್ ಅಥವಾ SMS ('YES' / 'ಹೌದು') ಮೂಲಕ ಒಪ್ಪಿಗೆ (ಅಥವಾ ಆಕ್ಷೇಪಿಸಲು 'NO') ನೀಡಲೇಬೇಕು. ಉತ್ತರಿಸದಿರುವುದನ್ನು ಎಂದಿಗೂ ಹೌದು ಎಂದು ಪರಿಗಣಿಸಲಾಗುವುದಿಲ್ಲ.",
  },
  {
    doc_id: "doc_group_rules",
    title: "Savitribai Mahila Bachat Gat — Group Governance & Payout Rules",
    doc_type: "group_rules",
    section: "Quality, Rework & Payout Calculation Rules",
    keywords: [
      "payout",
      "payouts",
      "rework",
      "rejected",
      "accepted",
      "deduction",
      "stepper",
      "buyer",
      "paid",
      "dispute",
      "disputes",
      "raise",
      "piece",
      "rate",
      "पेमेंट",
      "पैसे",
      "पुनर्काम",
      "तक्रार",
      "भुगतान",
      "विवाद",
      "गुणवत्ता",
      "ಪಾವತಿ",
      "ಹಣ",
      "ಮರುಕೆಲಸ",
      "ದೂರು",
      "ವಿವಾದ",
    ],
    excerpt:
      "Member piece-rate payouts are calculated strictly from Grade A accepted units. Payout release unlocks only after: Work done → Quality passed → Buyer paid → Group quorum approved.",
    answerEn:
      "Member payouts are calculated strictly from Grade A accepted units—rework or rejected items never count toward payout until repaired and re-approved. Final release unlocks across 4 stages (Work Done → Quality Passed → Buyer Paid → Group Approved), and members can raise a payout dispute anytime on the Payouts screen.",
    answerMr:
      "सदस्यांचा मोबदला फक्त तपासणीत मंजूर झालेल्या (Grade A) नगांवर मोजला जातो. पुनर्काम दुरुस्त होईपर्यंत पेमेंटमध्ये धरले जात नाही. पेमेंटसाठी ४ टप्पे पूर्ण लागतात (काम पूर्ण → गुणवत्ता पास → खरेदीदार पेमेंट → गट मंजुरी), आणि शंका असल्यास सदस्य मोबदला पानावर तक्रार नोंदवू शकतात.",
    answerHi:
      "सदस्यों का भुगतान केवल जांच में पास (Grade A) इकाइयों पर गिना जाता है। रीवर्क या अस्वीकृत इकाइयाँ सुधार व पुनः जांच के बाद ही गिनी जाती हैं। भुगतान 4 चरणों (काम पूरा → गुणवत्ता पास → खरीदार भुगतान → समूह स्वीकृति) से जारी होता है, और कोई भी सदस्य भुगतान पृष्ठ पर विवाद दर्ज कर सकता है।",
    answerKn:
      "ಸದಸ್ಯರ ಪಾವತಿಗಳನ್ನು ಕಟ್ಟುನಿಟ್ಟಾಗಿ Grade A ಅಂಗೀಕೃತ ಘಟಕಗಳಿಂದಲೇ ಲೆಕ್ಕಹಾಕಲಾಗುತ್ತದೆ—ಮರುಕೆಲಸ ಅಥವಾ ತಿರಸ್ಕೃತ ವಸ್ತುಗಳನ್ನು ದುರಸ್ತಿ ಮಾಡಿ ಮರು-ಅನುಮೋದಿಸುವವರೆಗೆ ಪಾವತಿಗೆ ಪರಿಗಣಿಸಲಾಗುವುದಿಲ್ಲ. ಅಂತಿಮ ಬಿಡುಗಡೆಯು 4 ಹಂತಗಳಲ್ಲಿ (ಕೆಲಸ ಪೂರ್ಣ → ಗುಣಮಟ್ಟ ಉತ್ತೀರ್ಣ → ಖರೀದಿದಾರ ಪಾವತಿ → ಗುಂಪು ಅನುಮೋದನೆ) ತೆರೆದುಕೊಳ್ಳುತ್ತದೆ, ಮತ್ತು ಸದಸ್ಯರು ಪಾವತಿಗಳ ಪರದೆಯಲ್ಲಿ ಯಾವಾಗ ಬೇಕಾದರೂ ಪಾವತಿ ವಿವಾದವನ್ನು ಎತ್ತಬಹುದು.",
  },
  {
    doc_id: "doc_group_rules",
    title: "Savitribai Mahila Bachat Gat — Group Governance & Payout Rules",
    doc_type: "group_rules",
    section: "Fair Work Allocation Weights, Capacity & Material Stock",
    keywords: [
      "allocation",
      "allocate",
      "fairness",
      "skill",
      "capacity",
      "material",
      "stock",
      "overload",
      "override",
      "audit",
      "40",
      "35",
      "25",
      "वाटप",
      "क्षमता",
      "कौशल्य",
      "बंटवारा",
      "ಹಂಚಿಕೆ",
      "ಸಾಮರ್ಥ್ಯ",
      "ಕೌಶಲ್ಯ",
      "ಸಾಮಗ್ರಿ",
      "ದಾಸ್ತಾನು",
    ],
    excerpt:
      "Default allocation weighting is 40% skill match, 35% available capacity, and 25% workload balance. No member can exceed remaining capacity, and material shortfalls trigger alerts.",
    answerEn:
      "UNNATI distributes work using a 40% skill match, 35% available capacity, and 25% workload-balance weighting. Members cannot be assigned past remaining capacity, material stock lots track purchased vs. consumed quantities for shortfalls, and every leader edit is audit-logged.",
    answerMr:
      "काम वाटपासाठी ४०% कौशल्य, ३५% उपलब्ध क्षमता आणि २५% समान भार हे प्रमाण वापरले जाते. क्षमतेपेक्षा जास्त काम दिले जात नाही, कच्च्या मालाचा साठा तपासला जातो आणि प्रमुखांचे सर्व बदल ऑडिट लॉगमध्ये नोंदवले जातात.",
    answerHi:
      "कार्य बंटवारे में 40% कौशल मिलान, 35% उपलब्ध क्षमता और 25% कार्यभार संतुलन का उपयोग होता है। शेष क्षमता से अधिक काम नहीं दिया जाता, कच्चे माल के स्टॉक की कमी पर अलर्ट मिलता है और हर बदलाव ऑडिट लॉग में दर्ज होता है।",
    answerKn:
      "UNNATI ಯು 40% ಕೌಶಲ್ಯ ಹೊಂದಾಣಿಕೆ, 35% ಲಭ್ಯವಿರುವ ಸಾಮರ್ಥ್ಯ ಮತ್ತು 25% ಕೆಲಸದ ಹೊರೆ ಸಮತೋಲನದ ತೂಕವನ್ನು ಬಳಸಿ ಕೆಲಸವನ್ನು ಹಂಚುತ್ತದೆ. ಸದಸ್ಯರಿಗೆ ಉಳಿದ ಸಾಮರ್ಥ್ಯವನ್ನು ಮೀರಿ ಕೆಲಸ ನೀಡಲಾಗುವುದಿಲ್ಲ, ಕೊರತೆಗಳಿಗಾಗಿ ಸಾಮಗ್ರಿ ದಾಸ್ತಾನು ಲಾಟ್‌ಗಳು ಖರೀದಿಸಿದ ಮತ್ತು ಬಳಸಿದ ಪ್ರಮಾಣಗಳನ್ನು ಟ್ರ್ಯಾಕ್ ಮಾಡುತ್ತವೆ, ಮತ್ತು ನಾಯಕಿಯ ಪ್ರತಿಯೊಂದು ತಿದ್ದುಪಡಿಯೂ ಆಡಿಟ್-ಲಾಗ್ ಆಗುತ್ತದೆ.",
  },
  {
    doc_id: "doc_group_rules",
    title: "Savitribai Mahila Bachat Gat — Group Governance & Payout Rules",
    doc_type: "group_rules",
    section: "SHG Roles & Buyer Milestone Portal",
    keywords: [
      "role",
      "roles",
      "leader",
      "member",
      "checker",
      "buyer",
      "portal",
      "milestone",
      "भूमिका",
      "प्रमुख",
      "सदस्य",
      "खरेदीदार",
      "निरीक्षक",
      "ಪಾತ್ರ",
      "ನಾಯಕಿ",
      "ಸದಸ್ಯೆ",
      "ಖರೀದಿದಾರ",
      "ತಪಾಸಕಿ",
    ],
    excerpt:
      "Three SHG roles share live data: Leader coordinates orders/costing/payouts, Member logs work and votes YES/NO, Checker inspects quality. Buyers confirm payment via /buyer/{orderId}.",
    answerEn:
      "UNNATI has 3 SHG roles: Leader (orders, fair costing, allocation, payout release), Member (voice/keypad work logs, payout breakdown, YES/NO votes & disputes), and Quality Checker (batch inspection & dispatch gate). Buyers get a read-only Milestone Portal (/buyer/{orderId}) to track progress and confirm payment.",
    answerMr:
      "उन्नतीमध्ये ३ भूमिका आहेत: प्रमुख (ऑर्डर, खर्च हिशोब, काम वाटप व पेमेंट), सदस्य (आवाज/कीपॅड काम नोंद, मोबदला व मत), आणि गुणवत्ता तपासणीस (तपासणी व पाठवण्याची तयारी). खरेदीदार /buyer/{orderId} पोर्टलवरून प्रगती पाहून पेमेंट पुष्टी करू शकतात.",
    answerHi:
      "उन्नति में 3 भूमिकाएं हैं: प्रमुख (ऑर्डर, लागत, बंटवारा व भुगतान), सदस्य (वॉइस/कीपैड कार्य लॉग, भुगतान व YES/NO वोट), और गुणवत्ता निरीक्षक (जांच व डिस्पैच गेट)। खरीदार /buyer/{orderId} पोर्टल से प्रगति देख सकते हैं और भुगतान की पुष्टि कर सकते हैं।",
    answerKn:
      "UNNATI ಯಲ್ಲಿ 3 SHG ಪಾತ್ರಗಳಿವೆ: ನಾಯಕಿ (ಆರ್ಡರ್‌ಗಳು, ನ್ಯಾಯಯುತ ವೆಚ್ಚ ಲೆಕ್ಕಾಚಾರ, ಹಂಚಿಕೆ, ಪಾವತಿ ಬಿಡುಗಡೆ), ಸದಸ್ಯೆ (ಧ್ವನಿ/ಕೀಪ್ಯಾಡ್ ಕೆಲಸದ ಲಾಗ್‌ಗಳು, ಪಾವತಿ ವಿವರ, YES/NO ಮತಗಳು ಮತ್ತು ವಿವಾದಗಳು), ಮತ್ತು ಗುಣಮಟ್ಟ ತಪಾಸಕಿ (ಬ್ಯಾಚ್ ತಪಾಸಣೆ ಮತ್ತು ರವಾನೆ ಗೇಟ್). ಖರೀದಿದಾರರು ಪ್ರಗತಿಯನ್ನು ಟ್ರ್ಯಾಕ್ ಮಾಡಲು ಮತ್ತು ಪಾವತಿಯನ್ನು ದೃಢೀಕರಿಸಲು ಓದಲು-ಮಾತ್ರ ಮೈಲಿಗಲ್ಲು ಪೋರ್ಟಲ್ (/buyer/{orderId}) ಪಡೆಯುತ್ತಾರೆ.",
  },
  {
    doc_id: "doc_unnati_platform_faq",
    title: "UNNATI Platform Workflow & Feature Guide",
    doc_type: "faq",
    section: "Quality Check, Grades (A / Rework / Rejected) & Checker Role",
    keywords: [
      "quality",
      "check",
      "inspection",
      "grade",
      "rework",
      "rejected",
      "accepted",
      "checker",
      "defect",
      "dispatch",
      "गुणवत्ता",
      "तपासणी",
      "जांच",
      "पुनर्काम",
      "रीवर्क",
      "ಗುಣಮಟ್ಟ",
      "ತಪಾಸಣೆ",
      "ಮರುಕೆಲಸ",
      "ಶ್ರೇಣಿ",
      "ರವಾನೆ",
    ],
    excerpt:
      "Quality Check verifies batches across 3 checkpoints (Before Production, During Production, Before Dispatch). Grade A accepted units count for payout; Rework must be repaired and re-checked; Rejected units are excluded.",
    answerEn:
      "Quality Check inspects finished batches against each order's checklist across three stages (Before Production, During Production, Before Dispatch). The Quality Checker grades items as Grade A accepted (counts toward piece-rate pay), Rework (must be repaired and re-inspected), or Rejected (excluded from payout).",
    answerMr:
      "गुणवत्ता तपासणीमध्ये तपासणीस ३ टप्प्यांत (निर्मितीपूर्वी, दरम्यान आणि पाठवण्यापूर्वी) वस्तू तपासतात: Grade A (मंजूर व मोबदल्यास पात्र), पुनर्काम (दुरुस्त करून पुन्हा तपासणी आवश्यक) आणि नाकारलेले नग (पेमेंटमध्ये मोजले जात नाहीत).",
    answerHi:
      "गुणवत्ता जांच में निरीक्षक 3 चरणों (उत्पादन से पहले, दौरान और डिस्पैच से पहले) में माल की जांच करते हैं: Grade A (स्वीकृत व भुगतान योग्य), रीवर्क (सुधार के बाद पुनः जांच जरूरी) और अस्वीकृत (भुगतान में शामिल नहीं)।",
    answerKn:
      "ಗುಣಮಟ್ಟ ತಪಾಸಣೆಯು ಪ್ರತಿ ಆರ್ಡರ್‌ನ ಪರಿಶೀಲನಾ ಪಟ್ಟಿಗೆ ಅನುಗುಣವಾಗಿ ಸಿದ್ಧ ಬ್ಯಾಚ್‌ಗಳನ್ನು ಮೂರು ಹಂತಗಳಲ್ಲಿ (ಉತ್ಪಾದನೆಗೆ ಮುನ್ನ, ಉತ್ಪಾದನೆಯ ಸಮಯದಲ್ಲಿ, ರವಾನೆಗೆ ಮುನ್ನ) ಪರಿಶೀಲಿಸುತ್ತದೆ. ಗುಣಮಟ್ಟ ತಪಾಸಕಿ ವಸ್ತುಗಳನ್ನು Grade A ಅಂಗೀಕೃತ (ಪ್ರತಿ ತುಂಡು ದರದ ಪಾವತಿಗೆ ಪರಿಗಣಿಸಲಾಗುತ್ತದೆ), ಮರುಕೆಲಸ (ದುರಸ್ತಿ ಮಾಡಿ ಮರು-ಪರಿಶೀಲಿಸಬೇಕು), ಅಥವಾ ತಿರಸ್ಕೃತ (ಪಾವತಿಯಿಂದ ಹೊರಗಿಡಲಾಗಿದೆ) ಎಂದು ಶ್ರೇಣೀಕರಿಸುತ್ತಾರೆ.",
  },
  {
    doc_id: "doc_buyer_spec_cotton_bags",
    title: "Buyer Specification — 100 Cotton Tote Garment Bags (Sahyadri Retail)",
    doc_type: "buyer_spec",
    section: "Quality Checkpoints & Packaging Standards",
    keywords: [
      "tote",
      "bag",
      "bags",
      "cotton",
      "canvas",
      "gsm",
      "240",
      "spi",
      "stitch",
      "overlock",
      "strap",
      "packaging",
      "spec",
      "पिशवी",
      "टाके",
      "सिलाई",
      "ಚೀಲ",
      "ಹೊಲಿಗೆ",
      "ಹತ್ತಿ",
      "ಬಟ್ಟೆ",
      "ಪ್ಯಾಕಿಂಗ್",
    ],
    excerpt:
      "240 GSM organic cotton canvas, 10+ SPI stitching, overlocked raw edges, 5 kg strap pull test on 1/20 bags, steam-pressed, bundled in 10s with kraft wrap and batch tag.",
    answerEn:
      "The cotton tote buyer specification requires 240 GSM organic cotton canvas, 38×42×10 cm dimensions, minimum 10 stitches per inch (SPI) with 3-ply thread, overlocked inner seams, a 5 kg strap pull test (1 sample per 20 bags), and bundles of 10 in kraft paper wraps with batch tags.",
    answerMr:
      "कापडी पिशव्यांच्या खरेदीदार निकषांनुसार २४० GSM सेंद्रिय कापड, किमान १० टाके प्रति इंच (SPI), ओव्हरलॉक शिलाई, ५ किलो पट्ट्याची ताण तपासणी आणि १० च्या गठ्ठ्यांत क्राफ्ट पेपर पॅकिंग आवश्यक आहे.",
    answerHi:
      "कपड़े के थैलों के खरीदार मानकों में 240 GSM ऑर्गेनिक कॉटन कैनवास, न्यूनतम 10 टांके प्रति इंच (SPI), ओवरलॉक सिलाई, 5 किलो स्ट्रैप पुल टेस्ट और 10-10 के बंडल में क्राफ्ट पेपर पैकिंग शामिल है।",
    answerKn:
      "ಹತ್ತಿ ಟೋಟ್ ಬ್ಯಾಗ್ ಖರೀದಿದಾರರ ಮಾನದಂಡಗಳಿಗೆ 240 GSM ಸಾವಯವ ಹತ್ತಿ ಕ್ಯಾನ್ವಾಸ್, 38×42×10 ಸೆಂ.ಮೀ ಅಳತೆಗಳು, 3-ಪ್ಲೈ ದಾರದೊಂದಿಗೆ ಪ್ರತಿ ಇಂಚಿಗೆ ಕನಿಷ್ಠ 10 ಹೊಲಿಗೆಗಳು (SPI), ಓವರ್‌ಲಾಕ್ ಮಾಡಿದ ಒಳ ಹೊಲಿಗೆಗಳು, 5 kg ಪಟ್ಟಿ ಎಳೆತ ಪರೀಕ್ಷೆ (20 ಚೀಲಗಳಿಗೆ 1 ಮಾದರಿ), ಮತ್ತು ಬ್ಯಾಚ್ ಟ್ಯಾಗ್‌ಗಳೊಂದಿಗೆ ಕ್ರಾಫ್ಟ್ ಪೇಪರ್ ಸುತ್ತುವಿಕೆಯಲ್ಲಿ 10 ರ ಕಟ್ಟುಗಳು ಅಗತ್ಯವಿದೆ.",
  },
  {
    doc_id: "doc_faq_mr_hi",
    title: "UNNATI Marathi & Hindi How-To FAQ (बचत गट मार्गदर्शक)",
    doc_type: "faq",
    section: "Offline Queue, Voice Intake & Pricing Markup vs Margin",
    keywords: [
      "offline",
      "queue",
      "sync",
      "duplicate",
      "idempotency",
      "voice",
      "keypad",
      "log",
      "logging",
      "markup",
      "margin",
      "costing",
      "price",
      "ऑफलाइन",
      "आवाज",
      "सिंक",
      "खर्च",
      "कीमत",
      "ಆಫ್‌ಲೈನ್",
      "ಧ್ವನಿ",
      "ಸಿಂಕ್",
      "ವೆಚ್ಚ",
      "ಬೆಲೆ",
      "ಕೀಪ್ಯಾಡ್",
    ],
    excerpt:
      "Offline entries show 'Saved offline' and sync once per idempotency key when back online. Costing separates Markup (% on cost) from Margin (% of selling price) and flags below-cost buyer offers.",
    answerEn:
      "Members can log work via Voice or 1-tap Keypad; entries made without internet stay queued locally ('Saved offline') with an idempotency key and sync once automatically when online. In Costing, Markup adds % on cost, while Margin measures profit % of selling price and warns on below-cost offers.",
    answerMr:
      "सदस्य आवाज किंवा १-टॅप कीपॅडने कामाची नोंद करू शकतात; इंटरनेट नसताना केलेली नोंद 'Saved offline' म्हणून फोनमध्ये जतन होते आणि नेटवर्क आल्यावर दुहेरी न होता एकदाच सिंक होते. खर्च हिशोबात मार्कअप व मार्जिन वेगळे दाखवले जातात.",
    answerHi:
      "सदस्य आवाज़ या 1-टैप कीपैड से काम दर्ज कर सकते हैं; बिना इंटरनेट दर्ज डेटा 'Saved offline' के रूप में सेव रहता है और नेटवर्क आने पर बिना दोहराव के एक बार सिंक होता है। लागत कैलकुलेटर में मार्कअप और मार्जिन अलग-अलग दिखते हैं।",
    answerKn:
      "ಸದಸ್ಯರು ಧ್ವನಿ ಅಥವಾ 1-ಟ್ಯಾಪ್ ಕೀಪ್ಯಾಡ್ ಮೂಲಕ ಕೆಲಸವನ್ನು ದಾಖಲಿಸಬಹುದು; ಇಂಟರ್ನೆಟ್ ಇಲ್ಲದೆ ಮಾಡಿದ ನಮೂದುಗಳು ಐಡೆಂಪೋಟೆನ್ಸಿ ಕೀಯೊಂದಿಗೆ ಸ್ಥಳೀಯವಾಗಿ ('Saved offline') ಕ್ಯೂನಲ್ಲಿ ಉಳಿಯುತ್ತವೆ ಮತ್ತು ಆನ್‌ಲೈನ್‌ಗೆ ಬಂದಾಗ ದ್ವಿಗುಣಗೊಳ್ಳದೆ ಒಮ್ಮೆ ಸ್ವಯಂಚಾಲಿತವಾಗಿ ಸಿಂಕ್ ಆಗುತ್ತವೆ. ವೆಚ್ಚ ಲೆಕ್ಕಾಚಾರದಲ್ಲಿ, ಮಾರ್ಕಪ್ ವೆಚ್ಚದ ಮೇಲೆ % ಸೇರಿಸಿದರೆ, ಮಾರ್ಜಿನ್ ಮಾರಾಟ ಬೆಲೆಯ ಲಾಭದ % ಅನ್ನು ಅಳೆಯುತ್ತದೆ ಮತ್ತು ವೆಚ್ಚಕ್ಕಿಂತ ಕಡಿಮೆ ಇರುವ ಪ್ರಸ್ತಾಪಗಳ ಬಗ್ಗೆ ಎಚ್ಚರಿಸುತ್ತದೆ.",
  },
];

const MOCK_STOPWORDS = new Set([
  "a",
  "an",
  "and",
  "are",
  "as",
  "at",
  "be",
  "by",
  "can",
  "do",
  "does",
  "explain",
  "for",
  "from",
  "how",
  "in",
  "is",
  "it",
  "me",
  "of",
  "on",
  "or",
  "please",
  "tell",
  "the",
  "this",
  "to",
  "unnati",
  "was",
  "what",
  "whats",
  "when",
  "where",
  "which",
  "who",
  "why",
  "with",
  "work",
  "works",
  "काय",
  "कसे",
  "कशी",
  "कोण",
  "आहे",
  "आहेत",
  "मध्ये",
  "क्या",
  "कैसे",
  "कौन",
  "है",
  "हैं",
  "में",
  "का",
  "की",
  "के",
  "ಏನು",
  "ಹೇಗೆ",
  "ಯಾರು",
  "ಯಾವ",
  "ಯಾವುದು",
  "ಇದೆ",
  "ಇವೆ",
  "ಅಲ್ಲಿ",
  "ಮತ್ತು",
  "ಅಥವಾ",
  "ಬಗ್ಗೆ",
  "ತಿಳಿಸಿ",
  "ದಯವಿಟ್ಟು",
  "ಎಷ್ಟು",
]);

function scoreMockChunks(
  q: string,
  tokens: string[],
  candidates: SeedPolicyChunk[],
  topK: number
) {
  return candidates
    .map((chunk) => {
      let hits = 0;
      for (const kw of chunk.keywords) {
        const kwLower = kw.toLowerCase();
        if (q.includes(kwLower)) {
          hits += 2;
        } else if (
          tokens.some(
            (tok) =>
              tok.length >= 3 &&
              (kwLower.includes(tok) || tok.includes(kwLower))
          )
        ) {
          hits += 1;
        }
      }
      const textLower = `${chunk.title} ${chunk.section} ${chunk.excerpt}`.toLowerCase();
      for (const tok of tokens) {
        if (textLower.includes(tok)) hits += 0.5;
      }
      const score = Math.min(0.98, hits > 0 ? 0.35 + hits * 0.09 : 0);
      return { chunk, score, hits };
    })
    .filter((entry) => entry.hits > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);
}

const CUSTOM_RAG_STORAGE_KEY = "unnati_custom_rag_docs_v1";
let memoryCustomChunks: SeedPolicyChunk[] = [];

function readCustomMockChunks(): SeedPolicyChunk[] {
  if (typeof window === "undefined") {
    return [...memoryCustomChunks];
  }
  try {
    const raw = window.localStorage.getItem(CUSTOM_RAG_STORAGE_KEY);
    if (!raw) return [...memoryCustomChunks];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SeedPolicyChunk[]) : [];
  } catch {
    return [...memoryCustomChunks];
  }
}

export function clearMockCustomRagDocs(): void {
  memoryCustomChunks = [];
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(CUSTOM_RAG_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }
}

export function ingestMockRagDocument(input: {
  docId?: string;
  title: string;
  docType: string;
  language?: "en" | "mr" | "hi" | "kn";
  content: string;
}): {
  docId: string;
  title: string;
  docType: string;
  chunksCreated: number;
  totalDocuments: number;
} {
  const cleanTitle = input.title.trim() || "Uploaded SHG Policy";
  const cleanContent = input.content.trim();
  const docId = input.docId || `mock-doc-${Date.now()}`;
  const tokens = cleanContent
    .toLowerCase()
    .split(/[\s,?.!।:;()]+/)
    .filter((t) => t.length >= 3 && !MOCK_STOPWORDS.has(t));
  const chunk: SeedPolicyChunk = {
    doc_id: docId,
    title: cleanTitle,
    doc_type: (input.docType || "buyer_spec") as SeedPolicyChunk["doc_type"],
    section: "Uploaded Policy",
    keywords: Array.from(new Set([...cleanTitle.toLowerCase().split(/\s+/), ...tokens])).slice(0, 32),
    excerpt: cleanContent.slice(0, 320),
    answerEn: cleanContent.slice(0, 420),
    answerMr: cleanContent.slice(0, 420),
    answerHi: cleanContent.slice(0, 420),
    answerKn: cleanContent.slice(0, 420),
  };
  const existing = readCustomMockChunks().filter((c) => c.doc_id !== docId);
  const next = [chunk, ...existing];
  memoryCustomChunks = next;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(CUSTOM_RAG_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }
  return {
    docId,
    title: cleanTitle,
    docType: chunk.doc_type,
    chunksCreated: 1,
    totalDocuments: POLICY_CHUNKS.length + next.length,
  };
}

export function listMockRagDocuments(): Array<{
  docId: string;
  title: string;
  docType: string;
  language: string;
  source: "seeded" | "uploaded";
}> {
  const custom = readCustomMockChunks().map((c) => ({
    docId: c.doc_id,
    title: c.title,
    docType: c.doc_type,
    language: "en",
    source: "uploaded" as const,
  }));
  const seen = new Set<string>(custom.map((d) => d.docId));
  const seeded = POLICY_CHUNKS.filter((c) => {
    if (seen.has(c.doc_id)) return false;
    seen.add(c.doc_id);
    return true;
  }).map((c) => ({
    docId: c.doc_id,
    title: c.title,
    docType: c.doc_type,
    language: "en",
    source: "seeded" as const,
  }));
  return [...custom, ...seeded];
}

export function queryMockRag(params: {
  query: string;
  topK?: number;
  docType?: string;
  language?: "en" | "mr" | "hi" | "kn";
}): RagQueryResponse {
  const q = params.query.trim().toLowerCase();
  const topK = Math.max(1, Math.min(5, params.topK ?? 3));
  const lang = params.language ?? "en";

  if (!q) {
    return {
      query: params.query,
      found: false,
      answer:
        lang === "mr"
          ? "कृपया किमान वेतन, गुणवत्ता नियम किंवा काम वाटपाबद्दल प्रश्न विचारा."
          : lang === "hi"
          ? "कृपया न्यूनतम मजदूरी, गुणवत्ता नियम या कार्य बंटवारे के बारे में प्रश्न पूछें।"
          : lang === "kn"
          ? "ದಯವಿಟ್ಟು ಕನಿಷ್ಠ ಕೂಲಿ ಮಿತಿಗಳು, ಗುಣಮಟ್ಟ ನಿಯಮಗಳು, ವೆಚ್ಚ ಲೆಕ್ಕಾಚಾರ ಅಥವಾ ಗುಂಪಿನ ಅನುಮೋದನೆಗಳ ಕುರಿತು ಪ್ರಶ್ನೆಯನ್ನು ಕೇಳಿ."
          : "Please ask a question about minimum wage floors, quality rules, costing, or group approvals.",
      citations: [],
      matches: [],
    };
  }

  const allChunks = [...readCustomMockChunks(), ...POLICY_CHUNKS];
  const tokens = q
    .split(/[\s,?.!।:;()]+/)
    .filter((t) => t.length >= 2 && !MOCK_STOPWORDS.has(t));
  const filteredCandidates = allChunks.filter(
    (c) => !params.docType || params.docType === "all" || c.doc_type === params.docType
  );

  let scored = scoreMockChunks(q, tokens, filteredCandidates, topK);
  if (scored.length === 0 && params.docType && params.docType !== "all") {
    scored = scoreMockChunks(q, tokens, allChunks, topK);
  }

  if (scored.length === 0) {
    return {
      query: params.query,
      found: false,
      answer:
        lang === "mr"
          ? "उपलब्ध SHG दस्तऐवजांमध्ये या प्रश्नाचे थेट उत्तर सापडले नाही. कृपया किमान वेतन (₹४८०/दिन), कोरम नियम, गुणवत्ता निकष किंवा ऑफलाइन सिंकबद्दल विचारा."
          : lang === "hi"
          ? "उपलब्ध SHG दस्तावेज़ों में इस प्रश्न का सीधा उत्तर नहीं मिला। कृपया न्यूनतम मजदूरी (₹480/दिन), कोरम नियम, गुणवत्ता मानक या ऑफ़लाइन सिंक के बारे में पूछें।"
          : lang === "kn"
          ? "ಆ ಪ್ರಶ್ನೆಗೆ SHG ನೀತಿ ದಾಖಲೆಗಳಲ್ಲಿ ನೇರವಾದ ಉತ್ತರ ಸಿಗಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಕನಿಷ್ಠ ಕೂಲಿ ಮಿತಿಗಳು (MH-MWA-2026), ಗುಂಪಿನ ಕೋರಮ್ ನಿಯಮಗಳು, ಗುಣಮಟ್ಟ ತಪಾಸಣಾ ಹಂತಗಳು ಅಥವಾ ವೆಚ್ಚ ಲೆಕ್ಕಾಚಾರದ ಬಗ್ಗೆ ಕೇಳಲು ಪ್ರಯತ್ನಿಸಿ."
          : "I couldn't find a grounded answer in the SHG policy documents for that question. Try asking about minimum wage floors (MH-MWA-2026), group quorum rules, quality checkpoints, or costing.",
      citations: [],
      matches: [],
    };
  }

  const best = scored[0].chunk;
  const answer =
    lang === "mr"
      ? best.answerMr
      : lang === "hi"
      ? best.answerHi
      : lang === "kn"
      ? best.answerKn
      : best.answerEn;

  const citations: RagCitation[] = scored.map((entry) => ({
    doc_id: entry.chunk.doc_id,
    title: entry.chunk.title,
    doc_type: entry.chunk.doc_type,
    section: entry.chunk.section,
    score: Number(entry.score.toFixed(2)),
    excerpt: entry.chunk.excerpt,
  }));

  const matches = citations.map((c) => ({
    source: c.title,
    docId: c.doc_id,
    section: c.section,
    score: c.score,
    snippet: c.excerpt,
  }));

  return {
    query: params.query,
    found: true,
    answer,
    citations,
    matches,
  };
}
