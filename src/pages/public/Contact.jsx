import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  CheckCircle2, Clock, Facebook, Instagram, LogIn, Mail, MapPin, Phone, Send, Twitter, Youtube,
} from 'lucide-react'
import { Button, Card, Field, Input, Select, Textarea } from '../../components/ui'
import { shopService } from '../../services/shopService'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { SUPPORT_EMAIL, SUPPORT_PHONE, TICKET_CATEGORIES } from '../../constants'
import { isEmail, isRequired, validateForm } from '../../utils/validate'

const EMPTY_FORM = { name: '', email: '', subject: '', category: 'Order issue', message: '' }

const CATEGORY_OPTIONS = TICKET_CATEGORIES.map((c) => ({ value: c, label: c }))

export default function Contact() {
  const toast = useToast()
  const { user, profile } = useAuth()
  const [values, setValues] = useState(EMPTY_FORM)
  const [errors, setErrors] = useState({})
  const [sending, setSending] = useState(false)
  const [guestNotice, setGuestNotice] = useState(false)
  const [submittedTicket, setSubmittedTicket] = useState(null)

  // Prefill from the signed-in profile when available
  useEffect(() => {
    if (user) {
      setValues((v) => ({
        ...v,
        name: v.name || profile?.full_name || '',
        email: v.email || user.email || '',
      }))
    }
  }, [user, profile])

  const set = (field) => (e) => {
    setValues((v) => ({ ...v, [field]: e.target.value }))
    setErrors((prev) => ({ ...prev, [field]: undefined }))
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setGuestNotice(false)

    const nextErrors = validateForm(values, {
      name: (v) => isRequired(v, 'Name'),
      email: isEmail,
      subject: (v) => isRequired(v, 'Subject'),
      category: (v) => isRequired(v, 'Category'),
      message: (v) =>
        !v || v.trim().length < 20 ? 'Please describe your request in at least 20 characters.' : null,
    })
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return

    // Guests can't open tickets — point them to sign-in or direct email
    if (!user) {
      setGuestNotice(true)
      return
    }

    setSending(true)
    const { data, error } = await shopService.createTicket({
      userId: user.id,
      subject: `${values.subject.trim()} — ${values.name.trim()}`,
      category: values.category,
      message: `${values.message.trim()}\n\n(Preferred reply address: ${values.email.trim()})`,
    })
    setSending(false)

    if (error) {
      toast.error(error)
      return
    }
    setSubmittedTicket(data)
    toast.success('Message sent! Our support team replies within 24 hours.')
  }

  const resetForm = () => {
    setValues({ ...EMPTY_FORM, name: profile?.full_name || '', email: user?.email || '' })
    setErrors({})
    setSubmittedTicket(null)
    setGuestNotice(false)
  }

  return (
    <div className="container-app py-10 lg:py-14">
      {/* Heading */}
      <div className="mx-auto max-w-2xl text-center">
        <p className="text-xs font-bold uppercase tracking-widest text-primary-600">Contact us</p>
        <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight text-ink-900 sm:text-4xl">
          We're here to help.
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-ink-500 sm:text-base">
          Questions about an order, a product, or your account? Send us a message — a real human from the MT Aura
          support team will get back to you.
        </p>
      </div>

      {/* Split card */}
      <Card className="mx-auto mt-10 grid max-w-5xl overflow-hidden lg:grid-cols-5">
        {/* Left — info panel */}
        <div className="relative overflow-hidden bg-gradient-to-br from-ink-900 via-ink-900 to-primary-800 p-8 text-white lg:col-span-2 lg:p-10">
          <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-primary-500/20 blur-3xl" />
          <h2 className="relative font-display text-xl font-extrabold">Talk to a human</h2>
          <p className="relative mt-2 text-sm leading-relaxed text-ink-300">
            Our support team is spread across time zones so someone is always awake. Average first response: under
            2 hours during business hours.
          </p>

          <ul className="relative mt-7 space-y-4 text-sm">
            <li>
              <a href={`mailto:${SUPPORT_EMAIL}`} className="group flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/10 ring-1 ring-white/15 transition-colors group-hover:bg-primary-600">
                  <Mail className="h-4 w-4" />
                </span>
                <span>
                  <span className="block text-xs font-semibold uppercase tracking-wide text-ink-400">Email</span>
                  <span className="font-semibold transition-colors group-hover:text-primary-300">{SUPPORT_EMAIL}</span>
                </span>
              </a>
            </li>
            <li>
              <a href={`tel:${SUPPORT_PHONE.replace(/[^+\d]/g, '')}`} className="group flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/10 ring-1 ring-white/15 transition-colors group-hover:bg-primary-600">
                  <Phone className="h-4 w-4" />
                </span>
                <span>
                  <span className="block text-xs font-semibold uppercase tracking-wide text-ink-400">Phone</span>
                  <span className="font-semibold transition-colors group-hover:text-primary-300">{SUPPORT_PHONE}</span>
                </span>
              </a>
            </li>
            <li className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/10 ring-1 ring-white/15">
                <MapPin className="h-4 w-4" />
              </span>
              <span>
                <span className="block text-xs font-semibold uppercase tracking-wide text-ink-400">Head office</span>
                <span className="font-semibold">128 Market Street, Suite 300<br />San Francisco, CA 94105</span>
              </span>
            </li>
          </ul>

          <div className="relative mt-7 flex items-start gap-3 rounded-2xl bg-white/5 p-4 ring-1 ring-white/10">
            <Clock className="mt-0.5 h-4 w-4 shrink-0 text-primary-400" />
            <p className="text-xs leading-relaxed text-ink-300">
              <span className="font-bold text-white">Response-time promise:</span> every ticket gets a human
              answer within 24 hours — most arrive within a couple of hours. Urgent order issues are prioritized.
            </p>
          </div>

          <div className="relative mt-7 flex gap-2">
            {[Facebook, Twitter, Instagram, Youtube].map((Icon, i) => (
              <a
                key={i}
                href="#"
                onClick={(e) => e.preventDefault()}
                aria-label="MT Aura social link"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-ink-300 ring-1 ring-white/15 transition-colors hover:bg-primary-600 hover:text-white"
              >
                <Icon className="h-4 w-4" />
              </a>
            ))}
          </div>
        </div>

        {/* Right — form */}
        <div className="p-8 lg:col-span-3 lg:p-10">
          {submittedTicket ? (
            <div className="flex h-full flex-col items-center justify-center py-8 text-center">
              <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-50">
                <CheckCircle2 className="h-8 w-8 text-emerald-600" />
              </span>
              <h3 className="mt-4 font-display text-xl font-extrabold text-ink-900">Message received!</h3>
              <p className="mt-2 max-w-sm text-sm leading-relaxed text-ink-500">
                Your request has been logged as ticket{' '}
                <span className="font-mono font-bold text-ink-800">#{String(submittedTicket.id).slice(0, 8)}</span>{' '}
                and routed to our <span className="font-semibold text-ink-700">{submittedTicket.category}</span>{' '}
                specialists. Track replies anytime from{' '}
                <Link to="/account/support" className="font-semibold text-primary-600 hover:underline">
                  Account → Support
                </Link>
                .
              </p>
              <Button variant="outline" className="mt-6" onClick={resetForm}>
                Send another message
              </Button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              <h3 className="font-display text-lg font-bold text-ink-900">Send us a message</h3>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Your name" required error={errors.name}>
                  <Input
                    value={values.name}
                    onChange={set('name')}
                    placeholder="Alex Morgan"
                    autoComplete="name"
                    error={errors.name}
                  />
                </Field>
                <Field label="Email address" required error={errors.email}>
                  <Input
                    type="email"
                    value={values.email}
                    onChange={set('email')}
                    placeholder="you@example.com"
                    autoComplete="email"
                    error={errors.email}
                  />
                </Field>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Subject" required error={errors.subject}>
                  <Input
                    value={values.subject}
                    onChange={set('subject')}
                    placeholder="e.g. Order not delivered yet"
                    error={errors.subject}
                  />
                </Field>
                <Field label="Category" required error={errors.category}>
                  <Select
                    value={values.category}
                    onChange={set('category')}
                    options={CATEGORY_OPTIONS}
                    error={errors.category}
                    aria-label="Ticket category"
                  />
                </Field>
              </div>

              <Field label="Message" required error={errors.message} hint="Include your order number if relevant.">
                <Textarea
                  value={values.message}
                  onChange={set('message')}
                  rows={5}
                  placeholder="Tell us what happened — the more detail you share, the faster we can fix it."
                  error={errors.message}
                />
              </Field>

              {guestNotice && (
                <div className="flex items-start gap-3 rounded-2xl border border-primary-200 bg-primary-50 p-4">
                  <LogIn className="mt-0.5 h-4 w-4 shrink-0 text-primary-600" />
                  <div className="text-sm text-ink-600">
                    <p className="font-bold text-ink-900">Sign in to track your request</p>
                    <p className="mt-0.5">
                      Messages sent while signed in get a tracked ticket with live status updates. Not a member
                      yet? Email us directly at{' '}
                      <a href={`mailto:${SUPPORT_EMAIL}`} className="font-semibold text-primary-600 hover:underline">
                        {SUPPORT_EMAIL}
                      </a>{' '}
                      — or{' '}
                      <Link to="/login" className="font-semibold text-primary-600 hover:underline">
                        sign in
                      </Link>{' '}
                      and we'll fill in your details automatically.
                    </p>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <p className="text-xs text-ink-400">
                  By sending you agree to our{' '}
                  <Link to="/privacy" className="font-semibold text-ink-600 hover:underline">privacy policy</Link>.
                </p>
                <Button type="submit" loading={sending}>
                  <Send className="h-4 w-4" /> Send message
                </Button>
              </div>
            </form>
          )}
        </div>
      </Card>
    </div>
  )
}
