import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ShoppingBag, Truck, Heart, Bell, ChevronRight, ArrowRight, PackageSearch,
  ShoppingCart, Store, LifeBuoy,
} from 'lucide-react'
import { Card, CardHeader, StatCard, Skeleton, LinkButton, EmptyState, StatusBadge } from '../../components/ui'
import { useAuth } from '../../context/AuthContext'
import { useWishlist } from '../../context/WishlistContext'
import { shopService } from '../../services/shopService'
import { freeShippingLabel, useSiteSettings } from '../../hooks/useSiteSettings'
import { formatDate, formatPrice } from '../../utils/format'
import { ORDER_STATUS_MAP } from '../../constants'

const TO_RECEIVE_STATUSES = ['pending', 'confirmed', 'processing', 'shipped']

const QUICK_ACTIONS = [
  { icon: PackageSearch, title: 'Track orders', desc: 'Follow every delivery in real time', to: '/account/orders' },
  { icon: ShoppingCart, title: 'Checkout cart', desc: 'Review your bag and place the order', to: '/cart' },
  { icon: Store, title: 'Explore products', desc: 'Fresh arrivals from curated sellers', to: '/products' },
  { icon: LifeBuoy, title: 'Contact support', desc: 'We reply fast — usually within hours', to: '/account/support' },
]

function greetingFor(hour) {
  if (hour < 12) return 'Good morning'
  if (hour < 18) return 'Good afternoon'
  return 'Good evening'
}

const itemCount = (order) => order?.items?.[0]?.count ?? 0

export default function Dashboard() {
  const freeShipRs = freeShippingLabel(useSiteSettings())
  const { user, profile } = useAuth()
  const { count: wishlistCount, loading: wishlistLoading } = useWishlist()
  const [orders, setOrders] = useState([])
  const [unread, setUnread] = useState(0)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!user?.id) return
    let mounted = true
    ;(async () => {
      setLoading(true)
      const res = await shopService.listMyOrders(user.id, { perPage: 100 })
      if (!mounted) return
      if (res.error) console.warn(res.error)
      setOrders(res.items || [])
      const unreadCount = await shopService.unreadNotificationCount(user.id)
      if (!mounted) return
      setUnread(unreadCount)
      setLoading(false)
    })()
    return () => {
      mounted = false
    }
  }, [user?.id])

  const toReceive = orders.filter((o) => TO_RECEIVE_STATUSES.includes(o.status)).length
  const recent = orders.slice(0, 5)
  const firstName = (profile?.full_name || 'Shopper').split(' ')[0]
  const today = new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  })

  return (
    <div className="space-y-6">
      {/* Greeting */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-semibold text-customer-dark">{today}</p>
          <h1 className="mt-1 font-display text-2xl font-extrabold tracking-tight text-ink-900 sm:text-3xl">
            {greetingFor(new Date().getHours())}, {firstName}
          </h1>
          <p className="mt-1 text-sm text-ink-500">Here is what is happening with your MT Aura account.</p>
        </div>
        <LinkButton to="/products" variant="outline" size="sm">
          Browse marketplace
        </LinkButton>
      </div>

      {/* KPI cards */}
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <StatCard title="Total orders" value={orders.length} icon={ShoppingBag} accent="teal" loading={loading} sub="all time" />
        <StatCard title="To receive" value={toReceive} icon={Truck} accent="blue" loading={loading} sub="on the way" />
        <StatCard
          title="Wishlist items"
          value={wishlistCount}
          icon={Heart}
          accent="red"
          loading={loading || wishlistLoading}
          sub="saved for later"
        />
        <StatCard title="Unread notifications" value={unread} icon={Bell} accent="amber" loading={loading} sub="waiting for you" />
      </div>

      {/* Recent orders */}
      <Card>
        <CardHeader
          title="Recent orders"
          subtitle="Your 5 most recent purchases"
          action={
            <Link to="/account/orders" className="whitespace-nowrap text-sm font-bold text-customer-dark hover:underline">
              View all
            </Link>
          }
        />
        {loading ? (
          <div className="space-y-3 p-5">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-12 w-full rounded-xl" />
            ))}
          </div>
        ) : recent.length === 0 ? (
          <EmptyState
            icon={ShoppingBag}
            title="No orders yet"
            description="When you place your first order it will show up right here."
            action={
              <Link
                to="/products"
                className="inline-flex items-center gap-2 rounded-xl bg-customer px-5 py-2.5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-customer-dark"
              >
                Start shopping <ArrowRight className="h-4 w-4" />
              </Link>
            }
          />
        ) : (
          <ul className="divide-y divide-ink-100">
            {recent.map((o) => (
              <li key={o.id}>
                <Link
                  to={`/account/orders/${o.id}`}
                  className="flex items-center gap-3 px-5 py-3.5 transition-colors hover:bg-customer-softer/60"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-ink-800">{o.order_number}</p>
                    <p className="mt-0.5 text-xs text-ink-400">
                      Placed {formatDate(o.created_at)} · {itemCount(o)} item{itemCount(o) === 1 ? '' : 's'}
                    </p>
                  </div>
                  <span className="hidden font-display text-sm font-extrabold text-ink-900 sm:block">
                    {formatPrice(o.total)}
                  </span>
                  <StatusBadge value={o.status} map={ORDER_STATUS_MAP} />
                  <ChevronRight className="h-4 w-4 shrink-0 text-ink-300" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {/* Quick actions */}
      <div>
        <h2 className="mb-3 font-display text-base font-bold text-ink-900">Quick actions</h2>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {QUICK_ACTIONS.map((action) => (
            <Link key={action.to} to={action.to} className="group">
              <Card hover className="flex h-full items-start gap-3 p-4">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-customer-softer text-customer-dark">
                  <action.icon className="h-5 w-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1.5 text-sm font-bold text-ink-800 group-hover:text-customer-dark">
                    {action.title}
                    <ArrowRight className="h-3.5 w-3.5 text-ink-300 transition-transform group-hover:translate-x-0.5 group-hover:text-customer" />
                  </p>
                  <p className="mt-0.5 text-xs leading-relaxed text-ink-500">{action.desc}</p>
                </div>
              </Card>
            </Link>
          ))}
        </div>
      </div>

      {/* Continue shopping CTA band */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-customer-dark to-customer-darker p-6 text-white sm:p-8">
        <ShoppingBag className="pointer-events-none absolute -right-6 -top-8 h-44 w-44 text-white/5" />
        <h3 className="font-display text-xl font-extrabold sm:text-2xl">Continue shopping</h3>
        <p className="mt-1.5 max-w-lg text-sm leading-relaxed text-customer-light/90">
          Thousands of curated products are waiting. Free shipping on orders over {freeShipRs} — and returns are
          always painless.
        </p>
        <Link
          to="/products"
          className="mt-5 inline-flex items-center gap-2 rounded-xl bg-white px-5 py-2.5 text-sm font-bold text-customer-dark shadow-sm transition-transform hover:scale-[1.02]"
        >
          Browse marketplace <ArrowRight className="h-4 w-4" />
        </Link>
      </div>
    </div>
  )
}
