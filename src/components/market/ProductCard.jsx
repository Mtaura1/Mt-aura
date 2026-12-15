import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Heart, ShoppingCart, ImageOff } from 'lucide-react'
import { RatingStars } from '../shared/RatingStars'
import { PriceTag } from '../shared/PriceTag'
import { Badge } from '../ui'
import { useCart } from '../../context/CartContext'
import { useWishlist } from '../../context/WishlistContext'
import { useToast } from '../../context/ToastContext'
import { discountPercent, formatCompact, cn } from '../../utils/format'

const FALLBACK_IMG = (seed) => `https://picsum.photos/seed/${encodeURIComponent(seed || 'mt-aura')}/640/640`

/**
 * Marketplace product card used everywhere on the storefront.
 *
 * Video preview: when the product has a video, simply moving the cursor
 * over the card (or touching it on mobile) starts a silent, looping
 * preview with NO buttons and NO controls — it plays over the photo and
 * stops by itself when the cursor leaves or the card scrolls offscreen.
 */
export function ProductCard({ product, className }) {
  const { addToCart } = useCart()
  const { isInWishlist, toggleWishlist } = useWishlist()
  const toast = useToast()
  const [imgError, setImgError] = useState(false)
  const [adding, setAdding] = useState(false)
  const [videoPlaying, setVideoPlaying] = useState(false)
  const rootRef = useRef(null)
  const videoRef = useRef(null)

  const images = Array.isArray(product?.images) ? product.images : []
  // A curated Featured Products entry may carry a custom picture — it wins
  // over the product's own first image on the storefront strip.
  const primary = !imgError && (product?.featured_image || images[0])
  const image = primary ? primary : FALLBACK_IMG(product?.name)
  const discount = discountPercent(product?.price, product?.compare_price)
  const wished = product ? isInWishlist(product.id) : false
  const sold = product?.sold_count || 0
  const videoUrl = String(product?.video_url || '').trim()

  const playVideo = () => {
    const v = videoRef.current
    if (v) v.play().catch(() => {})
  }
  const stopVideo = () => {
    const v = videoRef.current
    if (!v || v.paused) return
    v.pause()
    try {
      v.currentTime = 0
    } catch {
      /* resetting the preview is best-effort */
    }
  }

  // Pause + reset the preview whenever the card scrolls out of view, so
  // offscreen cards never keep playing (or downloading) in the background.
  useEffect(() => {
    if (!videoUrl || typeof IntersectionObserver === 'undefined') return
    const el = rootRef.current
    if (!el) return
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) stopVideo()
      },
      { threshold: 0.25 }
    )
    io.observe(el)
    return () => io.disconnect()
  }, [videoUrl])

  const handleAdd = async (e) => {
    e.preventDefault()
    e.stopPropagation()
    setAdding(true)
    const result = await addToCart(product, 1)
    setAdding(false)
    if (result.ok) toast.success(`"${product.name.slice(0, 32)}${product.name.length > 32 ? '…' : ''}" added to cart`)
    else if (result.error?.includes('sign in')) toast.warning(result.error, 'Sign in required')
    else toast.error(result.error || 'Could not add to cart')
  }

  const handleWishlist = async (e) => {
    e.preventDefault()
    e.stopPropagation()
    const result = await toggleWishlist(product.id)
    if (result.ok) toast.success(result.added ? 'Saved to wishlist' : 'Removed from wishlist')
    else if (result.error?.includes('sign in')) toast.warning(result.error, 'Sign in required')
    else toast.error(result.error)
  }

  return (
    <Link
      ref={rootRef}
      to={`/product/${product.slug}`}
      onMouseEnter={videoUrl ? playVideo : undefined}
      onMouseLeave={videoUrl ? stopVideo : undefined}
      onTouchStart={videoUrl ? playVideo : undefined}
      className={cn(
        'group relative flex flex-col overflow-hidden rounded-2xl border border-ink-100 bg-white shadow-soft transition-all duration-300 hover:-translate-y-1 hover:shadow-card',
        className
      )}
    >
      {/* Image */}
      <div className="relative aspect-square overflow-hidden bg-ink-100">
        <img
          src={image}
          alt={product.name}
          loading="lazy"
          onError={() => setImgError(true)}
          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
        />
        {/* Silent looping video preview — starts on hover/touch, fades over the photo,
            completely buttonless (no controls, no download, no picture-in-picture). */}
        {videoUrl && (
          <video
            ref={videoRef}
            src={videoUrl}
            muted
            loop
            playsInline
            preload="none"
            controlsList="nodownload noplaybackrate noremoteplayback"
            disablePictureInPicture
            onPlay={() => setVideoPlaying(true)}
            onPause={() => setVideoPlaying(false)}
            onContextMenu={(e) => e.preventDefault()}
            className={cn(
              'absolute inset-0 h-full w-full object-cover transition-opacity duration-300',
              videoPlaying ? 'opacity-100' : 'opacity-0'
            )}
          />
        )}
        {imgError && (
          <ImageOff className="absolute right-2 top-2 h-4 w-4 text-ink-300" />
        )}
        {/* Badges */}
        <div className="absolute left-2 top-2 flex flex-col gap-1">
          {discount > 0 && (
            <span className="rounded-md bg-red-500 px-1.5 py-0.5 text-[11px] font-bold text-white shadow">-{discount}%</span>
          )}
          {sold > 200 && (
            <span className="rounded-md bg-ink-900/80 px-1.5 py-0.5 text-[11px] font-bold text-white backdrop-blur">
              Best seller
            </span>
          )}
        </div>
        {/* Wishlist */}
        <button
          onClick={handleWishlist}
          aria-label="Toggle wishlist"
          className={cn(
            'absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-full shadow-sm backdrop-blur transition-all active:scale-90',
            wished ? 'bg-red-500 text-white' : 'bg-white/90 text-ink-500 hover:text-red-500'
          )}
        >
          <Heart className={cn('h-4 w-4', wished && 'fill-current')} />
        </button>
        {/* Quick add */}
        <button
          onClick={handleAdd}
          disabled={adding || product?.stock <= 0}
          className="absolute inset-x-2 bottom-2 flex translate-y-2 items-center justify-center gap-1.5 rounded-xl bg-primary-600 py-2 text-xs font-bold text-white opacity-0 shadow-pop transition-all duration-300 hover:bg-primary-700 disabled:bg-ink-400 group-hover:translate-y-0 group-hover:opacity-100"
        >
          <ShoppingCart className="h-3.5 w-3.5" />
          {product?.stock <= 0 ? 'Out of stock' : adding ? 'Adding…' : 'Add to cart'}
        </button>
        {product?.stock > 0 && product?.stock <= 10 && (
          <span className="absolute bottom-2 left-2 rounded-md bg-amber-500/95 px-1.5 py-0.5 text-[11px] font-bold text-white shadow transition-opacity group-hover:opacity-0">
            Only {product.stock} left
          </span>
        )}
      </div>

      {/* Body */}
      <div className="flex flex-1 flex-col gap-1.5 p-3">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-primary-600">
          {product?.category?.name || 'Marketplace'}
        </p>
        <h3 className="line-clamp-2 min-h-[2.4em] text-sm font-semibold leading-tight text-ink-800 transition-colors group-hover:text-primary-700">
          {product?.name}
        </h3>
        <RatingStars value={product?.rating || 0} count={product?.review_count} size="xs" />
        <div className="mt-auto flex items-end justify-between gap-2 pt-1">
          <PriceTag price={product?.price} comparePrice={product?.compare_price} size="md" />
          <span className="shrink-0 text-[11px] text-ink-400">{formatCompact(sold)} sold</span>
        </div>
      </div>
    </Link>
  )
}

