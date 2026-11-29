# BubbleWatch
## Global Market Cycle & Macro Intelligence
Product and engineering proposal | DeepSpace build exercise | v1.1

## 1. Product vision
BubbleWatch is a full-stack financial research application for individual investors and researchers. It identifies market downturns from actual prices, compares historical cycles, links macroeconomic events and cross-asset behavior, and explains which historical episodes resemble an ongoing downturn. It is not a trading platform or a price forecasting service.

The motivating question is whether a current market episode, including the 2026 observation period, resembles the 2000 technology bubble collapse, the 2022 monetary tightening cycle, or another crisis. Neither the existence nor severity of a 2026 bear market is assumed in advance. The application measures it separately for each index as of the latest verified observation.

## 2. User journey and account model
A visitor can open a public research dashboard without registration, select an index, inspect automatically detected cycles, compare normalized trajectories, adjust a rally threshold and observation window, and inspect macro events and similarity results. A signed-in user can save, rename, restore and delete private research configurations. Shared public market data is read-only; personal research is isolated by authenticated user identity.

The intended product is multi-user, not multiplayer: users have separate accounts and private workspaces, with no requirement for live collaboration. Prefer documented DeepSpace native authentication and session handling. Use the supported sign-up/login method (email/password, email link or provider sign-in as supported); do not build password storage or custom authentication merely for this exercise. Derive the owner identity from the authenticated session on the server, not from a client-supplied user ID. Enforce ownership on every private read/write/delete. Include logout and clear authentication errors. If native authentication blocks delivery, keep public analytics usable and disable private cloud saving rather than exposing records; disclose the limitation.

Future commercial version: subscription tiers, entitlement checks on the server, usage limits, billing, account recovery and deletion, privacy policy and licensed data distribution. Payment processing is deliberately excluded from the OA; commercial use of data requires separate licensing review.

## 3. Research coverage (product vision)
- United States: NASDAQ Composite, Philadelphia Semiconductor Index (SOX), S&P 500.
- China: Shanghai Composite, CSI 300, ChiNext; Japan: Nikkei 225; South Korea: KOSPI and KOSDAQ. No European equity indices initially. DJIA may be a historical proxy for the Great Depression, not a primary modern benchmark.
- Historical reference episodes: 1929–1932 Great Depression, 1973–1974 oil crisis, 1980–1982 monetary tightening, 1987 crash, Japanese asset bubble collapse, 1997–1998 Asian financial crisis, 2000–2002 dot-com collapse, 2007–2009 financial crisis, 2015–2016 China crash, 2018 tightening/trade tensions, 2020 pandemic shock, 2021–2022 tightening cycle and 2026 observation period. These are contextual labels, not hardcoded cycle boundaries.
- Cross-assets: Bitcoin, gold, silver, WTI/Brent crude, USD and major exchange rates, Treasury yields, VIX/VXN. Macro: policy rates, M2, central bank balance sheets, inflation, GDP, employment, credit spreads, bank lending, valuation and earnings metrics.
- Events: Fed, PBOC, BOJ, BOK and relevant ECB decisions; QE/QT, fiscal stimulus, rescues, wars, sanctions, tariffs, export controls, energy disruptions and industry policy. Asset prices are not direct measures of fund flows; liquidity and credit require separate evidence.

## 4. Analytics and research integrity
Cycle detection: use daily closing prices. Track running peaks and confirm a drawdown episode at 20% below its reference peak; retrospectively identify that peak as day zero. For the OA, use a transparent peak-to-recovery algorithm: retain the original peak until recovered, report observed trough and recovery independently, and flag unfinished episodes. This may merge nested bear markets; independent local episodes are a future extension. Policy dates never define price-cycle boundaries.

Severity (custom, not universal): under 10% normal pullback; 10–<20% correction; 20–<30% bear; 30–<50% severe; 50–<70% crisis; 70% or more extreme. Report current and maximum observed severity separately.

Compute normalized price = 100 × close / peak close; peak-relative loss and running-peak maximum drawdown separately; trading and calendar days to trough and recovery; annualized daily-return volatility when sufficient observations exist. Identify rallies with a documented threshold-based local low/high algorithm (default 10%, adjustable); distinguish confirmed and ongoing rallies, report size, duration and time from peak. Default chart window up to 500 sessions before and after peak; allow shorter windows. Never extrapolate an ongoing cycle.

Macro overlays: align by actual dates within each episode, preserve units for rates and spreads, normalize positive price series when meaningful, and retain missing values. Event records include date, region, category, description, announcement/publication date and source URL. Event study can report observed pre/post returns (1, 5, 20, 60 sessions) using documented session alignment; association is not causation.

Similarity: compare historical episodes at the same elapsed trading day as the current episode. Start with a deterministic price-only distance using normalized trajectory, drawdown, volatility and pre-peak appreciation where available. Document feature scales, weights, coverage and score mapping; use the same comparable feature set across ranked candidates where practical. Do not rank insufficiently covered candidates. Future multidimensional weighting: price 30%, valuation 20%, monetary/liquidity 20%, real economy 10%, cross-assets 10%, events 10%. These are unvalidated design defaults, not probabilities. Missing Bitcoin data in 1929 or 2000 is unavailable, not zero. Revised macro data must be labeled as such; do not claim point-in-time accuracy without release/vintage data.

