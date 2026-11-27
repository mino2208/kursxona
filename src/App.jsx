import { lazy, Suspense, useEffect } from 'react'
import { HashRouter, Routes, Route, Navigate, Outlet, useLocation } from 'react-router-dom'
import { UIProvider } from './context/UI.jsx'
import { AuthProvider, useAuth } from './context/Auth.jsx'
import { useTable, useRemote } from './db/hooks.js'
import { SERVER_MODE } from './lib/mode.js'
import Layout from './components/Layout.jsx'
import ErrorBoundary from './components/ErrorBoundary.jsx'
import { Loading } from './components/ui.jsx'
import { ensureLessonHorizon } from './logic/academic.js'
import { NAV } from './nav.js'
import { today } from './lib/dates.js'

const Setup = lazy(() => import('./pages/Setup.jsx'))
const Login = lazy(() => import('./pages/Login.jsx'))
const Dashboard = lazy(() => import('./pages/Dashboard.jsx'))
const Cabinet = lazy(() => import('./pages/Cabinet.jsx'))
const Profile = lazy(() => import('./pages/Profile.jsx'))
const Groups = lazy(() => import('./pages/Groups.jsx'))
const GroupDetail = lazy(() => import('./pages/GroupDetail.jsx'))
const Schedule = lazy(() => import('./pages/Schedule.jsx'))
const Lessons = lazy(() => import('./pages/Lessons.jsx'))
const LessonDetail = lazy(() => import('./pages/LessonDetail.jsx'))
const Courses = lazy(() => import('./pages/Courses.jsx'))
const Students = lazy(() => import('./pages/Students.jsx'))
const StudentDetail = lazy(() => import('./pages/StudentDetail.jsx'))
const Parents = lazy(() => import('./pages/Parents.jsx'))
const Leads = lazy(() => import('./pages/Leads.jsx'))
const Homeworks = lazy(() => import('./pages/Homeworks.jsx'))
const HomeworkDetail = lazy(() => import('./pages/HomeworkDetail.jsx'))
const Exams = lazy(() => import('./pages/Exams.jsx'))
const ExamDetail = lazy(() => import('./pages/ExamDetail.jsx'))
const Certificates = lazy(() => import('./pages/Certificates.jsx'))
const CertificatePrint = lazy(() => import('./pages/CertificatePrint.jsx'))
const Payments = lazy(() => import('./pages/Payments.jsx'))
const Receipt = lazy(() => import('./pages/Receipt.jsx'))
const Invoices = lazy(() => import('./pages/Invoices.jsx'))
const Salaries = lazy(() => import('./pages/Salaries.jsx'))
const Expenses = lazy(() => import('./pages/Expenses.jsx'))
const Reports = lazy(() => import('./pages/Reports.jsx'))
const Branches = lazy(() => import('./pages/Branches.jsx'))
const Rooms = lazy(() => import('./pages/Rooms.jsx'))
const Employees = lazy(() => import('./pages/Employees.jsx'))
const EmployeeDetail = lazy(() => import('./pages/EmployeeDetail.jsx'))
const Users = lazy(() => import('./pages/Users.jsx'))
const Roles = lazy(() => import('./pages/Roles.jsx'))
const Notifications = lazy(() => import('./pages/Notifications.jsx'))
const Audit = lazy(() => import('./pages/Audit.jsx'))
const Settings = lazy(() => import('./pages/Settings.jsx'))

function Forbidden() {
  return (
    <div className="err-page">
      <h1 className="page-title">Bu bo&apos;limga ruxsat yo&apos;q</h1>
      <p className="muted">Sizning rolingiz bu sahifani ko&apos;rishga ruxsat bermaydi. Kerak bo&apos;lsa, administratordan ruxsat so&apos;rang.</p>
      <a className="btn" href="#/" style={{ justifySelf: 'start' }}>
        Bosh sahifa
      </a>
    </div>
  )
}

function NotFound() {
  return (
    <div className="err-page">
      <h1 className="page-title">Sahifa topilmadi</h1>
      <p className="muted">Manzil noto&apos;g&apos;ri yoki yozuv o&apos;chirilgan.</p>
      <a className="btn" href="#/" style={{ justifySelf: 'start' }}>
        Bosh sahifa
      </a>
    </div>
  )
}

function Guard({ perm, children }) {
  const { can } = useAuth()
  const perms = Array.isArray(perm) ? perm : [perm]
  return perms.some((p) => can(p)) ? children : <Forbidden />
}

