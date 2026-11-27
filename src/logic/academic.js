// O'quv jarayoni mantig'i: jadval, to'qnashuvlar, darslarni yaratish, davomat, guruhga yozish.

import { rows, find, insert, update, remove, removeWhere, transaction, DbError, getMeta, setMeta, getActor } from '../db/store.js'
import { today, addDays, eachDay, isoWeekday, timeToMin, addMinutes, maxDate, minDate, tsDate } from '../lib/dates.js'
import { WEEKDAYS, fmtTime } from '../lib/format.js'

export const LESSON_HORIZON_DAYS = 28
export const ACTIVE_GROUP = ['yangi', 'faol']
export const ACTIVE_ENROLLMENT = ['sinov', 'faol']

// ---------- Jadval ----------
export function lessonMinutes(group) {
  const c = group && find('courses', group.course_id)
  return c?.lesson_minutes || 90
}

/** Darsning tugash vaqti: jadvaldan, bo'lmasa kurs davomiyligidan */
export function lessonEnd(lesson) {
  const wd = isoWeekday(lesson.lesson_date)
  const s = rows('group_schedules').find((x) => x.group_id === lesson.group_id && x.weekday === wd && x.start_time === lesson.start_time)
  if (s) return s.end_time
  return addMinutes(lesson.start_time, lessonMinutes(find('groups', lesson.group_id)))
}

const overlaps = (a1, a2, b1, b2) => timeToMin(a1) < timeToMin(b2) && timeToMin(b1) < timeToMin(a2)

/**
 * Guruh jadvali boshqa faol guruhlar bilan xona yoki o'qituvchi bo'yicha to'qnashadimi.
 * slots: [{ weekday, start_time, end_time, room_id }]
 */
export function findConflicts(group, slots) {
  const out = []
  const others = rows('groups').filter((g) => g.id !== group.id && ACTIVE_GROUP.includes(g.status))
  const otherIds = new Set(others.map((g) => g.id))
  const schedules = rows('group_schedules').filter((s) => otherIds.has(s.group_id))
  for (const slot of slots) {
    const roomId = slot.room_id ?? group.room_id
    for (const s of schedules) {
      if (s.weekday !== slot.weekday || !overlaps(slot.start_time, slot.end_time, s.start_time, s.end_time)) continue
      const og = find('groups', s.group_id)
      const oRoom = s.room_id ?? og.room_id
      const when = `${WEEKDAYS[slot.weekday - 1]} ${fmtTime(s.start_time)}–${fmtTime(s.end_time)}`
      if (roomId && oRoom === roomId) {
        out.push({ type: 'room', message: `${find('rooms', roomId)?.name || 'Xona'} band: ${when} «${og.name}» guruhida dars bor` })
      }
      if (group.teacher_id && og.teacher_id === group.teacher_id) {
        const tname = find('users', find('employees', group.teacher_id)?.user_id)?.full_name || "O'qituvchi"
        out.push({ type: 'teacher', message: `${tname} band: ${when} «${og.name}» guruhida dars o'tadi` })
      }
    }
  }
  return out
}

function assertNoConflicts(group, slots) {
  if (!ACTIVE_GROUP.includes(group.status)) return
  const c = findConflicts(group, slots)
  if (c.length) throw new DbError(c[0].message + (c.length > 1 ? ` (yana ${c.length - 1} ta to'qnashuv)` : ''), { code: 'conflict', field: 'schedule' })
}

/** Guruh jadvalini to'liq almashtiradi */
export function setGroupSchedule(groupId, slots) {
  return transaction(() => {
    const g = find('groups', groupId)
    if (!g) throw new DbError('Guruh topilmadi')
    const seen = new Set()
    for (const s of slots) {
      const k = `${s.weekday}-${s.start_time}`
      if (seen.has(k)) throw new DbError(`${WEEKDAYS[s.weekday - 1]} kuni ${s.start_time} takrorlangan`, { field: 'schedule' })
      seen.add(k)
    }
    assertNoConflicts(g, slots)
    const current = rows('group_schedules').filter((s) => s.group_id === groupId)
    const key = (s) => `${s.weekday}-${s.start_time}`
    const wanted = new Map(slots.map((s) => [key(s), s]))
    for (const s of current) {
      const w = wanted.get(key(s))
      if (!w) remove('group_schedules', s.id)
      else {
        update('group_schedules', s.id, { end_time: w.end_time, room_id: w.room_id ?? null })
        wanted.delete(key(s))
      }
    }
    for (const s of wanted.values()) {
      insert('group_schedules', { group_id: groupId, weekday: s.weekday, start_time: s.start_time, end_time: s.end_time, room_id: s.room_id ?? null })
    }
    rebuildFutureLessons(groupId)
  })
}

