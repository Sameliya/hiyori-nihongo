import type { Echo } from '../../content/journey/types'
import { normalize } from '../lib/japanese'

function combinations(...parts: string[][]) {
  return parts.reduce((heads, forms) => heads.flatMap((a) => forms.map((b) => a + b)), [''])
}

// The first visit is a choice, but its correction is typed. Accept the
// reading of the whole expression in this sentence, never arbitrary kanji
// with the same pronunciation (e.g. 撮ったり and 取ったり).
const spellings = new Map<string, string[]>([
  ['森', ['もり']],
  ['友達の', ['ともだちの', '友だちの']],
  [
    'お茶一つと水二つ',
    combinations(
      ['お茶', 'おちゃ'],
      ['一つと', 'ひとつと', '1つと'],
      ['水', 'みず'],
      ['二つ', 'ふたつ', '2つ'],
    ),
  ],
  ['食べませんでした', ['たべませんでした']],
  ['行きませんか', ['いきませんか', 'ゆきませんか']],
  ['並んで', ['ならんで']],
  ['走らないで', ['はしらないで']],
  ['欲しいです', ['ほしいです']],
  ['が消えました', ['がきえました']],
  ['混ぜてあります', ['まぜてあります']],
  ['見たことがありません', ['みたことがありません', '見た事がありません', 'みた事がありません']],
  ['撮ったり', ['とったり']],
  ['撮ってもいい', ['とってもいい', '撮っても良い', 'とっても良い']],
  ['洗わなければならない', ['あらわなければならない']],
  ['決まったら', ['きまったら']],
  ['弱ければ', ['よわければ']],
  ['開けられます', ['あけられます']],
  ['聞きながら', ['ききながら']],
  ['降りそうです', ['ふりそうです']],
  ['静かだ', ['しずかだ']],
  ['使われました', ['つかわれました']],
  ['ご覧になります', ['ごらんになります', '御覧になります']],
  ['お届けします', ['おとどけします']],
  ['刷り直した', ['すりなおした', '刷りなおした', 'すり直した']],
  ['食べかけの', ['たべかけの', '食べ掛けの', 'たべ掛けの']],
  ['食べ切れない', ['たべきれない', '食べきれない', 'たべ切れない']],
  ['調べたところ', ['しらべたところ', '調べた所', 'しらべた所']],
  [
    '引っ越してきたばかりです',
    ['ひっこしてきたばかりです', '引っこしてきたばかりです', '引っ越して来たばかりです'],
  ],
  ['最中に', ['さいちゅうに']],
  ['溶けないうちに', ['とけないうちに', '溶けない内に', 'とけない内に']],
  ['早口で言わない', ['はやくちでいわない', '早口でいわない', 'はやくちで言わない']],
  ['に代わって', ['にかわって']],
  ['に比べて', ['にくらべて']],
  ['一方で', ['いっぽうで']],
  ['に違いない', ['にちがいない']],
  ['さえ分かれば', ['さえわかれば']],
  ['歩くほど', ['あるくほど', '歩く程', 'あるく程']],
  ['に伴って', ['にともなって']],
  ['に際して', ['にさいして']],
  ['空き次第', ['あきしだい', '空きしだい', 'あき次第']],
  ['に応じて', ['におうじて']],
  ['に限らず', ['にかぎらず']],
  ['とは限らない', ['とはかぎらない']],
  ['要らないとは言えない', ['いらないとはいえない', '要らないとはいえない', 'いらないとは言えない']],
  ['に相違ない', ['にそういない']],
  ['に先立ち', ['にさきだち', 'に先だち', 'にさき立ち']],
  ['ざるを得なかった', ['ざるをえなかった']],
  [
    'に越したことはありません',
    ['にこしたことはありません', 'に越した事はありません', 'にこした事はありません'],
  ],
  ['以上は', ['いじょうは']],
  ['に即して', ['にそくして']],
  ['余儀なくされた', ['よぎなくされた', '余儀無くされた']],
  ['を禁じ得ない', ['をきんじえない', 'を禁じえない', 'をきんじ得ない']],
])

// Keep equivalents that change the wording specific to the free-response
// prompt. A correction of a multiple-choice exercise repeats its own model.
const alternatives = new Map<string, string[]>([
  [
    '四時半に',
    combinations(
      ['四時', '4時', 'よじ'],
      ['半に', 'はんに', '三十分に', '30分に', 'さんじゅっぷんに', 'さんじっぷんに'],
    ),
  ],
  [
    'ことになっています',
    combinations(['こと', '事'], ['になっております', 'となっています', 'となっております']),
  ],
])

export function echoForms(q: Echo) {
  const key = q.accept[0]
  const extra = q.distractors ? spellings.get(key) : alternatives.get(key)
  return extra ? [...new Set([...q.accept, ...extra])] : q.accept
}

export function echoAnswer(q: Echo, input: string) {
  const value = normalize(input)
  // Punctuation at the end is fine. Don't turn 3.0 minutes into 30 minutes.
  if (!value || (/[0-9]/.test(value) && /(?:\d\s*\p{P}|\p{Pd})\s*\d/u.test(input.normalize('NFKC'))))
    return undefined
  return echoForms(q).find((form) => normalize(form) === value)
}
