// Serverdagi parol xeshi: scrypt (Node crypto).
// Format: scrypt$N$r$p$salt(base64url)$hash(base64url)
// Eski brauzer xeshlari (sha256$300$...) ham tekshiriladi; muvaffaqiyatli kirishda scrypt'ga yangilanadi.
import { scrypt, scryptSync, randomBytes, timingSafeEqual } from 'node:crypto'
import { deriveLegacy } from '../src/logic/auth.js'

const PARAMS = { N: 16384, r: 8, p: 1 }
const KEYLEN = 32
const MAX_PW = 256 // juda uzun parol bilan serverni band qilishning oldini olish

const b64 = (buf) => Buffer.from(buf).toString('base64url')

function parse(stored) {
  const [algo, N, r, p, salt, hash] = String(stored).split('$')
  if (algo !== 'scrypt' || !salt || !hash) return null
  const params = { N: Number(N), r: Number(r), p: Number(p) }
  if (![params.N, params.r, params.p].every(Number.isInteger)) return null
  // Bazadagi buzilgan/yolg'on parametrlar serverni osib qo'ymasin
  if (params.N > 1 << 20 || params.r > 32 || params.p > 16) return null
  return { params, salt: Buffer.from(salt, 'base64url'), hash: Buffer.from(hash, 'base64url') }
}

const fmt = (params, salt, key) => `scrypt$${params.N}$${params.r}$${params.p}$${b64(salt)}$${b64(key)}`
const opts = (params) => ({ ...params, maxmem: 256 * 1024 * 1024 })
const clip = (pw) => String(pw).slice(0, MAX_PW)

export function hashSync(password) {
  const salt = randomBytes(16)
  return fmt(PARAMS, salt, scryptSync(clip(password), salt, KEYLEN, opts(PARAMS)))
}

export function hashAsync(password) {
  const salt = randomBytes(16)
  return new Promise((resolve, reject) => {
    scrypt(clip(password), salt, KEYLEN, opts(PARAMS), (e, key) => (e ? reject(e) : resolve(fmt(PARAMS, salt, key))))
  })
}

function legacyVerify(password, stored) {
  const [algo, iter, salt, hash] = String(stored).split('$')
  if (algo !== 'sha256' || !salt || !hash) return false
  const n = Number(iter)
  if (!Number.isInteger(n) || n < 1 || n > 100000) return false
  const a = Buffer.from(deriveLegacy(clip(password), salt, n))
  const b = Buffer.from(hash)
  return a.length === b.length && timingSafeEqual(a, b)
}

export function verifySync(password, stored) {
  const s = parse(stored)
  if (!s) return legacyVerify(password, stored)
  if (!s.hash.length) return false
  const key = scryptSync(clip(password), s.salt, s.hash.length, opts(s.params))
  return timingSafeEqual(key, s.hash)
}

/** Kirishda ishlatiladi: hodisalar siklini band qilmaydi */
export function verifyAsync(password, stored) {
  const s = parse(stored)
  if (!s) return Promise.resolve(legacyVerify(password, stored))
  if (!s.hash.length) return Promise.resolve(false)
  return new Promise((resolve, reject) => {
    scrypt(clip(password), s.salt, s.hash.length, opts(s.params), (e, key) => (e ? reject(e) : resolve(timingSafeEqual(key, s.hash))))
  })
}

/** Xesh eskirganmi (sha256 yoki boshqa parametrlar) — kirishda yangilanadi */
export function needsRehash(stored) {
  const s = parse(stored)
  return !s || s.params.N !== PARAMS.N || s.params.r !== PARAMS.r || s.params.p !== PARAMS.p
}

// Foydalanuvchi topilmaganda ham bir xil vaqt sarflash uchun (telefon raqam borligini oshkor qilmaslik)
export const DUMMY_HASH = hashSync('kursxona-dummy-password')

export const serverHasher = { hash: hashSync, verify: verifySync }
