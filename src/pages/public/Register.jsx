import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Eye, EyeOff, MailCheck, Rocket, UserPlus } from 'lucide-react'
import { Button, Card, Checkbox, Field, Input, LinkButton } from '../../components/ui'
import { Logo } from '../../components/market/Logo'
import { authService } from '../../services/authService'
import { useToast } from '../../context/ToastContext'
import { SUPPORT_EMAIL } from '../../constants'
import { isEmail, isPassword, isPhone, isRequired, validateForm } from '../../utils/validate'
import { freeShippingLabel, useSiteSettings } from '../../hooks/useSiteSettings'

const EMPTY_FORM = { fullName: '', email: '', phone: '', password: '', confirmPassword: '', terms: false }

export default function Register() {
  const freeShipRs = freeShippingLabel(useSiteSettings())
  const toast = useToast()
  const navigate = useNavigate()
  const [values, setValues] = useState(EMPTY_FORM)
  const [errors, setErrors] = useState({})
  const [inlineError, setInlineError] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)
  const [loading, setLoading] = useState(false)
  const [sentEmail, setSentEmail] = useState('') // set when a confirmation email was sent

  const set = (field) => (e) => {
    const value = field === 'terms' ? e.target.checked : e.target.value
    setValues((v) => ({ ...v, [field]: value }))
    setErrors((prev) => ({ ...prev, [field]: undefined }))
    setInlineError('')
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    const nextErrors = validateForm(values, {
      fullName: (v) => isRequired(v, 'Full name'),
      email: isEmail,
      phone: (v) => (v && v.trim() !== '' ? isPhone(v) : null),
      password: (v) => isPassword(v, 8),
      confirmPassword: (v, vals) => (v === vals.password ? null : 'Passwords do not match.'),
      terms: (v) => (v ? null : 'Please accept the Terms to continue.'),
    })
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return

    setLoading(true)
    const { data, error } = await authService.signUp({
      email: values.email,
      password: values.password,
      fullName: values.fullName,
      phone: values.phone,
    })

    if (error) {
      setLoading(false)
      setInlineError(error)
      toast.error(error)
      return
    }

    // data.session present → email confirmation is disabled, user is signed in
    if (data?.session) {
      setLoading(false)
      toast.success('Account created — welcome to MT Aura!')
      navigate('/account', { replace: true })
      return
    }

    // No session → Supabase sent a confirmation email
    setLoading(false)
    setSentEmail(values.email.trim())
    toast.success('Account created — check your inbox to confirm your email.')
  }

  // ── Confirmation-email success panel ──
  if (sentEmail) {
    return (
      <Card className="p-6 text-center sm:p-8">
        <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-50">
          <MailCheck className="h-8 w-8 text-emerald-600" />
        </span>
        <h1 className="mt-4 font-display text-2xl font-extrabold text-ink-900">Confirm your email</h1>
        <p className="mt-2 text-sm leading-relaxed text-ink-500">
          We sent a confirmation link to{' '}
          <span className="font-bold text-ink-800">{sentEmail}</span>. Click it to activate your MT Aura account —
          then sign in and start shopping.
        </p>
        <div className="mt-5 rounded-xl bg-ink-50 p-4 text-left text-xs leading-relaxed text-ink-500">
          <span className="font-bold text-ink-700">Didn't get the email?</span> Check your spam folder, give it a
          minute or two, or contact{' '}
          <a href={`mailto:${SUPPORT_EMAIL}`} className="font-semibold text-primary-600 hover:underline">
            {SUPPORT_EMAIL}
          </a>{' '}
          and we'll sort it out.
        </div>
        <LinkButton to="/login" variant="outline" fullWidth className="mt-5">
          Back to sign in
        </LinkButton>
      </Card>
    )
  }

  // ── Registration form ──
  return (
    <Card className="p-6 sm:p-8">
      <div className="mb-6 flex justify-center lg:hidden">
        <Logo />
      </div>

      <h1 className="font-display text-2xl font-extrabold tracking-tight text-ink-900">Create your account</h1>
      <p className="mt-1.5 text-sm text-ink-500">
        Join millions of shoppers — free forever, with buyer protection on every order.
      </p>

      <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
        <Field label="Full name" required error={errors.fullName}>
          <Input
            value={values.fullName}
            onChange={set('fullName')}
            placeholder="Alex Morgan"
            autoComplete="name"
            error={errors.fullName}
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

        <Field label="Phone number" hint="Optional — helps with delivery coordination." error={errors.phone}>
          <Input
            type="tel"
            value={values.phone}
            onChange={set('phone')}
            placeholder="+1 555 000 0000"
            autoComplete="tel"
            error={errors.phone}
          />
        </Field>

        <Field label="Password" required error={errors.password} hint="At least 8 characters.">
          <div className="relative">
            <Input
              type={showPassword ? 'text' : 'password'}
              value={values.password}
              onChange={set('password')}
              placeholder="Create a strong password"
              autoComplete="new-password"
              className="pr-11"
              error={errors.password}
            />
            <button
              type="button"
              onClick={() => setShowPassword((s) => !s)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1 text-ink-400 transition-colors hover:bg-ink-100 hover:text-ink-700"
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </Field>

        <Field label="Confirm password" required error={errors.confirmPassword}>
          <div className="relative">
            <Input
              type={showConfirm ? 'text' : 'password'}
              value={values.confirmPassword}
              onChange={set('confirmPassword')}
              placeholder="Repeat your password"
              autoComplete="new-password"
              className="pr-11"
              error={errors.confirmPassword}
            />
            <button
              type="button"
              onClick={() => setShowConfirm((s) => !s)}
              aria-label={showConfirm ? 'Hide password confirmation' : 'Show password confirmation'}
              className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1 text-ink-400 transition-colors hover:bg-ink-100 hover:text-ink-700"
            >
              {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </Field>

        <div>
          <Checkbox
            label={
              <>
                I agree to the{' '}
                <Link to="/terms" className="font-semibold text-primary-600 hover:underline">Terms of Service</Link>{' '}
                and{' '}
                <Link to="/privacy" className="font-semibold text-primary-600 hover:underline">Privacy Policy</Link>
              </>
            }
            checked={values.terms}
            onChange={set('terms')}
          />
          {errors.terms && <p className="mt-1.5 text-xs font-medium text-red-600">{errors.terms}</p>}
        </div>

        {inlineError && (
          <p className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-600">
            {inlineError}
          </p>
        )}

        <Button type="submit" fullWidth size="lg" loading={loading}>
          <UserPlus className="h-4 w-4" /> Create account
        </Button>
      </form>

      <p className="mt-5 flex items-center justify-center gap-1.5 text-center text-xs text-ink-400">
        <Rocket className="h-3.5 w-3.5" /> Free shipping over {freeShipRs} · 14-day returns · Buyer protection
        included
      </p>

      <p className="mt-4 text-center text-sm text-ink-500">
        Already have an account?{' '}
        <Link to="/login" className="font-bold text-primary-600 transition-colors hover:text-primary-700">
          Sign in
        </Link>
      </p>
    </Card>
  )
}
