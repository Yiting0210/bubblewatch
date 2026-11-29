/**
 * Series catalog and FRED data adapter (worker side).
 *
 * Prices come from a dated FRED snapshot taken at build time by
 * scripts/fetch-data.mjs into ./data (gitignored — never committed). The CSV is
 * imported into the worker bundle only, so it is not served as a public file.
 * (FRED answered live requests from Cloudflare Workers with HTTP 520, so the
 * runtime fetch path was replaced by this snapshot.)
 *
 * Licensing (FRED legal page, checked 2026-11-28):
 *  - NASDAQCOM: "Copyrighted: Pre-approval required". Without the copyright
 *    holder's written permission it "may only be used for non-commercial
 *    educational or personal use". Used here on that basis by the applicant's
 *    decision (non-commercial assessment/research demo); any other use needs
 *    a Nasdaq license.
 *  - SP500: same tag and allowance as NASDAQCOM; FRED only carries ~10 years.
 *  - NIKKEI225: "Copyrighted: Citation required" — display with attribution.
 */

import { parseFredCsv } from '../analytics/series'
import type { Observation } from '../analytics/types'
import nasdaqCsv from '../../data/NASDAQCOM.csv?raw'
import nasdaqMeta from '../../data/NASDAQCOM.meta.json'
import sp500Csv from '../../data/SP500.csv?raw'
import sp500Meta from '../../data/SP500.meta.json'
import nikkeiCsv from '../../data/NIKKEI225.csv?raw'
import nikkeiMeta from '../../data/NIKKEI225.meta.json'

const SNAPSHOTS: Record<string, { csv: string; retrievedAt: string }> = {
  NASDAQCOM: { csv: nasdaqCsv, retrievedAt: nasdaqMeta.retrievedAt },
  SP500: { csv: sp500Csv, retrievedAt: sp500Meta.retrievedAt },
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
    id: 'NASDAQCOM',
    label: 'NASDAQ Composite Index',
    country: 'United States',
    kind: 'equity',
    unit: 'Index (price level, Feb 5, 1971 = 100)',
    frequency: 'daily',
    priceBasis: 'Daily close, price index (not total return)',
    sourceName: 'Nasdaq, Inc., retrieved from FRED, Federal Reserve Bank of St. Louis',
    sourceUrl: 'https://fred.stlouisfed.org/series/NASDAQCOM',
    sourceIdentifier: 'FRED:NASDAQCOM',
    csvUrl: 'https://fred.stlouisfed.org/graph/fredgraph.csv?id=NASDAQCOM',
    licenseNote:
      '© Nasdaq, Inc. FRED tag "Copyrighted: pre-approval required": without Nasdaq\'s permission, use is limited to non-commercial educational or personal use. Shown here for a non-commercial research/assessment demo only; no download is offered. Any other use requires a license from Nasdaq.',
  },
  {
    id: 'SP500',
    label: 'S&P 500 (FRED: last ~10 years only)',
    country: 'United States',
    kind: 'equity',
    unit: 'Index (price level)',
    frequency: 'daily',
    priceBasis: 'Daily close, price index (not total return)',
    sourceName: 'S&P Dow Jones Indices LLC, retrieved from FRED, Federal Reserve Bank of St. Louis',
    sourceUrl: 'https://fred.stlouisfed.org/series/SP500',
    sourceIdentifier: 'FRED:SP500',
    csvUrl: 'https://fred.stlouisfed.org/graph/fredgraph.csv?id=SP500',
    licenseNote:
      '© S&P Dow Jones Indices LLC. FRED tag "Copyrighted: pre-approval required": without the owner’s permission, use is limited to non-commercial educational or personal use. FRED publishes only about the last 10 years, so earlier cycles (2000, 2008) are unavailable for this index. Shown for a non-commercial research/assessment demo only.',
  },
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
