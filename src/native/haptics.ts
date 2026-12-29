import { nativeRuntime } from './runtime'

export function hasNativeHaptics() {
  return typeof nativeRuntime()?.impact === 'function'
}
export function nativeImpact(name: string) {
  const runtime = nativeRuntime()
  if (typeof runtime?.impact !== 'function') return false
  if (typeof document === 'undefined' || document.hidden) return true
  try {
    void Promise.resolve(runtime.impact(name)).catch(() => {})
  } catch {
    // No physical response should interfere with a completed learning action.
  }
  return true
}
