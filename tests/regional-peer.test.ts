import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { routeFor } from '../content/journey'
import { puzzle, type Mission, type Round } from '../src/regional/types'
import { regions } from '../src/regional/registry'
import { evidenceOrder, legal, solved } from '../src/regional/engine'
import type { Course } from '../src/lib/course'
import { taskFor } from '../src/adventure/scenes'
import { advance, canResubmit, start, type Task } from '../src/adventure/session'
import { allowsEncounter, encounterFor } from '../src/encounter/engine'
import { firstReminder } from '../src/encounter/reminders'

const source: Course[] = JSON.parse(readFileSync('public/library.json', 'utf8')).courses
const missions = Object.fromEntries(
  regions.map(
    ([, id]) =>
      [id, JSON.parse(readFileSync('content/regional/' + id + '.json', 'utf8')) as Mission] as const,
  ),
)

// Count complete submissions. A row with two switches is not necessarily
// a binary task. Selecting two pieces in either order is the same pack.
function answers(task: Task) {
  const b = task.beat
  if (!b || task.choices.length) return [...task.choices]
  if (b.mode === 'dial') {
    let all = ['']
    for (const [, ...row] of b.dials) {
      all = all.flatMap((prefix) => row.map((_, i) => (prefix ? prefix + '.' : '') + i))
    }
    return all
  }
  const candidates: string[] = []
  function extend(ids: number[], bank: number[], packed: boolean, n: number) {
    if (ids.length === n || (packed && ids.length)) candidates.push(ids.join('.'))
    if (ids.length === n) return
    for (const id of bank) {
      extend(
        [...ids, id],
        bank.filter((v) => (packed ? v > id : v !== id)),
        packed,
        n,
      )
    }
  }
  const packed = b.mode === 'pack'
  extend(
    [],
    b.items.map((_, i) => i),
    packed,
    packed ? b.items.length : b.answer.length,
  )
  return candidates
}

test('前 11 站按整题计数，首错可直接订正，含首站在内第二次作答仍错才须核对证据', () => {
  const doors = new Set<string>()
  const graded = new Set<string>()
  const certain = new Set<string>()
  for (const lesson of source.slice(0, 11)) {
    const day = lesson.day
    const course = { ...lesson, ...routeFor(day) }
    const stop = { day, task: '', title: lesson.title, steps: 4 as const }
    for (const branch of [0, 1]) {
      for (let seed = 0; seed < 8; seed++) {
        let s = start(seed)
        for (let i = 1; i <= stop.steps; i++) {
          const task = taskFor(stop, course, s)!
          const step = day + '/' + i
          const choices = answers(task)
          const winners = choices.filter(task.accepts)
          const misses = choices.filter((v) => !task.accepts(v))
          assert(winners.length, step)
          if (task.lines) s = advance(stop, s, task, { type: 'showText' })
          if (task.branch) {
            doors.add(step)
            assert.equal(choices.length, 2, step)
            assert.equal(misses.length, 0, step)
          } else {
            graded.add(step)
            assert(misses.length > 0, step)
          }
          const action = (value: string, repeat = false) =>
            task.choices.length
              ? { type: 'answer' as const, value, repeat }
              : { type: 'deliver' as const, repeat }
          const act = (value: string, state = s, repeat = false) =>
            advance(
              stop,
              task.choices.length
                ? state
                : { ...state, current: { ...state.current, ink: value.split('.').map(Number) } },
              task,
              action(value, repeat),
            )
          if (misses.length) {
            if (misses.length === 1) certain.add(step)
            const wrong = act(misses[0])
            const p = { drafts: {} }
            assert.equal(wrong.current.misses, 1, step)
            assert.equal(wrong.current.first, misses[0], step)
            const message = firstReminder(day, wrong)
            assert(message, step)
            for (const other of misses.slice(1)) {
              const retry = act(other)
              assert.deepEqual(firstReminder(day, retry), message, step + ' 首错不暴露某格对错')
            }
            assert.equal(encounterFor(p, stop, course, wrong), null, step)
            assert(allowsEncounter(p, stop, course, wrong, action(winners[0])), step)
            const fixed = act(winners[0], wrong)
            assert(fixed.current.solved, step)
            assert.equal(fixed.current.first, misses[0], step)
            assert.equal(fixed.current.misses, 1, step)
            // Retrying a duplicate event after reload must never count as an
            // additional mistake. Reconfirming the answer deliberately can.
            assert.equal(act(misses[0], wrong).current.misses, 1, step)
            assert(canResubmit(day, wrong), step)
            const second = act(misses[1] ?? misses[0], wrong, misses.length === 1)
            assert.equal(second.current.misses, 2, step)
            assert.equal(firstReminder(day, second), undefined, step)
            const proof = encounterFor(p, stop, course, second)
            assert(proof && proof.fragments.length >= 3, step)
            assert.equal(new Set(proof.fragments).size, proof.fragments.length, step)
            assert(!allowsEncounter(p, stop, course, second, action(winners[0])), step)
            assert(!allowsEncounter(p, stop, course, second, { type: 'deliver' }), step)
          }
          s = act(winners[task.branch ? branch : 0])
          assert(s.current.solved, step)
          s = advance(stop, s, task, { type: 'next' })
        }
      }
    }
  }
  assert.equal(doors.size, 10)
  assert.equal(graded.size, 34)
  assert.deepEqual([...certain], ['1/1'])
})

