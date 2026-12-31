import { readRecord } from './lib/domains'
import { createRoot } from 'react-dom/client'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import './tokens.css'
import './base.css'
import './shell.css'
import { AppContext, isStudyAid, type App, type Popup, type Save } from './lib/app'
import { examName } from './lib/exam'
import { wordId } from './lib/course'
import { catalog, initCatalog } from './lib/resources'
import { assessments } from './study/resume'
import { Loading } from './ui/Loading'
import { createProfileStore, notify } from './lib/storage'
import { currentXp, dateKey, enqueue, fix, logEvent, mistake, uniqueAdd, wordCue } from './lib/profile'
import { stop } from './lib/voice'
import { kanaByGlyph } from './data/kana'
import { SoundLaws, Contrast } from './pages/Workshops'
import { PostOffice } from './postoffice/PostOffice'
import { Postmap } from './story/Postmap'
import { Readiness } from './study/Readiness'
import { Revisit } from './study/Revisit'
import { Duty } from './duty/Duty'
import { Trial } from './trial/Trial'
import { readTrial, trialKey } from './trial/engine'
import { ReturnVisit } from './adventure/ReturnVisit'
import { Press } from './press/Press'
import { Typecase } from './typecase/Typecase'
import { Departure } from './departure/Departure'
import { Starter } from './starter'
import { Checkpoint } from './checkpoint'
import { stationLabel, stationTitle } from './station/terminology'
import { Photos } from './story/Photos'
import { Keepsakes } from './story/Keepsakes'
import { Letters } from './story/Letters'
import { Advanced } from './advanced/Advanced'
import { Journal } from './pages/Journal'
import { MapPage } from './pages/Map'
import { KanaPage, type KanaResult } from './pages/Kana'
import { LessonPage, Practice } from './pages/Lesson'
import { ExamPage } from './pages/Exam'
import { ReviewPage } from './pages/Review'
import { ToolPanel } from './pages/Tools'
import { journalDay } from './adventure/route'
import { Adventure } from './adventure/Adventure'
import { SoundScene } from './sound/Controls'
import { resetSound } from './sound/mix'
import { replaceLearningProfile } from './pilot/journal'
import { CloudProvider } from './services/Cloud'
import { NativeBridge } from './native'
import { hasBundledCourse } from './native/runtime'
import { RegionalFinale } from './regional'
import { EditionPage } from './edition'
import { usePilot, TransferPage } from './pilot'
import { TodayPage } from './today'
import { FinalePage } from './finale'
import { SiteHeader } from './ui/SiteHeader'

