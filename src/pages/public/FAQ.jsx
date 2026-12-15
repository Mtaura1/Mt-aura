import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ChevronDown, HelpCircle, RotateCcw, Search, ShieldCheck, ShoppingCart, Store, Truck,
} from 'lucide-react'
import { Card, EmptyState, LinkButton } from '../../components/ui'
import { freeShippingLabel, formatMoneyShort, useSiteSettings } from '../../hooks/useSiteSettings'
import { cn } from '../../utils/format'

const FAQ_SECTIONS = [
  {
    id: 'ordering',
    title: 'Ordering & Payment',
    icon: ShoppingCart,
    questions: [
      {
        q: 'How do I place an order on MT Aura?',
        a: 'Browse or search for a product, pick your quantity and press “Add to cart”. When you are ready, open your cart and follow checkout: confirm your shipping address, choose a payment method and place the order. You will get an instant confirmation with a tracking-ready order number, and every status change shows up in Account → My Orders.',
      },
      {
        q: 'Which payment methods can I use?',
        a: 'MT Aura accepts Cash on Delivery and Bank Transfer. COD is the easiest — pay the courier when your parcel arrives, and you can even order without an account. For bank transfer, send the amount to the account shown at checkout, then upload your payment screenshot with the payment date/time and transaction ID — our team confirms it, usually within a few hours. Need help? Tap the WhatsApp button on any page.',
      },
      {
        q: 'Do you support promo codes?',
        a: 'Yes! Enter a promo code in the dedicated field at checkout and press Apply. Percentage codes deduct a share of your subtotal, fixed codes subtract a flat amount, and each code shows a clear error if it is expired, not yet active, or has hit its usage limit. Only one code can be applied per order.',
      },
      {
        q: 'Can I cancel or change an order after paying?',
        a: 'You can cancel yourself while the order is still “Pending” or “Confirmed” — just open it from Account → My Orders. Once it moves to “Processing” it is being packed and can no longer be edited, but you can always return it after delivery within 14 days.',
      },
    ],
  },
  {
    id: 'shipping',
    title: 'Shipping & Delivery',
    icon: Truck,
    questions: [
      {
        q: 'How much does shipping cost?',
        a: 'Standard shipping is a flat {SHIPFEE} per order — and completely free on every order over {THRESHOLD}. The fee (or free shipping) is calculated automatically at checkout based on your subtotal, so you always see the final number before you pay.',
      },
      {
        q: 'How long does delivery take?',
        a: 'Most orders arrive within 3–7 business days. Express 1–2 business day delivery is offered for select regions at checkout. Orders move through pending, confirmed, processing, shipped and delivered — each milestone is timestamped in your account and pushed to your notifications.',
      },
      {
        q: 'Do you ship internationally?',
        a: 'Yes — MT Aura serves shoppers in more than 120 countries. Available destinations and estimated delivery windows appear at checkout once you enter your address. Any customs duties for international parcels are set by your local authorities and are not collected by MT Aura.',
      },
      {
        q: 'How do I track my order?',
        a: 'Open Account → My Orders and select the order to see its live status timeline. We also send a notification for every milestone, and once an order is shipped the carrier reference is shown on the order page.',
      },
    ],
  },
  {
    id: 'returns',
    title: 'Returns & Refunds',
    icon: RotateCcw,
    questions: [
      {
        q: 'What is your return policy?',
        a: 'You can return any item within 14 days of delivery. Items should be unused and in their original packaging with tags attached. Start the return from Account → My Orders → Request return, pick a reason, add a note if needed — our team typically reviews requests within one business day.',
      },
      {
        q: 'When do I get my refund?',
        a: 'Once your return is approved and the item reaches our warehouse, the refund is issued to your original payment method within 5 business days. For Cash on Delivery orders we refund by bank transfer using the details you provide. Return shipping is free when the item arrived damaged, wrong or not as described.',
      },
      {
        q: 'What if my item arrives damaged or is wrong?',
        a: 'That is exactly what buyer protection is for. Request a return with the reason “Item arrived damaged” or “Wrong item received”, attach a photo if you can, and we will arrange a free replacement or a full refund — including the return shipping. No lengthy disputes, no fine print.',
      },
    ],
  },
  {
    id: 'account',
    title: 'Account & Security',
    icon: ShieldCheck,
    questions: [
      {
        q: 'Do I need an account to shop?',
        a: 'Yes — a free account keeps your cart, wishlist, orders, reviews and support tickets in one secure place, and lets us protect every purchase you make. Registration takes under a minute: just your name, email and a password of 8+ characters.',
      },
      {
        q: 'How is my data protected?',
        a: 'All MT Aura data lives in a Supabase cloud database protected by row-level security (RLS): you can only ever read and modify your own cart, orders, addresses and tickets — staff queries are scoped by role. Passwords are handled exclusively by Supabase Auth and are never visible to anyone, including our team.',
      },
      {
        q: 'I forgot my password — what now?',
        a: 'Use the “Forgot password” link on the sign-in page. We email you a secure reset link that brings you straight back to a page where you can choose a new password. The link expires after a short window for your safety, so request a fresh one if it lapses.',
      },
    ],
  },
  {
    id: 'sellers',
    title: 'Seller Info',
    icon: Store,
    questions: [
      {
        q: 'How do I sell on MT Aura?',
        a: 'MT Aura works with vetted sellers. Reach out via the contact page with your brand, product range and monthly volumes — our merchandising team reviews every application and onboards successful sellers with catalog, inventory and order-management tooling from day one.',
      },
      {
        q: 'What quality standards do sellers follow?',
        a: 'Every seller passes a quality review before a single listing goes live, and storefronts are monitored continuously. Misleading photos, fake discounts or counterfeit goods lead to immediate delisting. Quality is non-negotiable on MT Aura — it is what buyer protection stands on.',
      },
      {
        q: 'How are product reviews kept honest?',
        a: 'Only customers with a verified purchase of that exact product can write a review — the system checks your order history automatically. Reviews display your display name and are moderated for spam or abuse, so the ratings you see reflect real orders from real shoppers.',
      },
    ],
  },
]

