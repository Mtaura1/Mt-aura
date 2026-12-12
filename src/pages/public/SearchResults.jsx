import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Search, X } from 'lucide-react'
import { ProductBrowser } from '../../components/market/ProductBrowser'
import { marketService } from '../../services/marketService'

const POPULAR_SEARCHES = ['headphones', 'watch', 'lamp', 'backpack', 'sneakers']

export default function SearchResults() {
  const [searchParams] = useSearchParams()
  const q = (searchParams.get('q') || '').trim()
  const [total, setTotal] = useState(null) // null = loading

  // Lightweight count lookup so the header can show a result hint.
  // (ProductBrowser performs its own full paginated fetch below.)
  useEffect(() => {
    let cancelled = false
    setTotal(null)
    marketService.listProducts({ searchTerm: q, perPage: 1 }).then(({ items, total: count }) => {
      if (cancelled) return
      setTotal(typeof count === 'number' ? count : (items || []).length > 0 ? 1 : 0)
    })
    return () => {
      cancelled = true
    }
  }, [q])

  return (
    <>
      {/* Header band */}
      <section className="border-b border-ink-100 bg-white">
        <div className="container-app py-10">
          <p className="text-xs font-bold uppercase tracking-widest text-primary-600">Search</p>
          <h1 className="mt-2 font-display text-2xl font-extrabold tracking-tight text-ink-900 sm:text-4xl">
            {q ? (
              <>
                Search results for <span className="text-primary-600">“{q}”</span>
              </>
            ) : (
              'Search the marketplace'
            )}
          </h1>
          <p className="mt-2 text-sm text-ink-500">
            {total === null ? (
              'Counting matches…'
            ) : total === 0 && q ? (
              <>
                No products matched <span className="font-semibold text-ink-700">“{q}”</span> — try a shorter or
                more general keyword.
              </>
            ) : (
              <>
                <span className="font-bold text-ink-900">{total}</span> product{total === 1 ? '' : 's'} found
                {q ? ' — refine with the filters below.' : ' — type a keyword above to narrow things down.'}
              </>
            )}
          </p>

          {q && (
            <div className="mt-4 flex items-center gap-2 text-sm">
              <span className="inline-flex items-center gap-2 rounded-full bg-primary-50 py-1.5 pl-3.5 pr-2 font-semibold text-primary-700 ring-1 ring-primary-200">
                <Search className="h-3.5 w-3.5" />
                {q}
                <Link
                  to="/search"
                  className="rounded-full p-0.5 transition-colors hover:bg-primary-100"
                  aria-label="Clear search"
                >
                  <X className="h-3.5 w-3.5" />
                </Link>
              </span>
            </div>
          )}

          {!q && (
            <div className="mt-5 flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wide text-ink-400">Popular:</span>
              {POPULAR_SEARCHES.map((term) => (
                <Link
                  key={term}
                  to={`/search?q=${encodeURIComponent(term)}`}
                  className="rounded-full border border-ink-200 px-3.5 py-1.5 text-xs font-bold text-ink-600 transition-colors hover:border-primary-400 hover:text-primary-600"
                >
                  {term}
                </Link>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Shared browsing engine — mode="search" reads q from the URL */}
      <ProductBrowser mode="search" />
    </>
  )
}
