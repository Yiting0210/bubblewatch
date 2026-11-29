/** Route-level checks for the public research API. Needs the data snapshot (`npm run fetch-data`). */
import { Hono } from 'hono'
import { describe, expect, it } from 'vitest'
import { MAX_BODY_BYTES, registerResearchRoutes } from './research-routes'
import type { AppContext } from '../../worker.js'

const app = new Hono<AppContext>()
registerResearchRoutes(app)

const post = (body: BodyInit, headers: Record<string, string> = { 'content-type': 'application/json' }) =>
  app.request('/api/analyze', { method: 'POST', body, headers, duplex: 'half' } as RequestInit)

describe('POST /api/analyze', () => {
  it('rejects an oversized chunked body that has no content-length', async () => {
    const big = new TextEncoder().encode(' '.repeat(MAX_BODY_BYTES + 1))
    const stream = new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(big.slice(0, 6000))
        c.enqueue(big.slice(6000))
        c.close()
      },
    })
    const res = await post(stream)
    expect(res.status).toBe(413)
  })

  it('rejects unknown keys (no client-supplied owner)', async () => {
    const res = await post(JSON.stringify({ seriesId: 'NIKKEI225', targetEpisodeId: 'x', ownerId: 'evil' }))
    expect(res.status).toBe(400)
  })

  it('returns identical results for identical requests (cached path)', async () => {
    const body = JSON.stringify({ seriesId: 'NIKKEI225', targetEpisodeId: 'NIKKEI225:1989-12-29' })
    const a = await post(body)
    const b = await post(body)
    expect(a.status).toBe(200)
    expect(await b.text()).toBe(await a.text())
  })
})
