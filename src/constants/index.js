/**
 * MT Aura — global constants shared across the whole application.
 */

export const STORE_NAME = 'MT Aura'
export const STORE_TAGLINE = 'Shop Smarter, Ship Faster'
export const SUPPORT_EMAIL = 'mtaurastore@gmail.com'
export const SUPPORT_PHONE = '+92 339 8904344'
export const STORE_ADDRESS = 'Lahore, Punjab, Pakistan'

/** User roles */
export const ROLES = {
  CUSTOMER: 'customer',
  ADMIN: 'admin',
  SUPER_ADMIN: 'super_admin',
}

export const ROLE_LABELS = {
  customer: 'Customer',
  admin: 'Administrator',
  super_admin: 'Super Admin',
}

export const USER_STATUSES = [
  { value: 'active', label: 'Active' },
  { value: 'banned', label: 'Banned' },
]

/** Platform permission catalogue (mirrors the `permissions` table) */
export const PERMISSIONS = [
  { key: 'products.view', label: 'View products', category: 'Catalog' },
  { key: 'products.create', label: 'Create products', category: 'Catalog' },
  { key: 'products.edit', label: 'Edit products', category: 'Catalog' },
  { key: 'products.delete', label: 'Delete products', category: 'Catalog' },
  { key: 'inventory.manage', label: 'Manage inventory', category: 'Catalog' },
  { key: 'categories.manage', label: 'Manage categories', category: 'Catalog' },
  { key: 'orders.view', label: 'View orders', category: 'Sales' },
  { key: 'orders.update', label: 'Update orders', category: 'Sales' },
  { key: 'payments.manage', label: 'Manage payments', category: 'Sales' },
  { key: 'refunds.manage', label: 'Manage refunds', category: 'Sales' },
  { key: 'returns.handle', label: 'Handle return requests', category: 'Sales' },
  { key: 'customers.view', label: 'View customers', category: 'People' },
  { key: 'users.manage', label: 'Manage users & admins', category: 'People' },
  { key: 'roles.manage', label: 'Manage roles & permissions', category: 'People' },
  { key: 'support.handle', label: 'Handle support tickets', category: 'Operations' },
  { key: 'email.manage', label: 'Send & manage email center', category: 'Operations' },
  { key: 'promotions.manage', label: 'Manage promotions', category: 'Marketing' },
  { key: 'flash_sales.manage', label: 'Manage Flash Sale page', category: 'Marketing' },
  { key: 'banners.manage', label: 'Manage banners', category: 'Marketing' },
  { key: 'reviews.moderate', label: 'Moderate reviews', category: 'Marketing' },
  { key: 'reports.view', label: 'View reports', category: 'Insights' },
  { key: 'analytics.view', label: 'View platform analytics', category: 'Insights' },
  { key: 'audit.view', label: 'View audit logs', category: 'Insights' },
  { key: 'platform.settings', label: 'Manage platform settings', category: 'Platform' },
]

/** Fallback permission sets used when the roles table is not yet reachable */
export const ROLE_DEFAULT_PERMISSIONS = {
  super_admin: PERMISSIONS.map((p) => p.key),
  admin: [
    'products.view',
    'products.create',
    'products.edit',
    'products.delete',
    'inventory.manage',
    'orders.view',
    'orders.update',
    'returns.handle',
    'customers.view',
    'support.handle',
    'email.manage',
    'reports.view',
    'reviews.moderate',
  ],
  customer: [],
}

/** Order lifecycle */
export const ORDER_STATUSES = [
  { value: 'pending', label: 'Pending', color: 'yellow' },
  { value: 'confirmed', label: 'Confirmed', color: 'blue' },
  { value: 'processing', label: 'Processing', color: 'indigo' },
  { value: 'shipped', label: 'Shipped', color: 'purple' },
  { value: 'delivered', label: 'Delivered', color: 'green' },
  { value: 'cancelled', label: 'Cancelled', color: 'red' },
]

export const ORDER_STATUS_MAP = Object.fromEntries(
  ORDER_STATUSES.map((s) => [s.value, s])
)

/** Order status timeline used on order detail pages */
export const ORDER_FLOW = ['pending', 'confirmed', 'processing', 'shipped', 'delivered']

export const PAYMENT_STATUSES = [
  { value: 'pending', label: 'Pending', color: 'yellow' },
  { value: 'paid', label: 'Paid', color: 'green' },
  { value: 'failed', label: 'Failed', color: 'red' },
  { value: 'refunded', label: 'Refunded', color: 'purple' },
]

export const PAYMENT_STATUS_MAP = Object.fromEntries(
  PAYMENT_STATUSES.map((s) => [s.value, s])
)

/** Selectable checkout payment methods — card was removed from checkout. */
export const PAYMENT_METHODS = [
  { value: 'cash_on_delivery', label: 'Cash on Delivery' },
  { value: 'bank_transfer', label: 'Bank Transfer' },
]

/** Display map — keeps the legacy 'card' value readable on old orders. */
export const PAYMENT_METHOD_MAP = Object.fromEntries([
  ...PAYMENT_METHODS.map((m) => [m.value, m.label]),
  ['card', 'Card (no longer offered)'],
])

export const RETURN_STATUSES = [
  { value: 'pending', label: 'Pending review', color: 'yellow' },
  { value: 'approved', label: 'Approved', color: 'green' },
  { value: 'rejected', label: 'Rejected', color: 'red' },
  { value: 'completed', label: 'Refund completed', color: 'purple' },
]

