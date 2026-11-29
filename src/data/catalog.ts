/**
 * Series catalog and FRED data adapter (worker side).
 *
 * Prices come from a dated FRED snapshot taken at build time by
 * scripts/fetch-data.mjs into ./data (gitignored — never committed). The CSV is
 * imported into the worker bundle only, so it is not served as a public file.
 * (FRED answered live requests from Cloudflare Workers with HTTP 520, so the
 * runtime fetch path was replaced by this snapshot.)
 *
 * NIKKEI225 is tagged "Copyrighted: Citation required" on FRED, which permits
 * display with attribution to FRED and Nikkei Inc. Series tagged
 * "pre-approval required" (NASDAQCOM, SP500, DJIA, NASDAQ100) are NOT used.
 */

import { parseFredCsv } from '../analytics/series'
import type { Observation } from '../analytics/types'
import nikkeiCsv from '../../data/NIKKEI225.csv?raw'
import nikkeiMeta from '../../data/NIKKEI225.meta.json'

const SNAPSHOTS: Record<string, { csv: string; retrievedAt: string }> = {
  NIKKEI225: { csv: nikkeiCsv, retrievedAt: nikkeiMeta.retrievedAt },
}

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

const cache = new Map<string, LoadedSeries>()

export function findSeries(id: string): SeriesMeta | undefined {
  return SERIES.find((s) => s.id === id)
}

export async function loadSeries(meta: SeriesMeta): Promise<LoadedSeries> {
  const hit = cache.get(meta.id)
  if (hit) return hit
  const snap = SNAPSHOTS[meta.id]
  if (!snap) throw new Error('No data snapshot bundled for this series')
  if (!snap.csv.startsWith('observation_date,')) throw new Error('Unexpected source format')
  const parsed = parseFredCsv(snap.csv)
  if (parsed.observations.length < 1000) throw new Error('Snapshot has too few observations')
  const data: LoadedSeries = { meta, ...parsed, retrievedAt: snap.retrievedAt }
  cache.set(meta.id, data)
  return data
}
