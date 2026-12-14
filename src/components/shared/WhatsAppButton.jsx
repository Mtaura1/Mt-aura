import { MessageCircle } from 'lucide-react'
import { cn } from '../../utils/format'

/** Digits-only version of a phone number for wa.me links. */
export function waDigits(number) {
  return String(number || '').replace(/[^0-9]/g, '')
}

/** Build a https://wa.me deep link with a prefilled message. */
export function waLink(number, message = '') {
  const digits = waDigits(number)
  if (!digits) return ''
  const query = message ? `?text=${encodeURIComponent(message)}` : ''
  return `https://wa.me/${digits}${query}`
}

/**
 * Green WhatsApp contact button.
 *
 *  <WhatsAppButton number="+92 300 1234567" message="Hi MT Aura!" />
 *  <WhatsAppButton number={n} floating />   // fixed bubble, mobile friendly
 */
export function WhatsAppButton({ number, message = 'Hello MT Aura! I have a question about my order.', label, className, floating = false }) {
  const href = waLink(number, message)
  if (!href) return null

  if (floating) {
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Chat with MT Aura on WhatsApp"
        className={cn(
          'group fixed bottom-5 right-5 z-[80] flex items-center gap-2 rounded-full bg-[#25D366] py-3 pl-3.5 pr-4 text-white shadow-lg shadow-emerald-900/25 transition-all duration-300 hover:scale-105 hover:shadow-xl active:scale-95 animate-pop-in',
          className
        )}
      >
        <MessageCircle className="h-5 w-5 fill-white/20" />
        <span className="hidden text-sm font-bold sm:inline">WhatsApp us</span>
      </a>
    )
  }

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(
        'flex items-center justify-center gap-2 rounded-xl bg-[#25D366] px-4 py-2.5 text-sm font-bold text-white shadow-sm transition-all duration-200 hover:bg-[#1fbb57] active:scale-[.98]',
        className
      )}
    >
      <MessageCircle className="h-4.5 w-4.5 h-[18px] w-[18px] fill-white/20" />
      {label || (waDigits(number) ? `WhatsApp ${number}` : 'WhatsApp us')}
    </a>
  )
}

export default WhatsAppButton
