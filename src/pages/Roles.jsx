import { useState } from 'react'
import { Plus, Pencil, Trash2 } from 'lucide-react'
import { useTable } from '../db/hooks.js'
import { PageHeader, Panel, Badge, Empty } from '../components/ui.jsx'
import Modal from '../components/Modal.jsx'
import { Field, TextInput, Checkbox } from '../components/Form.jsx'
import { useToast, useConfirm } from '../context/UI.jsx'
import { insert, update, remove, transaction } from '../db/store.js'
import { assertAdminRemains } from '../logic/auth.js'
import { PERMISSION_GROUPS, ALL_PERMISSIONS } from '../lib/permissions.js'
import { cap } from '../lib/format.js'

function RoleModal({ open, onClose, role }) {
  const toast = useToast()
  const [name, setName] = useState('')
  const [perms, setPerms] = useState([])
  const [error, setError] = useState(null)
  const [prev, setPrev] = useState(false)
  if (open !== prev) {
    setPrev(open)
    if (open) {
      setName(role?.name || '')
      setPerms(role?.permissions || ['dashboard'])
      setError(null)
    }
  }
  const isAdmin = perms.includes('*')
  const toggle = (k) => setPerms((p) => (p.includes(k) ? p.filter((x) => x !== k) : [...p, k]))
  const save = (e) => {
    e.preventDefault()
    if (!name.trim()) return setError('Rol nomini kiriting')
    if (!perms.length) return setError('Kamida bitta ruxsat belgilang')
    try {
      transaction(() => {
        if (role) update('roles', role.id, { name: name.trim().toLowerCase(), permissions: perms })
        else insert('roles', { name: name.trim().toLowerCase(), permissions: perms })
        assertAdminRemains()
      })
      toast.success('Rol saqlandi')
      onClose()
    } catch (ex) {
      setError(ex.message)
    }
  }
  return (
    <Modal open={open} onClose={onClose} title={role ? `Rol: ${cap(role.name)}` : 'Yangi rol'} size="lg" onSubmit={save} footer={<><button type="button" className="btn" onClick={onClose}>Bekor qilish</button><button type="submit" className="btn btn-primary">Saqlash</button></>}>
      {error && <div className="form-error">{error}</div>}
      <Field label="Rol nomi" required>
        <TextInput value={name} onChange={setName} maxLength={50} placeholder="Masalan: administrator yordamchisi" />
      </Field>
      <Checkbox checked={isAdmin} onChange={(v) => setPerms(v ? ['*'] : ['dashboard'])} label="To'liq ruxsat (administrator) — barcha bo'limlar va sozlamalar" />
      {!isAdmin && (
        <div className="perm-grid">
          {PERMISSION_GROUPS.map((g) => (
            <div key={g.label} className="perm-group">
              <h4>{g.label}</h4>
              {g.items.map((it) => (
                <div key={it.key}>
                  <Checkbox checked={perms.includes(it.key)} onChange={() => toggle(it.key)} label={it.label} />
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
      <div className="form-note">«Faqat o&apos;z guruhlarini ko&apos;radi» belgilangan rol (masalan, o&apos;qituvchi) faqat o&apos;ziga biriktirilgan guruhlar, ularning darslari va o&apos;quvchilarini ko&apos;radi. «O&apos;quvchi kabineti» — o&apos;quvchilar uchun alohida sahifa.</div>
    </Modal>
  )
}

export default function Roles() {
  const roles = useTable('roles')
  const users = useTable('users')
  const [edit, setEdit] = useState(undefined)
  const toast = useToast()
  const confirm = useConfirm()

  const del = async (r) => {
    const ok = await confirm({ title: "Rolni o'chirish", message: `«${r.name}» roli o'chiriladi. Bu rolda foydalanuvchilar bo'lsa, o'chirib bo'lmaydi.`, confirmText: "O'chirish", danger: true })
    if (!ok) return
    try {
      remove('roles', r.id)
      toast.success("Rol o'chirildi")
    } catch (e) {
      toast.error(e.message)
    }
  }

  const label = (k) => PERMISSION_GROUPS.flatMap((g) => g.items).find((i) => i.key === k)?.label || k

  return (
    <div className="stack">
      <PageHeader
        title="Rollar va ruxsatlar"
        sub="Har bir rol qaysi bo'limlarni ko'rishi va o'zgartirishi mumkinligi."
        actions={
          <button type="button" className="btn btn-primary" onClick={() => setEdit(null)}>
            <Plus /> Yangi rol
          </button>
        }
      />
      <div className="grid-2">
        {roles.length === 0 && (
          <Panel>
            <Empty title="Rol yo'q" />
          </Panel>
        )}
        {roles.map((r) => {
          const perms = r.permissions || []
          const n = users.filter((u) => u.role_id === r.id).length
          return (
            <Panel
              key={r.id}
              title={
                <span className="row" style={{ gap: 8 }}>
                  {cap(r.name)} <Badge>{n} ta foydalanuvchi</Badge>
                </span>
              }
              actions={
                <>
                  <button type="button" className="btn btn-sm btn-ghost btn-icon" aria-label="Tahrirlash" onClick={() => setEdit(r)}>
                    <Pencil />
                  </button>
                  <button type="button" className="btn btn-sm btn-ghost btn-icon" aria-label="O'chirish" onClick={() => del(r)}>
                    <Trash2 />
                  </button>
                </>
              }
            >
              {perms.includes('*') ? (
                <p>Barcha bo&apos;limlarga to&apos;liq ruxsat ({ALL_PERMISSIONS.length - 3} ta bo&apos;lim).</p>
              ) : (
                <div className="chips">
                  {perms.map((k) => (
                    <span key={k} className="tag">
                      {label(k)}
                    </span>
                  ))}
                </div>
              )}
            </Panel>
          )
        })}
      </div>
      <RoleModal open={edit !== undefined} onClose={() => setEdit(undefined)} role={edit || null} />
    </div>
  )
}