/** Guruhni saqlash (yangi yoki mavjud) va jadval */
export function saveGroup(values, slots) {
  return transaction(() => {
    const isNew = !values.id
    const g = isNew ? insert('groups', values) : update('groups', values.id, values)
    if (slots) {
      setGroupSchedule(g.id, slots)
    } else {
      const own = rows('group_schedules').filter((s) => s.group_id === g.id)
      assertNoConflicts(g, own)
      rebuildFutureLessons(g.id)
    }
    return find('groups', g.id)
  })
}

// ---------- Darslar ----------
/** [from, to] oralig'ida jadval bo'yicha yetishmayotgan darslarni yaratadi */
export function generateLessons(groupId, from, to, { silent = true } = {}) {
  return transaction(() => {
    const g = find('groups', groupId)
    if (!g) return 0
    const start = maxDate(from, g.start_date)
    const end = minDate(to, g.end_date || to)
    if (!start || !end || start > end) return 0
    const schedules = rows('group_schedules').filter((s) => s.group_id === groupId)
    if (!schedules.length) return 0
    const existing = new Set(rows('lessons').filter((l) => l.group_id === groupId).map((l) => `${l.lesson_date} ${l.start_time}`))
    let n = 0
    for (const d of eachDay(start, end)) {
      const wd = isoWeekday(d)
      for (const s of schedules) {
        if (s.weekday !== wd || existing.has(`${d} ${s.start_time}`)) continue
        insert('lessons', { group_id: groupId, teacher_id: g.teacher_id, room_id: s.room_id ?? g.room_id, lesson_date: d, start_time: s.start_time, status: 'rejada' }, { silent })
        existing.add(`${d} ${s.start_time}`)
        n++
      }
    }
    return n
  })
}

function hasLessonData(lessonId) {
  return rows('attendance').some((a) => a.lesson_id === lessonId) || rows('homeworks').some((h) => h.lesson_id === lessonId)
}

/** Kelajakdagi rejadagi darslarni joriy jadval/o'qituvchi/xona bo'yicha qayta quradi */
export function rebuildFutureLessons(groupId) {
  return transaction(() => {
    const g = find('groups', groupId)
    if (!g) return
    const t = today()
    removeWhere('lessons', (l) => l.group_id === groupId && l.lesson_date >= t && l.status === 'rejada' && !hasLessonData(l.id), { silent: true })
    const horizon = addDays(t, LESSON_HORIZON_DAYS)
    if (g.status === 'faol' || g.status === 'yangi') {
      const from = maxDate(t, g.start_date)
      generateLessons(groupId, from, horizon)
    }
    setMeta((m) => ({ ...m, lessonsUntil: { ...(m.lessonsUntil || {}), [groupId]: horizon } }))
  })
}

/** Ilova ochilganda: faol guruhlar uchun darslarni oldinga yaratib qo'yadi */
export function ensureLessonHorizon() {
  return transaction(() => {
    const t = today()
    const horizon = addDays(t, LESSON_HORIZON_DAYS)
    const until = { ...(getMeta().lessonsUntil || {}) }
    let created = 0
    let changed = false
    for (const g of rows('groups')) {
      if (g.status !== 'faol' && g.status !== 'yangi') continue
      const last = until[g.id]
      if (last && last >= horizon) continue
      const from = last ? addDays(last, 1) : maxDate(g.start_date, tsDate(g.created_at) || g.start_date)
      created += generateLessons(g.id, from, horizon)
      until[g.id] = horizon
      changed = true
    }
    if (changed) setMeta((m) => ({ ...m, lessonsUntil: until }))
    return created
  })
}

// ---------- Guruhga yozilish ----------
export function enrollmentActiveOn(e, date) {
  if (e.status === 'muzlatilgan') return false
  if (e.joined_at > date) return false
  if (e.left_at && e.left_at < date) return false
  if ((e.status === 'chiqqan' || e.status === 'tugatgan') && !e.left_at) return false
  return true
}

export function activeCount(groupId) {
  return rows('enrollments').filter((e) => e.group_id === groupId && ACTIVE_ENROLLMENT.includes(e.status)).length
}

export function enroll(studentId, groupId, { joined_at = today(), status = 'faol', discount_percent = 0 } = {}) {
  return transaction(() => {
    const g = find('groups', groupId)
    const s = find('students', studentId)
    if (!g) throw new DbError('Guruhni tanlang', { field: 'group_id' })
    if (!s) throw new DbError("O'quvchini tanlang", { field: 'student_id' })
    if (g.status === 'tugagan' || g.status === 'bekor') throw new DbError(`«${g.name}» guruhi ${g.status}, unga qo'shib bo'lmaydi`, { field: 'group_id' })
    const n = activeCount(groupId)
    const existing = rows('enrollments').find((e) => e.student_id === studentId && e.group_id === groupId)
    if (existing && ACTIVE_ENROLLMENT.concat('muzlatilgan').includes(existing.status)) {
      throw new DbError(`${s.full_name} allaqachon «${g.name}» guruhida`, { field: 'student_id' })
    }
    if (n >= g.max_students) throw new DbError(`«${g.name}» guruhi to'lgan (${n}/${g.max_students})`, { field: 'group_id' })
    let e
    if (existing) {
      e = update('enrollments', existing.id, { status, joined_at, left_at: null, leave_reason: null, discount_percent })
    } else {
      e = insert('enrollments', { student_id: studentId, group_id: groupId, joined_at, status, discount_percent })
    }
    if (s.status === 'ketgan') update('students', studentId, { status: 'faol' })
    return e
  })
}

