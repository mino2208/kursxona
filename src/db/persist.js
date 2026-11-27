// Ma'lumotlarni saqlash qatlami.
// 1) IndexedDB (asosiy: hajmi katta, yuzlab MB)  2) localStorage (zaxira)  3) xotira (saqlanmaydi)
// Har bir jadval alohida kalitda saqlanadi, faqat o'zgargan jadvallar yoziladi.
// Bir nechta tab ochiq bo'lsa, BroadcastChannel orqali bir-birini yangilaydi.

const DB_NAME = 'kursxona'
const STORE = 'kv'
const LS_PREFIX = 'kursxona:db:'
const TAB_ID = Math.random().toString(36).slice(2)

let backend = null
let getState = null
let externalHandler = null
let channel = null
let timer = null
let saving = false
const dirty = new Set()

let status = { backend: 'memory', error: null, lastSaved: null }
const statusListeners = new Set()

export function getStatus() {
  return status
}
export function subscribeStatus(fn) {
  statusListeners.add(fn)
  return () => statusListeners.delete(fn)
}
function setStatus(patch) {
  status = { ...status, ...patch }
  for (const fn of Array.from(statusListeners)) fn()
}

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timeout')), ms)
    promise.then(
      (v) => { clearTimeout(t); resolve(v) },
      (e) => { clearTimeout(t); reject(e) },
    )
  })
}

function openIdb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('IndexedDB yo‘q'))
    let req
    try {
      req = indexedDB.open(DB_NAME, 1)
    } catch (e) {
      return reject(e)
    }
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE)
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
    req.onblocked = () => reject(new Error('IndexedDB band'))
  })
}

function idbBackend(db) {
  const run = (mode, fn) =>
    new Promise((resolve, reject) => {
      let tx
      try {
        tx = db.transaction(STORE, mode)
      } catch (e) {
        return reject(e)
      }
      const out = fn(tx.objectStore(STORE))
      tx.oncomplete = () => resolve(out)
      tx.onerror = () => reject(tx.error)
      tx.onabort = () => reject(tx.error || new Error('Saqlash bekor qilindi'))
    })
  return {
    name: 'indexeddb',
    getMany: (keys) =>
      run('readonly', (st) => {
        const out = {}
        for (const k of keys) {
          const r = st.get(k)
          r.onsuccess = () => { if (r.result !== undefined) out[k] = r.result }
        }
        return out
      }),
    setMany: (entries) => run('readwrite', (st) => { for (const [k, v] of entries) st.put(v, k) }),
    clear: () => run('readwrite', (st) => { st.clear() }),
  }
}

function localBackend() {
  return {
    name: 'localstorage',
    getMany: async (keys) => {
      const out = {}
      for (const k of keys) {
        const s = localStorage.getItem(LS_PREFIX + k)
        if (s != null) out[k] = JSON.parse(s)
      }
      return out
    },
    setMany: async (entries) => {
      for (const [k, v] of entries) localStorage.setItem(LS_PREFIX + k, JSON.stringify(v))
    },
    clear: async () => {
      for (const k of Object.keys(localStorage)) if (k.startsWith(LS_PREFIX)) localStorage.removeItem(k)
    },
  }
}

function memoryBackend() {
  const m = new Map()
  return {
    name: 'memory',
    getMany: async (keys) => Object.fromEntries(keys.filter((k) => m.has(k)).map((k) => [k, m.get(k)])),
    setMany: async (entries) => { for (const [k, v] of entries) m.set(k, structuredCloneSafe(v)) },
    clear: async () => m.clear(),
  }
}

function structuredCloneSafe(v) {
  try {
    return structuredClone(v)
  } catch {
    return JSON.parse(JSON.stringify(v))
  }
}

async function pickBackend() {
  try {
    const db = await withTimeout(openIdb(), 4000)
    const b = idbBackend(db)
    await withTimeout(b.getMany(['meta']), 4000)
    return b
  } catch {
    /* IndexedDB ishlamadi */
  }
  try {
    const k = LS_PREFIX + '__test'
    localStorage.setItem(k, '1')
    localStorage.removeItem(k)
    return localBackend()
  } catch {
    /* localStorage ham yo'q */
  }
  return memoryBackend()
}

export async function init(stateGetter) {
  getState = stateGetter
  backend = await pickBackend()
  setStatus({ backend: backend.name })
  try {
    channel = new BroadcastChannel('kursxona-sync')
    channel.onmessage = (e) => {
      const msg = e.data
      if (msg && msg.from !== TAB_ID && Array.isArray(msg.keys) && externalHandler) externalHandler(msg.keys)
    }
  } catch {
    channel = null
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('pagehide', flush)
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') flush()
    })
  }
  return backend.name
}

export function onExternalChange(fn) {
  externalHandler = fn
}

export async function readKeys(keys) {
  if (!backend) return {}
  return backend.getMany(keys)
}

export function markDirty(keys) {
  for (const k of keys) dirty.add(k)
  schedule()
}

function schedule() {
  if (timer || !backend) return
  timer = setTimeout(flush, 40)
}

export async function flush() {
  if (timer) {
    clearTimeout(timer)
    timer = null
  }
  if (!backend || !getState || !dirty.size) return
  if (saving) {
    schedule()
    return
  }
  const keys = Array.from(dirty)
  dirty.clear()
  const s = getState()
  const entries = keys.map((k) => [k, k === 'meta' ? s.meta : k === 'seq' ? s.seq : s.tables[k.slice(2)] || []])
  saving = true
  try {
    await backend.setMany(entries)
    setStatus({ error: null, lastSaved: Date.now() })
    if (channel) {
      try {
        channel.postMessage({ from: TAB_ID, keys })
      } catch {
        /* e'tiborsiz */
      }
    }
  } catch (e) {
    for (const k of keys) dirty.add(k)
    const quota = e && (e.name === 'QuotaExceededError' || /quota/i.test(String(e.message)))
    setStatus({
      error: quota
        ? "Brauzer xotirasi to'ldi. Sozlamalarda zaxira nusxa oling va amallar jurnalini tozalang."
        : "Ma'lumotlarni saqlab bo'lmadi: " + (e?.message || 'nomaʼlum xato'),
    })
  } finally {
    saving = false
  }
}

/** Hammasini o'chirib, berilgan holatni to'liq yozadi */
export async function replaceAll(keys) {
  if (!backend) return
  dirty.clear()
  await backend.clear()
  for (const k of keys) dirty.add(k)
  await flush()
}

export function backendName() {
  return backend?.name || 'memory'
}
