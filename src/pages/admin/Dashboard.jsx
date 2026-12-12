import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  DollarSign,
  ShoppingCart,
  Package,
  PackageX,
  RotateCcw,
  LifeBuoy,
  ArrowRight,
  Plus,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  Sparkles,
} from 'lucide-react'
import {
  Card,
  CardHeader,
  PageHeader,
  StatCard,
  StatusBadge,
  SkeletonCard,
  Skeleton,
  LinkButton,
} from '../../components/ui'
import { adminService } from '../../services/adminService'
import { useAuth } from '../../context/AuthContext'
import { formatPrice, formatNumber, formatDate, cn } from '../../utils/format'
import { ORDER_STATUS_MAP, PAYMENT_STATUS_MAP } from '../../constants'

/** Admin command center — scoped stats, recent orders and an action checklist. */
export default function Dashboard() {
  const { profile } = useAuth()
  const adminId = profile?.role === 'admin' ? profile.id : null
  const [stats, setStats] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let alive = true
    adminService.getAdminStats(adminId).then(({ data }) => {
      if (!alive) return
      setStats(data || null)
      setLoading(false)
    })
    return () => {
      alive = false
    }
  }, [adminId])

  const actions = stats
    ? [
        {
          key: 'orders',
          label: 'Orders awaiting action',
          count: stats.pendingOrders,
          to: '/admin/orders',
          icon: ClipboardList,
          tone: 'bg-admin-softer text-admin',
        },
        {
          key: 'stock',
          label: 'Low stock products',
          count: stats.lowStock,
          to: '/admin/inventory',
          icon: PackageX,
          tone: 'bg-amber-50 text-amber-600',
        },
        {
          key: 'returns',
          label: 'Open return requests',
          count: stats.openReturns,
          to: '/admin/returns',
          icon: RotateCcw,
          tone: 'bg-violet-50 text-violet-600',
        },
        {
          key: 'tickets',
          label: 'Open support tickets',
          count: stats.openTickets,
          to: '/admin/support',
          icon: LifeBuoy,
          tone: 'bg-sky-50 text-sky-600',
        },
      ]
    : []
  const needsAction = actions.filter((a) => a.count > 0)

  return (
    <>
      <PageHeader
        title="Dashboard"
        description="Live snapshot of your storefront operations"
        actions={
          <LinkButton to="/admin/products/new" size="sm">
            <Plus className="h-4 w-4" /> New product
          </LinkButton>
        }
      />

      {/* Quick-create banner — only shown before the first product exists */}
      {!loading && stats && stats.products === 0 && (
        <Link
          to="/admin/products/new"
          className="group mb-6 flex flex-col gap-4 rounded-2xl bg-gradient-to-r from-admin-dark via-admin to-admin-dark p-6 text-white shadow-card transition-all hover:shadow-lg sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-center gap-4">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white/15 backdrop-blur">
              <Sparkles className="h-6 w-6" />
            </span>
            <div>
              <p className="font-display text-lg font-extrabold">Add your first product</p>
              <p className="mt-0.5 text-sm text-white/80">
                Your catalog is empty — publish a product to start selling on MT Aura.
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2.5 text-sm font-bold text-admin-dark transition-transform group-hover:translate-x-0.5">
            Create product <ArrowRight className="h-4 w-4" />
          </span>
        </Link>
      )}

      {/* KPI cards */}
      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <SkeletonCard key={i} />
          ))}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <StatCard title="Revenue" value={formatPrice(stats?.revenue)} sub="paid orders" icon={DollarSign} accent="indigo" />
          <StatCard
            title="Orders"
            value={formatNumber(stats?.orders)}
            sub={`${formatNumber(stats?.pendingOrders)} awaiting action`}
            icon={ShoppingCart}
            accent="blue"
          />
          <StatCard
            title="Products"
            value={formatNumber(stats?.products)}
            sub={`${formatNumber(stats?.activeProducts)} active`}
            icon={Package}
            accent="teal"
          />
          <StatCard title="Low stock" value={formatNumber(stats?.lowStock)} sub="restock soon" icon={PackageX} accent="amber" />
          <StatCard title="Open returns" value={formatNumber(stats?.openReturns)} sub="pending review" icon={RotateCcw} accent="purple" />
          <StatCard title="Open tickets" value={formatNumber(stats?.openTickets)} sub="support inbox" icon={LifeBuoy} accent="red" />
        </div>
      )}

      <div className="mt-6 grid gap-5 lg:grid-cols-3">
        {/* Recent orders */}
        <Card className="lg:col-span-2">
          <CardHeader
            title="Recent orders"
            subtitle="Latest activity across the platform"
            action={
              <LinkButton to="/admin/orders" variant="ghost" size="xs">
                View all <ArrowRight className="h-3.5 w-3.5" />
              </LinkButton>
            }
          />
          {loading ? (
            <div className="space-y-3 p-5">
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} className="h-10 w-full" />
              ))}
            </div>
          ) : (stats?.recentOrders || []).length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-ink-400">
              No orders yet — they will appear here as customers check out.
            </p>
          ) : (
            <ul className="divide-y divide-ink-50">
              {(stats?.recentOrders || []).map((o) => (
                <li key={o.id}>
                  <Link
                    to={`/admin/orders/${o.id}`}
                    className="flex items-center gap-3 px-5 py-3.5 transition-colors hover:bg-ink-50/70"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-ink-800">{o.order_number}</p>
                      <p className="truncate text-xs text-ink-400">
                        {o.customer?.full_name || 'Guest'} · {formatDate(o.created_at)}
                      </p>
                    </div>
                    <StatusBadge value={o.status} map={ORDER_STATUS_MAP} />
                    <span className="hidden sm:inline-flex">
                      <StatusBadge value={o.payment_status} map={PAYMENT_STATUS_MAP} />
                    </span>
                    <span className="w-24 text-right text-sm font-bold text-ink-900">{formatPrice(o.total)}</span>
                    <ChevronRight className="h-4 w-4 shrink-0 text-ink-300" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>

        {/* Action needed */}
        <Card>
          <CardHeader title="Action needed" subtitle="Things that need your attention" />
          <div className="p-5">
            {loading ? (
              <div className="space-y-3">
                {Array.from({ length: 4 }).map((_, i) => (
                  <Skeleton key={i} className="h-14 w-full rounded-xl" />
                ))}
              </div>
            ) : needsAction.length === 0 ? (
              <div className="flex flex-col items-center rounded-xl bg-emerald-50 py-8 text-center">
                <span className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100">
                  <CheckCircle2 className="h-6 w-6 text-emerald-600" />
                </span>
                <p className="mt-3 font-bold text-emerald-700">All clear</p>
                <p className="mt-1 text-xs text-emerald-600/80">Nothing needs your attention right now.</p>
              </div>
            ) : (
              <ul className="space-y-2.5">
                {needsAction.map((a) => (
                  <li key={a.key}>
                    <Link
                      to={a.to}
                      className="group flex items-center gap-3 rounded-xl border border-ink-100 p-3 transition-all hover:border-admin/40 hover:bg-admin-softer"
                    >
                      <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-lg', a.tone)}>
                        <a.icon className="h-[18px] w-[18px]" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-semibold text-ink-800">{a.label}</span>
                        <span className="block text-xs text-ink-400">
                          {a.count} {a.count === 1 ? 'item' : 'items'} pending
                        </span>
                      </span>
                      <ChevronRight className="h-4 w-4 shrink-0 text-ink-300 transition-all group-hover:translate-x-0.5 group-hover:text-admin" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>
      </div>
    </>
  )
}
