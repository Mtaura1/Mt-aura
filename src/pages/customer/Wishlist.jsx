import { useState } from 'react'
import { Heart, ImageOff, ShoppingCart, Trash2 } from 'lucide-react'
import { Button, Card, EmptyState, LinkButton, PageHeader, Skeleton } from '../../components/ui'
import { ProductRowCard } from '../../components/market/ProductCard'
import { useCart } from '../../context/CartContext'
import { useWishlist } from '../../context/WishlistContext'
import { useToast } from '../../context/ToastContext'
import { cn } from '../../utils/format'

export default function Wishlist() {
  const { items, count, loading, toggleWishlist } = useWishlist()
  const { addToCart } = useCart()
  const toast = useToast()
  const [busyId, setBusyId] = useState(null)

  const handleAddToCart = async (item) => {
    if (!item.product) return
    setBusyId(item.id)
    const res = await addToCart(item.product, 1)
    setBusyId(null)
    if (res.ok) {
      toast.success(`"${item.product.name.slice(0, 32)}${item.product.name.length > 32 ? '…' : ''}" added to cart`)
    } else if (res.error?.includes('sign in')) {
      toast.warning(res.error, 'Sign in required')
    } else {
      toast.error(res.error || 'Could not add to cart')
    }
  }

  const handleRemove = async (item) => {
    setBusyId(item.id)
    const res = await toggleWishlist(item.product_id)
    setBusyId(null)
    if (res.ok) {
      toast.success(res.added ? 'Saved to wishlist' : 'Removed from wishlist')
    } else {
      toast.error(res.error)
    }
  }

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        title="My Wishlist"
        description={`${count} item${count === 1 ? '' : 's'} saved for later`}
        actions={
          <LinkButton to="/products" variant="outline" size="sm">
            Continue shopping
          </LinkButton>
        }
      />

      {loading ? (
        <div className="grid gap-4 lg:grid-cols-2">
          {[0, 1, 2, 3].map((i) => (
            <Card key={i} className="p-3">
              <div className="flex items-center gap-3">
                <Skeleton className="h-16 w-16 rounded-lg" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-4 w-2/3" />
                  <Skeleton className="h-3 w-1/3" />
                  <Skeleton className="h-5 w-24" />
                </div>
              </div>
            </Card>
          ))}
        </div>
      ) : items.length === 0 ? (
        <Card>
          <EmptyState
            icon={Heart}
            title="Your wishlist is empty"
            description="Tap the heart on any product to save it here for later."
            action={<LinkButton to="/products" size="md">Discover products</LinkButton>}
          />
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {items.map((item) =>
            item.product ? (
              <ProductRowCard
                key={item.id}
                product={item.product}
                actions={
                  <>
                    <Button
                      size="xs"
                      variant="primary"
                      loading={busyId === item.id}
                      disabled={item.product.stock <= 0}
                      onClick={() => handleAddToCart(item)}
                    >
                      <ShoppingCart className="h-3.5 w-3.5" />
                      {item.product.stock <= 0 ? 'Out of stock' : 'Add to cart'}
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="!h-8 !w-8 !rounded-lg !text-red-500 hover:!bg-red-50"
                      disabled={busyId === item.id}
                      onClick={() => handleRemove(item)}
                      aria-label="Remove from wishlist"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </>
                }
              />
            ) : (
              /* Deleted / unavailable product row */
              <div
                key={item.id}
                className="flex items-center gap-3 rounded-xl border border-ink-100 bg-white p-3"
              >
                <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-lg bg-ink-100">
                  <ImageOff className="h-5 w-5 text-ink-300" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className={cn('text-sm font-semibold text-ink-400')}>Product no longer available</p>
                  <p className="text-xs text-ink-400">It may have been removed by the seller.</p>
                </div>
                <Button
                  size="icon"
                  variant="ghost"
                  className="!h-8 !w-8 !rounded-lg !text-red-500 hover:!bg-red-50"
                  disabled={busyId === item.id}
                  onClick={() => handleRemove(item)}
                  aria-label="Remove from wishlist"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            )
          )}
        </div>
      )}
    </div>
  )
}
