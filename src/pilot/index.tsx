import { useState } from 'react'
import { ChevronDown, Download, Trash2 } from 'lucide-react'
import { useApp } from '../lib/app'
import { download } from '../lib/storage'
import { exportReport, since, type Group, type Pilot } from './metrics'
import { currentReport, join, leave, useClock, useParticipation } from './journal'
export { TransferLink, TransferPage } from './NewNotes'
export { usePilot, recordPilotTransfer, usePilotTransferEligible } from './journal'
import './pilot.css'

function Summary({ pilot }: { pilot: Pilot }) {
  const now = useClock()
  const age = since(pilot, now)
  if (age < 0 || pilot.days.some((v) => v.day > age))
    return <p role="status">请先核对本机日期，记录仍会保留。</p>
  let report
  try {
    report = exportReport(pilot, now)
  } catch {
    return <p role="status">现有记录与本机时间不一致。请核对日期，学习进度不受影响。</p>
  }
  const answered = Object.values(report.responses)
  const clean = answered.filter((a) => !a.assisted)
  const first = report.first
  return (
    <>
      <p>
        {age >= 30 ? '30 天记录已结束。' : '加入当天算第 0 天，今天是第 ' + age + ' 天。'}已操作{' '}
        {report.days.filter((d) => d.active).length} 天。
      </p>
      <dl className="pilot-numbers">
        <div>
          <dt>首日第一站</dt>
          <dd>
            {!first.fresh
              ? '加入前已玩过'
              : first.independent
                ? '独立完成'
                : first.finished
                  ? '已完成'
                  : first.step
                    ? '到第 ' + first.step + ' 步'
                    : '未开始'}
          </dd>
        </div>
        {[1, 7, 14].map((n) => (
          <div key={n}>
            <dt>第 {n} 天回访</dt>
            <dd>
              {age < n
                ? '还没到'
                : age === n
                  ? '今天尚未结束'
                  : report.days.some((d) => d.day === n && d.active)
                    ? '有操作'
                    : '没有操作'}
            </dd>
          </div>
        ))}
        <div>
          <dt>七日新题</dt>
          <dd>
            {report.available.length
              ? '已答 ' + answered.length + ' / ' + report.available.length
              : '暂无符合条件的题'}
          </dd>
        </div>
        <div>
          <dt>无提示首答</dt>
          <dd>
            {clean.length
              ? '答对 ' + clean.filter((a) => a.correct).length + ' / ' + clean.length
              : '暂无记录'}
          </dd>
        </div>
      </dl>
      <p>
        回访按加入时区的自然日统计，只打开页面不算。七日新题从走完对应站算足 168
        小时，加入前已开始的站不纳入内测。
      </p>
    </>
  )
}

export function PilotSettings() {
  const { committed } = useApp()
  const { pilot, failed } = useParticipation()
  const [level, choose] = useState<Group>('other')
  const [message, tell] = useState('')
  const [ending, end] = useState(false)
  const [busy, setBusy] = useState(false)
  async function update(remove: boolean) {
    if (busy) return
    setBusy(true)
    try {
      const ok = remove ? await leave(pilot?.sample) : await join(committed, level)
      tell(
        ok
          ? remove
            ? '内测记录已清除，学习进度已保留。'
            : '已开始在本机记录。'
          : '无法保存更改，请检查本机存储。',
      )
      end(false)
    } finally {
      setBusy(false)
    }
  }
  function save() {
    const report = currentReport()
    if (!report || report.sample !== pilot?.sample) return tell('暂时无法导出，请核对本机日期和存储。')
    download('hiyori-pilot-' + report.sample.slice(0, 8) + '.json', JSON.stringify(report, null, 2))
    tell('文件只下载到本机。是否分享，由你决定。')
  }
  return (
    <details className="pilot-settings">
      <summary>
        内测记录 <span>{failed ? '不可读' : pilot ? '已加入' : '未加入'}</span>
        <ChevronDown />
      </summary>
      <div className="pilot-copy">
        <p>自愿参加，最长 30 天。不参加也能玩全部关卡和七日新题。</p>
        <p>
          仅在本机记下学习起点、每天到过的页面、最后停留处、有无操作、首站进度和七日新题首答结果。每次加入生成一个随机编号，重复导出只算一份。
        </p>
        <p>
          不记姓名、设备信息、输入文字或录音。记录不随存档备份，不会自动上传。导出时隐去具体日期、时间和时区。
        </p>
        {failed ? (
          <p role="status">无法读取这台设备的内测记录。请检查浏览器存储权限，或清除这份记录。</p>
        ) : pilot ? (
          <Summary pilot={pilot} />
        ) : (
          <>
            <label>
              目前的学习起点
              <select value={level} onChange={(e) => choose(e.currentTarget.value as Group)}>
                <option value="other">其他或暂不填写</option>
                <option value="beginner">刚开始学日语</option>
                <option value="advanced">N3 或 N2，准备 N1</option>
              </select>
            </label>
            <button
              type="button"
              className="btn secondary"
              disabled={busy}
              onClick={() => void update(false)}
            >
              同意并开始本机记录
            </button>
          </>
        )}
        {(pilot || failed) &&
          (ending ? (
            <>
              <p>退出会清除本机内测记录，保留学习进度和七日新题的首答。已导出的文件仍会留在下载位置。</p>
              <div className="row wrap">
                <button
                  type="button"
                  className="btn secondary"
                  disabled={busy}
                  onClick={() => end(false)}
                >
                  取消
                </button>
                <button
                  type="button"
                  className="btn primary"
                  disabled={busy}
                  onClick={() => void update(true)}
                >
                  确认退出并清除
                </button>
              </div>
            </>
          ) : (
            <>
              {pilot && (
                <button type="button" className="btn secondary" onClick={save}>
                  <Download />
                  导出内测记录
                </button>
              )}
              <button
                type="button"
                className="link"
                onClick={() => {
                  end(true)
                  tell('')
                }}
              >
                <Trash2 />
                退出并清除记录
              </button>
            </>
          ))}
        {message && <p role="status">{message}</p>}
      </div>
    </details>
  )
}
