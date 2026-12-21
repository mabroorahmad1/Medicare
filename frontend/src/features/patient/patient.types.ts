import type { UserRole, AppointmentStatus, User, Service, Provider, SlotAvailability, Appointment } from '@/types'

export type { UserRole, AppointmentStatus, User, Service, Provider, SlotAvailability, Appointment }

export interface BookingFormState {
  selectedService: Service | null
  selectedProvider: Provider | null
  selectedDate: string // YYYY-MM-DD
  selectedSlot: SlotAvailability | null
}
