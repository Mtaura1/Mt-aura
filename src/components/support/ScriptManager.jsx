import { useEffect, useState } from 'react'
import {
  CheckCircle2, Gift, Heart, MessageSquare, Package, Pencil, Plus, RotateCcw,
  Search, Sparkles, Trash2, Zap, Banknote, Truck, AlertTriangle,
} from 'lucide-react'
import { Badge, Button, Field, Input, Modal, Select, Textarea, Toggle, ConfirmDialog, EmptyState } from '../ui'
import { cn } from '../../utils/format'
import { SCRIPT_CATEGORIES } from '../../constants'
import { adminService } from '../../services/adminService'
import { SCRIPT_VARIABLES, varsInBody } from './scriptVars'

const ICONS = {
  message: MessageSquare,
  gift: Gift,
  banknote: Banknote,
  truck: Truck,
  package: Package,
  heart: Heart,
  alert: AlertTriangle,
  search: Search,
  check: CheckCircle2,
  zap: Zap,
}

const EMPTY_FORM = {
  title: '',
  category: 'General',
  icon: 'message',
  keywords: '',
  body: '',
  is_active: true,
  sort_order: 0,
}

/**
 * Create / edit / deactivate / delete the support script library.
 * Deletion is offered to super admins only (RLS enforces it again server-side).
 */
