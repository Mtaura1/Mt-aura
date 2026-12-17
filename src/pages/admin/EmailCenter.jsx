import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Send, Search, FileText, PenLine, CheckCircle2, XCircle, RefreshCw,
  Wand2, Inbox, ChevronDown, ShieldCheck, FlaskConical,
} from 'lucide-react'
import { Button, Card, PageHeader, Input, Field, Textarea, Select, Modal, ConfirmDialog, Tabs, EmptyState, Skeleton, Badge } from '../../components/ui'
import { emailService } from '../../services/emailService'
import RichTextEditor, { sanitizeEmailHtml, htmlToText } from '../../components/shared/RichTextEditor'
import { EMAIL_VARIABLES, fillEmailVars } from '../../components/support/emailVars'
import { useSiteSettings } from '../../hooks/useSiteSettings'
import { useToast } from '../../context/ToastContext'
import { formatDateTime } from '../../utils/format'

/**
 * Email Center — shared by the Admin and Super Admin consoles.
 *
 * Three tabs:
 *   Templates : 114 seeded prompt templates, searchable by category — click
 *               "Use" to load one into the composer.
 *   Compose   : write an email, autofill {token} data from a customer email or
 *               order number (same engine as the support chat), send through
 *               the Resend-backed send-email edge function.
 *   Sent      : every email sent from this console, with status and details.
 */

const COMPOSE_EMPTY = { to: '', toName: '', subject: '', body: '', templateKey: '', templateTitle: '' }

const escapeHtml = (s) =>
  String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')

/**
 * Stylish branded Welcome email used by the one-click "Send test email"
 * button — same visual language as the store (dark header, MT Aura orange
 * accent, rounded card). Everything is inline-styled so Gmail / Outlook
 * render it without a stylesheet.
 */
function buildWelcomeTestHtml(name, email, storeInbox, siteUrl) {
  const first = escapeHtml(String(name || '').trim().split(/\s+/)[0] || 'there')
  return `<!DOCTYPE html>
<html>
  <body style="margin:0;padding:0;background:#f4f4f6;font-family:Arial,Helvetica,sans-serif;color:#1f2430;">
    <div style="max-width:560px;margin:0 auto;padding:28px 16px;">
      <div style="background:#ffffff;border-radius:18px;overflow:hidden;border:1px solid #e8e8ee;">
        <div style="background:#14161c;padding:30px 28px 26px;">
          <p style="margin:0;font-size:24px;font-weight:800;color:#ffffff;letter-spacing:1px;">MT AURA</p>
          <p style="margin:6px 0 0;font-size:13px;color:#f97316;font-weight:700;letter-spacing:2px;text-transform:uppercase;">Welcome aboard</p>
        </div>
        <div style="height:4px;background:#f97316;"></div>
        <div style="padding:28px 28px 10px;">
          <p style="margin:0 0 14px;font-size:20px;font-weight:800;color:#111318;">Hi ${first},</p>
          <p style="margin:0 0 14px;font-size:14px;line-height:1.7;color:#3f4654;">
            Your MT Aura account is ready. Here is what you can expect from us:
          </p>
          <p style="margin:0;font-size:14px;line-height:1.9;color:#3f4654;">
            <span style="color:#f97316;font-weight:800;">&#10022;</span>&nbsp; New arrivals every week<br/>
            <span style="color:#f97316;font-weight:800;">&#10022;</span>&nbsp; Member-only prices and early sale access<br/>
            <span style="color:#f97316;font-weight:800;">&#10022;</span>&nbsp; Order updates straight to this inbox
          </p>
          <p style="margin:18px 0 4px;font-size:12px;line-height:1.7;color:#8a8f9c;">
            This is a test email sent by the MT Aura Email Center to ${escapeHtml(email)}.
          </p>
        </div>
        <div style="padding:18px 28px 28px;">
          <a href="${escapeHtml(siteUrl)}" style="display:inline-block;background:#f97316;color:#ffffff;font-weight:700;font-size:14px;text-decoration:none;padding:12px 26px;border-radius:999px;">Start shopping</a>
        </div>
        <div style="background:#fafafb;border-top:1px solid #eeeef3;padding:16px 28px 20px;">
          <p style="margin:0;font-size:11px;color:#8a8f9c;line-height:1.7;">
            MT Aura &middot; Lahore, Punjab, Pakistan<br/>
            Questions? <a href="mailto:${escapeHtml(storeInbox)}" style="color:#f97316;text-decoration:none;">${escapeHtml(storeInbox)}</a>
          </p>
        </div>
      </div>
    </div>
  </body>
</html>`
}

