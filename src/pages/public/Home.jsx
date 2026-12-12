import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, ChevronLeft, ChevronRight, ShieldCheck, Sparkles, Zap } from 'lucide-react'
import { LinkButton } from '../../components/ui'
import { ProductCard } from '../../components/market/ProductCard'
import { marketService } from '../../services/marketService'

const FALLBACK_IMG = (seed) => `https://picsum.photos/seed/${encodeURIComponent(seed || 'mt-aura')}/640/640`

/** Image that falls back to a stable picsum seed when the source fails to load. */
function SmartImage({ src, seed, alt = '', className, eager = false }) {
  const [failed, setFailed] = useState(false)
  return (
    <img
      src={!src || failed ? FALLBACK_IMG(seed) : src}
      onError={() => setFailed(true)}
      alt={alt}
      loading={eager ? 'eager' : 'lazy'}
      className={className}
    />
  )
}

function SectionHeader({ title, subtitle, action }) {
  return (
    <div className="mb-5 flex items-end justify-between gap-4">
      <div className="flex items-center gap-3">
        <span className="h-8 w-1.5 shrink-0 rounded-full bg-primary-500" />
        <div>
          <h2 className="font-display text-xl font-extrabold tracking-tight text-ink-900 sm:text-2xl">{title}</h2>
          {subtitle && <p className="mt-0.5 hidden text-sm text-ink-400 sm:block">{subtitle}</p>}
        </div>
      </div>
      {action}
    </div>
  )
}

function ViewAllLink({ to = '/products', label = 'View all' }) {
  return (
    <Link
      to={to}
      className="group flex shrink-0 items-center gap-1 pb-1 text-sm font-bold text-primary-600 transition-colors hover:text-primary-700"
    >
      {label}
      <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
    </Link>
  )
}

/* ── Hero ─────────────────────────────────────────────────────────────────── */

function DefaultHero() {
  return (
    <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-ink-900 via-ink-900 to-primary-700 shadow-card">
      <div className="pointer-events-none absolute -left-20 -top-24 h-80 w-80 rounded-full bg-primary-500/20 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-28 right-1/3 h-72 w-72 rounded-full bg-primary-400/10 blur-3xl" />

      {/* Floating product collage */}
      <div className="pointer-events-none absolute inset-y-0 right-0 hidden w-1/2 lg:block">
        <SmartImage
          seed="mt-aura-hero-1"
          alt="Featured deal"
          eager
          className="absolute right-6 top-10 h-44 w-44 rotate-6 rounded-3xl object-cover shadow-card ring-1 ring-white/20"
        />
        <SmartImage
          seed="mt-aura-hero-2"
          alt="Featured deal"
          eager
          className="absolute right-56 top-36 h-40 w-40 -rotate-6 rounded-3xl object-cover shadow-card ring-1 ring-white/20"
        />
        <SmartImage
          seed="mt-aura-hero-3"
          alt="Featured deal"
          eager
          className="absolute bottom-4 right-16 h-36 w-36 rotate-3 rounded-3xl object-cover shadow-card ring-1 ring-white/20"
        />
      </div>

      <div className="relative z-10 flex max-w-2xl flex-col items-start gap-5 px-7 py-14 sm:px-12 sm:py-20">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3.5 py-1.5 text-xs font-bold uppercase tracking-widest text-primary-300 ring-1 ring-white/15 backdrop-blur">
          <Sparkles className="h-3.5 w-3.5" /> MT Aura event is live
        </span>
        <h1 className="font-display text-3xl font-extrabold leading-tight text-white sm:text-5xl">
          Deals worth obsessing over
        </h1>
        <p className="max-w-md text-sm leading-relaxed text-primary-100 sm:text-lg">
          Thousands of curated products at honest prices — with free shipping on orders over Rs 5,000 and buyer
          protection on every single order.
        </p>
        <div className="mt-1 flex flex-wrap gap-3">
          <Link
            to="/products"
            className="inline-flex items-center gap-2 rounded-xl bg-primary-600 px-6 py-3 text-sm font-bold text-white shadow-pop transition-all hover:bg-primary-700 hover:shadow-lg"
          >
            Start shopping <ArrowRight className="h-4 w-4" />
          </Link>
          <Link
            to="/register"
            className="inline-flex items-center gap-2 rounded-xl border border-white/25 px-6 py-3 text-sm font-bold text-white transition-colors hover:bg-white/10"
          >
            Create free account
          </Link>
        </div>
      </div>
    </div>
  )
}

