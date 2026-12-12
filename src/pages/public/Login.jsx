import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Eye, EyeOff, Info, LogIn } from 'lucide-react'
import { Button, Card, Checkbox, Field, Input } from '../../components/ui'
import { Logo } from '../../components/market/Logo'
import { authService } from '../../services/authService'
import { useToast } from '../../context/ToastContext'
import { isEmail, isRequired, validateForm } from '../../utils/validate'

const DEMO_PASSWORD = 'MTAura@123'
const DEMO_ACCOUNTS = [
  { label: 'Super Admin', email: 'superadmin@mtaura.com' },
  { label: 'Admin', email: 'admin@mtaura.com' },
  { label: 'Customer', email: 'customer@mtaura.com' },
]

export default function Login() {
  const navigate = useNavigate()
  const location = useLocation()
  const toast = useToast()

  const [values, setValues] = useState({ email: '', password: '' })
  const [errors, setErrors] = useState({})
  const [inlineError, setInlineError] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [remember, setRemember] = useState(true)
  const [loading, setLoading] = useState(false)

  const handleSubmit = async (e) => {
    e.preventDefault()
    const nextErrors = validateForm(values, {
      email: isEmail,
      password: (v) => isRequired(v, 'Password'),
    })
    setErrors(nextErrors)
    setInlineError('')
    if (Object.keys(nextErrors).length > 0) return

    setLoading(true)
    const { data, error } = await authService.signIn(values.email, values.password)
    if (error) {
      setLoading(false)
      setInlineError(error)
      toast.error(error)
      return
    }

    // Resolve role + name from the freshly signed-in user to route correctly
    let role = 'customer'
    let fullName = data?.user?.user_metadata?.full_name || ''
    if (data?.user?.id) {
      const prof = await authService.getProfile(data.user.id)
      if (prof.data) {
        role = prof.data.role || role
        fullName = prof.data.full_name || fullName
      }
    }

    setLoading(false)
    toast.success(`Welcome back, ${fullName}`)
    if (role === 'super_admin') navigate('/super-admin', { replace: true })
    else if (role === 'admin') navigate('/admin', { replace: true })
    else navigate(location.state?.from || '/account', { replace: true })
  }

  return (
    <Card className="p-6 sm:p-8">
      <div className="mb-6 flex justify-center lg:hidden">
        <Logo />
      </div>

      <h1 className="font-display text-2xl font-extrabold tracking-tight text-ink-900">Welcome back</h1>
      <p className="mt-1.5 text-sm text-ink-500">
        Sign in to your MT Aura account to track orders, save wishlists and check out faster.
      </p>

      <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
        <Field label="Email address" required error={errors.email}>
          <Input
            type="email"
            value={values.email}
            onChange={(e) => {
              setValues((v) => ({ ...v, email: e.target.value }))
              setErrors((prev) => ({ ...prev, email: undefined }))
            }}
            placeholder="you@example.com"
            autoComplete="email"
            error={errors.email}
          />
        </Field>

        <Field label="Password" required error={errors.password}>
          <div className="relative">
            <Input
              type={showPassword ? 'text' : 'password'}
              value={values.password}
              onChange={(e) => {
                setValues((v) => ({ ...v, password: e.target.value }))
                setErrors((prev) => ({ ...prev, password: undefined }))
              }}
              placeholder="••••••••"
              autoComplete="current-password"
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

        <div className="flex items-center justify-between gap-3">
          <Checkbox
            label="Remember me"
            description="Stay signed in on this device for 30 days."
            checked={remember}
            onChange={(e) => setRemember(e.target.checked)}
          />
        </div>

        {inlineError && (
          <p className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-600">
            {inlineError}
          </p>
        )}

        <Button type="submit" fullWidth size="lg" loading={loading}>
          <LogIn className="h-4 w-4" /> Sign in
        </Button>

        <p className="text-center text-sm text-ink-500">
          <Link to="/forgot-password" className="font-semibold text-primary-600 transition-colors hover:text-primary-700">
            Forgot your password?
          </Link>
        </p>
      </form>

      <p className="mt-5 text-center text-sm text-ink-500">
        New to MT Aura?{' '}
        <Link to="/register" className="font-bold text-primary-600 transition-colors hover:text-primary-700">
          Create a free account
        </Link>
      </p>

      {/* Demo accounts */}
      <div className="mt-6 rounded-2xl border border-dashed border-ink-200 bg-ink-50 p-4">
        <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-ink-500">
          <Info className="h-3.5 w-3.5" /> Demo accounts — for testing
        </p>
        <div className="mt-2.5 space-y-1.5">
          {DEMO_ACCOUNTS.map((acc) => (
            <button
              key={acc.email}
              type="button"
              onClick={() => {
                setValues({ email: acc.email, password: DEMO_PASSWORD })
                setErrors({})
                setInlineError('')
              }}
              className="flex w-full items-center justify-between gap-3 rounded-lg bg-white px-3 py-2 text-xs ring-1 ring-ink-200 transition-all hover:ring-2 hover:ring-primary-400"
            >
              <span className="font-bold text-ink-700">{acc.label}</span>
              <span className="truncate text-ink-500">{acc.email}</span>
            </button>
          ))}
        </div>
        <p className="mt-2 text-[11px] text-ink-400">
          Click an account to auto-fill the form — password:{' '}
          <span className="font-mono font-bold text-ink-600">{DEMO_PASSWORD}</span>
        </p>
      </div>
    </Card>
  )
}
