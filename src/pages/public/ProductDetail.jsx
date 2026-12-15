import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  BadgeCheck, CheckCircle2, ChevronRight, Heart, MessageSquare, Minus, PackageOpen, Play, Plus,
  Repeat, RotateCcw, ShieldCheck, ShoppingCart, Sparkles, Truck, Volume2, VolumeX, Zap,
} from 'lucide-react'
import { Badge, Button, Card, EmptyState, Field, Input, Modal, Skeleton, Tabs, Textarea } from '../../components/ui'
import { RatingStars } from '../../components/shared/RatingStars'
import { PriceTag } from '../../components/shared/PriceTag'
import { ProductCard } from '../../components/market/ProductCard'
import { marketService } from '../../services/marketService'
import { shopService } from '../../services/shopService'
import { useAuth } from '../../context/AuthContext'
import { useCart } from '../../context/CartContext'
import { useWishlist } from '../../context/WishlistContext'
import { useToast } from '../../context/ToastContext'
import { LOW_STOCK_THRESHOLD } from '../../constants'
import {
  cn, clamp, initials, timeAgo, truncate, formatVariantLabel, colorSwatch, formatPrice,
  bulkLineTotal, bulkDiscountAmount,
} from '../../utils/format'

const FALLBACK_IMG = (seed) => `https://picsum.photos/seed/${encodeURIComponent(seed || 'mt-aura')}/640/640`

/** Stable empty array so the variant hooks don't churn between renders. */
const EMPTY_VARIANTS = []

/** Thumbnail with per-image failure fallback. */
function Thumb({ src, seed, active, onClick, index }) {
  const [failed, setFailed] = useState(false)
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`View image ${index + 1}`}
      className={cn(
        'h-16 w-16 shrink-0 overflow-hidden rounded-xl border-2 bg-ink-100 transition-all sm:h-20 sm:w-20',
        active
          ? 'border-primary-600 opacity-100 ring-2 ring-primary-500/30'
          : 'border-transparent opacity-75 hover:opacity-100'
      )}
    >
      <img
        src={failed || !src ? FALLBACK_IMG(seed) : src}
        onError={() => setFailed(true)}
        alt=""
        className="h-full w-full object-cover"
      />
    </button>
  )
}

/** Gallery thumb for the product video — dark tile with a play badge. */
function VideoThumb({ poster, active, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Play product video"
      className={cn(
        'relative h-16 w-16 shrink-0 overflow-hidden rounded-xl border-2 bg-ink-900 transition-all sm:h-20 sm:w-20',
        active
          ? 'border-primary-600 opacity-100 ring-2 ring-primary-500/30'
          : 'border-transparent opacity-75 hover:opacity-100'
      )}
    >
      {poster && (
        <img src={poster} alt="" className="h-full w-full object-cover opacity-50" />
      )}
      <span className="absolute inset-0 flex flex-col items-center justify-center text-white">
        <Play className="h-5 w-5 fill-current drop-shadow" />
        <span className="mt-0.5 text-[9px] font-bold uppercase tracking-wider">Video</span>
      </span>
    </button>
  )
}

/**
 * Stylish looping product video player.
 * · Autoplays muted and repeats forever (browser autoplay policy requires
 *   a muted start — the glass button in the corner turns the sound on).
 * · Click anywhere to pause / resume — no native control bar.
 * · Right-click download, playback-speed and picture-in-picture are all
 *   disabled, so the menu from the native player is gone completely.
 */
