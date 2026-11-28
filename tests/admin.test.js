// Butun baza bilan ishlash: zaxira, tiklash, demo, tozalash (kursxona_test_admin bazasi).
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { testPool } from './helpers/pgtest.js'
import { createServer } from '../server/index.js'
import * as db from '../src/db/store.js'
import { seedDemo } from '../src/db/seed.js'
import { TABLES } from '../src/db/schema.js'

let app = null
let base = ''
let skip = false
let backupDir = ''

before(async () => {
  const { pool, reason } = await testPool('admin')
  if (!pool) {
    skip = reason
    return
  }
  backupDir = await mkdtemp(path.join(tmpdir(), 'kx-backup-'))
  app = await createServer({ pool, distDir: '/nonexistent', backupDir, log: { error() {} }, maintain: false })
  await app.engine.runExclusive(null, () => seedDemo())
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r))
  base = `http://127.0.0.1:${app.server.address().port}`
})

after(async () => {
  if (!app) return
  await app.close()
  await app.pool.end()
  await rm(backupDir, { recursive: true, force: true })
})

async function post(path_, body, cookie) {
  const r = await fetch(base + path_, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: JSON.stringify(body ?? {}) })
  const text = await r.text()
  let json = null
  try {
    json = JSON.parse(text)
  } catch {
    /* matn */
  }
  return { status: r.status, text, json }
}
async function login(phone, password) {
  const r = await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone, password }) })
  assert.equal(r.status, 200, `${phone} kira olmadi`)
  return r.headers.get('set-cookie').split(';')[0]
}
const session = async (cookie) => (await fetch(base + '/api/session', { headers: cookie ? { Cookie: cookie } : {} })).json()

test('faqat administrator: kirmagan — 401, menejer — 403', async (t) => {
  if (skip) return t.skip(skip)
  assert.equal((await post('/api/admin/backup', { format: 'json' })).status, 401)
  const m = await login('+998900000002', 'menejer123')
  for (const p of ['/api/admin/backup', '/api/admin/restore', '/api/admin/demo', '/api/admin/wipe']) {
    assert.equal((await post(p, {}, m)).status, 403, p)
  }
})

test('zaxira (JSON) to‘liq: barcha jadvallar va parol xeshlari; SQL ham beriladi', async (t) => {
  if (skip) return t.skip(skip)
  const a = await login('+998900000001', 'admin123')
  const r = await post('/api/admin/backup', { format: 'json' }, a)
  assert.equal(r.status, 200)
  const data = JSON.parse(r.text)
  assert.equal(data.app, 'kursxona')
  for (const def of TABLES) assert.equal(data.tables[def.name].length, db.rows(def.name).length, def.name)
  assert.ok(data.tables.users.every((u) => /^scrypt\$/.test(u.password_hash)))
  const sql = await post('/api/admin/backup', { format: 'sql' }, a)
  assert.match(sql.text, /CREATE TABLE students/)
  assert.match(sql.text, /INSERT INTO payments/)
  const schema = await post('/api/admin/backup', { format: 'schema' }, a)
  assert.ok(!schema.text.includes('INSERT INTO'))
})

test('noto‘g‘ri yoki to‘liq bo‘lmagan zaxira rad etiladi, baza o‘zgarmaydi', async (t) => {
  if (skip) return t.skip(skip)
  const a = await login('+998900000001', 'admin123')
  const before = db.rows('payments').length
  assert.equal((await post('/api/admin/restore', { data: { foo: 1 } }, a)).status, 422)
  const full = JSON.parse((await post('/api/admin/backup', { format: 'json' }, a)).text)
  const noHash = structuredClone(full)
  for (const u of noHash.tables.users) u.password_hash = null
  const r = await post('/api/admin/restore', { data: noHash }, a)
  assert.equal(r.status, 422)
  assert.match(r.json.error, /parollar/)
  // Buzilgan ma'lumot (FK) — import xatosi, eski holat qoladi
  const broken = structuredClone(full)
  broken.tables.payments[0].student_id = 999999
  const b = await post('/api/admin/restore', { data: broken }, a)
  assert.equal(b.status, 422)
  assert.equal(db.rows('payments').length, before)
  assert.equal((await session(a)).user?.phone, '+998900000001', 'muvaffaqiyatsiz tiklashda sessiya yopilmaydi')
})

