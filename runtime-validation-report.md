# Runtime Validation Report

**Generated:** 2026-11-15  
**Target:** Sarthi 2.0, Phase 8 Field Map and Team

## Summary

| Step | Status | Exit code | Details |
|---|---|---:|---|
| Startup | PASS | n/a | Playwright started Vite at `http://127.0.0.1:4173/`; Chromium loaded the SPA. |
| Lint | PASS | 0 | `npm run lint` |
| Unit / jsdom | PASS | 0 | `npm test` — 18 files, 230 tests |
| Production build | PASS | 0 | `npm run build`; non-blocking warning for a 599.93 kB minified JavaScript chunk |
| Browser E2E | PASS | 0 | `npm run test:e2e` — 11 Chromium tests, including 4 Phase 8 workflows |

**Overall:** PASS

The initially available Node 22.14.0 was below the locked jsdom/undici engine requirement; tests were run using Node 24.15.0.

## Browser coverage

Playwright 1.65.1 with Chromium 159 tested the configured desktop viewport and mobile (375×667), English/Hindi/Marathi, and dark color scheme. Covered Feedback filtering/pagination, validation, CRUD/history, guardian/community selection, long notes, Voice Log round-trip and deletion protection, safety risk and follow-up rules, persistence, legacy-format migration, reset backup, localized shell demo indicator and reset confirmation, modal fit and horizontal overflow. Phase 8 coverage includes Field Map rendering/details/disclaimer, team assignment history and audit, repeat-visit confirmation for the cross-mobilizer seven-day rule, and localized mobile map/team screens.

Issues fixed: the 950px Feedback form dialog hid its actions below a 667px viewport, and the demo disclaimer was hardcoded and duplicated. The shared modal now uses a viewport-based maximum height with internal scrolling; the app shell has one persistent localized indicator, a separate reset button and an in-app confirmation. Browser tests verify form, details and confirmation actions remain reachable, and cancellation leaves data untouched.

Phase 8 also fixed a mobilizer profile count rendering an object, localized assignment-history dates, and the duplicate-visit detector to include the documented cross-mobilizer seven-day window.

## Limitations

- No original Checkpoint 2 browser-storage export was supplied; migration was tested with a synthetic 250-record legacy-format fixture.
- Physical microphone permissions/live speech recognition and exhaustive native date-picker behavior were not exercised.
- Map markers use synthetic illustrative coordinates; OpenStreetMap tiles are external and were intentionally aborted in browser tests. Tile delivery and physical-device behavior are unverified.
- Hindi/Marathi translations have not been reviewed by a native speaker; browser coverage used Chromium only.
- No auth or external infrastructure tier applies to this client-side demo SPA.
- `npm audit` reported 2 moderate production advisories and 8 total advisories including development dependencies; no dependency remediation was performed.
