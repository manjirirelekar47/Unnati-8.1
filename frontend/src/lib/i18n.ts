"use client";

import React, { createContext, useContext, useEffect, useMemo } from "react";
import { usePersistedSetting } from "./persisted-store";

export type Locale = "en" | "mr" | "hi" | "kn";

export interface LocaleOption {
  code: Locale;
  shortLabel: string;
  nativeLabel: string;
}

export const LOCALE_OPTIONS: LocaleOption[] = [
  { code: "en", shortLabel: "EN", nativeLabel: "English" },
  { code: "mr", shortLabel: "मराठी", nativeLabel: "मराठी" },
  { code: "hi", shortLabel: "हिंदी", nativeLabel: "हिंदी" },
  { code: "kn", shortLabel: "ಕನ್ನಡ", nativeLabel: "ಕನ್ನಡ" },
];

export const dictionaries = {
  en: {
    brandName: "UNNATI",
    brandTagline: "Organised Bulk Orders for Women’s Self-Help Groups",
    mockModeBadge: "Demo Mode",
    liveModeBadge: "Live",
    languageLabel: "Language",
    roleLabel: "Demo Role",
    menuButtonLabel: "Menu",
    moreLabel: "More",
    tourLabel: "Tour",
    closeLabel: "Close",
    buyerViewBadge: "Buyer Milestone View",
    roles: {
      leader: "Leader",
      member: "Member",
      quality_checker: "Quality Checker",
    },
    roleDescriptions: {
      leader: "Reviews bulk orders, confirms quotes, and opens group payout approvals.",
      member: "Records daily work output and checks plain-language pay details.",
      quality_checker: "Inspects finished batches using each order’s own checklist.",
    },
    navGroups: {
      core: "Order & Payout Hub",
      planning: "Price & Work Split",
      execution: "Daily Work & Checks",
    },
    nav: {
      dashboard: "Home",
      orders: "Orders",
      proposals: "Proposals",
      payouts: "Payouts",
      agents: "Agents",
      costing: "Costing",
      allocation: "Work Split",
      workLog: "Work Log",
      quality: "Quality",
      approvals: "Approvals",
      evidence: "Proofs",
      profile: "Profile",
      tour: "Guided Tour",
      progress: "My Progress",
      announcements: "Announcements",
      workOffers: "Work Offers",
    },
    landing: {
      eyebrow: "Empowering Women’s Self-Help Groups",
      heroTitle: "Bulk Orders. Organised Work. Fair Earnings.",
      heroSubtitle:
        "A shared platform for Self-Help Groups taking bulk orders — for garments, food products, handmade crafts, and more. Plan a fair price, track daily work, and share clear payouts with group approval.",
      primaryCta: "View Orders",
      memberPrimaryCta: "View Work Offers",
      secondaryCta: "Review Proposals",
      examplesTitle: "Built for every kind of SHG work",
      examplesSubtitle:
        "Whether your group makes garments, packaged foods, handmade crafts, or other local goods, each order brings its own units and quality checks.",
      andMoreLabel: "And more local goods",
      andMoreShort: "& More",
      categoryPills: {
        garments: "Garments",
        food: "Food Products",
        crafts: "Handmade Crafts",
        more: "& More",
      },
      andMoreDesc:
        "Any product your group produces — with flexible units like kg, litres, jars, packs, sets, or pieces.",
      howTitle: "How UNNATI works",
      howSubtitle:
        "Four simple steps from a buyer’s enquiry to group-approved pay.",
      steps: [
        {
          step: "01",
          title: "Record the order",
          description:
            "Save what the buyer wants, the quantity in your product’s own units, due date, and what needs checking.",
        },
        {
          step: "02",
          title: "Plan fair price & capacity",
          description:
            "Check real material costs, fair daily wages, and how much work your group can take comfortably.",
        },
        {
          step: "03",
          title: "Coordinate work & quality",
          description:
            "Share tasks fairly, log daily output easily, and verify each order’s custom quality checklist.",
        },
        {
          step: "04",
          title: "Explain & approve pay",
          description:
            "Show every member why they got their amount in plain words, then release pay only after group approval.",
        },
      ],
      pillarsTitle: "The Four Pillars of UNNATI",
      pillarsSubtitle:
        "Suggested prices and plans stay transparent — your group makes every final call.",
      pillars: [
        {
          id: "price",
          title: "Price Smarter",
          subtitle: "Work out material costs, a fair wage, and a clear quote before saying yes.",
          href: "/costing",
        },
        {
          id: "record",
          title: "Record Simply",
          subtitle: "Log daily work and quality checks without complicated forms or jargon.",
          href: "/work-log",
        },
        {
          id: "distribute",
          title: "Distribute Fairly",
          subtitle: "Share work by member skills, free time, and balanced load.",
          href: "/allocation",
        },
        {
          id: "pay",
          title: "Pay Transparently",
          subtitle: "Calculate and explain every member’s earnings for group approval.",
          href: "/payouts",
        },
      ],
      readinessTitle: "Order Readiness",
      readinessSubtitle:
        "Live progress, inspection results, and payout status pulled from current orders.",
      readinessDemoNote: "Demo mode active · showing sample order.",
      readinessOfflineNote: "Could not reach live backend right now. Start the API server or retry.",
      readinessEmpty: "No active orders yet. Add an order to follow progress here.",
      readinessProduction: "Work Completed",
      readinessQuality: "Quality Passed",
      readinessPayout: "Group Approval Progress",
      footerTrust:
        "Human approval at every money decision · Plain-language pay explanations · English, मराठी, हिंदी & ಕನ್ನಡ",
      footerMotto: "Together We Rise.",
    },
    placeholder: {
      ownerLabel: "Module Owner",
      routeLabel: "Route",
      statusBadge: "Workspace Ready",
      comingSoonTitle: "Ready for feature integration",
      comingSoonBody:
        "This screen shares the UNNATI theme, language switcher, role switcher, and API client.",
      backToOverview: "Back to Home",
    },
    qualityWorkflow: {
      activeOrderEyebrow: "Active Order Under Inspection",
      orderCodeLabel: "Order ID",
      batchQuantityLabel: "Batch Quantity",
      targetDispatchLabel: "Target Dispatch",
      switchOrderLabel: "Switch Active Order",
      requiredChecksBannerTitle: "Required Quality Checks for this Task",
      requiredChecksBannerSubtitle:
        "Verify every member's work against these acceptance criteria before releasing for packing and dispatch.",
      contributingMembersTitle: "Contributing Members",
      contributingMembersSubtitle:
        "Select any member below to open their dedicated two-step First-5 Pilot & Final Batch inspection.",
      inspectAction: "Inspect",
      statusBadges: {
        pending_pilot: "Pending Pilot Check",
        pilot_approved_pending_final: "Pilot Approved — Pending Final Check",
        inspection_complete: "Inspection Complete",
        rework_needed: "Rework Needed",
      },
      summaryBlockTitle: "Total Batch Summary",
      summaryBlockSubtitle:
        "Live rollup across all members contributing units to the selected order.",
      totalContributingMembersLabel: "Contributing Members",
      totalAssignedUnitsLabel: "Total Assigned Units",
      totalInspectedUnitsLabel: "Total Inspected Units",
      gradeAPassedLabel: "Grade A (Passed)",
      gradeBReworkLabel: "Grade B (Rework)",
      rejectedUnitsLabel: "Rejected",
      dispatchReadinessLabel: "Overall Dispatch Readiness Gate",
      backToAllMembers: "Back to All Members",
      memberInspectionEyebrow: "Two-Step Member Inspection",
      referenceChecksLabel: "Required Quality Checks Reference",
      sectionATitle: "Section A: First 5-Item Pilot Check (Early Guarantee)",
      sectionASubtitle:
        "Check the member's first 5 sample items against the required checkpoints before bulk production proceeds.",
      pilotSampleBadgePrefix: "First",
      pilotSampleBadgeSuffix: "sample items",
      pilotVerdictLabel: "Pilot Verdict",
      pilotNotGraded: "Not Graded Yet",
      pilotOptions: {
        grade_a: {
          title: "Grade A",
          sub: "Approved — 100% Quality",
        },
        grade_b: {
          title: "Grade B",
          sub: "Needs Rework",
        },
        rejected: {
          title: "Rejected",
          sub: "Defective — 10% Effort Stipend",
        },
      },
      pilotReworkWarning:
        "Pilot check flagged rework/defects. Add clear feedback notes or send an SMS alert so the member fixes issues before continuing bulk work.",
      sectionBTitle: "Section B: Final Batch Check (Before Dispatch)",
      sectionBSubtitle:
        "Grade completed batch units before packing and dispatch. Choose a quick verdict or fine-tune partial split counts below.",
      finalOptions: {
        grade_a: {
          title: "Grade A",
          sub: "Accept Batch",
        },
        grade_b: {
          title: "Grade B",
          sub: "Batch Rework",
        },
        rejected: {
          title: "Rejected",
          sub: "Discard Batch",
        },
      },
      splitValidationErrorPrefix:
        "Accepted + Rework + Rejected cannot exceed assigned units",
      optionalEvidenceTitle: "Optional Defect / Proof Photo",
      optionalEvidenceHint:
        "Attach a clear photo for quality or defect proof (automatically compressed above 100 KB).",
      attachPhotoBtn: "Attach Proof Photo",
      removePhotoBtn: "Remove Photo",
      photoSavedHint: "Photo will be saved to Proofs on submit.",
      liveRollupTitle: "Live Inspection Rollup & Read-Back",
      saveAndSubmitPrefix: "Save & Submit Inspection for",
      saveAndInspectNextBtn: "Save & Inspect Next Member",
      savingInspectionBtn: "Saving Inspection…",
      memberNotFoundTitle: "Member Assignment Not Found",
      memberNotFoundDesc:
        "This member does not have assigned units for the selected order.",
    },
  },
  mr: {
    brandName: "उन्नती",
    brandTagline: "महिला बचत गटांसाठी एकत्रित ऑर्डर मंच",
    mockModeBadge: "डेमो मोड",
    liveModeBadge: "लाइव्ह",
    languageLabel: "भाषा",
    roleLabel: "डेमो भूमिका",
    menuButtonLabel: "मेनू",
    moreLabel: "इतर",
    tourLabel: "सहल",
    closeLabel: "बंद करा",
    buyerViewBadge: "खरेदीदार टप्पा दृश्य",
    roles: {
      leader: "प्रमुख",
      member: "सदस्य",
      quality_checker: "गुणवत्ता तपासणीस",
    },
    roleDescriptions: {
      leader: "ऑर्डर तपासतात, दर मंजूर करतात आणि गटाचे पेमेंट खुले करतात.",
      member: "रोजचे काम नोंदवतात आणि स्वतःचे पेमेंट सोप्या भाषेत पाहतात.",
      quality_checker: "प्रत्येक ऑर्डरच्या यादीनुसार तयार मालाची तपासणी करतात.",
    },
    navGroups: {
      core: "ऑर्डर आणि पेमेंट",
      planning: "दर आणि काम वाटप",
      execution: "रोजचे काम आणि तपासणी",
    },
    nav: {
      dashboard: "मुख्यपृष्ठ",
      orders: "ऑर्डर्स",
      proposals: "प्रस्ताव",
      payouts: "पेमेंट्स",
      agents: "हालचाली",
      costing: "खर्च हिशोब",
      allocation: "काम वाटप",
      workLog: "काम नोंद",
      quality: "गुणवत्ता",
      approvals: "मंजुरी",
      evidence: "पुरावे",
      profile: "प्रोफाइल",
      tour: "मार्गदर्शक सहल",
      progress: "माझी प्रगती",
      announcements: "घोषणा",
      workOffers: "कामाच्या संधी",
    },
    landing: {
      eyebrow: "महिला बचत गट सक्षमीकरण",
      heroTitle: "मोठ्या ऑर्डर्स. सुसूत्र काम. योग्य मोबदला.",
      heroSubtitle:
        "कपडे, खाद्यपदार्थ, हस्तकला आणि इतर स्थानिक उत्पादने बनवणाऱ्या बचत गटांसाठी एक सामायिक मंच. योग्य दर ठरवा, कामाची नोंद ठेवा आणि गटाच्या संमतीने पारदर्शक पेमेंट मिळवा.",
      primaryCta: "ऑर्डर्स पहा",
      memberPrimaryCta: "कामाच्या संधी पहा",
      secondaryCta: "प्रस्ताव तपासा",
      examplesTitle: "प्रत्येक प्रकारच्या बचत गट कामासाठी",
      examplesSubtitle:
        "कपडे असोत, घरगुती खाद्यपदार्थ असोत वा हस्तकला — प्रत्येक ऑर्डर स्वतःचे एकक आणि तपासणी यादी घेऊन येते.",
      andMoreLabel: "आणि इतर स्थानिक वस्तू",
      andMoreShort: "आणि इतर",
      categoryPills: {
        garments: "कपडे",
        food: "खाद्यपदार्थ",
        crafts: "हस्तकला",
        more: "आणि इतर",
      },
      andMoreDesc:
        "तुमचा गट जे बनवतो ते सर्व — किलो, लिटर, बरण्या, पॅकेट्स, सेट किंवा नग अशा सोप्या मोजमापांसह.",
      howTitle: "उन्नती कसे काम करते",
      howSubtitle: "ऑर्डर आल्यापासून गटाने मंजूर केलेल्या पेमेंटपर्यंत चार सोपे टप्पे.",
      steps: [
        {
          step: "०१",
          title: "ऑर्डर नोंदवा",
          description:
            "खरेदीदाराची मागणी, उत्पादनाचे योग्य मोजमाप, अंतिम तारीख आणि तपासणीचे मुद्दे नोंदवा.",
        },
        {
          step: "०२",
          title: "योग्य दर आणि क्षमता तपासा",
          description:
            "कच्च्या मालाचा खर्च, रास्त मजुरी आणि गटाची काम करण्याची क्षमता यांची खात्री करा.",
        },
        {
          step: "०३",
          title: "काम आणि गुणवत्ता सांभाळा",
          description:
            "सदस्यांमध्ये कामाची योग्य वाटणी करा, रोजचे काम नोंदवा आणि तपासणी पूर्ण करा.",
        },
        {
          step: "०४",
          title: "हिशोब समजावून पेमेंट मंजूर करा",
          description:
            "प्रत्येक सदस्याला मिळालेल्या रकमेचे सोपे कारण दाखवा आणि गटाच्या संमतीने पेमेंट द्या.",
        },
      ],
      pillarsTitle: "उन्नतीचे चार आधारस्तंभ",
      pillarsSubtitle: "सर्व हिशोब पारदर्शक राहतात — अंतिम निर्णय नेहमी तुमचा गट घेतो.",
      pillars: [
        {
          id: "price",
          title: "योग्य किंमत ठरवा",
          subtitle: "कच्चा माल, रास्त मजुरी आणि नफा मोजून अचूक दर ठरवा.",
          href: "/costing",
        },
        {
          id: "record",
          title: "सोप्या पद्धतीने नोंदवा",
          subtitle: "अवघड फॉर्मशिवाय रोजचे काम आणि गुणवत्ता सहज नोंदवा.",
          href: "/work-log",
        },
        {
          id: "distribute",
          title: "समान व योग्य वाटप",
          subtitle: "कौशल्य आणि वेळेनुसार सर्व सदस्यांना काम वाटा.",
          href: "/allocation",
        },
        {
          id: "pay",
          title: "पारदर्शक पेमेंट",
          subtitle: "प्रत्येक सदस्याचा हिशोब सोप्या शब्दांत मांडा आणि गटाची संमती घ्या.",
          href: "/payouts",
        },
      ],
      readinessTitle: "ऑर्डरची सद्यस्थिती",
      readinessSubtitle: "सध्याच्या ऑर्डर्सवरून काम, गुणवत्ता आणि मंजुरीची ताजी स्थिती.",
      readinessDemoNote: "डेमो मोड सक्रिय · नमुना ऑर्डर दाखवला आहे.",
      readinessOfflineNote: "सध्या थेट बॅकएंडशी संपर्क झाला नाही. सर्व्हर तपासा किंवा पुन्हा प्रयत्न करा.",
      readinessEmpty: "अद्याप सक्रिय ऑर्डर नाही. नवीन ऑर्डर नोंदवल्यावर स्थिती येथे दिसेल.",
      readinessProduction: "पूर्ण झालेले काम",
      readinessQuality: "गुणवत्ता तपासणी पास",
      readinessPayout: "गट मंजुरी प्रगती",
      footerTrust:
        "प्रत्येक आर्थिक निर्णयावर मानवी संमती · सोप्या भाषेत पेमेंट हिशोब · English, मराठी, हिंदी व ಕನ್ನಡ",
      footerMotto: "एकत्र येऊन प्रगती करूया.",
    },
    placeholder: {
      ownerLabel: "विभाग प्रमुख",
      routeLabel: "मार्ग",
      statusBadge: "तयार",
      comingSoonTitle: "विभाग जोडण्यासाठी तयार आहे",
      comingSoonBody:
        "हा विभाग उन्नतीची मांडणी, भाषा निवड, भूमिका बदल आणि API जोडणी वापरतो.",
      backToOverview: "मुख्य पानावर जा",
    },
    qualityWorkflow: {
      activeOrderEyebrow: "तपासणीखालील सक्रिय ऑर्डर",
      orderCodeLabel: "ऑर्डर क्रमांक",
      batchQuantityLabel: "एकूण बॅच संख्या",
      targetDispatchLabel: "लक्ष्य पाठवण्याची तारीख",
      switchOrderLabel: "सक्रिय ऑर्डर बदला",
      requiredChecksBannerTitle: "या कामासाठी आवश्यक गुणवत्ता तपासण्या",
      requiredChecksBannerSubtitle:
        "पॅकिंग आणि माल पाठवण्यापूर्वी प्रत्येक सदस्याचे काम या निकषांनुसार तपासा.",
      contributingMembersTitle: "सहभागी सदस्य",
      contributingMembersSubtitle:
        "दोन-टप्प्यांची पायलट व अंतिम बॅच तपासणी उघडण्यासाठी खालील सदस्यावर क्लिक करा.",
      inspectAction: "तपासा",
      statusBadges: {
        pending_pilot: "पायलट तपासणी प्रलंबित",
        pilot_approved_pending_final: "पायलट मंजूर — अंतिम तपासणी बाकी",
        inspection_complete: "तपासणी पूर्ण",
        rework_needed: "दुरुस्ती आवश्यक",
      },
      summaryBlockTitle: "एकूण बॅच सारांश",
      summaryBlockSubtitle:
        "निवडलेल्या ऑर्डरमध्ये काम करणाऱ्या सर्व सदस्यांची एकत्रित स्थिती.",
      totalContributingMembersLabel: "सहभागी सदस्य",
      totalAssignedUnitsLabel: "एकूण नेमलेले नग",
      totalInspectedUnitsLabel: "एकूण तपासलेले नग",
      gradeAPassedLabel: "ग्रेड A (मंजूर)",
      gradeBReworkLabel: "ग्रेड B (दुरुस्ती)",
      rejectedUnitsLabel: "नाकारलेले",
      dispatchReadinessLabel: "एकूण डिस्पॅच तयारी गेट",
      backToAllMembers: "सर्व सदस्यांकडे परत जा",
      memberInspectionEyebrow: "दोन-टप्प्यांची सदस्य तपासणी",
      referenceChecksLabel: "आवश्यक गुणवत्ता निकष संदर्भ",
      sectionATitle: "विभाग A: पहिले ५ नगांची पायलट तपासणी (प्रारंभिक खात्री)",
      sectionASubtitle:
        "मोठ्या प्रमाणात उत्पादन पुढे नेण्यापूर्वी सदस्याच्या पहिल्या ५ नमुना नगांची तपासणी करा.",
      pilotSampleBadgePrefix: "पहिले",
      pilotSampleBadgeSuffix: "नमुना नग",
      pilotVerdictLabel: "पायलट निकाल",
      pilotNotGraded: "अद्याप तपासलेले नाही",
      pilotOptions: {
        grade_a: {
          title: "ग्रेड A",
          sub: "मंजूर — १००% गुणवत्ता",
        },
        grade_b: {
          title: "ग्रेड B",
          sub: "दुरुस्ती हवी",
        },
        rejected: {
          title: "नाकारलेले",
          sub: "दोषपूर्ण — १०% कष्ट मानधन",
        },
      },
      pilotReworkWarning:
        "पायलट तपासणीत दोष आढळला आहे. पुढील काम थांबवून सुधारणा करण्यासाठी सदस्याला टीप किंवा SMS पाठवा.",
      sectionBTitle: "विभाग B: अंतिम बॅच तपासणी (पाठवण्यापूर्वी)",
      sectionBSubtitle:
        "पॅकिंग व डिस्पॅचपूर्वी पूर्ण बॅचची प्रतवारी करा. झटपट पर्याय निवडा किंवा खाली भागशः संख्या बदला.",
      finalOptions: {
        grade_a: {
          title: "ग्रेड A",
          sub: "बॅच मंजूर करा",
        },
        grade_b: {
          title: "ग्रेड B",
          sub: "बॅच दुरुस्ती",
        },
        rejected: {
          title: "नाकारलेले",
          sub: "बॅच रद्द करा",
        },
      },
      splitValidationErrorPrefix:
        "मंजूर + दुरुस्ती + नाकारलेले यांची बेरीज नेमलेल्या नगांपेक्षा जास्त असू शकत नाही",
      optionalEvidenceTitle: "ऐच्छिक दोष / पुरावा फोटो",
      optionalEvidenceHint:
        "गुणवत्ता किंवा दोषाचा फोटो जोडा (१०० KB पेक्षा मोठा फोटो आपोआप संकुचित केला जातो).",
      attachPhotoBtn: "पुरावा फोटो जोडा",
      removePhotoBtn: "फोटो काढा",
      photoSavedHint: "सबमिट केल्यावर फोटो 'पुरावे' मध्ये जतन होईल.",
      liveRollupTitle: "थेट तपासणी बेरीज व निकाल वाचन",
      saveAndSubmitPrefix: "तपासणी जतन व सबमिट करा:",
      saveAndInspectNextBtn: "जतन करा आणि पुढील सदस्य तपासा",
      savingInspectionBtn: "तपासणी जतन होत आहे…",
      memberNotFoundTitle: "सदस्य काम आढळले नाही",
      memberNotFoundDesc:
        "निवडलेल्या ऑर्डरसाठी या सदस्याला अद्याप नग नेमलेले नाहीत.",
    },
  },
  hi: {
    brandName: "उन्नति",
    brandTagline: "महिला स्वयं सहायता समूहों के लिए संगठित ऑर्डर मंच",
    mockModeBadge: "डेमो मोड",
    liveModeBadge: "लाइव",
    languageLabel: "भाषा",
    roleLabel: "डेमो भूमिका",
    menuButtonLabel: "मेनू",
    moreLabel: "अन्य",
    tourLabel: "गाइड",
    closeLabel: "बंद करें",
    buyerViewBadge: "खरीदार चरण दृश्य",
    roles: {
      leader: "प्रमुख",
      member: "सदस्य",
      quality_checker: "गुणवत्ता निरीक्षक",
    },
    roleDescriptions: {
      leader: "थोक ऑर्डर देखती हैं, कीमत की पुष्टि करती हैं और समूह भुगतान खोलती हैं।",
      member: "रोज़ का काम दर्ज करती हैं और सरल शब्दों में अपनी कमाई देखती हैं।",
      quality_checker: "हर ऑर्डर की अपनी जांच सूची से तैयार माल की जांच करती हैं।",
    },
    navGroups: {
      core: "ऑर्डर और भुगतान",
      planning: "लागत और काम बंटवारा",
      execution: "दैनिक कार्य और जांच",
    },
    nav: {
      dashboard: "होम",
      orders: "ऑर्डर",
      proposals: "प्रस्ताव",
      payouts: "भुगतान",
      agents: "गतिविधि",
      costing: "लागत",
      allocation: "काम बंटवारा",
      workLog: "कार्य लॉग",
      quality: "गुणवत्ता",
      approvals: "स्वीकृति",
      evidence: "प्रमाण",
      profile: "प्रोफ़ाइल",
      tour: "गाइडेड टूर",
      progress: "मेरी प्रगति",
      announcements: "घोषणाएं",
      workOffers: "काम के प्रस्ताव",
    },
    landing: {
      eyebrow: "महिला स्वयं सहायता समूह सशक्तिकरण",
      heroTitle: "थोक ऑर्डर। व्यवस्थित काम। उचित कमाई।",
      heroSubtitle:
        "कपड़े, खाद्य उत्पाद, हस्तशिल्प और अन्य स्थानीय उत्पाद बनाने वाले समूहों के लिए एक साझा मंच। सही कीमत तय करें, काम दर्ज करें और समूह की सहमति से साफ-सुथरा भुगतान पाएं।",
      primaryCta: "ऑर्डर देखें",
      memberPrimaryCta: "काम के प्रस्ताव देखें",
      secondaryCta: "प्रस्ताव जांचें",
      examplesTitle: "हर तरह के समूह कार्य के लिए",
      examplesSubtitle:
        "चाहे आपका समूह कपड़े बनाए, अचार-मसाले या हस्तशिल्प — हर ऑर्डर अपनी इकाई और जांच सूची के साथ आता है।",
      andMoreLabel: "और अन्य स्थानीय उत्पाद",
      andMoreShort: "और अन्य",
      categoryPills: {
        garments: "कपड़े",
        food: "खाद्य उत्पाद",
        crafts: "हस्तशिल्प",
        more: "और अन्य",
      },
      andMoreDesc:
        "आपका समूह जो भी बनाए — किलो, लीटर, जार, पैकेट, सेट या पीस जैसी लचीली इकाइयों के साथ।",
      howTitle: "उन्नति कैसे काम करता है",
      howSubtitle: "ऑर्डर मिलने से लेकर समूह द्वारा स्वीकृत भुगतान तक चार आसान कदम।",
      steps: [
        {
          step: "०१",
          title: "ऑर्डर दर्ज करें",
          description:
            "खरीदार की मांग, उत्पाद की सही इकाई में मात्रा, तारीख और जरूरी जांच बिंदु दर्ज करें।",
        },
        {
          step: "०२",
          title: "सही कीमत और क्षमता देखें",
          description:
            "कच्चे माल की लागत, उचित दैनिक मजदूरी और समूह की कार्य क्षमता की जांच करें।",
        },
        {
          step: "०३",
          title: "काम और गुणवत्ता संभालें",
          description:
            "सदस्यों में काम का सही बंटवारा करें, दैनिक काम लिखें और गुणवत्ता जांच पूरी करें।",
        },
        {
          step: "०४",
          title: "हिसाब समझाकर भुगतान मंजूर करें",
          description:
            "हर सदस्य को आसान भाषा में उनकी कमाई बताएं और समूह की सहमति के बाद भुगतान जारी करें।",
        },
      ],
      pillarsTitle: "उन्नति के चार स्तंभ",
      pillarsSubtitle: "हर हिसाब पारदर्शी रहता है — अंतिम फैसला हमेशा आपका समूह लेता है।",
      pillars: [
        {
          id: "price",
          title: "समझदारी से कीमत तय करें",
          subtitle: "कच्चा माल, उचित मजदूरी और मुनाफा जोड़कर सही भाव निकालें।",
          href: "/costing",
        },
        {
          id: "record",
          title: "आसानी से दर्ज करें",
          subtitle: "बिना कठिन फॉर्म के दैनिक काम और गुणवत्ता जांच दर्ज करें।",
          href: "/work-log",
        },
        {
          id: "distribute",
          title: "न्यायपूर्ण बंटवारा",
          subtitle: "कौशल, समय और संतुलन के अनुसार सदस्यों को काम दें।",
          href: "/allocation",
        },
        {
          id: "pay",
          title: "पारदर्शी भुगतान",
          subtitle: "हर सदस्य की कमाई सरल शब्दों में समझाएं और समूह की मंजूरी लें।",
          href: "/payouts",
        },
      ],
      readinessTitle: "ऑर्डर की ताज़ा स्थिति",
      readinessSubtitle: "मौजूदा ऑर्डर से काम, गुणवत्ता और स्वीकृति की वास्तविक स्थिति।",
      readinessDemoNote: "डेमो मोड सक्रिय · नमूना ऑर्डर दिखाया गया है।",
      readinessOfflineNote: "लाइव बैकएंड से संपर्क नहीं हो पा रहा है। सर्वर जांचें या पुनः प्रयास करें।",
      readinessEmpty: "अभी कोई सक्रिय ऑर्डर नहीं है। ऑर्डर जोड़ने पर स्थिति यहां दिखेगी।",
      readinessProduction: "पूरा हुआ काम",
      readinessQuality: "गुणवत्ता पास",
      readinessPayout: "समूह स्वीकृति प्रगति",
      footerTrust:
        "हर पैसों के फैसले पर मानवीय मंजूरी · सरल भाषा में भुगतान विवरण · English, मराठी, हिंदी व ಕನ್ನಡ",
      footerMotto: "साथ बढ़ें, आगे बढ़ें।",
    },
    placeholder: {
      ownerLabel: "मॉड्यूल स्वामी",
      routeLabel: "रूट",
      statusBadge: "तैयार",
      comingSoonTitle: "एकीकरण के लिए तैयार",
      comingSoonBody:
        "यह पेज साझा उन्नति थीम, भाषा स्विचर, भूमिका स्विचर और API क्लाइंट से जुड़ा है।",
      backToOverview: "मुख्य पृष्ठ पर जाएं",
    },
    qualityWorkflow: {
      activeOrderEyebrow: "जांच के लिए सक्रिय ऑर्डर",
      orderCodeLabel: "ऑर्डर आईडी",
      batchQuantityLabel: "बैच मात्रा",
      targetDispatchLabel: "लक्ष्य डिस्पैच तिथि",
      switchOrderLabel: "सक्रिय ऑर्डर बदलें",
      requiredChecksBannerTitle: "इस कार्य के लिए आवश्यक गुणवत्ता जांच",
      requiredChecksBannerSubtitle:
        "पैकिंग और डिस्पैच से पहले प्रत्येक सदस्य के काम को इन मानदंडों पर परखें।",
      contributingMembersTitle: "योगदान करने वाले सदस्य",
      contributingMembersSubtitle:
        "दो-चरणीय पायलट और अंतिम बैच जांच खोलने के लिए किसी भी सदस्य पर क्लिक करें।",
      inspectAction: "जांचें",
      statusBadges: {
        pending_pilot: "पायलट जांच लंबित",
        pilot_approved_pending_final: "पायलट स्वीकृत — अंतिम जांच बाकी",
        inspection_complete: "जांच पूरी हुई",
        rework_needed: "सुधार आवश्यक",
      },
      summaryBlockTitle: "कुल बैच सारांश",
      summaryBlockSubtitle:
        "चयनित ऑर्डर में सभी योगदान करने वाले सदस्यों का लाइव सारांश।",
      totalContributingMembersLabel: "योगदान करने वाले सदस्य",
      totalAssignedUnitsLabel: "कुल आवंटित इकाइयां",
      totalInspectedUnitsLabel: "कुल जांची गई इकाइयां",
      gradeAPassedLabel: "ग्रेड A (पास)",
      gradeBReworkLabel: "ग्रेड B (सुधार)",
      rejectedUnitsLabel: "अस्वीकृत",
      dispatchReadinessLabel: "समग्र डिस्पैच तैयारी गेट",
      backToAllMembers: "सभी सदस्यों पर वापस जाएं",
      memberInspectionEyebrow: "दो-चरणीय सदस्य जांच",
      referenceChecksLabel: "आवश्यक गुणवत्ता जांच संदर्भ",
      sectionATitle: "खंड A: पहले 5 आइटम की पायलट जांच (प्रारंभिक गारंटी)",
      sectionASubtitle:
        "थोक उत्पादन आगे बढ़ाने से पहले सदस्य के पहले 5 नमूना आइटम आवश्यक बिंदुओं पर जांचें।",
      pilotSampleBadgePrefix: "पहले",
      pilotSampleBadgeSuffix: "नमूना आइटम",
      pilotVerdictLabel: "पायलट निर्णय",
      pilotNotGraded: "अभी ग्रेड नहीं दिया गया",
      pilotOptions: {
        grade_a: {
          title: "ग्रेड A",
          sub: "स्वीकृत — 100% गुणवत्ता",
        },
        grade_b: {
          title: "ग्रेड B",
          sub: "सुधार आवश्यक",
        },
        rejected: {
          title: "अस्वीकृत",
          sub: "खराब — 10% श्रम भत्ता",
        },
      },
      pilotReworkWarning:
        "पायलट जांच में सुधार/दोष मिला है। थोक काम जारी रखने से पहले स्पष्ट टिप्पणी जोड़ें या सदस्य को SMS भेजें।",
      sectionBTitle: "खंड B: अंतिम बैच जांच (डिस्पैच से पहले)",
      sectionBSubtitle:
        "पैकिंग और डिस्पैच से पहले शेष/पूर्ण बैच इकाइयों की जांच करें। त्वरित विकल्प चुनें या नीचे आंशिक गिनती समायोजित करें।",
      finalOptions: {
        grade_a: {
          title: "ग्रेड A",
          sub: "बैच स्वीकार करें",
        },
        grade_b: {
          title: "ग्रेड B",
          sub: "बैच सुधार",
        },
        rejected: {
          title: "अस्वीकृत",
          sub: "बैच अस्वीकार करें",
        },
      },
      splitValidationErrorPrefix:
        "स्वीकृत + सुधार + अस्वीकृत की कुल संख्या आवंटित इकाइयों से अधिक नहीं हो सकती",
      optionalEvidenceTitle: "वैकल्पिक दोष / प्रमाण फोटो",
      optionalEvidenceHint:
        "गुणवत्ता या दोष प्रमाण के लिए फोटो संलग्न करें (100 KB से ऊपर स्वतः संपीड़ित)।",
      attachPhotoBtn: "प्रमाण फोटो जोड़ें",
      removePhotoBtn: "फोटो हटाएं",
      photoSavedHint: "सबमिट करने पर फोटो 'प्रमाण' में सहेजा जाएगा।",
      liveRollupTitle: "लाइव जांच सारांश और ऑडियो वाचन",
      saveAndSubmitPrefix: "जांच सहेजें और सबमिट करें:",
      saveAndInspectNextBtn: "सहेजें और अगला सदस्य जांचें",
      savingInspectionBtn: "जांच सहेजी जा रही है…",
      memberNotFoundTitle: "सदस्य का आवंटन नहीं मिला",
      memberNotFoundDesc:
        "चयनित ऑर्डर के लिए इस सदस्य को अभी इकाइयां आवंटित नहीं हैं।",
    },
  },
  kn: {
    brandName: "ಉನ್ನತಿ",
    brandTagline: "ಮಹಿಳಾ ಸ್ವಸಹಾಯ ಸಂಘಗಳಿಗಾಗಿ ಸಂಘಟಿತ ಬೃಹತ್ ಆರ್ಡರ್‌ಗಳ ವೇದಿಕೆ",
    mockModeBadge: "ಡೆಮೋ ಮೋಡ್",
    liveModeBadge: "ಲೈವ್",
    languageLabel: "ಭಾಷೆ",
    roleLabel: "ಡೆಮೋ ಪಾತ್ರ",
    menuButtonLabel: "ಮೆನು",
    moreLabel: "ಇತರೆ",
    tourLabel: "ಮಾರ್ಗದರ್ಶಿ",
    closeLabel: "ಮುಚ್ಚಿ",
    buyerViewBadge: "ಖರೀದಿದಾರರ ಹಂತದ ನೋಟ",
    roles: {
      leader: "ನಾಯಕಿ",
      member: "ಸದಸ್ಯೆ",
      quality_checker: "ಗುಣಮಟ್ಟ ಪರಿಶೀಲಕಿ",
    },
    roleDescriptions: {
      leader: "ಬೃಹತ್ ಆರ್ಡರ್‌ಗಳನ್ನು ಪರಿಶೀಲಿಸುತ್ತಾರೆ, ದರಗಳನ್ನು ದೃಢೀಕರಿಸುತ್ತಾರೆ ಮತ್ತು ಗುಂಪಿನ ಪಾವತಿ ಅನುಮೋದನೆಯನ್ನು ತೆರೆಯುತ್ತಾರೆ.",
      member: "ದೈನಂದಿನ ಕೆಲಸದ ಉತ್ಪಾದನೆಯನ್ನು ದಾಖಲಿಸುತ್ತಾರೆ ಮತ್ತು ಸರಳ ಭಾಷೆಯಲ್ಲಿ ಪಾವತಿ ವಿವರಗಳನ್ನು ಪರಿಶೀಲಿಸುತ್ತಾರೆ.",
      quality_checker: "ಪ್ರತಿ ಆರ್ಡರ್‌ನ ಸ್ವಂತ ಪರಿಶೀಲನಾ ಪಟ್ಟಿಯನ್ನು ಬಳಸಿ ಸಿದ್ಧಪಡಿಸಿದ ಬ್ಯಾಚ್‌ಗಳನ್ನು ಪರಿಶೀಲಿಸುತ್ತಾರೆ.",
    },
    navGroups: {
      core: "ಆರ್ಡರ್ ಮತ್ತು ಪಾವತಿ ಕೇಂದ್ರ",
      planning: "ಬೆಲೆ ಮತ್ತು ಕೆಲಸ ಹಂಚಿಕೆ",
      execution: "ದೈನಂದಿನ ಕೆಲಸ ಮತ್ತು ಪರಿಶೀಲನೆ",
    },
    nav: {
      dashboard: "ಮುಖಪುಟ",
      orders: "ಆರ್ಡರ್‌ಗಳು",
      proposals: "ಪ್ರಸ್ತಾವನೆಗಳು",
      payouts: "ಪಾವತಿಗಳು",
      agents: "ಚಟುವಟಿಕೆಗಳು",
      costing: "ವೆಚ್ಚ ಲೆಕ್ಕಾಚಾರ",
      allocation: "ಕೆಲಸ ಹಂಚಿಕೆ",
      workLog: "ಕೆಲಸದ ದಾಖಲೆ",
      quality: "ಗುಣಮಟ್ಟ",
      approvals: "ಅನುಮೋದನೆಗಳು",
      evidence: "ಪುರಾವೆಗಳು",
      profile: "ಪ್ರೊಫೈಲ್",
      tour: "ಮಾರ್ಗದರ್ಶಿ ಪ್ರವಾಸ",
      progress: "ನನ್ನ ಪ್ರಗತಿ",
      announcements: "ಪ್ರಕಟಣೆಗಳು",
      workOffers: "ಕೆಲಸದ ಅವಕಾಶಗಳು",
    },
    landing: {
      eyebrow: "ಮಹಿಳಾ ಸ್ವಸಹಾಯ ಸಂಘಗಳ ಸಬಲೀಕರಣ",
      heroTitle: "ಬೃಹತ್ ಆರ್ಡರ್‌ಗಳು. ಸಂಘಟಿತ ಕೆಲಸ. ನ್ಯಾಯಯುತ ಗಳಿಕೆ.",
      heroSubtitle:
        "ಬಟ್ಟೆ, ಆಹಾರ ಉತ್ಪನ್ನಗಳು, ಕೈಕಸುಬುಗಳು ಮತ್ತು ಇತರ ಸ್ಥಳೀಯ ವಸ್ತುಗಳನ್ನು ತಯಾರಿಸುವ ಸ್ವಸಹಾಯ ಸಂಘಗಳಿಗಾಗಿ ಹಂಚಿದ ವೇದಿಕೆ. ನ್ಯಾಯಯುತ ಬೆಲೆ ನಿರ್ಧರಿಸಿ, ದೈನಂದಿನ ಕೆಲಸವನ್ನು ದಾಖಲಿಸಿ ಮತ್ತು ಗುಂಪಿನ ಒಪ್ಪಿಗೆಯೊಂದಿಗೆ ಪಾರದರ್ಶಕ ಪಾವತಿ ಪಡೆಯಿರಿ.",
      primaryCta: "ಆರ್ಡರ್‌ಗಳನ್ನು ನೋಡಿ",
      memberPrimaryCta: "ಕೆಲಸದ ಅವಕಾಶಗಳನ್ನು ನೋಡಿ",
      secondaryCta: "ಪ್ರಸ್ತಾವನೆಗಳನ್ನು ಪರಿಶೀಲಿಸಿ",
      examplesTitle: "ಪ್ರತಿ ರೀತಿಯ ಸ್ವಸಹಾಯ ಸಂಘದ ಕೆಲಸಕ್ಕೆ ಸೂಕ್ತ",
      examplesSubtitle:
        "ನಿಮ್ಮ ಸಂಘವು ಬಟ್ಟೆ, ಪ್ಯಾಕ್ ಮಾಡಿದ ಆಹಾರ ಅಥವಾ ಕೈಕಸುಬುಗಳನ್ನು ತಯಾರಿಸಿದರೂ — ಪ್ರತಿ ಆರ್ಡರ್ ತನ್ನದೇ ಆದ ಘಟಕಗಳು ಮತ್ತು ಗುಣಮಟ್ಟದ ಪರಿಶೀಲನಾ ಪಟ್ಟಿಯನ್ನು ಹೊಂದಿರುತ್ತದೆ.",
      andMoreLabel: "ಮತ್ತು ಇತರ ಸ್ಥಳೀಯ ವಸ್ತುಗಳು",
      andMoreShort: "ಮತ್ತು ಇತರೆ",
      categoryPills: {
        garments: "ಬಟ್ಟೆಗಳು",
        food: "ಆಹಾರ ಉತ್ಪನ್ನಗಳು",
        crafts: "ಕೈಕಸುಬುಗಳು",
        more: "ಮತ್ತು ಇತರೆ",
      },
      andMoreDesc:
        "ನಿಮ್ಮ ಗುಂಪು ತಯಾರಿಸುವ ಯಾವುದೇ ಉತ್ಪನ್ನ — ಕೆ.ಜಿ, ಲೀಟರ್, ಜಾರ್, ಪ್ಯಾಕ್, ಸೆಟ್ ಅಥವಾ ಪೀಸ್‌ಗಳಂತಹ ಸುಲಭ ಘಟಕಗಳೊಂದಿಗೆ.",
      howTitle: "ಉನ್ನತಿ ಹೇಗೆ ಕೆಲಸ ಮಾಡುತ್ತದೆ",
      howSubtitle: "ಖರೀದಿದಾರರ ವಿಚಾರಣೆಯಿಂದ ಗುಂಪು ಅನುಮೋದಿಸಿದ ಪಾವತಿಯವರೆಗೆ ನಾಲ್ಕು ಸರಳ ಹಂತಗಳು.",
      steps: [
        {
          step: "01",
          title: "ಆರ್ಡರ್ ದಾಖಲಿಸಿ",
          description:
            "ಖರೀದಿದಾರರಿಗೆ ಏನು ಬೇಕು, ನಿಮ್ಮ ಉತ್ಪನ್ನದ ಘಟಕಗಳಲ್ಲಿ ಪ್ರಮಾಣ, ಕೊನೆಯ ದಿನಾಂಕ ಮತ್ತು ಪರಿಶೀಲಿಸಬೇಕಾದ ಅಂಶಗಳನ್ನು ಉಳಿಸಿ.",
        },
        {
          step: "02",
          title: "ನ್ಯಾಯಯುತ ಬೆಲೆ ಮತ್ತು ಸಾಮರ್ಥ್ಯ ಯೋಜಿಸಿ",
          description:
            "ನಿಜವಾದ ಕಚ್ಚಾ ಸಾಮಗ್ರಿ ವೆಚ್ಚ, ನ್ಯಾಯಯುತ ದೈನಂದಿನ ಕೂಲಿ ಮತ್ತು ನಿಮ್ಮ ಸಂಘವು ಸುಲಭವಾಗಿ ನಿಭಾಯಿಸಬಹುದಾದ ಕೆಲಸವನ್ನು ಪರಿಶೀಲಿಸಿ.",
        },
        {
          step: "03",
          title: "ಕೆಲಸ ಮತ್ತು ಗುಣಮಟ್ಟವನ್ನು ಸಂಯೋಜಿಸಿ",
          description:
            "ಸದಸ್ಯರಿಗೆ ಕೆಲಸವನ್ನು ನ್ಯಾಯಯುತವಾಗಿ ಹಂಚಿ, ದೈನಂದಿನ ಉತ್ಪಾದನೆಯನ್ನು ಸುಲಭವಾಗಿ ದಾಖಲಿಸಿ ಮತ್ತು ಪ್ರತಿ ಆರ್ಡರ್‌ನ ಗುಣಮಟ್ಟವನ್ನು ದೃಢೀಕರಿಸಿ.",
        },
        {
          step: "04",
          title: "ಲೆಕ್ಕ ವಿವರಿಸಿ ಪಾವತಿ ಅನುಮೋದಿಸಿ",
          description:
            "ಪ್ರತಿ ಸದಸ್ಯರಿಗೆ ಅವರ ಮೊತ್ತ ಹೇಗೆ ಬಂದಿತು ಎಂದು ಸರಳ ಪದಗಳಲ್ಲಿ ತೋರಿಸಿ ಮತ್ತು ಗುಂಪಿನ ಅನುಮೋದನೆಯ ನಂತರವೇ ಪಾವತಿ ಬಿಡುಗಡೆ ಮಾಡಿ.",
        },
      ],
      pillarsTitle: "ಉನ್ನತಿಯ ನಾಲ್ಕು ಆಧಾರಸ್ತಂಭಗಳು",
      pillarsSubtitle: "ಸೂಚಿಸಿದ ಬೆಲೆ ಮತ್ತು ಯೋಜನೆಗಳು ಪಾರದರ್ಶಕವಾಗಿರುತ್ತವೆ — ಅಂತಿಮ ನಿರ್ಧಾರ ಯಾವಾಗಲೂ ನಿಮ್ಮ ಸಂಘದ್ದಾಗಿರುತ್ತದೆ.",
      pillars: [
        {
          id: "price",
          title: "ಬುದ್ಧಿವಂತಿಕೆಯಿಂದ ಬೆಲೆ ನಿಗದಿಪಡಿಸಿ",
          subtitle: "ಒಪ್ಪಿಕೊಳ್ಳುವ ಮೊದಲು ಕಚ್ಚಾ ಸಾಮಗ್ರಿ ವೆಚ್ಚ, ನ್ಯಾಯಯುತ ಕೂಲಿ ಮತ್ತು ಸ್ಪಷ್ಟ ದರವನ್ನು ಲೆಕ್ಕಹಾಕಿ.",
          href: "/costing",
        },
        {
          id: "record",
          title: "ಸರಳವಾಗಿ ದಾಖಲಿಸಿ",
          subtitle: "ಸಂಕೀರ್ಣ ಫಾರ್ಮ್‌ಗಳಿಲ್ಲದೆ ದೈನಂದಿನ ಕೆಲಸ ಮತ್ತು ಗುಣಮಟ್ಟದ ಪರಿಶೀಲನೆಗಳನ್ನು ದಾಖಲಿಸಿ.",
          href: "/work-log",
        },
        {
          id: "distribute",
          title: "ನ್ಯಾಯಯುತವಾಗಿ ಹಂಚಿ",
          subtitle: "ಸದಸ್ಯರ ಕೌಶಲ್ಯ, ಬಿಡುವಿನ ಸಮಯ ಮತ್ತು ಸಮತೋಲಿತ ಕೆಲಸದ ಆಧಾರದ ಮೇಲೆ ಹಂಚಿಕೆ ಮಾಡಿ.",
          href: "/allocation",
        },
        {
          id: "pay",
          title: "ಪಾರದರ್ಶಕವಾಗಿ ಪಾವತಿಸಿ",
          subtitle: "ಪ್ರತಿ ಸದಸ್ಯರ ಗಳಿಕೆಯನ್ನು ಲೆಕ್ಕಹಾಕಿ ವಿವರಿಸಿ ಮತ್ತು ಗುಂಪಿನ ಅನುಮೋದನೆ ಪಡೆಯಿರಿ.",
          href: "/payouts",
        },
      ],
      readinessTitle: "ಆರ್ಡರ್ ಸಿದ್ಧತಾ ಸ್ಥಿತಿ",
      readinessSubtitle: "ಪ್ರಸ್ತುತ ಆರ್ಡರ್‌ಗಳಿಂದ ನೇರ ಪ್ರಗತಿ, ಪರಿಶೀಲನಾ ಫಲಿತಾಂಶಗಳು ಮತ್ತು ಪಾವತಿ ಸ್ಥಿತಿ.",
      readinessDemoNote: "ಡೆಮೋ ಮೋಡ್ ಸಕ್ರಿಯವಾಗಿದೆ · ಮಾದರಿ ಆರ್ಡರ್ ತೋರಿಸಲಾಗುತ್ತಿದೆ.",
      readinessOfflineNote: "ಈಗ ಲೈವ್ ಬ್ಯಾಕೆಂಡ್ ಸಂಪರ್ಕಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. API ಸರ್ವರ್ ಪರಿಶೀಲಿಸಿ ಅಥವಾ ಮರುಪ್ರಯತ್ನಿಸಿ.",
      readinessEmpty: "ಇನ್ನೂ ಯಾವುದೇ ಸಕ್ರಿಯ ಆರ್ಡರ್‌ಗಳಿಲ್ಲ. ಪ್ರಗತಿಯನ್ನು ಇಲ್ಲಿ ನೋಡಲು ಆರ್ಡರ್ ಸೇರಿಸಿ.",
      readinessProduction: "ಪೂರ್ಣಗೊಂಡ ಕೆಲಸ",
      readinessQuality: "ಗುಣಮಟ್ಟ ತೇರ್ಗಡೆ",
      readinessPayout: "ಗುಂಪು ಅನುಮೋದನೆ ಪ್ರಗತಿ",
      footerTrust:
        "ಪ್ರತಿ ಹಣಕಾಸಿನ ನಿರ್ಧಾರದಲ್ಲೂ ಮಾನವ ಅನುಮೋದನೆ · ಸರಳ ಭಾಷೆಯಲ್ಲಿ ಪಾವತಿ ವಿವರಣೆ · English, मराठी, हिंदी & ಕನ್ನಡ",
      footerMotto: "ಒಟ್ಟಾಗಿ ಬೆಳೆಯೋಣ, ಮುಂದೆ ಸಾಗೋಣ.",
    },
    placeholder: {
      ownerLabel: "ವಿಭಾಗದ ಮುಖ್ಯಸ್ಥರು",
      routeLabel: "ಮಾರ್ಗ",
      statusBadge: "ಸಿದ್ಧವಾಗಿದೆ",
      comingSoonTitle: "ಸಂಯೋಜನೆಗೆ ಸಿದ್ಧವಾಗಿದೆ",
      comingSoonBody:
        "ಈ ಪುಟವು ಉನ್ನತಿ ವಿನ್ಯಾಸ, ಭಾಷೆ ಬದಲಾವಣೆ, ಪಾತ್ರ ಬದಲಾವಣೆ ಮತ್ತು API ಕ್ಲೈಂಟ್‌ನೊಂದಿಗೆ ಸಂಪರ್ಕ ಹೊಂದಿದೆ.",
      backToOverview: "ಮುಖಪುಟಕ್ಕೆ ಹಿಂತಿರುಗಿ",
    },
    qualityWorkflow: {
      activeOrderEyebrow: "ಪರಿಶೀಲನೆಯಲ್ಲಿರುವ ಸಕ್ರಿಯ ಆರ್ಡರ್",
      orderCodeLabel: "ಆರ್ಡರ್ ಸಂಖ್ಯೆ",
      batchQuantityLabel: "ಬ್ಯಾಚ್ ಪ್ರಮಾಣ",
      targetDispatchLabel: "ಗುರಿ ರವಾನೆ ದಿನಾಂಕ",
      switchOrderLabel: "ಸಕ್ರಿಯ ಆರ್ಡರ್ ಬದಲಾಯಿಸಿ",
      requiredChecksBannerTitle: "ಈ ಕೆಲಸಕ್ಕೆ ಅಗತ್ಯವಿರುವ ಗುಣಮಟ್ಟದ ಪರಿಶೀಲನೆಗಳು",
      requiredChecksBannerSubtitle:
        "ಪ್ಯಾಕಿಂಗ್ ಮತ್ತು ರವಾನೆಗೆ ಬಿಡುಗಡೆ ಮಾಡುವ ಮೊದಲು ಪ್ರತಿ ಸದಸ್ಯರ ಕೆಲಸವನ್ನು ಈ ಮಾನದಂಡಗಳ ಪ್ರಕಾರ ಪರಿಶೀಲಿಸಿ.",
      contributingMembersTitle: "ಭಾಗವಹಿಸುವ ಸದಸ್ಯರು",
      contributingMembersSubtitle:
        "ಮೊದಲ 5 ಪೈಲಟ್ ಮತ್ತು ಅಂತಿಮ ಬ್ಯಾಚ್ ಪರಿಶೀಲನೆಯನ್ನು ತೆರೆಯಲು ಕೆಳಗಿನ ಸದಸ್ಯರನ್ನು ಆಯ್ಕೆಮಾಡಿ.",
      inspectAction: "ಪರಿಶೀಲಿಸಿ",
      statusBadges: {
        pending_pilot: "ಪೈಲಟ್ ಪರಿಶೀಲನೆ ಬಾಕಿ ಇದೆ",
        pilot_approved_pending_final: "ಪೈಲಟ್ ಅನುಮೋದಿತ — ಅಂತಿಮ ಪರಿಶೀಲನೆ ಬಾಕಿ",
        inspection_complete: "ಪರಿಶೀಲನೆ ಪೂರ್ಣಗೊಂಡಿದೆ",
        rework_needed: "ದುರಸ್ತಿ ಅಗತ್ಯವಿದೆ",
      },
      summaryBlockTitle: "ಒಟ್ಟು ಬ್ಯಾಚ್ ಸಾರಾಂಶ",
      summaryBlockSubtitle:
        "ಆಯ್ಕೆಮಾಡಿದ ಆರ್ಡರ್‌ಗೆ ಘಟಕಗಳನ್ನು ನೀಡುತ್ತಿರುವ ಎಲ್ಲಾ ಸದಸ್ಯರ ನೇರ ಸಾರಾಂಶ.",
      totalContributingMembersLabel: "ಭಾಗವಹಿಸುವ ಸದಸ್ಯರು",
      totalAssignedUnitsLabel: "ಒಟ್ಟು ನಿಯೋಜಿತ ಘಟಕಗಳು",
      totalInspectedUnitsLabel: "ಒಟ್ಟು ಪರಿಶೀಲಿಸಿದ ಘಟಕಗಳು",
      gradeAPassedLabel: "ಗ್ರೇಡ್ A (ತೇರ್ಗಡೆ)",
      gradeBReworkLabel: "ಗ್ರೇಡ್ B (ದುರಸ್ತಿ)",
      rejectedUnitsLabel: "ತಿರಸ್ಕೃತ",
      dispatchReadinessLabel: "ಒಟ್ಟು ರವಾನೆ ಸಿದ್ಧತಾ ಗೇಟ್",
      backToAllMembers: "ಎಲ್ಲಾ ಸದಸ್ಯರಿಗೆ ಹಿಂತಿರುಗಿ",
      memberInspectionEyebrow: "ಎರಡು-ಹಂತದ ಸದಸ್ಯ ಪರಿಶೀಲನೆ",
      referenceChecksLabel: "ಅಗತ್ಯ ಗುಣಮಟ್ಟದ ಪರಿಶೀಲನಾ ಉಲ್ಲೇಖ",
      sectionATitle: "ವಿಭಾಗ A: ಮೊದಲ 5 ವಸ್ತುಗಳ ಪೈಲಟ್ ಪರಿಶೀಲನೆ (ಆರಂಭಿಕ ಖಾತರಿ)",
      sectionASubtitle:
        "ಬೃಹತ್ ಉತ್ಪಾದನೆ ಮುಂದುವರಿಯುವ ಮೊದಲು ಸದಸ್ಯರ ಮೊದಲ 5 ಮಾದರಿ ವಸ್ತುಗಳನ್ನು ಅಗತ್ಯ ಹಂತಗಳಲ್ಲಿ ಪರಿಶೀಲಿಸಿ.",
      pilotSampleBadgePrefix: "ಮೊದಲ",
      pilotSampleBadgeSuffix: "ಮಾದರಿ ವಸ್ತುಗಳು",
      pilotVerdictLabel: "ಪೈಲಟ್ ತೀರ್ಪು",
      pilotNotGraded: "ಇನ್ನೂ ಶ್ರೇಣಿ ನೀಡಿಲ್ಲ",
      pilotOptions: {
        grade_a: {
          title: "ಗ್ರೇಡ್ A",
          sub: "ಅನುಮೋದಿತ — 100% ಗುಣಮಟ್ಟ",
        },
        grade_b: {
          title: "ಗ್ರೇಡ್ B",
          sub: "ದುರಸ್ತಿ ಅಗತ್ಯವಿದೆ",
        },
        rejected: {
          title: "ತಿರಸ್ಕೃತ",
          sub: "ದೋಷಪೂರಿತ — 10% ಶ್ರಮ ಭತ್ಯೆ",
        },
      },
      pilotReworkWarning:
        "ಪೈಲಟ್ ಪರಿಶೀಲನೆಯಲ್ಲಿ ದೋಷ ಕಂಡುಬಂದಿದೆ. ಬೃಹತ್ ಕೆಲಸ ಮುಂದುವರಿಸುವ ಮೊದಲು ಸ್ಪಷ್ಟ ಟಿಪ್ಪಣಿ ಸೇರಿಸಿ ಅಥವಾ SMS ಕಳುಹಿಸಿ.",
      sectionBTitle: "ವಿಭಾಗ B: ಅಂತಿಮ ಬ್ಯಾಚ್ ಪರಿಶೀಲನೆ (ರವಾನೆಗೆ ಮುನ್ನ)",
      sectionBSubtitle:
        "ಪ್ಯಾಕಿಂಗ್ ಮತ್ತು ರವಾನೆಗೆ ಮುನ್ನ ಬ್ಯಾಚ್ ಘಟಕಗಳನ್ನು ಶ್ರೇಣೀಕರಿಸಿ. ತ್ವರಿತ ಆಯ್ಕೆ ಬಳಸಿ ಅಥವಾ ಕೆಳಗೆ ವಿಭಜಿತ ಸಂಖ್ಯೆಗಳನ್ನು ಸರಿಹೊಂದಿಸಿ.",
      finalOptions: {
        grade_a: {
          title: "ಗ್ರೇಡ್ A",
          sub: "ಬ್ಯಾಚ್ ಅಂಗೀಕರಿಸಿ",
        },
        grade_b: {
          title: "ಗ್ರೇಡ್ B",
          sub: "ಬ್ಯಾಚ್ ದುರಸ್ತಿ",
        },
        rejected: {
          title: "ತಿರಸ್ಕೃತ",
          sub: "ಬ್ಯಾಚ್ ತಿರಸ್ಕರಿಸಿ",
        },
      },
      splitValidationErrorPrefix:
        "ಅಂಗೀಕೃತ + ದುರಸ್ತಿ + ತಿರಸ್ಕೃತ ಸಂಖ್ಯೆ ನಿಯೋಜಿತ ಘಟಕಗಳಿಗಿಂತ ಹೆಚ್ಚಾಗಬಾರದು",
      optionalEvidenceTitle: "ಐಚ್ಛಿಕ ದೋಷ / ಪುರಾವೆ ಫೋಟೋ",
      optionalEvidenceHint:
        "ಗುಣಮಟ್ಟ ಅಥವಾ ದೋಷದ ಪುರಾವೆಗಾಗಿ ಫೋಟೋ ಲಗತ್ತಿಸಿ (100 KB ಗಿಂತ ಹೆಚ್ಚಿದ್ದರೆ ಸ್ವಯಂಚಾಲಿತವಾಗಿ ಸಂಕುಚಿತಗೊಳ್ಳುತ್ತದೆ).",
      attachPhotoBtn: "ಪುರಾವೆ ಫೋಟೋ ಸೇರಿಸಿ",
      removePhotoBtn: "ಫೋಟೋ ತೆಗೆಯಿರಿ",
      photoSavedHint: "ಸಲ್ಲಿಸಿದ ನಂತರ ಫೋಟೋ 'ಪುರಾವೆಗಳು' ವಿಭಾಗದಲ್ಲಿ ಉಳಿಯುತ್ತದೆ.",
      liveRollupTitle: "ನೇರ ಪರಿಶೀಲನೆ ಸಾರಾಂಶ ಮತ್ತು ಧ್ವನಿ ವಾಚನ",
      saveAndSubmitPrefix: "ಪರಿಶೀಲನೆ ಉಳಿಸಿ ಮತ್ತು ಸಲ್ಲಿಸಿ:",
      saveAndInspectNextBtn: "ಉಳಿಸಿ ಮತ್ತು ಮುಂದಿನ ಸದಸ್ಯರನ್ನು ಪರಿಶೀಲಿಸಿ",
      savingInspectionBtn: "ಪರಿಶೀಲನೆ ಉಳಿಸಲಾಗುತ್ತಿದೆ…",
      memberNotFoundTitle: "ಸದಸ್ಯರ ನಿಯೋಜನೆ ಕಂಡುಬಂದಿಲ್ಲ",
      memberNotFoundDesc:
        "ಆಯ್ಕೆಮಾಡಿದ ಆರ್ಡರ್‌ಗಾಗಿ ಈ ಸದಸ್ಯರಿಗೆ ಇನ್ನೂ ಘಟಕಗಳನ್ನು ನಿಯೋಜಿಸಲಾಗಿಲ್ಲ.",
    },
  },
} as const;

export type TranslationDictionary = (typeof dictionaries)["en"];

interface I18nContextValue {
  locale: Locale;
  setLocale: (next: Locale) => void;
  t: TranslationDictionary;
}

const STORAGE_KEY = "unnati_locale";

function isValidLocale(value: string): value is Locale {
  return value === "en" || value === "mr" || value === "hi" || value === "kn";
}

const I18nContext = createContext<I18nContextValue | undefined>(undefined);

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocale] = usePersistedSetting<Locale>(
    STORAGE_KEY,
    "en",
    isValidLocale
  );

  useEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.lang = locale;
    }
  }, [locale]);

  const value = useMemo<I18nContextValue>(
    () => ({
      locale,
      setLocale,
      t: dictionaries[locale] as TranslationDictionary,
    }),
    [locale, setLocale]
  );

  return React.createElement(I18nContext.Provider, { value }, children);
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error("useI18n must be used within an I18nProvider");
  }
  return ctx;
}
