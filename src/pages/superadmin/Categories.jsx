import { useCallback, useEffect, useState } from 'react'
import { FolderPlus, Package, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react'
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
  Toggle,
} from '../../components/ui'
import { platformService } from '../../services/platformService'
import { useToast } from '../../context/ToastContext'
import { isRequired, isUrl, validateForm } from '../../utils/validate'
import { formatNumber, slugify, truncate } from '../../utils/format'

const EMPTY_FORM = { name: '', slug: '', description: '', image_url: '', is_active: true }

/** Super Admin — storefront category management. */
export default function Categories() {
  const toast = useToast()

  const [cats, setCats] = useState([])
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)

  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState(null) // category being edited, or null when creating
  const [form, setForm] = useState(EMPTY_FORM)
  const [slugEdited, setSlugEdited] = useState(false)
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)

  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setFailed(false)
    const res = await platformService.listAllCategories({ withCounts: true })
    if (res.error) {
      toast.error(res.error)
      setFailed(true)
    }
    setCats(res.data || [])
    setLoading(false)
  }, [toast])

  useEffect(() => {
    load()
  }, [load])

  const openCreate = () => {
    setEditing(null)
    setSlugEdited(false)
    setForm(EMPTY_FORM)
    setErrors({})
    setFormOpen(true)
  }

  const openEdit = (c) => {
    setEditing(c)
    setSlugEdited(true) // never silently re-slug an existing category
    setForm({
      name: c.name || '',
      slug: c.slug || '',
      description: c.description || '',
      image_url: c.image_url || '',
      is_active: !!c.is_active,
    })
    setErrors({})
    setFormOpen(true)
  }

  const handleNameChange = (value) => {
    setForm((f) => ({ ...f, name: value, slug: !slugEdited ? slugify(value) : f.slug }))
  }

  const submitForm = async () => {
    const validation = validateForm(form, {
      name: (v) => isRequired(v, 'Name'),
      slug: (v) => {
        const err = isRequired(v, 'Slug')
        if (err) return err
        if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(v)) return 'Use lowercase letters, numbers and dashes.'
        return null
      },
      image_url: (v) => isUrl(v, 'Image URL'),
    })
    setErrors(validation)
    if (Object.keys(validation).length > 0) return
    setSaving(true)
    const values = {
      name: form.name.trim(),
      slug: form.slug.trim(),
      description: form.description.trim(),
      image_url: form.image_url.trim() || null,
      is_active: form.is_active,
    }
    const res = editing ? await platformService.updateCategory(editing.id, values) : await platformService.createCategory(values)
    setSaving(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success(editing ? `${values.name} was updated.` : `${values.name} was added to the storefront.`)
    setFormOpen(false)
    load()
  }

  const handleActiveToggle = async (category, value) => {
    setCats((prev) => prev.map((c) => (c.id === category.id ? { ...c, is_active: value } : c)))
    const res = await platformService.updateCategory(category.id, { is_active: value })
    if (res.error) {
      setCats((prev) => prev.map((c) => (c.id === category.id ? { ...c, is_active: !value } : c)))
      toast.error(res.error)
      return
    }
    toast.success(value ? `${category.name} is live on the storefront.` : `${category.name} is hidden from the storefront.`)
  }

  const confirmDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    const res = await platformService.deleteCategory(deleteTarget.id)
    setDeleting(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success(`${deleteTarget.name} was deleted.`)
    setDeleteTarget(null)
    load()
  }

  return (
    <>
      <PageHeader
        title="Categories"
        description="The storefront taxonomy — curate how products are organized"
        actions={
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" /> New category
          </Button>
        }
      />

      {/* Summary chips */}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Badge color="purple" dot>
          {formatNumber(cats.length)} categories
        </Badge>
        <Badge color="green" dot>
          {formatNumber(cats.filter((c) => c.is_active).length)} live
        </Badge>
        <Badge color="orange" dot>
          {formatNumber(cats.reduce((s, c) => s + (c.product_count || 0), 0))} products mapped
        </Badge>
      </div>

      {/* Grid */}
      {loading ? (
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Card key={i} className="overflow-hidden">
              <Skeleton className="h-28 w-full rounded-none" />
              <div className="space-y-2.5 p-4">
                <Skeleton className="h-4 w-32" />
                <Skeleton className="h-3 w-20" />
                <Skeleton className="h-3 w-full" />
                <Skeleton className="mt-2 h-8 w-full" />
              </div>
            </Card>
          ))}
        </div>
      ) : failed ? (
        <Card>
          <EmptyState
            title="Couldn't load categories"
            description="Check your connection and try again."
            action={
              <Button onClick={load}>
                <RefreshCw className="h-4 w-4" /> Try again
              </Button>
            }
          />
        </Card>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {cats.map((c) => (
            <Card key={c.id} hover className="flex flex-col overflow-hidden">
              <img
                src={c.image_url || `https://picsum.photos/seed/${c.slug || c.id}/640/360`}
                alt={c.name}
                loading="lazy"
                className="h-28 w-full object-cover"
                onError={(e) => {
                  e.currentTarget.onerror = null
                  e.currentTarget.src = `https://picsum.photos/seed/${c.slug || c.id}/640/360`
                }}
              />
              <div className="flex flex-1 flex-col p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="truncate font-bold text-ink-900">{c.name}</h3>
                    <code className="mt-1 inline-block rounded-md bg-ink-100 px-1.5 py-0.5 text-[11px] font-semibold text-ink-500">
                      /{c.slug}
                    </code>
                  </div>
                  <Badge color={c.is_active ? 'green' : 'gray'} dot>
                    {c.is_active ? 'Active' : 'Hidden'}
                  </Badge>
                </div>
                <p className="mt-2 text-sm text-ink-500">{truncate(c.description || 'No description.', 90)}</p>
                <div className="mt-3">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-super-softer px-2.5 py-0.5 text-xs font-semibold text-super-dark ring-1 ring-inset ring-super/20">
                    <Package className="h-3.5 w-3.5" /> {formatNumber(c.product_count || 0)} products
                  </span>
                </div>
                <div className="mt-4 flex items-center justify-between gap-2 border-t border-ink-50 pt-3">
                  <Toggle size="sm" checked={!!c.is_active} onChange={(v) => handleActiveToggle(c, v)} label="Visible" />
                  <div className="flex gap-1.5">
                    <Button variant="outline" size="xs" className="px-2" onClick={() => openEdit(c)} aria-label={`Edit ${c.name}`}>
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="xs"
                      className="px-2 text-red-600 hover:bg-red-50 hover:text-red-700"
                      onClick={() => setDeleteTarget(c)}
                      aria-label={`Delete ${c.name}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              </div>
            </Card>
          ))}

          {/* New category tile */}
          <button
            type="button"
            onClick={openCreate}
            className="flex min-h-[190px] flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-ink-200 bg-white/50 p-6 text-ink-400 transition-colors hover:border-super/50 hover:bg-super-softer/50 hover:text-super"
          >
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-super-softer">
              <FolderPlus className="h-5 w-5" />
            </span>
            <span className="text-sm font-bold">New category</span>
            <span className="text-xs">Add a storefront taxonomy node</span>
          </button>
        </div>
      )}

      {/* Create / edit category */}
      <Modal
        open={formOpen}
        onClose={() => !saving && setFormOpen(false)}
        title={editing ? `Edit category — ${editing.name}` : 'New category'}
        description={editing ? 'Update the storefront category details.' : 'Categories power storefront navigation and product filtering.'}
        size="md"
        footer={
          <>
            <Button variant="outline" onClick={() => setFormOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button onClick={submitForm} loading={saving}>
              {editing ? 'Save changes' : 'Create category'}
            </Button>
          </>
        }
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name" required error={errors.name}>
            <Input
              value={form.name}
              error={errors.name}
              onChange={(e) => handleNameChange(e.target.value)}
              placeholder="Audio & Sound"
              autoComplete="off"
            />
          </Field>
          <Field label="Slug" required error={errors.slug} hint="Auto-generated from the name — editable.">
            <Input
              value={form.slug}
              error={errors.slug}
              onChange={(e) => {
                setSlugEdited(true)
                setForm({ ...form, slug: e.target.value.trim().toLowerCase() })
              }}
              placeholder="audio-sound"
              autoComplete="off"
            />
          </Field>
          <Field label="Image URL" error={errors.image_url} hint="Optional cover — a placeholder is used when empty." className="sm:col-span-2">
            <Input
              type="url"
              value={form.image_url}
              error={errors.image_url}
              onChange={(e) => setForm({ ...form, image_url: e.target.value })}
              placeholder="https://…/category.jpg"
            />
          </Field>
          <Field label="Description" className="sm:col-span-2">
            <Textarea
              rows={3}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="What belongs in this category?"
            />
          </Field>
          <div className="rounded-xl border border-ink-100 p-3.5 sm:col-span-2">
            <Toggle
              checked={form.is_active}
              onChange={(v) => setForm({ ...form, is_active: v })}
              label="Visible on storefront"
              description="Hidden categories disappear from public navigation."
            />
          </div>
        </div>
      </Modal>

      {/* Delete category */}
      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => !deleting && setDeleteTarget(null)}
        onConfirm={confirmDelete}
        loading={deleting}
        title="Delete category"
        message={`Delete “${deleteTarget?.name}”? ${
          deleteTarget?.product_count
            ? `${formatNumber(deleteTarget.product_count)} product${deleteTarget.product_count === 1 ? '' : 's'} will become uncategorized.`
            : 'No products currently use this category.'
        } This cannot be undone.`}
        confirmText="Delete category"
      />
    </>
  )
}
