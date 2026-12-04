-- UNNATI SQLite Schema

CREATE TABLE IF NOT EXISTS orders (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    category TEXT NOT NULL,
    quantity INTEGER NOT NULL,
    unit TEXT NOT NULL,
    deadline_days INTEGER NOT NULL,
    quoted_rate_per_unit REAL NOT NULL,
    buyer_name TEXT NOT NULL,
    shg_name TEXT NOT NULL,
    status TEXT NOT NULL,
    fair_wage_floor_per_unit REAL,
    estimated_margin_pct REAL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS proposals (
    id TEXT PRIMARY KEY,
    order_id TEXT NOT NULL,
    title TEXT NOT NULL,
    summary TEXT NOT NULL,
    proposed_rate_per_unit REAL NOT NULL,
    fair_wage_floor_per_unit REAL NOT NULL,
    status TEXT NOT NULL,
    approvals_count INTEGER NOT NULL DEFAULT 0,
    required_quorum INTEGER NOT NULL DEFAULT 3,
    created_at TEXT NOT NULL,
    FOREIGN KEY (order_id) REFERENCES orders (id)
);

CREATE TABLE IF NOT EXISTS work_logs (
    id TEXT PRIMARY KEY,
    order_id TEXT NOT NULL,
    member_id TEXT NOT NULL,
    member_name TEXT NOT NULL,
    units_completed INTEGER NOT NULL,
    hours_worked REAL NOT NULL,
    notes TEXT,
    status TEXT NOT NULL DEFAULT 'recorded',
    created_at TEXT NOT NULL,
    FOREIGN KEY (order_id) REFERENCES orders (id)
);

CREATE TABLE IF NOT EXISTS agent_events (
    id TEXT PRIMARY KEY,
    order_id TEXT,
    agent_name TEXT NOT NULL,
    event_type TEXT NOT NULL,
    message TEXT NOT NULL,
    timestamp TEXT NOT NULL,
    metadata_json TEXT NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS cost_snapshots (
    id TEXT PRIMARY KEY,
    order_id TEXT,
    order_name TEXT NOT NULL,
    order_quantity INTEGER NOT NULL,
    version INTEGER NOT NULL,
    total_cost REAL NOT NULL,
    recommended_price REAL NOT NULL,
    buyer_offer REAL,
    status TEXT NOT NULL,
    breakdown_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS allocation_plans (
    id TEXT PRIMARY KEY,
    order_id TEXT,
    required_skill TEXT NOT NULL,
    quantity_required INTEGER NOT NULL,
    allocated_total INTEGER NOT NULL,
    shortfall_quantity INTEGER NOT NULL,
    due_date TEXT NOT NULL,
    weights_json TEXT NOT NULL DEFAULT '{}',
    assignments_json TEXT NOT NULL DEFAULT '[]',
    audit_log_json TEXT NOT NULL DEFAULT '[]',
    status TEXT NOT NULL DEFAULT 'published',
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS quality_inspections (
    id TEXT PRIMARY KEY,
    order_id TEXT NOT NULL,
    inspector_name TEXT NOT NULL,
    accepted_quantity INTEGER NOT NULL,
    rework_quantity INTEGER NOT NULL DEFAULT 0,
    rejected_quantity INTEGER NOT NULL DEFAULT 0,
    checklist_json TEXT NOT NULL DEFAULT '[]',
    notes TEXT,
    passed INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    FOREIGN KEY (order_id) REFERENCES orders (id)
);

CREATE TABLE IF NOT EXISTS evidence_items (
    id TEXT PRIMARY KEY,
    order_id TEXT NOT NULL,
    title TEXT NOT NULL,
    category TEXT NOT NULL,
    captured_by TEXT NOT NULL,
    notes TEXT,
    image_data_url TEXT,
    created_at TEXT NOT NULL,
    FOREIGN KEY (order_id) REFERENCES orders (id)
);
