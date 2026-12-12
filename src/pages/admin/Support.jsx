import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronLeft, Send, MessageSquare, Search, LifeBuoy, Inbox, Image as ImageIcon, Paperclip, X } from 'lucide-react'
import {
  Card,
  PageHeader,
  Tabs,
  Input,
  Textarea,
  Button,
  StatusBadge,
  Select,
  Badge,
  Skeleton,
  EmptyState,
} from '../../components/ui'
import { adminService } from '../../services/adminService'
import { shopService } from '../../services/shopService'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { timeAgo, initials, cn } from '../../utils/format'
import { TICKET_STATUSES, TICKET_STATUS_MAP } from '../../constants'

const PER_PAGE = 25

const DOT_COLORS = {
  blue: 'bg-sky-500',
  yellow: 'bg-amber-500',
  green: 'bg-emerald-500',
  gray: 'bg-ink-400',
}

/** Support inbox — two-pane conversation view for handling customer tickets. */
export default function Support() {
  const { user, profile } = useAuth()
  const toast = useToast()

  const [tab, setTab] = useState('')
  const [search, setSearch] = useState('')
  const [debounced, setDebounced] = useState('')
  const [tickets, setTickets] = useState([])
  const [page, setPage] = useState(1)
  const [pages, setPages] = useState(1)
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [selectedId, setSelectedId] = useState(null)
  const [ticket, setTicket] = useState(null)
  const [threadLoading, setThreadLoading] = useState(false)
  const [reply, setReply] = useState('')
  const [sending, setSending] = useState(false)
  const [pendingAttachment, setPendingAttachment] = useState(null)
  const [uploadingAttachment, setUploadingAttachment] = useState(false)
  const threadRef = useRef(null)

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 350)
    return () => clearTimeout(t)
  }, [search])

  const loadTickets = useCallback(
    async (nextPage, append = false) => {
      setLoading(true)
      const res = await adminService.listTickets({ page: nextPage, perPage: PER_PAGE, status: tab, search: debounced })
      setTickets((prev) => (append ? [...prev, ...(res.items || [])] : res.items || []))
      setPages(res.pages || 1)
      setTotal(res.total || 0)
      if (res.error) toast.error(res.error)
      setLoading(false)
    },
    [tab, debounced, toast]
  )

  // Reload list when filters change
  useEffect(() => {
    setPage(1)
    loadTickets(1)
  }, [tab, debounced]) // eslint-disable-line react-hooks/exhaustive-deps

  const loadThread = useCallback(async (ticketId) => {
    setThreadLoading(true)
    const res = await shopService.getTicketWithMessages(ticketId)
    setThreadLoading(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    setTicket(res.data)
  }, [toast])

  const selectTicket = (t) => {
    setSelectedId(t.id)
    setTicket(null)
    setReply('')
    loadThread(t.id)
  }

  // Keep the selected row in sync when the status changes
  const syncTicketInList = (ticketId, status) => {
    setTickets((prev) => prev.map((t) => (t.id === ticketId ? { ...t, status } : t)))
  }

  const handleStatusChange = async (value) => {
    if (!ticket || value === ticket.status) return
    const res = await adminService.updateTicketStatus(ticket.id, value)
    if (res.error) {
      toast.error(res.error)
      return
    }
    setTicket((prev) => ({ ...prev, status: value }))
    syncTicketInList(ticket.id, value)
    toast.success(`Ticket marked as "${TICKET_STATUS_MAP[value]?.label}".`)
  }

  const handleSend = async () => {
    const text = reply.trim()
    if ((!text && !pendingAttachment) || !ticket) return
    setSending(true)
    let attachmentUrl = null
    if (pendingAttachment) {
      setUploadingAttachment(true)
      const upRes = await shopService.uploadChatAttachment(user?.id, pendingAttachment)
      setUploadingAttachment(false)
      if (upRes.error) {
        setSending(false)
        toast.error(upRes.error)
        return
      }
      attachmentUrl = upRes.data
    }
    const res = await shopService.replyToTicket({
      ticketId: ticket.id,
      userId: user?.id,
      message: text || '(attachment)',
      isStaff: true,
      attachmentUrl,
    })
    setSending(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    setTicket((prev) => ({
      ...prev,
      messages: [
        ...(prev.messages || []),
        {
          ...res.data,
          is_staff: true,
          sender: { full_name: profile?.full_name, role: profile?.role, avatar_url: profile?.avatar_url },
        },
      ],
    }))
    setReply('')
    setPendingAttachment(null)
    toast.success('Reply sent to the customer.')
  }

  // Auto-scroll thread to the newest message
  useEffect(() => {
    if (threadRef.current) {
      threadRef.current.scrollTop = threadRef.current.scrollHeight
    }
  }, [ticket?.messages?.length, threadLoading])

  // LIVE CHAT — poll the open thread every 4s so customer replies appear instantly
  useEffect(() => {
    if (!selectedId || !ticket || ticket.status === 'closed') return
    const timer = setInterval(async () => {
      const res = await shopService.getTicketWithMessages(selectedId)
      if (res.data) {
        setTicket((prev) => {
          const prevCount = prev?.messages?.length || 0
          const nextCount = res.data.messages?.length || 0
          if (nextCount !== prevCount || res.data.status !== prev?.status) return res.data
          return prev
        })
      }
    }, 4000)
    return () => clearInterval(timer)
  }, [selectedId, ticket?.status, ticket?.messages?.length]) // eslint-disable-line react-hooks/exhaustive-deps

  const messages = Array.isArray(ticket?.messages)
    ? [...ticket.messages].sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
    : []

  return (
    <>
      <PageHeader title="Support" description="Answer customer conversations in one inbox." />

      <div className="grid gap-5 lg:grid-cols-[340px,1fr]">
        {/* ── LEFT: ticket list ─────────────────────────────────── */}
        <Card className={cn('flex flex-col overflow-hidden', selectedId ? 'hidden lg:flex' : 'flex')}>
          <div className="px-3 pt-2">
            <Tabs
              accent="admin"
              tabs={[
                { key: '', label: 'All' },
                ...TICKET_STATUSES.map((s) => ({ key: s.value, label: s.label })),
              ]}
              active={tab}
              onChange={setTab}
            />
          </div>
          <div className="p-3">
            <Input
              type="search"
              placeholder="Search tickets…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              leftIcon={Search}
            />
            <p className="mt-2 text-xs text-ink-400">{total} ticket(s)</p>
          </div>

          <div className="flex-1 overflow-y-auto border-t border-ink-100">
            {loading ? (
              <div className="space-y-3 p-4">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div key={i}>
                    <Skeleton className="h-4 w-3/4" />
                    <Skeleton className="mt-2 h-3 w-1/2" />
                  </div>
                ))}
              </div>
            ) : tickets.length === 0 ? (
              <EmptyState
                icon={Inbox}
                title="No tickets"
                description={
                  debounced || tab
                    ? 'No conversations match this filter.'
                    : 'Customer support tickets will appear here.'
                }
                className="py-10"
              />
            ) : (
              <ul className="divide-y divide-ink-50">
                {tickets.map((t) => (
                  <li key={t.id}>
                    <button
                      onClick={() => selectTicket(t)}
                      className={cn(
                        'w-full px-4 py-3 text-left transition-colors',
                        selectedId === t.id ? 'bg-admin-softer' : 'hover:bg-ink-50'
                      )}
                    >
                      <div className="flex items-center gap-2">
                        <span className={cn('h-2 w-2 shrink-0 rounded-full', DOT_COLORS[TICKET_STATUS_MAP[t.status]?.color] || 'bg-ink-300')} />
                        <span className="min-w-0 flex-1 truncate text-sm font-bold text-ink-800">{t.subject}</span>
                        <span className="shrink-0 text-[11px] text-ink-400">{timeAgo(t.created_at)}</span>
                      </div>
                      <p className="mt-1 truncate pl-4 text-xs text-ink-500">{t.user?.email || 'Unknown user'}</p>
                      <div className="mt-1.5 pl-4">
                        {t.category && (
                          <Badge color="indigo" className="text-[10px]">
                            {t.category}
                          </Badge>
                        )}
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {page < pages && (
            <div className="border-t border-ink-100 p-3">
              <Button
                variant="outline"
                size="sm"
                fullWidth
                onClick={() => {
                  const next = page + 1
                  setPage(next)
                  loadTickets(next, true)
                }}
                disabled={loading}
              >
                Load more
              </Button>
            </div>
          )}
        </Card>

        {/* ── RIGHT: conversation ───────────────────────────────── */}
        <Card className={cn('flex flex-col overflow-hidden', selectedId ? 'flex' : 'hidden lg:flex')}>
          {!selectedId ? (
            <div className="flex flex-1 flex-col items-center justify-center px-6 py-16 text-center">
              <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-admin-softer">
                <LifeBuoy className="h-8 w-8 text-admin" />
              </span>
              <h3 className="mt-4 font-display text-lg font-bold text-ink-800">Select a conversation</h3>
              <p className="mt-1.5 max-w-sm text-sm text-ink-500">
                Pick a ticket from the list to read the full thread and reply to the customer.
              </p>
            </div>
          ) : threadLoading || !ticket ? (
            <div className="flex flex-1 flex-col gap-4 p-5">
              <Skeleton className="h-6 w-2/3" />
              <div className="flex-1 space-y-4">
                <Skeleton className="h-20 w-2/3 rounded-2xl" />
                <Skeleton className="ml-auto h-14 w-1/2 rounded-2xl" />
                <Skeleton className="h-16 w-2/3 rounded-2xl" />
              </div>
            </div>
          ) : (
            <>
              {/* Thread header */}
              <div className="border-b border-ink-100 px-5 py-4">
                <div className="flex items-start gap-3">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="shrink-0 lg:hidden"
                    onClick={() => {
                      setSelectedId(null)
                      setTicket(null)
                    }}
                    aria-label="Back to ticket list"
                  >
                    <ChevronLeft className="h-5 w-5" />
                  </Button>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="min-w-0 truncate font-display text-base font-bold text-ink-900">{ticket.subject}</h3>
                      <StatusBadge value={ticket.status} map={TICKET_STATUS_MAP} />
                    </div>
                    <p className="mt-1 truncate text-xs text-ink-500">
                      {ticket.user?.full_name || 'Unknown'} · {ticket.user?.email || '—'} · opened {timeAgo(ticket.created_at)}
                    </p>
                  </div>
                  <Select
                    value={ticket.status}
                    onChange={(e) => handleStatusChange(e.target.value)}
                    options={TICKET_STATUSES}
                    aria-label="Ticket status"
                    className="h-9 w-40 shrink-0 text-sm"
                  />
                </div>
              </div>

              {/* Messages */}
              <div ref={threadRef} className="flex-1 space-y-4 overflow-y-auto bg-ink-50/50 p-5">
                {messages.length === 0 && (
                  <p className="py-6 text-center text-sm text-ink-400">No messages in this thread yet.</p>
                )}
                {messages.map((m) => {
                  const staff = !!m.is_staff
                  return (
                    <div key={m.id} className={cn('flex items-end gap-2', staff ? 'justify-end' : 'justify-start')}>
                      {!staff && (
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-ink-200 text-[11px] font-bold text-ink-600">
                          {initials(m.sender?.full_name)}
                        </span>
                      )}
                      <div
                        className={cn(
                          'max-w-[85%] rounded-2xl px-4 py-3 text-sm sm:max-w-[75%]',
                          staff
                            ? 'rounded-br-sm bg-admin-softer text-ink-800 ring-1 ring-admin/25'
                            : 'rounded-bl-sm bg-white text-ink-800 shadow-soft'
                        )}
                      >
                        <p className="mb-1 flex items-center gap-2 text-[11px] font-bold text-ink-500">
                          {staff ? 'You (Support)' : m.sender?.full_name || 'Customer'}
                          <span className="font-medium normal-case text-ink-400">{timeAgo(m.created_at)}</span>
                        </p>
                        <p className="whitespace-pre-wrap leading-relaxed">{m.message}</p>
                        {m.attachment_url && (
                          <a href={m.attachment_url} target="_blank" rel="noreferrer" className="mt-2 block">
                            <img
                              src={m.attachment_url}
                              alt="Attachment"
                              className="max-h-48 rounded-xl border border-ink-200 object-cover"
                            />
                          </a>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>

              {/* Reply box */}
              <div className="border-t border-ink-100 p-4">
                {pendingAttachment && (
                  <div className="mb-2 flex items-center gap-2 rounded-xl bg-ink-50 px-3 py-2">
                    <ImageIcon className="h-4 w-4 text-ink-400" />
                    <span className="flex-1 truncate text-xs text-ink-500">{pendingAttachment.name}</span>
                    <button type="button" onClick={() => setPendingAttachment(null)} className="text-ink-400 hover:text-red-500" aria-label="Remove attachment">
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
                <Textarea
                  rows={3}
                  value={reply}
                  onChange={(e) => setReply(e.target.value)}
                  placeholder="Write your reply… (Enter to send, Shift+Enter for a new line)"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault()
                      handleSend()
                    }
                  }}
                />
                <div className="mt-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <label
                      className="flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-ink-500 transition hover:text-admin"
                      title="Attach an image (stored in the chat-attachments bucket)"
                    >
                      <Paperclip className="h-3.5 w-3.5" /> Attach image
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => setPendingAttachment(e.target.files?.[0] || null)}
                      />
                    </label>
                    <p className="flex items-center gap-1.5 text-[11px] text-ink-400">
                      <MessageSquare className="h-3.5 w-3.5" /> Replies appear to the customer instantly.
                    </p>
                  </div>
                  <Button onClick={handleSend} loading={sending || uploadingAttachment} disabled={!reply.trim() && !pendingAttachment}>
                    {!sending && <Send className="h-4 w-4" />} Send
                  </Button>
                </div>
              </div>
            </>
          )}
        </Card>
      </div>
    </>
  )
}
