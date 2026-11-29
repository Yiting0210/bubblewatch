/**
 * Public, read-only research API. All authoritative analytics run here on the
 * worker; the browser only renders the JSON.
 *
 *   GET  /api/series
 *   GET  /api/episodes?seriesId=&cutoff=
 *   POST /api/analyze
 */

import type { Context, Hono } from 'hono'
import { RALLY_THRESHOLDS } from '../analytics/rallies'
import { WINDOW_OPTIONS } from '../analytics/compare'
import { isIsoDate } from '../analytics/series'
import { findSeries, loadSeries, SERIES } from '../data/catalog'
import { analyze, analyzeSchema, listEpisodes, MAX_EPISODES, RequestError } from './analysis'
import type { AppContext } from '../../worker.js'

function fail(c: Context, status: 400 | 404 | 413 | 502, message: string) {
  return c.json({ error: { status, message } }, status)
}

async function loadOr502(c: Context, seriesId: string) {
  const meta = findSeries(seriesId)
  if (!meta) return { error: fail(c, 404, `Unknown seriesId ${seriesId}`) }
  try {
    return { loaded: await loadSeries(meta) }
  } catch (e) {
    console.error('series load failed', seriesId, String(e))
    return { error: fail(c, 502, `Data source unavailable for ${seriesId}. Try again later.`) }
  }
}

export function registerResearchRoutes(app: Hono<AppContext>): void {
  app.get('/api/series', (c) =>
    c.json({
      series: SERIES.map(({ csvUrl: _csv, ...meta }) => meta),
      controls: {
        windows: WINDOW_OPTIONS,
        rallyThresholds: RALLY_THRESHOLDS,
        maxEpisodes: MAX_EPISODES,
        defaults: { preSessions: 120, postSessions: 500, rallyThreshold: 0.1 },
      },
    }),
  )

  app.get('/api/episodes', async (c) => {
    const seriesId = c.req.query('seriesId') ?? ''
    const cutoffRaw = c.req.query('cutoff') || null
    if (cutoffRaw !== null && !isIsoDate(cutoffRaw)) return fail(c, 400, 'cutoff must be YYYY-MM-DD')
    const r = await loadOr502(c, seriesId)
    if (r.error) return r.error
    try {
      return c.json(listEpisodes(r.loaded, cutoffRaw))
    } catch (e) {
      if (e instanceof RequestError) return fail(c, e.status, e.message)
      throw e
    }
  })

  app.post('/api/analyze', async (c) => {
    const len = Number(c.req.header('content-length') ?? 0)
    if (len > 10_000) return fail(c, 413, 'Request too large')
    let body: unknown
    try {
      body = await c.req.json()
    } catch {
      return fail(c, 400, 'Body must be JSON')
    }
    const parsed = analyzeSchema.safeParse(body)
    if (!parsed.success) {
      const msg = parsed.error.issues.map((i) => `${i.path.join('.') || 'body'}: ${i.message}`).join('; ')
      return fail(c, 400, msg)
    }
    const r = await loadOr502(c, parsed.data.seriesId)
    if (r.error) return r.error
    try {
      return c.json(analyze(r.loaded, parsed.data))
    } catch (e) {
      if (e instanceof RequestError) return fail(c, e.status, e.message)
      throw e
    }
  })
}
