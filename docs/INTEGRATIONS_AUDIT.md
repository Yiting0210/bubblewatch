# DeepSpace integrations audit (2026-11-28)

Requirement: "Use at least three DeepSpace integrations." Read-only audit; no code changed, no paid endpoint invoked.

## 1. What BubbleWatch actually uses today

| # | DeepSpace capability | Kind | Files | Evidence |
|---|---|---|---|---|
| 1 | Native auth (GitHub/Google OAuth, session, sign-out) | Built-in platform primitive | `src/pages/(app)/_layout.tsx` (`DeepSpaceAuthProvider`), `src/components/research/SavedResearch.tsx` (`AuthOverlay`, `useAuth`), `src/components/Navigation.tsx` (`signOut`) | Live E2E: sign-in, sign-out (VERIFICATION #14, #18) |
| 2 | Records (RecordRoom Durable Object) + server-enforced RBAC | Built-in platform primitive | `src/schemas/research-schema.ts`, `src/schemas.ts`, `worker.ts` (`AppRecordRoom`), `SavedResearch.tsx` (`useQuery`, `useMutations`) | Live E2E CRUD; forged `core.put`/`core.delete` → `UPDATE DENIED` / `DELETE DENIED` (VERIFICATION #15–17) |
| 3 | Deploy / hosting / release ledger / logs / cloud repo | Built-in platform service | `wrangler.toml`, `npx deepspace deploy`, `deepspace logs`, `deepspace push` | 10+ releases, `serving: confirmed`; logs used to find the FRED 520 bug |
| 4 | Test fixture + test accounts (`deepspace/testing`) | Platform tooling | `tests/research.spec.ts`, `tests/collab.spec.ts` | Two-account E2E passes on live URL |

**Third-party integrations through the DeepSpace integration proxy (`integration.post` / `/api/integrations/:name/:endpoint`): 0.**

Not counted (scaffold code that is wired but unused by the product): integration proxy route in `src/server/http-routes.ts` (no caller), `src/integrations.ts` (google/composio billing config only), `registerAgent` agent-tool routes (`src/ai/`), empty `src/cron.ts` and `src/jobs.ts`, Yjs/Canvas/Presence Durable Objects.

Conclusion: under a strict reading ("integrations" = catalog integrations), the app has **0 of 3**. Under a loose reading (any DeepSpace platform capability), it has 3 (auth, records/RBAC, deploy).

## 2. Catalog (`npx deepspace integrations list`, 38 integrations)

Relevant to BubbleWatch:

| Endpoint | Price (catalog) | Returns | Fit |
|---|---|---|---|
| `anthropic/chat-completion` (or `openai/chat-completion`) | metered at provider cost + markup | text | **Strong**: optional AI summary in PROPOSAL §4, grounded on computed metrics |
| `exa/news-search` | metered | news results with dates/URLs | **Medium**: news context around a selected peak; must stay separate from the verified event list (SPEC: no news scraping as events) |
| `finnhub/stock-price` | $0.0013 / request | real-time quote for one symbol | **Medium**: live quote next to the snapshot date (ETF proxies such as QQQ/SPY; index symbols may be unsupported). No history, so it cannot feed episode detection |
| `finnhub/search-symbols` | $0.0013 | symbol search | Low |
| `newsapi/search-everything` | $0.0234 | news by keyword/date | Alternative to Exa; more expensive per call |
| `coinbase/crypto-price` | $0.0013 | live BTC spot | Low: no history, so no cross-asset overlay |
| `websearch/advanced-search`, `serpapi/*` | $0.13 / $0.0325 | web search | Low; Exa covers it cheaper |

No catalog endpoint provides historical daily index prices, so price data stays on FRED snapshots.

## 3. Recommended minimum (three genuine integrations, smallest code)

All three go through the existing proxy (`/api/integrations/:name/:endpoint` in `src/server/http-routes.ts`) or `apiWorkerFetch` server-side; billing is configured per integration in `src/integrations.ts`.

1. **AI research brief — `anthropic/chat-completion`** (server-side, in `src/server/research-routes.ts`): new `POST /api/brief` that sends the already computed `/api/analyze` JSON (target metrics, top similarity rows, events) with a strict prompt: use only provided numbers, list supporting/contrary evidence and unknowns, no forecasts or causal claims. Signed-in users only (JWT check already exists: `resolveAuth`), small model (`claude-haiku-*`), `max_tokens` ≈ 400, cached per request key with the existing result cache. UI: one "Generate brief" button in the similarity panel. ≈ 60 lines + 1 test of the prompt builder.
2. **News context — `exa/news-search`**: client `integration.post('exa/news-search', { query, from, to, numResults: 5 })` for the target peak window, shown in a separate "News search (unverified, external)" list under the events panel. Signed-in only (`anonymous` stays false). ≈ 40 lines.
3. **Live quote — `finnhub/stock-price`**: header chip "QQQ live quote (proxy)" next to the snapshot date, clearly labelled as a proxy ETF and not used in calculations. ≈ 25 lines.

Config change (all three): add to `src/integrations.ts`
`anthropic: { billing: 'developer' }, exa: { billing: 'developer' }, finnhub: { billing: 'developer' }` — owner pays, signed-in callers only.

## 4. Costs and risks

- Owner-billed (`developer`): every signed-in click costs the owner's DeepSpace credits. Finnhub ≈ $0.0013 per quote; Exa and Anthropic are metered (exact cost unknown until one approved test call; Haiku-class summaries of ~3k input / ~400 output tokens are typically well under $0.01 at list prices, plus DeepSpace markup).
- Alternative `user` billing makes each signed-in user pay from their own DeepSpace credits; less friction for the owner, more for users.
- AI output must not invent figures: pass only computed JSON, and render the brief with a "generated from the numbers above" label.
- Finnhub quote redistribution terms through DeepSpace are not documented here; label it as a live proxy quote and keep it out of calculations.
- Before shipping: one approved paid test call per endpoint (`npx deepspace integrations invoke …`) to confirm shapes and real cost.

## Tracking
- Integrations work: https://github.com/Yiting0210/bubblewatch/issues/1
- Repo visibility decision: https://github.com/Yiting0210/bubblewatch/issues/2
