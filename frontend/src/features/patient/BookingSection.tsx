import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, Clock3, Stethoscope, AlertCircle, Search, X } from 'lucide-react'
import { Button, GlassCard, PageHeader } from '@/components/ui'
import { apiClient } from '@/api/client'
import { useAvailabilitySlots } from './usePatientBooking'
import { formatLocalDate, getInitials } from '@/lib/utils'
import type { Service, Provider, SlotAvailability, Appointment } from '@/types'

export interface BookingSectionProps {
  services: Service[]
  providers: Provider[]
  onBookingSuccess: () => void
}

function generateNextDays(count = 7) {
  const days = []
  const today = new Date()
  for (let i = 0; i < count; i++) {
    const d = new Date(today)
    d.setDate(today.getDate() + i)
    const dayName = d.toLocaleDateString('en-US', { weekday: 'short' }).toUpperCase()
    const dayNumber = String(d.getDate()).padStart(2, '0')
    const isoDate = formatLocalDate(d)
    const dayOfWeek = d.getDay()
    const isWeekend = dayOfWeek === 0 || dayOfWeek === 6
    days.push({ dayName, dayNumber, isoDate, isWeekend })
  }
  return days
}

export function BookingSection({ services, providers, onBookingSuccess }: BookingSectionProps) {
  const availableDays = generateNextDays(10)
  const [selectedService, setSelectedService] = useState<Service | null>(services[0] || null)
  const [selectedProvider, setSelectedProvider] = useState<Provider | null>(null)
  const [selectedDay, setSelectedDay] = useState(availableDays[0]?.isoDate || '')
  const [selectedSlot, setSelectedSlot] = useState<SlotAvailability | null>(null)

  const [isSubmitting, setIsSubmitting] = useState(false)
  const [bookingError, setBookingError] = useState<string | null>(null)
  const [confirmedAppointment, setConfirmedAppointment] = useState<Appointment | null>(null)

  const [showServiceSearch, setShowServiceSearch] = useState(false)
  const [serviceSearchQuery, setServiceSearchQuery] = useState('')
  const [showProviderSearch, setShowProviderSearch] = useState(false)
  const [providerSearchQuery, setProviderSearchQuery] = useState('')

  const filteredServices = services.filter((s) => {
    if (!serviceSearchQuery.trim()) return true
    const query = serviceSearchQuery.toLowerCase().trim()
    return (
      s.name.toLowerCase().includes(query) ||
      (s.description && s.description.toLowerCase().includes(query))
    )
  })

  // Filter providers that offer the chosen service.
  // Practitioners must be active, have assigned services, and include the selected service.
  const matchingProviders = providers.filter(
    (p) => p.is_active && p.service_ids && p.service_ids.length > 0 && (!selectedService || p.service_ids.includes(selectedService.id))
  )

  const filteredProviders = matchingProviders.filter((p) => {
    if (!providerSearchQuery.trim()) return true
    const query = providerSearchQuery.toLowerCase().trim()
    return (
      p.display_name.toLowerCase().includes(query) ||
      (p.specialty && p.specialty.toLowerCase().includes(query))
    )
  })

  const { slots, isLoadingSlots, slotsError } = useAvailabilitySlots(
    selectedService?.id || null,
    selectedDay,
    selectedProvider?.id || null
  )

  const handleServiceSelect = (svc: Service) => {
    setSelectedService(svc)
    setSelectedSlot(null)
    // If current provider doesn't offer this new service, reset provider
    if (selectedProvider && selectedProvider.service_ids?.length && !selectedProvider.service_ids.includes(svc.id)) {
      setSelectedProvider(null)
    }
  }

  const handleProviderSelect = (prov: Provider) => {
    setSelectedProvider((prev) => (prev?.id === prov.id ? null : prov))
    setSelectedSlot(null)
  }

  const handleConfirmBooking = async () => {
    if (!selectedService || !selectedSlot || isSubmitting) return

    setIsSubmitting(true)
    setBookingError(null)

    // Generate unique idempotency key to prevent accidental duplicate bookings
    const idempotencyKey = typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`

    try {
      const created = await apiClient<Appointment>('/appointments', {
        method: 'POST',
        headers: {
          'Idempotency-Key': idempotencyKey,
        },
        body: JSON.stringify({
          service_id: selectedService.id,
          provider_id: selectedSlot.provider_id,
          start_utc: selectedSlot.start_utc,
        }),
      })
      setConfirmedAppointment(created)
      onBookingSuccess()
    } catch (err) {
      setBookingError(err instanceof Error ? err.message : 'Unable to reserve slot. Please select another time.')
    } finally {
      setIsSubmitting(false)
    }
  }

  if (confirmedAppointment) {
    const formattedDate = new Date(confirmedAppointment.start_utc).toLocaleDateString('en-US', {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
    })
    const formattedTime = new Date(confirmedAppointment.start_utc).toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    })

    return (
      <div className="page-wrap">
        <PageHeader title="Your visit is booked" />
        <GlassCard className="booking-success">
          <span className="success-icon">
            <Check size={24} />
          </span>
          <h2>We’ll see you {formattedDate}.</h2>
          <p>
            {confirmedAppointment.service_snapshot.name} · {formattedTime}
          </p>
          <div className="booking-success-actions" style={{ marginTop: '24px', display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '12px' }}>
            <Link className="btn btn-primary" to="/book/appointments">
              View appointments
            </Link>
            <Button
              kind="outline"
              onClick={() => {
                setConfirmedAppointment(null)
                setSelectedSlot(null)
              }}
            >
              Book another
            </Button>
          </div>
        </GlassCard>
      </div>
    )
  }

  // Format the selected day label
  const activeDayObj = availableDays.find((d) => d.isoDate === selectedDay)
  const displayDayLabel = activeDayObj
    ? new Date(activeDayObj.isoDate + 'T00:00:00').toLocaleDateString('en-US', {
        weekday: 'long',
        month: 'long',
        day: 'numeric',
      })
    : selectedDay

  const providerForSlot = selectedSlot
    ? providers.find((p) => p.id === selectedSlot.provider_id)
    : selectedProvider

  return (
    <div className="page-wrap">
      <PageHeader
        title="Book a visit"
        action={
          <Link className="button-outline" to="/book/appointments">
            Your appointments
          </Link>
        }
      />

      <div className="booking-layout">
        <section className="booking-form">
          {/* Step 1: Service */}
          <div className="step-section">
            <div className="step-heading-row">
              <div className="step-heading">
                <span className="step-number">1</span>
                <h2>What brings you in?</h2>
              </div>
              <div className="step-search-wrap">
                {showServiceSearch ? (
                  <div className="step-search-box">
                    <Search size={14} className="step-search-icon" />
                    <input
                      type="text"
                      value={serviceSearchQuery}
                      onChange={(e) => setServiceSearchQuery(e.target.value)}
                      placeholder="Search service type..."
                      className="step-search-input"
                      autoFocus
                      aria-label="Search service by type"
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') {
                          setServiceSearchQuery('')
                          setShowServiceSearch(false)
                        }
                      }}
                    />
                    <button
                      type="button"
                      className="step-search-close-btn"
                      onClick={() => {
                        setServiceSearchQuery('')
                        setShowServiceSearch(false)
                      }}
                      title="Close search"
                      aria-label="Close search"
                    >
                      <X size={14} />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="step-search-toggle-btn"
                    onClick={() => setShowServiceSearch(true)}
                    aria-label="Search service by type"
                  >
                    <Search size={14} />
                    <span>Search</span>
                  </button>
                )}
              </div>
            </div>

            {services.length === 0 ? (
              <GlassCard style={{ padding: '16px' }}>
                <p style={{ margin: 0, color: 'var(--muted)' }}>No services available at this time.</p>
              </GlassCard>
            ) : filteredServices.length === 0 ? (
              <div className="step-search-empty">
                <p>No services match &ldquo;{serviceSearchQuery}&rdquo;</p>
                <Button
                  kind="outline"
                  onClick={() => setServiceSearchQuery('')}
                >
                  Clear search
                </Button>
              </div>
            ) : (
              <div className="service-list">
                {filteredServices.map((s) => {
                  const isSelected = selectedService?.id === s.id
                  return (
                    <button
                      key={s.id}
                      type="button"
                      className={`service-option ${isSelected ? 'service-selected' : ''}`}
                      onClick={() => handleServiceSelect(s)}
                    >
                      <span className="service-radio">{isSelected && <span />}</span>
                      <span className="service-copy">
                        <strong>{s.name}</strong>
                        <small>{s.duration_minutes} min</small>
                      </span>
                    </button>
                  )
                })}
              </div>
            )}
          </div>

          {/* Step 2: Practitioner */}
          <div className="step-section">
            <div className="step-heading-row">
              <div className="step-heading">
                <span className="step-number">2</span>
                <h2>Choose a practitioner</h2>
              </div>
              <div className="step-search-wrap">
                {showProviderSearch ? (
                  <div className="step-search-box">
                    <Search size={14} className="step-search-icon" />
                    <input
                      type="text"
                      value={providerSearchQuery}
                      onChange={(e) => setProviderSearchQuery(e.target.value)}
                      placeholder="Search doctor by name..."
                      className="step-search-input"
                      autoFocus
                      aria-label="Search doctor by name"
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') {
                          setProviderSearchQuery('')
                          setShowProviderSearch(false)
                        }
                      }}
                    />
                    <button
                      type="button"
                      className="step-search-close-btn"
                      onClick={() => {
                        setProviderSearchQuery('')
                        setShowProviderSearch(false)
                      }}
                      title="Close search"
                      aria-label="Close search"
                    >
                      <X size={14} />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="step-search-toggle-btn"
                    onClick={() => setShowProviderSearch(true)}
                    aria-label="Find doctor by name"
                  >
                    <Search size={14} />
                    <span>Search</span>
                  </button>
                )}
              </div>
            </div>

            {filteredProviders.length === 0 && providerSearchQuery.trim() ? (
              <div className="step-search-empty">
                <p>No practitioners found matching &ldquo;{providerSearchQuery}&rdquo;</p>
                <Button
                  kind="outline"
                  onClick={() => setProviderSearchQuery('')}
                >
                  Clear search
                </Button>
              </div>
            ) : (
              <div className="provider-list">
                {!providerSearchQuery.trim() && (
                  <button
                    type="button"
                    className={`provider-option ${selectedProvider === null ? 'provider-selected' : ''}`}
                    onClick={() => {
                      setSelectedProvider(null)
                      setSelectedSlot(null)
                    }}
                  >
                    <span className="avatar provider-avatar sage">ANY</span>
                    <span className="provider-copy">
                      <strong>First available practitioner</strong>
                      <small>Shows all available slots</small>
                    </span>
                  </button>
                )}
                {filteredProviders.map((doc, idx) => {
                  const isSelected = selectedProvider?.id === doc.id
                  const avatarStyle = idx % 3 === 0 ? 'sage' : idx % 3 === 1 ? 'blue' : 'rose'
                  const initials = getInitials(doc.display_name)

                  return (
                    <button
                      key={doc.id}
                      type="button"
                      className={`provider-option ${isSelected ? 'provider-selected' : ''}`}
                      onClick={() => handleProviderSelect(doc)}
                      aria-pressed={isSelected}
                    >
                      <span className={`avatar provider-avatar ${avatarStyle}`}>{initials}</span>
                      <span className="provider-copy">
                        <strong>{doc.display_name}</strong>
                        <small>{doc.specialty || 'General Practitioner'}</small>
                      </span>
                    </button>
                  )
                })}
              </div>
            )}
          </div>

          {/* Step 3: Date and Time Slot */}
          <div className="step-section">
            <div className="step-heading">
              <span className="step-number">3</span>
              <h2>Pick a day and time</h2>
            </div>
            <div className="date-strip">
              {availableDays.map((d) => {
                const isSelected = selectedDay === d.isoDate
                return (
                  <button
                    key={d.isoDate}
                    type="button"
                    className={`date-option ${isSelected ? 'date-selected' : ''}`}
                    onClick={() => {
                      setSelectedDay(d.isoDate)
                      setSelectedSlot(null)
                    }}
                  >
                    <span>{d.dayName}</span>
                    <strong style={{ fontVariantNumeric: 'tabular-nums' }}>{d.dayNumber}</strong>
                  </button>
                )
              })}
            </div>

            <p className="availability-label">{displayDayLabel}</p>

            {isLoadingSlots && (
              <div style={{ padding: '24px 0', color: 'var(--muted)', fontSize: '13px' }}>
                Checking practitioner schedule…
              </div>
            )}

            {slotsError && (
              <div style={{ color: 'var(--status-error)', fontSize: '13px', margin: '8px 0' }}>
                {slotsError}
              </div>
            )}

            {!isLoadingSlots && !slotsError && slots.length === 0 && (
              <GlassCard style={{ padding: '16px' }}>
                <p style={{ margin: 0, color: 'var(--muted)', fontSize: '13px' }}>
                  No appointment openings found for this day. Please pick another date.
                </p>
              </GlassCard>
            )}

            {!isLoadingSlots && slots.length > 0 && (
              <div className="time-grid">
                {slots.map((slot) => {
                  const isSelected = selectedSlot?.start_utc === slot.start_utc && selectedSlot?.provider_id === slot.provider_id
                  const slotDate = new Date(slot.start_utc)
                  const timeLabel = slotDate.toLocaleTimeString('en-US', {
                    hour: '2-digit',
                    minute: '2-digit',
                    hour12: false,
                  })

                  return (
                    <button
                      key={`${slot.provider_id}-${slot.start_utc}`}
                      type="button"
                      className={`time-option ${isSelected ? 'time-selected' : ''}`}
                      onClick={() => setSelectedSlot(slot)}
                      aria-pressed={isSelected}
                    >
                      {timeLabel}
                    </button>
                  )
                })}
              </div>
            )}
          </div>
        </section>

        {/* Visit summary card */}
        <GlassCard hoverEffect className="visit-card">
          <span>Your visit</span>
          <h2>{displayDayLabel}</h2>
          <p>
            <Clock3 size={15} />
            {selectedSlot
              ? new Date(selectedSlot.start_utc).toLocaleTimeString('en-US', {
                  hour: '2-digit',
                  minute: '2-digit',
                  hour12: true,
                })
              : 'Select a time slot'}
          </p>
          <p>
            <Stethoscope size={15} />
            {selectedService ? selectedService.name : 'Select a service'}
          </p>
          {providerForSlot && (
            <p>
              <span className="avatar provider-avatar sage visit-provider-badge">
                {getInitials(providerForSlot.display_name)}
              </span>
              {providerForSlot.display_name}
            </p>
          )}

          {bookingError && (
            <div
              style={{
                color: 'var(--status-error)',
                fontSize: '12px',
                margin: '8px 0',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
              }}
            >
              <AlertCircle size={14} />
              <span>{bookingError}</span>
            </div>
          )}

          <Button
            type="button"
            disabled={!selectedService || !selectedSlot || isSubmitting}
            onClick={handleConfirmBooking}
          >
            {isSubmitting ? 'Reserving slot…' : 'Confirm visit'} <Check size={16} />
          </Button>
        </GlassCard>
      </div>
    </div>
  )
}
