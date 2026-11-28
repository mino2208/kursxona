// Yozuv buyruqlari (POST /api/cmd): ruxsatlar, yozish doirasi, huquqni oshirishga qarshi himoya.
// Haqiqiy HTTP server + PostgreSQL (kursxona_test_cmd bazasi), demo ma'lumotlar.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'

import { testPool } from './helpers/pgtest.js'
import { createServer } from '../server/index.js'
import * as db from '../src/db/store.js'
import { seedDemo } from '../src/db/seed.js'

let app = null
let base = ''
let skip = false

before(async () => {
  const { pool, reason } = await testPool('cmd')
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
  assert.equal(res.status, 200, `${phone} kira olmadi`)
  const cookie = res.headers.get('set-cookie').split(';')[0]
  const call = async (path, body) => {
    const r = await fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify(body) })
    let json = null
    try {
      json = await r.json()
    } catch {
      /* bo'sh */
    }
    return { status: r.status, json }
  }
  const cmd = (name, args) => call('/api/cmd', { name, args })
  return { cookie, cmd, call }
}
const ADMIN = ['+998900000001', 'admin123']
const MANAGER = ['+998900000002', 'menejer123']
const CASHIER = ['+998900000003', 'kassir123']
const TEACHER = ['+998900000004', 'ustoz123']
const STUDENT = ['+998900000010', 'talaba123']

const user = (phone) => db.rows('users').find((u) => u.phone === phone)
const pgCount = async (table, where = 'true', params = []) => (await app.pool.query(`SELECT count(*)::int AS n FROM ${table} WHERE ${where}`, params)).rows[0].n

test('kirmagan foydalanuvchi va noma’lum buyruqlar rad etiladi', async (t) => {
  if (skip) return t.skip(skip)
  const r = await fetch(base + '/api/cmd', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'crud.save', args: {} }) })
  assert.equal(r.status, 401)
  const a = await login(...ADMIN)
  for (const name of ['yoq.buyruq', 'constructor', '__proto__', 'toString']) assert.equal((await a.cmd(name, {})).status, 404, name)
  // Ro'yxatda bo'lmagan jadval (foydalanuvchilar, to'lovlar) oddiy CRUD orqali o'zgarmaydi
  for (const table of ['users', 'payments', 'students', 'audit_logs', '__proto__']) {
    assert.equal((await a.cmd('crud.save', { table, values: { name: 'x' } })).status, 403, table)
  }
})

test('administrator: oddiy CRUD ishlaydi, natija va seq qaytadi, bazaga yoziladi', async (t) => {
  if (skip) return t.skip(skip)
  const a = await login(...ADMIN)
  const r = await a.cmd('crud.save', { table: 'rooms', values: { branch_id: 1, name: 'Sinov xonasi', capacity: 9, is_active: true } })
  assert.equal(r.status, 200, JSON.stringify(r.json))
  assert.ok(r.json.result.id && typeof r.json.seq === 'number')
  assert.equal(await pgCount('rooms', 'id = $1', [r.json.result.id]), 1)
  const u = await a.cmd('crud.save', { table: 'rooms', id: r.json.result.id, values: { capacity: 15 } })
  assert.equal(u.json.result.capacity, 15)
  assert.equal(u.json.result.name, 'Sinov xonasi', 'yuborilmagan maydonlar o‘zgarmaydi')
  const d = await a.cmd('crud.delete', { table: 'rooms', id: r.json.result.id })
  assert.equal(d.status, 200)
  assert.equal(await pgCount('rooms', 'id = $1', [r.json.result.id]), 0)
  // Biznes xatosi — 422 va maydon nomi
  const bad = await a.cmd('crud.save', { table: 'rooms', values: { branch_id: 1, name: '', capacity: 0 } })
  assert.equal(bad.status, 422)
  assert.ok(bad.json.field)
})

