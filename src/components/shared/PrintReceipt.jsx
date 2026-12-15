import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { formatPrice, formatDate, formatDateTime } from '../../utils/format'
import { STORE_NAME, STORE_ADDRESS, SUPPORT_EMAIL, PAYMENT_METHOD_MAP } from '../../constants'

/**
 * Printable receipts rendered through a React portal on document.body —
 * outside of #root so the print stylesheet can show ONLY the receipt
 * (see the @media print block in index.css).
 *
 *   <PrintReceipt open type="order"   order={order} onClose={...} />
 *   <PrintReceipt open type="refund"  order={order} refund={{...}} onClose={...} />
 *
 * The component triggers window.print() itself after mounting and calls
 * onClose when the print dialog is dismissed (afterprint).
 */

const styles = {
  root: { position: 'fixed', inset: 0, zIndex: -1, background: '#fff' },
  sheet: {
    width: '100%',
    maxWidth: '760px',
    margin: '0 auto',
    padding: '28px 30px',
    color: '#0f172a',
    fontFamily: "'Plus Jakarta Sans', 'Inter', Arial, sans-serif",
    fontSize: '13px',
    lineHeight: 1.5,
  },
  brandRow: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16 },
  brand: { fontSize: 26, fontWeight: 800, letterSpacing: '-0.02em', color: '#0d9488', margin: 0 },
  brandSub: { fontSize: 11, color: '#64748b', marginTop: 2 },
  docTitle: { fontSize: 18, fontWeight: 800, textAlign: 'right', margin: 0, color: '#0f172a' },
  docMeta: { fontSize: 11, color: '#64748b', textAlign: 'right', marginTop: 2 },
  rule: { border: 'none', borderTop: '2px solid #0d9488', margin: '18px 0 14px' },
  grid2: { display: 'flex', gap: 24 },
  col: { flex: 1 },
  label: { fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.08em', color: '#94a3b8', margin: '0 0 4px' },
  value: { margin: 0, fontSize: 12.5, color: '#334155', whiteSpace: 'pre-line' },
  table: { width: '100%', borderCollapse: 'collapse', marginTop: 6 },
  th: { textAlign: 'left', fontSize: 10.5, fontWeight: 700, color: '#0f172a', borderBottom: '1.5px solid #cbd5e1', padding: '7px 6px', textTransform: 'uppercase', letterSpacing: '.05em' },
  td: { fontSize: 12, padding: '8px 6px', borderBottom: '1px solid #e2e8f0', color: '#1e293b', verticalAlign: 'top' },
  tdNum: { textAlign: 'right', whiteSpace: 'nowrap' },
  totals: { marginTop: 10, marginLeft: 'auto', width: '58%' },
  totalRow: { display: 'flex', justifyContent: 'space-between', padding: '3px 6px', fontSize: 12, color: '#475569' },
  grandRow: { display: 'flex', justifyContent: 'space-between', borderTop: '2px solid #0d9488', marginTop: 5, paddingTop: 7, paddingLeft: 6, paddingRight: 6, fontSize: 15, fontWeight: 800, color: '#0f172a' },
  banner: { borderRadius: 10, padding: '10px 14px', fontSize: 12, marginTop: 14 },
  footer: { marginTop: 26, borderTop: '1px solid #e2e8f0', paddingTop: 12, fontSize: 10.5, color: '#94a3b8', textAlign: 'center', lineHeight: 1.6 },
  chip: { display: 'inline-block', border: '1px solid #0d9488', color: '#0d9488', borderRadius: 999, padding: '2px 10px', fontSize: 10.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.06em' },
}

function ReceiptInner({ docTitle, order, refund, customerName }) {
  const addr = order?.shipping_address || {}
  const items = Array.isArray(order?.items) ? order.items : []
  const subtotal = Number(order?.subtotal) || 0
  const shipping = Number(order?.shipping_fee) || 0
  const tax = Number(order?.tax) || 0
  const discount = Number(order?.discount) || 0
  const total = Number(order?.total) || 0
  const paid = refund ? refund.amount : total
  const method = refund?.method || order?.payment_method
  const methodName = PAYMENT_METHOD_MAP[method] || method || '—'

  return (
    <div style={styles.sheet}>
      <div style={styles.brandRow}>
        <div>
          <p style={styles.brand}>{STORE_NAME}</p>
          <p style={styles.brandSub}>Shop Smarter, Ship Faster · {STORE_ADDRESS} · prices in PKR</p>
        </div>
        <div>
          <p style={styles.docTitle}>{docTitle}</p>
          <p style={styles.docMeta}>{order?.order_number}</p>
          <p style={styles.docMeta}>Issued {formatDateTime(new Date().toISOString())}</p>
        </div>
      </div>

      <hr style={styles.rule} />

      <div style={styles.grid2}>
        <div style={styles.col}>
          <p style={styles.label}>Billed to</p>
          <p style={styles.value}>
            {customerName || addr.full_name || 'MT Aura customer'}
            {'\n'}
            {addr.line1}
            {addr.line2 ? `, ${addr.line2}` : ''}
            {addr.city ? `, ${addr.city}` : ''}
            {addr.postal_code ? ` ${addr.postal_code}` : ''}
            {addr.country ? `, ${addr.country}` : ''}
            {addr.phone ? `\nPhone: ${addr.phone}` : ''}
          </p>
        </div>
        <div style={styles.col}>
          <p style={styles.label}>Order details</p>
          <p style={styles.value}>
            Placed: {formatDateTime(order?.created_at)}
            {'\n'}
            Payment: {methodName} · {(order?.payment_status || '—').toUpperCase()}
            {'\n'}
            Status: {(order?.status || '—').toUpperCase()}
            {order?.tracking_number ? `\nTracking: ${order.carrier || 'Carrier'} · ${order.tracking_number}` : ''}
          </p>
        </div>
      </div>

      {/* Items or refund line */}
      {!refund && items.length > 0 && (
        <table style={styles.table}>
          <thead>
            <tr>
              <th style={styles.th}>Item</th>
              <th style={{ ...styles.th, textAlign: 'center' }}>Qty</th>
              <th style={{ ...styles.th, textAlign: 'right' }}>Unit price</th>
              <th style={{ ...styles.th, textAlign: 'right' }}>Amount</th>
            </tr>
          </thead>
          <tbody>
            {items.map((it) => (
              <tr key={it.id}>
                <td style={styles.td}>
                  {it.product_name}
                  {it.product_sku ? <span style={{ color: '#94a3b8' }}> · {it.product_sku}</span> : null}
                </td>
                <td style={{ ...styles.td, textAlign: 'center' }}>{it.quantity}</td>
                <td style={{ ...styles.td, ...styles.tdNum }}>{formatPrice(it.unit_price)}</td>
                <td style={{ ...styles.td, ...styles.tdNum }}>{formatPrice(it.subtotal)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {refund && (
        <table style={styles.table}>
          <thead>
            <tr>
              <th style={styles.th}>Refunded item</th>
              <th style={{ ...styles.th, textAlign: 'center' }}>Qty</th>
              <th style={{ ...styles.th, textAlign: 'right' }}>Refund amount</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td style={styles.td}>
                {refund.itemName || `Order ${order?.order_number}`}
                {refund.reason ? <span style={{ color: '#94a3b8' }}> · reason: {refund.reason}</span> : null}
              </td>
              <td style={{ ...styles.td, textAlign: 'center' }}>{refund.quantity || 1}</td>
              <td style={{ ...styles.td, ...styles.tdNum }}>{formatPrice(refund.amount)}</td>
            </tr>
          </tbody>
        </table>
      )}

      {/* Totals */}
      <div style={styles.totals}>
        {refund ? (
          <>
            <div style={styles.totalRow}>
              <span>Refund method</span>
              <span>{methodName}</span>
            </div>
            <div style={styles.totalRow}>
              <span>Requested on</span>
              <span>{formatDate(refund.requestedAt || order?.created_at)}</span>
            </div>
            {refund.status && (
              <div style={styles.totalRow}>
                <span>Status</span>
                <span style={{ textTransform: 'capitalize' }}>{refund.status}</span>
              </div>
            )}
            <div style={styles.grandRow}>
              <span>Refund total</span>
              <span>{formatPrice(paid)}</span>
            </div>
          </>
        ) : (
          <>
            <div style={styles.totalRow}>
              <span>Subtotal</span>
              <span>{formatPrice(subtotal)}</span>
            </div>
            <div style={styles.totalRow}>
              <span>Shipping</span>
              <span>{shipping === 0 ? 'FREE' : formatPrice(shipping)}</span>
            </div>
            <div style={styles.totalRow}>
              <span>Tax</span>
              <span>{formatPrice(tax)}</span>
            </div>
            {discount > 0 && (
              <div style={styles.totalRow}>
                <span>Discount{order?.promo_code ? ` (${order.promo_code})` : ''}</span>
                <span>−{formatPrice(discount)}</span>
              </div>
            )}
            <div style={styles.grandRow}>
              <span>Total</span>
              <span>{formatPrice(total)}</span>
            </div>
          </>
        )}
      </div>

      {/* Footnote banner */}
      {refund ? (
        <div style={{ ...styles.banner, background: '#f5f3ff', color: '#5b21b6' }}>
          This refund receipt confirms the amount returned for the referenced order. Refunds are issued to the
          original payment method within 5–7 business days of approval.
        </div>
      ) : (
        <div style={{ ...styles.banner, background: '#f0fdfa', color: '#134e4a' }}>
          Thank you for shopping with {STORE_NAME}! This receipt confirms your order was placed successfully. You can
          follow every tracking update live from your account page.
        </div>
      )}

      <p style={styles.footer}>
        {STORE_NAME} · {SUPPORT_EMAIL} · This is a system-generated document — no signature required.
        <br />
        Prices are shown in Pakistani Rupees (PKR).
      </p>
    </div>
  )
}

export default function PrintReceipt({ open, type = 'order', order, refund, customerName, onClose }) {
  // Open the print dialog once mounted; unmount ourselves after printing.
  useEffect(() => {
    if (!open || !order) return
    const done = () => onClose?.()
    window.addEventListener('afterprint', done, { once: true })
    const t = setTimeout(() => window.print(), 80)
    return () => {
      clearTimeout(t)
      window.removeEventListener('afterprint', done)
    }
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!open || !order) return null

  const docTitle = type === 'refund' ? 'Refund Receipt' : 'Order Receipt'

  return createPortal(
    <div className="print-receipt-root" style={styles.root} aria-hidden>
      <ReceiptInner docTitle={docTitle} order={order} refund={refund} customerName={customerName} />
    </div>,
    document.body
  )
}
