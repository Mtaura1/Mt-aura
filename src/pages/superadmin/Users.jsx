import { useCallback, useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { Ban, KeyRound, Lock, Pencil, Search, ShieldCheck, Trash2, UserPlus } from 'lucide-react'
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  DataTable,
  Field,
  Input,
  Modal,
  PageHeader,
  Pagination,
  Select,
} from '../../components/ui'
import { platformService } from '../../services/platformService'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { ROLE_LABELS, USER_STATUSES } from '../../constants'
import { formatDate, formatNumber, initials } from '../../utils/format'
import { isEmail, isPassword, isPhone, isRequired, validateForm } from '../../utils/validate'

const PER_PAGE = 10

const ROLE_OPTIONS = [
  { value: 'customer', label: 'Customer' },
  { value: 'admin', label: 'Administrator' },
  { value: 'super_admin', label: 'Super Admin' },
]

const ROLE_BADGE_COLOR = { customer: 'gray', admin: 'indigo', super_admin: 'purple' }

const EMPTY_CREATE = { full_name: '', email: '', phone: '', password: '', role: 'customer' }

/** Super Admin — full user directory with role, status and lifecycle control. */
export default function Users() {
  const toast = useToast()
  const { profile } = useAuth()
  const location = useLocation()

  // Filters (initialized from router state so overview tiles can deep-link, e.g. banned accounts)
  const [search, setSearch] = useState('')
  const [debounced, setDebounced] = useState('')
  const [role, setRole] = useState(location.state?.role || '')
  const [status, setStatus] = useState(location.state?.status || '')
  const [page, setPage] = useState(1)

  const [items, setItems] = useState([])
  const [total, setTotal] = useState(0)
  const [pages, setPages] = useState(1)
  const [loading, setLoading] = useState(true)
  const [counts, setCounts] = useState({ total: 0, customers: 0, admins: 0, banned: 0 })
  const [countsTick, setCountsTick] = useState(0)

  // Create user modal
  const [createOpen, setCreateOpen] = useState(false)
  const [createForm, setCreateForm] = useState(EMPTY_CREATE)
  const [createErrors, setCreateErrors] = useState({})
  const [creating, setCreating] = useState(false)

  // Role change modal
  const [roleTarget, setRoleTarget] = useState(null)
  const [roleValue, setRoleValue] = useState('customer')
  const [roleSaving, setRoleSaving] = useState(false)

  // Edit profile modal
  const [editTarget, setEditTarget] = useState(null)
  const [editForm, setEditForm] = useState({ full_name: '', phone: '' })
  const [editErrors, setEditErrors] = useState({})
  const [savingEdit, setSavingEdit] = useState(false)

  // Ban / unban + delete dialogs
  const [statusTarget, setStatusTarget] = useState(null)
  const [statusLoading, setStatusLoading] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 400)
    return () => clearTimeout(t)
  }, [search])

  useEffect(() => {
    setPage(1)
  }, [debounced, role, status])

  const load = useCallback(async () => {
    setLoading(true)
    const res = await platformService.listUsers({ page, perPage: PER_PAGE, search: debounced, role, status })
    setItems(res.items || [])
    setTotal(res.total || 0)
    setPages(res.pages || 1)
    if (res.error) toast.error(res.error)
    setLoading(false)
  }, [page, debounced, role, status, toast])

  useEffect(() => {
    load()
  }, [load])

  // Summary chips — lightweight independent counts
  useEffect(() => {
    let alive = true
    Promise.all([
      platformService.listUsers({ perPage: 1 }),
      platformService.listUsers({ role: 'customer', perPage: 1 }),
      platformService.listUsers({ role: 'admin', perPage: 1 }),
      platformService.listUsers({ status: 'banned', perPage: 1 }),
    ]).then(([all, customers, admins, banned]) => {
      if (!alive) return
      setCounts({
        total: all.total || 0,
        customers: customers.total || 0,
        admins: admins.total || 0,
        banned: banned.total || 0,
      })
    })
    return () => {
      alive = false
    }
  }, [countsTick])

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
      role: createForm.role,
    })
    setCreating(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success(`${createForm.full_name.trim()} was created — they can sign in with the password you set.`)
    setCreateOpen(false)
    setCreateForm(EMPTY_CREATE)
    load()
    setCountsTick((t) => t + 1)
  }

  const applyRole = async () => {
    if (!roleTarget) return
    setRoleSaving(true)
    const res = await platformService.updateUserRole(roleTarget.id, roleValue)
    setRoleSaving(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success(`${roleTarget.full_name || roleTarget.email} is now ${ROLE_LABELS[roleValue] || roleValue}.`)
    setItems((prev) => prev.map((u) => (u.id === roleTarget.id ? { ...u, role: roleValue } : u)))
    setRoleTarget(null)
    setCountsTick((t) => t + 1)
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
    setItems((prev) => prev.map((u) => (u.id === statusTarget.id ? { ...u, status: banning ? 'banned' : 'active' } : u)))
    setStatusTarget(null)
    setCountsTick((t) => t + 1)
  }

  const openEdit = (u) => {
    setEditTarget(u)
    setEditForm({ full_name: u.full_name || '', phone: u.phone || '' })
    setEditErrors({})
  }

  const submitEdit = async () => {
    const errors = validateForm(editForm, {
      full_name: (v) => isRequired(v, 'Full name'),
      phone: (v) => (v ? isPhone(v) : null),
    })
    setEditErrors(errors)
    if (Object.keys(errors).length > 0) return
    setSavingEdit(true)
    const res = await platformService.updateProfileAdmin(editTarget.id, {
      full_name: editForm.full_name.trim(),
      phone: editForm.phone.trim(),
    })
    setSavingEdit(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success('Profile updated.')
    if (res.data) setItems((prev) => prev.map((u) => (u.id === editTarget.id ? { ...u, ...res.data } : u)))
    setEditTarget(null)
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
    setCountsTick((t) => t + 1)
  }

  const isSelf = (u) => u.id === profile?.id
  const hasFilters = debounced || role || status

  const columns = [
    {
      key: 'user',
      label: 'User',
      render: (u) => (
        <div className="flex items-center gap-3">
          {u.avatar_url ? (
            <img src={u.avatar_url} alt="" className="h-9 w-9 shrink-0 rounded-full object-cover ring-2 ring-super/15" />
          ) : (
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-super to-super-dark text-xs font-bold text-white">
              {initials(u.full_name)}
            </span>
          )}
          <div className="min-w-0">
            <p className="truncate font-semibold text-ink-800">{u.full_name || 'Unnamed user'}</p>
            <p className="truncate text-xs text-ink-400">{u.email}</p>
          </div>
        </div>
      ),
    },
    {
      key: 'role',
      label: 'Role',
      render: (u) => (
        <span
          className="inline-flex items-center gap-1"
          title="Protected: roles can only be changed by a Super Admin (database-enforced)"
        >
          <Badge color={ROLE_BADGE_COLOR[u.role] || 'gray'}>{ROLE_LABELS[u.role] || u.role}</Badge>
          <Lock className="h-3 w-3 text-ink-400" aria-label="Protected" />
        </span>
      ),
    },
    {
      key: 'status',
      label: 'Status',
      render: (u) => (
        <Badge color={u.status === 'banned' ? 'red' : 'green'} dot>
          {u.status === 'banned' ? 'Banned' : 'Active'}
        </Badge>
      ),
    },
    {
      key: 'joined',
      label: 'Joined',
      render: (u) => <span className="whitespace-nowrap text-ink-600">{formatDate(u.created_at)}</span>,
    },
    {
      key: 'phone',
      label: 'Phone',
      render: (u) => <span className="text-ink-600">{u.phone || '—'}</span>,
    },
    {
      key: 'actions',
      label: 'Actions',
      align: 'right',
      render: (u) => (
        <div className="flex items-center justify-end gap-1">
          <Button
            variant="ghost"
            size="xs"
            className="px-2"
            title={isSelf(u) ? 'You cannot change your own role here' : 'Change role'}
            disabled={isSelf(u)}
            onClick={() => {
              setRoleTarget(u)
              setRoleValue(u.role || 'customer')
            }}
            aria-label={`Change role for ${u.full_name || u.email}`}
          >
            <KeyRound className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="xs"
            className="px-2"
            title={isSelf(u) ? 'You cannot ban your own account' : u.status === 'banned' ? 'Unban user' : 'Ban user'}
            disabled={isSelf(u)}
            onClick={() => setStatusTarget(u)}
            aria-label={u.status === 'banned' ? `Unban ${u.full_name || u.email}` : `Ban ${u.full_name || u.email}`}
          >
            {u.status === 'banned' ? (
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
            ) : (
              <Ban className="h-3.5 w-3.5 text-amber-600" />
            )}
          </Button>
          <Button
            variant="ghost"
            size="xs"
            className="px-2"
            title="Edit profile"
            onClick={() => openEdit(u)}
            aria-label={`Edit ${u.full_name || u.email}`}
          >
            <Pencil className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="xs"
            className="px-2 text-red-600 hover:bg-red-50 hover:text-red-700"
            title={isSelf(u) ? 'You cannot delete your own account' : 'Delete user'}
            disabled={isSelf(u)}
            onClick={() => setDeleteTarget(u)}
            aria-label={`Delete ${u.full_name || u.email}`}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      ),
    },
  ]

  return (
    <>
      <PageHeader
        title="All users"
        description="Every account on the platform — customers, administrators and super admins"
        actions={
          <Button onClick={() => setCreateOpen(true)}>
            <UserPlus className="h-4 w-4" /> Create user
          </Button>
        }
      />

      {/* Summary chips */}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Badge color="purple" dot>
          {formatNumber(counts.total)} users
        </Badge>
        <Badge color="gray" dot>
          {formatNumber(counts.customers)} customers
        </Badge>
        <Badge color="indigo" dot>
          {formatNumber(counts.admins)} admins
        </Badge>
        <Badge color="red" dot>
          {formatNumber(counts.banned)} banned
        </Badge>
      </div>

      {/* Filters */}
      <Card className="mb-5 p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr,180px,180px]">
          <Input
            type="search"
            placeholder="Search by name or email…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            leftIcon={Search}
          />
          <Select value={role} onChange={(e) => setRole(e.target.value)} options={ROLE_OPTIONS} placeholder="All roles" aria-label="Filter by role" />
          <Select value={status} onChange={(e) => setStatus(e.target.value)} options={USER_STATUSES} placeholder="All statuses" aria-label="Filter by status" />
        </div>
      </Card>

      {/* Table */}
      <Card className="overflow-hidden">
        <DataTable
          columns={columns}
          data={items}
          loading={loading}
          rowKey="id"
          emptyTitle="No users found"
          emptyDescription={hasFilters ? 'Try adjusting your filters or search terms.' : 'New signups will appear here as people join MT Aura.'}
        />
        <div className="border-t border-ink-100 px-4">
          <Pagination page={page} pages={pages} total={total} onChange={setPage} itemLabel="users" />
        </div>
      </Card>

      {/* Create user */}
      <Modal
        open={createOpen}
        onClose={() => !creating && setCreateOpen(false)}
        title="Create user"
        description="Provisions the account via the secure admin_create_user RPC — the password goes straight to Supabase and is never stored in the app."
        size="md"
        footer={
          <>
            <Button variant="outline" onClick={() => setCreateOpen(false)} disabled={creating}>
              Cancel
            </Button>
            <Button onClick={submitCreate} loading={creating}>
              Create user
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
              placeholder="Jane Cooper"
              autoComplete="off"
            />
          </Field>
          <Field label="Role" required hint="Super Admins have unrestricted platform access.">
            <Select value={createForm.role} onChange={(e) => setCreateForm({ ...createForm, role: e.target.value })} options={ROLE_OPTIONS} />
          </Field>
          <Field label="Email" required error={createErrors.email}>
            <Input
              type="email"
              value={createForm.email}
              error={createErrors.email}
              onChange={(e) => setCreateForm({ ...createForm, email: e.target.value })}
              placeholder="jane@mtaura.com"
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
          <Field label="Temporary password" required error={createErrors.password} hint="Minimum 8 characters — share it securely." className="sm:col-span-2">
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

      {/* Change role */}
      <Modal
        open={!!roleTarget}
        onClose={() => !roleSaving && setRoleTarget(null)}
        title="Change role — protected action"
        description={
          roleTarget
            ? `Set the platform role for ${roleTarget.full_name || roleTarget.email}. Only Super Admins can do this — the database rejects role changes from every other account.`
            : ''
        }
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setRoleTarget(null)} disabled={roleSaving}>
              Cancel
            </Button>
            <Button onClick={applyRole} loading={roleSaving} className="bg-super hover:bg-super-dark focus-visible:ring-super/40">
              <Lock className="h-3.5 w-3.5" /> Save role
            </Button>
          </>
        }
      >
        <div className="mb-4 flex items-start gap-2 rounded-xl bg-violet-50 p-3 text-xs leading-relaxed text-violet-800 ring-1 ring-violet-200">
          <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            This action is written to the audit log. The last Super Admin cannot be demoted, and admins/customers see
            these buttons locked.
          </span>
        </div>
        <Field label="Role" hint="Administrators manage only their assigned products; Super Admins have full control.">
          <Select value={roleValue} onChange={(e) => setRoleValue(e.target.value)} options={ROLE_OPTIONS} />
        </Field>
      </Modal>

      {/* Edit profile */}
      <Modal
        open={!!editTarget}
        onClose={() => !savingEdit && setEditTarget(null)}
        title="Edit profile"
        description={editTarget ? `Update the profile details for ${editTarget.email}.` : ''}
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setEditTarget(null)} disabled={savingEdit}>
              Cancel
            </Button>
            <Button onClick={submitEdit} loading={savingEdit}>
              Save changes
            </Button>
          </>
        }
      >
        <div className="grid gap-4">
          <Field label="Full name" required error={editErrors.full_name}>
            <Input
              value={editForm.full_name}
              error={editErrors.full_name}
              onChange={(e) => setEditForm({ ...editForm, full_name: e.target.value })}
              placeholder="Jane Cooper"
            />
          </Field>
          <Field label="Phone" error={editErrors.phone} hint="Optional">
            <Input
              value={editForm.phone}
              error={editErrors.phone}
              onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
              placeholder="+1 555 000 1234"
            />
          </Field>
        </div>
      </Modal>

      {/* Ban / unban */}
      <ConfirmDialog
        open={!!statusTarget}
        onClose={() => !statusLoading && setStatusTarget(null)}
        onConfirm={applyStatus}
        loading={statusLoading}
        title={banning ? 'Ban user' : 'Unban user'}
        message={
          banning
            ? `Ban ${statusTarget?.full_name || statusTarget?.email}? They will be signed out immediately and blocked from signing in until unbanned.`
            : `Remove the ban from ${statusTarget?.full_name || statusTarget?.email}? They will be able to sign in again right away.`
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
        title="Delete user"
        message={`Delete ${deleteTarget?.full_name || deleteTarget?.email} permanently? This permanently deletes their auth account and all associated data — orders, addresses, reviews and notifications. This action cannot be undone.`}
        confirmText="Delete forever"
      />
    </>
  )
}
