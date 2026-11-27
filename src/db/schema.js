// Kursxona ma'lumotlar bazasi sxemasi — PostgreSQL sxemasining aynan nusxasi.
// Ilova shu ta'riflar bo'yicha NOT NULL, UNIQUE, FOREIGN KEY, CHECK va
// ON DELETE CASCADE qoidalarini brauzerning o'zida tekshiradi.
//
// Maydon yozuvi:  "nom|tur|bayroqlar|yorliq"
// bayroqlar: pk, nn (NOT NULL), uq (UNIQUE), fk=jadval, cascade (ON DELETE CASCADE), min=, max=

export const MODULES = {
  org: { label: 'Tashkilot va xodimlar', color: '#1d2bd8' },
  edu: { label: "O'quv jarayoni", color: '#0f6e78' },
  stu: { label: "O'quvchilar", color: '#b4441b' },
  ass: { label: 'Baholash', color: '#6b3fb0' },
  fin: { label: 'Moliya', color: '#8a6a00' },
  crm: { label: 'Marketing va aloqa', color: '#b8265a' },
}

const DEF = [
  // ---------- Tashkilot ----------
  { n: 'branches', t: 'Filiallar', one: 'Filial', m: 'org', f: [
    'id|serial|pk|ID',
    'name|varchar(100)|nn|Filial nomi',
    'address|text||Manzil',
    'phone|varchar(20)||Telefon',
    'is_active|boolean DEFAULT true||Faol',
    'created_at|timestamp DEFAULT now()||Yaratilgan vaqt',
  ] },
  { n: 'roles', t: 'Rollar', one: 'Rol', m: 'org', f: [
    'id|serial|pk|ID',
    'name|varchar(50)|nn uq|Rol nomi',
    'permissions|jsonb||Ruxsatlar',
  ] },
  { n: 'users', t: 'Foydalanuvchilar', one: 'Foydalanuvchi', m: 'org', f: [
    'id|serial|pk|ID',
    'role_id|int|nn fk=roles|Rol',
    'branch_id|int|fk=branches|Asosiy filial',
    'full_name|varchar(150)|nn|F.I.Sh.',
    'phone|varchar(20)|nn uq|Telefon (login)',
    'password_hash|varchar(255)|nn|Parol',
    'is_active|boolean DEFAULT true||Faol',
    'last_login_at|timestamp||Oxirgi kirish',
    'created_at|timestamp DEFAULT now()||Yaratilgan vaqt',
  ] },
  { n: 'employees', t: 'Xodimlar', one: 'Xodim', m: 'org', f: [
    'id|serial|pk|ID',
    'user_id|int|nn uq fk=users|Login hisobi',
    'branch_id|int|nn fk=branches|Filial',
    'position|varchar(50)|nn|Lavozim',
    'specialty|varchar(100)||Mutaxassislik',
    'hire_date|date|nn|Ishga kirgan sana',
    'salary_type|varchar(10)|nn|Ish haqi turi',
    'salary_amount|numeric(12,2)|min=0|Oylik / soatbay summa',
    'salary_percent|numeric(5,2)|min=0 max=100|Tushumdan foiz',
    "status|varchar(15) DEFAULT 'faol'||Holati",
  ] },
  { n: 'rooms', t: 'Xonalar', one: 'Xona', m: 'org', f: [
    'id|serial|pk|ID',
    'branch_id|int|nn fk=branches|Filial',
    'name|varchar(50)|nn|Xona nomi',
    "capacity|int|nn min=1 max=1000|Sig'imi",
    'is_active|boolean DEFAULT true||Faol',
  ] },

  // ---------- O'quv jarayoni ----------
  { n: 'course_categories', t: "Kurs yo'nalishlari", one: "Yo'nalish", m: 'edu', f: [
    'id|serial|pk|ID',
    "name|varchar(100)|nn uq|Yo'nalish nomi",
    'description|text||Tavsif',
  ] },
  { n: 'courses', t: 'Kurslar', one: 'Kurs', m: 'edu', f: [
    'id|serial|pk|ID',
    "category_id|int|nn fk=course_categories|Yo'nalish",
    'name|varchar(150)|nn|Kurs nomi',
    'level|varchar(30)||Daraja',
    'duration_months|smallint|nn min=1 max=60|Davomiyligi (oy)',
    'lessons_per_week|smallint|nn min=1 max=7|Haftasiga darslar',
    'lesson_minutes|smallint DEFAULT 90|nn min=15 max=600|Dars davomiyligi (daqiqa)',
    'monthly_price|numeric(12,2)|nn min=0|Oylik narx',
    'description|text||Tavsif',
    'is_active|boolean DEFAULT true||Faol',
  ] },
  { n: 'groups', t: 'Guruhlar', one: 'Guruh', m: 'edu', f: [
    'id|serial|pk|ID',
    'course_id|int|nn fk=courses|Kurs',
    'branch_id|int|nn fk=branches|Filial',
    "teacher_id|int|nn fk=employees|O'qituvchi",
    'room_id|int|fk=rooms|Asosiy xona',
    'name|varchar(100)|nn|Guruh nomi',
    'start_date|date|nn|Boshlanish sanasi',
    'end_date|date||Tugash sanasi',
    "max_students|smallint|nn min=1 max=500|Maksimal o'quvchi",
    'monthly_price|numeric(12,2)|nn min=0|Oylik narx',
    "status|varchar(15) DEFAULT 'yangi'||Holati",
    'created_at|timestamp DEFAULT now()||Yaratilgan vaqt',
  ] },
  { n: 'group_schedules', t: 'Dars jadvali', one: 'Jadval qatori', m: 'edu', u: [['group_id', 'weekday', 'start_time']], f: [
    'id|serial|pk|ID',
    'group_id|int|nn fk=groups cascade|Guruh',
    'weekday|smallint|nn min=1 max=7|Hafta kuni',
    'start_time|time|nn|Boshlanish vaqti',
    'end_time|time|nn|Tugash vaqti',
    'room_id|int|fk=rooms|Xona',
  ] },
  { n: 'lessons', t: 'Darslar', one: 'Dars', m: 'edu', f: [
    'id|serial|pk|ID',
    'group_id|int|nn fk=groups|Guruh',
    "teacher_id|int|nn fk=employees|O'qituvchi",
    'room_id|int|fk=rooms|Xona',
    'lesson_date|date|nn|Sana',
    'start_time|time|nn|Vaqt',
    'topic|varchar(200)||Mavzu',
    "status|varchar(15) DEFAULT 'rejada'||Holati",
    'created_at|timestamp DEFAULT now()||Yaratilgan vaqt',
  ] },

  // ---------- O'quvchilar ----------
  { n: 'students', t: "O'quvchilar", one: "O'quvchi", m: 'stu', f: [
    'id|serial|pk|ID',
    'user_id|int|uq fk=users|Shaxsiy kabinet',
    'branch_id|int|nn fk=branches|Filial',
    'lead_id|int|fk=leads|Qaysi liddan',
    'full_name|varchar(150)|nn|F.I.Sh.',
    'phone|varchar(20)|nn|Telefon',
    "birth_date|date||Tug'ilgan sana",
    'gender|char(1)||Jinsi',
    'address|text||Manzil',
    'balance|numeric(12,2) DEFAULT 0||Balans',
    "status|varchar(15) DEFAULT 'faol'||Holati",
    'created_at|timestamp DEFAULT now()||Yaratilgan vaqt',
  ] },
  { n: 'parents', t: 'Ota-onalar', one: 'Ota-ona', m: 'stu', f: [
    'id|serial|pk|ID',
    'full_name|varchar(150)|nn|F.I.Sh.',
    'phone|varchar(20)|nn|Telefon',
    'telegram_id|bigint||Telegram chat ID',
  ] },
  { n: 'student_parents', t: "O'quvchi – ota-ona", one: "Bog'lanish", m: 'stu', f: [
    "student_id|int|pk fk=students cascade|O'quvchi",
    'parent_id|int|pk fk=parents cascade|Ota-ona',
    'relation|varchar(20)||Kimi',
  ] },
  { n: 'enrollments', t: 'Guruhga yozilishlar', one: 'Yozilish', m: 'stu', u: [['student_id', 'group_id']], f: [
    'id|serial|pk|ID',
    "student_id|int|nn fk=students|O'quvchi",
    'group_id|int|nn fk=groups|Guruh',
    "joined_at|date|nn|Qo'shilgan sana",
    'left_at|date||Chiqqan sana',
    'discount_percent|numeric(5,2) DEFAULT 0|min=0 max=100|Chegirma (%)',
    "status|varchar(15) DEFAULT 'faol'||Holati",
    'leave_reason|text||Ketish sababi',
  ] },
  { n: 'attendance', t: 'Davomat', one: 'Davomat belgisi', m: 'stu', u: [['lesson_id', 'student_id']], f: [
    'id|serial|pk|ID',
    'lesson_id|int|nn fk=lessons cascade|Dars',
    "student_id|int|nn fk=students cascade|O'quvchi",
    'status|varchar(10)|nn|Holati',
    'note|varchar(200)||Izoh',
    'marked_by|int|fk=users|Kim belgiladi',
  ] },

  // ---------- Baholash ----------
  { n: 'homeworks', t: 'Uy vazifalari', one: 'Uy vazifasi', m: 'ass', f: [
    'id|serial|pk|ID',
    'lesson_id|int|nn fk=lessons|Dars',
    'title|varchar(200)|nn|Sarlavha',
    'description|text||Topshiriq matni',
    'deadline|timestamp||Muddat',
    'max_score|smallint DEFAULT 10||Maksimal ball',
  ] },
  { n: 'homework_submissions', t: 'Vazifa javoblari', one: 'Javob', m: 'ass', u: [['homework_id', 'student_id']], f: [
    'id|serial|pk|ID',
    'homework_id|int|nn fk=homeworks cascade|Vazifa',
    "student_id|int|nn fk=students cascade|O'quvchi",
    'answer_text|text||Javob matni',
    'file_url|varchar(255)||Fayl havolasi',
    'submitted_at|timestamp DEFAULT now()||Topshirilgan vaqt',
    'score|smallint|min=0|Ball',
    'checked_by|int|fk=employees|Tekshirgan',
    'checked_at|timestamp||Tekshirilgan vaqt',
  ] },
  { n: 'exams', t: 'Imtihonlar', one: 'Imtihon', m: 'ass', f: [
    'id|serial|pk|ID',
    'group_id|int|nn fk=groups|Guruh',
    'title|varchar(150)|nn|Nomi',
    'exam_type|varchar(15)|nn|Turi',
    'exam_date|date|nn|Sana',
    'max_score|smallint|nn min=1|Maksimal ball',
    "pass_score|smallint|min=0|O'tish bali",
  ] },
  { n: 'exam_results', t: 'Imtihon natijalari', one: 'Natija', m: 'ass', u: [['exam_id', 'student_id']], f: [
    'id|serial|pk|ID',
    'exam_id|int|nn fk=exams cascade|Imtihon',
    "student_id|int|nn fk=students cascade|O'quvchi",
    'score|numeric(5,2)|nn min=0|Ball',
    'comment|text||Izoh',
  ] },
  { n: 'certificates', t: 'Sertifikatlar', one: 'Sertifikat', m: 'ass', f: [
    'id|serial|pk|ID',
    "student_id|int|nn fk=students|O'quvchi",
    'group_id|int|nn fk=groups|Guruh',
    'certificate_no|varchar(30)|nn uq|Sertifikat raqami',
    'final_score|numeric(5,2)|min=0|Yakuniy ball',
    'issued_at|date|nn|Berilgan sana',
    'file_url|varchar(255)||PDF havolasi',
  ] },

  // ---------- Moliya ----------
  { n: 'invoices', t: 'Oylik hisoblar', one: 'Hisob', m: 'fin', u: [['enrollment_id', 'period_month']], f: [
    'id|serial|pk|ID',
    'enrollment_id|int|nn fk=enrollments|Yozilish',
    'period_month|date|nn|Oy',
    'amount|numeric(12,2)|nn min=0|Hisoblangan summa',
    'discount_amount|numeric(12,2) DEFAULT 0|min=0|Chegirma',
    "total_amount|numeric(12,2)|nn min=0|To'lanishi kerak",
    "due_date|date||To'lov muddati",
    "status|varchar(15) DEFAULT 'to''lanmagan'||Holati",
  ] },
  { n: 'payments', t: "To'lovlar", one: "To'lov", m: 'fin', f: [
    'id|serial|pk|ID',
    "student_id|int|nn fk=students|O'quvchi",
    'invoice_id|int|fk=invoices|Hisob',
    'branch_id|int|nn fk=branches|Kassa filiali',
    'amount|numeric(12,2)|nn min=0.01|Summa',
    "method|varchar(15)|nn|To'lov usuli",
    "paid_at|timestamp DEFAULT now()|nn|To'langan vaqt",
    'received_by|int|nn fk=users|Qabul qilgan',
    'comment|text||Izoh',
  ] },
  { n: 'salaries', t: 'Ish haqi', one: 'Ish haqi', m: 'fin', u: [['employee_id', 'period_month']], f: [
    'id|serial|pk|ID',
    'employee_id|int|nn fk=employees|Xodim',
    'period_month|date|nn|Oy',
    'base_amount|numeric(12,2)|nn min=0|Asosiy summa',
    'bonus|numeric(12,2) DEFAULT 0|min=0|Bonus',
    'penalty|numeric(12,2) DEFAULT 0|min=0|Jarima',
    'total_amount|numeric(12,2)|nn|Jami',
    "status|varchar(15) DEFAULT 'hisoblangan'||Holati",
    "paid_at|timestamp||To'langan vaqt",
  ] },
  { n: 'expense_categories', t: 'Xarajat turlari', one: 'Xarajat turi', m: 'fin', f: [
    'id|serial|pk|ID',
    'name|varchar(100)|nn uq|Nomi',
  ] },
  { n: 'expenses', t: 'Xarajatlar', one: 'Xarajat', m: 'fin', f: [
    'id|serial|pk|ID',
    'branch_id|int|nn fk=branches|Filial',
    'category_id|int|nn fk=expense_categories|Turi',
    'amount|numeric(12,2)|nn min=0.01|Summa',
    'expense_date|date|nn|Sana',
    'description|text||Izoh',
    'created_by|int|nn fk=users|Kiritgan',
  ] },

  // ---------- Marketing va aloqa ----------
  { n: 'leads', t: 'Lidlar', one: 'Lid', m: 'crm', f: [
    'id|serial|pk|ID',
    'branch_id|int|fk=branches|Filial',
    'course_id|int|fk=courses|Qiziqqan kurs',
    'full_name|varchar(150)|nn|Ism',
    'phone|varchar(20)|nn|Telefon',
    'source|varchar(20)||Manba',
    "status|varchar(20) DEFAULT 'yangi'||Holati",
    "assigned_to|int|fk=users|Mas'ul",
    'trial_group_id|int|fk=groups|Sinov darsi guruhi',
    'created_at|timestamp DEFAULT now()||Yaratilgan vaqt',
  ] },
  { n: 'lead_activities', t: 'Lid bilan ishlash tarixi', one: 'Faoliyat', m: 'crm', f: [
    'id|serial|pk|ID',
    'lead_id|int|nn fk=leads cascade|Lid',
    'user_id|int|nn fk=users|Xodim',
    'activity_type|varchar(20)|nn|Turi',
    'note|text||Natija',
    "next_contact_at|timestamp||Keyingi bog'lanish",
    'created_at|timestamp DEFAULT now()||Yaratilgan vaqt',
  ] },
  { n: 'notifications', t: 'Xabarnomalar', one: 'Xabarnoma', m: 'crm', f: [
    'id|serial|pk|ID',
    'user_id|int|fk=users|Xodim',
    "student_id|int|fk=students|O'quvchi",
    'parent_id|int|fk=parents|Ota-ona',
    'channel|varchar(10)|nn|Kanal',
    'message|text|nn|Matn',
    "status|varchar(10) DEFAULT 'navbatda'||Holati",
    'sent_at|timestamp||Yuborilgan vaqt',
  ] },
  { n: 'audit_logs', t: 'Amallar jurnali', one: 'Jurnal yozuvi', m: 'crm', f: [
    'id|bigserial|pk|ID',
    'user_id|int|fk=users|Kim',
    'action|varchar(10)|nn|Amal',
    'table_name|varchar(50)|nn|Jadval',
    'record_id|bigint|nn|Yozuv ID',
    'old_data|jsonb||Avvalgi qiymat',
    'new_data|jsonb||Yangi qiymat',
    'created_at|timestamp DEFAULT now()||Vaqt',
  ] },
]

