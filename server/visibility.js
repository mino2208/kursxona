// Kim nimani ko'radi: server brauzerga faqat foydalanuvchiga ruxsat etilgan qatorlarni yuboradi.
//
//   • Administrator / «Barcha filiallar» — hamma qatorlar (ruxsatlar bo'yicha jadvallar)
//   • Filial xodimi — o'z filiali (guruhlar, o'quvchilar, to'lovlar, xarajatlar, lidlar)
//   • O'qituvchi (own_groups_only) — o'z guruhlari, ularning o'quvchilari va darslari
//   • O'quvchi (faqat «cabinet») — faqat o'ziga tegishli yozuvlar
//
// Hammaga: parol xeshi yuborilmaydi; Telegram tokeni — faqat «Sozlamalar» ruxsati borlarga.
// Moliya, ish haqi, xarajatlar, lidlar, jurnal — tegishli ruxsat bo'lmasa umuman yuborilmaydi.

import { TABLES, TABLE } from '../src/db/schema.js'
import { hasPerm } from '../src/lib/permissions.js'

// ---------- Qatorlarni "tozalash" (bir xil kirish uchun bir xil obyekt — diff tez ishlashi uchun) ----------
const caches = new Map()
function cached(kind, row, fn) {
  let m = caches.get(kind)
  if (!m) caches.set(kind, (m = new WeakMap()))
  let v = m.get(row)
  if (!v) m.set(row, (v = fn(row)))
  return v
}
const noHash = (u) => cached('user', u, (r) => ({ ...r, password_hash: null }))
const userPublic = (u) => cached('user-public', u, (r) => ({ ...r, password_hash: null, phone: '', last_login_at: null }))
const noSalary = (e) => cached('emp', e, (r) => ({ ...r, salary_amount: null, salary_percent: null }))

const ids = (list, f = (r) => r.id) => new Set(list.map(f))
const NONE = []

/** So'rov egasining ruxsat konteksti; foydalanuvchi faol bo'lmasa — null */
export function viewerContext(state, userId) {
  const T = state.tables
  const user = T.users.find((u) => u.id === userId)
  if (!user || !user.is_active) return null
  const role = T.roles.find((r) => r.id === user.role_id)
  if (!role) return null
  const perms = Array.isArray(role.permissions) ? role.permissions : []
  const isAdmin = perms.includes('*')
  const employee = T.employees.find((e) => e.user_id === user.id) || null
  const student = T.students.find((s) => s.user_id === user.id) || null
  const can = (k) => hasPerm(perms, k)
  const allBranches = isAdmin || perms.includes('all_branches') || !user.branch_id
  return {
    user,
    role,
    perms,
    can,
    isAdmin,
    employee,
    student,
    // Faqat kabinet ruxsati — o'quvchi rejimi (eng qattiq cheklov)
    studentMode: !isAdmin && perms.every((p) => p === 'cabinet'),
    // Auth.jsx dagi bilan bir xil: xodim yozuvi bo'lmasa -1 (hech narsa ko'rmaydi)
    teacherId: !isAdmin && perms.includes('own_groups_only') ? (employee?.id ?? -1) : null,
    branchId: allBranches ? null : user.branch_id,
  }
}

function sanitizeMeta(meta, ctx) {
  const settings = { ...(meta.settings || {}) }
  if (!ctx.can('settings')) delete settings.telegramToken
  return { ...meta, settings }
}

/** Foydalanuvchiga ko'rinadigan holat: { tables, meta } */
export function computeView(state, ctx) {
  const view = ctx.studentMode ? studentView(state, ctx) : staffView(state, ctx)
  for (const t of TABLES) if (!view[t.name]) view[t.name] = NONE
  return { tables: view, meta: sanitizeMeta(state.meta, ctx) }
}

