import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Package, Search, ShoppingBag } from 'lucide-react'
import {
  Button, Card, ConfirmDialog, EmptyState, LinkButton, PageHeader, Pagination,
  Skeleton, StatusBadge, Tabs,
} from '../../components/ui'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { shopService } from '../../services/shopService'
import { supabase, getErrorMessage } from '../../lib/supabase'
import { formatDate, formatPrice } from '../../utils/format'
import { ORDER_STATUS_MAP, PAYMENT_STATUS_MAP } from '../../constants'

const PER_PAGE = 5
const TO_RECEIVE_STATUSES = ['confirmed', 'processing', 'shipped']
const CANCELLABLE = ['pending', 'confirmed']

const TABS = [
  { key: 'all', label: 'All' },
  { key: 'pending', label: 'Pending' },
  { key: 'to_receive', label: 'To receive' },
  { key: 'delivered', label: 'Delivered' },
  { key: 'cancelled', label: 'Cancelled' },
]

const STATUS_PARAM = { all: '', pending: 'pending', delivered: 'delivered', cancelled: 'cancelled' }

/** The service filters by a single status; "to receive" spans three, so it gets a dedicated query. */
async function listToReceive(userId, page) {
  try {
    const { data, count, error } = await supabase
      .from('orders')
      .select('*, items:order_items(count)', { count: 'exact' })
      .eq('customer_id', userId)
      .in('status', TO_RECEIVE_STATUSES)
      .order('created_at', { ascending: false })
      .range((page - 1) * PER_PAGE, page * PER_PAGE - 1)
    if (error) throw error
    return {
      items: data || [],
      total: count || 0,
      pages: Math.max(1, Math.ceil((count || 0) / PER_PAGE)),
    }
  } catch (error) {
    return { items: [], total: 0, pages: 1, error: getErrorMessage(error) }
  }
}

/** listMyOrders returns only an item count — fetch line thumbnails for the visible page. */
async function attachLines(list) {
  const ids = list.map((o) => o.id)
  if (ids.length === 0) return list
  try {
    const { data: lines, error } = await supabase
      .from('order_items')
      .select('order_id, product_name, quantity, product:products(id, slug, images)')
      .in('order_id', ids)
    if (error || !Array.isArray(lines)) return list
    const byOrder = {}
    for (const line of lines) {
      ;(byOrder[line.order_id] = byOrder[line.order_id] || []).push(line)
    }
    return list.map((o) => ({ ...o, lines: byOrder[o.id] || [] }))
  } catch {
    return list
  }
}

const itemCount = (o) => o?.items?.[0]?.count ?? o?.lines?.length ?? 0

