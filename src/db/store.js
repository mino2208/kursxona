// Ilovaning ma'lumotlar bazasi: xotiradagi o'zgarmas (immutable) holat + saqlash.
// Har bir o'zgartirish tranzaksiya ichida bajariladi: xato chiqsa hammasi bekor bo'ladi.
// NOT NULL, UNIQUE, FK, CHECK va ON DELETE CASCADE/RESTRICT qoidalari shu yerda tekshiriladi.

import { TABLES, TABLE, REFS, UNIQUE_MSG, TABLE_ORDER } from './schema.js'
import { isISODate } from '../lib/dates.js'
import * as browserPersist from './persist.js'

// Saqlash qatlami: brauzerda — IndexedDB (persist.js), serverda — PostgreSQL adapteri.
let persist = browserPersist
export function setPersistence(adapter) {
  persist = adapter
}

export class DbError extends Error {
  constructor(message, opts = {}) {
    super(message)
    this.name = 'DbError'
    this.field = opts.field || null
    this.code = opts.code || 'invalid'
    this.table = opts.table || null
    this.details = opts.details || null
  }
}

const AUDIT_MAX = 5000
const AUDIT_KEEP = 4000

export function emptyState() {
  const tables = {}
  const seq = {}
  for (const d of TABLES) {
    tables[d.name] = []
    if (d.serial) seq[d.name] = 0
  }
  return { tables, seq, meta: { version: 1, settings: {}, lessonsUntil: {} } }
}

let state = emptyState()
let draft = null
let actor = null
let auditOn = true
const listeners = new Set()
const idCache = new WeakMap()

export const getState = () => state

