import {
  useEffect,
  useState,
  type ButtonHTMLAttributes,
  type HTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
} from 'react'
import { AlertCircle, CheckCircle2, Info, LogOut, Menu, X } from 'lucide-react'
import { Link, NavLink, useNavigate } from 'react-router-dom'
import { apiClient } from '../api/client'
import { cn, getInitials } from '@/lib/utils'
import type { User } from '@/types'

export interface ToolbarLink {
  label: string
  to: string
  icon?: ReactNode
}

export interface MainToolbarProps {
  home: string
  links: ToolbarLink[]
  currentUser?: User | null
}

export function MainToolbar({
  home,
  links,
  currentUser,
}: MainToolbarProps) {
  const navigate = useNavigate()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)

  async function logout() {
    setMobileMenuOpen(false)
    try {
      await apiClient<void>('/auth/logout', { method: 'POST' })
    } catch {
      // Proceed with local cleanup even if network fails
    } finally {
      document.cookie = 'csrf_token=; Max-Age=0; path=/;'
      document.cookie = 'access_token=; Max-Age=0; path=/api/v1;'
      document.cookie = 'access_token=; Max-Age=0; path=/;'
      try {
        localStorage.clear()
        sessionStorage.clear()
      } catch {
        // ignore storage errors
      }
      navigate('/login?logged_out=true', { replace: true })
    }
  }

  const initials = getInitials(currentUser?.full_name, 'AC')

  return (
    <header className="main-toolbar top-navigation-bar">
      <div className="toolbar-brand-cluster">
        <Link
          to={home}
          className="brand-lockup toolbar-brand"
          aria-label="Medicare Home"
          onClick={() => setMobileMenuOpen(false)}
        >
          <img
            src="/landscape-logo.svg"
            alt="Medicare"
            className="toolbar-landscape-logo"
          />
        </Link>
      </div>

      <nav className="toolbar-nav-links" aria-label="Main navigation">
        {links.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === home}
            className="toolbar-nav-item"
          >
            {item.icon && <span className="toolbar-nav-icon">{item.icon}</span>}
            <span>{item.label}</span>
          </NavLink>
        ))}
      </nav>

      <div className="toolbar-actions">
        <div className="toolbar-user-chip">
          <span className="avatar avatar-user toolbar-avatar">{initials}</span>
          <div className="toolbar-user-meta">
            <strong>{currentUser?.full_name || 'Account'}</strong>
            {currentUser?.email && <small>{currentUser.email}</small>}
          </div>
        </div>

        <button className="toolbar-logout" type="button" onClick={logout} title="Log out">
          <LogOut size={15} />
          <span>Logout</span>
        </button>

        <button
          type="button"
          className="toolbar-mobile-toggle"
          onClick={() => setMobileMenuOpen((prev) => !prev)}
          aria-expanded={mobileMenuOpen}
          aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
        >
          {mobileMenuOpen ? <X size={20} /> : <Menu size={20} />}
        </button>
      </div>

      {mobileMenuOpen && (
        <div className="toolbar-mobile-dropdown" role="menu">
          <nav className="toolbar-mobile-nav" aria-label="Mobile navigation">
            {links.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === home}
                className="toolbar-mobile-link"
                onClick={() => setMobileMenuOpen(false)}
              >
                {item.icon && <span className="toolbar-nav-icon">{item.icon}</span>}
                <span>{item.label}</span>
              </NavLink>
            ))}
          </nav>

          <div className="toolbar-mobile-footer">
            <div className="toolbar-mobile-user">
              <span className="avatar avatar-user toolbar-avatar">{initials}</span>
              <div className="toolbar-mobile-user-meta">
                <strong>{currentUser?.full_name || 'Account'}</strong>
                {currentUser?.email && <small>{currentUser.email}</small>}
              </div>
            </div>

            <button
              type="button"
              className="toolbar-mobile-logout"
              onClick={logout}
            >
              <LogOut size={15} />
              <span>Logout</span>
            </button>
          </div>
        </div>
      )}
    </header>
  )
}

export function GlassCard({
  children,
  className = '',
  hoverEffect = false,
  interactive = false,
  ...props
}: HTMLAttributes<HTMLDivElement> & {
  hoverEffect?: boolean
  interactive?: boolean
}) {
  return (
    <div
      className={cn(
        'glass-card',
        hoverEffect && 'glass-card-hover',
        interactive && 'glass-card-interactive',
        className
      )}
      {...props}
    >
      {children}
    </div>
  )
}

export function Button({
  children,
  kind = 'primary',
  size = 'md',
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  kind?: 'primary' | 'outline' | 'quiet' | 'danger'
  size?: 'sm' | 'md' | 'lg'
}) {
  return (
    <button className={cn('btn', `btn-${kind}`, `btn-${size}`, className)} {...props}>
      {children}
    </button>
  )
}

export function PageHeader({
  title,
  action,
}: {
  title: string
  action?: ReactNode
}) {
  return (
    <div className="page-header-row">
      <h1 className="header-title">{title}</h1>
      {action && <div className="header-actions">{action}</div>}
    </div>
  )
}

