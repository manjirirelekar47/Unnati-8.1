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

# Quality, Rework & Payout Calculation Rules
Accepted-only pay rule: Member piece-rate payouts are calculated strictly from Grade A accepted units.
Rework and rejected units never count as payable accepted quantity until repaired and re-approved.
Four-stage payout stepper: Every member sees Work done -> Quality passed -> Buyer paid -> Payout approved.
Disputes: A member may raise a payout or work-log question within 48 hours of batch inspection, and the leader must record a resolution reason.

# Group Approval & Quorum Rules
Silence is never consent: A payout request passes only when strictly more than 50% of eligible members (>50% majority quorum) explicitly reply YES or 1 within the 24-hour approval window.
Non-replies, expired windows, and unclear messages never auto-approve a payout.
Simulated SMS format: Members reply YES or 1 to approve, or NO or 2 to reject.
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

# Underpricing & Wage-Floor Guardrail
Before accepting any bulk order, the Fair-Cost Calculator checks total labour cost divided by estimated person-days against the statutory daily floor.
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
पेमेंट मंजुरी (YES / NO): गटाचे पेमेंट मंजूर करण्यासाठी सदस्यांनी YES किंवा 1 (होय), किंवा नकारासाठी NO किंवा 2 (नाही) असा संदेश पाठवावा. उत्तर न दिल्यास त्याला संमती मानली जात नाही (Silence is never consent).
मला हे पैसे का मिळाले (Why I got this): प्रत्येक सदस्याला तिच्या स्वीकारलेल्या नगांची संख्या, प्रति नग दर आणि एकूण रक्कम मराठी, हिंदी किंवा इंग्रजी भाषेत ऐकता येते.

# कार्य लॉग और भुगतान नियम (Hindi FAQ)
कार्य कैसे दर्ज करें: सदस्य आवाज बोलकर या कीपैड से काम दर्ज कर सकते हैं, जैसे "आज मैंने 15 कपड़े के थैले सिले"।
ऑफलाइन बैज: नेटवर्क न होने पर काम फोन में सेव हो जाता है और इंटरनेट आने पर बिना डुप्लीकेट के सिंक होता है।
भुगतान स्वीकृति: समूह भुगतान के लिए मंजूरी हेतु YES या 1 और अस्वीकृति हेतु NO या 2 से जवाब देना जरूरी है। चुप्पी को कभी सहमति नहीं माना जाता।
न्यूनतम मजदूरी सुरक्षा: यदि किसी ऑर्डर में प्रति दिन मजदूरी 480 रुपये (अर्ध-कुशल) से कम आती है तो सिस्टम चेतावनी देता है।
""".strip(),
    ),
)


def build_seeded_rag_store(*, mock_mode: bool = True) -> InMemoryVectorStore:
    """Create and populate an InMemoryVectorStore with the 4 core SHG documents."""
    store = InMemoryVectorStore(mock_mode=mock_mode)
    store.ingest_many(SEED_DOCUMENTS)
    return store