export function subscribe(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

function emit() {
  for (const fn of Array.from(listeners)) {
    try {
      fn()
    } catch (e) {
      console.error(e)
    }
  }
}

export function setActor(id) {
  actor = id ?? null
}
export const getActor = () => actor

const cur = () => draft || state

export function rows(t) {
  const r = cur().tables[t]
  if (!r) throw new Error(`Noma'lum jadval: ${t}`)
  return r
}

function indexMap(t) {
  const arr = rows(t)
  let m = idCache.get(arr)
  if (!m) {
    m = new Map()
    for (let i = 0; i < arr.length; i++) m.set(arr[i].id, i)
    idCache.set(arr, m)
  }
  return m
}

export function find(t, id) {
  if (id == null || id === '') return null
  const i = indexMap(t).get(Number(id))
  return i == null ? null : rows(t)[i]
}

export const where = (t, pred) => rows(t).filter(pred)
export const getMeta = () => cur().meta
export const getSettings = () => cur().meta.settings || {}

// ---------- Tranzaksiya ----------
// Server rejimida (yozuvlar hali serverga o'tkazilmagan amallar uchun) brauzerdagi yozuv taqiqlanadi
let readOnlyReason = null
export function setReadOnly(reason) {
  readOnlyReason = reason || null
}

export function transaction(fn) {
  if (draft) return fn()
  draft = { tables: { ...state.tables }, seq: { ...state.seq }, meta: state.meta, owned: new Set(), dirty: new Set() }
  let result
  try {
    result = fn()
    if (result && typeof result.then === 'function') throw new Error('Tranzaksiya sinxron bo‘lishi kerak')
  } catch (e) {
    draft = null
    throw e
  }
  const d = draft
  draft = null
  if (d.dirty.size && readOnlyReason) throw new DbError(readOnlyReason, { code: 'readonly' })
  if (d.dirty.size) {
    state = { tables: d.tables, seq: d.seq, meta: d.meta }
    persist.markDirty(d.dirty)
    emit()
  }
  return result
}

function own(t) {
  if (!draft.owned.has(t)) {
    draft.tables[t] = draft.tables[t].slice()
    draft.owned.add(t)
  }
  draft.dirty.add('t:' + t)
  const arr = draft.tables[t]
  idCache.delete(arr)
  return arr
}

function nextId(t) {
  draft.seq[t] = (draft.seq[t] || 0) + 1
  draft.dirty.add('seq')
  return draft.seq[t]
}

export function setMeta(updater) {
  return transaction(() => {
    draft.meta = updater(draft.meta)
    draft.dirty.add('meta')
  })
}

export function updateSettings(patch) {
  setMeta((m) => ({ ...m, settings: { ...(m.settings || {}), ...patch } }))
}

export function withoutAudit(fn) {
  const prev = auditOn
  auditOn = false
  try {
    return fn()
  } finally {
    auditOn = prev
  }
}

// ---------- Turga keltirish ----------
function fail(col, msg) {
  throw new DbError(`«${col.label}»: ${msg}`, { field: col.name })
}

function coerce(col, v) {
  if (v === undefined || v === null || v === '') return null
  switch (col.kind) {
    case 'int': {
      const n = typeof v === 'number' ? v : Number(String(v).replace(/\s/g, ''))
      if (!Number.isInteger(n)) fail(col, 'butun son kiriting')
      if (Math.abs(n) > col.intMax) fail(col, 'son juda katta')
      return n
    }
    case 'num': {
      const n = typeof v === 'number' ? v : Number(String(v).replace(/[\s\u00a0]/g, '').replace(',', '.'))
      if (!Number.isFinite(n)) fail(col, 'son kiriting')
      const f = 10 ** col.scale
      const r = Math.round(n * f) / f
      if (Math.abs(r) >= 10 ** (col.precision - col.scale)) fail(col, 'son juda katta')
      return r
    }
    case 'bool':
      return v === true || v === 'true' || v === 1 || v === '1'
    case 'str': {
      const s = String(v).trim()
      if (!s) return null
      if (s.length > col.len) fail(col, `ko'pi bilan ${col.len} ta belgi bo'lsin`)
      return s
    }
    case 'text': {
      const s = String(v).trim()
      return s || null
    }
    case 'date': {
      const s = String(v).slice(0, 10)
      if (!isISODate(s)) fail(col, "sana noto'g'ri")
      return s
    }
    case 'time': {
      const m = String(v).match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/)
      if (!m || +m[1] > 23 || +m[2] > 59) fail(col, "vaqt noto'g'ri (SS:DD)")
      return `${m[1].padStart(2, '0')}:${m[2]}`
    }
    case 'ts': {
      const d = new Date(v)
      if (Number.isNaN(d.getTime())) fail(col, "vaqt noto'g'ri")
      return d.toISOString()
    }
    case 'json':
      return JSON.parse(JSON.stringify(v))
    default:
      return v
  }
}

function buildRow(def, values, old) {
  const row = {}
  for (const col of def.columns) {
    let v = values[col.name]
    if (!old && (v === undefined || v === '' || v === null) && !col.serial) {
      if (col.defaultNow) v = new Date().toISOString()
      else if (col.defaultValue !== undefined) v = col.defaultValue
    }
    let c = coerce(col, v)
    // DEFAULT qiymati bor ustun bo'sh qolmasin (holat, balans va h.k.)
    if (c === null && old && col.defaultValue !== undefined) c = col.defaultValue
    row[col.name] = c
  }
  return row
}

const sameVal = (a, b) => (a === b) || (a != null && b != null && typeof a === 'object' && JSON.stringify(a) === JSON.stringify(b))
const keyOf = (v) => (typeof v === 'string' ? v.toLowerCase() : v)