function HeroCarousel({ banners }) {
  const count = banners.length
  const [index, setIndex] = useState(0)

  // Auto-advance every 5s (timer resets on manual navigation too)
  useEffect(() => {
    if (count <= 1) return
    const timer = setInterval(() => setIndex((i) => (i + 1) % count), 5000)
    return () => clearInterval(timer)
  }, [count, index])

  // Guard against the list shrinking
  useEffect(() => {
    if (index >= count) setIndex(0)
  }, [count, index])

  if (count === 0) return <DefaultHero />

  const banner = banners[Math.min(index, count - 1)]
  const ctaTo = banner.link_url || '/products'
  const isInternal = typeof ctaTo === 'string' && ctaTo.startsWith('/')

  return (
    <div className="relative">
      <div
        key={banner.id}
        className="relative h-[380px] overflow-hidden rounded-3xl bg-gradient-to-r from-ink-900 via-ink-900 to-primary-700 shadow-card animate-fade-in sm:h-[440px] lg:h-[480px]"
      >
        {/* Banner image (right side on desktop) */}
        <div className="absolute inset-y-0 right-0 hidden w-1/2 md:block">
          <SmartImage
            src={banner.image_url}
            seed={`hero-${banner.id}`}
            alt={banner.title || 'MT Aura promotion'}
            eager
            className="h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-ink-900 via-ink-900/50 to-transparent" />
        </div>

        {/* Copy */}
        <div className="relative z-10 flex h-full max-w-2xl flex-col items-start justify-center gap-4 p-7 sm:p-12">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3.5 py-1.5 text-xs font-bold uppercase tracking-widest text-primary-300 ring-1 ring-white/15 backdrop-blur">
            <Sparkles className="h-3.5 w-3.5" /> MT Aura exclusive
          </span>
          <h1 className="font-display text-3xl font-extrabold leading-tight text-white sm:text-4xl lg:text-5xl">
            {banner.title || 'Deals worth obsessing over'}
          </h1>
          {banner.subtitle && (
            <p className="max-w-lg text-sm leading-relaxed text-primary-100 sm:text-base">{banner.subtitle}</p>
          )}
          <div className="mt-2">
            {isInternal ? (
              <Link
                to={ctaTo}
                className="inline-flex items-center gap-2 rounded-xl bg-primary-600 px-6 py-3 text-sm font-bold text-white shadow-pop transition-all hover:bg-primary-700 hover:shadow-lg"
              >
                Shop now <ArrowRight className="h-4 w-4" />
              </Link>
            ) : (
              <a
                href={ctaTo}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 rounded-xl bg-primary-600 px-6 py-3 text-sm font-bold text-white shadow-pop transition-all hover:bg-primary-700 hover:shadow-lg"
              >
                Shop now <ArrowRight className="h-4 w-4" />
              </a>
            )}
          </div>
        </div>
      </div>

      {/* Prev / next arrows */}
      {count > 1 && (
        <>
          <button
            type="button"
            onClick={() => setIndex((i) => (i - 1 + count) % count)}
            aria-label="Previous slide"
            className="absolute left-3 top-1/2 z-20 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-white ring-1 ring-white/20 backdrop-blur transition-all hover:bg-white/25"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => setIndex((i) => (i + 1) % count)}
            aria-label="Next slide"
            className="absolute right-3 top-1/2 z-20 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-white ring-1 ring-white/20 backdrop-blur transition-all hover:bg-white/25"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
          {/* Dot indicators */}
          <div className="absolute bottom-4 left-1/2 z-20 flex -translate-x-1/2 gap-1.5">
            {banners.map((b, i) => (
              <button
                key={b.id}
                type="button"
                onClick={() => setIndex(i)}
                aria-label={`Go to slide ${i + 1}`}
                className={`h-2 rounded-full transition-all ${
                  i === index ? 'w-6 bg-white' : 'w-2 bg-white/40 hover:bg-white/70'
                }`}
              />
            ))}
          </div>
        </>
      )}
    </div>
  )
}

/* ── Skeleton helpers ─────────────────────────────────────────────────────── */

function CategorySkeleton({ count = 8 }) {
  return (
    <div className="flex gap-4 overflow-hidden">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="w-24 shrink-0">
          <div className="skeleton-block h-20 w-20 rounded-full sm:h-24 sm:w-24" />
          <div className="skeleton-block mx-auto mt-2.5 h-3 w-16 rounded" />
        </div>
      ))}
    </div>
  )
}

function DealSkeleton({ count = 8 }) {
  return (
    <div className="flex gap-4 overflow-hidden">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="w-56 shrink-0 overflow-hidden rounded-2xl">
          <div className="skeleton-block aspect-square" />
          <div className="space-y-2 p-3">
            <div className="skeleton-block h-3 w-16" />
            <div className="skeleton-block h-4 w-full" />
            <div className="skeleton-block h-6 w-24" />
          </div>
        </div>
      ))}
    </div>
  )
}

