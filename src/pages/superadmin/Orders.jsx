import { useCallback, useEffect, useState } from 'react'
import { Eye, MapPin, Package, Receipt, RefreshCw, Search, User } from 'lucide-react'
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  DataTable,
  EmptyState,
  Field,
  Input,
  Modal,
  PageHeader,
  Pagination,
  Select,
  Spinner,
  StatusBadge,
} from '../../components/ui'
import { adminService } from '../../services/adminService'
import { useToast } from '../../context/ToastContext'
import {
  ORDER_STATUSES,
  ORDER_STATUS_MAP,
  PAYMENT_METHOD_MAP,
  PAYMENT_STATUSES,
  PAYMENT_STATUS_MAP,
} from '../../constants'
import { formatDateTime, formatNumber, formatPrice, initials } from '../../utils/format'

const PER_PAGE = 10

const ADDR_FIELDS = [
  ['full_name', 'Name'],
  ['line1', 'Address line 1'],
  ['line2', 'Address line 2'],
  ['street', 'Street'],
  ['city', 'City'],
  ['state', 'State / region'],
  ['postal_code', 'Postal code'],
  ['zip', 'Postal code'],
  ['country', 'Country'],
  ['phone', 'Phone'],
]

const methodLabel = (m) => PAYMENT_METHOD_MAP[m] || (m ? String(m).replace(/_/g, ' ') : '—')

