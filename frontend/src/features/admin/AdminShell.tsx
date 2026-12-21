import {
  Calendar,
  CalendarDays,
  Clock3,
  Settings2,
  Stethoscope,
  Users,
} from 'lucide-react'
import { MainToolbar } from '@/components/ui'
import type { User } from '@/types'

export interface AdminShellProps {
  currentUser: User | null
  children: React.ReactNode
}

export function AdminShell({ currentUser, children }: AdminShellProps) {
  const isAdmin = currentUser?.role === 'admin'
  const basePath = isAdmin ? '/admin' : '/staff'

  const links = [
    {
      label: 'Appointments',
      to: `${basePath}/appointments`,
      icon: <CalendarDays size={15} />,
    },
    {
      label: 'Calendar',
      to: `${basePath}/calendar`,
      icon: <Calendar size={15} />,
    },
    ...(isAdmin
      ? [
          {
            label: 'Services',
            to: '/admin/services',
            icon: <Settings2 size={15} />,
          },
          {
            label: 'Care team',
            to: '/admin/team',
            icon: <Stethoscope size={15} />,
          },
        ]
      : []),
    {
      label: 'Availability',
      to: `${basePath}/availability`,
      icon: <Clock3 size={15} />,
    },
    ...(isAdmin
      ? [
          {
            label: 'Staff access',
            to: '/admin/staff',
            icon: <Users size={15} />,
          },
        ]
      : []),
  ]

  return (
    <div className="clinical-app-shell admin-workspace">
      <MainToolbar
        home={`${basePath}/appointments`}
        currentUser={currentUser}
        links={links}
      />
      <main className="clinical-page-content">
        {children}
      </main>
    </div>
  )
}
