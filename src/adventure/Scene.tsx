import { Umbrella, UserRound } from 'lucide-react'
import { cx } from '../lib/app'
import { type Course } from '../lib/course'
import { canResubmit, selectedParts, type Session, type Task } from './session'
import { useResubmit } from '../encounter/resubmit'
import { orderTicket, umbrellaScene } from './scenes'
import { KitchenHandoff, TicketHandoff, UmbrellaHandoff } from './HandoffBoard'
import { Theater } from './Theater'

export type SceneProps = {
  course: Course
  session: Session
  task: Task
  disabled: boolean
  submit: (value: string, repeat?: boolean) => void
  edit: (field: number, value: string) => void
}

function OrderSlip({ session }: { session: Session }) {
  const ticket = orderTicket(session.seed)
  return (
    <div className="order-slip">
      <small>客人的点单纸</small>
      <p lang="ja">{ticket.text}</p>
      {session.history.length === 1 && (
        <p>
          师傅复述　<span lang="ja">{ticket.call}</span>
        </p>
      )}
    </div>
  )
}

function FillSlip({ disabled, submit, session, task, edit, course }: SceneProps) {
  const parts = selectedParts(task, session)
  const food = course.day === 7
  const result = parts.join(task.join ?? '')
  return (
    <div className="fill-slip">
      <p className="filled-line" lang={course.day === 91 ? 'zh-CN' : 'ja'} aria-live="polite">
        {parts.map((t) => t || '＿＿').join(task.join ?? '')}
      </p>
      {task.fields!.map(({ label, options }, i) => (
        <div className="pick-part" role="group" aria-label={label} key={label}>
          <small>{label}</small>
          {options.map((value) => (
            <button
              className="decision"
              aria-pressed={parts[i] === value}
              key={value}
              lang={course.day === 91 ? 'zh-CN' : 'ja'}
              disabled={disabled}
              onClick={() => edit(i, parts[i] === value ? '' : value)}
            >
              {value}
            </button>
          ))}
        </div>
      ))}
      <button
        className="btn primary"
        disabled={
          disabled ||
          !parts.every(Boolean) ||
          (!canResubmit(course.day, session) && result === session.current.last)
        }
        onClick={() => submit(result)}
      >
        {course.day === 1 ? '替林报身份' : food ? '向老板点餐' : '提交订票单'}
      </button>
    </div>
  )
}

export function Scene(props: SceneProps) {
  const gate = useResubmit(props.course.day, props.session)
  return (
    <>
      <LiveScene
        {...props}
        submit={(value) => gate.submit(value, (repeat) => props.submit(value, repeat))}
      />
      {gate.dialog}
    </>
  )
}
function LiveScene(props: SceneProps) {
  const { course, session, task } = props
  const step = session.history.length
  const { owner, carrier, speaker } = umbrellaScene(session)
  const rain = course.day === 2
  if (task.seats) return <TicketHandoff {...props} />
  if (rain && step === 0) return <UmbrellaHandoff {...props} />
  if (course.day === 7 && (step === 0 || step === 2))
    return (
      <>
        {step === 2 && <OrderSlip session={session} />}
        <KitchenHandoff {...props} />
      </>
    )
  if (step === 3 && task.fields) return <FillSlip {...props} />
  if (course.day === 91)
    return (
      <Theater source={course.japanese} session={session}>
        {(marks) => <Decisions {...props} marks={marks} />}
      </Theater>
    )
  return (
    <>
      {course.day === 7 && step === 1 && <OrderSlip session={session} />}
      {rain && step >= 2 && (
        <div className="two-guests">
          {['林', '店员'].map((person) => (
            <div key={person} className={cx('guest', person === speaker && 'talking')}>
              <b>
                <UserRound size={18} />
                {person}
                {person === speaker ? '说' : ''}
              </b>
              <span>
                {person === carrier ? (
                  <>
                    <Umbrella size={18} />
                    {owner}
                  </>
                ) : (
                  '空手'
                )}
              </span>
              {person === speaker && <span lang="ja">＿＿です。</span>}
            </div>
          ))}
        </div>
      )}
      <Decisions {...props} />
    </>
  )
}

function Decisions({
  course,
  session,
  task,
  disabled,
  submit,
  marks,
}: SceneProps & { marks?: ReadonlySet<string> }) {
  const step = session.history.length
  const rain = course.day === 2
  return (
    <div
      className={cx(
        'decisions',
        rain && step !== 1 && 'short-options',
        course.day === 1 && 'seat-options',
        course.day === 91 && step === 2 && 'quotations',
      )}
      role="group"
      aria-label="选择行动"
    >
      {task.choices.map((value) => (
        <button
          key={value}
          lang={/[ぁ-ヺ]/.test(value) || value === '最前列' || value === '最後列' ? 'ja' : undefined}
          className={cx('decision', session.current.last === value && 'tried')}
          disabled={
            disabled ||
            (course.day <= 11 && session.current.last === value && !canResubmit(course.day, session))
          }
          onClick={() => submit(value)}
        >
          {marks?.has(value) && (
            <small lang="zh-CN" className="theater-marked">
              我的划线
            </small>
          )}
          {rain && task.branch ? (value === '林' ? '林自己拿' : '请店员代拿') : value}
        </button>
      ))}
    </div>
  )
}
