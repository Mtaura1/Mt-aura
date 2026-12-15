import { useCallback, useEffect, useRef, useState } from 'react'
import { Image as ImageIcon, Loader2, Pencil, Plus, Search, Star, Trash2, X } from 'lucide-react'
import {
  Badge, Button, Card, ConfirmDialog, EmptyState, Field, Input, Modal, PageHeader, Toggle,
} from '../../components/ui'
import { adminService } from '../../services/adminService'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { formatPrice, cn } from '../../utils/format'
import { supabase } from '../../lib/supabase'

const MAX_IMAGE_MB = 5
const IMAGE_ACCEPT = 'image/png,image/jpeg,image/webp,image/avif,image/gif,.png,.jpg,.jpeg,.webp,.avif,.gif'

const EMPTY_FORM = {
  id: null,
  product: null,
  productId: null,
  customImage: '',
  sortOrder: 0,
  isActive: true,
}

/**
 * Featured Products — admin-curated storefront strip.
 *
 * Feature any product, upload a CUSTOM picture that represents it on the
 * storefront (falls back to the product's own first photo when left empty),
 * set the order and toggle it live — everything is managed from this one
 * page, for admins and the Super Admin alike.
 */

/** Image picker for a featured entry — uploads to product-images/featured/ or accepts a URL. */
function FeaturedImagePicker({ value, onChange, productName }) {
  const inputRef = useRef(null)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState('')
  const [showUrl, setShowUrl] = useState(false)

  const upload = async (file) => {
    if (!file) return
    setError('')
    if (!file.type.startsWith('image/')) {
      setError(`"${file.name}" is not an image file.`)
      return
    }
    if (file.size > MAX_IMAGE_MB * 1024 * 1024) {
      setError(`Pictures must be ${MAX_IMAGE_MB} MB or smaller.`)
      return
    }
    setUploading(true)
    try {
      const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg'
      const path = `featured/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`
      const { error: upErr } = await supabase.storage
        .from('product-images')
        .upload(path, file, { cacheControl: '3600', upsert: false })
      if (upErr) throw upErr
      const { data } = supabase.storage.from('product-images').getPublicUrl(path)
      if (!data?.publicUrl) throw new Error('Upload succeeded but the public URL could not be created.')
      onChange(data.publicUrl)
    } catch (err) {
      setError(
        err?.message?.includes('row-level security')
          ? 'Upload blocked — your role cannot write to the image bucket.'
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
        accept={IMAGE_ACCEPT}
        className="hidden"
        onChange={(e) => upload(e.target.files?.[0])}
      />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
        {value ? (
          <img src={value} alt="" className="h-32 w-full rounded-lg object-cover sm:w-44" />
        ) : (
          <div className="flex h-32 w-full items-center justify-center rounded-lg border border-dashed border-ink-200 bg-white text-ink-300 sm:w-44">
            <ImageIcon className="h-7 w-7" />
          </div>
        )}
        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold text-ink-700">
            {value ? 'Custom picture attached' : 'Custom picture (optional)'}
          </p>
          <p className="mt-0.5 text-[11px] leading-relaxed text-ink-400">
            Shown for {productName ? `"${productName}"` : 'the product'} on the Featured strip of the
            storefront. Leave it empty to keep using the product's own first photo.
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" disabled={uploading} onClick={() => inputRef.current?.click()}>
              {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
              {uploading ? 'Uploading…' : value ? 'Replace picture' : 'Upload picture'}
            </Button>
            {value && (
              <>
                <Button type="button" variant="ghost" size="sm" onClick={() => onChange('')}>
                  <X className="h-3.5 w-3.5" /> Use product photo
                </Button>
                <Button type="button" variant="ghost" size="sm" onClick={() => setShowUrl((v) => !v)}>
                  Paste a URL
                </Button>
              </>
            )}
          </div>
          {showUrl && (
            <Input
              value={value}
              onChange={(e) => onChange(e.target.value)}
              placeholder="https://…/featured.jpg"
              className="mt-2 w-full max-w-md"
            />
          )}
          {error && <p className="mt-2 text-xs font-medium text-red-600">{error}</p>}
        </div>
      </div>
    </div>
  )
}

/** Searchable product picker — picks the product to feature. */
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
            <Star className="h-5 w-5" />
          </span>
        )}
        <div className="min-w-0 flex-1">
          <p className="line-clamp-1 text-sm font-bold text-ink-800">{product.name}</p>
          <p className="text-[11px] font-semibold text-ink-500">
            {formatPrice(product.price)}
            {product.compare_price > 0 ? ` · was ${formatPrice(product.compare_price)}` : ''}
          </p>
        </div>
        {!onClear ? (
          <Badge color="gray">Fixed</Badge>
        ) : (
          <Button type="button" variant="ghost" size="sm" onClick={onClear}>
            <X className="h-3.5 w-3.5" /> Change
          </Button>
        )}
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
          placeholder="Search a product to feature on the storefront strip"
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
                      {p.status !== 'active' ? ' · not active' : ''}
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

export default function FeaturedProducts() {
  const toast = useToast()
  const { profile } = useAuth()
  const [entries, setEntries] = useState(null)
  const [formOpen, setFormOpen] = useState(false)
  const [form, setForm] = useState(EMPTY_FORM)
  const [saving, setSaving] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState(null)

  const load = useCallback(async () => {
    const { data, error } = await adminService.listFeaturedProducts()
    if (error) toast.error(error)
    setEntries(data || [])
  }, [toast])

  useEffect(() => {
    load()
  }, [load])

  const openCreate = () => {
    setForm(EMPTY_FORM)
    setFormOpen(true)
  }

  const openEdit = (entry) => {
    setForm({
      id: entry.id,
      product: entry.product || null,
      productId: entry.product_id || null,
      customImage: entry.custom_image || '',
      sortOrder: entry.sort_order ?? 0,
      isActive: entry.is_active ?? true,
    })
    setFormOpen(true)
  }

  const save = async (e) => {
    e.preventDefault()
    setSaving(true)
    const res = await adminService.saveFeaturedProduct({
      id: form.id,
      productId: form.productId,
      customImage: form.customImage,
      isActive: form.isActive,
      sortOrder: form.sortOrder,
      adminId: profile?.id,
    })
    setSaving(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success(form.id ? 'Featured product updated.' : 'Product featured — it is live on the storefront now.')
    setFormOpen(false)
    load()
  }

  const confirmDelete = async () => {
    if (!deleteTarget) return
    const res = await adminService.deleteFeaturedProduct(deleteTarget.id, deleteTarget.product_id)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success('Removed from Featured Products.')
    setDeleteTarget(null)
    load()
  }

  const toggleActive = async (entry) => {
    const res = await adminService.saveFeaturedProduct({
      id: entry.id,
      productId: entry.product_id,
      customImage: entry.custom_image || '',
      isActive: !entry.is_active,
      sortOrder: entry.sort_order,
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
        title="Featured Products"
        description="Curate the Featured strip on the storefront — feature any product, upload a custom picture for it, set the order and toggle it live. Everything is managed here by admins and the Super Admin."
        actions={
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" /> Feature a product
          </Button>
        }
      />

      {entries === null ? (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="h-6 w-6 animate-spin text-primary-500" />
        </div>
      ) : entries.length === 0 ? (
        <Card>
          <EmptyState
            icon={Star}
            title="Nothing featured yet"
            description="Feature your first product — pick it, optionally upload a custom picture, and it appears on the storefront's Featured strip instantly."
          />
        </Card>
      ) : (
        <div className="space-y-4">
          {entries.map((entry) => {
            const product = entry.product
            const images = Array.isArray(product?.images) ? product.images : []
            const img = entry.custom_image || images[0] || null
            return (
              <Card key={entry.id} className={cn('transition-opacity', !entry.is_active && 'opacity-70')}>
                <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center">
                  {img ? (
                    <img
                      src={img}
                      alt=""
                      className="h-28 w-full shrink-0 rounded-xl bg-ink-100 object-cover sm:w-44"
                    />
                  ) : (
                    <div className="flex h-28 w-full shrink-0 items-center justify-center rounded-xl bg-ink-100 text-ink-300 sm:w-44">
                      <ImageIcon className="h-7 w-7" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-display text-base font-bold text-ink-900">
                        {product?.name || 'Product removed'}
                      </h3>
                      {entry.is_active ? (
                        <Badge color="green">Live</Badge>
                      ) : (
                        <Badge color="gray">Hidden</Badge>
                      )}
                      {entry.custom_image && <Badge color="blue">Custom picture</Badge>}
                      {product && product.status !== 'active' && <Badge color="yellow">Product not active</Badge>}
                    </div>
                    {product && (
                      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-ink-500">
                        <span className="font-semibold text-ink-700">{formatPrice(product.price)}</span>
                        {product.compare_price > 0 && (
                          <span>was {formatPrice(product.compare_price)}</span>
                        )}
                        <span className="text-ink-300">·</span>
                        <span>stock {product.stock ?? 0}</span>
                        <span className="text-ink-300">·</span>
                        <span>Sort {entry.sort_order}</span>
                      </div>
                    )}
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <label className="flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-ink-600">
                      <input
                        type="checkbox"
                        checked={entry.is_active}
                        onChange={() => toggleActive(entry)}
                        className="h-4 w-4 rounded border-ink-300 text-primary-600 focus:ring-primary-500"
                      />
                      Live
                    </label>
                    <Button variant="outline" size="sm" onClick={() => openEdit(entry)}>
                      <Pencil className="h-3.5 w-3.5" /> Edit
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-red-500 hover:bg-red-50 hover:text-red-600"
                      onClick={() => setDeleteTarget(entry)}
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Remove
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
        title={form.id ? 'Edit featured product' : 'Feature a product'}
        size="lg"
      >
        <form onSubmit={save} className="space-y-4">
          <Field
            label="Product"
            required
            hint={form.id ? 'The product is fixed while editing — remove the entry and feature another product instead.' : 'Shoppers see this product when they click the Featured card.'}
          >
            <ProductPicker
              product={form.product}
              onPick={form.id ? undefined : (p) => setForm((f) => ({ ...f, productId: p.id, product: p }))}
              onClear={form.id ? undefined : () => setForm((f) => ({ ...f, productId: null, product: null }))}
            />
          </Field>

          <Field label="Custom picture" hint="Upload any picture — the storefront strip shows it instead of the product's first photo">
            <FeaturedImagePicker
              value={form.customImage}
              onChange={(v) => setForm((f) => ({ ...f, customImage: v }))}
              productName={form.product?.name}
            />
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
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
            description="Hidden entries stay saved here but do not appear on the Featured strip."
          />

          <div className="flex justify-end gap-2 border-t border-ink-100 pt-4">
            <Button type="button" variant="outline" onClick={() => setFormOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving || !form.productId}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {form.id ? 'Save changes' : 'Feature product'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Remove confirmation */}
      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
        variant="danger"
        title="Remove featured product"
        confirmText="Remove"
        message={`Remove "${deleteTarget?.product?.name || 'this product'}" from the Featured strip? The product itself is not deleted.`}
      />
    </div>
  )
}
