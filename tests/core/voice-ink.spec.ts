import { quiet, quietMedia } from '../../scripts/quiet-media.mjs'
import { test, expect, type Page, type Locator } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const evidence = process.env.BEGINNER_EVIDENCE === '1'
const folder = 'docs/rework/beginner'
const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true }).first()

async function snapshot(component: Locator, file: string) {
  if (!evidence) return
  mkdirSync(folder, { recursive: true })
  await component.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
  await component.screenshot({ path: join(folder, file + '.png'), animations: 'disabled' })
}
function evidenceFile(name: string, details: unknown) {
  if (!evidence) return
  mkdirSync(folder, { recursive: true })
  writeFileSync(join(folder, name + '.json'), JSON.stringify(details, null, 2) + '\n')
}
function watch(page: Page) {
  const issues: string[] = []
  page.on('pageerror', (e) => issues.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') issues.push(m.text())
  })
  page.on('response', (r) => {
    if (r.status() >= 400) issues.push(r.status() + ' ' + new URL(r.url()).pathname)
  })
  return issues
}

// A generated tone replaces the microphone. In quiet runs the browser records
// and analyses that stream on a silent sink. Playback controls use simulated events.
async function virtualMic(page: Page) {
  await page.addInitScript(() => {
    let hz = 168
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
      configurable: true,
      value: async () => {
        const ctx = new AudioContext()
        const signal = ctx.createOscillator()
        const gain = ctx.createGain()
        const destination = ctx.createMediaStreamDestination()
        const change = () => {
          signal.frequency.value = hz || 168
          gain.gain.value = hz ? 0.14 : 0
        }
        change()
        window.addEventListener('user-test-hz', ((e: CustomEvent<number>) => {
          hz = e.detail
          change()
        }) as EventListener)
        signal.connect(gain).connect(destination)
        signal.start()
        await ctx.resume()
        const testWindow = window as unknown as { testMic: MediaStreamTrack }
        testWindow.testMic = destination.stream.getAudioTracks()[0]
        return destination.stream
      },
    })
  })
}

test('虚拟麦克风 · 两种基频实时可辨，回放保留双轨，静音不伪造音高', async ({ page, browserName }) => {
  await quietMedia(page.context(), { syntheticPitch: true })
  const issues = watch(page)
  await virtualMic(page)
  await page.goto('/#lesson/1/2')
  if (quiet) expect(await page.evaluate(() => Reflect.get(window, '__hiyoriTestMedia'))).toBe('simulated')
  const panel = page.locator('.recorder').first()
  const ref = panel.locator('[data-series="reference"]')
  const mine = panel.locator('[data-series="learner"]')
  const setSignal = (hz: number) =>
    page.evaluate((value) => {
      window.dispatchEvent(new CustomEvent('user-test-hz', { detail: value }))
    }, hz)
  await expect(ref).toBeAttached()
  const referenceFrames = Number(await ref.getAttribute('data-voiced'))
  expect(referenceFrames).toBeGreaterThan(15)
  await button(page, '听范读').click()
  await expect(button(page, '停止范读')).toBeVisible()
  await button(page, '开始录音').click()
  const live = panel.locator('[data-live-hz]')
  await expect(live).toHaveText(/16[78] Hz/)
  await expect.poll(async () => Number(await mine.getAttribute('data-voiced'))).toBeGreaterThan(8)
  const early = Number(await live.getAttribute('data-live-hz'))
  const before = await mine.getAttribute('d')
  await setSignal(247)
  await expect(live).toHaveText(/24[67] Hz/)
  const late = Number(await live.getAttribute('data-live-hz'))
  expect(Math.abs(early - 168)).toBeLessThanOrEqual(1)
  expect(Math.abs(late - 247)).toBeLessThanOrEqual(1)
  await expect.poll(async () => Number(await mine.getAttribute('data-voiced'))).toBeGreaterThan(18)
  expect(await mine.getAttribute('d')).not.toEqual(before)
  await expect(ref).toBeAttached()
  await snapshot(panel, 'pitch-live')
  await button(page, '停止录音').click()
  await expect(button(page, '回放录音')).toBeEnabled()
  const recordedFrames = Number(await mine.getAttribute('data-voiced'))
  expect(recordedFrames).toBeGreaterThan(12)
  await expect
    .poll(() =>
      page.evaluate(() => (window as unknown as { testMic: MediaStreamTrack }).testMic.readyState),
    )
    .toBe('ended')
  await button(page, '显示范读曲线').click()
  await expect(ref).toHaveCount(0)
  await expect(mine).toBeAttached()
  await button(page, '显示范读曲线').click()
  await expect(ref).toBeAttached()
  await button(page, '回放录音').click()
  await expect(panel.locator('audio')).toHaveJSProperty('paused', false)
  await expect(button(page, '已核对，继续')).toBeVisible()
  const widths = []
  for (const viewport of [
    ...(process.env.HIYORI_MOBILE === '1' ? [] : [{ width: 1440, height: 900 }]),
    { width: 390, height: 844 },
    { width: 320, height: 568 },
  ]) {
    await page.setViewportSize(viewport)
    await expect(mine).toBeAttached()
    await expect(ref).toBeAttached()
    const dims = await panel.evaluate((el) => ({
      viewport: innerWidth,
      content: document.documentElement.scrollWidth,
      panel: el.clientWidth,
      items: el.scrollWidth,
    }))
    widths.push(dims)
    expect(dims.content).toBeLessThanOrEqual(dims.viewport)
    expect(dims.items).toBeLessThanOrEqual(dims.panel + 1)
    if (viewport.width === 390) await snapshot(panel, 'pitch-mobile')
  }
  await setSignal(0)
  await button(page, '重新录音').click()
  await expect(page.getByText(/录音中（[12]\/90 秒）/)).toBeVisible()
  await button(page, '停止录音').click()
  await expect(panel).toContainText('录音不清晰')
  await expect(mine).toHaveCount(0)
  await expect(ref).toBeAttached()
  await page.setViewportSize({ width: 390, height: 844 })
  await snapshot(panel, 'pitch-silence')
  evidenceFile('pitch', {
    browserName,
    input: 'Web Audio virtual microphone, generated tones and silence',
    hz: [early, late],
    referenceFrames,
    recordedFrames,
    widths,
    issues,
  })
  expect(issues).toEqual([])
})

