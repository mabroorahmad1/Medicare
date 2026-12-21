import { useState } from 'react'
import { Plus, Stethoscope, Edit2, Trash2 } from 'lucide-react'
import { AlertBanner, Button, GlassCard, Modal, PageHeader, Status } from '@/components/ui'
import type { Service } from '@/types'

export interface AdminServicesSectionProps {
  services: Service[]
  onCreateService: (data: { name: string; description: string; duration_minutes: number }) => Promise<void>
  onUpdateService: (id: string, data: Partial<Service>) => Promise<void>
  onDeleteService: (id: string) => Promise<void>
}

export function AdminServicesSection({
  services,
  onCreateService,
  onUpdateService,
  onDeleteService,
}: AdminServicesSectionProps) {
  const [showAddModal, setShowAddModal] = useState(false)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [duration, setDuration] = useState(30)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [editingService, setEditingService] = useState<Service | null>(null)
  const [editName, setEditName] = useState('')
  const [editDescription, setEditDescription] = useState('')
  const [editDuration, setEditDuration] = useState(30)

  const [deletingService, setDeletingService] = useState<Service | null>(null)

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return
    setError(null)
    setIsSubmitting(true)
    try {
      await onCreateService({
        name: name.trim(),
        description: description.trim() || 'General clinical consultation',
        duration_minutes: Number(duration),
      })
      setShowAddModal(false)
      setName('')
      setDescription('')
      setDuration(30)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create service.')
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!editingService || !editName.trim()) return
    setError(null)
    setIsSubmitting(true)
    try {
      await onUpdateService(editingService.id, {
        name: editName.trim(),
        description: editDescription.trim() || 'General clinical consultation',
        duration_minutes: Number(editDuration),
      })
      setEditingService(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update service.')
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleDelete = async () => {
    if (!deletingService) return
    setError(null)
    setIsSubmitting(true)
    try {
      await onDeleteService(deletingService.id)
      setDeletingService(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete service.')
    } finally {
      setIsSubmitting(false)
    }
  }

  const toggleServiceActive = async (svc: Service) => {
    try {
      await onUpdateService(svc.id, { is_active: !svc.is_active })
    } catch {
      // Handled by hook reload
    }
  }

  const openEditModal = (svc: Service) => {
    setEditingService(svc)
    setEditName(svc.name)
    setEditDescription(svc.description || '')
    setEditDuration(svc.duration_minutes || 30)
    setError(null)
  }

  return (
    <div className="page-wrap admin-page">
      <PageHeader
        title="Services"
        action={
          <Button onClick={() => setShowAddModal(true)}>
            <Plus size={16} /> Add service
          </Button>
        }
      />

      {error && !showAddModal && !editingService && (
        <AlertBanner variant="error" onDismiss={() => setError(null)} className="mb-16">
          {error}
        </AlertBanner>
      )}

      <div className="catalogue-grid">
        {services.map((svc) => (
          <GlassCard hoverEffect className="catalogue-card admin-item-card" key={svc.id}>
            <div className="admin-item-card-top">
              <span className="service-glyph">
                <Stethoscope size={18} />
              </span>
              <Status>{svc.is_active ? 'Active' : 'Inactive'}</Status>
            </div>

            <h2 className="admin-item-title">{svc.name}</h2>
            <p className="admin-item-meta">
              <span className="tabular-nums font-medium">{svc.duration_minutes} min</span> · In person
            </p>
            {svc.description && (
              <p className="admin-item-desc">{svc.description}</p>
            )}

            <div className="admin-item-footer">
              <div className="admin-item-actions-left">
                <button
                  type="button"
                  className="admin-link-action"
                  onClick={() => openEditModal(svc)}
                >
                  <Edit2 size={13} /> Edit
                </button>
                <span className="admin-action-dot">·</span>
                <button
                  type="button"
                  className={`admin-link-action ${svc.is_active ? 'action-muted' : 'action-success'}`}
                  onClick={() => toggleServiceActive(svc)}
                >
                  {svc.is_active ? 'Deactivate' : 'Activate'}
                </button>
              </div>

              <button
                type="button"
                className="admin-icon-danger"
                onClick={() => setDeletingService(svc)}
                title="Delete service"
                aria-label={`Delete ${svc.name}`}
              >
                <Trash2 size={14} />
              </button>
            </div>
          </GlassCard>
        ))}
      </div>

      {showAddModal && (
        <Modal
          title="Add New Clinical Service"
          onClose={() => setShowAddModal(false)}
        >
          <form onSubmit={handleCreate} className="ui-modal-form">
            {error && <AlertBanner variant="error">{error}</AlertBanner>}

            <label className="form-field">
              <span className="field-label">Service Name *</span>
              <input
                required
                className="glass-input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Clinical consultation name"
              />
            </label>

            <label className="form-field">
              <span className="field-label">Duration (minutes) *</span>
              <input
                type="number"
                min={5}
                max={240}
                step={5}
                required
                className="glass-input"
                value={duration}
                onChange={(e) => setDuration(Number(e.target.value))}
              />
            </label>

            <label className="form-field">
              <span className="field-label">Description</span>
              <textarea
                rows={3}
                className="glass-input modal-textarea"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Brief clinical description or preparation instructions"
              />
            </label>

            <div className="ui-modal-actions">
              <Button type="button" kind="outline" onClick={() => setShowAddModal(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting ? 'Saving…' : 'Save Service'}
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {editingService && (
        <Modal
          title="Edit Clinical Service"
          onClose={() => setEditingService(null)}
        >
          <form onSubmit={handleUpdate} className="ui-modal-form">
            {error && <AlertBanner variant="error">{error}</AlertBanner>}

            <label className="form-field">
              <span className="field-label">Service Name *</span>
              <input
                required
                className="glass-input"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
              />
            </label>

            <label className="form-field">
              <span className="field-label">Duration (minutes) *</span>
              <input
                type="number"
                min={5}
                max={240}
                step={5}
                required
                className="glass-input"
                value={editDuration}
                onChange={(e) => setEditDuration(Number(e.target.value))}
              />
            </label>

            <label className="form-field">
              <span className="field-label">Description</span>
              <textarea
                rows={3}
                className="glass-input modal-textarea"
                value={editDescription}
                onChange={(e) => setEditDescription(e.target.value)}
              />
            </label>

            <div className="ui-modal-actions">
              <Button type="button" kind="outline" onClick={() => setEditingService(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting ? 'Updating…' : 'Save Changes'}
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {deletingService && (
        <Modal
          title="Delete Service"
          onClose={() => setDeletingService(null)}
          size="sm"
        >
          <p className="modal-body-copy">
            Are you sure you want to delete <strong>{deletingService.name}</strong>? It will be removed from practice offerings and unassigned from care team practitioners.
          </p>
          <div className="ui-modal-actions">
            <Button
              type="button"
              kind="outline"
              onClick={() => setDeletingService(null)}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button
              type="button"
              kind="danger"
              onClick={handleDelete}
              disabled={isSubmitting}
            >
              {isSubmitting ? 'Deleting…' : 'Delete Service'}
            </Button>
          </div>
        </Modal>
      )}
    </div>
  )
}
