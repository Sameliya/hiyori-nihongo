import type { Profile } from './profile'

const largeSave = 1_000_000
const ledgers = [
  'cards',
  'log',
  'awards',
  'mistakes',
  'items',
  'knowledge',
  'regional',
  'edition',
  'features',
  'bonds',
  'domains',
  'checkpoints',
  'starter',
] as const

// Immer normally freezes these trees. A caller can also supply a shallowly
// frozen object, or a frozen accessor backed by mutable data. Only reuse plain
// deep-frozen JSON values. Check once before caching each new ledger.
function immutable(value: object): boolean {
  if (!Object.isFrozen(value) || 'toJSON' in value) return false
  const prototype = Object.getPrototypeOf(value)
  const list = Array.isArray(value)
  if (list) {
    if (prototype !== Array.prototype) return false
  } else if (prototype !== Object.prototype && prototype !== null) return false
  // JSON visits array indices, including non-enumerable slots, and ignores
  // other array properties. Reject holes instead of trusting the prototype.
  const keys = list ? [] : Object.keys(value)
  const size = list ? value.length : keys.length
  for (let i = 0; i < size; i++) {
    const field = Object.getOwnPropertyDescriptor(value, list ? i : keys[i])
    if (!field || !('value' in field)) return false
    const child = field.value
    if (typeof child === 'function') return false
    if (child !== null && typeof child === 'object' && !immutable(child)) return false
  }
  return true
}

// A fresh or small save uses one native stringify. On a large save, defer
// checking a new ledger until its identity is stable across writes. Appending
// to the log on every edit therefore never triggers repeated scans of the log.
// Only the immediately preceding snapshot's references are eligible, and a
// WeakMap does not keep a replaced profile alive.
// null = new reference, false = cannot safely reuse, string = verified JSON.
type Memo = WeakMap<object, string | null | false>
export const createSerializer = () => {
  let previous: Memo | undefined
  return (p: Profile): string => {
    if ('toJSON' in p) {
      previous = undefined
      return JSON.stringify(p)
    }
    // About a megabyte of review events already implies a large save. Check
    // cards on the first write so that the second does not scan both cards and
    // the event log in one frame. No prior serialized text is retained here.
    if (!previous && p.log.length >= 8192 && Object.isFrozen(p.cards)) {
      previous = new WeakMap()
      previous.set(p.cards, null)
    }
    if (!previous) {
      const text = JSON.stringify(p)
      if (text.length >= largeSave) {
        previous = new WeakMap()
        for (const key of ledgers) {
          const value = p[key]
          if (value) previous.set(value, null)
        }
      }
      return text
    }
    const next: Memo = new WeakMap()
    const fields: string[] = []
    for (const key of Object.keys(p) as (keyof Profile)[]) {
      const value = p[key]
      if (value === undefined) continue
      // A custom serializer receives the parent key, which is lost if its
      // field is serialized on its own. Keep the native traversal in that case.
      if (value !== null && typeof value === 'object' && 'toJSON' in value) {
        previous = undefined
        return JSON.stringify(p)
      }
      let text: string
      if (value !== null && typeof value === 'object' && ledgers.some((name) => name === key)) {
        const prior = previous.get(value)
        text = typeof prior === 'string' ? prior : JSON.stringify(value)
        if (prior === undefined) next.set(value, null)
        else if (prior === null) next.set(value, immutable(value) ? text : false)
        else next.set(value, prior)
      } else text = JSON.stringify(value)
      if (text !== undefined) fields.push(JSON.stringify(key) + ':' + text)
    }
    const json = '{' + fields.join(',') + '}'
    previous = json.length >= largeSave ? next : undefined
    return json
  }
}
