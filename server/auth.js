// Kirish, chiqish va sessiyalar.
// Sessiya tokeni faqat httpOnly cookie'da; bazada uning SHA-256 xeshi saqlanadi
// (baza o'g'irlansa ham tokenlar bilan kirib bo'lmaydi).

import { randomBytes, createHash } from 'node:crypto'
import { rows, find, update, getMeta, getSettings, DbError } from '../src/db/store.js'
import { normalizePhone } from '../src/lib/format.js'
import { validatePassword, isAdminRole } from '../src/logic/auth.js'
import { seedClean, DEMO_ACCOUNTS } from '../src/db/seed.js'
import { verifyAsync, needsRehash, hashAsync, DUMMY_HASH } from './password.js'
import { createLimiter } from './ratelimit.js'
import { HttpError, readJSON } from './http.js'

export const COOKIE = 'kx_session'
const SESSION_DAYS = 30
const TOUCH_MS = 5 * 60 * 1000 // last_seen_at ni ko'pi bilan 5 daqiqada bir yangilash
const LOGIN_WINDOW = 15 * 60 * 1000

const sha = (s) => createHash('sha256').update(s).digest('hex')

export function parseCookies(header) {
  const out = {}
  for (const part of String(header || '').split(';')) {
    const i = part.indexOf('=')
    if (i < 0) continue
    const k = part.slice(0, i).trim()
    if (!k || k in out) continue
    try {
      out[k] = decodeURIComponent(part.slice(i + 1).trim())
    } catch {
      /* noto'g'ri cookie — e'tiborsiz */
    }
  }
  return out
}

const isLoopback = (ip) => ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1'

/** Mijoz IP manzili. Lokal proksi (cloudflared, nginx) orqali kelsa — sarlavhadagi manzil. */
export function clientIp(req) {
  const ip = req.socket.remoteAddress || ''
  if (isLoopback(ip)) {
    const fwd = req.headers['cf-connecting-ip'] || String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()
    if (fwd) return fwd
  }
  return ip
}

const isHttps = (req) => !!req.socket.encrypted || req.headers['x-forwarded-proto'] === 'https'

function cookieHeader(req, value, maxAge) {
  return [
    `${COOKIE}=${value}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAge}`,
    ...(isHttps(req) ? ['Secure'] : []),
  ].join('; ')
}

/** Brauzerga beriladigan foydalanuvchi ma'lumoti (parol xeshisiz) */
export function publicUser(user) {
  const role = find('roles', user.role_id)
  const employee = rows('employees').find((e) => e.user_id === user.id) || null
  const student = rows('students').find((s) => s.user_id === user.id) || null
  return {
    id: user.id,
    full_name: user.full_name,
    phone: user.phone,
    branch_id: user.branch_id,
    role: role ? { id: role.id, name: role.name, permissions: Array.isArray(role.permissions) ? role.permissions : [] } : null,
    employee_id: employee?.id ?? null,
    student_id: student?.id ?? null,
  }
}

