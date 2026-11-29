# BubbleWatch analytics v2 — incremental plan

Status: **plan only** (2026-11-29). No code, deployment or paid API change is part of this document.

## 0. Review of the current implementation

| Area | Today | Gap against the request |
|---|---|---|
| Cycle detection | `detectEpisodes` — peak→recovery, 20% confirmation (`src/analytics/episodes.ts`) | Nested cycles merged (NASDAQ 2000–2015 contains 2008; Nikkei 1989–2024 contains 2000 and 2008) |
| Comparison | `alignEpisode` — peak alignment only (`compare.ts`) | No equal-drawdown alignment, no current-position marker, no forward outcomes |
| Drawdown metrics | peak→low loss, MDD, sessions/calendar days to low/recovery, volatility | No milestone times (10/20/30/50%), no worst rolling returns, no velocity |
| Rallies | `detectRallies` — confirmed/ongoing/terminal, amplitude, duration (`rallies.ts`) | Not drawn on the chart; no preceding/subsequent decline; no "new low follows" |
| Similarity | `priceSimilarity` — horizon-matched, price only | Fine; must stay separate from any macro similarity |
| Macro | 12 curated events; no series | No rates/VIX/liquidity/cross-asset data |
| Integrity | cutoff applied before all calculations; 53 tests incl. look-ahead and fixtures | Need golden tests on real data and per-metric docs for every new metric |

Architecture stays: pure functions in `src/analytics/` → composed in `src/server/analysis.ts` → JSON from `/api/analyze` → rendered by the dashboard. **All API changes are additive** (new optional request fields with defaults, new response fields), so existing clients and saved studies keep working.

## 1. Principles (apply to every phase)

1. **As-of first.** Every function receives observations already cut at `cutoff`. Any value that needs data after the cutoff is `null` ("not yet observable"), never estimated.
2. **Outcomes, not forecasts.** Forward-return tables show what happened after *historical* analogues. Label: "Historical outcomes of N past episodes — not a forecast." Show N and the full spread (min/median/max), never a single "expected" number.
3. **No fabricated observations.** Missing dates stay missing; macro series keep their own frequency and are never forward-filled across a gap longer than their publication interval.
4. **One definition per metric**, written in `docs/METRICS.md` (new) with formula, units, edge cases and the test that covers it.
5. **Regression tests**: a synthetic fixture test for every new function, plus golden tests that pin key outputs on the real snapshot (e.g. NASDAQ 2000-03-10 time-to-50%) so refactors cannot silently change results.

## 2. Phases

Each phase is independently shippable, tested and deployed; later phases do not block earlier ones.

### Phase 1 — Drawdown and rally analytics (highest value, lowest risk) · ~1 day

New pure functions in `src/analytics/drawdown.ts`:

| Metric | Definition |
|---|---|
| Time to x% (x ∈ 10, 20, 30, 50) | First session k ≥ peak with `close_k ≤ (1−x)·peakClose`; report sessions and calendar days from peak; `null` if not reached by episode end / cutoff |
| Worst rolling n-session return (n ∈ 5, 10, 20) | `min over k of close_{k+n}/close_k − 1` with k, k+n inside [peak, end]; report value and start/end dates; `null` if the window is shorter than n |
| Drawdown velocity per band | For consecutive milestones a→b (0→10, 10→20, 20→30, 30→50): `(b−a) percentage points / sessions between them` (pp per session) |
| Drawdown acceleration | `velocity(band i+1) / velocity(band i)`; >1 = the decline sped up. Band-based on purpose: a second derivative of daily prices is too noisy to be meaningful |

Rally enrichment (extend `Rally`, computed from existing `detectRallies` output, no algorithm change):

| Field | Definition |
|---|---|
| precedingDecline | `rally.low / previous high − 1`, previous high = episode peak or the prior rally's high |
| subsequentDecline | `next low / rally.high − 1`, next low = the low that follows before the next rally or episode end; `null` for ongoing/terminal |
| newLowFollows | next low < this rally's low (`null` if not yet observable) |

UI: one "Drawdown profile" table comparing target vs selected episodes; rally table gains the three columns; rally segments drawn on the chart (shaded low→high band per rally, colour by status).

Tests: fixture with known milestones (e.g. 100→90→79→69→49), rolling windows at the episode edges, a rally followed by a lower low, cutoff mid-rally (status ongoing, `subsequentDecline` null).

### Phase 2 — Analogue outcomes and equal-drawdown alignment · ~1 day

Request: `alignment: 'peak' | 'drawdown'` (default `'peak'`).

- **Peak alignment** (existing): x = sessions since peak. Anchor for outcomes = the target's current offset k (sessions observed since peak).
- **Equal-drawdown alignment** (new): reference level d* = target's peak-to-low loss **so far** (as-of cutoff). Each episode's x = 0 at its **first** close with loss ≥ d*. Episodes that never reached d* are listed as "never fell this far" (that is itself an outcome) and excluded from the chart alignment.
- **Current position marker**: the target's last observed point (date, close, loss) drawn as a labelled dot.
- **Forward outcomes** for each historical analogue from its anchor: `close_{a+h}/close_a − 1` for h ∈ 5, 10, 20, 30, 60, 120 sessions; **subsequent max drawdown** = `min over a..a+h of close/close_a − 1` (worst further fall from the anchor) and whether a new episode low was made. `null` when a+h is beyond the candidate's data or beyond the cutoff (replay).
- Summary row per horizon: n, min, median, max, share positive — with the "not a forecast" label and a warning when n < 5.
- Eligibility: candidate peak before target peak (as today), candidate anchor + h ≤ cutoff index.

