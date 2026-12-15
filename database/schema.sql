-- UNNATI SQLite Schema (Zero-config local, CI, and Render persistence)
-- Conventions:
--   * All identifiers are UUID strings (TEXT PRIMARY KEY)
--   * All timestamps are ISO-8601 UTC strings (e.g. '2026-12-03T10:00:00Z')
--   * All money values are exact INR 2-decimal strings (TEXT, e.g. '20400.00') - never REAL

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS groups (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    primary_language TEXT NOT NULL DEFAULT 'en',
    fairness_weights_json TEXT NOT NULL DEFAULT '{"skill_weight": 0.4, "capacity_weight": 0.35, "balance_weight": 0.25}',
    village_area TEXT NOT NULL DEFAULT '',
    group_upi_id TEXT,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS members (
    id TEXT PRIMARY KEY,
    group_id TEXT NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('leader', 'member', 'checker')),
    mobile_e164 TEXT,
    skills_json TEXT NOT NULL DEFAULT '[]',
    skills_profile_json TEXT NOT NULL DEFAULT '[]',
    available_capacity INTEGER NOT NULL DEFAULT 0,
    current_assigned_load INTEGER NOT NULL DEFAULT 0,
    daily_hours TEXT NOT NULL DEFAULT '4.5',
    is_available INTEGER NOT NULL DEFAULT 1,
    is_active INTEGER NOT NULL DEFAULT 1,
    available_for_orders INTEGER NOT NULL DEFAULT 1,
    upi_id TEXT,
    does_production INTEGER NOT NULL DEFAULT 0,
    inspection_specialties_json TEXT NOT NULL DEFAULT '[]',
    profile_completed INTEGER NOT NULL DEFAULT 0,
    language TEXT NOT NULL DEFAULT 'mr',
    phone TEXT,
    photo_url TEXT,
    consent_recorded INTEGER NOT NULL DEFAULT 1,
    consent_recorded_at TEXT,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS orders (
    id TEXT PRIMARY KEY,
    group_id TEXT NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
    code TEXT NOT NULL,
    title TEXT NOT NULL,
    category TEXT NOT NULL,
    category_label TEXT NOT NULL,
    quantity INTEGER NOT NULL,
    unit TEXT NOT NULL,
    unit_json TEXT NOT NULL DEFAULT '{}',
    deadline_days INTEGER NOT NULL,
    due_date TEXT NOT NULL,
    quoted_rate_per_unit TEXT NOT NULL,
    total_amount TEXT NOT NULL,
    buyer_name TEXT NOT NULL,
    shg_name TEXT NOT NULL,
    status TEXT NOT NULL,
    fair_wage_floor_per_unit TEXT,
    labor_rate_per_unit TEXT,
    estimated_margin_pct TEXT,
    piece_rate TEXT NOT NULL DEFAULT '0.00',
    material_cost_per_unit TEXT NOT NULL DEFAULT '0.00',
    total_cost TEXT NOT NULL DEFAULT '0.00',
    fair_quote TEXT NOT NULL DEFAULT '0.00',
    projected_group_profit TEXT NOT NULL DEFAULT '0.00',
    quality_checklist_json TEXT NOT NULL DEFAULT '[]',
    items_json TEXT NOT NULL DEFAULT '[]',
    buyer_paid INTEGER NOT NULL DEFAULT 0,
    quality_passed INTEGER NOT NULL DEFAULT 0,
    quorum_approved INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS cost_estimates (
    id TEXT PRIMARY KEY,
    group_id TEXT NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
    order_id TEXT NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
    version INTEGER NOT NULL DEFAULT 1,
    order_quantity INTEGER NOT NULL,
    pricing_mode TEXT NOT NULL DEFAULT 'markup',
    target_pct TEXT NOT NULL DEFAULT '20',
    total_material_cost TEXT NOT NULL,
    total_labour_cost TEXT NOT NULL,
    packaging_cost TEXT NOT NULL DEFAULT '0.00',
    transport_cost TEXT NOT NULL DEFAULT '0.00',
    utilities_cost TEXT NOT NULL DEFAULT '0.00',
    shared_overhead_cost TEXT NOT NULL DEFAULT '0.00',
    other_order_expenses TEXT NOT NULL DEFAULT '0.00',
    wastage_buffer_cost TEXT NOT NULL DEFAULT '0.00',
    total_cost TEXT NOT NULL,
    cost_per_unit TEXT NOT NULL,
    minimum_viable_price TEXT NOT NULL,
    recommended_price TEXT NOT NULL,
    price_per_unit TEXT NOT NULL,
    expected_profit TEXT NOT NULL,
    recommended_markup_pct TEXT NOT NULL,
    recommended_margin_pct TEXT NOT NULL,
    buyer_offer TEXT,
    buyer_offer_status TEXT,
    wage_floor_ok INTEGER NOT NULL DEFAULT 1,
    warnings_json TEXT NOT NULL DEFAULT '[]',
    snapshot_hash TEXT NOT NULL,
    breakdown_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL,
    UNIQUE (order_id, version)
);

CREATE TABLE IF NOT EXISTS tasks (
    id TEXT PRIMARY KEY,
    group_id TEXT NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
    order_id TEXT NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    required_skill TEXT NOT NULL,
    quantity_required INTEGER NOT NULL,
    unit TEXT NOT NULL,
    due_date TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'not_started',
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS assignments (
    id TEXT PRIMARY KEY,
    group_id TEXT NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
    order_id TEXT NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
    task_id TEXT NOT NULL REFERENCES tasks (id) ON DELETE CASCADE,
    member_id TEXT NOT NULL REFERENCES members (id) ON DELETE CASCADE,
    assigned_quantity INTEGER NOT NULL,
    unit TEXT NOT NULL,
    due_date TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'not_started',
    skill_score TEXT NOT NULL DEFAULT '0.00',
    capacity_score TEXT NOT NULL DEFAULT '0.00',
    balance_score TEXT NOT NULL DEFAULT '0.00',
    composite_score TEXT NOT NULL DEFAULT '0.00',
    reason TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS work_logs (
    id TEXT PRIMARY KEY,
    group_id TEXT NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
    order_id TEXT NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
    task_id TEXT,
    assignment_id TEXT,
    member_id TEXT NOT NULL,
    member_name TEXT NOT NULL,
    units_completed INTEGER NOT NULL,
    unit TEXT NOT NULL DEFAULT 'units',
    hours_worked TEXT NOT NULL DEFAULT '4.00',
    notes TEXT,
    status TEXT NOT NULL DEFAULT 'recorded',
    idempotency_key TEXT UNIQUE,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS quality_checks (
    id TEXT PRIMARY KEY,
    group_id TEXT NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
    order_id TEXT NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
    checkpoint_stage TEXT NOT NULL DEFAULT 'before_dispatch',
    checklist_item_id TEXT,
    work_log_id TEXT REFERENCES work_logs (id) ON DELETE SET NULL,
    assignment_id TEXT REFERENCES assignments (id) ON DELETE SET NULL,
    member_id TEXT,
    label TEXT NOT NULL,
    required INTEGER NOT NULL DEFAULT 1,
    passed INTEGER NOT NULL DEFAULT 0,
    inspected_quantity INTEGER NOT NULL DEFAULT 0,
    accepted_quantity INTEGER NOT NULL DEFAULT 0,
    rework_quantity INTEGER NOT NULL DEFAULT 0,
    rejected_quantity INTEGER NOT NULL DEFAULT 0,
    checked_by TEXT,
    notes TEXT,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS member_quality_inspections (
    id TEXT PRIMARY KEY,
    group_id TEXT NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
    order_id TEXT NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
    member_id TEXT NOT NULL REFERENCES members (id) ON DELETE CASCADE,
    stage TEXT NOT NULL DEFAULT 'before_dispatch',
    assigned_qty INTEGER NOT NULL DEFAULT 0,
    grade_a_qty INTEGER NOT NULL DEFAULT 0,
    rework_qty INTEGER NOT NULL DEFAULT 0,
    rejected_qty INTEGER NOT NULL DEFAULT 0,
    checklist_results_json TEXT NOT NULL DEFAULT '[]',
    defect_tags_json TEXT NOT NULL DEFAULT '[]',
    severity TEXT NOT NULL DEFAULT 'minor',
    notes TEXT,
    inspector_name TEXT,
    updated_by TEXT,
    updated_at TEXT NOT NULL,
    UNIQUE (group_id, order_id, member_id, stage)
);

CREATE TABLE IF NOT EXISTS defects (
    id TEXT PRIMARY KEY,
    group_id TEXT NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
    order_id TEXT NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
    quality_check_id TEXT REFERENCES quality_checks (id) ON DELETE SET NULL,
    work_log_id TEXT REFERENCES work_logs (id) ON DELETE SET NULL,
    assignment_id TEXT REFERENCES assignments (id) ON DELETE SET NULL,
    member_id TEXT,
    issue_type TEXT NOT NULL,
    affected_quantity INTEGER NOT NULL,
    severity TEXT NOT NULL DEFAULT 'minor',
    photo_url TEXT,
    notes TEXT,
    reported_by TEXT,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS rework_records (
    id TEXT PRIMARY KEY,
    group_id TEXT NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
    order_id TEXT NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
    defect_id TEXT REFERENCES defects (id) ON DELETE SET NULL,
    assigned_member_id TEXT,
    rework_quantity INTEGER NOT NULL,
    resolved_quantity INTEGER NOT NULL DEFAULT 0,
    rejected_quantity INTEGER NOT NULL DEFAULT 0,
    follow_up_notes TEXT,
    recheck_passed INTEGER NOT NULL DEFAULT 0,
    recheck_by TEXT,
    created_at TEXT NOT NULL,
    resolved_at TEXT
);

CREATE TABLE IF NOT EXISTS payout_items (
    id TEXT PRIMARY KEY,
    group_id TEXT NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
    order_id TEXT NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
    member_id TEXT NOT NULL,
    member_name TEXT NOT NULL,
    task_name TEXT NOT NULL,
    logged_quantity INTEGER NOT NULL,
    accepted_quantity INTEGER NOT NULL,
    rework_quantity INTEGER NOT NULL DEFAULT 0,
    rejected_quantity INTEGER NOT NULL DEFAULT 0,
    unit_label TEXT NOT NULL DEFAULT 'units',
    piece_rate TEXT NOT NULL,
    gross_piece_earnings TEXT NOT NULL,
    bonus TEXT NOT NULL DEFAULT '0.00',
    deductions TEXT NOT NULL DEFAULT '0.00',
    net_payout TEXT NOT NULL,
    stage TEXT NOT NULL DEFAULT 'work_done',
    status TEXT NOT NULL DEFAULT 'pending',
    explanation_text TEXT NOT NULL DEFAULT '',
    explanation_facts_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS disputes (
    id TEXT PRIMARY KEY,
    group_id TEXT NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
    order_id TEXT NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
    member_id TEXT NOT NULL,
    payout_item_id TEXT REFERENCES payout_items (id) ON DELETE SET NULL,
    reason TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open',
    resolution_notes TEXT,
    resolved_by TEXT,
    bonus_amount TEXT NOT NULL DEFAULT '0.00',
    deduction_amount TEXT NOT NULL DEFAULT '0.00',
    created_at TEXT NOT NULL,
    resolved_at TEXT
);

-- Append-only audit trail (who changed what and when)
CREATE TABLE IF NOT EXISTS audit_events (
    id TEXT PRIMARY KEY,
    group_id TEXT NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
    entity_type TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    action TEXT NOT NULL,
    actor_id TEXT NOT NULL,
    actor_role TEXT NOT NULL,
    details_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS proposals (
    id TEXT PRIMARY KEY,
    group_id TEXT NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
    order_id TEXT NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
    proposal_type TEXT NOT NULL DEFAULT 'pricing_quote',
    title TEXT NOT NULL,
    summary TEXT NOT NULL,
    plain_explanation TEXT NOT NULL DEFAULT '',
    proposed_rate_per_unit TEXT NOT NULL,
    fair_wage_floor_per_unit TEXT NOT NULL,
    total_cost TEXT,
    recommended_price TEXT,
    buyer_offer TEXT,
    warnings_json TEXT NOT NULL DEFAULT '[]',
    payload_json TEXT NOT NULL DEFAULT '{}',
    status TEXT NOT NULL DEFAULT 'pending',
    approvals_count INTEGER NOT NULL DEFAULT 0,
    required_quorum INTEGER NOT NULL DEFAULT 3,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS approval_requests (
    id TEXT PRIMARY KEY,
    group_id TEXT NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
    order_id TEXT NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
    proposal_id TEXT REFERENCES proposals (id) ON DELETE CASCADE,
    request_type TEXT NOT NULL,
    title TEXT NOT NULL,
    total_eligible_members INTEGER NOT NULL,
    required_approvals INTEGER NOT NULL,
    quorum_percentage TEXT NOT NULL DEFAULT '50.0',
    status TEXT NOT NULL DEFAULT 'pending',
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS approvals (
    id TEXT PRIMARY KEY,
    group_id TEXT NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
    approval_request_id TEXT NOT NULL REFERENCES approval_requests (id) ON DELETE CASCADE,
    member_id TEXT NOT NULL,
    channel TEXT NOT NULL DEFAULT 'app',
    raw_reply TEXT NOT NULL,
    decision TEXT NOT NULL,
    replied_at TEXT NOT NULL,
    UNIQUE (approval_request_id, member_id)
);

CREATE TABLE IF NOT EXISTS notifications (
    id TEXT PRIMARY KEY,
    group_id TEXT NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
    member_id TEXT,
    channel TEXT NOT NULL DEFAULT 'sms_sim',
    recipient TEXT NOT NULL,
    message TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'sent',
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS agent_runs (
    id TEXT PRIMARY KEY,
    group_id TEXT NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
    order_id TEXT,
    trigger_event TEXT NOT NULL,
    supervisor_plan TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'completed',
    critic_passed INTEGER NOT NULL DEFAULT 1,
    started_at TEXT NOT NULL,
    completed_at TEXT
);

CREATE TABLE IF NOT EXISTS tool_calls (
    id TEXT PRIMARY KEY,
    group_id TEXT NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
    agent_run_id TEXT NOT NULL REFERENCES agent_runs (id) ON DELETE CASCADE,
    agent_name TEXT NOT NULL,
    tool_name TEXT NOT NULL,
    arguments_json TEXT NOT NULL DEFAULT '{}',
    result_json TEXT NOT NULL DEFAULT '{}',
    status TEXT NOT NULL DEFAULT 'succeeded',
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS agent_memory (
    id TEXT PRIMARY KEY,
    group_id TEXT NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
    memory_key TEXT NOT NULL,
    memory_value_json TEXT NOT NULL DEFAULT '{}',
    updated_at TEXT NOT NULL,
    UNIQUE (group_id, memory_key)
);

CREATE TABLE IF NOT EXISTS agent_events (
    id TEXT PRIMARY KEY,
    group_id TEXT NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
    order_id TEXT,
    agent_name TEXT NOT NULL,
    event_type TEXT NOT NULL,
    message TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'completed',
    requires_approval INTEGER NOT NULL DEFAULT 0,
    timestamp TEXT NOT NULL,
    metadata_json TEXT NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS buyer_payments (
    id TEXT PRIMARY KEY,
    group_id TEXT NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
    order_id TEXT NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
    payment_ref TEXT NOT NULL DEFAULT '',
    payer_name TEXT NOT NULL DEFAULT '',
    paid_amount TEXT NOT NULL DEFAULT '0.00',
    notes TEXT,
    confirmed_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS material_stock (
    id TEXT PRIMARY KEY,
    group_id TEXT NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
    order_id TEXT NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
    material_name TEXT NOT NULL,
    unit TEXT NOT NULL DEFAULT 'units',
    purchased_qty TEXT NOT NULL DEFAULT '0',
    consumed_qty TEXT NOT NULL DEFAULT '0',
    unit_cost TEXT NOT NULL DEFAULT '0.00',
    supplier TEXT,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS costing_snapshots (
    id TEXT PRIMARY KEY,
    group_id TEXT NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
    order_id TEXT REFERENCES orders (id) ON DELETE SET NULL,
    version INTEGER NOT NULL DEFAULT 1,
    order_name TEXT NOT NULL,
    order_quantity INTEGER NOT NULL,
    total_cost TEXT NOT NULL,
    recommended_price TEXT NOT NULL,
    buyer_offer TEXT,
    status TEXT NOT NULL DEFAULT 'no_offer',
    breakdown_json TEXT NOT NULL DEFAULT '{}',
    client_created_at TEXT,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS allocation_approvals (
    id TEXT PRIMARY KEY,
    group_id TEXT NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
    order_id TEXT REFERENCES orders (id) ON DELETE SET NULL,
    required_skill TEXT NOT NULL,
    quantity_required INTEGER NOT NULL,
    due_date TEXT NOT NULL,
    weights_json TEXT NOT NULL DEFAULT '{}',
    allocated_total INTEGER NOT NULL,
    shortfall_quantity INTEGER NOT NULL DEFAULT 0,
    assignments_json TEXT NOT NULL DEFAULT '[]',
    audit_log_json TEXT NOT NULL DEFAULT '[]',
    approved_by TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS evidence_proofs (
    id TEXT PRIMARY KEY,
    group_id TEXT NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
    order_id TEXT NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
    proof_type TEXT NOT NULL,
    caption TEXT NOT NULL DEFAULT '',
    file_name TEXT NOT NULL,
    mime_type TEXT NOT NULL DEFAULT 'image/jpeg',
    original_bytes INTEGER NOT NULL DEFAULT 0,
    compressed_bytes INTEGER NOT NULL DEFAULT 0,
    image_data_url TEXT NOT NULL,
    uploaded_by TEXT NOT NULL,
    idempotency_key TEXT UNIQUE,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS otp_challenges (
    id TEXT PRIMARY KEY,
    mobile_e164 TEXT NOT NULL,
    otp_hash TEXT NOT NULL,
    role TEXT NOT NULL,
    member_id TEXT,
    group_id TEXT,
    provider TEXT NOT NULL DEFAULT 'mock',
    external_sid TEXT,
    expires_at TEXT NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    consumed INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_members_mobile_e164 ON members (mobile_e164);

CREATE TABLE IF NOT EXISTS group_invite_codes (
    code TEXT PRIMARY KEY,
    group_id TEXT NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK (role IN ('quality_checker', 'member')),
    created_at TEXT NOT NULL,
    UNIQUE (group_id, role)
);

CREATE TABLE IF NOT EXISTS keypad_members (
    id TEXT PRIMARY KEY,
    group_id TEXT NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
    member_name TEXT NOT NULL,
    phone_e164 TEXT NOT NULL,
    phone_10 TEXT NOT NULL,
    preferred_language TEXT NOT NULL DEFAULT 'mr' CHECK (preferred_language IN ('en', 'mr', 'hi')),
    created_by TEXT,
    created_at TEXT NOT NULL,
    UNIQUE (group_id, phone_e164)
);

CREATE TABLE IF NOT EXISTS announcements (
    id TEXT PRIMARY KEY,
    group_id TEXT NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
    category TEXT NOT NULL CHECK (category IN ('new_order', 'billing_status', 'payment_received', 'meeting_details', 'general')),
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    order_id TEXT REFERENCES orders (id) ON DELETE SET NULL,
    order_code TEXT,
    created_by TEXT NOT NULL,
    created_by_role TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS http_idempotency_records (
    idempotency_key TEXT PRIMARY KEY,
    group_id TEXT NOT NULL,
    method TEXT NOT NULL,
    path TEXT NOT NULL,
    status_code INTEGER NOT NULL,
    response_json TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS rag_documents (
    doc_id TEXT PRIMARY KEY,
    group_id TEXT,
    title TEXT NOT NULL,
    doc_type TEXT NOT NULL,
    language TEXT NOT NULL DEFAULT 'en',
    content TEXT NOT NULL,
    metadata_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS agent_checkpoints (
    thread_id TEXT NOT NULL,
    checkpoint_ns TEXT NOT NULL DEFAULT '',
    checkpoint_id TEXT NOT NULL,
    parent_checkpoint_id TEXT,
    checkpoint_type TEXT NOT NULL,
    checkpoint_data BLOB NOT NULL,
    metadata_type TEXT NOT NULL,
    metadata_data BLOB NOT NULL,
    metadata_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (thread_id, checkpoint_ns, checkpoint_id)
);

CREATE TABLE IF NOT EXISTS agent_checkpoint_blobs (
    thread_id TEXT NOT NULL,
    checkpoint_ns TEXT NOT NULL DEFAULT '',
    channel TEXT NOT NULL,
    version TEXT NOT NULL,
    value_type TEXT NOT NULL,
    value_data BLOB,
    PRIMARY KEY (thread_id, checkpoint_ns, channel, version)
);

CREATE TABLE IF NOT EXISTS agent_checkpoint_writes (
    thread_id TEXT NOT NULL,
    checkpoint_ns TEXT NOT NULL DEFAULT '',
    checkpoint_id TEXT NOT NULL,
    task_id TEXT NOT NULL,
    idx INTEGER NOT NULL,
    channel TEXT NOT NULL,
    value_type TEXT NOT NULL,
    value_data BLOB,
    task_path TEXT NOT NULL DEFAULT '',
    PRIMARY KEY (thread_id, checkpoint_ns, checkpoint_id, task_id, idx)
);

CREATE TABLE IF NOT EXISTS work_offers (
    id TEXT PRIMARY KEY,
    group_id TEXT NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
    order_id TEXT NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
    order_code TEXT NOT NULL,
    member_id TEXT NOT NULL REFERENCES members (id) ON DELETE CASCADE,
    member_name TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL CHECK (status IN ('accepted', 'declined')),
    committed_units INTEGER NOT NULL DEFAULT 0,
    unit_label TEXT NOT NULL DEFAULT 'units',
    idempotency_key TEXT UNIQUE,
    responded_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE (group_id, order_id, member_id)
);

CREATE INDEX IF NOT EXISTS idx_orders_group_id ON orders (group_id);
CREATE INDEX IF NOT EXISTS idx_work_offers_group_order ON work_offers (group_id, order_id);
CREATE INDEX IF NOT EXISTS idx_group_invite_codes_group_id ON group_invite_codes (group_id);
CREATE INDEX IF NOT EXISTS idx_keypad_members_group_id ON keypad_members (group_id);
CREATE INDEX IF NOT EXISTS idx_announcements_group_id ON announcements (group_id, created_at);
CREATE INDEX IF NOT EXISTS idx_proposals_group_id ON proposals (group_id);
CREATE INDEX IF NOT EXISTS idx_work_logs_group_order ON work_logs (group_id, order_id);
CREATE INDEX IF NOT EXISTS idx_payout_items_group_order ON payout_items (group_id, order_id);
CREATE INDEX IF NOT EXISTS idx_audit_events_group_id ON audit_events (group_id, created_at);
CREATE INDEX IF NOT EXISTS idx_agent_events_group_id ON agent_events (group_id, timestamp);
CREATE INDEX IF NOT EXISTS idx_otp_challenges_mobile ON otp_challenges (mobile_e164, created_at);
