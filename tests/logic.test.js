// Ma'lumotlar qatlami va biznes mantiq testlari:  npm test
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'

import { sha256 } from '../src/lib/sha256.js'
import { addMonths, isoWeekday, eachMonth, monthEnd, today, addDays, diffDays, isISODate } from '../src/lib/dates.js'
import { fmtMoney, normalizePhone, fmtPhone, matches } from '../src/lib/format.js'
import { TABLES, TABLE_ORDER } from '../src/db/schema.js'
import * as db from '../src/db/store.js'
import { seedDemo, seedClean } from '../src/db/seed.js'
import { hashPassword, verifyPassword, authenticate } from '../src/logic/auth.js'
import { allocate, receivePayment, generateInvoices, planInvoices, studentInvoices, unpaidInvoices, deletePayment } from '../src/logic/finance.js'
import { findConflicts, setGroupSchedule, enroll, saveAttendance, lessonRoster, ensureLessonHorizon, ACTIVE_GROUP } from '../src/logic/academic.js'
import { generateSalaries } from '../src/logic/salary.js'
import { convertLead } from '../src/logic/crm.js'
import { fullSQL } from '../src/db/sql.js'

const { rows, find, insert, update, remove, transaction, DbError } = db

test('sha256 Node crypto bilan bir xil', () => {
  for (const s of ['', 'abc', 'Kursxona', "O'quvchi ʻoʼ", 'x'.repeat(1000), '😀 привет']) {
    assert.equal(sha256(s), createHash('sha256').update(s, 'utf8').digest('hex'))
  }
})

test('parol xeshlash', () => {
  const h = hashPassword('admin123')
  assert.ok(verifyPassword('admin123', h))
  assert.ok(!verifyPassword('admin124', h))
  assert.notEqual(hashPassword('admin123'), h, 'tuz har safar boshqacha')
})

test('sana yordamchilari', () => {
  assert.equal(addMonths('2026-01-31', 1), '2026-02-28')
  assert.equal(addMonths('2028-01-31', 1), '2028-02-29')
  assert.equal(isoWeekday('2026-11-23'), 1) // dushanba
  assert.equal(isoWeekday('2026-11-29'), 7) // yakshanba
  assert.deepEqual(eachMonth('2026-10-15', '2027-01-02'), ['2026-10-01', '2026-11-01', '2026-12-01', '2027-01-01'])
  assert.equal(monthEnd('2026-02-10'), '2026-02-28')
  assert.equal(diffDays('2026-03-28', '2026-04-02'), 5)
  assert.ok(isISODate('2026-02-28') && !isISODate('2026-02-30'))
})

test('format', () => {
  assert.equal(fmtMoney(1250000), '1\u00a0250\u00a0000\u00a0so\'m')
  assert.equal(normalizePhone('90 123 45 67'), '+998901234567')
  assert.equal(normalizePhone('+998 (90) 123-45-67'), '+998901234567')
  assert.equal(normalizePhone('12345'), null)
  assert.equal(fmtPhone('+998901234567'), '+998 90 123 45 67')
  assert.ok(matches('Asilbek Olimov +998901234567', 'olim'))
  assert.ok(matches('Asilbek Olimov +998901234567', '90 123'))
  assert.ok(matches("Ulug'bek", 'ulugʻbek'))
})

test('sxema: 29 jadval, topologik tartib', () => {
  assert.equal(TABLES.length, 29)
  assert.equal(TABLE_ORDER.length, 29)
  const pos = Object.fromEntries(TABLE_ORDER.map((t, i) => [t, i]))
  for (const t of TABLES) for (const c of t.columns) if (c.fk) assert.ok(pos[c.fk] < pos[t.name], `${c.fk} < ${t.name}`)
})

test('cheklovlar: NOT NULL, UNIQUE, FK, CHECK, RESTRICT, CASCADE, rollback', async () => {
  await db.replaceState(db.emptyState())
  const b = insert('branches', { name: 'A' })
  assert.throws(() => insert('branches', {}), (e) => e instanceof DbError && e.field === 'name')
  const r = insert('roles', { name: 'admin', permissions: ['*'] })
  assert.throws(() => insert('roles', { name: 'ADMIN' }), (e) => e.code === 'unique')
  assert.throws(() => insert('rooms', { branch_id: 999, name: 'X', capacity: 10 }), (e) => e.field === 'branch_id')
  assert.throws(() => insert('rooms', { branch_id: b.id, name: 'X', capacity: 0 }), (e) => e.field === 'capacity')
  assert.throws(() => insert('rooms', { branch_id: b.id, name: 'X'.repeat(51), capacity: 3 }), (e) => e.field === 'name')
  const room = insert('rooms', { branch_id: b.id, name: '101', capacity: 10 })
  assert.equal(room.is_active, true, 'DEFAULT true')
  assert.throws(() => remove('branches', b.id), (e) => e.code === 'restrict')
  // rollback
  assert.throws(() => transaction(() => {
    insert('rooms', { branch_id: b.id, name: '102', capacity: 5 })
    throw new Error('stop')
  }))
  assert.equal(rows('rooms').length, 1)
  // cascade
  const u = insert('users', { role_id: r.id, full_name: 'A', phone: '+998900000099', password_hash: 'x' })
  const lead = insert('leads', { full_name: 'L', phone: '+998901111111' })
  insert('lead_activities', { lead_id: lead.id, user_id: u.id, activity_type: 'sms' })
  remove('leads', lead.id)
  assert.equal(rows('lead_activities').length, 0)
  // enum
  assert.throws(() => insert('leads', { full_name: 'L', phone: '1', status: 'boshqa' }), (e) => e.field === 'status')
  // jurnal
  assert.ok(rows('audit_logs').some((a) => a.table_name === 'leads' && a.action === 'delete'))
})

