import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { Search } from 'lucide-react'
import Modal from './Modal.jsx'
import { useToast } from '../context/UI.jsx'
import { matches, normalizePhone, WD_SHORT } from '../lib/format.js'
import { toLocalInput, fromLocalInput } from '../lib/dates.js'

// ---------- Forma holati ----------
export function useForm(initial) {
  const [values, setValues] = useState(initial || {})
  const [errors, setErrors] = useState({})
  const set = useCallback((name, v) => {
    setValues((s) => ({ ...s, [name]: v }))
    setErrors((e) => (e[name] ? { ...e, [name]: null } : e))
  }, [])
  const patch = useCallback((obj) => setValues((s) => ({ ...s, ...obj })), [])
  const reset = useCallback((v) => {
    setValues(v || {})
    setErrors({})
  }, [])
  return { values, setValues, set, patch, errors, setErrors, reset }
}

// ---------- Maydon qobig'i ----------
export function Field({ label, required, hint, error, children, span, htmlFor }) {
  return (
    <div className={`field${span ? ' span-2' : ''}`}>
      {label && (
        <label className="field-label" htmlFor={htmlFor}>
          {label}
          {required && <span className="req" aria-hidden>*</span>}
        </label>
      )}
      {children}
      {error ? <div className="field-error" role="alert">{error}</div> : hint ? <div className="field-hint">{hint}</div> : null}
    </div>
  )
}

// ---------- Kiritish elementlari (qiymat asosida onChange(value)) ----------
export function TextInput({ value, onChange, invalid, type = 'text', ...p }) {
  return <input className="input" type={type} value={value ?? ''} onChange={(e) => onChange(e.target.value)} aria-invalid={invalid || undefined} {...p} />
}

export function TextArea({ value, onChange, invalid, ...p }) {
  return <textarea className="textarea" value={value ?? ''} onChange={(e) => onChange(e.target.value)} aria-invalid={invalid || undefined} {...p} />
}

export function NumberInput({ value, onChange, invalid, suffix, ...p }) {
  const input = (
    <input
      className="input num"
      type="text"
      inputMode="decimal"
      value={value ?? ''}
      onChange={(e) => {
        const v = e.target.value.replace(',', '.').replace(/[^\d.-]/g, '')
        onChange(v)
      }}
      aria-invalid={invalid || undefined}
      {...p}
    />
  )
  if (!suffix) return input
  return (
    <div className="input-group">
      {input}
      <span className="addon">{suffix}</span>
    </div>
  )
}

const group3 = (s) => s.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')

export function MoneyInput({ value, onChange, invalid, ...p }) {
  const display = value === '' || value == null ? '' : group3(String(Math.round(Number(value)) || 0))
  return (
    <div className="input-group">
      <input
        className="input num"
        type="text"
        inputMode="numeric"
        value={display}
        onChange={(e) => {
          const raw = e.target.value.replace(/\D/g, '').slice(0, 12)
          onChange(raw === '' ? '' : Number(raw))
        }}
        aria-invalid={invalid || undefined}
        {...p}
      />
      <span className="addon">so&apos;m</span>
    </div>
  )
}

function phoneDigits(v) {
  let d = String(v ?? '').replace(/\D/g, '')
  if (d.length > 9 && d.startsWith('998')) d = d.slice(3)
  return d.slice(0, 9)
}

export function PhoneInput({ value, onChange, invalid, ...p }) {
  const d = phoneDigits(value)
  const parts = [d.slice(0, 2), d.slice(2, 5), d.slice(5, 7), d.slice(7, 9)].filter(Boolean)
  return (
    <div className="input-group">
      <span className="addon">+998</span>
      <input
        className="input num"
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        placeholder="90 123 45 67"
        value={parts.join(' ')}
        onChange={(e) => {
          const nd = phoneDigits(e.target.value)
          onChange(nd ? '+998' + nd : '')
        }}
        aria-invalid={invalid || undefined}
        {...p}
      />
    </div>
  )
}

