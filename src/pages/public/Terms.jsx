import { Link } from 'react-router-dom'
import { FileText, Mail, ShieldCheck } from 'lucide-react'
import { Card } from '../../components/ui'
import { SUPPORT_EMAIL } from '../../constants'
import { freeShippingLabel, formatMoneyShort, useSiteSettings } from '../../hooks/useSiteSettings'

const SECTIONS = [
  {
    title: 'Acceptance of Terms',
    paras: [
      'By accessing or shopping on MT Aura (the "Service"), you agree to be bound by these Terms of Service, our Privacy Policy and any additional guidelines published on the platform. If you do not agree with any part of these terms, you must stop using the Service immediately.',
      'MT Aura may update these terms from time to time to reflect changes in our services, technology or applicable law. Continued use of the Service after an update constitutes acceptance of the revised terms, and the "last updated" date above will always reflect the current version.',
    ],
  },
  {
    title: 'Accounts & Eligibility',
    paras: [
      'You must provide accurate, current and complete information when creating an MT Aura account, including your legal name and a valid email address. You are responsible for safeguarding your password and for all activity that occurs under your account — passwords are stored and verified exclusively by our authentication provider and are never visible to MT Aura staff.',
      'You must be at least 16 years old to create an account. Accounts found to contain false identity information, duplicate registrations used to abuse promotions, or signs of unauthorized access may be suspended or permanently removed, with orders cancelled and refunds issued where applicable.',
    ],
  },
  {
    title: 'Purchases, Pricing & Payment',
    paras: [
      'All prices on MT Aura are displayed in US dollars and include applicable product taxes unless stated otherwise. Promotional prices are genuine limited-time offers; compare-at prices reflect the recent selling price of the same or equivalent item. We do not inflate prices to manufacture fake discounts.',
      'MT Aura accepts Cash on Delivery and Bank Transfer payments. COD orders are marked paid upon courier collection; bank-transfer orders are confirmed once the buyer uploads their payment screenshot with the payment date/time or transaction ID and our team verifies the transfer. You may also order as a guest without an account — we contact you on the phone or WhatsApp number provided at checkout. Valid promo codes are applied to your subtotal exactly once, before shipping fees are calculated.',
      'An order is a binding commitment once confirmed. In the rare case of a pricing or stock error we will contact you before charging or shipping, and you may confirm, adjust or cancel the order at no cost.',
    ],
  },
  {
    title: 'Shipping & Delivery',
    paras: [
      'Standard delivery takes 3–7 business days at a flat rate of {SHIPFEE} per order, and is free on every order over {THRESHOLD}. Express options are available for select regions at checkout. Estimated delivery windows are provided in good faith but are not guaranteed, as carrier delays outside our control can occur.',
      'Risk of loss passes to you upon our delivery of the parcel to the carrier; however, our buyer protection program covers every order, so if a parcel is lost in transit or arrives damaged we will replace or refund it. You are responsible for providing a complete and accurate shipping address — costs arising from incorrect addresses are borne by the customer.',
    ],
  },
  {
    title: 'Returns & Refunds (14-day policy)',
    paras: [
      'You may return any item within 14 days of delivery for a refund. Items should be unused, in their original packaging and, where applicable, with tags attached. To start a return, open the order in your account and submit a return request with a reason — our team reviews requests, typically within one business day.',
      'Approved refunds are issued to the original payment method within 5 business days of the returned item reaching our warehouse. Return shipping is free when the item arrived damaged, is incorrect or does not match its description; in all other cases a return shipping fee may be deducted from the refund.',
      'Certain hygiene-sensitive categories (for example opened personal-care items) may be excluded from returns for safety reasons — any such restriction is clearly stated on the product page before purchase.',
    ],
  },
  {
    title: 'Prohibited Use',
    paras: [
      'You may not use MT Aura to purchase products for resale without a seller agreement, to manipulate reviews or ratings, to exploit promotions or referral credits, or to interfere with the platform through automated scraping, credential stuffing, or attempts to bypass our security controls.',
      'Fraudulent orders, payment abuse and chargeback fraud will result in immediate account termination, cancellation of associated orders and, where required, cooperation with payment providers and law enforcement. We reserve the right to refuse service to anyone for conduct that harms shoppers, sellers or the MT Aura community.',
    ],
  },
  {
    title: 'Seller Obligations',
    paras: [
      'Every seller on MT Aura passes a quality and authenticity review before listings go live. Sellers must ship within their stated handling time, describe products truthfully with real photos, honor our returns policy and maintain the stock accuracy of their listings.',
      'Sellers are responsible for the legality, safety and quality of the goods they offer, including compliance with applicable consumer-protection and product-safety regulations. MT Aura actively monitors storefronts and may delist products, withhold payouts, or remove sellers who violate these obligations.',
    ],
  },
  {
    title: 'Intellectual Property',
    paras: [
      'The MT Aura name, wordmark, platform software, and all original content on the Service are owned by MT Aura or its licensors and are protected by intellectual-property laws. You may not copy, reproduce or create derivative works from the platform without written permission.',
      'Product images and descriptions remain the property of their respective sellers or brand owners. If you believe content on the platform infringes your rights, contact us with details of the allegedly infringing material and we will investigate and remove infringing content promptly.',
    ],
  },
  {
    title: 'Limitation of Liability',
    paras: [
      'MT Aura provides the Service "as is" and "as available". While we work hard to keep product information accurate and the platform reliable, we do not warrant that it will be uninterrupted or error-free. To the maximum extent permitted by law, our aggregate liability for any claim relating to an order is limited to the amount you paid for that order.',
      'Nothing in these terms excludes liability that cannot be excluded under applicable law, including statutory consumer guarantees. Nothing on this page limits your rights as a consumer under the law of your country of residence.',
    ],
  },
  {
    title: 'Governing Law & Changes',
    paras: [
      'These terms are governed by the laws of the State of California, United States, without regard to conflict-of-law principles. Disputes will first be addressed through our support process; formal claims are subject to the jurisdiction of the courts located in San Francisco County, California.',
      'If any provision of these terms is found unenforceable, the remaining provisions stay in full force. You can review the current version of these terms at any time on this page — material changes will be announced on the platform before they take effect.',
    ],
  },
]

