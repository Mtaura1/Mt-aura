import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  Banknote,
  CheckCircle2,
  CircleDollarSign,
  Clock3,
  CreditCard,
  Image as ImageIcon,
  Landmark,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Undo2,
  Wallet,
  XCircle,
} from 'lucide-react'
import {
  Button,
  Card,
  CardHeader,
  ConfirmDialog,
  DataTable,
  EmptyState,
  Field,
  Input,
  Modal,
  PageHeader,
  Pagination,
  Select,
  StatusBadge,
} from '../../components/ui'
import { platformService } from '../../services/platformService'
import { PAYMENT_METHOD_MAP, PAYMENT_STATUSES, PAYMENT_STATUS_MAP } from '../../constants'
import { cn, formatDateTime, formatPrice, initials, timeAgo } from '../../utils/format'
import { useToast } from '../../context/ToastContext'

const PER_PAGE = 10
const METHOD_ICONS = { cash_on_delivery: Banknote, bank_transfer: Landmark, card: CreditCard }

const CHIP_TONES = {
  green: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  amber: 'border-amber-200 bg-amber-50 text-amber-800',
  violet: 'border-violet-200 bg-super-softer text-super-dark',
}

function Chip({ icon: Icon, label, value, tone = 'violet' }) {
  return (
    <div className={cn('flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5', CHIP_TONES[tone])}>
      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/80">
        <Icon className="h-4 w-4" />
      </span>
      <div className="min-w-0">
        <p className="text-[11px] font-bold uppercase tracking-wide opacity-70">{label}</p>
        <p className="font-display truncate text-sm font-extrabold">{value}</p>
      </div>
    </div>
  )
}

function shortId(id) {
  return `#${String(id || '').slice(0, 8).toUpperCase()}`
}

/* ── Bank-transfer proofs uploaded by buyers (COD never needs one) ───────── */

const PROOF_TONES = {
  pending: 'border-amber-200 bg-amber-50 text-amber-800',
  verified: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  rejected: 'border-red-200 bg-red-50 text-red-700',
}

function ProofBadge({ status }) {
  const labels = { pending: 'Pending review', verified: 'Verified', rejected: 'Rejected' }
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-[11px] font-bold',
        PROOF_TONES[status] || 'border-ink-200 bg-ink-50 text-ink-600'
      )}
    >
      {status === 'verified' && <CheckCircle2 className="h-3 w-3" />}
      {status === 'rejected' && <XCircle className="h-3 w-3" />}
      {status === 'pending' && <Clock3 className="h-3 w-3" />}
      {labels[status] || status}
    </span>
  )
}

