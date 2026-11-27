import { Link, useParams, useNavigate } from 'react-router-dom'
import { Printer } from 'lucide-react'
import { useRecord, useSettings, useById } from '../db/hooks.js'
import { useAuth } from '../context/Auth.jsx'
import { Empty, PageHeader } from '../components/ui.jsx'
import { enumLabel } from '../db/schema.js'
import { fmtMoney, fmtDateTime, fmtMonth, fmtPhone } from '../lib/format.js'

export default function Receipt() {
  const { id } = useParams()
  const p = useRecord('payments', id)
  const student = useRecord('students', p?.student_id)
  const invoice = useRecord('invoices', p?.invoice_id)
  const enrollments = useById('enrollments')
  const groups = useById('groups')
  const branch = useRecord('branches', p?.branch_id)
  const cashier = useRecord('users', p?.received_by)
  const settings = useSettings()
  const { can, student: me } = useAuth()
  const navigate = useNavigate()

  const allowed = p && (can('payments') || can('students') || (me && me.id === p.student_id))
  if (!p || !student || !allowed) return <Empty title="To'lov topilmadi" />
  const group = invoice ? groups.get(enrollments.get(invoice.enrollment_id)?.group_id) : null

  return (
    <div className="stack">
      <div className="no-print">
        <PageHeader
          title={`Chek №${p.id}`}
          actions={
            <>
              <button type="button" className="btn" onClick={() => (window.history.length > 1 ? navigate(-1) : navigate(can('payments') ? '/payments' : '/'))}>
                Orqaga
              </button>
              {can('students') && (
                <Link className="btn" to={`/students/${student.id}`}>
                  O&apos;quvchi sahifasi
                </Link>
              )}
              <button type="button" className="btn btn-primary" onClick={() => window.print()}>
                <Printer /> Chop etish
              </button>
            </>
          }
        />
      </div>
      <div className="receipt">
        <h2>{settings.centerName || 'Kursxona'}</h2>
        <p className="center small muted" style={{ marginTop: 4 }}>
          {[branch?.name, branch?.address || settings.address, settings.phone].filter(Boolean).join(', ')}
        </p>
        <div className="receipt-rows">
          <div>
            <span>Chek raqami</span>
            <b>№{p.id}</b>
          </div>
          <div>
            <span>Sana</span>
            <b>{fmtDateTime(p.paid_at)}</b>
          </div>
          <div>
            <span>O&apos;quvchi</span>
            <b>{student.full_name}</b>
          </div>
          <div>
            <span>Telefon</span>
            <b>{fmtPhone(student.phone)}</b>
          </div>
          <div>
            <span>To&apos;lov maqsadi</span>
            <b>{invoice ? `${fmtMonth(invoice.period_month)}, ${group?.name || ''}` : 'Avans'}</b>
          </div>
          <div>
            <span>To&apos;lov usuli</span>
            <b>{enumLabel('payments.method', p.method)}</b>
          </div>
          <div>
            <span>Qabul qildi</span>
            <b>{cashier?.full_name || '—'}</b>
          </div>
          {p.comment && (
            <div>
              <span>Izoh</span>
              <b>{p.comment}</b>
            </div>
          )}
        </div>
        <div className="center muted small">To&apos;langan summa</div>
        <div className="receipt-total">{fmtMoney(p.amount)}</div>
        <p className="center small muted" style={{ marginTop: 10 }}>
          Joriy balans: {fmtMoney(student.balance)}
        </p>
        {settings.receiptNote && (
          <p className="center small" style={{ marginTop: 14 }}>
            {settings.receiptNote}
          </p>
        )}
      </div>
    </div>
  )
}
