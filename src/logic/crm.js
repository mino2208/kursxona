// Lidlar va xabarnomalar.

import { rows, find, insert, update, transaction, DbError, getSettings, getActor } from '../db/store.js'
import { enroll } from './academic.js'
import { normalizePhone, fmtMoney, digits } from '../lib/format.js'
import { today } from '../lib/dates.js'

export const LEAD_STATUSES = ['yangi', "bog'lanildi", 'sinov darsi', 'yozildi', 'rad etdi']

export function addLeadActivity(leadId, { activity_type, note, next_contact_at, newStatus }) {
  return transaction(() => {
    const lead = find('leads', leadId)
    if (!lead) throw new DbError('Lid topilmadi')
    if (!getActor()) throw new DbError('Avval tizimga kiring')
    const act = insert('lead_activities', { lead_id: leadId, user_id: getActor(), activity_type, note, next_contact_at: next_contact_at || null })
    let status = newStatus || null
    if (!status && lead.status === 'yangi') status = "bog'lanildi"
    if (status && status !== lead.status) update('leads', leadId, { status })
    return act
  })
}

export function findStudentByPhone(phone) {
  const p = normalizePhone(phone)
  if (!p) return null
  return rows('students').find((s) => digits(s.phone) === digits(p)) || null
}

/** Lidni o'quvchiga aylantirish (ixtiyoriy ravishda guruhga yozib) */
export function convertLead(leadId, { branch_id, group_id, enroll_status = 'sinov', joined_at = today(), birth_date, gender } = {}) {
  return transaction(() => {
    const lead = find('leads', leadId)
    if (!lead) throw new DbError('Lid topilmadi')
    if (rows('students').some((s) => s.lead_id === leadId)) throw new DbError("Bu lid allaqachon o'quvchiga aylantirilgan")
    const student = insert('students', {
      branch_id: branch_id ?? lead.branch_id,
      lead_id: lead.id,
      full_name: lead.full_name,
      phone: lead.phone,
      birth_date,
      gender,
      status: 'faol',
    })
    if (group_id) enroll(student.id, Number(group_id), { status: enroll_status, joined_at })
    update('leads', leadId, { status: 'yozildi' })
    if (getActor()) insert('lead_activities', { lead_id: leadId, user_id: getActor(), activity_type: 'uchrashuv', note: `O'quvchiga aylantirildi (#${student.id})` })
    return student
  })
}

// ---------- Xabarnomalar ----------
export function recipientOf(n, maps) {
  if (n.parent_id) return { kind: 'Ota-ona', person: maps.parents.get(n.parent_id) }
  if (n.student_id) return { kind: "O'quvchi", person: maps.students.get(n.student_id) }
  if (n.user_id) return { kind: 'Xodim', person: maps.users.get(n.user_id) }
  return { kind: '—', person: null }
}

/** push xabarlar darhol ilova ichida yetkaziladi */
export function createNotification({ user_id = null, student_id = null, parent_id = null, channel, message }) {
  const recipients = [user_id, student_id, parent_id].filter((x) => x != null).length
  if (recipients !== 1) throw new DbError('Bitta qabul qiluvchini tanlang', { field: 'recipient' })
  if (channel === 'push') {
    const target = user_id ? find('users', user_id) : student_id ? find('students', student_id) : null
    if (parent_id) throw new DbError("Ota-onaga ilova ichidagi xabar yuborib bo'lmaydi — SMS yoki Telegram tanlang", { field: 'channel' })
    if (student_id && !target?.user_id) throw new DbError("Bu o'quvchining shaxsiy kabineti yo'q — SMS tanlang yoki kabinet oching", { field: 'channel' })
    return insert('notifications', { user_id, student_id, parent_id, channel, message, status: 'yuborildi', sent_at: new Date().toISOString() })
  }
  return insert('notifications', { user_id, student_id, parent_id, channel, message, status: 'navbatda' })
}

export function debtReminderText(student, debt) {
  const s = getSettings()
  return `Hurmatli ${student.full_name}! ${s.centerName || 'Kursxona'} o'quv markazida ${fmtMoney(debt)} to'lanmagan summa bor. Iltimos, to'lovni o'z vaqtida amalga oshiring.${s.phone ? ' Tel: ' + s.phone : ''}`
}

/** Qarzdorlarga eslatmalar: ota-ona (Telegram ID bo'lsa Telegram) yoki o'quvchining o'ziga SMS */
export function createDebtReminders(studentIds) {
  return transaction(() => {
    let n = 0
    for (const id of studentIds) {
      const s = find('students', id)
      if (!s || !(s.balance < 0)) continue
      const link = rows('student_parents').find((sp) => sp.student_id === id)
      const parent = link && find('parents', link.parent_id)
      const text = debtReminderText(s, -s.balance)
      if (parent) createNotification({ parent_id: parent.id, channel: parent.telegram_id ? 'telegram' : 'sms', message: text })
      else createNotification({ student_id: s.id, channel: 'sms', message: text })
      n++
    }
    return n
  })
}

export function markNotification(id, status) {
  return update('notifications', id, { status, sent_at: status === 'yuborildi' ? new Date().toISOString() : null })
}

/** Telegram Bot API orqali yuborish (bot tokeni Sozlamalarda kiritiladi) */
export function isBotToken(token) {
  return /^\d{5,}:[A-Za-z0-9_-]{20,}$/.test(String(token || '').trim())
}

export async function sendTelegram(token, chatId, text, { signal } = {}) {
  if (!isBotToken(token)) throw new Error("Bot tokeni noto'g'ri. Sozlamalarda tekshiring.")
  const body = new URLSearchParams({ chat_id: String(chatId), text })
  const res = await fetch(`https://api.telegram.org/bot${String(token).trim()}/sendMessage`, { method: 'POST', body, signal })
  let data = null
  try {
    data = await res.json()
  } catch {
    /* javob JSON emas */
  }
  if (!res.ok || !data?.ok) throw new Error(data?.description || `Telegram xatosi (${res.status})`)
  return data
}

export function smsLink(phone, text) {
  return `sms:${phone}?body=${encodeURIComponent(text)}`
}
