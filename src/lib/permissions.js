// Rollar uchun ruxsatlar. roles.permissions (jsonb) shu kalitlar ro'yxatini saqlaydi.
// '*' — hamma narsaga ruxsat (administrator).

export const PERMISSION_GROUPS = [
  {
    label: 'Umumiy',
    items: [
      { key: 'dashboard', label: 'Bosh sahifa' },
      { key: 'reports', label: 'Hisobotlar' },
    ],
  },
  {
    label: "O'quv jarayoni",
    items: [
      { key: 'groups', label: 'Guruhlar' },
      { key: 'schedule', label: 'Dars jadvali' },
      { key: 'lessons', label: 'Darslar va davomat' },
      { key: 'courses', label: "Kurslar va yo'nalishlar" },
    ],
  },
  {
    label: "O'quvchilar",
    items: [
      { key: 'students', label: "O'quvchilar" },
      { key: 'parents', label: 'Ota-onalar' },
      { key: 'leads', label: 'Lidlar' },
    ],
  },
  {
    label: 'Baholash',
    items: [
      { key: 'homeworks', label: 'Uy vazifalari' },
      { key: 'exams', label: 'Imtihonlar' },
      { key: 'certificates', label: 'Sertifikatlar' },
    ],
  },
  {
    label: 'Moliya',
    items: [
      { key: 'payments', label: "To'lovlar" },
      { key: 'invoices', label: 'Oylik hisoblar' },
      { key: 'salaries', label: 'Ish haqi' },
      { key: 'expenses', label: 'Xarajatlar' },
    ],
  },
  {
    label: 'Tashkilot',
    items: [
      { key: 'branches', label: 'Filiallar' },
      { key: 'rooms', label: 'Xonalar' },
      { key: 'employees', label: 'Xodimlar' },
      { key: 'users', label: 'Foydalanuvchilar' },
      { key: 'roles', label: 'Rollar va ruxsatlar' },
    ],
  },
  {
    label: 'Aloqa va nazorat',
    items: [
      { key: 'notifications', label: 'Xabarnomalar' },
      { key: 'audit', label: 'Amallar jurnali' },
      { key: 'settings', label: 'Sozlamalar' },
    ],
  },
  {
    label: 'Cheklovlar va kabinet',
    items: [
      { key: 'all_branches', label: "Barcha filiallarni ko'radi" },
      { key: 'own_groups_only', label: "Faqat o'z guruhlarini ko'radi (o'qituvchi)" },
      { key: 'cabinet', label: "O'quvchi kabineti" },
    ],
  },
]

export const ALL_PERMISSIONS = PERMISSION_GROUPS.flatMap((g) => g.items.map((i) => i.key))

export const DEFAULT_ROLES = [
  { name: 'admin', permissions: ['*'] },
  {
    name: 'menejer',
    permissions: ['dashboard', 'reports', 'groups', 'schedule', 'lessons', 'courses', 'students', 'parents', 'leads', 'homeworks', 'exams', 'certificates', 'payments', 'invoices', 'notifications', 'all_branches'],
  },
  {
    name: "o'qituvchi",
    permissions: ['dashboard', 'groups', 'schedule', 'lessons', 'students', 'homeworks', 'exams', 'own_groups_only'],
  },
  {
    name: 'kassir',
    permissions: ['dashboard', 'students', 'parents', 'payments', 'invoices', 'expenses'],
  },
  { name: "o'quvchi", permissions: ['cabinet'] },
]

export function hasPerm(perms, key) {
  if (!Array.isArray(perms)) return false
  if (key === 'own_groups_only' || key === 'cabinet') return perms.includes(key)
  return perms.includes('*') || perms.includes(key)
}
