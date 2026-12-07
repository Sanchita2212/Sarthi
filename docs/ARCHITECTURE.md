# Architecture

Dependencies point **downwards only**:

```
app/ (router wiring)  ->  features/ (screens)  ->  components/ (shared UI)
                                   \                    |
                                    v                   v
                         hooks/  i18n/  store/  services/
                                   \      |        /
                                    v     v       v
                                  domain/ (pure logic)  <-  data/ (seeds)  <-  config/
```

| Folder | Role | May import |
|---|---|---|
| `config/` | Constants, thresholds, storage keys (no magic numbers elsewhere) | nothing |
| `data/` | Synthetic seed builders (`now` injected; labelled DEMO) | config |
| `domain/` | Pure business logic: risk engine, status, community maths, dashboard rollup | config |
| `services/` | Side effects: `storage` (only file touching localStorage), `offlineQueue`, `aiClient` | config |
| `store/` | `reducer` (all mutations), `initialState`, `StoreProvider` (persists to storage) | domain, data, config, services |
| `i18n/` | `en/hi/mr` locales + `useT()` (fallback: lang -> en -> key) | config, services |
| `hooks/` | Toast context, online/offline status | services, components/ui |
| `components/ui`, `components/layout` | Presentational building blocks and shell | domain, i18n, hooks, store |
| `features/<screen>/` | One folder per screen (a spec module) | everything above, never another feature |
| `app/routes.jsx` | **One registry** for router + sidebar + bottom bar + help text | features |

Data flow: UI event -> `dispatch(T.ACTION, payload)` -> `reducer` -> new state -> `StoreProvider` saves it -> screens recompute via `domain/` functions. Screens never compute risk/status themselves.

Files that connect the app: `main.jsx` (providers) -> `App.jsx` (router) -> `app/routes.jsx` (registry) -> `features/*`. Styles: `styles/tokens.css` (colours/themes) + `styles/app.css`.

## Phase 10D backend boundary

`backend/` is a separate FastAPI service, not a replacement frontend or browser
store. Its flow is HTTP `/api/v1` routes -> Pydantic schemas -> service
validation/lifecycle rules -> repositories/SQLAlchemy -> PostgreSQL configured
by `DATABASE_URL`; Alembic owns schema revisions. The frontend's
`src/services/apiClient.js` is the optional REST boundary configured by
`VITE_API_BASE_URL`. When it is unset, the reducer/localStorage demo remains
unchanged. Existing screens are not yet API-backed.

The backend persists source records and operational history only. Derived risk,
beneficiary status, community health and recommendation calculations remain in
the existing `domain/` modules; the database does not duplicate those rules or
store derived risk labels. The `Active + At risk + Dropped = Enrolled` invariant
continues to be enforced by the existing frontend domain/test suite.

The PostgreSQL schema is provider-neutral SQLAlchemy. Supabase-specific
configuration is limited to dashboard-supplied connection details and secure
network/pooler settings. No credentials, real records or synthetic demo data
are configured or uploaded by this boundary. Phase 10D has no authentication;
do not expose the API publicly before a security/identity phase.

## Added in Sarthi 2.0 (checkpoint 1)

| Module | Role |
|---|---|
| `data/synthetic.js` (+ `rng.js`, `names.js`, `beneficiaries.js` personas, `mobilizers.js`, `knowledge.js`) | Seeded generator for all entities; pure, `now` injected |
| `domain/dates.js` | Calendar-day maths (local time, DST-safe) |
| `domain/followup.js` | Derived status, rank, queue, duplicate detection, suggestions |
| `domain/riskHistory.js` | Snapshots, trend, recommended actions (wraps `assessRisk`, which is unchanged) |
| `domain/events.js` | Event/audit builders |
| `domain/community.js` | + `communityProfile`, `healthIndex` |
| `domain/engagementIntelligence.js` | Explainable beneficiary/community engagement indicators and record-derived mobilizer workload; no state mutation |
| `domain/operationalIntelligence.js` | Dated community health, attendance-gap, follow-up, assignment/visit coverage, field activity, and comparable mobilizer workload analysis with source references |
| `domain/intelligenceRecords.js` | Read-only normalization for duplicate attendance session/beneficiary rows, invalid attendance values, and repeated visit IDs used by intelligence calculations |
| `store/ids.js`, `store/migrate.js` | Id minting; v1 -> v3 saved-state migrations |
| `components/ui/Charts.jsx` | `BarList`, `Columns` (CSS-variable colours, text values always shown) |


