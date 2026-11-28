// Server dvigateli: brauzerdagi store.js va logic/* aynan shu yerda bajariladi.
// Barcha yozuvlar navbat bilan (bittadan) bajariladi: avval xotirada tranzaksiya,
// so'ng o'zgarish PostgreSQL'ga bitta SQL tranzaksiyada yoziladi.
// SQL xato bersa — xotiradagi holat ham orqaga qaytariladi.

import * as store from '../src/db/store.js'
import { ensureSchema, loadAll, diffState, writeDiff, writeFull } from './pg.js'
import { setPasswordHasher } from '../src/logic/auth.js'
import { serverHasher } from './password.js'

const { DbError } = store

// pg_advisory_lock kaliti: bitta bazada bitta jarayon
export const INSTANCE_LOCK = 2026112602

export function createEngine(pool, { log = console } = {}) {
  let queue = Promise.resolve()
  // Har bir muvaffaqiyatli yozuvning tartib raqami: brauzer o'z buyrug'i natijasi yetib kelganini shu bilan biladi
  let seq = 0
  const commitListeners = new Set()
  // logic/auth.js dagi hashPassword/verifyPassword serverda scrypt ishlatsin
  setPasswordHasher(serverHasher)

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

  // Server butun holatni xotirada ushlaydi, shuning uchun bitta bazada faqat BITTA jarayon yozishi kerak
  // (ikkinchi server yoki CLI eski holat ustidan yozib yuborardi). Buni PostgreSQL qulfi kafolatlaydi.
  let lockClient = null

  async function start({ lock = true } = {}) {
    if (lock) {
      lockClient = await pool.connect()
      const r = await lockClient.query('SELECT pg_try_advisory_lock($1) AS ok', [INSTANCE_LOCK])
      if (!r.rows[0].ok) {
        lockClient.release()
        lockClient = null
        throw new Error("Bu baza bilan boshqa Kursxona jarayoni ishlayapti (server yoki CLI). Avval uni to'xtating: systemctl --user stop kursxona")
      }
    }
    const { created } = await ensureSchema(pool)
    const data = await loadAll(pool)
    store.loadState({ tables: data.tables, seq: data.seq, meta: data.meta || undefined })
    const counts = Object.fromEntries(Object.entries(store.getState().tables).map(([k, v]) => [k, v.length]))
    return { created, hasData: !!data.meta || Object.values(counts).some(Boolean), counts }
  }

  async function stop() {
    await queue
    if (lockClient) {
      await lockClient.query('SELECT pg_advisory_unlock($1)', [INSTANCE_LOCK]).catch(() => {})
      lockClient.release()
      lockClient = null
    }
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
      if (next === prev) return { result, diff: null, seq }
      const diff = diffState(prev, next)
      // Bazaga yozishdan oldingi qo'shimcha tekshiruv (masalan, ruxsat doirasi) — xato bo'lsa hech narsa yozilmaydi
      if (info.verify) {
        try {
          info.verify(prev, next, diff)
        } catch (e) {
          store.restoreState(prev)
          throw e
        }
      }
      try {
        await writeDiff(pool, diff)
      } catch (e) {
        store.restoreState(prev)
        log.error('[engine] PostgreSQL yozuvida xato:', e)
        throw new DbError("Ma'lumotlarni bazaga saqlab bo'lmadi. Amal bekor qilindi.", { code: 'db' })
      }
      status.lastSaved = Date.now()
      seq++
      notify(diff, { ...info, actorId, seq })
      return { result, diff, seq }
    })
  }

  /** Butun holatni almashtiradigan asinxron amallar (import, demo, toza boshlash) */
  function runExclusive(actorId, asyncFn, info = {}) {
    return enqueue(async () => {
      const prev = store.getState()
      store.setActor(actorId)
      try {
        const result = await asyncFn()
        seq++
        notify({ full: true }, { ...info, actorId, seq })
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
    stop,
    run,
    runExclusive,
    getState: store.getState,
    getSeq: () => seq,
    onCommit(fn) {
      commitListeners.add(fn)
      return () => commitListeners.delete(fn)
    },
    /** Navbatdagi barcha amallar tugashini kutadi (testlar va to'xtatish uchun) */
    idle: () => queue,
  }
}
