import { useCallback, useEffect, useState } from 'react'
import { apiClient } from '@/api/client'
import type { Appointment, Service, Provider, User } from '@/types'
import type { WeeklyAvailabilityRule, AvailabilityException } from './admin.types'

export function useAdminData(mode: 'admin' | 'staff' = 'admin') {
  const [currentUser, setCurrentUser] = useState<User | null>(null)
  const [appointments, setAppointments] = useState<Appointment[]>([])
  const [services, setServices] = useState<Service[]>([])
  const [providers, setProviders] = useState<Provider[]>([])
  const [rules, setRules] = useState<WeeklyAvailabilityRule[]>([])
  const [exceptions, setExceptions] = useState<AvailabilityException[]>([])
  const [staffList, setStaffList] = useState<User[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [unauthorized, setUnauthorized] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const reloadData = useCallback(async () => {
    try {
      const meRes = await apiClient<User>('/auth/me')
      if (!meRes || !meRes.is_active || meRes.role !== mode) {
        setUnauthorized(true)
        return
      }
      setCurrentUser(meRes)

      if (mode === 'admin') {
        const [apptRes, svcRes, provRes, rulesRes, staffRes, exceptionsRes] = await Promise.all([
          apiClient<Appointment[]>('/admin/appointments'),
          apiClient<Service[]>('/admin/services'),
          apiClient<Provider[]>('/admin/providers'),
          apiClient<WeeklyAvailabilityRule[]>('/admin/availability/rules'),
          apiClient<User[]>('/admin/staff'),
          apiClient<AvailabilityException[]>('/admin/availability/exceptions'),
        ])
        setAppointments(apptRes)
        setServices(svcRes)
        setProviders(provRes)
        setRules(rulesRes)
        setStaffList(staffRes)
        setExceptions(exceptionsRes)
      } else {
        const [apptRes, provRes, rulesRes, exceptionsRes] = await Promise.all([
          apiClient<Appointment[]>('/admin/appointments'),
          apiClient<Provider[]>('/admin/providers'),
          apiClient<WeeklyAvailabilityRule[]>('/admin/availability/rules'),
          apiClient<AvailabilityException[]>('/admin/availability/exceptions'),
        ])
        setAppointments(apptRes)
        setProviders(provRes)
        setRules(rulesRes)
        setExceptions(exceptionsRes)
        setServices([])
        setStaffList([])
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message.toLowerCase() : ''
      if (msg.includes('authentication') || msg.includes('verify your email') || msg.includes('privileges') || msg.includes('permission') || msg.includes('session')) {
        setUnauthorized(true)
      } else {
        setError(err instanceof Error ? err.message : 'Failed to fetch administration data.')
      }
    } finally {
      setIsLoading(false)
    }
  }, [mode])

  useEffect(() => {
    let active = true
    async function init() {
      if (active) {
        await reloadData()
      }
    }
    void init()
    return () => {
      active = false
    }
  }, [reloadData])

  const updateAppointmentStatus = async (
    appointmentId: string,
    newStatus: string,
    expectedVersion: number,
    reason?: string
  ) => {
    await apiClient<Appointment>(`/admin/appointments/${appointmentId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({
        status: newStatus,
        expected_version: expectedVersion,
        reason: reason || undefined,
      }),
    })
    await reloadData()
  }

  const createService = async (serviceData: { name: string; description: string; duration_minutes: number }) => {
    await apiClient<Service>('/admin/services', {
      method: 'POST',
      body: JSON.stringify(serviceData),
    })
    await reloadData()
  }

  const updateService = async (serviceId: string, updateData: Partial<Service>) => {
    await apiClient<Service>(`/admin/services/${serviceId}`, {
      method: 'PATCH',
      body: JSON.stringify(updateData),
    })
    await reloadData()
  }

  const deleteService = async (serviceId: string) => {
    await apiClient(`/admin/services/${serviceId}`, {
      method: 'DELETE',
    })
    await reloadData()
  }

  const createProvider = async (providerData: { display_name: string; service_ids: string[]; slot_minutes: number; user_id?: string; email?: string }) => {
    await apiClient<Provider>('/admin/providers', {
      method: 'POST',
      body: JSON.stringify(providerData),
    })
    await reloadData()
  }

  const updateProvider = async (providerId: string, updateData: Partial<Provider>) => {
    await apiClient<Provider>(`/admin/providers/${providerId}`, {
      method: 'PATCH',
      body: JSON.stringify(updateData),
    })
    await reloadData()
  }

  const deleteProvider = async (providerId: string) => {
    await apiClient(`/admin/providers/${providerId}`, {
      method: 'DELETE',
    })
    await reloadData()
  }

  const saveAvailabilityRule = async (ruleData: {
    provider_id: string
    weekday: number
    start_local: string
    end_local: string
  }) => {
    await apiClient('/admin/availability/rules', {
      method: 'PUT',
      body: JSON.stringify(ruleData),
    })
    await reloadData()
  }

  const createTimeOffException = async (exceptionData: {
    provider_id: string
    date: string
    start_local: string
    end_local: string
    kind: 'time_off' | 'extra_hours'
    reason: string
  }) => {
    await apiClient('/admin/availability/exceptions', {
      method: 'POST',
      body: JSON.stringify(exceptionData),
    })
    await reloadData()
  }

  const deleteException = async (exceptionId: string) => {
    await apiClient(`/admin/availability/exceptions/${exceptionId}`, {
      method: 'DELETE',
    })
    await reloadData()
  }

  const createStaff = async (staffData: {
    email: string
    full_name: string
    password: string
    role?: 'staff' | 'admin'
  }) => {
    await apiClient<User>('/admin/staff', {
      method: 'POST',
      body: JSON.stringify(staffData),
    })
    await reloadData()
  }

  const updateStaff = async (
    userId: string,
    updateData: {
      full_name?: string
      role?: 'staff' | 'admin' | 'patient'
      is_active?: boolean
      password?: string
    }
  ) => {
    await apiClient<User>(`/admin/staff/${userId}`, {
      method: 'PATCH',
      body: JSON.stringify(updateData),
    })
    await reloadData()
  }

  const deleteStaff = async (userId: string) => {
    await apiClient(`/admin/staff/${userId}`, {
      method: 'DELETE',
    })
    await reloadData()
  }

  const myProvider: Provider | null =
    currentUser?.role === 'staff'
      ? providers.find((p) => p.user_id === currentUser.id || (p.email && p.email.toLowerCase() === currentUser.email.toLowerCase())) ||
        providers.find(
          (p) =>
            p.display_name.toLowerCase().includes(currentUser.full_name.toLowerCase()) ||
            currentUser.full_name.toLowerCase().includes(p.display_name.toLowerCase())
        ) ||
        providers[0] ||
        null
      : null

  return {
    currentUser,
    appointments,
    services,
    providers,
    rules,
    exceptions,
    staffList,
    myProvider,
    isLoading,
    unauthorized,
    error,
    reloadData,
    updateAppointmentStatus,
    createService,
    updateService,
    deleteService,
    createProvider,
    updateProvider,
    deleteProvider,
    saveAvailabilityRule,
    createTimeOffException,
    deleteException,
    createStaff,
    updateStaff,
    deleteStaff,
  }
}
