import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Plus, Pencil, Trash2, Phone } from 'lucide-react'
import { useTable, useById } from '../db/hooks.js'
import { useScope } from '../db/lookups.js'
import { PageHeader, Panel, Badge, Empty } from '../components/ui.jsx'
import DataTable, { stop } from '../components/DataTable.jsx'
import { EntityModal } from '../components/Form.jsx'
import { useToast, useConfirm } from '../context/UI.jsx'
import { insert, update, remove, transaction } from '../db/store.js'
import { fmtPhone } from '../lib/format.js'

export default function Parents() {
  const parents = useTable('parents')
  const links = useTable('student_parents')
  const studentsList = useTable('students')
  const students = useById('students')
  const { studentVisible, branchId } = useScope()
  const [edit, setEdit] = useState(undefined)
  const toast = useToast()
  const confirm = useConfirm()

  const children = useMemo(() => {
    const m = new Map()
    for (const l of links) {
      if (!m.has(l.parent_id)) m.set(l.parent_id, [])
      const s = students.get(l.student_id)
      if (s) m.get(l.parent_id).push({ s, relation: l.relation })
    }
    return m
  }, [links, students])

  const list = useMemo(
    () => parents.filter((p) => !branchId || (children.get(p.id) || []).some((c) => studentVisible(c.s)) || !(children.get(p.id) || []).length),
    [parents, children, branchId, studentVisible],
  )

  const del = async (p) => {
    const ok = await confirm({ title: "Ota-onani o'chirish", message: `${p.full_name} o'chiriladi va farzandlaridan ajratiladi.`, confirmText: "O'chirish", danger: true })
    if (!ok) return
    try {
      remove('parents', p.id)
      toast.success("O'chirildi")
    } catch (e) {
      toast.error(e.message)
    }
  }

  const fields = [
    { name: 'full_name', label: 'F.I.Sh.', required: true, span: true, maxLength: 150 },
    { name: 'phone', label: 'Telefon', type: 'phone', required: true },
    { name: 'telegram_id', label: 'Telegram chat ID', type: 'number', hint: 'Bot orqali xabar yuborish uchun. Ota-ona botga /start yozgach, chat ID ni oling.' },
    ...(edit === null
      ? [
          { name: 'student_id', label: 'Farzandi', type: 'combo', options: studentsList.filter(studentVisible).map((s) => ({ value: s.id, label: s.full_name, sub: fmtPhone(s.phone) })) },
          { name: 'relation', label: 'Kimi', type: 'select', options: ['ota', 'ona', 'aka', 'opa', 'buvi', 'bobo', 'vasiy'].map((x) => ({ value: x, label: x })), show: (v) => !!v.student_id },
        ]
      : []),
  ]

  const columns = [
    { key: 'full_name', label: 'Ota-ona', primary: true, sortable: true, render: (p) => <b>{p.full_name}</b> },
    { key: 'phone', label: 'Telefon', render: (p) => <a href={`tel:${p.phone}`} onClick={(e) => e.stopPropagation()}>{fmtPhone(p.phone)}</a>, csv: (p) => p.phone },
    { key: 'telegram_id', label: 'Telegram', render: (p) => (p.telegram_id ? <Badge tone="ok">Ulangan</Badge> : <span className="muted">—</span>), csv: (p) => p.telegram_id || '' },
    {
      key: 'children',
      label: 'Farzandlari',
      render: (p) => {
        const c = children.get(p.id) || []
        if (!c.length) return <span className="muted">—</span>
        return (
          <span className="row" style={{ gap: 4 }}>
            {c.map(({ s, relation }) => (
              <Link key={s.id} to={`/students/${s.id}`} className="tag" onClick={(e) => e.stopPropagation()}>
                {s.full_name}
                {relation ? ` (${relation})` : ''}
              </Link>
            ))}
          </span>
        )
      },
      csv: (p) => (children.get(p.id) || []).map((c) => c.s.full_name).join(', '),
    },
    {
      key: 'actions',
      label: '',
      csv: false,
      render: (p) => (
        <>
          <a className="btn btn-sm btn-ghost btn-icon" href={`tel:${p.phone}`} aria-label="Qo'ng'iroq" onClick={(e) => e.stopPropagation()}>
            <Phone />
          </a>
          <button type="button" className="btn btn-sm btn-ghost btn-icon" aria-label="Tahrirlash" onClick={stop(() => setEdit(p))}>
            <Pencil />
          </button>
          <button type="button" className="btn btn-sm btn-ghost btn-icon" aria-label="O'chirish" onClick={stop(() => del(p))}>
            <Trash2 />
          </button>
        </>
      ),
    },
  ]

  return (
    <div className="stack">
      <PageHeader
        title="Ota-onalar"
        sub="Ota-onalar kontaktlari. Farzandga bog'lash o'quvchi sahifasida ham mumkin."
        actions={
          <button type="button" className="btn btn-primary" onClick={() => setEdit(null)}>
            <Plus /> Ota-ona qo&apos;shish
          </button>
        }
      />
      <Panel flush>
        <DataTable
          rows={list}
          columns={columns}
          search={(p) => `${p.full_name} ${p.phone} ${(children.get(p.id) || []).map((c) => c.s.full_name).join(' ')}`}
          searchPlaceholder="Ism, telefon yoki farzand ismi…"
          initialSort={{ key: 'full_name', dir: 1 }}
          onRowClick={(p) => setEdit(p)}
          exportName="ota-onalar"
          empty={<Empty title="Ota-onalar kiritilmagan" />}
        />
      </Panel>
      <EntityModal
        open={edit !== undefined}
        onClose={() => setEdit(undefined)}
        title={edit ? 'Ota-onani tahrirlash' : "Ota-ona qo'shish"}
        fields={fields}
        initial={edit || { relation: 'ona' }}
        onSubmit={(v) =>
          transaction(() => {
            const data = { full_name: v.full_name, phone: v.phone, telegram_id: v.telegram_id }
            if (edit) return update('parents', edit.id, data)
            const p = insert('parents', data)
            if (v.student_id) insert('student_parents', { student_id: v.student_id, parent_id: p.id, relation: v.relation })
            return p
          })
        }
        successText="Saqlandi"
      />
    </div>
  )
}
