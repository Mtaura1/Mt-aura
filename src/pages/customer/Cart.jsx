import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  Banknote, CheckCircle2, Copy, ImageOff, Landmark, MapPin, Minus, Plus,
  ShieldCheck, ShoppingCart, Tag, Trash2, X,
} from 'lucide-react'
import {
  Badge, Button, Card, CardHeader, Checkbox, ConfirmDialog, EmptyState, Field,
  Input, LinkButton, Modal, PageHeader, Select, Skeleton, Textarea,
} from '../../components/ui'
import { useAuth } from '../../context/AuthContext'
import { useCart } from '../../context/CartContext'
import { useToast } from '../../context/ToastContext'
import { shopService } from '../../services/shopService'
import { marketService } from '../../services/marketService'
import { WhatsAppButton } from '../../components/shared/WhatsAppButton'
import PaymentProofForm from '../../components/shared/PaymentProofForm'
import { cn, formatPrice, formatVariantLabel, bulkLineTotal, bulkDiscountAmount, bulkNextTier, bulkTierLabel } from '../../utils/format'
import { isPhone, isRequired, validateForm } from '../../utils/validate'
import { COUNTRIES, PAYMENT_METHOD_MAP } from '../../constants'

const PAYMENT_OPTIONS = [
  {
    value: 'cash_on_delivery',
    label: 'Cash on Delivery',
    desc: 'Pay in cash when your order arrives at your door.',
    icon: Banknote,
  },
  {
    value: 'bank_transfer',
    label: 'Bank Transfer',
    desc: 'Transfer to our account, then upload the payment screenshot. We confirm before shipping.',
    icon: Landmark,
  },
]

const EMPTY_ADDRESS = {
  full_name: '',
  phone: '',
  line1: '',
  line2: '',
  city: '',
  state: '',
  postal_code: '',
  country: 'Pakistan',
  is_default: false,
}

/** Guest checkout uses the same required fields, inline — no saved addresses. */
const GUEST_ADDRESS = {
  ...EMPTY_ADDRESS,
  is_default: undefined,
  email: '',
  notes: '',
}

const ADDRESS_RULES = {
  full_name: (v) => isRequired(v, 'Full name'),
  phone: (v) => isPhone(v),
  line1: (v) => isRequired(v, 'Address line 1'),
  city: (v) => isRequired(v, 'City'),
  postal_code: (v) => isRequired(v, 'Postal code'),
  country: (v) => isRequired(v, 'Country'),
  // Required — every order (guest or member) gets its receipt and all status
  // updates by email, so a reachable inbox must be on the order.
  email: (v) => (!v || !v.trim()
    ? 'Email is required — your receipt and order updates are sent there.'
    : !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim())
      ? 'Enter a valid email address.'
      : null),
}

const addressOneLine = (a) =>
  [a.line1, a.line2, `${a.city}${a.state ? `, ${a.state}` : ''} ${a.postal_code}`, a.country]
    .filter(Boolean)
    .join(', ')

