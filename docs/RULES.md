# Rules

Enforced automatically (`npm run lint`, `npm test`):
1. **Layer rules** (`eslint.config.js`): `domain/`, `data/`, `config/` cannot import React, store, services, UI, i18n or app. `store/` and `services/` cannot import UI. `components/` cannot import `features/` or `app/`. Features cannot import `app/` or other features.
2. **Single source of truth**: Active + At risk + Dropped must equal Enrolled (`domain/dashboard.js`, tested in `store/consistency.test.js`).
3. **Risk is explainable**: `assessRisk` always returns `score`, `level` and `reasons` (tested in `domain/risk.test.js`).

Conventions (review checklist):
4. Status/risk are computed only in `domain/`; never stored on records, never recomputed in components.
5. All state changes go through `store/reducer.js`. Only `services/storage.js` touches `localStorage`.
6. Time is injected (`now`) into domain/seed functions; no `Date.now()` inside `domain/` besides default params.
7. Colours only via CSS variables in `tokens.css`; every screen works in light and dark.
8. Every UI string uses `t('key')`; add the key to `en.js` first, then `hi.js`/`mr.js`.
9. A new screen = one folder in `features/`, one row in `app/routes.jsx`, one `help_<id>` locale key.
10. AI never writes records: AI output is a draft the mobilizer reviews and confirms. No provider keys in the browser (`VITE_AI_PROXY_URL` only).
11. Attendance for the same beneficiary and date replaces (never duplicates) the earlier entry.
12. Synthetic data stays labelled DEMO / SYNTHETIC; no real child data in the repo.
13. **Derived, never stored**: risk level, beneficiary status, follow-up status and community health are computed in `domain/`. Risk *snapshots* are recorded events, not labels on the beneficiary.
14. **Every important action writes an event and an audit entry** inside the reducer (`recorder()` in `store/reducer.js`); ids are minted from `state.seq` so replays are deterministic.
15. **Normalized + cache**: `attendanceRecords` and `b.hs/b.a` must stay identical; only `SAVE_ATTENDANCE` writes them (tested in `data/synthetic.test.js` and `store/integration.test.js`).
16. **Saved state is migrated, never discarded** (`store/migrate.js`); reset-demo keeps a backup.
17. **Seeds are deterministic** (`SEED` in `config/constants.js`); do not use `Math.random()` in `data/`.

18. **Feedback is classified, not labelled**: category of old records, sentiment, concern state (open / resolved) and every feedback figure are computed in `domain/feedback.js`. Only `cat`, `o`, `src` and source references are stored.
19. **Feedback risk is a transient, capped signal**: `withFeedbackRisk()` attaches `b.feedbackRisk` for reading only (never dispatch or persist it); it adds at most 2 points, so feedback alone cannot make a child Medium or High. Every screen that shows risk or status must read beneficiaries through it.
20. **Feedback never creates duplicates**: identical feedback is rejected (`validateFeedback`); a repeated Voice Log `submissionId` is ignored; automatic follow-ups go through `createFollowUp` (one open follow-up per child + reason).
21. **Field assignments are historical records**: `mobilizerAssignments` is the source for community-level assignment history; removal sets `endedAt` and never deletes the record or silently changes beneficiary-level `mob`.
22. **Map points are synthetic**: community centers and derived activity points are illustrative demo data. Never use them as a child's or staff member's real location; the map must retain its synthetic-data disclosure and OpenStreetMap attribution.
23. **Visit duplicate warnings are explicit**: detect same-beneficiary, same-mobilizer, same-day, same-type repeats and cross-mobilizer visits within `DUP_VISIT_DAYS`. Never silently discard a repeat; persist only after explicit user confirmation.

24. **Organization context is server-derived**: organization ID comes from active membership and `X-Organization-ID`, never a trusted body/query organization field.
25. **Roles come from membership records**: JWT role metadata is not an authorization source.
26. **Operational tenant writes carry organization ownership**: repository writes and relationship validation must remain in the active organization.
27. **Existing unbackfilled records remain staged**: migration does not assign existing operational records to an organization automatically.
28. **Mobilizer scope comes from a database mapping**: `Mobilizer.user_id` must match the JWT subject; missing mapping denies access.
29. **Ownership transitions are audited**: transfer, suspension and archival require eligible ownership and preserve audit records.