export default function EmailCenter() {
  const toast = useToast()
  const siteSettings = useSiteSettings()
  const [tab, setTab] = useState('templates')

  // The store inbox every email is BCC-copied to and replies go to — taken
  // from Settings → Support email so the owner can change it without a redeploy.
  const storeInbox = siteSettings?.support_email || 'mtaurastore@gmail.com'

  // ── Templates state ────────────────────────────────────────────────────────
  const [templates, setTemplates] = useState([])
  const [categories, setCategories] = useState([])
  const [category, setCategory] = useState('')
  const [search, setSearch] = useState('')
  const [loadingTemplates, setLoadingTemplates] = useState(true)
  const [editTarget, setEditTarget] = useState(null)
  const [editForm, setEditForm] = useState(null)
  const [savingEdit, setSavingEdit] = useState(false)

  // ── Compose state ──────────────────────────────────────────────────────────
  const [compose, setCompose] = useState(COMPOSE_EMPTY)
  const [resolved, setResolved] = useState(null) // { customer, order, vars }
  const [lookup, setLookup] = useState('')
  const [resolving, setResolving] = useState(false)
  const [sending, setSending] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [varPickerOpen, setVarPickerOpen] = useState(false)
  const bodyRef = useRef(null)
  const subjectRef = useRef(null)
  const lastFocusRef = useRef('body')

  // ── Resend setup check state ─────────────────────────────────────────────
  const [checkRunning, setCheckRunning] = useState(false)
  const [checkResult, setCheckResult] = useState(null)
  const [checkError, setCheckError] = useState('')

  // ── One-click test email state ──
  const [testOpen, setTestOpen] = useState(false)
  const [testForm, setTestForm] = useState({ email: '', name: '' })
  const [testSending, setTestSending] = useState(false)

  // ── Sent log state ─────────────────────────────────────────────────────────
  const [logs, setLogs] = useState([])
  const [logStats, setLogStats] = useState({ total: 0, sent: 0, failed: 0 })
  const [loadingLogs, setLoadingLogs] = useState(false)

  const loadTemplates = async () => {
    setLoadingTemplates(true)
    const [{ data }, { data: cats }] = await Promise.all([
      emailService.listTemplates({ search, category }),
      emailService.listCategories(),
    ])
    setTemplates(data || [])
    setCategories(cats || [])
    setLoadingTemplates(false)
  }

  useEffect(() => {
    loadTemplates()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, category])

  const loadLogs = async () => {
    setLoadingLogs(true)
    const [{ data }, { data: stats }] = await Promise.all([emailService.listLogs(), emailService.logStats()])
    setLogs(data || [])
    setLogStats(stats || { total: 0, sent: 0, failed: 0 })
    setLoadingLogs(false)
  }

  useEffect(() => {
    if (tab === 'sent') loadLogs()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab])

  // ── Compose helpers ────────────────────────────────────────────────────────
  const useTemplate = (tpl) => {
    // Template bodies are plain-text prompt scripts — wrap them into clean
    // paragraphs so they drop into the rich editor with their line breaks.
    const paragraphs = String(tpl.body || '')
      .split(/\n{2,}/)
      .map((p) => `<p>${escapeHtml(p).replace(/\n/g, '<br/>')}</p>`)
      .join('')
    setCompose({
      ...COMPOSE_EMPTY,
      subject: tpl.subject,
      body: paragraphs,
      templateKey: tpl.key,
      templateTitle: tpl.title,
      to: resolved?.recipientEmail || compose.to,
    })
    setTab('compose')
  }

  const insertVariable = (key) => {
    const token = `{${key}}`
    if (lastFocusRef.current === 'body') {
      // Insert at the caret inside the rich editor (falls back to the end).
      if (bodyRef.current?.insertToken) bodyRef.current.insertToken(token)
      else setCompose((c) => ({ ...c, body: c.body + token }))
    } else {
      const el = subjectRef.current
      if (el) {
        const start = el.selectionStart ?? compose.subject.length
        const end = el.selectionEnd ?? compose.subject.length
        const next = compose.subject.slice(0, start) + token + compose.subject.slice(end)
        setCompose((c) => ({ ...c, subject: next }))
        requestAnimationFrame(() => {
          el.focus()
          const pos = start + token.length
          el.setSelectionRange(pos, pos)
        })
      } else {
        setCompose((c) => ({ ...c, subject: c.subject + token }))
      }
    }
    setVarPickerOpen(false)
  }

  const runAutofill = async () => {
    const value = lookup.trim()
    if (!value) {
      toast.error('Enter an order number or a customer email first')
      return
    }
    setResolving(true)
    const isEmail = value.includes('@')
    const { data, error } = await emailService.resolveRecipient(
      isEmail ? { email: value } : { orderNumber: value }
    )
    setResolving(false)
    if (error) {
      toast.error(error)
      return
    }
    if (!data) {
      toast.error('No customer or order matched — check the email or order number')
      return
    }
    setResolved(data)
    setCompose((c) => ({
      ...c,
      to: data.recipientEmail || c.to,
      toName: data.recipientName || c.toName,
    }))
    toast.success(`Autofill ready${data.order ? ` — order ${data.order.order_number} found` : ''}`)
  }

  const applyAutofill = () => {
    if (!resolved?.vars) {
      toast.error('Run autofill first')
      return
    }
    setCompose((c) => ({
      ...c,
      subject: fillEmailVars(c.subject, resolved.vars),
      body: fillEmailVars(c.body, resolved.vars),
    }))
    toast.success('Customer and order data filled into the email')
  }

  const preview = useMemo(
    () => ({
      subject: resolved ? fillEmailVars(compose.subject, resolved.vars) : compose.subject,
      body: resolved ? fillEmailVars(compose.body, resolved.vars) : compose.body,
    }),
    [compose, resolved]
  )

  const handleSend = async () => {
    if (!compose.to.trim()) return toast.error('Recipient email is required')
    if (!compose.subject.trim()) return toast.error('Subject is required')
    if (!htmlToText(compose.body)) return toast.error('Write the email body first')
    setConfirmOpen(true)
  }

  const sendNow = async () => {
    setSending(true)
    const { error } = await emailService.sendEmail({
      to: compose.to.trim(),
      toName: compose.toName.trim(),
      subject: preview.subject,
      html: sanitizeEmailHtml(preview.body),
      text: htmlToText(preview.body),
      templateKey: compose.templateKey,
      templateTitle: compose.templateTitle,
    })
    setSending(false)
    setConfirmOpen(false)
    if (error) {
      toast.error(error)
      return
    }
    toast.success(`Email sent to ${compose.to}`)
    setCompose(COMPOSE_EMPTY)
    setResolved(null)
    setLookup('')
    setTab('sent')
  }

  /** Ask the edge function for the Resend config + domain verification status. */
  const runSetupCheck = async () => {
    setCheckRunning(true)
    setCheckError('')
    const { data, error } = await emailService.checkSetup()
    setCheckRunning(false)
    if (error) {
      setCheckResult(null)
      setCheckError(error)
      return
    }
    setCheckResult(data)
    setCheckError('')
  }

  // ── One-click test email ──
  const openTest = () => {
    setTestForm({ email: siteSettings?.support_email || '', name: '' })
    setTestOpen(true)
  }

  const sendTestEmail = async () => {
    const email = testForm.email.trim()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      toast.error('Enter a valid recipient email')
      return
    }
    setTestSending(true)
    const name = testForm.name.trim()
    const { error } = await emailService.sendEmail({
      to: email,
      toName: name,
      subject: 'Welcome to MT Aura — account ready',
      text:
        `Hi ${name || 'there'},\n\n` +
        'Welcome to MT Aura! Your account is ready — new arrivals every week, member-only prices ' +
        'and order updates straight to this inbox.\n\n' +
        `This styled test email was sent by the Email Center to ${email}.\n\n` +
        `MT Aura · Lahore, Punjab, Pakistan · ${storeInbox}`,
      html: buildWelcomeTestHtml(name, email, storeInbox, window.location.origin),
      templateKey: 'test_welcome',
      templateTitle: 'Test — Welcome (styled)',
    })
    setTestSending(false)
    if (error) {
      toast.error(error)
      return
    }
    toast.success(`Test email sent to ${email} — check the inbox (and spam folder)`)
    setTestOpen(false)
  }

  // ── Template edit ──────────────────────────────────────────────────────────
  const openEdit = (tpl) => {
    setEditTarget(tpl)
    setEditForm({ title: tpl.title, category: tpl.category, subject: tpl.subject, body: tpl.body, is_active: tpl.is_active })
  }

  const saveEdit = async () => {
    if (!editForm.title.trim() || !editForm.subject.trim() || !editForm.body.trim()) {
      toast.error('Title, subject and body are required')
      return
    }
    setSavingEdit(true)
    const { error } = await emailService.saveTemplate(editTarget.id, editForm)
    setSavingEdit(false)
    if (error) {
      toast.error(error)
      return
    }
    toast.success('Template saved')
    setEditTarget(null)
    loadTemplates()
  }

  const varCount = useMemo(() => {
    const found = new Set()
    String(compose.body || '').replace(/\{(\w+)\}/g, (_, k) => {
      found.add(k)
      return _
    })
    String(compose.subject || '').replace(/\{(\w+)\}/g, (_, k) => {
      found.add(k)
      return _
    })
    return found.size
  }, [compose])

  return (
    <div className="space-y-6">
      <PageHeader
        title="Email Center"
        subtitle="Send emails through Resend — 114 ready-made prompts with customer and order data autofilled."
        actions={
          <Button
            variant="outline"
            onClick={openTest}
            title="Send the styled Welcome template to any inbox — one-click end-to-end test"
          >
            <FlaskConical className="h-4 w-4" /> Send test email
          </Button>
        }
      />

      <Tabs
        tabs={[
          { key: 'templates', label: 'Prompt templates', count: templates.length },
          { key: 'compose', label: 'Compose' },
          { key: 'sent', label: 'Sent', count: logStats.total || undefined },
        ]}
        active={tab}
        onChange={setTab}
      />

      {/* ══ Templates ════════════════════════════════════════════════════════ */}
      {tab === 'templates' && (
        <div className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search 114 prompts — order shipped, refund, Eid sale, birthday…"
                className="pl-9"
              />
            </div>
            <Select value={category} onChange={(e) => setCategory(e.target.value)} className="sm:w-56">
              <option value="">All categories</option>
              {categories.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name} ({c.count})
                </option>
              ))}
            </Select>
          </div>

          {loadingTemplates ? (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {[...Array(6)].map((_, i) => (
                <Skeleton key={i} className="h-44 rounded-2xl" />
              ))}
            </div>
          ) : templates.length === 0 ? (
            <EmptyState
              icon={Inbox}
              title="No templates match"
              description="Try a different search or category."
              action={
                <Button variant="outline" onClick={() => { setSearch(''); setCategory('') }}>
                  Clear filters
                </Button>
              }
            />
          ) : (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {templates.map((tpl) => (
                <Card key={tpl.id} hover className="flex flex-col p-5">
                  <div className="mb-2 flex items-start justify-between gap-2">
                    <Badge className="shrink-0">{tpl.category}</Badge>
                    <button
                      onClick={() => openEdit(tpl)}
                      className="rounded-lg p-1.5 text-ink-400 transition-colors hover:bg-ink-100 hover:text-ink-700"
                      title="Edit template"
                    >
                      <PenLine className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <h3 className="font-bold text-ink-900">{tpl.title}</h3>
                  <p className="mt-0.5 truncate text-sm text-ink-500">{tpl.subject}</p>
                  <p className="mt-2 line-clamp-3 flex-1 text-xs leading-relaxed text-ink-400">
                    {tpl.body.replace(/\{(\w+)\}/g, '— $1 —').slice(0, 160)}…
                  </p>
                  {(tpl.variables || []).length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1">
                      {tpl.variables.slice(0, 4).map((v) => (
                        <span key={v} className="rounded bg-primary-50 px-1.5 py-0.5 font-mono text-[10px] text-primary-700">
                          {v}
                        </span>
                      ))}
                      {tpl.variables.length > 4 && (
                        <span className="rounded bg-ink-100 px-1.5 py-0.5 text-[10px] text-ink-500">
                          +{tpl.variables.length - 4}
                        </span>
                      )}
                    </div>
                  )}
                  <div className="mt-4 flex gap-2">
                    <Button size="sm" className="flex-1" onClick={() => useTemplate(tpl)}>
                      <FileText className="h-4 w-4" /> Use template
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => openEdit(tpl)}>
                      <PenLine className="h-4 w-4" /> Edit
                    </Button>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ══ Compose ══════════════════════════════════════════════════════════ */}
      {tab === 'compose' && (
        <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
          <div className="space-y-4">
            {/* Autofill bar */}
            <Card className="p-4">
              <p className="mb-2 flex items-center gap-2 text-sm font-bold text-ink-900">
                <Wand2 className="h-4 w-4 text-primary-600" /> Autofill customer & order data
              </p>
              <p className="mb-3 text-xs text-ink-500">
                Paste a customer email or an order number — we fetch the live details and fill every{' '}
                <code className="rounded bg-ink-100 px-1">{'{token}'}</code> for you.
              </p>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Input
                  value={lookup}
                  onChange={(e) => setLookup(e.target.value)}
                  placeholder="ayesha@gmail.com  or  PO-MT-0001-567-4321"
                  onKeyDown={(e) => e.key === 'Enter' && runAutofill()}
                />
                <Button variant="outline" onClick={runAutofill} loading={resolving} className="shrink-0">
                  <Wand2 className="h-4 w-4" /> Autofill
                </Button>
              </div>
              {resolved && (
                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                  <span className="font-bold">
                    <CheckCircle2 className="mr-1 inline h-3.5 w-3.5" />
                    {resolved.recipientName || resolved.recipientEmail || 'Customer found'}
                  </span>
                  {resolved.order && (
                    <>
                      <span>Order {resolved.order.order_number}</span>
                      <span>{resolved.order.status}</span>
                    </>
                  )}
                  <Button size="xs" onClick={applyAutofill} className="ml-auto">
                    Fill into email
                  </Button>
                </div>
              )}
            </Card>

            <Card className="space-y-4 p-5">
              {compose.templateTitle && (
                <div className="flex items-center justify-between rounded-xl bg-primary-50 px-3 py-2">
                  <p className="text-xs font-bold text-primary-700">
                    <FileText className="mr-1.5 inline h-3.5 w-3.5" />
                    Template: {compose.templateTitle}
                  </p>
                  <button
                    onClick={() => setCompose((c) => ({ ...c, templateKey: '', templateTitle: '' }))}
                    className="text-xs font-semibold text-ink-500 hover:text-ink-800"
                  >
                    Remove
                  </button>
                </div>
              )}

              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="To (recipient email)" required>
                  <Input
                    type="email"
                    value={compose.to}
                    onChange={(e) => setCompose((c) => ({ ...c, to: e.target.value }))}
                    placeholder="customer@example.com"
                  />
                </Field>
                <Field label="Recipient name (optional)">
                  <Input
                    value={compose.toName}
                    onChange={(e) => setCompose((c) => ({ ...c, toName: e.target.value }))}
                    placeholder="Ayesha Khan"
                  />
                </Field>
              </div>

              <Field label="Subject" required>
                <Input
                  ref={subjectRef}
                  value={compose.subject}
                  onChange={(e) => setCompose((c) => ({ ...c, subject: e.target.value }))}
                  onFocus={() => (lastFocusRef.current = 'subject')}
                  placeholder="Your order is on its way"
                />
              </Field>

              <Field
                label="Email body"
                required
                hint={
                  varCount > 0
                    ? `${varCount} autofill token${varCount > 1 ? 's' : ''} in this email — run Autofill above, then "Fill into email".`
                    : 'Format with the toolbar (Ctrl+B/I/U). Formatted text pasted from Gmail or Docs keeps its style.'
                }
              >
                <RichTextEditor
                  ref={bodyRef}
                  value={compose.body}
                  onChange={(html) => setCompose((c) => ({ ...c, body: html }))}
                  onFocus={() => (lastFocusRef.current = 'body')}
                  placeholder="Hi {customer_name}, …"
                />
                <div className="relative mt-2">
                  <Button size="xs" variant="outline" onClick={() => setVarPickerOpen((v) => !v)}>
                    <ChevronDown className="h-3.5 w-3.5" /> Insert variable
                  </Button>
                  {varPickerOpen && (
                    <div className="absolute z-20 mt-1 max-h-64 w-72 overflow-y-auto rounded-xl border border-ink-100 bg-white p-2 shadow-card">
                      {EMAIL_VARIABLES.map((v) => (
                        <button
                          key={v.key}
                          onClick={() => insertVariable(v.key)}
                          className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-ink-50"
                        >
                          <span className="text-xs font-semibold text-ink-800">{v.label}</span>
                          <code className="font-mono text-[10px] text-primary-700">{`{${v.key}}`}</code>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </Field>

              <div className="flex flex-wrap items-center gap-2 border-t border-ink-100 pt-4">
                <Button onClick={handleSend} disabled={sending} className="!bg-customer hover:!bg-customer-darker">
                  <Send className="h-4 w-4" /> Send email
                </Button>
                <Button variant="outline" onClick={runSetupCheck} loading={checkRunning} title="Show the Resend configuration and whether mtaura.store is verified">
                  <ShieldCheck className="h-4 w-4" /> Check Resend setup
                </Button>
                <Button
                  variant="ghost"
                  onClick={() => {
                    setCompose(COMPOSE_EMPTY)
                    setResolved(null)
                    setLookup('')
                  }}
                >
                  Clear
                </Button>
                <p className="ml-auto text-xs text-ink-400">
                  Sent from <span className="font-semibold text-ink-600">MT Aura &lt;noreply@mtaura.store&gt;</span> · replies go to{' '}
                  <span className="font-semibold text-ink-600" title="Change it in Settings → Support email">{storeInbox}</span>
                </p>
              </div>

              {/* Resend setup diagnostics */}
              {(checkError || checkResult) && (
                <div
                  className={`rounded-xl border p-4 text-xs leading-relaxed ${
                    checkError ? 'border-red-200 bg-red-50 text-red-700' : 'border-emerald-200 bg-emerald-50/60 text-ink-700'
                  }`}
                >
                  {checkError ? (
                    <p className="font-semibold">
                      <XCircle className="mr-1 inline h-3.5 w-3.5" />
                      Setup check failed — {checkError}
                    </p>
                  ) : (
                    <div className="space-y-2">
                      <div className="flex flex-wrap gap-x-4 gap-y-1 font-semibold text-ink-700">
                        <span>From: {checkResult.from}</span>
                        <span>Replies to: {checkResult.replyTo}</span>
                        <span>BCC copy to store: {checkResult.bccStore || 'off'}</span>
                      </div>
                      {checkResult.domains?.length ? (
                        <div className="flex flex-wrap gap-2">
                          {checkResult.domains.map((d) => (
                            <span
                              key={d.name}
                              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-bold ${
                                d.status === 'verified'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : d.status === 'failed'
                                    ? 'bg-red-100 text-red-700'
                                    : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {d.status === 'verified' ? (
                                <CheckCircle2 className="h-3 w-3" />
                              ) : (
                                <XCircle className="h-3 w-3" />
                              )}
                              {d.name}: {String(d.status).replace('_', ' ')}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <p className="font-bold text-amber-700">
                          No domains in this Resend account yet — add mtaura.store at resend.com → Domains.
                        </p>
                      )}
                      {checkResult.fromDomainAdded && checkResult.fromDomainStatus === 'verified' ? (
                        <p className="font-bold text-emerald-700">
                          <CheckCircle2 className="mr-1 inline h-3.5 w-3.5" />
                          Sending domain verified — emails can go to any recipient. If a send still fails, read the reason in the Sent tab.
                        </p>
                      ) : (
                        <p className="font-bold text-amber-800">
                          <XCircle className="mr-1 inline h-3.5 w-3.5" />
                          {checkResult.fromDomainAdded
                            ? `mtaura.store is "${String(checkResult.fromDomainStatus).replace('_', ' ')}" in Resend — until it shows Verified, Resend only delivers to YOUR OWN Resend account email (test mode) and Gmail recipients are rejected. Open resend.com → Domains → mtaura.store → Verify. The DNS records are already live, so this usually flips within minutes. No Gmail needs to be attached to Resend — Gmail is only the reply/BCC inbox.`
                            : `mtaura.store is not added to this Resend account. Open resend.com → Domains → Add Domain → mtaura.store, add the DNS records it shows, then verify. Gmail never needs to be attached — only the sending domain.`}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}
            </Card>
          </div>

          {/* Live preview */}
          <Card className="h-fit p-5 xl:sticky xl:top-4">
            <p className="mb-3 text-xs font-bold uppercase tracking-wider text-ink-400">Live preview</p>
            <div className="rounded-xl border border-ink-100 bg-ink-50/60 p-4">
              <p className="text-xs text-ink-400">Subject</p>
              <p className="mb-3 font-bold text-ink-900">{preview.subject || '—'}</p>
              <p className="text-xs text-ink-400">Body</p>
              {preview.body ? (
                <div
                  className="text-sm leading-relaxed text-ink-700 [&_a]:text-primary-600 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5"
                  dangerouslySetInnerHTML={{ __html: sanitizeEmailHtml(preview.body) }}
                />
              ) : (
                <div className="text-sm italic text-ink-300">Start typing or pick a template…</div>
              )}
            </div>
            {resolved?.order && (
              <div className="mt-4 rounded-xl bg-ink-50 p-3 text-xs text-ink-600">
                <p className="mb-1 font-bold text-ink-800">Data used for autofill</p>
                <p>Order: {resolved.order.order_number}</p>
                <p>Status: {resolved.order.status}</p>
                {resolved.order.total != null && <p>Total: Rs {Number(resolved.order.total).toLocaleString('en-PK')}</p>}
                {resolved.order.tracking_number && <p>Tracking: {resolved.order.tracking_number}</p>}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* ══ Sent ═════════════════════════════════════════════════════════════ */}
      {tab === 'sent' && (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <Card className="p-4">
              <p className="text-xs font-semibold text-ink-500">Total sent</p>
              <p className="mt-1 font-display text-2xl font-extrabold text-ink-900">{logStats.total}</p>
            </Card>
            <Card className="p-4">
              <p className="text-xs font-semibold text-emerald-600">Delivered to Resend</p>
              <p className="mt-1 font-display text-2xl font-extrabold text-emerald-600">{logStats.sent}</p>
            </Card>
            <Card className="p-4">
              <p className="text-xs font-semibold text-red-500">Failed</p>
              <p className="mt-1 font-display text-2xl font-extrabold text-red-500">{logStats.failed}</p>
            </Card>
          </div>

          <Card>
            <div className="flex items-center justify-between border-b border-ink-100 px-5 py-4">
              <h3 className="font-bold text-ink-900">Send history</h3>
              <Button size="sm" variant="outline" onClick={loadLogs} loading={loadingLogs}>
                <RefreshCw className="h-4 w-4" /> Refresh
              </Button>
            </div>
            {loadingLogs ? (
              <div className="space-y-2 p-5">
                {[...Array(5)].map((_, i) => (
                  <Skeleton key={i} className="h-12 rounded-xl" />
                ))}
              </div>
            ) : logs.length === 0 ? (
              <EmptyState
                icon={Inbox}
                title="No emails sent yet"
                description="Emails you send from the Compose tab appear here with full details."
                action={<Button onClick={() => setTab('compose')}>Compose an email</Button>}
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-ink-100 text-xs uppercase tracking-wide text-ink-400">
                      <th className="px-5 py-3 font-semibold">Date</th>
                      <th className="px-5 py-3 font-semibold">Recipient</th>
                      <th className="px-5 py-3 font-semibold">Subject</th>
                      <th className="px-5 py-3 font-semibold">Template</th>
                      <th className="px-5 py-3 font-semibold">Status</th>
                      <th className="px-5 py-3 font-semibold">Sent by</th>
                    </tr>
                  </thead>
                  <tbody>
                    {logs.map((log) => (
                      <tr key={log.id} className="border-b border-ink-50 last:border-0">
                        <td className="whitespace-nowrap px-5 py-3 text-xs text-ink-500">
                          {formatDateTime(log.created_at)}
                        </td>
                        <td className="px-5 py-3">
                          <p className="font-semibold text-ink-800">{log.recipient_email}</p>
                          {log.recipient_name && <p className="text-xs text-ink-400">{log.recipient_name}</p>}
                        </td>
                        <td className="max-w-[260px] truncate px-5 py-3 text-ink-600">{log.subject}</td>
                        <td className="px-5 py-3 text-xs text-ink-500">{log.template_title || '—'}</td>
                        <td className="px-5 py-3">
                          {log.status === 'sent' ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-bold text-emerald-700">
                              <CheckCircle2 className="h-3 w-3" /> Sent
                            </span>
                          ) : (
                            <div className="max-w-[260px]">
                              <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-xs font-bold text-red-600">
                                <XCircle className="h-3 w-3" /> Failed
                              </span>
                              {log.error && (
                                <p className="mt-1 text-[11px] leading-snug text-red-500" title={log.error}>
                                  {log.error}
                                </p>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="px-5 py-3 text-xs text-ink-500">{log.sender?.full_name || log.sender_email || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}

      {/* ══ Send confirmation ═════════════════════════════════════════════════ */}
      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={sendNow}
        loading={sending}
        title="Send this email?"
        message={
          <>
            This email goes to <span className="font-bold text-ink-900">{compose.to}</span> from{' '}
            <span className="font-bold text-ink-900">MT Aura &lt;noreply@mtaura.store&gt;</span>. A copy is BCC’d to
            <span className="font-bold text-ink-900"> {storeInbox}</span> so you also receive the full details, and the send
            is recorded in the Sent tab.
          </>
        }
        confirmText="Send email"
        variant="primary"
      />

      {/* ══ Template edit modal ═══════════════════════════════════════════════ */}
      <Modal
        open={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        title="Edit template"
        description={editTarget ? `"${editTarget.title}" — changes apply to every admin using this prompt.` : ''}
        size="lg"
        footer={
          <>
            <Button variant="ghost" onClick={() => setEditTarget(null)}>
              Cancel
            </Button>
            <Button onClick={saveEdit} loading={savingEdit}>
              Save template
            </Button>
          </>
        }
      >
        {editForm && (
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Title" required>
                <Input value={editForm.title} onChange={(e) => setEditForm((f) => ({ ...f, title: e.target.value }))} />
              </Field>
              <Field label="Category" required>
                <Input value={editForm.category} onChange={(e) => setEditForm((f) => ({ ...f, category: e.target.value }))} />
              </Field>
            </div>
            <Field label="Subject" required>
              <Input value={editForm.subject} onChange={(e) => setEditForm((f) => ({ ...f, subject: e.target.value }))} />
            </Field>
            <Field label="Body" required hint="Use {token} variables — they autofill from live order data.">
              <Textarea
                rows={12}
                value={editForm.body}
                onChange={(e) => setEditForm((f) => ({ ...f, body: e.target.value }))}
                className="font-mono text-sm"
              />
            </Field>
            <label className="flex items-center gap-2 text-sm text-ink-700">
              <input
                type="checkbox"
                checked={Boolean(editForm.is_active)}
                onChange={(e) => setEditForm((f) => ({ ...f, is_active: e.target.checked }))}
                className="h-4 w-4 rounded border-ink-300 text-primary-600 focus:ring-primary-500"
              />
              Active (shown in the template library)
            </label>
          </div>
        )}
      </Modal>

      {/* ══ Send test email modal ══ */}
      <Modal
        open={testOpen}
        onClose={() => setTestOpen(false)}
        title="Send a test email"
        description="One click — sends the styled Welcome template so you can see exactly what a customer receives."
        footer={
          <>
            <Button variant="ghost" onClick={() => setTestOpen(false)}>
              Cancel
            </Button>
            <Button onClick={sendTestEmail} loading={testSending}>
              <Send className="h-4 w-4" /> Send test
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="To (recipient email)" required>
            <Input
              type="email"
              value={testForm.email}
              onChange={(e) => setTestForm((f) => ({ ...f, email: e.target.value }))}
              placeholder="your@gmail.com"
            />
          </Field>
          <Field label="Recipient name (optional)">
            <Input
              value={testForm.name}
              onChange={(e) => setTestForm((f) => ({ ...f, name: e.target.value }))}
              placeholder="Tahir"
            />
          </Field>
          <p className="rounded-xl bg-ink-50 px-3 py-2 text-xs leading-relaxed text-ink-500">
            Sent from <span className="font-semibold text-ink-700">MT Aura &lt;noreply@mtaura.store&gt;</span> · replies go to{' '}
            <span className="font-semibold text-ink-700">{storeInbox}</span>. If it lands in spam, mark it as “Not spam” —
            first emails from a new domain often do.
          </p>
        </div>
      </Modal>
    </div>
  )
}
