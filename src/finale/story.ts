import { type Board, type End, type Kind, changeTotal, leadMinutes, tender, mealPrice } from './rules'

export type Actor = 'rin' | 'chiyo' | 'tanaka' | 'haru'
type Page = {
  title: string
  actor: Actor
  prompt: string
  action: string
  after: string
  listen: string
  image: string
  // Actual lesson recording keys. One clip may contain multiple sentences.
  clips: { from: string; jp: string }[]
  // All evidence is verbatim and grounded in these clips.
  evidence: { jp: string; fact: string; ask: string; miss: string }[]
}
export const chapters: Record<
  End,
  { title: string; place: string; unit: string; start: string; finish: string; mark: string }
> = {
  7: {
    title: '屋台收摊前',
    place: '博多',
    unit: '桌',
    start: '替师傅照看三桌客人',
    finish:
      '小晴听见收摊的铃声，在脚垫上坐好了。田中老师从手帐里抽出一张旧预订单。“那天两位客人没一起到。还记得先给谁上菜吗？”',
    mark: '屋台掌勺',
  },
  11: {
    title: '千代的旅舍柜台',
    place: '云仙',
    unit: '件',
    start: '趁千代晾明信片，替她守一会儿柜台',
    finish: '千代从院子里进来，看了看挂好的钟，把一张还带着水汽的便条递给你。',
    mark: '旅舍当番',
  },
}

