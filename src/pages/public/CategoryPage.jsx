import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ChevronRight, PackageOpen } from 'lucide-react'
import { EmptyState, LinkButton, Skeleton } from '../../components/ui'
import { ProductBrowser } from '../../components/market/ProductBrowser'
import { marketService } from '../../services/marketService'
import { freeShippingLabel, useSiteSettings } from '../../hooks/useSiteSettings'

const FALLBACK_IMG = (seed) => `https://picsum.photos/seed/${encodeURIComponent(seed || 'mt-aura')}/640/640`

/** Category hero image with automatic picsum fallback. */
function CategoryImage({ category }) {
  const [failed, setFailed] = useState(false)
  return (
    <img
      src={!category.image_url || failed ? FALLBACK_IMG(category.slug) : category.image_url}
      onError={() => setFailed(true)}
      alt={category.name}
      className="h-24 w-24 shrink-0 rounded-2xl object-cover shadow-card ring-1 ring-white/30 sm:h-32 sm:w-32"
    />
  )
}

export default function CategoryPage() {
  const freeShipRs = freeShippingLabel(useSiteSettings())
  const { slug } = useParams()
  const [category, setCategory] = useState(null) // null = loading
  const [missing, setMissing] = useState(false)

  useEffect(() => {
    let cancelled = false
    setCategory(null)
    setMissing(false)
    marketService.getCategory(slug).then(({ data, error }) => {
      if (cancelled) return
      if (error || !data) {
        setMissing(true)
        return
      }
      setCategory(data)
    })
    return () => {
      cancelled = true
    }
  }, [slug])

  // Category not found
  if (missing) {
    return (
      <div className="container-app py-16">
        <div className="rounded-3xl border border-ink-100 bg-white shadow-soft">
          <EmptyState
            icon={PackageOpen}
            title="Category not found"
            description={`We couldn't find a category called "${slug}". It may have been renamed or removed — browse the full catalogue instead.`}
            action={
              <LinkButton to="/products" variant="primary">
                Browse all products
              </LinkButton>
            }
          />
        </div>
      </div>
    )
  }

  return (
    <>
      {/* Hero band */}
      <section className="border-b border-ink-100 bg-white">
        <div className="container-app py-10">
          {category === null ? (
            <div>
              <div className="skeleton-block h-4 w-40 rounded" />
              <div className="mt-4 flex items-center gap-6">
                <Skeleton className="h-32 w-32 rounded-2xl" />
                <div className="flex-1 space-y-3">
                  <Skeleton className="h-8 w-64 rounded-lg" />
                  <Skeleton className="h-4 w-full max-w-xl rounded" />
                  <Skeleton className="h-4 w-2/3 rounded" />
                </div>
              </div>
            </div>
          ) : (
            <>
              <nav className="flex items-center gap-1.5 text-xs font-medium text-ink-400" aria-label="Breadcrumb">
                <Link to="/" className="transition-colors hover:text-primary-600">
                  Home
                </Link>
                <ChevronRight className="h-3 w-3" />
                <Link to="/products" className="transition-colors hover:text-primary-600">
                  Shop
                </Link>
                <ChevronRight className="h-3 w-3" />
                <span className="text-ink-600">{category.name}</span>
              </nav>

              <div className="mt-4 flex flex-col gap-6 rounded-3xl bg-gradient-to-r from-primary-50 via-primary-50 to-white p-6 ring-1 ring-primary-100 sm:flex-row sm:items-center sm:p-8">
                <CategoryImage category={category} />
                <div className="min-w-0">
                  <h1 className="font-display text-3xl font-extrabold tracking-tight text-ink-900 sm:text-4xl">
                    {category.name}
                  </h1>
                  {category.description ? (
                    <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-500 sm:text-base">
                      {category.description}
                    </p>
                  ) : (
                    <p className="mt-2 max-w-2xl text-sm text-ink-500 sm:text-base">
                      Explore hand-picked {category.name.toLowerCase()} — quality-checked, honestly priced and
                      covered by MT Aura buyer protection.
                    </p>
                  )}
                  <p className="mt-3 text-xs font-semibold text-primary-700">
                    Free shipping over {freeShipRs} · 14-day returns · Buyer protection included
                  </p>
                </div>
              </div>
            </>
          )}
        </div>
      </section>

      {/* Shared browsing engine — mode="category" picks up the slug from the URL */}
      <ProductBrowser mode="category" />
    </>
  )
}
