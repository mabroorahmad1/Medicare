import { Link } from 'react-router-dom'
import { Calendar } from 'lucide-react'
import { PageHeader } from '@/components/ui'
import { ScheduleTable } from './ScheduleTable'
import type { Appointment, Provider, User } from '@/types'

export interface AdminAppointmentsSectionProps {
  appointments: Appointment[]
  providers: Provider[]
  currentUser?: User | null
  myProvider?: Provider | null
  onStatusChange: (id: string, newStatus: string, version: number, reason?: string) => Promise<void>
}

export function AdminAppointmentsSection({
  appointments,
  providers,
  currentUser,
  myProvider,
  onStatusChange,
}: AdminAppointmentsSectionProps) {
  const isStaff = currentUser?.role === 'staff'
  const relevantAppointments = isStaff && myProvider
    ? appointments.filter((app) => app.provider_id === myProvider.id)
    : appointments

  return (
    <div className="page-wrap admin-page">
      <PageHeader
        title={isStaff && myProvider ? `My Appointments (${myProvider.display_name})` : isStaff ? 'My Appointments' : 'Appointments'}
        action={
          <Link to={isStaff ? '/staff/calendar' : '/admin/calendar'} className="btn btn-outline btn-sm">
            <Calendar size={14} />
            <span>Schedule Calendar</span>
          </Link>
        }
      />
      <ScheduleTable
        appointments={relevantAppointments}
        providers={isStaff && myProvider ? [myProvider] : providers}
        currentUser={currentUser}
        onStatusChange={onStatusChange}
      />
    </div>
  )
}
