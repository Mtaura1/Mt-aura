import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  ChevronLeft,
  Package,
  MapPin,
  CreditCard,
  BellRing,
  PackageX,
  XCircle,
  Phone,
  Mail,
  Info,
  Truck,
  BadgeCheck,
  ClipboardList,
  Home,
  Printer,
  User,
  FileImage,
  CheckCircle2,
  Clock3,
} from 'lucide-react'
import {
  Card,
  CardHeader,
  PageHeader,
  StatusBadge,
  Select,
  Skeleton,
  EmptyState,
  ConfirmDialog,
  Badge,
  LinkButton,
  Input,
  Button,
  Modal,
} from '../../components/ui'
import PrintReceipt from '../../components/shared/PrintReceipt'
import { adminService } from '../../services/adminService'
import { platformService } from '../../services/platformService'
import { shopService } from '../../services/shopService'
import { useToast } from '../../context/ToastContext'
import { formatPrice, formatDateTime, initials, cn } from '../../utils/format'
import {
  ORDER_STATUSES,
  ORDER_STATUS_MAP,
  ORDER_FLOW,
  PAYMENT_STATUSES,
  PAYMENT_STATUS_MAP,
  PAYMENT_METHOD_MAP,
} from '../../constants'

const STEP_ICONS = {
  pending: ClipboardList,
  confirmed: BadgeCheck,
  processing: Package,
  shipped: Truck,
  delivered: Home,
}

const REFRESH_SECONDS = 10

