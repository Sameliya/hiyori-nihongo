import type { Course } from '../lib/course'
import type { Session, Task } from './session'
import { shuffle } from '../lib/exam'
import { tripTask } from './boards'
import type { Stop } from './route'

const identityFields = [
  { label: '说的是谁', options: ['私は', '田中さんは'] },
  { label: '身份', options: ['留学生', '会社員'] },
  { label: '句末', options: ['です。', 'ですか。'] },
]
const seats = ['靠窗', '靠走道'] as const

function hakata(d: Course, s: Session): Task {
  switch (s.history.length) {
    case 0: {
      const lin = s.seed & 1
      const target = s.seed & 2 ? '田中' : 'リン'
      const recipient = seats[target === 'リン' ? lin : 1 - lin]
      return {
        prompt: '小晴捡到一张写着「' + target + '」的车票。两位旅客中，谁丢了票？',
        seats,
        lines: [d.listen[lin].jp, d.listen[1 - lin].jp],
        choices: seats,
        accepts: (c) => c === recipient,
        hint: '名字后面加「さん」通常是在称呼别人。留意谁用「です」报了自己的名字。',
        feedback: () => '旅客看了一眼票，摇了摇头。刚才听到的名字，是在叫人还是在介绍自己？',
        success: recipient + '的旅客接过车票。「リンさん」是在叫林，接下来的「田中です」才是自我介绍。',
      }
    }
    case 1:
      return {
        prompt: '两人都要参加旅舍的晨间交流会。你想先帮谁填报名卡？',
        branch: true,
        choices: ['听林的留言', '听田中的留言'],
        accepts: () => true,
        hint: '选谁都可以。下一步要听出这位旅客的身份。',
        feedback: () => '',
        success: '报名卡上还空着身份一栏。听听这位旅客怎么说。',
      }
    case 2: {
      const teacher = s.history[1].last === '听田中的留言'
      return {
        prompt: '替' + (teacher ? '田中' : '林') + '填上身份。',
        lines: teacher ? [d.listen[2].jp, d.listen[3].jp] : [d.japanese],
        choices: ['日语老师', '留学生', '公司职员', '英语老师'],
        accepts: (c) => c === (teacher ? '日语老师' : '留学生'),
        hint: teacher
          ? '先听提问，再听「はい」后面提到的语言。'
          : '「中国から来ました」说的是来自哪里，再往后听一句。',
        feedback: () => '这一栏和留言对不上。再听听「です」前面说了什么。',
        success: teacher
          ? '田中教日语。报名卡填好了，林也赶到了。'
          : '林是从中国来的留学生。小晴把报名卡递还给林。',
      }
    }
    default:
      return {
        prompt: '交流会开始了。替林向大家介绍自己，完整说出「我是留学生」。',
        fields: identityFields,
        choices: combinations(identityFields),
        accepts: (c) => c === d.grammar.example,
        hint: '开头要说自己，接着报身份，最后用陈述句收尾。',
        feedback: (c) =>
          !c.startsWith('私は')
            ? '这句在说田中。现在是谁在介绍自己？'
            : !c.includes('留学生')
              ? '林还在读书，和公司上班的人身份不同。'
              : '大家还在等林回答。句末听起来像在问问题吗？',
        success: '林说完，田中笑着招呼大家坐下。小晴把今天的第一张票根夹进手帐。',
      }
  }
}

export const umbrellas = ['红伞', '黑伞', '白伞'] as const
export const carriers = ['林', '店员'] as const
export const pointers = ['これ', 'それ', 'あれ'] as const

