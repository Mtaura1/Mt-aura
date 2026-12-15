import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useNavigate, useLocation } from 'react-router-dom'
import {
  Search, ShoppingCart, Heart, User, Menu, X, ChevronDown, LogOut,
  LayoutDashboard, ShieldCheck, Package, Phone, Mail, MapPin, Zap,
  Facebook, Twitter, Instagram, Youtube, Truck, CreditCard, RotateCcw, Headphones,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useCart } from '../context/CartContext'
import { useWishlist } from '../context/WishlistContext'
import { marketService } from '../services/marketService'
import { authService } from '../services/authService'
import { WhatsAppButton } from '../components/shared/WhatsAppButton'
import { useSiteSettings, freeShippingLabel, formatMoneyShort } from '../hooks/useSiteSettings'
import { STORE_NAME, STORE_TAGLINE, SUPPORT_EMAIL, SUPPORT_PHONE, STORE_ADDRESS, ROLE_LABELS } from '../constants'
import { cn, initials } from '../utils/format'
import { Logo } from '../components/market/Logo'

function SearchBar({ compact = false, onNavigate }) {
  const navigate = useNavigate()
  const [term, setTerm] = useState('')
  const [suggestions, setSuggestions] = useState([])
  const [open, setOpen] = useState(false)
  const boxRef = useRef(null)

  useEffect(() => {
    const handler = (e) => {
      if (boxRef.current && !boxRef.current.contains(e.target)) setOpen(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  useEffect(() => {
    if (term.trim().length < 2) {
      setSuggestions([])
      return
    }
    const timer = setTimeout(async () => {
      const { data } = await marketService.searchSuggestions(term)
      setSuggestions(data || [])
      setOpen(true)
    }, 300)
    return () => clearTimeout(timer)
  }, [term])

  const submit = (e) => {
    e.preventDefault()
    setOpen(false)
    onNavigate?.()
    navigate(term.trim() ? `/search?q=${encodeURIComponent(term.trim())}` : '/products')
  }

  return (
    <div ref={boxRef} className={cn('relative w-full', compact ? '' : 'max-w-xl')}>
      <form onSubmit={submit}>
        <div className="relative">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-4.5 w-4.5 h-[18px] w-[18px] -translate-y-1/2 text-ink-400" />
          <input
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            onFocus={() => suggestions.length > 0 && setOpen(true)}
            placeholder="Search products, brands, categories…"
            className="w-full rounded-full border border-ink-200 bg-white py-2.5 pl-11 pr-24 text-sm text-ink-800 placeholder-ink-400 shadow-soft outline-none transition-all focus:border-primary-500 focus:ring-4 focus:ring-primary-500/10"
            aria-label="Search products"
          />
          <button
            type="submit"
            className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-full bg-primary-600 px-4 py-1.5 text-sm font-bold text-white transition-colors hover:bg-primary-700"
          >
            Search
          </button>
        </div>
      </form>
      {open && suggestions.length > 0 && (
        <div className="absolute left-0 right-0 top-full z-50 mt-2 overflow-hidden rounded-2xl border border-ink-100 bg-white shadow-card animate-slide-down">
          {suggestions.map((s) => (
            <button
              key={s.id}
              onClick={() => {
                setOpen(false)
                onNavigate?.()
                navigate(`/product/${s.slug}`)
              }}
              className="flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-primary-50"
            >
              <img
                src={(Array.isArray(s.images) && s.images[0]) || `https://picsum.photos/seed/${s.id}/80/80`}
                alt=""
                className="h-9 w-9 rounded-lg object-cover"
              />
              <span className="line-clamp-1 text-sm font-medium text-ink-700">{s.name}</span>
              <Search className="ml-auto h-3.5 w-3.5 text-ink-300" />
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function UserMenu() {
  const { user, profile, isStaff, isSuperAdmin, signOut } = useAuth()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const ref = useRef(null)

  useEffect(() => {
    const handler = (e) => ref.current && !ref.current.contains(e.target) && setOpen(false)
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  if (!user) {
    return (
      <div className="flex items-center gap-2">
        <Link
          to="/login"
          className="hidden rounded-full px-4 py-2 text-sm font-semibold text-ink-700 transition-colors hover:bg-ink-100 sm:block"
        >
          Sign in
        </Link>
        <Link
          to="/register"
          className="rounded-full bg-ink-900 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-ink-800"
        >
          Register
        </Link>
      </div>
    )
  }

  const items = [
    ...(profile?.role === 'customer' || !profile?.role
      ? [
          { to: '/account', label: 'My Dashboard', icon: LayoutDashboard },
          { to: '/account/orders', label: 'My Orders', icon: Package },
        ]
      : []),
    ...(isStaff ? [{ to: '/admin', label: 'Admin Dashboard', icon: ShieldCheck }] : []),
    ...(isSuperAdmin ? [{ to: '/super-admin', label: 'Super Admin', icon: ShieldCheck }] : []),
    ...(profile?.role === 'customer' ? [{ to: '/account/profile', label: 'My Profile', icon: User }] : []),
  ]

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-2 rounded-full border border-ink-200 py-1 pl-1 pr-3 transition-colors hover:border-primary-400"
      >
        {profile?.avatar_url ? (
          <img src={profile.avatar_url} alt="" className="h-8 w-8 rounded-full object-cover" />
        ) : (
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary-100 text-xs font-bold text-primary-700">
            {initials(profile?.full_name)}
          </span>
        )}
        <span className="hidden max-w-[110px] truncate text-sm font-semibold text-ink-700 sm:block">
          {(profile?.full_name || user.email).split(' ')[0]}
        </span>
        <ChevronDown className={cn('h-3.5 w-3.5 text-ink-400 transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <div className="absolute right-0 top-full z-50 mt-2 w-60 overflow-hidden rounded-2xl border border-ink-100 bg-white shadow-card animate-slide-down">
          <div className="border-b border-ink-100 bg-ink-50/60 px-4 py-3">
            <p className="truncate text-sm font-bold text-ink-900">{profile?.full_name || user.email}</p>
            <p className="truncate text-xs text-ink-400">{user.email}</p>
            {profile?.role && (
              <span className="mt-1.5 inline-block rounded-full bg-primary-100 px-2 py-0.5 text-[11px] font-bold text-primary-700">
                {ROLE_LABELS[profile.role] || profile.role}
              </span>
            )}
          </div>
          <div className="p-1.5">
            {items.map((item) => (
              <button
                key={item.to}
                onClick={() => {
                  setOpen(false)
                  navigate(item.to)
                }}
                className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-ink-600 transition-colors hover:bg-primary-50 hover:text-primary-700"
              >
                <item.icon className="h-4 w-4" />
                {item.label}
              </button>
            ))}
            <button
              onClick={async () => {
                setOpen(false)
                await signOut()
                navigate('/')
              }}
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-red-600 transition-colors hover:bg-red-50"
            >
              <LogOut className="h-4 w-4" />
              Sign out
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

function CategoriesDropdown() {
  const [categories, setCategories] = useState([])
  const [open, setOpen] = useState(false)

  useEffect(() => {
    marketService.listCategories().then(({ data }) => setCategories(data || []))
  }, [])

  return (
    <div className="relative" onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
      <button className="flex items-center gap-1.5 rounded-full px-3 py-2 text-sm font-semibold text-ink-700 transition-colors hover:bg-primary-50 hover:text-primary-700">
        Categories
        <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', open && 'rotate-180')} />
      </button>
      {open && categories.length > 0 && (
        <div className="absolute left-0 top-full z-50 w-60 overflow-hidden rounded-2xl border border-ink-100 bg-white p-2 shadow-card animate-slide-down">
          {categories.map((cat) => (
            <Link
              key={cat.id}
              to={`/category/${cat.slug}`}
              onClick={() => setOpen(false)}
              className="flex items-center justify-between rounded-lg px-3 py-2 text-sm font-medium text-ink-600 transition-colors hover:bg-primary-50 hover:text-primary-700"
            >
              {cat.name}
              <span className="text-xs text-ink-300">→</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}

export default function MarketLayout() {
  const { count: cartCount } = useCart()
  const { count: wishCount } = useWishlist()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [whatsapp, setWhatsapp] = useState('')
  const location = useLocation()

  // Announcement bar + trust strip follow the Super Admin's Settings — the
  // custom announcement text wins; otherwise the free-shipping threshold
  // (or flat fee) drives the message automatically.
  const siteSettings = useSiteSettings()
  const customAnnouncement = (siteSettings?.announcement || '').trim()
  const freeThreshold = Number(siteSettings?.free_shipping_threshold) || 0
  const freeShipRs = freeShippingLabel(siteSettings)
  const flatShipRs = formatMoneyShort(siteSettings?.shipping_fee) || 'Rs 250'

  useEffect(() => {
    setMobileOpen(false)
    window.scrollTo({ top: 0 })
  }, [location.pathname])

  // Floating WhatsApp bubble + help contacts use the number the Super Admin
  // edits in Settings — fall back to the support phone.
  useEffect(() => {
    marketService.getSiteSettings().then((res) => {
      setWhatsapp(res.data?.whatsapp_number || SUPPORT_PHONE)
    })
  }, [])

  const navLinks = [
    { to: '/', label: 'Home' },
    { to: '/flash-sale', label: 'Aura Drops' },
    { to: '/products', label: 'Shop All' },
    { to: '/about', label: 'About' },
    { to: '/contact', label: 'Contact' },
    { to: '/faq', label: 'FAQ' },
  ]

  const mobileLinks = [...navLinks, { to: '/track', label: 'Track Order' }]

  return (
    <div className="flex min-h-screen flex-col bg-ink-50">
      {/* Announcement bar — driven by Settings, never hardcoded */}
      <div className="bg-ink-900 text-white">
        <div className="container-app flex h-9 items-center justify-between text-xs">
          <p className="flex items-center gap-1.5 font-medium">
            <Truck className="h-3.5 w-3.5 text-primary-400" />
            {customAnnouncement ? (
              customAnnouncement
            ) : siteSettings && freeThreshold <= 0 ? (
              <>
                Flat {flatShipRs} delivery · buyer protection on every order
              </>
            ) : (
              <>
                Free shipping on orders over{' '}
                <span className="font-bold text-primary-400">{freeShipRs}</span>
              </>
            )}
          </p>
          <div className="hidden items-center gap-4 sm:flex">
            <Link to="/faq" className="transition-colors hover:text-primary-400">Help Center</Link>
            <span className="text-ink-600">|</span>
            <Link to="/track" className="hidden transition-colors hover:text-primary-400 md:block">Track Order</Link>
            <span className="hidden text-ink-600 md:block">|</span>
            <a href={`mailto:${SUPPORT_EMAIL}`} className="transition-colors hover:text-primary-400">{SUPPORT_EMAIL}</a>
          </div>
        </div>
      </div>

      {/* Navbar */}
      <header className="sticky top-0 z-40 border-b border-ink-100 bg-white/95 backdrop-blur">
        <div className="container-app flex h-16 items-center gap-4">
          <button
            onClick={() => setMobileOpen(true)}
            className="rounded-lg p-2 text-ink-700 transition-colors hover:bg-ink-100 lg:hidden"
            aria-label="Open menu"
          >
            <Menu className="h-5 w-5" />
          </button>

          <Logo />

          <div className="hidden flex-1 justify-center px-4 lg:flex">
            <SearchBar />
          </div>

          <div className="ml-auto flex items-center gap-1.5">
            <Link
              to="/account/wishlist"
              className="relative flex h-10 w-10 items-center justify-center rounded-full text-ink-600 transition-colors hover:bg-primary-50 hover:text-primary-600"
              aria-label="Wishlist"
            >
              <Heart className="h-5 w-5" />
              {wishCount > 0 && (
                <span className="absolute -right-0.5 -top-0.5 flex h-4.5 h-[18px] min-w-[18px] items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">
                  {wishCount > 9 ? '9+' : wishCount}
                </span>
              )}
            </Link>
            <Link
              to="/cart"
              className="relative flex h-10 w-10 items-center justify-center rounded-full text-ink-600 transition-colors hover:bg-primary-50 hover:text-primary-600"
              aria-label="Cart"
            >
              <ShoppingCart className="h-5 w-5" />
              {cartCount > 0 && (
                <span className="absolute -right-0.5 -top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-primary-600 px-1 text-[10px] font-bold text-white">
                  {cartCount > 9 ? '9+' : cartCount}
                </span>
              )}
            </Link>
            <div className="ml-1"><UserMenu /></div>
          </div>
        </div>

        {/* Mobile search */}
        <div className="container-app pb-3 lg:hidden">
          <SearchBar compact />
        </div>

        {/* Desktop nav row */}
        <nav className="hidden border-t border-ink-100 lg:block">
          <div className="container-app flex items-center gap-1">
            <CategoriesDropdown />
            {navLinks.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                end={link.to === '/'}
                className={({ isActive }) =>
                  cn(
                    'flex items-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-semibold transition-colors',
                    link.to === '/flash-sale'
                      ? isActive
                        ? 'bg-red-500 text-white shadow-sm'
                        : 'text-red-500 hover:bg-red-50 hover:text-red-600'
                      : isActive
                        ? 'bg-primary-50 text-primary-700'
                        : 'text-ink-600 hover:bg-ink-100 hover:text-ink-900'
                  )
                }
              >
                {link.to === '/flash-sale' && <Zap className="h-3.5 w-3.5 fill-current" />}
                {link.label}
              </NavLink>
            ))}
            <span className="ml-auto flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700">
              <ShieldCheck className="h-3.5 w-3.5" /> Buyer protection on every order
            </span>
          </div>
        </nav>
      </header>

      {/* Mobile drawer — slides in from the left */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-ink-950/50 backdrop-blur-sm animate-fade-in" onClick={() => setMobileOpen(false)} />
          <div className="absolute inset-y-0 left-0 flex w-[85vw] max-w-xs flex-col bg-white shadow-card animate-slide-in-left">
            <div className="flex items-center justify-between border-b border-ink-100 p-4">
              <Logo />
              <button
                onClick={() => setMobileOpen(false)}
                className="rounded-lg p-2 text-ink-400 hover:bg-ink-100"
                aria-label="Close menu"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-3">
              {mobileLinks.map((link, i) => (
                <Link
                  key={link.to}
                  to={link.to}
                  className={cn(
                    'flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm font-semibold transition-all',
                    link.to === '/flash-sale'
                      ? 'text-red-500 hover:bg-red-50 hover:text-red-600'
                      : 'text-ink-700 hover:bg-primary-50 hover:text-primary-700'
                  )}
                  style={{ animation: `slide-in-left .35s cubic-bezier(.16,1,.3,1) ${i * 40}ms both` }}
                >
                  {link.to === '/flash-sale' && <Zap className="h-4 w-4 fill-current" />}
                  {link.label}
                </Link>
              ))}
              <p className="mt-4 px-3 text-xs font-bold uppercase tracking-wide text-ink-400">Categories</p>
              <MobileCategories onNavigate={() => setMobileOpen(false)} />
            </div>
          </div>
        </div>
      )}

      {/* Page content — keyed by pathname so every navigation slides in */}
      <main className="flex-1">
        <div key={location.pathname} className="animate-page-in">
          <Outlet />
        </div>
      </main>

      {/* Floating WhatsApp contact — always one tap away (mobile friendly) */}
      <WhatsAppButton number={whatsapp} floating />

      {/* Trust strip */}
      <section className="border-t border-ink-100 bg-white">
        <div className="container-app grid grid-cols-2 gap-6 py-8 md:grid-cols-4">
          {[
            { icon: Truck, title: 'Fast delivery', text: `Free shipping over ${freeShipRs}` },
            { icon: CreditCard, title: 'Secure payment', text: 'Protected checkout' },
            { icon: RotateCcw, title: 'Easy returns', text: '14-day return policy' },
            { icon: Headphones, title: '24/7 support', text: 'We reply within hours' },
          ].map((item) => (
            <div key={item.title} className="flex items-center gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary-50 text-primary-600">
                <item.icon className="h-5 w-5" />
              </span>
              <div>
                <p className="text-sm font-bold text-ink-900">{item.title}</p>
                <p className="text-xs text-ink-500">{item.text}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-ink-950 text-ink-300">
        <div className="container-app grid gap-10 py-14 md:grid-cols-2 lg:grid-cols-4">
          <div>
            <Logo light className="h-16" />
            <p className="mt-4 max-w-xs text-sm leading-relaxed text-ink-400">
              {STORE_NAME} is a next-generation marketplace bringing you quality products at honest prices. {STORE_TAGLINE}.
            </p>
            <div className="mt-5 flex gap-2">
              {[Facebook, Twitter, Instagram, Youtube].map((Icon, i) => (
                <a
                  key={i}
                  href="#"
                  onClick={(e) => e.preventDefault()}
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-ink-800 text-ink-300 transition-colors hover:bg-primary-600 hover:text-white"
                  aria-label="Social link"
                >
                  <Icon className="h-4 w-4" />
                </a>
              ))}
            </div>
          </div>
          <div>
            <h4 className="mb-4 text-sm font-bold uppercase tracking-wider text-white">Shop</h4>
            <ul className="space-y-2.5 text-sm">
              <li><Link to="/products" className="transition-colors hover:text-primary-400">All products</Link></li>
              <li><Link to="/products?sort=popular" className="transition-colors hover:text-primary-400">Best sellers</Link></li>
              <li><Link to="/products?sort=rating" className="transition-colors hover:text-primary-400">Top rated</Link></li>
              <li><Link to="/products?sort=price_asc" className="transition-colors hover:text-primary-400">Lowest price deals</Link></li>
              <li><Link to="/cart" className="transition-colors hover:text-primary-400">Your cart</Link></li>
            </ul>
          </div>
          <div>
            <h4 className="mb-4 text-sm font-bold uppercase tracking-wider text-white">Company</h4>
            <ul className="space-y-2.5 text-sm">
              <li><Link to="/about" className="transition-colors hover:text-primary-400">About us</Link></li>
              <li><Link to="/contact" className="transition-colors hover:text-primary-400">Contact</Link></li>
              <li><Link to="/faq" className="transition-colors hover:text-primary-400">FAQ</Link></li>
              <li><Link to="/terms" className="transition-colors hover:text-primary-400">Terms of service</Link></li>
              <li><Link to="/privacy" className="transition-colors hover:text-primary-400">Privacy policy</Link></li>
            </ul>
          </div>
          <div>
            <h4 className="mb-4 text-sm font-bold uppercase tracking-wider text-white">Get in touch</h4>
            <ul className="space-y-3 text-sm">
              <li className="flex items-start gap-2.5">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-primary-500" />
                {siteSettings?.store_address || STORE_ADDRESS}
              </li>
              <li className="flex items-center gap-2.5">
                <Phone className="h-4 w-4 shrink-0 text-primary-500" />
                {SUPPORT_PHONE}
              </li>
              <li className="flex items-center gap-2.5">
                <Mail className="h-4 w-4 shrink-0 text-primary-500" />
                {SUPPORT_EMAIL}
              </li>
            </ul>
          </div>
        </div>
        <div className="border-t border-ink-800">
          <div className="container-app flex flex-col items-center justify-between gap-3 py-5 text-xs text-ink-500 sm:flex-row">
            <p>© {new Date().getFullYear()} {STORE_NAME}. All rights reserved.</p>
            <p className="flex items-center gap-1.5">
              Built with care — <span className="font-semibold text-ink-300">MT Aura Marketplace Platform</span>
            </p>
          </div>
        </div>
      </footer>
    </div>
  )
}

function MobileCategories({ onNavigate }) {
  const [categories, setCategories] = useState([])
  useEffect(() => {
    marketService.listCategories().then(({ data }) => setCategories(data || []))
  }, [])
  return (
    <div className="mt-1">
      {categories.map((cat) => (
        <Link
          key={cat.id}
          to={`/category/${cat.slug}`}
          onClick={onNavigate}
          className="block rounded-lg px-3 py-2.5 text-sm text-ink-600 hover:bg-primary-50 hover:text-primary-700"
        >
          {cat.name}
        </Link>
      ))}
    </div>
  )
}
