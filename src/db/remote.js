// Server rejimi: API so'rovlari, sessiya va jonli ma'lumotlar oqimi (SSE).
// Ma'lumotlar store.js ga yuklanadi — sahifalar avvalgidek useTable() orqali o'qiydi.

import { DbError, loadState, applyRemote, emptyState, setPersistence, setReadOnly } from './store.js'

// ---------- Holat (React useSyncExternalStore uchun o'zgarmas obyekt) ----------
let remote = { loaded: false, info: null, stream: 'idle', ready: false }
const listeners = new Set()
export const getRemote = () => remote
export function subscribeRemote(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}
function set(patch) {
  remote = { ...remote, ...patch }
  for (const fn of Array.from(listeners)) fn()
  for (const fn of Array.from(statusListeners)) fn()
}

// store.js uchun saqlash adapteri: brauzer hech narsa saqlamaydi, holat — ulanish holati
let persistStatus = { backend: 'server', error: null, lastSaved: null }
const statusListeners = new Set()
const persistAdapter = {
  init: async () => 'server',
  readKeys: async () => ({}),
  onExternalChange: () => {},
  markDirty: () => {},
  replaceAll: async () => {},
  flush: async () => {},
  backendName: () => 'server',
  getStatus: () => {
    const error = remote.stream === 'reconnecting' ? "Server bilan aloqa uzildi — qayta ulanmoqda. Ma'lumotlar yangilanmayapti." : null
    if (persistStatus.error !== error) persistStatus = { ...persistStatus, error }
    return persistStatus
  },
  subscribeStatus: (fn) => {
    statusListeners.add(fn)
    return () => statusListeners.delete(fn)
  },
}

// ---------- API ----------
/** Javobni matn sifatida qaytaradi (zaxira fayllari uchun) */
export async function apiText(path, body) {
  let res
  try {
    res = await fetch(path, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}) })
  } catch {
    throw new DbError("Server bilan aloqa yo'q. Internet ulanishini tekshirib, qayta urinib ko'ring.", { code: 'network' })
  }
  if (!res.ok) {
    let data = null
    try {
      data = await res.json()
    } catch {
      /* JSON emas */
    }
    throw new DbError(data?.error || `Server xatosi (${res.status})`, { code: String(res.status) })
  }
  return res.text()
}

