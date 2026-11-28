import { useMemo, useState } from 'react'
import { useSearchParams, useNavigate, Link } from 'react-router-dom'
import { Plus, Phone, Pencil, Trash2, GraduationCap } from 'lucide-react'
import { useTable, useById } from '../db/hooks.js'
import { useAuth } from '../context/Auth.jsx'
import { useScope } from '../db/lookups.js'
import { PageHeader, Panel, Segmented, StatusBadge, Empty, KV, Badge } from '../components/ui.jsx'
import DataTable from '../components/DataTable.jsx'
import Modal from '../components/Modal.jsx'
import { EntityModal, SelectInput, Field, TextArea, DateTimeInput } from '../components/Form.jsx'
import { useToast, useConfirm } from '../context/UI.jsx'
import { exec, saveRow, deleteRow } from '../db/actions.js'
import { findStudentByPhone, LEAD_STATUSES } from '../logic/crm.js'
import { enumOptions, enumLabel } from '../db/schema.js'
import { activeCount } from '../logic/academic.js'
import { today, tsDate, atTime, addDays } from '../lib/dates.js'
import { fmtPhone, fmtDateTime, fmtDate, relDay, cap } from '../lib/format.js'

function useLatestActivity() {
  const activities = useTable('lead_activities')
  return useMemo(() => {
    const m = new Map()
    for (const a of activities) {
      const cur = m.get(a.lead_id)
      if (!cur || a.id > cur.id) m.set(a.lead_id, a)
    }
    return m
  }, [activities])
}

function LeadForm({ open, onClose, lead }) {
  const { user, branchId } = useAuth()
  const branches = useTable('branches')
  const courses = useTable('courses')
  const groups = useTable('groups')
  const users = useTable('users')
  const roles = useById('roles')
  const staff = users.filter((u) => u.is_active && !(roles.get(u.role_id)?.permissions || []).includes('cabinet'))
  const fields = [
    { name: 'full_name', label: 'Ism', required: true, span: true, maxLength: 150 },
    { name: 'phone', label: 'Telefon', type: 'phone', required: true, hint: (v) => { const s = !lead && v.phone ? findStudentByPhone(v.phone) : null; return s ? `Diqqat: bu raqam o'quvchida bor — ${s.full_name}` : null } },
    { name: 'source', label: 'Manba', type: 'select', options: enumOptions('leads.source') },
    { name: 'course_id', label: 'Qiziqqan kurs', type: 'select', options: courses.filter((c) => c.is_active).map((c) => ({ value: c.id, label: c.name })), onChange: (v, values, set) => set('trial_group_id', null) },
    { name: 'branch_id', label: 'Filial', type: 'select', options: branches.map((b) => ({ value: b.id, label: b.name })) },
    { name: 'status', label: 'Holati', type: 'select', required: true, placeholder: false, options: enumOptions('leads.status') },
    { name: 'assigned_to', label: "Mas'ul xodim", type: 'select', options: staff.map((u) => ({ value: u.id, label: u.full_name })) },
    {
      name: 'trial_group_id',
      label: 'Sinov darsi guruhi',
      type: 'select',
      show: (v) => v.status === 'sinov darsi' || !!v.trial_group_id,
      options: (v) => groups.filter((g) => (g.status === 'faol' || g.status === 'yangi') && (!v.course_id || g.course_id === v.course_id)).map((g) => ({ value: g.id, label: `${g.name} (${activeCount(g.id)}/${g.max_students})` })),
    },
  ]
  return (
    <EntityModal
      open={open}
      onClose={onClose}
      title={lead ? 'Lidni tahrirlash' : 'Yangi lid'}
      fields={fields}
      initial={lead || { status: 'yangi', source: 'instagram', branch_id: branchId || branches[0]?.id || null, assigned_to: user.id }}
      onSubmit={(v) => saveRow('leads', lead?.id, v)}
      successText={lead ? 'Lid saqlandi' : "Lid qo'shildi"}
    />
  )
}

