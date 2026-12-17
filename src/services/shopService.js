import { supabase, getErrorMessage } from '../lib/supabase'
import { formatVariantLabel, bulkLineTotal } from '../utils/format'
import { marketService } from './marketService'
import { emailService } from './emailService'

const FALLBACK_SETTINGS = { shipping_fee: 250, free_shipping_threshold: 5000, tax_rate: 5 }

/**
 * Chat attachment policy — shared by the support inbox (admin) and the
 * customer Support Center. MIME types accepted in the chat-attachments bucket.
 */
export const CHAT_ATTACHMENT_TYPES = {
  'image/jpeg': 'image',
  'image/png': 'image',
  'image/webp': 'image',
  'image/gif': 'image',
  'application/pdf': 'pdf',
  'application/msword': 'doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'doc',
  'application/vnd.ms-excel': 'sheet',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'sheet',
  'text/csv': 'sheet',
  'text/plain': 'text',
  'application/zip': 'archive',
  'application/x-zip-compressed': 'archive',
}
export const CHAT_ATTACHMENT_MAX_MB = 10
/** `accept` attribute for the chat file inputs (admin + customer). */
export const CHAT_ATTACHMENT_ACCEPT =
  'image/jpeg,image/png,image/webp,image/gif,.jpg,.jpeg,.png,.webp,.gif,.pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,.zip'

/**
 * Customer shopping service — cart, wishlist, addresses, orders,
 * returns, reviews, notifications and support tickets.
 */

