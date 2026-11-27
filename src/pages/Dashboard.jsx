import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Wallet, UserPlus, GraduationCap, Phone, Cake, ClipboardCheck } from 'lucide-react'
import { useTable, useById, useSettings } from '../db/hooks.js'
import { useAuth } from '../context/Auth.jsx'
import { useScope, useEmployeeNames } from '../db/lookups.js'
import { Ledger, Panel, Empty, StatusBadge, Badge } from '../components/ui.jsx'
import { BarChart } from '../components/Charts.jsx'
import PaymentModal from '../forms/PaymentModal.jsx'
import StudentModal from '../forms/StudentModal.jsx'
import { lessonEnd } from '../logic/academic.js'
import { today, addDays, isoWeekday, timeToMin, nowTime, monthStart, addMonths, tsDate, tsTime, diffDays } from '../lib/dates.js'
import { fmtMoney, fmtMoneyShort, fmtDateLong, WEEKDAYS, MONTHS, MONTHS_SHORT, cap, fmtTime, fmtPhone, relDay, sum } from '../lib/format.js'

function useNow() {
  const [now, setNow] = useState(nowTime)
  useEffect(() => {
    const id = setInterval(() => setNow(nowTime()), 30000)
    return () => clearInterval(id)
  }, [])
  return now
}

function TodayBoard({ lessons, canOpenLesson }) {
  const rooms = useById('rooms')
  const groups = useById('groups')
  const names = useEmployeeNames()
  const { branchId, teacherId } = useScope()
  const roomList = useTable('rooms')
  const now = useNow()

  const items = lessons.map((l) => ({ l, end: lessonEnd(l), g: groups.get(l.group_id) }))
  const startH = Math.min(8, ...items.map((x) => Math.floor(timeToMin(x.l.start_time) / 60)))
  const endH = Math.max(20, ...items.map((x) => Math.ceil(timeToMin(x.end) / 60)))
  const hours = endH - startH
  const span = hours * 60
  const pos = (t) => ((timeToMin(t) - startH * 60) / span) * 100

  const roomIds = new Set(items.map((x) => x.l.room_id ?? 0))
  if (teacherId == null) {
    for (const r of roomList) if (r.is_active && (!branchId || r.branch_id === branchId)) roomIds.add(r.id)
  }
  const rows = Array.from(roomIds)
    .map((id) => ({ id, room: rooms.get(id) || null }))
    .sort((a, b) => {
      if (!a.room) return 1
      if (!b.room) return -1
      return a.room.branch_id - b.room.branch_id || a.room.name.localeCompare(b.room.name, 'uz', { numeric: true })
    })

  const nowPos = pos(now)
  const href = (x) => (canOpenLesson ? `/lessons/${x.l.id}` : `/groups/${x.l.group_id}`)

  if (!rows.length) return <Empty title="Bugun dars yo'q">Jadvalda bugungi kunga dars belgilanmagan.</Empty>

  return (
    <>
      <div className="board-wrap" style={{ position: 'relative' }}>
        <div className="board" style={{ '--hours': hours }}>
          <div className="board-scale">
            <span />
            <div className="ticks">
              {Array.from({ length: hours + 1 }, (_, i) => (
                <span key={i} style={{ left: `${(i / hours) * 100}%`, display: i === 0 || i === hours ? 'none' : undefined }}>
                  {String(startH + i).padStart(2, '0')}:00
                </span>
              ))}
            </div>
          </div>
          {rows.map(({ id, room }) => (
            <div className="board-row" key={id}>
              <div className="board-room">
                {room ? room.name : 'Xonasiz'}
                {room && <small>{room.capacity} o&apos;rin</small>}
              </div>
              <div className="board-track">
                {items
                  .filter((x) => (x.l.room_id ?? 0) === id)
                  .map((x) => (
                    <Link
                      key={x.l.id}
                      to={href(x)}
                      className={`board-block${x.l.status === "o'tildi" ? ' done' : x.l.status === 'bekor' ? ' cancel' : ''}`}
                      style={{ left: `${pos(x.l.start_time)}%`, width: `${Math.max(1.5, pos(x.end) - pos(x.l.start_time))}%` }}
                      title={`${x.g?.name} ${fmtTime(x.l.start_time)}–${fmtTime(x.end)}, ${names.get(x.l.teacher_id) || ''}`}
                    >
                      <b>{x.g?.name}</b>
                      <span>
                        {fmtTime(x.l.start_time)}–{fmtTime(x.end)}, {(names.get(x.l.teacher_id) || '').split(' ')[0]}
                      </span>
                    </Link>
                  ))}
              </div>
            </div>
          ))}
          {nowPos > 0 && nowPos < 100 && (
            <div style={{ position: 'absolute', top: 26, bottom: 0, left: 150, right: 0, pointerEvents: 'none' }} className="board-now-wrap">
              <div className="board-now" data-time={now} style={{ left: `${nowPos}%`, top: 0 }} />
            </div>
          )}
        </div>
        <div className="board-legend">
          <span>
            <i />
            Rejada
          </span>
          <span>
            <i className="done" />
            O&apos;tildi
          </span>
          <span>
            <i className="cancel" />
            Bekor qilingan
          </span>
        </div>
      </div>
      <div className="day-list">
        {items.length === 0 && <Empty title="Bugun dars yo'q" />}
        {items.map((x) => (
          <Link key={x.l.id} to={href(x)} className="lesson-line">
            <span className="lesson-time">{fmtTime(x.l.start_time)}</span>
            <span>
              <b>{x.g?.name}</b>
              <span className="muted small" style={{ display: 'block' }}>
                {rooms.get(x.l.room_id)?.name || 'Xonasiz'}, {names.get(x.l.teacher_id)}
              </span>
            </span>
            <StatusBadge value={x.l.status} />
          </Link>
        ))}
      </div>
    </>
  )
}

