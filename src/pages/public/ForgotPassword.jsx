import { useState } from 'react'
import { Link } from 'react-router-dom'
import { KeyRound, Mail, MailCheck } from 'lucide-react'
import { Button, Card, Field, Input, LinkButton } from '../../components/ui'
import { Logo } from '../../components/market/Logo'
import { authService } from '../../services/authService'
import { useToast } from '../../context/ToastContext'
import { isEmail } from '../../utils/validate'

export default function ForgotPassword() {
  const toast = useToast()
  const [email, setEmail] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [sentTo, setSentTo] = useState('') // set after a successful send

  const sendReset = async (targetEmail) => {
    const validationError = isEmail(targetEmail)
    if (validationError) {
      setError(validationError)
      return
    }
    setError('')
    setLoading(true)
    const { error: sendError } = await authService.sendPasswordReset(targetEmail)
    setLoading(false)

    if (sendError) {
      setError(sendError)
      toast.error(sendError)
      return
    }
    setSentTo(targetEmail.trim())
    toast.success('Password reset link sent — check your inbox.')
  }

  const handleSubmit = (e) => {
    e.preventDefault()
    sendReset(email)
  }

  // ── Success panel ──
  if (sentTo) {
    return (
      <Card className="p-6 text-center sm:p-8">
        <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-primary-50">
          <MailCheck className="h-8 w-8 text-primary-600" />
        </span>
        <h1 className="mt-4 font-display text-2xl font-extrabold text-ink-900">Check your inbox</h1>
        <p className="mt-2 text-sm leading-relaxed text-ink-500">
          We sent a password reset link to <span className="font-bold text-ink-800">{sentTo}</span>. Follow the
          link to choose a new password — it returns you straight back to MT Aura.
        </p>
        <div className="mt-5 rounded-xl bg-ink-50 p-4 text-left text-xs leading-relaxed text-ink-500">
          <span className="font-bold text-ink-700">No email after a few minutes?</span> Check your spam folder,
          then use “Send again” below. Still stuck? Contact{' '}
          <a href="mailto:mtaurastore@gmail.com" className="font-semibold text-primary-600 hover:underline">
            mtaurastore@gmail.com
          </a>
          .
        </div>
        <div className="mt-5 flex flex-col gap-2.5">
          <Button variant="outline" fullWidth loading={loading} onClick={() => sendReset(sentTo)}>
            <Mail className="h-4 w-4" /> Send again
          </Button>
          <LinkButton to="/login" variant="ghost" fullWidth>
            Back to sign in
          </LinkButton>
        </div>
      </Card>
    )
  }

  // ── Request form ──
  return (
    <Card className="p-6 sm:p-8">
      <div className="mb-6 flex justify-center lg:hidden">
        <Logo />
      </div>

      <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-primary-50">
        <KeyRound className="h-5 w-5 text-primary-600" />
      </span>
      <h1 className="mt-4 text-center font-display text-2xl font-extrabold tracking-tight text-ink-900">
        Forgot your password?
      </h1>
      <p className="mx-auto mt-1.5 max-w-xs text-center text-sm text-ink-500">
        No worries — enter the email you registered with and we'll send you a secure reset link.
      </p>

      <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
        <Field label="Email address" required error={error}>
          <Input
            type="email"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value)
              setError('')
            }}
            placeholder="you@example.com"
            autoComplete="email"
            error={error}
          />
        </Field>

        <Button type="submit" fullWidth size="lg" loading={loading}>
          Send reset link
        </Button>
      </form>

      <p className="mt-5 text-center text-sm text-ink-500">
        Remembered it after all?{' '}
        <Link to="/login" className="font-bold text-primary-600 transition-colors hover:text-primary-700">
          Back to sign in
        </Link>
      </p>
    </Card>
  )
}
