// Demo ma'lumotlar (bugungi sanaga nisbatan) va "toza boshlash".

import { insert, update, rows, find, setMeta, rebuild } from './store.js'
import { DEFAULT_ROLES } from '../lib/permissions.js'
import { hashPassword } from '../logic/auth.js'
import { generateLessons, enrollmentActiveOn, nextCertificateNo, averageExamPercent, LESSON_HORIZON_DAYS } from '../logic/academic.js'
import { generateInvoices, syncStudentFinance } from '../logic/finance.js'
import { createDebtReminders } from '../logic/crm.js'
import { generateSalaries, updateSalary, paySalary } from '../logic/salary.js'
import { today, addDays, addMonths, monthStart, monthEnd, eachMonth, atTime, minDate, daysInMonth } from '../lib/dates.js'
import { MONTHS, cap, normalizePhone } from '../lib/format.js'

export const DEFAULT_SETTINGS = {
  centerName: "Kursxona o'quv markazi",
  phone: '+998 71 200 10 20',
  address: "Toshkent sh., Chilonzor tumani, Bunyodkor ko'chasi, 12",
  dueDay: 10,
  receiptNote: "To'lovingiz uchun rahmat! Chekni saqlab qo'ying.",
  telegramToken: '',
}

export const DEFAULT_EXPENSE_CATEGORIES = ['Ijara', 'Kommunal xizmatlar', 'Reklama', 'Jihozlar', 'Ofis xarajatlari', 'Internet va aloqa', 'Boshqa']

export const DEMO_ACCOUNTS = [
  { role: 'Administrator', name: 'Dilshod Karimov', phone: '+998900000001', password: 'admin123' },
  { role: 'Menejer', name: 'Malika Yusupova', phone: '+998900000002', password: 'menejer123' },
  { role: 'Kassir', name: 'Gulnora Rahimova', phone: '+998900000003', password: 'kassir123' },
  { role: "O'qituvchi", name: 'Jasur Toshmatov', phone: '+998900000004', password: 'ustoz123' },
  { role: "O'quvchi", name: 'Asilbek Olimov', phone: '+998900000010', password: 'talaba123' },
]

