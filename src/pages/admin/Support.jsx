import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  BadgeCheck, Banknote, ChevronDown, ChevronLeft, ClipboardList, Copy, CreditCard, Gift,
  History, Home, Inbox, LifeBuoy, Link2, Mail, MessageSquare, Package, Paperclip,
  Phone, Search, Send, ShoppingBag, Sparkles, Truck, Unlink, UserPlus, Users, X, Zap,
} from 'lucide-react'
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
  Select,
  Skeleton,
  StatusBadge,
  Tabs,
  Textarea,
} from '../../components/ui'
import {
  ChatAttachment,
  PendingAttachmentChip,
  RefundDialog,
  ScriptManager,
  ScriptPanel,
  TypingDots,
  buildScriptVars,
  fillScriptVars,
  matchScriptScore,
} from '../../components/support'
import { adminService } from '../../services/adminService'
import { CHAT_ATTACHMENT_ACCEPT, shopService } from '../../services/shopService'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { cn, formatDateTime, formatPrice, initials, timeAgo } from '../../utils/format'
import {
  ORDER_FLOW, ORDER_STATUS_MAP, ORDER_STATUSES, PAYMENT_METHOD_MAP, PAYMENT_STATUSES,
  PAYMENT_STATUS_MAP, TICKET_STATUSES, TICKET_STATUS_MAP,
} from '../../constants'

const PER_PAGE = 25

const QUEUE_TABS = [
  { key: '', label: 'All' },
  { key: 'queue', label: 'Queue' },
  { key: 'mine', label: 'Mine' },
]

const DOT_COLORS = {
  blue: 'bg-sky-500',
  yellow: 'bg-amber-500',
  green: 'bg-emerald-500',
  gray: 'bg-ink-400',
}

const STEP_ICONS = {
  pending: ClipboardList,
  confirmed: BadgeCheck,
  processing: Package,
  shipped: Truck,
  delivered: Home,
}

const EMPTY_COUPON = { type: 'fixed', value: '', minSubtotal: '0', validDays: '14', note: '' }

// Fallback templates used when the script library has no match
// (e.g. before the support_chat_power_pack.sql migration is applied).
const FALLBACK_REFUND_SCRIPT = {
  id: 'fallback-refund',
  title: 'Refund initiated',
  body:
    'Good news, {customer_name} — I have initiated a refund of {amount} for order {order_number}. It is now with our refunds team and you will receive a confirmation as soon as it is completed. Thank you for your patience.',
}
const FALLBACK_COUPON_SCRIPT = {
  id: 'fallback-coupon',
  title: 'Goodwill coupon sent',
  body:
    'We are truly sorry about the experience, {customer_name}. As a goodwill gesture I have issued you a personal, single-use coupon: {coupon_code}. Apply it at checkout on your next order.',
}

/** Mini animated stepper used inside the order context panel. */
function MiniStepper({ status }) {
  const idx = ORDER_FLOW.indexOf(status)
  const percent = Math.max(0, Math.min(100, Math.round((idx / (ORDER_FLOW.length - 1)) * 100)))
  return (
    <div>
      <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-ink-100">
        <div
          className="animate-grow-width h-full rounded-full bg-gradient-to-r from-admin-dark via-admin to-indigo-400"
          style={{ '--grow-to': `${percent}%` }}
        />
      </div>
      <div className="mt-2 flex items-start justify-between">
        {ORDER_FLOW.map((s, i) => {
          const Icon = STEP_ICONS[s]
          const done = i < idx
          const current = i === idx
          return (
            <div key={s} className="flex flex-1 flex-col items-center gap-1">
              <span
                className={cn(
                  'flex h-6 w-6 items-center justify-center rounded-lg transition-all',
                  done && 'bg-admin text-white',
                  current && 'scale-110 bg-admin-dark text-white ring-2 ring-admin/30',
                  !done && !current && 'bg-ink-100 text-ink-400'
                )}
              >
                <Icon className="h-3 w-3" />
              </span>
              <span className={cn('text-[8px] font-bold leading-tight', current ? 'text-admin-dark' : done ? 'text-ink-600' : 'text-ink-400')}>
                {ORDER_STATUS_MAP[s]?.label}
              </span>
            </div>
          )
        })}
      </div>
    </div>
  )
}

/** Collapsible sub-section of the order panel — closed keeps the panel tiny. */
function PanelSection({ title, icon: Icon, iconClass = '', open, onToggle, badge, children }) {
  return (
    <div className="overflow-hidden rounded-xl border border-ink-100">
      <button
        type="button"
        onClick={onToggle}
        className="flex w-full items-center gap-2 bg-ink-50/70 px-3 py-2.5 text-left transition-colors hover:bg-ink-100/80"
      >
        {Icon && <Icon className={cn('h-3.5 w-3.5 shrink-0', iconClass)} />}
        <span className="min-w-0 flex-1 text-[10px] font-bold uppercase tracking-widest text-ink-500">{title}</span>
        {badge !== undefined && (
          <span className="shrink-0 rounded-full bg-white px-1.5 py-0.5 text-[9px] font-extrabold text-ink-500 ring-1 ring-ink-200">
            {badge}
          </span>
        )}
        <ChevronDown className={cn('h-3.5 w-3.5 shrink-0 text-ink-400 transition-transform duration-200', open && 'rotate-180')} />
      </button>
      {open && <div className="animate-slide-down space-y-2 border-t border-ink-100 bg-white p-3">{children}</div>}
    </div>
  )
}

