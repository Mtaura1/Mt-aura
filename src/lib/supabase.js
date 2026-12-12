import { createClient } from '@supabase/supabase-js'

// ─────────────────────────────────────────────────────────────────────────────
// Supabase client + configuration diagnostics
//
// Vite inlines VITE_* variables at BUILD time. If they are missing, blank or
// wrapped in quotes, every Supabase request fails with "Failed to fetch" and
// the app used to show a generic "Network error". We now audit the config here
// and expose `supabaseConfig` so the app can render an explicit setup screen
// (ConfigRequired) naming exactly which variables to set — instead of failing
// silently on every page.
// ─────────────────────────────────────────────────────────────────────────────

// Strip accidental whitespace / wrapping quotes that break values pasted into
// .env files or the Vercel dashboard.
const clean = (v) =>
  (v ?? '')
    .trim()
    .replace(/^["']|["']$/g, '')
    .trim()

const rawUrl = clean(import.meta.env.VITE_SUPABASE_URL)
const rawKey = clean(import.meta.env.VITE_SUPABASE_ANON_KEY)

export function auditSupabaseConfig(url, key) {
  const issues = []
  if (!url) {
    issues.push({
      variable: 'VITE_SUPABASE_URL',
      problem: 'Missing — it was not present when the app was built.',
    })
  } else if (!/^https?:\/\//i.test(url)) {
    issues.push({
      variable: 'VITE_SUPABASE_URL',
      problem: `Must start with "https://" (received "${url.slice(0, 28)}").`,
    })
  } else if (!/\.supabase\.(co|in|net)/i.test(url)) {
    issues.push({
      variable: 'VITE_SUPABASE_URL',
      problem: 'Does not look like a Supabase project URL (expected https://<project-ref>.supabase.co).',
    })
  }
  if (!key) {
    issues.push({
      variable: 'VITE_SUPABASE_ANON_KEY',
      problem: 'Missing — it was not present when the app was built.',
    })
  } else if (key.length < 100) {
    issues.push({
      variable: 'VITE_SUPABASE_ANON_KEY',
      problem: 'Too short — paste the FULL anon/public key from Supabase → Settings → API.',
    })
  }
  return issues
}

export const supabaseConfig = {
  url: rawUrl || null,
  hasKey: Boolean(rawKey),
  keyPreview: rawKey ? `${rawKey.slice(0, 12)}…${rawKey.slice(-4)}` : null,
  issues: auditSupabaseConfig(rawUrl, rawKey),
}
supabaseConfig.ok = supabaseConfig.issues.length === 0

if (!supabaseConfig.ok && import.meta.env.DEV) {
  // Loud, actionable console output in development only.
  console.group('%cMT Aura — Supabase configuration problem', 'color:#ef4444;font-weight:bold')
  console.error('The app cannot reach Supabase because environment variables are missing or malformed:')
  supabaseConfig.issues.forEach((i) => console.error(`  • ${i.variable}: ${i.problem}`))
  console.info(
    '%cFix (local): create .env in the project root with:\n' +
      'VITE_SUPABASE_URL=https://<your-project-ref>.supabase.co\n' +
      'VITE_SUPABASE_ANON_KEY=<your-full-anon-key>\n' +
      'Then restart: npm run dev',
    'color:#22c55e'
  )
  console.info(
    '%cFix (Vercel): Project → Settings → Environment Variables → add the SAME two variables → Redeploy. ' +
      'VITE_* variables are baked in at build time — adding them without redeploying changes nothing.',
    'color:#22c55e'
  )
  console.groupEnd()
}

export const supabase = createClient(
  rawUrl || 'https://placeholder.supabase.co',
  rawKey || 'public-anon-key-placeholder',
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      storageKey: 'mt-aura-auth',
    },
    global: {
      headers: { 'x-application-name': 'mt-aura-marketplace' },
    },
  }
)

/**
 * Small helper that normalizes Supabase errors into readable messages.
 */
export function getErrorMessage(error) {
  if (!error) return 'Something went wrong. Please try again.'
  if (typeof error === 'string') return error
  if (error.message) {
    const msg = error.message
    if (
      msg.includes('Failed to fetch') ||
      msg.includes('NetworkError') ||
      msg.includes('Load failed') ||
      msg.includes('fetch failed')
    ) {
      if (!supabaseConfig.ok) {
        return (
          'Supabase is not configured in this build. Set VITE_SUPABASE_URL and ' +
          'VITE_SUPABASE_ANON_KEY (Vercel → Settings → Environment Variables, or a local .env), ' +
          'then rebuild/redeploy — the variables are read at build time.'
        )
      }
      return (
        'Network error — the app could not reach Supabase. Check your internet connection, ' +
        'and confirm the Supabase project is active (free-tier projects pause after ~1 week of ' +
        'inactivity; restore it from the Supabase dashboard).'
      )
    }
    if (msg.includes('relation') && msg.includes('does not exist')) {
      return 'Database is not set up yet. Run the provided database/schema.sql file in the Supabase SQL Editor.'
    }
    if (msg.includes('row-level security')) {
      return 'You do not have permission to perform this action.'
    }
    if (msg.includes('duplicate key')) {
      return 'This record already exists.'
    }
    if (msg.includes('Invalid login credentials')) {
      return 'Invalid email or password.'
    }
    if (msg.includes('Email not confirmed')) {
      return 'Please confirm your email address first.'
    }
    if (msg.includes('Password should be at least')) {
      return 'Password is too weak — use at least 6 characters.'
    }
    return msg
  }
  return 'Unexpected error. Please try again.'
}
