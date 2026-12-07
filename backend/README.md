# Sarthi API

The backend is an optional REST boundary for the existing React + Vite demo.
It uses FastAPI, Pydantic, SQLAlchemy 2 and Alembic, and connects to standard
PostgreSQL through `DATABASE_URL`. Supabase is supported as a managed PostgreSQL
provider; application code does not call Supabase-specific APIs.

The browser store and its localStorage migrations remain the active data source
for the current demo. Setting `VITE_API_BASE_URL` configures the API client, but
screens are not switched to API persistence in this phase. No browser data is
uploaded or seeded automatically.

## Local development

From `backend/` in PowerShell:

```powershell
py -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
Copy-Item .env.example .env
```

Set `DATABASE_URL` in the local, ignored `backend/.env` file to a local
PostgreSQL database, then apply migrations and start the API:

```powershell
python -m alembic upgrade head
python -m uvicorn app.main:app --reload
```

The API listens on `http://127.0.0.1:8000` by default. Check
`/api/v1/health` for process health, `/api/v1/health/database` for database
connectivity, and `/docs` for the generated OpenAPI documentation. The database
health endpoint returns HTTP 503 when the database is unconfigured or
unavailable. The API does not create database tables at startup.

For frontend development, set `VITE_API_BASE_URL` in the root environment to
the API origin (for example `http://127.0.0.1:8000`). Leave it blank to keep the
current local demo behavior. The API client is a foundation only; no screen
switches storage systems automatically. `src/hooks/useApiRequest.js` exposes
consistent loading, data and error state for future API-backed UI work; the
current screens do not call it.

## Supabase setup

1. Create a Supabase project in the intended organization.
2. In the Supabase dashboard, open **Project Settings → Database → Connect**
   (the label may vary) and obtain a PostgreSQL connection string for a server
   application. Use the database password from that project; never place it in
   frontend variables or source files.
3. Copy only the connection string into `backend/.env` as `DATABASE_URL`. The
   checked-in `.env.example` contains placeholders, not credentials.
4. Choose the connection option for the deployment network. Use a direct
   connection when its network and IPv6 requirements are supported; otherwise
   use Supabase's session or transaction pooler as appropriate for the host.
   Transaction pooling is supported by disabling psycopg server-side prepared
   statements. Hosted PostgreSQL connections default to TLS (`sslmode=require`)
   and configurations that explicitly disable TLS are rejected.
5. Set `APP_ENV`, `CORS_ORIGINS`, `DB_POOL_SIZE`, and `DB_MAX_OVERFLOW` for that
   environment. Allow only the deployed frontend origins; do not use `*`.
6. Back up the project, review the migration SQL and run
   `python -m alembic upgrade head` as a controlled release operation.

The app accepts SQLAlchemy PostgreSQL URLs beginning with `postgresql://`,
`postgres://`, or `postgresql+psycopg://`. SQLite URLs are allowed for isolated
tests and local checks only. The API never logs the full URL or credentials.
Do not expose `/docs` or the unauthenticated API to untrusted users.

## Configuration

| Variable | Required | Purpose |
|---|---:|---|
| `DATABASE_URL` | For database operations | PostgreSQL or test SQLite URL; keep secret |
| `APP_ENV` | No | `development`, `staging`, `production`, or `test` |
| `CORS_ORIGINS` | No | Comma-separated exact browser origins |
| `DB_POOL_SIZE` | No | SQLAlchemy PostgreSQL pool size (default 5) |
| `DB_MAX_OVERFLOW` | No | Additional PostgreSQL connections (default 5) |
| `VITE_API_BASE_URL` | No | Frontend API origin; blank preserves demo mode |
| `SUPABASE_URL` | For new-key JWKS verification | Supabase project URL |
| `SUPABASE_JWKS_URL` | No | Optional explicit JWKS endpoint |
| `SUPABASE_JWT_SECRET` | Legacy only | Server-only HS256 signing secret |
| `SUPABASE_JWT_ISSUER` | No | Optional issuer override |
| `SUPABASE_JWT_AUDIENCE` | No | Access-token audience; default `authenticated` |
| `VITE_SUPABASE_URL` | Frontend auth | Browser-safe Supabase project URL |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Frontend auth | Browser-safe publishable key; never service-role |

Use separate environment variables/secrets for development, staging and
production. Do not copy production credentials into local `.env` files, CI logs
or client-side `VITE_*` values.

## Migrations

Alembic revisions live in `backend/alembic/versions/`. For local development:

```powershell
python -m alembic revision --autogenerate -m "describe schema change"
python -m alembic upgrade head
python -m alembic current
```

Review every generated migration before applying it. `downgrade` is intended
for controlled development rollback and may destroy data; take and verify a
backup before any production schema operation. No migration runs automatically
on API startup.

## REST API

Every endpoint is under `/api/v1`. Successful responses use a `{ "data": ... }`
envelope; errors use a consistent `detail` message and an appropriate HTTP
status.

| Resource | Endpoints |
|---|---|
| Health | `GET /health`, `GET /health/database` |
| Communities | `GET /communities`, `POST /communities`, `PATCH` and `DELETE /communities/{id}` |
| Mobilizers | `GET /mobilizers`, `GET /mobilizers/{id}`, `POST /mobilizers`, `PATCH /mobilizers/{id}` |
| Beneficiaries and guardians | `GET /beneficiaries`, `GET /beneficiaries/{id}`, `POST /beneficiaries`, `PATCH /beneficiaries/{id}` |
| Attendance | `GET /attendance/sessions`, `GET /attendance/records`, `POST /attendance/sessions` |
| Visits | `GET /visits`, `POST /visits` |
| Feedback | `GET /feedback`, `GET /feedback/{id}`, `POST /feedback`, `PATCH` and `DELETE /feedback/{id}` |
| Follow-ups | `GET /follow-ups`, `POST /follow-ups`, `PATCH /follow-ups/{id}`, and `POST` actions `/complete`, `/reschedule`, `/reassign` |
| Recommendations | `GET /recommendations`, `POST /recommendations`, and `POST` actions `/review`, `/accept`, `/dismiss`, `/complete` |
| Community sessions | `GET /community-sessions`, `POST /community-sessions`, `POST /community-sessions/{id}/outcome` |

