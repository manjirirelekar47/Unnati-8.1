-- UNNATI Supabase PostgreSQL + pgvector Migration Schema
-- Conventions:
--   * UUID primary keys & foreign keys
--   * TIMESTAMPTZ UTC timestamps
--   * Exact fixed-point NUMERIC(14, 2) / INR string precision (never floating-point REAL)
--   * Per-group Row-Level Security (RLS) enforced from auth.jwt() ->> 'group_id'

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS groups (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    primary_language TEXT NOT NULL DEFAULT 'en',
    fairness_weights JSONB NOT NULL DEFAULT '{"skill_weight": 0.4, "capacity_weight": 0.35, "balance_weight": 0.25}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS members (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id UUID NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('leader', 'member', 'checker')),
    mobile_e164 TEXT,
    skills JSONB NOT NULL DEFAULT '[]'::jsonb,
    available_capacity INTEGER NOT NULL DEFAULT 0,
    current_assigned_load INTEGER NOT NULL DEFAULT 0,
    is_available BOOLEAN NOT NULL DEFAULT TRUE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    language TEXT NOT NULL DEFAULT 'mr',
    photo_url TEXT,
    consent_recorded BOOLEAN NOT NULL DEFAULT TRUE,
    consent_recorded_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id UUID NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
    code TEXT NOT NULL,
    title TEXT NOT NULL,
    category TEXT NOT NULL,
    category_label TEXT NOT NULL,
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    unit TEXT NOT NULL,
    unit_meta JSONB NOT NULL DEFAULT '{}'::jsonb,
    deadline_days INTEGER NOT NULL CHECK (deadline_days > 0),
    due_date TIMESTAMPTZ NOT NULL,
    quoted_rate_per_unit NUMERIC(14, 2) NOT NULL,
    total_amount NUMERIC(14, 2) NOT NULL,
    buyer_name TEXT NOT NULL,
    shg_name TEXT NOT NULL,
    status TEXT NOT NULL,
    fair_wage_floor_per_unit NUMERIC(14, 2),
    labor_rate_per_unit NUMERIC(14, 2),
    estimated_margin_pct NUMERIC(6, 2),
    quality_checklist JSONB NOT NULL DEFAULT '[]'::jsonb,
    items JSONB NOT NULL DEFAULT '[]'::jsonb,
    buyer_paid BOOLEAN NOT NULL DEFAULT FALSE,
    quality_passed BOOLEAN NOT NULL DEFAULT FALSE,
    quorum_approved BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS cost_estimates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id UUID NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
    order_id UUID NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
    version INTEGER NOT NULL DEFAULT 1,
    order_quantity INTEGER NOT NULL CHECK (order_quantity > 0),
    pricing_mode TEXT NOT NULL DEFAULT 'markup',
    target_pct NUMERIC(6, 2) NOT NULL DEFAULT 20.00,
    total_material_cost NUMERIC(14, 2) NOT NULL,
    total_labour_cost NUMERIC(14, 2) NOT NULL,
    packaging_cost NUMERIC(14, 2) NOT NULL DEFAULT 0.00,
    transport_cost NUMERIC(14, 2) NOT NULL DEFAULT 0.00,
    utilities_cost NUMERIC(14, 2) NOT NULL DEFAULT 0.00,
    shared_overhead_cost NUMERIC(14, 2) NOT NULL DEFAULT 0.00,
    other_order_expenses NUMERIC(14, 2) NOT NULL DEFAULT 0.00,
    wastage_buffer_cost NUMERIC(14, 2) NOT NULL DEFAULT 0.00,
    total_cost NUMERIC(14, 2) NOT NULL,
    cost_per_unit NUMERIC(14, 2) NOT NULL,
    minimum_viable_price NUMERIC(14, 2) NOT NULL,
    recommended_price NUMERIC(14, 2) NOT NULL,
    price_per_unit NUMERIC(14, 2) NOT NULL,
    expected_profit NUMERIC(14, 2) NOT NULL,
    recommended_markup_pct NUMERIC(6, 2) NOT NULL,
    recommended_margin_pct NUMERIC(6, 2) NOT NULL,
    buyer_offer NUMERIC(14, 2),
    buyer_offer_status TEXT,
    wage_floor_ok BOOLEAN NOT NULL DEFAULT TRUE,
    warnings JSONB NOT NULL DEFAULT '[]'::jsonb,
    snapshot_hash TEXT NOT NULL,
    breakdown JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (order_id, version)
);