test('taqsimlash: aniq hisob + hovuz', () => {
  const invs = [
    { id: 1, period_month: '2026-10-01', total_amount: 500 },
    { id: 2, period_month: '2026-11-01', total_amount: 500 },
  ]
  let r = allocate(invs, [{ id: 1, amount: 300, invoice_id: 2, paid_at: '2026-11-02' }])
  assert.equal(r.paid.get(1), 0)
  assert.equal(r.paid.get(2), 300)
  r = allocate(invs, [
    { id: 1, amount: 300, invoice_id: 2, paid_at: '2026-11-02' },
    { id: 2, amount: 700, invoice_id: 1, paid_at: '2026-11-03' },
  ])
  assert.equal(r.paid.get(1), 500)
  assert.equal(r.paid.get(2), 500)
  r = allocate(invs, [{ id: 1, amount: 1200, invoice_id: null, paid_at: '2026-11-02' }])
  assert.equal(r.advance, 200)
})

test('demo baza: butunlik va moliya', async () => {
  await seedDemo()
  const s = db.getState()
  // barcha FK lar to'g'ri
  for (const t of TABLES) {
    for (const c of t.columns) {
      if (!c.fk) continue
      const ids = new Set(s.tables[c.fk].map((x) => x.id))
      for (const r of s.tables[t.name]) if (r[c.name] != null) assert.ok(ids.has(r[c.name]), `${t.name}.${c.name}=${r[c.name]}`)
    }
  }
  assert.ok(rows('students').length >= 40)
  assert.ok(rows('lessons').length > 150)
  assert.ok(rows('attendance').length > 1000)
  assert.ok(rows('invoices').length > 50)
  assert.ok(rows('payments').length > 50)
  assert.ok(rows('certificates').length > 0)
  assert.ok(rows('salaries').length > 0)
  assert.equal(rows('audit_logs').length, 0, 'demo jurnalni to‘ldirmaydi')
  // balans = to'lovlar - hisoblar
  for (const st of rows('students')) {
    const inv = studentInvoices(st.id).reduce((a, i) => a + i.total_amount, 0)
    const pay = rows('payments').filter((p) => p.student_id === st.id).reduce((a, p) => a + p.amount, 0)
    assert.ok(Math.abs(st.balance - (pay - inv)) < 0.01, st.full_name)
  }
  assert.ok(rows('students').some((x) => x.balance < 0), 'qarzdorlar bor')
  // faol guruhlar jadvali to'qnashmaydi
  for (const g of rows('groups').filter((x) => ACTIVE_GROUP.includes(x.status))) {
    const slots = rows('group_schedules').filter((x) => x.group_id === g.id)
    assert.deepEqual(findConflicts(g, slots), [], g.name)
  }
  // takroriy hisob yaratilmaydi
  const before = rows('invoices').length
  const res = generateInvoices(today())
  assert.equal(res.created, 0)
  assert.equal(rows('invoices').length, before)
  // darslar takrorlanmaydi
  assert.equal(ensureLessonHorizon(), 0)
  // kirish
  const u = authenticate('90 000 00 01', 'admin123')
  assert.equal(u.full_name, 'Dilshod Karimov')
  assert.throws(() => authenticate('+998900000001', 'xato'), DbError)
})

test("to'lov: avtomatik eng eski qarzga, o'chirish balansni tiklaydi", async () => {
  await seedDemo()
  const debtor = rows('students').filter((x) => x.balance < 0).sort((a, b) => a.balance - b.balance)[0]
  const unpaid = unpaidInvoices(debtor.id)
  assert.ok(unpaid.length)
  const cashier = rows('users')[0]
  const p = receivePayment({ student_id: debtor.id, amount: -debtor.balance, method: 'naqd', invoice: 'auto', received_by: cashier.id })
  assert.equal(p.invoice_id, unpaid[0].id)
  assert.equal(find('students', debtor.id).balance, 0)
  assert.equal(unpaidInvoices(debtor.id).length, 0)
  deletePayment(p.id)
  assert.equal(find('students', debtor.id).balance, debtor.balance)
})