export default function ScriptManager({ open, onClose, scripts = [], loading = false, isSuperAdmin = false, onChanged }) {
  const [search, setSearch] = useState('')
  const [editingId, setEditingId] = useState(null) // null = list view | 'new' | script id
  const [form, setForm] = useState(EMPTY_FORM)
  const [formErrors, setFormErrors] = useState({})
  const [saving, setSaving] = useState(false)
  const [togglingId, setTogglingId] = useState(null)
  const [deleteId, setDeleteId] = useState(null)
  const [deleting, setDeleting] = useState(false)
  const [actionError, setActionError] = useState('')

  useEffect(() => {
    if (!open) {
      setEditingId(null)
      setSearch('')
      setActionError('')
    }
  }, [open])

  const filtered = scripts.filter((s) => {
    const q = search.trim().toLowerCase()
    if (!q) return true
    return (
      s.title?.toLowerCase().includes(q) ||
      s.body?.toLowerCase().includes(q) ||
      s.category?.toLowerCase().includes(q) ||
      (s.trigger_keywords || []).some((k) => String(k).toLowerCase().includes(q))
    )
  })

  const openNew = () => {
    setForm(EMPTY_FORM)
    setFormErrors({})
    setActionError('')
    setEditingId('new')
  }

  const openEdit = (s) => {
    setForm({
      title: s.title || '',
      category: s.category || 'General',
      icon: s.icon || 'message',
      keywords: (s.trigger_keywords || []).join(', '),
      body: s.body || '',
      is_active: s.is_active !== false,
      sort_order: s.sort_order || 0,
    })
    setFormErrors({})
    setActionError('')
    setEditingId(s.id)
  }

  const insertVar = (key) => {
    setForm((f) => ({ ...f, body: `${f.body}${f.body && !f.body.endsWith(' ') ? ' ' : ''}{${key}}` }))
  }

  const saveForm = async (e) => {
    e.preventDefault()
    const errors = {
      title: form.title.trim() ? null : 'Give the script a short title.',
      body: form.body.trim().length >= 10 ? null : 'Write the message body (at least 10 characters).',
    }
    setFormErrors(errors)
    if (errors.title || errors.body) return

    setSaving(true)
    setActionError('')
    const payload = {
      title: form.title.trim(),
      category: form.category,
      icon: form.icon,
      body: form.body.trim(),
      trigger_keywords: form.keywords
        .split(',')
        .map((k) => k.trim().toLowerCase())
        .filter(Boolean),
      is_active: form.is_active,
      sort_order: Number(form.sort_order) || 0,
    }
    const res =
      editingId === 'new'
        ? await adminService.createSupportScript({ ...payload, createdBy: undefined })
        : await adminService.updateSupportScript(editingId, payload)
    setSaving(false)
    if (res.error) {
      setActionError(res.error)
      return
    }
    onChanged?.()
    setEditingId(null)
  }

  const toggleActive = async (s) => {
    setTogglingId(s.id)
    const res = await adminService.updateSupportScript(s.id, { is_active: !s.is_active })
    setTogglingId(null)
    if (res.error) {
      setActionError(res.error)
      return
    }
    onChanged?.()
  }

  const confirmDelete = async () => {
    if (!deleteId) return
    setDeleting(true)
    const res = await adminService.deleteSupportScript(deleteId)
    setDeleting(false)
    setDeleteId(null)
    if (res.error) {
      setActionError(res.error)
      return
    }
    onChanged?.()
  }

  const deleteTarget = scripts.find((s) => s.id === deleteId)

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        size="xl"
        title={editingId ? (editingId === 'new' ? 'New script' : 'Edit script') : 'Script library'}
        description={
          editingId
            ? 'Write the template once — the support inbox fills the placeholders automatically.'
            : 'Reusable reply templates your support team can insert into any conversation.'
        }
      >
        {editingId ? (
          /* ── Editor form ─────────────────────────────────────────────── */
          <form onSubmit={saveForm} className="animate-slide-up space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Title" required error={formErrors.title}>
                <Input
                  value={form.title}
                  onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                  placeholder="e.g. Refund initiated"
                  maxLength={80}
                />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Category">
                  <Select
                    value={form.category}
                    onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
                    options={SCRIPT_CATEGORIES.map((c) => ({ value: c, label: c }))}
                  />
                </Field>
                <Field label="Sort order">
                  <Input
                    type="number"
                    min="0"
                    value={form.sort_order}
                    onChange={(e) => setForm((f) => ({ ...f, sort_order: e.target.value }))}
                  />
                </Field>
              </div>
            </div>

            <Field label="Icon">
              <div className="flex flex-wrap gap-1.5">
                {Object.entries(ICONS).map(([key, Icon]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setForm((f) => ({ ...f, icon: key }))}
                    aria-label={`Icon ${key}`}
                    className={cn(
                      'flex h-9 w-9 items-center justify-center rounded-xl border transition-all',
                      form.icon === key
                        ? 'scale-105 border-admin bg-admin-softer text-admin shadow-pop'
                        : 'border-ink-200 text-ink-400 hover:border-admin/40 hover:text-admin'
                    )}
                  >
                    <Icon className="h-4 w-4" />
                  </button>
                ))}
              </div>
            </Field>

            <Field
              label="Trigger keywords"
              hint="Comma separated — a script is suggested when the customer's messages contain one of these."
            >
              <Input
                value={form.keywords}
                onChange={(e) => setForm((f) => ({ ...f, keywords: e.target.value }))}
                placeholder="refund, money back, cancel and refund"
              />
            </Field>

            <Field label="Message body" required error={formErrors.body}>
              <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] font-bold uppercase tracking-wide text-ink-400">Insert:</span>
                {SCRIPT_VARIABLES.map((v) => (
                  <button
                    key={v.key}
                    type="button"
                    onClick={() => insertVar(v.key)}
                    className="rounded-full bg-amber-100 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-800 transition hover:bg-amber-200"
                    title={`Insert {${v.key}} — ${v.label}`}
                  >
                    {`{${v.key}}`}
                  </button>
                ))}
              </div>
              <Textarea
                rows={7}
                value={form.body}
                onChange={(e) => setForm((f) => ({ ...f, body: e.target.value }))}
                placeholder="Hi {customer_name}, I have initiated a refund of {amount} for order {order_number}…"
              />
            </Field>

            {/* Live preview with highlighted placeholders */}
            <div className="rounded-xl border border-ink-100 bg-ink-50/70 p-3">
              <p className="mb-1.5 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-ink-400">
                <Sparkles className="h-3 w-3" /> Preview
              </p>
              <p className="whitespace-pre-wrap text-xs leading-relaxed text-ink-700">
                {form.body.trim() ? (
                  form.body.split(/(\{\w+\})/g).map((part, i) =>
                    /^\{\w+\}$/.test(part) ? (
                      <span key={i} className="rounded bg-amber-100 px-1 font-mono text-[10px] font-bold text-amber-800">
                        {part}
                      </span>
                    ) : (
                      part
                    )
                  )
                ) : (
                  <span className="italic text-ink-300">Start typing the script body…</span>
                )}
              </p>
              {varsInBody(form.body).length > 0 && (
                <p className="mt-2 text-[10px] text-ink-400">
                  {varsInBody(form.body).length} placeholder(s) — filled from the conversation when inserted.
                </p>
              )}
            </div>

            <Toggle
              checked={form.is_active}
              onChange={(v) => setForm((f) => ({ ...f, is_active: v }))}
              label="Active"
              description="Inactive scripts are hidden from the reply picker but kept in the library."
              size="sm"
            />

            {actionError && (
              <p className="rounded-xl bg-red-50 px-3 py-2 text-xs font-semibold text-red-600">{actionError}</p>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <Button type="button" variant="outline" onClick={() => setEditingId(null)} disabled={saving}>
                Back to list
              </Button>
              <Button type="submit" loading={saving}>
                {editingId === 'new' ? 'Create script' : 'Save changes'}
              </Button>
            </div>
          </form>
        ) : (
          /* ── Library list ────────────────────────────────────────────── */
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <div className="flex-1">
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search the library…"
                  leftIcon={Search}
                />
              </div>
              <Button onClick={openNew}>
                <Plus className="h-4 w-4" /> New script
              </Button>
            </div>

            {actionError && (
              <p className="rounded-xl bg-red-50 px-3 py-2 text-xs font-semibold text-red-600">{actionError}</p>
            )}

            {loading ? (
              <div className="space-y-2 py-2">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="h-16 animate-pulse rounded-xl bg-ink-100" />
                ))}
              </div>
            ) : filtered.length === 0 ? (
              <EmptyState
                icon={MessageSquare}
                title={search ? 'Nothing matches your search' : 'No scripts yet'}
                description={
                  search ? 'Try a different search.' : 'Create reusable reply templates for your support team.'
                }
                className="py-10"
              />
            ) : (
              <ul className="divide-y divide-ink-100 rounded-xl border border-ink-100">
                {filtered.map((s, i) => {
                  const Icon = ICONS[s.icon] || MessageSquare
                  return (
                    <li
                      key={s.id}
                      className={cn(
                        'animate-fade-in flex items-start gap-3 p-3 transition-colors hover:bg-ink-50/70',
                        !s.is_active && 'opacity-60'
                      )}
                      style={{ animationDelay: `${Math.min(i * 30, 200)}ms` }}
                    >
                      <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-admin-softer text-admin ring-1 ring-admin/20">
                        <Icon className="h-3.5 w-3.5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="text-sm font-bold text-ink-800">{s.title}</p>
                          <Badge color="indigo" className="!text-[9px]">{s.category}</Badge>
                          {s.is_active ? (
                            <Badge color="green" className="!text-[9px]">Active</Badge>
                          ) : (
                            <Badge color="gray" className="!text-[9px]">Off</Badge>
                          )}
                          {s.usage_count > 0 && (
                            <span className="text-[10px] font-semibold text-ink-400">used ×{s.usage_count}</span>
                          )}
                        </div>
                        <p className="mt-0.5 line-clamp-2 whitespace-pre-wrap text-xs leading-relaxed text-ink-500">
                          {s.body}
                        </p>
                        {(s.trigger_keywords || []).length > 0 && (
                          <p className="mt-1 flex flex-wrap gap-1">
                            {s.trigger_keywords.slice(0, 6).map((k) => (
                              <span
                                key={k}
                                className="rounded-full bg-ink-100 px-1.5 py-0.5 text-[9px] font-semibold text-ink-500"
                              >
                                {String(k)}
                              </span>
                            ))}
                          </p>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => toggleActive(s)}
                          disabled={togglingId === s.id}
                          className={cn(
                            'rounded-lg p-1.5 transition',
                            s.is_active
                              ? 'text-emerald-600 hover:bg-emerald-50'
                              : 'text-ink-400 hover:bg-ink-100 hover:text-emerald-600'
                          )}
                          title={s.is_active ? 'Deactivate' : 'Activate'}
                        >
                          {s.is_active ? <CheckCircle2 className="h-4 w-4" /> : <RotateCcw className="h-4 w-4" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => openEdit(s)}
                          className="rounded-lg p-1.5 text-ink-500 transition hover:bg-admin-softer hover:text-admin"
                          title="Edit script"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        {isSuperAdmin && (
                          <button
                            type="button"
                            onClick={() => setDeleteId(s.id)}
                            className="rounded-lg p-1.5 text-ink-400 transition hover:bg-red-50 hover:text-red-500"
                            title="Delete script (super admin)"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}

            {!isSuperAdmin && (
              <p className="text-center text-[10px] text-ink-400">
                Editing and deactivation are available to all support staff — deletion requires a super admin.
              </p>
            )}
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={!!deleteId}
        onClose={() => setDeleteId(null)}
        onConfirm={confirmDelete}
        loading={deleting}
        title="Delete this script?"
        message={`"${deleteTarget?.title || ''}" will be permanently removed from the library.`}
        confirmText="Delete script"
      />
    </>
  )
}