function FinanceChart({ branchId }) {
  const payments = useTable('payments')
  const expenses = useTable('expenses')
  const salaries = useTable('salaries')
  const employees = useById('employees')
  const data = useMemo(() => {
    const months = Array.from({ length: 6 }, (_, i) => monthStart(addMonths(today(), i - 5)))
    const inc = months.map((m) => sum(payments.filter((p) => (!branchId || p.branch_id === branchId) && tsDate(p.paid_at).slice(0, 7) === m.slice(0, 7)), 'amount'))
    const exp = months.map(
      (m) =>
        sum(expenses.filter((e) => (!branchId || e.branch_id === branchId) && e.expense_date.slice(0, 7) === m.slice(0, 7)), 'amount') +
        sum(salaries.filter((s) => s.period_month === m && (!branchId || employees.get(s.employee_id)?.branch_id === branchId)), 'total_amount'),
    )
    return { labels: months.map((m) => MONTHS_SHORT[Number(m.slice(5, 7)) - 1]), inc, exp, months }
  }, [payments, expenses, salaries, employees, branchId])
  return (
    <BarChart
      labels={data.labels}
      ariaLabel="Oxirgi 6 oy: tushum va xarajatlar"
      series={[
        { name: 'Tushum', color: 'var(--series-1)', values: data.inc },
        { name: 'Xarajat va ish haqi', color: 'var(--series-2)', values: data.exp },
      ]}
      tipFormat={fmtMoney}
      renderTipExtra={(i) => (
        <div className="chart-tip-row" style={{ borderTop: '1px solid var(--line-2)', marginTop: 4, paddingTop: 4 }}>
          <span>Natija</span>
          <b className={`num ${data.inc[i] - data.exp[i] < 0 ? 'bad-text' : ''}`}>{fmtMoney(data.inc[i] - data.exp[i])}</b>
        </div>
      )}
    />
  )
}

