import { Routes, Route, Navigate } from 'react-router-dom'
import { PageSkeleton, PageError } from '@/components/ui'
import { AdminShell } from '@/features/admin/AdminShell'
import { AdminAppointmentsSection } from '@/features/admin/AdminAppointmentsSection'
import { AdminCalendarSection } from '@/features/admin/AdminCalendarSection'
import { AdminServicesSection } from '@/features/admin/AdminServicesSection'
import { AdminTeamSection } from '@/features/admin/AdminTeamSection'
import { AdminAvailabilitySection } from '@/features/admin/AdminAvailabilitySection'
import { AdminStaffSection } from '@/features/admin/AdminStaffSection'
import { useAdminData } from '@/features/admin/useAdminData'

export function AdminPage({ mode = 'admin' }: { mode?: 'admin' | 'staff' }) {
  const {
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
  } = useAdminData(mode)

  if (isLoading) {
    return <PageSkeleton message="Verifying access and loading schedule…" />
  }

  if (unauthorized || !currentUser || currentUser.role !== mode) {
    return <Navigate to="/login" replace />
  }

  if (error) {
    return <PageError message={error} onRetry={reloadData} />
  }

  const isAdmin = currentUser.role === 'admin'
  const basePath = isAdmin ? '/admin' : '/staff'

  return (
    <AdminShell currentUser={currentUser}>
      <Routes>
        <Route index element={<Navigate to={`${basePath}/appointments`} replace />} />
        <Route
          path="appointments"
          element={
            <AdminAppointmentsSection
              appointments={appointments}
              providers={providers}
              currentUser={currentUser}
              myProvider={myProvider}
              onStatusChange={updateAppointmentStatus}
            />
          }
        />
        <Route
          path="calendar"
          element={
            <AdminCalendarSection
              currentUser={currentUser}
              appointments={appointments}
              providers={providers}
              rules={rules}
              exceptions={exceptions}
              myProvider={myProvider}
              onStatusChange={updateAppointmentStatus}
            />
          }
        />
        <Route
          path="services"
          element={
            isAdmin ? (
              <AdminServicesSection
                services={services}
                onCreateService={createService}
                onUpdateService={updateService}
                onDeleteService={deleteService}
              />
            ) : (
              <Navigate to="/login" replace />
            )
          }
        />
        <Route
          path="team"
          element={
            isAdmin ? (
              <AdminTeamSection
                providers={providers}
                services={services}
                staffList={staffList}
                onCreateProvider={createProvider}
                onUpdateProvider={updateProvider}
                onDeleteProvider={deleteProvider}
              />
            ) : (
              <Navigate to="/login" replace />
            )
          }
        />
        <Route
          path="availability"
          element={
            <AdminAvailabilitySection
              providers={providers}
              rules={rules}
              exceptions={exceptions}
              currentUser={currentUser}
              myProvider={myProvider}
              onSaveRule={saveAvailabilityRule}
              onException={createTimeOffException}
              onDeleteException={deleteException}
            />
          }
        />
        <Route
          path="staff"
          element={
            isAdmin ? (
              <AdminStaffSection
                staffList={staffList}
                currentUser={currentUser}
                onCreateStaff={createStaff}
                onUpdateStaff={updateStaff}
                onDeleteStaff={deleteStaff}
              />
            ) : (
              <Navigate to="/login" replace />
            )
          }
        />
        <Route path="*" element={<Navigate to={`${basePath}/appointments`} replace />} />
      </Routes>
    </AdminShell>
  )
}
