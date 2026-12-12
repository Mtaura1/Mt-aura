import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  AlertTriangle, Database, Download, KeyRound, LogOut, Mail, ShieldCheck,
} from 'lucide-react'
import {
  Button, Card, CardHeader, ConfirmDialog, Field, Input, PageHeader, Toggle,
} from '../../components/ui'
import { useToast } from '../../context/ToastContext'
import { authService } from '../../services/authService'
import { supabase, getErrorMessage } from '../../lib/supabase'
import { isPassword, validateForm } from '../../utils/validate'
import { SUPPORT_EMAIL } from '../../constants'

const PREFS_KEY = 'mt-aura-prefs'

const DEFAULT_PREFS = {
  order_updates: true,
  promotions: false,
  newsletter: false,
  product_alerts: true,
}

const PREF_ROWS = [
  { key: 'order_updates', label: 'Order updates', desc: 'Status changes, shipping and delivery notifications.' },
  { key: 'promotions', label: 'Promotions', desc: 'Flash sales, coupon drops and seasonal events.' },
  { key: 'newsletter', label: 'Newsletter', desc: 'A monthly digest of new arrivals and editor picks.' },
  { key: 'product_alerts', label: 'Product alerts', desc: 'Back-in-stock and price-drop alerts for your wishlist.' },
]

