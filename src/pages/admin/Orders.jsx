import { useCallback, useEffect, useState } from 'react'
import { Search, Eye } from 'lucide-react'
import {
  Card,
  PageHeader,
  DataTable,
  Pagination,
  Tabs,
  Input,
  Select,
  LinkButton,
  StatusBadge,
} from '../../components/ui'
import { adminService } from '../../services/adminService'
import { useToast } from '../../context/ToastContext'
import { formatPrice, formatDate } from '../../utils/format'
import {
  ORDER_STATUSES,
  ORDER_STATUS_MAP,
  PAYMENT_STATUSES,
  PAYMENT_STATUS_MAP,
  PAYMENT_METHOD_MAP,
} from '../../constants'

const PER_PAGE = 10

/** Platform-wide order list for admins with status tabs and payment filters. */
export default function Orders() {
  const toast = useToast()

  const [tab, setTab] = useState('')
  const [paymentStatus, setPaymentStatus] = useState('')
  const [search, setSearch] = useState('')
  const [debounced, setDebounced] = useState('')
  const [page, setPage] = useState(1)
  const [items, setItems] = useState([])
  const [total, setTotal] = useState(0)
  const [pages, setPages] = useState(1)
  const [loading, setLoading] = useState(true)
  const [counts, setCounts] = useState({ all: 0 })

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 400)
    return () => clearTimeout(t)
  }, [search])

  useEffect(() => {
    setPage(1)
  }, [tab, paymentStatus, debounced])

  const load = useCallback(async () => {
    setLoading(true)
    const res = await adminService.listOrders({
      page,
      perPage: PER_PAGE,
      status: tab,
      paymentStatus,
      search: debounced,
    })
    setItems(res.items || [])
    setTotal(res.total || 0)
    setPages(res.pages || 1)
    if (res.error) toast.error(res.error)
    setLoading(false)
  }, [page, tab, paymentStatus, debounced, toast])

  useEffect(() => {
    load()
  }, [load])

  // Status tab counts — parallel count queries on mount (orders are platform-wide)
  useEffect(() => {
    let alive = true
    ;(async () => {
      const all = await adminService.listOrders({ page: 1, perPage: 1 })
      const per = await Promise.all(
        ORDER_STATUSES.map((s) => adminService.listOrders({ page: 1, perPage: 1, status: s.value }))
      )
      if (!alive) return
      const c = { all: all.total || 0 }
      ORDER_STATUSES.forEach((s, i) => {
        c[s.value] = per[i].total || 0
      })
      setCounts(c)
    })()
    return () => {
      alive = false
    }
  }, [])

  const columns = [
    {
      key: 'order',
      label: 'Order',
      render: (o) => (
        <div>
          <p className="font-bold text-ink-800">{o.order_number}</p>
          <p className="text-xs text-ink-400">{formatDate(o.created_at)}</p>
        </div>
      ),
    },
    {
      key: 'customer',
      label: 'Customer',
      render: (o) => {
        const guest = o.placed_via === 'guest'
        const name = o.customer?.full_name || o.shipping_address?.full_name || (guest ? 'Guest order' : '—')
        return (
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 truncate font-medium text-ink-700">
              <span className="truncate">{name}</span>
              {guest && (
                <span className="shrink-0 rounded-full bg-amber-50 px-1.5 py-0.5 text-[9px] font-bold text-amber-700 ring-1 ring-amber-200">
                  GUEST
                </span>
              )}
            </p>
            <p className="truncate text-xs text-ink-400">
              {o.customer?.email || (guest ? o.guest_phone || o.shipping_address?.phone || 'no contact on file' : '—')}
            </p>
          </div>
        )
      },
    },
    {
      key: 'payment',
      label: 'Payment',
      render: (o) => (
        <div>
          <StatusBadge value={o.payment_status} map={PAYMENT_STATUS_MAP} />
          <p className="mt-1 text-xs text-ink-400">{PAYMENT_METHOD_MAP[o.payment_method] || o.payment_method || '—'}</p>
        </div>
      ),
    },
    {
      key: 'status',
      label: 'Status',
      render: (o) => <StatusBadge value={o.status} map={ORDER_STATUS_MAP} />,
    },
    {
      key: 'total',
      label: 'Total',
      align: 'right',
      render: (o) => <span className="font-bold text-ink-900">{formatPrice(o.total)}</span>,
    },
    {
      key: 'actions',
      label: 'Actions',
      align: 'right',
      render: (o) => (
        <LinkButton to={`/admin/orders/${o.id}`} variant="outline" size="sm">
          <Eye className="h-3.5 w-3.5" /> View
        </LinkButton>
      ),
    },
  ]

  return (
    <>
      <PageHeader title="Orders" description="Every order placed on MT Aura, platform-wide." />

      <Card className="overflow-hidden">
        {/* Status tabs */}
        <div className="px-4 pt-2">
          <Tabs
            accent="admin"
            tabs={[
              { key: '', label: 'All', count: counts.all ?? 0 },
              ...ORDER_STATUSES.map((s) => ({ key: s.value, label: s.label, count: counts[s.value] ?? 0 })),
            ]}
            active={tab}
            onChange={(k) => setTab(k)}
          />
        </div>

        {/* Filters */}
        <div className="grid gap-3 border-b border-ink-100 p-4 sm:grid-cols-[1fr,200px]">
          <Input
            type="search"
            placeholder="Search by order number…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            leftIcon={Search}
          />
          <Select
            value={paymentStatus}
            onChange={(e) => setPaymentStatus(e.target.value)}
            options={PAYMENT_STATUSES}
            placeholder="All payment statuses"
            aria-label="Filter by payment status"
          />
        </div>

        <DataTable
          columns={columns}
          data={items}
          loading={loading}
          rowKey="id"
          emptyTitle="No orders found"
          emptyDescription={
            debounced || tab || paymentStatus
              ? 'Try a different status, payment filter or search term.'
              : 'Orders will appear here as soon as customers check out.'
          }
        />
        <div className="border-t border-ink-100 px-4">
          <Pagination page={page} pages={pages} total={total} onChange={setPage} itemLabel="orders" />
        </div>
      </Card>
    </>
  )
}
