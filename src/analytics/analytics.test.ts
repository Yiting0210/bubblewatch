import { describe, expect, it } from 'vitest'
import { alignEpisode, priceSimilarity } from './compare'
import { annualizedVolatility, detectEpisodes, maxDrawdown, severityOf } from './episodes'
import { detectRallies, summarizeRallies } from './rallies'
import { applyCutoff, parseFredCsv } from './series'
import type { Observation } from './types'

/** Synthetic test fixture only — never used in production. */
function series(values: number[], start = '2000-01-03'): Observation[] {
  const d0 = Date.parse(`${start}T00:00:00Z`)
  return values.map((close, i) => ({ date: new Date(d0 + i * 86_400_000).toISOString().slice(0, 10), close }))
}

describe('SPEC fixture 100,90,80,60,72,64,50,100', () => {
  const obs = series([100, 90, 80, 60, 72, 64, 50, 100])
  const { episodes, latestPullback } = detectEpisodes('T', obs)

  it('confirms at 80, low 50, recovery at 100, 50% loss', () => {
    expect(episodes).toHaveLength(1)
    const e = episodes[0]
    expect(e.peakIndex).toBe(0)
    expect(obs[e.confirmIndex!].close).toBe(80)
    expect(e.lowClose).toBe(50)
    expect(e.lowIndex).toBe(6)
    expect(e.recoveryIndex).toBe(7)
    expect(e.status).toBe('recovered')
    expect(e.peakToLowLoss).toBeCloseTo(0.5)
    expect(e.maxSeverity).toBe('crisis')
    expect(e.currentLoss).toBeNull()
    expect(e.sessionsToLow).toBe(6)
    expect(e.sessionsToRecovery).toBe(7)
    expect(e.sessionsLowToRecovery).toBe(1)
    expect(e.leftEdgeIncomplete).toBe(true)
    expect(latestPullback?.peakIndex).toBe(7)
  })

  it('10% threshold: confirmed 60→72 rally and terminal recovery rally', () => {
    const rallies = detectRallies(obs, episodes[0], 0.1)
    expect(rallies).toHaveLength(2)
    expect(rallies[0]).toMatchObject({ lowClose: 60, highClose: 72, status: 'confirmed', endConfirmIndex: 5 })
    expect(rallies[0].amplitude).toBeCloseTo(0.2)
    expect(rallies[1]).toMatchObject({ lowClose: 50, highClose: 100, status: 'terminal', endConfirmIndex: null })
    const s = summarizeRallies(rallies)
    expect(s.confirmedCount).toBe(1)
    expect(s.maxAmplitude).toBeCloseTo(0.2)
  })
})

describe('episode boundaries', () => {
  it('exactly 20% below peak confirms', () => {
    expect(detectEpisodes('T', series([100, 90, 80])).episodes).toHaveLength(1)
  })
  it('19.99% does not confirm; reported as pullback', () => {
    const r = detectEpisodes('T', series([100, 90, 80.01]))
    expect(r.episodes).toHaveLength(0)
    expect(r.latestPullback?.peakToLowLoss).toBeCloseTo(0.1999)
    expect(r.latestPullback?.kind).toBe('pullback')
  })
  it('equal highs choose the latest peak before decline', () => {
    const r = detectEpisodes('T', series([100, 95, 100, 70, 101]))
    expect(r.episodes[0].peakIndex).toBe(2)
  })
  it('ongoing cycle stays open with current loss and no recovery', () => {
    const r = detectEpisodes('T', series([100, 70, 75, 85]))
    const e = r.episodes[0]
    expect(e.status).toBe('open')
    expect(e.recoveryDate).toBeNull()
    expect(e.sessionsToRecovery).toBeNull()
    expect(e.currentLoss).toBeCloseTo(0.15)
    expect(e.currentSeverity).toBe('correction')
    expect(e.peakToLowLoss).toBeCloseTo(0.3)
    expect(r.latestPullback).toBeNull()
  })
  it('no bear market gives zero episodes', () => {
    expect(detectEpisodes('T', series([100, 101, 95, 102, 99])).episodes).toHaveLength(0)
  })
  it('recovery restarts scanning at the recovery session', () => {
    const r = detectEpisodes('T', series([100, 75, 100, 110, 85, 120]))
    expect(r.episodes.map((e) => e.peakIndex)).toEqual([0, 3])
    expect(r.episodes[1].recoveryIndex).toBe(5)
  })
  it('first tie wins for the observed low', () => {
    const e = detectEpisodes('T', series([100, 60, 70, 60, 100])).episodes[0]
    expect(e.lowIndex).toBe(1)
  })
  it('cutoff turns a recovered episode into an open one (no future data)', () => {
    const obs = series([100, 90, 80, 60, 72, 64, 50, 100])
    const cut = applyCutoff(obs, obs[4].date)
    const e = detectEpisodes('T', cut).episodes[0]
    expect(e.status).toBe('open')
    expect(e.lowClose).toBe(60)
    expect(e.endIndex).toBe(4)
    const rallies = detectRallies(cut, e, 0.1)
    expect(rallies).toHaveLength(1)
    expect(rallies[0].status).toBe('ongoing')
  })
})

