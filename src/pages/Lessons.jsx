import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { useTable, useById } from '../db/hooks.js'
import { useScope, useEmployeeNames } from '../db/lookups.js'
import { PageHeader, Panel, StatusBadge, Segmented, Badge, Empty } from '../components/ui.jsx'
import DataTable from '../components/DataTable.jsx'
import { SelectInput, DateInput } from '../components/Form.jsx'
import { LessonModal } from '../forms/AcademicModals.jsx'
import { lessonEnd } from '../logic/academic.js'
import { today, addDays, weekStart, monthStart, monthEnd, isoWeekday, nowTime } from '../lib/dates.js'
import { fmtDate, fmtTime, WD_SHORT } from '../lib/format.js'

export default function Lessons() {
  const { groups, groupIds, teacherId } = useScope()
  const lessons = useTable('lessons')
  const attendance = useTable('attendance')
  const groupsById = useById('groups')
  const rooms = useById('rooms')
  const names = useEmployeeNames()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const preset = params.get('filter') || 'today'
  const [group, setGroup] = useState(null)
  const [teacher, setTeacher] = useState(null)
  const [from, setFrom] = useState(today())
  const [to, setTo] = useState(addDays(today(), 7))
  const [add, setAdd] = useState(false)
  const T = today()
  const now = nowTime()

  const setPreset = (v) => setParams(v === 'today' ? {} : { filter: v }, { replace: true })

  const range = useMemo(() => {
    switch (preset) {
      case 'tomorrow':
        return [addDays(T, 1), addDays(T, 1)]
      case 'week':
        return [weekStart(T), addDays(weekStart(T), 6)]
      case 'month':
        return [monthStart(T), monthEnd(T)]
      case 'custom':
        return [from, to]
      case 'unmarked':
        return ['0000-01-01', T]
      default:
        return [T, T]
    }
  }, [preset, T, from, to])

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

  const list = useMemo(
    () =>
      lessons.filter((l) => {
        if (!(groupIds.has(l.group_id) || (teacherId != null && l.teacher_id === teacherId))) return false
        if (l.lesson_date < range[0] || l.lesson_date > range[1]) return false
        if (preset === 'unmarked' && !(l.status === 'rejada' && (l.lesson_date < T || l.start_time <= now))) return false
        if (group && l.group_id !== group) return false
        if (teacher && l.teacher_id !== teacher) return false
        return true
      }),
    [lessons, groupIds, teacherId, range, preset, group, teacher, T, now],
  )

  const columns = [
    { key: 'date', label: 'Sana', primary: true, sortable: true, value: (l) => l.lesson_date + l.start_time, render: (l) => (<span><b>{fmtDate(l.lesson_date)}</b> <span className="muted">{WD_SHORT[isoWeekday(l.lesson_date) - 1]}</span>{l.lesson_date === T && <> <Badge tone="info">bugun</Badge></>}</span>), csv: (l) => l.lesson_date },
    { key: 'time', label: 'Vaqt', sortable: true, value: (l) => l.start_time, render: (l) => `${fmtTime(l.start_time)}–${fmtTime(lessonEnd(l))}` },
    { key: 'group', label: 'Guruh', sortable: true, value: (l) => groupsById.get(l.group_id)?.name, render: (l) => <b>{groupsById.get(l.group_id)?.name}</b> },
    { key: 'teacher', label: "O'qituvchi", value: (l) => names.get(l.teacher_id), render: (l) => names.get(l.teacher_id), hideSm: teacherId != null },
    { key: 'room', label: 'Xona', value: (l) => rooms.get(l.room_id)?.name, render: (l) => rooms.get(l.room_id)?.name || '—', hideSm: true },
    { key: 'topic', label: 'Mavzu', render: (l) => l.topic || <span className="muted">—</span>, hideSm: true },
    { key: 'att', label: 'Davomat', align: 'right', value: (l) => attCount.get(l.id)?.t || 0, render: (l) => { const c = attCount.get(l.id); return c ? `${c.p}/${c.t}` : '—' } },
    { key: 'status', label: 'Holat', sortable: true, render: (l) => <StatusBadge value={l.status} /> },
  ]

  const teacherOptions = useMemo(() => Array.from(new Set(groups.map((g) => g.teacher_id))).map((id) => ({ value: id, label: names.get(id) })), [groups, names])

  return (
    <div className="stack">
      <PageHeader
        title="Darslar va davomat"
        sub="Darsni oching va davomatni belgilang. Darslar guruh jadvali bo'yicha 4 hafta oldinga avtomatik yaratiladi."
        actions={
          teacherId == null && (
            <button type="button" className="btn btn-primary" onClick={() => setAdd(true)}>
              <Plus /> Dars qo&apos;shish
            </button>
          )
        }
      />
      <Panel flush>
        <DataTable
          rows={list}
          columns={columns}
          search={(l) => `${groupsById.get(l.group_id)?.name} ${l.topic || ''} ${names.get(l.teacher_id)}`}
          searchPlaceholder="Guruh, mavzu yoki o'qituvchi…"
          initialSort={{ key: 'date', dir: preset === 'unmarked' ? -1 : 1 }}
          onRowClick={(l) => navigate(`/lessons/${l.id}`)}
          exportName="darslar"
          toolbar={
            <>
              <Segmented
                value={preset}
                onChange={setPreset}
                label="Davr"
                options={[
                  { value: 'today', label: 'Bugun' },
                  { value: 'tomorrow', label: 'Ertaga' },
                  { value: 'week', label: 'Shu hafta' },
                  { value: 'month', label: 'Shu oy' },
                  { value: 'unmarked', label: 'Belgilanmagan' },
                  { value: 'custom', label: 'Oraliq' },
                ]}
              />
              {preset === 'custom' && (
                <>
                  <DateInput value={from} onChange={(v) => v && setFrom(v)} aria-label="Boshlanish" style={{ width: 160 }} />
                  <DateInput value={to} onChange={(v) => v && setTo(v)} aria-label="Tugash" style={{ width: 160 }} />
                </>
              )}
              <SelectInput value={group} onChange={setGroup} placeholder="Barcha guruhlar" options={groups.map((g) => ({ value: g.id, label: g.name }))} aria-label="Guruh" />
              {teacherId == null && <SelectInput value={teacher} onChange={setTeacher} placeholder="Barcha o'qituvchilar" options={teacherOptions} aria-label="O'qituvchi" />}
            </>
          }
          empty={<Empty title={preset === 'unmarked' ? 'Davomati belgilanmagan dars yo‘q' : 'Bu davrda dars yo‘q'} />}
        />
      </Panel>
      <LessonModal open={add} onClose={() => setAdd(false)} />
    </div>
  )
}
