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

## Bugs found during verification

- FRED returns HTTP 520 to requests from the deployed Cloudflare Worker (logged: `series load failed NIKKEI225 Error: Source returned HTTP 520`), although the same URL works locally. Fix: dated build-time snapshot (`scripts/fetch-data.mjs`, gitignored `data/`) bundled into the worker only.
- First `npm install` was killed by a tool timeout and left `node_modules/cloudflare` incomplete (build error `Cannot find module './top/top.js'`); fixed by reinstalling that package.

## Applicant verification (to be completed by the applicant — not filled by the agent)

- [ ] Opened the live URL in a clean browser and completed a comparison
- [ ] Signed in with my own account, saved / refreshed / restored / renamed / deleted a study, signed out
- [ ] Checked a second account cannot see the first account's study
- [ ] Reviewed the code and can explain the episode, rally and similarity rules
- Notes:
