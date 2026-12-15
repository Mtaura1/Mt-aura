import { Link } from 'react-router-dom'
import { Target, Eye, HeartHandshake, Globe2, Sparkles, Leaf, ShieldCheck, Award } from 'lucide-react'
import { Card } from '../../components/ui'
import { freeShippingLabel, useSiteSettings } from '../../hooks/useSiteSettings'

const STATS = [
  { value: '2.4M+', label: 'Happy customers' },
  { value: '35k', label: 'Curated products' },
  { value: '120+', label: 'Countries served' },
  { value: '4.8/5', label: 'Average rating' },
]

const VALUES = [
  {
    icon: Target,
    title: 'Quality first',
    text: 'Every seller on MT Aura passes a strict quality review before a single product goes live. If it would not pass our own doorstep test, it does not reach yours.',
  },
  {
    icon: Eye,
    title: 'Radical transparency',
    text: 'What you see is what you get. Real photos, honest descriptions, clear pricing with no hidden fees at checkout.',
  },
  {
    icon: HeartHandshake,
    title: 'People over transactions',
    text: 'Our support team is measured on how quickly problems disappear — not on how quickly tickets close.',
  },
  {
    icon: Leaf,
    title: 'Lighter footprint',
    text: 'Consolidated shipping, recyclable packaging and carbon-conscious logistics partners across our network.',
  },
]

const MILESTONES = [
  { year: '2021', text: 'MT Aura launches with 200 hand-picked products and one very ambitious warehouse.' },
  { year: '2022', text: 'Crossing 100,000 customers, we open our buyer-protection program covering every single order.' },
  { year: '2024', text: 'The seller platform opens, bringing thousands of independent brands onto the marketplace.' },
  { year: '2026', text: 'MT Aura serves shoppers in more than 120 countries with localized payments and delivery.' },
]

export default function About() {
  const freeShipRs = freeShippingLabel(useSiteSettings())
  return (
    <div className="bg-white">
      {/* Hero */}
      <section className="relative overflow-hidden bg-gradient-to-br from-primary-600 via-primary-700 to-ink-900 py-20 text-center text-white">
        <div className="pointer-events-none absolute -left-24 top-0 h-96 w-96 rounded-full bg-white/10 blur-3xl" />
        <div className="pointer-events-none absolute -right-16 bottom-0 h-80 w-80 rounded-full bg-primary-400/30 blur-3xl" />
        <div className="container-app relative animate-fade-in">
          <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-4 py-1.5 text-sm font-semibold backdrop-blur">
            <Sparkles className="h-4 w-4 text-primary-300" /> Our story
          </span>
          <h1 className="mx-auto mt-6 max-w-3xl font-display text-4xl font-extrabold leading-tight sm:text-5xl">
            We built the marketplace we always wished existed.
          </h1>
          <p className="mx-auto mt-5 max-w-2xl text-lg text-primary-100">
            MT Aura started in 2021 with a simple frustration: buying online should be exciting, safe and honest.
            Today we connect millions of shoppers with thousands of curated sellers — and we are just getting started.
          </p>
        </div>
      </section>

      {/* Stats */}
      <section className="border-b border-ink-100 bg-white">
        <div className="container-app grid grid-cols-2 gap-6 py-12 md:grid-cols-4">
          {STATS.map((stat) => (
            <div key={stat.label} className="text-center">
              <p className="font-display text-3xl font-extrabold text-primary-600">{stat.value}</p>
              <p className="mt-1 text-sm font-medium text-ink-500">{stat.label}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Mission */}
      <section className="container-app py-16">
        <div className="grid items-center gap-10 lg:grid-cols-2">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full bg-primary-50 px-3 py-1 text-sm font-bold text-primary-700">
              <Globe2 className="h-4 w-4" /> Our mission
            </span>
            <h2 className="mt-4 font-display text-3xl font-extrabold text-ink-900">
              Great products, fair prices, zero surprises.
            </h2>
            <p className="mt-4 leading-relaxed text-ink-600">
              The marketplace economy was supposed to make shopping better. Somewhere along the way it became noisy,
              risky and full of counterfeit gamble. MT Aura exists to fix that. We curate sellers, verify quality,
              protect every purchase and keep prices honest — so the only thing you have to think about is what to buy next.
            </p>
            <p className="mt-4 leading-relaxed text-ink-600">
              Behind the scenes, our platform runs on modern cloud infrastructure with bank-grade security, real-time
              order tracking and a support team that actually answers. Storefront up top, serious engineering underneath.
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {VALUES.map((value) => (
              <Card key={value.title} hover className="p-5">
                <span className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-primary-50 text-primary-600">
                  <value.icon className="h-5 w-5" />
                </span>
                <h3 className="font-bold text-ink-900">{value.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-ink-500">{value.text}</p>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* Timeline */}
      <section className="bg-ink-50 py-16">
        <div className="container-app">
          <h2 className="text-center font-display text-3xl font-extrabold text-ink-900">The journey so far</h2>
          <div className="mx-auto mt-12 max-w-3xl">
            {MILESTONES.map((m, i) => (
              <div key={m.year} className="relative flex gap-6 pb-10 last:pb-0">
                {i < MILESTONES.length - 1 && (
                  <span className="absolute left-[27px] top-14 h-[calc(100%-3.5rem)] w-px bg-primary-200" />
                )}
                <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-primary-600 font-display text-sm font-extrabold text-white shadow-pop">
                  {m.year}
                </span>
                <Card className="flex-1 p-5">
                  <p className="leading-relaxed text-ink-600">{m.text}</p>
                </Card>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="container-app py-16 text-center">
        <Card className="relative overflow-hidden bg-gradient-to-br from-ink-900 to-ink-800 p-10 text-white sm:p-14">
          <Award className="pointer-events-none absolute -right-8 -top-8 h-48 w-48 text-white/5" />
          <h2 className="font-display text-3xl font-extrabold">Ready to shop the MT Aura way?</h2>
          <p className="mx-auto mt-3 max-w-xl text-ink-300">
            Join millions of happy customers. Free shipping over {freeShipRs}, buyer protection included, returns
            made painless.
          </p>
          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <Link
              to="/products"
              className="rounded-xl bg-primary-600 px-7 py-3 font-bold text-white shadow-pop transition-all hover:bg-primary-700 hover:shadow-lg"
            >
              Start shopping
            </Link>
            <Link
              to="/register"
              className="rounded-xl border border-white/20 px-7 py-3 font-bold text-white transition-colors hover:bg-white/10"
            >
              Create free account
            </Link>
          </div>
        </Card>
      </section>
    </div>
  )
}