export const shopService = {
  // ── Cart ────────────────────────────────────────────────────────────────
  async getCart(userId) {
    try {
      const { data, error } = await supabase
        .from('cart_items')
        .select(
          '*, variant:product_variants(*), product:products(*, category:categories(id, name, slug))'
        )
        .eq('user_id', userId)
        .order('created_at', { ascending: true })
      if (error) throw error
      return { data }
    } catch (error) {
      return { data: [], error: getErrorMessage(error) }
    }
  },

  /**
   * Add a product (optionally one specific variant) to the cart.
   * A cart line is one product + one variant — two colors of the same
   * product are two separate lines that merge independently.
   */
  async addToCart(userId, productId, quantity = 1, variantId = null) {
    try {
      // Merge with an existing line for the same product + variant
      let matchQuery = supabase
        .from('cart_items')
        .select('id, quantity')
        .eq('user_id', userId)
        .eq('product_id', productId)
      matchQuery = variantId
        ? matchQuery.eq('variant_id', variantId)
        : matchQuery.is('variant_id', null)
      const { data: existing } = await matchQuery.maybeSingle()

      if (existing) {
        const { error } = await supabase
          .from('cart_items')
          .update({ quantity: existing.quantity + quantity })
          .eq('id', existing.id)
        if (error) throw error
      } else {
        const { error } = await supabase.from('cart_items').insert({
          user_id: userId,
          product_id: productId,
          variant_id: variantId || null,
          quantity,
        })
        if (error) throw error
      }
      return {}
    } catch (error) {
      return { error: getErrorMessage(error) }
    }
  },

  async updateCartItem(itemId, quantity) {
    const { error } = await supabase.from('cart_items').update({ quantity }).eq('id', itemId)
    return error ? { error: getErrorMessage(error) } : {}
  },

  async removeCartItem(itemId) {
    const { error } = await supabase.from('cart_items').delete().eq('id', itemId)
    return error ? { error: getErrorMessage(error) } : {}
  },

  async clearCart(userId) {
    const { error } = await supabase.from('cart_items').delete().eq('user_id', userId)
    return error ? { error: getErrorMessage(error) } : {}
  },

  // ── Wishlist ────────────────────────────────────────────────────────────
  async getWishlist(userId) {
    try {
      const { data, error } = await supabase
        .from('wishlist_items')
        .select('*, product:products(*, category:categories(id, name, slug))')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
      if (error) throw error
      return { data }
    } catch (error) {
      return { data: [], error: getErrorMessage(error) }
    }
  },

  async toggleWishlist(userId, productId) {
    try {
      const { data: existing } = await supabase
        .from('wishlist_items')
        .select('id')
        .eq('user_id', userId)
        .eq('product_id', productId)
        .maybeSingle()

      if (existing) {
        const { error } = await supabase.from('wishlist_items').delete().eq('id', existing.id)
        if (error) throw error
        return { added: false }
      }
      const { error } = await supabase.from('wishlist_items').insert({ user_id: userId, product_id: productId })
      if (error) throw error
      return { added: true }
    } catch (error) {
      return { error: getErrorMessage(error) }
    }
  },

  // ── Addresses ───────────────────────────────────────────────────────────
  async listAddresses(userId) {
    try {
      const { data, error } = await supabase
        .from('addresses')
        .select('*')
        .eq('user_id', userId)
        .order('is_default', { ascending: false })
        .order('created_at', { ascending: false })
      if (error) throw error
      return { data: data || [] }
    } catch (error) {
      return { data: [], error: getErrorMessage(error) }
    }
  },

  async addAddress(userId, address) {
    try {
      if (address.is_default) {
        await supabase.from('addresses').update({ is_default: false }).eq('user_id', userId)
      }
      const { data, error } = await supabase
        .from('addresses')
        .insert({ ...address, user_id: userId })
        .select()
        .single()
      if (error) throw error
      return { data }
    } catch (error) {
      return { error: getErrorMessage(error) }
    }
  },

  async updateAddress(addressId, patch) {
    const { data, error } = await supabase.from('addresses').update(patch).eq('id', addressId).select().single()
    return error ? { error: getErrorMessage(error) } : { data }
  },

  async deleteAddress(addressId) {
    const { error } = await supabase.from('addresses').delete().eq('id', addressId)
    return error ? { error: getErrorMessage(error) } : {}
  },

  async setDefaultAddress(userId, addressId) {
    try {
      await supabase.from('addresses').update({ is_default: false }).eq('user_id', userId)
      const { error } = await supabase.from('addresses').update({ is_default: true }).eq('id', addressId)
      if (error) throw error
      return {}
    } catch (error) {
      return { error: getErrorMessage(error) }
    }
  },

  // ── Orders ──────────────────────────────────────────────────────────────
  /**
   * Place an order from explicit line items.
   * items: [{ product_id, quantity, variant_id? }]
   */
  async createOrder({ userId, address, items, paymentMethod = 'cash_on_delivery', promoCode = '' }) {
    try {
      if (!Array.isArray(items) || items.length === 0) return { error: 'Your cart is empty.' }

      // Re-read prices/stock/delivery settings from the database (never trust the client)
      const ids = [...new Set(items.map((i) => i.product_id))]
      const { data: products, error: pErr } = await supabase
        .from('products')
        .select('id, name, price, stock, sku, delivery_fee_mode, delivery_fee, bulk_pricing')
        .in('id', ids)
      if (pErr) throw pErr
      const productMap = new Map((products || []).map((p) => [p.id, p]))

      // Variants referenced by the cart lines (price delta + per-variant stock)
      const variantIds = [...new Set(items.map((i) => i.variant_id).filter(Boolean))]
      let variantMap = new Map()
      if (variantIds.length > 0) {
        const { data: variants, error: vErr } = await supabase
          .from('product_variants')
          .select('id, product_id, color, size, material, sku, price_delta, stock, is_active')
          .in('id', variantIds)
        if (vErr) throw vErr
        variantMap = new Map((variants || []).filter((v) => v.is_active !== false).map((v) => [v.id, v]))
      }

      const lines = []
      let subtotal = 0
      let customShipTotal = 0
      let bulkDiscountTotal = 0
      let hasDefaultLines = false
      for (const item of items) {
        const product = productMap.get(item.product_id)
        if (!product) return { error: 'A product in your cart is no longer available.' }
        const variant = item.variant_id ? variantMap.get(item.variant_id) : null
        if (item.variant_id && (!variant || variant.product_id !== product.id)) {
          return { error: `"${product.name}" is no longer available in the selected option. Please update your cart.` }
        }
        const qty = Math.max(1, Math.floor(item.quantity))
        const availableStock = variant?.stock ?? product.stock
        if (availableStock < qty) {
          const label = variant ? ` (${formatVariantLabel(variant)})` : ''
          return {
            error: `"${product.name}"${label} only has ${availableStock} unit(s) left. Please update your cart.`,
          }
        }
        const unitPrice = Number(product.price) + Number(variant?.price_delta || 0)
        // Multi-buy tiers (buy 2+ / 3+ …) — the same rule the guest RPC applies
        // server-side (bulk_line_total), so both checkouts price identically.
        const lineTotal = bulkLineTotal(unitPrice, qty, product.bulk_pricing)
        bulkDiscountTotal += unitPrice * qty - lineTotal
        subtotal += lineTotal

        // Per-product delivery rules (mirrors the SQL place_guest_order RPC):
        // custom → the product's fee once per line; default → the platform
        // shipping fee applies; free/hidden → nothing.
        const dMode = product.delivery_fee_mode || 'default'
        if (dMode === 'custom') {
          customShipTotal += Number(product.delivery_fee) || 0
        } else if (dMode === 'default') {
          hasDefaultLines = true
        }

        lines.push({
          product_id: product.id,
          variant_id: variant?.id || null,
          variant_label: formatVariantLabel(variant),
          product_name: product.name,
          product_sku: variant?.sku || product.sku || '',
          // unit_price shows the effective per-unit cost after multi-buy savings
          unit_price: Math.round((lineTotal / qty) * 100) / 100,
          quantity: qty,
          subtotal: lineTotal,
        })
      }
      subtotal = Number(subtotal.toFixed(2))

      // Platform settings for shipping/tax
      const { data: settings } = await marketService.getSiteSettings()
      const s = { ...FALLBACK_SETTINGS, ...settings }
      const freeThreshold = Number(s.free_shipping_threshold) || 0
      // The website-wide fee only applies when at least one line uses 'default'
      let defaultFee = 0
      if (hasDefaultLines) {
        defaultFee = freeThreshold > 0 && subtotal >= freeThreshold ? 0 : Number(s.shipping_fee) || 0
      }
      const shippingFee = Number((defaultFee + customShipTotal).toFixed(2))
      const taxRate = Number(s.tax_rate) || 0
      const tax = Number(((subtotal * taxRate) / 100).toFixed(2))

      // Promotion — try the public promotions catalogue first, then any
      // support/goodwill coupon issued to this customer by the support team.
      let discount = 0
      let appliedPromo = null
      let supportCouponUsed = null
      if (promoCode) {
        const promoResult = await marketService.validatePromoCode(promoCode)
        if (!promoResult.error) {
          appliedPromo = promoResult.data
          discount =
            appliedPromo.discount_type === 'percentage'
              ? Number(((subtotal * Number(appliedPromo.discount_value)) / 100).toFixed(2))
              : Math.min(Number(appliedPromo.discount_value), subtotal)
        } else {
          const couponResult = await shopService.redeemSupportCoupon(promoCode, userId, subtotal)
          if (couponResult.error) return { error: couponResult.error }
          discount = Number(couponResult.data.discount)
          supportCouponUsed = couponResult.data.code
        }
      }

      const total = Math.max(0, Number((subtotal + shippingFee + tax - discount).toFixed(2)))
      // Card payments were removed — checkout only offers COD and bank transfer.
      if (paymentMethod !== 'cash_on_delivery' && paymentMethod !== 'bank_transfer') {
        return {
          error: 'This payment method is no longer available. Please choose Cash on Delivery or Bank Transfer.',
        }
      }

      const { data: order, error: oErr } = await supabase
        .from('orders')
        .insert({
          // order_number is assigned by the DB trigger: PO-MT-####-###-####
          customer_id: userId,
          status: 'pending',
          payment_status: 'pending',
          payment_method: paymentMethod,
          subtotal,
          shipping_fee: shippingFee,
          tax,
          discount,
          bulk_discount: Math.round(bulkDiscountTotal * 100) / 100,
          promo_code: supportCouponUsed || (appliedPromo ? appliedPromo.code : null),
          total,
          shipping_address: {
            full_name: address.full_name,
            phone: address.phone,
            line1: address.line1,
            line2: address.line2 || '',
            city: address.city,
            state: address.state || '',
            postal_code: address.postal_code,
            country: address.country,
          },
        })
        .select()
        .single()
      if (oErr) throw oErr

      const itemsWithOrder = lines.map((line) => ({ ...line, order_id: order.id }))
      const { error: iErr } = await supabase.from('order_items').insert(itemsWithOrder)
      if (iErr) throw iErr

      const { error: payErr } = await supabase.from('payments').insert({
        order_id: order.id,
        amount: total,
        method: paymentMethod,
        status: 'pending',
        transaction_ref: null,
      })
      if (payErr) console.warn('payment row failed:', payErr.message)

      if (appliedPromo) {
        await supabase.rpc('apply_promotion', { p_code: appliedPromo.code }).then(
          () => {},
          () => {}
        )
      } else if (supportCouponUsed) {
        await supabase.from('notifications').insert({
          user_id: userId,
          title: 'Support coupon applied',
          message: `Your goodwill coupon ${supportCouponUsed} was applied to order ${order.order_number}. Enjoy!`,
          type: 'promo',
          link: '/account/orders',
        })
      }

      // Notify the customer
      await supabase.from('notifications').insert({
        user_id: userId,
        title: 'Order placed successfully',
        message: `Your order ${order.order_number} has been received and is being processed.`,
        type: 'order',
        link: '/account/orders',
      })

      // Branded confirmation email — fire-and-forget, recipient resolved
      // server-side from the order (never blocks the checkout).
      emailService.sendOrderEmail(order.order_number, 'order_placed')
      // Owner sheet — full customer + order details to the store inbox.
      emailService.sendOrderEmail(order.order_number, 'owner_order_placed')

      return { data: order }
    } catch (error) {
      return { error: getErrorMessage(error) }
    }
  },

  async listMyOrders(userId, { page = 1, perPage = 10, status = '' } = {}) {
    try {
      let query = supabase
        .from('orders')
        .select('*, items:order_items(count)', { count: 'exact' })
        .eq('customer_id', userId)
      if (status) query = query.eq('status', status)
      query = query
        .order('created_at', { ascending: false })
        .range((page - 1) * perPage, page * perPage - 1)
      const { data, count, error } = await query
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

  async getMyOrder(userId, orderId) {
    try {
      const { data, error } = await supabase
        .from('orders')
        .select(
          '*, items:order_items(*, product:products(id, slug, images)), payment:payments(*), returns:return_requests(*)'
        )
        .eq('id', orderId)
        .eq('customer_id', userId)
        .single()
      if (error) throw error
      return { data }
    } catch (error) {
      return { error: getErrorMessage(error) }
    }
  },

  /** Tracking timeline rows for one order (order_status_history). */
  async getOrderHistory(orderId) {
    try {
      const { data, error } = await supabase
        .from('order_status_history')
        .select('*')
        .eq('order_id', orderId)
        .order('created_at', { ascending: true })
      if (error) throw error
      return { data: data || [] }
    } catch (error) {
      return { data: [], error: getErrorMessage(error) }
    }
  },

  async cancelMyOrder(orderId) {
    try {
      const { data, error } = await supabase
        .from('orders')
        .update({ status: 'cancelled' })
        .eq('id', orderId)
        .in('status', ['pending', 'confirmed'])
        .select()
        .single()
      if (error) throw error
      await supabase.from('notifications').insert({
        user_id: data.customer_id,
        title: 'Order cancelled',
        message: `Your order ${data.order_number} was cancelled at your request.`,
        type: 'order',
        link: '/account/orders',
      })
      emailService.sendOrderEmail(data.order_number, 'status_cancelled')
      return { data }
    } catch (error) {
      return { error: getErrorMessage(error) }
    }
  },

  /** Mark COD / bank transfer order as paid by the customer (mock checkout). */
  async markOrderPaidMock(orderId) {
    try {
      const { error } = await supabase.from('orders').update({ payment_status: 'paid' }).eq('id', orderId)
      if (error) throw error
      const { error: pErr } = await supabase.from('payments').update({ status: 'paid' }).eq('order_id', orderId)
      if (pErr) console.warn('payment update failed', pErr.message)
      return {}
    } catch (error) {
      return { error: getErrorMessage(error) }
    }
  },

  // ── Returns ─────────────────────────────────────────────────────────────
  async createReturnRequest({ userId, orderId, orderItemId, reason, description }) {
    try {
      const { data, error } = await supabase
        .from('return_requests')
        .insert({
          user_id: userId,
          order_id: orderId,
          order_item_id: orderItemId,
          reason,
          description: description || '',
          status: 'pending',
        })
        .select()
        .single()
      if (error) throw error
      return { data }
    } catch (error) {
      return { error: getErrorMessage(error) }
    }
  },

  async listMyReturns(userId) {
    try {
      const { data, error } = await supabase
        .from('return_requests')
        .select('*, order:orders(order_number, total, status), item:order_items(product_name, quantity, unit_price)')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
      if (error) throw error
      return { data: data || [] }
    } catch (error) {
      return { data: [], error: getErrorMessage(error) }
    }
  },

  // ── Reviews ─────────────────────────────────────────────────────────────
  async listMyReviews(userId) {
    try {
      const { data, error } = await supabase
        .from('reviews')
        .select('*, product:products(id, name, slug, images)')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
      if (error) throw error
      return { data: data || [] }
    } catch (error) {
      return { data: [], error: getErrorMessage(error) }
    }
  },

  async submitReview({ userId, productId, rating, title, comment }) {
    try {
      const { data, error } = await supabase
        .from('reviews')
        .insert({
          user_id: userId,
          product_id: productId,
          rating,
          title: title || '',
          comment: comment || '',
          status: 'approved',
        })
        .select()
        .single()
      if (error) throw error
      return { data }
    } catch (error) {
      return { error: getErrorMessage(error) }
    }
  },

  async hasPurchasedProduct(userId, productId) {
    try {
      const { data, count, error } = await supabase
        .from('order_items')
        .select('id', { count: 'exact' })
        .eq('product_id', productId)
        .eq('orders.customer_id', userId)
      if (error) throw error
      return (count || 0) > 0
    } catch {
      return false
    }
  },

  // ── Notifications ───────────────────────────────────────────────────────
  async listMyNotifications(userId, { unreadOnly = false, limit = 50 } = {}) {
    try {
      let query = supabase
        .from('notifications')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(limit)
      if (unreadOnly) query = query.eq('is_read', false)
      const { data, error } = await query
      if (error) throw error
      return { data: data || [] }
    } catch (error) {
      return { data: [], error: getErrorMessage(error) }
    }
  },

  async unreadNotificationCount(userId) {
    try {
      const { count } = await supabase
        .from('notifications')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', userId)
        .eq('is_read', false)
      return count || 0
    } catch {
      return 0
    }
  },

  async markNotificationRead(id) {
    const { error } = await supabase.from('notifications').update({ is_read: true }).eq('id', id)
    return error ? { error: getErrorMessage(error) } : {}
  },

  async markAllNotificationsRead(userId) {
    const { error } = await supabase.from('notifications').update({ is_read: true }).eq('user_id', userId)
    return error ? { error: getErrorMessage(error) } : {}
  },

  // ── Support tickets ─────────────────────────────────────────────────────
  /**
   * Create a ticket. `orderId` optionally links the conversation to one of
   * the customer's orders so support can see the full order context.
   */
  async createTicket({ userId, subject, category, message, orderId = null }) {
    try {
      const payload = { user_id: userId, subject, category, message, status: 'open', order_id: orderId || null }
      let { data: ticket, error } = await supabase.from('support_tickets').insert(payload).select().single()
      // Graceful degradation: if the order_id column migration has not been
      // applied yet, retry without it so ticket creation never breaks.
      if (error && orderId && /order_id/i.test(error.message || '')) {
        delete payload.order_id
        ;({ data: ticket, error } = await supabase.from('support_tickets').insert(payload).select().single())
      }
      if (error) throw error
      const { error: mErr } = await supabase.from('support_messages').insert({
        ticket_id: ticket.id,
        sender_id: userId,
        message,
        is_staff: false,
      })
      if (mErr) console.warn('first ticket message failed:', mErr.message)
      return { data: ticket }
    } catch (error) {
      return { error: getErrorMessage(error) }
    }
  },

  async listMyTickets(userId) {
    try {
      let { data, error } = await supabase
        .from('support_tickets')
        .select('*, order:orders(order_number, total, status, created_at)')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
      // Migration not applied yet → retry without the order embed.
      if (error && /relationship|orders/i.test(error.message || '')) {
        ;({ data, error } = await supabase
          .from('support_tickets')
          .select('*')
          .eq('user_id', userId)
          .order('created_at', { ascending: false }))
      }
      if (error) throw error
      return { data: data || [] }
    } catch (error) {
      return { data: [], error: getErrorMessage(error) }
    }
  },

  async getTicketWithMessages(ticketId) {
    try {
      let { data, error } = await supabase
        .from('support_tickets')
        .select(
          '*, user:profiles!support_tickets_user_id_fkey(full_name, email), assignee:profiles!support_tickets_assigned_to_fkey(full_name, role, avatar_url), order:orders(id, order_number, total, status, payment_status, created_at, tracking_number, carrier), messages:support_messages(*, sender:profiles(full_name, role, avatar_url))'
        )
        .eq('id', ticketId)
        .single()
      // Migration/embed not applied yet → retry without the new embeds.
      if (error && /relationship|orders/i.test(error.message || '')) {
        ;({ data, error } = await supabase
          .from('support_tickets')
          .select(
            '*, messages:support_messages(*, sender:profiles(full_name, role, avatar_url))'
          )
          .eq('id', ticketId)
          .single())
      } else if (error && /assignee|assigned_to/i.test(error.message || '')) {
        ;({ data, error } = await supabase
          .from('support_tickets')
          .select(
            '*, order:orders(id, order_number, total, status, payment_status, created_at, tracking_number, carrier), messages:support_messages(*, sender:profiles(full_name, role, avatar_url))'
          )
          .eq('id', ticketId)
          .single())
      }
      if (error) throw error
      return { data }
    } catch (error) {
      return { error: getErrorMessage(error) }
    }
  },

  async replyToTicket({ ticketId, userId, message, isStaff = false, attachmentUrl = null }) {
    try {
      const { data, error } = await supabase
        .from('support_messages')
        .insert({
          ticket_id: ticketId,
          sender_id: userId,
          message,
          is_staff: isStaff,
          attachment_url: attachmentUrl,
        })
        .select()
        .single()
      if (error) throw error
      return { data }
    } catch (error) {
      return { error: getErrorMessage(error) }
    }
  },

  /**
   * Upload a chat attachment to the chat-attachments bucket (folder = uid).
   * Multi-format: images, PDF, Word, Excel, CSV, TXT and ZIP. The original
   * filename is preserved inside the storage path so it can be shown back.
   * Returns the public URL, ready to be attached to a support_message row.
   */
  async uploadChatAttachment(userId, file) {
    try {
      if (!file) return { error: 'Choose a file first.' }
      if (!CHAT_ATTACHMENT_TYPES[file.type]) {
        return { error: 'Unsupported file type — use an image, PDF, Word, Excel, CSV, TXT or ZIP file.' }
      }
      if (file.size > CHAT_ATTACHMENT_MAX_MB * 1024 * 1024) {
        return { error: `Attachment is larger than ${CHAT_ATTACHMENT_MAX_MB} MB.` }
      }
      const ext = file.name.split('.').pop()?.toLowerCase() || 'bin'
      const safeName = (file.name || `attachment.${ext}`)
        .replace(/[^\w.()-]+/g, '_')
        .replace(/_+/g, '_')
        .slice(0, 80)
      const path = `${userId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${safeName}`
      const { error: upErr } = await supabase.storage
        .from('chat-attachments')
        .upload(path, file, { cacheControl: '3600', upsert: false })
      if (upErr) throw upErr
      const { data } = supabase.storage.from('chat-attachments').getPublicUrl(path)
      return { data: data.publicUrl }
    } catch (error) {
      return { error: getErrorMessage(error) }
    }
  },

  /**
   * Redeem a support-issued (goodwill) coupon at checkout.
   * The RPC validates ownership/expiry/minimum subtotal atomically and marks
   * the coupon used, returning the discount amount.
   */
  async redeemSupportCoupon(code, userId, subtotal) {
    try {
      const { data, error } = await supabase.rpc('redeem_support_coupon', {
        p_code: (code || '').trim().toUpperCase(),
        p_user_id: userId,
        p_subtotal: Number(subtotal) || 0,
      })
      if (error) throw error
      return { data: { code: (code || '').trim().toUpperCase(), discount: Number(data) || 0 } }
    } catch (error) {
      return { error: getErrorMessage(error) }
    }
  },

  /** Coupons the support team has issued to this customer (used + unused). */
  async listMyCoupons(userId) {
    try {
      const { data, error } = await supabase
        .from('support_coupons')
        .select('*, order:orders(order_number, total, status)')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
      if (error) throw error
      return { data: data || [] }
    } catch (error) {
      return { data: [], error: getErrorMessage(error) }
    }
  },

  async closeTicket(ticketId) {
    const { error } = await supabase
      .from('support_tickets')
      .update({ status: 'closed' })
      .eq('id', ticketId)
    return error ? { error: getErrorMessage(error) } : {}
  },

  // ── Guest checkout (no account required) ──────────────────────────────────
  /**
   * Place an order without signing in. The database RPC re-prices every line,
   * re-checks stock and inserts order + items + payment atomically, so the
   * client cannot fake totals. Only COD and bank transfer are offered.
   */
  async createGuestOrder({ address, items, paymentMethod = 'cash_on_delivery', notes = '' }) {
    try {
      if (!Array.isArray(items) || items.length === 0) return { error: 'Your cart is empty.' }
      const { data, error } = await supabase.rpc('place_guest_order', {
        p_address: {
          full_name: address.full_name,
          phone: address.phone,
          email: address.email || '',
          line1: address.line1,
          line2: address.line2 || '',
          city: address.city,
          state: address.state || '',
          postal_code: address.postal_code,
          country: address.country,
        },
        p_items: items.map((i) => ({
          product_id: i.product_id,
          variant_id: i.variant_id || null,
          quantity: Math.max(1, Math.floor(i.quantity || 1)),
        })),
        p_payment_method: paymentMethod,
        p_notes: notes || '',
      })
      if (error) throw error
      // Branded confirmation email — works for guests too: the edge function
      // reads the recipient from the order's shipping address.
      emailService.sendOrderEmail(data?.order_number, 'order_placed')
      // Owner sheet — full customer + order details to the store inbox.
      emailService.sendOrderEmail(data?.order_number, 'owner_order_placed')
      return { data }
    } catch (error) {
      return { error: getErrorMessage(error) }
    }
  },

  /**
   * Upload a bank-transfer screenshot into the private "payment-proofs"
   * bucket. Works for guests (anon) and signed-in customers alike.
   * Returns the storage path to submit with the proof.
   */
  async uploadPaymentProof(file, orderNumber) {
    try {
      if (!file) return { error: 'Choose a screenshot to upload first.' }
      if (!file.type.startsWith('image/')) return { error: `"${file.name}" is not an image file.` }
      if (file.size > 5 * 1024 * 1024) return { error: 'Screenshots must be 5 MB or smaller.' }
      const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg'
      const path = `proofs/${(orderNumber || 'order').replace(/[^A-Za-z0-9_-]/g, '')}/${Date.now()}-${Math.random()
        .toString(36)
        .slice(2, 8)}.${ext}`
      const { error: upErr } = await supabase.storage
        .from('payment-proofs')
        .upload(path, file, { cacheControl: '3600', upsert: false })
      if (upErr) throw upErr
      return { data: path }
    } catch (error) {
      return { error: getErrorMessage(error) }
    }
  },

  /** Submit the payment evidence (screenshot + amount + date/time + txn id). */
  async submitPaymentProof({ orderNumber, phone, paymentDate = '', transactionId = '', screenshotPath = '', notes = '', amount = null }) {
    try {
      const { data, error } = await supabase.rpc('submit_payment_proof', {
        p_order_number: orderNumber,
        p_phone: phone,
        p_payment_date: paymentDate,
        p_transaction_id: transactionId,
        p_screenshot_path: screenshotPath,
        p_notes: notes,
        p_amount: amount,
      })
      if (error) throw error
      // Tell the owner a payment proof arrived so it can be verified fast.
      emailService.sendOrderEmail(data?.order_number, 'owner_proof_submitted')
      return { data }
    } catch (error) {
      return { error: getErrorMessage(error) }
    }
  },

  /** Track an order publicly with order number + phone (guest friendly). */
  async trackGuestOrder(orderNumber, phone) {
    try {
      const { data, error } = await supabase.rpc('track_guest_order', {
        p_order_number: orderNumber,
        p_phone: phone,
      })
      if (error) throw error
      return { data }
    } catch (error) {
      return { error: getErrorMessage(error) }
    }
  },
}
