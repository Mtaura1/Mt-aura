import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { KeyRound, Lock, Pencil, Plus, RefreshCw, Trash2, Users } from 'lucide-react'
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Field,
  Input,
  Modal,
  PageHeader,
  Skeleton,
  Textarea,
} from '../../components/ui'
import { platformService } from '../../services/platformService'
import { useToast } from '../../context/ToastContext'
import { isRequired, validateForm } from '../../utils/validate'
import { slugify, truncate } from '../../utils/format'

const EMPTY_FORM = { name: '', label: '', description: '' }

/** Super Admin — role management for the platform permission model. */
export default function Roles() {
  const toast = useToast()

  const [roles, setRoles] = useState([])
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)

  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState(null) // role being edited, or null when creating
  const [form, setForm] = useState(EMPTY_FORM)
  const [nameEdited, setNameEdited] = useState(false)
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)

  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setFailed(false)
    const res = await platformService.listRoles()
    if (res.error) {
      toast.error(res.error)
      setFailed(true)
    }
    setRoles(res.data || [])
    setLoading(false)
  }, [toast])

  useEffect(() => {
    load()
  }, [load])

  const openCreate = () => {
    setEditing(null)
    setNameEdited(false)
    setForm(EMPTY_FORM)
    setErrors({})
    setFormOpen(true)
  }

  const openEdit = (role) => {
    setEditing(role)
    setNameEdited(true)
    setForm({ name: role.name || '', label: role.label || '', description: role.description || '' })
    setErrors({})
    setFormOpen(true)
  }

  const handleLabelChange = (value) => {
    setForm((f) => ({ ...f, label: value, name: !nameEdited && !editing ? slugify(value) : f.name }))
  }

  const submitForm = async () => {
    const validation = validateForm(form, {
      label: (v) => isRequired(v, 'Label'),
      name: (v) => {
        const err = isRequired(v, 'Name')
        if (err) return err
        if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(v)) return 'Use lowercase letters, numbers and dashes (e.g. support_agent).'
        return null
      },
    })
    setErrors(validation)
    if (Object.keys(validation).length > 0) return
    setSaving(true)
    const payload = { name: form.name, label: form.label.trim(), description: form.description.trim() }
    const res = editing ? await platformService.updateRole(editing.id, payload) : await platformService.createRole(payload)
    setSaving(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success(editing ? `${payload.label} was updated.` : `${payload.label} was created — grant its permissions next.`)
    setFormOpen(false)
    load()
  }

  const openDelete = (role) => {
    if (role.is_system) {
      toast.error('System roles cannot be deleted.')
      return
    }
    setDeleteTarget(role)
  }

  const confirmDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    const res = await platformService.deleteRole(deleteTarget.id)
    setDeleting(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success(`${deleteTarget.label || deleteTarget.name} was deleted.`)
    setDeleteTarget(null)
    load()
  }

  return (
    <>
      <PageHeader
        title="Roles"
        description="Define the roles that shape what each person can do across MT Aura"
        actions={
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" /> Create role
          </Button>
        }
      />

      {/* Info card */}
      <Card className="mb-5 flex flex-col gap-4 p-4 sm:flex-row sm:items-center">
        <div className="flex flex-1 items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-super-softer text-super">
            <KeyRound className="h-5 w-5" />
          </span>
          <p className="text-sm text-ink-600">
            Grant capabilities to each role in the{' '}
            <Link to="/super-admin/permissions" className="font-semibold text-super hover:underline">
              Permissions console
            </Link>
            .
          </p>
        </div>
        <div className="flex flex-1 items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-super-softer text-super">
            <Users className="h-5 w-5" />
          </span>
          <p className="text-sm text-ink-600">
            Assign roles to people from{' '}
            <Link to="/super-admin/users" className="font-semibold text-super hover:underline">
              All Users
            </Link>
            .
          </p>
        </div>
      </Card>

      {/* Role grid */}
      {loading ? (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Card key={i} className="p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-2">
                  <Skeleton className="h-5 w-32" />
                  <Skeleton className="h-4 w-24" />
                </div>
                <Skeleton className="h-6 w-16 rounded-full" />
              </div>
              <Skeleton className="mt-4 h-3 w-full" />
              <Skeleton className="mt-2 h-3 w-3/4" />
              <div className="mt-5 space-y-2 border-t border-ink-50 pt-4">
                <Skeleton className="h-5 w-28 rounded-full" />
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-2/3" />
              </div>
            </Card>
          ))}
        </div>
      ) : failed ? (
        <Card>
          <EmptyState
            title="Couldn't load roles"
            description="The roles table may not be set up yet — run database/schema.sql in Supabase."
            action={
              <Button onClick={load}>
                <RefreshCw className="h-4 w-4" /> Try again
              </Button>
            }
          />
        </Card>
      ) : roles.length === 0 ? (
        <Card>
          <EmptyState
            title="No roles yet"
            description="Create your first role to start shaping staff permissions."
            action={
              <Button onClick={openCreate}>
                <Plus className="h-4 w-4" /> Create role
              </Button>
            }
          />
        </Card>
      ) : (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {roles.map((r) => {
            const perms = r.role_permissions || []
            return (
              <Card key={r.id} hover className="flex flex-col p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="truncate font-display text-base font-bold text-ink-900">{r.label || r.name}</h3>
                    <code className="mt-1 inline-block rounded-md bg-ink-100 px-1.5 py-0.5 text-xs font-semibold text-ink-500">{r.name}</code>
                  </div>
                  {r.is_system ? (
                    <Badge color="purple" dot>
                      <Lock className="h-3 w-3" /> System
                    </Badge>
                  ) : (
                    <div className="flex shrink-0 gap-1.5">
                      <Button variant="outline" size="xs" className="px-2" onClick={() => openEdit(r)} aria-label={`Edit ${r.label || r.name}`}>
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="xs"
                        className="px-2 text-red-600 hover:bg-red-50 hover:text-red-700"
                        onClick={() => openDelete(r)}
                        aria-label={`Delete ${r.label || r.name}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  )}
                </div>
                <p className="mt-3 text-sm leading-relaxed text-ink-500">{truncate(r.description || 'No description provided.', 110)}</p>
                <div className="flex-1" />
                <div className="mt-4 border-t border-ink-50 pt-4">
                  <Badge color="purple" dot>
                    {perms.length} permissions
                  </Badge>
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {perms.slice(0, 6).map((rp, i) => (
                      <code
                        key={`${r.id}-${rp.permissions?.key || i}`}
                        className="rounded-md bg-super-softer px-1.5 py-0.5 text-[11px] font-semibold text-super-dark ring-1 ring-inset ring-super/20"
                      >
                        {rp.permissions?.key}
                      </code>
                    ))}
                    {perms.length > 6 && (
                      <span className="rounded-md bg-ink-50 px-1.5 py-0.5 text-[11px] font-semibold text-ink-500 ring-1 ring-inset ring-ink-100">
                        +{perms.length - 6} more
                      </span>
                    )}
                    {perms.length === 0 && <span className="text-xs text-ink-400">No permissions granted yet</span>}
                  </div>
                </div>
              </Card>
            )
          })}
        </div>
      )}

      {/* Create / edit role */}
      <Modal
        open={formOpen}
        onClose={() => !saving && setFormOpen(false)}
        title={editing ? `Edit role — ${editing.label || editing.name}` : 'Create role'}
        description={editing ? 'Rename or re-describe this custom role.' : 'Roles are granted capabilities in the Permissions console after creation.'}
        size="md"
        footer={
          <>
            <Button variant="outline" onClick={() => setFormOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button onClick={submitForm} loading={saving}>
              {editing ? 'Save changes' : 'Create role'}
            </Button>
          </>
        }
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Label" required error={errors.label} hint="Shown across the console (e.g. Support Agent)">
            <Input
              value={form.label}
              error={errors.label}
              onChange={(e) => handleLabelChange(e.target.value)}
              placeholder="Support Agent"
              autoComplete="off"
            />
          </Field>
          <Field label="Name (slug)" required error={errors.name} hint="Machine key used by policies — lowercase with dashes.">
            <Input
              value={form.name}
              error={errors.name}
              onChange={(e) => {
                setNameEdited(true)
                setForm({ ...form, name: e.target.value.trim().toLowerCase() })
              }}
              placeholder="support-agent"
              autoComplete="off"
            />
          </Field>
          <Field label="Description" className="sm:col-span-2">
            <Textarea
              rows={3}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="What can people with this role do?"
            />
          </Field>
        </div>
      </Modal>

      {/* Delete role */}
      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => !deleting && setDeleteTarget(null)}
        onConfirm={confirmDelete}
        loading={deleting}
        title="Delete role"
        message={`Delete the “${deleteTarget?.label || deleteTarget?.name}” role? Anyone holding this role keeps their account but immediately loses its permissions. This cannot be undone.`}
        confirmText="Delete role"
      />
    </>
  )
}
