import { useMemo, useState } from 'react'
import { Plus, Send, Check, Trash2, MessageSquare, BellRing } from 'lucide-react'
import { useTable, useById, useSettings } from '../db/hooks.js'
import { useScope } from '../db/lookups.js'
import { PageHeader, Panel, StatusBadge, Segmented, Empty, Banner } from '../components/ui.jsx'
import DataTable, { stop } from '../components/DataTable.jsx'
import { EntityModal } from '../components/Form.jsx'
import { useToast, useConfirm } from '../context/UI.jsx'
import { exec, deleteRow, sendTelegramViaServer } from '../db/actions.js'
import { SERVER_MODE } from '../lib/mode.js'
import { sendTelegram, smsLink, recipientOf, debtReminderText, isBotToken } from '../logic/crm.js'
import { enumOptions, enumLabel } from '../db/schema.js'
import { fmtPhone, fmtDateTime, fmtMoney } from '../lib/format.js'

const TEMPLATES = (settings) => [
  { value: 'debt', label: "Qarzdorlik haqida eslatma" },
  { value: 'cancel', label: 'Dars bekor qilindi', text: `Assalomu alaykum! Bugungi dars bekor qilindi. Keyingi dars jadval bo'yicha bo'ladi. ${settings.centerName || ''}`.trim() },
  { value: 'absent', label: 'Darsga kelmadi', text: `Assalomu alaykum! Farzandingiz bugungi darsga kelmadi. Iltimos, sababini ma'lum qiling. ${settings.centerName || ''}`.trim() },
  { value: 'birthday', label: "Tug'ilgan kun tabrigi", text: `Tug'ilgan kuningiz bilan chin qalbdan tabriklaymiz! Bilim yo'lida omad tilaymiz. ${settings.centerName || ''}`.trim() },
  { value: 'meeting', label: "Ota-onalar yig'ilishi", text: `Hurmatli ota-ona! Shanba kuni soat 11:00 da ota-onalar yig'ilishi bo'ladi. Ishtirokingizni so'raymiz. ${settings.centerName || ''}`.trim() },
]

/** Xabar yozish. preset: { kind: 'student'|'parent'|'user', id } */
export function NotifyModal({ open, onClose, preset = null }) {
  const students = useTable('students')
  const parents = useTable('parents')
  const users = useTable('users')
  const studentsById = useById('students')
  const settings = useSettings()
  const { studentVisible } = useScope()
  const templates = TEMPLATES(settings)

  const fields = [
    preset ? null : { name: 'kind', label: 'Kimga', type: 'select', required: true, placeholder: false, options: [{ value: 'student', label: "O'quvchiga" }, { value: 'parent', label: 'Ota-onaga' }, { value: 'user', label: 'Xodimga' }], onChange: (v, values, set) => set('target', null) },
    preset
      ? null
      : {
          name: 'target',
          label: 'Qabul qiluvchi',
          type: 'combo',
          required: true,
          span: true,
          options: (v) =>
            v.kind === 'parent'
              ? parents.map((p) => ({ value: p.id, label: p.full_name, sub: `${fmtPhone(p.phone)}${p.telegram_id ? ', Telegram' : ''}` }))
              : v.kind === 'user'
                ? users.filter((u) => u.is_active).map((u) => ({ value: u.id, label: u.full_name, sub: fmtPhone(u.phone) }))
                : students.filter(studentVisible).map((s) => ({ value: s.id, label: s.full_name, sub: `${fmtPhone(s.phone)}${s.user_id ? ', kabinet bor' : ''}` })),
        },
    { name: 'channel', label: 'Kanal', type: 'select', required: true, placeholder: false, options: enumOptions('notifications.channel'), hint: (v) => (v.channel === 'push' ? "Ilova ichida: qabul qiluvchi tizimga kirganda qo'ng'iroqcha belgisida ko'radi" : v.channel === 'telegram' ? "Faqat Telegram chat ID si bor ota-onaga; bot tokeni Sozlamalarda" : 'Telefoningizdagi SMS ilovasi orqali yuboriladi') },
    {
      name: 'template',
      label: 'Shablon',
      type: 'select',
      placeholder: 'Shablonsiz',
      options: templates.map((t) => ({ value: t.value, label: t.label })),
      onChange: (v, values, set) => {
        if (v === 'debt') {
          const sid = (preset?.kind === 'student' && preset.id) || (values.kind === 'student' && values.target)
          const s = sid ? studentsById.get(sid) : null
          set('message', s && s.balance < 0 ? debtReminderText(s, -s.balance) : `Hurmatli o'quvchi! ${settings.centerName || 'Markaz'}da to'lanmagan summa bor. Iltimos, to'lovni amalga oshiring.`)
        } else {
          const t = templates.find((x) => x.value === v)
          if (t?.text) set('message', t.text)
        }
      },
    },
    { name: 'message', label: 'Matn', type: 'textarea', required: true, span: true, rows: 4, validate: (v) => (v && v.length > 1000 ? 'Matn 1000 belgidan oshmasin' : null) },
  ].filter(Boolean)

  return (
    <EntityModal
      open={open}
      onClose={onClose}
      title="Xabar yozish"
      fields={fields}
      initial={{ kind: preset?.kind || 'student', target: preset?.id || null, channel: preset?.kind === 'user' ? 'push' : 'sms' }}
      onSubmit={(v) => {
        const kind = preset?.kind || v.kind
        const id = preset?.id || v.target
        return exec('notifications.create', { user_id: kind === 'user' ? id : null, student_id: kind === 'student' ? id : null, parent_id: kind === 'parent' ? id : null, channel: v.channel, message: v.message })
      }}
      successText="Xabar navbatga qo'shildi"
      submitText="Saqlash"
    />
  )
}

