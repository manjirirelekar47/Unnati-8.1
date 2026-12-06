import { formatInrAmount, formatInrAmountsInText } from "./format";
import type { Locale } from "@/lib/i18n";
import type { AgentEvent, AgentEventStatus } from "@/types/api";

export type AgentFilterCategory =
  | "all"
  | "approval"
  | "orders"
  | "routine";

export interface PresentedAgentEvent {
  agentLabel: string;
  title: string;
  explanation: string;
  category: Exclude<AgentFilterCategory, "all">;
  rawAgent: string;
  rawEventType: string;
  rawToolName?: string;
  rawToolStatus?: string;
  rawRunId?: string;
}

const AGENT_NAMES: Record<string, Record<Locale, string>> = {
  supervisor: {
    en: "Order Coordinator",
    mr: "ऑर्डर समन्वयक",
    hi: "ऑर्डर समन्वयक",
  },
  monitor: {
    en: "Deadline & Risk Watch",
    mr: "वेळ व धोका तपासणी",
    hi: "समय और जोखिम जांच",
  },
  critic: {
    en: "Safety & Number Checker",
    mr: "सुरक्षा व आकडे तपासणी",
    hi: "सुरक्षा और संख्या जांच",
  },
  pricing: {
    en: "Pricing Helper",
    mr: "किंमत सहाय्यक",
    hi: "मूल्य सहायक",
  },
  allocation: {
    en: "Work Distribution Helper",
    mr: "काम वाटप सहाय्यक",
    hi: "कार्य वितरण सहायक",
  },
  quality: {
    en: "Quality Helper",
    mr: "गुणवत्ता तपासणी",
    hi: "गुणवत्ता जांच सहायक",
  },
  "quality monitor": {
    en: "Quality Helper",
    mr: "गुणवत्ता तपासणी",
    hi: "गुणवत्ता जांच सहायक",
  },
  payout: {
    en: "Payout Explainer",
    mr: "मोबदला स्पष्टीकरण",
    hi: "भुगतान विवरण",
  },
  intake: {
    en: "Voice & Order Helper",
    mr: "आवाज व नोंद सहाय्यक",
    hi: "आवाज़ और ऑर्डर सहायक",
  },
  "proposal gate": {
    en: "Group Approval",
    mr: "गट मंजुरी",
    hi: "समूह मंजूरी",
  },
  "approval helper": {
    en: "Group Approval",
    mr: "गट मंजुरी",
    hi: "समूह मंजूरी",
  },
  "costing helper": {
    en: "Pricing Helper",
    mr: "किंमत सहाय्यक",
    hi: "मूल्य सहायक",
  },
  "order monitor": {
    en: "Deadline & Risk Watch",
    mr: "वेळ व धोका तपासणी",
    hi: "समय और जोखिम जांच",
  },
  "payout helper": {
    en: "Payout Explainer",
    mr: "मोबदला स्पष्टीकरण",
    hi: "भुगतान विवरण",
  },
};

function normalizeAgentKey(event: AgentEvent): string {
  const metaKey = event.metadata?.agent_key;
  if (typeof metaKey === "string" && metaKey.trim()) {
    return metaKey.trim().toLowerCase();
  }
  return (event.agentName || "supervisor").trim().toLowerCase();
}

function normalizeEventType(event: AgentEvent): string {
  const metaKind = event.metadata?.event_kind;
  if (typeof metaKind === "string" && metaKind.trim()) {
    return metaKind.trim().toLowerCase();
  }
  if (event.eventType && event.eventType.trim()) {
    return event.eventType.trim().toLowerCase();
  }
  const titleLower = (event.stepTitle || "").trim().toLowerCase();
  if (titleLower.includes("workflow started")) return "workflow_started";
  if (titleLower.includes("monitor completed")) return "monitor_completed";
  if (titleLower.includes("critic")) return "critic_check";
  if (titleLower.includes("lookup")) return "tool_lookup_order_and_members";
  if (titleLower.includes("order risk")) return "tool_check_order_risk";
  if (
    titleLower.includes("calculate cost") ||
    titleLower.includes("cost estimate") ||
    titleLower.includes("suggested price") ||
    titleLower.includes("wage check")
  ) {
    return "costing_completed";
  }
  if (
    titleLower.includes("waiting for group approval") ||
    titleLower.includes("awaiting approval")
  ) {
    return "proposal_awaiting_approval";
  }
  if (titleLower.includes("rework") || titleLower.includes("flagged")) {
    return "quality_rework_flagged";
  }
  if (titleLower.includes("member earnings") || titleLower.includes("payout")) {
    return "payout_completed";
  }
  return titleLower.replace(/\s+/g, "_");
}

