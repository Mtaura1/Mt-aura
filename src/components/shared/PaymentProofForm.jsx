import { useRef, useState } from 'react'
import { CheckCircle2, Clock3, FileImage, Loader2, Send, X } from 'lucide-react'
import { Button, Field, Input, Textarea } from '../ui'
import { shopService } from '../../services/shopService'
import { cn } from '../../utils/format'

/**
 * Bank-transfer proof form — the buyer uploads the payment screenshot, the
 * payment date/time and the transaction ID after sending money to the store's
 * bank account. Works for guests (no login) and signed-in customers.
 *
 *  <PaymentProofForm orderNumber="PO-MT-…" defaultPhone="+92…" onDone={fn} />
 */
export default function PaymentProofForm({ orderNumber, defaultPhone = '', onDone, className }) {
  const fileRef = useRef(null)
  const [phone, setPhone] = useState(defaultPhone)
  const [file, setFile] = useState(null)
  const [preview, setPreview] = useState('')
  const [paymentDate, setPaymentDate] = useState('')
  const [transactionId, setTransactionId] = useState('')
  const [notes, setNotes] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)

  const pickFile = (e) => {
    const picked = e.target.files?.[0]
    if (!picked) return
    if (!picked.type.startsWith('image/')) {
      setError('Please choose an image screenshot (JPG or PNG).')
      return
    }
    if (picked.size > 5 * 1024 * 1024) {
      setError('Screenshots must be 5 MB or smaller.')
      return
    }
    setError('')
    setFile(picked)
    setPreview(URL.createObjectURL(picked))
  }

  const clearFile = () => {
    setFile(null)
    setPreview('')
    if (fileRef.current) fileRef.current.value = ''
  }

  const submit = async (e) => {
    e.preventDefault()
    setError('')
    if (!phone.trim() || phone.trim().replace(/[^0-9]/g, '').length < 7) {
      setError('Enter the phone number used for the order.')
      return
    }
    if (!paymentDate && !transactionId.trim()) {
      setError('Add the payment date/time or the transaction ID — at least one is required.')
      return
    }
    setSubmitting(true)
    // 1. upload screenshot (optional but recommended)
    let screenshotPath = ''
    if (file) {
      const up = await shopService.uploadPaymentProof(file, orderNumber)
      if (up.error) {
        setSubmitting(false)
        setError(up.error)
        return
      }
      screenshotPath = up.data || ''
    }
    // 2. submit the proof record
    const res = await shopService.submitPaymentProof({
      orderNumber,
      phone: phone.trim(),
      paymentDate,
      transactionId: transactionId.trim(),
      screenshotPath,
      notes: notes.trim(),
    })
    setSubmitting(false)
    if (res.error) {
      setError(res.error)
      return
    }
    setDone(true)
    onDone?.()
  }

  if (done) {
    return (
      <div className={cn('flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 animate-pop-in', className)}>
        <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
        <div>
          <p className="text-sm font-bold text-emerald-800">Payment proof received</p>
          <p className="mt-1 text-xs leading-relaxed text-emerald-700">
            Thank you! Our team will verify the transfer against order <b>{orderNumber}</b> and update the order
            status. You can track it any time with your order number and phone.
          </p>
        </div>
      </div>
    )
  }

  return (
    <form onSubmit={submit} className={cn('space-y-3.5 rounded-xl border border-ink-200 bg-white p-4', className)}>
      <div className="flex items-center gap-2">
        <Clock3 className="h-4 w-4 text-amber-500" />
        <p className="text-sm font-bold text-ink-900">Already paid by bank transfer? Submit your proof</p>
      </div>
      <p className="text-xs leading-relaxed text-ink-500">
        Upload the transfer screenshot and add the payment date/time or the transaction ID. We confirm every order
        manually — this helps us find your payment fast.
      </p>

      {/* Screenshot picker */}
      <div>
        <p className="mb-1.5 text-sm font-semibold text-ink-700">Payment screenshot</p>
        {preview ? (
          <div className="relative inline-block">
            <img src={preview} alt="Payment screenshot preview" className="h-28 w-44 rounded-xl border border-ink-200 object-cover" />
            <button
              type="button"
              onClick={clearFile}
              className="absolute -right-2 -top-2 rounded-full bg-white p-1 text-red-500 shadow ring-1 ring-ink-200 transition hover:bg-red-500 hover:text-white"
              aria-label="Remove screenshot"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="flex w-full flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-ink-200 px-4 py-5 text-ink-400 transition hover:border-amber-400 hover:text-amber-500"
          >
            <FileImage className="h-5 w-5" />
            <span className="text-xs font-semibold">Tap to upload the transfer screenshot</span>
            <span className="text-[11px]">JPG or PNG · up to 5 MB</span>
          </button>
        )}
        <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={pickFile} />
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Payment date & time">
          <Input type="datetime-local" value={paymentDate} onChange={(e) => setPaymentDate(e.target.value)} />
        </Field>
        <Field label="Transaction ID">
          <Input
            value={transactionId}
            onChange={(e) => setTransactionId(e.target.value)}
            placeholder="Bank reference / txn id"
          />
        </Field>
      </div>

      <Field label="Phone used for the order" hint="We match your proof to the order with this number.">
        <Input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+92 300 1234567" />
      </Field>

      <Field label="Note (optional)">
        <Textarea
          rows={2}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Anything the team should know…"
        />
      </Field>

      {error && (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-xs font-semibold text-red-600">{error}</p>
      )}

      <Button type="submit" fullWidth loading={submitting} className="!bg-amber-500 hover:!bg-amber-600 focus-visible:!ring-amber-400/40">
        {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
        Submit payment proof
      </Button>
    </form>
  )
}
