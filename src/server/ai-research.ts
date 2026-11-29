/**
 * Pure helpers for the AI research report (server action `aiResearchReport`).
 * No platform calls here — they are unit tested in ai-research.test.ts.
 *
 * Rules enforced in code, not only in the prompt:
 *  - every paid integration must be user-billed (no silent owner billing);
 *  - evidence must be dated on/before the analysis end date (cutoff);
 *  - citations must point at an evidence item we actually retrieved;
 *  - Bitcoin is only fetched without a historical cutoff and is labelled current.
 */

import type { analyze } from './analysis'

export const REPORT_INTEGRATIONS = ['coinbase', 'exa', 'anthropic'] as const
export const REPORT_MODEL = 'claude-haiku-5-5'
export const DAILY_REPORT_LIMIT = 5

type Analysis = ReturnType<typeof analyze>

/** Integrations from REPORT_INTEGRATIONS that are NOT explicitly user-billed. */
export function nonUserBilled(config: Record<string, { billing: string } | undefined>): string[] {
  return REPORT_INTEGRATIONS.filter((name) => config[name]?.billing !== 'user')
}

const addDays = (iso: string, days: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10)

/** Evidence window: 30 days before the peak → the last date the analysis may see (covers the decline). */
export function evidenceWindow(a: Analysis): { start: string; end: string } {
  const lastAllowed = a.coverage.lastDate // already cut at the cutoff
  const end = a.target.endDate < lastAllowed ? a.target.endDate : lastAllowed
  return { start: addDays(a.target.peakDate, -30), end }
}

/** No date in the text: the date filters bound results; a date here pulled every hit onto the peak day (issue #3). */
export function evidenceQuery(a: Analysis): string {
  const region = a.series.country === 'Japan' ? 'Japan' : 'United States'
  return `${region} stock market sell-off: central bank policy, interest rates, inflation and financial conditions affecting the ${a.series.label}`
}

export interface EvidenceItem {
  n: number
  title: string
  url: string
  publishedDate: string
  snippet: string
}

