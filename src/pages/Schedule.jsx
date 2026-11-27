import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useTable, useById } from '../db/hooks.js'
import { useScope, useEmployeeNames } from '../db/lookups.js'
import { PageHeader, Segmented, Empty, Panel } from '../components/ui.jsx'
import { SelectInput } from '../components/Form.jsx'
import { today, weekStart, addDays } from '../lib/dates.js'
import { WEEKDAYS, WD_SHORT, fmtTime, fmtDate } from '../lib/format.js'
import { ACTIVE_GROUP } from '../logic/academic.js'

export default function Schedule() {
  const { groups, teacherId, branchId } = useScope()
  const schedules = useTable('group_schedules')
  const roomsList = useTable('rooms')
  const rooms = useById('rooms')
  const courses = useById('courses')
  const names = useEmployeeNames()
  const [view, setView] = useState('week')
  const [room, setRoom] = useState(null)
  const [teacher, setTeacher] = useState(null)
  const T = today()
  const ws = weekStart(T)

  const active = useMemo(() => new Map(groups.filter((g) => ACTIVE_GROUP.includes(g.status)).map((g) => [g.id, g])), [groups])
  const slots = useMemo(
    () =>
      schedules
        .filter((s) => active.has(s.group_id))
        .map((s) => {
          const g = active.get(s.group_id)
          return { ...s, g, roomId: s.room_id ?? g.room_id }
        })
        .filter((s) => (!room || s.roomId === room) && (!teacher || s.g.teacher_id === teacher))
        .sort((a, b) => a.start_time.localeCompare(b.start_time)),
    [schedules, active, room, teacher],
  )

  const roomOptions = roomsList.filter((r) => !branchId || r.branch_id === branchId).map((r) => ({ value: r.id, label: r.name }))
  const teacherOptions = Array.from(new Set(Array.from(active.values()).map((g) => g.teacher_id))).map((id) => ({ value: id, label: names.get(id) }))

  const slotEl = (s) => (
    <Link key={s.id} to={`/groups/${s.g.id}`} className="slot" title={courses.get(s.g.course_id)?.name}>
      <b>
        {fmtTime(s.start_time)}–{fmtTime(s.end_time)} {s.g.name}
      </b>
      <span>{rooms.get(s.roomId)?.name || 'Xonasiz'}</span>
      {teacherId == null && <span>{names.get(s.g.teacher_id)}</span>}
      {s.g.status === 'yangi' && <span className="warn-text">{fmtDate(s.g.start_date)} dan boshlanadi</span>}
    </Link>
  )

  const roomRows = useMemo(() => {
    const ids = new Set(slots.map((s) => s.roomId ?? 0))
    return Array.from(ids)
      .map((id) => ({ id, room: rooms.get(id) }))
      .sort((a, b) => (a.room?.name || 'zzz').localeCompare(b.room?.name || 'zzz', 'uz', { numeric: true }))
  }, [slots, rooms])

  return (
    <div className="stack">
      <PageHeader
        title="Dars jadvali"
        sub={teacherId != null ? 'Sizning haftalik jadvalingiz' : "Faol va yangi guruhlarning haftalik jadvali. Guruh nomini bosib, jadvalni o'zgartirish mumkin."}
      />
      <div className="row">
        <Segmented value={view} onChange={setView} label="Ko'rinish" options={[{ value: 'week', label: 'Hafta kunlari' }, { value: 'rooms', label: "Xonalar bo'yicha" }]} />
        <span className="spacer" />
        <SelectInput value={room} onChange={setRoom} placeholder="Barcha xonalar" options={roomOptions} aria-label="Xona" style={{ width: 'auto' }} />
        {teacherId == null && <SelectInput value={teacher} onChange={setTeacher} placeholder="Barcha o'qituvchilar" options={teacherOptions} aria-label="O'qituvchi" style={{ width: 'auto' }} />}
      </div>
      {slots.length === 0 ? (
        <Panel>
          <Empty title="Jadval bo'sh">Guruh yaratishda dars kunlari va vaqtini belgilang.</Empty>
        </Panel>
      ) : view === 'week' ? (
        <div className="week">
          {WEEKDAYS.map((w, i) => {
            const date = addDays(ws, i)
            const list = slots.filter((s) => s.weekday === i + 1)
            return (
              <div key={w} className={`week-day${date === T ? ' today' : ''}`}>
                <div className="week-day-head">
                  {w}
                  <small>{fmtDate(date).slice(0, 5)}</small>
                </div>
                <div className="week-slots">
                  {list.length === 0 ? <span className="muted small" style={{ padding: 4 }}>Dars yo&apos;q</span> : list.map(slotEl)}
                </div>
              </div>
            )
          })}
        </div>
      ) : (
        <Panel flush>
          <div className="table-wrap">
            <table className="dt" style={{ minWidth: 900 }}>
              <thead>
                <tr>
                  <th>Xona</th>
                  {WD_SHORT.map((w, i) => (
                    <th key={w} style={addDays(ws, i) === T ? { color: 'var(--acc)' } : undefined}>
                      {w}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {roomRows.map(({ id, room: r }) => (
                  <tr key={id}>
                    <td className="strong" style={{ verticalAlign: 'top' }}>
                      {r?.name || 'Xonasiz'}
                      {r && <span className="muted small" style={{ display: 'block', fontWeight: 400 }}>{r.capacity} o&apos;rin</span>}
                    </td>
                    {WD_SHORT.map((w, i) => (
                      <td key={w} style={{ verticalAlign: 'top', minWidth: 120 }}>
                        <div style={{ display: 'grid', gap: 6 }}>
                          {slots
                            .filter((s) => (s.roomId ?? 0) === id && s.weekday === i + 1)
                            .map(slotEl)}
                        </div>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}
    </div>
  )
}
