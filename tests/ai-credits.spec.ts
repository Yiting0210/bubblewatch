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
