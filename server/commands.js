// Yozuv amallari serverda:
//   POST /api/cmd            { name, args }      — src/commands dagi buyruq
//   POST /api/password       { current, password } — o'z parolini almashtirish
//   POST /api/telegram/send  { id }              — navbatdagi xabarni Telegram orqali yuborish
//
// Har bir buyruq uchun ikki bosqichli tekshiruv:
//   1) buyruqning o'z ruxsati (allow) — rol ruxsatlari, o'qituvchi cheklovi, huquqni oshirishga qarshi
//   2) yozish doirasi = o'qish doirasi: o'zgargan har bir qator (va u ishora qilgan yozuvlar)
//      foydalanuvchiga ko'rinadigan bo'lishi shart. Aks holda amal bekor qilinadi, bazaga hech narsa yozilmaydi.

import { COMMANDS } from '../src/commands/index.js'
import { TABLES, TABLE } from '../src/db/schema.js'
import { find, rows, getSettings, DbError } from '../src/db/store.js'
import { setPassword } from '../src/logic/auth.js'
import { recipientOf, markNotification, sendTelegram, isBotToken } from '../src/logic/crm.js'
import { viewerContext, computeView, rowKey } from './visibility.js'
import { verifyAsync } from './password.js'
import { createLimiter } from './ratelimit.js'
import { HttpError, readJSON } from './http.js'

const FORBIDDEN = "Bu amal sizga ruxsat etilmagan ma'lumotga tegadi"
// Bu jadvallar foydalanuvchiga ko'rinmasa ham tizimning o'zi yozadi
const SYSTEM_TABLES = new Set(['audit_logs'])

function keySets(view) {
  const m = {}
  for (const t of TABLES) m[t.name] = new Set(view.tables[t.name].map((r) => rowKey(t.name, r)))
  return m
}

/**
 * Yozish doirasini tekshiradi. prev/next — butun holat, diff — pg.diffState() natijasi.
 * Qo'shilgan qator: keyin ko'rinadigan; o'zgargan: oldin ham, keyin ham; o'chirilgan: oldin ko'rinadigan.
 * Yozilgan qatorlarning tashqi kalitlari oldin ko'ringan (yoki shu amalda yaratilgan) yozuvlarga ishora qilishi kerak.
 */
export function verifyScope(userId, prev, next, diff, { allowSettings = false } = {}) {
  const ctxBefore = viewerContext(prev, userId)
  if (!ctxBefore) throw new HttpError(401, 'Tizimga qayta kiring')
  const ctxAfter = viewerContext(next, userId) || ctxBefore
  const before = keySets(computeView(prev, ctxBefore))
  const after = keySets(computeView(next, ctxAfter))
  const inserted = {}
  const prevRows = {}
  for (const ch of diff.changes) {
    const prevMap = new Map((prev.tables[ch.table] || []).map((r) => [rowKey(ch.table, r), r]))
    prevRows[ch.table] = prevMap
    inserted[ch.table] = new Set(ch.upserts.map((r) => rowKey(ch.table, r)).filter((k) => !prevMap.has(k)))
  }
  const deny = (table) => {
    throw new DbError(`${FORBIDDEN} (${TABLE[table].label.toLowerCase()})`, { code: 'forbidden' })
  }
  for (const ch of diff.changes) {
    if (SYSTEM_TABLES.has(ch.table)) continue
    const def = TABLE[ch.table]
    for (const r of ch.upserts) {
      const k = rowKey(ch.table, r)
      const old = prevRows[ch.table].get(k)
      if (old && !before[ch.table].has(k)) deny(ch.table)
      if (!after[ch.table].has(k)) deny(ch.table)
      for (const col of def.columns) {
        if (!col.fk) continue
        const v = r[col.name]
        if (v == null || (old && old[col.name] === v)) continue
        const fk = String(v)
        if (!before[col.fk].has(fk) && !inserted[col.fk]?.has(fk)) deny(col.fk)
      }
    }
    for (const r of ch.deletes) {
      if (!before[ch.table].has(rowKey(ch.table, r))) deny(ch.table)
    }
  }
  if (diff.meta !== undefined && !allowSettings) {
    if (JSON.stringify(prev.meta.settings || {}) !== JSON.stringify(next.meta.settings || {})) {
      throw new DbError("Sozlamalarni bu amal orqali o'zgartirib bo'lmaydi", { code: 'forbidden' })
    }
  }
}

function scrubResult(v) {
  if (v && typeof v === 'object' && !Array.isArray(v) && 'password_hash' in v) {
    const c = { ...v }
    delete c.password_hash
    return c
  }
  return v
}

