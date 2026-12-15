import type { Locale } from "./i18n";

export type LoginRoleSubMode = "direct" | "create_shg" | "invite";

export interface InviteOnboardingCopy {
  loginTabs: {
    demo: string;
    invite: string;
    createShg: string;
  };
  roleSubModes: {
    openWorkspace: string;
    createNewShg: string;
    directLogin: string;
    joinWithInvite: string;
  };
  createShgForm: {
    heading: string;
    subtitle: string;
    groupNameLabel: string;
    groupNamePlaceholder: string;
    leaderNameLabel: string;
    leaderNamePlaceholder: string;
    phoneLabel: string;
    phonePlaceholder: string;
    submitCta: string;
    submittingCta: string;
    emptyGroupError: string;
    emptyLeaderError: string;
    invalidPhoneError: string;
    createFailedError: string;
  };
  inviteForm: {
    heading: string;
    subtitle: string;
    nameLabel: string;
    namePlaceholder: string;
    phoneLabel: string;
    phonePlaceholder: string;
    codeLabel: string;
    codePlaceholder: string;
    sampleHintLabel: string;
    sampleQcLabel: string;
    sampleMemLabel: string;
    submitCta: string;
    submittingCta: string;
    emptyNameError: string;
    emptyCodeError: string;
    invalidPhoneError: string;
    joinFailedError: string;
    roleMismatchQcForMember: string;
    roleMismatchMemForChecker: string;
  };
  leaderCard: {
    title: string;
    subtitle: string;
    qcCodeLabel: string;
    qcCodeHint: string;
    memCodeLabel: string;
    memCodeHint: string;
    copyBtn: string;
    copiedBtn: string;
    whatsappBtn: string;
    smsBtn: string;
    smsCopiedToast: string;
    rosterTitle: string;
    joinedMembersLabel: string;
    keypadMembersLabel: string;
    addKeypadToggle: string;
    addKeypadTitle: string;
    nameLabel: string;
    namePlaceholder: string;
    phoneLabel: string;
    phonePlaceholder: string;
    langLabel: string;
    addKeypadSubmit: string;
    addingKeypadSubmit: string;
    keypadAddedSuccess: string;
    keypadErrorFallback: string;
    noKeypadMembers: string;
    loadingRoster: string;
    generateNewCodesBtn: string;
    generatingCodesBtn: string;
    codesRotatedSuccess: string;
    rotateCodesError: string;
    rosterLoadError: string;
    retryBtn: string;
    roleNames: {
      leader: string;
      member: string;
      checker: string;
    };
  };
  header: {
    inviteGroupFallback: string;
  };
}

