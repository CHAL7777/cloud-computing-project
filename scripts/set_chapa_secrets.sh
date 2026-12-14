#!/usr/bin/env bash
# Store the Chapa keys in AWS Secrets Manager. You type them (hidden); they go straight
# to AWS over HTTPS — never into a file, the shell history, Terraform state or Git.
#
#   scripts/set_chapa_secrets.sh staging                 # set or replace both keys
#   scripts/set_chapa_secrets.sh staging --only-missing  # used by deploy_aws.sh
#
# Where to find them: Chapa dashboard > Settings > API Keys (secret key) and
# Settings > Webhooks (the secret you choose for webhook signatures).
set -euo pipefail

source "$(dirname "${BASH_SOURCE[0]}")/aws_common.sh"
aws_require_env "${1:-}"
aws_require_identity
ONLY_MISSING="${2:-}"

store() {
  local name=$1 label=$2 id="edustream/$ENV_NAME/$1" count value
  if ! count="$(aws secretsmanager list-secret-version-ids --secret-id "$id" \
    --query 'length(Versions)' --output text 2> /dev/null)"; then
    echo "Secret $id does not exist in $REGION. Run scripts/deploy_aws.sh $ENV_NAME first." >&2
    exit 1
  fi
  if [[ "$ONLY_MISSING" == "--only-missing" && "$count" != "0" ]]; then
    echo "$label: already stored"
    return
  fi
  read -r -s -p "$label (input hidden, Enter to skip): " value
  echo
  if [[ -z "$value" ]]; then
    echo "  skipped — payments will fail until it is set"
    return
  fi
  if [[ "$name" == "chapa-secret-key" ]]; then
    if [[ "$value" != CHASECK* ]]; then
      echo "  warning: Chapa secret keys start with CHASECK"
    elif [[ "$ENV_NAME" == "staging" && "$value" != *TEST* ]]; then
      echo "  warning: this looks like a LIVE key; staging should use a CHASECK_TEST key"
    elif [[ "$ENV_NAME" == "production" && "$value" == *TEST* ]]; then
      echo "  warning: this is a TEST key; production payments will not move real money"
    fi
  fi
  # Read from stdin so the value never appears in the process list.
  printf '%s' "$value" | aws secretsmanager put-secret-value --secret-id "$id" \
    --secret-string file:///dev/stdin > /dev/null
  unset value
  echo "  stored in $id"
}

echo "Chapa keys for '$ENV_NAME' (account $ACCOUNT, $REGION)"
store chapa-secret-key "Chapa secret key"
store chapa-webhook-secret "Chapa webhook secret"
echo "The API reads these when a new Lambda instance starts. After replacing a key that was"
echo "already in use, run scripts/deploy_aws.sh $ENV_NAME again or wait for instances to recycle."
