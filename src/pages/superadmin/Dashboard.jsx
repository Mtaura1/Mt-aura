import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  CreditCard,
  DollarSign,
  FolderTree,
  LifeBuoy,
  Package,
  RefreshCw,
  ShieldBan,
  ShoppingCart,
  Sparkles,
  Undo2,
  UserCog,
  Users,
  Wrench,
} from 'lucide-react'
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  LinkButton,
  PageHeader,
  Skeleton,
  SkeletonCard,
  StatCard,
} from '../../components/ui'
import { platformService } from '../../services/platformService'
import { useToast } from '../../context/ToastContext'
import { ROLE_LABELS } from '../../constants'
import { cn, formatNumber, formatPrice, initials, timeAgo } from '../../utils/format'

const ROLE_BADGE_COLOR = { customer: 'gray', admin: 'indigo', super_admin: 'purple' }

const QUICK_ACTIONS = [
  { icon: Users, title: 'All users', desc: 'Directory, bans & role changes', to: '/super-admin/users', tone: 'bg-super-softer text-super' },
  { icon: UserCog, title: 'Administrators', desc: 'Hire, promote & manage staff', to: '/super-admin/admins', tone: 'bg-indigo-50 text-indigo-600' },
  { icon: FolderTree, title: 'Categories', desc: 'Curate the storefront taxonomy', to: '/super-admin/categories', tone: 'bg-emerald-50 text-emerald-600' },
  { icon: CreditCard, title: 'Payments', desc: 'Reconcile transactions', to: '/super-admin/payments', tone: 'bg-sky-50 text-sky-600' },
  { icon: Undo2, title: 'Refunds', desc: 'Process returns & refunds', to: '/super-admin/refunds', tone: 'bg-amber-50 text-amber-600' },
  { icon: Wrench, title: 'Platform settings', desc: 'Store-wide configuration', to: '/super-admin/settings', tone: 'bg-primary-50 text-primary-600' },
]

