// Jonli yangilanish (Server-Sent Events): GET /api/events
//   1) ulanganda — 'snapshot': foydalanuvchiga ko'rinadigan barcha ma'lumotlar
//   2) har bir yozuvdan keyin — 'diff': faqat o'zgargan/yangi ko'ringan/yashiringan qatorlar
//   3) sessiya tugasa yoki foydalanuvchi bloklansa — 'logout' va ulanish yopiladi
// Snapshot ulanish ichida yuborilgani uchun "snapshot va birinchi diff orasida" hech narsa yo'qolmaydi.

import { createGzip, constants as Z } from 'node:zlib'
import { viewerContext, computeView, viewDiff, rememberView } from './visibility.js'
import { SECURITY_HEADERS } from './http.js'

const PING_MS = 25 * 1000 // proksi/tunnel ulanishni "bo'sh" deb uzib qo'ymasligi uchun
const RECHECK_MS = 5 * 60 * 1000 // sessiya muddati tugaganini tekshirish
const MAX_PER_USER = 12 // bitta foydalanuvchining bir vaqtdagi oynalari
const MAX_BUFFER = 16 * 1024 * 1024 // sekin mijoz xotirani to'ldirmasin

export function createStreamHub({ engine, auth, pool, log = console }) {
  const conns = new Set()

  function write(conn, event, data) {
    if (conn.closed) return
    const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`
    conn.out.write(payload)
    if (conn.gzip) conn.out.flush(Z.Z_SYNC_FLUSH)
    if (conn.res.writableLength > MAX_BUFFER) {
      log.error('[stream] mijoz juda sekin, ulanish yopildi')
      close(conn)
    }
  }

  function close(conn) {
    if (conn.closed) return
    conn.closed = true
    conns.delete(conn)
    clearInterval(conn.ping)
    try {
      conn.out.end()
    } catch {
      /* allaqachon yopilgan */
    }
  }

  function logout(conn, reason) {
    write(conn, 'logout', { reason })
    close(conn)
  }

  function snapshot(conn, ctx) {
    const view = computeView(engine.getState(), ctx)
    conn.sent = rememberView(view)
    conn.metaJson = JSON.stringify(view.meta)
    write(conn, 'snapshot', { ...view, seq: engine.getSeq() })
  }

  function update(conn, full, info = {}) {
    const ctx = viewerContext(engine.getState(), conn.userId)
    if (!ctx) return logout(conn, 'inactive')
    if (full) return snapshot(conn, ctx)
    const view = computeView(engine.getState(), ctx)
    const changes = viewDiff(conn.sent, view)
    const metaJson = JSON.stringify(view.meta)
    const metaChanged = metaJson !== conn.metaJson
    conn.metaJson = metaJson
    // Buyruq egasiga o'zgarish ko'rinmasa ham bo'sh 'diff' yuboriladi — u natijani kutib turibdi (seq)
    if (changes.length || metaChanged || info.actorId === conn.userId) {
      write(conn, 'diff', { changes, meta: metaChanged ? view.meta : undefined, seq: info.seq })
    }
  }

  engine.onCommit((diff, info) => {
    for (const conn of Array.from(conns)) {
      try {
        update(conn, !!diff.full, info)
      } catch (e) {
        log.error('[stream] yangilanishda xato:', e)
        close(conn)
      }
    }
  })

  auth.onRevoke(({ tokenHash, userId, exceptHash }) => {
    for (const conn of Array.from(conns)) {
      if ((tokenHash && conn.tokenHash === tokenHash) || (userId != null && conn.userId === userId && conn.tokenHash !== exceptHash)) {
        logout(conn, 'revoked')
      }
    }
  })

  // Muddati o'tgan yoki bazadan o'chirilgan sessiyalar
  const recheck = setInterval(async () => {
    if (!conns.size) return
    try {
      const hashes = [...new Set([...conns].map((c) => c.tokenHash))]
      const r = await pool.query('SELECT token_hash FROM app_sessions WHERE token_hash = ANY($1) AND expires_at > now()', [hashes])
      const alive = new Set(r.rows.map((x) => x.token_hash))
      for (const conn of Array.from(conns)) if (!alive.has(conn.tokenHash)) logout(conn, 'expired')
    } catch (e) {
      log.error('[stream] sessiyalarni tekshirishda xato:', e.message)
    }
  }, RECHECK_MS)
  recheck.unref()

  async function handle(req, res) {
    const s = await auth.requireSession(req)
    const ctx = viewerContext(engine.getState(), s.user.id)
    if (!ctx) {
      const e = new Error('Tizimga qayta kiring')
      e.status = 401
      throw e
    }
    // Juda ko'p oyna — eng eskisini yopamiz
    const mine = [...conns].filter((c) => c.userId === s.user.id)
    if (mine.length >= MAX_PER_USER) close(mine[0])

    const gzip = /\bgzip\b/.test(String(req.headers['accept-encoding'] || ''))
    res.writeHead(200, {
      ...SECURITY_HEADERS,
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
      ...(gzip ? { 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding' } : {}),
    })
    res.socket?.setNoDelay?.(true)
    let out = res
    if (gzip) {
      out = createGzip({ level: 6 })
      out.pipe(res)
    }
    const conn = { userId: s.user.id, tokenHash: s.tokenHash, res, out, gzip, closed: false, sent: null, metaJson: '' }
    conns.add(conn)
    // Uzilganda brauzer 3 soniyadan keyin qayta ulanadi
    out.write('retry: 3000\n\n')
    snapshot(conn, ctx)
    conn.ping = setInterval(() => {
      if (conn.closed) return
      out.write(': ping\n\n')
      if (gzip) out.flush(Z.Z_SYNC_FLUSH)
    }, PING_MS)
    req.on('close', () => close(conn))
    res.on('error', () => close(conn))
  }

  return {
    handle,
    size: () => conns.size,
    /** Butun baza almashtirilganda — hamma qayta kirsin */
    logoutAll(reason = 'reset') {
      for (const conn of Array.from(conns)) logout(conn, reason)
    },
    stop() {
      clearInterval(recheck)
      for (const conn of Array.from(conns)) close(conn)
    },
  }
}