/** Support inbox — queue + assignment + live order context + scripts. */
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

  // ── Order context state ────────────────────────────────────────────────
  const [orderCtx, setOrderCtx] = useState(null)
  const [orderHistory, setOrderHistory] = useState([])
  const [orderLoading, setOrderLoading] = useState(false)
  const [customerOrders, setCustomerOrders] = useState([])
  const [linking, setLinking] = useState(false)
  const [pendingStatus, setPendingStatus] = useState(null)
  const [pendingPayment, setPendingPayment] = useState(null)
  const [updatingStatus, setUpdatingStatus] = useState(false)
  const [tracking, setTracking] = useState({ carrier: '', number: '' })
  const [savingTracking, setSavingTracking] = useState(false)
  const [sections, setSections] = useState({ items: false, manage: true, history: false, contact: false })

  // ── Assignment state ───────────────────────────────────────────────────
  const [staff, setStaff] = useState([])
  const [assigning, setAssigning] = useState(false)

  // ── Coupon state ───────────────────────────────────────────────────────
  const [couponOpen, setCouponOpen] = useState(false)
  const [couponForm, setCouponForm] = useState(EMPTY_COUPON)
  const [issuingCoupon, setIssuingCoupon] = useState(false)
  const [issuedCoupons, setIssuedCoupons] = useState([])
  const [justIssued, setJustIssued] = useState(null)

  // ── Script library + refund state ──────────────────────────────────────
  const [scripts, setScripts] = useState([])
  const [scriptsLoading, setScriptsLoading] = useState(true)
  const [scriptsUnavailable, setScriptsUnavailable] = useState(false)
  const [scriptPanelOpen, setScriptPanelOpen] = useState(false)
  const [managerOpen, setManagerOpen] = useState(false)
  const [refundOpen, setRefundOpen] = useState(false)
  const [orderRefunds, setOrderRefunds] = useState([])
  const [dismissed, setDismissed] = useState([])
  const [lastIssued, setLastIssued] = useState(null) // { couponCode, refundAmount }

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 350)
    return () => clearTimeout(t)
  }, [search])

  // Staff directory for the assignment dropdown
  useEffect(() => {
    adminService.listStaff().then((res) => setStaff(res.data || []))
  }, [])

  const loadTickets = useCallback(
    async (nextPage, append = false) => {
      setLoading(true)
      const isStatusTab = !QUEUE_TABS.some((t) => t.key === tab)
      const res = await adminService.listTickets({
        page: nextPage,
        perPage: PER_PAGE,
        status: isStatusTab ? tab : '',
        assignment: tab,
        myId: user?.id,
        search: debounced,
      })
      setTickets((prev) => (append ? [...prev, ...(res.items || [])] : res.items || []))
      setPages(res.pages || 1)
      setTotal(res.total || 0)
      if (res.error) toast.error(res.error)
      setLoading(false)
    },
    [tab, debounced, toast, user?.id]
  )

  useEffect(() => {
    setPage(1)
    loadTickets(1)
  }, [tab, debounced]) // eslint-disable-line react-hooks/exhaustive-deps

  const loadOrderCtx = useCallback(async (orderId, silent = false) => {
    if (!silent) setOrderLoading(true)
    const res = await adminService.getOrderDetail(orderId)
    if (res.data) {
      setOrderCtx(res.data)
      setTracking({ carrier: res.data.carrier || '', number: res.data.tracking_number || '' })
      const h = await shopService.getOrderHistory(orderId)
      setOrderHistory(h.data || [])
    }
    if (!silent) setOrderLoading(false)
  }, [])

  const loadIssuedCoupons = useCallback(async (t) => {
    const res = await adminService.listSupportCoupons({ userId: t.user_id, ticketId: t.id })
    setIssuedCoupons(res.data || [])
  }, [])

  const loadOrderRefunds = useCallback(async (orderId) => {
    const res = await adminService.listOrderRefunds(orderId)
    setOrderRefunds(res.data || [])
  }, [])

  const loadScripts = useCallback(async () => {
    setScriptsLoading(true)
    const res = await adminService.listSupportScripts({ activeOnly: false })
    setScriptsLoading(false)
    if (res.error) {
      setScriptsUnavailable(true)
      return
    }
    setScriptsUnavailable(false)
    setScripts(res.data || [])
  }, [])

  useEffect(() => {
    loadScripts()
  }, [loadScripts])

  const loadThread = useCallback(
    async (ticketId) => {
      setThreadLoading(true)
      const res = await shopService.getTicketWithMessages(ticketId)
      setThreadLoading(false)
      if (res.error) {
        toast.error(res.error)
        return
      }
      setTicket(res.data)
      if (res.data.order?.id) {
        loadOrderCtx(res.data.order.id)
        loadIssuedCoupons(res.data)
        loadOrderRefunds(res.data.order.id)
      } else {
        setOrderCtx(null)
        setOrderHistory([])
        setIssuedCoupons([])
        setOrderRefunds([])
        // fetch that customer's orders so the agent can link one
        if (res.data.user_id) {
          const o = await adminService.getCustomerOrders(res.data.user_id, 20)
          setCustomerOrders(o.data || [])
        }
      }
    },
    [toast, loadOrderCtx, loadIssuedCoupons, loadOrderRefunds]
  )

  const selectTicket = (t) => {
    setSelectedId(t.id)
    setTicket(null)
    setReply('')
    setOrderCtx(null)
    setJustIssued(null)
    setOrderRefunds([])
    setScriptPanelOpen(false)
    setDismissed([])
    setLastIssued(null)
    setSections({ items: false, manage: true, history: false, contact: false })
    loadThread(t.id)
  }

  const syncTicketInList = (ticketId, patch) => {
    setTickets((prev) => prev.map((t) => (t.id === ticketId ? { ...t, ...patch } : t)))
  }

  const handleStatusChange = async (value) => {
    if (!ticket || value === ticket.status) return
    const res = await adminService.updateTicketStatus(ticket.id, value)
    if (res.error) {
      toast.error(res.error)
      return
    }
    setTicket((prev) => ({ ...prev, status: value }))
    syncTicketInList(ticket.id, { status: value })
    toast.success(`Ticket marked as "${TICKET_STATUS_MAP[value]?.label}".`)
  }

  // ── Chat assignment (queue → agent) ────────────────────────────────────
  const canManageAssignment =
    !!ticket &&
    (profile?.role === 'super_admin' || !ticket.assigned_to || ticket.assigned_to === user?.id)

  const handleAssign = async (assigneeId) => {
    if (!ticket) return
    setAssigning(true)
    const res = await adminService.assignTicket(ticket.id, assigneeId || null)
    setAssigning(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    const agent = staff.find((s) => s.id === assigneeId) || null
    setTicket((prev) => ({
      ...prev,
      assigned_to: assigneeId || null,
      assigned_at: res.data?.assigned_at || null,
      status: res.data?.status || prev.status,
      assignee: agent,
    }))
    syncTicketInList(ticket.id, {
      assigned_to: assigneeId || null,
      status: res.data?.status,
      assignee: agent,
    })
    toast.success(
      assigneeId
        ? `Chat assigned to ${agent?.full_name || 'the agent'} — they have been notified.`
        : 'Chat released back to the queue.'
    )
  }

  // LIVE CHAT — poll the open thread every 4s
  useEffect(() => {
    if (!selectedId || !ticket || ticket.status === 'closed') return
    const timer = setInterval(async () => {
      const res = await shopService.getTicketWithMessages(selectedId)
      if (res.data) {
        setTicket((prev) => {
          const prevCount = prev?.messages?.length || 0
          const nextCount = res.data.messages?.length || 0
          if (
            nextCount !== prevCount ||
            res.data.status !== prev?.status ||
            res.data.assigned_to !== prev?.assigned_to
          ) {
            return res.data
          }
          return prev
        })
      }
    }, 4000)
    return () => clearInterval(timer)
  }, [selectedId, ticket?.status, ticket?.messages?.length]) // eslint-disable-line react-hooks/exhaustive-deps

  // LIVE ORDER VIEW — poll the linked order every 10s
  useEffect(() => {
    if (!ticket?.order?.id) return
    const timer = setInterval(() => loadOrderCtx(ticket.order.id, true), 10000)
    return () => clearInterval(timer)
  }, [ticket?.order?.id, loadOrderCtx])

  const handleSend = async () => {
    const text = fillScriptVars(reply, scriptVars).trim()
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

  useEffect(() => {
    if (threadRef.current) {
      threadRef.current.scrollTop = threadRef.current.scrollHeight
    }
  }, [ticket?.messages?.length, threadLoading])

  // ── Order quick actions ────────────────────────────────────────────────
  const applyOrderStatus = async () => {
    if (!orderCtx || !pendingStatus) return
    setUpdatingStatus(true)
    const res = await adminService.updateOrderStatus(orderCtx.id, pendingStatus, user?.id)
    setUpdatingStatus(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success(`Order ${orderCtx.order_number} → "${ORDER_STATUS_MAP[pendingStatus]?.label}"`)
    setPendingStatus(null)
    loadOrderCtx(orderCtx.id)
  }

  const applyPaymentStatus = async () => {
    if (!orderCtx || !pendingPayment) return
    setUpdatingStatus(true)
    const res = await adminService.updatePaymentStatus(orderCtx.id, pendingPayment)
    setUpdatingStatus(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success(`Payment marked as "${PAYMENT_STATUS_MAP[pendingPayment]?.label}".`)
    setPendingPayment(null)
    loadOrderCtx(orderCtx.id)
  }

  const saveTracking = async () => {
    if (!orderCtx) return
    setSavingTracking(true)
    const res = await adminService.updateOrderTracking(orderCtx.id, {
      trackingNumber: tracking.number,
      carrier: tracking.carrier,
    })
    setSavingTracking(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success('Tracking saved — customer notified.')
    loadOrderCtx(orderCtx.id)
  }

  const linkOrder = async (orderId) => {
    if (!ticket) return
    setLinking(true)
    const res = await adminService.setTicketOrder(ticket.id, orderId)
    setLinking(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    setTicket((prev) => ({ ...prev, order: res.data.order }))
    syncTicketInList(ticket.id, { order: res.data.order })
    loadOrderCtx(orderId)
    toast.success('Order linked to this ticket.')
  }

  const unlinkOrder = async () => {
    if (!ticket) return
    setLinking(true)
    const res = await adminService.setTicketOrder(ticket.id, null)
    setLinking(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    setTicket((prev) => ({ ...prev, order: null }))
    setOrderCtx(null)
    setOrderHistory([])
    syncTicketInList(ticket.id, { order: null })
    toast.success('Order unlinked.')
  }

  // ── Coupons ────────────────────────────────────────────────────────────
  const openCouponModal = () => {
    setCouponForm(EMPTY_COUPON)
    setJustIssued(null)
    setCouponOpen(true)
  }

  const issueCoupon = async (e) => {
    e.preventDefault()
    if (!ticket || !orderCtx) return
    const value = Number(couponForm.value)
    if (!value || value <= 0) {
      toast.error('Enter a discount value greater than zero.')
      return
    }
    if (couponForm.type === 'percentage' && value > 100) {
      toast.error('Percentage cannot exceed 100.')
      return
    }
    setIssuingCoupon(true)
    const res = await adminService.issueSupportCoupon({
      userId: ticket.user_id,
      orderId: orderCtx.id,
      ticketId: ticket.id,
      createdBy: user?.id,
      discountType: couponForm.type,
      discountValue: value,
      minSubtotal: Number(couponForm.minSubtotal) || 0,
      validDays: Number(couponForm.validDays) || 14,
      note: couponForm.note.trim(),
    })
    setIssuingCoupon(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    setJustIssued(res.data)
    toast.success(`Coupon ${res.data.code} issued & customer notified.`)
    setLastIssued((prev) => ({ ...prev, couponCode: res.data.code }))
    applyScript(scriptFor('coupon'), { coupon_code: res.data.code, _coupon: res.data })
    toast.info('Coupon script loaded into your reply — review and send.')
    loadIssuedCoupons(ticket)
  }

  const messages = Array.isArray(ticket?.messages)
    ? [...ticket.messages].sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
    : []

  // ── Script intelligence: score the library against this conversation ───
  const activeScripts = scripts.filter((s) => s.is_active !== false)
  const contextText = [
    ticket?.subject,
    ticket?.category,
    ...messages.filter((m) => !m.is_staff).slice(-6).map((m) => m.message),
  ]
    .filter(Boolean)
    .join('\n')
    .toLowerCase()

  const rankedScripts = activeScripts
    .map((s) => ({ ...s, score: matchScriptScore(s, contextText) }))
    .sort((a, b) => b.score - a.score || (a.sort_order || 0) - (b.sort_order || 0))
  const suggested = rankedScripts.find((s) => s.score >= 2 && !dismissed.includes(s.id))

  /**
   * Live variables for THIS conversation — customer, order, payment, coupon…
   * used to preview scripts in the panel, to fill on insert and to sweep any
   * leftover placeholder right before sending.
   */
  const scriptVars = buildScriptVars({
    ticket,
    order: orderCtx,
    agent: profile,
    extra: {
      coupon_code: lastIssued?.couponCode || '',
      refund_amount: lastIssued?.refundAmount ? formatPrice(lastIssued.refundAmount) : '',
      amount: lastIssued?.refundAmount ? formatPrice(lastIssued.refundAmount) : '',
    },
  })

  /** Best matching library script for an event, with a safe fallback. */
  const scriptFor = (kind) => {
    if (kind === 'refund') {
      return (
        activeScripts.find(
          (s) =>
            s.category === 'Refund & returns' &&
            /refund/i.test(`${s.title} ${(s.trigger_keywords || []).join(' ')}`)
        ) ||
        activeScripts.find((s) => /refund/i.test(s.title)) ||
        FALLBACK_REFUND_SCRIPT
      )
    }
    return activeScripts.find((s) => s.category === 'Coupon') || FALLBACK_COUPON_SCRIPT
  }

  /** Fill a script's placeholders from this conversation and load it into the reply box. */
  const applyScript = (script, extraVars = {}) => {
    if (!script) return
    const vars = buildScriptVars({
      ticket,
      order: orderCtx,
      agent: profile,
      extra: {
        coupon_code: lastIssued?.couponCode || '',
        refund_amount: lastIssued?.refundAmount ? formatPrice(lastIssued.refundAmount) : '',
        amount: lastIssued?.refundAmount ? formatPrice(lastIssued.refundAmount) : '',
        ...extraVars,
      },
    })
    const text = fillScriptVars(script.body, vars)
    setReply((prev) => (prev.trim() ? `${text}\n\n${prev}` : text))
    if (script.id && !String(script.id).startsWith('fallback')) {
      adminService.bumpSupportScriptUsage(script.id)
    }
  }

  const handleScriptPick = (script) => {
    applyScript(script)
    setScriptPanelOpen(false)
    toast.info(`Script "${script.title}" inserted — details were filled automatically.`)
  }

  /** After a refund is issued, auto-load the refund script into the reply box. */
  const handleRefundIssued = (refund) => {
    setLastIssued((prev) => ({ ...prev, refundAmount: refund.amount }))
    applyScript(scriptFor('refund'), { refund_amount: formatPrice(refund.amount), amount: formatPrice(refund.amount) })
    toast.info('Refund script loaded into your reply — review and send.')
    if (orderCtx?.id) loadOrderRefunds(orderCtx.id)
  }

  const orderItems = orderCtx?.items || []
  const itemsCount = orderItems.reduce((n, it) => n + (Number(it.quantity) || 0), 0)
  const payment = Array.isArray(orderCtx?.payment) ? orderCtx.payment[0] : orderCtx?.payment
  const guestOrder = orderCtx?.placed_via === 'guest'
  const shipAddr = orderCtx?.shipping_address || {}

  const couponModal = (
    <Modal
      open={couponOpen}
      title="Issue a goodwill coupon"
      description={orderCtx ? `Personal single-use coupon for this customer · tied to ${orderCtx.order_number}` : ''}
      onClose={() => setCouponOpen(false)}
    >
      {justIssued ? (
        <div className="animate-pop-in space-y-4 text-center">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
            <Gift className="h-7 w-7" />
          </span>
          <p className="text-sm font-semibold text-ink-600">Coupon issued — the customer was notified in-app.</p>
          <div className="flex items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-admin/40 bg-admin-softer px-4 py-4">
            <span className="font-mono text-2xl font-extrabold tracking-widest text-admin-dark">{justIssued.code}</span>
            <Button
              size="xs"
              variant="outline"
              onClick={() => {
                navigator.clipboard?.writeText(justIssued.code)
                toast.success('Code copied')
              }}
            >
              <Copy className="h-3.5 w-3.5" /> Copy
            </Button>
          </div>
          <p className="text-xs text-ink-400">
            {justIssued.discount_type === 'percentage'
              ? `${justIssued.discount_value}% off`
              : `Rs ${justIssued.discount_value} off`}{' '}
            · min subtotal Rs {justIssued.min_subtotal} · expires {justIssued.expires_at?.slice(0, 10)}
          </p>
          <Button
            variant="outline"
            fullWidth
            onClick={() => {
              setJustIssued(null)
              setCouponForm(EMPTY_COUPON)
            }}
          >
            Issue another coupon
          </Button>
        </div>
      ) : (
        <form onSubmit={issueCoupon} className="space-y-4">
          <Field label="Discount type">
            <Select
              value={couponForm.type}
              onChange={(e) => setCouponForm((f) => ({ ...f, type: e.target.value }))}
              options={[
                { value: 'fixed', label: 'Fixed amount (PKR)' },
                { value: 'percentage', label: 'Percentage (%)' },
              ]}
            />
          </Field>
          <Field label={couponForm.type === 'fixed' ? 'Discount amount (PKR)' : 'Discount percentage (%)'} required>
            <Input
              type="number"
              min="1"
              value={couponForm.value}
              onChange={(e) => setCouponForm((f) => ({ ...f, value: e.target.value }))}
              placeholder={couponForm.type === 'fixed' ? 'e.g. 500' : 'e.g. 10'}
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Min subtotal (PKR)" hint="0 = no minimum">
              <Input
                type="number"
                min="0"
                value={couponForm.minSubtotal}
                onChange={(e) => setCouponForm((f) => ({ ...f, minSubtotal: e.target.value }))}
              />
            </Field>
            <Field label="Valid for (days)">
              <Input
                type="number"
                min="1"
                value={couponForm.validDays}
                onChange={(e) => setCouponForm((f) => ({ ...f, validDays: e.target.value }))}
              />
            </Field>
          </div>
          <Field label="Internal note (optional)">
            <Textarea
              rows={2}
              value={couponForm.note}
              onChange={(e) => setCouponForm((f) => ({ ...f, note: e.target.value }))}
              placeholder="Why this coupon was granted…"
            />
          </Field>
          <div className="flex justify-end gap-2 pt-1">
            <Button variant="outline" onClick={() => setCouponOpen(false)} disabled={issuingCoupon}>
              Cancel
            </Button>
            <Button type="submit" loading={issuingCoupon}>
              <Gift className="h-4 w-4" /> Issue coupon
            </Button>
          </div>
        </form>
      )}
    </Modal>
  )

  const orderPanel = (
    <Card className={cn('flex min-h-0 flex-col overflow-hidden', ticket && 'h-full')}>
      {!ticket ? null : orderLoading && !orderCtx ? (
        <div className="space-y-3 p-5">
          <Skeleton className="h-6 w-2/3" />
          <Skeleton className="h-20 w-full rounded-xl" />
          <Skeleton className="h-24 w-full rounded-xl" />
        </div>
      ) : !orderCtx ? (
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-5">
          <div className="flex items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-admin-softer text-admin">
              <Link2 className="h-4 w-4" />
            </span>
            <div>
              <h3 className="font-display text-sm font-bold text-ink-900">Link an order</h3>
              <p className="text-xs text-ink-400">Attach the order this conversation is about.</p>
            </div>
          </div>
          {customerOrders.length === 0 ? (
            <p className="mt-4 rounded-xl bg-ink-50 px-3 py-3 text-xs text-ink-400">
              This customer has no orders yet.
            </p>
          ) : (
            <div className="mt-4 max-h-64 space-y-2 overflow-y-auto">
              {customerOrders.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  disabled={linking}
                  onClick={() => linkOrder(o.id)}
                  className="flex w-full items-center gap-3 rounded-xl border border-ink-100 px-3 py-2.5 text-left transition-all hover:border-admin/50 hover:bg-admin-softer/60"
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-ink-100 text-ink-500">
                    <ShoppingBag className="h-4 w-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-bold text-ink-800">{o.order_number}</span>
                    <span className="block text-[11px] text-ink-400">{formatDateTime(o.created_at)}</span>
                  </span>
                  <span className="shrink-0 text-xs font-bold text-ink-900">{formatPrice(o.total)}</span>
                  <StatusBadge value={o.status} map={ORDER_STATUS_MAP} />
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col">
          {/* Compact header — number, total, actions */}
          <div className="border-b border-ink-100 bg-admin-softer/60 px-4 py-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-admin-dark">
                  <span className="relative flex h-1.5 w-1.5">
                    <span className="animate-ping-slow absolute h-1.5 w-1.5 rounded-full bg-admin" />
                    <span className="h-1.5 w-1.5 rounded-full bg-admin" />
                  </span>
                  Live order view
                </p>
                <p className="mt-0.5 truncate font-display text-sm font-extrabold text-ink-900">
                  {orderCtx.order_number}
                </p>
              </div>
              <div className="flex items-center gap-1">
                <Link
                  to={profile?.role === 'super_admin' ? '/super-admin/orders' : `/admin/orders/${orderCtx.id}`}
                  className="rounded-lg p-1.5 text-ink-400 transition hover:bg-white hover:text-admin"
                  title="Open full order page"
                >
                  <Package className="h-4 w-4" />
                </Link>
                <button
                  type="button"
                  onClick={unlinkOrder}
                  disabled={linking}
                  className="rounded-lg p-1.5 text-ink-400 transition hover:bg-white hover:text-red-500"
                  title="Unlink order from ticket"
                >
                  <Unlink className="h-4 w-4" />
                </button>
              </div>
            </div>
            {/* Always-visible summary line */}
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <span className="rounded-lg bg-admin px-2 py-1 text-[11px] font-extrabold text-white shadow-pop">
                {formatPrice(orderCtx.total)}
              </span>
              <span className="rounded-lg bg-white px-2 py-1 text-[10px] font-bold text-ink-600 ring-1 ring-ink-200">
                {itemsCount || orderItems.length} item(s)
              </span>
              {guestOrder && (
                <span className="rounded-lg bg-amber-50 px-2 py-1 text-[10px] font-bold text-amber-700 ring-1 ring-amber-200">
                  Guest order
                </span>
              )}
              <span className="ml-auto text-[10px] text-ink-400">{formatDateTime(orderCtx.created_at)}</span>
            </div>
          </div>

          <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto p-3">
            {/* Status + mini stepper — always visible */}
            <div className="rounded-xl bg-ink-50 p-3">
              <div className="mb-2.5 flex flex-wrap items-center gap-1.5">
                <StatusBadge value={orderCtx.status} map={ORDER_STATUS_MAP} />
                <StatusBadge value={orderCtx.payment_status} map={PAYMENT_STATUS_MAP} />
                {payment && (
                  <Badge color="gray" className="!text-[9px]">
                    {PAYMENT_METHOD_MAP[payment.method] || payment.method}
                  </Badge>
                )}
              </div>
              {orderCtx.status !== 'cancelled' ? (
                <MiniStepper status={orderCtx.status} />
              ) : (
                <p className="text-xs font-bold text-red-500">Order was cancelled.</p>
              )}
            </div>

            {/* Items & totals — collapsed by default */}
            <PanelSection
              title="Items & totals"
              icon={ShoppingBag}
              iconClass="text-admin"
              open={sections.items}
              badge={`${orderItems.length}`}
              onToggle={() => setSections((s) => ({ ...s, items: !s.items }))}
            >
              <ul className="space-y-1.5">
                {orderItems.map((it) => (
                  <li key={it.id} className="flex items-center gap-2 rounded-lg bg-ink-50 px-2.5 py-2">
                    {it.product?.images?.[0] ? (
                      <img src={it.product.images[0]} alt="" className="h-8 w-8 rounded-md object-cover" />
                    ) : (
                      <span className="flex h-8 w-8 items-center justify-center rounded-md bg-ink-100 text-ink-400">
                        <Package className="h-3.5 w-3.5" />
                      </span>
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-semibold text-ink-700">{it.product_name}</span>
                      {it.variant_label && <span className="block truncate text-[10px] text-ink-400">{it.variant_label}</span>}
                    </span>
                    <span className="shrink-0 text-[11px] text-ink-400">×{it.quantity}</span>
                    <span className="shrink-0 text-xs font-bold text-ink-900">{formatPrice(it.subtotal)}</span>
                  </li>
                ))}
              </ul>
              <dl className="mt-2 space-y-1 rounded-lg bg-ink-50 px-2.5 py-2 text-xs">
                <div className="flex justify-between text-ink-500">
                  <dt>Subtotal</dt>
                  <dd>{formatPrice(orderCtx.subtotal)}</dd>
                </div>
                <div className="flex justify-between text-ink-500">
                  <dt>Shipping</dt>
                  <dd>{Number(orderCtx.shipping_fee) === 0 ? 'FREE' : formatPrice(orderCtx.shipping_fee)}</dd>
                </div>
                {Number(orderCtx.discount) > 0 && (
                  <div className="flex justify-between text-emerald-600">
                    <dt>Discount {orderCtx.promo_code ? `(${orderCtx.promo_code})` : ''}</dt>
                    <dd>−{formatPrice(orderCtx.discount)}</dd>
                  </div>
                )}
                <div className="flex justify-between border-t border-ink-200 pt-1 font-bold text-ink-900">
                  <dt>Total</dt>
                  <dd className="text-admin-dark">{formatPrice(orderCtx.total)}</dd>
                </div>
              </dl>
            </PanelSection>

            {/* Manage order — open by default */}
            <PanelSection
              title="Manage order"
              icon={Zap}
              iconClass="text-emerald-500"
              open={sections.manage}
              onToggle={() => setSections((s) => ({ ...s, manage: !s.manage }))}
            >
              <div className="grid grid-cols-2 gap-1.5">
                {ORDER_STATUSES.map((s) => (
                  <button
                    key={s.value}
                    type="button"
                    disabled={s.value === orderCtx.status}
                    onClick={() => setPendingStatus(s.value)}
                    className={cn(
                      'rounded-lg border px-2 py-1.5 text-[11px] font-bold transition-all',
                      s.value === orderCtx.status
                        ? 'border-admin bg-admin text-white'
                        : 'border-ink-200 text-ink-600 hover:border-admin hover:bg-admin-softer hover:text-admin-dark'
                    )}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
              {orderCtx.payment_status !== 'paid' && (
                <Button size="xs" variant="outline" fullWidth onClick={() => setPendingPayment('paid')}>
                  <CreditCard className="h-3.5 w-3.5" /> Mark payment as paid
                </Button>
              )}
              <div className="flex gap-1.5">
                <Input
                  value={tracking.carrier}
                  onChange={(e) => setTracking((t) => ({ ...t, carrier: e.target.value }))}
                  placeholder="Carrier"
                  className="!text-xs"
                />
                <Input
                  value={tracking.number}
                  onChange={(e) => setTracking((t) => ({ ...t, number: e.target.value }))}
                  placeholder="Tracking #"
                  className="!text-xs"
                />
              </div>
              <Button
                size="xs"
                variant="outline"
                fullWidth
                loading={savingTracking}
                onClick={saveTracking}
                disabled={
                  !tracking.number.trim() ||
                  (tracking.carrier === (orderCtx.carrier || '') && tracking.number === (orderCtx.tracking_number || ''))
                }
              >
                <Truck className="h-3.5 w-3.5" /> Save tracking & notify
              </Button>
              <Button size="xs" fullWidth onClick={openCouponModal} className="!bg-emerald-600 hover:!bg-emerald-700">
                <Gift className="h-3.5 w-3.5" /> Issue coupon for this order
              </Button>
              <Button
                size="xs"
                variant="outline"
                fullWidth
                onClick={() => setRefundOpen(true)}
                className="!border-teal-300 !text-teal-700 hover:!bg-teal-50"
              >
                <Banknote className="h-3.5 w-3.5" /> Issue refund for this order
              </Button>
            </PanelSection>

            {/* History — tracking, coupons, refunds */}
            <PanelSection
              title="History"
              icon={History}
              iconClass="text-indigo-400"
              open={sections.history}
              badge={[orderHistory.length, issuedCoupons.length, orderRefunds.length].reduce((a, b) => a + b, 0) || ''}
              onToggle={() => setSections((s) => ({ ...s, history: !s.history }))}
            >
              {orderHistory.length > 0 && (
                <div>
                  <p className="mb-1.5 text-[9px] font-bold uppercase tracking-widest text-ink-400">Tracking</p>
                  <ol className="ml-1 space-y-2.5 border-l-2 border-ink-100">
                    {orderHistory.map((h, i) => (
                      <li key={h.id} className="relative flex items-start gap-2 pl-4">
                        <span
                          className={cn(
                            'absolute -left-[6px] mt-1 h-2.5 w-2.5 rounded-full ring-4 ring-white',
                            i === orderHistory.length - 1 ? 'bg-admin' : 'bg-admin/40'
                          )}
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-ink-700">
                            {ORDER_STATUS_MAP[h.status]?.label || h.status}
                          </p>
                          <p className="text-[10px] text-ink-400">{formatDateTime(h.created_at)}</p>
                          {h.note && <p className="text-[10px] text-ink-500">{h.note}</p>}
                        </div>
                      </li>
                    ))}
                  </ol>
                </div>
              )}

              <div>
                <p className="mb-1.5 text-[9px] font-bold uppercase tracking-widest text-ink-400">
                  Coupons issued here ({issuedCoupons.length})
                </p>
                {issuedCoupons.length === 0 ? (
                  <p className="rounded-lg bg-ink-50 px-2.5 py-1.5 text-[11px] text-ink-400">None yet.</p>
                ) : (
                  <ul className="space-y-1.5">
                    {issuedCoupons.map((c) => (
                      <li key={c.id} className="flex items-center gap-2 rounded-lg bg-ink-50 px-2.5 py-2">
                        <Gift className={cn('h-3.5 w-3.5', c.used_at ? 'text-ink-300' : 'text-emerald-500')} />
                        <span className="font-mono text-[11px] font-bold text-ink-800">{c.code}</span>
                        <span className="text-[10px] text-ink-400">
                          {c.discount_type === 'percentage' ? `${c.discount_value}%` : `Rs ${c.discount_value}`}
                        </span>
                        <span className="ml-auto">
                          {c.used_at ? (
                            <Badge color="gray" className="!text-[9px]">Used</Badge>
                          ) : c.expires_at && new Date(c.expires_at) < new Date() ? (
                            <Badge color="red" className="!text-[9px]">Expired</Badge>
                          ) : (
                            <Badge color="green" className="!text-[9px]">Active</Badge>
                          )}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div>
                <p className="mb-1.5 text-[9px] font-bold uppercase tracking-widest text-ink-400">
                  Refunds on this order ({orderRefunds.length})
                </p>
                {orderRefunds.length === 0 ? (
                  <p className="rounded-lg bg-ink-50 px-2.5 py-1.5 text-[11px] text-ink-400">None yet.</p>
                ) : (
                  <ul className="space-y-1.5">
                    {orderRefunds.map((r) => (
                      <li key={r.id} className="animate-pop-in flex items-center gap-2 rounded-lg bg-ink-50 px-2.5 py-2">
                        <Banknote
                          className={cn(
                            'h-3.5 w-3.5',
                            r.status === 'completed'
                              ? 'text-emerald-500'
                              : r.status === 'rejected'
                                ? 'text-red-400'
                                : 'text-amber-500'
                          )}
                        />
                        <span className="text-[11px] font-bold text-ink-800">{formatPrice(r.amount)}</span>
                        {r.note ? (
                          <span className="min-w-0 flex-1 truncate text-[10px] italic text-ink-400" title={r.note}>
                            {r.note}
                          </span>
                        ) : (
                          <span className="flex-1" />
                        )}
                        <span className="ml-auto">
                          {r.status === 'completed' ? (
                            <Badge color="green" className="!text-[9px]">Completed</Badge>
                          ) : r.status === 'rejected' ? (
                            <Badge color="red" className="!text-[9px]">Rejected</Badge>
                          ) : (
                            <Badge color="yellow" className="!text-[9px]">Pending payout</Badge>
                          )}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </PanelSection>

            {/* Customer contact — collapsed by default */}
            <PanelSection
              title="Customer contact"
              icon={Phone}
              iconClass="text-sky-400"
              open={sections.contact}
              onToggle={() => setSections((s) => ({ ...s, contact: !s.contact }))}
            >
              <p className="text-xs font-bold text-ink-800">
                {orderCtx.customer?.full_name || shipAddr.full_name || '—'}
                {guestOrder && <span className="ml-1.5 text-[10px] font-bold text-amber-600">· guest</span>}
              </p>
              {(() => {
                const phone = orderCtx.customer?.phone || shipAddr.phone || ''
                const email = orderCtx.customer?.email || shipAddr.email || ''
                return (
                  <>
                    {phone && (
                      <div className="flex items-center gap-2">
                        <p className="flex min-w-0 flex-1 items-center gap-1.5 text-[11px] text-ink-500">
                          <Phone className="h-3 w-3 shrink-0" /> <span className="truncate">{phone}</span>
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(phone)
                            toast.success('Phone copied')
                          }}
                          className="rounded-md p-1 text-ink-400 transition hover:bg-ink-100 hover:text-admin"
                          title="Copy phone"
                        >
                          <Copy className="h-3 w-3" />
                        </button>
                        <a
                          href={`tel:${phone.replace(/\s+/g, '')}`}
                          className="rounded-md p-1 text-ink-400 transition hover:bg-ink-100 hover:text-emerald-600"
                          title="Call customer"
                        >
                          <Phone className="h-3 w-3" />
                        </a>
                      </div>
                    )}
                    {email ? (
                      <div className="flex items-center gap-2">
                        <p className="flex min-w-0 flex-1 items-center gap-1.5 text-[11px] text-ink-500">
                          <Mail className="h-3 w-3 shrink-0" /> <span className="truncate">{email}</span>
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(email)
                            toast.success('Email copied')
                          }}
                          className="rounded-md p-1 text-ink-400 transition hover:bg-ink-100 hover:text-admin"
                          title="Copy email"
                        >
                          <Copy className="h-3 w-3" />
                        </button>
                        <a
                          href={`mailto:${email}?subject=${encodeURIComponent(`Your MT Aura order ${orderCtx.order_number}`)}`}
                          className="rounded-md p-1 text-ink-400 transition hover:bg-ink-100 hover:text-sky-600"
                          title="Email customer"
                        >
                          <Mail className="h-3 w-3" />
                        </a>
                      </div>
                    ) : (
                      guestOrder && (
                        <p className="rounded-lg bg-amber-50 px-2.5 py-1.5 text-[10px] font-semibold text-amber-700">
                          Guest order — no email on file. Contact by phone above.
                        </p>
                      )
                    )}
                    {(shipAddr.line1 || shipAddr.city) && (
                      <p className="truncate text-[10px] text-ink-400">
                        {[shipAddr.line1, shipAddr.city, shipAddr.country].filter(Boolean).join(', ')}
                      </p>
                    )}
                  </>
                )
              })()}
            </PanelSection>
          </div>
        </div>
      )}
    </Card>
  )

  return (
    <>
      <PageHeader
        title="Support"
        description="Chat queue, assignments, live order context and goodwill coupons in one inbox."
      />

      <div className="grid gap-5 xl:h-[calc(100vh-190px)] xl:min-h-[560px] xl:grid-cols-[300px,minmax(0,1fr),360px] xl:grid-rows-[minmax(0,1fr)]">
        {/* ── LEFT: ticket list ─────────────────────────────────── */}
        <Card className={cn('flex min-h-0 flex-col overflow-hidden', selectedId ? 'hidden xl:flex' : 'flex')}>
          <div className="px-3 pt-2">
            <Tabs
              accent="admin"
              tabs={[...QUEUE_TABS, ...TICKET_STATUSES.map((s) => ({ key: s.value, label: s.label }))]}
              active={tab}
              onChange={setTab}
              className="!px-1"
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
            <p className="mt-2 text-xs text-ink-400">
              {tab === 'queue' ? `${total} waiting in queue` : `${total} ticket(s)`}
            </p>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto border-t border-ink-100">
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
                icon={tab === 'queue' ? Inbox : LifeBuoy}
                title={tab === 'queue' ? 'Queue is clear' : tab === 'mine' ? 'Nothing assigned to you' : 'No tickets'}
                description={
                  debounced || tab
                    ? 'No conversations match this filter.'
                    : 'Customer support tickets will appear here.'
                }
                className="py-10"
              />
            ) : (
              <ul className="divide-y divide-ink-50">
                {tickets.map((t, i) => (
                  <li key={t.id} className="animate-fade-in" style={{ animationDelay: `${Math.min(i * 25, 200)}ms` }}>
                    <button
                      onClick={() => selectTicket(t)}
                      className={cn(
                        'w-full px-4 py-3 text-left transition-colors',
                        selectedId === t.id ? 'bg-admin-softer' : 'hover:bg-ink-50'
                      )}
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className={cn(
                            'h-2 w-2 shrink-0 rounded-full',
                            DOT_COLORS[TICKET_STATUS_MAP[t.status]?.color] || 'bg-ink-300'
                          )}
                        />
                        <span className="min-w-0 flex-1 truncate text-sm font-bold text-ink-800">{t.subject}</span>
                        <span className="shrink-0 text-[11px] text-ink-400">{timeAgo(t.created_at)}</span>
                      </div>
                      <p className="mt-1 truncate pl-4 text-xs text-ink-500">
                        {t.user?.full_name || t.user?.email || 'Unknown user'}
                      </p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5 pl-4">
                        {t.category && (
                          <Badge color="indigo" className="text-[10px]">
                            {t.category}
                          </Badge>
                        )}
                        {t.order?.order_number && (
                          <Badge color="teal" className="text-[10px]">
                            <ShoppingBag className="mr-1 inline h-2.5 w-2.5" />
                            {t.order.order_number}
                          </Badge>
                        )}
                        {t.assigned_to ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-admin-softer px-2 py-0.5 text-[10px] font-bold text-admin-dark">
                            <span className="flex h-3.5 w-3.5 items-center justify-center rounded-full bg-admin text-[7px] font-extrabold text-white">
                              {initials(t.assignee?.full_name || '')}
                            </span>
                            {t.assignee?.full_name?.split(' ')[0] || 'Agent'}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-600 ring-1 ring-amber-200">
                            <Inbox className="h-2.5 w-2.5" /> In queue
                          </span>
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

        {/* ── MIDDLE: conversation ──────────────────────────────── */}
        <Card
          className={cn(
            'flex-col overflow-hidden xl:flex xl:h-full xl:min-h-0',
            selectedId ? 'flex h-[calc(100vh-280px)] min-h-[460px]' : 'hidden'
          )}
        >
          {!selectedId ? (
            <div className="flex flex-1 flex-col items-center justify-center px-6 py-16 text-center">
              <span className="animate-pop-in flex h-16 w-16 items-center justify-center rounded-2xl bg-admin-softer">
                <LifeBuoy className="h-8 w-8 text-admin" />
              </span>
              <h3 className="mt-4 font-display text-lg font-bold text-ink-800">Select a conversation</h3>
              <p className="mt-1.5 max-w-sm text-sm text-ink-500">
                Pick a ticket from the queue, assign it to yourself and reply with one-click scripts.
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
              {/* Header and composer keep their natural height — only the
                  message list scrolls, otherwise flex would squash and clip
                  the header controls (the "cropping text" bug). */}
              <div className="animate-slide-down shrink-0 border-b border-ink-100 px-5 py-3.5">
                <div className="flex items-start gap-3">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="shrink-0 xl:hidden"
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
                      {ticket.order?.order_number && (
                        <Badge color="teal" className="text-[10px]">
                          <ShoppingBag className="mr-1 inline h-2.5 w-2.5" />
                          {ticket.order.order_number}
                        </Badge>
                      )}
                    </div>
                    <p className="mt-1 break-words text-xs leading-snug text-ink-500">
                      {ticket.user?.full_name || 'Unknown'} · {ticket.user?.email || '—'} · opened {timeAgo(ticket.created_at)}
                    </p>
                  </div>
                  <Select
                    value={ticket.status}
                    onChange={(e) => handleStatusChange(e.target.value)}
                    options={TICKET_STATUSES}
                    aria-label="Ticket status"
                    className="h-9 w-36 shrink-0 py-2 text-sm"
                  />
                </div>

                {/* Assignment row — queue → agent */}
                <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-dashed border-ink-100 pt-2.5">
                  {ticket.assigned_to ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-admin-softer px-2.5 py-1 text-[11px] font-bold text-admin-dark">
                      <span className="flex h-4 w-4 items-center justify-center rounded-full bg-admin text-[8px] font-extrabold text-white">
                        {initials(ticket.assignee?.full_name || '')}
                      </span>
                      <Users className="h-3 w-3" />
                      {ticket.assignee?.full_name || 'Assigned agent'}
                      {ticket.assigned_to === user?.id && ' (you)'}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-600 ring-1 ring-amber-200">
                      <Inbox className="h-3.5 w-3.5" /> Unassigned · waiting in queue
                    </span>
                  )}
                  {canManageAssignment && !ticket.assigned_to && (
                    <Button size="xs" variant="outline" loading={assigning} onClick={() => handleAssign(user?.id)}>
                      <UserPlus className="h-3.5 w-3.5" /> Assign to me
                    </Button>
                  )}
                  {canManageAssignment && staff.length > 0 && (
                    <Select
                      value={ticket.assigned_to || ''}
                      onChange={(e) => handleAssign(e.target.value)}
                      aria-label="Assign this chat to a staff member"
                      disabled={assigning}
                      options={[
                        { value: '', label: 'Release to queue…' },
                        ...staff.map((s) => ({
                          value: s.id,
                          label:
                            (s.id === user?.id ? 'You — ' : '') +
                            (s.full_name || s.email) +
                            (s.role === 'super_admin' ? ' · super admin' : ''),
                        })),
                      ]}
                      className="h-8 w-52 py-2 text-xs"
                    />
                  )}
                </div>
              </div>

              {/* Messages */}
              <div ref={threadRef} className="min-h-0 flex-1 space-y-3.5 overflow-y-auto bg-ink-50/50 p-5">
                {messages.length === 0 && (
                  <p className="py-6 text-center text-sm text-ink-400">No messages in this thread yet.</p>
                )}
                {messages.map((m, i) => {
                  const staffMsg = !!m.is_staff
                  const grouped = i > 0 && messages[i - 1].is_staff === staffMsg &&
                    new Date(m.created_at) - new Date(messages[i - 1].created_at) < 5 * 60 * 1000
                  return (
                    <div
                      key={m.id}
                      className={cn(
                        'animate-pop-in flex items-end gap-2',
                        staffMsg ? 'justify-end' : 'justify-start',
                        grouped && 'mt-[-10px]'
                      )}
                      style={{ animationDelay: `${Math.min(i * 30, 240)}ms` }}
                    >
                      {!staffMsg && (
                        <span
                          className={cn(
                            'flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-ink-200 text-[10px] font-bold text-ink-600',
                            grouped && 'invisible'
                          )}
                        >
                          {initials(m.sender?.full_name)}
                        </span>
                      )}
                      <div
                        className={cn(
                          'max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm sm:max-w-[72%]',
                          staffMsg
                            ? 'rounded-br-sm bg-admin-softer text-ink-800 ring-1 ring-admin/25'
                            : 'rounded-bl-sm bg-white text-ink-800 shadow-soft'
                        )}
                      >
                        {!grouped && (
                          <p className="mb-1 flex items-center gap-2 text-[11px] font-bold text-ink-500">
                            {staffMsg ? 'You (Support)' : m.sender?.full_name || 'Customer'}
                            <span className="font-medium normal-case text-ink-400">{timeAgo(m.created_at)}</span>
                          </p>
                        )}
                        <p className="whitespace-pre-wrap leading-relaxed">{m.message}</p>
                        {m.attachment_url && <ChatAttachment url={m.attachment_url} mine={staffMsg} />}
                      </div>
                    </div>
                  )
                })}
                {(sending || uploadingAttachment) && <TypingDots />}
              </div>

              {/* Reply box — scripts, refunds and multi-format attachments */}
              <div className="shrink-0 border-t border-ink-100 p-3.5">
                {/* Auto-suggested script chip */}
                {suggested && !scriptPanelOpen && (
                  <div className="animate-slide-down mb-2 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 shadow-soft">
                    <Sparkles className="h-4 w-4 shrink-0 text-emerald-600" />
                    <p className="min-w-0 flex-1 truncate text-xs font-semibold text-emerald-800">
                      Suggested script: <span className="font-extrabold">{suggested.title}</span> — variables fill automatically
                    </p>
                    <Button size="xs" onClick={() => handleScriptPick(suggested)}>
                      Insert
                    </Button>
                    <button
                      type="button"
                      onClick={() => setDismissed((d) => [...d, suggested.id])}
                      className="rounded-md p-1 text-emerald-500 transition hover:bg-emerald-100"
                      aria-label="Dismiss suggestion"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}

                {/* Script library panel */}
                <ScriptPanel
                  open={scriptPanelOpen}
                  scripts={activeScripts}
                  loading={scriptsLoading}
                  unavailable={scriptsUnavailable}
                  contextText={contextText}
                  vars={scriptVars}
                  onPick={handleScriptPick}
                  onManage={() => {
                    setScriptPanelOpen(false)
                    setManagerOpen(true)
                  }}
                  onClose={() => setScriptPanelOpen(false)}
                />

                {pendingAttachment && (
                  <PendingAttachmentChip
                    file={pendingAttachment}
                    uploading={uploadingAttachment}
                    onRemove={() => setPendingAttachment(null)}
                  />
                )}
                <Textarea
                  rows={2}
                  value={reply}
                  onChange={(e) => setReply(e.target.value)}
                  placeholder="Write your reply… (Enter to send, Shift+Enter for a new line)"
                  className="max-h-36 min-h-[46px] resize-none"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault()
                      handleSend()
                    }
                  }}
                />
                <div className="mt-2.5 flex items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <label
                      className="flex cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1.5 text-[11px] font-semibold text-ink-500 transition hover:bg-ink-100 hover:text-admin"
                      title="Attach a file — images, PDF, Word, Excel, CSV, TXT or ZIP (up to 10 MB)"
                    >
                      <Paperclip className="h-3.5 w-3.5" /> Attach file
                      <input
                        type="file"
                        accept={CHAT_ATTACHMENT_ACCEPT}
                        className="hidden"
                        onChange={(e) => setPendingAttachment(e.target.files?.[0] || null)}
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => setScriptPanelOpen((o) => !o)}
                      className={cn(
                        'flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[11px] font-bold transition',
                        scriptPanelOpen
                          ? 'bg-admin text-white shadow-pop'
                          : 'text-admin hover:bg-admin-softer'
                      )}
                      title="Script library — one-click reply templates with auto-filled details"
                    >
                      <Zap className="h-3.5 w-3.5" /> Scripts
                      {activeScripts.length > 0 && (
                        <span
                          className={cn(
                            'rounded-full px-1.5 py-0.5 text-[9px] font-extrabold',
                            scriptPanelOpen ? 'bg-white/25 text-white' : 'bg-admin-softer text-admin-dark'
                          )}
                        >
                          {activeScripts.length}
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setRefundOpen(true)}
                      disabled={!orderCtx}
                      className={cn(
                        'flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[11px] font-bold transition',
                        orderCtx
                          ? 'text-teal-700 hover:bg-teal-50'
                          : 'cursor-not-allowed text-ink-300'
                      )}
                      title={orderCtx ? 'Issue a refund for the linked order' : 'Link an order to this ticket first'}
                    >
                      <Banknote className="h-3.5 w-3.5" /> Refund
                    </button>
                    <p className="hidden items-center gap-1.5 text-[11px] text-ink-400 lg:flex">
                      <MessageSquare className="h-3.5 w-3.5" /> Replies appear to the customer instantly.
                    </p>
                  </div>
                  <Button
                    onClick={handleSend}
                    loading={sending || uploadingAttachment}
                    disabled={!reply.trim() && !pendingAttachment}
                  >
                    {!sending && <Send className="h-4 w-4" />} Send
                  </Button>
                </div>
              </div>
            </>
          )}
        </Card>

        {/* ── RIGHT: live order context ─────────────────────────── */}
        <div className={cn('flex min-h-0 flex-col', selectedId ? 'flex' : 'hidden xl:flex')}>{orderPanel}</div>
      </div>

      {couponModal}

      {/* Refund dialog — issue refunds right from the conversation */}
      <RefundDialog
        open={refundOpen}
        onClose={() => setRefundOpen(false)}
        orderCtx={orderCtx}
        ticketId={ticket?.id || null}
        staffId={user?.id}
        onIssued={handleRefundIssued}
      />

      {/* Script library manager */}
      <ScriptManager
        open={managerOpen}
        onClose={() => setManagerOpen(false)}
        scripts={scripts}
        loading={scriptsLoading}
        isSuperAdmin={profile?.role === 'super_admin'}
        onChanged={loadScripts}
      />

      {/* Order status change confirm */}
      <ConfirmDialog
        open={!!pendingStatus}
        onClose={() => setPendingStatus(null)}
        onConfirm={applyOrderStatus}
        loading={updatingStatus}
        variant="primary"
        title="Update order status"
        confirmText="Update status"
        message={`Change status of ${orderCtx?.order_number || ''} to "${ORDER_STATUS_MAP[pendingStatus]?.label}"? The customer will be notified automatically.`}
      />

      {/* Payment status confirm */}
      <ConfirmDialog
        open={!!pendingPayment}
        onClose={() => setPendingPayment(null)}
        onConfirm={applyPaymentStatus}
        loading={updatingStatus}
        variant="primary"
        title="Update payment status"
        confirmText="Update payment"
        message={`Mark the payment for ${orderCtx?.order_number || ''} as "${PAYMENT_STATUS_MAP[pendingPayment]?.label}"?`}
      />
    </>
  )
}
