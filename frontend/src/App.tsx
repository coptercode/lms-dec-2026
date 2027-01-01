import VideoReview from './VideoReview'
import ParentPortal from './ParentPortal'
import FacultyWorkspace from './FacultyWorkspace'
import ModuleView from './ModuleView'
import { useState } from 'react'
import type { FormEvent } from 'react'
import {
  GraduationCap, LayoutDashboard, BookOpen,
  ClipboardList, Trophy, CalendarDays,
  Bell, LogOut, Users, BrainCircuit,
  Settings, Menu, LockKeyhole, Mail
} from 'lucide-react'
import { api, setToken } from './services/api'
import './App.css'

type User = {
  first_name: string
  last_name?: string
  email: string
}

type Role = {
  role_name: string
}

const studentMenu = [
  { label: 'Dashboard', icon: LayoutDashboard },
  { label: 'My Learning', icon: BookOpen },
  { label: 'Assessments', icon: ClipboardList },
  { label: 'Treasure Hunt', icon: Trophy },
  { label: 'Revision', icon: BrainCircuit },
  { label: 'Assignments', icon: ClipboardList },
  { label: 'Attendance', icon: CalendarDays },
  { label: 'Notifications', icon: Bell }
]

const roleMenus: Record<string, string[]> = {
  PARENT: ['Dashboard', 'My Children', 'Results', 'Attendance', 'Notifications'],
  TEACHER: ['Dashboard', 'My Classes', 'Assignments', 'Attendance', 'AI Content', 'Notifications'],
  ACADEMIC_COORDINATOR: ['Dashboard', 'Curriculum', 'Evaluations', 'Chapter Overrides', 'AI Content'],
  SCHOOL_ADMIN: ['Dashboard', 'Users', 'Student Enrolments', 'Teacher Allocations', 'Billing'],
  CONTENT_REVIEWER: ['Dashboard', 'Content Reviews', 'AI Videos'],
  SUPER_ADMIN: ['Dashboard', 'Tenants', 'Schools', 'Users', 'Settings'],
  SUPPORT_AGENT: ['Dashboard', 'Support Tickets', 'Notifications']
}

function App() {
  const [user, setUser] = useState<User | null>(null)
  const [roles, setRoles] = useState<Role[]>([])
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [active, setActive] = useState('Dashboard')
  const [sidebar, setSidebar] = useState(true)

  const role = roles[0]?.role_name || 'STUDENT'

  async function login(event: FormEvent) {
    event.preventDefault()
    setLoading(true)
    setError('')

    try {
      const response = await api.post('/auth/login', {
        email,
        password
      })

      const data = response.data.data ?? response.data

      if (!data.accessToken || !data.user) {
        throw new Error('Invalid login response')
      }

      setToken(data.accessToken)
      setUser(data.user)
      setRoles(data.roles ?? [])
      setPassword('')
      setActive('Dashboard')
    } catch {
      setError('Login failed. Check credentials and backend connection.')
    } finally {
      setLoading(false)
    }
  }

  async function logout() {
    try {
      await api.post('/auth/logout')
    } catch {
      // Clear the local session even if the server is unavailable.
    } finally {
      setToken(null)
      setUser(null)
      setRoles([])
      setPassword('')
    }
  }

  if (!user) {
    return (
      <main className="login-page">
        <section className="login-intro">
          <GraduationCap size={64} />
          <h1>Advanced LMS</h1>
          <h2>Learn. Achieve. Explore.</h2>
          <p>
            Your personalised learning platform for
            academic success.
          </p>
          <div className="board-tags">
            <span>State Board</span>
            <span>CBSE</span>
            <span>ICSE</span>
            <span>ISC</span>
          </div>
        </section>

        <section className="login-panel">
          <form className="login-card" onSubmit={login}>
            <GraduationCap size={42} color="#4f46e5" />
            <h2>Welcome back</h2>
            <p>Sign in to your learning portal</p>

            <label>Email address</label>
            <div className="input-group">
              <Mail size={19} />
              <input
                type="email"
                placeholder="Enter your email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                required
              />
            </div>

            <label>Password</label>
            <div className="input-group">
              <LockKeyhole size={19} />
              <input
                type="password"
                placeholder="Enter your password"
                value={password}
                onChange={e => setPassword(e.target.value)}
                required
              />
            </div>

            {error && <div className="error">{error}</div>}

            <button className="primary" disabled={loading}>
              {loading ? 'Signing in...' : 'Sign In'}
            </button>

            <small>Advanced LMS | Secure Learning Portal</small>
          </form>
        </section>
      </main>
    )
  }

  const menu = role === 'STUDENT'
    ? studentMenu
    : (roleMenus[role] ?? ['Dashboard']).map(label => ({
        label,
        icon: label === 'Dashboard' ? LayoutDashboard : Users
      }))

  return (
    <div className="app-layout">
      {sidebar && (
        <aside className="sidebar">
          <div className="brand">
            <GraduationCap size={30} />
            <span>Advanced LMS</span>
          </div>

          <div className="role-badge">
            {role.replaceAll('_', ' ')}
          </div>

          <nav>
            {menu.map(({ label, icon: Icon }) => (
              <button
                key={label}
                className={active === label ? 'nav active' : 'nav'}
                onClick={() => setActive(label)}
              >
                <Icon size={20} />
                {label}
              </button>
            ))}
          </nav>

          <div className="sidebar-bottom">
            <button className="nav" onClick={() => setActive('Settings')}>
              <Settings size={20} /> Settings
            </button>
            <button className="nav" onClick={logout}>
              <LogOut size={20} /> Logout
            </button>
          </div>
        </aside>
      )}

      <main className="workspace">
        <header className="topbar">
          <button className="icon-button" onClick={() => setSidebar(!sidebar)}>
            <Menu size={24} />
          </button>

          <h3>{active}</h3>

          <div className="profile">
            <button className="icon-button" onClick={() => setActive('Notifications')}>
              <Bell size={22} />
            </button>
            <div className="avatar">{user.first_name.charAt(0)}</div>
            <span>{user.first_name}</span>
          </div>
        </header>

        <div className="page-content">
          {active === 'Dashboard' ? (
            <>
              <section className="welcome">
                <div>
                  <h1>Welcome, {user.first_name}!</h1>
                  <p>Your academic journey starts here.</p>
                </div>
                <GraduationCap size={85} />
              </section>

              <div className="cards">
                {menu.filter(item => item.label !== 'Dashboard').map(({ label, icon: Icon }) => (
                  <button
                    className="feature-card"
                    key={label}
                    onClick={() => setActive(label)}
                  >
                    <div className="card-icon"><Icon size={26} /></div>
                    <h3>{label}</h3>
                    <p>Open module</p>
                  </button>
                ))}
              </div>
            </>
          ) : (
            (['TEACHER', 'ACADEMIC_COORDINATOR', 'SCHOOL_ADMIN'].includes(role)
  && ['Assignments', 'Attendance', 'AI Content', 'Chapter Overrides'].includes(active)
  || (role === 'SCHOOL_ADMIN'
  && ['Users', 'Student Enrolments', 'Teacher Allocations'].includes(active))
  ? <FacultyWorkspace name={active} />
  : (role === 'PARENT' && ['My Children', 'Results', 'Attendance'].includes(active) ? <ParentPortal /> : (role === 'CONTENT_REVIEWER' && ['Content Reviews', 'AI Videos'].includes(active) ? <VideoReview /> : <ModuleView name={active} />)))
          )}
        </div>
      </main>
    </div>
  )
}

export default App