export function SelectInput({ value, onChange, options, placeholder, invalid, ...p }) {
  return (
    <select
      className="select"
      value={value ?? ''}
      onChange={(e) => {
        const raw = e.target.value
        const opt = options.find((o) => String(o.value) === raw)
        onChange(opt ? opt.value : raw === '' ? null : raw)
      }}
      aria-invalid={invalid || undefined}
      {...p}
    >
      {placeholder !== false && <option value="">{placeholder || 'Tanlang…'}</option>}
      {options.map((o) => (
        <option key={String(o.value)} value={String(o.value)} disabled={o.disabled}>
          {o.label}
        </option>
      ))}
    </select>
  )
}

export function Checkbox({ checked, onChange, label, ...p }) {
  return (
    <label className="check">
      <input type="checkbox" checked={!!checked} onChange={(e) => onChange(e.target.checked)} {...p} />
      <span>{label}</span>
    </label>
  )
}

export function DateInput({ value, onChange, invalid, ...p }) {
  return <input className="input" type="date" value={value ?? ''} onChange={(e) => onChange(e.target.value)} aria-invalid={invalid || undefined} {...p} />
}

export function TimeInput({ value, onChange, invalid, ...p }) {
  return <input className="input num" type="time" value={value ?? ''} onChange={(e) => onChange(e.target.value)} aria-invalid={invalid || undefined} {...p} />
}

/** ISO vaqt belgisi bilan ishlaydi */
export function DateTimeInput({ value, onChange, invalid, ...p }) {
  return (
    <input
      className="input"
      type="datetime-local"
      value={toLocalInput(value)}
      onChange={(e) => onChange(fromLocalInput(e.target.value))}
      aria-invalid={invalid || undefined}
      {...p}
    />
  )
}

export function SearchInput({ value, onChange, placeholder = 'Qidirish…', ...p }) {
  return (
    <div className="search-box">
      <Search aria-hidden />
      <input className="input" type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder} {...p} />
    </div>
  )
}

export function WeekdayChips({ value = [], onChange }) {
  const toggle = (d) => onChange(value.includes(d) ? value.filter((x) => x !== d) : [...value, d].sort())
  return (
    <div className="chips" role="group" aria-label="Hafta kunlari">
      {WD_SHORT.map((w, i) => (
        <button key={w} type="button" className="chip" aria-pressed={value.includes(i + 1)} onClick={() => toggle(i + 1)}>
          {w}
        </button>
      ))}
    </div>
  )
}

/** Qidiruvli tanlash (ko'p yozuvli ro'yxatlar uchun) */
export function Combo({ value, onChange, options, placeholder = 'Tanlang…', invalid, disabled, allowClear = false, id, searchPlaceholder = 'Ism yoki telefon…' }) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const [active, setActive] = useState(0)
  const ref = useRef(null)
  const inputRef = useRef(null)
  const listId = useId()
  const selected = options.find((o) => o.value === value)
  const filtered = useMemo(() => options.filter((o) => matches(`${o.label} ${o.sub || ''} ${o.search || ''}`, q)).slice(0, 80), [options, q])

  useEffect(() => {
    if (!open) return undefined
    const h = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false)
    }
    document.addEventListener('mousedown', h)
    document.addEventListener('touchstart', h, { passive: true })
    return () => {
      document.removeEventListener('mousedown', h)
      document.removeEventListener('touchstart', h)
    }
  }, [open])

  const openPop = () => {
    setQ('')
    setActive(0)
    setOpen(true)
    setTimeout(() => inputRef.current?.focus(), 0)
  }
  const choose = (o) => {
    onChange(o ? o.value : null)
    setOpen(false)
  }
  const onKey = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActive((a) => Math.min(a + 1, filtered.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((a) => Math.max(a - 1, 0))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if (filtered[active]) choose(filtered[active])
    } else if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      setOpen(false)
    }
  }

  return (
    <div className="combo" ref={ref}>
      <button
        type="button"
        id={id}
        className="combo-btn"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-invalid={invalid || undefined}
        disabled={disabled}
        onClick={() => (open ? setOpen(false) : openPop())}
      >
        {selected ? selected.label : <span className="placeholder">{placeholder}</span>}
      </button>
      {open && (
        <div className="combo-pop">
          <input
            ref={inputRef}
            className="input"
            value={q}
            onChange={(e) => {
              setQ(e.target.value)
              setActive(0)
            }}
            onKeyDown={onKey}
            placeholder={searchPlaceholder}
            aria-controls={listId}
            aria-label={searchPlaceholder}
          />
          <ul className="combo-list" role="listbox" id={listId}>
            {allowClear && value != null && (
              <li
                className="combo-opt"
                role="option"
                aria-selected={false}
                onMouseDown={(e) => {
                  e.preventDefault()
                  choose(null)
                }}
              >
                <span className="muted">— Tanlovni bekor qilish</span>
              </li>
            )}
            {filtered.map((o, i) => (
              <li
                key={String(o.value)}
                role="option"
                aria-selected={o.value === value}
                className={`combo-opt${i === active ? ' active' : ''}`}
                onMouseDown={(e) => {
                  e.preventDefault()
                  choose(o)
                }}
                onMouseEnter={() => setActive(i)}
              >
                <span>{o.label}</span>
                {o.sub && <small>{o.sub}</small>}
              </li>
            ))}
            {!filtered.length && <li className="combo-empty">Hech narsa topilmadi</li>}
          </ul>
        </div>
      )}
    </div>
  )
}

