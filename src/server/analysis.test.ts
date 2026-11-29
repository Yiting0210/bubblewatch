import { describe, expect, it } from 'vitest'
import { analyze, analyzeSchema, listEpisodes, RequestError } from './analysis'
import type { LoadedSeries } from '../data/catalog'
import { SERIES } from '../data/catalog'

/** Synthetic fixture (tests only): two 30% declines with recoveries, then an open decline. */
function fixture(): LoadedSeries {
  const values: number[] = []
  const leg = (from: number, depth: number, n: number) => {
    for (let i = 0; i < n; i++) values.push(from * (1 - (depth * i) / (n - 1)))
    for (let i = 1; i <= n; i++) values.push(from * (1 - depth) + ((from * 1.05 - from * (1 - depth)) * i) / n)
  }
  leg(100, 0.3, 40)
  leg(105, 0.3, 40)
  for (let i = 0; i < 40; i++) values.push(110.25 * (1 - 0.25 * (i / 39)))
  const d0 = Date.parse('2000-01-03T00:00:00Z')
  return {
    meta: SERIES[0],
    observations: values.map((close, i) => ({ date: new Date(d0 + i * 86_400_000).toISOString().slice(0, 10), close })),
    missing: 0,
    invalid: 0,
    duplicates: 0,
    retrievedAt: '2026-11-28T00:00:00.000Z',
  }
}

describe('analysis API', () => {
  const loaded = fixture()
  const eps = listEpisodes(loaded, null)

  it('detects episodes and exposes coverage', () => {
    expect(eps.episodes).toHaveLength(3)
    expect(eps.episodes[2].status).toBe('open')
    expect(eps.coverage.observations).toBe(loaded.observations.length)
  })

  it('rejects invalid requests', () => {
    const base = { seriesId: 'NIKKEI225', targetEpisodeId: 'x' }
    expect(analyzeSchema.safeParse({ ...base, preSessions: 77 }).success).toBe(false)
    expect(analyzeSchema.safeParse({ ...base, rallyThreshold: 0.12 }).success).toBe(false)
    expect(analyzeSchema.safeParse({ ...base, cutoff: '2020-02-30' }).success).toBe(false)
    expect(analyzeSchema.safeParse({ ...base, episodeIds: Array(9).fill('a') }).success).toBe(false)
    expect(analyzeSchema.safeParse({ ...base, ownerId: 'evil' }).success).toBe(false)
    expect(analyzeSchema.safeParse(base).success).toBe(true)
  })

  it('unknown episode ids are 404', () => {
    const req = analyzeSchema.parse({ seriesId: 'NIKKEI225', targetEpisodeId: 'NIKKEI225:1999-01-01' })
    expect(() => analyze(loaded, req)).toThrow(RequestError)
  })

  it('target never has points after cutoff; changing threshold changes rallies only', () => {
    const target = eps.episodes[2]
    const cutoff = loaded.observations[target.peakIndex + 35].date
    const req = analyzeSchema.parse({ seriesId: 'NIKKEI225', targetEpisodeId: target.id, episodeIds: [eps.episodes[0].id], cutoff })
    const r = analyze(loaded, req)
    const tl = r.lines.find((l) => l.isTarget)!
    expect(tl.points.every((p) => p.date <= cutoff)).toBe(true)
    expect(r.similarity.results.find((s) => s.candidateId === eps.episodes[0].id)?.horizon).toBe(35)
    const r2 = analyze(loaded, { ...req, rallyThreshold: 0.2 })
    expect(r2.target.peakToLowLoss).toBe(r.target.peakToLowLoss)
  })

  it('cutoff before series start is rejected', () => {
    expect(() => listEpisodes(loaded, '1990-01-01')).toThrow(RequestError)
  })
})
