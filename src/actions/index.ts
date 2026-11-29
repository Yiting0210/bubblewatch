/**
 * Server actions — POST /api/actions/<name>. The route (src/server/action-routes.ts)
 * rejects unauthenticated callers with 401 and passes the verified userId.
 *
 * aiResearchReport: the only paid flow. Calls three DeepSpace proxy
 * integrations, all billed to the signed-in CALLER (src/integrations.ts).
 */

import type { ActionHandler, ActionResult, ActionTools } from 'deepspace/worker'
import type { Env } from '../../worker'
import { findSeries, loadSeries } from '../data/catalog'
import { integrations } from '../integrations'
import { analyze, analyzeSchema, RequestError, type AnalyzeRequest } from '../server/analysis'
import {
  buildUserMessage,
  DAILY_REPORT_LIMIT,
  evidenceQuery,
  evidenceWindow,
  extractText,
  filterEvidence,
  metricsForModel,
  nonUserBilled,
  numbersIn,
  parseBtcUsd,
  REPORT_MODEL,
  SYSTEM_PROMPT,
  validateReport,
  type BtcSnapshot,
} from '../server/ai-research'

type Fail = Extract<ActionResult, { success: false }>
const fail = (error: string, code: string): Fail => ({ success: false, error, code })
const passThrough = (r: Fail, what: string): Fail =>
  r.code === 'insufficient_credits'
    ? fail('Your DeepSpace credits are not enough for this report. Top up at dashboard.deep.space and try again.', 'insufficient_credits')
    : fail(`${what} failed: ${r.error}`, r.code ?? 'integration_failed')

// shortcut: per-isolate cache (10 min) — repeat requests for the same settings cost nothing
// while the isolate lives; move to a collection if reports must survive restarts.
const CACHE_TTL_MS = 10 * 60 * 1000
const reportCache = new Map<string, { at: number; data: unknown }>()
// shortcut: per-isolate in-flight map, like the cache; identical requests on different
// isolates can still both run (rare at this app's load).
const inFlight = new Map<string, Promise<ActionResult>>()

export const actions: Record<string, ActionHandler<Env>> = {
  aiResearchReport: async ({ userId, params, tools }) => {
    // 1. Validate and recompute the deterministic analysis on the server (never trust client metrics).
    const parsed = analyzeSchema.safeParse(params)
    if (!parsed.success) return fail('Invalid research settings.', 'invalid_params')
    const meta = findSeries(parsed.data.seriesId)
    if (!meta) return fail('Unknown index.', 'invalid_params')
    let analysis: ReturnType<typeof analyze>
    try {
      analysis = analyze(await loadSeries(meta), parsed.data)
    } catch (e) {
      if (e instanceof RequestError) return fail(e.message, 'invalid_params')
      throw e
    }

    // 2. Billing guard: refuse instead of silently billing the app owner.
    const misconfigured = nonUserBilled(integrations)
    if (misconfigured.length) {
      return fail(`AI research is disabled: ${misconfigured.join(', ')} not set to user billing.`, 'billing_misconfigured')
    }

    // 3. Cache: identical settings reuse a report (no new charge, not counted).
    // Key includes the data date (review P1 #7): a refreshed snapshot never serves an old report.
    const key = JSON.stringify({ ...parsed.data, dataThrough: analysis.coverage.lastDate })
    const hit = reportCache.get(key)
    if (hit && Date.now() - hit.at < CACHE_TTL_MS) {
      return { success: true, data: { ...(hit.data as object), cached: true } }
    }

    // 4. In-flight de-duplication (review P1 #6): wait for an identical report that is already
    // being generated instead of paying again. If it failed (e.g. the other caller had no
    // credits), this caller continues with its own request.
    const running = inFlight.get(key)
    if (running) {
      const shared = await running
      if (shared.success) return { success: true, data: { ...(shared.data as object), cached: true } }
    }
    // Register BEFORE any await, so a concurrent identical request sees this one.
    let settle!: (r: ActionResult) => void
    const mine = new Promise<ActionResult>((r) => (settle = r))
    inFlight.set(key, mine)
    const finish = (r: ActionResult): ActionResult => {
      settle(r)
      if (inFlight.get(key) === mine) inFlight.delete(key)
      return r
    }

    try {
      // 5. Atomic daily quota (review P1 #4): reserve one of the slots 1..LIMIT for (userId, day).
      // `uniqueOn: ['userId', 'day', 'slot']` makes the room refuse a taken slot ("Duplicate: …").
      const day = new Date().toISOString().slice(0, 10)
      let reservation: string | null = null
      for (let slot = 1; slot <= DAILY_REPORT_LIMIT && !reservation; slot++) {
        const r = await tools.create('aiUsage', { userId, day, slot })
        if (r.success) reservation = r.data.recordId
        else if (!/duplicate/i.test(r.error)) return finish(fail('Could not record usage. Try again.', 'usage_check_failed'))
      }
      if (!reservation) {
        return finish(fail(`Daily limit reached (${DAILY_REPORT_LIMIT} reports per day). Try again tomorrow.`, 'daily_limit'))
      }

      const { result, paidOk } = await generateReport(tools, analysis, parsed.data)
      // Release rule (review P1 #5): an attempt counts only if at least one paid call succeeded.
      // Failures before that (e.g. insufficient credits on the first call) cost nothing → released.
      if (!result.success && !paidOk) await tools.remove('aiUsage', reservation)
      if (!result.success) return finish(result)
      if (reportCache.size >= 100) reportCache.delete(reportCache.keys().next().value!)
      reportCache.set(key, { at: Date.now(), data: result.data })
      return finish({ success: true, data: { ...(result.data as object), cached: false } })
    } catch (e) {
      finish(fail('Report failed unexpectedly.', 'internal_error'))
      throw e
    }
  },
}