// Ruxsat etilgan qiymatlar (CHECK ... IN (...))
export const ENUMS = {
  'employees.salary_type': ['fixed', 'percent', 'hourly'],
  'employees.status': ['faol', "ta'tilda", 'ketgan'],
  'courses.level': ["boshlang'ich", "o'rta", 'yuqori'],
  'groups.status': ['yangi', 'faol', 'tugagan', 'bekor'],
  'lessons.status': ['rejada', "o'tildi", 'bekor'],
  'students.gender': ['M', 'F'],
  'students.status': ['faol', 'muzlatilgan', 'ketgan'],
  'enrollments.status': ['sinov', 'faol', 'muzlatilgan', 'chiqqan', 'tugatgan'],
  'attendance.status': ['keldi', 'kelmadi', 'kechikdi', 'sababli'],
  'exams.exam_type': ['oylik', 'oraliq', 'yakuniy'],
  'invoices.status': ["to'lanmagan", 'qisman', "to'langan"],
  'payments.method': ['naqd', 'karta', 'click', 'payme', "o'tkazma"],
  'salaries.status': ['hisoblangan', "to'langan"],
  'leads.source': ['instagram', 'telegram', 'tavsiya', 'banner', 'sayt'],
  'leads.status': ['yangi', "bog'lanildi", 'sinov darsi', 'yozildi', 'rad etdi'],
  'lead_activities.activity_type': ["qo'ng'iroq", 'sms', 'uchrashuv'],
  'notifications.channel': ['sms', 'telegram', 'push'],
  'notifications.status': ['navbatda', 'yuborildi', 'xato'],
  'audit_logs.action': ['insert', 'update', 'delete'],
}

