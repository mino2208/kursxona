import { useMemo, useState } from 'react'
import { Plus, Pencil, Trash2, ChevronLeft, ChevronRight } from 'lucide-react'
import { useTable, useById } from '../db/hooks.js'
import { useAuth } from '../context/Auth.jsx'
import { useScope } from '../db/lookups.js'
import { PageHeader, Panel, Tabs, Ledger, Empty } from '../components/ui.jsx'
import DataTable, { stop } from '../components/DataTable.jsx'
import { EntityModal, SelectInput } from '../components/Form.jsx'
import { HBars } from '../components/Charts.jsx'
import { useToast, useConfirm } from '../context/UI.jsx'
import { insert, update, remove } from '../db/store.js'
import { today, monthStart, addMonths } from '../lib/dates.js'
import { fmtMoney, fmtDate, fmtMonth, sum } from '../lib/format.js'

export default function Expenses() {
  const { user, branchId: myBranch } = useAuth()
  const { inBranch } = useScope()
  const expenses = useTable('expenses')
  const categoriesList = useTable('expense_categories')
  const categories = useById('expense_categories')
  const branchesList = useTable('branches')
  const branches = useById('branches')
  const users = useById('users')
  const toast = useToast()
  const confirm = useConfirm()
  const [tab, setTab] = useState('list')
  const [period, setPeriod] = useState(monthStart(today()))
  const [allTime, setAllTime] = useState(false)
  const [cat, setCat] = useState(null)
  const [edit, setEdit] = useState(undefined)
  const [editCat, setEditCat] = useState(undefined)

  const list = useMemo(
    () => expenses.filter((e) => inBranch(e) && (allTime || e.expense_date.slice(0, 7) === period.slice(0, 7)) && (!cat || e.category_id === cat)),
    [expenses, inBranch, allTime, period, cat],
  )
  const byCat = useMemo(() => {
    const m = new Map()
    for (const e of list) m.set(e.category_id, (m.get(e.category_id) || 0) + e.amount)
    return Array.from(m.entries())
      .map(([id, v]) => ({ label: categories.get(id)?.name || '—', value: v }))
      .sort((a, b) => b.value - a.value)
  }, [list, categories])

  const del = async (table, row, text) => {
    const ok = await confirm({ title: "O'chirish", message: text, confirmText: "O'chirish", danger: true })
    if (!ok) return
    try {
      remove(table, row.id)
      toast.success("O'chirildi")
    } catch (e) {
      toast.error(e.message)
    }
  }

  const fields = [
    { name: 'category_id', label: 'Turi', type: 'select', required: true, options: categoriesList.map((c) => ({ value: c.id, label: c.name })) },
    { name: 'amount', label: 'Summa', type: 'money', required: true, min: 1 },
    { name: 'expense_date', label: 'Sana', type: 'date', required: true, maxDate: today() },
    { name: 'branch_id', label: 'Filial', type: 'select', required: true, options: branchesList.map((b) => ({ value: b.id, label: b.name })) },
    { name: 'description', label: 'Izoh', type: 'textarea', span: true, rows: 2 },
  ]

  const columns = [
    { key: 'expense_date', label: 'Sana', sortable: true, render: (e) => fmtDate(e.expense_date) },
    { key: 'category', label: 'Turi', primary: true, sortable: true, value: (e) => categories.get(e.category_id)?.name, render: (e) => <b>{categories.get(e.category_id)?.name}</b> },
    { key: 'amount', label: 'Summa', align: 'right', sortable: true, render: (e) => fmtMoney(e.amount) },
    { key: 'branch', label: 'Filial', value: (e) => branches.get(e.branch_id)?.name, render: (e) => branches.get(e.branch_id)?.name, hideSm: true },
    { key: 'description', label: 'Izoh', render: (e) => e.description || '—' },
    { key: 'created_by', label: 'Kiritgan', value: (e) => users.get(e.created_by)?.full_name, render: (e) => users.get(e.created_by)?.full_name || '—', hideSm: true },
    { key: 'actions', label: '', csv: false, render: (e) => (<><button type="button" className="btn btn-sm btn-ghost btn-icon" aria-label="Tahrirlash" onClick={stop(() => setEdit(e))}><Pencil /></button><button type="button" className="btn btn-sm btn-ghost btn-icon" aria-label="O'chirish" onClick={stop(() => del('expenses', e, `${fmtMoney(e.amount)} xarajat o'chiriladi.`))}><Trash2 /></button></>) },
  ]
  const catCols = [
    { key: 'name', label: 'Xarajat turi', primary: true, sortable: true, render: (c) => <b>{c.name}</b> },
    { key: 'count', label: 'Yozuvlar', align: 'right', render: (c) => expenses.filter((e) => e.category_id === c.id).length },
    { key: 'actions', label: '', csv: false, render: (c) => (<><button type="button" className="btn btn-sm btn-ghost btn-icon" aria-label="Tahrirlash" onClick={stop(() => setEditCat(c))}><Pencil /></button><button type="button" className="btn btn-sm btn-ghost btn-icon" aria-label="O'chirish" onClick={stop(() => del('expense_categories', c, `«${c.name}» turi o'chiriladi.`))}><Trash2 /></button></>) },
  ]

  return (
    <div className="stack">
      <PageHeader
        title="Xarajatlar"
        sub="Ijara, kommunal, reklama va boshqa xarajatlar. Ish haqi alohida bo'limda yuritiladi."
        actions={
          tab === 'list' ? (
            <button type="button" className="btn btn-primary" onClick={() => setEdit(null)}>
              <Plus /> Xarajat qo&apos;shish
            </button>
          ) : (
            <button type="button" className="btn btn-primary" onClick={() => setEditCat(null)}>
              <Plus /> Yangi tur
            </button>
          )
        }
      />
      <div>
        <Tabs tabs={[{ value: 'list', label: 'Xarajatlar' }, { value: 'cats', label: 'Xarajat turlari', count: categoriesList.length }]} value={tab} onChange={setTab} />
        {tab === 'list' ? (
          <div className="stack">
            <div className="row">
              <button type="button" className="btn btn-icon" aria-label="Oldingi oy" onClick={() => { setAllTime(false); setPeriod(addMonths(period, -1)) }}>
                <ChevronLeft />
              </button>
              <input className="input" type="month" value={period.slice(0, 7)} onChange={(e) => { if (e.target.value) { setAllTime(false); setPeriod(e.target.value + '-01') } }} style={{ width: 180 }} aria-label="Oy" disabled={allTime} />
              <button type="button" className="btn btn-icon" aria-label="Keyingi oy" onClick={() => { setAllTime(false); setPeriod(addMonths(period, 1)) }}>
                <ChevronRight />
              </button>
              <button type="button" className={`btn ${allTime ? 'btn-primary' : ''}`} onClick={() => setAllTime((x) => !x)} aria-pressed={allTime}>
                Barcha vaqt
              </button>
            </div>
            <div className="grid-main">
              <Panel flush>
                <DataTable
                  rows={list}
                  columns={columns}
                  search={(e) => `${categories.get(e.category_id)?.name} ${e.description || ''}`}
                  initialSort={{ key: 'expense_date', dir: -1 }}
                  onRowClick={(e) => setEdit(e)}
                  exportName="xarajatlar"
                  toolbar={<SelectInput value={cat} onChange={setCat} placeholder="Barcha turlar" options={categoriesList.map((c) => ({ value: c.id, label: c.name }))} aria-label="Turi" />}
                  empty={<Empty title="Xarajat yo'q" />}
                  footer={
                    list.length > 0 && (
                      <tr>
                        <td>Jami</td>
                        <td />
                        <td className="num">{fmtMoney(sum(list, 'amount'))}</td>
                        <td colSpan={4} />
                      </tr>
                    )
                  }
                />
              </Panel>
              <div className="stack">
                <Ledger items={[{ label: allTime ? 'Jami xarajat' : `${fmtMonth(period)} xarajati`, value: fmtMoney(sum(list, 'amount')), note: `${list.length} ta yozuv` }]} />
                <Panel title="Turlar bo'yicha">{byCat.length ? <HBars items={byCat} color="var(--series-2)" /> : <Empty title="Ma'lumot yo'q" />}</Panel>
              </div>
            </div>
          </div>
        ) : (
          <Panel flush>
            <DataTable rows={categoriesList} columns={catCols} initialSort={{ key: 'name', dir: 1 }} onRowClick={(c) => setEditCat(c)} empty={<Empty title="Xarajat turi yo'q" />} />
          </Panel>
        )}
      </div>
      <EntityModal
        open={edit !== undefined}
        onClose={() => setEdit(undefined)}
        title={edit ? 'Xarajatni tahrirlash' : "Xarajat qo'shish"}
        fields={fields}
        initial={edit || { expense_date: today(), branch_id: myBranch || branchesList[0]?.id, category_id: categoriesList[0]?.id }}
        onSubmit={(v) => (edit ? update('expenses', edit.id, v) : insert('expenses', { ...v, created_by: user.id }))}
        successText="Saqlandi"
      />
      <EntityModal
        open={editCat !== undefined}
        onClose={() => setEditCat(undefined)}
        title={editCat ? 'Xarajat turini tahrirlash' : 'Yangi xarajat turi'}
        fields={[{ name: 'name', label: 'Nomi', required: true, span: true, maxLength: 100 }]}
        initial={editCat || {}}
        onSubmit={(v) => (editCat ? update('expense_categories', editCat.id, v) : insert('expense_categories', v))}
        successText="Saqlandi"
      />
    </div>
  )
}
