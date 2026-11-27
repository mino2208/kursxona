// Kursxona serveri: API + tayyor frontend (dist/) bitta portda.
//   npm run build && npm run server        → http://localhost:8080
// Sozlamalar muhit o'zgaruvchilari orqali: PORT, HOST, PGDATABASE, PGHOST, PGUSER, PGPASSWORD.

import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createPool } from './pg.js'
import { createEngine } from './engine.js'
import { sendJSON, staticHandler, HttpError, SECURITY_HEADERS } from './http.js'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const PORT = Number(process.env.PORT) || 8080
const HOST = process.env.HOST || '0.0.0.0'

export async function createServer({ pool = createPool(), distDir = path.join(ROOT, 'dist'), log = console } = {}) {
  const engine = createEngine(pool, { log })
  const info = await engine.start()
  const serveStatic = staticHandler(distDir)

  const routes = {
    'GET /api/health': async () => ({ ok: true, db: 'postgresql', hasData: info.hasData }),
  }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost')
    try {
      if (url.pathname.startsWith('/api/')) {
        const handler = routes[`${req.method} ${url.pathname}`]
        if (!handler) throw new HttpError(404, 'Bunday manzil yo‘q')
        const data = await handler(req, res, url)
        if (!res.writableEnded) sendJSON(res, 200, data)
        return
      }
      if (await serveStatic(req, res)) return
      res.writeHead(404, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' })
      res.end('Topilmadi')
    } catch (e) {
      const status = e.status || (e.name === 'DbError' ? 422 : 500)
      if (status >= 500) log.error('[http]', req.method, url.pathname, e)
      if (res.headersSent) return res.destroy()
      sendJSON(res, status, {
        error: status >= 500 ? 'Serverda kutilmagan xato' : e.message,
        field: e.field || undefined,
        code: e.code || undefined,
        ...(e.extra || {}),
      })
    }
  })

  return { server, engine, pool, info }
}

// To'g'ridan-to'g'ri ishga tushirilganda (node server/index.js)
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { server, engine, pool, info } = await createServer().catch((e) => {
    console.error('Server ishga tushmadi:', e.message)
    process.exit(1)
  })
  server.listen(PORT, HOST, () => {
    const rows = Object.values(engine.getState().tables).reduce((n, t) => n + t.length, 0)
    console.log(`Kursxona serveri: http://localhost:${PORT}  (baza: ${info.created ? 'yangi yaratildi' : 'ulandi'}, ${rows} ta yozuv)`)
  })
  const stop = async () => {
    server.close()
    await engine.idle()
    await pool.end()
    process.exit(0)
  }
  process.on('SIGINT', stop)
  process.on('SIGTERM', stop)
}