// Ko'rsatish uchun qiymat nomlari
export const ENUM_LABELS = {
  'employees.salary_type': { fixed: 'Belgilangan oylik', percent: 'Tushumdan foiz', hourly: 'Soatbay' },
  'students.gender': { M: 'Erkak', F: 'Ayol' },
  'payments.method': { naqd: 'Naqd', karta: 'Karta', click: 'Click', payme: 'Payme', "o'tkazma": "Bank o'tkazmasi" },
  'notifications.channel': { sms: 'SMS', telegram: 'Telegram', push: 'Ilova ichida' },
  'audit_logs.action': { insert: "Qo'shildi", update: "O'zgartirildi", delete: "O'chirildi" },
  'leads.source': { instagram: 'Instagram', telegram: 'Telegram', tavsiya: 'Tavsiya', banner: 'Banner', sayt: 'Sayt' },
}

// Jadval darajasidagi CHECK cheklovlari
const near = (a, b) => Math.abs(Number(a) - Number(b)) < 0.005
export const CHECKS = {
  employees: [
    { sql: "salary_type <> 'percent' OR salary_percent IS NOT NULL", field: 'salary_percent', message: 'Foizni kiriting', test: (r) => r.salary_type !== 'percent' || r.salary_percent != null },
    { sql: "salary_type = 'percent' OR salary_amount IS NOT NULL", field: 'salary_amount', message: 'Ish haqi summasini kiriting', test: (r) => r.salary_type === 'percent' || r.salary_amount != null },
  ],
  groups: [
    { sql: 'end_date IS NULL OR end_date >= start_date', field: 'end_date', message: "Tugash sanasi boshlanish sanasidan oldin bo'lmasin", test: (r) => !r.end_date || r.end_date >= r.start_date },
  ],
  group_schedules: [
    { sql: 'end_time > start_time', field: 'end_time', message: "Tugash vaqti boshlanish vaqtidan keyin bo'lsin", test: (r) => r.end_time > r.start_time },
  ],
  enrollments: [
    { sql: 'left_at IS NULL OR left_at >= joined_at', field: 'left_at', message: "Chiqish sanasi qo'shilgan sanadan oldin bo'lmasin", test: (r) => !r.left_at || r.left_at >= r.joined_at },
  ],
  exams: [
    { sql: 'pass_score IS NULL OR pass_score <= max_score', field: 'pass_score', message: "O'tish bali maksimal balldan oshmasin", test: (r) => r.pass_score == null || r.pass_score <= r.max_score },
  ],
  invoices: [
    { sql: 'discount_amount <= amount', field: 'discount_amount', message: 'Chegirma summadan katta bo\'lmasin', test: (r) => Number(r.discount_amount) <= Number(r.amount) + 0.004 },
    { sql: 'total_amount = amount - discount_amount', field: 'total_amount', message: "Jami = summa − chegirma bo'lishi kerak", test: (r) => near(r.total_amount, r.amount - r.discount_amount) },
  ],
  salaries: [
    { sql: 'total_amount = base_amount + bonus - penalty', field: 'total_amount', message: "Jami = asosiy + bonus − jarima bo'lishi kerak", test: (r) => near(r.total_amount, r.base_amount + r.bonus - r.penalty) },
  ],
}