const INVITE_COPY: Record<Locale, InviteOnboardingCopy> = {
  en: {
    loginTabs: {
      demo: "Quick Demo Role",
      invite: "Join with Invite Code",
      createShg: "Create SHG (Leader)",
    },
    roleSubModes: {
      openWorkspace: "Open Workspace",
      createNewShg: "Create New SHG",
      directLogin: "Direct Login",
      joinWithInvite: "Join with Invite Code",
    },
    createShgForm: {
      heading: "Start a new SHG workspace",
      subtitle:
        "Create your Self-Help Group and get fresh Quality Checker and Member invite codes.",
      groupNameLabel: "SHG Group Name",
      groupNamePlaceholder: "e.g. Tejaswini Mahila Bachat Gat",
      leaderNameLabel: "Leader Full Name",
      leaderNamePlaceholder: "e.g. Sunita Deshmukh",
      phoneLabel: "Leader Mobile Number",
      phonePlaceholder: "10-digit mobile",
      submitCta: "Create SHG & Open Workspace",
      submittingCta: "Creating SHG...",
      emptyGroupError: "Please enter your SHG group name.",
      emptyLeaderError: "Please enter the Leader's full name.",
      invalidPhoneError:
        "Please enter a valid 10-digit Indian mobile number (e.g. 9823011223).",
      createFailedError: "Could not create SHG right now. Please try again.",
    },
    inviteForm: {
      heading: "Join your SHG workspace",
      subtitle:
        "Enter the code shared by your SHG Leader to open your Quality Check or Work Log screen.",
      nameLabel: "Your Full Name",
      namePlaceholder: "e.g. Sunita Patil",
      phoneLabel: "Mobile Number",
      phonePlaceholder: "10-digit mobile",
      codeLabel: "Group Invite Code",
      codePlaceholder: "e.g. UNNATI-QC-482 or UNNATI-MEM-482",
      sampleHintLabel: "Try a sample code:",
      sampleQcLabel: "Quality Checker (UNNATI-QC-482)",
      sampleMemLabel: "SHG Member (UNNATI-MEM-482)",
      submitCta: "Join Group Workspace",
      submittingCta: "Joining workspace...",
      emptyNameError: "Please enter your full name.",
      emptyCodeError: "Please enter the group invite code shared by your Leader.",
      invalidPhoneError:
        "Please enter a valid 10-digit Indian mobile number (e.g. 9823011223).",
      joinFailedError: "Could not join with that invite code. Please verify and try again.",
      roleMismatchQcForMember:
        "This code belongs to the Quality Checker role. Select Quality Checker above or enter a Member code (UNNATI-MEM-...).",
      roleMismatchMemForChecker:
        "This code belongs to the SHG Member role. Select Member above or enter a Quality Checker code (UNNATI-QC-...).",
    },
    leaderCard: {
      title: "Invite Your Team & Keypad Roster",
      subtitle:
        "Share role-specific codes so Quality Checkers and Members join this same SHG workspace on their own phones, or add keypad-phone members for SMS quorum.",
      qcCodeLabel: "Quality Checker Invite Code",
      qcCodeHint: "Opens Quality Check directly",
      memCodeLabel: "Member Invite Code",
      memCodeHint: "Opens Member Work Log & Payouts",
      copyBtn: "Copy",
      copiedBtn: "Copied",
      whatsappBtn: "WhatsApp",
      smsBtn: "SMS",
      smsCopiedToast: "Invite SMS ready & copied to clipboard.",
      rosterTitle: "Synced SHG Group Roster",
      joinedMembersLabel: "App Members",
      keypadMembersLabel: "Keypad SMS Members",
      addKeypadToggle: "+ Add Keypad Member",
      addKeypadTitle: "Register Keypad-Phone Member (SMS Quorum)",
      nameLabel: "Member Name",
      namePlaceholder: "e.g. Lata Bai Chavan",
      phoneLabel: "Keypad Phone Number",
      phonePlaceholder: "10-digit number",
      langLabel: "SMS Language",
      addKeypadSubmit: "Save to SMS Quorum List",
      addingKeypadSubmit: "Saving...",
      keypadAddedSuccess: "Keypad member added to SMS quorum list.",
      keypadErrorFallback: "Could not save keypad member. Check name and 10-digit number.",
      noKeypadMembers: "No keypad-only members added yet.",
      loadingRoster: "Loading SHG invite codes and roster...",
      generateNewCodesBtn: "Generate New Codes",
      generatingCodesBtn: "Generating...",
      codesRotatedSuccess: "Fresh Quality Checker and Member invite codes generated.",
      rotateCodesError: "Could not generate new codes right now. Please try again.",
      rosterLoadError: "Could not load SHG invite codes from the backend.",
      retryBtn: "Retry",
      roleNames: {
        leader: "Leader",
        member: "Member",
        checker: "Checker",
      },
    },
    header: {
      inviteGroupFallback: "SHG Group",
    },
  },
  mr: {
    loginTabs: {
      demo: "डेमो भूमिका",
      invite: "कोडने जोडा",
      createShg: "नवीन गट (प्रमुख)",
    },
    roleSubModes: {
      openWorkspace: "कार्यक्षेत्र उघडा",
      createNewShg: "नवीन गट तयार करा",
      directLogin: "थेट लॉगिन",
      joinWithInvite: "आमंत्रण कोडने जोडा",
    },
    createShgForm: {
      heading: "नवीन बचत गट सुरू करा",
      subtitle:
        "तुमचा महिला बचत गट तयार करा आणि गुणवत्ता तपासनीस व सदस्यांसाठी नवीन आमंत्रण कोड मिळवा.",
      groupNameLabel: "बचत गटाचे नाव",
      groupNamePlaceholder: "उदा. तेजस्विनी महिला बचत गट",
      leaderNameLabel: "गट प्रमुखाचे पूर्ण नाव",
      leaderNamePlaceholder: "उदा. सुनीता देशमुख",
      phoneLabel: "प्रमुखाचा मोबाईल नंबर",
      phonePlaceholder: "१० अंकी नंबर",
      submitCta: "बचत गट तयार करा आणि पुढे जा",
      submittingCta: "बचत गट तयार होत आहे...",
      emptyGroupError: "कृपया बचत गटाचे नाव लिहा.",
      emptyLeaderError: "कृपया गट प्रमुखाचे पूर्ण नाव लिहा.",
      invalidPhoneError:
        "कृपया वैध १० अंकी भारतीय मोबाईल नंबर लिहा (उदा. 9823011223).",
      createFailedError: "सध्या नवीन बचत गट तयार करता आला नाही. कृपया पुन्हा प्रयत्न करा.",
    },
    inviteForm: {
      heading: "तुमच्या बचत गटात सहभागी व्हा",
      subtitle:
        "गट प्रमुखांनी दिलेला आमंत्रण कोड टाका आणि थेट गुणवत्ता तपासणी किंवा काम नोंदणी सुरू करा.",
      nameLabel: "तुमचे पूर्ण नाव",
      namePlaceholder: "उदा. सुनीता पाटील",
      phoneLabel: "मोबाईल नंबर",
      phonePlaceholder: "१० अंकी नंबर",
      codeLabel: "गट आमंत्रण कोड",
      codePlaceholder: "उदा. UNNATI-QC-482 किंवा UNNATI-MEM-482",
      sampleHintLabel: "नमुना कोड वापरून पहा:",
      sampleQcLabel: "गुणवत्ता तपासनीस (UNNATI-QC-482)",
      sampleMemLabel: "बचत गट सदस्य (UNNATI-MEM-482)",
      submitCta: "गट कार्यक्षेत्रात सामील व्हा",
      submittingCta: "गटाशी जोडत आहे...",
      emptyNameError: "कृपया तुमचे पूर्ण नाव लिहा.",
      emptyCodeError: "कृपया गट प्रमुखांनी दिलेला आमंत्रण कोड टाका.",
      invalidPhoneError:
        "कृपया वैध १० अंकी भारतीय मोबाईल नंबर लिहा (उदा. 9823011223).",
      joinFailedError: "हा आमंत्रण कोड वैध नाही. कृपया पुन्हा तपासा.",
      roleMismatchQcForMember:
        "हा कोड गुणवत्ता तपासनीस भूमिकेचा आहे. वर गुणवत्ता तपासनीस निवडा किंवा सदस्य कोड (UNNATI-MEM-...) टाका.",
      roleMismatchMemForChecker:
        "हा कोड सदस्य भूमिकेचा आहे. वर सदस्य निवडा किंवा गुणवत्ता तपासनीस कोड (UNNATI-QC-...) टाका.",
    },
    leaderCard: {
      title: "टीम आमंत्रण आणि कीपॅड फोन यादी",
      subtitle:
        "गुणवत्ता तपासनीस व सदस्यांना त्यांच्या फोनवरून याच गटात जोडण्यासाठी खालील कोड शेअर करा, किंवा SMS मतदानासाठी कीपॅड सदस्य नोंदवा.",
      qcCodeLabel: "गुणवत्ता तपासनीस कोड",
      qcCodeHint: "थेट गुणवत्ता तपासणी पान उघडते",
      memCodeLabel: "सदस्य आमंत्रण कोड",
      memCodeHint: "थेट काम नोंदणी व मोबदला पान उघडते",
      copyBtn: "कॉपी",
      copiedBtn: "कॉपी झाले",
      whatsappBtn: "WhatsApp",
      smsBtn: "SMS",
      smsCopiedToast: "आमंत्रण SMS तयार व कॉपी झाला.",
      rosterTitle: "जोडलेली गट सदस्य यादी",
      joinedMembersLabel: "अॅप सदस्य",
      keypadMembersLabel: "कीपॅड SMS सदस्य",
      addKeypadToggle: "+ कीपॅड सदस्य जोडा",
      addKeypadTitle: "कीपॅड-फोन सदस्य नोंदणी (SMS गणपूर्ती)",
      nameLabel: "सदस्याचे नाव",
      namePlaceholder: "उदा. लताबाई चव्हाण",
      phoneLabel: "कीपॅड फोन नंबर",
      phonePlaceholder: "१० अंकी नंबर",
      langLabel: "SMS भाषा",
      addKeypadSubmit: "SMS यादीत जतन करा",
      addingKeypadSubmit: "जतन करत आहे...",
      keypadAddedSuccess: "कीपॅड सदस्य SMS गणपूर्ती यादीत जोडला.",
      keypadErrorFallback: "सदस्य जतन करता आला नाही. नाव व १० अंकी नंबर तपासा.",
      noKeypadMembers: "अद्याप कीपॅड सदस्य नोंदवलेले नाहीत.",
      loadingRoster: "गट आमंत्रण कोड व सदस्य यादी लोड होत आहे...",
      generateNewCodesBtn: "नवीन कोड तयार करा",
      generatingCodesBtn: "तयार होत आहे...",
      codesRotatedSuccess: "गुणवत्ता तपासनीस व सदस्यांसाठी नवीन आमंत्रण कोड तयार झाले.",
      rotateCodesError: "सध्या नवीन कोड तयार करता आले नाहीत. कृपया पुन्हा प्रयत्न करा.",
      rosterLoadError: "बचत गटाचे आमंत्रण कोड लोड करता आले नाहीत.",
      retryBtn: "पुन्हा प्रयत्न करा",
      roleNames: {
        leader: "प्रमुख",
        member: "सदस्य",
        checker: "तपासनीस",
      },
    },
    header: {
      inviteGroupFallback: "बचत गट",
    },
  },
  hi: {
    loginTabs: {
      demo: "डेमो भूमिका",
      invite: "कोड से जुड़ें",
      createShg: "नया समूह (प्रमुख)",
    },
    roleSubModes: {
      openWorkspace: "कार्यक्षेत्र खोलें",
      createNewShg: "नया समूह बनाएं",
      directLogin: "सीधा लॉगिन",
      joinWithInvite: "आमंत्रण कोड से जुड़ें",
    },
    createShgForm: {
      heading: "नया स्वयं सहायता समूह शुरू करें",
      subtitle:
        "अपना समूह बनाएं और गुणवत्ता निरीक्षक व सदस्यों के लिए नए आमंत्रण कोड प्राप्त करें।",
      groupNameLabel: "समूह का नाम",
      groupNamePlaceholder: "उदा. तेजस्विनी महिला बचत गट",
      leaderNameLabel: "प्रमुख का पूरा नाम",
      leaderNamePlaceholder: "उदा. सुनीता देशमुख",
      phoneLabel: "प्रमुख का मोबाइल नंबर",
      phonePlaceholder: "10 अंकों का नंबर",
      submitCta: "समूह बनाएं और आगे बढ़ें",
      submittingCta: "समूह बन रहा है...",
      emptyGroupError: "कृपया समूह का नाम लिखें।",
      emptyLeaderError: "कृपया समूह प्रमुख का पूरा नाम लिखें।",
      invalidPhoneError:
        "कृपया सही 10 अंकों का भारतीय मोबाइल नंबर लिखें (उदा. 9823011223)।",
      createFailedError: "अभी नया समूह नहीं बन सका। कृपया पुनः प्रयास करें।",
    },
    inviteForm: {
      heading: "अपने स्वयं सहायता समूह से जुड़ें",
      subtitle:
        "समूह प्रमुख द्वारा भेजा गया कोड डालें और सीधे गुणवत्ता जांच या कार्य लॉग खोलें।",
      nameLabel: "आपका पूरा नाम",
      namePlaceholder: "उदा. सुनीता पाटिल",
      phoneLabel: "मोबाइल नंबर",
      phonePlaceholder: "10 अंकों का नंबर",
      codeLabel: "समूह आमंत्रण कोड",
      codePlaceholder: "उदा. UNNATI-QC-482 या UNNATI-MEM-482",
      sampleHintLabel: "नमूना कोड आज़माएं:",
      sampleQcLabel: "गुणवत्ता निरीक्षक (UNNATI-QC-482)",
      sampleMemLabel: "समूह सदस्य (UNNATI-MEM-482)",
      submitCta: "समूह कार्यक्षेत्र से जुड़ें",
      submittingCta: "समूह से जोड़ रहे हैं...",
      emptyNameError: "कृपया अपना पूरा नाम लिखें।",
      emptyCodeError: "कृपया समूह प्रमुख द्वारा साझा किया गया आमंत्रण कोड लिखें।",
      invalidPhoneError:
        "कृपया सही 10 अंकों का भारतीय मोबाइल नंबर लिखें (उदा. 9823011223)।",
      joinFailedError: "आमंत्रण कोड मान्य नहीं है। कृपया कोड जांच कर पुनः प्रयास करें।",
      roleMismatchQcForMember:
        "यह कोड गुणवत्ता निरीक्षक भूमिका का है। ऊपर गुणवत्ता निरीक्षक चुनें या सदस्य कोड (UNNATI-MEM-...) डालें।",
      roleMismatchMemForChecker:
        "यह कोड समूह सदस्य भूमिका का है। ऊपर सदस्य चुनें या गुणवत्ता निरीक्षक कोड (UNNATI-QC-...) डालें।",
    },
    leaderCard: {
      title: "टीम आमंत्रण और कीपैड सदस्य सूची",
      subtitle:
        "गुणवत्ता निरीक्षक व सदस्यों को अपने फ़ोन से इसी समूह में जोड़ने के लिए कोड साझा करें, या SMS मतदान के लिए कीपैड सदस्य जोड़ें।",
      qcCodeLabel: "गुणवत्ता निरीक्षक कोड",
      qcCodeHint: "सीधे गुणवत्ता जांच पेज खुलता है",
      memCodeLabel: "सदस्य आमंत्रण कोड",
      memCodeHint: "सीधे कार्य लॉग व भुगतान पेज खुलता है",
      copyBtn: "कॉपी",
      copiedBtn: "कॉपी हो गया",
      whatsappBtn: "WhatsApp",
      smsBtn: "SMS",
      smsCopiedToast: "आमंत्रण SMS तैयार और कॉपी हो गया।",
      rosterTitle: "सिंक की गई समूह सूची",
      joinedMembersLabel: "ऐप सदस्य",
      keypadMembersLabel: "कीपैड SMS सदस्य",
      addKeypadToggle: "+ कीपैड सदस्य जोड़ें",
      addKeypadTitle: "कीपैड-फ़ोन सदस्य पंजीकरण (SMS कोरम)",
      nameLabel: "सदस्य का नाम",
      namePlaceholder: "उदा. लता बाई चव्हाण",
      phoneLabel: "कीपैड फ़ोन नंबर",
      phonePlaceholder: "10 अंकों का नंबर",
      langLabel: "SMS भाषा",
      addKeypadSubmit: "SMS सूची में सहेजें",
      addingKeypadSubmit: "सहेजा जा रहा है...",
      keypadAddedSuccess: "कीपैड सदस्य SMS कोरम सूची में जुड़ गया।",
      keypadErrorFallback: "सदस्य सहेजा नहीं जा सका। नाम और 10 अंकों का नंबर जांचें।",
      noKeypadMembers: "अभी तक कोई कीपैड सदस्य नहीं जोड़ा गया है।",
      loadingRoster: "आमंत्रण कोड और समूह सूची लोड हो रही है...",
      generateNewCodesBtn: "नए कोड बनाएं",
      generatingCodesBtn: "बन रहे हैं...",
      codesRotatedSuccess: "गुणवत्ता निरीक्षक और सदस्यों के लिए नए आमंत्रण कोड बन गए।",
      rotateCodesError: "अभी नए कोड नहीं बन सके। कृपया पुनः प्रयास करें।",
      rosterLoadError: "समूह के आमंत्रण कोड लोड नहीं हो सके।",
      retryBtn: "पुनः प्रयास करें",
      roleNames: {
        leader: "प्रमुख",
        member: "सदस्य",
        checker: "निरीक्षक",
      },
    },
    header: {
      inviteGroupFallback: "समूह",
    },
  },
  kn: {
    loginTabs: {
      demo: "ತ್ವರಿತ ಡೆಮೊ ಪಾತ್ರ",
      invite: "ಆಹ್ವಾನ ಕೋಡ್‌ನೊಂದಿಗೆ ಸೇರಿ",
      createShg: "SHG ರಚಿಸಿ (ನಾಯಕಿ)",
    },
    roleSubModes: {
      openWorkspace: "ಕಾರ್ಯಕ್ಷೇತ್ರ ತೆರೆಯಿರಿ",
      createNewShg: "ಹೊಸ SHG ರಚಿಸಿ",
      directLogin: "ನೇರ ಲಾಗಿನ್",
      joinWithInvite: "ಆಹ್ವಾನ ಕೋಡ್‌ನೊಂದಿಗೆ ಸೇರಿ",
    },
    createShgForm: {
      heading: "ಹೊಸ SHG ಕಾರ್ಯಕ್ಷೇತ್ರವನ್ನು ಪ್ರಾರಂಭಿಸಿ",
      subtitle:
        "ನಿಮ್ಮ ಸ್ವಸಹಾಯ ಗುಂಪನ್ನು ರಚಿಸಿ ಮತ್ತು ಹೊಸ ಗುಣಮಟ್ಟ ತಪಾಸಕಿ ಹಾಗೂ ಸದಸ್ಯರ ಆಹ್ವಾನ ಕೋಡ್‌ಗಳನ್ನು ಪಡೆಯಿರಿ.",
      groupNameLabel: "SHG ಗುಂಪಿನ ಹೆಸರು",
      groupNamePlaceholder: "ಉದಾ. ತೇಜಸ್ವಿನಿ ಮಹಿಳಾ ಬಚತ್ ಗಟ್",
      leaderNameLabel: "ನಾಯಕಿಯ ಪೂರ್ಣ ಹೆಸರು",
      leaderNamePlaceholder: "ಉದಾ. ಸುನೀತಾ ದೇಶಮುಖ್",
      phoneLabel: "ನಾಯಕಿಯ ಮೊಬೈಲ್ ಸಂಖ್ಯೆ",
      phonePlaceholder: "10-ಅಂಕಿಯ ಮೊಬೈಲ್",
      submitCta: "SHG ರಚಿಸಿ ಮತ್ತು ಕಾರ್ಯಕ್ಷೇತ್ರ ತೆರೆಯಿರಿ",
      submittingCta: "SHG ರಚಿಸಲಾಗುತ್ತಿದೆ...",
      emptyGroupError: "ದಯವಿಟ್ಟು ನಿಮ್ಮ SHG ಗುಂಪಿನ ಹೆಸರನ್ನು ನಮೂದಿಸಿ.",
      emptyLeaderError: "ದಯವಿಟ್ಟು ನಾಯಕಿಯ ಪೂರ್ಣ ಹೆಸರನ್ನು ನಮೂದಿಸಿ.",
      invalidPhoneError:
        "ದಯವಿಟ್ಟು ಮಾನ್ಯವಾದ 10-ಅಂಕಿಯ ಭಾರತೀಯ ಮೊಬೈಲ್ ಸಂಖ್ಯೆಯನ್ನು ನಮೂದಿಸಿ (ಉದಾ. 9823011223).",
      createFailedError: "ಈಗ SHG ರಚಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.",
    },
    inviteForm: {
      heading: "ನಿಮ್ಮ SHG ಕಾರ್ಯಕ್ಷೇತ್ರಕ್ಕೆ ಸೇರಿ",
      subtitle:
        "ನಿಮ್ಮ ಗುಣಮಟ್ಟ ತಪಾಸಣೆ ಅಥವಾ ಕೆಲಸದ ಲಾಗ್ ಪರದೆಯನ್ನು ತೆರೆಯಲು ನಿಮ್ಮ SHG ನಾಯಕಿ ಹಂಚಿಕೊಂಡ ಕೋಡ್ ಅನ್ನು ನಮೂದಿಸಿ.",
      nameLabel: "ನಿಮ್ಮ ಪೂರ್ಣ ಹೆಸರು",
      namePlaceholder: "ಉದಾ. ಸುನೀತಾ ಪಾಟೀಲ್",
      phoneLabel: "ಮೊಬೈಲ್ ಸಂಖ್ಯೆ",
      phonePlaceholder: "10-ಅಂಕಿಯ ಮೊಬೈಲ್",
      codeLabel: "ಗುಂಪಿನ ಆಹ್ವಾನ ಕೋಡ್",
      codePlaceholder: "ಉದಾ. UNNATI-QC-482 ಅಥವಾ UNNATI-MEM-482",
      sampleHintLabel: "ಮಾದರಿ ಕೋಡ್ ಪ್ರಯತ್ನಿಸಿ:",
      sampleQcLabel: "ಗುಣಮಟ್ಟ ತಪಾಸಕಿ (UNNATI-QC-482)",
      sampleMemLabel: "SHG ಸದಸ್ಯೆ (UNNATI-MEM-482)",
      submitCta: "ಗುಂಪಿನ ಕಾರ್ಯಕ್ಷೇತ್ರಕ್ಕೆ ಸೇರಿ",
      submittingCta: "ಕಾರ್ಯಕ್ಷೇತ್ರಕ್ಕೆ ಸೇರಲಾಗುತ್ತಿದೆ...",
      emptyNameError: "ದಯವಿಟ್ಟು ನಿಮ್ಮ ಪೂರ್ಣ ಹೆಸರನ್ನು ನಮೂದಿಸಿ.",
      emptyCodeError: "ದಯವಿಟ್ಟು ನಿಮ್ಮ ನಾಯಕಿ ಹಂಚಿಕೊಂಡ ಗುಂಪಿನ ಆಹ್ವಾನ ಕೋಡ್ ನಮೂದಿಸಿ.",
      invalidPhoneError:
        "ದಯವಿಟ್ಟು ಮಾನ್ಯವಾದ 10-ಅಂಕಿಯ ಭಾರತೀಯ ಮೊಬೈಲ್ ಸಂಖ್ಯೆಯನ್ನು ನಮೂದಿಸಿ (ಉದಾ. 9823011223).",
      joinFailedError: "ಆ ಆಹ್ವಾನ ಕೋಡ್‌ನೊಂದಿಗೆ ಸೇರಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಪರಿಶೀಲಿಸಿ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.",
      roleMismatchQcForMember:
        "ಈ ಕೋಡ್ ಗುಣಮಟ್ಟ ತಪಾಸಕಿ ಪಾತ್ರಕ್ಕೆ ಸೇರಿದೆ. ಮೇಲೆ ಗುಣಮಟ್ಟ ತಪಾಸಕಿ ಆಯ್ಕೆಮಾಡಿ ಅಥವಾ ಸದಸ್ಯರ ಕೋಡ್ (UNNATI-MEM-...) ನಮೂದಿಸಿ.",
      roleMismatchMemForChecker:
        "ಈ ಕೋಡ್ SHG ಸದಸ್ಯೆ ಪಾತ್ರಕ್ಕೆ ಸೇರಿದೆ. ಮೇಲೆ ಸದಸ್ಯೆ ಆಯ್ಕೆಮಾಡಿ ಅಥವಾ ಗುಣಮಟ್ಟ ತಪಾಸಕಿ ಕೋಡ್ (UNNATI-QC-...) ನಮೂದಿಸಿ.",
    },
    leaderCard: {
      title: "ನಿಮ್ಮ ತಂಡವನ್ನು ಆಹ್ವಾನಿಸಿ ಮತ್ತು ಕೀಪ್ಯಾಡ್ ಪಟ್ಟಿ",
      subtitle:
        "ಗುಣಮಟ್ಟ ತಪಾಸಕರು ಮತ್ತು ಸದಸ್ಯರು ತಮ್ಮದೇ ಫೋನ್‌ಗಳಲ್ಲಿ ಇದೇ SHG ಕಾರ್ಯಕ್ಷೇತ್ರಕ್ಕೆ ಸೇರಲು ಪಾತ್ರ-ನಿರ್ದಿಷ್ಟ ಕೋಡ್‌ಗಳನ್ನು ಹಂಚಿಕೊಳ್ಳಿ, ಅಥವಾ SMS ಕೋರಮ್‌ಗಾಗಿ ಕೀಪ್ಯಾಡ್-ಫೋನ್ ಸದಸ್ಯರನ್ನು ಸೇರಿಸಿ.",
      qcCodeLabel: "ಗುಣಮಟ್ಟ ತಪಾಸಕಿ ಆಹ್ವಾನ ಕೋಡ್",
      qcCodeHint: "ನೇರವಾಗಿ ಗುಣಮಟ್ಟ ತಪಾಸಣೆಯನ್ನು ತೆರೆಯುತ್ತದೆ",
      memCodeLabel: "ಸದಸ್ಯರ ಆಹ್ವಾನ ಕೋಡ್",
      memCodeHint: "ನೇರವಾಗಿ ಸದಸ್ಯರ ಕೆಲಸದ ಲಾಗ್ ಮತ್ತು ಪಾವತಿಗಳನ್ನು ತೆರೆಯುತ್ತದೆ",
      copyBtn: "ಕಾಪಿ",
      copiedBtn: "ಕಾಪಿಯಾಗಿದೆ",
      whatsappBtn: "WhatsApp",
      smsBtn: "SMS",
      smsCopiedToast: "ಆಹ್ವಾನ SMS ಸಿದ್ಧವಾಗಿದೆ ಮತ್ತು ಕ್ಲಿಪ್‌ಬೋರ್ಡ್‌ಗೆ ಕಾಪಿಯಾಗಿದೆ.",
      rosterTitle: "ಸಿಂಕ್ ಆದ SHG ಗುಂಪಿನ ಪಟ್ಟಿ",
      joinedMembersLabel: "ಆ್ಯಪ್ ಸದಸ್ಯರು",
      keypadMembersLabel: "ಕೀಪ್ಯಾಡ್ SMS ಸದಸ್ಯರು",
      addKeypadToggle: "+ ಕೀಪ್ಯಾಡ್ ಸದಸ್ಯರನ್ನು ಸೇರಿಸಿ",
      addKeypadTitle: "ಕೀಪ್ಯಾಡ್-ಫೋನ್ ಸದಸ್ಯರನ್ನು ನೋಂದಾಯಿಸಿ (SMS ಕೋರಮ್)",
      nameLabel: "ಸದಸ್ಯರ ಹೆಸರು",
      namePlaceholder: "ಉದಾ. ಲತಾ ಬಾಯಿ ಚವ್ಹಾಣ್",
      phoneLabel: "ಕೀಪ್ಯಾಡ್ ಫೋನ್ ಸಂಖ್ಯೆ",
      phonePlaceholder: "10-ಅಂಕಿಯ ಸಂಖ್ಯೆ",
      langLabel: "SMS ಭಾಷೆ",
      addKeypadSubmit: "SMS ಕೋರಮ್ ಪಟ್ಟಿಗೆ ಉಳಿಸಿ",
      addingKeypadSubmit: "ಉಳಿಸಲಾಗುತ್ತಿದೆ...",
      keypadAddedSuccess: "ಕೀಪ್ಯಾಡ್ ಸದಸ್ಯರನ್ನು SMS ಕೋರಮ್ ಪಟ್ಟಿಗೆ ಸೇರಿಸಲಾಗಿದೆ.",
      keypadErrorFallback: "ಕೀಪ್ಯಾಡ್ ಸದಸ್ಯರನ್ನು ಉಳಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ಹೆಸರು ಮತ್ತು 10-ಅಂಕಿಯ ಸಂಖ್ಯೆ ಪರಿಶೀಲಿಸಿ.",
      noKeypadMembers: "ಇನ್ನೂ ಯಾವುದೇ ಕೀಪ್ಯಾಡ್-ಮಾತ್ರ ಸದಸ್ಯರನ್ನು ಸೇರಿಸಲಾಗಿಲ್ಲ.",
      loadingRoster: "SHG ಆಹ್ವಾನ ಕೋಡ್‌ಗಳು ಮತ್ತು ಪಟ್ಟಿ ಲೋಡ್ ಆಗುತ್ತಿದೆ...",
      generateNewCodesBtn: "ಹೊಸ ಕೋಡ್‌ಗಳನ್ನು ರಚಿಸಿ",
      generatingCodesBtn: "ರಚಿಸಲಾಗುತ್ತಿದೆ...",
      codesRotatedSuccess: "ಹೊಸ ಗುಣಮಟ್ಟ ತಪಾಸಕಿ ಮತ್ತು ಸದಸ್ಯರ ಆಹ್ವಾನ ಕೋಡ್‌ಗಳನ್ನು ರಚಿಸಲಾಗಿದೆ.",
      rotateCodesError: "ಈಗ ಹೊಸ ಕೋಡ್‌ಗಳನ್ನು ರಚಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.",
      rosterLoadError: "ಬ್ಯಾಕೆಂಡ್‌ನಿಂದ SHG ಆಹ್ವಾನ ಕೋಡ್‌ಗಳನ್ನು ಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.",
      retryBtn: "ಮರುಪ್ರಯತ್ನಿಸಿ",
      roleNames: {
        leader: "ನಾಯಕಿ",
        member: "ಸದಸ್ಯೆ",
        checker: "ತಪಾಸಕಿ",
      },
    },
    header: {
      inviteGroupFallback: "SHG ಗುಂಪು",
    },
  },
};

