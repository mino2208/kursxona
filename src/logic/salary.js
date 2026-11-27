// Ish haqi: belgilangan oylik, guruhlar tushumidan foiz yoki o'tilgan soatlar bo'yicha.

import { rows, find, insert, update, transaction, DbError } from '../db/store.js'
import { monthStart, monthEnd } from '../lib/dates.js'
import { round2, fmtMoney, fmtNum } from '../lib/format.js'
import { paidByInvoice } from './finance.js'

export const SALARY_TYPES = { fixed: 'Belgilangan oylik', percent: 'Tushumdan foiz', hourly: 'Soatbay' }

/** Xodimning shu oydagi hisob-kitobi: { base, basis, details } */
export function calcSalaryBase(employee, period) {
  const pm = monthStart(period)
  const end = monthEnd(pm)
  if (employee.salary_type === 'fixed') {
    const base = round2(employee.salary_amount || 0)
    return { base, basis: `${fmtMoney(base)} / oy`, details: {} }
  }
  if (employee.salary_type === 'hourly') {
    const lessons = rows('lessons').filter((l) => l.teacher_id === employee.id && l.status === "o'tildi" && l.lesson_date >= pm && l.lesson_date <= end)
    let minutes = 0
    for (const l of lessons) {
      const g = find('groups', l.group_id)
      const c = g && find('courses', g.course_id)
      minutes += c?.lesson_minutes || 90
    }
    const hours = Math.round((minutes / 60) * 100) / 100
    const base = Math.round(hours * (employee.salary_amount || 0))
    return { base, basis: `${lessons.length} dars, ${fmtNum(hours)} soat × ${fmtMoney(employee.salary_amount || 0)}`, details: { lessons: lessons.length, hours } }
  }
  // percent
  const groups = new Set(rows('groups').filter((g) => g.teacher_id === employee.id).map((g) => g.id))
  const enrollments = rows('enrollments').filter((e) => groups.has(e.group_id))
  const enrIds = new Set(enrollments.map((e) => e.id))
  const allInvoices = rows('invoices')
  const enrById = new Map(rows('enrollments').map((e) => [e.id, e]))
  const paid = paidByInvoice(allInvoices, rows('payments'), enrById)
  let revenue = 0
  for (const inv of allInvoices) {
    if (inv.period_month === pm && enrIds.has(inv.enrollment_id)) revenue += paid.get(inv.id) || 0
  }
  revenue = round2(revenue)
  const pctv = Number(employee.salary_percent) || 0
  const base = Math.round((revenue * pctv) / 100)
  return { base, basis: `${fmtNum(pctv)}% × ${fmtMoney(revenue)} (guruhlar tushumi)`, details: { revenue, percent: pctv } }
}

/** Oy uchun ish haqini hisoblaydi. To'langanlar o'zgarmaydi. */
export function generateSalaries(period, { branchId = null } = {}) {
  return transaction(() => {
    const pm = monthStart(period)
    const end = monthEnd(pm)
    let created = 0
    let updated = 0
    for (const emp of rows('employees')) {
      if (branchId && emp.branch_id !== branchId) continue
      if (emp.hire_date > end) continue
      const existing = rows('salaries').find((s) => s.employee_id === emp.id && s.period_month === pm)
      if (existing?.status === "to'langan") continue
      if (!existing && emp.status === 'ketgan') continue
      const { base } = calcSalaryBase(emp, pm)
      if (existing) {
        const total = round2(base + existing.bonus - existing.penalty)
        if (existing.base_amount !== base || existing.total_amount !== total) {
          update('salaries', existing.id, { base_amount: base, total_amount: total })
          updated++
        }
      } else {
        insert('salaries', { employee_id: emp.id, period_month: pm, base_amount: base, bonus: 0, penalty: 0, total_amount: base })
        created++
      }
    }
    return { created, updated }
  })
}

export function updateSalary(id, { bonus, penalty }) {
  return transaction(() => {
    const s = find('salaries', id)
    if (!s) throw new DbError('Yozuv topilmadi')
    if (s.status === "to'langan") throw new DbError("To'langan ish haqini o'zgartirib bo'lmaydi")
    const b = round2(bonus ?? s.bonus)
    const p = round2(penalty ?? s.penalty)
    return update('salaries', id, { bonus: b, penalty: p, total_amount: round2(s.base_amount + b - p) })
  })
}

export function paySalary(id, paidAt = new Date().toISOString()) {
  const s = find('salaries', id)
  if (!s) throw new DbError('Yozuv topilmadi')
  if (s.total_amount < 0) throw new DbError("Jami summa manfiy — jarimani kamaytiring")
  return update('salaries', id, { status: "to'langan", paid_at: paidAt })
}

export function unpaySalary(id) {
  return update('salaries', id, { status: 'hisoblangan', paid_at: null })
}