// Independent reading of the guest's request and the accompanying notes.
// Compare meaning rather than array positions, even after a tray is shuffled.
// Matching only the expected cell index would miss a label or source swap.
type Scenario = {
  labels?: string[]
  exclude?: string[]
  counts?: number[]
  cues: string[]
}
type Route = (alternate: boolean) => Scenario[]
const strip = (labels: string[], ...cues: string[]): Scenario => ({ labels, cues })
const photo = (labels: string[], exclude: string[], ...cues: string[]): Scenario => ({
  labels,
  exclude,
  cues,
})
const tally = (counts: number[], ...cues: string[]): Scenario => ({ counts, cues })
const checks: Record<string, Route> = {
  naha: (b) => [
    strip(['入口', '号码牌', '椅子', '庭院'], '番号札を一枚'),
    strip(['喷泉前', '蓝衬衫', '帽子拿在手里'], '手に持って'),
    photo([b ? '美纪' : '林', '蓝鱼碗'], ['展示室'], '展示室では'),
  ],
  kobe: (b) => [
    strip(['看海', '找唱片'], 'レコードを探し'),
    strip(['入口', '入口侧小台', '阅读席', '收银台'], '入口の横の台'),
    photo(['夜行巴士', '东京到大阪', b ? '旧车票' : '毛毯'], [], '東京から大阪'),
  ],
  nara: (b) => [
    photo(['那位女士', '车票', '妹妹'], [], '妹の切符'),
    tally([1 + 1, 1, 2 - 1 - 1], '私は見学だけ'),
    b ? strip(['进博物馆', '雨停后散步'], '雨が止んだら') : strip(['到站打电话', '进博物馆'], '博物館へ'),
  ],
  osaka: (b) => [
    strip(['中文指路', '日文指路', '周末早班'], '土曜日と日曜日'),
    tally([1, 2 - 1, 5 - 2], '歩いて五分'),
    strip(['东口', '坡道', '钟楼', b ? '长椅' : '时刻牌', '会场'], '今日は近いほう'),
  ],
  kurashiki: (b) => [
    strip(['桥上', '红邮筒', '对面楼下', '戏院二楼'], 'ポストまで', '一マス'),
    photo(['素面蓝本', '未写完的明信片'], ['地址'], '青い無地', '住所'),
    b
      ? strip(['配達日の変更', '配送会社へ'], '配送会社', '用件と問い合わせ先')
      : strip(['今朝', '工房を出た'], '今朝', '出た時刻'),
  ],
  aizome: (b) => [
    strip(['先回放', '只补录那一句'], 'そこだけ', '聞き取れませんでした'),
    tally([1, 4 - 1, 3], '初めの一回', '四回'),
    photo(['摊开的湿布', b ? '走廊牌' : '剪辑板'], [], '今は広げて', b ? '廊下の注意書き' : '編集用の札'),
  ],
  hida: (b) => [
    strip(['朝市口', '借来的伞', '女儿的画', '花店'], '娘が描いた絵', '傘を取りに'),
    photo(['弯黄瓜'], ['观众席'], '客席は撮らない', '曲がったきゅうり'),
    tally(b ? [1, 2 * 2, 3] : [3, 1 * 2, 2], '箱のきゅうり', b ? '袋入りを二つ' : '袋入りを一つ'),
  ],
  kanazawa: (b) => [
    tally([6, 1 + 1, 2], '六人が賛成', '反対と書き足し'),
    strip(['编辑部', '路边树荫', '街角钟下', '展厅'], '日陰が必要', '一か所目は長く休む人'),
    b
      ? strip(['日曜の券は月曜も有効', '別館で写真を見た可能性'], 'かもしれません', '断定せず')
      : strip(['本館は月曜休み', '日曜の券は月曜も有効'], '日曜日に買った券', '休館と券の効力'),
  ],
  gokayama: (b) => [
    strip(['手指空座位', '「ここ、いいですか」'], '空いている席', '直前'),
    photo(['破口特写', '撑开的整把伞'], ['店家电话'], '傘を開いた', '電話番号'),
    tally(b ? [2, 1 + 1] : [2 + 1, 1], '川の音と時計の音', b ? '返事が届くまで' : '確認は済んで'),
  ],
  yokohama: (b) => [
    photo(['作品编号', '刊登用途'], ['家属住址'], '番号と用途', 'ご家族の住所'),
    tally([2, 8 - 2, 4], '二件から八件', '前年より増えた分'),
    b
      ? strip(['本物は台所から出たらしい', '最初の猫は別の猫だろう'], '別の猫だった', '推測は断定に')
      : strip(['祖父はクロだと記した', '本物は台所から出たらしい'], 'クロに相違ない', '祖父の最初の記述'),
  ],
  aomori: (b) => [
    tally([1, 4 * 2 - 1, 1], '一つだけ仮', '二教室分'),
    strip(
      ['貼る場所は展示室の扉', '展示室での飲食は禁止', '休憩室へは左手'],
      '展示室の扉に貼ろう',
      '休憩室は展示室の扉を出て左',
    ),
    strip(
      ['商店街', '客流调查处', '钟楼', b ? '鱼店门前' : '书店后巷', '北口'],
      '一番多い時間帯',
      b ? '魚屋の前' : '本屋の裏',
    ),
  ],
  otaru: (b) => [
    strip(['车站', '站前事务所', '木桥', '东码头'], '駅前の事務所', '木の橋'),
    tally([5, 5 + 3, 5 + 3], '合わせて五十五個', 'さらに三個'),
    b
      ? strip(['音の地図を描き始める', '帰り道でも音を探す'], '帰り道まで', 'いつまで続いた')
      : strip(['月さえ見えなかった', '音の地図を描き始める'], '月も見えなかった', '空の様子'),
  ],
  gunma: (b) => [
    photo(['两案差别', '窗口号牌'], [], '二つの案の違い', '窓口の番号札'),
    strip(['录音许可', '红◎初日', '红◎担当', '红◎人数'], '取材を始める前', '赤丸は初日'),
    tally(
      [30 / (b ? 5 : 10), (40 - 30) / (b ? 5 : 10), 5],
      'そのうち五人',
      b ? '五人を一組' : '十人を一組',
    ),
  ],
  theatre: (b) => [
    strip(['制作室', '东口内', '正门内', '观察点'], '両方の入口', '東口から始めて'),
    strip(
      ['翌朝も七分遅れていた', '子どもを安心させるためとも読める', '理由は本人から明示されていない'],
      '明言していません',
      '本人の説明',
    ),
    b
      ? photo(['网站公开', '会场放映后'], [], '会場上映後', 'ウェブ公開の時期')
      : photo(['画面人物协商', '入选后'], [], '入選後', '人物が映って'),
  ],
  tokyo: (b) => [
    tally([3, 0, 26 - 1 - 24], '上限を一万円', '万円単位'),
    photo(['作品名', '观众的手', '画中手'], ['手势解说', '指向说明'], '入口には作品名', 'まねをする'),
    b
      ? strip(['名前を聞かずに終えた', '手を重ねて教え合った'], '手を重ねて', '名前のこと')
      : strip(['応じ合う間は待つ', '一人だけ取り残されたら声を掛ける'], '取り残されたら', 'どこまで待ち'),
  ],
}