export function umbrellaScene(s: Session) {
  const owner = (s.seed & 1) === 0 ? '白伞' : '黑伞'
  const carrier = s.history[1]?.last
  const speaker = carriers[((s.seed >> 1) & 1) ^ Number(s.history.length === 3)]
  const listener = speaker === '林' ? '店员' : '林'
  return { owner, carrier, speaker, listener }
}
function rain(d: Course, s: Session): Task {
  const { owner, carrier, speaker, listener } = umbrellaScene(s)
  switch (s.history.length) {
    case 0:
      return {
        prompt: '林想带走哪把伞？',
        lines: owner === '白伞' ? [d.listen[2].jp, d.listen[3].jp] : [d.listen[0].jp, d.speak[1]],
        choices: umbrellas,
        accepts: (c) => c === owner,
        hint: '留意林说的颜色。白い是白色，黒い是黑色。',
        success: owner + '是林的，还在远处的架子上。',
        feedback: () => '林摇了摇头。再听听他说「あの」后面的词。',
      }
    case 1:
      return {
        prompt: '谁去把' + owner + '拿过来？',
        branch: true,
        choices: carriers,
        accepts: () => true,
        hint: '选谁都可以。等伞拿回来，两人要核对同一把伞。',
        success: '两个人站到了门口。',
        feedback: () => '',
      }
    default: {
      const right = carrier === speaker ? 'これ' : 'それ'
      return {
        prompt: '两人面对面。替' + speaker + '向' + listener + '指出刚取回的' + owner + '。',
        choices: pointers,
        accepts: (c) => c === right,
        hint: '说话人手里的用「これ」，对方手里的用「それ」，离两人都远用「あれ」。',
        feedback: (c) =>
          c === 'あれ'
            ? '小晴又跑回远处的伞架了。'
            : (c === 'これ' ? speaker : listener) + '低头看了看，手里没有伞。',
        success:
          speaker +
          '说「' +
          right +
          'です」。' +
          (s.history.length === 2 ? '伞留在原处，换另一人开口。' : '这下两个人都指对了。'),
      }
    }
  }
}
export const mealChoices = ['一碗面', '两碗面', '一碗面和一盘饺子', '两碗面和一盘饺子']
const trayFields = [
  { label: '拉面', options: ['一碗面', '两碗面'] },
  { label: '饺子', options: ['和一盘饺子'] },
]
const requestFields = [
  { label: '品名', options: ['おにぎりを', 'ラーメンを'] },
  { label: '数量', options: ['一つ', '二つ'] },
  { label: '说法', options: ['注文しました。', 'ください。'] },
]
const bookingFields = [
  { label: '下单方式', options: ['一起下单', '分开下单'] },
  { label: '座位要求', options: ['前后分坐', '坐在相邻位置'] },
]
function combinations(fields: typeof requestFields, join = '') {
  return fields.reduce(
    (rows, { options }) =>
      rows.flatMap((row) => options.map((option) => (row ? row + join + option : option))),
    [''],
  )
}
export function orderTicket(seed: number) {
  const two = !!(seed & 1),
    side = !!(seed & 2),
    readBackTwo = !!(seed & 4)
  return {
    text: 'ラーメン ' + (two ? '二つ' : '一つ') + '　餃子' + (side ? '一皿' : 'なし'),
    call: 'ラーメンを' + (readBackTwo ? '二つ' : '一つ') + 'ですね。',
    right: mealChoices[Number(two) + 2 * Number(side)],
    reply: two === readBackTwo ? 'はい。' : two ? 'いいえ、二つです。' : 'いいえ、一つです。',
  }
}
function stall(d: Course, s: Session): Task {
  if (!s.history.length)
    return {
      prompt: '师傅复述后，客人又说了什么？把最后的餐点放上托盘。',
      choices: mealChoices,
      fields: trayFields,
      lines: d.listen.map((x) => x.jp),
      accepts: (c) => c === mealChoices[2],
      hint: '「いいえ」之后是更正。「あと」后面还有追加的一道菜。',
      feedback: (c) => (c.startsWith('两') ? '客人把多出来的碗推了回来。' : '客人还在等追加的那一盘。'),
      success: '一碗拉面，一盘饺子。师傅收起了多拿的碗。',
    }
  if (s.history.length === 1) {
    const order = orderTicket(s.seed)
    return {
      prompt: '师傅在核对下一单的面数。帮客人回一句。',
      choices: ['はい。', 'いいえ、一つです。', 'いいえ、二つです。'],
      accepts: (c) => c === order.reply,
      hint: '面数一致就确认。听错了，先用「いいえ」再说正确的数量。',
      feedback: () => '师傅又看了看单子，等你确认到底做几碗。',
      success: '师傅应了一声，转身去下面了。',
    }
  }
  if (s.history.length === 2) {
    const order = orderTicket(s.seed)
    return {
      prompt: '面煮好了。按刚才那张单子配好餐。',
      choices: mealChoices,
      fields: trayFields,
      accepts: (c) => c === order.right,
      hint: '一つ是一份，二つ是两份。「餃子なし」表示不要饺子。',
      feedback: (c) =>
        c[0] !== order.right[0] ? '面数对不上，再看一眼点单纸。' : '面数对了，配菜还要核对。',
      success: '餐点备好了。',
    }
  }
  return {
    prompt: '轮到你点餐。' + d.translation[0],
    fields: requestFields,
    choices: combinations(requestFields),
    accepts: (c) => c === d.translation[1],
    hint: d.translation[2],
    success: '饭团包好了。',
    feedback: (c) =>
      !c.startsWith('おにぎり')
        ? '老板转身去拿面碗了。你想点什么？'
        : !c.includes('二つ')
          ? '袋里只有一个饭团。再看看数量。'
          : '「注文しました」是在说已经点过了。想请老板给你，怎么说？',
  }
}
export function frontRequest(seed: number) {
  return Boolean(seed & 1)
}
function theatre(d: Course, s: Session): Task {
  const front = frontRequest(s.seed)
  const quotes = d.japanese.match(/[^。]+。/gu) ?? []
  if (!s.history.length)
    return {
      prompt:
        '节目单写着「後ろの人たちは、もう一通の手紙に気付かなかった」。读过两篇剧评后，这句怎么改？',
      choices: ['保留，后排的人没有注意到', '改成后排的人都注意到了', '改成疑问，文中没有定论'],
      accepts: (c) => c === '改成疑问，文中没有定论',
      hint: '注意乙在结尾究竟是提问，还是下了结论。',
      success: '「気付いただろうか」留下了疑问。不能替后排观众下结论。',
      feedback: () => '乙能知道自己看到了什么，也能确定别人的经历吗？',
    }
  if (s.history.length === 2) {
    const evidence = quotes.filter((q) =>
      /肩が一斉|視野に収まる|真っ先に|握り潰して|気付いただろうか/.test(q),
    )
    return {
      prompt: '选一句剧评，告诉这位观众为什么推荐' + (front ? '第一排' : '最后一排') + '。',
      choices: evidence,
      accepts: (c) => c.includes(front ? '握り潰して' : '視野に収まる'),
      hint: front ? '留意乙从近处发现的细小动作。' : '甲在一幅画面里同时看见了什么？',
      feedback: () => '这句话能解释那个位置对这位客人有什么好处吗？',
      success: front
        ? '乙看清了男演员在胸前捏皱另一只信封的动作。'
        : '甲把台上的动作和台下的背影一起收入眼底。',
    }
  }
  if (s.history.length === 1)
    return {
      prompt: '根据两篇剧评，为新来的观众推荐一个位置。',
      choices: ['最前列', '最後列'],
      accepts: (c) => c === (front ? '最前列' : '最後列'),
      hint: '甲能把观众的背影一起收入视野。乙听见了纸的摩擦声。',
      success: front ? '靠近舞台，更容易看清那只手。' : '坐在后面，可以把其他观众也看作演出的一部分。',
      feedback: () => '这位观众关心的是演员的手，还是看戏的人？',
    }
  return {
    prompt: '又有两位客人打来电话。听到最后，替他们填好订票要求。',
    lines: d.listen.map((l) => l.jp),
    fields: bookingFields,
    choices: combinations(bookingFields, '，'),
    join: '，',
    accepts: (c) => c === '一起下单，前后分坐',
    hint: '分别听「まとめて」和「隣同士」后面的说法。',
    feedback: (c) =>
      c.startsWith('分开')
        ? '分开坐一定要分开买吗？再听最后一句。'
        : '想观察的东西不同。他们要求坐在一起吗？',
    success: '同一张订单，两张票。两人打算散场后再把各自看到的细节拼起来。',
  }
}
const special: Partial<Record<number, (d: Course, s: Session) => Task>> = {
  1: hakata,
  2: rain,
  7: stall,
  91: theatre,
}
export function taskFor(stop: Stop, d: Course, s: Session): Task | undefined {
  if (s.history.length >= stop.steps) return
  const create = special[stop.day]
  if (!create && !d.trip) throw Error('缺少委托第 ' + stop.day + ' 站的材料')
  const task = create ? create(d, s) : tripTask(d.trip!, d, s)
  const order = task.seats ? [0, 1] : shuffle(task.choices.length, s.seed + s.history.length * 97)
  const fields = task.fields?.map(({ label, options }, field) => ({
    label,
    options: shuffle(options.length, s.seed + field * 13).map((i) => options[i]),
  }))
  return { ...task, fields, choices: order.map((i) => task.choices[i]) }
}
