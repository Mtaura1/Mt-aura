# Resend Email Setup (Email Center)

How the MT Aura Email Center sends email: browser → `send-email` Supabase Edge
Function → Resend API → customer inbox (with a BCC copy to the store inbox).

## 1. Set the Resend API key (required)

The API key lives ONLY as a Supabase secret — never in the repo (repo is public).

**Option A — Supabase Dashboard (no tools needed):**
1. Supabase Dashboard → project `vuucftbkkrcufkqhipfs`
2. **Edge Functions → Secrets → Add new secret**
3. Name: `RESEND_API_KEY` — Value: your `re_...` key from resend.com → API Keys
4. Save. (If the check button still reports the key missing, redeploy once — step 2.)

**Option B — CLI (key read from the local, git-ignored `.env.secrets`):**

```bash
npm i -g supabase   # or: npx supabase
supabase login
bash scripts/deploy_send_email.sh   # sets secrets + deploys the function
```

## 2. Deploy / redeploy the function

```bash
bash scripts/deploy_send_email.sh
# or manually:
supabase functions deploy send-email --project-ref vuucftbkkrcufkqhipfs
```

## 3. Verify the sending domain

`mtaura.store` must show **Verified** at resend.com → Domains.
The DNS records (SPF `send.mtaura.store`, DKIM `resend._domainkey`, DMARC,
bounce MX) are already live. Until Verified, Resend is in **test mode** and
only delivers to the email that owns the Resend account.

## 4. Store inbox (BCC + reply-to)

Follows **Super Admin → Settings → Support email** automatically — no secret
or redeploy needed when you change it. Optional overrides via secrets:
`EMAIL_FROM`, `EMAIL_REPLY_TO`, `STORE_EMAIL`, `EMAIL_COPY_TO_STORE`
(defaults in `supabase/functions/send-email/index.ts`).

## 5. Troubleshoot

Open **Email Center → Compose → "Check Resend setup"** — it reports the From /
reply-to / BCC config and each domain's verification status. Every failed send
shows Resend's real error message + a fix hint in the toast and the Sent tab.

| Error | Meaning | Fix |
|---|---|---|
| 403 "testing emails to your own email address" | Domain not Verified (test mode) | resend.com → Domains → Verify |
| 401 invalid API key | Key revoked/wrong team | New key at resend.com → API Keys, update the secret |
| "RESEND_API_KEY is not configured" | Secret not set / not picked up | Step 1, then redeploy |
| "Function not found" / Failed to fetch | Function not deployed (or old no-CORS build) | Step 2 |
| 422 validation error | Bad From/recipient/subject | Check the compose fields |
