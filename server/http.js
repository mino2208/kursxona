// HTTP yordamchilari: JSON javob, so'rov tanasini o'qish, statik fayllar (dist/).
import { createReadStream } from 'node:fs'
import { stat, readFile } from 'node:fs/promises'
import path from 'node:path'
import { createHash } from 'node:crypto'

export const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'same-origin',
  'Cross-Origin-Opener-Policy': 'same-origin',
}

export class HttpError extends Error {
  constructor(status, message, extra = {}) {
    super(message)
    this.status = status
    this.extra = extra
  }
}

export function sendJSON(res, status, data, headers = {}) {
  const body = JSON.stringify(data)
  res.writeHead(status, {
    ...SECURITY_HEADERS,
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body),
    ...headers,
  })
  res.end(body)
}

/** JSON tanani o'qiydi; hajm chegarasi oshsa 413 */
export function readJSON(req, limit = 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const type = String(req.headers['content-type'] || '')
    if (!type.startsWith('application/json')) return reject(new HttpError(415, "So'rov JSON formatida bo'lishi kerak"))
    let size = 0
    const chunks = []
    req.on('data', (c) => {
      size += c.length
      if (size > limit) {
        // Qolganini o'qimaymiz; javobdan keyin ulanish yopiladi (Connection: close)
        req.pause()
        req.removeAllListeners('data')
        reject(new HttpError(413, "So'rov hajmi juda katta", { closeConnection: true }))
        return
      }
      chunks.push(c)
    })
    req.on('end', () => {
      if (!chunks.length) return resolve({})
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')))
      } catch {
        reject(new HttpError(400, "JSON noto'g'ri"))
      }
    })
    req.on('error', reject)
  })
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
}

/**
 * Sahifa uchun CSP: faqat o'z skriptlarimiz. index.html dagi ichki <script> lar (mavzu tanlash)
 * SHA-256 xeshi bilan ruxsat etiladi. Uslublar uchun 'unsafe-inline' (React style={{}} atributlari).
 */
export function contentSecurityPolicy(htmlText) {
  const hashes = []
  for (const m of htmlText.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)) {
    hashes.push(`'sha256-${createHash('sha256').update(m[1], 'utf8').digest('base64')}'`)
  }
  return [
    "default-src 'self'",
    `script-src 'self' ${hashes.join(' ')}`.trim(),
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    // Sozlamalarda bot tokenini tekshirish (getMe) brauzerdan
    "connect-src 'self' https://api.telegram.org",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ')
}

/** dist/ papkasidan fayl beradi. Topilmasa index.html (HashRouter uchun yetarli). */
export function staticHandler(root, { injectHead = '' } = {}) {
  const base = path.resolve(root)
  // HTML sahifalarga <head> ichiga qo'shimcha teg (masalan, server rejimi belgisi). mtime bo'yicha keshlanadi.
  const htmlCache = new Map()
  async function html(file, st) {
    const c = htmlCache.get(file)
    if (c && c.mtime === st.mtimeMs) return c
    const text = await readFile(file, 'utf8')
    const out = injectHead ? text.replace(/<head([^>]*)>/i, (m) => m + injectHead) : text
    const entry = { mtime: st.mtimeMs, buf: Buffer.from(out), csp: contentSecurityPolicy(out) }
    htmlCache.set(file, entry)
    return entry
  }
  return async function serveStatic(req, res) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return false
    let rel
    try {
      rel = decodeURIComponent(new URL(req.url, 'http://x').pathname)
    } catch {
      return false
    }
    if (rel.includes('\0')) return false
    // Yashirin fayllar (.env, .git ...) hech qachon berilmaydi
    if (rel.split('/').some((seg) => seg.startsWith('.'))) return false
    let file = path.join(base, rel)
    // Papkadan tashqariga chiqishga yo'l qo'yilmaydi
    if (file !== base && !file.startsWith(base + path.sep)) return false
    let st = await stat(file).catch(() => null)
    if (st?.isDirectory()) {
      file = path.join(file, 'index.html')
      st = await stat(file).catch(() => null)
    }
    if (!st?.isFile()) {
      if (path.extname(rel)) return false // yo'q fayl (masalan, /assets/x.js) — 404
      file = path.join(base, 'index.html')
      st = await stat(file).catch(() => null)
      if (!st?.isFile()) return false
    }
    const ext = path.extname(file).toLowerCase()
    const immutable = file.startsWith(path.join(base, 'assets') + path.sep)
    const page = ext === '.html' ? await html(file, st) : null
    const body = page?.buf
    res.writeHead(200, {
      ...SECURITY_HEADERS,
      ...(page ? { 'Content-Security-Policy': page.csp } : {}),
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Content-Length': body ? body.length : st.size,
      'Cache-Control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
    })
    if (req.method === 'HEAD') return res.end(), true
    if (body) res.end(body)
    else createReadStream(file).pipe(res)
    return true
  }
}
