import { useState } from 'react'
import { Plus, Edit2, Trash2, AlertCircle, CheckCircle2, Info } from 'lucide-react'
import { AlertBanner, Button, GlassCard, Modal, PageHeader, Status } from '@/components/ui'
import { getInitials } from '@/lib/utils'
import type { Provider, Service, User } from '@/types'

export interface AdminTeamSectionProps {
  providers: Provider[]
  services: Service[]
  staffList: User[]
  onCreateProvider: (data: {
    display_name: string
    service_ids: string[]
    slot_minutes: number
    user_id?: string
    email?: string
  }) => Promise<void>
  onUpdateProvider: (id: string, data: Partial<Provider>) => Promise<void>
  onDeleteProvider: (id: string) => Promise<void>
}

export function AdminTeamSection({
  providers,
  services,
  staffList,
  onCreateProvider,
  onUpdateProvider,
  onDeleteProvider,
}: AdminTeamSectionProps) {
  const [showAddModal, setShowAddModal] = useState(false)
  const [selectedStaffId, setSelectedStaffId] = useState('')
  const [selectedServiceIds, setSelectedServiceIds] = useState<string[]>([])
  const [slotMinutes, setSlotMinutes] = useState(30)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [editingProvider, setEditingProvider] = useState<Provider | null>(null)
  const [editServiceIds, setEditServiceIds] = useState<string[]>([])
  const [isUpdatingServices, setIsUpdatingServices] = useState(false)
  const [editError, setEditError] = useState<string | null>(null)

  const [deletingProvider, setDeletingProvider] = useState<Provider | null>(null)

  const staffMembers = staffList.filter((u) => u.role === 'staff' && u.is_active)
  const selectedStaff = staffMembers.find((s) => s.id === selectedStaffId)

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedStaff) {
      setError('Please select an active staff member from the dropdown.')
      return
    }

    setError(null)
    setIsSubmitting(true)
    try {
      await onCreateProvider({
        display_name: selectedStaff.full_name,
        user_id: selectedStaff.id,
        email: selectedStaff.email,
        service_ids: selectedServiceIds,
        slot_minutes: Number(slotMinutes),
      })
      setShowAddModal(false)
      setSelectedStaffId('')
      setSelectedServiceIds([])
      setSlotMinutes(30)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to add practitioner.')
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleUpdateServices = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!editingProvider) return

    setEditError(null)
    setIsUpdatingServices(true)
    try {
      await onUpdateProvider(editingProvider.id, {
        service_ids: editServiceIds,
      })
      setEditingProvider(null)
      setEditServiceIds([])
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Unable to update practitioner services.')
    } finally {
      setIsUpdatingServices(false)
    }
  }

  const handleDeleteProvider = async () => {
    if (!deletingProvider) return
    setError(null)
    setIsSubmitting(true)
    try {
      await onDeleteProvider(deletingProvider.id)
      setDeletingProvider(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to remove practitioner from care team.')
    } finally {
      setIsSubmitting(false)
    }
  }

  const toggleProviderActive = async (prov: Provider) => {
    try {
      await onUpdateProvider(prov.id, { is_active: !prov.is_active })
    } catch {
      // Handled by hook reload
    }
  }

  const toggleAddService = (svcId: string) => {
    setSelectedServiceIds((prev) =>
      prev.includes(svcId) ? prev.filter((id) => id !== svcId) : [...prev, svcId]
    )
  }

  const toggleEditService = (svcId: string) => {
    setEditServiceIds((prev) =>
      prev.includes(svcId) ? prev.filter((id) => id !== svcId) : [...prev, svcId]
    )
  }

  return (
    <div className="page-wrap admin-page">
      <PageHeader
        title="Care team"
        action={
          <Button onClick={() => setShowAddModal(true)}>
            <Plus size={16} /> Add practitioner
          </Button>
        }
      />

      {error && !showAddModal && (
        <AlertBanner variant="error" onDismiss={() => setError(null)} className="mb-16">
          {error}
        </AlertBanner>
      )}

      <div className="catalogue-grid">
        {providers.map((doc, idx) => {
          const avatarStyle = idx % 3 === 0 ? 'sage' : idx % 3 === 1 ? 'blue' : 'rose'
          const initials = getInitials(doc.display_name)
          const offeredServices = services.filter((s) => doc.service_ids?.includes(s.id))
          const hasAssignedServices = offeredServices.length > 0

          return (
            <GlassCard hoverEffect className="team-card admin-item-card" key={doc.id}>
              <div className="team-card-top">
                <span className={`avatar provider-avatar ${avatarStyle}`}>{initials}</span>
                <Status>{doc.is_active ? 'Active' : 'Inactive'}</Status>
              </div>
              <h2 className="admin-item-title">{doc.display_name}</h2>
              <p className="admin-item-meta">
                {doc.specialty || 'Clinical Practitioner'}
                {doc.email ? ` · ${doc.email}` : ''}
              </p>

              <div className="team-services-block">
                {hasAssignedServices ? (
                  <div className="team-service-pills">
                    {offeredServices.map((s) => (
                      <span key={s.id} className="team-service-pill">
                        {s.name}
                      </span>
                    ))}
                  </div>
                ) : (
                  <span className="team-unassigned-warning">
                    <AlertCircle size={12} /> No services assigned (Hidden from patients)
                  </span>
                )}
              </div>

              <div className="admin-item-footer">
                <div className="admin-item-actions-left">
                  <button
                    type="button"
                    className="admin-link-action"
                    onClick={() => {
                      setEditingProvider(doc)
                      setEditServiceIds(doc.service_ids || [])
                      setEditError(null)
                    }}
                  >
                    <Edit2 size={13} /> Edit services
                  </button>
                  <span className="admin-action-dot">·</span>
                  <button
                    type="button"
                    className={`admin-link-action ${doc.is_active ? 'action-muted' : 'action-success'}`}
                    onClick={() => toggleProviderActive(doc)}
                  >
                    {doc.is_active ? 'Deactivate' : 'Activate'}
                  </button>
                </div>

                <button
                  type="button"
                  className="admin-icon-danger"
                  onClick={() => setDeletingProvider(doc)}
                  title="Remove from care team"
                  aria-label={`Remove ${doc.display_name} from care team`}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </GlassCard>
          )
        })}
      </div>

      {showAddModal && (
        <Modal
          title="Add Practitioner from Staff"
          subtitle="Select a verified staff member to add to the Care Team. Only staff members can be assigned as clinical practitioners."
          onClose={() => {
            setShowAddModal(false)
            setSelectedStaffId('')
            setSelectedServiceIds([])
          }}
        >
          <form onSubmit={handleCreate} className="ui-modal-form">
            {error && <AlertBanner variant="error">{error}</AlertBanner>}

            <label className="form-field">
              <span className="field-label">Select Staff Member *</span>
              <select
                required
                className="glass-input"
                value={selectedStaffId}
                onChange={(e) => setSelectedStaffId(e.target.value)}
              >
                <option value="">Choose an active staff member…</option>
                {staffMembers.map((staff) => {
                  const alreadyInTeam = providers.some(
                    (p) => p.user_id === staff.id || (p.email && p.email.toLowerCase() === staff.email.toLowerCase())
                  )
                  return (
                    <option key={staff.id} value={staff.id} disabled={alreadyInTeam}>
                      {staff.full_name} ({staff.email}) {alreadyInTeam ? '— (Already in Care Team)' : ''}
                    </option>
                  )
                })}
              </select>
            </label>

            {staffMembers.length === 0 && (
              <AlertBanner variant="warning">
                No active staff accounts found. Please create a staff account in the Staff tab first.
              </AlertBanner>
            )}

            {selectedStaff && (
              <div className="modal-staff-preview">
                <div className="modal-staff-preview-name">{selectedStaff.full_name}</div>
                <div className="modal-staff-preview-sub">
                  {selectedStaff.email} · Verified Practice Staff
                </div>
              </div>
            )}

            <label className="form-field">
              <span className="field-label">Consultation Slot Duration</span>
              <select
                className="glass-input"
                value={slotMinutes}
                onChange={(e) => setSlotMinutes(Number(e.target.value))}
              >
                <option value={15}>15 minutes</option>
                <option value={30}>30 minutes</option>
                <option value={45}>45 minutes</option>
                <option value={60}>60 minutes</option>
              </select>
            </label>

            <div className="form-field">
              <span className="field-label">Assign Clinical Services</span>
              <span className="field-hint">
                Assigning at least one service makes this practitioner visible and bookable by patients.
              </span>
              <div className="modal-checkbox-list">
                {services.length === 0 ? (
                  <span className="field-hint">No services available.</span>
                ) : (
                  services.map((svc) => (
                    <label key={svc.id} className="modal-checkbox-item">
                      <input
                        type="checkbox"
                        checked={selectedServiceIds.includes(svc.id)}
                        onChange={() => toggleAddService(svc.id)}
                      />
                      <span>{svc.name}</span>
                      <span className="modal-checkbox-meta">{svc.duration_minutes}m</span>
                    </label>
                  ))
                )}
              </div>
            </div>

            <div className="ui-modal-actions">
              <Button
                type="button"
                kind="outline"
                onClick={() => {
                  setShowAddModal(false)
                  setSelectedStaffId('')
                  setSelectedServiceIds([])
                }}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isSubmitting || !selectedStaffId}>
                {isSubmitting ? 'Adding…' : 'Save Practitioner'}
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {editingProvider && (
        <Modal
          title={`Edit Services: ${editingProvider.display_name}`}
          subtitle="Select which clinical services this practitioner is authorized to offer to patients."
          onClose={() => setEditingProvider(null)}
        >
          <form onSubmit={handleUpdateServices} className="ui-modal-form">
            {editError && <AlertBanner variant="error">{editError}</AlertBanner>}

            <div className="modal-checkbox-list">
              {services.map((svc) => (
                <label key={svc.id} className="modal-checkbox-item">
                  <input
                    type="checkbox"
                    checked={editServiceIds.includes(svc.id)}
                    onChange={() => toggleEditService(svc.id)}
                  />
                  <span>{svc.name}</span>
                  <span className="modal-checkbox-meta">{svc.duration_minutes}m</span>
                </label>
              ))}
            </div>

            {editServiceIds.length === 0 ? (
              <div className="modal-inline-status status-warn">
                <AlertCircle size={14} />
                <span>Removing all services will hide this practitioner from the patient booking calendar.</span>
              </div>
            ) : (
              <div className="modal-inline-status status-ok">
                <CheckCircle2 size={14} />
                <span>
                  {editServiceIds.length} service{editServiceIds.length > 1 ? 's' : ''} assigned and bookable.
                </span>
              </div>
            )}

            <div className="ui-modal-actions">
              <Button type="button" kind="outline" onClick={() => setEditingProvider(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={isUpdatingServices}>
                {isUpdatingServices ? 'Saving…' : 'Save Services'}
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {deletingProvider && (
        <Modal
          title="Remove from Care Team"
          onClose={() => setDeletingProvider(null)}
          size="sm"
        >
          <p className="modal-body-copy">
            Are you sure you want to remove <strong>{deletingProvider.display_name}</strong> from the Care Team?
          </p>
          <div className="modal-info-callout">
            <Info size={15} className="modal-info-icon" />
            <div>
              <strong>Staff account remains active:</strong> This removes the practitioner from clinical services and booking. Their staff account remains preserved and they can be added back to the Care Team at any time.
            </div>
          </div>
          <div className="ui-modal-actions">
            <Button
              type="button"
              kind="outline"
              onClick={() => setDeletingProvider(null)}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button
              type="button"
              kind="danger"
              onClick={handleDeleteProvider}
              disabled={isSubmitting}
            >
              {isSubmitting ? 'Removing…' : 'Remove Practitioner'}
            </Button>
          </div>
        </Modal>
      )}
    </div>
  )
}
