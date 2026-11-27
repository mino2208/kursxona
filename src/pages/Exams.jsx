import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { useTable, useById } from '../db/hooks.js'
import { useScope } from '../db/lookups.js'
import { PageHeader, Panel, Empty, Badge } from '../components/ui.jsx'
import DataTable from '../components/DataTable.jsx'
import { SelectInput } from '../components/Form.jsx'
import { ExamModal } from '../forms/AcademicModals.jsx'
import { enumOptions } from '../db/schema.js'
import { fmtDate, sum, cap } from '../lib/format.js'

export default function Exams() {
  const { groups, groupIds } = useScope()
  const exams = useTable('exams')
  const results = useTable('exam_results')
  const groupsById = useById('groups')
  const navigate = useNavigate()
  const [group, setGroup] = useState(null)
  const [type, setType] = useState(null)
  const [add, setAdd] = useState(false)

  const rows = useMemo(() => {
    const by = new Map()
    for (const r of results) {
      if (!by.has(r.exam_id)) by.set(r.exam_id, [])
      by.get(r.exam_id).push(r)
    }
    return exams
      .filter((e) => groupIds.has(e.group_id) && (!group || e.group_id === group) && (!type || e.exam_type === type))
      .map((e) => {
        const rs = by.get(e.id) || []
        return { ...e, n: rs.length, avg: rs.length ? Math.round((sum(rs, 'score') / rs.length / e.max_score) * 100) : null, passed: e.pass_score != null ? rs.filter((r) => r.score >= e.pass_score).length : null }
      })
  }, [exams, results, groupIds, group, type])

  const columns = [
    { key: 'title', label: 'Imtihon', primary: true, sortable: true, render: (e) => (<span><b>{e.title}</b><span className="muted small" style={{ display: 'block' }}>{groupsById.get(e.group_id)?.name}</span></span>) },
    { key: 'exam_type', label: 'Turi', render: (e) => <Badge tone={e.exam_type === 'yakuniy' ? 'info' : 'neutral'}>{cap(e.exam_type)}</Badge>, csv: (e) => e.exam_type },
    { key: 'exam_date', label: 'Sana', sortable: true, render: (e) => fmtDate(e.exam_date) },
    { key: 'max', label: 'Maks. / o‘tish', align: 'right', render: (e) => `${e.max_score} / ${e.pass_score ?? '—'}` },
    { key: 'n', label: 'Natijalar', align: 'right', render: (e) => (e.n ? e.n : <Badge tone="warn">kiritilmagan</Badge>), csv: (e) => e.n },
    { key: 'avg', label: "O'rtacha", align: 'right', sortable: true, render: (e) => (e.avg == null ? '—' : `${e.avg}%`) },
    { key: 'passed', label: "O'tganlar", align: 'right', render: (e) => (e.passed == null || !e.n ? '—' : `${e.passed}/${e.n}`) },
  ]

  return (
    <div className="stack">
      <PageHeader
        title="Imtihonlar"
        sub="Oylik, oraliq va yakuniy imtihonlar hamda natijalar."
        actions={
          <button type="button" className="btn btn-primary" onClick={() => setAdd(true)}>
            <Plus /> Yangi imtihon
          </button>
        }
      />
      <Panel flush>
        <DataTable
          rows={rows}
          columns={columns}
          search={(e) => `${e.title} ${groupsById.get(e.group_id)?.name}`}
          initialSort={{ key: 'exam_date', dir: -1 }}
          onRowClick={(e) => navigate(`/exams/${e.id}`)}
          exportName="imtihonlar"
          toolbar={
            <>
              <SelectInput value={group} onChange={setGroup} placeholder="Barcha guruhlar" options={groups.map((g) => ({ value: g.id, label: g.name }))} aria-label="Guruh" />
              <SelectInput value={type} onChange={setType} placeholder="Barcha turlar" options={enumOptions('exams.exam_type')} aria-label="Turi" />
            </>
          }
          empty={<Empty title="Imtihon yo'q" />}
        />
      </Panel>
      <ExamModal open={add} onClose={() => setAdd(false)} />
    </div>
  )
}
