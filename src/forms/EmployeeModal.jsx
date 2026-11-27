import { useNavigate } from 'react-router-dom'
import { EntityModal } from '../components/Form.jsx'
import { useTable, useById } from '../db/hooks.js'
import { useAuth } from '../context/Auth.jsx'
import { insert, update, transaction, rows, DbError } from '../db/store.js'
import { createUser, setPassword, isAdminRole, assertAdminRemains, validatePassword } from '../logic/auth.js'
import { enumOptions } from '../db/schema.js'
import { today } from '../lib/dates.js'
import { cap } from '../lib/format.js'

export const POSITIONS = ["o'qituvchi", 'administrator', 'menejer', 'kassir', 'direktor', 'buxgalter', 'boshqa']

export default function EmployeeModal({ open, onClose, employee = null }) {
  const { branchId, user: me } = useAuth()
  const roles = useTable('roles')
  const branches = useTable('branches')
  const users = useById('users')
  const navigate = useNavigate()
  const isNew = !employee
  const u = employee ? users.get(employee.user_id) : null
  const staffRoles = roles.filter((r) => !(r.permissions || []).includes('cabinet') || (r.permissions || []).includes('*'))

  const fields = [
    { name: 'full_name', label: 'F.I.Sh.', required: true, span: true, maxLength: 150 },
    { name: 'phone', label: 'Telefon (login)', type: 'phone', required: true },
    { name: 'password', label: isNew ? 'Parol' : 'Yangi parol', type: 'password', required: isNew, hint: isNew ? 'Kamida 6 ta belgi' : "O'zgartirmaslik uchun bo'sh qoldiring", validate: (v) => (v ? validatePassword(v) : null) },
    { name: 'role_id', label: 'Tizimdagi roli', type: 'select', required: true, options: staffRoles.map((r) => ({ value: r.id, label: cap(r.name) })) },
    { name: 'branch_id', label: 'Filial', type: 'select', required: true, options: branches.map((b) => ({ value: b.id, label: b.name })) },
    {
      name: 'position',
      label: 'Lavozim',
      type: 'select',
      required: true,
      options: POSITIONS.concat(employee && !POSITIONS.includes(employee.position) ? [employee.position] : []).map((p) => ({ value: p, label: cap(p) })),
      onChange: (v, values, set) => {
        const r = roles.find((x) => x.name === v)
        if (r && isNew) set('role_id', r.id)
      },
    },
    { name: 'specialty', label: 'Mutaxassislik', maxLength: 100, placeholder: 'Masalan: Ingliz tili, IELTS' },
    { name: 'hire_date', label: 'Ishga kirgan sana', type: 'date', required: true },
    { name: 'salary_type', label: 'Ish haqi turi', type: 'select', required: true, placeholder: false, options: enumOptions('employees.salary_type') },
    { name: 'salary_amount', label: 'Summa', type: 'money', required: (v) => v.salary_type !== 'percent', show: (v) => v.salary_type !== 'percent', hint: (v) => (v.salary_type === 'hourly' ? '1 soat uchun' : 'Oylik') },
    { name: 'salary_percent', label: 'Foiz', type: 'number', suffix: '%', min: 0, max: 100, required: (v) => v.salary_type === 'percent', show: (v) => v.salary_type === 'percent', hint: "O'qituvchi guruhlaridan tushgan to'lovlardan" },
    { name: 'status', label: 'Holati', type: 'select', required: true, placeholder: false, options: enumOptions('employees.status'), hint: "«Ketgan» bo'lsa tizimga kira olmaydi" },
  ]

  const initial = employee
    ? { ...employee, full_name: u?.full_name, phone: u?.phone, role_id: u?.role_id, password: '' }
    : { branch_id: branchId || branches[0]?.id, hire_date: today(), salary_type: 'fixed', status: 'faol', position: "o'qituvchi", role_id: roles.find((r) => r.name === "o'qituvchi")?.id }

  const submit = (v) => {
    const role = roles.find((r) => r.id === v.role_id)
    const userBranch = isAdminRole(role) ? null : v.branch_id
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
    const res = transaction(() => {
      if (isNew) {
        const nu = createUser({ full_name: v.full_name, phone: v.phone, password: v.password, role_id: v.role_id, branch_id: userBranch })
        return insert('employees', { ...empData, user_id: nu.id })
      }
      if (employee.user_id === me.id && v.status === 'ketgan') throw new DbError("O'zingizni «ketgan» qila olmaysiz", { field: 'status' })
      update('users', employee.user_id, { full_name: v.full_name, phone: v.phone, role_id: v.role_id, branch_id: userBranch, is_active: v.status !== 'ketgan' })
      if (v.password) setPassword(employee.user_id, v.password)
      const e = update('employees', employee.id, empData)
      if (v.status === 'ketgan') {
        const active = rows('groups').filter((g) => g.teacher_id === employee.id && (g.status === 'faol' || g.status === 'yangi'))
        if (active.length) throw new DbError(`Avval ${active.map((g) => g.name).join(', ')} guruh(lar)iga boshqa o'qituvchi tayinlang`, { field: 'status' })
      }
      assertAdminRemains()
      return e
    })
    if (isNew) navigate(`/employees/${res.id}`)
  }

  return <EntityModal open={open} onClose={onClose} title={isNew ? 'Yangi xodim' : 'Xodimni tahrirlash'} fields={fields} initial={initial} onSubmit={submit} successText={isNew ? "Xodim qo'shildi" : 'Saqlandi'} size="lg" />
}