function extractNumbers(text: string): string[] {
  return text.match(/\d+(?:,\d+)*(?:\.\d+)?/g) ?? [];
}

function hasDevanagari(text: string): boolean {
  return /[\u0900-\u097F]/.test(text);
}

function isDeveloperJargon(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return true;
  if (/^tool\s+/i.test(trimmed) || /completed with status/i.test(trimmed)) {
    return true;
  }
  if (/[a-z]+_[a-z]+/i.test(trimmed) || /^golden\s+/i.test(trimmed)) {
    return true;
  }
  return false;
}

function getAgentLabel(rawKey: string, originalName: string, locale: Locale): string {
  const mapped = AGENT_NAMES[rawKey];
  if (mapped) return mapped[locale];
  if (rawKey.includes("pricing") || rawKey.includes("cost")) return AGENT_NAMES.pricing[locale];
  if (rawKey.includes("quality")) return AGENT_NAMES.quality[locale];
  if (rawKey.includes("payout")) return AGENT_NAMES.payout[locale];
  if (rawKey.includes("alloc")) return AGENT_NAMES.allocation[locale];
  if (rawKey.includes("monitor")) return AGENT_NAMES.monitor[locale];
  if (rawKey.includes("critic")) return AGENT_NAMES.critic[locale];
  if (rawKey.includes("intake") || rawKey.includes("voice")) return AGENT_NAMES.intake[locale];
  if (rawKey.includes("proposal") || rawKey.includes("approval")) {
    return AGENT_NAMES["proposal gate"][locale];
  }
  return originalName;
}