// UNIQUE buzilganda chiqadigan tushunarli xabarlar
export const UNIQUE_MSG = {
  'users:phone': 'Bu telefon raqam bilan foydalanuvchi allaqachon bor',
  'roles:name': 'Bunday nomli rol allaqachon bor',
  'course_categories:name': "Bunday yo'nalish allaqachon bor",
  'expense_categories:name': 'Bunday xarajat turi allaqachon bor',
  'employees:user_id': "Bu foydalanuvchi allaqachon xodim sifatida qo'shilgan",
  'students:user_id': "Bu login boshqa o'quvchiga biriktirilgan",
  'certificates:certificate_no': 'Bu raqamli sertifikat allaqachon bor',
  'group_schedules:group_id,weekday,start_time': 'Guruhda shu kun va vaqtda dars allaqachon bor',
  'enrollments:student_id,group_id': "O'quvchi allaqachon shu guruhda",
  'attendance:lesson_id,student_id': 'Bu dars uchun davomat allaqachon belgilangan',
  'homework_submissions:homework_id,student_id': "Bu o'quvchining javobi allaqachon bor",
  'exam_results:exam_id,student_id': 'Bu imtihon natijasi allaqachon kiritilgan',
  'invoices:enrollment_id,period_month': 'Bu oy uchun hisob allaqachon bor',
  'salaries:employee_id,period_month': 'Bu oy uchun ish haqi allaqachon hisoblangan',
  'student_parents:student_id,parent_id': "Bu ota-ona allaqachon bog'langan",
}

