<p align="center">
  <img src="docs/assets/unnati-logo.jpg" alt="UNNATI Logo" width="220" />
</p>

<h1 align="center">UNNATI — Agentic Order Platform for Women’s Self-Help Groups</h1>

<p align="center">
  Bulk orders without chaos · Fair costing down to the paisa · Custom team &amp; member payouts · Voice logging in 3 languages · Human-voted approvals
</p>

<p align="center">
  <strong>Live App:</strong> <a href="https://unnati-two.vercel.app">unnati-two.vercel.app</a>
</p>

---

## Hey! What is UNNATI?

Imagine a Women's Self-Help Group (SHG) gets a big bulk order — like 100 cotton tote bags or 200 spice packs. Usually, everything happens on random paper notebooks and WhatsApp messages: nobody knows the true material cost, people forget who did how many units, someone gets underpaid, and payouts turn into arguments.

**UNNATI** fixes that whole mess with one clean web app (that even works offline!). Here is the coolest engineering rule behind the whole project:

> **AI never touches the math.**  
> Gemini + LangGraph write plain-language explanations, extract spoken work logs, and check buyer specs via RAG — while **every rupee, piece rate, wage floor, quality cut, and payout split** is calculated by deterministic Python/TypeScript math engines using integer paise (`Decimal`) so nothing can ever hallucinate or round wrong.

And even when AI suggests a plan or quote, **nothing goes live without human majority quorum** (`silence != consent`).

---

## Table of Contents