function validate(def, row, old) {
  for (const col of def.columns) {
    const v = row[col.name]
    if (v == null) {
      if ((col.nn || col.pk) && !col.serial) throw new DbError(`«${col.label}» to'ldirilishi shart`, { field: col.name })
      continue
    }
    if (col.enum && !col.enum.includes(v)) fail(col, `ruxsat etilmagan qiymat (${v})`)
    if (col.min != null && v < col.min) fail(col, `kamida ${col.min} bo'lsin`)
    if (col.max != null && v > col.max) fail(col, `ko'pi bilan ${col.max} bo'lsin`)
    if (col.fk && !(old && old[col.name] === v) && !find(col.fk, v)) fail(col, "tanlangan yozuv topilmadi")
  }
  for (const ch of def.checks) {
    if (!ch.test(row)) throw new DbError(ch.message, { field: ch.field })
  }
  for (const cols of def.uniques) {
    if (cols.some((c) => row[c] == null)) continue
    const keys = cols.map((c) => keyOf(row[c]))
    const clash = rows(def.name).find((r) => r !== old && cols.every((c, i) => keyOf(r[c]) === keys[i]))
    if (clash) {
      const msg = UNIQUE_MSG[`${def.name}:${cols.join(',')}`] || `«${def.col[cols[0]].label}» takrorlanmasligi kerak`
      throw new DbError(msg, { field: cols.length === 1 ? cols[0] : cols[cols.length - 1], code: 'unique' })
    }
  }
}

// ---------- CRUD ----------
export function insert(t, values = {}, opts = {}) {
  return transaction(() => {
    const def = TABLE[t]
    if (!def) throw new Error(`Noma'lum jadval: ${t}`)
    const row = buildRow(def, values, null)
    if (def.serial) {
      if (row.id == null) row.id = nextId(t)
      else {
        if (find(t, row.id)) throw new DbError(`${def.one} #${row.id} allaqachon bor`, { code: 'unique' })
        if (row.id > (draft.seq[t] || 0)) {
          draft.seq[t] = row.id
          draft.dirty.add('seq')
        }
      }
    }
    validate(def, row, null)
    own(t).push(row)
    if (!opts.silent) audit('insert', t, row, null, row)
    return row
  })
}

function applyUpdate(t, index, patch, opts) {
  const def = TABLE[t]
  const old = rows(t)[index]
  const row = buildRow(def, { ...old, ...patch }, old)
  if (def.serial) row.id = old.id
  validate(def, row, old)
  const changed = def.columns.map((c) => c.name).filter((k) => !sameVal(old[k], row[k]))
  if (!changed.length) return old
  own(t)[index] = row
  if (!opts.silent) {
    const pick = (o) => Object.fromEntries(changed.map((k) => [k, o[k]]))
    audit('update', t, row, pick(old), pick(row))
  }
  return row
}

export function update(t, id, patch = {}, opts = {}) {
  return transaction(() => {
    const i = indexMap(t).get(Number(id))
    if (i == null) throw new DbError(`${TABLE[t].one} topilmadi`, { code: 'notfound' })
    return applyUpdate(t, i, patch, opts)
  })
}

export function updateWhere(t, pred, patch = {}, opts = {}) {
  return transaction(() => {
    let n = 0
    rows(t).forEach((r, i) => {
      if (pred(r)) {
        applyUpdate(t, i, typeof patch === 'function' ? patch(r) : patch, opts)
        n++
      }
    })
    return n
  })
}

/** O'chirishga to'sqinlik qiladigan bog'lanishlar */
export function blockersOf(t, id) {
  const out = []
  for (const ref of REFS[t]) {
    if (ref.cascade) continue
    let n = 0
    for (const r of rows(ref.table)) if (r[ref.column] === id) n++
    if (n) out.push({ table: ref.table, column: ref.column, count: n })
  }
  return out
}

function removeRow(t, row, opts) {
  const def = TABLE[t]
  if (def.serial) {
    const blockers = blockersOf(t, row.id)
    if (blockers.length) {
      const list = blockers.map((b) => `${TABLE[b.table].label.toLowerCase()} — ${b.count} ta`).join(', ')
      throw new DbError(`«${describe(t, row)}» o'chirilmaydi, unga bog'langan yozuvlar bor: ${list}.`, { code: 'restrict', table: t, details: blockers })
    }
    for (const ref of REFS[t]) {
      if (!ref.cascade) continue
      for (const child of rows(ref.table).filter((r) => r[ref.column] === row.id)) removeRow(ref.table, child, opts)
    }
  }
  const arr = own(t)
  const i = arr.indexOf(row)
  if (i < 0) return
  arr.splice(i, 1)
  if (!opts.silent) audit('delete', t, row, row, null)
}

