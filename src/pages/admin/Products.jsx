import { useCallback, useEffect, useState } from 'react'
import { Plus, Pencil, Trash2, Search, PackageSearch, Star } from 'lucide-react'
import {
  Card,
  PageHeader,
  DataTable,
  Pagination,
  Input,
  Select,
  Button,
  LinkButton,
  Badge,
  StatusBadge,
  Toggle,
  ConfirmDialog,
} from '../../components/ui'
import { PriceTag } from '../../components/shared/PriceTag'
import { adminService } from '../../services/adminService'
import { marketService } from '../../services/marketService'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { formatNumber } from '../../utils/format'
import { PRODUCT_STATUSES, PRODUCT_STATUS_MAP, LOW_STOCK_THRESHOLD } from '../../constants'

const PER_PAGE = 10

function stockTone(product) {
  const stock = Number(product.stock) || 0
  const threshold = Number(product.low_stock_threshold ?? LOW_STOCK_THRESHOLD)
  if (stock <= 0) return 'red'
  if (stock <= threshold) return 'yellow'
  return 'green'
}

/** Admin product catalog — scoped to products assigned to this admin. */
export default function Products() {
  const { profile } = useAuth()
  const adminId = profile?.role === 'admin' ? profile.id : null
  const toast = useToast()

  const [search, setSearch] = useState('')
  const [debounced, setDebounced] = useState('')
  const [status, setStatus] = useState('')
  const [categorySlug, setCategorySlug] = useState('')
  const [categories, setCategories] = useState([])
  const [page, setPage] = useState(1)
  const [items, setItems] = useState([])
  const [total, setTotal] = useState(0)
  const [pages, setPages] = useState(1)
  const [loading, setLoading] = useState(true)
  const [counts, setCounts] = useState({ active: 0, draft: 0 })
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)

  // Debounce the search input
  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 400)
    return () => clearTimeout(t)
  }, [search])

  // Any filter change resets pagination
  useEffect(() => {
    setPage(1)
  }, [debounced, status, categorySlug])

  const load = useCallback(async () => {
    setLoading(true)
    const res = await adminService.listProducts({
      adminId,
      page,
      perPage: PER_PAGE,
      search: debounced,
      status,
      categorySlug,
    })
    setItems(res.items || [])
    setTotal(res.total || 0)
    setPages(res.pages || 1)
    if (res.error) toast.error(res.error)
    setLoading(false)
  }, [adminId, page, debounced, status, categorySlug, toast])

  useEffect(() => {
    load()
  }, [load])

  // Summary chips — cheap count queries (independent of table filters)
  const loadCounts = useCallback(async () => {
    const [active, draft] = await Promise.all([
      adminService.listProducts({ adminId, status: 'active', perPage: 1 }),
      adminService.listProducts({ adminId, status: 'draft', perPage: 1 }),
    ])
    setCounts({ active: active.total || 0, draft: draft.total || 0 })
  }, [adminId])

  useEffect(() => {
    loadCounts()
  }, [loadCounts])

  useEffect(() => {
    marketService.listCategories().then(({ data }) => setCategories(data || []))
  }, [])

  const handleToggleFeatured = async (product, value) => {
    setItems((prev) => prev.map((it) => (it.id === product.id ? { ...it, featured: value } : it)))
    const res = await adminService.toggleFeatured(product.id, value)
    if (res.error) {
      setItems((prev) => prev.map((it) => (it.id === product.id ? { ...it, featured: !value } : it)))
      toast.error(res.error)
    } else {
      toast.success(value ? 'Marked as featured.' : 'Removed from featured.')
    }
  }

  const confirmDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    const res = await adminService.deleteProduct(deleteTarget.id)
    setDeleting(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success('Product deleted.')
    setDeleteTarget(null)
    load()
    loadCounts()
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
              <PackageSearch className="h-4 w-4" />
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
    {
      key: 'price',
      label: 'Price',
      render: (p) => <PriceTag price={p.price} comparePrice={p.compare_price} size="sm" />,
    },
    {
      key: 'stock',
      label: 'Stock',
      render: (p) => (
        <Badge color={stockTone(p)} dot>
          {formatNumber(p.stock)} in stock
        </Badge>
      ),
    },
    {
      key: 'status',
      label: 'Status',
      render: (p) => <StatusBadge value={p.status} map={PRODUCT_STATUS_MAP} />,
    },
    {
      key: 'featured',
      label: 'Featured',
      render: (p) => (
        <span className="inline-flex items-center gap-2">
          <Toggle size="sm" checked={!!p.featured} onChange={(v) => handleToggleFeatured(p, v)} />
          {p.featured && <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />}
        </span>
      ),
    },
    {
      key: 'actions',
      label: 'Actions',
      align: 'right',
      render: (p) => (
        <div className="flex items-center justify-end gap-1.5">
          <LinkButton
            to={`/admin/products/${p.id}/edit`}
            variant="outline"
            size="xs"
            className="px-2"
            aria-label={`Edit ${p.name}`}
          >
            <Pencil className="h-3.5 w-3.5" />
          </LinkButton>
          <Button
            variant="ghost"
            size="xs"
            className="px-2 text-red-600 hover:bg-red-50 hover:text-red-700"
            onClick={() => setDeleteTarget(p)}
            aria-label={`Delete ${p.name}`}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      ),
    },
  ]

  return (
    <>
      <PageHeader
        title="My Products"
        description="The catalog you manage on MT Aura"
        actions={
          <LinkButton to="/admin/products/new" size="sm">
            <Plus className="h-4 w-4" /> New product
          </LinkButton>
        }
      />

      {/* Summary chips */}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Badge color="indigo" dot>
          {formatNumber(total)} total
        </Badge>
        <Badge color="green" dot>
          {formatNumber(counts.active)} active
        </Badge>
        <Badge color="yellow" dot>
          {formatNumber(counts.draft)} draft
        </Badge>
      </div>

      {/* Filter bar */}
      <Card className="mb-5 p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr,170px,200px]">
          <Input
            type="search"
            placeholder="Search products by name…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            leftIcon={Search}
          />
          <Select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            options={PRODUCT_STATUSES}
            placeholder="All statuses"
            aria-label="Filter by status"
          />
          <Select
            value={categorySlug}
            onChange={(e) => setCategorySlug(e.target.value)}
            options={categories.map((c) => ({ value: c.slug, label: c.name }))}
            placeholder="All categories"
            aria-label="Filter by category"
          />
        </div>
      </Card>

      {/* Table */}
      <Card className="overflow-hidden">
        <DataTable
          columns={columns}
          data={items}
          loading={loading}
          rowKey="id"
          emptyTitle="No products found"
          emptyDescription={
            debounced || status || categorySlug
              ? 'Try adjusting your filters or search terms.'
              : 'Publish your first product to start selling.'
          }
          emptyAction={
            !debounced && !status && !categorySlug ? (
              <LinkButton to="/admin/products/new" size="sm">
                <Plus className="h-4 w-4" /> Add product
              </LinkButton>
            ) : undefined
          }
        />
        <div className="border-t border-ink-100 px-4">
          <Pagination page={page} pages={pages} total={total} onChange={setPage} itemLabel="products" />
        </div>
      </Card>

      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
        loading={deleting}
        title="Delete product"
        message={`Delete "${deleteTarget?.name}" permanently? This cannot be undone and removes it from the storefront.`}
        confirmText="Delete product"
      />
    </>
  )
}