export function presentAgentEvent(
  event: AgentEvent,
  locale: Locale
): PresentedAgentEvent {
  const rawAgent = normalizeAgentKey(event);
  const rawEventType = normalizeEventType(event);
  const rawToolName =
    typeof event.metadata?.tool_name === "string"
      ? event.metadata.tool_name
      : undefined;
  const rawToolStatus =
    typeof event.metadata?.tool_status === "string"
      ? event.metadata.tool_status
      : undefined;
  const rawRunId =
    typeof event.metadata?.run_id === "string"
      ? event.metadata.run_id
      : typeof event.metadata?.agent_run_id === "string"
      ? event.metadata.agent_run_id
      : undefined;

  const agentLabel = getAgentLabel(rawAgent, event.agentName, locale);
  const rawMsg = event.plainExplanation || "";
  const trigger = String(event.metadata?.trigger_event || "").toLowerCase();

  let title = event.stepTitle || "";
  let explanation = rawMsg;
  let category: Exclude<AgentFilterCategory, "all"> = event.requiresApproval
    ? "approval"
    : "orders";

  // 1. Workflow started
  if (rawEventType === "workflow_started") {
    const isMonitor =
      trigger === "monitor_scan" || rawMsg.toLowerCase().includes("monitor_scan");
    category = isMonitor ? "routine" : "orders";
    if (locale === "en") {
      title = isMonitor ? "Started Routine Check" : "Started Order Assistant";
      explanation = isMonitor
        ? "Started routine check of active orders."
        : "Started reviewing order details and group records.";
    } else if (locale === "mr") {
      title = isMonitor ? "नियमित तपासणी सुरू केली" : "ऑर्डर तपासणी सुरू केली";
      explanation = isMonitor
        ? "सक्रिय ऑर्डर्सची नियमित तपासणी सुरू केली आहे."
        : "ऑर्डर तपशील आणि गट नोंदी तपासण्यास सुरुवात केली.";
    } else {
      title = isMonitor ? "नियमित जांच शुरू की" : "ऑर्डर समीक्षा शुरू की";
      explanation = isMonitor
        ? "सक्रिय ऑर्डरों की नियमित जांच शुरू की गई है।"
        : "ऑर्डर विवरण और समूह रिकॉर्ड की जांच शुरू की गई।";
    }
  } else if (
    rawEventType === "tool_lookup_order_and_members" ||
    rawToolName === "lookup_order_and_members"
  ) {
    category = "routine";
    if (locale === "en") {
      title = "Checked Orders & Capacity";
      explanation = "Checked active orders and member capacity.";
    } else if (locale === "mr") {
      title = "ऑर्डर व क्षमता तपासली";
      explanation = "सक्रिय ऑर्डर आणि सदस्यांची उपलब्ध क्षमता तपासली.";
    } else {
      title = "ऑर्डर और क्षमता जांची";
      explanation = "सक्रिय ऑर्डर और सदस्यों की उपलब्ध क्षमता जांची गई।";
    }
  } else if (
    rawEventType === "tool_check_order_risk" ||
    rawToolName === "check_order_risk"
  ) {
    category = "routine";
    if (locale === "en") {
      title = "Checked Deadlines & Payments";
      explanation = "Checked delivery deadlines and pending buyer payments.";
    } else if (locale === "mr") {
      title = "वेळ व ग्राहक देयके तपासली";
      explanation = "वितरण तारीख आणि प्रलंबित ग्राहक देयके तपासली.";
    } else {
      title = "समयसीमा और भुगतान जांचे";
      explanation = "डिलीवरी की अंतिम तिथि और बकाया खरीदार भुगतान जांचे गए।";
    }
  } else if (
    rawEventType === "critic_check" ||
    rawToolName === "critic_verify" ||
    rawToolName === "critic_fallback"
  ) {
    category = "routine";
    const ok = rawToolStatus !== "failed" && event.status !== "failed";
    if (locale === "en") {
      title = ok ? "Verified Numbers & Rules" : "Double-Checked Figures";
      explanation = ok
        ? "Verified all numbers against records — safe to show."
        : "Found an unverified figure and switched to verified records.";
    } else if (locale === "mr") {
      title = ok ? "आकडे व नियम पडताळले" : "आकडे पुन्हा तपासले";
      explanation = ok
        ? "सर्व आकडे नोंदींशी पडताळले आहेत — दाखवण्यास सुरक्षित."
        : "अप्रमाणित आकडा आढळल्याने अचूक नोंदी वापरल्या आहेत.";
    } else {
      title = ok ? "आंकड़े और नियम सत्यापित" : "आंकड़ों की पुनः जांच की";
      explanation = ok
        ? "सभी आंकड़े रिकॉर्ड से सत्यापित हैं — दिखाने के लिए सुरक्षित।"
        : "असत्यापित आंकड़ा मिलने पर सही रिकॉर्ड का उपयोग किया गया।";
    }
  } else if (rawEventType === "monitor_completed" || (rawAgent === "monitor" && !event.requiresApproval)) {
    category = "routine";
    const metaCount = Number(event.metadata?.orders_checked);
    const metaScore = Number(event.metadata?.risk_score);
    const nums = extractNumbers(rawMsg);
    const ordersChecked = Number.isFinite(metaCount) && metaCount > 0
      ? metaCount
      : Number(nums[0] || 3);
    const riskScore = Number.isFinite(metaScore)
      ? metaScore
      : Number(nums[1] || 0);
    const lowRisk =
      String(event.metadata?.risk_level || "").toLowerCase() === "low" ||
      riskScore < 30;

    if (lowRisk) {
      if (locale === "en") {
        title = "All Orders On Track";
        explanation = `Checked ${ordersChecked} active orders — all on track (low risk).`;
      } else if (locale === "mr") {
        title = "सर्व ऑर्डर वेळेवर आहेत";
        explanation = `${ordersChecked} सक्रिय ऑर्डर तपासले — सर्व वेळेवर आहेत (कमी धोका).`;
      } else {
        title = "सभी ऑर्डर समय पर हैं";
        explanation = `${ordersChecked} सक्रिय ऑर्डर जांचे गए — सभी समय पर हैं (कम जोखिम)।`;
      }
    } else {
      if (locale === "en") {
        title = "Deadline or Payment Watch";
        explanation = `Checked ${ordersChecked} active orders — flagged items need review (risk score ${riskScore}).`;
      } else if (locale === "mr") {
        title = "वेळ किंवा देयक सूचना";
        explanation = `${ordersChecked} सक्रिय ऑर्डर तपासले — त्वरित लक्ष देण्याची गरज आहे (धोका गुण ${riskScore}).`;
      } else {
        title = "डिलीवरी या भुगतान चेतावनी";
        explanation = `${ordersChecked} सक्रिय ऑर्डर जांचे गए — तुरंत ध्यान देने की आवश्यकता है (जोखिम स्कोर ${riskScore})।`;
      }
    }
  } else if (
    rawEventType === "costing_completed" ||
    rawEventType === "tool_calculate_cost" ||
    rawEventType === "tool_calculate_order_cost" ||
    rawToolName === "calculate_cost" ||
    rawToolName === "calculate_order_cost" ||
    rawEventType === "pricing_completed"
  ) {
    category = "orders";
    const totalCost = event.metadata?.total_cost ? String(event.metadata.total_cost) : "";
    const recPrice = event.metadata?.recommended_price ? String(event.metadata.recommended_price) : "";
    if (locale === "en") {
      title = "Calculated Fair Cost & Price";
      explanation =
        totalCost && recPrice
          ? `Total cost ${formatInrAmount(totalCost)}, suggested group price ${formatInrAmount(recPrice)}.`
          : rawMsg && !hasDevanagari(rawMsg) && !isDeveloperJargon(rawMsg)
          ? formatInrAmountsInText(rawMsg)
          : "Calculated material, labour, and fair-price totals.";
    } else if (locale === "mr") {
      title = "योग्य खर्च व किंमत काढली";
      explanation =
        totalCost && recPrice
          ? `एकूण खर्च ${formatInrAmount(totalCost)}, शिफारस गट किंमत ${formatInrAmount(recPrice)}.`
          : "कच्चा माल, मजुरी आणि रास्त किमतीची बेरीज काढली.";
    } else {
      title = "उचित लागत और मूल्य निकाला";
      explanation =
        totalCost && recPrice
          ? `कुल लागत ${formatInrAmount(totalCost)}, अनुशंसित समूह मूल्य ${formatInrAmount(recPrice)}।`
          : "सामग्री, मजदूरी और उचित मूल्य का कुल हिसाब निकाला गया।";
    }
  } else if (
    rawEventType === "tool_check_wage_floor" ||
    rawToolName === "check_wage_floor"
  ) {
    category = "orders";
    if (locale === "en") {
      title = "Checked Fair Daily Wage";
      explanation = "Checked labour pay against the official daily wage floor.";
    } else if (locale === "mr") {
      title = "किमान मजुरी तपासली";
      explanation = "मजुरी किमान आधार दरापेक्षा कमी नाही ना हे तपासले.";
    } else {
      title = "न्यूनतम दैनिक मजदूरी जांची";
      explanation = "श्रम भुगतान की न्यूनतम मजदूरी सीमा से तुलना की गई।";
    }
  } else if (
    rawEventType === "tool_check_order_readiness" ||
    rawToolName === "check_order_readiness"
  ) {
    category = "orders";
    if (locale === "en") {
      title = "Checked Dispatch Readiness";
      explanation = "Checked production count, quality status, and buyer payment before payout.";
    } else if (locale === "mr") {
      title = "वितरण व मोबदला तयारी तपासली";
      explanation = "उत्पादन संख्या, गुणवत्ता आणि ग्राहक देयक स्थिती तपासली.";
    } else {
      title = "तैयारी और भुगतान जांच की";
      explanation = "भुगतान से पहले उत्पादन संख्या, गुणवत्ता और खरीदार भुगतान की जांच की गई।";
    }
  } else if (rawEventType === "quality_rework_flagged" || rawEventType === "quality_completed") {
    category = event.requiresApproval ? "approval" : "orders";
    const accepted = Number(event.metadata?.accepted_quantity);
    const pending = Number(event.metadata?.pending_inspection);
    if (Number.isFinite(accepted) && Number.isFinite(pending)) {
      if (locale === "en") {
        title = "Quality Check Update";
        explanation = `${accepted} units passed checks; ${pending} units waiting for verification.`;
      } else if (locale === "mr") {
        title = "गुणवत्ता तपासणी नोंद";
        explanation = `${accepted} नग तपासणीत उत्तीर्ण; ${pending} नग तपासणीसाठी बाकी आहेत.`;
      } else {
        title = "गुणवत्ता जांच अपडेट";
        explanation = `${accepted} इकाइयां जांच में पास हुईं; ${pending} इकाइयां सत्यापन के लिए लंबित हैं।`;
      }
    } else {
      if (locale === "en") {
        title = "Checked Quality & Readiness";
        explanation = "Reviewed batch quality checklist and dispatch readiness.";
      } else if (locale === "mr") {
        title = "गुणवत्ता व तयारी तपासली";
        explanation = "बॅच गुणवत्ता यादी आणि माल पाठवण्याची तयारी तपासली.";
      } else {
        title = "गुणवत्ता और तैयारी जांची";
        explanation = "बैच गुणवत्ता सूची और डिस्पैच तैयारी की जांच की गई।";
      }
    }
  } else if (
    rawEventType === "allocation_recommended" ||
    rawEventType === "allocation_completed" ||
    rawEventType === "tool_recommend_allocation"
  ) {
    category = event.requiresApproval ? "approval" : "orders";
    if (locale === "en") {
      title = "Planned Fair Work Split";
      explanation = "Matched work tasks fairly to member skills and remaining capacity.";
    } else if (locale === "mr") {
      title = "कामाचे समतोल वाटप केले";
      explanation = "सदस्यांचे कौशल्य व उपलब्ध क्षमतेनुसार कामाची शिफारस केली.";
    } else {
      title = "उचित कार्य वितरण बनाया";
      explanation = "सदस्यों के कौशल और शेष क्षमता के अनुसार कार्य आवंटन तैयार किया गया।";
    }
  } else if (
    rawEventType === "payout_completed" ||
    rawEventType === "tool_calculate_payout" ||
    rawToolName === "calculate_payout"
  ) {
    category = event.requiresApproval ? "approval" : "orders";
    if (locale === "en") {
      title = "Prepared Payout Breakdown";
      explanation =
        rawMsg && !hasDevanagari(rawMsg) && !isDeveloperJargon(rawMsg)
          ? formatInrAmountsInText(rawMsg)
          : "Calculated member earnings strictly from accepted units.";
    } else if (locale === "mr") {
      title = "मोबदला हिशोब तयार केला";
      explanation = "फक्त स्वीकारलेल्या नगांवरून सदस्यांचा मोबदला काढला.";
    } else {
      title = "भुगतान विवरण तैयार किया";
      explanation = "केवल स्वीकृत इकाइयों के आधार पर सदस्यों की कमाई की गणना की गई।";
    }
  } else if (
    rawEventType === "proposal_awaiting_approval" ||
    rawEventType === "tool_create_pending_proposal" ||
    rawToolName === "create_pending_proposal"
  ) {
    category = "approval";
    if (locale === "en") {
      title = "Waiting for Group Approval";
      explanation =
        rawMsg && !hasDevanagari(rawMsg) && !isDeveloperJargon(rawMsg)
          ? formatInrAmountsInText(rawMsg)
          : "Prepared a new suggestion waiting for your group’s decision.";
    } else if (locale === "mr") {
      title = "गट मंजुरीसाठी प्रतीक्षेत";
      explanation = "तुमच्या गटाच्या निर्णयासाठी नवीन प्रस्ताव तयार केला आहे.";
    } else {
      title = "समूह मंजूरी की प्रतीक्षा में";
      explanation = "आपके समूह के निर्णय के लिए एक नया प्रस्ताव तैयार किया गया है।";
    }
  } else if (rawEventType === "proposal_decided" || rawEventType === "human_gate_resolved") {
    category = "orders";
    if (locale === "en") {
      title = "Group Decision Recorded";
      explanation =
        rawMsg && !hasDevanagari(rawMsg) && !isDeveloperJargon(rawMsg)
          ? formatInrAmountsInText(rawMsg)
          : "Recorded member approval response and updated the order workflow.";
    } else if (locale === "mr") {
      title = "गटाचा निर्णय नोंदवला";
      explanation = "सदस्यांचे मत नोंदवून ऑर्डरची स्थिती अद्ययावत केली.";
    } else {
      title = "समूह निर्णय दर्ज किया गया";
      explanation = "सदस्य का निर्णय दर्ज कर ऑर्डर की स्थिति अपडेट की गई।";
    }
  } else if (rawToolName === "search_documents" || rawEventType === "tool_search_documents") {
    category = "routine";
    if (locale === "en") {
      title = "Checked Policy & Buyer Specs";
      explanation = "Checked UNNATI policy rules and buyer specifications for guidance.";
    } else if (locale === "mr") {
      title = "नियम व खरेदीदार तपशील तपासले";
      explanation = "मार्गदर्शनासाठी उन्नती नियम आणि खरेदीदार तपशील तपासले.";
    } else {
      title = "नीति और खरीदार विवरण जांचे";
      explanation = "मार्गदर्शन के लिए उन्नति नियम और खरीदार विवरण खोजे गए।";
    }
  } else if (rawToolName === "parse_voice_intake" || rawEventType === "tool_parse_voice_intake") {
    category = "orders";
    if (locale === "en") {
      title = "Processed Voice / Text Entry";
      explanation = "Extracted structured order and work details from voice or text input.";
    } else if (locale === "mr") {
      title = "आवाज / मजकूर नोंद तपासली";
      explanation = "आवाज किंवा मजकुरातून ऑर्डर व कामाचा तपशील तयार केला.";
    } else {
      title = "आवाज़ / पाठ प्रविष्टि संभाली";
      explanation = "आवाज़ या पाठ से ऑर्डर और काम का विवरण निकाला गया।";
    }
  } else if (rawEventType.startsWith("tool_") || Boolean(rawToolName)) {
    category = "routine";
    if (locale === "en") {
      title = "Checked Order Records";
      explanation =
        rawMsg && !hasDevanagari(rawMsg) && !isDeveloperJargon(rawMsg)
          ? formatInrAmountsInText(rawMsg)
          : "Checked order progress and group records.";
    } else if (locale === "mr") {
      title = "ऑर्डर नोंदी तपासल्या";
      explanation = "ऑर्डरची प्रगती आणि गटाच्या नोंदी तपासल्या.";
    } else {
      title = "ऑर्डर रिकॉर्ड जांचे";
      explanation = "ऑर्डर की प्रगति और समूह रिकॉर्ड की जांच की गई।";
    }
  } else {
    // Enforce target language and plain language even on custom/unmapped mock or backend events
    if (locale === "en" && (hasDevanagari(explanation) || isDeveloperJargon(explanation))) {
      title = "Checked Order Update";
      explanation = "Checked active order status and updated group timeline.";
    } else if (locale === "mr" && (!hasDevanagari(explanation) || isDeveloperJargon(explanation))) {
      title = "ऑर्डर स्थिती तपासली";
      explanation = "सक्रिय ऑर्डरची स्थिती तपासून गटाची नोंद अद्ययावत केली.";
    } else if (locale === "hi" && (!hasDevanagari(explanation) || isDeveloperJargon(explanation))) {
      title = "ऑर्डर अपडेट जांचा गया";
      explanation = "सक्रिय ऑर्डर की स्थिति जांचकर समूह समयरेखा अपडेट की गई।";
    }
  }

  return {
    agentLabel,
    title,
    explanation: formatInrAmountsInText(explanation),
    category,
    rawAgent: event.agentName,
    rawEventType: event.eventType || rawEventType,
    rawToolName,
    rawToolStatus,
    rawRunId,
  };
}

