/**
 * BubbleWatch end-to-end checks.
 *  - Guest: dashboard renders real computed results without signing in.
 *  - Private research: A saves / reloads / renames / deletes; B never receives
 *    A's record over the wire (checked on raw WebSocket frames, not just UI),
 *    and B's forged update/delete of A's recordId is refused by the server.
 *
 * Needs two usable test accounts (see collab.spec.ts). Run locally with
 * `npx deepspace test run e2e`, or against the deployed app with
 * `BW_BASE_URL=https://bubblewatch.app.space npx playwright test -c tests/playwright.config.ts research`.
 */
import type { Page, WebSocket } from '@playwright/test'
import { test, expect, loadAllTestAccounts } from 'deepspace/testing'

test('guest sees computed real-data dashboard without signing in', async ({ page }) => {
  await page.goto('/home')
  await expect(page.getByTestId('kpis')).toContainText('Peak-to-observed-low loss', { timeout: 30_000 })
  await expect(page.getByTestId('freshness')).toContainText('1971-02-05')
  await expect(page.getByTestId('similarity')).toContainText('Peak ')
  await expect(page.getByText('Sign in to save private research')).toBeVisible()
  await expect(page.locator('[data-testid="auth-overlay"]')).toHaveCount(0)
})

const usable = loadAllTestAccounts().length

function recordFrames(page: Page) {
  const received: string[] = []
  const sent: string[] = []
  const sockets: WebSocket[] = []
  page.on('websocket', (ws) => {
    sockets.push(ws)
    ws.on('framereceived', (f) => received.push(typeof f.payload === 'string' ? f.payload : f.payload.toString('utf8')))
    ws.on('framesent', (f) => sent.push(typeof f.payload === 'string' ? f.payload : f.payload.toString('utf8')))
  })
  return { received, sent, sockets }
}

async function openSaved(page: Page) {
  await page.goto('/home')
  await expect(page.getByTestId('kpis')).toBeVisible({ timeout: 30_000 })
  await expect(page.getByRole('button', { name: 'Save current' })).toBeVisible({ timeout: 30_000 })
}

