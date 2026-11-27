import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { useTable, useById } from '../db/hooks.js'
import { useScope } from '../db/lookups.js'
import { PageHeader, Panel, StatusBadge, Person, Segmented, Empty } from '../components/ui.jsx'
import DataTable from '../components/DataTable.jsx'
import EmployeeModal from '../forms/EmployeeModal.jsx'
import { SALARY_TYPES } from '../logic/salary.js'
import { fmtMoney, fmtDate, fmtPhone, cap } from '../lib/format.js'

export function salaryText(e) {
  if (!e) return '—'
  if (e.salary_type === 'percent') return `${e.salary_percent}% tushumdan`
  if (e.salary_type === 'hourly') return `${fmtMoney(e.salary_amount)} / soat`
  return `${fmtMoney(e.salary_amount)} / oy`
}

export default function Employees() {
  const { inBranch } = useScope()
  const employees = useTable('employees')
  const users = useById('users')
  const roles = useById('roles')
  const branches = useById('branches')
  const groups = useTable('groups')
  const navigate = useNavigate()
  const [status, setStatus] = useState('active')
  const [add, setAdd] = useState(false)

  const list = useMemo(() => employees.filter((e) => inBranch(e) && (status === 'all' || (status === 'active' ? e.status !== 'ketgan' : e.status === 'ketgan'))), [employees, inBranch, status])

  const columns = [
    { key: 'name', label: 'Xodim', primary: true, sortable: true, value: (e) => users.get(e.user_id)?.full_name, render: (e) => <Person name={users.get(e.user_id)?.full_name || '—'} sub={fmtPhone(users.get(e.user_id)?.phone)} />, csv: (e) => users.get(e.user_id)?.full_name },
    { key: 'phone', label: 'Telefon', hidden: true, csv: (e) => users.get(e.user_id)?.phone },
    { key: 'position', label: 'Lavozim', sortable: true, render: (e) => (<span>{cap(e.position)}<span className="muted small" style={{ display: 'block' }}>{e.specialty || ''}</span></span>), csv: (e) => `${e.position}${e.specialty ? ' (' + e.specialty + ')' : ''}` },
    { key: 'branch', label: 'Filial', value: (e) => branches.get(e.branch_id)?.name, render: (e) => branches.get(e.branch_id)?.name, hideSm: true },
    { key: 'role', label: 'Rol', value: (e) => roles.get(users.get(e.user_id)?.role_id)?.name, render: (e) => cap(roles.get(users.get(e.user_id)?.role_id)?.name || '—'), hideSm: true },
    { key: 'groups', label: 'Guruhlar', align: 'right', render: (e) => groups.filter((g) => g.teacher_id === e.id && (g.status === 'faol' || g.status === 'yangi')).length || '—' },
    { key: 'salary', label: 'Ish haqi', value: (e) => SALARY_TYPES[e.salary_type], render: (e) => (<span>{SALARY_TYPES[e.salary_type]}<span className="muted small" style={{ display: 'block' }}>{salaryText(e)}</span></span>), csv: (e) => salaryText(e) },
    { key: 'hire_date', label: 'Ishga kirgan', sortable: true, render: (e) => fmtDate(e.hire_date), hideSm: true },
    { key: 'status', label: 'Holat', render: (e) => <StatusBadge value={e.status} /> },
  ]

  return (
    <div className="stack">
      <PageHeader
        title="Xodimlar"
        sub="O'qituvchilar va ma'muriyat. Har bir xodimning tizimga kirish hisobi (telefon + parol) bor."
        actions={
          <button type="button" className="btn btn-primary" onClick={() => setAdd(true)}>
            <Plus /> Yangi xodim
          </button>
        }
      />
      <Panel flush>
        <DataTable
          rows={list}
          columns={columns}
          search={(e) => `${users.get(e.user_id)?.full_name} ${users.get(e.user_id)?.phone} ${e.position} ${e.specialty || ''}`}
          initialSort={{ key: 'name', dir: 1 }}
          onRowClick={(e) => navigate(`/employees/${e.id}`)}
          exportName="xodimlar"
          toolbar={<Segmented value={status} onChange={setStatus} label="Holat" options={[{ value: 'active', label: 'Ishlayotganlar' }, { value: 'left', label: 'Ketganlar' }, { value: 'all', label: 'Hammasi' }]} />}
          empty={<Empty title="Xodim yo'q" />}
        />
      </Panel>
      <EmployeeModal open={add} onClose={() => setAdd(false)} />
    </div>
  )
}
