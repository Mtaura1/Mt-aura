import { useEffect, useMemo, useRef, useState } from 'react'
import { Building2, Check, CheckCircle2, Clock3, Copy, FileImage, Loader2, Send, X } from 'lucide-react'
import { Button, Field, Input, Textarea } from '../ui'
import { marketService } from '../../services/marketService'
import { shopService } from '../../services/shopService'
import { formatPrice, cn } from '../../utils/format'

/**
 * Bank-details card — mirrors the store's banking details already configured
 * on the website (Admin → Settings), with one-tap copy buttons so the buyer
 * can transfer without typing anything wrong.
 */
function BankDetailsCard() {
  const [bank, setBank] = useState(null)
  const [copied, setCopied] = useState('')

  useEffect(() => {
    let alive = true
    marketService.getSiteSettings().then(({ data }) => {
      if (!alive || !data) return
      const details = {
        bankName: data.bank_transfer_bank_name || '',
        accountName: data.bank_transfer_account_name || '',
        accountNumber: data.bank_transfer_account_number || '',
        iban: data.bank_transfer_iban || '',
        instructions: data.bank_transfer_instructions || '',
      }
      if (details.bankName || details.accountName || details.accountNumber || details.iban) setBank(details)
    })
    return () => {
      alive = false
    }
  }, [])

  const copy = async (value, key) => {
    if (!value) return
    try {
      await navigator.clipboard.writeText(value)
      setCopied(key)
      setTimeout(() => setCopied(''), 1600)
    } catch {
      /* clipboard blocked — the value is still visible to copy manually */
    }
  }

  if (!bank) return null

  const rows = [
    ['bank', 'Bank', bank.bankName],
    ['name', 'Account title', bank.accountName],
    ['number', 'Account number', bank.accountNumber],
    ['iban', 'IBAN', bank.iban],
  ].filter(([, , v]) => v)

  return (
    <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5">
      <p className="flex items-center gap-1.5 text-xs font-bold text-amber-800">
        <Building2 className="h-3.5 w-3.5" /> Send the payment to this account
      </p>
      <div className="mt-2 space-y-1.5">
        {rows.map(([key, label, value]) => (
          <div key={key} className="flex items-center justify-between gap-2 rounded-lg bg-white/80 px-2.5 py-1.5">
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-wide text-ink-400">{label}</p>
              <p className="truncate text-xs font-semibold text-ink-800">{value}</p>
            </div>
            <button
              type="button"
              onClick={() => copy(value, key)}
              aria-label={`Copy ${label}`}
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-ink-400 transition hover:bg-amber-100 hover:text-amber-700"
            >
              {copied === key ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
            </button>
          </div>
        ))}
      </div>
      {bank.instructions && <p className="mt-2 text-[11px] leading-relaxed text-amber-800/90">{bank.instructions}</p>}
    </div>
  )
}

/**
 * Payment proof form — the buyer pays the advance / order amount to the
 * store's bank account, then uploads the transfer screenshot and details.
 * Works for guests (no login) and signed-in customers, COD or bank transfer
 * alike — it appears right after the order is placed (or later from the
 * /track page) whenever the ordered product has "advance payment" enabled.
 *
 *  <PaymentProofForm orderNumber="PO-MT-…" defaultPhone="+92…" defaultAmount={5200} />
 */
export default function PaymentProofForm({ orderNumber, defaultPhone = '', defaultAmount = null, onDone, className }) {
  const fileRef = useRef(null)
  const [phone, setPhone] = useState(defaultPhone)
  const [amount, setAmount] = useState(defaultAmount != null ? String(defaultAmount) : '')
  const [file, setFile] = useState(null)
  const [preview, setPreview] = useState('')
  const [paymentDate, setPaymentDate] = useState('')
  const [transactionId, setTransactionId] = useState('')
  const [notes, setNotes] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)

  const amountHint = useMemo(() => {
    const n = Number(amount)
    return Number.isFinite(n) && n > 0 ? formatPrice(n) : ''
  }, [amount])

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
      amount: Number(amount) > 0 ? Number(amount) : null,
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
          <p className="text-sm font-bold text-emerald-800">Payment details received</p>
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
        <p className="text-sm font-bold text-ink-900">Pay in advance & submit your payment proof</p>
      </div>
      <p className="text-xs leading-relaxed text-ink-500">
        Transfer the amount to our bank account below, then upload the transfer screenshot with the payment
        date/time or transaction ID. We confirm every payment manually — this helps us find it fast and start your
        order without delay.
      </p>

      {/* Store banking details, straight from the website settings */}
      <BankDetailsCard />

      {/* Screenshot picker */}
      <div>
        <p className="mb-1.5 text-sm font-semibold text-ink-700">Payment screenshot (evidence)</p>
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
        <Field label="Amount transferred" hint={amountHint ? `Shown to the team as ${amountHint}` : 'The advance / order amount you paid'}>
          <Input
            type="number"
            min="1"
            step="0.01"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="e.g. 250"
          />
        </Field>
        <Field label="Payment date & time">
          <Input type="datetime-local" value={paymentDate} onChange={(e) => setPaymentDate(e.target.value)} />
        </Field>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Transaction ID">
          <Input
            value={transactionId}
            onChange={(e) => setTransactionId(e.target.value)}
            placeholder="Bank reference / txn id"
          />
        </Field>
        <Field label="Phone used for the order" hint="We match your proof to the order with this number.">
          <Input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+92 3XX XXXXXXX" />
        </Field>
      </div>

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
        Submit payment details
      </Button>
    </form>
  )
}
