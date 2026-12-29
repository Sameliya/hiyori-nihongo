import { quiet, quietMedia } from '../scripts/quiet-media.mjs'
import { test as base, expect, type Page } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
export const folder = process.env.QA_DIR || 'docs/rework/core'
export function artifact(file: string) {
  mkdirSync(folder, { recursive: true })
  return join(folder, file)
}
export async function record(page: Page, name: string, details: unknown = {}, fullPage = false) {
  await page.screenshot({ path: artifact(name + '.png'), fullPage, animations: 'disabled' })
  const content = {
    path: new URL(page.url()).hash,
    title: await page.title(),
    body: (await page.locator('body').innerText()).slice(0, 5000),
    details,
  }
  writeFileSync(artifact(name + '.json'), JSON.stringify(content, null, 2))
}
export const test = base.extend<{ watch: void }>({
  watch: [
    async ({ page }, use, info) => {
      await quietMedia(page.context())
      const errors: string[] = [],
        http: string[] = [],
        consoleIssues: string[] = []
      const attach = (p: Page) => {
        p.on('pageerror', (e) => errors.push(e.message.slice(0, 350)))
        p.on('response', (r) => {
          if (r.status() >= 400) http.push(r.status() + ' ' + new URL(r.url()).pathname)
        })
        p.on('console', (m) => {
          if (m.type() === 'error') consoleIssues.push(m.text().slice(0, 200))
        })
      }
      const pages = [page]
      attach(page)
      page.context().on('page', (p) => {
        if (!pages.includes(p)) {
          attach(p)
          pages.push(p)
        }
      })
      await page.context().addInitScript(() => {
        const issues: string[] = []
        Object.assign(window, { __capturedRejections: issues })
        addEventListener('unhandledrejection', (e) => issues.push(String(e.reason).slice(0, 140)))
      })
      await use()
      if (
        !page.isClosed() &&
        page.url().startsWith('http://127.0.0.1:') &&
        (await page.locator('.site-header').count())
      ) {
        await expect
          .soft(page.locator('.status-dot'), 'The production offline bundle should finish installing')
          .toHaveClass(/ready/, { timeout: 30000 })
      }
      const unhandled: string[] = []
      for (const p of pages)
        if (!p.isClosed())
          unhandled.push(
            ...(await p
              .evaluate(
                () =>
                  (window as unknown as { __capturedRejections: string[] }).__capturedRejections || [],
              )
              .catch(() => [])),
          )
      const stem = info.file.split(/[\\/]/).pop()!.split('.')[0] + '-' + info.testId.slice(-9)
      writeFileSync(
        artifact('browser-' + stem + '.json'),
        JSON.stringify(
          {
            name: info.title,
            media: quiet ? 'simulated' : 'native',
            browser: page.context().browser()?.version(),
            errors,
            unhandled,
            http,
            consoleIssues,
          },
          null,
          2,
        ),
      )
      expect.soft(errors, 'No uncaught exceptions').toEqual([])
      expect.soft(unhandled, 'No unhandled rejections').toEqual([])
      expect
        .soft(
          http.filter((s) => s.startsWith('404 ')),
          'No missing resources',
        )
        .toEqual([])
      expect
        .soft(
          consoleIssues.filter(
            (s) =>
              !/^Failed to load resource: (?:the server responded with a status of (?:401|429|500|503)|net::ERR_(?:FAILED|INTERNET_DISCONNECTED|ABORTED))/.test(
                s,
              ),
          ),
          'No unexpected console errors',
        )
        .toEqual([])
    },
    { auto: true },
  ],
})
export { expect }
