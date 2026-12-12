import { useCallback, useEffect, useState } from 'react'
import { ArrowUpCircle, Ban, Package, ShieldAlert, ShieldCheck, Trash2, UserPlus } from 'lucide-react'
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Field,
  Input,
  Modal,
  PageHeader,
  Skeleton,
} from '../../components/ui'
import { platformService } from '../../services/platformService'
import { adminService } from '../../services/adminService'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { formatDate, formatNumber, initials } from '../../utils/format'
import { isEmail, isPassword, isPhone, isRequired, validateForm } from '../../utils/validate'

const EMPTY_CREATE = { full_name: '', email: '', phone: '', password: '' }

/** Super Admin — staff roster with promotion, ban and lifecycle control. */
export default function Admins() {
  const toast = useToast()
  const { profile } = useAuth()

  const [admins, setAdmins] = useState([])
  const [allProducts, setAllProducts] = useState([])
  const [loading, setLoading] = useState(true)

  const [createOpen, setCreateOpen] = useState(false)
  const [createForm, setCreateForm] = useState(EMPTY_CREATE)
  const [createErrors, setCreateErrors] = useState({})
  const [creating, setCreating] = useState(false)

  const [promoteTarget, setPromoteTarget] = useState(null)
  const [promoting, setPromoting] = useState(false)
  const [statusTarget, setStatusTarget] = useState(null)
  const [statusLoading, setStatusLoading] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    const [adminsRes, productsRes] = await Promise.all([
      platformService.listUsers({ role: 'admin', page: 1, perPage: 100 }),
      adminService.listProducts({ page: 1, perPage: 1000 }),
    ])
    setAdmins(adminsRes.items || [])
    setAllProducts(productsRes.items || [])
    if (adminsRes.error) toast.error(adminsRes.error)
    if (productsRes.error) toast.error(productsRes.error)
    setLoading(false)
  }, [toast])

  useEffect(() => {
    load()
  }, [load])

  const managedCount = (adminId) =>
    allProducts.filter((p) => p.assigned_admin === adminId || p.created_by === adminId).length

  const activeCount = admins.filter((a) => a.status !== 'banned').length
  const bannedCount = admins.filter((a) => a.status === 'banned').length

  const submitCreate = async () => {
    const errors = validateForm(createForm, {
      full_name: (v) => isRequired(v, 'Full name'),
      email: (v) => isEmail(v),
      phone: (v) => (v ? isPhone(v) : null),
      password: (v) => isPassword(v, 8),
    })
    setCreateErrors(errors)
    if (Object.keys(errors).length > 0) return
    setCreating(true)
    const res = await platformService.createUserAccount({
      email: createForm.email,
      password: createForm.password,
      fullName: createForm.full_name,
      phone: createForm.phone,
      role: 'admin',
    })
    setCreating(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success(`${createForm.full_name.trim()} is now an administrator.`)
    setCreateOpen(false)
    setCreateForm(EMPTY_CREATE)
    load()
  }

  const confirmPromote = async () => {
    if (!promoteTarget) return
    setPromoting(true)
    const res = await platformService.updateUserRole(promoteTarget.id, 'super_admin')
    setPromoting(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success(`${promoteTarget.full_name || promoteTarget.email} is now a Super Admin.`)
    setPromoteTarget(null)
    load()
  }

  const banning = statusTarget ? statusTarget.status !== 'banned' : true

  const applyStatus = async () => {
    if (!statusTarget) return
    setStatusLoading(true)
    const res = await platformService.setUserStatus(statusTarget.id, banning ? 'banned' : 'active')
    setStatusLoading(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success(
      banning
        ? `${statusTarget.full_name || statusTarget.email} has been banned.`
        : `${statusTarget.full_name || statusTarget.email} has been reinstated.`
    )
    setStatusTarget(null)
    load()
  }

  const confirmDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    const res = await platformService.deleteUser(deleteTarget.id)
    setDeleting(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success(`${deleteTarget.full_name || deleteTarget.email} was permanently deleted.`)
    setDeleteTarget(null)
    load()
  }

  const isSelf = (a) => a.id === profile?.id

  return (
    <>
      <PageHeader
        title="Administrators"
        description="The staff roster — hire, promote and manage catalog administrators"
        actions={
          <Button onClick={() => setCreateOpen(true)}>
            <UserPlus className="h-4 w-4" /> Create administrator
          </Button>
        }
      />

      {/* Info banner */}
      <Card className="mb-5 flex items-start gap-3 border-super/20 bg-super-softer/60 p-4">
        <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-super" />
        <div>
          <p className="text-sm font-bold text-ink-800">What administrators can access</p>
          <p className="mt-1 text-sm text-ink-500">
            Administrators only see the products assigned to them — the catalog, inventory, orders and returns for those
            products. Super Admins have unrestricted control across the entire platform, including people, roles,
            payments and settings.
          </p>
        </div>
      </Card>

      {/* Summary chips */}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Badge color="indigo" dot>
          {formatNumber(admins.length)} administrators
        </Badge>
        <Badge color="green" dot>
          {formatNumber(activeCount)} active
        </Badge>
        <Badge color="red" dot>
          {formatNumber(bannedCount)} banned
        </Badge>
      </div>

      {/* Roster grid */}
      {loading ? (
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Card key={i} className="p-5">
              <div className="flex items-center gap-3">
                <Skeleton className="h-12 w-12 rounded-full" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-4 w-32" />
                  <Skeleton className="h-3 w-44" />
                </div>
              </div>
              <Skeleton className="mt-4 h-5 w-44 rounded-full" />
              <Skeleton className="mt-3 h-3 w-24" />
              <Skeleton className="mt-4 h-8 w-full" />
            </Card>
          ))}
        </div>
      ) : admins.length === 0 ? (
        <Card>
          <EmptyState
            icon={UserPlus}
            title="No administrators yet"
            description="Create the first administrator to delegate catalog and order management."
            action={
              <Button onClick={() => setCreateOpen(true)}>
                <UserPlus className="h-4 w-4" /> Create administrator
              </Button>
            }
          />
        </Card>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {admins.map((a) => (
            <Card key={a.id} hover className="flex flex-col p-5">
              <div className="flex items-start gap-3">
                {a.avatar_url ? (
                  <img src={a.avatar_url} alt="" className="h-12 w-12 shrink-0 rounded-full object-cover ring-2 ring-super/20" />
                ) : (
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-super to-super-dark text-sm font-bold text-white">
                    {initials(a.full_name)}
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate font-bold text-ink-900">{a.full_name || 'Unnamed admin'}</p>
                  <p className="truncate text-xs text-ink-400">{a.email}</p>
                </div>
                <Badge color={a.status === 'banned' ? 'red' : 'green'} dot>
                  {a.status === 'banned' ? 'Banned' : 'Active'}
                </Badge>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-2">
                <Badge color="indigo">Administrator</Badge>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-super-softer px-2.5 py-0.5 text-xs font-semibold text-super-dark ring-1 ring-inset ring-super/20">
                  <Package className="h-3.5 w-3.5" /> manages {formatNumber(managedCount(a.id))} products
                </span>
              </div>

              <p className="mt-3 text-xs text-ink-400">Joined {formatDate(a.created_at)}</p>

              <div className="mt-4 flex flex-wrap gap-2 border-t border-ink-50 pt-4">
                <Button
                  variant="outline"
                  size="xs"
                  disabled={isSelf(a)}
                  title={isSelf(a) ? 'You are already a Super Admin' : 'Promote to Super Admin'}
                  onClick={() => setPromoteTarget(a)}
                >
                  <ArrowUpCircle className="h-3.5 w-3.5" /> Promote
                </Button>
                <Button variant="outline" size="xs" disabled={isSelf(a)} onClick={() => setStatusTarget(a)}>
                  {a.status === 'banned' ? (
                    <>
                      <ShieldCheck className="h-3.5 w-3.5" /> Unban
                    </>
                  ) : (
                    <>
                      <Ban className="h-3.5 w-3.5" /> Ban
                    </>
                  )}
                </Button>
                <Button
                  variant="ghost"
                  size="xs"
                  className="text-red-600 hover:bg-red-50 hover:text-red-700"
                  disabled={isSelf(a)}
                  title={isSelf(a) ? 'You cannot delete your own account' : 'Delete administrator'}
                  onClick={() => setDeleteTarget(a)}
                >
                  <Trash2 className="h-3.5 w-3.5" /> Delete
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Create administrator */}
      <Modal
        open={createOpen}
        onClose={() => !creating && setCreateOpen(false)}
        title="Create administrator"
        description="Creates a staff account via the secure admin_create_user RPC. Administrators manage only the products assigned to them."
        size="md"
        footer={
          <>
            <Button variant="outline" onClick={() => setCreateOpen(false)} disabled={creating}>
              Cancel
            </Button>
            <Button onClick={submitCreate} loading={creating}>
              Create administrator
            </Button>
          </>
        }
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Full name" required error={createErrors.full_name}>
            <Input
              value={createForm.full_name}
              error={createErrors.full_name}
              onChange={(e) => setCreateForm({ ...createForm, full_name: e.target.value })}
              placeholder="Alex Morgan"
              autoComplete="off"
            />
          </Field>
          <Field label="Email" required error={createErrors.email}>
            <Input
              type="email"
              value={createForm.email}
              error={createErrors.email}
              onChange={(e) => setCreateForm({ ...createForm, email: e.target.value })}
              placeholder="alex@mtaura.com"
              autoComplete="off"
            />
          </Field>
          <Field label="Phone" error={createErrors.phone} hint="Optional">
            <Input
              value={createForm.phone}
              error={createErrors.phone}
              onChange={(e) => setCreateForm({ ...createForm, phone: e.target.value })}
              placeholder="+1 555 000 1234"
            />
          </Field>
          <Field label="Temporary password" required error={createErrors.password} hint="Minimum 8 characters — share it securely.">
            <Input
              type="password"
              autoComplete="new-password"
              value={createForm.password}
              error={createErrors.password}
              onChange={(e) => setCreateForm({ ...createForm, password: e.target.value })}
              placeholder="••••••••"
            />
          </Field>
        </div>
      </Modal>

      {/* Promote */}
      <ConfirmDialog
        open={!!promoteTarget}
        onClose={() => !promoting && setPromoteTarget(null)}
        onConfirm={confirmPromote}
        loading={promoting}
        variant="success"
        title="Promote to Super Admin"
        message={`Promote ${promoteTarget?.full_name || promoteTarget?.email} to Super Admin? They will gain unrestricted access to every part of the platform, including user management, roles, payments and settings.`}
        confirmText="Promote"
      />

      {/* Ban / unban */}
      <ConfirmDialog
        open={!!statusTarget}
        onClose={() => !statusLoading && setStatusTarget(null)}
        onConfirm={applyStatus}
        loading={statusLoading}
        title={banning ? 'Ban administrator' : 'Unban administrator'}
        message={
          banning
            ? `Ban ${statusTarget?.full_name || statusTarget?.email}? They will be signed out immediately and lose access to the admin console until unbanned.`
            : `Remove the ban from ${statusTarget?.full_name || statusTarget?.email}? They will regain console access right away.`
        }
        confirmText={banning ? 'Ban user' : 'Unban user'}
        variant={banning ? 'danger' : 'success'}
      />

      {/* Delete */}
      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => !deleting && setDeleteTarget(null)}
        onConfirm={confirmDelete}
        loading={deleting}
        title="Delete administrator"
        message={`Delete ${deleteTarget?.full_name || deleteTarget?.email} permanently? This permanently deletes their auth account and all associated data. Products they created stay on the platform but become unassigned. This action cannot be undone.`}
        confirmText="Delete forever"
      />
    </>
  )
}
