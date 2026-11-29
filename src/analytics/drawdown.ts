/**
 * Drawdown profile of one episode (Phase 1). Pure, as-of: `obs` is already cut at
 * the cutoff and the episode ends at recovery or at the last observation, so any
 * value that needs later data is null. Definitions: docs/METRICS.md.
 */

import { calendarDays } from './series'
import type { Episode, Observation } from './types'

export const MILESTONES = [0.1, 0.2, 0.3, 0.5] as const
export const ROLLING_WINDOWS = [5, 10, 20] as const

export interface Milestone {
  level: number
  /** Sessions from peak to the first close at or below (1 - level) * peak; null if not reached. */
  sessions: number | null
  calendarDays: number | null
  date: string | null
}

export interface RollingWorst {
  sessions: number
  /** Worst close[k+n] / close[k] - 1 inside the episode; null if the episode is shorter than n. */
  return: number | null
  startDate: string | null
  endDate: string | null
}

export interface VelocityBand {
  from: number
  to: number
  /** Percentage points of drawdown per session inside the band; null if `to` not reached. */
  ppPerSession: number | null
}

export interface DrawdownProfile {
  milestones: Milestone[]
  worstRolling: RollingWorst[]
  velocity: VelocityBand[]
  /** velocity[i+1] / velocity[i]; > 1 means the decline sped up. */
  acceleration: Array<{ from: string; to: string; ratio: number | null }>
}

export function timeToLevels(obs: Observation[], e: Episode): Milestone[] {
  return MILESTONES.map((level) => {
    const line = (1 - level) * e.peakClose
    for (let i = e.peakIndex; i <= e.endIndex; i++) {
      if (obs[i].close <= line) {
        return { level, sessions: i - e.peakIndex, calendarDays: calendarDays(e.peakDate, obs[i].date), date: obs[i].date }
      }
    }
    return { level, sessions: null, calendarDays: null, date: null }
  })
}

export function worstRollingReturns(obs: Observation[], e: Episode): RollingWorst[] {
  return ROLLING_WINDOWS.map((n) => {
    let worst: number | null = null
    let at = -1
    for (let k = e.peakIndex; k + n <= e.endIndex; k++) {
      const r = obs[k + n].close / obs[k].close - 1
      if (worst === null || r < worst) {
        worst = r
        at = k
      }
    }
    return worst === null
      ? { sessions: n, return: null, startDate: null, endDate: null }
      : { sessions: n, return: worst, startDate: obs[at].date, endDate: obs[at + n].date }
  })
}

/**
 * Speed per drawdown band (0→10, 10→20, 20→30, 30→50 %). A band crossed inside one
 * session counts as one session (it took at most one), so velocity stays finite.
 */
export function drawdownVelocity(milestones: Milestone[]): VelocityBand[] {
  const points = [{ level: 0, sessions: 0 as number | null }, ...milestones]
  const bands: VelocityBand[] = []
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]
    const b = points[i]
    const pp = Math.round(b.level * 100) - Math.round(a.level * 100) // whole points: (0.3-0.2)*100 is 9.999…
    bands.push({
      from: a.level,
      to: b.level,
      ppPerSession: a.sessions === null || b.sessions === null ? null : pp / Math.max(1, b.sessions - a.sessions),
    })
  }
  return bands
}

export function drawdownProfile(obs: Observation[], e: Episode): DrawdownProfile {
  const milestones = timeToLevels(obs, e)
  const velocity = drawdownVelocity(milestones)
  const pct = (x: number) => `${Math.round(x * 100)}%`
  const acceleration = velocity.slice(1).map((v, i) => {
    const prev = velocity[i]
    return {
      from: `${pct(prev.from)}–${pct(prev.to)}`,
      to: `${pct(v.from)}–${pct(v.to)}`,
      ratio: prev.ppPerSession && v.ppPerSession ? v.ppPerSession / prev.ppPerSession : null,
    }
  })
  return { milestones, worstRolling: worstRollingReturns(obs, e), velocity, acceleration }
}
