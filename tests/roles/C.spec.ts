import { test, expect, record } from '../observe'
import type { Page } from '@playwright/test'

// Every case uses the same controls available to a learner. The fixture gives each role a clean profile.
async function start(page: Page) {
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  await page.getByRole('button', { name: '开始学习', exact: true }).click()
  await expect(page.getByLabel('跳转课程')).toBeVisible()
}
async function lesson(page: Page, day: number) {
  await page.getByLabel('跳转课程').selectOption(String(day))
  await expect(page.getByLabel('跳转课程')).toHaveValue(String(day))
  await page.getByText('核心新知', { exact: true }).first().click()
  await expect(page.locator('.grammar-block')).toBeVisible()
}
const checks = [
  {
    day: 8,
    expected: true,
    sentence: '図書館に勉強しに行き、閲覧室で新聞を読みます。',
    reason: '前半是移动目的地，后半才是动作地点。',
  },
  {
    day: 16,
    expected: true,
    sentence: '係の人がドアを開きました。',
    reason: 'ドアを開く读ひらく时是合法的他动词用法。',
  },
  {
    day: 22,
    expected: true,
    sentence: '私が駅に着くと、父が迎えに来てくれました。',
    reason: '从句的私が不是主句施事，给我帮助的是父亲。',
  },
  {
    day: 17,
    expected: false,
    sentence: 'この場所は友達と会う場所である。',
    reason: '名词后的书面断定である不是有意留下的结果。',
  },
  {
    day: 38,
    expected: false,
    sentence: '走る前に、包丁でトマトを切った。',
    reason: '切った是独立动词，没有动词连用形在前。',
  },
  {
    day: 58,
    expected: false,
    sentence: '駅を出れば、映画館までは歩いて五分ほどです。',
    reason: '五分ほど表约数，不构成同词重复的程度关联。',
  },
  {
    day: 8,
    expected: false,
    sentence: '毎朝、図書館に勉強します。',
    reason: '只说学习发生的场所时需要で。',
  },
  {
    day: 16,
    expected: false,
    sentence: '係の人がドアを閉まりました。',
    reason: '閉まる作自动词不能与表示动作对象的を搭配。',
  },
  {
    day: 22,
    expected: false,
    sentence: '私が妹に道を教えてくれました。',
    reason: '第一人称主语是帮助别人的施事，授受方向有误。',
  },
  {
    day: 17,
    expected: true,
    sentence: '入口に案内図が貼ってあります。',
    reason: '人为粘贴后的结果仍然保留。',
  },
  {
    day: 38,
    expected: true,
    sentence: '雨の中、最後まで走り切った。',
    reason: '走り接切った构成复合动词。',
  },
  {
    day: 58,
    expected: true,
    sentence: '字幕は短ければ短いほど読みやすい。',
    reason: '同一い形容词的条件形与原形构成程度关联。',
  },
] as const
test('C 教学边界：助词、自他、授受、复合动词与构式反例', async ({ page }) => {
  await start(page)
  for (const [index, row] of checks.entries()) {
    await lesson(page, row.day)
    await page.getByText('主动写作', { exact: true }).first().click()
    await page.getByRole('button', { name: '造句', exact: true }).click()
    await page.getByLabel('在这里写下你的造句').fill(row.sentence)
    await page.getByRole('button', { name: '提交造句', exact: true }).click()
    const result = page.locator('.feedback').first()
    await expect(result).toBeVisible()
    const prompt = await page.locator('h3.prompt').innerText()
    const feedback = await result.innerText()
    const note = await page.locator('.sentence-note').first().innerText()
    const actual = await result.evaluate((e) => e.classList.contains('ok'))
    await page
      .locator('.sentence-note')
      .first()
      .evaluate((e) => e.scrollIntoView({ block: 'center' }))
    await record(page, 'C-rule-' + String(index + 1).padStart(2, '0') + '-d' + row.day, {
      ...row,
      prompt,
      feedback,
      note,
      actual,
    })
    expect.soft(actual, 'Day ' + row.day + ' ' + row.sentence + ' ' + row.reason).toBe(row.expected)
  }
})