export default function Dashboard() {
  const { can, user, teacherId } = useAuth()
  const settings = useSettings()
  const { groups, groupIds, studentVisible, inBranch, branchId } = useScope()
  const lessons = useTable('lessons')
  const students = useTable('students')
  const enrollments = useTable('enrollments')
  const payments = useTable('payments')
  const leads = useTable('leads')
  const activities = useTable('lead_activities')
  const homeworks = useTable('homeworks')
  const submissions = useTable('homework_submissions')
  const groupsById = useById('groups')
  const [payFor, setPayFor] = useState(undefined)
  const [newStudent, setNewStudent] = useState(false)
  const T = today()
  const now = useNow()

  const todayLessons = useMemo(
    () => lessons.filter((l) => l.lesson_date === T && (groupIds.has(l.group_id) || (teacherId != null && l.teacher_id === teacherId))).sort((a, b) => a.start_time.localeCompare(b.start_time)),
    [lessons, groupIds, T, teacherId],
  )
  const scopeStudents = useMemo(() => students.filter(studentVisible), [students, studentVisible])
  const debtors = useMemo(() => scopeStudents.filter((s) => s.balance < 0).sort((a, b) => a.balance - b.balance), [scopeStudents])
  const monthIncome = useMemo(() => sum(payments.filter((p) => inBranch(p) && tsDate(p.paid_at).slice(0, 7) === T.slice(0, 7)), 'amount'), [payments, inBranch, T])
  const todayIncome = useMemo(() => payments.filter((p) => inBranch(p) && tsDate(p.paid_at) === T), [payments, inBranch, T])

  const dueLeads = useMemo(() => {
    const endToday = new Date(`${T}T23:59:59`).toISOString()
    const latest = new Map()
    for (const a of activities) {
      const cur = latest.get(a.lead_id)
      if (!cur || a.id > cur.id) latest.set(a.lead_id, a)
    }
    return leads
      .filter((l) => inBranch(l) && !['yozildi', 'rad etdi'].includes(l.status))
      .map((l) => ({ l, next: latest.get(l.id)?.next_contact_at || null }))
      .filter((x) => (x.next && x.next <= endToday) || (!x.next && x.l.status === 'yangi'))
      .sort((a, b) => (a.next || a.l.created_at).localeCompare(b.next || b.l.created_at))
      .slice(0, 7)
  }, [leads, activities, inBranch, T])

  const birthdays = useMemo(() => {
    const out = []
    for (const s of scopeStudents) {
      if (!s.birth_date || s.status !== 'faol') continue
      let next = `${T.slice(0, 4)}${s.birth_date.slice(4)}`
      if (s.birth_date.slice(5) === '02-29' && Number(T.slice(0, 4)) % 4 !== 0) next = `${T.slice(0, 4)}-02-28`
      if (next < T) next = `${Number(T.slice(0, 4)) + 1}${next.slice(4)}`
      const d = diffDays(T, next)
      if (d <= 7) out.push({ s, d, age: Number(next.slice(0, 4)) - Number(s.birth_date.slice(0, 4)) })
    }
    return out.sort((a, b) => a.d - b.d)
  }, [scopeStudents, T])

  // O'qituvchi uchun
  const unmarked = useMemo(
    () =>
      lessons
        .filter((l) => (groupIds.has(l.group_id) || (teacherId != null && l.teacher_id === teacherId)) && l.status === 'rejada' && (l.lesson_date < T || (l.lesson_date === T && l.start_time <= now)))
        .sort((a, b) => b.lesson_date.localeCompare(a.lesson_date))
        .slice(0, 8),
    [lessons, groupIds, T, now, teacherId],
  )
  const toCheck = useMemo(() => {
    if (teacherId == null) return []
    const lessonGroup = new Map(lessons.map((l) => [l.id, l.group_id]))
    const hw = homeworks.filter((h) => groupIds.has(lessonGroup.get(h.lesson_id)))
    return hw
      .map((h) => ({ h, n: submissions.filter((s) => s.homework_id === h.id && s.score == null).length, g: groupsById.get(lessonGroup.get(h.lesson_id)) }))
      .filter((x) => x.n > 0)
      .slice(0, 8)
  }, [teacherId, homeworks, submissions, lessons, groupIds, groupsById])

  const activeEnrollCount = useMemo(() => enrollments.filter((e) => groupIds.has(e.group_id) && (e.status === 'faol' || e.status === 'sinov')).length, [enrollments, groupIds])
  const done = todayLessons.filter((l) => l.status === "o'tildi").length

  const kpis =
    teacherId != null
      ? [
          { label: 'Guruhlarim', value: groups.filter((g) => g.status === 'faol').length, note: `${groups.filter((g) => g.status === 'yangi').length} ta yangi`, to: '/groups' },
          { label: "O'quvchilarim", value: activeEnrollCount, to: '/students' },
          { label: 'Bugungi darslarim', value: todayLessons.length, note: `${done} tasi o'tildi`, to: '/lessons' },
          { label: 'Davomat belgilanmagan', value: unmarked.length, tone: unmarked.length ? 'warn' : null, to: '/lessons?filter=unmarked' },
          { label: 'Tekshirilmagan javoblar', value: sum(toCheck, 'n'), to: '/homeworks' },
        ]
      : [
          can('students') && { label: "Faol o'quvchilar", value: scopeStudents.filter((s) => s.status === 'faol').length, note: `${activeEnrollCount} ta guruh o'rni band`, to: '/students' },
          can('groups') && { label: 'Faol guruhlar', value: groups.filter((g) => g.status === 'faol').length, note: `${groups.filter((g) => g.status === 'yangi').length} ta yangi guruh`, to: '/groups' },
          can('payments') && { label: `${cap(MONTHS[Number(T.slice(5, 7)) - 1])} tushumi`, value: fmtMoneyShort(monthIncome), note: `Bugun: ${fmtMoney(sum(todayIncome, 'amount'))}`, to: '/payments' },
          (can('payments') || can('students')) && { label: 'Qarzdorlik', value: fmtMoneyShort(-sum(debtors, 'balance')), note: `${debtors.length} ta o'quvchi`, tone: debtors.length ? 'bad' : null, to: '/students?debt=1' },
          can('leads') && { label: 'Yangi lidlar', value: leads.filter((l) => inBranch(l) && l.status === 'yangi').length, note: `${dueLeads.length} tasi bilan bog'lanish kerak`, to: '/leads' },
          can('lessons') && { label: 'Bugungi darslar', value: todayLessons.length, note: `${done} tasi o'tildi`, to: '/lessons' },
        ].filter(Boolean)

  const greeting = (() => {
    const h = Number(now.slice(0, 2))
    return h < 5 ? 'Xayrli tun' : h < 11 ? 'Xayrli tong' : h < 18 ? 'Xayrli kun' : 'Xayrli kech'
  })()

  return (
    <div className="stack">
      <div className="today-head">
        <div>
          <div className="today-date">{fmtDateLong(T, false)}</div>
          <div className="today-week">
            {WEEKDAYS[isoWeekday(T) - 1]}. {greeting}, {user.full_name.split(' ')[0]}!{teacherId == null && settings.centerName ? ` ${settings.centerName}.` : ''}
          </div>
        </div>
        <div className="page-actions">
          {can('payments') && (
            <button type="button" className="btn btn-primary" onClick={() => setPayFor(null)}>
              <Wallet /> To&apos;lov qabul qilish
            </button>
          )}
          {can('students') && teacherId == null && (
            <button type="button" className="btn" onClick={() => setNewStudent(true)}>
              <GraduationCap /> Yangi o&apos;quvchi
            </button>
          )}
          {can('leads') && (
            <Link className="btn" to="/leads?new=1">
              <UserPlus /> Yangi lid
            </Link>
          )}
        </div>
      </div>

      {kpis.length > 0 && <Ledger items={kpis} />}

      {(can('lessons') || can('groups') || can('schedule')) && (
        <Panel title="Bugungi taxta" actions={<Link to="/schedule" className="btn btn-sm btn-ghost">Haftalik jadval</Link>} flush>
          <TodayBoard lessons={todayLessons} canOpenLesson={can('lessons')} />
        </Panel>
      )}

      <div className="grid-main">
        <div className="stack">
          {can('reports') && (
            <Panel title="Tushum va xarajatlar, oxirgi 6 oy" actions={<Link to="/reports" className="btn btn-sm btn-ghost">Hisobotlar</Link>}>
              <FinanceChart branchId={branchId} />
            </Panel>
          )}
          {teacherId != null && (
            <Panel title="Davomati belgilanmagan darslar" flush>
              {unmarked.length === 0 ? (
                <Empty title="Hammasi belgilangan" icon={ClipboardCheck} />
              ) : (
                <ul className="list-plain">
                  {unmarked.map((l) => (
                    <li key={l.id}>
                      <Link to={`/lessons/${l.id}`} className="lesson-line">
                        <span className="lesson-time">{fmtTime(l.start_time)}</span>
                        <span>
                          <b>{groupsById.get(l.group_id)?.name}</b>
                          <span className="muted small" style={{ display: 'block' }}>
                            {fmtDateLong(l.lesson_date)} ({relDay(l.lesson_date)})
                          </span>
                        </span>
                        <span className="btn btn-sm">Belgilash</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          )}
          {teacherId != null && (
            <Panel title="Tekshirilishi kerak bo'lgan vazifalar" flush>
              {toCheck.length === 0 ? (
                <Empty title="Tekshirilmagan javob yo'q" />
              ) : (
                <ul className="list-plain">
                  {toCheck.map(({ h, n, g }) => (
                    <li key={h.id}>
                      <Link to={`/homeworks/${h.id}`} className="list-row" style={{ color: 'inherit' }}>
                        <span style={{ flex: 1 }}>
                          <b>{h.title}</b>
                          <span className="muted small" style={{ display: 'block' }}>
                            {g?.name}
                          </span>
                        </span>
                        <Badge tone="warn">{n} ta javob</Badge>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          )}
          {!can('reports') && can('payments') && (
            <Panel title="Bugungi to'lovlar" actions={<Link to="/payments" className="btn btn-sm btn-ghost">Barchasi</Link>} flush>
              {todayIncome.length === 0 ? (
                <Empty title="Bugun hali to'lov yo'q" />
              ) : (
                <ul className="list-plain">
                  {todayIncome
                    .slice()
                    .sort((a, b) => b.paid_at.localeCompare(a.paid_at))
                    .slice(0, 8)
                    .map((p) => (
                      <li key={p.id} className="list-row">
                        <span style={{ flex: 1 }}>{students.find((s) => s.id === p.student_id)?.full_name}</span>
                        <b className="num">{fmtMoney(p.amount)}</b>
                      </li>
                    ))}
                </ul>
              )}
            </Panel>
          )}
        </div>
        <div className="stack">
          {(can('payments') || can('students')) && teacherId == null && (
            <Panel title="Eng katta qarzdorlar" actions={<Link to="/students?debt=1" className="btn btn-sm btn-ghost">Barchasi</Link>} flush>
              {debtors.length === 0 ? (
                <Empty title="Qarzdor yo'q" />
              ) : (
                <ul className="list-plain">
                  {debtors.slice(0, 6).map((s) => (
                    <li key={s.id} className="list-row">
                      <Link to={`/students/${s.id}`} style={{ flex: 1, color: 'inherit', minWidth: 0 }}>
                        <b style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.full_name}</b>
                        <span className="small muted">{fmtPhone(s.phone)}</span>
                      </Link>
                      <b className="num bad-text">{fmtMoney(-s.balance)}</b>
                      {can('payments') && (
                        <button type="button" className="btn btn-sm" onClick={() => setPayFor(s.id)}>
                          To&apos;lov
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          )}
          {can('leads') && (
            <Panel title="Bog'lanish kerak" actions={<Link to="/leads" className="btn btn-sm btn-ghost">Lidlar</Link>} flush>
              {dueLeads.length === 0 ? (
                <Empty title="Bugungi qo'ng'iroqlar bajarilgan" icon={Phone} />
              ) : (
                <ul className="list-plain">
                  {dueLeads.map(({ l, next }) => (
                    <li key={l.id} className="list-row">
                      <Link to={`/leads?open=${l.id}`} style={{ flex: 1, color: 'inherit', minWidth: 0 }}>
                        <b>{l.full_name}</b>
                        <span className="small muted" style={{ display: 'block' }}>
                          {next ? (tsDate(next) < T ? `Muddati o'tgan: ${relDay(tsDate(next))}` : `Bugun ${tsTime(next)}`) : 'Yangi murojaat'}
                        </span>
                      </Link>
                      <a className="btn btn-sm btn-icon" href={`tel:${l.phone}`} aria-label={`${l.full_name}ga qo'ng'iroq`}>
                        <Phone />
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          )}
          {can('students') && birthdays.length > 0 && (
            <Panel title="Tug'ilgan kunlar" flush>
              <ul className="list-plain">
                {birthdays.map(({ s, d, age }) => (
                  <li key={s.id} className="list-row">
                    <Cake size={18} style={{ color: 'var(--m-crm)', flex: 'none' }} aria-hidden />
                    <Link to={`/students/${s.id}`} style={{ flex: 1, color: 'inherit' }}>
                      {s.full_name}
                    </Link>
                    <span className="small muted">
                      {d === 0 ? 'bugun' : d === 1 ? 'ertaga' : fmtDateLong(addDays(T, d), false)}, {age} yosh
                    </span>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </div>
      </div>

      <PaymentModal open={payFor !== undefined} onClose={() => setPayFor(undefined)} studentId={payFor ?? null} />
      <StudentModal open={newStudent} onClose={() => setNewStudent(false)} />
    </div>
  )
}
