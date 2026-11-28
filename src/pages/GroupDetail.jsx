import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Pencil, UserPlus, CalendarPlus, Plus, Trash2, CalendarDays } from 'lucide-react'
import { useTable, useById, useRecord } from '../db/hooks.js'
import { useAuth } from '../context/Auth.jsx'
import { useEmployeeNames, useScheduleText, useScope } from '../db/lookups.js'
import { PageHeader, Panel, Tabs, StatusBadge, Ledger, Empty, Person, Badge, Segmented, Banner } from '../components/ui.jsx'
import DataTable, { stop } from '../components/DataTable.jsx'
import Modal from '../components/Modal.jsx'
import { Field, SelectInput, TimeInput } from '../components/Form.jsx'
import GroupModal from '../forms/GroupModal.jsx'
import { EnrollModal, EnrollmentEditModal } from '../forms/EnrollModal.jsx'
import { LessonModal, GenerateLessonsModal, HomeworkModal, ExamModal } from '../forms/AcademicModals.jsx'
import { useToast, useConfirm } from '../context/UI.jsx'
import { exec, deleteRow } from '../db/actions.js'
import { attendanceStats, enrollmentActiveOn, lessonEnd } from '../logic/academic.js'
import { paidByInvoice, planInvoices } from '../logic/finance.js'
import { today, eachMonth, monthStart, isoWeekday, minDate, tsDate } from '../lib/dates.js'
import { fmtMoney, fmtDate, fmtMonth, fmtTime, fmtPhone, WEEKDAYS, WD_SHORT, sum, relDay } from '../lib/format.js'

const MARK = { keldi: '✓', kechikdi: 'K', kelmadi: 'Y', sababli: 'S' }

function StudentsTab({ group, canManage }) {
  const enrollments = useTable('enrollments')
  const students = useById('students')
  const attendance = useTable('attendance')
  const lessons = useTable('lessons')
  const [add, setAdd] = useState(false)
  const [edit, setEdit] = useState(null)
  const [show, setShow] = useState('active')
  const toast = useToast()
  const confirm = useConfirm()

  const lessonIds = useMemo(() => new Set(lessons.filter((l) => l.group_id === group.id).map((l) => l.id)), [lessons, group.id])
  const attBy = useMemo(() => {
    const m = new Map()
    for (const a of attendance) if (lessonIds.has(a.lesson_id)) {
      if (!m.has(a.student_id)) m.set(a.student_id, [])
      m.get(a.student_id).push(a)
    }
    return m
  }, [attendance, lessonIds])

  const rows = enrollments
    .filter((e) => e.group_id === group.id && (show === 'all' || ['faol', 'sinov', 'muzlatilgan'].includes(e.status)))
    .map((e) => ({ ...e, s: students.get(e.student_id) }))
    .filter((e) => e.s)

  const del = async (e) => {
    const ok = await confirm({ title: 'Yozilishni o‘chirish', message: `${e.s.full_name} ning bu guruhdagi yozilishi o'chiriladi. Odatda «Holat → chiqqan» qilish to'g'riroq — tarix saqlanadi.`, confirmText: "O'chirish", danger: true })
    if (!ok) return
    try {
      await deleteRow('enrollments', e.id)
      toast.success("Yozilish o'chirildi")
    } catch (ex) {
      toast.error(ex.message)
    }
  }

  const columns = [
    { key: 'name', label: "O'quvchi", primary: true, sortable: true, value: (e) => e.s.full_name, render: (e) => <Person name={e.s.full_name} sub={fmtPhone(e.s.phone)} to={`/students/${e.s.id}`} />, csv: (e) => e.s.full_name },
    { key: 'phone', label: 'Telefon', hidden: true, csv: (e) => e.s.phone },
    { key: 'joined_at', label: "Qo'shilgan", sortable: true, render: (e) => fmtDate(e.joined_at) },
    { key: 'discount_percent', label: 'Chegirma', align: 'right', render: (e) => (e.discount_percent ? `${e.discount_percent}%` : '—') },
    { key: 'att', label: 'Davomat', align: 'right', sortable: true, value: (e) => attendanceStats(attBy.get(e.student_id) || []).percent ?? -1, render: (e) => { const st = attendanceStats(attBy.get(e.student_id) || []); return st.percent == null ? '—' : <span className={st.percent < 70 ? 'bad-text strong' : ''}>{st.percent}%</span> } },
    { key: 'balance', label: 'Balans', align: 'right', sortable: true, value: (e) => e.s.balance, render: (e) => <span className={e.s.balance < 0 ? 'bad-text strong' : ''}>{fmtMoney(e.s.balance)}</span> },
    { key: 'status', label: 'Holat', render: (e) => <StatusBadge value={e.status} />, csv: (e) => e.status },
    ...(canManage
      ? [{ key: 'actions', label: '', csv: false, render: (e) => (<><button type="button" className="btn btn-sm" onClick={stop(() => setEdit(e))}>Holat</button><button type="button" className="btn btn-sm btn-ghost btn-icon" aria-label="O'chirish" onClick={stop(() => del(e))}><Trash2 /></button></>) }]
      : []),
  ]

  return (
    <Panel flush>
      <DataTable
        rows={rows}
        columns={columns}
        search={(e) => `${e.s.full_name} ${e.s.phone}`}
        initialSort={{ key: 'name', dir: 1 }}
        exportName={`${group.name}-oquvchilar`}
        toolbar={
          <>
            <Segmented value={show} onChange={setShow} label="Ko'rsatish" options={[{ value: 'active', label: 'Hozirgilar' }, { value: 'all', label: 'Ketganlar bilan' }]} />
            <span className="spacer" />
            {canManage && (
              <button type="button" className="btn btn-sm btn-primary" onClick={() => setAdd(true)}>
                <UserPlus /> O&apos;quvchi qo&apos;shish
              </button>
            )}
          </>
        }
        empty={<Empty title="Guruhda hali o'quvchi yo'q">{canManage ? "«O'quvchi qo'shish» tugmasi orqali yozing." : null}</Empty>}
      />
      <EnrollModal open={add} onClose={() => setAdd(false)} groupId={group.id} />
      <EnrollmentEditModal open={!!edit} onClose={() => setEdit(null)} enrollment={edit} />
    </Panel>
  )
}

