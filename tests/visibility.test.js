// Kim nimani ko'radi (server/visibility.js) — demo ma'lumotlarda, bazasiz.
import { test, before } from 'node:test'
import assert from 'node:assert/strict'

import * as db from '../src/db/store.js'
import { seedDemo } from '../src/db/seed.js'
import { TABLES } from '../src/db/schema.js'
import { viewerContext, computeView, rememberView, viewDiff } from '../server/visibility.js'
import { enroll } from '../src/logic/academic.js'

const memory = { markDirty() {}, replaceAll: async () => {}, init: async () => 'memory', readKeys: async () => ({}), onExternalChange() {} }

before(async () => {
  db.setPersistence(memory)
  await seedDemo()
  db.updateSettings({ telegramToken: '123456:SECRET-token' })
})

const userByPhone = (p) => db.rows('users').find((u) => u.phone === p)
const viewOf = (phone) => {
  const ctx = viewerContext(db.getState(), userByPhone(phone).id)
  return { ctx, view: computeView(db.getState(), ctx) }
}
const ADMIN = '+998900000001'
const MANAGER = '+998900000002'
const CASHIER = '+998900000003'
const TEACHER = '+998900000004'
const STUDENT = '+998900000010'

test('hech kimga parol xeshi yuborilmaydi; ko‘rinadigan qatorlar ko‘rinmaydiganlarga ishora qilmaydi', () => {
  for (const u of db.rows('users')) {
    const ctx = viewerContext(db.getState(), u.id)
    const view = computeView(db.getState(), ctx)
    const json = JSON.stringify(view)
    assert.ok(!/sha256\$|scrypt\$/.test(json), `${u.full_name}: parol xeshi bor`)
    const have = Object.fromEntries(Object.entries(view.tables).map(([k, r]) => [k, new Set(r.map((x) => x.id))]))
    for (const t of TABLES) {
      for (const c of t.columns) {
        if (!c.fk) continue
        for (const r of view.tables[t.name]) {
          if (r[c.name] != null) assert.ok(have[c.fk].has(r[c.name]), `${u.full_name}: ${t.name}.${c.name} → ${c.fk} #${r[c.name]} ko'rinmaydi`)
        }
      }
    }
  }
})

test('administrator hammasini ko‘radi, Telegram tokeni ham', () => {
  const { view } = viewOf(ADMIN)
  for (const t of TABLES) assert.equal(view.tables[t.name].length, db.rows(t.name).length, t.name)
  assert.equal(view.meta.settings.telegramToken, '123456:SECRET-token')
})

test('menejer: barcha filiallar; hisobot uchun moliya bor, lekin jurnal yo‘q va token yashirin', () => {
  const { view } = viewOf(MANAGER)
  assert.equal(view.tables.students.length, db.rows('students').length)
  // Menejerda «Hisobotlar» ruxsati bor — hisobot sahifasi xarajat va ish haqini hisoblaydi
  assert.equal(view.tables.expenses.length, db.rows('expenses').length)
  assert.equal(view.tables.audit_logs.length, 0)
  assert.equal(view.meta.settings.telegramToken, undefined)
})

test('«Hisobotlar» ruxsatisiz rol xarajat, ish haqi va boshqalarning maoshini ko‘rmaydi', () => {
  const role = db.rows('roles').find((r) => r.name === 'menejer')
  db.update('roles', role.id, { permissions: role.permissions.filter((p) => p !== 'reports') })
  try {
    const { ctx, view } = viewOf(MANAGER)
    assert.equal(view.tables.expenses.length, 0)
    assert.ok(view.tables.salaries.every((s) => s.employee_id === ctx.employee?.id))
    assert.ok(view.tables.employees.every((e) => e.id === ctx.employee?.id || e.salary_amount == null))
  } finally {
    db.update('roles', role.id, { permissions: role.permissions })
  }
})

test('filial kassiri: faqat o‘z filiali (va shu filial o‘quvchilari o‘qiydigan guruhlar)', () => {
  const { ctx, view } = viewOf(CASHIER)
  assert.equal(ctx.branchId, 1)
  const groups = new Set(view.tables.groups.map((g) => g.id))
  for (const s of view.tables.students) {
    const inBranch = s.branch_id === 1
    const inGroup = view.tables.enrollments.some((e) => e.student_id === s.id && groups.has(e.group_id))
    assert.ok(inBranch || inGroup, `o'quvchi #${s.id} filialga tegishli emas`)
  }
  assert.ok(view.tables.students.length < db.rows('students').length)
  assert.ok(view.tables.expenses.every((x) => x.branch_id == null || x.branch_id === 1))
  assert.ok(view.tables.payments.length > 0)
  assert.equal(view.tables.audit_logs.length, 0)
})