1. [What It Can Do](#what-it-can-do)
2. [System Architecture](#system-architecture)
3. [Frontend Architecture](#frontend-architecture)
4. [Backend Architecture](#backend-architecture)
5. [Core Workflows](#core-workflows)
   - [LangGraph Multi-Agent Pipeline](#1-langgraph-multi-agent-pipeline)
   - [End-to-End Order-to-Payout Lifecycle](#2-end-to-end-order-to-payout-lifecycle)
   - [Onboarding, Create New SHG & Invite Flow](#3-onboarding-create-new-shg--invite-flow)
   - [SMS OTP Login & Offline-First Queue](#4-sms-otp-login--offline-first-queue)
6. [Tech Stack](#tech-stack)
7. [Folder Structure & Team Ownership](#folder-structure--team-ownership)
8. [Running Locally](#running-locally)
9. [API Cheat Sheet](#api-cheat-sheet)
10. [Tests & Checks](#tests--checks)
11. [Deployment & Keep-Alive](#deployment--keep-alive)

---

## What It Can Do

- **Two Ways to Start (`/login`)**: Jump straight into the **Demo Workspace** (`Open Workspace`) OR hit **Create New SHG** to spin up a brand-new group from `0` with auto-generated `UNNATI-MEM-*` and `UNNATI-QC-*` invite codes. Members and Quality Checkers can join via invite code or Mobile SMS OTP.
- **Role-Based Screens (`leader`, `member`, `checker`)**: Each role sees only what they need, in **English (`en`)**, **Marathi (`mr`)**, or **Hindi (`hi`)**, backed by both static dictionaries and cached live translation (`POST /api/translate`).
- **Fair Costing & Custom Team Payments (`/costing`)**: Calculates raw materials, wastage, packaging/transport/overheads, coordination/QC fees, markup vs. margin, and buyer-offer loss alerts. Freshly created SHGs start completely at `0` (no hardcoded sample numbers), and you can pick official minimum-wage floors (`₹420` / `₹480` / `₹540` per day), enter a **Custom Rate (`₹/day`)**, or build a **Payment Breakdown for Everyone** (`Member / Role` rows that auto-sum Total Labour and Person-Days).
- **Smart Work Sharing & Stock (`/allocation`)**: Matches order tasks to member skills and remaining capacity, tracks raw material stock (`material_stock`), and logs every leader override.
- **Work Offers + Voice & 1-Tap Keypad Logging (`/work-offers`, `/work-log`)**: Members accept/respond to work offers, record daily output using voice transcripts/audio (`POST /api/voice/intake`, `POST /api/voice/intake-audio`) with prompt-injection stripping, or use keypad member IDs.
- **3-Tier Precision Quality & Evidence (`/quality`, `/evidence`)**: Inspectors grade work into **Grade A**, **Rework**, or **Rejected** (with automatic rejection allowance caps and 10% stipend rules in `precision_engine.py`), resolve rework batches, and upload compressed proof photos.
- **Democratic Group Voting (`/proposals`, `/approvals`)**: Majority quorum engine (`backend/app/approvals/quorum.py`) with strict deadline expiry and multilingual SMS reply parsing (`YES 1`, `NO 2`, `HAAN`, `HO`).
- **3-Gate Locked Payouts + UPI QR (`/payouts`, `/buyer/[orderId]`)**: Money cannot be released (`409 Conflict`) until **Quality Passed** + **Buyer Paid** (confirmed via signed buyer milestone link) + **Quorum Approved** are all `true`. Supports UPI QR slips (`qrcode.react`), cash confirmations, CSV/print payout registers, and dispute tracking.
- **Member & SHG Progress Tracker (`/progress`)**: Monthly green work activity calendar, quality-accepted units, approved earnings vs. verified payments (`Pending Balance = Approved Earnings − Verified Payments`), and a unified per-order work & payout timeline (with leader-level SHG member inspection).
- **Interactive Guided Tour (`/tour` + Spotlight Overlays)**: Built-in step-by-step interactive walkthroughs for Leader, Member, and Quality Checker flows (`PreLoginIntroModal`, `LoginSpotlightOverlay`, `SpotlightTourOverlay`, `TourCompanionPill`), plus a `/tour` sandbox walkthrough.
- **Neural Read-Aloud + Policy Q&A Assistant**: `edge-tts` audio summaries (`POST /api/tts`) on workspace pages plus a floating policy RAG drawer (`POST /api/rag/query`, `POST /api/rag/ingest-pdf`).
- **Offline-First Sync (`Dexie` IndexedDB)**: Works even if signal drops mid-shift — actions queue locally with deterministic `Idempotency-Key` hashes and replay cleanly when back online.

---

## System Architecture

Think of UNNATI as three clear layers talking to each other: a **Next.js 16 PWA** in the browser, a **FastAPI server** running deterministic math + LangGraph AI workflows, and a **SQLite / PostgreSQL database** keeping everything isolated per SHG (`group_id`).

```mermaid
flowchart TB
    subgraph Users["Who Uses It"]
        L["SHG Leader"]
        M["SHG Member"]
        QC["Quality Checker"]
        B["Institutional Buyer"]
    end

    subgraph FE["Next.js 16 Frontend (Vercel: unnati-two.vercel.app)"]
        APP["18 App Router Pages + Guided Tour + Warm UI + EN/MR/HI/KN"]
        API["apiClient (Dual Mode + fetch SSE + Idempotency Keys)"]
        OFF["Dexie IndexedDB Queue + localStorage Mock Store"]
        APP --> API
        API <--> OFF
    end

    subgraph BE["FastAPI Backend (Render: uvicorn app.main:app)"]
        AUTH["JWT Auth + X-Demo-Role + Buyer HMAC Tokens"]
        ROUTER["REST + SSE Router (backend/app/api/routes.py)"]
        ENG["Deterministic Engines (Money, Cost, Precision, Allocation, Readiness, Payout)"]
        AGENT["LangGraph Workflow (Supervisor -> Specialist -> Critic -> Human Gate)"]
        AIUTIL["Hybrid RAG + Gemini Gateway + Translate + Voice + edge-tts"]
        SCHED["APScheduler Risk Monitor"]
    end

    subgraph Data["Storage & External APIs"]
        DB[("SQLite (default) or PostgreSQL / Supabase")]
        SMS["SMS OTP: Twilio / MSG91 / Fast2SMS / Mock"]
        GEM["Google Gemini API"]
    end

    L & M & QC --> APP
    B --> APP
    API -->|"HTTPS + Bearer JWT + SSE"| AUTH
    AUTH --> ROUTER
    ROUTER --> ENG
    ROUTER --> AGENT
    ROUTER --> AIUTIL
    SCHED --> AGENT
    AGENT --> ENG
    AGENT --> AIUTIL
    AIUTIL --> GEM
    AUTH --> SMS
    ROUTER & ENG & AGENT --> DB
```

### Non-Negotiable Engineering Guardrails
- **Strict Tenant Isolation**: `group_id` comes from the verified server JWT (or demo context in mock mode). Trying to read/edit another group's order returns `403 Forbidden`.
- **Exact Money Math**: Every amount uses Python `Decimal` (`ROUND_HALF_UP`) and integer paise (`backend/app/engines/money.py` mirrored in `frontend/src/lib/engines.ts`). Zero floating-point drift.
- **Hard 3-Gate Payout Lock**: `quality_passed && buyer_paid && quorum_approved` must all pass before payouts can settle.

---

## Frontend Architecture

Built with **Next.js 16 (App Router + Turbopack)**, **React 19**, **TypeScript**, **Tailwind CSS v4**, **shadcn/ui**, and **Framer Motion**.

```mermaid
flowchart TD
    LAY["app/layout.tsx (Lora + Plus Jakarta Sans + Noto Devanagari Fonts)"]
    PROV["components/providers/Providers.tsx"]
    I18N["lib/i18n.tsx (EN / MR / HI / KN Dictionaries + Live Translate)"]
    ROLE["lib/role-context.tsx (Auth Session, groupId, Role Switching)"]
    TTS["lib/read-aloud-context.tsx (Page Read-Aloud Summaries + edge-tts)"]
    SHELL["components/layout/AppShell.tsx (Top Nav, Mobile Drawer, Policy RAG Drawer, Route Guard)"]
    ROUTES["18 App Router Pages"]
    APIC["lib/api.ts (Live FastAPI Client / Mock Fallback + SSE)"]
    DEX["lib/offline-queue.ts (Dexie IndexedDB + Auto-Flush)"]
    MS["lib/mock-store.ts (Cross-Page localStorage Store)"]
    MIR["lib/engines.ts (Instant Client Preview Mirrors)"]

    LAY --> PROV --> I18N --> ROLE --> TTS --> SHELL --> ROUTES
    ROUTES --> MIR
    ROUTES --> APIC
    ROUTES --> DEX
    APIC --> MS
```

### All 18 App Routes (`frontend/src/app/`)

| Route | What Happens Here | Who Can Open It |
| --- | --- | --- |
| `/` | Dashboard overview, active order milestones & quick links | All roles |
| `/login` | Role picker, **Open Workspace** / **Create New SHG** / **Join with Invite**, Mobile SMS OTP | Public |
| `/tour` | Interactive sandbox walkthrough of role workflows + spotlight guided tour | All roles |
| `/profile` | Personal profile, skills, UPI ID, group invite codes & keypad members | All signed-in roles |
| `/progress` | Monthly work activity calendar, approved earnings vs. verified payouts & unified timeline | All signed-in roles |
| `/orders` | Bulk order intake, member roster, quality checklists & buyer links | `leader`, `checker` |
| `/costing` | Fair-cost calculator, custom `₹/day` floor, per-person payment builder, snapshots & quotes | `leader` |
| `/allocation` | Fairness slider, work-split modes, capacity check & raw material stock | `leader` |
| `/proposals` | Pending quotes & rescue plans waiting for approval | `leader` |
| `/work-log` | Daily work logging via multilingual voice (`mr`/`hi`/`en`) or 1-tap keypad | `member` |
| `/work-offers` | Consolidated active work offers & member response actions | `member` |
| `/quality` | 3-tier precision grading (Grade A / Rework / Rejected), defect tags & dispatch gate | `checker` |
| `/approvals` | Group democratic voting & SMS reply quorum checks (`YES 1` / `NO 2`) | `leader`, `member` |
| `/payouts` | 4-stage payout stepper, UPI QR codes (`qrcode.react`), cash confirm, CSV export & disputes | `leader`, `member` |
| `/agents` | Live LangGraph SSE timeline & on-demand Monitor risk scan | All roles |
| `/announcements` | Shared SHG notices for orders, billing, payments & meetings | All roles |
| `/evidence` | Client-compressed photo proof gallery & upload | `leader`, `checker` |
| `/buyer/[orderId]` | Signed capability-token portal for institutional buyers to confirm payment | Buyer link |

---

## Backend Architecture

The backend (`backend/app/`) is a **FastAPI** modular monolith. Out of the box it runs on SQLite (`database/unnati.db`), and it can also run against PostgreSQL/Supabase via `pg_adapter.py`.

```mermaid
flowchart TB
    MAIN["app/main.py (FastAPI + CORS + Lifespan APScheduler)"]
    ROUTES["app/api/routes.py (78 REST & SSE Endpoints)"]
    CORE["app/core/ (config.py, auth.py JWT+HMAC, sms.py OTP Providers)"]

    subgraph Logic["Pure Deterministic Domain Layer"]
        ENG["app/engines/ (money, cost_engine, precision_engine, wage_floor, allocation_engine, readiness_engine, payout_engine)"]
        APPR["app/approvals/ (parser.py, quorum.py)"]
    end

    subgraph AgentsAI["LangGraph, RAG, Translation & Voice"]
        AG["app/agents/ (graph.py, nodes.py, tools.py, critic.py, sqlite_checkpointer.py)"]
        RAG["app/rag/ (chunker, pdf_extract, embeddings, store, retriever, seed_docs, eval_rag)"]
        LLM["app/llm/ (config, gateway, translate)"]
        VOI["app/voice/ (intake, readback, tts)"]
    end

    DATA["app/db/ (database.py, pg_adapter.py)"]
    SQL[("database/schema.sql & supabase_postgres_schema.sql")]

    MAIN --> ROUTES
    ROUTES --> CORE
    ROUTES --> ENG & APPR & AG & RAG & LLM & VOI
    AG --> ENG & RAG & LLM & DATA
    ROUTES --> DATA
    DATA --> SQL
```

### Inside `backend/app/`

| Folder | Key Files | What It Actually Does |
| --- | --- | --- |
| `api/` | `routes.py` | REST endpoints, SSE agent event stream, PDF upload, TTS streaming |
| `core/` | `config.py`, `auth.py`, `sms.py` | Env settings, HS256 JWT + buyer HMAC verification, RBAC, Twilio/MSG91/Fast2SMS/mock OTP |
| `schemas/` | `api.py` | Strict Pydantic v2 contracts with decimal INR checks |
| `db/` | `database.py`, `pg_adapter.py` | Thread-safe SQLite + PostgreSQL runtime adapter, idempotency cache, `audit_events` |
| `engines/` | `money.py`, `cost_engine.py`, `precision_engine.py`, `wage_floor.py`, `allocation_engine.py`, `readiness_engine.py`, `payout_engine.py` | Exact INR arithmetic, 3-tier Grade A/Rework/Rejection caps, fairness allocation, 3-gate payout locks |
| `agents/` | `graph.py`, `nodes.py`, `tools.py`, `critic.py`, `sqlite_checkpointer.py` | Compiled LangGraph graph with persistent SQLite checkpoints, allow-listed tools, Critic verification |
| `approvals/` | `parser.py`, `quorum.py` | Multilingual `YES 1`/`NO 2` SMS parser & expiry-enforced quorum evaluator |
| `rag/` | `chunker.py`, `pdf_extract.py`, `embeddings.py`, `store.py`, `retriever.py`, `seed_docs.py`, `eval_rag.py` | Chunking, PDF text extraction, hybrid vector + lexical retrieval, citations & eval suite |
| `llm/` | `config.py`, `gateway.py`, `translate.py` | Gemini gateway with structured JSON + mock fallback, plus cached UI translation |
| `voice/` | `intake.py`, `readback.py`, `tts.py` | Voice log parsing, prompt-injection sanitization, native readback & `edge-tts` MP3 synthesis |
| `mocks/` | `seed_data.py` | Deterministic UUID demo seed data (Group A & isolated Group B) |

---

## Core Workflows

### 1. LangGraph Multi-Agent Pipeline

Every automated workflow goes through a compiled LangGraph state machine (`backend/app/agents/graph.py`) backed by `sqlite_checkpointer.py`. Notice the **Critic** loop: if Gemini writes a single number or date that doesn't match the tool outputs, Critic rejects it and falls back to a verified deterministic template.

```mermaid
flowchart TD
    S(["START"]) --> SUP["supervisor_node: Pick specialist by trigger + log start"]
    SUP --> SPEC["specialist_node: Run allow-listed engines/RAG tools + optional Gemini summary"]
    SPEC --> CRIT["critic_node: Cross-check every INR figure, date & rule against tool facts"]
    CRIT -->|"Passed"| PERSIST["persist_and_gate_node: Save proposal & push SSE event"]
    CRIT -->|"Failed (retry <= 1)"| SPEC
    CRIT -->|"Still failed"| FB["fallback_node: Safe deterministic template from verified tool outputs"]
    FB --> PERSIST
    PERSIST -->|"Needs human sign-off"| GATE["human_approval_gate_node (Paused in SQLite checkpointer)"]
    PERSIST -->|"Auto-complete"| END_NODE(["END"])
    GATE -->|"resume_agent_workflow()"| END_NODE
```

| Trigger (`nodes.py`) | Specialist | What It Does |
| --- | --- | --- |
| `order_created` / `pricing_check` | `pricing` | Runs deterministic costing + wage floor check, creates pending `pricing_quote` proposal |
| `allocation_request` | `allocation` | Checks member skills & free capacity, computes balanced split, creates `allocation_plan` |
| `voice_entry` | `intake` | Sanitizes untrusted voice text, extracts units & member, builds native-language readback |
| `quality_check` | `quality` | Pulls buyer spec from RAG, checks readiness & flags rework shortfalls |
| `payout_explain` | `payout` | Computes member payouts from Grade A units + writes plain-language earning summary |
| `monitor_scan` | `monitor` | Scans active orders for deadline, stall, rework & payment risks and drafts rescue alerts |

---

### 2. End-to-End Order-to-Payout Lifecycle

```mermaid
sequenceDiagram
    actor Leader as SHG Leader
    actor Group as SHG Members
    actor Checker as Quality Checker
    actor Buyer as Institutional Buyer
    participant App as UNNATI Platform

    Leader->>App: 1. Create Order + Quality Checklist (/orders)
    Leader->>App: 2. Calculate Cost, Custom Wage Floor & Team Pay (/costing)
    App-->>Group: 3. Create Quote Proposal (/proposals)
    Group->>App: 4. Vote via App or SMS ("YES 1" / "HO" / "HAAN") (/approvals)
    Leader->>App: 5. Split Work & Track Material Stock (/allocation)
    Group->>App: 6. Accept Work Offers & Log Output via Voice/Keypad (/work-offers, /work-log)
    Checker->>App: 7. Grade Batch (Grade A / Rework / Reject) + Upload Proof (/quality, /evidence)
    Buyer->>App: 8. Confirm Payment on Signed Link (/buyer/[orderId])
    Note over App: Hard Gate: quality_passed && buyer_paid && quorum_approved
    Leader->>App: 9. Settle Payouts via UPI QR or Cash Confirm (/payouts)
```

---

### 3. Onboarding, Create New SHG & Invite Flow

1. On `/login`, each role has **2 clear workspace options**:
   - **Leader**: **Open Workspace** (existing/demo SHG) OR **Create New SHG** (`POST /api/groups/create`), which provisions an isolated `group_id`, fresh empty workspace, and unique `UNNATI-MEM-*` & `UNNATI-QC-*` invite codes.
   - **Member / Quality Checker**: **Direct Login** OR **Join with Invite** (`POST /api/auth/join-invite`), validating the invite code role before issuing a group-scoped JWT.
2. First-time sign-ins route to `/profile` (`GET|PUT /api/profile/me`) to complete name, skills, UPI ID, and (for leaders) view/rotate invite codes and register keypad-only members.

---

### 4. SMS OTP Login & Offline-First Queue

- **SMS OTP (`POST /api/auth/otp/send` → `POST /api/auth/otp/verify`)**: Normalizes Indian numbers (`+91XXXXXXXXXX`), enforces a 30s cooldown, stores an HMAC-SHA256 hash (`otp_challenges`, 5-min TTL, max 5 tries), and sends via Twilio Verify/SMS, MSG91, Fast2SMS, or WebOTP mock mode.
- **Offline Sync (`frontend/src/lib/offline-queue.ts`)**: When offline (or **Simulate Offline** is toggled), actions save into **Dexie (IndexedDB)** with deterministic FNV-1a `Idempotency-Key` headers. Once back online, `AppShell` / `OfflineQueueBanner` replays them without creating duplicate database records.

---

## Tech Stack

| Layer | Stack |
| --- | --- |
| **Frontend** | Next.js 16 (App Router, Turbopack), React 19, TypeScript, Tailwind CSS v4, shadcn/ui, Framer Motion, Dexie, `qrcode.react`, Vitest |
| **Backend** | Python 3.12+, FastAPI, Pydantic v2, LangGraph, APScheduler, `edge-tts`, `httpx`, pytest |
| **Database** | SQLite (`database/schema.sql`, zero-config default) or PostgreSQL / Supabase (`database/supabase_postgres_schema.sql`) |
| **CI & E2E** | pytest (**139 tests**), Vitest (**23 files / 124 tests**), ESLint, Playwright E2E (`e2e/`), GitHub Actions (`.github/workflows/ci.yml`) |
| **Hosting** | Vercel (`frontend`) + Render (`render.yaml` for `backend`) |

---

## Folder Structure & Team Ownership

| Area | Path | Owner |
| --- | --- | --- |
| App Shell, UI Kit, Orders/Proposals/Payouts/Agents, CI & E2E | `frontend/`, `.github/workflows/`, `scripts/`, `docs/`, `e2e/` | **Manjiri** |
| Backend API, Auth, SMS OTP, DB, RAG, LLM, Translate & Voice | `backend/app/{api,core,schemas,db,mocks,rag,llm,voice}`, `database/` | **Bhavesh** |
| LangGraph Agents, Math Engines & Costing/Allocation UI | `backend/app/{agents,engines}`, `backend/evals`, `frontend/src/app/{costing,allocation}` | **Samruddhi** |
| Quorum Approvals, Work Offers/Logs, Quality, Announcements & Evidence | `backend/app/approvals`, `frontend/src/app/{work-log,work-offers,quality,approvals,announcements,evidence}` | **Sharvari** |

---

## Running Locally

### 1. Start the Backend (FastAPI)

```bash
cd backend
cp .env.example .env
python3 -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

- Health check: [http://localhost:8000/api/health](http://localhost:8000/api/health)
- Swagger API docs: [http://localhost:8000/docs](http://localhost:8000/docs)

### 2. Start the Frontend (Next.js PWA)

```bash
cd frontend
cp .env.example .env.local
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Environment Variables

**Frontend (`frontend/.env.local`)**
- `NEXT_PUBLIC_API_URL` — Backend URL (default: `http://localhost:8000`)
- `NEXT_PUBLIC_MOCK_MODE` — `"true"` for offline/`localStorage` demo mode, `"false"` to talk to FastAPI

**Backend (`backend/.env`)**
- `MOCK_MODE` — `"true"` for `X-Demo-Role` + mock AI/SMS fallback; `"false"` enforces JWT auth
- `DATABASE_URL` — Optional PostgreSQL/Supabase URL (leave blank to use SQLite at `UNNATI_DB_PATH=database/unnati.db`)
- `CORS_ORIGINS` — Allowed browser origins (`https://unnati-two.vercel.app`, `http://localhost:3000`)
- `UNNATI_AUTH_SECRET` — Secret key for signing JWTs, OTP hashes, and buyer tokens
- `GEMINI_API_KEY` — Google Gemini key for live LLM/RAG/voice/translation (optional when `MOCK_MODE=true`)
- `SMS_PROVIDER` — `"mock"`, `"twilio"`, `"msg91"`, or `"fast2sms"`

---

## API Cheat Sheet

All endpoints are defined in [`backend/app/api/routes.py`](backend/app/api/routes.py):

- **Health & Demo**: `GET /api/health`, `GET /api/demo/accounts`, `POST /api/demo/reset`
- **Auth, Invites, Profile & Progress**: `POST /api/auth/session`, `POST /api/auth/otp/send`, `POST /api/auth/otp/verify`, `POST /api/auth/register-group`, `POST /api/auth/join-invite`, `GET|PUT /api/profile/me`, `GET /api/progress`
- **Groups, Invites & Members**: `GET /api/categories`, `GET|POST /api/groups`, `POST /api/groups/create`, `GET /api/groups/{group_id}/invites`, `POST /api/groups/{group_id}/invites/rotate`, `POST /api/groups/{group_id}/keypad-members`, `GET|POST /api/members`, `PATCH|DELETE /api/members/{member_id}`
- **Orders & Costing**: `GET|POST /api/orders`, `GET /api/orders/{order_id}/readiness`, `POST /api/orders/{order_id}/cost-estimate`, `GET /api/orders/{order_id}/cost-estimates`, `GET|POST /api/costing/snapshots`, `POST /api/costing`
- **Allocation & Materials**: `POST /api/orders/{order_id}/allocate`, `GET /api/orders/{order_id}/assignments`, `PATCH /api/assignments/{assignment_id}`, `POST /api/allocation/approve`, `GET|POST /api/orders/{order_id}/materials`, `PATCH /api/materials/{material_id}`
- **Work Offers & Logs**: `GET /api/work-offers`, `POST /api/work-offers/{order_id}/respond`, `POST /api/work-logs`
- **Quality & Evidence**: `GET|POST /api/orders/{order_id}/quality-checks`, `POST /api/orders/{order_id}/rework/{rework_id}/resolve`, `GET /api/quality/{order_id}`, `PUT /api/quality/{order_id}/member/{member_id}`, `GET|POST /api/evidence`
- **Proposals, Approvals & Payouts**: `GET|POST /api/proposals`, `POST /api/proposals/{proposal_id}/decision`, `POST /api/approvals/requests`, `POST /api/approvals/sms`, `GET /api/payouts`, `GET /api/orders/{order_id}/payouts`, `POST /api/orders/{order_id}/payouts/approve`, `POST /api/payouts/{order_id}/settle`, `POST /api/payouts/{order_id}/confirm-cash`, `GET|POST /api/orders/{order_id}/disputes`, `POST /api/orders/{order_id}/disputes/{dispute_id}/resolve`
- **Agents, Voice, TTS, RAG & Announcements**: `POST /api/agents/run`, `GET /api/agents/events`, `GET /api/agents/stream` (SSE), `GET /api/orders/{order_id}/risk`, `POST /api/monitor/run`, `POST /api/voice/intake`, `POST /api/voice/intake-audio`, `POST /api/tts`, `POST /api/rag/query`, `GET /api/rag/documents`, `POST /api/rag/ingest`, `POST /api/rag/ingest-pdf`, `POST /api/translate`, `GET|POST /api/announcements`, `GET /api/audit-events`
- **Buyer Portal**: `GET /api/orders/{order_id}/buyer-link`, `GET /api/buyer/orders/{order_id}`, `POST /api/buyer/orders/{order_id}/confirm-payment`

---

## Tests & Checks

```bash
# Backend suite (139 pytest tests)
cd backend
python3 -m pytest

# Frontend lint, unit tests (23 files / 124 Vitest tests) & production build
cd frontend
npm run lint
npm test
npm run build

# Playwright end-to-end tests
cd e2e
npx playwright test --config=playwright.config.ts
```

---

## Deployment & Keep-Alive

- **Frontend (Vercel)**: Deploys `frontend/` automatically on push to `main` ([unnati-two.vercel.app](https://unnati-two.vercel.app)).
- **Backend (Render)**: Configured in [`render.yaml`](render.yaml) (`uvicorn app.main:app --host 0.0.0.0 --port $PORT`, health check at `/api/health`).
- **Keep-Alive Workflow**: [`.github/workflows/keep-alive.yml`](.github/workflows/keep-alive.yml) helps keep the free-tier backend warm alongside CI in [`.github/workflows/ci.yml`](.github/workflows/ci.yml).
