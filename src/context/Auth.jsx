import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { useTable, useRemote } from '../db/hooks.js'
import { setActor, find } from '../db/store.js'
import { authenticate } from '../logic/auth.js'
import { hasPerm } from '../lib/permissions.js'
import { SERVER_MODE } from '../lib/mode.js'
import * as remoteApi from '../db/remote.js'

const SESSION_KEY = 'kursxona:session'
const BRANCH_KEY = 'kursxona:branch'

function readLS(key) {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
function writeLS(key, value) {
  try {
    if (value == null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
  } catch {
    /* saqlab bo'lmadi — sessiya faqat shu oynada qoladi */
  }
}

const AuthCtx = createContext(null)

export function AuthProvider({ children }) {
  const users = useTable('users')
  const roles = useTable('roles')
  const employees = useTable('employees')
  const students = useTable('students')
  const branches = useTable('branches')
  const remote = useRemote()
  const [localUserId, setUserId] = useState(() => (SERVER_MODE ? null : Number(readLS(SESSION_KEY)) || null))
  // Server rejimida kim kirganini server aytadi (httpOnly kuki), lokal rejimda — localStorage
  const userId = SERVER_MODE ? (remote.ready ? remote.info?.user?.id ?? null : null) : localUserId
  const [branchSel, setBranchSel] = useState(() => readLS(BRANCH_KEY) || 'all')

  const user = useMemo(() => users.find((u) => u.id === userId && u.is_active) || null, [users, userId])
  const role = useMemo(() => (user ? roles.find((r) => r.id === user.role_id) || null : null), [roles, user])
  const perms = useMemo(() => (Array.isArray(role?.permissions) ? role.permissions : []), [role])
  const employee = useMemo(() => (user ? employees.find((e) => e.user_id === user.id) || null : null), [employees, user])
  const student = useMemo(() => (user ? students.find((s) => s.user_id === user.id) || null : null), [students, user])

  useEffect(() => {
    setActor(user?.id ?? null)
  }, [user?.id])

  // Ikkala rejimda ham Promise qaytaradi: kirgan foydalanuvchi qatori
  const login = useCallback(async (phone, password) => {
    if (SERVER_MODE) {
      const info = await remoteApi.login(phone, password)
      return find('users', info.user.id) || { id: info.user.id, role_id: info.user.role?.id }
    }
    const u = authenticate(phone, password)
    writeLS(SESSION_KEY, String(u.id))
    setActor(u.id)
    setUserId(u.id)
    return u
  }, [])

  const logout = useCallback(() => {
    if (SERVER_MODE) {
      remoteApi.logout().catch(() => {})
      return
    }
    writeLS(SESSION_KEY, null)
    setActor(null)
    setUserId(null)
  }, [])

  // Server rejimida birinchi sozlash (markaz + administrator) — keyin avtomatik kiriladi
  const setupCenter = useCallback((values) => remoteApi.setupCenter(values), [])

  const can = useCallback((key) => hasPerm(perms, key), [perms])
  const isAdmin = perms.includes('*')
  const teacherId = !isAdmin && perms.includes('own_groups_only') ? employee?.id ?? -1 : null
  const allBranches = isAdmin || perms.includes('all_branches') || !user?.branch_id

  let branchId = null
  if (allBranches) {
    const n = Number(branchSel)
    branchId = branchSel !== 'all' && branches.some((b) => b.id === n) ? n : null
  } else {
    branchId = user?.branch_id ?? null
  }

  const setBranch = useCallback((v) => {
    const s = v == null ? 'all' : String(v)
    writeLS(BRANCH_KEY, s)
    setBranchSel(s)
  }, [])

  const value = useMemo(
    () => ({ user, role, perms, employee, student, login, logout, setupCenter, can, isAdmin, teacherId, allBranches, branchId, setBranch }),
    [user, role, perms, employee, student, login, logout, setupCenter, can, isAdmin, teacherId, allBranches, branchId, setBranch],
  )
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>
}

export const useAuth = () => useContext(AuthCtx)