test('jadval to‘qnashuvi, sig‘im, davomat', async () => {
  await seedDemo()
  const fe = rows('groups').find((g) => g.name === 'Frontend-14')
  const py7 = rows('groups').find((g) => g.name === 'Python-7')
  // Python-7 ni Frontend-14 bilan bir vaqtga qo'yish -> xona va o'qituvchi band
  const feSlot = rows('group_schedules').find((s) => s.group_id === fe.id)
  assert.throws(() => setGroupSchedule(py7.id, [{ weekday: feSlot.weekday, start_time: feSlot.start_time, end_time: feSlot.end_time, room_id: feSlot.room_id }]), (e) => e.code === 'conflict')
  // sig'im
  update('groups', py7.id, { max_students: rows('enrollments').filter((e) => e.group_id === py7.id && ['sinov', 'faol'].includes(e.status)).length })
  const outsider = rows('students').find((s) => !rows('enrollments').some((e) => e.student_id === s.id && e.group_id === py7.id))
  assert.throws(() => enroll(outsider.id, py7.id), /to'lgan/)
  // davomat upsert
  const lesson = rows('lessons').find((l) => l.group_id === fe.id && l.status === 'rejada')
  const roster = lessonRoster(lesson)
  assert.ok(roster.length > 3)
  saveAttendance(lesson.id, roster.map((s) => ({ student_id: s.id, status: 'keldi' })), { topic: 'Test' })
  saveAttendance(lesson.id, roster.map((s, i) => ({ student_id: s.id, status: i === 0 ? 'kelmadi' : 'keldi' })))
  const att = rows('attendance').filter((a) => a.lesson_id === lesson.id)
  assert.equal(att.length, roster.length)
  assert.equal(att.filter((a) => a.status === 'kelmadi').length, 1)
  assert.equal(find('lessons', lesson.id).status, "o'tildi")
})

test("ish haqi, lid -> o'quvchi", async () => {
  await seedDemo()
  const r1 = generateSalaries(today())
  assert.ok(r1.created > 0)
  const r2 = generateSalaries(today())
  assert.equal(r2.created, 0)
  db.setActor(rows('users')[0].id)
  const lead = rows('leads').find((l) => l.status === 'sinov darsi')
  const st = convertLead(lead.id, { group_id: lead.trial_group_id, enroll_status: 'sinov' })
  assert.equal(st.lead_id, lead.id)
  assert.equal(find('leads', lead.id).status, 'yozildi')
  assert.ok(rows('enrollments').some((e) => e.student_id === st.id && e.group_id === lead.trial_group_id))
})

test('eksport/import va SQL', async () => {
  await seedDemo()
  const counts = Object.fromEntries(TABLES.map((t) => [t.name, rows(t.name).length]))
  const json = JSON.parse(JSON.stringify(db.exportData()))
  await db.replaceState(db.emptyState())
  assert.equal(rows('students').length, 0)
  await db.importData(json)
  for (const t of TABLES) assert.equal(rows(t.name).length, counts[t.name], t.name)
  const sql = fullSQL(db.getState())
  assert.equal((sql.match(/CREATE TABLE/g) || []).length, 29)
  assert.ok(sql.includes('INSERT INTO students'))
  assert.ok(sql.includes("'to''lanmagan'"))
  await assert.rejects(db.importData({ app: 'boshqa' }))
})

test('toza boshlash', async () => {
  const admin = await seedClean({ centerName: 'Test markaz', branchName: 'Markaz', adminName: 'Ali Valiyev', phone: '901112233', password: 'parol123' })
  assert.equal(rows('users').length, 1)
  assert.equal(rows('branches').length, 1)
  assert.equal(rows('roles').length, 5)
  assert.equal(admin.phone, '+998901112233')
  assert.equal(authenticate('+998901112233', 'parol123').id, admin.id)
  assert.equal(db.getSettings().centerName, 'Test markaz')
})

test('planInvoices: oy o‘rtasida qo‘shilsa kunlar bo‘yicha', async () => {
  await seedClean({ centerName: 'T', branchName: 'B', adminName: 'A', phone: '901112233', password: 'parol123' })
  const b = rows('branches')[0]
  const u = rows('users')[0]
  const cat = insert('course_categories', { name: 'C' })
  const c = insert('courses', { category_id: cat.id, name: 'K', duration_months: 3, lessons_per_week: 3, monthly_price: 600000 })
  const e = insert('employees', { user_id: u.id, branch_id: b.id, position: "o'qituvchi", hire_date: '2026-01-01', salary_type: 'fixed', salary_amount: 1 })
  const g = insert('groups', { course_id: c.id, branch_id: b.id, teacher_id: e.id, name: 'G', start_date: '2026-11-01', max_students: 10, monthly_price: 600000, status: 'faol' })
  const s = insert('students', { branch_id: b.id, full_name: 'S', phone: '+998905556677' })
  enroll(s.id, g.id, { joined_at: '2026-11-16', discount_percent: 10 })
  const { plan } = planInvoices('2026-11-01')
  assert.equal(plan.length, 1)
  assert.equal(plan[0].amount, 300000) // 15/30 kun
  assert.equal(plan[0].discount, 30000)
  assert.equal(plan[0].total, 270000)
  void addDays
})