export default function FAQ() {
  const [query, setQuery] = useState('')
  const [openKey, setOpenKey] = useState(null) // "sectionId::index" — only one open at a time

  // Shipping figures come from Settings so the answers never drift from the
  // storefront (announcement bar, checkout, product pages all match).
  const siteSettings = useSiteSettings()
  const freeShipRs = freeShippingLabel(siteSettings)
  const shipFeeRs = formatMoneyShort(siteSettings?.shipping_fee) || 'Rs 250'

  const term = query.trim().toLowerCase()

  const sections = useMemo(() => {
    const rendered = FAQ_SECTIONS.map((section) => ({
      ...section,
      questions: section.questions.map((item) => ({
        ...item,
        a: item.a.replaceAll('{THRESHOLD}', freeShipRs).replaceAll('{SHIPFEE}', shipFeeRs),
      })),
    }))
    if (!term) return rendered
    return rendered
      .map((section) => ({
        ...section,
        questions: section.questions.filter(
          (item) => item.q.toLowerCase().includes(term) || item.a.toLowerCase().includes(term)
        ),
      }))
      .filter((section) => section.questions.length > 0)
  }, [term, freeShipRs, shipFeeRs])

  const matchCount = useMemo(
    () => sections.reduce((sum, s) => sum + s.questions.length, 0),
    [sections]
  )

  const toggle = (key) => setOpenKey((current) => (current === key ? null : key))

  return (
    <div className="container-app py-10 lg:py-14">
      {/* Heading + search */}
      <div className="mx-auto max-w-2xl text-center">
        <p className="text-xs font-bold uppercase tracking-widest text-primary-600">Help center</p>
        <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight text-ink-900 sm:text-4xl">
          Frequently asked questions
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-ink-500 sm:text-base">
          Everything about ordering, payments, shipping, returns and your account — searchable in one place.
        </p>
        <div className="relative mx-auto mt-6 max-w-xl">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search answers — e.g. returns, shipping, promo codes…"
            aria-label="Search FAQ"
            className="w-full rounded-2xl border border-ink-200 bg-white py-3 pl-11 pr-10 text-sm text-ink-800 placeholder-ink-400 shadow-soft outline-none transition-all focus:border-primary-500 focus:ring-4 focus:ring-primary-500/10"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear search"
              className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full px-2 py-1.5 text-lg leading-none text-ink-400 transition-colors hover:bg-ink-100 hover:text-ink-700"
            >
              ×
            </button>
          )}
        </div>
        {term && (
          <p className="mt-3 text-sm text-ink-500">
            {matchCount > 0 ? (
              <>
                <span className="font-bold text-ink-900">{matchCount}</span> answer
                {matchCount === 1 ? '' : 's'} matching “{query.trim()}”
              </>
            ) : (
              <>No answers matched “{query.trim()}”.</>
            )}
          </p>
        )}
      </div>

      {/* Accordion sections */}
      <div className="mx-auto mt-10 max-w-3xl space-y-8">
        {sections.map((section) => {
          const SectionIcon = section.icon
          return (
            <section key={section.id}>
              <div className="mb-3 flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary-50 text-primary-600">
                  <SectionIcon className="h-5 w-5" />
                </span>
                <h2 className="font-display text-lg font-extrabold text-ink-900 sm:text-xl">{section.title}</h2>
              </div>

              <div className="space-y-2.5">
                {section.questions.map((item, i) => {
                  const key = `${section.id}::${i}`
                  const open = openKey === key
                  return (
                    <div
                      key={key}
                      className={cn(
                        'overflow-hidden rounded-2xl border bg-white shadow-soft transition-colors',
                        open ? 'border-primary-200' : 'border-ink-100'
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => toggle(key)}
                        aria-expanded={open}
                        className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left"
                      >
                        <span
                          className={cn(
                            'text-sm font-bold transition-colors sm:text-[15px]',
                            open ? 'text-primary-700' : 'text-ink-800'
                          )}
                        >
                          {item.q}
                        </span>
                        <ChevronDown
                          className={cn(
                            'h-4 w-4 shrink-0 transition-transform duration-300',
                            open ? 'rotate-180 text-primary-600' : 'text-ink-400'
                          )}
                        />
                      </button>
                      {open && (
                        <div className="animate-fade-in px-5 pb-5">
                          <p className="border-t border-ink-100 pt-4 text-sm leading-relaxed text-ink-600">
                            {item.a}
                          </p>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            </section>
          )
        })}

        {sections.length === 0 && (
          <Card>
            <EmptyState
              icon={HelpCircle}
              title="No answers found"
              description={`We couldn't find anything about “${query.trim()}”. Try different keywords — or ask us directly and we'll reply within 24 hours.`}
              action={<LinkButton to="/contact" variant="outline">Contact support</LinkButton>}
            />
          </Card>
        )}
      </div>

      {/* CTA card */}
      <Card className="relative mx-auto mt-12 max-w-3xl overflow-hidden bg-gradient-to-r from-ink-900 to-ink-800 p-8 text-white sm:p-10">
        <div className="pointer-events-none absolute -right-12 -top-12 h-48 w-48 rounded-full bg-primary-500/20 blur-2xl" />
        <div className="relative flex flex-col items-start justify-between gap-5 sm:flex-row sm:items-center">
          <div>
            <h2 className="font-display text-xl font-extrabold sm:text-2xl">Still have questions?</h2>
            <p className="mt-1.5 max-w-md text-sm text-ink-300">
              Our support team answers every message within 24 hours — order issues jump the queue.
            </p>
          </div>
          <LinkButton to="/contact" className="shrink-0">
            Contact our team
          </LinkButton>
        </div>
      </Card>
    </div>
  )
}
