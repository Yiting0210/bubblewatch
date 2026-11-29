import type { AlignedPoint, Episode, Observation, SimilarityResult } from './types'

export const WINDOW_OPTIONS = [0, 30, 60, 120, 250, 500] as const

/**
 * Normalize an episode to 100 * close / peakClose, aligned by signed trading
 * session offset from the peak (SPEC 4.3). Offsets outside the available
 * observations (before series start or after cutoff) are omitted — the UI
 * renders them as gaps. Nothing is forward-filled or extrapolated.
 */
export function alignEpisode(
  obs: Observation[],
  episode: Episode,
  preSessions: number,
  postSessions: number,
): AlignedPoint[] {
  const points: AlignedPoint[] = []
  for (let k = -preSessions; k <= postSessions; k++) {
    const i = episode.peakIndex + k
    if (i < 0 || i >= obs.length) continue
    points.push({
      offset: k,
      date: obs[i].date,
      close: obs[i].close,
      normalized: (100 * obs[i].close) / episode.peakClose,
    })
  }
  return points
}

export const SIMILARITY_WEIGHTS = { path: 0.5, loss: 0.3, last: 0.2 } as const
export const MIN_HORIZON = 20

/**
 * Price-only similarity heuristic (SPEC 4.4). Not a probability and not
 * statistically calibrated. Horizon H = min(target sessions observed since
 * peak, postSessions); the candidate must have H sessions after its peak and
 * a peak before the target's peak. Both paths are compared only on offsets
 * 0..H, so candidate data beyond H can never change the score.
 */
export function priceSimilarity(
  obs: Observation[],
  target: Episode,
  candidate: Episode,
  postSessions: number,
): SimilarityResult {
  const base = { candidateId: candidate.id, horizon: null, d1: null, d2: null, d3: null, distance: null, score: null }
  if (candidate.id === target.id) return { ...base, eligible: false, reason: 'Same episode' }
  if (candidate.peakIndex >= target.peakIndex) {
    return { ...base, eligible: false, reason: 'Candidate peak does not precede target peak' }
  }
  const targetObserved = obs.length - 1 - target.peakIndex
  const H = Math.min(targetObserved, postSessions)
  if (H < MIN_HORIZON) {
    return { ...base, horizon: H, eligible: false, reason: `Horizon ${H} < ${MIN_HORIZON} sessions` }
  }
  if (candidate.peakIndex + H > obs.length - 1) {
    return { ...base, horizon: H, eligible: false, reason: `Candidate has fewer than ${H} sessions after peak` }
  }
  // Review P1 #9: the candidate's compared window (peak..peak+H) must end before the target's
  // peak, otherwise its path contains the start of the target's own decline.
  if (candidate.peakIndex + H >= target.peakIndex) {
    return { ...base, horizon: H, eligible: false, reason: `Candidate window (${H} sessions) overlaps the target episode` }
  }
  const tp = obs[target.peakIndex].close
  const cp = obs[candidate.peakIndex].close
  let sumAbs = 0
  let tMin = Infinity
  let cMin = Infinity
  for (let k = 0; k <= H; k++) {
    const t = obs[target.peakIndex + k].close / tp
    const c = obs[candidate.peakIndex + k].close / cp
    sumAbs += Math.abs(100 * t - 100 * c)
    if (t < tMin) tMin = t
    if (c < cMin) cMin = c
  }
  const d1 = sumAbs / (H + 1) / 100
  const d2 = Math.abs(1 - tMin - (1 - cMin))
  const d3 = Math.abs(obs[target.peakIndex + H].close / tp - obs[candidate.peakIndex + H].close / cp)
  const distance = SIMILARITY_WEIGHTS.path * d1 + SIMILARITY_WEIGHTS.loss * d2 + SIMILARITY_WEIGHTS.last * d3
  return {
    candidateId: candidate.id,
    eligible: true,
    reason: null,
    horizon: H,
    d1,
    d2,
    d3,
    distance,
    score: 100 * Math.max(0, 1 - distance),
  }
}
