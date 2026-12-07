# Migration / build status

Last updated after **Phase 9E Intelligence Integration, Quality & Finalization** on 2026-11-15, on top of Phase 7 browser QA and Phase 8 Field Map and Team. Final validation: `npm test` passed (22 files, 297 tests), `npm run lint` passed, `npm run build` passed with the existing non-blocking chunk-size warning, and `npm run test:e2e` passed (16 Chromium tests). Intelligence review, evidence, and operational views were exercised at a 375×667 mobile viewport in English, Hindi, and Marathi.

## Screens (16, 12 done)

| Screen | Status | Notes |
|---|---|---|
| Today, Supervisor Dashboard, Beneficiaries, Attendance, Risk Board | Done (original) | Preserved. Small edits: Today "Follow-ups due" now opens the follow-up queue; Risk Board modal has a "New follow-up" link; Beneficiaries list shows 30 at a time ("Show more") because it now holds 300 records; Attendance unchanged (community is inferred in the reducer). |
| **Follow-ups** (new, 13th route `/followups`) | **Done** | Queue sorted by explainable rank, filters (mobilizer, community, priority, status, due range), create (duplicate-blocked), complete (visit/call), reschedule, reassign, history, suggestions from risk. |
| **Communities** | **Done** (Phase 7: feedback insights added) | Profiles, totals, status counts, attendance, coverage, enrolment trend, feedback outcomes + objection themes, mobilizers, pockets, Community Health Index with the calculation shown. All values come from `domain/community.js` over shared records. |
| **Voice Log** (`/field`) | **Done** | Text + browser speech input (en/hi/mr), rule-based extraction with confidence, editable review, beneficiary/guardian/community matching, Meera duplicate handling (link by default, separate record needs explicit confirmation), confirm modal, atomic save, saved-activity history. See "Voice Log design" below. |
| **Feedback** (`/feedback`) | **Done** | Overview dashboard, listing (25 per page), add / edit / details / resolve / delete, child search + guardian info, community, date, mobilizer, category, outcome, source, notes, history (audit trail + the child's other feedback), filters (community, category, outcome, date range, mobilizer, free text), suggested follow-ups and scheduling recommendations. All numbers come from `domain/feedback.js`. See "Feedback design (Phase 7)". |
| **Field Map** (`/map`) | **Done (Phase 8)** | Synthetic community map, assigned mobilizer and recent activity markers, coverage summaries, combined filters, and linked detail panels. |
| **Team Management** (`/team`) | **Done (Phase 8)** | Mobilizer profiles and workload, normalized community assignment history, visit activity, explicit duplicate confirmation, and follow-up reassignment. |
| **Intelligence** (`/intelligence`) | **Done (Phases 9B–9E)** | Engagement dashboard, evidence inspection, deterministic recommendations with a persisted human-review lifecycle, dated community health comparisons, and mobilizer assignment/visit/follow-up operations. |
| Session Planner | Not started (placeholder) | Data exists: 80 sessions, 60 outcomes, session formats with categories. |
| AI Communications | Not started (placeholder) | |
| Reports | Not started (placeholder) | |
| Knowledge Base | Not started (placeholder) | 15 synthetic documents are seeded. |

## Cross-cutting items

| Item | Status |
|---|---|
| Synthetic data engine (`src/data/synthetic.js`) | **Done.** Seeded (`SEED`), deterministic for a given `now`. 300 beneficiaries/guardians, 4 communities, 12 mobilizers, 80 attendance sessions, 4,153 attendance records, 500 visits, 250 base feedback (+ ~165 Phase 7 history records appended in `initialState`, ~415 in total), 200 follow-ups, 80 community sessions, 60 outcomes, 15 knowledge docs. Integrity tested (`src/data/synthetic.test.js`). |
| Mandatory test beneficiaries | **Done.** Sana, Imran, Deepak, Kavya, Meera. Their risk comes from `assessRisk` over their records (asserted in tests), not from labels. |
| Reset demo data | **Done.** Button in the demo banner; current state is backed up to `sarthi_state_pre_reset_backup` first. |
| Follow-up management (domain + reducer + UI) | **Done** |
| Central activity engine | **Partly done.** Events and audit entries are written by every reducer action that exists (registration, attendance, notes, status, mobilizer, follow-up create/complete/reschedule/reassign). Feedback create / update / resolve / delete write events (`feedback_recorded`, `feedback_updated`, `feedback_resolved`, `feedback_deleted`) and audit entries. Event types for sessions exist in `config/constants.js` but their actions arrive with those screens. No screen displays the event log / beneficiary timeline yet. |
| Audit log | **Partly done.** Stored with action, entity, entity id, previous/new value, user (demo user), timestamp. No audit viewer screen. |
| Risk snapshots | **Partly done.** Baseline snapshot per beneficiary; a snapshot (with previous level/score) is recorded when attendance, notes, registration, follow-up completion, Voice Log or feedback changes the reading (snapshots now read risk WITH the capped feedback signal); `riskTrend`, `recommendedActions` exist. Not yet shown on Beneficiaries / Risk Board. |
| Dashboard charts + Community Health Index on dashboard | Not started (`components/ui/Charts.jsx` BarList/Columns are ready to reuse). |
| Persistence migration | **Done.** `store/migrate.js` upgrades v1 and v2 saves in place (legacy v1 is backed up to `sarthi_state_v1_backup`). v2 -> v3 adds map metadata and normalized assignments while retaining records; no migration silently resets data. Use "Reset demo data" to load the current synthetic dataset. |
| Provider-neutral PostgreSQL schema + Alembic | **Done (Phase 10D).** Supabase project connectivity and database-level RLS remain unconfigured. |
| Playwright e2e | **Done.** Sixteen Chromium browser tests cover Feedback CRUD, Voice Log integration, risk/follow-up rules, persistence/migration, localization, responsive layout, dark mode, map/team workflows, assignment history, duplicate visits, and Intelligence operations/recommendation review. |
| `.env.example` | Root `.env.example` documents optional `VITE_API_BASE_URL`; `backend/.env.example` contains placeholders only. |

## Data-model decisions (read before extending)

- **Attendance has two representations, kept in sync by the reducer:** normalized `attendanceSessions`/`attendanceRecords`, and the per-beneficiary `hs`/`a` cache that the risk engine and existing screens read. `data/synthetic.test.js` asserts they match; `SAVE_ATTENDANCE` is the only writer.
- **Follow-up status is derived**, not stored (`followUpStatus`): Pending / Due today / Overdue / Rescheduled / Completed. Stored: `state` (`open`/`completed`), `due`, `hist`.
- **Follow-up priority** is the value chosen when created. Queue order uses `followUpRank` (overdue, priority, the child's *current* risk, safety), so saving attendance re-orders the queue without touching records.
- **Completing a follow-up counts as contact** (resets "days since contact"; a visit is logged when completed as a visit).
- **Visits use `bid`** (beneficiary id) for the beneficiary reference; `vid` is the visit id.
- Dates: follow-up due dates are local noon; all day maths go through `domain/dates.js`.
- Phone numbers in the seed are synthetic but use a real-looking format; do not wire the `tel:` links to anything dialling in a shared demo.

## Open decisions / known limitations

- **Meera Kale is seeded as a new enrolment (mandatory test persona), but the Voice Log test input registers "a new girl Meera Kale in Shivaji Nagar".** The Voice Log must flag the existing match and let the user choose "link to existing" or "register anyway"; or run it after Reset with Meera removed. Decide when building Voice Log.
- Attendance record count (4,153) is only moderately above the 4,000 lower bound; it is deterministic, but changing archetype mix can push it under (a test guards 4,000–6,000).
- Risk distribution (about 14% High, 5% Medium among non-dropped) is tuned for a plausible demo, not calibrated to any real programme.
- Existing screens still contain hard-coded English strings (pre-existing). New screens use `t()` and have hi/mr entries; a test checks that new key families exist in all three locales.
- Beneficiary `Salman Khan` etc. keep their original names/notes from the prototype.

## Voice Log design (Phase 6)

- `domain/voiceLog.js` (pure): `extractVoiceLog` (parsing only) -> `buildVoicePlan` (editable form model) -> `planToPayload` -> `validateVoiceLog` (error codes, shared by UI and reducer). `redactForAi` masks names/phones before the optional AI call.
- `store/reducer.js` `SAVE_VOICE_LOG`: validates first, then builds the next state in one pass (registration or link, visit, note, attempt, feedback, follow-up, voice-log record, events, audit, risk snapshots). Any error returns the original state object. `submissionId` is stored on `state.voiceLogs`; a repeat is ignored. `registerOne` and `createFollowUp` were extracted from the older cases and are shared (existing behaviour and tests unchanged).
- **Contact rules:** only outcomes with `contact: true` (guardian contacted, child met, phone answered) create a visit and set last contact. `notHome` / `noAnswer` become an *attempt*: a `[Attempted: ...]` timeline note and a `visit_attempted` event; no visit record, no last-contact change, no `note` change, so risk is unaffected. An unclear outcome blocks saving until chosen.
- Notes from a contact are **appended** to the beneficiary note (existing flags such as a safety note are never overwritten).
- "Saturday" = the next Saturday strictly after the demo date (today being Saturday gives +7 days). Also supported: tomorrow, today, in N days, next week, Hindi/Marathi weekdays.
- Added: follow-up reason `timing` (label `fuReason_timing`), events `visit_attempted` / `voice_log_saved`, id key `vl` (`VL-0001`), `voiceLogs` list, ~125 locale keys (`vl_*`) in en/hi/mr.
- Speech: `services/speech.js` + `hooks/useSpeechRecognition.js`. Optional everywhere: unsupported, denied, no-mic, no-speech, network and failure states all show a message and typing keeps working.
- Optional AI (`vl_ai`): only shown when `VITE_AI_PROXY_URL` is set; needs an explicit click and a confirm dialog; names and phone numbers are masked first; it can only suggest a visit note, never save anything.

## Voice Log limitations

- Rule-based: Hindi/Marathi coverage is a keyword list (weekdays, community aliases, common concern words), not full language understanding. Devanagari *child names* are not matched against the Latin-script seed names; the user picks the child from the list. Registration names in Devanagari may not be read and then have to be typed (a warning says so).
- Tested in jsdom and real Chromium with typed input, extraction, review, save, navigation and linked feedback. Visual wrapping of long Hindi/Marathi labels was checked in Chromium. A physical microphone, browser microphone permissions and live speech recognition were not tested.
- Field Map / Team logs visits and warns on same-beneficiary, same-mobilizer, same-day, same-type repeats and cross-mobilizer visits within `DUP_VISIT_DAYS`. A repeat is stored only after explicit confirmation.
- Feedback saved from Voice Log is stored newest-first in `state.feedback`, now with `src: 'voice_log'` and `vlid` (the Voice Log id), and shows on the Feedback screen automatically.

## Feedback design (Phase 7)

**Data model (reused, extended, backward compatible).** A feedback record is still `{fid, c, t, o, note, r, b, gid, mob, ts}` (the Voice Log shape). Phase 7 adds optional fields: `cat` (one of 9 category keys), `src` (source), `vlid` (Voice Log id the record came from), `gn` (guardian name for community-level feedback). Records from Phases 1–6 have no `cat`; `categoryOf()` derives it from the old theme `t` (Distrust and Family concerns -> family, Exam / school -> education, Cost / transport -> transport, or financial when the note talks about cost/fees and not travel). New records store `cat` and the matching old theme together so older readers keep working. `b = -1` means community-level feedback (no child).
Outcomes: Interested, Undecided, Refused, Re-engaged, Safety concern, Resolved.

**Derived, never stored (all in `domain/feedback.js`).**
- *Sentiment*: positive = category `positive` or outcome Interested; everything else is a concern that was raised.
- *Concern state*: `open` (Undecided / Refused / Safety concern), `resolved` (Resolved / Re-engaged), or `positive`.
- *Resolution rate* = resolved concerns / all concerns raised (positive feedback excluded). Each record is judged by its own outcome; there is no hidden thread logic.
- Analytics (`feedbackAnalytics`): most frequent objections, community-wise objections, monthly trend (last 6 months), positive vs concerns, resolution rate, repeated concerns (same child + category, 2+ times), children with unresolved concerns, feedback by mobilizer. It runs over the *filtered* list, so the overview always matches the listing.
- Filters (`filterFeedback`): community, category, outcome, mobilizer, date range (calendar days, both ends inclusive), source, state, child, free text.

**Reducer actions** (`store/reducer.js`): `CREATE_FEEDBACK`, `UPDATE_FEEDBACK`, `RESOLVE_FEEDBACK`, `DELETE_FEEDBACK`. Each validates first (`validateFeedback`, the same function the form uses) and returns the original state object on any error. Each writes audit + events and a risk snapshot where the reading changed.
- A new or edited entry whose outcome is Resolved / Re-engaged also closes *earlier* open concerns of the same child + category (audited one by one).
- **Duplicate prevention**: same child (or community, for community-level), category, calendar day, outcome and note = the same feedback; it is rejected. Voice Log keeps its own guard: a repeated `submissionId` is ignored (tested: no second feedback record).
- **Voice Log records** can be edited and resolved but not deleted, and their source stays `voice_log`; the Voice Log entry is their origin. Deleting a feedback record does not delete follow-ups it created (they carry `fbid`).

**Voice Log integration.** `SAVE_VOICE_LOG` now stores `src`, `vlid` and `cat` on its feedback record (the log id is minted first; ids of other kinds are unchanged). The details dialog links to `/field?log=VL-xxxx`, which shows that entry highlighted with its full text; the Voice Log history links back to `/feedback?open=FB-xxxx`.

**Risk integration (explainable, capped).** `feedbackRiskSignals`: unresolved safety concern (category safety or outcome Safety concern) in the last 45 days = +1; 3 or more unresolved concerns in that window = +1; total capped at 2. The cap is below the Medium threshold (3), so **feedback alone can never make a child Medium or High**; it only adds to attendance/contact evidence. Positive feedback adds no points; it is shown as an engagement count (last 90 days) on the details dialog. The signal is attached transiently by `withFeedbackRisk()` as `b.feedbackRisk` and read by `assessRisk()`; it is never persisted or dispatched. Dashboard, Communities, Today, Beneficiaries, Risk Board, follow-up ranking and suggestions, snapshots and the baseline snapshots all read risk through it, so every screen agrees (tested for dashboard vs Communities; the three list screens use the same one-line selector).

**Follow-up integration.** Rules (`feedbackFollowUpRules`), applied inside the same reducer transaction for feedback created or edited on the Feedback screen *and* for feedback saved by Voice Log (after the mobilizer's own follow-up, so duplicates are skipped):
unresolved safety (any age) -> High `safety`; unresolved transport (last 90 days) -> Medium `transport` (new reason, `fuReason_transport`); timing raised 2+ times (last 90 days) -> Medium `timing`. One open follow-up per child + reason (existing `createFollowUp` rule). Created follow-ups carry `fbid`. The form previews what saving will create. Existing (seeded) feedback is not retro-actively converted; instead the screen lists *suggested follow-ups* (rule hits with no open follow-up) with a one-click Create. Repeated timing concerns also produce **scheduling recommendations** (community: 3+ unresolved timing concerns in 30 days; child: repeated) shown on the screen; there is no Session Planner integration yet.

**Community integration.** Profile adds feedback count, resolved / unresolved concerns, unresolved safety concerns, top objection categories and a monthly trend. **Health Index** keeps its five factors and weights (existing tests unchanged); two documented changes: (1) *receptiveness* is now the share of the last 90 days of feedback that is positive or resolved, with an unresolved safety concern counting double in the denominator (previously: share of Interested outcomes); (2) the *youth at low risk* factor now reflects the +1 safety signal. Both are explained on the Communities screen (`cmFbHow`).

**Synthetic data.** `generateDataset()` is unchanged (300 beneficiaries, original 250 feedback; its test is untouched). `data/feedbackHistory.js` appends deterministic history with its own random stream (150 random records plus 14 children with repeated concerns) covering every category, outcome and manual source, all with valid beneficiary / community / mobilizer ids and dates after enrolment. It is added in `buildInitialState`, so **Reset demo data** is needed to see it on a saved state from Checkpoint 2 (a saved state still works: old records are classified by `categoryOf`).

**Changed existing test (one assertion).** `store/voiceLog.test.js` "a completed contact updates last contact, lowers risk..." compared the stored snapshot with a plain `assessRisk`; Deepak has an unresolved seeded safety concern, so the snapshot (correctly) includes the +1 feedback signal. The test now reads risk through `withFeedbackRisk`, the same reading the app uses. All other pre-existing tests are unchanged.

## Feedback limitations

- Verified by Vitest + jsdom (218 tests) and Playwright + Chromium (7 browser tests). The mobile form, details and reset-confirmation dialogs are viewport-capped and internally scrollable.
- Native browser date-picker behavior across Hindi/Marathi locales was not exhaustively tested.
- Hindi and Marathi strings for Phase 7 were written by hand and have not been reviewed by a native speaker.
- Resolution is per record; a concern closed by logging a *new* Resolved entry only closes earlier entries of the same child + category on the Feedback screen path (and not for old entries written before this phase's reducer rules unless a new entry is saved).
- No attachments, no bulk import/export, no per-field permission model (single demo user).

## Phase 7 browser QA (2026-11-15)

**Environment:** Node 24.15.0; Vite 5.4.21; Playwright 1.65.1; Chromium 159. Docker was unavailable and is not required for this client-side SPA. The development server and Playwright web server started successfully.

**Browser coverage:** Desktop 1440×900 and mobile 375×667 / 390×667. English, Hindi, Marathi and dark color scheme were exercised.

- Feedback: overview totals match filtered rows; combined search/category/outcome filters and pagination; empty state; add validation; beneficiary selection fills guardian and locks the matching community; long notes, details/history, edit, resolve, reopen and delete; persistence after reload.
- Voice Log: saved a safety concern, verified exactly one linked Feedback record, navigated to the Voice Log entry and back, and verified the origin record remains intact after editing/resolving and cannot be deleted from Feedback.
- Risk/follow-ups: one open safety concern adds one signal and a High safety follow-up; three concerns trigger the additional capped signal; resolving safety removes that signal; transport creates a Medium follow-up, timing creates none until repeated, then creates one; repeated safety does not create a duplicate follow-up.
- Localization/layout: checked page and modal widths, modal bounds and reachable actions in all three locales on mobile; dark-mode foreground/background colors remain distinct.
- Demo indicator: one persistent, localized shell notice states that records are synthetic and saved locally in this browser; the Feedback duplicate was removed. The Communities pocket note now only explains that pocket names are labels, not geographic boundaries. Reset is visually distinct and opens an explicit localized confirmation; clicking the indicator or cancelling leaves records unchanged.
- Persistence: refresh retained records; a synthetic 250-record v1-shaped legacy fixture migrated and retained its record; Reset demo data preserved the pre-reset state in its backup and restored the larger synthetic history.

**Issues found and fixed:** At 375×667, the Feedback form dialog rendered at 950px tall and its actions were below the viewport. The shared modal now caps height to the viewport and scrolls internally (`.modal-card`); Playwright covers form, details and reset dialogs. The shell's demo notice was hardcoded and repeated on Feedback; it is now one localized, persistent indicator, and the pocket-boundary note remains only where relevant.

**Known validation limits:** No Checkpoint 2 browser-storage export was included, so migration was exercised using a synthetic legacy-format fixture rather than a user's original saved data. Physical microphone input and exhaustive native date-picker behavior are unverified. Hindi/Marathi translations still need native-speaker review. The initially available Node 22.14.0 is below the locked `jsdom@31` / `undici@8` engine requirement; tests were therefore run successfully under Node 24.15.0. `npm audit` reported 2 moderate production advisories in React Router and 8 total advisories including development dependencies; dependency remediation was outside this browser-stabilization scope.

**Final results:** `npm run lint` passed; `npm test` passed (18 files, 230 tests); `npm run build` passed; `npm run test:e2e` passed (11 Chromium tests). The build reports a non-blocking warning that its largest minified JavaScript chunk is above 500 kB.

## Phase 8 Field Map and Team (2026-11-15)

**State and migration.** Schema v3 adds `mobilizerAssignments` as a normalized, append-only history of community assignments. Adding an already-active duplicate is a no-op; removal sets `endedAt` and `removedBy` instead of deleting the record. Community assignment history is separate from the existing beneficiary `mob` field and does not silently reassign beneficiaries. The v2 -> v3 migration preserves saved beneficiary, visit, and follow-up records; it adds deterministic community map metadata, illustrative coordinates for old visits, and legacy community assignments derived from each mobilizer's existing `c`.

**Map and team behavior.** `/map` summarizes assigned and recently visited communities, visit counts, overdue/unassigned follow-ups, and offers community, mobilizer, date, and outcome-status filters. Community and mobilizer detail panels link to Team Management. `/team` provides filtered mobilizer profiles/workload, assignment removal and history, visit search/filter/date range, visit recording, and follow-up reassignment. All changes use reducer actions and write corresponding audit/event records. Successful contacts update last-contact time; unsuccessful outcomes remain visit attempts and do not advance it.

**Duplicate visits.** Saving a visit is blocked until explicit confirmation if the same beneficiary has a same-day, same-type visit by the same mobilizer, or a visit by a different mobilizer within `DUP_VISIT_DAYS` (seven calendar days). The warning identifies the existing visit. Duplicate matching is case-normalized for visit type.

**Synthetic location policy.** Community centers are synthetic points. Visit, mobilizer, and follow-up markers are stable illustrative offsets derived from those centers and record identifiers; no individual GPS or precise beneficiary location is collected. Map tiles come from OpenStreetMap and require network access; if tiles are unavailable, synthetic markers and the rest of the workflow remain available. The map retains its synthetic-data warning and OSM attribution.

**Browser tests performed.** Playwright 1.65.1 / Chromium 159 ran against the Vite development server at the configured desktop viewport and mobile 375×667. Four added browser flows verify map marker/details and disclaimer, assignment creation/removal/audit history, cross-mobilizer duplicate confirmation, and English/Hindi/Marathi map/team views with dark mode and no horizontal overflow. The full browser suite also exercised prior Phase 7 Feedback, Voice Log, risk/follow-up, persistence/migration, localization, and responsive workflows.

**Issues found and fixed.**
- Mobilizer profile rendering exposed an overdue-follow-up array where a numeric summary was required; the profile now exposes its count.
- A map assertion was ambiguous because the same translated label appears in multiple map metrics; the test now scopes its assertion to the community details panel.
- The visit duplicate check originally covered only same-mobilizer, same-day, same-type entries and missed the documented cross-mobilizer seven-day case. Domain and browser tests now cover the window and its boundary.
- Assignment history dates now follow the selected UI locale.

**Known limitations.** Coordinates are intentionally illustrative, not geospatially authoritative; OSM tile availability depends on an external network. The browser test mocks/aborts tile requests, so it verifies map UI and interactions but not live tile delivery. Browser coverage uses Chromium and emulated mobile/dark settings, not physical devices or other browser engines. Hindi/Marathi content has not had native-speaker review. No Phase 9 work was started.

**Final results:** `npm run lint` passed; `npm test` passed (18 files, 230 tests); `npm run build` passed (non-blocking chunk-size warning); `npm run test:e2e` passed (11 Chromium tests).

## Phase 9A Intelligence Domain Engine (2026-11-15)

**Scope.** Added `src/domain/engagementIntelligence.js` with deterministic, read-only calculations for beneficiary engagement, community engagement indicators, and mobilizer workload. Attendance decline is reported only when two four-session periods both have recorded attendance. The engine includes reason explanations and available attendance, visit, follow-up, and feedback IDs; missing data is reported as limited evidence. Existing risk is contextual and remains unchanged. No UI, reducer, seed-data, or Phase 9B–9E work was included.

**Tests and validation.** Added 10 focused Vitest cases in `src/domain/engagementIntelligence.test.js`, covering stable engagement, absence/gap signals, overdue follow-ups, safety concerns, missing records, community comparisons/trends, mobilizer workload, source evidence, and risk-score preservation. Targeted tests passed (10/10); `npm run lint` passed; `npm run build` passed with the existing non-blocking chunk-size warning.

## Phase 9B Intelligence Dashboard (2026-11-15)

**Scope.** Added a read-only `/intelligence` screen and navigation entry. It derives engagement totals from the existing Phase 9A functions, supports beneficiary search/engagement/community filters, and presents community indicators, mobilizer workload, and source-linked beneficiary evidence. English, Hindi, and Marathi labels are localized. Existing beneficiary risk data and records are not modified.

**Browser coverage.** Added `e2e/intelligence.spec.js` for the responsive beneficiary search/evidence workflow in all three locales and the community/workload sections. The all-locale workflow passed at 375×667 in Chromium with no horizontal overflow. Browser coverage is Chromium-only and uses an emulated mobile viewport; physical devices, other browser engines, and native-speaker translation review were not performed.

**Issues found and fixed.** Evidence reason rows without record IDs now receive stable React keys. Initial tests also exposed non-unique community labels and chart labels across communities; assertions now correctly allow repeated community names and verify all four community distribution lists.

**Final validation.** `npm test` passed (19 files, 245 tests); `npm run lint` passed; `npm run build` passed with the existing non-blocking chunk-size warning; `npm run test:e2e` passed (13 Chromium tests, including both Intelligence flows).

**Known limitations.** Intelligence values are limited to the currently available application records and evidence. Dashboard behavior was checked in Chromium only; physical devices, other browser engines, and professional/native-speaker review of Hindi and Marathi were not tested.

**At the end of Phase 9B.** Phases 9C–9E remained to be completed. The Session Planner, AI Communications, Reports, and Knowledge Base routes remain placeholders.

## Phase 9C Evidence-backed Recommendations (2026-11-15)

**Scope.** Added `domain/recommendationEngine.js` with deterministic, pure candidate generation from existing attendance, visit, feedback, follow-up, assignment, beneficiary, and mobilizer records. It covers attendance intervention, renewed guardian contact after unsuccessful attempts, unresolved feedback, overdue/long-open follow-ups, clustered community concerns, and workload imbalance. Each recommendation includes source record IDs, a readable explanation, priority, suggested action, creation time, status, and review history. Recommendations are decision support only: accepting one does not contact anyone, create a follow-up, change assignments or attendance, edit beneficiary information, or change the risk score.

**Duplicate handling and review.** Stable issue fingerprints become recommendation IDs. Existing fingerprints are suppressed for every status, including Dismissed and Completed, so page visits do not recreate the same issue. Changed evidence or comparison thresholds can create a successor linked with `supersedes`. The reducer persists New → Reviewed/Accepted/Dismissed → Completed transitions, requires a non-empty dismissal reason, and records previous/new status, action, actor, timestamp, and reason in review history and audit/events. Completion is accepted-only. The Intelligence screen exposes priority/category/status filters, source evidence, history, and explicit supervisor actions.

**Evidence and data safety.** Attendance recommendations link all consecutive absence records plus the prior present record, or the dated attendance records behind a long gap. Guardian recommendations cite only failed visit outcomes and are suppressed by a later successful contact. Safety feedback and follow-up recommendations cite their actual open record IDs. Community and workload recommendations carry the underlying beneficiary/feedback or assignment/follow-up references; workload explanations include the peer medians and the evidence dialog identifies each peer mobilizer. Missing source IDs prevent generation. No recommendation logic mutates source records or existing risk scores.

**Localization and tests.** Recommendation controls, statuses, explanations, evidence, and review history are localized in English, Hindi, and Marathi. Added 12 domain tests, 7 reducer/migration tests, UI integration coverage, and a localized mobile Playwright review flow at 375×667. The focused run passed 49 tests. Final `npm test` passed (21 files, 266 tests); `npm run lint` passed; `npm run build` passed with the existing non-blocking >500 kB chunk warning; `npm run test:e2e` passed (14 Chromium tests).

**Known limitations.** Thresholds are deterministic heuristics over available records, not programme-calibrated predictions; supervisors must assess relevance before acting. Guardian recommendations only recognize the recorded successful outcomes `Met guardian` and `Phone answered`. Workload comparison requires at least three mobilizers with active community assignments and assigned beneficiaries. Browser validation used Chromium with an emulated 375×667 viewport; physical devices, other browser engines, and native-speaker review of Hindi and Marathi were not performed. Phase 9D and 9E were not started.

## Phase 9D Advanced Community & Mobilizer Intelligence (2026-11-15)

**Scope.** Added `domain/operationalIntelligence.js` and extended the existing `/intelligence` view with read-only community-health and mobilizer-operations sections. Community analysis reports participation across two adjacent 30-day calendar periods, repeated/prolonged attendance gaps, unresolved concerns by category, dated overdue-follow-up backlog, and an explainable Healthy / Needs Attention / At Risk summary. Mobilizer analysis reports active assignment coverage, assigned beneficiaries without a visit in the current period, dated field activity, successful guardian contacts separately from unsuccessful attempts, follow-up execution, and a comparable pending/overdue workload measure. Existing Phase 9A indicators and Phase 9C recommendations remain available and unchanged.

**Historical comparison and evidence.** Participation trends require at least two dated sessions in each period; visit and follow-up trends are withheld without adequate dated history. The evidence dialogs show the actual comparison date ranges, source record type and ID, date when available, related beneficiary/community/mobilizer, and why the record supports the insight. Missing dates, missing IDs, invalid attendance records, and insufficient periods are exposed as coverage notes or “Evidence unavailable.” Workload imbalance is a supervisor-review signal only; it is not a ranking and requires at least three comparable mobilizers with active assignments and assigned beneficiaries.

**Safety, recommendations, and localization.** The added domain logic is pure and does not change beneficiary risk, create follow-ups, edit assignments, contact guardians, or mutate beneficiary/attendance/feedback records. Phase 9C's recommendation workflow was preserved; Phase 9D does not add a separate recommendation list or automatically execute actions. New labels, trends, explanations, record types, and coverage warnings are localized in English, Hindi, and Marathi. Community and mobilizer filters and evidence dialogs were tested on mobile in all three locales.

**Tests and validation.** Added 19 focused domain tests for period boundaries, supported/insufficient history, community gaps and concerns, follow-up trends, assignment and visit coverage, contact outcomes, workload comparability, evidence references, duplicate suppression, and risk preservation. Added UI coverage for filters, evidence dialogs, period display, and risk invariance. Final `npm test` passed (22 files, 286 tests); `npm run lint` passed; `npm run build` passed with the existing non-blocking >500 kB chunk warning; `npm run test:e2e` passed (16 Chromium tests), including dark-mode contrast for the new health badge and evidence dialog. One full-suite run performed concurrently with build and Playwright had a jsdom interaction timeout; a clean, non-concurrent rerun passed all 286 tests.

**Known limitations.** The analysis is limited to current saved records and deterministic thresholds, not programme-calibrated forecasts. Historical feedback snapshots depend on audit history; unavailable or incomplete history prevents trend conclusions. Workload comparison is intentionally unavailable for fewer than three comparable mobilizers. Browser checks use Chromium and an emulated mobile viewport; physical devices, other browser engines, and native-speaker review of translations were not performed. Phase 9E was not started.

## Phase 9E Intelligence Integration, Quality & Finalization (2026-11-15)

**Integration fixes.** Added the shared read-only `domain/intelligenceRecords.js` normalization used by Phase 9A, 9C, and 9D calculations. Duplicate attendance rows for the same beneficiary/session now use the last saved correction consistently; repeated visit rows with the same stable visit ID count once. Distinct visit IDs are preserved so explicitly confirmed repeat visits remain valid evidence. Invalid attendance values are excluded from engagement and participation rates; operational community health reports invalid values and attendance rows with missing beneficiary links as coverage warnings.

**Recommendation lifecycle and evidence.** The reducer now enforces New → Reviewed → Accepted → Completed; New/Reviewed recommendations can be dismissed with a required reason. Invalid transitions are no-ops, dismissal of an Accepted recommendation is rejected, and review history/audit/events retain the actor, action, previous/new status and timestamp. The Intelligence panel only offers Accept after review. Evidence snapshots remain viewable after review or source deletion; missing source records, empty evidence, and missing evidence IDs are clearly identified in all three locales. Recommendations remain persisted, deterministic, and decision-support-only; accepted actions do not mutate operational records or risk.

**Persistence and data integrity.** Older state migration preserves valid recommendation records and review history, while normalizing a missing or malformed recommendation collection to an empty list without changing other saved records. E2E coverage verifies a completed recommendation, its evidence, review history, and recommendation count persist after reload. Storage remains centralized in `services/storage.js`; the only production `localStorage` access found is within that module.

**Tests and validation.** Added focused regressions for duplicate and invalid attendance, duplicate visits, evidence-source deletion/missing references, lifecycle transition rejection, and migration preservation. Full validation results: `npm test` passed (22 files, 297 tests); `npm run lint` passed; `npm run build` passed with the existing non-blocking chunk-size warning; `npm run test:e2e` passed (16 Chromium tests), including mobile recommendation review and reload persistence.

**Known limitations.** Browser E2E is Chromium-only and uses an emulated 375×667 mobile viewport; physical-device behavior, other browser engines, and native-speaker review of Hindi and Marathi were not performed. Missing/invalid legacy records are reported or excluded from the relevant calculation, not repaired in persisted state. The Session Planner, AI Communications, Reports, and Knowledge Base routes remain placeholders.

## Phase 10D — backend architecture and PostgreSQL API

Phase 10D adds a separate FastAPI service under `backend/` using Pydantic,
SQLAlchemy 2, psycopg and Alembic. It connects through environment-provided
`DATABASE_URL` and is compatible with standard PostgreSQL providers, including
Supabase. It does not replace the React reducer, browser localStorage, synthetic
demo state, risk engine or derived beneficiary/community calculations.

### Implemented

- Versioned `/api/v1` endpoints for health/database health, communities,
  mobilizers, beneficiaries and guardians, attendance, visits, feedback,
  follow-ups, recommendations and community sessions/outcomes.
- Normalized PostgreSQL models, foreign keys, checks, indexes, timestamps,
  audit/history records, and a reviewed initial Alembic revision.
- Service-level reference, same-community, attendance-correction,
  voice-feedback protection and recommendation/follow-up lifecycle checks.
- Database-enforced uniqueness for one open follow-up per beneficiary/reason.
- Optional frontend API client using `VITE_API_BASE_URL`; an unset endpoint
  leaves the existing local demo behavior intact. `useApiRequest` exposes
  consistent loading/data/error state for future API-backed UI work; existing
  screens do not call it.
- Isolated SQLite test fixtures, not a Supabase or production database.

### Supabase setup and operational limitations

See [backend/README.md](../backend/README.md) for dashboard connection-string
setup, TLS/pooler guidance, local setup, migration review, environment
configuration, backup/recovery and ownership transfer notes. Copy placeholders
from `backend/.env.example`; do not commit credentials. No Supabase project,
database URL, deployment, backup or production migration has been configured or
tested. Do not upload existing synthetic/browser data or real beneficiary data
automatically. Company approval and a reviewed secure transfer are required
before real/company data is used.

Authentication, authorization, tenant separation, API-backed screen migration
and production operations are not included. Do not expose this unauthenticated
API publicly.

### Phase 10D verification

Backend validation uses pytest with an isolated temporary SQLite database,
including API round trips, schema/model validation, relationship checks,
foreign-key failures, transactional rollback, follow-up uniqueness and hosted
database TLS/credential handling. The initial Alembic migration was generated
from model metadata and successfully upgraded and downgraded against an
isolated temporary SQLite database. A live Uvicorn startup check returned
`ok` from both the API and database health endpoints using a temporary local
SQLite URL; the temporary database was removed afterward.

Final validation on 2026-11-16:

| Command | Result |
|---|---|
| `backend\.venv\Scripts\python.exe -m pytest -q` | Passed: 13 tests |
| `npm test` | Passed: 24 files, 303 tests |
| `npm run lint` | Passed with no ESLint warnings |
| `npm run build` | Passed; Vite reports the existing >500 kB minified JavaScript chunk warning |
| `npx playwright test --workers=1` | Passed: 24 browser tests |

The initial default-parallelism Playwright run had four 30-second timeouts
among six workers. The failures were browser action/navigation timeouts under
parallel load; rerunning the unchanged suite with one worker passed all 24
tests. No existing tests were weakened or removed.

These are local/isolated checks only. Supabase connectivity, production
deployment, production migration and data backup/restore were not configured
or tested.

## Phase 10E-1 status

Phase 10E-1 is implemented as an authentication foundation, not as a data
migration or organization authorization system.

### Supabase Auth setup

1. Create a development Supabase project.
2. Enable Email/Password authentication.
3. Copy the project URL and publishable (anon) key.
4. Add `http://127.0.0.1:5173` and `http://localhost:5173` to allowed redirect URLs for local development.
5. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in the root `.env`.
6. Set `SUPABASE_URL` and the JWT audience/issuer settings in `backend/.env`.
7. Start the frontend and open `/login`.
8. Create a test user in the Supabase dashboard or through a supported development flow, then verify login and logout.

No live Supabase login was claimed or performed unless a development project is explicitly configured and tested.

### Backend JWT setup

For current Supabase projects, configure `SUPABASE_URL` and let FastAPI discover
the project JWKS endpoint. FastAPI verifies the signing key, issuer, audience,
expiration and subject; never trust only an identity in a request body.

Legacy projects may configure `SUPABASE_JWT_SECRET` server-side. This secret
must never be placed in `VITE_*` variables or frontend source.

### Protected and demo boundaries

- `/api/v1/health` is public.
- Existing community, mobilizer, beneficiary, attendance, visit, feedback,
  follow-up, recommendation and community-session routes require a valid bearer token.
- Existing React business screens continue to use local synthetic demo state.
- Signing in does not upload demo data or migrate localStorage records.
- Authenticated backend mode has no organization isolation, role policy or RLS
  in this phase and is not safe for real company or beneficiary data.

## Phase 10E-2 status

Phase 10E-2 implements organization, membership, role and application-tenant
boundaries. The complete backend route surface is not safe for real data until
the staged existing-row backfill and PostgreSQL RLS runtime validation are complete.

### Role matrix

| Permission | Owner | Admin | Supervisor | Mobilizer | Viewer |
|---|---|---|---|---|---|
| View organization data | Yes | Yes | Yes | No | Yes |
| Manage organization settings | Yes | Yes | No | No | No |
| Manage memberships | Yes | Yes | No | No | No |
| View all operational records | Yes | Yes | Yes | No | Yes |
| Create/update operational records | Yes | Yes | Yes | No (assigned scope not implemented) | No |
| Manage roles | Yes | Limited | No | No | No |

Admins cannot grant owner or admin roles. Ordinary membership management cannot
change or demote an owner. Users cannot change their own membership role/status.

### Active organization context

- `X-Organization-ID` is the explicit organization-context header.
- Identity comes from the verified JWT subject.
- Membership and role are read from the database.
- One active membership is selected automatically.
- Multiple active memberships require the explicit header.
- Unknown, inactive or suspended organization contexts are denied.

### Migration and backfill limitation

Migration `6f2c1b3d9a10` adds nullable `organization_id` columns and
organization/membership tables. Existing operational rows remain NULL.
No organization is selected or inferred automatically. A reviewed migration
must establish an organization mapping, update all tenant-owned records and
related child records, verify every foreign relationship stays in one tenant,
and only then decide whether organization columns may become NOT NULL.

### RLS status

PostgreSQL RLS statements and policies are included in the migration. They
cover organization, membership and tenant-owned tables. Runtime RLS has not
been executed because a PostgreSQL/Supabase test environment was not available.
No database superuser or BYPASSRLS role should be used for application traffic.

## Phase 10E-2B status

### Existing data backfill

Use [backfill_organization_ids.py](../backend/scripts/backfill_organization_ids.py)
with an explicitly reviewed JSON mapping. Example:

```json
{
  "communities": {"community-id": "00000000-0000-0000-0000-000000000001"},
  "mobilizers": {"1": "00000000-0000-0000-0000-000000000001"}
}
```

Run `--dry-run` first. Apply mode refuses to update when unmapped rows,
orphans or cross-tenant relationships remain. It is idempotent and does not
make `organization_id` NOT NULL.

### Mobilizer scope

Mobilizer assignment requires `Mobilizers.user_id` to match the verified JWT
subject. A mobilizer membership without a matching active mapped mobilizer
record is denied. Repository reads/writes are restricted to beneficiary,
community, visit, attendance, follow-up and assigned operational references.
Supervisor, owner and admin organization-level permissions remain unchanged.

### Ownership lifecycle

- An authenticated organization bootstrap creates the initial owner.
- Owner-only ownership transfer is explicit.
- Owner transfer demotes the previous owner to admin.
- Ordinary membership management cannot demote or deactivate an owner.
- Suspend and archive require an eligible owner and are audited.
- Organization deletion is not exposed; archival is the lifecycle boundary.

### PostgreSQL RLS

PostgreSQL RLS policies include FORCE RLS in migration `d7a1c2e4f901`.
Runtime RLS is not validated by the current environment because Docker and
PostgreSQL were unavailable. [docker-compose.postgres-test.yml](../docker-compose.postgres-test.yml)
and `backend/tests/test_rls_postgres.py` provide the dedicated test setup.

## Dedicated Supabase RLS test setup

The RLS verification connection is separate from `DATABASE_URL`.

Required environment variables:

- `TEST_POSTGRES_DATABASE_URL`: restricted application-role Supabase connection.
- `TEST_POSTGRES_PROJECT_REF`: project reference for `sarthi-2-0-rls-test`.
- `TEST_POSTGRES_SCHEMA`: normally `public` for the disposable project.
- `TEST_POSTGRES_MIGRATION_DATABASE_URL`: separate migration-role connection.

Manual setup SQL is in [supabase_rls_test_roles.sql](../backend/tests/sql/supabase_rls_test_roles.sql).
It creates `sarthi_rls_app` and `sarthi_rls_migration` with no superuser or
BYPASSRLS privileges and with `NOINHERIT`.

The migration role is used only for Alembic and post-migration grants.
The application role is used only for RLS assertions.

Run the read-only preflight:

```powershell
$env:TEST_POSTGRES_DATABASE_URL='...'
$env:TEST_POSTGRES_PROJECT_REF='your-project-ref'
$env:TEST_POSTGRES_SCHEMA='public'
python backend/scripts/preflight_postgres_rls.py
```

Do not paste or log the URL or password. The preflight refuses the main
`DATABASE_URL`, requires PostgreSQL and SSL, rejects superusers, BYPASSRLS
roles and inherited privileged roles, and performs catalog `SELECT` checks only.
Do not run migrations or RLS tests until it prints `PREFLIGHT PASS`.