Tests: anchor selection for both alignments, look-ahead (mutating data after the cutoff never changes any outcome), "never reached d*" path, horizon beyond data → null.

### Phase 3 — Nested local bull/bear cycles · ~1–1.5 days

Keep `detectEpisodes` unchanged ("major cycles"). Add `detectLocalCycles(obs, { bear: 0.20, bull: 0.20 })` in `src/analytics/cycles.ts`:

- A zigzag state machine over closes. In a bull leg, track the high H; when `close ≤ H·(1−bear)` a bear leg is **confirmed** with its peak at H (retroactively). In a bear leg, track the low L; when `close ≥ L·(1+bull)` a bull leg is confirmed with its trough at L.
- Output: alternating legs with start/end dates, amplitude, duration, and `confirmed | unconfirmed` for the final leg (as-of the cutoff — the last turning point is never "final").
- Each local bear leg becomes a selectable episode `"<series>:local:<peakDate>"` with the same metrics as Phase 1/2, so NASDAQ 2007-10 → 2009-03 and Nikkei 2000/2008 become comparable even though they sit inside unrecovered major cycles.
- UI: a cycle timeline strip under the chart (major cycles on one row, local legs on a second row); a "Cycle type: major / local" switch on the target and comparison pickers.
- Thresholds documented as a convention (20/20 is the common definition), not as truth; offered values 15/20/25%.

Tests: alternating fixture with known turning points, equal highs/lows, final unconfirmed leg, cutoff inside a leg, and golden tests on real data (e.g. NASDAQ local bear starting 2007-10-31 exists; it is nested in the 2000-03-10 major cycle).

### Phase 4 — Synchronized macro panels · ~1.5 days

Data (FRED, checked 2026-11-29; build-time snapshot like the equity data):

| Panel | Series | From | License |
|---|---|---|---|
| Policy & yields | DFF, DGS2, DGS10 | 1954 / 1976 / 1962 | public domain |
| Curve | T10Y2Y | 1976 | citation required |
| Volatility | VIXCLS (VXNCLS for NASDAQ) | 1990 / 2001 | citation required |
| Financial conditions | NFCI (weekly) | 1971 | citation required |
| Liquidity | WALCL (weekly) | 2002 | public domain |
| Cross-asset | DCOILWTICO, DTWEXBGS, CBBTCUSD (daily BTC) | 1986 / 2006 / 2014 | public domain / citation required |
| Japan rates | IRLTLT01JPM156N (monthly) | 1989 | citation required |

Excluded: BAMLH0A0HYM2 (pre-approval required, only since 2023). M2SL deferred: monthly, revised, published with a lag — needs vintage data (ALFRED) to be point-in-time.

Rules: panels share the **calendar** x-axis of the target window (actual dates, not sessions; equity and macro calendars differ). Rates and spreads in original units; positive prices optionally normalized to 100 at the target peak date. Weekly/monthly values are plotted at their observation date and never interpolated. **Publication lag for as-of:** a weekly value is usable only from its release date (WALCL: observation Wednesday, released Thursday → shift +1 day; NFCI: released the following Wednesday → +5 days). Values that would be released after the cutoff are dropped. Revised series are labelled "latest vintage, revised — not point-in-time".

CBBTCUSD replaces the "current spot only" limitation for history: BTC can be shown for any window after 2014-12-01, cut at the cutoff, free. The Coinbase integration remains for the live AI report only.

Tests: lag shifting at the cutoff boundary, no interpolation across weekly gaps, unit preservation, series that start after the window → "unavailable", not zero.

### Phase 5 — Macro similarity · design only, not built now

Kept **separate** from price similarity (separate panel, separate score). Before building: choose features with full coverage for most candidates (e.g. 10y yield level and 60-session change, curve slope, VIX level), z-score each feature over the full history, require ≥ 3 of 4 features present, show per-feature distances and coverage, and **no hand-picked weights presented as validated**. Coverage is the blocker: VIX starts 1990, WALCL 2002, so most pre-1990 episodes are not comparable. Revisit after Phase 4 data is in place.

## 3. What is deliberately not in this plan

- Forecasts, probabilities or "expected return" numbers.
- Combined price+macro scores with invented weights (SPEC §4.4).
- Second-derivative "acceleration" on daily prices (noise); band ratios are used instead.
- Point-in-time macro vintages (ALFRED) — documented limitation; M2 excluded until then.
- Any change to the peak-to-recovery major-cycle algorithm or the existing API fields.

## 4. Delivery order and checks

| Step | Ships | Deploy gate |
|---|---|---|
| Phase 1 | drawdown profile, rolling worst returns, velocity, rally enrichment + chart bands | unit + golden tests; existing analyze responses byte-identical for old fields |
| Phase 2 | equal-drawdown alignment, current marker, forward outcomes table | look-ahead tests; replay check at 3 cutoffs |
| Phase 3 | local cycles + timeline | real-data golden tests (2008 inside 2000) |
| Phase 4 | macro panels (licensed series only) | lag/as-of tests; license notes in UI and README |
| Phase 5 | design review only | — |

Every phase also updates `docs/METRICS.md`, `README.md` methodology, and `VERIFICATION.md` with the exact commands and results. No paid integration is used by any phase.
