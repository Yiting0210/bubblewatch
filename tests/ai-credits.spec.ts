import { test, expect, loadAllTestAccounts } from 'deepspace/testing'
test('test account (no credits) sees the insufficient-credits state', async ({ users }) => {
  test.skip(loadAllTestAccounts().length < 1)
  test.setTimeout(120_000)
  const [a] = await users(1)
  await a.page.goto('/home')
  const btn = a.page.getByRole('button', { name: /Generate report/ })
  await expect(btn).toBeVisible({ timeout: 30_000 })
  await btn.click()
  const alert = a.page.getByRole('alert').filter({ hasText: /credit|limit|failed|unavailable/i })
  await expect(alert).toBeVisible({ timeout: 90_000 })
  console.log('ALERT:', (await alert.innerText()).replace(/\s+/g, ' '))
})

// MOCKED UI test: the browser request to our action is intercepted and answered
// locally, so the server — and every paid integration — is never reached.
test('renders a report from a mocked action response (no paid calls)', async ({ users }) => {
  test.skip(loadAllTestAccounts().length < 1)
  test.setTimeout(120_000)
  const [a] = await users(1)
  let hits = 0
  await a.page.route('**/api/actions/aiResearchReport', async (route) => {
    hits++
    const settings = JSON.parse(route.request().postData() ?? '{}')
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: {
          report: {
            headline: 'MOCK headline',
            summary: 'MOCK summary from computed metrics.',
            historicalComparison: ['MOCK comparison'],
            supportingEvidence: [{ point: 'MOCK supporting point', sources: [1] }],
            contraryEvidence: [],
            unknowns: ['MOCK unknown'],
            droppedCitations: 1,
          },
          evidence: [{ n: 1, title: 'MOCK source', url: 'https://news.example/1', publishedDate: '2026-10-20', snippet: '' }],
          evidenceWindow: { start: '2026-04-09', end: '2026-11-27' },
          evidenceNote: null,
          btc: { status: 'skipped', usd: null, fetchedAt: null, note: 'Not fetched: historical cutoff.' },
          model: 'claude-haiku-5-5',
          generatedAt: new Date().toISOString(),
          settings,
          dataThrough: '2026-11-27',
          cached: false,
        },
      }),
    })
  })
  await a.page.goto('/home')
  await a.page.getByRole('button', { name: /Generate report/ }).click()
  const report = a.page.getByTestId('ai-report')
  await expect(report).toContainText('MOCK headline', { timeout: 30_000 })
  await expect(report).toContainText('MOCK supporting point')
  await expect(report.getByRole('link', { name: '[1]' })).toHaveAttribute('href', '#ev-1')
  await expect(report).toContainText('skipped')
  await expect(report).toContainText('1 invalid citation(s) removed')
  expect(hits).toBe(1)
})
