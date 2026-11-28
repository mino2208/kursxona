// Sahifalar uchun yagona yozuv yo'li: exec('buyruq.nomi', args) → Promise<natija>.
//   • Server rejimi: POST /api/cmd, so'ng natija jonli oqim orqali shu brauzerga yetib kelguncha kutiladi
//     (shuning uchun keyingi qatorda yangi yozuv sahifasiga o'tish xavfsiz).
//   • Lokal rejim: xuddi shu buyruq shu brauzerda, xuddi shu ruxsat tekshiruvi bilan bajariladi.

import { COMMANDS } from '../commands/index.js'
import { transaction, getState, getActor, find, DbError } from './store.js'
import { viewerContext } from '../lib/viewer.js'
import { verifyPassword, setPassword } from '../logic/auth.js'
import { SERVER_MODE } from '../lib/mode.js'
import { api, waitForSeq } from './remote.js'

export async function exec(name, args = {}) {
  if (SERVER_MODE) {
    const res = await api('POST', '/api/cmd', { name, args })
    await waitForSeq(res.seq)
    return res.result
  }
  const command = Object.prototype.hasOwnProperty.call(COMMANDS, name) ? COMMANDS[name] : null
  if (!command) throw new Error(`Noma'lum amal: ${name}`)
  const ctx = viewerContext(getState(), getActor())
  if (!ctx) throw new DbError('Tizimga qayta kiring')
  const ok = command.allow(ctx, args)
  if (ok !== true) throw new DbError(typeof ok === 'string' ? ok : "Bu amal uchun ruxsatingiz yo'q", { code: 'forbidden' })
  // Lokal rejimda sessiyalar yo'q — ctx.after (sessiyalarni yopish) kerak emas
  return transaction(() => command.run(args, { ...ctx, after: () => {} }))
}

/** Oddiy jadval: id bo'lsa tahrirlash, bo'lmasa qo'shish */
export const saveRow = (table, id, values) => exec('crud.save', { table, id: id ?? null, values })
export const deleteRow = (table, id) => exec('crud.delete', { table, id })

/** O'z parolini almashtirish (joriy parol tekshiriladi) */
export async function changeOwnPassword(current, password) {
  if (SERVER_MODE) {
    const res = await api('POST', '/api/password', { current, password })
    await waitForSeq(res.seq)
    return
  }
  const id = getActor()
  const user = find('users', id)
  if (!user || !verifyPassword(current, user.password_hash)) throw new DbError("Joriy parol noto'g'ri", { field: 'current' })
  setPassword(id, password)
}

/** Telegram xabarini server orqali yuborish (bot tokeni brauzerga berilmaydi) */
export async function sendTelegramViaServer(id) {
  const res = await api('POST', '/api/telegram/send', { id })
  await waitForSeq(res.seq)
}