describe('rallies', () => {
  it('zero rallies gives N/A summary', () => {
    const obs = series([100, 80, 70, 65])
    const e = detectEpisodes('T', obs).episodes[0]
    const rallies = detectRallies(obs, e, 0.1)
    expect(rallies).toHaveLength(0)
    expect(summarizeRallies(rallies)).toEqual({ confirmedCount: 0, averageAmplitude: null, maxAmplitude: null, averageDuration: null })
  })
  it('a larger threshold finds fewer rallies', () => {
    const obs = series([100, 60, 67, 60, 80, 70, 100])
    const e = detectEpisodes('T', obs).episodes[0]
    expect(detectRallies(obs, e, 0.1).filter((r) => r.status === 'confirmed')).toHaveLength(2)
    expect(detectRallies(obs, e, 0.2).filter((r) => r.status === 'confirmed')).toHaveLength(0)
  })
})

describe('metrics', () => {
  it('severity bands', () => {
    expect(severityOf(0.0999)).toBe('normal')
    expect(severityOf(0.1)).toBe('correction')
    expect(severityOf(0.2)).toBe('bear')
    expect(severityOf(0.3)).toBe('severe')
    expect(severityOf(0.5)).toBe('crisis')
    expect(severityOf(0.7)).toBe('extreme')
  })
  it('running-peak max drawdown', () => {
    expect(maxDrawdown([100, 120, 90, 130, 117])).toBeCloseTo(0.25)
  })
  it('volatility needs at least 2 returns', () => {
    expect(annualizedVolatility([100, 101])).toBeNull()
    expect(annualizedVolatility([100, 100, 100])).toBe(0)
  })
})

describe('parseFredCsv', () => {
  it('sorts, drops missing, rejects invalid', () => {
    const r = parseFredCsv('observation_date,X\n2020-01-03,3\n2020-01-01,1\n2020-01-02,\n2020-01-06,.\n2020-02-30,5\n2020-01-07,-1\n2020-01-03,3\n')
    expect(r.observations.map((o) => o.date)).toEqual(['2020-01-01', '2020-01-03'])
    expect(r.missing).toBe(2)
    expect(r.invalid).toBe(2)
    expect(r.duplicates).toBe(1)
  })
  it('throws on conflicting duplicates', () => {
    expect(() => parseFredCsv('d,X\n2020-01-01,1\n2020-01-01,2\n')).toThrow()
  })
})

describe('alignment and similarity', () => {
  // Two identical 30-session declines, separated by a recovery.
  const leg = Array.from({ length: 30 }, (_, i) => 100 - i * 1.5) // 100 → 56.5
  const values = [...leg, 100, ...leg.map((v) => v * 1.2)]
  const obs = series(values)
  const { episodes } = detectEpisodes('T', obs)

  it('aligns by session offset and normalizes to 100 at peak; no points past cutoff', () => {
    const pts = alignEpisode(obs, episodes[1], 5, 500)
    expect(pts.find((p) => p.offset === 0)?.normalized).toBe(100)
    expect(pts[pts.length - 1].date).toBe(obs[obs.length - 1].date)
    expect(pts[0].offset).toBe(-5)
  })
  it('identical paths score 100', () => {
    const s = priceSimilarity(obs, episodes[1], episodes[0], 500)
    expect(s.eligible).toBe(true)
    expect(s.horizon).toBe(29)
    expect(s.score).toBeCloseTo(100)
  })
  it('insufficient horizon is N/A, not zero', () => {
    const s = priceSimilarity(obs, episodes[1], episodes[0], 10)
    expect(s.eligible).toBe(false)
    expect(s.score).toBeNull()
  })
  it('self and later candidates are excluded', () => {
    expect(priceSimilarity(obs, episodes[1], episodes[1], 500).eligible).toBe(false)
    expect(priceSimilarity(obs, episodes[0], episodes[1], 500).eligible).toBe(false)
  })
  it('a candidate whose window reaches the target peak is excluded (review P1 #9)', () => {
    // candidate peak 0, target peak 31: H=29 ends at 29 < 31 (ok); H=31 would touch the target peak
    expect(priceSimilarity(obs, episodes[1], episodes[0], 29).eligible).toBe(true)
    const longer = series([...leg, 100, ...leg.map((v) => v * 1.2), ...Array.from({ length: 10 }, () => 60)])
    const [c, t] = detectEpisodes('T', longer).episodes
    const r = priceSimilarity(longer, t, c, 500)
    expect(r.eligible).toBe(false)
    expect(r.reason).toMatch(/overlaps the target/)
  })
  it('mutating candidate data beyond H leaves the score unchanged', () => {
    const tgt = series([...leg, 100, ...leg.map((v) => v * 1.2), 40, 30, 20])
    const base = detectEpisodes('T', tgt).episodes
    const H = 25
    const a = priceSimilarity(tgt, base[1], base[0], H)
    const mutated = tgt.map((o, i) => (i > base[0].peakIndex + H && i < 30 ? { ...o, close: o.close * 0.5 } : o))
    const b = priceSimilarity(mutated, detectEpisodes('T', mutated).episodes.at(-1)!, detectEpisodes('T', mutated).episodes[0], H)
    expect(a.horizon).toBe(H)
    expect(b.score).toBeCloseTo(a.score!)
  })
})
