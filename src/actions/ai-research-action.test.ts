/**
 * MOCKED tests for the aiResearchReport server action.
 *
 * Real: the action code, request validation, the analytics engine, the FRED
 * data snapshot (`npm run fetch-data`), billing guard, cache and usage cap.
 * Mocked: only the external boundary — `tools.integration` (paid DeepSpace
 * proxy calls) and the record store behind `tools.query/create`.
 * Integration responses mirror shapes captured from real calls on 2026-11-28
 * (coinbase/crypto-price, anthropic/chat-completion) and the exa/search
 * output schema from `npx deepspace integrations info exa/search`.
 * These tests do NOT prove the live providers work end to end.
 */
import { describe, expect, it } from 'vitest'
import type { ActionTools } from 'deepspace/worker'
import { actions } from './index'

type Call = { endpoint: string; body: Record<string, unknown> }

const COINBASE_OK = { amount: '59282.885', base: 'BTC', currency: 'USD' }
const exaResults = (dates: Array<string | null>) => ({
  results: dates.map((d, i) => ({
    title: `Source ${i + 1}`,
    url: `https://news.example/${i + 1}`,
    publishedDate: d,
    author: null,
    id: `id${i + 1}`,
    highlights: [`Highlight ${i + 1}.`],
  })),
})
const anthropicOk = (json: object) => ({
  model: 'claude-haiku-5-5',
  type: 'message',
  role: 'assistant',
  content: [{ type: 'text', text: JSON.stringify(json) }],
  stop_reason: 'end_turn',
})
const REPORT = {
  headline: 'Correction, not yet a bear market',
  summary: 'Computed metrics show a pullback below the 20% threshold.',
  historicalComparison: ['Peak-to-low loss is smaller than in 2000.'],
  supportingEvidence: [{ point: 'Policy tightening noted', sources: [1, 7] }],
  contraryEvidence: [],
  unknowns: ['Earnings outlook'],
}

function makeTools(responses: Partial<Record<string, { success: boolean; data?: unknown; error?: string; code?: string }>>) {
  const calls: Call[] = []
  const usage: Array<Record<string, unknown>> = []
  let seq = 0
  const tools = {
    integration: async (endpoint: string, body?: unknown) => {
      calls.push({ endpoint, body: body as Record<string, unknown> })
      return responses[endpoint] ?? { success: false, error: 'not mocked', code: 'not_mocked' }
    },
    query: async (_c: string, opts?: { where?: Record<string, unknown> }) => ({
      success: true,
      data: { records: usage.filter((u) => Object.entries(opts?.where ?? {}).every(([k, v]) => u[k] === v)).map((d) => ({ data: d })) },
    }),
    // Behaves like the RecordRoom for aiUsage: uniqueOn ['userId','day','slot'] refuses a taken slot.
    create: async (_c: string, data: Record<string, unknown>) => {
      await Promise.resolve() // yield, so concurrent callers interleave like real async writes
      if (data.slot != null && usage.some((u) => u.userId === data.userId && u.day === data.day && u.slot === data.slot)) {
        return { success: false, error: `Duplicate: a record with userId=${data.userId}, day=${data.day}, slot=${data.slot} already exists in aiUsage` }
      }
      const recordId = `r${++seq}`
      usage.push({ ...data, recordId })
      return { success: true, data: { recordId } }
    },
    remove: async (_c: string, recordId: string) => {
      const i = usage.findIndex((u) => u.recordId === recordId)
      if (i >= 0) usage.splice(i, 1)
      return { success: true, data: {} }
    },
  } as unknown as ActionTools
  return { tools, calls, usage }
}

const run = (params: Record<string, unknown>, tools: ActionTools, userId = 'user-a') =>
  actions.aiResearchReport({ userId, params, tools, env: {} as never, callerJwt: 'jwt' }) as Promise<Record<string, any>>

