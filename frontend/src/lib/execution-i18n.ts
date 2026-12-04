import type { Locale } from "@/lib/i18n";

export interface ExecutionCopy {
  common: {
    selectOrder: string;
    refresh: string;
    loading: string;
    noOrders: string;
    units: string;
    hours: string;
    notes: string;
    saveOfflineNote: string;
  };
  workLog: {
    title: string;
    subtitle: string;
    formTitle: string;
    memberLabel: string;
    taskLabel: string;
    unitsLabel: string;
    hoursLabel: string;
    notesLabel: string;
    notesPlaceholder: string;
    submitBtn: string;
    submittingBtn: string;
    progressTitle: string;
    loggedLabel: string;
    targetLabel: string;
    pendingLabel: string;
    recentTitle: string;
    emptyLogs: string;
    recordedSuccess: string;
    queuedOffline: string;
    validationError: string;
  };
  quality: {
    title: string;
    subtitle: string;
    checklistTitle: string;
    checklistHelp: string;
    formTitle: string;
    inspectorLabel: string;
    acceptedLabel: string;
    reworkLabel: string;
    rejectedLabel: string;
    notesLabel: string;
    notesPlaceholder: string;
    submitBtn: string;
    submittingBtn: string;
    historyTitle: string;
    emptyHistory: string;
    passedBadge: string;
    reworkBadge: string;
    requiredTag: string;
    optionalTag: string;
    dispatchReady: string;
    dispatchBlocked: string;
    recordedSuccess: string;
    queuedOffline: string;
    validationError: string;
  };
  approvals: {
    title: string;
    subtitle: string;
    ruleBannerTitle: string;
    ruleBannerBody: string;
    selectProposal: string;
    quorumProgress: string;
    approveBtn: string;
    rejectBtn: string;
    smsTitle: string;
    smsSubtitle: string;
    memberLabel: string;
    smsInputLabel: string;
    smsHelp: string;
    smsSendBtn: string;
    repliesTitle: string;
    emptyReplies: string;
    approvedTag: string;
    rejectedTag: string;
    invalidTag: string;
    noConsentNote: string;
  };
  evidence: {
    title: string;
    subtitle: string;
    formTitle: string;
    titleLabel: string;
    titlePlaceholder: string;
    categoryLabel: string;
    categories: {
      all: string;
      production: string;
      quality: string;
      packaging: string;
      dispatch: string;
    };
    capturedByLabel: string;
    photoLabel: string;
    photoHelp: string;
    notesLabel: string;
    notesPlaceholder: string;
    submitBtn: string;
    submittingBtn: string;
    galleryTitle: string;
    emptyGallery: string;
    uploadedSuccess: string;
    queuedOffline: string;
    validationError: string;
  };
}

