/**
 * Super Admin → Marketing → Flash Sales
 *
 * Same console as the admin one — the flash_sales table's RLS gives every
 * staff member (admin + super_admin) full control, so the Super Admin manages
 * the storefront Flash Sale page from here too.
 */
export { default } from '../admin/FlashSales'