export function changeEnrollment(id, patch) {
  return transaction(() => {
    const e = find('enrollments', id)
    if (!e) throw new DbError('Yozilish topilmadi')
    const next = { ...patch }
    const st = next.status ?? e.status
    if (st === 'chiqqan' || st === 'tugatgan') {
      next.left_at = next.left_at || e.left_at || today()
    } else {
      next.left_at = null
      if (ACTIVE_ENROLLMENT.includes(st) && !ACTIVE_ENROLLMENT.includes(e.status)) {
        const g = find('groups', e.group_id)
        const n = activeCount(e.group_id)
        if (n >= g.max_students) throw new DbError(`«${g.name}» guruhi to'lgan (${n}/${g.max_students})`, { field: 'status' })
      }
    }
    return update('enrollments', id, next)
  })
}

// ---------- Davomat ----------
/** Dars uchun o'quvchilar ro'yxati: o'sha kuni guruhda bo'lganlar + oldin belgilanganlar */
export function lessonRoster(lesson) {
  const marked = new Set(rows('attendance').filter((a) => a.lesson_id === lesson.id).map((a) => a.student_id))
  const ids = new Set(marked)
  for (const e of rows('enrollments')) {
    if (e.group_id === lesson.group_id && enrollmentActiveOn(e, lesson.lesson_date)) ids.add(e.student_id)
  }
  return Array.from(ids)
    .map((id) => find('students', id))
    .filter(Boolean)
    .sort((a, b) => a.full_name.localeCompare(b.full_name))
}

/** entries: [{ student_id, status|null, note }] */
export function saveAttendance(lessonId, entries, { topic, markDone = true } = {}) {
  return transaction(() => {
    const lesson = find('lessons', lessonId)
    if (!lesson) throw new DbError('Dars topilmadi')
    if (lesson.status === 'bekor') throw new DbError("Bekor qilingan dars uchun davomat belgilanmaydi. Avval dars holatini o'zgartiring.")
    const existing = new Map(rows('attendance').filter((a) => a.lesson_id === lessonId).map((a) => [a.student_id, a]))
    for (const en of entries) {
      const ex = existing.get(en.student_id)
      if (!en.status) {
        if (ex) remove('attendance', ex.id)
        continue
      }
      if (ex) {
        if (ex.status !== en.status || (ex.note || '') !== (en.note || '')) update('attendance', ex.id, { status: en.status, note: en.note || null, marked_by: getActor() })
      } else {
        insert('attendance', { lesson_id: lessonId, student_id: en.student_id, status: en.status, note: en.note || null, marked_by: getActor() })
      }
    }
    const patch = {}
    if (topic !== undefined) patch.topic = topic
    if (markDone && entries.some((e) => e.status)) patch.status = "o'tildi"
    if (Object.keys(patch).length) update('lessons', lessonId, patch)
  })
}

export function attendanceStats(list) {
  const c = { keldi: 0, kelmadi: 0, kechikdi: 0, sababli: 0 }
  for (const a of list) c[a.status] = (c[a.status] || 0) + 1
  const total = list.length
  const present = c.keldi + c.kechikdi
  return { ...c, total, present, percent: total ? Math.round((present / total) * 100) : null }
}

// ---------- Sertifikat raqami ----------
export function nextCertificateNo(date = today()) {
  const year = date.slice(0, 4)
  const prefix = `KX-${year}-`
  let max = 0
  for (const c of rows('certificates')) {
    if (c.certificate_no?.startsWith(prefix)) max = Math.max(max, Number(c.certificate_no.slice(prefix.length)) || 0)
  }
  return prefix + String(max + 1).padStart(4, '0')
}

/** O'quvchining guruhdagi imtihonlar bo'yicha o'rtacha foizi */
export function averageExamPercent(studentId, groupId) {
  const exams = rows('exams').filter((e) => e.group_id === groupId)
  const res = rows('exam_results').filter((r) => r.student_id === studentId)
  const list = exams
    .map((ex) => {
      const r = res.find((x) => x.exam_id === ex.id)
      return r ? (r.score / ex.max_score) * 100 : null
    })
    .filter((x) => x != null)
  if (!list.length) return null
  return Math.round((list.reduce((a, b) => a + b, 0) / list.length) * 100) / 100
}
