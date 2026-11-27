import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Printer, Send } from 'lucide-react'
import { useTable, useById } from '../db/hooks.js'
import { useAuth } from '../context/Auth.jsx'
import { useEmployeeNames, useScheduleText } from '../db/lookups.js'
import { PageHeader, Panel, Tabs, Ledger, Empty, Badge, StatusBadge } from '../components/ui.jsx'
import { EntityModal } from '../components/Form.jsx'
import { FinanceTab, AttendanceTab, GradesTab } from './StudentDetail.jsx'
import { insert, update } from '../db/store.js'
import { attendanceStats, enrollmentActiveOn, lessonEnd } from '../logic/academic.js'
import { today, addDays, isoWeekday, tsDate } from '../lib/dates.js'
import { fmtMoney, fmtDate, fmtDateTime, fmtTime, WEEKDAYS, relDay, pct, sum } from '../lib/format.js'

export default function Cabinet() {
  const { student, user } = useAuth()
  const enrollments = useTable('enrollments')
  const lessons = useTable('lessons')
  const homeworks = useTable('homeworks')
  const submissions = useTable('homework_submissions')
  const attendance = useTable('attendance')
  const results = useTable('exam_results')
  const exams = useById('exams')
  const certificates = useTable('certificates')
  const groups = useById('groups')
  const rooms = useById('rooms')
  const courses = useById('courses')
  const names = useEmployeeNames()
  const schedText = useScheduleText()
  const [tab, setTab] = useState('home')
  const [answer, setAnswer] = useState(null)
  const T = today()
  const nowIso = new Date().toISOString()

  const mine = useMemo(() => (student ? enrollments.filter((e) => e.student_id === student.id) : []), [enrollments, student])
  const activeGroups = mine.filter((e) => e.status === 'faol' || e.status === 'sinov')
  const upcoming = useMemo(() => {
    const ids = new Set(activeGroups.map((e) => e.group_id))
    return lessons.filter((l) => ids.has(l.group_id) && l.lesson_date >= T && l.lesson_date <= addDays(T, 7) && l.status !== 'bekor').sort((a, b) => (a.lesson_date + a.start_time).localeCompare(b.lesson_date + b.start_time))
  }, [lessons, activeGroups, T])

  const myHomeworks = useMemo(() => {
    if (!student) return []
    const lessonById = new Map(lessons.map((l) => [l.id, l]))
    const subs = new Map(submissions.filter((s) => s.student_id === student.id).map((s) => [s.homework_id, s]))
    return homeworks
      .map((h) => ({ h, l: lessonById.get(h.lesson_id), sub: subs.get(h.id) }))
      .filter(({ l, sub }) => l && (sub || mine.some((e) => e.group_id === l.group_id && enrollmentActiveOn(e, l.lesson_date))))
      .sort((a, b) => (b.l.lesson_date || '').localeCompare(a.l.lesson_date || ''))
  }, [homeworks, lessons, submissions, student, mine])

  if (!student) {
    return (
      <Empty title="Kabinet o'quvchiga bog'lanmagan">
        {user.full_name}, sizning hisobingiz hech bir o&apos;quvchi yozuviga biriktirilmagan. Administratorga murojaat qiling.
      </Empty>
    )
  }

  const pending = myHomeworks.filter((x) => !x.sub && (!x.h.deadline || x.h.deadline >= nowIso))
  const att = attendanceStats(attendance.filter((a) => a.student_id === student.id))
  const myResults = results.filter((r) => r.student_id === student.id && exams.get(r.exam_id))
  const avgExam = myResults.length ? Math.round(sum(myResults.map((r) => pct(r.score, exams.get(r.exam_id).max_score)))/ myResults.length) : null
  const myCerts = certificates.filter((c) => c.student_id === student.id)

  return (
    <div className="stack">
      <PageHeader title={`Salom, ${student.full_name.split(' ')[0]}!`} sub="Darslaringiz, vazifalaringiz, baholaringiz va to'lovlaringiz shu yerda." />
      <Ledger
        items={[
          { label: 'Balans', value: fmtMoney(student.balance), tone: student.balance < 0 ? 'bad' : student.balance > 0 ? 'ok' : null, note: student.balance < 0 ? "To'lov qilishingiz kerak" : null },
          { label: 'Davomat', value: att.percent == null ? '—' : `${att.percent}%` },
          { label: "Imtihonlar o'rtachasi", value: avgExam == null ? '—' : `${avgExam}%` },
          { label: 'Bajarilmagan vazifalar', value: pending.length, tone: pending.length ? 'warn' : null },
        ]}
      />
      <div>
        <Tabs
          tabs={[
            { value: 'home', label: 'Darslarim' },
            { value: 'hw', label: 'Uy vazifalari', count: pending.length || null },
            { value: 'grades', label: 'Baholar' },
            { value: 'att', label: 'Davomat' },
            { value: 'pay', label: "To'lovlar" },
            { value: 'certs', label: 'Sertifikatlar', count: myCerts.length || null },
          ]}
          value={tab}
          onChange={setTab}
        />
        {tab === 'home' && (
          <div className="grid-2">
            <Panel title="Guruhlarim" flush>
              {activeGroups.length === 0 ? (
                <Empty title="Hozir guruhda emassiz" />
              ) : (
                <ul className="list-plain">
                  {activeGroups.map((e) => {
                    const g = groups.get(e.group_id)
                    return (
                      <li key={e.id} className="list-row">
                        <span style={{ flex: 1 }}>
                          <b>{g?.name}</b> <StatusBadge value={e.status} />
                          <span className="small muted" style={{ display: 'block' }}>
                            {courses.get(g?.course_id)?.name}, {names.get(g?.teacher_id)}
                          </span>
                          <span className="small" style={{ display: 'block' }}>
                            {[schedText.get(g?.id), rooms.get(g?.room_id)?.name].filter(Boolean).join(', ')}
                          </span>
                        </span>
                      </li>
                    )
                  })}
                </ul>
              )}
            </Panel>
            <Panel title="Keyingi 7 kun darslari" flush>
              {upcoming.length === 0 ? (
                <Empty title="Yaqin kunlarda dars yo'q" />
              ) : (
                <ul className="list-plain">
                  {upcoming.map((l) => (
                    <li key={l.id} className="list-row">
                      <span className="lesson-time" style={{ width: 60 }}>
                        {fmtTime(l.start_time)}
                      </span>
                      <span style={{ flex: 1 }}>
                        <b>{groups.get(l.group_id)?.name}</b>
                        <span className="small muted" style={{ display: 'block' }}>
                          {WEEKDAYS[isoWeekday(l.lesson_date) - 1]}, {fmtDate(l.lesson_date)} ({relDay(l.lesson_date)}), {fmtTime(l.start_time)}–{fmtTime(lessonEnd(l))}, {rooms.get(l.room_id)?.name || ''}
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </div>
        )}
        {tab === 'hw' && (
          <Panel flush>
            {myHomeworks.length === 0 ? (
              <Empty title="Uy vazifasi yo'q" />
            ) : (
              <ul className="list-plain">
                {myHomeworks.map(({ h, l, sub }) => {
                  const overdue = h.deadline && h.deadline < nowIso
                  return (
                    <li key={h.id} className="list-row" style={{ alignItems: 'flex-start' }}>
                      <span style={{ flex: 1, minWidth: 0 }}>
                        <b>{h.title}</b>
                        <span className="small muted" style={{ display: 'block' }}>
                          {groups.get(l.group_id)?.name}, {fmtDate(l.lesson_date)} darsida. Muddat: {h.deadline ? `${fmtDateTime(h.deadline)} (${relDay(tsDate(h.deadline))})` : '—'}
                        </span>
                        {h.description && <span className="small" style={{ display: 'block', marginTop: 4, whiteSpace: 'pre-wrap' }}>{h.description}</span>}
                      </span>
                      <span style={{ display: 'grid', gap: 6, justifyItems: 'end' }}>
                        {sub?.score != null ? <Badge tone="ok">{sub.score} / {h.max_score} ball</Badge> : sub ? <Badge tone="info">Yuborilgan</Badge> : overdue ? <Badge tone="bad">Muddati o&apos;tgan</Badge> : <Badge tone="warn">Bajarilmagan</Badge>}
                        {sub?.score == null && (
                          <button type="button" className="btn btn-sm" onClick={() => setAnswer({ h, sub })}>
                            <Send /> {sub ? 'Tahrirlash' : 'Javob yuborish'}
                          </button>
                        )}
                      </span>
                    </li>
                  )
                })}
              </ul>
            )}
          </Panel>
        )}
        {tab === 'grades' && <GradesTab student={student} />}
        {tab === 'att' && <AttendanceTab student={student} />}
        {tab === 'pay' && <FinanceTab student={student} canPay={false} />}
        {tab === 'certs' && (
          <Panel flush>
            {myCerts.length === 0 ? (
              <Empty title="Hali sertifikat yo'q">Kursni tugatganingizda sertifikat shu yerda paydo bo&apos;ladi.</Empty>
            ) : (
              <ul className="list-plain">
                {myCerts.map((c) => (
                  <li key={c.id} className="list-row">
                    <span style={{ flex: 1 }}>
                      <b className="mono">{c.certificate_no}</b>
                      <span className="small muted" style={{ display: 'block' }}>
                        {groups.get(c.group_id)?.name}, {fmtDate(c.issued_at)}
                      </span>
                    </span>
                    <Link className="btn btn-sm" to={`/certificates/${c.id}`}>
                      <Printer /> Ko&apos;rish
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        )}
      </div>
      <EntityModal
        open={!!answer}
        onClose={() => setAnswer(null)}
        title={answer?.h.title || ''}
        intro={answer?.h.description ? <div className="form-note" style={{ whiteSpace: 'pre-wrap' }}>{answer.h.description}</div> : null}
        fields={[
          { name: 'answer_text', label: 'Javobingiz', type: 'textarea', span: true, rows: 6, required: (v) => !v.file_url },
          { name: 'file_url', label: 'Fayl yoki GitHub havolasi', type: 'url', span: true, placeholder: 'https://…', validate: (v) => (v && !/^https?:\/\//i.test(v) ? 'Havola http:// yoki https:// bilan boshlansin' : null) },
        ]}
        initial={answer?.sub ? { answer_text: answer.sub.answer_text, file_url: answer.sub.file_url } : {}}
        onSubmit={(v) => {
          const data = { answer_text: v.answer_text, file_url: v.file_url, submitted_at: new Date().toISOString() }
          if (answer.sub) update('homework_submissions', answer.sub.id, data)
          else insert('homework_submissions', { homework_id: answer.h.id, student_id: student.id, ...data })
        }}
        successText="Javob yuborildi"
        submitText="Yuborish"
      />
    </div>
  )
}