function RequireAuth() {
  const { user } = useAuth()
  const location = useLocation()
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />
  return <Outlet />
}

function Home() {
  const { can } = useAuth()
  if (can('dashboard')) return <Dashboard />
  if (can('cabinet')) return <Navigate to="/me" replace />
  const first = NAV.flatMap((s) => s.items).find((it) => it.to !== '/' && can(it.perm))
  if (first) return <Navigate to={first.to} replace />
  return <Forbidden />
}

/** Har kuni: faol guruhlar uchun kelgusi darslarni yaratib qo'yish */
function useDailyMaintenance(enabled) {
  useEffect(() => {
    if (!enabled) return undefined
    let last = null
    const run = () => {
      const t = today()
      if (t === last) return
      last = t
      try {
        ensureLessonHorizon()
      } catch (e) {
        console.error('Darslarni yaratishda xato:', e)
      }
    }
    run()
    const id = setInterval(run, 10 * 60 * 1000)
    return () => clearInterval(id)
  }, [enabled])
}

function AppRoutes() {
  const users = useTable('users')
  const remote = useRemote()
  // Server rejimida kirishdan oldin ma'lumot yo'q — tizim sozlanganmi, buni server aytadi
  const hasUsers = SERVER_MODE ? !remote.info?.setupNeeded : users.length > 0
  // Server rejimida kunlik darslarni server o'zi yaratadi
  useDailyMaintenance(!SERVER_MODE && hasUsers)

  if (!hasUsers) {
    return (
      <Suspense fallback={<Loading />}>
        <Setup />
      </Suspense>
    )
  }

  const g = (perm, el) => <Guard perm={perm}>{el}</Guard>

  return (
    <Routes>
      <Route
        path="/login"
        element={
          <Suspense fallback={<Loading />}>
            <Login />
          </Suspense>
        }
      />
      <Route element={<RequireAuth />}>
        <Route element={<Layout />}>
          <Route index element={<Home />} />
          <Route path="me" element={g('cabinet', <Cabinet />)} />
          <Route path="profile" element={<Profile />} />
          <Route path="groups" element={g('groups', <Groups />)} />
          <Route path="groups/:id" element={g('groups', <GroupDetail />)} />
          <Route path="schedule" element={g('schedule', <Schedule />)} />
          <Route path="lessons" element={g('lessons', <Lessons />)} />
          <Route path="lessons/:id" element={g('lessons', <LessonDetail />)} />
          <Route path="courses" element={g('courses', <Courses />)} />
          <Route path="students" element={g('students', <Students />)} />
          <Route path="students/:id" element={g('students', <StudentDetail />)} />
          <Route path="parents" element={g('parents', <Parents />)} />
          <Route path="leads" element={g('leads', <Leads />)} />
          <Route path="homeworks" element={g('homeworks', <Homeworks />)} />
          <Route path="homeworks/:id" element={g('homeworks', <HomeworkDetail />)} />
          <Route path="exams" element={g('exams', <Exams />)} />
          <Route path="exams/:id" element={g('exams', <ExamDetail />)} />
          <Route path="certificates" element={g('certificates', <Certificates />)} />
          <Route path="certificates/:id" element={g(['certificates', 'cabinet', 'students'], <CertificatePrint />)} />
          <Route path="payments" element={g('payments', <Payments />)} />
          <Route path="payments/:id" element={g(['payments', 'cabinet', 'students'], <Receipt />)} />
          <Route path="invoices" element={g('invoices', <Invoices />)} />
          <Route path="salaries" element={g('salaries', <Salaries />)} />
          <Route path="expenses" element={g('expenses', <Expenses />)} />
          <Route path="reports" element={g('reports', <Reports />)} />
          <Route path="branches" element={g('branches', <Branches />)} />
          <Route path="rooms" element={g('rooms', <Rooms />)} />
          <Route path="employees" element={g('employees', <Employees />)} />
          <Route path="employees/:id" element={g('employees', <EmployeeDetail />)} />
          <Route path="users" element={g('users', <Users />)} />
          <Route path="roles" element={g('roles', <Roles />)} />
          <Route path="notifications" element={g('notifications', <Notifications />)} />
          <Route path="audit" element={g('audit', <Audit />)} />
          <Route path="settings" element={g('settings', <Settings />)} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Route>
    </Routes>
  )
}

export default function App() {
  return (
    <ErrorBoundary>
      <UIProvider>
        <HashRouter>
          <AuthProvider>
            <AppRoutes />
          </AuthProvider>
        </HashRouter>
      </UIProvider>
    </ErrorBoundary>
  )
}
