import { useRef, useState } from 'react'
import { Upload } from 'lucide-react'
import { MODULES } from '../db/schema.js'
import { seedDemo, seedClean } from '../db/seed.js'
import { importData } from '../db/store.js'
import { useForm, FormFields, validateFields, cleanValues } from '../components/Form.jsx'
import { useAuth } from '../context/Auth.jsx'
import { validatePassword } from '../logic/auth.js'
import { SERVER_MODE } from '../lib/mode.js'
import { setupServerDemo, setupServerRestore } from '../db/actions.js'

function AuthArt() {
  return (
    <div className="auth-art">
      <div className="row" style={{ gap: 10, position: 'relative', zIndex: 1 }}>
        <span className="brand-mark" style={{ background: 'var(--paper)', color: 'var(--ink)' }}>
          K
        </span>
        <span className="brand-name">Kursxona</span>
      </div>
      <div>
        <h1>O&apos;quv markazi bir joyda</h1>
        <p>Guruhlar va dars jadvali, davomat, to&apos;lovlar va qarzdorlik, ish haqi, lidlar — barchasi bitta tizimda, rollar bo&apos;yicha.</p>
      </div>
      <div className="auth-modules">
        {Object.values(MODULES).map((m) => (
          <span key={m.label}>
            <i style={{ background: m.color }} />
            {m.label}
          </span>
        ))}
      </div>
    </div>
  )
}

export { AuthArt }

export default function Setup() {
  const [mode, setMode] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const fileRef = useRef(null)
  const { login, setupCenter } = useAuth()
  const form = useForm({ centerName: '', branchName: 'Asosiy filial', adminName: '', phone: '', password: '', password2: '' })

  const fields = [
    { name: 'centerName', label: "O'quv markazi nomi", required: true, span: true, placeholder: "Masalan: Bilim o'quv markazi" },
    { name: 'branchName', label: 'Birinchi filial nomi', required: true, span: true },
    { name: 'adminName', label: 'Administrator F.I.Sh.', required: true, span: true },
    { name: 'phone', label: 'Telefon (login)', type: 'phone', required: true, span: true },
    { name: 'password', label: 'Parol', type: 'password', required: true, validate: (v) => validatePassword(v) },
    { name: 'password2', label: 'Parolni takrorlang', type: 'password', required: true, validate: (v, all) => (v !== all.password ? 'Parollar mos emas' : null) },
  ]

  const runDemo = async () => {
    setBusy(true)
    setError(null)
    try {
      if (SERVER_MODE) await setupServerDemo()
      else await seedDemo()
    } catch (e) {
      setError(e.message)
      setBusy(false)
    }
  }

  const runClean = async (e) => {
    e.preventDefault()
    const errs = validateFields(fields, form.values)
    if (Object.keys(errs).length) {
      form.setErrors(errs)
      return
    }
    const v = cleanValues(fields, form.values)
    setBusy(true)
    setError(null)
    try {
      if (SERVER_MODE) {
        // Server markaz, filial va administratorni yaratadi hamda darhol tizimga kiritadi
        await setupCenter(v)
        return
      }
      await seedClean(v)
      await login(v.phone, v.password)
    } catch (ex) {
      setError(ex.message)
      setBusy(false)
    }
  }

  const runImport = async (file) => {
    if (!file) return
    setBusy(true)
    setError(null)
    try {
      const json = JSON.parse(await file.text())
      if (SERVER_MODE) await setupServerRestore(json)
      else await importData(json)
    } catch (e) {
      setError(e instanceof SyntaxError ? 'Fayl JSON formatida emas' : e.message)
      setBusy(false)
    }
  }

  return (
    <div className="auth">
      <AuthArt />
      <div className="auth-form">
        <div className="auth-card">
          {!mode && (
            <>
              <h2>Xush kelibsiz</h2>
              <p className="muted">
                {SERVER_MODE
                  ? "Qanday boshlaymiz? Ma'lumotlar serverda saqlanadi — barcha xodimlar bitta bazada ishlaydi."
                  : "Qanday boshlaymiz? Ma'lumotlar shu brauzerda saqlanadi; keyin istalgan vaqtda zaxira nusxa olishingiz mumkin."}
              </p>
              {error && <div className="form-error">{error}</div>}
              <div className="setup-options">
                <button type="button" className="setup-option" onClick={runDemo} disabled={busy}>
                  <b>{busy ? 'Tayyorlanmoqda…' : "Demo ma'lumotlar bilan ko'rish"}</b>
                  <span>2 filial, 8 guruh, 50 o&apos;quvchi, darslar, to&apos;lovlar va qarzdorlar — hammasini sinab ko&apos;rish uchun.</span>
                </button>
                <button type="button" className="setup-option" onClick={() => setMode('clean')} disabled={busy}>
                  <b>O&apos;z markazim bilan boshlash</b>
                  <span>Bo&apos;sh baza: markaz nomi, filial va administrator hisobini yaratasiz.</span>
                </button>
                <button type="button" className="setup-option" onClick={() => fileRef.current?.click()} disabled={busy}>
                  <b>
                    <Upload size={16} style={{ display: 'inline', verticalAlign: -2, marginRight: 6 }} />
                    Zaxira nusxadan tiklash
                  </b>
                  <span>Avval «Sozlamalar»dan yuklab olingan .json faylni tanlang.</span>
                </button>
                <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => runImport(e.target.files?.[0])} />
              </div>
            </>
          )}
          {mode === 'clean' && (
            <form onSubmit={runClean} noValidate style={{ display: 'grid', gap: 16 }}>
              <h2>Markazni sozlash</h2>
              {error && <div className="form-error">{error}</div>}
              <FormFields fields={fields} form={form} />
              <div className="row">
                <button type="button" className="btn" onClick={() => setMode(null)} disabled={busy}>
                  Orqaga
                </button>
                <button type="submit" className="btn btn-primary" disabled={busy} style={{ flex: 1 }}>
                  {busy ? 'Yaratilmoqda…' : 'Yaratish va kirish'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  )
}