test('区域验收覆盖所有章末任务', () => {
  assert.deepEqual(
    Object.keys(checks),
    regions.map((r) => r[1]),
  )
})

// Count a shared round once. Replaying a fork adds only the changed task.
const layouts = regions.flatMap(([, id]) => {
  const m = missions[id]
  return m.rounds.flatMap((r, stage) =>
    (r.alt ? ([0, 1] as const) : ([0] as const)).map((b) => ({
      task: puzzle(m, stage, b),
      stage,
      branch: b,
    })),
  )
})
function frequencies(positions: string[]) {
  const counts = new Map<string, number>()
  for (const key of positions) counts.set(key, (counts.get(key) ?? 0) + 1)
  return [...counts.values()]
}
function balanced(positions: string[], choices: number, label: string) {
  const seen = frequencies(positions)
  assert.equal(seen.length, choices, label + ' 有位置从未用到')
  assert(Math.max(...seen) - Math.min(...seen) <= 1, label + ' 位置偏差过大')
}

test('九处起点各异，换站后不能沿用整条手势，分支也要改变方向', () => {
  const paths = layouts.filter(({ task }) => task.kind === 'walk')
  const originals = paths.filter(({ branch }) => !branch).map(({ task }) => task)
  const starts = originals.map((q) => q.start)
  assert.deepEqual(starts.sort(), [0, 1, 2, 3, 4, 5, 6, 7, 8])
  assert(originals.filter((q) => !q.answer.includes(4)).length >= 3, '应保留沿外圈走完的路线')
  for (const [i, q] of originals.entries()) {
    if (!i) continue
    const previous = originals[i - 1].answer
    assert.notDeepEqual(q.answer.slice(0, 3), previous.slice(0, 3), '相邻两站开头不重复')
    assert.notDeepEqual(q.answer.slice(-3), previous.slice(-3), '相邻两站收尾不重复')
  }
  const gestures = paths.map(({ task: { answer } }) => answer.slice(1).map((cell, i) => cell - answer[i]))
  assert.equal(new Set(gestures.map((steps) => steps.join())).size, paths.length)
  balanced(
    gestures.map(([first]) => String(first)),
    4,
    '第一步',
  )
})