export function dedupeRoutineEvents(events: AgentEvent[]): AgentEvent[] {
  const seenRoutineSignatures = new Set<string>();
  const kept: AgentEvent[] = [];

  for (const evt of events) {
    const etype = normalizeEventType(evt);
    const agent = normalizeAgentKey(evt);
    const trigger = String(evt.metadata?.trigger_event || "").toLowerCase();
    const isRoutineHeartbeat =
      !evt.requiresApproval &&
      evt.status !== "failed" &&
      (agent === "monitor" ||
        etype === "tool_lookup_order_and_members" ||
        etype === "tool_check_order_risk" ||
        (etype === "workflow_started" && trigger === "monitor_scan") ||
        (etype === "critic_check" && agent === "critic"));

    if (isRoutineHeartbeat) {
      // Keep the latest occurrence per routine check signature, skip older repeated duplicates
      const sig = `${agent}:${etype}:${evt.orderId || "group"}:${evt.status}`;
      if (seenRoutineSignatures.has(sig)) {
        continue;
      }
      seenRoutineSignatures.add(sig);
    }
    kept.push(evt);
  }
  return kept;
}

export function getAgentsPageCopy(locale: Locale) {
  if (locale === "mr") {
    return {
      pageTitle: "कामकाज व मदतनीस नोंदी",
      pageSubtitle:
        "किंमत, गुणवत्ता तपासणी, काम वाटप आणि गट मंजुरीसाठी प्रतीक्षेत असलेली कामे सोप्या भाषेत पहा.",
      liveDemoOn: "डेमो थेट अपडेट सुरू",
      liveStreamOn: "थेट अपडेट जोडलेले",
      updatesPaused: "अपडेट थांबवले आहेत",
      pause: "थांबवा",
      resume: "सुरू करा",
      refresh: "रिफ्रेश",
      runMonitorScan: "निरीक्षण स्कॅन चालवा",
      runningMonitorScan: "स्कॅन सुरू…",
      monitorSuccess: (scannedCount: number, riskLevel: string, hasProposal: boolean) =>
        `निरीक्षकाने ${scannedCount} ऑर्डर्स तपासल्या (कमाल जोखीम: ${riskLevel.toUpperCase()}).${
          hasProposal ? " मदतीचा नवीन प्रस्ताव तयार केला." : ""
        }`,
      monitorError: "सध्या निरीक्षण स्कॅन चालवता आला नाही.",
      emptyTitle: "अजून कोणतीही नोंद नाही",
      emptyDesc:
        "खर्च तपासणी, गुणवत्ता सूचना आणि मंजुरी विनंत्या येथे रिअल टाइममध्ये दिसतात.",
      emptyFilterDesc: "या विभागात सध्या कोणतीही नोंद नाही.",
      reviewProposals: "प्रस्तावांमध्ये पहा",
      technicalDetails: "तांत्रिक तपशील",
      showTechnicalDetails: "तांत्रिक तपशील पहा",
      hideTechnicalDetails: "तांत्रिक तपशील लपवा",
      tryAgain: "पुन्हा प्रयत्न करा",
      streamPausedWarn: "थेट अपडेट कनेक्शन थांबले — पुन्हा तपासण्यासाठी रिफ्रेश दाबा.",
      loadError: "सध्या नोंदी लोड करता आल्या नाहीत.",
      filters: {
        all: "सर्व",
        approval: "मंजुरी बाकी",
        orders: "ऑर्डर व पैसे",
        routine: "नियमित तपासणी",
      } as Record<AgentFilterCategory, string>,
      statuses: {
        completed: "पूर्ण",
        waiting_human: "गट मंजुरी बाकी",
        running: "सुरू आहे",
        failed: "लक्ष आवश्यक",
      } as Record<AgentEventStatus, string>,
    };
  }
  if (locale === "hi") {
    return {
      pageTitle: "गतिविधि और सहायक लॉग",
      pageSubtitle:
        "लागत जांच, गुणवत्ता समीक्षा, कार्य वितरण और समूह मंजूरी की प्रतीक्षा कर रहे चरण सरल भाषा में देखें।",
      liveDemoOn: "डेमो लाइव अपडेट चालू",
      liveStreamOn: "लाइव स्ट्रीम जुड़ा है",
      updatesPaused: "अपडेट रुके हुए हैं",
      pause: "रोकें",
      resume: "फिर शुरू करें",
      refresh: "रीफ्रेश",
      runMonitorScan: "मॉनिटर स्कैन चलाएं",
      runningMonitorScan: "स्कैन हो रहा है…",
      monitorSuccess: (scannedCount: number, riskLevel: string, hasProposal: boolean) =>
        `मॉनिटर ने ${scannedCount} ऑर्डर जांचे (अधिकतम जोखिम: ${riskLevel.toUpperCase()})।${
          hasProposal ? " नया सहायता प्रस्ताव बनाया गया।" : ""
        }`,
      monitorError: "अभी मॉनिटर स्कैन नहीं चल सका।",
      emptyTitle: "अभी तक कोई गतिविधि दर्ज नहीं है",
      emptyDesc:
        "लागत जांच, गुणवत्ता अनुस्मारक और मंजूरी अनुरोध यहां रीयल टाइम में दिखाई देते हैं।",
      emptyFilterDesc: "इस श्रेणी में अभी कोई गतिविधि नहीं है।",
      reviewProposals: "प्रस्ताव में देखें",
      technicalDetails: "तकनीकी विवरण",
      showTechnicalDetails: "तकनीकी विवरण देखें",
      hideTechnicalDetails: "तकनीकी विवरण छिपाएं",
      tryAgain: "फिर कोशिश करें",
      streamPausedWarn: "लाइव अपडेट कनेक्शन रुक गया — जांचने के लिए रीफ्रेश दबाएं।",
      loadError: "अभी गतिविधि लोड नहीं हो सकी।",
      filters: {
        all: "सभी",
        approval: "मंजूरी बाकी",
        orders: "ऑर्डर और पैसे",
        routine: "नियमित जांच",
      } as Record<AgentFilterCategory, string>,
      statuses: {
        completed: "पूर्ण",
        waiting_human: "समूह मंजूरी बाकी",
        running: "प्रगति में",
        failed: "ध्यान आवश्यक",
      } as Record<AgentEventStatus, string>,
    };
  }
  return {
    pageTitle: "Activity Timeline",
    pageSubtitle:
      "Plain-language log of cost checks, quality reviews, and steps waiting for group approval.",
    liveDemoOn: "Demo Live Updates On",
    liveStreamOn: "Live Stream Connected",
    updatesPaused: "Updates Paused",
    pause: "Pause",
    resume: "Resume",
    refresh: "Refresh",
    runMonitorScan: "Run Monitor Scan",
    runningMonitorScan: "Scanning…",
    monitorSuccess: (scannedCount: number, riskLevel: string, hasProposal: boolean) =>
      `Monitor scanned ${scannedCount} order(s) (highest risk: ${riskLevel.toUpperCase()}).${
        hasProposal ? " New rescue proposal created." : ""
      }`,
    monitorError: "Could not run monitor scan right now.",
    emptyTitle: "No activity recorded yet",
    emptyDesc:
      "Cost checks, quality reminders, and approval requests appear here in real time.",
    emptyFilterDesc: "No items match this filter yet.",
    reviewProposals: "Review in Proposals",
    technicalDetails: "Technical details",
    showTechnicalDetails: "Show technical details",
    hideTechnicalDetails: "Hide technical details",
    tryAgain: "Try again",
    streamPausedWarn: "Live update connection paused — click Refresh to check again.",
    loadError: "Could not load recent activity right now.",
    filters: {
      all: "All",
      approval: "Needs Approval",
      orders: "Orders & Money",
      routine: "Routine Checks",
    } as Record<AgentFilterCategory, string>,
    statuses: {
      completed: "Completed",
      waiting_human: "Waiting for group approval",
      running: "In progress",
      failed: "Needs attention",
    } as Record<AgentEventStatus, string>,
  };
}
