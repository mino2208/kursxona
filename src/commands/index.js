// Barcha yozuv amallari — nomli buyruqlar.
// Lokal rejimda shu brauzerda, server rejimida serverda bajariladi (src/db/actions.js → POST /api/cmd).
//
// Har bir buyruq:
//   allow(ctx, args) → true yoki rad etish sababi (matn)
//   run(args, ctx)   → natija (JSON'ga aylantiriladigan qiymat); tranzaksiya ichida chaqiriladi
//
// Brauzerdan kelgan qiymatlarga ishonilmaydi: faqat ruxsat etilgan maydonlar olinadi, «kim bajardi»
// kabi maydonlar ctx dan yoziladi. Serverda qo'shimcha ravishda har bir o'zgargan qator foydalanuvchiga
// ko'rinadigan bo'lishi tekshiriladi (server/commands.js).

import { rows, find, insert, update, remove, removeWhere, blockersOf, updateSettings, clearAudit, DbError } from '../db/store.js'
import { createUser, setPassword, assertAdminRemains } from '../logic/auth.js'
import { saveGroup, setGroupSchedule, generateLessons, enroll, changeEnrollment, saveAttendance } from '../logic/academic.js'
import { receivePayment, deletePayment, updateInvoice, deleteInvoice, generateInvoices } from '../logic/finance.js'
import { generateSalaries, updateSalary, paySalary, unpaySalary } from '../logic/salary.js'
import { addLeadActivity, convertLead, createNotification, createDebtReminders, markNotification, isBotToken } from '../logic/crm.js'
import { today } from '../lib/dates.js'

// ---------- Yordamchilar ----------
const NO = "Bu amal uchun ruxsatingiz yo'q"
const any = (...perms) => (ctx) => perms.some((p) => ctx.can(p)) || NO
/** O'qituvchi (own_groups_only) bajara olmaydigan boshqaruv amallari */
const manage = (...perms) => (ctx) => (ctx.teacherId != null ? "O'qituvchi bu amalni bajara olmaydi" : any(...perms)(ctx))
const anyone = () => true

const pick = (obj, keys) => {
  const out = {}
  for (const k of keys) if (obj && Object.prototype.hasOwnProperty.call(obj, k)) out[k] = obj[k]
  return out
}
const need = (row, what) => {
  if (!row) throw new DbError(`${what} topilmadi`, { code: 'notfound' })
  return row
}
function stripHash(u) {
  if (!u) return u
  const rest = { ...u }
  delete rest.password_hash
  return rest
}

// Cheklovchi ruxsatlar (rolni kuchaytirmaydi, aksincha toraytiradi)
const RESTRICTIVE = new Set(['cabinet', 'own_groups_only'])
function excessPerms(ctx, perms) {
  if (ctx.isAdmin) return []
  return (Array.isArray(perms) ? perms : []).filter((p) => !RESTRICTIVE.has(p) && !ctx.perms.includes(p))
}
/** Administrator bo'lmagan xodim o'zida yo'q ruxsatli rolni bera olmaydi (huquqni oshirishga qarshi) */
function assertCanGrantRole(ctx, roleId) {
  const r = need(find('roles', roleId), 'Rol')
  if (excessPerms(ctx, r.permissions).length) {
    throw new DbError('Bu rolni faqat administrator bera oladi: unda sizda yo‘q ruxsatlar bor', { field: 'role_id', code: 'forbidden' })
  }
}
/** Kuchliroq rolga ega foydalanuvchini faqat administrator o'zgartiradi */
function assertCanManageUser(ctx, userId) {
  const u = need(find('users', userId), 'Foydalanuvchi')
  const r = find('roles', u.role_id)
  if (r && excessPerms(ctx, r.permissions).length) {
    throw new DbError("Bu foydalanuvchini faqat administrator o'zgartira oladi", { code: 'forbidden' })
  }
  return u
}
/** O'qituvchi faqat o'z guruhi bilan ishlaydi */
function assertOwnGroup(ctx, groupId) {
  const g = need(find('groups', groupId), 'Guruh')
  if (ctx.teacherId != null && g.teacher_id !== ctx.teacherId) {
    throw new DbError('Bu guruh sizga biriktirilmagan', { code: 'forbidden' })
  }
  return g
}
/** O'qituvchi o'zi o'tadigan (o'rinbosar) yoki o'z guruhidagi dars bilan ishlaydi */
function assertOwnLesson(ctx, lesson) {
  if (ctx.teacherId != null && lesson.teacher_id !== ctx.teacherId) assertOwnGroup(ctx, lesson.group_id)
}

