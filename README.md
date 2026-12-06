<p align="center">
  <img src="docs/assets/unnati-logo.jpg" alt="UNNATI Logo" width="220" />
</p>

<h1 align="center">UNNATI — Agentic Order Platform for Women’s Self-Help Groups</h1>

<p align="center">
  Organised bulk orders · Fair costing &amp; wage-floor guardrails · Equitable work allocation · Multilingual voice logging · Transparent group-approved payouts
</p>

<p align="center">
  <strong>Live App:</strong> <a href="https://unnati-two.vercel.app">unnati-two.vercel.app</a>
</p>

---

## Table of Contents

1. [Core Capabilities](#core-capabilities)
2. [System Architecture](#system-architecture)
3. [Frontend Architecture](#frontend-architecture)
4. [Backend Architecture](#backend-architecture)
5. [Workflows](#workflows)
   - [LangGraph Multi-Agent Workflow](#1-langgraph-multi-agent-workflow)
   - [End-to-End Order-to-Payout Lifecycle](#2-end-to-end-order-to-payout-lifecycle)
   - [Mobile SMS OTP Authentication Flow](#3-mobile-sms-otp-authentication-flow)
   - [Offline-First Sync & Idempotency Flow](#4-offline-first-sync--idempotency-flow)
6. [Tech Stack](#tech-stack)
7. [Repository Structure & Team Ownership](#repository-structure--team-ownership)
8. [Local Setup & Environment Variables](#local-setup--environment-variables)
9. [API Endpoints Overview](#api-endpoints-overview)
10. [Verification & Testing](#verification--testing)
11. [Deployment](#deployment)

---

## Core Capabilities

- **Role-Scoped Workspaces (`leader`, `member`, `checker`)**: Tailored navigation, route guards, and shared live/demo SHG data in English (`en`), Marathi (`mr`), and Hindi (`hi`).
- **Deterministic Money, Costing & Payout Engines (`backend/app/engines/`)**: Exact 2-decimal INR (`Decimal` / paise) arithmetic, statutory wage-floor guardrails (`MH-MWA-2026-GARMENT-Z2`), buyer-offer margin alerts, and hard 3-gate payout locks.
- **LangGraph Multi-Agent Orchestration (`backend/app/agents/`)**: Compiled `Supervisor → Specialist → Critic → Persist & Gate → Human Approval Gate` workflow with grounded-fact verification, deterministic fallback, and real-time Server-Sent Events (`/api/agents/stream`).
- **Silence-Is-Never-Consent Democracy (`backend/app/approvals/`)**: Majority quorum engine with expiry enforcement and multilingual SMS reply parsing (`YES 1` / `NO 2` / `HAAN` / `HO`).
- **Multilingual Voice Intake, Neural TTS & Grounded RAG (`backend/app/voice/`, `backend/app/rag/`)**: Voice work-log extraction with prompt-injection defense, `edge-tts` neural audio readback (`POST /api/tts`), and hybrid vector + lexical policy Q&A.
- **Offline-First Resilience (`frontend/src/lib/offline-queue.ts`)**: Dexie (IndexedDB) + `localStorage` queue with deterministic `Idempotency-Key` deduplication.
- **Mobile SMS OTP Login & Buyer Milestone Portal**: Two-step SMS OTP auth (Twilio Verify/SMS, MSG91, Fast2SMS, or mock mode) with WebOTP auto-fill, plus signed capability-token buyer payment links (`/buyer/[orderId]`).

---

## System Architecture

UNNATI separates **deterministic financial/operational truth** (Python engines + SQLite/PostgreSQL) from **natural-language synthesis** (Gemini LLM + RAG + Critic guardrail). No LLM ever computes prices, wages, or payout totals directly, and no automated workflow can bypass human quorum consent.

```mermaid
flowchart TB
    subgraph Clients["Client Layer (Mobile & Desktop Browsers)"]
        SHG["SHG Leader / Member / Checker"]
        BUYER["Institutional Buyer"]
    end

    subgraph Frontend["Next.js 16 PWA (Vercel: unnati-two.vercel.app)"]
        UI["App Router Pages + Design System + i18n (en / mr / hi)"]
        CLIENT["apiClient (Dual-Mode Router + fetch SSE)"]
        OFFLINE["Dexie IndexedDB Offline Queue + Mock Store"]
        UI --> CLIENT
        CLIENT <--> OFFLINE
    end

    subgraph Backend["FastAPI Platform API (Render: uvicorn app.main:app)"]
        AUTH["Auth & RBAC (JWT + X-Demo-Role + Buyer HMAC Tokens)"]
        ROUTES["REST + SSE API Router (/api/*)"]
        ENG["Deterministic Engines (Money, Cost, Wage Floor, Allocation, Readiness, Payout)"]
        GRAPH["LangGraph Supervisor + 6 Specialists + Critic + Human Gate"]
        RAG["Hybrid RAG + Gemini LLM Gateway"]
        VOICE["Voice Intake + edge-tts + SMS OTP Providers"]
        SCHED["APScheduler Monitor Scan"]
    end

    subgraph Storage["Persistence & External Services"]
        DB[("SQLite / PostgreSQL (database/schema.sql)")]
        SMS["Twilio / MSG91 / Fast2SMS"]
        GEMINI["Google Gemini API"]
    end

    SHG --> UI
    BUYER --> UI
    CLIENT -->|"HTTPS REST + Bearer JWT + SSE"| AUTH
    AUTH --> ROUTES
    ROUTES --> ENG
    ROUTES --> GRAPH
    ROUTES --> RAG
    ROUTES --> VOICE
    SCHED --> GRAPH
    GRAPH --> ENG
    GRAPH --> RAG
    GRAPH --> GEMINI
    VOICE --> SMS
    ROUTES --> DB
    ENG --> DB
```

### Key Architectural Guarantees
- **Strict Multi-Tenant Group Isolation**: Every API call resolves `group_id` server-side from the signed Bearer JWT (or `DEMO_GROUP_ID` in mock mode); cross-group access returns `403 Forbidden`.
- **Financial Precision**: All monetary fields use exact 2-decimal INR strings backed by `Decimal` and integer paise (`backend/app/engines/money.py`).
- **3-Gate Payout Lock**: Payout release is blocked (`409 Conflict`) unless `quality_passed = true` **AND** `buyer_paid = true` **AND** `quorum_approved = true`.

---

## Frontend Architecture

The frontend is a **Next.js 16 (App Router, Turbopack)** Progressive Web App in `frontend/` designed for warm editorial readability and offline-first rural usability.

```mermaid
flowchart TD
    LAYOUT["app/layout.tsx (Google Fonts: Lora, Plus Jakarta Sans, Noto Devanagari)"]
    PROV["components/providers/Providers.tsx"]
    I18N["lib/i18n.tsx (EN / MR / HI Dictionaries)"]
    ROLE["lib/role-context.tsx (Role Session & Route Guard)"]
    SHELL["components/layout/AppShell.tsx (Sticky Header, Role Nav, Policy Drawer, Footer)"]
    PAGES["App Router Workspace Pages (13 Routes)"]
    API["lib/api.ts (apiClient + fetch SSE + Idempotency)"]
    MSTORE["lib/mock-store.ts (localStorage Cross-Page Persistence)"]
    QUEUE["lib/offline-queue.ts (Dexie IndexedDB + Auto-Flush Banner)"]
    TSENG["lib/engines.ts (TypeScript Mirror for Instant Client Preview)"]

    LAYOUT --> PROV --> I18N --> ROLE --> SHELL --> PAGES
    PAGES --> TSENG
    PAGES --> API
    PAGES --> QUEUE
    API --> MSTORE
```

### Frontend Modules (`frontend/src/`)

| Layer | Key Files | Responsibility |
| --- | --- | --- |
| **App Routes** | `app/{page,login,orders,costing,allocation,proposals,work-log,quality,approvals,payouts,agents,evidence,buyer/[orderId]}/page.tsx` | Role-focused screens and buyer milestone portal |
| **Layout & Shell** | `components/layout/{AppShell,Footer}.tsx` | Sticky top bar, role-scoped navigation, language switcher, mobile drawer |
| **Feature Components** | `components/assistant/PolicyAssistantDrawer.tsx`, `components/allocation/MaterialAndCapacitySection.tsx`, `components/offline/OfflineQueueBanner.tsx`, `components/share/ShareSlipModal.tsx` | Grounded RAG Q&A drawer, multi-order capacity & raw material stock monitor, offline queue sync, WhatsApp/QR slips |
| **Design System & UI** | `components/design-system/*`, `components/ui/*`, `components/brand/*` | Peach-ivory tokens, `EditorialCard`, `ProgressMetric`, `AsymmetricPhotoFrame`, `WaveDivider`, shadcn/ui primitives |
| **API & State Layer** | `lib/api.ts`, `lib/mock-store.ts`, `lib/offline-queue.ts`, `lib/persisted-store.ts` | Dual-mode API client (`NEXT_PUBLIC_MOCK_MODE`), `fetch`-based authenticated SSE streaming, persistent demo store, Dexie offline queue |
| **Domain Helpers & i18n** | `lib/{engines,approvals-quorum,quality-inspection,work-log-voice,evidence-scorecard,material-capacity,rag-mock,role-access,tts,share-slip}.ts` | Client-side cost/allocation mirrors, SMS reply parser, canvas photo compression, Web Speech + neural TTS playback |

### Workspace Routes (`frontend/src/app/`)

| Route | Purpose | Permitted Roles |
| --- | --- | --- |
| `/` | Home overview & active order milestone progress | All roles |
| `/login` | Role selection, Mobile SMS OTP sign-in & demo reset | Public |
| `/orders` | Bulk order intake, checklist setup & dispatch readiness | `leader`, `checker` |
| `/costing` | Versioned fair-cost calculator, wage-floor check & quote creation | `leader` |
| `/allocation` | Fairness-weighted task split, capacity conflicts & material stock | `leader` |
| `/proposals` | Pending quotes/plans & approval inbox | `leader` |
| `/work-log` | Voice (`mr`/`hi`/`en`) & 1-tap keypad production logging | `member` |
| `/quality` | Batch inspection, defect tags, rework & dispatch gate | `checker` |
| `/approvals` | Group voting & SMS reply quorum evaluation (`YES 1` / `NO 2`) | `leader`, `member` |
| `/payouts` | 4-stage payout ledger, buyer payment link & release approval | `leader`, `member` |
| `/agents` | Live LangGraph activity timeline (SSE) & monitor risk scan | All roles |
| `/evidence` | Compressed photo proof gallery & upload | `leader`, `checker` |
| `/buyer/[orderId]` | Signed capability-token buyer milestone & payment confirmation | Buyer link |

---

## Backend Architecture

The backend is a **FastAPI** modular monolith in `backend/app/` backed by SQLite (zero-config default) or PostgreSQL/Supabase, designed so all business rules live in deterministic Python modules.

```mermaid
flowchart TB
    MAIN["app/main.py (FastAPI + CORS + Lifespan Monitor Scheduler)"]
    ROUTES["app/api/routes.py (REST & SSE Endpoints)"]
    AUTH["app/core/auth.py (JWT HS256, Buyer HMAC Tokens, Group Isolation)"]
    SMS["app/core/sms.py (Twilio Verify/SMS, MSG91, Fast2SMS, Mock)"]

    subgraph Engines["Deterministic Domain & Democracy Layer"]
        ENG["app/engines/ (money, cost_engine, wage_floor, allocation_engine, readiness_engine, payout_engine)"]
        APPR["app/approvals/ (parser, quorum)"]
    end

    subgraph AI["Agentic, RAG & Voice Layer"]
        AGENTS["app/agents/ (graph, nodes, tools, critic)"]
        RAG["app/rag/ (chunker, embeddings, store, retriever, seed_docs)"]
        LLM["app/llm/ (config, gateway with Gemini & mock fallback)"]
        VOICE["app/voice/ (intake, sanitization, readback)"]
    end

    DB["app/db/database.py (UnnatiDatabase + Audit Trail + Idempotency)"]
    SQL[("SQLite / PostgreSQL (database/schema.sql)")]

    MAIN --> ROUTES
    ROUTES --> AUTH
    ROUTES --> SMS
    ROUTES --> ENG
    ROUTES --> APPR
    ROUTES --> AGENTS
    ROUTES --> RAG
    ROUTES --> VOICE
    AGENTS --> ENG
    AGENTS --> RAG
    AGENTS --> LLM
    AGENTS --> DB
    ROUTES --> DB
    DB --> SQL
```

### Backend Packages (`backend/app/`)

| Package | Files | Responsibility |
| --- | --- | --- |
| `api/` | `routes.py` | FastAPI endpoints, SSE event streaming, neural TTS (`edge-tts`), error mapping |
| `core/` | `config.py`, `auth.py`, `sms.py` | Environment config, HS256 JWT + buyer token auth, RBAC, Indian mobile normalization & SMS dispatch |
| `schemas/` | `api.py` | Pydantic v2 contracts with INR decimal validation & camelCase/snake_case compatibility |
| `db/` | `database.py` | Thread-safe SQLite repository, automatic schema seeding, `Idempotency-Key` deduplication, `audit_events` log |
| `engines/` | `money.py`, `cost_engine.py`, `wage_floor.py`, `allocation_engine.py`, `readiness_engine.py`, `payout_engine.py` | Exact INR math, wage-floor compliance, skill/capacity/fairness scoring, dispatch readiness, 3-gate payout math |
| `agents/` | `graph.py`, `nodes.py`, `tools.py`, `critic.py` | LangGraph state machine, allow-listed tool executor, Critic fact-grounding verifier, human-gate checkpointing |
| `approvals/` | `parser.py`, `quorum.py` | Strict `YES 1` / `NO 2` multilingual SMS parser and majority quorum calculator (`silence != consent`) |
| `rag/` | `chunker.py`, `embeddings.py`, `store.py`, `retriever.py`, `seed_docs.py`, `eval_rag.py` | Document chunking, hybrid vector + lexical search, citation extraction, grounded Q&A |
| `llm/` | `config.py`, `gateway.py` | Gemini API gateway with structured JSON mode, automatic fallback, and deterministic mock mode |
| `voice/` | `intake.py`, `readback.py` | Multilingual `mr` / `hi` / `en` work-log extraction, prompt-injection stripping, read-back generation |
| `mocks/` | `seed_data.py` | Deterministic UUID demo dataset (Group A & isolated Group B, golden costing/payout scenarios, material lots) |

---

## Workflows

### 1. LangGraph Multi-Agent Workflow

Every AI workflow executes through a compiled LangGraph state machine (`backend/app/agents/graph.py`) with `MemorySaver` checkpointing, Critic fact verification, and an interrupt gate before human approval:

```mermaid
flowchart TD
    S(["START"]) --> SUP["supervisor_node: Route trigger & log workflow_started"]
    SUP --> SPEC["specialist_node: Run allow-listed tools + optional Gemini prose"]
    SPEC --> CRIT["critic_node: Verify all numbers, dates & wage/payout facts match tool outputs"]
    CRIT -->|"Passed"| PERSIST["persist_and_gate_node: Save proposal & emit SSE event"]
    CRIT -->|"Failed (retry <= 1)"| SPEC
    CRIT -->|"Failed after retry"| FB["fallback_node: Build deterministic template from verified facts"]
    FB --> PERSIST
    PERSIST -->|"requires_human_approval = true"| GATE["human_approval_gate_node (Interrupted until Quorum / Leader Decision)"]
    PERSIST -->|"No gate needed"| END_NODE(["END"])
    GATE -->|"resume_agent_workflow()"| END_NODE
```

#### Trigger-to-Specialist Routing (`backend/app/agents/nodes.py`)

| Trigger Event | Specialist | Allow-Listed Tools & Output |
| --- | --- | --- |
| `order_created` / `pricing_check` | `pricing` | Fetches order & material costs, computes fair cost + wage floor, creates pending `pricing_quote` proposal |
| `allocation_request` | `allocation` | Reads member skills & remaining capacity, runs fairness-weighted allocation, creates pending `allocation_plan` |
| `voice_entry` | `intake` | Wraps untrusted transcript, extracts work log safely, generates native-language readback |
| `quality_check` | `quality` | Queries buyer spec via RAG, computes order readiness, flags rework if short of target |
| `payout_explain` | `payout` | Computes payout ledger from accepted units & generates plain-language member earning breakdown |
| `monitor_scan` | `monitor` | Scans active orders (API or APScheduler) for deadline, stall, rework & payment risks; drafts rescue proposal |

---

### 2. End-to-End Order-to-Payout Lifecycle

```mermaid
sequenceDiagram
    actor Leader as SHG Leader
    actor Group as SHG Members
    actor Checker as Quality Checker
    actor Buyer as Institutional Buyer
    participant App as UNNATI Platform

    Leader->>App: 1. Create Bulk Order + Checklist (/orders)
    Leader->>App: 2. Run Fair Costing & Wage-Floor Check (/costing)
    App-->>Group: 3. Create Pricing Proposal & Request Quorum (/proposals)
    Group->>App: 4. Vote via App or SMS ("YES 1" / "HAAN") (/approvals)
    Leader->>App: 5. Approve Fair Work Allocation & Material Stock (/allocation)
    Group->>App: 6. Log Daily Units via Voice or Keypad (/work-log)
    Checker->>App: 7. Inspect Batch & Upload Photo Proof (/quality, /evidence)
    Buyer->>App: 8. Confirm Payment via Signed Buyer Link (/buyer/[orderId])
    Note over App: Payout Gate: quality_passed && buyer_paid && quorum_approved
    Leader->>App: 9. Release Transparent Member Payouts (/payouts)
```

---

### 3. Mobile SMS OTP Authentication Flow

1. User selects role (`leader`, `member`, or `checker`) on `/login` and enters a 10-digit Indian mobile number.
2. Frontend calls `POST /api/auth/otp/send`; backend normalizes to `+91XXXXXXXXXX`, enforces a **30-second cooldown**, generates a 6-digit OTP, stores an **HMAC-SHA256 hash** in `otp_challenges` (5-minute TTL, max 5 attempts), and dispatches via **Twilio Verify/SMS**, **MSG91**, **Fast2SMS**, or `mock` mode (WebOTP format `@unnati-two.vercel.app #<otp>`).
3. User submits the 6-digit OTP (`autoComplete="one-time-code"`) to `POST /api/auth/otp/verify`; backend verifies the hash (or Twilio Verify check), marks the challenge consumed, and returns a signed HS256 Bearer JWT (`AuthSessionResponse`).
4. In Demo Mode (`NEXT_PUBLIC_MOCK_MODE=true`), leaving the mobile field blank retains 1-click demo role sign-in.

---

### 4. Offline-First Sync & Idempotency Flow

1. When offline (or with simulated offline mode toggled on), mutations on `/work-log`, `/quality`, `/costing`, `/allocation`, `/approvals`, and `/evidence` are saved locally into **Dexie (IndexedDB)** (with `localStorage` fallback) tagged with a deterministic FNV-1a `idempotencyKey`.
2. `OfflineQueueBanner` displays the pending count and listens for browser `online` events (or manual **Sync Now**).
3. On reconnect, `flushOfflineQueue()` replays each item once with the `Idempotency-Key` header; the backend checks `idempotency_key` in SQLite (`work_logs`, `quality_checks`, `evidence_proofs`) so retries never create duplicate entries or double-count payouts.

---

## Tech Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | Next.js 16 (App Router, Turbopack), React 19, TypeScript, Tailwind CSS v4, shadcn/ui, Framer Motion, Dexie, Vitest |
| **Backend** | Python 3.12+, FastAPI, Pydantic v2, LangGraph, APScheduler, `edge-tts`, `httpx`, pytest |
| **Database** | Zero-config SQLite (`database/schema.sql`) with optional PostgreSQL/Supabase (`database/supabase_postgres_schema.sql`) |
| **Testing & CI** | pytest (99 tests), Vitest (52 tests), ESLint, Playwright E2E (`e2e/`), GitHub Actions (`.github/workflows/ci.yml`) |
| **Deployment** | Vercel (`frontend`) + Render (`render.yaml` for `backend`) |

---

## Repository Structure & Team Ownership

| Area | Path | Owner |
| --- | --- | --- |
| App Shell, UI Kit, Integration, CI/CD | `frontend/`, `.github/workflows/`, `scripts/`, `docs/`, `e2e/` | **Manjiri** |
| Core Frontend Modules | `frontend/src/app/{orders,proposals,payouts,agents}` | **Manjiri** |
| Backend API, Schemas, DB, RAG, LLM, Voice | `backend/app/{api,core,schemas,db,mocks,rag,llm,voice}`, `database/` | **Bhavesh** |
| Agentic Engines & Costing/Allocation UI | `backend/app/{agents,engines}`, `backend/evals`, `frontend/src/app/{costing,allocation}` | **Samruddhi** |
| Approvals, Quality, Work Log & Evidence UI | `backend/app/approvals`, `frontend/src/app/{work-log,quality,approvals,evidence}` | **Sharvari** |

---

## Local Setup & Environment Variables

### 1. Backend (FastAPI + SQLite)

```bash
cd backend
cp .env.example .env
python3 -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

- Health check: [http://localhost:8000/api/health](http://localhost:8000/api/health)
- Interactive OpenAPI docs: [http://localhost:8000/docs](http://localhost:8000/docs)

### 2. Frontend (Next.js PWA)

```bash
cd frontend
cp .env.example .env.local
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Environment Variables

#### Frontend (`frontend/.env.local`)
- `NEXT_PUBLIC_API_URL` — FastAPI base URL (default: `http://localhost:8000`)
- `NEXT_PUBLIC_MOCK_MODE` — `"true"` for offline/`localStorage` demo mode, `"false"` for live FastAPI backend

#### Backend (`backend/.env`)
- `MOCK_MODE` — `"true"` enables `X-Demo-Role` demo headers and mock LLM/SMS modes; `"false"` enforces Bearer JWT auth
- `DATABASE_URL` — Optional PostgreSQL URL (defaults to SQLite at `UNNATI_DB_PATH=database/unnati.db`)
- `CORS_ORIGINS` — Comma-separated allowed origins (includes `https://unnati-two.vercel.app` and `http://localhost:3000`)
- `UNNATI_AUTH_SECRET` — HMAC secret for JWTs, OTP hashes, and buyer payment tokens
- `GEMINI_API_KEY` — Gemini API key for live LLM/RAG/voice extraction (optional when `MOCK_MODE=true`)
- `SMS_PROVIDER` — `"mock"`, `"twilio"`, `"msg91"`, or `"fast2sms"` (paired with `TWILIO_*`, `MSG91_*`, or `FAST2SMS_API_KEY`)

---

## API Endpoints Overview

All endpoints live in [`backend/app/api/routes.py`](backend/app/api/routes.py):

- **Health & Demo**: `GET /health`, `GET /api/health`, `GET /api/demo/accounts`, `POST /api/demo/reset`
- **Auth & SMS OTP**: `POST /api/auth/session`, `POST /api/auth/otp/send`, `POST /api/auth/otp/verify`
- **Setup & Orders**: `GET /api/categories`, `GET|POST /api/groups`, `GET|POST /api/members`, `GET|POST /api/orders`, `GET /api/orders/{order_id}/readiness`
- **Costing & Proposals**: `POST /api/orders/{order_id}/cost-estimate`, `GET /api/orders/{order_id}/cost-estimates`, `GET|POST /api/costing/snapshots`, `GET|POST /api/proposals`, `POST /api/proposals/{proposal_id}/decision`, `POST /api/approvals/requests`, `POST /api/approvals/sms`
- **Allocation & Materials**: `POST /api/orders/{order_id}/allocate`, `GET /api/orders/{order_id}/assignments`, `PATCH /api/assignments/{assignment_id}`, `POST /api/allocation/approve`, `GET|POST /api/orders/{order_id}/materials`, `PATCH /api/materials/{material_id}`
- **Work Logs, Quality & Payouts**: `POST /api/work-logs`, `GET|POST /api/orders/{order_id}/quality-checks`, `GET /api/orders/{order_id}/payouts`, `POST /api/orders/{order_id}/payouts/approve`, `POST /api/orders/{order_id}/disputes`
- **Agents, Voice, RAG & Evidence**: `POST /api/agents/run`, `GET /api/agents/events`, `GET /api/agents/stream` (SSE), `GET /api/orders/{order_id}/risk`, `POST /api/monitor/run`, `POST /api/voice/intake`, `POST /api/tts`, `POST /api/rag/query`, `POST /api/rag/ingest`, `GET /api/audit-events`, `GET|POST /api/evidence`
- **Buyer Portal**: `GET /api/orders/{order_id}/buyer-link`, `GET /api/buyer/orders/{order_id}`, `POST /api/buyer/orders/{order_id}/confirm-payment`

---

## Verification & Testing

```bash
# Backend unit & integration tests (99 tests)
cd backend
python3 -m pytest

# Frontend typecheck, unit tests (52 tests), lint & production build
cd frontend
npx tsc --noEmit
npm test
npm run lint
npm run build

# End-to-end Playwright tests (with frontend dev server running)
cd e2e
npx playwright test --config=playwright.config.ts
```

---

## Deployment

- **Frontend (Vercel)**: Connected to `frontend/` ([unnati-two.vercel.app](https://unnati-two.vercel.app)). Configure `NEXT_PUBLIC_MOCK_MODE` and `NEXT_PUBLIC_API_URL` in Vercel Project Settings.
- **Backend (Render)**: Defined in [`render.yaml`](render.yaml) (`uvicorn app.main:app --host 0.0.0.0 --port $PORT`, health check `/api/health`).
