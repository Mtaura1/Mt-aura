import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ImageOff, Star, Trash2 } from 'lucide-react'
import {
  Badge, Button, Card, ConfirmDialog, EmptyState, LinkButton, PageHeader, Skeleton,
} from '../../components/ui'
import { RatingStars } from '../../components/shared/RatingStars'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { shopService } from '../../services/shopService'
import { supabase, getErrorMessage } from '../../lib/supabase'
import { timeAgo } from '../../utils/format'

export default function Reviews() {
  const { user } = useAuth()
  const toast = useToast()

  const [reviews, setReviews] = useState([])
  const [loading, setLoading] = useState(true)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)

  const load = async () => {
    setLoading(true)
    const res = await shopService.listMyReviews(user.id)
    setReviews(res.data || [])
    if (res.error) toast.error(res.error)
    setLoading(false)
  }

  useEffect(() => {
    if (!user?.id) return
    load()
  }, [user?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const confirmDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    const { error } = await supabase
      .from('reviews')
      .delete()
      .eq('id', deleteTarget.id)
      .eq('user_id', user.id)
    setDeleting(false)
    if (error) {
      toast.error(getErrorMessage(error))
      return
    }
    toast.success('Review deleted')
    setDeleteTarget(null)
    load()
  }

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="My Reviews"
        description="Everything you have written about products you purchased."
      />

      {loading ? (
        <div className="space-y-4">
          {[0, 1, 2].map((i) => (
            <Card key={i} className="p-5">
              <div className="flex gap-4">
                <Skeleton className="h-16 w-16 rounded-lg" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-4 w-1/2" />
                  <Skeleton className="h-3 w-full" />
                  <Skeleton className="h-3 w-2/3" />
                </div>
              </div>
            </Card>
          ))}
        </div>
      ) : reviews.length === 0 ? (
        <Card>
          <EmptyState
            icon={Star}
            title="No reviews yet"
            description="Reviews are written from your delivered orders — open an order and tap “Write review” on any item."
            action={
              <LinkButton to="/account/orders" variant="outline" size="md">
                Go to my orders
              </LinkButton>
            }
          />
        </Card>
      ) : (
        <div className="space-y-4">
          {reviews.map((r) => (
            <Card key={r.id} className="p-5">
              <div className="flex gap-4">
                <Link
                  to={r.product?.slug ? `/product/${r.product.slug}` : '#'}
                  className="h-16 w-16 shrink-0 overflow-hidden rounded-lg bg-ink-100"
                >
                  {r.product?.images?.[0] ? (
                    <img
                      src={r.product.images[0]}
                      alt={r.product?.name}
                      loading="lazy"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <span className="flex h-full w-full items-center justify-center">
                      <ImageOff className="h-5 w-5 text-ink-300" />
                    </span>
                  )}
                </Link>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {r.product?.slug ? (
                      <Link
                        to={`/product/${r.product.slug}`}
                        className="text-sm font-bold text-ink-800 hover:text-customer-dark"
                      >
                        {r.product?.name || 'Product'}
                      </Link>
                    ) : (
                      <span className="text-sm font-bold text-ink-500">{r.product?.name || 'Product unavailable'}</span>
                    )}
                    <Badge color={r.status === 'approved' ? 'green' : 'yellow'} dot>
                      {r.status === 'approved' ? 'Published' : 'Pending approval'}
                    </Badge>
                  </div>
                  <RatingStars value={r.rating} size="sm" className="mt-1" />
                  {r.title && <p className="mt-2 text-sm font-semibold text-ink-800">{r.title}</p>}
                  {r.comment && <p className="mt-1 text-sm leading-relaxed text-ink-600">{r.comment}</p>}
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs text-ink-400">Written {timeAgo(r.created_at)}</span>
                    <div className="flex items-center gap-1.5">
                      {r.product?.slug && (
                        <LinkButton to={`/product/${r.product.slug}`} size="xs" variant="outline">
                          View product
                        </LinkButton>
                      )}
                      <Button
                        size="xs"
                        variant="ghost"
                        className="!text-red-600 hover:!bg-red-50"
                        onClick={() => setDeleteTarget(r)}
                      >
                        <Trash2 className="h-3.5 w-3.5" /> Delete
                      </Button>
                    </div>
                  </div>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
        loading={deleting}
        title="Delete this review?"
        message={
          deleteTarget
            ? `Your review of "${deleteTarget.product?.name || 'this product'}" will be permanently removed.`
            : ''
        }
        confirmText="Delete review"
      />
    </div>
  )
}
