// Server qatlami testlari: PostgreSQL bilan ishlash, buyruqlar navbati, rollback.
// Alohida test bazasi kerak:  createdb kursxona_test
// Baza topilmasa testlar o'tkazib yuboriladi (skip).
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'

import { createPool, loadAll } from '../server/pg.js'
import { createEngine } from '../server/engine.js'
import * as db from '../src/db/store.js'
import { seedDemo } from '../src/db/seed.js'
import { receivePayment } from '../src/logic/finance.js'
import { TABLES } from '../src/db/schema.js'

const DB = process.env.KURSXONA_TEST_DB || 'kursxona_test'
let pool = null
let engine = null
let skip = false

before(async () => {
  pool = createPool({ database: DB, max: 2 })
  try {
    await pool.query('SELECT 1')
  } catch (e) {
    skip = `test bazasi (${DB}) mavjud emas: ${e.message}`
    return
  }
  // Har safar toza sxemadan boshlaymiz
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;')
  engine = createEngine(pool, { log: { error() {} } })
})

after(async () => {
  if (engine) await engine.stop()
  await pool?.end()
})

const sorted = (list) => [...list].sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)))

test('bo‘sh bazada sxema yaratiladi', async (t) => {
  if (skip) return t.skip(skip)
  const info = await engine.start()
  assert.equal(info.created, true)
  assert.equal(info.hasData, false)
  const r = await pool.query("SELECT count(*)::int AS n FROM information_schema.tables WHERE table_schema = 'public'")
  assert.equal(r.rows[0].n, TABLES.length + 2) // + app_meta, app_sessions
  const fk = await pool.query("SELECT count(*)::int AS n FROM information_schema.table_constraints WHERE constraint_type = 'FOREIGN KEY'")
  assert.equal(fk.rows[0].n, 53 + 1) // + app_sessions.user_id
})

test('demo ma’lumotlar bazaga yoziladi va aynan qayta o‘qiladi', async (t) => {
  if (skip) return t.skip(skip)
  await engine.runExclusive(null, () => seedDemo())
  const mem = engine.getState()
  const fromDb = await loadAll(pool)
  for (const def of TABLES) {
    assert.deepEqual(sorted(fromDb.tables[def.name]), sorted(mem.tables[def.name]), `jadval: ${def.name}`)
  }
  assert.deepEqual(fromDb.meta, JSON.parse(JSON.stringify(mem.meta)))
  assert.ok(mem.tables.students.length > 10)
})

test('buyruq bazaga yoziladi, xato bo‘lsa hech narsa o‘zgarmaydi', async (t) => {
  if (skip) return t.skip(skip)
  const student = db.rows('students')[0]
  const before = (await pool.query('SELECT count(*)::int AS n FROM payments')).rows[0].n
  const { result, diff } = await engine.run(1, () =>
    receivePayment({ student_id: student.id, amount: 150000, method: 'naqd', received_by: 1 }),
  )
  assert.ok(result.id)
  assert.ok(diff.changes.some((c) => c.table === 'payments'))
  const r = await pool.query('SELECT amount, paid_at FROM payments WHERE id = $1', [result.id])
  assert.equal(r.rows[0].amount, 150000)
  assert.equal(r.rows[0].paid_at, result.paid_at)
  const audit = await pool.query("SELECT user_id FROM audit_logs WHERE table_name = 'payments' AND record_id = $1", [result.id])
  assert.equal(audit.rows[0].user_id, 1, 'amallar jurnalida kim bajargani yoziladi')

  // Biznes qoidasi xatosi — bazaga hech narsa yozilmaydi
  const stateBefore = engine.getState()
  await assert.rejects(engine.run(1, () => receivePayment({ student_id: student.id, amount: 0, method: 'naqd' })), /noldan katta/)
  assert.equal(engine.getState(), stateBefore)
  const after = (await pool.query('SELECT count(*)::int AS n FROM payments')).rows[0].n
  assert.equal(after, before + 1)
})

test('PostgreSQL rad etsa, xotiradagi holat ham orqaga qaytadi', async (t) => {
  if (skip) return t.skip(skip)
  const stateBefore = engine.getState()
  // NUL belgisini PostgreSQL matnda qabul qilmaydi, brauzer qatlami esa o'tkazib yuboradi
  await assert.rejects(engine.run(1, () => db.insert('branches', { name: 'Yomon\u0000filial' })), /saqlab bo'lmadi/)
  assert.equal(engine.getState(), stateBefore)
  assert.ok(!db.rows('branches').some((b) => b.name.startsWith('Yomon')))
  // Navbat to'xtab qolmaydi
  const { result } = await engine.run(1, () => db.insert('branches', { name: 'Yangi filial' }))
  const r = await pool.query('SELECT name FROM branches WHERE id = $1', [result.id])
  assert.equal(r.rows[0].name, 'Yangi filial')
})

test('o‘chirish va CASCADE bazada ham ishlaydi; qayta ishga tushganda holat bir xil', async (t) => {
  if (skip) return t.skip(skip)
  const group = db.rows('groups').find((g) => db.rows('group_schedules').some((s) => s.group_id === g.id))
  const schedIds = db.rows('group_schedules').filter((s) => s.group_id === group.id).map((s) => s.id)
  await engine.run(1, () => db.removeWhere('group_schedules', (s) => s.group_id === group.id))
  const r = await pool.query('SELECT count(*)::int AS n FROM group_schedules WHERE id = ANY($1)', [schedIds])
  assert.equal(r.rows[0].n, 0)

  // Ketma-ketlik (seq) saqlanadi: o'chirilgan ID qayta ishlatilmaydi
  const seqBefore = engine.getState().seq.group_schedules
  const fresh = await loadAll(pool)
  assert.equal(fresh.seq.group_schedules, seqBefore)
  for (const def of TABLES) {
    assert.deepEqual(sorted(fresh.tables[def.name]), sorted(engine.getState().tables[def.name]), `jadval: ${def.name}`)
  }
})

test('parallel buyruqlar navbat bilan bajariladi', async (t) => {
  if (skip) return t.skip(skip)
  const student = db.rows('students')[1]
  const before = db.rows('payments').length
  await Promise.all(
    Array.from({ length: 10 }, () =>
      engine.run(1, () => receivePayment({ student_id: student.id, amount: 10000, method: 'naqd', received_by: 1 })),
    ),
  )
  assert.equal(db.rows('payments').length, before + 10)
  const r = await pool.query('SELECT count(*)::int AS n FROM payments')
  assert.equal(r.rows[0].n, before + 10)
})
