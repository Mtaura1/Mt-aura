import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Search, Users, Mail, Phone, ChevronDown, ChevronUp, ExternalLink } from 'lucide-react'
import {
  Card,
  PageHeader,
  Pagination,
  Input,
  Button,
  StatusBadge,
  Skeleton,
  EmptyState,
} from '../../components/ui'
import { adminService } from '../../services/adminService'
import { useToast } from '../../context/ToastContext'
import { formatPrice, formatDate, formatNumber, initials, cn } from '../../utils/format'
import { ORDER_STATUS_MAP } from '../../constants'

const PER_PAGE = 12

/** Platform-wide customer directory with expandable recent-order panels. */
export default function Customers() {
  const toast = useToast()

  const [search, setSearch] = useState('')
  const [debounced, setDebounced] = useState('')
  const [page, setPage] = useState(1)
  const [items, setItems] = useState([])
  const [total, setTotal] = useState(0)
  const [pages, setPages] = useState(1)
  const [loading, setLoading] = useState(true)
  const [expandedId, setExpandedId] = useState(null)
  const [ordersByCustomer, setOrdersByCustomer] = useState({})
  const [ordersLoadingId, setOrdersLoadingId] = useState(null)

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 400)
    return () => clearTimeout(t)
  }, [search])

  useEffect(() => {
    setPage(1)
    setExpandedId(null)
  }, [debounced])

  const load = useCallback(async () => {
    setLoading(true)
    const res = await adminService.listCustomers({ page, perPage: PER_PAGE, search: debounced })
    setItems(res.items || [])
    setTotal(res.total || 0)
    setPages(res.pages || 1)
    if (res.error) toast.error(res.error)
    setLoading(false)
  }, [page, debounced, toast])

  useEffect(() => {
    load()
  }, [load])

  const toggleOrders = async (customer) => {
    if (expandedId === customer.id) {
      setExpandedId(null)
      return
    }
    setExpandedId(customer.id)
    if (ordersByCustomer[customer.id]) return // cached
    setOrdersLoadingId(customer.id)
    const res = await adminService.getCustomerOrders(customer.id, 5)
    setOrdersLoadingId(null)
    setOrdersByCustomer((prev) => ({ ...prev, [customer.id]: res.data || [] }))
  }

  return (
    <>
      <PageHeader title="Customers" description="People who shop on MT Aura — platform-wide." />

      {/* Search */}
      <Card className="mb-5 p-4">
        <Input
          type="search"
          placeholder="Search customers by name or email…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          leftIcon={Search}
        />
      </Card>

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Card key={i} className="p-5">
              <div className="flex items-center gap-3">
                <Skeleton className="h-11 w-11 rounded-full" />
                <div className="flex-1">
                  <Skeleton className="h-4 w-32" />
                  <Skeleton className="mt-2 h-3 w-44" />
                </div>
              </div>
              <Skeleton className="mt-4 h-14 w-full rounded-xl" />
              <Skeleton className="mt-3 h-9 w-full rounded-lg" />
            </Card>
          ))}
        </div>
      ) : items.length === 0 ? (
        <Card>
          <EmptyState
            icon={Users}
            title="No customers found"
            description={
              debounced
                ? 'No customer matches your search — try a different name or email.'
                : 'Customers will appear here after they register on the storefront.'
            }
          />
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {items.map((c) => {
            const open = expandedId === c.id
            const orders = ordersByCustomer[c.id]
            return (
              <Card key={c.id} className={cn('flex flex-col p-5 transition-shadow', open && 'ring-1 ring-admin/30')}>
                <div className="flex items-start gap-3">
                  {c.avatar_url ? (
                    <img src={c.avatar_url} alt="" className="h-11 w-11 shrink-0 rounded-full object-cover" />
                  ) : (
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-admin to-admin-dark text-sm font-bold text-white">
                      {initials(c.full_name)}
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-bold text-ink-900">{c.full_name || 'Unnamed customer'}</p>
                    <p className="mt-0.5 flex items-center gap-1.5 truncate text-xs text-ink-500">
                      <Mail className="h-3 w-3 shrink-0" /> {c.email}
                    </p>
                    {c.phone && (
                      <p className="mt-0.5 flex items-center gap-1.5 truncate text-xs text-ink-500">
                        <Phone className="h-3 w-3 shrink-0" /> {c.phone}
                      </p>
                    )}
                    <p className="mt-1 text-[11px] text-ink-400">Joined {formatDate(c.created_at)}</p>
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-ink-50 p-3 text-center">
                  <div>
                    <p className="text-[11px] font-medium uppercase tracking-wide text-ink-400">Orders</p>
                    <p className="font-display text-lg font-extrabold text-ink-900">{formatNumber(c.order_count)}</p>
                  </div>
                  <div>
                    <p className="text-[11px] font-medium uppercase tracking-wide text-ink-400">Spent</p>
                    <p className="font-display text-lg font-extrabold text-admin">{formatPrice(c.total_spent)}</p>
                  </div>
                </div>

                <Button variant={open ? 'secondary' : 'outline'} size="sm" fullWidth className="mt-3" onClick={() => toggleOrders(c)}>
                  {open ? 'Hide orders' : 'View orders'}
                  {open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                </Button>

                {open && (
                  <div className="mt-3 rounded-xl border border-ink-100">
                    {ordersLoadingId === c.id ? (
                      <div className="space-y-2.5 p-3.5">
                        {Array.from({ length: 3 }).map((_, i) => (
                          <Skeleton key={i} className="h-9 w-full" />
                        ))}
                      </div>
                    ) : (orders || []).length === 0 ? (
                      <p className="px-3.5 py-6 text-center text-xs text-ink-400">No orders yet from this customer.</p>
                    ) : (
                      <ul className="divide-y divide-ink-50">
                        {orders.map((o) => (
                          <li key={o.id} className="flex items-center gap-2 px-3.5 py-2.5">
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-xs font-bold text-ink-800">{o.order_number}</p>
                              <p className="text-[11px] text-ink-400">{formatDate(o.created_at)}</p>
                            </div>
                            <StatusBadge value={o.status} map={ORDER_STATUS_MAP} />
                            <span className="w-16 text-right text-xs font-bold text-ink-900">{formatPrice(o.total)}</span>
                            <Link
                              to={`/admin/orders/${o.id}`}
                              className="rounded-lg p-1.5 text-ink-400 transition-colors hover:bg-admin-softer hover:text-admin"
                              aria-label={`Open order ${o.order_number}`}
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                            </Link>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </Card>
            )
          })}
        </div>
      )}

      <Card className="mt-5 border-0 bg-transparent shadow-none">
        <Pagination page={page} pages={pages} total={total} onChange={setPage} itemLabel="customers" />
      </Card>
    </>
  )
}
