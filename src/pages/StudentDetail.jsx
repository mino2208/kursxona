import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Pencil, Trash2, Wallet, UserPlus, Phone, Plus, Printer, KeyRound, Send, Unlink } from 'lucide-react'
import { useTable, useById, useRecord } from '../db/hooks.js'
import { useAuth } from '../context/Auth.jsx'
import { useScope } from '../db/lookups.js'
import { PageHeader, Panel, Tabs, StatusBadge, Ledger, Empty, KV, Avatar, Badge } from '../components/ui.jsx'
import DataTable, { stop } from '../components/DataTable.jsx'
import { EntityModal } from '../components/Form.jsx'
import StudentModal from '../forms/StudentModal.jsx'
import PaymentModal from '../forms/PaymentModal.jsx'
import { EnrollModal, EnrollmentEditModal } from '../forms/EnrollModal.jsx'
import { CertificateModal } from './Certificates.jsx'
import { NotifyModal } from './Notifications.jsx'
import { useToast, useConfirm } from '../context/UI.jsx'
import { remove, removeWhere, insert, update, transaction, blockersOf, DbError } from '../db/store.js'
import { createUser, setPassword } from '../logic/auth.js'
import { paidByInvoice, deletePayment } from '../logic/finance.js'
import { attendanceStats } from '../logic/academic.js'
import { age, tsDate } from '../lib/dates.js'
import { fmtMoney, fmtDate, fmtMonth, fmtPhone, fmtDateTime, sum, pct } from '../lib/format.js'
import { enumLabel } from '../db/schema.js'

