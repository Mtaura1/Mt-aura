import { Link } from 'react-router-dom'
import { ChevronRight, Flame, Sparkles, Star } from 'lucide-react'
import { ProductBrowser } from '../../components/market/ProductBrowser'
import { freeShippingLabel, useSiteSettings } from '../../hooks/useSiteSettings'

const QUICK_LINKS = [
  { to: '/products?sort=popular', label: 'Best sellers', icon: Flame },
  { to: '/products?sort=rating', label: 'Top rated', icon: Star },
  { to: '/products?sort=newest', label: 'Newest', icon: Sparkles },
  { to: '/products?max=1000', label: 'Deals under Rs 1,000', icon: null },
]

export default function Products() {
  const freeShipRs = freeShippingLabel(useSiteSettings())
  return (
    <>
      {/* Page header band */}
      <section className="border-b border-ink-100 bg-white">
        <div className="container-app py-10">
          <nav className="flex items-center gap-1.5 text-xs font-medium text-ink-400" aria-label="Breadcrumb">
            <Link to="/" className="transition-colors hover:text-primary-600">
              Home
            </Link>
            <ChevronRight className="h-3 w-3" />
            <span className="text-ink-600">All products</span>
          </nav>
          <h1 className="mt-3 font-display text-3xl font-extrabold tracking-tight text-ink-900 sm:text-4xl">
            All products
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-500 sm:text-base">
            The full MT Aura catalogue — thousands of quality-checked products with honest prices, free shipping
            over {freeShipRs} and buyer protection on every order.
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            {QUICK_LINKS.map((link) => (
              <Link
                key={link.to}
                to={link.to}
                className="inline-flex items-center gap-1.5 rounded-full border border-ink-200 bg-white px-3.5 py-1.5 text-xs font-bold text-ink-600 transition-colors hover:border-primary-400 hover:text-primary-600"
              >
                {link.icon && <link.icon className="h-3.5 w-3.5" />}
                {link.label}
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Shared browsing engine (filters, sort, pagination — reads URL params itself) */}
      <ProductBrowser mode="all" />
    </>
  )
}
