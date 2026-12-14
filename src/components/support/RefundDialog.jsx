import { useEffect, useState } from 'react'
import { Banknote, CheckCircle2, Copy, Info, Send } from 'lucide-react'
import { Button, Field, Input, Modal, Textarea } from '../ui'
import { formatPrice } from '../../utils/format'
import { adminService } from '../../services/adminService'
import { useToast } from '../../context/ToastContext'

/**
 * Issue a refund for the order linked to the conversation.
 * The refund is recorded as "pending" in the refunds queue (a super admin
 * completes the payout) and the customer is notified in-app immediately.
 */
export default function RefundDialog({ open, onClose, orderCtx, ticketId, staffId, onIssued }) {
  const toast = useToast()
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  const [issuing, setIssuing] = useState(false)
  const [issued, setIssued] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    if (open) {
      setIssued(null)
      setError('')
      setNote('')
      setAmount(orderCtx?.total != null ? String(orderCtx.total) : '')
    }
  }, [open, orderCtx?.id, orderCtx?.total])

  if (!orderCtx) return null

  const alreadyRefunded = orderCtx.payment_status === 'refunded'

  const submit = async (e) => {
    e.preventDefault()
    const value = Number(amount)
    if (!value || value <= 0) {
      setError('Enter a refund amount greater than zero.')
      return
    }
    if (value > Number(orderCtx.total)) {
      setError(`Refund cannot exceed the order total (${formatPrice(orderCtx.total)}).`)
      return
    }
    setIssuing(true)
    setError('')
    const res = await adminService.issueSupportRefund({
      orderId: orderCtx.id,
      amount: value,
      ticketId,
      note: note.trim(),
      staffId,
    })
    setIssuing(false)
    if (res.error) {
      setError(res.error)
      return
    }
    setIssued(res.data)
    toast.success(`Refund of ${formatPrice(res.data.amount)} initiated — customer notified.`)
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Issue a refund"
      description={
        issued
          ? undefined
          : `Refund the order linked to this conversation · ${orderCtx.order_number}`
      }
    >
      {issued ? (
        /* ── Success view ─────────────────────────────────────────────── */
        <div className="animate-pop-in space-y-4 text-center">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
            <CheckCircle2 className="h-7 w-7" />
          </span>
          <div>
            <p className="font-display text-lg font-extrabold text-ink-900">{formatPrice(issued.amount)}</p>
            <p className="mt-0.5 text-sm font-semibold text-ink-600">
              Refund initiated for {orderCtx.order_number}
            </p>
          </div>
          <div className="space-y-1.5 rounded-xl bg-ink-50 px-4 py-3 text-left">
            <p className="flex items-start gap-2 text-xs text-ink-500">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-admin" />
              The refund is now in the refunds queue — a super admin completes the payout there.
            </p>
            <p className="flex items-start gap-2 text-xs text-ink-500">
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
              The customer was notified in-app right away.
            </p>
          </div>
          <div className="flex flex-col gap-2">
            <Button
              fullWidth
              onClick={() => {
                onIssued?.(issued)
                onClose()
              }}
            >
              <Send className="h-4 w-4" /> Load the refund script into my reply
            </Button>
            <div className="flex gap-2">
              <Button
                variant="outline"
                fullWidth
                onClick={() => {
                  navigator.clipboard?.writeText(
                    `Refund of ${formatPrice(issued.amount)} initiated for ${orderCtx.order_number}`
                  )
                  toast.success('Copied')
                }}
              >
                <Copy className="h-3.5 w-3.5" /> Copy summary
              </Button>
              <Button variant="outline" fullWidth onClick={onClose}>
                Close
              </Button>
            </div>
          </div>
        </div>
      ) : (
        /* ── Form view ────────────────────────────────────────────────── */
        <form onSubmit={submit} className="space-y-4">
          {/* Order summary */}
          <div className="flex items-center gap-3 rounded-xl bg-admin-softer/70 px-3.5 py-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-admin text-white">
              <Banknote className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-extrabold text-ink-900">{orderCtx.order_number}</p>
              <p className="text-xs text-ink-500">
                Order total {formatPrice(orderCtx.total)} · payment{' '}
                <span className="font-bold uppercase">{orderCtx.payment_status}</span>
              </p>
            </div>
            {alreadyRefunded && (
              <span className="rounded-lg bg-amber-100 px-2 py-1 text-[10px] font-bold text-amber-700">
                Already refunded
              </span>
            )}
          </div>

          {alreadyRefunded && (
            <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-700">
              This order's payment is already marked refunded — issuing another refund will add a second record to
              the queue. Only continue if that is intentional.
            </p>
          )}

          <Field
            label="Refund amount (PKR)"
            required
            hint={`Max ${formatPrice(orderCtx.total)} — prefilled with the full order total.`}
          >
            <Input
              type="number"
              min="1"
              step="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="e.g. 4999"
            />
          </Field>

          <Field label="Reason / note (optional)" hint="Included in the customer's notification.">
            <Textarea
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. Item arrived damaged — full refund approved"
            />
          </Field>

          {error && (
            <p className="rounded-xl bg-red-50 px-3 py-2 text-xs font-semibold text-red-600">{error}</p>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <Button variant="outline" onClick={onClose} disabled={issuing}>
              Cancel
            </Button>
            <Button type="submit" loading={issuing}>
              <Banknote className="h-4 w-4" /> Issue refund
            </Button>
          </div>
        </form>
      )}
    </Modal>
  )
}
