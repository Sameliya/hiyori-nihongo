import { useEffect, useState } from 'react'
import {
  Award,
  BookA,
  BookMarked,
  CircleUserRound,
  Flame,
  History,
  LayoutGrid,
  Map as MapIcon,
  Menu,
  Search,
  Settings2,
  Trophy,
  X,
} from 'lucide-react'
import { useApp } from '../lib/app'
import { currentXp, streak, due } from '../lib/profile'
import { SunLogo } from './Emblem'
function Hiragana() {
  return (
    <b className="nav-kana" lang="ja" aria-hidden="true">
      あ
    </b>
  )
}
const nav = [
  ['map', '地图', MapIcon],
  ['kana', '五十音', Hiragana],
  ['review', '复习', History],
  ['exam', '模考', Trophy],
] as const
export function SiteHeader({ page, reward }: { page: string; reward: string }) {
  const { p, go, open } = useApp()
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
  const count = due(p).length
  const active = page === 'lesson' ? 'map' : page === 'result' ? 'exam' : page
  const { chain } = streak(p)
  return (
    <header className="site-header">
      <div className="topbar">
        <button className="brand" onClick={() => go('map')} aria-label="日和日语首页">
          <SunLogo />
          {reward ? (
            <span className="reward" role="status">
              {reward.split(' · ').map((t) => (
                <span key={t}>{t}</span>
              ))}
            </span>
          ) : (
            <strong>日和日语</strong>
          )}
        </button>
        <nav className="main-nav" aria-label="学习分区">
          {nav.map(([path, label, Icon]) => (
            <button
              key={path}
              aria-current={active === path ? 'page' : undefined}
              onClick={() => go(path)}
            >
              <Icon />
              <span>{label}</span>
              {path === 'review' && count > 0 && <i />}
            </button>
          ))}
          <button
            className="tool-nav"
            aria-current={['practice', 'sound-laws', 'contrast'].includes(page) ? 'page' : undefined}
            onClick={() => open('工具')}
          >
            <LayoutGrid />
            <span>工具</span>
          </button>
        </nav>
        <div className="header-actions">
          <button
            className="icon search"
            aria-label="查词"
            title="查词 ( / )"
            onClick={() => open('词典')}
          >
            <Search />
            <kbd aria-hidden="true">/</kbd>
          </button>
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
            {currentXp(p) > 0 ? (
              <>
                {currentXp(p)} <small>经验</small>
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
