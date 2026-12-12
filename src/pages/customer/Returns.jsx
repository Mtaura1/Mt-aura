import { useEffect, useMemo, useState } from 'react'
import { BadgeDollarSign, ClipboardCheck, RotateCcw, Undo2 } from 'lucide-react'
import {
  Badge, Card, EmptyState, LinkButton, PageHeader, Skeleton, StatusBadge, Tabs,
} from '../../components/ui'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { shopService } from '../../services/shopService'
import { formatDate, formatPrice } from '../../utils/format'
import { RETURN_STATUS_MAP } from '../../constants'

const STEPS = [
  {
    icon: ClipboardCheck,
    title: '1. Request within 14 days',
    text: 'Open a delivered order and tap “Request return” on the item — you have 14 days from delivery.',
  },
  {
    icon: RotateCcw,
    title: '2. We review within 48 hours',
    text: 'Our team checks the request and, once approved, sends you return instructions and a label.',
  },
  {
    icon: BadgeDollarSign,
    title: '3. Refund to your payment method',
    text: 'After the item arrives at our warehouse, your refund is issued to the original payment method.',
  },
]

const TABS = [
  { key: 'all', label: 'All' },
  { key: 'pending', label: 'Pending' },
  { key: 'approved', label: 'Approved' },
  { key: 'rejected', label: 'Rejected' },
  { key: 'completed', label: 'Completed' },
]

export default function Returns() {
  const { user } = useAuth()
  const toast = useToast()

  const [returns, setReturns] = useState([])
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState('all')

  useEffect(() => {
    if (!user?.id) return
    let mounted = true
    setLoading(true)
    shopService.listMyReturns(user.id).then((res) => {
      if (!mounted) return
      setReturns(res.data || [])
      if (res.error) toast.error(res.error)
      setLoading(false)
    })
    return () => {
      mounted = false
    }
  }, [user?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const counts = useMemo(() => {
    const map = { all: returns.length, pending: 0, approved: 0, rejected: 0, completed: 0 }
    returns.forEach((r) => {
      if (map[r.status] !== undefined) map[r.status] += 1
    })
    return map
  }, [returns])

  const visible = tab === 'all' ? returns : returns.filter((r) => r.status === tab)
  const tabsWithCounts = TABS.map((t) => ({ ...t, count: counts[t.key] }))

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        title="Returns & Refunds"
        description="Track return requests and refund progress."
        actions={
          <LinkButton to="/account/orders" variant="outline" size="sm">
            Start a return from an order
          </LinkButton>
        }
      />

      {/* How it works banner */}
      <Card className="mb-6 overflow-hidden border-customer/20 bg-customer-softer/50">
        <div className="grid gap-4 p-5 sm:grid-cols-3">
          {STEPS.map((s) => (
            <div key={s.title} className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-customer text-white">
                <s.icon className="h-5 w-5" />
              </span>
              <div>
                <p className="text-sm font-bold text-ink-800">{s.title}</p>
                <p className="mt-0.5 text-xs leading-relaxed text-ink-500">{s.text}</p>
              </div>
            </div>
          ))}
        </div>
      </Card>

      <Tabs tabs={tabsWithCounts} active={tab} onChange={setTab} accent="customer" className="mb-5" />

      {loading ? (
        <div className="space-y-4">
          {[0, 1].map((i) => (
            <Card key={i} className="p-5">
              <Skeleton className="h-5 w-56" />
              <Skeleton className="mt-3 h-4 w-full" />
              <Skeleton className="mt-2 h-4 w-2/3" />
              <Skeleton className="mt-4 h-8 w-48" />
            </Card>
          ))}
        </div>
      ) : visible.length === 0 ? (
        <Card>
          {tab === 'all' ? (
            <EmptyState
              icon={Undo2}
              title="No return requests yet"
              description="Something not right with a delivery? Open the order and request a return on the item."
              action={
                <LinkButton to="/account/orders" size="md">
                  View my orders
                </LinkButton>
              }
            />
          ) : (
            <EmptyState
              icon={Undo2}
              title="Nothing in this filter"
              description="No return requests match the selected status."
            />
          )}
        </Card>
      ) : (
        <div className="space-y-4">
          {visible.map((r) => {
            const showRefund = ['approved', 'completed'].includes(r.status)
            return (
              <Card key={r.id} className="p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-ink-900">
                      {r.item?.product_name || 'Item'}
                      {r.item?.quantity ? (
                        <span className="ml-2 text-xs font-semibold text-ink-400">
                          × {r.item.quantity}
                          {r.item?.unit_price ? ` · ${formatPrice(r.item.unit_price)} each` : ''}
                        </span>
                      ) : null}
                    </p>
                    <p className="mt-0.5 text-xs text-ink-400">
                      Order <span className="font-semibold text-ink-600">{r.order?.order_number || '—'}</span>
                      {r.order?.total ? ` · ${formatPrice(r.order.total)}` : ''}
                    </p>
                  </div>
                  <StatusBadge value={r.status} map={RETURN_STATUS_MAP} />
                </div>

                <div className="mt-3 space-y-2 text-sm">
                  <p className="text-ink-600">
                    <span className="font-semibold text-ink-700">Reason:</span> {r.reason}
                  </p>
                  {r.description && (
                    <p className="rounded-xl bg-ink-50 px-3.5 py-2.5 text-sm leading-relaxed text-ink-600">
                      {r.description}
                    </p>
                  )}
                  {r.admin_note && (
                    <p className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm leading-relaxed text-amber-800">
                      <span className="font-bold">Support note:</span> {r.admin_note}
                    </p>
                  )}
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-ink-100 pt-3">
                  <span className="text-xs text-ink-400">Requested {formatDate(r.created_at)}</span>
                  {showRefund && r.refund_amount != null && (
                    <Badge color={r.status === 'completed' ? 'purple' : 'green'}>
                      Refund: {formatPrice(r.refund_amount)}
                    </Badge>
                  )}
                </div>
              </Card>
            )
          })}
        </div>
      )}
    </div>
  )
}
