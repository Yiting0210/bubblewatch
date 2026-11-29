import { describe, expect, it } from 'vitest'
import { integrations } from '../integrations'
import { evidenceQuery, evidenceWindow, extractText, filterEvidence, metricsForModel, nonUserBilled, parseBtcUsd, validateReport } from './ai-research'

describe('billing guard', () => {
  it('the shipped config bills coinbase, exa and anthropic to the caller', () => {
    expect(nonUserBilled(integrations)).toEqual([])
  })
  it('flags a missing or developer-billed integration (no silent owner billing)', () => {
    expect(nonUserBilled({ coinbase: { billing: 'user' }, exa: { billing: 'developer' } })).toEqual(['exa', 'anthropic'])
  })
})

describe('filterEvidence respects the cutoff window', () => {
  const window = { start: '2026-01-01', end: '2026-06-30' }
  const results = [
    { title: 'In window', url: 'https://a.example/1', publishedDate: '2026-03-01T10:00:00.000Z', highlights: ['Rates rose.'] },
    { title: 'After cutoff', url: 'https://a.example/2', publishedDate: '2026-07-01T00:00:00.000Z' },
    { title: 'Before window', url: 'https://a.example/3', publishedDate: '2025-12-31' },
    { title: 'No date', url: 'https://a.example/4', publishedDate: null },
    { title: 'Bad url', url: 'javascript:alert(1)', publishedDate: '2026-02-01' },
  ]
  it('keeps only dated http(s) results inside the window, numbered from 1', () => {
    const ev = filterEvidence(results, window)
    expect(ev.map((e) => e.title)).toEqual(['In window'])
    expect(ev[0]).toMatchObject({ n: 1, publishedDate: '2026-03-01', snippet: 'Rates rose.' })
  })
  it('decodes HTML entities in titles (seen in a real Exa response)', () => {
    const ev = filterEvidence([{ title: 'US STOCKS-S&amp;P 500 &#8212; &quot;peaks&quot;', url: 'https://x.example', publishedDate: '2026-03-01' }], window)
    expect(ev[0].title).toBe('US STOCKS-S&P 500 — "peaks"')
  })
  it('non-array input gives no evidence', () => {
    expect(filterEvidence(undefined, window)).toEqual([])
  })
})

describe('validateReport', () => {
  it('drops citations that point outside the retrieved evidence', () => {
    const text = 'Here: {"headline":"H","summary":"S","historicalComparison":["a"],"supportingEvidence":[{"point":"p","sources":[1,2,9,0,"x"]}],"contraryEvidence":[],"unknowns":["u"]}'
    const r = validateReport(text, 2)!
    expect(r.supportingEvidence[0].sources).toEqual([1, 2])
    expect(r.droppedCitations).toBe(3)
  })
  it('returns null for non-JSON output', () => {
    expect(validateReport('no json here', 3)).toBeNull()
  })
})

describe('evidence request (issue #3)', () => {
  const a = {
    series: { country: 'United States', label: 'NASDAQ Composite Index' },
    coverage: { lastDate: '2022-10-31' },
    target: { peakDate: '2021-11-19', endDate: '2022-10-31' },
  } as unknown as Parameters<typeof evidenceWindow>[0]
  it('query text carries no date (the window does the dating)', () => {
    expect(evidenceQuery(a)).not.toMatch(/\d{4}-\d{2}-\d{2}/)
  })
  it('window starts 30 days before the peak and ends at the cutoff', () => {
    expect(evidenceWindow(a)).toEqual({ start: '2021-10-20', end: '2022-10-31' })
  })
})

describe('metricsForModel', () => {
  it('sends each verified event once even when it falls in several episode windows', () => {
    const ev = { id: 'fed-1', eventDate: '2020-03-15', title: 'Cut' }
    const a = {
      series: { label: 'X' }, coverage: { lastDate: '2026-01-01', cutoff: null },
      target: { id: 't', kind: 'confirmed', status: 'open', peakDate: '', lowDate: '', peakToLowLoss: 0.3, currentLoss: 0.1 },
      lines: [], similarity: { results: [] },
      events: [{ ...ev, episodeId: 'a' }, { ...ev, episodeId: 'b' }],
    } as unknown as Parameters<typeof metricsForModel>[0]
    expect(metricsForModel(a).verifiedEventsInWindow).toEqual([{ date: '2020-03-15', title: 'Cut' }])
  })
})

describe('response parsing', () => {
  it('reads Anthropic and OpenAI style text', () => {
    expect(extractText({ content: [{ type: 'text', text: '{"a":1}' }] })).toBe('{"a":1}')
    expect(extractText({ choices: [{ message: { content: 'hi' } }] })).toBe('hi')
    expect(extractText(null)).toBe('')
  })
  it('reads a USD price only from known fields', () => {
    expect(parseBtcUsd({ price: '91234.5' })).toBe(91234.5)
    expect(parseBtcUsd({ data: { amount: '90000' } })).toBe(90000)
    expect(parseBtcUsd({ foo: 1 })).toBeNull()
    expect(parseBtcUsd({ price: '-5' })).toBeNull()
  })
})
