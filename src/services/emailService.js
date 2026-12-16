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
  async sendEmail({ to, toName, subject, text, templateKey, templateTitle }) {
    try {
      const { data, error } = await supabase.functions.invoke('send-email', {
        body: { to, toName, subject, text, templateKey, templateTitle },
      })
      if (error) {
        const message =
          error.message?.includes('Function not found') || error.message?.includes('404')
            ? 'The send-email function is not deployed yet. Run "supabase functions deploy send-email" (see supabase/functions/send-email/index.ts) and add the RESEND_API_KEY secret.'
            : getErrorMessage(error)
        return { error: message }
      }
      if (data?.ok === false) return { error: data.error || 'Sending failed' }
      return { data }
    } catch (e) {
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