/** Exa titles can carry HTML entities (seen live: "S&amp;P 500"); React would show them literally. */
export function decodeEntities(s: string): string {
  return s
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&(quot|#39|apos|lt|gt);/g, (m) => ({ '&quot;': '"', '&#39;': "'", '&apos;': "'", '&lt;': '<', '&gt;': '>' })[m]!)
    .replace(/&amp;/g, '&')
}

/** Keep only results with a valid http(s) URL and a published date inside the window. */
export function filterEvidence(results: unknown, window: { start: string; end: string }, max = 8): EvidenceItem[] {
  if (!Array.isArray(results)) return []
  const out: EvidenceItem[] = []
  for (const r of results as Array<Record<string, unknown>>) {
    const url = typeof r.url === 'string' ? r.url : ''
    const date = typeof r.publishedDate === 'string' ? r.publishedDate.slice(0, 10) : ''
    if (!/^https?:\/\//.test(url) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) continue
    if (date < window.start || date > window.end) continue
    const hl = Array.isArray(r.highlights) ? r.highlights.filter((h) => typeof h === 'string').join(' … ') : ''
    out.push({
      n: out.length + 1,
      title: typeof r.title === 'string' && r.title ? decodeEntities(r.title).slice(0, 200) : url,
      url,
      publishedDate: date,
      snippet: decodeEntities(hl).slice(0, 600),
    })
    if (out.length >= max) break
  }
  return out
}

export interface BtcSnapshot {
  status: 'current' | 'skipped' | 'unavailable'
  usd: number | null
  fetchedAt: string | null
  note: string
}

/** Pull a USD price out of the Coinbase response without guessing beyond known shapes. */
export function parseBtcUsd(data: unknown): number | null {
  const d = data as Record<string, unknown> | null
  const candidates = [d?.price, d?.amount, (d?.data as Record<string, unknown> | undefined)?.amount, d?.usd]
  for (const c of candidates) {
    const v = typeof c === 'string' ? Number(c) : c
    if (typeof v === 'number' && Number.isFinite(v) && v > 0) return v
  }
  return null
}

/** Compact, numbers-only view of the deterministic analysis for the model. */
export function metricsForModel(a: Analysis) {
  const ep = (e: Analysis['target']) => ({
    id: e.id,
    kind: e.kind,
    status: e.status,
    peakDate: e.peakDate,
    lowDate: e.lowDate,
    peakToLowLossPct: +(e.peakToLowLoss * 100).toFixed(2),
    currentLossPct: e.currentLoss === null ? null : +(e.currentLoss * 100).toFixed(2),
    maxSeverity: e.maxSeverity,
    sessionsObserved: e.sessionsObserved,
    sessionsToLow: e.sessionsToLow,
    sessionsToRecovery: e.sessionsToRecovery,
    recoveryDate: e.recoveryDate,
  })
  return {
    index: a.series.label,
    dataThrough: a.coverage.lastDate,
    cutoff: a.coverage.cutoff,
    target: ep(a.target),
    comparisons: a.lines.filter((l) => !l.isTarget).map((l) => ({ ...ep({ ...l.episode, label: l.label }), confirmedRallies: l.rallySummary.confirmedCount })),
    similarityTop: a.similarity.results
      .filter((s) => s.eligible)
      .slice(0, 5)
      .map((s) => ({ episode: s.label, score: +s.score!.toFixed(1), horizonSessions: s.horizon })),
    // Events are listed once per episode window; the model saw them as duplicates in a real run.
    verifiedEventsInWindow: [...new Map(a.events.map((e) => [e.id, { date: e.eventDate, title: e.title }])).values()],
  }
}

export const SYSTEM_PROMPT = `You are a careful market-cycle research assistant.
Use ONLY the JSON you are given. Never invent numbers, dates, events, or sources.
Do not forecast prices, do not give investment advice, and do not claim causation from co-timing.
Cite evidence only by its number n from the "evidence" list; never write URLs.
If evidence is missing or weak, say so under "unknowns".
Reply with ONE JSON object and nothing else, with exactly these keys:
{"headline": string (<= 120 chars),
 "summary": string (<= 700 chars),
 "historicalComparison": string[] (<= 4 items, each grounded in the metrics),
 "supportingEvidence": [{"point": string, "sources": number[]}] (<= 4),
 "contraryEvidence": [{"point": string, "sources": number[]}] (<= 4),
 "unknowns": string[] (<= 4)}`

export function buildUserMessage(a: Analysis, evidence: EvidenceItem[], btc: BtcSnapshot): string {
  return JSON.stringify({
    task: 'Compare the target drawdown episode with history using the metrics, and weigh the dated evidence. Evidence published after the cutoff has been removed.',
    metrics: metricsForModel(a),
    evidence: evidence.map(({ n, title, publishedDate, snippet }) => ({ n, title, publishedDate, snippet })),
    bitcoin:
      btc.status === 'current'
        ? { note: 'Current spot price at report time. NOT historical; do not treat as evidence about the past.', usd: btc.usd }
        : { note: btc.note },
  })
}

/** Text out of an Anthropic Messages response (or an OpenAI-style one, defensively). */
export function extractText(data: unknown): string {
  const d = data as Record<string, unknown> | null
  if (Array.isArray(d?.content)) {
    return (d!.content as Array<Record<string, unknown>>).map((c) => (typeof c.text === 'string' ? c.text : '')).join('')
  }
  const choice = Array.isArray(d?.choices) ? (d!.choices as Array<Record<string, unknown>>)[0] : undefined
  const msg = choice?.message as Record<string, unknown> | undefined
  return typeof msg?.content === 'string' ? msg.content : ''
}

export interface ReportPoint {
  point: string
  sources: number[]
}
export interface ResearchReport {
  headline: string
  summary: string
  historicalComparison: string[]
  supportingEvidence: ReportPoint[]
  contraryEvidence: ReportPoint[]
  unknowns: string[]
  droppedCitations: number
  /** Points the model made without any valid citation (review P1 #8): shown apart, never as evidence. */
  uncitedObservations: string[]
  /** Percentages in the text found neither in the computed metrics nor in the retrieved sources. */
  unverifiedNumbers: string[]
}

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const strList = (v: unknown, n: number, max: number) =>
  Array.isArray(v) ? v.map((x) => str(x, max)).filter(Boolean).slice(0, n) : []

const NUMBER_RE = /\d+(?:[.,]\d+)*/g
/** Every number in a value: numeric leaves of objects plus numbers written inside strings. */
export function numbersIn(value: unknown): number[] {
  if (typeof value === 'number') return Number.isFinite(value) ? [Math.abs(value)] : []
  if (typeof value === 'string') return (value.match(NUMBER_RE) ?? []).map((s) => Number(s.replace(/,/g, '')))
  if (Array.isArray(value)) return value.flatMap(numbersIn)
  if (value && typeof value === 'object') return Object.values(value).flatMap(numbersIn)
  return []
}

/** Percentages written in `texts` that match no allowed number within 0.1. */
export function unverifiedPercentages(texts: string[], allowed: number[]): string[] {
  const out = new Set<string>()
  for (const t of texts) {
    for (const m of t.matchAll(/(\d+(?:\.\d+)?)\s?%/g)) {
      const v = Number(m[1])
      if (!allowed.some((a) => Math.abs(a - v) <= 0.1)) out.add(`${m[1]}%`)
    }
  }
  return [...out]
}

/**
 * Parse the model's JSON. Citations must point at retrieved evidence; points with no valid
 * citation become uncited observations; percentages are checked against `allowedNumbers`
 * (computed metrics + numbers in the retrieved sources).
 */
export function validateReport(text: string, evidenceCount: number, allowedNumbers: number[] = []): ResearchReport | null {
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start < 0 || end <= start) return null
  let raw: Record<string, unknown>
  try {
    raw = JSON.parse(text.slice(start, end + 1))
  } catch {
    return null
  }
  let dropped = 0
  const uncited: string[] = []
  const points = (v: unknown): ReportPoint[] =>
    (Array.isArray(v) ? v : [])
      .slice(0, 4)
      .map((p: Record<string, unknown>) => {
        const all = Array.isArray(p?.sources) ? p.sources : []
        const ok = all.filter((s): s is number => Number.isInteger(s) && s >= 1 && s <= evidenceCount)
        dropped += all.length - ok.length
        return { point: str(p?.point, 400), sources: [...new Set(ok)] }
      })
      .filter((p) => {
        if (!p.point) return false
        if (p.sources.length === 0) uncited.push(p.point)
        return p.sources.length > 0
      })
  const report: ResearchReport = {
    headline: str(raw.headline, 160),
    summary: str(raw.summary, 900),
    historicalComparison: strList(raw.historicalComparison, 4, 400),
    supportingEvidence: points(raw.supportingEvidence),
    contraryEvidence: points(raw.contraryEvidence),
    unknowns: strList(raw.unknowns, 4, 300),
    droppedCitations: dropped,
    uncitedObservations: uncited,
    unverifiedNumbers: [],
  }
  report.unverifiedNumbers = unverifiedPercentages(
    [report.headline, report.summary, ...report.historicalComparison, ...report.supportingEvidence.map((p) => p.point), ...report.contraryEvidence.map((p) => p.point), ...uncited],
    allowedNumbers,
  )
  return report.headline || report.summary ? report : null
}
