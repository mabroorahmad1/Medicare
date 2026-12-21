import { useState } from 'react'
import { Trash2 } from 'lucide-react'
import { AlertBanner, Button, GlassCard, PageHeader, Status } from '@/components/ui'
import type { Provider, User } from '@/types'
import type { WeeklyAvailabilityRule, AvailabilityException } from './admin.types'

export interface AdminAvailabilitySectionProps {
  providers: Provider[]
  rules: WeeklyAvailabilityRule[]
  exceptions?: AvailabilityException[]
  currentUser?: User | null
  myProvider?: Provider | null
  onSaveRule: (data: { provider_id: string; weekday: number; start_local: string; end_local: string }) => Promise<void>
  onException: (data: {
    provider_id: string
    date: string
    start_local: string
    end_local: string
    kind: 'time_off' | 'extra_hours'
    reason: string
  }) => Promise<void>
  onDeleteException?: (id: string) => Promise<void>
}

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

export function AdminAvailabilitySection({
  providers,
  rules,
  exceptions = [],
  currentUser,
  myProvider,
  onSaveRule,
  onException,
  onDeleteException,
}: AdminAvailabilitySectionProps) {
  const isStaff = currentUser?.role === 'staff'
  const targetProviderId = isStaff && myProvider ? myProvider.id : (providers[0]?.id || '')
  const [selectedProviderId, setSelectedProviderId] = useState<string>(targetProviderId)
  const [editingDay, setEditingDay] = useState<number | null>(null)
  const [startLocal, setStartLocal] = useState('09:00')
  const [endLocal, setEndLocal] = useState('17:00')
  const [ruleMessage, setRuleMessage] = useState<{ text: string; isError: boolean } | null>(null)

  const [exceptionDate, setExceptionDate] = useState('')
  const [exceptionKind, setExceptionKind] = useState<'time_off' | 'extra_hours'>('time_off')
  const [exceptionStart, setExceptionStart] = useState('09:00')
  const [exceptionEnd, setExceptionEnd] = useState('17:00')
  const [exceptionReason, setExceptionReason] = useState('')
  const [exceptionMessage, setExceptionMessage] = useState<{ text: string; isError: boolean } | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)

  const activeProvider = providers.find((p) => p.id === selectedProviderId) || providers[0]

  const providerExceptions = exceptions.filter(
    (ex) => !activeProvider || String(ex.provider_id) === String(activeProvider.id)
  )

  const handleSaveHours = async (dayIndex: number) => {
    if (!activeProvider) return
    setIsSubmitting(true)
    setRuleMessage(null)
    try {
      await onSaveRule({
        provider_id: activeProvider.id,
        weekday: dayIndex,
        start_local: startLocal,
        end_local: endLocal,
      })
      setRuleMessage({ text: `Hours updated for ${WEEKDAYS[dayIndex]}`, isError: false })
      setEditingDay(null)
    } catch (err) {
      setRuleMessage({
        text: err instanceof Error ? err.message : 'Failed to update working hours.',
        isError: true,
      })
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleBlockTime = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!activeProvider || !exceptionDate) return
    setIsSubmitting(true)
    setExceptionMessage(null)
    try {
      await onException({
        provider_id: activeProvider.id,
        date: exceptionDate,
        start_local: exceptionStart,
        end_local: exceptionEnd,
        kind: exceptionKind,
        reason: exceptionReason.trim() || (exceptionKind === 'time_off' ? 'Scheduled absence' : 'Additional clinic hours'),
      })
      setExceptionMessage({ text: 'Availability exception recorded.', isError: false })
      setExceptionDate('')
      setExceptionReason('')
    } catch (err) {
      setExceptionMessage({
        text: err instanceof Error ? err.message : 'Conflict: unable to block time.',
        isError: true,
      })
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleDeleteException = async (exceptionId: string) => {
    if (!onDeleteException) return
    setDeletingId(exceptionId)
    setExceptionMessage(null)
    try {
      await onDeleteException(exceptionId)
      setExceptionMessage({ text: 'Exception removed successfully.', isError: false })
    } catch (err) {
      setExceptionMessage({
        text: err instanceof Error ? err.message : 'Failed to delete exception.',
        isError: true,
      })
    } finally {
      setDeletingId(null)
    }
  }

  return (
    <div className="page-wrap admin-page">
      <PageHeader
        title={isStaff ? 'My Availability' : 'Availability'}
        action={
          isStaff ? (
            <div className="practitioner-context-pill">
              Practitioner: {activeProvider?.display_name || currentUser?.full_name}
            </div>
          ) : (
            <select
              aria-label="Select practitioner"
              value={selectedProviderId}
              onChange={(e) => setSelectedProviderId(e.target.value)}
              className="glass-input header-select-input"
            >
              {providers.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.display_name}
                </option>
              ))}
            </select>
          )
        }
      />

      {ruleMessage && (
        <AlertBanner
          variant={ruleMessage.isError ? 'error' : 'success'}
          onDismiss={() => setRuleMessage(null)}
          className="mb-16"
        >
          {ruleMessage.text}
        </AlertBanner>
      )}

      <GlassCard hoverEffect className="availability-panel">
        <h2>{isStaff ? 'My weekly hours' : `Weekly hours (${activeProvider?.display_name || 'Practitioner'})`}</h2>
        <p>
          {isStaff
            ? 'Set your weekly shift hours. Patient booking slots are generated according to your schedule.'
            : 'Set practitioner shift schedules. Slots are generated according to these working hours.'}
        </p>

        <div className="availability-table">
          {WEEKDAYS.map((day, idx) => {
            const rule = rules.find(
              (r) => r.provider_id === activeProvider?.id && r.weekday === idx
            )
            const isEditing = editingDay === idx

            return (
              <div className="availability-row" key={day}>
                <strong className="availability-day">{day}</strong>
                {isEditing ? (
                  <div className="availability-edit-controls">
                    <input
                      type="time"
                      value={startLocal}
                      onChange={(e) => setStartLocal(e.target.value)}
                      className="glass-input availability-time-input"
                    />
                    <span>to</span>
                    <input
                      type="time"
                      value={endLocal}
                      onChange={(e) => setEndLocal(e.target.value)}
                      className="glass-input availability-time-input"
                    />
                    <Button
                      type="button"
                      size="sm"
                      disabled={isSubmitting}
                      onClick={() => handleSaveHours(idx)}
                    >
                      Save
                    </Button>
                    <Button
                      type="button"
                      kind="outline"
                      size="sm"
                      onClick={() => setEditingDay(null)}
                    >
                      Cancel
                    </Button>
                  </div>
                ) : (
                  <>
                    <span className="availability-hours">
                      {rule ? `${rule.start_local} – ${rule.end_local}` : 'Closed'}
                    </span>
                    <button
                      type="button"
                      className="button-quiet availability-action-btn"
                      onClick={() => {
                        setEditingDay(idx)
                        if (rule) {
                          setStartLocal(rule.start_local)
                          setEndLocal(rule.end_local)
                        } else {
                          setStartLocal('09:00')
                          setEndLocal('17:00')
                        }
                      }}
                    >
                      {rule ? 'Edit' : 'Add hours'}
                    </button>
                  </>
                )}
              </div>
            )
          })}
        </div>
      </GlassCard>

      <GlassCard hoverEffect className="exception-panel mt-24">
        <div>
          <h2>Time off & exceptions</h2>
          <p>Block out a day or add extra hours. Business rules verify that no conflicting bookings are erased.</p>
        </div>

        {exceptionMessage && (
          <AlertBanner
            variant={exceptionMessage.isError ? 'error' : 'success'}
            onDismiss={() => setExceptionMessage(null)}
          >
            {exceptionMessage.text}
          </AlertBanner>
        )}

        <form onSubmit={handleBlockTime} className="exception-fields">
          <div className="exception-grid">
            <label className="form-field">
              <span className="field-label">Date</span>
              <input
                type="date"
                required
                value={exceptionDate}
                onChange={(e) => setExceptionDate(e.target.value)}
                className="glass-input"
              />
            </label>
            <label className="form-field">
              <span className="field-label">Exception Type</span>
              <select
                value={exceptionKind}
                onChange={(e) => setExceptionKind(e.target.value as 'time_off' | 'extra_hours')}
                className="glass-input"
              >
                <option value="time_off">Time Off (Block Availability)</option>
                <option value="extra_hours">Extra Hours</option>
              </select>
            </label>
            <label className="form-field">
              <span className="field-label">Start Time</span>
              <input
                type="time"
                value={exceptionStart}
                onChange={(e) => setExceptionStart(e.target.value)}
                className="glass-input"
              />
            </label>
            <label className="form-field">
              <span className="field-label">End Time</span>
              <input
                type="time"
                value={exceptionEnd}
                onChange={(e) => setExceptionEnd(e.target.value)}
                className="glass-input"
              />
            </label>
          </div>
          <label className="form-field">
            <span className="field-label">Reason</span>
            <input
              type="text"
              placeholder="Optional note (e.g. Conference or clinic closure)"
              value={exceptionReason}
              onChange={(e) => setExceptionReason(e.target.value)}
              className="glass-input"
            />
          </label>
          <div>
            <Button kind="outline" type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Saving…' : exceptionKind === 'time_off' ? 'Block Time' : 'Add Hours'}
            </Button>
          </div>
        </form>

        {providerExceptions.length > 0 && (
          <div style={{ marginTop: '24px' }}>
            <h3 style={{ fontSize: '15px', fontWeight: 600, marginBottom: '12px' }}>Active Schedule Exceptions</h3>
            <div className="schedule-table-wrap">
              <table className="schedule-table">
                <thead>
                  <tr>
                    <th>DATE</th>
                    <th>TYPE</th>
                    <th>HOURS</th>
                    <th>REASON</th>
                    {onDeleteException && <th>ACTION</th>}
                  </tr>
                </thead>
                <tbody>
                  {providerExceptions.map((ex) => (
                    <tr key={ex.id}>
                      <td><strong>{ex.date}</strong></td>
                      <td>
                        <Status>{ex.kind === 'time_off' ? 'Time Off' : 'Extra Hours'}</Status>
                      </td>
                      <td>
                        <span className="tabular-nums">{ex.start_local} – {ex.end_local}</span>
                      </td>
                      <td>{ex.reason || '—'}</td>
                      {onDeleteException && ex.id && (
                        <td>
                          <button
                            type="button"
                            className="button-quiet text-danger"
                            disabled={deletingId === ex.id}
                            onClick={() => handleDeleteException(ex.id!)}
                            title="Remove exception"
                            style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                          >
                            <Trash2 size={13} />
                            <span>{deletingId === ex.id ? 'Removing…' : 'Remove'}</span>
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </GlassCard>
    </div>
  )
}