// ---------- Oddiy jadvallar (qo'shish / tahrirlash / o'chirish) ----------
// fields — brauzerdan qabul qilinadigan ustunlar; qolganlari (balans, yaratilgan vaqt...) o'zgarmaydi.
const CRUD = {
  branches: { allow: any('branches'), fields: ['name', 'address', 'phone', 'is_active'] },
  rooms: { allow: any('rooms'), fields: ['branch_id', 'name', 'capacity', 'is_active'] },
  course_categories: { allow: any('courses'), fields: ['name', 'description'] },
  courses: { allow: any('courses'), fields: ['category_id', 'name', 'level', 'duration_months', 'lessons_per_week', 'lesson_minutes', 'monthly_price', 'description', 'is_active'] },
  expense_categories: { allow: any('expenses'), fields: ['name'] },
  expenses: { allow: any('expenses'), fields: ['branch_id', 'category_id', 'amount', 'expense_date', 'description'], onInsert: (ctx) => ({ created_by: ctx.user.id }) },
  leads: { allow: any('leads'), fields: ['branch_id', 'course_id', 'full_name', 'phone', 'source', 'status', 'assigned_to', 'trial_group_id'] },
  homeworks: { allow: any('homeworks'), fields: ['lesson_id', 'title', 'description', 'deadline', 'max_score'], check: (ctx, data, old) => assertOwnLesson(ctx, need(find('lessons', data.lesson_id ?? old?.lesson_id), 'Dars')) },
  // Faqat o'chirish
  lessons: { allow: any('lessons'), ops: ['delete'], check: (ctx, _d, old) => assertOwnLesson(ctx, old) },
  exams: { allow: any('exams'), ops: ['delete'], check: (ctx, _d, old) => assertOwnGroup(ctx, old.group_id) },
  certificates: { allow: any('certificates'), ops: ['delete'] },
  parents: { allow: any('parents'), ops: ['delete'] },
  notifications: { allow: any('notifications'), ops: ['delete'] },
  salaries: { allow: any('salaries'), ops: ['delete'] },
  groups: { allow: manage('groups'), ops: ['delete'] },
  enrollments: { allow: manage('groups', 'students'), ops: ['delete'] },
  roles: {
    allow: any('roles'),
    ops: ['delete'],
    check: (ctx, _d, old) => {
      if (excessPerms(ctx, old.permissions).length) throw new DbError("Bu rolni faqat administrator o'chira oladi", { code: 'forbidden' })
    },
  },
}

function crudRule(table, op) {
  const rule = Object.prototype.hasOwnProperty.call(CRUD, table) ? CRUD[table] : null
  if (!rule) return null
  const ops = rule.ops || ['insert', 'update', 'delete']
  return ops.includes(op) ? rule : null
}