export function getInviteOnboardingCopy(locale: Locale): InviteOnboardingCopy {
  return INVITE_COPY[locale] ?? INVITE_COPY.en;
}

export function getRoleSampleInviteCode(
  role: "leader" | "member" | "checker" | "quality_checker"
): string {
  return role === "checker" || role === "quality_checker"
    ? "UNNATI-QC-482"
    : "UNNATI-MEM-482";
}

export function resolveSubModeForRoleSwitch(
  previousRole: "leader" | "member" | "checker",
  nextRole: "leader" | "member" | "checker",
  currentSubMode: LoginRoleSubMode
): LoginRoleSubMode {
  if (nextRole === "leader") {
    return previousRole === "leader" && currentSubMode === "create_shg"
      ? "create_shg"
      : "direct";
  }
  if (previousRole === "leader") {
    return "direct";
  }
  return currentSubMode === "invite" ? "invite" : "direct";
}

export function validateInviteCodeForRole(
  selectedRole: "member" | "checker" | "quality_checker",
  inviteCode: string,
  locale: Locale
): string | null {
  const normalized = inviteCode.trim().toUpperCase();
  const copy = getInviteOnboardingCopy(locale);
  const isQcCode = normalized.includes("-QC-");
  const isMemCode = normalized.includes("-MEM-");

  if (selectedRole === "member" && isQcCode) {
    return copy.inviteForm.roleMismatchQcForMember;
  }
  if (
    (selectedRole === "checker" || selectedRole === "quality_checker") &&
    isMemCode
  ) {
    return copy.inviteForm.roleMismatchMemForChecker;
  }
  return null;
}
