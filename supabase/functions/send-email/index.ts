// ============================================================================
// MT Aura — send-email edge function (Resend)
// ----------------------------------------------------------------------------
// Sends an email through the Resend API using the RESEND_API_KEY project
// secret. Only admins and super admins may call it; every send is written to
// public.email_log so the console keeps a full record of what was sent.
//
// CORS: the console calls this from the browser, so OPTIONS preflight and
// Access-Control-* headers are handled here — without them every request
// fails client-side with "Failed to fetch".
//
// Required secrets (Supabase → Project Settings → Edge Functions → Secrets):
//   RESEND_API_KEY   re_...            (the key you already created in Resend)
// Optional secrets (sensible defaults shown):
//   EMAIL_FROM          "MT Aura <noreply@mtaura.store>"
//   EMAIL_REPLY_TO      ""
//   EMAIL_COPY_TO_STORE "true"  — BCC the store on every email so you also
//                                 receive the full details in your inbox
//   STORE_EMAIL         ""
//
// The store inbox (reply-to + BCC copy) is resolved in this order:
//   1. EMAIL_REPLY_TO / STORE_EMAIL secrets (when explicitly set)
//   2. platform_settings.support_email — change it in Super Admin → Settings,
//      no redeploy needed
//   3. fallback "mtaurastore@gmail.com"
//
// Deploy:
//   supabase functions deploy send-email --project-ref vuucftbkkrcufkqhipfs
// ============================================================================

import { createClient } from 'jsr:@supabase/supabase-js@2'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!

const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY') || ''
const FROM_EMAIL = Deno.env.get('EMAIL_FROM') || 'MT Aura <noreply@mtaura.store>'
const EMAIL_REPLY_TO_ENV = Deno.env.get('EMAIL_REPLY_TO') || ''
const STORE_EMAIL_ENV = Deno.env.get('STORE_EMAIL') || ''
const DEFAULT_STORE_EMAIL = 'mtaurastore@gmail.com'
const COPY_TO_STORE = (Deno.env.get('EMAIL_COPY_TO_STORE') || 'true') !== 'false'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Connection': 'keep-alive', ...corsHeaders },
  })

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/**
 * Resend accepts recipients as plain strings only — the display name must go
 * inline as "Name <email@example.com>". The { email, name } object shape
 * (Nodemailer-style) is rejected with "The `to` field must be a `string`."
 */
