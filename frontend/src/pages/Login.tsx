
import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import '../App.css'

type UserRole = 'Student' | 'Parent' | 'Teacher' | 'Admin'

interface User {
  id: string
  name: string
  email: string
  role: string
}

interface LoginResponse {
  success: boolean
  message: string
  token?: string
  user?: User
}

function Login() {
  const navigate = useNavigate()

  const [role, setRole] = useState<UserRole>('Student')
  const [showPassword, setShowPassword] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [rememberMe, setRememberMe] = useState(false)
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(false)

  // LOGIN FUNCTION
  const handleLogin = async (
    event: FormEvent<HTMLFormElement>
  ) => {
    event.preventDefault()
    setMessage('')

    if (!email.trim() || !password) {
      setMessage('Please enter your email and password.')
      return
    }

    try {
      setLoading(true)

      // Connect with AVORA Backend
      const response = await fetch(
        'http://localhost:5000/api/auth/login',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            email: email.trim(),
            password,
          }),
        }
      )

      const data: LoginResponse = await response.json()

      // Check login response
      if (
        !response.ok ||
        !data.success ||
        !data.token ||
        !data.user
      ) {
        setMessage(
          data.message || 'Login failed. Please try again.'
        )
        return
      }

      // Check selected role
      if (data.user.role !== role.toUpperCase()) {
        setMessage(
          `Your account belongs to ${data.user.role}. Please select the correct role.`
        )
        return
      }

      // Clear previous session
      localStorage.removeItem('avora_token')
      localStorage.removeItem('avora_user')

      sessionStorage.removeItem('avora_token')
      sessionStorage.removeItem('avora_user')

      // Save login details
      const storage = rememberMe
        ? localStorage
        : sessionStorage

      storage.setItem('avora_token', data.token)
      storage.setItem(
        'avora_user',
        JSON.stringify(data.user)
      )

      console.log('AVORA Login Successful')
      console.log('Logged-in User:', data.user)

      // Navigate to Dashboard
      navigate('/dashboard')

    } catch (error) {
      console.error('Login error:', error)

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

      {/* NAVBAR */}
      <nav className="navbar">

        <Link className="brand" to="/">
          <span className="brand-icon">A</span>
          <span>
            AVORA<span className="brand-dot">.</span>
          </span>
        </Link>

        <div className="nav-right">
          <span>New to AVORA?</span>
          <Link to="/register">Get Started</Link>
        </div>

      </nav>

      {/* LOGIN CONTAINER */}
      <section className="login-container">

        {/* LEFT WELCOME SECTION */}
        <div className="welcome-section">

          <div className="welcome-badge">
            <span className="status-dot"></span>
            YOUR LEARNING JOURNEY STARTS HERE
          </div>

          <h1>
            Unlock Your
            <br />
            <span>Potential.</span>
            <br />
            Shape Your Future.
          </h1>

          <p className="welcome-description">
            One platform. Endless possibilities.
            Experience smarter learning with AVORA.
          </p>

          <div className="feature-list">

            <div className="feature-item">
              <span className="feature-icon">✦</span>
              <div>
                <strong>Smart Learning</strong>
                <small>
                  Personalized learning experiences
                </small>
              </div>
            </div>

            <div className="feature-item">
              <span className="feature-icon">◈</span>
              <div>
                <strong>AI-Powered Education</strong>
                <small>
                  Learn with intelligent assistance
                </small>
              </div>
            </div>

            <div className="feature-item">
              <span className="feature-icon">↗</span>
              <div>
                <strong>Track Your Growth</strong>
                <small>
                  Measure progress and achieve more
                </small>
              </div>
            </div>

          </div>

          <div className="welcome-footer">
            <span className="footer-line"></span>
            <span>LEARN SMARTER. RISE HIGHER.</span>
          </div>

        </div>

        {/* RIGHT LOGIN CARD */}
        <div className="login-card" id="login-form">

          <div className="card-heading">

            <div className="card-logo">A</div>

            <span className="secure-label">
              ✦ SECURE ACCESS
            </span>

          </div>

          <h2>Welcome back!</h2>

          <p className="card-description">
            Sign in to continue your learning journey.
          </p>

          {/* ROLE SELECTION */}
          <label className="field-label">
            I AM A
          </label>

          <div className="role-selector">

            {(
              ['Student', 'Parent', 'Teacher', 'Admin'] as UserRole[]
            ).map((item) => (

              <button
                type="button"
                key={item}
                className={
                  role === item
                    ? 'role-button active'
                    : 'role-button'
                }
                onClick={() => {
                  setRole(item)
                  setMessage('')
                }}
              >
                {item}
              </button>

            ))}

          </div>

          {/* LOGIN FORM */}
          <form onSubmit={handleLogin}>

            {/* EMAIL */}
            <label
              className="field-label"
              htmlFor="email"
            >
              EMAIL ADDRESS
            </label>

            <input
              id="email"
              type="email"
              placeholder="Enter your email address"
              value={email}
              onChange={(event) =>
                setEmail(event.target.value)
              }
              autoComplete="email"
              required
            />

            {/* PASSWORD HEADING */}
            <div className="password-heading">

              <label
                className="field-label"
                htmlFor="password"
              >
                PASSWORD
              </label>

              <a href="#login-form">
                Forgot password?
              </a>

            </div>

            {/* PASSWORD INPUT */}
            <div className="password-input">

              <input
                id="password"
                type={showPassword ? 'text' : 'password'}
                placeholder="Enter your password"
                value={password}
                onChange={(event) =>
                  setPassword(event.target.value)
                }
                autoComplete="current-password"
                required
              />

              <button
                type="button"
                className="show-password"
                onClick={() =>
                  setShowPassword(!showPassword)
                }
              >
                {showPassword ? 'Hide' : 'Show'}
              </button>

            </div>

            {/* REMEMBER ME */}
            <label className="remember-option">

              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(event) =>
                  setRememberMe(event.target.checked)
                }
              />

              <span>Remember me</span>

            </label>

            {/* SIGN IN BUTTON */}
            <button
              type="submit"
              className="login-button"
              disabled={loading}
            >
              {loading ? 'Signing In...' : 'Sign In'}

              {!loading && <span>→</span>}

            </button>

            {/* ERROR MESSAGE */}
            {message && (
              <p
                className="login-message"
                role="status"
              >
                {message}
              </p>
            )}

          </form>

          {/* SUPPORT */}
          <div className="card-bottom">

            <span>Need assistance?</span>

            <a href="mailto:support@avora.example">
              Contact Support
            </a>

          </div>

        </div>

      </section>

      {/* FOOTER */}
      <footer className="page-footer">

        <span>
          © 2026 AVORA. All rights reserved.
        </span>

        <span>
          Designed for a smarter tomorrow ✦
        </span>

      </footer>

    </main>
  )
}

export default Login