function JournalTab({ group }) {
  const lessons = useTable('lessons')
  const attendance = useTable('attendance')
  const enrollments = useTable('enrollments')
  const students = useById('students')
  const T = today()
  const months = eachMonth(group.start_date, minDate(group.end_date || T, T) < group.start_date ? group.start_date : minDate(group.end_date || T, T))
  const [month, setMonth] = useState(() => months.includes(monthStart(T)) ? monthStart(T) : months[months.length - 1])

  const monthLessons = useMemo(
    () => lessons.filter((l) => l.group_id === group.id && l.lesson_date.slice(0, 7) === (month || '').slice(0, 7)).sort((a, b) => (a.lesson_date + a.start_time).localeCompare(b.lesson_date + b.start_time)),
    [lessons, group.id, month],
  )
  const att = useMemo(() => {
    const ids = new Set(monthLessons.map((l) => l.id))
    const m = new Map()
    for (const a of attendance) if (ids.has(a.lesson_id)) m.set(`${a.lesson_id}:${a.student_id}`, a)
    return m
  }, [attendance, monthLessons])

  const studentIds = useMemo(() => {
    const set = new Set()
    const first = monthLessons[0]?.lesson_date
    const last = monthLessons[monthLessons.length - 1]?.lesson_date
    for (const e of enrollments) {
      if (e.group_id !== group.id || !first) continue
      if (monthLessons.some((l) => enrollmentActiveOn(e, l.lesson_date)) || (e.joined_at <= last && (!e.left_at || e.left_at >= first) && e.status !== 'muzlatilgan')) set.add(e.student_id)
    }
    for (const a of att.values()) set.add(a.student_id)
    return Array.from(set)
      .map((id) => students.get(id))
      .filter(Boolean)
      .sort((a, b) => a.full_name.localeCompare(b.full_name))
  }, [enrollments, group.id, monthLessons, att, students])

  if (!months.length) return <Panel><Empty title="Guruh hali boshlanmagan" /></Panel>

  return (
    <Panel
      title="Davomat jurnali"
      actions={<SelectInput value={month} onChange={(v) => v && setMonth(v)} placeholder={false} options={months.map((m) => ({ value: m, label: fmtMonth(m) })).reverse()} aria-label="Oy" />}
      flush
      foot={
        <div className="journal-legend">
          <span><b className="mark keldi">✓</b>keldi</span>
          <span><b className="mark kechikdi">K</b>kechikdi</span>
          <span><b className="mark kelmadi">Y</b>kelmadi</span>
          <span><b className="mark sababli">S</b>sababli</span>
          <span><b className="mark none">·</b>belgilanmagan</span>
          <span><b className="mark off" />guruhda emas</span>
        </div>
      }
    >
      {!monthLessons.length ? (
        <Empty title="Bu oyda dars yo'q" />
      ) : (
        <div className="journal-wrap">
          <table className="journal">
            <thead>
              <tr>
                <th className="name">O&apos;quvchi</th>
                {monthLessons.map((l) => (
                  <th key={l.id} title={`${fmtDate(l.lesson_date)} ${fmtTime(l.start_time)}${l.topic ? ' — ' + l.topic : ''}`}>
                    <Link to={`/lessons/${l.id}`}>
                      <b>{Number(l.lesson_date.slice(8))}</b>
                      {WD_SHORT[isoWeekday(l.lesson_date) - 1]}
                    </Link>
                  </th>
                ))}
                <th className="pct">%</th>
              </tr>
            </thead>
            <tbody>
              {studentIds.map((s) => {
                const marks = monthLessons.map((l) => att.get(`${l.id}:${s.id}`))
                const st = attendanceStats(marks.filter(Boolean))
                return (
                  <tr key={s.id}>
                    <td className="name">
                      <Link to={`/students/${s.id}`} style={{ color: 'inherit' }}>
                        {s.full_name}
                      </Link>
                    </td>
                    {monthLessons.map((l, i) => {
                      const a = marks[i]
                      if (l.status === 'bekor') return <td key={l.id} className="mark none" title="Dars bekor qilingan">—</td>
                      if (!a && !enrollments.some((e) => e.group_id === group.id && e.student_id === s.id && enrollmentActiveOn(e, l.lesson_date))) {
                        return <td key={l.id} className="mark off" title="Bu sanada guruhda emas" />
                      }
                      if (!a) return <td key={l.id} className="mark none">{l.lesson_date <= T ? '·' : ''}</td>
                      return (
                        <td key={l.id} className={`mark ${a.status}`} title={`${a.status}${a.note ? ': ' + a.note : ''}`}>
                          {MARK[a.status]}
                        </td>
                      )
                    })}
                    <td className={`pct ${st.percent != null && st.percent < 70 ? 'bad-text' : ''}`}>{st.percent == null ? '—' : `${st.percent}%`}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  )
}

function LessonsTab({ group, canManage }) {
  const lessons = useTable('lessons')
  const attendance = useTable('attendance')
  const rooms = useById('rooms')
  const names = useEmployeeNames()
  const navigate = useNavigate()
  const [filter, setFilter] = useState('all')
  const [add, setAdd] = useState(false)
  const [gen, setGen] = useState(false)
  const T = today()

  const attCount = useMemo(() => {
    const m = new Map()
    for (const a of attendance) {
      const c = m.get(a.lesson_id) || { p: 0, t: 0 }
      c.t++
      if (a.status === 'keldi' || a.status === 'kechikdi') c.p++
      m.set(a.lesson_id, c)
    }
    return m
  }, [attendance])

  const list = lessons.filter((l) => l.group_id === group.id && (filter === 'all' || (filter === 'past' ? l.lesson_date <= T : filter === 'future' ? l.lesson_date > T : l.status === filter)))

  const columns = [
    { key: 'date', label: 'Sana', primary: true, sortable: true, value: (l) => l.lesson_date + l.start_time, render: (l) => (<span><b>{fmtDate(l.lesson_date)}</b> <span className="muted">{WD_SHORT[isoWeekday(l.lesson_date) - 1]}</span>{l.lesson_date === T && <> <Badge tone="info">bugun</Badge></>}</span>), csv: (l) => l.lesson_date },
    { key: 'time', label: 'Vaqt', render: (l) => `${fmtTime(l.start_time)}–${fmtTime(lessonEnd(l))}`, csv: (l) => l.start_time },
    { key: 'topic', label: 'Mavzu', render: (l) => l.topic || <span className="muted">—</span> },
    { key: 'teacher', label: "O'qituvchi", render: (l) => (<span>{names.get(l.teacher_id)}{l.teacher_id !== group.teacher_id && <> <Badge tone="warn">o&apos;rinbosar</Badge></>}</span>), csv: (l) => names.get(l.teacher_id), hideSm: true },
    { key: 'room', label: 'Xona', render: (l) => rooms.get(l.room_id)?.name || '—', hideSm: true },
    { key: 'att', label: 'Davomat', align: 'right', render: (l) => { const c = attCount.get(l.id); return c ? `${c.p}/${c.t}` : '—' }, csv: (l) => { const c = attCount.get(l.id); return c ? `${c.p}/${c.t}` : '' } },
    { key: 'status', label: 'Holat', render: (l) => <StatusBadge value={l.status} />, csv: (l) => l.status },
  ]

  return (
    <Panel flush>
      <DataTable
        rows={list}
        columns={columns}
        search={(l) => `${l.topic || ''} ${fmtDate(l.lesson_date)}`}
        searchPlaceholder="Mavzu yoki sana…"
        initialSort={{ key: 'date', dir: filter === 'future' ? 1 : -1 }}
        onRowClick={(l) => navigate(`/lessons/${l.id}`)}
        pageSize={20}
        exportName={`${group.name}-darslar`}
        toolbar={
          <>
            <Segmented value={filter} onChange={setFilter} label="Darslar" options={[{ value: 'all', label: 'Hammasi' }, { value: 'past', label: "O'tganlar" }, { value: 'future', label: 'Kelgusi' }, { value: 'bekor', label: 'Bekor' }]} />
            <span className="spacer" />
            {canManage && (
              <>
                <button type="button" className="btn btn-sm" onClick={() => setGen(true)}>
                  <CalendarPlus /> Jadvaldan yaratish
                </button>
                <button type="button" className="btn btn-sm btn-primary" onClick={() => setAdd(true)}>
                  <Plus /> Dars qo&apos;shish
                </button>
              </>
            )}
          </>
        }
        empty={<Empty title="Dars yo'q">Jadval belgilangan bo&apos;lsa, kelgusi 4 hafta darslari avtomatik yaratiladi.</Empty>}
      />
      <LessonModal open={add} onClose={() => setAdd(false)} groupId={group.id} />
      <GenerateLessonsModal open={gen} onClose={() => setGen(false)} group={group} />
    </Panel>
  )
}

function ScheduleEditModal({ open, onClose, group }) {
  const schedules = useTable('group_schedules')
  const rooms = useTable('rooms')
  const toast = useToast()
  const [rows, setRows] = useState([])
  const [error, setError] = useState(null)
  const [prevOpen, setPrevOpen] = useState(false)
  if (open !== prevOpen) {
    setPrevOpen(open)
    if (open) {
      setRows(schedules.filter((s) => s.group_id === group.id).sort((a, b) => a.weekday - b.weekday).map((s) => ({ weekday: s.weekday, start_time: s.start_time, end_time: s.end_time, room_id: s.room_id ?? group.room_id })))
      setError(null)
    }
  }
  const setRow = (i, k, v) => setRows((r) => r.map((x, j) => (j === i ? { ...x, [k]: v } : x)))
  const save = async (e) => {
    e.preventDefault()
    for (const r of rows) {
      if (!r.weekday || !r.start_time || !r.end_time) return setError("Har bir qatorda kun, boshlanish va tugash vaqtini to'ldiring")
      if (r.end_time <= r.start_time) return setError(`${WEEKDAYS[r.weekday - 1]}: tugash vaqti boshlanishdan keyin bo'lsin`)
    }
    try {
      await exec('groups.setSchedule', { id: group.id, slots: rows.map((r) => ({ ...r, room_id: r.room_id || null })) })
      toast.success('Jadval saqlandi, kelgusi darslar yangilandi')
      onClose()
    } catch (ex) {
      setError(ex.message)
    }
  }
  return (
    <Modal open={open} onClose={onClose} title="Dars jadvali" size="lg" onSubmit={save} footer={<><button type="button" className="btn" onClick={onClose}>Bekor qilish</button><button type="submit" className="btn btn-primary">Saqlash</button></>}>
      {error && <div className="form-error">{error}</div>}
      {rows.map((r, i) => (
        <div key={i} className="form-grid" style={{ gridTemplateColumns: 'minmax(0,1.2fr) minmax(0,1fr) minmax(0,1fr) minmax(0,1.3fr) auto', alignItems: 'end' }}>
          <Field label={i === 0 ? 'Kun' : null}>
            <SelectInput value={r.weekday} onChange={(v) => setRow(i, 'weekday', v)} options={WEEKDAYS.map((w, j) => ({ value: j + 1, label: w }))} placeholder={false} aria-label="Kun" />
          </Field>
          <Field label={i === 0 ? 'Boshlanish' : null}>
            <TimeInput value={r.start_time} onChange={(v) => setRow(i, 'start_time', v)} aria-label="Boshlanish" />
          </Field>
          <Field label={i === 0 ? 'Tugash' : null}>
            <TimeInput value={r.end_time} onChange={(v) => setRow(i, 'end_time', v)} aria-label="Tugash" />
          </Field>
          <Field label={i === 0 ? 'Xona' : null}>
            <SelectInput value={r.room_id} onChange={(v) => setRow(i, 'room_id', v)} options={rooms.filter((x) => x.branch_id === group.branch_id).map((x) => ({ value: x.id, label: x.name }))} placeholder="Xonasiz" aria-label="Xona" />
          </Field>
          <button type="button" className="btn btn-ghost btn-icon" aria-label="Qatorni o'chirish" onClick={() => setRows((x) => x.filter((_, j) => j !== i))}>
            <Trash2 />
          </button>
        </div>
      ))}
      <button
        type="button"
        className="btn"
        style={{ justifySelf: 'start' }}
        onClick={() => setRows((x) => [...x, { weekday: Math.min(7, (x[x.length - 1]?.weekday || 0) + 1), start_time: x[x.length - 1]?.start_time || '', end_time: x[x.length - 1]?.end_time || '', room_id: x[x.length - 1]?.room_id ?? group.room_id }])}
      >
        <Plus /> Kun qo&apos;shish
      </button>
      <div className="form-note">Saqlangach, bugundan keyingi rejadagi darslar yangi jadval bo&apos;yicha qayta tuziladi. Xona yoki o&apos;qituvchi band bo&apos;lsa, tizim ogohlantiradi.</div>
    </Modal>
  )
}

function ScheduleTab({ group, canManage }) {
  const schedules = useTable('group_schedules')
  const rooms = useById('rooms')
  const [edit, setEdit] = useState(false)
  const list = schedules.filter((s) => s.group_id === group.id).sort((a, b) => a.weekday - b.weekday || a.start_time.localeCompare(b.start_time))
  return (
    <Panel title="Haftalik jadval" actions={canManage && <button type="button" className="btn btn-sm" onClick={() => setEdit(true)}><Pencil /> Tahrirlash</button>} flush>
      {list.length === 0 ? (
        <Empty title="Jadval belgilanmagan" icon={CalendarDays}>Dars kunlari va vaqtini belgilang — darslar avtomatik yaratiladi.</Empty>
      ) : (
        <table className="dt">
          <thead>
            <tr><th>Kun</th><th>Vaqt</th><th>Xona</th></tr>
          </thead>
          <tbody>
            {list.map((s) => (
              <tr key={s.id}>
                <td className="strong">{WEEKDAYS[s.weekday - 1]}</td>
                <td className="num">{fmtTime(s.start_time)}–{fmtTime(s.end_time)}</td>
                <td>{rooms.get(s.room_id ?? group.room_id)?.name || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <ScheduleEditModal open={edit} onClose={() => setEdit(false)} group={group} />
    </Panel>
  )
}

function HomeworksTab({ group, canAdd }) {
  const lessons = useTable('lessons')
  const homeworks = useTable('homeworks')
  const submissions = useTable('homework_submissions')
  const navigate = useNavigate()
  const [add, setAdd] = useState(false)
  const lessonById = useMemo(() => new Map(lessons.filter((l) => l.group_id === group.id).map((l) => [l.id, l])), [lessons, group.id])
  const list = homeworks.filter((h) => lessonById.has(h.lesson_id)).map((h) => ({ ...h, lesson: lessonById.get(h.lesson_id), subs: submissions.filter((s) => s.homework_id === h.id) }))
  const columns = [
    { key: 'title', label: 'Vazifa', primary: true, sortable: true, render: (h) => <b>{h.title}</b> },
    { key: 'lesson', label: 'Dars', sortable: true, value: (h) => h.lesson.lesson_date, render: (h) => fmtDate(h.lesson.lesson_date) },
    { key: 'deadline', label: 'Muddat', sortable: true, render: (h) => (h.deadline ? <span>{fmtDate(tsDate(h.deadline))} <span className="muted small">({relDay(tsDate(h.deadline))})</span></span> : '—') },
    { key: 'subs', label: 'Javoblar', align: 'right', render: (h) => `${h.subs.length}` },
    { key: 'check', label: 'Tekshirilmagan', align: 'right', render: (h) => { const n = h.subs.filter((s) => s.score == null).length; return n ? <Badge tone="warn">{n}</Badge> : '—' } },
  ]
  return (
    <Panel flush>
      <DataTable rows={list} columns={columns} initialSort={{ key: 'lesson', dir: -1 }} onRowClick={(h) => navigate(`/homeworks/${h.id}`)} toolbar={canAdd && <><span className="spacer" /><button type="button" className="btn btn-sm btn-primary" onClick={() => setAdd(true)}><Plus /> Uy vazifasi berish</button></>} empty={<Empty title="Uy vazifasi berilmagan" />} />
      <HomeworkModal open={add} onClose={() => setAdd(false)} groupId={group.id} />
    </Panel>
  )
}

function ExamsTab({ group, canAdd }) {
  const exams = useTable('exams')
  const results = useTable('exam_results')
  const navigate = useNavigate()
  const [add, setAdd] = useState(false)
  const list = exams.filter((e) => e.group_id === group.id).map((e) => {
    const rs = results.filter((r) => r.exam_id === e.id)
    const avg = rs.length ? Math.round((sum(rs, 'score') / rs.length / e.max_score) * 100) : null
    const passed = e.pass_score != null ? rs.filter((r) => r.score >= e.pass_score).length : null
    return { ...e, rs, avg, passed }
  })
  const columns = [
    { key: 'title', label: 'Imtihon', primary: true, render: (e) => <b>{e.title}</b> },
    { key: 'exam_type', label: 'Turi', render: (e) => <StatusBadge value={e.exam_type} /> },
    { key: 'exam_date', label: 'Sana', sortable: true, render: (e) => fmtDate(e.exam_date) },
    { key: 'avg', label: "O'rtacha", align: 'right', render: (e) => (e.avg == null ? '—' : `${e.avg}%`) },
    { key: 'passed', label: "O'tganlar", align: 'right', render: (e) => (e.passed == null ? '—' : `${e.passed}/${e.rs.length}`) },
  ]
  return (
    <Panel flush>
      <DataTable rows={list} columns={columns} initialSort={{ key: 'exam_date', dir: -1 }} onRowClick={(e) => navigate(`/exams/${e.id}`)} toolbar={canAdd && <><span className="spacer" /><button type="button" className="btn btn-sm btn-primary" onClick={() => setAdd(true)}><Plus /> Imtihon yaratish</button></>} empty={<Empty title="Imtihon o'tkazilmagan" />} />
      <ExamModal open={add} onClose={() => setAdd(false)} groupId={group.id} />
    </Panel>
  )
}

function FinanceTab({ group, canGenerate }) {
  const invoices = useTable('invoices')
  const payments = useTable('payments')
  const enrollmentsTable = useTable('enrollments')
  const enrollments = useById('enrollments')
  const students = useById('students')
  const toast = useToast()
  const confirm = useConfirm()
  const enrIds = useMemo(() => new Set(enrollmentsTable.filter((e) => e.group_id === group.id).map((e) => e.id)), [enrollmentsTable, group.id])
  const paid = useMemo(() => paidByInvoice(invoices, payments, enrollments), [invoices, payments, enrollments])
  const list = invoices.filter((i) => enrIds.has(i.enrollment_id)).map((i) => ({ ...i, s: students.get(enrollments.get(i.enrollment_id)?.student_id), paid: paid.get(i.id) || 0 }))
  const T = today()

  const gen = async () => {
    const { plan, skipped } = planInvoices(T, { groupId: group.id })
    if (!plan.length) {
      toast.info(skipped ? 'Bu oy uchun hisoblar allaqachon yaratilgan' : "Hisob yaratiladigan faol o'quvchi yo'q")
      return
    }
    const ok = await confirm({ title: `${fmtMonth(T)} uchun hisoblar`, message: `${plan.length} ta o'quvchiga jami ${fmtMoney(sum(plan, 'total'))} hisob yoziladi.`, confirmText: 'Yaratish' })
    if (!ok) return
    try {
      const r = await exec('invoices.generate', { period: T, groupId: group.id })
      toast.success(`${r.created} ta hisob yaratildi`)
    } catch (e) {
      toast.error(e.message)
    }
  }

  const columns = [
    { key: 'period_month', label: 'Oy', sortable: true, render: (i) => fmtMonth(i.period_month) },
    { key: 'student', label: "O'quvchi", primary: true, sortable: true, value: (i) => i.s?.full_name, render: (i) => (i.s ? <Link to={`/students/${i.s.id}`}>{i.s.full_name}</Link> : '—') },
    { key: 'total_amount', label: 'Summa', align: 'right', render: (i) => fmtMoney(i.total_amount) },
    { key: 'paid', label: "To'langan", align: 'right', render: (i) => fmtMoney(i.paid) },
    { key: 'rest', label: 'Qoldiq', align: 'right', sortable: true, value: (i) => i.total_amount - i.paid, render: (i) => { const r = i.total_amount - i.paid; return <span className={r > 0 ? 'bad-text strong' : ''}>{fmtMoney(r)}</span> } },
    { key: 'status', label: 'Holat', render: (i) => <StatusBadge value={i.status} /> },
  ]
  const total = sum(list, 'total_amount')
  const paidSum = sum(list, 'paid')
  return (
    <div className="stack">
      <Ledger items={[{ label: 'Jami hisoblangan', value: fmtMoney(total) }, { label: "To'langan", value: fmtMoney(paidSum) }, { label: 'Qoldiq', value: fmtMoney(total - paidSum), tone: total - paidSum > 0 ? 'bad' : null }]} />
      <Panel flush>
        <DataTable rows={list} columns={columns} search={(i) => i.s?.full_name || ''} initialSort={{ key: 'period_month', dir: -1 }} exportName={`${group.name}-hisoblar`} toolbar={canGenerate && <><span className="spacer" /><button type="button" className="btn btn-sm" onClick={gen}>Shu oy hisoblarini yaratish</button></>} empty={<Empty title="Hisob yo'q" />} />
      </Panel>
    </div>
  )
}

export default function GroupDetail() {
  const { id } = useParams()
  const group = useRecord('groups', id)
  const { can, teacherId } = useAuth()
  const { groupIds } = useScope()
  const names = useEmployeeNames()
  const schedText = useScheduleText()
  const course = useRecord('courses', group?.course_id)
  const room = useRecord('rooms', group?.room_id)
  const branch = useRecord('branches', group?.branch_id)
  const enrollments = useTable('enrollments')
  const lessons = useTable('lessons')
  const attendance = useTable('attendance')
  const [tab, setTab] = useState('students')
  const [edit, setEdit] = useState(false)
  const navigate = useNavigate()
  const toast = useToast()
  const confirm = useConfirm()

  const stats = useMemo(() => {
    if (!group) return null
    const ls = lessons.filter((l) => l.group_id === group.id)
    const ids = new Set(ls.map((l) => l.id))
    const st = attendanceStats(attendance.filter((a) => ids.has(a.lesson_id)))
    return {
      active: enrollments.filter((e) => e.group_id === group.id && (e.status === 'faol' || e.status === 'sinov')).length,
      done: ls.filter((l) => l.status === "o'tildi").length,
      planned: ls.filter((l) => l.status === 'rejada').length,
      att: st.percent,
    }
  }, [group, lessons, attendance, enrollments])

  if (!group || !groupIds.has(group.id)) return <Empty title="Guruh topilmadi">Guruh o&apos;chirilgan yoki sizga ko&apos;rinmaydi. <Link to="/groups">Guruhlar ro&apos;yxati</Link></Empty>

  const canManage = teacherId == null
  const setStatus = async (status) => {
    try {
      await exec('groups.setStatus', { id: group.id, status })
      toast.success(`Guruh holati: ${status}`)
    } catch (e) {
      toast.error(e.message)
    }
  }
  const del = async () => {
    const ok = await confirm({ title: "Guruhni o'chirish", message: `«${group.name}» guruhi o'chiriladi. Darslar yoki o'quvchilar bog'langan bo'lsa, o'chirib bo'lmaydi — holatini «bekor» qiling.`, confirmText: "O'chirish", danger: true })
    if (!ok) return
    try {
      await deleteRow('groups', group.id)
      toast.success("Guruh o'chirildi")
      navigate('/groups')
    } catch (e) {
      toast.error(e.message)
    }
  }

  const tabs = [
    { value: 'students', label: "O'quvchilar", count: stats.active },
    { value: 'journal', label: 'Davomat jurnali' },
    { value: 'lessons', label: 'Darslar' },
    { value: 'schedule', label: 'Jadval' },
    can('homeworks') && { value: 'homeworks', label: 'Uy vazifalari' },
    can('exams') && { value: 'exams', label: 'Imtihonlar' },
    (can('invoices') || can('payments')) && { value: 'finance', label: 'Moliya' },
  ].filter(Boolean)

  return (
    <div className="stack">
      <PageHeader
        crumbs={[{ label: 'Guruhlar', to: '/groups' }, { label: group.name }]}
        title={
          <span className="row" style={{ gap: 12 }}>
            {group.name} <StatusBadge value={group.status} />
          </span>
        }
        sub={
          <span className="row" style={{ gap: 6, marginTop: 4 }}>
            <span className="tag">{course?.name}</span>
            <span className="tag">{names.get(group.teacher_id)}</span>
            {room && <span className="tag">{room.name}</span>}
            {schedText.get(group.id) && <span className="tag">{schedText.get(group.id)}</span>}
            {branch && <span className="tag">{branch.name}</span>}
          </span>
        }
        actions={
          canManage && (
            <>
              <button type="button" className="btn" onClick={() => setEdit(true)}>
                <Pencil /> Tahrirlash
              </button>
              <button type="button" className="btn btn-ghost btn-icon" aria-label="Guruhni o'chirish" onClick={del}>
                <Trash2 />
              </button>
            </>
          )
        }
      />
      {canManage && group.status === 'faol' && group.end_date && group.end_date < today() && (
        <Banner>
          Guruh muddati {fmtDate(group.end_date)} da tugagan.{' '}
          <button type="button" className="link-btn" onClick={() => setStatus('tugagan')}>
            «Tugagan» holatiga o&apos;tkazish
          </button>
        </Banner>
      )}
      {canManage && group.status === 'yangi' && group.start_date <= today() && (
        <Banner tone="info">
          Guruh {fmtDate(group.start_date)} da boshlangan, lekin holati hali «yangi».{' '}
          <button type="button" className="link-btn" onClick={() => setStatus('faol')}>
            «Faol» qilish
          </button>
        </Banner>
      )}
      <Ledger
        items={[
          { label: "O'quvchilar", value: `${stats.active} / ${group.max_students}`, note: stats.active >= group.max_students ? "Guruh to'lgan" : `${group.max_students - stats.active} ta bo'sh o'rin` },
          { label: 'Davomat', value: stats.att == null ? '—' : `${stats.att}%`, tone: stats.att != null && stats.att < 75 ? 'warn' : null },
          { label: "O'tilgan darslar", value: stats.done, note: `${stats.planned} ta rejada` },
          { label: 'Oylik narx', value: fmtMoney(group.monthly_price) },
          { label: 'Muddati', value: fmtDate(group.start_date), note: group.end_date ? `${fmtDate(group.end_date)} gacha` : 'Tugash sanasi belgilanmagan' },
        ]}
      />
      <div>
        <Tabs tabs={tabs} value={tab} onChange={setTab} />
        {tab === 'students' && <StudentsTab group={group} canManage={canManage} />}
        {tab === 'journal' && <JournalTab group={group} />}
        {tab === 'lessons' && <LessonsTab group={group} canManage={canManage} />}
        {tab === 'schedule' && <ScheduleTab group={group} canManage={canManage} />}
        {tab === 'homeworks' && <HomeworksTab group={group} canAdd={can('homeworks')} />}
        {tab === 'exams' && <ExamsTab group={group} canAdd={can('exams')} />}
        {tab === 'finance' && <FinanceTab group={group} canGenerate={can('invoices')} />}
      </div>
      <GroupModal open={edit} onClose={() => setEdit(false)} group={group} />
    </div>
  )
}

