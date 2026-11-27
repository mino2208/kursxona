import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Pencil, Trash2 } from 'lucide-react'
import { useTable, useRecord, useById } from '../db/hooks.js'
import { useAuth } from '../context/Auth.jsx'
import { useScheduleText } from '../db/lookups.js'
import { PageHeader, Panel, StatusBadge, Ledger, Empty, KV, Avatar } from '../components/ui.jsx'
import DataTable from '../components/DataTable.jsx'
import EmployeeModal from '../forms/EmployeeModal.jsx'
import { salaryText } from './Employees.jsx'
import { useToast, useConfirm } from '../context/UI.jsx'
import { remove, transaction } from '../db/store.js'
import { assertAdminRemains } from '../logic/auth.js'
import { calcSalaryBase, SALARY_TYPES } from '../logic/salary.js'
import { today, monthStart, monthEnd } from '../lib/dates.js'
import { fmtMoney, fmtDate, fmtMonth, fmtPhone, fmtDateTime, cap } from '../lib/format.js'

export default function EmployeeDetail() {
  const { id } = useParams()
  const emp = useRecord('employees', id)
  const user = useRecord('users', emp?.user_id)
  const role = useRecord('roles', user?.role_id)
  const branch = useRecord('branches', emp?.branch_id)
  const { user: me } = useAuth()
  const groups = useTable('groups')
  const lessons = useTable('lessons')
  const salaries = useTable('salaries')
  const payments = useTable('payments')
  const courses = useById('courses')
  const schedText = useScheduleText()
  const navigate = useNavigate()
  const toast = useToast()
  const confirm = useConfirm()
  const [edit, setEdit] = useState(false)
  const T = today()

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const preview = useMemo(() => (emp ? calcSalaryBase(emp, T) : null), [emp, T, lessons, payments])
  if (!emp || !user) return <Empty title="Xodim topilmadi"><Link to="/employees">Xodimlar</Link></Empty>

  const myGroups = groups.filter((g) => g.teacher_id === emp.id)
  const ms = monthStart(T)
  const me2 = monthEnd(T)
  const monthLessons = lessons.filter((l) => l.teacher_id === emp.id && l.lesson_date >= ms && l.lesson_date <= me2)
  const history = salaries.filter((s) => s.employee_id === emp.id)

  const del = async () => {
    if (emp.user_id === me.id) {
      toast.error("O'zingizni o'chira olmaysiz")
      return
    }
    const ok = await confirm({ title: "Xodimni o'chirish", message: `${user.full_name} va uning login hisobi o'chiriladi. Guruh, dars yoki to'lovlarda qatnashgan bo'lsa, o'chirib bo'lmaydi — holatini «ketgan» qiling.`, confirmText: "O'chirish", danger: true })
    if (!ok) return
    try {
      transaction(() => {
        remove('employees', emp.id)
        remove('users', emp.user_id)
        assertAdminRemains()
      })
      toast.success("Xodim o'chirildi")
      navigate('/employees')
    } catch (e) {
      toast.error(e.message)
    }
  }

  return (
    <div className="stack">
      <PageHeader
        crumbs={[{ label: 'Xodimlar', to: '/employees' }, { label: user.full_name }]}
        title={
          <span className="row" style={{ gap: 14 }}>
            <Avatar name={user.full_name} size="lg" />
            <span>
              {user.full_name} <StatusBadge value={emp.status} />
              <span className="page-sub" style={{ display: 'block', fontFamily: 'var(--font)', fontSize: 15 }}>
                {cap(emp.position)}
                {emp.specialty ? `, ${emp.specialty}` : ''}
              </span>
            </span>
          </span>
        }
        actions={
          <>
            <button type="button" className="btn" onClick={() => setEdit(true)}>
              <Pencil /> Tahrirlash
            </button>
            <button type="button" className="btn btn-ghost btn-icon" aria-label="O'chirish" onClick={del}>
              <Trash2 />
            </button>
          </>
        }
      />
      <Ledger
        items={[
          { label: 'Faol guruhlar', value: myGroups.filter((g) => g.status === 'faol' || g.status === 'yangi').length },
          { label: `${fmtMonth(T)} darslari`, value: monthLessons.filter((l) => l.status === "o'tildi").length, note: `${monthLessons.filter((l) => l.status === 'rejada').length} ta rejada` },
          { label: 'Shu oy taxminiy ish haqi', value: fmtMoney(preview.base), note: preview.basis },
        ]}
      />
      <div className="grid-2">
        <Panel title="Ma'lumotlar">
          <KV
            items={[
              { label: 'Telefon (login)', value: <a href={`tel:${user.phone}`}>{fmtPhone(user.phone)}</a> },
              { label: 'Rol', value: cap(role?.name || '—') },
              { label: 'Filial', value: branch?.name },
              { label: 'Ishga kirgan', value: fmtDate(emp.hire_date) },
              { label: 'Ish haqi', value: `${SALARY_TYPES[emp.salary_type]}: ${salaryText(emp)}` },
              { label: 'Oxirgi kirish', value: fmtDateTime(user.last_login_at) },
            ]}
          />
        </Panel>
        <Panel title="Guruhlari" flush>
          {myGroups.length === 0 ? (
            <Empty title="Guruh biriktirilmagan" />
          ) : (
            <ul className="list-plain">
              {myGroups.map((g) => (
                <li key={g.id}>
                  <Link to={`/groups/${g.id}`} className="list-row" style={{ color: 'inherit' }}>
                    <span style={{ flex: 1 }}>
                      <b>{g.name}</b>
                      <span className="small muted" style={{ display: 'block' }}>
                        {courses.get(g.course_id)?.name}, {schedText.get(g.id) || 'jadval yo‘q'}
                      </span>
                    </span>
                    <StatusBadge value={g.status} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
      <Panel title="Ish haqi tarixi" flush>
        <DataTable
          rows={history}
          columns={[
            { key: 'period_month', label: 'Oy', sortable: true, primary: true, render: (s) => <b>{fmtMonth(s.period_month)}</b> },
            { key: 'base_amount', label: 'Asosiy', align: 'right', render: (s) => fmtMoney(s.base_amount) },
            { key: 'bonus', label: 'Bonus', align: 'right', render: (s) => (s.bonus ? fmtMoney(s.bonus) : '—') },
            { key: 'penalty', label: 'Jarima', align: 'right', render: (s) => (s.penalty ? fmtMoney(s.penalty) : '—') },
            { key: 'total_amount', label: 'Jami', align: 'right', render: (s) => <b>{fmtMoney(s.total_amount)}</b> },
            { key: 'status', label: 'Holat', render: (s) => <StatusBadge value={s.status} /> },
          ]}
          initialSort={{ key: 'period_month', dir: -1 }}
          empty={<Empty title="Ish haqi hisoblanmagan">«Ish haqi» bo&apos;limida oy uchun hisoblang.</Empty>}
        />
      </Panel>
      <EmployeeModal open={edit} onClose={() => setEdit(false)} employee={emp} />
    </div>
  )
}
