/** Phase 1 regression tests: drawdown profile and rally context. Synthetic fixtures only. */
import { describe, expect, it } from 'vitest'
import { drawdownProfile, drawdownVelocity, timeToLevels, worstRollingReturns } from './drawdown'
import { detectEpisodes } from './episodes'
import { rallyContext } from './rally-context'
import { detectRallies } from './rallies'
import { applyCutoff } from './series'
import type { Observation } from './types'

function series(values: number[]): Observation[] {
  const d0 = Date.parse('2000-01-03T00:00:00Z')
  return values.map((close, i) => ({ date: new Date(d0 + i * 86_400_000).toISOString().slice(0, 10), close }))
}

describe('time to drawdown levels', () => {
  // peak 100 at index 0; crosses 10% at 2, 20% at 3, 30% at 4, never 50%
  const obs = series([100, 95, 90, 80, 69, 75, 100])
  const e = detectEpisodes('T', obs).episodes[0]
  it('first close at or below each level; exact boundary counts', () => {
    expect(timeToLevels(obs, e).map((m) => m.sessions)).toEqual([2, 3, 4, null])
    expect(timeToLevels(obs, e)[0]).toMatchObject({ date: obs[2].date, calendarDays: 2 })
  })
  it('a cutoff before a level makes it unobservable (null), never estimated', () => {
    const cut = applyCutoff(obs, obs[3].date)
    const ec = detectEpisodes('T', cut).episodes[0]
    expect(timeToLevels(cut, ec).map((m) => m.sessions)).toEqual([2, 3, null, null])
  })
})

describe('worst rolling returns', () => {
  it('finds the worst n-session window inside the episode', () => {
    const obs = series([100, 98, 96, 70, 72, 74, 76, 78, 80, 82, 84, 86, 88, 90, 92, 94, 96, 98, 99, 99.5, 100])
    const e = detectEpisodes('T', obs).episodes[0]
    const [w5, w10, w20] = worstRollingReturns(obs, e)
    expect(w5.return).toBeCloseTo(74 / 100 - 1) // window 0→5
    expect(w5.startDate).toBe(obs[0].date)
    expect(w5.endDate).toBe(obs[5].date)
    expect(w10.return).toBeCloseTo(84 / 100 - 1) // window 0→10
    expect(w20.return).toBeCloseTo(0) // 0→20 is the only 20-session window
  })
  it('episode shorter than n gives null', () => {
    const obs = series([100, 70, 100])
    const e = detectEpisodes('T', obs).episodes[0]
    expect(worstRollingReturns(obs, e)[0].return).toBeNull()
  })
})

describe('velocity and acceleration', () => {
  it('pp per session per band; same-session band counts as one session', () => {
    const v = drawdownVelocity([
      { level: 0.1, sessions: 10, calendarDays: 0, date: '' },
      { level: 0.2, sessions: 12, calendarDays: 0, date: '' },
      { level: 0.3, sessions: 12, calendarDays: 0, date: '' },
      { level: 0.5, sessions: null, calendarDays: null, date: null },
    ])
    expect(v.map((b) => b.ppPerSession)).toEqual([1, 5, 10, null])
  })
  it('acceleration is the ratio of consecutive band velocities', () => {
    const obs = series([100, 95, 90, 85, 80, 70, 100])
    const e = detectEpisodes('T', obs).episodes[0]
    const p = drawdownProfile(obs, e)
    // 0→10: 2 sessions (5pp/s); 10→20: 2 sessions (5pp/s); 20→30: 1 session (10pp/s)
    expect(p.velocity.map((b) => b.ppPerSession)).toEqual([5, 5, 10, null])
    expect(p.acceleration.map((a) => a.ratio)).toEqual([1, 2, null])
  })
})

describe('rally context', () => {
  // SPEC fixture: 100,90,80,60,72,64,50,100 — confirmed 60→72, then a lower low 50, terminal 50→100
  const obs = series([100, 90, 80, 60, 72, 64, 50, 100])
  const e = detectEpisodes('T', obs).episodes[0]
  const rallies = detectRallies(obs, e, 0.1)
  const ctx = rallyContext(obs, e, rallies)
  it('preceding decline from the episode peak, subsequent decline to the next low', () => {
    expect(ctx[0].precedingDecline).toBeCloseTo(60 / 100 - 1)
    expect(ctx[0].subsequentDecline).toBeCloseTo(50 / 72 - 1)
    expect(ctx[0].nextLowDate).toBe(obs[6].date)
    expect(ctx[0].newLowFollows).toBe(true)
  })
  it('terminal rally: preceding decline from the prior rally high, no subsequent decline', () => {
    expect(ctx[1].precedingDecline).toBeCloseTo(50 / 72 - 1)
    expect(ctx[1].subsequentDecline).toBeNull()
    expect(ctx[1].newLowFollows).toBe(false) // episode recovered
  })
  it('open episode without a lower low yet: newLowFollows is null, not false', () => {
    const open = series([100, 60, 72, 64, 66])
    const eo = detectEpisodes('T', open).episodes[0]
    const c = rallyContext(open, eo, detectRallies(open, eo, 0.1))
    expect(c[0].newLowFollows).toBeNull()
    expect(c[0].subsequentDecline).toBeCloseTo(64 / 72 - 1)
  })
})
