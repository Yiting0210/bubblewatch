# BubbleWatch — submission draft

- **Live URL:** https://bubblewatch.app.space (dashboard at /home)
- **Repository:** DeepSpace cloud repo for app `bubblewatch` (app_01M8JK5VYYWZYWMXYRNJ4PFFZ0). _Applicant: add a reviewer-accessible link or export if the portal needs one._

## What was built
A full-stack market-cycle research app on DeepSpace. Visitors pick a target drawdown episode in the Nikkei 225 (daily closes 1949-05-16 → 2026-11-27, FRED), compare up to 7 other episodes on a chart normalized to the peak and aligned by trading session, and change cutoff date, pre/post windows and rally threshold. The worker computes everything with deterministic, unit-tested rules: peak-to-recovery episodes with a 20% confirmation threshold, custom severity bands, MDD, durations, volatility, threshold rallies and a horizon-matched price-similarity score with each component shown. The dashboard also lists 12 source-verified Fed/BOJ events that fall inside the displayed windows. Signed-in users can save, restore, rename and delete private research configurations.

The data includes an open 2026 episode (peak 2026-06-25, 22.0% peak-to-low at 2026-11-20, 18.9% below peak on 2026-11-27). It is shown as open; the low is not called a bottom.

## DeepSpace integrations
- Official scaffold (Vite + React + Hono worker on Cloudflare Workers), `deepspace deploy`, logs used for debugging.
- Native auth: `AuthOverlay` (GitHub/Google), `signOut`, `useAuth`.
- Native persistence: a RecordRoom collection with server-side RBAC (`'own'` for read/update/delete, `writableFields`, `maxLength`, closed to anonymous). Owner identity is the server-set `createdBy`.
- Custom Hono routes for the public analytics API.

## Main tradeoff
Correct, licensed data and verifiable analytics over breadth. Only one index ships, because the US indices on FRED require pre-approval. FRED rejects requests from Workers, so the app uses a dated build-time snapshot bundled into the worker (never committed to Git) instead of a live feed. Episode detection is peak-to-recovery, so nested bear markets merge (Nikkei 1989–2024 is one episode). This is disclosed in the UI and README.

## What the coding agent did
Claude Code read the spec and the DeepSpace skill/docs, then did the following:
- Scaffolded and registered the app; implemented the analytics, API, UI and schema.
- Wrote 27 unit tests and a Playwright E2E suite (guest flow plus two-account isolation, including forged WebSocket writes).
- Deployed four times and fixed three issues found on the live app: the FRED 520 errors, the JSON `maxLength` refusal and a flawed isolation test.
- Recorded every result in VERIFICATION.md.

## What I (applicant) personally verified / changed
_(left blank — to be completed by the applicant)_

## Unfinished / known limitations
- One index; no China/Korea/US indices, macro overlays, event-return analysis or AI summary.
- Nested bear markets are merged; no vintage-aware macro data; price index, not total return.
- Data refreshes only when the app is rebuilt and redeployed (`npm run build` fetches a new snapshot).
- The saved `config` JSON has no server-side shape check (the platform's `maxLength` cannot apply to JSON columns); `/api/analyze` re-validates it when restored.
- `npx deepspace test run` did not work on the development machine; Playwright was run directly.
