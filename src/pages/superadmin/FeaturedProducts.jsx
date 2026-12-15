/**
 * Super Admin → Commerce → Featured Products
 *
 * Same console as the admin one — the featured_products table's RLS gives
 * every staff member (admin + super_admin) full control, so the Super Admin
 * curates the storefront Featured strip from here too.
 */
export { default } from '../admin/FeaturedProducts'
