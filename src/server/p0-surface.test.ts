/**
 * Regression tests for review 2026-11-29 P0 #1–#3 (fail-closed billing, reduced surface).
 * No network: every asserted path returns before any platform call.
 */
import { Hono } from 'hono'
import { describe, expect, it } from 'vitest'
import type { AppContext, Env } from '../../worker.js'
import { integrations } from '../integrations'
import { createActionTools } from './action-routes'
import { registerAuthAndIntegrationRoutes, registerPlatformProxyRoutes } from './http-routes'
import { registerRealtimeRoutes } from './realtime-routes'

const env = { DEEPSPACE_APP_ID: 'app_test' } as unknown as Env

describe('#1 browser integration proxy fails closed', () => {
  const app = new Hono<AppContext>()
  registerAuthAndIntegrationRoutes(app)
  const call = (path: string, auth?: string) =>
    app.request(path, { method: 'POST', body: '{}', headers: auth ? { Authorization: `Bearer ${auth}` } : {} }, env)

  it('an unlisted integration is refused (previously proxied on the owner token)', async () => {
    const res = await call('/api/integrations/openai/chat-completion', 'any-signed-in-token')
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ error: 'Integration not enabled for this app' })
  })
  it('a listed integration without browser: true is refused too', async () => {
    expect((await call('/api/integrations/anthropic/chat-completion', 'tok')).status).toBe(404)
    expect((await call('/api/integrations/coinbase/crypto-price')).status).toBe(404)
  })
  it('no integration is browser-enabled in the shipped config', () => {
    expect(Object.entries(integrations).filter(([, c]) => c.browser)).toEqual([])
  })
})

describe('#2 server-action caller fails closed', () => {
  const stubEnv = {
    ...env,
    RECORD_ROOMS: { idFromName: () => 'id', get: () => ({ fetch: () => { throw new Error('no network in test') } }) },
  } as unknown as Env
  it('an unlisted integration returns integration_not_configured without a network call', async () => {
    const tools = createActionTools(stubEnv, 'user-1', 'caller-jwt')
    const r = await tools.integration('openai/chat-completion', {})
    expect(r).toMatchObject({ success: false, code: 'integration_not_configured' })
  })
})

describe('#3 reduced route surface', () => {
  const app = new Hono<AppContext>()
  registerRealtimeRoutes(app)
  registerPlatformProxyRoutes(app)
  it.each(['/ws/other-room', '/ws/canvas/x', '/ws/presence/x', '/ws/yjs/x', '/ws/cron/x', '/ws/jobs/x', '/api/files/upload'])(
    '%s is not served',
    async (path) => {
      expect((await app.request(path, {}, env)).status).toBe(404)
    },
  )
})
