import { useEffect, useState } from 'react'
import { NavLink, Link, Outlet, useNavigate, useLocation } from 'react-router-dom'
import { Menu, X, LogOut, Store, ChevronDown, PackageSearch } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { adminService } from '../services/adminService'
import { Logo } from '../components/market/Logo'
import icons from '../components/market/navIcons'
import { cn, initials } from '../utils/format'

/**
 * Admin dashboard shell — dark command-center identity with indigo accents.
 * Admins see platform operations scoped to their assigned products.
 */
const NAV = [
  {
    title: 'Overview',
    items: [{ to: '/admin', label: 'Dashboard', icon: 'dashboard', end: true }],
  },
  {
    title: 'Catalog',
    items: [
      { to: '/admin/products', label: 'My Products', icon: 'boxes', permission: 'products.view' },
      { to: '/admin/featured-products', label: 'Featured Products', icon: 'star', permission: 'products.edit' },
      { to: '/admin/inventory', label: 'Inventory', icon: 'package', permission: 'inventory.manage' },
    ],
  },
  {
    title: 'Sales',
    items: [
      { to: '/admin/orders', label: 'Orders', icon: 'clipboard', permission: 'orders.view' },
      { to: '/admin/returns', label: 'Returns', icon: 'rotate', permission: 'returns.handle' },
    ],
  },
  {
    title: 'Customers',
    items: [
      { to: '/admin/customers', label: 'Customers', icon: 'users', permission: 'customers.view' },
      { to: '/admin/support', label: 'Support', icon: 'message', permission: 'support.handle' },
    ],
  },
  {
    title: 'Marketing',
    items: [{ to: '/admin/email', label: 'Email Center', icon: 'mail' }],
  },
  {
    title: 'Insights',
    items: [{ to: '/admin/reports', label: 'Sales Reports', icon: 'chart', permission: 'reports.view' }],
  },
  {
    title: 'Platform',
    items: [
      { to: '/admin/categories', label: 'Categories', icon: 'folder', permission: 'categories.manage' },
      { to: '/admin/payments', label: 'Payments', icon: 'creditCard', permission: 'payments.manage' },
      { to: '/admin/refunds', label: 'Refunds', icon: 'undo', permission: 'refunds.manage' },
      { to: '/admin/promotions', label: 'Promotions', icon: 'tag', permission: 'promotions.manage' },
      { to: '/admin/flash-sales', label: 'Flash Sales', icon: 'zap', permission: ['flash_sales.manage', 'promotions.manage'] },
      { to: '/admin/banners', label: 'Banners', icon: 'image', permission: 'banners.manage' },
      { to: '/admin/reviews', label: 'Reviews', icon: 'star', permission: 'reviews.moderate' },
      { to: '/admin/analytics', label: 'Analytics', icon: 'lineChart', permission: 'analytics.view' },
    ],
  },
  {
    title: 'Account',
    items: [
      { to: '/admin/profile', label: 'My Profile', icon: 'user' },
      { to: '/admin/settings', label: 'Preferences', icon: 'settings' },
    ],
  },
]

