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

export const MAX_BODY_BYTES = 10_000

/** Reads at most `limit` bytes of the body; null when it is larger (chunked bodies have no content-length). */
async function readBodyLimited(req: Request, limit: number): Promise<string | null> {
  if (Number(req.headers.get('content-length') ?? 0) > limit) return null
  if (!req.body) return ''
  const reader = req.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > limit) {
      await reader.cancel()
      return null
    }
    chunks.push(value)
  }
  const all = new Uint8Array(size)
  let at = 0
  for (const ch of chunks) {
    all.set(ch, at)
    at += ch.byteLength
  }
  return new TextDecoder().decode(all)
}

// shortcut: per-isolate result cache, not a true rate limit — identical requests
// become free, but distinct ones still compute; add a platform rate limit if abused.
// Results are deterministic for a deploy (data is a bundled snapshot), so entries never go stale.
const CACHE_MAX = 200
const resultCache = new Map<string, unknown>()
function cached<T>(key: string, compute: () => T): T {
  if (resultCache.has(key)) return resultCache.get(key) as T
  const value = compute()
  if (resultCache.size >= CACHE_MAX) resultCache.delete(resultCache.keys().next().value!)
  resultCache.set(key, value)
  return value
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
      series: SERIES,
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
      return c.json(cached(`episodes:${seriesId}:${cutoffRaw}`, () => listEpisodes(r.loaded, cutoffRaw)))
    } catch (e) {
      if (e instanceof RequestError) return fail(c, e.status, e.message)
      throw e
    }
  })

  app.post('/api/analyze', async (c) => {
    const text = await readBodyLimited(c.req.raw, MAX_BODY_BYTES)
    if (text === null) return fail(c, 413, 'Request too large')
    let body: unknown
    try {
      body = JSON.parse(text)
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
      return c.json(cached(`analyze:${JSON.stringify(parsed.data)}`, () => analyze(r.loaded, parsed.data)))
    } catch (e) {
      if (e instanceof RequestError) return fail(c, e.status, e.message)
      throw e
    }
  })
}