// ---------- Ta'riflarni tahlil qilish ----------
function parseType(raw) {
  const m = raw.match(/^(.*?)(?:\s+DEFAULT\s+(.+))?$/i)
  const type = m[1].trim()
  const defRaw = m[2]?.trim()
  const t = type.toLowerCase()
  const col = { sqlType: type, defaultSql: defRaw || null }
  let mm
  if (t === 'serial' || t === 'bigserial') Object.assign(col, { kind: 'int', serial: true, intMax: t === 'serial' ? 2147483647 : Number.MAX_SAFE_INTEGER })
  else if (t === 'smallint') Object.assign(col, { kind: 'int', intMax: 32767 })
  else if (t === 'int' || t === 'integer') Object.assign(col, { kind: 'int', intMax: 2147483647 })
  else if (t === 'bigint') Object.assign(col, { kind: 'int', intMax: Number.MAX_SAFE_INTEGER })
  else if ((mm = t.match(/^numeric\((\d+),(\d+)\)$/))) Object.assign(col, { kind: 'num', precision: +mm[1], scale: +mm[2] })
  else if ((mm = t.match(/^(?:varchar|char)\((\d+)\)$/))) Object.assign(col, { kind: 'str', len: +mm[1] })
  else if (t === 'text') col.kind = 'text'
  else if (t === 'boolean') col.kind = 'bool'
  else if (t === 'date') col.kind = 'date'
  else if (t === 'time') col.kind = 'time'
  else if (t === 'timestamp') col.kind = 'ts'
  else if (t === 'jsonb') col.kind = 'json'
  else throw new Error('Nomaʼlum tur: ' + raw)

  if (defRaw != null) {
    if (/^now\(\)$/i.test(defRaw)) col.defaultNow = true
    else if (/^(true|false)$/i.test(defRaw)) col.defaultValue = defRaw.toLowerCase() === 'true'
    else if (/^'.*'$/.test(defRaw)) col.defaultValue = defRaw.slice(1, -1).replace(/''/g, "'")
    else col.defaultValue = Number(defRaw)
  }
  return col
}

