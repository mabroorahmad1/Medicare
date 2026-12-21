import { lazy, Suspense, useEffect, useState } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { AuthPage } from './pages/AuthPage'
import './App.css'
import { apiClient } from './api/client'
import type { User, UserRole } from './types'

const AdminPage = lazy(() => import('./pages/AdminPage').then((m) => ({ default: m.AdminPage })))
const PatientPage = lazy(() => import('./pages/PatientPage').then((m) => ({ default: m.PatientPage })))

function SessionLoadingScreen({ message = 'Verifying your profile…' }: { message?: string }) {
  return (
    <div className="session-loading-screen">
      <img src="/logo.svg" alt="Medicare" className="session-loading-logo" />
      <div className="ui-loading-pulse" />
      <p className="session-loading-text">{message}</p>
    </div>
  )
}

function clearLocalSession() {
  document.cookie = 'csrf_token=; Max-Age=0; path=/;'
  document.cookie = 'access_token=; Max-Age=0; path=/api/v1;'
  document.cookie = 'access_token=; Max-Age=0; path=/;'
  try {
    localStorage.clear()
    sessionStorage.clear()
  } catch {
    // ignore storage errors
  }
}

function ProtectedRoute({ allow, children }: { allow: UserRole[]; children: React.ReactNode }) {
  const location = useLocation()
  const [state, setState] = useState<'loading' | 'allowed' | 'denied'>('loading')

  useEffect(() => {
    let active = true
    apiClient<User>('/auth/me')
      .then((user) => {
        if (!active) return
        const isValidProfile =
          Boolean(user?.id) &&
          Boolean(user?.email) &&
          user?.is_active === true &&
          Boolean(user?.role) &&
          allow.includes(user.role)

        if (isValidProfile) {
          setState('allowed')
        } else {
          // Unauthorized role or invalid profile attempting URL manipulation -> revoke session and send to login
          void apiClient<void>('/auth/logout', { method: 'POST' }).catch(() => undefined)
          clearLocalSession()
          setState('denied')
        }
      })
      .catch(() => {
        if (active) {
          clearLocalSession()
          setState('denied')
        }
      })
    return () => {
      active = false
    }
  }, [allow, location.pathname])

  if (state === 'loading') {
    return <SessionLoadingScreen />
  }

  if (state === 'denied') {
    return <Navigate to="/login" replace />
  }

  return <>{children}</>
}

const ALLOW_PATIENT: UserRole[] = ['customer', 'patient']
const ALLOW_STAFF: UserRole[] = ['staff']
const ALLOW_ADMIN: UserRole[] = ['admin']

export default function App() {
  return (
    <BrowserRouter>
      <Suspense fallback={<SessionLoadingScreen message="Loading workspace…" />}>
        <Routes>
          <Route path="/" element={<Navigate to="/login" replace />} />
          <Route path="/login" element={<AuthPage key="login" mode="login" />} />
          <Route path="/register" element={<AuthPage key="register" mode="register" />} />
          <Route
            path="/book/*"
            element={
              <ProtectedRoute allow={ALLOW_PATIENT}>
                <PatientPage />
              </ProtectedRoute>
            }
          />
          <Route path="/patient/*" element={<Navigate to="/book" replace />} />
          <Route
            path="/staff/*"
            element={
              <ProtectedRoute allow={ALLOW_STAFF}>
                <AdminPage mode="staff" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/*"
            element={
              <ProtectedRoute allow={ALLOW_ADMIN}>
                <AdminPage mode="admin" />
              </ProtectedRoute>
            }
          />
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  )
}