/** Loading placeholder grid for product cards */
export function ProductCardSkeleton({ count = 8 }) {
  return (
    <>
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="overflow-hidden rounded-2xl border border-ink-100 bg-white shadow-soft">
          <div className="skeleton-block aspect-square" />
          <div className="space-y-2 p-3">
            <div className="skeleton-block h-3 w-16" />
            <div className="skeleton-block h-4 w-full" />
            <div className="skeleton-block h-3 w-2/3" />
            <div className="skeleton-block h-6 w-24" />
          </div>
        </div>
      ))}
    </>
  )
}

/** Horizontal compact card used in wishlists and dashboards */
export function ProductRowCard({ product, actions, className }) {
  const images = Array.isArray(product?.images) ? product.images : []
  return (
    <div className={cn('flex items-center gap-3 rounded-xl border border-ink-100 bg-white p-3', className)}>
      <Link to={`/product/${product.slug}`} className="h-16 w-16 shrink-0 overflow-hidden rounded-lg bg-ink-100">
        <img
          src={images[0] || FALLBACK_IMG(product?.name)}
          alt={product.name}
          loading="lazy"
          className="h-full w-full object-cover"
        />
      </Link>
      <div className="min-w-0 flex-1">
        <Link to={`/product/${product.slug}`} className="line-clamp-1 text-sm font-semibold text-ink-800 hover:text-primary-700">
          {product?.name}
        </Link>
        <RatingStars value={product?.rating || 0} count={product?.review_count} size="xs" className="mt-0.5" />
        <div className="mt-1 flex items-center gap-2">
          <PriceTag price={product?.price} comparePrice={product?.compare_price} size="sm" />
          {product?.stock <= 0 && <Badge color="red">Out of stock</Badge>}
        </div>
      </div>
      {actions && <div className="flex shrink-0 items-center gap-1.5">{actions}</div>}
    </div>
  )
}
