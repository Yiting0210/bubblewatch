/**
 * Request validation and analysis composition for the public research API.
 * Pure given a LoadedSeries — the HTTP layer only loads data and serializes.
 */

import { z } from 'zod'
import { alignEpisode, priceSimilarity, SIMILARITY_WEIGHTS, WINDOW_OPTIONS, MIN_HORIZON } from '../analytics/compare'
import { detectEpisodes } from '../analytics/episodes'
import { drawdownProfile } from '../analytics/drawdown'
import { rallyContext } from '../analytics/rally-context'
import { detectRallies, RALLY_THRESHOLDS, summarizeRallies } from '../analytics/rallies'
import { applyCutoff, isIsoDate } from '../analytics/series'
import type { Episode, Observation } from '../analytics/types'
import type { LoadedSeries } from '../data/catalog'
import { MACRO_EVENTS } from '../data/events'

export const MAX_EPISODES = 8

export class RequestError extends Error {
  constructor(
    public status: 400 | 404,
    message: string,
  ) {
    super(message)
  }
}

const windowSchema = z.number().int().refine((v) => (WINDOW_OPTIONS as readonly number[]).includes(v), {
  message: `must be one of ${WINDOW_OPTIONS.join(', ')}`,
})

export const analyzeSchema = z
  .object({
    seriesId: z.string().min(1).max(40),
    targetEpisodeId: z.string().min(1).max(80),
    episodeIds: z.array(z.string().min(1).max(80)).max(MAX_EPISODES).default([]),
    cutoff: z.string().refine(isIsoDate, { message: 'must be YYYY-MM-DD' }).nullable().default(null),
    preSessions: windowSchema.default(120),
    postSessions: windowSchema.default(500),
    rallyThreshold: z
      .number()
      .refine((v) => (RALLY_THRESHOLDS as readonly number[]).includes(v), {
        message: `must be one of ${RALLY_THRESHOLDS.join(', ')}`,
      })
      .default(0.1),
  })
  .strict()

export type AnalyzeRequest = z.infer<typeof analyzeSchema>

export const LIMITATIONS = [
  'Peak-to-recovery detection: an episode keeps its original peak until a close regains it, so nested bear markets inside an unrecovered decline are merged (e.g. NASDAQ 2000–2015 contains 2008; Nikkei 1989–2024 contains 2000 and 2008).',
  'An open episode\'s lowest observed close is not a proven final bottom.',
  'Daily closing prices only (price index, not total return); intraday extremes are ignored.',
  'Severity bands are custom research thresholds, not universal definitions.',
  'Similarity is a deterministic price-only heuristic, not a probability or forecast and not statistically calibrated.',
  'Events are context only; their timing alongside price moves is association, not causation.',
  'Missing source observations are dropped, never filled; FRED data can be revised.',
]

export function cutSeries(loaded: LoadedSeries, cutoff: string | null): Observation[] {
  const obs = loaded.observations
  if (cutoff !== null) {
    if (cutoff < obs[0].date) throw new RequestError(400, `cutoff precedes first observation ${obs[0].date}`)
  }
  return applyCutoff(obs, cutoff)
}

export function episodeLabel(e: Episode): string {
  if (e.kind === 'pullback') return `Latest peak ${e.peakDate} (unconfirmed pullback)`
  return `Peak ${e.peakDate}${e.status === 'open' ? ' (open)' : ''}`
}

function coverage(loaded: LoadedSeries, obs: Observation[], cutoff: string | null) {
  return {
    firstDate: obs[0].date,
    lastDate: obs[obs.length - 1].date,
    sourceLastDate: loaded.observations[loaded.observations.length - 1].date,
    observations: obs.length,
    droppedMissing: loaded.missing,
    rejectedInvalid: loaded.invalid,
    duplicateRows: loaded.duplicates,
    retrievedAt: loaded.retrievedAt,
    cutoff,
  }
}

export function listEpisodes(loaded: LoadedSeries, cutoff: string | null) {
  const obs = cutSeries(loaded, cutoff)
  const { episodes, latestPullback } = detectEpisodes(loaded.meta.id, obs)
  return {
    series: loaded.meta,
    coverage: coverage(loaded, obs, cutoff),
    episodes: episodes.map((e) => ({ ...e, label: episodeLabel(e) })),
    latestPullback: latestPullback ? { ...latestPullback, label: episodeLabel(latestPullback) } : null,
  }
}

export function analyze(loaded: LoadedSeries, req: AnalyzeRequest) {
  const obs = cutSeries(loaded, req.cutoff)
  const { episodes, latestPullback } = detectEpisodes(loaded.meta.id, obs)
  const all = latestPullback ? [...episodes, latestPullback] : episodes
  const byId = new Map(all.map((e) => [e.id, e]))

  const target = byId.get(req.targetEpisodeId)
  if (!target) throw new RequestError(404, `Unknown target episode ${req.targetEpisodeId} for this series and cutoff`)
  for (const id of req.episodeIds) {
    if (!byId.has(id)) throw new RequestError(404, `Unknown episode ${id} for this series and cutoff`)
  }
  const selected = [target, ...req.episodeIds.filter((id) => id !== target.id).map((id) => byId.get(id)!)]

  const lines = selected.map((e) => {
    const points = alignEpisode(obs, e, req.preSessions, req.postSessions)
    const rallies = detectRallies(obs, e, req.rallyThreshold)
    const context = rallyContext(obs, e, rallies)
    return {
      episodeId: e.id,
      label: episodeLabel(e),
      isTarget: e.id === target.id,
      episode: e,
      recoveryOffset: e.recoveryIndex === null ? null : e.recoveryIndex - e.peakIndex,
      // Phase 1 fields are added next to the existing ones; nothing existing changes.
      rallies: rallies.map((r, i) => ({ ...r, ...context[i] })),
      rallySummary: summarizeRallies(rallies),
      profile: drawdownProfile(obs, e),
      points,
    }
  })

  const events = lines.flatMap((line) => {
    if (line.points.length === 0) return []
    const from = line.points[0].date
    const to = line.points[line.points.length - 1].date
    return MACRO_EVENTS.filter(
      (ev) => ev.relatedMarkets.includes(loaded.meta.id) && ev.eventDate >= from && ev.eventDate <= to,
    ).map((ev) => {
      // First session on/after the event date (date-only approximation).
      const session = line.points.find((p) => p.date >= ev.eventDate)!
      return { ...ev, episodeId: line.episodeId, offset: session.offset, sessionDate: session.date }
    })
  })

  const similarity = episodes
    .filter((c) => c.id !== target.id)
    .map((c) => ({ ...priceSimilarity(obs, target, c, req.postSessions), label: episodeLabel(c) }))
    .sort((a, b) => {
      if (a.eligible !== b.eligible) return a.eligible ? -1 : 1
      return (b.score ?? -1) - (a.score ?? -1)
    })

  return {
    request: req,
    series: loaded.meta,
    coverage: coverage(loaded, obs, req.cutoff),
    target: { ...target, label: episodeLabel(target) },
    lines,
    events,
    similarity: {
      weights: SIMILARITY_WEIGHTS,
      minHorizon: MIN_HORIZON,
      results: similarity,
    },
    limitations: LIMITATIONS,
  }
}
