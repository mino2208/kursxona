// Moliya mantig'i: to'lovlarni hisoblarga taqsimlash, balans, oylik hisoblar.
//
// Taqsimlash qoidasi:
//  1) Aniq hisobga bog'langan to'lov avval o'sha hisobni yopadi (ortiqchasi umumiy "hovuz"ga o'tadi).
//  2) Hisobsiz to'lovlar (avans) va ortiqcha summalar eng eski to'lanmagan hisoblarga ketma-ket taqsimlanadi.
// Balans = jami to'lovlar − jami hisoblar (manfiy = qarz).

import { rows, find, insert, update, remove, transaction, DbError, getSettings } from '../db/store.js'
import { monthStart, monthEnd, daysInMonth, diffDays, maxDate, minDate, tsDate } from '../lib/dates.js'
import { round2, sum } from '../lib/format.js'

export function invoiceStatus(total, paid) {
  if (paid >= total - 0.004) return "to'langan"
  if (paid > 0.004) return 'qisman'
  return "to'lanmagan"
}

const byPeriod = (a, b) => (a.period_month < b.period_month ? -1 : a.period_month > b.period_month ? 1 : a.id - b.id)
const byPaidAt = (a, b) => (a.paid_at < b.paid_at ? -1 : a.paid_at > b.paid_at ? 1 : a.id - b.id)

/** Bitta o'quvchining hisoblari va to'lovlari bo'yicha taqsimlash */
export function allocate(invoices, payments) {
  const paid = new Map(invoices.map((i) => [i.id, 0]))
  const totals = new Map(invoices.map((i) => [i.id, Number(i.total_amount) || 0]))
  let pool = 0
  for (const p of [...payments].sort(byPaidAt)) {
    const amt = Number(p.amount) || 0
    if (p.invoice_id != null && paid.has(p.invoice_id)) {
      const room = round2(totals.get(p.invoice_id) - paid.get(p.invoice_id))
      const use = Math.max(0, Math.min(room, amt))
      paid.set(p.invoice_id, round2(paid.get(p.invoice_id) + use))
      pool = round2(pool + amt - use)
    } else {
      pool = round2(pool + amt)
    }
  }
  for (const inv of [...invoices].sort(byPeriod)) {
    if (pool <= 0) break
    const room = round2(totals.get(inv.id) - paid.get(inv.id))
    if (room <= 0) continue
    const use = Math.min(room, pool)
    paid.set(inv.id, round2(paid.get(inv.id) + use))
    pool = round2(pool - use)
  }
  return { paid, advance: pool }
}

/** Butun baza bo'yicha: hisob id -> to'langan summa (UI uchun) */
export function paidByInvoice(invoices, payments, enrollmentsById) {
  const invByStudent = new Map()
  for (const inv of invoices) {
    const e = enrollmentsById.get(inv.enrollment_id)
    if (!e) continue
    if (!invByStudent.has(e.student_id)) invByStudent.set(e.student_id, [])
    invByStudent.get(e.student_id).push(inv)
  }
  const payByStudent = new Map()
  for (const p of payments) {
    if (!payByStudent.has(p.student_id)) payByStudent.set(p.student_id, [])
    payByStudent.get(p.student_id).push(p)
  }
  const out = new Map()
  for (const [sid, invs] of invByStudent) {
    const { paid } = allocate(invs, payByStudent.get(sid) || [])
    for (const [k, v] of paid) out.set(k, v)
  }
  return out
}

export function studentInvoices(studentId) {
  const ids = new Set(rows('enrollments').filter((e) => e.student_id === studentId).map((e) => e.id))
  return rows('invoices').filter((i) => ids.has(i.enrollment_id))
}

/** Hisoblar holati va o'quvchi balansini qayta hisoblaydi */
export function syncStudentFinance(studentId) {
  return transaction(() => {
    const invs = studentInvoices(studentId)
    const pays = rows('payments').filter((p) => p.student_id === studentId)
    const { paid } = allocate(invs, pays)
    for (const inv of invs) {
      const st = invoiceStatus(inv.total_amount, paid.get(inv.id) || 0)
      if (st !== inv.status) update('invoices', inv.id, { status: st }, { silent: true })
    }
    const balance = round2(sum(pays, 'amount') - sum(invs, 'total_amount'))
    const s = find('students', studentId)
    if (s && Number(s.balance) !== balance) update('students', studentId, { balance }, { silent: true })
    return balance
  })
}

export function unpaidInvoices(studentId) {
  const invs = studentInvoices(studentId)
  const pays = rows('payments').filter((p) => p.student_id === studentId)
  const { paid } = allocate(invs, pays)
  return invs
    .map((i) => ({ ...i, paid: paid.get(i.id) || 0, remaining: round2(i.total_amount - (paid.get(i.id) || 0)) }))
    .filter((i) => i.remaining > 0.004)
    .sort(byPeriod)
}

/**
 * To'lov qabul qilish.
 * invoice: 'auto' — eng eski qarzdorlik, null — avans, raqam — aniq hisob
 */
