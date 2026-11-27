import { sha256, randomHex } from '../lib/sha256.js'
import { normalizePhone } from '../lib/format.js'
import { rows, find, update, insert, transaction, DbError } from '../db/store.js'

const ITER = 300

/** Eski (brauzer) xesh: sha256$ITER$salt$hash. Serverda faqat tekshirish uchun ishlatiladi. */
export function deriveLegacy(password, salt, iter) {
  let h = sha256(salt + ':' + password)
  for (let i = 1; i < iter; i++) h = sha256(h + salt)
  return h
}

// Serverda kuchliroq xeshlovchi (scrypt) o'rnatiladi: setPasswordHasher({ hash, verify }).
// Brauzerda (serversiz rejim) sof JS sha256 ishlatiladi.
let hasher = null
export function setPasswordHasher(h) {
  hasher = h
}

export function hashPassword(password) {
  if (hasher) return hasher.hash(String(password))
  const salt = randomHex(12)
  return `sha256$${ITER}$${salt}$${deriveLegacy(password, salt, ITER)}`
}

export function verifyPassword(password, stored) {
  if (!stored || typeof stored !== 'string') return false
  if (hasher) return hasher.verify(String(password), stored)
  const [algo, iter, salt, hash] = stored.split('$')
  if (algo !== 'sha256' || !salt || !hash) return false
  return deriveLegacy(password, salt, Number(iter) || 1) === hash
}

export function validatePassword(pw) {
  if (!pw || String(pw).length < 6) return "Parol kamida 6 ta belgidan iborat bo'lsin"
  return null
}

export function findUserByPhone(phone) {
  const p = normalizePhone(phone)
  if (!p) return null
  return rows('users').find((u) => u.phone === p) || null
}

export function authenticate(phone, password) {
  const p = normalizePhone(phone)
  if (!p) throw new DbError("Telefon raqamni to'liq kiriting: +998 XX XXX XX XX", { field: 'phone' })
  const user = rows('users').find((u) => u.phone === p)
  if (!user || !verifyPassword(password, user.password_hash)) {
    throw new DbError("Telefon raqam yoki parol noto'g'ri", { field: 'password' })
  }
  if (!user.is_active) throw new DbError('Bu foydalanuvchi bloklangan. Administratorga murojaat qiling.', { field: 'phone' })
  const role = find('roles', user.role_id)
  if (!role) throw new DbError("Foydalanuvchiga rol biriktirilmagan", { field: 'phone' })
  update('users', user.id, { last_login_at: new Date().toISOString() }, { silent: true })
  return user
}

/** Yangi foydalanuvchi (parol xeshlanadi) */
export function createUser({ full_name, phone, password, role_id, branch_id = null, is_active = true }) {
  const p = normalizePhone(phone)
  if (!p) throw new DbError("Telefon raqam noto'g'ri", { field: 'phone' })
  const err = validatePassword(password)
  if (err) throw new DbError(err, { field: 'password' })
  return insert('users', { full_name, phone: p, password_hash: hashPassword(password), role_id, branch_id, is_active })
}

export function setPassword(userId, password) {
  const err = validatePassword(password)
  if (err) throw new DbError(err, { field: 'password' })
  return update('users', userId, { password_hash: hashPassword(password) })
}

export function isAdminRole(role) {
  return !!role && Array.isArray(role.permissions) && role.permissions.includes('*')
}

/** Kamida bitta faol administrator qolishi shart */
export function assertAdminRemains() {
  const adminRoles = new Set(rows('roles').filter(isAdminRole).map((r) => r.id))
  const n = rows('users').filter((u) => u.is_active && adminRoles.has(u.role_id)).length
  if (n === 0) throw new DbError("Tizimda kamida bitta faol administrator qolishi kerak")
}

export function safeUserChange(fn) {
  return transaction(() => {
    const res = fn()
    assertAdminRemains()
    return res
  })
}
