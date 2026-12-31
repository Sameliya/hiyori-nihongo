import { quiet } from './scripts/quiet-media.mjs'
import { defineConfig } from '@playwright/test'
// Set the same switch in the runner and workers, including on Windows npm shells.
const script = process.env.npm_lifecycle_event
const webkit = process.env.HIYORI_WEBKIT === '1' || script === 'test:webkit'
if (script === 'test:touch' || script === 'test:webkit') process.env.HIYORI_MOBILE = '1'
const phone = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'zh-CN' }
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
    ...(webkit
      ? [
          {
            name: 'phone-webkit',
            testMatch:
              /core[\\/](?:archive|starter|checkpoint|station-flow|flow-review|route-progress|learn|learning-flow|features|season-path|knowledge|bonds|regional|edition|cloud|services|map-spread|objects|handoff-board|morning|today|finale|pilot|sound|speech|weekly|close-reading|duty|partial-cache|exam-concurrency|review-listening|typecase|topic-report|phone-flow|reply-board|photos|exam-focus|press|departure|adventure|advanced|visits|letters|trial|office|mementos|readiness|landing)\.spec\.ts/,
            use: {
              ...phone,
              browserName: 'webkit' as const,
              launchOptions: { args: [] },
            },
          },
        ]
      : []),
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
    ...(process.env.HIYORI_MOBILE === '1' ? phone : { viewport: { width: 1366, height: 900 } }),
    trace: 'off',
    screenshot: 'only-on-failure',
    headless: true,
    actionTimeout: 8000,
    navigationTimeout: 20000,
    launchOptions: {
      args: [
        '--disable-background-timer-throttling',
        '--disable-renderer-backgrounding',
        ...(quiet ? ['--mute-audio', '--disable-audio-output'] : []),
      ],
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
