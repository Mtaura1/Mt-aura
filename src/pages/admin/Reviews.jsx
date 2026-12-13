import { useCallback, useEffect, useMemo, useState } from 'react'
import { Star, ShieldCheck } from 'lucide-react'
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  DataTable,
  Field,
  Modal,
  PageHeader,
  Pagination,
  Select,
  Textarea,
} from '../../components/ui'
import { supabase, getErrorMessage } from '../../lib/supabase'
import { useToast } from '../../context/ToastContext'
import { formatDateTime, formatPrice, initials, truncate } from '../../utils/format'

const PER_PAGE = 10

const STATUS_OPTIONS = [
  { value: 'pending', label: 'Pending' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
]

/**
 * Admin review moderation desk — approve, reject or remove customer reviews.
 * Gated by the "reviews.moderate" permission (role default for admins).
 */
export default function Reviews() {
  const toast = useToast()
  const [rows, setRows] = useState([])
  const [total, setTotal] = useState(0)
  const [pages, setPages] = useState(1)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [active, setActive] = useState(null)
  const [status, setStatus] = useState('approved')
  const [modNote, setModNote] = useState('')
  const [saving, setSaving] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    const { data, count, error } = await supabase
      .from('reviews')
      .select(
        '*, product:products(id, name, slug, images, price), author:profiles(full_name, email, avatar_url)',
        { count: 'exact' }
      )
      .order('created_at', { ascending: false })
      .range((page - 1) * PER_PAGE, page * PER_PAGE - 1)
    if (error) {
      toast.error(getErrorMessage(error))
      setRows([])
      setTotal(0)
      setPages(1)
    } else {
      setRows(data || [])
      setTotal(count || 0)
      setPages(Math.max(1, Math.ceil((count || 0) / PER_PAGE)))
    }
    setLoading(false)
  }, [page, toast])

  useEffect(() => {
    load()
  }, [load])

  const openReview = (row) => {
    setActive(row)
    setStatus(row.status || 'pending')
    setModNote('')
  }

  const saveStatus = async () => {
    if (!active) return
    setSaving(true)
    const { error } = await supabase
      .from('reviews')
      .update({ status })
      .eq('id', active.id)
    setSaving(false)
    if (error) {
      toast.error(getErrorMessage(error))
      return
    }
    toast.success(`Review ${status}.`)
    setActive(null)
    load()
  }

  const confirmDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    const { error } = await supabase.from('reviews').delete().eq('id', deleteTarget.id)
    setDeleting(false)
    if (error) {
      toast.error(getErrorMessage(error))
      return
    }
    toast.success('Review removed.')
    setDeleteTarget(null)
    load()
  }

  const statusBadge = (value) => {
    if (value === 'approved') return <Badge color="green" dot>Approved</Badge>
    if (value === 'rejected') return <Badge color="red" dot>Rejected</Badge>
    return <Badge color="yellow" dot>Pending</Badge>
  }

  const columns = useMemo(
    () => [
      {
        key: 'product',
        label: 'Product',
        render: (r) => (
          <div className="min-w-0">
            <p className="truncate font-medium text-ink-700">{r.product?.name || 'Deleted product'}</p>
            <p className="text-xs text-ink-400">{formatPrice(r.product?.price)}</p>
          </div>
        ),
      },
      {
        key: 'author',
        label: 'Customer',
        render: (r) => (
          <div className="min-w-0">
            <p className="truncate font-medium text-ink-700">{r.author?.full_name || 'Unknown'}</p>
            <p className="truncate text-xs text-ink-400">{r.author?.email || '—'}</p>
          </div>
        ),
      },
      {
        key: 'rating',
        label: 'Rating',
        render: (r) => (
          <span className="inline-flex items-center gap-1 font-semibold text-amber-500">
            <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" /> {r.rating}/5
          </span>
        ),
      },
      {
        key: 'review',
        label: 'Review',
        render: (r) => (
          <div className="min-w-0">
            <p className="truncate text-ink-700">{truncate(r.title, 40) || '—'}</p>
            <p className="truncate text-xs text-ink-400">{truncate(r.comment, 60) || '—'}</p>
          </div>
        ),
      },
      {
        key: 'status',
        label: 'Status',
        render: (r) => statusBadge(r.status),
      },
      {
        key: 'created',
        label: 'Posted',
        render: (r) => <span className="text-xs text-ink-500">{formatDateTime(r.created_at)}</span>,
      },
      {
        key: 'actions',
        label: 'Actions',
        align: 'right',
        render: (r) => (
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => openReview(r)}>
              Moderate
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="text-red-500 hover:bg-red-50 hover:text-red-600"
              onClick={() => setDeleteTarget(r)}
            >
              Remove
            </Button>
          </div>
        ),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  )

  return (
    <div>
      <PageHeader
        title="Reviews"
        description="Moderate customer reviews — approve them for the storefront, reject, or remove abuse."
      />

      <Card className="overflow-hidden">
        <DataTable
          columns={columns}
          data={rows}
          loading={loading}
          rowKey="id"
          emptyTitle="No reviews yet"
          emptyDescription="Customer reviews of your products will appear here for moderation."
        />
        <div className="border-t border-ink-100 px-4">
          <Pagination page={page} pages={pages} total={total} onChange={setPage} itemLabel="reviews" />
        </div>
      </Card>

      {/* Moderate modal */}
      <Modal
        open={!!active}
        onClose={() => setActive(null)}
        title="Moderate review"
        description={active ? `Posted ${formatDateTime(active.created_at)}` : ''}
        footer={
          <>
            <Button variant="ghost" onClick={() => setActive(null)} disabled={saving}>
              Cancel
            </Button>
            <Button onClick={saveStatus} loading={saving}>
              <ShieldCheck className="h-4 w-4" /> Save decision
            </Button>
          </>
        }
      >
        {active && (
          <div className="space-y-4">
            <div className="rounded-xl bg-ink-50 p-4">
              <div className="flex items-center gap-3">
                {active.author?.avatar_url ? (
                  <img src={active.author.avatar_url} alt="" className="h-9 w-9 rounded-full object-cover" />
                ) : (
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-admin to-admin-dark text-xs font-bold text-white">
                    {initials(active.author?.full_name)}
                  </span>
                )}
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-ink-800">{active.author?.full_name || 'Unknown'}</p>
                  <p className="truncate text-xs text-ink-400">{active.author?.email || '—'}</p>
                </div>
                <span className="ml-auto inline-flex items-center gap-1 font-semibold text-amber-500">
                  <Star className="h-4 w-4 fill-amber-400 text-amber-400" /> {active.rating}/5
                </span>
              </div>
              {active.title && <p className="mt-3 text-sm font-bold text-ink-800">{active.title}</p>}
              {active.comment && (
                <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-ink-600">{active.comment}</p>
              )}
              <p className="mt-3 text-xs text-ink-400">On: {active.product?.name || 'Deleted product'}</p>
            </div>
            <Field label="Decision">
              <Select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                options={STATUS_OPTIONS}
              />
            </Field>
            <Textarea
              rows={2}
              value={modNote}
              onChange={(e) => setModNote(e.target.value)}
              placeholder="Internal note (optional)"
            />
          </div>
        )}
      </Modal>

      {/* Delete confirm */}
      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
        loading={deleting}
        title="Remove this review?"
        description="The review will be deleted permanently. The customer is not notified."
        confirmText="Remove review"
      />
    </div>
  )
}
