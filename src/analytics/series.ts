import type { Observation } from './types'

export interface ParseResult {
  observations: Observation[]
  /** Rows dropped because the value was explicitly missing (blank or "."). */
  missing: number
  /** Rows rejected as malformed (bad date, non-finite, non-positive). */
  invalid: number
  /** Duplicate dates with an identical value (kept once). */
  duplicates: number
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

export function isIsoDate(value: unknown): value is string {
  if (typeof value !== 'string' || !ISO_DATE.test(value)) return false
  const d = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value
}

/**
 * Parse a FRED `fredgraph.csv` download (header `observation_date,<ID>`).
 * Sorts ascending, drops explicitly missing rows, rejects non-positive or
 * non-finite values and throws on conflicting duplicate dates. No padding,
 * no forward fill.
 */
export function parseFredCsv(text: string): ParseResult {
  const lines = text.split(/\r?\n/)
  const byDate = new Map<string, number>()
  let missing = 0
  let invalid = 0
  let duplicates = 0
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i].trim()
    if (!line) continue
    const [date, raw] = line.split(',')
    if (!isIsoDate(date)) {
      invalid++
      continue
    }
    const v = (raw ?? '').trim()
    if (v === '' || v === '.') {
      missing++
      continue
    }
    const close = Number(v)
    if (!Number.isFinite(close) || close <= 0) {
      invalid++
      continue
    }
    const prior = byDate.get(date)
    if (prior !== undefined) {
      if (prior !== close) throw new Error(`Conflicting duplicate observation on ${date}`)
      duplicates++
      continue
    }
    byDate.set(date, close)
  }
  const observations = [...byDate.entries()]
    .map(([date, close]) => ({ date, close }))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
  return { observations, missing, invalid, duplicates }
}

/** Keep observations with date <= cutoff (inclusive). */
export function applyCutoff(obs: Observation[], cutoff: string | null | undefined): Observation[] {
  if (!cutoff) return obs
  return obs.filter((o) => o.date <= cutoff)
}

/** Whole calendar days between two ISO dates (UTC). */
export function calendarDays(from: string, to: string): number {
  const a = Date.parse(`${from}T00:00:00Z`)
  const b = Date.parse(`${to}T00:00:00Z`)
  return Math.round((b - a) / 86_400_000)
}
