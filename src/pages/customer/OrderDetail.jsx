import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  ArrowLeft, BadgeCheck, Banknote, CheckCircle2, ClipboardList, Copy, CreditCard, Download,
  Home, LifeBuoy, MapPin, Package, PackageCheck, Printer, RotateCcw, ScanLine, Star, Truck,
  XCircle,
} from 'lucide-react'
import {
  Badge, Button, Card, CardHeader, ConfirmDialog, EmptyState, Field, Input,
  LinkButton, Modal, PageLoader, Select, StatusBadge, Textarea,
} from '../../components/ui'
import { RatingStars } from '../../components/shared/RatingStars'
import PrintReceipt from '../../components/shared/PrintReceipt'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { shopService } from '../../services/shopService'
import { cn, formatDate, formatDateTime, formatPrice, timeAgo } from '../../utils/format'
import {
  ORDER_FLOW, ORDER_STATUS_MAP, PAYMENT_METHOD_MAP, PAYMENT_STATUS_MAP, RETURN_REASONS,
} from '../../constants'

const STEP_ICONS = {
  pending: ClipboardList,
  confirmed: BadgeCheck,
  processing: Package,
  shipped: Truck,
  delivered: Home,
}

const HISTORY_ICONS = {
  pending: ClipboardList,
  confirmed: BadgeCheck,
  processing: Package,
  shipped: Truck,
  delivered: PackageCheck,
  cancelled: XCircle,
}

const CANCELLABLE = ['pending', 'confirmed']
const REFRESH_SECONDS = 10

/** Local map so refund rows render without importing extra constants. */
const RETURN_STATUS_MAP_LOCAL = {
  pending: { label: 'Pending review', color: 'yellow' },
  approved: { label: 'Approved', color: 'green' },
  rejected: { label: 'Rejected', color: 'red' },
  completed: { label: 'Refund completed', color: 'purple' },
}

/** Animated horizontal lifecycle stepper with shimmer progress bar. */
function StatusStepper({ status }) {
  const currentIdx = ORDER_FLOW.indexOf(status)
  const percent = Math.max(0, Math.min(100, Math.round((currentIdx / (ORDER_FLOW.length - 1)) * 100)))
  return (
    <div>
      {/* Progress rail */}
      <div className="relative mb-6 h-2 w-full overflow-hidden rounded-full bg-ink-100">
        <div
          className="animate-grow-width h-full rounded-full bg-gradient-to-r from-customer-dark via-customer to-emerald-400"
          style={{ '--grow-to': `${percent}%` }}
        />
        <div className="skeleton-block absolute inset-0 opacity-20" />
      </div>

      <div className="flex items-start justify-between">
        {ORDER_FLOW.map((step, i) => {
          const Icon = STEP_ICONS[step]
          const done = i < currentIdx
          const current = i === currentIdx
          const label = ORDER_STATUS_MAP[step]?.label || step
          return (
            <div
              key={step}
              className={cn(
                'animate-slide-up flex flex-1 flex-col items-center gap-2 text-center',
                current && 'animate-float'
              )}
              style={{ animationDelay: `${i * 90}ms` }}
            >
              <span className="relative">
                {current && (
                  <span className="animate-ping-slow absolute inset-0 rounded-full bg-customer/40" aria-hidden />
                )}
                <span
                  className={cn(
                    'relative flex h-11 w-11 items-center justify-center rounded-2xl transition-all duration-300',
                    done && 'bg-customer text-white shadow-soft',
                    current && 'scale-110 bg-customer-dark text-white ring-4 ring-customer/30 shadow-pop',
                    !done && !current && 'rotate-3 bg-ink-100 text-ink-400'
                  )}
                >
                  <Icon className="h-5 w-5" />
                </span>
              </span>
              <span
                className={cn(
                  'text-[11px] font-bold sm:text-xs',
                  current ? 'text-customer-dark' : done ? 'text-ink-700' : 'text-ink-400'
                )}
              >
                {label}
              </span>
            </div>
          )
        })}
      </div>
    </div>
  )
}

