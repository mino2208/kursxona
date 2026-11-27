// Server dvigateli: brauzerdagi store.js va logic/* aynan shu yerda bajariladi.
// Barcha yozuvlar navbat bilan (bittadan) bajariladi: avval xotirada tranzaksiya,
// so'ng o'zgarish PostgreSQL'ga bitta SQL tranzaksiyada yoziladi.
// SQL xato bersa — xotiradagi holat ham orqaga qaytariladi.

import * as store from '../src/db/store.js'
import { ensureSchema, loadAll, diffState, writeDiff, writeFull } from './pg.js'

const { DbError } = store

export function createEngine(pool, { log = console } = {}) {
  let queue = Promise.resolve()
  const commitListeners = new Set()

  // store.js uchun server saqlash adapteri: oddiy yozuvlar runCommand() orqali yoziladi,
  // to'liq almashtirish (import, demo) esa writeFull() orqali.
  const status = { backend: 'postgresql', error: null, lastSaved: null }
  store.setPersistence({
    init: async () => 'postgresql',
    readKeys: async () => ({}),
    onExternalChange: () => {},
    markDirty: () => {},
    replaceAll: async () => {
      await writeFull(pool, store.getState())
      status.lastSaved = Date.now()
    },
    flush: async () => {},
    backendName: () => 'postgresql',
    getStatus: () => status,
    subscribeStatus: () => () => {},
  })

  function enqueue(job) {
    const p = queue.then(job)
    queue = p.catch(() => {})
    return p
  }

  async function start() {
    const created = await ensureSchema(pool)
    const data = await loadAll(pool)
    store.loadState({ tables: data.tables, seq: data.seq, meta: data.meta || undefined })
    const counts = Object.fromEntries(Object.entries(store.getState().tables).map(([k, v]) => [k, v.length]))
    return { created, hasData: !!data.meta || Object.values(counts).some(Boolean), counts }
  }

  function notify(diff, info) {
    for (const fn of Array.from(commitListeners)) {
      try {
        fn(diff, info)
      } catch (e) {
        log.error('[engine] tinglovchida xato:', e)
      }
    }
  }

  /**
   * Sinxron funksiyani tranzaksiyada bajaradi va natijani bazaga yozadi.
   * Qaytaradi: { result, diff }
   */
  function run(actorId, fn, info = {}) {
    return enqueue(async () => {
      const prev = store.getState()
      store.setActor(actorId)
      let result
      try {
        result = store.transaction(fn)
      } finally {
        store.setActor(null)
      }
      const next = store.getState()
      if (next === prev) return { result, diff: null }
      const diff = diffState(prev, next)
      try {
        await writeDiff(pool, diff)
      } catch (e) {
        store.restoreState(prev)
        log.error('[engine] PostgreSQL yozuvida xato:', e)
        throw new DbError("Ma'lumotlarni bazaga saqlab bo'lmadi. Amal bekor qilindi.", { code: 'db' })
      }
      status.lastSaved = Date.now()
      notify(diff, info)
      return { result, diff }
    })
  }

  /** Butun holatni almashtiradigan asinxron amallar (import, demo, toza boshlash) */
  function runExclusive(actorId, asyncFn, info = {}) {
    return enqueue(async () => {
      const prev = store.getState()
      store.setActor(actorId)
      try {
        const result = await asyncFn()
        notify({ full: true }, info)
        return { result }
      } catch (e) {
        // writeFull muvaffaqiyatsiz bo'lsa ham xotira bazadagi holat bilan bir xil qolsin
        store.restoreState(prev)
        throw e
      } finally {
        store.setActor(null)
      }
    })
  }

  return {
    start,
    run,
    runExclusive,
    getState: store.getState,
    onCommit(fn) {
      commitListeners.add(fn)
      return () => commitListeners.delete(fn)
    },
    /** Navbatdagi barcha amallar tugashini kutadi (testlar va to'xtatish uchun) */
    idle: () => queue,
  }
}