function studentView(state, ctx) {
  const T = state.tables
  const me = ctx.student?.id ?? -1
  const enrollments = T.enrollments.filter((e) => e.student_id === me)
  const groupIds = ids(enrollments, (e) => e.group_id)
  const groups = T.groups.filter((g) => groupIds.has(g.id))
  const lessons = T.lessons.filter((l) => groupIds.has(l.group_id))
  const teacherIds = new Set([...groups.map((g) => g.teacher_id), ...lessons.map((l) => l.teacher_id)])
  const employees = T.employees.filter((e) => teacherIds.has(e.id)).map(noSalary)
  const lessonIds = ids(lessons)
  // Uy vazifasi darsga bog'langan (lesson_id)
  const homeworks = T.homeworks.filter((h) => lessonIds.has(h.lesson_id))
  const exams = T.exams.filter((x) => groupIds.has(x.group_id))
  const enrollIds = ids(enrollments)
  const payments = T.payments.filter((p) => p.student_id === me)
  const links = T.student_parents.filter((sp) => sp.student_id === me)
  const parentIds = ids(links, (sp) => sp.parent_id)
  // Ism ko'rsatish uchun kerakli foydalanuvchilar (o'qituvchilar, kassir) — telefon raqamisiz
  const userIds = new Set([...employees.map((e) => e.user_id), ...payments.map((p) => p.received_by)])
  const users = T.users.filter((u) => u.id === ctx.user.id || userIds.has(u.id)).map((u) => (u.id === ctx.user.id ? noHash(u) : userPublic(u)))
  return {
    branches: T.branches,
    roles: T.roles, // rol nomlari va ruxsatlar maxfiy emas; o'qituvchi/kassir yozuvlari ularga ishora qiladi
    users,
    employees,
    rooms: T.rooms,
    course_categories: T.course_categories,
    courses: T.courses,
    groups,
    group_schedules: T.group_schedules.filter((s) => groupIds.has(s.group_id)),
    lessons,
    students: T.students.filter((s) => s.id === me),
    parents: T.parents.filter((p) => parentIds.has(p.id)),
    student_parents: links,
    enrollments,
    attendance: T.attendance.filter((a) => a.student_id === me),
    homeworks,
    homework_submissions: T.homework_submissions.filter((s) => s.student_id === me),
    exams,
    exam_results: T.exam_results.filter((r) => r.student_id === me),
    certificates: T.certificates.filter((c) => c.student_id === me),
    invoices: T.invoices.filter((i) => enrollIds.has(i.enrollment_id)),
    payments,
    notifications: T.notifications.filter((n) => n.student_id === me || n.user_id === ctx.user.id),
  }
}

