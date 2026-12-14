#!/usr/bin/env bash
# Deploy EduStream to REAL AWS. This creates billable resources in your account.
#
#   scripts/deploy_aws.sh staging        # or: production
#
# Before the first run (details: docs/aws-deployment.md):
#   1. aws sso login --profile edustream && export AWS_PROFILE=edustream
#   2. cp infra/terraform/environments/staging.tfvars.example infra/terraform/environments/staging.tfvars
#
# What it does: builds the two Lambda packages, shows the Terraform plan, and applies it
# only after you type the environment name. Then it asks for the Chapa keys if they are
# not stored yet, and checks that the API answers.
set -euo pipefail

source "$(dirname "${BASH_SOURCE[0]}")/aws_common.sh"
aws_require_env "${1:-}"
aws_require_identity
command -v uv > /dev/null || { echo "Missing tool: uv (needed to build the Lambda packages)" >&2; exit 1; }

echo "Environment : $ENV_NAME"
echo "AWS account : $ACCOUNT"
echo "Region      : $REGION"
echo "Signed in as: $CALLER"
echo

"$ROOT/scripts/build_lambdas.sh"

aws_terraform_init
PLAN="$ROOT/build/$ENV_NAME.tfplan"
trap 'rm -f "$PLAN"' EXIT

# Bucket names are global across all AWS customers: the account id makes them unique.
terraform plan -input=false -var-file="$VARS" -var "bucket_suffix=$ACCOUNT" -out "$PLAN"
echo
if ! confirm_typed "Apply this plan to AWS account $ACCOUNT ($REGION)?" "$ENV_NAME"; then
  echo "Nothing was changed."
  exit 1
fi
terraform apply -input=false "$PLAN"
terraform output -json > "$ROOT/build/outputs.$ENV_NAME.json"

if [[ "$(terraform output -json chapa_secret_names)" != "[]" ]]; then
  echo
  "$ROOT/scripts/set_chapa_secrets.sh" "$ENV_NAME" --only-missing
fi

API_URL="$(terraform output -raw api_base_url)"
echo
echo "Checking $API_URL/health ..."
if curl -fsS --max-time 30 "$API_URL/health"; then
  echo
else
  echo "The API did not answer yet. Logs: aws logs tail /aws/lambda/edustream-$ENV_NAME-api --follow" >&2
fi

cat << EOF

Deployed. Next steps:
  1. Frontend:   echo '$(terraform output -raw frontend_env)' > frontend/.env.local
                 then restart 'npm run dev' (or rebuild) so it talks to AWS.
  2. Chapa:      in the Chapa dashboard, set the webhook URL to
                 $(terraform output -raw chapa_webhook_url)
  3. Sign up in the app; Cognito e-mails a 6-digit code (check spam the first time).

State for this environment: infra/terraform/terraform.tfstate.d/$ENV_NAME/ — back it up.
EOF