test('取景覆盖四角，剪辑分散首尾位置，整组拨珠不复用', () => {
  const beads = layouts.filter(({ task }) => task.kind === 'beads')
  assert.equal(new Set(beads.map(({ task }) => task.answer.join())).size, beads.length)
  for (const includeForks of [false, true]) {
    const tasks = layouts.filter(({ branch }) => includeForks || !branch).map(({ task }) => task)
    const frames = tasks.filter((q) => q.kind === 'frame').map((q) => q.answer.join())
    balanced(frames, 4, '取景')
    const cuts = tasks.filter((q) => q.kind === 'trim')
    const spans = frequencies(cuts.map((q) => q.answer.join()))
    assert(spans.length >= 10)
    assert(Math.max(...spans) <= (includeForks ? 3 : 2))
    if (!includeForks) {
      for (const positions of [frames, cuts.map((q) => q.answer.join())]) {
        assert(
          positions.every((value, i) => value !== positions[i - 1]),
          '主线连续两题位置重复',
        )
      }
    }
  }
})

test('核对依据按屏幕顺序统计，同时检查原话和便签中各选第几条', () => {
  const proofs = layouts.map(({ task: q, stage, branch }) => {
    const order = evidenceOrder(q, stage)
    const slots = order.flatMap((id, i) => (q.proof.includes(id) ? [i] : []))
    if (slots.length === 1) return { branch, at: slots.join() }
    const pair = [false, true].map((note) => {
      const group = order.filter((id) => q.note.includes(q.evidence[id]) === note)
      assert.equal(group.length, 2, q.name + ' 须有两条同类依据可选')
      return group.findIndex((id) => q.proof.includes(id))
    })
    return { branch, at: slots.join(), pair: pair.join() }
  })
  for (const includeForks of [false, true]) {
    const visible = proofs.filter(({ branch }) => includeForks || !branch)
    balanced(
      visible.filter((p) => !p.pair).map((p) => p.at),
      3,
      '单条原话',
    )
    balanced(
      visible.filter((p) => p.pair).map((p) => p.at),
      6,
      '两条依据',
    )
  }
  balanced(
    proofs.flatMap((p) => (p.pair ? [p.pair] : [])),
    4,
    '按来源选第几条',
  )
})

