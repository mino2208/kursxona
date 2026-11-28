import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronLeft, ChevronRight, Calculator, Pencil, Trash2, Check, Undo2 } from 'lucide-react'
import { useTable, useById } from '../db/hooks.js'
import { useScope, useEmployeeNames } from '../db/lookups.js'
import { PageHeader, Panel, Ledger, StatusBadge, Empty } from '../components/ui.jsx'
import DataTable, { stop } from '../components/DataTable.jsx'
import { EntityModal } from '../components/Form.jsx'
import { useToast, useConfirm } from '../context/UI.jsx'
import { exec, deleteRow } from '../db/actions.js'
import { calcSalaryBase, SALARY_TYPES } from '../logic/salary.js'
import { today, monthStart, addMonths } from '../lib/dates.js'
import { fmtMoney, fmtMonth, fmtDateTime, sum, cap } from '../lib/format.js'

export default function Salaries() {
  const { branchId } = useScope()
  const salaries = useTable('salaries')
  const employees = useById('employees')
  const lessons = useTable('lessons')
  const payments = useTable('payments')
  const names = useEmployeeNames()
  const toast = useToast()
  const confirm = useConfirm()
  const [period, setPeriod] = useState(monthStart(addMonths(today(), -1)))
  const [edit, setEdit] = useState(null)

  const list = useMemo(
    () =>
      salaries
        .filter((s) => s.period_month === period && (!branchId || employees.get(s.employee_id)?.branch_id === branchId))
        .map((s) => {
          const e = employees.get(s.employee_id)
          return { ...s, e, basis: e ? calcSalaryBase(e, period).basis : '' }
        }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [salaries, period, branchId, employees, lessons, payments],
  )

  const calc = async () => {
    const paidN = list.filter((s) => s.status === "to'langan").length
    const ok = await confirm({
      title: `${fmtMonth(period)} ish haqini hisoblash`,
      message: `Faol xodimlar uchun ish haqi hisoblanadi: belgilangan oylik, guruhlar tushumidan foiz yoki o'tilgan soatlar bo'yicha. Bonus va jarimalar saqlanadi.${paidN ? ` To'langan ${paidN} ta yozuv o'zgarmaydi.` : ''}`,
      confirmText: 'Hisoblash',
    })
    if (!ok) return
    try {
      const r = await exec('salaries.generate', { period, branchId })
      toast.success(`${r.created} ta yangi, ${r.updated} ta yangilandi`)
    } catch (e) {
      toast.error(e.message)
    }
  }

  const pay = async (s) => {
    try {
      await exec('salaries.pay', { id: s.id })
      toast.success(`${names.get(s.employee_id)}: to'landi`)
    } catch (e) {
      toast.error(e.message)
    }
  }
  const unpay = async (s) => {
    const ok = await confirm({ title: "To'lovni bekor qilish", message: "Ish haqi yana «hisoblangan» holatiga qaytadi.", confirmText: 'Qaytarish' })
    if (!ok) return
    try {
      await exec('salaries.unpay', { id: s.id })
    } catch (e) {
      toast.error(e.message)
    }
  }
  const del = async (s) => {
    const ok = await confirm({ title: "Yozuvni o'chirish", message: `${names.get(s.employee_id)}: ${fmtMonth(s.period_month)} ish haqi yozuvi o'chiriladi.`, confirmText: "O'chirish", danger: true })
    if (!ok) return
    try {
      await deleteRow('salaries', s.id)
      toast.success("O'chirildi")
    } catch (e) {
      toast.error(e.message)
    }
  }

  const columns = [
    { key: 'employee', label: 'Xodim', primary: true, sortable: true, value: (s) => names.get(s.employee_id), render: (s) => (<span className="nowrap"><Link to={`/employees/${s.employee_id}`} onClick={(e) => e.stopPropagation()}><b>{names.get(s.employee_id)}</b></Link><span className="muted small" style={{ display: 'block' }}>{cap(s.e?.position || '')}</span></span>) },
    { key: 'type', label: 'Hisoblash usuli', render: (s) => (<span>{SALARY_TYPES[s.e?.salary_type] || '—'}<span className="muted small" style={{ display: 'block' }}>{s.basis}</span></span>), csv: (s) => `${SALARY_TYPES[s.e?.salary_type] || ''}: ${s.basis}` },
    { key: 'base_amount', label: 'Asosiy', align: 'right', sortable: true, render: (s) => fmtMoney(s.base_amount) },
    { key: 'bonus', label: 'Bonus', align: 'right', render: (s) => (s.bonus ? <span className="ok-text">+{fmtMoney(s.bonus)}</span> : '—') },
    { key: 'penalty', label: 'Jarima', align: 'right', render: (s) => (s.penalty ? <span className="bad-text">−{fmtMoney(s.penalty)}</span> : '—') },
    { key: 'total_amount', label: 'Jami', align: 'right', sortable: true, render: (s) => <b>{fmtMoney(s.total_amount)}</b> },
    { key: 'status', label: 'Holat', render: (s) => (<span><StatusBadge value={s.status} />{s.paid_at && <span className="muted small" style={{ display: 'block' }}>{fmtDateTime(s.paid_at)}</span>}</span>), csv: (s) => s.status },
    {
      key: 'actions',
      label: '',
      csv: false,
      render: (s) =>
        s.status === "to'langan" ? (
          <button type="button" className="btn btn-sm btn-ghost" onClick={stop(() => unpay(s))}>
            <Undo2 /> Qaytarish
          </button>
        ) : (
          <>
            <button type="button" className="btn btn-sm" onClick={stop(() => pay(s))}>
              <Check /> To&apos;landi
            </button>
            <button type="button" className="btn btn-sm btn-ghost btn-icon" aria-label="Bonus va jarima" onClick={stop(() => setEdit(s))}>
              <Pencil />
            </button>
            <button type="button" className="btn btn-sm btn-ghost btn-icon" aria-label="O'chirish" onClick={stop(() => del(s))}>
              <Trash2 />
            </button>
          </>
        ),
    },
  ]

  const total = sum(list, 'total_amount')
  const paid = sum(list.filter((s) => s.status === "to'langan"), 'total_amount')

  return (
    <div className="stack">
      <PageHeader
        title="Ish haqi"
        sub="Xodimlar ish haqi: belgilangan oylik, guruh tushumidan foiz yoki o'tilgan dars soatlari bo'yicha."
        actions={
          <button type="button" className="btn btn-primary" onClick={calc}>
            <Calculator /> Hisoblash
          </button>
        }
      />
      <div className="row">
        <button type="button" className="btn btn-icon" aria-label="Oldingi oy" onClick={() => setPeriod(addMonths(period, -1))}>
          <ChevronLeft />
        </button>
        <input className="input" type="month" value={period.slice(0, 7)} onChange={(e) => e.target.value && setPeriod(e.target.value + '-01')} style={{ width: 180 }} aria-label="Oy" />
        <button type="button" className="btn btn-icon" aria-label="Keyingi oy" onClick={() => setPeriod(addMonths(period, 1))}>
          <ChevronRight />
        </button>
        <b style={{ marginLeft: 6 }}>{fmtMonth(period)}</b>
      </div>
      <Ledger
        items={[
          { label: 'Jami ish haqi', value: fmtMoney(total), note: `${list.length} ta xodim` },
          { label: "To'langan", value: fmtMoney(paid) },
          { label: "To'lanishi kerak", value: fmtMoney(total - paid), tone: total - paid > 0 ? 'warn' : null },
        ]}
      />
      <Panel flush>
        <DataTable
          rows={list}
          columns={columns}
          search={(s) => names.get(s.employee_id)}
          initialSort={{ key: 'employee', dir: 1 }}
          exportName={`ish-haqi-${period.slice(0, 7)}`}
          empty={
            <Empty title={`${fmtMonth(period)} uchun ish haqi hisoblanmagan`} action={<button type="button" className="btn btn-primary" onClick={calc}>Hisoblash</button>}>
              Oy tugagach hisoblash tavsiya etiladi — foiz va soatbay ish haqi o&apos;sha oyning to&apos;lovlari va darslariga bog&apos;liq.
            </Empty>
          }
        />
      </Panel>
      <EntityModal
        open={!!edit}
        onClose={() => setEdit(null)}
        title={`${names.get(edit?.employee_id) || ''}: bonus va jarima`}
        fields={[
          { name: 'bonus', label: 'Bonus', type: 'money', min: 0 },
          { name: 'penalty', label: 'Jarima', type: 'money', min: 0 },
        ]}
        initial={edit ? { bonus: edit.bonus, penalty: edit.penalty } : {}}
        intro={edit && <div className="form-note">Asosiy summa: <b>{fmtMoney(edit.base_amount)}</b>. Jami = asosiy + bonus − jarima.</div>}
        onSubmit={(v) => exec('salaries.update', { id: edit.id, bonus: v.bonus || 0, penalty: v.penalty || 0 })}
        successText="Saqlandi"
      />
    </div>
  )
}
