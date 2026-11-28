import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronLeft, ChevronRight, FilePlus2, Pencil, Trash2, Wallet } from 'lucide-react'
import { useTable, useById, useSettings } from '../db/hooks.js'
import { useAuth } from '../context/Auth.jsx'
import { useScope } from '../db/lookups.js'
import { PageHeader, Panel, Ledger, StatusBadge, Badge, Empty, Segmented } from '../components/ui.jsx'
import DataTable, { stop } from '../components/DataTable.jsx'
import Modal from '../components/Modal.jsx'
import { EntityModal, SelectInput, Checkbox, Field, NumberInput } from '../components/Form.jsx'
import PaymentModal from '../forms/PaymentModal.jsx'
import { useToast, useConfirm } from '../context/UI.jsx'
import { paidByInvoice, planInvoices } from '../logic/finance.js'
import { exec } from '../db/actions.js'
import { today, monthStart, addMonths } from '../lib/dates.js'
import { fmtMoney, fmtMonth, fmtDate, sum } from '../lib/format.js'

function GenerateModal({ open, onClose, period, branchId }) {
  const settings = useSettings()
  const toast = useToast()
  const [prorate, setProrate] = useState(true)
  const [dueDay, setDueDay] = useState(String(settings.dueDay || 10))
  const [prevOpen, setPrevOpen] = useState(false)
  if (open !== prevOpen) {
    setPrevOpen(open)
    if (open) {
      setProrate(true)
      setDueDay(String(settings.dueDay || 10))
    }
  }
  const { plan, skipped } = useMemo(() => (open ? planInvoices(period, { branchId, prorate }) : { plan: [], skipped: 0 }), [open, period, branchId, prorate])
  const run = async () => {
    const d = Number(dueDay)
    if (!Number.isInteger(d) || d < 1 || d > 28) {
      toast.error("To'lov kuni 1 dan 28 gacha bo'lsin")
      return
    }
    try {
      const r = await exec('invoices.generate', { period, branchId, prorate, dueDay: d })
      toast.success(`${r.created} ta hisob yaratildi, jami ${fmtMoney(r.total)}`)
      onClose()
    } catch (e) {
      toast.error(e.message)
    }
  }
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`${fmtMonth(period)} uchun hisoblar`}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            Bekor qilish
          </button>
          <button type="button" className="btn btn-primary" onClick={run} disabled={!plan.length}>
            {plan.length ? `${plan.length} ta hisob yaratish` : 'Yaratiladigan hisob yo‘q'}
          </button>
        </>
      }
    >
      <p>
        Faol o&apos;quvchilarga guruh narxi bo&apos;yicha oylik hisob yoziladi. Chegirmalar avtomatik qo&apos;llanadi, sinov darsidagi va muzlatilgan o&apos;quvchilarga hisob yozilmaydi.
      </p>
      <div className="form-grid">
        <Field label="To'lov muddati (oyning kuni)">
          <NumberInput value={dueDay} onChange={setDueDay} />
        </Field>
        <Field label="Oy o'rtasida qo'shilganlar">
          <Checkbox checked={prorate} onChange={setProrate} label="Kunlar bo'yicha hisoblash" />
        </Field>
      </div>
      {period > monthStart(today()) && (
        <div className="banner">Bu kelgusi oy. Hisob yaratilgach, summa o&apos;quvchilar balansida darhol qarz bo&apos;lib ko&apos;rinadi. Odatda hisoblar oy boshida yaratiladi.</div>
      )}
      <div className="form-note">
        Yangi: <b>{plan.length}</b> ta, jami <b>{fmtMoney(sum(plan, 'total'))}</b>
        {skipped > 0 && <> — {skipped} tasi uchun hisob allaqachon bor (takrorlanmaydi)</>}
      </div>
      {plan.length > 0 && (
        <div className="table-wrap" style={{ maxHeight: 260, overflowY: 'auto', border: '1px solid var(--line-2)', borderRadius: 8 }}>
          <table className="dt">
            <tbody>
              {plan.slice(0, 200).map((p) => (
                <tr key={p.enrollment.id}>
                  <td>{p.group.name}</td>
                  <td className="small muted">{p.days < p.full ? `${p.days}/${p.full} kun` : 'to‘liq oy'}</td>
                  <td className="num">{fmtMoney(p.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Modal>
  )
}

export default function Invoices() {
  const { can } = useAuth()
  const { groupIds, branchId } = useScope()
  const invoices = useTable('invoices')
  const payments = useTable('payments')
  const enrollments = useById('enrollments')
  const students = useById('students')
  const groups = useById('groups')
  const toast = useToast()
  const confirm = useConfirm()
  const [period, setPeriod] = useState(monthStart(today()))
  const [status, setStatus] = useState('all')
  const [group, setGroup] = useState(null)
  const [gen, setGen] = useState(false)
  const [edit, setEdit] = useState(null)
  const [pay, setPay] = useState(null)
  const T = today()

  const paid = useMemo(() => paidByInvoice(invoices, payments, enrollments), [invoices, payments, enrollments])
  const monthRows = useMemo(
    () =>
      invoices
        .filter((i) => i.period_month === period)
        .map((i) => {
          const e = enrollments.get(i.enrollment_id)
          return { ...i, e, s: students.get(e?.student_id), g: groups.get(e?.group_id), paid: paid.get(i.id) || 0 }
        })
        .filter((i) => i.g && groupIds.has(i.g.id)),
    [invoices, period, enrollments, students, groups, paid, groupIds],
  )
  const list = monthRows.filter((i) => (status === 'all' || i.status === status || (status === 'overdue' && i.status !== "to'langan" && i.due_date && i.due_date < T)) && (!group || i.g.id === group))

  const total = sum(monthRows, 'total_amount')
  const paidTotal = sum(monthRows, 'paid')

  const del = async (i) => {
    const ok = await confirm({ title: "Hisobni o'chirish", message: `${i.s?.full_name}: ${fmtMonth(i.period_month)} uchun ${fmtMoney(i.total_amount)} hisob o'chiriladi.`, confirmText: "O'chirish", danger: true })
    if (!ok) return
    try {
      await exec('invoices.delete', { id: i.id })
      toast.success("Hisob o'chirildi")
    } catch (e) {
      toast.error(e.message)
    }
  }

  const columns = [
    { key: 'student', label: "O'quvchi", primary: true, sortable: true, value: (i) => i.s?.full_name, render: (i) => <Link to={`/students/${i.s?.id}`} onClick={(e) => e.stopPropagation()}><b>{i.s?.full_name}</b></Link> },
    { key: 'group', label: 'Guruh', sortable: true, value: (i) => i.g?.name, render: (i) => i.g?.name },
    { key: 'amount', label: 'Summa', align: 'right', render: (i) => fmtMoney(i.amount) },
    { key: 'discount_amount', label: 'Chegirma', align: 'right', render: (i) => (i.discount_amount ? fmtMoney(i.discount_amount) : '—') },
    { key: 'total_amount', label: 'Jami', align: 'right', sortable: true, render: (i) => <b>{fmtMoney(i.total_amount)}</b> },
    { key: 'paid', label: "To'langan", align: 'right', sortable: true, render: (i) => fmtMoney(i.paid) },
    { key: 'rest', label: 'Qoldiq', align: 'right', sortable: true, value: (i) => i.total_amount - i.paid, render: (i) => { const r = i.total_amount - i.paid; return <span className={r > 0 ? 'bad-text strong' : ''}>{fmtMoney(r)}</span> } },
    { key: 'due_date', label: 'Muddat', sortable: true, render: (i) => (<span>{fmtDate(i.due_date)}{i.status !== "to'langan" && i.due_date && i.due_date < T && <> <Badge tone="bad">o&apos;tgan</Badge></>}</span>), hideSm: true },
    { key: 'status', label: 'Holat', sortable: true, render: (i) => <StatusBadge value={i.status} /> },
    {
      key: 'actions',
      label: '',
      csv: false,
      render: (i) => (
        <>
          {can('payments') && i.total_amount - i.paid > 0 && (
            <button type="button" className="btn btn-sm" onClick={stop(() => setPay(i))}>
              <Wallet /> To&apos;lov
            </button>
          )}
          <button type="button" className="btn btn-sm btn-ghost btn-icon" aria-label="Tahrirlash" onClick={stop(() => setEdit(i))}>
            <Pencil />
          </button>
          <button type="button" className="btn btn-sm btn-ghost btn-icon" aria-label="O'chirish" onClick={stop(() => del(i))}>
            <Trash2 />
          </button>
        </>
      ),
    },
  ]

  return (
    <div className="stack">
      <PageHeader
        title="Oylik hisoblar"
        sub="Har oy o'quvchilarga yoziladigan to'lov hisoblari. To'lovlar shu hisoblarni yopadi, qolgani qarz bo'ladi."
        actions={
          <button type="button" className="btn btn-primary" onClick={() => setGen(true)}>
            <FilePlus2 /> Hisoblarni yaratish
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
          { label: 'Hisoblangan', value: fmtMoney(total), note: `${monthRows.length} ta hisob` },
          { label: "To'langan", value: fmtMoney(paidTotal), note: total ? `${Math.round((paidTotal / total) * 100)}% yig'ildi` : null },
          { label: 'Qoldiq (qarz)', value: fmtMoney(total - paidTotal), tone: total - paidTotal > 0 ? 'bad' : null },
          { label: "To'lanmagan / qisman", value: `${monthRows.filter((i) => i.status === "to'lanmagan").length} / ${monthRows.filter((i) => i.status === 'qisman').length}` },
        ]}
      />
      <Panel flush>
        <DataTable
          rows={list}
          columns={columns}
          search={(i) => `${i.s?.full_name} ${i.s?.phone} ${i.g?.name}`}
          initialSort={{ key: 'student', dir: 1 }}
          exportName={`hisoblar-${period.slice(0, 7)}`}
          toolbar={
            <>
              <Segmented value={status} onChange={setStatus} label="Holat" options={[{ value: 'all', label: 'Hammasi' }, { value: "to'lanmagan", label: "To'lanmagan" }, { value: 'qisman', label: 'Qisman' }, { value: "to'langan", label: "To'langan" }, { value: 'overdue', label: "Muddati o'tgan" }]} />
              <SelectInput value={group} onChange={setGroup} placeholder="Barcha guruhlar" options={Array.from(new Map(monthRows.map((i) => [i.g.id, i.g])).values()).map((g) => ({ value: g.id, label: g.name }))} aria-label="Guruh" />
            </>
          }
          empty={
            <Empty title={monthRows.length ? 'Filtr bo‘yicha hisob yo‘q' : `${fmtMonth(period)} uchun hisob yaratilmagan`} action={!monthRows.length && <button type="button" className="btn btn-primary" onClick={() => setGen(true)}>Hisoblarni yaratish</button>}>
              {!monthRows.length && "Oy boshida «Hisoblarni yaratish» tugmasini bosing — faol o'quvchilarga guruh narxi bo'yicha hisob yoziladi."}
            </Empty>
          }
        />
      </Panel>
      <GenerateModal open={gen} onClose={() => setGen(false)} period={period} branchId={branchId} />
      <EntityModal
        open={!!edit}
        onClose={() => setEdit(null)}
        title={`Hisob: ${edit?.s?.full_name || ''}, ${edit ? fmtMonth(edit.period_month) : ''}`}
        fields={[
          { name: 'amount', label: 'Summa', type: 'money', required: true, min: 0 },
          { name: 'discount_amount', label: 'Chegirma', type: 'money', min: 0, validate: (v, all) => (Number(v || 0) > Number(all.amount || 0) ? "Summadan katta bo'lmasin" : null) },
          { name: 'due_date', label: "To'lov muddati", type: 'date' },
        ]}
        initial={edit ? { amount: edit.amount, discount_amount: edit.discount_amount, due_date: edit.due_date } : {}}
        onSubmit={(v) => exec('invoices.update', { id: edit.id, amount: v.amount, discount_amount: v.discount_amount || 0, due_date: v.due_date })}
        successText="Hisob saqlandi"
      />
      <PaymentModal open={!!pay} onClose={() => setPay(null)} studentId={pay?.s?.id ?? null} invoiceId={pay?.id ?? null} />
    </div>
  )
}
