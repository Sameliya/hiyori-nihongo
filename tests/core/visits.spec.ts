import type { Page } from '@playwright/test'
import type { Stamp } from '../../src/adventure/memory'
import { planFor } from '../../content/station'
import { expect, test } from '../observe'

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, screenshot: 'off' })

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
async function tap(page: Page, ...steps: string[]) {
  for (const name of steps) await button(page, name).tap()
}
const stamps = (page: Page, day = 1): Promise<Stamp[]> =>
  page.evaluate((d) => {
    const profile = JSON.parse(localStorage.getItem('hiyori.v1')!)
    return profile.domains!.recall![d]
  }, day)

test('送票后中断取伞，次日从首页续玩，订正与重试均不覆盖首答，六天后独立填写', async ({
  page,
  context,
}) => {
  const start = Date.parse('2027-01-10T09:00:00+08:00')
  const hour = 3600000
  const at = (hours: number) => context.clock.setFixedTime(start + hours * hour)
  await context.clock.install({ time: start })
  await at(0)
  await page.goto('/')
  await expect(page.locator('.status-dot.ready')).toBeVisible()
  await tap(page, '从第 1 站出发 已经认识假名', '回到手帐', '开始', '看日文')
  const byWindow = (await page.locator('.scene-script p').first().innerText()).includes('リンさん')
  const forTanaka = (await page.locator('.scene-step h2').innerText()).includes('田中')
  await tap(page, byWindow === forTanaka ? '交给靠走道的旅客' : '交给靠窗的旅客')
  await expect(page.locator('.scene-outcome .warn')).toContainText('小晴')
  await expect(page.locator('.encounter-proof')).toHaveCount(0)
  await tap(page, byWindow === forTanaka ? '交给靠窗的旅客' : '交给靠走道的旅客', '继续')
  await tap(page, '听田中的留言', '继续', '看日文', '日语老师', '继续')
  await tap(page, '私は', '留学生', 'です。', '替林报身份', '完成委托')
  await expect(page.getByRole('heading', { name: '委托完成' })).toBeVisible()
  await tap(page, '下一站 取回雨伞', '看日文')
  const wanted = (await page.locator('.scene-script').innerText()).includes('白') ? '白伞' : '黑伞'
  await tap(page, wanted, '继续', '林自己拿', '继续')
  const speaker = await page.locator('.guest.talking').innerText()
  await page.close()

  await at(25)
  const next = await context.newPage()
  await next.goto('/')
  await expect(next).toHaveURL('/')
  await expect(next.locator('.journal-day')).toHaveText('第 02 站')
  await expect(next.locator('.today-link')).toBeVisible()
  await next.locator('.leaf-more').tap()
  await expect(button(next, '1 站等你回访')).toBeVisible()
  await expect(next.locator('.flow-step').nth(1)).toContainText('第 3/4 步')
  await tap(next, '继续')
  await expect(next).toHaveURL(/#adventure\/2$/)
  await expect(next.locator('.guest.talking')).toHaveText(speaker, { useInnerText: true })
  await expect(next.locator('.guest').filter({ hasText: '林' })).toContainText(wanted)
  await tap(next, speaker.includes('林') ? 'これ' : 'それ', '继续', '回到手帐')
  await next.locator('.leaf-more').tap()
  await tap(next, '1 站等你回访')
  await expect(next).toHaveURL(/#recall\/2$/)
  await expect(next.locator('.visit-origin')).toContainText('选择')
  await tap(next, 'ミカ')
  await expect(next.locator('.visit-feedback')).toContainText('你的答案是「ミカ」')
  await tap(next, '假名键盘', 'ま行', 'も', 'ら行', 'り')
  await expect(next.getByLabel('订正内容')).toHaveValue('もり')
  await tap(next, '订正')
  await expect(next.locator('.visit-feedback')).toContainText('已保存订正')
  await tap(next, '收进手帐')
  await expect(next.locator('.visit-schedule')).toContainText('再试一次')
  const first = { first: 'ミカ', firstHit: false, firstAt: start + 25 * hour }
  expect(await stamps(next)).toMatchObject([
    { ...first, hit: false, corrected: true, closed: true, tries: 1 },
  ])

  await at(50)
  await next.goto('/#recall')
  await expect(next.locator('.visit-origin')).toContainText('再试一次')
  await tap(next, '森')
  await expect(next.locator('.visit-feedback')).toContainText('这次答对了')
  await expect(next.locator('.visit-feedback')).toContainText('首次答错')
  await tap(next, '收进手帐')
  await expect(next.locator('.visit-schedule')).toContainText('填空')
  await expect(next.getByText(/隔日新题答对/)).toContainText('隔日新题答对 0/1 题')
  const retry = { ...first, last: '森', hit: true, closed: true, tries: 2 }
  expect(await stamps(next)).toMatchObject([retry])

  await at(50 + 143)
  await next.reload()
  await expect(next.locator('.visit-schedule')).toContainText('填空')
  await expect(next.getByLabel('补全空白')).toHaveCount(0)
  await at(50 + 144)
  await next.reload()
  await expect(next.locator('.visit-origin')).toContainText('填空')
  await expect(next.locator('.visit-choices')).toHaveCount(0)
  await next.getByLabel('补全空白').fill('です')
  await tap(next, '交给小晴')
  await expect(next.locator('.visit-feedback')).toContainText('首次答对')
  await tap(next, '收进手帐')
  await expect(next.getByText('1 站已完成两次回访')).toBeVisible()
  await expect(next.getByText(/隔日新题答对/)).toContainText('隔日新题答对 1/2 题')
  expect(await stamps(next)).toMatchObject([
    retry,
    { first: 'です', firstHit: true, hit: true, closed: true, tries: 1 },
  ])
})

test('断网订正「それ」拒绝错词，接受「ソレ。」并在重开后保留原始作答', async ({ page, context }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  const start = Date.UTC(2027, 0, 11, 3)
  await context.clock.setFixedTime(start)
  await page.goto('/#adventure/2')
  await expect(page.locator('.status-dot.ready')).toBeVisible()
  await tap(page, '看日文')
  const white = (await page.locator('.scene-script').innerText()).includes('白')
  await tap(page, white ? '白伞' : '黑伞', '继续', '林自己拿', '继续')
  const lin = (await page.locator('.guest.talking').innerText()).includes('林')
  await tap(page, lin ? 'これ' : 'それ', '继续', lin ? 'それ' : 'これ', '完成委托')
  await expect(page.getByRole('heading', { name: '委托完成' })).toBeVisible()
  await context.clock.setFixedTime(start + 25 * 3600000)
  await context.setOffline(true)
  await page.goto('/#recall')
  await tap(page, 'あれ')
  const input = page.getByLabel('订正内容')
  await input.fill('コレ。')
  await tap(page, '订正')
  const warning = page.locator('.visit-form [role="alert"]')
  await expect(warning).toBeInViewport()
  await expect(input).toBeInViewport()
  await expect(input).toHaveAttribute('aria-invalid', 'true')
  await expect(input).toHaveAccessibleDescription(/只填空白处/)
  await expect(input).toHaveValue('コレ。')
  const [before] = await stamps(page, 2)
  expect(before).toMatchObject({ first: 'あれ', firstHit: false, hit: false, corrected: false, tries: 1 })
  await input.fill('ソレ。')
  await expect(input).toHaveAttribute('aria-invalid', 'false')
  await expect(warning).toHaveCount(0)
  await tap(page, '订正')
  await expect(page.locator('.visit-feedback')).toContainText('已保存订正')
  await expect(page.locator('.visit-paper [role="alert"]')).toHaveCount(0)
  await page.reload()
  await expect(page.locator('.visit-feedback')).toContainText('你的答案是「あれ」')
  await expect(page.locator('.visit-feedback')).toContainText('已保存订正')
  await expect(input).toHaveCount(0)
  expect(await stamps(page, 2)).toEqual([{ ...before, corrected: true }])
  await tap(page, '收进手帐')
  await expect(page.locator('.visit-schedule')).toContainText('再试一次')
  await expect(page.locator('.visit-report').first()).toContainText('隔日新题答对 0/1 题')
  expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true)
})

test('从第 91 站进入加练时默认选中剧场词组，结束后回到同一页手帐', async ({ page }) => {
  await page.goto('/#journal/91')
  await page.locator('.leaf-more').tap()
  await tap(page, 'N1 词汇加练')
  await expect(page).toHaveURL(/#advanced\/91$/)
  await expect(page.getByLabel('选择加练主题').locator('option:checked')).toContainText('第 91 站')
  await expect(page.locator('.practice-jp')).toContainText('当日券')
  await tap(page, '回到手帐')
  await expect(page).toHaveURL(/#journal\/91(?:\/advanced)?$/)
  await expect(page.locator('.journal-day')).toHaveText('第 91 站')
  await expect(page.getByRole('heading', { name: planFor(91).topic })).toBeVisible()
})