function ConvertModal({ open, onClose, lead }) {
  const groups = useTable('groups')
  const navigate = useNavigate()
  const dup = lead ? findStudentByPhone(lead.phone) : null
  const fields = [
    { name: 'group_id', label: 'Guruhga yozish', type: 'select', placeholder: 'Hozircha guruhsiz', span: true, options: groups.filter((g) => g.status === 'faol' || g.status === 'yangi').map((g) => ({ value: g.id, label: `${g.name} (${activeCount(g.id)}/${g.max_students})` })) },
    { name: 'enroll_status', label: 'Holati', type: 'select', placeholder: false, show: (v) => !!v.group_id, options: [{ value: 'faol', label: 'Faol (to‘lov hisoblanadi)' }, { value: 'sinov', label: 'Sinov darsi (bepul)' }] },
    { name: 'joined_at', label: "Qo'shilish sanasi", type: 'date', show: (v) => !!v.group_id, required: (v) => !!v.group_id },
    { name: 'birth_date', label: "Tug'ilgan sana", type: 'date', maxDate: today() },
    { name: 'gender', label: 'Jinsi', type: 'select', options: enumOptions('students.gender') },
  ]
  return (
    <EntityModal
      open={open}
      onClose={onClose}
      title="O'quvchiga aylantirish"
      fields={fields}
      initial={{ group_id: lead?.trial_group_id || null, enroll_status: lead?.status === 'sinov darsi' ? 'faol' : 'sinov', joined_at: today() }}
      intro={dup ? <div className="banner">Diqqat: {fmtPhone(lead.phone)} raqami bilan o&apos;quvchi allaqachon bor — <Link to={`/students/${dup.id}`}>{dup.full_name}</Link>. Davom etsangiz, yangi o&apos;quvchi yaratiladi.</div> : null}
      onSubmit={async (v) => {
        const s = await exec('leads.convert', { id: lead.id, opts: { group_id: v.group_id, enroll_status: v.enroll_status, joined_at: v.joined_at, birth_date: v.birth_date, gender: v.gender } })
        navigate(`/students/${s.id}`)
      }}
      successText="O'quvchi yaratildi"
      submitText="Aylantirish"
    />
  )
}

function LeadDrawer({ leadId, onClose }) {
  const lead = useById('leads').get(leadId) || null
  const activities = useTable('lead_activities')
  const users = useById('users')
  const courses = useById('courses')
  const groups = useById('groups')
  const branches = useById('branches')
  const students = useTable('students')
  const { can } = useAuth()
  const toast = useToast()
  const confirm = useConfirm()
  const [type, setType] = useState("qo'ng'iroq")
  const [note, setNote] = useState('')
  const [next, setNext] = useState(null)
  const [newStatus, setNewStatus] = useState(null)
  const [edit, setEdit] = useState(false)
  const [convert, setConvert] = useState(false)
  const [err, setErr] = useState(null)

  if (!lead) return null
  const list = activities.filter((a) => a.lead_id === lead.id).sort((a, b) => b.id - a.id)
  const student = students.find((s) => s.lead_id === lead.id)

  const addAct = async (e) => {
    e.preventDefault()
    if (!note.trim()) {
      setErr('Natijani yozing')
      return
    }
    try {
      await exec('leads.activity', { id: lead.id, activity_type: type, note, next_contact_at: next, newStatus })
      setNote('')
      setNext(null)
      setNewStatus(null)
      setErr(null)
      toast.success('Yozib qo‘yildi')
    } catch (ex) {
      setErr(ex.message)
    }
  }

  const del = async () => {
    const ok = await confirm({ title: "Lidni o'chirish", message: `${lead.full_name} va uning tarixi o'chiriladi.`, confirmText: "O'chirish", danger: true })
    if (!ok) return
    try {
      await deleteRow('leads', lead.id)
      toast.success("Lid o'chirildi")
      onClose()
    } catch (ex) {
      toast.error(ex.message)
    }
  }

  return (
    <Modal open onClose={onClose} title={lead.full_name} size="lg">
      <div className="row">
        <StatusBadge value={lead.status} />
        <a className="btn btn-sm" href={`tel:${lead.phone}`}>
          <Phone /> {fmtPhone(lead.phone)}
        </a>
        <span className="spacer" />
        <button type="button" className="btn btn-sm" onClick={() => setEdit(true)}>
          <Pencil /> Tahrirlash
        </button>
        {!student && can('students') && (
          <button type="button" className="btn btn-sm btn-primary" onClick={() => setConvert(true)}>
            <GraduationCap /> O&apos;quvchiga aylantirish
          </button>
        )}
        <button type="button" className="btn btn-sm btn-ghost btn-icon" aria-label="Lidni o'chirish" onClick={del}>
          <Trash2 />
        </button>
      </div>
      {student && (
        <div className="banner info">
          O&apos;quvchiga aylantirilgan: <Link to={`/students/${student.id}`}>{student.full_name}</Link>
        </div>
      )}
      <KV
        items={[
          { label: 'Qiziqqan kurs', value: courses.get(lead.course_id)?.name || '—' },
          { label: 'Manba', value: enumLabel('leads.source', lead.source) },
          { label: 'Filial', value: branches.get(lead.branch_id)?.name || '—' },
          { label: "Mas'ul", value: users.get(lead.assigned_to)?.full_name || '—' },
          { label: 'Sinov guruhi', value: groups.get(lead.trial_group_id)?.name || '—' },
          { label: 'Murojaat vaqti', value: fmtDateTime(lead.created_at) },
        ]}
      />
      <hr className="hr" />
      <form onSubmit={addAct} className="stack" style={{ gap: 12 }} noValidate>
        <div className="section-title" style={{ margin: 0 }}>
          Bog&apos;lanish natijasini yozish
        </div>
        {err && <div className="form-error">{err}</div>}
        <div className="form-grid">
          <Field label="Turi">
            <SelectInput value={type} onChange={(v) => setType(v || "qo'ng'iroq")} placeholder={false} options={enumOptions('lead_activities.activity_type')} />
          </Field>
          <Field label="Holatni o'zgartirish">
            <SelectInput value={newStatus} onChange={setNewStatus} placeholder="O'zgartirmaslik" options={LEAD_STATUSES.filter((s) => s !== lead.status && s !== 'yozildi').map((s) => ({ value: s, label: cap(s) }))} />
          </Field>
          <Field label="Natija" span>
            <TextArea value={note} onChange={setNote} rows={2} placeholder="Masalan: shanba kuni sinov darsiga keladi" />
          </Field>
          <Field label="Keyingi bog'lanish">
            <DateTimeInput value={next} onChange={setNext} />
          </Field>
          <Field label="Tezkor">
            <div className="row">
              <button type="button" className="btn btn-sm" onClick={() => setNext(atTime(addDays(today(), 1), '11:00'))}>
                Ertaga
              </button>
              <button type="button" className="btn btn-sm" onClick={() => setNext(atTime(addDays(today(), 3), '11:00'))}>
                3 kundan keyin
              </button>
            </div>
          </Field>
        </div>
        <button type="submit" className="btn btn-primary" style={{ justifySelf: 'start' }}>
          Saqlash
        </button>
      </form>
      <hr className="hr" />
      <div className="section-title" style={{ margin: 0 }}>
        Tarix
      </div>
      {list.length === 0 ? (
        <p className="muted">Hali bog&apos;lanilmagan.</p>
      ) : (
        <ul className="timeline">
          {list.map((a) => (
            <li key={a.id}>
              <div className="when">
                {fmtDateTime(a.created_at)}, {cap(a.activity_type)}, {users.get(a.user_id)?.full_name}
              </div>
              <div>{a.note || '—'}</div>
              {a.next_contact_at && <div className="small muted">Keyingi bog&apos;lanish: {fmtDateTime(a.next_contact_at)}</div>}
            </li>
          ))}
        </ul>
      )}
      <LeadForm open={edit} onClose={() => setEdit(false)} lead={lead} />
      <ConvertModal open={convert} onClose={() => setConvert(false)} lead={lead} />
    </Modal>
  )
}

