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
    ],
    excerpt:
      "Unskilled: ₹420/day (₹52.50/hr); Semi-skilled: ₹480/day (₹60.00/hr); Skilled: ₹540/day (₹67.50/hr) based on an 8-hour workday (MH-MWA-2026-GARMENT-Z2).",
    answerEn:
      "Under MH-MWA-2026-GARMENT-Z2 (Zone II), the statutory daily wage floors (8-hour day) are ₹420.00/day for unskilled helpers, ₹480.00/day for semi-skilled workers, and ₹540.00/day for skilled tailors/cutters. UNNATI's Fair-Cost Calculator warns automatically if effective daily labour falls below these floors.",
    answerMr:
      "MH-MWA-2026-GARMENT-Z2 नुसार ८ तासांच्या दिवसासाठी किमान वेतन दर: अकुशल ₹४२०/दिन, अर्ध-कुशल ₹४८०/दिन आणि कुशल ₹५४०/दिन. मजुरी यापेक्षा कमी असल्यास फेअर-कॉस्ट कॅल्क्युलेटर चेतावणी देतो.",
    answerHi:
      "MH-MWA-2026-GARMENT-Z2 के अनुसार 8 घंटे के कार्यदिवस के लिए न्यूनतम दैनिक मजदूरी: अकुशल ₹420/दिन, अर्ध-कुशल ₹480/दिन और कुशल ₹540/दिन है। इससे कम मजदूरी होने पर फेयर-कॉस्ट कैलकुलेटर चेतावनी देता है।",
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
      "मंजुरी",
      "कोरम",
      "होय",
      "नाही",
      "सहमति",
      "हां",
      "नहीं",
    ],
    excerpt:
      "Silence is never consent: A quote or payout passes only when strictly >50% of eligible members explicitly reply YES or 1 within the approval window. Non-replies and expired windows never auto-approve.",
    answerEn:
      "Silence is never consent. Approvals require strictly more than 50% (>50% majority) explicit YES replies from eligible members via app or SMS ('YES' or '1' to approve, 'NO' or '2' to reject). Unclear messages, non-replies, or expired windows never auto-approve.",
    answerMr:
      "मौन म्हणजे कधीही संमती नाही. मंजुरीसाठी पात्र सदस्यांपैकी ५०% पेक्षा जास्त सदस्यांनी अ‍ॅप किंवा SMS ('YES' / '1' / 'होय') द्वारे स्पष्ट संमती देणे आवश्यक आहे. उत्तर न दिल्यास प्रस्ताव मंजूर होत नाही.",
    answerHi:
      "चुप्पी को कभी सहमति नहीं माना जाता। मंजूरी के लिए पात्र सदस्यों में से 50% से अधिक द्वारा ऐप या SMS ('YES' / '1' / 'हां') से स्पष्ट स्वीकृति जरूरी है। जवाब न देने या समय समाप्त होने पर स्वतः मंजूरी नहीं होती।",
  },
  {
    doc_id: "doc_group_rules",
    title: "Savitribai Mahila Bachat Gat — Group Governance & Payout Rules",
    doc_type: "group_rules",
    section: "Quality, Rework & Payout Calculation Rules",
    keywords: [
      "payout",
      "rework",
      "rejected",
      "accepted",
      "deduction",
      "stepper",
      "buyer",
      "paid",
      "dispute",
      "पेमेंट",
      "पैसे",
      "पुनर्काम",
      "भुगतान",
      "गुणवत्ता",
    ],
    excerpt:
      "Member piece-rate payouts are calculated strictly from Grade A accepted units. Payout release unlocks only after: Work done → Quality passed → Buyer paid → Group quorum approved.",
    answerEn:
      "Member payouts are calculated strictly from Grade A accepted units—rework or rejected items never count toward payout until fixed and re-approved. Final payout release requires all 4 gates: Work Done, Quality Passed, Buyer Paid, and Group Quorum Approved.",
    answerMr:
      "सदस्यांचा मोबदला फक्त तपासणीत मंजूर झालेल्या (Grade A) नगांवर मोजला जातो. पुनर्काम दुरुस्त होईपर्यंत पेमेंटमध्ये धरले जात नाही. पेमेंटसाठी ४ टप्पे पूर्ण होणे आवश्यक आहे: काम पूर्ण → गुणवत्ता मंजूर → खरेदीदाराचे पेमेंट → गटाची मंजुरी.",
    answerHi:
      "सदस्यों का भुगतान केवल जांच में पास (Grade A) इकाइयों पर गिना जाता है। रीवर्क या अस्वीकृत इकाइयाँ सुधार व पुनः जांच के बाद ही गिनी जाती हैं। भुगतान जारी होने के लिए 4 चरण पूरे होने जरूरी हैं: काम पूरा → गुणवत्ता पास → खरीदार भुगतान → समूह स्वीकृति।",
  },
  {
    doc_id: "doc_group_rules",
    title: "Savitribai Mahila Bachat Gat — Group Governance & Payout Rules",
    doc_type: "group_rules",
    section: "Fair Work Allocation Weights & Capacity Safety",
    keywords: [
      "allocation",
      "fairness",
      "skill",
      "capacity",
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
    ],
    excerpt:
      "Default allocation weighting is 40% skill match, 35% available capacity, and 25% workload balance. No member can exceed remaining capacity, and leader edits are audit-logged.",
    answerEn:
      "UNNATI distributes work using a 40% skill match, 35% available capacity, and 25% workload-balance weighting. Members without the required skill or with zero remaining capacity are safely excluded, and every leader adjustment is saved to the audit log.",
    answerMr:
      "काम वाटपासाठी ४०% कौशल्य, ३५% उपलब्ध क्षमता आणि २५% समान भार हे प्रमाण वापरले जाते. क्षमतेपेक्षा जास्त काम दिले जात नाही आणि प्रमुखांचे सर्व बदल ऑडिट लॉगमध्ये नोंदवले जातात.",
    answerHi:
      "कार्य बंटवारे में 40% कौशल मिलान, 35% उपलब्ध क्षमता और 25% कार्यभार संतुलन का उपयोग होता है। किसी सदस्य को उसकी शेष क्षमता से अधिक काम नहीं दिया जाता और हर बदलाव ऑडिट लॉग में दर्ज होता है।",
  },
  {
    doc_id: "doc_buyer_spec_cotton_bags",
    title: "Buyer Specification — 100 Cotton Tote Garment Bags (Sahyadri Retail)",
    doc_type: "buyer_spec",
    section: "Quality Checkpoints & Packaging Standards",
    keywords: [
      "quality",
      "tote",
      "bag",
      "cotton",
      "canvas",
      "gsm",
      "240",
      "spi",
      "stitch",
      "overlock",
      "strap",
      "packaging",
      "dispatch",
      "गुणवत्ता",
      "पिशवी",
      "टाके",
      "सिलाई",
    ],
    excerpt:
      "240 GSM organic cotton canvas, 10+ SPI stitching, overlocked raw edges, 5 kg strap pull test on 1/20 bags, steam-pressed, bundled in 10s with kraft wrap and batch tag.",
    answerEn:
      "Standard garment tote checkpoints require 240 GSM cotton canvas, minimum 10 stitches per inch (SPI), overlocked inner seams, a 5 kg strap pull test (1 sample per 20 bags), and bundles of 10 wrapped in kraft paper with batch tags. Dispatch unlocks only when Grade A accepted units match the full order.",
    answerMr:
      "कापडी पिशव्यांच्या तपासणीसाठी २४० GSM कापड, किमान १० टाके प्रति इंच (SPI), ओव्हरलॉक शिलाई, ५ किलो पट्ट्याची ताण तपासणी आणि १० च्या गठ्ठ्यांत क्राफ्ट पेपर पॅकिंग आवश्यक आहे.",
    answerHi:
      "कपड़े के थैलों की गुणवत्ता जांच के लिए 240 GSM कैनवास, न्यूनतम 10 टांके प्रति इंच (SPI), ओवरलॉक सिलाई, 5 किलो स्ट्रैप पुल टेस्ट और 10-10 के बंडल में पैकिंग जरूरी है।",
  },
  {
    doc_id: "doc_faq_mr_hi",
    title: "UNNATI Marathi & Hindi How-To FAQ (बचत गट मार्गदर्शक)",
    doc_type: "faq",
    section: "Offline Queue, Voice Intake & Pricing Markup vs Margin",
    keywords: [
      "offline",
      "sync",
      "duplicate",
      "idempotency",
      "voice",
      "markup",
      "margin",
      "costing",
      "price",
      "ऑफलाइन",
      "आवाज",
      "सिंक",
      "खर्च",
      "कीमत",
    ],
    excerpt:
      "Offline entries show 'Saved offline' and sync once per idempotency key when back online. Costing separates Markup (% on cost) from Margin (% of selling price) and flags below-cost buyer offers.",
    answerEn:
      "Work logs, cost snapshots, and allocations recorded without internet are saved locally with an idempotency key ('Saved offline') and sync once automatically when online. In Costing, Markup is % added on top of cost, while Margin is profit divided by selling price—and any offer below total cost triggers a red loss warning.",
    answerMr:
      "इंटरनेट नसताना केलेली नोंद 'Saved offline' म्हणून फोनमध्ये जतन होते आणि नेटवर्क आल्यावर दुहेरी न होता एकदाच सिंक होते. खर्च हिशोबात मार्कअप (खर्चावर %) आणि मार्जिन (विक्रीवर %) वेगळे दाखवले जातात.",
    answerHi:
      "बिना इंटरनेट दर्ज डेटा 'Saved offline' के रूप में सुरक्षित रहता है और नेटवर्क आने पर बिना दोहराव के एक बार सिंक होता है। लागत कैलकुलेटर में मार्कअप (लागत पर %) और मार्जिन (बिक्री मूल्य पर %) अलग-अलग दिखते हैं।",
  },
];

