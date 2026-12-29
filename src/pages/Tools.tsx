import { useAccount } from '../services/api'
import { importLocal } from '../services/sync'
import { CloudPanel } from '../services/Cloud'
import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react'
import {
  type LucideIcon,
  ChevronDown,
  BookHeadphones,
  Route,
  Images,
  Stamp,
  ClipboardCheck,
  SquareKanban,
  Ticket,
  Map as MapIcon,
  MailOpen,
  Newspaper,
  Files,
  TextSelect,
  Languages,
  ArrowDownToLine,
  ArrowRight,
  ArrowUpFromLine,
  BookMarked,
  BookOpen,
  Bookmark,
  ChevronRight,
  FilePenLine,
  Flag,
  History,
  Library,
  Mic,
  Plus,
  Search,
  Settings2,
  MessagesSquare,
  Star,
  Tag,
  Trash2,
  Trophy,
  Volume2,
  X,
} from 'lucide-react'
import { useApp, dayPath, shorten, isStudyAid, type Panel, type Popup } from '../lib/app'
import {
  completed,
  dateKey,
  enqueue,
  type Item,
  type Profile,
  wordCue,
  logEvent,
  mistake,
  fix,
} from '../lib/profile'
import { dayLabel, region, routes, wordId } from '../lib/course'
import { useLesson, useHandbook, loadDictionary, directory } from '../lib/resources'
import { Downloads } from '../ui/Downloads'
import { Loading } from '../ui/Loading'
import { searchWords, lookup, segments, kanaOf } from '../lib/japanese'
import { backup, download, notify, restore } from '../lib/storage'
import { play, stop } from '../lib/voice'
import { WordCard } from '../ui/Japanese'
import { AudioButton } from '../ui/AudioButton'
import { Modal } from '../ui/Modal'
import { Recorder } from '../ui/VoiceLab'
import { GrammarBlock, excerptEntry } from './Lesson'
import { ErrorBook } from './Review'
import { Connection, Tutor } from './Tutor'
import { Growth, Passport } from './Growth'
import { kanaByGlyph } from '../data/kana'
import './tools.css'

type Tool =
  | readonly [panel: Panel, label: string, icon: LucideIcon, summary: string]
  | readonly [key: string, label: string, icon: LucideIcon, summary: string, route: string]
type ToolGroup = {
  id: string
  title: string
  icon: LucideIcon
  preview: string
  tools: Tool[]
}