function StylishVideoPlayer({ src, poster }) {
  const videoRef = useRef(null)
  const [paused, setPaused] = useState(false)
  const [muted, setMuted] = useState(true)
  const [progress, setProgress] = useState(0)

  // Safety net: if the browser blocks even muted autoplay, surface the
  // big play button instead of a frozen first frame.
  useEffect(() => {
    videoRef.current?.play().catch(() => setPaused(true))
  }, [src])

  const togglePlay = () => {
    const v = videoRef.current
    if (!v) return
    if (v.paused) v.play().catch(() => {})
    else v.pause()
  }

  const toggleMute = (e) => {
    e.stopPropagation()
    const v = videoRef.current
    if (!v) return
    v.muted = !v.muted
    setMuted(v.muted)
  }

  return (
    <div
      className="group relative aspect-square w-full cursor-pointer select-none animate-fade-in bg-black"
      onClick={togglePlay}
      onContextMenu={(e) => e.preventDefault()}
      role="button"
      aria-label="Product video — click to pause or resume"
    >
      <video
        ref={videoRef}
        src={src}
        poster={poster || undefined}
        autoPlay
        loop
        muted
        playsInline
        preload="auto"
        controlsList="nodownload noplaybackrate noremoteplayback"
        disablePictureInPicture
        onPlay={() => setPaused(false)}
        onPause={() => setPaused(true)}
        onTimeUpdate={(e) => {
          const v = e.currentTarget
          if (v.duration > 0) setProgress((v.currentTime / v.duration) * 100)
        }}
        className="h-full w-full object-contain"
      >
        Your browser does not support the video tag.
      </video>

      {/* soft vignette so the glass controls pop on any scene */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/50 to-transparent" />

      {/* PAUSED — dim the scene + big glassy play button */}
      {paused && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/35 animate-fade-in">
          <span className="flex h-20 w-20 items-center justify-center rounded-full bg-white/15 shadow-2xl ring-1 ring-white/40 backdrop-blur-md transition-transform group-hover:scale-105">
            <Play className="h-9 w-9 fill-white text-white drop-shadow" />
          </span>
        </div>
      )}

      {/* auto-replay badge (bottom-left — top corners belong to stock/color chips) */}
      <span className="pointer-events-none absolute bottom-5 left-4 flex items-center gap-1.5 rounded-full bg-black/45 px-3 py-1.5 text-[10px] font-bold uppercase tracking-widest text-white/90 ring-1 ring-white/20 backdrop-blur-md">
        <Repeat className="h-3 w-3" />
        Auto-replay
      </span>

      {/* mute / unmute glass button */}
      <button
        type="button"
        onClick={toggleMute}
        aria-label={muted ? 'Unmute video' : 'Mute video'}
        className="absolute bottom-5 right-4 flex h-10 w-10 items-center justify-center rounded-full bg-black/45 text-white ring-1 ring-white/25 backdrop-blur-md transition-all hover:scale-105 hover:bg-black/60"
      >
        {muted ? <VolumeX className="h-[18px] w-[18px]" /> : <Volume2 className="h-[18px] w-[18px]" />}
      </button>

      {/* slim glowing progress line */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[3px] bg-white/20">
        <div
          className="h-full bg-gradient-to-r from-primary-400 to-primary-600 shadow-[0_0_8px_rgba(147,51,234,0.8)] transition-[width] duration-150 ease-linear"
          style={{ width: `${progress}%` }}
        />
      </div>
    </div>
  )
}

function DetailSkeleton() {
  return (
    <div className="container-app py-8">
      <Skeleton className="h-4 w-52 rounded" />
      <div className="mt-6 grid gap-10 lg:grid-cols-2">
        <div>
          <Skeleton className="aspect-square w-full rounded-3xl" />
          <div className="mt-4 flex gap-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-16 w-16 rounded-xl sm:h-20 sm:w-20" />
            ))}
          </div>
        </div>
        <div className="space-y-4">
          <Skeleton className="h-5 w-28 rounded" />
          <Skeleton className="h-9 w-3/4 rounded-lg" />
          <Skeleton className="h-5 w-44 rounded" />
          <Skeleton className="h-10 w-40 rounded-lg" />
          <Skeleton className="h-5 w-32 rounded" />
          <Skeleton className="h-20 w-full rounded-xl" />
          <div className="flex gap-3 pt-2">
            <Skeleton className="h-12 w-40 rounded-xl" />
            <Skeleton className="h-12 w-32 rounded-xl" />
          </div>
        </div>
      </div>
    </div>
  )
}

