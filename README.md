# BubbleWatch — market cycle research on DeepSpace

**Live app:** https://bubblewatch.app.space/home

BubbleWatch is a full-stack market-cycle research app. It detects bear-market episodes in real daily index data (NASDAQ Composite, S&P 500, Nikkei 225), aligns them by trading sessions from their peak, and measures severity, duration and rallies. It ranks historically similar episodes with a transparent price-only heuristic and shows source-linked Fed/BOJ events. Signed-in users can save private research configurations.

It is a research tool, not a trading platform: no forecasts, no advice.

**What you can do**
- Ask "does the current decline look like 2000, 2008 or 2022?" Pick a target episode, overlay up to 7 historical ones, and read the horizon-matched similarity ranking.
- Replay history without hindsight: set a cutoff date, and every number is recomputed from data up to that day only.
- Save, restore, rename and delete studies. Each user sees only their own studies, which the server enforces and the tests check with forged cross-account requests.

**Repository notes**
- The source of record and deploy pipeline is the DeepSpace cloud repo. This GitHub repository is a review copy of the same history.
- No price data is committed. `npm run fetch-data` downloads dated FRED snapshots (see *Data sources and licensing* below).

## Documents

| File | What it is |
|---|---|
| [`README.md`](README.md) | This page: what the app does, how to run it, methods, data and limits |
| [`SUBMISSION.md`](SUBMISSION.md) | Assessment submission summary |
| [`VERIFICATION.md`](VERIFICATION.md) | Every test, check and deploy with its exact command and result |
| [`CLAUDE.md`](CLAUDE.md) | Engineering rules for the AI coding agent that built this app |
| [`docs/requirements/`](docs/requirements/) | The original brief: [`PROPOSAL.md`](docs/requirements/PROPOSAL.md) (vision), [`SPEC.md`](docs/requirements/SPEC.md) (requirements), [`TASKS.md`](docs/requirements/TASKS.md) (checklist with evidence) |
| [`research/`](research/README.md) | Python statistical research on the same data: survival analysis of recovery times, walk-forward validation of the similarity score, event study of Fed/BOJ announcements ([notebook](research/research.ipynb)) |
| [`docs/ANALYTICS_PLAN.md`](docs/ANALYTICS_PLAN.md) | Plan for the next analytics features (in progress, issue #4) |
| [`docs/history/`](docs/history/) | Completed work, kept as a record: [`REVIEW-2026-11-29.md`](docs/history/REVIEW-2026-11-29.md) (security and code-quality review; all findings fixed or deferred) and [`INTEGRATIONS_AUDIT.md`](docs/history/INTEGRATIONS_AUDIT.md) (research before adding the AI integrations) |

## Quick start

Requires Node 22.15+ (or 24/26) and npm 11.6+ (`npx npm@11 install` works with npm 10).

```bash
cd app
npm install
npx deepspace auth login        # browser OAuth (GitHub/Google)
npx deepspace dev start         # local worker + Vite
npm run fetch-data              # REQUIRED once per clone: download FRED snapshots into data/ (the build does not)
npm run test:analytics          # analytics + API unit tests (npx vitest run = all)
npx tsc --noEmit                # typecheck
npm run build                   # production build
npx deepspace deploy            # deploy to https://bubblewatch.app.space
```

## Architecture

```
src/analytics/        pure, deterministic functions (no platform imports) + unit tests
  series.ts           FRED CSV parsing/validation, cutoff, calendar days
  episodes.ts         peak-to-recovery detection, severity, MDD, volatility
  rallies.ts          threshold rally detection + summary
  compare.ts          normalization/alignment, price similarity
src/data/
  catalog.ts          series metadata + FRED fetch adapter (cached in the worker isolate)
  events.json         curated, source-verified macro events (shared with research/; types in events.ts)
src/server/
  analysis.ts         zod request validation + analysis composition (unit tested)
  research-routes.ts  Hono routes: GET /api/series, GET /api/episodes, POST /api/analyze
src/schemas/research-schema.ts   private saved research collection (RecordRoom + RBAC)
src/pages/(app)/home.tsx         the single dashboard (public; saving needs sign-in)
src/components/research/         SVG chart, saved-research CRUD
worker.ts            scaffold worker; registers the research routes before the SPA fallback
```

All research numbers are computed on the worker; the browser only renders the JSON.

### DeepSpace integrations used

- **Scaffold/runtime:** `npm create deepspace` (Vite + React + Hono worker on Cloudflare Workers), deployed with `npx deepspace deploy`.
- **Auth:** DeepSpace native auth (`DeepSpaceAuthProvider`, `AuthOverlay` with GitHub/Google, `signOut` in the nav). No custom password handling.
- **Persistence:** a `research` collection in the app's RecordRoom Durable Object. Permissions: `member`/`admin` → `read/update/delete: 'own'`, `create: true`, `writableFields: ['name','config']`; `viewer` and `*` (signed-out) → nothing. Ownership is the envelope's server-set `createdBy`, enforced inside the Durable Object before records are sent over the WebSocket. Name length (≤80) is enforced server-side with `maxLength` (verified: an over-limit write is refused on the ack). The JSON `config` column has no server-side size/shape check — a known gap; restored configs are re-validated by `/api/analyze` before use.
- **AI research report (third-party integrations through the DeepSpace proxy):** `coinbase/crypto-price` (current BTC spot, only without a cutoff), `exa/search` (dated sources, window ends at the cutoff), `anthropic/chat-completion` (structured report, citations validated against retrieved sources). All three are `billing: 'user'`: the signed-in caller pays with their own DeepSpace credits, and the action refuses to run if any is not user-billed. Server action `aiResearchReport` (`src/actions/index.ts`), 5 reports per user per day, 10-minute cache. Runs only on an explicit click.
- Not used (intentionally): realtime collaboration, messaging, payments.

## Methodology (see [SPEC §4](docs/requirements/SPEC.md))

- **Episodes:** running peak of daily closes (latest of equal highs). Confirmed at the first close ≤ 80% of the peak; the peak is day 0. The peak is frozen until the first close ≥ peak (recovery), then scanning restarts. Low = lowest close (first tie). Open episodes have no recovery and their low is not a final bottom. If no episode is open, the latest running peak is offered as an *unconfirmed pullback*.
- **Severity (custom):** <10 normal, 10–20 correction, 20–30 bear, 30–50 severe, 50–70 crisis, ≥70 extreme. Current loss and peak-to-low loss are reported separately; MDD is running-peak max drawdown over peak..end.
- **Durations:** trading sessions (index difference) and calendar days (UTC), peak→low, peak→recovery, low→recovery. Volatility: sample std of daily log returns × √252.
- **Rallies:** threshold r ∈ {5,10,15,20}%: down mode tracks the low; close ≥ low·(1+r) enters up mode; close ≤ high·(1−r) confirms the rally and resets the low. A rally in progress at the end is *ongoing* (open episode) or *terminal* (recovered episode).
- **Comparison:** 100·close/peakClose aligned by session offset, windows 0/30/60/120/250/500 before/after. Out-of-range sessions are gaps; no forward fill; nothing after the cutoff.
- **Similarity:** H = min(target sessions since peak, post window), requires H ≥ 20 and candidate peak before the target peak with ≥ H sessions after it. On offsets 0..H only: d1 = mean |Δnormalized|/100, d2 = |Δ peak-to-low loss|, d3 = |Δ last normalized return|. D = 0.5·d1 + 0.3·d2 + 0.2·d3, score = 100·max(0, 1−D). Ineligible candidates are N/A, never 0. Not a probability.
- **Events:** shown when inside a displayed window; mapped to the first session on/after the event date (date-only approximation). Association only.

## Data sources and licensing

| Series | Source | Coverage (checked 2026-11-28) | License |
|---|---|---|---|
| NASDAQ Composite (NASDAQCOM) — default | Nasdaq, Inc. via FRED, https://fred.stlouisfed.org/series/NASDAQCOM | 1971-02-05 → 2026-11-27 daily close, 14,072 values (487 blank rows dropped) | FRED tag "Copyrighted: pre-approval required": without Nasdaq permission only non-commercial educational or personal use. Used for this non-commercial assessment demo by the applicant's decision; no download offered |
| S&P 500 (SP500) | S&P Dow Jones Indices via FRED, https://fred.stlouisfed.org/series/SP500 | 2016-11-28 → 2026-11-25 only (FRED keeps ~10 years), 2,513 values | Same "pre-approval required" tag and non-commercial allowance as NASDAQCOM |
| Nikkei 225 (NIKKEI225) | Nikkei Inc. via FRED, https://fred.stlouisfed.org/series/NIKKEI225 | 1949-05-16 → 2026-11-27 daily close, 19,248 values (982 blank rows dropped) | FRED tag "Copyrighted: citation required" — displayed with attribution |

- Data is a dated snapshot downloaded by `scripts/fetch-data.mjs` (FRED answers Cloudflare Workers with HTTP 520) and bundled into the worker only; **no price data is stored in Git** and no CSV is served publicly.

### Data snapshot and update strategy

- `npm run fetch-data` downloads the CSVs into `data/` (gitignored) and rewrites **`src/data/snapshot.json`** (committed): retrieval time, rows, first/last date and SHA-256 per series. The build and deploy **do not** download data, so analytics only change when the data is refreshed on purpose.
- `src/data/snapshot.test.ts` fails if `data/` differs from `snapshot.json`; the worker refuses to start without data, so a deploy from a clone that skipped `fetch-data` is not confirmed instead of going live with 502s.
- To refresh: `npm run fetch-data` → `npx vitest run` (golden values may change; review the diff) → commit `snapshot.json` → deploy. `npm run fetch-data -- --manifest-only` rebuilds the manifest from existing files without downloading.
- The UI shows each response's snapshot retrieval time; AI report caches are keyed by the data date, so a refresh never serves an old report.
- **Not available:** SOX (Philadelphia Semiconductor Index) is not on FRED and no licensed free daily source was found; scraping is out of scope. NASDAQ-100 and DJIA not added. Kenneth French data library (US market since 1926): its terms forbid reproduction without permission.
- **Licensing decision:** NASDAQCOM is shown under FRED's non-commercial educational/personal-use allowance. Any commercial use, or any doubt about this use, requires a Nasdaq license.
- **Events** (`src/data/events.json`): 12 Federal Reserve and Bank of Japan announcements, each checked against its official URL (title/date/decision text) on 2026-11-28.

## Limitations

- Three indices (NASDAQ Composite, S&P 500 last 10 years, Nikkei 225). SOX, China/Korea indices, macro overlays, event returns and AI summary are not implemented.
- Peak-to-recovery detection merges nested bear markets: NASDAQ's 2000-03-10 peak is one episode until 2015-04-23, so 2008 is inside it; the Nikkei 1989-12-29 peak runs until 2024-02-22, so 2000 and 2008 are inside it.
- As of 2026-11-27, NASDAQ has no confirmed 2026 bear market: the latest peak (2026-10-06) is 12.6% above the last close, shown as an unconfirmed pullback.
- Co-movement between markets is shown, not claimed as causation ("global markets follow the US" is a hypothesis, not something this app proves).
- Price index, not total return; FRED values can be revised; no vintage data.
- The similarity score is an uncalibrated heuristic.
- The worker fetches FRED on demand (cached 6 h per isolate); if FRED is unreachable the API returns 502 with a clear message.
