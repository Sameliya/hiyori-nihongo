// No platform package is imported into the web client. The native build inserts
// a small adapter before the app module only in the bundled mobile copy.
export type Platform = 'ios' | 'android'
export type ReminderKind = 'call' | 'note' | 'review'
export type Permission = 'granted' | 'denied' | 'prompt' | 'prompt-with-rationale'
export type Reminder = {
  id: number
  at: number
  title: string
  body: string
  route: string
  kind: ReminderKind
}
export type PendingReminder = { id: number; signature?: string }
export type RemoveListener = () => void
export type Push = {
  permission: (ask: boolean) => Promise<Permission>
  subscribe: (onToken: (token: string) => void, onError: () => void) => Promise<RemoveListener>
  register: () => Promise<void>
  unregister: () => Promise<void>
}
export type Local = {
  permission: (ask: boolean) => Promise<Permission>
  pending: () => Promise<PendingReminder[]>
  cancel: (ids: number[]) => Promise<void>
  schedule: (list: Reminder[]) => Promise<void>
}
export type NativeRuntime = {
  kind: 'hiyori-native-v1'
  platform: Platform
  impact?: (name: string) => Promise<void>
  local?: Local
  push?: Push
  onActive: (fn: (active: boolean) => void) => RemoveListener
  onOpen: (fn: (route: string) => void) => RemoveListener
}
export function nativeRuntime(): NativeRuntime | undefined {
  if (typeof window === 'undefined') return
  const value = Reflect.get(window, '__HIYORI_NATIVE__')
  if (
    value?.kind === 'hiyori-native-v1' &&
    (value.platform === 'ios' || value.platform === 'android') &&
    typeof value.onActive === 'function' &&
    typeof value.onOpen === 'function'
  )
    return value
}
export const hasBundledCourse = () => !!nativeRuntime()

export const reminderSignature = (item: Reminder) =>
  JSON.stringify([item.kind, item.at, item.route, item.title, item.body])
