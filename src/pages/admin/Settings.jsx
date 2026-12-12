import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Bell, SlidersHorizontal, Info, Store, ShieldCheck, CalendarDays } from 'lucide-react'
import {
  Card,
  CardHeader,
  PageHeader,
  Toggle,
  Select,
  Field,
  Badge,
} from '../../components/ui'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { formatDate } from '../../utils/format'
import { ROLE_LABELS } from '../../constants'

const PREFS_KEY = 'mt-admin-prefs'
const LANDING_KEY = 'mt-admin-landing'
const COMPACT_KEY = 'mt-admin-compact'

const DEFAULT_PREFS = {
  new_order_alerts: true,
  low_stock_alerts: true,
  return_requests: true,
  ticket_replies: true,
}

const NOTIFICATION_ROWS = [
  { key: 'new_order_alerts', label: 'New order alerts', description: 'Get alerted when a customer places an order.' },
  { key: 'low_stock_alerts', label: 'Low stock alerts', description: 'Remind you when items hit their threshold.' },
  { key: 'return_requests', label: 'Return requests', description: 'Notify me when customers open a return.' },
  { key: 'ticket_replies', label: 'Ticket replies', description: 'Tell me when a customer answers a support ticket.' },
]

const LANDING_OPTIONS = [
  { value: 'dashboard', label: 'Dashboard' },
  { value: 'orders', label: 'Orders' },
  { value: 'products', label: 'My Products' },
]

function readPrefs() {
  try {
    return { ...DEFAULT_PREFS, ...JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') }
  } catch {
    return { ...DEFAULT_PREFS }
  }
}

/** Admin preferences — local notification toggles, workspace defaults and account info. */
export default function Settings() {
  const { profile } = useAuth()
  const toast = useToast()

  const [prefs, setPrefs] = useState(readPrefs)
  const [landing, setLanding] = useState(() => localStorage.getItem(LANDING_KEY) || 'dashboard')
  const [compact, setCompact] = useState(() => localStorage.getItem(COMPACT_KEY) === '1')

  const togglePref = (key) => {
    const next = { ...prefs, [key]: !prefs[key] }
    setPrefs(next)
    localStorage.setItem(PREFS_KEY, JSON.stringify(next))
    toast.success('Notification preferences saved.')
  }

  const changeLanding = (value) => {
    setLanding(value)
    localStorage.setItem(LANDING_KEY, value)
    toast.success(`Default landing page set to "${LANDING_OPTIONS.find((o) => o.value === value)?.label}".`)
  }

  const toggleCompact = (value) => {
    setCompact(value)
    localStorage.setItem(COMPACT_KEY, value ? '1' : '0')
    toast.success(value ? 'Compact mode enabled.' : 'Compact mode disabled.')
  }

  const roleLabel = ROLE_LABELS[profile?.role] || profile?.role || '—'

  return (
    <>
      <PageHeader title="Preferences" description="Tune how the admin console works for you." />

      <div className="grid gap-5 lg:grid-cols-2">
        {/* ── Notifications ─────────────────────────────── */}
        <Card>
          <CardHeader
            title="Notifications"
            subtitle="Choose what MT Aura pings you about"
            action={<Bell className="h-5 w-5 text-admin" />}
          />
          <div className="divide-y divide-ink-50">
            {NOTIFICATION_ROWS.map((row) => (
              <div key={row.key} className="px-5 py-4">
                <Toggle
                  checked={!!prefs[row.key]}
                  onChange={() => togglePref(row.key)}
                  label={row.label}
                  description={row.description}
                />
              </div>
            ))}
          </div>
          <p className="border-t border-ink-100 px-5 py-3 text-xs text-ink-400">
            Saved locally to this browser. Platform-wide notification policy is controlled by the Super Admin.
          </p>
        </Card>

        {/* ── Workspace ─────────────────────────────────── */}
        <Card>
          <CardHeader
            title="Workspace"
            subtitle="Default views and layout density"
            action={<SlidersHorizontal className="h-5 w-5 text-admin" />}
          />
          <div className="space-y-5 p-5">
            <Field label="Default landing page" hint="Where the console opens after you sign in.">
              <Select value={landing} onChange={(e) => changeLanding(e.target.value)} options={LANDING_OPTIONS} />
            </Field>
            <div className="rounded-xl border border-ink-100 p-4">
              <Toggle
                checked={compact}
                onChange={toggleCompact}
                label="Compact mode"
                description="Tighter spacing across tables and cards (cosmetic, saved per browser)."
              />
            </div>
          </div>
        </Card>

        {/* ── Admin info ────────────────────────────────── */}
        <Card>
          <CardHeader title="Admin info" subtitle="Read-only account record" action={<ShieldCheck className="h-5 w-5 text-admin" />} />
          <dl className="divide-y divide-ink-50">
            <div className="flex items-center justify-between gap-4 px-5 py-3.5">
              <dt className="text-sm text-ink-500">Email</dt>
              <dd className="truncate text-sm font-semibold text-ink-800">{profile?.email || '—'}</dd>
            </div>
            <div className="flex items-center justify-between gap-4 px-5 py-3.5">
              <dt className="text-sm text-ink-500">Role</dt>
              <dd>
                <Badge color="indigo" dot>
                  {roleLabel}
                </Badge>
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4 px-5 py-3.5">
              <dt className="flex items-center gap-1.5 text-sm text-ink-500">
                <CalendarDays className="h-3.5 w-3.5" /> Joined
              </dt>
              <dd className="text-sm font-semibold text-ink-800">{formatDate(profile?.created_at)}</dd>
            </div>
            <div className="flex items-center justify-between gap-4 px-5 py-3.5">
              <dt className="text-sm text-ink-500">Status</dt>
              <dd>
                <Badge color={profile?.status === 'banned' ? 'red' : 'green'} dot>
                  {profile?.status === 'banned' ? 'Suspended' : 'Active'}
                </Badge>
              </dd>
            </div>
          </dl>
        </Card>

        {/* ── About ─────────────────────────────────────── */}
        <Card>
          <CardHeader title="About" subtitle="Platform information" action={<Info className="h-5 w-5 text-admin" />} />
          <div className="p-5">
            <div className="rounded-xl bg-gradient-to-r from-admin-dark to-admin p-5 text-white">
              <p className="font-display text-lg font-extrabold">MT Aura Admin Console</p>
              <p className="mt-0.5 text-sm text-white/80">Version 1.0 · Shop Smarter, Ship Faster</p>
              <Link
                to="/"
                className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-white/15 px-3.5 py-2 text-sm font-bold backdrop-blur transition-colors hover:bg-white/25"
              >
                <Store className="h-4 w-4" /> Visit storefront
              </Link>
            </div>
            <p className="mt-4 text-xs leading-relaxed text-ink-400">
              The admin console gives you scoped operations for products, inventory, orders, returns, customers, support
              and reporting. Platform configuration, roles and refunds live in the Super Admin console.
            </p>
          </div>
        </Card>
      </div>
    </>
  )
}