/** Route bar — origin hub → animated truck → destination city. */
function RouteBar({ order }) {
  const delivered = order.status === 'delivered'
  const cancelled = order.status === 'cancelled'
  const currentIdx = ORDER_FLOW.indexOf(order.status)
  const percent = Math.max(4, Math.min(96, Math.round((currentIdx / (ORDER_FLOW.length - 1)) * 100)))
  const city = order.shipping_address?.city || 'your address'

  return (
    <div className="relative mx-auto w-full max-w-md px-2 pb-1 pt-2">
      <div className="relative h-1.5 rounded-full bg-gradient-to-r from-customer/30 via-customer/60 to-customer-dark">
        <span
          className={cn(
            'absolute -top-[13px] -translate-x-1/2 transition-all duration-1000 ease-out',
            delivered && 'animate-bounce'
          )}
          style={{ left: `${cancelled ? 2 : percent}%` }}
        >
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white shadow-pop ring-2 ring-customer">
            {delivered ? (
              <PackageCheck className="h-4 w-4 text-customer-dark" />
            ) : cancelled ? (
              <XCircle className="h-4 w-4 text-red-500" />
            ) : (
              <Truck className="h-4 w-4 text-customer-dark" />
            )}
          </span>
        </span>
      </div>
      <div className="mt-3 flex justify-between text-[11px] font-bold text-ink-500">
        <span className="inline-flex items-center gap-1">
          <span className="h-1.5 w-1.5 rounded-full bg-customer-dark" /> MT Aura hub
        </span>
        <span className="inline-flex items-center gap-1">
          {city} <span className="h-1.5 w-1.5 rounded-full bg-customer-dark" />
        </span>
      </div>
    </div>
  )
}

