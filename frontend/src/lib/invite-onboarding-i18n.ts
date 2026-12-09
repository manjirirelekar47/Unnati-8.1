import type { Locale } from "./i18n";

export interface InviteOnboardingCopy {
  loginTabs: {
    demo: string;
    invite: string;
  };
  inviteForm: {
    heading: string;
    subtitle: string;
    nameLabel: string;
    namePlaceholder: string;
    phoneLabel: string;
    phonePlaceholder: string;
    langLabel: string;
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
    },
    inviteForm: {
      heading: "Join your SHG workspace",
      subtitle:
        "Enter the code shared by your SHG Leader to open your Quality Check or Work Log screen.",
      nameLabel: "Your Full Name",
      namePlaceholder: "e.g. Sunita Patil",
      phoneLabel: "Mobile Number",
      phonePlaceholder: "10-digit mobile (e.g. 9823011223)",
      langLabel: "Preferred Language",
      codeLabel: "Group Invite Code",
      codePlaceholder: "e.g. UNNATI-QC-482 or UNNATI-MEM-482",
      sampleHintLabel: "Try a sample code:",
      sampleQcLabel: "Quality Checker (UNNATI-QC-482)",
      sampleMemLabel: "SHG Member (UNNATI-MEM-482)",
      submitCta: "Join Group & Continue",
      submittingCta: "Joining workspace...",
      emptyNameError: "Please enter your full name.",
      emptyCodeError: "Please enter the group invite code shared by your Leader.",
      invalidPhoneError:
        "Please enter a valid 10-digit Indian mobile number (e.g. 9823011223).",
      joinFailedError: "Could not join with that invite code. Please verify and try again.",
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
      demo: "झटपट डेमो भूमिका",
      invite: "आमंत्रण कोडने जोडा",
    },
    inviteForm: {
      heading: "तुमच्या बचत गटात सहभागी व्हा",
      subtitle:
        "गट प्रमुखांनी दिलेला आमंत्रण कोड टाका आणि थेट गुणवत्ता तपासणी किंवा काम नोंदणी सुरू करा.",
      nameLabel: "तुमचे पूर्ण नाव",
      namePlaceholder: "उदा. सुनीता पाटील",
      phoneLabel: "मोबाईल नंबर",
      phonePlaceholder: "१० अंकी नंबर (उदा. 9823011223)",
      langLabel: "पसंतीची भाषा",
      codeLabel: "गट आमंत्रण कोड",
      codePlaceholder: "उदा. UNNATI-QC-482 किंवा UNNATI-MEM-482",
      sampleHintLabel: "नमुना कोड वापरून पहा:",
      sampleQcLabel: "गुणवत्ता तपासनीस (UNNATI-QC-482)",
      sampleMemLabel: "बचत गट सदस्य (UNNATI-MEM-482)",
      submitCta: "गटात सामील व्हा आणि पुढे जा",
      submittingCta: "गटाशी जोडत आहे...",
      emptyNameError: "कृपया तुमचे पूर्ण नाव लिहा.",
      emptyCodeError: "कृपया गट प्रमुखांनी दिलेला आमंत्रण कोड टाका.",
      invalidPhoneError:
        "कृपया वैध १० अंकी भारतीय मोबाईल नंबर लिहा (उदा. 9823011223).",
      joinFailedError: "हा आमंत्रण कोड वैध नाही. कृपया पुन्हा तपासा.",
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
      demo: "त्वरित डेमो भूमिका",
      invite: "आमंत्रण कोड से जुड़ें",
    },
    inviteForm: {
      heading: "अपने स्वयं सहायता समूह से जुड़ें",
      subtitle:
        "समूह प्रमुख द्वारा भेजा गया कोड डालें और सीधे गुणवत्ता जांच या कार्य लॉग खोलें।",
      nameLabel: "आपका पूरा नाम",
      namePlaceholder: "उदा. सुनीता पाटिल",
      phoneLabel: "मोबाइल नंबर",
      phonePlaceholder: "10 अंकों का नंबर (उदा. 9823011223)",
      langLabel: "पसंदीदा भाषा",
      codeLabel: "समूह आमंत्रण कोड",
      codePlaceholder: "उदा. UNNATI-QC-482 या UNNATI-MEM-482",
      sampleHintLabel: "नमूना कोड आज़माएं:",
      sampleQcLabel: "गुणवत्ता निरीक्षक (UNNATI-QC-482)",
      sampleMemLabel: "समूह सदस्य (UNNATI-MEM-482)",
      submitCta: "समूह से जुड़ें और आगे बढ़ें",
      submittingCta: "समूह से जोड़ रहे हैं...",
      emptyNameError: "कृपया अपना पूरा नाम लिखें।",
      emptyCodeError: "कृपया समूह प्रमुख द्वारा साझा किया गया आमंत्रण कोड लिखें।",
      invalidPhoneError:
        "कृपया सही 10 अंकों का भारतीय मोबाइल नंबर लिखें (उदा. 9823011223)।",
      joinFailedError: "आमंत्रण कोड मान्य नहीं है। कृपया कोड जांच कर पुनः प्रयास करें।",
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
};

export function getInviteOnboardingCopy(locale: Locale): InviteOnboardingCopy {
  return INVITE_COPY[locale] ?? INVITE_COPY.en;
}
