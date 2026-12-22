import { defineConfig } from '@playwright/test'

// Runs against the production build, so the real security headers and service worker are in play.
// Uses the browser already installed. Set BROWSER_CHANNEL=chrome where Edge is missing.
export default defineConfig({
  testDir: 'e2e', timeout: 60_000, expect: { timeout: 15_000 }, fullyParallel: true, workers: 4, reporter: 'list',
  use: { baseURL: 'http://localhost:4179', channel: process.env.BROWSER_CHANNEL ?? 'msedge', serviceWorkers: 'block', screenshot: 'only-on-failure', permissions: ['clipboard-read', 'clipboard-write'] },
  webServer: { command: 'node server/index.ts', url: 'http://localhost:4179/api/health', env: { PORT: '4179', AI_PROVIDER: 'none' }, reuseExistingServer: false },
})
