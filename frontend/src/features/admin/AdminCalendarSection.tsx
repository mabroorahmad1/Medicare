import { useState, useMemo } from 'react'
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Coffee,
  User as UserIcon,
  CheckCircle2,
  Stethoscope,
  Clock,
} from 'lucide-react'
import { AlertBanner, Button, GlassCard, Modal, PageHeader, Status } from '@/components/ui'
import type { Appointment, Provider, User } from '@/types'
import type { WeeklyAvailabilityRule, AvailabilityException } from './admin.types'

import { formatLocalDate, parseTimeToMinutes, formatMinutesToTime, parseUtcDate } from '@/lib/utils'

export interface AdminCalendarSectionProps {
  currentUser: User | null
  appointments: Appointment[]
  providers: Provider[]
  rules: WeeklyAvailabilityRule[]
  exceptions: AvailabilityException[]
  myProvider: Provider | null
  onStatusChange: (id: string, newStatus: string, version: number, reason?: string) => Promise<void>
}

type ViewMode = 'day' | 'week'

const WEEKDAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const FULL_WEEKDAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

function getStatusBorderColor(status: string): string {
  switch (status) {
    case 'completed':
      return '#059669' // Green
    case 'in_consultation':
      return '#7C3AED' // Purple
    case 'arrived':
      return '#2563EB' // Blue
    case 'confirmed':
      return 'var(--teal)'
    case 'cancelled_by_customer':
    case 'cancelled_by_admin':
      return 'var(--status-error)'
    case 'no_show':
      return '#6B7280' // Gray
    default:
      return 'var(--teal)'
  }
}

