import { useState } from 'react'
import { NavLink, Link, Outlet, useNavigate, useLocation } from 'react-router-dom'
import { Menu, X, LogOut, ShieldCheck, ChevronDown, Zap, Database } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { Logo } from '../components/market/Logo'
import icons from '../components/market/navIcons'
import { cn, initials } from '../utils/format'

/**
 * Super Admin shell — premium control-tower identity with violet accents,
 * sectioned navigation for full platform administration.
 */
const NAV = [
  {
    title: 'Platform',
    items: [
      { to: '/super-admin', label: 'Overview', icon: 'dashboard', end: true },
      { to: '/super-admin/analytics', label: 'Analytics', icon: 'lineChart' },
      { to: '/super-admin/reports', label: 'Reports', icon: 'file' },
      { to: '/super-admin/audit-logs', label: 'Audit Logs', icon: 'scroll' },
    ],
  },
  {
    title: 'People & Access',
    items: [
      { to: '/super-admin/users', label: 'All Users', icon: 'users' },
      { to: '/super-admin/support', label: 'Support Chat', icon: 'message' },
      { to: '/super-admin/admins', label: 'Administrators', icon: 'userCog' },
      { to: '/super-admin/roles', label: 'Roles', icon: 'shield' },
      { to: '/super-admin/permissions', label: 'Permissions', icon: 'key' },
      { to: '/super-admin/access', label: 'Page Access', icon: 'lock' },
    ],
  },
  {
    title: 'Commerce',
    items: [
      { to: '/super-admin/products', label: 'Products', icon: 'boxes' },
      { to: '/super-admin/featured-products', label: 'Featured Products', icon: 'star' },
      { to: '/super-admin/categories', label: 'Categories', icon: 'folder' },
      { to: '/super-admin/orders', label: 'Orders', icon: 'clipboard' },
      { to: '/super-admin/inventory', label: 'Inventory', icon: 'package' },
    ],
  },
  {
    title: 'Money',
    items: [
      { to: '/super-admin/payments', label: 'Payments', icon: 'creditCard' },
      { to: '/super-admin/refunds', label: 'Refunds', icon: 'undo' },
    ],
  },
  {
    title: 'Marketing',
    items: [
      { to: '/super-admin/promotions', label: 'Promotions', icon: 'tag' },
      { to: '/super-admin/flash-sales', label: 'Flash Sales', icon: 'zap' },
      { to: '/super-admin/banners', label: 'Banners', icon: 'image' },
      { to: '/super-admin/email', label: 'Email Center', icon: 'mail' },
    ],
  },
  {
    title: 'Configuration',
    items: [{ to: '/super-admin/settings', label: 'Platform Settings', icon: 'wrench' }],
  },
]

