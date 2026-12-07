# Sarthi 2.0

Sarthi is a responsive React and FastAPI application for synthetic mobilization operations, beneficiary engagement, community planning, follow-up management and explainable field intelligence.

This repository contains local demo data only. It does not contain real beneficiary records, and communication drafts are review-only: approval never sends a message or changes operational records.

## Product map

```mermaid
flowchart LR
    U["User<br/>Supervisor / Mobilizer"] --> A["React + Vite SPA"]

    A --> SH["Application Shell"]
    SH --> CORE["Today / Dashboard"]
    SH --> PEOPLE["Beneficiaries / Risk / Follow-ups"]
    SH --> FIELD["Attendance / Voice Log / Feedback"]
    SH --> OPER["Communities / Field Map / Team"]
    SH --> WORK["Knowledge / Planner / Reports / AI Comms"]
    SH --> INTEL["Engagement Intelligence"]

    CORE --> STORE["Reducer + Local Store"]
    PEOPLE --> STORE
    FIELD --> STORE
    OPER --> STORE
    WORK --> STORE
    INTEL --> DOMAIN["Pure Domain Modules"]
    DOMAIN --> STORE
    STORE --> LS["localStorage"]

    API["Centralized API Client"] --> FAST["FastAPI /api/v1"]
    FAST --> AUTH["Supabase JWT Verification"]
    FAST --> RBAC["Organization + Role Authorization"]
    FAST --> SQL["SQLAlchemy Repositories"]
    SQL --> PG["PostgreSQL / Supabase"]
    PG --> RLS["PostgreSQL RLS"]

    AI["Existing Optional AI Proxy"] --> COMMS["Communication Draft Fallback"]
    COMMS --> STORE

    LS -. demo-only boundary .-> API
```

## Implemented workspaces

| Workspace | Status | Primary implementation |
|---|---|---|
| Today | Implemented | `src/features/today/` |
| Supervisor Dashboard | Implemented | `src/features/dashboard/` |
| Beneficiaries | Implemented | `src/features/beneficiaries/` |
| Attendance | Implemented | `src/features/attendance/` |
| Risk Board | Implemented | `src/features/risk/` |
| Follow-ups | Implemented | `src/features/followups/` |
| Communities | Implemented | `src/features/communities/` |
| Voice Log | Implemented | `src/features/voice/` |
| Feedback | Implemented | `src/features/feedback/` |
| Field Map | Implemented | `src/features/map/` |
| Team | Implemented | `src/features/team/` |
| Intelligence | Implemented | `src/features/intelligence/` |
| Knowledge Base | Implemented | `src/features/knowledge/` |
| Session Planner | Implemented | `src/features/planner/` |
| Reports | Implemented | `src/features/reports/` |
| AI Communications | Implemented | `src/features/comms/` |

All workspaces use synthetic demo state. The frontend operational screens remain on the reducer/localStorage boundary and do not upload or migrate demo records to the backend.

## Architecture

- `src/app/`: application routes and shell entry.
- `src/features/`: screen and workspace implementations.
- `src/components/`: shared layout, controls, dialogs and charts.
- `src/domain/`: pure risk, follow-up, intelligence, reports, session and communication logic.
- `src/store/`: reducer, initial state, persistence migration and action definitions.
- `src/data/`: deterministic synthetic datasets and knowledge/session seeds.
- `src/services/`: localStorage, API client, AI client and browser services.
- `src/i18n/`: English, Hindi and Marathi strings.
- `backend/app/`: FastAPI routes, Pydantic schemas, SQLAlchemy models, repositories and services.
- `backend/alembic/`: PostgreSQL provider-neutral schema migrations.

The frontend state flow is:

```text
User action
  -> feature component
  -> reducer action
  -> pure domain validation/calculation
  -> reducer state
  -> localStorage persistence
  -> re-render
```

## Core business invariants

- `Active + At risk + Re-engaged + Dropped = Enrolled`.
- Risk is explainable and derived in `src/domain/`.
- Attendance correction replaces duplicate community/date records instead of duplicating them.
- An open follow-up is unique per beneficiary and reason.
- Recommendations do not execute operational actions automatically.
- Communication approval does not send a message or change operational records.
- Cancelled sessions do not count as completed.
- Communication, Knowledge and Reports features remain demo/local-only.

## Frontend setup

Requirements:

- Node.js 24.x
- npm 11.x

```powershell
npm ci
npm run dev
```

Development URL:

```text
http://127.0.0.1:5173/
```

Optional environment variables:

```text
VITE_API_BASE_URL=
VITE_AI_PROXY_URL=
VITE_SUPABASE_URL=
VITE_SUPABASE_PUBLISHABLE_KEY=
```

Never place a Supabase service-role key, database password or backend secret in `VITE_*` variables.

## Backend setup

```powershell
cd backend
python -m venv .venv
.\\.venv\\Scripts\\Activate.ps1
python -m pip install -r requirements.txt
Copy-Item .env.example .env
python -m alembic upgrade head
python -m uvicorn app.main:app --reload
```

API documentation and health endpoints:

```text
http://127.0.0.1:8000/docs
http://127.0.0.1:8000/api/v1/health
http://127.0.0.1:8000/api/v1/health/database
```

Only explicitly public health endpoints remain unauthenticated. Core business routes require a verified bearer token. Organization and RLS setup require a reviewed Supabase project and non-superuser application role.

## Validation

```powershell
npm test
npm run lint
npm run build
npm run test:e2e
```

Backend:

```powershell
cd backend
.\\.venv\\Scripts\\python.exe -m pytest -q
```

PostgreSQL RLS tests require `TEST_POSTGRES_DATABASE_URL` and must use a dedicated disposable database/project with a restricted, non-superuser, non-BYPASSRLS role.

## Security boundaries

- No real beneficiary data is stored or uploaded by demo screens.
- Supabase publishable/anon keys are browser-safe values only.
- Service-role credentials remain server-side.
- Backend JWT verification is signature-, issuer-, audience-, expiration- and subject-based.
- Tenant isolation depends on active memberships, server-side organization context and PostgreSQL RLS.
- Existing unbackfilled database rows must be migrated through the reviewed backfill process before real data use.
- RLS runtime validation must be performed against PostgreSQL; SQLite tests do not prove RLS.

## Documentation

- `docs/ARCHITECTURE.md`: architecture and module boundaries.
- `docs/RULES.md`: enforced invariants and conventions.
- `docs/MIGRATION.md`: phase status and migration requirements.
- `backend/README.md`: backend, database and authentication setup.
- `runtime-validation-report.md`: runtime validation evidence.

## License

The repository does not currently contain a license file. Add an appropriate project license before redistribution outside the owning organization.
