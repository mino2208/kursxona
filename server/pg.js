// PostgreSQL qatlami: ulanish, sxemani yaratish, holatni yuklash va o'zgarishlarni yozish.
// Sxema src/db/schema.js dan yaratiladi (db/kursxona-schema.sql bilan bir xil manba).
// Farqi: tashqi kalitlar DEFERRABLE INITIALLY DEFERRED — tekshiruv COMMIT paytida bo'ladi,
// shuning uchun bir tranzaksiyadagi yozuvlarning tartibi muhim emas.

import pg from 'pg'
import { TABLES, TABLE, TABLE_ORDER } from '../src/db/schema.js'
import { schemaSQL, foreignKeysSQL } from '../src/db/sql.js'


// Vaqt belgilari bazada UTC bo'yicha saqlanadi (timestamp without time zone).
const toISO = (v) => new Date(v.replace(' ', 'T') + 'Z').toISOString()
pg.types.setTypeParser(1114, (v) => (v == null ? null : toISO(v))) // timestamp
pg.types.setTypeParser(1184, (v) => (v == null ? null : new Date(v).toISOString())) // timestamptz
pg.types.setTypeParser(1082, (v) => v) // date — 'YYYY-MM-DD' satr holida
pg.types.setTypeParser(1083, (v) => (v == null ? null : v.slice(0, 5))) // time — 'SS:DD'
pg.types.setTypeParser(1700, (v) => (v == null ? null : Number(v))) // numeric
pg.types.setTypeParser(20, (v) => (v == null ? null : Number(v))) // bigint

export function createPool(config = {}) {
  const pool = new pg.Pool({
    // Standart: lokal unix socket, peer autentifikatsiya (parolsiz). PG* muhit o'zgaruvchilari ham ishlaydi.
    host: process.env.PGHOST || '/var/run/postgresql',
    database: process.env.PGDATABASE || 'kursxona_app',
    max: 5,
    options: '-c TimeZone=UTC',
    ...config,
  })
  pool.on('error', (e) => console.error('[pg] ulanishda xato:', e.message))
  return pool
}

const q = (name) => `"${name}"`
const pkCols = (t) => TABLE[t].pk

async function tx(pool, fn) {
  const c = await pool.connect()
  try {
    await c.query('BEGIN')
    const r = await fn(c)
    await c.query('COMMIT')
    return r
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {})
    throw e
  } finally {
    c.release()
  }
}

// Migratsiyalar: versiya → SQL. Faqat serverga tegishli jadvallar (29 ta asosiy jadval schema.js da).
// Yangi o'zgarish = yangi versiya; eskilarini hech qachon o'zgartirmang.
const MIGRATIONS = {
  2: `
    CREATE TABLE app_sessions (
      token_hash   text PRIMARY KEY,
      user_id      int NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at   timestamp NOT NULL DEFAULT now(),
      last_seen_at timestamp NOT NULL DEFAULT now(),
      expires_at   timestamp NOT NULL,
      ip           text,
      user_agent   text
    );
    CREATE INDEX idx_app_sessions_user ON app_sessions(user_id);
  `,
}
export const SCHEMA_VERSION = Math.max(1, ...Object.keys(MIGRATIONS).map(Number))

/** Bo'sh bazada barcha jadvallarni yaratadi; mavjud bo'lsa yetishmagan migratsiyalarni qo'llaydi */
export async function ensureSchema(pool) {
  return tx(pool, async (c) => {
    // Bir vaqtda ikki server ishga tushsa ham migratsiya bir marta bajarilsin
    await c.query('SELECT pg_advisory_xact_lock(20261126)')
    const { rows } = await c.query("SELECT to_regclass('public.app_meta') AS t")
    let ver = 0
    let created = false
    if (rows[0].t) {
      const v = await c.query("SELECT value FROM app_meta WHERE key = 'schema_version'")
      ver = Number(v.rows[0]?.value) || 0
      if (ver > SCHEMA_VERSION) {
        throw new Error(`Baza sxemasi versiyasi (${ver}) serverdan yangiroq (${SCHEMA_VERSION}). Serverni yangilang.`)
      }
    } else {
      const fk = foreignKeysSQL().replace(/^(ALTER TABLE .*?)(;)$/gm, '$1 DEFERRABLE INITIALLY DEFERRED;')
      await c.query(schemaSQL())
      await c.query(fk)
      await c.query('CREATE TABLE app_meta (key text PRIMARY KEY, value jsonb NOT NULL)')
      ver = 1
      created = true
    }
    const from = ver
    for (let v = ver + 1; v <= SCHEMA_VERSION; v++) await c.query(MIGRATIONS[v])
    await c.query(
      "INSERT INTO app_meta (key, value) VALUES ('schema_version', $1) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value",
      [JSON.stringify(SCHEMA_VERSION)],
    )
    return { created, migratedFrom: from }
  })
}

/** Butun bazani store.loadState() uchun mos ko'rinishda o'qiydi */
export async function loadAll(pool) {
  const tables = {}
  for (const t of TABLES) {
    const r = await pool.query(`SELECT * FROM ${q(t.name)} ORDER BY ${t.pk.map(q).join(', ')}`)
    tables[t.name] = r.rows.map((row) => normalizeRow(t, row))
  }
  const m = await pool.query("SELECT key, value FROM app_meta WHERE key IN ('meta', 'seq')")
  const kv = Object.fromEntries(m.rows.map((r) => [r.key, r.value]))
  return { tables, meta: kv.meta || null, seq: kv.seq || {} }
}

