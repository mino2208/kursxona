import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { EntityModal } from '../components/Form.jsx'
import { useTable } from '../db/hooks.js'
import { useAuth } from '../context/Auth.jsx'
import { useTeachers } from '../db/lookups.js'
import { exec } from '../db/actions.js'
import { enumOptions } from '../db/schema.js'
import { today, addMonths, addDays, addMinutes } from '../lib/dates.js'
import { fmtMoney } from '../lib/format.js'

function suggestName(course, groups) {
  if (!course) return ''
  const base = course.name.split(/[\s(]/)[0]
  const nums = groups
    .filter((g) => g.course_id === course.id || g.name.startsWith(base + '-'))
    .map((g) => Number(g.name.split('-').pop()) || 0)
  return `${base}-${Math.max(0, ...nums) + 1}`
}

export default function GroupModal({ open, onClose, group = null }) {
  const { branchId } = useAuth()
  const courses = useTable('courses')
  const branches = useTable('branches')
  const rooms = useTable('rooms')
  const groups = useTable('groups')
  const schedules = useTable('group_schedules')
  const teachers = useTeachers()
  const navigate = useNavigate()
  const isNew = !group

  const current = useMemo(() => (group ? schedules.filter((s) => s.group_id === group.id) : []), [schedules, group])
  const uniform = current.length === 0 || (new Set(current.map((s) => `${s.start_time}-${s.end_time}-${s.room_id ?? ''}`)).size === 1 && (current[0].room_id == null || current[0].room_id === group?.room_id))
  const courseById = useMemo(() => new Map(courses.map((c) => [c.id, c])), [courses])

  const initial = group
    ? {
        ...group,
        weekdays: current.map((s) => s.weekday).sort(),
        start_time: current[0]?.start_time || '',
        end_time: current[0]?.end_time || '',
      }
    : {
        branch_id: branchId || branches[0]?.id || null,
        start_date: today(),
        status: 'yangi',
        max_students: 12,
        weekdays: [],
      }

  const fields = [
    {
      name: 'course_id',
      label: 'Kurs',
      type: 'select',
      required: true,
      options: courses.filter((c) => c.is_active || c.id === group?.course_id).map((c) => ({ value: c.id, label: `${c.name} — ${fmtMoney(c.monthly_price)}` })),
      onChange: (v, values, set) => {
        const c = courseById.get(v)
        if (!c) return
        if (isNew || !values.monthly_price) set('monthly_price', c.monthly_price)
        if (isNew && !values.name) set('name', suggestName(c, groups))
        if (values.start_date && (isNew || !values.end_date)) set('end_date', addDays(addMonths(values.start_date, c.duration_months), -1))
        if (values.start_time) set('end_time', addMinutes(values.start_time, c.lesson_minutes))
      },
    },
    { name: 'name', label: 'Guruh nomi', required: true, maxLength: 100, placeholder: 'Masalan: Python-9' },
    { name: 'status', label: 'Holati', type: 'select', required: true, placeholder: false, options: enumOptions('groups.status') },
    { name: 'branch_id', label: 'Filial', type: 'select', required: true, options: branches.map((b) => ({ value: b.id, label: b.name })), onChange: (v, values, set) => set('room_id', null) },
    { name: 'teacher_id', label: "O'qituvchi", type: 'combo', required: true, options: teachers, hint: teachers.length ? null : "Avval «Xodimlar»da lavozimi «o'qituvchi» bo'lgan xodim qo'shing" },
    {
      name: 'room_id',
      label: 'Xona',
      type: 'select',
      options: (v) => rooms.filter((r) => r.branch_id === v.branch_id && (r.is_active || r.id === group?.room_id)).map((r) => ({ value: r.id, label: `${r.name} (${r.capacity} o'rin)` })),
      onChange: (v, values, set) => {
        const r = rooms.find((x) => x.id === v)
        if (r && isNew && (!values.max_students || values.max_students === 12)) set('max_students', r.capacity)
      },
    },
    { name: 'max_students', label: "Maksimal o'quvchi", type: 'number', required: true, min: 1, max: 500 },
    { name: 'monthly_price', label: 'Oylik narx', type: 'money', required: true, min: 0 },
    {
      name: 'start_date',
      label: 'Boshlanish sanasi',
      type: 'date',
      required: true,
      onChange: (v, values, set) => {
        const c = courseById.get(values.course_id)
        if (c && v && (isNew || !values.end_date)) set('end_date', addDays(addMonths(v, c.duration_months), -1))
      },
    },
    { name: 'end_date', label: 'Tugash sanasi', type: 'date', validate: (v, all) => (v && all.start_date && v < all.start_date ? "Boshlanishdan oldin bo'lmasin" : null) },
    { name: 'h', type: 'heading', label: 'Dars kunlari va vaqti' },
    ...(uniform
      ? [
          { name: 'weekdays', label: 'Hafta kunlari', type: 'weekdays', span: true, required: (v) => v.status === 'faol' || v.status === 'yangi', hint: "Darslar shu kunlar bo'yicha avtomatik yaratiladi" },
          {
            name: 'start_time',
            label: 'Boshlanish',
            type: 'time',
            required: (v) => v.weekdays?.length > 0,
            onChange: (v, values, set) => {
              const c = courseById.get(values.course_id)
              if (v) set('end_time', addMinutes(v, c?.lesson_minutes || 90))
            },
          },
          { name: 'end_time', label: 'Tugash', type: 'time', required: (v) => v.weekdays?.length > 0, validate: (v, all) => (all.start_time && v && v <= all.start_time ? 'Boshlanishdan keyin bo‘lsin' : null) },
        ]
      : [
          {
            name: 'note',
            type: 'custom',
            span: true,
            render: () => <div className="form-note">Bu guruhda kunlar bo&apos;yicha har xil vaqt yoki xona belgilangan. Jadvalni guruh sahifasidagi «Jadval» bo&apos;limida tahrirlang.</div>,
          },
        ]),
  ]

  const submit = async (v) => {
    const values = {
      id: group?.id,
      course_id: v.course_id,
      branch_id: v.branch_id,
      teacher_id: v.teacher_id,
      room_id: v.room_id,
      name: v.name,
      start_date: v.start_date,
      end_date: v.end_date,
      max_students: v.max_students,
      monthly_price: v.monthly_price,
      status: v.status,
    }
    const slots = uniform ? (v.weekdays || []).map((wd) => ({ weekday: wd, start_time: v.start_time, end_time: v.end_time, room_id: v.room_id })) : null
    const g = await exec('groups.save', { values, slots })
    if (isNew) navigate(`/groups/${g.id}`)
  }

  return (
    <EntityModal
      open={open}
      onClose={onClose}
      title={isNew ? 'Yangi guruh' : 'Guruhni tahrirlash'}
      fields={fields}
      initial={initial}
      onSubmit={submit}
      successText={isNew ? 'Guruh yaratildi' : 'Guruh saqlandi'}
      size="lg"
      intro={
        !isNew ? (
          <div className="form-note">Jadval, o&apos;qituvchi yoki xona o&apos;zgarsa, bugundan keyingi rejadagi darslar yangi ma&apos;lumot bilan qayta tuziladi. O&apos;tilgan darslar o&apos;zgarmaydi.</div>
        ) : null
      }
    />
  )
}
