import { GlassCard, PageHeader } from '@/components/ui'
import { getInitials } from '@/lib/utils'
import type { User } from '@/types'

export interface PatientDetailsSectionProps {
  currentUser: User | null
}

export function PatientDetailsSection({ currentUser }: PatientDetailsSectionProps) {
  const initials = getInitials(currentUser?.full_name, 'PT')

  return (
    <div className="page-wrap">
      <PageHeader title="My details" />
      <GlassCard hoverEffect className="details-card">
        <span className="avatar profile-avatar">{initials}</span>
        <div>
          <h2>{currentUser?.full_name || 'Account'}</h2>
          {currentUser?.email && <p>{currentUser.email}</p>}
          {currentUser?.role && (
            <p className="details-role-label">{currentUser.role} account</p>
          )}
        </div>
      </GlassCard>
    </div>
  )
}
