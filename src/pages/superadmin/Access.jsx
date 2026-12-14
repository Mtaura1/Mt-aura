import { useCallback, useEffect, useMemo, useState } from 'react'
import { Info, KeyRound, Lock, RefreshCw, Save, ShieldCheck, UserCog } from 'lucide-react'
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  PageHeader,
  Skeleton,
  Toggle,
} from '../../components/ui'
import { supabase, getErrorMessage } from '../../lib/supabase'
import { platformService } from '../../services/platformService'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { PERMISSIONS, ROLE_DEFAULT_PERMISSIONS } from '../../constants'
import { cn, initials } from '../../utils/format'

/**
 * Super Admin → Page Access.
 * Grants specific dashboard pages/permissions to SPECIFIC admins
 * (stored in admin_permissions). The role matrix on the Permissions page
 * still applies — this page adds per-admin extras. Nobody but a Super Admin
 * can edit these grants (DB trigger + RLS enforce it).
 */
export default function Access() {
  const toast = useToast()
  const { profile } = useAuth()

  const [admins, setAdmins] = useState([])
  const [adminsLoading, setAdminsLoading] = useState(true)
  const [selectedId, setSelectedId] = useState(null)

  const [permCatalog, setPermCatalog] = useState([])
  const [granted, setGranted] = useState(new Set())
  const [saved, setSaved] = useState(new Set())
  const [grantsLoading, setGrantsLoading] = useState(false)
  const [saving, setSaving] = useState(false)

  // Permission catalogue: database first, bundled constant as fallback
  const loadCatalog = useCallback(async () => {
    const res = await platformService.listPermissions()
    const list = res.data && res.data.length > 0 ? res.data : PERMISSIONS.map((p, i) => ({ id: `catalog-${i}`, ...p }))
    setPermCatalog(list)
  }, [])

  const loadAdmins = useCallback(async () => {
    setAdminsLoading(true)
    const { data, error } = await supabase
      .from('profiles')
      .select('id, email, full_name, avatar_url, status, created_at')
      .eq('role', 'admin')
      .order('full_name')
    if (error) {
      toast.error(getErrorMessage(error))
      setAdmins([])
    } else {
      setAdmins(data || [])
      if (!selectedId && data?.length > 0) setSelectedId(data[0].id)
    }
    setAdminsLoading(false)
  }, [toast, selectedId])

  useEffect(() => {
    loadCatalog()
    loadAdmins()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const loadGrants = useCallback(async (adminId) => {
    if (!adminId) {
      setGranted(new Set())
      setSaved(new Set())
      return
    }
    setGrantsLoading(true)
    const { data, error } = await supabase
      .from('admin_permissions')
      .select('permission')
      .eq('admin_id', adminId)
    if (error) {
      toast.error(getErrorMessage(error))
      setGranted(new Set())
      setSaved(new Set())
    } else {
      const keys = new Set((data || []).map((r) => r.permission).filter(Boolean))
      setGranted(keys)
      setSaved(new Set(keys))
    }
    setGrantsLoading(false)
  }, [toast])

  useEffect(() => {
    loadGrants(selectedId)
  }, [selectedId, loadGrants])

  const grouped = useMemo(() => {
    const map = {}
    permCatalog.forEach((p) => {
      map[p.category] = map[p.category] || []
      map[p.category].push(p)
    })
    return map
  }, [permCatalog])

  const toggle = (key) => {
    setGranted((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  const dirty = useMemo(() => {
    if (granted.size !== saved.size) return true
    for (const k of granted) if (!saved.has(k)) return true
    return false
  }, [granted, saved])

  const save = async () => {
    if (!selectedId) return
    setSaving(true)
    const toAdd = [...granted].filter((k) => !saved.has(k))
    const toRemove = [...saved].filter((k) => !granted.has(k))
    try {
      if (toRemove.length > 0) {
        const { error } = await supabase
          .from('admin_permissions')
          .delete()
          .eq('admin_id', selectedId)
          .in('permission', toRemove)
        if (error) throw error
      }
      if (toAdd.length > 0) {
        const { error } = await supabase
          .from('admin_permissions')
          .insert(toAdd.map((permission) => ({ admin_id: selectedId, permission })))
        if (error) throw error
      }
      await platformService.writeAuditLog({
        actorId: profile?.id,
        action: 'page_access_updated',
        entityType: 'admin_permissions',
        entityId: selectedId,
        details: { added: toAdd, removed: toRemove },
      })
      toast.success('Page access saved — the admin gets the new pages on their next sign-in or page refresh.')
      setSaved(new Set(granted))
    } catch (error) {
      toast.error(getErrorMessage(error))
    } finally {
      setSaving(false)
    }
  }

  const selected = admins.find((a) => a.id === selectedId)

  return (
    <div>
      <PageHeader
        title="Page Access"
        description="Grant specific dashboard pages to specific administrators — each admin only sees what you allow."
        actions={
          <>
            <Button variant="ghost" size="sm" onClick={() => { loadAdmins(); loadGrants(selectedId) }}>
              <RefreshCw className="h-4 w-4" /> Refresh
            </Button>
            <Button onClick={save} loading={saving} disabled={!dirty || !selectedId}>
              <Save className="h-4 w-4" /> Save changes
            </Button>
          </>
        }
      />

      {/* Protected banner */}
      <div className="mb-5 flex items-start gap-3 rounded-2xl border border-super/30 bg-super-softer/60 p-4">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-super/10 text-super">
          <Lock className="h-[18px] w-4" />
        </span>
        <div>
          <p className="flex items-center gap-1.5 text-sm font-bold text-ink-800">
            Protected — Super Admin only
            <Badge color="purple" dot>Locked</Badge>
          </p>
          <p className="mt-1 text-xs leading-relaxed text-ink-500">
            Page grants live in the <span className="font-mono text-[11px]">admin_permissions</span> table. A database trigger
            blocks every write from other roles, and admins receive these pages in their sidebar on their next sign-in
            or after refreshing the dashboard.
          </p>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[300px,1fr]">
        {/* Admin list */}
        <Card className="overflow-hidden">
          <CardHeader title="Administrators" subtitle={`${admins.length} admin account(s)`} />
          <div className="max-h-[520px] overflow-y-auto border-t border-ink-100">
            {adminsLoading ? (
              <div className="space-y-3 p-4">
                {[0, 1, 2].map((i) => <Skeleton key={i} className="h-12 w-full rounded-xl" />)}
              </div>
            ) : admins.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  icon={UserCog}
                  title="No administrators"
                  description="Promote a user to Admin from the All Users page, then grant their pages here."
                />
              </div>
            ) : (
              <ul className="divide-y divide-ink-100">
                {admins.map((a) => (
                  <li key={a.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(a.id)}
                      className={cn(
                        'flex w-full items-center gap-3 px-4 py-3 text-left transition-colors',
                        selectedId === a.id ? 'bg-super-softer/70 ring-1 ring-inset ring-super/40' : 'hover:bg-ink-50'
                      )}
                    >
                      {a.avatar_url ? (
                        <img src={a.avatar_url} alt="" className="h-9 w-9 rounded-full object-cover" />
                      ) : (
                        <span className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-super to-super-dark text-xs font-bold text-white">
                          {initials(a.full_name)}
                        </span>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-bold text-ink-800">{a.full_name || 'Unnamed'}</p>
                        <p className="truncate text-xs text-ink-400">{a.email}</p>
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>

        {/* Grants matrix */}
        <Card>
          <CardHeader
            title={selected ? `Pages for ${selected.full_name || selected.email}` : 'Select an administrator'}
            subtitle="Toggles add or remove this admin's access to a dashboard page. Role permissions from the Permissions page also apply."
            action={dirty ? <Badge color="yellow" dot>Unsaved changes</Badge> : <Badge color="green" dot>Saved</Badge>}
          />
          {grantsLoading ? (
            <div className="space-y-3 p-5">
              {[0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="h-9 w-full" />)}
            </div>
          ) : !selected ? (
            <div className="p-6">
              <EmptyState icon={KeyRound} title="No admin selected" description="Pick an administrator on the left to manage their page access." />
            </div>
          ) : (
            <div className="space-y-6 p-5">
              <p className="flex items-start gap-2 rounded-xl bg-ink-50 p-3 text-xs leading-relaxed text-ink-500">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-400" />
                Default admin permissions (the role defaults) apply even when no extra grants are listed here.
                Everything you toggle below is granted specifically to <span className="font-semibold text-ink-700">{selected.email}</span>.
              </p>

              {Object.entries(grouped).map(([category, perms]) => (
                <div key={category}>
                  <p className="mb-3 text-xs font-bold uppercase tracking-wide text-super">{category}</p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {perms.map((p) => {
                      const isDefault = ROLE_DEFAULT_PERMISSIONS.admin.includes(p.key)
                      return (
                        <div
                          key={p.key}
                          className="flex items-center justify-between gap-3 rounded-xl border border-ink-100 px-4 py-3"
                        >
                          <div className="min-w-0">
                            <p className="flex items-center gap-1.5 text-sm font-semibold text-ink-700">
                              {p.label}
                              {isDefault && <Badge color="gray" className="!text-[10px]">role default</Badge>}
                            </p>
                            <p className="mt-0.5 truncate font-mono text-[10px] text-ink-400">{p.key}</p>
                          </div>
                          <Toggle
                            checked={granted.has(p.key)}
                            onChange={() => toggle(p.key)}
                            aria-label={`${p.label} for ${selected.email}`}
                          />
                        </div>
                      )
                    })}
                  </div>
                </div>
              ))}

              <p className="flex items-center gap-1.5 text-[11px] text-ink-400">
                <ShieldCheck className="h-3.5 w-3.5" /> Changes are written to admin_permissions and audited automatically.
              </p>
            </div>
          )}
        </Card>
      </div>
    </div>
  )
}
