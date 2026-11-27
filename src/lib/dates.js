// Sana va vaqt yordamchilari.
// Barcha sanalar mahalliy vaqt bo'yicha 'YYYY-MM-DD' satr ko'rinishida saqlanadi
// (toISOString() UTC qaytaradi va Toshkentda ertalab 5 gacha kechagi sanani beradi).

const pad = (n) => String(n).padStart(2, '0')

export function toISO(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function today() {
  return toISO(new Date())
}

export function parseISO(s) {
  const [y, m, d] = String(s).slice(0, 10).split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function isISODate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false
  const d = parseISO(s)
  return !Number.isNaN(d.getTime()) && toISO(d) === s
}

export function daysInMonth(s) {
  const [y, m] = String(s).split('-').map(Number)
  return new Date(y, m, 0).getDate()
}

export function addDays(s, n) {
  const d = parseISO(s)
  d.setDate(d.getDate() + n)
  return toISO(d)
}

export function addMonths(s, n) {
  const d = parseISO(s)
  const day = d.getDate()
  d.setDate(1)
  d.setMonth(d.getMonth() + n)
  const dim = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()
  d.setDate(Math.min(day, dim))
  return toISO(d)
}

export const monthStart = (s) => String(s).slice(0, 7) + '-01'
export const monthEnd = (s) => String(s).slice(0, 7) + '-' + pad(daysInMonth(s))

/** 1 = dushanba … 7 = yakshanba */
export function isoWeekday(s) {
  const w = parseISO(s).getDay()
  return w === 0 ? 7 : w
}

export const weekStart = (s) => addDays(s, 1 - isoWeekday(s))

/** b - a, kunlarda */
export function diffDays(a, b) {
  return Math.round((parseISO(b) - parseISO(a)) / 86400000)
}

export function eachDay(from, to) {
  const out = []
  if (!from || !to || from > to) return out
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d)
  return out
}

/** Oylar ro'yxati: ikkalasi ham 'YYYY-MM-01' bo'lsin */
export function eachMonth(from, to) {
  const out = []
  let m = monthStart(from)
  const end = monthStart(to)
  while (m <= end) {
    out.push(m)
    m = addMonths(m, 1)
  }
  return out
}

export const maxDate = (...ds) => ds.filter(Boolean).sort().at(-1) || null
export const minDate = (...ds) => ds.filter(Boolean).sort()[0] || null

export const nowISO = () => new Date().toISOString()

/** Vaqt belgisining mahalliy sanasi */
export function tsDate(ts) {
  return ts ? toISO(new Date(ts)) : null
}

export function tsTime(ts) {
  if (!ts) return ''
  const d = new Date(ts)
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** datetime-local input qiymati */
export function toLocalInput(ts) {
  if (!ts) return ''
  const d = new Date(ts)
  return `${toISO(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function fromLocalInput(v) {
  if (!v) return null
  const [date, time = '00:00'] = String(v).split('T')
  const [y, m, d] = date.split('-').map(Number)
  const [hh, mm] = time.split(':').map(Number)
  const res = new Date(y, m - 1, d, hh || 0, mm || 0)
  return Number.isNaN(res.getTime()) ? null : res.toISOString()
}

/** Mahalliy sana + vaqt -> ISO vaqt belgisi */
export function atTime(dateISO, time = '00:00') {
  return fromLocalInput(`${dateISO}T${time}`)
}

export function timeToMin(t) {
  if (!t) return 0
  const [h, m] = String(t).split(':').map(Number)
  return h * 60 + (m || 0)
}

export function minToTime(n) {
  const v = ((Math.round(n) % 1440) + 1440) % 1440
  return `${pad(Math.floor(v / 60))}:${pad(v % 60)}`
}

export const addMinutes = (t, n) => minToTime(timeToMin(t) + n)

export function nowTime() {
  const d = new Date()
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function age(birth, ref = today()) {
  if (!birth) return null
  const [by, bm, bd] = birth.split('-').map(Number)
  const [ry, rm, rd] = ref.split('-').map(Number)
  let a = ry - by
  if (rm < bm || (rm === bm && rd < bd)) a--
  return a
}
