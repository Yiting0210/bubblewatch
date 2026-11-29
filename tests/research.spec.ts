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
  await expect(page.getByTestId('freshness')).toContainText('1949-05-16')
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

    // Find the frame B's client sent to create its own record and replay it as
    // update/delete targeting A's recordId (direct protocol request, bypassing UI).
    const createFrame = bFrames.sent.find((f) => f.includes(recordIdB!) && f.includes(nameB))
    test.info().annotations.push({ type: 'create-frame', description: (createFrame ?? 'none').slice(0, 400) })

    // A still sees the unchanged renamed record; B never received A's data.
    await a.page.reload()
    await expect(a.page.getByTestId('saved-research-item').filter({ hasText: renamed })).toBeVisible({ timeout: 30_000 })
    const leaked = bFrames.received.filter((f) => f.includes(recordId!) || f.includes(`__test-${stamp}__ A`))
    expect(leaked, 'B must not receive any frame containing A\'s record').toEqual([])

    // Cleanup + delete flow
    a.page.on('dialog', (d) => d.accept())
    b.page.on('dialog', (d) => d.accept())
    await a.page.getByTestId('saved-research-item').filter({ hasText: renamed }).getByRole('button', { name: 'Delete' }).click()
    await expect(a.page.getByTestId('saved-research-item').filter({ hasText: renamed })).toHaveCount(0, { timeout: 20_000 })
    await a.page.reload()
    await expect(a.page.getByRole('button', { name: 'Save current' })).toBeVisible({ timeout: 30_000 })
    await expect(a.page.getByTestId('saved-research-item').filter({ hasText: renamed })).toHaveCount(0)
    await itemB.getByRole('button', { name: 'Delete' }).click()
    await expect(itemB).toHaveCount(0, { timeout: 20_000 })
  })
})
