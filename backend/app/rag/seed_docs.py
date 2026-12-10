"""Seeded SHG knowledge base documents (buyer specs, group rules, wage notification, FAQ)."""

from __future__ import annotations

from .chunker import DocumentInput
from .store import InMemoryVectorStore

SEED_DOCUMENTS: tuple[DocumentInput, ...] = (
    DocumentInput(
        doc_id="doc_buyer_spec_cotton_bags",
        title="Buyer Specification — 100 Cotton Tote Garment Bags (Sahyadri Retail)",
        doc_type="buyer_spec",
        language="en",
        metadata={"buyer": "Sahyadri Eco Retail", "sku": "COT-TOTE-100"},
        content="""
# Buyer Specification: Cotton Tote Bags (100 Units)
Buyer: Sahyadri Eco Retail. Order size: 100 finished cotton tote bags.
Target delivery: 10 days from order acceptance.

# Before Production Checkpoint
Fabric grade: 100% unbleached organic cotton canvas, minimum 240 GSM weight.
Dimensions: 38 cm width x 42 cm height x 10 cm gusset (tolerance +/- 0.5 cm).
Handle straps: Two shoulder straps of 60 cm length x 3 cm width, cross-stitched at anchor points.
Pre-wash and colourfast check: Sample swatch must not shrink more than 2% or bleed dye.

# During Production Checkpoint
Stitching density: Minimum 10 stitches per inch (SPI) on main body seams using 3-ply cotton thread.
Overlock finishing: All inner raw edges must be overlocked so threads do not fray.
Strap pull test: Inspect 1 sample from every batch of 20 bags for a 5 kg load hold without seam tearing.
Mid-batch inspection: Quality checker records Grade A (pass), Grade B (minor finish), or Reject/Rework.

# Before Dispatch Checkpoint & Packaging
Accepted quantity rule: Dispatch is allowed only when Grade A accepted quantity reaches 100 units.
Loose threads must be trimmed cleanly and bags steam-pressed flat.
Packaging: Pack in bundles of 10 bags inside moisture-resistant kraft paper wraps with batch tag.
Rework items: Any bag with crooked seams, skipped stitches, or loose strap anchors must be reworked and re-inspected before counting as accepted.
""".strip(),
    ),
    DocumentInput(
        doc_id="doc_group_rules",
        title="Savitribai Mahila Bachat Gat — Group Governance & Payout Rules",
        doc_type="group_rules",
        language="en",
        metadata={"group": "Savitribai Mahila Bachat Gat", "members": "12"},
        content="""
# Group Membership & Fair Work Allocation Rules
Group size: 12 active home-based women artisans led by Manglatai.
Work allocation weights: Default fairness weighting is 40% skill match, 35% available capacity, and 25% workload balance.
Capacity safety rule: No member may be assigned more units than her declared remaining capacity, and wrong-skill assignments are strictly blocked.
Leader overrides: The leader may adjust recommended quantities, and every manual edit is recorded in the audit log with a reason.

# Quality, Rework, Checker Role & Payout Calculation Rules
Quality check process: Before dispatch, the Quality Checker inspects finished items across three checkpoints (Before Production, During Production, and Before Dispatch) using the order's quality checklist and grades items as Grade A accepted, Rework, or Rejected.
Accepted-only pay rule: Member piece-rate payouts are calculated strictly from Grade A accepted units.
Rework and rejected units never count as payable accepted quantity until repaired and re-approved by the Quality Checker.
Four-stage payout stepper: Every member sees Work done -> Quality passed -> Buyer paid -> Payout approved.
Piece-rate calculation & release: Each member's net payout equals (accepted units x agreed piece rate) plus any bonus minus approved deductions, and final release unlocks only after quality passes, buyer confirms payment, and group quorum approves.
Disputes: A member may raise a payout or work-log question within 48 hours of batch inspection on the Payouts screen, and the leader must record a resolution reason.

# Group Approval & Quorum Rules
Silence is never consent: A quote, allocation, or payout request passes only when strictly more than 50% of eligible members (>50% majority quorum) explicitly reply YES 1 within the 24-hour approval window.
Who approves orders and payouts: Orders and payouts are never auto-approved by AI agents; the SHG Leader reviews proposals and eligible Group Members cast YES 1 or NO 2 votes to meet quorum.
Non-replies, expired windows, and unclear messages never auto-approve a payout.
Simulated SMS format: Members reply YES 1 to approve or NO 2 to object.

# SHG Roles & Buyer Milestone Portal
Leader role: Coordinates buyer orders, runs Fair Costing, reviews work allocation and material stock, and opens group approvals and payout release.
Member role: Logs daily completed work by voice or 1-tap keypad (online or offline), tracks her 4-stage payout stepper, hears 'Why I got this amount', and votes YES 1 / NO 2 on group approvals or raises payout disputes.
Quality Checker role: Inspects batches against the order checklist, grades accepted vs rework vs rejected quantities, records defect tags, and unlocks dispatch readiness.
Buyer Milestone Portal: A read-only shareable link (/buyer/{orderId}) where the buyer views live production progress, quality inspection status, and confirms buyer payment reference (UTR) to unlock the Buyer Paid gate.
""".strip(),
    ),
    DocumentInput(
        doc_id="doc_wage_notification",
        title="Official Minimum Wages Notification (MH-MWA-2026-GARMENT-Z2)",
        doc_type="wage_notification",
        language="en",
        metadata={"notification_id": "MH-MWA-2026-GARMENT-Z2", "effective_date": "2026-01-01"},
        content="""
# Official Minimum Wage Floor Schedule (Garments & Tailoring, Zone II)
Notification Reference: MH-MWA-2026-GARMENT-Z2 issued by Industries, Energy and Labour Department, Government of Maharashtra, effective 1 January 2026.
Standard workday: 8 working hours per person-day.

# Statutory Daily and Hourly Wage Floors
Unskilled garment helper: INR 420.00 per day (INR 52.50 per hour).
Semi-skilled stitching and finishing worker: INR 480.00 per day (INR 60.00 per hour).
Skilled master tailor and pattern cutter: INR 540.00 per day (INR 67.50 per hour).

# Underpricing, Markup vs Margin & Wage-Floor Guardrail
Fair costing checks: Before accepting any bulk order, the Fair-Cost Calculator combines raw materials, labour, packaging, transport, utilities, shared overhead, and expected wastage to compute total cost, break-even unit cost, and recommended quote.
Markup vs margin: Markup adds a percentage on top of total cost, whereas Profit Margin calculates profit as a percentage of the final selling price; below-cost or below-target buyer offers trigger clear loss/margin warnings.
Wage-floor check: The calculator divides total labour cost by estimated person-days and compares it against MH-MWA-2026-GARMENT-Z2.
If the effective daily wage falls below INR 480.00/day for semi-skilled work or INR 540.00/day for skilled work, UNNATI raises a Minimum-Wage Floor Warning so the group never subsidizes underpriced buyer offers out of women's wages.
""".strip(),
    ),
    DocumentInput(
        doc_id="doc_faq_mr_hi",
        title="UNNATI Marathi & Hindi How-To FAQ (बचत गट मार्गदर्शक)",
        doc_type="faq",
        language="mr",
        metadata={"languages": "mr,hi"},
        content="""
# कामाची नोंद आणि ऑफलाइन वापर (Marathi FAQ)
कामाची नोंद कशी करावी: सदस्य आवाजात (Voice) किंवा कीपॅडवर संख्या टाकून दररोजचे काम नोंदवू शकतात. उदाहरणार्थ "आज मी १५ कापडी पिशव्या शिवल्या".
ऑफलाइन मोड (Saved Offline): इंटरनेट नसताना नोंदवलेले काम फोनमध्ये सुरक्षित जतन होते आणि 'Saved Offline' बॅज दिसतो. नेटवर्क आल्यावर ते आपोआप एकदाच सिंक होते, दुहेरी नोंद होत नाही.
पेमेंट मंजुरी (YES 1 / NO 2): गटाचे पेमेंट मंजूर करण्यासाठी सदस्यांनी YES 1 (होय) किंवा NO 2 (नाही) असा संदेश पाठवावा. उत्तर न दिल्यास त्याला संमती मानली जात नाही (Silence is never consent).
मला हे पैसे का मिळाले (Why I got this): प्रत्येक सदस्याला तिच्या स्वीकारलेल्या नगांची संख्या, प्रति नग दर आणि एकूण रक्कम मराठी, हिंदी किंवा इंग्रजी भाषेत ऐकता येते.

# कार्य लॉग और भुगतान नियम (Hindi FAQ)
कार्य कैसे दर्ज करें: सदस्य आवाज बोलकर या कीपैड से काम दर्ज कर सकते हैं, जैसे "आज मैंने 15 कपड़े के थैले सिले"।
ऑफलाइन बैज: नेटवर्क न होने पर काम फोन में सेव हो जाता है और इंटरनेट आने पर बिना डुप्लीकेट के सिंक होता है।
गुणवत्ता जांच (Quality Check) और रीवर्क: गुणवत्ता निरीक्षक तैयार माल को Grade A (स्वीकृत), रीवर्क (सुधार) और अस्वीकृत में जांचता है; भुगतान केवल Grade A स्वीकृत इकाइयों पर होता है।
भुगतान स्वीकृति: समूह भुगतान के लिए YES 1 या NO 2 से जवाब देना जरूरी है। चुप्पी को कभी सहमति नहीं माना जाता।
न्यूनतम मजदूरी सुरक्षा: यदि किसी ऑर्डर में प्रति दिन मजदूरी 480 रुपये (अर्ध-कुशल) से कम आती है तो सिस्टम चेतावनी देता है।
""".strip(),
    ),
    DocumentInput(
        doc_id="doc_unnati_platform_faq",
        title="UNNATI Platform Workflow & Feature Guide",
        doc_type="faq",
        language="en",
        metadata={"scope": "workflows,offline,roles,costing,quality,payouts"},
        content="""
# Quality Check, Rework & Checker Verification
What is Quality Check: Quality Check verifies raw material readiness, mid-batch stitching/sealing quality, and final dispatch packaging across three checkpoints before any order ships.
Grades explained: Grade A accepted pieces pass inspection and count toward member earnings; Rework pieces have repairable defects and must be fixed and re-checked; Rejected pieces are excluded from payable output.
Checker role: The Quality Checker records accepted, rework, and rejected quantities, selects defect tags, and enforces the quality gate before buyer dispatch and payout release.

# Capacity, Skills & Material Stock Allocation
Fair work allocation: UNNATI suggests member task cards using 40% skill match, 35% remaining capacity, and 25% workload balance so no member is overloaded.
Material stock tracking: Coordinators log purchased vs. consumed raw material lots per order and receive automatic shortfall alerts when remaining stock cannot cover target production.

# Work Logging & Offline Sync Queue
Voice and keypad work logging: Members log completed units by speaking in Marathi, Hindi, or English or tapping the 1-tap keypad, then confirm the read-back entry.
Offline queue: Work logs, cost snapshots, and allocations saved without internet stay stored locally in IndexedDB with an idempotency key ('Saved offline') and sync once automatically when connectivity returns.

# Payout Stepper, Piece-Rate Pay & Disputes
Four-stage payout stepper: Every order progresses through Work Done -> Quality Passed -> Buyer Paid -> Group Approved before payouts are released.
Raising disputes: Any member or leader can raise a payout dispute on the Payouts page if piece counts, rates, or deductions look wrong, and track its open or resolved status.
""".strip(),
    ),
)

def build_seeded_rag_store(*, mock_mode: bool = True) -> InMemoryVectorStore:
    """Create and populate an InMemoryVectorStore with the core SHG documents."""
    store = InMemoryVectorStore(mock_mode=mock_mode)
    store.ingest_many(SEED_DOCUMENTS)
    return store
