import { useCallback, useEffect, useMemo, useState } from 'react'
import { Image as ImageIcon, Link2, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react'
import {
  Badge,
  Button,
  Card,
  Checkbox,
  ConfirmDialog,
  EmptyState,
  Field,
  ImageUploader,
  Input,
  Modal,
  PageHeader,
  Select,
  SkeletonCard,
  Tabs,
  Toggle,
} from '../../components/ui'
import { platformService } from '../../services/platformService'
import { isPositiveNumber, isRequired, isUrl, validateForm } from '../../utils/validate'
import { cn } from '../../utils/format'
import { useToast } from '../../context/ToastContext'

const POSITIONS = [
  { value: 'hero', label: 'Hero' },
  { value: 'category', label: 'Category strip' },
  { value: 'sidebar', label: 'Sidebar' },
]

const POSITION_MAP = Object.fromEntries(POSITIONS.map((p) => [p.value, p.label]))

const EMPTY_FORM = {
  title: '',
  subtitle: '',
  image_url: '',
  mobile_image_url: '',
  link_url: '',
  position: 'hero',
  sort_order: '0',
  is_active: true,
}

export default function Banners() {
  const toast = useToast()
  const [banners, setBanners] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [tab, setTab] = useState('hero')

  const load = useCallback(async () => {
    setLoading(true)
    const res = await platformService.listBanners()
    if (res.error) {
      setError(res.error)
      setBanners([])
    } else {
      setError(null)
      setBanners(res.data)
    }
    setLoading(false)
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const counts = useMemo(() => {
    const map = { hero: 0, category: 0, sidebar: 0 }
    banners.forEach((b) => {
      if (map[b.position] !== undefined) map[b.position] += 1
    })
    return map
  }, [banners])

  const visible = useMemo(() => banners.filter((b) => b.position === tab), [banners, tab])

  // ── Toggle / delete ───────────────────────────────────────────────────────
  async function toggleActive(banner) {
    const res = await platformService.updateBanner(banner.id, { is_active: !banner.is_active })
    if (res.error) {
      toast.error(res.error, 'Update failed')
      return
    }
    toast.success(
      !banner.is_active ? `"${banner.title}" is now live on the storefront.` : `"${banner.title}" was hidden.`,
      !banner.is_active ? 'Banner published' : 'Banner hidden'
    )
    load()
  }

  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)

  async function confirmDelete() {
    if (!deleteTarget) return
    setDeleting(true)
    const res = await platformService.deleteBanner(deleteTarget.id)
    setDeleting(false)
    if (res.error) {
      toast.error(res.error, 'Delete failed')
      setDeleteTarget(null)
      return
    }
    toast.success(`Banner "${deleteTarget.title}" was deleted.`, 'Banner deleted')
    setDeleteTarget(null)
    load()
  }

  // ── Create / edit modal ───────────────────────────────────────────────────
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState(null)
  const [values, setValues] = useState(EMPTY_FORM)
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)
  const [imgFailed, setImgFailed] = useState(false)

  useEffect(() => {
    setImgFailed(false)
  }, [values.image_url])

  function openCreate(position = 'hero') {
    setEditing(null)
    setValues({ ...EMPTY_FORM, position })
    setErrors({})
    setModalOpen(true)
  }

  function openEdit(banner) {
    setEditing(banner)
    setValues({
      title: banner.title || '',
      subtitle: banner.subtitle || '',
      image_url: banner.image_url || '',
      mobile_image_url: banner.mobile_image_url || '',
      link_url: banner.link_url || '',
      position: banner.position || 'hero',
      sort_order: banner.sort_order !== null && banner.sort_order !== undefined ? String(banner.sort_order) : '0',
      is_active: banner.is_active !== false,
    })
    setErrors({})
    setModalOpen(true)
  }

  function setField(key, value) {
    setValues((v) => ({ ...v, [key]: value }))
  }

  function validate() {
    const next = validateForm(values, {
      title: (v) => isRequired(v, 'Title'),
      image_url: (v) => isUrl(v, 'Image URL'),
      mobile_image_url: (v) => {
        if (!v) return null // mobile creative is optional
        try {
          const u = new URL(v)
          if (!['http:', 'https:'].includes(u.protocol)) return 'The mobile image URL must start with http(s)://'
          return null
        } catch {
          return 'Enter a valid mobile image URL.'
        }
      },
      link_url: (v) => {
        if (!v) return null
        if (v.startsWith('/')) return null // internal route
        try {
          const u = new URL(v)
          if (!['http:', 'https:'].includes(u.protocol)) return 'External links must start with http(s)://'
          return null
        } catch {
          return 'Enter an internal path (starting with /) or a full https:// URL.'
        }
      },
      sort_order: (v) => isPositiveNumber(v, 'Sort order'),
    })
    setErrors(next)
    return Object.keys(next).length === 0
  }

  const imagePreviewable =
    values.image_url &&
    !imgFailed &&
    (() => {
      try {
        const u = new URL(values.image_url)
        return ['http:', 'https:'].includes(u.protocol)
      } catch {
        return false
      }
    })()

  async function submit(e) {
    e?.preventDefault?.()
    if (!validate()) return
    setSaving(true)
    const payload = {
      title: values.title.trim(),
      subtitle: values.subtitle.trim(),
      image_url: values.image_url.trim() || null,
      mobile_image_url: values.mobile_image_url.trim() || null,
      link_url: values.link_url.trim() || null,
      position: values.position,
      sort_order: Number(values.sort_order || 0),
      is_active: values.is_active,
    }
    const res = editing
      ? await platformService.updateBanner(editing.id, payload)
      : await platformService.createBanner(payload)
    setSaving(false)
    if (res.error) {
      toast.error(res.error, editing ? 'Update failed' : 'Create failed')
      return
    }
    toast.success(
      editing ? `Banner "${payload.title}" was updated.` : `Banner "${payload.title}" was added to the ${POSITION_MAP[payload.position].toLowerCase()}.`,
      editing ? 'Banner updated' : 'Banner created'
    )
    setModalOpen(false)
    setTab(payload.position)
    load()
  }

  return (
    <div>
      <PageHeader
        title="Banners"
        description="Curate the storefront's marketing surfaces — hero slides, category strips and sidebar spots."
        actions={
          <>
            <Button variant="ghost" size="sm" onClick={load} disabled={loading}>
              <RefreshCw className={cn('h-4 w-4', loading && 'animate-spin')} /> Refresh
            </Button>
            <Button className="bg-super hover:bg-super-dark focus-visible:ring-super/40" onClick={() => openCreate(tab)}>
              <Plus className="h-4 w-4" /> New banner
            </Button>
          </>
        }
      />

      <Card className="mb-4">
        <div className="px-2 pt-1">
          <Tabs
            tabs={POSITIONS.map((p) => ({ key: p.value, label: p.label, count: counts[p.value] }))}
            active={tab}
            accent="super"
            onChange={setTab}
          />
        </div>
        <p className="px-5 pb-4 text-sm text-ink-500">
          Banners in the <b>{POSITION_MAP[tab]?.toLowerCase()}</b> slot rotate in sort order — lower numbers appear
          first.
        </p>
      </Card>

      {error && (
        <Card className="mb-4">
          <EmptyState
            icon={ImageIcon}
            title="Couldn't load banners"
            description={error}
            action={
              <Button variant="outline" onClick={load}>
                <RefreshCw className="h-4 w-4" /> Try again
              </Button>
            }
          />
        </Card>
      )}

      {loading && !error ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <SkeletonCard key={i} />
          ))}
        </div>
      ) : !error && visible.length === 0 ? (
        <Card>
          <EmptyState
            icon={ImageIcon}
            title={`No ${POSITION_MAP[tab]?.toLowerCase() || ''} banners yet`}
            description={`The ${POSITION_MAP[tab]?.toLowerCase() || ''} slot is empty — create a banner and it goes live on the storefront immediately.`}
            action={
              <Button className="bg-super hover:bg-super-dark focus-visible:ring-super/40" onClick={() => openCreate(tab)}>
                <Plus className="h-4 w-4" /> Create {POSITION_MAP[tab]?.toLowerCase()} banner
              </Button>
            }
          />
        </Card>
      ) : (
        !error && (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {visible.map((banner) => (
              <Card key={banner.id} hover className="overflow-hidden">
                {/* Mini storefront preview */}
                <div className="relative aspect-video overflow-hidden bg-ink-100">
                  {banner.image_url ? (
                    <img src={banner.image_url} alt={banner.title} className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-super-darker via-super-dark to-super">
                      <ImageIcon className="h-8 w-8 text-white/70" />
                    </div>
                  )}
                  {(banner.title || banner.subtitle) && (
                    <div className="absolute inset-0 flex flex-col justify-end bg-gradient-to-t from-ink-950/80 via-ink-950/20 to-transparent p-3">
                      {banner.title && (
                        <p className="font-display truncate text-sm font-extrabold text-white drop-shadow">
                          {banner.title}
                        </p>
                      )}
                      {banner.subtitle && <p className="truncate text-xs text-white/80">{banner.subtitle}</p>}
                    </div>
                  )}
                </div>

                <div className="p-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge color="purple">{POSITION_MAP[banner.position] || banner.position}</Badge>
                      <span className="rounded-md bg-ink-100 px-2 py-0.5 font-mono text-xs font-semibold text-ink-500">
                        #{banner.sort_order ?? 0}
                      </span>
                      <Badge color={banner.is_active !== false ? 'green' : 'gray'} dot>
                        {banner.is_active !== false ? 'Live' : 'Hidden'}
                      </Badge>
                      {banner.mobile_image_url && <Badge color="blue">Mobile creative</Badge>}
                    </div>
                    <Toggle size="sm" checked={banner.is_active !== false} onChange={() => toggleActive(banner)} />
                  </div>

                  {banner.link_url && (
                    <p className="mt-2 flex items-center gap-1.5 truncate text-xs text-ink-400">
                      <Link2 className="h-3.5 w-3.5 shrink-0" /> {banner.link_url}
                    </p>
                  )}

                  <div className="mt-3 flex gap-2">
                    <Button size="xs" variant="outline" className="flex-1" onClick={() => openEdit(banner)}>
                      <Pencil className="h-3.5 w-3.5" /> Edit
                    </Button>
                    <Button size="xs" variant="danger" className="flex-1" onClick={() => setDeleteTarget(banner)}>
                      <Trash2 className="h-3.5 w-3.5" /> Delete
                    </Button>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )
      )}

      {/* Create / edit modal */}
      <Modal
        open={modalOpen}
        onClose={() => !saving && setModalOpen(false)}
        title={editing ? 'Edit banner' : 'New banner'}
        description={editing ? 'Update the storefront creative.' : 'Design a promotional slide for the storefront.'}
        size="lg"
      >
        <form onSubmit={submit} className="grid gap-x-4 gap-y-4 sm:grid-cols-2">
          <Field label="Title" required error={errors.title}>
            <Input
              value={values.title}
              onChange={(e) => setField('title', e.target.value)}
              placeholder="Summer Event — up to 40% off"
            />
          </Field>

          <Field label="Subtitle">
            <Input
              value={values.subtitle}
              onChange={(e) => setField('subtitle', e.target.value)}
              placeholder="Free shipping over Rs 5,000"
            />
          </Field>

          <div className="sm:col-span-2">
            <ImageUploader
              bucket="banners"
              folder="hero"
              value={values.image_url ? [values.image_url] : []}
              onChange={(urls) => setField('image_url', urls[0] || '')}
              max={1}
              label="Upload banner image"
              hint="Wide (16:9) JPG / PNG / WebP up to 5 MB — stored in the banners bucket."
            />
          </div>

          <div className="sm:col-span-2">
            <ImageUploader
              bucket="banners"
              folder="hero-mobile"
              value={values.mobile_image_url ? [values.mobile_image_url] : []}
              onChange={(urls) => setField('mobile_image_url', urls[0] || '')}
              max={1}
              label="Upload mobile image (optional — dedicated phone creative)"
              hint="Vertical or square image sized for phones (e.g. 1080 × 1350). Phones show this instead of the wide banner — no stretching, no cropped text."
            />
          </div>

          <Field
            label="…or paste a mobile image URL"
            error={errors.mobile_image_url}
            hint="Direct link to the phone-sized creative, e.g. from Supabase Storage."
            className="sm:col-span-2"
          >
            <Input
              value={values.mobile_image_url}
              onChange={(e) => setField('mobile_image_url', e.target.value)}
              placeholder="https://…/banner-mobile.jpg"
            />
          </Field>

          <Field
            label="…or paste an image URL"
            error={errors.image_url}
            hint="Direct link to a wide (16:9) image, e.g. from Supabase Storage."
            className="sm:col-span-2"
          >
            <Input
              value={values.image_url}
              onChange={(e) => setField('image_url', e.target.value)}
              placeholder="https://…/banner.jpg"
            />
          </Field>

          {imagePreviewable && (
            <div className="overflow-hidden rounded-xl border border-ink-100 sm:col-span-2">
              <div className="relative aspect-video">
                <img
                  src={values.image_url}
                  alt="Banner preview"
                  className="h-full w-full object-cover"
                  onError={() => setImgFailed(true)}
                />
                {(values.title || values.subtitle) && (
                  <div className="absolute inset-0 flex flex-col justify-end bg-gradient-to-t from-ink-950/80 via-ink-950/20 to-transparent p-3">
                    {values.title && (
                      <p className="font-display truncate text-sm font-extrabold text-white">{values.title}</p>
                    )}
                    {values.subtitle && <p className="truncate text-xs text-white/80">{values.subtitle}</p>}
                  </div>
                )}
              </div>
            </div>
          )}

          <Field label="Link URL" error={errors.link_url} hint="Internal route (/products) or full https:// URL.">
            <Input
              value={values.link_url}
              onChange={(e) => setField('link_url', e.target.value)}
              placeholder="/products or https://…"
            />
          </Field>

          <Field label="Position">
            <Select
              value={values.position}
              onChange={(e) => setField('position', e.target.value)}
              options={POSITIONS}
            />
          </Field>

          <Field label="Sort order" error={errors.sort_order} hint="Lower numbers render first in the slot.">
            <Input
              type="number"
              min="0"
              step="1"
              value={values.sort_order}
              onChange={(e) => setField('sort_order', e.target.value)}
            />
          </Field>

          <div className="sm:col-span-2">
            <Checkbox
              label="Banner is active"
              description="Inactive banners stay stored but never render on the storefront."
              checked={values.is_active}
              onChange={(e) => setField('is_active', e.target.checked)}
            />
          </div>

          <div className="flex justify-end gap-2 sm:col-span-2">
            <Button variant="outline" onClick={() => setModalOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" className="bg-super hover:bg-super-dark focus-visible:ring-super/40" loading={saving}>
              {editing ? 'Save changes' : 'Create banner'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete confirmation */}
      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => !deleting && setDeleteTarget(null)}
        onConfirm={confirmDelete}
        loading={deleting}
        variant="danger"
        title="Delete banner?"
        confirmText="Delete banner"
        message={
          deleteTarget
            ? `Permanently delete "${deleteTarget.title}" from the ${POSITION_MAP[deleteTarget.position]?.toLowerCase() || ''} slot? The storefront slot falls back to the next banner. This cannot be undone.`
            : ''
        }
      />
    </div>
  )
}
