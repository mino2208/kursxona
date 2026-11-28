import { useRef, useState } from 'react'
import { Download, Upload, Database, RefreshCw, Trash2, Send } from 'lucide-react'
import { useSettings, usePersistStatus, useMeta } from '../db/hooks.js'
import { useAuth } from '../context/Auth.jsx'
import { PageHeader, Panel, KV, Badge } from '../components/ui.jsx'
import { useForm, FormFields, validateFields, cleanValues, Field, TextInput } from '../components/Form.jsx'
import Modal from '../components/Modal.jsx'
import { useToast, useConfirm } from '../context/UI.jsx'
import { exportData, importData, replaceState, emptyState, getState, storageEstimate } from '../db/store.js'
import { exec } from '../db/actions.js'
import { SERVER_MODE } from '../lib/mode.js'
import { seedDemo } from '../db/seed.js'
import { fullSQL } from '../db/sql.js'
import { TABLES } from '../db/schema.js'
import { isBotToken } from '../logic/crm.js'
import { downloadText } from '../lib/download.js'
import { today } from '../lib/dates.js'
import { fmtNum, fmtDateTime } from '../lib/format.js'

const BACKENDS = { server: 'Server (PostgreSQL)', indexeddb: 'IndexedDB (brauzer bazasi)', localstorage: 'localStorage', memory: 'Vaqtinchalik xotira (saqlanmaydi)' }

