import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Bell, CheckCheck, ChevronRight, CreditCard, Package, RotateCcw, Tag, Undo2,
} from 'lucide-react'
import {
  Button, Card, EmptyState, PageHeader, Skeleton, Tabs,
} from '../../components/ui'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { shopService } from '../../services/shopService'
import { cn, timeAgo } from '../../utils/format'

const TYPE_META = {
  order: { icon: Package, cls: 'bg-sky-50 text-sky-600' },
  payment: { icon: CreditCard, cls: 'bg-emerald-50 text-emerald-600' },
  return: { icon: RotateCcw, cls: 'bg-amber-50 text-amber-600' },
  refund: { icon: Undo2, cls: 'bg-violet-50 text-violet-600' },
  promo: { icon: Tag, cls: 'bg-pink-50 text-pink-600' },
  system: { icon: Bell, cls: 'bg-ink-100 text-ink-500' },
}

const TABS = [
  { key: 'all', label: 'All' },
  { key: 'unread', label: 'Unread' },
]

export default function Notifications() {
  const { user } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()

  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState('all')
  const [markingAll, setMarkingAll] = useState(false)

  useEffect(() => {
    if (!user?.id) return
    let mounted = true
    setLoading(true)
    shopService.listMyNotifications(user.id, { limit: 50 }).then((res) => {
      if (!mounted) return
      setItems(res.data || [])
      if (res.error) toast.error(res.error)
      setLoading(false)
    })
    return () => {
      mounted = false
    }
  }, [user?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const unreadCount = useMemo(() => items.filter((n) => !n.is_read).length, [items])
  const visible = tab === 'unread' ? items.filter((n) => !n.is_read) : items

  const markAllRead = async () => {
    setMarkingAll(true)
    const res = await shopService.markAllNotificationsRead(user.id)
    setMarkingAll(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    setItems((prev) => prev.map((n) => ({ ...n, is_read: true })))
    toast.success('All notifications marked as read')
  }

  const openNotification = async (n) => {
    if (!n.is_read) {
      setItems((prev) => prev.map((x) => (x.id === n.id ? { ...x, is_read: true } : x)))
      const res = await shopService.markNotificationRead(n.id)
      if (res.error) toast.error(res.error)
    }
    if (n.link) navigate(n.link)
  }

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="Notifications"
        description={unreadCount > 0 ? `${unreadCount} unread notification${unreadCount === 1 ? '' : 's'}` : 'You are all caught up.'}
        actions={
          <Button
            size="sm"
            variant="outline"
            onClick={markAllRead}
            loading={markingAll}
            disabled={unreadCount === 0}
          >
            <CheckCheck className="h-4 w-4" /> Mark all read
          </Button>
        }
      />

      <Tabs tabs={TABS} active={tab} onChange={setTab} accent="customer" className="mb-5" />

      {loading ? (
        <div className="space-y-3">
          {[0, 1, 2, 3].map((i) => (
            <Card key={i} className="p-4">
              <div className="flex gap-3">
                <Skeleton className="h-10 w-10 rounded-xl" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-4 w-1/2" />
                  <Skeleton className="h-3 w-full" />
                </div>
              </div>
            </Card>
          ))}
        </div>
      ) : visible.length === 0 ? (
        <Card>
          <EmptyState
            icon={Bell}
            title={tab === 'unread' ? 'No unread notifications' : 'No notifications yet'}
            description={
              tab === 'unread'
                ? 'Everything has been read — nice and tidy.'
                : 'Order updates, payment receipts and return decisions will land here.'
            }
          />
        </Card>
      ) : (
        <Card className="divide-y divide-ink-100 overflow-hidden p-0">
          {visible.map((n) => {
            const meta = TYPE_META[n.type] || TYPE_META.system
            const Icon = meta.icon
            return (
              <button
                key={n.id}
                type="button"
                onClick={() => openNotification(n)}
                className={cn(
                  'flex w-full items-start gap-3 px-4 py-4 text-left transition-colors hover:bg-customer-softer/60 sm:px-5',
                  !n.is_read && 'bg-customer-softer/70'
                )}
              >
                <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl', meta.cls)}>
                  <Icon className="h-5 w-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 text-sm font-bold text-ink-800">
                    {n.title}
                    {!n.is_read && <span className="h-2 w-2 shrink-0 rounded-full bg-customer" />}
                  </p>
                  <p className="mt-0.5 text-sm leading-relaxed text-ink-500">{n.message}</p>
                  <p className="mt-1 text-xs text-ink-400">{timeAgo(n.created_at)}</p>
                </div>
                {n.link ? (
                  <span className="flex shrink-0 items-center gap-0.5 text-xs font-bold text-customer-dark">
                    View <ChevronRight className="h-3.5 w-3.5" />
                  </span>
                ) : (
                  <ChevronRight className="mt-2 h-4 w-4 shrink-0 text-ink-300" />
                )}
              </button>
            )
          })}
        </Card>
      )}
    </div>
  )
}