export function remove(t, id, opts = {}) {
  return transaction(() => {
    const row = find(t, id)
    if (!row) throw new DbError(`${TABLE[t].one} topilmadi`, { code: 'notfound' })
    removeRow(t, row, opts)
    return row
  })
}

export function removeWhere(t, pred, opts = {}) {
  return transaction(() => {
    const list = rows(t).filter(pred)
    for (const r of list) removeRow(t, r, opts)
    return list.length
  })
}

function describe(t, row) {
  return row.full_name || row.name || row.title || row.certificate_no || `${TABLE[t].one} #${row.id ?? ''}`.trim()
}

// ---------- Amallar jurnali ----------
function scrub(obj) {
  if (!obj) return null
  if ('password_hash' in obj) return { ...obj, password_hash: '••••••' }
  return obj
}

function audit(action, t, row, oldData, newData) {
  if (!auditOn || t === 'audit_logs') return
  const arr = own('audit_logs')
  arr.push({
    id: nextId('audit_logs'),
    user_id: actor != null && find('users', actor) ? actor : null,
    action,
    table_name: t,
    record_id: row.id ?? row.student_id ?? 0,
    old_data: scrub(oldData),
    new_data: scrub(newData),
    created_at: new Date().toISOString(),
  })
  if (arr.length > AUDIT_MAX) arr.splice(0, arr.length - AUDIT_KEEP)
}

export function clearAudit() {
  transaction(() => {
    const arr = own('audit_logs')
    arr.length = 0
  })
}

// ---------- Yuklash, almashtirish, import ----------
function allKeys() {
  return ['meta', 'seq', ...TABLES.map((d) => 't:' + d.name)]
}

function normalizeLoaded(data) {
  const base = emptyState()
  const tables = {}
  const seq = {}
  for (const d of TABLES) {
    const list = Array.isArray(data.tables?.[d.name]) ? data.tables[d.name] : []
    tables[d.name] = list
    if (d.serial) {
      const maxId = list.reduce((m, r) => Math.max(m, Number(r.id) || 0), 0)
      seq[d.name] = Math.max(Number(data.seq?.[d.name]) || 0, maxId)
    }
  }
  const meta = { ...base.meta, ...(data.meta || {}) }
  meta.settings = { ...(meta.settings || {}) }
  meta.lessonsUntil = { ...(meta.lessonsUntil || {}) }
  return { tables, seq, meta }
}

let initPromise = null
export function initStore() {
  if (!initPromise) {
    initPromise = (async () => {
      await persist.init(() => state)
      const data = await persist.readKeys(allKeys())
      const has = !!data.meta
      if (has) {
        state = normalizeLoaded({
          meta: data.meta,
          seq: data.seq,
          tables: Object.fromEntries(TABLES.map((d) => [d.name, data['t:' + d.name]])),
        })
      }
      persist.onExternalChange(async (keys) => {
        const fresh = await persist.readKeys(keys)
        const next = { tables: { ...state.tables }, seq: { ...state.seq }, meta: state.meta }
        for (const k of keys) {
          if (k === 'meta' && fresh.meta) next.meta = normalizeLoaded({ meta: fresh.meta }).meta
          else if (k === 'seq' && fresh.seq) next.seq = { ...next.seq, ...fresh.seq }
          else if (k.startsWith('t:') && next.tables[k.slice(2)]) next.tables[k.slice(2)] = Array.isArray(fresh[k]) ? fresh[k] : []
        }
        state = next
        emit()
      })
      return { hasData: has, backend: persist.backendName() }
    })()
  }
  return initPromise
}

