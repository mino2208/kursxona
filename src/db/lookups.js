// Sahifalarda tez-tez kerak bo'ladigan bog'lanishlar va ko'rinish doirasi (filial, o'qituvchi).
import { useCallback, useMemo } from 'react'
import { useTable, useById } from './hooks.js'
import { useAuth } from '../context/Auth.jsx'
import { fmtTime, WD_SHORT } from '../lib/format.js'

export function useEmployeeNames() {
  const users = useById('users')
  const employees = useTable('employees')
  return useMemo(() => {
    const m = new Map()
    for (const e of employees) m.set(e.id, users.get(e.user_id)?.full_name || `Xodim #${e.id}`)
    return m
  }, [employees, users])
}

export function useTeachers({ includeInactive = false } = {}) {
  const employees = useTable('employees')
  const names = useEmployeeNames()
  return useMemo(
    () =>
      employees
        .filter((e) => (includeInactive || e.status !== 'ketgan') && /o.qituvchi/i.test(e.position))
        .map((e) => ({ value: e.id, label: names.get(e.id), sub: e.specialty || e.position }))
        .sort((a, b) => a.label.localeCompare(b.label)),
    [employees, names, includeInactive],
  )
}

/** Foydalanuvchiga ko'rinadigan guruhlar (filial va o'qituvchi cheklovi bilan) */
export function useScope() {
  const { branchId, teacherId } = useAuth()
  const groups = useTable('groups')
  const enrollments = useTable('enrollments')
  const visibleGroups = useMemo(
    () => groups.filter((g) => (!branchId || g.branch_id === branchId) && (teacherId == null || g.teacher_id === teacherId)),
    [groups, branchId, teacherId],
  )
  const groupIds = useMemo(() => new Set(visibleGroups.map((g) => g.id)), [visibleGroups])
  const teacherStudentIds = useMemo(() => {
    if (teacherId == null) return null
    return new Set(enrollments.filter((e) => groupIds.has(e.group_id)).map((e) => e.student_id))
  }, [teacherId, enrollments, groupIds])
  const inBranch = useCallback((r) => !branchId || r.branch_id === branchId, [branchId])
  const studentVisible = useCallback(
    (s) => (teacherStudentIds ? teacherStudentIds.has(s.id) : !branchId || s.branch_id === branchId),
    [teacherStudentIds, branchId],
  )
  return { branchId, teacherId, groups: visibleGroups, groupIds, inBranch, studentVisible }
}

/** Guruh jadvalining qisqa ko'rinishi: "Du, Cho, Ju 14:00–16:00" */
export function useScheduleText() {
  const schedules = useTable('group_schedules')
  return useMemo(() => {
    const byGroup = new Map()
    for (const s of schedules) {
      if (!byGroup.has(s.group_id)) byGroup.set(s.group_id, [])
      byGroup.get(s.group_id).push(s)
    }
    const m = new Map()
    for (const [gid, list] of byGroup) {
      list.sort((a, b) => a.weekday - b.weekday || a.start_time.localeCompare(b.start_time))
      const times = new Set(list.map((s) => `${s.start_time}-${s.end_time}`))
      if (times.size === 1) {
        m.set(gid, `${list.map((s) => WD_SHORT[s.weekday - 1]).join(', ')} ${fmtTime(list[0].start_time)}–${fmtTime(list[0].end_time)}`)
      } else {
        m.set(gid, list.map((s) => `${WD_SHORT[s.weekday - 1]} ${fmtTime(s.start_time)}`).join(', '))
      }
    }
    return m
  }, [schedules])
}

export function useOptions(table, labelFn = (r) => r.name, filter = () => true) {
  const list = useTable(table)
  return useMemo(() => list.filter(filter).map((r) => ({ value: r.id, label: labelFn(r) })), [list, labelFn, filter])
}
