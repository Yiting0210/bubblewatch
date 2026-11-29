/**
 * Rally context (Phase 1): what came before and after each rally inside an episode.
 * Uses the existing detectRallies output; no change to rally detection.
 * As-of: values that need data after the episode end (recovery or cutoff) are null.
 */

import type { Episode, Observation, Rally } from './types'

export interface RallyContext {
  /** rally low / previous high - 1; previous high = episode peak or the prior rally's high. */
  precedingDecline: number
  /** next low / rally high - 1, next low = lowest close after the high and up to the next rally's low (or episode end). Null for ongoing/terminal rallies. */
  subsequentDecline: number | null
  nextLowDate: string | null
  /** A close below this rally's low occurred later in the episode: true; false only once the episode has recovered; otherwise null (not yet observable). */
  newLowFollows: boolean | null
}

export function rallyContext(obs: Observation[], e: Episode, rallies: Rally[]): RallyContext[] {
  return rallies.map((r, i) => {
    const prevHigh = i === 0 ? e.peakClose : rallies[i - 1].highClose
    let subsequentDecline: number | null = null
    let nextLowDate: string | null = null
    if (r.status === 'confirmed') {
      const until = i + 1 < rallies.length ? rallies[i + 1].lowIndex : e.endIndex
      let lo = r.highIndex + 1
      for (let k = r.highIndex + 1; k <= until; k++) if (obs[k].close < obs[lo].close) lo = k
      if (lo <= until) {
        subsequentDecline = obs[lo].close / r.highClose - 1
        nextLowDate = obs[lo].date
      }
    }
    let lowerLater = false
    for (let k = r.highIndex + 1; k <= e.endIndex; k++) {
      if (obs[k].close < r.lowClose) {
        lowerLater = true
        break
      }
    }
    return {
      precedingDecline: r.lowClose / prevHigh - 1,
      subsequentDecline,
      nextLowDate,
      newLowFollows: lowerLater ? true : e.status === 'recovered' ? false : null,
    }
  })
}