## Added in Sarthi 2.0 (Phase 7)

| Module | Role |
|---|---|
| `domain/feedback.js` | Category/sentiment/state, filters, analytics, community insights, risk signal + `withFeedbackRisk`, follow-up rules, scheduling recommendations, validation, record builders |
| `data/feedbackHistory.js` | Deterministic Phase 7 feedback history (own random stream; base dataset untouched) |
| `features/feedback/` | Screen: `FeedbackPage`, `FeedbackOverview`, `FeedbackForm`, `FeedbackDetails` |
| `components/ui/BeneficiaryPicker.jsx` | Moved from `features/voice/` so two screens can share it (features may not import each other) |

## Added in Sarthi 2.0 (Phase 8)

| Module | Role |
|---|---|
| `data/fieldCoordinates.js` | Stable, synthetic activity points derived from community centers and record IDs; never beneficiary coordinates |
| `domain/fieldCoverage.js` | Pure map coverage, visit filtering, mobilizer profiles/workload, follow-up distribution, assignment validation, and duplicate-visit detection |
| `features/map/` | Field Map with coverage filters, community/mobilizer/activity markers, and linked detail panels |
| `features/team/` | Team profiles, normalized assignment history, visit logging/filtering, duplicate confirmation, and follow-up reassignment |
| `store/migrate.js` | v2 -> v3 migration adds community map metadata, visit locations, and normalized mobilizer assignment history while retaining saved records |
| `store/reducer.js` | Assignment and visit mutations write audit and event records; unsuccessful visit outcomes do not update last-contact time |

Assignments to communities are separate from the existing beneficiary-to-mobilizer `mob` field. Removing a community assignment ends it with `endedAt`; it does not erase the history or silently reassign beneficiaries.

## Added in Sarthi 2.0 (Phase 9A)

`domain/engagementIntelligence.js` derives engagement levels and community/mobilizer indicators from existing records only. Attendance-linked records are preferred, with beneficiary history as a fallback. Every signal carries an explanation and available record references. This module does not mutate beneficiaries, state, or the existing risk score.

## Added in Sarthi 2.0 (Phase 9B)

| Module | Role |
|---|---|
| `features/intelligence/` | Read-only intelligence dashboard using the Phase 9A domain engine for engagement overview, beneficiary evidence, community indicators, and mobilizer workload |
| `app/routes.jsx` | Registers `/intelligence` in the reports navigation group |

The intelligence screen derives all displayed measures from the current store state. Filters and evidence inspection are local UI state; no records, risk scores, assignments, or follow-ups are changed.

## Added in Sarthi 2.0 (Phase 9C)

| Module | Role |
|---|---|
| `domain/recommendationEngine.js` | Pure, deterministic generation of evidence-backed attendance, guardian-contact, feedback, follow-up, community, and mobilizer-workload recommendations. Stable issue fingerprints suppress duplicates and dismissed items; changed issues can link to a predecessor. |
| `store/reducer.js` | Persists recommendation generation and explicit review transitions (New → Reviewed → Accepted → Completed; New/Reviewed → Dismissed with reason), with review history, audit, and events. Acceptance does not execute the suggested action or mutate operational records. |
| `features/intelligence/RecommendationSection.jsx` | Compact localized recommendations panel with priority/category/status filters, source evidence, history, and supervisor review actions. |

Recommendations are persisted in the existing store and generated on Intelligence-page entry; they do not depend on AI or external services. Evidence references point to source records, including peer assignments/follow-ups used in workload comparisons. No recommendation modifies beneficiary risk, attendance, follow-ups, or assignments.

## Added in Sarthi 2.0 (Phase 9D)

