import { useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertBanner, Button, GlassCard, Modal, Status } from '@/components/ui'
import { formatAppointmentStatus } from '@/lib/utils'
import type { Appointment, Provider, User } from '@/types'

export interface ScheduleTableProps {
  appointments: Appointment[]
  providers: Provider[]
  compact?: boolean
  currentUser?: User | null
  onStatusChange?: (appointmentId: string, newStatus: string, version: number, reason?: string) => Promise<void>
}

export function ScheduleTable({
  appointments,
  providers,
  compact = false,
  currentUser,
  onStatusChange,
}: ScheduleTableProps) {
  const [filterProviderId, setFilterProviderId] = useState<string>('all')
  const [filterStatus, setFilterStatus] = useState<string>('all')
  const [query, setQuery] = useState('')
  const [updatingId, setUpdatingId] = useState<string | null>(null)
  const [cancelModalAppointment, setCancelModalAppointment] = useState<Appointment | null>(null)
  const [cancelReason, setCancelReason] = useState('')
  const [actionError, setActionError] = useState<string | null>(null)

  const filtered = appointments.filter((app) => {
    const matchesDoc = filterProviderId === 'all' || app.provider_id === filterProviderId
    const matchesStatus = filterStatus === 'all' || app.status === filterStatus
    const q = query.toLowerCase().trim()
    const matchesQuery =
      !q ||
      app.customer_snapshot.name.toLowerCase().includes(q) ||
      app.customer_snapshot.email.toLowerCase().includes(q) ||
      app.service_snapshot.name.toLowerCase().includes(q)
    return matchesDoc && matchesStatus && matchesQuery
  })

  const handleTransition = async (app: Appointment, newStatus: string) => {
    if (!onStatusChange) return
    if (newStatus === 'cancelled_by_admin') {
      setCancelModalAppointment(app)
      setCancelReason('')
      return
    }

    setActionError(null)
    setUpdatingId(app.id)
    try {
      await onStatusChange(app.id, newStatus, app.version)
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Status transition failed.')
    } finally {
      setUpdatingId(null)
    }
  }

  const confirmAdminCancel = async () => {
    if (!cancelModalAppointment || !onStatusChange) return
    if (!cancelReason.trim()) {
      setActionError('Cancellation reason is required by business rules.')
      return
    }

    setActionError(null)
    setUpdatingId(cancelModalAppointment.id)
    try {
      await onStatusChange(
        cancelModalAppointment.id,
        'cancelled_by_admin',
        cancelModalAppointment.version,
        cancelReason
      )
      setCancelModalAppointment(null)
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Cancellation failed.')
    } finally {
      setUpdatingId(null)
    }
  }

  const formatAdminStatus = (s: Appointment['status']) => {
    if (s === 'cancelled_by_customer') return 'Cancelled (Patient)'
    if (s === 'cancelled_by_admin') return 'Cancelled (Admin)'
    return formatAppointmentStatus(s)
  }

  return (
    <GlassCard hoverEffect className="schedule-panel">
      <div className="schedule-heading">
        <h2>{compact ? "Today’s schedule" : currentUser?.role === 'staff' ? 'My appointments' : 'All appointments'}</h2>
        <div className="admin-filters">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Find patient or service"
            aria-label="Find patient"
          />
          {currentUser?.role !== 'staff' && (
            <select
              aria-label="Filter practitioner"
              value={filterProviderId}
              onChange={(e) => setFilterProviderId(e.target.value)}
            >
              <option value="all">All practitioners</option>
              {providers.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.display_name}
                </option>
              ))}
            </select>
          )}
          {!compact && (
            <select
              aria-label="Filter status"
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
            >
              <option value="all">All statuses</option>
              <option value="confirmed">Confirmed</option>
              <option value="arrived">Arrived</option>
              <option value="in_consultation">In consultation</option>
              <option value="completed">Completed</option>
              <option value="no_show">No show</option>
              <option value="cancelled_by_customer">Cancelled by patient</option>
              <option value="cancelled_by_admin">Cancelled by admin</option>
            </select>
          )}
        </div>
      </div>

      {actionError && (
        <div className="schedule-alert-wrap">
          <AlertBanner variant="error" onDismiss={() => setActionError(null)}>
            {actionError}
          </AlertBanner>
        </div>
      )}

      <div className="schedule-table-wrap">
        <table className="schedule-table">
          <thead>
            <tr>
              <th>TIME</th>
              <th>PATIENT</th>
              <th>SERVICE</th>
              <th>PRACTITIONER</th>
              <th>STATUS</th>
              {onStatusChange && <th>ACTIONS</th>}
            </tr>
          </thead>
          <tbody>
            {filtered.map((app) => {
              const startDate = new Date(app.start_utc)
              const timeFormatted = startDate.toLocaleTimeString('en-US', {
                hour: '2-digit',
                minute: '2-digit',
                hour12: false,
              })
              const dateFormatted = startDate.toLocaleDateString('en-US', {
                month: 'short',
                day: 'numeric',
              })
              const docName = providers.find((p) => p.id === app.provider_id)?.display_name || 'Practitioner'
              const isBusy = updatingId === app.id

              return (
                <tr key={app.id}>
                  <td className="table-time">
                    <span className="tabular-nums">{timeFormatted}</span>
                    {!compact && <small className="table-date-sub">{dateFormatted}</small>}
                  </td>
                  <td>
                    <strong>{app.customer_snapshot.name}</strong>
                    <div className="table-email-sub">{app.customer_snapshot.email}</div>
                  </td>
                  <td>{app.service_snapshot.name}</td>
                  <td>{docName}</td>
                  <td>
                    <Status>{formatAdminStatus(app.status)}</Status>
                  </td>
                  {onStatusChange && (
                    <td>
                      {app.status === 'confirmed' && (
                        <div className="table-action-row">
                          <button
                            type="button"
                            className="button-quiet"
                            disabled={isBusy}
                            onClick={() => handleTransition(app, 'arrived')}
                          >
                            Arrived
                          </button>
                          <button
                            type="button"
                            className="button-quiet text-danger"
                            disabled={isBusy}
                            onClick={() => handleTransition(app, 'cancelled_by_admin')}
                          >
                            Cancel
                          </button>
                        </div>
                      )}
                      {app.status === 'arrived' && (
                        <div className="table-action-row">
                          <button
                            type="button"
                            className="button-quiet"
                            disabled={isBusy}
                            onClick={() => handleTransition(app, 'in_consultation')}
                          >
                            In consult
                          </button>
                          <button
                            type="button"
                            className="button-quiet"
                            disabled={isBusy}
                            onClick={() => handleTransition(app, 'no_show')}
                          >
                            No show
                          </button>
                        </div>
                      )}
                      {app.status === 'in_consultation' && (
                        <button
                          type="button"
                          className="button-quiet"
                          disabled={isBusy}
                          onClick={() => handleTransition(app, 'completed')}
                        >
                          Complete
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              )
            })}
          </tbody>
        </table>
        {filtered.length === 0 && <p className="empty-search">No appointments found matching filters.</p>}
      </div>

      {compact && (
        <Link className="schedule-footer" to={currentUser?.role === 'staff' ? '/staff/appointments' : '/admin/appointments'}>
          See all appointments <span>→</span>
        </Link>
      )}

      {cancelModalAppointment && (
        <Modal
          title="Cancel Appointment"
          subtitle="Please state the reason for cancellation. This will be recorded in the audit log and emailed to the patient."
          onClose={() => setCancelModalAppointment(null)}
          size="sm"
        >
          <textarea
            className="glass-input modal-textarea"
            rows={3}
            placeholder="Reason for cancellation"
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
          />
          <div className="ui-modal-actions">
            <Button
              type="button"
              kind="outline"
              onClick={() => setCancelModalAppointment(null)}
            >
              Dismiss
            </Button>
            <Button
              type="button"
              kind="danger"
              onClick={confirmAdminCancel}
            >
              Confirm Cancel
            </Button>
          </div>
        </Modal>
      )}
    </GlassCard>
  )
}
