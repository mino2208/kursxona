import { useMemo, useState } from 'react'
import { Plus, Pencil, Trash2, KeyRound } from 'lucide-react'
import { useTable, useById } from '../db/hooks.js'
import { useAuth } from '../context/Auth.jsx'
import { PageHeader, Panel, Badge, Person, Segmented, Empty } from '../components/ui.jsx'
import DataTable, { stop } from '../components/DataTable.jsx'
import { EntityModal } from '../components/Form.jsx'
import { useToast, useConfirm } from '../context/UI.jsx'
import { update, remove, transaction, DbError } from '../db/store.js'
import { createUser, setPassword, assertAdminRemains, validatePassword } from '../logic/auth.js'
import { fmtPhone, fmtDateTime, cap } from '../lib/format.js'

export default function Users() {
  const { user: me } = useAuth()
  const users = useTable('users')
  const roles = useTable('roles')
  const rolesById = useById('roles')
  const branchesList = useTable('branches')
  const branches = useById('branches')
  const employees = useTable('employees')
  const students = useTable('students')
  const [kind, setKind] = useState('staff')
  const [edit, setEdit] = useState(undefined)
  const [pw, setPw] = useState(null)
  const toast = useToast()
  const confirm = useConfirm()

  const linked = useMemo(() => {
    const m = new Map()
    for (const e of employees) m.set(e.user_id, { type: 'Xodim', to: `/employees/${e.id}` })
    for (const s of students) if (s.user_id) m.set(s.user_id, { type: "O'quvchi", to: `/students/${s.id}` })
    return m
  }, [employees, students])

  const isStudentRole = (r) => (r?.permissions || []).includes('cabinet') && !(r?.permissions || []).includes('*')
  const list = users.filter((u) => kind === 'all' || (kind === 'students' ? isStudentRole(rolesById.get(u.role_id)) : !isStudentRole(rolesById.get(u.role_id))))

  const del = async (u) => {
    if (u.id === me.id) {
      toast.error("O'zingizni o'chira olmaysiz")
      return
    }
    const ok = await confirm({ title: "Foydalanuvchini o'chirish", message: `${u.full_name} o'chiriladi. Tizimda amal bajargan bo'lsa, o'chirib bo'lmaydi — uni bloklang.`, confirmText: "O'chirish", danger: true })
    if (!ok) return
    try {
      transaction(() => {
        remove('users', u.id)
        assertAdminRemains()
      })
      toast.success("O'chirildi")
    } catch (e) {
      toast.error(e.message)
    }
  }

  const fields = [
    { name: 'full_name', label: 'F.I.Sh.', required: true, span: true, maxLength: 150 },
    { name: 'phone', label: 'Telefon (login)', type: 'phone', required: true },
    ...(edit === null ? [{ name: 'password', label: 'Parol', type: 'password', required: true, validate: (v) => validatePassword(v) }] : []),
    { name: 'role_id', label: 'Rol', type: 'select', required: true, options: roles.map((r) => ({ value: r.id, label: cap(r.name) })) },
    { name: 'branch_id', label: 'Asosiy filial', type: 'select', placeholder: 'Barcha filiallar', options: branchesList.map((b) => ({ value: b.id, label: b.name })), hint: "Rolida «barcha filiallar» ruxsati bo'lmasa, faqat shu filialni ko'radi" },
    { name: 'is_active', label: 'Faol', type: 'checkbox', checkLabel: 'Tizimga kira oladi' },
  ]

  const columns = [
    { key: 'full_name', label: 'Foydalanuvchi', primary: true, sortable: true, render: (u) => <Person name={u.full_name} sub={fmtPhone(u.phone)} /> },
    { key: 'phone', label: 'Telefon', hidden: true, csv: (u) => u.phone },
    { key: 'role', label: 'Rol', sortable: true, value: (u) => rolesById.get(u.role_id)?.name, render: (u) => cap(rolesById.get(u.role_id)?.name || '—') },
    { key: 'branch', label: 'Filial', value: (u) => branches.get(u.branch_id)?.name, render: (u) => branches.get(u.branch_id)?.name || 'Barchasi', hideSm: true },
    { key: 'linked', label: 'Bog‘langan', render: (u) => linked.get(u.id)?.type || '—', hideSm: true },
    { key: 'last_login_at', label: 'Oxirgi kirish', sortable: true, render: (u) => fmtDateTime(u.last_login_at), hideSm: true },
    { key: 'is_active', label: 'Holat', render: (u) => (u.is_active ? <Badge tone="ok">Faol</Badge> : <Badge tone="bad">Bloklangan</Badge>), csv: (u) => (u.is_active ? 'faol' : 'bloklangan') },
    {
      key: 'actions',
      label: '',
      csv: false,
      render: (u) => (
        <>
          <button type="button" className="btn btn-sm btn-ghost btn-icon" aria-label="Parolni o'zgartirish" title="Yangi parol" onClick={stop(() => setPw(u))}>
            <KeyRound />
          </button>
          <button type="button" className="btn btn-sm btn-ghost btn-icon" aria-label="Tahrirlash" onClick={stop(() => setEdit(u))}>
            <Pencil />
          </button>
          <button type="button" className="btn btn-sm btn-ghost btn-icon" aria-label="O'chirish" onClick={stop(() => del(u))}>
            <Trash2 />
          </button>
        </>
      ),
    },
  ]

  return (
    <div className="stack">
      <PageHeader
        title="Foydalanuvchilar"
        sub="Tizimga kirish hisoblari. Xodimlarni «Xodimlar» bo'limidan, o'quvchi kabinetini o'quvchi sahifasidan qo'shish qulayroq."
        actions={
          <button type="button" className="btn btn-primary" onClick={() => setEdit(null)}>
            <Plus /> Yangi foydalanuvchi
          </button>
        }
      />
      <Panel flush>
        <DataTable
          rows={list}
          columns={columns}
          search={(u) => `${u.full_name} ${u.phone}`}
          initialSort={{ key: 'full_name', dir: 1 }}
          onRowClick={(u) => setEdit(u)}
          exportName="foydalanuvchilar"
          toolbar={<Segmented value={kind} onChange={setKind} label="Turi" options={[{ value: 'staff', label: 'Xodimlar' }, { value: 'students', label: "O'quvchilar" }, { value: 'all', label: 'Hammasi' }]} />}
          empty={<Empty title="Foydalanuvchi yo'q" />}
        />
      </Panel>
      <EntityModal
        open={edit !== undefined}
        onClose={() => setEdit(undefined)}
        title={edit ? 'Foydalanuvchini tahrirlash' : 'Yangi foydalanuvchi'}
        fields={fields}
        initial={edit || { is_active: true }}
        onSubmit={(v) =>
          transaction(() => {
            if (!edit) return createUser(v)
            if (edit.id === me.id && !v.is_active) throw new DbError("O'zingizni bloklay olmaysiz", { field: 'is_active' })
            const r = update('users', edit.id, { full_name: v.full_name, phone: v.phone, role_id: v.role_id, branch_id: v.branch_id, is_active: v.is_active })
            assertAdminRemains()
            return r
          })
        }
        successText="Saqlandi"
      />
      <EntityModal
        open={!!pw}
        onClose={() => setPw(null)}
        title={`Yangi parol: ${pw?.full_name || ''}`}
        fields={[
          { name: 'password', label: 'Yangi parol', type: 'password', required: true, validate: (v) => validatePassword(v) },
          { name: 'password2', label: 'Takrorlang', type: 'password', required: true, validate: (v, all) => (v !== all.password ? 'Parollar mos emas' : null) },
        ]}
        initial={{}}
        onSubmit={(v) => setPassword(pw.id, v.password)}
        successText="Parol o'zgartirildi"
      />
    </div>
  )
}
