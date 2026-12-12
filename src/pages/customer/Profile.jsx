import { useEffect, useState } from 'react'
import { Camera, Phone, Save, ShieldCheck, User as UserIcon } from 'lucide-react'
import { Badge, Button, Card, CardHeader, Field, Input, PageHeader, ImageUploader } from '../../components/ui'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { authService } from '../../services/authService'
import { isPhone, isRequired, isUrl, validateForm } from '../../utils/validate'
import { formatDate, initials } from '../../utils/format'
import { ROLE_LABELS } from '../../constants'

export default function Profile() {
  const { user, profile, refreshProfile } = useAuth()
  const toast = useToast()

  const [info, setInfo] = useState({ full_name: '', phone: '' })
  const [infoErrors, setInfoErrors] = useState({})
  const [savingInfo, setSavingInfo] = useState(false)

  const [avatarUrl, setAvatarUrl] = useState('')
  const [avatarError, setAvatarError] = useState(null)
  const [savingAvatar, setSavingAvatar] = useState(false)

  // Keep local forms in sync when the profile loads / refreshes
  useEffect(() => {
    if (!profile) return
    setInfo({ full_name: profile.full_name || '', phone: profile.phone || '' })
    setAvatarUrl(profile.avatar_url || '')
  }, [profile])

  const saveInfo = async (e) => {
    e.preventDefault()
    const errors = validateForm(info, {
      full_name: (v) => isRequired(v, 'Full name'),
      phone: (v) => (v && v.trim() ? isPhone(v) : null),
    })
    setInfoErrors(errors)
    if (Object.keys(errors).length > 0) return

    setSavingInfo(true)
    const res = await authService.updateProfile(user.id, {
      full_name: info.full_name.trim(),
      phone: info.phone.trim(),
    })
    setSavingInfo(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success('Profile updated', 'Your personal info has been saved.')
    await refreshProfile()
  }

  const saveAvatar = async (e) => {
    e.preventDefault()
    const err = isUrl(avatarUrl, 'Avatar URL')
    setAvatarError(err)
    if (err) return

    setSavingAvatar(true)
    const res = await authService.updateProfile(user.id, { avatar_url: avatarUrl.trim() || null })
    setSavingAvatar(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success('Profile photo updated')
    await refreshProfile()
  }

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        title="My Profile"
        description="Manage how you appear on MT Aura and how we reach you."
      />

      <div className="grid gap-6 lg:grid-cols-[340px,1fr]">
        {/* Profile photo card */}
        <Card>
          <CardHeader title="Profile photo" subtitle="Upload a file to the avatars bucket in Supabase Storage" />
          <div className="space-y-5 p-5">
            <div className="flex flex-col items-center gap-3">
              {avatarUrl ? (
                <img
                  src={avatarUrl}
                  alt="Avatar preview"
                  onError={(e) => (e.currentTarget.style.visibility = 'hidden')}
                  className="h-24 w-24 rounded-full object-cover ring-4 ring-customer-softer"
                />
              ) : (
                <span className="flex h-24 w-24 items-center justify-center rounded-full bg-gradient-to-br from-customer-dark to-customer-darker text-2xl font-bold text-white ring-4 ring-customer-softer">
                  {initials(profile?.full_name)}
                </span>
              )}
              <span className="inline-flex items-center gap-1.5 rounded-full bg-customer-softer px-3 py-1 text-xs font-semibold text-customer-dark">
                <Camera className="h-3.5 w-3.5" /> Live preview
              </span>
            </div>
            <ImageUploader
              bucket="avatars"
              folder={user?.id || 'me'}
              value={avatarUrl ? [avatarUrl] : []}
              onChange={(urls) => setAvatarUrl(urls[0] || '')}
              max={1}
              hint="JPG / PNG up to 5 MB."
            />
            {avatarUrl && (
              <Button
                variant="outline"
                fullWidth
                loading={savingAvatar}
                onClick={async () => {
                  setSavingAvatar(true)
                  const res = await authService.updateProfile(user.id, { avatar_url: avatarUrl })
                  setSavingAvatar(false)
                  if (res.error) {
                    toast.error(res.error)
                    return
                  }
                  toast.success('Profile photo saved')
                  await refreshProfile()
                }}
              >
                <Save className="h-4 w-4" /> Save photo to my profile
              </Button>
            )}
            <Field
              label="…or paste an image URL"
              error={avatarError}
              hint="Direct link to a JPG / PNG image."
            >
              <div className="flex gap-2">
                <Input
                  type="url"
                  placeholder="https://example.com/me.jpg"
                  value={avatarUrl.startsWith('http') && !avatarUrl.includes('supabase') ? avatarUrl : ''}
                  onChange={(e) => setAvatarUrl(e.target.value)}
                />
                <Button
                  variant="outline"
                  type="button"
                  onClick={async () => {
                    const err = isUrl(avatarUrl, 'Avatar URL')
                    setAvatarError(err)
                    if (err) return
                    setSavingAvatar(true)
                    const res = await authService.updateProfile(user.id, { avatar_url: avatarUrl.trim() || null })
                    setSavingAvatar(false)
                    if (res.error) {
                      toast.error(res.error)
                      return
                    }
                    toast.success('Profile photo updated')
                    await refreshProfile()
                  }}
                >
                  Save
                </Button>
              </div>
            </Field>
          </div>
        </Card>

        {/* Personal info card */}
        <Card>
          <CardHeader title="Personal information" subtitle="Your name and contact details" />
          <form onSubmit={saveInfo} className="space-y-5 p-5">
            <div className="grid gap-5 sm:grid-cols-2">
              <Field label="Full name" required error={infoErrors.full_name}>
                <Input
                  leftIcon={UserIcon}
                  value={info.full_name}
                  onChange={(e) => setInfo((f) => ({ ...f, full_name: e.target.value }))}
                  placeholder="Jane Cooper"
                />
              </Field>
              <Field label="Phone" error={infoErrors.phone}>
                <Input
                  leftIcon={Phone}
                  type="tel"
                  value={info.phone}
                  onChange={(e) => setInfo((f) => ({ ...f, phone: e.target.value }))}
                  placeholder="+1 (555) 000-0000"
                />
              </Field>
            </div>

            <Field
              label="Email address"
              hint="Email is tied to your sign-in — contact support to change it."
            >
              <Input value={profile?.email || ''} disabled readOnly />
            </Field>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-customer-softer/70 px-4 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-customer-dark" />
                <span className="text-sm font-semibold text-ink-700">Role</span>
                <Badge color="teal" dot>
                  {ROLE_LABELS[profile?.role] || 'Customer'}
                </Badge>
              </div>
              <span className="text-xs text-ink-400">
                Member since {formatDate(profile?.created_at)}
              </span>
            </div>

            <div className="flex justify-end">
              <Button type="submit" loading={savingInfo}>
                <Save className="h-4 w-4" /> Save changes
              </Button>
            </div>
          </form>
        </Card>
      </div>
    </div>
  )
}
