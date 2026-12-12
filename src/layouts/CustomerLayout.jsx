import { useEffect, useState } from 'react'
import { NavLink, Link, Outlet, useNavigate, useLocation } from 'react-router-dom'
import {
  ChevronRight, Menu, X, LogOut, ShoppingCart, Heart, Bell, Settings, User as UserIcon, ExternalLink,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useCart } from '../context/CartContext'
import { shopService } from '../services/shopService'
import { cn, initials, timeAgo } from '../utils/format'
import { Logo } from '../components/market/Logo'

/**
 * Customer dashboard shell — light, airy identity with teal accents.
 */
const NAV_SECTIONS = [
  {
    title: 'Shopping',
    items: [
      { to: '/account', label: 'Dashboard', icon: 'grid', end: true },
      { to: '/account/orders', label: 'My Orders', icon: 'package' },
      { to: '/cart', label: 'Cart', icon: 'cart', external: true },
      { to: '/account/wishlist', label: 'Wishlist', icon: 'heart' },
      { to: '/account/reviews', label: 'My Reviews', icon: 'star' },
    ],
  },
  {
    title: 'Account',
    items: [
      { to: '/account/profile', label: 'My Profile', icon: 'user' },
      { to: '/account/addresses', label: 'Addresses', icon: 'map' },
      { to: '/account/returns', label: 'Returns & Refunds', icon: 'rotate' },
      { to: '/account/notifications', label: 'Notifications', icon: 'bell' },
      { to: '/account/support', label: 'Support Center', icon: 'help' },
      { to: '/account/settings', label: 'Account Settings', icon: 'settings' },
    ],
  },
]

import icons from '../components/market/navIcons'

