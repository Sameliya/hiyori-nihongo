import type { Profile } from './profile'
const marker = (key: string) => 'conversation-start:' + key
function start(p: Profile, key: string) {
  const saved = Number(p.drafts[marker(key)] || 0)
  return Number.isInteger(saved) && saved >= 0 ? saved : 40
}
export function isolatePreviousChats(p: Profile) {
  for (const [key, thread] of Object.entries(p.conversations)) {
    if (thread.length) p.drafts[marker(key)] = String(thread.length)
  }
}
export function availableHistory(p: Profile, key: string, roleplay?: string) {
  const keys = roleplay ? [roleplay, key] : [key]
  return keys.flatMap((k) => (p.conversations[k] || []).slice(start(p, k))).slice(-8)
}
// The local history panel shows forty records. Follow its sliding window
// so changing endpoint or using an offline fallback never silently shares old turns.
export function rememberBoundary(p: Profile, key: string, priorLength: number, localOnly: boolean) {
  const at = localOnly
    ? p.conversations[key].length
    : Math.max(0, start(p, key) - Math.max(0, priorLength + 2 - 40))
  if (at > 0) p.drafts[marker(key)] = String(at)
  else delete p.drafts[marker(key)]
}
