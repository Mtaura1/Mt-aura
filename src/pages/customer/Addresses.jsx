import { useEffect, useState } from 'react'
import { MapPin, Pencil, Phone, Plus, Star, Trash2 } from 'lucide-react'
import {
  Badge, Button, Card, Checkbox, ConfirmDialog, EmptyState, Field, Input,
  Modal, PageHeader, Select, Skeleton,
} from '../../components/ui'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { shopService } from '../../services/shopService'
import { cn } from '../../utils/format'
import { isPhone, isRequired, validateForm } from '../../utils/validate'
import { COUNTRIES } from '../../constants'

const EMPTY_FORM = {
  full_name: '',
  phone: '',
  line1: '',
  line2: '',
  city: '',
  state: '',
  postal_code: '',
  country: 'United States',
  is_default: false,
}

const RULES = {
  full_name: (v) => isRequired(v, 'Full name'),
  phone: (v) => isPhone(v),
  line1: (v) => isRequired(v, 'Address line 1'),
  city: (v) => isRequired(v, 'City'),
  postal_code: (v) => isRequired(v, 'Postal code'),
  country: (v) => isRequired(v, 'Country'),
}

const formatAddress = (a) =>
  [a.line1, a.line2, `${a.city}${a.state ? `, ${a.state}` : ''} ${a.postal_code}`, a.country]
    .filter(Boolean)
    .join(', ')

