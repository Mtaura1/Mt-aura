import { supabase, getErrorMessage } from '../lib/supabase'

/**
 * Super Admin platform service — user administration (via secure RPCs),
 * roles & permissions, categories, payments, refunds, promotions,
 * banners, audit logs, platform settings and analytics.
 */

export const platformService = {
  // ── Platform stats ──────────────────────────────────────────────────────
  async getPlatformStats() {
    try {
      const [usersRes, ordersRes, productsRes, returnsRes, ticketsRes, reviewsRes] = await Promise.all([
        supabase.from('profiles').select('id, role, status, created_at'),
        supabase.from('orders').select('id, total, status, payment_status, created_at, payment_method'),
        supabase.from('products').select('id, status, stock', { count: 'exact' }),
        supabase.from('return_requests').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
        supabase.from('support_tickets').select('id', { count: 'exact', head: true }).in('status', ['open', 'in_progress']),
        supabase.from('reviews').select('id', { count: 'exact', head: true }),
      ])

      const users = usersRes.data || []
      const orders = ordersRes.data || []
      const paid = orders.filter((o) => o.payment_status === 'paid' && o.status !== 'cancelled')

      return {
        data: {
          totalUsers: users.length,
          customers: users.filter((u) => u.role === 'customer').length,
          admins: users.filter((u) => u.role === 'admin').length,
          banned: users.filter((u) => u.status === 'banned').length,
          newUsersThisWeek: users.filter(
            (u) => Date.now() - new Date(u.created_at).getTime() < 7 * 86400000
          ).length,
          totalOrders: orders.length,
          pendingOrders: orders.filter((o) => o.status === 'pending').length,
          totalRevenue: paid.reduce((s, o) => s + Number(o.total), 0),
          products: productsRes.count || 0,
          activeProducts: (productsRes.data || []).filter((p) => p.status === 'active').length,
          pendingReturns: returnsRes.count || 0,
          openTickets: ticketsRes.count || 0,
          reviews: reviewsRes.count || 0,
          recentUsers: [...users]
            .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
            .slice(0, 6),
        },
      }
    } catch (error) {
      return { error: getErrorMessage(error) }
    }
  },

  // ── User management (SECURITY DEFINER RPCs defined in database/schema.sql) ──
  async listUsers({ page = 1, perPage = 12, search = '', role = '', status = '' } = {}) {
    try {
      let query = supabase.from('profiles').select('*', { count: 'exact' })
      if (search) query = query.or(`full_name.ilike.%${search}%,email.ilike.%${search}%`)
      if (role) query = query.eq('role', role)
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

  async createUserAccount({ email, password, fullName, phone = '', role = 'customer' }) {
    try {
      const { data, error } = await supabase.rpc('admin_create_user', {
        p_email: email.trim().toLowerCase(),
        p_password: password,
        p_full_name: fullName.trim(),
        p_phone: phone,
        p_role: role,
      })
      if (error) throw error
      return { data }
    } catch (error) {
      return { error: getErrorMessage(error) }
    }
  },

  async updateUserRole(userId, role) {
    try {
      const { error } = await supabase.rpc('admin_update_user_role', {
        p_user_id: userId,
        p_role: role,
      })
      if (error) throw error
      return {}
    } catch (error) {
      return { error: getErrorMessage(error) }
    }
  },

  async setUserStatus(userId, status) {
    try {
      const { error } = await supabase.rpc('admin_set_user_status', {
        p_user_id: userId,
        p_status: status,
      })
      if (error) throw error
      return {}
    } catch (error) {
      return { error: getErrorMessage(error) }
    }
  },

  async deleteUser(userId) {
    try {
      const { error } = await supabase.rpc('admin_delete_user', { p_user_id: userId })
      if (error) throw error
      return {}
    } catch (error) {
      return { error: getErrorMessage(error) }
    }
  },

  async updateProfileAdmin(userId, patch) {
    try {
      const { data, error } = await supabase.from('profiles').update(patch).eq('id', userId).select().single()
      if (error) throw error
      return { data }
    } catch (error) {
      return { error: getErrorMessage(error) }
    }
  },

  // ── Roles & permissions ─────────────────────────────────────────────────
  async listRoles() {
    try {
      const { data, error } = await supabase
        .from('roles')
        .select('*, role_permissions(permissions(key, label, category))')
        .order('created_at')
      if (error) throw error
      return { data: data || [] }
    } catch (error) {
      return { data: [], error: getErrorMessage(error) }
    }
  },

  async createRole({ name, label, description }) {
    try {
      const { data, error } = await supabase
        .from('roles')
        .insert({ name, label, description, is_system: false })
        .select()
        .single()
      if (error) throw error
      return { data }
    } catch (error) {
      return { error: getErrorMessage(error) }
    }
  },

  async updateRole(id, patch) {
    const { data, error } = await supabase.from('roles').update(patch).eq('id', id).select().single()
    return error ? { error: getErrorMessage(error) } : { data }
  },

  async deleteRole(id) {
    const { error } = await supabase.from('roles').delete().eq('id', id).eq('is_system', false)
    return error ? { error: getErrorMessage(error) } : {}
  },

  async listPermissions() {
    try {
      const { data, error } = await supabase.from('permissions').select('*').order('category')
      if (error) throw error
      return { data: data || [] }
    } catch (error) {
      return { data: [], error: getErrorMessage(error) }
    }
  },

  async listRolePermissionKeys(roleId) {
    try {
      const { data, error } = await supabase
        .from('role_permissions')
        .select('permissions(key)')
        .eq('role_id', roleId)
      if (error) throw error
      return { data: (data || []).map((r) => r.permissions?.key).filter(Boolean) }
    } catch (error) {
      return { data: [] }
    }
  },

  async setRolePermissions(roleId, keys) {
    try {
      // Resolve permission ids
      const { data: perms, error: pErr } = await supabase.from('permissions').select('id, key')
      if (pErr) throw pErr
      const idByKey = new Map((perms || []).map((p) => [p.key, p.id]))

      const { error: delErr } = await supabase.from('role_permissions').delete().eq('role_id', roleId)
      if (delErr) throw delErr

      const rows = keys.map((key) => ({ role_id: roleId, permission_id: idByKey.get(key) })).filter((r) => r.permission_id)
      if (rows.length > 0) {
        const { error: insErr } = await supabase.from('role_permissions').insert(rows)
        if (insErr) throw insErr
      }
      return {}
    } catch (error) {
      return { error: getErrorMessage(error) }
    }
  },

  // ── Categories ──────────────────────────────────────────────────────────
  async listAllCategories({ withCounts = true } = {}) {
    try {
      const { data, error } = await supabase.from('categories').select('*').order('name')
      if (error) throw error
      if (!withCounts) return { data: data || [] }
      const { data: counts, error: cErr } = await supabase
        .from('products')
        .select('category_id', { count: 'exact' })
      const { data: products } = cErr ? { data: [] } : await supabase.from('products').select('category_id, status')
      const countMap = {}
      ;(products || []).forEach((p) => {
        if (p.category_id) countMap[p.category_id] = (countMap[p.category_id] || 0) + 1
      })
      return { data: (data || []).map((c) => ({ ...c, product_count: countMap[c.id] || 0 })) }
    } catch (error) {
      return { data: [], error: getErrorMessage(error) }
    }
  },

  async createCategory(values) {
    try {
      const { data, error } = await supabase.from('categories').insert(values).select().single()
      if (error) throw error
      return { data }
    } catch (error) {
      return { error: getErrorMessage(error) }
    }
  },

  async updateCategory(id, values) {
    const { data, error } = await supabase.from('categories').update(values).eq('id', id).select().single()
    return error ? { error: getErrorMessage(error) } : { data }
  },

  async deleteCategory(id) {
    const { error } = await supabase.from('categories').delete().eq('id', id)
    return error ? { error: getErrorMessage(error) } : {}
  },

  // ── Payments ────────────────────────────────────────────────────────────
  async listPayments({ page = 1, perPage = 12, status = '', search = '' } = {}) {
    try {
      let query = supabase
        .from('payments')
        .select('*, order:orders(order_number, customer:profiles(full_name, email))', { count: 'exact' })
      if (status) query = query.eq('status', status)
      if (search) query = query.ilike('orders.order_number', `%${search}%`)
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

  async updatePaymentStatus(id, status) {
    try {
      const { data, error } = await supabase
        .from('payments')
        .update({ status })
        .eq('id', id)
        .select('*, order:orders(order_number, customer_id)')
        .single()
      if (error) throw error
      if (data?.order?.customer_id) {
        await supabase.from('notifications').insert({
          user_id: data.order.customer_id,
          title: 'Payment status updated',
          message: `The payment for order ${data.order.order_number} is now ${status}.`,
          type: 'payment',
          link: '/account/orders',
        })
      }
      return { data }
    } catch (error) {
      return { error: getErrorMessage(error) }
    }
  },

  /** Bank-transfer proofs uploaded by buyers, newest first. */
  async listPaymentProofs(status = '') {
    try {
      let query = supabase
        .from('payment_proofs')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(50)
      if (status) query = query.eq('status', status)
      const { data, error } = await query
      if (error) throw error
      return { data: data || [] }
    } catch (error) {
      return { data: [], error: getErrorMessage(error) }
    }
  },

  /** Every proof submitted for ONE order — newest first (order detail page). */
  async listOrderPaymentProofs(orderId) {
    if (!orderId) return { data: [] }
    try {
      const { data, error } = await supabase
        .from('payment_proofs')
        .select('*')
        .eq('order_id', orderId)
        .order('created_at', { ascending: false })
      if (error) throw error
      return { data: data || [] }
    } catch (error) {
      return { data: [], error: getErrorMessage(error) }
    }
  },

  /**
   * Verify or reject a buyer's payment proof. The database RPC marks the
   * payment + order paid when verified and stamps the reviewer.
   */
  async reviewPaymentProof(proofId, decision) {
    try {
      const { data, error } = await supabase.rpc('review_payment_proof', {
        p_proof_id: proofId,
        p_decision: decision,
      })
      if (error) throw error
      return { data }
    } catch (error) {
      return { error: getErrorMessage(error) }
    }
  },

  /** Short-lived staff-only link for a private payment screenshot. */
  async getProofScreenshotUrl(path) {
    if (!path) return null
    try {
      const { data } = await supabase.storage.from('payment-proofs').createSignedUrl(path, 600)
      return data?.signedUrl || null
    } catch {
      return null
    }
  },

  // ── Refunds ─────────────────────────────────────────────────────────────
  async listRefunds({ page = 1, perPage = 12, status = '' } = {}) {
    try {
      let query = supabase
        .from('refunds')
        .select('*, order:orders(order_number, total, customer:profiles(full_name, email))', { count: 'exact' })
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

  async processRefund(id, decision, staffId) {
    try {
      const { data: refund, error } = await supabase
        .from('refunds')
        .update({
          status: decision === 'approve' ? 'completed' : 'rejected',
          processed_by: staffId || null,
          processed_at: new Date().toISOString(),
        })
        .eq('id', id)
        .select('*, order:orders(order_number, customer_id)')
        .single()
      if (error) throw error

      if (decision === 'approve' && refund?.order) {
        await supabase.from('orders').update({ payment_status: 'refunded' }).eq('id', refund.order_id)
        if (refund.return_request_id) {
          await supabase.from('return_requests').update({ status: 'completed' }).eq('id', refund.return_request_id)
        }
        await supabase.from('notifications').insert({
          user_id: refund.order.customer_id,
          title: 'Refund completed',
          message: `Your refund of $${Number(refund.amount).toFixed(2)} for order ${refund.order.order_number} has been completed.`,
          type: 'refund',
          link: '/account/returns',
        })
      }
      return { data: refund }
    } catch (error) {
      return { error: getErrorMessage(error) }
    }
  },

  // ── Promotions ──────────────────────────────────────────────────────────
  async listPromotions({ page = 1, perPage = 12 } = {}) {
    try {
      const { data, count, error } = await supabase
        .from('promotions')
        .select('*', { count: 'exact' })
        .order('created_at', { ascending: false })
        .range((page - 1) * perPage, page * perPage - 1)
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

  async createPromotion(values) {
    try {
      const { data, error } = await supabase
        .from('promotions')
        .insert({ ...values, code: (values.code || '').toUpperCase() })
        .select()
        .single()
      if (error) throw error
      return { data }
    } catch (error) {
      return { error: getErrorMessage(error) }
    }
  },

  async updatePromotion(id, values) {
    const { data, error } = await supabase.from('promotions').update(values).eq('id', id).select().single()
    return error ? { error: getErrorMessage(error) } : { data }
  },

  async deletePromotion(id) {
    const { error } = await supabase.from('promotions').delete().eq('id', id)
    return error ? { error: getErrorMessage(error) } : {}
  },

  // ── Banners ─────────────────────────────────────────────────────────────
  async listBanners() {
    try {
      const { data, error } = await supabase
        .from('banners')
        .select('*')
        .order('position')
        .order('sort_order')
      if (error) throw error
      return { data: data || [] }
    } catch (error) {
      return { data: [], error: getErrorMessage(error) }
    }
  },

  async createBanner(values) {
    try {
      const { data, error } = await supabase.from('banners').insert(values).select().single()
      if (error) throw error
      return { data }
    } catch (error) {
      return { error: getErrorMessage(error) }
    }
  },

  async updateBanner(id, values) {
    const { data, error } = await supabase.from('banners').update(values).eq('id', id).select().single()
    return error ? { error: getErrorMessage(error) } : { data }
  },

  async deleteBanner(id) {
    const { error } = await supabase.from('banners').delete().eq('id', id)
    return error ? { error: getErrorMessage(error) } : {}
  },

  // ── Audit logs ──────────────────────────────────────────────────────────
  async listAuditLogs({ page = 1, perPage = 15, entity = '', search = '' } = {}) {
    try {
      let query = supabase
        .from('audit_logs')
        .select('*, actor:profiles!audit_logs_actor_id_fkey(full_name, email, role)', { count: 'exact' })
      if (entity) query = query.eq('entity_type', entity)
      if (search) query = query.or(`action.ilike.%${search}%,entity_type.ilike.%${search}%`)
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

  async writeAuditLog({ actorId, action, entityType, entityId, details }) {
    try {
      await supabase.from('audit_logs').insert({
        actor_id: actorId,
        action,
        entity_type: entityType,
        entity_id: entityId || null,
        details: details || null,
      })
      return {}
    } catch {
      return {} // audit failures never block the UI
    }
  },

  // ── Platform settings ───────────────────────────────────────────────────
  async listSettings() {
    try {
      const { data, error } = await supabase.from('platform_settings').select('*').order('key')
      if (error) throw error
      return { data: data || [] }
    } catch (error) {
      return { data: [], error: getErrorMessage(error) }
    }
  },

  async updateSettings(entries) {
    try {
      const rows = Object.entries(entries).map(([key, value]) => ({ key, value }))
      if (rows.length === 0) return {}
      const { error } = await supabase.from('platform_settings').upsert(rows, { onConflict: 'key' })
      if (error) throw error
      return {}
    } catch (error) {
      return { error: getErrorMessage(error) }
    }
  },

  // ── Analytics (client-side aggregation) ─────────────────────────────────
  async getAnalytics({ days = 30 } = {}) {
    try {
      const since = new Date(Date.now() - days * 86400000).toISOString()

      const [ordersRes, itemsRes, usersRes, productsRes] = await Promise.all([
        supabase
          .from('orders')
          .select('id, total, status, payment_status, payment_method, created_at')
          .gte('created_at', since),
        supabase
          .from('order_items')
          .select('product_id, product_name, quantity, subtotal, order:orders!inner(id, created_at, status, payment_status)')
          .gte('order.created_at', since),
        supabase.from('profiles').select('id, role, created_at'),
        supabase.from('products').select('id, name, category_id, sold_count, price, category:categories(name)'),
      ])

      const orders = ordersRes.data || []
      const items = itemsRes.data || []
      const users = usersRes.data || []
      const products = productsRes.data || []

      const paidOrders = orders.filter((o) => o.payment_status === 'paid' && o.status !== 'cancelled')
      const paidOrderIds = new Set(paidOrders.map((o) => o.id))

      // Revenue by day
      const dailyMap = {}
      paidOrders.forEach((o) => {
        const day = o.created_at.slice(0, 10)
        dailyMap[day] = (dailyMap[day] || 0) + Number(o.total)
      })
      const revenueByDay = Object.entries(dailyMap)
        .map(([date, revenue]) => ({ date, revenue: Number(revenue.toFixed(2)) }))
        .sort((a, b) => a.date.localeCompare(b.date))

      // Orders by status
      const ordersByStatus = {}
      orders.forEach((o) => {
        ordersByStatus[o.status] = (ordersByStatus[o.status] || 0) + 1
      })

      // Payment method breakdown
      const methodMap = {}
      paidOrders.forEach((o) => {
        methodMap[o.payment_method] = (methodMap[o.payment_method] || 0) + Number(o.total)
      })
      const revenueByMethod = Object.entries(methodMap).map(([method, revenue]) => ({ method, revenue }))

      // Revenue by category
      const categoryMap = {}
      items.forEach((it) => {
        if (!paidOrderIds.has(it.order?.id)) return
        const product = products.find((p) => p.id === it.product_id)
        const name = product?.category?.name || 'Uncategorized'
        categoryMap[name] = (categoryMap[name] || 0) + Number(it.subtotal)
      })
      const revenueByCategory = Object.entries(categoryMap)
        .map(([name, revenue]) => ({ name, revenue: Number(revenue.toFixed(2)) }))
        .sort((a, b) => b.revenue - a.revenue)

      // Top products by revenue
      const productMap = {}
      items.forEach((it) => {
        if (!paidOrderIds.has(it.order?.id)) return
        productMap[it.product_id] = productMap[it.product_id] || {
          name: it.product_name,
          units: 0,
          revenue: 0,
        }
        productMap[it.product_id].units += it.quantity
        productMap[it.product_id].revenue += Number(it.subtotal)
      })
      const topProducts = Object.values(productMap)
        .sort((a, b) => b.revenue - a.revenue)
        .slice(0, 8)

      // New users per day
      const usersMap = {}
      users.forEach((u) => {
        const day = (u.created_at || '').slice(0, 10)
        if (day) usersMap[day] = (usersMap[day] || 0) + 1
      })
      const usersByDay = Object.entries(usersMap)
        .map(([date, count]) => ({ date, count }))
        .sort((a, b) => a.date.localeCompare(b.date))

      return {
        data: {
          windowDays: days,
          revenue: paidOrders.reduce((s, o) => s + Number(o.total), 0),
          orderCount: orders.length,
          paidCount: paidOrders.length,
          avgOrderValue: paidOrders.length
            ? paidOrders.reduce((s, o) => s + Number(o.total), 0) / paidOrders.length
            : 0,
          newUsers: users.filter((u) => Date.now() - new Date(u.created_at).getTime() < days * 86400000).length,
          customers: users.filter((u) => u.role === 'customer').length,
          revenueByDay,
          ordersByStatus,
          revenueByMethod,
          revenueByCategory,
          topProducts,
          usersByDay,
        },
      }
    } catch (error) {
      return { error: getErrorMessage(error) }
    }
  },
}