export function receivePayment({ student_id, amount, method, invoice = 'auto', paid_at, comment, branch_id, received_by }) {
  return transaction(() => {
    const student = find('students', student_id)
    if (!student) throw new DbError("O'quvchini tanlang", { field: 'student_id' })
    const amt = Number(amount)
    if (!(amt > 0)) throw new DbError("Summa noldan katta bo'lsin", { field: 'amount' })
    let invoiceId = null
    if (invoice === 'auto') invoiceId = unpaidInvoices(student_id)[0]?.id ?? null
    else if (invoice != null && invoice !== '') {
      invoiceId = Number(invoice)
      const inv = find('invoices', invoiceId)
      const enr = inv && find('enrollments', inv.enrollment_id)
      if (!enr || enr.student_id !== student_id) throw new DbError("Tanlangan hisob bu o'quvchiga tegishli emas", { field: 'invoice' })
    }
    const p = insert('payments', {
      student_id,
      invoice_id: invoiceId,
      branch_id: branch_id ?? student.branch_id,
      amount: amt,
      method,
      paid_at: paid_at || new Date().toISOString(),
      received_by,
      comment,
    })
    syncStudentFinance(student_id)
    return p
  })
}

export function updatePayment(id, patch) {
  return transaction(() => {
    const p = update('payments', id, patch)
    syncStudentFinance(p.student_id)
    return p
  })
}

export function deletePayment(id) {
  return transaction(() => {
    const p = remove('payments', id)
    syncStudentFinance(p.student_id)
    return p
  })
}

export function updateInvoice(id, { amount, discount_amount, due_date }) {
  return transaction(() => {
    const inv = find('invoices', id)
    if (!inv) throw new DbError('Hisob topilmadi')
    const a = round2(amount ?? inv.amount)
    const d = round2(discount_amount ?? inv.discount_amount)
    if (d > a) throw new DbError("Chegirma summadan katta bo'lmasin", { field: 'discount_amount' })
    const res = update('invoices', id, { amount: a, discount_amount: d, total_amount: round2(a - d), due_date: due_date === undefined ? inv.due_date : due_date })
    const enr = find('enrollments', inv.enrollment_id)
    syncStudentFinance(enr.student_id)
    return res
  })
}

export function deleteInvoice(id) {
  return transaction(() => {
    const inv = find('invoices', id)
    if (!inv) throw new DbError('Hisob topilmadi')
    const enr = find('enrollments', inv.enrollment_id)
    remove('invoices', id)
    syncStudentFinance(enr.student_id)
  })
}

const roundTo = (x, step) => Math.round(x / step) * step

/** Oy uchun qaysi yozilishlarga qancha hisob yozilishini hisoblaydi (saqlamaydi) */
export function planInvoices(period, { branchId = null, groupId = null, prorate = true } = {}) {
  const pm = monthStart(period)
  const mEnd = monthEnd(pm)
  const full = daysInMonth(pm)
  const existing = new Set(rows('invoices').filter((i) => i.period_month === pm).map((i) => i.enrollment_id))
  const plan = []
  let skipped = 0
  for (const e of rows('enrollments')) {
    if (!['faol', 'chiqqan', 'tugatgan'].includes(e.status)) continue
    if (e.status !== 'faol' && !e.left_at) continue
    const g = find('groups', e.group_id)
    if (!g || g.status === 'bekor') continue
    if (branchId && g.branch_id !== branchId) continue
    if (groupId && g.id !== groupId) continue
    const from = maxDate(pm, e.joined_at, g.start_date)
    const to = minDate(mEnd, e.left_at || mEnd, g.end_date || mEnd)
    if (from > to) continue
    if (existing.has(e.id)) {
      skipped++
      continue
    }
    const days = diffDays(from, to) + 1
    const price = Number(g.monthly_price) || 0
    const amount = prorate && days < full ? roundTo((price * days) / full, 1000) : price
    if (amount <= 0) continue
    const discount = Math.round((amount * (Number(e.discount_percent) || 0)) / 100)
    plan.push({ enrollment: e, group: g, amount, discount, total: round2(amount - discount), days, full })
  }
  return { period: pm, plan, skipped }
}

export function generateInvoices(period, opts = {}) {
  return transaction(() => {
    const { period: pm, plan, skipped } = planInvoices(period, opts)
    const dueDay = Math.min(Math.max(Number(opts.dueDay ?? getSettings().dueDay ?? 10) || 10, 1), daysInMonth(pm))
    const due = pm.slice(0, 8) + String(dueDay).padStart(2, '0')
    const students = new Set()
    for (const item of plan) {
      insert('invoices', {
        enrollment_id: item.enrollment.id,
        period_month: pm,
        amount: item.amount,
        discount_amount: item.discount,
        total_amount: item.total,
        due_date: due,
      })
      students.add(item.enrollment.student_id)
    }
    for (const sid of students) syncStudentFinance(sid)
    return { created: plan.length, skipped, total: sum(plan, 'total') }
  })
}

/** Oy bo'yicha tushum (to'lovlar mahalliy sanasi bo'yicha) */
export function paymentsInMonth(payments, period) {
  const pm = monthStart(period).slice(0, 7)
  return payments.filter((p) => tsDate(p.paid_at).slice(0, 7) === pm)
}
