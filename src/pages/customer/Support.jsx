import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowLeft, Clock, MessageSquare, Package, Paperclip, Plus, Send, Ticket, X, XCircle,
} from 'lucide-react'
import {
  Badge, Button, Card, ConfirmDialog, EmptyState, Field, Input, Modal, PageHeader,
  Select, Skeleton, StatusBadge, Textarea,
} from '../../components/ui'
import {
  ChatAttachment,
  PendingAttachmentChip,
  TypingDots,
} from '../../components/support'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { CHAT_ATTACHMENT_ACCEPT, shopService } from '../../services/shopService'
import { cn, formatDate, formatPrice, initials, timeAgo } from '../../utils/format'
import { ORDER_STATUS_MAP, TICKET_CATEGORIES, TICKET_STATUS_MAP } from '../../constants'

const DOT_COLORS = {
  blue: 'bg-sky-500',
  yellow: 'bg-amber-500',
  green: 'bg-emerald-500',
  gray: 'bg-ink-300',
}

const EMPTY_TICKET = { subject: '', category: '', message: '', orderId: '' }

export default function Support() {
  const { user } = useAuth()
  const toast = useToast()

  const [tickets, setTickets] = useState([])
  const [listLoading, setListLoading] = useState(true)
  const [selectedId, setSelectedId] = useState(null)

  const [thread, setThread] = useState(null)
  const [threadLoading, setThreadLoading] = useState(false)

  const [showNewModal, setShowNewModal] = useState(false)
  const [ticketForm, setTicketForm] = useState(EMPTY_TICKET)
  const [ticketErrors, setTicketErrors] = useState({})
  const [creating, setCreating] = useState(false)

  // Order picker (hint view) for linking a ticket to one of my orders
  const [myOrders, setMyOrders] = useState([])
  const [ordersLoading, setOrdersLoading] = useState(false)

  const [reply, setReply] = useState('')
  const [sending, setSending] = useState(false)
  const [pendingAttachment, setPendingAttachment] = useState(null)
  const [uploadingAttachment, setUploadingAttachment] = useState(false)

  const [closeConfirm, setCloseConfirm] = useState(false)
  const [closing, setClosing] = useState(false)

  const endRef = useRef(null)

  const loadTickets = async () => {
    setListLoading(true)
    const res = await shopService.listMyTickets(user.id)
    setTickets(res.data || [])
    if (res.error) toast.error(res.error)
    setListLoading(false)
  }

  useEffect(() => {
    if (!user?.id) return
    loadTickets()
  }, [user?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!selectedId) {
      setThread(null)
      return
    }
    let mounted = true
    setThreadLoading(true)
    shopService.getTicketWithMessages(selectedId).then((res) => {
      if (!mounted) return
      if (res.error) {
        toast.error(res.error)
        setThread(null)
      } else {
        setThread(res.data)
      }
      setThreadLoading(false)
    })
    return () => {
      mounted = false
    }
  }, [selectedId]) // eslint-disable-line react-hooks/exhaustive-deps

  // LIVE CHAT — poll the thread every 4s so admin replies appear instantly
  useEffect(() => {
    if (!selectedId || !thread || thread.status === 'closed') return
    const timer = setInterval(async () => {
      const res = await shopService.getTicketWithMessages(selectedId)
      if (res.data) {
        setThread((prev) => {
          const prevCount = prev?.messages?.length || 0
          const nextCount = res.data.messages?.length || 0
          if (nextCount !== prevCount || res.data.status !== prev?.status || res.data.assigned_to !== prev?.assigned_to) return res.data
          return prev // keep state identity — avoids re-render churn
        })
      }
    }, 4000)
    return () => clearInterval(timer)
  }, [selectedId, thread?.status, thread?.messages?.length]) // eslint-disable-line react-hooks/exhaustive-deps

  // Scroll conversation to the bottom when messages change
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'nearest' })
  }, [thread?.messages?.length, threadLoading])

  const openNewModal = async () => {
    setTicketForm(EMPTY_TICKET)
    setTicketErrors({})
    setShowNewModal(true)
    setOrdersLoading(true)
    const res = await shopService.listMyOrders(user.id, { perPage: 20 })
    setMyOrders(res.items || [])
    setOrdersLoading(false)
  }

  const createTicket = async (e) => {
    e.preventDefault()
    const errors = {
      subject: ticketForm.subject.trim() ? null : 'A short subject is required.',
      category: ticketForm.category ? null : 'Pick the category that fits best.',
      message:
        ticketForm.message.trim().length >= 10
          ? null
          : 'Please describe your issue (at least 10 characters).',
    }
    setTicketErrors(errors)
    if (Object.values(errors).some(Boolean)) return

    setCreating(true)
    const res = await shopService.createTicket({
      userId: user.id,
      subject: ticketForm.subject.trim(),
      category: ticketForm.category,
      message: ticketForm.message.trim(),
      orderId: ticketForm.orderId || null,
    })
    setCreating(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success('Ticket created', 'Our support team will reply shortly.')
    setShowNewModal(false)
    await loadTickets()
    setSelectedId(res.data.id)
  }

  const sendReply = async (e) => {
    e.preventDefault()
    const msg = reply.trim()
    if ((!msg && !pendingAttachment) || !selectedId || thread?.status === 'closed') return
    setSending(true)
    let attachmentUrl = null
    if (pendingAttachment) {
      setUploadingAttachment(true)
      const upRes = await shopService.uploadChatAttachment(user.id, pendingAttachment)
      setUploadingAttachment(false)
      if (upRes.error) {
        setSending(false)
        toast.error(upRes.error)
        return
      }
      attachmentUrl = upRes.data
    }
    const res = await shopService.replyToTicket({
      ticketId: selectedId,
      userId: user.id,
      message: msg || '(attachment)',
      isStaff: false,
      attachmentUrl,
    })
    setSending(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    setThread((prev) =>
      prev
        ? { ...prev, messages: [...(prev.messages || []), { ...res.data, sender: { full_name: 'You' } }] }
        : prev
    )
    setReply('')
    setPendingAttachment(null)
  }

  const closeTicket = async () => {
    if (!selectedId) return
    setClosing(true)
    const res = await shopService.closeTicket(selectedId)
    setClosing(false)
    setCloseConfirm(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success('Ticket closed')
    loadTickets()
    const refreshed = await shopService.getTicketWithMessages(selectedId)
    if (!refreshed.error) setThread(refreshed.data)
  }

  const ticketList = (
    <Card className="flex h-fit flex-col overflow-hidden">
      <div className="border-b border-ink-100 p-4">
        <Button size="sm" fullWidth onClick={openNewModal}>
          <Plus className="h-4 w-4" /> New ticket
        </Button>
      </div>
      <div className="max-h-[480px] overflow-y-auto">
        {listLoading ? (
          <div className="space-y-3 p-4">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-12 w-full rounded-xl" />
            ))}
          </div>
        ) : tickets.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={MessageSquare}
              title="No conversations yet"
              description="Start a ticket and our team will get back to you quickly."
              className="py-8"
            />
          </div>
        ) : (
          <ul className="divide-y divide-ink-100">
            {tickets.map((t) => {
              const status = TICKET_STATUS_MAP[t.status]
              return (
                <li key={t.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedId(t.id)}
                    className={cn(
                      'flex w-full flex-col gap-1 px-4 py-3 text-left transition-colors',
                      selectedId === t.id
                        ? 'bg-customer-softer/70 ring-1 ring-inset ring-customer'
                        : 'hover:bg-ink-50'
                    )}
                  >
                    <span className="flex items-center gap-2">
                      <span className={cn('h-2 w-2 shrink-0 rounded-full', DOT_COLORS[status?.color] || 'bg-ink-300')} />
                      <span className="min-w-0 flex-1 truncate text-sm font-bold text-ink-800">{t.subject}</span>
                    </span>
                    <span className="flex items-center justify-between gap-2 pl-4">
                      <span className="truncate text-[11px] text-ink-400">{timeAgo(t.created_at)}</span>
                      <Badge color="gray" className="!px-2 !py-0 !text-[10px]">{t.category}</Badge>
                    </span>
                    {t.order?.order_number && (
                      <span className="ml-4 inline-flex w-fit items-center gap-1 rounded-full bg-customer-softer px-2 py-0.5 text-[10px] font-bold text-customer-dark">
                        <Package className="h-3 w-3" /> {t.order.order_number}
                      </span>
                    )}
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </Card>
  )

  const threadPane = (
    <Card className="flex min-h-[540px] flex-col overflow-hidden">
      {!selectedId ? (
        <div className="flex flex-1 items-center justify-center">
          <EmptyState
            icon={Ticket}
            title="Select a conversation"
            description="Pick a ticket on the left, or create a new one — we typically reply within a few hours."
            className="py-10"
          />
        </div>
      ) : threadLoading ? (
        <div className="space-y-3 p-5">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className={cn('h-14 w-2/3 rounded-2xl', i % 2 && 'ml-auto')} />
          ))}
        </div>
      ) : !thread ? (
        <div className="flex flex-1 items-center justify-center">
          <EmptyState icon={XCircle} title="Could not load this conversation" />
        </div>
      ) : (
        <>
          {/* Thread header */}
          <div className="flex flex-wrap items-center gap-2 border-b border-ink-100 px-5 py-4">
            <button
              type="button"
              onClick={() => setSelectedId(null)}
              className="rounded-lg p-1.5 text-ink-500 hover:bg-ink-100 lg:hidden"
              aria-label="Back to ticket list"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold text-ink-900">{thread.subject}</p>
              <p className="mt-0.5 text-xs text-ink-400">
                {thread.category} · opened {timeAgo(thread.created_at)}
              </p>
              {thread.assignee?.full_name ? (
                <span className="mt-1.5 inline-flex items-center gap-1.5 rounded-full bg-customer-softer px-2 py-0.5 text-[10px] font-bold text-customer-dark">
                  <span className="flex h-4 w-4 items-center justify-center rounded-full bg-customer text-[8px] font-extrabold text-white">
                    {initials(thread.assignee.full_name)}
                  </span>
                  Served by {thread.assignee.full_name}
                </span>
              ) : (
                <span className="mt-1.5 inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-600 ring-1 ring-amber-200">
                  <Clock className="h-3 w-3" /> Connecting you to an agent…
                </span>
              )}
            </div>
            <StatusBadge value={thread.status} map={TICKET_STATUS_MAP} />
            {thread.status !== 'closed' && (
              <Button size="xs" variant="outline" onClick={() => setCloseConfirm(true)}>
                Close ticket
              </Button>
            )}
          </div>

          {/* Linked order hint card */}
          {thread.order?.id && (
            <Link
              to={`/account/orders/${thread.order.id}`}
              className="animate-slide-down flex items-center gap-3 border-b border-ink-100 bg-customer-softer/60 px-5 py-3 transition-colors hover:bg-customer-softer"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-customer text-white">
                <Package className="h-4 w-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold uppercase tracking-wide text-customer-dark">Related order</p>
                <p className="truncate text-sm font-bold text-ink-800">
                  {thread.order.order_number} · {formatPrice(thread.order.total)}
                  <span className="font-normal text-ink-400"> · placed {formatDate(thread.order.created_at)}</span>
                </p>
              </div>
              <StatusBadge value={thread.order.status} map={ORDER_STATUS_MAP} />
            </Link>
          )}

          {/* Messages */}
          <div className="flex-1 space-y-4 overflow-y-auto bg-ink-50/60 px-5 py-4">
            {(thread.messages || []).map((m, i) => {
              const mine = !m.is_staff
              return (
                <div
                  key={m.id}
                  className={cn('animate-pop-in flex', mine ? 'justify-end' : 'justify-start')}
                  style={{ animationDelay: `${Math.min(i * 30, 240)}ms` }}
                >
                  <div className="max-w-[85%] sm:max-w-[70%]">
                    {!mine && (
                      <p className="mb-1 flex items-center gap-1.5 text-xs font-bold text-ink-500">
                        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-customer-softer text-[9px] font-bold text-customer-dark">
                          {initials(m.sender?.full_name || 'ST')}
                        </span>
                        {m.sender?.full_name || 'Support team'}
                      </p>
                    )}
                    <div
                      className={cn(
                        'rounded-2xl px-4 py-2.5 text-sm leading-relaxed shadow-sm',
                        mine
                          ? 'rounded-br-sm bg-customer text-white'
                          : 'rounded-bl-sm border border-ink-100 bg-white text-ink-800'
                      )}
                    >
                      <p className="whitespace-pre-wrap break-words leading-relaxed">{m.message}</p>
                      {m.attachment_url && <ChatAttachment url={m.attachment_url} mine={mine} />}
                    </div>
                    <p className={cn('mt-1 text-[11px] text-ink-400', mine && 'text-right')}>
                      {timeAgo(m.created_at)}
                    </p>
                  </div>
                </div>
              )
            })}
              {(sending || uploadingAttachment) && (
                <div className="flex justify-end"><TypingDots mine /></div>
              )}
              <div ref={endRef} />
          </div>

          {/* Reply box */}
          <div className="border-t border-ink-100 p-4">
            {thread.status === 'closed' ? (
              <p className="rounded-xl bg-ink-50 px-4 py-3 text-center text-sm text-ink-500">
                This conversation is closed. Need more help? Open a new ticket.
              </p>
            ) : (
              <form onSubmit={sendReply} className="space-y-2">
                {pendingAttachment && (
                  <PendingAttachmentChip
                    file={pendingAttachment}
                    uploading={uploadingAttachment}
                    onRemove={() => setPendingAttachment(null)}
                  />
                )}
                <div className="flex items-center gap-2">
                  <label
                    className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-ink-200 text-ink-500 transition hover:border-customer hover:text-customer"
                    title="Attach a file — images, PDF, Word, Excel, CSV, TXT or ZIP (up to 10 MB)"
                  >
                    <Paperclip className="h-4 w-4" />
                    <input
                      type="file"
                      accept={CHAT_ATTACHMENT_ACCEPT}
                      className="hidden"
                      onChange={(e) => setPendingAttachment(e.target.files?.[0] || null)}
                    />
                  </label>
                  <Input
                    value={reply}
                    onChange={(e) => setReply(e.target.value)}
                    placeholder="Type your reply, or attach a file…"
                  />
                  <Button type="submit" loading={sending || uploadingAttachment} disabled={(!reply.trim() && !pendingAttachment)} aria-label="Send reply">
                    <Send className="h-4 w-4" />
                  </Button>
                </div>
              </form>
            )}
          </div>
        </>
      )}
    </Card>
  )

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Support Center"
        description="Conversations with the MT Aura support team."
      />

      {/* Mobile: list OR thread; Desktop: both panes */}
      <div className="grid gap-6 lg:grid-cols-[320px,1fr]">
        <div className={cn('lg:block', selectedId ? 'hidden' : 'block')}>{ticketList}</div>
        <div className={cn('lg:block', selectedId ? 'block' : 'hidden')}>{threadPane}</div>
      </div>

      {/* New ticket modal */}
      {showNewModal && (
        <Modal
          open
          title="New support ticket"
          description="Tell us what went wrong and we will sort it out."
          onClose={() => setShowNewModal(false)}
        >
          <form onSubmit={createTicket} className="space-y-4">
            <Field label="Subject" required error={ticketErrors.subject}>
              <Input
                value={ticketForm.subject}
                onChange={(e) => setTicketForm((f) => ({ ...f, subject: e.target.value }))}
                placeholder="e.g. Order #PO-MT-1001 arrived damaged"
                maxLength={120}
              />
            </Field>
            <Field label="Category" required error={ticketErrors.category}>
              <Select
                value={ticketForm.category}
                onChange={(e) => setTicketForm((f) => ({ ...f, category: e.target.value }))}
                options={TICKET_CATEGORIES.map((c) => ({ value: c, label: c }))}
                placeholder="Select a category"
                error={ticketErrors.category}
              />
            </Field>

            {/* Order selector — hint view of recent orders */}
            <Field
              label="Related order (optional)"
              hint="Pick the order this issue is about so support can see its full details instantly."
            >
              {ordersLoading ? (
                <div className="space-y-2">
                  <Skeleton className="h-14 w-full rounded-xl" />
                  <Skeleton className="h-14 w-full rounded-xl" />
                </div>
              ) : myOrders.length === 0 ? (
                <p className="rounded-xl bg-ink-50 px-3 py-2.5 text-xs text-ink-400">
                  You have no orders yet — skip this step.
                </p>
              ) : (
                <div className="max-h-44 space-y-2 overflow-y-auto rounded-xl bg-ink-50/60 p-2">
                  <button
                    type="button"
                    onClick={() => setTicketForm((f) => ({ ...f, orderId: '' }))}
                    className={cn(
                      'flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-semibold transition-all',
                      !ticketForm.orderId
                        ? 'bg-white text-customer-dark ring-1 ring-customer'
                        : 'text-ink-500 hover:bg-white/70'
                    )}
                  >
                    <X className="h-3.5 w-3.5" /> Not about a specific order
                  </button>
                  {myOrders.map((o) => (
                    <button
                      key={o.id}
                      type="button"
                      onClick={() => setTicketForm((f) => ({ ...f, orderId: o.id }))}
                      className={cn(
                        'flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left transition-all',
                        ticketForm.orderId === o.id
                          ? 'bg-white ring-1 ring-customer'
                          : 'hover:bg-white/70'
                      )}
                    >
                      <span
                        className={cn(
                          'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg',
                          ticketForm.orderId === o.id ? 'bg-customer text-white' : 'bg-ink-100 text-ink-400'
                        )}
                      >
                        <Package className="h-4 w-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-bold text-ink-800">{o.order_number}</span>
                        <span className="block text-[11px] text-ink-400">
                          {formatDate(o.created_at)} · {o.items?.[0]?.count ?? 0} item(s)
                        </span>
                      </span>
                      <span className="shrink-0 text-xs font-bold text-ink-800">{formatPrice(o.total)}</span>
                      <StatusBadge value={o.status} map={ORDER_STATUS_MAP} />
                    </button>
                  ))}
                </div>
              )}
            </Field>
            <Field label="Message" required error={ticketErrors.message}>
              <Textarea
                rows={5}
                value={ticketForm.message}
                onChange={(e) => setTicketForm((f) => ({ ...f, message: e.target.value }))}
                placeholder="Describe the issue, include order numbers and any details that help us help you…"
              />
            </Field>
            <div className="flex justify-end gap-2 pt-1">
              <Button variant="outline" onClick={() => setShowNewModal(false)} disabled={creating}>
                Cancel
              </Button>
              <Button type="submit" loading={creating}>
                Create ticket
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {/* Close ticket confirm */}
      <ConfirmDialog
        open={closeConfirm}
        onClose={() => setCloseConfirm(false)}
        onConfirm={closeTicket}
        loading={closing}
        title="Close this ticket?"
        message={
          thread
            ? `"${thread.subject}" will be closed. You can always open a new ticket if the issue comes back.`
            : ''
        }
        confirmText="Close ticket"
      />
    </div>
  )
}
