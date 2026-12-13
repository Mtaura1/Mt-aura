import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { useAuth } from './AuthContext'
import { shopService } from '../services/shopService'

const CartContext = createContext(null)

export function CartProvider({ children }) {
  const { user, isCustomer } = useAuth()
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(false)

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
      if (!user) return { ok: false, error: 'Please sign in to start shopping.' }
      const availableStock = variant?.stock ?? product?.stock
      if (availableStock <= 0) return { ok: false, error: 'This item is out of stock.' }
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
      setItems((prev) => prev.map((i) => (i.id === itemId ? { ...i, quantity } : i)))
      await shopService.updateCartItem(itemId, quantity)
      await refreshCart()
    },
    [user] // eslint-disable-line react-hooks/exhaustive-deps
  )

  const removeItem = useCallback(
    async (itemId) => {
      setItems((prev) => prev.filter((i) => i.id !== itemId))
      await shopService.removeCartItem(itemId)
      await refreshCart()
    },
    [refreshCart]
  )

  const clearCart = useCallback(async () => {
    if (!user) return
    await shopService.clearCart(user.id)
    setItems([])
  }, [user])

  const count = useMemo(() => items.reduce((sum, i) => sum + (i.quantity || 0), 0), [items])
  const subtotal = useMemo(
    () =>
      items.reduce(
        (sum, i) =>
          sum + ((Number(i.product?.price) || 0) + Number(i.variant?.price_delta || 0)) * (i.quantity || 0),
        0
      ),
    [items]
  )

  const value = useMemo(
    () => ({ items, loading, count, subtotal, addToCart, updateQuantity, removeItem, clearCart, refreshCart }),
    [items, loading, count, subtotal, addToCart, updateQuantity, removeItem, clearCart, refreshCart]
  )

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>
}

export function useCart() {
  const ctx = useContext(CartContext)
  if (!ctx) throw new Error('useCart must be used inside <CartProvider>')
  return ctx
}
