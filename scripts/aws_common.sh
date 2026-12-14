# Shared checks for the real-AWS scripts (sourced, not executed).
# Sets: ROOT, TF_DIR, ENV_NAME, VARS, REGION, ACCOUNT, CALLER

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TF_DIR="$ROOT/infra/terraform"

aws_require_env() {
  ENV_NAME="${1:-}"
  if [[ "$ENV_NAME" != "staging" && "$ENV_NAME" != "production" ]]; then
    echo "usage: $(basename "$0") <staging|production>" >&2
    exit 2
  fi
  VARS="$TF_DIR/environments/$ENV_NAME.tfvars"
  if [[ ! -f "$VARS" ]]; then
    echo "Missing $VARS" >&2
    echo "Create it from the example:  cp $VARS.example $VARS" >&2
    exit 1
  fi
  REGION="$(sed -nE 's/^[[:space:]]*region[[:space:]]*=[[:space:]]*"([^"]+)".*/\1/p' "$VARS" | head -1)"
  if [[ -z "$REGION" ]]; then
    echo "Set region = \"...\" in $VARS" >&2
    exit 1
  fi
  export AWS_REGION="$REGION"
}

aws_require_identity() {
  for tool in aws terraform; do
    command -v "$tool" > /dev/null || { echo "Missing tool: $tool" >&2; exit 1; }
  done
  # Never let LocalStack settings leak into a real deployment.
  if [[ -n "${AWS_ENDPOINT_URL:-}" ]]; then
    echo "AWS_ENDPOINT_URL is set ($AWS_ENDPOINT_URL). Unset it for real AWS." >&2
    exit 1
  fi
  if [[ "${AWS_ACCESS_KEY_ID:-}" == "test" ]]; then
    echo "LocalStack's dummy credentials are exported. Unset AWS_ACCESS_KEY_ID/AWS_SECRET_ACCESS_KEY." >&2
    exit 1
  fi
  if ! ACCOUNT="$(aws sts get-caller-identity --query Account --output text 2> /dev/null)"; then
    echo "Not signed in to AWS. Sign in first, e.g.:" >&2
    echo "  aws sso login --profile edustream && export AWS_PROFILE=edustream" >&2
    exit 1
  fi
  CALLER="$(aws sts get-caller-identity --query Arn --output text)"
}

# Terraform for real AWS runs with its own data directory and one workspace per
# environment, so it never shares providers, backend settings or state with LocalStack.
aws_terraform_init() {
  cd "$TF_DIR"
  # tflocal writes this file while it runs; after an interrupted run it stays behind and
  # would silently point plain `terraform` at LocalStack.
  if [[ -f localstack_providers_override.tf ]]; then
    rm -f localstack_providers_override.tf
    echo "Removed a leftover LocalStack provider override (tflocal regenerates it when needed)."
  fi
  export TF_DATA_DIR="$TF_DIR/.terraform-aws"
  terraform init -input=false > /dev/null
  terraform workspace select -or-create "$ENV_NAME" > /dev/null
}

confirm_typed() {
  local prompt=$1 expected=$2 answer
  read -r -p "$prompt Type '$expected' to continue: " answer
  [[ "$answer" == "$expected" ]]
}
