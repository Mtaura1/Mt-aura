import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { FilePen, PackageSearch, Pencil, Plus, Search, Star, Trash2, UserCog } from 'lucide-react'
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  DataTable,
  Field,
  Input,
  Modal,
  PageHeader,
  Pagination,
  Select,
  StatusBadge,
  Textarea,
  Toggle,
} from '../../components/ui'
import { PriceTag } from '../../components/shared/PriceTag'
import { platformService } from '../../services/platformService'
import { adminService } from '../../services/adminService'
import { useToast } from '../../context/ToastContext'
import { LOW_STOCK_THRESHOLD, PRODUCT_STATUSES, PRODUCT_STATUS_MAP } from '../../constants'
import { formatNumber } from '../../utils/format'
import { isPositiveNumber, isRequired, validateForm } from '../../utils/validate'

const PER_PAGE = 10

function stockTone(product) {
  const stock = Number(product.stock) || 0
  const threshold = Number(product.low_stock_threshold ?? LOW_STOCK_THRESHOLD)
  if (stock <= 0) return 'red'
  if (stock <= threshold) return 'yellow'
  return 'green'
}

const EMPTY_EDIT = {
  name: '',
  price: '',
  compare_price: '',
  stock: 0,
  status: 'active',
  featured: false,
  category_id: '',
  imagesText: '',
}

