
import './App.css'
import { Link } from 'react-router-dom'
type User = {
  id: string
  name: string
  email: string
  role: string
}

type DashboardProps = {
  onLogout: () => void
}

function Dashboard({ onLogout }: DashboardProps) {
  const savedUser =
    localStorage.getItem('avora_user') ||
    sessionStorage.getItem('avora_user')

  let user: User = {
    id: '',
    name: 'Student',
    email: '',
    role: 'STUDENT',
  }

  try {
    if (savedUser) {
      user = { ...user, ...JSON.parse(savedUser) }
    }
  } catch {
    console.error('Unable to read saved user details')
  }

  return (
    <main className="dashboard-page">
      <aside className="dashboard-sidebar">
        <h2 className="dashboard-logo">AVORA<span>.</span></h2>

        <p className="sidebar-label">MENU</p>

        <nav className="dashboard-nav">
          <a className="nav-active" href="#overview">▦ Dashboard</a>
<Link to="/courses">▣ My Courses</Link>
          <a href="#assignments">✎ Assignments</a>
          <a href="#progress">◈ My Progress</a>
          <a href="#assistant">✦ AI Assistant</a>
        </nav>

        <button className="dashboard-logout" onClick={onLogout}>
          ↪ Logout
        </button>
      </aside>

      <section className="dashboard-main" id="overview">
        <header className="dashboard-header">
          <div>
            <p>STUDENT PORTAL</p>
            <h1>Dashboard</h1>
          </div>

          <div className="dashboard-profile">
            <div className="profile-avatar">
              {user.name.charAt(0).toUpperCase()}
            </div>
            <div>
              <strong>{user.name}</strong>
              <small>{user.role}</small>
            </div>
          </div>
        </header>

        <div className="dashboard-welcome">
          <div>
            <p>WELCOME BACK 👋</p>
            <h2>Hello, {user.name}!</h2>
            <span>Your learning journey continues here.</span>
          </div>
          <div className="welcome-symbol">✦</div>
        </div>

        <h2 className="section-heading">Your Learning Overview</h2>

        <div className="dashboard-stats">
          <article className="stat-card">
            <span>▣</span>
            <p>Enrolled Courses</p>
            <h2>0</h2>
          </article>

          <article className="stat-card">
            <span>✎</span>
            <p>Assignments</p>
            <h2>0</h2>
          </article>

          <article className="stat-card">
            <span>◈</span>
            <p>Completed Courses</p>
            <h2>0</h2>
          </article>
        </div>

        <h2 className="section-heading">Quick Access</h2>

        <div className="dashboard-quick">
          <article id="courses">
            <span>📚</span>
            <h3>My Courses</h3>
            <p>Explore your enrolled learning courses.</p>
          </article>

          <article id="assignments">
            <span>📝</span>
            <h3>Assignments</h3>
            <p>View and manage your assignments.</p>
          </article>

          <article id="assistant">
            <span>🤖</span>
            <h3>AI Learning Assistant</h3>
            <p>Get intelligent learning support.</p>
          </article>
        </div>

        <footer className="dashboard-footer">
          © 2026 AVORA. Learn smarter. Rise higher.
        </footer>
      </section>
    </main>
  )
}

export default Dashboard
