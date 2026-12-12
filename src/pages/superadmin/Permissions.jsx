import { Fragment, useCallback, useEffect, useMemo, useState } from 'react'
import { Info, Lock, RefreshCw, RotateCcw, Save } from 'lucide-react'
import { Badge, Button, Card, Checkbox, EmptyState, PageHeader, Skeleton } from '../../components/ui'
import { platformService } from '../../services/platformService'
import { useToast } from '../../context/ToastContext'
import { PERMISSIONS } from '../../constants'
import { formatNumber } from '../../utils/format'

/** Super Admin — the roles × permissions matrix. */
export default function Permissions() {
  const toast = useToast()

  const [roles, setRoles] = useState([])
  const [perms, setPerms] = useState([])
  const [matrix, setMatrix] = useState({}) // roleId -> Set(granted keys)
  const [original, setOriginal] = useState({}) // last-saved state for dirty detection
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')
  const [saving, setSaving] = useState(false)

  const isSuperRole = (r) => r.name === 'super_admin'

  const load = useCallback(async () => {
    setLoading(true)
    setFailed(false)
    setErrorMsg('')
    const [rolesRes, permsRes] = await Promise.all([platformService.listRoles(), platformService.listPermissions()])
    if (rolesRes.error || permsRes.error) {
      const msg = rolesRes.error || permsRes.error
      setErrorMsg(msg)
      toast.error(msg)
      setFailed(true)
      setLoading(false)
      return
    }
    // Fall back to the bundled permission catalogue if the table is empty
    let permList = permsRes.data || []
    if (permList.length === 0) permList = PERMISSIONS.map((p, i) => ({ id: `catalog-${i}`, ...p }))
    const roleList = (rolesRes.data || [])
      .slice()
      .sort((a, b) => (a.name === 'super_admin' ? -1 : b.name === 'super_admin' ? 1 : 0))

    const keyResults = await Promise.all(roleList.map((r) => platformService.listRolePermissionKeys(r.id)))
    const m = {}
    const o = {}
    roleList.forEach((r, i) => {
      const keys = new Set(keyResults[i]?.data || [])
      m[r.id] = keys
      o[r.id] = new Set(keys)
    })
    setRoles(roleList)
    setPerms(permList)
    setMatrix(m)
    setOriginal(o)
    setLoading(false)
  }, [toast])

  useEffect(() => {
    load()
  }, [load])

  // Group permissions by category, preserving the ordered list
  const groups = useMemo(() => {
    const map = new Map()
    perms.forEach((p) => {
      const cat = p.category || 'Other'
      if (!map.has(cat)) map.set(cat, [])
      map.get(cat).push(p)
    })
    return Array.from(map.entries()).map(([category, items]) => ({ category, items }))
  }, [perms])

  const diffFor = (roleId) => {
    const now = matrix[roleId]
    const saved = original[roleId]
    if (!now || !saved) return 0
    let n = 0
    now.forEach((k) => {
      if (!saved.has(k)) n += 1
    })
    saved.forEach((k) => {
      if (!now.has(k)) n += 1
    })
    return n
  }

  const dirtyRoleIds = roles.filter((r) => !isSuperRole(r) && diffFor(r.id) > 0).map((r) => r.id)
  const anyDirty = dirtyRoleIds.length > 0

  const toggle = (roleId, key) => {
    setMatrix((prev) => {
      const next = new Set(prev[roleId])
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return { ...prev, [roleId]: next }
    })
  }

  const resetChanges = () => {
    setMatrix(Object.fromEntries(Object.entries(original).map(([id, keys]) => [id, new Set(keys)])))
  }

  const saveAll = async () => {
    if (!anyDirty) return
    setSaving(true)
    let failures = 0
    for (const roleId of dirtyRoleIds) {
      const role = roles.find((r) => r.id === roleId)
      const res = await platformService.setRolePermissions(roleId, Array.from(matrix[roleId]))
      if (res.error) {
        failures += 1
        toast.error(`${role?.label || 'Role'}: ${res.error}`)
      }
    }
    setSaving(false)
    if (failures === 0) {
      toast.success(`Permissions saved for ${dirtyRoleIds.length} role${dirtyRoleIds.length === 1 ? '' : 's'}.`)
      setOriginal(Object.fromEntries(Object.entries(matrix).map(([id, keys]) => [id, new Set(keys)])))
    }
  }

  return (
    <>
      <PageHeader
        title="Permissions"
        description="Fine-grained capability matrix — what each role may do across the platform"
        actions={
          <>
            <Button variant="ghost" onClick={resetChanges} disabled={!anyDirty || saving}>
              <RotateCcw className="h-4 w-4" /> Discard
            </Button>
            <Button onClick={saveAll} loading={saving} disabled={!anyDirty}>
              <Save className="h-4 w-4" /> Save changes{anyDirty ? ` (${dirtyRoleIds.length})` : ''}
            </Button>
          </>
        }
      />

      {/* Alignment notice */}
      <Card className="mb-5 flex items-start gap-3 border-super/20 bg-super-softer/60 p-4">
        <Info className="mt-0.5 h-5 w-5 shrink-0 text-super" />
        <p className="text-sm text-ink-600">
          <span className="font-bold text-ink-800">Keep frontend and database in sync.</span> The frontend hides
          unauthorized UI via these keys; Supabase RLS enforces data access — keep both aligned.
        </p>
      </Card>

      {loading ? (
        <Card className="p-5">
          <Skeleton className="h-6 w-64" />
          <div className="mt-5 space-y-3">
            {Array.from({ length: 10 }).map((_, i) => (
              <Skeleton key={i} className="h-6 w-full" />
            ))}
          </div>
        </Card>
      ) : failed ? (
        <Card>
          <EmptyState
            title="Couldn't load the permission matrix"
            description={errorMsg || 'The roles and permissions tables may not be set up yet.'}
            action={
              <Button onClick={load}>
                <RefreshCw className="h-4 w-4" /> Try again
              </Button>
            }
          />
        </Card>
      ) : (
        <>
          {/* Legend */}
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge color="purple" dot>
                {formatNumber(perms.length)} permissions
              </Badge>
              <Badge color="indigo" dot>
                {roles.length} roles
              </Badge>
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-ink-500">
              <span className="flex items-center gap-1.5">
                <span className="h-3.5 w-3.5 rounded border border-ink-300 bg-primary-600" /> Granted
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-3.5 w-3.5 rounded border border-ink-300 bg-white" /> Not granted
              </span>
              <span className="flex items-center gap-1.5">
                <Lock className="h-3.5 w-3.5 text-super" /> Super admin always has full access
              </span>
            </div>
          </div>

          {/* Matrix */}
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-ink-100 bg-ink-50/70">
                    <th className="sticky left-0 z-10 min-w-[240px] bg-ink-50 px-4 py-3 text-xs font-bold uppercase tracking-wide text-ink-500 shadow-[inset_-1px_0_0_0_#F1F5F9]">
                      Permission
                    </th>
                    {roles.map((r) => {
                      const dirty = diffFor(r.id)
                      return (
                        <th key={r.id} className="px-4 py-3 text-center">
                          <div className="flex flex-col items-center gap-1">
                            <span className="whitespace-nowrap text-sm font-bold normal-case text-ink-800">{r.label || r.name}</span>
                            <code className="rounded bg-ink-100 px-1.5 py-0.5 text-[10px] font-semibold text-ink-500">{r.name}</code>
                            {isSuperRole(r) ? (
                              <Badge color="purple" className="text-[10px]">
                                <Lock className="h-3 w-3" /> Full access
                              </Badge>
                            ) : dirty > 0 ? (
                              <Badge color="yellow" className="text-[10px]">
                                {dirty} unsaved
                              </Badge>
                            ) : (
                              <span className="text-[10px] text-ink-400">{formatNumber(matrix[r.id]?.size || 0)} granted</span>
                            )}
                          </div>
                        </th>
                      )
                    })}
                  </tr>
                </thead>
                <tbody>
                  {groups.map((group) => (
                    <Fragment key={group.category}>
                      <tr>
                        <td
                          colSpan={roles.length + 1}
                          className="sticky left-0 z-10 bg-super-softer px-4 py-2 text-[11px] font-bold uppercase tracking-[0.12em] text-super-dark"
                        >
                          {group.category}
                        </td>
                      </tr>
                      {group.items.map((p) => (
                        <tr key={p.key} className="border-b border-ink-50 last:border-0">
                          <td className="sticky left-0 z-10 bg-white px-4 py-2.5 shadow-[inset_-1px_0_0_0_#F1F5F9]">
                            <p className="whitespace-nowrap font-semibold text-ink-800">{p.label}</p>
                            <code className="text-[11px] text-ink-400">{p.key}</code>
                          </td>
                          {roles.map((r) => {
                            const locked = isSuperRole(r)
                            const checked = locked || Boolean(matrix[r.id]?.has(p.key))
                            return (
                              <td key={r.id} className="px-4 py-2.5 text-center">
                                <Checkbox
                                  checked={checked}
                                  disabled={locked || saving}
                                  onChange={() => toggle(r.id, p.key)}
                                  aria-label={`${p.label} for ${r.label || r.name}`}
                                  className="justify-center"
                                />
                              </td>
                            )
                          })}
                        </tr>
                      ))}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}
    </>
  )
}
