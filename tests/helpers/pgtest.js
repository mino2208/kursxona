// Testlar uchun alohida PostgreSQL bazasi. node --test fayllarni parallel ishga tushiradi,
// shuning uchun har bir test fayli o'z bazasini oladi (kursxona_test, kursxona_test_auth, ...).
// Baza bo'lmasa — yaratiladi (rolda CREATEDB huquqi kerak). Ulanib bo'lmasa — null (testlar skip).
import { createPool } from '../../server/pg.js'

export async function testPool(suffix = '') {
  const database = (process.env.KURSXONA_TEST_DB || 'kursxona_test') + (suffix ? '_' + suffix : '')
  let pool = createPool({ database, max: 4 })
  try {
    await pool.query('SELECT 1')
  } catch (e) {
    await pool.end().catch(() => {})
    if (e.code !== '3D000') return { pool: null, reason: `test bazasi (${database}) mavjud emas: ${e.message}` }
    const admin = createPool({ database: 'postgres', max: 1 })
    try {
      await admin.query(`CREATE DATABASE "${database}"`)
    } catch (e2) {
      return { pool: null, reason: `test bazasini (${database}) yaratib bo'lmadi: ${e2.message}` }
    } finally {
      await admin.end().catch(() => {})
    }
    pool = createPool({ database, max: 4 })
  }
  // Har safar toza sxemadan boshlaymiz
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;')
  return { pool, reason: null }
}
