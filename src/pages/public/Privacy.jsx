import { Link } from 'react-router-dom'
import { FileText, Lock, Mail, ShieldCheck } from 'lucide-react'
import { Card } from '../../components/ui'
import { SUPPORT_EMAIL } from '../../constants'

const SECTIONS = [
  {
    title: 'Data we collect',
    paras: [
      'When you create an MT Aura account we collect your name, email address and (optionally) your phone number. When you shop we collect order details — the products you buy, quantities, prices, shipping address and the payment method you chose. We also store your cart, wishlist, reviews and support messages so the platform works for you.',
      'We collect limited technical data such as session tokens and timestamps needed to keep you signed in and to secure the platform. We do not collect payment card numbers on our servers — card data is handled by our payment processing flow and never displayed to staff.',
    ],
  },
  {
    title: 'How we use your data',
    paras: [
      'Your data is used to operate the marketplace: processing orders, arranging delivery, handling returns and refunds, notifying you about order milestones, and answering support tickets. Your email is also used for account security messages such as password resets and login alerts.',
      'We may use aggregate, anonymized statistics (for example "top selling categories this month") to improve the marketplace. We send marketing emails only if you opt in, and every marketing email includes a one-click unsubscribe.',
    ],
  },
  {
    title: 'Storage & security (Supabase)',
    paras: [
      'All MT Aura data is stored in a Supabase cloud database using PostgreSQL with row-level security (RLS) enforced at the database layer. RLS policies mean that you can only ever read and modify your own rows — your cart, orders, addresses, tickets and reviews are invisible to other customers, and staff access is scoped by role.',
      'Authentication is handled by Supabase Auth: passwords are hashed with industry-standard algorithms and are never stored or displayed in plaintext. Data is encrypted in transit over HTTPS and at rest. Access to production data by MT Aura engineers is limited, logged and reviewed.',
    ],
  },
  {
    title: 'Cookies & local storage',
    paras: [
      'We use browser local storage to keep your authentication session (a signed token that lets the app remember you between visits) and small preference values such as cart state during a browsing session. These are functional cookies and storage keys — the platform does not work correctly without them.',
      'We do not use advertising trackers or sell behavioral profiles to third parties. If you clear your browser storage, you will simply be signed out on your next visit.',
    ],
  },
  {
    title: 'Third parties we rely on',
    paras: [
      'MT Aura works with a small set of trusted providers: Supabase for database, authentication and storage hosting; payment processors for card payments and refunds; and logistics partners for shipping. Each provider only receives the data necessary to perform its function — for example, logistics partners receive your shipping address and order contents, nothing more.',
      'We never sell your personal data, and we do not share it with third parties for their own marketing purposes.',
    ],
  },
  {
    title: 'Data retention',
    paras: [
      'Order and payment records are retained for as long as required by tax, accounting and consumer-protection law (typically seven years). Profile data is retained while your account is active. Support tickets are kept for three years after resolution so we can reference your history if you write back.',
      'When you delete your account or ask us to erase your data, we remove or irreversibly anonymize everything not required by law, including your profile, addresses, wishlist and cart. Reviews you published may be retained in anonymized form ("MT Aura shopper") to keep product ratings meaningful.',
    ],
  },
  {
    title: 'Your rights',
    paras: [
      'You have the right to access the personal data we hold about you, to correct inaccurate data, and to request deletion of your data where no legal obligation requires us to keep it. You can download your order history directly from Account → My Orders at any time.',
      'To exercise any of these rights, email us at the address below from the email linked to your account — we verify your identity, act within 30 days and confirm in writing what was changed or deleted. You may also object to marketing communication at any time by unsubscribing.',
    ],
  },
  {
    title: "Children's privacy",
    paras: [
      'MT Aura is not directed at children under 16, and we do not knowingly collect personal data from children. If we learn that an account belongs to a child under 16, we will close the account and delete associated personal data as quickly as possible.',
      'Parents or guardians who believe a child has created an account with us can contact the support address below and we will remove it.',
    ],
  },
  {
    title: 'Changes to this policy',
    paras: [
      'We may update this Privacy Policy as the platform evolves or as laws change. When we make material changes we will announce them on the platform and update the "last updated" date above. Continued use of MT Aura after an update means you accept the revised policy.',
      'Significant changes — such as new categories of data collection or new third-party processors — will be communicated by email to account holders before they take effect, with an easy way to opt out where the law requires one.',
    ],
  },
  {
    title: 'Contact us about privacy',
    paras: [
      'Questions, requests or concerns about your privacy can be sent to our support team at any time. We treat privacy requests with priority and answer every message within 30 days — usually within one business day.',
      'If you are unhappy with how we handled a privacy matter, you also have the right to lodge a complaint with your local data-protection authority.',
    ],
  },
]

export default function Privacy() {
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
              Privacy Policy
            </h1>
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-ink-500 sm:text-base">
              This policy explains what data MT Aura collects, why we collect it, how it is stored and secured,
              and the rights you have over it. Short version: we collect only what the marketplace needs, protect
              it seriously and never sell it.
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
                  <p key={j}>{para}</p>
                ))}
              </div>
            </section>
          ))}

          {/* Security highlights */}
          <div className="grid gap-4 sm:grid-cols-2">
            <Card className="flex items-start gap-3.5 p-5">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                <Lock className="h-5 w-5" />
              </span>
              <div>
                <p className="text-sm font-bold text-ink-900">Row-level security, always on</p>
                <p className="mt-1 text-sm leading-relaxed text-ink-500">
                  Every table in the MT Aura database enforces RLS — the database itself refuses to return rows
                  that do not belong to you.
                </p>
              </div>
            </Card>
            <Card className="flex items-start gap-3.5 p-5">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                <ShieldCheck className="h-5 w-5" />
              </span>
              <div>
                <p className="text-sm font-bold text-ink-900">Encrypted in transit & at rest</p>
                <p className="mt-1 text-sm leading-relaxed text-ink-500">
                  HTTPS everywhere, hashed passwords via Supabase Auth, and encryption at rest for all stored
                  data.
                </p>
              </div>
            </Card>
          </div>

          {/* Contact footer card */}
          <Card className="mt-2 flex flex-col items-start gap-4 p-6 sm:flex-row sm:items-center">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary-50 text-primary-600">
              <Mail className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold text-ink-900">Want to access or delete your data?</p>
              <p className="mt-0.5 text-sm text-ink-500">
                Email us from your registered address, or use the{' '}
                <Link to="/contact" className="font-semibold text-primary-600 hover:underline">contact form</Link>{' '}
                while signed in — both reach the same privacy team.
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