export default function AdminLayout() {
  const { profile, signOut, hasPermission, isSuperAdmin } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [stats, setStats] = useState(null)
  const [userMenuOpen, setUserMenuOpen] = useState(false)

  useEffect(() => {
    if (profile?.id) {
      adminService.getAdminStats(profile.role === 'admin' ? profile.id : null).then(({ data }) => setStats(data))
    }
  }, [profile])

  useEffect(() => {
    setMobileOpen(false)
    setUserMenuOpen(false)
  }, [location.pathname])

  const navBody = (
    <nav className="flex-1 overflow-y-auto px-3 py-4">
      {NAV.map((section) => {
        // Pages the Super Admin has granted to this admin (per-admin page access).
        // `permission` may be a single key or an array — an array shows the page
        // when the admin holds ANY of the listed permissions.
        const items = section.items.filter((item) => {
          if (!item.permission) return true
          return Array.isArray(item.permission)
            ? item.permission.some((key) => hasPermission(key))
            : hasPermission(item.permission)
        })
        if (items.length === 0) return null
        return (
        <div key={section.title} className="mb-4">
          <p className="mb-1.5 px-3 text-[10px] font-bold uppercase tracking-[0.12em] text-ink-500">{section.title}</p>
          <div className="space-y-0.5">
            {items.map((item) => {
              const Icon = icons[item.icon] || icons.grid
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    cn(
                      'group flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-all duration-200',
                      isActive
                        ? 'bg-gradient-to-r from-admin-dark to-admin/60 text-white shadow-sm'
                        : 'text-ink-300 hover:bg-white/5 hover:text-white'
                    )
                  }
                >
                  <Icon className="h-[18px] w-[18px] shrink-0 opacity-80" />
                  <span className="flex-1">{item.label}</span>
                </NavLink>
              )
            })}
          </div>
        </div>
        )
      })}
      {/* Scope notice */}
      <div className="mx-1 mt-2 rounded-xl border border-admin/40 bg-admin/10 p-3.5">
        <p className="flex items-center gap-1.5 text-xs font-bold text-admin-light">
          <PackageSearch className="h-3.5 w-3.5" /> {isSuperAdmin ? 'Full platform access' : 'Scoped access'}
        </p>
        <p className="mt-1 text-[11px] leading-relaxed text-ink-400">
          {isSuperAdmin
            ? 'You are the Super Admin — every product, order and setting on this console is fully editable by you.'
            : 'You manage products assigned to you. Platform-wide administration lives with the Super Admin.'}
        </p>
      </div>
    </nav>
  )

  return (
    <div className="min-h-screen bg-ink-100/70">
      <div className="flex">
        {/* Sidebar */}
        <aside
          className={cn(
            'fixed inset-y-0 left-0 z-50 flex w-64 flex-col bg-gradient-to-b from-ink-950 via-ink-900 to-admin-darker transition-transform duration-300 lg:sticky lg:top-0 lg:h-screen lg:translate-x-0',
            mobileOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full'
          )}
        >
          <div className="flex items-center justify-between border-b border-white/5 px-5 py-4">
            <div>
              <Logo light />
              <p className="mt-1 text-[11px] font-semibold uppercase tracking-wider text-admin-light/70">
                Admin Console
              </p>
            </div>
            <button onClick={() => setMobileOpen(false)} className="rounded-lg p-1.5 text-ink-400 hover:bg-white/10 lg:hidden" aria-label="Close menu">
              <X className="h-5 w-5" />
            </button>
          </div>
          {navBody}
          <div className="border-t border-white/5 p-3">
            <button
              onClick={async () => {
                await signOut()
                navigate('/login')
              }}
              className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-ink-300 transition-colors hover:bg-red-500/10 hover:text-red-300"
            >
              <LogOut className="h-[18px] w-[18px]" /> Sign out
            </button>
          </div>
        </aside>
        {mobileOpen && <div className="fixed inset-0 z-40 bg-ink-950/60 lg:hidden" onClick={() => setMobileOpen(false)} />}

        {/* Main column */}
        <div className="min-w-0 flex-1">
          {/* Topbar */}
          <header className="sticky top-0 z-30 border-b border-ink-200 bg-white">
            <div className="flex h-14 items-center justify-between gap-3 px-4 sm:px-6">
              <div className="flex items-center gap-3">
                <button onClick={() => setMobileOpen(true)} className="rounded-lg p-2 hover:bg-ink-100 lg:hidden" aria-label="Open menu">
                  <Menu className="h-5 w-5 text-ink-700" />
                </button>
                <div className="hidden items-center gap-2 rounded-full bg-admin-softer px-3 py-1.5 sm:flex">
                  <span className="relative flex h-2 w-2">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-admin opacity-60" />
                    <span className="relative inline-flex h-2 w-2 rounded-full bg-admin" />
                  </span>
                  <span className="text-xs font-bold text-admin-dark">Live operations</span>
                </div>
                {stats && (
                  <p className="hidden text-xs text-ink-400 md:block">
                    <span className="font-bold text-ink-700">{stats.orders}</span> orders ·{' '}
                    <span className="font-bold text-ink-700">{stats.pendingOrders}</span> need action ·{' '}
                    <span className="font-bold text-amber-600">{stats.lowStock}</span> low stock
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2">
                <Link
                  to="/"
                  className="hidden items-center gap-1.5 rounded-full border border-ink-200 px-3 py-1.5 text-xs font-semibold text-ink-600 transition-colors hover:border-admin hover:text-admin sm:flex"
                >
                  <Store className="h-3.5 w-3.5" /> View storefront
                </Link>
                <div className="relative">
                  <button
                    onClick={() => setUserMenuOpen((v) => !v)}
                    className="flex items-center gap-2 rounded-full py-1 pl-1 pr-2.5 transition-colors hover:bg-ink-100"
                  >
                    {profile?.avatar_url ? (
                      <img src={profile.avatar_url} alt="" className="h-8 w-8 rounded-full object-cover" />
                    ) : (
                      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-admin to-admin-dark text-xs font-bold text-white">
                        {initials(profile?.full_name)}
                      </span>
                    )}
                    <span className="hidden max-w-[130px] text-sm font-semibold text-ink-800 sm:block">
                      {profile?.full_name?.split(' ')[0] || 'Admin'}
                    </span>
                    <ChevronDown className="h-3.5 w-3.5 text-ink-400" />
                  </button>
                  {userMenuOpen && (
                    <div className="absolute right-0 top-full z-50 mt-2 w-52 overflow-hidden rounded-xl border border-ink-100 bg-white p-1.5 shadow-card animate-slide-down">
                      <Link to="/admin/profile" className="block rounded-lg px-3 py-2 text-sm font-medium text-ink-600 hover:bg-admin-softer hover:text-admin">
                        My profile
                      </Link>
                      <Link to="/admin/settings" className="block rounded-lg px-3 py-2 text-sm font-medium text-ink-600 hover:bg-admin-softer hover:text-admin">
                        Preferences
                      </Link>
                      <button
                        onClick={async () => {
                          await signOut()
                          navigate('/login')
                        }}
                        className="block w-full rounded-lg px-3 py-2 text-left text-sm font-medium text-red-600 hover:bg-red-50"
                      >
                        Sign out
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </header>
          <main className="p-4 sm:p-6">
            <div className="mx-auto max-w-[1300px] animate-fade-in">
              <Outlet />
            </div>
          </main>
        </div>
      </div>
    </div>
  )
}