export const story: Record<Kind, Page> = {
  edit: {
    title: '托盘漏了一道',
    actor: 'rin',
    prompt: '师傅只送过去一份。对照客人最后确认的单子，把漏掉的补上。',
    listen: '听点单',
    action: '把托盘递过去',
    image: 'letter-stall',
    after: '两样齐了。客人拆了筷子，隔壁桌正好喊你结账。',
    clips: [
      { from: '客人', jp: 'ラーメンを一つください。' },
      { from: '师傅', jp: 'ラーメンを二つですね。' },
      { from: '客人', jp: 'いいえ、一つです。あと、餃子を一皿お願いします。' },
    ],
    evidence: [
      { jp: 'ラーメンを一つください。', fact: '开头只点了面，配菜还没说。', ask: '', miss: '' },
      { jp: 'ラーメンを二つですね。', fact: '这是师傅在复述。客人接着纠正了他。', ask: '', miss: '' },
      {
        jp: 'いいえ、一つです。あと、餃子を一皿お願いします。',
        fact: '「いいえ」改回一碗面，「あと」又添一盘饺子。',
        ask: '夹住客人纠正碗数、又加了菜的那一句。',
        miss: '客人还没接，师傅先把托盘拉回来了。',
      },
    ],
  },
  cash: {
    title: '隔壁桌要结账',
    actor: 'rin',
    prompt: '这一桌的客人把钱压在碟子底下了。听听他点了几份，帮忙找零。',
    listen: '听隔壁桌',
    action: '把零钱交给客人',
    image: 'letter-stall',
    after: '客人把零钱收进皮夹，替旁边两位拉开了凳子。',
    clips: [
      { from: '客人', jp: 'すみません。ラーメンを二つと、餃子を一皿ください。全部でいくらですか。' },
    ],
    evidence: [
      { jp: 'すみません。', fact: '客人先招呼师傅。接下来才说要几份。', ask: '', miss: '' },
      {
        jp: 'ラーメンを二つと、餃子を一皿ください。',
        fact: '两份面和一盘饺子，一共 1,300 円。用实收的钱减掉餐费。',
        ask: '夹住这一桌报出两样餐点和份数的那一句。',
        miss: '客人把零钱倒回碟里。',
      },
      { jp: '全部でいくらですか。', fact: '这句在问总价，客人点的东西在前面。', ask: '', miss: '' },
    ],
  },
  serve: {
    title: '最后两张凳子',
    actor: 'rin',
    prompt: '点菜的客人和妈妈挨着坐。给两人各摆一份主食和一杯饮料，共食的放中间。',
    listen: '听客人说',
    action: '招呼两人开动',
    image: 'letter-stall',
    after: '客人先给妈妈夹了几个饺子，再把盘子转过来。两杯茶还冒着热气。',
    clips: [
      {
        from: '客人',
        jp: '屋台で母と二人で晩ご飯です。母はラーメンを一杯、私はおにぎりを二つ注文します。餃子は一皿だけです。母と半分ずつ食べます。飲み物は二人ともお茶です。',
      },
    ],
    evidence: [
      {
        jp: '母はラーメンを一杯、私はおにぎりを二つ注文します。',
        fact: '「母は」妈妈要一碗面，「私は」说话人要两个饭团。',
        ask: '哪句话说清了「母」和「私」各点了什么主食？',
        miss: '两人看看面前，又看看对方的碗。',
      },
      {
        jp: '餃子は一皿だけです。母と半分ずつ食べます。',
        fact: '「半分ずつ」是一人一半。把这一盘摆在中间。',
        ask: '哪两句话说了这盘菜怎么分？',
        miss: '客人拿起筷子：“中间那盘，我们想分着吃。”',
      },
      {
        jp: '飲み物は二人ともお茶です。',
        fact: '「二人とも」两个人都喝茶。各给一杯。',
        ask: '夹住能决定两个杯子里装什么的那一句。',
        miss: '客人朝茶壶看了一眼。“饮料是不是还得再看一下？”',
      },
    ],
  },
  sort: {
    title: '柜台上的小地图',
    actor: 'chiyo',
    prompt: '客人们想寄信。照两段留言，在小地图上标出写信、写明信片和买邮票的地方。',
    listen: '听两段留言',
    action: '把地图摆上柜台',
    image: 'letter-unzen',
    after: '住客照着地图去了邮局。林把留给旅舍的那张空白明信片推到你面前。',
    clips: [
      { from: '第一位旅客', jp: 'これは手紙です。図書館で手紙を書きます。郵便局で切手を買います。' },
      { from: '第二位旅客', jp: '海の近くの喫茶店ではがきを書きます。' },
    ],
    evidence: [
      {
        jp: '図書館で手紙を書きます。',
        fact: '「図書館で」交代写信的地方。',
        ask: '找出第一位客人在哪儿写信的那一句。',
        miss: '第一位客人把信纸摊开，朝地图上的位置摇了摇头。',
      },
      {
        jp: '海の近くの喫茶店ではがきを書きます。',
        fact: '「はがき」是明信片，写卡的地点在「で」前面。',
        ask: '第二位旅客说自己在哪儿写明信片？',
        miss: '第二位客人拿着刚写完的卡片，找不到刚才坐的地方。',
      },
      {
        jp: '郵便局で切手を買います。',
        fact: '「切手」是邮票。买它得去邮局。',
        ask: '哪句话交代要买的东西和买它的地方？',
        miss: '林才绕过门口的石灯笼又回来了。他手里的信还差邮资。',
      },
    ],
  },
  print: {
    title: '还缺三枚印',
    actor: 'chiyo',
    image: 'station-010',
    prompt: '林念了两页旧日记。按日记里的说法，盖上早晨的天气、看见海的地方和当时选的住处。',
    listen: '听两页日记',
    action: '晾好明信片',
    after: '千代把卡片夹到绳上。窗外白汽飘过，墨还没干，桌上的电话就响了。',
    clips: [
      {
        from: '选旅舍时',
        jp: '駅前の宿は新しいです。部屋は広いですが、夜もにぎやかです。山の宿は古くて、部屋も少し狭いです。でも、静かな庭に小さな温泉があります。今夜は山の宿にします。',
      },
      {
        from: '回想那天的行程',
        jp: '昨日は美術館で海の絵を見ました。海には行きませんでした。朝から雨でした。',
      },
    ],
    evidence: [
      {
        jp: '今夜は山の宿にします。',
        fact: '「〜にします」表示拿定了主意。林那晚选了山里的旅舍。',
        ask: '找出林最后拿定主意的那一句。',
        miss: '千代指着住处那枚印：“咦，林最后选的是哪边？”',
      },
      {
        jp: '昨日は美術館で海の絵を見ました。',
        fact: '美术馆里看到的是「海の絵」，留的是画里的海。',
        ask: '夹住林说自己亲眼看到了什么的那一句。',
        miss: '林翻了翻相机里的照片。找不到明信片上那一片海。',
      },
      {
        jp: '朝から雨でした。',
        fact: '「朝から」指从一早开始。选下雨的印。',
        ask: '找出交代一早天气的那一句。',
        miss: '林拿着那把湿伞，看看你印的天气，又看看伞尖。',
      },
    ],
  },
  time: {
    title: '要早一点敲门',
    actor: 'chiyo',
    image: 'station-011',
    prompt: '喝茶的电话和看夜景的信都约在站前。两次都要提前叫林出门。替我拨好钟。',
    listen: '听电话和来信',
    action: '挂好提醒钟',
    after: '两只提醒钟都挂好了。林把外套放到门口，桥上风大。',
    clips: [
      { from: '电话', jp: '今晩、お茶を飲みませんか。' },
      { from: '林', jp: 'すみません、今晩はちょっと。明日はどうですか。' },
      { from: '电话', jp: 'いいですね。では、明日の午後三時に。' },
      { from: '林', jp: 'はい、駅の前で会いましょう。' },
      {
        from: '林读老师的信',
        jp: '田中さんから短い手紙が来ました。「土曜日の夜はどうですか。港の近くの橋で一緒に夜景を見ませんか。六時に駅の前で会いましょう。夕食はその後で。」',
      },
    ],
    evidence: [
      {
        jp: '今晩、お茶を飲みませんか。',
        fact: '这是开头的提议。林说了「今晩はちょっと」，再往下看。',
        ask: '',
        miss: '',
      },
      {
        jp: 'いいですね。では、明日の午後三時に。',
        fact: '喝茶敲定在明天下午三点。敲门还得往前拨。',
        ask: '电话里，哪一句说定了喝茶碰头的时间？',
        miss: '千代按住了喝茶那面钟：“林还要走到车站呢。”',
      },
      {
        jp: '六時に駅の前で会いましょう。',
        fact: '看夜景要在傍晚六点到车站前。先从六点往回拨。',
        ask: '老师的信里，哪一句约好了碰头的钟点？',
        miss: '千代取回了看夜景的钟：“老师是说几点到车站来着？”',
      },
      { jp: '夕食はその後で。', fact: '晚饭要在看完夜景之后吃。碰头时间写在前面。', ask: '', miss: '' },
    ],
  },
}

export function feedback(kind: Kind, index: number, board: Board, seed: number) {
  const clue = story[kind].evidence[index]
  if (kind === 'cash') {
    const due = tender(seed) - mealPrice
    return { ...clue, miss: clue.miss + (changeTotal(board) < due ? '还没找够。' : '你多给了。') }
  }
  if (kind === 'time') return { ...clue, fact: clue.fact + '要提前 ' + leadMinutes(seed) + ' 分钟。' }
  return clue
}