| Module | Role |
|---|---|
| `domain/operationalIntelligence.js` | Read-only community and mobilizer analysis using two adjacent 30-day calendar periods. Participation comparison requires at least two dated sessions in each period; visit and follow-up trends require supporting dated source records. Health reasons and operational insights include record references and data-coverage warnings. |
| `features/intelligence/OperationalEvidenceDialog.jsx` | Localized, scrollable source-record view for community health and mobilizer operations. |
| `features/intelligence/IntelligencePage.jsx` | Extends the existing Intelligence dashboard with community health summaries, mobilizer assignment/visit/follow-up coverage, filters, and evidence entry points. |

Phase 9D does not change recommendation review, beneficiary risk, attendance, follow-ups, assignments, or beneficiary records. Workload comparison uses pending/overdue follow-ups per assigned active beneficiary and is withheld unless at least three comparable mobilizers have assignments. Missing dates, record IDs, or historical coverage are surfaced rather than inferred.

## Added in Sarthi 2.0 (Phase 9E)

The intelligence flow remains **store state → pure domain calculations → persisted recommendation/evidence snapshots → explicit reducer review actions**. `domain/intelligenceRecords.js` removes repeated attendance rows by the beneficiary/session key (the last saved row is treated as the correction), ignores invalid attendance values for rates, and removes repeated visits by stable visit ID. It does not rewrite persisted records or collapse separately identified, intentionally confirmed visits.

Recommendation evidence retains its original references and details for history. The UI checks whether each source still exists and labels unavailable sources without deleting the snapshot; malformed or empty evidence collections receive an explicit unavailable message. Review status changes are stored with action, actor, previous/new statuses, timestamp, and required dismissal reason; acceptance requires Reviewed, dismissals are limited to New/Reviewed recommendations, and completion requires Accepted. A missing or malformed legacy recommendation collection migrates to an empty list, while valid recommendation history is preserved.

Intelligence calculations remain read-only and do not execute accepted actions, change beneficiary risk, or mutate attendance, visit, feedback, follow-up, or assignment records.

## Added in Phase 10E-1

Phase 10E-1 adds a browser authentication foundation and FastAPI bearer-token verification.

- The frontend uses `@supabase/supabase-js` through `src/services/supabase.js`.
- `src/auth/AuthProvider.jsx` restores sessions, handles auth-state changes, signs in and signs out.
- `/login` is public and `/account` is protected. Existing synthetic workspace routes remain in demo mode.
- The login flow does not migrate, replace or upload localStorage records.
- `src/services/apiClient.js` optionally attaches a Supabase access token and normalizes 401/403 responses.
- FastAPI protects every route on `core_router` with `require_authenticated_user`.
- `/api/v1/health` remains public.
- JWT verification uses a project JWKS endpoint by default for asymmetric Supabase signing keys. A legacy server-only HS256 JWT secret is supported as an explicit fallback.
- Required claims include subject, issuer, audience and expiration.

Authentication is not organization isolation or authorization. RLS, organization/tenant fields, server-side roles and direct-Supabase database policies remain mandatory before real data use.

## Added in Phase 10E-2

Phase 10E-2 adds organization membership and tenant-context primitives.

- `Organization` and `OrganizationMembership` are SQLAlchemy models.
- Membership identity is derived from the verified Supabase JWT `sub`; it is never accepted from role or organization fields in the frontend.
- `X-Organization-ID` selects an organization when a user has multiple active memberships. A single active membership is selected automatically.
- Core `/api/v1` business routes require both authentication and an active tenant context.
- Core route reads require the `view_operations` permission. Mutating routes require `write_operations`.
- Viewer is read-only. Mobilizer has no all-organizational operational permission in this phase.
- Owner and admin manage organization/membership operations according to the centralized role policy.
- Top-level operational models carry nullable `organization_id` ownership columns. Repository reads and writes use the active tenant context.

The Phase 10E-2 migration adds organization columns but leaves existing records NULL. It intentionally does not invent an organization assignment. A reviewed data migration must assign and validate existing records before those records can be made reachable. This staged state is not complete tenant isolation for pre-existing data.

The migration writes PostgreSQL RLS policies for tenant-owned tables and organization/membership tables. SQLite tests validate application filtering and migration structure, not PostgreSQL RLS runtime behavior.
