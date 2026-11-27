// Kursxona serverini boshqarish (server TO'XTATILGAN holda ishlatiladi):
//   npm run cli -- holat                    bazadagi yozuvlar soni
//   npm run cli -- demo [--ha]              demo ma'lumotlar (mavjudlari o'chiriladi)
//   npm run cli -- import fayl.json [--ha]  JSON zaxira nusxadan tiklash (mavjudlari o'chiriladi)
//   npm run cli -- export fayl.json         JSON zaxira nusxa
//   npm run cli -- parol +998901234567      foydalanuvchiga yangi parol (sessiyalari yopiladi)

import { readFile, writeFile } from 'node:fs/promises'
import readline from 'node:readline'
import { createPool } from './pg.js'
import { createEngine } from './engine.js'
import * as store from '../src/db/store.js'
import { seedDemo } from '../src/db/seed.js'
import { setPassword } from '../src/logic/auth.js'
import { normalizePhone } from '../src/lib/format.js'

const [cmd, ...rest] = process.argv.slice(2)
const yes = rest.includes('--ha') || rest.includes('--yes')
const args = rest.filter((a) => !a.startsWith('--'))

// Bitta umumiy o'quvchi: quvur orqali berilgan qatorlar (printf 'a\nb\n' | ...) ham yo'qolmaydi
let rl = null
let lines = null
let muted = false
function ask(question, { hidden = false } = {}) {
  if (!rl) {
    rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: !!process.stdin.isTTY })
    // Yashirin kiritishda (parol) bosilgan belgilar ekranga chiqmaydi
    const write = rl._writeToOutput.bind(rl)
    rl._writeToOutput = (str) => {
      if (!muted || str === '\r\n' || str === '\n') write(str)
    }
    lines = rl[Symbol.asyncIterator]()
  }
  process.stdout.write(question)
  muted = hidden && !!process.stdin.isTTY
  return lines.next().then(({ value, done }) => {
    muted = false
    if (!process.stdin.isTTY) process.stdout.write('\n')
    if (done) throw new Error('Kiritish tugadi')
    return value
  })
}

const total = () => Object.values(store.getState().tables).reduce((n, t) => n + t.length, 0)

async function confirmWipe() {
  if (!total() || yes) return true
  const a = await ask(`Bazada ${total()} ta yozuv bor va ular O'CHIRILADI. Davom etasizmi? (ha/yo'q): `)
  return /^(ha|h|yes|y)$/i.test(a.trim())
}

async function main() {
  if (!cmd || cmd === 'yordam' || cmd === '--help') {
    console.log((await readFile(new URL(import.meta.url), 'utf8')).split('\n').slice(0, 7).join('\n').replace(/^\/\/ ?/gm, ''))
    return 0
  }
  const pool = createPool()
  const engine = createEngine(pool)
  try {
    await engine.start()
    switch (cmd) {
      case 'holat': {
        for (const [t, list] of Object.entries(store.getState().tables)) if (list.length) console.log(`${t.padEnd(22)} ${list.length}`)
        console.log(`Jami: ${total()} ta yozuv`)
        break
      }
      case 'demo': {
        if (!(await confirmWipe())) return console.log('Bekor qilindi.'), 1
        await engine.runExclusive(null, () => seedDemo())
        console.log(`Demo ma'lumotlar yozildi: ${total()} ta yozuv.`)
        break
      }
      case 'import': {
        if (!args[0]) throw new Error('Fayl nomini kiriting: npm run cli -- import zaxira.json')
        const json = JSON.parse(await readFile(args[0], 'utf8'))
        if (!(await confirmWipe())) return console.log('Bekor qilindi.'), 1
        await engine.runExclusive(null, () => store.importData(json))
        console.log(`Tiklandi: ${total()} ta yozuv.`)
        break
      }
      case 'export': {
        if (!args[0]) throw new Error('Fayl nomini kiriting: npm run cli -- export zaxira.json')
        await writeFile(args[0], JSON.stringify(store.exportData()), { flag: yes ? 'w' : 'wx' })
        console.log(`Saqlandi: ${args[0]}`)
        break
      }
      case 'parol': {
        const phone = normalizePhone(args[0])
        const user = phone && store.rows('users').find((u) => u.phone === phone)
        if (!user) throw new Error('Bunday telefon raqamli foydalanuvchi topilmadi')
        const p1 = await ask(`${user.full_name} uchun yangi parol: `, { hidden: true })
        const p2 = await ask('Parolni takrorlang: ', { hidden: true })
        if (p1 !== p2) throw new Error('Parollar bir xil emas')
        await engine.run(null, () => setPassword(user.id, p1))
        await pool.query('DELETE FROM app_sessions WHERE user_id = $1', [user.id])
        console.log("Parol o'zgartirildi, eski sessiyalar yopildi.")
        break
      }
      default:
        throw new Error(`Noma'lum buyruq: ${cmd}. Yordam: npm run cli -- yordam`)
    }
    return 0
  } finally {
    rl?.close()
    await engine.stop()
    await pool.end()
  }
}

main().then(
  (code) => process.exit(code),
  (e) => {
    console.error('Xato:', e.message)
    process.exit(1)
  },
)