export default function OrderDetail() {
  const { id } = useParams()
  const { user, profile } = useAuth()
  const toast = useToast()

  const [order, setOrder] = useState(null)
  const [history, setHistory] = useState([])
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)
  const [live, setLive] = useState(true)
  const [secondsAgo, setSecondsAgo] = useState(0)

  const [cancelOpen, setCancelOpen] = useState(false)
  const [cancelling, setCancelling] = useState(false)

  const [printJob, setPrintJob] = useState(null) // { type: 'order' | 'refund', refund }

  const [copied, setCopied] = useState(false)
  const copyTimer = useRef(null)

  // Review modal state
  const [reviewItem, setReviewItem] = useState(null)
  const [reviewForm, setReviewForm] = useState({ rating: 0, title: '', comment: '' })
  const [reviewErrors, setReviewErrors] = useState({})
  const [submittingReview, setSubmittingReview] = useState(false)

  // Return modal state
  const [returnItem, setReturnItem] = useState(null)
  const [returnForm, setReturnForm] = useState({ reason: '', description: '' })
  const [returnErrors, setReturnErrors] = useState({})
  const [submittingReturn, setSubmittingReturn] = useState(false)

  const load = async ({ silent = false } = {}) => {
    if (!silent) setLoading(true)
    const res = await shopService.getMyOrder(user.id, id)
    if (res.error) {
      setNotFound(true)
      setOrder(null)
    } else {
      setNotFound(false)
      setOrder(res.data)
      const h = await shopService.getOrderHistory(res.data.id)
      setHistory(h.data || [])
      setSecondsAgo(0)
    }
    if (!silent) setLoading(false)
  }

  useEffect(() => {
    if (!user?.id || !id) return
    load()
  }, [user?.id, id]) // eslint-disable-line react-hooks/exhaustive-deps

  // LIVE TRACKING — poll every REFRESH_SECONDS and tick the "updated Xs ago" label
  useEffect(() => {
    if (!user?.id || !id) return
    if (!live) return
    const poll = setInterval(() => load({ silent: true }), REFRESH_SECONDS * 1000)
    const timer = setInterval(() => setSecondsAgo((s) => s + 1), 1000)
    return () => {
      clearInterval(poll)
      clearInterval(timer)
    }
  }, [user?.id, id, live]) // eslint-disable-line react-hooks/exhaustive-deps

  // payments embed can come back as an array or object depending on constraints
  const paymentRow = useMemo(() => {
    if (!order?.payment) return null
    return Array.isArray(order.payment) ? order.payment[0] : order.payment
  }, [order])

  const returns = useMemo(() => order?.returns || [], [order])
  const returnedItemIds = useMemo(() => new Set(returns.map((r) => r.order_item_id)), [returns])

  // Estimated delivery window: order date + 5–7 days (or the actual delivered date)
  const eta = useMemo(() => {
    if (!order) return null
    if (order.status === 'delivered') return order.delivered_at || null
    const start = new Date(order.created_at)
    const from = new Date(start.getTime() + 5 * 864e5)
    const to = new Date(start.getTime() + 7 * 864e5)
    return `${formatDate(from.toISOString())} – ${formatDate(to.toISOString())}`
  }, [order])

  const copyTracking = async () => {
    try {
      await navigator.clipboard.writeText(order.tracking_number || '')
      setCopied(true)
      clearTimeout(copyTimer.current)
      copyTimer.current = setTimeout(() => setCopied(false), 1600)
    } catch {
      toast.error('Could not copy the tracking number.')
    }
  }

  const confirmCancel = async () => {
    setCancelling(true)
    const res = await shopService.cancelMyOrder(order.id)
    setCancelling(false)
    setCancelOpen(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success(`Order ${order.order_number} cancelled`)
    load()
  }

  const openReview = (item) => {
    setReviewForm({ rating: 0, title: '', comment: '' })
    setReviewErrors({})
    setReviewItem(item)
  }

  const submitReview = async (e) => {
    e.preventDefault()
    const errors = {
      rating: reviewForm.rating >= 1 ? null : 'Please select a star rating.',
      comment: reviewForm.comment.trim() ? null : 'Tell others what you think — a short comment is required.',
    }
    setReviewErrors(errors)
    if (errors.rating || errors.comment) return

    setSubmittingReview(true)
    const res = await shopService.submitReview({
      userId: user.id,
      productId: reviewItem.product_id,
      rating: reviewForm.rating,
      title: reviewForm.title.trim(),
      comment: reviewForm.comment.trim(),
    })
    setSubmittingReview(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success('Review submitted', 'Thanks for helping other shoppers!')
    setReviewItem(null)
  }

  const openReturn = (item) => {
    setReturnForm({ reason: '', description: '' })
    setReturnErrors({})
    setReturnItem(item)
  }

  const submitReturn = async (e) => {
    e.preventDefault()
    const errors = { reason: returnForm.reason ? null : 'Please choose a reason.' }
    setReturnErrors(errors)
    if (errors.reason) return

    setSubmittingReturn(true)
    const res = await shopService.createReturnRequest({
      userId: user.id,
      orderId: order.id,
      orderItemId: returnItem.id,
      reason: returnForm.reason,
      description: returnForm.description.trim(),
    })
    setSubmittingReturn(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success('Return requested', 'Our team will review it within 48 hours.')
    setReturnItem(null)
    load()
  }

  const printRefundReceipt = (r) => {
    const item = (order.items || []).find((it) => it.id === r.order_item_id)
    setPrintJob({
      type: 'refund',
      refund: {
        amount: Number(r.refund_amount) > 0 ? Number(r.refund_amount) : Number(item?.subtotal) || 0,
        itemName: item?.product_name || `Order ${order.order_number}`,
        quantity: item?.quantity || 1,
        reason: r.reason,
        status: r.status,
        requestedAt: r.created_at,
        method: paymentRow?.method || order.payment_method,
      },
    })
  }

  if (loading) return <PageLoader label="Loading order…" />

  if (notFound || !order) {
    return (
      <Card>
        <EmptyState
          icon={XCircle}
          title="Order not found"
          description="This order does not exist or does not belong to your account."
          action={
            <LinkButton to="/account/orders" variant="outline">
              Back to my orders
            </LinkButton>
          }
        />
      </Card>
    )
  }

  const cancelled = order.status === 'cancelled'
  const delivered = order.status === 'delivered'
  const address = order.shipping_address || {}
  const hasDiscount = Number(order.discount) > 0

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      {/* ── Animated hero header ─────────────────────────────────────── */}
      <div className="animate-slide-up relative overflow-hidden rounded-3xl bg-gradient-to-br from-customer-darker via-customer-dark to-customer p-6 text-white shadow-pop sm:p-8">
        <div className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full bg-white/10 blur-2xl" />
        <div className="pointer-events-none absolute -bottom-24 -left-10 h-56 w-56 rounded-full bg-emerald-300/20 blur-2xl" />
        <Package className="pointer-events-none absolute -right-4 bottom-2 h-32 w-32 text-white/5" />

        <Link
          to="/account/orders"
          className="relative inline-flex items-center gap-1.5 text-sm font-semibold text-white/80 transition-colors hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" /> Back to my orders
        </Link>

        <div className="relative mt-4 flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-customer-light/80">Order</p>
            <h1 className="mt-1 font-display text-3xl font-extrabold tracking-tight sm:text-4xl">
              {order.order_number}
            </h1>
            <p className="mt-2 text-sm text-white/75">
              Placed {formatDateTime(order.created_at)} · {PAYMENT_METHOD_MAP[order.payment_method] || order.payment_method}
            </p>
          </div>

          <div className="flex flex-col items-start gap-3 sm:items-end">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1.5 text-xs font-bold ring-1 ring-white/25">
                <span className="relative flex h-2 w-2">
                  {live && !cancelled && <span className="animate-ping-slow absolute h-2 w-2 rounded-full bg-emerald-300" />}
                  <span className={cn('h-2 w-2 rounded-full', live && !cancelled ? 'bg-emerald-300' : 'bg-white/40')} />
                </span>
                {live && !cancelled ? 'LIVE TRACKING' : 'PAUSED'}
              </span>
              <StatusBadge value={order.status} map={ORDER_STATUS_MAP} />
              <StatusBadge value={order.payment_status} map={PAYMENT_STATUS_MAP} />
            </div>
            <button
              type="button"
              onClick={() => setLive((v) => !v)}
              className="text-[11px] font-semibold text-white/70 underline-offset-2 hover:text-white hover:underline"
            >
              {live ? 'Pause live updates' : 'Resume live updates'}
              {` · synced ${secondsAgo}s ago`}
            </button>
          </div>
        </div>

        {/* ETA strip */}
        {!cancelled && (
          <div className="relative mt-6 flex flex-wrap items-center gap-x-6 gap-y-2 rounded-2xl bg-white/10 px-4 py-3 ring-1 ring-white/15">
            <p className="flex items-center gap-2 text-sm font-semibold">
              <ScanLine className="h-4 w-4 text-customer-light" />
              {delivered ? (
                <>Delivered {order.delivered_at ? formatDateTime(order.delivered_at) : ''}</>
              ) : (
                <>Estimated delivery <span className="text-white">{eta}</span></>
              )}
            </p>
            {order.tracking_number && (
              <p className="flex items-center gap-2 text-sm text-white/85">
                <Truck className="h-4 w-4 text-customer-light" />
                {order.carrier || 'Carrier'} · <span className="font-mono font-bold">{order.tracking_number}</span>
              </p>
            )}
            {eta && !delivered && (
              <p className="ml-auto hidden text-xs font-semibold text-white/60 sm:block">
                Auto-refreshes every {REFRESH_SECONDS}s
              </p>
            )}
          </div>
        )}
      </div>

      {/* ── Lifecycle stepper / cancelled banner ─────────────────────── */}
      {cancelled ? (
        <div className="animate-slide-up flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 p-5">
          <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-500" />
          <div>
            <p className="text-sm font-bold text-red-700">This order was cancelled</p>
            <p className="mt-1 text-sm text-red-600/90">
              No items will be shipped. If you were charged, any refund is processed to your original payment method.
            </p>
          </div>
        </div>
      ) : (
        <Card className="animate-slide-up p-6" style={{ animationDelay: '120ms' }}>
          <StatusStepper status={order.status} />
          <RouteBar order={order} />
        </Card>
      )}

      {/* ── Live tracking activity ──────────────────────────────────── */}
      {(history.length > 0 || order.tracking_number) && (
        <Card>
          <CardHeader
            title="Tracking activity"
            subtitle={
              order.tracking_number
                ? `${order.carrier || 'Carrier'} · tracking ${order.tracking_number}`
                : 'Every status change is logged here automatically'
            }
            action={<Truck className="h-5 w-5 text-customer" />}
          />
          {order.tracking_number && (
            <div className="mx-5 mb-4 flex flex-wrap items-center gap-3 rounded-2xl bg-customer-softer p-4 ring-1 ring-customer/20">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-customer text-white">
                <Truck className="h-5 w-5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold uppercase tracking-wide text-customer-dark">Tracking number</p>
                <p className="truncate font-mono text-sm font-bold text-ink-900">{order.tracking_number}</p>
              </div>
              <Button size="xs" variant="outline" onClick={copyTracking}>
                {copied ? <CheckCircle2 className="h-3.5 w-3.5 text-customer-dark" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? 'Copied' : 'Copy'}
              </Button>
            </div>
          )}
          <ol className="space-y-0 px-5 pb-5">
            {history.map((h, i) => {
              const meta = ORDER_STATUS_MAP[h.status]
              const Icon = HISTORY_ICONS[h.status] || CheckCircle2
              const last = i === history.length - 1
              return (
                <li key={h.id} className="animate-slide-up relative flex gap-4 pb-6 last:pb-0" style={{ animationDelay: `${Math.min(i * 80, 400)}ms` }}>
                  {!last && <span className="absolute left-[13px] top-7 h-full w-0.5 bg-gradient-to-b from-customer/40 to-ink-100" aria-hidden />}
                  <span
                    className={cn(
                      'relative mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full',
                      last ? 'bg-customer text-white' : 'bg-customer-softer text-customer-dark'
                    )}
                  >
                    <Icon className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="font-bold text-ink-800">
                        {meta?.label || h.status.charAt(0).toUpperCase() + h.status.slice(1)}
                      </span>
                      <span className="text-xs text-ink-400">{formatDateTime(h.created_at)}</span>
                      {last && !cancelled && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-customer-softer px-2 py-0.5 text-[10px] font-bold text-customer-dark">
                          Latest
                        </span>
                      )}
                    </p>
                    {h.note && <p className="mt-0.5 text-sm text-ink-500">{h.note}</p>}
                  </div>
                  <span className="shrink-0 self-center text-[11px] text-ink-300">{timeAgo(h.created_at)}</span>
                </li>
              )
            })}
          </ol>
          {live && !cancelled && (
            <div className="border-t border-ink-100 px-5 py-3">
              <p className="flex items-center gap-2 text-[11px] font-semibold text-ink-400">
                <span className="relative flex h-1.5 w-1.5">
                  <span className="animate-ping-slow absolute h-1.5 w-1.5 rounded-full bg-customer" />
                  <span className="h-1.5 w-1.5 rounded-full bg-customer" />
                </span>
                Live view — updates automatically every {REFRESH_SECONDS} seconds
                {` · last synced ${secondsAgo}s ago`}
              </p>
            </div>
          )}
        </Card>
      )}

      {/* ── Items ───────────────────────────────────────────────────── */}
      <Card>
        <CardHeader title={`Items (${order.items?.length || 0})`} subtitle="Rate products or request a return after delivery" />
        <ul className="divide-y divide-ink-100">
          {(order.items || []).map((item, idx) => {
            const img = item.product?.images?.[0]
            const alreadyReturned = returnedItemIds.has(item.id)
            return (
              <li
                key={item.id}
                className="animate-slide-up flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center"
                style={{ animationDelay: `${Math.min(idx * 70, 350)}ms` }}
              >
                <Link
                  to={item.product?.slug ? `/product/${item.product.slug}` : '#'}
                  className="h-16 w-16 shrink-0 overflow-hidden rounded-xl bg-ink-100 transition-transform hover:scale-105"
                >
                  {img ? (
                    <img src={img} alt={item.product_name} loading="lazy" className="h-full w-full object-cover" />
                  ) : (
                    <span className="flex h-full w-full items-center justify-center">
                      <Package className="h-6 w-6 text-ink-300" />
                    </span>
                  )}
                </Link>
                <div className="min-w-0 flex-1">
                  {item.product?.slug ? (
                    <Link to={`/product/${item.product.slug}`} className="text-sm font-bold text-ink-800 hover:text-customer-dark">
                      {item.product_name}
                    </Link>
                  ) : (
                    <p className="text-sm font-bold text-ink-800">{item.product_name}</p>
                  )}
                  {item.variant_label && (
                    <p className="mt-0.5 inline-flex items-center rounded-md bg-customer-softer px-2 py-0.5 text-[11px] font-semibold text-customer-dark">
                      {item.variant_label}
                    </p>
                  )}
                  <p className="mt-0.5 text-xs text-ink-400">
                    {item.quantity} × {formatPrice(item.unit_price)}
                  </p>
                  {delivered && (
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      {alreadyReturned ? (
                        <Badge color="amber" dot>Return requested</Badge>
                      ) : (
                        <>
                          <Button
                            size="xs"
                            variant="outline"
                            onClick={() => openReview(item)}
                            disabled={!item.product_id}
                          >
                            <Star className="h-3.5 w-3.5" /> Write review
                          </Button>
                          <Button size="xs" variant="outline" onClick={() => openReturn(item)}>
                            <RotateCcw className="h-3.5 w-3.5" /> Request return
                          </Button>
                        </>
                      )}
                    </div>
                  )}
                </div>
                <span className="font-display text-base font-extrabold text-ink-900">
                  {formatPrice(item.subtotal)}
                </span>
              </li>
            )
          })}
        </ul>
      </Card>

      {/* ── Refunds / returns ───────────────────────────────────────── */}
      {returns.length > 0 && (
        <Card>
          <CardHeader
            title="Returns & refunds"
            subtitle="Refund receipts can be printed for your records"
            action={<RotateCcw className="h-5 w-5 text-customer" />}
          />
          <ul className="divide-y divide-ink-100">
            {returns.map((r, idx) => {
              const item = (order.items || []).find((it) => it.id === r.order_item_id)
              const refundAmount = Number(r.refund_amount) > 0 ? Number(r.refund_amount) : Number(item?.subtotal) || 0
              return (
                <li
                  key={r.id}
                  className="animate-slide-up flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center"
                  style={{ animationDelay: `${Math.min(idx * 70, 300)}ms` }}
                >
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-customer-softer text-customer-dark">
                    <Banknote className="h-5 w-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-ink-800">{item?.product_name || 'Order item'}</p>
                    <p className="mt-0.5 text-xs text-ink-400">
                      {r.reason}
                      {r.description ? ` — ${r.description}` : ''} · requested {formatDate(r.created_at)}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-display text-base font-extrabold text-customer-dark">
                      {formatPrice(refundAmount)}
                    </span>
                    <StatusBadge value={r.status} map={RETURN_STATUS_MAP_LOCAL} />
                    {(r.status === 'approved' || r.status === 'completed') && (
                      <Button size="xs" variant="outline" onClick={() => printRefundReceipt(r)}>
                        <Printer className="h-3.5 w-3.5" /> Print receipt
                      </Button>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        </Card>
      )}

      {/* ── Address + payment summary ──────────────────────────────── */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Shipping address" />
          <div className="space-y-1.5 p-5 text-sm leading-relaxed text-ink-600">
            <p className="flex items-center gap-2 font-bold text-ink-900">
              <MapPin className="h-4 w-4 text-customer-dark" /> {address.full_name}
            </p>
            <p>{address.phone}</p>
            <p>{address.line1}</p>
            {address.line2 && <p>{address.line2}</p>}
            <p>{[address.city, address.state, address.postal_code].filter(Boolean).join(', ')}</p>
            <p>{address.country}</p>
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Payment summary"
            action={<StatusBadge value={order.payment_status} map={PAYMENT_STATUS_MAP} />}
          />
          <div className="space-y-2.5 p-5 text-sm">
            {paymentRow && (
              <p className="flex items-center justify-between text-ink-500">
                <span>Method</span>
                <span className="font-semibold text-ink-800">
                  {PAYMENT_METHOD_MAP[paymentRow.method] || paymentRow.method}
                </span>
              </p>
            )}
            <p className="flex items-center justify-between text-ink-500">
              <span>Subtotal</span>
              <span className="font-semibold text-ink-800">{formatPrice(order.subtotal)}</span>
            </p>
            <p className="flex items-center justify-between text-ink-500">
              <span>Shipping</span>
              {Number(order.shipping_fee) === 0 ? (
                <span className="font-bold text-emerald-600">FREE</span>
              ) : (
                <span className="font-semibold text-ink-800">{formatPrice(order.shipping_fee)}</span>
              )}
            </p>
            <p className="flex items-center justify-between text-ink-500">
              <span>Tax</span>
              <span className="font-semibold text-ink-800">{formatPrice(order.tax)}</span>
            </p>
            {hasDiscount && (
              <p className="flex items-center justify-between text-ink-500">
                <span className="flex items-center gap-2">
                  Discount
                  {order.promo_code && <Badge color="teal">{order.promo_code}</Badge>}
                </span>
                <span className="font-semibold text-emerald-600">−{formatPrice(order.discount)}</span>
              </p>
            )}
            {Number(order.bulk_discount) > 0 && (
              <p className="flex items-center justify-between text-ink-500">
                <span>Multi-buy savings</span>
                <span className="font-semibold text-emerald-600">−{formatPrice(order.bulk_discount)}</span>
              </p>
            )}
            <div className="flex items-center justify-between border-t border-ink-100 pt-3">
              <span className="text-sm font-bold text-ink-900">Total</span>
              <span className="font-display text-xl font-extrabold text-customer-dark">
                {formatPrice(order.total)}
              </span>
            </div>
          </div>
        </Card>
      </div>

      {/* ── Action bar ──────────────────────────────────────────────── */}
      <Card className="flex flex-wrap items-center gap-2 p-4">
        {CANCELLABLE.includes(order.status) && (
          <Button
            variant="outline"
            className="!border-red-200 !text-red-600 hover:!bg-red-50"
            onClick={() => setCancelOpen(true)}
          >
            Cancel order
          </Button>
        )}
        <LinkButton to="/account/support" variant="outline">
          <LifeBuoy className="h-4 w-4" /> Need help?
        </LinkButton>
        <Button variant="ghost" onClick={() => setPrintJob({ type: 'order' })}>
          <Download className="h-4 w-4" /> Print order receipt
        </Button>
        <span className="ml-auto text-xs text-ink-400">
          Ordered by {profile?.full_name || 'you'} on {formatDate(order.created_at)}
        </span>
      </Card>

      {/* ── Print receipt portal (order / refund) ──────────────────── */}
      <PrintReceipt
        open={!!printJob}
        type={printJob?.type || 'order'}
        order={order}
        refund={printJob?.refund}
        customerName={profile?.full_name}
        onClose={() => setPrintJob(null)}
      />

      {/* Cancel confirm */}
      <ConfirmDialog
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        onConfirm={confirmCancel}
        loading={cancelling}
        title="Cancel this order?"
        message={`Order ${order.order_number} will be cancelled. This cannot be undone.`}
        confirmText="Yes, cancel order"
      />

      {/* Write review modal */}
      {reviewItem && (
        <Modal
          open
          title="Write a review"
          description={reviewItem.product_name}
          onClose={() => setReviewItem(null)}
        >
          <form onSubmit={submitReview} className="space-y-4">
            <Field label="Your rating" required error={reviewErrors.rating}>
              <RatingStars
                value={reviewForm.rating}
                size="lg"
                onChange={(v) => setReviewForm((f) => ({ ...f, rating: v }))}
              />
            </Field>
            <Field label="Title" error={reviewErrors.title}>
              <Input
                value={reviewForm.title}
                onChange={(e) => setReviewForm((f) => ({ ...f, title: e.target.value }))}
                placeholder="Great quality, fast delivery…"
                maxLength={120}
              />
            </Field>
            <Field label="Comment" required error={reviewErrors.comment}>
              <Textarea
                rows={4}
                value={reviewForm.comment}
                onChange={(e) => setReviewForm((f) => ({ ...f, comment: e.target.value }))}
                placeholder="Share details about fit, quality and your experience…"
              />
            </Field>
            <div className="flex justify-end gap-2 pt-1">
              <Button variant="outline" onClick={() => setReviewItem(null)} disabled={submittingReview}>
                Cancel
              </Button>
              <Button type="submit" loading={submittingReview}>
                Submit review
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {/* Request return modal */}
      {returnItem && (
        <Modal
          open
          title="Request a return"
          description={`${returnItem.product_name} · ${returnItem.quantity} × ${formatPrice(returnItem.unit_price)}`}
          onClose={() => setReturnItem(null)}
        >
          <form onSubmit={submitReturn} className="space-y-4">
            <Field label="Reason" required error={returnErrors.reason}>
              <Select
                value={returnForm.reason}
                onChange={(e) => setReturnForm((f) => ({ ...f, reason: e.target.value }))}
                options={RETURN_REASONS.map((r) => ({ value: r, label: r }))}
                placeholder="Select a reason"
                error={returnErrors.reason}
              />
            </Field>
            <Field label="Description" hint="Optional — photos or extra context help us resolve faster.">
              <Textarea
                rows={4}
                value={returnForm.description}
                onChange={(e) => setReturnForm((f) => ({ ...f, description: e.target.value }))}
                placeholder="Describe the issue with this item…"
              />
            </Field>
            <div className="flex justify-end gap-2 pt-1">
              <Button variant="outline" onClick={() => setReturnItem(null)} disabled={submittingReturn}>
                Cancel
              </Button>
              <Button type="submit" loading={submittingReturn}>
                Submit request
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  )
}
