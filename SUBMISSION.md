# BubbleWatch — submission draft

- **Live URL:** https://bubblewatch.app.space (dashboard at /home)
- **Repository:** https://github.com/Yiting0210/bubblewatch (review copy; currently **private** — make it public or add reviewers before submitting). Source of record: DeepSpace cloud repo for app `bubblewatch` (app_01M8JK5VYYWZYWMXYRNJ4PFFZ0).

## What was built
A full-stack market-cycle research app on DeepSpace. Visitors pick an index (NASDAQ Composite 1971–2026 by default, S&P 500 2016–2026, Nikkei 225 1949–2026; daily closes via FRED) and a target drawdown episode, compare up to 7 other episodes on a chart normalized to the peak and aligned by trading session, and change cutoff date, pre/post windows and rally threshold. The worker computes everything with deterministic, unit-tested rules: peak-to-recovery episodes with a 20% confirmation threshold, custom severity bands, MDD, durations, volatility, threshold rallies and a horizon-matched price-similarity score with each component shown. The dashboard also lists 12 source-verified Fed/BOJ events that fall inside the displayed windows. Signed-in users can save, restore, rename and delete private research configurations.

As of 2026-11-27 the NASDAQ and S&P 500 have no confirmed 2026 bear market (pullbacks of 12.6% and 8.1% from 2026-10-06 peaks); the Nikkei has an open 2026 episode (peak 2026-06-25, 22.0% to the 2026-11-20 low). Open episodes are labelled open; lows are not called bottoms.

## DeepSpace integrations
- **Third-party integrations via the DeepSpace proxy (AI research report):** `coinbase/crypto-price`, `exa/search`, `anthropic/chat-completion`, all billed to the signed-in user (`src/integrations.ts`), called from the `aiResearchReport` server action with a daily cap, cache and cutoff-respecting evidence. **Verified end to end on the live app with real calls** (applicant-approved, US$0.07 total from free-tier credits): a latest-data report (Coinbase + Exa + Anthropic) and a historical-cutoff report (Coinbase correctly skipped, all sources dated before the cutoff). The first real run exposed a bug (Anthropic reasoning used the whole `max_tokens` budget); it failed safely and was fixed. Also verified: auth gate (401), insufficient-credits path, and 16 mocked/pure tests. A weakness found in real runs (search evidence clustered on the peak date, issue #3) was fixed and re-verified with real Exa calls.
- Official scaffold (Vite + React + Hono worker on Cloudflare Workers), `deepspace deploy`, logs used for debugging.
- Native auth: `AuthOverlay` (GitHub/Google), `signOut`, `useAuth`.
- Native persistence: a RecordRoom collection with server-side RBAC (`'own'` for read/update/delete, `writableFields`, `maxLength`, closed to anonymous). Owner identity is the server-set `createdBy`.
- Custom Hono routes for the public analytics API.

## Main tradeoff
Verifiable analytics and honest licensing over breadth. NASDAQ and S&P 500 data on FRED is "pre-approval required"; they are shown under FRED's non-commercial educational allowance (applicant decision), with attribution and no download. SOX is not included: no licensed free source. FRED blocks requests from Workers, so a dated build-time snapshot is bundled into the worker (not in Git). Peak-to-recovery detection merges nested bear markets (NASDAQ 2000–2015 contains 2008), disclosed in the UI and README.

## What the coding agent did
Claude Code read the spec and the DeepSpace skill/docs, then did the following:
- Scaffolded and registered the app; implemented the analytics, API, UI and schema.
- Wrote 33 unit/route tests (analytics, API validation, body limit, cache) and a Playwright E2E suite (guest flow plus two-account isolation, including forged WebSocket writes, and sign-out).
- Deployed iteratively (10+ releases, see `npx deepspace releases`) and fixed issues found on the live app: FRED 520 errors from Workers, the JSON `maxLength` refusal, a flawed isolation test, and the findings of a self-audit (saved studies pinned to their data date, accessibility roles, API body limit and result cache, dead code).
- Recorded every result in VERIFICATION.md.

## What I (applicant) personally verified / changed
_(left blank — to be completed by the applicant)_

## Unfinished / known limitations
- Three indices; S&P 500 only from 2016 (FRED limit); no SOX, China or Korea indices, macro overlays, event-return analysis or AI summary.
- Nested bear markets are merged; no vintage-aware macro data; price index, not total return.
- Data refreshes only when the app is rebuilt and redeployed (`npm run build` fetches a new snapshot).
- The analyze API has a per-instance result cache, not a true rate limit.
- The saved `config` JSON has no server-side shape check (the platform's `maxLength` cannot apply to JSON columns); `/api/analyze` re-validates it when restored.
- `npx deepspace test run` did not work on the development machine; Playwright was run directly.
