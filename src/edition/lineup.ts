import { desks, type Desk } from './types'
import type { Edition, Assignment } from './schema'

export const folio = (n: number) => String(n).padStart(2, '0')
export type Headline = {
  id: string
  title: string
  desk: Desk
  mode: 'read' | 'listen'
  recorded?: boolean
  download?: { path: string; bytes: number }
}
export const labels: Record<Desk, string> = {
  society: '社会经济',
  science: '科学技术',
  business: '商务事务',
  debate: '观点评论',
}

export const issues = [
  [
    '第一次署名',
    '东京教室的晚课结束了。林把你领到楼上的编辑部，轮值的前辈递来一摞稿子。“你想把哪句话留在第一行？”',
    '最后一份稿子送进印厂。林拿起样报，翻到末页。你的名字排在校对栏。',
  ],
  [
    '去掉绝对的口气',
    '收到读者来信，说标题下的判断太满。主编把红笔借给你，请你给该保留的条件留位置。',
    '来信的读者回了一句，“现在我知道什么情况下才算数了。”',
  ],
  [
    '数据之外',
    '城市版第一次让你单独值夜。资料员转来几份报告，提醒你先看看调查漏掉了谁。',
    '早晨的交班簿上，林补了一栏“还需要找谁确认”。',
  ],
  [
    '寄给合作方的信',
    '活动临近，科普版的图稿和会务组的邮件堆在一处。主编提醒你，第一遍先认清来信的人想要什么。',
    '活动开始前，最后一封确认信送到了。会务组把前台的空椅子留给你。',
  ],
  [
    '把对方的话说准',
    '这期刊登两种相反的意见。主编拿纸盖住两边的署名，请你先分清谁支持哪一句。',
    '排版前，两位作者分别签了字。他们还在争论，却都认得自己的原意。',
  ],
  [
    '追到原句',
    '有位作者要求撤回刚改过的标题。印厂愿意再等一会儿。你得找到那句被删去的前提。',
    '校样留了两道红线。作者圈住第二道，在旁边写了“可以照印”。',
  ],
  [
    '轮到你带新人',
    '林领来一个抱着手帐的新同事。她会挑出最显眼的句子，却还拿不准作者究竟在赞同谁。',
    '下班时，新同事把改过的稿子放回你桌上。她已经会在问号旁写下自己的理由。',
  ],
  [
    '签发终刊',
    '主编今天不来。印厂会照你的签字付印。最后一批稿子里，有些话要反过来读才听得出意思。',
    '灯快关了。你在最后一张清样上签下名字。林推开楼下教室的门，把第一份样报交给了来报到的人。',
  ],
] as const

// A note is earned by ten signed articles, regardless of the order in
// which the desks were visited. The callback always names a real draft.
const deskNotes = [
  '林把第一叠清样摊开，问你第一次拿到的红笔还剩多少墨。',
  '那封来信又传了一圈。这回，读者在边上写了个小小的问号。',
  '资料员把问卷反过来。背面记着几通没有打通的电话。',
  '前台又来一封催信。会务组发了两版名单，时间只差三分钟。',
  '两位作者各自退回一份校样，圈住的竟是同一个词。',
  '排字工把改动前后的标题拼到一行，留出半张空白。',
  '新同事翻着你的旧稿，拿起红笔，等你说说那天怎么想的。',
  '印厂来电话，说可以把最后一版的签发栏再放宽一格。',
] as const

export function halfway(issue: number, rows: readonly Headline[], entries: Edition['entries']) {
  const signed = rows.filter((item) => entries[item.id]?.filed !== undefined)
  if (signed.length < 10 || signed.length >= rows.length) return
  const revised = signed.find((item) => !entries[item.id].first?.hit)
  const support = signed.find((item) => entries[item.id].proof?.shown)
  const anchor = revised ?? support ?? signed.find((item) => checked(entries[item.id])) ?? signed[0]
  const callback = revised
    ? '你翻到改过判断的《' + anchor.title + '》。'
    : support
      ? '你找到主编划过的《' + anchor.title + '》。'
      : '你把《' + anchor.title + '》放到最上面。'
  return { id: anchor.id, text: deskNotes[issue] + callback }
}

// Twenty jobs per issue (6/4/4/6). Trade the 6th and 8th debate slots in
// each pair of issues to give each issue five listening scripts instead of four/six.
export function lineup<T extends Headline>(sources: readonly T[]): T[][] {
  const output: T[][] = []
  const byId = new Map(sources.map((row) => [row.id, row]))
  const order: Desk[] = ['society', 'science', 'debate', 'business', 'debate', 'society']
  for (let i = 0; i < issues.length; i++) {
    const print: T[] = [],
      audio: T[] = []
    const batches = desks.map((d) => {
      const amount = d === 'society' || d === 'debate' ? 6 : 4
      const group: T[] = []
      for (let j = i * amount + 1; j <= (i + 1) * amount; j++) {
        const k = d === 'debate' ? (j % 12 === 6 ? j + 2 : j % 12 === 8 ? j - 2 : j) : j
        const row = byId.get(d + '-' + folio(k))
        if (row) group.push(row)
      }
      return group
    })
    while (batches.some((batch) => batch.length)) {
      for (const d of order) {
        const article = batches[desks.indexOf(d)].shift()
        if (article) (article.mode === 'listen' ? audio : print).push(article)
      }
    }
    const arranged: T[] = []
    while (print.length || audio.length) {
      arranged.push(...print.splice(0, 3), ...audio.splice(0, 1))
    }
    output.push(arranged)
  }
  return output
}

export function independent(r?: Assignment) {
  return !!r?.first && r.first.hit && !r.text && r.listens === r.heard && r.heard <= 1
}
export function checked(r?: Assignment) {
  return r?.filed !== undefined && independent(r) && r.proof?.count === 1 && !r.proof.shown
}
export function editionPlan(sources: readonly Headline[], book?: Edition) {
  const groups = lineup(sources)
  const all = groups.flat()
  const entries = book?.entries ?? {}
  const unfinished = all.filter((row) => entries[row.id]?.filed === undefined)
  const last = all.find((d) => d.id === book?.last)
  const desk = groups.find((group) => group.some((item) => item.id === last?.id))
  const current =
    (last && entries[last.id]?.filed === undefined ? last : undefined) ??
    unfinished.find((row) => entries[row.id]) ??
    desk?.find((item) => entries[item.id]?.filed === undefined) ??
    unfinished[0]
  const number = groups.findIndex((group) => group.some((row) => row.id === (current ?? last)?.id))
  return {
    groups,
    all,
    number: Math.max(0, number),
    entries,
    current,
    done: all.length - unfinished.length,
  }
}
