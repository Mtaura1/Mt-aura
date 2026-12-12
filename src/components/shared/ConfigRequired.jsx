import { Database, ExternalLink, RefreshCw, Server, ShieldCheck, Terminal } from 'lucide-react'

/**
 * Full-screen setup panel rendered when the Supabase environment variables are
 * missing or malformed in the current build. Tells the operator EXACTLY which
 * variables to set and where — locally (.env) and on Vercel.
 */
export default function ConfigRequired({ config }) {
  const issues = config?.issues?.length ? config.issues : [{ variable: '—', problem: 'Unknown configuration problem.' }]

  return (
    <div className="min-h-screen bg-ink-950 text-ink-100 flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-3xl space-y-6">
        {/* Brand */}
        <div className="flex items-center gap-3">
          <div className="h-11 w-11 rounded-xl bg-primary-500 grid place-items-center font-black text-white text-lg">MA</div>
          <div>
            <p className="text-xl font-bold tracking-tight">MT Aura</p>
            <p className="text-xs text-ink-400">Marketplace platform</p>
          </div>
        </div>

        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-5 flex items-start gap-4">
          <Server className="h-6 w-6 text-amber-400 shrink-0 mt-0.5" />
          <div>
            <h1 className="text-lg font-bold text-amber-300">Supabase configuration required</h1>
            <p className="text-sm text-ink-300 mt-1">
              This build cannot reach the backend because the Supabase environment variables were missing or invalid
              when it was compiled. Vite reads <code className="text-amber-300">VITE_*</code> variables at{' '}
              <strong>build time</strong> — after setting them you must rebuild / redeploy.
            </p>
          </div>
        </div>

        {/* Detected issues */}
        <div className="rounded-2xl border border-ink-800 bg-ink-900 overflow-hidden">
          <div className="px-5 py-3 border-b border-ink-800 text-sm font-semibold text-ink-300">
            Problems detected in this build
          </div>
          <ul className="divide-y divide-ink-800">
            {issues.map((issue, idx) => (
              <li key={idx} className="px-5 py-3 flex items-start gap-3">
                <span className="mt-1 h-2 w-2 rounded-full bg-red-500 shrink-0" />
                <div className="text-sm">
                  <span className="font-mono text-red-400">{issue.variable}</span>
                  <span className="text-ink-400"> — {issue.problem}</span>
                </div>
              </li>
            ))}
          </ul>
        </div>

        {/* The two variables to set */}
        <div className="rounded-2xl border border-ink-800 bg-ink-900 overflow-hidden">
          <div className="px-5 py-3 border-b border-ink-800 text-sm font-semibold text-ink-300 flex items-center gap-2">
            <Database className="h-4 w-4 text-primary-400" />
            Set these 2 variables (Supabase Dashboard → Settings → API)
          </div>
          <div className="p-5 space-y-3 font-mono text-sm">
            <div className="rounded-lg bg-ink-950 border border-ink-800 p-3">
              <p className="text-ink-400 text-xs mb-1">Variable 1</p>
              <p className="text-emerald-400 break-all">VITE_SUPABASE_URL=https://&lt;your-project-ref&gt;.supabase.co</p>
            </div>
            <div className="rounded-lg bg-ink-950 border border-ink-800 p-3">
              <p className="text-ink-400 text-xs mb-1">Variable 2 (paste the FULL key)</p>
              <p className="text-emerald-400 break-all">VITE_SUPABASE_ANON_KEY=&lt;your-full-anon-public-key&gt;</p>
            </div>
            <p className="text-xs text-ink-400 flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
              The anon key is safe for browsers — your data stays protected by Supabase RLS policies.
            </p>
          </div>
        </div>

        {/* Where to set them */}
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="rounded-2xl border border-ink-800 bg-ink-900 p-5">
            <p className="text-sm font-semibold text-ink-200 flex items-center gap-2 mb-2">
              <Terminal className="h-4 w-4 text-primary-400" /> Locally
            </p>
            <ol className="text-sm text-ink-400 space-y-1.5 list-decimal list-inside">
              <li>Create a <code className="text-ink-200">.env</code> file in the project root</li>
              <li>Add both variables above (no quotes, no spaces)</li>
              <li>Restart <code className="text-ink-200">npm run dev</code></li>
            </ol>
          </div>
          <div className="rounded-2xl border border-ink-800 bg-ink-900 p-5">
            <p className="text-sm font-semibold text-ink-200 flex items-center gap-2 mb-2">
              <RefreshCw className="h-4 w-4 text-primary-400" /> On Vercel
            </p>
            <ol className="text-sm text-ink-400 space-y-1.5 list-decimal list-inside">
              <li>Project → Settings → Environment Variables</li>
              <li>Add both variables for Production + Preview</li>
              <li>Deployments → Redeploy (required — build-time variables)</li>
            </ol>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-sm">
          <a
            href="https://supabase.com/dashboard/project/_/settings/api"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary-500 hover:bg-primary-600 px-4 py-2 font-semibold text-white transition"
          >
            Get keys from Supabase <ExternalLink className="h-4 w-4" />
          </a>
          <button
            onClick={() => window.location.reload()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-ink-700 hover:border-ink-500 px-4 py-2 font-semibold text-ink-300 transition"
          >
            <RefreshCw className="h-4 w-4" /> Re-check after redeploying
          </button>
        </div>
      </div>
    </div>
  )
}
