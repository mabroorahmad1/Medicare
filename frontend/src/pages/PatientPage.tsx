import { Routes, Route, Navigate } from 'react-router-dom'
import { PageSkeleton, PageError } from '@/components/ui'
import { PatientShell } from '@/features/patient/PatientShell'
import { BookingSection } from '@/features/patient/BookingSection'
import { AppointmentsListSection } from '@/features/patient/AppointmentsListSection'
import { PatientDetailsSection } from '@/features/patient/PatientDetailsSection'
import { usePatientData } from '@/features/patient/usePatientBooking'

export function PatientPage() {
  const {
    currentUser,
    services,
    providers,
    appointments,
    isLoading,
    unauthorized,
    error,
    refreshAppointments,
    cancelAppointment,
  } = usePatientData()

  if (isLoading) {
    return <PageSkeleton message="Verifying access and loading dashboard…" />
  }

  if (unauthorized || !currentUser || (currentUser.role !== 'patient' && currentUser.role !== 'customer')) {
    return <Navigate to="/login" replace />
  }

  if (error) {
    return <PageError message={error} onRetry={refreshAppointments} />
  }

  return (
    <PatientShell currentUser={currentUser}>
      <Routes>
        <Route
          index
          element={
            <BookingSection
              services={services}
              providers={providers}
              onBookingSuccess={refreshAppointments}
            />
          }
        />
        <Route
          path="appointments"
          element={
            <AppointmentsListSection
              appointments={appointments}
              onCancel={cancelAppointment}
            />
          }
        />
        <Route
          path="details"
          element={<PatientDetailsSection currentUser={currentUser} />}
        />
        <Route
          path="*"
          element={
            <BookingSection
              services={services}
              providers={providers}
              onBookingSuccess={refreshAppointments}
            />
          }
        />
      </Routes>
    </PatientShell>
  )
}