function loadPrefs() {
  try {
    return { ...DEFAULT_PREFS, ...JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') }
  } catch {
    return DEFAULT_PREFS
  }
}

export default function AccountSettings() {
  const toast = useToast()
  const navigate = useNavigate()

  // Password form
  const [pwForm, setPwForm] = useState({ password: '', confirm: '' })
  const [pwErrors, setPwErrors] = useState({})
  const [savingPw, setSavingPw] = useState(false)

  // Sign out everywhere
  const [signOutOpen, setSignOutOpen] = useState(false)
  const [signingOut, setSigningOut] = useState(false)

  // Email preferences (localStorage-backed)
  const [prefs, setPrefs] = useState(loadPrefs)

  const changePassword = async (e) => {
    e.preventDefault()
    const errors = validateForm(pwForm, {
      password: (v) => isPassword(v, 8),
      confirm: (v, all) =>
        !v ? 'Please confirm your new password.' : v !== all.password ? 'Passwords do not match.' : null,
    })
    setPwErrors(errors)
    if (Object.keys(errors).length > 0) return

    setSavingPw(true)
    const res = await authService.updatePassword(pwForm.password)
    setSavingPw(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success('Password updated', 'Use your new password next time you sign in.')
    setPwForm({ password: '', confirm: '' })
  }

  const signOutEverywhere = async () => {
    setSigningOut(true)
    const { error } = await supabase.auth.signOut({ scope: 'global' })
    setSigningOut(false)
    setSignOutOpen(false)
    if (error) {
      toast.error(getErrorMessage(error))
      return
    }
    toast.success('Signed out of all devices')
    navigate('/login')
  }

  const setPref = (key, value) => {
    const next = { ...prefs, [key]: value }
    setPrefs(next)
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(next))
    } catch {
      /* storage unavailable — preference still applies for this session */
    }
    toast.success('Preferences saved')
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        title="Account Settings"
        description="Security, communication preferences and privacy controls."
      />

      {/* Sign-in & security */}
      <Card>
        <CardHeader title="Sign-in & security" subtitle="Keep your account safe" />
        <div className="p-5">
          <form onSubmit={changePassword} className="space-y-4">
            <p className="flex items-center gap-2 text-sm font-bold text-ink-800">
              <KeyRound className="h-4 w-4 text-customer-dark" /> Change password
            </p>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="New password" required error={pwErrors.password} hint="At least 8 characters.">
                <Input
                  type="password"
                  value={pwForm.password}
                  onChange={(e) => setPwForm((f) => ({ ...f, password: e.target.value }))}
                  placeholder="••••••••"
                  autoComplete="new-password"
                />
              </Field>
              <Field label="Confirm password" required error={pwErrors.confirm}>
                <Input
                  type="password"
                  value={pwForm.confirm}
                  onChange={(e) => setPwForm((f) => ({ ...f, confirm: e.target.value }))}
                  placeholder="Repeat new password"
                  autoComplete="new-password"
                />
              </Field>
            </div>
            <div className="flex justify-end">
              <Button type="submit" loading={savingPw}>Update password</Button>
            </div>
          </form>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-ink-100 pt-5">
            <div>
              <p className="text-sm font-bold text-ink-800">Sign out of all devices</p>
              <p className="mt-0.5 text-xs text-ink-500">
                Ends every active session, including other browsers and phones.
              </p>
            </div>
            <Button variant="outline" onClick={() => setSignOutOpen(true)}>
              <LogOut className="h-4 w-4" /> Sign out everywhere
            </Button>
          </div>
        </div>
      </Card>

      {/* Email preferences */}
      <Card>
        <CardHeader title="Email preferences" subtitle="Choose what lands in your inbox" />
        <div className="divide-y divide-ink-100">
          {PREF_ROWS.map((row) => (
            <div key={row.key} className="px-5 py-4">
              <Toggle
                checked={Boolean(prefs[row.key])}
                onChange={(v) => setPref(row.key, v)}
                label={row.label}
                description={row.desc}
              />
            </div>
          ))}
        </div>
      </Card>

      {/* Data & privacy */}
      <Card>
        <CardHeader title="Data & privacy" subtitle="How your data is handled" />
        <ul className="divide-y divide-ink-100">
          <li className="flex items-start gap-3 px-5 py-4">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-customer-softer text-customer-dark">
              <Database className="h-5 w-5" />
            </span>
            <div>
              <p className="text-sm font-bold text-ink-800">Secure storage</p>
              <p className="mt-0.5 text-sm text-ink-500">
                Your data is stored in Supabase and protected with row-level security — only you can read your
                orders, addresses and messages.
              </p>
            </div>
          </li>
          <li className="flex items-start gap-3 px-5 py-4">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-customer-softer text-customer-dark">
              <Download className="h-5 w-5" />
            </span>
            <div>
              <p className="text-sm font-bold text-ink-800">Request a data export</p>
              <p className="mt-0.5 text-sm text-ink-500">
                Want a copy of everything we store about you? Email us and we will send a machine-readable archive.
              </p>
              <a
                href={`mailto:${SUPPORT_EMAIL}?subject=Data%20export%20request`}
                className="mt-1 inline-flex items-center gap-1.5 text-sm font-bold text-customer-dark hover:underline"
              >
                <Mail className="h-3.5 w-3.5" /> {SUPPORT_EMAIL}
              </a>
            </div>
          </li>
          <li className="flex items-start gap-3 px-5 py-4">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-customer-softer text-customer-dark">
              <ShieldCheck className="h-5 w-5" />
            </span>
            <div>
              <p className="text-sm font-bold text-ink-800">Your rights</p>
              <p className="mt-0.5 text-sm text-ink-500">
                You can correct or delete personal information at any time from this dashboard, or ask us to do it
                for you.
              </p>
            </div>
          </li>
        </ul>
      </Card>

      {/* Danger zone */}
      <div className="rounded-2xl border border-red-200 bg-red-50/50 p-5">
        <p className="flex items-center gap-2 text-sm font-bold text-red-700">
          <AlertTriangle className="h-4 w-4" /> Danger zone
        </p>
        <p className="mt-1.5 text-sm leading-relaxed text-red-600/90">
          Deleting your account is permanent — orders, reviews and saved addresses are removed and cannot be
          recovered. To request deletion, contact support at{' '}
          <a
            href={`mailto:${SUPPORT_EMAIL}?subject=Account%20deletion%20request`}
            className="font-bold text-red-700 underline decoration-red-300 underline-offset-2"
          >
            {SUPPORT_EMAIL}
          </a>{' '}
          from your registered email address.
        </p>
      </div>

      <ConfirmDialog
        open={signOutOpen}
        onClose={() => setSignOutOpen(false)}
        onConfirm={signOutEverywhere}
        loading={signingOut}
        title="Sign out of all devices?"
        message="Every active session will be terminated and you will need to sign in again on each device."
        confirmText="Sign out everywhere"
      />
    </div>
  )
}
