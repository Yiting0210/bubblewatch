# BubbleWatch — Execution Checklist
Time budget example: 3 hours; adapt to actual remaining deadline. Estimates are caps, not promises. Read SPEC.md and CLAUDE.md first. Mark completed only with evidence; record skipped/blocked tasks and reason.

App root: `app/` (scaffold could not go in the repo root because it holds .zip/.docx files). Live URL: https://bubblewatch.app.space

## Checkpoint 0 — Platform and deployment (0–20 min)
- [x] Read DeepSpace skill/docs and one or two examples. Record actual relevant APIs and example links. — skill https://github.com/deepdotspace/deepspace-skill; docs read: get-started/installation, project-structure, guides/authentication, guides/data-storage, concepts/permissions, guides/testing, agents/start (public-board example), agents/client-records-app-staff-login-small-business (own/writableFields example). APIs used: `DeepSpaceAuthProvider`, `AuthOverlay`, `signOut`, `useAuth`, `useQuery`, `useMutations().createConfirmed/putConfirmed/removeConfirmed`, `CollectionSchema` with `'own'` RBAC + `writableFields` + `maxLength` (verified in installed `node_modules/deepspace/dist/schema.d.ts`, SDK 0.44.2), Hono routes in `worker.ts`.
- [x] Inspect git/environment; scaffold using official CLI while preserving spec files. — `npx npm@11.6.2 create deepspace@latest app` (Node 22.23, npm 10.9.8 → npm 11 via npx as the skill requires).
- [x] Run minimal app locally and deploy. Record verified URL and deployment command; ask applicant for interactive login if required. — applicant completed `npx deepspace auth login`; `npx deepspace app init` registered app_01M8JK5VYYWZYWMXYRNJ4PFFZ0; `npx deepspace deploy --json` → serving/dataPlane confirmed at https://bubblewatch.app.space. Source authority: DeepSpace cloud repo (applicant's choice).
**Gate:** passed.

## Checkpoint 1 — Real data and analytics (20–65 min)
- [x] Select authorized equity series with multiple historical episodes. — Nikkei 225 (FRED NIKKEI225, "Copyrighted: citation required"). NASDAQCOM/SP500/DJIA/NASDAQ100 rejected: FRED tags them "pre-approval required". Documented in app/README.md.
- [x] Implement data adapter, sorting, validation, metadata and cutoff. — `app/src/analytics/series.ts`, `app/src/data/catalog.ts`; build-time snapshot `app/scripts/fetch-data.mjs` (gitignored data/) because FRED returns HTTP 520 to Cloudflare Workers.
- [x] Implement pure episode/severity/rally/normalization functions and tests from SPEC. — `app/src/analytics/*.ts`; `npm run test:analytics` → 27 passed (incl. SPEC fixture 100,90,80,60,72,64,50,100, exact 20% boundary, equal peaks, open cycle, no bear, missing/invalid, zero rallies, cutoff, recovery).
- [x] Implement price similarity with equal horizon and eligibility checks; test no future leakage. — `compare.ts`; tests: identical paths = 100, H<20 → N/A, candidate mutation beyond H leaves score unchanged.
- [x] Curate a small verified macro event set with direct source URLs. — 12 Fed/BOJ events in `app/src/data/events.ts`, each URL fetched and text checked.
**Gate:** passed — real data gives 12 episodes (1949–2026), 1 open (peak 2026-06-25).

## Checkpoint 2 — Full-stack public dashboard (65–110 min)
- [x] Implement documented server handlers and input validation; verify API responses. — `GET /api/series`, `GET /api/episodes`, `POST /api/analyze` (zod, bounded windows/thresholds/episodes, strict keys); live curl results in app/VERIFICATION.md #6–#11.
- [x] Implement single responsive dashboard, controls, chart, KPI cards, rally table, macro timeline, similarity breakdown and data/source limitations. — `app/src/pages/(app)/home.tsx`.
- [x] Wire real requests; loading/error/empty states; verify cutoff and threshold changes. — VERIFICATION #9, #10, #12.
- [x] Run typecheck/build/tests, deploy and open live URL. — tsc pass, vitest 30 passed, build pass, deployed; checked in browser.
**Gate:** passed — visitor completes the workflow without registering (E2E guest test passes on live URL).

