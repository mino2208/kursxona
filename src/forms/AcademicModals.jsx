import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { EntityModal } from '../components/Form.jsx'
import { useTable } from '../db/hooks.js'
import { useScope, useTeachers } from '../db/lookups.js'
import { insert, update, rows, DbError } from '../db/store.js'
import { generateLessons } from '../logic/academic.js'
import { enumOptions } from '../db/schema.js'
import { today, addDays, monthStart, monthEnd, atTime, minDate, maxDate, isoWeekday } from '../lib/dates.js'
import { fmtDate, fmtTime, WD_SHORT } from '../lib/format.js'

/** Dars qo'shish / tahrirlash */
export function LessonModal({ open, onClose, lesson = null, groupId = null }) {
  const { groups } = useScope()
  const rooms = useTable('rooms')
  const teachers = useTeachers({ includeInactive: true })
  const navigate = useNavigate()
  const isNew = !lesson
  const gid = lesson?.group_id || groupId
  const group = groups.find((g) => g.id === gid)

  const fields = [
    gid ? null : { name: 'group_id', label: 'Guruh', type: 'select', required: true, span: true, options: groups.filter((g) => g.status !== 'bekor').map((g) => ({ value: g.id, label: g.name })), onChange: (v, values, set) => { const g = groups.find((x) => x.id === v); if (g) { set('teacher_id', g.teacher_id); set('room_id', g.room_id) } } },
    { name: 'lesson_date', label: 'Sana', type: 'date', required: true },
    { name: 'start_time', label: 'Vaqt', type: 'time', required: true },
    { name: 'teacher_id', label: "O'qituvchi", type: 'combo', required: true, options: teachers, hint: "O'rinbosar o'qituvchi bo'lsa, shu yerda o'zgartiring" },
    { name: 'room_id', label: 'Xona', type: 'select', options: (v) => { const g = groups.find((x) => x.id === (v.group_id || gid)); return rooms.filter((r) => !g || r.branch_id === g.branch_id).map((r) => ({ value: r.id, label: r.name })) } },
    { name: 'topic', label: 'Mavzu', span: true, maxLength: 200 },
    { name: 'status', label: 'Holati', type: 'select', required: true, placeholder: false, options: enumOptions('lessons.status') },
  ].filter(Boolean)

  const initial = lesson ? { ...lesson } : { group_id: groupId, lesson_date: today(), start_time: '', teacher_id: group?.teacher_id ?? null, room_id: group?.room_id ?? null, status: 'rejada' }

  const submit = (v) => {
    const g = gid || v.group_id
    const clash = rows('lessons').find((l) => l.id !== lesson?.id && l.group_id === g && l.lesson_date === v.lesson_date && l.start_time === v.start_time)
    if (clash) throw new DbError('Bu guruhda shu sana va vaqtda dars allaqachon bor', { field: 'start_time' })
    const data = { group_id: g, lesson_date: v.lesson_date, start_time: v.start_time, teacher_id: v.teacher_id, room_id: v.room_id, topic: v.topic, status: v.status }
    if (isNew) {
      const l = insert('lessons', data)
      navigate(`/lessons/${l.id}`)
    } else update('lessons', lesson.id, data)
  }

  return <EntityModal open={open} onClose={onClose} title={isNew ? "Dars qo'shish" : 'Darsni tahrirlash'} fields={fields} initial={initial} onSubmit={submit} successText={isNew ? "Dars qo'shildi" : 'Dars saqlandi'} />
}

/** Jadval bo'yicha darslarni oraliq uchun yaratish */
export function GenerateLessonsModal({ open, onClose, group }) {
  const t = today()
  const fields = [
    { name: 'from', label: 'Qaysi sanadan', type: 'date', required: true },
    { name: 'to', label: 'Qaysi sanagacha', type: 'date', required: true, validate: (v, all) => (v < all.from ? 'Boshlanishdan oldin bo‘lmasin' : null) },
  ]
  return (
    <EntityModal
      open={open}
      onClose={onClose}
      title="Darslarni yaratish"
      fields={fields}
      initial={{ from: maxDate(group?.start_date, monthStart(t)), to: minDate(group?.end_date || monthEnd(t), monthEnd(t)) }}
      intro={<div className="form-note">Guruh jadvali bo&apos;yicha tanlangan oraliqdagi yetishmayotgan darslar qo&apos;shiladi. Mavjud darslar takrorlanmaydi.</div>}
      onSubmit={(v) => {
        const n = generateLessons(group.id, v.from, v.to, { silent: false })
        if (!n) throw new DbError("Yangi dars qo'shilmadi: oraliqda jadval bo'yicha barcha darslar allaqachon bor yoki guruh jadvali bo'sh")
      }}
      successText="Darslar yaratildi"
      submitText="Yaratish"
    />
  )
}