export default function CustomerLayout() {
  const { profile, signOut } = useAuth()
  const { count: cartCount } = useCart()
  const navigate = useNavigate()
  const location = useLocation()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [unread, setUnread] = useState(0)

  useEffect(() => {
    if (profile?.id) {
      shopService.unreadNotificationCount(profile.id).then(setUnread)
    }
  }, [profile])

  useEffect(() => setMobileOpen(false), [location.pathname])

  const sidebarBody = (
    <>
      {/* User identity card */}
      <Link to="/account/profile" className="mx-3 mt-4 flex items-center gap-3 rounded-2xl bg-gradient-to-br from-customer-dark to-customer-darker p-4 text-white shadow-soft">
        {profile?.avatar_url ? (
          <img src={profile.avatar_url} alt="" className="h-11 w-11 rounded-full border-2 border-white/30 object-cover" />
        ) : (
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-white/15 text-sm font-bold">
            {initials(profile?.full_name)}
          </span>
        )}
        <div className="min-w-0">
          <p className="truncate text-sm font-bold">{profile?.full_name || 'Shopper'}</p>
          <p className="truncate text-xs text-customer-light/90">{profile?.email}</p>
        </div>
      </Link>
      <nav className="flex-1 overflow-y-auto px-3 py-4">
        {NAV_SECTIONS.map((section) => (
          <div key={section.title} className="mb-5">
            <p className="mb-2 px-3 text-[11px] font-bold uppercase tracking-wider text-ink-400">{section.title}</p>
            <div className="space-y-1">
              {section.items.map((item) => {
                const Icon = icons[item.icon] || icons.grid
                const activeBadge = item.icon === 'bell' && unread > 0 ? unread : null
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    className={({ isActive }) =>
                      cn(
                        'group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition-all duration-200',
                        isActive
                          ? 'bg-customer text-white shadow-sm'
                          : 'text-ink-600 hover:bg-customer-softer hover:text-customer-dark'
                      )
                    }
                  >
                    <Icon className="h-[18px] w-[18px] shrink-0" />
                    <span className="flex-1">{item.label}</span>
                    {activeBadge !== null && (
                      <span className="flex h-5 min-w-[20px] items-center justify-center rounded-full bg-red-500 px-1.5 text-[11px] font-bold text-white">
                        {activeBadge}
                      </span>
                    )}
                    {item.external && cartCount > 0 && (
                      <span className="flex h-5 min-w-[20px] items-center justify-center rounded-full bg-primary-600 px-1.5 text-[11px] font-bold text-white">
                        {cartCount}
                      </span>
                    )}
                  </NavLink>
                )
              })}
            </div>
          </div>
        ))}
        <div className="mx-1 rounded-xl border border-dashed border-ink-200 p-3.5">
          <p className="text-xs font-semibold text-ink-600">Back to shopping</p>
          <Link to="/products" className="mt-1.5 flex items-center gap-1 text-xs font-bold text-customer-dark hover:underline">
            Browse marketplace <ExternalLink className="h-3 w-3" />
          </Link>
        </div>
      </nav>
    </>
  )

  return (
    <div className="min-h-screen bg-customer-softer/60 bg-[linear-gradient(180deg,#f0fdfa_0%,#f8fafc_220px)]">
      {/* Mobile topbar */}
      <div className="sticky top-0 z-40 flex h-14 items-center justify-between border-b border-ink-100 bg-white/90 px-4 backdrop-blur lg:hidden">
        <button onClick={() => setMobileOpen(true)} className="rounded-lg p-2 hover:bg-ink-100" aria-label="Open menu">
          <Menu className="h-5 w-5 text-ink-700" />
        </button>
        <Logo />
        <Link to="/cart" className="relative rounded-lg p-2 hover:bg-ink-100" aria-label="Cart">
          <ShoppingCart className="h-5 w-5 text-ink-700" />
          {cartCount > 0 && (
            <span className="absolute right-0.5 top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-primary-600 px-1 text-[10px] font-bold text-white">
              {cartCount}
            </span>
          )}
        </Link>
      </div>

      <div className="mx-auto flex w-full max-w-[1400px]">
        {/* Desktop sidebar */}
        <aside className="sticky top-0 hidden h-screen w-72 shrink-0 flex-col border-r border-ink-100 bg-white lg:flex">
          <div className="border-b border-ink-100 px-5 py-4"><Logo /></div>
          {sidebarBody}
          <div className="border-t border-ink-100 p-3">
            <button
              onClick={async () => {
                await signOut()
                navigate('/')
              }}
              className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-red-600 transition-colors hover:bg-red-50"
            >
              <LogOut className="h-[18px] w-[18px]" /> Sign out
            </button>
          </div>
        </aside>

        {/* Mobile drawer */}
        {mobileOpen && (
          <div className="fixed inset-0 z-50 lg:hidden">
            <div className="absolute inset-0 bg-ink-950/50" onClick={() => setMobileOpen(false)} />
            <div className="absolute inset-y-0 left-0 flex w-[85vw] max-w-xs flex-col bg-white">
              <div className="flex items-center justify-between border-b border-ink-100 px-5 py-4">
                <Logo />
                <button onClick={() => setMobileOpen(false)} className="rounded-lg p-2 hover:bg-ink-100" aria-label="Close menu">
                  <X className="h-5 w-5" />
                </button>
              </div>
              {sidebarBody}
              <div className="border-t border-ink-100 p-3">
                <button
                  onClick={async () => {
                    await signOut()
                    navigate('/')
                  }}
                  className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-red-600 hover:bg-red-50"
                >
                  <LogOut className="h-[18px] w-[18px]" /> Sign out
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Main */}
        <div className="min-w-0 flex-1">
          {/* Desktop header */}
          <header className="sticky top-0 z-30 hidden h-16 items-center justify-between border-b border-ink-100 bg-white/90 px-6 backdrop-blur lg:flex">
            <p className="font-display text-lg font-bold text-ink-900">
              Welcome back, {(profile?.full_name || 'Shopper').split(' ')[0]} 👋
            </p>
            <div className="flex items-center gap-2">
              <Link
                to="/account/notifications"
                className="relative flex h-10 w-10 items-center justify-center rounded-full text-ink-500 hover:bg-customer-softer hover:text-customer-dark"
                aria-label="Notifications"
              >
                <Bell className="h-5 w-5" />
                {unread > 0 && (
                  <span className="absolute right-1 top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">
                    {unread}
                  </span>
                )}
              </Link>
              <Link
                to="/account/profile"
                className="flex items-center gap-2 rounded-full border border-ink-200 py-1 pl-1 pr-3 text-sm font-semibold text-ink-700 transition-colors hover:border-customer"
              >
                <UserIcon className="h-4 w-4" />
                {profile?.full_name?.split(' ')[0] || 'Account'}
                <ChevronRight className="h-3.5 w-3.5 text-ink-400" />
              </Link>
            </div>
          </header>
          <main className="p-4 sm:p-6 lg:p-8">
            <div className="animate-fade-in">
              <Outlet />
            </div>
          </main>
        </div>
      </div>
    </div>
  )
}
