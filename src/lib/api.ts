/** Typed client for the public research API (src/server/research-routes.ts). */

import type { analyze, AnalyzeRequest, listEpisodes } from '../server/analysis'
import type { SeriesMeta } from '../data/catalog'

export type AnalysisResponse = ReturnType<typeof analyze>
export type EpisodesResponse = ReturnType<typeof listEpisodes>
export type AnalysisParams = Omit<AnalyzeRequest, never>
export interface SeriesResponse {
  series: Omit<SeriesMeta, 'csvUrl'>[]
  controls: {
    windows: number[]
    rallyThresholds: number[]
    maxEpisodes: number
    defaults: { preSessions: number; postSessions: number; rallyThreshold: number }
  }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, init)
  let body: unknown = null
  try {
    body = await res.json()
  } catch {
    // fall through
  }
  if (!res.ok) {
    const msg = (body as { error?: { message?: string } } | null)?.error?.message ?? `Request failed (HTTP ${res.status})`
    throw new Error(msg)
  }
  return body as T
}

export const api = {
  series: () => call<SeriesResponse>('/api/series'),
  episodes: (seriesId: string, cutoff: string | null) =>
    call<EpisodesResponse>(
      `/api/episodes?seriesId=${encodeURIComponent(seriesId)}${cutoff ? `&cutoff=${encodeURIComponent(cutoff)}` : ''}`,
    ),
  analyze: (params: AnalysisParams) =>
    call<AnalysisResponse>('/api/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    }),
}

export const pct = (v: number | null | undefined, digits = 1) =>
  v === null || v === undefined ? 'N/A' : `${(v * 100).toFixed(digits)}%`
export const num = (v: number | null | undefined, digits = 0) =>
  v === null || v === undefined ? 'N/A' : v.toLocaleString('en-US', { maximumFractionDigits: digits, minimumFractionDigits: digits })
