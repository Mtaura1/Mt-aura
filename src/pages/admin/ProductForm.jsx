import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  Save,
  X,
  Tag,
  DollarSign,
  Boxes,
  Image as ImageIcon,
  ImagePlus,
  Link2,
  Loader2,
  Trash2,
  Plus,
  Lock,
  Wand2,
  BadgePercent,
  PackageSearch,
  Palette,
  Truck,
  ShieldCheck,
  Film,
  Play,
  Landmark,
} from 'lucide-react'
import {
  Card,
  CardHeader,
  PageHeader,
  Field,
  Input,
  Textarea,
  Select,
  Button,
  Toggle,
  Skeleton,
  EmptyState,
  Badge,
  ImageUploader,
} from '../../components/ui'
import { adminService } from '../../services/adminService'
import { marketService } from '../../services/marketService'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { slugify, generateSKU, generateProductCode, discountPercent, colorSwatch, formatPrice } from '../../utils/format'
import { isRequired, isPositiveNumber, isNumber, isUrl, validateForm } from '../../utils/validate'
import { PRODUCT_STATUSES, LOW_STOCK_THRESHOLD } from '../../constants'

const MAX_IMAGES = 6
const MAX_TIERS = 5
const MAX_VIDEO_MB = 50
const VIDEO_ACCEPT = 'video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov,.mkv'

/** Delivery fee modes — mirrored by database/product_delivery_settings.sql. */
const DELIVERY_MODES = [
  {
    value: 'default',
    label: 'Website default',
    desc: 'Charge the shipping fee set in Settings, with the free-shipping threshold applied.',
  },
  {
    value: 'custom',
    label: 'Custom fee',
    desc: 'Charge a specific delivery amount for this product (added once per cart line).',
  },
  {
    value: 'free',
    label: 'Free delivery',
    desc: 'Show “Free delivery” and charge nothing for this product.',
  },
  {
    value: 'hidden',
    label: 'Hide delivery info',
    desc: 'Show no delivery fee on the product page and charge nothing at checkout.',
  },
]

const DEFAULT_VALUES = {
  name: '',
  slug: '',
  description: '',
  category_id: '',
  price: '',
  compare_price: '',
  sku: '',
  product_code: '',
  stock: '0',
  low_stock_threshold: String(LOW_STOCK_THRESHOLD),
  status: 'draft',
  featured: false,
  delivery_fee_mode: 'default',
  advance_payment: false,
  delivery_fee: '',
  delivery_days_min: '',
  delivery_days_max: '',
  delivery_time_note: '',
  guarantee_note: '',
}

function SectionTitle({ icon: Icon, title, subtitle }) {
  return (
    <div className="flex items-center gap-2.5">
      <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-admin-softer text-admin">
        <Icon className="h-[18px] w-[18px]" />
      </span>
      <div>
        <h3 className="text-sm font-bold text-ink-900">{title}</h3>
        {subtitle && <p className="text-xs text-ink-400">{subtitle}</p>}
      </div>
    </div>
  )
}

/** One editable variant row in the form. */
const EMPTY_VARIANT = () => ({
  key: `v-${Math.random().toString(36).slice(2, 9)}`,
  color: '',
  size: '',
  material: '',
  sku: '',
  price_delta: '0',
  stock: '',
  image_url: '',
  is_active: true,
})

/**
 * Per-variant photo picker — the storefront shows this picture when the
 * customer picks that option (e.g. the chosen color).
 *
 * Upload goes to the public "product-images" bucket under <slug>/variants/;
 * admins can also paste an external URL or reuse one of the product photos.
 */
function VariantImagePicker({ value, onChange, folder, productImages = [] }) {
  const inputRef = useRef(null)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState('')
  const [showUrl, setShowUrl] = useState(false)
  const [showPick, setShowPick] = useState(false)

  const upload = async (file) => {
    if (!file) return
    setError('')
    if (!file.type.startsWith('image/')) {
      setError('"' + file.name + '" is not an image file.')
      return
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('Images must be 5 MB or smaller.')
      return
    }
    setUploading(true)
    try {
      const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg'
      const path = `${folder || 'new'}/variants/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`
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
          ? 'Upload blocked — your role cannot write to this bucket.'
          : err?.message || 'Upload failed. Please try again.'
      )
    } finally {
      setUploading(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  const candidates = productImages.filter((u) => u && u !== value)

  return (
    <div className="rounded-xl border border-ink-100 bg-ink-50/60 p-3">
      <div className="flex items-start gap-3">
        {/* Preview / placeholder */}
        {value ? (
          <img
            src={value}
            alt="Variant photo"
            className="h-16 w-16 shrink-0 rounded-lg border border-ink-200 bg-white object-cover"
            onError={(e) => {
              e.currentTarget.style.opacity = '0.35'
            }}
          />
        ) : (
          <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-lg border-2 border-dashed border-ink-200 bg-white text-ink-300">
            <ImageIcon className="h-5 w-5" />
          </span>
        )}

        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold text-ink-700">Photo shown when this option is selected</p>
          <p className="mt-0.5 text-[11px] leading-relaxed text-ink-400">
            Optional — the product gallery is used when empty.
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={uploading}
              onClick={() => inputRef.current?.click()}
            >
              {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ImagePlus className="h-3.5 w-3.5" />}
              {uploading ? 'Uploading…' : 'Upload photo'}
            </Button>
            {candidates.length > 0 && (
              <Button type="button" variant="ghost" size="sm" onClick={() => setShowPick((s) => !s)}>
                Use a product photo
              </Button>
            )}
            <Button type="button" variant="ghost" size="sm" onClick={() => setShowUrl((s) => !s)}>
              <Link2 className="h-3.5 w-3.5" /> Paste URL
            </Button>
            {value && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="text-red-500 hover:bg-red-50 hover:text-red-600"
                onClick={() => onChange('')}
              >
                <Trash2 className="h-3.5 w-3.5" /> Remove
              </Button>
            )}
          </div>

          {showUrl && (
            <div className="mt-2">
              <Input
                value={value}
                onChange={(e) => onChange(e.target.value)}
                placeholder="https://cdn.example.com/yellow.jpg"
                leftIcon={Link2}
              />
            </div>
          )}

          {showPick && candidates.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-2">
              {candidates.map((u) => (
                <button
                  key={u}
                  type="button"
                  onClick={() => {
                    onChange(u)
                    setShowPick(false)
                  }}
                  className="overflow-hidden rounded-lg border border-ink-200 transition hover:ring-2 hover:ring-admin"
                  aria-label="Use this product photo for the variant"
                >
                  <img src={u} alt="" className="h-12 w-12 bg-white object-cover" />
                </button>
              ))}
            </div>
          )}

          {error && <p className="mt-2 text-xs font-medium text-red-600">{error}</p>}
        </div>
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => upload(e.target.files?.[0])}
      />
    </div>
  )
}

