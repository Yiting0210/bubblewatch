/**
 * Server actions — POST /api/actions/<name>. The route (src/server/action-routes.ts)
 * rejects unauthenticated callers with 401 and passes the verified userId.
 *
 * aiResearchReport: the only paid flow. Calls three DeepSpace proxy
 * integrations, all billed to the signed-in CALLER (src/integrations.ts).
 */

import type { ActionHandler, ActionResult } from 'deepspace/worker'
import type { Env } from '../../worker'
import { findSeries, loadSeries } from '../data/catalog'
import { integrations } from '../integrations'
import { analyze, analyzeSchema, RequestError } from '../server/analysis'
import {
  buildUserMessage,
  DAILY_REPORT_LIMIT,
  evidenceQuery,
  evidenceWindow,
  extractText,
  filterEvidence,
  nonUserBilled,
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

    // 3. Cache: identical settings reuse a report (no new charge).
    const key = JSON.stringify(parsed.data)
    const hit = reportCache.get(key)
    if (hit && Date.now() - hit.at < CACHE_TTL_MS) {
      return { success: true, data: { ...(hit.data as object), cached: true } }
    }

    // 4. Per-user daily cap, counted before any paid call.
    // shortcut: check-then-write is not atomic; two simultaneous clicks can exceed the cap by one.
    const day = new Date().toISOString().slice(0, 10)
    const used = await tools.query('aiUsage', { where: { userId, day }, limit: DAILY_REPORT_LIMIT + 1 })
    if (!used.success) return fail('Could not check your usage. Try again.', 'usage_check_failed')
    if (used.data.records.length >= DAILY_REPORT_LIMIT) {
      return fail(`Daily limit reached (${DAILY_REPORT_LIMIT} reports per day). Try again tomorrow.`, 'daily_limit')
    }
    const counted = await tools.create('aiUsage', { userId, day })
    if (!counted.success) return fail('Could not record usage. Try again.', 'usage_check_failed')

    // 5. Coinbase: current spot only — skipped for a historical cutoff.
    let btc: BtcSnapshot
    if (parsed.data.cutoff) {
      btc = { status: 'skipped', usd: null, fetchedAt: null, note: 'Not fetched: Coinbase provides only the current spot price, which is not valid evidence for a historical cutoff.' }
    } else {
      const r = await tools.integration('coinbase/crypto-price', { symbol: 'BTC' })
      if (!r.success && r.code === 'insufficient_credits') return passThrough(r, 'Coinbase')
      const usd = r.success ? parseBtcUsd(r.data) : null
      btc = usd
        ? { status: 'current', usd, fetchedAt: new Date().toISOString(), note: 'Current Coinbase spot price at report time — not historical data.' }
        : { status: 'unavailable', usd: null, fetchedAt: null, note: r.success ? 'Coinbase returned no usable price.' : `Coinbase unavailable: ${r.error}` }
    }

    // 6. Exa: dated evidence, window ends at the analysis end date (respects the cutoff).
    const window = evidenceWindow(analysis)
    const ex = await tools.integration<{ results?: unknown }>('exa/search', {
      query: evidenceQuery(analysis),
      numResults: 10,
      type: 'auto',
      startPublishedDate: `${window.start}T00:00:00.000Z`,
      endPublishedDate: `${window.end}T23:59:59.999Z`,
      contents: { highlights: { numSentences: 2, highlightsPerUrl: 1 } },
    })
    if (!ex.success && ex.code === 'insufficient_credits') return passThrough(ex, 'Exa search')
    const evidence = ex.success ? filterEvidence(ex.data.results, window) : []
    const evidenceNote = ex.success ? null : `Exa search unavailable: ${ex.error}`

    // 7. Anthropic: synthesize metrics + evidence into a structured report.
    const ai = await tools.integration('anthropic/chat-completion', {
      model: REPORT_MODEL,
      // Haiku 5.5 spends part of the budget on hidden reasoning; 1200 was exhausted before any
      // visible output in the first real run (2026-11-28). Only generated tokens are billed.
      max_tokens: 4000,
      temperature: 0,
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content: buildUserMessage(analysis, evidence, btc) }],
    })
    if (!ai.success) return passThrough(ai, 'AI synthesis')
    const report = validateReport(extractText(ai.data), evidence.length)
    if (!report) return fail('The AI response could not be parsed into a report. Try again.', 'invalid_ai_output')

    const data = {
      report,
      evidence,
      evidenceWindow: window,
      evidenceNote,
      btc,
      model: REPORT_MODEL,
      generatedAt: new Date().toISOString(),
      settings: parsed.data,
      dataThrough: analysis.coverage.lastDate,
    }
    if (reportCache.size >= 100) reportCache.delete(reportCache.keys().next().value!)
    reportCache.set(key, { at: Date.now(), data })
    return { success: true, data: { ...data, cached: false } }
  },
}