export default function SuperAdminLayout() {
  const { profile, signOut } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [userMenuOpen, setUserMenuOpen] = useState(false)

  const navBody = (
    <nav className="flex-1 overflow-y-auto px-3 py-4">
      {NAV.map((section) => (
        <div key={section.title} className="mb-4">
          <p className="mb-1.5 flex items-center gap-1.5 px-3 text-[10px] font-bold uppercase tracking-[0.14em] text-super-light/60">
            <span className="h-px w-3 bg-super/60" />
            {section.title}
          </p>
          <div className="space-y-0.5">
            {section.items.map((item) => {
              const Icon = icons[item.icon] || icons.grid
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    cn(
                      'group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all duration-200',
                      isActive
                        ? 'bg-super text-white shadow-lg shadow-super/25'
                        : 'text-ink-300 hover:bg-white/[0.06] hover:text-white'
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
      ))}
      <div className="mx-1 mt-3 flex items-center gap-3 rounded-2xl border border-super/40 bg-gradient-to-br from-super-dark/50 to-super/20 p-4">
        <Zap className="h-6 w-6 shrink-0 text-amber-300" />
        <div>
          <p className="text-xs font-bold text-white">Full platform control</p>
          <p className="mt-0.5 text-[11px] text-super-light/80">Every setting, user and transaction on MT Aura.</p>
        </div>
      </div>
    </nav>
  )

  return (
    <div className="min-h-screen bg-super-softer/70 bg-[linear-gradient(180deg,#f5f3ff_0%,#f8fafc_240px)]">
      <div className="flex">
        {/* Sidebar */}
        <aside
          className={cn(
            'fixed inset-y-0 left-0 z-50 flex w-72 flex-col bg-gradient-to-b from-[#1a1033] via-[#241247] to-super-darker transition-transform duration-300 lg:sticky lg:top-0 lg:h-screen lg:translate-x-0',
            mobileOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full'
          )}
        >
          <div className="flex items-center justify-between border-b border-white/5 px-5 py-4">
            <div>
              <Logo light />
              <p className="mt-1 text-[11px] font-semibold uppercase tracking-wider text-super-light/80">
                Control Tower
              </p>
            </div>
            <button onClick={() => setMobileOpen(false)} className="rounded-lg p-1.5 text-ink-400 hover:bg-white/10 lg:hidden" aria-label="Close menu">
              <X className="h-5 w-5" />
            </button>
          </div>
          {navBody}
          <div className="border-t border-white/5 p-3">
            <div className="mb-2 flex items-center gap-2 rounded-xl bg-white/[0.04] px-3 py-2.5">
              <Database className="h-4 w-4 text-super-light/70" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[11px] font-semibold text-ink-200">Supabase · PostgreSQL</p>
                <p className="text-[10px] text-ink-400">RLS enforced · session secure</p>
              </div>
              <span className="h-2 w-2 rounded-full bg-emerald-400" />
            </div>
            <button
              onClick={async () => {
                await signOut()
                navigate('/login')
              }}
              className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-ink-300 transition-colors hover:bg-red-500/10 hover:text-red-300"
            >
              <LogOut className="h-[18px] w-[18px]" /> Sign out
            </button>
          </div>
        </aside>
        {mobileOpen && <div className="fixed inset-0 z-40 bg-ink-950/60 lg:hidden" onClick={() => setMobileOpen(false)} />}

        {/* Main column */}
        <div className="min-w-0 flex-1">
          <header className="sticky top-0 z-30 border-b border-super/10 bg-white/90 backdrop-blur">
            <div className="flex h-14 items-center justify-between gap-3 px-4 sm:px-6">
              <div className="flex items-center gap-3">
                <button onClick={() => setMobileOpen(true)} className="rounded-lg p-2 hover:bg-ink-100 lg:hidden" aria-label="Open menu">
                  <Menu className="h-5 w-5 text-ink-700" />
                </button>
                <span className="hidden items-center gap-1.5 rounded-full bg-super-softer px-3 py-1.5 text-xs font-bold text-super-dark sm:flex">
                  <ShieldCheck className="h-3.5 w-3.5" /> Super Admin · unrestricted
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Link
                  to="/"
                  className="hidden text-xs font-semibold text-ink-500 transition-colors hover:text-super sm:block"
                >
                  View storefront →
                </Link>
                <div className="relative">
                  <button
                    onClick={() => setUserMenuOpen((v) => !v)}
                    className="flex items-center gap-2 rounded-full py-1 pl-1 pr-2.5 transition-colors hover:bg-super-softer"
                  >
                    {profile?.avatar_url ? (
                      <img src={profile.avatar_url} alt="" className="h-8 w-8 rounded-full object-cover" />
                    ) : (
                      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-super to-super-dark text-xs font-bold text-white">
                        {initials(profile?.full_name)}
                      </span>
                    )}
                    <span className="hidden text-sm font-semibold text-ink-800 sm:block">
                      {profile?.full_name?.split(' ')[0] || 'Super Admin'}
                    </span>
                    <ChevronDown className="h-3.5 w-3.5 text-ink-400" />
                  </button>
                  {userMenuOpen && (
                    <div className="absolute right-0 top-full z-50 mt-2 w-52 overflow-hidden rounded-xl border border-ink-100 bg-white p-1.5 shadow-card animate-slide-down">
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
            <div className="mx-auto max-w-[1400px] animate-fade-in">
              <Outlet />
            </div>
          </main>
        </div>
      </div>
    </div>
  )
}
