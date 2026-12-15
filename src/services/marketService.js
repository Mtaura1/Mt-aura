import { supabase, getErrorMessage } from '../lib/supabase'

/**
 * Storefront data service — products, categories, banners, promotions,
 * reviews and site settings. All reads respect RLS (public/active rows).
 */

function productSelect() {
  return '*, category:categories(id, name, slug)'
}

export const marketService = {
  /** Paginated product listing with filters, search and sorting. */
  async listProducts({
    page = 1,
    perPage = 12,
    searchTerm = '',
    categorySlug = '',
    sort = 'newest',
    minPrice,
    maxPrice,
    minRating,
    inStockOnly = false,
    featured = false,
  } = {}) {
    try {
      let query = supabase
        .from('products')
        .select(productSelect(), { count: 'exact' })
        .eq('status', 'active')

      if (categorySlug) query = query.eq('categories.slug', categorySlug)
      if (searchTerm) query = query.or(`name.ilike.%${searchTerm}%,description.ilike.%${searchTerm}%`)
      if (minPrice !== undefined && minPrice !== null && minPrice !== '') query = query.gte('price', minPrice)
      if (maxPrice !== undefined && maxPrice !== null && maxPrice !== '') query = query.lte('price', maxPrice)
      if (minRating) query = query.gte('rating', minRating)
      if (inStockOnly) query = query.gt('stock', 0)
      if (featured) query = query.eq('featured', true)

      switch (sort) {
        case 'price_asc':
          query = query.order('price', { ascending: true })
          break
        case 'price_desc':
          query = query.order('price', { ascending: false })
          break
        case 'rating':
          query = query.order('rating', { ascending: false }).order('review_count', { ascending: false })
          break
        case 'popular':
          query = query.order('sold_count', { ascending: false })
          break
        default:
          query = query.order('created_at', { ascending: false })
      }

      const from = (page - 1) * perPage
      const to = from + perPage - 1
      const { data, count, error } = await query.range(from, to)
      if (error) throw error

      return {
        items: data || [],
        total: count || 0,
        pages: Math.max(1, Math.ceil((count || 0) / perPage)),
      }
    } catch (error) {
      console.error('listProducts failed:', getErrorMessage(error))
      return { items: [], total: 0, pages: 1, error: getErrorMessage(error) }
    }
  },

  /** Single product by slug with category + approved reviews. */
  async getProduct(slug) {
    try {
      const { data, error } = await supabase
        .from('products')
        .select(
          `${productSelect()}, variants:product_variants(*), reviews(*, author:profiles(full_name, avatar_url))`
        )
        .eq('slug', slug)
        .eq('status', 'active')
        .single()
      if (error) throw error
      const reviews = (data.reviews || [])
        .filter((r) => r.status === 'approved')
        .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
      const variants = (data.variants || [])
        .filter((v) => v.is_active !== false)
        .sort(
          (a, b) =>
            (a.sort_order ?? 0) - (b.sort_order ?? 0) ||
            String(a.color).localeCompare(String(b.color)) ||
            String(a.size).localeCompare(String(b.size))
        )
      return { data: { ...data, reviews, variants } }
    } catch (error) {
      return { error: getErrorMessage(error) }
    }
  },

  async getProductById(id) {
    try {
      const { data, error } = await supabase
        .from('products')
        .select(productSelect())
        .eq('id', id)
        .single()
      if (error) throw error
      return { data }
    } catch (error) {
      return { error: getErrorMessage(error) }
    }
  },

  async getRelatedProducts(categoryId, excludeId, limit = 4) {
    try {
      let query = supabase
        .from('products')
        .select(productSelect())
        .eq('status', 'active')
        .order('rating', { ascending: false })
        .limit(limit + 1)
      if (categoryId) query = query.eq('category_id', categoryId)
      const { data, error } = await query
      if (error) throw error
      return { data: (data || []).filter((p) => p.id !== excludeId).slice(0, limit) }
    } catch (error) {
      return { data: [] }
    }
  },

  async listCategories() {
    try {
      const { data, error } = await supabase
        .from('categories')
        .select('*')
        .eq('is_active', true)
        .order('name')
      if (error) throw error
      return { data }
    } catch (error) {
      return { data: [], error: getErrorMessage(error) }
    }
  },

  async getCategory(slug) {
    try {
      const { data, error } = await supabase.from('categories').select('*').eq('slug', slug).single()
      if (error) throw error
      return { data }
    } catch (error) {
      return { error: getErrorMessage(error) }
    }
  },

  async getBanners(position) {
    try {
      let query = supabase
        .from('banners')
        .select('*')
        .eq('is_active', true)
        .order('sort_order', { ascending: true })
      if (position) query = query.eq('position', position)
      const { data, error } = await query
      if (error) throw error
      return { data }
    } catch (error) {
      return { data: [] }
    }
  },

  async getFeaturedProducts(limit = 8) {
    // Curated entries from the Featured Products console come first — each
    // entry may carry a custom picture chosen by the team, which rides along
    // as `featured_image` so the storefront cards show it.
    try {
      const { data, error } = await supabase
        .from('featured_products')
        .select(`custom_image, product:products(${productSelect()})`)
        .eq('is_active', true)
        .order('sort_order', { ascending: true })
        .limit(limit)
      if (!error && Array.isArray(data) && data.length > 0) {
        const items = data
          .filter((row) => row.product && row.product.status === 'active')
          .map((row) => ({
            ...row.product,
            featured_image: row.custom_image || (Array.isArray(row.product.images) ? row.product.images[0] : null),
          }))
        if (items.length > 0) return { items }
      }
    } catch {
      /* fall through to the classic featured behaviour */
    }
    const result = await this.listProducts({ perPage: limit, featured: true, sort: 'popular' })
    if (result.items.length === 0) {
      return this.listProducts({ perPage: limit, sort: 'popular' })
    }
    return result
  },

  async getNewArrivals(limit = 8) {
    return this.listProducts({ perPage: limit, sort: 'newest' })
  },

  async getDeals(limit = 8) {
    try {
      const { data, error } = await supabase
        .from('products')
        .select(productSelect())
        .eq('status', 'active')
        .gt('compare_price', 0)
        .order('created_at', { ascending: false })
        .limit(limit)
      if (error) throw error
      return { items: data || [] }
    } catch (error) {
      return { items: [] }
    }
  },

  /** Every discounted product on the store, biggest saving first — powers
   *  the "All deals" collection on the Flash Sale page. */
  async getAllDeals(limit = 60) {
    try {
      const { data, error } = await supabase
        .from('products')
        .select(productSelect())
        .eq('status', 'active')
        .gt('compare_price', 0)
        .order('created_at', { ascending: false })
        .limit(limit)
      if (error) throw error
      // Biggest percentage off first (PostgREST cannot order by a computed field).
      const items = (data || [])
        .map((p) => ({
          ...p,
          _off: p.compare_price > p.price ? (p.compare_price - p.price) / p.compare_price : 0,
        }))
        .sort((a, b) => b._off - a._off)
      return { items }
    } catch (error) {
      return { items: [] }
    }
  },

  /** Admin-curated Flash Sale entries with their linked product's live details. */
  async getFlashSales() {
    try {
      const { data, error } = await supabase
        .from('flash_sales')
        .select(
          '*, product:products(id, name, slug, price, compare_price, images, stock, rating, review_count, status, category:categories(name, slug))'
        )
        .eq('is_active', true)
        .order('sort_order', { ascending: true })
        .order('created_at', { ascending: false })
      if (error) throw error
      return { items: data || [] }
    } catch (error) {
      return { items: [] }
    }
  },

  /** Validate a promo code and return the promotion row. */
  async validatePromoCode(code) {
    try {
      const now = new Date().toISOString()
      const { data, error } = await supabase
        .from('promotions')
        .select('*')
        .eq('code', (code || '').trim().toUpperCase())
        .eq('is_active', true)
        .lte('starts_at', now)
        .gte('ends_at', now)
        .maybeSingle()
      if (error) throw error
      if (!data) return { error: 'Invalid or expired promo code.' }
      if (data.usage_limit && data.used_count >= data.usage_limit) {
        return { error: 'This promo code has reached its usage limit.' }
      }
      return { data }
    } catch (error) {
      return { error: getErrorMessage(error) }
    }
  },

  async getSiteSettings() {
    try {
      const { data, error } = await supabase.from('platform_settings').select('key, value')
      if (error) throw error
      const map = {}
      ;(data || []).forEach((row) => {
        map[row.key] = typeof row.value === 'object' && row.value !== null ? row.value.value : row.value
      })
      return { data: map }
    } catch {
      return { data: {} }
    }
  },

  /** Lightweight search suggestions for the navbar. */
  async searchSuggestions(term, limit = 8) {
    if (!term || term.trim().length < 2) return { data: [] }
    try {
      const { data, error } = await supabase
        .from('products')
        .select('id, name, slug, images')
        .eq('status', 'active')
        .ilike('name', `%${term.trim()}%`)
        .limit(limit)
      if (error) throw error
      return { data: data || [] }
    } catch {
      return { data: [] }
    }
  },
}