export const COMMANDS = {
  /** { table, id?, values } — id bo'lmasa yangi yozuv */
  'crud.save': {
    allow: (ctx, a) => {
      const rule = crudRule(a?.table, a?.id ? 'update' : 'insert')
      return rule ? rule.allow(ctx) : NO
    },
    run: ({ table, id, values }, ctx) => {
      const rule = CRUD[table]
      const data = pick(values, rule.fields)
      const old = id ? need(find(table, id), 'Yozuv') : null
      rule.check?.(ctx, data, old)
      if (old) return update(table, id, data)
      return insert(table, { ...data, ...(rule.onInsert ? rule.onInsert(ctx) : {}) })
    },
  },
  /** { table, id } */
  'crud.delete': {
    allow: (ctx, a) => {
      const rule = crudRule(a?.table, 'delete')
      return rule ? rule.allow(ctx) : NO
    },
    run: ({ table, id }, ctx) => {
      const rule = CRUD[table]
      const old = need(find(table, id), 'Yozuv')
      rule.check?.(ctx, null, old)
      remove(table, id)
      if (table === 'roles') assertAdminRemains()
      return { id: old.id }
    },
  },

  // ---------- Tashkilot: rollar, foydalanuvchilar, xodimlar ----------
  'roles.save': {
    allow: any('roles'),
    run: ({ id, name, permissions }, ctx) => {
      const perms = Array.isArray(permissions) ? [...new Set(permissions.filter((p) => typeof p === 'string'))] : []
      if (!String(name || '').trim()) throw new DbError('Rol nomini kiriting', { field: 'name' })
      if (!perms.length) throw new DbError('Kamida bitta ruxsat belgilang')
      if (excessPerms(ctx, perms).length) throw new DbError("Siz o'zingizda yo'q ruxsatni bera olmaysiz", { code: 'forbidden' })
      if (id) {
        const old = need(find('roles', id), 'Rol')
        if (excessPerms(ctx, old.permissions).length) throw new DbError("Bu rolni faqat administrator o'zgartira oladi", { code: 'forbidden' })
      }
      const data = { name: String(name).trim().toLowerCase(), permissions: perms }
      const r = id ? update('roles', id, data) : insert('roles', data)
      assertAdminRemains()
      return r
    },
  },

  'users.save': {
    allow: any('users'),
    run: ({ id, values }, ctx) => {
      const v = values || {}
      assertCanGrantRole(ctx, v.role_id)
      if (!id) return stripHash(createUser(pick(v, ['full_name', 'phone', 'password', 'role_id', 'branch_id', 'is_active'])))
      assertCanManageUser(ctx, id)
      if (id === ctx.user.id && !v.is_active) throw new DbError("O'zingizni bloklay olmaysiz", { field: 'is_active' })
      const r = update('users', id, pick(v, ['full_name', 'phone', 'role_id', 'branch_id', 'is_active']))
      assertAdminRemains()
      return stripHash(r)
    },
  },
  'users.setPassword': {
    allow: any('users'),
    run: ({ id, password }, ctx) => {
      assertCanManageUser(ctx, id)
      setPassword(id, password)
      // Parol almashtirilsa — shu foydalanuvchining ochiq sessiyalari yopiladi (o'zi bo'lsa, joriy sessiyadan boshqalari)
      ctx.after?.({ revokeUser: id })
      return { id }
    },
  },
  'users.delete': {
    allow: any('users'),
    run: ({ id }, ctx) => {
      if (id === ctx.user.id) throw new DbError("O'zingizni o'chira olmaysiz")
      assertCanManageUser(ctx, id)
      remove('users', id)
      assertAdminRemains()
      return { id }
    },
  },

  'employees.save': {
    allow: any('employees'),
    run: ({ id, values }, ctx) => {
      const v = values || {}
      const role = need(find('roles', v.role_id), 'Rol')
      assertCanGrantRole(ctx, role.id)
      const userBranch = Array.isArray(role.permissions) && role.permissions.includes('*') ? null : v.branch_id
      const empData = {
        branch_id: v.branch_id,
        position: v.position,
        specialty: v.specialty,
        hire_date: v.hire_date,
        salary_type: v.salary_type,
        salary_amount: v.salary_type === 'percent' ? null : v.salary_amount,
        salary_percent: v.salary_type === 'percent' ? v.salary_percent : null,
        status: v.status,
      }
      if (!id) {
        const nu = createUser({ full_name: v.full_name, phone: v.phone, password: v.password, role_id: v.role_id, branch_id: userBranch })
        return insert('employees', { ...empData, user_id: nu.id })
      }
      const employee = need(find('employees', id), 'Xodim')
      assertCanManageUser(ctx, employee.user_id)
      if (employee.user_id === ctx.user.id && v.status === 'ketgan') throw new DbError("O'zingizni «ketgan» qila olmaysiz", { field: 'status' })
      update('users', employee.user_id, { full_name: v.full_name, phone: v.phone, role_id: v.role_id, branch_id: userBranch, is_active: v.status !== 'ketgan' })
      if (v.password) {
        setPassword(employee.user_id, v.password)
        ctx.after?.({ revokeUser: employee.user_id })
      }
      const e = update('employees', employee.id, empData)
      if (v.status === 'ketgan') {
        const active = rows('groups').filter((g) => g.teacher_id === employee.id && (g.status === 'faol' || g.status === 'yangi'))
        if (active.length) throw new DbError(`Avval ${active.map((g) => g.name).join(', ')} guruh(lar)iga boshqa o'qituvchi tayinlang`, { field: 'status' })
      }
      assertAdminRemains()
      return e
    },
  },
  'employees.delete': {
    allow: any('employees'),
    run: ({ id }, ctx) => {
      const emp = need(find('employees', id), 'Xodim')
      if (emp.user_id === ctx.user.id) throw new DbError("O'zingizni o'chira olmaysiz")
      assertCanManageUser(ctx, emp.user_id)
      remove('employees', emp.id)
      remove('users', emp.user_id)
      assertAdminRemains()
      return { id }
    },
  },

  // ---------- Profil ----------
  'profile.update': {
    allow: anyone,
    run: ({ full_name, phone }, ctx) => {
      const r = update('users', ctx.user.id, { full_name, phone })
      if (ctx.student) update('students', ctx.student.id, { full_name })
      return stripHash(r)
    },
  },

  // ---------- O'quvchilar va ota-onalar ----------
  'students.save': {
    allow: manage('students'),
    run: ({ id, values }) => {
      const v = values || {}
      const digits = (p) => String(p || '').replace(/\D/g, '')
      const dup = rows('students').find((s) => s.id !== id && digits(s.phone) === digits(v.phone) && String(s.full_name).toLowerCase() === String(v.full_name || '').toLowerCase())
      if (dup) throw new DbError(`Bu ism va telefon bilan o'quvchi allaqachon bor (#${dup.id})`, { field: 'full_name' })
      const data = { full_name: v.full_name, phone: v.phone, birth_date: v.birth_date, gender: v.gender, branch_id: v.branch_id, address: v.address }
      if (id) return update('students', id, { ...data, status: v.status })
      const s = insert('students', { ...data, status: 'faol' })
      if (v.group_id) enroll(s.id, v.group_id, { status: v.enroll_status || 'faol', joined_at: v.joined_at || today(), discount_percent: v.discount_percent || 0 })
      if (v.parent_name) {
        const p = insert('parents', { full_name: v.parent_name, phone: v.parent_phone })
        insert('student_parents', { student_id: s.id, parent_id: p.id, relation: v.parent_relation })
      }
      return s
    },
  },
  'students.delete': {
    allow: manage('students'),
    run: ({ id }) => {
      const student = need(find('students', id), "O'quvchi")
      const uid = student.user_id
      remove('students', student.id)
      if (uid) {
        if (blockersOf('users', uid).length) update('users', uid, { is_active: false })
        else remove('users', uid)
      }
      return { id }
    },
  },
  'students.openCabinet': {
    allow: any('users'),
    run: ({ id, phone, password }, ctx) => {
      const student = need(find('students', id), "O'quvchi")
      if (student.user_id) throw new DbError("Bu o'quvchining kabineti allaqachon ochilgan")
      const role = rows('roles').find((r) => Array.isArray(r.permissions) && r.permissions.includes('cabinet') && !r.permissions.includes('*'))
      if (!role) throw new DbError("«O'quvchi kabineti» ruxsatli rol topilmadi. Avval «Rollar» bo'limida yarating.")
      assertCanGrantRole(ctx, role.id)
      const u = createUser({ full_name: student.full_name, phone, password, role_id: role.id, branch_id: student.branch_id })
      update('students', student.id, { user_id: u.id })
      return { id: u.id }
    },
  },
  'parents.save': {
    allow: any('parents'),
    run: ({ id, values }) => {
      const v = values || {}
      const data = { full_name: v.full_name, phone: v.phone, telegram_id: v.telegram_id }
      if (id) return update('parents', id, data)
      const p = insert('parents', data)
      if (v.student_id) insert('student_parents', { student_id: v.student_id, parent_id: p.id, relation: v.relation })
      return p
    },
  },
  'parents.link': {
    allow: (ctx) => (ctx.can('parents') || (ctx.can('students') && ctx.teacherId == null) ? true : NO),
    run: ({ studentId, values }) => {
      const v = values || {}
      need(find('students', studentId), "O'quvchi")
      const pid = v.mode === 'existing' ? v.parent_id : insert('parents', { full_name: v.full_name, phone: v.phone, telegram_id: v.telegram_id }).id
      insert('student_parents', { student_id: studentId, parent_id: pid, relation: v.relation })
      return { parent_id: pid }
    },
  },
  'parents.editLink': {
    allow: (ctx) => (ctx.can('parents') || (ctx.can('students') && ctx.teacherId == null) ? true : NO),
    run: ({ studentId, parentId, values }) => {
      const v = values || {}
      update('parents', parentId, { full_name: v.full_name, phone: v.phone, telegram_id: v.telegram_id })
      removeWhere('student_parents', (x) => x.student_id === studentId && x.parent_id === parentId, { silent: true })
      insert('student_parents', { student_id: studentId, parent_id: parentId, relation: v.relation }, { silent: true })
      return { parent_id: parentId }
    },
  },
  'parents.unlink': {
    allow: (ctx) => (ctx.can('parents') || (ctx.can('students') && ctx.teacherId == null) ? true : NO),
    run: ({ studentId, parentId }) => ({ count: removeWhere('student_parents', (x) => x.student_id === studentId && x.parent_id === parentId) }),
  },

  // ---------- O'quv jarayoni ----------
  'groups.save': {
    allow: manage('groups'),
    run: ({ values, slots }) => {
      const v = pick(values, ['id', 'course_id', 'branch_id', 'teacher_id', 'room_id', 'name', 'start_date', 'end_date', 'max_students', 'monthly_price', 'status'])
      if (!v.id) delete v.id
      const cleanSlots = Array.isArray(slots) ? slots.map((s) => pick(s, ['weekday', 'start_time', 'end_time', 'room_id'])) : null
      return saveGroup(v, cleanSlots)
    },
  },
  'groups.setStatus': {
    allow: manage('groups'),
    run: ({ id, status }) => {
      const g = need(find('groups', id), 'Guruh')
      return saveGroup({ ...g, status }, null)
    },
  },
  'groups.setSchedule': {
    allow: manage('groups', 'schedule'),
    run: ({ id, slots }) => {
      setGroupSchedule(id, (Array.isArray(slots) ? slots : []).map((s) => ({ ...pick(s, ['weekday', 'start_time', 'end_time']), room_id: s.room_id || null })))
      return { id }
    },
  },
  'enrollments.add': {
    allow: manage('groups', 'students'),
    run: ({ studentId, groupId, status, joined_at, discount_percent }) => enroll(Number(studentId), Number(groupId), { status, joined_at, discount_percent: discount_percent || 0 }),
  },
  'enrollments.change': {
    allow: manage('groups', 'students'),
    run: ({ id, patch }) => changeEnrollment(id, pick(patch, ['status', 'joined_at', 'left_at', 'discount_percent', 'leave_reason'])),
  },

  'lessons.save': {
    allow: any('lessons'),
    run: ({ id, values }, ctx) => {
      const v = values || {}
      const old = id ? need(find('lessons', id), 'Dars') : null
      const g = old ? old.group_id : v.group_id
      if (old) assertOwnLesson(ctx, old)
      else assertOwnGroup(ctx, g)
      const clash = rows('lessons').find((l) => l.id !== id && l.group_id === g && l.lesson_date === v.lesson_date && l.start_time === v.start_time)
      if (clash) throw new DbError('Bu guruhda shu sana va vaqtda dars allaqachon bor', { field: 'start_time' })
      const data = { group_id: g, lesson_date: v.lesson_date, start_time: v.start_time, teacher_id: v.teacher_id, room_id: v.room_id, topic: v.topic, status: v.status }
      return old ? update('lessons', id, data) : insert('lessons', data)
    },
  },
  'lessons.setStatus': {
    allow: any('lessons'),
    run: ({ id, status }, ctx) => {
      assertOwnLesson(ctx, need(find('lessons', id), 'Dars'))
      return update('lessons', id, { status })
    },
  },
  'lessons.generate': {
    allow: manage('groups', 'lessons'),
    run: ({ groupId, from, to }) => {
      const n = generateLessons(groupId, from, to, { silent: false })
      if (!n) throw new DbError("Yangi dars qo'shilmadi: oraliqda jadval bo'yicha barcha darslar allaqachon bor yoki guruh jadvali bo'sh")
      return { count: n }
    },
  },
  'attendance.save': {
    allow: any('lessons'),
    run: ({ lessonId, entries, topic }, ctx) => {
      assertOwnLesson(ctx, need(find('lessons', lessonId), 'Dars'))
      const list = (Array.isArray(entries) ? entries : []).map((e) => ({ student_id: Number(e.student_id), status: e.status || null, note: e.note || null }))
      saveAttendance(lessonId, list, { topic: topic ?? null })
      return { id: lessonId }
    },
  },

  // ---------- Baholash ----------
  'homeworks.grade': {
    allow: any('homeworks'),
    run: ({ homeworkId, scores }, ctx) => {
      const hw = need(find('homeworks', homeworkId), 'Uy vazifasi')
      assertOwnLesson(ctx, need(find('lessons', hw.lesson_id), 'Dars'))
      const subs = new Map(rows('homework_submissions').filter((s) => s.homework_id === hw.id).map((s) => [s.student_id, s]))
      for (const [sid, raw] of Object.entries(scores || {})) {
        const studentId = Number(sid)
        const v = raw === '' || raw == null ? null : Number(raw)
        if (v != null && (!Number.isInteger(v) || v < 0 || v > hw.max_score)) throw new DbError(`Ball 0 dan ${hw.max_score} gacha butun son bo'lsin`)
        const ex = subs.get(studentId)
        const patch = { score: v, checked_by: v == null ? null : ctx.employee?.id ?? null, checked_at: v == null ? null : new Date().toISOString() }
        if (ex) update('homework_submissions', ex.id, patch)
        else if (v != null) insert('homework_submissions', { homework_id: hw.id, student_id: studentId, ...patch })
      }
      return { id: hw.id }
    },
  },
  /** Javob: o'quvchining o'zi (kabinet) yoki uy vazifalari ruxsati bor xodim */
  'homeworks.answer': {
    allow: (ctx) => (ctx.can('homeworks') || (ctx.can('cabinet') && ctx.student) ? true : NO),
    run: ({ homeworkId, studentId, answer_text, file_url, submitted_at }, ctx) => {
      const hw = need(find('homeworks', homeworkId), 'Uy vazifasi')
      const self = !ctx.can('homeworks')
      const sid = self ? ctx.student.id : Number(studentId)
      if (!self) assertOwnLesson(ctx, need(find('lessons', hw.lesson_id), 'Dars'))
      if (file_url && !/^https?:\/\//i.test(file_url)) throw new DbError('Havola http:// yoki https:// bilan boshlansin', { field: 'file_url' })
      const data = { answer_text, file_url, submitted_at: self || !submitted_at ? new Date().toISOString() : submitted_at }
      const ex = rows('homework_submissions').find((s) => s.homework_id === hw.id && s.student_id === sid)
      return ex ? update('homework_submissions', ex.id, data) : insert('homework_submissions', { homework_id: hw.id, student_id: sid, ...data })
    },
  },
  'exams.save': {
    allow: any('exams'),
    run: ({ id, values }, ctx) => {
      const v = values || {}
      const old = id ? need(find('exams', id), 'Imtihon') : null
      const data = { group_id: old ? old.group_id : v.group_id, title: v.title, exam_type: v.exam_type, exam_date: v.exam_date, max_score: v.max_score, pass_score: v.pass_score }
      assertOwnGroup(ctx, data.group_id)
      if (!old) return insert('exams', data)
      const over = rows('exam_results').find((r) => r.exam_id === id && r.score > Number(v.max_score))
      if (over) throw new DbError(`Kiritilgan natijalardan biri (${over.score}) yangi maksimal balldan katta`, { field: 'max_score' })
      return update('exams', id, data)
    },
  },
  'exams.saveResults': {
    allow: any('exams'),
    run: ({ examId, results }, ctx) => {
      const exam = need(find('exams', examId), 'Imtihon')
      assertOwnGroup(ctx, exam.group_id)
      const existing = new Map(rows('exam_results').filter((r) => r.exam_id === exam.id).map((r) => [r.student_id, r]))
      for (const [sid, v] of Object.entries(results || {})) {
        const studentId = Number(sid)
        const r = existing.get(studentId)
        if (v?.score === '' || v?.score == null) {
          if (r) remove('exam_results', r.id)
          continue
        }
        const score = Number(String(v.score).replace(',', '.'))
        if (!Number.isFinite(score) || score < 0 || score > exam.max_score) throw new DbError(`Ball 0 dan ${exam.max_score} gacha bo'lsin`)
        const data = { score, comment: v.comment || null }
        if (r) update('exam_results', r.id, data)
        else insert('exam_results', { exam_id: exam.id, student_id: studentId, ...data })
      }
      return { id: exam.id }
    },
  },
  'certificates.issue': {
    allow: any('certificates'),
    run: ({ values }) => {
      const v = values || {}
      const sid = Number(v.student_id)
      const cert = insert('certificates', { student_id: sid, group_id: v.group_id, certificate_no: v.certificate_no, issued_at: v.issued_at, final_score: v.final_score, file_url: v.file_url })
      if (v.finish) {
        const e = rows('enrollments').find((x) => x.student_id === sid && x.group_id === v.group_id)
        if (e && e.status !== 'tugatgan') changeEnrollment(e.id, { status: 'tugatgan', left_at: e.left_at || v.issued_at })
      }
      return cert
    },
  },

  // ---------- Moliya ----------
  'payments.receive': {
    allow: any('payments'),
    run: (a, ctx) =>
      receivePayment({
        student_id: Number(a.student_id),
        amount: a.amount,
        method: a.method,
        invoice: a.invoice === 'auto' ? 'auto' : a.invoice == null || a.invoice === '' ? null : Number(a.invoice),
        paid_at: a.paid_at,
        comment: a.comment,
        branch_id: a.branch_id,
        // Kim qabul qilgani — faqat sessiyadan
        received_by: ctx.user.id,
      }),
  },
  'payments.delete': {
    allow: any('payments'),
    run: ({ id }) => {
      deletePayment(id)
      return { id }
    },
  },
  'invoices.generate': {
    allow: any('invoices'),
    run: ({ period, branchId = null, groupId = null, prorate, dueDay }, ctx) => {
      // Filial xodimi faqat o'z filiali uchun
      const opts = { branchId: ctx.branchId ?? branchId, groupId }
      if (prorate !== undefined) opts.prorate = prorate
      if (dueDay !== undefined) opts.dueDay = dueDay
      return generateInvoices(period, opts)
    },
  },
  'invoices.update': {
    allow: any('invoices'),
    run: ({ id, amount, discount_amount, due_date }) => updateInvoice(id, { amount, discount_amount: discount_amount || 0, due_date }),
  },
  'invoices.delete': {
    allow: any('invoices'),
    run: ({ id }) => {
      deleteInvoice(id)
      return { id }
    },
  },
  'salaries.generate': {
    allow: any('salaries'),
    run: ({ period, branchId = null }, ctx) => generateSalaries(period, { branchId: ctx.branchId ?? branchId }),
  },
  'salaries.update': { allow: any('salaries'), run: ({ id, bonus, penalty }) => updateSalary(id, { bonus: bonus || 0, penalty: penalty || 0 }) },
  'salaries.pay': { allow: any('salaries'), run: ({ id }) => paySalary(id) },
  'salaries.unpay': { allow: any('salaries'), run: ({ id }) => unpaySalary(id) },

  // ---------- Marketing va aloqa ----------
  'leads.setStatus': { allow: any('leads'), run: ({ id, status }) => update('leads', id, { status }) },
  'leads.activity': {
    allow: any('leads'),
    run: ({ id, activity_type, note, next_contact_at, newStatus }) => addLeadActivity(id, { activity_type, note, next_contact_at, newStatus }),
  },
  'leads.convert': {
    allow: (ctx) => (ctx.can('leads') && ctx.teacherId == null ? true : NO),
    run: ({ id, opts }) => convertLead(id, pick(opts, ['branch_id', 'group_id', 'enroll_status', 'joined_at', 'birth_date', 'gender'])),
  },
  'notifications.create': {
    allow: any('notifications'),
    run: (a) => createNotification(pick(a, ['user_id', 'student_id', 'parent_id', 'channel', 'message'])),
  },
  'notifications.mark': {
    allow: any('notifications'),
    run: ({ id, status }) => markNotification(id, status),
  },
  'notifications.debtReminders': {
    allow: any('notifications'),
    run: ({ studentIds }) => createDebtReminders((Array.isArray(studentIds) ? studentIds : []).map(Number)),
  },

  // ---------- Nazorat va sozlamalar ----------
  'audit.clear': {
    allow: any('audit'),
    run: () => {
      clearAudit()
      return { ok: true }
    },
  },
  'settings.update': {
    allow: any('settings'),
    run: ({ patch }) => {
      const p = pick(patch, ['centerName', 'phone', 'address', 'dueDay', 'receiptNote', 'telegramToken'])
      const LIMITS = { centerName: 120, phone: 40, address: 200, receiptNote: 200, telegramToken: 100 }
      for (const [k, max] of Object.entries(LIMITS)) {
        if (p[k] === undefined) continue
        p[k] = p[k] == null ? '' : String(p[k]).trim()
        if (p[k].length > max) throw new DbError(`Ko'pi bilan ${max} ta belgi bo'lsin`, { field: k })
      }
      if (p.centerName !== undefined && !p.centerName) throw new DbError("O'quv markazi nomini kiriting", { field: 'centerName' })
      if (p.dueDay !== undefined) {
        const d = Number(p.dueDay)
        if (!Number.isInteger(d) || d < 1 || d > 28) throw new DbError("To'lov kuni 1 dan 28 gacha bo'lsin", { field: 'dueDay' })
        p.dueDay = d
      }
      if (p.telegramToken !== undefined) {
        p.telegramToken = String(p.telegramToken || '').trim()
        if (p.telegramToken && !isBotToken(p.telegramToken)) throw new DbError("Token formati noto'g'ri. BotFather bergan tokenni to'liq nusxalang (123456:ABC…).", { field: 'telegramToken' })
      }
      updateSettings(p)
      return { ok: true }
    },
  },
}