test('kassir: o‘z filiali o‘quvchisiga to‘lov — ha; boshqa filialga — yo‘q; «qabul qildi» sessiyadan', async (t) => {
  if (skip) return t.skip(skip)
  const k = await login(...CASHIER)
  const own = db.rows('students').find((s) => s.branch_id === 1)
  const r = await k.cmd('payments.receive', { student_id: own.id, amount: 50000, method: 'naqd', invoice: 'auto', received_by: 1 })
  assert.equal(r.status, 200, JSON.stringify(r.json))
  assert.equal(r.json.result.received_by, user(CASHIER[0]).id, 'received_by brauzerdan olinmaydi')

  // Faqat 2-filialda o'qiydigan o'quvchi — kassirga ko'rinmaydi
  const groupsB1 = new Set(db.rows('groups').filter((g) => g.branch_id === 1).map((g) => g.id))
  const foreign = db.rows('students').find((s) => s.branch_id === 2 && !db.rows('enrollments').some((e) => e.student_id === s.id && groupsB1.has(e.group_id)))
  const before = await pgCount('payments')
  const f = await k.cmd('payments.receive', { student_id: foreign.id, amount: 50000, method: 'naqd', invoice: 'auto' })
  assert.equal(f.status, 422)
  assert.match(f.json.error, /ruxsat etilmagan/)
  assert.equal(await pgCount('payments'), before, 'bazaga hech narsa yozilmadi')

  // Kassirda guruh/xodim ruxsati yo'q
  assert.equal((await k.cmd('groups.setStatus', { id: 1, status: 'bekor' })).status, 403)
  assert.equal((await k.cmd('employees.delete', { id: 1 })).status, 403)
})

test('o‘qituvchi: o‘z darsi — ha; boshqa guruh, guruhni boshqarish, o‘zini boshqa darsga qo‘yish — yo‘q', async (t) => {
  if (skip) return t.skip(skip)
  const o = await login(...TEACHER)
  const me = db.rows('employees').find((e) => e.user_id === user(TEACHER[0]).id)
  const ownGroup = db.rows('groups').find((g) => g.teacher_id === me.id && g.status === 'faol')
  const ownLesson = db.rows('lessons').find((l) => l.group_id === ownGroup.id && l.status !== 'bekor')
  const roster = db.rows('enrollments').filter((e) => e.group_id === ownGroup.id && ['faol', 'sinov'].includes(e.status))
  const ok = await o.cmd('attendance.save', { lessonId: ownLesson.id, entries: roster.map((e) => ({ student_id: e.student_id, status: 'keldi' })), topic: 'Sinov mavzu' })
  assert.equal(ok.status, 200, JSON.stringify(ok.json))
  assert.equal(db.rows('attendance').find((a) => a.lesson_id === ownLesson.id).marked_by, user(TEACHER[0]).id)

  const foreignGroup = db.rows('groups').find((g) => g.teacher_id !== me.id && !db.rows('lessons').some((l) => l.group_id === g.id && l.teacher_id === me.id))
  const foreignLesson = db.rows('lessons').find((l) => l.group_id === foreignGroup.id)
  assert.equal((await o.cmd('attendance.save', { lessonId: foreignLesson.id, entries: [] })).status, 422)
  // O'zini o'qituvchi qilib boshqa guruhga dars qo'shish — boshqa guruh o'quvchilarini ko'rishga urinish
  const sneaky = await o.cmd('lessons.save', { values: { group_id: foreignGroup.id, lesson_date: '2030-01-01', start_time: '09:00', teacher_id: me.id, status: 'rejada' } })
  assert.notEqual(sneaky.status, 200)
  assert.equal(await pgCount('lessons', "lesson_date = '2030-01-01'"), 0)
  // Guruhni boshqarish o'qituvchiga yopiq
  assert.equal((await o.cmd('groups.setStatus', { id: ownGroup.id, status: 'bekor' })).status, 403)
  assert.equal((await o.cmd('students.save', { values: { full_name: 'X', phone: '+998901234567', branch_id: 1 } })).status, 403)
})

test('o‘quvchi: faqat o‘z javobini yuboradi; boshqa amallar yopiq', async (t) => {
  if (skip) return t.skip(skip)
  const s = await login(...STUDENT)
  const me = db.rows('students').find((x) => x.user_id === user(STUDENT[0]).id)
  const myGroups = new Set(db.rows('enrollments').filter((e) => e.student_id === me.id).map((e) => e.group_id))
  const lessonIds = new Set(db.rows('lessons').filter((l) => myGroups.has(l.group_id)).map((l) => l.id))
  const hw = db.rows('homeworks').find((h) => lessonIds.has(h.lesson_id))
  const other = db.rows('students').find((x) => x.id !== me.id)
  const r = await s.cmd('homeworks.answer', { homeworkId: hw.id, studentId: other.id, answer_text: 'Mening javobim', submitted_at: '2000-01-01T00:00:00.000Z' })
  assert.equal(r.status, 200, JSON.stringify(r.json))
  assert.equal(r.json.result.student_id, me.id, 'boshqa o‘quvchi nomidan yuborib bo‘lmaydi')
  assert.notEqual(r.json.result.submitted_at, '2000-01-01T00:00:00.000Z', 'vaqtni o‘quvchi belgilamaydi')
  // Boshqa guruh vazifasiga javob — ko'rinmaydi
  const foreignHw = db.rows('homeworks').find((h) => !lessonIds.has(h.lesson_id))
  assert.equal((await s.cmd('homeworks.answer', { homeworkId: foreignHw.id, answer_text: 'x' })).status, 422)
  for (const [name, args] of [['crud.save', { table: 'rooms', values: { name: 'x', branch_id: 1, capacity: 1 } }], ['payments.delete', { id: 1 }], ['settings.update', { patch: { centerName: 'X' } }], ['homeworks.grade', { homeworkId: hw.id, scores: {} }]]) {
    assert.equal((await s.cmd(name, args)).status, 403, name)
  }
  // Profil — o'zi uchun mumkin
  const p = await s.cmd('profile.update', { full_name: 'Asilbek Olimov', phone: STUDENT[0] })
  assert.equal(p.status, 200)
  assert.ok(!('password_hash' in p.json.result))
})

