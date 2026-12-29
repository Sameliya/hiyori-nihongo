import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowRight, CheckCheck, PencilLine, ScanText, X } from 'lucide-react'
import { useApp } from '../lib/app'
import { type Course, dayLabel, type Word } from '../lib/course'
import type { Output } from '../lib/correction'
import { api, useAccount, useServices } from './api'
import {
  parseFeedback,
  parseWriting,
  redactWriting,
  writingIssue,
  type WritingFeedback,
  type WritingKind,
} from './coach-contract.mjs'
import './coach.css'

type Target = {
  d: Course
  text: string
  required?: Word
  locate: (fragment?: string) => void
}
type ReviewProps = Target & { type: WritingKind; close: () => void }
type Phase =
  | { kind: 'review' }
  | { kind: 'pending' }
  | { kind: 'notice'; message: string }
  | { kind: 'ready'; feedback: WritingFeedback }

function Feedback({ result, locate }: { result: WritingFeedback; locate: Target['locate'] }) {
  return (
    <>
      <p>{result.summary}</p>
      {result.edits.map(({ area, from, to, why }) => (
        <div className="coach-edit" key={from}>
          <div className="row split">
            <b>{area}</b>
            <button type="button" className="link" onClick={() => locate(from)}>
              <ScanText aria-hidden="true" /> 定位原文
            </button>
          </div>
          <div className="coach-diff">
            <span>
              <small>原文</small>
              <span lang="ja">{from}</span>
            </span>
            <span>
              <small>建议</small>
              {to ? <strong lang="ja">{to}</strong> : '删去这处'}
            </span>
          </div>
          <p>{why}</p>
        </div>
      ))}
      <p className="coach-rehearse">
        <b>换个场景</b>
        {result.practice}
      </p>
      <small>AI 建议仅供参考。改写或自评由你决定，原稿和分数都没变。</small>
    </>
  )
}