function formatResendAddress(email: string, name: string): string {
  const cleanName = String(name || '')
    .replace(/["<>\\,:;]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  return cleanName ? `${cleanName} <${email}>` : email
}

/**
 * Friendly next-step hints for the most common Resend failures. Returned to
 * the console alongside the raw error so admins can self-diagnose.
 */
function hintForStatus(status: number, message: string): string | null {
  const m = (message || '').toLowerCase()
  if (status === 401) {
    return (
      'Resend rejected the API key (401 invalid/revoked). Create a fresh "Sending access" key at resend.com → API Keys ' +
      '(same team as the mtaura.store domain), update the RESEND_API_KEY secret in Supabase → Edge Functions → Secrets, and try again.'
    )
  }
  if (m.includes('testing emails to your own email address') || m.includes('resend.dev')) {
    return (
      'This is Resend TEST MODE: the sending domain is not verified yet, so Resend only delivers to the email that owns the ' +
      'Resend account (Gmail recipients are rejected). Fix: resend.com → Domains → mtaura.store must show "Verified". ' +
      'The DNS records are already live — click Verify / refresh; it usually flips within minutes. No Gmail needs to be attached to Resend.'
    )
  }
  if (status === 403 || m.includes('domain not found')) {
    return (
      'Resend could not find/allow the sending domain. Open resend.com → Domains, make sure mtaura.store is added there and ' +
      'shows "Verified", and that the API key belongs to the same team.'
    )
  }
  if (status === 422) {
    return 'Resend rejected the payload (validation_error). Check the From address, recipient and subject formatting.'
  }
  if (status === 429) {
    return 'Resend rate limit reached — wait a minute and try again.'
  }
  return null
}

/** Plain text → simple responsive HTML email body. */
function textToHtml(text: string, subject: string, replyTo: string) {
  const escape = (s: string) =>
    s
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
  const paragraphs = String(text || '')
    .split(/\n{2,}/)
    .map((p) => `<p style="margin:0 0 14px 0;white-space:pre-line;">${escape(p)}</p>`)
    .join('')
  return `<!DOCTYPE html>
<html>
  <body style="margin:0;padding:0;background:#f6f6f7;font-family:Arial,Helvetica,sans-serif;color:#1f2430;">
    <div style="max-width:560px;margin:0 auto;padding:24px 16px;">
      <div style="background:#ffffff;border-radius:14px;padding:28px 26px;border:1px solid #e8e8ee;">
        <p style="margin:0 0 4px 0;font-size:18px;font-weight:bold;color:#111318;">${escape(subject)}</p>
        <div style="height:3px;width:48px;background:#f97316;border-radius:2px;margin:12px 0 20px 0;"></div>
        ${paragraphs}
        <p style="margin:24px 0 0 0;font-size:12px;color:#8a8f9c;border-top:1px solid #eee;padding-top:14px;">
          MT Aura · Lahore, Punjab, Pakistan · <a href="mailto:${replyTo}" style="color:#f97316;text-decoration:none;">${replyTo}</a>
        </p>
      </div>
    </div>
  </body>
</html>`
}

Deno.serve(async (req) => {
  // ── CORS preflight — must be answered before any real request ─────────────
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders })

  // ── Method & config guards ────────────────────────────────────────────────
  if (req.method !== 'POST') return json(405, { ok: false, error: 'Method not allowed' })
  if (!RESEND_API_KEY) {
    return json(500, {
      ok: false,
      error: 'RESEND_API_KEY is not configured. Add it in Supabase → Edge Functions → Secrets, then redeploy.',
    })
  }

  // ── Auth: the caller must be a signed-in admin or super admin ────────────
  const authHeader = req.headers.get('Authorization') || ''
  if (!authHeader.startsWith('Bearer ')) return json(401, { ok: false, error: 'Missing authorization' })

  const userClient = createClient(SUPABASE_URL, ANON_KEY, {
    global: { headers: { Authorization: authHeader } },
  })
  const { data: userData, error: userError } = await userClient.auth.getUser()
  if (userError || !userData?.user) return json(401, { ok: false, error: 'Invalid or expired session' })

  const serviceClient = createClient(SUPABASE_URL, SERVICE_ROLE_KEY)
  const { data: profile } = await serviceClient
    .from('profiles')
    .select('id, role, full_name, email')
    .eq('id', userData.user.id)
    .single()

  if (!profile || !['admin', 'super_admin'].includes(profile.role)) {
    return json(403, { ok: false, error: 'Only admins and super admins can send email' })
  }

  // ── Resolve the store inbox (reply-to + BCC copy) ─────────────────────────
  // Priority: explicit secrets → Super Admin → Settings support_email → default.
  const { data: supportSetting } = await serviceClient
    .from('platform_settings')
    .select('value')
    .eq('key', 'support_email')
    .maybeSingle()
  const rawSetting = supportSetting?.value
  const settingEmail = String(
    (rawSetting && typeof rawSetting === 'object' ? rawSetting.value : rawSetting) || ''
  ).trim()
  const settingEmailSafe = EMAIL_RE.test(settingEmail) ? settingEmail : ''
  const replyTo = EMAIL_REPLY_TO_ENV || settingEmailSafe || DEFAULT_STORE_EMAIL
  const storeBcc = STORE_EMAIL_ENV || settingEmailSafe || replyTo

  // ── Payload ───────────────────────────────────────────────────────────────
  let payload: Record<string, unknown>
  try {
    payload = await req.json()
  } catch {
    return json(400, { ok: false, error: 'Invalid JSON body' })
  }

  const to = String(payload.to || '').trim()
  const toName = String(payload.toName || '').trim()
  const subject = String(payload.subject || '').trim()
  const text = String(payload.text || payload.body || '').trim()
  const templateKey = payload.templateKey ? String(payload.templateKey) : null
  const templateTitle = payload.templateTitle ? String(payload.templateTitle) : null
  const html = payload.html ? String(payload.html) : textToHtml(text, subject, replyTo)

  // ── Setup check: report config + domain verification status ─────────────
  // Called by the "Check Resend setup" button in the Email Center so admins
  // can see exactly why sending fails without reading function logs.
  if (payload.check === true) {
    const domainsRes = await fetch('https://api.resend.com/domains', {
      headers: { Authorization: `Bearer ${RESEND_API_KEY}` },
    })
    const domainsData = await domainsRes.json().catch(() => ({}))
    if (!domainsRes.ok) {
      const message = domainsData?.message || domainsData?.error?.message || `Resend responded ${domainsRes.status}`
      return json(domainsRes.status === 401 ? 401 : 502, {
        ok: false,
        error: message,
        hint: hintForStatus(domainsRes.status, message),
      })
    }
    const domains: Array<Record<string, unknown>> = Array.isArray(domainsData?.data) ? domainsData.data : []
    const fromMatch = FROM_EMAIL.match(/<([^>]+)>/)
    const fromAddress = (fromMatch ? fromMatch[1] : FROM_EMAIL).trim()
    const domainName = fromAddress.split('@')[1] || ''
    const fromDomain = domains.find((d) => String(d.name || '').toLowerCase() === domainName.toLowerCase())
    return json(200, {
      ok: true,
      check: {
        from: FROM_EMAIL,
        fromDomain: domainName,
        fromDomainAdded: Boolean(fromDomain),
        fromDomainStatus: fromDomain ? String(fromDomain.status) : null,
        replyTo,
        bccStore: COPY_TO_STORE && storeBcc ? storeBcc : null,
        domains: domains.map((d) => ({ name: d.name, status: d.status })),
      },
    })
  }

  if (!EMAIL_RE.test(to)) return json(400, { ok: false, error: 'A valid recipient email is required' })
  if (!subject) return json(400, { ok: false, error: 'Subject is required' })
  if (!text && !payload.html) return json(400, { ok: false, error: 'Email body is required' })

  // ── Send through Resend ───────────────────────────────────────────────────
  const emailPayload: Record<string, unknown> = {
    from: FROM_EMAIL,
    to: [toName ? formatResendAddress(to, toName) : to],
    subject,
    html,
    text,
    reply_to: replyTo,
  }
  if (COPY_TO_STORE && storeBcc) emailPayload.bcc = [storeBcc]

  let status = 'sent'
  let errorMessage: string | null = null
  let hint: string | null = null
  let resendId: string | null = null

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(emailPayload),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) {
      status = 'failed'
      errorMessage = data?.message || data?.error?.message || `Resend responded ${res.status}`
      hint = hintForStatus(res.status, errorMessage)
    } else {
      resendId = data?.id || null
    }
  } catch (err) {
    status = 'failed'
    errorMessage = `Network error calling Resend: ${err instanceof Error ? err.message : String(err)}`
  }

  // ── Log the attempt (service role bypasses RLS) ───────────────────────────
  await serviceClient.from('email_log').insert({
    recipient_email: to,
    recipient_name: toName || null,
    subject,
    body: text,
    template_key: templateKey,
    template_title: templateTitle,
    status,
    error: status === 'failed'
      ? [errorMessage, hint].filter(Boolean).join(' — ')
      : resendId
        ? `resend_id:${resendId}`
        : null,
    sent_by: profile.id,
    sender_email: profile.email || null,
  })

  if (status === 'failed') return json(502, { ok: false, error: errorMessage, hint })
  return json(200, { ok: true, id: resendId, status })
})