export default function Cart() {
  const { user } = useAuth()
  const cart = useCart()
  const { items, isGuest, count, subtotal, loading: cartLoading, updateQuantity, removeItem, clearCart } = cart
  const toast = useToast()
  const navigate = useNavigate()

  const [settings, setSettings] = useState({
    shipping_fee: 4.99,
    free_shipping_threshold: 99,
    tax_rate: 5,
    whatsapp_number: '',
    bank_transfer_bank_name: '',
    bank_transfer_account_name: '',
    bank_transfer_account_number: '',
    bank_transfer_iban: '',
    bank_transfer_instructions: '',
  })
  const bank = {
    bankName: settings.bank_transfer_bank_name,
    accountName: settings.bank_transfer_account_name,
    accountNumber: settings.bank_transfer_account_number,
    iban: settings.bank_transfer_iban,
    instructions: settings.bank_transfer_instructions,
  }
  const whatsapp = settings.whatsapp_number

  // Addresses (logged-in only)
  const [addresses, setAddresses] = useState([])
  const [addressLoading, setAddressLoading] = useState(true)
  const [selectedAddressId, setSelectedAddressId] = useState(null)
  const [showAddrModal, setShowAddrModal] = useState(false)
  const [addrForm, setAddrForm] = useState(EMPTY_ADDRESS)
  const [addrErrors, setAddrErrors] = useState({})
  const [savingAddr, setSavingAddr] = useState(false)

  // Guest delivery details (inline form)
  const [guestAddr, setGuestAddr] = useState(GUEST_ADDRESS)
  const [guestErrors, setGuestErrors] = useState({})

  // Payment + promo
  const [paymentMethod, setPaymentMethod] = useState('cash_on_delivery')
  const [promoInput, setPromoInput] = useState('')
  const [promoLoading, setPromoLoading] = useState(false)
  const [appliedPromo, setAppliedPromo] = useState(null)

  // Checkout
  const [placing, setPlacing] = useState(false)
  const [placedOrder, setPlacedOrder] = useState(null)
  const [placedPhone, setPlacedPhone] = useState('')
  // Server-side verdict on whether this order needs an advance payment
  // (any ordered product with the "advance payment" toggle ON).
  const [trackInfo, setTrackInfo] = useState(null)
  const [removeTarget, setRemoveTarget] = useState(null)
  const [removing, setRemoving] = useState(false)

  useEffect(() => {
    marketService.getSiteSettings().then((res) => {
      if (res.data && Object.keys(res.data).length > 0) {
        setSettings((s) => ({ ...s, ...res.data }))
      }
    })
  }, [])

  useEffect(() => {
    if (!user?.id) {
      setAddressLoading(false)
      return
    }
    let mounted = true
    setAddressLoading(true)
    shopService.listAddresses(user.id).then((res) => {
      if (!mounted) return
      const list = res.data || []
      setAddresses(list)
      const def = list.find((a) => a.is_default) || list[0]
      if (def) setSelectedAddressId(def.id)
      setAddressLoading(false)
    })
    return () => {
      mounted = false
    }
  }, [user?.id])

  const selectedAddress = useMemo(
    () => addresses.find((a) => a.id === selectedAddressId) || null,
    [addresses, selectedAddressId]
  )

  // Per-product delivery rules (mirrors the server-side re-price):
  // custom lines add their own fee, free/hidden lines add nothing, and the
  // website-wide shipping fee (with its free-shipping threshold) only applies
  // when at least one line uses the 'default' mode.
  const hasDefaultLines = useMemo(
    () => items.some((i) => (i.product?.delivery_fee_mode || 'default') === 'default'),
    [items]
  )
  const customShipTotal = useMemo(
    () =>
      items.reduce((sum, i) => {
        const mode = i.product?.delivery_fee_mode || 'default'
        return mode === 'custom' ? sum + (Number(i.product?.delivery_fee) || 0) : sum
      }, 0),
    [items]
  )

  const freeShipping = useMemo(() => {
    if (!hasDefaultLines) return false
    const threshold = Number(settings.free_shipping_threshold) || 0
    return threshold > 0 && subtotal >= threshold
  }, [subtotal, settings, hasDefaultLines])

  const defaultShipFee = hasDefaultLines && !freeShipping ? Number(settings.shipping_fee) || 0 : 0
  const shippingFee = Number((defaultShipFee + customShipTotal).toFixed(2))
  const tax = useMemo(() => (subtotal * (Number(settings.tax_rate) || 0)) / 100, [subtotal, settings])
  const promoDiscount = useMemo(() => {
    if (!appliedPromo) return 0
    const value = Number(appliedPromo.discount_value) || 0
    if (appliedPromo.discount_type === 'percentage') return (subtotal * value) / 100
    return Math.min(value, subtotal)
  }, [appliedPromo, subtotal])
  const total = Math.max(0, subtotal + shippingFee + tax - promoDiscount)

  // Multi-buy savings — how much the tiers already shave off the cart at the
  // current quantities (the subtotal itself is already priced after tiers).
  const bulkSavings = useMemo(
    () =>
      items.reduce((sum, i) => {
        const unit = (Number(i.product?.price) || 0) + Number(i.variant?.price_delta || 0)
        return sum + bulkDiscountAmount(unit, i.quantity || 1, i.product?.bulk_pricing)
      }, 0),
    [items]
  )

  const applyPromo = async () => {
    const code = promoInput.trim().toUpperCase()
    if (!code) return
    setPromoLoading(true)
    const res = await marketService.validatePromoCode(code)
    setPromoLoading(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    setAppliedPromo(res.data)
    setPromoInput('')
    toast.success(`Promo code ${res.data.code} applied`)
  }

  const openAddressModal = () => {
    setAddrForm(EMPTY_ADDRESS)
    setAddrErrors({})
    setShowAddrModal(true)
  }

  const saveAddress = async (e) => {
    e.preventDefault()
    const errors = validateForm(addrForm, ADDRESS_RULES)
    setAddrErrors(errors)
    if (Object.keys(errors).length > 0) return

    setSavingAddr(true)
    const payload = {
      ...addrForm,
      full_name: addrForm.full_name.trim(),
      line1: addrForm.line1.trim(),
      line2: addrForm.line2?.trim() || '',
      city: addrForm.city.trim(),
      state: addrForm.state?.trim() || '',
      postal_code: addrForm.postal_code.trim(),
    }
    const res = await shopService.addAddress(user.id, payload)
    setSavingAddr(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    setAddresses((prev) => [...prev, res.data])
    setSelectedAddressId(res.data.id)
    setShowAddrModal(false)
    toast.success('Address added', 'You can now deliver to this address.')
  }

  const step = (item, delta) => {
    const next = (item.quantity || 0) + delta
    if (next <= 0) {
      setRemoveTarget(item)
      return
    }
    const maxStock = item.variant?.stock ?? item.product?.stock
    if (typeof maxStock === 'number' && next > maxStock) {
      const variantSuffix = item.variant ? ` (${formatVariantLabel(item.variant)})` : ''
      toast.warning(`Only ${maxStock} unit(s) of "${item.product?.name}"${variantSuffix} in stock.`)
      return
    }
    updateQuantity(item.id, next)
  }

  const handleQtyInput = (item, raw) => {
    const parsed = parseInt(raw, 10)
    if (Number.isNaN(parsed) || parsed < 0) return
    if (parsed === 0) {
      setRemoveTarget(item)
      return
    }
    updateQuantity(item.id, parsed)
  }

  const confirmRemove = async () => {
    if (!removeTarget) return
    setRemoving(true)
    await removeItem(removeTarget.id)
    setRemoving(false)
    toast.success('Item removed from cart')
    setRemoveTarget(null)
  }

  const placeOrder = async () => {
    if (isGuest) {
      // GUEST CHECKOUT — validate the inline delivery details, then call the
      // place_guest_order RPC (prices + stock are re-checked server side).
      const errors = validateForm(guestAddr, ADDRESS_RULES)
      setGuestErrors(errors)
      if (Object.keys(errors).length > 0) {
        toast.warning('Please complete the highlighted delivery details.')
        return
      }
      setPlacing(true)
      const res = await shopService.createGuestOrder({
        address: guestAddr,
        items,
        paymentMethod,
        notes: guestAddr.notes,
      })
      setPlacing(false)
      if (res.error) {
        toast.error(res.error)
        return
      }
      toast.success('Order placed!')
      setPlacedPhone(guestAddr.phone)
      setPlacedOrder(res.data)
      await clearCart()
      return
    }

    if (!selectedAddress) {
      toast.warning('Please select a delivery address first.')
      return
    }
    setPlacing(true)
    const res = await shopService.createOrder({
      userId: user.id,
      address: selectedAddress,
      items: items.map((i) => ({
        product_id: i.product_id,
        variant_id: i.variant_id || null,
        quantity: i.quantity,
      })),
      paymentMethod,
      promoCode: appliedPromo?.code || '',
    })
    setPlacing(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success('Order placed!')
    setPlacedPhone(selectedAddress.phone)
    setPlacedOrder(res.data)
    await clearCart()
  }

  /* ── Success screen (modal only) ───────────────────────────────────── */
  // Ask the server whether this order requires an advance payment — true
  // when any product in it has the toggle ON. Works for guests (no login)
  // and members, COD or bank transfer alike.
  useEffect(() => {
    if (!placedOrder?.order_number || !placedPhone) {
      setTrackInfo(null)
      return
    }
    let alive = true
    shopService.trackGuestOrder(placedOrder.order_number, placedPhone).then(({ data }) => {
      if (alive) setTrackInfo(data || null)
    })
    return () => {
      alive = false
    }
  }, [placedOrder, placedPhone])

  if (placedOrder) {
    const isBank = placedOrder.payment_method === 'bank_transfer'
    const needsAdvance = Boolean(trackInfo?.needs_advance_payment) || isBank
    return (
      <div className="container-app px-4 py-8 sm:px-6 lg:px-8">
        <Modal open onClose={() => navigate('/products')} title="Order confirmed" size="md">
          <div className="flex flex-col items-center py-2 text-center">
            <span className="flex h-16 w-16 items-center justify-center rounded-full bg-customer-softer ring-4 ring-customer-light animate-pop-in">
              <CheckCircle2 className="h-8 w-8 text-customer-dark" />
            </span>
            <h3 className="mt-4 font-display text-xl font-extrabold text-ink-900">Thank you for your order!</h3>
            <p className="mt-1 text-sm text-ink-500">
              Your order has been received and is being processed.
            </p>
            <p className="mt-4 rounded-xl bg-customer-softer px-4 py-2 font-display text-sm font-bold tracking-wide text-customer-dark">
              {placedOrder.order_number}
            </p>
            <div className="mt-4 w-full space-y-1.5 rounded-xl border border-ink-100 p-4 text-sm">
              <p className="flex justify-between text-ink-500">
                <span>Total</span>
                <span className="font-bold text-ink-900">{formatPrice(placedOrder.total)}</span>
              </p>
              <p className="flex justify-between text-ink-500">
                <span>Payment</span>
                <span className="font-semibold text-ink-800">
                  {PAYMENT_METHOD_MAP[placedOrder.payment_method] || placedOrder.payment_method}
                </span>
              </p>
            </div>
            <p className="mt-3 text-xs text-ink-400">
              {isGuest
                ? 'Save your order number — track it any time with your phone number.'
                : 'Track it anytime under My Orders — we also sent you a notification.'}
            </p>

            {/* Advance payment — submit the proof right here (also for COD
                orders whose products have the advance toggle ON) */}
            {needsAdvance && (
              <div className="mt-4 w-full text-left">
                <PaymentProofForm
                  orderNumber={placedOrder.order_number}
                  defaultPhone={placedPhone}
                  defaultAmount={placedOrder.total}
                  className="animate-slide-up"
                />
              </div>
            )}

            {/* WhatsApp contact for questions */}
            {whatsapp && (
              <div className="mt-4 w-full">
                <p className="mb-2 text-xs font-semibold text-ink-500">
                  Questions about your order? Message us — we reply fast.
                </p>
                <WhatsAppButton
                  number={whatsapp}
                  message={`Hello MT Aura! I have a question about my order ${placedOrder.order_number}.`}
                  className="w-full"
                />
              </div>
            )}

            <div className="mt-5 flex w-full flex-col gap-2 sm:flex-row">
              {isGuest ? (
                <Button
                  fullWidth
                  className="!bg-customer hover:!bg-customer-dark active:!bg-customer-darker focus-visible:!ring-customer/40"
                  onClick={() => navigate('/track')}
                >
                  Track my order
                </Button>
              ) : (
                <Button
                  fullWidth
                  className="!bg-customer hover:!bg-customer-dark active:!bg-customer-darker focus-visible:!ring-customer/40"
                  onClick={() => navigate('/account/orders')}
                >
                  View my orders
                </Button>
              )}
              <Button fullWidth variant="outline" onClick={() => navigate('/products')}>
                Continue shopping
              </Button>
            </div>
          </div>
        </Modal>
      </div>
    )
  }

  /* ── Empty cart ──────────────────────────────────────────────────────── */
  if (!cartLoading && items.length === 0) {
    return (
      <div className="container-app px-4 py-8 sm:px-6 lg:px-8">
        <Card className="mx-auto max-w-2xl">
          <EmptyState
            icon={ShoppingCart}
            title="Your cart is empty"
            description="Looks like you have not added anything yet. Explore the marketplace to fill it up."
            action={<LinkButton to="/products" size="md">Continue shopping</LinkButton>}
          />
        </Card>
      </div>
    )
  }

  /* ── Main checkout layout ────────────────────────────────────────────── */
  return (
    <div className="container-app px-4 py-8 sm:px-6 lg:px-8">
      <PageHeader
        title="Shopping cart"
        description={`${count} item${count === 1 ? '' : 's'} ready for checkout · free shipping over ${formatPrice(settings.free_shipping_threshold)}`}
      />

      <div className="grid gap-6 lg:grid-cols-[1fr,420px]">
        {/* Left — items */}
        <div className="space-y-4">
          {cartLoading ? (
            [0, 1, 2].map((i) => (
              <Card key={i} className="p-4">
                <div className="flex gap-4">
                  <Skeleton className="h-20 w-20 rounded-xl" />
                  <div className="flex-1 space-y-2">
                    <Skeleton className="h-4 w-2/3" />
                    <Skeleton className="h-3 w-1/3" />
                    <Skeleton className="h-8 w-40" />
                  </div>
                </div>
              </Card>
            ))
          ) : (
            items.map((item) => {
              const product = item.product
              const price = (Number(product?.price) || 0) + Number(item.variant?.price_delta || 0)
              const tiers = Array.isArray(product?.bulk_pricing) ? product.bulk_pricing : []
              const qty = item.quantity || 1
              const lineTotal = bulkLineTotal(price, qty, tiers)
              const lineSaved = bulkDiscountAmount(price, qty, tiers)
              const nextTier = bulkNextTier(qty, tiers)
              const variantLabel = formatVariantLabel(item.variant)
              const maxStock = item.variant?.stock ?? product?.stock
              const lowStock = typeof maxStock === 'number' && maxStock < item.quantity
              return (
                <Card key={item.id} className="p-4">
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                    <div className="h-20 w-20 shrink-0 overflow-hidden rounded-xl bg-ink-100">
                      {product?.images?.[0] ? (
                        <img
                          src={product.images[0]}
                          alt={product.name}
                          loading="lazy"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <span className="flex h-full w-full items-center justify-center">
                          <ImageOff className="h-5 w-5 text-ink-300" />
                        </span>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      {product?.slug ? (
                        <Link
                          to={`/product/${product.slug}`}
                          className="line-clamp-1 text-sm font-bold text-ink-800 transition-colors hover:text-customer-dark"
                        >
                          {product?.name || 'Product unavailable'}
                        </Link>
                      ) : (
                        <p className="line-clamp-1 text-sm font-bold text-ink-800">
                          {product?.name || 'Product unavailable'}
                        </p>
                      )}
                      {variantLabel && (
                        <p className="mt-0.5 inline-flex items-center rounded-md bg-ink-100 px-2 py-0.5 text-[11px] font-semibold text-ink-600">
                          {variantLabel}
                        </p>
                      )}
                      <p className="mt-0.5 text-xs text-ink-400">
                        {lineSaved > 0 && (
                          <span className="mr-1.5 text-ink-300 line-through">{formatPrice(price)}</span>
                        )}
                        {formatPrice(lineSaved > 0 ? lineTotal / qty : price)} each
                      </p>
                      {lineSaved > 0 && (
                        <p className="mt-0.5 inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700 ring-1 ring-emerald-200">
                          <Tag className="h-3 w-3" /> Multi-buy deal −{formatPrice(lineSaved)}
                        </p>
                      )}
                      {lineSaved === 0 && nextTier && (
                        <p className="mt-0.5 text-[11px] font-semibold text-customer-dark">
                          Add {Math.floor(Number(nextTier.min_qty)) - qty} more → {bulkTierLabel(nextTier).split(' — ')[1]}
                        </p>
                      )}
                      {(product?.delivery_fee_mode || 'default') === 'custom' && (
                        <p className="mt-0.5 text-[11px] font-semibold text-customer-dark">
                          Delivery: {formatPrice(Number(product?.delivery_fee) || 0)}
                        </p>
                      )}
                      {product?.delivery_fee_mode === 'free' && (
                        <p className="mt-0.5 text-[11px] font-semibold text-emerald-600">Free delivery</p>
                      )}
                      <div className="mt-1 flex items-center gap-2">
                        {lowStock && <Badge color="amber" dot>Only {maxStock} left</Badge>}
                        {(maxStock ?? 0) <= 0 && <Badge color="red" dot>Out of stock</Badge>}
                      </div>
                    </div>
                    <div className="flex items-center gap-4">
                      <div className="flex items-center rounded-xl border border-ink-200">
                        <button
                          type="button"
                          onClick={() => step(item, -1)}
                          className="flex h-9 w-9 items-center justify-center rounded-l-xl text-ink-600 transition-colors hover:bg-customer-softer hover:text-customer-dark"
                          aria-label="Decrease quantity"
                        >
                          <Minus className="h-4 w-4" />
                        </button>
                        <input
                          value={item.quantity}
                          onChange={(e) => handleQtyInput(item, e.target.value)}
                          inputMode="numeric"
                          aria-label="Quantity"
                          className="h-9 w-12 border-x border-ink-200 text-center text-sm font-bold text-ink-900 outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => step(item, 1)}
                          className="flex h-9 w-9 items-center justify-center rounded-r-xl text-ink-600 transition-colors hover:bg-customer-softer hover:text-customer-dark"
                          aria-label="Increase quantity"
                        >
                          <Plus className="h-4 w-4" />
                        </button>
                      </div>
                      <span className="w-20 text-right font-display text-base font-extrabold text-ink-900">
                        {formatPrice(lineTotal)}
                      </span>
                      <button
                        type="button"
                        onClick={() => setRemoveTarget(item)}
                        className="rounded-lg p-2 text-ink-400 transition-colors hover:bg-red-50 hover:text-red-600"
                        aria-label="Remove item"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </Card>
              )
            })
          )}
        </div>

        {/* Right — sticky summary + checkout */}
        <div className="lg:sticky lg:top-24 lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto lg:pb-2">
          <Card>
            <CardHeader title="Order summary" subtitle="Review totals before placing your order" />
            <div className="space-y-5 p-5">
              {/* Promo code */}
              <div>
                {appliedPromo ? (
                  <div className="flex items-center gap-2 rounded-xl bg-customer-softer px-3 py-2.5">
                    <Tag className="h-4 w-4 shrink-0 text-customer-dark" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-customer-dark">{appliedPromo.code}</p>
                      {appliedPromo.description && (
                        <p className="truncate text-xs text-ink-500">{appliedPromo.description}</p>
                      )}
                    </div>
                    <span className="text-sm font-bold text-emerald-600">
                      −{formatPrice(promoDiscount)}
                    </span>
                    <button
                      type="button"
                      onClick={() => setAppliedPromo(null)}
                      className="rounded-lg p-1 text-ink-400 transition-colors hover:bg-white hover:text-ink-700"
                      aria-label="Remove promo code"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                ) : (
                  <div className="flex gap-2">
                    <Input
                      placeholder="Promo code"
                      value={promoInput}
                      onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
                      onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), applyPromo())}
                      className="uppercase"
                    />
                    <Button variant="outline" loading={promoLoading} onClick={applyPromo} disabled={!promoInput.trim()}>
                      Apply
                    </Button>
                  </div>
                )}
              </div>

              {/* Totals */}
              <div className="space-y-2.5 border-t border-ink-100 pt-4 text-sm">
                <p className="flex justify-between text-ink-500">
                  <span>Subtotal</span>
                  <span className="font-semibold text-ink-800">{formatPrice(subtotal)}</span>
                </p>
                <p className="flex justify-between text-ink-500">
                  <span>Delivery</span>
                  {shippingFee <= 0 ? (
                    <span className="font-bold text-emerald-600">FREE</span>
                  ) : (
                    <span className="font-semibold text-ink-800">{formatPrice(shippingFee)}</span>
                  )}
                </p>
                {customShipTotal > 0 && (
                  <p className="text-xs text-ink-400">
                    Includes {formatPrice(customShipTotal)} in per-item delivery fees.
                  </p>
                )}
                {hasDefaultLines && !freeShipping && Number(settings.free_shipping_threshold) > 0 && (
                  <p className="text-xs text-ink-400">
                    Add {formatPrice(settings.free_shipping_threshold - subtotal)} more for free shipping on standard items.
                  </p>
                )}
                <p className="flex justify-between text-ink-500">
                  <span>Tax ({Number(settings.tax_rate) || 0}%)</span>
                  <span className="font-semibold text-ink-800">{formatPrice(tax)}</span>
                </p>
                {bulkSavings > 0 && (
                  <p className="flex justify-between text-ink-500">
                    <span className="flex items-center gap-1.5">
                      <Tag className="h-3.5 w-3.5 text-emerald-500" /> Multi-buy savings
                    </span>
                    <span className="font-semibold text-emerald-600">−{formatPrice(bulkSavings)}</span>
                  </p>
                )}
                {promoDiscount > 0 && (
                  <p className="flex justify-between text-ink-500">
                    <span>Discount</span>
                    <span className="font-semibold text-emerald-600">−{formatPrice(promoDiscount)}</span>
                  </p>
                )}
                <div className="flex items-center justify-between border-t border-ink-100 pt-3">
                  <span className="text-sm font-bold text-ink-900">Total</span>
                  <span className="font-display text-xl font-extrabold text-customer-dark">
                    {formatPrice(total)}
                  </span>
                </div>
              </div>

              {/* Step 1 — delivery details (guest form or saved addresses) */}
              <div className="border-t border-ink-100 pt-4 animate-slide-up">
                <div className="mb-3 flex items-center justify-between">
                  <p className="flex items-center gap-2 text-sm font-bold text-ink-900">
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-customer text-[11px] font-bold text-white">1</span>
                    {isGuest ? 'Delivery details' : 'Delivery address'}
                  </p>
                  {!isGuest && (
                    <Button size="xs" variant="outline" onClick={openAddressModal}>
                      <Plus className="h-3.5 w-3.5" /> New address
                    </Button>
                  )}
                </div>

                {isGuest ? (
                  <div className="space-y-3 rounded-xl border border-ink-100 bg-ink-50/60 p-3.5">
                    <p className="text-xs leading-relaxed text-ink-500">
                      Order without an account — just tell us where to deliver. We'll contact you on this number.
                    </p>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field label="Full name" required error={guestErrors.full_name}>
                        <Input
                          value={guestAddr.full_name}
                          onChange={(e) => setGuestAddr((f) => ({ ...f, full_name: e.target.value }))}
                          placeholder="Jane Cooper"
                        />
                      </Field>
                      <Field label="Phone / WhatsApp" required error={guestErrors.phone}>
                        <Input
                          type="tel"
                          value={guestAddr.phone}
                          onChange={(e) => setGuestAddr((f) => ({ ...f, phone: e.target.value }))}
                          placeholder="+92 3XX XXXXXXX"
                        />
                      </Field>
                      <Field
                        label="Email"
                        required
                        error={guestErrors.email}
                        hint="Your receipt and every order update are sent here."
                      >
                        <Input
                          type="email"
                          value={guestAddr.email}
                          onChange={(e) => setGuestAddr((f) => ({ ...f, email: e.target.value }))}
                          placeholder="you@example.com"
                        />
                      </Field>
                      <Field label="Address" required error={guestErrors.line1} className="sm:col-span-2">
                        <Input
                          value={guestAddr.line1}
                          onChange={(e) => setGuestAddr((f) => ({ ...f, line1: e.target.value }))}
                          placeholder="Street address, apartment, landmark…"
                        />
                      </Field>
                      <Field label="City" required error={guestErrors.city}>
                        <Input
                          value={guestAddr.city}
                          onChange={(e) => setGuestAddr((f) => ({ ...f, city: e.target.value }))}
                        />
                      </Field>
                      <Field label="State / Province">
                        <Input
                          value={guestAddr.state}
                          onChange={(e) => setGuestAddr((f) => ({ ...f, state: e.target.value }))}
                        />
                      </Field>
                      <Field label="Postal code" required error={guestErrors.postal_code}>
                        <Input
                          value={guestAddr.postal_code}
                          onChange={(e) => setGuestAddr((f) => ({ ...f, postal_code: e.target.value }))}
                        />
                      </Field>
                      <Field label="Country" required error={guestErrors.country}>
                        <Select
                          value={guestAddr.country}
                          onChange={(e) => setGuestAddr((f) => ({ ...f, country: e.target.value }))}
                          options={COUNTRIES.map((c) => ({ value: c, label: c }))}
                        />
                      </Field>
                      <Field label="Delivery note (optional)" className="sm:col-span-2">
                        <Textarea
                          rows={2}
                          value={guestAddr.notes}
                          onChange={(e) => setGuestAddr((f) => ({ ...f, notes: e.target.value }))}
                          placeholder="e.g. Call before delivery, leave at reception…"
                        />
                      </Field>
                    </div>
                  </div>
                ) : addressLoading ? (
                  <div className="space-y-2">
                    <Skeleton className="h-16 w-full rounded-xl" />
                    <Skeleton className="h-16 w-full rounded-xl" />
                  </div>
                ) : addresses.length === 0 ? (
                  <p className="rounded-xl bg-ink-50 px-3 py-3 text-xs text-ink-500">
                    No saved addresses yet — add one to continue.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {addresses.map((a) => (
                      <label
                        key={a.id}
                        className={cn(
                          'flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition-all',
                          selectedAddressId === a.id
                            ? 'border-customer bg-customer-softer/60 ring-1 ring-customer'
                            : 'border-ink-200 hover:border-customer/50'
                        )}
                      >
                        <input
                          type="radio"
                          name="checkout-address"
                          checked={selectedAddressId === a.id}
                          onChange={() => setSelectedAddressId(a.id)}
                          className="mt-0.5 h-4 w-4 accent-customer"
                        />
                        <div className="min-w-0">
                          <p className="flex items-center gap-1.5 text-sm font-bold text-ink-800">
                            <MapPin className="h-3.5 w-3.5 text-customer-dark" />
                            {a.full_name}
                            {a.is_default && <Badge color="teal">Default</Badge>}
                          </p>
                          <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-ink-500">
                            {addressOneLine(a)} · {a.phone}
                          </p>
                        </div>
                      </label>
                    ))}
                  </div>
                )}
              </div>

              {/* Step 2 — payment method */}
              <div className="border-t border-ink-100 pt-4">
                <p className="mb-3 flex items-center gap-2 text-sm font-bold text-ink-900">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-customer text-[11px] font-bold text-white">2</span>
                  Payment method
                </p>
                <div className="space-y-2">
                  {PAYMENT_OPTIONS.map((opt) => (
                    <label
                      key={opt.value}
                      className={cn(
                        'flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition-all',
                        paymentMethod === opt.value
                          ? 'border-customer bg-customer-softer/60 ring-1 ring-customer'
                          : 'border-ink-200 hover:border-customer/50'
                      )}
                    >
                      <input
                        type="radio"
                        name="checkout-payment"
                        checked={paymentMethod === opt.value}
                        onChange={() => setPaymentMethod(opt.value)}
                        className="mt-0.5 h-4 w-4 accent-customer"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="flex items-center gap-2 text-sm font-bold text-ink-800">
                          <opt.icon className="h-4 w-4 text-customer-dark" /> {opt.label}
                        </p>
                        <p className="mt-0.5 text-xs text-ink-500">{opt.desc}</p>
                        {opt.note && paymentMethod === opt.value && (
                          <p className="mt-1.5 rounded-lg bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-700">
                            {opt.note}
                          </p>
                        )}
                      </div>
                    </label>
                  ))}

                  {/* Bank transfer — account details (edited by the Super Admin) */}
                  {paymentMethod === 'bank_transfer' && (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 animate-slide-up">
                      <p className="text-[11px] font-bold uppercase tracking-wide text-amber-700">Transfer to</p>
                      {bank.bankName && <p className="mt-1 text-sm font-bold text-ink-900">{bank.bankName}</p>}
                      {bank.accountName && <p className="text-sm text-ink-700">Account title: {bank.accountName}</p>}
                      {bank.accountNumber && (
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(bank.accountNumber)
                            toast.success('Account number copied')
                          }}
                          className="mt-1.5 flex w-full items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 text-left transition hover:bg-amber-100"
                        >
                          <span className="font-mono text-sm font-bold text-ink-900">A/C {bank.accountNumber}</span>
                          <Copy className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                        </button>
                      )}
                      {bank.iban && <p className="mt-1 font-mono text-xs text-ink-600">IBAN: {bank.iban}</p>}
                      {bank.instructions && (
                        <p className="mt-2 text-xs leading-relaxed text-ink-600">{bank.instructions}</p>
                      )}
                      <p className="mt-2 rounded-lg bg-white/80 px-2.5 py-1.5 text-[11px] font-semibold text-amber-800">
                        After paying, submit the screenshot, payment date/time and transaction ID — the form appears
                        right after you place the order.
                      </p>
                    </div>
                  )}

                  {/* WhatsApp help */}
                  {whatsapp && (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5">
                      <p className="text-xs font-semibold text-emerald-800">
                        Need help with payment or delivery? Message us on WhatsApp.
                      </p>
                      <WhatsAppButton
                        number={whatsapp}
                        message="Hello MT Aura! I have a question about checkout."
                        className="mt-2 w-full"
                      />
                    </div>
                  )}
                </div>
              </div>

              {/* Place order */}
              <div className="border-t border-ink-100 pt-4">
                <Button
                  size="lg"
                  fullWidth
                  loading={placing}
                  disabled={!isGuest && !selectedAddress}
                  onClick={placeOrder}
                  className="!bg-customer hover:!bg-customer-dark active:!bg-customer-darker focus-visible:!ring-customer/40"
                >
                  <ShieldCheck className="h-5 w-5" />
                  {isGuest ? 'Place order without account · ' : 'Place order · '}
                  {formatPrice(total)}
                </Button>
                <p className="mt-2 text-center text-xs text-ink-400">
                  {isGuest
                    ? 'No account needed — COD or bank transfer. We contact you on WhatsApp if needed.'
                    : 'Buyer protection included on every order.'}
                </p>
              </div>
            </div>
          </Card>
        </div>
      </div>

      {/* New address modal */}
      {showAddrModal && (
        <Modal open title="New delivery address" onClose={() => setShowAddrModal(false)}>
          <form onSubmit={saveAddress} className="grid gap-4 sm:grid-cols-2">
              <Field label="Full name" required error={addrErrors.full_name}>
                <Input
                  value={addrForm.full_name}
                  onChange={(e) => setAddrForm((f) => ({ ...f, full_name: e.target.value }))}
                  placeholder="Jane Cooper"
                />
              </Field>
              <Field label="Phone" required error={addrErrors.phone}>
                <Input
                  type="tel"
                  value={addrForm.phone}
                  onChange={(e) => setAddrForm((f) => ({ ...f, phone: e.target.value }))}
                  placeholder="+1 (555) 000-0000"
                />
              </Field>
              <Field label="Address line 1" required error={addrErrors.line1} className="sm:col-span-2">
                <Input
                  value={addrForm.line1}
                  onChange={(e) => setAddrForm((f) => ({ ...f, line1: e.target.value }))}
                  placeholder="Street address, apartment, suite…"
                />
              </Field>
              <Field label="Address line 2" className="sm:col-span-2">
                <Input
                  value={addrForm.line2}
                  onChange={(e) => setAddrForm((f) => ({ ...f, line2: e.target.value }))}
                  placeholder="Unit, floor, landmark (optional)"
                />
              </Field>
              <Field label="City" required error={addrErrors.city}>
                <Input
                  value={addrForm.city}
                  onChange={(e) => setAddrForm((f) => ({ ...f, city: e.target.value }))}
                />
              </Field>
              <Field label="State / Province">
                <Input
                  value={addrForm.state}
                  onChange={(e) => setAddrForm((f) => ({ ...f, state: e.target.value }))}
                />
              </Field>
              <Field label="Postal code" required error={addrErrors.postal_code}>
                <Input
                  value={addrForm.postal_code}
                  onChange={(e) => setAddrForm((f) => ({ ...f, postal_code: e.target.value }))}
                />
              </Field>
              <Field label="Country" required error={addrErrors.country}>
                <Select
                  value={addrForm.country}
                  onChange={(e) => setAddrForm((f) => ({ ...f, country: e.target.value }))}
                  options={COUNTRIES.map((c) => ({ value: c, label: c }))}
                />
              </Field>
              <div className="sm:col-span-2">
                <Checkbox
                  label="Set as default address"
                  description="Future checkouts will preselect this address."
                  checked={addrForm.is_default}
                  onChange={(e) => setAddrForm((f) => ({ ...f, is_default: e.target.checked }))}
                />
              </div>
              <div className="mt-2 flex justify-end gap-2 sm:col-span-2">
                <Button variant="outline" onClick={() => setShowAddrModal(false)} disabled={savingAddr}>
                  Cancel
                </Button>
                <Button type="submit" loading={savingAddr}>
                  Save address
                </Button>
              </div>
            </form>
        </Modal>
      )}

      {/* Remove item confirm */}
      <ConfirmDialog
        open={Boolean(removeTarget)}
        onClose={() => setRemoveTarget(null)}
        onConfirm={confirmRemove}
        loading={removing}
        title="Remove this item?"
        message={
          removeTarget?.product
            ? `"${removeTarget.product.name}" will be removed from your cart.`
            : 'This item will be removed from your cart.'
        }
        confirmText="Remove item"
      />
    </div>
  )
}
