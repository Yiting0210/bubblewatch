/**
 * Series catalog and FRED data adapter (worker side).
 *
 * Prices are fetched at runtime from FRED's public CSV endpoint and cached in
 * the worker isolate; nothing is committed to the repository. NIKKEI225 is
 * tagged "Copyrighted: Citation required" on FRED, which permits display with
 * attribution to FRED and Nikkei Inc. Series tagged "pre-approval required"
 * (NASDAQCOM, SP500, DJIA, NASDAQ100) are intentionally NOT used.
 */

import { parseFredCsv } from '../analytics/series'
import type { Observation } from '../analytics/types'

export interface SeriesMeta {
  id: string
  label: string
  country: string
  kind: 'equity'
  unit: string
  frequency: 'daily'
  priceBasis: string
  sourceName: string
  sourceUrl: string
  sourceIdentifier: string
  csvUrl: string
  licenseNote: string
}

export const SERIES: SeriesMeta[] = [
  {
    id: 'NIKKEI225',
    label: 'Nikkei Stock Average (Nikkei 225)',
    country: 'Japan',
    kind: 'equity',
    unit: 'Index (price level, JPY)',
    frequency: 'daily',
    priceBasis: 'Daily close, price index (not total return)',
    sourceName: 'Nikkei Inc., retrieved from FRED, Federal Reserve Bank of St. Louis',
    sourceUrl: 'https://fred.stlouisfed.org/series/NIKKEI225',
    sourceIdentifier: 'FRED:NIKKEI225',
    csvUrl: 'https://fred.stlouisfed.org/graph/fredgraph.csv?id=NIKKEI225',
    licenseNote:
      'Copyrighted: citation required (FRED). Displayed with attribution to Nikkei Inc. and FRED for non-commercial research. Commercial redistribution needs separate licensing.',
  },
]

export interface LoadedSeries {
  meta: SeriesMeta
  observations: Observation[]
  missing: number
  invalid: number
  duplicates: number
  retrievedAt: string
}

const TTL_MS = 6 * 60 * 60 * 1000
const cache = new Map<string, { at: number; data: LoadedSeries }>()

export function findSeries(id: string): SeriesMeta | undefined {
  return SERIES.find((s) => s.id === id)
}

export async function loadSeries(meta: SeriesMeta): Promise<LoadedSeries> {
  const hit = cache.get(meta.id)
  if (hit && Date.now() - hit.at < TTL_MS) return hit.data
  const res = await fetch(meta.csvUrl, {
    headers: { Accept: 'text/csv,text/plain,*/*', 'User-Agent': 'BubbleWatch-research/0.1 (non-commercial)' },
  })
  if (!res.ok) throw new Error(`Source returned HTTP ${res.status} ${res.headers.get('server') ?? ''}`)
  const text = await res.text()
  if (!text.startsWith('observation_date,')) throw new Error('Unexpected source format')
  const parsed = parseFredCsv(text)
  if (parsed.observations.length < 1000) throw new Error('Source returned too few observations')
  const data: LoadedSeries = { meta, ...parsed, retrievedAt: new Date().toISOString() }
  cache.set(meta.id, { at: Date.now(), data })
  return data
}