type Point = { x: number; y: number }
async function tracePaths(page: Page) {
  return page.locator('.ink [data-stroke]').evaluateAll((nodes) =>
    nodes.map((el) => {
      const line = el as SVGPathElement
      return Array.from({ length: 29 }, (_, i) => {
        const p = line.getPointAtLength((i * line.getTotalLength()) / 28).matrixTransform(line.getCTM()!)
        const box = line.ownerSVGElement!.getBoundingClientRect()
        return { x: p.x / box.width, y: p.y / box.height }
      })
    }),
  )
}
async function hand(page: Page, line: Point[], scale = 1, dx = 0, dy = 0) {
  const pad = page.locator('.ink canvas')
  await pad.scrollIntoViewIfNeeded()
  const box = (await pad.boundingBox())!
  for (const [index, p] of line.entries()) {
    const x = box.x + box.width * (0.5 + (p.x - 0.5) * scale) + dx
    const y = box.y + box.height * (0.5 + (p.y - 0.5) * scale) + dy
    await page.mouse.move(x, y)
    if (index === 0) await page.mouse.down()
  }
  await page.mouse.up()
}

test('新手手写 · 描红按落点纠错，盲写整字容许平移缩放且保留方向约束', async ({ page, browserName }) => {
  const issues = watch(page)
  await quietMedia(page.context())
  await page.goto('/#kana')
  await button(page, '手写').click()
  const panel = page.locator('.ink-practice')
  const area = panel.locator('.ink')
  const lines = await tracePaths(page)
  expect(lines).toHaveLength(3)
  await hand(page, lines[0].slice().reverse())
  await expect(panel).toContainText('方向反了')
  await hand(page, lines[0], 1, 0, 47)
  await expect(panel).toContainText('起笔')
  for (const stroke of lines) await hand(page, stroke)
  await expect(panel).toContainText('描红完成')
  await button(page, '盲写').click()
  await expect(area.locator('svg')).toHaveCount(0)
  await expect(page.locator('.kana-rows')).toBeHidden()
  await snapshot(panel, 'ink-blank')
  await hand(page, lines[0].slice().reverse(), 0.73, 18, -12)
  await button(page, '检查字形').click()
  await expect(panel).toContainText('还少 2 笔')
  await hand(page, lines[1], 0.73, 18, -12)
  await hand(page, lines[2], 0.73, 18, -12)
  await button(page, '检查字形').click()
  await expect(panel).toContainText('第 1 笔')
  await expect(panel).toContainText('方向反了')
  const guidance = await panel.getByRole('status').innerText()
  await expect(area.locator('.ink-comp')).toBeVisible()
  await snapshot(panel, 'ink-correction')
  await button(page, '重写').click()
  await expect(area.locator('svg')).toHaveCount(0)
  await page.setViewportSize({ width: 390, height: 844 })
  for (const stroke of lines) await hand(page, stroke, 0.73, 18, -12)
  await button(page, '检查字形').click()
  await expect(panel).toContainText('盲写完成')
  const transform = await area.locator('.ink-comp g').getAttribute('transform')
  const value = Number(transform?.match(/scale\(([^)]+)\)/)?.[1])
  expect(Math.abs(value - 0.73)).toBeLessThan(0.04)
  const widths = []
  for (const vp of [
    { width: 390, height: 844 },
    { width: 320, height: 568 },
  ]) {
    await page.setViewportSize(vp)
    const dims = await panel.evaluate((el) => ({
      viewport: innerWidth,
      content: document.documentElement.scrollWidth,
      panel: el.clientWidth,
      items: el.scrollWidth,
    }))
    expect(dims.content).toBeLessThanOrEqual(dims.viewport)
    expect(dims.items).toBeLessThanOrEqual(dims.panel + 1)
    widths.push(dims)
    if (vp.width === 390) await snapshot(panel, 'ink-mobile')
  }
  await button(page, '隐藏范字').click()
  await expect(area.locator('svg')).toHaveCount(0)
  await button(page, '描红').click()
  await expect(panel).toContainText('描红完成')
  await expect(page.locator('.kana-rows')).toBeVisible()
  evidenceFile('ink', {
    browserName,
    input: 'Pointer paths from visible あ SVG, resampled 29 points/stroke',
    scale: 0.73,
    offsetCssPx: [18, -12],
    guidance,
    transform,
    widths,
    issues,
  })
  expect(issues).toEqual([])
})
