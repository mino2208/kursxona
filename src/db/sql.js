// PostgreSQL eksport: sxema (CREATE TABLE, CHECK, FK, indekslar) + joriy ma'lumotlar (INSERT).
// Natijani psql orqali ishga tushirish mumkin:  psql -d kursxona -f kursxona.sql

import { TABLES, TABLE_ORDER } from './schema.js'

const CASCADE_NOTE = 'ON DELETE CASCADE'

function lit(col, v) {
  if (v == null) return 'NULL'
  switch (col.kind) {
    case 'int':
    case 'num':
      return String(Number(v))
    case 'bool':
      return v ? 'TRUE' : 'FALSE'
    case 'json':
      return `'${JSON.stringify(v).replace(/'/g, "''")}'::jsonb`
    case 'ts': {
      const d = new Date(v)
      const p = (n) => String(n).padStart(2, '0')
      return `'${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}'`
    }
    default:
      return `'${String(v).replace(/'/g, "''")}'`
  }
}

function columnDDL(t, col) {
  let s = `  ${col.name.padEnd(18)} ${col.sqlType}`
  if (col.defaultSql) s += ` DEFAULT ${col.defaultSql}`
  if (t.pk.length === 1 && col.pk) s += ' PRIMARY KEY'
  if (col.nn && !col.pk) s += ' NOT NULL'
  if (col.uq) s += ' UNIQUE'
  const checks = []
  if (col.enum) checks.push(`${col.name} IN (${col.enum.map((e) => `'${e.replace(/'/g, "''")}'`).join(', ')})`)
  if (col.min != null) checks.push(`${col.name} >= ${col.min}`)
  if (col.max != null) checks.push(`${col.name} <= ${col.max}`)
  if (checks.length) s += ` CHECK (${checks.join(' AND ')})`
  return s
}

export function schemaSQL() {
  let sql = ''
  for (const t of TABLES) {
    const lines = t.columns.map((c) => columnDDL(t, c))
    if (t.pk.length > 1) lines.push(`  PRIMARY KEY (${t.pk.join(', ')})`)
    for (const u of t.uniques) {
      if (u.length > 1 && u.join() !== t.pk.join()) lines.push(`  UNIQUE (${u.join(', ')})`)
    }
    for (const ch of t.checks) lines.push(`  CHECK (${ch.sql})`)
    sql += `-- ${t.label}\nCREATE TABLE ${t.name} (\n${lines.join(',\n')}\n);\n\n`
  }
  return sql
}

export function foreignKeysSQL() {
  let sql = '-- Tashqi kalitlar\n'
  for (const t of TABLES) {
    for (const c of t.columns) {
      if (!c.fk) continue
      sql += `ALTER TABLE ${t.name} ADD CONSTRAINT fk_${t.name}_${c.name} FOREIGN KEY (${c.name}) REFERENCES ${c.fk}(id)${c.cascade ? ' ' + CASCADE_NOTE : ''};\n`
    }
  }
  sql += '\n-- Indekslar\n'
  for (const t of TABLES) {
    for (const c of t.columns) {
      if (c.fk && !c.pk && !c.uq) sql += `CREATE INDEX idx_${t.name}_${c.name} ON ${t.name}(${c.name});\n`
    }
  }
  sql += 'CREATE INDEX idx_students_phone ON students(phone);\nCREATE INDEX idx_leads_phone ON leads(phone);\nCREATE INDEX idx_lessons_date ON lessons(lesson_date);\nCREATE INDEX idx_payments_paid_at ON payments(paid_at);\n'
  return sql
}

export function dataSQL(tables) {
  let sql = ''
  for (const name of TABLE_ORDER) {
    const t = TABLES.find((x) => x.name === name)
    const list = tables[name] || []
    if (!list.length) continue
    const cols = t.columns.map((c) => c.name)
    sql += `-- ${t.label}: ${list.length} ta yozuv\n`
    for (let i = 0; i < list.length; i += 200) {
      const chunk = list.slice(i, i + 200)
      sql += `INSERT INTO ${name} (${cols.join(', ')}) VALUES\n`
      sql += chunk.map((r) => '  (' + t.columns.map((c) => lit(c, r[c.name])).join(', ') + ')').join(',\n') + ';\n'
    }
    sql += '\n'
  }
  for (const t of TABLES) {
    if (!t.serial) continue
    sql += `SELECT setval(pg_get_serial_sequence('${t.name}', 'id'), COALESCE((SELECT MAX(id) FROM ${t.name}), 1), (SELECT MAX(id) IS NOT NULL FROM ${t.name}));\n`
  }
  return sql
}

export function fullSQL(state, { withData = true } = {}) {
  const head = `-- Kursxona ma'lumotlar bazasi (PostgreSQL)\n-- Yaratilgan: ${new Date().toLocaleString('uz-UZ')}\n-- ${TABLES.length} jadval\n\nBEGIN;\n\n`
  const body = schemaSQL() + (withData ? '-- ========== MA\'LUMOTLAR ==========\n\n' + dataSQL(state.tables) + '\n' : '') + foreignKeysSQL()
  return head + body + '\nCOMMIT;\n'
}
