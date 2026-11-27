import { tsDate, tsTime, diffDays, today } from './dates.js'

export const MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr']
// Grafik o'qlari uchun qisqa nomlar (iyun/iyul farqlanishi uchun 4 harf)
export const MONTHS_SHORT = ['Yan', 'Fev', 'Mar', 'Apr', 'May', 'Iyun', 'Iyul', 'Avg', 'Sen', 'Okt', 'Noy', 'Dek']
export const WEEKDAYS = ['Dushanba', 'Seshanba', 'Chorshanba', 'Payshanba', 'Juma', 'Shanba', 'Yakshanba']
export const WD_SHORT = ['Du', 'Se', 'Cho', 'Pa', 'Ju', 'Sha', 'Ya']

export const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s)

export const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100

export function sum(list, key) {
  let s = 0
  for (const x of list) s += Number(typeof key === 'function' ? key(x) : key ? x[key] : x) || 0
  return round2(s)
}

const NBSP = '\u00a0'

export function fmtNum(n, frac) {
  if (n == null || Number.isNaN(Number(n))) return '—'
  const v = Number(n)
  const digits = frac ?? (Number.isInteger(round2(v)) ? 0 : 2)
  const [i, f] = Math.abs(v).toFixed(digits).split('.')
  const int = i.replace(/\B(?=(\d{3})+(?!\d))/g, NBSP)
  return (v < 0 && Math.abs(v) >= 0.005 ? '−' : '') + int + (f ? ',' + f : '')
}

export function fmtMoney(n) {
  if (n == null || Number.isNaN(Number(n))) return '—'
  return fmtNum(n) + NBSP + "so'm"
}

/** Qisqa ko'rinish: 12,5 mln */
export function fmtMoneyShort(n) {
  const v = Number(n) || 0
  const a = Math.abs(v)
  if (a >= 1e9) return fmtNum(Math.round(v / 1e8) / 10, a >= 1e10 ? 0 : 1) + NBSP + 'mlrd'
  if (a >= 1e6) return fmtNum(Math.round(v / 1e5) / 10, a >= 1e8 ? 0 : 1) + NBSP + 'mln'
  if (a >= 1e3) return fmtNum(Math.round(v / 1e3)) + NBSP + 'ming'
  return fmtNum(v)
}

export function fmtDate(s) {
  if (!s) return '—'
  const [y, m, d] = String(s).slice(0, 10).split('-')
  return `${d}.${m}.${y}`
}

export function fmtDateLong(s, withYear = true) {
  if (!s) return '—'
  const [y, m, d] = String(s).slice(0, 10).split('-').map(Number)
  return `${d}-${MONTHS[m - 1]}${withYear ? `, ${y}` : ''}`
}

export function fmtMonth(s) {
  if (!s) return '—'
  const [y, m] = String(s).split('-').map(Number)
  return `${cap(MONTHS[m - 1])} ${y}`
}

export function fmtDateTime(ts) {
  if (!ts) return '—'
  return `${fmtDate(tsDate(ts))} ${tsTime(ts)}`
}

export function fmtTime(t) {
  return t ? String(t).slice(0, 5) : '—'
}

export function relDay(date, ref = today()) {
  if (!date) return ''
  const n = diffDays(ref, date)
  if (n === 0) return 'bugun'
  if (n === 1) return 'ertaga'
  if (n === -1) return 'kecha'
  return n > 0 ? `${n} kundan keyin` : `${-n} kun oldin`
}

/** +998901234567 -> +998 90 123 45 67 */
export function fmtPhone(p) {
  if (!p) return '—'
  const d = String(p).replace(/\D/g, '')
  if (d.length === 12 && d.startsWith('998')) {
    return `+998 ${d.slice(3, 5)} ${d.slice(5, 8)} ${d.slice(8, 10)} ${d.slice(10)}`
  }
  return String(p)
}

/** Har qanday yozuvni +998XXXXXXXXX ko'rinishiga keltiradi, noto'g'ri bo'lsa null */
export function normalizePhone(input) {
  let d = String(input ?? '').replace(/\D/g, '')
  if (d.length === 9) d = '998' + d
  if (d.length === 12 && d.startsWith('998')) return '+' + d
  return null
}

export function initials(name) {
  return String(name || '?')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase()
}

export const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0)

/** Qidiruv uchun normallashtirish: kichik harf, apostrof turlarini birlashtirish */
export function norm(s) {
  return String(s ?? '')
    .toLowerCase()
    .replace(/[ʻʼ`‘’´]/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
}

export const digits = (s) => String(s ?? '').replace(/\D/g, '')

/** Matn qidiruvi: so'zlar bo'yicha yoki telefon raqamlari bo'yicha */
export function matches(text, query) {
  const q = norm(query)
  if (!q) return true
  const t = norm(text)
  if (q.split(' ').every((part) => t.includes(part))) return true
  const qd = digits(query)
  return qd.length >= 3 && digits(text).includes(qd)
}
