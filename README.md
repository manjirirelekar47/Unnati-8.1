# UNNATI — Agentic Order Platform for Women’s Self-Help Groups

> Tech4Bharat Round 2 · Day 1–2 Foundation

UNNATI is an agentic order management, fair costing, work allocation, quality verification, and transparent payout platform designed for Women’s Self-Help Groups (SHGs) across India.

## Repository Structure & Team Ownership

| Area | Path | Owner |
| --- | --- | --- |
| App Shell, UI Kit, Integration, CI/CD | `frontend/`, `.github/workflows/`, `scripts/`, `docs/`, `e2e/` | **Manjiri** |
| Core Frontend Modules | `frontend/src/app/{orders,proposals,payouts,agents}` | **Manjiri** |
| Backend API, Schemas, DB, RAG, LLM, Voice | `backend/app/{api,core,schemas,db,mocks,rag,llm,voice}`, `database/` | **Bhavesh** |
| Agentic Engines & Costing/Allocation UI | `backend/app/{agents,engines}`, `backend/evals`, `frontend/src/app/{costing,allocation}` | **Samruddhi** |
| Approvals, Quality, Work Log & Evidence UI | `backend/app/approvals`, `frontend/src/app/{work-log,quality,approvals,evidence}` | **Sharvari** |

## Local Setup

### Frontend (Next.js PWA)

```bash
cd frontend
cp .env.example .env.local   # Configure NEXT_PUBLIC_API_URL & NEXT_PUBLIC_MOCK_MODE
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Verification Commands

```bash
cd frontend
npm run lint
npm run build
```

### Backend (Placeholder Setup)

```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate | macOS/Linux: source .venv/bin/activate
pytest
```