export default function Terms() {
  // Shipping figures follow the Super Admin's Settings, like the storefront.
  const siteSettings = useSiteSettings()
  const freeShipRs = freeShippingLabel(siteSettings)
  const shipFeeRs = formatMoneyShort(siteSettings?.shipping_fee) || 'Rs 250'
  const fill = (text) => text.replaceAll('{THRESHOLD}', freeShipRs).replaceAll('{SHIPFEE}', shipFeeRs)

  return (
    <div className="bg-white">
      {/* Header */}
      <section className="border-b border-ink-100 bg-gradient-to-br from-primary-50 via-white to-white">
        <div className="container-app py-12">
          <div className="mx-auto max-w-3xl">
            <span className="inline-flex items-center gap-2 rounded-full bg-white px-3.5 py-1.5 text-xs font-bold text-ink-600 shadow-soft ring-1 ring-ink-100">
              <FileText className="h-3.5 w-3.5 text-primary-600" />
              Last updated: December 2026
            </span>
            <h1 className="mt-4 font-display text-3xl font-extrabold tracking-tight text-ink-900 sm:text-4xl">
              Terms of Service
            </h1>
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-ink-500 sm:text-base">
              These terms form the agreement between you and MT Aura when you browse, buy or sell on our
              marketplace. We have written them in plain language — please take a few minutes to read them.
            </p>
          </div>
        </div>
      </section>

      {/* Body */}
      <section className="container-app py-12">
        <div className="mx-auto max-w-3xl space-y-10">
          {SECTIONS.map((section, i) => (
            <section key={section.title} id={`section-${i + 1}`}>
              <h2 className="flex items-center gap-3 font-display text-xl font-extrabold text-ink-900">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary-50 text-sm font-extrabold text-primary-700">
                  {i + 1}
                </span>
                {section.title}
              </h2>
              <div className="mt-3.5 space-y-3 text-[15px] leading-relaxed text-ink-600">
                {section.paras.map((para, j) => (
                  <p key={j}>{fill(para)}</p>
                ))}
              </div>
            </section>
          ))}

          {/* Contact footer card */}
          <Card className="mt-4 flex flex-col items-start gap-4 p-6 sm:flex-row sm:items-center">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary-50 text-primary-600">
              <ShieldCheck className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold text-ink-900">Questions about these terms?</p>
              <p className="mt-0.5 text-sm text-ink-500">
                Our support team can clarify anything on this page, see our{' '}
                <Link to="/faq" className="font-semibold text-primary-600 hover:underline">FAQ</Link> or{' '}
                <Link to="/contact" className="font-semibold text-primary-600 hover:underline">contact us</Link>{' '}
                directly.
              </p>
            </div>
            <a
              href={`mailto:${SUPPORT_EMAIL}`}
              className="inline-flex items-center gap-2 rounded-xl border border-ink-200 px-4 py-2.5 text-sm font-bold text-ink-700 transition-colors hover:border-primary-400 hover:text-primary-600"
            >
              <Mail className="h-4 w-4" /> {SUPPORT_EMAIL}
            </a>
          </Card>
        </div>
      </section>
    </div>
  )
}