/** Full order detail — items, customer, shipping, status timeline and payment. */
export default function OrderDetail() {
  const { id } = useParams()
  const toast = useToast()

  const [order, setOrder] = useState(null)
  const [history, setHistory] = useState([])
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)
  const [pendingStatus, setPendingStatus] = useState(null)
  const [pendingPaymentStatus, setPendingPaymentStatus] = useState(null)
  // Auto-checked for every status / payment update — the branded customer
  // email goes out unless the staff member unticks it before confirming.
  const [notifyCustomer, setNotifyCustomer] = useState(true)
  const [saving, setSaving] = useState(false)
  const [tracking, setTracking] = useState({ number: '', carrier: '' })
  const [savingTracking, setSavingTracking] = useState(false)
  const [live, setLive] = useState(true)
  const [secondsAgo, setSecondsAgo] = useState(0)
  const [printOpen, setPrintOpen] = useState(false)
  // Buyer-submitted payment proofs (guests included) — verify right here.
  const [proofs, setProofs] = useState([])
  const [proofThumbs, setProofThumbs] = useState({})
  const [proofViewer, setProofViewer] = useState(null)
  const [proofConfirm, setProofConfirm] = useState(null)

  const load = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true)
    const res = await adminService.getOrderDetail(id)
    if (res.error || !res.data) {
      setNotFound(true)
      setOrder(null)
    } else {
      setOrder(res.data)
      setNotFound(false)
      setTracking((t) =>
        t.carrier === '' && t.number === ''
          ? { number: res.data.tracking_number || '', carrier: res.data.carrier || '' }
          : t
      )
      const h = await shopService.getOrderHistory(res.data.id)
      setHistory(h.data || [])
      // Payment proofs ride along with every load (the live poll refreshes
      // them too) so a proof submitted moments ago appears instantly.
      const pr = await platformService.listOrderPaymentProofs(res.data.id)
      setProofs(pr.data || [])
      const thumbs = {}
      for (const p of pr.data || []) {
        if (p.screenshot_path) thumbs[p.id] = await platformService.getProofScreenshotUrl(p.screenshot_path)
      }
      setProofThumbs(thumbs)
      setSecondsAgo(0)
    }
    if (!silent) setLoading(false)
  }, [id])

  useEffect(() => {
    load()
  }, [load])

  // LIVE VIEW — poll the order every REFRESH_SECONDS so admin sees customer
  // actions (payments, coupon usage) without refreshing.
  useEffect(() => {
    if (!live || !id) return
    const poll = setInterval(() => load({ silent: true }), REFRESH_SECONDS * 1000)
    const timer = setInterval(() => setSecondsAgo((s) => s + 1), 1000)
    return () => {
      clearInterval(poll)
      clearInterval(timer)
    }
  }, [live, id, load])

  const payment = Array.isArray(order?.payment) ? order.payment[0] : order?.payment

  const confirmStatusChange = async () => {
    setSaving(true)
    const res = await adminService.updateOrderStatus(order.id, pendingStatus, undefined, {
      emailCustomer: notifyCustomer,
    })
    setSaving(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success(
      `Order status updated to "${ORDER_STATUS_MAP[pendingStatus]?.label}"${notifyCustomer ? ' — customer emailed.' : ' (customer email skipped).'}`
    )
    setPendingStatus(null)
    load()
  }

  const confirmPaymentChange = async () => {
    setSaving(true)
    const res = await adminService.updatePaymentStatus(order.id, pendingPaymentStatus, {
      emailCustomer: notifyCustomer,
    })
    setSaving(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success(
      `Payment marked as "${PAYMENT_STATUS_MAP[pendingPaymentStatus]?.label}"${notifyCustomer ? ' — customer emailed.' : ' (customer email skipped).'}`
    )
    setPendingPaymentStatus(null)
    load()
  }

  // Verify / reject a buyer's payment proof — the DB RPC marks the payment
  // and the order paid on verification and stamps the reviewer.
  const reviewProof = async () => {
    if (!proofConfirm) return
    const res = await platformService.reviewPaymentProof(proofConfirm.proof.id, proofConfirm.decision)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success(
      proofConfirm.decision === 'verified'
        ? 'Payment verified — the order is marked paid.'
        : 'Proof rejected — the buyer can submit a corrected one.'
    )
    setProofConfirm(null)
    load({ silent: true })
  }

  const saveTracking = async () => {
    setSavingTracking(true)
    const res = await adminService.updateOrderTracking(order.id, {
      trackingNumber: tracking.number,
      carrier: tracking.carrier,
    })
    setSavingTracking(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success('Tracking details saved — the customer was notified.')
    load()
  }

  if (loading) {
    return (
      <>
        <Skeleton className="h-8 w-56" />
        <div className="mt-6 grid gap-5 lg:grid-cols-3">
          <div className="space-y-5 lg:col-span-2">
            <Skeleton className="h-72 w-full rounded-2xl" />
            <Skeleton className="h-52 w-full rounded-2xl" />
          </div>
          <div className="space-y-5">
            <Skeleton className="h-64 w-full rounded-2xl" />
            <Skeleton className="h-48 w-full rounded-2xl" />
            <Skeleton className="h-28 w-full rounded-2xl" />
          </div>
        </div>
      </>
    )
  }

  if (notFound || !order) {
    return (
      <>
        <PageHeader title="Order not found" />
        <Card>
          <EmptyState
            icon={PackageX}
            title="We could not find that order"
            description="The order may have been removed or the link is incorrect."
            action={
              <LinkButton to="/admin/orders" size="sm">
                <ChevronLeft className="h-4 w-4" /> Back to orders
              </LinkButton>
            }
          />
        </Card>
      </>
    )
  }

  const addr = order.shipping_address || {}
  const addressLines = [
    addr.line1,
    addr.line2,
    [addr.city, addr.state, addr.postal_code].filter(Boolean).join(', '),
    addr.country,
  ].filter(Boolean)
  const flowIdx = ORDER_FLOW.indexOf(order.status)
  const cancelled = order.status === 'cancelled'
  const customer = order.customer || {}
  const guestOrder = order.placed_via === 'guest'
  const contactPhone = customer.phone || order.guest_phone || addr.phone || ''
  // Guests type their email into the checkout form — it lands on the shipping
  // address, so prefer the account email, then the guest-supplied one.
  const contactEmail = customer.email || addr.email || ''

  return (
    <>
      <PageHeader
        title={order.order_number}
        description={`Placed ${formatDateTime(order.created_at)}`}
        breadcrumb={
          <Link
            to="/admin/orders"
            className="mb-2 inline-flex items-center gap-1 text-sm font-semibold text-admin hover:underline"
          >
            <ChevronLeft className="h-4 w-4" /> Back to orders
          </Link>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={cn(
                'inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-bold',
                live ? 'bg-admin-softer text-admin-dark ring-1 ring-admin/30' : 'bg-ink-100 text-ink-500'
              )}
            >
              <span className="relative flex h-2 w-2">
                {live && <span className="animate-ping-slow absolute h-2 w-2 rounded-full bg-admin" />}
                <span className={cn('h-2 w-2 rounded-full', live ? 'bg-admin' : 'bg-ink-400')} />
              </span>
              LIVE · synced {secondsAgo}s ago
            </span>
            <button
              type="button"
              onClick={() => setLive((v) => !v)}
              className="text-xs font-semibold text-ink-400 underline-offset-2 hover:underline"
            >
              {live ? 'Pause' : 'Resume'}
            </button>
            <Button size="sm" variant="outline" onClick={() => setPrintOpen(true)}>
              <Printer className="h-4 w-4" /> Receipt
            </Button>
            <StatusBadge value={order.status} map={ORDER_STATUS_MAP} />
            <StatusBadge value={order.payment_status} map={PAYMENT_STATUS_MAP} />
          </div>
        }
      />

      <div className="grid gap-5 lg:grid-cols-3">
        {/* ── LEFT column ─────────────────────────────────────────── */}
        <div className="space-y-5 lg:col-span-2">
          {/* Items */}
          <Card>
            <CardHeader title="Items" subtitle={`${order.items?.length || 0} line item(s)`} />
            <ul className="divide-y divide-ink-50">
              {(order.items || []).map((item) => {
                const img = item.product?.images?.[0]
                const nameEl = item.product?.slug ? (
                  <Link to={`/product/${item.product.slug}`} className="font-semibold text-ink-800 hover:text-admin hover:underline">
                    {item.product_name}
                  </Link>
                ) : (
                  <span className="font-semibold text-ink-800">{item.product_name}</span>
                )
                return (
                  <li key={item.id} className="flex items-center gap-4 px-5 py-4">
                    {img ? (
                      <img src={img} alt="" className="h-12 w-12 shrink-0 rounded-lg border border-ink-100 object-cover" />
                    ) : (
                      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-ink-100 text-ink-400">
                        <Package className="h-5 w-5" />
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      {nameEl}
                      {item.variant_label && (
                        <p className="mt-0.5 inline-flex items-center rounded-md bg-admin-softer px-2 py-0.5 text-[11px] font-semibold text-admin-dark">
                          {item.variant_label}
                        </p>
                      )}
                      <p className="mt-0.5 text-xs text-ink-400">SKU {item.product_sku || '—'}</p>
                      <p className="mt-0.5 text-xs text-ink-500">
                        {item.quantity} × {formatPrice(item.unit_price)}
                      </p>
                    </div>
                    <span className="text-sm font-bold text-ink-900">{formatPrice(item.subtotal)}</span>
                  </li>
                )
              })}
            </ul>
            <dl className="space-y-2 border-t border-ink-100 px-5 py-4 text-sm">
              <div className="flex justify-between">
                <dt className="text-ink-500">Subtotal</dt>
                <dd className="font-semibold text-ink-800">{formatPrice(order.subtotal)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-ink-500">Shipping fee</dt>
                <dd className="font-semibold text-ink-800">{formatPrice(order.shipping_fee)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-ink-500">Tax</dt>
                <dd className="font-semibold text-ink-800">{formatPrice(order.tax)}</dd>
              </div>
              {Number(order.discount) > 0 && (
                <div className="flex justify-between">
                  <dt className="flex items-center gap-2 text-ink-500">
                    Discount
                    {order.promo_code && (
                      <Badge color="indigo" className="font-mono text-[10px]">
                        {order.promo_code}
                      </Badge>
                    )}
                  </dt>
                  <dd className="font-semibold text-emerald-600">-{formatPrice(order.discount)}</dd>
                </div>
              )}
              {Number(order.bulk_discount) > 0 && (
                <div className="flex justify-between">
                  <dt className="text-ink-500">Multi-buy savings</dt>
                  <dd className="font-semibold text-emerald-600">-{formatPrice(order.bulk_discount)}</dd>
                </div>
              )}
              <div className="flex justify-between border-t border-ink-100 pt-3">
                <dt className="text-base font-bold text-ink-900">Total</dt>
                <dd className="text-base font-extrabold text-admin">{formatPrice(order.total)}</dd>
              </div>
            </dl>
          </Card>

          {/* Customer */}
          <Card>
            <CardHeader
              title="Customer"
              subtitle={guestOrder ? 'Guest checkout — no account was created for this order' : undefined}
            />
            <div className="space-y-4 p-5">
              <div className="flex items-center gap-3">
                {customer.avatar_url ? (
                  <img src={customer.avatar_url} alt="" className="h-11 w-11 rounded-full object-cover" />
                ) : guestOrder ? (
                  <span className="flex h-11 w-11 items-center justify-center rounded-full bg-amber-100 text-amber-600">
                    <User className="h-5 w-5" />
                  </span>
                ) : (
                  <span className="flex h-11 w-11 items-center justify-center rounded-full bg-gradient-to-br from-admin to-admin-dark text-sm font-bold text-white">
                    {initials(customer.full_name)}
                  </span>
                )}
                <div className="min-w-0">
                  <p className="flex items-center gap-2 truncate font-bold text-ink-900">
                    {customer.full_name || addr.full_name || 'Guest order'}
                    {guestOrder && (
                      <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700 ring-1 ring-amber-200">
                        Guest · placed without login
                      </span>
                    )}
                  </p>
                  {contactEmail ? (
                    <p className="flex items-center gap-1.5 truncate text-sm text-ink-500">
                      <Mail className="h-3.5 w-3.5 shrink-0" />
                      <a className="truncate hover:text-admin hover:underline" href={`mailto:${contactEmail}?subject=${encodeURIComponent(`Your MT Aura order ${order.order_number}`)}`}>
                        {contactEmail}
                      </a>
                    </p>
                  ) : (
                    <p className="flex items-center gap-1.5 truncate text-sm text-ink-400">
                      <Mail className="h-3.5 w-3.5 shrink-0" /> No email on file — contact by phone below
                    </p>
                  )}
                  {contactPhone && (
                    <p className="flex items-center gap-1.5 text-sm text-ink-500">
                      <Phone className="h-3.5 w-3.5 shrink-0" /> {contactPhone}
                      <a
                        href={`tel:${contactPhone.replace(/\s+/g, '')}`}
                        className="rounded-md p-0.5 text-ink-400 transition hover:bg-ink-100 hover:text-emerald-600"
                        title="Call customer"
                      >
                        <Phone className="h-3 w-3" />
                      </a>
                    </p>
                  )}
                </div>
              </div>
              <div className="rounded-xl bg-ink-50 p-4">
                <p className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-ink-500">
                  <MapPin className="h-3.5 w-3.5" /> Shipping address
                </p>
                <div className="space-y-0.5 text-sm text-ink-700">
                  <p className="font-semibold">{addr.full_name || customer.full_name}</p>
                  {addressLines.length > 0 ? (
                    addressLines.map((line, i) => <p key={i}>{line}</p>)
                  ) : (
                    <p className="text-ink-400">No address recorded.</p>
                  )}
                  {addr.phone && <p className="text-ink-500">{addr.phone}</p>}
                </div>
              </div>
            </div>
          </Card>
        </div>

        {/* ── RIGHT column ────────────────────────────────────────── */}
        <div className="space-y-5">
          {/* Update status — animated segmented control */}
          <Card>
            <CardHeader title="Update status" subtitle="Tap a stage — changing status notifies the customer" />
            <div className="space-y-5 p-5">
              <div className="relative h-2 w-full overflow-hidden rounded-full bg-ink-100">
                <div
                  className="animate-grow-width h-full rounded-full bg-gradient-to-r from-admin-dark via-admin to-indigo-400"
                  style={{ '--grow-to': `${cancelled ? 0 : Math.round((flowIdx / (ORDER_FLOW.length - 1)) * 100)}%` }}
                />
              </div>
              <div className="grid grid-cols-3 gap-2">
                {ORDER_STATUSES.map((s) => {
                  const Icon = STEP_ICONS[s.value]
                  const active = s.value === order.status
                  return (
                    <button
                      key={s.value}
                      type="button"
                      disabled={active}
                      onClick={() => {
                        setNotifyCustomer(true)
                        setPendingStatus(s.value)
                      }}
                      className={cn(
                        'flex flex-col items-center gap-1.5 rounded-xl border px-2 py-2.5 transition-all duration-200',
                        active
                          ? 'animate-pulse-soft border-admin bg-admin text-white shadow-pop'
                          : 'border-ink-200 text-ink-600 hover:-translate-y-0.5 hover:border-admin hover:bg-admin-softer hover:text-admin-dark'
                      )}
                    >
                      {Icon && <Icon className="h-4 w-4" />}
                      <span className="text-[11px] font-bold">{s.label}</span>
                    </button>
                  )
                })}
              </div>

              {/* Timeline */}
              {cancelled ? (
                <div className="flex items-center gap-2 rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-700">
                  <XCircle className="h-4 w-4 shrink-0" /> This order was cancelled — the lifecycle stopped.
                </div>
              ) : (
                <ol className="ml-1.5 space-y-4 border-l-2 border-ink-100">
                  {ORDER_FLOW.map((s, i) => {
                    const reached = flowIdx >= i
                    const isCurrent = flowIdx === i
                    return (
                      <li key={s} className="relative flex items-center gap-3 pl-5">
                        <span
                          className={cn(
                            'absolute -left-[8px] h-3.5 w-3.5 rounded-full ring-4 ring-white transition-colors',
                            reached ? 'bg-admin' : 'bg-ink-300'
                          )}
                        />
                        <div>
                          <p className={cn('text-sm font-semibold', reached ? 'text-ink-800' : 'text-ink-400')}>
                            {ORDER_STATUS_MAP[s]?.label}
                          </p>
                          {isCurrent && <p className="text-[11px] font-bold uppercase tracking-wide text-admin">Current stage</p>}
                        </div>
                      </li>
                    )
                  })}
                </ol>
              )}
            </div>
          </Card>

          {/* Shipping & tracking */}
          <Card>
            <CardHeader title="Shipping & tracking" subtitle="The customer sees the tracking number on their order page" />
            <div className="space-y-4 p-5">
              <div>
                <p className="mb-1.5 text-sm font-medium text-ink-700">Carrier</p>
                <Input
                  value={tracking.carrier}
                  onChange={(e) => setTracking((t) => ({ ...t, carrier: e.target.value }))}
                  placeholder="AuraExpress, DHL, FedEx…"
                />
              </div>
              <div>
                <p className="mb-1.5 text-sm font-medium text-ink-700">Tracking number</p>
                <Input
                  value={tracking.number}
                  onChange={(e) => setTracking((t) => ({ ...t, number: e.target.value }))}
                  placeholder="e.g. MTA9274011535"
                />
              </div>
              <Button size="sm" fullWidth loading={savingTracking} onClick={saveTracking} disabled={
                tracking.carrier === (order.carrier || '') && tracking.number === (order.tracking_number || '')
              }>
                <Truck className="h-4 w-4" /> Save tracking details
              </Button>

              {/* Live tracking activity (order_status_history) */}
              {history.length > 0 && (
                <div className="border-t border-ink-100 pt-4">
                  <p className="mb-3 text-xs font-bold uppercase tracking-wide text-ink-500">Tracking activity</p>
                  <ol className="ml-1.5 space-y-4 border-l-2 border-ink-100">
                    {history.map((h, i) => (
                      <li key={h.id} className="relative flex items-start gap-3 pl-5">
                        <span
                          className={cn(
                            'absolute -left-[8px] mt-1 h-3.5 w-3.5 rounded-full ring-4 ring-white',
                            i === history.length - 1 ? 'bg-admin' : 'bg-admin/40'
                          )}
                        />
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-ink-800">
                            {ORDER_STATUS_MAP[h.status]?.label || h.status}
                          </p>
                          <p className="text-[11px] text-ink-400">{formatDateTime(h.created_at)}</p>
                          {h.note && <p className="mt-0.5 text-xs text-ink-500">{h.note}</p>}
                        </div>
                      </li>
                    ))}
                  </ol>
                </div>
              )}
            </div>
          </Card>

          {/* Payment */}
          <Card>
            <CardHeader
              title="Payment"
              action={<CreditCard className="h-5 w-5 text-ink-300" />}
            />
            <div className="space-y-4 p-5">
              <div className="flex items-center justify-between">
                <span className="text-sm text-ink-500">Amount</span>
                <span className="text-lg font-extrabold text-ink-900">{formatPrice(payment?.amount ?? order.total)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm text-ink-500">Method</span>
                <span className="text-sm font-semibold text-ink-800">
                  {PAYMENT_METHOD_MAP[payment?.method || order.payment_method] || payment?.method || '—'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm text-ink-500">Transaction ref</span>
                <span className="truncate font-mono text-xs text-ink-600">{payment?.transaction_ref || '—'}</span>
              </div>
              <div>
                <p className="mb-1.5 text-sm font-medium text-ink-700">Payment status</p>
                <Select
                  value={order.payment_status}
                  onChange={(e) => {
                    setNotifyCustomer(true)
                    setPendingPaymentStatus(e.target.value)
                  }}
                  options={PAYMENT_STATUSES}
                  aria-label="Payment status"
                />
              </div>

              {/* Payment verification — screenshots submitted by the buyer
                  (guests included) right after ordering or from /track. */}
              <div className="border-t border-ink-100 pt-4">
                <p className="mb-2 flex items-center gap-1.5 text-sm font-bold text-ink-800">
                  <FileImage className="h-4 w-4 text-admin" /> Payment verification
                  {proofs.length > 0 && (
                    <Badge color={proofs.some((p) => p.status === 'pending') ? 'yellow' : 'green'}>
                      {proofs.filter((p) => p.status === 'pending').length} pending
                    </Badge>
                  )}
                </p>
                {proofs.length === 0 ? (
                  <p className="rounded-lg bg-ink-50 px-3 py-2 text-xs leading-relaxed text-ink-500">
                    No payment proof submitted yet. Guests and members can upload the transfer screenshot right
                    after placing the order — or any time from the Track Order page — and it appears here
                    instantly.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {proofs.map((p) => (
                      <div key={p.id} className="rounded-xl border border-ink-100 bg-white p-3">
                        <div className="flex items-start gap-3">
                          {proofThumbs[p.id] ? (
                            <button
                              type="button"
                              onClick={() => setProofViewer({ url: proofThumbs[p.id] })}
                              className="shrink-0 overflow-hidden rounded-lg ring-1 ring-ink-200 transition hover:ring-admin"
                              aria-label="View payment screenshot"
                            >
                              <img
                                src={proofThumbs[p.id]}
                                alt="Payment screenshot"
                                className="h-20 w-28 object-cover"
                              />
                            </button>
                          ) : (
                            <span className="flex h-20 w-28 shrink-0 items-center justify-center rounded-lg bg-ink-100 text-ink-300">
                              <FileImage className="h-5 w-5" />
                            </span>
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              {p.status === 'verified' && <Badge color="green">Verified</Badge>}
                              {p.status === 'rejected' && <Badge color="red">Rejected</Badge>}
                              {p.status === 'pending' && <Badge color="yellow">Pending review</Badge>}
                              {p.amount != null && (
                                <span className="text-sm font-extrabold text-ink-900">{formatPrice(p.amount)}</span>
                              )}
                            </div>
                            <div className="mt-1 space-y-0.5 text-[11px] leading-relaxed text-ink-500">
                              {p.payment_date && <p>Paid at: {p.payment_date}</p>}
                              {p.transaction_id && (
                                <p className="truncate font-mono">Txn: {p.transaction_id}</p>
                              )}
                              {p.uploaded_phone && <p>Phone: {p.uploaded_phone}</p>}
                              {p.notes && <p className="italic text-ink-400">“{p.notes}”</p>}
                            </div>
                          </div>
                        </div>
                        {p.status === 'pending' && (
                          <div className="mt-2.5 flex flex-wrap gap-2">
                            <Button
                              size="sm"
                              onClick={() => setProofConfirm({ proof: p, decision: 'verified' })}
                              className="!bg-emerald-600 hover:!bg-emerald-700 focus-visible:!ring-emerald-400/40"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" /> Verify payment
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              className="!text-red-600 hover:!bg-red-50"
                              onClick={() => setProofConfirm({ proof: p, decision: 'rejected' })}
                            >
                              <XCircle className="h-3.5 w-3.5" /> Reject
                            </Button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </Card>

          {/* Notes */}
          <Card className="border-admin/20 bg-admin-softer/60">
            <div className="flex items-start gap-3 p-5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-admin/10 text-admin">
                <BellRing className="h-[18px] w-[18px]" />
              </span>
              <div>
                <p className="text-sm font-bold text-ink-800">Automatic customer notifications</p>
                <p className="mt-1 text-xs leading-relaxed text-ink-500">
                  Every status or payment change sends an in-app notification to the customer instantly — no manual
                  emails needed. Use the message field in a refund or support ticket if you need to say more.
                </p>
                <p className="mt-2 flex items-center gap-1 text-[11px] font-semibold text-admin">
                  <Info className="h-3 w-3" /> Notifications are handled by MT Aura automatically.
                </p>
              </div>
            </div>
          </Card>
        </div>
      </div>

      {/* Status change confirmation — with the email-customer switch */}
      <Modal
        open={!!pendingStatus}
        onClose={() => setPendingStatus(null)}
        size="sm"
        title="Update order status"
        footer={
          <>
            <Button variant="outline" onClick={() => setPendingStatus(null)} disabled={saving}>
              Cancel
            </Button>
            <Button variant="primary" onClick={confirmStatusChange} loading={saving}>
              Update status
            </Button>
          </>
        }
      >
        <p className="text-sm leading-relaxed text-ink-600">
          Change status of <b>{order.order_number}</b> to
          "<b>{ORDER_STATUS_MAP[pendingStatus]?.label}</b>"?
        </p>
        <label className="mt-4 flex cursor-pointer items-start gap-2.5 rounded-xl border border-ink-100 bg-ink-50/60 p-3">
          <input
            type="checkbox"
            checked={notifyCustomer}
            onChange={(e) => setNotifyCustomer(e.target.checked)}
            className="mt-0.5 h-4 w-4 rounded border-ink-300 text-admin focus:ring-admin"
          />
          <span className="text-sm text-ink-700">
            <b>Email the customer</b> about this update — untick to change the status silently.
          </span>
        </label>
      </Modal>

      {/* Payment change confirmation — with the email-customer switch */}
      <Modal
        open={!!pendingPaymentStatus}
        onClose={() => setPendingPaymentStatus(null)}
        size="sm"
        title="Update payment status"
        footer={
          <>
            <Button variant="outline" onClick={() => setPendingPaymentStatus(null)} disabled={saving}>
              Cancel
            </Button>
            <Button variant="primary" onClick={confirmPaymentChange} loading={saving}>
              Update payment
            </Button>
          </>
        }
      >
        <p className="text-sm leading-relaxed text-ink-600">
          Mark the payment for <b>{order.order_number}</b> as
          "<b>{PAYMENT_STATUS_MAP[pendingPaymentStatus]?.label}</b>"?
        </p>
        <label className="mt-4 flex cursor-pointer items-start gap-2.5 rounded-xl border border-ink-100 bg-ink-50/60 p-3">
          <input
            type="checkbox"
            checked={notifyCustomer}
            onChange={(e) => setNotifyCustomer(e.target.checked)}
            className="mt-0.5 h-4 w-4 rounded border-ink-300 text-admin focus:ring-admin"
          />
          <span className="text-sm text-ink-700">
            <b>Email the customer</b> about this payment — untick to update silently.
          </span>
        </label>
      </Modal>

      {/* Payment proof screenshot viewer */}
      <Modal open={!!proofViewer} onClose={() => setProofViewer(null)} title="Payment screenshot" size="lg">
        {proofViewer && (
          <img src={proofViewer.url} alt="Payment screenshot" className="max-h-[70vh] w-full rounded-xl object-contain" />
        )}
      </Modal>

      {/* Proof review confirmation */}
      <ConfirmDialog
        open={!!proofConfirm}
        onClose={() => setProofConfirm(null)}
        onConfirm={reviewProof}
        variant={proofConfirm?.decision === 'rejected' ? 'danger' : 'success'}
        title={proofConfirm?.decision === 'verified' ? 'Verify payment' : 'Reject payment proof'}
        confirmText={proofConfirm?.decision === 'verified' ? 'Verify payment' : 'Reject proof'}
        message={
          proofConfirm?.decision === 'verified'
            ? `Verify this transfer for ${order.order_number}? The payment and the order are marked paid and the customer is notified.`
            : `Reject this proof for ${order.order_number}? The buyer can submit a corrected proof afterwards.`
        }
      />

      {/* Printable order receipt (portal) */}
      <PrintReceipt
        open={printOpen}
        type="order"
        order={order}
        customerName={order.customer?.full_name}
        onClose={() => setPrintOpen(false)}
      />
    </>
  )
}