function normalizeRow(t, row) {
  const out = {}
  for (const col of t.columns) out[col.name] = row[col.name] ?? null
  return out
}

function valueFor(col, v) {
  if (v == null) return null
  if (col.kind === 'json') return JSON.stringify(v) // massivlar PG array bo'lib ketmasligi uchun
  return v
}

const keyOf = (t, r) => pkCols(t).map((c) => r[c]).join('\u0001')

/** Ikki holat orasidagi farq: har jadval uchun qo'shilgan/o'zgargan va o'chirilgan qatorlar */
export function diffState(prev, next) {
  const changes = []
  for (const t of TABLES) {
    const a = prev.tables[t.name] || []
    const b = next.tables[t.name] || []
    if (a === b) continue
    const old = new Map(a.map((r) => [keyOf(t.name, r), r]))
    const upserts = []
    for (const r of b) {
      const k = keyOf(t.name, r)
      if (old.get(k) !== r) upserts.push(r)
      old.delete(k)
    }
    const deletes = [...old.values()]
    if (upserts.length || deletes.length) changes.push({ table: t.name, upserts, deletes })
  }
  return {
    changes,
    meta: prev.meta !== next.meta ? next.meta : undefined,
    seq: prev.seq !== next.seq ? next.seq : undefined,
  }
}

const CHUNK = 500

async function deleteRows(c, table, list) {
  const pk = pkCols(table)
  for (let i = 0; i < list.length; i += CHUNK) {
    const part = list.slice(i, i + CHUNK)
    if (pk.length === 1) {
      await c.query(`DELETE FROM ${q(table)} WHERE ${q(pk[0])} = ANY($1)`, [part.map((r) => r[pk[0]])])
    } else {
      const params = []
      const cond = part.map((r) => '(' + pk.map((k) => { params.push(r[k]); return `$${params.length}` }).join(', ') + ')')
      await c.query(`DELETE FROM ${q(table)} WHERE (${pk.map(q).join(', ')}) IN (${cond.join(', ')})`, params)
    }
  }
}

async function upsertRows(c, table, list) {
  const def = TABLE[table]
  const cols = def.columns
  const names = cols.map((x) => q(x.name)).join(', ')
  const nonPk = cols.filter((x) => !def.pk.includes(x.name))
  const onConflict = nonPk.length
    ? `DO UPDATE SET ${nonPk.map((x) => `${q(x.name)} = EXCLUDED.${q(x.name)}`).join(', ')}`
    : 'DO NOTHING'
  const per = Math.max(1, Math.floor(30000 / cols.length))
  for (let i = 0; i < list.length; i += per) {
    const part = list.slice(i, i + per)
    const params = []
    const values = part.map((r) => '(' + cols.map((col) => { params.push(valueFor(col, r[col.name])); return `$${params.length}` }).join(', ') + ')')
    await c.query(
      `INSERT INTO ${q(table)} (${names}) VALUES ${values.join(', ')} ON CONFLICT (${def.pk.map(q).join(', ')}) ${onConflict}`,
      params,
    )
  }
}

async function writeMeta(c, key, value) {
  await c.query(
    'INSERT INTO app_meta (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value',
    [key, JSON.stringify(value)],
  )
}

// psql orqali qo'lda qo'shilgan yozuvlar ham to'g'ri ID olishi uchun ketma-ketliklarni yangilab turamiz
async function syncSequences(c, tableNames) {
  for (const name of tableNames) {
    if (!TABLE[name].serial) continue
    await c.query(
      `SELECT setval(pg_get_serial_sequence('${name}', 'id'), GREATEST(COALESCE((SELECT MAX(id) FROM ${q(name)}), 0), 1), (SELECT MAX(id) IS NOT NULL FROM ${q(name)}))`,
    )
  }
}

/** diffState() natijasini bitta SQL tranzaksiyada yozadi */
export async function writeDiff(pool, diff) {
  if (!diff.changes.length && diff.meta === undefined && diff.seq === undefined) return
  const byTable = new Map(diff.changes.map((ch) => [ch.table, ch]))
  await tx(pool, async (c) => {
    // Avval bolalar, keyin ota jadvallar o'chiriladi
    for (const name of [...TABLE_ORDER].reverse()) {
      const ch = byTable.get(name)
      if (ch?.deletes.length) await deleteRows(c, name, ch.deletes)
    }
    for (const name of TABLE_ORDER) {
      const ch = byTable.get(name)
      if (ch?.upserts.length) await upsertRows(c, name, ch.upserts)
    }
    if (diff.meta !== undefined) await writeMeta(c, 'meta', diff.meta)
    if (diff.seq !== undefined) await writeMeta(c, 'seq', diff.seq)
    await syncSequences(c, [...byTable.keys()])
  })
}

/** Butun holatni yozadi (import, demo, toza boshlash) — eski ma'lumotlar o'chiriladi */
export async function writeFull(pool, state) {
  await tx(pool, async (c) => {
    await c.query(`TRUNCATE ${TABLES.map((t) => q(t.name)).join(', ')} RESTART IDENTITY CASCADE`)
    for (const name of TABLE_ORDER) {
      const list = state.tables[name] || []
      if (list.length) await upsertRows(c, name, list)
    }
    await writeMeta(c, 'meta', state.meta)
    await writeMeta(c, 'seq', state.seq)
    await syncSequences(c, TABLES.map((t) => t.name))
  })
}