type Expected = [
  word: string,
  kana: string,
  syntax: string,
  target: string,
  reading: string,
  answer: string,
]
const evidence: Record<number, Expected> = {
  8: ['切手', 'きって', '场所＋で', '喫茶店', 'きっさてん', '在咖啡馆学日语'],
  13: ['眼鏡', 'めがね', '～ている', '時計', 'とけい', '他在钟下打电话'],
  27: ['果物', 'くだもの', '～なら', '朝市', 'あさいち', '十点左右再去，也有机会买到便宜的蔬菜'],
  29: [
    '中国語',
    'ちゅうごくご',
    '动词可能形',
    '観光案内所',
    'かんこうあんないじょ',
    '涉及历史的复杂问题还应付不了',
  ],
  49: ['乾燥機', 'かんそうき', '～ことになっている', '十分', 'じゅっぷん', '洗濯機で自分の服を洗う'],
  41: ['司会', 'しかい', '～最中に', '最中', 'さいちゅう', '話すのをやめ、時計をマイクに近づけた'],
  73: ['校則', 'こうそく', '～ものの', '制服', 'せいふく', '好まれる色から、教室での保管場所へ変わった'],
  80: [
    '省略',
    'しょうりゃく',
    '～ないことには',
    '翻訳',
    'ほんやく',
    '書かれていない主語を補うと原作に残る複数の読み方を狭める場合があるから',
  ],
  90: [
    '改修',
    'かいしゅう',
    '～を余儀なくされる',
    '観測',
    'かんそく',
    '記録はあるが、地点の変更をまたいで同じ傾向を読むことには留保が要る',
  ],
  94: [
    '伏せる',
    'ふせる',
    '～べく',
    '随筆',
    'ずいひつ',
    '再読と署名の効果が重なる点を改めたが、特定の署名の効果を知名度一般の効果とは言えない',
  ],
}
function sampledLessons() {
  const seed = 20261227
  let x = seed
  const dayIds: number[] = []
  for (const [first, last] of [
    [1, 15],
    [16, 35],
    [36, 60],
    [61, 85],
    [86, 100],
  ]) {
    for (let i = 0; i < 2; i++) {
      x = (Math.imul(1664525, x) + 1013904223) >>> 0
      dayIds.push(first + Math.floor(((last - first + 1) * x) / 0x100000000))
    }
  }
  return { seed, dayIds }
}
test('C 分层抽查：十课字词、句法、读音与证据推断', async ({ page }) => {
  const { seed, dayIds } = sampledLessons()
  await start(page)
  for (const day of dayIds) {
    const [word, kana, syntax, target, reading, answer] = evidence[day]
    await lesson(page, day)
    const core = page.locator('.grammar-block').first()
    const grammar = await core.innerText()
    expect.soft(grammar).toContain(syntax)
    expect.soft(grammar).toContain('易混辨析')
    expect.soft(grammar).toContain('接续')
    const card = page
      .locator('.word-list .word-card')
      .filter({ has: page.getByText(word, { exact: true }) })
      .first()
    await card.scrollIntoViewIfNeeded()
    const text = await card.innerText()
    expect.soft(text).toContain(kana)
    expect.soft((await card.locator('.example').innerText()).length).toBeGreaterThan(4)
    await page.getByText('分级精读', { exact: true }).first().click()
    const passage = page.locator('.passage.reading')
    await expect(passage).toBeVisible()
    const ruby = await passage
      .locator('ruby')
      .evaluateAll((items) =>
        items.map((r) => [r.firstChild?.textContent || '', r.querySelector('rt')?.textContent || '']),
      )
    const seen = ruby.filter(([漢]) => 漢.includes(target))
    expect
      .soft(
        seen.some(([, r]) => r.includes(reading)),
        'D' + day + ' ' + target + ' ' + reading + ' ' + JSON.stringify(seen),
      )
      .toBe(true)
    await page.getByRole('button', { name: '注音开', exact: true }).click()
    await expect(passage.locator('ruby')).toHaveCount(0)
    const raw = await passage.innerText()
    await page.getByRole('button', { name: '注音关', exact: true }).click()
    await expect(passage.locator('ruby')).toHaveCount(ruby.length)
    await page.getByRole('button', { name: '对照译文' }).click()
    await page.getByRole('button', { name: '点亮全句' }).click()
    const pieces = await page.locator('.parsed button.lit').allTextContents()
    expect.soft(pieces.length).toBeGreaterThanOrEqual(3)
    expect.soft(raw).toContain(pieces.join(''))
    await page.locator('.answer-grid').getByText(answer, { exact: true }).click()
    const why = await page.locator('.question-card .feedback').innerText()
    expect.soft(why).toContain('回答正确')
    await passage.evaluate((e) => e.scrollIntoView({ block: 'center' }))
    await record(page, 'C-sample-d' + day, {
      seed,
      dayIds,
      day,
      grammar,
      word: text,
      passage: raw,
      ruby,
      focus: [target, reading],
      pieces,
      answer,
      why,
    })
  }
})

