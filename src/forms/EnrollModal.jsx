import { useMemo } from 'react'
import { EntityModal } from '../components/Form.jsx'
import { useTable } from '../db/hooks.js'
import { activeCount, ACTIVE_ENROLLMENT } from '../logic/academic.js'
import { exec } from '../db/actions.js'
import { enumOptions } from '../db/schema.js'
import { today } from '../lib/dates.js'
import { fmtPhone } from '../lib/format.js'

/** O'quvchini guruhga yozish: guruh yoki o'quvchi oldindan tanlangan bo'lishi mumkin */
export function EnrollModal({ open, onClose, groupId = null, studentId = null }) {
  const students = useTable('students')
  const groups = useTable('groups')
  const enrollments = useTable('enrollments')

  const busyIds = useMemo(() => {
    if (!groupId) return new Set()
    return new Set(enrollments.filter((e) => e.group_id === groupId && (ACTIVE_ENROLLMENT.includes(e.status) || e.status === 'muzlatilgan')).map((e) => e.student_id))
  }, [enrollments, groupId])

  const studentOptions = useMemo(
    () =>
      students
        .filter((s) => !busyIds.has(s.id) && s.status !== 'ketgan')
        .map((s) => ({ value: s.id, label: s.full_name, sub: fmtPhone(s.phone) }))
        .sort((a, b) => a.label.localeCompare(b.label)),
    [students, busyIds],
  )
  const groupOptions = useMemo(() => {
    const mine = new Set(enrollments.filter((e) => e.student_id === studentId && (ACTIVE_ENROLLMENT.includes(e.status) || e.status === 'muzlatilgan')).map((e) => e.group_id))
    return groups
      .filter((g) => (g.status === 'faol' || g.status === 'yangi') && !mine.has(g.id))
      .map((g) => ({ value: g.id, label: `${g.name} (${activeCount(g.id)}/${g.max_students})` }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groups, enrollments, studentId, open])

  const fields = [
    groupId
      ? null
      : { name: 'group_id', label: 'Guruh', type: 'select', required: true, options: groupOptions, span: true },
    studentId ? null : { name: 'student_id', label: "O'quvchi", type: 'combo', required: true, options: studentOptions, span: true, hint: "Ro'yxatda yo'q bo'lsa — avval «Yangi o'quvchi» qo'shing" },
    { name: 'status', label: 'Holati', type: 'select', placeholder: false, options: [{ value: 'faol', label: 'Faol (to‘lov hisoblanadi)' }, { value: 'sinov', label: 'Sinov darsi (bepul)' }] },
    { name: 'joined_at', label: "Qo'shilish sanasi", type: 'date', required: true },
    { name: 'discount_percent', label: 'Chegirma', type: 'number', suffix: '%', min: 0, max: 100 },
  ].filter(Boolean)

  return (
    <EntityModal
      open={open}
      onClose={onClose}
      title="Guruhga yozish"
      fields={fields}
      initial={{ group_id: groupId, student_id: studentId, status: 'faol', joined_at: today(), discount_percent: 0 }}
      onSubmit={(v) => exec('enrollments.add', { studentId: studentId || v.student_id, groupId: groupId || v.group_id, status: v.status, joined_at: v.joined_at, discount_percent: v.discount_percent || 0 })}
      successText="Guruhga yozildi"
      submitText="Yozish"
    />
  )
}

/** Yozilish holatini o'zgartirish (sinov → faol, muzlatish, chiqarish) */
export function EnrollmentEditModal({ open, onClose, enrollment }) {
  const fields = [
    { name: 'status', label: 'Holati', type: 'select', required: true, placeholder: false, options: enumOptions('enrollments.status') },
    { name: 'joined_at', label: "Qo'shilgan sana", type: 'date', required: true },
    { name: 'left_at', label: 'Chiqqan sana', type: 'date', show: (v) => v.status === 'chiqqan' || v.status === 'tugatgan', required: (v) => v.status === 'chiqqan' || v.status === 'tugatgan' },
    { name: 'leave_reason', label: 'Ketish sababi', type: 'textarea', span: true, rows: 2, show: (v) => v.status === 'chiqqan' },
    { name: 'discount_percent', label: 'Chegirma', type: 'number', suffix: '%', min: 0, max: 100 },
  ]
  return (
    <EntityModal
      open={open}
      onClose={onClose}
      title="Guruhdagi holat"
      fields={fields}
      initial={enrollment ? { ...enrollment, left_at: enrollment.left_at || today() } : {}}
      onSubmit={(v) =>
        exec('enrollments.change', {
          id: enrollment.id,
          patch: {
            status: v.status,
            joined_at: v.joined_at,
            left_at: v.left_at,
            leave_reason: v.status === 'chiqqan' ? v.leave_reason : null,
            discount_percent: v.discount_percent || 0,
          },
        })
      }
      successText="Saqlandi"
      intro={<div className="form-note">Chegirma keyingi yaratiladigan oylik hisoblarga qo&apos;llanadi. Mavjud hisobni «Oylik hisoblar» bo&apos;limida tahrirlash mumkin.</div>}
    />
  )
}
