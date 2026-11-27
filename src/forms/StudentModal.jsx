import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { EntityModal } from '../components/Form.jsx'
import { useTable } from '../db/hooks.js'
import { useAuth } from '../context/Auth.jsx'
import { insert, update, transaction, rows, DbError } from '../db/store.js'
import { enroll, activeCount } from '../logic/academic.js'
import { enumOptions } from '../db/schema.js'
import { today } from '../lib/dates.js'
import { digits } from '../lib/format.js'

/** Yangi o'quvchi (ixtiyoriy: ota-ona va guruhga yozish bilan) yoki tahrirlash */
export default function StudentModal({ open, onClose, student = null, presetGroupId = null, onSaved, goToNew = true }) {
  const { branchId } = useAuth()
  const branches = useTable('branches')
  const groups = useTable('groups')
  const navigate = useNavigate()
  const isNew = !student

  const groupOptions = useMemo(
    () =>
      groups
        .filter((g) => g.status === 'faol' || g.status === 'yangi')
        .map((g) => ({ value: g.id, label: `${g.name} (${activeCount(g.id)}/${g.max_students})`, sub: g.status === 'yangi' ? 'Yangi guruh' : '' })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [groups, open],
  )

  const fields = [
    { name: 'full_name', label: 'F.I.Sh.', required: true, span: true, maxLength: 150, placeholder: 'Masalan: Aliyev Vali' },
    { name: 'phone', label: 'Telefon', type: 'phone', required: true },
    { name: 'birth_date', label: "Tug'ilgan sana", type: 'date', maxDate: today() },
    { name: 'gender', label: 'Jinsi', type: 'select', options: enumOptions('students.gender') },
    { name: 'branch_id', label: 'Filial', type: 'select', required: true, options: branches.map((b) => ({ value: b.id, label: b.name })) },
    { name: 'address', label: 'Manzil', span: true },
    ...(isNew
      ? []
      : [{ name: 'status', label: 'Holati', type: 'select', required: true, options: enumOptions('students.status') }]),
    ...(isNew
      ? [
          { name: 'h1', type: 'heading', label: 'Guruhga yozish (ixtiyoriy)' },
          { name: 'group_id', label: 'Guruh', type: 'select', options: groupOptions, placeholder: 'Hozircha yozmaslik' },
          { name: 'enroll_status', label: 'Holati', type: 'select', placeholder: false, options: [{ value: 'faol', label: 'Faol (to‘lov hisoblanadi)' }, { value: 'sinov', label: 'Sinov darsi (bepul)' }], show: (v) => !!v.group_id },
          { name: 'joined_at', label: "Qo'shilish sanasi", type: 'date', show: (v) => !!v.group_id, required: (v) => !!v.group_id },
          { name: 'discount_percent', label: 'Chegirma', type: 'number', suffix: '%', min: 0, max: 100, show: (v) => !!v.group_id },
          { name: 'h2', type: 'heading', label: 'Ota-ona (ixtiyoriy)' },
          { name: 'parent_name', label: 'Ota-ona F.I.Sh.', maxLength: 150 },
          { name: 'parent_phone', label: 'Ota-ona telefoni', type: 'phone', required: (v) => !!v.parent_name },
          { name: 'parent_relation', label: 'Kimi', type: 'select', options: ['ota', 'ona', 'aka', 'opa', 'vasiy'].map((x) => ({ value: x, label: x })), show: (v) => !!v.parent_name },
        ]
      : []),
  ]

  const initial = student
    ? { ...student }
    : { branch_id: branchId || branches[0]?.id || null, group_id: presetGroupId, enroll_status: 'faol', joined_at: today(), discount_percent: 0, parent_relation: 'ona' }

  const submit = (v) => {
    const dup = rows('students').find((s) => s.id !== student?.id && digits(s.phone) === digits(v.phone) && s.full_name.toLowerCase() === v.full_name.toLowerCase())
    if (dup) throw new DbError(`Bu ism va telefon bilan o'quvchi allaqachon bor (#${dup.id})`, { field: 'full_name' })
    const saved = transaction(() => {
      const data = { full_name: v.full_name, phone: v.phone, birth_date: v.birth_date, gender: v.gender, branch_id: v.branch_id, address: v.address }
      if (!isNew) return update('students', student.id, { ...data, status: v.status })
      const s = insert('students', { ...data, status: 'faol' })
      if (v.group_id) enroll(s.id, v.group_id, { status: v.enroll_status || 'faol', joined_at: v.joined_at || today(), discount_percent: v.discount_percent || 0 })
      if (v.parent_name) {
        const p = insert('parents', { full_name: v.parent_name, phone: v.parent_phone })
        insert('student_parents', { student_id: s.id, parent_id: p.id, relation: v.parent_relation })
      }
      return s
    })
    onSaved?.(saved)
    if (isNew && goToNew) navigate(`/students/${saved.id}`)
  }

  return (
    <EntityModal
      open={open}
      onClose={onClose}
      title={isNew ? "Yangi o'quvchi" : "O'quvchini tahrirlash"}
      fields={fields}
      initial={initial}
      onSubmit={submit}
      successText={isNew ? "O'quvchi qo'shildi" : "O'zgarishlar saqlandi"}
      size="lg"
    />
  )
}
