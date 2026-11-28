// Foydalanuvchining ruxsat konteksti — brauzer (buyruqlar, lokal rejim) va server (ko'rinish, buyruqlar) uchun umumiy.
import { hasPerm } from './permissions.js'

/** So'rov egasining ruxsat konteksti; foydalanuvchi faol bo'lmasa — null */
export function viewerContext(state, userId) {
  const T = state.tables
  const user = T.users.find((u) => u.id === userId)
  if (!user || !user.is_active) return null
  const role = T.roles.find((r) => r.id === user.role_id)
  if (!role) return null
  const perms = Array.isArray(role.permissions) ? role.permissions : []
  const isAdmin = perms.includes('*')
  const employee = T.employees.find((e) => e.user_id === user.id) || null
  const student = T.students.find((s) => s.user_id === user.id) || null
  const can = (k) => hasPerm(perms, k)
  const allBranches = isAdmin || perms.includes('all_branches') || !user.branch_id
  return {
    user,
    role,
    perms,
    can,
    isAdmin,
    employee,
    student,
    // Faqat kabinet ruxsati — o'quvchi rejimi (eng qattiq cheklov)
    studentMode: !isAdmin && perms.every((p) => p === 'cabinet'),
    // Auth.jsx dagi bilan bir xil: xodim yozuvi bo'lmasa -1 (hech narsa ko'rmaydi)
    teacherId: !isAdmin && perms.includes('own_groups_only') ? (employee?.id ?? -1) : null,
    branchId: allBranches ? null : user.branch_id,
  }
}