test('按句子长短猜依据也不能反复押中同一组合', () => {
  const singles: string[] = []
  const pairs: string[] = []
  for (const { task: q, stage } of layouts) {
    const order = evidenceOrder(q, stage)
    // Stable ties follow the visible order, as on a first tap.
    const rank = (ids: number[]) =>
      ids
        .sort((a, b) => q.evidence[a].length - q.evidence[b].length)
        .findIndex((id) => q.proof.includes(id))
    if (q.proof.length === 1) singles.push(String(rank(order)))
    else {
      const groups = [false, true].map((note) =>
        order.filter((id) => q.note.includes(q.evidence[id]) === note),
      )
      pairs.push(groups.map(rank).join())
    }
  }
  assert(Math.max(...frequencies(singles)) <= Math.ceil(singles.length / 3) + 1)
  assert(Math.max(...frequencies(pairs)) <= Math.ceil(pairs.length / 4) + 1)
})

// Cover the spoken source. The written instruction alone must leave at
// least two possible frames, not pin an object in the only usable corner.
const noteOnly: Record<string, (alternate: boolean) => Scenario> = {
  naha: (b) => photo([b ? '美纪' : '林', '蓝鱼碗'], []),
  kobe: (b) => photo([b ? '旧车票' : '毛毯'], []),
  nara: () => photo(['车票'], []),
  kurashiki: () => photo([], ['地址']),
  aizome: (b) => photo([b ? '走廊牌' : '剪辑板'], []),
  hida: () => photo(['弯黄瓜'], []),
  gokayama: () => photo([], ['店家电话']),
  yokohama: () => photo([], ['家属住址']),
  gunma: () => photo(['窗口号牌'], []),
  theatre: (b) => photo([b ? '网站公开' : '画面人物协商'], []),
  tokyo: () => photo(['观众的手', '画中手'], []),
}

