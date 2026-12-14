# Deploying EduStream to AWS

This guide takes the backend from LocalStack to a real AWS account: Amazon Cognito for
sign-in, S3 for media, Lambda for the API and video processing, DynamoDB for data.

```
Browser ──HTTPS──► API Gateway ──► Lambda "api" (FastAPI) ──► DynamoDB (users, courses, ...)
   │                                   │  │
   │                                   │  └──► Amazon Cognito (accounts, codes, tokens)
   │                                   └─────► Secrets Manager (Chapa keys)
   ├──pre-signed POST──► S3 raw bucket ──event──► Lambda "processor" (FFmpeg) ──► S3 processed
   └──pre-signed GET───────────────────────────────────────────────────────────── S3 processed
```

Everything is defined in `infra/terraform/`; one script deploys it.

---

## 1. Credentials and accounts to prepare

| # | What | Needed for | Where to get it | Where it goes |
|---|------|-----------|-----------------|---------------|
| 1 | **AWS account** | Everything | <https://aws.amazon.com> → Create account (card required) | — |
| 2 | **An AWS sign-in for your laptop** (IAM Identity Center user, recommended) | Running Terraform | AWS console → IAM Identity Center | `aws configure sso` → `~/.aws/config` |
| 3 | **AWS region** choice | All resources | See [Choosing a region](#choosing-a-region) | `region` in your `.tfvars` |
| 4 | **Chapa account + TEST secret key** (`CHASECK_TEST-…`) | Payments in staging | <https://dashboard.chapa.co> → Settings → API Keys | Typed into `scripts/set_chapa_secrets.sh` → Secrets Manager |
| 5 | **Chapa webhook secret** (a long random string you choose) | Verifying Chapa's payment callbacks | Chapa dashboard → Settings → Webhooks | Same script → Secrets Manager |
| 6 | **An e-mail address for cost alerts** | Budget alarm | Yours | `budget_alert_email` in `.tfvars` |
| 7 | *Later, for launch:* Chapa **LIVE** key (`CHASECK-…`) | Real payments | Chapa, after business verification | `set_chapa_secrets.sh production` |
| 8 | *Later, for launch:* a **domain** verified in Amazon SES | Sending more than 50 verification e-mails/day from your own address | AWS console → SES → Identities | `ses_email_identity_arn`, `email_from_address` |
| — | LocalStack auth token (you already have it) | Local development only | app.localstack.cloud | `LOCALSTACK_AUTH_TOKEN` env var |

**You do *not* need to create** any of these — Terraform and AWS handle them:

- Cognito user pool, app client, signing keys → created by Terraform; Cognito signs tokens.
- JWT keys → not used on AWS (only the LocalStack setup has one).
- S3 / DynamoDB access keys or database passwords → the Lambdas use IAM roles; no keys exist.

**Never** put AWS access keys, Chapa keys or passwords in the repository, a `.tfvars` file,
a `.env` file that is committed, or a chat message. The scripts read the Chapa keys with
hidden input and send them straight to AWS Secrets Manager.

---

## 2. One-time setup

### 2.1 Secure the AWS account

1. Sign in as the **root user** once: enable **MFA** (IAM → Security credentials).
2. Billing → **Billing preferences**: turn on alert e-mails.
3. Do not use the root user again for daily work.

### 2.2 Create your sign-in for the CLI (IAM Identity Center)

1. AWS console → **IAM Identity Center** → Enable (pick your region).
2. **Users** → Add user (your name and e-mail) → accept the invitation e-mail, set a password and MFA.
3. **Permission sets** → Create → predefined **AdministratorAccess** (simplest for a
   dedicated project account; Terraform creates IAM roles, so it needs broad rights).
4. **AWS accounts** → select your account → Assign users → your user + that permission set.
5. On your laptop:

   ```bash
   aws configure sso              # profile name: edustream; SSO start URL from the Identity Center page
   aws sso login --profile edustream
   export AWS_PROFILE=edustream
   aws sts get-caller-identity    # shows your account id → you are signed in
   ```

   Sessions expire after a few hours; run `aws sso login --profile edustream` again when
   a script says you are not signed in.

> Alternative without Identity Center: an IAM user with an access key
> (`aws configure --profile edustream`). It works, but long-lived keys are easier to leak;
> prefer SSO.

### 2.3 Prepare Chapa (test mode)

1. Create an account at <https://dashboard.chapa.co>; stay in **Test mode**.
2. Settings → **API Keys**: copy the **secret key** (`CHASECK_TEST-…`). Keep the tab open.
3. Think of a **webhook secret** (e.g. `openssl rand -hex 32`). You will paste it into
   Chapa after deploying, when the webhook URL exists.

### Choosing a region

Pick the region with the lowest latency from Ethiopia that offers Cognito. Measure from a
typical connection:

```bash
for r in eu-central-1 eu-south-1 me-central-1 af-south-1; do
  curl -o /dev/null -s -w "$r  %{time_connect}s\n" "https://dynamodb.$r.amazonaws.com/"
done
```

`af-south-1` (Cape Town) and `me-central-1` (UAE) are *opt-in* regions: enable them first
under Account → AWS Regions.

---

## 3. Deploy

```bash
cp infra/terraform/environments/staging.tfvars.example infra/terraform/environments/staging.tfvars
#   edit: region, budget_alert_email
scripts/deploy_aws.sh staging
```

The script:

1. refuses to run with LocalStack settings or without an AWS sign-in, and prints which
   account and region it will use;
2. builds the two Lambda packages (`build/api.zip`, `build/processor.zip`);
3. shows the Terraform plan and waits until you **type `staging`** — nothing is created before;
4. creates everything (about 3–5 minutes the first time);
5. asks for the two Chapa values (hidden input) and stores them in Secrets Manager;
6. calls `GET /health` on the new API.

Then:

1. **Frontend** → put the printed line in `frontend/.env.local`
   (`NEXT_PUBLIC_API_URL=https://….execute-api.….amazonaws.com/staging`) and restart `npm run dev`.
2. **Chapa** → Settings → Webhooks: paste the printed webhook URL and your webhook secret.
3. **AWS Budgets** e-mails `budget_alert_email` directly when a threshold is crossed; nothing to confirm.
4. Open <http://localhost:3000>, **create an account**, enter the 6-digit code from the
   e-mail (sender `no-reply@verificationemail.com`; check spam), sign in.

Re-run `scripts/deploy_aws.sh staging` after every backend change; unchanged resources
are left alone.

---

## 4. How authentication works

| Step | Browser calls | API does | Cognito does |
|------|---------------|----------|--------------|
| Sign up | `POST /auth/register` | `SignUp`, adds the user to group `STUDENT` or `INSTRUCTOR`, saves the profile in DynamoDB (key = Cognito `sub`) | Stores the password hash, e-mails a 6-digit code |
| Verify e-mail | `POST /auth/confirm` | `ConfirmSignUp` | Marks the e-mail verified |
| Sign in | `POST /auth/login` | `InitiateAuth` (USER_PASSWORD_AUTH), verifies the token, loads the profile | Checks the password, locks out brute force, issues tokens |
| Every request | `Authorization: Bearer <access token>` | Verifies RS256 signature (Cognito's public keys), issuer, `client_id`, `token_use`, expiry; role from `cognito:groups` | — |
| Stay signed in | `POST /auth/refresh` (automatic, before expiry) | `InitiateAuth` (REFRESH_TOKEN_AUTH) | New access token (60 min) |
| Sign out | `POST /auth/logout` | `RevokeToken` | Refresh token stops working |
| Forgot password | `POST /auth/forgot-password`, then `/auth/reset-password` | `ForgotPassword`, `ConfirmForgotPassword` | E-mails a code, sets the new password |

Security properties:

- **Roles cannot be self-assigned**: they are Cognito groups that only the API's IAM role
  can set (`AdminAddUserToGroup`); tokens from any other app client are rejected.
- **No account enumeration**: wrong password and unknown e-mail give the same 401;
  forgot-password and resend-code answer the same for every address.
- **Passwords**: 8+ characters with a lowercase letter and a number (Cognito policy and
  sign-up form agree). Cognito hashes them; the API never stores them.
- **Unfinished sign-ups** can be started over with the same address; confirmed accounts
  are never replaced.
- **Known trade-off**: the frontend keeps tokens in `localStorage`. Access tokens last 60
  minutes and logout revokes the refresh token, but an XSS bug could still read them.
  httpOnly cookies need the site and API on one domain (CloudFront) — a later step.

Local development (`scripts/deploy_local.sh`, LocalStack) keeps `auth_mode = "local"`:
the API issues its own tokens, no e-mail step. The same frontend handles both.

---

## 5. Costs

The stack costs nothing while idle except storage. Main cost drivers once used:

| Item | Driver | Notes |
|------|--------|-------|
| **S3 data transfer out** | Every minute a student streams | Usually the largest item for video. 360p up to ~5 MB/min, audio ≈ 0.5 MB/min |
| Lambda processor | Minutes of uploaded video × 3 GB memory | One-time per upload |
| S3 storage | Originals + 360p + audio | Originals move to cheaper Infrequent Access after 30 days |
| Cognito (Lite tier) | Monthly active users | A free allowance of active users per month applies |
| API Gateway, Lambda API, DynamoDB | Requests | Pennies at small scale |
| Secrets Manager | 2 secrets | About $0.40 per secret per month |

AWS changes its free offers; check the current **AWS Free Tier** and **pricing** pages for
your region. The `budget_alert_email` setting creates an AWS Budgets alarm (see AWS
Budgets pricing; basic cost alerts cost little or nothing) that e-mails you when the month
is forecast to pass 80% of `monthly_budget_usd`, and again when it actually passes it.

---

## 6. Operating it

```bash
# API and processor logs (live)
aws logs tail /aws/lambda/edustream-staging-api --follow
aws logs tail /aws/lambda/edustream-staging-processor --follow

# Uploads whose processing failed after retries
aws sqs receive-message --queue-url "$(jq -r .processing_failures_queue_url.value build/outputs.staging.json)"

# Replace a Chapa key (e.g. switch test → live)
scripts/set_chapa_secrets.sh staging

# Delete the whole staging environment (stops all charges; deletes all data)
scripts/destroy_aws.sh staging
```

**Terraform state** for AWS lives in `infra/terraform/terraform.tfstate.d/<environment>/`
(git-ignored). It is the only record of what exists: back it up, and before working as a
team move it to an S3 backend with locking (see the comment in `infra/terraform/versions.tf`).

**Checks you can run without AWS:**

```bash
cd backend && .venv/bin/python -m pytest          # includes Cognito flows against moto
cd infra/terraform && terraform test               # plan/apply with a mocked AWS provider
```

---

## 7. Troubleshooting

| Symptom | Cause / fix |
|---------|-------------|
| `Not signed in to AWS` | `aws sso login --profile edustream && export AWS_PROFILE=edustream` |
| `ReservedConcurrentExecutions … below its minimum value` | New accounts have a concurrency quota of 10. Keep `processor_reserved_concurrency = -1` or request a higher quota (Service Quotas → Lambda). |
| `BucketAlreadyExists` | Bucket names are global; the script adds your account id. Check `bucket_suffix` is not overridden. |
| Verification e-mail never arrives | Check spam; the built-in sender allows 50 e-mails/day per account. For more, set up SES (`ses_email_identity_arn`). |
| Browser shows a CORS error | Add the exact frontend origin (scheme + host + port) to `frontend_origins` and deploy again. |
| `502` from `/payments/checkout` | Chapa keys missing or wrong: `scripts/set_chapa_secrets.sh staging`. |
| Payment stays pending | The Chapa webhook URL/secret in the dashboard does not match; the return page still verifies with Chapa directly. |
| `This account is not fully set up` on sign-in | The user is not in a role group (registration interrupted). Add them: `aws cognito-idp admin-add-user-to-group --user-pool-id … --username <email> --group-name STUDENT` |
| `ResourceExistsException` for a secret after destroy | Production secrets keep a 7-day recovery window: `aws secretsmanager restore-secret --secret-id edustream/production/…` |