const toolGroups: ToolGroup[] = [
  {
    id: 'trip',
    title: '旅程与来信',
    icon: MailOpen,
    preview: '地图、委托、信箱、相册',
    tools: [
      ['地图', '来信地图', MapIcon, '按地区找信，按课号找车站', 'postmap'],
      ['闯关', '沿途委托', Flag, '挑一站试试', 'adventure'],
      ['来信', '旅途信箱', MailOpen, '读信和回信', 'letters'],
      ['相册', '沿途相册', Images, '看图回想日语', 'photos'],
      ['珍藏', '旅途收藏', Stamp, '纪念物和到访章', 'keepsakes'],
      ['起点', '找个起点', Ticket, '试试几件小差事', 'departure'],
    ],
  },
  {
    id: 'recall',
    title: '回想与复习',
    icon: History,
    preview: '今日回想、复习卡、错题、值班',
    tools: [
      ['今日', '今日回想', Route, '从今天到期的内容开始', 'today'],
      ['复习', '复习卡片', History, '翻卡回想，给记忆打分', 'review'],
      ['错题', '错题本', Flag, '重做答错的题'],
      ['回访', '旅途回访', Route, '换个场景再试', 'recall'],
      ['值班', '替林值班', ClipboardCheck, '听留言，找依据，隔天回电', 'duty'],
      ['邮局', '车站小邮局', BookHeadphones, '听词投递，写假名', 'office'],
      ['活字', '活字房', SquareKanban, '拣字，隔天写读音', 'typecase'],
      ['小报', '沿途小报', Newspaper, '校对进阶语法', 'press'],
    ],
  },
  {
    id: 'study',
    title: '查词与练习',
    icon: BookOpen,
    preview: '词典、语法、听写、跟读',
    tools: [
      ['词典', '日中词典', BookOpen, '日语、罗马音或中文'],
      ['语法', '语法手册', Library, '查接续，辨用法'],
      ['假名', '五十音', Languages, '平假名、片假名和手写', 'kana'],
      ['练习', '听说读写练习', BookHeadphones, '听写、精读、写作', 'practice'],
      ['发音', '发音与跟读', Mic, '变速朗读和回放'],
      ['音读', '汉字音读推演工坊', Languages, '从韵尾和声旁猜读音', 'sound-laws'],
      ['辨义', '日中同形异义防坑表', TextSelect, '看例句分清两种词义', 'contrast'],
      ['伴学', '小晴伴学', MessagesSquare, '纠错、对话、复盘'],
    ],
  },
  {
    id: 'exams',
    title: '备考与模考',
    icon: ClipboardCheck,
    preview: '周测、短卷、整卷、N1 记录',
    tools: [
      ['备考', 'N1 备考记录', ClipboardCheck, '看首答和考后练习', 'readiness'],
      ['周测', '周测纪念章', Stamp, '每七课一场，共十四枚', 'exam/weekly'],
      ['短卷', 'N1 独立短卷', Files, '试做二十道题', 'trial'],
      ['编辑部', '第二季 · 东京编辑部', Newspaper, 'N2 到 N1，阅读、核稿与回访', 'edition'],
      ['模考', '阶段模拟考', Trophy, '各级试卷和三套 N1 整卷', 'exam'],
      ['进阶', 'N1 词汇加练', BookOpen, '辨用法，读短文', 'advanced'],
    ],
  },
  {
    id: 'notebook',
    title: '我的手帐',
    icon: FilePenLine,
    preview: '生词、笔记、成长、成就',
    tools: [
      ['收藏', '生词本与摘抄', BookMarked, '收藏、标签和导出'],
      ['笔记', '旅途笔记', FilePenLine, '写例句，记疑问'],
      ['成长', '成长报告', Star, '学习日历和模考成绩'],
      ['成就', '御朱印与成就', Trophy, '旅途见闻与印章'],
    ],
  },
]
const utilities: Tool[] = [
  ['离线', '离线课件', ArrowDownToLine, '下载课程和录音'],
  ['存档', '备份与恢复', Files, '导入或导出学习进度'],
  ['设置', '设置与 AI', Settings2, '昵称、声音、内测和模型连接'],
]
const menu = [...toolGroups.flatMap((group) => group.tools), ...utilities]
const aliases: Record<string, string> = {
  地图: '铁路地图 巡礼 路线 课程目录',
  起点: '入门 基础 分级 定位',
  词典: '字典 查词 查单词 翻译',
  发音: '录音 口语 高低音 声调 调型',
  假名: '50音 字帖 笔顺',
  练习: '作文 听力 口语 阅读 翻译',
  复习: '记忆卡 背单词 温习',
  伴学: 'AI伴学 提问 批改',
  活字: '汉字 写假名',
  邮局: '单词 词袋',
  模考: '模拟考试 JLPT N5 N4 N3 N2',
  周测: '周考 徽章',
  收藏: '生词簿 单词本 书签',
  存档: '换机 存档 导出数据',
  设置: '音量 音效 背景音 背景音乐 静音 内测记录 服务地址 密钥 API',
}
const normalizeSearch = (value: string) => value.normalize('NFKC').toLowerCase().replace(/\s+/g, '')