/** One editable bulk-pricing row: "Buy at least N → X% or PKR off". */
const EMPTY_TIER = () => ({
  key: `t-${Math.random().toString(36).slice(2, 9)}`,
  min_qty: '2',
  discount_type: 'percent',
  discount_value: '',
})

/**
 * Product video picker — one video per product, shown in the storefront
 * gallery with its own play-badged thumbnail. Upload goes to the public
 * "product-videos" bucket (≤ 50 MB, mp4/webm/mov/mkv); a CDN URL also works.
 */
function ProductVideoPicker({ value, onChange, folder }) {
  const inputRef = useRef(null)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState('')
  const [showUrl, setShowUrl] = useState(false)

  const upload = async (file) => {
    if (!file) return
    setError('')
    if (!file.type.startsWith('video/')) {
      setError('"' + file.name + '" is not a video file.')
      return
    }
    if (file.size > MAX_VIDEO_MB * 1024 * 1024) {
      setError(`Videos must be ${MAX_VIDEO_MB} MB or smaller — compress it or trim the length first.`)
      return
    }
    setUploading(true)
    try {
      const ext = file.name.split('.').pop()?.toLowerCase() || 'mp4'
      const path = `${folder || 'new'}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`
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
      {value ? (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
          <video
            src={value}
            controls
            preload="metadata"
            className="h-44 w-full rounded-lg bg-black object-contain sm:w-64"
          />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold text-ink-700">Video attached</p>
            <p className="mt-0.5 text-[11px] leading-relaxed text-ink-400">
              Shown in the product gallery with a play button. Upload again to replace it.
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
                <Trash2 className="h-3.5 w-3.5" /> Remove
              </Button>
            </div>
            {error && <p className="mt-2 text-xs font-medium text-red-600">{error}</p>}
          </div>
        </div>
      ) : (
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex h-14 w-14 items-center justify-center rounded-lg border-2 border-dashed border-ink-200 bg-white text-ink-300">
              <Play className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold text-ink-700">Product video (optional)</p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-ink-400">
                MP4 / WebM / MOV up to {MAX_VIDEO_MB} MB — plays right on the product page.
              </p>
            </div>
            <Button type="button" variant="outline" size="sm" disabled={uploading} onClick={() => inputRef.current?.click()}>
              {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Film className="h-3.5 w-3.5" />}
              {uploading ? 'Uploading…' : 'Upload video'}
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => setShowUrl((s) => !s)}>
              <Link2 className="h-3.5 w-3.5" /> Paste URL
            </Button>
          </div>
          {showUrl && (
            <div className="mt-2">
              <Input
                value={value}
                onChange={(e) => onChange(e.target.value)}
                placeholder="https://cdn.example.com/demo.mp4"
                leftIcon={Link2}
              />
            </div>
          )}
          {error && <p className="mt-2 text-xs font-medium text-red-600">{error}</p>}
        </div>
      )}

      <input
        ref={inputRef}
        type="file"
        accept={VIDEO_ACCEPT}
        className="hidden"
        onChange={(e) => upload(e.target.files?.[0])}
      />
    </div>
  )
}

