#!/usr/bin/env bash
# ============================================================================
# MT Aura — deploy the send-email edge function with its secrets.
#
# Reads the Resend API key from the local, git-ignored .env.secrets file so
# the key never touches the public repository.
#
# Usage:
#   supabase login          # once
#   bash scripts/deploy_send_email.sh
# ============================================================================
set -euo pipefail
cd "$(dirname "$0")/.."

PROJECT_REF="vuucftbkkrcufkqhipfs"

if [ ! -f .env.secrets ]; then
  echo "ERROR: .env.secrets is missing."
  echo "Create it next to this project (see EMAIL_SETUP.md) with:"
  echo "  RESEND_API_KEY=re_yourkey"
  exit 1
fi

# shellcheck disable=SC1091
source .env.secrets

if [ -z "${RESEND_API_KEY:-}" ]; then
  echo "ERROR: RESEND_API_KEY is empty in .env.secrets"
  exit 1
fi

echo "→ Setting RESEND_API_KEY secret…"
supabase secrets set RESEND_API_KEY="$RESEND_API_KEY" --project-ref "$PROJECT_REF"

for var in EMAIL_FROM EMAIL_REPLY_TO STORE_EMAIL EMAIL_COPY_TO_STORE; do
  if [ -n "${!var:-}" ]; then
    echo "→ Setting $var secret…"
    supabase secrets set "$var=${!var}" --project-ref "$PROJECT_REF"
  fi
done

echo "→ Deploying send-email function…"
supabase functions deploy send-email --project-ref "$PROJECT_REF"

echo ""
echo "✅ Done. Open Email Center → Compose → “Check Resend setup” to verify."