test.describe('private research isolation', () => {
  test.skip(usable < 2, `Needs 2 usable test accounts, found ${usable}`)
  test.setTimeout(120_000)

  test('A saves, reloads, renames and deletes; B cannot see or modify it', async ({ users }) => {
    const [a, b] = await users(2)
    const stamp = Date.now()
    const nameA = `__test-${stamp}__ A study`
    const renamed = `__test-${stamp}__ A renamed`
    const bFrames = recordFrames(b.page)

    // A saves
    await openSaved(a.page)
    await a.page.getByLabel('Research name').fill(nameA)
    await a.page.getByRole('button', { name: 'Save current' }).click()
    const itemA = a.page.getByTestId('saved-research-item').filter({ hasText: nameA })
    await expect(itemA).toBeVisible({ timeout: 20_000 })
    const recordId = await itemA.getAttribute('data-record-id')
    expect(recordId).toBeTruthy()

    // Persists after refresh
    await a.page.reload()
    await expect(a.page.getByTestId('saved-research-item').filter({ hasText: nameA })).toBeVisible({ timeout: 30_000 })

    // Rename
    await a.page.getByTestId('saved-research-item').filter({ hasText: nameA }).getByRole('button', { name: 'Rename' }).click()
    await a.page.getByLabel('New name').fill(renamed)
    await a.page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(a.page.getByTestId('saved-research-item').filter({ hasText: renamed })).toBeVisible({ timeout: 20_000 })

    // B: own list, then forged write attempts using B's own authenticated socket
    await openSaved(b.page)
    const nameB = `__test-${stamp}__ B study`
    await b.page.getByLabel('Research name').fill(nameB)
    await b.page.getByRole('button', { name: 'Save current' }).click()
    const itemB = b.page.getByTestId('saved-research-item').filter({ hasText: nameB })
    await expect(itemB).toBeVisible({ timeout: 20_000 })
    const recordIdB = await itemB.getAttribute('data-record-id')
    await expect(b.page.getByTestId('saved-research-item').filter({ hasText: '__test-' + stamp + '__ A' })).toHaveCount(0)

    // B deletes its own record through the UI so we learn the delete message shape.
    b.page.on('dialog', (d) => d.accept())
    await itemB.getByRole('button', { name: 'Delete' }).click()
    await expect(itemB).toHaveCount(0, { timeout: 20_000 })
    const putFrame = bFrames.sent.find((f) => f.includes('"core.put"') && f.includes(recordIdB!))
    const delFrame = bFrames.sent.find((f) => f.includes(recordIdB!) && !f.includes('"core.put"'))
    expect(putFrame, 'captured B put frame').toBeTruthy()
    expect(delFrame, 'captured B delete frame').toBeTruthy()
    const putMsg = JSON.parse(putFrame!)
    putMsg.payload = { ...putMsg.payload, recordId, data: { name: '__hacked__' } }
    if ('requestId' in putMsg.payload) putMsg.payload.requestId = `forged-put-${stamp}`
    const forgedPut = JSON.stringify(putMsg)
    const delMsg = JSON.parse(delFrame!)
    // Fresh requestId: the room de-duplicates resends, so reusing B's id would only replay B's own ack.
    delMsg.payload = { ...delMsg.payload, recordId, requestId: `forged-del-${stamp}` }
    const forgedDel = JSON.stringify(delMsg)
    const wsUrl = bFrames.sockets.map((w) => w.url()).find((u) => u.includes('/ws/app:'))!

    // Direct protocol requests from B's browser with B's own session token.
    const acks = await b.page.evaluate(
      async ({ url, msgs }) => {
        const ws = new WebSocket(url)
        const got: string[] = []
        ws.onmessage = (e) => got.push(String(e.data))
        await new Promise((r) => (ws.onopen = r))
        await new Promise((r) => setTimeout(r, 1500))
        for (const m of msgs) ws.send(m)
        await new Promise((r) => setTimeout(r, 4000))
        ws.close()
        return got.filter((g) => g.includes('records.ack') || g.includes('error'))
      },
      { url: wsUrl, msgs: [forgedPut, forgedDel] },
    )
    test.info().annotations.push({ type: 'forged-delete-frame', description: forgedDel.slice(0, 300) })
    test.info().annotations.push({ type: 'forged-acks', description: acks.join(' || ').slice(0, 1000) })
    expect(acks.length, 'server answered forged writes').toBeGreaterThan(0)
    const putAck = acks.find((x) => x.includes(`forged-put-${stamp}`))
    expect(putAck, 'forged update must be refused').toContain('"success":false')
    const delAck = acks.find((x) => x.includes(`forged-del-${stamp}`))
    expect(delAck, 'forged delete must be refused').toContain('"success":false')

    // A's record is unchanged, and B never received A's data on any frame.
    await a.page.reload()
    await expect(a.page.getByTestId('saved-research-item').filter({ hasText: renamed })).toBeVisible({ timeout: 30_000 })
    await expect(a.page.getByTestId('saved-research-item').filter({ hasText: '__hacked__' })).toHaveCount(0)
    const leaked = bFrames.received.filter((f) => f.includes(recordId!) || f.includes(`__test-${stamp}__ A`))
    expect(leaked, "B must not receive any frame containing A's record").toEqual([])

    // Cleanup + delete flow
    a.page.on('dialog', (d) => d.accept())
    await a.page.getByTestId('saved-research-item').filter({ hasText: renamed }).getByRole('button', { name: 'Delete' }).click()
    await expect(a.page.getByTestId('saved-research-item').filter({ hasText: renamed })).toHaveCount(0, { timeout: 20_000 })
    await a.page.reload()
    await expect(a.page.getByRole('button', { name: 'Save current' })).toBeVisible({ timeout: 30_000 })
    await expect(a.page.getByTestId('saved-research-item').filter({ hasText: renamed })).toHaveCount(0)

    // Logout: private list disappears, guest analysis keeps working.
    await a.page.getByRole('button', { name: 'Account menu' }).click()
    await a.page.getByRole('menuitem', { name: /sign out/i }).click()
    await expect(a.page.getByTestId('nav-sign-in-button')).toBeVisible({ timeout: 30_000 })
    await a.page.goto('/home')
    await expect(a.page.getByText('Sign in to save private research')).toBeVisible({ timeout: 30_000 })
    await expect(a.page.getByTestId('kpis')).toBeVisible({ timeout: 30_000 })
  })
})
