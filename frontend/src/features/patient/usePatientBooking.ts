import { useEffect, useState } from 'react'
import { apiClient } from '@/api/client'
import type { Appointment, Service, Provider, SlotAvailability, User } from '@/types'

export function usePatientData() {
  const [currentUser, setCurrentUser] = useState<User | null>(null)
  const [services, setServices] = useState<Service[]>([])
  const [providers, setProviders] = useState<Provider[]>([])
  const [appointments, setAppointments] = useState<Appointment[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [unauthorized, setUnauthorized] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true

    async function loadInitialData() {
      setIsLoading(true)
      setError(null)
      try {
        const meRes = await apiClient<User>('/auth/me')
        if (!meRes || !meRes.is_active || (meRes.role !== 'patient' && meRes.role !== 'customer')) {
          if (active) setUnauthorized(true)
          return
        }

        const [servicesRes, providersRes, appointmentsRes] = await Promise.all([
          apiClient<Service[]>('/services'),
          apiClient<Provider[]>('/providers'),
          apiClient<Appointment[]>('/appointments'),
        ])

        if (active) {
          setCurrentUser(meRes)
          setServices(servicesRes)
          setProviders(providersRes)
          setAppointments(appointmentsRes)
        }
      } catch (err) {
        if (active) {
          const msg = err instanceof Error ? err.message.toLowerCase() : ''
          if (msg.includes('authentication') || msg.includes('verify your email') || msg.includes('permission') || msg.includes('session')) {
            setUnauthorized(true)
          } else {
            setError(err instanceof Error ? err.message : 'Failed to load booking data.')
          }
        }
      } finally {
        if (active) {
          setIsLoading(false)
        }
      }
    }

    void loadInitialData()
    return () => {
      active = false
    }
  }, [])

  const refreshAppointments = async () => {
    try {
      const data = await apiClient<Appointment[]>('/appointments')
      setAppointments(data)
    } catch {
      // Keep existing list on transient refresh error
    }
  }

  const cancelAppointment = async (appointmentId: string, reason: string = 'Cancelled by patient') => {
    await apiClient<Appointment>(`/appointments/${appointmentId}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    })
    await refreshAppointments()
  }

  return {
    currentUser,
    services,
    providers,
    appointments,
    isLoading,
    unauthorized,
    error,
    refreshAppointments,
    cancelAppointment,
  }
}

export function useAvailabilitySlots(serviceId: string | null, dayString: string, providerId?: string | null) {
  const [slots, setSlots] = useState<SlotAvailability[]>([])
  const [isLoadingSlots, setIsLoadingSlots] = useState(false)
  const [slotsError, setSlotsError] = useState<string | null>(null)

  useEffect(() => {
    if (!serviceId || !dayString) return

    let active = true

    const params = new URLSearchParams({
      service_id: serviceId,
      day: dayString,
    })
    if (providerId) {
      params.set('provider_id', providerId)
    }

    async function fetchSlots() {
      setIsLoadingSlots(true)
      setSlotsError(null)
      try {
        const data = await apiClient<SlotAvailability[]>(`/availability?${params.toString()}`)
        if (active) {
          setSlots(data)
        }
      } catch (err) {
        if (active) {
          setSlots([])
          setSlotsError(err instanceof Error ? err.message : 'Unable to check availability.')
        }
      } finally {
        if (active) {
          setIsLoadingSlots(false)
        }
      }
    }

    void fetchSlots()

    return () => {
      active = false
    }
  }, [serviceId, dayString, providerId])

  const effectiveSlots = serviceId && dayString ? slots : []

  return { slots: effectiveSlots, isLoadingSlots, slotsError }
}