// Second plausible reading with the recording covered. It must be possible
// to draw the whole wrong path or cut a strip of the same length.
type Distractors = Record<string, (alternate: boolean) => string[]>
const otherWalk: Distractors = {
  naha: () => ['入口', '登记处', '椅子', '庭院'],
  kobe: () => ['入口', '寄包柜', '阅读席', '收银台'],
  osaka: (b) => ['东口', '河边', '钟楼', b ? '长椅' : '时刻牌', '会场'],
  kurashiki: () => ['桥上', '旧书店', '对面楼下', '戏院二楼'],
  hida: () => ['朝市口', '借来的伞', '鲜花', '花店'],
  kanazawa: () => ['编辑部', '站前钟下', '广场树荫', '展厅'],
  aomori: (b) => ['商店街', '停拍调度室', '钟楼', b ? '鱼店门前' : '书店后巷', '北口'],
  otaru: () => ['车站', '候船处', '木桥', '东码头'],
  theatre: () => ['制作室', '东口内', '东口外', '观察点'],
}
const otherTrim: Distractors = {
  naha: () => ['大钟下', '白衬衫', '帽子戴在头上'],
  kobe: () => ['买下唱片', '刷卡付账'],
  nara: (b) => (b ? ['进美术馆', '雨停后逛街'] : ['到站发短信', '进美术馆']),
  osaka: () => ['讲解历史', '带团去京都', '星期三早班'],
  kurashiki: (b) => (b ? ['配送日の変更', '工房で専用手続き'] : ['昨日の夕方', '倉庫を出た']),
  aizome: () => ['先删除杂音', '其余照播'],
  kanazawa: (b) =>
    b ? ['日曜の券は日曜限り', '本館で絵を見た可能性'] : ['火曜は本館休み', '日曜の券は日曜限り'],
  gokayama: () => ['手指有人坐的长椅', '「そこ、いいですか」'],
  yokohama: (b) =>
    b
      ? ['本物は改札から戻ったらしい', '最初の猫は野良猫だろう']
      : ['祖父はミケだと記した', '本物は改札から戻ったらしい'],
  aomori: () => ['貼る場所は建物の入口', '全館で飲食禁止', '休憩室へは左'],
  otaru: (b) => (b ? ['聞いた音をメモする', '五分でやめた'] : ['月だけは見えた', '聞いた音をメモする']),
  gunma: () => ['肖像许可', '红◎初日', '红◎担当', '红◎人数'],
  theatre: () => ['時計は毎朝七分進んだ', '父が安心させたかったのだろう', '本人は理由を語った'],
  tokyo: (b) =>
    b
      ? ['名前を聞いて別れた', '折り方を紙に書いた']
      : ['誰も話さない間は待つ', '目をそらしたら声を掛ける'],
}

function solve(round: Round, wanted: Scenario) {
  const bank = round.labels
  switch (round.kind) {
    case 'frame':
      return [0, 1, 3, 4]
        .filter((i) => {
          const labels = [i, i + 1, i + 3, i + 4].map((n) => bank[n])
          return (
            wanted.labels!.every((label) => labels.includes(label)) &&
            !wanted.exclude!.some((label) => labels.includes(label))
          )
        })
        .map((i) => [i])
    case 'beads':
      return [wanted.counts!]
    case 'trim':
      return bank.flatMap((_, i) =>
        wanted.labels!.every((word, j) => bank[i + j] === word)
          ? [[i, i + wanted.labels!.length - 1]]
          : [],
      )
    case 'walk': {
      const answers: number[][] = []
      const visit = (path: number[]) => {
        const tail = path.at(-1)!
        if (bank[tail] !== wanted.labels![path.length - 1]) return
        if (path.length === wanted.labels!.length) {
          answers.push(path)
          return
        }
        for (let n = 0; n < 9; n++) {
          const steps =
            Math.abs((n % 3) - (tail % 3)) + Math.abs(Math.floor(n / 3) - Math.floor(tail / 3))
          if (steps === 1 && !path.includes(n)) visit([...path, n])
        }
      }
      visit([round.start!])
      return answers
    }
  }
}

