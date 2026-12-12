import { useCallback, useEffect, useState } from 'react'
import { Search, Package, PackageX, AlertTriangle, SlidersHorizontal } from 'lucide-react'
import {
  Card,
  PageHeader,
  DataTable,
  Pagination,
  Input,
  Button,
  Badge,
  StatusBadge,
  Modal,
  Field,
  Toggle,
} from '../../components/ui'
import { adminService } from '../../services/adminService'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { formatNumber, formatDate, cn } from '../../utils/format'
import { PRODUCT_STATUS_MAP, LOW_STOCK_THRESHOLD } from '../../constants'

const PER_PAGE = 12

/** Inventory management — adjust stock levels and thresholds for assigned products. */
export default function Inventory() {
  const { profile } = useAuth()
  const adminId = profile?.role === 'admin' ? profile.id : null
  const toast = useToast()

  const [search, setSearch] = useState('')
  const [debounced, setDebounced] = useState('')
  const [lowOnly, setLowOnly] = useState(false)
  const [page, setPage] = useState(1)
  const [items, setItems] = useState([])
  const [total, setTotal] = useState(0)
  const [pages, setPages] = useState(1)
  const [loading, setLoading] = useState(true)
  const [lowCount, setLowCount] = useState(0)
  const [adjustItem, setAdjustItem] = useState(null)
  const [form, setForm] = useState({ stock: '', threshold: '' })
  const [formErrors, setFormErrors] = useState({})
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 400)
    return () => clearTimeout(t)
  }, [search])

  useEffect(() => {
    setPage(1)
  }, [debounced, lowOnly])

  const load = useCallback(async () => {
    setLoading(true)
    const res = await adminService.listInventory({ adminId, page, perPage: PER_PAGE, search: debounced, lowOnly })
    setItems(res.items || [])
    setTotal(res.total || 0)
    setPages(res.pages || 1)
    if (res.error) toast.error(res.error)
    setLoading(false)
  }, [adminId, page, debounced, lowOnly, toast])

  useEffect(() => {
    load()
  }, [load])

  // Accurate platform-wide low-stock count (one cheap count query)
  useEffect(() => {
    adminService.listInventory({ adminId, lowOnly: true, perPage: 1 }).then((res) => setLowCount(res.total || 0))
  }, [adminId])

  const outOfStockOnPage = items.filter((p) => Number(p.stock) === 0).length

  const openAdjust = (p) => {
    setAdjustItem(p)
    setForm({
      stock: String(p.stock ?? 0),
      threshold: String(p.low_stock_threshold ?? LOW_STOCK_THRESHOLD),
    })
    setFormErrors({})
  }

  const quickAdd = (n) => {
    setForm((f) => ({ ...f, stock: String(Math.max(0, Number(f.stock) || 0) + n) }))
  }

  const saveAdjust = async () => {
    const errs = {}
    const stock = Number(form.stock)
    if (form.stock === '' || Number.isNaN(stock)) errs.stock = 'Stock is required.'
    else if (!Number.isInteger(stock) || stock < 0) errs.stock = 'Stock must be a whole number ≥ 0.'
    const threshold = Number(form.threshold)
    if (form.threshold !== '' && (Number.isNaN(threshold) || threshold < 0)) errs.threshold = 'Threshold must be ≥ 0.'
    setFormErrors(errs)
    if (Object.keys(errs).length > 0) return

    setSaving(true)
    const res = await adminService.updateStock(adjustItem.id, {
      stock,
      lowStockThreshold: form.threshold === '' ? LOW_STOCK_THRESHOLD : threshold,
    })
    setSaving(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success(`Stock updated for "${adjustItem.name}".`)
    setAdjustItem(null)
    load()
  }

  const stockCell = (p) => {
    const stock = Number(p.stock) || 0
    const threshold = Number(p.low_stock_threshold ?? LOW_STOCK_THRESHOLD)
    const tone = stock <= 0 ? 'text-red-600' : stock <= threshold ? 'text-amber-600' : 'text-ink-900'
    return (
      <span className="flex items-baseline gap-1">
        <span className={cn('text-base font-extrabold', tone)}>{formatNumber(stock)}</span>
        <span className="text-xs text-ink-400">/ {formatNumber(threshold)}</span>
      </span>
    )
  }

  const columns = [
    {
      key: 'product',
      label: 'Product',
      render: (p) => (
        <div className="flex items-center gap-3">
          {p.images?.[0] ? (
            <img src={p.images[0]} alt="" className="h-10 w-10 shrink-0 rounded-lg border border-ink-100 object-cover" />
          ) : (
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-ink-100 text-ink-400">
              <Package className="h-4 w-4" />
            </span>
          )}
          <div className="min-w-0">
            <p className="truncate font-semibold text-ink-800">{p.name}</p>
            <p className="text-xs text-ink-400">{p.sku || 'No SKU'}</p>
          </div>
        </div>
      ),
    },
    {
      key: 'category',
      label: 'Category',
      render: (p) => <span className="text-ink-600">{p.category?.name || '—'}</span>,
    },
    { key: 'stock', label: 'Current stock', render: stockCell },
    {
      key: 'threshold',
      label: 'Threshold',
      render: (p) => <span className="text-ink-600">{formatNumber(p.low_stock_threshold ?? LOW_STOCK_THRESHOLD)}</span>,
    },
    {
      key: 'status',
      label: 'Status',
      render: (p) => <StatusBadge value={p.status} map={PRODUCT_STATUS_MAP} />,
    },
    {
      key: 'updated',
      label: 'Updated',
      render: (p) => <span className="text-ink-500">{formatDate(p.updated_at)}</span>,
    },
    {
      key: 'actions',
      label: 'Actions',
      align: 'right',
      render: (p) => (
        <Button variant="outline" size="sm" onClick={() => openAdjust(p)}>
          <SlidersHorizontal className="h-3.5 w-3.5" /> Adjust
        </Button>
      ),
    },
  ]

  return (
    <>
      <PageHeader
        title="Inventory"
        description="Keep stock levels healthy — adjust counts and low-stock alerts."
      />

      {/* Summary chips */}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Badge color="indigo" dot>
          {formatNumber(total)} SKUs
        </Badge>
        <Badge color="yellow" dot>
          <AlertTriangle className="h-3 w-3" /> {formatNumber(lowCount)} low stock
        </Badge>
        <Badge color="red" dot>
          <PackageX className="h-3 w-3" /> {formatNumber(outOfStockOnPage)} out of stock
        </Badge>
      </div>

      {/* Filters */}
      <Card className="mb-5 p-4">
        <div className="grid items-center gap-4 sm:grid-cols-[1fr,auto]">
          <Input
            type="search"
            placeholder="Search by product name or SKU…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            leftIcon={Search}
          />
          <Toggle
            checked={lowOnly}
            onChange={setLowOnly}
            label="Low stock only"
            description="Show items at or below their threshold"
          />
        </div>
      </Card>

      <Card className="overflow-hidden">
        <DataTable
          columns={columns}
          data={items}
          loading={loading}
          rowKey="id"
          emptyTitle={lowOnly ? 'No low stock items' : 'No inventory found'}
          emptyDescription={
            debounced
              ? 'No products match your search — try a different name or SKU.'
              : lowOnly
                ? 'Great news — every product is above its low-stock threshold.'
                : 'Add products to your catalog to start tracking stock.'
          }
        />
        <div className="border-t border-ink-100 px-4">
          <Pagination page={page} pages={pages} total={total} onChange={setPage} itemLabel="items" />
        </div>
      </Card>

      {/* Adjust modal */}
      <Modal
        open={!!adjustItem}
        onClose={() => setAdjustItem(null)}
        title="Adjust stock"
        description={adjustItem?.name}
        footer={
          <>
            <Button variant="outline" onClick={() => setAdjustItem(null)} disabled={saving}>
              Cancel
            </Button>
            <Button onClick={saveAdjust} loading={saving}>
              Save changes
            </Button>
          </>
        }
      >
        {adjustItem && (
          <div className="space-y-5">
            <Field label="Current stock" required error={formErrors.stock}>
              <Input
                type="number"
                min="0"
                step="1"
                value={form.stock}
                onChange={(e) => setForm((f) => ({ ...f, stock: e.target.value }))}
                error={formErrors.stock}
              />
              <div className="mt-2 flex gap-2">
                {[10, 50].map((n) => (
                  <Button key={n} variant="outline" size="xs" onClick={() => quickAdd(n)}>
                    +{n}
                  </Button>
                ))}
              </div>
            </Field>
            <Field label="Low stock threshold" error={formErrors.threshold} hint="Alert fires when stock falls to or below this.">
              <Input
                type="number"
                min="0"
                step="1"
                value={form.threshold}
                onChange={(e) => setForm((f) => ({ ...f, threshold: e.target.value }))}
                error={formErrors.threshold}
              />
            </Field>
          </div>
        )}
      </Modal>
    </>
  )
}
