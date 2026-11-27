import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { useTable, useById } from '../db/hooks.js'
import { useScope } from '../db/lookups.js'
import { PageHeader, Panel, Segmented, Badge, Empty } from '../components/ui.jsx'
import DataTable from '../components/DataTable.jsx'
import { SelectInput } from '../components/Form.jsx'
import { HomeworkModal } from '../forms/AcademicModals.jsx'
import { enrollmentActiveOn } from '../logic/academic.js'
import { tsDate, today } from '../lib/dates.js'
import { fmtDate, fmtDateTime, relDay } from '../lib/format.js'

export default function Homeworks() {
  const { groups, groupIds } = useScope()
  const homeworks = useTable('homeworks')
  const submissions = useTable('homework_submissions')
  const lessons = useById('lessons')
  const enrollments = useTable('enrollments')
  const groupsById = useById('groups')
  const navigate = useNavigate()
  const [state, setState] = useState('all')
  const [group, setGroup] = useState(null)
  const [add, setAdd] = useState(false)
  const nowIso = new Date().toISOString()
  const T = today()

  const rows = useMemo(() => {
    const subsBy = new Map()
    for (const s of submissions) {
      if (!subsBy.has(s.homework_id)) subsBy.set(s.homework_id, [])
      subsBy.get(s.homework_id).push(s)
    }
    return homeworks
      .map((h) => {
        const l = lessons.get(h.lesson_id)
        if (!l || !groupIds.has(l.group_id)) return null
        const subs = subsBy.get(h.id) || []
        const roster = enrollments.filter((e) => e.group_id === l.group_id && enrollmentActiveOn(e, l.lesson_date)).length
        return { ...h, l, subs, roster, unchecked: subs.filter((s) => s.score == null).length }
      })
      .filter(Boolean)
      .filter((h) => (!group || h.l.group_id === group) && (state === 'all' || (state === 'active' ? h.deadline && h.deadline >= nowIso : state === 'overdue' ? h.deadline && h.deadline < nowIso : h.unchecked > 0)))
  }, [homeworks, submissions, lessons, enrollments, groupIds, group, state, nowIso])

  const columns = [
    { key: 'title', label: 'Vazifa', primary: true, sortable: true, render: (h) => (<span><b>{h.title}</b><span className="muted small" style={{ display: 'block' }}>{groupsById.get(h.l.group_id)?.name}</span></span>) },
    { key: 'lesson', label: 'Dars', sortable: true, value: (h) => h.l.lesson_date, render: (h) => fmtDate(h.l.lesson_date) },
    { key: 'deadline', label: 'Muddat', sortable: true, render: (h) => (h.deadline ? <span>{fmtDateTime(h.deadline)}<span className={`small ${h.deadline < nowIso ? 'muted' : 'warn-text'}`} style={{ display: 'block' }}>{tsDate(h.deadline) === T ? 'bugun' : relDay(tsDate(h.deadline))}</span></span> : '—'), csv: (h) => h.deadline || '' },
    { key: 'subs', label: 'Topshirgan', align: 'right', value: (h) => h.subs.length, render: (h) => `${h.subs.length} / ${h.roster}` },
    { key: 'unchecked', label: 'Tekshirilmagan', align: 'right', sortable: true, render: (h) => (h.unchecked ? <Badge tone="warn">{h.unchecked}</Badge> : '—') },
    { key: 'max_score', label: 'Maks. ball', align: 'right', hideSm: true },
  ]

  return (
    <div className="stack">
      <PageHeader
        title="Uy vazifalari"
        sub="Darsda berilgan topshiriqlar, javoblar va baholar."
        actions={
          <button type="button" className="btn btn-primary" onClick={() => setAdd(true)}>
            <Plus /> Uy vazifasi berish
          </button>
        }
      />
      <Panel flush>
        <DataTable
          rows={rows}
          columns={columns}
          search={(h) => `${h.title} ${groupsById.get(h.l.group_id)?.name}`}
          initialSort={{ key: 'lesson', dir: -1 }}
          onRowClick={(h) => navigate(`/homeworks/${h.id}`)}
          exportName="uy-vazifalari"
          toolbar={
            <>
              <Segmented value={state} onChange={setState} label="Holat" options={[{ value: 'all', label: 'Hammasi' }, { value: 'active', label: 'Muddati davom etmoqda' }, { value: 'overdue', label: 'Muddati tugagan' }, { value: 'unchecked', label: 'Tekshirilmagan' }]} />
              <SelectInput value={group} onChange={setGroup} placeholder="Barcha guruhlar" options={groups.map((g) => ({ value: g.id, label: g.name }))} aria-label="Guruh" />
            </>
          }
          empty={<Empty title="Uy vazifasi yo'q" />}
        />
      </Panel>
      <HomeworkModal open={add} onClose={() => setAdd(false)} />
    </div>
  )
}
