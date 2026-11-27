import { useState } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { Eye, EyeOff } from 'lucide-react'
import { useAuth } from '../context/Auth.jsx'
import { useMeta } from '../db/hooks.js'
import { Field, PhoneInput } from '../components/Form.jsx'
import { AuthArt } from './Setup.jsx'
import { DEMO_ACCOUNTS } from '../db/seed.js'
import { fmtPhone } from '../lib/format.js'
import { find } from '../db/store.js'
import { canAccessPath } from '../nav.js'
import { hasPerm } from '../lib/permissions.js'

export default function Login() {
  const { user, login } = useAuth()
  const meta = useMeta()
  const navigate = useNavigate()
  const location = useLocation()
  const [phone, setPhone] = useState('')
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [error, setError] = useState(null)

  if (user) return <Navigate to="/" replace />

  const doLogin = (p, pw) => {
    setError(null)
    try {
      const u = login(p, pw)
      const perms = find('roles', u.role_id)?.permissions || []
      const from = location.state?.from
      navigate(from && canAccessPath(perms, from, hasPerm) ? from : '/', { replace: true })
    } catch (e) {
      setError(e.message)
    }
  }

  return (
    <div className="auth">
      <AuthArt />
      <div className="auth-form">
        <form
          className="auth-card"
          noValidate
          onSubmit={(e) => {
            e.preventDefault()
            doLogin(phone, password)
          }}
        >
          <div>
            <h2>Tizimga kirish</h2>
            <p className="muted" style={{ marginTop: 6 }}>
              {meta.settings?.centerName || 'Kursxona'}
            </p>
          </div>
          {error && (
            <div className="form-error" role="alert">
              {error}
            </div>
          )}
          <Field label="Telefon raqam" htmlFor="login-phone">
            <PhoneInput id="login-phone" value={phone} onChange={setPhone} autoFocus />
          </Field>
          <Field label="Parol" htmlFor="login-pass">
            <div className="input-group">
              <input id="login-pass" className="input" type={show ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
              <button type="button" className="btn btn-icon" style={{ borderTopLeftRadius: 0, borderBottomLeftRadius: 0, borderLeft: 0 }} onClick={() => setShow((s) => !s)} aria-label={show ? 'Parolni yashirish' : "Parolni ko'rsatish"}>
                {show ? <EyeOff /> : <Eye />}
              </button>
            </div>
          </Field>
          <button type="submit" className="btn btn-primary btn-block">
            Kirish
          </button>
          {meta.demo && (
            <div className="demo-list">
              <p className="small muted">Demo hisoblar — bosing va shu rol bilan kiring:</p>
              {DEMO_ACCOUNTS.map((a) => (
                <button key={a.phone} type="button" className="demo-acc" onClick={() => doLogin(a.phone, a.password)}>
                  <b>{a.name}</b>
                  <small>
                    {fmtPhone(a.phone)}, parol: {a.password}
                  </small>
                  <span className="tag">{a.role}</span>
                </button>
              ))}
            </div>
          )}
          {!meta.demo && <p className="small muted">Parolni unutgan bo&apos;lsangiz, administrator «Foydalanuvchilar» bo&apos;limida yangi parol o&apos;rnatib beradi.</p>}
        </form>
      </div>
    </div>
  )
}
