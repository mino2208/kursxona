import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Pencil, Trash2, ExternalLink } from 'lucide-react'
import { useTable, useRecord, useById } from '../db/hooks.js'
import { useAuth } from '../context/Auth.jsx'
import { useScope, useEmployeeNames } from '../db/lookups.js'
import { PageHeader, Panel, Badge, Empty, KV } from '../components/ui.jsx'
import { EntityModal } from '../components/Form.jsx'
import { HomeworkModal } from '../forms/AcademicModals.jsx'
import { useToast, useConfirm } from '../context/UI.jsx'
import { insert, update, remove, transaction } from '../db/store.js'
import { enrollmentActiveOn } from '../logic/academic.js'
import { fmtDate, fmtDateTime } from '../lib/format.js'

export default function HomeworkDetail() {
  const { id } = useParams()
  const hw = useRecord('homeworks', id)
  const lesson = useRecord('lessons', hw?.lesson_id)
  const group = useRecord('groups', lesson?.group_id)
  const { employee } = useAuth()
  const { groupIds } = useScope()
  const names = useEmployeeNames()
  const submissions = useTable('homework_submissions')
  const enrollments = useTable('enrollments')
  const students = useById('students')
  const navigate = useNavigate()
  const toast = useToast()
  const confirm = useConfirm()
  const [edit, setEdit] = useState(false)
  const [answerFor, setAnswerFor] = useState(null)
  const [scores, setScores] = useState({})

  const subs = useMemo(() => new Map(submissions.filter((s) => s.homework_id === hw?.id).map((s) => [s.student_id, s])), [submissions, hw?.id])
  const roster = useMemo(() => {
    if (!lesson) return []
    const ids = new Set(subs.keys())
    for (const e of enrollments) if (e.group_id === lesson.group_id && enrollmentActiveOn(e, lesson.lesson_date)) ids.add(e.student_id)
    return Array.from(ids).map((x) => students.get(x)).filter(Boolean).sort((a, b) => a.full_name.localeCompare(b.full_name))
  }, [lesson, enrollments, subs, students])

  // Saqlangan baholar o'zgarsa, maydonlarni yangilash
  const [synced, setSynced] = useState(null)
  if (synced !== subs) {
    setSynced(subs)
    const m = {}
    for (const [sid, s] of subs) m[sid] = s.score ?? ''
    setScores(m)
  }

  if (!hw || !lesson || !group || !groupIds.has(group.id)) return <Empty title="Vazifa topilmadi"><Link to="/homeworks">Uy vazifalari</Link></Empty>

  const changed = roster.filter((s) => String(scores[s.id] ?? '') !== String(subs.get(s.id)?.score ?? ''))
  const badScore = changed.find((s) => scores[s.id] !== '' && (!/^\d+$/.test(String(scores[s.id])) || Number(scores[s.id]) > hw.max_score))

  const saveScores = () => {
    if (badScore) {
      toast.error(`${badScore.full_name}: ball 0 dan ${hw.max_score} gacha butun son bo'lsin`)
      return
    }
    try {
      transaction(() => {
        for (const s of changed) {
          const v = scores[s.id] === '' ? null : Number(scores[s.id])
          const ex = subs.get(s.id)
          const patch = { score: v, checked_by: v == null ? null : employee?.id ?? null, checked_at: v == null ? null : new Date().toISOString() }
          if (ex) update('homework_submissions', ex.id, patch)
          else if (v != null) insert('homework_submissions', { homework_id: hw.id, student_id: s.id, ...patch })
        }
      })
      toast.success('Baholar saqlandi')
    } catch (e) {
      toast.error(e.message)
    }
  }

  const del = async () => {
    const ok = await confirm({ title: "Vazifani o'chirish", message: "Vazifa va barcha javoblar o'chiriladi.", confirmText: "O'chirish", danger: true })
    if (!ok) return
    try {
      remove('homeworks', hw.id)
      toast.success("Vazifa o'chirildi")
      navigate('/homeworks')
    } catch (e) {
      toast.error(e.message)
    }
  }

  const answerSub = answerFor ? subs.get(answerFor.id) : null
  const submitted = roster.filter((s) => subs.get(s.id)?.answer_text || subs.get(s.id)?.file_url).length

  return (
    <div className="stack">
      <PageHeader
        crumbs={[{ label: 'Uy vazifalari', to: '/homeworks' }, { label: group.name, to: `/groups/${group.id}` }]}
        title={hw.title}
        sub={`${group.name}, ${fmtDate(lesson.lesson_date)} darsida berilgan`}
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
      <div className="grid-main">
        <Panel
          title={`Javoblar va baholar (${submitted}/${roster.length})`}
          flush
          stickyFoot
          foot={
            <div className="row-between">
              <span className="muted">{changed.length ? <b className="warn-text">{changed.length} ta baho saqlanmagan</b> : `Ball 0–${hw.max_score}`}</span>
              <button type="button" className="btn btn-primary" onClick={saveScores} disabled={!changed.length}>
                Baholarni saqlash
              </button>
            </div>
          }
        >
          {roster.length === 0 ? (
            <Empty title="Guruhda o'quvchi yo'q" />
          ) : (
            <div className="table-wrap">
              <table className="dt stackable">
                <thead>
                  <tr>
                    <th>O&apos;quvchi</th>
                    <th>Javob</th>
                    <th>Topshirgan</th>
                    <th className="num">Ball</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {roster.map((s) => {
                    const sub = subs.get(s.id)
                    const late = sub?.submitted_at && hw.deadline && sub.submitted_at > hw.deadline
                    return (
                      <tr key={s.id}>
                        <td className="primary" data-label="O'quvchi">
                          <Link to={`/students/${s.id}`} style={{ color: 'inherit' }}>
                            <b>{s.full_name}</b>
                          </Link>
                        </td>
                        <td data-label="Javob" style={{ maxWidth: 320 }}>
                          {sub?.answer_text ? <span style={{ display: 'block', whiteSpace: 'pre-wrap' }}>{sub.answer_text.length > 160 ? sub.answer_text.slice(0, 160) + '…' : sub.answer_text}</span> : !sub?.file_url && <span className="muted">Topshirilmagan</span>}
                          {sub?.file_url && (
                            <a href={sub.file_url} target="_blank" rel="noreferrer" className="small">
                              <ExternalLink size={13} style={{ display: 'inline', verticalAlign: -2 }} /> Fayl
                            </a>
                          )}
                        </td>
                        <td data-label="Topshirgan">
                          {sub?.answer_text || sub?.file_url ? fmtDateTime(sub.submitted_at) : '—'}
                          {late && <> <Badge tone="warn">kechikkan</Badge></>}
                          {sub?.checked_by && <span className="small muted" style={{ display: 'block' }}>Tekshirdi: {names.get(sub.checked_by)}</span>}
                        </td>
                        <td data-label="Ball" className="num">
                          <input
                            className="input score num"
                            inputMode="numeric"
                            value={scores[s.id] ?? ''}
                            onChange={(e) => setScores((m) => ({ ...m, [s.id]: e.target.value.replace(/\D/g, '').slice(0, 4) }))}
                            aria-label={`${s.full_name} bali`}
                            aria-invalid={scores[s.id] !== '' && scores[s.id] != null && Number(scores[s.id]) > hw.max_score ? true : undefined}
                            placeholder={`/${hw.max_score}`}
                          />
                        </td>
                        <td className="actions">
                          <button type="button" className="btn btn-sm" onClick={() => setAnswerFor(s)}>
                            Javob
                          </button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
        <Panel title="Topshiriq">
          <KV
            items={[
              { label: 'Guruh', value: <Link to={`/groups/${group.id}`}>{group.name}</Link> },
              { label: 'Dars', value: <Link to={`/lessons/${lesson.id}`}>{fmtDate(lesson.lesson_date)}{lesson.topic ? `, ${lesson.topic}` : ''}</Link> },
              { label: 'Muddat', value: fmtDateTime(hw.deadline) },
              { label: 'Maksimal ball', value: hw.max_score },
            ]}
          />
          {hw.description && <p style={{ marginTop: 14, whiteSpace: 'pre-wrap' }}>{hw.description}</p>}
        </Panel>
      </div>
      <HomeworkModal open={edit} onClose={() => setEdit(false)} homework={hw} />
      <EntityModal
        open={!!answerFor}
        onClose={() => setAnswerFor(null)}
        title={`Javob: ${answerFor?.full_name || ''}`}
        fields={[
          { name: 'answer_text', label: 'Javob matni', type: 'textarea', span: true, rows: 5 },
          { name: 'file_url', label: 'Fayl havolasi', type: 'url', span: true, placeholder: 'https://…', validate: (v) => (v && !/^https?:\/\//i.test(v) ? 'Havola http:// yoki https:// bilan boshlansin' : null) },
          { name: 'submitted_at', label: 'Topshirilgan vaqt', type: 'datetime', required: true },
        ]}
        initial={answerSub ? { ...answerSub } : { submitted_at: new Date().toISOString() }}
        onSubmit={(v) => {
          const data = { answer_text: v.answer_text, file_url: v.file_url, submitted_at: v.submitted_at }
          if (answerSub) update('homework_submissions', answerSub.id, data)
          else insert('homework_submissions', { homework_id: hw.id, student_id: answerFor.id, ...data })
        }}
        successText="Javob saqlandi"
      />
    </div>
  )
}