function ParentsPanel({ student, canEdit }) {
  const links = useTable('student_parents')
  const parentsList = useTable('parents')
  const parents = useById('parents')
  const [add, setAdd] = useState(false)
  const [edit, setEdit] = useState(null)
  const toast = useToast()
  const confirm = useConfirm()
  const mine = links.filter((l) => l.student_id === student.id).map((l) => ({ ...l, p: parents.get(l.parent_id) })).filter((x) => x.p)

  const unlink = async (l) => {
    const ok = await confirm({ title: "Bog'lanishni olib tashlash", message: `${l.p.full_name} bu o'quvchidan ajratiladi (ota-ona yozuvi o'chmaydi).`, confirmText: 'Ajratish', danger: true })
    if (!ok) return
    removeWhere('student_parents', (x) => x.student_id === student.id && x.parent_id === l.parent_id)
    toast.success('Ajratildi')
  }

  const linked = new Set(mine.map((m) => m.parent_id))
  const addFields = [
    { name: 'mode', label: 'Ota-ona', type: 'select', placeholder: false, span: true, options: [{ value: 'new', label: 'Yangi ota-ona qo‘shish' }, { value: 'existing', label: 'Ro‘yxatdagi ota-onani bog‘lash (masalan, aka-uka uchun)' }] },
    { name: 'parent_id', label: 'Ota-ona', type: 'combo', span: true, required: (v) => v.mode === 'existing', show: (v) => v.mode === 'existing', options: parentsList.filter((p) => !linked.has(p.id)).map((p) => ({ value: p.id, label: p.full_name, sub: fmtPhone(p.phone) })) },
    { name: 'full_name', label: 'F.I.Sh.', required: (v) => v.mode === 'new', show: (v) => v.mode === 'new', span: true, maxLength: 150 },
    { name: 'phone', label: 'Telefon', type: 'phone', required: (v) => v.mode === 'new', show: (v) => v.mode === 'new' },
    { name: 'telegram_id', label: 'Telegram chat ID', type: 'number', show: (v) => v.mode === 'new', hint: 'Xabarnomalar uchun (ixtiyoriy)' },
    { name: 'relation', label: 'Kimi', type: 'select', options: ['ota', 'ona', 'aka', 'opa', 'buvi', 'bobo', 'vasiy'].map((x) => ({ value: x, label: x })) },
  ]

  return (
    <Panel
      title="Ota-onalar"
      actions={
        canEdit && (
          <button type="button" className="btn btn-sm" onClick={() => setAdd(true)}>
            <Plus /> Qo&apos;shish
          </button>
        )
      }
      flush
    >
      {mine.length === 0 ? (
        <Empty title="Ota-ona kiritilmagan" />
      ) : (
        <ul className="list-plain">
          {mine.map((l) => (
            <li key={l.parent_id} className="list-row">
              <span style={{ flex: 1, minWidth: 0 }}>
                <b>{l.p.full_name}</b> {l.relation && <span className="muted">({l.relation})</span>}
                <span className="small muted" style={{ display: 'block' }}>
                  {fmtPhone(l.p.phone)}
                  {l.p.telegram_id ? ', Telegram ulangan' : ''}
                </span>
              </span>
              <a className="btn btn-sm btn-icon" href={`tel:${l.p.phone}`} aria-label="Qo'ng'iroq">
                <Phone />
              </a>
              {canEdit && (
                <>
                  <button type="button" className="btn btn-sm btn-icon btn-ghost" aria-label="Tahrirlash" onClick={() => setEdit(l)}>
                    <Pencil />
                  </button>
                  <button type="button" className="btn btn-sm btn-icon btn-ghost" aria-label="Ajratish" onClick={() => unlink(l)}>
                    <Unlink />
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      <EntityModal
        open={add}
        onClose={() => setAdd(false)}
        title="Ota-ona qo'shish"
        fields={addFields}
        initial={{ mode: 'new', relation: 'ona' }}
        onSubmit={(v) =>
          transaction(() => {
            const pid = v.mode === 'existing' ? v.parent_id : insert('parents', { full_name: v.full_name, phone: v.phone, telegram_id: v.telegram_id }).id
            insert('student_parents', { student_id: student.id, parent_id: pid, relation: v.relation })
          })
        }
        successText="Ota-ona bog'landi"
      />
      <EntityModal
        open={!!edit}
        onClose={() => setEdit(null)}
        title="Ota-onani tahrirlash"
        fields={[
          { name: 'full_name', label: 'F.I.Sh.', required: true, span: true, maxLength: 150 },
          { name: 'phone', label: 'Telefon', type: 'phone', required: true },
          { name: 'telegram_id', label: 'Telegram chat ID', type: 'number' },
          { name: 'relation', label: 'Kimi', type: 'select', options: ['ota', 'ona', 'aka', 'opa', 'buvi', 'bobo', 'vasiy'].map((x) => ({ value: x, label: x })) },
        ]}
        initial={edit ? { ...edit.p, relation: edit.relation } : {}}
        onSubmit={(v) =>
          transaction(() => {
            update('parents', edit.parent_id, { full_name: v.full_name, phone: v.phone, telegram_id: v.telegram_id })
            removeWhere('student_parents', (x) => x.student_id === student.id && x.parent_id === edit.parent_id, { silent: true })
            insert('student_parents', { student_id: student.id, parent_id: edit.parent_id, relation: v.relation }, { silent: true })
          })
        }
        successText="Saqlandi"
      />
    </Panel>
  )
}

function CabinetPanel({ student }) {
  const user = useRecord('users', student.user_id)
  const roles = useTable('roles')
  const [open, setOpen] = useState(false)
  const [reset, setReset] = useState(false)
  const studentRole = roles.find((r) => (r.permissions || []).includes('cabinet')) || null
  return (
    <Panel title="Shaxsiy kabinet">
      {user ? (
        <div className="stack" style={{ gap: 10 }}>
          <p>
            Login: <b>{fmtPhone(user.phone)}</b> {user.is_active ? <Badge tone="ok">Faol</Badge> : <Badge tone="bad">Bloklangan</Badge>}
          </p>
          <p className="small muted">Oxirgi kirish: {fmtDateTime(user.last_login_at)}</p>
          <button type="button" className="btn btn-sm" style={{ justifySelf: 'start' }} onClick={() => setReset(true)}>
            <KeyRound /> Yangi parol
          </button>
        </div>
      ) : (
        <div className="stack" style={{ gap: 10 }}>
          <p className="muted">O&apos;quvchi kabinet orqali jadval, uy vazifalari, baholar va to&apos;lovlarini ko&apos;radi.</p>
          <button type="button" className="btn btn-sm" style={{ justifySelf: 'start' }} onClick={() => setOpen(true)} disabled={!studentRole}>
            <KeyRound /> Kabinet ochish
          </button>
          {!studentRole && <p className="small warn-text">«cabinet» ruxsatli rol yo&apos;q — Rollar bo&apos;limida yarating.</p>}
        </div>
      )}
      <EntityModal
        open={open}
        onClose={() => setOpen(false)}
        title="Kabinet ochish"
        fields={[
          { name: 'phone', label: 'Telefon (login)', type: 'phone', required: true },
          { name: 'password', label: 'Parol', type: 'password', required: true, hint: 'Kamida 6 ta belgi. O‘quvchiga ayting.' },
        ]}
        initial={{ phone: student.phone, password: '' }}
        onSubmit={(v) =>
          transaction(() => {
            const u = createUser({ full_name: student.full_name, phone: v.phone, password: v.password, role_id: studentRole.id, branch_id: student.branch_id })
            update('students', student.id, { user_id: u.id })
          })
        }
        successText="Kabinet ochildi"
      />
      <EntityModal open={reset} onClose={() => setReset(false)} title="Yangi parol" fields={[{ name: 'password', label: 'Yangi parol', type: 'password', required: true, span: true }]} initial={{}} onSubmit={(v) => setPassword(user.id, v.password)} successText="Parol o'zgartirildi" />
    </Panel>
  )
}

function GroupsTab({ student, canEdit }) {
  const enrollments = useTable('enrollments')
  const groups = useById('groups')
  const courses = useById('courses')
  const [add, setAdd] = useState(false)
  const [edit, setEdit] = useState(null)
  const navigate = useNavigate()
  const list = enrollments.filter((e) => e.student_id === student.id).map((e) => ({ ...e, g: groups.get(e.group_id) }))
  const columns = [
    { key: 'group', label: 'Guruh', primary: true, render: (e) => (<span><b>{e.g?.name}</b><span className="muted small" style={{ display: 'block' }}>{courses.get(e.g?.course_id)?.name}</span></span>) },
    { key: 'joined_at', label: "Qo'shilgan", sortable: true, render: (e) => fmtDate(e.joined_at) },
    { key: 'left_at', label: 'Chiqqan', render: (e) => (e.left_at ? fmtDate(e.left_at) : '—') },
    { key: 'discount_percent', label: 'Chegirma', align: 'right', render: (e) => (e.discount_percent ? `${e.discount_percent}%` : '—') },
    { key: 'status', label: 'Holat', render: (e) => (<span><StatusBadge value={e.status} />{e.leave_reason && <span className="small muted" style={{ display: 'block' }}>{e.leave_reason}</span>}</span>) },
    ...(canEdit ? [{ key: 'actions', label: '', render: (e) => <button type="button" className="btn btn-sm" onClick={stop(() => setEdit(e))}>Holat</button> }] : []),
  ]
  return (
    <Panel flush>
      <DataTable rows={list} columns={columns} onRowClick={(e) => navigate(`/groups/${e.group_id}`)} initialSort={{ key: 'joined_at', dir: -1 }} toolbar={canEdit && <><span className="spacer" /><button type="button" className="btn btn-sm btn-primary" onClick={() => setAdd(true)}><UserPlus /> Guruhga yozish</button></>} empty={<Empty title="Hech qaysi guruhga yozilmagan" />} />
      <EnrollModal open={add} onClose={() => setAdd(false)} studentId={student.id} />
      <EnrollmentEditModal open={!!edit} onClose={() => setEdit(null)} enrollment={edit} />
    </Panel>
  )
}

export function FinanceTab({ student, canPay }) {
  const invoices = useTable('invoices')
  const payments = useTable('payments')
  const enrollments = useById('enrollments')
  const groups = useById('groups')
  const users = useById('users')
  const [pay, setPay] = useState(undefined)
  const toast = useToast()
  const confirm = useConfirm()
  const paid = useMemo(() => paidByInvoice(invoices, payments, enrollments), [invoices, payments, enrollments])
  const myInv = invoices.filter((i) => enrollments.get(i.enrollment_id)?.student_id === student.id).map((i) => ({ ...i, g: groups.get(enrollments.get(i.enrollment_id)?.group_id), paid: paid.get(i.id) || 0 }))
  const myPay = payments.filter((p) => p.student_id === student.id)
  const invById = new Map(myInv.map((i) => [i.id, i]))
  const total = sum(myInv, 'total_amount')
  const paidTotal = sum(myPay, 'amount')

  const delPay = async (p) => {
    const ok = await confirm({ title: "To'lovni o'chirish", message: `${fmtMoney(p.amount)} to'lov o'chiriladi va balans qayta hisoblanadi. Faqat xato kiritilgan to'lovni o'chiring.`, confirmText: "O'chirish", danger: true })
    if (!ok) return
    try {
      deletePayment(p.id)
      toast.success("To'lov o'chirildi")
    } catch (e) {
      toast.error(e.message)
    }
  }

  const invCols = [
    { key: 'period_month', label: 'Oy', sortable: true, primary: true, render: (i) => <b>{fmtMonth(i.period_month)}</b> },
    { key: 'group', label: 'Guruh', render: (i) => i.g?.name || '—' },
    { key: 'total_amount', label: 'Summa', align: 'right', render: (i) => (<span>{fmtMoney(i.total_amount)}{i.discount_amount > 0 && <span className="small muted" style={{ display: 'block' }}>chegirma {fmtMoney(i.discount_amount)}</span>}</span>) },
    { key: 'paid', label: "To'langan", align: 'right', render: (i) => fmtMoney(i.paid) },
    { key: 'rest', label: 'Qoldiq', align: 'right', render: (i) => { const r = i.total_amount - i.paid; return <span className={r > 0 ? 'bad-text strong' : ''}>{fmtMoney(r)}</span> } },
    { key: 'status', label: 'Holat', render: (i) => <StatusBadge value={i.status} /> },
    ...(canPay ? [{ key: 'actions', label: '', render: (i) => (i.total_amount - i.paid > 0 ? <button type="button" className="btn btn-sm" onClick={stop(() => setPay(i.id))}>To&apos;lash</button> : null) }] : []),
  ]
  const payCols = [
    { key: 'paid_at', label: 'Sana', sortable: true, primary: true, render: (p) => fmtDateTime(p.paid_at) },
    { key: 'amount', label: 'Summa', align: 'right', render: (p) => <b>{fmtMoney(p.amount)}</b> },
    { key: 'method', label: 'Usul', render: (p) => enumLabel('payments.method', p.method) },
    { key: 'invoice', label: 'Hisob', render: (p) => { const i = invById.get(p.invoice_id); return i ? `${fmtMonth(i.period_month)}, ${i.g?.name || ''}` : <Badge>Avans</Badge> } },
    { key: 'received_by', label: 'Qabul qildi', render: (p) => users.get(p.received_by)?.full_name || '—', hideSm: true },
    { key: 'actions', label: '', render: (p) => (<><Link className="btn btn-sm btn-ghost btn-icon" to={`/payments/${p.id}`} aria-label="Chek" onClick={(e) => e.stopPropagation()}><Printer /></Link>{canPay && <button type="button" className="btn btn-sm btn-ghost btn-icon" aria-label="O'chirish" onClick={stop(() => delPay(p))}><Trash2 /></button>}</>) },
  ]
  return (
    <div className="stack">
      <Ledger
        items={[
          { label: 'Balans', value: fmtMoney(student.balance), tone: student.balance < 0 ? 'bad' : student.balance > 0 ? 'ok' : null, note: student.balance < 0 ? 'Qarz' : student.balance > 0 ? 'Avans' : "Hisob-kitob to'liq" },
          { label: 'Jami hisoblangan', value: fmtMoney(total) },
          { label: "Jami to'langan", value: fmtMoney(paidTotal) },
        ]}
      />
      <Panel title="Oylik hisoblar" flush actions={canPay && <button type="button" className="btn btn-sm btn-primary" onClick={() => setPay(null)}><Wallet /> To&apos;lov qabul qilish</button>}>
        <DataTable rows={myInv} columns={invCols} initialSort={{ key: 'period_month', dir: -1 }} pageSize={12} empty={<Empty title="Hisob yo'q">Hisoblar «Oylik hisoblar» bo&apos;limida har oy yaratiladi.</Empty>} />
      </Panel>
      <Panel title="To'lovlar tarixi" flush>
        <DataTable rows={myPay} columns={payCols} initialSort={{ key: 'paid_at', dir: -1 }} pageSize={12} empty={<Empty title="To'lov yo'q" />} />
      </Panel>
      <PaymentModal open={pay !== undefined} onClose={() => setPay(undefined)} studentId={student.id} invoiceId={pay} />
    </div>
  )
}

export function AttendanceTab({ student }) {
  const attendance = useTable('attendance')
  const lessons = useById('lessons')
  const groups = useById('groups')
  const mine = attendance.filter((a) => a.student_id === student.id).map((a) => ({ ...a, l: lessons.get(a.lesson_id) })).filter((a) => a.l)
  const byGroup = new Map()
  for (const a of mine) {
    if (!byGroup.has(a.l.group_id)) byGroup.set(a.l.group_id, [])
    byGroup.get(a.l.group_id).push(a)
  }
  const total = attendanceStats(mine)
  const columns = [
    { key: 'date', label: 'Sana', sortable: true, primary: true, value: (a) => a.l.lesson_date, render: (a) => fmtDate(a.l.lesson_date) },
    { key: 'group', label: 'Guruh', render: (a) => groups.get(a.l.group_id)?.name },
    { key: 'topic', label: 'Mavzu', render: (a) => a.l.topic || '—', hideSm: true },
    { key: 'status', label: 'Holat', render: (a) => (<span><StatusBadge value={a.status} />{a.note && <span className="small muted"> {a.note}</span>}</span>) },
  ]
  return (
    <div className="stack">
      <Ledger
        items={[
          { label: 'Umumiy davomat', value: total.percent == null ? '—' : `${total.percent}%`, tone: total.percent != null && total.percent < 75 ? 'warn' : null },
          { label: 'Kelmagan', value: total.kelmadi, note: `${total.sababli} ta sababli` },
          { label: 'Kechikkan', value: total.kechikdi },
          ...Array.from(byGroup.entries()).map(([gid, list]) => ({ label: groups.get(gid)?.name, value: `${attendanceStats(list).percent}%`, note: `${list.length} ta dars` })),
        ]}
      />
      <Panel flush>
        <DataTable rows={mine} columns={columns} initialSort={{ key: 'date', dir: -1 }} pageSize={20} empty={<Empty title="Davomat yozuvi yo'q" />} />
      </Panel>
    </div>
  )
}

export function GradesTab({ student }) {
  const results = useTable('exam_results')
  const exams = useById('exams')
  const groups = useById('groups')
  const submissions = useTable('homework_submissions')
  const homeworks = useById('homeworks')
  const lessons = useById('lessons')
  const myRes = results.filter((r) => r.student_id === student.id).map((r) => ({ ...r, e: exams.get(r.exam_id) })).filter((r) => r.e)
  const mySubs = submissions.filter((s) => s.student_id === student.id).map((s) => ({ ...s, h: homeworks.get(s.homework_id) })).filter((s) => s.h)
  const examCols = [
    { key: 'title', label: 'Imtihon', primary: true, render: (r) => (<span><b>{r.e.title}</b><span className="muted small" style={{ display: 'block' }}>{groups.get(r.e.group_id)?.name}</span></span>) },
    { key: 'date', label: 'Sana', sortable: true, value: (r) => r.e.exam_date, render: (r) => fmtDate(r.e.exam_date) },
    { key: 'score', label: 'Ball', align: 'right', render: (r) => `${r.score} / ${r.e.max_score}` },
    { key: 'pct', label: 'Foiz', align: 'right', render: (r) => `${pct(r.score, r.e.max_score)}%` },
    { key: 'res', label: 'Natija', render: (r) => (r.e.pass_score == null ? '—' : r.score >= r.e.pass_score ? <Badge tone="ok">O&apos;tdi</Badge> : <Badge tone="bad">O&apos;tmadi</Badge>) },
  ]
  const hwCols = [
    { key: 'title', label: 'Vazifa', primary: true, render: (s) => (<span><b>{s.h.title}</b><span className="muted small" style={{ display: 'block' }}>{groups.get(lessons.get(s.h.lesson_id)?.group_id)?.name}</span></span>) },
    { key: 'submitted_at', label: 'Topshirgan', sortable: true, render: (s) => fmtDateTime(s.submitted_at) },
    { key: 'score', label: 'Ball', align: 'right', render: (s) => (s.score == null ? <Badge tone="warn">Tekshirilmagan</Badge> : `${s.score} / ${s.h.max_score}`) },
  ]
  return (
    <div className="stack">
      <Panel title="Imtihon natijalari" flush>
        <DataTable rows={myRes} columns={examCols} initialSort={{ key: 'date', dir: -1 }} pageSize={10} empty={<Empty title="Imtihon natijasi yo'q" />} />
      </Panel>
      <Panel title="Uy vazifalari" flush>
        <DataTable rows={mySubs} columns={hwCols} initialSort={{ key: 'submitted_at', dir: -1 }} pageSize={10} empty={<Empty title="Topshirilgan vazifa yo'q" />} />
      </Panel>
    </div>
  )
}

function CertificatesTab({ student, canIssue }) {
  const certificates = useTable('certificates')
  const groups = useById('groups')
  const [add, setAdd] = useState(false)
  const mine = certificates.filter((c) => c.student_id === student.id)
  return (
    <Panel flush title="Sertifikatlar" actions={canIssue && <button type="button" className="btn btn-sm" onClick={() => setAdd(true)}><Plus /> Sertifikat berish</button>}>
      {mine.length === 0 ? (
        <Empty title="Sertifikat yo'q" />
      ) : (
        <ul className="list-plain">
          {mine.map((c) => (
            <li key={c.id} className="list-row">
              <span style={{ flex: 1 }}>
                <b className="mono">{c.certificate_no}</b>
                <span className="small muted" style={{ display: 'block' }}>
                  {groups.get(c.group_id)?.name}, {fmtDate(c.issued_at)}
                  {c.final_score != null ? `, ${c.final_score} ball` : ''}
                </span>
              </span>
              <Link className="btn btn-sm" to={`/certificates/${c.id}`}>
                <Printer /> Ko&apos;rish
              </Link>
            </li>
          ))}
        </ul>
      )}
      <CertificateModal open={add} onClose={() => setAdd(false)} studentId={student.id} />
    </Panel>
  )
}

export default function StudentDetail() {
  const { id } = useParams()
  const student = useRecord('students', id)
  const branch = useRecord('branches', student?.branch_id)
  const lead = useRecord('leads', student?.lead_id)
  const { can, teacherId } = useAuth()
  const { studentVisible } = useScope()
  const [tab, setTab] = useState('info')
  const [edit, setEdit] = useState(false)
  const [pay, setPay] = useState(false)
  const [notify, setNotify] = useState(false)
  const navigate = useNavigate()
  const toast = useToast()
  const confirm = useConfirm()

  if (!student || !studentVisible(student)) return <Empty title="O'quvchi topilmadi">O&apos;quvchi o&apos;chirilgan yoki sizga ko&apos;rinmaydi. <Link to="/students">Ro&apos;yxatga qaytish</Link></Empty>

  const canEdit = can('students') && teacherId == null
  const canPay = can('payments')

  const del = async () => {
    const ok = await confirm({ title: "O'quvchini o'chirish", message: `${student.full_name} butunlay o'chiriladi. Guruhga yozilgan yoki to'lov qilgan bo'lsa, o'chirib bo'lmaydi — holatini «ketgan» qiling.`, confirmText: "O'chirish", danger: true })
    if (!ok) return
    try {
      transaction(() => {
        const uid = student.user_id
        remove('students', student.id)
        if (uid) {
          if (blockersOf('users', uid).length) update('users', uid, { is_active: false })
          else remove('users', uid)
        }
      })
      toast.success("O'quvchi o'chirildi")
      navigate('/students')
    } catch (e) {
      toast.error(e instanceof DbError ? e.message : String(e))
    }
  }

  const tabs = [
    { value: 'info', label: 'Umumiy' },
    { value: 'groups', label: 'Guruhlar' },
    (canPay || can('invoices')) && teacherId == null && { value: 'finance', label: 'Moliya' },
    { value: 'attendance', label: 'Davomat' },
    { value: 'grades', label: 'Baholar' },
    { value: 'certs', label: 'Sertifikatlar' },
  ].filter(Boolean)

  return (
    <div className="stack">
      <PageHeader
        crumbs={[{ label: "O'quvchilar", to: '/students' }, { label: student.full_name }]}
        title={
          <span className="row" style={{ gap: 14 }}>
            <Avatar name={student.full_name} size="lg" />
            <span>
              {student.full_name} <StatusBadge value={student.status} />
              <span className="page-sub" style={{ display: 'block', fontFamily: 'var(--font)', fontSize: 15, fontWeight: 400 }}>
                <a href={`tel:${student.phone}`}>{fmtPhone(student.phone)}</a>
                {teacherId == null && (
                  <>
                    {', balans: '}
                    <b className={student.balance < 0 ? 'bad-text' : student.balance > 0 ? 'ok-text' : ''}>{fmtMoney(student.balance)}</b>
                  </>
                )}
              </span>
            </span>
          </span>
        }
        actions={
          <>
            {canPay && (
              <button type="button" className="btn btn-primary" onClick={() => setPay(true)}>
                <Wallet /> To&apos;lov
              </button>
            )}
            {can('notifications') && (
              <button type="button" className="btn" onClick={() => setNotify(true)}>
                <Send /> Xabar
              </button>
            )}
            {canEdit && (
              <button type="button" className="btn" onClick={() => setEdit(true)}>
                <Pencil /> Tahrirlash
              </button>
            )}
            {canEdit && (
              <button type="button" className="btn btn-ghost btn-icon" aria-label="O'quvchini o'chirish" onClick={del}>
                <Trash2 />
              </button>
            )}
          </>
        }
      />
      <div>
        <Tabs tabs={tabs} value={tab} onChange={setTab} />
        {tab === 'info' && (
          <div className="grid-2">
            <Panel title="Ma'lumotlar">
              <KV
                items={[
                  { label: 'Telefon', value: fmtPhone(student.phone) },
                  { label: "Tug'ilgan sana", value: student.birth_date ? `${fmtDate(student.birth_date)} (${age(student.birth_date)} yosh)` : '—' },
                  { label: 'Jinsi', value: enumLabel('students.gender', student.gender) },
                  { label: 'Manzil', value: student.address || '—' },
                  { label: 'Filial', value: branch?.name },
                  { label: 'Qayerdan keldi', value: lead ? `${enumLabel('leads.source', lead.source)} (lid #${lead.id})` : '—' },
                  { label: "Qo'shilgan", value: fmtDate(tsDate(student.created_at)) },
                ]}
              />
            </Panel>
            <div className="stack">
              <ParentsPanel student={student} canEdit={canEdit || can('parents')} />
              {can('users') && <CabinetPanel student={student} />}
            </div>
          </div>
        )}
        {tab === 'groups' && <GroupsTab student={student} canEdit={canEdit} />}
        {tab === 'finance' && <FinanceTab student={student} canPay={canPay} />}
        {tab === 'attendance' && <AttendanceTab student={student} />}
        {tab === 'grades' && <GradesTab student={student} />}
        {tab === 'certs' && <CertificatesTab student={student} canIssue={can('certificates')} />}
      </div>
      <StudentModal open={edit} onClose={() => setEdit(false)} student={student} />
      <PaymentModal open={pay} onClose={() => setPay(false)} studentId={student.id} />
      {can('notifications') && <NotifyModal open={notify} onClose={() => setNotify(false)} preset={{ kind: 'student', id: student.id }} />}
    </div>
  )
}