export function createAuth({ pool, engine, log = console, now = () => Date.now() }) {
  // Sessiya bekor qilinganda ochiq jonli ulanishlar (stream.js) darhol yopilishi uchun
  const revokeListeners = new Set()
  const revoked = (info) => {
    for (const fn of Array.from(revokeListeners)) fn(info)
  }
  const byPhone = createLimiter({ limit: 5, windowMs: LOGIN_WINDOW, now })
  const byIp = createLimiter({ limit: 30, windowMs: LOGIN_WINDOW, now })
  const pruneTimer = setInterval(() => {
    byPhone.prune()
    byIp.prune()
    pool.query('DELETE FROM app_sessions WHERE expires_at < now()').catch((e) => log.error('[auth] eski sessiyalarni tozalashda xato:', e.message))
  }, 60 * 60 * 1000)
  pruneTimer.unref()

  async function createSession(userId, req) {
    const token = randomBytes(32).toString('base64url')
    const expires = new Date(now() + SESSION_DAYS * 864e5).toISOString()
    await pool.query(
      'INSERT INTO app_sessions (token_hash, user_id, expires_at, ip, user_agent) VALUES ($1, $2, $3, $4, $5)',
      [sha(token), userId, expires, clientIp(req).slice(0, 64), String(req.headers['user-agent'] || '').slice(0, 300)],
    )
    return token
  }

  /** So'rovdagi sessiya: { user, role, tokenHash } yoki null */
  async function getSession(req) {
    const token = parseCookies(req.headers.cookie)[COOKIE]
    if (!token || token.length > 100) return null
    const tokenHash = sha(token)
    const r = await pool.query('SELECT user_id, last_seen_at FROM app_sessions WHERE token_hash = $1 AND expires_at > now()', [tokenHash])
    const s = r.rows[0]
    if (!s) return null
    const user = find('users', s.user_id)
    const role = user && find('roles', user.role_id)
    if (!user || !user.is_active || !role) return null
    if (now() - new Date(s.last_seen_at).getTime() > TOUCH_MS) {
      const expires = new Date(now() + SESSION_DAYS * 864e5).toISOString()
      await pool.query('UPDATE app_sessions SET last_seen_at = now(), expires_at = $2 WHERE token_hash = $1', [tokenHash, expires])
    }
    return { user, role, tokenHash }
  }

  /** Kirish talab qilinadigan manzillar uchun */
  async function requireSession(req) {
    const s = await getSession(req)
    if (!s) throw new HttpError(401, 'Tizimga qayta kiring')
    return s
  }

  async function destroyUserSessions(userId, exceptHash = null) {
    await pool.query('DELETE FROM app_sessions WHERE user_id = $1 AND token_hash IS DISTINCT FROM $2', [userId, exceptHash])
    revoked({ userId, exceptHash })
  }

  function retryError(ms) {
    const min = Math.max(1, Math.ceil(ms / 60000))
    return new HttpError(429, `Juda ko'p muvaffaqiyatsiz urinish. ${min} daqiqadan keyin qayta urinib ko'ring.`, { retryAfter: Math.ceil(ms / 1000) })
  }

  function sessionInfo(user) {
    const meta = getMeta()
    return {
      user: user ? publicUser(user) : null,
      setupNeeded: rows('users').length === 0,
      demo: !!meta.demo,
      // Demo rejimda kirish sahifasidagi tezkor tugmalar uchun (parollar baribir ochiq)
      demoAccounts: meta.demo ? DEMO_ACCOUNTS : undefined,
      centerName: getSettings().centerName || null,
    }
  }

  async function login(req, res) {
    const body = await readJSON(req, 4096)
    const phone = normalizePhone(body.phone)
    const password = typeof body.password === 'string' ? body.password : ''
    if (!phone) throw new DbError("Telefon raqamni to'liq kiriting: +998 XX XXX XX XX", { field: 'phone' })
    if (!password) throw new DbError('Parolni kiriting', { field: 'password' })

    const ip = clientIp(req)
    const wait = Math.max(byPhone.blockedFor(phone), byIp.blockedFor(ip))
    if (wait > 0) throw retryError(wait)

    // Urinish tekshiruvdan OLDIN hisoblanadi: bir vaqtda yuborilgan ko'p so'rov limitni aylanib o'tolmaydi.
    // Muvaffaqiyatli kirishda telefon hisoblagichi nolga qaytadi.
    byPhone.fail(phone)
    byIp.fail(ip)
    const user = rows('users').find((u) => u.phone === phone) || null
    // Foydalanuvchi bo'lmasa ham parol tekshiriladi — javob vaqtidan raqam borligini bilib bo'lmaydi
    const ok = await verifyAsync(password, user?.password_hash || DUMMY_HASH)
    if (!user || !ok) {
      const left = byPhone.blockedFor(phone)
      if (left > 0) throw retryError(left)
      throw new DbError("Telefon raqam yoki parol noto'g'ri", { field: 'password' })
    }
    if (!user.is_active) throw new DbError('Bu foydalanuvchi bloklangan. Administratorga murojaat qiling.', { field: 'phone' })
    if (!find('roles', user.role_id)) throw new DbError('Foydalanuvchiga rol biriktirilmagan', { field: 'phone' })
    byPhone.reset(phone)
    // IP bo'yicha faqat XATO urinishlar hisoblanadi: markazning bitta Wi-Fi'idan ko'p kishi kiradi
    byIp.undo(ip)

    const oldHash = user.password_hash
    const newHash = needsRehash(oldHash) ? await hashAsync(password) : null
    await engine.run(user.id, () => {
      const u = find('users', user.id)
      if (!u) return
      const patch = { last_login_at: new Date(now()).toISOString() }
      // Parol shu orada o'zgartirilgan bo'lsa, yangisini eskisi bilan almashtirib yubormaymiz
      if (newHash && u.password_hash === oldHash) patch.password_hash = newHash
      update('users', u.id, patch, { silent: true })
    })

    // Eski sessiya (bo'lsa) yopiladi — sessiya fiksatsiyasiga qarshi
    const prev = parseCookies(req.headers.cookie)[COOKIE]
    if (prev) {
      await pool.query('DELETE FROM app_sessions WHERE token_hash = $1', [sha(prev)])
      revoked({ tokenHash: sha(prev) })
    }
    const token = await createSession(user.id, req)
    res.setHeader('Set-Cookie', cookieHeader(req, token, SESSION_DAYS * 86400))
    return sessionInfo(find('users', user.id))
  }

  async function logout(req, res) {
    const token = parseCookies(req.headers.cookie)[COOKIE]
    if (token) {
      await pool.query('DELETE FROM app_sessions WHERE token_hash = $1', [sha(token)])
      revoked({ tokenHash: sha(token) })
    }
    res.setHeader('Set-Cookie', cookieHeader(req, '', 0))
    return { ok: true }
  }

  async function session(req) {
    const s = await getSession(req)
    return sessionInfo(s?.user || null)
  }

  /** Birinchi ishga tushirish: markaz, filial va administrator. Faqat foydalanuvchi bo'lmaganda. */
  async function setup(req, res) {
    const body = await readJSON(req, 8192)
    if (rows('users').length) throw new HttpError(409, 'Tizim allaqachon sozlangan')
    const adminName = String(body.adminName || '').trim()
    if (!adminName) throw new DbError("Administrator ismini kiriting", { field: 'adminName' })
    if (!normalizePhone(body.phone)) throw new DbError("Telefon raqam noto'g'ri", { field: 'phone' })
    const pwErr = validatePassword(body.password)
    if (pwErr) throw new DbError(pwErr, { field: 'password' })
    const { result: admin } = await engine.runExclusive(null, async () => {
      // Navbat ichida qayta tekshiramiz: ikki kishi bir vaqtda sozlasa, faqat bittasi o'tadi
      if (rows('users').length) throw new HttpError(409, 'Tizim allaqachon sozlangan')
      return seedClean({
        centerName: String(body.centerName || '').trim(),
        branchName: String(body.branchName || '').trim(),
        adminName,
        phone: body.phone,
        password: String(body.password),
      })
    })
    const token = await createSession(admin.id, req)
    res.setHeader('Set-Cookie', cookieHeader(req, token, SESSION_DAYS * 86400))
    return sessionInfo(find('users', admin.id))
  }

  return {
    routes: {
      'GET /api/session': session,
      'POST /api/login': login,
      'POST /api/logout': logout,
      'POST /api/setup': setup,
    },
    getSession,
    requireSession,
    destroyUserSessions,
    isAdmin: (s) => isAdminRole(s?.role),
    onRevoke(fn) {
      revokeListeners.add(fn)
      return () => revokeListeners.delete(fn)
    },
    stop: () => clearInterval(pruneTimer),
  }
}
