/**
 * WebSocket routing for the app's RecordRoom.
 *
 * Caller identity in query parameters and headers is never trusted: the route
 * verifies the JWT and forwards identity in internal-only headers.
 *
 * Review 2026-11-29 (P0 #3): BubbleWatch uses exactly one room, `app:<APP_ID>`
 * (saved research). The scaffold's Yjs, Canvas, Presence, Cron and Job socket
 * routes and the any-room-id RecordRoom route were removed so signed-in or
 * anonymous callers cannot create arbitrary Durable Objects. The Durable Object
 * CLASSES stay exported in worker.ts (removing them needs a data migration).
 */

import type { Context, Hono } from 'hono'
import { authenticatedRoomRequest, verifyJwt } from 'deepspace/worker'
import type { VerifyResult } from 'deepspace/worker'
import type { AppContext } from '../../worker.js'

async function recordRoomSocket(c: Context<AppContext>) {
  const id = c.req.param('roomId')
  if (id !== `app:${c.env.DEEPSPACE_APP_ID}`) return new Response('Not found', { status: 404 })
  const token = new URL(c.req.url).searchParams.get('token')

  let auth: VerifyResult | null = null
  if (token) {
    auth = (await verifyJwt({ publicKey: c.env.AUTH_JWT_PUBLIC_KEY, issuer: c.env.AUTH_JWT_ISSUER }, token)).result
    if (!auth) return new Response('Unauthorized', { status: 401 })
  }
  // Signed-out visitors connect as viewers; RBAC in the room gives them nothing private.
  const stub = c.env.RECORD_ROOMS.get(c.env.RECORD_ROOMS.idFromName(id))
  return stub.fetch(authenticatedRoomRequest(c.req.raw, auth))
}

export function registerRealtimeRoutes(app: Hono<AppContext>): void {
  app.get('/ws/:roomId', recordRoomSocket)
}
