import { useEffect, useState } from 'react'
import { Modal } from '../ui/Modal'
import { canResubmit, type Action, type Session } from '../adventure/session'
import { arrangement, entryValue, type Beat } from '../adventure/boards'

function CheckAgain({ cancel, accept }: { cancel: () => void; accept: () => void }) {
  // The old target may sit under the confirmation button on a small phone.
  // A burst of touches must not count as an intentional second answer.
  const [ready, enable] = useState(false)
  useEffect(() => {
    const timer = window.setTimeout(() => enable(true), 350)
    return () => window.clearTimeout(timer)
  }, [])
  return (
    <Modal title="还按刚才那样交吗？" onClose={cancel} small>
      <div className="stack">
        <p>刚试过这一份。原样再交一次，就要先翻回去找一处依据。</p>
        <div className="row wrap">
          <button className="btn secondary" onClick={cancel}>
            我再改改
          </button>
          <button
            className="btn primary"
            disabled={!ready}
            onClick={(e) => {
              if (e.detail <= 1) accept()
            }}
          >
            按原样再交
          </button>
        </div>
      </div>
    </Modal>
  )
}

export function useResubmit(day: number | undefined, s: Session) {
  const [pending, set] = useState<{ stamp: string; accept: () => void }>()
  const allowed = canResubmit(day, s)
  const stamp = allowed
    ? [day, s.seed, s.history.length, s.updated, s.current.last, s.current.ink, s.current.parts].join('/')
    : ''
  function submit(value: string, act: (repeat?: boolean) => void) {
    if (value !== s.current.last) return act()
    if (allowed) set({ stamp, accept: () => act(true) })
  }
  const cancel = () => set(undefined)
  const dialog =
    pending && allowed && pending.stamp === stamp ? (
      <CheckAgain
        cancel={cancel}
        accept={() => {
          cancel()
          pending.accept()
        }}
      />
    ) : null
  return { allowed, dialog, submit }
}

export function useBoardResubmit(
  day: number | undefined,
  s: Session,
  b: Beat,
  dispatch: (a: Action) => void,
) {
  const { allowed, dialog, submit } = useResubmit(day, s)
  const value = entryValue(b, arrangement(b, s.current.ink))
  function send(action: Action) {
    if (action.type === 'deliver' || action.type === 'answer') {
      submit(action.type === 'answer' ? action.value : value, (repeat) => dispatch({ ...action, repeat }))
    } else dispatch(action)
  }
  return { allowed, dialog, send }
}
