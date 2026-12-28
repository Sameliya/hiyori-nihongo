import { defineConfig } from '@playwright/test'
const port = Number(process.env.HIYORI_PORT || 5198)
const baseURL = 'http://127.0.0.1:' + port
export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.ts',
  timeout: 40000,
  expect: { timeout: 7500 },
  // Each scenario uses an isolated profile. Archive projects can be replayed explicitly.
  workers: 3,
  fullyParallel: true,
  projects: [
    { name: 'exams', testMatch: /core[\\/]papers\.spec\.ts/ },
    { name: 'journey', testMatch: /core[\\/](?!papers).*\.spec\.ts/ },
    ...(process.env.HIYORI_LEGACY === '1' ? ['A', 'B', 'C', 'D', 'E'] : []).map((role) => ({
      name: 'role-' + role,
      testMatch: new RegExp('roles[\\\\/](?:[a-z0-9]+[\\\\/])?' + role + '\\.spec\\.ts$'),
    })),
  ],
  retries: 0,
  preserveOutput: 'failures-only',
  reporter: [['list'], ['json', { outputFile: process.env.PW_JSON || 'test-results/report.json' }]],
  use: {
    baseURL,
    viewport: { width: 1366, height: 900 },
    trace: 'off',
    screenshot: 'only-on-failure',
    headless: true,
    actionTimeout: 8000,
    navigationTimeout: 20000,
    launchOptions: {
      args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding'],
    },
  },
  webServer: {
    command: 'node scripts/serve.mjs',
    url: baseURL,
    reuseExistingServer: true,
    timeout: 30000,
    env: { HIYORI_PORT: String(port) },
  },
})