test('huquqni oshirishga qarshi: «Foydalanuvchilar» ruxsatli xodim administrator bo‘la olmaydi', async (t) => {
  if (skip) return t.skip(skip)
  const a = await login(...ADMIN)
  const role = await a.cmd('roles.save', { name: 'yordamchi', permissions: ['dashboard', 'users', 'roles'] })
  assert.equal(role.status, 200)
  const nu = await a.cmd('users.save', { values: { full_name: 'Yordamchi Xodim', phone: '+998905550000', password: 'yordam123', role_id: role.json.result.id, is_active: true } })
  assert.equal(nu.status, 200, JSON.stringify(nu.json))
  assert.ok(!('password_hash' in nu.json.result), 'javobda parol xeshi yo‘q')

  const y = await login('+998905550000', 'yordam123')
  const adminRole = db.rows('roles').find((r) => r.permissions.includes('*'))
  // O'ziga administrator rolini berish
  assert.equal((await y.cmd('users.save', { id: nu.json.result.id, values: { full_name: 'Yordamchi Xodim', phone: '+998905550000', role_id: adminRole.id, is_active: true } })).status, 422)
  // O'z roliga '*' qo'shish
  assert.equal((await y.cmd('roles.save', { id: role.json.result.id, name: 'yordamchi', permissions: ['*'] })).status, 422)
  // Administrator rolini o'zgartirish yoki o'chirish
  assert.equal((await y.cmd('roles.save', { id: adminRole.id, name: 'admin', permissions: ['dashboard'] })).status, 422)
  assert.equal((await y.cmd('crud.delete', { table: 'roles', id: adminRole.id })).status, 422)
  // Administrator parolini almashtirish
  assert.equal((await y.cmd('users.setPassword', { id: user(ADMIN[0]).id, password: 'buzildi123' })).status, 422)
  assert.equal((await login(...ADMIN)).cookie.length > 0, true, 'admin paroli o‘zgarmadi')
  // Lekin o'zidan kuchsiz foydalanuvchi yarata oladi (masalan, o'quvchi kabineti roli)
  const studentRole = db.rows('roles').find((r) => r.permissions.includes('cabinet') && !r.permissions.includes('*'))
  const ok = await y.cmd('users.save', { values: { full_name: 'Yangi Talaba', phone: '+998905550001', password: 'talaba123', role_id: studentRole.id, is_active: true } })
  assert.equal(ok.status, 200, JSON.stringify(ok.json))
})

test('oxirgi administrator himoyasi va o‘zini bloklash taqiqi', async (t) => {
  if (skip) return t.skip(skip)
  const a = await login(...ADMIN)
  const me = user(ADMIN[0])
  const r1 = await a.cmd('users.save', { id: me.id, values: { full_name: me.full_name, phone: me.phone, role_id: me.role_id, is_active: false } })
  assert.equal(r1.status, 422)
  const adminRole = db.rows('roles').find((r) => r.permissions.includes('*'))
  const r2 = await a.cmd('roles.save', { id: adminRole.id, name: 'admin', permissions: ['dashboard'] })
  assert.equal(r2.status, 422)
  assert.match(r2.json.error, /administrator/)
  assert.ok(db.rows('roles').find((r) => r.id === adminRole.id).permissions.includes('*'))
})

