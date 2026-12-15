import { useEffect, useState } from 'react'
import { PackageSearch, Search, ShieldCheck, Truck } from 'lucide-react'
import {
  Badge, Button, Card, CardHeader, EmptyState, Field, Input, PageHeader, StatusBadge,
} from '../../components/ui'
import { shopService } from '../../services/shopService'
import { marketService } from '../../services/marketService'
import { WhatsAppButton } from '../../components/shared/WhatsAppButton'
import PaymentProofForm from '../../components/shared/PaymentProofForm'
import { formatDateTime, formatPrice } from '../../utils/format'
import { ORDER_FLOW, ORDER_STATUS_MAP, PAYMENT_METHOD_MAP, SUPPORT_PHONE } from '../../constants'
import { useToast } from '../../context/ToastContext'
import { cn } from '../../utils/format'

/**
 * Public order tracking — works for GUEST orders and account orders alike.
 * The buyer enters the order number + the phone used for the order; no login.
 * If the order is a pending bank transfer they can submit their payment proof
 * right here. A WhatsApp contact is always available.
 */

// Never show raw database errors to customers. Messages raised by the RPC
// itself ("We could not find an order …") pass through untouched; anything
// that smells like an internal Postgres problem becomes a calm, actionable
// message pointing at WhatsApp support.
const friendlyTrackingError = (msg) => {
  const text = String(msg || '')
  if (/column|relation|does not exist|permission|policy|42703|42501|42P01/i.test(text)) {
    return 'Order tracking is briefly unavailable — please try again in a minute, or message us on WhatsApp with your order number and we will check it for you right away.'
  }
  if (/failed to fetch|network|fetch failed|timeout/i.test(text)) {
    return 'Network hiccup — please check your connection and try again.'
  }
  return text
}

