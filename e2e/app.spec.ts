import { AxeBuilder } from '@axe-core/playwright'
import { expect, test as base } from '@playwright/test'
import type { Page } from '@playwright/test'
import { readFileSync } from 'node:fs'

/** Every test fails on a console error or an uncaught exception, whatever else it checks. */
const test = base.extend<{ watch: void; seen: boolean }>({
  seen: [true, { option: true }],
  watch: [async ({ page, seen }, use) => {
    const bad: string[] = []
    page.on('console', (m) => { if (m.type() === 'error') bad.push(m.text()) })
    page.on('pageerror', (e) => bad.push(e.message))
    if (seen) await page.addInitScript(() => { if (!localStorage.getItem('nexus-settings')) localStorage.setItem('nexus-settings', JSON.stringify({ state: { onboarded: true }, version: 0 })) })
    await use()
    expect(bad).toEqual([])
  }, { auto: true }],
})
const out = (p: Page) => p.locator('#calc-out')
const PAGES = ['/', '/calculator', '/calculator?mode=programmer', '/calculator?mode=units', '/assistant', '/graph', '/workbench', '/finance', '/finance?tool=tax', '/statistics', '/camera', '/learn', '/learn/pythagoras', '/challenges', '/history', '/settings', '/about', '/demo']

test.describe('calculator', () => {
  test('typing works anywhere on the page, and the keys do what they say', async ({ page }) => {
    await page.goto('/calculator')
    await expect(out(page)).toBeVisible()
    await page.keyboard.type('2+3*4')
    await expect(out(page)).toContainText('14')
    await page.keyboard.press('Enter')
    await expect(page.getByText('Checked two ways')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByLabel('Calculation', { exact: true })).toHaveValue('')
    await page.keyboard.type('125'); await page.keyboard.press('Backspace')
    await expect(page.getByLabel('Calculation', { exact: true })).toHaveValue('12')
  })
  test('buttons, exact forms and degrees', async ({ page }) => {
    await page.goto('/calculator?mode=scientific')
    const key = (n: string) => page.getByRole('button', { name: n, exact: true }).click()
    for (const k of ['7', 'Multiply', '8', 'Equals']) await key(k)
    await expect(out(page)).toContainText('56')
    await page.goto('/calculator?e=sin(60)')
    await expect(out(page)).toContainText('0.866025403784')
    await expect(page.getByText('Exactly')).toBeVisible()
  })
  test('dividing by zero and broken input explain themselves', async ({ page }) => {
    await page.goto('/calculator')
    await page.getByLabel('Calculation', { exact: true }).fill('5/0'); await page.keyboard.press('Enter')
    await expect(out(page)).toContainText('Division by zero is undefined')
    await page.getByLabel('Calculation', { exact: true }).fill('2+*3'); await page.keyboard.press('Enter')
    await expect(out(page)).not.toContainText('equals')
    await page.getByLabel('Calculation', { exact: true }).fill('alert(1)'); await page.keyboard.press('Enter')
    await expect(out(page)).toContainText(/alert/)
  })
  test('explains a result step by step', async ({ page }) => {
    await page.goto('/calculator?e=2%2B3*4%5E2')
    await page.getByRole('button', { name: 'Explain this' }).click()
    await expect(page.getByText('Work out the power')).toBeVisible()
  })
  test('programmer and units', async ({ page }) => {
    await page.goto('/calculator?mode=programmer')
    await expect(page.getByRole('button', { name: 'XOR' })).toBeVisible()
    await page.keyboard.type('12 AND 10')
    await expect(page.getByText(/^(0000 )*1000$/).first()).toBeVisible()
    await page.goto('/calculator?mode=units')
    await expect(page.getByText('0.6213711922')).toBeVisible()
  })
})

test('assistant solves, follows up, and catches a mistake', async ({ page }) => {
  await page.goto('/assistant')
  const say = async (t: string) => { await page.getByLabel('Your question').fill(t); await page.keyboard.press('Enter') }
  await say('Solve x² − 5x + 6 = 0')
  await expect(page.getByText('Factor the quadratic')).toBeVisible()
  await say('show me another method')
  await expect(page.getByText(/quadratic formula/i).last()).toBeVisible()
  await say('Is 2 + 3 × 4 = 20?')
  await expect(page.getByText(/is 14, not 20/)).toBeVisible()
  await say('compound interest on ₹50,000 at 8% for 5 years')
  await expect(page.getByText('₹73,466.40').first()).toBeVisible()
  await page.reload()
  await expect(page.getByText(/is 14, not 20/)).toBeVisible()
})

