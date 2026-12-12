import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  ArrowLeft, CheckCircle2, ClipboardList, Download, Home, LifeBuoy, MapPin,
  Package, RotateCcw, Star, Truck, XCircle,
} from 'lucide-react'
import {
  Badge, Button, Card, CardHeader, ConfirmDialog, EmptyState, Field, Input,
  LinkButton, Modal, PageLoader, Select, StatusBadge, Textarea,
} from '../../components/ui'
import { RatingStars } from '../../components/shared/RatingStars'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { shopService } from '../../services/shopService'
import { cn, formatDate, formatDateTime, formatPrice } from '../../utils/format'
import {
  ORDER_FLOW, ORDER_STATUS_MAP, PAYMENT_METHOD_MAP, PAYMENT_STATUS_MAP, RETURN_REASONS,
} from '../../constants'

const STEP_ICONS = {
  pending: ClipboardList,
  confirmed: CheckCircle2,
  processing: Package,
  shipped: Truck,
  delivered: Home,
}

const CANCELLABLE = ['pending', 'confirmed']

function StatusTimeline({ status }) {
  const currentIdx = ORDER_FLOW.indexOf(status)
  return (
    <div className="flex items-start">
      {ORDER_FLOW.map((step, i) => {
        const Icon = STEP_ICONS[step]
        const done = i < currentIdx
        const current = i === currentIdx
        const label = step.charAt(0).toUpperCase() + step.slice(1)
        return (
          <div key={step} className={cn('flex items-center', i < ORDER_FLOW.length - 1 && 'flex-1')}>
            <div className="flex w-16 shrink-0 flex-col items-center gap-1.5 sm:w-20">
              <span
                className={cn(
                  'flex h-10 w-10 items-center justify-center rounded-full transition-colors',
                  done && 'bg-customer text-white',
                  current && 'animate-pulse-soft bg-customer-softer text-customer-dark ring-2 ring-customer',
                  !done && !current && 'bg-ink-100 text-ink-400'
                )}
              >
                <Icon className="h-5 w-5" />
              </span>
              <span
                className={cn(
                  'text-center text-[11px] font-semibold',
                  current ? 'text-customer-dark' : done ? 'text-ink-700' : 'text-ink-400'
                )}
              >
                {label}
              </span>
            </div>
            {i < ORDER_FLOW.length - 1 && (
              <span className={cn('mt-5 h-0.5 flex-1 rounded', i < currentIdx ? 'bg-customer' : 'bg-ink-200')} />
            )}
          </div>
        )
      })}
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

  const [cancelOpen, setCancelOpen] = useState(false)
  const [cancelling, setCancelling] = useState(false)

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

  const load = async () => {
    setLoading(true)
    setNotFound(false)
    const res = await shopService.getMyOrder(user.id, id)
    if (res.error) {
      setNotFound(true)
      setOrder(null)
    } else {
      setOrder(res.data)
      const h = await shopService.getOrderHistory(res.data.id)
      setHistory(h.data || [])
    }
    setLoading(false)
  }

  useEffect(() => {
    if (!user?.id || !id) return
    load()
  }, [user?.id, id]) // eslint-disable-line react-hooks/exhaustive-deps

  // payments embed can come back as an array or object depending on constraints
  const paymentRow = useMemo(() => {
    if (!order?.payment) return null
    return Array.isArray(order.payment) ? order.payment[0] : order.payment
  }, [order])

  const returnedItemIds = useMemo(
    () => new Set((order?.returns || []).map((r) => r.order_item_id)),
    [order]
  )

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
  const address = order.shipping_address || {}
  const hasDiscount = Number(order.discount) > 0

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <Link
        to="/account/orders"
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink-500 transition-colors hover:text-customer-dark"
      >
        <ArrowLeft className="h-4 w-4" /> Back to my orders
      </Link>

      {/* Header card */}
      <Card className="p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-extrabold tracking-tight text-ink-900">
              {order.order_number}
            </h1>
            <p className="mt-1 text-sm text-ink-500">
              Placed {formatDateTime(order.created_at)} · {PAYMENT_METHOD_MAP[order.payment_method] || order.payment_method}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge value={order.status} map={ORDER_STATUS_MAP} />
            <StatusBadge value={order.payment_status} map={PAYMENT_STATUS_MAP} />
          </div>
        </div>
      </Card>

      {/* Timeline / cancelled banner */}
      {cancelled ? (
        <div className="flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 p-5">
          <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-500" />
          <div>
            <p className="text-sm font-bold text-red-700">This order was cancelled</p>
            <p className="mt-1 text-sm text-red-600/90">
              No items will be shipped. If you were charged, any refund is processed to your original payment method.
            </p>
          </div>
        </div>
      ) : (
        <Card className="p-6">
          <StatusTimeline status={order.status} />
        </Card>
      )}

      {/* Live tracking activity (order_status_history) */}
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
          <ol className="space-y-0 px-5 pb-5">
            {history.map((h, i) => {
              const meta = ORDER_STATUS_MAP[h.status]
              const last = i === history.length - 1
              return (
                <li key={h.id} className="relative flex gap-4 pb-6 last:pb-0">
                  {/* connector line */}
                  {!last && (
                    <span
                      className="absolute left-[13px] top-7 h-full w-0.5 bg-ink-100"
                      aria-hidden
                    />
                  )}
                  <span
                    className={cn(
                      'relative mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full',
                      last ? 'bg-customer text-white' : 'bg-customer-softer text-customer-dark'
                    )}
                  >
                    <CheckCircle2 className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="font-bold text-ink-800">
                        {meta?.label || h.status.charAt(0).toUpperCase() + h.status.slice(1)}
                      </span>
                      <span className="text-xs text-ink-400">{formatDateTime(h.created_at)}</span>
                    </p>
                    {h.note && <p className="mt-0.5 text-sm text-ink-500">{h.note}</p>}
                  </div>
                </li>
              )
            })}
          </ol>
        </Card>
      )}

      {/* Items */}
      <Card>
        <CardHeader title={`Items (${order.items?.length || 0})`} subtitle="Rate products or request a return after delivery" />
        <ul className="divide-y divide-ink-100">
          {(order.items || []).map((item) => {
            const img = item.product?.images?.[0]
            const alreadyReturned = returnedItemIds.has(item.id)
            return (
              <li key={item.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center">
                <Link
                  to={item.product?.slug ? `/product/${item.product.slug}` : '#'}
                  className="h-16 w-16 shrink-0 overflow-hidden rounded-xl bg-ink-100"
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
                  <p className="mt-0.5 text-xs text-ink-400">
                    {item.quantity} × {formatPrice(item.unit_price)}
                  </p>
                  {order.status === 'delivered' && (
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

      {/* Address + payment summary */}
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
            <p>
              {[address.city, address.state, address.postal_code].filter(Boolean).join(', ')}
            </p>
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
                  {order.promo_code && (
                    <Badge color="teal">{order.promo_code}</Badge>
                  )}
                </span>
                <span className="font-semibold text-emerald-600">−{formatPrice(order.discount)}</span>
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

      {/* Action bar */}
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
        <Button variant="ghost" onClick={() => window.print()}>
          <Download className="h-4 w-4" /> Download receipt
        </Button>
        <span className="ml-auto text-xs text-ink-400">
          Ordered by {profile?.full_name || 'you'} on {formatDate(order.created_at)}
        </span>
      </Card>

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
            <Field
              label="Description"
              hint="Optional — photos or extra context help us resolve faster."
            >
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