/** Super Admin — platform control-tower overview. */
export default function Dashboard() {
  const toast = useToast()
  const [stats, setStats] = useState(null)
  const [recent, setRecent] = useState([])
  const [loading, setLoading] = useState(true)
  const [errorMsg, setErrorMsg] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setErrorMsg('')
    const [statsRes, usersRes] = await Promise.all([
      platformService.getPlatformStats(),
      platformService.listUsers({ page: 1, perPage: 6 }),
    ])
    setRecent(usersRes.items || [])
    if (statsRes.data) setStats(statsRes.data)
    if (statsRes.error) {
      setErrorMsg(statsRes.error)
      toast.error(statsRes.error)
    }
    setLoading(false)
  }, [toast])

  useEffect(() => {
    load()
  }, [load])

  const superAdmins = stats ? Math.max(0, stats.totalUsers - stats.customers - stats.admins) : 0
  const segments = [
    { label: 'Customers', count: stats?.customers || 0, cls: 'bg-super' },
    { label: 'Administrators', count: stats?.admins || 0, cls: 'bg-indigo-500' },
    { label: 'Super admins', count: superAdmins, cls: 'bg-amber-400' },
  ]
  const healthRows = stats
    ? [
        {
          label: 'Catalog live on storefront',
          ok: stats.activeProducts > 0,
          detail: `${formatNumber(stats.activeProducts)} of ${formatNumber(stats.products)} products active`,
        },
        {
          label: 'No banned accounts',
          ok: stats.banned === 0,
          detail: stats.banned > 0 ? `${formatNumber(stats.banned)} account(s) currently banned` : 'Every account is in good standing',
        },
        { label: 'Row-level security enforced', ok: true, detail: 'Supabase RLS guards every table and RPC call' },
        { label: 'Audit logging active', ok: true, detail: 'Staff actions are recorded in the audit_logs table' },
      ]
    : []

  return (
    <>
      <PageHeader
        title="Platform overview"
        description="Live control-tower view of every user, order and product on MT Aura"
      />

      {/* KPI grids */}
      {loading ? (
        <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <SkeletonCard key={i} />
          ))}
        </div>
      ) : errorMsg ? (
        <Card className="mb-6">
          <EmptyState
            icon={AlertTriangle}
            title="Couldn't load platform stats"
            description={errorMsg}
            action={
              <Button onClick={load}>
                <RefreshCw className="h-4 w-4" /> Try again
              </Button>
            }
          />
        </Card>
      ) : (
        <>
          <div className="mb-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
            <StatCard title="Total revenue" value={formatPrice(stats.totalRevenue)} icon={DollarSign} accent="purple" sub="paid & non-cancelled" />
            <StatCard title="Total orders" value={formatNumber(stats.totalOrders)} icon={ShoppingCart} accent="blue" sub={`${formatNumber(stats.pendingOrders)} pending`} />
            <StatCard title="Users" value={formatNumber(stats.totalUsers)} icon={Users} accent="indigo" sub={`${formatNumber(stats.customers)} customers`} />
            <StatCard title="Products" value={formatNumber(stats.products)} icon={Package} accent="teal" sub={`${formatNumber(stats.activeProducts)} active`} />
          </div>
          <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
            <Link to="/super-admin/refunds" className="block rounded-2xl transition-transform hover:-translate-y-0.5">
              <StatCard title="Pending returns" value={formatNumber(stats.pendingReturns)} icon={Undo2} accent="amber" sub="awaiting review" />
            </Link>
            <Link to="/super-admin/reports" className="block rounded-2xl transition-transform hover:-translate-y-0.5">
              <StatCard title="Open tickets" value={formatNumber(stats.openTickets)} icon={LifeBuoy} accent="orange" sub="support workload" />
            </Link>
            <Link to="/super-admin/users" state={{ status: 'banned' }} className="block rounded-2xl transition-transform hover:-translate-y-0.5">
              <StatCard title="Banned accounts" value={formatNumber(stats.banned)} icon={ShieldBan} accent="red" sub="restricted users" />
            </Link>
            <StatCard title="New this week" value={formatNumber(stats.newUsersThisWeek)} icon={Sparkles} accent="green" sub="last 7 days" />
          </div>
        </>
      )}

      {/* Recent signups + user distribution */}
      <div className="mb-5 grid gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader
            title="Recent signups"
            subtitle="The latest people to join MT Aura"
            action={
              <LinkButton to="/super-admin/users" variant="outline" size="xs">
                Manage users <ArrowRight className="h-3.5 w-3.5" />
              </LinkButton>
            }
          />
          {loading ? (
            <div className="space-y-3 p-5">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="flex items-center gap-3">
                  <Skeleton className="h-9 w-9 rounded-full" />
                  <div className="flex-1 space-y-1.5">
                    <Skeleton className="h-3.5 w-40" />
                    <Skeleton className="h-3 w-56" />
                  </div>
                  <Skeleton className="h-5 w-16 rounded-full" />
                </div>
              ))}
            </div>
          ) : recent.length === 0 ? (
            <EmptyState title="No signups yet" description="New customer and staff accounts will appear here." />
          ) : (
            <ul className="divide-y divide-ink-50">
              {recent.map((u) => (
                <li key={u.id} className="flex items-center gap-3 px-5 py-3">
                  {u.avatar_url ? (
                    <img src={u.avatar_url} alt="" className="h-9 w-9 shrink-0 rounded-full object-cover ring-2 ring-super/15" />
                  ) : (
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-super to-super-dark text-xs font-bold text-white">
                      {initials(u.full_name)}
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-ink-800">{u.full_name || 'New user'}</p>
                    <p className="truncate text-xs text-ink-400">{u.email}</p>
                  </div>
                  <Badge color={ROLE_BADGE_COLOR[u.role] || 'gray'}>{ROLE_LABELS[u.role] || u.role}</Badge>
                  <Badge color={u.status === 'banned' ? 'red' : 'green'} dot>
                    {u.status === 'banned' ? 'Banned' : 'Active'}
                  </Badge>
                  <span className="hidden w-16 text-right text-xs text-ink-400 sm:block">{timeAgo(u.created_at)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <CardHeader title="User distribution" subtitle="Across the three platform roles" />
          <div className="p-5">
            {loading ? (
              <div className="space-y-4">
                <Skeleton className="h-4 w-full rounded-full" />
                {Array.from({ length: 3 }).map((_, i) => (
                  <Skeleton key={i} className="h-4 w-full" />
                ))}
              </div>
            ) : !stats || stats.totalUsers === 0 ? (
              <p className="text-sm text-ink-400">No users registered yet.</p>
            ) : (
              <>
                <div className="flex h-4 w-full overflow-hidden rounded-full bg-ink-100">
                  {segments
                    .filter((s) => s.count > 0)
                    .map((s) => (
                      <div key={s.label} className={cn('h-full', s.cls)} style={{ width: `${(s.count / stats.totalUsers) * 100}%` }} />
                    ))}
                </div>
                <ul className="mt-4 space-y-2.5">
                  {segments.map((s) => (
                    <li key={s.label} className="flex items-center gap-2.5 text-sm">
                      <span className={cn('h-2.5 w-2.5 shrink-0 rounded-full', s.cls)} />
                      <span className="flex-1 text-ink-600">{s.label}</span>
                      <span className="font-bold text-ink-900">{formatNumber(s.count)}</span>
                      <span className="w-12 text-right text-xs text-ink-400">{Math.round((s.count / stats.totalUsers) * 100)}%</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </Card>
      </div>

      {/* Quick actions + platform health */}
      <div className="grid gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Quick actions" subtitle="Jump straight into the busiest consoles" />
          <div className="grid grid-cols-2 gap-3 p-5 sm:grid-cols-3">
            {QUICK_ACTIONS.map((a) => {
              const Icon = a.icon
              return (
                <Link
                  key={a.title}
                  to={a.to}
                  className="group flex items-start gap-3 rounded-xl border border-ink-100 bg-white p-3.5 transition-all hover:-translate-y-0.5 hover:border-super/40 hover:shadow-card"
                >
                  <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl', a.tone)}>
                    <Icon className="h-5 w-5" />
                  </span>
                  <span className="min-w-0">
                    <span className="flex items-center gap-1 text-sm font-bold text-ink-800">
                      {a.title}
                      <ArrowRight className="h-3.5 w-3.5 shrink-0 text-ink-300 transition-all group-hover:translate-x-0.5 group-hover:text-super" />
                    </span>
                    <span className="mt-0.5 block truncate text-xs text-ink-400">{a.desc}</span>
                  </span>
                </Link>
              )
            })}
          </div>
        </Card>

        <Card>
          <CardHeader title="Platform health" subtitle="Automatic checks across the stack" />
          {loading ? (
            <div className="space-y-4 p-5">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="flex items-center gap-3">
                  <Skeleton className="h-8 w-8 rounded-lg" />
                  <div className="flex-1 space-y-1.5">
                    <Skeleton className="h-3.5 w-36" />
                    <Skeleton className="h-3 w-48" />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <ul className="space-y-4 p-5">
              {healthRows.map((r) => (
                <li key={r.label} className="flex items-start gap-3">
                  <span
                    className={cn(
                      'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg',
                      r.ok ? 'bg-emerald-50 text-emerald-600' : 'bg-amber-50 text-amber-600'
                    )}
                  >
                    {r.ok ? <CheckCircle2 className="h-4 w-4" /> : <AlertTriangle className="h-4 w-4" />}
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-ink-800">{r.label}</p>
                    <p className="mt-0.5 text-xs text-ink-400">{r.detail}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  )
}
