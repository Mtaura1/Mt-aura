import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Clock, Flame, Percent, Timer, Zap } from 'lucide-react'
import { EmptyState, Skeleton } from '../../components/ui'
import { RatingStars } from '../../components/shared/RatingStars'
import { PriceTag } from '../../components/shared/PriceTag'
import { ProductCard } from '../../components/market/ProductCard'
import { marketService } from '../../services/marketService'
import { cn } from '../../utils/format'

const FALLBACK_IMG = (seed) => `https://picsum.photos/seed/${encodeURIComponent(seed || 'mt-aura-flash')}/640/640`

/**
 * FLASH SALE — a dedicated, admin-curated sale stage.
 *
 * Every entry is a promo video the admin uploaded and linked to one product.
 * The video autoplays muted, loops forever and has NO buttons or controls —
 * it just plays while it is on screen. Clicking the card opens the linked
 * product, whose live details (price, discount, rating, stock) are reflected
 * right on the card, exactly like the product detail page shows.
 */

/** Ticking countdown to a future ISO timestamp; null when there is none. */
function useCountdown(targetIso) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!targetIso) return undefined
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [targetIso])
  return useMemo(() => {
    if (!targetIso) return null
    const ms = new Date(targetIso).getTime() - now
    if (Number.isNaN(ms) || ms <= 0) return null
    const total = Math.floor(ms / 1000)
    return {
      d: Math.floor(total / 86400),
      h: Math.floor((total % 86400) / 3600),
      m: Math.floor((total % 3600) / 60),
      s: total % 60,
    }
  }, [targetIso, now])
}

function CountdownBox({ value, label }) {
  return (
    <span className="flex flex-col items-center gap-1">
      <span className="flex h-10 w-11 items-center justify-center rounded-lg bg-white/10 font-mono text-lg font-bold tabular-nums text-white ring-1 ring-white/15">
        {String(value).padStart(2, '0')}
      </span>
      <span className="text-[10px] font-bold uppercase tracking-widest text-white/50">{label}</span>
    </span>
  )
}

/**
 * Buttonless promo video — autoplays muted and loops while visible on
 * screen, pauses itself when scrolled away. No play button, no controls,
 * no download — just the moving product.
 */