function parseColumn(table, line) {
  const [name, type, flags = '', label = name] = line.split('|')
  const col = { name, label, ...parseType(type) }
  for (const fl of flags.split(/\s+/).filter(Boolean)) {
    if (fl === 'pk') col.pk = true
    else if (fl === 'nn') col.nn = true
    else if (fl === 'uq') col.uq = true
    else if (fl === 'cascade') col.cascade = true
    else if (fl.startsWith('fk=')) col.fk = fl.slice(3)
    else if (fl.startsWith('min=')) col.min = Number(fl.slice(4))
    else if (fl.startsWith('max=')) col.max = Number(fl.slice(4))
  }
  const en = ENUMS[`${table}.${name}`]
  if (en) col.enum = en
  return col
}

export const TABLES = DEF.map((d) => {
  const columns = d.f.map((line) => parseColumn(d.n, line))
  const pk = columns.filter((c) => c.pk).map((c) => c.name)
  const uniques = []
  for (const c of columns) if (c.uq) uniques.push([c.name])
  for (const u of d.u || []) uniques.push(u)
  if (pk.length > 1) uniques.push(pk)
  return {
    name: d.n,
    label: d.t,
    one: d.one,
    module: d.m,
    columns,
    col: Object.fromEntries(columns.map((c) => [c.name, c])),
    pk,
    serial: columns.some((c) => c.serial),
    uniques,
    checks: CHECKS[d.n] || [],
  }
})