/** Steps 6–8: the three paid calls. `paidOk` = at least one paid call succeeded (the attempt cost money). */
async function generateReport(
  tools: ActionTools,
  analysis: ReturnType<typeof analyze>,
  settings: AnalyzeRequest,
): Promise<{ result: ActionResult; paidOk: boolean }> {
  let paidOk = false
  const done = (result: ActionResult) => ({ result, paidOk })

  // 6. Coinbase: current spot only — skipped for a historical cutoff.
  let btc: BtcSnapshot
  if (settings.cutoff) {
    btc = { status: 'skipped', usd: null, fetchedAt: null, note: 'Not fetched: Coinbase provides only the current spot price, which is not valid evidence for a historical cutoff.' }
  } else {
    const r = await tools.integration('coinbase/crypto-price', { symbol: 'BTC' })
    if (r.success) paidOk = true
    else if (r.code === 'insufficient_credits') return done(passThrough(r, 'Coinbase'))
    const usd = r.success ? parseBtcUsd(r.data) : null
    btc = usd
      ? { status: 'current', usd, fetchedAt: new Date().toISOString(), note: 'Current Coinbase spot price at report time — not historical data.' }
      : { status: 'unavailable', usd: null, fetchedAt: null, note: r.success ? 'Coinbase returned no usable price.' : `Coinbase unavailable: ${r.error}` }
  }

  // 7. Exa: dated evidence, window ends at the analysis end date (respects the cutoff).
  const window = evidenceWindow(analysis)
  const ex = await tools.integration<{ results?: unknown }>('exa/search', {
    query: evidenceQuery(analysis),
    numResults: 10,
    type: 'auto',
    startPublishedDate: `${window.start}T00:00:00.000Z`,
    endPublishedDate: `${window.end}T23:59:59.999Z`,
    contents: { highlights: { numSentences: 2, highlightsPerUrl: 1 } },
  })
  if (ex.success) paidOk = true
  else if (ex.code === 'insufficient_credits') return done(passThrough(ex, 'Exa search'))
  const evidence = ex.success ? filterEvidence(ex.data.results, window) : []
  const evidenceNote = ex.success ? null : `Exa search unavailable: ${ex.error}`

  // 8. Anthropic: synthesize metrics + evidence into a structured report.
  const ai = await tools.integration('anthropic/chat-completion', {
    model: REPORT_MODEL,
    // Haiku 5.5 spends part of the budget on hidden reasoning; 1200 was exhausted before any
    // visible output in the first real run (2026-11-28). Only generated tokens are billed.
    max_tokens: 4000,
    temperature: 0,
    system: SYSTEM_PROMPT,
    messages: [{ role: 'user', content: buildUserMessage(analysis, evidence, btc) }],
  })
  if (!ai.success) return done(passThrough(ai, 'AI synthesis'))
  paidOk = true
  // Percentages in the report must come from the computed metrics or the retrieved sources (review P1 #8).
  const allowedNumbers = [...numbersIn(metricsForModel(analysis)), ...numbersIn(evidence.map((e) => `${e.title} ${e.snippet}`))]
  const report = validateReport(extractText(ai.data), evidence.length, allowedNumbers)
  if (!report) return done(fail('The AI response could not be parsed into a report. Try again.', 'invalid_ai_output'))

  return done({
    success: true,
    data: {
      report,
      evidence,
      evidenceWindow: window,
      evidenceNote,
      btc,
      model: REPORT_MODEL,
      generatedAt: new Date().toISOString(),
      settings,
      dataThrough: analysis.coverage.lastDate,
    },
  })
}