/** Tashqaridan (server bazasidan) o'qilgan holatni saqlamasdan o'rnatadi */
export function loadState(data) {
  if (draft) throw new Error('Tranzaksiya paytida holatni almashtirib bo‘lmaydi')
  state = normalizeLoaded(data)
  emit()
}

/**
 * Serverdan kelgan o'zgarishlarni qo'llaydi (jonli yangilanish).
 * changes: [{ table, upserts: [qator], deletes: [{ pk... }] }], meta: yangi meta (bo'lsa)
 */
export function applyRemote({ changes = [], meta } = {}) {
  if (draft) throw new Error('Tranzaksiya paytida tashqi o‘zgarish qo‘llanmaydi')
  const tables = { ...state.tables }
  for (const ch of changes) {
    const def = TABLE[ch.table]
    if (!def || !tables[ch.table]) continue
    const key = (r) => def.pk.map((c) => r[c]).join('\u0001')
    const del = new Set((ch.deletes || []).map(key))
    const up = new Map((ch.upserts || []).map((r) => [key(r), r]))
    const out = []
    for (const r of tables[ch.table]) {
      const k = key(r)
      if (del.has(k)) continue
      if (up.has(k)) {
        out.push(up.get(k))
        up.delete(k)
      } else out.push(r)
    }
    let sorted = true
    for (const r of up.values()) {
      if (def.serial && out.length && out[out.length - 1].id > r.id) sorted = false
      out.push(r)
    }
    if (!sorted) out.sort((a, b) => a.id - b.id)
    tables[ch.table] = out
  }
  const nextMeta = meta !== undefined ? normalizeLoaded({ meta }).meta : state.meta
  state = { tables, seq: state.seq, meta: nextMeta }
  emit()
}

/** Oldingi holatga qaytaradi (masalan, PostgreSQL'ga yozish muvaffaqiyatsiz bo'lsa) */
export function restoreState(prev) {
  draft = null
  state = prev
  emit()
}

/** Butun holatni almashtiradi (demo, toza boshlash, import) */
export async function replaceState(next) {
  state = normalizeLoaded(next)
  draft = null
  emit()
  await persist.replaceAll(allKeys())
}

/** Bo'sh holatdan boshlab fn ichida yozuvlar qo'shadi va natijani saqlaydi */
export async function rebuild(fn) {
  const prev = state
  state = emptyState()
  try {
    withoutAudit(() => transaction(fn))
  } catch (e) {
    state = prev
    throw e
  }
  const built = state
  await replaceState(built)
}

export function exportData() {
  const s = state
  return {
    app: 'kursxona',
    version: 1,
    exportedAt: new Date().toISOString(),
    meta: s.meta,
    seq: s.seq,
    tables: s.tables,
  }
}

/** JSON zaxira nusxani tekshirib, barcha cheklovlar bilan qayta kiritadi */
export async function importData(json) {
  if (!json || json.app !== 'kursxona' || typeof json.tables !== 'object') {
    throw new DbError("Bu fayl Kursxona zaxira nusxasi emas")
  }
  const order = [...TABLE_ORDER]
  await rebuild(() => {
    draft.meta = { ...emptyState().meta, ...(json.meta || {}) }
    draft.dirty.add('meta')
    for (const t of order) {
      const list = Array.isArray(json.tables[t]) ? json.tables[t] : []
      for (const r of list) {
        try {
          insert(t, r, { silent: true })
        } catch (e) {
          const id = r.id ?? r.student_id ?? '?'
          throw new DbError(`Import xatosi — ${TABLE[t].label}, #${id}: ${e.message}`)
        }
      }
      if (json.seq && TABLE[t].serial && Number(json.seq[t]) > (draft.seq[t] || 0)) {
        draft.seq[t] = Number(json.seq[t])
        draft.dirty.add('seq')
      }
    }
  })
}

export function storageEstimate() {
  try {
    return JSON.stringify(state.tables).length + JSON.stringify(state.meta).length
  } catch {
    return 0
  }
}

export { persist }