## Checkpoint 3 — Native accounts and research CRUD (110–145 min)
- [x] Verify native auth and storage docs; integrate supported sign-in/signup and logout. — AuthOverlay (GitHub/Google), scaffold nav `signOut()`.
- [x] Implement private save/list/load/rename/delete with server-derived identity. — `research` collection, owner = server-set `createdBy`, `'own'` RBAC for member and admin, closed for viewer/anonymous.
- [x] Test persistence after refresh and two-account isolation, including direct API requests. — `app/tests/research.spec.ts` against live URL: 2 passed; forged `core.put`/`core.delete` from B → `UPDATE DENIED` / `DELETE DENIED`; no A data in B's frames.
- [x] Redeploy and verify guest access remains functional. — guest E2E test passes on live URL after sign-out.
**Gate:** passed (agent-verified with DeepSpace test accounts; applicant manual check pending).

## Optional only if all mandatory gates pass early
- [x] Another equity index — NASDAQ Composite (default) and S&P 500 (last 10 years) added from FRED under the non-commercial educational allowance (applicant decision, 2026-11-28); SOX unavailable (not on FRED). Macro overlays not done.
- [ ] Event return analysis — not done.
- [x] Current 2026 comparison — available because the dataset runs to 2026-11-27 (open episode from the 2026-06-25 peak).
- [ ] AI summary — not done (out of time; not needed for core).

## Final checkpoint — reserve last 30 minutes
- [x] Run test/build/typecheck commands and record results — app/VERIFICATION.md.
- [x] Verify live URL; exercise index/episode selection, window, rally threshold, chart/metrics, event links and similarity — agent check in in-app browser + E2E.
- [ ] If auth enabled, applicant manually verifies login/logout, persistence and isolation — **pending (applicant)**.
- [x] Review Git diff/status and secrets; confirm no restricted data distributed — price data gitignored; no secrets in repo; test-account passwords only in `~/.deepspace/test-accounts.json`.
- [x] README: quick start, architecture, methods, data coverage, source/license notes, limits, deployment — app/README.md.
- [x] SUBMISSION.md draft — app/SUBMISSION.md (applicant section left blank).
- [ ] Applicant submits via portal. — applicant only.

## Evidence log (append as work proceeds)
| Task | Actual command / verification | Outcome / blocker |
|---|---|---|
| Login | `npx deepspace auth login` (applicant, browser OAuth) | two timeouts, then success |
| Scaffold | `npx npm@11.6.2 create deepspace@latest app` | template OK; first install killed by agent timeout, completed with `npx npm@11.6.2 install`; corrupted `cloudflare` pkg reinstalled |
| Data licensing | FRED series tags checked | NIKKEI225 citation required (used); NASDAQCOM/SP500/DJIA/NASDAQ100 pre-approval required (not used) |
| Runtime FRED fetch | deployed `/api/episodes` | 502 — FRED answered Workers with HTTP 520 → replaced with build-time snapshot |
| Unit tests | `npx vitest run` | 30/30 pass |
| Deploy | `npx deepspace deploy --json` | serving+dataPlane confirmed |
| Live API | curl /api/series, /api/episodes, /api/analyze + 7 invalid requests | expected 200/400/404 |
| Save bug | live E2E | JSON column `maxLength` refused every save → removed |
| Live E2E | Playwright `research.spec.ts` with BW_BASE_URL | 2/2 pass incl. forged write denial |
| `deepspace test run` | CLI test runner | fails on this machine (missing node_modules/npm/bin/npx-cli.js); ran Playwright directly |
