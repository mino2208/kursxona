import {
  LayoutDashboard, Users, CalendarDays, ClipboardCheck, BookOpen, GraduationCap, UsersRound, UserPlus,
  NotebookPen, FileCheck2, Award, Wallet, Receipt, Banknote, TrendingDown, ChartColumn, Building2, DoorOpen,
  IdCard, KeyRound, ShieldCheck, Send, History, Settings, School,
} from 'lucide-react'

export const NAV = [
  {
    section: null,
    items: [
      { to: '/', label: 'Bosh sahifa', icon: LayoutDashboard, perm: 'dashboard', end: true },
      { to: '/me', label: 'Mening kabinetim', icon: School, perm: 'cabinet' },
    ],
  },
  {
    section: "O'quv jarayoni",
    module: 'edu',
    items: [
      { to: '/groups', label: 'Guruhlar', icon: Users, perm: 'groups' },
      { to: '/schedule', label: 'Dars jadvali', icon: CalendarDays, perm: 'schedule' },
      { to: '/lessons', label: 'Darslar va davomat', icon: ClipboardCheck, perm: 'lessons' },
      { to: '/courses', label: 'Kurslar', icon: BookOpen, perm: 'courses' },
    ],
  },
  {
    section: "O'quvchilar",
    module: 'stu',
    items: [
      { to: '/students', label: "O'quvchilar", icon: GraduationCap, perm: 'students' },
      { to: '/parents', label: 'Ota-onalar', icon: UsersRound, perm: 'parents' },
      { to: '/leads', label: 'Lidlar', icon: UserPlus, perm: 'leads' },
    ],
  },
  {
    section: 'Baholash',
    module: 'ass',
    items: [
      { to: '/homeworks', label: 'Uy vazifalari', icon: NotebookPen, perm: 'homeworks' },
      { to: '/exams', label: 'Imtihonlar', icon: FileCheck2, perm: 'exams' },
      { to: '/certificates', label: 'Sertifikatlar', icon: Award, perm: 'certificates' },
    ],
  },
  {
    section: 'Moliya',
    module: 'fin',
    items: [
      { to: '/payments', label: "To'lovlar", icon: Wallet, perm: 'payments' },
      { to: '/invoices', label: 'Oylik hisoblar', icon: Receipt, perm: 'invoices' },
      { to: '/salaries', label: 'Ish haqi', icon: Banknote, perm: 'salaries' },
      { to: '/expenses', label: 'Xarajatlar', icon: TrendingDown, perm: 'expenses' },
      { to: '/reports', label: 'Hisobotlar', icon: ChartColumn, perm: 'reports' },
    ],
  },
  {
    section: 'Tashkilot',
    module: 'org',
    items: [
      { to: '/branches', label: 'Filiallar', icon: Building2, perm: 'branches' },
      { to: '/rooms', label: 'Xonalar', icon: DoorOpen, perm: 'rooms' },
      { to: '/employees', label: 'Xodimlar', icon: IdCard, perm: 'employees' },
      { to: '/users', label: 'Foydalanuvchilar', icon: KeyRound, perm: 'users' },
      { to: '/roles', label: 'Rollar va ruxsatlar', icon: ShieldCheck, perm: 'roles' },
    ],
  },
  {
    section: 'Aloqa va nazorat',
    module: 'crm',
    items: [
      { to: '/notifications', label: 'Xabarnomalar', icon: Send, perm: 'notifications' },
      { to: '/audit', label: 'Amallar jurnali', icon: History, perm: 'audit' },
      { to: '/settings', label: 'Sozlamalar', icon: Settings, perm: 'settings' },
    ],
  },
]

/** Manzil (masalan /groups/5) foydalanuvchiga ochiqmi — kirishdan keyin qaytarish uchun */
export function canAccessPath(perms, path, hasPerm) {
  const p = String(path || '/').split('?')[0]
  if (p === '/' || p === '/profile') return true
  const items = NAV.flatMap((s) => s.items).filter((it) => it.to !== '/')
  const match = items.filter((it) => p === it.to || p.startsWith(it.to + '/')).sort((a, b) => b.to.length - a.to.length)[0]
  if (!match) return false
  return hasPerm(perms, match.perm)
}