Request schemas validate fields and bounds. Services validate cross-record
relationships and lifecycle transitions. Attendance correction, guardian plus
beneficiary creation, follow-up history, recommendation review and audit writes
share a database transaction. A partial unique index prevents more than one
open follow-up per beneficiary and reason, including concurrent creates.
Feedback linked to a Voice Log entry cannot be deleted. See OpenAPI at `/docs`
for exact request and response models.

## Data and business-rule boundary

The backend stores source facts and operational history. Risk, beneficiary
status, community health, recommendation generation and other derived
calculations remain in the frontend domain layer; the API does not duplicate
those rules or persist derived risk labels. The existing invariant
`Active + At risk + Dropped = Enrolled` remains tested and owned by the
frontend domain logic. The backend does not maintain a separate status count.

The schema includes communities, mobilizers, beneficiaries, guardians,
attendance sessions/records, visits, feedback, follow-ups/history, community
sessions/outcomes, recommendations/review history and audit events. Attendance
is stored once in normalized session/record tables; the frontend's attendance
caches remain confined to the browser store. JSON is used only for evidence,
history and audit snapshots.

The Phase 10E-1 foundation verifies Supabase access-token signatures and
requires bearer authentication on all core business routes. It does not provide
organization isolation, role permissions, tenant separation or RLS. Do not
deploy this API publicly or connect real beneficiary/company data until those
controls and an approved privacy, retention and security review are complete.

## Phase 10E-2 organization isolation

Organization and membership records are created in `organizations` and
`organization_memberships`. `OrganizationMembership.role` is one of owner,
admin, supervisor, mobilizer or viewer, and only active memberships authorize
access.

Every core `/api/v1` business route requires a valid JWT, active tenant context
and the relevant permission. Use `X-Organization-ID` when the JWT subject has
multiple active memberships. Organization IDs in request bodies or query
parameters are not accepted as authorization context.

Migration `6f2c1b3d9a10` adds organization ownership columns and PostgreSQL RLS
policies. Existing rows remain NULL and are excluded until a reviewed backfill
maps them to an organization. This migration has upgrade/downgrade support for
isolated SQLite tests, but PostgreSQL RLS was not runtime-tested.

Production application connections must not use superuser/BYPASSRLS roles.
Tenant context must be set transaction-scoped and reset before pooled
connections are reused.

## Tests and safe data handling

From `backend/`, run:

```powershell
.\.venv\Scripts\python.exe -m pytest -q
```

Tests create an isolated SQLite database under pytest's temporary directory,
enable foreign-key checks and never use `DATABASE_URL` from a production
environment. No synthetic data is uploaded, no production seed endpoint exists,
and starting the API does not import browser localStorage.

Company or beneficiary information must not be entered into the initial
personal Supabase project without explicit company approval. A move to a
company-owned Supabase organization or another PostgreSQL provider should use a
reviewed, access-controlled, encrypted export/restore or approved replication
process, with verified backups, retention, access revocation and connection
secret rotation. It should not require business-logic changes because the
backend uses PostgreSQL through SQLAlchemy; provider-specific dashboard settings
and credentials will still need to be recreated.

## Backups and recovery

Use Supabase's backup/PITR capabilities according to the selected plan, or the
target provider's equivalent. Before migrations or ownership transfers, take a
backup and verify a restore in a non-production project. Define recovery point
and recovery time objectives with the organization. The app does not schedule
backups or perform automated restore operations.

## Current limitations

- Supabase account/project, connection string, network rules and dashboard
  settings are not configured by this repository.
- Cloud connectivity, deployment, backup/restore and production migrations have
  not been performed.
- Authentication, authorization, tenant separation, rate limiting, production
  observability and real-data migration are out of scope.
- Frontend screens still use the existing reducer/localStorage demo store. The
  REST client does not silently upload or replace those records.

## Phase 10E-2B security closure

Existing data is not backfilled by Alembic. Run
`backend/scripts/backfill_organization_ids.py` only against a disposable or
reviewed database, with an explicit mapping and `--dry-run` or `--apply`.
Apply mode aborts on unmapped, orphaned or cross-tenant records.

Mobilizer access requires `Mobilizer.user_id` to match the verified JWT subject.
Without that explicit mapping, a mobilizer is denied. Repository access is
scoped to assigned operational records; supervisor and higher roles retain
organization-level permissions.

PostgreSQL RLS runtime testing remains pending because Docker/PostgreSQL was
unavailable in this workspace. The dedicated test setup is
`docker-compose.postgres-test.yml` and `backend/tests/test_rls_postgres.py`.

### Dedicated Supabase RLS test connection

Set `TEST_POSTGRES_DATABASE_URL`, `TEST_POSTGRES_PROJECT_REF`,
`TEST_POSTGRES_SCHEMA=public`, and optionally
`TEST_POSTGRES_MIGRATION_DATABASE_URL`. The test URL must be different from
`DATABASE_URL`.

The manual role SQL is in
`backend/tests/sql/supabase_rls_test_roles.sql`. It creates separate restricted
application and migration roles. Run the read-only preflight before migrations:

```powershell
python backend/scripts/preflight_postgres_rls.py
```

The preflight uses no credentials in output and performs no DDL or DML.
