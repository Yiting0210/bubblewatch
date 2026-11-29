# BubbleWatch — market cycle research on DeepSpace

BubbleWatch detects drawdown episodes in a real daily equity index, aligns them by trading sessions from their peak, measures severity, duration and rallies, ranks historically similar episodes with a transparent price-only heuristic, and shows source-linked macro events. Signed-in users can save private research configurations.

It is a research tool, not a trading platform: no forecasts, no advice.

Project documents (vision, spec, tasks) live one level up: `../PROPOSAL.md`, `../SPEC.md`, `../TASKS.md`, `../CLAUDE.md`. **App root is this `app/` directory.**

## Quick start

Requires Node 22.15+ (or 24/26) and npm 11.6+ (`npx npm@11 install` works with npm 10).

```bash
cd app
npm install
npx deepspace auth login        # browser OAuth (GitHub/Google)
npx deepspace dev start         # local worker + Vite
npx vitest run --config vitest.analytics.config.ts   # analytics + API unit tests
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
  events.ts           curated, source-verified macro events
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
- Not used (intentionally): realtime collaboration, messaging, payments, AI.

## Methodology (see ../SPEC.md §4)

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
| Nikkei 225 (NIKKEI225) | Nikkei Inc. via FRED, https://fred.stlouisfed.org/series/NIKKEI225 | 1949-05-16 → 2026-11-27 daily close, 19,248 values (982 blank rows dropped) | FRED tag "Copyrighted: citation required" — displayed with attribution |

- Data is fetched at runtime from `https://fred.stlouisfed.org/graph/fredgraph.csv?id=NIKKEI225`; **no price data is stored in Git**.
- **Rejected:** NASDAQ Composite, NASDAQ-100, S&P 500 and DJIA on FRED are tagged "Copyrighted: pre-approval required", so they are not used. The US indices in the proposal are therefore *not available* in this build.
- **Events** (`src/data/events.ts`): 12 Federal Reserve and Bank of Japan announcements, each checked against its official URL (title/date/decision text) on 2026-11-28.

## Limitations

- One index only (Nikkei 225). China/Korea/US indices, macro overlays, event returns and AI summary are not implemented.
- Peak-to-recovery detection merges nested bear markets: the Nikkei 1989-12-29 peak is one episode until its 2024-02-22 recovery, so 2000 and 2008 are inside it rather than separate episodes.
- Price index, not total return; FRED values can be revised; no vintage data.
- The similarity score is an uncalibrated heuristic.
- The worker fetches FRED on demand (cached 6 h per isolate); if FRED is unreachable the API returns 502 with a clear message.
