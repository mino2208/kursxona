import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Pencil, Trash2 } from 'lucide-react'
import { useTable, useRecord, useById } from '../db/hooks.js'
import { useScope } from '../db/lookups.js'
import { PageHeader, Panel, Badge, Empty, Ledger } from '../components/ui.jsx'
import { ExamModal } from '../forms/AcademicModals.jsx'
import { useToast, useConfirm } from '../context/UI.jsx'
import { insert, update, remove, transaction } from '../db/store.js'
import { enrollmentActiveOn } from '../logic/academic.js'
import { fmtDate, cap, pct } from '../lib/format.js'

export default function ExamDetail() {
  const { id } = useParams()
  const exam = useRecord('exams', id)
  const group = useRecord('groups', exam?.group_id)
  const { groupIds } = useScope()
  const results = useTable('exam_results')
  const enrollments = useTable('enrollments')
  const students = useById('students')
  const navigate = useNavigate()
  const toast = useToast()
  const confirm = useConfirm()
  const [edit, setEdit] = useState(false)
  const [vals, setVals] = useState({})

  const existing = useMemo(() => new Map(results.filter((r) => r.exam_id === exam?.id).map((r) => [r.student_id, r])), [results, exam?.id])
  const roster = useMemo(() => {
    if (!exam) return []
    const ids = new Set(existing.keys())
    for (const e of enrollments) if (e.group_id === exam.group_id && enrollmentActiveOn(e, exam.exam_date)) ids.add(e.student_id)
    return Array.from(ids).map((x) => students.get(x)).filter(Boolean).sort((a, b) => a.full_name.localeCompare(b.full_name))
  }, [exam, existing, enrollments, students])

  // Saqlangan natijalar o'zgarsa, kiritish maydonlarini yangilash
  const [synced, setSynced] = useState(null)
  if (synced !== existing) {
    setSynced(existing)
    const m = {}
    for (const [sid, r] of existing) m[sid] = { score: String(r.score), comment: r.comment || '' }
    setVals(m)
  }

  if (!exam || !group || !groupIds.has(group.id)) return <Empty title="Imtihon topilmadi"><Link to="/exams">Imtihonlar</Link></Empty>

  const get = (sid) => vals[sid] || { score: '', comment: '' }
  const set = (sid, k, v) => setVals((m) => ({ ...m, [sid]: { ...get(sid), ...m[sid], [k]: v } }))
  const changed = roster.filter((s) => {
    const r = existing.get(s.id)
    const v = get(s.id)
    return (v.score ?? '') !== (r ? String(r.score) : '') || (v.comment || '') !== (r?.comment || '')
  })
  const invalid = roster.find((s) => {
    const v = get(s.id).score
    return v !== '' && (Number.isNaN(Number(v)) || Number(v) < 0 || Number(v) > exam.max_score)
  })

  const save = () => {
    if (invalid) {
      toast.error(`${invalid.full_name}: ball 0 dan ${exam.max_score} gacha bo'lsin`)
      return
    }
    try {
      transaction(() => {
        for (const s of changed) {
          const v = get(s.id)
          const r = existing.get(s.id)
          if (v.score === '') {
            if (r) remove('exam_results', r.id)
            continue
          }
          const data = { score: Number(String(v.score).replace(',', '.')), comment: v.comment || null }
          if (r) update('exam_results', r.id, data)
          else insert('exam_results', { exam_id: exam.id, student_id: s.id, ...data })
        }
      })
      toast.success('Natijalar saqlandi')
    } catch (e) {
      toast.error(e.message)
    }
  }

  const del = async () => {
    const ok = await confirm({ title: "Imtihonni o'chirish", message: "Imtihon va barcha natijalar o'chiriladi.", confirmText: "O'chirish", danger: true })
    if (!ok) return
    try {
      remove('exams', exam.id)
      toast.success("Imtihon o'chirildi")
      navigate('/exams')
    } catch (e) {
      toast.error(e.message)
    }
  }

  const scored = Array.from(existing.values())
  const avg = scored.length ? Math.round((scored.reduce((a, r) => a + r.score, 0) / scored.length) * 10) / 10 : null
  const passed = exam.pass_score != null ? scored.filter((r) => r.score >= exam.pass_score).length : null

  return (
    <div className="stack">
      <PageHeader
        crumbs={[{ label: 'Imtihonlar', to: '/exams' }, { label: group.name, to: `/groups/${group.id}` }]}
        title={exam.title}
        sub={`${group.name}, ${fmtDate(exam.exam_date)}, ${cap(exam.exam_type)} imtihon`}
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
          { label: 'Natija kiritilgan', value: `${scored.length} / ${roster.length}` },
          { label: "O'rtacha ball", value: avg == null ? '—' : `${avg} / ${exam.max_score}`, note: avg == null ? null : `${pct(avg, exam.max_score)}%` },
          { label: "O'tganlar", value: passed == null ? '—' : passed, note: exam.pass_score != null ? `O'tish bali: ${exam.pass_score}` : "O'tish bali belgilanmagan" },
          { label: 'Eng yuqori', value: scored.length ? Math.max(...scored.map((r) => r.score)) : '—' },
        ]}
      />
      <Panel
        title="Natijalar"
        flush
        stickyFoot
        foot={
          <div className="row-between">
            <span className="muted">{changed.length ? <b className="warn-text">{changed.length} ta o&apos;zgarish saqlanmagan</b> : 'Ballni kiriting va saqlang. Bo‘sh qoldirilsa natija o‘chadi.'}</span>
            <button type="button" className="btn btn-primary" onClick={save} disabled={!changed.length}>
              Natijalarni saqlash
            </button>
          </div>
        }
      >
        {roster.length === 0 ? (
          <Empty title="Imtihon sanasida guruhda o'quvchi bo'lmagan" />
        ) : (
          <div className="table-wrap">
            <table className="dt stackable">
              <thead>
                <tr>
                  <th>O&apos;quvchi</th>
                  <th className="num">Ball</th>
                  <th className="num">Foiz</th>
                  <th>Natija</th>
                  <th>Izoh</th>
                </tr>
              </thead>
              <tbody>
                {roster.map((s) => {
                  const v = get(s.id)
                  const n = v.score === '' ? null : Number(v.score)
                  const bad = n != null && (Number.isNaN(n) || n < 0 || n > exam.max_score)
                  return (
                    <tr key={s.id}>
                      <td className="primary" data-label="O'quvchi">
                        <Link to={`/students/${s.id}`} style={{ color: 'inherit' }}>
                          <b>{s.full_name}</b>
                        </Link>
                      </td>
                      <td className="num" data-label="Ball">
                        <input className="input score num" inputMode="decimal" value={v.score} onChange={(e) => set(s.id, 'score', e.target.value.replace(',', '.').replace(/[^\d.]/g, '').slice(0, 6))} aria-label={`${s.full_name} bali`} aria-invalid={bad || undefined} placeholder={`/${exam.max_score}`} />
                      </td>
                      <td className="num" data-label="Foiz">{n == null || bad ? '—' : `${pct(n, exam.max_score)}%`}</td>
                      <td data-label="Natija">{n == null || bad || exam.pass_score == null ? '—' : n >= exam.pass_score ? <Badge tone="ok">O&apos;tdi</Badge> : <Badge tone="bad">O&apos;tmadi</Badge>}</td>
                      <td data-label="Izoh">
                        <input className="input inline-input" value={v.comment} onChange={(e) => set(s.id, 'comment', e.target.value)} aria-label={`${s.full_name} izohi`} placeholder="Ixtiyoriy" />
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      <ExamModal open={edit} onClose={() => setEdit(false)} exam={exam} />
    </div>
  )
}
