// Kirish va sessiyalar: haqiqiy HTTP server + PostgreSQL (kursxona_test_auth bazasi).
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'

import { testPool } from './helpers/pgtest.js'
import { createServer } from '../server/index.js'
import { createEngine } from '../server/engine.js'
import * as db from '../src/db/store.js'
import { deriveLegacy } from '../src/logic/auth.js'

let app = null
let base = ''
let skip = false
let clock = Date.now()
const now = () => clock

before(async () => {
  const { pool, reason } = await testPool('auth')
  if (!pool) {
    skip = reason
    return
  }
  app = await createServer({ pool, distDir: '/nonexistent', log: { error() {} }, now })
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r))
  base = `http://127.0.0.1:${app.server.address().port}`
})

after(async () => {
  if (!app) return
  await app.close()
  await app.pool.end()
})

/** Oddiy brauzerga o'xshash mijoz: cookie'ni eslab qoladi */
function client() {
  let cookie = ''
  const c = async (method, path, body, headers = {}) => {
    const res = await fetch(base + path, {
      method,
      headers: {
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(cookie ? { Cookie: cookie } : {}),
        ...headers,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
    const set = res.headers.get('set-cookie')
    if (set) {
      const [pair] = set.split(';')
      cookie = pair.endsWith('=') ? '' : pair
    }
    let json = null
    try {
      json = await res.json()
    } catch {
      /* JSON emas */
    }
    return { status: res.status, json, setCookie: set, headers: res.headers }
  }
  c.cookie = () => cookie
  c.setCookie = (v) => (cookie = v)
  return c
}

const ADMIN = { centerName: 'Test markazi', branchName: 'Markaz', adminName: 'Ali Valiyev', phone: '+998 90 111 22 33', password: 'maxfiy123' }

test('birinchi sozlash: faqat bir marta, kuki httpOnly', async (t) => {
  if (skip) return t.skip(skip)
  const c = client()
  let r = await c('GET', '/api/session')
  assert.equal(r.status, 200)
  assert.equal(r.json.setupNeeded, true)
  assert.equal(r.json.user, null)

  r = await c('POST', '/api/setup', { ...ADMIN, password: '123' })
  assert.equal(r.status, 422)
  assert.equal(r.json.field, 'password')

  r = await c('POST', '/api/setup', ADMIN)
  assert.equal(r.status, 200, JSON.stringify(r.json))
  assert.match(r.setCookie, /HttpOnly/)
  assert.match(r.setCookie, /SameSite=Lax/)
  assert.equal(r.json.user.full_name, 'Ali Valiyev')
  assert.deepEqual(r.json.user.role.permissions, ['*'])
  assert.equal(r.json.centerName, 'Test markazi')
  assert.ok(!JSON.stringify(r.json).includes('password_hash'), 'parol xeshi brauzerga berilmaydi')
  assert.match(db.rows('users')[0].password_hash, /^scrypt\$/, 'serverda scrypt ishlatiladi')

  r = await c('GET', '/api/session')
  assert.equal(r.json.user.phone, '+998901112233')

  r = await client()('POST', '/api/setup', { ...ADMIN, phone: '+998901112234' })
  assert.equal(r.status, 409)
})

test('kirish va chiqish; chiqqandan keyin eski kuki ishlamaydi', async (t) => {
  if (skip) return t.skip(skip)
  const c = client()
  let r = await c('POST', '/api/login', { phone: ADMIN.phone, password: 'notogri' })
  assert.equal(r.status, 422)
  assert.equal(r.json.error, "Telefon raqam yoki parol noto'g'ri")

  r = await c('POST', '/api/login', { phone: '90 111 22 33', password: ADMIN.password })
  assert.equal(r.status, 200)
  const old = c.cookie()
  assert.ok(old)
  assert.ok(db.rows('users')[0].last_login_at)

  r = await c('POST', '/api/logout', {})
  assert.equal(r.status, 200)
  assert.equal(c.cookie(), '')
  const stolen = client()
  stolen.setCookie(old)
  r = await stolen('GET', '/api/session')
  assert.equal(r.json.user, null)
})

test('noma’lum raqam ham xuddi shu xabarni oladi', async (t) => {
  if (skip) return t.skip(skip)
  const r = await client()('POST', '/api/login', { phone: '+998 99 999 99 99', password: 'nimadir' })
  assert.equal(r.status, 422)
  assert.equal(r.json.error, "Telefon raqam yoki parol noto'g'ri")
})

test('eski sha256 xesh qabul qilinadi va scrypt’ga yangilanadi', async (t) => {
  if (skip) return t.skip(skip)
  const salt = 'abcdef123456'
  const legacy = `sha256$300$${salt}$${deriveLegacy('eskiparol', salt, 300)}`
  await app.engine.run(null, () =>
    db.insert('users', { full_name: 'Eski Foydalanuvchi', phone: '+998901110000', password_hash: legacy, role_id: db.rows('roles')[1].id }),
  )
  const r = await client()('POST', '/api/login', { phone: '+998901110000', password: 'eskiparol' })
  assert.equal(r.status, 200)
  const u = db.rows('users').find((x) => x.phone === '+998901110000')
  assert.match(u.password_hash, /^scrypt\$/)
  const fromDb = await app.pool.query('SELECT password_hash FROM users WHERE id = $1', [u.id])
  assert.equal(fromDb.rows[0].password_hash, u.password_hash)
  // Yangilangan xesh bilan ham kiradi
  assert.equal((await client()('POST', '/api/login', { phone: '+998901110000', password: 'eskiparol' })).status, 200)
})

test('5 ta xato urinishdan keyin raqam 15 daqiqaga bloklanadi', async (t) => {
  if (skip) return t.skip(skip)
  const phone = '+998901110000'
  const c = client()
  for (let i = 0; i < 4; i++) assert.equal((await c('POST', '/api/login', { phone, password: 'xato' + i })).status, 422)
  let r = await c('POST', '/api/login', { phone, password: 'xato5' })
  assert.equal(r.status, 429)
  // To'g'ri parol bilan ham hozircha kirib bo'lmaydi
  r = await c('POST', '/api/login', { phone, password: 'eskiparol' })
  assert.equal(r.status, 429)
  assert.match(r.json.error, /15 daqiqadan keyin/)
  assert.ok(Number(r.headers.get('retry-after')) > 800)
  // Boshqa raqam bloklanmagan
  assert.equal((await c('POST', '/api/login', { phone: ADMIN.phone, password: ADMIN.password })).status, 200)
  clock += 16 * 60 * 1000
  r = await c('POST', '/api/login', { phone, password: 'eskiparol' })
  assert.equal(r.status, 200)
})

test('bir vaqtda yuborilgan 20 ta urinish ham limitdan o‘tolmaydi', async (t) => {
  if (skip) return t.skip(skip)
  clock += 16 * 60 * 1000
  const phone = ADMIN.phone
  const results = await Promise.all(Array.from({ length: 20 }, (_, i) => client()('POST', '/api/login', { phone, password: 'parallel' + i })))
  const wrong = results.filter((r) => r.status === 422).length
  assert.ok(wrong <= 4, `ko'pi bilan 4 ta oddiy xato, qolgani 429 bo'lishi kerak (422: ${wrong})`)
  assert.equal((await client()('POST', '/api/login', { phone, password: ADMIN.password })).status, 429)
  clock += 16 * 60 * 1000
})

test('bloklangan foydalanuvchi kira olmaydi, ochiq sessiyasi ham ishlamay qoladi', async (t) => {
  if (skip) return t.skip(skip)
  const c = client()
  assert.equal((await c('POST', '/api/login', { phone: '+998901110000', password: 'eskiparol' })).status, 200)
  assert.ok((await c('GET', '/api/session')).json.user)
  const u = db.rows('users').find((x) => x.phone === '+998901110000')
  await app.engine.run(null, () => db.update('users', u.id, { is_active: false }))
  assert.equal((await c('GET', '/api/session')).json.user, null)
  const r = await client()('POST', '/api/login', { phone: '+998901110000', password: 'eskiparol' })
  assert.equal(r.status, 422)
  assert.match(r.json.error, /bloklangan/)
})

test('foydalanuvchi o‘chirilsa sessiyalari bazadan ham o‘chadi (CASCADE)', async (t) => {
  if (skip) return t.skip(skip)
  const u = db.rows('users').find((x) => x.phone === '+998901110000')
  const before = await app.pool.query('SELECT count(*)::int AS n FROM app_sessions WHERE user_id = $1', [u.id])
  assert.ok(before.rows[0].n > 0)
  await app.engine.run(null, () => db.remove('users', u.id))
  const afterQ = await app.pool.query('SELECT count(*)::int AS n FROM app_sessions WHERE user_id = $1', [u.id])
  assert.equal(afterQ.rows[0].n, 0)
})

test('boshqa saytdan so‘rov (CSRF) va JSON bo‘lmagan so‘rov rad etiladi', async (t) => {
  if (skip) return t.skip(skip)
  let r = await client()('POST', '/api/login', { phone: ADMIN.phone, password: ADMIN.password }, { Origin: 'https://yomon-sayt.uz' })
  assert.equal(r.status, 403)
  r = await client()('POST', '/api/login', { phone: ADMIN.phone, password: ADMIN.password }, { Origin: base })
  assert.equal(r.status, 200)
  const res = await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: 'phone=1' })
  assert.equal(res.status, 415)
  const big = await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone: 'x'.repeat(10000) }) })
  assert.equal(big.status, 413)
  assert.equal((await client()('GET', '/api/yoq')).status, 404)
})