export default function Leads() {
  const { inBranch } = useScope()
  const leads = useTable('leads')
  const courses = useById('courses')
  const users = useById('users')
  const latest = useLatestActivity()
  const [params, setParams] = useSearchParams()
  const [view, setView] = useState('board')
  const [source, setSource] = useState(null)
  const [course, setCourse] = useState(null)
  const [newOpen, setNewOpen] = useState(params.get('new') === '1')
  const openId = Number(params.get('open')) || null
  const toast = useToast()
  const T = today()

  const list = useMemo(() => leads.filter((l) => inBranch(l) && (!source || l.source === source) && (!course || l.course_id === course)), [leads, inBranch, source, course])

  const setOpen = (id) => setParams(id ? { open: String(id) } : {}, { replace: false })
  const closeNew = () => {
    setNewOpen(false)
    if (params.get('new')) setParams({}, { replace: true })
  }

  const nextOf = (l) => latest.get(l.id)?.next_contact_at || null
  const dueLabel = (l) => {
    const n = nextOf(l)
    if (!n) return null
    const d = tsDate(n)
    return <span className={`lead-due ${d < T ? 'bad-text' : d === T ? 'warn-text' : 'muted'}`}>{d < T ? `Muddati o'tgan (${relDay(d)})` : d === T ? `Bugun ${fmtDateTime(n).slice(-5)}` : `${fmtDate(d)} ${fmtDateTime(n).slice(-5)}`}</span>
  }

  const move = async (l, status) => {
    try {
      await exec('leads.setStatus', { id: l.id, status })
      toast.success(`«${cap(status)}» holatiga o'tdi`)
    } catch (e) {
      toast.error(e.message)
    }
  }

  const columns = [
    { key: 'full_name', label: 'Ism', primary: true, sortable: true, render: (l) => (<span><b>{l.full_name}</b><span className="muted small" style={{ display: 'block' }}>{fmtPhone(l.phone)}</span></span>) },
    { key: 'phone', label: 'Telefon', hidden: true, csv: (l) => l.phone },
    { key: 'course', label: 'Kurs', value: (l) => courses.get(l.course_id)?.name, render: (l) => courses.get(l.course_id)?.name || '—' },
    { key: 'source', label: 'Manba', sortable: true, render: (l) => enumLabel('leads.source', l.source) },
    { key: 'next', label: "Keyingi bog'lanish", sortable: true, value: (l) => nextOf(l), render: (l) => dueLabel(l) || '—', csv: (l) => nextOf(l) || '' },
    { key: 'assigned_to', label: "Mas'ul", render: (l) => users.get(l.assigned_to)?.full_name || '—', hideSm: true },
    { key: 'created_at', label: 'Murojaat', sortable: true, render: (l) => fmtDate(tsDate(l.created_at)), hideSm: true },
    { key: 'status', label: 'Holat', sortable: true, render: (l) => <StatusBadge value={l.status} /> },
  ]

  return (
    <div className="stack">
      <PageHeader
        title="Lidlar"
        sub="Potensial o'quvchilar: murojaatdan sinov darsigacha va guruhga yozilishgacha."
        actions={
          <button type="button" className="btn btn-primary" onClick={() => setNewOpen(true)}>
            <Plus /> Yangi lid
          </button>
        }
      />
      <div className="row">
        <Segmented value={view} onChange={setView} label="Ko'rinish" options={[{ value: 'board', label: 'Taxta' }, { value: 'table', label: 'Jadval' }]} />
        <span className="spacer" />
        <SelectInput value={source} onChange={setSource} placeholder="Barcha manbalar" options={enumOptions('leads.source')} aria-label="Manba" style={{ width: 'auto' }} />
        <SelectInput value={course} onChange={setCourse} placeholder="Barcha kurslar" options={Array.from(courses.values()).map((c) => ({ value: c.id, label: c.name }))} aria-label="Kurs" style={{ width: 'auto' }} />
      </div>
      {view === 'board' ? (
        <div className="kanban">
          {LEAD_STATUSES.map((st) => {
            const col = list.filter((l) => l.status === st).sort((a, b) => (nextOf(a) || a.created_at).localeCompare(nextOf(b) || b.created_at))
            return (
              <section key={st} className="kanban-col" aria-label={cap(st)}>
                <div className="kanban-head">
                  {cap(st)} <span>{col.length}</span>
                </div>
                {col.length === 0 && <p className="small muted" style={{ padding: '4px 6px' }}>Bo&apos;sh</p>}
                {col.slice(0, 50).map((l) => (
                  <div key={l.id} className="lead-card" role="button" tabIndex={0} onClick={() => setOpen(l.id)} onKeyDown={(e) => e.key === 'Enter' && setOpen(l.id)}>
                    <b>{l.full_name}</b>
                    <span className="muted">
                      {courses.get(l.course_id)?.name || 'Kurs tanlanmagan'}, {enumLabel('leads.source', l.source)}
                    </span>
                    {dueLabel(l)}
                    <span className="row" style={{ gap: 4, marginTop: 2 }} onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
                      <a className="btn btn-sm btn-icon" href={`tel:${l.phone}`} aria-label="Qo'ng'iroq">
                        <Phone />
                      </a>
                      <select className="select" style={{ height: 32, fontSize: 13 }} value={l.status} onChange={(e) => move(l, e.target.value)} aria-label="Holatni o'zgartirish">
                        {LEAD_STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {cap(s)}
                          </option>
                        ))}
                      </select>
                    </span>
                  </div>
                ))}
                {col.length > 50 && <Badge>Yana {col.length - 50} ta — jadval ko&apos;rinishida</Badge>}
              </section>
            )
          })}
        </div>
      ) : (
        <Panel flush>
          <DataTable rows={list} columns={columns} search={(l) => `${l.full_name} ${l.phone}`} initialSort={{ key: 'created_at', dir: -1 }} onRowClick={(l) => setOpen(l.id)} exportName="lidlar" empty={<Empty title="Lid yo'q" />} />
        </Panel>
      )}
      <LeadForm open={newOpen} onClose={closeNew} lead={null} />
      {openId && <LeadDrawer key={openId} leadId={openId} onClose={() => setOpen(null)} />}
    </div>
  )
}
