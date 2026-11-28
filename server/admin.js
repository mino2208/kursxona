// Butun baza bilan ishlash (faqat administrator, '*' ruxsati):
//   POST /api/admin/backup   { format: 'json' | 'sql' | 'schema' } → fayl matni
//   POST /api/admin/restore  { data: <JSON zaxira> }    → baza almashtiriladi
//   POST /api/admin/demo     {}                         → demo ma'lumotlar
//   POST /api/admin/wipe     { confirm: "O'CHIRISH" }    → bo'sh baza (sozlash oynasi)
// Tizim bo'sh bo'lsa (hali foydalanuvchi yo'q), sozlash oynasi uchun kirishsiz:
//   POST /api/setup/restore, POST /api/setup/demo
//
// Har bir xavfli amaldan OLDIN joriy holat backups/ papkasiga avtomatik saqlanadi.
// Amaldan keyin barcha sessiyalar yopiladi (TRUNCATE ... CASCADE) — hamma qayta kiradi.

import { mkdir, writeFile, readdir, unlink } from 'node:fs/promises'
import path from 'node:path'
import * as store from '../src/db/store.js'
import { seedDemo } from '../src/db/seed.js'
import { fullSQL } from '../src/db/sql.js'
import { HttpError, readJSON, SECURITY_HEADERS } from './http.js'

const KEEP_AUTO = 30 // avtomatik zaxiralardan nechtasi saqlanadi
const MAX_RESTORE = 200 * 1024 * 1024

const stamp = () => new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)

export function createAdminRoutes({ engine, auth, hub, backupDir, log = console }) {
  /** Joriy holatni diskka yozadi; eski avtomatik zaxiralarni tozalaydi. Baza bo'sh bo'lsa — null */
  async function autoBackup(reason) {
    const rows = Object.values(store.getState().tables).reduce((n, t) => n + t.length, 0)
    if (!rows) return null
    await mkdir(backupDir, { recursive: true })
    const file = path.join(backupDir, `avto-${stamp()}-${reason}.json`)
    await writeFile(file, JSON.stringify(store.exportData()), { mode: 0o600 })
    const all = (await readdir(backupDir)).filter((f) => f.startsWith('avto-') && f.endsWith('.json')).sort()
    for (const old of all.slice(0, Math.max(0, all.length - KEEP_AUTO))) await unlink(path.join(backupDir, old)).catch(() => {})
    return path.basename(file)
  }

  async function requireAdmin(req) {
    const s = await auth.requireSession(req)
    if (!auth.isAdmin(s)) throw new HttpError(403, 'Bu amalni faqat administrator bajara oladi')
    return s
  }

  const assertEmpty = () => {
    if (store.rows('users').length) throw new HttpError(409, 'Tizim allaqachon sozlangan')
  }

  /** Butun bazani almashtiruvchi amal: avto-zaxira → amal → hamma sessiyalardan chiqadi */
  async function replaceAll(actorId, reason, fn) {
    let saved = null
    await engine.runExclusive(actorId, async () => {
      saved = await autoBackup(reason)
      await fn()
    })
    hub.logoutAll('reset')
    log.info?.(`[admin] ${reason} bajarildi (avto-zaxira: ${saved || "yo'q — baza bo'sh edi"})`)
    return { ok: true, autoBackup: saved }
  }

  async function backup(req, res) {
    const s = await requireAdmin(req)
    const body = await readJSON(req, 1024)
    const format = body.format === 'sql' || body.format === 'schema' ? body.format : 'json'
    // Navbat ichida — yozuv o'rtasidagi yarim holat chiqmasin
    const { result: text } = await engine.runExclusive(s.user.id, async () =>
      format === 'json' ? JSON.stringify(store.exportData()) : fullSQL(store.getState(), { withData: format === 'sql' }),
    )
    const buf = Buffer.from(text, 'utf8')
    res.writeHead(200, {
      ...SECURITY_HEADERS,
      'Content-Type': format === 'json' ? 'application/json; charset=utf-8' : 'application/sql; charset=utf-8',
      'Content-Length': buf.length,
      'Cache-Control': 'no-store',
    })
    res.end(buf)
  }

  function checkBackupShape(data) {
    if (!data || data.app !== 'kursxona' || typeof data.tables !== 'object') throw new HttpError(422, 'Bu fayl Kursxona zaxira nusxasi emas')
    const users = Array.isArray(data.tables.users) ? data.tables.users : []
    if (users.some((u) => !u.password_hash)) {
      throw new HttpError(422, "Zaxirada parollar yo'q (to'liq bo'lmagan nusxa). Administrator olgan zaxirani tanlang.")
    }
  }

  async function restore(req, { setup = false } = {}) {
    const s = setup ? null : await requireAdmin(req)
    if (setup) assertEmpty()
    const body = await readJSON(req, MAX_RESTORE)
    checkBackupShape(body.data)
    return replaceAll(s?.user.id ?? null, 'tiklash', async () => {
      if (setup) assertEmpty()
      await store.importData(body.data)
    })
  }

  async function demo(req, { setup = false } = {}) {
    const s = setup ? null : await requireAdmin(req)
    if (setup) assertEmpty()
    await readJSON(req, 1024)
    return replaceAll(s?.user.id ?? null, 'demo', async () => {
      if (setup) assertEmpty()
      await seedDemo()
    })
  }

  async function wipe(req) {
    const s = await requireAdmin(req)
    const body = await readJSON(req, 1024)
    if (String(body.confirm || '').trim().toUpperCase() !== "O'CHIRISH") throw new HttpError(422, "Tasdiqlash uchun O'CHIRISH deb yozing")
    return replaceAll(s.user.id, 'tozalash', () => store.replaceState(store.emptyState()))
  }

  return {
    routes: {
      'POST /api/admin/backup': backup,
      'POST /api/admin/restore': (req) => restore(req),
      'POST /api/admin/demo': (req) => demo(req),
      'POST /api/admin/wipe': wipe,
      'POST /api/setup/restore': (req) => restore(req, { setup: true }),
      'POST /api/setup/demo': (req) => demo(req, { setup: true }),
    },
    autoBackup,
  }
}