export function AdminCalendarSection({
  currentUser,
  appointments,
  providers,
  rules,
  exceptions,
  myProvider,
  onStatusChange,
}: AdminCalendarSectionProps) {
  const isStaff = currentUser?.role === 'staff'
  const defaultProviderId = isStaff && myProvider ? myProvider.id : 'all'

  const [selectedProviderId, setSelectedProviderId] = useState<string>(defaultProviderId)
  const [currentDate, setCurrentDate] = useState<Date>(() => new Date())
  const [todayStr] = useState<string>(() => formatLocalDate(new Date()))
  const [viewMode, setViewMode] = useState<ViewMode>('week')
  const [selectedAppointment, setSelectedAppointment] = useState<Appointment | null>(null)
  const [statusUpdating, setStatusUpdating] = useState(false)
  const [statusError, setStatusError] = useState<string | null>(null)

  const providerMap = useMemo(() => {
    const map = new Map<string, Provider>()
    providers.forEach((p) => map.set(String(p.id), p))
    return map
  }, [providers])

  const activeProvider = isStaff && myProvider
    ? myProvider
    : selectedProviderId === 'all'
    ? null
    : (providers.find((p) => String(p.id) === String(selectedProviderId)) || null)

  // Calculate week dates (Monday to Sunday)
  const weekDates = useMemo(() => {
    const dates: Date[] = []
    const curr = new Date(currentDate)
    const day = curr.getDay()
    // adjust so Monday is 0, Sunday is 6
    const diffToMonday = day === 0 ? -6 : 1 - day
    const monday = new Date(curr)
    monday.setDate(curr.getDate() + diffToMonday)

    for (let i = 0; i < 7; i++) {
      const d = new Date(monday)
      d.setDate(monday.getDate() + i)
      dates.push(d)
    }
    return dates
  }, [currentDate])

  // Navigation helpers
  const handlePrev = () => {
    const d = new Date(currentDate)
    if (viewMode === 'day') {
      d.setDate(d.getDate() - 1)
    } else {
      d.setDate(d.getDate() - 7)
    }
    setCurrentDate(d)
  }

  const handleNext = () => {
    const d = new Date(currentDate)
    if (viewMode === 'day') {
      d.setDate(d.getDate() + 1)
    } else {
      d.setDate(d.getDate() + 7)
    }
    setCurrentDate(d)
  }

  const handleToday = () => {
    setCurrentDate(new Date())
  }

  // Relevant appointments for active provider or all
  const relevantAppointments = useMemo(() => {
    if (isStaff) {
      if (!myProvider) return []
      return appointments.filter((app) => String(app.provider_id) === String(myProvider.id))
    }
    if (selectedProviderId === 'all' || !selectedProviderId) {
      return appointments
    }
    return appointments.filter((app) => String(app.provider_id) === String(selectedProviderId))
  }, [appointments, isStaff, myProvider, selectedProviderId])

  // Working day slots generation: standard 08:00 to 18:00 in 30-min increments
  // Expands if any appointment falls earlier or later
  const timeSlots = useMemo(() => {
    let earliestMin = 8 * 60 // 08:00
    let latestMin = 18 * 60 // 18:00

    relevantAppointments.forEach((app) => {
      const d = parseUtcDate(app.start_utc)
      const m = d.getHours() * 60 + d.getMinutes()
      const dur = app.service_snapshot?.duration_minutes || 30
      const endM = m + dur
      if (m < earliestMin) earliestMin = Math.max(0, Math.floor(m / 60) * 60)
      if (endM > latestMin) latestMin = Math.min(24 * 60, Math.ceil(endM / 60) * 60)
    })

    const slots: string[] = []
    for (let m = earliestMin; m < latestMin; m += 30) {
      slots.push(formatMinutesToTime(m))
    }
    return slots
  }, [relevantAppointments])

  // Helper to test if a slot has appointments (can be multiple if All Practitioners is selected)
  const getAppointmentsForSlot = (dateStr: string, slotTime: string): Appointment[] => {
    const slotMin = parseTimeToMinutes(slotTime)
    return relevantAppointments.filter((app) => {
      const appDate = parseUtcDate(app.start_utc)
      const appDateStr = formatLocalDate(appDate)
      if (appDateStr !== dateStr) return false
      const appMin = appDate.getHours() * 60 + appDate.getMinutes()
      return appMin >= slotMin && appMin < slotMin + 30
    })
  }

  // Helper to test if a slot falls into a break / time-off exception
  const getExceptionForSlot = (dateStr: string, slotTime: string) => {
    const slotMin = parseTimeToMinutes(slotTime)
    return exceptions.find((ex) => {
      if (activeProvider && String(ex.provider_id) !== String(activeProvider.id)) return false
      if (ex.date !== dateStr) return false
      const startMin = parseTimeToMinutes(ex.start_local)
      const endMin = parseTimeToMinutes(ex.end_local)
      return slotMin >= startMin && slotMin < endMin
    })
  }

  // Helper to test if provider works on this weekday
  const isWorkingSlot = (dateObj: Date, slotTime: string) => {
    if (!activeProvider) return true // in 'All' view, show slots as available
    const jsDay = dateObj.getDay()
    const weekdayIdx = jsDay === 0 ? 6 : jsDay - 1
    const rule = rules.find((r) => String(r.provider_id) === String(activeProvider.id) && r.weekday === weekdayIdx)
    if (!rule) return false
    const slotMin = parseTimeToMinutes(slotTime)
    const ruleStart = parseTimeToMinutes(rule.start_local)
    const ruleEnd = parseTimeToMinutes(rule.end_local)
    return slotMin >= ruleStart && slotMin < ruleEnd
  }

  const handleUpdateStatus = async (app: Appointment, newStatus: string) => {
    setStatusUpdating(true)
    setStatusError(null)
    try {
      await onStatusChange(app.id, newStatus, app.version)
      setSelectedAppointment(null)
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Failed to update appointment status.')
    } finally {
      setStatusUpdating(false)
    }
  }

  const currentDateStr = formatLocalDate(currentDate)
  const isToday = (d: Date) => formatLocalDate(d) === todayStr

  return (
    <div className="page-wrap admin-page">
      <PageHeader
        title={
          isStaff && activeProvider
            ? `My Schedule Calendar (${activeProvider.display_name})`
            : isStaff
            ? 'My Schedule Calendar'
            : 'Schedule Calendar'
        }
        action={
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            {isStaff ? (
              <div
                style={{
                  padding: '6px 14px',
                  borderRadius: 'var(--radius-sm)',
                  border: '1px solid var(--line)',
                  fontSize: '13px',
                  fontWeight: 500,
                  backgroundColor: 'var(--surface-tint)',
                  color: 'var(--teal-deep)',
                  maxWidth: '100%',
                }}
              >
                Practitioner: {activeProvider?.display_name || currentUser?.full_name}
              </div>
            ) : (
              <select
                aria-label="Filter practitioner"
                value={selectedProviderId}
                onChange={(e) => setSelectedProviderId(e.target.value)}
                style={{
                  padding: '8px 12px',
                  borderRadius: 'var(--radius-sm)',
                  border: '1px solid var(--line-strong)',
                  fontSize: '13px',
                  backgroundColor: 'var(--surface)',
                  fontWeight: 500,
                  maxWidth: '100%',
                }}
              >
                <option value="all">
                  All Practitioners ({appointments.length} appointments)
                </option>
                {providers.map((p) => {
                  const pCount = appointments.filter((a) => String(a.provider_id) === String(p.id)).length
                  return (
                    <option key={p.id} value={p.id}>
                      {p.display_name} ({pCount})
                    </option>
                  )
                })}
              </select>
            )}

            <div className="segmented-tabs" style={{ margin: 0 }}>
              <button
                type="button"
                className={`segmented-tab ${viewMode === 'day' ? 'active' : ''}`}
                onClick={() => setViewMode('day')}
              >
                Day
              </button>
              <button
                type="button"
                className={`segmented-tab ${viewMode === 'week' ? 'active' : ''}`}
                onClick={() => setViewMode('week')}
              >
                Week
              </button>
            </div>
          </div>
        }
      />

      {/* Calendar Controls & Navigation Bar */}
      <GlassCard hoverEffect className="calendar-controls-bar" style={{ marginBottom: '18px', padding: '16px 20px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '14px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <Button kind="outline" size="sm" onClick={handlePrev} aria-label="Previous">
              <ChevronLeft size={16} />
              <span>Prev</span>
            </Button>
            <Button kind="outline" size="sm" onClick={handleToday}>
              <Calendar size={14} />
              <span>Today</span>
            </Button>
            <Button kind="outline" size="sm" onClick={handleNext} aria-label="Next">
              <span>Next</span>
              <ChevronRight size={16} />
            </Button>
            <input
              type="date"
              value={currentDateStr}
              onChange={(e) => {
                if (e.target.value) setCurrentDate(new Date(`${e.target.value}T12:00:00`))
              }}
              style={{
                padding: '6px 10px',
                borderRadius: 'var(--radius-sm)',
                border: '1px solid var(--line)',
                fontSize: '13px',
                fontFamily: 'Rubik, sans-serif',
                backgroundColor: 'var(--surface)',
              }}
            />
          </div>

          <div style={{ fontSize: '16px', fontWeight: 600, color: 'var(--forest)' }}>
            {viewMode === 'day' ? (
              <span>
                {FULL_WEEKDAY_NAMES[currentDate.getDay() === 0 ? 6 : currentDate.getDay() - 1]},{' '}
                <span style={{ fontFamily: 'Rubik, sans-serif' }}>
                  {currentDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                </span>
              </span>
            ) : (
              <span>
                Week of{' '}
                <span style={{ fontFamily: 'Rubik, sans-serif' }}>
                  {weekDates[0].toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} –{' '}
                  {weekDates[6].toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                </span>
              </span>
            )}
          </div>

          {/* Legend */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px', fontSize: '12px', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span
                style={{
                  display: 'inline-block',
                  width: '14px',
                  height: '14px',
                  borderRadius: '3px',
                  border: '1px dashed var(--line-strong)',
                  background: 'rgba(255,255,255,0.4)',
                }}
              />
              <span style={{ color: 'var(--muted)' }}>Free (Blank)</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span
                style={{
                  display: 'inline-block',
                  width: '14px',
                  height: '14px',
                  borderRadius: '3px',
                  background: 'var(--teal)',
                }}
              />
              <span style={{ color: 'var(--forest)', fontWeight: 500 }}>Appointment</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span
                style={{
                  display: 'inline-block',
                  width: '14px',
                  height: '14px',
                  borderRadius: '3px',
                  background: '#FDE68A',
                  border: '1px solid #F59E0B',
                }}
              />
              <span style={{ color: '#92400E', fontWeight: 500 }}>Break / Time off</span>
            </div>
          </div>
        </div>
      </GlassCard>

      {/* Main Calendar View: Week or Day */}
      {viewMode === 'week' ? (
        <GlassCard hoverEffect className="calendar-week-container" style={{ padding: '0', overflow: 'hidden' }}>
          <div
            className="calendar-week-scroll-container"
            style={{
              maxHeight: '680px',
              overflow: 'auto',
              position: 'relative',
              width: '100%',
              WebkitOverflowScrolling: 'touch',
            }}
          >
            <div style={{ minWidth: '980px', width: '100%' }}>
              {/* Sticky Week Days Header */}
              <div
                style={{
                  position: 'sticky',
                  top: 0,
                  zIndex: 20,
                  display: 'grid',
                  gridTemplateColumns: '70px repeat(7, minmax(130px, 1fr))',
                  borderBottom: '1px solid var(--line)',
                  backgroundColor: 'rgba(255, 255, 255, 0.96)',
                  backdropFilter: 'blur(12px)',
                  WebkitBackdropFilter: 'blur(12px)',
                }}
              >
                <div
                  style={{
                    position: 'sticky',
                    left: 0,
                    zIndex: 22,
                    padding: '12px 8px',
                    textAlign: 'center',
                    borderRight: '1px solid var(--line)',
                    fontSize: '11px',
                    color: 'var(--muted)',
                    fontWeight: 600,
                    backgroundColor: 'rgba(255, 255, 255, 0.98)',
                  }}
                >
                  TIME
                </div>
                {weekDates.map((d, idx) => {
                  const activeToday = isToday(d)
                  return (
                    <div
                      key={d.toISOString()}
                      style={{
                        padding: '10px 8px',
                        textAlign: 'center',
                        borderRight: idx < 6 ? '1px solid var(--line)' : 'none',
                        backgroundColor: activeToday ? 'var(--surface-tint)' : 'transparent',
                      }}
                    >
                      <div style={{ fontSize: '11px', fontWeight: 600, color: activeToday ? 'var(--teal-deep)' : 'var(--muted)', textTransform: 'uppercase' }}>
                        {WEEKDAY_NAMES[idx]}
                      </div>
                      <div
                        style={{
                          fontFamily: 'Rubik, sans-serif',
                          fontSize: '16px',
                          fontWeight: 700,
                          color: activeToday ? 'var(--teal-deep)' : 'var(--forest)',
                          marginTop: '2px',
                        }}
                      >
                        {d.getDate()}
                      </div>
                    </div>
                  )
                })}
              </div>

              {/* Time Slots */}
              {timeSlots.map((slotTime) => (
                <div
                  key={slotTime}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '70px repeat(7, minmax(130px, 1fr))',
                    borderBottom: '1px solid var(--line)',
                    minHeight: '52px',
                  }}
                >
                  {/* Time Gutter */}
                  <div
                    style={{
                      position: 'sticky',
                      left: 0,
                      zIndex: 10,
                      padding: '8px',
                      textAlign: 'center',
                      fontFamily: 'Rubik, sans-serif',
                      fontSize: '11.5px',
                      color: 'var(--muted)',
                      borderRight: '1px solid var(--line)',
                      backgroundColor: 'rgba(255, 255, 255, 0.96)',
                      backdropFilter: 'blur(6px)',
                      WebkitBackdropFilter: 'blur(6px)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    {slotTime}
                  </div>

                {/* Day Columns */}
                {weekDates.map((dateObj, colIdx) => {
                  const dateStr = formatLocalDate(dateObj)
                  const slotApps = getAppointmentsForSlot(dateStr, slotTime)
                  const exception = getExceptionForSlot(dateStr, slotTime)
                  const isWorking = isWorkingSlot(dateObj, slotTime)
                  const isCurToday = isToday(dateObj)

                  let content = null

                  if (slotApps.length > 0) {
                    content = (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', width: '100%' }}>
                        {slotApps.map((app) => {
                          const borderColor = getStatusBorderColor(app.status)
                          const isCancelled = app.status.startsWith('cancelled')
                          return (
                            <div
                              key={app.id}
                              onClick={() => setSelectedAppointment(app)}
                              style={{
                                backgroundColor: 'var(--surface)',
                                borderLeft: `4px solid ${borderColor}`,
                                borderRadius: 'var(--radius-sm)',
                                padding: '5px 7px',
                                cursor: 'pointer',
                                boxShadow: '0 1px 3px rgba(0,0,0,0.06)',
                                transition: 'transform 0.1s ease',
                                display: 'flex',
                                flexDirection: 'column',
                                gap: '2px',
                                opacity: isCancelled ? 0.75 : 1,
                              }}
                              onMouseEnter={(e) => (e.currentTarget.style.transform = 'scale(1.02)')}
                              onMouseLeave={(e) => (e.currentTarget.style.transform = 'scale(1)')}
                              title={`Appointment: ${app.customer_snapshot.name} (${app.service_snapshot.name}) - ${app.status}`}
                            >
                              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '4px' }}>
                                <strong
                                  style={{
                                    fontSize: '11px',
                                    color: 'var(--forest)',
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                    whiteSpace: 'nowrap',
                                    textDecoration: isCancelled ? 'line-through' : 'none',
                                  }}
                                >
                                  {app.customer_snapshot.name}
                                </strong>
                                <span style={{ fontSize: '9px', textTransform: 'capitalize', color: 'var(--muted)' }}>
                                  {app.status.replace(/_/g, ' ')}
                                </span>
                              </div>
                              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '4px' }}>
                                <span style={{ fontSize: '10px', color: 'var(--teal-deep)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                  {app.service_snapshot.name}
                                </span>
                                {selectedProviderId === 'all' && (
                                  <span style={{ fontSize: '9px', color: 'var(--muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                    {providerMap.get(String(app.provider_id))?.display_name || ''}
                                  </span>
                                )}
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    )
                  } else if (exception && exception.kind === 'time_off') {
                    content = (
                      <div
                        style={{
                          backgroundColor: '#FEF3C7',
                          border: '1px dashed #F59E0B',
                          borderRadius: 'var(--radius-sm)',
                          padding: '6px 8px',
                          height: '100%',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '6px',
                          color: '#92400E',
                        }}
                        title={`Break / Time Off: ${exception.reason || 'Scheduled absence'}`}
                      >
                        <Coffee size={13} style={{ flexShrink: 0 }} />
                        <span style={{ fontSize: '11px', fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {exception.reason || 'Break / Time off'}
                        </span>
                      </div>
                    )
                  } else if (!isWorking) {
                    content = (
                      <div
                        style={{
                          height: '100%',
                          backgroundColor: 'rgba(0,0,0,0.02)',
                        }}
                        title="Outside practitioner working hours"
                      />
                    )
                  } else {
                    // Free slot -> Blank as specified
                    content = (
                      <div
                        style={{
                          height: '100%',
                          borderRadius: 'var(--radius-sm)',
                          transition: 'background-color 0.15s ease',
                        }}
                        onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = 'rgba(31, 98, 84, 0.04)')}
                        onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                        title={`Open slot: ${slotTime}`}
                      />
                    )
                  }

                  return (
                    <div
                      key={dateStr}
                      style={{
                        padding: '3px 4px',
                        borderRight: colIdx < 6 ? '1px solid var(--line)' : 'none',
                        backgroundColor: isCurToday ? 'rgba(31, 98, 84, 0.015)' : 'transparent',
                        display: 'flex',
                        alignItems: 'center',
                      }}
                    >
                      {content}
                    </div>
                  )
                })}
              </div>
            ))}
            </div>
          </div>
        </GlassCard>
      ) : (
        /* Day View */
        <GlassCard hoverEffect className="calendar-day-container" style={{ padding: '0' }}>
          <div
            style={{
              padding: '16px 24px',
              borderBottom: '1px solid var(--line)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '8px',
              backgroundColor: 'rgba(255,255,255,0.7)',
            }}
          >
            <div>
              <h3 style={{ margin: 0, fontSize: '17px', color: 'var(--forest)' }}>
                {FULL_WEEKDAY_NAMES[currentDate.getDay() === 0 ? 6 : currentDate.getDay() - 1]}’s Schedule
              </h3>
              <p style={{ margin: '3px 0 0', fontSize: '13px', color: 'var(--muted)' }}>
                Practitioner:{' '}
                {activeProvider
                  ? activeProvider.display_name
                  : `All Practitioners (${relevantAppointments.length} total)`}
              </p>
            </div>
            <div style={{ fontFamily: 'Rubik, sans-serif', fontSize: '14px', fontWeight: 600, color: 'var(--teal-deep)' }}>
              {currentDateStr}
            </div>
          </div>

          <div style={{ padding: '12px 16px', maxHeight: '700px', overflowY: 'auto' }}>
            {timeSlots.map((slotTime) => {
              const slotApps = getAppointmentsForSlot(currentDateStr, slotTime)
              const exception = getExceptionForSlot(currentDateStr, slotTime)
              const isWorking = isWorkingSlot(currentDate, slotTime)

              return (
                <div
                  key={slotTime}
                  className="calendar-day-slot-row"
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '68px minmax(0, 1fr)',
                    gap: '12px',
                    alignItems: 'center',
                    padding: '8px 10px',
                    borderBottom: '1px solid var(--line)',
                    minHeight: '60px',
                  }}
                >
                  <div
                    style={{
                      fontFamily: 'Rubik, sans-serif',
                      fontSize: '13px',
                      fontWeight: 600,
                      color: 'var(--muted)',
                    }}
                  >
                    {slotTime}
                  </div>

                  <div style={{ minWidth: 0 }}>
                    {slotApps.length > 0 ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                        {slotApps.map((app) => {
                          const borderColor = getStatusBorderColor(app.status)
                          const isCancelled = app.status.startsWith('cancelled')
                          return (
                            <div
                              key={app.id}
                              onClick={() => setSelectedAppointment(app)}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                flexWrap: 'wrap',
                                gap: '10px',
                                padding: '10px 14px',
                                borderRadius: 'var(--radius-sm)',
                                backgroundColor: 'var(--surface)',
                                borderLeft: `4px solid ${borderColor}`,
                                boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
                                cursor: 'pointer',
                                opacity: isCancelled ? 0.75 : 1,
                              }}
                            >
                              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
                                <div
                                  style={{
                                    width: '32px',
                                    height: '32px',
                                    borderRadius: '50%',
                                    backgroundColor: 'var(--surface-tint)',
                                    color: 'var(--teal-deep)',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    fontWeight: 700,
                                    fontSize: '12px',
                                    flexShrink: 0,
                                  }}
                                >
                                  <UserIcon size={16} />
                                </div>
                                <div style={{ minWidth: 0 }}>
                                  <div
                                    style={{
                                      fontWeight: 600,
                                      color: 'var(--forest)',
                                      fontSize: '14px',
                                      textDecoration: isCancelled ? 'line-through' : 'none',
                                      overflow: 'hidden',
                                      textOverflow: 'ellipsis',
                                    }}
                                  >
                                    {app.customer_snapshot.name}
                                  </div>
                                  <div style={{ fontSize: '12px', color: 'var(--muted)', wordBreak: 'break-word' }}>
                                    {app.service_snapshot.name} ({app.service_snapshot.duration_minutes}m) • {app.customer_snapshot.email}
                                    {selectedProviderId === 'all' && (
                                      <span style={{ marginLeft: '8px', color: 'var(--teal-deep)', fontWeight: 500 }}>
                                        • Dr. {providerMap.get(String(app.provider_id))?.display_name || 'Practitioner'}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </div>

                              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                                <Status>
                                  {app.status.replace(/_/g, ' ')}
                                </Status>
                                <Button kind="quiet" size="sm">
                                  Manage
                                </Button>
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    ) : exception && exception.kind === 'time_off' ? (
                      <div
                        style={{
                          padding: '10px 16px',
                          borderRadius: 'var(--radius-sm)',
                          backgroundColor: '#FEF3C7',
                          border: '1px dashed #F59E0B',
                          color: '#92400E',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '10px',
                        }}
                      >
                        <Coffee size={16} />
                        <div>
                          <strong style={{ fontSize: '13px' }}>Break / Time off: {exception.reason || 'Scheduled absence'}</strong>
                          <div style={{ fontSize: '11px', fontFamily: 'Rubik, sans-serif' }}>
                            {exception.start_local} – {exception.end_local}
                          </div>
                        </div>
                      </div>
                    ) : !isWorking ? (
                      <div style={{ fontSize: '12px', color: 'var(--muted)', fontStyle: 'italic' }}>
                        Off-duty
                      </div>
                    ) : (
                      /* Blank free slot */
                      <div
                        style={{
                          height: '38px',
                          borderRadius: 'var(--radius-sm)',
                          border: '1px dashed rgba(0,0,0,0.08)',
                          display: 'flex',
                          alignItems: 'center',
                          paddingLeft: '14px',
                          fontSize: '12px',
                          color: 'var(--muted)',
                          opacity: 0.6,
                        }}
                      >
                        Free slot (available)
                      </div>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </GlassCard>
      )}

      {selectedAppointment && (
        <Modal
          title="Appointment Details"
          subtitle={`ID: ${selectedAppointment.id}`}
          onClose={() => setSelectedAppointment(null)}
        >
          <div className="ui-modal-form">
            {statusError && <AlertBanner variant="error">{statusError}</AlertBanner>}

            <div className="calendar-detail-group">
              <span className="calendar-detail-label">Patient</span>
              <div className="calendar-detail-primary">
                {selectedAppointment.customer_snapshot.name}
              </div>
              <div className="calendar-detail-secondary">
                {selectedAppointment.customer_snapshot.email}
              </div>
            </div>

            <div className="calendar-detail-group">
              <span className="calendar-detail-label">Practitioner</span>
              <div className="calendar-detail-accent">
                {providerMap.get(String(selectedAppointment.provider_id))?.display_name || 'Assigned Practitioner'}
              </div>
            </div>

            <div className="calendar-detail-group">
              <span className="calendar-detail-label">Service</span>
              <div className="calendar-detail-primary">
                {selectedAppointment.service_snapshot.name} ({selectedAppointment.service_snapshot.duration_minutes}m)
              </div>
            </div>

            <div className="calendar-detail-group">
              <span className="calendar-detail-label">Scheduled Time</span>
              <div className="calendar-detail-time">
                <Clock size={14} />
                <span>
                  {parseUtcDate(selectedAppointment.start_utc).toLocaleString('en-US', {
                    weekday: 'short',
                    month: 'short',
                    day: 'numeric',
                    year: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>
            </div>

            <div className="calendar-detail-group">
              <span className="calendar-detail-label">Current Status</span>
              <div>
                <Status>{selectedAppointment.status.replace(/_/g, ' ')}</Status>
              </div>
            </div>

            <div className="calendar-detail-actions-section">
              <span className="field-label">Update Consultation Status</span>
              <div className="calendar-detail-buttons">
                {selectedAppointment.status === 'confirmed' && (
                  <Button
                    size="sm"
                    kind="primary"
                    disabled={statusUpdating}
                    onClick={() => handleUpdateStatus(selectedAppointment, 'arrived')}
                  >
                    <CheckCircle2 size={14} />
                    <span>Mark Arrived</span>
                  </Button>
                )}
                {selectedAppointment.status === 'arrived' && (
                  <Button
                    size="sm"
                    kind="primary"
                    disabled={statusUpdating}
                    onClick={() => handleUpdateStatus(selectedAppointment, 'in_consultation')}
                  >
                    <Stethoscope size={14} />
                    <span>Start Consultation</span>
                  </Button>
                )}
                {selectedAppointment.status === 'in_consultation' && (
                  <Button
                    size="sm"
                    kind="primary"
                    disabled={statusUpdating}
                    onClick={() => handleUpdateStatus(selectedAppointment, 'completed')}
                  >
                    <CheckCircle2 size={14} />
                    <span>Complete Consultation</span>
                  </Button>
                )}
                {selectedAppointment.status !== 'completed' && !selectedAppointment.status.startsWith('cancelled') && (
                  <Button
                    size="sm"
                    kind="outline"
                    disabled={statusUpdating}
                    onClick={() => handleUpdateStatus(selectedAppointment, 'no_show')}
                  >
                    Mark No-Show
                  </Button>
                )}
              </div>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}
