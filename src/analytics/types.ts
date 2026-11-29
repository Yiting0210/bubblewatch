/** Shared analytics types. Pure data — no platform imports. */

export interface Observation {
  /** ISO date YYYY-MM-DD (UTC trading date as published by the source). */
  date: string
  /** Daily closing value, finite and > 0 for equity indices. */
  close: number
}

export type Severity = 'normal' | 'correction' | 'bear' | 'severe' | 'crisis' | 'extreme'

export interface Episode {
  /** Stable id: `${seriesId}:${peakDate}`. */
  id: string
  kind: 'confirmed' | 'pullback'
  status: 'recovered' | 'open'
  peakIndex: number
  peakDate: string
  peakClose: number
  /** First close <= 80% of peak; null for an unconfirmed pullback. */
  confirmIndex: number | null
  confirmDate: string | null
  lowIndex: number
  lowDate: string
  lowClose: number
  recoveryIndex: number | null
  recoveryDate: string | null
  /** Index of the last observation belonging to the episode (recovery or cutoff). */
  endIndex: number
  endDate: string
  /** 1 - low/peak. */
  peakToLowLoss: number
  /** max(0, 1 - lastClose/peak) for open episodes; null once recovered. */
  currentLoss: number | null
  /** Running-peak maximum drawdown over peak..end. */
  maxDrawdown: number
  maxSeverity: Severity
  currentSeverity: Severity | null
  sessionsToLow: number
  calendarDaysToLow: number
  sessionsToRecovery: number | null
  calendarDaysToRecovery: number | null
  sessionsLowToRecovery: number | null
  calendarDaysLowToRecovery: number | null
  /** Sessions from peak to the episode end (recovery or last observation). */
  sessionsObserved: number
  /** Annualized sample std of daily log returns over peak..end; null if < 2 returns. */
  volatility: number | null
  /** True when the peak is the first observation (decline may have begun earlier). */
  leftEdgeIncomplete: boolean
}

export interface Rally {
  lowIndex: number
  lowDate: string
  lowClose: number
  highIndex: number
  highDate: string
  highClose: number
  /** Session where close first rose >= low*(1+r). */
  startConfirmIndex: number
  startConfirmDate: string
  /** Session where close fell <= high*(1-r); null for ongoing/terminal rallies. */
  endConfirmIndex: number | null
  endConfirmDate: string | null
  amplitude: number
  durationSessions: number
  sessionsFromPeakToLow: number
  sessionsFromPeakToConfirm: number
  status: 'confirmed' | 'ongoing' | 'terminal'
}

export interface AlignedPoint {
  offset: number
  date: string
  close: number
  normalized: number
}

export interface SimilarityResult {
  candidateId: string
  eligible: boolean
  reason: string | null
  horizon: number | null
  d1: number | null
  d2: number | null
  d3: number | null
  distance: number | null
  score: number | null
}
