import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { CheckCircle2, Printer } from 'lucide-react'
import Modal from '../components/Modal.jsx'
import { Field, Combo, MoneyInput, SelectInput, DateTimeInput, TextArea } from '../components/Form.jsx'
import { Segmented } from '../components/ui.jsx'
import { useTable, useById } from '../db/hooks.js'
import { useScope } from '../db/lookups.js'
import { unpaidInvoices } from '../logic/finance.js'
import { exec } from '../db/actions.js'
import { enumOptions } from '../db/schema.js'
import { fmtMoney, fmtMonth, fmtPhone } from '../lib/format.js'

const nowIso = () => new Date().toISOString()
const isFuture = (ts) => new Date(ts).getTime() > Date.now() + 5 * 60000

export default function PaymentModal({ open, onClose, studentId = null, invoiceId = null, onSaved }) {
  const { studentVisible, branchId } = useScope()
  const students = useTable('students')
  const groups = useById('groups')
  const enrollments = useById('enrollments')
  const invoicesTable = useTable('invoices')
  const paymentsTable = useTable('payments')

  const [sid, setSid] = useState(studentId)
  const [amount, setAmount] = useState('')
  const [method, setMethod] = useState('naqd')
  const [invoice, setInvoice] = useState('auto')
  const [paidAt, setPaidAt] = useState(nowIso)
  const [comment, setComment] = useState('')
  const [errors, setErrors] = useState({})
  const [error, setError] = useState(null)
  const [saved, setSaved] = useState(null)
  // Saqlanayotganda qayta bosish ikkinchi to'lovni yaratmasin
  const [busy, setBusy] = useState(false)

  // Summani taklif qilish: tanlangan hisob qoldig'i yoki umumiy qarz
  const suggest = (studentIdArg, inv) => {
    if (!studentIdArg) return ''
    const list = unpaidInvoices(studentIdArg)
    if (inv !== 'auto' && inv !== 'advance') {
      const one = list.find((i) => String(i.id) === String(inv))
      return one ? one.remaining : ''
    }
    if (inv === 'advance') return ''
    const d = list.reduce((a, i) => a + i.remaining, 0)
    return d > 0 ? Math.round(d) : ''
  }

  // Oyna ochilganda boshlang'ich holat
  const [wasOpen, setWasOpen] = useState(false)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) {
      const inv = invoiceId ? String(invoiceId) : 'auto'
      setSid(studentId)
      setMethod('naqd')
      setInvoice(inv)
      setPaidAt(nowIso())
      setComment('')
      setErrors({})
      setError(null)
      setSaved(null)
      setAmount(suggest(studentId, inv))
    }
  }

  const studentOptions = useMemo(
    () =>
      students
        .filter((s) => studentVisible(s) && (s.status !== 'ketgan' || s.id === sid || s.balance < 0))
        .map((s) => ({ value: s.id, label: s.full_name, sub: `${fmtPhone(s.phone)}${s.balance < 0 ? `, qarz ${fmtMoney(-s.balance)}` : ''}` }))
        .sort((a, b) => a.label.localeCompare(b.label)),
    [students, studentVisible, sid],
  )
  const student = students.find((s) => s.id === sid) || null
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const unpaid = useMemo(() => (sid ? unpaidInvoices(sid) : []), [sid, invoicesTable, paymentsTable])
  const debt = unpaid.reduce((a, i) => a + i.remaining, 0)

  const invLabel = (i) => {
    const e = enrollments.get(i.enrollment_id)
    const g = e && groups.get(e.group_id)
    return `${fmtMonth(i.period_month)}, ${g?.name || '—'} — qoldiq ${fmtMoney(i.remaining)}`
  }

  const submit = async (e) => {
    e.preventDefault()
    if (busy) return
    const errs = {}
    if (!sid) errs.student = "O'quvchini tanlang"
    if (!(Number(amount) > 0)) errs.amount = 'Summani kiriting'
    if (!paidAt) errs.paidAt = 'Vaqtni kiriting'
    else if (isFuture(paidAt)) errs.paidAt = "Kelajakdagi vaqt bo'lmasin"
    setErrors(errs)
    if (Object.keys(errs).length) return
    setBusy(true)
    try {
      const p = await exec('payments.receive', {
        student_id: sid,
        amount: Number(amount),
        method,
        invoice: invoice === 'advance' ? null : invoice === 'auto' ? 'auto' : Number(invoice),
        paid_at: paidAt,
        comment,
        branch_id: branchId || student?.branch_id,
      })
      setSaved(p)
      onSaved?.(p)
    } catch (ex) {
      setError(ex.message)
    } finally {
      setBusy(false)
    }
  }

  if (saved) {
    return (
      <Modal
        open={open}
        onClose={onClose}
        title="To'lov qabul qilindi"
        size="sm"
        footer={
          <>
            <Link className="btn" to={`/payments/${saved.id}`} onClick={onClose}>
              <Printer /> Chek
            </Link>
            <button type="button" className="btn btn-primary" onClick={onClose} autoFocus>
              Tayyor
            </button>
          </>
        }
      >
        <div className="row" style={{ gap: 12 }}>
          <CheckCircle2 style={{ color: 'var(--ok)', width: 28, height: 28 }} />
          <div>
            <div className="callout-number">{fmtMoney(saved.amount)}</div>
            <div className="muted">{student?.full_name}</div>
          </div>
        </div>
        <div className="form-note">
          Yangi balans: <b className={student?.balance < 0 ? 'bad-text' : 'ok-text'}>{fmtMoney(student?.balance ?? 0)}</b>
        </div>
      </Modal>
    )
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="To'lov qabul qilish"
      onSubmit={submit}
      busy={busy}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose} disabled={busy}>
            Bekor qilish
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? 'Saqlanmoqda…' : "To'lovni saqlash"}
          </button>
        </>
      }
    >
      {error && <div className="form-error">{error}</div>}
      <Field label="O'quvchi" required error={errors.student}>
        <Combo
          value={sid}
          onChange={(v) => {
            setSid(v)
            setInvoice('auto')
            setAmount(suggest(v, 'auto'))
            setErrors((x) => ({ ...x, student: null }))
          }}
          options={studentOptions}
          placeholder="O'quvchini tanlang"
          invalid={!!errors.student}
          disabled={!!studentId}
        />
      </Field>
      {student && (
        <div className="form-note">
          Balans: <b className={student.balance < 0 ? 'bad-text' : 'ok-text'}>{fmtMoney(student.balance)}</b>
          {unpaid.length > 0 && <> — {unpaid.length} ta to&apos;lanmagan hisob, jami {fmtMoney(debt)}</>}
        </div>
      )}
      <div className="form-grid">
        <Field label="Qaysi hisob uchun" span>
          <SelectInput
            value={invoice}
            onChange={(v) => {
              const inv = v ?? 'auto'
              setInvoice(inv)
              setAmount(suggest(sid, inv))
            }}
            placeholder={false}
            options={[
              { value: 'auto', label: 'Avtomatik — eng eski qarzdan boshlab' },
              ...unpaid.map((i) => ({ value: String(i.id), label: invLabel(i) })),
              { value: 'advance', label: 'Avans (keyingi oylar uchun)' },
            ]}
          />
        </Field>
        <Field label="Summa" required error={errors.amount}>
          <MoneyInput value={amount} onChange={(v) => { setAmount(v); setErrors((x) => ({ ...x, amount: null })) }} invalid={!!errors.amount} />
        </Field>
        <Field label="To'langan vaqt" required error={errors.paidAt}>
          <DateTimeInput value={paidAt} onChange={setPaidAt} invalid={!!errors.paidAt} />
        </Field>
        <Field label="To'lov usuli" span>
          <Segmented options={enumOptions('payments.method')} value={method} onChange={setMethod} label="To'lov usuli" />
        </Field>
        <Field label="Izoh" span>
          <TextArea value={comment} onChange={setComment} rows={2} placeholder="Masalan: chegirma bilan, ota-onasi to'ladi" />
        </Field>
      </div>
    </Modal>
  )
}