function SaleVideo({ src, poster, label, discount = 0 }) {
  const videoRef = useRef(null)
  const wrapRef = useRef(null)

  useEffect(() => {
    const el = wrapRef.current
    if (!el) return undefined
    if (typeof IntersectionObserver === 'undefined') {
      videoRef.current?.play().catch(() => {})
      return undefined
    }
    const io = new IntersectionObserver(
      ([entry]) => {
        const v = videoRef.current
        if (!v) return
        if (entry.isIntersecting) v.play().catch(() => {})
        else {
          v.pause()
          try {
            v.currentTime = 0
          } catch {
            /* reset is best-effort */
          }
        }
      },
      { threshold: 0.25 }
    )
    io.observe(el)
    return () => io.disconnect()
  }, [src])

  return (
    <div ref={wrapRef} className="relative aspect-[4/3] w-full overflow-hidden bg-black sm:aspect-video">
      <video
        ref={videoRef}
        src={src}
        poster={poster || undefined}
        muted
        loop
        playsInline
        preload="metadata"
        controlsList="nodownload noplaybackrate noremoteplayback"
        disablePictureInPicture
        onContextMenu={(e) => e.preventDefault()}
        className="h-full w-full object-cover"
      />
      {/* soft bottom vignette + live badge — pure decoration, nothing to press */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/45 to-transparent" />
      {label && (
        <span className="pointer-events-none absolute left-3 top-3 flex items-center gap-1.5 rounded-full bg-red-500 px-2.5 py-1 text-[10px] font-bold uppercase tracking-widest text-white shadow-lg">
          <Flame className="h-3 w-3" /> {label}
        </span>
      )}
      {discount > 0 && (
        <span className="pointer-events-none absolute right-3 top-3 rounded-full bg-amber-400 px-2.5 py-1 text-[11px] font-extrabold tracking-tight text-ink-950 shadow-lg">
          -{discount}%
        </span>
      )}
    </div>
  )
}

function SaleCard({ sale }) {
  const product = sale.product
  const images = Array.isArray(product?.images) ? product.images : []
  const poster = images[0] || null
  const outOfStock = product ? product.stock <= 0 : false
  const off =
    product && product.compare_price > 0 && product.compare_price > product.price
      ? Math.round(((product.compare_price - product.price) / product.compare_price) * 100)
      : 0

  const body = (
    <>
      <SaleVideo src={sale.video_url} poster={poster} label="Flash deal" discount={off} />
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div>
          <h3 className="font-display text-base font-extrabold leading-snug text-ink-900">{sale.title}</h3>
          {sale.subtitle && <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-ink-500">{sale.subtitle}</p>}
        </div>

        {product ? (
          <div className="mt-auto rounded-xl border border-ink-100 bg-ink-50/70 p-3">
            <div className="flex items-center gap-3">
              <img
                src={poster || FALLBACK_IMG(product.name)}
                alt={product.name}
                loading="lazy"
                className="h-12 w-12 shrink-0 rounded-lg object-cover"
              />
              <div className="min-w-0 flex-1">
                <p className="line-clamp-1 text-sm font-bold text-ink-800">{product.name}</p>
                <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <PriceTag price={product.price} comparePrice={product.compare_price} size="sm" />
                  {outOfStock ? (
                    <span className="text-[11px] font-bold text-red-500">Out of stock</span>
                  ) : (
                    product.stock > 0 && product.stock <= 10 && (
                      <span className="text-[11px] font-bold text-amber-600">Only {product.stock} left</span>
                    )
                  )}
                </div>
              </div>
            </div>
            <div className="mt-2 flex items-center justify-between gap-2">
              <RatingStars value={product.rating || 0} count={product.review_count} size="xs" />
              <span
                className={cn(
                  'flex items-center gap-1 text-[11px] font-bold',
                  outOfStock ? 'text-ink-400' : 'text-primary-600'
                )}
              >
                {outOfStock ? 'View product' : 'Shop this deal'} <ArrowRight className="h-3 w-3" />
              </span>
            </div>
          </div>
        ) : (
          <p className="mt-auto text-[11px] font-semibold uppercase tracking-wide text-ink-400">
            Limited-time offer — contact us to order
          </p>
        )}
      </div>
    </>
  )

  if (!product) {
    return <div className="flex flex-col overflow-hidden rounded-2xl border border-ink-100 bg-white shadow-soft">{body}</div>
  }
  return (
    <Link
      to={`/product/${product.slug}`}
      className="group flex flex-col overflow-hidden rounded-2xl border border-ink-100 bg-white shadow-soft transition-all duration-300 hover:-translate-y-1 hover:shadow-card"
    >
      {body}
    </Link>
  )
}

function SaleCardSkeleton() {
  return (
    <div className="overflow-hidden rounded-2xl border border-ink-100 bg-white shadow-soft">
      <Skeleton className="aspect-video w-full rounded-none" />
      <div className="space-y-3 p-4">
        <Skeleton className="h-5 w-2/3 rounded" />
        <Skeleton className="h-3 w-full rounded" />
        <Skeleton className="h-16 w-full rounded-xl" />
      </div>
    </div>
  )
}

export default function FlashSale() {
  const [sales, setSales] = useState(null)
  const [deals, setDeals] = useState(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let alive = true
    // Curated video entries and every discounted product on the store load in
    // parallel so the page paints as fast as possible.
    marketService.getFlashSales().then(({ items }) => {
      if (!alive) return
      setSales(items)
      setFailed(false)
    })
    marketService.getAllDeals(60).then(({ items }) => {
      if (!alive) return
      setDeals(items || [])
    })
    return () => {
      alive = false
    }
  }, [])

  // Soonest future "ends at" across the visible entries drives the countdown.
  const endsAt = useMemo(() => {
    const times = (sales || [])
      .map((s) => (s.ends_at ? new Date(s.ends_at).getTime() : null))
      .filter((t) => t && t > Date.now())
    return times.length ? Math.min(...times) : null
  }, [sales])
  const left = useCountdown(endsAt ? new Date(endsAt).toISOString() : null)

  return (
    <div className="pb-14">
      {/* Hero — dark stage matching the storefront's deal identity */}
      <section className="bg-ink-900">
        <div className="container-app py-10 sm:py-14">
          <div className="flex flex-col items-start gap-5">
            <span className="flex items-center gap-2 rounded-full bg-red-500/15 px-3.5 py-1.5 text-xs font-bold text-red-300 ring-1 ring-red-400/30">
              <span className="h-1.5 w-1.5 animate-pulse-soft rounded-full bg-red-400" />
              Live now — deals end without warning
            </span>
            <h1 className="flex items-center gap-3 font-display text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-amber-400/15 ring-1 ring-amber-300/30">
                <Zap className="h-6 w-6 fill-amber-400 text-amber-400" />
              </span>
              Flash Sale
            </h1>
            <p className="max-w-xl text-sm leading-relaxed text-ink-300">
              Hand-picked video drops plus every discounted product on the store, collected in one place — watch
              the video, tap the deal, and the product opens with every detail. When it's gone, it's gone.
            </p>
            {left && (
              <div className="flex items-center gap-3 rounded-2xl bg-white/5 p-3 pr-4 ring-1 ring-white/10">
                <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest text-red-300">
                  <Timer className="h-4 w-4" /> Ends in
                </span>
                <div className="flex items-start gap-2">
                  {left.d > 0 && <CountdownBox value={left.d} label="Days" />}
                  <CountdownBox value={left.h} label="Hours" />
                  <CountdownBox value={left.m} label="Mins" />
                  <CountdownBox value={left.s} label="Secs" />
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Entries */}
      <section className="container-app pt-10">
        {sales === null ? (
          failed ? (
            <EmptyState
              icon={Clock}
              title="Could not load the flash sale"
              description="Please refresh the page in a moment."
            />
          ) : (
            <div className="grid gap-5 sm:grid-cols-2">
              {Array.from({ length: 2 }).map((_, i) => (
                <SaleCardSkeleton key={i} />
              ))}
            </div>
          )
        ) : sales.length === 0 ? (
          <EmptyState
            icon={Zap}
            title="No flash sale is live right now"
            description="Our team is preparing the next drop — check back soon or browse the shop for daily deals."
            action={
              <Link
                to="/products"
                className="inline-flex items-center gap-1.5 rounded-xl bg-primary-600 px-4 py-2.5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-primary-700"
              >
                Browse all products <ArrowRight className="h-4 w-4" />
              </Link>
            }
          />
        ) : (
          <div className="grid gap-5 sm:grid-cols-2">
            {sales.map((sale, i) => (
              <div
                key={sale.id}
                className="animate-slide-up"
                style={{ animationDelay: `${Math.min(i * 70, 420)}ms` }}
              >
                <SaleCard sale={sale} />
              </div>
            ))}
          </div>
        )}
      </section>

      {/* All deals — every discounted product on the store, collected here so
          shoppers never have to hunt inside individual product pages. */}
      {deals === null || deals.length > 0 ? (
        <section className="container-app pb-2 pt-12">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-red-50 ring-1 ring-red-100">
                <Percent className="h-5 w-5 text-red-500" />
              </span>
              <div>
                <h2 className="font-display text-xl font-extrabold tracking-tight text-ink-900">All deals</h2>
                <p className="text-xs text-ink-400">Every discounted product in one place — biggest savings first</p>
              </div>
            </div>
            {Array.isArray(deals) && deals.length > 0 && (
              <span className="flex items-center gap-1.5 rounded-full bg-ink-900 px-3 py-1.5 text-xs font-bold text-white shadow-sm">
                <Zap className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                {deals.length} live {deals.length === 1 ? 'deal' : 'deals'}
              </span>
            )}
          </div>

          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
            {deals === null
              ? Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-80 rounded-2xl" />)
              : deals.map((p, i) => (
                  <div
                    key={p.id}
                    className="animate-slide-up"
                    style={{ animationDelay: `${Math.min(i * 40, 360)}ms` }}
                  >
                    <ProductCard product={p} className="h-full" />
                  </div>
                ))}
          </div>
        </section>
      ) : null}
    </div>
  )
}
