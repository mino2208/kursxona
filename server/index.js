// Kursxona serveri: API + tayyor frontend (dist/) bitta portda.
//   npm run build && npm run server        → http://localhost:8080
// Sozlamalar muhit o'zgaruvchilari orqali: PORT, HOST, PGDATABASE, PGHOST, PGUSER, PGPASSWORD.

import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createPool } from './pg.js'
import { createEngine } from './engine.js'
import { createAuth } from './auth.js'
import { createStreamHub } from './stream.js'
import { createCommandRoutes } from './commands.js'
import { createAdminRoutes } from './admin.js'
import { ensureLessonHorizon } from '../src/logic/academic.js'
import { today } from '../src/lib/dates.js'
import { sendJSON, staticHandler, HttpError, SECURITY_HEADERS } from './http.js'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const PORT = Number(process.env.PORT) || 8080
const HOST = process.env.HOST || '0.0.0.0'

/**
 * Saytlararo so'rovlarga (CSRF) qarshi: o'zgartiruvchi so'rovlar faqat shu saytning o'zidan.
 * Brauzer boshqa saytdan yuborilgan so'rovga Origin sarlavhasini albatta qo'shadi.
 */
function checkOrigin(req) {
  if (req.method === 'GET' || req.method === 'HEAD') return
  const origin = req.headers.origin
  if (!origin) return // brauzer bo'lmagan mijoz (curl, testlar) — cookie'siz baribir kira olmaydi
  let host
  try {
    host = new URL(origin).host
  } catch {
    throw new HttpError(403, "So'rov manbasi noto'g'ri")
  }
  const allowed = [req.headers.host, req.headers['x-forwarded-host']].filter(Boolean)
  if (!allowed.includes(host)) throw new HttpError(403, "Boshqa saytdan yuborilgan so'rov rad etildi")
}

export async function createServer({ pool = createPool(), distDir = path.join(ROOT, 'dist'), backupDir = process.env.BACKUP_DIR || path.join(ROOT, 'backups'), log = console, now, maintain = true } = {}) {
  const engine = createEngine(pool, { log })
  const info = await engine.start()
  const auth = createAuth({ pool, engine, log, now })
  const hub = createStreamHub({ engine, auth, pool, log })
  const serveStatic = staticHandler(distDir, { injectHead: '<meta name="kursxona-server" content="1">' })

  // Har kuni: faol guruhlar uchun kelgusi darslarni yaratish (avval brauzerda bajarilardi)
  let lastMaintenance = null
  async function maintenance() {
    const t = today()
    if (t === lastMaintenance) return
    try {
      await engine.run(null, () => ensureLessonHorizon())
      lastMaintenance = t
    } catch (e) {
      log.error('[maintenance] darslarni yaratishda xato:', e)
    }
  }
  if (maintain) await maintenance()
  const maintenanceTimer = maintain ? setInterval(maintenance, 10 * 60 * 1000) : null
  maintenanceTimer?.unref()

  const routes = {
    'GET /api/health': async () => ({ ok: true }),
    ...auth.routes,
    ...createCommandRoutes({ engine, auth, log }),
    ...createAdminRoutes({ engine, auth, hub, backupDir, log }).routes,
    'GET /api/events': (req, res) => hub.handle(req, res),
  }

  const server = http.createServer(async (req, res) => {
    let url
    try {
      url = new URL(req.url, 'http://localhost')
    } catch {
      res.writeHead(400).end()
      return
    }
    try {
      if (url.pathname.startsWith('/api/')) {
        checkOrigin(req)
        const handler = routes[`${req.method} ${url.pathname}`]
        if (!handler) throw new HttpError(404, 'Bunday manzil yo‘q')
        const data = await handler(req, res, url)
        if (!res.headersSent) sendJSON(res, 200, data)
        return
      }
      if (await serveStatic(req, res)) return
      res.writeHead(404, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' })
      res.end('Topilmadi')
    } catch (e) {
      const status = e.status || (e.name === 'DbError' ? 422 : 500)
      if (status >= 500) log.error('[http]', req.method, url.pathname, e)
      if (res.headersSent) return res.destroy()
      const headers = {}
      if (e.extra?.retryAfter) headers['Retry-After'] = String(e.extra.retryAfter)
      if (e.extra?.closeConnection) headers.Connection = 'close'
      sendJSON(
        res,
        status,
        {
          error: status >= 500 ? 'Serverda kutilmagan xato' : e.message,
          field: e.field || undefined,
          code: e.code || undefined,
          retryAfter: e.extra?.retryAfter,
        },
        headers,
      )
    }
  })

  async function close() {
    clearInterval(maintenanceTimer)
    hub.stop()
    const closed = new Promise((r) => server.close(() => r()))
    server.closeIdleConnections?.()
    await closed
    auth.stop()
    await engine.stop()
  }

  return { server, engine, auth, hub, pool, info, close }
}

// To'g'ridan-to'g'ri ishga tushirilganda (node server/index.js)
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const pool = createPool()
  const app = await createServer({ pool }).catch(async (e) => {
    console.error('Server ishga tushmadi:', e.message)
    await pool.end().catch(() => {})
    process.exit(1)
  })
  app.server.listen(PORT, HOST, () => {
    const rows = Object.values(app.engine.getState().tables).reduce((n, t) => n + t.length, 0)
    console.log(`Kursxona serveri: http://localhost:${PORT}  (baza: ${app.info.created ? 'yangi yaratildi' : 'ulandi'}, ${rows} ta yozuv)`)
  })
  let stopping = false
  const stop = async () => {
    if (stopping) return
    stopping = true
    // Ochiq (keep-alive) ulanishlar to'xtashni kechiktirmasin
    setTimeout(() => process.exit(0), 5000).unref()
    app.server.closeAllConnections?.()
    await app.close().catch(() => {})
    await pool.end().catch(() => {})
    process.exit(0)
  }
  process.on('SIGINT', stop)
  process.on('SIGTERM', stop)
}
