/**
 * Integration Billing Config
 *
 * Configure who pays for each integration's API calls.
 *
 * - 'developer': The app owner pays (default).
 * - 'user': The calling user pays.
 *
 * Every integration requires a signed-in caller. Set `anonymous: true` on a
 * 'developer' integration to let signed-out visitors call it too — the owner
 * then pays for anyone who can reach the app.
 *
 * FAIL CLOSED (BubbleWatch review 2026-11-29): integrations NOT listed here are
 * refused everywhere — the browser proxy (/api/integrations/:name/:endpoint) and
 * server actions (`tools.integration`). The browser proxy additionally requires
 * `browser: true`; none is set, because the app makes paid calls only from the
 * `aiResearchReport` server action (sign-in, daily cap, caller billing).
 *
 * IMPORTANT: any integration backed by per-user connected accounts (Google,
 * Composio) must be 'user' — the api-worker resolves the account from the
 * JWT subject. With 'developer' the app owner's JWT is forwarded, so every
 * signed-in user connects and acts on the app owner's account. Server code
 * that acts for a user in the background (e.g. a cron job) uses
 * `callComposio(env, ..., { asUser })` from 'deepspace/worker' instead.
 */

export const integrations: Record<
  string,
  { billing: 'developer' | 'user'; anonymous?: boolean; browser?: boolean }
> = {
  google: { billing: 'user' },
  composio: { billing: 'user' },
  // AI research report: every paid call is billed to the signed-in caller's own DeepSpace credits.
  // The aiResearchReport action refuses to run if any of these is not 'user' (no silent owner billing).
  coinbase: { billing: 'user' },
  exa: { billing: 'user' },
  anthropic: { billing: 'user' },
}
