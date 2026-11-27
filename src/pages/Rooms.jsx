import { useMemo, useState } from 'react'
import { Plus, Pencil, Trash2 } from 'lucide-react'
import { useTable, useById } from '../db/hooks.js'
import { useAuth } from '../context/Auth.jsx'
import { useScope, useScheduleText } from '../db/lookups.js'
import { PageHeader, Panel, Badge, Empty } from '../components/ui.jsx'
import DataTable, { stop } from '../components/DataTable.jsx'
import { EntityModal } from '../components/Form.jsx'
import { useToast, useConfirm } from '../context/UI.jsx'
import { insert, update, remove } from '../db/store.js'
import { ACTIVE_GROUP } from '../logic/academic.js'
import { timeToMin } from '../lib/dates.js'

export default function Rooms() {
  const { branchId } = useAuth()
  const { inBranch } = useScope()
  const rooms = useTable('rooms')
  const branchesList = useTable('branches')
  const branches = useById('branches')
  const groups = useTable('groups')
  const schedules = useTable('group_schedules')
  const schedText = useScheduleText()
  const [edit, setEdit] = useState(undefined)
  const toast = useToast()
  const confirm = useConfirm()

  const usage = useMemo(() => {
    const active = new Map(groups.filter((g) => ACTIVE_GROUP.includes(g.status)).map((g) => [g.id, g]))
    const m = new Map()
    for (const s of schedules) {
      const g = active.get(s.group_id)
      if (!g) continue
      const rid = s.room_id ?? g.room_id
      if (rid == null) continue
      const u = m.get(rid) || { minutes: 0, groups: new Set() }
      u.minutes += timeToMin(s.end_time) - timeToMin(s.start_time)
      u.groups.add(g)
      m.set(rid, u)
    }
    return m
  }, [groups, schedules])

  const del = async (r) => {
    const ok = await confirm({ title: "Xonani o'chirish", message: `«${r.name}» o'chiriladi. Guruh yoki darslarda ishlatilgan bo'lsa, o'chirib bo'lmaydi — «faol emas» qiling.`, confirmText: "O'chirish", danger: true })
    if (!ok) return
    try {
      remove('rooms', r.id)
      toast.success("Xona o'chirildi")
    } catch (e) {
      toast.error(e.message)
    }
  }

  // Haftalik bandlik: 6 kun × 12 soat = 72 soat
  const WEEK_MIN = 6 * 12 * 60
  const columns = [
    { key: 'name', label: 'Xona', primary: true, sortable: true, render: (r) => <b>{r.name}</b> },
    { key: 'branch', label: 'Filial', value: (r) => branches.get(r.branch_id)?.name, render: (r) => branches.get(r.branch_id)?.name },
    { key: 'capacity', label: "Sig'imi", align: 'right', sortable: true, render: (r) => `${r.capacity} o'rin` },
    {
      key: 'groups',
      label: 'Guruhlar',
      render: (r) => {
        const u = usage.get(r.id)
        if (!u) return <span className="muted">Bo&apos;sh</span>
        return (
          <span style={{ display: 'grid', gap: 2 }}>
            {Array.from(u.groups).map((g) => (
              <span key={g.id} className="small">
                <b>{g.name}</b> <span className="muted">{schedText.get(g.id)}</span>
              </span>
            ))}
          </span>
        )
      },
      csv: (r) => Array.from(usage.get(r.id)?.groups || []).map((g) => g.name).join(', '),
    },
    { key: 'load', label: 'Haftalik bandlik', align: 'right', sortable: true, value: (r) => usage.get(r.id)?.minutes || 0, render: (r) => { const m = usage.get(r.id)?.minutes || 0; return `${Math.round(m / 60)} soat (${Math.round((m / WEEK_MIN) * 100)}%)` } },
    { key: 'is_active', label: 'Holat', render: (r) => (r.is_active ? <Badge tone="ok">Faol</Badge> : <Badge>Faol emas</Badge>) },
    { key: 'actions', label: '', csv: false, render: (r) => (<><button type="button" className="btn btn-sm btn-ghost btn-icon" aria-label="Tahrirlash" onClick={stop(() => setEdit(r))}><Pencil /></button><button type="button" className="btn btn-sm btn-ghost btn-icon" aria-label="O'chirish" onClick={stop(() => del(r))}><Trash2 /></button></>) },
  ]

  return (
    <div className="stack">
      <PageHeader
        title="Xonalar"
        sub="O'quv xonalari, sig'imi va bandligi (dushanba–shanba, 9:00–21:00 ga nisbatan)."
        actions={
          <button type="button" className="btn btn-primary" onClick={() => setEdit(null)}>
            <Plus /> Yangi xona
          </button>
        }
      />
      <Panel flush>
        <DataTable rows={rooms.filter(inBranch)} columns={columns} search={(r) => r.name} initialSort={{ key: 'name', dir: 1 }} onRowClick={(r) => setEdit(r)} exportName="xonalar" empty={<Empty title="Xona yo'q" />} />
      </Panel>
      <EntityModal
        open={edit !== undefined}
        onClose={() => setEdit(undefined)}
        title={edit ? 'Xonani tahrirlash' : 'Yangi xona'}
        fields={[
          { name: 'name', label: 'Xona nomi', required: true, maxLength: 50, placeholder: 'Masalan: 203-xona' },
          { name: 'capacity', label: "Sig'imi (o'rin)", type: 'number', required: true, min: 1, max: 1000 },
          { name: 'branch_id', label: 'Filial', type: 'select', required: true, options: branchesList.map((b) => ({ value: b.id, label: b.name })) },
          { name: 'is_active', label: 'Faol', type: 'checkbox', checkLabel: 'Xona ishlatiladi' },
        ]}
        initial={edit || { is_active: true, capacity: 12, branch_id: branchId || branchesList[0]?.id }}
        onSubmit={(v) => (edit ? update('rooms', edit.id, v) : insert('rooms', v))}
        successText="Saqlandi"
      />
    </div>
  )
}
