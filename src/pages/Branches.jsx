import { useState } from 'react'
import { Plus, Pencil, Trash2 } from 'lucide-react'
import { useTable } from '../db/hooks.js'
import { PageHeader, Panel, Badge, Empty } from '../components/ui.jsx'
import DataTable, { stop } from '../components/DataTable.jsx'
import { EntityModal } from '../components/Form.jsx'
import { useToast, useConfirm } from '../context/UI.jsx'
import { insert, update, remove } from '../db/store.js'
import { fmtPhone } from '../lib/format.js'

export default function Branches() {
  const branches = useTable('branches')
  const rooms = useTable('rooms')
  const groups = useTable('groups')
  const students = useTable('students')
  const [edit, setEdit] = useState(undefined)
  const toast = useToast()
  const confirm = useConfirm()

  const del = async (b) => {
    const ok = await confirm({ title: "Filialni o'chirish", message: `«${b.name}» o'chiriladi. Xona, guruh yoki o'quvchi bog'langan bo'lsa, o'chirib bo'lmaydi — «faol emas» qiling.`, confirmText: "O'chirish", danger: true })
    if (!ok) return
    try {
      remove('branches', b.id)
      toast.success("Filial o'chirildi")
    } catch (e) {
      toast.error(e.message)
    }
  }

  const columns = [
    { key: 'name', label: 'Filial', primary: true, sortable: true, render: (b) => (<span><b>{b.name}</b><span className="muted small" style={{ display: 'block' }}>{b.address || ''}</span></span>) },
    { key: 'phone', label: 'Telefon', render: (b) => (b.phone ? fmtPhone(b.phone) : '—') },
    { key: 'rooms', label: 'Xonalar', align: 'right', render: (b) => rooms.filter((r) => r.branch_id === b.id).length },
    { key: 'groups', label: 'Faol guruhlar', align: 'right', render: (b) => groups.filter((g) => g.branch_id === b.id && g.status === 'faol').length },
    { key: 'students', label: "Faol o'quvchilar", align: 'right', render: (b) => students.filter((s) => s.branch_id === b.id && s.status === 'faol').length },
    { key: 'is_active', label: 'Holat', render: (b) => (b.is_active ? <Badge tone="ok">Faol</Badge> : <Badge>Faol emas</Badge>) },
    { key: 'actions', label: '', csv: false, render: (b) => (<><button type="button" className="btn btn-sm btn-ghost btn-icon" aria-label="Tahrirlash" onClick={stop(() => setEdit(b))}><Pencil /></button><button type="button" className="btn btn-sm btn-ghost btn-icon" aria-label="O'chirish" onClick={stop(() => del(b))}><Trash2 /></button></>) },
  ]

  return (
    <div className="stack">
      <PageHeader
        title="Filiallar"
        sub="O'quv markazining filiallari. Yuqoridagi filial tanlagichi orqali bitta filial bo'yicha ishlash mumkin."
        actions={
          <button type="button" className="btn btn-primary" onClick={() => setEdit(null)}>
            <Plus /> Yangi filial
          </button>
        }
      />
      <Panel flush>
        <DataTable rows={branches} columns={columns} initialSort={{ key: 'name', dir: 1 }} onRowClick={(b) => setEdit(b)} exportName="filiallar" empty={<Empty title="Filial yo'q" />} />
      </Panel>
      <EntityModal
        open={edit !== undefined}
        onClose={() => setEdit(undefined)}
        title={edit ? 'Filialni tahrirlash' : 'Yangi filial'}
        fields={[
          { name: 'name', label: 'Filial nomi', required: true, span: true, maxLength: 100 },
          { name: 'address', label: 'Manzil', type: 'textarea', span: true, rows: 2 },
          { name: 'phone', label: 'Telefon', type: 'phone' },
          { name: 'is_active', label: 'Faol', type: 'checkbox', checkLabel: 'Filial faol' },
        ]}
        initial={edit || { is_active: true }}
        onSubmit={(v) => (edit ? update('branches', edit.id, v) : insert('branches', v))}
        successText="Saqlandi"
      />
    </div>
  )
}
