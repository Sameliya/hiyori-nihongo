import { useEffect, useMemo, useState } from 'react'
import {
  Award,
  BookA,
  BookMarked,
  CircleUserRound,
  Clock3,
  Flame,
  History,
  LayoutGrid,
  Map as MapIcon,
  Menu,
  Search,
  Settings2,
  Stamp,
  NotebookText,
  X,
} from 'lucide-react'
import { useApp } from '../lib/app'
import { dateKey, streak } from '../lib/profile'
import { useTodayCount } from '../today/useToday'
import { SoundToggle } from '../sound/Controls'
import { SunLogo } from './Emblem'
const nav = [
  ['journal', '手帐', NotebookText],
  ['map', '路线', MapIcon],
] as const
// The map can move with replaceState, before the shell re-renders.
function selectedStation(source: number) {
  const day = Number(location.hash.match(/^#\/?(?:map|postmap|adventure\/list)\/(\d{1,3})(?:\/|$)/)?.[1])
  return day >= 1 && day <= 100 ? day : source
}
// The journal and the review page already show the same task count in full.
// Only subscribe to the queue clock where the navigation actually needs it.
function ReviewButton({ current }: { current: boolean }) {
  const { go } = useApp()
  const count = useTodayCount()
  return (
    <button
      aria-current={current ? 'page' : undefined}
      aria-description={count > 0 ? '今日还剩 ' + count + ' 项' : undefined}
      onClick={() => go('today')}
    >
      <History />
      <span>复习</span>
      {count > 0 && (
        <span className="review-count" aria-hidden="true">
          {count}
        </span>
      )}
    </button>
  )
}

export function SiteHeader({
  page,
  reward,
  source,
  xp,
  focused,
}: {
  focused: boolean
  page: string
  reward: string
  source: number
  xp: number
}) {
  const { p, go, open, assessment } = useApp()
  const [expanded, setExpanded] = useState(false)
  useEffect(() => {
    setExpanded(false)
    function key(e: KeyboardEvent) {
      if (e.key === 'Escape') setExpanded(false)
    }
    function away(e: PointerEvent) {
      if (!(e.target instanceof Element) || !e.target.closest('.profile-pop,.menu-icon'))
        setExpanded(false)
    }
    window.addEventListener('keydown', key)
    window.addEventListener('pointerdown', away)
    return () => {
      window.removeEventListener('keydown', key)
      window.removeEventListener('pointerdown', away)
    }
  }, [page])
  const now = Date.now()
  const today = dateKey(now)
  const active = [
    'map',
    'postmap',
    'lesson',
    'letters',
    'adventure',
    'keepsakes',
    'photos',
    'finale',
    'check',
  ].includes(page)
    ? 'map'
    : [
          'review',
          'recall',
          'office',
          'duty',
          'press',
          'advanced',
          'typecase',
          'today',
          'transfer',
          'knowledge',
        ].includes(page)
      ? 'review'
      : page === 'starter'
        ? 'journal'
        : page
  const { chain } = useMemo(() => streak(p, now), [p.log, p.keepAlive, today])
  if (focused)
    return (
      <header className="site-header focused-header" data-page={page}>
        <div className="topbar">
          <div className="brand">
            <SunLogo />
            <strong>日和日语</strong>
          </div>
          <span>{page === 'check' ? '小测' : '交卷后可查词'}</span>
        </div>
      </header>
    )
  return (
    <header className="site-header" data-page={page}>
      <div className="topbar">
        <button className="brand" onClick={() => go('journal')} title="回到手帐">
          <SunLogo />
          {reward ? (
            <span className="reward" role="status">
              {reward.split(' · ').map((t) => (
                <span key={t}>{t}</span>
              ))}
            </span>
          ) : (
            <strong>
              日和日语<small className="series-title">沿途来信</small>
            </strong>
          )}
          <span className="visually-hidden">首页</span>
        </button>
        <nav className="main-nav" aria-label="学习分区">
          {nav.map(([path, label, Icon]) => (
            <button
              key={path}
              aria-current={active === path ? 'page' : undefined}
              onClick={() => go(path === 'map' ? 'postmap/' + selectedStation(source) : path)}
            >
              <Icon />
              <span>{label}</span>
            </button>
          ))}
          {page === 'journal' || page === 'today' ? (
            <button aria-current={active === 'review' ? 'page' : undefined} onClick={() => go('today')}>
              <History />
              <span>复习</span>
            </button>
          ) : (
            <ReviewButton current={active === 'review'} />
          )}
          <button
            className="tool-nav"
            aria-current={
              active !== 'review' && !nav.some(([target]) => target === active) ? 'page' : undefined
            }
            aria-haspopup="dialog"
            onClick={() => open('工具')}
          >
            <LayoutGrid />
            <span>更多</span>
          </button>
        </nav>
        <div className="header-actions">
          <SoundToggle />
          {assessment ? (
            <button
              className="icon search"
              aria-label={'回到' + assessment.name + '，交卷后可查词'}
              title={assessment.name + '，交卷后可查词'}
              onClick={() => go(assessment.route)}
            >
              <Clock3 />
            </button>
          ) : (
            <button
              className="icon search"
              aria-label="查词"
              title="查词（/）"
              onClick={() => open('词典')}
            >
              <Search />
              <kbd aria-hidden="true">/</kbd>
            </button>
          )}
          <button
            title="学习记录"
            className="counter streak"
            aria-label={'学习记录，连续学习 ' + chain + ' 天'}
            onClick={() => open('成长')}
          >
            <Flame />
            {chain > 0 ? (
              <>
                {chain}
                <small>天</small>
              </>
            ) : (
              <small>学习记录</small>
            )}
          </button>
          <button className="counter xp" onClick={() => open('成就')} title="经验与成就">
            <Award />
            {xp > 0 ? (
              <>
                {xp} <small>经验</small>
              </>
            ) : (
              <small>御朱印</small>
            )}
          </button>
          <button
            className="icon settings-icon"
            aria-label="设置"
            title="设置与 AI"
            onClick={() => open('设置')}
          >
            <Settings2 />
          </button>
          <button
            className="icon menu-icon"
            aria-label="个人菜单"
            aria-expanded={expanded}
            aria-controls={expanded ? 'profile-choices' : undefined}
            onClick={() => setExpanded(!expanded)}
          >
            {expanded ? <X /> : <Menu />}
          </button>
        </div>
        {expanded && (
          <div id="profile-choices" className="profile-pop paper" onClick={() => setExpanded(false)}>
            <button onClick={() => open('成长')}>
              <CircleUserRound />
              学习记录
            </button>
            <button onClick={() => go('keepsakes/' + selectedStation(source))}>
              <Stamp />
              旅途纪念
            </button>
            <button onClick={() => open('收藏')}>
              <BookMarked />
              生词本与摘抄
            </button>
            <button onClick={() => open('语法')}>
              <BookA />
              语法手册
            </button>
            <button onClick={() => open('设置')}>
              <Settings2 />
              设置与 AI
            </button>
            <button onClick={() => open('存档')}>
              <History />
              备份与恢复
            </button>
          </div>
        )}
      </div>
    </header>
  )
}