test('C 迁移与高低音：同形异义、同音异调、授受手册回到造句', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  await page.getByRole('button', { name: '查词', exact: true }).first().click()
  const box = page.getByLabel('查词内容')
  const examples: [string, RegExp, string, number, string][] = [
    ['手紙', /书信|信件/, 'てがみ', 0, 'LHH'],
    ['丈夫', /结实|健康/, 'じょうぶ', 0, 'LHH'],
    ['勉強', /学习/, 'べんきょう', 0, 'LHHH'],
    ['雨', /雨/, 'あめ', 1, 'HL'],
    ['飴', /糖/, 'あめ', 0, 'LH'],
    ['箸', /筷/, 'はし', 1, 'HL'],
    ['橋', /桥/, 'はし', 2, 'LH'],
    ['端', /端|头尾/, 'はし', 0, 'LH'],
  ]
  const found = []
  for (const [word, gloss, reading, accent, pattern] of examples) {
    await box.fill(word)
    const entry = page.locator('.dictionary .word-card').first()
    await expect(entry.locator('strong').first()).toHaveText(word)
    const text = await entry.innerText()
    const pitch = await entry
      .locator('.pitch span[lang=ja] > span')
      .evaluateAll((parts) => parts.map((n) => (n.classList.contains('high') ? 'H' : 'L')).join(''))
    const drop = await entry
      .locator('.pitch span[lang=ja] > span')
      .evaluateAll((parts) => parts.findIndex((n) => !!n.querySelector('i')) + 1)
    found.push({ word, reading, accent, pattern, text, pitch, drop })
    expect.soft(text).toMatch(gloss)
    expect.soft(text).toContain(reading)
    expect.soft(text).toContain(String(accent) + ' 型')
    expect.soft(pitch).toEqual(pattern)
    expect.soft(drop).toEqual(accent)
  }
  await box.fill('hashi')
  const terms = await page.locator('.dictionary .word-card strong').allTextContents()
  expect.soft(terms).toEqual(expect.arrayContaining(['箸', '橋', '端']))
  await record(page, 'C-pitch-hashi', { found, terms })
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: '工具箱', exact: true }).first().click()
  await page.getByText('语法手册', { exact: true }).first().click()
  await page.getByLabel('语法级别').selectOption('N4')
  await page.getByLabel('检索语法').fill('てくれる')
  await page.locator('.gram-picks button').filter({ hasText: 'てくれる' }).first().click()
  const block = await page.locator('.grammar-block').first().innerText()
  expect.soft(block).toContain('受益')
  expect.soft(block).toContain('私に')
  await record(page, 'C-transfer-handbook', { block })
  await page.getByRole('button', { name: /在 Day 22 练造句/ }).click()
  await expect(page.getByLabel('跳转课程')).toHaveValue('22')
  await expect(page.getByRole('heading', { name: '写作工坊' })).toBeVisible()
  const selected = await page.locator('.writing-tabs button[aria-pressed="true"]').innerText()
  await record(page, 'C-handbook-return', {
    clicked: '在 Day 22 练造句',
    selected,
    output: await page.locator('.writing-tabs').locator('..').innerText(),
  })
  expect.soft(selected.trim(), '从手册点击“在 Day 22 练造句”应直接到限定语法输入框').toBe('造句')
})
test('C 模考：读音、排序、读解证据与交卷复核', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  await page.getByRole('button', { name: '模拟考', exact: true }).first().click()
  await page.locator('.exam-row').filter({ hasText: 'N3' }).click()
  await page.getByRole('button', { name: '自由练习' }).click()
  const selected = []
  for (const [n, a] of [
    [1, 'せまく'],
    [49, '連れていって'],
    [71, '木の切り方と板のつなぎ方'],
  ] as const) {
    await page.getByLabel('跳至第 ' + n + ' 题').click()
    const q = page.locator('.question-card')
    const label = await q.locator('.badge').innerText()
    await q.getByText(a, { exact: true }).click()
    const choice = await q.locator('.answer[aria-pressed="true"]').innerText()
    selected.push({ n, label, prompt: await q.locator('h3').innerText(), choice })
    expect.soft(choice).toContain(a)
  }
  await record(page, 'C-exam-N3-sampled', { selected })
  await page.getByRole('button', { name: '交卷', exact: true }).click()
  await page.getByRole('button', { name: '确认交卷' }).click()
  await expect(page.getByRole('heading', { name: '逐题解析' })).toBeVisible()
  const verified = []
  for (const { n } of selected) {
    await page
      .locator('.numbers')
      .getByRole('button', { name: String(n), exact: true })
      .click()
    const feedback = await page.locator('.question-card .feedback').innerText()
    expect.soft(feedback).toContain('回答正确')
    verified.push({ n, feedback })
  }
  await page.locator('.question-card .feedback').scrollIntoViewIfNeeded()
  await record(page, 'C-exam-N3-key', {
    verified,
    scope: '抽查三题，其他题主动留空，与整卷完成用例分离。',
  })
})