CREATE TABLE IF NOT EXISTS tasks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id UUID NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
    order_id UUID NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    required_skill TEXT NOT NULL,
    quantity_required INTEGER NOT NULL CHECK (quantity_required > 0),
    unit TEXT NOT NULL,
    due_date TIMESTAMPTZ NOT NULL,
    status TEXT NOT NULL DEFAULT 'not_started',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS assignments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id UUID NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
    order_id UUID NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
    task_id UUID NOT NULL REFERENCES tasks (id) ON DELETE CASCADE,
    member_id UUID NOT NULL REFERENCES members (id) ON DELETE CASCADE,
    assigned_quantity INTEGER NOT NULL CHECK (assigned_quantity >= 0),
    unit TEXT NOT NULL,
    due_date TIMESTAMPTZ NOT NULL,
    status TEXT NOT NULL DEFAULT 'not_started',
    skill_score NUMERIC(5, 2) NOT NULL DEFAULT 0.00,
    capacity_score NUMERIC(5, 2) NOT NULL DEFAULT 0.00,
    balance_score NUMERIC(5, 2) NOT NULL DEFAULT 0.00,
    composite_score NUMERIC(5, 2) NOT NULL DEFAULT 0.00,
    reason TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS work_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id UUID NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
    order_id UUID NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
    task_id UUID REFERENCES tasks (id) ON DELETE SET NULL,
    assignment_id UUID REFERENCES assignments (id) ON DELETE SET NULL,
    member_id UUID NOT NULL,
    member_name TEXT NOT NULL,
    units_completed INTEGER NOT NULL CHECK (units_completed > 0),
    unit TEXT NOT NULL DEFAULT 'units',
    hours_worked NUMERIC(6, 2) NOT NULL DEFAULT 4.00,
    notes TEXT,
    status TEXT NOT NULL DEFAULT 'recorded',
    idempotency_key TEXT UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS quality_checks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id UUID NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
    order_id UUID NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
    checkpoint_stage TEXT NOT NULL DEFAULT 'before_dispatch',
    checklist_item_id TEXT,
    work_log_id UUID REFERENCES work_logs (id) ON DELETE SET NULL,
    assignment_id UUID REFERENCES assignments (id) ON DELETE SET NULL,
    member_id UUID,
    label TEXT NOT NULL,
    required BOOLEAN NOT NULL DEFAULT TRUE,
    passed BOOLEAN NOT NULL DEFAULT FALSE,
    inspected_quantity INTEGER NOT NULL DEFAULT 0,
    accepted_quantity INTEGER NOT NULL DEFAULT 0,
    rework_quantity INTEGER NOT NULL DEFAULT 0,
    rejected_quantity INTEGER NOT NULL DEFAULT 0,
    checked_by UUID,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS defects (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id UUID NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
    order_id UUID NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
    quality_check_id UUID REFERENCES quality_checks (id) ON DELETE SET NULL,
    work_log_id UUID REFERENCES work_logs (id) ON DELETE SET NULL,
    assignment_id UUID REFERENCES assignments (id) ON DELETE SET NULL,
    member_id UUID,
    issue_type TEXT NOT NULL,
    affected_quantity INTEGER NOT NULL CHECK (affected_quantity > 0),
    severity TEXT NOT NULL DEFAULT 'minor',
    photo_url TEXT,
    notes TEXT,
    reported_by UUID,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS rework_records (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id UUID NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
    order_id UUID NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
    defect_id UUID REFERENCES defects (id) ON DELETE SET NULL,
    assigned_member_id UUID,
    rework_quantity INTEGER NOT NULL CHECK (rework_quantity > 0),
    resolved_quantity INTEGER NOT NULL DEFAULT 0 CHECK (resolved_quantity >= 0),
    rejected_quantity INTEGER NOT NULL DEFAULT 0 CHECK (rejected_quantity >= 0),
    follow_up_notes TEXT,
    recheck_passed BOOLEAN NOT NULL DEFAULT FALSE,
    recheck_by UUID,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    resolved_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS payout_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id UUID NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
    order_id UUID NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
    member_id UUID NOT NULL,
    member_name TEXT NOT NULL,
    task_name TEXT NOT NULL,
    logged_quantity INTEGER NOT NULL DEFAULT 0,
    accepted_quantity INTEGER NOT NULL DEFAULT 0,
    rework_quantity INTEGER NOT NULL DEFAULT 0,
    rejected_quantity INTEGER NOT NULL DEFAULT 0,
    unit_label TEXT NOT NULL DEFAULT 'units',
    piece_rate NUMERIC(14, 2) NOT NULL,
    gross_piece_earnings NUMERIC(14, 2) NOT NULL,
    bonus NUMERIC(14, 2) NOT NULL DEFAULT 0.00,
    deductions NUMERIC(14, 2) NOT NULL DEFAULT 0.00,
    net_payout NUMERIC(14, 2) NOT NULL,
    stage TEXT NOT NULL DEFAULT 'work_done',
    status TEXT NOT NULL DEFAULT 'pending',
    explanation_text TEXT NOT NULL DEFAULT '',
    explanation_facts JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS disputes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id UUID NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
    order_id UUID NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
    member_id UUID NOT NULL,
    payout_item_id UUID REFERENCES payout_items (id) ON DELETE SET NULL,
    reason TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open',
    resolution_notes TEXT,
    resolved_by UUID,
    bonus_amount NUMERIC(14, 2) NOT NULL DEFAULT 0.00,
    deduction_amount NUMERIC(14, 2) NOT NULL DEFAULT 0.00,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    resolved_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS audit_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id UUID NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
    entity_type TEXT NOT NULL,
    entity_id UUID NOT NULL,
    action TEXT NOT NULL,
    actor_id UUID NOT NULL,
    actor_role TEXT NOT NULL,
    details JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS proposals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id UUID NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
    order_id UUID NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
    proposal_type TEXT NOT NULL DEFAULT 'pricing_quote',
    title TEXT NOT NULL,
    summary TEXT NOT NULL,
    plain_explanation TEXT NOT NULL DEFAULT '',
    proposed_rate_per_unit NUMERIC(14, 2) NOT NULL,
    fair_wage_floor_per_unit NUMERIC(14, 2) NOT NULL,
    total_cost NUMERIC(14, 2),
    recommended_price NUMERIC(14, 2),
    buyer_offer NUMERIC(14, 2),
    warnings JSONB NOT NULL DEFAULT '[]'::jsonb,
    payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    status TEXT NOT NULL DEFAULT 'pending',
    approvals_count INTEGER NOT NULL DEFAULT 0,
    required_quorum INTEGER NOT NULL DEFAULT 3,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS approval_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id UUID NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
    order_id UUID NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
    proposal_id UUID REFERENCES proposals (id) ON DELETE CASCADE,
    request_type TEXT NOT NULL,
    title TEXT NOT NULL,
    total_eligible_members INTEGER NOT NULL,
    required_approvals INTEGER NOT NULL,
    quorum_percentage NUMERIC(5, 2) NOT NULL DEFAULT 50.00,
    status TEXT NOT NULL DEFAULT 'pending',
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS approvals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id UUID NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
    approval_request_id UUID NOT NULL REFERENCES approval_requests (id) ON DELETE CASCADE,
    member_id UUID NOT NULL,
    channel TEXT NOT NULL DEFAULT 'app',
    raw_reply TEXT NOT NULL,
    decision TEXT NOT NULL,
    replied_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (approval_request_id, member_id)
);

CREATE TABLE IF NOT EXISTS notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id UUID NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
    member_id UUID,
    channel TEXT NOT NULL DEFAULT 'sms_sim',
    recipient TEXT NOT NULL,
    message TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'sent',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS agent_runs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id UUID NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
    order_id UUID,
    trigger_event TEXT NOT NULL,
    supervisor_plan TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'completed',
    critic_passed BOOLEAN NOT NULL DEFAULT TRUE,
    started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    completed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS tool_calls (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id UUID NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
    agent_run_id UUID NOT NULL REFERENCES agent_runs (id) ON DELETE CASCADE,
    agent_name TEXT NOT NULL,
    tool_name TEXT NOT NULL,
    arguments JSONB NOT NULL DEFAULT '{}'::jsonb,
    result JSONB NOT NULL DEFAULT '{}'::jsonb,
    status TEXT NOT NULL DEFAULT 'succeeded',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS agent_memory (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id UUID NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
    memory_key TEXT NOT NULL,
    memory_value JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (group_id, memory_key)
);

CREATE TABLE IF NOT EXISTS agent_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id UUID NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
    order_id UUID,
    agent_name TEXT NOT NULL,
    event_type TEXT NOT NULL,
    message TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'completed',
    requires_approval BOOLEAN NOT NULL DEFAULT FALSE,
    timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb
);

-- RAG documents & chunks (matches backend/app/rag/store.py vector(256) + HNSW)
CREATE TABLE IF NOT EXISTS documents (
    doc_id TEXT PRIMARY KEY,
    group_id UUID NULL REFERENCES groups (id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    doc_type TEXT NOT NULL,
    language TEXT NOT NULL DEFAULT 'en',
    source_uri TEXT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS chunks (
    chunk_id TEXT PRIMARY KEY,
    doc_id TEXT NOT NULL REFERENCES documents (doc_id) ON DELETE CASCADE,
    group_id UUID NULL REFERENCES groups (id) ON DELETE CASCADE,
    doc_type TEXT NOT NULL,
    language TEXT NOT NULL DEFAULT 'en',
    chunk_index INTEGER NOT NULL,
    section TEXT NOT NULL,
    content TEXT NOT NULL,
    token_count INTEGER NOT NULL,
    embedding vector(256) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_chunks_embedding_hnsw
    ON chunks USING hnsw (embedding vector_cosine_ops)
    WITH (m = 16, ef_construction = 64);

-- Per-group Row-Level Security (RLS)
ALTER TABLE groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE members ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE cost_estimates ENABLE ROW LEVEL SECURITY;
ALTER TABLE tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE work_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE quality_checks ENABLE ROW LEVEL SECURITY;
ALTER TABLE defects ENABLE ROW LEVEL SECURITY;
ALTER TABLE rework_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE payout_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE disputes ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE proposals ENABLE ROW LEVEL SECURITY;
ALTER TABLE approval_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE agent_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE tool_calls ENABLE ROW LEVEL SECURITY;
ALTER TABLE agent_memory ENABLE ROW LEVEL SECURITY;
ALTER TABLE agent_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE chunks ENABLE ROW LEVEL SECURITY;

CREATE POLICY groups_select_own ON groups
    FOR SELECT USING (id = (auth.jwt() ->> 'group_id')::uuid);

CREATE POLICY members_group_isolation ON members
    FOR ALL USING (group_id = (auth.jwt() ->> 'group_id')::uuid)
    WITH CHECK (group_id = (auth.jwt() ->> 'group_id')::uuid);

CREATE POLICY orders_group_isolation ON orders
    FOR ALL USING (group_id = (auth.jwt() ->> 'group_id')::uuid)
    WITH CHECK (group_id = (auth.jwt() ->> 'group_id')::uuid);

CREATE POLICY cost_estimates_group_isolation ON cost_estimates
    FOR ALL USING (group_id = (auth.jwt() ->> 'group_id')::uuid)
    WITH CHECK (group_id = (auth.jwt() ->> 'group_id')::uuid);

CREATE POLICY tasks_group_isolation ON tasks
    FOR ALL USING (group_id = (auth.jwt() ->> 'group_id')::uuid)
    WITH CHECK (group_id = (auth.jwt() ->> 'group_id')::uuid);

CREATE POLICY assignments_group_isolation ON assignments
    FOR ALL USING (group_id = (auth.jwt() ->> 'group_id')::uuid)
    WITH CHECK (group_id = (auth.jwt() ->> 'group_id')::uuid);

CREATE POLICY work_logs_group_isolation ON work_logs
    FOR ALL USING (group_id = (auth.jwt() ->> 'group_id')::uuid)
    WITH CHECK (group_id = (auth.jwt() ->> 'group_id')::uuid);

CREATE POLICY quality_checks_group_isolation ON quality_checks
    FOR ALL USING (group_id = (auth.jwt() ->> 'group_id')::uuid)
    WITH CHECK (group_id = (auth.jwt() ->> 'group_id')::uuid);

CREATE POLICY defects_group_isolation ON defects
    FOR ALL USING (group_id = (auth.jwt() ->> 'group_id')::uuid)
    WITH CHECK (group_id = (auth.jwt() ->> 'group_id')::uuid);

CREATE POLICY rework_records_group_isolation ON rework_records
    FOR ALL USING (group_id = (auth.jwt() ->> 'group_id')::uuid)
    WITH CHECK (group_id = (auth.jwt() ->> 'group_id')::uuid);

CREATE POLICY payout_items_group_isolation ON payout_items
    FOR ALL USING (group_id = (auth.jwt() ->> 'group_id')::uuid)
    WITH CHECK (group_id = (auth.jwt() ->> 'group_id')::uuid);

CREATE POLICY disputes_group_isolation ON disputes
    FOR ALL USING (group_id = (auth.jwt() ->> 'group_id')::uuid)
    WITH CHECK (group_id = (auth.jwt() ->> 'group_id')::uuid);

-- Append-only audit_events: SELECT + INSERT only (no UPDATE/DELETE policies)
CREATE POLICY audit_events_select_group ON audit_events
    FOR SELECT USING (group_id = (auth.jwt() ->> 'group_id')::uuid);
CREATE POLICY audit_events_insert_group ON audit_events
    FOR INSERT WITH CHECK (group_id = (auth.jwt() ->> 'group_id')::uuid);

CREATE POLICY proposals_group_isolation ON proposals
    FOR ALL USING (group_id = (auth.jwt() ->> 'group_id')::uuid)
    WITH CHECK (group_id = (auth.jwt() ->> 'group_id')::uuid);

CREATE POLICY approval_requests_group_isolation ON approval_requests
    FOR ALL USING (group_id = (auth.jwt() ->> 'group_id')::uuid)
    WITH CHECK (group_id = (auth.jwt() ->> 'group_id')::uuid);

CREATE POLICY approvals_group_isolation ON approvals
    FOR ALL USING (group_id = (auth.jwt() ->> 'group_id')::uuid)
    WITH CHECK (group_id = (auth.jwt() ->> 'group_id')::uuid);

CREATE POLICY notifications_group_isolation ON notifications
    FOR ALL USING (group_id = (auth.jwt() ->> 'group_id')::uuid)
    WITH CHECK (group_id = (auth.jwt() ->> 'group_id')::uuid);

CREATE POLICY agent_runs_group_isolation ON agent_runs
    FOR ALL USING (group_id = (auth.jwt() ->> 'group_id')::uuid)
    WITH CHECK (group_id = (auth.jwt() ->> 'group_id')::uuid);

CREATE POLICY tool_calls_group_isolation ON tool_calls
    FOR ALL USING (group_id = (auth.jwt() ->> 'group_id')::uuid)
    WITH CHECK (group_id = (auth.jwt() ->> 'group_id')::uuid);

CREATE POLICY agent_memory_group_isolation ON agent_memory
    FOR ALL USING (group_id = (auth.jwt() ->> 'group_id')::uuid)
    WITH CHECK (group_id = (auth.jwt() ->> 'group_id')::uuid);

CREATE POLICY agent_events_group_isolation ON agent_events
    FOR ALL USING (group_id = (auth.jwt() ->> 'group_id')::uuid)
    WITH CHECK (group_id = (auth.jwt() ->> 'group_id')::uuid);

CREATE POLICY documents_group_or_shared ON documents
    FOR SELECT USING (
        group_id IS NULL OR group_id = (auth.jwt() ->> 'group_id')::uuid
    );
CREATE POLICY documents_insert_own ON documents
    FOR INSERT WITH CHECK (group_id = (auth.jwt() ->> 'group_id')::uuid);

CREATE POLICY chunks_group_or_shared ON chunks
    FOR SELECT USING (
        group_id IS NULL OR group_id = (auth.jwt() ->> 'group_id')::uuid
    );
CREATE POLICY chunks_insert_own ON chunks
    FOR INSERT WITH CHECK (group_id = (auth.jwt() ->> 'group_id')::uuid);

CREATE TABLE IF NOT EXISTS buyer_payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id UUID NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
    order_id UUID NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
    payment_ref TEXT NOT NULL DEFAULT '',
    payer_name TEXT NOT NULL DEFAULT '',
    paid_amount NUMERIC(14, 2) NOT NULL DEFAULT 0.00,
    notes TEXT,
    confirmed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS material_stock (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id UUID NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
    order_id UUID NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
    material_name TEXT NOT NULL,
    unit TEXT NOT NULL DEFAULT 'units',
    purchased_qty NUMERIC(14, 2) NOT NULL DEFAULT 0.00,
    consumed_qty NUMERIC(14, 2) NOT NULL DEFAULT 0.00,
    unit_cost NUMERIC(14, 2) NOT NULL DEFAULT 0.00,
    supplier TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS costing_snapshots (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id UUID NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
    order_id UUID REFERENCES orders (id) ON DELETE SET NULL,
    version INTEGER NOT NULL DEFAULT 1,
    order_name TEXT NOT NULL,
    order_quantity INTEGER NOT NULL,
    total_cost NUMERIC(14, 2) NOT NULL,
    recommended_price NUMERIC(14, 2) NOT NULL,
    buyer_offer NUMERIC(14, 2),
    status TEXT NOT NULL DEFAULT 'no_offer',
    breakdown_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    client_created_at TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS allocation_approvals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id UUID NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
    order_id UUID REFERENCES orders (id) ON DELETE SET NULL,
    required_skill TEXT NOT NULL,
    quantity_required INTEGER NOT NULL,
    due_date TEXT NOT NULL,
    weights_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    allocated_total INTEGER NOT NULL,
    shortfall_quantity INTEGER NOT NULL DEFAULT 0,
    assignments_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    audit_log_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    approved_by TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS evidence_proofs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id UUID NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
    order_id UUID NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
    proof_type TEXT NOT NULL,
    caption TEXT NOT NULL DEFAULT '',
    file_name TEXT NOT NULL,
    mime_type TEXT NOT NULL DEFAULT 'image/jpeg',
    original_bytes INTEGER NOT NULL DEFAULT 0,
    compressed_bytes INTEGER NOT NULL DEFAULT 0,
    image_data_url TEXT NOT NULL,
    uploaded_by TEXT NOT NULL,
    idempotency_key TEXT UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS otp_challenges (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    mobile_e164 TEXT NOT NULL,
    otp_hash TEXT NOT NULL,
    role TEXT NOT NULL,
    member_id TEXT,
    group_id UUID REFERENCES groups (id) ON DELETE CASCADE,
    provider TEXT NOT NULL DEFAULT 'mock',
    external_sid TEXT,
    expires_at TIMESTAMPTZ NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    consumed BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_members_mobile_e164 ON members (mobile_e164);
CREATE INDEX IF NOT EXISTS idx_otp_challenges_mobile_pg ON otp_challenges (mobile_e164, created_at);

ALTER TABLE buyer_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE material_stock ENABLE ROW LEVEL SECURITY;
ALTER TABLE costing_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE allocation_approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE evidence_proofs ENABLE ROW LEVEL SECURITY;
ALTER TABLE otp_challenges ENABLE ROW LEVEL SECURITY;

CREATE POLICY buyer_payments_group_isolation ON buyer_payments
    FOR ALL USING (group_id = (auth.jwt() ->> 'group_id')::uuid)
    WITH CHECK (group_id = (auth.jwt() ->> 'group_id')::uuid);

CREATE POLICY material_stock_group_isolation ON material_stock
    FOR ALL USING (group_id = (auth.jwt() ->> 'group_id')::uuid)
    WITH CHECK (group_id = (auth.jwt() ->> 'group_id')::uuid);

CREATE POLICY costing_snapshots_group_isolation ON costing_snapshots
    FOR ALL USING (group_id = (auth.jwt() ->> 'group_id')::uuid)
    WITH CHECK (group_id = (auth.jwt() ->> 'group_id')::uuid);

CREATE POLICY allocation_approvals_group_isolation ON allocation_approvals
    FOR ALL USING (group_id = (auth.jwt() ->> 'group_id')::uuid)
    WITH CHECK (group_id = (auth.jwt() ->> 'group_id')::uuid);

CREATE POLICY evidence_proofs_group_isolation ON evidence_proofs
    FOR ALL USING (group_id = (auth.jwt() ->> 'group_id')::uuid)
    WITH CHECK (group_id = (auth.jwt() ->> 'group_id')::uuid);

CREATE TABLE IF NOT EXISTS http_idempotency_records (
    idempotency_key TEXT PRIMARY KEY,
    group_id UUID NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
    method TEXT NOT NULL,
    path TEXT NOT NULL,
    status_code INTEGER NOT NULL,
    response_json JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS rag_documents (
    doc_id TEXT PRIMARY KEY,
    group_id UUID REFERENCES groups (id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    doc_type TEXT NOT NULL,
    language TEXT NOT NULL DEFAULT 'en',
    content TEXT NOT NULL,
    metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS agent_checkpoints (
    thread_id TEXT NOT NULL,
    checkpoint_ns TEXT NOT NULL DEFAULT '',
    checkpoint_id TEXT NOT NULL,
    parent_checkpoint_id TEXT,
    checkpoint_type TEXT NOT NULL,
    checkpoint_data BYTEA NOT NULL,
    metadata_type TEXT NOT NULL,
    metadata_data BYTEA NOT NULL,
    metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (thread_id, checkpoint_ns, checkpoint_id)
);

CREATE TABLE IF NOT EXISTS agent_checkpoint_blobs (
    thread_id TEXT NOT NULL,
    checkpoint_ns TEXT NOT NULL DEFAULT '',
    channel TEXT NOT NULL,
    version TEXT NOT NULL,
    value_type TEXT NOT NULL,
    value_data BYTEA,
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
    value_data BYTEA,
    task_path TEXT NOT NULL DEFAULT '',
    PRIMARY KEY (thread_id, checkpoint_ns, checkpoint_id, task_id, idx)
);

ALTER TABLE http_idempotency_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE rag_documents ENABLE ROW LEVEL SECURITY;

CREATE POLICY otp_challenges_group_isolation ON otp_challenges
    FOR ALL USING (group_id IS NULL OR group_id = (auth.jwt() ->> 'group_id')::uuid)
    WITH CHECK (group_id IS NULL OR group_id = (auth.jwt() ->> 'group_id')::uuid);

CREATE POLICY http_idempotency_group_isolation ON http_idempotency_records
    FOR ALL USING (group_id = (auth.jwt() ->> 'group_id')::uuid)
    WITH CHECK (group_id = (auth.jwt() ->> 'group_id')::uuid);

CREATE POLICY rag_documents_group_isolation ON rag_documents
    FOR ALL USING (group_id IS NULL OR group_id = (auth.jwt() ->> 'group_id')::uuid)
    WITH CHECK (group_id = (auth.jwt() ->> 'group_id')::uuid);

CREATE TABLE IF NOT EXISTS work_offers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id UUID NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
    order_id UUID NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
    order_code TEXT NOT NULL,
    member_id UUID NOT NULL REFERENCES members (id) ON DELETE CASCADE,
    member_name TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL CHECK (status IN ('accepted', 'declined')),
    committed_units INTEGER NOT NULL DEFAULT 0,
    unit_label TEXT NOT NULL DEFAULT 'units',
    idempotency_key TEXT UNIQUE,
    responded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (group_id, order_id, member_id)
);

ALTER TABLE work_offers ENABLE ROW LEVEL SECURITY;

CREATE POLICY work_offers_group_isolation ON work_offers
    FOR ALL USING (group_id = (auth.jwt() ->> 'group_id')::uuid)
    WITH CHECK (group_id = (auth.jwt() ->> 'group_id')::uuid);
