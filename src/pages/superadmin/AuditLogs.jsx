import { useCallback, useEffect, useState } from 'react'
import { Bot, Eye, RefreshCw, ScrollText, Search } from 'lucide-react'
import {
  Badge,
  Button,
  Card,
  CardHeader,
  DataTable,
  EmptyState,
  Input,
  Modal,
  PageHeader,
  Pagination,
  Select,
} from '../../components/ui'
import { platformService } from '../../services/platformService'
import { ROLE_LABELS } from '../../constants'
import { cn, formatDateTime, initials, timeAgo, truncate } from '../../utils/format'
import { useToast } from '../../context/ToastContext'

const PER_PAGE = 15

const ENTITY_TYPES = [
  'products',
  'orders',
  'profiles',
  'roles',
  'permissions',
  'categories',
  'refunds',
  'payments',
  'promotions',
  'banners',
  'support_tickets',
  'platform_settings',
]

function shortId(id) {
  if (id === null || id === undefined || id === '') return '—'
  return String(id).slice(0, 8)
}

export default function AuditLogs() {
  const toast = useToast()
  const [rows, setRows] = useState([])
  const [total, setTotal] = useState(0)
  const [pages, setPages] = useState(1)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [entity, setEntity] = useState('')
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [detail, setDetail] = useState(null)

  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(searchInput.trim())
      setPage(1)
    }, 400)
    return () => clearTimeout(t)
  }, [searchInput])

  const load = useCallback(async () => {
    setLoading(true)
    const res = await platformService.listAuditLogs({ page, perPage: PER_PAGE, entity, search })
    if (res.error) {
      setError(res.error)
      setRows([])
      setTotal(0)
      setPages(1)
    } else {
      setError(null)
      setRows(res.items)
      setTotal(res.total)
      setPages(res.pages)
    }
    setLoading(false)
  }, [page, entity, search])

  useEffect(() => {
    load()
  }, [load])

  const columns = [
    {
      key: 'time',
      label: 'Time',
      render: (row) => (
        <div>
          <p className="text-sm font-semibold text-ink-800">{formatDateTime(row.created_at)}</p>
          <p className="mt-0.5 text-xs text-ink-400">{timeAgo(row.created_at)}</p>
        </div>
      ),
    },
    {
      key: 'actor',
      label: 'Actor',
      render: (row) => {
        const a = row.actor
        if (!a) {
          return (
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-ink-100 text-ink-500">
                <Bot className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-ink-700">System</p>
                <p className="text-xs text-ink-400">database trigger</p>
              </div>
            </div>
          )
        }
        return (
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-super-softer text-[11px] font-bold text-super-dark">
              {initials(a.full_name || a.email)}
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-ink-800">{a.full_name || a.email || 'Unknown'}</p>
              <p className="truncate text-xs text-ink-400">{a.email}</p>
            </div>
            {a.role && (
              <Badge color={a.role === 'super_admin' ? 'purple' : a.role === 'admin' ? 'indigo' : 'gray'}>
                {ROLE_LABELS[a.role] || a.role}
              </Badge>
            )}
          </div>
        )
      },
    },
    {
      key: 'action',
      label: 'Action',
      render: (row) => (
        <code className="whitespace-nowrap rounded bg-ink-100 px-2 py-0.5 font-mono text-xs font-semibold text-ink-700">
          {row.action}
        </code>
      ),
    },
    {
      key: 'entity',
      label: 'Entity',
      render: (row) => (
        <div>
          <p className="text-sm font-medium text-ink-700">{row.entity_type || '—'}</p>
          <p className="font-mono text-xs text-ink-400">{shortId(row.entity_id)}</p>
        </div>
      ),
    },
    {
      key: 'details',
      label: 'Details',
      render: (row) =>
        row.details ? (
          <code className="font-mono text-xs text-ink-500">{truncate(JSON.stringify(row.details), 60)}</code>
        ) : (
          <span className="text-ink-300">—</span>
        ),
    },
    {
      key: 'open',
      label: '',
      align: 'right',
      render: () => (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-super-dark">
          <Eye className="h-3.5 w-3.5" /> View
        </span>
      ),
    },
  ]

  return (
    <div>
      <PageHeader
        title="Audit Logs"
        description="Immutable activity trail — who changed what, when, across the entire platform."
        actions={
          <Button variant="ghost" size="sm" onClick={load} disabled={loading}>
            <RefreshCw className={cn('h-4 w-4', loading && 'animate-spin')} /> Refresh
          </Button>
        }
      />

      {/* Info banner */}
      <div className="mb-4 flex items-start gap-3 rounded-xl border border-super/20 bg-super-softer p-4">
        <ScrollText className="mt-0.5 h-5 w-5 shrink-0 text-super" />
        <p className="text-sm leading-relaxed text-super-dark">
          Logs are captured automatically by database triggers for catalog, order and user changes. Entries are
          append-only and cannot be edited or erased from this console.
        </p>
      </div>

      {/* Filters */}
      <Card className="mb-4">
        <CardHeader title="Filter trail" subtitle="Narrow by entity type or search actions and entities." />
        <div className="grid gap-3 p-4 sm:grid-cols-[240px_1fr]">
          <Select
            value={entity}
            onChange={(e) => {
              setEntity(e.target.value)
              setPage(1)
            }}
            options={[
              { value: '', label: 'All entities' },
              ...ENTITY_TYPES.map((e) => ({ value: e, label: e.replace(/_/g, ' ') })),
            ]}
          />
          <Input
            leftIcon={Search}
            placeholder="Search action or entity — e.g. INSERT, products…"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
          />
        </div>
      </Card>

      {error && (
        <Card className="mb-4">
          <EmptyState
            icon={ScrollText}
            title="Couldn't load audit logs"
            description={error}
            action={
              <Button variant="outline" onClick={load}>
                <RefreshCw className="h-4 w-4" /> Try again
              </Button>
            }
          />
        </Card>
      )}

      {!error && (
        <Card>
          <DataTable
            columns={columns}
            data={rows}
            loading={loading && !error}
            onRowClick={(row) => setDetail(row)}
            emptyTitle="No audit entries found"
            emptyDescription={
              entity || search
                ? 'No entries match the current filters — clear them to see the full trail.'
                : 'The trail populates automatically as staff and triggers make changes.'
            }
          />
          <div className="px-4">
            <Pagination page={page} pages={pages} total={total} onChange={setPage} itemLabel="entries" />
          </div>
        </Card>
      )}

      {/* Detail modal */}
      <Modal
        open={!!detail}
        onClose={() => setDetail(null)}
        size="lg"
        title="Audit entry"
        description={detail ? `${detail.action} · ${detail.entity_type}` : ''}
        footer={
          <Button variant="outline" onClick={() => setDetail(null)}>
            Close
          </Button>
        }
      >
        {detail && (
          <div className="space-y-4">
            <div className="grid gap-2 rounded-xl bg-ink-50 p-4 text-sm sm:grid-cols-2">
              <p>
                <span className="font-semibold text-ink-400">When: </span>
                <span className="text-ink-800">
                  {formatDateTime(detail.created_at)} ({timeAgo(detail.created_at)})
                </span>
              </p>
              <p>
                <span className="font-semibold text-ink-400">Actor: </span>
                <span className="text-ink-800">{detail.actor?.full_name || detail.actor?.email || 'System'}</span>
              </p>
              <p>
                <span className="font-semibold text-ink-400">Entity: </span>
                <span className="text-ink-800">{detail.entity_type || '—'}</span>
              </p>
              <p>
                <span className="font-semibold text-ink-400">Entity ID: </span>
                <span className="font-mono text-xs text-ink-700">{detail.entity_id || '—'}</span>
              </p>
              <p className="sm:col-span-2">
                <span className="font-semibold text-ink-400">Role: </span>
                <span className="text-ink-800">
                  {detail.actor?.role ? ROLE_LABELS[detail.actor.role] || detail.actor.role : 'System trigger'}
                </span>
              </p>
            </div>
            <div>
              <p className="mb-1.5 text-sm font-bold text-ink-900">Details (JSON)</p>
              <pre className="max-h-80 overflow-auto whitespace-pre-wrap break-words rounded-xl bg-ink-950 p-4 font-mono text-xs leading-relaxed text-ink-100">
                {detail.details
                  ? JSON.stringify(detail.details, null, 2)
                  : 'No structured details were recorded for this entry.'}
              </pre>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
