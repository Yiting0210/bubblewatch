import { calendarDays } from './series'
import type { Episode, Observation, Severity } from './types'

/** Drawdown required to confirm a bear episode (20%). */
export const CONFIRM_LOSS = 0.2

/**
 * Custom severity bands on a positive loss fraction. Not universal market
 * definitions: [0,10) normal, [10,20) correction, [20,30) bear,
 * [30,50) severe, [50,70) crisis, >=70 extreme.
 */
export function severityOf(loss: number): Severity {
  const pct = loss * 100
  if (pct < 10) return 'normal'
  if (pct < 20) return 'correction'
  if (pct < 30) return 'bear'
  if (pct < 50) return 'severe'
  if (pct < 70) return 'crisis'
  return 'extreme'
}

/** Running-peak maximum drawdown: max over i of (1 - close_i / max(close_0..i)). */
export function maxDrawdown(closes: number[]): number {
  let peak = -Infinity
  let mdd = 0
  for (const c of closes) {
    if (c > peak) peak = c
    const dd = 1 - c / peak
    if (dd > mdd) mdd = dd
  }
  return mdd
}

/** Annualized sample standard deviation of daily log returns; null if < 2 returns. */
export function annualizedVolatility(closes: number[]): number | null {
  if (closes.length < 3) return null
  const rets: number[] = []
  for (let i = 1; i < closes.length; i++) rets.push(Math.log(closes[i] / closes[i - 1]))
  const mean = rets.reduce((s, r) => s + r, 0) / rets.length
  const variance = rets.reduce((s, r) => s + (r - mean) ** 2, 0) / (rets.length - 1)
  return Math.sqrt(variance) * Math.sqrt(252)
}

function buildEpisode(
  seriesId: string,
  obs: Observation[],
  kind: Episode['kind'],
  peakIndex: number,
  confirmIndex: number | null,
  lowIndex: number,
  recoveryIndex: number | null,
): Episode {
  const peak = obs[peakIndex]
  const low = obs[lowIndex]
  const endIndex = recoveryIndex ?? obs.length - 1
  const end = obs[endIndex]
  const window = obs.slice(peakIndex, endIndex + 1).map((o) => o.close)
  const peakToLowLoss = 1 - low.close / peak.close
  const open = recoveryIndex === null
  const currentLoss = open ? Math.max(0, 1 - end.close / peak.close) : null
  const recovery = recoveryIndex === null ? null : obs[recoveryIndex]
  return {
    id: `${seriesId}:${peak.date}`,
    kind,
    status: open ? 'open' : 'recovered',
    peakIndex,
    peakDate: peak.date,
    peakClose: peak.close,
    confirmIndex,
    confirmDate: confirmIndex === null ? null : obs[confirmIndex].date,
    lowIndex,
    lowDate: low.date,
    lowClose: low.close,
    recoveryIndex,
    recoveryDate: recovery?.date ?? null,
    endIndex,
    endDate: end.date,
    peakToLowLoss,
    currentLoss,
    maxDrawdown: maxDrawdown(window),
    maxSeverity: severityOf(peakToLowLoss),
    currentSeverity: currentLoss === null ? null : severityOf(currentLoss),
    sessionsToLow: lowIndex - peakIndex,
    calendarDaysToLow: calendarDays(peak.date, low.date),
    sessionsToRecovery: recoveryIndex === null ? null : recoveryIndex - peakIndex,
    calendarDaysToRecovery: recovery ? calendarDays(peak.date, recovery.date) : null,
    sessionsLowToRecovery: recoveryIndex === null ? null : recoveryIndex - lowIndex,
    calendarDaysLowToRecovery: recovery ? calendarDays(low.date, recovery.date) : null,
    sessionsObserved: endIndex - peakIndex,
    volatility: annualizedVolatility(window),
    leftEdgeIncomplete: peakIndex === 0,
  }
}

export interface DetectionResult {
  episodes: Episode[]
  /** Latest running peak to last close when no episode is open; null otherwise. */
  latestPullback: Episode | null
}

/**
 * Peak-to-recovery episode detection (SPEC 4.1). Observations must already be
 * cut off and sorted ascending. Equal highs move the peak to the latest one.
 * Once confirmed, the reference peak is frozen until the first close >= peak;
 * scanning restarts at that recovery session. Nested bear markets inside one
 * unrecovered episode are merged by design.
 */
export function detectEpisodes(seriesId: string, obs: Observation[]): DetectionResult {
  const episodes: Episode[] = []
  if (obs.length === 0) return { episodes, latestPullback: null }

  let peakIndex = 0
  let inEpisode = false
  let confirmIndex = -1
  let lowIndex = 0

  for (let i = 1; i < obs.length; i++) {
    const close = obs[i].close
    const peakClose = obs[peakIndex].close
    if (!inEpisode) {
      if (close >= peakClose) {
        peakIndex = i
      } else if (close <= (1 - CONFIRM_LOSS) * peakClose) {
        inEpisode = true
        confirmIndex = i
        // Every close since the peak was above 80% of peak, so this is the low so far.
        lowIndex = i
      }
    } else {
      if (close >= peakClose) {
        episodes.push(buildEpisode(seriesId, obs, 'confirmed', peakIndex, confirmIndex, lowIndex, i))
        inEpisode = false
        peakIndex = i
      } else if (close < obs[lowIndex].close) {
        lowIndex = i
      }
    }
  }

  if (inEpisode) {
    episodes.push(buildEpisode(seriesId, obs, 'confirmed', peakIndex, confirmIndex, lowIndex, null))
    return { episodes, latestPullback: null }
  }

  // Unconfirmed pullback from the latest running peak (may be 0%).
  let pbLow = peakIndex
  for (let i = peakIndex + 1; i < obs.length; i++) if (obs[i].close < obs[pbLow].close) pbLow = i
  const pullback = buildEpisode(seriesId, obs, 'pullback', peakIndex, null, pbLow, null)
  pullback.id = `${seriesId}:pullback:${obs[peakIndex].date}`
  return { episodes, latestPullback: pullback }
}
