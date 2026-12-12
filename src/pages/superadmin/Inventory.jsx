import { useCallback, useEffect, useMemo, useState } from 'react'
import { AlertTriangle, Package, PackageX, Pencil, RefreshCw, Search } from 'lucide-react'
import {
  Button,
  Card,
  CardHeader,
  DataTable,
  Field,
  Input,
  Modal,
  PageHeader,
  Pagination,
  StatusBadge,
  Toggle,
} from '../../components/ui'
import { adminService } from '../../services/adminService'
import { PRODUCT_STATUS_MAP } from '../../constants'
import { cn, formatDate, formatNumber } from '../../utils/format'
import { useToast } from '../../context/ToastContext'

const PER_PAGE = 12

function firstImage(images) {
  if (Array.isArray(images)) return images[0] || null
  return images || null
}

export default function Inventory() {
  const toast = useToast()
  const [rows, setRows] = useState([])
  const [total, setTotal] = useState(0)
  const [pages, setPages] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [page, setPage] = useState(1)
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [lowOnly, setLowOnly] = useState(false)
  const [busyId, setBusyId] = useState(null)

  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(searchInput.trim())
      setPage(1)
    }, 400)
    return () => clearTimeout(t)
  }, [searchInput])

  const load = useCallback(async () => {
    setLoading(true)
    const res = await adminService.listInventory({ adminId: null, page, perPage: PER_PAGE, search, lowOnly })
    if (res.error) {
      setError(res.error)
      setRows([])
      setTotal(0)
      setPages(1)
    } else {
      setError(null)
      setRows(res.items)
      setTotal(res.total)
      setPages(res.pages)
    }
    setLoading(false)
  }, [page, search, lowOnly])

  useEffect(() => {
    load()
  }, [load])

  // Summary chips — computed from the fetched page (with filters applied)
  const chips = useMemo(() => {
    const low = rows.filter((r) => Number(r.stock) > 0 && Number(r.stock) <= (r.low_stock_threshold ?? 10)).length
    const out = rows.filter((r) => Number(r.stock) === 0).length
    return { low, out }
  }, [rows])

  // Adjust modal
  const [adjust, setAdjust] = useState(null) // product row
  const [form, setForm] = useState({ stock: '', threshold: '' })
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)

  function openAdjust(product) {
    setAdjust(product)
    setForm({ stock: String(product.stock ?? 0), threshold: String(product.low_stock_threshold ?? 10) })
    setErrors({})
  }

  async function saveAdjust(e) {
    e?.preventDefault?.()
    if (!adjust) return
    const nextErrors = {}
    if (form.stock === '' || Number.isNaN(Number(form.stock))) nextErrors.stock = 'Stock must be a number.'
    else if (Number(form.stock) < 0) nextErrors.stock = 'Stock cannot be negative.'
    if (form.threshold === '' || Number.isNaN(Number(form.threshold))) nextErrors.threshold = 'Threshold must be a number.'
    else if (Number(form.threshold) < 0) nextErrors.threshold = 'Threshold cannot be negative.'
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return

    setSaving(true)
    const res = await adminService.updateStock(adjust.id, {
      stock: Number(form.stock),
      lowStockThreshold: Number(form.threshold),
    })
    setSaving(false)
    if (res.error) {
      toast.error(res.error, 'Update failed')
      return
    }
    toast.success(
      `${adjust.name} now holds ${formatNumber(Number(form.stock))} units (low-stock alert at ${formatNumber(
        Number(form.threshold)
      )}).`,
      'Stock updated'
    )
    setAdjust(null)
    load()
  }

  async function quickRestock(product, add) {
    setBusyId(product.id)
    const res = await adminService.updateStock(product.id, { stock: Number(product.stock || 0) + add })
    setBusyId(null)
    if (res.error) {
      toast.error(res.error, 'Restock failed')
      return
    }
    toast.success(`Added ${add} units — ${product.name} now holds ${formatNumber(Number(product.stock || 0) + add)}.`, 'Stock updated')
    load()
  }

  const columns = [
    {
      key: 'product',
      label: 'Product',
      render: (row) => {
        const img = firstImage(row.images)
        return (
          <div className="flex items-center gap-3">
            {img ? (
              <img src={img} alt="" className="h-10 w-10 shrink-0 rounded-lg border border-ink-100 object-cover" />
            ) : (
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-super-softer text-super">
                <Package className="h-4 w-4" />
              </span>
            )}
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-ink-900">{row.name}</p>
              <p className="truncate font-mono text-xs text-ink-400">{row.sku || '—'}</p>
            </div>
          </div>
        )
      },
    },
    {
      key: 'category',
      label: 'Category',
      render: (row) => <span className="text-ink-600">{row.category?.name || '—'}</span>,
    },
    {
      key: 'stock',
      label: 'Stock',
      align: 'right',
      render: (row) => {
        const thr = row.low_stock_threshold ?? 10
        const out = Number(row.stock) === 0
        const low = !out && Number(row.stock) <= thr
        return (
          <span className={cn('font-bold', out ? 'text-red-600' : low ? 'text-amber-600' : 'text-ink-900')}>
            {formatNumber(row.stock)}
            {low && <span className="ml-1.5 text-[11px] font-semibold uppercase">low</span>}
          </span>
        )
      },
    },
    {
      key: 'threshold',
      label: 'Threshold',
      align: 'right',
      render: (row) => <span className="text-ink-600">{row.low_stock_threshold ?? 10}</span>,
    },
    {
      key: 'status',
      label: 'Status',
      render: (row) => <StatusBadge value={row.status} map={PRODUCT_STATUS_MAP} />,
    },
    {
      key: 'updated',
      label: 'Updated',
      render: (row) => <span className="text-ink-500">{formatDate(row.updated_at)}</span>,
    },
    {
      key: 'actions',
      label: 'Actions',
      align: 'right',
      render: (row) => (
        <div className="flex items-center justify-end gap-1.5">
          <Button
            size="xs"
            variant="outline"
            disabled={busyId === row.id}
            onClick={() => quickRestock(row, 10)}
            title="Add 10 units"
          >
            +10
          </Button>
          <Button
            size="xs"
            variant="outline"
            disabled={busyId === row.id}
            onClick={() => quickRestock(row, 50)}
            title="Add 50 units"
          >
            +50
          </Button>
          <Button size="xs" className="bg-super hover:bg-super-dark focus-visible:ring-super/40" onClick={() => openAdjust(row)}>
            <Pencil className="h-3.5 w-3.5" /> Adjust
          </Button>
        </div>
      ),
    },
  ]

  return (
    <div>
      <PageHeader
        title="Inventory"
        description="Global stock control across every seller and admin — adjust levels and set low-stock alerts."
        actions={
          <Button variant="ghost" size="sm" onClick={load} disabled={loading}>
            <RefreshCw className={cn('h-4 w-4', loading && 'animate-spin')} /> Refresh
          </Button>
        }
      />

      {/* Summary chips */}
      <div className="mb-4 grid gap-3 sm:grid-cols-2">
        <div className="flex items-center gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-amber-800">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/80">
            <AlertTriangle className="h-4 w-4" />
          </span>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wide opacity-70">Low stock on page</p>
            <p className="font-display text-sm font-extrabold">{chips.low} products below threshold</p>
          </div>
        </div>
        <div className="flex items-center gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-red-700">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/80">
            <PackageX className="h-4 w-4" />
          </span>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wide opacity-70">Out of stock on page</p>
            <p className="font-display text-sm font-extrabold">{chips.out} products at zero</p>
          </div>
        </div>
      </div>

      {/* Filters */}
      <Card className="mb-4">
        <CardHeader title="Filter products" subtitle="Search by product name or SKU, or isolate low-stock items." />
        <div className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="w-full lg:max-w-md">
            <Input
              leftIcon={Search}
              placeholder="Search product name or SKU…"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />
          </div>
          <Toggle
            checked={lowOnly}
            onChange={(v) => {
              setLowOnly(v)
              setPage(1)
            }}
            label="Low stock only"
            description="Show products at or below their threshold"
          />
        </div>
      </Card>

      {error && (
        <Card className="mb-4 flex flex-col items-start gap-2 !border-amber-200 bg-amber-50 p-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm font-medium text-amber-800">Couldn't load inventory — {error}</p>
          <Button size="sm" variant="outline" onClick={load}>
            Try again
          </Button>
        </Card>
      )}

      {!error && (
        <Card>
          <DataTable
            columns={columns}
            data={rows}
            loading={loading && !error}
            emptyTitle="No products found"
            emptyDescription={
              search || lowOnly
                ? 'No products match the current filters — adjust the search or toggle low-stock off.'
                : 'Inventory will populate as soon as products are created.'
            }
          />
          <div className="px-4">
            <Pagination page={page} pages={pages} total={total} onChange={setPage} itemLabel="products" />
          </div>
        </Card>
      )}

      {/* Adjust modal */}
      <Modal
        open={!!adjust}
        onClose={() => !saving && setAdjust(null)}
        title="Adjust stock"
        description={adjust ? adjust.name : ''}
      >
        {adjust && (
          <form onSubmit={saveAdjust} className="space-y-4">
            <div className="flex items-center gap-3 rounded-xl bg-super-softer p-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-white text-super">
                <Package className="h-4 w-4" />
              </span>
              <div className="min-w-0 text-sm">
                <p className="truncate font-bold text-ink-900">{adjust.name}</p>
                <p className="font-mono text-xs text-ink-400">{adjust.sku || '—'}</p>
              </div>
              <div className="ml-auto text-right">
                <p className="text-[11px] font-bold uppercase tracking-wide text-ink-400">Current</p>
                <p className="font-display text-lg font-extrabold text-super-dark">{formatNumber(adjust.stock)}</p>
              </div>
            </div>

            <Field label="Stock on hand" required error={errors.stock}>
              <Input
                type="number"
                min="0"
                step="1"
                value={form.stock}
                onChange={(e) => setForm((f) => ({ ...f, stock: e.target.value }))}
                placeholder="e.g. 120"
              />
            </Field>

            <Field
              label="Low-stock alert threshold"
              required
              error={errors.threshold}
              hint="Inventory highlights this product once stock falls to or below this level."
            >
              <Input
                type="number"
                min="0"
                step="1"
                value={form.threshold}
                onChange={(e) => setForm((f) => ({ ...f, threshold: e.target.value }))}
                placeholder="e.g. 10"
              />
            </Field>

            <div className="flex justify-end gap-2 pt-1">
              <Button variant="outline" onClick={() => setAdjust(null)} disabled={saving}>
                Cancel
              </Button>
              <Button type="submit" className="bg-super hover:bg-super-dark focus-visible:ring-super/40" loading={saving}>
                Save stock
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  )
}