export function queryMockRag(params: {
  query: string;
  topK?: number;
  docType?: string;
  language?: "en" | "mr" | "hi";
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
          : "Please ask a question about minimum wage floors, quality rules, costing, or group approvals.",
      citations: [],
      matches: [],
    };
  }

  const tokens = q.split(/[\s,?.!।]+/).filter((t) => t.length >= 2);
  const candidates = POLICY_CHUNKS.filter(
    (c) => !params.docType || params.docType === "all" || c.doc_type === params.docType
  );

  const scored = candidates
    .map((chunk) => {
      let hits = 0;
      for (const kw of chunk.keywords) {
        if (q.includes(kw.toLowerCase())) {
          hits += 2;
        } else if (tokens.some((tok) => kw.toLowerCase().includes(tok) || tok.includes(kw.toLowerCase()))) {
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

  if (scored.length === 0) {
    return {
      query: params.query,
      found: false,
      answer:
        lang === "mr"
          ? "उपलब्ध SHG दस्तऐवजांमध्ये या प्रश्नाचे थेट उत्तर सापडले नाही. कृपया किमान वेतन (₹४८०/दिन), कोरम नियम, गुणवत्ता निकष किंवा ऑफलाइन सिंकबद्दल विचारा."
          : lang === "hi"
          ? "उपलब्ध SHG दस्तावेज़ों में इस प्रश्न का सीधा उत्तर नहीं मिला। कृपया न्यूनतम मजदूरी (₹480/दिन), कोरम नियम, गुणवत्ता मानक या ऑफ़लाइन सिंक के बारे में पूछें।"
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
