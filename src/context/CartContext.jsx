import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { useAuth } from './AuthContext'
import { shopService } from '../services/shopService'
import { bulkLineTotal } from '../utils/format'

const CartContext = createContext(null)

/** localStorage key holding the guest cart while nobody is signed in. */
const GUEST_CART_KEY = 'mt_aura_guest_cart'

function readGuestCart() {
  try {
    const raw = window.localStorage.getItem(GUEST_CART_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed.filter((i) => i && i.product) : []
  } catch {
    return []
  }
}

function persistGuestCart(items) {
  try {
    window.localStorage.setItem(GUEST_CART_KEY, JSON.stringify(items))
  } catch {
    /* storage full / private mode — the cart just won't survive a reload */
  }
}

/** A guest cart line keeps a snapshot of the product + variant it bought. */
function guestLine(product, quantity, variant) {
  return {
    id: `g-${Math.random().toString(36).slice(2, 10)}`,
    product_id: product?.id,
    variant_id: variant?.id || null,
    quantity,
    guest: true,
    product: {
      id: product?.id,
      name: product?.name,
      slug: product?.slug,
      price: Number(product?.price) || 0,
      stock: product?.stock ?? null,
      images: Array.isArray(product?.images) ? product.images : [],
      // Per-product delivery settings so the cart can price delivery
      // before the order is re-validated server-side.
      delivery_fee_mode: product?.delivery_fee_mode || 'default',
      delivery_fee: product?.delivery_fee ?? null,
      // Multi-buy tiers snapshot — the cart shows the deal before checkout.
      bulk_pricing: Array.isArray(product?.bulk_pricing) ? product.bulk_pricing : [],
    },
    variant: variant
      ? {
          id: variant.id,
          color: variant.color || '',
          size: variant.size || '',
          material: variant.material || '',
          price_delta: Number(variant.price_delta) || 0,
          stock: variant.stock ?? null,
          image_url: variant.image_url || '',
        }
      : null,
  }
}

export function CartProvider({ children }) {
  const { user, isCustomer } = useAuth()
  const [guestItems, setGuestItems] = useState(readGuestCart)
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(false)

  const isGuest = !user

  // Keep the guest cart persisted whenever it changes
  useEffect(() => {
    if (isGuest) persistGuestCart(guestItems)
  }, [guestItems, isGuest])

  const refreshCart = useCallback(async () => {
    if (!user) {
      setItems([])
      return
    }
    setLoading(true)
    const { data } = await shopService.getCart(user.id)
    setItems(data || [])
    setLoading(false)
  }, [user])

  useEffect(() => {
    refreshCart()
  }, [refreshCart])

  const addToCart = useCallback(
    async (product, quantity = 1, variant = null) => {
      const availableStock = variant?.stock ?? product?.stock
      if (typeof availableStock === 'number' && availableStock <= 0) {
        return { ok: false, error: 'This item is out of stock.' }
      }
      if (!user) {
        // GUEST MODE — snapshot into localStorage, no account needed.
        setGuestItems((prev) => {
          const match = prev.find(
            (i) => i.product_id === product.id && (i.variant_id || null) === (variant?.id || null)
          )
          if (match) {
            return prev.map((i) =>
              i.id === match.id
                ? { ...i, quantity: Math.min(i.quantity + quantity, availableStock ?? i.quantity + quantity) }
                : i
            )
          }
          return [...prev, guestLine(product, quantity, variant)]
        })
        return { ok: true }
      }
      const result = await shopService.addToCart(user.id, product.id, quantity, variant?.id || null)
      if (result.error) return { ok: false, error: result.error }
      await refreshCart()
      return { ok: true }
    },
    [user, refreshCart]
  )

  const updateQuantity = useCallback(
    async (itemId, quantity) => {
      if (quantity <= 0) return removeItem(itemId)
      if (!user) {
        setGuestItems((prev) =>
          prev.map((i) => {
            if (i.id !== itemId) return i
            const max = i.variant?.stock ?? i.product?.stock
            return { ...i, quantity: typeof max === 'number' ? Math.min(quantity, Math.max(max, 1)) : quantity }
          })
        )
        return
      }
      setItems((prev) => prev.map((i) => (i.id === itemId ? { ...i, quantity } : i)))
      await shopService.updateCartItem(itemId, quantity)
      await refreshCart()
    },
    [user] // eslint-disable-line react-hooks/exhaustive-deps
  )

  const removeItem = useCallback(
    async (itemId) => {
      if (!user) {
        setGuestItems((prev) => prev.filter((i) => i.id !== itemId))
        return
      }
      setItems((prev) => prev.filter((i) => i.id !== itemId))
      await shopService.removeCartItem(itemId)
      await refreshCart()
    },
    [refreshCart, user]
  )

  const clearCart = useCallback(async () => {
    if (!user) {
      setGuestItems([])
      persistGuestCart([])
      return
    }
    await shopService.clearCart(user.id)
    setItems([])
  }, [user])

  const activeItems = isGuest ? guestItems : items
  const count = useMemo(() => activeItems.reduce((sum, i) => sum + (i.quantity || 0), 0), [activeItems])
  // Subtotal uses the per-product multi-buy tiers (same rule as checkout),
  // so "buy 2+ save 10%" deals are priced as soon as the quantity qualifies.
  const subtotal = useMemo(
    () =>
      activeItems.reduce((sum, i) => {
        const unit = (Number(i.product?.price) || 0) + Number(i.variant?.price_delta || 0)
        return sum + bulkLineTotal(unit, i.quantity || 1, i.product?.bulk_pricing)
      }, 0),
    [activeItems]
  )

  const value = useMemo(
    () => ({
      items: activeItems,
      isGuest,
      loading,
      count,
      subtotal,
      addToCart,
      updateQuantity,
      removeItem,
      clearCart,
      refreshCart,
    }),
    [activeItems, isGuest, loading, count, subtotal, addToCart, updateQuantity, removeItem, clearCart, refreshCart]
  )

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>
}

export function useCart() {
  const ctx = useContext(CartContext)
  if (!ctx) throw new Error('useCart must be used inside <CartProvider>')
  return ctx
}
