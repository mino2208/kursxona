import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Pencil, Trash2, Ban, RotateCcw, ChevronLeft, ChevronRight, Plus, CheckCheck } from 'lucide-react'
import { useTable, useRecord, useById } from '../db/hooks.js'
import { useAuth } from '../context/Auth.jsx'
import { useScope, useEmployeeNames } from '../db/lookups.js'
import { PageHeader, Panel, StatusBadge, Empty, KV, Badge } from '../components/ui.jsx'
import { TextInput } from '../components/Form.jsx'
import { LessonModal, HomeworkModal } from '../forms/AcademicModals.jsx'
import { useToast, useConfirm } from '../context/UI.jsx'
import { exec, deleteRow } from '../db/actions.js'
import { lessonRoster, lessonEnd, attendanceStats } from '../logic/academic.js'
import { today, isoWeekday, tsDate } from '../lib/dates.js'
import { fmtDateLong, fmtTime, WEEKDAYS, fmtDateTime, relDay } from '../lib/format.js'

const OPTIONS = [
  ['keldi', 'Keldi'],
  ['kechikdi', 'Kechikdi'],
  ['kelmadi', 'Kelmadi'],
  ['sababli', 'Sababli'],
]

export default function LessonDetail() {
  const { id } = useParams()
  const lesson = useRecord('lessons', id)
  const group = useRecord('groups', lesson?.group_id)
  const room = useRecord('rooms', lesson?.room_id)
  const { can } = useAuth()
  const { groupIds, teacherId } = useScope()
  const names = useEmployeeNames()
  const attendanceTable = useTable('attendance')
  const enrollments = useTable('enrollments')
  const studentsTable = useTable('students')
  const lessons = useTable('lessons')
  const homeworks = useTable('homeworks')
  const submissions = useTable('homework_submissions')
  const users = useById('users')
  const navigate = useNavigate()
  const toast = useToast()
  const confirm = useConfirm()
  const [edit, setEdit] = useState(false)
  const [hw, setHw] = useState(false)
  const [marks, setMarks] = useState({})
  const [topic, setTopic] = useState('')
  const T = today()

  const roster = useMemo(
    () => (lesson ? lessonRoster(lesson) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lesson, attendanceTable, enrollments, studentsTable],
  )
  const existing = useMemo(() => new Map(attendanceTable.filter((a) => a.lesson_id === lesson?.id).map((a) => [a.student_id, a])), [attendanceTable, lesson?.id])

  const reset = () => {
    const m = {}
    for (const s of roster) {
      const a = existing.get(s.id)
      m[s.id] = { status: a?.status || null, note: a?.note || '' }
    }
    setMarks(m)
    setTopic(lesson?.topic || '')
  }
  // Dars yoki saqlangan davomat o'zgarsa, formani qayta to'ldirish
  const [synced, setSynced] = useState(null)
  if (!synced || synced.id !== lesson?.id || synced.existing !== existing || synced.n !== roster.length) {
    setSynced({ id: lesson?.id, existing, n: roster.length })
    reset()
  }

  if (!lesson || !group || !(groupIds.has(group.id) || (teacherId != null && lesson.teacher_id === teacherId))) {
    return <Empty title="Dars topilmadi">Dars o&apos;chirilgan yoki sizga ko&apos;rinmaydi. <Link to="/lessons">Darslar ro&apos;yxati</Link></Empty>
  }

  const isFuture = lesson.lesson_date > T
  const canMark = can('lessons') && !isFuture && lesson.status !== 'bekor'
  const canManage = teacherId == null
  const end = lessonEnd(lesson)
  const dirty = roster.some((s) => (marks[s.id]?.status || null) !== (existing.get(s.id)?.status || null) || (marks[s.id]?.note || '') !== (existing.get(s.id)?.note || '')) || (topic || '') !== (lesson.topic || '')
  const markedCount = roster.filter((s) => marks[s.id]?.status).length
  const stats = attendanceStats(roster.map((s) => marks[s.id]).filter((x) => x?.status))

  const siblings = lessons.filter((l) => l.group_id === lesson.group_id).sort((a, b) => (a.lesson_date + a.start_time).localeCompare(b.lesson_date + b.start_time))
  const idx = siblings.findIndex((l) => l.id === lesson.id)
  const prev = siblings[idx - 1]
  const next = siblings[idx + 1]

  const setMark = (sid, status) => setMarks((m) => ({ ...m, [sid]: { ...m[sid], status: m[sid]?.status === status ? null : status } }))
  const setNote = (sid, note) => setMarks((m) => ({ ...m, [sid]: { ...m[sid], note } }))
  const allPresent = () => setMarks((m) => Object.fromEntries(roster.map((s) => [s.id, { note: m[s.id]?.note || '', status: m[s.id]?.status || 'keldi' }])))

  const save = async () => {
    try {
      await exec('attendance.save', {
        lessonId: lesson.id,
        entries: roster.map((s) => ({ student_id: s.id, status: marks[s.id]?.status || null, note: marks[s.id]?.note || null })),
        topic: topic || null,
      })
      toast.success(markedCount < roster.length ? `Saqlandi. ${roster.length - markedCount} ta o'quvchi belgilanmagan.` : 'Davomat saqlandi')
    } catch (e) {
      toast.error(e.message)
    }
  }

  const setStatus = async (status) => {
    if (status === 'bekor') {
      const ok = await confirm({ title: 'Darsni bekor qilish', message: "Dars «bekor» deb belgilanadi va davomat talab qilinmaydi. Belgilangan davomat bo'lsa, u o'chirilmaydi.", confirmText: 'Bekor qilish', danger: true })
      if (!ok) return
    }
    try {
      await exec('lessons.setStatus', { id: lesson.id, status })
      toast.success(status === 'bekor' ? 'Dars bekor qilindi' : 'Dars tiklandi')
    } catch (e) {
      toast.error(e.message)
    }
  }

  const del = async () => {
    const ok = await confirm({ title: "Darsni o'chirish", message: "Dars va uning davomati o'chiriladi. Uy vazifasi berilgan bo'lsa, o'chirib bo'lmaydi.", confirmText: "O'chirish", danger: true })
    if (!ok) return
    try {
      await deleteRow('lessons', lesson.id)
      toast.success("Dars o'chirildi")
      navigate(`/groups/${group.id}`)
    } catch (e) {
      toast.error(e.message)
    }
  }

  const lessonHws = homeworks.filter((h) => h.lesson_id === lesson.id)

  return (
    <div className="stack">
      <PageHeader
        crumbs={[{ label: 'Guruhlar', to: '/groups' }, { label: group.name, to: `/groups/${group.id}` }, { label: 'Dars' }]}
        title={
          <span className="row" style={{ gap: 12 }}>
            {fmtDateLong(lesson.lesson_date)} <StatusBadge value={lesson.status} />
          </span>
        }
        sub={`${group.name}, ${WEEKDAYS[isoWeekday(lesson.lesson_date) - 1].toLowerCase()} ${fmtTime(lesson.start_time)}–${fmtTime(end)} (${relDay(lesson.lesson_date)})`}
        actions={
          <>
            <button type="button" className="btn btn-icon" disabled={!prev} onClick={() => navigate(`/lessons/${prev.id}`)} aria-label="Oldingi dars">
              <ChevronLeft />
            </button>
            <button type="button" className="btn btn-icon" disabled={!next} onClick={() => navigate(`/lessons/${next.id}`)} aria-label="Keyingi dars">
              <ChevronRight />
            </button>
            {canManage && (
              <button type="button" className="btn" onClick={() => setEdit(true)}>
                <Pencil /> Tahrirlash
              </button>
            )}
            {canManage && lesson.status !== 'bekor' && (
              <button type="button" className="btn" onClick={() => setStatus('bekor')}>
                <Ban /> Bekor qilish
              </button>
            )}
            {canManage && lesson.status === 'bekor' && (
              <button type="button" className="btn" onClick={() => setStatus('rejada')}>
                <RotateCcw /> Tiklash
              </button>
            )}
            {canManage && (
              <button type="button" className="btn btn-ghost btn-icon" aria-label="Darsni o'chirish" onClick={del}>
                <Trash2 />
              </button>
            )}
          </>
        }
      />

      <div className="grid-main">
        <Panel
          title={`Davomat (${markedCount}/${roster.length})`}
          actions={
            canMark &&
            roster.length > 0 && (
              <button type="button" className="btn btn-sm" onClick={allPresent}>
                <CheckCheck /> Hammasi keldi
              </button>
            )
          }
          flush
          stickyFoot
          foot={
            canMark && roster.length > 0 ? (
              <div className="row-between">
                <span className="muted">
                  {stats.total ? `Keldi: ${stats.keldi}, kechikdi: ${stats.kechikdi}, kelmadi: ${stats.kelmadi}, sababli: ${stats.sababli}` : 'Hali belgilanmagan'}
                  {dirty && <b className="warn-text"> — saqlanmagan o&apos;zgarishlar bor</b>}
                </span>
                <span className="row">
                  {dirty && (
                    <button type="button" className="btn" onClick={reset}>
                      Qaytarish
                    </button>
                  )}
                  <button type="button" className="btn btn-primary" onClick={save} disabled={!dirty}>
                    Davomatni saqlash
                  </button>
                </span>
              </div>
            ) : null
          }
        >
          {isFuture && <div className="banner info" style={{ margin: 16 }}>Dars hali bo&apos;lmagan — davomat dars kuni belgilanadi.</div>}
          {lesson.status === 'bekor' && <div className="banner" style={{ margin: 16 }}>Dars bekor qilingan.</div>}
          {canMark && (
            <div style={{ padding: '14px 16px 0' }}>
              <label className="field-label" htmlFor="topic">
                Dars mavzusi
              </label>
              <TextInput id="topic" value={topic} onChange={setTopic} placeholder="Masalan: Funksiyalar" maxLength={200} style={{ marginTop: 6 }} />
            </div>
          )}
          {roster.length === 0 ? (
            <Empty title="Bu sanada guruhda o'quvchi bo'lmagan" />
          ) : (
            <div style={{ marginTop: 8 }}>
              {roster.map((s) => {
                const m = marks[s.id] || {}
                return (
                  <div className="att-row" key={s.id}>
                    <Link to={`/students/${s.id}`} className="person-name" style={{ color: 'inherit' }}>
                      {s.full_name}
                    </Link>
                    {canMark ? (
                      <div className="att-btns" role="group" aria-label={`${s.full_name} davomati`}>
                        {OPTIONS.map(([v, label]) => (
                          <button key={v} type="button" className={`att-btn ${v}`} aria-pressed={m.status === v} onClick={() => setMark(s.id, v)}>
                            {label}
                          </button>
                        ))}
                      </div>
                    ) : (
                      <StatusBadge value={existing.get(s.id)?.status} />
                    )}
                    {canMark && m.status && m.status !== 'keldi' && (
                      <div className="att-note">
                        <TextInput value={m.note} onChange={(v) => setNote(s.id, v)} placeholder={m.status === 'kechikdi' ? 'Necha daqiqa?' : 'Sababi (ixtiyoriy)'} maxLength={200} className="input inline-input" aria-label="Izoh" />
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </Panel>

        <div className="stack">
          <Panel title="Dars ma'lumoti">
            <KV
              items={[
                { label: 'Guruh', value: <Link to={`/groups/${group.id}`}>{group.name}</Link> },
                { label: 'Vaqt', value: `${fmtTime(lesson.start_time)}–${fmtTime(end)}` },
                { label: "O'qituvchi", value: (<span>{names.get(lesson.teacher_id)}{lesson.teacher_id !== group.teacher_id && <> <Badge tone="warn">o&apos;rinbosar</Badge></>}</span>) },
                { label: 'Xona', value: room?.name || '—' },
                { label: 'Mavzu', value: lesson.topic || '—' },
                { label: 'Belgilagan', value: existing.size ? users.get(Array.from(existing.values())[0].marked_by)?.full_name || '—' : '—' },
              ]}
            />
          </Panel>
          {can('homeworks') && (
            <Panel
              title="Uy vazifalari"
              actions={
                lesson.status !== 'bekor' && (
                  <button type="button" className="btn btn-sm" onClick={() => setHw(true)}>
                    <Plus /> Berish
                  </button>
                )
              }
              flush
            >
              {lessonHws.length === 0 ? (
                <Empty title="Bu darsda vazifa berilmagan" />
              ) : (
                <ul className="list-plain">
                  {lessonHws.map((h) => (
                    <li key={h.id}>
                      <Link to={`/homeworks/${h.id}`} className="list-row" style={{ color: 'inherit' }}>
                        <span style={{ flex: 1 }}>
                          <b>{h.title}</b>
                          <span className="small muted" style={{ display: 'block' }}>
                            Muddat: {h.deadline ? `${fmtDateTime(h.deadline)} (${relDay(tsDate(h.deadline))})` : '—'}
                          </span>
                        </span>
                        <Badge>{submissions.filter((x) => x.homework_id === h.id).length} javob</Badge>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          )}
        </div>
      </div>
      <LessonModal open={edit} onClose={() => setEdit(false)} lesson={lesson} />
      <HomeworkModal open={hw} onClose={() => setHw(false)} lessonId={lesson.id} />
    </div>
  )
}