/** Super Admin — every order on the platform with inline inspection. */
export default function Orders() {
  const toast = useToast()

  // Filters
  const [search, setSearch] = useState('')
  const [debounced, setDebounced] = useState('')
  const [status, setStatus] = useState('')
  const [paymentStatus, setPaymentStatus] = useState('')
  const [page, setPage] = useState(1)

  const [items, setItems] = useState([])
  const [total, setTotal] = useState(0)
  const [pages, setPages] = useState(1)
  const [loading, setLoading] = useState(true)

  // Inspect modal
  const [inspectOrder, setInspectOrder] = useState(null)
  const [detail, setDetail] = useState(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [detailTick, setDetailTick] = useState(0)

  // Status / payment change flows
  const [pendingStatus, setPendingStatus] = useState(null) // { value }
  const [statusSaving, setStatusSaving] = useState(false)
  const [pendingPayment, setPendingPayment] = useState(null) // { value }
  const [paymentSaving, setPaymentSaving] = useState(false)

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 400)
    return () => clearTimeout(t)
  }, [search])

  useEffect(() => {
    setPage(1)
  }, [debounced, status, paymentStatus])

  const load = useCallback(async () => {
    setLoading(true)
    const res = await adminService.listOrders({
      page,
      perPage: PER_PAGE,
      status,
      paymentStatus,
      search: debounced,
    })
    setItems(res.items || [])
    setTotal(res.total || 0)
    setPages(res.pages || 1)
    if (res.error) toast.error(res.error)
    setLoading(false)
  }, [page, debounced, status, paymentStatus, toast])

  useEffect(() => {
    load()
  }, [load])

  // Load order detail whenever the inspect modal targets an order
  useEffect(() => {
    if (!inspectOrder) return
    let alive = true
    setDetailLoading(true)
    adminService.getOrderDetail(inspectOrder.id).then((res) => {
      if (!alive) return
      setDetailLoading(false)
      if (res.error) {
        toast.error(res.error)
        setDetail(null)
      } else {
        setDetail(res.data)
      }
    })
    return () => {
      alive = false
    }
  }, [inspectOrder, detailTick, toast])

  const openInspect = (order) => {
    setInspectOrder(order)
    setDetail(null)
    setDetailTick((t) => t + 1)
  }

  const applyStatusChange = async () => {
    if (!inspectOrder || !pendingStatus) return
    setStatusSaving(true)
    const res = await adminService.updateOrderStatus(inspectOrder.id, pendingStatus.value)
    setStatusSaving(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success(`Order ${inspectOrder.order_number} is now ${ORDER_STATUS_MAP[pendingStatus.value]?.label || pendingStatus.value}.`)
    if (res.data) setItems((prev) => prev.map((o) => (o.id === inspectOrder.id ? { ...o, ...res.data } : o)))
    setDetail((d) => (d ? { ...d, status: pendingStatus.value } : d))
    setPendingStatus(null)
  }

  const applyPaymentChange = async () => {
    if (!inspectOrder || !pendingPayment) return
    setPaymentSaving(true)
    const res = await adminService.updatePaymentStatus(inspectOrder.id, pendingPayment.value)
    setPaymentSaving(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success(`Payment for ${inspectOrder.order_number} marked as ${PAYMENT_STATUS_MAP[pendingPayment.value]?.label || pendingPayment.value}.`)
    if (res.data) setItems((prev) => prev.map((o) => (o.id === inspectOrder.id ? { ...o, ...res.data } : o)))
    setDetail((d) => (d ? { ...d, payment_status: pendingPayment.value } : d))
    setPendingPayment(null)
  }

  // Revenue collected from paid, non-cancelled orders on the current page
  const pageRevenue = items
    .filter((o) => o.payment_status === 'paid' && o.status !== 'cancelled')
    .reduce((sum, o) => sum + Number(o.total || 0), 0)
  const filtered = Boolean(debounced || status || paymentStatus)

  const payInfo = detail ? (Array.isArray(detail.payment) ? detail.payment?.[0] : detail.payment) : null
  const payRef = payInfo?.reference || payInfo?.transaction_id || payInfo?.provider_ref || payInfo?.id || null
  const addrRows =
    detail?.shipping_address && typeof detail.shipping_address === 'object'
      ? ADDR_FIELDS.filter(([k]) => detail.shipping_address[k]).map(([k, label]) => [label, detail.shipping_address[k]])
      : []

  const columns = [
    {
      key: 'order',
      label: 'Order',
      render: (o) => (
        <div className="min-w-0">
          <p className="font-mono text-sm font-bold text-ink-800">{o.order_number}</p>
          <p className="mt-0.5 text-xs text-ink-400">{formatDateTime(o.created_at)}</p>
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
            <p className="flex items-center gap-1.5 truncate text-sm font-semibold text-ink-800">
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
      key: 'total',
      label: 'Total',
      render: (o) => <span className="font-bold text-ink-900">{formatPrice(o.total)}</span>,
    },
    {
      key: 'payment',
      label: 'Payment',
      render: (o) => (
        <div>
          <StatusBadge value={o.payment_status} map={PAYMENT_STATUS_MAP} />
          <p className="mt-0.5 text-xs text-ink-400">{methodLabel(o.payment_method)}</p>
        </div>
      ),
    },
    {
      key: 'status',
      label: 'Status',
      render: (o) => <StatusBadge value={o.status} map={ORDER_STATUS_MAP} />,
    },
    {
      key: 'actions',
      label: 'Actions',
      align: 'right',
      render: (o) => (
        <Button variant="outline" size="xs" onClick={() => openInspect(o)} aria-label={`Inspect order ${o.order_number}`}>
          <Eye className="h-3.5 w-3.5" /> Inspect
        </Button>
      ),
    },
  ]

  return (
    <>
      <PageHeader
        title="Orders"
        description="Every order placed on MT Aura — inspect, update status and reconcile payments"
      />

      {/* Summary chips */}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Badge color="purple" dot>
          {formatNumber(total)} orders{filtered ? ' · filtered' : ''}
        </Badge>
        <Badge color="green" dot>
          {formatPrice(pageRevenue)} paid revenue · this page
        </Badge>
      </div>

      {/* Filters */}
      <Card className="mb-5 p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr,180px,180px]">
          <Input
            type="search"
            placeholder="Search by order number or customer…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            leftIcon={Search}
          />
          <Select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            options={ORDER_STATUSES}
            placeholder="All statuses"
            aria-label="Filter by order status"
          />
          <Select
            value={paymentStatus}
            onChange={(e) => setPaymentStatus(e.target.value)}
            options={PAYMENT_STATUSES}
            placeholder="All payments"
            aria-label="Filter by payment status"
          />
        </div>
      </Card>

      {/* Table */}
      <Card className="overflow-hidden">
        <DataTable
          columns={columns}
          data={items}
          loading={loading}
          rowKey="id"
          emptyTitle="No orders found"
          emptyDescription={filtered ? 'Try adjusting your filters or search terms.' : 'Orders will appear here as customers check out.'}
        />
        <div className="border-t border-ink-100 px-4">
          <Pagination page={page} pages={pages} total={total} onChange={setPage} itemLabel="orders" />
        </div>
      </Card>

      {/* Inspect modal */}
      <Modal
        open={!!inspectOrder}
        onClose={() => setInspectOrder(null)}
        title={inspectOrder ? `Order ${inspectOrder.order_number}` : 'Order'}
        description="Full inspection — items, payment, shipping and customer"
        size="xl"
        footer={
          <Button variant="outline" onClick={() => setInspectOrder(null)}>
            Close
          </Button>
        }
      >
        {detailLoading ? (
          <Spinner className="py-16" label="Loading order details…" />
        ) : !detail ? (
          <EmptyState
            icon={Receipt}
            title="Order unavailable"
            description="The detail query returned nothing — it may have been deleted."
            action={
              <Button variant="outline" onClick={() => setDetailTick((t) => t + 1)}>
                <RefreshCw className="h-4 w-4" /> Retry
              </Button>
            }
          />
        ) : (
          <div className="space-y-5">
            {/* Inline controls */}
            <div className="grid gap-3 rounded-2xl border border-super/20 bg-super-softer/60 p-4 sm:grid-cols-2">
              <Field label="Order status" hint="The customer is notified on every change.">
                <Select
                  value={detail.status}
                  onChange={(e) => {
                    const v = e.target.value
                    if (v && v !== detail.status) setPendingStatus({ value: v })
                  }}
                  options={ORDER_STATUSES}
                  aria-label="Change order status"
                />
              </Field>
              <Field label="Payment status" hint="Syncs the linked payment record automatically.">
                <Select
                  value={detail.payment_status}
                  onChange={(e) => {
                    const v = e.target.value
                    if (v && v !== detail.payment_status) setPendingPayment({ value: v })
                  }}
                  options={PAYMENT_STATUSES}
                  aria-label="Change payment status"
                />
              </Field>
            </div>

            {/* Customer / shipping / payment */}
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="rounded-2xl border border-ink-100 p-4">
                <p className="mb-3 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-ink-400">
                  <User className="h-3.5 w-3.5" /> Customer
                </p>
                <div className="flex items-center gap-2.5">
                  {detail.customer?.avatar_url ? (
                    <img src={detail.customer.avatar_url} alt="" className="h-9 w-9 shrink-0 rounded-full object-cover" />
                  ) : (
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-super-softer text-xs font-bold text-super-dark">
                      {initials(detail.customer?.full_name)}
                    </span>
                  )}
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-ink-800">{detail.customer?.full_name || '—'}</p>
                    <p className="truncate text-xs text-ink-400">{detail.customer?.email || '—'}</p>
                    {detail.customer?.phone && <p className="text-xs text-ink-400">{detail.customer.phone}</p>}
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-ink-100 p-4">
                <p className="mb-3 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-ink-400">
                  <MapPin className="h-3.5 w-3.5" /> Shipping address
                </p>
                {addrRows.length > 0 ? (
                  <ul className="space-y-1 text-sm text-ink-600">
                    {addrRows.map(([label, value]) => (
                      <li key={label}>
                        <span className="text-ink-400">{label}:</span> {String(value)}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-ink-400">No shipping address recorded.</p>
                )}
              </div>

              <div className="rounded-2xl border border-ink-100 p-4">
                <p className="mb-3 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-ink-400">
                  <Receipt className="h-3.5 w-3.5" /> Payment
                </p>
                <ul className="space-y-1.5 text-sm text-ink-600">
                  <li>
                    <span className="text-ink-400">Method:</span> {methodLabel(detail.payment_method)}
                  </li>
                  <li className="flex items-center gap-1.5">
                    <span className="text-ink-400">Status:</span>
                    <StatusBadge value={payInfo?.status || detail.payment_status} map={PAYMENT_STATUS_MAP} />
                  </li>
                  {payInfo?.amount != null && payInfo?.amount !== undefined && (
                    <li>
                      <span className="text-ink-400">Amount:</span> {formatPrice(payInfo.amount)}
                    </li>
                  )}
                  {payRef && (
                    <li className="truncate">
                      <span className="text-ink-400">Reference:</span>{' '}
                      <span className="font-mono text-xs">{String(payRef).slice(0, 18)}</span>
                    </li>
                  )}
                  {payInfo?.created_at && (
                    <li>
                      <span className="text-ink-400">Recorded:</span> {formatDateTime(payInfo.created_at)}
                    </li>
                  )}
                </ul>
              </div>
            </div>

            {/* Items */}
            <div>
              <p className="mb-2 flex items-center justify-between text-sm font-bold text-ink-800">
                <span>Items ({formatNumber(detail.items?.length || 0)})</span>
                <span className="text-xs font-medium text-ink-400">Placed {formatDateTime(detail.created_at)}</span>
              </p>
              <ul className="divide-y divide-ink-50 overflow-hidden rounded-2xl border border-ink-100">
                {(detail.items || []).map((it) => (
                  <li key={it.id} className="flex items-center gap-3 px-4 py-3">
                    {it.product?.images?.[0] ? (
                      <img src={it.product.images[0]} alt="" className="h-11 w-11 shrink-0 rounded-lg border border-ink-100 object-cover" />
                    ) : (
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-ink-100 text-ink-400">
                        <Package className="h-4 w-4" />
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-ink-800">{it.product_name}</p>
                      <p className="text-xs text-ink-400">
                        {it.quantity} × {formatPrice(it.unit_price)}
                      </p>
                    </div>
                    <span className="text-sm font-bold text-ink-900">{formatPrice(it.subtotal)}</span>
                  </li>
                ))}
                {(detail.items || []).length === 0 && (
                  <li className="px-4 py-6 text-center text-sm text-ink-400">No line items recorded.</li>
                )}
              </ul>
            </div>

            {/* Totals */}
            <div className="rounded-2xl border border-ink-100 p-4">
              <dl className="space-y-1.5 text-sm">
                <div className="flex justify-between">
                  <dt className="text-ink-500">Subtotal</dt>
                  <dd className="font-semibold text-ink-800">{formatPrice(detail.subtotal)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-ink-500">Shipping</dt>
                  <dd className="font-semibold text-ink-800">{formatPrice(detail.shipping_fee)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-ink-500">Tax</dt>
                  <dd className="font-semibold text-ink-800">{formatPrice(detail.tax)}</dd>
                </div>
                {Number(detail.discount) > 0 && (
                  <div className="flex justify-between">
                    <dt className="text-ink-500">Discount{detail.promo_code ? ` · ${detail.promo_code}` : ''}</dt>
                    <dd className="font-semibold text-emerald-600">−{formatPrice(detail.discount)}</dd>
                  </div>
                )}
                <div className="flex justify-between border-t border-ink-100 pt-2 text-base">
                  <dt className="font-bold text-ink-900">Total</dt>
                  <dd className="font-extrabold text-ink-900">{formatPrice(detail.total)}</dd>
                </div>
              </dl>
            </div>
          </div>
        )}
      </Modal>

      {/* Confirm order status change */}
      <ConfirmDialog
        open={!!pendingStatus}
        onClose={() => !statusSaving && setPendingStatus(null)}
        onConfirm={applyStatusChange}
        loading={statusSaving}
        title="Update order status"
        message={`Set ${inspectOrder?.order_number} to “${ORDER_STATUS_MAP[pendingStatus?.value]?.label || pendingStatus?.value}”? The customer will be notified about the new status.`}
        confirmText="Update status"
      />

      {/* Confirm payment status change */}
      <ConfirmDialog
        open={!!pendingPayment}
        onClose={() => !paymentSaving && setPendingPayment(null)}
        onConfirm={applyPaymentChange}
        loading={paymentSaving}
        title="Update payment status"
        message={`Mark the payment for ${inspectOrder?.order_number} as “${PAYMENT_STATUS_MAP[pendingPayment?.value]?.label || pendingPayment?.value}”? Linked payment records are synced automatically.`}
        confirmText="Update payment"
      />
    </>
  )
}
