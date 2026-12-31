import { chapterLabel, stationLabel } from '../station/terminology'
import { ArrowLeft, ArrowRight, BookOpen } from 'lucide-react'
import { useApp, dayPath } from '../lib/app'
import { Picture } from '../ui/Loading'
import { chapterFor, letterPath } from './chapters'
import { memoKey } from './post'

const replies = [
  {
    say: '駅なら、あの道をまっすぐです。',
    hear: 'あ、駅じゃなくて……。帰る前に、母に電話を掛けたいんです。',
    note: '你先指了去车站的路。林说，他昨晚也差点伸出手去。你拆开他的信，看看当时他问了什么。',
  },
  {
    say: '帰りの、何でしょう？',
    hear: 'あ、違います。帰りの道じゃなくて……帰る前に、母に電話を掛ける場所が……。',
    note: '「你跟我问了同一句。」林把昨天的信递了过来，指了指纸上那半句话。',
  },
  {
    say: 'ゆっくりでいいですよ。',
    hear: 'あの、家に帰る前に、母に電話を掛けたいんです。どこかで……。',
    note: '你请他慢慢说。林把你的开场白也抄进交接簿，翻到前一页，给你看他昨晚是怎么问的。',
  },
]
export function handoffNote(value?: string) {
  return replies[Number(value)]?.note ?? '迎新结束，林终于把那封信写完了。'
}
export const handoffKey = 'letters:handoff:response'
export const understoodKey = 'letters:handoff:note'
export function Handoff({ day }: { day: number }) {
  const { p, go, draft } = useApp()
  const ch = chapterFor(100)
  const response = replies[Number(p.drafts[handoffKey])]
  const oldMemo = p.drafts[memoKey(chapterFor(85))]
  return (
    <main className="letter-page envelope">
      <div className="post-nav">
        <button onClick={() => go('letters')}>
          <ArrowLeft />
          全部来信
        </button>
        <button onClick={() => go('journal/' + day)}>
          <BookOpen />
          {stationLabel(day)} 手帐
        </button>
      </div>
      <div className="letter-fold">
        <article className="letter-paper">
          <div className="letter-meta">{chapterLabel(100)}</div>
          <h1>{day === 100 ? '他指着地图，停住了' : ch.title}</h1>
          <Picture image="letter-tokyo" className="letter-art" alt="商店街路旁的红色邮筒" />
          <p>
            {day < 100
              ? ch.intro
              : '东京，教室门口。开门前，林把地图转向你。“昨晚我第一次值班，有个年轻人点着这里，说了半句就停了。你来接接看。”'}
          </p>
          {day === 100 ? (
            <blockquote className="post-original" lang="ja">
              「初めまして。あの、帰りの……」
            </blockquote>
          ) : (
            <aside className="post-local">
              <h3>当地小记</h3>
              {ch.culture}
            </aside>
          )}
        </article>
        <section className="letter-paper">
          {day < 100 ? (
            <>
              <h2 className="wash-title">尚未寄出的信</h2>
              <p>{ch.beats[day - ch.start]}</p>
              <p>小晴把信封压在手帐里。第 100 站，等林站过一次迎新岗，再来读他的信。</p>
              <button className="post-primary" onClick={() => go(dayPath(day))}>
                重温{stationLabel(day)} <ArrowRight />
              </button>
              <div className="post-nav">
                <button onClick={() => go(letterPath(100))}>直接去教室门口</button>
              </div>
            </>
          ) : (
            <>
              <h2 className="wash-title">换你来接待</h2>
              <details className="callback">
                <summary>查看群马值班记录</summary>
                <p>{chapterFor(85).beats.at(-1)}</p>
                {p.drafts['note:85'] && <p>你的笔记「{p.drafts['note:85']}」</p>}
                {oldMemo && <p>你写过「{oldMemo}」</p>}
              </details>
              {!response ? (
                <>
                  <p>你怎么接这半句话？</p>
                  <div className="post-choices">
                    {replies.map((r, i) => (
                      <button key={i} onClick={() => draft(handoffKey, String(i))}>
                        <ArrowRight />
                        <span lang="ja">{r.say}</span>
                      </button>
                    ))}
                  </div>
                </>
              ) : (
                <>
                  <p>
                    你　<span lang="ja">「{response.say}」</span>
                  </p>
                  <p>林照着年轻人的口气，接了下去。</p>
                  <p className="post-original" lang="ja">
                    「{response.hear}」
                  </p>
                  <p>你翻开交接簿。刚才那行字该怎么记？</p>
                  <div className="post-choices">
                    <button onClick={() => draft(understoodKey, 'station')}>
                      <ArrowRight />
                      <span>带他去车站，查回程班次</span>
                    </button>
                    <button
                      onClick={() => {
                        draft(understoodKey, 'phone')
                        window.scrollTo({ top: 0, behavior: 'instant' })
                      }}
                    >
                      <ArrowRight />
                      <span>回去前，陪他找能给母亲打电话的地方</span>
                    </button>
                  </div>
                  {p.drafts[understoodKey] === 'station' && (
                    <p className="post-warn" role="status">
                      他没有问班次。听听「帰る前に」后面的话。
                    </p>
                  )}
                  <div className="post-nav">
                    <button
                      onClick={() => {
                        draft(handoffKey, '-1')
                        draft(understoodKey, '')
                      }}
                    >
                      换一种开场
                    </button>
                  </div>
                </>
              )}
            </>
          )}
        </section>
      </div>
    </main>
  )
}