export default function Addresses() {
  const { user } = useAuth()
  const toast = useToast()

  const [addresses, setAddresses] = useState([])
  const [loading, setLoading] = useState(true)

  const [modalOpen, setModalOpen] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [form, setForm] = useState(EMPTY_FORM)
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)

  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)

  const load = async () => {
    setLoading(true)
    const res = await shopService.listAddresses(user.id)
    setAddresses(res.data || [])
    if (res.error) toast.error(res.error)
    setLoading(false)
  }

  useEffect(() => {
    if (!user?.id) return
    load()
  }, [user?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const openAdd = () => {
    setEditingId(null)
    setForm(EMPTY_FORM)
    setErrors({})
    setModalOpen(true)
  }

  const openEdit = (address) => {
    setEditingId(address.id)
    setForm({
      full_name: address.full_name || '',
      phone: address.phone || '',
      line1: address.line1 || '',
      line2: address.line2 || '',
      city: address.city || '',
      state: address.state || '',
      postal_code: address.postal_code || '',
      country: address.country || 'United States',
      is_default: Boolean(address.is_default),
    })
    setErrors({})
    setModalOpen(true)
  }

  const save = async (e) => {
    e.preventDefault()
    const errs = validateForm(form, RULES)
    setErrors(errs)
    if (Object.keys(errs).length > 0) return

    setSaving(true)
    let res
    if (editingId) {
      res = await shopService.updateAddress(editingId, form)
      if (!res.error && form.is_default) {
        await shopService.setDefaultAddress(user.id, editingId)
      }
    } else {
      res = await shopService.addAddress(user.id, form)
    }
    setSaving(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success(editingId ? 'Address updated' : 'Address added')
    setModalOpen(false)
    load()
  }

  const setDefault = async (address) => {
    const res = await shopService.setDefaultAddress(user.id, address.id)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success('Default address updated')
    load()
  }

  const confirmDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    const res = await shopService.deleteAddress(deleteTarget.id)
    setDeleting(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success('Address deleted')
    setDeleteTarget(null)
    load()
  }

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        title="Addresses"
        description="Manage where your orders get delivered."
        actions={
          <Button size="sm" onClick={openAdd}>
            <Plus className="h-4 w-4" /> Add address
          </Button>
        }
      />

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Card key={i} className="p-5">
              <Skeleton className="h-5 w-32" />
              <Skeleton className="mt-3 h-3 w-full" />
              <Skeleton className="mt-2 h-3 w-2/3" />
              <Skeleton className="mt-4 h-8 w-40" />
            </Card>
          ))}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {addresses.map((a) => (
            <Card key={a.id} className={cn('flex flex-col p-5', a.is_default && 'ring-1 ring-customer')}>
              <div className="flex items-start justify-between gap-2">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-customer-softer text-customer-dark">
                  <MapPin className="h-5 w-5" />
                </span>
                {a.is_default && (
                  <Badge color="teal" dot>
                    <Star className="h-3 w-3" /> Default
                  </Badge>
                )}
              </div>
              <p className="mt-3 font-bold text-ink-900">{a.full_name}</p>
              <p className="flex items-center gap-1.5 text-sm text-ink-500">
                <Phone className="h-3.5 w-3.5" /> {a.phone}
              </p>
              <p className="mt-2 flex-1 text-sm leading-relaxed text-ink-500">{formatAddress(a)}</p>
              <div className="mt-4 flex flex-wrap items-center gap-1.5 border-t border-ink-100 pt-3">
                {!a.is_default && (
                  <Button size="xs" variant="outline" onClick={() => setDefault(a)}>
                    Set default
                  </Button>
                )}
                <Button size="xs" variant="ghost" onClick={() => openEdit(a)}>
                  <Pencil className="h-3.5 w-3.5" /> Edit
                </Button>
                <Button
                  size="xs"
                  variant="ghost"
                  className="!text-red-600 hover:!bg-red-50"
                  onClick={() => setDeleteTarget(a)}
                >
                  <Trash2 className="h-3.5 w-3.5" /> Delete
                </Button>
              </div>
            </Card>
          ))}

          {/* Add-new dashed card */}
          <button
            type="button"
            onClick={openAdd}
            className="flex min-h-[180px] flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-ink-200 p-6 text-center transition-colors hover:border-customer hover:bg-customer-softer/50"
          >
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-customer-softer text-customer-dark">
              <Plus className="h-5 w-5" />
            </span>
            <span className="text-sm font-bold text-ink-700">Add new address</span>
            <span className="text-xs text-ink-400">Save a delivery address for faster checkout</span>
          </button>
        </div>
      )}

      {!loading && addresses.length === 0 && (
        <Card className="mt-4">
          <EmptyState
            icon={MapPin}
            title="No addresses saved"
            description="Add your first delivery address so checkout is a breeze."
          />
        </Card>
      )}

      {/* Add / edit modal */}
      {modalOpen && (
        <Modal
          open
          title={editingId ? 'Edit address' : 'New address'}
          description={editingId ? 'Update the details below.' : 'Where should we deliver your orders?'}
          onClose={() => setModalOpen(false)}
        >
          <form onSubmit={save} className="grid gap-4 sm:grid-cols-2">
              <Field label="Full name" required error={errors.full_name}>
                <Input
                  value={form.full_name}
                  onChange={(e) => setForm((f) => ({ ...f, full_name: e.target.value }))}
                  placeholder="Jane Cooper"
                />
              </Field>
              <Field label="Phone" required error={errors.phone}>
                <Input
                  type="tel"
                  value={form.phone}
                  onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                  placeholder="+1 (555) 000-0000"
                />
              </Field>
              <Field label="Address line 1" required error={errors.line1} className="sm:col-span-2">
                <Input
                  value={form.line1}
                  onChange={(e) => setForm((f) => ({ ...f, line1: e.target.value }))}
                  placeholder="Street address, apartment, suite…"
                />
              </Field>
              <Field label="Address line 2" className="sm:col-span-2">
                <Input
                  value={form.line2}
                  onChange={(e) => setForm((f) => ({ ...f, line2: e.target.value }))}
                  placeholder="Unit, floor, landmark (optional)"
                />
              </Field>
              <Field label="City" required error={errors.city}>
                <Input value={form.city} onChange={(e) => setForm((f) => ({ ...f, city: e.target.value }))} />
              </Field>
              <Field label="State / Province">
                <Input value={form.state} onChange={(e) => setForm((f) => ({ ...f, state: e.target.value }))} />
              </Field>
              <Field label="Postal code" required error={errors.postal_code}>
                <Input
                  value={form.postal_code}
                  onChange={(e) => setForm((f) => ({ ...f, postal_code: e.target.value }))}
                />
              </Field>
              <Field label="Country" required error={errors.country}>
                <Select
                  value={form.country}
                  onChange={(e) => setForm((f) => ({ ...f, country: e.target.value }))}
                  options={COUNTRIES.map((c) => ({ value: c, label: c }))}
                />
              </Field>
              <div className="sm:col-span-2">
                <Checkbox
                  label="Set as default address"
                  description="Future checkouts will preselect this address."
                  checked={form.is_default}
                  onChange={(e) => setForm((f) => ({ ...f, is_default: e.target.checked }))}
                />
              </div>
              <div className="mt-2 flex justify-end gap-2 sm:col-span-2">
                <Button variant="outline" onClick={() => setModalOpen(false)} disabled={saving}>
                  Cancel
                </Button>
                <Button type="submit" loading={saving}>
                  {editingId ? 'Save changes' : 'Add address'}
                </Button>
              </div>
            </form>
        </Modal>
      )}

      {/* Delete confirm */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
        loading={deleting}
        title="Delete this address?"
        message={
          deleteTarget
            ? `${deleteTarget.full_name} — ${formatAddress(deleteTarget)} will be permanently removed.`
            : ''
        }
        confirmText="Delete address"
      />
    </div>
  )
}