export default function ProductDetail() {
  const { slug } = useParams()
  const navigate = useNavigate()
  const toast = useToast()
  const { user } = useAuth()
  const { addToCart } = useCart()
  const { isInWishlist, toggleWishlist } = useWishlist()

  const [product, setProduct] = useState(null)
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)
  const [related, setRelated] = useState(null)

  const [activeImg, setActiveImg] = useState(0)
  const [mainImgFailed, setMainImgFailed] = useState(false)
  const [videoActive, setVideoActive] = useState(false) // gallery switched to the video
  const [qty, setQty] = useState(1)
  const [adding, setAdding] = useState(false)
  const [buying, setBuying] = useState(false)
  const [tab, setTab] = useState('description')
  // Selected variant attributes (color / size / material)
  const [sel, setSel] = useState({ color: '', size: '', material: '' })

  // Review form
  const [reviewOpen, setReviewOpen] = useState(false)
  const [review, setReview] = useState({ rating: 0, title: '', comment: '' })
  const [reviewErrors, setReviewErrors] = useState({})
  const [submittingReview, setSubmittingReview] = useState(false)

  // Website-wide delivery defaults (used when the product uses 'default' mode)
  const [siteSettings, setSiteSettings] = useState({ shipping_fee: 250, free_shipping_threshold: 5000 })
  useEffect(() => {
    let alive = true
    marketService.getSiteSettings().then((res) => {
      if (!alive) return
      if (res.data && Object.keys(res.data).length > 0) {
        setSiteSettings((s) => ({ ...s, ...res.data }))
      }
    })
    return () => {
      alive = false
    }
  }, [])

  const load = useCallback(async () => {
    setLoading(true)
    setNotFound(false)
    setProduct(null)
    setRelated(null)
    setActiveImg(0)
    setMainImgFailed(false)
    setVideoActive(false)
    setQty(1)
    setTab('description')
    setSel({ color: '', size: '', material: '' })

    const { data, error } = await marketService.getProduct(slug)
    if (error || !data) {
      setNotFound(true)
      setLoading(false)
      return
    }
    setProduct(data)
    setLoading(false)
    const { data: rel } = await marketService.getRelatedProducts(data.category_id, data.id, 4)
    setRelated(rel || [])
  }, [slug])

  useEffect(() => {
    load()
  }, [load])

  /* ── Variant selection ── */

  const variantOptions = useMemo(() => product?.variants || EMPTY_VARIANTS, [product])
  const hasVariants = variantOptions.length > 0
  const variantGroups = useMemo(
    () =>
      ['color', 'size', 'material'].filter((g) =>
        variantOptions.some((v) => String(v[g] || '').trim() !== '')
      ),
    [variantOptions]
  )

  const matchesSel = useCallback(
    (v, selection) =>
      ['color', 'size', 'material'].every((g) => {
        const want = String(selection[g] || '').trim()
        return want === '' || String(v[g] || '') === want
      }),
    []
  )

  // Preselect the first in-stock variant whenever the product changes
  useEffect(() => {
    if (variantOptions.length === 0) return
    const first = variantOptions.find((v) => (v.stock ?? 1) > 0) || variantOptions[0]
    setSel({ color: first.color || '', size: first.size || '', material: first.material || '' })
  }, [variantOptions])

  const resolvedVariant = useMemo(
    () => variantOptions.find((v) => matchesSel(v, sel)) || null,
    [variantOptions, sel, matchesSel]
  )

  // Gallery: the selected variant's photo (e.g. the picked color) leads, then
  // the product images — so picking a color swaps the picture immediately.
  const displayImages = useMemo(() => {
    const base = Array.isArray(product?.images) ? product.images.filter(Boolean) : []
    const variantImg = resolvedVariant?.image_url
    if (variantImg && base[0] !== variantImg) return [variantImg, ...base]
    return base
  }, [product?.images, resolvedVariant?.image_url])

  // Jump back to the first (variant) image whenever the selection changes
  useEffect(() => {
    setActiveImg(0)
    setMainImgFailed(false)
  }, [displayImages])

  const pickVariantAttr = (group, value) => {
    setSel((prev) => {
      const next = { ...prev, [group]: value }
      let match = variantOptions.find((v) => matchesSel(v, next))
      if (!match) {
        // Keep the attribute the customer just picked and adopt the first
        // compatible combination for the remaining attributes.
        match =
          variantOptions.find((v) => String(v[group]) === value && (v.stock ?? 1) > 0) ||
          variantOptions.find((v) => String(v[group]) === value)
      }
      if (match) {
        for (const g of ['color', 'size', 'material']) next[g] = String(match[g] || '')
      }
      return next
    })
  }

  if (loading) return <DetailSkeleton />

  if (notFound) {
    return (
      <div className="container-app py-16">
        <div className="rounded-3xl border border-ink-100 bg-white shadow-soft">
          <EmptyState
            icon={PackageOpen}
            title="Product not found"
            description="This product may have been removed, renamed or sold out. Browse the full catalogue to find something similar."
            action={
              <Link to="/products" className="rounded-xl bg-primary-600 px-6 py-3 text-sm font-bold text-white shadow-pop transition-all hover:bg-primary-700">
                Browse all products
              </Link>
            }
          />
        </div>
      </div>
    )
  }

  const images = displayImages
  const mainSrc = !mainImgFailed && images[Math.min(activeImg, Math.max(images.length - 1, 0))]
    ? images[Math.min(activeImg, images.length - 1)]
    : FALLBACK_IMG(product.slug || product.id)
  const variantPrice = Number(product.price) + Number(resolvedVariant?.price_delta || 0)
  const variantStock = resolvedVariant
    ? resolvedVariant.stock ?? product.stock
    : hasVariants
      ? variantOptions.reduce((best, v) => Math.max(best, v.stock ?? 0), 0)
      : product.stock
  const selectionMissing = hasVariants && !resolvedVariant
  const outOfStock = variantStock <= 0 || selectionMissing
  const maxQty = Math.max(1, variantStock > 0 ? variantStock : 1)
  const reviews = product.reviews || []
  const reviewCount = product.review_count ?? reviews.length
  const wished = isInWishlist(product.id)
  const shortDescription = product.description ? truncate(product.description, 200) : ''

  /* ── Multi-buy (bulk) pricing — tiers set by the seller ── */
  const tiers = Array.isArray(product.bulk_pricing) ? product.bulk_pricing : []
  const sortedTiers = tiers
    .filter((t) => Number(t?.min_qty) >= 2 && Number(t?.discount_value) > 0)
    .sort((a, b) => Number(a.min_qty) - Number(b.min_qty))
  const bulkSaved = bulkDiscountAmount(variantPrice, qty, tiers)
  const bulkEffTotal = bulkLineTotal(variantPrice, qty, tiers)
  const hasVideo = Boolean(String(product.video_url || '').trim())
  const videoUrl = String(product.video_url || '').trim()

  /* ── Delivery & guarantee (admin-configured per product) ── */

  const deliveryMode = product.delivery_fee_mode || 'default'
  const customDeliveryFee = Number(product.delivery_fee) || 0
  const defaultShipFee = Number(siteSettings.shipping_fee) || 0
  const freeThreshold = Number(siteSettings.free_shipping_threshold) || 0
  const freeShipRs = freeThreshold > 0 ? `Rs ${freeThreshold.toLocaleString('en-US')}` : 'Rs 5,000'

  // Estimated arrival window — computed only when the admin set day(s).
  // Plain computation (NOT a hook): this runs after the loading/notFound early
  // returns, and a hook here would break hook order (React error #310).
  const arrivalMin = product?.delivery_days_min != null ? Number(product.delivery_days_min) : null
  const arrivalMax = product?.delivery_days_max != null ? Number(product.delivery_days_max) : null
  let arrivalRange = null
  if (arrivalMin != null || arrivalMax != null) {
    const lo = arrivalMin ?? arrivalMax
    const hi = arrivalMax ?? lo
    const fmt = (d) => d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })
    const from = new Date()
    from.setDate(from.getDate() + lo)
    const to = new Date()
    to.setDate(to.getDate() + hi)
    arrivalRange = lo === hi ? fmt(from) : `${fmt(from)} – ${fmt(to)}`
  }
  const timeNote = String(product.delivery_time_note || '').trim()
  const guaranteeNote = String(product.guarantee_note || '').trim()

  const deliveryTitle =
    deliveryMode === 'free'
      ? 'Free delivery'
      : deliveryMode === 'custom'
        ? `Delivery ${formatPrice(customDeliveryFee)}`
        : `Delivery from ${formatPrice(defaultShipFee)}`
  const deliverySub =
    deliveryMode === 'free'
      ? 'No delivery charge on this item'
      : deliveryMode === 'custom'
        ? 'Flat fee for this item, charged once'
        : freeThreshold > 0
          ? `Free over ${formatPrice(freeThreshold)}`
          : 'Website standard rate'

  /* ── Cart / wishlist actions ── */

  const handleAdd = async () => {
    if (selectionMissing) {
      toast.warning('Please select the available options first.')
      return
    }
    setAdding(true)
    const result = await addToCart(product, qty, resolvedVariant)
    setAdding(false)
    const variantSuffix = resolvedVariant ? ` (${formatVariantLabel(resolvedVariant)})` : ''
    if (result.ok) toast.success(`Added ${qty} × ${truncate(product.name, 32)}${variantSuffix} to your cart`)
    else if (result.error?.includes('sign in')) toast.warning(result.error, 'Sign in required')
    else toast.error(result.error || 'Could not add to cart')
  }

  const handleBuyNow = async () => {
    if (selectionMissing) {
      toast.warning('Please select the available options first.')
      return
    }
    setBuying(true)
    const result = await addToCart(product, qty, resolvedVariant)
    setBuying(false)
    if (result.ok) navigate('/cart')
    else if (result.error?.includes('sign in')) toast.warning(result.error, 'Sign in required')
    else toast.error(result.error || 'Could not start checkout')
  }

  const handleWishlist = async () => {
    const result = await toggleWishlist(product.id)
    if (result.ok) toast.success(result.added ? 'Saved to wishlist' : 'Removed from wishlist')
    else if (result.error?.includes('sign in')) toast.warning(result.error, 'Sign in required')
    else toast.error(result.error || 'Could not update wishlist')
  }

  /* ── Reviews ── */

  const openReviewForm = async () => {
    if (!user) {
      toast.warning('Please sign in to write a review.', 'Sign in required')
      return
    }
    const purchased = await shopService.hasPurchasedProduct(user.id, product.id)
    if (!purchased) {
      toast.warning('Only verified buyers can review this product.', 'Verified buyers only')
      return
    }
    setReview({ rating: 0, title: '', comment: '' })
    setReviewErrors({})
    setReviewOpen(true)
  }

  const submitReview = async (e) => {
    e.preventDefault()
    const errors = {}
    if (!review.rating) errors.rating = 'Select a star rating.'
    if (!review.comment.trim()) errors.comment = 'Share a few words about the product.'
    setReviewErrors(errors)
    if (Object.keys(errors).length > 0) return

    setSubmittingReview(true)
    const { error } = await shopService.submitReview({
      userId: user.id,
      productId: product.id,
      rating: review.rating,
      title: review.title.trim(),
      comment: review.comment.trim(),
    })
    setSubmittingReview(false)
    if (error) {
      toast.error(error)
      return
    }
    toast.success('Thanks! Your review has been published.')
    setReviewOpen(false)
    load() // refetch product so the new review + rating show up
  }

  return (
    <div className="pb-14">
      <div className="container-app py-8">
        {/* Breadcrumb */}
        <nav className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-ink-400" aria-label="Breadcrumb">
          <Link to="/" className="transition-colors hover:text-primary-600">Home</Link>
          <ChevronRight className="h-3 w-3" />
          <Link to="/products" className="transition-colors hover:text-primary-600">Shop</Link>
          {product.category && (
            <>
              <ChevronRight className="h-3 w-3" />
              <Link to={`/category/${product.category.slug}`} className="transition-colors hover:text-primary-600">
                {product.category.name}
              </Link>
            </>
          )}
          <ChevronRight className="h-3 w-3" />
          <span className="line-clamp-1 max-w-[200px] text-ink-600 sm:max-w-xs">{product.name}</span>
        </nav>

        {/* Main grid */}
        <div className="mt-6 grid animate-slide-up gap-10 lg:grid-cols-2">
          {/* LEFT — gallery */}
          <div>
            <div className="relative overflow-hidden rounded-3xl bg-ink-100 shadow-soft">
              {videoActive && hasVideo ? (
                <StylishVideoPlayer src={videoUrl} poster={images[0]} />
              ) : (
                <img
                  key={mainSrc}
                  src={mainSrc}
                  alt={`${product.name}${resolvedVariant?.color ? ` — ${resolvedVariant.color}` : ''}`}
                  onError={() => setMainImgFailed(true)}
                  className="aspect-square w-full animate-fade-in object-cover"
                />
              )}
              {resolvedVariant?.image_url && (
                <span className="absolute right-4 top-4 rounded-lg bg-ink-900/80 px-3 py-1.5 text-[11px] font-bold text-white shadow animate-fade-in">
                  {resolvedVariant.color ? `${resolvedVariant.color} · ` : ''}Selected color
                </span>
              )}
              {product.stock <= 0 && (
                <span className="absolute left-4 top-4 rounded-lg bg-red-500 px-3 py-1.5 text-xs font-bold text-white shadow">
                  Out of stock
                </span>
              )}
              {product.stock > 0 && product.stock <= LOW_STOCK_THRESHOLD && (
                <span className="absolute left-4 top-4 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-white shadow">
                  Only {product.stock} left
                </span>
              )}
            </div>
            {(images.length > 1 || hasVideo) && (
              <div className="mt-4 flex gap-3 overflow-x-auto pb-1 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
                {images.map((src, i) => (
                  <Thumb
                    key={`${src}-${i}`}
                    src={src}
                    seed={`${product.slug}-${i}`}
                    index={i}
                    active={!videoActive && i === activeImg}
                    onClick={() => {
                      setVideoActive(false)
                      setActiveImg(i)
                      setMainImgFailed(false)
                    }}
                  />
                ))}
                {hasVideo && (
                  <VideoThumb
                    poster={images[0]}
                    active={videoActive}
                    onClick={() => setVideoActive(true)}
                  />
                )}
              </div>
            )}
          </div>

          {/* RIGHT — details */}
          <div className="flex flex-col">
            {product.category && (
              <Link
                to={`/category/${product.category.slug}`}
                className="inline-flex w-fit items-center rounded-full bg-primary-50 px-3 py-1 text-xs font-bold text-primary-700 ring-1 ring-primary-200 transition-colors hover:bg-primary-100"
              >
                {product.category.name}
              </Link>
            )}

            <h1 className="mt-3 font-display text-2xl font-extrabold leading-tight tracking-tight text-ink-900 sm:text-3xl">
              {product.name}
            </h1>

            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5">
              <RatingStars value={product.rating || 0} count={reviewCount} size="md" showValue />
              {(product.sold_count || 0) > 0 && (
                <span className="text-sm text-ink-400">
                  <span className="font-bold text-ink-700">{product.sold_count.toLocaleString()}</span> sold
                </span>
              )}
              {product.sku && <span className="text-xs text-ink-400">SKU: {product.sku}</span>}
              {product.product_code && (
                <span
                  className="ml-auto rounded-md bg-ink-50 px-2 py-0.5 font-mono text-[11px] font-semibold tracking-wider text-ink-400 ring-1 ring-ink-100"
                  title="Item code"
                >
                  #{product.product_code}
                </span>
              )}
            </div>

            <PriceTag price={variantPrice} comparePrice={product.compare_price} size="lg" className="mt-4" />

            {/* Buy more, save more — the seller's multi-buy tiers */}
            {sortedTiers.length > 0 && (
              <div className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4">
                <p className="flex items-center gap-2 text-sm font-bold text-emerald-800">
                  <Sparkles className="h-4 w-4" /> Buy more, save more
                </p>
                <div className="mt-2.5 space-y-1.5">
                  {sortedTiers.map((t) => {
                    const min = Math.floor(Number(t.min_qty))
                    const val = Number(t.discount_value)
                    const activeTier = qty >= min
                    return (
                      <div
                        key={`${min}-${t.discount_type}`}
                        className={cn(
                          'flex items-center justify-between gap-2 rounded-xl px-3 py-1.5 text-xs transition-colors',
                          activeTier
                            ? 'bg-emerald-600 text-white shadow-sm'
                            : 'bg-white/80 text-ink-600 ring-1 ring-emerald-100'
                        )}
                      >
                        <span className="font-bold">
                          Buy {min}+ — {t.discount_type === 'percent' ? `save ${val}%` : `save ${formatPrice(val)}`}
                        </span>
                        <span className="font-semibold">
                          {t.discount_type === 'percent'
                            ? `${formatPrice(variantPrice * (1 - Math.min(val, 100) / 100))} each`
                            : 'off this item'}
                        </span>
                      </div>
                    )
                  })}
                </div>
              </div>
            )}

            {/* Variant selector — color / size / material */}
            {hasVariants && variantGroups.length > 0 && (
              <div className="mt-5 space-y-4">
                {variantGroups.map((group) => {
                  const values = [...new Set(variantOptions.map((v) => String(v[group] || '').trim()).filter(Boolean))]
                  if (values.length === 0) return null
                  const groupLabel = group === 'color' ? 'Color' : group === 'size' ? 'Size' : 'Material'
                  return (
                    <div key={group}>
                      <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.14em] text-ink-400">
                        {groupLabel}
                        {sel[group] && (
                          <span className="ml-1.5 font-semibold normal-case tracking-normal text-ink-700">
                            · {sel[group]}
                          </span>
                        )}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {values.map((value) => {
                          const isSelected = String(sel[group] || '') === value
                          const inStock = variantOptions.some(
                            (v) => String(v[group] || '').trim() === value && (v.stock ?? 1) > 0
                          )
                          const swatch = group === 'color' ? colorSwatch(value) : null
                          // A photo attached to this option (e.g. per-color photo) — shown right on the chip
                          const optionPhoto =
                            group === 'color'
                              ? variantOptions.find(
                                  (v) => String(v.color || '').trim() === value && v.image_url
                                )?.image_url
                              : null
                          return (
                            <button
                              key={value}
                              type="button"
                              onClick={() => pickVariantAttr(group, value)}
                              disabled={!inStock}
                              aria-pressed={isSelected}
                              className={cn(
                                'group flex items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-semibold transition-all duration-200 active:scale-95',
                                isSelected
                                  ? 'border-primary-600 bg-primary-600 text-white shadow-pop'
                                  : 'border-ink-200 bg-white text-ink-700 hover:border-primary-400 hover:text-primary-700',
                                !inStock && 'cursor-not-allowed border-dashed opacity-40 line-through',
                                !inStock && !isSelected && 'text-ink-300'
                              )}
                            >
                              {optionPhoto ? (
                                <img
                                  src={optionPhoto}
                                  alt=""
                                  className="h-6 w-6 rounded-full border border-ink-900/10 bg-white object-cover"
                                  onError={(e) => {
                                    e.currentTarget.style.display = 'none'
                                  }}
                                />
                              ) : (
                                swatch && (
                                  <span
                                    className="h-4 w-4 rounded-full border border-ink-900/10 shadow-inner"
                                    style={{ backgroundColor: swatch }}
                                    aria-hidden="true"
                                  />
                                )
                              )}
                              {value}
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  )
                })}
                {resolvedVariant?.sku && (
                  <p className="text-xs text-ink-400">Option SKU: {resolvedVariant.sku}</p>
                )}
              </div>
            )}

            {/* Stock status */}
            <div className="mt-4">
              {outOfStock && !selectionMissing ? (
                <Badge color="red" dot>Currently out of stock — check back soon</Badge>
              ) : selectionMissing ? (
                <p className="text-sm font-semibold text-amber-600">Please select an available option above.</p>
              ) : variantStock > 0 && variantStock <= LOW_STOCK_THRESHOLD ? (
                <p className="flex items-center gap-1.5 text-sm font-semibold text-amber-600">
                  <Zap className="h-4 w-4 fill-amber-500 text-amber-500" />
                  Low stock — only {variantStock} left. Order soon!
                </p>
              ) : (
                <p className="flex items-center gap-1.5 text-sm font-semibold text-emerald-600">
                  <BadgeCheck className="h-4 w-4" />
                  In stock: {variantStock} available
                </p>
              )}
            </div>

            {shortDescription && (
              <p className="mt-4 text-sm leading-relaxed text-ink-500">{shortDescription}</p>
            )}

            {/* Quantity + actions */}
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <div className="flex h-12 items-center rounded-xl border border-ink-200 bg-white">
                <button
                  type="button"
                  onClick={() => setQty((q) => clamp(q - 1, 1, maxQty))}
                  disabled={qty <= 1}
                  aria-label="Decrease quantity"
                  className="flex h-full w-10 items-center justify-center text-ink-600 transition-colors hover:text-primary-600 disabled:opacity-30"
                >
                  <Minus className="h-4 w-4" />
                </button>
                <input
                  type="number"
                  min="1"
                  max={maxQty}
                  value={qty}
                  onChange={(e) => setQty(clamp(parseInt(e.target.value, 10) || 1, 1, maxQty))}
                  aria-label="Quantity"
                  className="h-full w-12 border-x border-ink-200 text-center text-sm font-bold text-ink-900 outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                />
                <button
                  type="button"
                  onClick={() => setQty((q) => clamp(q + 1, 1, maxQty))}
                  disabled={qty >= maxQty}
                  aria-label="Increase quantity"
                  className="flex h-full w-10 items-center justify-center text-ink-600 transition-colors hover:text-primary-600 disabled:opacity-30"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>

              <Button
                size="lg"
                onClick={handleAdd}
                loading={adding}
                disabled={outOfStock}
                className="min-w-[180px] flex-1 sm:flex-none"
              >
                <ShoppingCart className="h-4.5 w-4.5 h-[18px] w-[18px]" />
                {outOfStock ? (selectionMissing ? 'Select an option' : 'Out of stock') : 'Add to cart'}
              </Button>
              <Button
                size="lg"
                variant="secondary"
                onClick={handleBuyNow}
                loading={buying}
                disabled={outOfStock}
                className="min-w-[140px] flex-1 sm:flex-none"
              >
                Buy now
              </Button>
              <button
                type="button"
                onClick={handleWishlist}
                aria-label={wished ? 'Remove from wishlist' : 'Save to wishlist'}
                className={cn(
                  'flex h-12 w-12 items-center justify-center rounded-xl border transition-all active:scale-90',
                  wished
                    ? 'border-red-200 bg-red-50 text-red-500 hover:bg-red-100'
                    : 'border-ink-200 bg-white text-ink-500 hover:border-red-300 hover:text-red-500'
                )}
              >
                <Heart className={cn('h-5 w-5', wished && 'fill-current')} />
              </button>
            </div>

            {/* Multi-buy total for the chosen quantity */}
            {qty > 1 && (
              <p className="mt-3 text-sm font-semibold text-ink-700">
                {qty} × {formatPrice(variantPrice)} = <b>{formatPrice(bulkEffTotal)}</b>
                {bulkSaved > 0 && (
                  <span className="ml-2 font-bold text-emerald-600">You save {formatPrice(bulkSaved)}</span>
                )}
              </p>
            )}

            {/* Assurance rows — delivery row follows the product's fee mode */}
            <div className="mt-6 grid gap-3 rounded-2xl border border-ink-100 bg-white p-4 sm:grid-cols-3">
              {[
                deliveryMode !== 'hidden' && {
                  icon: Truck,
                  title: deliveryTitle,
                  text: deliverySub,
                },
                { icon: RotateCcw, title: '14-day returns', text: 'No-questions-asked policy' },
                { icon: ShieldCheck, title: 'Secure payment', text: 'COD & bank transfer' },
              ]
                .filter(Boolean)
                .map((item) => (
                  <div key={item.title} className="flex items-center gap-2.5">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary-50 text-primary-600">
                      <item.icon className="h-4 w-4" />
                    </span>
                    <div>
                      <p className="text-xs font-bold text-ink-900">{item.title}</p>
                      <p className="text-[11px] text-ink-400">{item.text}</p>
                    </div>
                  </div>
                ))}
            </div>

            {/* Delivery & guarantee details — only what the seller actually set */}
            {(deliveryMode !== 'hidden' || arrivalRange || timeNote || guaranteeNote) && (
              <div className="mt-4 space-y-2.5 rounded-2xl border border-ink-100 bg-ink-50/50 p-4">
                {deliveryMode !== 'hidden' && (
                  <p className="flex items-start gap-2.5 text-sm text-ink-700">
                    <Truck className="mt-0.5 h-4 w-4 shrink-0 text-primary-600" />
                    <span>
                      {deliveryMode === 'custom' && (
                        <>
                          This item has a flat delivery fee of <b>{formatPrice(customDeliveryFee)}</b> — added once at
                          checkout.
                        </>
                      )}
                      {deliveryMode === 'free' && <>This item ships <b>free</b> — no delivery charge at checkout.</>}
                      {deliveryMode === 'default' && (
                        <>
                          Standard delivery is <b>{formatPrice(defaultShipFee)}</b>
                          {freeThreshold > 0 && (
                            <>
                              {' '}— free on orders over <b>{formatPrice(freeThreshold)}</b>
                            </>
                          )}
                          .
                        </>
                      )}
                    </span>
                  </p>
                )}
                {(arrivalRange || timeNote) && (
                  <p className="flex items-start gap-2.5 text-sm text-ink-700">
                    <BadgeCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary-600" />
                    <span>
                      {arrivalRange && (
                        <>
                          Estimated delivery: <b>{arrivalRange}</b>
                        </>
                      )}
                      {arrivalRange && timeNote && ' · '}
                      {timeNote && <span className="text-ink-500">{timeNote}</span>}
                    </span>
                  </p>
                )}
                {guaranteeNote && (
                  <p className="flex items-start gap-2.5 text-sm text-ink-700">
                    <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary-600" />
                    <span>
                      <b>Order guarantee:</b> {guaranteeNote}
                    </span>
                  </p>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Tabs card */}
        <Card className="mt-12 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-4">
            <div className="flex items-center gap-3">
              <span className="font-display text-2xl font-extrabold text-ink-900">
                {(product.rating || 0) > 0 ? (product.rating || 0).toFixed(1) : 'New'}
              </span>
              <div>
                <RatingStars value={product.rating || 0} size="sm" />
                <p className="text-xs text-ink-400">Based on {reviewCount} verified review{reviewCount === 1 ? '' : 's'}</p>
              </div>
            </div>
            <Button variant="outline" size="sm" onClick={openReviewForm}>
              <MessageSquare className="h-4 w-4" /> Write a review
            </Button>
          </div>

          <Tabs
            className="mt-3 px-3"
            tabs={[
              { key: 'description', label: 'Description' },
              { key: 'reviews', label: 'Reviews', count: reviewCount },
              { key: 'shipping', label: 'Shipping & Returns' },
            ]}
            active={tab}
            onChange={setTab}
          />

          <div className="px-5 py-6 sm:px-6">
            {tab === 'description' && (
              <div className="grid gap-8 lg:grid-cols-3">
                <div className="lg:col-span-2">
                  {product.description ? (
                    <p className="whitespace-pre-line leading-relaxed text-ink-600">{product.description}</p>
                  ) : (
                    <p className="text-ink-500">No detailed description was provided for this product yet.</p>
                  )}
                  <dl className="mt-6 grid grid-cols-2 gap-4 text-sm sm:grid-cols-3">
                    <div className="rounded-xl bg-ink-50 p-3">
                      <dt className="text-xs font-semibold text-ink-400">Category</dt>
                      <dd className="mt-0.5 font-bold text-ink-800">{product.category?.name || 'Marketplace'}</dd>
                    </div>
                    <div className="rounded-xl bg-ink-50 p-3">
                      <dt className="text-xs font-semibold text-ink-400">SKU</dt>
                      <dd className="mt-0.5 font-bold text-ink-800">{product.sku || '—'}</dd>
                    </div>
                    <div className="rounded-xl bg-ink-50 p-3">
                      <dt className="text-xs font-semibold text-ink-400">Units sold</dt>
                      <dd className="mt-0.5 font-bold text-ink-800">{(product.sold_count || 0).toLocaleString()}</dd>
                    </div>
                    {deliveryMode === 'custom' && (
                      <div className="rounded-xl bg-ink-50 p-3">
                        <dt className="text-xs font-semibold text-ink-400">Delivery fee</dt>
                        <dd className="mt-0.5 font-bold text-ink-800">{formatPrice(customDeliveryFee)}</dd>
                      </div>
                    )}
                    {deliveryMode === 'free' && (
                      <div className="rounded-xl bg-ink-50 p-3">
                        <dt className="text-xs font-semibold text-ink-400">Delivery</dt>
                        <dd className="mt-0.5 font-bold text-emerald-600">Free</dd>
                      </div>
                    )}
                    {deliveryMode !== 'hidden' && arrivalRange && (
                      <div className="rounded-xl bg-ink-50 p-3">
                        <dt className="text-xs font-semibold text-ink-400">Delivery estimate</dt>
                        <dd className="mt-0.5 font-bold text-ink-800">{arrivalRange}</dd>
                      </div>
                    )}
                  </dl>
                </div>
                <div className="rounded-2xl bg-primary-50 p-5 ring-1 ring-primary-100">
                  <h4 className="flex items-center gap-2 text-sm font-bold text-ink-900">
                    <Sparkles className="h-4 w-4 text-primary-600" /> Why shoppers love it here
                  </h4>
                  <ul className="mt-3 space-y-2.5 text-sm text-ink-600">
                    {[
                      'Quality-checked before it leaves the warehouse',
                      `Free shipping on every order over ${freeShipRs}`,
                      '14-day hassle-free returns',
                      'Buyer protection included on this item',
                    ].map((line) => (
                      <li key={line} className="flex items-start gap-2">
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary-600" />
                        {line}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}

            {tab === 'reviews' && (
              <div>
                {reviews.length === 0 ? (
                  <EmptyState
                    icon={MessageSquare}
                    title="No reviews yet"
                    description="Be the first to share your experience — verified buyers can publish a review in under a minute."
                    action={
                      <Button variant="outline" onClick={openReviewForm}>
                        Write the first review
                      </Button>
                    }
                  />
                ) : (
                  <div className="space-y-4">
                    {reviews.map((r) => (
                      <div key={r.id} className="rounded-2xl border border-ink-100 p-4 sm:p-5">
                        <div className="flex items-center gap-3">
                          {r.author?.avatar_url ? (
                            <img
                              src={r.author.avatar_url}
                              alt=""
                              onError={(e) => { e.currentTarget.style.display = 'none' }}
                              className="h-10 w-10 rounded-full object-cover"
                            />
                          ) : (
                            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-primary-100 text-sm font-bold text-primary-700">
                              {initials(r.author?.full_name)}
                            </span>
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-bold text-ink-900">
                              {r.author?.full_name || 'MT Aura shopper'}
                            </p>
                            <div className="flex items-center gap-2">
                              <RatingStars value={r.rating} size="xs" />
                              <span className="text-xs text-ink-400">{timeAgo(r.created_at)}</span>
                            </div>
                          </div>
                          <Badge color="green" dot>Verified purchase</Badge>
                        </div>
                        {r.title && <p className="mt-3 text-sm font-bold text-ink-800">{r.title}</p>}
                        {r.comment && <p className="mt-1 text-sm leading-relaxed text-ink-600">{r.comment}</p>}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {tab === 'shipping' && (
              <div className="grid gap-6 sm:grid-cols-3">
                <div className="rounded-2xl border border-ink-100 p-5">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary-50 text-primary-600">
                    <Truck className="h-5 w-5" />
                  </span>
                  <h4 className="mt-3 text-sm font-bold text-ink-900">Delivery estimates</h4>
                  <p className="mt-1.5 text-sm leading-relaxed text-ink-500">
                    {deliveryMode === 'hidden'
                      ? 'Delivery for this item is arranged personally after you order — our team contacts you on the phone number or WhatsApp you provide at checkout.'
                      : deliveryMode === 'custom'
                        ? `This item carries a flat delivery fee of ${formatPrice(customDeliveryFee)}, charged once per order line at checkout.`
                        : deliveryMode === 'free'
                          ? 'This item ships free — there is no delivery charge for it at checkout.'
                          : `Standard delivery takes 3–7 business days and costs ${formatPrice(defaultShipFee)}${freeThreshold > 0 ? ` — free on every order over ${formatPrice(freeThreshold)}` : ''}.`}
                    {deliveryMode !== 'hidden' && arrivalRange && ` Estimated arrival: ${arrivalRange}.`}
                    {timeNote && ` ${timeNote}.`}
                  </p>
                </div>
                <div className="rounded-2xl border border-ink-100 p-5">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary-50 text-primary-600">
                    <RotateCcw className="h-5 w-5" />
                  </span>
                  <h4 className="mt-3 text-sm font-bold text-ink-900">Returns policy</h4>
                  <p className="mt-1.5 text-sm leading-relaxed text-ink-500">
                    You have 14 days from delivery to return this item. It should be unused and in its original
                    packaging. Start a return from Account → My Orders → Request return — refunds land back on
                    your original payment method within 5 business days of approval.
                  </p>
                </div>
                <div className="rounded-2xl border border-ink-100 p-5">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary-50 text-primary-600">
                    <ShieldCheck className="h-5 w-5" />
                  </span>
                  <h4 className="mt-3 text-sm font-bold text-ink-900">Buyer protection</h4>
                  <p className="mt-1.5 text-sm leading-relaxed text-ink-500">
                    Every MT Aura order is covered. If your item arrives damaged, doesn't match the listing or
                    goes missing in transit, we refund or replace it — no lengthy disputes, no fine print.
                  </p>
                </div>
              </div>
            )}
          </div>
        </Card>

        {/* Related products */}
        {related === null ? (
          <section className="mt-14">
            <h2 className="font-display text-xl font-extrabold text-ink-900 sm:text-2xl">You may also like</h2>
            <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="overflow-hidden rounded-2xl border border-ink-100 bg-white shadow-soft">
                  <div className="skeleton-block aspect-square" />
                  <div className="space-y-2 p-3">
                    <div className="skeleton-block h-3 w-16" />
                    <div className="skeleton-block h-4 w-full" />
                    <div className="skeleton-block h-6 w-24" />
                  </div>
                </div>
              ))}
            </div>
          </section>
        ) : related.length > 0 ? (
          <section className="mt-14">
            <h2 className="font-display text-xl font-extrabold text-ink-900 sm:text-2xl">You may also like</h2>
            <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
              {related.map((p) => (
                <ProductCard key={p.id} product={p} />
              ))}
            </div>
          </section>
        ) : null}
      </div>

      {/* Review modal */}
      <Modal
        open={reviewOpen}
        onClose={() => setReviewOpen(false)}
        title="Write a review"
        description={`Share your honest experience with “${truncate(product.name, 40)}”`}
      >
        <form onSubmit={submitReview} className="space-y-4">
          <Field label="Your rating" required error={reviewErrors.rating}>
            <div className="flex items-center gap-2">
              <RatingStars
                value={review.rating}
                size="lg"
                onChange={(star) => setReview((r) => ({ ...r, rating: star }))}
              />
              <span className="text-sm font-semibold text-ink-600">
                {['', 'Poor', 'Fair', 'Good', 'Very good', 'Excellent'][review.rating] || 'Tap to rate'}
              </span>
            </div>
          </Field>
          <Field label="Title" hint="Optional — a short headline for your review.">
            <Input
              value={review.title}
              onChange={(e) => setReview((r) => ({ ...r, title: e.target.value }))}
              placeholder="e.g. Great value for the price"
              maxLength={80}
            />
          </Field>
          <Field label="Your review" required error={reviewErrors.comment}>
            <Textarea
              value={review.comment}
              onChange={(e) => setReview((r) => ({ ...r, comment: e.target.value }))}
              placeholder="What did you like or dislike? How was the quality, delivery and packaging?"
              rows={4}
            />
          </Field>
          <div className="flex justify-end gap-2 pt-1">
            <Button variant="ghost" onClick={() => setReviewOpen(false)} disabled={submittingReview}>
              Cancel
            </Button>
            <Button type="submit" loading={submittingReview}>
              Publish review
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
