#!/usr/bin/env bash
# Build and deploy the whole stack to LocalStack (http://localhost:4566).
# Requires: LocalStack running (lstk start), Terraform, tflocal, uv.
# This script never talks to real AWS: tflocal rewrites every endpoint to LocalStack.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

curl -sf http://localhost:4566/_localstack/health > /dev/null \
  || { echo "LocalStack is not running on :4566 (start it with: lstk start)"; exit 1; }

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
echo "API: $(tflocal output -raw api_base_url)"
