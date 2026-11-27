import { Link } from 'react-router-dom'
import { Inbox, AlertTriangle } from 'lucide-react'
import { initials, cap } from '../lib/format.js'

export const TONE = {
  faol: 'ok', "o'tildi": 'ok', keldi: 'ok', "to'langan": 'ok', yuborildi: 'ok', yozildi: 'ok', tugatgan: 'ok',
  qisman: 'warn', kechikdi: 'warn', sinov: 'warn', "ta'tilda": 'warn', muzlatilgan: 'warn', navbatda: 'warn', 'sinov darsi': 'warn', hisoblangan: 'warn',
  rejada: 'info', yangi: 'info', "bog'lanildi": 'info',
  kelmadi: 'bad', "to'lanmagan": 'bad', ketgan: 'bad', chiqqan: 'bad', bekor: 'bad', xato: 'bad', 'rad etdi': 'bad',
  sababli: 'neutral', tugagan: 'neutral',
}

export function Badge({ tone = 'neutral', children, title }) {
  return (
    <span className={`badge ${tone}`} title={title}>
      {children}
    </span>
  )
}

export function StatusBadge({ value, label }) {
  if (!value) return <span className="muted">—</span>
  return <Badge tone={TONE[value] || 'neutral'}>{label || cap(value)}</Badge>
}

export function PageHeader({ title, sub, actions, crumbs }) {
  return (
    <div className="page-head">
      <div>
        {crumbs && (
          <nav className="crumbs" aria-label="Yo'l">
            {crumbs.map((c, i) => (
              <span key={i} className="row" style={{ gap: 6 }}>
                {c.to ? <Link to={c.to}>{c.label}</Link> : <span>{c.label}</span>}
                {i < crumbs.length - 1 && <span aria-hidden>/</span>}
              </span>
            ))}
          </nav>
        )}
        <h1 className="page-title">{title}</h1>
        {sub && <p className="page-sub">{sub}</p>}
      </div>
      {actions && <div className="page-actions no-print">{actions}</div>}
    </div>
  )
}

export function Panel({ title, actions, children, flush, foot, className = '', id, stickyFoot = false }) {
  return (
    <section className={`panel ${className}${stickyFoot ? ' sticky-foot' : ''}`} id={id}>
      {(title || actions) && (
        <div className="panel-head">
          {title && <h2 className="panel-title">{title}</h2>}
          {actions && <div className="row">{actions}</div>}
        </div>
      )}
      <div className={`panel-body${flush ? ' flush' : ''}`}>{children}</div>
      {foot && <div className="panel-foot">{foot}</div>}
    </section>
  )
}

export function Empty({ title = "Hozircha ma'lumot yo'q", children, icon: Icon = Inbox, action }) {
  return (
    <div className="empty">
      <Icon aria-hidden />
      <div className="empty-title">{title}</div>
      {children && <div style={{ maxWidth: '52ch' }}>{children}</div>}
      {action}
    </div>
  )
}

export function Tabs({ tabs, value, onChange }) {
  return (
    <div className="tabs no-print" role="tablist">
      {tabs.map((t) => (
        <button
          key={t.value}
          type="button"
          role="tab"
          className="tab"
          aria-selected={value === t.value}
          onClick={() => onChange(t.value)}
        >
          {t.label}
          {t.count != null && <span className="count">{t.count}</span>}
        </button>
      ))}
    </div>
  )
}

export function Segmented({ options, value, onChange, label }) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Avatar({ name, size }) {
  return (
    <span className={`avatar${size === 'lg' ? ' lg' : ''}`} aria-hidden>
      {initials(name)}
    </span>
  )
}

export function Person({ name, sub, to }) {
  const body = (
    <span className="person">
      <Avatar name={name} />
      <span style={{ minWidth: 0 }}>
        <span className="person-name" style={{ display: 'block' }}>
          {name}
        </span>
        {sub && <span className="person-sub">{sub}</span>}
      </span>
    </span>
  )
  return to ? (
    <Link to={to} style={{ color: 'inherit', textDecoration: 'none' }} onClick={(e) => e.stopPropagation()}>
      {body}
    </Link>
  ) : (
    body
  )
}

export function Ledger({ items }) {
  return (
    <div className="ledger">
      {items.map((it, i) => {
        const inner = (
          <>
            <span className="ledger-label">{it.label}</span>
            <span className={`ledger-value ${it.tone ? it.tone + '-text' : ''}`}>{it.value}</span>
            {it.note && <span className="ledger-note">{it.note}</span>}
          </>
        )
        return it.to ? (
          <Link key={i} to={it.to} className="ledger-cell">
            {inner}
          </Link>
        ) : (
          <div key={i} className="ledger-cell">
            {inner}
          </div>
        )
      })}
    </div>
  )
}

export function Meter({ value, tone }) {
  const v = Math.max(0, Math.min(100, value || 0))
  return (
    <div className={`meter ${tone || ''}`} role="meter" aria-valuenow={v} aria-valuemin={0} aria-valuemax={100}>
      <span style={{ width: `${v}%` }} />
    </div>
  )
}

export function Banner({ tone = 'warn', children, icon: Icon = AlertTriangle }) {
  return (
    <div className={`banner ${tone}`} role="status">
      <Icon aria-hidden />
      <div style={{ flex: 1 }}>{children}</div>
    </div>
  )
}

export function KV({ items }) {
  return (
    <dl className="kv">
      {items
        .filter((x) => x && !x.hidden)
        .map((x, i) => (
          <div key={i} style={{ display: 'contents' }}>
            <dt>{x.label}</dt>
            <dd>{x.value ?? '—'}</dd>
          </div>
        ))}
    </dl>
  )
}

export function Spinner() {
  return <span className="spinner" role="progressbar" aria-label="Yuklanmoqda" />
}

export function Loading() {
  return (
    <div className="loading">
      <Spinner />
    </div>
  )
}
