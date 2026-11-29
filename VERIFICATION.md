# Verification log

All entries below were actually run by the coding agent (Claude Code) on 2026-11-28/29 local time (UTC-8 machine clock; deploy logs in UTC). Nothing here is a presumed result.

## Agent-run checks

| # | Check | Command / method | Result |
|---|---|---|---|
| 1 | Typecheck | `npx tsc --noEmit` | pass (no output) |
| 2 | Unit tests (all) | `npx vitest run` | 4 files, 30 tests passed (analytics 22, API 5, scaffold prerender 3) |
| 3 | Analytics/API unit tests | `npm run test:analytics` | 2 files, 27 tests passed |
| 4 | Production build | `npm run build` | pass; price CSV appears only in the worker bundle `dist/bubblewatch/index.js`, not in client assets |
| 5 | Deploy | `npx deepspace deploy --json` | `serving: confirmed`, `dataPlane: confirmed`, https://bubblewatch.app.space |
| 6 | Live `/api/series` | `curl` | 200, NIKKEI225 metadata |
| 7 | Live `/api/episodes?seriesId=NIKKEI225` | `curl` | 200; 19,248 observations 1949-05-16 → 2026-11-27, 982 blank source rows dropped, 0 invalid; 12 episodes (11 recovered, 1 open: peak 2026-06-25) |
| 8 | Live `/api/analyze` (target 2026-06-25, compare 2024-07-11 & 1989-12-29) | `curl` | 200; open episode current drawdown 18.87% at 2026-11-27, peak-to-low 22.01% (low 2026-11-20), 103 sessions observed; target line ends 2026-11-27 (no future points); 4 events in windows; similarity H=103 |
| 9 | Threshold changes results (live) | `curl` 1989-12-29 target, r=0.1 vs 0.2 | 53 vs 16 confirmed rallies |
| 10 | Cutoff replay (live) | `/api/episodes?cutoff=2008-12-31` | last date 2008-12-30; 1989-12-29 episode reported **open** with low 2008-10-27 (no look-ahead to the 2009 low/2024 recovery) |
| 11 | Validation (live) | `curl` bad window / unknown episode / unknown series / non-JSON / extra `ownerId` key / bad cutoff / unknown route | 400 / 404 / 404 / 400 / 400 / 400 / 404 JSON errors |
| 12 | Live UI (browser) | in-app browser on /home | KPIs, chart, episode table, similarity, rallies, events with source links, methods/limitations render; no console errors; changing target to 1989-12-29 and threshold to 20% updates KPIs (16 confirmed rallies) and rally table (17 rows incl. terminal) — matches API |
| 13 | Event source URLs | `curl` + `pdftotext` of each official page/PDF | all 12 return 200 and state the recorded decision/date |
| 14 | E2E against the **deployed** app (2 DeepSpace test accounts) | `BW_BASE_URL=https://bubblewatch.app.space DEEPSPACE_TEST_BROWSER_EXECUTABLE_PATH=<chrome.exe> npx playwright test -c tests/playwright.config.ts research` | **2 passed** (guest dashboard; private research flow) |
| 15 | Private research CRUD (in #14) | A saves → visible; page reload → still there; rename → new name shown; delete → gone after reload | pass |
| 16 | Read isolation (in #14) | every WebSocket frame B's browser received was scanned for A's recordId/name | none found |
| 17 | Direct-request write isolation (in #14) | from B's browser, raw WebSocket with B's own session: `core.put` and `core.delete` on A's recordId (fresh requestIds) | server acks `UPDATE DENIED: role=member, collection=research` and `DELETE DENIED: role=member, collection=research`; A's record unchanged after reload |
| 18 | Logout + guest access (in #14) | Account menu → Sign out → /home | sign-in prompt shown in Saved research; KPIs still render |
| 19 | Server-side field validation | observed during debugging: a write violating column `maxLength` is refused on the ack (`Field 'config' must be text of at most 4000 characters`) | confirms schema checks run server-side |

## Bugs found during verification

- FRED returns HTTP 520 to requests from the deployed Cloudflare Worker (logged: `series load failed NIKKEI225 Error: Source returned HTTP 520`), although the same URL works locally. Fix: dated build-time snapshot (`scripts/fetch-data.mjs`, gitignored `data/`) bundled into the worker only.
- Saving failed on the live app: `maxLength` on the JSON `config` column is checked against the raw value, which is an object, so every save was refused. Fixed by removing `maxLength` from that column (name keeps its 80-char limit).
- An early version of the isolation test reused B's `requestId` in the forged delete and got `success:true`. That was the room's de-duplicated ack of B's own earlier delete, not a cross-account delete (A's record survived). With fresh requestIds the server answers `DELETE DENIED`.
- `npx deepspace test run` fails on this Windows machine (it looks for `node_modules/npm/bin/npx-cli.js`); Playwright was run directly instead with the scaffold config and the system Chrome.
- First `npm install` was killed by a tool timeout and left `node_modules/cloudflare` incomplete (build error `Cannot find module './top/top.js'`); fixed by reinstalling that package.

## Applicant verification (to be completed by the applicant — not filled by the agent)

- [ ] Opened the live URL in a clean browser and completed a comparison
- [ ] Signed in with my own account, saved / refreshed / restored / renamed / deleted a study, signed out
- [ ] Checked a second account cannot see the first account's study
- [ ] Reviewed the code and can explain the episode, rally and similarity rules
- Notes:

## Update: US indices added (applicant decision)

| # | Check | Command / method | Result |
|---|---|---|---|
| 20 | Licensing re-check | FRED legal page | "pre-approval required" series may be used without the owner's permission only for non-commercial educational or personal use; applicant chose to show NASDAQCOM and SP500 on that basis. SOX: not on FRED (FRED search). Kenneth French library: reproduction forbidden without permission. |
| 21 | Live `/api/series` | `curl` | NASDAQCOM, SP500, NIKKEI225 |
| 22 | Live `/api/episodes` per index | `curl` | NASDAQCOM 1971-02-05→2026-11-27, 13 episodes (incl. 2000-03-10 −77.9%, recovered 2015-04-23), latest pullback from 2026-10-06 at −12.6%; SP500 2016-11-28→2026-11-25, 2 episodes (2020, 2022), pullback −8.1%; NIKKEI225 unchanged (12) |
| 23 | Live `/api/analyze` NASDAQ pullback vs 2000 & 2021 | `curl` | 200; 13 eligible similarity candidates; Fed events 2001-01-03 and 2022-03-16 mapped |
| 24 | Unit tests / E2E on live URL | `npx vitest run`; Playwright `research` with BW_BASE_URL | 30 passed; 2 passed (guest default now NASDAQ from 1971-02-05) |

## Update: UI polish (presentation only)

Files changed: `index.html`, `src/styles.css`, `src/themes.css`, `src/themes.ts`, `src/components/Navigation.tsx`, `src/pages/(app)/home.tsx`, `src/components/research/{NormalizedChart,SavedResearch}.tsx`, new `src/components/research/{ui,panels,ComparePicker}.tsx`, `tests/research.spec.ts` (KPI label "Max loss"). No changes under `src/server`, `src/analytics`, `src/data`, `src/schemas`, `worker.ts`.

| # | Check | Command / method | Result |
|---|---|---|---|
| 25 | Typecheck / lint / unit tests / build | `npx tsc --noEmit`; `npx eslint .`; `npx vitest run`; `npm run build` | pass; 0 lint errors; 30 passed |
| 26 | Analytics unchanged | 4 `/api/analyze` + 3 `/api/episodes` responses saved from the live app before the change, re-fetched after deploy, compared byte-for-byte (excluding `retrievedAt`) | 7/7 identical |
| 27 | Live E2E | Playwright `research` with BW_BASE_URL | 2 passed (guest, save/reload/rename/delete, forged write denial, logout) |
| 28 | Layout | local preview at 1440px and 440px | 1440: chart 947px / similarity 415px (≈70/30), no page overflow; 440: panels stack, no page overflow |
| 29 | Comparison picker (live) | open picker, search "2000", select | only 2000-03-10 listed; chip, chart legend and ranking toggle update |
| 30 | Chart keyboard (live) | focus chart, ArrowRight | tooltip shows session, dates, closes, % vs peak for every line |

Unresolved: none blocking. Wide tables (episode metrics, rallies) scroll inside their panel on narrow screens by design.

Open item: the UI polish brief was truncated inside section 7 (chart improvements); all visible requirements are done, any remaining items await the applicant.

## Update: self-audit fixes 1–10

| # | Fix | Verification |
|---|---|---|
| 31 | Saved studies pin `cutoff` to the data date (`home.tsx` `saveConfig`) so a "latest pullback" target still exists after a data refresh | typecheck; live E2E save/restore flow passes |
| 32 | Removed invalid ARIA roles (`listbox` without options, live-region tooltip) | lint, live E2E |
| 33 | `/api/analyze` reads the body as a stream capped at 10,000 bytes; per-isolate result cache (200 entries) for analyze and episodes | `src/server/research-routes.test.ts` (chunked oversized body → 413, unknown key → 400, identical requests → identical body); live: 12 KB chunked body → 413 |
| 34 | Single series list: catalog uses `import.meta.glob` for snapshots; `scripts/fetch-data.mjs` reads ids from `catalog.ts` | fetch script finds NASDAQCOM, SP500, NIKKEI225; build passes; CSV only in `dist/bubblewatch/index.js` |
| 35 | Deleted dead `pct`, `csvUrl`, `vitest.analytics.config.ts`, `/settings` and `/api-status` pages (+ their scaffold tests) | `npx vitest run` 33 passed; tsc; eslint |
| 36 | Analytics unchanged after deploy | 7 saved live responses re-fetched: identical except the intentionally removed `csvUrl` field |
| 37 | Live E2E after deploy | 2 passed |

## Update: AI research report (Coinbase + Exa + Anthropic, user-billed)

Paid calls approved by the applicant on 2026-11-28 (budget: under $0.15 total).

| # | Check | Method | Result |
|---|---|---|---|
| 38 | Billing config | `src/integrations.ts`; unit test `ai-research.test.ts` | coinbase/exa/anthropic = `'user'`; action refuses (`billing_misconfigured`) otherwise — the scaffold `tools.integration` would otherwise default unlisted integrations to developer billing |
| 39 | Auth gate (live) | `curl` POST `/api/actions/aiResearchReport` without / with fake token | 401 / 401 |
| 40 | Coinbase response shape (paid, CLI, owner account) | `integrations invoke coinbase/crypto-price {"symbol":"BTC"} --yes` | `{"amount":"59282.885","base":"BTC","currency":"USD"}`; `parseBtcUsd` reads `amount` |
| 41 | Anthropic response shape (paid, CLI) | `integrations invoke anthropic/chat-completion` (claude-haiku-5-5, 20 tokens) | `content[].text`; `costUsd` 0.0000074 |
| 42 | Insufficient credits (live, test account) | `tests/ai-credits.spec.ts` | alert "Your DeepSpace credits are not enough for this report…" with dashboard link; 1 passed |
| 43 | Existing features unchanged | saved `/api/analyze` responses; live E2E | 4/4 identical; 2 passed; 41 unit tests pass |
| 44 | Full report, latest data + historical cutoff (paid, applicant account) | Approved by applicant ("批准", 2026-11-28); applicant signed in on the live site; reports generated from the deployed app | **Real, passed** — see "Real end-to-end AI runs" below |

### AI research: what is real vs mocked (2026-11-28)

No paid call was made after the applicant's instruction. Owner usage before and after all tests below: 2 calls total (the approved CLI calls in #40–#41), 499.82 of 500 free-tier credits remaining (`npx deepspace app usage --json`).

| Evidence | Kind | What it proves |
|---|---|---|
| #39 401 without/with fake token (live) | **Real** | Paid flow unreachable without sign-in |
| #40 Coinbase response `{amount, base, currency}` | **Real** (paid CLI call) | Live endpoint works; parser matches the real shape |
| #41 Anthropic response `content[].text` | **Real** (paid CLI call) | Live endpoint works; parser matches the real shape |
| #42 Insufficient credits (live, test account) — re-run 2026-11-28 | **Real** | Live server → DeepSpace proxy refusal → user-facing message + dashboard link |
| `src/actions/ai-research-action.test.ts` (8 tests) | **Mocked** integration boundary (`tools.integration`, record store); real action, analytics, data | Call order; cutoff skips Coinbase and bounds Exa dates; undated/post-cutoff sources dropped; invalid citations removed; insufficient credits stops the flow; Exa failure degrades; bad AI JSON refused; cache avoids paid calls; daily cap; invalid params |
| `tests/ai-credits.spec.ts` "renders a report from a mocked action response" (live site) | **Mocked** action response in the browser | Report, citations, skipped-BTC note and dropped-citation note render |
| `src/server/ai-research.test.ts` (7 tests) | Pure functions | Billing guard, evidence filter, citation validation, parsers |

~~Unverified: a real `exa/search` call and a real full report.~~ Both were later verified with the applicant's approval — see below.

### Real end-to-end AI runs (2026-11-29 UTC, applicant account, free-tier credits)

| # | Run | Result |
|---|---|---|
| 45 | `exa/search` via CLI with the app's exact body (NASDAQ 2026-10-06 window 2026-04-09 → 2026-11-27, `contents.highlights`) | 10 results, all dated inside the window, each with a highlight; provider `costUsd` 0.007 |
| 46 | First real report (latest data) | **Failed, correctly handled**: Anthropic returned "The entire completion budget (max_tokens: 1200) was consumed by reasoning tokens before any visible output was produced." UI showed the error + Retry, no fabricated report. Fix: `max_tokens` 4000 (deployed) |
| 47 | Real report, latest data (NASDAQ pullback from 2026-10-06, no cutoff) | Passed. Coinbase BTC `current` $59,356.48 labelled "not historical"; 8 Exa sources, all citations within [1–8]; numbers match the deterministic analysis (−18.05% low on 2026-11-20, −12.57% at 2026-11-27, 33 sessions to low; comparisons −36.4%/570 and −24.32%/131 sessions). HTML entity in a title (`S&amp;P`) seen in #45 now decoded |
| 48 | Real report, historical cutoff 2022-10-31 (NASDAQ peak 2021-11-19) | Passed. Coinbase **not called** (`skipped`, reason shown); window 2021-05-23 → 2022-10-31; all 8 sources dated 2021-11-17…2021-11-19 (Reuters, Federal Reserve, WSJ, …); report uses only cutoff data (−35.72% low 2022-10-14, −31.57% at cutoff, open) |
| 49 | Total spend (`npx deepspace app usage --json`) | US$0.0687 (6.91 credits; 493.09 of 500 left): exa 6 calls $0.0546, anthropic 6 $0.0076, coinbase 5 $0.0065. Includes the 2 CLI checks, the failed run, the 2 reports above, and 2 further runs that the agent did not start (probably clicks in the signed-in browser pane, e.g. Retry) |

Findings from real runs: duplicate verified events in the model input (fixed: deduplicated by id, unit test, deployed, not re-run with a paid call); evidence clustered on the peak date ([issue #3](https://github.com/Yiting0210/bubblewatch/issues/3)) — fixed, see #50.

| # | Run | Result |
|---|---|---|
| 50 | Fix #3: query text without a date; window starts 30 days before the peak. Two real `exa/search` calls with the app's new body (approved, ~US$0.018) | A (NASDAQ 2026-10-06, latest): before = all sources dated 2026-10-05/06; after = 10 sources dated 2026-11-06 → 2026-11-25 (6 distinct dates) covering the decline (CNBC, AP, NPR, Reuters). B (NASDAQ 2021-11-19, cutoff 2022-10-31): before = all 2021-11-17/19; after = 10 sources 2022-01-05 → 2022-09-30 (8 distinct dates), all before the cutoff. Unit tests: no date in query text; window = peak−30d → cutoff. Full report not re-run (only the Exa request changed). Running total spend: US$0.0869, 491.27 credits left. |

## Update: P0 security fix (PR #7, merged 20d880b, deployed 2026-11-29)

| # | Check | Method | Result |
|---|---|---|---|
| 51 | Regression tests | `src/server/p0-surface.test.ts` (11 tests); swapped in the old route files | 11 pass on the fix; **9 fail on the old code** |
| 52 | Unit suite / typecheck / lint / build | `npx vitest run`; `tsc`; `eslint`; `npm run build` | 64 passed; clean |
| 53 | Integration proxy closed (live) | `curl` POST `/api/integrations/openai/chat-completion` (no auth), `fal/list-models` (fake bearer), `anthropic/chat-completion` (listed, not browser) | 404 "Integration not enabled for this app" ×3 — previously proxied on the owner's token for any signed-in user |
| 54 | Unused routes closed (live) | `curl` `/api/files/x`, `/ws/canvas|presence|yjs|jobs|cron/x`, `/ws/other-room` (plain and WebSocket upgrade) | 404 for all; `/ws/app:<APP_ID>` upgrade → 101 |
| 55 | AI action still gated (live) | POST `/api/actions/aiResearchReport` without token | 401 |
| 56 | Analytics unchanged (live) | 7 saved responses vs baseline (excluding `csvUrl`, `retrievedAt`) | 7/7 identical |
| 57 | Live E2E | Playwright `research` + `ai-credits` with BW_BASE_URL | 4 passed |

## Update: P1 #4–#6 AI quota fix (PR #8, merged a59b739, deployed 2026-11-29)

| # | Check | Method | Result |
|---|---|---|---|
| 58 | Mocked regression tests | `src/actions/ai-research-action.test.ts` (5 new); old code swapped in | 13 pass on the fix; the #4, #5, #6 tests **fail on the old code** |
| 59 | Suite / typecheck / lint / build | `npx vitest run`; `tsc`; `eslint`; `npm run build` | 69 passed; clean |
| 60 | Local runtime, real RecordRoom (test account, no credits) | 7 concurrent `aiResearchReport` calls, then 1 more | 5 × `insufficient_credits` (slot reserved, then released) + 2 × `daily_limit`; next call reserved again |
| 61 | **Production** runtime, same check | same, against https://bubblewatch.app.space | 5 × `insufficient_credits` + 2 × `daily_limit`; next call reserved again → `uniqueOn` active on the existing production `aiUsage` table; release works |
| 62 | Gates still closed (live) | `curl` action without token; proxy `openai/chat-completion` | 401; 404 |
| 63 | Analytics unchanged (live) | 7 saved responses vs baseline | 7/7 identical |
| 64 | Live E2E | Playwright `research` + `ai-credits` | 4 passed |
| 65 | No owner charges | `npx deepspace app usage --json` | integration spend unchanged at US$0.0869; credits 491.27 → 491.25 (≈US$0.0002, not integration spend — platform usage) |

## Update: review #7–#12, #14 (PR #11, merged 28bbc4c, deployed 2026-11-29)

| # | Check | Method | Result |
|---|---|---|---|
| 66 | Suite / typecheck / build on merged master | `npx vitest run`; `tsc`; `npm run build` | 76 passed (incl. snapshot ×3, evidence integrity ×3, overlap rule); build no longer downloads data |
| 67 | Snapshot guard | appended 1 byte to `data/SP500.csv` | snapshot test fails ("differs from snapshot.json"); restored → passes |
| 68 | Deploy with data check | `npx deepspace deploy` | `serving: confirmed` (worker start check passed) |
| 69 | Analytics vs baseline (live) | 7 saved responses, `similarity` excluded | 7/7 identical |
| 70 | Similarity change (live) | same responses + S&P 2022 target | only S&P 500 2022 lost 2020-02-19 ("Candidate window (500 sessions) overlaps the target episode"); all remaining scores unchanged |
| 71 | UI (live) | in-app browser | new "full episode" / "selected window" titles; "Low discrimination: only 37 sessions are compared (scores 87.7–97.3)"; no console errors |
| 72 | Live E2E | Playwright `research` + `ai-credits` | 4 passed |

Deferred: #13 (`home.tsx` state refactor) — issue opened.