export const RETURN_STATUS_MAP = Object.fromEntries(
  RETURN_STATUSES.map((s) => [s.value, s])
)

export const RETURN_REASONS = [
  'Item arrived damaged',
  'Wrong item received',
  'Item does not match description',
  'No longer needed',
  'Found a better price elsewhere',
  'Quality not as expected',
  'Other',
]

export const TICKET_STATUSES = [
  { value: 'open', label: 'Open', color: 'blue' },
  { value: 'in_progress', label: 'In progress', color: 'yellow' },
  { value: 'resolved', label: 'Resolved', color: 'green' },
  { value: 'closed', label: 'Closed', color: 'gray' },
]

export const TICKET_STATUS_MAP = Object.fromEntries(
  TICKET_STATUSES.map((s) => [s.value, s])
)

export const TICKET_CATEGORIES = [
  'Order issue',
  'Payment & billing',
  'Shipping & delivery',
  'Returns & refunds',
  'Product question',
  'Account & profile',
  'Other',
]

/** Categories for support scripts (canned responses) — must match the SQL check. */
export const SCRIPT_CATEGORIES = [
  'Greeting',
  'Order & shipping',
  'Refund & returns',
  'Coupon',
  'Payment',
  'Apology',
  'Closing',
  'General',
]

export const PRODUCT_STATUSES = [
  { value: 'active', label: 'Active', color: 'green' },
  { value: 'draft', label: 'Draft', color: 'gray' },
  { value: 'archived', label: 'Archived', color: 'orange' },
]

export const PRODUCT_STATUS_MAP = Object.fromEntries(
  PRODUCT_STATUSES.map((s) => [s.value, s])
)

export const PRODUCT_SORT_OPTIONS = [
  { value: 'newest', label: 'Newest arrivals' },
  { value: 'price_asc', label: 'Price: low to high' },
  { value: 'price_desc', label: 'Price: high to low' },
  { value: 'rating', label: 'Top rated' },
  { value: 'popular', label: 'Most popular' },
]

export const LOW_STOCK_THRESHOLD = 10

export const PRODUCTS_PER_PAGE = 12

/** Platform settings keys editable from the Super Admin dashboard */
export const PLATFORM_SETTING_KEYS = [
  { key: 'site_name', label: 'Store name', type: 'text', default: 'MT Aura' },
  { key: 'support_email', label: 'Support email', type: 'text', default: SUPPORT_EMAIL },
  { key: 'support_phone', label: 'Support phone', type: 'text', default: SUPPORT_PHONE },
  { key: 'store_address', label: 'Store address', type: 'text', default: STORE_ADDRESS },
  { key: 'whatsapp_number', label: 'WhatsApp contact number', type: 'text', default: SUPPORT_PHONE },
  { key: 'bank_transfer_bank_name', label: 'Bank name (bank transfer)', type: 'text', default: '' },
  { key: 'bank_transfer_account_name', label: 'Bank account title', type: 'text', default: '' },
  { key: 'bank_transfer_account_number', label: 'Bank account number', type: 'text', default: '' },
  { key: 'bank_transfer_iban', label: 'Bank IBAN', type: 'text', default: '' },
  { key: 'bank_transfer_instructions', label: 'Bank transfer instructions', type: 'text', default: '' },
  { key: 'shipping_fee', label: 'Shipping fee (PKR)', type: 'number', default: '250' },
  { key: 'free_shipping_threshold', label: 'Free shipping over (PKR)', type: 'number', default: '5000' },
  { key: 'tax_rate', label: 'Tax rate (%)', type: 'number', default: '5' },
  { key: 'currency', label: 'Currency code', type: 'text', default: 'PKR' },
  { key: 'announcement', label: 'Top announcement bar text', type: 'text', default: 'Free shipping on orders over Rs 5,000 — MT Aura summer event is live!' },
  // Owner notification email templates — {token} filled server-side.
  // Edited in Super Admin → Settings; fallbacks live in the send-email function.
  { key: 'owner_order_email_subject', label: 'Owner email — new order subject', type: 'textarea', default: 'New order {order_number} — {customer_full_name} ({order_total})' },
  { key: 'owner_order_email_body', label: 'Owner email — new order body', type: 'textarea', default: 'You have a new order on MT Aura.\n\nOrder: {order_number}\nPlaced: {order_date}\nCustomer: {customer_full_name}\nPhone: {customer_phone}\nEmail: {customer_email}\nPayment method: {payment_method}\nOrder total: {order_total}\nDelivery address: {shipping_address}\n\nThe full item list and totals are below. Open Admin → Orders to start processing it.' },
  { key: 'owner_proof_email_subject', label: 'Owner email — payment proof subject', type: 'textarea', default: 'Payment proof submitted for {order_number} ({proof_amount})' },
  { key: 'owner_proof_email_body', label: 'Owner email — payment proof body', type: 'textarea', default: '{customer_full_name} submitted a payment proof for order {order_number}.\n\nOrder: {order_number}\nCustomer: {customer_full_name}\nPhone: {proof_phone}\nEmail: {customer_email}\nProof amount: {proof_amount}\nPaid at: {proof_date}\nTransaction ID: {proof_transaction}\nNotes: {proof_notes}\n\nReview it in Admin → Orders → order detail → Payment proofs, then verify or reject it.' },
]

/** Address form field options */
export const COUNTRIES = [
  'United States',
  'Canada',
  'United Kingdom',
  'Australia',
  'Germany',
  'France',
  'Singapore',
  'United Arab Emirates',
  'Pakistan',
  'India',
  'Other',
]