export async function api(method, path, body) {
  let res
  try {
    res = await fetch(path, {
      method,
      credentials: 'same-origin',
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : {},
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
  } catch {
    throw new DbError("Server bilan aloqa yo'q. Internet ulanishini tekshirib, qayta urinib ko'ring.", { code: 'network' })
  }
  let data = null
  try {
    data = await res.json()
  } catch {
    /* JSON emas */
  }
  if (!res.ok) {
    const e = new DbError(data?.error || `Server xatosi (${res.status})`, { field: data?.field || null, code: data?.code || String(res.status) })
    e.status = res.status
    throw e
  }
  return data
}

// ---------- Jonli oqim ----------
// Oxirgi qo'llangan yozuv raqami (server engine seq). Buyruq javobidagi seq shu yerga yetguncha kutiladi.
let lastSeq = 0
let seqWaiters = []
function advanceSeq(seq) {
  if (typeof seq !== 'number' || seq <= lastSeq) return
  lastSeq = seq
  const ready = seqWaiters.filter((w) => w.seq <= seq)
  seqWaiters = seqWaiters.filter((w) => w.seq > seq)
  for (const w of ready) {
    clearTimeout(w.timer)
    w.resolve()
  }
}
/** Buyruq natijasi jonli oqim orqali kelguncha kutadi (uzilish bo'lsa — ko'pi bilan 8 soniya) */
export function waitForSeq(seq) {
  if (typeof seq !== 'number' || seq <= lastSeq) return Promise.resolve()
  return new Promise((resolve) => {
    const w = { seq, resolve }
    w.timer = setTimeout(() => {
      seqWaiters = seqWaiters.filter((x) => x !== w)
      resolve()
    }, 8000)
    seqWaiters.push(w)
  })
}

let es = null
let waiters = []
let retryTimer = null

function settle(err) {
  const list = waiters
  waiters = []
  for (const w of list) (err ? w.reject(err) : w.resolve())
}

function waitReady() {
  if (remote.ready && es) return Promise.resolve()
  return new Promise((resolve, reject) => waiters.push({ resolve, reject }))
}

export function connect() {
  if (es) return waitReady()
  clearTimeout(retryTimer)
  set({ stream: remote.ready ? 'reconnecting' : 'connecting' })
  const source = new EventSource('/api/events')
  es = source
  source.addEventListener('snapshot', (e) => {
    const v = JSON.parse(e.data)
    loadState({ tables: v.tables, meta: v.meta })
    // Qayta ulanishda server qayta ishga tushgan bo'lishi mumkin (seq noldan) — hisobni yangidan boshlaymiz
    lastSeq = 0
    advanceSeq(v.seq)
    set({ stream: 'live', ready: true })
    settle()
  })
  source.addEventListener('diff', (e) => {
    const d = JSON.parse(e.data)
    if (d.changes?.length || d.meta !== undefined) applyRemote(d)
    advanceSeq(d.seq)
  })
  source.addEventListener('logout', () => {
    disconnect()
    clearData()
    // Shu sessiya tugadi. Lekin shu brauzerning boshqa oynasida qayta kirilgan bo'lsa, kuki yangi va
    // yaroqli — u holda yangi sessiya bilan qayta ulanamiz; aks holda kirish sahifasi ko'rsatiladi.
    refreshSession()
      .then((info) => {
        if (info.user) connect().catch(() => {})
      })
      .catch(() => {})
  })
  source.onerror = () => {
    if (es !== source) return
    if (source.readyState === EventSource.CLOSED) {
      // Server ulanishni rad etdi (masalan, 401) yoki brauzer qayta ulanishdan voz kechdi
      disconnect()
      refreshSession()
        .then((info) => {
          if (info.user) retryTimer = setTimeout(() => connect().catch(() => {}), 3000)
          else settle(new DbError('Tizimga qayta kiring'))
        })
        .catch(() => {
          set({ stream: 'reconnecting' })
          retryTimer = setTimeout(() => connect().catch(() => {}), 5000)
        })
    } else {
      // Brauzer o'zi qayta ulanadi
      set({ stream: 'reconnecting' })
    }
  }
  return waitReady()
}

export function disconnect() {
  clearTimeout(retryTimer)
  if (es) {
    es.close()
    es = null
  }
  set({ stream: 'idle' })
}

function clearData() {
  loadState(emptyState())
  set({ ready: false })
}

// ---------- Sessiya ----------
export async function refreshSession() {
  const info = await api('GET', '/api/session')
  set({ loaded: true, info })
  if (!info.user) {
    if (es) disconnect()
    if (remote.ready) clearData()
  }
  return info
}

export async function login(phone, password) {
  const info = await api('POST', '/api/login', { phone, password })
  set({ info })
  await connect()
  return info
}

export async function setupCenter(values) {
  const info = await api('POST', '/api/setup', values)
  set({ info })
  await connect()
  return info
}

export async function logout() {
  try {
    await api('POST', '/api/logout', {})
  } finally {
    disconnect()
    clearData()
    set({ info: remote.info ? { ...remote.info, user: null } : null })
  }
}

/** Ilova ishga tushganda (main.jsx) */
export async function initRemote() {
  setPersistence(persistAdapter)
  // Yozuvlar hali serverga o'tkazilmagan: brauzerda o'zgartirish taqiqlanadi
  // Server rejimida barcha yozuvlar buyruqlar orqali serverda bajariladi (src/db/actions.js).
  // Brauzerdagi nusxani to'g'ridan-to'g'ri o'zgartirishga urinish — dasturdagi xato; uni darhol ko'rsatamiz.
  setReadOnly("Ichki xato: bu amal serverga yuborilmadi. Sahifani yangilab, qayta urinib ko'ring.")
  const info = await refreshSession()
  if (info.user) {
    try {
      await connect()
    } catch {
      /* sessiya tugagan bo'lsa kirish sahifasi ko'rsatiladi */
    }
  }
  return info
}
