import { useCallback, useEffect, useMemo, useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { SlidersHorizontal, X, PackageSearch, Star } from 'lucide-react'
import { marketService } from '../../services/marketService'
import { ProductCard, ProductCardSkeleton } from './ProductCard'
import { Pagination, Select, EmptyState, Button, Badge } from '../ui'
import { PRODUCTS_PER_PAGE, PRODUCT_SORT_OPTIONS } from '../../constants'
import { formatPrice, cn } from '../../utils/format'

/**
 * Shared product browsing engine with filters, sorting and pagination.
 * Used by the Products, Category and Search pages.
 * Syncs filter state with URL search params so views are linkable.
 */
export function ProductBrowser({ mode = 'all' }) {
  const { slug } = useParams()
  const [searchParams, setSearchParams] = useSearchParams()

  const q = searchParams.get('q') || ''
  const categoryParam = searchParams.get('category') || (mode === 'category' ? slug : '')
  const minPrice = searchParams.get('min') || ''
  const maxPrice = searchParams.get('max') || ''
  const minRating = searchParams.get('rating') || ''
  const inStock = searchParams.get('stock') === '1'
  const sort = searchParams.get('sort') || 'newest'
  const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10))

  const [categories, setCategories] = useState([])
  const [products, setProducts] = useState([])
  const [total, setTotal] = useState(0)
  const [pages, setPages] = useState(1)
  const [loading, setLoading] = useState(true)
  const [drawerOpen, setDrawerOpen] = useState(false)

  // Local input state for price fields (commit on Apply)
  const [priceDraft, setPriceDraft] = useState({ min: minPrice, max: maxPrice })

  useEffect(() => setPriceDraft({ min: minPrice, max: maxPrice }), [minPrice, maxPrice]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    marketService.listCategories().then(({ data }) => setCategories(data || []))
  }, [])

  const fetchData = useCallback(async () => {
    setLoading(true)
    const result = await marketService.listProducts({
      page,
      perPage: PRODUCTS_PER_PAGE,
      searchTerm: q,
      categorySlug: categoryParam,
      sort,
      minPrice: minPrice ? Number(minPrice) : undefined,
      maxPrice: maxPrice ? Number(maxPrice) : undefined,
      minRating: minRating ? Number(minRating) : undefined,
      inStockOnly: inStock,
    })
    setProducts(result.items || [])
    setTotal(result.total || 0)
    setPages(result.pages || 1)
    setLoading(false)
  }, [q, categoryParam, sort, minPrice, maxPrice, minRating, inStock, page])

  useEffect(() => {
    fetchData()
  }, [fetchData])

  const updateParams = useCallback(
    (patch, resetPage = true) => {
      const next = new URLSearchParams(searchParams)
      Object.entries(patch).forEach(([key, value]) => {
        if (value === '' || value === null || value === undefined || value === false) next.delete(key)
        else next.set(key, String(value))
      })
      if (resetPage) next.delete('page')
      setSearchParams(next, { replace: true })
    },
    [searchParams, setSearchParams]
  )

  const activeFilterCount = useMemo(
    () => [minPrice, maxPrice, minRating, inStock ? '1' : '', categoryParam && mode !== 'category' ? '1' : ''].filter(Boolean).length,
    [minPrice, maxPrice, minRating, inStock, categoryParam, mode]
  )

  const clearFilters = () => {
    const next = new URLSearchParams()
    if (q) next.set('q', q)
    if (sort !== 'newest') next.set('sort', sort)
    setSearchParams(next, { replace: true })
  }

  const activeCategory = categories.find((c) => c.slug === categoryParam)

  const FilterPanel = (
    <div className="space-y-6">
      {/* Categories */}
      <div>
        <h4 className="mb-3 text-sm font-bold text-ink-900">Categories</h4>
        <div className="space-y-1">
          <button
            onClick={() => updateParams({ category: '' })}
            className={cn(
              'block w-full rounded-lg px-3 py-2 text-left text-sm transition-colors',
              !categoryParam ? 'bg-primary-50 font-bold text-primary-700' : 'text-ink-600 hover:bg-ink-100'
            )}
          >
            All categories
          </button>
          {categories.map((cat) => (
            <button
              key={cat.id}
              onClick={() => updateParams({ category: cat.slug })}
              className={cn(
                'block w-full rounded-lg px-3 py-2 text-left text-sm transition-colors',
                categoryParam === cat.slug
                  ? 'bg-primary-50 font-bold text-primary-700'
                  : 'text-ink-600 hover:bg-ink-100'
              )}
            >
              {cat.name}
            </button>
          ))}
        </div>
      </div>

      {/* Price range */}
      <div>
        <h4 className="mb-3 text-sm font-bold text-ink-900">Price range</h4>
        <div className="flex items-center gap-2">
          <input
            type="number"
            min="0"
            placeholder="Min"
            value={priceDraft.min}
            onChange={(e) => setPriceDraft((d) => ({ ...d, min: e.target.value }))}
            className="input-base px-2.5 py-2 text-sm"
          />
          <span className="text-ink-400">—</span>
          <input
            type="number"
            min="0"
            placeholder="Max"
            value={priceDraft.max}
            onChange={(e) => setPriceDraft((d) => ({ ...d, max: e.target.value }))}
            className="input-base px-2.5 py-2 text-sm"
          />
        </div>
        <Button
          size="sm"
          variant="outline"
          fullWidth
          className="mt-2.5"
          onClick={() => updateParams({ min: priceDraft.min, max: priceDraft.max })}
        >
          Apply price
        </Button>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {[
            [0, 1000],
            [1000, 2500],
            [2500, 5000],
            [5000, 10000],
          ].map(([lo, hi]) => (
            <button
              key={`${lo}-${hi}`}
              onClick={() => updateParams({ min: String(lo), max: String(hi) })}
              className="rounded-full border border-ink-200 px-2.5 py-1 text-xs text-ink-500 transition-colors hover:border-primary-400 hover:text-primary-600"
            >
              {formatPrice(lo)}–{formatPrice(hi)}
            </button>
          ))}
        </div>
      </div>

      {/* Rating */}
      <div>
        <h4 className="mb-3 text-sm font-bold text-ink-900">Rating</h4>
        <div className="space-y-1">
          {[4, 3, 2, 1].map((r) => (
            <button
              key={r}
              onClick={() => updateParams({ rating: minRating === String(r) ? '' : String(r) })}
              className={cn(
                'flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm transition-colors',
                minRating === String(r) ? 'bg-primary-50 font-bold text-primary-700' : 'text-ink-600 hover:bg-ink-100'
              )}
            >
              <span className="flex">
                {Array.from({ length: 5 }).map((_, i) => (
                  <Star
                    key={i}
                    className={cn(
                      'h-3.5 w-3.5',
                      i < r ? 'fill-amber-400 text-amber-400' : 'fill-ink-200 text-ink-200'
                    )}
                  />
                ))}
              </span>
              <span>{r === 1 ? 'Any rated' : `${r}+ stars`}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Availability */}
      <div>
        <h4 className="mb-3 text-sm font-bold text-ink-900">Availability</h4>
        <label className="flex cursor-pointer items-center gap-2.5 text-sm text-ink-600">
          <input
            type="checkbox"
            checked={inStock}
            onChange={(e) => updateParams({ stock: e.target.checked ? '1' : '' })}
            className="h-4 w-4 rounded border-ink-300 text-primary-600 focus:ring-primary-500/30"
          />
          In stock only
        </label>
      </div>

      {activeFilterCount > 0 && (
        <Button variant="ghost" size="sm" fullWidth onClick={clearFilters}>
          Clear all filters
        </Button>
      )}
    </div>
  )

  return (
    <div className="container-app py-6 lg:py-8">
      <div className="flex gap-8">
        {/* Desktop sidebar */}
        <aside className="hidden w-64 shrink-0 lg:block">
          <div className="sticky top-28 rounded-2xl border border-ink-100 bg-white p-5 shadow-soft">{FilterPanel}</div>
        </aside>

        {/* Main */}
        <div className="min-w-0 flex-1">
          {/* Toolbar */}
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-ink-100 bg-white px-4 py-3 shadow-soft">
            <p className="text-sm text-ink-500">
              {loading ? (
                'Loading products…'
              ) : (
                <>
                  <span className="font-bold text-ink-900">{total}</span> product{total === 1 ? '' : 's'}
                  {activeCategory && mode !== 'category' ? (
                    <>
                      {' '}in <span className="font-semibold text-primary-600">{activeCategory.name}</span>
                    </>
                  ) : null}
                  {q && (
                    <>
                      {' '}for <span className="font-semibold text-ink-900">“{q}”</span>
                    </>
                  )}
                </>
              )}
            </p>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" className="lg:hidden" onClick={() => setDrawerOpen(true)}>
                <SlidersHorizontal className="h-4 w-4" />
                Filters
                {activeFilterCount > 0 && (
                  <span className="ml-1 rounded-full bg-primary-600 px-1.5 text-[11px] font-bold text-white">
                    {activeFilterCount}
                  </span>
                )}
              </Button>
              <Select
                value={sort}
                onChange={(e) => updateParams({ sort: e.target.value })}
                options={PRODUCT_SORT_OPTIONS}
                className="w-44 py-2 text-sm"
                aria-label="Sort products"
              />
            </div>
          </div>

          {/* Active filter chips */}
          {activeFilterCount > 0 && (
            <div className="mb-4 flex flex-wrap items-center gap-2">
              {categoryParam && mode !== 'category' && (
                <FilterChip label={activeCategory?.name || categoryParam} onClear={() => updateParams({ category: '' })} />
              )}
              {minPrice && <FilterChip label={`From ${formatPrice(minPrice)}`} onClear={() => updateParams({ min: '' })} />}
              {maxPrice && <FilterChip label={`Up to ${formatPrice(maxPrice)}`} onClear={() => updateParams({ max: '' })} />}
              {minRating && <FilterChip label={`${minRating}+ stars`} onClear={() => updateParams({ rating: '' })} />}
              {inStock && <FilterChip label="In stock" onClear={() => updateParams({ stock: '' })} />}
            </div>
          )}

          {/* Grid */}
          {loading ? (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-4">
              <ProductCardSkeleton count={8} />
            </div>
          ) : products.length === 0 ? (
            <div className="rounded-2xl border border-ink-100 bg-white shadow-soft">
              <EmptyState
                icon={PackageSearch}
                title="No products match your filters"
                description="Try adjusting the price range, rating or category — or clear all filters to browse the full catalogue."
                action={
                  <Button variant="outline" onClick={clearFilters}>
                    Clear all filters
                  </Button>
                }
              />
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-4">
              {products.map((product) => (
                <ProductCard key={product.id} product={product} className="animate-slide-up" />
              ))}
            </div>
          )}

          <Pagination page={page} pages={pages} total={total} onChange={(p) => updateParams({ page: p }, false)} />
        </div>
      </div>

      {/* Mobile filter drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-[80] lg:hidden" role="dialog" aria-modal="true">
          <div className="absolute inset-0 bg-ink-950/50 backdrop-blur-sm" onClick={() => setDrawerOpen(false)} />
          <div className="absolute inset-y-0 left-0 w-[85vw] max-w-sm overflow-y-auto bg-white p-5 shadow-card animate-fade-in">
            <div className="mb-5 flex items-center justify-between">
              <h3 className="font-display text-lg font-bold">Filters</h3>
              <button
                onClick={() => setDrawerOpen(false)}
                className="rounded-lg p-1.5 text-ink-400 hover:bg-ink-100 hover:text-ink-700"
                aria-label="Close filters"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {FilterPanel}
            <Button fullWidth className="mt-6" onClick={() => setDrawerOpen(false)}>
              Show {total} products
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}

function FilterChip({ label, onClear }) {
  return (
    <Badge color="orange" className="cursor-pointer !py-1" onClick={undefined}>
      <button onClick={onClear} className="flex items-center gap-1">
        {label}
        <X className="h-3 w-3" />
      </button>
    </Badge>
  )
}
