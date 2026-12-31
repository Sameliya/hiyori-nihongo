import { useState } from 'react'
import { ChevronDown, Download, Trash2 } from 'lucide-react'
import { useApp } from '../lib/app'
import type { Profile } from '../lib/profile'
import { api, useServices } from '../services/api'
import { resendLimit } from './records'
import { download } from '../lib/storage'
import { exportReport, expiresAt, since, type Group, type Pilot } from './metrics'
import {
  currentReport,
  join,
  leave,
  retry,
  useClock,
  useParticipation,
  usePilotObserver,
  usePilotDelivery,
} from './journal'
export { TransferLink, TransferPage } from './NewNotes'
export { recordPilotTransfer, usePilotTransferEligible } from './journal'
import './pilot.css'

export function usePilot(p: Profile, route: string) {
  const services = useServices()
  usePilotObserver(p, route)
  usePilotDelivery(services.pilot, api)
}

function Summary({ pilot, service }: { pilot: Pilot; service: boolean }) {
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
        {age >= 30 ? '30 天记录期已结束。' : '加入当天为第 0 天，今天是第 ' + age + ' 天。'}共{' '}
        {report.days.filter((d) => d.active).length} 天有操作。
      </p>
      {pilot.upload ? (
        <section className="pilot-mode">
          <strong>自动回传</strong>
          <p role="status">
            {now >= expiresAt(pilot, 7)
              ? '补传期已结束。'
              : !service
                ? '暂时无法连接内测服务。'
                : pilot.upload.failures >= resendLimit
                  ? '已暂停回传，未送达的记录存在本机。'
                  : pilot.upload.failures
                    ? '暂未送达，稍后会自动补传。'
                    : pilot.upload.ack === 0
                      ? '等待联网登记。'
                      : pilot.version === pilot.upload.ack
                        ? '当前记录已回传。'
                        : '已登记，最新操作等待回传。'}
          </p>
          {service && pilot.upload.failures > 0 && now < expiresAt(pilot, 7) && (
            <button type="button" className="link" onClick={() => void retry()}>
              重试回传
            </button>
          )}
        </section>
      ) : (
        <p>仅在本机记录。以后即使能连接内测服务，也不会自动改为回传。</p>
      )}
      <dl className="pilot-numbers">
        <div>
          <dt>首站进度（加入当天）</dt>
          <dd>
            {!first.fresh
              ? '加入前已开始'
              : first.independent
                ? '独立完成'
                : first.finished
                  ? '已完成'
                  : first.step
                    ? '第 ' + first.step + '/4 步'
                    : '未开始'}
          </dd>
        </div>
        {[1, 7, 14].map((n) => (
          <div key={n}>
            <dt>第 {n} 天回访</dt>
            <dd>
              {age < n
                ? '未到期'
                : age === n
                  ? '统计中'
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
              ? '已答 ' + answered.length + '/' + report.available.length
              : '暂无可答题目'}
          </dd>
        </div>
        <div>
          <dt>无提示首答</dt>
          <dd>
            {clean.length
              ? '答对 ' + clean.filter((a) => a.correct).length + '/' + clean.length
              : '暂无记录'}
          </dd>
        </div>
      </dl>
      <p>
        回访按加入时所在时区的自然日统计，只打开页面不算。每站委托完成满 168
        小时后，可答该站的七日新题。加入前已开始的站不纳入内测。
      </p>
    </>
  )
}

export function PilotSettings() {
  const { committed } = useApp()
  const service = useServices().pilot
  const { pilot, failed, pending } = useParticipation()
  const [level, choose] = useState<Group>('other')
  const [message, tell] = useState('')
  const [ending, end] = useState(false)
  const [busy, setBusy] = useState(false)
  async function update(mode: 'exit' | 'manual' | 'auto') {
    if (busy || (mode === 'auto' && (!service || pending))) return
    setBusy(true)
    try {
      const ok =
        mode === 'exit' ? await leave(pilot?.sample) : await join(committed, level, mode === 'auto')
      tell(
        ok
          ? mode === 'exit'
            ? '本机内测记录已清除，学习进度已保留。'
            : mode === 'auto'
              ? '已选择自动回传。'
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
    tell('文件已下载，分享由你决定。请避免重复提交。')
  }
  return (
    <details className="pilot-settings">
      <summary>
        内测记录{' '}
        <span>
          {failed
            ? '无法读取'
            : pilot?.upload
              ? '自动回传'
              : pilot
                ? '仅本机'
                : pending
                  ? '等待删除'
                  : '未加入'}
        </span>
        <ChevronDown />
      </summary>
      <div className="pilot-copy">
        {pending && (
          <section className="pilot-mode">
            <strong>等待服务器确认删除</strong>
            <p role="status">
              已停止回传，只留一张删除回执。
              {pending.failures >= resendLimit
                ? '自动重试已暂停，请联网后点下方按钮。'
                : '请联网后再打开这里，完成删除后回执会消失。'}
              如清除浏览器数据，已送达的记录须等服务器到期清理。
            </p>
            {service && (
              <button className="link" type="button" onClick={() => void retry()}>
                重试删除
              </button>
            )}
          </section>
        )}
        <p>内测自愿参加，最长 30 天。不参加也能体验全部关卡和七日新题。</p>
        <p>
          记下学习起点、每天到过的页面、最后停留处、有无操作、首站进度和七日新题的首答结果。用随机编号去重。
        </p>
        <p>不记姓名、设备标识、输入文字或录音。内测记录不随学习进度备份。</p>
        {failed ? (
          <p role="status">无法读取本机内测记录。请检查浏览器存储权限，或清除本机记录。</p>
        ) : pilot ? (
          <Summary pilot={pilot} service={service} />
        ) : (
          <>
            <label>
              学习起点
              <select value={level} onChange={(e) => choose(e.currentTarget.value as Group)}>
                <option value="other">其他或暂不填写</option>
                <option value="beginner">刚开始学日语</option>
                <option value="advanced">N3 或 N2，准备 N1</option>
              </select>
            </label>
            <section className="pilot-mode">
              <strong>仅在本机记录</strong>
              <p>不会自动发送。可以自行导出一份不含日期和时区的文件。</p>
              <button
                type="button"
                className="btn secondary"
                disabled={busy}
                onClick={() => void update('manual')}
              >
                同意并开始本机记录
              </button>
            </section>
          </>
        )}
        {(!pilot || pilot.upload) && !failed && !pending && (service || pilot?.upload) && (
          <section className="pilot-mode">
            <strong>{pilot ? '回传范围' : '自动回传'}</strong>
            <p>
              把上述记录及前两章委托每一步的停留秒数、重听、看稿、提示、尝试次数，分批送到本站内测服务。只传相对时间，不传姓名和作答内容。
            </p>
            <p>
              用于统计回访和卡住的步骤。断网时在本机暂存，记录期后最多补传 7 天。记录期结束 15
              天后到期清理，可提前退出并请求删除。
            </p>
            {!pilot && (
              <button
                type="button"
                className="btn secondary"
                disabled={busy}
                onClick={() => void update('auto')}
              >
                加入并自动回传
              </button>
            )}
          </section>
        )}
        {(pilot || failed) &&
          (ending ? (
            <>
              <p>退出会清除本机内测记录，保留学习进度和七日新题的首答。已导出的文件仍由你管理。</p>
              {pilot?.upload && (
                <p>
                  尚未发送的记录会丢弃。将同时请求删除已回传的记录。若当前离线，本机会暂存只能用于删除的回执，联网后重试。
                </p>
              )}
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
                  onClick={() => void update('exit')}
                >
                  确认退出并清除内测记录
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
                退出并清除内测记录
              </button>
            </>
          ))}
        {message && <p role="status">{message}</p>}
      </div>
    </details>
  )
}