function Review({ d, type, text, required, close, locate }: ReviewProps) {
  const [phase, show] = useState<Phase>({ kind: 'review' })
  const heading = useRef<HTMLHeadingElement>(null)
  const running = useRef<AbortController | null>(null)
  const preview = redactWriting(text).trim()
  const issue = writingIssue(type, text) || writingIssue(type, preview)
  const pending = phase.kind === 'pending'
  const ready = phase.kind === 'ready'
  useEffect(
    () => () => {
      const controller = running.current
      running.current = null
      controller?.abort()
    },
    [],
  )
  useEffect(() => {
    if (pending) return
    const frame = requestAnimationFrame(() => {
      heading.current?.focus({ preventScroll: true })
      heading.current?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
    })
    return () => cancelAnimationFrame(frame)
  }, [phase])
  function cancel() {
    const request = running.current
    running.current = null
    request?.abort()
    show({ kind: 'notice', message: '已停止等待，已发送的内容无法撤回。' })
  }
  async function submit() {
    if (running.current || issue || ready || pending) return
    if (!navigator.onLine) {
      show({ kind: 'notice', message: '目前离线。可以先用本课的结构提示。' })
      return
    }
    const payload = parseWriting({
      day: d.day,
      type,
      text: preview,
      ...(required ? { required: d.words.indexOf(required) } : {}),
    })
    if (!payload || payload.text !== preview) {
      show({ kind: 'notice', message: '送审内容需要重新核对，请回到草稿。' })
      return
    }
    const controller = new AbortController()
    running.current = controller
    show({ kind: 'pending' })
    try {
      const result = await api<unknown>('coach/writing', {
        method: 'POST',
        body: payload,
        signal: controller.signal,
      })
      if (running.current !== controller) return
      const feedback = parseFeedback(result, payload.text)
      // The raw draft can contain the same phrase inside a masked address.
      // Do not select an ambiguous occurrence in the editable text.
      if (!feedback || (preview !== text && !parseFeedback(feedback, text)))
        show({ kind: 'notice', message: '批改结果无法与原文核对，草稿已保留。' })
      else show({ kind: 'ready', feedback })
    } catch (err) {
      if (running.current === controller)
        show({
          kind: 'notice',
          message: err instanceof Error ? err.message : '暂时无法批改，草稿已保留。',
        })
    } finally {
      if (running.current === controller) running.current = null
    }
  }
  return (
    <div className="coach-paper">
      <div className="row split">
        <h4 tabIndex={-1} ref={heading}>
          {ready ? '在线批改建议' : pending ? '正在批改…' : '核对送审内容'}
        </h4>
        {!pending && (
          <button type="button" className="icon" aria-label="收起在线批改" onClick={close}>
            <X aria-hidden="true" />
          </button>
        )}
      </div>
      <small>
        {dayLabel(d.day)} · {type}
        {required ? ' · 指定词「' + required.term + '」' : ''}
      </small>
      {ready ? (
        <Feedback result={phase.feedback} locate={locate} />
      ) : (
        <>
          <blockquote lang="ja" tabIndex={0} aria-label="送审文本">
            {preview}
          </blockquote>
          <p>确认后，本站会将这段作答和本课题目交给 AI 服务批改。不会附带昵称、历史对话、错题或录音。</p>
          <small>
            {preview !== text.trim() ? '已遮去部分敏感内容。' : ''}
            请把真实姓名、住址和联系方式改成虚构信息。登录后可用，无需填写模型密钥。
          </small>
          {issue && (
            <p role="status" className="warning">
              {issue}
            </p>
          )}
          {phase.kind === 'notice' && (
            <p className="coach-notice" role="status">
              {phase.message}
            </p>
          )}
          <div className="row wrap">
            <button
              type="button"
              className="btn primary"
              disabled={!!issue || pending}
              onClick={(event) => {
                if (event.detail < 2) void submit()
              }}
            >
              确认发送批改 <ArrowRight aria-hidden="true" />
            </button>
            {pending ? (
              <button type="button" className="link" onClick={cancel}>
                停止等待
              </button>
            ) : (
              <button
                type="button"
                className="link"
                onClick={() => {
                  close()
                  locate()
                }}
              >
                返回草稿
              </button>
            )}
          </div>
        </>
      )}
    </div>
  )
}

// Only the act of opening this preview keeps a copy, in this component's
// memory. Editing the answer or changing the target drops all old feedback.
export function Coach({
  d,
  text,
  type,
  required,
  locate,
  children,
}: Target & { type: Output; children: ReactNode }) {
  const { coach } = useServices()
  const { signedIn, ready } = useAccount()
  const { open } = useApp()
  const { assessment, p } = useApp()
  const [preview, select] = useState<string | null>(null)
  useEffect(() => select(null), [d.day, text, type, required, assessment?.route, coach])
  if (assessment) return <small>限时作答期间暂停伴学批改。</small>
  if (!coach || type === '复述' || !ready) return children
  if (!signedIn)
    return (
      <>
        <button type="button" className="link" onClick={() => open('存档')}>
          登录后使用在线批改
        </button>
        {children}
      </>
    )
  const active = preview !== null && preview === text
  return (
    <div className="coach">
      {active ? (
        <Review
          d={d}
          text={text}
          type={type}
          required={required}
          close={() => select(null)}
          locate={locate}
        />
      ) : (
        <div className="coach-launch">
          <button
            type="button"
            className="btn secondary"
            disabled={!text.trim()}
            onClick={() => select(text)}
          >
            <CheckCheck aria-hidden="true" />
            在线批改
          </button>
          <small>先核对内容，确认后才发送</small>
        </div>
      )}
      <details className="coach-personal">
        <summary>
          <PencilLine aria-hidden="true" />
          {p.settings.model ? '改用个人模型' : '个人模型与离线伴学'}
        </summary>
        {children}
      </details>
    </div>
  )
}