test('sozlamalar: faqat ruxsati borlar; token tekshiriladi; boshqa buyruq sozlamani o‘zgartira olmaydi', async (t) => {
  if (skip) return t.skip(skip)
  const m = await login(...MANAGER)
  assert.equal((await m.cmd('settings.update', { patch: { centerName: 'Buzilgan' } })).status, 403)
  const a = await login(...ADMIN)
  assert.equal((await a.cmd('settings.update', { patch: { telegramToken: 'notogri' } })).status, 422)
  assert.equal((await a.cmd('settings.update', { patch: { dueDay: 40 } })).status, 422)
  assert.equal((await a.cmd('settings.update', { patch: { centerName: '' } })).status, 422)
  const ok = await a.cmd('settings.update', { patch: { centerName: 'Yangi nom', demo: false, hack: 1 } })
  assert.equal(ok.status, 200)
  assert.equal(db.getSettings().centerName, 'Yangi nom')
  assert.equal(db.getSettings().hack, undefined, 'ruxsat etilmagan kalit yozilmaydi')
  const meta = (await app.pool.query("SELECT value FROM app_meta WHERE key = 'meta'")).rows[0].value
  assert.equal(meta.settings.centerName, 'Yangi nom')
})

test('maydonlar ro‘yxati: hisoblanadigan maydonlar va «kim yaratdi» brauzerdan olinmaydi', async (t) => {
  if (skip) return t.skip(skip)
  const a = await login(...ADMIN)
  const r = await a.cmd('crud.save', { table: 'expenses', values: { branch_id: 1, category_id: db.rows('expense_categories')[0].id, amount: 12000, expense_date: '2026-11-01', description: 'Sinov', created_by: 999, id: 777777 } })
  assert.equal(r.status, 200, JSON.stringify(r.json))
  assert.equal(r.json.result.created_by, user(ADMIN[0]).id)
  assert.notEqual(r.json.result.id, 777777)
  const s = db.rows('students')[3]
  const before = s.balance
  const u = await a.cmd('students.save', { id: s.id, values: { ...s, balance: 99999999 } })
  assert.equal(u.status, 200)
  assert.equal(db.rows('students').find((x) => x.id === s.id).balance, before, 'balansni to‘g‘ridan-to‘g‘ri o‘zgartirib bo‘lmaydi')
})

test('o‘z parolini almashtirish: joriy parol tekshiriladi, boshqa sessiyalar yopiladi', async (t) => {
  if (skip) return t.skip(skip)
  const first = await login(...MANAGER)
  const second = await login(...MANAGER)
  assert.equal((await second.call('/api/password', { current: 'xato', password: 'yangimenejer1' })).status, 422)
  assert.equal((await second.call('/api/password', { current: MANAGER[1], password: '123' })).status, 422)
  const ok = await second.call('/api/password', { current: MANAGER[1], password: 'yangimenejer1' })
  assert.equal(ok.status, 200, JSON.stringify(ok.json))
  // Birinchi sessiya yopildi, joriysi (second) ishlayapti
  assert.equal((await first.cmd('leads.setStatus', { id: 1, status: 'yangi' })).status, 401)
  assert.equal((await second.cmd('leads.setStatus', { id: 1, status: 'yangi' })).status, 200)
  await login(MANAGER[0], 'yangimenejer1')
  // Qaytarib qo'yamiz
  assert.equal((await second.call('/api/password', { current: 'yangimenejer1', password: MANAGER[1] })).status, 200)
})

test('administrator boshqa foydalanuvchi parolini almashtirsa, uning sessiyalari yopiladi', async (t) => {
  if (skip) return t.skip(skip)
  const k = await login(...CASHIER)
  const a = await login(...ADMIN)
  assert.equal((await a.cmd('users.setPassword', { id: user(CASHIER[0]).id, password: 'kassirYangi1' })).status, 200)
  assert.equal((await k.cmd('leads.setStatus', { id: 1, status: 'yangi' })).status, 401)
  await login(CASHIER[0], 'kassirYangi1')
  assert.equal((await a.cmd('users.setPassword', { id: user(CASHIER[0]).id, password: CASHIER[1] })).status, 200)
})

test('Telegram: token bo‘lmasa tushunarli xato; ruxsatsiz — 403', async (t) => {
  if (skip) return t.skip(skip)
  const a = await login(...ADMIN)
  await a.cmd('settings.update', { patch: { telegramToken: '' } })
  const n = await a.cmd('notifications.create', { parent_id: db.rows('parents')[0].id, channel: 'telegram', message: 'Sinov' })
  assert.equal(n.status, 200)
  const r = await a.call('/api/telegram/send', { id: n.json.result.id })
  assert.equal(r.status, 422)
  assert.match(r.json.error, /token/i)
  const o = await login(...TEACHER)
  assert.equal((await o.call('/api/telegram/send', { id: n.json.result.id })).status, 403)
})