/** Create + edit product form for admins (route /admin/products/new and /admin/products/:id/edit). */
export default function ProductForm() {
  const { id } = useParams()
  const isEdit = Boolean(id)
  const navigate = useNavigate()
  const { profile, hasPermission } = useAuth()
  const adminId = profile?.role === 'admin' ? profile.id : null
  const toast = useToast()

  const [values, setValues] = useState(() => ({
    ...DEFAULT_VALUES,
    // Pre-fill a fresh 9-character item code when uploading a new product.
    product_code: isEdit ? '' : generateProductCode(),
  }))
  const [images, setImages] = useState([''])
  const [imgErrors, setImgErrors] = useState([null])
  const [videoUrl, setVideoUrl] = useState('')
  const [tiers, setTiers] = useState([])
  const [errors, setErrors] = useState({})
  const [variants, setVariants] = useState([])
  const [categories, setCategories] = useState([])
  const [loading, setLoading] = useState(isEdit)
  const [notFound, setNotFound] = useState(false)
  const [saving, setSaving] = useState(false)
  const [slugTouched, setSlugTouched] = useState(false)

  const requiredPermission = isEdit ? 'products.edit' : 'products.create'

  const set = (key, value) => setValues((v) => ({ ...v, [key]: value }))

  useEffect(() => {
    marketService.listCategories().then(({ data }) => setCategories(data || []))
  }, [])

  useEffect(() => {
    if (!isEdit) return
    let alive = true
    adminService.getProduct(id).then((res) => {
      if (!alive) return
      if (res.error || !res.data) {
        setNotFound(true)
      } else {
        const p = res.data
        setValues({
          name: p.name || '',
          slug: p.slug || '',
          description: p.description || '',
          category_id: p.category_id || '',
          price: p.price !== null && p.price !== undefined ? String(p.price) : '',
          compare_price: p.compare_price ? String(p.compare_price) : '',
          sku: p.sku || '',
          product_code: p.product_code || '',
          stock: String(p.stock ?? 0),
          low_stock_threshold: String(p.low_stock_threshold ?? LOW_STOCK_THRESHOLD),
          status: p.status || 'draft',
          featured: !!p.featured,
          delivery_fee_mode: p.delivery_fee_mode || 'default',
          advance_payment: !!p.advance_payment,
          delivery_fee: p.delivery_fee !== null && p.delivery_fee !== undefined ? String(p.delivery_fee) : '',
          delivery_days_min: p.delivery_days_min !== null && p.delivery_days_min !== undefined ? String(p.delivery_days_min) : '',
          delivery_days_max: p.delivery_days_max !== null && p.delivery_days_max !== undefined ? String(p.delivery_days_max) : '',
          delivery_time_note: p.delivery_time_note || '',
          guarantee_note: p.guarantee_note || '',
        })
        setImages(p.images?.length ? p.images : [''])
        setImgErrors((p.images?.length ? p.images : ['']).map(() => null))
        setVideoUrl(p.video_url || '')
        setTiers(
          (Array.isArray(p.bulk_pricing) ? p.bulk_pricing : []).map((t) => ({
            key: `t-${Math.random().toString(36).slice(2, 9)}`,
            min_qty: String(t.min_qty ?? ''),
            discount_type: t.discount_type === 'amount' ? 'amount' : 'percent',
            discount_value: t.discount_value !== null && t.discount_value !== undefined ? String(t.discount_value) : '',
          }))
        )
        setVariants(
          (p.variants || [])
            .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
            .map((v) => ({
              key: v.id,
              color: v.color || '',
              size: v.size || '',
              material: v.material || '',
              sku: v.sku || '',
              price_delta: v.price_delta !== null && v.price_delta !== undefined ? String(v.price_delta) : '0',
              stock: v.stock === null || v.stock === undefined ? '' : String(v.stock),
              image_url: v.image_url || '',
              is_active: v.is_active !== false,
            }))
        )
        setSlugTouched(true) // keep the existing slug untouched
      }
      setLoading(false)
    })
    return () => {
      alive = false
    }
  }, [id, isEdit])

  const handleNameChange = (value) => {
    setValues((v) => ({
      ...v,
      name: value,
      slug: slugTouched ? v.slug : slugify(value),
    }))
  }

  const updateImage = (index, value) => {
    setImages((prev) => prev.map((u, i) => (i === index ? value : u)))
    setImgErrors((prev) => prev.map((e, i) => (i === index ? isUrl(value, 'Image URL') : e)))
  }

  const addImage = () => {
    if (images.length >= MAX_IMAGES) return
    setImages((prev) => [...prev, ''])
    setImgErrors((prev) => [...prev, null])
  }

  const removeImage = (index) => {
    setImages((prev) => prev.filter((_, i) => i !== index))
    setImgErrors((prev) => prev.filter((_, i) => i !== index))
  }

  /* ── Variant rows ── */

  const addVariant = () => setVariants((prev) => [...prev, EMPTY_VARIANT()])

  const removeVariant = (key) => setVariants((prev) => prev.filter((v) => v.key !== key))

  const updateVariant = (key, field, value) =>
    setVariants((prev) => prev.map((v) => (v.key === key ? { ...v, [field]: value } : v)))

  const duplicateVariant = (key) =>
    setVariants((prev) => {
      const idx = prev.findIndex((v) => v.key === key)
      if (idx < 0) return prev
      const copy = { ...prev[idx], key: EMPTY_VARIANT().key }
      return [...prev.slice(0, idx + 1), copy, ...prev.slice(idx + 1)]
    })

  /* ── Multi-buy (bulk) tier rows ── */

  const addTier = () => setTiers((prev) => (prev.length >= MAX_TIERS ? prev : [...prev, EMPTY_TIER()]))

  const removeTier = (key) => setTiers((prev) => prev.filter((t) => t.key !== key))

  const updateTier = (key, field, value) =>
    setTiers((prev) => prev.map((t) => (t.key === key ? { ...t, [field]: value } : t)))

  const validationRules = {
    name: (v) => isRequired(v, 'Product name'),
    slug: (v) => isRequired(v, 'Slug'),
    category_id: (v) => isRequired(v, 'Category'),
    price: (v) => isPositiveNumber(v, 'Price'),
    compare_price: (v) => {
      if (v === '' || v === null || v === undefined) return null
      const err = isPositiveNumber(v, 'Compare price')
      if (err) return err
      if (Number(v) <= Number(values.price)) return 'Compare price must be greater than the price.'
      return null
    },
    stock: (v) => {
      const err = isNumber(v, 'Stock')
      if (err) return err
      if (Number(v) < 0) return 'Stock cannot be negative.'
      if (!Number.isInteger(Number(v))) return 'Stock must be a whole number.'
      return null
    },
    low_stock_threshold: (v) => {
      if (v === '' || v === null || v === undefined) return null
      const err = isNumber(v, 'Low stock threshold')
      if (err) return err
      if (Number(v) < 0) return 'Threshold cannot be negative.'
      return null
    },
    product_code: (v) => {
      if (v === '' || v === null || v === undefined) return null // DB auto-generates one
      if (!/^[A-Za-z0-9]{9}$/.test(String(v).trim())) {
        return 'Item code must be exactly 9 letters and/or numbers.'
      }
      return null
    },
    delivery_fee: (v) => {
      if (values.delivery_fee_mode !== 'custom') return null
      if (v === '' || v === null || v === undefined) return 'Enter the custom delivery fee amount.'
      const err = isNumber(v, 'Delivery fee')
      if (err) return err
      if (Number(v) < 0) return 'Delivery fee cannot be negative.'
      return null
    },
    delivery_days_min: (v) => {
      if (v === '' || v === null || v === undefined) return null
      const err = isNumber(v, 'Delivery days (from)')
      if (err) return err
      if (Number(v) < 0 || !Number.isInteger(Number(v))) return 'Use a whole number of days, 0 or more.'
      return null
    },
    delivery_days_max: (v) => {
      if (v === '' || v === null || v === undefined) return null
      const err = isNumber(v, 'Delivery days (to)')
      if (err) return err
      if (Number(v) < 0 || !Number.isInteger(Number(v))) return 'Use a whole number of days, 0 or more.'
      if (
        values.delivery_days_min !== '' &&
        values.delivery_days_max !== '' &&
        Number(v) < Number(values.delivery_days_min)
      ) {
        return '“To” must be greater than or equal to “from”.'
      }
      return null
    },
  }

  /** Clean + validate the multi-buy tier rows; returns { tiers, error }. */
  const cleanTiers = () => {
    const cleaned = []
    for (const t of tiers) {
      const min = parseInt(t.min_qty, 10)
      const val = Number(t.discount_value)
      if (String(t.min_qty).trim() === '' && String(t.discount_value).trim() === '') continue // skip untouched rows
      if (!Number.isInteger(min) || min < 2) {
        return { error: 'Every tier needs a “Buy at least” quantity of 2 or more.' }
      }
      if (!Number.isFinite(val) || val <= 0) {
        return { error: 'Every tier needs a discount greater than 0.' }
      }
      if (t.discount_type === 'percent' && val > 100) {
        return { error: 'Percentage discounts cannot exceed 100%.' }
      }
      cleaned.push({ min_qty: min, discount_type: t.discount_type, discount_value: val })
    }
    cleaned.sort((a, b) => a.min_qty - b.min_qty)
    return { tiers: cleaned }
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    const errs = validateForm(values, validationRules)
    const imageErrs = images.map((url) => (url.trim() ? isUrl(url, 'Image URL') : null))
    if (imageErrs.some(Boolean)) errs.images = 'Fix the highlighted image URLs below.'

    // Multi-buy tiers
    const tierResult = cleanTiers()
    if (tierResult.error) errs.bulk_pricing = tierResult.error

    // Validate variant rows
    for (const v of variants) {
      const delta = Number(v.price_delta)
      if (v.price_delta !== '' && (Number.isNaN(delta) || delta < 0)) {
        errs.variants = 'Variant price additions must be 0 or more.'
        break
      }
      if (v.stock !== '' && (!Number.isInteger(Number(v.stock)) || Number(v.stock) < 0)) {
        errs.variants = 'Variant stock must be a whole number of 0 or more (or empty to share the product stock).'
        break
      }
      if (String(v.image_url || '').trim() && isUrl(String(v.image_url).trim(), 'Variant photo')) {
        errs.variants = 'One of the option photos has an invalid URL — fix it or remove the URL.'
        break
      }
    }

    setErrors(errs)
    setImgErrors(imageErrs)
    if (Object.keys(errs).length > 0) {
      toast.error('Please fix the highlighted fields before saving.')
      return
    }

    // Drop rows with no attributes and merge duplicate combinations
    const cleaned = variants.filter(
      (v) => String(v.color).trim() || String(v.size).trim() || String(v.material).trim() || String(v.sku).trim()
    )
    const seen = new Set()
    const deduped = cleaned.filter((v) => {
      const combo = `${String(v.color).trim()}|${String(v.size).trim()}|${String(v.material).trim()}`
      if (seen.has(combo)) return false
      seen.add(combo)
      return true
    })
    if (deduped.length !== cleaned.length) {
      toast.info('Duplicate color/size/material combinations were merged.')
    }

    const payload = {
      name: values.name.trim(),
      slug: values.slug.trim(),
      description: values.description.trim(),
      category_id: values.category_id,
      price: Number(values.price),
      compare_price: values.compare_price === '' ? null : Number(values.compare_price),
      sku: values.sku.trim(),
      product_code: values.product_code.trim().toUpperCase(),
      stock: Math.max(0, Math.floor(Number(values.stock) || 0)),
      low_stock_threshold:
        values.low_stock_threshold === '' ? LOW_STOCK_THRESHOLD : Math.max(0, Math.floor(Number(values.low_stock_threshold))),
      status: values.status,
      featured: values.featured,
      images: images.map((u) => u.trim()).filter(Boolean),
      advance_payment: !!values.advance_payment,
      delivery_fee_mode: values.delivery_fee_mode || 'default',
      delivery_fee:
        values.delivery_fee_mode === 'custom' && values.delivery_fee !== ''
          ? Number(values.delivery_fee)
          : null,
      delivery_days_min:
        values.delivery_days_min === '' ? null : Math.max(0, Math.floor(Number(values.delivery_days_min))),
      delivery_days_max:
        values.delivery_days_max === '' ? null : Math.max(0, Math.floor(Number(values.delivery_days_max))),
      delivery_time_note: values.delivery_time_note.trim(),
      guarantee_note: values.guarantee_note.trim(),
      video_url: videoUrl.trim() || null,
      bulk_pricing: tierResult.tiers || [],
    }

    setSaving(true)
    const res = isEdit
      ? await adminService.updateProduct(id, payload)
      : await adminService.createProduct({ adminId, values: payload })

    if (res.error) {
      setSaving(false)
      toast.error(res.error)
      return
    }

    const productId = res.data?.id || id
    if (productId) {
      const vRes = await adminService.replaceVariants(productId, deduped)
      if (vRes.error) {
        setSaving(false)
        toast.error(`Product saved, but variants failed: ${vRes.error}`)
        return
      }
    }

    setSaving(false)
    toast.success(
      isEdit
        ? `Product updated successfully.${deduped.length ? ` ${deduped.length} option(s) saved.` : ''}`
        : `Product created successfully.${deduped.length ? ` ${deduped.length} option(s) added.` : ''}`
    )
    // Return to the catalog list of the console the editor was opened from.
    navigate(profile?.role === 'super_admin' ? '/super-admin/products' : '/admin/products')
  }

  const discount = discountPercent(values.price, values.compare_price)
  // Item codes are editable while uploading a product; after that, super admins only.
  const canEditCode = !isEdit || profile?.role === 'super_admin'
  const backToList = () => navigate(profile?.role === 'super_admin' ? '/super-admin/products' : '/admin/products')

  // ── Permission guard (belt & braces — routes already protect this page)
  if (!hasPermission(requiredPermission)) {
    return (
      <>
        <PageHeader title={isEdit ? 'Edit product' : 'New product'} />
        <Card>
          <EmptyState
            icon={Lock}
            title="Permission required"
            description={`Your role does not include "${requiredPermission}". Ask the Super Admin to grant access to manage products.`}
          />
        </Card>
      </>
    )
  }

  if (notFound) {
    return (
      <>
        <PageHeader title="Product not found" />
        <Card>
          <EmptyState
            icon={PackageSearch}
            title="We could not find that product"
            description="It may have been deleted or is outside your assigned catalog."
            action={
              <Button variant="outline" onClick={backToList}>
                Back to products
              </Button>
            }
          />
        </Card>
      </>
    )
  }

  return (
    <>
      <PageHeader
        title={isEdit ? 'Edit product' : 'New product'}
        description={isEdit ? 'Update catalog details, pricing and stock.' : 'Publish a new product to your catalog.'}
        actions={
          <Button variant="ghost" onClick={() => navigate(-1)}>
            <X className="h-4 w-4" /> Cancel
          </Button>
        }
      />

      {loading ? (
        <Card className="p-6">
          <Skeleton className="h-6 w-48" />
          <Skeleton className="mt-5 h-11 w-full" />
          <Skeleton className="mt-4 h-11 w-full" />
          <Skeleton className="mt-4 h-24 w-full" />
          <Skeleton className="mt-6 h-6 w-40" />
          <Skeleton className="mt-5 h-11 w-1/2" />
        </Card>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-5">
          {/* Basic information */}
          <Card>
            <CardHeader title="Basic information" subtitle="How the product appears on the storefront" />
            <div className="space-y-5 p-5">
              <SectionTitle icon={Tag} title="Identity" subtitle="Name, slug, description and category" />
              <div className="grid gap-5 sm:grid-cols-2">
                <Field label="Product name" required error={errors.name}>
                  <Input
                    value={values.name}
                    onChange={(e) => handleNameChange(e.target.value)}
                    placeholder="e.g. Aurora Wireless Headphones"
                    error={errors.name}
                  />
                </Field>
                <Field label="Slug" required error={errors.slug} hint="Auto-filled from the name — used in the public URL (/product/…).">
                  <Input
                    value={values.slug}
                    onChange={(e) => {
                      setSlugTouched(true)
                      set('slug', slugify(e.target.value))
                    }}
                    placeholder="aurora-wireless-headphones"
                    error={errors.slug}
                  />
                </Field>
              </div>
              <Field label="Description" hint="Rich detail helps conversion — materials, dimensions, what's in the box.">
                <Textarea
                  value={values.description}
                  onChange={(e) => set('description', e.target.value)}
                  placeholder="Describe the product…"
                  rows={5}
                />
              </Field>
              <Field label="Category" required error={errors.category_id}>
                <Select
                  value={values.category_id}
                  onChange={(e) => set('category_id', e.target.value)}
                  options={categories.map((c) => ({ value: c.id, label: c.name }))}
                  placeholder="Select a category"
                  error={errors.category_id}
                />
              </Field>
            </div>
          </Card>

          {/* Pricing */}
          <Card>
            <CardHeader title="Pricing" subtitle="Selling price, optional strike-through compare price and SKU" />
            <div className="space-y-5 p-5">
              <SectionTitle icon={DollarSign} title="Money & SKU" subtitle="Prices in PKR" />
              <div className="grid gap-5 sm:grid-cols-2">
                <Field label="Price" required error={errors.price}>
                  <Input
                    type="number"
                    min="0"
                    step="0.01"
                    value={values.price}
                    onChange={(e) => set('price', e.target.value)}
                    placeholder="0.00"
                    error={errors.price}
                  />
                </Field>
                <Field
                  label="Compare price"
                  error={errors.compare_price}
                  hint={discount > 0 ? 'Shown struck-through next to the price.' : 'Optional — set above the price to show a discount.'}
                >
                  <div className="flex items-center gap-2">
                    <Input
                      type="number"
                      min="0"
                      step="0.01"
                      value={values.compare_price}
                      onChange={(e) => set('compare_price', e.target.value)}
                      placeholder="0.00"
                      error={errors.compare_price}
                    />
                    {discount > 0 && (
                      <Badge color="red" className="shrink-0">
                        <BadgePercent className="h-3 w-3" /> -{discount}%
                      </Badge>
                    )}
                  </div>
                </Field>
              </div>
              <Field label="SKU" hint="Stock keeping unit — visible on invoices and packing slips.">
                <div className="flex gap-2">
                  <Input
                    value={values.sku}
                    onChange={(e) => set('sku', e.target.value)}
                    placeholder="e.g. AWH-8K2F1"
                    className="flex-1"
                  />
                  <Button variant="outline" onClick={() => set('sku', generateSKU(values.name))}>
                    <Wand2 className="h-4 w-4" /> Generate
                  </Button>
                </div>
              </Field>
              <Field
                label="Item code"
                error={errors.product_code}
                hint={
                  isEdit
                    ? canEditCode
                      ? 'Shown to customers on the product page — you have Super Admin rights, so it stays editable.'
                      : 'Locked after creation — only a Super Admin can change this code.'
                    : 'Shown to customers on the product page. Editable now; after creation only a Super Admin can change it.'
                }
              >
                <div className="flex gap-2">
                  <Input
                    value={values.product_code}
                    onChange={(e) =>
                      set('product_code', e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 9))
                    }
                    placeholder="e.g. K7M2XQ94R"
                    disabled={isEdit && !canEditCode}
                    className="flex-1 font-mono tracking-widest disabled:cursor-not-allowed disabled:bg-ink-50 disabled:text-ink-400"
                  />
                  {canEditCode && (
                    <Button variant="outline" onClick={() => set('product_code', generateProductCode())}>
                      <Wand2 className="h-4 w-4" /> Generate
                    </Button>
                  )}
                </div>
              </Field>
            </div>
          </Card>

          {/* Multi-buy discounts (bulk pricing) */}
          <Card>
            <CardHeader
              title="Multi-buy discounts"
              subtitle="Pack deals — the customer pays less per order when buying more units"
              action={<Badge color="green">{tiers.filter((t) => String(t.min_qty).trim() || String(t.discount_value).trim()).length} tier(s)</Badge>}
            />
            <div className="space-y-4 p-5">
              <SectionTitle
                icon={BadgePercent}
                title="Buy more, save more"
                subtitle="Shown on the product page and applied automatically in the cart and at checkout"
              />

              {errors.bulk_pricing && <p className="text-xs font-medium text-red-600">{errors.bulk_pricing}</p>}

              {tiers.length === 0 ? (
                <div className="rounded-xl border border-dashed border-ink-200 p-5 text-center">
                  <p className="text-sm font-semibold text-ink-600">No bulk deals yet</p>
                  <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-ink-400">
                    Add a tier like “Buy 2+ — 10% off” or “Buy 3+ — Rs 150 off”. The best tier wins automatically,
                    e.g. a customer buying 3 gets the Buy 3+ deal rather than Buy 2+.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {tiers.map((t, i) => (
                    <div key={t.key} className="rounded-xl border border-ink-100 p-3">
                      <div className="mb-2 flex items-center justify-between">
                        <p className="text-[11px] font-bold uppercase tracking-wide text-ink-400">Deal {i + 1}</p>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="text-red-500 hover:bg-red-50 hover:text-red-600"
                          onClick={() => removeTier(t.key)}
                          aria-label={`Remove deal ${i + 1}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                      <div className="grid gap-3 sm:grid-cols-3">
                        <Field label="Buy at least (units)" hint="2 or more">
                          <Input
                            type="number"
                            min="2"
                            step="1"
                            value={t.min_qty}
                            onChange={(e) => updateTier(t.key, 'min_qty', e.target.value.replace(/[^\d]/g, ''))}
                            placeholder="2"
                          />
                        </Field>
                        <Field label="Discount type">
                          <Select
                            value={t.discount_type}
                            onChange={(e) => updateTier(t.key, 'discount_type', e.target.value)}
                            options={[
                              { value: 'percent', label: 'Percentage (%)' },
                              { value: 'amount', label: 'Flat amount (PKR)' },
                            ]}
                          />
                        </Field>
                        <Field
                          label={t.discount_type === 'percent' ? 'Discount (%)' : 'Discount (PKR)'}
                          hint={t.discount_type === 'percent' ? 'e.g. 10 → 10% off the line' : 'e.g. 150 → Rs 150 off the line'}
                        >
                          <Input
                            type="number"
                            min="0"
                            step={t.discount_type === 'percent' ? '1' : '0.01'}
                            value={t.discount_value}
                            onChange={(e) => updateTier(t.key, 'discount_value', e.target.value)}
                            placeholder={t.discount_type === 'percent' ? '10' : '150'}
                          />
                        </Field>
                      </div>
                      {Number(t.min_qty) >= 2 && Number(t.discount_value) > 0 && (
                        <p className="mt-2 rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-100">
                          Customers buying {Math.floor(Number(t.min_qty))}+ save{' '}
                          {t.discount_type === 'percent' ? `${Number(t.discount_value)}%` : formatPrice(Number(t.discount_value))} on this item
                          {t.discount_type === 'percent' && Number(values.price) > 0 &&
                            ` — ${formatPrice(Number(values.price) * (1 - Math.min(Number(t.discount_value), 100) / 100))} each`}
                          .
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}

              <Button variant="outline" size="sm" onClick={addTier} disabled={tiers.length >= MAX_TIERS}>
                <Plus className="h-4 w-4" /> Add deal
              </Button>
            </div>
          </Card>

          {/* Inventory */}
          <Card>
            <CardHeader title="Inventory" subtitle="Stock levels, alerts and publication state" />
            <div className="space-y-5 p-5">
              <SectionTitle icon={Boxes} title="Stock & status" subtitle="You get a low-stock alert at the threshold" />
              <div className="grid gap-5 sm:grid-cols-2">
                <Field label="Stock" required error={errors.stock} hint="Units available to sell right now.">
                  <Input
                    type="number"
                    min="0"
                    step="1"
                    value={values.stock}
                    onChange={(e) => set('stock', e.target.value)}
                    error={errors.stock}
                  />
                </Field>
                <Field label="Low stock threshold" error={errors.low_stock_threshold} hint="Alert fires when stock falls to or below this.">
                  <Input
                    type="number"
                    min="0"
                    step="1"
                    value={values.low_stock_threshold}
                    onChange={(e) => set('low_stock_threshold', e.target.value)}
                    error={errors.low_stock_threshold}
                  />
                </Field>
                <Field label="Status" hint="Draft hides the product from the storefront.">
                  <Select
                    value={values.status}
                    onChange={(e) => set('status', e.target.value)}
                    options={PRODUCT_STATUSES}
                  />
                </Field>
                <div className="flex items-end pb-1">
                  <Toggle
                    checked={values.featured}
                    onChange={(v) => set('featured', v)}
                    label="Featured product"
                    description="Eligible for the homepage featured carousel."
                  />
                </div>
              </div>
            </div>
          </Card>

          {/* Delivery & guarantee */}
          <Card>
            <CardHeader
              title="Delivery & guarantee"
              subtitle="Per-product delivery fee, delivery estimate and order guarantee — shown on the product page"
            />
            <div className="space-y-5 p-5">
              <SectionTitle
                icon={Truck}
                title="Delivery fee"
                subtitle="What the customer pays for delivery of this product"
              />
              <div className="grid gap-3 sm:grid-cols-2">
                {DELIVERY_MODES.map((m) => {
                  const active = values.delivery_fee_mode === m.value
                  return (
                    <button
                      key={m.value}
                      type="button"
                      onClick={() => set('delivery_fee_mode', m.value)}
                      aria-pressed={active}
                      className={`rounded-xl border p-3.5 text-left transition-all ${
                        active
                          ? 'border-admin bg-admin-softer ring-1 ring-admin'
                          : 'border-ink-200 bg-white hover:border-ink-300'
                      }`}
                    >
                      <p className={`text-sm font-bold ${active ? 'text-admin' : 'text-ink-800'}`}>{m.label}</p>
                      <p className="mt-1 text-xs leading-relaxed text-ink-500">{m.desc}</p>
                    </button>
                  )
                })}
              </div>

              {values.delivery_fee_mode === 'custom' && (
                <Field
                  label="Custom delivery fee (PKR)"
                  required
                  error={errors.delivery_fee}
                  hint="Charged once for this product per cart line (not per unit)."
                >
                  <Input
                    type="number"
                    min="0"
                    step="0.01"
                    value={values.delivery_fee}
                    onChange={(e) => set('delivery_fee', e.target.value)}
                    error={errors.delivery_fee}
                    placeholder="e.g. 150"
                  />
                </Field>
              )}

              <SectionTitle
                icon={Truck}
                title="Delivery estimate"
                subtitle="Leave all three fields empty to hide the estimate from buyers completely"
              />
              <div className="grid gap-5 sm:grid-cols-3">
                <Field label="Delivery days — from" error={errors.delivery_days_min} hint="e.g. 2">
                  <Input
                    type="number"
                    min="0"
                    step="1"
                    value={values.delivery_days_min}
                    onChange={(e) => set('delivery_days_min', e.target.value)}
                    error={errors.delivery_days_min}
                  />
                </Field>
                <Field label="Delivery days — to" error={errors.delivery_days_max} hint="e.g. 4">
                  <Input
                    type="number"
                    min="0"
                    step="1"
                    value={values.delivery_days_max}
                    onChange={(e) => set('delivery_days_max', e.target.value)}
                    error={errors.delivery_days_max}
                  />
                </Field>
                <Field
                  label="Delivery time (optional)"
                  hint="Shown under the estimate, e.g. a drop-off window."
                >
                  <Input
                    value={values.delivery_time_note}
                    onChange={(e) => set('delivery_time_note', e.target.value)}
                    placeholder="Between 9:00 AM and 6:00 PM"
                  />
                </Field>
              </div>

              <SectionTitle
                icon={Landmark}
                title="Advance payment"
                subtitle="Buyer pays before delivery — the payment form (amount, bank details, screenshot proof) appears right after the order is placed and on the tracking page. Works for COD and bank transfer."
              />
              <Toggle
                checked={values.advance_payment}
                onChange={(v) => set('advance_payment', v)}
                label="Require advance payment for this product"
                description="Orders containing this product show the payment-evidence form after checkout — guests included, no login needed."
              />

              <SectionTitle
                icon={ShieldCheck}
                title="Order guarantee"
                subtitle="Leave empty to show the platform's standard buyer-protection text"
              />
              <Field label="Guarantee note">
                <Textarea
                  rows={3}
                  value={values.guarantee_note}
                  onChange={(e) => set('guarantee_note', e.target.value)}
                  placeholder="e.g. Includes a 1-year manufacturer warranty. Damaged on arrival? We replace or refund — no questions asked."
                />
              </Field>
            </div>
          </Card>

          {/* Variants */}
          <Card>
            <CardHeader
              title="Variants"
              subtitle="Color, size & material options customers pick from — each with its own price and stock"
              action={<Badge color="indigo">{variants.length} option(s)</Badge>}
            />
            <div className="space-y-4 p-5">
              <SectionTitle icon={Palette} title="Options & variations" subtitle="Leave stock empty to share the product's stock counter" />

              {errors.variants && <p className="text-xs font-medium text-red-600">{errors.variants}</p>}

              {variants.length === 0 ? (
                <div className="rounded-xl border border-dashed border-ink-200 p-5 text-center">
                  <p className="text-sm font-semibold text-ink-600">No variants yet</p>
                  <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-ink-400">
                    Add rows like "Black / L / Cotton" with an optional extra price and per-option stock. Customers
                    choose from stylish chips on the product page and the choice is printed on the order and receipt.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {variants.map((v, i) => (
                    <div key={v.key} className="rounded-xl border border-ink-100 p-3">
                      <div className="mb-2 flex items-center justify-between">
                        <p className="text-[11px] font-bold uppercase tracking-wide text-ink-400">Option {i + 1}</p>
                        <div className="flex items-center gap-1">
                          <Button variant="ghost" size="sm" onClick={() => duplicateVariant(v.key)}>
                            Duplicate
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="text-red-500 hover:bg-red-50 hover:text-red-600"
                            onClick={() => removeVariant(v.key)}
                            aria-label={`Remove option ${i + 1}`}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>
                      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
                        <Field label="Color">
                          <div className="flex items-center gap-2">
                            {colorSwatch(v.color) && (
                              <span
                                className="h-6 w-6 shrink-0 rounded-full border border-ink-200"
                                style={{ backgroundColor: colorSwatch(v.color) }}
                              />
                            )}
                            <Input
                              value={v.color}
                              onChange={(e) => updateVariant(v.key, 'color', e.target.value)}
                              placeholder="Black"
                            />
                          </div>
                        </Field>
                        <Field label="Size">
                          <Input
                            value={v.size}
                            onChange={(e) => updateVariant(v.key, 'size', e.target.value)}
                            placeholder="L / 42 / XL"
                          />
                        </Field>
                        <Field label="Material">
                          <Input
                            value={v.material}
                            onChange={(e) => updateVariant(v.key, 'material', e.target.value)}
                            placeholder="Cotton"
                          />
                        </Field>
                        <Field label="Price + (PKR)" hint="Added to the product price">
                          <Input
                            type="number"
                            min="0"
                            step="0.01"
                            value={v.price_delta}
                            onChange={(e) => updateVariant(v.key, 'price_delta', e.target.value)}
                            placeholder="0"
                          />
                        </Field>
                        <Field label="Stock" hint="Empty = share product stock">
                          <Input
                            type="number"
                            min="0"
                            step="1"
                            value={v.stock}
                            onChange={(e) => updateVariant(v.key, 'stock', e.target.value)}
                            placeholder="same"
                          />
                        </Field>
                        <Field label="SKU">
                          <Input
                            value={v.sku}
                            onChange={(e) => updateVariant(v.key, 'sku', e.target.value)}
                            placeholder="Optional"
                          />
                        </Field>
                      </div>

                      {/* Per-option photo — shown on the storefront when this option is picked */}
                      <div className="mt-3">
                        <VariantImagePicker
                          value={v.image_url}
                          onChange={(url) => updateVariant(v.key, 'image_url', url)}
                          folder={values.slug?.trim() || 'new'}
                          productImages={images.filter((u) => u.trim())}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <Button variant="outline" size="sm" onClick={addVariant}>
                <Plus className="h-4 w-4" /> Add option
              </Button>
            </div>
          </Card>

          {/* Images + video */}
          <Card>
            <CardHeader title="Media" subtitle={`Up to ${MAX_IMAGES} images plus one video — the first image is the cover`} />
            <div className="space-y-4 p-5">
              <SectionTitle icon={ImageIcon} title="Upload to Supabase Storage" subtitle="Files are stored in the product-images bucket and served from its public URL" />
              <ImageUploader
                bucket="product-images"
                folder={values.slug?.trim() || 'new'}
                value={images.filter((u) => u.trim())}
                onChange={(urls) => setImages(urls.length ? urls : [''])}
                max={MAX_IMAGES}
                hint="JPG / PNG / WebP up to 5 MB each."
              />

              <SectionTitle icon={Film} title="Product video" subtitle="Plays in the product gallery next to the photos — mp4 / webm / mov up to 50 MB" />
              <ProductVideoPicker value={videoUrl} onChange={setVideoUrl} folder={values.slug?.trim() || 'new'} />

              <SectionTitle icon={Link2} title="Or paste image URLs" subtitle="Use an external CDN link instead of uploading" />
              {images.map((url, i) => (
                <div key={i} className="flex items-start gap-2">
                  <div className="flex-1">
                    <Input
                      value={url}
                      onChange={(e) => updateImage(i, e.target.value)}
                      placeholder="https://cdn.example.com/photo-1.jpg"
                      leftIcon={Link2}
                      error={imgErrors[i]}
                    />
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="shrink-0 text-red-500 hover:bg-red-50 hover:text-red-600"
                    onClick={() => removeImage(i)}
                    disabled={images.length === 1}
                    aria-label={`Remove image ${i + 1}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              ))}
              {errors.images && <p className="text-xs font-medium text-red-600">{errors.images}</p>}
              <Button variant="outline" size="sm" onClick={addImage} disabled={images.length >= MAX_IMAGES}>
                <Plus className="h-4 w-4" /> Add image
              </Button>
              {images.some((u) => u.trim()) && (
                <div className="flex flex-wrap gap-2 border-t border-ink-100 pt-4">
                  {images
                    .filter((u) => u.trim())
                    .map((u, i) => (
                      <img
                        key={i}
                        src={u}
                        alt={`Preview ${i + 1}`}
                        className="h-16 w-16 rounded-lg border border-ink-100 object-cover"
                        onError={(e) => {
                          e.currentTarget.style.opacity = '0.3'
                        }}
                      />
                    ))}
                </div>
              )}
            </div>
          </Card>

          {/* Actions */}
          <div className="flex flex-col-reverse items-stretch gap-3 pb-2 sm:flex-row sm:justify-end">
            <Button variant="outline" type="button" onClick={() => navigate(-1)}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              {!saving && <Save className="h-4 w-4" />}
              {isEdit ? 'Save changes' : 'Create product'}
            </Button>
          </div>
        </form>
      )}
    </>
  )
}
