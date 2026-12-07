# Runtime Validation Report

**Generated:** 2026-11-15  
**Target:** `D:\internship\New folder\New folder (2)\sarthi`  
**Scope:** Phase 9E Intelligence integration and regression validation

## Summary

| Step | Status | Exit code | Details |
|---|---|---:|---|
| Startup | PASS | 0 | Playwright started Vite using the configured web server at `http://127.0.0.1:4173`; Chromium loaded the SPA. Startup time was not measured separately. |
| Unit/component tests | PASS | 0 | `npm test`; 22 files, 297 tests passed. |
| Lint | PASS | 0 | `npm run lint`; no warnings or errors. |
| Production build | PASS | 0 | `npm run build`; existing non-blocking large-chunk warning remains (741.36 kB minified JavaScript). |
| Browser E2E | PASS | 0 | `npm run test:e2e`; 16 Chromium tests passed. |

**Overall:** PASS

## Environment

- Node.js: available, v24.15.0.
- Playwright/Chromium: `npx playwright install chromium` completed successfully; browser E2E passed.
- Docker: unavailable because the Docker daemon did not respond to `docker info`. This client-side SPA has no container-backed or database dependency, so Docker was not required for its primary validation stack.
- Browser tier: primary Playwright validation; no fallback used.

## Browser journeys

- Recommendation lifecycle: inspect evidence, Mark Reviewed, Accept, complete, and inspect review history in English, Hindi, and Marathi.
- Persistence: reload the browser and verify recommendation status, evidence, history, and recommendation count remain unchanged.
- Responsive layout: recommendation evidence dialogs fit the emulated 375×667 viewport; the page has no horizontal overflow.
- Full regression: feedback CRUD, Voice Log links, risk/follow-up rules, persistence/migration, demo reset, map/team operations, localization, and responsive/dark-mode behavior.

## Issues found and fixed

- Analytics could count duplicate attendance rows and duplicate visit IDs; shared read-only normalization now selects the last attendance row per beneficiary/session and counts each stable visit ID once.
- Invalid attendance values could be treated as absences in some intelligence calculations; invalid values are excluded consistently and operational coverage warnings identify invalid values and missing beneficiary links.
- The reducer accepted a recommendation before review and allowed an Accepted recommendation to be dismissed. The lifecycle now enforces New → Reviewed → Accepted → Completed and New/Reviewed → Dismissed.
- Recommendation evidence dialogs did not identify deleted sources, empty evidence, or missing record IDs; all three cases now display localized explanations while retaining the stored evidence snapshot.
- Older-state migration now preserves valid recommendation review history and normalizes a missing/malformed recommendation collection without overwriting other saved records.

## Known gaps

- Browser engine coverage is Chromium with an emulated mobile viewport; physical devices and other browser engines were not tested.
- Hindi and Marathi translations have not received native-speaker review.
- The production build reports a non-blocking JavaScript chunk over 500 kB.
- Missing/invalid legacy records are reported or excluded from the relevant calculation, not automatically repaired in persisted state.
