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
  NotebookText,
  X,
} from 'lucide-react'
import { useApp } from '../lib/app'
import { dateKey, streak } from '../lib/profile'
import { scheduledCard } from '../knowledge/schedule'
import { SoundToggle } from '../sound/Controls'
import { SunLogo } from './Emblem'
const nav = [
  ['journal', '手帐', NotebookText],
  ['map', '地图', MapIcon],
  ['review', '复习', History],
] as const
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
  const hasDue = Object.values(p.cards).some((c) => Date.parse(scheduledCard(p, c).memory.due) <= now)
  const active = ['postmap', 'lesson', 'letters', 'adventure', 'keepsakes', 'photos', 'finale'].includes(
    page,
  )
    ? 'map'
    : ['recall', 'office', 'duty', 'press', 'advanced', 'typecase', 'today', 'transfer'].includes(page)
      ? 'review'
      : ['result', 'trial', 'readiness', 'revisit'].includes(page)
        ? 'exam'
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
          <span>作答中 · 交卷后可查词</span>
        </div>
      </header>
    )
  return (
    <header className="site-header" data-page={page}>
      <div className="topbar">
        <button className="brand" onClick={() => go('journal')} title="回到手帐首页">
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
              onClick={() => {
                const selected = page === 'map' ? Number(location.hash.split('/')[1]) : source
                go(
                  path === 'map'
                    ? 'postmap/' + (selected >= 1 && selected <= 100 ? selected : source)
                    : path,
                )
              }}
            >
              <Icon />
              <span>{label}</span>
              {path === 'review' && hasDue && <i />}
            </button>
          ))}
          <button
            className="tool-nav"
            aria-current={!nav.some(([target]) => target === active) ? 'page' : undefined}
            onClick={() => open('工具')}
          >
            <LayoutGrid />
            <span>工具</span>
          </button>
        </nav>
        <div className="header-actions">
          <SoundToggle />
          {assessment ? (
            <button
              className="icon search"
              aria-label={'回到' + assessment.name + '，交卷后可查词'}
              title={assessment.name + ' · 交卷后可查词'}
              onClick={() => go(assessment.route)}
            >
              <Clock3 />
            </button>
          ) : (
            <button
              className="icon search"
              aria-label="查词"
              title="查词 ( / )"
              onClick={() => open('词典')}
            >
              <Search />
              <kbd aria-hidden="true">/</kbd>
            </button>
          )}
          <button
            title="成长报告"
            className="counter streak"
            aria-label={'成长报告，连续学习 ' + chain + ' 天'}
            onClick={() => open('成长')}
          >
            <Flame />
            {chain > 0 ? (
              <>
                {chain}
                <small>天</small>
              </>
            ) : (
              <small>成长</small>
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
          <button className="icon menu-icon" aria-label="个人菜单" onClick={() => setExpanded(!expanded)}>
            {expanded ? <X /> : <Menu />}
          </button>
        </div>
        {expanded && (
          <div className="profile-pop paper" onClick={() => setExpanded(false)}>
            <button onClick={() => open('成长')}>
              <CircleUserRound />
              {p.name} · 成长报告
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
