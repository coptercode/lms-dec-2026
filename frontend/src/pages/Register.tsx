
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import '../App.css'

type RegisterRole = 'STUDENT' | 'PARENT' | 'TEACHER'

interface RegisterResponse {
  success: boolean
  message: string
  user?: {
    id: string
    name: string
    email: string
    role: string
  }
}

function Register() {
  const navigate = useNavigate()

  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [role, setRole] = useState<RegisterRole>('STUDENT')
  const [showPassword, setShowPassword] = useState(false)
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(false)

  const handleRegister = async (
    event: React.FormEvent<HTMLFormElement>
  ) => {
    event.preventDefault()
    setMessage('')

    if (name.trim().length < 2) {
      setMessage('Please enter your full name.')
      return
    }

    if (password.length < 8) {
      setMessage('Password must contain at least 8 characters.')
      return
    }

    if (password !== confirmPassword) {
      setMessage('Passwords do not match.')
      return
    }

    try {
      setLoading(true)

      const response = await fetch(
        'http://localhost:5000/api/auth/register',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            name: name.trim(),
            email: email.trim(),
            password,
            role,
          }),
        }
      )

      const data: RegisterResponse = await response.json()

      if (!response.ok || !data.success) {
        setMessage(data.message || 'Registration failed.')
        return
      }

      setMessage('Account created successfully! Redirecting to login...')

      setTimeout(() => {
        navigate('/')
      }, 1500)

    } catch (error) {
      console.error('Registration error:', error)
      setMessage(
        'Unable to connect to AVORA server. Please check your backend.'
      )
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="login-page">
      <div className="glow glow-one"></div>
      <div className="glow glow-two"></div>

      <nav className="navbar">
        <Link className="brand" to="/">
          <span className="brand-icon">A</span>
          <span>AVORA<span className="brand-dot">.</span></span>
        </Link>

        <div className="nav-right">
          <span>Already registered?</span>
          <Link to="/">Sign In</Link>
        </div>
      </nav>

      <section className="login-container">
        <div className="welcome-section">
          <div className="welcome-badge">
            <span className="status-dot"></span>
            JOIN THE AVORA LEARNING COMMUNITY
          </div>

          <h1>
            Begin Your
            <br />
            <span>Journey.</span>
            <br />
            Build Your Future.
          </h1>

          <p className="welcome-description">
            Create your AVORA account and experience
            smarter, personalized learning.
          </p>

          <div className="feature-list">
            <div className="feature-item">
              <span className="feature-icon">✦</span>
              <div>
                <strong>Learn Smarter</strong>
                <small>Personalized education experience</small>
              </div>
            </div>

            <div className="feature-item">
              <span className="feature-icon">◈</span>
              <div>
                <strong>Explore Knowledge</strong>
                <small>Discover new learning opportunities</small>
              </div>
            </div>

            <div className="feature-item">
              <span className="feature-icon">↗</span>
              <div>
                <strong>Grow Every Day</strong>
                <small>Track your learning progress</small>
              </div>
            </div>
          </div>

          <div className="welcome-footer">
            <span className="footer-line"></span>
            <span>LEARN SMARTER. RISE HIGHER.</span>
          </div>
        </div>

        <div className="login-card">
          <div className="card-heading">
            <div className="card-logo">A</div>
            <span className="secure-label">✦ CREATE ACCOUNT</span>
          </div>

          <h2>Create Account</h2>

          <p className="card-description">
            Join AVORA and start learning today.
          </p>

          <form onSubmit={handleRegister}>
            <label className="field-label" htmlFor="name">
              FULL NAME
            </label>

            <input
              id="name"
              type="text"
              placeholder="Enter your full name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              autoComplete="name"
              required
            />

            <label className="field-label" htmlFor="register-email">
              EMAIL ADDRESS
            </label>

            <input
              id="register-email"
              type="email"
              placeholder="Enter your email address"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              autoComplete="email"
              required
            />

            <label className="field-label" htmlFor="register-role">
              REGISTER AS
            </label>

            <select
              id="register-role"
              value={role}
              onChange={(event) =>
                setRole(event.target.value as RegisterRole)
              }
            >
              <option value="STUDENT">Student</option>
              <option value="PARENT">Parent</option>
              <option value="TEACHER">Teacher</option>
            </select>

            <label className="field-label" htmlFor="register-password">
              PASSWORD
            </label>

            <div className="password-input">
              <input
                id="register-password"
                type={showPassword ? 'text' : 'password'}
                placeholder="Minimum 8 characters"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="new-password"
                required
              />

              <button
                type="button"
                className="show-password"
                onClick={() => setShowPassword(!showPassword)}
              >
                {showPassword ? 'Hide' : 'Show'}
              </button>
            </div>

            <label className="field-label" htmlFor="confirm-password">
              CONFIRM PASSWORD
            </label>

            <input
              id="confirm-password"
              type="password"
              placeholder="Re-enter your password"
              value={confirmPassword}
              onChange={(event) =>
                setConfirmPassword(event.target.value)
              }
              autoComplete="new-password"
              required
            />

            <button
              type="submit"
              className="login-button"
              disabled={loading}
            >
              {loading ? 'Creating Account...' : 'Create Account'}
              {!loading && <span>→</span>}
            </button>

            {message && (
              <p className="login-message" role="status">
                {message}
              </p>
            )}
          </form>

          <div className="card-bottom">
            <span>Already have an account?</span>
            <Link to="/">Sign In</Link>
          </div>
        </div>
      </section>

      <footer className="page-footer">
        <span>© 2026 AVORA. All rights reserved.</span>
        <span>Designed for a smarter tomorrow ✦</span>
      </footer>
    </main>
  )
}

export default Register