// ---------- Konfiguratsiya asosidagi forma ----------
const isEmpty = (v) => v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length)

export function validateFields(fields, values) {
  const errs = {}
  for (const f of fields) {
    if (f.show && !f.show(values)) continue
    const v = values[f.name]
    const req = typeof f.required === 'function' ? f.required(values) : f.required
    if (req && isEmpty(v)) {
      errs[f.name] = "To'ldirilishi shart"
      continue
    }
    if (isEmpty(v)) continue
    if (f.type === 'phone' && !normalizePhone(v)) errs[f.name] = "Telefon raqam to'liq emas"
    if ((f.type === 'number' || f.type === 'money') && Number.isNaN(Number(v))) errs[f.name] = 'Son kiriting'
    if (f.min != null && Number(v) < f.min) errs[f.name] = `Kamida ${f.min}`
    if (f.max != null && Number(v) > f.max) errs[f.name] = `Ko'pi bilan ${f.max}`
    if (f.validate) {
      const m = f.validate(v, values)
      if (m) errs[f.name] = m
    }
  }
  return errs
}

export function cleanValues(fields, values) {
  const out = { ...values }
  for (const f of fields) {
    if (f.show && !f.show(values)) {
      if (f.clearHidden !== false) out[f.name] = null
      continue
    }
    let v = values[f.name]
    if (f.type === 'phone') v = normalizePhone(v)
    else if ((f.type === 'number' || f.type === 'money') && !isEmpty(v)) v = Number(v)
    else if (isEmpty(v) && f.type !== 'checkbox') v = null
    out[f.name] = v
  }
  return out
}