test('soxta yoki juda uzun kuki xato bermaydi', async (t) => {
  if (skip) return t.skip(skip)
  for (const v of ['kx_session=abc', 'kx_session=' + 'a'.repeat(5000), 'kx_session=%E0%A4%A', 'boshqa=1; kx_session=']) {
    const c = client()
    c.setCookie(v)
    const r = await c('GET', '/api/session')
    assert.equal(r.status, 200)
    assert.equal(r.json.user, null)
  }
})

test('bitta bazada ikkinchi server ishga tushmaydi', async (t) => {
  if (skip) return t.skip(skip)
  const second = createEngine(app.pool, { log: { error() {} } })
  await assert.rejects(second.start(), /boshqa Kursxona jarayoni/)
})

test('bitta IP’dan ko‘p kishi to‘g‘ri parol bilan kira oladi (markaz Wi-Fi’i)', async (t) => {
  if (skip) return t.skip(skip)
  clock += 16 * 60 * 1000
  for (let i = 0; i < 35; i++) {
    const r = await client()('POST', '/api/login', { phone: ADMIN.phone, password: ADMIN.password })
    assert.equal(r.status, 200, `${i + 1}-kirish`)
  }
  // Xato urinishlar esa IP bo'yicha hisoblanadi: turli raqamlar bilan 30 ta xatodan keyin blok
  let last = 0
  for (let i = 0; i < 31; i++) last = (await client()('POST', '/api/login', { phone: `+99890${1000000 + i}`, password: 'xato' })).status
  assert.equal(last, 429)
  clock += 16 * 60 * 1000
})

