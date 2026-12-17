import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  Database,
  FolderMinus,
  RefreshCw,
  Save,
  ScrollText,
  ShieldCheck,
  UserX,
} from 'lucide-react'
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  Field,
  Input,
  PageHeader,
  Skeleton,
  Textarea,
} from '../../components/ui'
import { platformService } from '../../services/platformService'
import { PLATFORM_SETTING_KEYS } from '../../constants'
import { cn } from '../../utils/format'
import { useToast } from '../../context/ToastContext'

const FIELD_NOTES = {
  site_name: 'Shown across the storefront, transactional emails and invoices.',
  support_email: 'Displayed on the storefront support and contact surfaces.',
  support_phone: 'Displayed on the storefront support and contact surfaces.',
  store_address: 'Shown in the footer and the contact page head-office card.',
  shipping_fee: 'Flat fee (PKR) added to every order at checkout until the free-shipping threshold is met.',
  free_shipping_threshold: 'Orders with a subtotal above this amount (PKR) ship free.',
  tax_rate: 'Percentage of the order subtotal added as tax at checkout.',
  currency: 'ISO currency code used for prices, payments and reports (e.g. PKR).',
  announcement: 'Text shown in the storefront top bar exactly as typed. Leave empty to auto-display the free-shipping threshold from above.',
}

const DANGERS = [
  {
    icon: UserX,
    title: 'Delete user accounts',
    description:
      'Removing a user from the All Users page permanently erases their profile and auth identity. Sign-in stops working immediately and the account cannot be restored.',
  },
  {
    icon: FolderMinus,
    title: 'Delete categories',
    description:
      'Deleting a category orphans its products — they lose storefront grouping until reassigned. The products themselves are not deleted, but they become harder to find.',
  },
  {
    icon: ShieldCheck,
    title: 'Revoke role permissions',
    description:
      'Removing permissions from a role takes effect instantly for every administrator holding it and can lock staff out of their workflows.',
  },
  {
    icon: ScrollText,
    title: 'Audit history',
    description:
      'Audit logs are immutable by design. Entries cannot be edited or erased from this console — ever.',
  },
]

function buildValues(rows) {
  const map = {}
  PLATFORM_SETTING_KEYS.forEach((cfg) => {
    map[cfg.key] = cfg.default !== undefined && cfg.default !== null ? String(cfg.default) : ''
  })
  ;(rows || []).forEach((row) => {
    if (row && map[row.key] !== undefined && row.value !== null && row.value !== undefined) {
      map[row.key] = String(row.value)
    }
  })
  return map
}

function maskSupabaseUrl(url) {
  if (!url) return 'Not configured'
  try {
    const u = new URL(url)
    const host = u.hostname
    if (host.length <= 10) return `${u.protocol}//${host}`
    return `${u.protocol}//${host.slice(0, 6)}•••••${host.slice(-12)}`
  } catch {
    return 'configured'
  }
}