test('o‘qituvchi: faqat o‘z guruhlari, ularning o‘quvchilari; moliya yo‘q', () => {
  const { ctx, view } = viewOf(TEACHER)
  assert.ok(ctx.teacherId > 0)
  const own = new Set(db.rows('groups').filter((g) => g.teacher_id === ctx.teacherId).map((g) => g.id))
  for (const l of db.rows('lessons')) if (l.teacher_id === ctx.teacherId) own.add(l.group_id)
  assert.deepEqual(new Set(view.tables.groups.map((g) => g.id)), own)
  assert.ok(view.tables.enrollments.every((e) => own.has(e.group_id)))
  const studentIds = new Set(view.tables.enrollments.map((e) => e.student_id))
  assert.deepEqual(new Set(view.tables.students.map((s) => s.id)), studentIds)
  assert.equal(view.tables.payments.length, 0)
  assert.equal(view.tables.invoices.length, 0)
  assert.equal(view.tables.expenses.length, 0)
  assert.ok(view.tables.salaries.every((s) => s.employee_id === ctx.teacherId), 'faqat o‘z ish haqi')
  assert.ok(view.tables.homeworks.length > 0, 'uy vazifalari (darsga bog‘langan) ko‘rinadi')
})

test('o‘quvchi: faqat o‘ziga tegishli yozuvlar, boshqalarning telefoni yo‘q', () => {
  const { ctx, view } = viewOf(STUDENT)
  assert.ok(ctx.studentMode)
  const me = ctx.student.id
  assert.deepEqual(view.tables.students.map((s) => s.id), [me])
  for (const t of ['enrollments', 'attendance', 'payments', 'homework_submissions', 'exam_results', 'certificates']) {
    assert.ok(view.tables[t].every((r) => r.student_id === me), t)
  }
  for (const t of ['leads', 'expenses', 'salaries', 'audit_logs', 'lead_activities']) assert.equal(view.tables[t].length, 0, t)
  const others = view.tables.users.filter((u) => u.id !== ctx.user.id)
  assert.ok(others.length > 0)
  assert.ok(others.every((u) => u.phone === '' && u.last_login_at == null))
  assert.ok(view.tables.employees.every((e) => e.salary_amount == null && e.salary_percent == null))
})

test('farq (diff): faqat o‘zgargan qatorlar; ko‘rinish o‘zgarsa yangi qatorlar keladi', () => {
  const { ctx } = viewOf(TEACHER)
  const sent = rememberView(computeView(db.getState(), ctx))
  assert.deepEqual(viewDiff(sent, computeView(db.getState(), ctx)), [], 'o‘zgarish bo‘lmasa farq bo‘sh')

  // O'qituvchining guruhiga yangi o'quvchi yoziladi — o'quvchi ham, yozilish ham ko'rinadi
  const group = db.rows('groups').find((g) => g.teacher_id === ctx.teacherId && ['yangi', 'faol'].includes(g.status))
  const outsider = db.rows('students').find((s) => s.status === 'faol' && !db.rows('enrollments').some((e) => e.student_id === s.id && e.group_id === group.id))
  const wasVisible = computeView(db.getState(), ctx).tables.students.some((s) => s.id === outsider.id)
  enroll(outsider.id, group.id, { status: 'faol' })
  const changes = viewDiff(sent, computeView(db.getState(), viewerContext(db.getState(), ctx.user.id)))
  const tables = Object.fromEntries(changes.map((c) => [c.table, c]))
  assert.ok(tables.enrollments.upserts.some((e) => e.student_id === outsider.id && e.group_id === group.id))
  if (!wasVisible) assert.ok(tables.students.upserts.some((s) => s.id === outsider.id))
  assert.ok(!tables.payments, 'moliya o‘qituvchiga yuborilmaydi')
})

test('bloklangan yoki roli o‘chgan foydalanuvchi uchun kontekst yo‘q', () => {
  const u = userByPhone(CASHIER)
  db.update('users', u.id, { is_active: false })
  assert.equal(viewerContext(db.getState(), u.id), null)
  db.update('users', u.id, { is_active: true })
  assert.ok(viewerContext(db.getState(), u.id))
  assert.equal(viewerContext(db.getState(), 999999), null)
})
