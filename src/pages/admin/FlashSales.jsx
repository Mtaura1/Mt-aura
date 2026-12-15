import { useCallback, useEffect, useRef, useState } from 'react'
import { Film, Loader2, Pencil, Plus, Search, Trash2, X, Zap } from 'lucide-react'
import {
  Badge, Button, Card, ConfirmDialog, EmptyState, Field, Input, Modal, PageHeader, Textarea, Toggle,
} from '../../components/ui'
import { adminService } from '../../services/adminService'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { formatPrice, cn } from '../../utils/format'
import { supabase } from '../../lib/supabase'

const MAX_VIDEO_MB = 50
const VIDEO_ACCEPT = 'video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov,.mkv'

const EMPTY_FORM = {
  id: null,
  title: '',
  subtitle: '',
  videoUrl: '',
  productId: null,
  product: null,
  endsAt: '',
  sortOrder: 0,
  isActive: true,
}

/** timestamptz → value usable in <input type="datetime-local"> */
function toLocalInput(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}

/**
 * Video picker for a flash sale entry — uploads to the same public
 * "product-videos" bucket (folder flash-sales/) or accepts a CDN URL.
 */
function FlashVideoPicker({ value, onChange }) {
  const inputRef = useRef(null)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState('')
  const [showUrl, setShowUrl] = useState(false)

  const upload = async (file) => {
    if (!file) return
    setError('')
    if (!file.type.startsWith('video/')) {
      setError(`"${file.name}" is not a video file.`)
      return
    }
    if (file.size > MAX_VIDEO_MB * 1024 * 1024) {
      setError(`Videos must be ${MAX_VIDEO_MB} MB or smaller — compress or trim the length first.`)
      return
    }
    setUploading(true)
    try {
      const ext = file.name.split('.').pop()?.toLowerCase() || 'mp4'
      const path = `flash-sales/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`
      const { error: upErr } = await supabase.storage
        .from('product-videos')
        .upload(path, file, { cacheControl: '3600', upsert: false })
      if (upErr) throw upErr
      const { data } = supabase.storage.from('product-videos').getPublicUrl(path)
      if (!data?.publicUrl) throw new Error('Upload succeeded but the public URL could not be created.')
      onChange(data.publicUrl)
    } catch (err) {
      setError(
        err?.message?.includes('row-level security')
          ? 'Upload blocked — your role cannot write to the video bucket.'
          : err?.message || 'Upload failed. Please try again.'
      )
    } finally {
      setUploading(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  return (
    <div className="rounded-xl border border-ink-100 bg-ink-50/60 p-3">
      <input
        ref={inputRef}
        type="file"
        accept={VIDEO_ACCEPT}
        className="hidden"
        onChange={(e) => upload(e.target.files?.[0])}
      />
      {value ? (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
          <video src={value} controls preload="metadata" className="h-40 w-full rounded-lg bg-black object-contain sm:w-56" />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold text-ink-700">Sale video attached</p>
            <p className="mt-0.5 text-[11px] leading-relaxed text-ink-400">
              Autoplays muted and loops on the Flash Sale page — customers click it to open the linked product.
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Button type="button" variant="outline" size="sm" disabled={uploading} onClick={() => inputRef.current?.click()}>
                {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Film className="h-3.5 w-3.5" />}
                {uploading ? 'Uploading…' : 'Replace video'}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="text-red-500 hover:bg-red-50 hover:text-red-600"
                onClick={() => onChange('')}
              >
                <X className="h-3.5 w-3.5" /> Remove
              </Button>
            </div>
            {error && <p className="mt-2 text-xs font-medium text-red-600">{error}</p>}
          </div>
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center gap-2 py-6 text-center">
          <Film className="h-7 w-7 text-ink-300" />
          <p className="text-xs font-bold text-ink-700">Upload the promo video (mp4 / webm / mov · up to {MAX_VIDEO_MB} MB)</p>
          <div className="mt-1 flex flex-wrap justify-center gap-2">
            <Button type="button" variant="outline" size="sm" disabled={uploading} onClick={() => inputRef.current?.click()}>
              {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
              {uploading ? 'Uploading…' : 'Choose video'}
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => setShowUrl((v) => !v)}>
              Paste a URL instead
            </Button>
          </div>
          {showUrl && (
            <Input
              value={value}
              onChange={(e) => onChange(e.target.value)}
              placeholder="https://…/promo.mp4"
              className="mt-2 w-full max-w-md"
            />
          )}
          {error && <p className="mt-1 text-xs font-medium text-red-600">{error}</p>}
        </div>
      )}
    </div>
  )
}

/** Searchable product link — the video opens this product when clicked. */
function ProductPicker({ product, onPick, onClear }) {
  const [term, setTerm] = useState('')
  const [results, setResults] = useState([])
  const [searching, setSearching] = useState(false)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (!open) return undefined
    const q = term.trim()
    if (q.length < 2) {
      setResults([])
      return undefined
    }
    setSearching(true)
    const t = setTimeout(async () => {
      const { items } = await adminService.listProducts({ search: q, perPage: 8 })
      setResults(items || [])
      setSearching(false)
    }, 300)
    return () => {
      clearTimeout(t)
      setSearching(false)
    }
  }, [term, open])

  if (product) {
    const img = Array.isArray(product.images) ? product.images[0] : null
    return (
      <div className="flex items-center gap-3 rounded-xl border border-primary-200 bg-primary-50/60 p-3">
        {img ? (
          <img src={img} alt="" className="h-11 w-11 rounded-lg object-cover" />
        ) : (
          <span className="flex h-11 w-11 items-center justify-center rounded-lg bg-primary-100 text-primary-600">
            <Zap className="h-5 w-5" />
          </span>
        )}
        <div className="min-w-0 flex-1">
          <p className="line-clamp-1 text-sm font-bold text-ink-800">{product.name}</p>
          <p className="text-[11px] font-semibold text-ink-500">
            {formatPrice(product.price)}
            {product.compare_price > 0 ? ` · was ${formatPrice(product.compare_price)}` : ''}
          </p>
        </div>
        <Button type="button" variant="ghost" size="sm" onClick={onClear}>
          <X className="h-3.5 w-3.5" /> Unlink
        </Button>
      </div>
    )
  }

  return (
    <div className="relative">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
        <Input
          value={term}
          onChange={(e) => {
            setTerm(e.target.value)
            setOpen(true)
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          placeholder="Search a product to link — customers land on it when they click the video"
          className="pl-9"
        />
      </div>
      {open && (term.trim().length >= 2 || searching) && (
        <div className="absolute inset-x-0 top-full z-20 mt-1 overflow-hidden rounded-xl border border-ink-100 bg-white shadow-card">
          {searching && results.length === 0 ? (
            <p className="flex items-center gap-2 p-3 text-xs text-ink-400">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Searching…
            </p>
          ) : results.length === 0 ? (
            <p className="p-3 text-xs text-ink-400">No products match — check the spelling.</p>
          ) : (
            results.map((p) => {
              const img = Array.isArray(p.images) ? p.images[0] : null
              return (
                <button
                  key={p.id}
                  type="button"
                  onMouseDown={() => onPick(p)}
                  className="flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-primary-50"
                >
                  {img ? (
                    <img src={img} alt="" className="h-9 w-9 rounded-md object-cover" />
                  ) : (
                    <span className="h-9 w-9 rounded-md bg-ink-100" />
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-1 block text-sm font-semibold text-ink-800">{p.name}</span>
                    <span className="block text-[11px] text-ink-400">
                      {formatPrice(p.price)} · stock {p.stock ?? 0}
                    </span>
                  </span>
                </button>
              )
            })
          )}
        </div>
      )}
    </div>
  )
}

export default function FlashSales() {
  const toast = useToast()
  const { profile } = useAuth()
  const [sales, setSales] = useState(null)
  const [formOpen, setFormOpen] = useState(false)
  const [form, setForm] = useState(EMPTY_FORM)
  const [saving, setSaving] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState(null)

  const load = useCallback(async () => {
    const { data, error } = await adminService.listFlashSales()
    if (error) toast.error(error)
    setSales(data || [])
  }, [toast])

  useEffect(() => {
    load()
  }, [load])

  const openCreate = () => {
    setForm(EMPTY_FORM)
    setFormOpen(true)
  }

  const openEdit = (sale) => {
    setForm({
      id: sale.id,
      title: sale.title || '',
      subtitle: sale.subtitle || '',
      videoUrl: sale.video_url || '',
      productId: sale.product_id || null,
      product: sale.product || null,
      endsAt: toLocalInput(sale.ends_at),
      sortOrder: sale.sort_order ?? 0,
      isActive: sale.is_active ?? true,
    })
    setFormOpen(true)
  }

  const save = async (e) => {
    e.preventDefault()
    setSaving(true)
    const res = await adminService.saveFlashSale({
      id: form.id,
      title: form.title,
      subtitle: form.subtitle,
      videoUrl: form.videoUrl,
      productId: form.productId,
      isActive: form.isActive,
      sortOrder: form.sortOrder,
      endsAt: form.endsAt ? new Date(form.endsAt).toISOString() : null,
      adminId: profile?.id,
    })
    setSaving(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success(form.id ? 'Flash sale updated.' : 'Flash sale created — it is live on the page now.')
    setFormOpen(false)
    load()
  }

  const confirmDelete = async () => {
    if (!deleteTarget) return
    const res = await adminService.deleteFlashSale(deleteTarget.id)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success('Flash sale removed.')
    setDeleteTarget(null)
    load()
  }

  const toggleActive = async (sale) => {
    const res = await adminService.saveFlashSale({
      id: sale.id,
      title: sale.title,
      subtitle: sale.subtitle,
      videoUrl: sale.video_url,
      productId: sale.product_id,
      isActive: !sale.is_active,
      sortOrder: sale.sort_order,
      endsAt: sale.ends_at,
    })
    if (res.error) {
      toast.error(res.error)
      return
    }
    load()
  }

  return (
    <div>
      <PageHeader
        title="Flash Sales"
        description="Curate the /flash-sale page — upload a promo video, link it to a product and add your own details. Customers watch, click and land on the product."
        actions={
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" /> New flash sale
          </Button>
        }
      />

      {sales === null ? (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="h-6 w-6 animate-spin text-primary-500" />
        </div>
      ) : sales.length === 0 ? (
        <Card>
          <EmptyState
            icon={Zap}
            title="No flash sales yet"
            description="Create your first entry — pick a video, link a product and it appears on the Flash Sale page instantly."
          />
        </Card>
      ) : (
        <div className="space-y-4">
          {sales.map((sale) => {
            const img = Array.isArray(sale.product?.images) ? sale.product.images[0] : null
            return (
              <Card key={sale.id} className={cn('transition-opacity', !sale.is_active && 'opacity-70')}>
                <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center">
                  <video
                    src={sale.video_url}
                    muted
                    playsInline
                    preload="metadata"
                    className="h-28 w-full shrink-0 rounded-xl bg-black object-contain sm:w-44"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-display text-base font-bold text-ink-900">{sale.title}</h3>
                      {sale.is_active ? (
                        <Badge color="green">Live</Badge>
                      ) : (
                        <Badge color="gray">Hidden</Badge>
                      )}
                      {sale.ends_at && new Date(sale.ends_at) > new Date() && (
                        <Badge color="red">Ends {new Date(sale.ends_at).toLocaleDateString()}</Badge>
                      )}
                      {sale.ends_at && new Date(sale.ends_at) <= new Date() && (
                        <Badge color="yellow">Expired countdown</Badge>
                      )}
                    </div>
                    {sale.subtitle && <p className="mt-0.5 line-clamp-1 text-xs text-ink-500">{sale.subtitle}</p>}
                    <div className="mt-2 flex items-center gap-2 text-xs text-ink-500">
                      {sale.product ? (
                        <>
                          {img && <img src={img} alt="" className="h-6 w-6 rounded object-cover" />}
                          <span className="font-semibold text-ink-700">→ {sale.product.name}</span>
                        </>
                      ) : (
                        <span className="italic">No product linked — card is not clickable</span>
                      )}
                      <span className="text-ink-300">·</span>
                      <span>Sort {sale.sort_order}</span>
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <label className="flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-ink-600">
                      <input
                        type="checkbox"
                        checked={sale.is_active}
                        onChange={() => toggleActive(sale)}
                        className="h-4 w-4 rounded border-ink-300 text-primary-600 focus:ring-primary-500"
                      />
                      Live
                    </label>
                    <Button variant="outline" size="sm" onClick={() => openEdit(sale)}>
                      <Pencil className="h-3.5 w-3.5" /> Edit
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-red-500 hover:bg-red-50 hover:text-red-600"
                      onClick={() => setDeleteTarget(sale)}
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Delete
                    </Button>
                  </div>
                </div>
              </Card>
            )
          })}
        </div>
      )}

      {/* Create / edit modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={form.id ? 'Edit flash sale' : 'New flash sale'}
        size="lg"
      >
        <form onSubmit={save} className="space-y-4">
          <Field label="Title" required>
            <Input
              value={form.title}
              onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
              placeholder="e.g. Leather Jacket — 48 hour drop"
              required
            />
          </Field>
          <Field label="Details / subtitle" hint="Shown under the title on the Flash Sale page">
            <Textarea
              value={form.subtitle}
              onChange={(e) => setForm((f) => ({ ...f, subtitle: e.target.value }))}
              placeholder="Tell shoppers why this deal is special — the product's price and stock stay live automatically."
              rows={2}
            />
          </Field>

          <Field label="Promo video" required hint="Stored with your other product videos · autoplays on the page">
            <FlashVideoPicker value={form.videoUrl} onChange={(v) => setForm((f) => ({ ...f, videoUrl: v }))} />
          </Field>

          <Field label="Linked product" hint="Customers who click the video open this product — its live details show on the card">
            <ProductPicker
              product={form.product}
              onPick={(p) => setForm((f) => ({ ...f, productId: p.id, product: p }))}
              onClear={() => setForm((f) => ({ ...f, productId: null, product: null }))}
            />
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Countdown ends at" hint="Optional — shows a live timer on the page">
              <Input
                type="datetime-local"
                value={form.endsAt}
                onChange={(e) => setForm((f) => ({ ...f, endsAt: e.target.value }))}
              />
            </Field>
            <Field label="Sort order" hint="Lower numbers appear first">
              <Input
                type="number"
                value={form.sortOrder}
                onChange={(e) => setForm((f) => ({ ...f, sortOrder: e.target.value }))}
              />
            </Field>
          </div>

          <Toggle
            checked={form.isActive}
            onChange={(v) => setForm((f) => ({ ...f, isActive: v }))}
            label="Live on the storefront"
            description="Hidden entries stay saved here but do not appear on /flash-sale."
          />

          <div className="flex justify-end gap-2 border-t border-ink-100 pt-4">
            <Button type="button" variant="outline" onClick={() => setFormOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {form.id ? 'Save changes' : 'Create flash sale'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete confirmation */}
      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
        variant="danger"
        title="Delete flash sale"
        confirmText="Delete"
        message={`Remove "${deleteTarget?.title}" from the Flash Sale page? This cannot be undone.`}
      />
    </div>
  )
}
