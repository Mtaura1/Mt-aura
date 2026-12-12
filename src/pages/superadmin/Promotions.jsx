import { useCallback, useEffect, useState } from 'react'
import {
  CalendarDays,
  Check,
  Copy,
  Infinity as InfinityIcon,
  Pencil,
  Plus,
  RefreshCw,
  Tag,
  Trash2,
} from 'lucide-react'
import {
  Badge,
  Button,
  Card,
  Checkbox,
  ConfirmDialog,
  EmptyState,
  Field,
  Input,
  Modal,
  PageHeader,
  Pagination,
  Select,
  SkeletonCard,
  Textarea,
  Toggle,
} from '../../components/ui'
import { platformService } from '../../services/platformService'
import { isPositiveNumber, isRequired, validateForm } from '../../utils/validate'
import { cn, formatDate, formatNumber, formatPrice, truncate } from '../../utils/format'
import { useToast } from '../../context/ToastContext'

const PER_PAGE = 9

const EMPTY_FORM = {
  title: '',
  description: '',
  code: '',
  discount_type: 'percentage',
  discount_value: '',
  starts_at: '',
  ends_at: '',
  usage_limit: '',
  is_active: true,
}

/** ISO timestamp → value usable by <input type="datetime-local"> */
function toLocalInput(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function discountChip(promo) {
  return promo.discount_type === 'percentage'
    ? `−${formatNumber(promo.discount_value)}%`
    : `−${formatPrice(promo.discount_value)}`
}

export default function Promotions() {
  const toast = useToast()
  const [items, setItems] = useState([])
  const [total, setTotal] = useState(0)
  const [pages, setPages] = useState(1)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [copiedId, setCopiedId] = useState(null)

  const load = useCallback(async () => {
    setLoading(true)
    const res = await platformService.listPromotions({ page, perPage: PER_PAGE })
    if (res.error) {
      setError(res.error)
      setItems([])
      setTotal(0)
      setPages(1)
    } else {
      setError(null)
      setItems(res.items)
      setTotal(res.total)
      setPages(res.pages)
    }
    setLoading(false)
  }, [page])

  useEffect(() => {
    load()
  }, [load])

  // ── Create / edit modal ───────────────────────────────────────────────────
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState(null) // promotion row or null
  const [values, setValues] = useState(EMPTY_FORM)
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)

  function openCreate() {
    setEditing(null)
    setValues(EMPTY_FORM)
    setErrors({})
    setModalOpen(true)
  }

  function openEdit(promo) {
    setEditing(promo)
    setValues({
      title: promo.title || '',
      description: promo.description || '',
      code: promo.code || '',
      discount_type: promo.discount_type || 'percentage',
      discount_value: promo.discount_value !== null && promo.discount_value !== undefined ? String(promo.discount_value) : '',
      starts_at: toLocalInput(promo.starts_at),
      ends_at: toLocalInput(promo.ends_at),
      usage_limit: promo.usage_limit !== null && promo.usage_limit !== undefined ? String(promo.usage_limit) : '',
      is_active: promo.is_active !== false,
    })
    setErrors({})
    setModalOpen(true)
  }

  function setField(key, value) {
    setValues((v) => ({ ...v, [key]: value }))
  }

  function validate() {
    const next = validateForm(values, {
      title: (v) => isRequired(v, 'Title'),
      code: (v) => isRequired(v, 'Code'),
      discount_value: (v) => isPositiveNumber(v, 'Discount value'),
      ends_at: (v, all) => {
        if (!v) return 'End date is required.'
        if (all.starts_at && new Date(v) <= new Date(all.starts_at)) return 'End must be after the start date.'
        return null
      },
      usage_limit: (v) => (v === '' || v === null || v === undefined ? null : isPositiveNumber(v, 'Usage limit')),
    })
    setErrors(next)
    return Object.keys(next).length === 0
  }

  async function submit(e) {
    e?.preventDefault?.()
    if (!validate()) return
    setSaving(true)
    const payload = {
      title: values.title.trim(),
      description: values.description.trim(),
      code: values.code.trim().toUpperCase(),
      discount_type: values.discount_type,
      discount_value: Number(values.discount_value),
      starts_at: values.starts_at ? new Date(values.starts_at).toISOString() : new Date().toISOString(),
      ends_at: new Date(values.ends_at).toISOString(),
      usage_limit: values.usage_limit === '' ? null : Number(values.usage_limit),
      is_active: values.is_active,
    }
    const res = editing
      ? await platformService.updatePromotion(editing.id, payload)
      : await platformService.createPromotion(payload)
    setSaving(false)
    if (res.error) {
      toast.error(res.error, editing ? 'Update failed' : 'Create failed')
      return
    }
    toast.success(
      editing
        ? `Promotion ${payload.code} has been updated.`
        : `Promotion ${payload.code} is live — ${discountChip(payload)} off.`,
      editing ? 'Promotion updated' : 'Promotion created'
    )
    setModalOpen(false)
    load()
  }

  // ── Toggle / delete / copy ────────────────────────────────────────────────
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)

  async function toggleActive(promo) {
    const res = await platformService.updatePromotion(promo.id, { is_active: !promo.is_active })
    if (res.error) {
      toast.error(res.error, 'Update failed')
      return
    }
    toast.success(
      !promo.is_active ? `${promo.code} is now redeemable at checkout.` : `${promo.code} was paused.`,
      !promo.is_active ? 'Promotion activated' : 'Promotion paused'
    )
    load()
  }

  async function confirmDelete() {
    if (!deleteTarget) return
    setDeleting(true)
    const res = await platformService.deletePromotion(deleteTarget.id)
    setDeleting(false)
    if (res.error) {
      toast.error(res.error, 'Delete failed')
      setDeleteTarget(null)
      return
    }
    toast.success(`Promotion ${deleteTarget.code} was deleted.`, 'Promotion deleted')
    setDeleteTarget(null)
    load()
  }

  async function copyCode(promo) {
    try {
      await navigator.clipboard.writeText(promo.code)
      setCopiedId(promo.id)
      setTimeout(() => setCopiedId(null), 1600)
      toast.success(`Code ${promo.code} copied to clipboard.`)
    } catch {
      toast.error('Could not access the clipboard — please copy the code manually.', 'Copy failed')
    }
  }

  return (
    <div>
      <PageHeader
        title="Promotions"
        description="Launch discount campaigns, monitor redemption pacing and pause codes without touching code."
        actions={
          <>
            <Button variant="ghost" size="sm" onClick={load} disabled={loading}>
              <RefreshCw className={cn('h-4 w-4', loading && 'animate-spin')} /> Refresh
            </Button>
            <Button className="bg-super hover:bg-super-dark focus-visible:ring-super/40" onClick={openCreate}>
              <Plus className="h-4 w-4" /> New promotion
            </Button>
          </>
        }
      />

      {error && (
        <Card className="mb-4">
          <EmptyState
            icon={Tag}
            title="Couldn't load promotions"
            description={error}
            action={
              <Button variant="outline" onClick={load}>
                <RefreshCw className="h-4 w-4" /> Try again
              </Button>
            }
          />
        </Card>
      )}

      {loading && !error ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <SkeletonCard key={i} />
          ))}
        </div>
      ) : !error && items.length === 0 ? (
        <Card>
          <EmptyState
            icon={Tag}
            title="No promotions yet"
            description="Create your first discount code — percentage or fixed — and watch redemptions roll in from the storefront."
            action={
              <Button className="bg-super hover:bg-super-dark focus-visible:ring-super/40" onClick={openCreate}>
                <Plus className="h-4 w-4" /> Create your first promotion
              </Button>
            }
          />
        </Card>
      ) : (
        !error && (
          <>
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {items.map((promo) => {
                const expired = promo.ends_at && new Date(promo.ends_at) < new Date()
                const limit = promo.usage_limit ? Number(promo.usage_limit) : null
                const used = Number(promo.used_count || 0)
                const pct = limit ? Math.min(100, Math.round((used / limit) * 100)) : 0
                return (
                  <Card key={promo.id} hover className="flex flex-col p-5">
                    {/* Code + toggle */}
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-2">
                        <code className="truncate rounded-lg bg-super-softer px-2.5 py-1 font-mono text-sm font-bold tracking-widest text-super-dark">
                          {promo.code}
                        </code>
                        <button
                          onClick={() => copyCode(promo)}
                          className="rounded-lg p-1.5 text-ink-400 transition-colors hover:bg-ink-100 hover:text-super-dark"
                          aria-label={`Copy code ${promo.code}`}
                          title="Copy code"
                        >
                          {copiedId === promo.id ? (
                            <Check className="h-4 w-4 text-emerald-600" />
                          ) : (
                            <Copy className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                      <Toggle size="sm" checked={promo.is_active !== false} onChange={() => toggleActive(promo)} />
                    </div>

                    {/* Title + badges */}
                    <div className="mt-3 flex flex-wrap items-center gap-1.5">
                      <h3 className="font-display mr-auto truncate text-base font-bold text-ink-900">{promo.title}</h3>
                      {promo.is_active !== false ? (
                        <Badge color="green" dot>
                          Active
                        </Badge>
                      ) : (
                        <Badge color="gray" dot>
                          Paused
                        </Badge>
                      )}
                      {expired && (
                        <Badge color="gray" dot>
                          Expired
                        </Badge>
                      )}
                    </div>
                    <p className="mt-1.5 text-sm leading-relaxed text-ink-500">
                      {promo.description ? truncate(promo.description, 110) : 'No description provided.'}
                    </p>

                    {/* Discount + window */}
                    <div className="mt-4 flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 rounded-full bg-super px-2.5 py-1 text-xs font-extrabold text-white shadow-sm">
                        <Tag className="h-3 w-3" /> {discountChip(promo)}
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-500">
                        <CalendarDays className="h-3.5 w-3.5 text-ink-400" />
                        {formatDate(promo.starts_at)} → {formatDate(promo.ends_at)}
                      </span>
                    </div>

                    {/* Usage meter */}
                    <div className="mt-4">
                      {limit ? (
                        <>
                          <div className="mb-1.5 flex items-center justify-between text-xs">
                            <span className="font-semibold text-ink-500">Redemptions</span>
                            <span className={cn('font-bold', used >= limit ? 'text-red-600' : 'text-ink-700')}>
                              {formatNumber(used)} / {formatNumber(limit)}
                            </span>
                          </div>
                          <div className="h-1.5 overflow-hidden rounded-full bg-ink-100">
                            <div
                              className={cn(
                                'h-1.5 rounded-full transition-all duration-500',
                                used >= limit ? 'bg-red-500' : pct >= 80 ? 'bg-amber-500' : 'bg-super'
                              )}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </>
                      ) : (
                        <div className="flex items-center gap-1.5 text-xs text-ink-500">
                          <InfinityIcon className="h-4 w-4 text-super" />
                          <span className="font-semibold">
                            Unlimited uses · {formatNumber(used)} redeemed
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Footer actions */}
                    <div className="mt-4 flex gap-2 border-t border-ink-50 pt-4">
                      <Button size="xs" variant="outline" className="flex-1" onClick={() => openEdit(promo)}>
                        <Pencil className="h-3.5 w-3.5" /> Edit
                      </Button>
                      <Button size="xs" variant="danger" className="flex-1" onClick={() => setDeleteTarget(promo)}>
                        <Trash2 className="h-3.5 w-3.5" /> Delete
                      </Button>
                    </div>
                  </Card>
                )
              })}
            </div>
            <div className="mt-2">
              <Pagination page={page} pages={pages} total={total} onChange={setPage} itemLabel="promotions" />
            </div>
          </>
        )
      )}

      {/* Create / edit modal */}
      <Modal
        open={modalOpen}
        onClose={() => !saving && setModalOpen(false)}
        title={editing ? 'Edit promotion' : 'New promotion'}
        description={editing ? `Updating ${editing.code}` : 'Customers redeem this code at checkout.'}
        size="lg"
      >
        <form onSubmit={submit} className="grid gap-x-4 gap-y-4 sm:grid-cols-2">
          <Field label="Title" required error={errors.title} className="sm:col-span-2">
            <Input
              value={values.title}
              onChange={(e) => setField('title', e.target.value)}
              placeholder="Summer Sale — 25% off everything"
            />
          </Field>

          <Field label="Description" className="sm:col-span-2">
            <Textarea
              rows={3}
              value={values.description}
              onChange={(e) => setField('description', e.target.value)}
              placeholder="Short blurb shown on the promotions banner…"
            />
          </Field>

          <Field label="Promo code" required error={errors.code} hint="Automatically uppercased.">
            <Input
              value={values.code}
              onChange={(e) => setField('code', e.target.value.toUpperCase())}
              placeholder="SUMMER25"
              className="font-mono tracking-widest"
            />
          </Field>

          <Field label="Discount type">
            <Select
              value={values.discount_type}
              onChange={(e) => setField('discount_type', e.target.value)}
              options={[
                { value: 'percentage', label: 'Percentage off (%)' },
                { value: 'fixed', label: 'Fixed amount off ($)' },
              ]}
            />
          </Field>

          <Field
            label={values.discount_type === 'percentage' ? 'Discount value (%)' : 'Discount amount ($)'}
            required
            error={errors.discount_value}
          >
            <Input
              type="number"
              min="0"
              step={values.discount_type === 'percentage' ? '1' : '0.01'}
              value={values.discount_value}
              onChange={(e) => setField('discount_value', e.target.value)}
              placeholder={values.discount_type === 'percentage' ? '25' : '10.00'}
            />
          </Field>

          <Field label="Usage limit" error={errors.usage_limit} hint="Leave empty for unlimited redemptions.">
            <Input
              type="number"
              min="0"
              step="1"
              value={values.usage_limit}
              onChange={(e) => setField('usage_limit', e.target.value)}
              placeholder="e.g. 500"
            />
          </Field>

          <Field label="Starts at" hint="Leave empty to start immediately.">
            <Input
              type="datetime-local"
              value={values.starts_at}
              onChange={(e) => setField('starts_at', e.target.value)}
            />
          </Field>

          <Field label="Ends at" required error={errors.ends_at}>
            <Input type="datetime-local" value={values.ends_at} onChange={(e) => setField('ends_at', e.target.value)} />
          </Field>

          <div className="sm:col-span-2">
            <Checkbox
              label="Promotion is active"
              description="Inactive promotions stay configured but cannot be redeemed at checkout."
              checked={values.is_active}
              onChange={(e) => setField('is_active', e.target.checked)}
            />
          </div>

          <div className="flex justify-end gap-2 sm:col-span-2">
            <Button variant="outline" onClick={() => setModalOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" className="bg-super hover:bg-super-dark focus-visible:ring-super/40" loading={saving}>
              {editing ? 'Save changes' : 'Create promotion'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete confirmation */}
      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => !deleting && setDeleteTarget(null)}
        onConfirm={confirmDelete}
        loading={deleting}
        variant="danger"
        title="Delete promotion?"
        confirmText="Delete promotion"
        message={
          deleteTarget
            ? `Permanently delete ${deleteTarget.code} (${discountChip(deleteTarget)})? Customers will no longer be able to redeem it and its redemption history disappears. This cannot be undone.`
            : ''
        }
      />
    </div>
  )
}
