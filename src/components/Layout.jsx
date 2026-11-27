import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate, Link } from 'react-router-dom'
import { Menu, Search, Bell, LogOut, User, Moon, Sun, Monitor, ChevronDown } from 'lucide-react'
import { NAV } from '../nav.js'
import { MODULES } from '../db/schema.js'
import { useAuth } from '../context/Auth.jsx'
import { useTable, useSettings, usePersistStatus } from '../db/hooks.js'
import { Avatar, Loading } from './ui.jsx'
import ErrorBoundary from './ErrorBoundary.jsx'
import { matches, fmtPhone, fmtDateTime, cap } from '../lib/format.js'
import { getThemePref, setThemePref } from '../lib/theme.js'
import { useScope } from '../db/lookups.js'

function useClickOutside(ref, open, close) {
  useEffect(() => {
    if (!open) return undefined
    const h = (e) => {
      if (ref.current && !ref.current.contains(e.target)) close()
    }
    const k = (e) => {
      if (e.key === 'Escape') close()
    }
    document.addEventListener('mousedown', h)
    document.addEventListener('touchstart', h, { passive: true })
    document.addEventListener('keydown', k)
    return () => {
      document.removeEventListener('mousedown', h)
      document.removeEventListener('touchstart', h)
      document.removeEventListener('keydown', k)
    }
  }, [ref, open, close])
}

function Sidebar({ open, onNavigate }) {
  const { can } = useAuth()
  const settings = useSettings()
  const leads = useTable('leads')
  const status = usePersistStatus()
  const newLeads = useMemo(() => leads.filter((l) => l.status === 'yangi').length, [leads])

  const storage =
    status.backend === 'server'
      ? status.error
        ? { cls: 'bad', text: 'Server bilan aloqa yo‘q' }
        : { cls: '', text: 'Serverda saqlanmoqda' }
      : status.error
        ? { cls: 'bad', text: 'Saqlashda xato' }
        : status.backend === 'memory'
          ? { cls: 'warn', text: 'Saqlanmaydi (xotirada)' }
          : { cls: '', text: status.backend === 'indexeddb' ? 'Brauzerda saqlanmoqda' : 'localStorage’da saqlanmoqda' }

  return (
    <aside className={`sidebar${open ? ' open' : ''}`} aria-label="Asosiy menyu">
      <Link to="/" className="brand" onClick={onNavigate}>
        <span className="brand-mark">K</span>
        <span style={{ minWidth: 0 }}>
          <span className="brand-name">Kursxona</span>
          <span className="brand-sub">{settings.centerName || "O'quv markazi"}</span>
        </span>
      </Link>
      <div className="sidebar-branch">
        <BranchSwitcher />
      </div>
      <nav className="nav">
        {NAV.map((sec, si) => {
          const items = sec.items.filter((it) => can(it.perm))
          if (!items.length) return null
          const color = sec.module ? MODULES[sec.module].color : null
          return (
            <div key={si} className={sec.section ? 'nav-section' : ''}>
              {sec.section && (
                <div className="nav-section-title">
                  <i style={{ background: `var(--m-${sec.module})` }} />
                  {sec.section}
                </div>
              )}
              {items.map((it) => (
                <NavLink
                  key={it.to}
                  to={it.to}
                  end={it.end}
                  className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
                  style={color ? { '--mc': `var(--m-${sec.module})` } : undefined}
                  onClick={onNavigate}
                >
                  <it.icon aria-hidden />
                  <span>{it.label}</span>
                  {it.to === '/leads' && newLeads > 0 && <span className="nav-count" title="Yangi lidlar">{newLeads}</span>}
                </NavLink>
              ))}
            </div>
          )
        })}
      </nav>
      <div className="sidebar-foot" title={status.error || ''}>
        <span className={`dot ${storage.cls}`} />
        {storage.text}
      </div>
    </aside>
  )
}