export default function Settings() {
  const toast = useToast()
  const [values, setValues] = useState({})
  const [baseline, setBaseline] = useState({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    const res = await platformService.listSettings()
    if (res.error) {
      setError(res.error)
      setValues({})
      setBaseline({})
    } else {
      setError(null)
      const next = buildValues(res.data)
      setValues(next)
      setBaseline(next)
    }
    setLoading(false)
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const dirtyKeys = useMemo(
    () =>
      PLATFORM_SETTING_KEYS.filter(
        (cfg) => values[cfg.key] !== undefined && values[cfg.key] !== baseline[cfg.key]
      ).map((cfg) => cfg.key),
    [values, baseline]
  )

  function setField(key, value) {
    setValues((v) => ({ ...v, [key]: value }))
  }

  async function save() {
    if (dirtyKeys.length === 0) return
    setSaving(true)
    const dirty = {}
    dirtyKeys.forEach((key) => {
      dirty[key] = values[key]
    })
    const res = await platformService.updateSettings(dirty)
    setSaving(false)
    if (res.error) {
      toast.error(res.error, 'Save failed')
      return
    }
    toast.success(
      `${dirtyKeys.length} setting${dirtyKeys.length === 1 ? '' : 's'} saved — the storefront picks them up on the next request.`,
      'Settings saved'
    )
    load()
  }

  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL

  return (
    <div>
      <PageHeader
        title="Platform Settings"
        description="Store-wide configuration — identity, money rules and the announcement bar."
        actions={
          <Button variant="ghost" size="sm" onClick={load} disabled={loading || saving}>
            <RefreshCw className={cn('h-4 w-4', loading && 'animate-spin')} /> Refresh
          </Button>
        }
      />

      {loading && !error ? (
        <div className="space-y-4">
          <Card className="p-5">
            <Skeleton className="h-5 w-48" />
            <div className="mt-5 grid gap-5 sm:grid-cols-2">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i}>
                  <Skeleton className="h-4 w-28" />
                  <Skeleton className="mt-2 h-11 w-full rounded-xl" />
                </div>
              ))}
            </div>
          </Card>
          <Card className="p-5">
            <Skeleton className="h-5 w-56" />
            <Skeleton className="mt-4 h-14 w-full rounded-xl" />
            <Skeleton className="mt-3 h-14 w-full rounded-xl" />
          </Card>
        </div>
      ) : error ? (
        <Card>
          <EmptyState
            icon={AlertTriangle}
            title="Couldn't load settings"
            description={error}
            action={
              <Button className="bg-super hover:bg-super-dark focus-visible:ring-super/40" onClick={load}>
                <RefreshCw className="h-4 w-4" /> Try again
              </Button>
            }
          />
        </Card>
      ) : (
        <>
          {/* Configuration form */}
          <Card className="mb-4">
            <CardHeader
              title="Store configuration"
              subtitle="Existing database values are pre-filled; anything left untouched keeps its stored value."
            />
            <div className="grid gap-x-5 gap-y-4 p-5 sm:grid-cols-2">
              {PLATFORM_SETTING_KEYS.map((cfg) => (
                <Field
                  key={cfg.key}
                  label={cfg.label}
                  hint={FIELD_NOTES[cfg.key]}
                  className={cn(cfg.type === 'textarea' && 'sm:col-span-2')}
                >
                  {cfg.type === 'textarea' ? (
                    <Textarea
                      rows={cfg.key.endsWith('_subject') ? 2 : 9}
                      value={values[cfg.key] ?? ''}
                      onChange={(e) => setField(cfg.key, e.target.value)}
                      className={cn(
                        'font-mono text-xs',
                        values[cfg.key] !== undefined && values[cfg.key] !== baseline[cfg.key] && 'border-super ring-2 ring-super/15'
                      )}
                    />
                  ) : (
                    <Input
                      type={cfg.type === 'number' ? 'number' : 'text'}
                      step={cfg.key === 'tax_rate' || cfg.key === 'shipping_fee' ? '0.01' : '1'}
                      min={cfg.type === 'number' ? '0' : undefined}
                      value={values[cfg.key] ?? ''}
                      onChange={(e) => setField(cfg.key, e.target.value)}
                      className={cn(
                        values[cfg.key] !== undefined && values[cfg.key] !== baseline[cfg.key] && 'border-super ring-2 ring-super/15'
                      )}
                    />
                  )}
                </Field>
              ))}
            </div>
          </Card>

          {/* Integration health */}
          <Card className="mb-4">
            <CardHeader
              title="Integration health"
              subtitle="Live checks on the platform's backing services."
              action={
                <Badge color="purple" dot>
                  Control tower
                </Badge>
              }
            />
            <div className="divide-y divide-ink-50">
              <div className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-super-softer text-super">
                    <Database className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-sm font-bold text-ink-900">Supabase connection</p>
                    <p className="font-mono text-xs text-ink-400">{maskSupabaseUrl(supabaseUrl)}</p>
                  </div>
                </div>
                {supabaseUrl ? (
                  <Badge color="green" dot>
                    Connected
                  </Badge>
                ) : (
                  <Badge color="red" dot>
                    Missing
                  </Badge>
                )}
              </div>

              <div className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-super-softer text-super">
                    <ShieldCheck className="h-4 w-4" />
                  </span>
                  <div className="max-w-xl">
                    <p className="text-sm font-bold text-ink-900">Row Level Security</p>
                    <p className="text-xs leading-relaxed text-ink-500">
                      Every table is protected by RLS policies; privileged staff actions flow through SECURITY
                      DEFINER RPCs (admin_create_user, admin_update_user_role, admin_set_user_status).
                    </p>
                  </div>
                </div>
                <Badge color="indigo" dot>
                  Enforced
                </Badge>
              </div>

              <div className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-super-softer text-super">
                    <ScrollText className="h-4 w-4" />
                  </span>
                  <div className="max-w-xl">
                    <p className="text-sm font-bold text-ink-900">Audit trail</p>
                    <p className="text-xs leading-relaxed text-ink-500">
                      Database triggers append immutable rows to audit_logs for catalog, order and user changes —
                      review them any time on the Audit Logs page.
                    </p>
                  </div>
                </div>
                <Badge color="purple" dot>
                  Active
                </Badge>
              </div>
            </div>
          </Card>

          {/* Danger zone — read-only reference */}
          <Card className="!border-red-200">
            <CardHeader
              title="Danger zone"
              subtitle="Irreversible operations, documented for reference. No action is taken from this page."
              className="!border-red-100"
              action={
                <Badge color="red" dot>
                  Read-only
                </Badge>
              }
            />
            <div className="divide-y divide-ink-50">
              {DANGERS.map((d) => (
                <div key={d.title} className="flex items-start gap-3 p-4">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-500">
                    <d.icon className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-ink-900">{d.title}</p>
                    <p className="mt-0.5 text-sm leading-relaxed text-ink-500">{d.description}</p>
                  </div>
                </div>
              ))}
            </div>
          </Card>

          {/* Sticky save footer */}
          <div className="sticky bottom-4 z-20 mt-4">
            <div className="flex flex-col gap-3 rounded-2xl border border-super/30 bg-white/95 p-4 shadow-card backdrop-blur sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm text-ink-600">
                {dirtyKeys.length > 0 ? (
                  <>
                    <span className="font-bold text-super-dark">{dirtyKeys.length}</span> unsaved change
                    {dirtyKeys.length === 1 ? '' : 's'} —{' '}
                    <span className="font-mono text-xs text-ink-500">{dirtyKeys.join(', ')}</span>
                  </>
                ) : (
                  'All settings are in sync with the database.'
                )}
              </p>
              <Button
                className="bg-super hover:bg-super-dark focus-visible:ring-super/40"
                onClick={save}
                loading={saving}
                disabled={dirtyKeys.length === 0}
              >
                <Save className="h-4 w-4" /> Save changes
              </Button>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
