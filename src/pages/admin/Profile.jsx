import { useMemo, useState } from 'react'
import { KeyRound, Save, ShieldCheck, Lock, CheckCircle2 } from 'lucide-react'
import {
  Card,
  CardHeader,
  PageHeader,
  Field,
  Input,
  Button,
  Badge,
  EmptyState,
} from '../../components/ui'
import { authService } from '../../services/authService'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { initials } from '../../utils/format'
import { isRequired, isPhone, isPassword, isUrl, validateForm } from '../../utils/validate'
import { PERMISSIONS, ROLE_LABELS } from '../../constants'

/** Admin account page — profile details, role/permissions and password. */
export default function Profile() {
  const { user, profile, permissions, refreshProfile } = useAuth()
  const toast = useToast()

  // ── Account form
  const [account, setAccount] = useState({
    full_name: profile?.full_name || '',
    phone: profile?.phone || '',
    avatar_url: profile?.avatar_url || '',
  })
  const [accountErrors, setAccountErrors] = useState({})
  const [savingAccount, setSavingAccount] = useState(false)

  // ── Password form
  const [passwords, setPasswords] = useState({ next: '', confirm: '' })
  const [passwordErrors, setPasswordErrors] = useState({})
  const [savingPassword, setSavingPassword] = useState(false)

  const groupedPermissions = useMemo(() => {
    const groups = {}
    ;(permissions || []).forEach((key) => {
      const meta = PERMISSIONS.find((p) => p.key === key)
      const category = meta?.category || 'Other'
      groups[category] = groups[category] || []
      groups[category].push(meta?.label || key)
    })
    return groups
  }, [permissions])

  const handleSaveAccount = async (e) => {
    e.preventDefault()
    const errs = validateForm(
      { full_name: account.full_name, phone: account.phone, avatar_url: account.avatar_url },
      {
        full_name: (v) => isRequired(v, 'Full name'),
        phone: (v) => (v && v.trim() ? isPhone(v) : null),
        avatar_url: (v) => (v && v.trim() ? isUrl(v, 'Avatar URL') : null),
      }
    )
    setAccountErrors(errs)
    if (Object.keys(errs).length > 0) return

    setSavingAccount(true)
    const res = await authService.updateProfile(user?.id, {
      full_name: account.full_name.trim(),
      phone: account.phone.trim(),
      avatar_url: account.avatar_url.trim() || null,
    })
    setSavingAccount(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success('Profile updated.')
    if (typeof refreshProfile === 'function') refreshProfile()
  }

  const handleChangePassword = async (e) => {
    e.preventDefault()
    const errs = validateForm(
      { next: passwords.next, confirm: passwords.confirm },
      {
        next: (v) => isPassword(v, 6),
        confirm: (v) => (v !== passwords.next ? 'Passwords do not match.' : null),
      }
    )
    setPasswordErrors(errs)
    if (Object.keys(errs).length > 0) return

    setSavingPassword(true)
    const res = await authService.updatePassword(passwords.next)
    setSavingPassword(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success('Password changed successfully.')
    setPasswords({ next: '', confirm: '' })
  }

  const roleLabel = ROLE_LABELS[profile?.role] || profile?.role || '—'

  return (
    <>
      <PageHeader title="My profile" description="Your account details, role and security." />

      <div className="grid gap-5 lg:grid-cols-2">
        {/* ── Account details ─────────────────────────────── */}
        <Card>
          <CardHeader title="Account" subtitle="How you appear inside the admin console" />
          <form onSubmit={handleSaveAccount} className="space-y-5 p-5">
            <div className="flex items-center gap-4">
              {account.avatar_url ? (
                <img
                  src={account.avatar_url}
                  alt="Avatar preview"
                  className="h-16 w-16 shrink-0 rounded-full border border-ink-100 object-cover"
                  onError={(e) => {
                    e.currentTarget.style.display = 'none'
                  }}
                />
              ) : (
                <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-admin to-admin-dark text-xl font-bold text-white">
                  {initials(account.full_name)}
                </span>
              )}
              <div className="min-w-0">
                <p className="truncate font-bold text-ink-900">{profile?.full_name || '—'}</p>
                <p className="truncate text-sm text-ink-500">{profile?.email || '—'}</p>
                <Badge color="indigo" className="mt-1.5">
                  <ShieldCheck className="h-3 w-3" /> {roleLabel}
                </Badge>
              </div>
            </div>

            <Field label="Full name" required error={accountErrors.full_name}>
              <Input
                value={account.full_name}
                onChange={(e) => setAccount((a) => ({ ...a, full_name: e.target.value }))}
                error={accountErrors.full_name}
              />
            </Field>
            <Field label="Phone" error={accountErrors.phone} hint="Optional — shown on internal records only.">
              <Input
                value={account.phone}
                onChange={(e) => setAccount((a) => ({ ...a, phone: e.target.value }))}
                placeholder="+1 (555) 000-0000"
                error={accountErrors.phone}
              />
            </Field>
            <Field label="Avatar URL" error={accountErrors.avatar_url} hint="Paste a https image URL for your avatar.">
              <Input
                value={account.avatar_url}
                onChange={(e) => setAccount((a) => ({ ...a, avatar_url: e.target.value }))}
                placeholder="https://cdn.example.com/avatar.jpg"
              />
            </Field>

            <div className="flex justify-end">
              <Button type="submit" loading={savingAccount}>
                {!savingAccount && <Save className="h-4 w-4" />} Save changes
              </Button>
            </div>
          </form>
        </Card>

        <div className="space-y-5">
          {/* ── Role & access ─────────────────────────────── */}
          <Card>
            <CardHeader title="Role & access" subtitle="What you can do in the admin console" />
            <div className="space-y-4 p-5">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl bg-ink-50 p-3.5">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-ink-400">Email</p>
                  <p className="mt-1 truncate text-sm font-semibold text-ink-800">{profile?.email || '—'}</p>
                </div>
                <div className="rounded-xl bg-ink-50 p-3.5">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-ink-400">Role</p>
                  <p className="mt-1 text-sm font-semibold text-ink-800">{roleLabel}</p>
                </div>
              </div>

              {(permissions || []).length === 0 ? (
                <EmptyState icon={Lock} title="No permissions loaded" className="py-8" />
              ) : (
                <div className="space-y-3">
                  {Object.entries(groupedPermissions).map(([category, items]) => (
                    <div key={category}>
                      <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-ink-400">{category}</p>
                      <div className="flex flex-wrap gap-1.5">
                        {items.map((label) => (
                          <Badge key={label} color="indigo">
                            <CheckCircle2 className="h-3 w-3" /> {label}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <p className="rounded-xl bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-700">
                Permissions are managed by the Super Admin and cannot be edited here.
              </p>
            </div>
          </Card>

          {/* ── Security ──────────────────────────────────── */}
          <Card>
            <CardHeader title="Security" subtitle="Change your console password" />
            <form onSubmit={handleChangePassword} className="space-y-4 p-5">
              <Field label="New password" required error={passwordErrors.next} hint="At least 6 characters.">
                <Input
                  type="password"
                  value={passwords.next}
                  onChange={(e) => setPasswords((p) => ({ ...p, next: e.target.value }))}
                  error={passwordErrors.next}
                  autoComplete="new-password"
                />
              </Field>
              <Field label="Confirm new password" required error={passwordErrors.confirm}>
                <Input
                  type="password"
                  value={passwords.confirm}
                  onChange={(e) => setPasswords((p) => ({ ...p, confirm: e.target.value }))}
                  error={passwordErrors.confirm}
                  autoComplete="new-password"
                />
              </Field>
              <div className="flex justify-end">
                <Button type="submit" variant="secondary" loading={savingPassword}>
                  {!savingPassword && <KeyRound className="h-4 w-4" />} Update password
                </Button>
              </div>
            </form>
          </Card>
        </div>
      </div>
    </>
  )
}