test('tiklash: avval avtomatik zaxira, keyin almashtirish; hamma tizimdan chiqadi', async (t) => {
  if (skip) return t.skip(skip)
  const a = await login('+998900000001', 'admin123')
  const k = await login('+998900000003', 'kassir123')
  const backup = JSON.parse((await post('/api/admin/backup', { format: 'json' }, a)).text)
  backup.meta.settings.centerName = 'Tiklangan markaz'
  const roomsBefore = db.rows('rooms').length
  // Hozirgi holatga bitta xona qo'shamiz — tiklashdan keyin yo'qolishi kerak
  await app.engine.run(1, () => db.insert('rooms', { branch_id: 1, name: 'Vaqtinchalik', capacity: 5 }))
  const r = await post('/api/admin/restore', { data: backup }, a)
  assert.equal(r.status, 200, r.text)
  assert.match(r.json.autoBackup, /^avto-.*-tiklash\.json$/)
  const files = await readdir(backupDir)
  assert.ok(files.includes(r.json.autoBackup))
  const saved = JSON.parse(await readFile(path.join(backupDir, r.json.autoBackup), 'utf8'))
  assert.ok(saved.tables.rooms.some((x) => x.name === 'Vaqtinchalik'), 'avto-zaxirada tiklashdan oldingi holat bor')

  assert.equal(db.rows('rooms').length, roomsBefore)
  assert.equal(db.getSettings().centerName, 'Tiklangan markaz')
  const pg = await app.pool.query("SELECT value FROM app_meta WHERE key = 'meta'")
  assert.equal(pg.rows[0].value.settings.centerName, 'Tiklangan markaz')
  assert.equal((await session(a)).user, null, 'admin sessiyasi yopildi')
  assert.equal((await session(k)).user, null, 'kassir sessiyasi yopildi')
  await login('+998900000001', 'admin123')
})

test('tozalash: tasdiqsiz — yo‘q; tasdiq bilan — bo‘sh tizim; so‘ng sozlash oynasidan demo', async (t) => {
  if (skip) return t.skip(skip)
  const a = await login('+998900000001', 'admin123')
  assert.equal((await post('/api/admin/wipe', { confirm: 'ha' }, a)).status, 422)
  assert.ok(db.rows('users').length > 0)
  // Tizim sozlangan paytda kirishsiz sozlash yo'llari yopiq
  assert.equal((await post('/api/setup/demo', {})).status, 409)
  assert.equal((await post('/api/setup/restore', { data: {} })).status, 409)

  const w = await post('/api/admin/wipe', { confirm: "o'chirish" }, a)
  assert.equal(w.status, 200, w.text)
  assert.match(w.json.autoBackup, /tozalash/)
  const s = await session()
  assert.equal(s.setupNeeded, true)
  for (const def of TABLES) assert.equal(db.rows(def.name).length, 0, def.name)
  assert.equal((await app.pool.query('SELECT count(*)::int AS n FROM users')).rows[0].n, 0)

  const d = await post('/api/setup/demo', {})
  assert.equal(d.status, 200, d.text)
  assert.equal(d.json.autoBackup, null, 'bo‘sh bazadan zaxira olinmaydi')
  assert.equal((await session()).demo, true)
  await login('+998900000001', 'admin123')
})

test('bo‘sh tizimda zaxiradan tiklash (sozlash oynasi)', async (t) => {
  if (skip) return t.skip(skip)
  const a = await login('+998900000001', 'admin123')
  const backup = JSON.parse((await post('/api/admin/backup', { format: 'json' }, a)).text)
  assert.equal((await post('/api/admin/wipe', { confirm: "O'CHIRISH" }, a)).status, 200)
  const r = await post('/api/setup/restore', { data: backup })
  assert.equal(r.status, 200, r.text)
  assert.equal(db.rows('students').length, backup.tables.students.length)
  await login('+998900000003', 'kassir123')
})