function staffView(state, ctx) {
  const T = state.tables
  const { can, teacherId, branchId } = ctx
  const any = (...ks) => ks.some(can)
  const inBranch = (r) => branchId == null || r.branch_id == null || r.branch_id === branchId

  // --- Ko'rinadigan guruhlar va o'quvchilar (null = cheklovsiz) ---
  let groupIds = null
  let studentIds = null
  if (teacherId != null) {
    groupIds = ids(T.groups.filter((g) => g.teacher_id === teacherId))
    // O'rniga dars o'tgan guruhlar ham (davomat qilish uchun)
    for (const l of T.lessons) if (l.teacher_id === teacherId) groupIds.add(l.group_id)
    studentIds = ids(T.enrollments.filter((e) => groupIds.has(e.group_id)), (e) => e.student_id)
  } else if (branchId != null) {
    studentIds = ids(T.students.filter((s) => s.branch_id === branchId))
    groupIds = ids(T.groups.filter((g) => g.branch_id === branchId))
    // Filial o'quvchisi boshqa filial guruhida o'qisa — o'sha guruh ham ko'rinadi (va aksincha)
    for (const e of T.enrollments) {
      if (studentIds.has(e.student_id)) groupIds.add(e.group_id)
    }
    for (const e of T.enrollments) {
      if (groupIds.has(e.group_id)) studentIds.add(e.student_id)
    }
  }
  const groupOk = (id) => groupIds == null || groupIds.has(id)
  const studentOk = (id) => studentIds == null || studentIds.has(id)
  const scoped = groupIds != null

  const groups = scoped ? T.groups.filter((g) => groupIds.has(g.id)) : T.groups
  const lessons = scoped ? T.lessons.filter((l) => groupIds.has(l.group_id) || l.teacher_id === teacherId) : T.lessons
  const lessonIds = scoped ? ids(lessons) : null
  const students = studentIds ? T.students.filter((s) => studentIds.has(s.id)) : T.students
  // O'qituvchi o'quvchining boshqa guruhlarini ko'rmaydi
  const enrollments = T.enrollments.filter((e) => studentOk(e.student_id) && (teacherId == null || groupOk(e.group_id)))
  const enrollIds = scoped ? ids(enrollments) : null
  // Uy vazifasi darsga bog'langan (lesson_id)
  const homeworks = scoped ? T.homeworks.filter((h) => lessonIds.has(h.lesson_id)) : T.homeworks
  const homeworkIds = scoped ? ids(homeworks) : null
  const exams = scoped ? T.exams.filter((x) => groupOk(x.group_id)) : T.exams
  const examIds = scoped ? ids(exams) : null

  // Xodimlar: hammasi (ism-sharif uchun), maosh ma'lumoti faqat ruxsati borlarga yoki o'ziga
  const seeSalary = any('employees', 'salaries', 'reports')
  const employees = seeSalary ? T.employees : T.employees.map((e) => (e.id === ctx.employee?.id ? e : noSalary(e)))
  // Ko'rinmaydigan o'quvchilarning login hisoblari ham yuborilmaydi
  const hiddenStudentUsers = studentIds ? new Set(T.students.filter((s) => s.user_id != null && !studentIds.has(s.id)).map((s) => s.user_id)) : null
  const users = T.users.filter((u) => !hiddenStudentUsers?.has(u.id)).map(noHash)

  const view = {
    branches: T.branches,
    roles: T.roles,
    users,
    employees,
    rooms: T.rooms,
    course_categories: T.course_categories,
    courses: T.courses,
    groups,
    group_schedules: scoped ? T.group_schedules.filter((s) => groupOk(s.group_id)) : T.group_schedules,
    lessons,
    students,
    enrollments,
    attendance: T.attendance.filter((a) => studentOk(a.student_id) && (lessonIds == null || lessonIds.has(a.lesson_id))),
    homeworks,
    homework_submissions: T.homework_submissions.filter((s) => studentOk(s.student_id) && (homeworkIds == null || homeworkIds.has(s.homework_id))),
    exams,
    exam_results: T.exam_results.filter((r) => studentOk(r.student_id) && (examIds == null || examIds.has(r.exam_id))),
    certificates: T.certificates.filter((c) => studentOk(c.student_id)),
    expense_categories: T.expense_categories,
  }

  if (any('parents', 'students', 'notifications')) {
    const links = T.student_parents.filter((sp) => studentOk(sp.student_id))
    view.student_parents = links
    if (studentIds == null) view.parents = T.parents
    else {
      const linked = ids(T.student_parents, (sp) => sp.parent_id)
      const mine = ids(links, (sp) => sp.parent_id)
      // Hech kimga bog'lanmagan ota-onalar ham ko'rinadi (yangi qo'shilgan bo'lishi mumkin)
      view.parents = T.parents.filter((p) => mine.has(p.id) || !linked.has(p.id))
    }
  }

  if (any('payments', 'invoices', 'reports', 'salaries')) {
    view.invoices = enrollIds ? T.invoices.filter((i) => enrollIds.has(i.enrollment_id)) : T.invoices
    view.payments = T.payments.filter((p) => studentOk(p.student_id) || (branchId != null && p.branch_id === branchId))
  }

  const empById = new Map(T.employees.map((e) => [e.id, e]))
  const empOk = (id) => {
    if (branchId == null && teacherId == null) return true
    const e = empById.get(id)
    return !!e && (teacherId == null ? inBranch(e) : e.id === teacherId)
  }
  view.salaries = any('salaries', 'reports')
    ? T.salaries.filter((s) => empOk(s.employee_id))
    : T.salaries.filter((s) => s.employee_id === ctx.employee?.id)

  if (any('expenses', 'reports')) view.expenses = T.expenses.filter(inBranch)

  let leads = []
  if (any('leads', 'reports')) leads = T.leads.filter(inBranch)
  // O'quvchi kartasida «qaysi liddan» ko'rinishi uchun
  const leadIds = ids(leads)
  const extra = new Set(students.map((s) => s.lead_id).filter((id) => id != null && !leadIds.has(id)))
  if (extra.size) leads = leads.concat(T.leads.filter((l) => extra.has(l.id)))
  view.leads = leads
  if (any('leads', 'reports')) {
    const visibleLeads = ids(leads)
    view.lead_activities = T.lead_activities.filter((a) => visibleLeads.has(a.lead_id))
  }

  if (can('notifications')) {
    const parentIds = view.parents ? ids(view.parents) : new Set()
    view.notifications =
      studentIds == null
        ? T.notifications
        : T.notifications.filter((n) => (n.student_id != null && studentOk(n.student_id)) || (n.parent_id != null && parentIds.has(n.parent_id)) || n.user_id === ctx.user.id)
  } else {
    view.notifications = T.notifications.filter((n) => n.user_id === ctx.user.id)
  }

  if (can('audit')) view.audit_logs = T.audit_logs

  return view
}

// ---------- Ulanish uchun farqlar (jonli yangilanish) ----------
export const rowKey = (table, r) => TABLE[table].pk.map((c) => r[c]).join('\u0001')
const pkOf = (table, r) => Object.fromEntries(TABLE[table].pk.map((c) => [c, r[c]]))

/** sent: Map(table → Map(key → row)) — mijozga oxirgi yuborilgan holat. Uni yangilaydi va farqni qaytaradi. */
export function viewDiff(sent, view) {
  const changes = []
  for (const t of TABLES) {
    const rows = view.tables[t.name]
    const prev = sent.get(t.name) || new Map()
    const next = new Map()
    const upserts = []
    for (const r of rows) {
      const k = rowKey(t.name, r)
      next.set(k, r)
      if (prev.get(k) !== r) upserts.push(r)
    }
    const deletes = []
    for (const [k, r] of prev) if (!next.has(k)) deletes.push(pkOf(t.name, r))
    sent.set(t.name, next)
    if (upserts.length || deletes.length) changes.push({ table: t.name, upserts, deletes })
  }
  return changes
}

export function rememberView(view) {
  const sent = new Map()
  for (const t of TABLES) sent.set(t.name, new Map(view.tables[t.name].map((r) => [rowKey(t.name, r), r])))
  return sent
}
