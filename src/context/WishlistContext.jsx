import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { useAuth } from './AuthContext'
import { shopService } from '../services/shopService'

const WishlistContext = createContext(null)

export function WishlistProvider({ children }) {
  const { user } = useAuth()
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(false)

  const refreshWishlist = useCallback(async () => {
    if (!user) {
      setItems([])
      return
    }
    setLoading(true)
    const { data } = await shopService.getWishlist(user.id)
    setItems(data || [])
    setLoading(false)
  }, [user])

  useEffect(() => {
    refreshWishlist()
  }, [refreshWishlist])

  const ids = useMemo(() => new Set(items.map((i) => i.product_id)), [items])

  const isInWishlist = useCallback((productId) => ids.has(productId), [ids])

  /** Toggle wishlist membership. Returns true when the product was added. */
  const toggleWishlist = useCallback(
    async (productId) => {
      if (!user) return { ok: false, added: false, error: 'Please sign in to save items to your wishlist.' }
      const result = await shopService.toggleWishlist(user.id, productId)
      if (result.error) return { ok: false, added: false, error: result.error }
      await refreshWishlist()
      return { ok: true, added: result.added }
    },
    [user, refreshWishlist]
  )

  const count = items.length

  const value = useMemo(
    () => ({ items, loading, count, ids, isInWishlist, toggleWishlist, refreshWishlist }),
    [items, loading, count, ids, isInWishlist, toggleWishlist, refreshWishlist]
  )

  return <WishlistContext.Provider value={value}>{children}</WishlistContext.Provider>
}

export function useWishlist() {
  const ctx = useContext(WishlistContext)
  if (!ctx) throw new Error('useWishlist must be used inside <WishlistProvider>')
  return ctx
}
