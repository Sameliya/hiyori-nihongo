import { openDB, type DBSchema, type IDBPDatabase } from 'idb'

// A Web Lock serializes callbacks. In a second WebKit process the previous
// callback's localStorage edits can still be in transit when the lock is granted.
// Pass the revision through an independent transaction before releasing the lock.
// No answer, note, credential or copy of the profile belongs in this store.
type Version = { created: number; revision: number }
type Receipt = Version & { removed: string[]; at: number }
interface Receipts extends DBSchema {
  last: { key: string; value: Receipt }
}

let connection: Promise<IDBPDatabase<Receipts>> | undefined

async function giveStorageATurn() {
  // query() returns on a new lock-manager task. Even where IndexedDB is
  // unavailable, keep the Web Lock until this process has yielded once.
  try {
    await navigator.locks.query()
  } catch {
    await new Promise<void>((done) => setTimeout(done, 0))
  }
}

function receipts() {
  if (!connection) {
    const reset = () => {
      connection = undefined
    }
    connection = openDB<Receipts>('hiyori-write-fence', 1, {
      upgrade: (db) => db.createObjectStore('last'),
      blocking() {
        void connection?.then((db) => db.close())
        reset()
      },
      terminated: reset,
    })
    void connection.catch(reset)
  }
  return connection
}

// A timeout cancels the attempt. It is never permission to apply a change
// to a revision that this document cannot see yet.
function waitForPublication(visible: () => boolean) {
  if (visible()) return
  return new Promise<void>((resolve, reject) => {
    function finish(error?: unknown) {
      clearTimeout(timer)
      window.removeEventListener('storage', check)
      if (error) reject(error)
      else resolve()
    }
    function check() {
      try {
        if (visible()) finish()
      } catch (error) {
        finish(error)
      }
    }
    const timer = setTimeout(() => {
      try {
        finish(visible() ? undefined : Error('另一页的进度尚未同步，请刷新后重试。'))
      } catch (error) {
        finish(error)
      }
    }, 2000)
    window.addEventListener('storage', check)
    check()
  })
}

export function createWriteFence(key: string, current: () => Version | null) {
  let written: Receipt | undefined
  function record({ created, revision }: Version, removed: string[]) {
    written = { created, revision, removed, at: performance.timeOrigin + performance.now() }
  }
  async function synchronize<T>(action: () => T, repairing: boolean) {
    let db: IDBPDatabase<Receipts>
    let prior: Receipt | undefined
    try {
      db = await receipts()
      prior = await db.get('last', key)
    } catch {
      // Private contexts can permit Web Storage and deny IndexedDB.
      // Keep the lock and give storage events a turn on both sides.
      await giveStorageATurn()
      const value = action()
      await giveStorageATurn()
      return value
    }
    // An older page can have cached a pre-write snapshot. A new document
    // starts from storage, including an explicit reset made between visits.
    if (!repairing && prior && prior.at >= performance.timeOrigin) {
      const receipt = prior
      await waitForPublication(() => {
        const seen = current()
        return (
          !!seen &&
          seen.created === receipt.created &&
          seen.revision >= receipt.revision &&
          receipt.removed.every((id) => localStorage.getItem(id) === null)
        )
      })
    }
    written = undefined
    const result = action()
    // publish() has already synchronously saved the profile at this point.
    // Failure of the optional hand-off must never turn success into a retry.
    if (written) {
      try {
        await db.put('last', written, key)
      } catch {
        await giveStorageATurn()
      }
    }
    return result
  }
  return {
    record,
    run<T>(action: () => T, repairing = false) {
      if (typeof indexedDB === 'undefined' && typeof navigator.locks.query !== 'function')
        return navigator.locks.request(key, action)
      return navigator.locks.request(key, () => synchronize(action, repairing))
    },
  }
}
