import { useMemo, useState } from 'react'
import { useTable, useById } from '../db/hooks.js'
import { useScope } from '../db/lookups.js'
import { PageHeader, Panel, Segmented, Ledger, Empty } from '../components/ui.jsx'
import { BarChart, HBars } from '../components/Charts.jsx'
import { paidByInvoice } from '../logic/finance.js'
import { attendanceStats } from '../logic/academic.js'
import { enumOptions } from '../db/schema.js'
import { today, monthStart, addMonths, addDays, tsDate } from '../lib/dates.js'
import { fmtMoney, fmtMoneyShort, fmtMonth, MONTHS_SHORT, cap, sum, pct } from '../lib/format.js'
import { LEAD_STATUSES } from '../logic/crm.js'

export default function Reports() {
  const { branchId, inBranch, groups, groupIds } = useScope()
  const payments = useTable('payments')
  const expenses = useTable('expenses')
  const salaries = useTable('salaries')
  const invoices = useTable('invoices')
  const enrollmentsList = useTable('enrollments')
  const enrollments = useById('enrollments')
  const employees = useById('employees')
  const lessons = useTable('lessons')
  const attendance = useTable('attendance')
  const leads = useTable('leads')
  const [months, setMonths] = useState(6)
  const T = today()

  const fin = useMemo(() => {
    const list = Array.from({ length: months }, (_, i) => monthStart(addMonths(T, i - months + 1)))
    return list.map((m) => {
      const key = m.slice(0, 7)
      const income = sum(payments.filter((p) => inBranch(p) && tsDate(p.paid_at).slice(0, 7) === key), 'amount')
      const exp = sum(expenses.filter((e) => inBranch(e) && e.expense_date.slice(0, 7) === key), 'amount')
      const sal = sum(salaries.filter((s) => s.period_month === m && (!branchId || employees.get(s.employee_id)?.branch_id === branchId)), 'total_amount')
      const billed = sum(invoices.filter((i) => i.period_month === m && groupIds.has(enrollments.get(i.enrollment_id)?.group_id)), 'total_amount')
      const joined = enrollmentsList.filter((e) => groupIds.has(e.group_id) && e.joined_at.slice(0, 7) === key && e.status !== 'sinov').length
      const left = enrollmentsList.filter((e) => groupIds.has(e.group_id) && e.status === 'chiqqan' && e.left_at?.slice(0, 7) === key).length
      return { m, income, exp, sal, profit: income - exp - sal, billed, joined, left }
    })
  }, [months, T, payments, expenses, salaries, invoices, enrollmentsList, enrollments, employees, inBranch, branchId, groupIds])

  const totals = {
    income: sum(fin, 'income'),
    exp: sum(fin, 'exp'),
    sal: sum(fin, 'sal'),
    profit: sum(fin, 'profit'),
  }

  const from = fin[0]?.m
  const byMethod = useMemo(
    () =>
      enumOptions('payments.method')
        .map((o) => ({ label: o.label, value: sum(payments.filter((p) => inBranch(p) && p.method === o.value && tsDate(p.paid_at) >= from), 'amount') }))
        .filter((x) => x.value > 0)
        .sort((a, b) => b.value - a.value),
    [payments, inBranch, from],
  )

  const debtByGroup = useMemo(() => {
    const paid = paidByInvoice(invoices, payments, enrollments)
    const m = new Map()
    for (const i of invoices) {
      const gid = enrollments.get(i.enrollment_id)?.group_id
      if (!groupIds.has(gid)) continue
      const rest = i.total_amount - (paid.get(i.id) || 0)
      if (rest > 0.004) m.set(gid, (m.get(gid) || 0) + rest)
    }
    const byId = new Map(groups.map((g) => [g.id, g]))
    return Array.from(m.entries())
      .map(([gid, v]) => ({ label: byId.get(gid)?.name || '—', value: v }))
      .sort((a, b) => b.value - a.value)
  }, [invoices, payments, enrollments, groups, groupIds])

  const attByGroup = useMemo(() => {
    const since = addDays(T, -30)
    const lessonGroup = new Map(lessons.filter((l) => l.lesson_date >= since && l.lesson_date <= T && groupIds.has(l.group_id)).map((l) => [l.id, l.group_id]))
    const m = new Map()
    for (const a of attendance) {
      const gid = lessonGroup.get(a.lesson_id)
      if (gid == null) continue
      if (!m.has(gid)) m.set(gid, [])
      m.get(gid).push(a)
    }
    const byId = new Map(groups.map((g) => [g.id, g]))
    return Array.from(m.entries())
      .map(([gid, list]) => ({ label: byId.get(gid)?.name || '—', value: attendanceStats(list).percent || 0 }))
      .sort((a, b) => a.value - b.value)
  }, [lessons, attendance, groups, groupIds, T])

  const funnel = useMemo(() => {
    const scoped = leads.filter(inBranch)
    const byStatus = LEAD_STATUSES.map((s) => ({ label: cap(s), value: scoped.filter((l) => l.status === s).length }))
    const bySource = enumOptions('leads.source').map((o) => {
      const list = scoped.filter((l) => l.source === o.value)
      return { label: o.label, value: list.length, conv: list.filter((l) => l.status === 'yozildi').length }
    })
    return { byStatus, bySource, total: scoped.length, converted: scoped.filter((l) => l.status === 'yozildi').length }
  }, [leads, inBranch])

  const labels = fin.map((f) => MONTHS_SHORT[Number(f.m.slice(5, 7)) - 1])

  return (
    <div className="stack">
      <PageHeader title="Hisobotlar" sub="Moliya, qarzdorlik, davomat va lidlar bo'yicha umumiy ko'rinish." actions={<Segmented value={months} onChange={setMonths} label="Davr" options={[{ value: 3, label: '3 oy' }, { value: 6, label: '6 oy' }, { value: 12, label: '12 oy' }]} />} />
      <Ledger
        items={[
          { label: `Tushum, ${months} oy`, value: `${fmtMoneyShort(totals.income)} so'm`, note: fmtMoney(totals.income) },
          { label: 'Xarajatlar', value: `${fmtMoneyShort(totals.exp)} so'm`, note: fmtMoney(totals.exp) },
          { label: 'Ish haqi (hisoblangan)', value: `${fmtMoneyShort(totals.sal)} so'm`, note: fmtMoney(totals.sal) },
          { label: 'Natija', value: `${fmtMoneyShort(totals.profit)} so'm`, note: fmtMoney(totals.profit), tone: totals.profit < 0 ? 'bad' : 'ok' },
        ]}
      />
      <Panel title="Oylar bo'yicha moliya">
        <BarChart
          labels={labels}
          ariaLabel="Oylar bo'yicha tushum, xarajat va ish haqi"
          series={[
            { name: 'Tushum', color: 'var(--series-1)', values: fin.map((f) => f.income) },
            { name: 'Xarajatlar', color: 'var(--series-2)', values: fin.map((f) => f.exp) },
            { name: 'Ish haqi', color: 'var(--series-3)', values: fin.map((f) => f.sal) },
          ]}
          tipFormat={fmtMoney}
          height={260}
        />
        <div className="table-wrap" style={{ marginTop: 14 }}>
          <table className="dt">
            <thead>
              <tr>
                <th>Oy</th>
                <th className="num">Hisoblangan</th>
                <th className="num">Tushum</th>
                <th className="num">Xarajatlar</th>
                <th className="num">Ish haqi</th>
                <th className="num">Natija</th>
                <th className="num">Yangi / ketgan o&apos;quvchi</th>
              </tr>
            </thead>
            <tbody>
              {fin.map((f) => (
                <tr key={f.m}>
                  <td className="strong">{fmtMonth(f.m)}</td>
                  <td className="num">{fmtMoney(f.billed)}</td>
                  <td className="num">{fmtMoney(f.income)}</td>
                  <td className="num">{fmtMoney(f.exp)}</td>
                  <td className="num">{fmtMoney(f.sal)}</td>
                  <td className={`num strong ${f.profit < 0 ? 'bad-text' : ''}`}>{fmtMoney(f.profit)}</td>
                  <td className="num">
                    +{f.joined} / −{f.left}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
      <div className="grid-2">
        <Panel title={`To'lov usullari (${fmtMonth(from)} dan)`}>{byMethod.length ? <HBars items={byMethod} format={fmtMoney} /> : <Empty title="To'lov yo'q" />}</Panel>
        <Panel title="Qarzdorlik guruhlar bo'yicha">{debtByGroup.length ? <HBars items={debtByGroup.slice(0, 12)} format={fmtMoney} color="var(--bad)" /> : <Empty title="Qarzdorlik yo'q" />}</Panel>
        <Panel title="Davomat, oxirgi 30 kun">{attByGroup.length ? <HBars items={attByGroup} format={(v) => `${v}%`} color="var(--series-3)" /> : <Empty title="Davomat ma'lumoti yo'q" />}</Panel>
        <Panel title={`Lidlar: ${funnel.total} ta, ${pct(funnel.converted, funnel.total)}% o'quvchiga aylangan`}>
          {funnel.total ? (
            <div className="stack" style={{ gap: 16 }}>
              <HBars items={funnel.byStatus} format={(v) => String(v)} />
              <div className="table-wrap">
                <table className="dt">
                  <thead>
                    <tr>
                      <th>Manba</th>
                      <th className="num">Lidlar</th>
                      <th className="num">Yozildi</th>
                      <th className="num">Konversiya</th>
                    </tr>
                  </thead>
                  <tbody>
                    {funnel.bySource
                      .filter((s) => s.value)
                      .map((s) => (
                        <tr key={s.label}>
                          <td>{s.label}</td>
                          <td className="num">{s.value}</td>
                          <td className="num">{s.conv}</td>
                          <td className="num">{pct(s.conv, s.value)}%</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <Empty title="Lid yo'q" />
          )}
        </Panel>
      </div>
      <p className="small muted">
        Tushum to&apos;lov qabul qilingan sana bo&apos;yicha, ish haqi esa hisoblangan oy bo&apos;yicha olinadi. Har bir to&apos;lov tafsiloti «To&apos;lovlar» bo&apos;limida.
      </p>
    </div>
  )
}
