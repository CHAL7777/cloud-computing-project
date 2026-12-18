#!/usr/bin/env bash
# Build and deploy the whole stack to LocalStack (http://localhost:4566), then point the
# frontend at it (frontend/.env.local).
# Requires: LocalStack running (docker compose up -d localstack), Terraform, tflocal, uv.
# This script never talks to real AWS: tflocal rewrites every endpoint to LocalStack.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

curl -sf http://localhost:4566/_localstack/health > /dev/null \
  || { echo "LocalStack is not running on :4566. Start it with: docker start edustream-localstack (first time: docker compose up -d localstack)"; exit 1; }

"$ROOT/scripts/build_lambdas.sh"
"$ROOT/scripts/dev_keys.sh"

cd "$ROOT/infra/terraform"
# tflocal generates this file on every run and refuses to start if an interrupted run
# left one behind.
rm -f localstack_providers_override.tf
export AWS_ACCESS_KEY_ID=test AWS_SECRET_ACCESS_KEY=test AWS_DEFAULT_REGION=us-east-1
export TF_VAR_jwt_private_key_pem="$(cat "$ROOT/.secrets/jwt_private.pem")"

tflocal init -input=false
tflocal apply -input=false -auto-approve -var-file=environments/local.tfvars
tflocal output -json > "$ROOT/build/outputs.local.json"
API_URL="$(tflocal output -raw api_base_url)"

# The API URL changes on every LocalStack restart: point the frontend at the new one.
# Only the NEXT_PUBLIC_API_URL line is replaced; anything else in .env.local is kept.
ENV_FILE="$ROOT/frontend/.env.local"
if [[ -f "$ENV_FILE" ]] && grep -q '^NEXT_PUBLIC_API_URL=' "$ENV_FILE"; then
  sed -i.bak "s|^NEXT_PUBLIC_API_URL=.*|NEXT_PUBLIC_API_URL=$API_URL|" "$ENV_FILE" && rm -f "$ENV_FILE.bak"
else
  echo "NEXT_PUBLIC_API_URL=$API_URL" >> "$ENV_FILE"
fi
echo "API: $API_URL"
echo "frontend/.env.local updated (npm run dev picks it up automatically)."