test('遮住附条后仍能按原话走完另一条等长路线', () => {
  const check = (r: Round, trail: string[]) => {
    const [other] = solve(r, strip(trail))
    assert(other && legal(r, other, true), r.name + ' 缺少另一路线')
    assert.equal(other.length, r.answer.length)
    assert(!solved(r, other), r.name + ' 不能绕开附条')
  }
  check(missions.kanazawa.rounds[1], ['编辑部', '站前钟下', '广场树荫', '展厅'])
  check(missions.otaru.rounds[0], ['车站', '站前事务所', '石桥', '东码头'])
  check(missions.theatre.rounds[0], ['制作室', '正门外', '东口外', '观察点'])
})

for (const [id, read] of Object.entries(checks)) {
  test('尝试从日文和便条独立推得动作与原话 · ' + id, () => {
    const mission = missions[id]
    assert.equal(mission.id, id)
    assert.equal(mission.rounds.length, 3)
    assert.equal(mission.day, regions.find((row) => row[1] === id)?.[0])
    const fork = routeFor(mission.memory.day).trip?.fork
    assert(fork, id + ' 缺少对应的路线选择')
    assert.deepEqual(mission.memory.choices, fork.paths, id + ' 引用另一站的选择')
    assert.equal(mission.memory.slot, fork.at, id + ' 记错了选择所在的步骤')
    assert(mission.memory.day <= mission.day, id + ' 不能引用未来的路线')
    const variants = mission.rounds.filter((r) => r.alt)
    assert(variants.length > 0, id + ' 需要真实分支')
    for (const r of variants) {
      assert(r.alt?.answer && r.alt.answer.join() !== r.answer.join(), id + ' 分支需要改变玩家的操作')
    }
    for (const b of [0, 1] as const) {
      const decisions = read(b === 1)
      for (const [stage, wanted] of decisions.entries()) {
        const task = puzzle(mission, stage, b)
        const where = id + ' / ' + (stage + 1) + ' / ' + b
        const lesson = source[task.day - 1]
        const originals = [
          ...lesson.listen.map((t) => t.jp),
          lesson.japanese,
          lesson.speak[1],
          lesson.translation[1],
          lesson.grammar.example,
        ]
        for (const clip of task.clips) assert(originals.includes(clip), where + ' 原话和课件不一致')
        const possible = solve(task, wanted)
        assert.equal(possible.length, 1, where + ' 应恰有一种成立的操作')
        if (task.kind === 'walk' || task.kind === 'trim') {
          const other = (task.kind === 'walk' ? otherWalk : otherTrim)[id](b === 1)
          assert.equal(other.length, wanted.labels!.length, where + ' 不能靠数格子排除另一种解读')
          const options = solve(task, strip(other))
          assert.equal(options.length, 1, where + ' 另一种解读也须能走通或剪出')
          assert(legal(task, options[0], true) && !solved(task, options[0]), where)
        }
        if (task.kind === 'frame') {
          const options = solve(task, noteOnly[id](b === 1))
          assert(options.length >= 2, where + ' 仅看便签不应得到唯一取景框')
          assert(
            options.some((a) => a[0] === possible[0][0]),
            where + ' 画面必须符合便签',
          )
        }
        assert.deepEqual(task.answer, possible[0], where)
        const selected = wanted.cues.map((cue) => {
          const matches = task.evidence.flatMap((line, k) => (line.includes(cue) ? [k] : []))
          assert.equal(matches.length, 1, where + ' 证据不唯一 ' + cue)
          return matches[0]
        })
        assert.deepEqual([...task.proof].sort(), selected.sort(), where + ' 核对原话')
        const lines = selected.map((k) => task.evidence[k])
        assert(
          lines.some((text) => task.clips.some((line) => line.includes(text))),
          where + ' 缺少原话',
        )
        if (lines.length === 2)
          assert(
            lines.some((text) => task.note.includes(text)),
            where + ' 缺少便条',
          )
        assert.equal(new Set(task.evidence).size, task.evidence.length, where + ' 重复证据')
        assert.equal(new Set(selected).size, selected.length, where + ' 一句话用两次')
      }
    }
  })
}
