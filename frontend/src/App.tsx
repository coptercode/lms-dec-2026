import { Routes, Route, Navigate, useNavigate } from 'react-router-dom'

import Login from './pages/Login'
import Register from './pages/Register'
import Courses from './pages/Courses'
import Dashboard from './Dashboard'

function ProtectedDashboard() {
  const navigate = useNavigate()

  const token =
    localStorage.getItem('avora_token') ||
    sessionStorage.getItem('avora_token')

  const handleLogout = () => {
    localStorage.removeItem('avora_token')
    localStorage.removeItem('avora_user')
    sessionStorage.removeItem('avora_token')
    sessionStorage.removeItem('avora_user')

    navigate('/')
  }

  if (!token) {
    return <Navigate to="/" replace />
  }

  return <Dashboard onLogout={handleLogout} />
}

function ProtectedCourses() {
  const token =
    localStorage.getItem('avora_token') ||
    sessionStorage.getItem('avora_token')

  if (!token) {
    return <Navigate to="/" replace />
  }

  return <Courses />
}

function App() {
  return (
    <Routes>
      <Route path="/" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/dashboard" element={<ProtectedDashboard />} />
      <Route path="/courses" element={<ProtectedCourses />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

export default App