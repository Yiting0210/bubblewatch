import type { Episode, Observation, Rally } from './types'

export const RALLY_THRESHOLDS = [0.05, 0.1, 0.15, 0.2] as const

/**
 * Threshold rally detection inside an episode (SPEC 4.2), from peak through
 * episode end (recovery or cutoff). Down mode tracks the lowest close; a close
 * >= low*(1+r) switches to up mode; a close <= high*(1-r) confirms the rally
 * low→high and resets the low to that close. A rally still in up mode at the
 * end is 'terminal' when the episode recovered, otherwise 'ongoing'.
 * Uses only observations up to the episode end — no look-ahead.
 */
export function detectRallies(obs: Observation[], episode: Episode, r: number): Rally[] {
  const rallies: Rally[] = []
  const start = episode.peakIndex
  const end = episode.endIndex
  let mode: 'down' | 'up' = 'down'
  let low = start
  let high = start
  let startConfirm = start

  const make = (endConfirm: number | null, status: Rally['status']): Rally => ({
    lowIndex: low,
    lowDate: obs[low].date,
    lowClose: obs[low].close,
    highIndex: high,
    highDate: obs[high].date,
    highClose: obs[high].close,
    startConfirmIndex: startConfirm,
    startConfirmDate: obs[startConfirm].date,
    endConfirmIndex: endConfirm,
    endConfirmDate: endConfirm === null ? null : obs[endConfirm].date,
    amplitude: obs[high].close / obs[low].close - 1,
    durationSessions: high - low,
    sessionsFromPeakToLow: low - start,
    sessionsFromPeakToConfirm: startConfirm - start,
    status,
  })

  for (let i = start + 1; i <= end; i++) {
    const c = obs[i].close
    if (mode === 'down') {
      if (c < obs[low].close) low = i
      else if (c >= obs[low].close * (1 + r)) {
        mode = 'up'
        high = i
        startConfirm = i
      }
    } else {
      if (c > obs[high].close) high = i
      else if (c <= obs[high].close * (1 - r)) {
        rallies.push(make(i, 'confirmed'))
        mode = 'down'
        low = i
      }
    }
  }
  if (mode === 'up') rallies.push(make(null, episode.status === 'recovered' ? 'terminal' : 'ongoing'))
  return rallies
}

export interface RallySummary {
  confirmedCount: number
  averageAmplitude: number | null
  maxAmplitude: number | null
  averageDuration: number | null
}

export function summarizeRallies(rallies: Rally[]): RallySummary {
  const confirmed = rallies.filter((x) => x.status === 'confirmed')
  if (confirmed.length === 0) {
    return { confirmedCount: 0, averageAmplitude: null, maxAmplitude: null, averageDuration: null }
  }
  const amps = confirmed.map((x) => x.amplitude)
  return {
    confirmedCount: confirmed.length,
    averageAmplitude: amps.reduce((s, a) => s + a, 0) / amps.length,
    maxAmplitude: Math.max(...amps),
    averageDuration: confirmed.reduce((s, x) => s + x.durationSessions, 0) / confirmed.length,
  }
}
