import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams, Link } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { useTable, useById } from '../db/hooks.js'
import { useAuth } from '../context/Auth.jsx'
import { useScope } from '../db/lookups.js'
import { PageHeader, Panel, StatusBadge, Segmented, Person, Ledger } from '../components/ui.jsx'
import DataTable from '../components/DataTable.jsx'
import { SelectInput, Checkbox } from '../components/Form.jsx'
import StudentModal from '../forms/StudentModal.jsx'
import { fmtMoney, fmtDate, fmtPhone, sum } from '../lib/format.js'
import { tsDate } from '../lib/dates.js'

export default function Students() {
  const { can, teacherId } = useAuth()
  const { studentVisible, groups } = useScope()
  const students = useTable('students')
  const enrollments = useTable('enrollments')
  const groupsById = useById('groups')
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const debtOnly = params.get('debt') === '1'
  const [status, setStatus] = useState(debtOnly ? 'all' : 'faol')
  const [group, setGroup] = useState(null)
  const [modal, setModal] = useState(false)
  const canEdit = can('students') && teacherId == null

  const byStudent = useMemo(() => {
    const m = new Map()
    for (const e of enrollments) {
      if (!['faol', 'sinov', 'muzlatilgan'].includes(e.status)) continue
      if (!m.has(e.student_id)) m.set(e.student_id, [])
      m.get(e.student_id).push(e)
    }
    return m
  }, [enrollments])

  const scoped = useMemo(() => students.filter(studentVisible), [students, studentVisible])
  const list = useMemo(
    () =>
      scoped.filter(
        (s) =>
          (status === 'all' || s.status === status) &&
          (!debtOnly || s.balance < 0) &&
          (!group || (byStudent.get(s.id) || []).some((e) => e.group_id === group)),
      ),
    [scoped, status, debtOnly, group, byStudent],
  )

  const columns = [
    { key: 'full_name', label: "O'quvchi", primary: true, sortable: true, render: (s) => <Person name={s.full_name} sub={fmtPhone(s.phone)} />, csv: (s) => s.full_name },
    { key: 'phone', label: 'Telefon', hidden: true, csv: (s) => s.phone },
    {
      key: 'groups',
      label: 'Guruhlari',
      render: (s) => {
        const list = byStudent.get(s.id) || []
        if (!list.length) return <span className="muted">—</span>
        return (
          <span className="row" style={{ gap: 4 }}>
            {list.map((e) => (
              <Link key={e.id} to={`/groups/${e.group_id}`} className="tag" onClick={(ev) => ev.stopPropagation()} title={e.status}>
                {groupsById.get(e.group_id)?.name}
                {e.status !== 'faol' ? ` (${e.status})` : ''}
              </Link>
            ))}
          </span>
        )
      },
      csv: (s) => (byStudent.get(s.id) || []).map((e) => groupsById.get(e.group_id)?.name).join(', '),
    },
    ...(teacherId == null
      ? [{ key: 'balance', label: 'Balans', align: 'right', sortable: true, render: (s) => <span className={s.balance < 0 ? 'bad-text strong' : s.balance > 0 ? 'ok-text' : ''}>{fmtMoney(s.balance)}</span> }]
      : []),
    { key: 'status', label: 'Holat', sortable: true, render: (s) => <StatusBadge value={s.status} /> },
    { key: 'created_at', label: "Qo'shilgan", sortable: true, render: (s) => fmtDate(tsDate(s.created_at)), hideSm: true, csv: (s) => tsDate(s.created_at) },
  ]

  const debtors = scoped.filter((s) => s.balance < 0)

  return (
    <div className="stack">
      <PageHeader
        title={debtOnly ? 'Qarzdor o‘quvchilar' : "O'quvchilar"}
        sub={teacherId != null ? "Sizning guruhlaringizdagi o'quvchilar" : "Barcha o'quvchilar, guruhlari va balansi. Manfiy balans — qarz."}
        actions={
          canEdit && (
            <button type="button" className="btn btn-primary" onClick={() => setModal(true)}>
              <Plus /> Yangi o&apos;quvchi
            </button>
          )
        }
      />
      {teacherId == null && (
        <Ledger
          items={[
            { label: "Faol o'quvchilar", value: scoped.filter((s) => s.status === 'faol').length },
            { label: 'Muzlatilgan', value: scoped.filter((s) => s.status === 'muzlatilgan').length },
            { label: 'Qarzdorlar', value: debtors.length, tone: debtors.length ? 'bad' : null, to: '/students?debt=1' },
            { label: 'Umumiy qarz', value: fmtMoney(-sum(debtors, 'balance')), tone: debtors.length ? 'bad' : null },
          ]}
        />
      )}
      <Panel flush>
        <DataTable
          rows={list}
          columns={columns}
          search={(s) => `${s.full_name} ${s.phone}`}
          searchPlaceholder="Ism yoki telefon…"
          initialSort={debtOnly ? { key: 'balance', dir: 1 } : { key: 'full_name', dir: 1 }}
          onRowClick={(s) => navigate(`/students/${s.id}`)}
          exportName={debtOnly ? 'qarzdorlar' : 'oquvchilar'}
          toolbar={
            <>
              <Segmented
                value={status}
                onChange={setStatus}
                label="Holat"
                options={[
                  { value: 'faol', label: 'Faol' },
                  { value: 'muzlatilgan', label: 'Muzlatilgan' },
                  { value: 'ketgan', label: 'Ketgan' },
                  { value: 'all', label: 'Hammasi' },
                ]}
              />
              <SelectInput value={group} onChange={setGroup} placeholder="Barcha guruhlar" options={groups.filter((g) => g.status !== 'bekor').map((g) => ({ value: g.id, label: g.name }))} aria-label="Guruh" />
              {teacherId == null && <Checkbox checked={debtOnly} onChange={(v) => setParams(v ? { debt: '1' } : {}, { replace: true })} label="Faqat qarzdorlar" />}
            </>
          }
        />
      </Panel>
      <StudentModal open={modal} onClose={() => setModal(false)} />
    </div>
  )
}