export default function Orders() {
  const { user } = useAuth()
  const toast = useToast()
  const [tab, setTab] = useState('all')
  const [page, setPage] = useState(1)
  const [orders, setOrders] = useState([])
  const [total, setTotal] = useState(0)
  const [pages, setPages] = useState(1)
  const [loading, setLoading] = useState(true)
  const [refreshKey, setRefreshKey] = useState(0)

  const [cancelTarget, setCancelTarget] = useState(null)
  const [cancelling, setCancelling] = useState(false)

  useEffect(() => {
    if (!user?.id) return
    let mounted = true
    setLoading(true)
    ;(async () => {
      const res =
        tab === 'to_receive'
          ? await listToReceive(user.id, page)
          : await shopService.listMyOrders(user.id, {
              page,
              perPage: PER_PAGE,
              status: STATUS_PARAM[tab] || '',
            })
      if (!mounted) return
      if (res.error) toast.error(res.error)
      const list = await attachLines(res.items || [])
      if (!mounted) return
      setOrders(list)
      setTotal(res.total || 0)
      setPages(res.pages || 1)
      setLoading(false)
    })()
    return () => {
      mounted = false
    }
  }, [user?.id, tab, page, refreshKey]) // eslint-disable-line react-hooks/exhaustive-deps

  const changeTab = (key) => {
    setTab(key)
    setPage(1)
  }

  const confirmCancel = async () => {
    if (!cancelTarget) return
    setCancelling(true)
    const res = await shopService.cancelMyOrder(cancelTarget.id)
    setCancelling(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success(`Order ${cancelTarget.order_number} cancelled`)
    setCancelTarget(null)
    setRefreshKey((k) => k + 1)
  }

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title="My Orders" description="Track purchases, view details and manage recent orders." />

      <Tabs tabs={TABS} active={tab} onChange={changeTab} accent="customer" className="mb-5" />

      {loading ? (
        <div className="space-y-4">
          {[0, 1, 2].map((i) => (
            <Card key={i} className="p-5">
              <Skeleton className="h-5 w-44" />
              <Skeleton className="mt-4 h-12 w-full rounded-xl" />
              <Skeleton className="mt-4 h-9 w-52" />
            </Card>
          ))}
        </div>
      ) : orders.length === 0 ? (
        <Card>
          {tab === 'all' ? (
            <EmptyState
              icon={ShoppingBag}
              title="No orders yet"
              description="Your order history is empty — discover thousands of curated products on the marketplace."
              action={
                <LinkButton to="/products" variant="primary" size="md">
                  Start shopping
                </LinkButton>
              }
            />
          ) : (
            <EmptyState
              icon={Search}
              title="Nothing in this filter"
              description="No orders match the selected status. Try a different filter."
            />
          )}
        </Card>
      ) : (
        <>
          <div className="space-y-4">
            {orders.map((o) => {
              const lines = o.lines || []
              const count = itemCount(o)
              return (
                <Card key={o.id} className="overflow-hidden">
                  {/* Header row */}
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-ink-100 px-5 py-3.5">
                    <Link
                      to={`/account/orders/${o.id}`}
                      className="font-display text-sm font-bold text-ink-900 hover:text-customer-dark"
                    >
                      {o.order_number}
                    </Link>
                    <span className="text-xs text-ink-400">Placed {formatDate(o.created_at)}</span>
                    <span className="ml-auto flex flex-wrap items-center gap-2">
                      <StatusBadge value={o.status} map={ORDER_STATUS_MAP} />
                      <StatusBadge value={o.payment_status} map={PAYMENT_STATUS_MAP} />
                    </span>
                  </div>

                  {/* Thumbnails + total + actions */}
                  <div className="flex flex-wrap items-center gap-3 px-5 py-4">
                    {lines.length > 0 ? (
                      <div className="flex items-center">
                        {lines.slice(0, 4).map((l, i) => (
                          <img
                            key={i}
                            src={
                              l.product?.images?.[0] ||
                              `https://picsum.photos/seed/${encodeURIComponent(l.product_name || 'mt-aura')}/96/96`
                            }
                            alt={l.product_name}
                            loading="lazy"
                            className="h-11 w-11 rounded-lg border-2 border-white object-cover shadow-sm"
                          />
                        ))}
                        {lines.length > 4 && (
                          <span className="ml-1.5 text-xs font-bold text-ink-400">
                            +{lines.length - 4} more
                          </span>
                        )}
                      </div>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-ink-100 px-2.5 py-1 text-xs font-semibold text-ink-500">
                        <Package className="h-3.5 w-3.5" /> {count} item{count === 1 ? '' : 's'}
                      </span>
                    )}

                    <div className="ml-auto flex flex-wrap items-center gap-3">
                      <span className="font-display text-lg font-extrabold text-ink-900">
                        {formatPrice(o.total)}
                      </span>
                      <div className="flex items-center gap-2">
                        {CANCELLABLE.includes(o.status) && (
                          <Button
                            size="xs"
                            variant="ghost"
                            className="!text-red-600 hover:!bg-red-50"
                            onClick={() => setCancelTarget(o)}
                          >
                            Cancel order
                          </Button>
                        )}
                        <LinkButton to={`/account/orders/${o.id}`} size="xs" variant="outline">
                          View details
                        </LinkButton>
                      </div>
                    </div>
                  </div>
                </Card>
              )
            })}
          </div>

          <Pagination page={page} pages={pages} total={total} onChange={setPage} itemLabel="orders" />
        </>
      )}

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        onConfirm={confirmCancel}
        loading={cancelling}
        title="Cancel this order?"
        message={
          cancelTarget
            ? `Order ${cancelTarget.order_number} will be cancelled. This cannot be undone — any pending payment will be voided.`
            : ''
        }
        confirmText="Yes, cancel order"
      />
    </div>
  )
}
