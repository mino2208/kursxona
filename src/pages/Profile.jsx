import { useAuth } from '../context/Auth.jsx'
import { PageHeader, Panel, KV } from '../components/ui.jsx'
import { useForm, FormFields, validateFields, cleanValues } from '../components/Form.jsx'
import { useToast } from '../context/UI.jsx'
import { update, transaction, DbError } from '../db/store.js'
import { verifyPassword, setPassword, validatePassword } from '../logic/auth.js'
import { fmtDateTime, cap } from '../lib/format.js'

export default function Profile() {
  const { user, role, employee, student } = useAuth()
  const toast = useToast()
  const info = useForm({ full_name: user.full_name, phone: user.phone })
  const pw = useForm({ current: '', password: '', password2: '' })

  const infoFields = [
    { name: 'full_name', label: 'F.I.Sh.', required: true, span: true, maxLength: 150 },
    { name: 'phone', label: 'Telefon (login)', type: 'phone', required: true },
  ]
  const pwFields = [
    { name: 'current', label: 'Joriy parol', type: 'password', required: true, span: true },
    { name: 'password', label: 'Yangi parol', type: 'password', required: true, validate: (v) => validatePassword(v) },
    { name: 'password2', label: 'Yangi parolni takrorlang', type: 'password', required: true, validate: (v, all) => (v !== all.password ? 'Parollar mos emas' : null) },
  ]

  const saveInfo = (e) => {
    e.preventDefault()
    const errs = validateFields(infoFields, info.values)
    if (Object.keys(errs).length) return info.setErrors(errs)
    const v = cleanValues(infoFields, info.values)
    try {
      transaction(() => {
        update('users', user.id, { full_name: v.full_name, phone: v.phone })
        if (student) update('students', student.id, { full_name: v.full_name })
      })
      toast.success("Ma'lumotlar saqlandi")
    } catch (ex) {
      if (ex.field) info.setErrors({ [ex.field]: ex.message })
      else toast.error(ex.message)
    }
  }

  const savePw = (e) => {
    e.preventDefault()
    const errs = validateFields(pwFields, pw.values)
    if (Object.keys(errs).length) return pw.setErrors(errs)
    try {
      if (!verifyPassword(pw.values.current, user.password_hash)) throw new DbError("Joriy parol noto'g'ri", { field: 'current' })
      setPassword(user.id, pw.values.password)
      pw.reset({ current: '', password: '', password2: '' })
      toast.success("Parol o'zgartirildi")
    } catch (ex) {
      if (ex.field) pw.setErrors({ [ex.field]: ex.message })
      else toast.error(ex.message)
    }
  }

  return (
    <div className="stack">
      <PageHeader title="Profil" sub={`${cap(role?.name || '')}${employee ? `, ${employee.position}` : ''}. Oxirgi kirish: ${fmtDateTime(user.last_login_at)}`} />
      <div className="grid-2">
        <Panel title="Shaxsiy ma'lumotlar">
          <form onSubmit={saveInfo} noValidate className="stack" style={{ gap: 14 }}>
            <FormFields fields={infoFields} form={info} />
            <button type="submit" className="btn btn-primary" style={{ justifySelf: 'start' }}>
              Saqlash
            </button>
          </form>
        </Panel>
        <Panel title="Parolni o'zgartirish">
          <form onSubmit={savePw} noValidate className="stack" style={{ gap: 14 }}>
            <FormFields fields={pwFields} form={pw} />
            <button type="submit" className="btn btn-primary" style={{ justifySelf: 'start' }}>
              Parolni o&apos;zgartirish
            </button>
          </form>
        </Panel>
      </div>
      <Panel title="Hisob">
        <KV
          items={[
            { label: 'Rol', value: cap(role?.name || '—') },
            { label: 'Ruxsatlar', value: (role?.permissions || []).includes('*') ? "To'liq" : `${(role?.permissions || []).length} ta bo'lim` },
            { label: 'Hisob yaratilgan', value: fmtDateTime(user.created_at) },
          ]}
        />
      </Panel>
    </div>
  )
}