export default function Settings() {
  const settings = useSettings()
  const meta = useMeta()
  const status = usePersistStatus()
  const { logout } = useAuth()
  const toast = useToast()
  const confirm = useConfirm()
  const fileRef = useRef(null)
  const [token, setToken] = useState(settings.telegramToken || '')
  const [bot, setBot] = useState(null)
  const [wipe, setWipe] = useState(false)
  const [wipeText, setWipeText] = useState('')
  const [busy, setBusy] = useState(false)
  const form = useForm({ centerName: settings.centerName || '', phone: settings.phone || '', address: settings.address || '', receiptNote: settings.receiptNote || '', dueDay: settings.dueDay ?? 10 })

  const fields = [
    { name: 'centerName', label: "O'quv markazi nomi", required: true, span: true, maxLength: 120, hint: 'Chek, sertifikat va xabarlarda ko‘rinadi' },
    { name: 'phone', label: 'Telefon', maxLength: 40, placeholder: '+998 71 200 10 20' },
    { name: 'dueDay', label: "Oylik to'lov muddati (oyning kuni)", type: 'number', required: true, min: 1, max: 28, validate: (v) => (!Number.isInteger(Number(v)) ? 'Butun son kiriting' : null) },
    { name: 'address', label: 'Manzil', span: true, maxLength: 200 },
    { name: 'receiptNote', label: 'Chek ostidagi matn', span: true, maxLength: 200 },
  ]

  const saveCenter = async (e) => {
    e.preventDefault()
    const errs = validateFields(fields, form.values)
    if (Object.keys(errs).length) return form.setErrors(errs)
    const v = cleanValues(fields, form.values)
    try {
      await exec('settings.update', { patch: { ...v, dueDay: Number(v.dueDay) } })
      toast.success('Sozlamalar saqlandi')
    } catch (ex) {
      if (ex.field) form.setErrors({ [ex.field]: ex.message })
      else toast.error(ex.message)
    }
  }

  const saveToken = async () => {
    const t = token.trim()
    if (t && !isBotToken(t)) {
      toast.error("Token formati noto'g'ri. BotFather bergan tokenni to'liq nusxalang (123456:ABC…).")
      return
    }
    try {
      await exec('settings.update', { patch: { telegramToken: t } })
    } catch (e) {
      toast.error(e.message)
      return
    }
    setBot(null)
    if (!t) {
      toast.success("Token o'chirildi")
      return
    }
    try {
      const res = await fetch(`https://api.telegram.org/bot${t}/getMe`)
      const data = await res.json()
      if (!data.ok) throw new Error(data.description || 'Xato')
      setBot(data.result.username)
      toast.success(`Bot ulandi: @${data.result.username}`)
    } catch (e) {
      toast.error(`Token saqlandi, lekin tekshirib bo'lmadi: ${e.message}`)
    }
  }

  const exportJson = () => {
    downloadText(`kursxona-zaxira-${today()}.json`, JSON.stringify(exportData()), 'application/json')
    toast.success('Zaxira nusxa yuklab olindi')
  }

  const exportSql = (withData) => {
    downloadText(`kursxona-${withData ? 'baza' : 'sxema'}-${today()}.sql`, fullSQL(getState(), { withData }), 'application/sql')
  }

  const doImport = async (file) => {
    if (!file) return
    let json
    try {
      json = JSON.parse(await file.text())
    } catch {
      toast.error('Fayl JSON formatida emas')
      return
    }
    const ok = await confirm({ title: 'Zaxira nusxani tiklash', message: `Hozirgi barcha ma'lumotlar «${file.name}» fayldagi ma'lumotlar bilan almashtiriladi. Davom etishdan oldin joriy holatni yuklab olishni tavsiya qilamiz.`, confirmText: 'Tiklash', danger: true })
    if (!ok) return
    setBusy(true)
    try {
      await importData(json)
      toast.success("Ma'lumotlar tiklandi")
    } catch (e) {
      toast.error(e.message)
    } finally {
      setBusy(false)
    }
  }

  const reloadDemo = async () => {
    const ok = await confirm({ title: "Demo ma'lumotlarni yuklash", message: "Barcha joriy ma'lumotlar o'chirilib, demo ma'lumotlar bugungi sanaga nisbatan qayta yaratiladi. Siz tizimdan chiqasiz.", confirmText: 'Yuklash', danger: true })
    if (!ok) return
    setBusy(true)
    try {
      await seedDemo()
      logout()
    } catch (e) {
      toast.error(e.message)
      setBusy(false)
    }
  }

  const doWipe = async () => {
    setBusy(true)
    try {
      await replaceState(emptyState())
      logout()
    } catch (e) {
      toast.error(e.message)
      setBusy(false)
    }
  }

  const s = getState()
  const totalRows = TABLES.reduce((a, t) => a + s.tables[t.name].length, 0)

  return (
    <div className="stack">
      <PageHeader title="Sozlamalar" sub="Markaz ma'lumotlari, Telegram bot, zaxira nusxa va ma'lumotlar bazasi." />
      <div className="grid-2">
        <Panel title="Markaz ma'lumotlari">
          <form onSubmit={saveCenter} noValidate className="stack" style={{ gap: 14 }}>
            <FormFields fields={fields} form={form} />
            <button type="submit" className="btn btn-primary" style={{ justifySelf: 'start' }}>
              Saqlash
            </button>
          </form>
        </Panel>
        <Panel title="Telegram bot">
          <div className="stack" style={{ gap: 12 }}>
            <p className="muted small">
              Ota-onalarga Telegram orqali xabar yuborish uchun @BotFather&apos;da bot yarating va tokenni kiriting. Ota-ona botga /start yozgach, uning chat ID raqamini ota-ona kartasiga kiriting.{' '}
              {SERVER_MODE ? 'Token serverda saqlanadi va faqat «Sozlamalar» ruxsati borlarga ko‘rinadi; xabarlarni server yuboradi.' : 'Token faqat shu brauzerda saqlanadi.'}
            </p>
            <Field label="Bot tokeni">
              <TextInput type="password" value={token} onChange={setToken} placeholder="123456789:AA…" autoComplete="off" />
            </Field>
            <div className="row">
              <button type="button" className="btn btn-primary" onClick={saveToken}>
                <Send /> Saqlash va tekshirish
              </button>
              {settings.telegramToken ? <Badge tone="ok">Token kiritilgan{bot ? `: @${bot}` : ''}</Badge> : <Badge>Ulanmagan</Badge>}
            </div>
          </div>
        </Panel>
        <Panel title="Ma'lumotlar bazasi">
          <div className="stack" style={{ gap: 14 }}>
            <KV
              items={[
                { label: 'Saqlash joyi', value: BACKENDS[status.backend] || status.backend },
                { label: 'Hajmi', value: `${fmtNum(Math.round(storageEstimate() / 1024))} KB, ${fmtNum(totalRows)} ta yozuv` },
                { label: 'Jadvallar', value: `${TABLES.length} ta (PostgreSQL sxemasi bilan bir xil)` },
                { label: 'Oxirgi saqlash', value: status.lastSaved ? fmtDateTime(new Date(status.lastSaved).toISOString()) : '—' },
                { label: 'Rejim', value: meta.demo ? 'Demo ma’lumotlar' : 'Ish rejimi' },
              ]}
            />
            {status.error && <div className="form-error">{status.error}</div>}
            {SERVER_MODE ? (
              <p className="small muted">
                Ma&apos;lumotlar serverdagi PostgreSQL bazasida saqlanadi va barcha xodimlar uchun umumiy. Zaxira nusxa olish va tiklash hozircha serverning o&apos;zida: <span className="mono">npm run cli -- export zaxira.json</span>
              </p>
            ) : (
              <p className="small muted">Ma&apos;lumotlar shu brauzerda saqlanadi. Muntazam (masalan, har hafta) zaxira nusxa oling — brauzer tozalansa yoki kompyuter almashsa, shu fayldan tiklaysiz.</p>
            )}
            {!SERVER_MODE && (
              <div className="row">
                <button type="button" className="btn btn-primary" onClick={exportJson}>
                  <Download /> Zaxira nusxa (JSON)
                </button>
                <button type="button" className="btn" onClick={() => fileRef.current?.click()} disabled={busy}>
                  <Upload /> Zaxiradan tiklash
                </button>
                <input
                  ref={fileRef}
                  type="file"
                  accept="application/json,.json"
                  hidden
                  onChange={(e) => {
                    doImport(e.target.files?.[0])
                    e.target.value = ''
                  }}
                />
              </div>
            )}
          </div>
        </Panel>
        {!SERVER_MODE && (
          <Panel title="PostgreSQL ga ko'chirish">
            <div className="stack" style={{ gap: 12 }}>
              <p className="muted small">Server (backend) ulashda: SQL faylda jadvallar, cheklovlar, indekslar va joriy ma&apos;lumotlar bor. Ishga tushirish: <span className="mono">psql -d kursxona -f fayl.sql</span></p>
              <div className="row">
                <button type="button" className="btn" onClick={() => exportSql(true)}>
                  <Database /> Sxema va ma&apos;lumotlar (.sql)
                </button>
                <button type="button" className="btn" onClick={() => exportSql(false)}>
                  <Database /> Faqat sxema
                </button>
              </div>
            </div>
          </Panel>
        )}
      </div>
      {!SERVER_MODE && (
        <Panel title="Xavfli amallar">
          <div className="row-between">
            <div>
              <b>Demo ma&apos;lumotlarni qayta yuklash</b>
              <p className="small muted">Barcha ma&apos;lumotlar o&apos;chirilib, sinov uchun demo baza yaratiladi.</p>
            </div>
            <button type="button" className="btn btn-danger" onClick={reloadDemo} disabled={busy}>
              <RefreshCw /> Demoni yuklash
            </button>
          </div>
          <hr className="hr" style={{ margin: '14px 0' }} />
          <div className="row-between">
            <div>
              <b>Hammasini o&apos;chirib, toza boshlash</b>
              <p className="small muted">Barcha ma&apos;lumotlar butunlay o&apos;chadi va boshlang&apos;ich sozlash oynasi ochiladi.</p>
            </div>
            <button type="button" className="btn btn-danger" onClick={() => { setWipeText(''); setWipe(true) }} disabled={busy}>
              <Trash2 /> Hammasini o&apos;chirish
            </button>
          </div>
        </Panel>
      )}
      <Modal
        open={wipe}
        onClose={() => setWipe(false)}
        title="Hammasini o'chirish"
        size="sm"
        footer={
          <>
            <button type="button" className="btn" onClick={() => setWipe(false)}>
              Bekor qilish
            </button>
            <button type="button" className="btn btn-danger-solid" disabled={wipeText.trim().toUpperCase() !== "O'CHIRISH" || busy} onClick={doWipe}>
              Butunlay o&apos;chirish
            </button>
          </>
        }
      >
        <p>Bu amalni qaytarib bo&apos;lmaydi. Avval zaxira nusxa olishni unutmang.</p>
        <Field label="Tasdiqlash uchun O'CHIRISH deb yozing">
          <TextInput value={wipeText} onChange={setWipeText} autoComplete="off" />
        </Field>
        <button type="button" className="btn" onClick={exportJson} style={{ justifySelf: 'start' }}>
          <Download /> Avval zaxira nusxa olish
        </button>
      </Modal>
    </div>
  )
}
