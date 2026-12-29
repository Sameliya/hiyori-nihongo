import { nativeRuntime, type NativeRuntime } from './runtime'

// Course audio can finish loading after a short app switch without WebView
// ever reporting document.hidden. The original request must then stay revoked.
export function listeningRequest(
  requested: boolean,
  pause: () => void,
  runtime = nativeRuntime(),
  doc = document,
) {
  let pending = requested && !doc.hidden
  const interrupt = () => {
    pending = false
    pause()
  }
  const visibility = () => {
    if (doc.hidden) interrupt()
  }
  doc.addEventListener('visibilitychange', visibility)
  if (runtime) doc.defaultView?.addEventListener('pagehide', interrupt)
  const detach = runtime?.onActive((active) => {
    if (!active) interrupt()
  })
  return {
    take() {
      const granted = pending && !doc.hidden
      pending = false
      return granted
    },
    remove() {
      pending = false
      detach?.()
      doc.removeEventListener('visibilitychange', visibility)
      if (runtime) doc.defaultView?.removeEventListener('pagehide', interrupt)
    },
  }
}

// Pause and visibility are independent signals on WebView. Both must permit
// foreground use. Resuming never resumes a player or grants audio consent.
export function observeLifecycle(
  runtime: NativeRuntime,
  shutdown: () => void,
  foreground: () => void,
  doc = document,
  host = window,
) {
  let active = true
  let shown = true
  let paused = false
  function update() {
    const hidden = !active || !shown || doc.hidden
    if (paused === hidden) return
    paused = hidden
    if (!hidden) return foreground()
    shutdown()
    host.dispatchEvent(new Event('hiyori-native-pause'))
    for (const media of doc.querySelectorAll<HTMLMediaElement>('audio,video')) media.pause()
  }
  const hide = () => {
    shown = false
    update()
  }
  const show = () => {
    shown = true
    update()
  }
  const guard = (event: Event) => {
    if (paused || doc.hidden) (event.target as HTMLMediaElement | null)?.pause?.()
  }
  doc.addEventListener('visibilitychange', update)
  doc.addEventListener('play', guard, true)
  host.addEventListener('pagehide', hide)
  host.addEventListener('pageshow', show)
  const remove = runtime.onActive((value) => {
    active = value
    update()
  })
  update()
  return () => {
    remove()
    doc.removeEventListener('visibilitychange', update)
    doc.removeEventListener('play', guard, true)
    host.removeEventListener('pagehide', hide)
    host.removeEventListener('pageshow', show)
  }
}