// Switching to a child dialog unmounts the index. Keep its place only for
// this exact entry in the dialog stack, never in the learner's saved data.
const toolPositions = new WeakMap<Popup, { section: string; query: string; selected: string }>()
function Menu({ popup }: { popup: Popup }) {
  const { open, go, assessment } = useApp()
  const [previous] = useState(() => toolPositions.get(popup))
  const [section, expand] = useState(previous?.section ?? '')
  const [query, setQuery] = useState(previous?.query ?? '')
  const search = useRef<HTMLInputElement>(null)
  const selected = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!previous) return
    const frame = requestAnimationFrame(() => selected.current?.focus())
    return () => cancelAnimationFrame(frame)
  }, [previous])
  const allowed = (tool: Tool) => !assessment || tool.length === 5 || !isStudyAid(tool[0])
  const term = normalizeSearch(query)
  const matches = term
    ? menu
        .filter(allowed)
        .filter(([key, label, , hint]) =>
          [key, label, hint, aliases[key] ?? ''].some((part) => normalizeSearch(part).includes(term)),
        )
    : []
  function clear() {
    setQuery('')
    search.current?.focus()
  }
  function item(tool: Tool, compact = false) {
    const [key, label, Icon, summary] = tool
    return (
      <button
        key={key}
        ref={previous?.selected === key ? selected : undefined}
        onClick={() => {
          if (tool.length === 5) return go(tool[4])
          toolPositions.set(popup, { section, query, selected: key })
          open(tool[0])
        }}
      >
        <Icon aria-hidden="true" />
        <span>
          <b>{label}</b>
          {!compact && <small>{summary}</small>}
        </span>
        {!compact && <ChevronRight aria-hidden="true" />}
      </button>
    )
  }
  return (
    <div className="tool-groups">
      {assessment && (
        <button className="link tool-exam" onClick={() => go(assessment.route)}>
          {assessment.name} · 交卷后可查词，回到答卷 <ChevronRight />
        </button>
      )}
      <div className="tool-query">
        <Search aria-hidden="true" />
        <input
          type="search"
          ref={search}
          aria-label="搜索工具"
          placeholder="搜索工具，如听写、错题"
          value={query}
          maxLength={80}
          autoComplete="off"
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape' && query && !e.nativeEvent.isComposing) {
              e.preventDefault()
              clear()
            }
          }}
        />
        {query && (
          <button aria-label="清空工具搜索" onClick={clear}>
            <X aria-hidden="true" />
          </button>
        )}
      </div>
      <p role="status" className="tool-results">
        {term &&
          (matches.length
            ? `找到 ${matches.length} 个工具`
            : '没有找到。换个词试试，或清空搜索查看分类。')}
      </p>
      {term ? (
        <div className="tool-list">{matches.map((tool) => item(tool))}</div>
      ) : (
        <>
          {toolGroups.map(({ id, title, icon: Icon, preview, tools }) => {
            const active = section === id
            const aidHidden = id === 'study' && assessment
            return (
              <section className="tool-section" key={id} data-kind={id}>
                <h3>
                  <button
                    className="tool-tab"
                    aria-controls={'tools-' + id}
                    aria-expanded={active}
                    onClick={(event) => {
                      expand(active ? '' : id)
                      const target = event.currentTarget
                      if (!active)
                        requestAnimationFrame(() => {
                          if (target.getAttribute('aria-expanded') === 'true')
                            target.scrollIntoView({ block: 'start', behavior: 'instant' })
                        })
                    }}
                  >
                    <span className="tool-mark">
                      <Icon aria-hidden="true" />
                    </span>
                    <span>
                      <span id={'tools-title-' + id}>{aidHidden ? '日语练习' : title}</span>
                      <small id={'tools-preview-' + id}>
                        {aidHidden ? '五十音、听写、精读' : preview}
                      </small>
                    </span>
                    <ChevronDown aria-hidden="true" />
                  </button>
                </h3>
                <div id={'tools-' + id} hidden={!active}>
                  {active && (
                    <div className="tool-list">{tools.filter(allowed).map((tool) => item(tool))}</div>
                  )}
                </div>
              </section>
            )
          })}
          <div className="tool-utilities">{utilities.map((tool) => item(tool, true))}</div>
        </>
      )}
    </div>
  )
}
function Dictionary({ query = '', source = '', day }: { query?: string; source?: string; day?: number }) {
  const { p, save, go } = useApp()
  const [input, setInput] = useState(query)
  const [limit, setLimit] = useState(6)
  const d = useLesson(day || p.day)
  const [dictState, setState] = useState('idle')
  const term = input.trim()
  const original = source && query === input ? source : ''
  useEffect(() => {
    if (!term) {
      setState('idle')
      return
    }
    let live = true
    setState('loading')
    async function read() {
      try {
        await loadDictionary(false)
        if (!live) return
        if (!original || !searchWords(term, d, original).some((w) => w.term === term)) {
          setState('primary')
          await loadDictionary(true)
        }
        if (live) setState('ready')
      } catch {
        if (live) setState('offline')
      }
    }
    void read()
    return () => {
      live = false
    }
  }, [term, d, original])
  const result = useMemo(() => searchWords(input, d, original), [input, d, original, dictState])
  const gram =
    term &&
    directory
      .filter((c) =>
        term.length >= 3 ? c.grammar.name.includes(term) : c.grammar.name.replace(/^[～〜]/, '') === term,
      )
      .slice(0, 3)
  const letter = kanaByGlyph.get(term)
  const excerpt = excerptEntry(
    original,
    d,
    original === d.japanese ? d.zh : d.listen.find((t) => t.jp === original)?.zh || d.title,
  )
  const [custom, setCustom] = useState('')
  const pieces = original && segments(original).find(([s, , lemma]) => s === term || lemma === term)
  const conjugation = pieces && pieces[2] && result[0]?.term === pieces[2] && pieces[0] !== pieces[2]
  const value = excerptEntry(term, d, custom)
  return (
    <div className="stack dictionary">
      <label className="searchbox">
        <Search size={19} />
        <input
          placeholder="汉字、假名、罗马音或中文"
          aria-label="查词内容"
          value={input}
          onChange={(e) => {
            setInput(e.target.value)
            setLimit(6)
          }}
          maxLength={2500}
        />
        {input && (
          <button className="icon" aria-label="清空搜索" onClick={() => setInput('')}>
            <X />
          </button>
        )}
      </label>
      {term && result[0] && <WordCard w={result[0]} key={wordId(result[0])} />}
      {original && (
        <details className="source-excerpt">
          <summary>查看原文与摘抄</summary>
          <p lang="ja" className="quote">
            {shorten(original, 180)}
          </p>
          <button className="link" disabled={!!p.items[excerpt.id]} onClick={() => save(excerpt)}>
            <Bookmark />
            {p.items[excerpt.id] ? '原文已摘抄' : '摘抄原文'}
          </button>
          {term !== original && (
            <button
              className="link separate"
              disabled={!!p.items[value.id]}
              onClick={() =>
                save({ ...value, back: d.title + ' · ' + ((pieces && pieces[1]) || kanaOf(term)) })
              }
            >
              {p.items[value.id] ? '已摘抄选段' : '仅摘抄选段'}
            </button>
          )}
        </details>
      )}
      {dictState === 'offline' && (
        <p role="status" className="muted small">
          完整词典暂时连不上，先显示本机已有的课程词汇。
        </p>
      )}
      {(dictState === 'loading' || dictState === 'primary') && !result[0] && (
        <p className="muted small" role="status">
          正在查找…
        </p>
      )}
      {!input && (
        <p className="muted small">
          当前显示 {dayLabel(d.day)}{' '}
          的课内词汇。试试「会社員」「かいしゃいん」「kaishain」或「公司职员」。
        </p>
      )}
      {letter && !original && (
        <div className="soft">
          <div className="row split">
            <b>
              {letter.glyph}　{letter.romaji}
            </b>
            <AudioButton text={letter.sound} />
          </div>
          {letter.mouth}
          <br />
          {letter.tip}
        </div>
      )}
      {conjugation && (
        <div className="soft">
          文中用形　<b lang="ja">{pieces[0]}</b>（{pieces[1] || pieces[0]}）→ 原形　
          <b lang="ja">{pieces[2]}</b>
        </div>
      )}
      {dictState !== 'loading' &&
        dictState !== 'primary' &&
        term &&
        !conjugation &&
        (!result.length || (result[0]?.term !== term && pieces)) && (
          <div className="soft">
            <b>
              {pieces?.[0] || shorten(term, 50)}　{pieces?.[1]}
            </b>
            {pieces?.[2] && <p>原形　{pieces[2]}</p>}
            <p>
              {result.length
                ? '以下是相近词。'
                : '没有找到完整词条。试着选取更短的词，或把这个表达和释义加入生词本。'}
            </p>
            {!result.length && (
              <div className="stack short">
                <input
                  value={custom}
                  maxLength={400}
                  aria-label="自定义释义"
                  placeholder="添加你的释义"
                  onChange={(e) => setCustom(e.target.value)}
                />
                <button
                  className="link"
                  disabled={!custom.trim()}
                  onClick={() => {
                    const id = 'custom:' + value.id
                    save(
                      { ...value, id, kind: '单词', back: custom },
                      {
                        id,
                        kind: '单词',
                        day: d.day,
                        skill: '词汇',
                        front: term,
                        back: custom,
                        audio: term,
                      },
                    )
                  }}
                >
                  加入生词本
                </button>
              </div>
            )}
          </div>
        )}
      {gram && gram.length > 0 && !original && (
        <div className="row wrap">
          {gram.map((c) => (
            <button className="chip" key={c.day} onClick={() => go(dayPath(c.day))}>
              {c.grammar.name} · {dayLabel(c.day)} <ArrowRight />
            </button>
          ))}
        </div>
      )}
      <div className="more-words">
        {term && result.length > 1 && <h3>其他相关词条</h3>}
        {result.slice(term ? 1 : 0, limit).map((w) => (
          <WordCard key={wordId(w)} w={w} />
        ))}
      </div>
      {result.length > limit && (
        <button className="link" onClick={() => setLimit(limit + 8)}>
          展开更多词条 <Plus />
        </button>
      )}
      <details className="details">
        <summary>词典来源与高低音怎么看</summary>
        <p>
          课内等级仅代表课程顺序。「日和编写」为自编教学词条。其他扩展词条来自中文维基词典，有些缺少例句或可靠调型。上横线为高拍，短竖表示后面下降。0
          型没有降核，末拍有核时要听后续助词。词条以东京式单独读音为参考，复合词与语流可能变化。
        </p>
        <p>雨（あめ）① 和 飴（あめ）⓪ 写法不同。带上助词读「あめが」，雨是高低低，飴是低高高。</p>
      </details>
    </div>
  )
}
function HandbookLesson({ day }: { day: number }) {
  return <GrammarBlock d={useLesson(day)} />
}
function Handbook({ query = '' }: { query?: string }) {
  const { p, go, draft } = useApp()
  const filter = p.drafts['handbook:filter'] ?? query
  const level = p.drafts['handbook:level'] || '全部'
  const tag = p.drafts['handbook:tag'] || '全部'
  const current = Number(p.drafts['handbook:day'] || p.day)
  const setFilter = (s: string) => draft('handbook:filter', s)
  const setLevel = (s: string) => draft('handbook:level', s)
  const setTag = (s: string) => draft('handbook:tag', s)
  const setCurrent = (s: number) => draft('handbook:day', String(s))
  const lessons = useHandbook()
  const filtered = lessons.filter(
    (d) =>
      (region(d.day).level === level || level === '全部') &&
      (tag === '全部' || d.grammar.tag === tag) &&
      [d.title, dayLabel(d.day), ...Object.values(d.grammar).flat()].some((t) =>
        t.includes(filter.trim()),
      ),
  )
  const currentDay = filtered.find((d) => d.day === current) || filtered[0]
  return (
    <div className="stack">
      <input
        value={filter}
        maxLength={80}
        placeholder="检索语法、接续、例句或中文功能"
        aria-label="检索语法"
        onChange={(e) => setFilter(e.target.value)}
      />
      <div className="row wrap">
        <select aria-label="语法级别" value={level} onChange={(e) => setLevel(e.target.value)}>
          {['全部', ...routes.map((z) => z.level)].map((v) => (
            <option key={v} value={v}>
              {v === '全部' ? '全部级别' : v}
            </option>
          ))}
        </select>
        <select aria-label="功能" value={tag} onChange={(e) => setTag(e.target.value)}>
          {['全部', ...new Set(lessons.map((l) => l.grammar.tag))].map((t) => (
            <option value={t} key={t}>
              {t === '全部' ? '全部功能' : t}
            </option>
          ))}
        </select>
        <small className="muted">{filtered.length} 条</small>
      </div>
      {currentDay ? (
        <>
          <div className="gram-picks">
            {filtered.map((d) => (
              <button
                className="chip"
                aria-pressed={d.day === currentDay.day}
                key={d.day}
                onClick={() => setCurrent(d.day)}
              >
                {region(d.day).level}　{d.grammar.name}
              </button>
            ))}
          </div>
          <Loading key={currentDay.day}>
            <HandbookLesson day={currentDay.day} />
          </Loading>
          <button className="btn secondary" onClick={() => go(dayPath(currentDay.day, 4) + '/sentence')}>
            在 {dayLabel(currentDay.day)} 练造句 <ArrowRight />
          </button>
        </>
      ) : (
        <p>没有匹配项。试试其他级别或清空功能筛选。</p>
      )}
    </div>
  )
}
function Collection({ query = '' }: { query?: string }) {
  const { p, commit, go } = useApp()
  const [category, setCategory] = useState<string>(() =>
    query === '笔记'
      ? '笔记'
      : (query && Object.values(p.items).find((item) => item.front === query)?.kind) || '单词',
  )
  const [keyword, setKeyword] = useState(query === '笔记' ? '' : query)
  const [show, setShow] = useState(12)
  const rows = Object.values(p.items).sort((a, b) => b.at - a.at)
  const results = rows.filter(
    (t) =>
      (category === '星标' ? t.fav : category === t.kind) &&
      [t.front, t.back, ...t.tags].some((s) => s.toLowerCase().includes(keyword.toLowerCase())),
  )
  const [edit, setEdit] = useState(''),
    [tags, setTags] = useState('')
  const [removing, setRemoving] = useState('')
  function queue(t: Item) {
    const w = lookup(t.audio)
    const id = t.id
    commit((s) =>
      enqueue(
        s,
        w
          ? wordCue(w, t.day)
          : {
              id,
              front: t.front,
              back: t.back,
              kind: t.kind === '笔记' ? '摘抄' : t.kind,
              skill: t.kind === '语法' ? '语法' : t.kind === '单词' ? '词汇' : '阅读',
              audio: t.audio,
              day: t.day,
            },
      ),
    )
    notify('已加入复习')
  }
  function saveTags(key: string) {
    commit((s) => {
      s.items[key].tags = [
        ...new Set(
          tags
            .split(/[,，\s、]+/)
            .filter(Boolean)
            .map((t) => t.slice(0, 40)),
        ),
      ].slice(0, 25)
    })
    setEdit('')
  }
  function studySelection() {
    if (!results.length) return
    if (
      commit((s) => {
        s.drafts['queue:kind'] = category
        s.drafts['queue:query'] = keyword
        for (const t of results) {
          if (s.cards[t.id]) continue
          const word = lookup(t.audio)
          enqueue(
            s,
            word
              ? wordCue(word, t.day)
              : {
                  id: t.id,
                  front: t.front,
                  back: t.back,
                  kind: t.kind === '笔记' ? '摘抄' : t.kind,
                  skill: t.kind === '语法' ? '语法' : t.kind === '单词' ? '词汇' : '阅读',
                  audio: t.audio,
                  day: t.day,
                },
          )
        }
      })
    )
      go('review/book')
  }
  return (
    <div className="stack">
      <div className="segments">
        {['单词', '摘抄', '语法', '笔记', '星标'].map((c) => (
          <button
            key={c}
            aria-pressed={category === c}
            onClick={() => {
              setCategory(c)
              setKeyword('')
              setShow(12)
            }}
          >
            {c === '单词' ? '生词' : c}
          </button>
        ))}
      </div>
      <input
        maxLength={80}
        placeholder="搜索内容或标签"
        value={keyword}
        onChange={(e) => setKeyword(e.target.value)}
      />
      <div className="row split wrap">
        <b>{results.length} 条</b>
        <div className="row wrap">
          <button
            className="link"
            disabled={!results.length}
            onClick={() =>
              download('日和-' + category + '-' + dateKey() + '.json', JSON.stringify(results, null, 2))
            }
          >
            <ArrowDownToLine />
            导出筛选结果
          </button>
          <button
            className="link"
            disabled={!results.length}
            title="将筛选结果加入复习并聚焦本组"
            onClick={studySelection}
          >
            去复习 <ArrowRight />
          </button>
        </div>
      </div>
      <div className="row wrap tight">
        {[...new Set(rows.flatMap((t) => t.tags))].map((tag) => (
          <button
            className="chip"
            aria-pressed={keyword === tag}
            key={tag}
            onClick={() => setKeyword(keyword === tag ? '' : tag)}
          >
            # {tag}
          </button>
        ))}
      </div>
      {results.length === 0 && (
        <p className="soft">
          {keyword ? '没有匹配的条目。' : '这里还没有收藏。打开课文，点词查义或划选一段日语后加入。'}
        </p>
      )}
      {results.slice(0, show).map((t) => (
        <article key={t.id} className="collection-entry stack short">
          <div className="row split">
            <button className="link" onClick={() => go(dayPath(t.day))}>
              {dayLabel(t.day)} · {t.kind} <ChevronRight />
            </button>
            <div className="row tight">
              {t.audio && <AudioButton icon text={t.audio} />}
              <button
                aria-label={t.fav ? '取消星标' : '添加星标'}
                className="icon"
                onClick={() =>
                  commit((s) => {
                    s.items[t.id].fav = !t.fav
                  })
                }
              >
                <Star fill={t.fav ? '#f3ba49' : 'none'} />
              </button>
            </div>
          </div>
          <b lang={t.kind === '笔记' ? 'zh' : 'ja'}>{t.front}</b>
          <p className="prewrap">{t.back}</p>
          <div className="row split wrap">
            <button
              className="link"
              onClick={() => {
                setEdit(t.id)
                setTags(t.tags.join(' '))
              }}
            >
              <Tag />
              {t.tags.length ? t.tags.join(' / ') : '添加标签'}
            </button>
            <div className="row">
              <button className="link" disabled={!!p.cards[t.id]} onClick={() => queue(t)}>
                {p.cards[t.id] ? '已在复习' : '加入复习'}
              </button>
              <button className="icon" aria-label="移除收藏" onClick={() => setRemoving(t.id)}>
                <Trash2 />
              </button>
            </div>
          </div>
          {edit === t.id && (
            <div className="row wrap">
              <input
                maxLength={200}
                value={tags}
                aria-label="标签内容"
                placeholder="多个标签用空格分开"
                onChange={(e) => setTags(e.target.value)}
              />
              <button className="btn secondary" onClick={() => saveTags(t.id)}>
                保存标签
              </button>
            </div>
          )}
          {removing === t.id && (
            <div className="row wrap soft">
              仅移除收藏，复习排期会保留。
              <button className="link" onClick={() => setRemoving('')}>
                取消
              </button>
              <button
                className="link warning"
                onClick={() => {
                  commit((s) => {
                    delete s.items[t.id]
                  })
                  setRemoving('')
                }}
              >
                确认移除
              </button>
            </div>
          )}
        </article>
      ))}
      {show < results.length && (
        <button className="link" onClick={() => setShow(show + 20)}>
          查看更多
        </button>
      )}
    </div>
  )
}
function Notes({ day }: { day?: number }) {
  const { p, save, draft, open } = useApp()
  const d = useLesson(day || p.day)
  const key = 'note:' + d.day
  const value = p.drafts[key] || ''
  return (
    <div className="stack">
      <h3>
        {dayLabel(d.day)} · {d.title}
      </h3>
      <p>
        {d.grammar.name}　{d.grammar.example}
      </p>
      <textarea
        value={value}
        rows={6}
        maxLength={6000}
        placeholder="写下例句、辨析或疑问…"
        onChange={(e) => draft(key, e.target.value)}
      />
      <div className="row split wrap">
        <button
          className="btn primary"
          disabled={!value.trim()}
          onClick={() => {
            save({
              id: key + ':' + Date.now(),
              kind: '笔记',
              day: d.day,
              front: d.title,
              back: value,
              audio: '',
            })
          }}
        >
          保存笔记
        </button>
        <button className="link" onClick={() => open('收藏', '笔记')}>
          查看全部笔记
        </button>
      </div>
      {Object.values(p.items)
        .filter((t) => t.kind === '笔记' && t.day === d.day)
        .reverse()
        .map((t) => (
          <div className="soft prewrap" key={t.id}>
            {t.back}
          </div>
        ))}
    </div>
  )
}
const sounds = [
  ['雨が', '雨', '高低低', '第一拍「あ」后下降。'],
  ['飴が', '糖', '低高高', '平板型，第二拍升高，接が仍高。'],
  ['箸が', '筷子', '高低低', '第一拍「は」后下降，し和が都低。'],
  ['橋が', '桥', '低高低', '第二拍「し」后下降，助词が读低。'],
  ['端が', '边缘', '低高高', '第二拍升高，接が不降。'],
]
function ToneChallenge({ onExit }: { onExit: () => void }) {
  const { p, commit } = useApp()
  const [index, choose] = useState(() => Math.floor(Math.random() * sounds.length))
  const [selection, answer] = useState(-1)
  const [heard, setHeard] = useState(false)
  const [clip, meaning, pattern, why] = sounds[index]
  const options = index < 2 ? [0, 1] : [2, 3, 4]
  const key = 'tone:' + index
  function submit(j: number) {
    if (!heard || selection !== -1) return
    answer(j)
    commit((s) => {
      logEvent(s, key, '听力', j === index, 5, 1)
      if (j === index) fix(s, key)
      else
        mistake(s, {
          id: key,
          day: 1,
          skill: '听力',
          audio: clip,
          prompt: '听这组同音词，高低变化对应哪种意思？',
          answer: meaning,
          why: clip + ' · ' + pattern + '。' + why,
          given: sounds[j][1],
          options: options.map((i) => sounds[i][1]),
        })
    })
  }
  return (
    <div className="stack">
      <div className="row split">
        <h3>听辨调型</h3>
        <button className="link" onClick={onExit}>
          回到跟读
        </button>
      </div>
      <div className="soft">
        <b>听「{index < 2 ? 'あめが' : 'はしが'}」对应的词义</b>
        <p>先找声音从哪一拍开始降低。最后一拍是助词が。此组范读特意凸显东京式高低差。</p>
      </div>
      <button
        className="sound"
        onClick={() => {
          setHeard(true)
          void play(clip, { speed: p.speed })
        }}
      >
        <Volume2 />
        播放挑战
      </button>
      <div className="tone-options row wrap">
        {options.map((j) => (
          <button
            key={j}
            className="btn secondary"
            disabled={!heard || selection >= 0}
            onClick={() => submit(j)}
          >
            {sounds[j][1]}
          </button>
        ))}
      </div>
      {selection >= 0 && (
        <div className={'tone-result feedback ' + (selection === index ? 'ok' : 'warn')} role="status">
          <b>
            {selection === index ? '听对了' : '再听听'} · {clip}（{meaning}）
          </b>
          <p>
            {pattern}。{why}
          </p>
          {options.map((j) => (
            <div className="row" key={j}>
              <AudioButton label={sounds[j][0]} text={sounds[j][0]} />
              <span>
                {sounds[j][1]} · {sounds[j][2]}
              </span>
            </div>
          ))}
          <button
            className="link"
            onClick={() => {
              stop()
              choose((index + 1 + Math.floor(Math.random() * 4)) % sounds.length)
              answer(-1)
              setHeard(false)
            }}
          >
            换一组 <ArrowRight />
          </button>
        </div>
      )}
    </div>
  )
}
function Phonetics() {
  const { p } = useApp()
  const [value, set] = useState(useLesson(p.day).listen[0].jp)
  const [tone, switchMode] = useState(false)
  if (tone)
    return (
      <ToneChallenge
        onExit={() => {
          stop()
          switchMode(false)
        }}
      />
    )
  return (
    <div className="stack">
      <textarea
        aria-label="朗读内容"
        lang="ja"
        value={value}
        maxLength={800}
        onChange={(e) => {
          stop()
          set(e.target.value)
        }}
      />
      <p className="small muted">
        输入课内原句可对照范读。自己写的句子也能录下、回放。跟读默认留在本机。
      </p>
      {value.trim() && <Recorder key={value} standard={value.trim()} />}
      <div className="soft stack short">
        <div className="row split">
          <h3>高低音对照</h3>
          <button
            className="btn secondary"
            onClick={() => {
              stop()
              switchMode(true)
            }}
          >
            听辨调型
          </button>
        </div>
        <p>点词试听。数字表示第几拍后下降，0 型后续的助词也保持高位。</p>
        <div className="row wrap">
          {[
            ['雨が', '雨① · 高低低'],
            ['飴が', '糖⓪ · 低高高'],
            ['箸が', '筷子① · 高低低'],
            ['橋が', '桥② · 低高低'],
            ['端が', '端⓪ · 低高高'],
          ].map(([word, hint]) => (
            <button
              className="chip"
              key={word}
              onClick={() => {
                set(word)
                void play(word, { speed: p.speed })
              }}
            >
              <Volume2 /> {word}　{hint}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
function Backup() {
  const { ready: accountReady, signedIn } = useAccount()
  const [expected, remember] = useState<number>()
  const { p, replace, locked, close } = useApp()
  const [pass, setPass] = useState('')
  const [busy, setBusy] = useState(false)
  const [note, text] = useState('')
  const [candidate, setCandidate] = useState<Profile | null>(null)
  async function take() {
    setBusy(true)
    text('')
    try {
      const content = await backup(p, pass)
      download('日和完整存档-' + dateKey() + '.json', content)
      text('已导出完整存档。' + (pass ? '恢复时请使用相同口令。' : '文件含个人学习记录，请妥善保管。'))
    } catch (e) {
      text((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  async function read(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file || busy) return
    setBusy(true)
    setCandidate(null)
    remember(locked ? undefined : p.revision)
    text('')
    try {
      if (file.size > 60000000) throw Error('存档文件过大。当前数据未变。')
      const next = await restore(await file.text(), pass)
      setCandidate(next)
    } catch (e) {
      text((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  async function accept() {
    if (busy || !candidate) return
    setBusy(true)
    try {
      if (await importLocal(() => replace(candidate, expected))) {
        close()
        location.hash = 'map/' + candidate.day
        notify(signedIn ? '已恢复本机进度。自动同步已暂停。' : '已恢复进度与设置。')
      } else text('本机进度已变化或无法写入，请重新选择备份并核对可用空间。')
    } catch {
      text('未能完成同步检查，请核对当前进度后重试。')
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="stack">
      <div className="soft">
        <div className="row split wrap">
          <b>
            {p.name} · {dayLabel(p.day)}
          </b>
          <span>{completed(p).length} 天通关</span>
        </div>
        <p>
          {Object.keys(p.kanaLog).length} 个假名记录 · {Object.keys(p.items).length} 条收藏 ·{' '}
          {Object.keys(p.mistakes).length} 道错题 · {Object.keys(p.cards).length} 张复习卡
        </p>
      </div>
      <CloudPanel />
      <p>
        本机进度保存在当前浏览器。换浏览器、清理站点数据或换设备前请导出完整
        JSON。包含草稿、错题、复习排期、AI 配置和文本会话，不包含临时录音。
      </p>
      <label className="stack short">
        <b>备份口令{p.vault ? '（含密钥，导出必填）' : '（可选）'}</b>
        <input
          type="password"
          value={pass}
          onChange={(e) => setPass(e.target.value)}
          maxLength={256}
          autoComplete="new-password"
          placeholder="加密备份至少 8 位，导入前也在此填写"
        />
      </label>
      <p className="small muted">设置口令后，完整存档会被加密。口令不会随文件保存，遗忘后无法找回。</p>
      <div className="row wrap">
        <button className="btn primary" disabled={busy || locked} onClick={() => void take()}>
          <ArrowDownToLine />
          导出完整 JSON
        </button>
        <label className="btn secondary file">
          <ArrowUpFromLine />
          导入 JSON
          <input
            type="file"
            aria-label="导入 JSON"
            disabled={busy}
            accept=".json,application/json"
            onChange={(e) => void read(e)}
          />
        </label>
      </div>
      {(busy || note) && (
        <div className="soft" role="status">
          {busy ? '处理中…' : note}
        </div>
      )}
      {candidate && (
        <section className="feedback warn stack">
          <b>已验证，确认用这份存档替换本机进度？</b>
          <p>
            {candidate.name} · {dayLabel(candidate.day)} · {Object.keys(candidate.cards).length} 张卡片 ·{' '}
            {candidate.vault ? '含加密密钥' : '无密钥'}
          </p>
          <p>当前进度将被覆盖。如需保留，请先导出当前存档。</p>
          {signedIn && (
            <p>恢复前会暂停这台设备的自动同步。下次同步时请核对两份进度，云端不会自动被替换。</p>
          )}
          <div className="row wrap">
            <button className="btn secondary" onClick={() => setCandidate(null)}>
              取消
            </button>
            <button
              className="btn primary"
              disabled={busy || !accountReady}
              onClick={() => void accept()}
            >
              确认恢复
            </button>
          </div>
        </section>
      )}
    </div>
  )
}
export function ToolPanel({ popup }: { popup: Popup }) {
  const { close, p } = useApp()
  const { panel, query, source, day } = popup
  useEffect(() => () => stop(), [panel])
  const title = menu.find((t) => t[0] === panel)?.[1] || '学习工具箱'
  const views: Record<Panel, React.ReactNode> = {
    工具: <Menu popup={popup} />,
    词典: <Dictionary query={query} source={source} day={day} />,
    语法: <Handbook query={query} />,
    发音: <Phonetics />,
    收藏: <Collection query={query} />,
    笔记: <Notes day={day} />,
    错题: <ErrorBook query={query} />,
    成长: <Growth />,
    设置: <Connection showModel={query === '模型'} />,
    存档: <Backup />,
    离线: <Downloads day={day || p.day} />,
    伴学: <Tutor query={query} source={source} day={day} />,
    见闻: <Passport initial={panel} />,
    成就: <Passport initial={panel} />,
  }
  return (
    <Modal onClose={close} title={title} wide={['工具', '语法', '成长', '成就', '伴学'].includes(panel)}>
      <Loading>{views[panel]}</Loading>
    </Modal>
  )
}