export default function Notifications() {
  const notifications = useTable('notifications')
  const students = useById('students')
  const parents = useById('parents')
  const users = useById('users')
  const studentsList = useTable('students')
  const settings = useSettings()
  const { studentVisible } = useScope()
  const toast = useToast()
  const confirm = useConfirm()
  const [status, setStatus] = useState('navbatda')
  const [add, setAdd] = useState(false)
  const [busy, setBusy] = useState(false)
  const maps = useMemo(() => ({ students, parents, users }), [students, parents, users])

  const list = notifications.filter((n) => status === 'all' || n.status === status).sort((a, b) => b.id - a.id)

  const contact = (n) => {
    const r = recipientOf(n, maps)
    return r.person
  }

  const mark = (n, status) => exec('notifications.mark', { id: n.id, status })

  const sendOne = async (n) => {
    const p = contact(n)
    if (n.channel === 'telegram' && SERVER_MODE) {
      // Server rejimida token brauzerga berilmaydi — xabarni server yuboradi va holatini belgilaydi
      try {
        await sendTelegramViaServer(n.id)
        return true
      } catch (e) {
        toast.error(e.message)
        return false
      }
    }
    try {
      return await sendLocal(n, p)
    } catch (e) {
      toast.error(e.message)
      return false
    }
  }

  const sendLocal = async (n, p) => {
    if (n.channel === 'telegram') {
      if (!isBotToken(settings.telegramToken)) {
        toast.error('Telegram bot tokeni kiritilmagan — Sozlamalar bo‘limida kiriting')
        return false
      }
      if (!p?.telegram_id) {
        await mark(n, 'xato')
        toast.error(`${p?.full_name || 'Qabul qiluvchi'}: Telegram chat ID yo'q`)
        return false
      }
      try {
        await sendTelegram(settings.telegramToken, p.telegram_id, n.message)
        await mark(n, 'yuborildi')
        return true
      } catch (e) {
        await mark(n, 'xato')
        toast.error(`Telegram: ${e.message}`)
        return false
      }
    }
    if (n.channel === 'sms') {
      if (p?.phone) window.location.href = smsLink(p.phone, n.message)
      await mark(n, 'yuborildi')
      return true
    }
    await mark(n, 'yuborildi')
    return true
  }

  const sendAllTelegram = async () => {
    const queue = notifications.filter((n) => n.status === 'navbatda' && n.channel === 'telegram')
    if (!queue.length) return
    setBusy(true)
    let ok = 0
    for (const n of queue) if (await sendOne(n)) ok++
    setBusy(false)
    toast.success(`Telegram: ${ok} ta yuborildi${queue.length - ok ? `, ${queue.length - ok} ta xato` : ''}`)
  }

  const debtors = studentsList.filter((s) => studentVisible(s) && s.balance < 0)
  const reminders = async () => {
    const ok = await confirm({ title: 'Qarzdorlarga eslatma', message: `${debtors.length} ta qarzdor o'quvchi uchun eslatma navbatga qo'shiladi (Telegram ID si bor ota-onaga Telegram orqali, qolganlarga SMS). Jami qarz: ${fmtMoney(-debtors.reduce((a, s) => a + s.balance, 0))}.`, confirmText: 'Navbatga qo‘shish' })
    if (!ok) return
    try {
      const n = await exec('notifications.debtReminders', { studentIds: debtors.map((s) => s.id) })
      toast.success(`${n} ta eslatma navbatga qo'shildi`)
      setStatus('navbatda')
    } catch (e) {
      toast.error(e.message)
    }
  }

  const del = async (n) => {
    const ok = await confirm({ title: "Xabarni o'chirish", message: "Xabar ro'yxatdan o'chiriladi.", confirmText: "O'chirish", danger: true })
    if (!ok) return
    try {
      await deleteRow('notifications', n.id)
    } catch (e) {
      toast.error(e.message)
    }
  }

  const columns = [
    {
      key: 'to',
      label: 'Kimga',
      primary: true,
      value: (n) => contact(n)?.full_name,
      render: (n) => {
        const r = recipientOf(n, maps)
        return (
          <span>
            <b>{r.person?.full_name || '—'}</b>
            <span className="muted small" style={{ display: 'block' }}>
              {r.kind}
              {r.person?.phone ? `, ${fmtPhone(r.person.phone)}` : ''}
            </span>
          </span>
        )
      },
    },
    { key: 'channel', label: 'Kanal', render: (n) => enumLabel('notifications.channel', n.channel), csv: (n) => n.channel },
    { key: 'message', label: 'Matn', render: (n) => <span style={{ display: 'block', maxWidth: 420, whiteSpace: 'pre-wrap' }}>{n.message.length > 140 ? n.message.slice(0, 140) + '…' : n.message}</span>, csv: (n) => n.message },
    { key: 'status', label: 'Holat', render: (n) => (<span><StatusBadge value={n.status} />{n.sent_at && <span className="muted small" style={{ display: 'block' }}>{fmtDateTime(n.sent_at)}</span>}</span>), csv: (n) => n.status },
    {
      key: 'actions',
      label: '',
      csv: false,
      render: (n) => (
        <>
          {n.status !== 'yuborildi' && n.channel !== 'push' && (
            <button type="button" className="btn btn-sm" onClick={stop(() => sendOne(n))} title={n.channel === 'sms' ? 'SMS ilovasini ochadi' : 'Telegram orqali yuborish'}>
              {n.channel === 'sms' ? <MessageSquare /> : <Send />} Yuborish
            </button>
          )}
          {n.status !== 'yuborildi' && (
            <button type="button" className="btn btn-sm btn-ghost btn-icon" aria-label="Yuborildi deb belgilash" title="Yuborildi deb belgilash" onClick={stop(() => mark(n, 'yuborildi').catch((e) => toast.error(e.message)))}>
              <Check />
            </button>
          )}
          <button type="button" className="btn btn-sm btn-ghost btn-icon" aria-label="O'chirish" onClick={stop(() => del(n))}>
            <Trash2 />
          </button>
        </>
      ),
    },
  ]

  const queued = notifications.filter((n) => n.status === 'navbatda')

  return (
    <div className="stack">
      <PageHeader
        title="Xabarnomalar"
        sub="SMS, Telegram va ilova ichidagi xabarlar navbati."
        actions={
          <>
            <button type="button" className="btn" onClick={reminders} disabled={!debtors.length}>
              <BellRing /> Qarzdorlarga eslatma ({debtors.length})
            </button>
            <button type="button" className="btn btn-primary" onClick={() => setAdd(true)}>
              <Plus /> Xabar yozish
            </button>
          </>
        }
      />
      {!isBotToken(settings.telegramToken) && !settings.telegramConfigured && queued.some((n) => n.channel === 'telegram') && (
        <Banner>Navbatda Telegram xabarlari bor, lekin bot tokeni kiritilmagan. Sozlamalar → Telegram bot bo&apos;limida kiriting yoki xabarni qo&apos;lda yuborib, «yuborildi» deb belgilang.</Banner>
      )}
      <Panel flush>
        <DataTable
          rows={list}
          columns={columns}
          search={(n) => `${contact(n)?.full_name || ''} ${n.message}`}
          initialSort={null}
          rowKey={(n) => n.id}
          exportName="xabarnomalar"
          toolbar={
            <>
              <Segmented value={status} onChange={setStatus} label="Holat" options={[{ value: 'navbatda', label: `Navbatda (${queued.length})` }, { value: 'yuborildi', label: 'Yuborilgan' }, { value: 'xato', label: 'Xato' }, { value: 'all', label: 'Hammasi' }]} />
              <span className="spacer" />
              {queued.some((n) => n.channel === 'telegram') && (
                <button type="button" className="btn btn-sm" onClick={sendAllTelegram} disabled={busy}>
                  <Send /> {busy ? 'Yuborilmoqda…' : 'Telegram navbatini yuborish'}
                </button>
              )}
            </>
          }
          empty={<Empty title={status === 'navbatda' ? "Navbatda xabar yo'q" : "Xabar yo'q"} />}
        />
      </Panel>
      <NotifyModal open={add} onClose={() => setAdd(false)} />
    </div>
  )
}
