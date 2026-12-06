# UNNATI — Agentic Order Platform for Women’s Self-Help Groups

> **Live Demo:** [unnati-two.vercel.app](https://unnati-two.vercel.app)

UNNATI is a multilingual, offline-capable agentic order management, fair costing, work allocation, quality inspection, and transparent payout platform built for Women’s Self-Help Groups (SHGs) across India.

---

## Core Capabilities

- **Role-Scoped Workspaces (Leader, Member, Quality Checker)**: Tailored navigation, route guards, and cross-role collaboration across a shared SHG dataset in English (`en`), Marathi (`mr`), and Hindi (`hi`).
- **Deterministic Money, Costing & Payout Engines (`backend/app/engines/`)**:
  - Exact 2-decimal INR (`Decimal` / paise) arithmetic with zero floating-point drift.
  - Minimum wage-floor guardrails (`MH-MWA-2026-GARMENT-Z2`) and buyer-offer margin warnings.
  - Hard 3-gate payout release: **Quality Passed + Buyer Paid + Group Quorum Approved**.
- **LangGraph Multi-Agent Orchestration (`backend/app/agents/`)**:
  - Compiled `Supervisor → Specialist → Critic → Persist & Gate → Human Approval Gate` workflow (`MemorySaver` checkpointing) with retry/fallback and real-time Server-Sent Events (`/api/agents/stream`).
- **Democracy & Silence-Is-Never-Consent Approvals (`backend/app/approvals/`)**:
  - Majority quorum engine with expiry enforcement and multilingual SMS reply parsing (`YES 1` / `NO 2` / `HAAN` / `HO`).
- **Voice Intake, Neural TTS & Grounded RAG Policy Assistant (`backend/app/voice/`, `backend/app/rag/`)**:
  - Multilingual `mr` / `hi` / `en` voice work-log extraction with prompt-injection sanitization.
  - Neural `edge-tts` audio readback (`POST /api/tts`) with Web Speech API fallback.
  - Hybrid vector + lexical RAG assistant grounded in SHG policy documents and buyer specs.
- **Offline-First Resilience (`frontend/src/lib/offline-queue.ts`)**:
  - Dexie (IndexedDB) + `localStorage` queue with deterministic idempotency keys (`Idempotency-Key`) for offline work logs, quality checks, costing snapshots, allocations, and evidence uploads.
- **Mobile SMS OTP Login & Buyer Milestone Portal**:
  - Two-step SMS OTP flow (`/api/auth/otp/send`, `/api/auth/otp/verify`) supporting Twilio Verify/SMS, MSG91, Fast2SMS, and demo simulation, plus WebOTP auto-fill.
  - Signed capability-token buyer payment portal (`/buyer/[orderId]`).

---

## Architecture

```mermaid
flowchart LR
    U["SHG Leader / Member / Checker / Buyer"] --> FE["Next.js 16 PWA (frontend/)"]
    FE -->|REST + Bearer JWT + SSE| API["FastAPI Backend (backend/app/api/)"]
    FE -->|Offline Mode| OQ["Dexie Offline Queue & Mock Store"]
    API --> ENG["Deterministic Engines (Cost, Wage Floor, Allocation, Payout, Readiness)"]
    API --> AG["LangGraph Supervisor + Critic + Human Gate"]
    API --> RAG["Hybrid RAG + Gemini LLM Gateway"]
    API --> VOICE["Voice Intake + edge-tts + SMS OTP"]
    API --> DB["SQLite / PostgreSQL (database/)"]
```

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

### Workspace Routes (`frontend/src/app/`)

| Route | Purpose | Access |
| --- | --- | --- |
| `/` | Home overview & active order progress | All roles |
| `/login` | Role selection + Mobile SMS OTP sign-in & demo reset | Public |
| `/orders` | Bulk order intake, checklist setup & readiness tracking | Leader, Checker |
| `/costing` | Versioned fair-cost calculator, wage-floor check & quote creation | Leader |
| `/allocation` | Fairness-weighted task assignment & multi-order capacity monitor | Leader |
| `/proposals` | Pending quotes/plans & quorum decisions | Leader |
| `/work-log` | Voice / 1-tap keypad production logging (`mr`/`hi`/`en`) | Member |
| `/quality` | Batch inspection, defect tags, rework & dispatch gate | Checker |
| `/approvals` | Group voting & SMS reply quorum evaluation | Leader, Member |
| `/payouts` | 4-stage payout ledger, buyer payment link & release approval | Leader, Member |
| `/agents` | Live LangGraph agent activity timeline (SSE) & monitor trigger | All roles |
| `/evidence` | Compressed photo proof gallery & upload | Leader, Checker |
| `/buyer/[orderId]` | Token-authenticated buyer milestone & payment confirmation | Buyer link |

---

## Local Setup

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
- `NEXT_PUBLIC_MOCK_MODE` — `"true"` for offline/localStorage demo mode, `"false"` for live FastAPI backend

#### Backend (`backend/.env`)
- `MOCK_MODE` — `"true"` enables `X-Demo-Role` demo headers and mock LLM/SMS modes; `"false"` enforces Bearer JWT auth
- `DATABASE_URL` — Optional PostgreSQL URL (defaults to SQLite at `UNNATI_DB_PATH=database/unnati.db`)
- `CORS_ORIGINS` — Comma-separated allowed origins (includes `https://unnati-two.vercel.app` and `http://localhost:3000`)
- `UNNATI_AUTH_SECRET` — HMAC secret for JWTs, OTP hashes, and buyer payment tokens
- `GEMINI_API_KEY` — Gemini API key for live LLM/RAG/voice extraction (optional when `MOCK_MODE=true`)
- `SMS_PROVIDER` — `"mock"`, `"twilio"`, `"msg91"`, or `"fast2sms"` (paired with `TWILIO_*`, `MSG91_*`, or `FAST2SMS_API_KEY`)

---

## API Endpoints Overview (`backend/app/api/routes.py`)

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

- **Frontend (Vercel)**: Connected to `frontend/` (`unnati-two.vercel.app`). Set `NEXT_PUBLIC_MOCK_MODE` and `NEXT_PUBLIC_API_URL` in Vercel Project Settings.
- **Backend (Render)**: Configured in [`render.yaml`](render.yaml) (`uvicorn app.main:app --host 0.0.0.0 --port $PORT`, health check `/api/health`).