test('graph finds the roots and vertex, adjusts letters and saves a picture', async ({ page }) => {
  await page.goto('/graph?f=x%5E2%20-%204x%20%2B%203')
  for (const pt of ['(1, 0)', '(3, 0)', /\(2, [-−]1\)/, '(0, 3)']) await expect(page.getByText(pt)).toBeVisible()
  const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save as a picture' }).click()])
  expect(readFileSync((await d.path())!).subarray(1, 4).toString()).toBe('PNG')
  await page.getByRole('button', { name: 'Add' }).click()
  await page.getByLabel('Function 2').fill('a x')
  await page.getByLabel('Value of a').fill('2')
  await expect(page.getByText('Curves meet').first()).toBeVisible()
})

test('workbench: calculus, systems and matrices', async ({ page }) => {
  await page.goto('/workbench?q=x%2By%3D5%3Bx-y%3D1')
  await expect(page.getByText('Checked two ways')).toBeVisible()
  await page.getByRole('radio', { name: 'Calculus' }).or(page.getByRole('button', { name: 'Calculus' })).or(page.getByRole('tab', { name: 'Calculus' })).first().click()
  await page.getByRole('button', { name: 'x*sin(x)' }).click()
  await expect(page.getByText('Product rule').first()).toBeVisible()
  await expect(page.getByText('Checked two ways')).toBeVisible()
})

test('finance updates live and can be saved and reopened', async ({ page }) => {
  await page.goto('/finance')
  await expect(page.getByText('₹73,466.40')).toBeVisible()
  await page.getByLabel('Time', { exact: true }).fill('10')
  await expect(page.getByText('₹1,07,946.25')).toBeVisible()
  await page.getByRole('button', { name: 'Save to history' }).click()
  await page.goto('/history')
  await page.getByRole('link', { name: /Use again/ }).click()
  await expect(page.getByText('₹1,07,946.25')).toBeVisible()
})

test('statistics describes, fits and measures probability', async ({ page }) => {
  await page.goto('/statistics')
  await page.getByLabel('Numbers').fill('2, 4, 4, 4, 5, 5, 7, 9')
  await expect(page.getByText('2.138089935', { exact: true })).toBeVisible()
  await page.getByText('Probability', { exact: true }).click()
  await expect(page.getByText('68.2689%')).toBeVisible()
})

for (const [name, answer] of [['A quadratic', 'x^2 - 5x + 6 = 0'], ['A linear equation', '3x + 7 = 22'], ['A sum', '48 ÷ (2 + 4)']]) {
  test(`camera reads ${name.toLowerCase()} on the device`, async ({ page }) => {
    await page.goto('/camera')
    await page.getByRole('button', { name }).click()
    await expect(page.getByLabel('Fix anything it got wrong')).toHaveValue(answer, { timeout: 30_000 })
    await expect(page.getByText('Checked two ways')).toBeVisible()
  })
}

test('history: search, favourite, undo and export', async ({ page }) => {
  await page.goto('/calculator')
  for (const e of ['11*11', '=1+1', '99-9']) { await page.getByLabel('Calculation', { exact: true }).fill(e.replace('=', '')); await page.keyboard.press('Enter'); await expect(page.getByText('Checked two ways')).toBeVisible() }
  await page.goto('/history')
  await page.getByLabel('Search history').fill('121')
  await expect(page.getByRole('listitem').filter({ hasText: '11' })).toHaveCount(1)
  await page.getByRole('button', { name: 'Add to favourites' }).click()
  await page.getByLabel('Search history').fill('')
  await page.getByText(/Favourites \(1\)/).click()
  await page.getByRole('button', { name: 'Delete' }).click()
  await page.getByRole('button', { name: 'Undo' }).click()
  const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'CSV' }).click()])
  expect(readFileSync((await d.path())!, 'utf8')).toContain('"121"')
})

