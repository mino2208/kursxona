import { useMemo, useState } from 'react'
import { Trash2 } from 'lucide-react'
import { useTable, useById } from '../db/hooks.js'
import { useAuth } from '../context/Auth.jsx'
import { PageHeader, Panel, Badge, Empty } from '../components/ui.jsx'
import DataTable from '../components/DataTable.jsx'
import Modal from '../components/Modal.jsx'
import { SelectInput, DateInput } from '../components/Form.jsx'
import { useToast, useConfirm } from '../context/UI.jsx'
import { exec } from '../db/actions.js'
import { TABLE, TABLES, enumLabel } from '../db/schema.js'
import { tsDate } from '../lib/dates.js'
import { fmtDateTime } from '../lib/format.js'

function show(v) {
  if (v === null || v === undefined || v === '') return '—'
  if (typeof v === 'boolean') return v ? 'ha' : "yo'q"
  if (typeof v === 'object') return JSON.stringify(v)
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v)) return fmtDateTime(v)
  return String(v)
}

function summary(a) {
  const def = TABLE[a.table_name]
  const label = (k) => def?.col[k]?.label || k
  if (a.action === 'update' && a.old_data && a.new_data) {
    return Object.keys(a.new_data)
      .map((k) => `${label(k)}: ${show(a.old_data[k])} → ${show(a.new_data[k])}`)
      .join('; ')
  }
  const d = a.new_data || a.old_data || {}
  return d.full_name || d.name || d.title || d.certificate_no || (d.amount != null ? `summa ${show(d.amount)}` : '') || ''
}

export default function Audit() {
  const { isAdmin } = useAuth()
  const logs = useTable('audit_logs')
  const users = useById('users')
  const toast = useToast()
  const confirm = useConfirm()
  const [table, setTable] = useState(null)
  const [action, setAction] = useState(null)
  const [user, setUser] = useState(null)
  const [date, setDate] = useState('')
  const [open, setOpen] = useState(null)

  const list = useMemo(
    () =>
      logs
        .filter((a) => (!table || a.table_name === table) && (!action || a.action === action) && (!user || a.user_id === user) && (!date || tsDate(a.created_at) === date))
        .slice()
        .reverse(),
    [logs, table, action, user, date],
  )
  const userOptions = useMemo(() => Array.from(new Set(logs.map((a) => a.user_id).filter(Boolean))).map((id) => ({ value: id, label: users.get(id)?.full_name || `#${id}` })), [logs, users])

  const clear = async () => {
    const ok = await confirm({ title: 'Jurnalni tozalash', message: `Amallar jurnalidagi ${logs.length} ta yozuv o'chiriladi. Ma'lumotlarning o'ziga ta'sir qilmaydi.`, confirmText: 'Tozalash', danger: true })
    if (!ok) return
    try {
      await exec('audit.clear')
      toast.success('Jurnal tozalandi')
    } catch (e) {
      toast.error(e.message)
    }
  }

  const tone = { insert: 'ok', update: 'info', delete: 'bad' }
  const columns = [
    { key: 'created_at', label: 'Vaqt', render: (a) => fmtDateTime(a.created_at) },
    { key: 'user', label: 'Kim', value: (a) => users.get(a.user_id)?.full_name, render: (a) => users.get(a.user_id)?.full_name || <span className="muted">Tizim</span> },
    { key: 'action', label: 'Amal', render: (a) => <Badge tone={tone[a.action]}>{enumLabel('audit_logs.action', a.action)}</Badge>, csv: (a) => a.action },
    { key: 'table', label: "Bo'lim", primary: true, value: (a) => TABLE[a.table_name]?.label, render: (a) => (<span><b>{TABLE[a.table_name]?.label || a.table_name}</b> <span className="muted">#{a.record_id}</span></span>) },
    { key: 'summary', label: "O'zgarish", render: (a) => <span className="small" style={{ display: 'block', maxWidth: 480, overflow: 'hidden', textOverflow: 'ellipsis' }}>{summary(a)}</span>, csv: summary },
  ]

  return (
    <div className="stack">
      <PageHeader
        title="Amallar jurnali"
        sub="Kim, qachon va nimani qo'shdi, o'zgartirdi yoki o'chirdi. Oxirgi 5000 ta amal saqlanadi."
        actions={
          isAdmin && (
            <button type="button" className="btn btn-danger" onClick={clear} disabled={!logs.length}>
              <Trash2 /> Jurnalni tozalash
            </button>
          )
        }
      />
      <Panel flush>
        <DataTable
          rows={list}
          columns={columns}
          rowKey={(a) => a.id}
          search={(a) => `${users.get(a.user_id)?.full_name || ''} ${TABLE[a.table_name]?.label || ''} ${summary(a)}`}
          onRowClick={(a) => setOpen(a)}
          exportName="amallar-jurnali"
          pageSize={30}
          toolbar={
            <>
              <SelectInput value={table} onChange={setTable} placeholder="Barcha bo'limlar" options={TABLES.filter((t) => t.name !== 'audit_logs').map((t) => ({ value: t.name, label: t.label }))} aria-label="Bo'lim" />
              <SelectInput value={action} onChange={setAction} placeholder="Barcha amallar" options={[{ value: 'insert', label: "Qo'shildi" }, { value: 'update', label: "O'zgartirildi" }, { value: 'delete', label: "O'chirildi" }]} aria-label="Amal" />
              <SelectInput value={user} onChange={setUser} placeholder="Barcha foydalanuvchilar" options={userOptions} aria-label="Foydalanuvchi" />
              <DateInput value={date} onChange={setDate} aria-label="Sana" style={{ width: 160 }} />
            </>
          }
          empty={<Empty title="Hozircha amal yozilmagan">Har bir qo&apos;shish, o&apos;zgartirish va o&apos;chirish shu yerda avtomatik yoziladi.</Empty>}
        />
      </Panel>
      <Modal open={!!open} onClose={() => setOpen(null)} title={open ? `${TABLE[open.table_name]?.label || open.table_name} #${open.record_id}` : ''} size="lg">
        {open && (
          <>
            <p>
              <Badge tone={tone[open.action]}>{enumLabel('audit_logs.action', open.action)}</Badge> {fmtDateTime(open.created_at)}, {users.get(open.user_id)?.full_name || 'Tizim'}
            </p>
            {open.old_data && (
              <div>
                <div className="field-label">Avvalgi qiymat</div>
                <pre className="code-block">{JSON.stringify(open.old_data, null, 2)}</pre>
              </div>
            )}
            {open.new_data && (
              <div>
                <div className="field-label">Yangi qiymat</div>
                <pre className="code-block">{JSON.stringify(open.new_data, null, 2)}</pre>
              </div>
            )}
          </>
        )}
      </Modal>
    </div>
  )
}
