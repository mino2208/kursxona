// Jonli oqim (GET /api/events): haqiqiy HTTP server + PostgreSQL (kursxona_test_stream bazasi).
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'

import { testPool } from './helpers/pgtest.js'
import { createServer } from '../server/index.js'
import * as db from '../src/db/store.js'
import { seedDemo } from '../src/db/seed.js'
import { receivePayment } from '../src/logic/finance.js'

let app = null
let base = ''
let skip = false

before(async () => {
  const { pool, reason } = await testPool('stream')
  if (!pool) {
    skip = reason
    return
  }
  app = await createServer({ pool, distDir: '/nonexistent', log: { error() {} }, maintain: false })
  await app.engine.runExclusive(null, () => seedDemo())
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r))
  base = `http://127.0.0.1:${app.server.address().port}`
})

after(async () => {
  if (!app) return
  await app.close()
  await app.pool.end()
})

async function login(phone, password) {
  const res = await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone, password }) })
  assert.equal(res.status, 200)
  return res.headers.get('set-cookie').split(';')[0]
}

/** SSE oqimini o'qiydi: next(nomi, ms) — keyingi hodisani kutadi */
async function open(cookie) {
  const ac = new AbortController()
  const res = await fetch(base + '/api/events', { headers: { Cookie: cookie, 'Accept-Encoding': 'gzip' }, signal: ac.signal })
  assert.equal(res.status, 200)
  assert.equal(res.headers.get('content-encoding'), 'gzip')
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
  let buf = ''
  const queue = []
  let ended = false
  const pump = (async () => {
    try {
      for (;;) {
        const { value, done } = await reader.read()
        if (done) break
        buf += value
        let i
        while ((i = buf.indexOf('\n\n')) >= 0) {
          const block = buf.slice(0, i)
          buf = buf.slice(i + 2)
          const ev = /^event: (.+)$/m.exec(block)?.[1]
          const data = /^data: (.+)$/m.exec(block)?.[1]
          if (ev) queue.push({ event: ev, data: data ? JSON.parse(data) : null })
        }
      }
    } catch {
      /* uzildi */
    }
    ended = true
  })()
  async function next(ms = 3000) {
    const t0 = Date.now()
    while (!queue.length) {
      if (ended) return null
      if (Date.now() - t0 > ms) return undefined
      await new Promise((r) => setTimeout(r, 10))
    }
    return queue.shift()
  }
  return { next, close: () => ac.abort(), pump, isEnded: () => ended }
}

test('kirmagan foydalanuvchi oqimga ulana olmaydi', async (t) => {
  if (skip) return t.skip(skip)
  const res = await fetch(base + '/api/events')
  assert.equal(res.status, 401)
})

test('ulanishda snapshot: har kim o‘ziga ruxsat etilganini oladi', async (t) => {
  if (skip) return t.skip(skip)
  const admin = await open(await login('+998900000001', 'admin123'))
  const s1 = await admin.next()
  assert.equal(s1.event, 'snapshot')
  assert.equal(s1.data.tables.students.length, db.rows('students').length)
  assert.ok(!JSON.stringify(s1.data).includes('scrypt$'))

  const student = await open(await login('+998900000010', 'talaba123'))
  const s2 = await student.next()
  assert.equal(s2.data.tables.students.length, 1)
  assert.equal(s2.data.tables.leads.length, 0)
  admin.close()
  student.close()
})

test('to‘lov kiritilsa: kassir va admin darhol ko‘radi, o‘qituvchiga moliya bormaydi', async (t) => {
  if (skip) return t.skip(skip)
  const admin = await open(await login('+998900000001', 'admin123'))
  const cashier = await open(await login('+998900000003', 'kassir123'))
  const teacher = await open(await login('+998900000004', 'ustoz123'))
  for (const c of [admin, cashier, teacher]) assert.equal((await c.next()).event, 'snapshot')

  // Kassir filialidagi, o'qituvchining guruhida o'qiydigan o'quvchi
  const tId = db.rows('employees').find((e) => e.user_id === db.rows('users').find((u) => u.phone === '+998900000004').id).id
  const groupIds = new Set(db.rows('groups').filter((g) => g.teacher_id === tId).map((g) => g.id))
  const st = db.rows('students').find((s) => s.branch_id === 1 && db.rows('enrollments').some((e) => e.student_id === s.id && groupIds.has(e.group_id)))
  const { result } = await app.engine.run(1, () => receivePayment({ student_id: st.id, amount: 77000, method: 'naqd', received_by: 1 }))

  // Oldingi hodisalar ham kelishi mumkin (masalan, boshqalar kirganda last_login_at) — to'lovni qidiramiz
  for (const c of [admin, cashier]) {
    let found = false
    for (let ev = await c.next(); ev; ev = await c.next(800)) {
      assert.equal(ev.event, 'diff')
      const pay = ev.data.changes.find((ch) => ch.table === 'payments')
      if (pay?.upserts.some((p) => p.id === result.id && p.amount === 77000)) found = true
    }
    assert.ok(found, 'to‘lov jonli yetib keldi')
  }
  for (let ev = await teacher.next(800); ev; ev = await teacher.next(800)) {
    assert.equal(ev.event, 'diff')
    assert.ok(!ev.data.changes.some((ch) => ['payments', 'invoices', 'audit_logs'].includes(ch.table)), 'o‘qituvchiga moliya va jurnal bormaydi')
  }
  for (const c of [admin, cashier, teacher]) c.close()
})

test('chiqish (logout) qilinsa shu sessiyaning ochiq oqimi yopiladi', async (t) => {
  if (skip) return t.skip(skip)
  const cookie = await login('+998900000003', 'kassir123')
  const s = await open(cookie)
  assert.equal((await s.next()).event, 'snapshot')
  await fetch(base + '/api/logout', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: '{}' })
  const ev = await s.next()
  assert.equal(ev.event, 'logout')
  assert.equal(await s.next(1000), null, 'oqim yopildi')
})

test('foydalanuvchi bloklansa oqim yopiladi', async (t) => {
  if (skip) return t.skip(skip)
  const s = await open(await login('+998900000004', 'ustoz123'))
  assert.equal((await s.next()).event, 'snapshot')
  const u = db.rows('users').find((x) => x.phone === '+998900000004')
  await app.engine.run(1, () => db.update('users', u.id, { is_active: false }))
  assert.equal((await s.next()).event, 'logout')
  await app.engine.run(1, () => db.update('users', u.id, { is_active: true }))
})

test('butun baza almashtirilsa (import/demo) yangi snapshot keladi', async (t) => {
  if (skip) return t.skip(skip)
  const s = await open(await login('+998900000001', 'admin123'))
  assert.equal((await s.next()).event, 'snapshot')
  await app.engine.runExclusive(null, () => seedDemo())
  // Qayta yaratishda sessiyalar ham o'chadi (TRUNCATE ... CASCADE) — shuning uchun logout yoki snapshot
  const ev = await s.next(5000)
  assert.ok(ev && ['snapshot', 'logout'].includes(ev.event), `kutilgan: snapshot/logout, keldi: ${ev?.event}`)
  s.close()
})