test('a challenge can be played, answered wrongly, and explained', async ({ page }) => {
  await page.goto('/challenges')
  await page.getByRole('button', { name: 'Start' }).click()
  await page.getByLabel('Your answer').fill('123456789'); await page.keyboard.press('Enter')
  await expect(page.getByText(/Not this time/)).toBeVisible()
  for (let i = 0; i < 7; i++) { await page.getByRole('button', { name: 'Next question' }).click(); await page.getByRole('button', { name: 'Skip' }).click() }
  await page.getByRole('button', { name: 'See your result' }).click()
  await expect(page.getByText('0 of 8 correct')).toBeVisible()
  await page.reload()
  await expect(page.getByText('1 round, 0 of 8')).toBeVisible()
})

test('a formula can be solved for any letter', async ({ page }) => {
  await page.goto('/learn/pythagoras')
  await page.getByLabel('Find').selectOption('a')
  const boxes = page.locator('form input'); await boxes.nth(0).fill('12'); await boxes.nth(1).fill('13')
  await page.locator('form button[type=submit]').click()
  await expect(page.locator('p.font-mono').filter({ hasText: /^5$/ })).toBeVisible()
})

test('command bar, page shortcuts and theme', async ({ page }) => {
  await page.goto('/calculator')
  await expect(out(page)).toBeVisible()
  await page.keyboard.press('Control+k')
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.type('15% of 240')
  await expect(page.getByRole('dialog').getByText('36', { exact: false }).first()).toBeVisible()
  await page.keyboard.press('Escape')
  await page.keyboard.press('Alt+3')
  await expect(page).not.toHaveURL(/calculator/)
  await page.goto('/settings')
  await page.getByText('Light', { exact: true }).click()
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
})

test.describe('first visit', () => {
  test.use({ seen: false })
  test('is introduced once', async ({ page }) => {
    await page.goto('/calculator')
    await expect(page.getByRole('dialog')).toContainText('Set it up your way')
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await page.reload(); await expect(out(page)).toBeVisible()
    await expect(page.getByRole('dialog')).toHaveCount(0)
  })
})

base.describe('offline', () => {
base.use({ serviceWorkers: 'allow' })
base('works offline after one visit', async ({ page, context }) => {
  await page.addInitScript(() => localStorage.setItem('nexus-settings', JSON.stringify({ state: { onboarded: true }, version: 0 })))
  await page.goto('/calculator')
  await page.getByText('Ready to work offline').waitFor({ timeout: 30_000 })
  await context.setOffline(true)
  await page.goto('/finance'); await expect(page.getByText('₹73,466.40')).toBeVisible()
  await page.goto('/assistant?q=solve%20x%5E2%3D16'); await expect(page.getByText('Checked two ways')).toBeVisible()
  await page.goto('/graph'); await expect(page.getByText(/\(2, [-−]1\)/)).toBeVisible()
})
})

for (const [w, h] of [[360, 740], [820, 1180], [1440, 900]] as const) {
  test(`nothing spills sideways at ${w} px`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h })
    for (const url of PAGES) {
      await page.goto(url); await page.locator('h1').first().waitFor({ state: 'attached' }); await page.waitForTimeout(150)
      const wide = await page.evaluate(() => { const W = document.documentElement.clientWidth; const boxed = (e: Element) => { for (let q = e.parentElement; q && q !== document.body; q = q.parentElement) if (/auto|scroll|hidden|clip/.test(getComputedStyle(q).overflowX)) return true; return false }; return [...document.querySelectorAll('body *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.right > W + 1 && !boxed(e) }).map((e) => e.outerHTML.slice(0, 90)).slice(0, 2) })
      expect(wide, url).toEqual([])
    }
  })
}

for (const theme of ['dark', 'light'] as const) for (const half of [0, 1]) {
  test(`no accessibility violations, ${theme} theme, part ${half + 1}`, async ({ page }) => {
    await page.addInitScript((t) => localStorage.setItem('nexus-settings', JSON.stringify({ state: { onboarded: true, theme: t }, version: 0 })), theme)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    for (const url of PAGES.filter((_, i) => i % 2 === half)) {
      await page.goto(url === '/calculator' ? '/calculator?e=sqrt(8)' : url === '/assistant' ? '/assistant?q=solve%20x%5E2-5x%2B6%3D0' : url); await page.locator('h1').first().waitFor({ state: 'attached' }); await page.waitForTimeout(400)
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
      expect.soft(r.violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => `${n.html.slice(0, 130)} ${n.any[0]?.message.slice(0, 160) ?? ''}`).join(' | ')}`), url).toEqual([])
    }
  })
}
