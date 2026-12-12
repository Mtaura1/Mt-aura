import { Outlet } from 'react-router-dom'
import { Store, ShieldCheck, Sparkles, Lock } from 'lucide-react'
import { Link } from 'react-router-dom'

/** Split-screen layout for auth pages (login / register / forgot password). */
export default function AuthLayout() {
  return (
    <div className="flex min-h-screen bg-white">
      {/* Brand panel */}
      <div className="relative hidden w-1/2 flex-col justify-between overflow-hidden bg-gradient-to-br from-primary-600 via-primary-700 to-ink-900 p-10 lg:flex">
        <div className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full bg-white/10 blur-2xl" />
        <div className="pointer-events-none absolute -bottom-32 -left-16 h-96 w-96 rounded-full bg-primary-400/20 blur-3xl" />
        <Link to="/" className="relative flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/15 font-display text-2xl font-extrabold text-white backdrop-blur">
            A
          </span>
          <span className="font-display text-2xl font-extrabold text-white">
            MT<span className="text-primary-200"> Aura</span>
          </span>
        </Link>
        <div className="relative">
          <h1 className="max-w-md font-display text-4xl font-extrabold leading-tight text-white">
            Shopping that feels like magic.
          </h1>
          <p className="mt-4 max-w-md text-lg text-primary-100">
            Join millions of shoppers on MT Aura — quality products, honest prices, and delivery you can track every step of the way.
          </p>
          <ul className="mt-8 space-y-4">
            {[
              { icon: Sparkles, text: 'Curated deals updated daily' },
              { icon: ShieldCheck, text: 'Buyer protection on every order' },
              { icon: Store, text: 'Track orders from checkout to door' },
            ].map((f) => (
              <li key={f.text} className="flex items-center gap-3 text-white">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/15 backdrop-blur">
                  <f.icon className="h-4.5 w-4.5 h-[18px] w-[18px]" />
                </span>
                <span className="font-medium">{f.text}</span>
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-xs text-primary-200/80">© {new Date().getFullYear()} MT Aura Marketplace. All rights reserved.</p>
      </div>

      {/* Form panel */}
      <div className="flex w-full items-center justify-center px-4 py-10 sm:px-8 lg:w-1/2">
        <div className="w-full max-w-md animate-slide-up">
          <Outlet />
          <p className="mt-8 flex items-center justify-center gap-1.5 text-center text-xs text-ink-400">
            <Lock className="h-3.5 w-3.5" />
            Secured by Supabase Auth — your data stays protected.
          </p>
        </div>
      </div>
    </div>
  )
}
