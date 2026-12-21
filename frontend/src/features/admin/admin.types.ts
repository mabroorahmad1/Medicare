import type { Appointment, Service, Provider, User } from '@/types'

export interface WeeklyAvailabilityRule {
  id?: string
  provider_id: string
  weekday: number // 0 = Mon, 6 = Sun
  start_local: string // HH:MM
  end_local: string // HH:MM
}

export interface AvailabilityException {
  id?: string
  provider_id: string
  date: string // YYYY-MM-DD
  start_local: string
  end_local: string
  kind: 'time_off' | 'extra_hours'
  reason: string
}

export interface AdminDashboardData {
  appointments: Appointment[]
  services: Service[]
  providers: Provider[]
  users: User[]
  rules: WeeklyAvailabilityRule[]
  currentUser: User | null
}