export const TABLE = Object.fromEntries(TABLES.map((t) => [t.name, t]))

// Har bir jadvalga kim murojaat qiladi: { table, column, cascade }
export const REFS = Object.fromEntries(TABLES.map((t) => [t.name, []]))
for (const t of TABLES) {
  for (const c of t.columns) {
    if (c.fk) REFS[c.fk].push({ table: t.name, column: c.name, cascade: !!c.cascade })
  }
}

// FK bo'yicha topologik tartib (import va SQL eksport uchun)
export const TABLE_ORDER = (() => {
  const out = []
  const seen = new Set()
  const visit = (name, stack = new Set()) => {
    if (seen.has(name)) return
    if (stack.has(name)) return
    stack.add(name)
    for (const c of TABLE[name].columns) if (c.fk && c.fk !== name) visit(c.fk, stack)
    seen.add(name)
    out.push(name)
  }
  for (const t of TABLES) visit(t.name)
  return out
})()

export function enumLabel(key, value) {
  if (value == null || value === '') return '—'
  const map = ENUM_LABELS[key]
  if (map && map[value]) return map[value]
  return String(value).charAt(0).toUpperCase() + String(value).slice(1)
}

export function enumOptions(key) {
  return (ENUMS[key] || []).map((v) => ({ value: v, label: enumLabel(key, v) }))
}