function GlobalSearch() {
  const { can } = useAuth()
  const { groups, studentVisible, inBranch } = useScope()
  const students = useTable('students')
  const leads = useTable('leads')
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const ref = useRef(null)
  const inputRef = useRef(null)
  const navigate = useNavigate()
  useClickOutside(ref, open, () => setOpen(false))

  useEffect(() => {
    const k = (e) => {
      const tag = (e.target.tagName || '').toLowerCase()
      if ((e.key === 'k' && (e.ctrlKey || e.metaKey)) || (e.key === '/' && !['input', 'textarea', 'select'].includes(tag))) {
        e.preventDefault()
        inputRef.current?.focus()
        setOpen(true)
      }
    }
    document.addEventListener('keydown', k)
    return () => document.removeEventListener('keydown', k)
  }, [])

  const results = useMemo(() => {
    if (q.trim().length < 2) return []
    const out = []
    if (can('students'))
      students
        .filter((s) => studentVisible(s) && matches(`${s.full_name} ${s.phone}`, q))
        .slice(0, 6)
        .forEach((s) => out.push({ group: "O'quvchilar", key: 's' + s.id, label: s.full_name, sub: fmtPhone(s.phone), to: `/students/${s.id}` }))
    if (can('groups'))
      groups
        .filter((g) => matches(g.name, q))
        .slice(0, 5)
        .forEach((g) => out.push({ group: 'Guruhlar', key: 'g' + g.id, label: g.name, sub: cap(g.status), to: `/groups/${g.id}` }))
    if (can('leads'))
      leads
        .filter((l) => inBranch(l) && matches(`${l.full_name} ${l.phone}`, q))
        .slice(0, 5)
        .forEach((l) => out.push({ group: 'Lidlar', key: 'l' + l.id, label: l.full_name, sub: cap(l.status), to: `/leads?open=${l.id}` }))
    return out
  }, [q, students, groups, leads, can, studentVisible, inBranch])

  const go = (r) => {
    setOpen(false)
    setQ('')
    navigate(r.to)
  }

  if (!can('students') && !can('groups') && !can('leads')) return <div className="topbar-spacer" />

  return (
    <div className="topbar-search" ref={ref}>
      <div className="search-box">
        <Search aria-hidden />
        <input
          ref={inputRef}
          className="input"
          type="search"
          placeholder="O'quvchi, guruh yoki lid… (Ctrl+K)"
          aria-label="Umumiy qidiruv"
          value={q}
          onChange={(e) => {
            setQ(e.target.value)
            setOpen(true)
            setActive(0)
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault()
              setActive((a) => Math.min(a + 1, results.length - 1))
            } else if (e.key === 'ArrowUp') {
              e.preventDefault()
              setActive((a) => Math.max(a - 1, 0))
            } else if (e.key === 'Enter' && results[active]) {
              e.preventDefault()
              go(results[active])
            } else if (e.key === 'Escape') {
              setOpen(false)
              e.currentTarget.blur()
            }
          }}
        />
      </div>
      {open && q.trim().length >= 2 && (
        <div className="search-pop" role="listbox">
          {results.length === 0 && <div className="combo-empty">Hech narsa topilmadi</div>}
          {results.map((r, i) => (
            <div key={r.key}>
              {(i === 0 || results[i - 1].group !== r.group) && <div className="search-group">{r.group}</div>}
              <div
                role="option"
                aria-selected={i === active}
                className={`search-hit${i === active ? ' active' : ''}`}
                onMouseDown={(e) => {
                  e.preventDefault()
                  go(r)
                }}
                onMouseEnter={() => setActive(i)}
              >
                <span>{r.label}</span>
                <small>{r.sub}</small>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function BranchSwitcher() {
  const { allBranches, branchId, setBranch, user } = useAuth()
  const branches = useTable('branches')
  if (branches.length < 2) return null
  if (!allBranches) {
    const b = branches.find((x) => x.id === user?.branch_id)
    return b ? <span className="tag hide-mobile" title="Sizning filialingiz">{b.name}</span> : null
  }
  return (
    <select className="select" style={{ width: 'auto', maxWidth: 200 }} value={branchId ?? 'all'} onChange={(e) => setBranch(e.target.value === 'all' ? null : Number(e.target.value))} aria-label="Filial">
      <option value="all">Barcha filiallar</option>
      {branches.map((b) => (
        <option key={b.id} value={b.id}>
          {b.name}
        </option>
      ))}
    </select>
  )
}

const SEEN_KEY = (id) => `kursxona:seen:${id}`

function NotificationsBell() {
  const { user, student } = useAuth()
  const notifications = useTable('notifications')
  const [open, setOpen] = useState(false)
  const [seen, setSeen] = useState(() => {
    try {
      return Number(localStorage.getItem(SEEN_KEY(user.id))) || 0
    } catch {
      return 0
    }
  })
  const ref = useRef(null)
  useClickOutside(ref, open, () => setOpen(false))
  const mine = useMemo(
    () =>
      notifications
        .filter((n) => n.channel === 'push' && n.status === 'yuborildi' && (n.user_id === user.id || (student && n.student_id === student.id)))
        .sort((a, b) => b.id - a.id),
    [notifications, user.id, student],
  )
  const unread = mine.filter((n) => n.id > seen).length
  const toggle = () => {
    setOpen((o) => !o)
    if (!open && mine.length) {
      const top = mine[0].id
      setSeen(top)
      try {
        localStorage.setItem(SEEN_KEY(user.id), String(top))
      } catch {
        /* e'tiborsiz */
      }
    }
  }
  return (
    <div className="menu-wrap" ref={ref}>
      <button type="button" className="btn btn-ghost btn-icon" aria-label={`Xabarlar${unread ? `, ${unread} ta yangi` : ''}`} onClick={toggle} style={{ position: 'relative' }}>
        <Bell />
        {unread > 0 && <span className="bell-count">{unread}</span>}
      </button>
      {open && (
        <div className="menu" style={{ width: 340, maxWidth: 'calc(100vw - 24px)', maxHeight: 420, overflowY: 'auto' }}>
          <div className="menu-head strong">Xabarlar</div>
          {mine.length === 0 && <div className="combo-empty">Sizga xabar kelmagan</div>}
          {mine.slice(0, 20).map((n) => (
            <div key={n.id} className="notif-item">
              <span>{n.message}</span>
              <span className="small muted">{fmtDateTime(n.sent_at)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function UserMenu() {
  const { user, role, logout } = useAuth()
  const [open, setOpen] = useState(false)
  const [theme, setTheme] = useState(getThemePref)
  const ref = useRef(null)
  const navigate = useNavigate()
  useClickOutside(ref, open, () => setOpen(false))
  const chooseTheme = (t) => {
    setThemePref(t)
    setTheme(t)
  }
  return (
    <div className="menu-wrap" ref={ref}>
      <button type="button" className="btn btn-ghost" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="menu" style={{ paddingLeft: 6, paddingRight: 8 }}>
        <Avatar name={user.full_name} />
        <span className="hide-mobile" style={{ maxWidth: 150, overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {user.full_name.split(' ')[0]}
        </span>
        <ChevronDown aria-hidden />
      </button>
      {open && (
        <div className="menu" role="menu">
          <div className="menu-head">
            <div className="strong">{user.full_name}</div>
            <div className="small muted">
              {cap(role?.name || '')}, {fmtPhone(user.phone)}
            </div>
          </div>
          <div className="menu-sep" />
          <button
            type="button"
            className="menu-item"
            role="menuitem"
            onClick={() => {
              setOpen(false)
              navigate('/profile')
            }}
          >
            <User /> Profil va parol
          </button>
          <div className="menu-sep" />
          <div className="menu-head small muted" style={{ paddingBottom: 4 }}>
            Ko&apos;rinish
          </div>
          {[
            ['light', 'Yorug‘', Sun],
            ['dark', "Qorong'i", Moon],
            ['system', 'Tizim bo‘yicha', Monitor],
          ].map(([v, label, Icon]) => (
            <button key={v} type="button" className="menu-item" role="menuitemradio" aria-checked={theme === v} onClick={() => chooseTheme(v)}>
              <Icon /> {label}
              {theme === v && <span style={{ marginLeft: 'auto', color: 'var(--acc)' }}>✓</span>}
            </button>
          ))}
          <div className="menu-sep" />
          <button
            type="button"
            className="menu-item"
            role="menuitem"
            onClick={() => {
              setOpen(false)
              logout()
              navigate('/', { replace: true })
            }}
          >
            <LogOut /> Chiqish
          </button>
        </div>
      )}
    </div>
  )
}

export default function Layout() {
  const [navOpen, setNavOpen] = useState(false)
  const location = useLocation()
  const status = usePersistStatus()

  // Sahifa almashganda mobil menyuni yopish
  const [path, setPath] = useState(location.pathname)
  if (path !== location.pathname) {
    setPath(location.pathname)
    setNavOpen(false)
  }
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [location.pathname])

  return (
    <div className="app">
      <Sidebar open={navOpen} onNavigate={() => setNavOpen(false)} />
      {navOpen && <button type="button" className="scrim" aria-label="Menyuni yopish" onClick={() => setNavOpen(false)} />}
      <div className="main">
        <header className="topbar">
          <button type="button" className="btn btn-ghost btn-icon topbar-menu" aria-label="Menyu" onClick={() => setNavOpen(true)}>
            <Menu />
          </button>
          <GlobalSearch />
          <span className="hide-mobile">
            <BranchSwitcher />
          </span>
          <NotificationsBell />
          <UserMenu />
        </header>
        <main className="content">
          {status.error && (
            <div className="banner bad" role="alert">
              <span>{status.error}</span>
              {status.backend !== 'server' && <Link to="/settings">Sozlamalar</Link>}
            </div>
          )}
          {status.backend === 'server' && (
            <div className="banner info">
              Server rejimi: hozircha ma&apos;lumotlarni faqat ko&apos;rish mumkin. Qo&apos;shish va o&apos;zgartirish keyingi yangilanishda ishlaydi.
            </div>
          )}
          {status.backend === 'memory' && (
            <div className="banner">
              Brauzer ma&apos;lumot saqlashga ruxsat bermadi — sahifa yopilsa o&apos;zgarishlar yo&apos;qoladi. Oddiy (inkognito bo&apos;lmagan) oynada oching yoki Sozlamalardan zaxira nusxa oling.
            </div>
          )}
          <ErrorBoundary key={location.pathname}>
            <Suspense fallback={<Loading />}>
              <Outlet />
            </Suspense>
          </ErrorBoundary>
        </main>
      </div>
    </div>
  )
}