function ProductGridSkeleton({ count = 12 }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 xl:grid-cols-6">
      {Array.from({ length: count }).map((_, i) => (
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
  )
}

/* ── Page ─────────────────────────────────────────────────────────────────── */

export default function Home() {
  const [heroBanners, setHeroBanners] = useState(null) // null = loading
  const [categories, setCategories] = useState(null)
  const [deals, setDeals] = useState(null)
  const [featured, setFeatured] = useState(null)
  const [promoBanner, setPromoBanner] = useState(null)
  const [newArrivals, setNewArrivals] = useState(null)
  const [topRated, setTopRated] = useState(null)

  useEffect(() => {
    marketService.getBanners('hero').then(({ data }) => setHeroBanners(data || []))
    marketService.listCategories().then(({ data }) => setCategories(data || []))
    marketService.getDeals(8).then(({ items }) => setDeals(items || []))
    marketService.getFeaturedProducts(12).then(({ items }) => setFeatured(items || []))
    marketService.getBanners('category').then(({ data }) => setPromoBanner((data || [])[0] || null))
    marketService.getNewArrivals(10).then(({ items }) => setNewArrivals(items || []))
    marketService.listProducts({ perPage: 6, sort: 'rating' }).then(({ items }) => setTopRated(items || []))
  }, [])

  return (
    <div className="pb-12">
      {/* a. Hero */}
      <section className="container-app pt-6">
        {heroBanners === null ? (
          <div className="skeleton-block h-[380px] rounded-3xl sm:h-[440px] lg:h-[480px]" />
        ) : (
          <HeroCarousel banners={heroBanners} />
        )}
      </section>

      {/* b. Category circles */}
      {categories === null ? (
        <section className="container-app pt-10">
          <SectionHeader title="Shop by category" subtitle="Find exactly what you need, faster" />
          <CategorySkeleton />
        </section>
      ) : categories.length > 0 ? (
        <section className="container-app pt-10">
          <SectionHeader
            title="Shop by category"
            subtitle="Find exactly what you need, faster"
            action={<ViewAllLink to="/products" />}
          />
          <div className="flex gap-4 overflow-x-auto pb-2 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
            {categories.map((cat, i) => (
              <Link
                key={cat.id}
                to={`/category/${cat.slug}`}
                className="group flex w-24 shrink-0 flex-col items-center gap-2.5 animate-slide-up"
                style={{ animationDelay: `${Math.min(i * 50, 400)}ms` }}
              >
                <span className="block h-20 w-20 overflow-hidden rounded-full shadow-soft ring-1 ring-ink-200 transition-all duration-300 group-hover:ring-2 group-hover:ring-primary-500 sm:h-24 sm:w-24">
                  <SmartImage
                    src={cat.image_url}
                    seed={cat.slug}
                    alt={cat.name}
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-110"
                  />
                </span>
                <span className="line-clamp-1 text-center text-xs font-semibold text-ink-700 transition-colors group-hover:text-primary-700">
                  {cat.name}
                </span>
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      {/* c. Flash deals strip */}
      {deals === null ? (
        <section className="container-app pt-10">
          <div className="rounded-3xl bg-ink-900 p-6 sm:p-8">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <div className="skeleton-block h-7 w-44 rounded-lg" />
              <div className="skeleton-block h-9 w-32 rounded-xl" />
            </div>
            <DealSkeleton />
          </div>
        </section>
      ) : deals.length > 0 ? (
        <section className="container-app pt-10">
          <div className="rounded-3xl bg-ink-900 p-6 sm:p-8">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="flex items-center gap-2 font-display text-xl font-extrabold text-white sm:text-2xl">
                  <Zap className="h-5 w-5 fill-amber-400 text-amber-400" /> Flash Deals
                </h2>
                <span className="flex items-center gap-1.5 rounded-full bg-red-500/15 px-3 py-1 text-xs font-bold text-red-300 ring-1 ring-red-400/30">
                  <span className="h-1.5 w-1.5 animate-pulse-soft rounded-full bg-red-400" /> Ends tonight
                </span>
                <span className="hidden text-xs text-ink-400 sm:block">Deals refresh daily at midnight</span>
              </div>
              <LinkButton
                to="/products?sort=popular"
                size="sm"
                className="!bg-amber-400 !text-ink-950 shadow-none hover:!bg-amber-300"
              >
                See all deals
              </LinkButton>
            </div>
            <div className="flex snap-x gap-4 overflow-x-auto pb-1 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
              {deals.map((p, i) => (
                <div
                  key={p.id}
                  className="w-56 shrink-0 snap-start animate-slide-up"
                  style={{ animationDelay: `${Math.min(i * 60, 420)}ms` }}
                >
                  <ProductCard product={p} className="w-full" />
                </div>
              ))}
            </div>
          </div>
        </section>
      ) : null}

      {/* d. Featured products */}
      {featured === null ? (
        <section className="container-app pt-12">
          <SectionHeader title="Featured products" subtitle="Hand-picked by our team, loved by shoppers" />
          <ProductGridSkeleton count={12} />
        </section>
      ) : featured.length > 0 ? (
        <section className="container-app pt-12">
          <SectionHeader
            title="Featured products"
            subtitle="Hand-picked by our team, loved by shoppers"
            action={<ViewAllLink to="/products?sort=popular" label="See more" />}
          />
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 xl:grid-cols-6">
            {featured.map((p, i) => (
              <div
                key={p.id}
                className="animate-slide-up"
                style={{ animationDelay: `${Math.min(i * 45, 400)}ms` }}
              >
                <ProductCard product={p} className="h-full" />
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {/* e. Promo banner band */}
      {promoBanner !== null && (
        <section className="container-app pt-12">
          {promoBanner ? (
            <Link
              to={promoBanner.link_url && promoBanner.link_url.startsWith('/') ? promoBanner.link_url : '/products'}
              className="group relative block overflow-hidden rounded-3xl bg-gradient-to-r from-primary-600 via-primary-700 to-primary-800 shadow-card transition-all hover:shadow-card"
            >
              <div className="pointer-events-none absolute -right-16 -top-16 h-64 w-64 rounded-full bg-white/10 blur-2xl" />
              <div className="relative flex items-center justify-between gap-6 p-8 sm:p-10">
                <div className="text-white">
                  <p className="text-xs font-bold uppercase tracking-widest text-primary-200">
                    {promoBanner.subtitle || 'Limited time'}
                  </p>
                  <h3 className="mt-2 max-w-xl font-display text-2xl font-extrabold leading-snug sm:text-3xl">
                    {promoBanner.title}
                  </h3>
                  <span className="mt-4 inline-flex items-center gap-1.5 text-sm font-bold underline-offset-4 group-hover:underline">
                    Shop now <ArrowRight className="h-4 w-4" />
                  </span>
                </div>
                <SmartImage
                  src={promoBanner.image_url}
                  seed={`promo-${promoBanner.id}`}
                  alt={promoBanner.title || 'Promotion'}
                  className="hidden h-40 w-64 shrink-0 rounded-2xl object-cover shadow-card ring-1 ring-white/25 md:block"
                />
              </div>
            </Link>
          ) : (
            <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-ink-900 to-ink-800 p-8 text-white shadow-card sm:p-10">
              <ShieldCheck className="pointer-events-none absolute -right-8 -top-8 h-52 w-52 text-white/5" />
              <div className="relative max-w-2xl">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-bold uppercase tracking-widest text-emerald-300 ring-1 ring-emerald-400/30">
                  <ShieldCheck className="h-3.5 w-3.5" /> MT Aura promise
                </span>
                <h3 className="mt-3 font-display text-2xl font-extrabold sm:text-3xl">
                  Buyer protection on every order, no exceptions.
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-ink-300">
                  Damaged delivery? Item not as described? We refund or replace it — fast, human and hassle-free.
                  Combined with free shipping over Rs 5,000 and 14-day returns, shopping here is simply risk-free.
                </p>
                <Link
                  to="/faq"
                  className="mt-5 inline-flex items-center gap-1.5 text-sm font-bold text-primary-400 underline-offset-4 hover:underline"
                >
                  Learn how it works <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            </div>
          )}
        </section>
      )}

      {/* f. New arrivals */}
      {newArrivals === null ? (
        <section className="container-app pt-12">
          <SectionHeader title="New arrivals" subtitle="Fresh finds, added daily" />
          <ProductGridSkeleton count={10} />
        </section>
      ) : newArrivals.length > 0 ? (
        <section className="container-app pt-12">
          <SectionHeader
            title="New arrivals"
            subtitle="Fresh finds, added daily"
            action={<ViewAllLink to="/products?sort=newest" label="See more" />}
          />
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-5">
            {newArrivals.map((p, i) => (
              <div
                key={p.id}
                className="animate-slide-up"
                style={{ animationDelay: `${Math.min(i * 45, 400)}ms` }}
              >
                <ProductCard product={p} className="h-full" />
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {/* g. Top rated */}
      {topRated === null ? (
        <section className="container-app pt-12">
          <SectionHeader title="Top rated" subtitle="The products our shoppers keep coming back for" />
          <ProductGridSkeleton count={6} />
        </section>
      ) : topRated.length > 0 ? (
        <section className="container-app pt-12">
          <SectionHeader
            title="Top rated"
            subtitle="The products our shoppers keep coming back for"
            action={<ViewAllLink to="/products?sort=rating" label="See more" />}
          />
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-6">
            {topRated.map((p, i) => (
              <div
                key={p.id}
                className="animate-slide-up"
                style={{ animationDelay: `${Math.min(i * 45, 400)}ms` }}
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