export function createCommandRoutes({ engine, auth, log = console }) {
  const pwFails = createLimiter({ limit: 5, windowMs: 15 * 60 * 1000 })

  async function context(req) {
    const s = await auth.requireSession(req)
    const ctx = viewerContext(engine.getState(), s.user.id)
    if (!ctx) throw new HttpError(401, 'Tizimga qayta kiring')
    return { s, ctx }
  }

  async function cmd(req) {
    const body = await readJSON(req, 1024 * 1024)
    const name = typeof body?.name === 'string' ? body.name : ''
    const args = body?.args && typeof body.args === 'object' && !Array.isArray(body.args) ? body.args : {}
    const command = Object.prototype.hasOwnProperty.call(COMMANDS, name) ? COMMANDS[name] : null
    if (!command) throw new HttpError(404, "Noma'lum amal")
    const { s } = await context(req)

    const after = []
    const { result, seq } = await engine.run(
      s.user.id,
      () => {
        // Ruxsat navbat ichida, eng so'nggi holat bo'yicha tekshiriladi
        const ctx = viewerContext(engine.getState(), s.user.id)
        if (!ctx) throw new HttpError(401, 'Tizimga qayta kiring')
        const ok = command.allow(ctx, args)
        if (ok !== true) throw new HttpError(403, typeof ok === 'string' ? ok : "Bu amal uchun ruxsatingiz yo'q")
        return command.run(args, { ...ctx, after: (x) => after.push(x) })
      },
      { verify: (prev, next, diff) => verifyScope(s.user.id, prev, next, diff, { allowSettings: name === 'settings.update' }) },
    )
    for (const a of after) {
      if (a.revokeUser != null) await auth.destroyUserSessions(a.revokeUser, a.revokeUser === s.user.id ? s.tokenHash : null)
    }
    return { result: scrubResult(result) ?? null, seq }
  }

  async function changePassword(req) {
    const body = await readJSON(req, 4096)
    const { s } = await context(req)
    const key = 'u:' + s.user.id
    const wait = pwFails.blockedFor(key)
    if (wait > 0) throw new HttpError(429, `Juda ko'p urinish. ${Math.ceil(wait / 60000)} daqiqadan keyin qayta urinib ko'ring.`, { retryAfter: Math.ceil(wait / 1000) })
    pwFails.fail(key)
    const current = typeof body.current === 'string' ? body.current : ''
    if (!(await verifyAsync(current, find('users', s.user.id)?.password_hash || ''))) {
      throw new DbError("Joriy parol noto'g'ri", { field: 'current' })
    }
    pwFails.reset(key)
    const { seq } = await engine.run(s.user.id, () => setPassword(s.user.id, typeof body.password === 'string' ? body.password : ''))
    // Boshqa qurilmalardagi sessiyalar yopiladi, joriysi qoladi
    await auth.destroyUserSessions(s.user.id, s.tokenHash)
    return { ok: true, seq }
  }

  async function telegramSend(req) {
    const body = await readJSON(req, 4096)
    const { s, ctx } = await context(req)
    if (!ctx.can('notifications')) throw new HttpError(403, "Bu amal uchun ruxsatingiz yo'q")
    const id = Number(body.id)
    const visible = computeView(engine.getState(), ctx).tables.notifications.some((n) => n.id === id)
    const n = visible ? find('notifications', id) : null
    if (!n) throw new DbError('Xabar topilmadi', { code: 'notfound' })
    if (n.channel !== 'telegram') throw new DbError('Bu xabar Telegram orqali yuborilmaydi')
    const token = getSettings().telegramToken
    if (!isBotToken(token)) throw new DbError('Telegram bot tokeni kiritilmagan — Sozlamalar bo‘limida kiriting')
    const maps = { parents: new Map(rows('parents').map((p) => [p.id, p])), students: new Map(rows('students').map((x) => [x.id, x])), users: new Map(rows('users').map((u) => [u.id, u])) }
    const person = recipientOf(n, maps).person
    const mark = (status) => engine.run(s.user.id, () => markNotification(id, status))
    if (!person?.telegram_id) {
      await mark('xato')
      throw new DbError(`${person?.full_name || 'Qabul qiluvchi'}: Telegram chat ID yo'q`)
    }
    try {
      await sendTelegram(token, person.telegram_id, n.message, { signal: AbortSignal.timeout(15000) })
    } catch (e) {
      await mark('xato')
      log.error('[telegram] yuborilmadi:', e.message)
      throw new DbError(`Telegram: ${e.name === 'TimeoutError' ? 'javob kelmadi (internetni tekshiring)' : e.message}`)
    }
    const { seq } = await mark('yuborildi')
    return { ok: true, seq }
  }

  return {
    'POST /api/cmd': cmd,
    'POST /api/password': changePassword,
    'POST /api/telegram/send': telegramSend,
  }
}