const store = createProfileStore()
const cleanHash = () => location.hash.slice(1).replace(/^\//, '') || 'journal'
function useOffline() {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    if (hasBundledCourse()) {
      setReady(true)
      return
    }
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
    let alive = true
    async function install() {
      try {
        const reg = await navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' })
        await navigator.serviceWorker.ready
        if (alive && reg.active) setReady(true)
      } catch {
        if (alive) setReady(false)
      }
    }
    void install()
    return () => {
      alive = false
    }
  }, [])
  return ready
}
function Routes() {
  const p = useSyncExternalStore(store.subscribe, store.snapshot)
  const [, rollDay] = useState(dateKey())
  const [earned, setEarned] = useState('')
  const xp = useMemo(() => currentXp(p), [p.awards])
  const last = useRef({ xp, events: p.log.length })
  const rewards = useRef<number | undefined>(undefined)
  useEffect(() => {
    const change = xp - last.current.xp
    const events = p.log.slice(last.current.events)
    last.current = { xp, events: p.log.length }
    if (change <= 0 || !events.length || events.reduce((n, e) => n + e.xp, 0) !== change) return
    const reason = events.some((e) => e.kind === '过关')
      ? '新印记'
      : events.some((e) => e.kind === '温习')
        ? '已更新复习时间'
        : events.some((e) => e.kind === '假名')
          ? '假名掌握'
          : '练习达成'
    setEarned(reason + ' · 经验 +' + change)
    clearTimeout(rewards.current)
    rewards.current = window.setTimeout(() => setEarned(''), 2600)
  }, [xp, p.log])
  useEffect(() => {
    let timer: number
    const refresh = () => {
      rollDay(dateKey())
      clearTimeout(timer)
      const midnight = new Date()
      midnight.setHours(24, 0, 0, 100)
      timer = window.setTimeout(refresh, Math.max(100, midnight.getTime() - Date.now()))
    }
    refresh()
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('pageshow', refresh)
    return () => {
      clearTimeout(timer)
      clearTimeout(rewards.current)
      window.removeEventListener('pageshow', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])
  const [route, routeTo] = useState(cleanHash)
  const [panels, setPanels] = useState<Popup[]>([])
  const ready = useOffline()
  const [page, arg, suffix, task] = route.split('/')
  usePilot(store.committed(), route)
  const shortPhase =
    page === 'trial' && arg ? readTrial(readRecord(p, trialKey(arg)))?.current.phase : undefined
  const sitting = (page === 'exam' || page === 'result') && arg ? p.attempts[arg] : undefined
  const focused =
    page === 'check' || !!sitting?.timed || shortPhase === 'writing' || shortPhase === 'listening'
  const pending = useMemo(() => assessments(p, catalog.trials), [p.drafts, p.domains, p.attempts])
  const assessment = pending.find((a) => a.restricted && (a.deadline == null || a.deadline > Date.now()))
  const [, refreshExam] = useState(0)
  const until = assessment?.deadline
  useEffect(() => {
    if (until == null || focused) return
    const recheck = () => refreshExam((i) => i + 1)
    const timer = window.setTimeout(recheck, Math.min(2147483647, Math.max(0, until - Date.now()) + 20))
    document.addEventListener('visibilitychange', recheck)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', recheck)
    }
  }, [until, focused])
  const assessing = useRef({ focused, assessment })
  assessing.current = { focused, assessment }
  const top = panels.at(-1)
  const popup =
    top && ((focused && top.panel !== '存档') || (assessment && isStudyAid(top.panel))) ? undefined : top
  useEffect(() => {
    if (focused || assessment) {
      setPanels((old) =>
        old.some((v) => isStudyAid(v.panel)) ? old.filter((v) => !isStudyAid(v.panel)) : old,
      )
    }
  }, [focused, assessment?.route])
  const dayArg = Number.isInteger(+arg) && +arg > 0 && +arg <= 100 ? +arg : undefined
  const day = dayArg ?? (page === 'journal' ? journalDay(p) : p.day)
  const message = useRef<number | undefined>(undefined)
  const [notice, setNotice] = useState('')
  const { commit } = store
  function go(target: string) {
    stop()
    setPanels([])
    routeTo(target)
    if (cleanHash() !== target) location.hash = target
    window.scrollTo({ top: 0, behavior: 'instant' })
  }
  const open: App['open'] = (panel, query, source, day) => {
    if (assessing.current.focused && panel !== '存档') return
    const active = assessing.current.assessment
    if (active && isStudyAid(panel)) {
      notify(active.name + ' 还在作答，交卷后再用这项工具。')
      return
    }
    stop()
    setNotice('')
    // Only an explicit hand-off may seed a draft. Popping the settings dialog
    // must never replay that hand-off over the learner's latest edits.
    if (panel === '伴学' && source && query && ['精批', '诊断'].includes(query)) {
      const key = 'tutor:' + (day || store.snapshot().day) + ':' + query
      const seed = source.slice(0, 8000)
      if (store.snapshot().drafts[key + ':source'] !== seed || !store.snapshot().drafts[key]) {
        commit((s) => {
          if (s.drafts[key]) s.drafts[key + ':previous'] = s.drafts[key]
          s.drafts[key] = seed
          s.drafts[key + ':source'] = seed
        })
      }
    }
    setPanels((list) => [...list.slice(-5), { panel, query, source, day }])
  }
  const close = () => {
    stop()
    setNotice('')
    setPanels((panels) => panels.slice(0, -1))
  }
  useLayoutEffect(() => {
    function hashChange() {
      setPanels([])
      routeTo(cleanHash())
      stop()
      window.scrollTo(0, 0)
    }
    function onMessage(e: Event) {
      clearTimeout(message.current)
      setNotice((e as CustomEvent<string>).detail)
      message.current = window.setTimeout(() => setNotice(''), 3400)
    }
    function keyDown(e: KeyboardEvent) {
      if (
        assessing.current.focused ||
        assessing.current.assessment ||
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement ||
        e.isComposing ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        document.querySelector('dialog[open]')
      )
        return
      if (e.key === '/') {
        e.preventDefault()
        open('词典')
      }
    }
    let down: { x: number; y: number; url: string } | null = null
    function beginSelect(e: PointerEvent) {
      down = e.button === 0 ? { x: e.clientX, y: e.clientY, url: location.href } : null
    }
    function select(e: PointerEvent) {
      const target = e.target
      const a = down
      down = null
      if (
        assessing.current.focused ||
        assessing.current.assessment ||
        !a ||
        a.url !== location.href ||
        (e.pointerType === 'mouse' && Math.hypot(e.clientX - a.x, e.clientY - a.y) < 4)
      )
        return
      if (
        !(target instanceof Element) ||
        target.closest('input,textarea,select,.modal-head,.main-nav,canvas,button:not(.answer)')
      )
        return
      const selection = window.getSelection()
      if (!selection || selection.isCollapsed || selection.rangeCount !== 1) return
      const fragment = selection.getRangeAt(0).cloneContents()
      fragment.querySelectorAll('rt').forEach((el) => el.remove())
      const value = fragment.textContent?.trim() || ''
      if (value.length < 1 || value.length > 500 || !/[一-龯ぁ-ゖァ-ヺ々]/.test(value)) return
      const parent = target
        .closest('.japanese,.passage,.reply,[lang="ja"],p')
        ?.cloneNode(true) as HTMLElement | null
      parent?.querySelectorAll('rt').forEach((el) => el.remove())
      const context = parent?.textContent?.trim().slice(0, 3000) || value
      window.setTimeout(() => {
        if (selection.isCollapsed || location.href !== a.url || !target.isConnected) return
        selection.removeAllRanges()
        open('词典', value, context)
      }, 30)
    }
    window.addEventListener('hashchange', hashChange)
    // WebKit may deliver a deep link while the initial tree is mounting,
    // before this subscription exists. Reconcile immediately on attachment.
    if (cleanHash() !== route) hashChange()
    window.addEventListener('hiyori-message', onMessage)
    window.addEventListener('keydown', keyDown)
    document.addEventListener('pointerdown', beginSelect)
    document.addEventListener('pointerup', select)
    return () => {
      window.removeEventListener('hashchange', hashChange)
      window.removeEventListener('keydown', keyDown)
      document.removeEventListener('pointerdown', beginSelect)
      document.removeEventListener('pointerup', select)
      window.removeEventListener('hiyori-message', onMessage)
    }
  }, [])
  useEffect(() => {
    const sections: Record<string, string> = {
      journal: '沿途来信',
      today: '今日复习',
      starter: +arg ? '假名练习' : '五十音入门',
      check: stationLabel(day) + ' ' + stationTitle(day),
      transfer: '七天后的小纸条',
      finale: '章末委托',
      edition: '东京编辑部',
      letters: '旅途信箱',
      recall: '旅途回访',
      keepsakes: '旅途纪念',
      photos: '沿途相册',
      press: '沿途小报',
      typecase: '活字房',
      departure: '测一下当前水平',
      advanced: 'N1 词汇加练',
      readiness: 'N1 备考记录',
      revisit: 'N1 考后练习',
      duty: '替林值班',
      trial: 'N1 独立短卷',
      postmap: '旅途地图',
      office: '车站小邮局',
      map: '旅途地图',
      adventure: dayArg ? stationLabel(day) + ' ' + stationTitle(day) : '沿途委托',
      kana: '五十音',
      practice: '听说读写',
      'sound-laws': '汉字音读',
      contrast: '中日同形词',
      review: '全部复习卡',
      exam:
        arg === 'weekly' ? '周测纪念章' : Object.hasOwn(catalog.tests, arg) ? examName(arg) : '模拟考',
      result: '成绩单',
      lesson: stationLabel(day) + ' ' + stationTitle(day),
    }
    document.title =
      page === 'journal' ? '日和日语 · 沿途来信' : (sections[page] || '沿途来信') + ' · 日和日语'
  }, [route, page, day])
  const save: Save = async (entry, cue) => {
    const { id, day, kind, front, back, audio } = entry
    if (p.items[id]) return notify('已收藏')
    if (
      await store.confirm((s) => {
        if (s.items[id]) return
        if (
          kind === '笔记' &&
          !s.drafts['note:' + day] &&
          Object.values(s.items).some(
            (item) => item.kind === kind && item.day === day && item.back === back,
          )
        )
          return
        s.items[id] = { id, day, kind, front, back, audio, fav: false, tags: [], at: Date.now() }
        if (cue) enqueue(s, cue)
        if (kind === '笔记' && s.drafts['note:' + day] === back) delete s.drafts['note:' + day]
      })
    )
      notify(cue ? '已收藏并加入复习' : '已收藏')
  }
  const app: App = {
    p,
    assessment,
    committed: store.committed(),
    commit,
    confirm: store.confirm,
    replace: async (next, expectedRevision) => {
      const previous = store.committed()
      const ok = await replaceLearningProfile(previous, next, () => store.replace(next, expectedRevision))
      if (
        ok &&
        (expectedRevision === undefined || JSON.stringify(previous.sound) !== JSON.stringify(next.sound))
      )
        resetSound(next.sound)
      return ok
    },
    ready,
    locked: store.locked(),
    go,
    open,
    close,
    save,
    bookmark: (w) => {
      const cue = wordCue(w, p.day)
      save(
        { id: cue.id, day: cue.day, front: w.term, back: cue.back, kind: '单词', audio: wordId(w) },
        cue,
      )
    },
    draft: (key, value) =>
      commit((s) => {
        s.drafts[key] = value
      }),
  }
  function record(r: KanaResult) {
    const glyph = kanaByGlyph.get(r.id)!
    const id = 'kana:' + r.id + ':' + r.kind + (r.kind === '辨音' ? ':' + r.answer : '')
    commit((s) => {
      logEvent(
        s,
        id,
        r.kind === '辨音' ? '听力' : r.kind === '手写' ? '写作' : '词汇',
        r.ok,
        5,
        1,
        '假名',
      )
      if (r.ok) {
        uniqueAdd((s.kanaLog[r.id] ??= []), r.kind)
        fix(s, id)
        enqueue(s, {
          id: 'kana:' + r.id,
          day: 1,
          skill: '词汇',
          front: r.id,
          kind: '假名',
          back: glyph.romaji + ' · ' + glyph.tip + '\n' + glyph.mouth,
          audio: glyph.sound,
        })
      } else
        mistake(s, {
          id,
          day: 1,
          skill: r.kind === '辨音' ? '听力' : '词汇',
          prompt: r.prompt,
          given: r.given,
          answer: r.answer,
          why: r.why,
          audio: r.kind === '辨音' ? r.answer : glyph.sound,
          options: [r.answer, r.given],
        })
    })
  }
  let view
  if (page === 'journal') view = <Journal day={day} returnTo={suffix} />
  else if (page === 'starter') view = <Starter key={route} day={dayArg && dayArg <= 10 ? dayArg : 0} />
  else if (page === 'check')
    view =
      dayArg && (!suffix || suffix === 'tomorrow' || suffix === 'week') && !task ? (
        <Checkpoint
          key={route}
          day={dayArg}
          phase={suffix === 'tomorrow' || suffix === 'week' ? suffix : 'check'}
        />
      ) : (
        <Journal day={journalDay(p)} />
      )
  else if (page === 'today')
    view = (
      <TodayPage
        key={route}
        training={arg === 'training'}
        knowledgeId={arg === 'knowledge' ? suffix : undefined}
      />
    )
  else if (page === 'edition') view = <EditionPage key={route} id={arg} notation={suffix} />
  else if (page === 'finale' && dayArg && dayArg > 11 && catalog.regional.some((r) => r.day === dayArg))
    view = <RegionalFinale key={dayArg} day={dayArg} />
  else if (page === 'transfer') view = <TransferPage key={dayArg} source={dayArg} />
  else if (page === 'finale' && (dayArg === 7 || dayArg === 11))
    view = <FinalePage key={dayArg} day={dayArg} />
  else if (page === 'recall') view = <ReturnVisit source={dayArg} photo={suffix === 'photo'} />
  else if (page === 'typecase')
    view = <Typecase source={dayArg} index={suffix ? Number(suffix) - 1 : undefined} />
  else if (page === 'press') view = <Press source={dayArg} replies={suffix === 'reply'} />
  else if (page === 'departure') view = <Departure />
  else if (page === 'photos') view = <Photos source={dayArg} />
  else if (page === 'keepsakes') view = <Keepsakes source={dayArg} />
  else if (page === 'letters') view = <Letters day={arg ? day : undefined} />
  else if (page === 'office') view = <PostOffice source={dayArg} />
  else if (page === 'postmap') view = <Postmap key={dayArg} source={dayArg} />
  else if (page === 'readiness') view = <Readiness />
  else if (page === 'revisit') view = <Revisit id={arg} n={Number(suffix)} part={task} />
  else if (page === 'duty') view = <Duty id={arg} />
  else if (page === 'trial') view = <Trial id={arg} />
  else if (page === 'advanced') view = <Advanced source={dayArg} />
  else if (page === 'kana')
    view = (
      <KanaPage
        initial={p.kana}
        lastKata={p.katakana}
        progress={p.kanaLog}
        choose={(c) => {
          if (c !== p.kana)
            commit((s) => {
              s.kana = c
              if (c !== 'ー') s.katakana = /^[ァ-ヺ]/.test(c)
            })
        }}
        record={record}
        begin={() => go('lesson/1/0')}
      />
    )
  else if (page === 'adventure')
    view = (
      <Adventure
        id={arg}
        source={
          arg === 'list' && Number.isInteger(+suffix) && +suffix >= 1 && +suffix <= 100
            ? +suffix
            : undefined
        }
      />
    )
  else if (page === 'lesson') view = <LessonPage day={day} step={Number(suffix) || 0} task={task} />
  else if (page === 'sound-laws') view = <SoundLaws />
  else if (page === 'contrast') view = <Contrast />
  else if (page === 'practice') view = <Practice />
  else if (page === 'review') view = <ReviewPage key={arg || 'all'} book={arg === 'book'} subject={arg} />
  else if (page === 'exam' || page === 'result')
    view = <ExamPage id={arg} time={page === 'result' ? Number(suffix) : 0} />
  else view = <MapPage day={arg ? day : undefined} />
  return (
    <AppContext.Provider value={app}>
      <CloudProvider>
        <SoundScene page={page} day={dayArg ?? journalDay(p)} />
        <NativeBridge />
        <SiteHeader
          focused={focused}
          xp={xp}
          page={page}
          source={dayArg ?? journalDay(p)}
          reward={!popup && !notice ? earned : ''}
        />
        {!popup && notice && (
          <div className="status-strip" role="status">
            {notice}
          </div>
        )}
        <div className="main-wrap" data-page={page}>
          {store.locked() && (
            <div className="feedback warn">
              无法读取本机存档，当前暂停写入。
              <button className="link" onClick={() => open('存档')}>
                导入一份备份
              </button>
            </div>
          )}
          <Loading
            key={
              ['adventure', 'journal', 'letters', 'recall', 'trial', 'office', 'duty'].includes(page)
                ? route
                : page
            }
            route={route}
          >
            {view}
          </Loading>
          <footer className="footer row wrap">
            <i className={'status-dot ' + (ready ? 'ready' : '')} />
            <span>{ready ? '课件已存到本机' : '进度已存到本机'}</span>
            <button className="link" onClick={() => open('存档')}>
              备份与恢复
            </button>
          </footer>
        </div>
        {popup && <ToolPanel key={panels.length + popup.panel} popup={popup} />}
        {notice && popup && <OverlayMessage value={notice} />}
      </CloudProvider>
    </AppContext.Provider>
  )
}
function OverlayMessage({ value }: { value: string }) {
  useEffect(() => {
    const modal = document.querySelector('dialog[open]')
    const output = document.createElement('div')
    output.setAttribute('role', 'status')
    output.className = 'modal-status'
    output.textContent = value
    modal?.querySelector('.modal-head')?.after(output)
    return () => output.remove()
  }, [value])
  return null
}
const root = createRoot(document.getElementById('root')!)
async function init() {
  try {
    await initCatalog()
    root.render(<Routes />)
  } catch {
    root.render(
      <div className="narrow paper pad stack">
        <h1>暂时打不开课程目录</h1>
        <p>首次打开需要联网。使用本地版时，请检查启动窗口是否还开着。学习进度仍在浏览器中。</p>
        <button className="btn primary" onClick={() => location.reload()}>
          重新打开
        </button>
      </div>,
    )
  }
}
void init()