function PaymentProofsSection() {
  const toast = useToast()
  const [proofs, setProofs] = useState([])
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState('pending')
  const [busyId, setBusyId] = useState(null)
  const [thumbs, setThumbs] = useState({}) // proof_id → signed url
  const [viewer, setViewer] = useState(null) // { url, title }
  const [confirm, setConfirm] = useState(null) // { proof, decision }
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    const res = await platformService.listPaymentProofs('')
    if (res.error) {
      toast.error(res.error, 'Could not load payment proofs')
      setProofs([])
    } else {
      setProofs(res.data)
      // Signed URLs for the private screenshots (staff-only bucket)
      const next = {}
      await Promise.all(
        res.data
          .filter((p) => p.screenshot_path)
          .slice(0, 30)
          .map(async (p) => {
            next[p.id] = await platformService.getProofScreenshotUrl(p.screenshot_path)
          })
      )
      setThumbs(next)
    }
    setLoading(false)
  }, [toast])

  useEffect(() => {
    load()
  }, [load])

  async function runDecision() {
    if (!confirm) return
    setSaving(true)
    const res = await platformService.reviewPaymentProof(confirm.proof.id, confirm.decision)
    setSaving(false)
    if (res.error) {
      toast.error(res.error, 'Update failed')
      setConfirm(null)
      return
    }
    toast.success(
      confirm.decision === 'verified'
        ? `Payment verified — order ${confirm.proof.order_number} is now marked paid.`
        : `Proof for order ${confirm.proof.order_number} was rejected.`,
      confirm.decision === 'verified' ? 'Payment confirmed' : 'Proof rejected'
    )
    setConfirm(null)
    load()
  }

  const visible = filter ? proofs.filter((p) => p.status === filter) : proofs
  const pendingCount = proofs.filter((p) => p.status === 'pending').length

  return (
    <Card className="mb-4 animate-slide-up">
      <CardHeader
        title="Payment proofs"
        subtitle="Buyers upload their payment screenshot, amount, date/time and transaction ID — verify to mark the order paid."
        action={
          <div className="flex items-center gap-2">
            {pendingCount > 0 && (
              <span className="rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-bold text-amber-800">
                {pendingCount} awaiting review
              </span>
            )}
            <Button variant="ghost" size="sm" onClick={load} disabled={loading}>
              <RefreshCw className={cn('h-4 w-4', loading && 'animate-spin')} /> Refresh
            </Button>
          </div>
        }
      />

      {/* Status filter */}
      <div className="flex flex-wrap gap-2 px-5 pt-4">
        {[
          { value: 'pending', label: 'Pending' },
          { value: 'verified', label: 'Verified' },
          { value: 'rejected', label: 'Rejected' },
          { value: '', label: 'All' },
        ].map((f) => (
          <button
            key={f.value}
            type="button"
            onClick={() => setFilter(f.value)}
            className={cn(
              'rounded-full border px-3 py-1.5 text-xs font-bold transition',
              filter === f.value
                ? 'border-super bg-super text-white'
                : 'border-ink-200 bg-white text-ink-600 hover:border-ink-300'
            )}
          >
            {f.label}
          </button>
        ))}
      </div>

      <div className="divide-y divide-ink-100">
        {loading && proofs.length === 0 && (
          <p className="px-5 py-6 text-sm text-ink-400">Loading proofs…</p>
        )}
        {!loading && visible.length === 0 && (
          <p className="px-5 py-6 text-sm text-ink-400">
            {filter === 'pending'
              ? 'No proofs waiting for review — new buyer submissions appear here automatically.'
              : 'No payment proofs match this filter.'}
          </p>
        )}
        {visible.map((p) => (
          <div key={p.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center">
            {/* Screenshot thumbnail */}
            <button
              type="button"
              onClick={() => thumbs[p.id] && setViewer({ url: thumbs[p.id], title: `Payment screenshot — ${p.order_number}` })}
              className={cn(
                'flex h-16 w-24 shrink-0 items-center justify-center rounded-xl border border-ink-200 bg-ink-50 text-ink-400 transition',
                thumbs[p.id] ? 'hover:border-super hover:text-super' : 'cursor-default'
              )}
              aria-label="View payment screenshot"
            >
              {thumbs[p.id] ? (
                <img src={thumbs[p.id]} alt="Payment proof" className="h-full w-full rounded-xl object-cover" />
              ) : (
                <ImageIcon className="h-5 w-5" />
              )}
            </button>

            {/* Details */}
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-bold text-ink-900">{p.order_number}</span>
                <ProofBadge status={p.status} />
                {p.amount != null && (
                  <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-700 ring-1 ring-amber-200">
                    {formatPrice(p.amount)}
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs text-ink-500">
                {p.payment_date ? <>Paid at <b className="text-ink-700">{p.payment_date.replace('T', ' ')}</b> · </> : null}
                {p.transaction_id ? (
                  <code className="rounded bg-ink-100 px-1.5 py-0.5 font-mono text-[11px] text-ink-700">{p.transaction_id}</code>
                ) : (
                  <span className="text-ink-400">no transaction id</span>
                )}
              </p>
              <p className="mt-0.5 text-xs text-ink-400">
                From {p.uploaded_phone || '—'} · submitted {formatDateTime(p.created_at)} ({timeAgo(p.created_at)})
                {p.notes ? ` · “${p.notes}”` : ''}
              </p>
            </div>

            {/* Actions */}
            {p.status === 'pending' && (
              <div className="flex shrink-0 gap-2">
                <Button
                  size="sm"
                  className="!bg-emerald-600 hover:!bg-emerald-700 focus-visible:!ring-emerald-400/40"
                  loading={busyId === p.id}
                  onClick={() => setConfirm({ proof: p, decision: 'verified' })}
                >
                  <CheckCircle2 className="h-4 w-4" /> Verify
                </Button>
                <Button size="sm" variant="outline" onClick={() => setConfirm({ proof: p, decision: 'rejected' })}>
                  <XCircle className="h-4 w-4" /> Reject
                </Button>
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Screenshot viewer */}
      <Modal open={!!viewer} onClose={() => setViewer(null)} title={viewer?.title || 'Payment screenshot'} size="lg">
        {viewer?.url && <img src={viewer.url} alt="Payment proof full view" className="max-h-[70vh] w-full rounded-xl object-contain" />}
      </Modal>

      {/* Verify / reject confirmation */}
      <ConfirmDialog
        open={!!confirm}
        onClose={() => !saving && setConfirm(null)}
        onConfirm={runDecision}
        loading={saving}
        variant={confirm?.decision === 'rejected' ? 'danger' : 'success'}
        title={confirm?.decision === 'verified' ? 'Verify this payment proof?' : 'Reject this payment proof?'}
        message={
          confirm?.decision === 'verified'
            ? `This marks the transfer for order ${confirm?.proof.order_number} as received and sets the order to paid. Make sure the screenshot, date and transaction ID match your bank statement.`
            : `This rejects the submitted proof for order ${confirm?.proof.order_number}. The buyer can submit a corrected proof afterwards.`
        }
        confirmText={confirm?.decision === "verified" ? "Verify payment" : "Reject proof"}
      />
    </Card>
  )
}

export default function Payments() {
  const toast = useToast()
  const [rows, setRows] = useState([])
  const [total, setTotal] = useState(0)
  const [pages, setPages] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [page, setPage] = useState(1)
  const [status, setStatus] = useState('')
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')

  // Debounced search box (order number)
  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(searchInput.trim())
      setPage(1)
    }, 400)
    return () => clearTimeout(t)
  }, [searchInput])

  const load = useCallback(async () => {
    setLoading(true)
    const res = await platformService.listPayments({ page, perPage: PER_PAGE, status, search })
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
  }, [page, status, search])

  useEffect(() => {
    load()
  }, [load])

  // Summary chips — computed from the currently fetched page
  const chips = useMemo(() => {
    const paidVolume = rows
      .filter((r) => r.status === 'paid')
      .reduce((sum, r) => sum + Number(r.amount || 0), 0)
    return {
      paidVolume,
      pending: rows.filter((r) => r.status === 'pending').length,
      refunded: rows.filter((r) => r.status === 'refunded').length,
    }
  }, [rows])

  // Manage modal state
  const [manage, setManage] = useState(null)
  const [nextStatus, setNextStatus] = useState('')
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [saving, setSaving] = useState(false)

  function openManage(payment) {
    setManage(payment)
    setNextStatus(payment.status)
  }

  async function saveStatus() {
    setSaving(true)
    const res = await platformService.updatePaymentStatus(manage.id, nextStatus)
    setSaving(false)
    if (res.error) {
      toast.error(res.error, 'Update failed')
      setConfirmOpen(false)
      return
    }
    toast.success(
      `${shortId(manage.id)} for order ${manage.order?.order_number || '—'} is now ${
        PAYMENT_STATUS_MAP[nextStatus]?.label || nextStatus
      }.`,
      'Payment updated'
    )
    setConfirmOpen(false)
    setManage(null)
    load()
  }

  const columns = [
    {
      key: 'transaction',
      label: 'Transaction',
      render: (row) => (
        <div>
          <p className="font-mono text-xs font-bold text-ink-800">{shortId(row.id)}</p>
          <p className="mt-0.5 text-xs text-ink-400">
            {formatDateTime(row.created_at)} · {timeAgo(row.created_at)}
          </p>
        </div>
      ),
    },
    {
      key: 'order',
      label: 'Order',
      render: (row) => (
        <span className="font-bold text-ink-900">{row.order?.order_number || '—'}</span>
      ),
    },
    {
      key: 'customer',
      label: 'Customer',
      render: (row) => {
        const c = row.order?.customer
        if (!c) return <span className="text-ink-300">—</span>
        return (
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-super-softer text-[11px] font-bold text-super-dark">
              {initials(c.full_name)}
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-ink-800">{c.full_name || 'Customer'}</p>
              <p className="truncate text-xs text-ink-400">{c.email}</p>
            </div>
          </div>
        )
      },
    },
    {
      key: 'method',
      label: 'Method',
      render: (row) => {
        const Icon = METHOD_ICONS[row.method] || Wallet
        return (
          <span className="inline-flex items-center gap-2 whitespace-nowrap text-sm text-ink-700">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-ink-100">
              <Icon className="h-3.5 w-3.5 text-ink-500" />
            </span>
            {PAYMENT_METHOD_MAP[row.method] || row.method}
          </span>
        )
      },
    },
    {
      key: 'amount',
      label: 'Amount',
      align: 'right',
      render: (row) => <span className="font-bold text-ink-900">{formatPrice(row.amount)}</span>,
    },
    {
      key: 'status',
      label: 'Status',
      render: (row) => <StatusBadge value={row.status} map={PAYMENT_STATUS_MAP} />,
    },
    {
      key: 'ref',
      label: 'Reference',
      render: (row) =>
        row.transaction_ref ? (
          <code className="rounded bg-ink-100 px-1.5 py-0.5 font-mono text-xs text-ink-600">
            {row.transaction_ref}
          </code>
        ) : (
          <span className="text-ink-300">—</span>
        ),
    },
    {
      key: 'actions',
      label: '',
      align: 'right',
      render: (row) => (
        <Button size="xs" variant="outline" onClick={() => openManage(row)}>
          <SlidersHorizontal className="h-3.5 w-3.5" /> Manage
        </Button>
      ),
    },
  ]

  return (
    <div>
      <PageHeader
        title="Payments"
        description="Every transaction across the marketplace — reconcile statuses, trace references and notify customers."
        actions={
          <Button variant="ghost" size="sm" onClick={load} disabled={loading}>
            <RefreshCw className={cn('h-4 w-4', loading && 'animate-spin')} /> Refresh
          </Button>
        }
      />

      {/* Summary chips */}
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <Chip
          icon={CircleDollarSign}
          label="Paid volume on page"
          value={formatPrice(chips.paidVolume)}
          tone="green"
        />
        <Chip icon={Clock3} label="Pending on page" value={`${chips.pending} transactions`} tone="amber" />
        <Chip icon={Undo2} label="Refunded on page" value={`${chips.refunded} transactions`} tone="violet" />
      </div>

      {/* Bank-transfer proofs awaiting review */}
      <PaymentProofsSection />

      {/* Filters */}
      <Card className="mb-4">
        <CardHeader title="Filter ledger" subtitle="Search by order number or narrow down by payment status." />
        <div className="grid gap-3 p-4 sm:grid-cols-[1fr_220px]">
          <Input
            leftIcon={Search}
            placeholder="Search order number — e.g. PO-MT-…"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
          />
          <Select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value)
              setPage(1)
            }}
            options={[{ value: '', label: 'All statuses' }, ...PAYMENT_STATUSES.map((s) => ({ value: s.value, label: s.label }))]}
          />
        </div>
      </Card>

      {error && (
        <Card className="mb-4">
          <EmptyState
            icon={AlertTriangle}
            title="Couldn't load transactions"
            description={error}
            action={
              <Button variant="outline" onClick={load}>
                <RefreshCw className="h-4 w-4" /> Try again
              </Button>
            }
          />
        </Card>
      )}

      {!error && (
        <Card>
          <DataTable
            columns={columns}
            data={rows}
            loading={loading && !error}
            emptyTitle="No transactions found"
            emptyDescription={
              search || status
                ? 'No payments match the current filters — try a different order number or status.'
                : 'Payments will appear here the moment customers start checking out.'
            }
          />
          <div className="px-4">
            <Pagination page={page} pages={pages} total={total} onChange={setPage} itemLabel="transactions" />
          </div>
        </Card>
      )}

      {/* Manage modal */}
      <Modal
        open={!!manage}
        onClose={() => !saving && setManage(null)}
        title="Payment details"
        description={manage ? `Transaction ${shortId(manage.id)}` : ''}
        footer={
          <>
            <Button variant="outline" onClick={() => setManage(null)} disabled={saving}>
              Close
            </Button>
            <Button
              className="bg-super hover:bg-super-dark focus-visible:ring-super/40"
              onClick={() => setConfirmOpen(true)}
              disabled={!manage || nextStatus === manage.status}
            >
              Update status
            </Button>
          </>
        }
      >
        {manage && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-xl bg-ink-50 p-4 text-sm">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-ink-400">Order</p>
                <p className="mt-0.5 font-bold text-ink-900">{manage.order?.order_number || '—'}</p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-ink-400">Customer</p>
                <p className="mt-0.5 truncate font-semibold text-ink-800">
                  {manage.order?.customer?.full_name || '—'}
                </p>
                <p className="truncate text-xs text-ink-400">{manage.order?.customer?.email}</p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-ink-400">Method</p>
                <p className="mt-0.5 text-ink-700">{PAYMENT_METHOD_MAP[manage.method] || manage.method}</p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-ink-400">Created</p>
                <p className="mt-0.5 text-ink-700">{formatDateTime(manage.created_at)}</p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-ink-400">Reference</p>
                <p className="mt-0.5 font-mono text-xs text-ink-700">{manage.transaction_ref || '—'}</p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-ink-400">Amount</p>
                <p className="font-display mt-0.5 text-xl font-extrabold text-super-dark">
                  {formatPrice(manage.amount)}
                </p>
              </div>
            </div>

            <Field label="Payment status" hint="The customer is notified automatically when the status changes.">
              <Select
                value={nextStatus}
                onChange={(e) => setNextStatus(e.target.value)}
                options={PAYMENT_STATUSES.map((s) => ({ value: s.value, label: s.label }))}
              />
            </Field>

            {nextStatus === 'refunded' && (
              <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3">
                <Undo2 className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <p className="text-xs leading-relaxed text-amber-800">
                  Marking this payment as <b>refunded</b> tells the customer their money has been returned. Only
                  continue once the refund has actually cleared. To process a refund request, use the{' '}
                  <b>Refunds</b> queue instead.
                </p>
              </div>
            )}
            {nextStatus === 'paid' && manage.status !== 'paid' && (
              <div className="flex items-start gap-2.5 rounded-xl border border-sky-200 bg-sky-50 p-3">
                <CircleDollarSign className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
                <p className="text-xs leading-relaxed text-sky-800">
                  Confirming marks the funds as <b>received</b>. The customer will be notified that their payment
                  went through.
                </p>
              </div>
            )}
            {nextStatus === 'failed' && manage.status !== 'failed' && (
              <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                <p className="text-xs leading-relaxed text-red-700">
                  Marking a payment as <b>failed</b> signals the transaction did not complete — the customer will
                  be asked to retry checkout.
                </p>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Money-critical confirmation */}
      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={saveStatus}
        loading={saving}
        variant={nextStatus === 'refunded' || nextStatus === 'failed' ? 'danger' : 'success'}
        title={
          nextStatus === 'refunded'
            ? 'Mark payment as refunded?'
            : nextStatus === 'failed'
            ? 'Mark payment as failed?'
            : 'Update payment status?'
        }
        message={
          nextStatus === 'refunded'
            ? `This sets ${shortId(manage?.id)} for order ${manage?.order?.order_number || '—'} (${formatPrice(
                manage?.amount
              )}) to refunded and notifies the customer that their money has been returned. Continue only if the refund has cleared.`
            : nextStatus === 'failed'
            ? `This marks ${shortId(manage?.id)} for order ${
                manage?.order?.order_number || '—'
              } as failed and asks the customer to retry checkout. Continue?`
            : `This sets ${shortId(manage?.id)} for order ${
                manage?.order?.order_number || '—'
              } to "${PAYMENT_STATUS_MAP[nextStatus]?.label || nextStatus}" and notifies the customer. Continue?`
        }
        confirmText={nextStatus === 'refunded' ? 'Yes, mark refunded' : 'Update status'}
      />
    </div>
  )
}