Optional AI: synthesize computed metrics and verified events, identify supporting and contrary evidence and unknowns. Never invent figures, predict prices, assert causal effects or override numerical results.

## 5. Full-stack architecture
Frontend: interactive dashboard with market selection, cycle selection, normalized chart, severity and rally statistics, macro overlays, event timeline, similarity breakdown and saved research. Use English interface, clear units, observation dates, loading/error/empty states and responsive layout.

Backend: documented DeepSpace scaffold and server runtime; validated analysis requests, deterministic analytics functions, data loading and source metadata, authenticated research CRUD. Separate market data from private records. Proposed logical endpoints: list available series, analyze cycles, compare episodes, list events, and save/list/update/delete research. These are application contracts, not assumed SDK methods.

Data model: SeriesMetadata (source, identifier, units, frequency, coverage, retrieval date, license); Observation (series ID, date, value, availability date if known); MacroEvent (date, region, category, title, source); ResearchConfig (ID, server-derived owner ID, name, selected series/cycles, cutoff, window, thresholds, timestamps). Use native persistence for private records and documented platform authentication. Keep secrets server-side.

Data acquisition: candidate sources include FRED (https://fred.stlouisfed.org/), official central banks, exchange or authorized market-data providers, USTR (https://ustr.gov/) and official government announcements. Verify access, coverage and redistribution rights before publishing. Do not silently substitute mock prices, forward-fill future values or mix trading calendars and price/total-return definitions. Mark unavailable datasets explicitly.

## 6. OA delivery scope — strict priority
P0 (mandatory): scaffold and deploy early; at least one legally usable real daily equity index covering multiple historical episodes; automatic peak/drawdown detection; selectable normalized comparisons and time windows; severity, duration and rally calculations; at least a small verified source-linked macro event timeline; simple price-based historical matching; working backend validation; deployed public research path. Use native authenticated private research saving and retrieval if supported and working; if blocked, disable saving and report the gap. Do not let authentication prevent submission of a working public core.

P1 (only after P0 works online): two verified macro overlays, more US indices, 2026 data if available, sign-up/login polish, additional market coverage (China, Japan, Korea), event-return analysis, macro similarity, AI summary. Never show unavailable markets as functional. Do not start a new P1 feature unless the remaining submission time permits testing and deployment.

P2 (future): comprehensive historical datasets including the Great Depression, nested cycle detection, complete cross-asset and macro coverage, vintage-aware macro analysis, advanced similarity models, automated data ingestion, subscriptions and billing.

Excluded: real trading, brokerage integration, predictions, social features, real-time collaboration, messaging, unnecessary microservices, vector databases and multi-agent orchestration.

## 7. DeepSpace integration strategy
Use the official scaffold, deployment and documented backend primitives. Native persistence and authentication are valuable because individual researchers need isolated saved configurations. AI is optional because the core calculations do not require it. Real-time collaboration and payments are intentionally excluded: neither improves the critical research workflow for this assessment. Verify supported auth methods and SDK contracts using https://docs.deep.space/ and https://github.com/deepdotspace/deepspace-skill before coding.

## 8. Acceptance and verification
- Public deployed URL opens and a visitor can complete an end-to-end comparison using real data.
- A changed index, period or threshold produces consistent backend-computed results; chart and metrics agree.
- Unit tests cover normalization, drawdowns, threshold boundaries, rallies, missing data, date cutoffs and similarity; test a known synthetic fixture only in tests.
- Source URLs, observation dates and data coverage are visible; unavailable data remains unavailable.
- If accounts are enabled, sign in, save, refresh, restore, rename and delete a research configuration; verify with two accounts that neither can access the other's records, including direct API requests.
- Validate inputs, handle failed requests, protect secrets, and verify the deployed critical path. Record actual test results, not presumed successes.
- Reserve final submission time for live URL, repository and concise write-up: what was built, DeepSpace integrations, tradeoffs, agent contributions, applicant's own verified work and unfinished edges.

## 9. Agent execution constraints
Read official skill and one or two examples first. Do not invent platform APIs. Work in small checkpoints: scaffold and deploy; verify one dataset; implement and test analytics; integrate UI; implement native account/persistence flow if feasible; verify deployment and document. Do not add unapproved scope or unrelated abstractions. Stop adding features once the core passes. If a dependency blocks progress, record the blocker and reduce scope rather than fabricate data or weaken access control. The applicant must review the actual code and manually verify the deployed workflow before submission.

## 10. Key tradeoff and product positioning
BubbleWatch is a full-stack research application with a deterministic data-analysis engine, not a static dashboard. Its strongest assessment evidence is a usable research workflow, real backend calculations, meaningful native platform use and a tested deployment. Broad data coverage, commercial features and model sophistication are subordinate to reliable delivery. The proposal describes intended functionality; no dataset, SDK capability, implementation, deployment or test is certified by this document.
