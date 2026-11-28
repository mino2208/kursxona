import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Wallet, Printer, Trash2 } from 'lucide-react'
import { useTable, useById } from '../db/hooks.js'
import { useScope } from '../db/lookups.js'
import { PageHeader, Panel, Segmented, Ledger, Badge, Empty } from '../components/ui.jsx'
import DataTable, { stop } from '../components/DataTable.jsx'
import { SelectInput, DateInput } from '../components/Form.jsx'
import PaymentModal from '../forms/PaymentModal.jsx'
import { useToast, useConfirm } from '../context/UI.jsx'
import { exec } from '../db/actions.js'
import { enumOptions, enumLabel } from '../db/schema.js'
import { today, addDays, weekStart, monthStart, monthEnd, addMonths, tsDate } from '../lib/dates.js'
import { fmtMoney, fmtDateTime, fmtMonth, sum } from '../lib/format.js'

export default function Payments() {
  const { inBranch } = useScope()
  const payments = useTable('payments')
  const students = useById('students')
  const invoices = useById('invoices')
  const enrollments = useById('enrollments')
  const groups = useById('groups')
  const users = useById('users')
  const navigate = useNavigate()
  const toast = useToast()
  const confirm = useConfirm()
  const [period, setPeriod] = useState('month')
  const [from, setFrom] = useState(monthStart(today()))
  const [to, setTo] = useState(today())
  const [method, setMethod] = useState(null)
  const [open, setOpen] = useState(false)
  const T = today()

  const range = useMemo(() => {
    switch (period) {
      case 'today':
        return [T, T]
      case 'week':
        return [weekStart(T), addDays(weekStart(T), 6)]
      case 'month':
        return [monthStart(T), monthEnd(T)]
      case 'prev': {
        const p = addMonths(monthStart(T), -1)
        return [p, monthEnd(p)]
      }
      case 'custom':
        return [from, to]
      default:
        return ['0000-01-01', '9999-12-31']
    }
  }, [period, T, from, to])

  const list = useMemo(
    () =>
      payments.filter((p) => {
        const d = tsDate(p.paid_at)
        return inBranch(p) && d >= range[0] && d <= range[1] && (!method || p.method === method)
      }),
    [payments, inBranch, range, method],
  )

  const byMethod = enumOptions('payments.method')
    .map((m) => ({ ...m, total: sum(list.filter((p) => p.method === m.value), 'amount') }))
    .filter((m) => m.total > 0)

  const del = async (p) => {
    const ok = await confirm({ title: "To'lovni o'chirish", message: `${students.get(p.student_id)?.full_name}: ${fmtMoney(p.amount)} to'lov o'chiriladi va balans qayta hisoblanadi.`, confirmText: "O'chirish", danger: true })
    if (!ok) return
    try {
      await exec('payments.delete', { id: p.id })
      toast.success("To'lov o'chirildi")
    } catch (e) {
      toast.error(e.message)
    }
  }

  const invLabel = (p) => {
    const i = invoices.get(p.invoice_id)
    if (!i) return null
    const g = groups.get(enrollments.get(i.enrollment_id)?.group_id)
    return `${fmtMonth(i.period_month)}, ${g?.name || ''}`
  }

  const columns = [
    { key: 'paid_at', label: 'Vaqt', sortable: true, render: (p) => fmtDateTime(p.paid_at) },
    { key: 'student', label: "O'quvchi", primary: true, sortable: true, value: (p) => students.get(p.student_id)?.full_name, render: (p) => <Link to={`/students/${p.student_id}`} onClick={(e) => e.stopPropagation()}><b>{students.get(p.student_id)?.full_name}</b></Link> },
    { key: 'amount', label: 'Summa', align: 'right', sortable: true, render: (p) => <b>{fmtMoney(p.amount)}</b> },
    { key: 'method', label: 'Usul', sortable: true, render: (p) => enumLabel('payments.method', p.method) },
    { key: 'invoice', label: 'Hisob', value: invLabel, render: (p) => invLabel(p) || <Badge>Avans</Badge>, csv: (p) => invLabel(p) || 'Avans' },
    { key: 'received_by', label: 'Qabul qildi', value: (p) => users.get(p.received_by)?.full_name, render: (p) => users.get(p.received_by)?.full_name || '—', hideSm: true },
    { key: 'comment', label: 'Izoh', render: (p) => p.comment || '—', hideSm: true },
    { key: 'actions', label: '', csv: false, render: (p) => (<><Link className="btn btn-sm btn-ghost btn-icon" to={`/payments/${p.id}`} aria-label="Chek" onClick={(e) => e.stopPropagation()}><Printer /></Link><button type="button" className="btn btn-sm btn-ghost btn-icon" aria-label="O'chirish" onClick={stop(() => del(p))}><Trash2 /></button></>) },
  ]

  return (
    <div className="stack">
      <PageHeader
        title="To'lovlar"
        sub="Qabul qilingan to'lovlar. To'lov avtomatik ravishda eng eski qarzni yopadi."
        actions={
          <button type="button" className="btn btn-primary" onClick={() => setOpen(true)}>
            <Wallet /> To&apos;lov qabul qilish
          </button>
        }
      />
      <Ledger
        items={[
          { label: 'Jami tushum', value: fmtMoney(sum(list, 'amount')), note: `${list.length} ta to'lov` },
          ...byMethod.map((m) => ({ label: m.label, value: fmtMoney(m.total) })),
        ]}
      />
      <Panel flush>
        <DataTable
          rows={list}
          columns={columns}
          search={(p) => `${students.get(p.student_id)?.full_name} ${students.get(p.student_id)?.phone} ${p.comment || ''}`}
          searchPlaceholder="O'quvchi ismi yoki telefoni…"
          initialSort={{ key: 'paid_at', dir: -1 }}
          onRowClick={(p) => navigate(`/payments/${p.id}`)}
          exportName="tolovlar"
          toolbar={
            <>
              <Segmented
                value={period}
                onChange={setPeriod}
                label="Davr"
                options={[
                  { value: 'today', label: 'Bugun' },
                  { value: 'week', label: 'Shu hafta' },
                  { value: 'month', label: 'Shu oy' },
                  { value: 'prev', label: "O'tgan oy" },
                  { value: 'custom', label: 'Oraliq' },
                  { value: 'all', label: 'Hammasi' },
                ]}
              />
              {period === 'custom' && (
                <>
                  <DateInput value={from} onChange={(v) => v && setFrom(v)} aria-label="Boshlanish" style={{ width: 160 }} />
                  <DateInput value={to} onChange={(v) => v && setTo(v)} aria-label="Tugash" style={{ width: 160 }} />
                </>
              )}
              <SelectInput value={method} onChange={setMethod} placeholder="Barcha usullar" options={enumOptions('payments.method')} aria-label="Usul" />
            </>
          }
          empty={<Empty title="Bu davrda to'lov yo'q" />}
        />
      </Panel>
      <PaymentModal open={open} onClose={() => setOpen(false)} />
    </div>
  )
}
