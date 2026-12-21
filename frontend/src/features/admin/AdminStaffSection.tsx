import { useState, useEffect } from 'react'
import { Plus, Shield, UserCheck, UserX, Trash2, KeyRound, ShieldAlert, Clock } from 'lucide-react'
import { AlertBanner, Button, GlassCard, Modal, PageHeader, Field } from '@/components/ui'
import type { User } from '@/types'

export interface AdminStaffSectionProps {
  staffList: User[]
  currentUser: User | null
  onCreateStaff: (data: { email: string; full_name: string; password: string; role?: 'staff' | 'admin' }) => Promise<void>
  onUpdateStaff: (userId: string, data: { full_name?: string; role?: 'staff' | 'admin' | 'patient'; is_active?: boolean; password?: string }) => Promise<void>
  onDeleteStaff: (userId: string) => Promise<void>
}

interface SecurityActionConfirmation {
  type: 'make_admin' | 'deactivate' | 'delete'
  user: User
  title: string
  warningMessage: string
  impactMessage: string
  confirmButtonText: string
  isDestructive: boolean
}

export function AdminStaffSection({
  staffList,
  currentUser,
  onCreateStaff,
  onUpdateStaff,
  onDeleteStaff,
}: AdminStaffSectionProps) {
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [editingStaff, setEditingStaff] = useState<User | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)

  const [securityModal, setSecurityModal] = useState<SecurityActionConfirmation | null>(null)
  const [secondsLeft, setSecondsLeft] = useState<number>(15)

  const [email, setEmail] = useState('')
  const [fullName, setFullName] = useState('')
  const [password, setPassword] = useState('')
  const [role, setRole] = useState<'staff' | 'admin'>('staff')
  const [newPassword, setNewPassword] = useState('')

  useEffect(() => {
    if (!securityModal) return

    const interval = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(interval)
          return 0
        }
        return prev - 1
      })
    }, 1000)

    return () => clearInterval(interval)
  }, [securityModal])

  const openSecurityModal = (modal: SecurityActionConfirmation) => {
    setSecondsLeft(15)
    setSecurityModal(modal)
  }

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault()
    setActionError(null)
    setIsSubmitting(true)
    try {
      await onCreateStaff({
        email: email.trim(),
        full_name: fullName.trim(),
        password: password.trim(),
        role,
      })
      setEmail('')
      setFullName('')
      setPassword('')
      setRole('staff')
      setShowCreateModal(false)
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to create staff account.')
    } finally {
      setIsSubmitting(false)
    }
  }

  const requestToggleActive = (user: User) => {
    if (user.id === currentUser?.id) {
      setActionError('You cannot deactivate your own active administrator account.')
      return
    }
    setActionError(null)

    if (user.is_active) {
      openSecurityModal({
        type: 'deactivate',
        user,
        title: 'Deactivate Staff Account',
        warningMessage: `Are you sure you want to deactivate ${user.full_name}'s staff account?`,
        impactMessage: 'Deactivated staff will immediately lose access to the appointment calendar, patient records, and practice scheduling.',
        confirmButtonText: 'Approve Deactivation',
        isDestructive: true,
      })
    } else {
      onUpdateStaff(user.id, { is_active: true }).catch((err) =>
        setActionError(err instanceof Error ? err.message : 'Failed to activate staff account.')
      )
    }
  }

  const requestRoleToggle = (user: User) => {
    if (user.id === currentUser?.id) {
      setActionError('You cannot change the role of your own administrator account.')
      return
    }
    setActionError(null)

    if (user.role === 'staff') {
      openSecurityModal({
        type: 'make_admin',
        user,
        title: 'Grant Administrator Access',
        warningMessage: `Are you sure you want to elevate ${user.full_name} to Practice Administrator?`,
        impactMessage: 'Administrators have full administrative authority over patient records, staff accounts, service configurations, and security credentials.',
        confirmButtonText: 'Approve Administrator Role',
        isDestructive: false,
      })
    } else {
      onUpdateStaff(user.id, { role: 'staff' }).catch((err) =>
        setActionError(err instanceof Error ? err.message : 'Failed to update staff role.')
      )
    }
  }

  const requestDelete = (user: User) => {
    if (user.id === currentUser?.id) {
      setActionError('You cannot delete your own active administrator account.')
      return
    }
    setActionError(null)

    openSecurityModal({
      type: 'delete',
      user,
      title: 'Permanently Delete Staff Account',
      warningMessage: `Are you sure you want to permanently delete ${user.full_name} (${user.email})?`,
      impactMessage: 'This permanently removes the staff account, privileges, and login credentials. This action cannot be reversed.',
      confirmButtonText: 'Approve Permanent Deletion',
      isDestructive: true,
    })
  }

  const confirmSecurityAction = async () => {
    if (!securityModal || secondsLeft > 0) return
    setIsSubmitting(true)
    setActionError(null)

    try {
      if (securityModal.type === 'deactivate') {
        await onUpdateStaff(securityModal.user.id, { is_active: false })
      } else if (securityModal.type === 'make_admin') {
        await onUpdateStaff(securityModal.user.id, { role: 'admin' })
      } else if (securityModal.type === 'delete') {
        await onDeleteStaff(securityModal.user.id)
      }
      setSecurityModal(null)
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Action failed.')
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!editingStaff || !newPassword.trim()) return
    setActionError(null)
    setIsSubmitting(true)
    try {
      await onUpdateStaff(editingStaff.id, { password: newPassword.trim() })
      setNewPassword('')
      setEditingStaff(null)
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to update staff password.')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="page-wrap admin-page">
      <PageHeader
        title="Staff team and access control"
        action={
          <Button onClick={() => setShowCreateModal(true)}>
            <Plus size={16} /> Add staff member
          </Button>
        }
      />

      <div className="admin-date-line">
        <strong>Authorized personnel</strong>
        <span className="tabular-nums">
          {staffList.length} staff member{staffList.length === 1 ? '' : 's'}
        </span>
      </div>

      {actionError && !showCreateModal && !editingStaff && !securityModal && (
        <AlertBanner variant="error" onDismiss={() => setActionError(null)} className="mb-16">
          {actionError}
        </AlertBanner>
      )}

      <div className="staff-cards-grid">
        {staffList.map((member) => {
          const isSelf = member.id === currentUser?.id
          return (
            <GlassCard key={member.id} hoverEffect className="admin-item-card staff-member-card">
              <div className="admin-item-card-top">
                <div>
                  <h2 className="admin-item-title">
                    {member.full_name} {isSelf && <small className="staff-self-tag">(You)</small>}
                  </h2>
                  <div className="staff-email-text">{member.email}</div>
                </div>
                <span className={`staff-role-badge role-${member.role}`}>
                  {member.role}
                </span>
              </div>

              <div className="staff-status-line">
                <span className="staff-status-indicator">
                  {member.is_active ? (
                    <>
                      <UserCheck size={14} className="text-success" /> Active account
                    </>
                  ) : (
                    <>
                      <UserX size={14} className="text-danger" /> Deactivated
                    </>
                  )}
                </span>
                <span>·</span>
                <span className="tabular-nums">
                  Added {new Date(member.created_at).toLocaleDateString()}
                </span>
              </div>

              <div className="staff-actions-row">
                {!isSelf && (
                  <>
                    <Button
                      type="button"
                      kind="outline"
                      size="sm"
                      onClick={() => requestToggleActive(member)}
                    >
                      {member.is_active ? 'Deactivate' : 'Activate'}
                    </Button>
                    <Button
                      type="button"
                      kind="outline"
                      size="sm"
                      onClick={() => requestRoleToggle(member)}
                      title="Toggle admin or staff role"
                    >
                      <Shield size={12} />
                      <span>Make {member.role === 'admin' ? 'Staff' : 'Admin'}</span>
                    </Button>
                  </>
                )}
                <Button
                  type="button"
                  kind="outline"
                  size="sm"
                  onClick={() => {
                    setEditingStaff(member)
                    setNewPassword('')
                  }}
                >
                  <KeyRound size={12} />
                  <span>Password</span>
                </Button>
                {!isSelf && (
                  <Button
                    type="button"
                    kind="outline"
                    size="sm"
                    className="text-danger"
                    onClick={() => requestDelete(member)}
                    title="Delete staff member"
                    aria-label={`Delete ${member.full_name}`}
                  >
                    <Trash2 size={12} />
                  </Button>
                )}
              </div>
            </GlassCard>
          )
        })}
      </div>

      {securityModal && (
        <Modal
          title={securityModal.title}
          subtitle="Security & Access Control Verification"
          onClose={() => setSecurityModal(null)}
        >
          <div className="ui-modal-form">
            {actionError && <AlertBanner variant="error">{actionError}</AlertBanner>}

            <div className="modal-staff-preview">
              <div className="modal-staff-preview-name">{securityModal.user.full_name}</div>
              <div className="modal-staff-preview-sub">
                {securityModal.user.email} · Current Role: <strong>{securityModal.user.role}</strong>
              </div>
            </div>

            <p className="modal-body-copy">{securityModal.warningMessage}</p>
            <div className={`security-impact-box ${securityModal.isDestructive ? 'impact-danger' : 'impact-warn'}`}>
              <ShieldAlert size={16} className="security-impact-icon" />
              <span>{securityModal.impactMessage}</span>
            </div>

            <div className={`security-countdown-banner ${secondsLeft === 0 ? 'countdown-ready' : ''}`}>
              <Clock size={16} />
              <div>
                {secondsLeft > 0 ? (
                  <span>
                    Mandatory safety countdown: <strong className="tabular-nums">{secondsLeft}s</strong> remaining before approval unlocks.
                  </span>
                ) : (
                  <strong>Safety countdown complete. You may now approve this action.</strong>
                )}
              </div>
            </div>

            <div className="ui-modal-actions">
              <Button
                type="button"
                kind="outline"
                onClick={() => setSecurityModal(null)}
                disabled={isSubmitting}
              >
                Cancel
              </Button>
              <Button
                type="button"
                kind={securityModal.isDestructive ? 'danger' : 'primary'}
                onClick={confirmSecurityAction}
                disabled={secondsLeft > 0 || isSubmitting}
              >
                {secondsLeft > 0 ? `Approve (${secondsLeft}s)` : isSubmitting ? 'Processing…' : 'Approve'}
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {showCreateModal && (
        <Modal
          title="Create staff account"
          onClose={() => setShowCreateModal(false)}
        >
          <form onSubmit={handleCreate} className="ui-modal-form">
            {actionError && <AlertBanner variant="error">{actionError}</AlertBanner>}

            <Field
              name="full_name"
              label="Full name"
              placeholder="Staff member full name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              required
            />
            <Field
              name="email"
              label="Email address"
              type="email"
              placeholder="name@domain.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
            <Field
              name="password"
              label="Password (min 8 characters)"
              type="password"
              placeholder="Create secure password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              minLength={8}
              required
            />
            <label className="form-field">
              <span className="field-label">Role access</span>
              <select
                className="glass-input"
                value={role}
                onChange={(e) => setRole(e.target.value as 'staff' | 'admin')}
              >
                <option value="staff">Staff (Appointments, Check-in, Schedules)</option>
                <option value="admin">Administrator (Full Access & Staff Management)</option>
              </select>
            </label>

            <div className="ui-modal-actions">
              <Button type="button" kind="outline" onClick={() => setShowCreateModal(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting ? 'Saving…' : 'Create account'}
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {editingStaff && (
        <Modal
          title="Reset password"
          subtitle={`Set a new password for ${editingStaff.full_name}`}
          onClose={() => setEditingStaff(null)}
          size="sm"
        >
          <form onSubmit={handleUpdatePassword} className="ui-modal-form">
            {actionError && <AlertBanner variant="error">{actionError}</AlertBanner>}

            <Field
              name="new_password"
              label="New password (min 8 characters)"
              type="password"
              placeholder="Enter new password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              minLength={8}
              required
            />
            <div className="ui-modal-actions">
              <Button type="button" kind="outline" onClick={() => setEditingStaff(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting ? 'Updating…' : 'Save new password'}
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  )
}