/** Super Admin — platform-wide catalog control. */
export default function Products() {
  const toast = useToast()
  const navigate = useNavigate()

  // Filters
  const [search, setSearch] = useState('')
  const [debounced, setDebounced] = useState('')
  const [status, setStatus] = useState('')
  const [categorySlug, setCategorySlug] = useState('')
  const [owner, setOwner] = useState('')
  const [page, setPage] = useState(1)

  const [items, setItems] = useState([])
  const [total, setTotal] = useState(0)
  const [pages, setPages] = useState(1)
  const [loading, setLoading] = useState(true)
  const [admins, setAdmins] = useState([])
  const [categories, setCategories] = useState([])
  const [counts, setCounts] = useState({ active: 0, draft: 0, archived: 0 })

  // Edit modal
  const [editTarget, setEditTarget] = useState(null)
  const [editForm, setEditForm] = useState(EMPTY_EDIT)
  const [editErrors, setEditErrors] = useState({})
  const [savingEdit, setSavingEdit] = useState(false)

  // Assign owner modal
  const [assignTarget, setAssignTarget] = useState(null)
  const [assignValue, setAssignValue] = useState('')
  const [assigning, setAssigning] = useState(false)

  // Delete dialog
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 400)
    return () => clearTimeout(t)
  }, [search])

  useEffect(() => {
    setPage(1)
  }, [debounced, status, categorySlug, owner])

  const load = useCallback(async () => {
    setLoading(true)
    const res = await adminService.listProducts({
      page,
      perPage: PER_PAGE,
      search: debounced,
      status,
      categorySlug,
      adminId: owner || undefined,
    })
    setItems(res.items || [])
    setTotal(res.total || 0)
    setPages(res.pages || 1)
    if (res.error) toast.error(res.error)
    setLoading(false)
  }, [page, debounced, status, categorySlug, owner, toast])

  useEffect(() => {
    load()
  }, [load])

  // Owner options (admins) + category options + summary counts
  useEffect(() => {
    platformService.listUsers({ role: 'admin', perPage: 100 }).then((res) => {
      if (res.error) toast.error(res.error)
      setAdmins(res.items || [])
    })
    platformService.listAllCategories({ withCounts: false }).then((res) => {
      if (res.error) toast.error(res.error)
      setCategories(res.data || [])
    })
    Promise.all([
      adminService.listProducts({ status: 'active', perPage: 1 }),
      adminService.listProducts({ status: 'draft', perPage: 1 }),
      adminService.listProducts({ status: 'archived', perPage: 1 }),
    ]).then(([active, draft, archived]) => {
      setCounts({ active: active.total || 0, draft: draft.total || 0, archived: archived.total || 0 })
    })
  }, [toast])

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

  const openEdit = (p) => {
    setEditTarget(p)
    setEditForm({
      name: p.name || '',
      price: p.price ?? '',
      compare_price: p.compare_price ?? '',
      stock: p.stock ?? 0,
      status: p.status || 'active',
      featured: !!p.featured,
      category_id: p.category_id || '',
      imagesText: (p.images || []).join(', '),
    })
    setEditErrors({})
  }

  const submitEdit = async () => {
    const errors = validateForm(editForm, {
      name: (v) => isRequired(v, 'Name'),
      price: (v) => isPositiveNumber(v, 'Price'),
      compare_price: (v) => (v === '' || v === null ? null : isPositiveNumber(v, 'Compare price')),
      stock: (v) => isPositiveNumber(v, 'Stock'),
    })
    setEditErrors(errors)
    if (Object.keys(errors).length > 0) return
    setSavingEdit(true)
    const patch = {
      name: editForm.name.trim(),
      price: Number(editForm.price),
      compare_price: editForm.compare_price === '' ? null : Number(editForm.compare_price),
      stock: Number(editForm.stock),
      status: editForm.status,
      featured: editForm.featured,
      category_id: editForm.category_id || null,
      images: editForm.imagesText
        .split(/[,\n]/)
        .map((s) => s.trim())
        .filter(Boolean),
    }
    const res = await adminService.updateProduct(editTarget.id, patch)
    setSavingEdit(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success(`${patch.name} was updated.`)
    setEditTarget(null)
    load()
  }

  const openAssign = (p) => {
    setAssignTarget(p)
    setAssignValue(p.assigned_admin || '')
  }

  const submitAssign = async () => {
    if (!assignTarget) return
    setAssigning(true)
    const res = await adminService.updateProduct(assignTarget.id, { assigned_admin: assignValue || null })
    setAssigning(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    const admin = admins.find((a) => a.id === assignValue)
    toast.success(assignValue ? `${admin?.full_name || 'Administrator'} now manages ${assignTarget.name}.` : `${assignTarget.name} is now unassigned.`)
    setAssignTarget(null)
    load()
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
  }

  const adminOptions = admins.map((a) => ({ value: a.id, label: a.full_name || a.email }))
  const hasFilters = debounced || status || categorySlug || owner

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
      key: 'code',
      label: 'Item code',
      render: (p) =>
        p.product_code ? (
          <span className="font-mono text-xs font-semibold tracking-wider text-ink-500">{p.product_code}</span>
        ) : (
          <span className="text-ink-300">—</span>
        ),
    },
    {
      key: 'owner',
      label: 'Owner',
      render: (p) => <span className="text-ink-600">{p.owner?.full_name || '—'}</span>,
    },
    {
      key: 'price',
      label: 'Price',
      render: (p) => <PriceTag price={p.price} comparePrice={p.compare_price} size="sm" />,
    },
    {
      key: 'delivery',
      label: 'Delivery',
      render: (p) => {
        const mode = p.delivery_fee_mode || 'default'
        const cfg = {
          default: { color: 'gray', label: 'Website default' },
          custom: { color: 'indigo', label: `Rs ${Number(p.delivery_fee || 0).toLocaleString()} · custom` },
          free: { color: 'green', label: 'Free delivery' },
          hidden: { color: 'orange', label: 'Hidden' },
        }[mode] || { color: 'gray', label: 'Website default' }
        return <Badge color={cfg.color} dot>{cfg.label}</Badge>
      },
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
          <Button
            variant="outline"
            size="xs"
            className="px-2"
            title="Full editor — edit every detail like the admin console (photos, video, delivery fee, estimates, guarantee, variants…)"
            onClick={() => navigate(`/super-admin/products/${p.id}/edit`)}
            aria-label={`Open full editor for ${p.name}`}
          >
            <FilePen className="h-3.5 w-3.5 text-primary-600" />
          </Button>
          <Button variant="outline" size="xs" className="px-2" title="Quick edit product" onClick={() => openEdit(p)} aria-label={`Edit ${p.name}`}>
            <Pencil className="h-3.5 w-3.5" />
          </Button>
          <Button variant="outline" size="xs" className="px-2" title="Assign owner" onClick={() => openAssign(p)} aria-label={`Assign owner for ${p.name}`}>
            <UserCog className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="xs"
            className="px-2 text-red-600 hover:bg-red-50 hover:text-red-700"
            title="Delete product"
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
        title="Products"
        description="The entire platform catalog — edit, assign and curate every product"
        actions={
          <Button onClick={() => navigate('/super-admin/products/new')}>
            <Plus className="h-4 w-4" /> New product
          </Button>
        }
      />

      {/* Summary chips */}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Badge color="purple" dot>
          {formatNumber(total)} total
        </Badge>
        <Badge color="green" dot>
          {formatNumber(counts.active)} active
        </Badge>
        <Badge color="gray" dot>
          {formatNumber(counts.draft)} draft
        </Badge>
        <Badge color="orange" dot>
          {formatNumber(counts.archived)} archived
        </Badge>
      </div>

      {/* Filters */}
      <Card className="mb-5 p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr,150px,170px,170px]">
          <Input
            type="search"
            placeholder="Search products by name…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            leftIcon={Search}
          />
          <Select value={status} onChange={(e) => setStatus(e.target.value)} options={PRODUCT_STATUSES} placeholder="All statuses" aria-label="Filter by status" />
          <Select
            value={owner}
            onChange={(e) => setOwner(e.target.value)}
            options={adminOptions}
            placeholder="All owners"
            aria-label="Filter by owner"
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
          emptyDescription={hasFilters ? 'Try adjusting your filters or search terms.' : 'Products created by administrators will appear here.'}
        />
        <div className="border-t border-ink-100 px-4">
          <Pagination page={page} pages={pages} total={total} onChange={setPage} itemLabel="products" />
        </div>
      </Card>

      {/* Edit product */}
      <Modal
        open={!!editTarget}
        onClose={() => !savingEdit && setEditTarget(null)}
        title="Quick edit product"
        description={
          editTarget
            ? `Update ${editTarget.name} — changes go live immediately. For photos, video, delivery and variants, use the full editor.`
            : ''
        }
        size="lg"
        footer={
          <>
            <Button
              variant="ghost"
              className="mr-auto"
              onClick={() => {
                const id = editTarget?.id
                setEditTarget(null)
                if (id) navigate(`/super-admin/products/${id}/edit`)
              }}
            >
              <FilePen className="h-4 w-4" /> Full editor
            </Button>
            <Button variant="outline" onClick={() => setEditTarget(null)} disabled={savingEdit}>
              Cancel
            </Button>
            <Button onClick={submitEdit} loading={savingEdit}>
              Save changes
            </Button>
          </>
        }
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name" required error={editErrors.name} className="sm:col-span-2">
            <Input
              value={editForm.name}
              error={editErrors.name}
              onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
              placeholder="Product name"
            />
          </Field>
          <Field label="Price (PKR)" required error={editErrors.price}>
            <Input
              type="number"
              min="0"
              step="0.01"
              value={editForm.price}
              error={editErrors.price}
              onChange={(e) => setEditForm({ ...editForm, price: e.target.value })}
            />
          </Field>
          <Field label="Compare price (PKR)" error={editErrors.compare_price} hint="Optional — shows a discount badge.">
            <Input
              type="number"
              min="0"
              step="0.01"
              value={editForm.compare_price}
              error={editErrors.compare_price}
              onChange={(e) => setEditForm({ ...editForm, compare_price: e.target.value })}
            />
          </Field>
          <Field label="Stock" required error={editErrors.stock}>
            <Input
              type="number"
              min="0"
              value={editForm.stock}
              error={editErrors.stock}
              onChange={(e) => setEditForm({ ...editForm, stock: e.target.value })}
            />
          </Field>
          <Field label="Status">
            <Select value={editForm.status} onChange={(e) => setEditForm({ ...editForm, status: e.target.value })} options={PRODUCT_STATUSES} />
          </Field>
          <Field label="Category" hint="Where the product lives on the storefront.">
            <Select
              value={editForm.category_id}
              onChange={(e) => setEditForm({ ...editForm, category_id: e.target.value })}
              options={[{ value: '', label: 'Uncategorized' }, ...categories.map((c) => ({ value: c.id, label: c.name }))]}
            />
          </Field>
          <div className="rounded-xl border border-ink-100 p-3.5">
            <Toggle
              checked={editForm.featured}
              onChange={(v) => setEditForm({ ...editForm, featured: v })}
              label="Featured"
              description="Highlight on the storefront home page."
            />
          </div>
          <Field
            label="Images"
            hint="Comma-separated image URLs — the first one is the cover."
            className="sm:col-span-2"
          >
            <Textarea
              rows={3}
              value={editForm.imagesText}
              onChange={(e) => setEditForm({ ...editForm, imagesText: e.target.value })}
              placeholder="https://…/a.jpg, https://…/b.jpg"
            />
          </Field>
        </div>
      </Modal>

      {/* Assign owner */}
      <Modal
        open={!!assignTarget}
        onClose={() => !assigning && setAssignTarget(null)}
        title="Assign owner"
        description={assignTarget ? `Choose the administrator responsible for ${assignTarget.name}.` : ''}
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setAssignTarget(null)} disabled={assigning}>
              Cancel
            </Button>
            <Button onClick={submitAssign} loading={assigning}>
              Save assignment
            </Button>
          </>
        }
      >
        <Field label="Administrator" hint="Assigned admins see and manage this product in their console.">
          <Select
            value={assignValue}
            onChange={(e) => setAssignValue(e.target.value)}
            options={[{ value: '', label: 'Unassigned — platform managed' }, ...adminOptions]}
          />
        </Field>
      </Modal>

      {/* Delete */}
      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => !deleting && setDeleteTarget(null)}
        onConfirm={confirmDelete}
        loading={deleting}
        title="Delete product"
        message={`Delete "${deleteTarget?.name}" permanently? This cannot be undone and removes it from the storefront.`}
        confirmText="Delete product"
      />
    </>
  )
}
