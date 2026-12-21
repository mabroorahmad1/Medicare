import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Clock3, Plus } from 'lucide-react'
import { AlertBanner, GlassCard, PageHeader, SegmentedTabs, Status } from '@/components/ui'
import { formatAppointmentStatus } from '@/lib/utils'
import type { Appointment } from '@/types'

export interface AppointmentsListSectionProps {
  appointments: Appointment[]
  onCancel: (id: string, reason?: string) => Promise<void>
}

export function AppointmentsListSection({ appointments, onCancel }: AppointmentsListSectionProps) {
  const [filter, setFilter] = useState<'all' | 'upcoming' | 'past'>('all')
  const [cancellingId, setCancellingId] = useState<string | null>(null)
  const [cancelError, setCancelError] = useState<string | null>(null)

  const [nowMs] = useState(() => Date.now())
  const activeStatuses = ['confirmed', 'arrived', 'in_consultation']

  const upcoming = appointments.filter(
    (app) => activeStatuses.includes(app.status) && new Date(app.start_utc).getTime() >= nowMs
  )
  const past = appointments.filter(
    (app) => !activeStatuses.includes(app.status) || new Date(app.start_utc).getTime() < nowMs
  )

  const displayedList =
    filter === 'upcoming' ? upcoming : filter === 'past' ? past : appointments

  const handleCancelClick = async (appointmentId: string) => {
    setCancelError(null)
    setCancellingId(appointmentId)
    try {
      await onCancel(appointmentId, 'Patient requested cancellation')
    } catch (err) {
      setCancelError(err instanceof Error ? err.message : 'Unable to cancel appointment.')
    } finally {
      setCancellingId(null)
    }
  }

  return (
    <div className="page-wrap">
      <PageHeader
        title="My appointments"
        action={
          <Link className="button-primary" to="/book">
            <Plus size={16} /> Book a visit
          </Link>
        }
      />

      <div className="tab-filters-row">
        <SegmentedTabs
          tabs={[
            { id: 'all', label: 'All', count: appointments.length },
            { id: 'upcoming', label: 'Upcoming', count: upcoming.length },
            { id: 'past', label: 'Past visits', count: past.length },
          ]}
          active={filter}
          onChange={(id) => setFilter(id as 'all' | 'upcoming' | 'past')}
        />
      </div>

      {cancelError && (
        <AlertBanner variant="error" onDismiss={() => setCancelError(null)} className="mt-16">
          {cancelError}
        </AlertBanner>
      )}

      <div className="appointments-list-container">
        {displayedList.length === 0 ? (
          <GlassCard className="empty-state-card">
            <p className="empty-state-text">
              No appointments found in this category.
            </p>
          </GlassCard>
        ) : (
          <div className="visit-list">
            {displayedList.map((appointment) => {
              const startDate = new Date(appointment.start_utc)
              const dayNumber = String(startDate.getDate()).padStart(2, '0')
              const monthStr = startDate.toLocaleDateString('en-US', { month: 'short' }).toUpperCase()
              const weekdayTime = startDate.toLocaleDateString('en-US', {
                weekday: 'long',
                hour: '2-digit',
                minute: '2-digit',
                hour12: true,
              })

              const canCancel = appointment.status === 'confirmed' && new Date(appointment.start_utc).getTime() > nowMs

              return (
                <GlassCard key={appointment.id} hoverEffect className="appointment-card">
                  <div className="appointment-date-block">
                    <strong className="tabular-nums">{dayNumber}</strong>
                    <span>{monthStr}</span>
                  </div>
                  <div className="appointment-detail">
                    <Status>{formatAppointmentStatus(appointment.status)}</Status>
                    <h3>{appointment.service_snapshot.name}</h3>
                    <p>
                      {appointment.customer_snapshot.name} · {weekdayTime}
                    </p>
                    <span className="appointment-meta">
                      <Clock3 size={14} /> {appointment.service_snapshot.duration_minutes} minutes
                    </span>
                  </div>
                  {canCancel && (
                    <button
                      type="button"
                      className="button-quiet"
                      disabled={cancellingId === appointment.id}
                      onClick={() => handleCancelClick(appointment.id)}
                    >
                      {cancellingId === appointment.id ? 'Cancelling…' : 'Cancel'}
                    </button>
                  )}
                </GlassCard>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