// Each test uses distinct settings so the per-isolate cache does not leak between tests.
describe('aiResearchReport (mocked integrations)', () => {
  it('latest data: calls Coinbase, Exa and Anthropic; keeps only in-window dated sources and valid citations', async () => {
    const { tools, calls } = makeTools({
      'coinbase/crypto-price': { success: true, data: COINBASE_OK },
      'exa/search': { success: true, data: exaResults(['2026-10-20T00:00:00.000Z', null, '2030-01-01']) },
      'anthropic/chat-completion': { success: true, data: anthropicOk(REPORT) },
    })
    const r = await run({ seriesId: 'NASDAQCOM', targetEpisodeId: 'NASDAQCOM:pullback:2026-10-06' }, tools)
    expect(r.success).toBe(true)
    expect(calls.map((c) => c.endpoint)).toEqual(['coinbase/crypto-price', 'exa/search', 'anthropic/chat-completion'])
    expect(r.data.btc).toMatchObject({ status: 'current', usd: 59282.885 })
    expect(r.data.evidence.map((e: { title: string }) => e.title)).toEqual(['Source 1']) // undated + future dropped
    expect(r.data.report.supportingEvidence[0].sources).toEqual([1]) // citation 7 removed
    expect(r.data.report.droppedCitations).toBe(1)
    expect(calls[2].body.model).toBe('claude-haiku-5-5')
  })

  it('historical cutoff: never calls Coinbase and bounds the Exa window at the cutoff', async () => {
    const { tools, calls } = makeTools({
      'exa/search': { success: true, data: exaResults(['2008-06-01T00:00:00.000Z', '2008-12-01T00:00:00.000Z']) },
      'anthropic/chat-completion': { success: true, data: anthropicOk(REPORT) },
    })
    const r = await run({ seriesId: 'NIKKEI225', targetEpisodeId: 'NIKKEI225:1989-12-29', cutoff: '2008-09-30' }, tools)
    expect(r.success).toBe(true)
    expect(calls.map((c) => c.endpoint)).toEqual(['exa/search', 'anthropic/chat-completion'])
    expect(r.data.btc.status).toBe('skipped')
    expect(String(calls[0].body.endPublishedDate)).toMatch(/^2008-09-30/)
    expect(r.data.evidence.map((e: { publishedDate: string }) => e.publishedDate)).toEqual(['2008-06-01']) // after cutoff dropped
    expect(JSON.stringify(calls[1].body)).not.toContain('59282')
  })

  it('insufficient credits from the first paid call stops the flow with a clear code', async () => {
    const { tools, calls } = makeTools({
      'coinbase/crypto-price': { success: false, error: 'Insufficient credits', code: 'insufficient_credits' },
    })
    const r = await run({ seriesId: 'NASDAQCOM', targetEpisodeId: 'NASDAQCOM:2000-03-10', postSessions: 250 }, tools)
    expect(r).toMatchObject({ success: false, code: 'insufficient_credits' })
    expect(calls).toHaveLength(1)
  })

  it('Exa failure degrades: report still generated from metrics, with an evidence note', async () => {
    const { tools } = makeTools({
      'coinbase/crypto-price': { success: true, data: COINBASE_OK },
      'exa/search': { success: false, error: 'upstream timeout', code: 'upstream_provider_error' },
      'anthropic/chat-completion': { success: true, data: anthropicOk({ ...REPORT, supportingEvidence: [] }) },
    })
    const r = await run({ seriesId: 'NASDAQCOM', targetEpisodeId: 'NASDAQCOM:2021-11-19' }, tools)
    expect(r.success).toBe(true)
    expect(r.data.evidence).toEqual([])
    expect(r.data.evidenceNote).toContain('upstream timeout')
  })

  it('unparseable AI output is an error, not a fabricated report', async () => {
    const { tools } = makeTools({
      'coinbase/crypto-price': { success: true, data: COINBASE_OK },
      'exa/search': { success: true, data: exaResults([]) },
      'anthropic/chat-completion': { success: true, data: { content: [{ type: 'text', text: 'Sorry, no JSON.' }] } },
    })
    const r = await run({ seriesId: 'NASDAQCOM', targetEpisodeId: 'NASDAQCOM:2018-08-29' }, tools)
    expect(r).toMatchObject({ success: false, code: 'invalid_ai_output' })
  })

  it('cache: identical settings return the cached report with no new paid calls', async () => {
    const responses = {
      'coinbase/crypto-price': { success: true, data: COINBASE_OK },
      'exa/search': { success: true, data: exaResults([]) },
      'anthropic/chat-completion': { success: true, data: anthropicOk(REPORT) },
    }
    const params = { seriesId: 'NASDAQCOM', targetEpisodeId: 'NASDAQCOM:2020-02-19' }
    const first = makeTools(responses)
    expect((await run(params, first.tools)).data.cached).toBe(false)
    const second = makeTools(responses)
    const r = await run(params, second.tools, 'user-b')
    expect(r.data.cached).toBe(true)
    expect(second.calls).toHaveLength(0)
  })

  it('daily cap: the 6th uncached report in a day is refused before any paid call', async () => {
    const { tools, calls, usage } = makeTools({})
    const day = new Date().toISOString().slice(0, 10)
    for (let slot = 1; slot <= 5; slot++) usage.push({ userId: 'user-c', day, slot, recordId: `old${slot}` })
    usage.push({ userId: 'user-c', day }) // pre-migration row without a slot: not counted
    const r = await run({ seriesId: 'SP500', targetEpisodeId: 'SP500:2022-01-03' }, tools, 'user-c')
    expect(r).toMatchObject({ success: false, code: 'daily_limit' })
    expect(calls).toHaveLength(0)
  })

  it('#4 atomic quota: 7 concurrent reports from one user → exactly 5 run, 2 hit the daily limit', async () => {
    let release!: () => void
    const gate = new Promise<void>((r) => (release = r))
    const { tools, usage } = makeTools({})
    const slow = tools.integration
    ;(tools as { integration: typeof slow }).integration = async (e, b) => {
      await gate // hold every paid call until all 7 requests have tried to reserve
      return slow(e, b)
    }
    const targets = ['1973-01-11', '1978-09-13', '1980-02-08', '1981-05-29', '1983-06-24', '1987-08-26', '1989-10-09']
    const runs = targets.map((d) => run({ seriesId: 'NASDAQCOM', targetEpisodeId: `NASDAQCOM:${d}`, preSessions: 30 }, tools, 'user-d'))
    await new Promise((r) => setTimeout(r, 50))
    expect(usage.filter((u) => u.userId === 'user-d').map((u) => u.slot).sort()).toEqual([1, 2, 3, 4, 5])
    release()
    const results = await Promise.all(runs)
    expect(results.filter((r) => r.code === 'daily_limit')).toHaveLength(2)
  })

  it('#5 an attempt that failed before any paid call succeeded is released (not counted)', async () => {
    const { tools, usage } = makeTools({
      'coinbase/crypto-price': { success: false, error: 'Insufficient credits', code: 'insufficient_credits' },
    })
    await run({ seriesId: 'NASDAQCOM', targetEpisodeId: 'NASDAQCOM:1998-07-20' }, tools, 'user-e')
    expect(usage.filter((u) => u.userId === 'user-e')).toHaveLength(0)
  })

  it('#5 an attempt that paid but then failed still counts', async () => {
    const { tools, usage } = makeTools({
      'coinbase/crypto-price': { success: true, data: COINBASE_OK },
      'exa/search': { success: true, data: exaResults([]) },
      'anthropic/chat-completion': { success: true, data: { content: [{ type: 'text', text: 'not json' }] } },
    })
    const r = await run({ seriesId: 'NASDAQCOM', targetEpisodeId: 'NASDAQCOM:1989-10-09' }, tools, 'user-f')
    expect(r.code).toBe('invalid_ai_output')
    expect(usage.filter((u) => u.userId === 'user-f')).toHaveLength(1)
  })

  it('#6 two concurrent identical requests make one set of paid calls; the second is not counted', async () => {
    const { tools, calls, usage } = makeTools({
      'coinbase/crypto-price': { success: true, data: COINBASE_OK },
      'exa/search': { success: true, data: exaResults([]) },
      'anthropic/chat-completion': { success: true, data: anthropicOk(REPORT) },
    })
    const params = { seriesId: 'SP500', targetEpisodeId: 'SP500:2020-02-19', preSessions: 30 }
    const [a, b] = await Promise.all([run(params, tools, 'user-g'), run(params, tools, 'user-h')])
    expect(a.success && b.success).toBe(true)
    expect(calls.filter((c) => c.endpoint === 'anthropic/chat-completion')).toHaveLength(1)
    expect([a.data.cached, b.data.cached].sort()).toEqual([false, true])
    expect(usage).toHaveLength(1)
  })

  it('#6 if the shared request failed, the waiting caller runs its own', async () => {
    let n = 0
    const { tools, calls } = makeTools({})
    ;(tools as { integration: unknown }).integration = async (endpoint: string) => {
      calls.push({ endpoint, body: {} })
      if (endpoint === 'coinbase/crypto-price' && n++ === 0) return { success: false, error: 'Insufficient credits', code: 'insufficient_credits' }
      if (endpoint === 'coinbase/crypto-price') return { success: true, data: COINBASE_OK }
      if (endpoint === 'exa/search') return { success: true, data: exaResults([]) }
      return { success: true, data: anthropicOk(REPORT) }
    }
    const params = { seriesId: 'SP500', targetEpisodeId: 'SP500:2020-02-19', preSessions: 60 }
    const [a, b] = await Promise.all([run(params, tools, 'user-i'), run(params, tools, 'user-j')])
    expect(a.code).toBe('insufficient_credits')
    expect(b.success).toBe(true)
  })

  it('invalid params are refused before any paid call', async () => {
    const { tools, calls } = makeTools({})
    const r = await run({ seriesId: 'NASDAQCOM', targetEpisodeId: 'x', ownerId: 'evil' }, tools)
    expect(r).toMatchObject({ success: false, code: 'invalid_params' })
    expect(calls).toHaveLength(0)
  })
})
