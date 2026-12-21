import { CalendarDays, Clock3, UserCheck } from 'lucide-react'
import { MainToolbar } from '@/components/ui'
import type { User } from '@/types'

export interface PatientShellProps {
  currentUser: User | null
  children: React.ReactNode
}

export function PatientShell({ currentUser, children }: PatientShellProps) {
  return (
    <div className="clinical-app-shell">
      <MainToolbar
        home="/book"
        currentUser={currentUser}
        links={[
          {
            label: 'Book a visit',
            to: '/book',
            icon: <CalendarDays size={15} />,
          },
          {
            label: 'My appointments',
            to: '/book/appointments',
            icon: <Clock3 size={15} />,
          },
          {
            label: 'My details',
            to: '/book/details',
            icon: <UserCheck size={15} />,
          },
        ]}
      />
      <main className="clinical-page-content">
        {children}
      </main>
    </div>
  )
}
