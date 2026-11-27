import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { useTable, useById } from '../db/hooks.js'
import { useAuth } from '../context/Auth.jsx'
import { useScope, useEmployeeNames, useScheduleText } from '../db/lookups.js'
import { PageHeader, Panel, StatusBadge, Segmented, Meter } from '../components/ui.jsx'
import DataTable from '../components/DataTable.jsx'
import { SelectInput } from '../components/Form.jsx'
import GroupModal from '../forms/GroupModal.jsx'
import { fmtMoney, fmtDate } from '../lib/format.js'

export default function Groups() {
  const { can, teacherId, isAdmin, perms } = useAuth()
  const { groups } = useScope()
  const enrollments = useTable('enrollments')
  const courses = useById('courses')
  const rooms = useById('rooms')
  const names = useEmployeeNames()
  const schedText = useScheduleText()
  const navigate = useNavigate()
  const [status, setStatus] = useState('active')
  const [course, setCourse] = useState(null)
  const [teacher, setTeacher] = useState(null)
  const [modal, setModal] = useState(false)
  const canEdit = teacherId == null && (isAdmin || perms.includes('groups'))

  const counts = useMemo(() => {
    const m = new Map()
    for (const e of enrollments) if (e.status === 'faol' || e.status === 'sinov') m.set(e.group_id, (m.get(e.group_id) || 0) + 1)
    return m
  }, [enrollments])

  const list = useMemo(
    () =>
      groups.filter(
        (g) =>
          (status === 'all' || (status === 'active' ? g.status === 'faol' || g.status === 'yangi' : g.status === status)) &&
          (!course || g.course_id === course) &&
          (!teacher || g.teacher_id === teacher),
      ),
    [groups, status, course, teacher],
  )

  const columns = [
    { key: 'name', label: 'Guruh', sortable: true, primary: true, render: (g) => (<span><b>{g.name}</b><span className="muted small" style={{ display: 'block' }}>{courses.get(g.course_id)?.name}</span></span>), value: (g) => g.name, csv: (g) => `${g.name} (${courses.get(g.course_id)?.name || ''})` },
    { key: 'teacher', label: "O'qituvchi", sortable: true, value: (g) => names.get(g.teacher_id), render: (g) => names.get(g.teacher_id) },
    { key: 'schedule', label: 'Jadval', render: (g) => (<span>{schedText.get(g.id) || <span className="muted">belgilanmagan</span>}<span className="muted small" style={{ display: 'block' }}>{rooms.get(g.room_id)?.name || ''}</span></span>), csv: (g) => `${schedText.get(g.id) || ''} ${rooms.get(g.room_id)?.name || ''}` },
    { key: 'students', label: "O'quvchilar", sortable: true, value: (g) => counts.get(g.id) || 0, render: (g) => { const n = counts.get(g.id) || 0; const pctv = (n / g.max_students) * 100; return (<span style={{ display: 'grid', gap: 4, minWidth: 90 }}><span className="num">{n} / {g.max_students}</span><Meter value={pctv} tone={pctv >= 100 ? 'bad' : pctv >= 80 ? 'warn' : 'ok'} /></span>) } },
    { key: 'monthly_price', label: 'Oylik narx', align: 'right', sortable: true, render: (g) => fmtMoney(g.monthly_price) },
    { key: 'start_date', label: 'Boshlanish', sortable: true, render: (g) => fmtDate(g.start_date), hideSm: true },
    { key: 'status', label: 'Holat', sortable: true, render: (g) => <StatusBadge value={g.status} /> },
  ]

  const teacherOptions = useMemo(() => Array.from(new Set(groups.map((g) => g.teacher_id))).map((id) => ({ value: id, label: names.get(id) })), [groups, names])

  return (
    <div className="stack">
      <PageHeader
        title="Guruhlar"
        sub={teacherId != null ? 'Siz dars beradigan guruhlar' : "Guruhlar, o'qituvchilar, jadval va to'lganlik darajasi"}
        actions={
          canEdit &&
          can('groups') && (
            <button type="button" className="btn btn-primary" onClick={() => setModal(true)}>
              <Plus /> Yangi guruh
            </button>
          )
        }
      />
      <Panel flush>
        <DataTable
          rows={list}
          columns={columns}
          search={(g) => `${g.name} ${courses.get(g.course_id)?.name} ${names.get(g.teacher_id)}`}
          searchPlaceholder="Guruh, kurs yoki o'qituvchi…"
          initialSort={{ key: 'name', dir: 1 }}
          onRowClick={(g) => navigate(`/groups/${g.id}`)}
          exportName="guruhlar"
          toolbar={
            <>
              <Segmented
                label="Holat"
                value={status}
                onChange={setStatus}
                options={[
                  { value: 'active', label: 'Faol va yangi' },
                  { value: 'tugagan', label: 'Tugagan' },
                  { value: 'bekor', label: 'Bekor' },
                  { value: 'all', label: 'Hammasi' },
                ]}
              />
              <SelectInput value={course} onChange={setCourse} placeholder="Barcha kurslar" options={Array.from(courses.values()).map((c) => ({ value: c.id, label: c.name }))} aria-label="Kurs" />
              {teacherId == null && <SelectInput value={teacher} onChange={setTeacher} placeholder="Barcha o'qituvchilar" options={teacherOptions} aria-label="O'qituvchi" />}
            </>
          }
        />
      </Panel>
      <GroupModal open={modal} onClose={() => setModal(false)} />
    </div>
  )
}
