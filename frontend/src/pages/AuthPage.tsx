import { useState } from 'react'
import { AlertCircle, CheckCircle2 } from 'lucide-react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { ApiError, apiClient } from '../api/client'

interface AuthUser {
  role: 'customer' | 'admin' | 'staff' | 'patient'
}

interface AuthErrorInfo {
  message: string
  quickFix?: string
}

export function AuthPage({ mode: initialMode }: { mode: 'login' | 'register' }) {
  const [mode, setMode] = useState<'login' | 'register'>(initialMode)
  const [submitting, setSubmitting] = useState(false)
  const [errorInfo, setErrorInfo] = useState<AuthErrorInfo | null>(null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [fullName, setFullName] = useState('')
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()

  const registering = mode === 'register'
  const justLoggedOut = !registering && searchParams.get('logged_out') === 'true'

  function switchMode(newMode: 'login' | 'register') {
    if (mode === newMode) return
    setMode(newMode)
    setErrorInfo(null)
    navigate(newMode === 'register' ? '/register' : '/login', { replace: true })
  }

  async function performLogin(loginEmail: string, loginPassword: string, name?: string) {
    setErrorInfo(null)
    setSubmitting(true)
    try {
      const user = await apiClient<AuthUser>(registering ? '/auth/register' : '/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          ...(registering ? { full_name: name || fullName } : {}),
          email: loginEmail,
          password: loginPassword,
        }),
      })
      const targetRoute =
        user.role === 'admin'
          ? '/admin'
          : user.role === 'staff'
          ? '/staff'
          : '/book'
      navigate(targetRoute, { replace: true })
    } catch (requestError) {
      if (requestError instanceof ApiError) {
        setErrorInfo({
          message: requestError.message,
          quickFix: requestError.quickFix,
        })
      } else {
        setErrorInfo({
          message: 'Please check your connection and retry.',
          quickFix: undefined,
        })
      }
      setSubmitting(false)
    }
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (registering && password !== confirmPassword) {
      setErrorInfo({
        message: 'Passwords do not match.',
        quickFix: 'Please re-enter your password to ensure they match identically.',
      })
      return
    }
    await performLogin(email, password, fullName)
  }

  return (
    <main className="auth-page-wrapper">
      <div className="auth-layout">
        {/* Left Column: Brand, Headline, Reassurance */}
        <section className="auth-brand-section">
          <Link to="/" className="auth-brand-lockup">
            <img
              src="/logo.svg"
              alt="Medicare"
              className="auth-brand-logo"
            />
          </Link>

          <h1 className="auth-headline">
            Guaranteed care,
            <span className="auth-headline-accent">zero double bookings.</span>
          </h1>

          <p className="auth-description">
            A unified Medicare appointment booking platform for modern practices and patients.
            Clear availability, verified slots, zero scheduling friction.
          </p>
        </section>

        {/* Right Column: Floating Auth Card with Segmented Controls */}
        <section className="auth-card-section">
          <div className="auth-card">
            <h2 className="auth-card-title">
              {registering ? 'Get started' : 'Welcome back'}
            </h2>

            {/* Segmented Control Switcher */}
            <div className="auth-segmented-tabs" role="tablist" aria-label="Authentication mode">
              <button
                type="button"
                role="tab"
                aria-selected={!registering}
                className={`auth-tab-btn ${!registering ? 'active' : ''}`}
                onClick={() => switchMode('login')}
              >
                Sign In
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={registering}
                className={`auth-tab-btn ${registering ? 'active' : ''}`}
                onClick={() => switchMode('register')}
              >
                Create Account
              </button>
            </div>

            {justLoggedOut && !errorInfo && (
              <div className="auth-status-card" role="status">
                <CheckCircle2 size={16} className="auth-status-icon" aria-hidden="true" />
                <span className="auth-status-text">You have been signed out securely.</span>
              </div>
            )}

            <form className="auth-form" onSubmit={submit}>
              {registering && (
                <div className="auth-field-group">
                  <label htmlFor="auth-full-name" className="auth-field-label">
                    Full name
                  </label>
                  <input
                    id="auth-full-name"
                    name="full_name"
                    type="text"
                    className="auth-field-input"
                    placeholder="Full name"
                    autoComplete="name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    required
                  />
                </div>
              )}

              <div className="auth-field-group">
                <label htmlFor="auth-email" className="auth-field-label">
                  Email address
                </label>
                <input
                  id="auth-email"
                  name="email"
                  type="email"
                  className="auth-field-input"
                  placeholder="name@domain.com"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>

              <div className="auth-field-group">
                <label htmlFor="auth-password" className="auth-field-label">
                  Password
                </label>
                <input
                  id="auth-password"
                  name="password"
                  type="password"
                  className="auth-field-input"
                  placeholder={registering ? 'At least 8 characters' : 'Enter your password'}
                  autoComplete={registering ? 'new-password' : 'current-password'}
                  minLength={registering ? 8 : 1}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </div>

              {registering && (
                <div className="auth-field-group">
                  <label htmlFor="auth-confirm-password" className="auth-field-label">
                    Confirm password
                  </label>
                  <input
                    id="auth-confirm-password"
                    name="confirm_password"
                    type="password"
                    className="auth-field-input"
                    placeholder="Re-enter your password"
                    autoComplete="new-password"
                    minLength={8}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    required
                  />
                </div>
              )}

              {errorInfo && (
                <div className="auth-error-card" role="alert">
                  <div className="auth-error-body">
                    <AlertCircle size={16} className="auth-error-icon" aria-hidden="true" />
                    <div className="auth-error-content">
                      <p className="auth-error-msg">{errorInfo.message}</p>
                      {errorInfo.quickFix &&
                        errorInfo.quickFix !== errorInfo.message &&
                        !errorInfo.message.toLowerCase().includes('connection') &&
                        !errorInfo.message.toLowerCase().includes('password') &&
                        !errorInfo.quickFix.includes('@') && (
                          <p className="auth-error-quickfix">{errorInfo.quickFix}</p>
                        )}
                    </div>
                  </div>
                </div>
              )}

              <button type="submit" className="auth-submit-btn" disabled={submitting}>
                {submitting
                  ? (registering ? 'Creating account…' : 'Signing in…')
                  : (registering ? 'Create account' : 'Sign in')}
              </button>
            </form>
          </div>
        </section>
      </div>
    </main>
  )
}
