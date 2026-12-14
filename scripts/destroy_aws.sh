#!/usr/bin/env bash
# Delete every AWS resource of one environment: API, Lambdas, buckets (with all uploaded
# lectures), tables (with all accounts, courses and payments) and the Cognito user pool.
# Use it to stop all charges for a staging environment you no longer need.
#
#   scripts/destroy_aws.sh staging
#
# Production keeps deletion protection on its tables and user pool, so this refuses until
# you turn that off on purpose.
set -euo pipefail

source "$(dirname "${BASH_SOURCE[0]}")/aws_common.sh"
aws_require_env "${1:-}"
aws_require_identity
aws_terraform_init

echo "This permanently deletes the '$ENV_NAME' environment in account $ACCOUNT ($REGION),"
echo "including every uploaded lecture, user account, course and payment record."
if ! confirm_typed "Are you sure?" "destroy $ENV_NAME"; then
  echo "Nothing was deleted."
  exit 1
fi
# The Lambda packages are only referenced by path here; any existing build is fine.
[[ -f "$ROOT/build/api.zip" && -f "$ROOT/build/processor.zip" ]] || "$ROOT/scripts/build_lambdas.sh"
terraform destroy -input=false -auto-approve -var-file="$VARS" -var "bucket_suffix=$ACCOUNT"
echo "Done. The workspace's (now empty) state remains in terraform.tfstate.d/$ENV_NAME/."