function rng(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const TOPICS = {
  frontend: ['HTML va CSS takrorlash', "JavaScript: o'zgaruvchilar va turlar", 'Funksiyalar va massivlar', 'DOM bilan ishlash', 'ES6+ imkoniyatlari', 'Asinxron JavaScript va fetch', 'React: JSX va komponentlar', 'Props va state', 'useEffect va hayot sikli', 'Formalar bilan ishlash', 'React Router', 'Context API', 'API bilan ishlash', "Loyiha: vazifalar ro'yxati", 'Vite va loyiha tuzilmasi', "Kodni ko'rib chiqish"],
  python: ["Python o'rnatish va birinchi dastur", "O'zgaruvchilar va ma'lumot turlari", 'Shartlar: if, elif, else', 'For va while sikllari', "Ro'yxatlar va kortejlar", "Lug'atlar va to'plamlar", 'Funksiyalar', 'Fayllar bilan ishlash', 'Xatolarni ushlash', 'Modullar va paketlar', 'OOP: sinflar', 'Amaliy loyiha'],
  scratch: ['Scratch muhiti bilan tanishuv', 'Spraytlar va harakat', 'Hodisalar va tugmalar', 'Sikllar', 'Shartlar', "O'zgaruvchilar va hisoblagich", 'Ovoz va animatsiya', "O'yin: labirint", "O'yin: ilon", 'Yakuniy loyiha'],
  ielts: ['Listening: Section 1 strategiyalari', 'Reading: True/False/Not Given', 'Writing Task 1: grafiklar', 'Speaking Part 1', 'Listening: Section 3', 'Reading: Matching headings', 'Writing Task 2: insho tuzilishi', 'Speaking Part 2: cue card', 'Vocabulary: Environment', 'Mock test va tahlil'],
  general: ['Present Simple', 'Present Continuous', 'Past Simple', 'Vocabulary: Family', 'Future forms', 'Countable va uncountable nouns', 'Comparatives', 'Present Perfect', 'Speaking: Daily routine', 'Reading practice'],
  math: ["Natural sonlar va bo'linish", 'Kasrlar', 'Tenglamalar', 'Tengsizliklar', 'Funksiya va grafik', 'Progressiyalar', 'Logarifm', 'Trigonometriya asoslari', 'Planimetriya: uchburchaklar', 'Stereometriya', 'Test yechish texnikasi', 'DTM variant tahlili'],
}

const STUDENT_NAMES = [
  ['Asilbek Olimov', 'M'], ['Madina Ergasheva', 'F'], ['Javohir Saidov', 'M'], ['Sevara Aliyeva', 'F'], ['Sherzod Mirzayev', 'M'],
  ['Dilnoza Yusupova', 'F'], ["Ulug'bek Hasanov", 'M'], ['Kamola Rustamova', 'F'], ['Behruz Rasulov', 'M'], ['Nilufar Karimova', 'F'],
  ["Doniyor Yo'ldoshev", 'M'], ['Shahnoza Haydarova', 'F'], ['Islom Abdullayev', 'M'], ['Zarina Mamatova', 'F'], ['Otabek Qosimov', 'M'],
  ['Malika Sultonova', 'F'], ['Sanjar Xolmatov', 'M'], ['Gulruh Bakirova', 'F'], ['Firdavs Nazarov', 'M'], ['Mohinur Xudoyberdiyeva', 'F'],
  ['Muhammadali Tursunov', 'M'], ['Lobar Tojiboyeva', 'F'], ['Abdulaziz Rahmonov', 'M'], ['Feruza Valiyeva', 'F'], ['Shohruh Umarov', 'M'],
  ['Robiya Salimova', 'F'], ['Azizbek Normatov', 'M'], ['Hilola Murodova', 'F'], ['Temur Ismoilov', 'M'], ['Sabina Ochilova', 'F'],
  ['Jahongir Sobirov', 'M'], ['Munisa Komilova', 'F'], ['Bobur Ahmedov', 'M'], ['Durdona Abduqodirova', 'F'], ['Elyor Fayziyev', 'M'],
  ['Mehribon Jalilova', 'F'], ['Akmal Sharipov', 'M'], ['Nigora Ibragimova', 'F'], ['Diyorbek Mahmudov', 'M'], ["Yulduz Po'latova", 'F'],
  ["Kamron Jo'rayev", 'M'], ['Sabrina Hamidova', 'F'],
  // Scratch (bolalar) guruhini tugatganlar
  ['Muhammad Yoqubov', 'M'], ['Oysha Rahimova', 'F'], ['Abdulloh Karimov', 'M'], ["Maryam To'xtayeva", 'F'],
  ['Ibrohim Sodiqov', 'M'], ['Zahro Nurmatova', 'F'], ['Umar Qodirov', 'M'], ['Asal Ergasheva', 'F'],
]

const ADDRESSES = ['Chilonzor tumani, 9-kvartal', 'Yunusobod tumani, 4-mavze', "Mirzo Ulug'bek tumani, Buyuk ipak yo'li", 'Sergeli tumani, 7-mavze', 'Olmazor tumani, Qorasaroy', 'Yakkasaroy tumani, Shota Rustaveli', 'Shayxontohur tumani, Navoiy', 'Mirobod tumani, Oybek', 'Uchtepa tumani, 22-kvartal', 'Yashnobod tumani, Tuzel']
const MALE = ['Botir', 'Rustam', 'Anvar', 'Farxod', 'Shuhrat', 'Ilhom', 'Bahodir', 'Nodir', 'Jamshid', 'Alisher']
const FEMALE = ['Dilfuza', 'Gulchehra', 'Nasiba', 'Feruza', 'Mohira', 'Shahlo', 'Barno', 'Zulfiya', 'Saida', 'Umida']

const ts = (date, time = '10:00') => atTime(date, time)

/** Demo bazani bugungi sanaga nisbatan yaratadi */
export async function seedDemo() {
  await rebuild(() => buildDemo())
}

export async function seedClean({ centerName, branchName, adminName, phone, password }) {
  let admin = null
  await rebuild(() => {
    setMeta((m) => ({ ...m, settings: { ...DEFAULT_SETTINGS, centerName: centerName || DEFAULT_SETTINGS.centerName, address: '', phone: '' }, demo: false, createdAt: new Date().toISOString() }))
    const roles = DEFAULT_ROLES.map((r) => insert('roles', r))
    insert('branches', { name: branchName || 'Asosiy filial' })
    admin = insert('users', { full_name: adminName, phone: normalizePhone(phone), password_hash: hashPassword(password), role_id: roles[0].id, branch_id: null })
    for (const name of DEFAULT_EXPENSE_CATEGORIES) insert('expense_categories', { name })
  })
  return admin
}

function buildDemo() {
  const R = rng(20261126)
  const rand = (a, b) => a + Math.floor(R() * (b - a + 1))
  const pick = (arr) => arr[Math.floor(R() * arr.length)]
  const T = today()
  const nowIso = new Date().toISOString()
  const past = (date, time) => {
    const v = ts(date, time)
    return v > nowIso ? nowIso : v
  }

  setMeta((m) => ({ ...m, settings: { ...DEFAULT_SETTINGS }, demo: true, createdAt: nowIso, lessonsUntil: {} }))

  // ---------- Rollar, filiallar ----------
  const role = {}
  for (const r of DEFAULT_ROLES) role[r.name] = insert('roles', r)
  const b1 = insert('branches', { name: 'Chilonzor filiali', address: "Toshkent sh., Chilonzor tumani, Bunyodkor ko'chasi, 12", phone: '+998712001020', created_at: ts(addDays(T, -720)) })
  const b2 = insert('branches', { name: 'Yunusobod filiali', address: "Toshkent sh., Yunusobod tumani, Amir Temur ko'chasi, 108", phone: '+998712003040', created_at: ts(addDays(T, -400)) })

  // ---------- Xodimlar ----------
  const staff = (o) => {
    const u = insert('users', { full_name: o.name, phone: o.phone, password_hash: hashPassword(o.pw), role_id: role[o.role].id, branch_id: o.branch?.id ?? null, created_at: ts(o.hire, '09:00'), last_login_at: o.role === 'admin' ? past(addDays(T, -1), '09:12') : null })
    const e = o.position ? insert('employees', { user_id: u.id, branch_id: (o.branch || b1).id, position: o.position, specialty: o.specialty, hire_date: o.hire, salary_type: o.type, salary_amount: o.amount ?? null, salary_percent: o.percent ?? null, status: 'faol' }) : null
    return { u, e }
  }
  // Administrator — markaz egasi (xodimlar ro'yxatida emas, ish haqi olmaydi)
  const admin = staff({ name: 'Dilshod Karimov', phone: '+998900000001', pw: 'admin123', role: 'admin', branch: null, hire: addDays(T, -720) })
  const manager = staff({ name: 'Malika Yusupova', phone: '+998900000002', pw: 'menejer123', role: 'menejer', branch: b1, position: 'menejer', specialty: 'Qabul va sotuv', hire: addDays(T, -500), type: 'fixed', amount: 3000000 })
  const cashier1 = staff({ name: 'Gulnora Rahimova', phone: '+998900000003', pw: 'kassir123', role: 'kassir', branch: b1, position: 'kassir', specialty: 'Buxgalteriya', hire: addDays(T, -450), type: 'fixed', amount: 2500000 })
  const jasur = staff({ name: 'Jasur Toshmatov', phone: '+998900000004', pw: 'ustoz123', role: "o'qituvchi", branch: b1, position: "o'qituvchi", specialty: 'Frontend, Python', hire: addDays(T, -600), type: 'percent', percent: 38 })
  const nodira = staff({ name: 'Nodira Azimova', phone: '+998900000005', pw: 'ustoz123', role: "o'qituvchi", branch: b1, position: "o'qituvchi", specialty: 'Ingliz tili (IELTS)', hire: addDays(T, -520), type: 'percent', percent: 38 })
  const sardor = staff({ name: 'Sardor Ergashev', phone: '+998900000006', pw: 'ustoz123', role: "o'qituvchi", branch: b2, position: "o'qituvchi", specialty: 'Matematika', hire: addDays(T, -380), type: 'hourly', amount: 75000 })
  const aziza = staff({ name: 'Aziza Qodirova', phone: '+998900000007', pw: 'ustoz123', role: "o'qituvchi", branch: b2, position: "o'qituvchi", specialty: 'Ingliz tili', hire: addDays(T, -300), type: 'percent', percent: 40 })
  const bekzod = staff({ name: 'Bekzod Nurmatov', phone: '+998900000008', pw: 'ustoz123', role: "o'qituvchi", branch: b2, position: "o'qituvchi", specialty: 'Python', hire: addDays(T, -200), type: 'percent', percent: 35 })
  const cashier2 = staff({ name: 'Shahzoda Mirzayeva', phone: '+998900000009', pw: 'kassir123', role: 'kassir', branch: b2, position: 'kassir', specialty: 'Kassa', hire: addDays(T, -150), type: 'fixed', amount: 2200000 })
  const cashierOf = (branchId) => (branchId === b2.id ? cashier2.u : cashier1.u)

  // ---------- Xonalar ----------
  const room = {}
  for (const [key, branch, name, capacity] of [
    ['101', b1, '101-xona', 16], ['102', b1, '102-xona', 14], ['pc', b1, 'Kompyuter xonasi', 12], ['201', b1, '201-xona', 20],
    ['y1', b2, '1-xona', 15], ['y2', b2, '2-xona', 15], ['lab', b2, 'IT laboratoriya', 12],
  ]) room[key] = insert('rooms', { branch_id: branch.id, name, capacity })

  // ---------- Kurslar ----------
  const cat = {
    it: insert('course_categories', { name: 'Dasturlash', description: "Veb, Python va bolalar uchun dasturlash" }),
    lang: insert('course_categories', { name: 'Xorijiy tillar', description: 'Ingliz va rus tillari' }),
    sci: insert('course_categories', { name: 'Aniq fanlar', description: 'Matematika, DTM tayyorlov' }),
  }
  const course = {
    frontend: insert('courses', { category_id: cat.it.id, name: 'Frontend (React)', level: "o'rta", duration_months: 6, lessons_per_week: 3, lesson_minutes: 120, monthly_price: 1300000, description: 'HTML, CSS, JavaScript va React bilan zamonaviy veb ilovalar' }),
    python: insert('courses', { category_id: cat.it.id, name: 'Python asoslari', level: "boshlang'ich", duration_months: 4, lessons_per_week: 3, lesson_minutes: 90, monthly_price: 900000, description: "Dasturlashni noldan o'rganish" }),
    scratch: insert('courses', { category_id: cat.it.id, name: 'Scratch (bolalar uchun)', level: "boshlang'ich", duration_months: 3, lessons_per_week: 2, lesson_minutes: 90, monthly_price: 500000, description: "8–12 yoshli bolalar uchun o'yinlar yaratish" }),
    ielts: insert('courses', { category_id: cat.lang.id, name: 'IELTS 6.5+', level: 'yuqori', duration_months: 4, lessons_per_week: 3, lesson_minutes: 120, monthly_price: 1100000 }),
    general: insert('courses', { category_id: cat.lang.id, name: 'General English', level: "boshlang'ich", duration_months: 6, lessons_per_week: 3, lesson_minutes: 90, monthly_price: 700000 }),
    math: insert('courses', { category_id: cat.sci.id, name: 'Matematika (DTM tayyorlov)', level: "o'rta", duration_months: 8, lessons_per_week: 3, lesson_minutes: 90, monthly_price: 750000 }),
    russian: insert('courses', { category_id: cat.lang.id, name: 'Rus tili', level: "boshlang'ich", duration_months: 5, lessons_per_week: 2, lesson_minutes: 90, monthly_price: 550000, description: "Yangi guruh yig'ilmoqda" }),
  }

  // ---------- Guruhlar va jadval ----------
  const MWF = [1, 3, 5]
  const TTS = [2, 4, 6]
  const groupDefs = [
    { key: 'fe14', name: 'Frontend-14', course: course.frontend, topics: TOPICS.frontend, branch: b1, teacher: jasur, room: room.pc, days: MWF, start: '14:00', end: '16:00', from: -75, status: 'faol', max: 12 },
    { key: 'py7', name: 'Python-7', course: course.python, topics: TOPICS.python, branch: b1, teacher: jasur, room: room.pc, days: TTS, start: '10:00', end: '11:30', from: -40, status: 'faol', max: 12 },
    { key: 'ie21', name: 'IELTS-21', course: course.ielts, topics: TOPICS.ielts, branch: b1, teacher: nodira, room: room['101'], days: MWF, start: '16:30', end: '18:30', from: -60, status: 'faol', max: 14 },
    { key: 'ie22', name: 'IELTS-22', course: course.ielts, topics: TOPICS.ielts, branch: b1, teacher: nodira, room: room['102'], days: TTS, start: '15:00', end: '17:00', from: 6, status: 'yangi', max: 14 },
    { key: 'sc2', name: 'Scratch-2', course: course.scratch, topics: TOPICS.scratch, branch: b1, teacher: jasur, room: room.pc, days: [2, 4], start: '12:00', end: '13:30', from: -120, status: 'tugagan', max: 12 },
    { key: 'm5', name: 'Matematika-5', course: course.math, topics: TOPICS.math, branch: b2, teacher: sardor, room: room.y1, days: MWF, start: '09:00', end: '10:30', from: -90, status: 'faol', max: 15 },
    { key: 'g3', name: 'General-3', course: course.general, topics: TOPICS.general, branch: b2, teacher: aziza, room: room.y2, days: TTS, start: '14:00', end: '15:30', from: -50, status: 'faol', max: 15 },
    { key: 'py8', name: 'Python-8', course: course.python, topics: TOPICS.python, branch: b2, teacher: bekzod, room: room.lab, days: MWF, start: '17:00', end: '18:30', from: -30, status: 'faol', max: 12 },
  ]
  const G = {}
  for (const d of groupDefs) {
    const start = addDays(T, d.from)
    const end = addDays(addMonths(start, d.course.duration_months), -1)
    const g = insert('groups', {
      course_id: d.course.id, branch_id: d.branch.id, teacher_id: d.teacher.e.id, room_id: d.room.id, name: d.name,
      start_date: start, end_date: end, max_students: d.max, monthly_price: d.course.monthly_price, status: d.status,
      created_at: ts(minDate(addDays(start, -10), T), '11:00'),
    })
    for (const wd of d.days) insert('group_schedules', { group_id: g.id, weekday: wd, start_time: d.start, end_time: d.end, room_id: d.room.id })
    G[d.key] = { ...d, g }
  }

  // ---------- Telefonlar ----------
  const usedPhones = new Set(rows('users').map((u) => u.phone))
  const newPhone = () => {
    for (;;) {
      const p = '+998' + pick(['90', '91', '93', '94', '97', '99', '33', '88', '95', '50', '77']) + String(rand(1000000, 9999999))
      if (!usedPhones.has(p)) {
        usedPhones.add(p)
        return p
      }
    }
  }
  const studentPhones = STUDENT_NAMES.map(() => newPhone())

  // ---------- Lidlar ----------
  const leadOf = {}
  const leadDefs = [
    ['Otabek Rasulov', 'instagram', 'frontend', 'yangi', -1, b1],
    ['Nargiza Sobirova', 'telegram', 'ielts', 'yangi', -2, b1],
    ['Sherzod Aliyev', 'banner', 'python', 'yangi', 0, b1],
    ['Zilola Karimova', 'sayt', 'general', 'yangi', -4, b2],
    ['Behzod Usmonov', 'instagram', 'math', "bog'lanildi", -6, b2, { next: 0 }],
    ['Kamila Tursunova', 'tavsiya', 'ielts', "bog'lanildi", -8, b1, { next: 1 }],
    ["Ulug'bek Saidov", 'telegram', 'frontend', "bog'lanildi", -10, b1, { next: -1 }],
    ['Mohira Ahmedova', 'instagram', 'scratch', "bog'lanildi", -5, b1, { next: 2 }],
    ['Javlon Ismoilov', 'sayt', 'python', 'sinov darsi', -7, b2, { trial: 'py8', next: 0 }],
    ['Dildora Nazarova', 'instagram', 'ielts', 'sinov darsi', -9, b1, { trial: 'ie22', next: 3 }],
    ['Rustam Qosimov', 'tavsiya', 'math', 'sinov darsi', -3, b2, { trial: 'm5', next: 1 }],
    [STUDENT_NAMES[16][0], 'instagram', 'python', 'yozildi', -12, b1, { student: 16 }],
    [STUDENT_NAMES[41][0], 'telegram', 'general', 'yozildi', -9, b2, { student: 41 }],
    [STUDENT_NAMES[33][0], 'tavsiya', 'math', 'yozildi', -32, b2, { student: 33 }],
    ['Sevinch Abdullayeva', 'banner', 'general', 'rad etdi', -20, b2, { note: "Narx to'g'ri kelmadi, keyinroq qayta bog'lanish" }],
    ['Abror Yusupov', 'instagram', 'frontend', 'rad etdi', -15, b1, { note: 'Boshqa markazni tanladi' }],
  ]
  const leadsCreated = []
  for (const [name, source, ck, status, dayOff, branch, extra = {}] of leadDefs) {
    const created = addDays(T, dayOff)
    const lead = insert('leads', {
      branch_id: branch.id, course_id: course[ck].id, full_name: name,
      phone: extra.student != null ? studentPhones[extra.student] : newPhone(),
      source, status, assigned_to: manager.u.id, trial_group_id: extra.trial ? G[extra.trial].g.id : null,
      created_at: past(created, `${String(rand(9, 18)).padStart(2, '0')}:${String(rand(0, 59)).padStart(2, '0')}`),
    })
    if (extra.student != null) leadOf[extra.student] = lead.id
    leadsCreated.push({ lead, status, dayOff, extra })
  }

  // ---------- O'quvchilar ----------
  const rosters = {
    fe14: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
    py7: [10, 11, 12, 13, 14, 15, 16, 2, 5],
    ie21: [17, 18, 19, 20, 21, 22, 23, 0, 3, 11, 13, 15],
    ie22: [1, 4, 20, 19],
    sc2: [42, 43, 44, 45, 46, 47, 48, 49],
    m5: [24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34],
    g3: [35, 36, 37, 38, 39, 40, 41, 24, 26, 28],
    py8: [29, 30, 31, 32, 33, 35, 37, 39],
  }
  const kidIdx = new Set(rosters.sc2)
  const branchOf = (i) => (i >= 24 && i <= 41 ? b2 : b1)
  const students = STUDENT_NAMES.map(([name, gender], i) => {
    let birth
    if (i === 5) birth = `2007-${T.slice(5)}`
    else if (i === 27) birth = `2008-${addDays(T, 2).slice(5)}`
    else if (kidIdx.has(i)) birth = `${rand(2013, 2015)}-${String(rand(1, 12)).padStart(2, '0')}-${String(rand(1, 28)).padStart(2, '0')}`
    else birth = `${rand(2003, 2010)}-${String(rand(1, 12)).padStart(2, '0')}-${String(rand(1, 28)).padStart(2, '0')}`
    if (birth.endsWith('02-29')) birth = birth.slice(0, 8) + '28'
    return insert('students', {
      branch_id: branchOf(i).id, lead_id: leadOf[i] ?? null, full_name: name, phone: studentPhones[i], birth_date: birth, gender,
      address: 'Toshkent sh., ' + pick(ADDRESSES), status: 'faol', created_at: ts(addDays(T, -140 + (i % 20)), '12:00'),
    })
  })

  // O'quvchi kabineti (Asilbek)
  const studentUser = insert('users', { full_name: students[0].full_name, phone: '+998900000010', password_hash: hashPassword('talaba123'), role_id: role["o'quvchi"].id, branch_id: b1.id, created_at: ts(addDays(T, -70)) })
  update('students', students[0].id, { user_id: studentUser.id })

  // ---------- Ota-onalar ----------
  const surname = (full, male) => {
    const s = full.split(' ')[1] || full
    const base = s.endsWith('a') ? s.slice(0, -1) : s
    return male ? base : base + 'a'
  }
  for (const i of [...kidIdx, 24, 25, 27, 29, 31, 33, 35, 0, 1, 10]) {
    const st = students[i]
    const male = R() < 0.5
    const p = insert('parents', {
      full_name: `${pick(male ? MALE : FEMALE)} ${surname(st.full_name, male)}`,
      phone: newPhone(),
      telegram_id: R() < 0.6 ? rand(100000000, 999999999) : null,
    })
    insert('student_parents', { student_id: st.id, parent_id: p.id, relation: male ? 'ota' : 'ona' })
  }

  // ---------- Guruhga yozilishlar ----------
  const special = {
    'fe14:9': { status: 'chiqqan', left: -20, reason: "Boshqa shaharga ko'chib ketdi" },
    'fe14:8': { joined: -40 },
    'py7:16': { status: 'sinov', joined: -3 },
    'py7:2': { discount: 10 },
    'ie21:23': { status: 'muzlatilgan' },
    'ie21:0': { discount: 20 },
    'm5:34': { status: 'chiqqan', left: -35, reason: "Narx qimmatlik qildi" },
    'm5:33': { joined: -25 },
    'g3:41': { status: 'sinov', joined: -2 },
    'm5:25': { discount: 15 },
  }
  for (const [key, list] of Object.entries(rosters)) {
    const { g } = G[key]
    for (const i of list) {
      const sp = special[`${key}:${i}`] || {}
      let status = sp.status || 'faol'
      let joined = sp.joined != null ? addDays(T, sp.joined) : g.start_date
      let left = sp.left != null ? addDays(T, sp.left) : null
      if (g.status === 'tugagan') {
        status = 'tugatgan'
        left = g.end_date
      }
      if (joined < g.start_date) joined = g.start_date
      insert('enrollments', { student_id: students[i].id, group_id: g.id, joined_at: joined, left_at: left, status, discount_percent: sp.discount || 0, leave_reason: sp.reason || null })
    }
  }
  update('students', students[9].id, { status: 'ketgan' })
  update('students', students[34].id, { status: 'ketgan' })
  update('students', students[23].id, { status: 'muzlatilgan' })

  // ---------- Darslar, davomat, uy vazifalari ----------
  const horizon = addDays(T, LESSON_HORIZON_DAYS)
  const lessonsUntil = {}
  const studentAbility = new Map(students.map((s) => [s.id, 58 + R() * 38]))
  for (const def of Object.values(G)) {
    const g = def.g
    generateLessons(g.id, g.start_date, minDate(horizon, g.end_date))
    if (g.status === 'faol' || g.status === 'yangi') lessonsUntil[g.id] = horizon
    const lessons = rows('lessons').filter((l) => l.group_id === g.id).sort((a, b) => (a.lesson_date + a.start_time < b.lesson_date + b.start_time ? -1 : 1))
    let topicIdx = 0
    lessons.forEach((l, idx) => {
      if (l.lesson_date >= T) return
      if (R() < 0.03) {
        update('lessons', l.id, { status: 'bekor', topic: "Dars bekor qilindi (bayram)" }, { silent: true })
        return
      }
      const topic = def.topics[topicIdx % def.topics.length]
      topicIdx++
      update('lessons', l.id, { status: "o'tildi", topic }, { silent: true })
      const roster = rows('enrollments').filter((e) => e.group_id === g.id && enrollmentActiveOn(e, l.lesson_date))
      for (const e of roster) {
        const r = R()
        const status = r < 0.84 ? 'keldi' : r < 0.91 ? 'kechikdi' : r < 0.97 ? 'kelmadi' : 'sababli'
        insert('attendance', { lesson_id: l.id, student_id: e.student_id, status, note: status === 'sababli' ? pick(['Kasal', 'Oilaviy sabab', 'Musobaqada']) : status === 'kechikdi' ? `${rand(5, 20)} daqiqa` : null, marked_by: def.teacher.u.id }, { silent: true })
      }
      if (idx % 3 === 1) {
        const deadline = ts(addDays(l.lesson_date, 3), '23:59')
        const hw = insert('homeworks', { lesson_id: l.id, title: `Uy vazifasi: ${topic}`, description: `«${topic}» mavzusi bo'yicha darsda ko'rilgan misollarni mustaqil bajaring va natijani yuboring.`, deadline, max_score: 10 }, { silent: true })
        for (const e of roster) {
          if (R() > 0.8) continue
          const submitted = past(addDays(l.lesson_date, rand(0, 3)), `${rand(15, 22)}:${String(rand(0, 59)).padStart(2, '0')}`)
          const graded = deadline < nowIso && R() < 0.95
          const ab = studentAbility.get(e.student_id)
          insert('homework_submissions', {
            homework_id: hw.id, student_id: e.student_id,
            answer_text: pick(['Bajarildi, kod GitHubga yuklandi.', 'Hamma misollar yechildi.', "Vazifani bajardim, 3-misolda savolim bor.", 'Javoblar ilova qilindi.']),
            file_url: R() < 0.4 ? `https://github.com/talaba${e.student_id}/vazifa-${hw.id}` : null,
            submitted_at: submitted,
            score: graded ? Math.max(3, Math.min(10, Math.round(ab / 10 + (R() - 0.5) * 3))) : null,
            checked_by: graded ? def.teacher.e.id : null,
            checked_at: graded ? past(addDays(l.lesson_date, 4), '19:00') : null,
          }, { silent: true })
        }
      }
    })
  }

  // ---------- Imtihonlar ----------
  const makeExam = (g, date, title, type) => {
    const exam = insert('exams', { group_id: g.id, title, exam_type: type, exam_date: date, max_score: 100, pass_score: 60 }, { silent: true })
    for (const e of rows('enrollments').filter((x) => x.group_id === g.id && enrollmentActiveOn(x, date))) {
      const ab = studentAbility.get(e.student_id)
      const score = Math.max(25, Math.min(100, Math.round(ab + (R() - 0.5) * 22)))
      insert('exam_results', { exam_id: exam.id, student_id: e.student_id, score, comment: score >= 90 ? "A'lo natija" : score < 60 ? 'Qayta topshirish tavsiya etiladi' : null }, { silent: true })
    }
    return exam
  }
  for (const def of Object.values(G)) {
    const g = def.g
    if (g.status === 'yangi') continue
    const done = rows('lessons')
      .filter((l) => l.group_id === g.id && l.status === "o'tildi")
      .sort((a, b) => (a.lesson_date < b.lesson_date ? -1 : 1))
    if (!done.length) continue
    const lastLesson = done[done.length - 1]
    const finished = g.status === 'tugagan'
    for (const m of eachMonth(g.start_date, minDate(T, g.end_date))) {
      if (finished && m.slice(0, 7) === lastLesson.lesson_date.slice(0, 7)) continue
      const inMonth = done.filter((l) => l.lesson_date.slice(0, 7) === m.slice(0, 7))
      if (inMonth.length < 5 || monthEnd(m) >= T) continue
      makeExam(g, inMonth[inMonth.length - 1].lesson_date, `${cap(MONTHS[Number(m.slice(5, 7)) - 1])} oyi imtihoni`, 'oylik')
    }
    if (finished) makeExam(g, lastLesson.lesson_date, 'Yakuniy imtihon', 'yakuniy')
  }

  // ---------- Sertifikatlar (tugagan guruh) ----------
  {
    const g = G.sc2.g
    const issued = minDate(addDays(g.end_date, 3), T)
    const finalExam = rows('exams').find((e) => e.group_id === g.id && e.exam_type === 'yakuniy')
    for (const e of rows('enrollments').filter((x) => x.group_id === g.id)) {
      const res = finalExam && rows('exam_results').find((r) => r.exam_id === finalExam.id && r.student_id === e.student_id)
      if (!res || res.score < 60) continue
      insert('certificates', { student_id: e.student_id, group_id: g.id, certificate_no: nextCertificateNo(issued), final_score: averageExamPercent(e.student_id, g.id) ?? res.score, issued_at: issued }, { silent: true })
    }
  }

  // ---------- Hisoblar va to'lovlar ----------
  const firstMonth = monthStart(Object.values(G).map((d) => d.g.start_date).sort()[0])
  for (const m of eachMonth(firstMonth, T)) generateInvoices(m, { prorate: true, dueDay: 10 })

  const payerType = new Map(students.map((s) => {
    const r = R()
    return [s.id, r < 0.72 ? 'good' : r < 0.9 ? 'medium' : 'bad']
  }))
  const methods = ['naqd', 'naqd', 'naqd', 'click', 'click', 'payme', 'karta', 'karta', "o'tkazma"]
  const curMonth = monthStart(T)
  const todayDay = Number(T.slice(8, 10))
  const enrById = new Map(rows('enrollments').map((e) => [e.id, e]))
  const invoices = [...rows('invoices')].sort((a, b) => (a.period_month < b.period_month ? -1 : 1))
  for (const inv of invoices) {
    const e = enrById.get(inv.enrollment_id)
    const g = find('groups', e.group_id)
    const type = payerType.get(e.student_id)
    const dim = daysInMonth(inv.period_month)
    let amount = 0
    let day
    if (inv.period_month < curMonth) {
      const r = R()
      if (type === 'good') { amount = inv.total_amount; day = rand(1, 12) }
      else if (type === 'medium') { amount = r < 0.6 ? inv.total_amount : Math.round(inv.total_amount / 2 / 1000) * 1000; day = rand(5, 25) }
      else { amount = r < 0.5 ? inv.total_amount : 0; day = rand(10, dim) }
    } else {
      day = rand(1, 15)
      if (day < todayDay) {
        if (type === 'good') amount = inv.total_amount
        else if (type === 'medium' && R() < 0.5) amount = inv.total_amount
      }
    }
    if (amount <= 0) continue
    const date = inv.period_month.slice(0, 8) + String(Math.min(day, dim)).padStart(2, '0')
    if (date > T) continue
    insert('payments', {
      student_id: e.student_id, invoice_id: inv.id, branch_id: g.branch_id, amount, method: pick(methods),
      paid_at: past(date, `${rand(9, 19)}:${String(rand(0, 59)).padStart(2, '0')}`), received_by: cashierOf(g.branch_id).id,
      comment: null,
    }, { silent: true })
  }
  // Avans to'lov
  insert('payments', { student_id: students[3].id, invoice_id: null, branch_id: b1.id, amount: 500000, method: 'click', paid_at: past(addDays(T, -2), '11:20'), received_by: cashier1.u.id, comment: 'Keyingi oy uchun avans' }, { silent: true })
  for (const s of rows('students')) syncStudentFinance(s.id)

  // ---------- Ish haqi (oldingi 2 oy) ----------
  for (const back of [2, 1]) {
    const pm = monthStart(addMonths(T, -back))
    generateSalaries(pm)
    const payDate = addDays(addMonths(pm, 1), 4)
    for (const s of rows('salaries').filter((x) => x.period_month === pm)) {
      if (back === 1 && s.employee_id === nodira.e.id) updateSalary(s.id, { bonus: 500000 })
      if (payDate <= T) paySalary(s.id, past(payDate, '18:00'))
    }
  }

  // ---------- Xarajatlar ----------
  const ec = {}
  for (const name of DEFAULT_EXPENSE_CATEGORIES) ec[name] = insert('expense_categories', { name })
  const expense = (branch, catName, amount, date, description) => {
    if (date > T) return
    insert('expenses', { branch_id: branch.id, category_id: ec[catName].id, amount, expense_date: date, description, created_by: (branch.id === b2.id ? cashier2 : cashier1).u.id }, { silent: true })
  }
  for (let back = 3; back >= 0; back--) {
    const m = monthStart(addMonths(T, -back))
    const d = (n) => m.slice(0, 8) + String(n).padStart(2, '0')
    expense(b1, 'Ijara', 3500000, d(1), 'Bino ijarasi')
    expense(b2, 'Ijara', 2000000, d(1), 'Bino ijarasi')
    expense(b1, 'Reklama', rand(10, 16) * 100000, d(3), 'Instagram va Telegram reklama')
    expense(b2, 'Reklama', rand(5, 8) * 100000, d(3), 'Instagram reklama')
    expense(b1, 'Internet va aloqa', 400000, d(5), 'Internet (100 Mbit/s)')
    expense(b2, 'Internet va aloqa', 300000, d(5), 'Internet')
    expense(b1, 'Kommunal xizmatlar', rand(7, 11) * 100000, d(10), "Elektr, gaz, suv")
    expense(b2, 'Kommunal xizmatlar', rand(5, 8) * 100000, d(10), "Elektr, gaz, suv")
    expense(b1, 'Ofis xarajatlari', rand(1, 4) * 100000, d(rand(11, 20)), "Qog'oz, marker, choy")
    if (back === 2) expense(b1, 'Jihozlar', 3200000, d(14), 'Proyektor (101-xona)')
    if (back === 1) expense(b2, 'Jihozlar', 1800000, d(8), 'Kompyuterlar uchun SSD')
  }

  // ---------- Lid faoliyatlari ----------
  for (const { lead, status, dayOff, extra } of leadsCreated) {
    if (status === 'yangi') continue
    const created = addDays(T, dayOff)
    insert('lead_activities', { lead_id: lead.id, user_id: manager.u.id, activity_type: "qo'ng'iroq", note: "Kurs haqida ma'lumot berildi, narx va jadval aytildi", next_contact_at: null, created_at: past(addDays(created, 1), '11:00') }, { silent: true })
    if (status === 'sinov darsi') {
      insert('lead_activities', { lead_id: lead.id, user_id: manager.u.id, activity_type: 'uchrashuv', note: 'Sinov darsiga yozildi', next_contact_at: extra.next != null ? ts(addDays(T, extra.next), '15:00') : null, created_at: past(addDays(created, 2), '16:30') }, { silent: true })
    } else if (status === "bog'lanildi") {
      insert('lead_activities', { lead_id: lead.id, user_id: manager.u.id, activity_type: 'sms', note: "Jadval va manzil SMS orqali yuborildi", next_contact_at: extra.next != null ? ts(addDays(T, extra.next), '15:00') : null, created_at: past(addDays(created, 1), '11:30') }, { silent: true })
    } else if (status === 'rad etdi') {
      insert('lead_activities', { lead_id: lead.id, user_id: manager.u.id, activity_type: "qo'ng'iroq", note: extra.note, created_at: past(addDays(created, 3), '12:00') }, { silent: true })
    } else if (status === 'yozildi') {
      insert('lead_activities', { lead_id: lead.id, user_id: manager.u.id, activity_type: 'uchrashuv', note: "Shartnoma tuzildi, guruhga yozildi", created_at: past(addDays(created, 2), '17:00') }, { silent: true })
    }
  }

  // ---------- Xabarnomalar ----------
  insert('notifications', { user_id: jasur.u.id, channel: 'push', message: "Ertaga soat 9:00 da o'qituvchilar yig'ilishi bo'ladi. Oylik rejani olib keling.", status: 'yuborildi', sent_at: past(addDays(T, -1), '18:00') }, { silent: true })
  insert('notifications', { student_id: students[0].id, channel: 'push', message: "Oylik imtihon natijalari e'lon qilindi. Kabinetingizda ko'ring.", status: 'yuborildi', sent_at: past(addDays(T, -3), '19:10') }, { silent: true })
  const someParent = rows('parents').find((p) => p.telegram_id)
  if (someParent) insert('notifications', { parent_id: someParent.id, channel: 'telegram', message: 'Assalomu alaykum! Farzandingiz bugungi darsga kelmadi.', status: 'yuborildi', sent_at: past(addDays(T, -5), '15:40') }, { silent: true })
  const debtors = rows('students').filter((s) => s.balance < 0).sort((a, b) => a.balance - b.balance).slice(0, 3)
  createDebtReminders(debtors.map((s) => s.id))

  setMeta((m) => ({ ...m, lessonsUntil }))
  return { admin }
}