export function Field({
  label,
  className = '',
  ...props
}: InputHTMLAttributes<HTMLInputElement> & {
  label: string
}) {
  return (
    <label className={cn('form-field', className)}>
      <span className="field-label">{label}</span>
      <input className="glass-input" {...props} />
    </label>
  )
}

export function Status({
  children,
}: {
  children: ReactNode
}) {
  const text = String(children).toLowerCase()
  const isCancel = text.includes('cancel')
  const isWarning = text.includes('arriv') || text.includes('wait')
  const isDone = text.includes('complet')
  const variantClass = isCancel
    ? 'status-cancelled'
    : isWarning
    ? 'status-warning'
    : isDone
    ? 'status-completed'
    : 'status-confirmed'

  return (
    <span className={cn('status-badge', variantClass)}>
      {children}
    </span>
  )
}

export function SegmentedTabs<T extends string>({
  tabs,
  active,
  onChange,
}: {
  tabs: Array<{ id: T; label: string; count?: number }>
  active: T
  onChange: (id: T) => void
}) {
  return (
    <div className="segmented-tabs-root" role="tablist">
      {tabs.map((tab) => {
        const isActive = active === tab.id
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            className={cn('segmented-tab-btn', isActive && 'tab-active')}
            onClick={() => onChange(tab.id)}
          >
            <span>{tab.label}</span>
            {tab.count !== undefined && (
              <span className="tab-counter">{tab.count}</span>
            )}
          </button>
        )
      })}
    </div>
  )
}

export function Modal({
  open = true,
  title,
  subtitle,
  onClose,
  size = 'md',
  children,
}: {
  open?: boolean
  title: ReactNode
  subtitle?: ReactNode
  onClose: () => void
  size?: 'sm' | 'md' | 'lg'
  children: ReactNode
}) {
  useEffect(() => {
    if (!open) return
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [open, onClose])

  if (!open) return null

  return (
    <div
      className="ui-modal-backdrop"
      role="dialog"
      aria-modal="true"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <GlassCard className={cn('ui-modal-card', `ui-modal-${size}`)}>
        <div className="ui-modal-header">
          <div className="ui-modal-heading-group">
            <h3 className="ui-modal-title">{title}</h3>
            {subtitle && <div className="ui-modal-subtitle">{subtitle}</div>}
          </div>
          <button
            type="button"
            className="btn-icon-only ui-modal-close"
            onClick={onClose}
            aria-label="Close dialog"
          >
            <X size={18} />
          </button>
        </div>
        <div className="ui-modal-body">{children}</div>
      </GlassCard>
    </div>
  )
}

export function AlertBanner({
  variant = 'error',
  children,
  onDismiss,
  className = '',
}: {
  variant?: 'error' | 'success' | 'warning' | 'info'
  children: ReactNode
  onDismiss?: () => void
  className?: string
}) {
  const Icon =
    variant === 'success'
      ? CheckCircle2
      : variant === 'info'
      ? Info
      : AlertCircle

  return (
    <div
      className={cn('ui-alert-banner', `ui-alert-${variant}`, className)}
      role={variant === 'error' ? 'alert' : 'status'}
    >
      <div className="ui-alert-content">
        <Icon size={16} className="ui-alert-icon" />
        <span>{children}</span>
      </div>
      {onDismiss && (
        <button
          type="button"
          className="btn-icon-only ui-alert-dismiss"
          onClick={onDismiss}
          aria-label="Dismiss notification"
        >
          <X size={14} />
        </button>
      )}
    </div>
  )
}

export function PageSkeleton({ message = 'Loading…' }: { message?: string }) {
  return (
    <div className="clinical-app-shell">
      <header className="main-toolbar top-navigation-bar page-skeleton-toolbar">
        <div className="toolbar-brand-cluster">
          <span className="brand-lockup toolbar-brand">
            <img src="/landscape-logo.svg" alt="Medicare" className="toolbar-landscape-logo" />
          </span>
        </div>
      </header>
      <main className="clinical-page-content page-status-center">
        <div className="page-skeleton-box">
          <div className="ui-loading-pulse" />
          <p>{message}</p>
        </div>
      </main>
    </div>
  )
}

export function PageError({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const isTechnical = /json|response|fetch|syntaxerror|typeerror|failed to execute/i.test(message)
  const cleanMessage = isTechnical ? 'Please check your connection and retry.' : message
  return (
    <div className="clinical-app-shell">
      <header className="main-toolbar top-navigation-bar">
        <div className="toolbar-brand-cluster">
          <Link to="/" className="brand-lockup toolbar-brand">
            <img src="/landscape-logo.svg" alt="Medicare" className="toolbar-landscape-logo" />
          </Link>
        </div>
      </header>
      <main className="clinical-page-content page-status-center">
        <GlassCard className="page-error-card">
          <p className="page-error-message">{cleanMessage}</p>
          {onRetry && (
            <Button kind="outline" size="sm" onClick={onRetry}>
              Retry
            </Button>
          )}
        </GlassCard>
      </main>
    </div>
  )
}