export default function TrackOrder() {
  const toast = useToast()
  const [whatsapp, setWhatsapp] = useState(SUPPORT_PHONE)
  const [orderNumber, setOrderNumber] = useState('')
  const [phone, setPhone] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [order, setOrder] = useState(null)

  useEffect(() => {
    marketService.getSiteSettings().then((res) => {
      if (res.data?.whatsapp_number) setWhatsapp(res.data.whatsapp_number)
    })
  }, [])

  const track = async (e) => {
    e.preventDefault()
    setError('')
    setOrder(null)
    if (!orderNumber.trim() || !phone.trim()) {
      setError('Enter both your order number and the phone number used for the order.')
      return
    }
    setLoading(true)
    const res = await shopService.trackGuestOrder(orderNumber.trim(), phone.trim())
    setLoading(false)
    if (res.error) {
      setError(friendlyTrackingError(res.error))
      return
    }
    setOrder(res.data)
  }

  const timeline = order?.history?.length
    ? order.history
    : order
      ? [{ status: order.status, note: '', created_at: order.created_at }]
      : []

  const address = order?.shipping_address || {}

  return (
    <div className="container-app px-4 py-8 sm:px-6 lg:px-8">
      <PageHeader
        title="Track your order"
        description="No account needed — enter the order number and the phone you used when ordering."
      />

      <div className="mx-auto grid max-w-5xl gap-6 lg:grid-cols-[380px,1fr]">
        {/* Search card */}
        <Card className="animate-slide-up self-start">
          <CardHeader title="Find my order" subtitle="We match it with your phone number." />
          <form onSubmit={track} className="space-y-4 p-5">
            <Field label="Order number" required>
              <Input
                value={orderNumber}
                onChange={(e) => setOrderNumber(e.target.value.toUpperCase())}
                placeholder="PO-MT-…"
                className="uppercase font-mono"
              />
            </Field>
            <Field label="Phone used for the order" required>
              <Input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+92 3XX XXXXXXX"
              />
            </Field>
            {error && (
              <p className="rounded-lg bg-red-50 px-3 py-2 text-xs font-semibold text-red-600">{error}</p>
            )}
            <Button type="submit" fullWidth loading={loading} className="!bg-customer hover:!bg-customer-darker">
              <Search className="h-4 w-4" /> Track order
            </Button>
            <p className="flex items-start gap-2 text-[11px] leading-relaxed text-ink-400">
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              Your details stay private — the phone number is only used to make sure it is really your order.
            </p>
          </form>
        </Card>

        {/* Result */}
        <div className="space-y-4">
          {!order ? (
            <Card className="animate-slide-up h-full">
              <EmptyState
                icon={PackageSearch}
                title="Your order will appear here"
                description="Enter an order number on the left. You can also send us your order number on WhatsApp and we will check it for you."
                action={
                  <WhatsAppButton
                    number={whatsapp}
                    message="Hello MT Aura! Please help me track my order."
                    label="Ask on WhatsApp"
                  />
                }
              />
            </Card>
          ) : (
            <>
              {/* Status card */}
              <Card className="animate-slide-up">
                <CardHeader
                  title={`Order ${order.order_number}`}
                  subtitle={`Placed ${formatDateTime(order.created_at)}`}
                  action={
                    <div className="flex gap-2">
                      <StatusBadge value={order.status} map={ORDER_STATUS_MAP} />
                      <Badge color={order.payment_status === 'paid' ? 'green' : 'amber'} dot>
                        {order.payment_status === 'paid' ? 'Paid' : 'Payment pending'}
                      </Badge>
                    </div>
                  }
                />
                <div className="p-5">
                  {/* Progress rail */}
                  <ol className="mb-5 grid grid-cols-5 gap-1.5">
                    {ORDER_FLOW.map((s, i) => {
                      const idx = ORDER_FLOW.indexOf(order.status)
                      const done = idx >= i && order.status !== 'cancelled'
                      return (
                        <li key={s} className="flex flex-col items-center gap-1.5">
                          <span
                            className={cn(
                              'h-2 w-full rounded-full transition-all duration-500',
                              done ? 'bg-customer' : 'bg-ink-200',
                              done && i === idx && 'shadow-[0_0_0_4px] shadow-customer-light'
                            )}
                          />
                          <span
                            className={cn(
                              'text-[10px] font-bold uppercase tracking-wide',
                              done ? 'text-customer-dark' : 'text-ink-400'
                            )}
                          >
                            {ORDER_STATUS_MAP[s]?.label || s}
                          </span>
                        </li>
                      )
                    })}
                  </ol>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="rounded-xl bg-ink-50 p-3.5 text-sm">
                      <p className="text-xs font-bold uppercase tracking-wide text-ink-400">Deliver to</p>
                      <p className="mt-1 font-semibold text-ink-800">{address.full_name}</p>
                      <p className="mt-0.5 text-xs leading-relaxed text-ink-500">
                        {[address.line1, address.city, address.postal_code, address.country].filter(Boolean).join(', ')}
                        <br />
                        {address.phone}
                      </p>
                    </div>
                    <div className="rounded-xl bg-ink-50 p-3.5 text-sm">
                      <p className="text-xs font-bold uppercase tracking-wide text-ink-400">Payment</p>
                      <p className="mt-1 font-semibold text-ink-800">
                        {PAYMENT_METHOD_MAP[order.payment_method] || order.payment_method}
                      </p>
                      <p className="mt-1 flex justify-between text-xs text-ink-500">
                        <span>Total</span>
                        <span className="font-display font-extrabold text-ink-900">{formatPrice(order.total)}</span>
                      </p>
                      {order.tracking_number && (
                        <p className="mt-1 flex items-center gap-1.5 text-xs text-ink-600">
                          <Truck className="h-3.5 w-3.5" />
                          {order.carrier || 'Courier'} · {order.tracking_number}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* History notes */}
                  {timeline.length > 1 && (
                    <div className="mt-4 space-y-2">
                      {timeline.map((h, i) => (
                        <p key={i} className="flex gap-2 text-xs text-ink-500 animate-slide-up" style={{ animationDelay: `${i * 60}ms` }}>
                          <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-customer" />
                          <span>
                            <b className="text-ink-700">{ORDER_STATUS_MAP[h.status]?.label || h.status}</b>
                            {h.created_at && <span className="text-ink-400"> · {formatDateTime(h.created_at)}</span>}
                            {h.note && <span className="block text-ink-500">{h.note}</span>}
                          </span>
                        </p>
                      ))}
                    </div>
                  )}
                </div>
              </Card>

              {/* Items */}
              <Card className="animate-slide-up" style={{ animationDelay: '80ms' }}>
                <CardHeader title="Items" subtitle={`${order.items?.length || 0} item(s) in this order`} />
                <div className="divide-y divide-ink-100">
                  {(order.items || []).map((it, i) => (
                    <div key={i} className="flex items-center justify-between gap-3 px-5 py-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-ink-800">{it.product_name}</p>
                        {it.variant_label && (
                          <p className="text-[11px] font-semibold text-ink-500">{it.variant_label}</p>
                        )}
                        <p className="text-xs text-ink-400">Qty {it.quantity}</p>
                      </div>
                      <span className="font-display text-sm font-extrabold text-ink-900">
                        {formatPrice(it.subtotal)}
                      </span>
                    </div>
                  ))}
                </div>
              </Card>

              {/* Advance payment / bank transfer — submit proof while unpaid.
                  Shows for any order with the per-product "advance payment"
                  toggle ON (COD or bank transfer) or classic bank transfers. */}
              {(order.needs_advance_payment || order.payment_method === 'bank_transfer') &&
                order.payment_status !== 'paid' && (
                <PaymentProofForm
                  orderNumber={order.order_number}
                  defaultPhone={phone}
                  defaultAmount={order.total}
                  className="animate-slide-up"
                />
              )}

              {/* WhatsApp help */}
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-center animate-slide-up">
                <p className="text-sm font-bold text-emerald-800">Need help with this order?</p>
                <p className="mt-1 text-xs text-emerald-700">
                  Message us with your order number — we usually reply within minutes.
                </p>
                <WhatsAppButton
                  number={whatsapp}
                  message={`Hello MT Aura! I need help with my order ${order.order_number}.`}
                  label="Chat on WhatsApp"
                  className="mt-3"
                />
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