/** Uy vazifasi berish / tahrirlash */
export function HomeworkModal({ open, onClose, homework = null, lessonId = null, groupId = null }) {
  const { groups } = useScope()
  const lessons = useTable('lessons')
  const isNew = !homework
  const presetLesson = homework?.lesson_id || lessonId

  const lessonOptions = (gid) =>
    lessons
      .filter((l) => l.group_id === gid && l.status !== 'bekor')
      .sort((a, b) => (b.lesson_date + b.start_time).localeCompare(a.lesson_date + a.start_time))
      .slice(0, 60)
      .map((l) => ({ value: l.id, label: `${fmtDate(l.lesson_date)} ${WD_SHORT[isoWeekday(l.lesson_date) - 1]} ${fmtTime(l.start_time)}${l.topic ? ' — ' + l.topic : ''}` }))

  const fields = [
    presetLesson ? null : { name: 'group_id', label: 'Guruh', type: 'select', required: true, options: groups.filter((g) => g.status === 'faol' || g.status === 'yangi').map((g) => ({ value: g.id, label: g.name })), onChange: (v, values, set) => set('lesson_id', null) },
    presetLesson ? null : { name: 'lesson_id', label: 'Qaysi darsda berildi', type: 'select', required: true, options: (v) => lessonOptions(v.group_id) },
    { name: 'title', label: 'Sarlavha', required: true, span: true, maxLength: 200 },
    { name: 'description', label: 'Topshiriq matni', type: 'textarea', span: true, rows: 4 },
    { name: 'deadline', label: 'Muddat', type: 'datetime' },
    { name: 'max_score', label: 'Maksimal ball', type: 'number', required: true, min: 1, max: 1000 },
  ].filter(Boolean)

  const initial = homework ? { ...homework } : { group_id: groupId, lesson_id: lessonId, max_score: 10, deadline: atTime(addDays(today(), 3), '23:59') }

  const submit = (v) => {
    const data = { lesson_id: presetLesson || v.lesson_id, title: v.title, description: v.description, deadline: v.deadline, max_score: v.max_score }
    if (isNew) insert('homeworks', data)
    else update('homeworks', homework.id, data)
  }
  return <EntityModal open={open} onClose={onClose} title={isNew ? 'Uy vazifasi berish' : 'Uy vazifasini tahrirlash'} fields={fields} initial={initial} onSubmit={submit} successText={isNew ? 'Uy vazifasi berildi' : 'Saqlandi'} />
}

/** Imtihon yaratish / tahrirlash */
export function ExamModal({ open, onClose, exam = null, groupId = null }) {
  const { groups } = useScope()
  const navigate = useNavigate()
  const isNew = !exam
  const options = useMemo(() => groups.filter((g) => g.status !== 'bekor').map((g) => ({ value: g.id, label: g.name })), [groups])
  const fields = [
    exam || groupId ? null : { name: 'group_id', label: 'Guruh', type: 'select', required: true, options, span: true },
    { name: 'title', label: 'Nomi', required: true, span: true, maxLength: 150, placeholder: 'Masalan: Dekabr oyi imtihoni' },
    { name: 'exam_type', label: 'Turi', type: 'select', required: true, placeholder: false, options: enumOptions('exams.exam_type') },
    { name: 'exam_date', label: 'Sana', type: 'date', required: true },
    { name: 'max_score', label: 'Maksimal ball', type: 'number', required: true, min: 1, max: 1000 },
    { name: 'pass_score', label: "O'tish bali", type: 'number', min: 0, validate: (v, all) => (v !== '' && v != null && Number(v) > Number(all.max_score) ? "Maksimal balldan oshmasin" : null) },
  ].filter(Boolean)
  const initial = exam ? { ...exam } : { group_id: groupId, exam_type: 'oylik', exam_date: today(), max_score: 100, pass_score: 60 }
  const submit = (v) => {
    const data = { group_id: exam?.group_id || groupId || v.group_id, title: v.title, exam_type: v.exam_type, exam_date: v.exam_date, max_score: v.max_score, pass_score: v.pass_score }
    if (isNew) {
      const e = insert('exams', data)
      navigate(`/exams/${e.id}`)
    } else {
      const results = rows('exam_results').filter((r) => r.exam_id === exam.id)
      const over = results.find((r) => r.score > v.max_score)
      if (over) throw new DbError(`Kiritilgan natijalardan biri (${over.score}) yangi maksimal balldan katta`, { field: 'max_score' })
      update('exams', exam.id, data)
    }
  }
  return <EntityModal open={open} onClose={onClose} title={isNew ? 'Yangi imtihon' : 'Imtihonni tahrirlash'} fields={fields} initial={initial} onSubmit={submit} successText={isNew ? 'Imtihon yaratildi' : 'Saqlandi'} />
}
