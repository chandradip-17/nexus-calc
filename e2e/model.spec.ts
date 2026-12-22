import { expect, test } from '@playwright/test'

// A stand-in for the model service. The server side of these events is covered in tests/server.test.ts.
const events = (...e: object[]) => ({ status: 200, contentType: 'text/event-stream', body: e.map((x) => `data: ${JSON.stringify(x)}\n\n`).join('') })
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => { if (!localStorage.getItem('nexus-settings')) localStorage.setItem('nexus-settings', JSON.stringify({ state: { onboarded: true }, version: 0 })) })
  await page.route('**/api/health', (r) => r.fulfill({ json: { ok: true, ai: { provider: 'anthropic', model: 'test-model' } } }))
})
test('a streamed reply appears, and invented figures are flagged', async ({ page }) => {
  let sent: { messages: { role: string; text: string }[]; mode: string } | null = null
  await page.route('**/api/ai/chat', async (r) => { sent = r.request().postDataJSON(); await r.fulfill(events({ type: 'text', text: 'The total is **42**, ' }, { type: 'text', text: 'or about 12,700 a year.' }, { type: 'done', model: 'test-model', unconfirmed: ['12,700'] })) })
  await page.goto('/assistant')
  await expect(page.getByText('test-model writes')).toBeVisible()
  await page.getByLabel('Your question').fill('hello there'); await page.keyboard.press('Enter')
  await expect(page.getByText('or about 12,700 a year.')).toBeVisible()
  await expect(page.getByText(/engine did not produce this figure/)).toBeVisible()
  expect(sent!.messages).toEqual([{ role: 'user', text: 'hello there' }])
  expect(sent!.mode).toBe('standard')
})
test('when the model fails, the engine answers and says so', async ({ page }) => {
  await page.route('**/api/ai/chat', (r) => r.fulfill(events({ type: 'text', text: 'Let me' }, { type: 'error', error: 'The model is busy.' })))
  await page.goto('/assistant?q=solve%20x%5E2%3D16')
  await expect(page.getByText('The model is busy. The built-in engine answered instead.')).toBeVisible()
  await expect(page.getByText('Checked two ways')).toBeVisible()
  await expect(page.getByText('Let me')).toHaveCount(0)
})
test('switching the model off keeps questions on the device', async ({ page }) => {
  let calls = 0
  await page.route('**/api/ai/**', (r) => { calls++; return r.abort() })
  await page.goto('/settings')
  await page.getByRole('switch', { name: /language model/ }).click()
  await page.goto('/assistant?q=solve%20x%5E2%3D16')
  await expect(page.getByText('Checked two ways')).toBeVisible()
  expect(calls).toBe(0)
})