export const EXECUTION_COPY: Record<Locale, ExecutionCopy> = {
  en: {
    common: {
      selectOrder: "Select Order",
      refresh: "Refresh",
      loading: "Loading order details…",
      noOrders: "No orders available yet.",
      units: "units",
      hours: "hrs",
      notes: "Notes",
      saveOfflineNote: "Saved offline in your browser — it will sync when back online.",
    },
    workLog: {
      title: "Daily Work Log",
      subtitle:
        "Record daily production output in each order’s own units. Works offline with automatic sync.",
      formTitle: "Log Completed Work",
      memberLabel: "Group Member",
      taskLabel: "Task / Activity",
      unitsLabel: "Units Completed",
      hoursLabel: "Hours Worked",
      notesLabel: "Batch Notes (optional)",
      notesPlaceholder: "e.g. Packed 25 jars with batch sticker",
      submitBtn: "Save Work Log",
      submittingBtn: "Saving…",
      progressTitle: "Order Progress Snapshot",
      loggedLabel: "Logged so far",
      targetLabel: "Ordered target",
      pendingLabel: "Remaining to log",
      recentTitle: "Recent Work Entries",
      emptyLogs: "No work entries logged for this order yet.",
      recordedSuccess: "Work entry saved and order progress updated.",
      queuedOffline: "Work entry saved offline and queued for sync.",
      validationError: "Please enter a valid positive number of units and hours.",
    },
    quality: {
      title: "Quality Inspection",
      subtitle:
        "Verify each order’s own quality checklist and record accepted, rework, or rejected units.",
      checklistTitle: "Order Quality Checklist",
      checklistHelp: "Every required check must pass before the order is marked dispatch-ready.",
      formTitle: "Record Batch Inspection",
      inspectorLabel: "Quality Checker Name",
      acceptedLabel: "Accepted Units",
      reworkLabel: "Needs Rework Units",
      rejectedLabel: "Rejected Units",
      notesLabel: "Inspection Notes",
      notesPlaceholder: "Mention any label, stitching, or seal observations",
      submitBtn: "Submit Inspection",
      submittingBtn: "Submitting…",
      historyTitle: "Inspection History",
      emptyHistory: "No inspections recorded for this order yet.",
      passedBadge: "Quality Passed",
      reworkBadge: "Rework / Pending",
      requiredTag: "Required",
      optionalTag: "Optional",
      dispatchReady: "Dispatch-ready: required checks and accepted units complete.",
      dispatchBlocked: "Dispatch blocked until all required checks pass and rework is resolved.",
      recordedSuccess: "Inspection saved and readiness status updated.",
      queuedOffline: "Inspection saved offline and queued for sync.",
      validationError: "Enter non-negative counts with at least 1 inspected unit.",
    },
    approvals: {
      title: "Group Quorum & Approvals",
      subtitle:
        "Track transparent group sign-offs across app, voice, and SMS. Silence never counts as consent.",
      ruleBannerTitle: "Silence Is Never Consent",
      ruleBannerBody:
        "Non-replies, unrecognized messages, and expired windows never auto-approve quotes or payouts. Only explicit member votes count toward quorum.",
      selectProposal: "Select Proposal to Review",
      quorumProgress: "Quorum Progress",
      approveBtn: "Record Group Approval",
      rejectBtn: "Request Changes",
      smsTitle: "Record / Test SMS Member Reply",
      smsSubtitle:
        "Members without smartphones can reply via SMS (e.g. YES, HOY, HAAN, NO, NAHI).",
      memberLabel: "Member Name",
      smsInputLabel: "SMS Reply Text",
      smsHelp: "Try: YES, HOY, हां, NO, or an unclear reply like MAYBE (marked invalid).",
      smsSendBtn: "Parse & Record SMS Reply",
      repliesTitle: "Member Response Ledger",
      emptyReplies: "No member replies recorded for this proposal yet.",
      approvedTag: "Approved",
      rejectedTag: "Rejected",
      invalidTag: "Invalid / Ignored",
      noConsentNote: "Unclear replies never count as approval.",
    },
    evidence: {
      title: "Proofs & Dispatch Evidence",
      subtitle:
        "Store compressed batch photos, packaging proofs, and dispatch receipts tied to each order.",
      formTitle: "Upload Photo Proof",
      titleLabel: "Proof Title",
      titlePlaceholder: "e.g. Packed cartons with batch label",
      categoryLabel: "Proof Stage",
      categories: {
        all: "All Proofs",
        production: "Production Batch",
        quality: "Quality Check",
        packaging: "Packaging",
        dispatch: "Dispatch Receipt",
      },
      capturedByLabel: "Captured By",
      photoLabel: "Batch / Packaging Photo",
      photoHelp: "Images are automatically resized in your browser to save rural mobile data.",
      notesLabel: "Notes (optional)",
      notesPlaceholder: "Batch count, carton number, or dispatch vehicle note",
      submitBtn: "Save Proof",
      submittingBtn: "Saving…",
      galleryTitle: "Recorded Proofs",
      emptyGallery: "No photo proofs uploaded for this selection yet.",
      uploadedSuccess: "Proof saved to order record.",
      queuedOffline: "Proof saved offline and queued for sync.",
      validationError: "Please enter a proof title and who captured it.",
    },
  },
  mr: {
    common: {
      selectOrder: "ऑर्डर निवडा",
      refresh: "रिफ्रेश",
      loading: "ऑर्डर माहिती लोड होत आहे…",
      noOrders: "अजून ऑर्डर्स उपलब्ध नाहीत.",
      units: "नग",
      hours: "तास",
      notes: "टीप",
      saveOfflineNote: "ब्राउझरमध्ये ऑफलाइन जतन केले — इंटरनेट आल्यावर सिंक होईल.",
    },
    workLog: {
      title: "रोजची कामाची नोंद",
      subtitle:
        "प्रत्येक ऑर्डरच्या एककामध्ये आजचे काम नोंदवा. ऑफलाइन मोडमध्येही काम करते.",
      formTitle: "पूर्ण झालेले काम नोंदवा",
      memberLabel: "गट सदस्य",
      taskLabel: "काम / टप्पा",
      unitsLabel: "पूर्ण झालेले नग",
      hoursLabel: "कामाचे तास",
      notesLabel: "बॅच टीप (ऐच्छिक)",
      notesPlaceholder: "उदा. २५ बरण्यांना बॅच स्टिकर लावले",
      submitBtn: "कामाची नोंद जतन करा",
      submittingBtn: "जतन करत आहे…",
      progressTitle: "ऑर्डर प्रगती",
      loggedLabel: "आतापर्यंत नोंदलेले",
      targetLabel: "एकूण ऑर्डर",
      pendingLabel: "नोंदणे बाकी",
      recentTitle: "अलीकडील कामाच्या नोंदी",
      emptyLogs: "या ऑर्डरसाठी अजून नोंदी नाहीत.",
      recordedSuccess: "कामाची नोंद जतन झाली आणि ऑर्डर प्रगती अद्ययावत झाली.",
      queuedOffline: "ऑफलाइन जतन केले — सिंक रांगेत जोडले.",
      validationError: "कृपया योग्य सकारात्मक नग आणि तास भरा.",
    },
    quality: {
      title: "गुणवत्ता तपासणी",
      subtitle:
        "प्रत्येक ऑर्डरच्या तपासणी यादीनुसार मंजूर, पुनर्काम आणि नाकारलेले नग नोंदवा.",
      checklistTitle: "ऑर्डर गुणवत्ता यादी",
      checklistHelp: "ऑर्डर पाठवण्यासाठी सर्व आवश्यक तपासण्या पूर्ण होणे गरजेचे आहे.",
      formTitle: "बॅच तपासणी नोंदवा",
      inspectorLabel: "तपासणीस नाव",
      acceptedLabel: "मंजूर नग",
      reworkLabel: "पुनर्कामाचे नग",
      rejectedLabel: "नाकारलेले नग",
      notesLabel: "तपासणी टीप",
      notesPlaceholder: "लेबल, शिलाई किंवा सीलबद्दल टीप लिहा",
      submitBtn: "तपासणी जतन करा",
      submittingBtn: "जतन करत आहे…",
      historyTitle: "तपासणी इतिहास",
      emptyHistory: "या ऑर्डरसाठी अजून तपासणी नोंद नाही.",
      passedBadge: "गुणवत्ता मंजूर",
      reworkBadge: "पुनर्काम / प्रलंबित",
      requiredTag: "आवश्यक",
      optionalTag: "ऐच्छिक",
      dispatchReady: "पाठवण्यासाठी तयार: आवश्यक तपासण्या पूर्ण झाल्या आहेत.",
      dispatchBlocked: "सर्व आवश्यक तपासण्या व पुनर्काम पूर्ण होईपर्यंत पाठवणे थांबवले आहे.",
      recordedSuccess: "तपासणी नोंदवली गेली आणि स्थिती अद्ययावत झाली.",
      queuedOffline: "तपासणी ऑफलाइन जतन केली — सिंक रांगेत जोडली.",
      validationError: "किमान १ तपासलेला नग व योग्य संख्या भरा.",
    },
    approvals: {
      title: "गट मंजुरी व कोरम",
      subtitle:
        "अ‍ॅप, आवाज आणि SMS द्वारे स्पष्ट गट संमती पहा. मौन म्हणजे संमती नाही.",
      ruleBannerTitle: "मौन म्हणजे कधीही संमती नाही",
      ruleBannerBody:
        "उत्तर न देणे, अस्पष्ट संदेश किंवा मुदत संपलेला प्रस्ताव आपोआप मंजूर होत नाही. फक्त स्पष्ट मतेच मोजली जातात.",
      selectProposal: "तपासण्यासाठी प्रस्ताव निवडा",
      quorumProgress: "कोरम प्रगती",
      approveBtn: "गटाची मंजुरी नोंदवा",
      rejectBtn: "बदल सुचवा",
      smsTitle: "SMS उत्तर नोंदवा / तपासा",
      smsSubtitle:
        "स्मार्टफोन नसलेल्या सदस्यांचे SMS उत्तर तपासा (उदा. YES, HOY, होय, NO, नाही).",
      memberLabel: "सदस्य नाव",
      smsInputLabel: "SMS संदेश मजकूर",
      smsHelp: "उदा. YES, HOY, होय, NO किंवा MAYBE (अस्पष्ट उत्तर अवैध ठरते).",
      smsSendBtn: "SMS उत्तर तपासा व नोंदवा",
      repliesTitle: "सदस्यांच्या उत्तरांची यादी",
      emptyReplies: "या प्रस्तावावर अजून कोणतेही उत्तर नाही.",
      approvedTag: "मंजूर",
      rejectedTag: "नाकारले",
      invalidTag: "अवैध / दुर्लक्षित",
      noConsentNote: "अस्पष्ट उत्तर संमती म्हणून मोजले जात नाही.",
    },
    evidence: {
      title: "फोटो पुरावे आणि डिस्पॅच पावती",
      subtitle:
        "प्रत्येक ऑर्डरचे कॉम्प्रेस्ड फोटो, पॅकिंग पुरावे आणि डिस्पॅच पावत्या जतन करा.",
      formTitle: "फोटो पुरावा जोडा",
      titleLabel: "पुराव्याचे शीर्षक",
      titlePlaceholder: "उदा. बॅच लेबलसह पॅक केलेले बॉक्स",
      categoryLabel: "पुराव्याचा टप्पा",
      categories: {
        all: "सर्व पुरावे",
        production: "उत्पादन बॅच",
        quality: "गुणवत्ता तपासणी",
        packaging: "पॅकिंग",
        dispatch: "डिस्पॅच पावती",
      },
      capturedByLabel: "फोटो कोणी काढला",
      photoLabel: "बॅच / पॅकिंग फोटो",
      photoHelp: "मोबाईल डेटा वाचवण्यासाठी फोटो ब्राउझरमध्ये लहान केला जातो.",
      notesLabel: "टीप (ऐच्छिक)",
      notesPlaceholder: "बॉक्स संख्या किंवा वाहन तपशील",
      submitBtn: "पुरावा जतन करा",
      submittingBtn: "जतन करत आहे…",
      galleryTitle: "जतन केलेले पुरावे",
      emptyGallery: "या निवडीसाठी अजून फोटो पुरावे नाहीत.",
      uploadedSuccess: "फोटो पुरावा ऑर्डरमध्ये जोडला गेला.",
      queuedOffline: "पुरावा ऑफलाइन जतन केला — सिंक रांगेत जोडला.",
      validationError: "कृपया शीर्षक आणि काढणाऱ्याचे नाव भरा.",
    },
  },
  hi: {
    common: {
      selectOrder: "ऑर्डर चुनें",
      refresh: "रिफ्रेश",
      loading: "ऑर्डर विवरण लोड हो रहा है…",
      noOrders: "अभी कोई ऑर्डर उपलब्ध नहीं है।",
      units: "इकाइयाँ",
      hours: "घंटे",
      notes: "टिप्पणी",
      saveOfflineNote: "ब्राउज़र में ऑफ़लाइन सहेजा गया — इंटरनेट आने पर सिंक होगा।",
    },
    workLog: {
      title: "दैनिक कार्य लॉग",
      subtitle:
        "प्रत्येक ऑर्डर की इकाई में आज का काम दर्ज करें। ऑफ़लाइन भी काम करता है।",
      formTitle: "पूरा हुआ काम दर्ज करें",
      memberLabel: "समूह सदस्य",
      taskLabel: "कार्य / गतिविधि",
      unitsLabel: "पूरी हुई इकाइयाँ",
      hoursLabel: "काम के घंटे",
      notesLabel: "बैच टिप्पणी (वैकल्पिक)",
      notesPlaceholder: "जैसे 25 जार पर बैच स्टिकर लगाया",
      submitBtn: "कार्य लॉग सहेजें",
      submittingBtn: "सहेजा जा रहा है…",
      progressTitle: "ऑर्डर प्रगति",
      loggedLabel: "अब तक दर्ज",
      targetLabel: "कुल लक्ष्य",
      pendingLabel: "दर्ज करना बाकी",
      recentTitle: "हाल के कार्य लॉग",
      emptyLogs: "इस ऑर्डर के लिए अभी कोई कार्य लॉग नहीं है।",
      recordedSuccess: "कार्य लॉग सहेजा गया और ऑर्डर प्रगति अपडेट हुई।",
      queuedOffline: "ऑफ़लाइन सहेजा गया — सिंक के लिए कतार में।",
      validationError: "कृपया इकाइयों और घंटों की सही सकारात्मक संख्या भरें।",
    },
    quality: {
      title: "गुणवत्ता जांच",
      subtitle:
        "प्रत्येक ऑर्डर की जांच सूची के अनुसार स्वीकृत, रीवर्क और अस्वीकृत इकाइयाँ दर्ज करें।",
      checklistTitle: "ऑर्डर गुणवत्ता सूची",
      checklistHelp: "ऑर्डर भेजने से पहले सभी आवश्यक जांच पास होनी चाहिए।",
      formTitle: "बैच जांच दर्ज करें",
      inspectorLabel: "जांचकर्ता का नाम",
      acceptedLabel: "स्वीकृत इकाइयाँ",
      reworkLabel: "रीवर्क इकाइयाँ",
      rejectedLabel: "अस्वीकृत इकाइयाँ",
      notesLabel: "जांच टिप्पणी",
      notesPlaceholder: "लेबल, सिलाई या सील से जुड़ी टिप्पणी लिखें",
      submitBtn: "जांच सहेजें",
      submittingBtn: "सहेजा जा रहा है…",
      historyTitle: "जांच इतिहास",
      emptyHistory: "इस ऑर्डर के लिए अभी कोई जांच दर्ज नहीं है।",
      passedBadge: "गुणवत्ता पास",
      reworkBadge: "रीवर्क / लंबित",
      requiredTag: "आवश्यक",
      optionalTag: "वैकल्पिक",
      dispatchReady: "डिस्पैच के लिए तैयार: सभी आवश्यक जांच पूरी हैं।",
      dispatchBlocked: "सभी आवश्यक जांच व रीवर्क पूरा होने तक डिस्पैच रुका है।",
      recordedSuccess: "जांच सहेजी गई और तैयारी स्थिति अपडेट हुई।",
      queuedOffline: "जांच ऑफ़लाइन सहेजी गई — सिंक कतार में।",
      validationError: "कम से कम 1 जांची गई इकाई और सही संख्या दर्ज करें।",
    },
    approvals: {
      title: "समूह कोरम और स्वीकृतियां",
      subtitle:
        "ऐप, वॉइस और SMS से पारदर्शी समूह सहमति देखें। चुप्पी कभी सहमति नहीं मानी जाती।",
      ruleBannerTitle: "चुप्पी कभी सहमति नहीं है",
      ruleBannerBody:
        "जवाब न देना, अस्पष्ट संदेश या समय सीमा समाप्त होने पर प्रस्ताव अपने-आप मंजूर नहीं होते। केवल स्पष्ट वोट ही गिने जाते हैं।",
      selectProposal: "समीक्षा के लिए प्रस्ताव चुनें",
      quorumProgress: "कोरम प्रगति",
      approveBtn: "समूह स्वीकृति दर्ज करें",
      rejectBtn: "बदलाव का अनुरोध करें",
      smsTitle: "SMS उत्तर दर्ज करें / जांचें",
      smsSubtitle:
        "बिना स्मार्टफोन वाले सदस्य SMS से जवाब दे सकते हैं (जैसे YES, HAAN, हां, NO, नहीं)।",
      memberLabel: "सदस्य नाम",
      smsInputLabel: "SMS संदेश टेक्स्ट",
      smsHelp: "उदाहरण: YES, HAAN, हां, NO, या MAYBE (अस्पष्ट जवाब अमान्य माना जाता है)।",
      smsSendBtn: "SMS उत्तर जांचें व दर्ज करें",
      repliesTitle: "सदस्य प्रतिक्रिया सूची",
      emptyReplies: "इस प्रस्ताव पर अभी कोई प्रतिक्रिया दर्ज नहीं है।",
      approvedTag: "स्वीकृत",
      rejectedTag: "अस्वीकृत",
      invalidTag: "अमान्य / अनदेखा",
      noConsentNote: "अस्पष्ट उत्तर कभी स्वीकृति नहीं माना जाता।",
    },
    evidence: {
      title: "फोटो प्रमाण और डिस्पैच रसीद",
      subtitle:
        "प्रत्येक ऑर्डर से जुड़े संपीड़ित बैच फोटो, पैकिंग प्रमाण और डिस्पैच रसीद सहेजें।",
      formTitle: "फोटो प्रमाण जोड़ें",
      titleLabel: "प्रमाण शीर्षक",
      titlePlaceholder: "जैसे बैच लेबल के साथ पैक किए गए कार्टन",
      categoryLabel: "प्रमाण चरण",
      categories: {
        all: "सभी प्रमाण",
        production: "उत्पादन बैच",
        quality: "गुणवत्ता जांच",
        packaging: "पैकिंग",
        dispatch: "डिस्पैच रसीद",
      },
      capturedByLabel: "फोटो किसने लिया",
      photoLabel: "बैच / पैकिंग फोटो",
      photoHelp: "मोबाइल डेटा बचाने के लिए फोटो ब्राउज़र में स्वतः छोटा किया जाता है।",
      notesLabel: "टिप्पणी (वैकल्पिक)",
      notesPlaceholder: "कार्टन संख्या या वाहन विवरण",
      submitBtn: "प्रमाण सहेजें",
      submittingBtn: "सहेजा जा रहा है…",
      galleryTitle: "दर्ज किए गए प्रमाण",
      emptyGallery: "इस चयन के लिए अभी कोई फोटो प्रमाण नहीं है।",
      uploadedSuccess: "प्रमाण ऑर्डर रिकॉर्ड में सहेजा गया।",
      queuedOffline: "प्रमाण ऑफ़लाइन सहेजा गया — सिंक कतार में।",
      validationError: "कृपया शीर्षक और फोटो लेने वाले का नाम भरें।",
    },
  },
};
