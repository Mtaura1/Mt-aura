import { supabase, getErrorMessage } from '../lib/supabase'
import { emailService } from './emailService'

/**
 * Admin operations service — products (scoped to the assigned admin),
 * inventory, orders, customers, returns, support and reports.
 * Super admins reuse the same functions without the adminId scope
 * (RLS grants them unrestricted access).
 */

const PRODUCT_SELECT =
  '*, category:categories(id, name, slug), owner:profiles!products_created_by_fkey(full_name), variants:product_variants(*, sort_order)'

export const adminService = {
  // ── Dashboard stats ─────────────────────────────────────────────────────
  async getAdminStats(adminId) {
    try {
      const stats = {
        products: 0,
        activeProducts: 0,
        lowStock: 0,
        orders: 0,
        pendingOrders: 0,
        revenue: 0,
        customers: 0,
        openReturns: 0,
        openTickets: 0,
        recentOrders: [],
      }

      let productQuery = supabase
        .from('products')
        .select('id, status, stock, price, sold_count', { count: 'exact' })
      if (adminId) productQuery = productQuery.or(`created_by.eq.${adminId},assigned_admin.eq.${adminId}`)
      const { data: products, count: productCount } = await productQuery
      stats.products = productCount || 0
      stats.activeProducts = (products || []).filter((p) => p.status === 'active').length
      stats.lowStock = (products || []).filter((p) => p.stock <= 10).length

      const { data: items } = await supabase
        .from('order_items')
        .select('unit_price, quantity, product_id, order:orders!inner(id, status, payment_status, created_at)')
      const myItems = adminId
        ? (items || []).filter((it) => (products || []).some((p) => p.id === it.product_id))
        : items || []
      const paidItems = myItems.filter((it) => it.order?.payment_status === 'paid' && it.order?.status !== 'cancelled')
      stats.revenue = paidItems.reduce((sum, it) => sum + Number(it.unit_price) * it.quantity, 0)
      const orderIds = new Set(myItems.map((it) => it.order?.id).filter(Boolean))
      stats.orders = orderIds.size
      stats.pendingOrders = new Set(
        myItems.filter((it) => ['pending', 'confirmed', 'processing'].includes(it.order?.status)).map((it) => it.order?.id)
      ).size

      const { count: customers } = await supabase
        .from('profiles')
        .select('id', { count: 'exact', head: true })
        .eq('role', 'customer')
      stats.customers = customers || 0

      const { count: openReturns } = await supabase
        .from('return_requests')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'pending')
      stats.openReturns = openReturns || 0

      const { count: openTickets } = await supabase
        .from('support_tickets')
        .select('id', { count: 'exact', head: true })
        .in('status', ['open', 'in_progress'])
      stats.openTickets = openTickets || 0

      const { data: recentOrders } = await supabase
        .from('orders')
        .select('id, order_number, total, status, payment_status, created_at, customer:profiles(full_name)')
        .order('created_at', { ascending: false })
        .limit(6)
      stats.recentOrders = recentOrders || []

      return { data: stats }
    } catch (error) {
      return { error: getErrorMessage(error) }
    }
  },

  // ── Products ────────────────────────────────────────────────────────────
  async listProducts({ adminId, page = 1, perPage = 10, search = '', status = '', categorySlug = '' } = {}) {
    try {
      let query = supabase.from('products').select(PRODUCT_SELECT, { count: 'exact' })
      if (adminId) query = query.or(`created_by.eq.${adminId},assigned_admin.eq.${adminId}`)
      if (search) query = query.ilike('name', `%${search}%`)
      if (status) query = query.eq('status', status)
      if (categorySlug) query = query.eq('categories.slug', categorySlug)
      query = query.order('created_at', { ascending: false })
      const { data, count, error } = await query.range((page - 1) * perPage, page * perPage - 1)
      if (error) throw error
      return {
        items: data || [],
        total: count || 0,
        pages: Math.max(1, Math.ceil((count || 0) / perPage)),
      }
    } catch (error) {
      return { items: [], total: 0, pages: 1, error: getErrorMessage(error) }
    }
  },

  async getProduct(id) {
    try {
      const { data, error } = await supabase.from('products').select(PRODUCT_SELECT).eq('id', id).single()
      if (error) throw error
      return { data }
    } catch (error) {
      return { error: getErrorMessage(error) }
    }
  },

  /**
   * Replace the full variant set of a product (color / size / material rows).
   * Simple and predictable: delete the old rows, insert the new ones.
   * Each row may carry its own image_url — the storefront swaps to that
   * photo when the customer picks the option (e.g. the color).
   */
  async replaceVariants(productId, variants = []) {
    try {
      const rows = (variants || [])
        .map((v, i) => ({
          product_id: productId,
          color: String(v.color || '').trim(),
          size: String(v.size || '').trim(),
          material: String(v.material || '').trim(),
          sku: String(v.sku || '').trim(),
          price_delta: Number(v.price_delta) || 0,
          stock: v.stock === '' || v.stock === null || v.stock === undefined ? null : Math.max(0, Math.floor(Number(v.stock))),
          image_url: String(v.image_url || '').trim() || null,
          is_active: v.is_active !== false,
          sort_order: i,
        }))
      // Skip rows that carry no attribute at all
      const meaningful = rows.filter((r) => r.color || r.size || r.material || r.sku)
      const { error: delErr } = await supabase.from('product_variants').delete().eq('product_id', productId)
      if (delErr) throw delErr
      if (meaningful.length > 0) {
        const { error: insErr } = await supabase.from('product_variants').insert(meaningful)
        if (insErr) throw insErr
      }
      return {}
    } catch (error) {
      return { error: getErrorMessage(error) }
    }
  },

  async createProduct({ adminId, values }) {
    try {
      const { data, error } = await supabase
        .from('products')
        .insert({
          ...values,
          created_by: adminId,
          assigned_admin: values.assigned_admin || adminId,
        })
        .select()
        .single()
      if (error) throw error
      return { data }
    } catch (error) {
      return { error: getErrorMessage(error) }
    }
  },

  async updateProduct(id, values) {
    try {
      const { data, error } = await supabase.from('products').update(values).eq('id', id).select().single()
      if (error) throw error
      return { data }
    } catch (error) {
      return { error: getErrorMessage(error) }
    }
  },

  async deleteProduct(id) {
    const { error } = await supabase.from('products').delete().eq('id', id)
    return error ? { error: getErrorMessage(error) } : {}
  },

  async setProductStatus(id, status) {
    const { error } = await supabase.from('products').update({ status }).eq('id', id)
    return error ? { error: getErrorMessage(error) } : {}
  },

  async toggleFeatured(id, featured) {
    const { error } = await supabase.from('products').update({ featured }).eq('id', id)
    return error ? { error: getErrorMessage(error) } : {}
  },

  // ── Featured Products (curated storefront strip, see featured_products) ──
  // Every entry can carry a custom picture uploaded by the team and a manual
  // sort order — everything is manageable from the Featured Products page.
  async listFeaturedProducts() {
    try {
      const { data, error } = await supabase
        .from('featured_products')
        .select(
          '*, product:products(id, name, slug, price, compare_price, images, stock, status, featured)'
        )
        .order('sort_order', { ascending: true })
        .order('created_at', { ascending: false })
      if (error) throw error
      return { data: data || [] }
    } catch (error) {
      return { error: getErrorMessage(error) }
    }
  },

  async saveFeaturedProduct({ id, productId, customImage, isActive, sortOrder, adminId }) {
    try {
      const row = {
        product_id: productId || null,
        custom_image: (customImage || '').trim() || null,
        is_active: !!isActive,
        sort_order: Number(sortOrder) || 0,
      }
      if (!row.product_id) throw new Error('Pick a product to feature.')

      if (id) {
        const { error } = await supabase.from('featured_products').update(row).eq('id', id)
        if (error) throw error
      } else {
        const { error } = await supabase
          .from('featured_products')
          .insert({ ...row, created_by: adminId || null })
        if (error) throw error
      }
      // Keep the legacy column in sync so older queries stay truthful.
      if (row.product_id) {
        await supabase.from('products').update({ featured: row.is_active }).eq('id', row.product_id)
      }
      return {}
    } catch (error) {
      return { error: getErrorMessage(error) }
    }
  },

  async deleteFeaturedProduct(id, productId) {
    try {
      const { error } = await supabase.from('featured_products').delete().eq('id', id)
      if (error) throw error
      if (productId) {
        await supabase.from('products').update({ featured: false }).eq('id', productId)
      }
      return {}
    } catch (error) {
      return { error: getErrorMessage(error) }
    }
  },

  // ── Flash Sales (admin-curated promo videos linked to a product) ────────
  async listFlashSales() {
    try {
      const { data, error } = await supabase
        .from('flash_sales')
        .select(
          '*, product:products(id, name, slug, price, compare_price, images, stock, status)'
        )
        .order('sort_order', { ascending: true })
        .order('created_at', { ascending: false })
      if (error) throw error
      return { data: data || [] }
    } catch (error) {
      return { error: getErrorMessage(error) }
    }
  },

  async saveFlashSale({ id, title, subtitle, videoUrl, productId, isActive, sortOrder, endsAt, adminId }) {
    try {
      const row = {
        title: title.trim(),
        subtitle: (subtitle || '').trim(),
        video_url: (videoUrl || '').trim(),
        product_id: productId || null,
        is_active: !!isActive,
        sort_order: Number(sortOrder) || 0,
        ends_at: endsAt || null,
      }
      if (!row.title) throw new Error('Give the flash sale a title.')
      if (!row.video_url) throw new Error('Upload a video or paste a video URL.')

      if (id) {
        const { error } = await supabase.from('flash_sales').update(row).eq('id', id)
        if (error) throw error
      } else {
        const { error } = await supabase
          .from('flash_sales')
          .insert({ ...row, created_by: adminId || null })
        if (error) throw error
      }
      return {}
    } catch (error) {
      return { error: getErrorMessage(error) }
    }
  },

  async deleteFlashSale(id) {
    try {
      const { error } = await supabase.from('flash_sales').delete().eq('id', id)
      if (error) throw error
      return {}
    } catch (error) {
      return { error: getErrorMessage(error) }
    }
  },

  // ── Inventory ───────────────────────────────────────────────────────────
  async listInventory({ adminId, page = 1, perPage = 12, search = '', lowOnly = false } = {}) {
    try {
      let query = supabase
        .from('products')
        .select('id, name, sku, stock, low_stock_threshold, status, images, updated_at, category:categories(name)', { count: 'exact' })
      if (adminId) query = query.or(`created_by.eq.${adminId},assigned_admin.eq.${adminId}`)
      if (search) query = query.or(`name.ilike.%${search}%,sku.ilike.%${search}%`)
      if (lowOnly) query = query.lte('stock', 10)
      query = query.order('stock', { ascending: true })
      const { data, count, error } = await query.range((page - 1) * perPage, page * perPage - 1)
      if (error) throw error
      return {
        items: data || [],
        total: count || 0,
        pages: Math.max(1, Math.ceil((count || 0) / perPage)),
      }
    } catch (error) {
      return { items: [], total: 0, pages: 1, error: getErrorMessage(error) }
    }
  },

  async updateStock(id, { stock, lowStockThreshold }) {
    try {
      const patch = {}
      if (stock !== undefined) patch.stock = Number(stock)
      if (lowStockThreshold !== undefined) patch.low_stock_threshold = Number(lowStockThreshold)
      const { error } = await supabase.from('products').update(patch).eq('id', id)
      if (error) throw error
      return {}
    } catch (error) {
      return { error: getErrorMessage(error) }
    }
  },

  async bulkRestock(ids, addQuantity) {
    try {
      for (const id of ids) {
        const { data } = await supabase.from('products').select('stock').eq('id', id).single()
        await supabase
          .from('products')
          .update({ stock: (data?.stock || 0) + Number(addQuantity) })
          .eq('id', id)
      }
      return {}
    } catch (error) {
      return { error: getErrorMessage(error) }
    }
  },

  // ── Orders ──────────────────────────────────────────────────────────────
  async listOrders({ page = 1, perPage = 10, status = '', paymentStatus = '', search = '' } = {}) {
    try {
      let query = supabase
        .from('orders')
        .select('*, customer:profiles(full_name, email), placed_via, guest_phone, shipping_address', { count: 'exact' })
      if (status) query = query.eq('status', status)
      if (paymentStatus) query = query.eq('payment_status', paymentStatus)
      if (search) {
        query = query.or(
          `order_number.ilike.%${search}%,customer.full_name.ilike.%${search}%,guest_phone.ilike.%${search}%`
        )
      }
      query = query.order('created_at', { ascending: false })
      const { data, count, error } = await query.range((page - 1) * perPage, page * perPage - 1)
      if (error) throw error
      return {
        items: data || [],
        total: count || 0,
        pages: Math.max(1, Math.ceil((count || 0) / perPage)),
      }
    } catch (error) {
      return { items: [], total: 0, pages: 1, error: getErrorMessage(error) }
    }
  },

  async getOrderDetail(id) {
    try {
      const { data, error } = await supabase
        .from('orders')
        .select(
          '*, customer:profiles!orders_customer_id_fkey(id, full_name, email, phone, avatar_url), items:order_items(*, product:products(id, slug, images)), payment:payments(*), returns:return_requests(*, item:order_items(product_name, quantity, unit_price))'
        )
        .eq('id', id)
        .single()
      if (error) throw error
      return { data }
    } catch (error) {
      return { error: getErrorMessage(error) }
    }
  },

  async updateOrderStatus(id, status, staffId, opts = {}) {
    try {
      const { data, error } = await supabase
        .from('orders')
        .update({ status })
        .eq('id', id)
        .select()
        .single()
      if (error) throw error
      // Customer notification is written by the DB trigger (orders_history_log),
      // which skips guest orders (no account → no notifications.user_id).
      // Inserting one here too would duplicate member notifications and crash
      // guest orders with a NOT NULL violation.
      // Branded status email — fire-and-forget; the edge function resolves the
      // recipient (member profile or guest shipping email) from the order.
      // The staff member can skip it ("email the customer" checkbox).
      const emailCustomer = opts?.emailCustomer !== false
      if (emailCustomer && ['confirmed', 'processing', 'shipped', 'delivered', 'cancelled'].includes(status)) {
        emailService.sendOrderEmail(data.order_number, `status_${status}`)
      }
      return { data }
    } catch (error) {
      return { error: getErrorMessage(error) }
    }
  },

  async updatePaymentStatus(orderId, paymentStatus, opts = {}) {
    try {
      const { data, error } = await supabase
        .from('orders')
        .update({ payment_status: paymentStatus })
        .eq('id', orderId)
        .select()
        .single()
      if (error) throw error
      await supabase.from('payments').update({ status: paymentStatus }).eq('order_id', orderId)
      // Branded payment email — customer learns the payment outcome instantly
      // (skipped when the staff member unticks "email the customer").
      const emailCustomer = opts?.emailCustomer !== false
      if (paymentStatus === 'paid' && emailCustomer) emailService.sendOrderEmail(data.order_number, 'payment_paid')
      if (paymentStatus === 'refunded' && emailCustomer) emailService.sendOrderEmail(data.order_number, 'payment_refunded')
      return { data }
    } catch (error) {
      return { error: getErrorMessage(error) }
    }
  },

  /** Save the carrier + tracking number on an order (shown on the tracking timeline). */
  async updateOrderTracking(orderId, { trackingNumber, carrier }) {
    try {
      const { data, error } = await supabase
        .from('orders')
        .update({
          tracking_number: trackingNumber?.trim() || null,
          carrier: carrier?.trim() || null,
        })
        .eq('id', orderId)
        .select()
        .single()
      if (error) throw error
      if (data?.customer_id && trackingNumber?.trim()) {
        await supabase.from('notifications').insert({
          user_id: data.customer_id,
          title: 'Tracking number available',
          message: `Track ${data.order_number} with ${carrier?.trim() || 'the carrier'} — tracking number ${trackingNumber.trim()}.`,
          type: 'order',
          link: '/account/orders',
        })
      }
      // Branded tracking email — also covers guest orders (email from the
      // order's shipping address, resolved server-side).
      if (trackingNumber?.trim()) emailService.sendOrderEmail(data.order_number, 'tracking_added')
      return { data }
    } catch (error) {
      return { error: getErrorMessage(error) }
    }
  },

  // ── Customers ───────────────────────────────────────────────────────────
  async listCustomers({ page = 1, perPage = 12, search = '' } = {}) {
    try {
      let query = supabase
        .from('profiles')
        .select('*', { count: 'exact' })
        .eq('role', 'customer')
      if (search) query = query.or(`full_name.ilike.%${search}%,email.ilike.%${search}%`)
      query = query.order('created_at', { ascending: false })
      const { data, count, error } = await query.range((page - 1) * perPage, page * perPage - 1)
      if (error) throw error

      // Order spend per customer (single aggregate query)
      const { data: orders } = await supabase
        .from('orders')
        .select('customer_id, total, payment_status, status')
      const summary = {}
      ;(orders || []).forEach((o) => {
        if (o.status === 'cancelled') return
        const paid = o.payment_status === 'paid'
        summary[o.customer_id] = summary[o.customer_id] || { orderCount: 0, totalSpent: 0 }
        summary[o.customer_id].orderCount += 1
        if (paid) summary[o.customer_id].totalSpent += Number(o.total)
      })
      const items = (data || []).map((profile) => ({
        ...profile,
        order_count: summary[profile.id]?.orderCount || 0,
        total_spent: summary[profile.id]?.totalSpent || 0,
      }))
      return {
        items,
        total: count || 0,
        pages: Math.max(1, Math.ceil((count || 0) / perPage)),
      }
    } catch (error) {
      return { items: [], total: 0, pages: 1, error: getErrorMessage(error) }
    }
  },

  async getCustomerOrders(customerId, limit = 5) {
    try {
      const { data, error } = await supabase
        .from('orders')
        .select('id, order_number, total, status, payment_status, created_at')
        .eq('customer_id', customerId)
        .order('created_at', { ascending: false })
        .limit(limit)
      if (error) throw error
      return { data: data || [] }
    } catch (error) {
      return { data: [] }
    }
  },

  // ── Returns ─────────────────────────────────────────────────────────────
  async listReturns({ page = 1, perPage = 10, status = '' } = {}) {
    try {
      let query = supabase
        .from('return_requests')
        .select(
          '*, order:orders(order_number, total, id), item:order_items(product_name, quantity, unit_price), requester:profiles!return_requests_user_id_fkey(full_name, email)',
          { count: 'exact' }
        )
      if (status) query = query.eq('status', status)
      query = query.order('created_at', { ascending: false })
      const { data, count, error } = await query.range((page - 1) * perPage, page * perPage - 1)
      if (error) throw error
      return {
        items: data || [],
        total: count || 0,
        pages: Math.max(1, Math.ceil((count || 0) / perPage)),
      }
    } catch (error) {
      return { items: [], total: 0, pages: 1, error: getErrorMessage(error) }
    }
  },

  async updateReturnStatus(id, { status, handledBy, adminNote, refundAmount }) {
    try {
      const { data, error } = await supabase
        .from('return_requests')
        .update({
          status,
          handled_by: handledBy || null,
          admin_note: adminNote || null,
          refund_amount: refundAmount !== undefined ? refundAmount : null,
        })
        .eq('id', id)
        .select()
        .single()
      if (error) throw error

      if (status === 'approved') {
        await supabase.from('refunds').insert({
          return_request_id: id,
          order_id: data.order_id,
          amount: refundAmount || 0,
          status: 'pending',
        })
      }

      await supabase.from('notifications').insert({
        user_id: data.user_id,
        title: `Return request ${status}`,
        message:
          status === 'approved'
            ? 'Good news! Your return request was approved and a refund is being processed.'
            : status === 'rejected'
            ? 'Your return request was reviewed and declined. See the note for details.'
            : status === 'completed'
            ? 'Your refund has been completed.'
            : 'Your return request is being reviewed.',
        type: 'return',
        link: '/account/returns',
      })
      return { data }
    } catch (error) {
      return { error: getErrorMessage(error) }
    }
  },

  // ── Support ─────────────────────────────────────────────────────────────
  async listTickets({ page = 1, perPage = 10, status = '', search = '', assignment = '', myId = '' } = {}) {
    try {
      const build = (withAssignee) => {
        let q = supabase
          .from('support_tickets')
          .select(
            withAssignee
              ? '*, user:profiles!support_tickets_user_id_fkey(full_name, email, role), assignee:profiles!support_tickets_assigned_to_fkey(id, full_name, email, role, avatar_url), order:orders(order_number, total, status)'
              : '*, user:profiles!support_tickets_user_id_fkey(full_name, email, role), order:orders(order_number, total, status)',
            { count: 'exact' }
          )
        if (status) q = q.eq('status', status)
        if (assignment === 'queue') q = q.is('assigned_to', null)
        if (assignment === 'mine') q = q.eq('assigned_to', myId || '00000000-0000-0000-0000-000000000000')
        if (search) q = q.or(`subject.ilike.%${search}%,message.ilike.%${search}%`)
        // Queue first (unassigned oldest→newest handled by RLS + sort), newest activity first
        return q.order('created_at', { ascending: false }).range((page - 1) * perPage, page * perPage - 1)
      }
      let { data, count, error } = await build(true)
      // Migration/embed not applied yet → retry without the assignee or order embed.
      if (error && /relationship|orders|assigned_to_fkey/i.test(error.message || '')) {
        ;({ data, count, error } = await build(false))
      }
      if (error) throw error
      return {
        items: data || [],
        total: count || 0,
        pages: Math.max(1, Math.ceil((count || 0) / perPage)),
      }
    } catch (error) {
      return { items: [], total: 0, pages: 1, error: getErrorMessage(error) }
    }
  },

  /** Active staff members for the "assign chat" dropdown. */
  async listStaff() {
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, full_name, email, role, avatar_url')
        .in('role', ['admin', 'super_admin'])
        .eq('status', 'active')
        .order('full_name', { ascending: true })
      if (error) throw error
      return { data: data || [] }
    } catch (error) {
      return { data: [], error: getErrorMessage(error) }
    }
  },

  /** Assign / claim / release a support chat via the queue dispatcher RPC. */
  async assignTicket(ticketId, assigneeId = null) {
    try {
      const { data, error } = await supabase.rpc('assign_support_ticket', {
        p_ticket_id: ticketId,
        p_assignee: assigneeId,
      })
      if (error) throw error
      return { data }
    } catch (error) {
      const msg = error?.message || String(error)
      if (/function .*assign_support_ticket.*does not exist|schema cache/i.test(msg)) {
        return { error: 'Run database/support_assignment_queue.sql in Supabase to enable chat assignment.' }
      }
      return { error: getErrorMessage(error) }
    }
  },

  async updateTicketStatus(id, status, assignedTo) {
    try {
      const patch = { status }
      if (assignedTo) patch.assigned_to = assignedTo
      const { data, error } = await supabase.from('support_tickets').update(patch).eq('id', id).select().single()
      if (error) throw error
      return { data }
    } catch (error) {
      return { error: getErrorMessage(error) }
    }
  },

  /** Link (or unlink) an order to a support ticket and return the ticket with the order embed. */
  async setTicketOrder(ticketId, orderId) {
    try {
      const { data, error } = await supabase
        .from('support_tickets')
        .update({ order_id: orderId || null })
        .eq('id', ticketId)
        .select(
          '*, order:orders(id, order_number, total, status, payment_status, created_at, tracking_number, carrier)'
        )
        .single()
      if (error) throw error
      return { data }
    } catch (error) {
      const msg = error?.message || String(error)
      if (/order_id|relationship|orders/i.test(msg)) {
        return { error: 'Run the update_support_coupons_pkr.sql migration in Supabase to enable order-linked tickets.' }
      }
      return { error: getErrorMessage(error) }
    }
  },

  /**
   * Issue a goodwill coupon to a customer from a support conversation.
   * Creates a personal, single-use code in support_coupons, notifies the
   * customer in-app and returns the row (including the generated code).
   */
  async issueSupportCoupon({
    userId,
    orderId = null,
    ticketId = null,
    createdBy,
    discountType = 'fixed',
    discountValue,
    minSubtotal = 0,
    validDays = 14,
    note = '',
  }) {
    try {
      const code = `AURA-${Math.random().toString(36).slice(2, 8).toUpperCase()}`
      const expiresAt = new Date(Date.now() + Math.max(1, Number(validDays) || 14) * 864e5).toISOString()
      const { data, error } = await supabase
        .from('support_coupons')
        .insert({
          code,
          user_id: userId,
          order_id: orderId || null,
          ticket_id: ticketId || null,
          discount_type: discountType === 'percentage' ? 'percentage' : 'fixed',
          discount_value: Number(discountValue) || 0,
          min_subtotal: Number(minSubtotal) || 0,
          expires_at: expiresAt,
          note: note || '',
          created_by: createdBy || null,
        })
        .select()
        .single()
      if (error) throw error

      const valueLabel =
        data.discount_type === 'percentage'
          ? `${data.discount_value}% off`
          : `Rs ${data.discount_value} off`
      await supabase.from('notifications').insert({
        user_id: userId,
        title: 'A coupon from MT Aura support',
        message: `We are sorry about the trouble. Here is ${valueLabel} as a goodwill gesture — use code ${code} at checkout (valid until ${expiresAt.slice(0, 10)}).`,
        type: 'promo',
        link: '/account/support',
      })
      return { data }
    } catch (error) {
      return { error: getErrorMessage(error) }
    }
  },

  /** Coupons already issued for a customer / order / ticket. */
  async listSupportCoupons({ userId, orderId = '', ticketId = '' } = {}) {
    try {
      let query = supabase
        .from('support_coupons')
        .select('*, order:orders(order_number, total, status), issuedBy:profiles!support_coupons_created_by_fkey(full_name)')
        .order('created_at', { ascending: false })
        .limit(20)
      if (userId) query = query.eq('user_id', userId)
      if (orderId) query = query.eq('order_id', orderId)
      if (ticketId) query = query.eq('ticket_id', ticketId)
      const { data, error } = await query
      if (error) throw error
      return { data: data || [] }
    } catch (error) {
      return { data: [], error: getErrorMessage(error) }
    }
  },

  // ── Support scripts (canned responses) ───────────────────────────────────
  /** Script library for the support inbox. `activeOnly` powers the live picker. */
  async listSupportScripts({ activeOnly = false } = {}) {
    try {
      let query = supabase
        .from('support_scripts')
        .select('*')
        .order('sort_order', { ascending: true })
        .order('created_at', { ascending: true })
      if (activeOnly) query = query.eq('is_active', true)
      const { data, error } = await query
      if (error) throw error
      return { data: data || [] }
    } catch (error) {
      const msg = getErrorMessage(error)
      if (/support_scripts|schema cache|does not exist/i.test(msg)) {
        return { data: [], error: 'Run the support_chat_power_pack.sql migration in Supabase to enable the script library.' }
      }
      return { data: [], error: msg }
    }
  },

  async createSupportScript(payload) {
    try {
      const { data, error } = await supabase
        .from('support_scripts')
        .insert({
          title: payload.title,
          category: payload.category || 'General',
          body: payload.body,
          trigger_keywords: payload.trigger_keywords || [],
          icon: payload.icon || 'message',
          is_active: payload.is_active ?? true,
          sort_order: Number(payload.sort_order) || 0,
          created_by: payload.createdBy || null,
        })
        .select()
        .single()
      if (error) throw error
      return { data }
    } catch (error) {
      return { error: getErrorMessage(error) }
    }
  },

  async updateSupportScript(id, patch) {
    try {
      const clean = {}
      if ('title' in patch) clean.title = patch.title
      if ('category' in patch) clean.category = patch.category
      if ('body' in patch) clean.body = patch.body
      if ('trigger_keywords' in patch) clean.trigger_keywords = patch.trigger_keywords
      if ('icon' in patch) clean.icon = patch.icon
      if ('is_active' in patch) clean.is_active = patch.is_active
      if ('sort_order' in patch) clean.sort_order = Number(patch.sort_order) || 0
      const { data, error } = await supabase
        .from('support_scripts')
        .update(clean)
        .eq('id', id)
        .select()
        .single()
      if (error) throw error
      return { data }
    } catch (error) {
      return { error: getErrorMessage(error) }
    }
  },

  /** Deleting a script is super-admin only (enforced again by RLS). */
  async deleteSupportScript(id) {
    try {
      const { error } = await supabase.from('support_scripts').delete().eq('id', id)
      if (error) throw error
      return {}
    } catch (error) {
      const msg = getErrorMessage(error)
      if (/row-level security|permission/i.test(msg)) {
        return { error: 'Only a super admin can delete scripts. Deactivate it instead.' }
      }
      return { error: msg }
    }
  },

  /** Fire-and-forget usage counter for script analytics. */
  async bumpSupportScriptUsage(scriptId) {
    try {
      await supabase.rpc('bump_support_script_usage', { p_script_id: scriptId })
    } catch {
      /* analytics only — never surface errors */
    }
    return {}
  },

  /**
   * Issue a refund from inside a support conversation.
   * Calls the issue_support_refund RPC which validates staff, records the
   * refund (pending) in the refunds queue and notifies the customer in-app.
   */
  async issueSupportRefund({ orderId, amount, ticketId = null, note = '', staffId = null }) {
    try {
      const { data, error } = await supabase.rpc('issue_support_refund', {
        p_order_id: orderId,
        p_amount: Number(amount),
        p_ticket_id: ticketId || null,
        p_note: note || '',
        p_staff_id: staffId || null,
      })
      if (error) throw error
      return { data }
    } catch (error) {
      const msg = getErrorMessage(error)
      if (/issue_support_refund|schema cache|Could not find the function/i.test(msg)) {
        return { error: 'Run the support_chat_power_pack.sql migration in Supabase to enable refunds from chat.' }
      }
      return { error: msg }
    }
  },

  /** Refund records for one order (shown in the live order panel). */
  async listOrderRefunds(orderId) {
    try {
      const { data, error } = await supabase
        .from('refunds')
        .select('*')
        .eq('order_id', orderId)
        .order('created_at', { ascending: false })
      if (error) throw error
      return { data: data || [] }
    } catch (error) {
      return { data: [], error: getErrorMessage(error) }
    }
  },

  // ── Reports ─────────────────────────────────────────────────────────────
  /**
   * Sales report between two ISO dates.
   * Returns { summary, daily, topProducts, statusBreakdown }
   */
  async getSalesReport({ from, to, adminId } = {}) {
    try {
      let itemsQuery = supabase
        .from('order_items')
        .select('product_id, product_name, unit_price, quantity, subtotal, order:orders!inner(id, status, payment_status, created_at, customer_id)')
        .gte('order.created_at', from)
        .lte('order.created_at', to)
      const { data: items, error } = await itemsQuery
      if (error) throw error

      let myItems = items || []
      if (adminId) {
        const { data: myProducts } = await supabase
          .from('products')
          .select('id')
          .or(`created_by.eq.${adminId},assigned_admin.eq.${adminId}`)
        const idSet = new Set((myProducts || []).map((p) => p.id))
        myItems = myItems.filter((it) => idSet.has(it.product_id))
      }

      const valid = myItems.filter((it) => it.order?.status !== 'cancelled')
      const paid = valid.filter((it) => it.order?.payment_status === 'paid')

      const summary = {
        orders: new Set(valid.map((it) => it.order?.id)).size,
        unitsSold: valid.reduce((s, it) => s + it.quantity, 0),
        revenue: paid.reduce((s, it) => s + Number(it.subtotal), 0),
        avgOrderValue: 0,
      }
      summary.avgOrderValue = summary.orders ? summary.revenue / summary.orders : 0

      // Daily revenue
      const dailyMap = {}
      paid.forEach((it) => {
        const day = (it.order?.created_at || '').slice(0, 10)
        dailyMap[day] = (dailyMap[day] || 0) + Number(it.subtotal)
      })
      const daily = Object.entries(dailyMap)
        .map(([date, revenue]) => ({ date, revenue: Number(revenue.toFixed(2)) }))
        .sort((a, b) => a.date.localeCompare(b.date))

      // Top products
      const productMap = {}
      valid.forEach((it) => {
        const key = it.product_id
        productMap[key] = productMap[key] || { product_id: key, name: it.product_name, units: 0, revenue: 0 }
        productMap[key].units += it.quantity
        productMap[key].revenue += Number(it.subtotal)
      })
      const topProducts = Object.values(productMap)
        .sort((a, b) => b.revenue - a.revenue)
        .slice(0, 10)

      // Order status breakdown
      const statusCount = {}
      myItems.forEach((it) => {
        const s = it.order?.status
        if (s) statusCount[s] = (statusCount[s] || 0) + 1
      })

      return { data: { summary, daily, topProducts, statusBreakdown: statusCount } }
    } catch (error) {
      return { error: getErrorMessage(error) }
    }
  },
}