test('statik fayllar: yashirin fayllar va papkadan tashqariga chiqish taqiqlangan', async (t) => {
  const { mkdtemp, writeFile, mkdir, rm } = await import('node:fs/promises')
  const { tmpdir } = await import('node:os')
  const path = (await import('node:path')).default
  const http = (await import('node:http')).default
  const { staticHandler } = await import('../server/http.js')
  const dir = await mkdtemp(path.join(tmpdir(), 'kx-static-'))
  await writeFile(path.join(dir, 'index.html'), '<html><head></head><body>ok</body></html>')
  await writeFile(path.join(dir, '.env'), 'SECRET=1')
  await mkdir(path.join(dir, 'assets'))
  await writeFile(path.join(dir, 'assets', 'a.js'), 'x')
  const serve = staticHandler(dir, { injectHead: '<meta name="kursxona-server" content="1">' })
  const srv = http.createServer(async (req, res) => {
    if (!(await serve(req, res))) res.writeHead(404).end()
  })
  await new Promise((r) => srv.listen(0, '127.0.0.1', r))
  const b = `http://127.0.0.1:${srv.address().port}`
  try {
    const get = async (p) => {
      const res = await fetch(b + p)
      return { status: res.status, text: await res.text(), cache: res.headers.get('cache-control') }
    }
    const index = await get('/')
    assert.match(index.text, /<head><meta name="kursxona-server" content="1">/)
    assert.equal((await get('/.env')).status, 404)
    assert.equal((await get('/assets/.env')).status, 404)
    assert.equal((await get('/assets/yoq.js')).status, 404)
    assert.match((await get('/assets/a.js')).cache, /immutable/)
    assert.equal((await get('/guruhlar')).text, index.text, 'noma’lum sahifa — index.html')
  } finally {
    srv.close()
    await rm(dir, { recursive: true, force: true })
  }
})