export function renderInput(f, values, set, errors) {
  const v = values[f.name]
  const common = { id: `f-${f.name}`, invalid: !!errors[f.name] }
  const onChange = (nv) => {
    set(f.name, nv)
    if (f.onChange) f.onChange(nv, values, set)
  }
  const disabled = typeof f.disabled === 'function' ? f.disabled(values) : f.disabled
  switch (f.type) {
    case 'textarea':
      return <TextArea {...common} value={v} onChange={onChange} rows={f.rows || 3} placeholder={f.placeholder} disabled={disabled} />
    case 'number':
      return <NumberInput {...common} value={v} onChange={onChange} suffix={f.suffix} placeholder={f.placeholder} disabled={disabled} />
    case 'money':
      return <MoneyInput {...common} value={v} onChange={onChange} disabled={disabled} />
    case 'phone':
      return <PhoneInput {...common} value={v} onChange={onChange} disabled={disabled} />
    case 'date':
      return <DateInput {...common} value={v} onChange={onChange} disabled={disabled} min={f.minDate} max={f.maxDate} />
    case 'time':
      return <TimeInput {...common} value={v} onChange={onChange} disabled={disabled} />
    case 'datetime':
      return <DateTimeInput {...common} value={v} onChange={onChange} disabled={disabled} />
    case 'select': {
      const opts = typeof f.options === 'function' ? f.options(values) : f.options
      return <SelectInput {...common} value={v} onChange={onChange} options={opts} placeholder={f.placeholder} disabled={disabled} />
    }
    case 'combo': {
      const opts = typeof f.options === 'function' ? f.options(values) : f.options
      return <Combo {...common} value={v} onChange={onChange} options={opts} placeholder={f.placeholder} allowClear={!f.required} disabled={disabled} />
    }
    case 'checkbox':
      return <Checkbox checked={v} onChange={onChange} label={f.checkLabel || f.label} disabled={disabled} />
    case 'weekdays':
      return <WeekdayChips value={v || []} onChange={onChange} />
    case 'custom':
      return f.render({ value: v, onChange, values, set, error: errors[f.name] })
    case 'password':
      return <TextInput {...common} type="password" value={v} onChange={onChange} autoComplete="new-password" placeholder={f.placeholder} disabled={disabled} />
    default:
      return <TextInput {...common} type={f.type || 'text'} value={v} onChange={onChange} placeholder={f.placeholder} maxLength={f.maxLength} disabled={disabled} autoComplete="off" />
  }
}

export function FormFields({ fields, form }) {
  const { values, set, errors } = form
  return (
    <div className="form-grid">
      {fields.map((f) => {
        if (f.show && !f.show(values)) return null
        if (f.type === 'heading') {
          return (
            <div key={f.name} className="span-2 field-label" style={{ marginTop: 4, fontSize: 14.5, color: 'var(--ink)' }}>
              {f.label}
            </div>
          )
        }
        const req = typeof f.required === 'function' ? f.required(values) : f.required
        const hint = typeof f.hint === 'function' ? f.hint(values) : f.hint
        return (
          <Field key={f.name} label={f.type === 'checkbox' ? null : f.label} required={req} hint={hint} error={errors[f.name]} span={f.span} htmlFor={`f-${f.name}`}>
            {renderInput(f, values, set, errors)}
          </Field>
        )
      })}
    </div>
  )
}

/** Oddiy yozuvlar uchun qo'shish/tahrirlash oynasi */
export function EntityModal({ open, onClose, title, fields, initial, onSubmit, submitText = 'Saqlash', successText, size, intro, footerExtra }) {
  const form = useForm(initial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const toast = useToast()

  // Oyna ochilganda formani boshlang'ich qiymatlar bilan to'ldirish
  const [wasOpen, setWasOpen] = useState(false)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) {
      form.reset(initial || {})
      setError(null)
    }
  }

  const submit = async (e) => {
    e.preventDefault()
    if (busy) return
    setError(null)
    const errs = validateFields(fields, form.values)
    if (Object.keys(errs).length) {
      form.setErrors(errs)
      const first = document.getElementById(`f-${Object.keys(errs)[0]}`)
      first?.focus?.()
      return
    }
    setBusy(true)
    try {
      await onSubmit(cleanValues(fields, form.values), form.values)
      if (successText) toast.success(successText)
      onClose()
    } catch (ex) {
      if (ex?.field && fields.some((f) => f.name === ex.field && (!f.show || f.show(form.values)))) form.setErrors({ [ex.field]: ex.message })
      else setError(ex?.message || 'Xatolik yuz berdi')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      size={size}
      onSubmit={submit}
      busy={busy}
      footer={
        <>
          {footerExtra}
          <button type="button" className="btn" onClick={onClose} disabled={busy}>
            Bekor qilish
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? 'Saqlanmoqda…' : submitText}
          </button>
        </>
      }
    >
      {intro}
      {error && <div className="form-error" role="alert">{error}</div>}
      <FormFields fields={fields} form={form} />
    </Modal>
  )
}
