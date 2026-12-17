import { supabase, getErrorMessage } from '../lib/supabase'
import { buildEmailVars, fillEmailVars } from '../components/support/emailVars'

/**
 * Email Center service — prompt templates, autofill data and sending through
 * the send-email edge function (Resend). Works for both the admin and the
 * super admin console.
 */

const TEMPLATE_SELECT = 'id, key, title, category, subject, body, variables, is_active, sort_order, updated_at'

export const emailService = {
  // ── Templates ─────────────────────────────────────────────────────────────
  async listTemplates({ search = '', category = '' } = {}) {
    try {
      let q = supabase
        .from('email_templates')
        .select(TEMPLATE_SELECT)
        .eq('is_active', true)
        .order('sort_order')
      if (category) q = q.eq('category', category)
      if (search) q = q.or(`title.ilike.%${search}%,subject.ilike.%${search}%,key.ilike.%${search}%`)
      const { data, error } = await q
      if (error) return { error: getErrorMessage(error) }
      return { data: data || [] }
    } catch (e) {
      return { error: getErrorMessage(e) }
    }
  },

  async listCategories() {
    try {
      const { data, error } = await supabase
        .from('email_templates')
        .select('category')
        .eq('is_active', true)
      if (error) return { error: getErrorMessage(error) }
      const counts = {}
      for (const row of data || []) counts[row.category] = (counts[row.category] || 0) + 1
      return { data: Object.entries(counts).map(([name, count]) => ({ name, count })).sort((a, b) => a.name.localeCompare(b.name)) }
    } catch (e) {
      return { error: getErrorMessage(e) }
    }
  },

  async getTemplate(id) {
    try {
      const { data, error } = await supabase.from('email_templates').select(TEMPLATE_SELECT).eq('id', id).single()
      if (error) return { error: getErrorMessage(error) }
      return { data }
    } catch (e) {
      return { error: getErrorMessage(e) }
    }
  },

  async saveTemplate(id, patch) {
    try {
      const { error } = await supabase
        .from('email_templates')
        .update({ ...patch, updated_at: new Date().toISOString() })
        .eq('id', id)
      if (error) return { error: getErrorMessage(error) }
      return { data: true }
    } catch (e) {
      return { error: getErrorMessage(e) }
    }
  },

  async createTemplate(payload) {
    try {
      const { data, error } = await supabase.from('email_templates').insert(payload).select().single()
      if (error) return { error: getErrorMessage(error) }
      return { data }
    } catch (e) {
      return { error: getErrorMessage(e) }
    }
  },

  // ── Autofill: customer + order context ────────────────────────────────────
  /**
   * Resolve a customer by email (or a profile id) with their latest order.
   * Returns the profile, the order (when found) and the filled variable map.
   */
  async resolveRecipient({ email = '', orderNumber = '' } = {}) {
    try {
      let customer = null
      let order = null

      if (email) {
        const { data: profile } = await supabase
          .from('profiles')
          .select('id, full_name, email, phone')
          .ilike('email', email.trim())
          .maybeSingle()
        customer = profile || null
      }

      if (orderNumber) {
        const { data: found } = await supabase
          .from('orders')
          .select(
            'id, order_number, status, total, payment_status, payment_method, tracking_number, carrier, created_at, items:order_items(quantity), customer:profiles!orders_customer_id_fkey(id, full_name, email, phone), shipping_address, payment:payments(method, amount, status)'
          )
          .eq('order_number', orderNumber.trim())
          .maybeSingle()
        order = found || null
        if (order && !customer) customer = order.customer
      } else if (customer) {
        const { data: latest } = await supabase
          .from('orders')
          .select(
            'id, order_number, status, total, payment_status, payment_method, tracking_number, carrier, created_at, items:order_items(quantity), shipping_address, payment:payments(method, amount, status)'
          )
          .eq('customer_id', customer.id)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle()
        order = latest || null
      }

      if (!customer && !order) return { data: null, error: null }

      const vars = buildEmailVars({ customer, order, extra: { agent_name: '' } })
      return {
        data: {
          customer,
          order,
          vars,
          recipientEmail: customer?.email || '',
          recipientName: customer?.full_name || '',
        },
      }
    } catch (e) {
      return { error: getErrorMessage(e) }
    }
  },

  /** Fill tokens into a subject + body pair. */
  fill({ subject, body }, vars) {
    return {
      subject: fillEmailVars(subject, vars),
      body: fillEmailVars(body, vars),
    }
  },

  // ── Sending ───────────────────────────────────────────────────────────────
  // Low-level POST to the send-email edge function. Raw fetch (instead of
  // supabase.functions.invoke) so the detailed error body — including the
  // Resend failure reason and the fix hint — reaches the console UI.
  async callFunction(body) {
    const { data: sessionData } = await supabase.auth.getSession()
    const token = sessionData?.session?.access_token || ''
    const base = (import.meta.env.VITE_SUPABASE_URL || '')
      .trim()
      .replace(/^["']|["']$/g, '')
      .replace(/\/$/, '')
    const url = `${base}/functions/v1/send-email`
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(body),
    })
    let payload = null
    try {
      payload = await res.json()
    } catch {
      payload = null
    }
    return { res, payload }
  },

  notDeployedMessage() {
    return (
      'The send-email function is not deployed yet. In Supabase → Edge Functions create/deploy "send-email" ' +
      '(code: supabase/functions/send-email/index.ts) and add the RESEND_API_KEY secret, then try again.'
    )
  },

  /**
   * The request never got an answer at all — the function is not deployed,
   * or the whole Supabase project is paused. Give the exact next steps.
   */
  unreachableMessage() {
    return (
      'Could not reach the send-email function. 1) Deploy it: "supabase functions deploy send-email ' +
      '--project-ref vuucftbkkrcufkqhipfs" (code: supabase/functions/send-email) — an old deployment ' +
      'without CORS support also gives this error, so redeploy to pick up the fix. ' +
      '2) If the whole site also fails, the Supabase project is paused — restore it from the dashboard.'
    )
  },

  isNetworkError(e) {
    const msg = e?.message || String(e || '')
    return (
      msg.includes('Failed to fetch') || msg.includes('NetworkError') ||
      msg.includes('Load failed') || msg.includes('fetch failed')
    )
  },

  /** Combine the raw error with the fix hint returned by the function. */
  combineError(payload, fallback) {
    const parts = [payload?.error, payload?.hint].filter(Boolean)
    return parts.join(' — ') || fallback
  },

  async sendEmail({ to, toName, subject, text, html, templateKey, templateTitle }) {
    try {
      const { res, payload } = await this.callFunction({ to, toName, subject, text, html, templateKey, templateTitle })
      if (res.status === 404) return { error: this.notDeployedMessage() }
      if (!res.ok || payload?.ok === false) {
        return { error: this.combineError(payload, `Sending failed (HTTP ${res.status}). Check Supabase → Edge Functions → Logs for details.`) }
      }
      return { data: payload }
    } catch (e) {
      if (this.isNetworkError(e)) return { error: this.unreachableMessage() }
      return { error: getErrorMessage(e) }
    }
  },

  // ── Transactional order emails ────────────────────────────────────────────
  /**
   * Fire-and-forget branded order email (confirmation, payment, status,
   * tracking…). The edge function resolves the recipient + all details from
   * the order itself and renders the template server-side, so the client only
   * names the moment. NEVER throws — checkout and admin actions must not fail
   * because an email did.
   *   kinds: order_placed | payment_paid | payment_refunded |
   *          status_confirmed | status_processing | status_shipped |
   *          status_delivered | status_cancelled | tracking_added
   */
  async sendOrderEmail(orderNumber, kind) {
    if (!orderNumber || !kind) return
    try {
      const { res, payload } = await this.callFunction({ orderEmail: { orderNumber, kind } })
      if (!res.ok || payload?.ok === false) {
        console.warn(`order email (${kind}) not sent:`, payload?.error || `HTTP ${res.status}`)
      }
    } catch (e) {
      console.warn(`order email (${kind}) unreachable:`, e?.message || e)
    }
  },

  /**
   * Setup check — asks the edge function for the Resend config and the
   * verification status of every domain in the Resend account. Powers the
   * "Check Resend setup" button: it pinpoints exactly why sending fails.
   */
  async checkSetup() {
    try {
      const { res, payload } = await this.callFunction({ check: true })
      if (res.status === 404) return { error: this.notDeployedMessage() }
      if (!res.ok || payload?.ok === false) {
        return { error: this.combineError(payload, `Setup check failed (HTTP ${res.status}).`) }
      }
      return { data: payload.check }
    } catch (e) {
      if (this.isNetworkError(e)) return { error: this.unreachableMessage() }
      return { error: getErrorMessage(e) }
    }
  },

  // ── Sent log ──────────────────────────────────────────────────────────────
  async listLogs({ limit = 50 } = {}) {
    try {
      const { data, error } = await supabase
        .from('email_log')
        .select(
          'id, recipient_email, recipient_name, subject, template_key, template_title, status, error, sender_email, created_at, sender:profiles!email_log_sent_by_fkey(full_name)'
        )
        .order('created_at', { ascending: false })
        .limit(limit)
      if (error) return { error: getErrorMessage(error) }
      return { data: data || [] }
    } catch (e) {
      return { error: getErrorMessage(e) }
    }
  },

  async logStats() {
    try {
      const { count, error } = await supabase.from('email_log').select('id', { count: 'exact', head: true })
      if (error) return { error: getErrorMessage(error) }
      const { count: failed } = await supabase
        .from('email_log')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'failed')
      return { data: { total: count || 0, failed: failed || 0, sent: (count || 0) - (failed || 0) } }
    } catch (e) {
      return { error: getErrorMessage(e) }
    }
  },
}

export default emailService
