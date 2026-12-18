# EthioCloud EduStream

**Low-bandwidth courseware for Ethiopian learners.** Instructors upload a lecture once; a
serverless AWS pipeline turns it into a data-saving 360p video and a 64 kbps audio-only
track. Students see the data cost of every lesson before it plays, pay in birr through
Chapa or Telebirr, and stream through personal links that expire.

![EduStream landing page](docs/assets/screenshot-landing.webp)

> **Version 1.0** — complete student and instructor flows, Amazon Cognito sign-in,
> serverless media pipeline, Chapa payments, full LocalStack development stack and a
> one-command AWS deployment.

---

## Contents

- [Features](#features)
- [Screenshots](#screenshots)
- [Architecture](#architecture)
- [Tech stack](#tech-stack)
- [Repository layout](#repository-layout)
- [Run it locally](#run-it-locally)
- [Tests](#tests)
- [Deploy to AWS](#deploy-to-aws)
- [Configuration](#configuration)
- [API overview](#api-overview)
- [Designed for low bandwidth](#designed-for-low-bandwidth)
- [Security](#security)
- [Known limitations](#known-limitations)
- [Credits](#credits)

---

## Features

**Students**
- Catalog with instant search, free/paid filter and sorting.
- Every lesson as **360p video** or **audio only** (64 kbps MP3), plus PDF handouts.
- Data cost per lesson and per course shown up front (MB and MB/min).
- Connection-aware player: suggests audio when the browser reports 2G, Data Saver or < 0.8 Mbit/s.
- Resume where you stopped, playback speed (1×–2×), lesson playlist, next/previous,
  completion tracking and a "continue where you left off" dashboard.
- Pay with **Chapa** (Telebirr, CBE Birr, cards); access unlocks only after the payment is
  verified server-to-server.

**Instructors**
- Drag-and-drop upload straight to private S3 (up to 2 GB video, 50 MB PDF) with speed and
  time remaining.
- Live processing pipeline per lesson (Uploaded → Compressing → Ready) with notifications.
- Size comparison per lecture (original vs 360p vs audio) and "data saved for students".
- Edit title, description and price; publish once at least one lesson is ready.

**Accounts**
- Amazon Cognito on AWS: e-mail verification code, sign-in, silent token refresh, forgot /
  reset password, sign-out that revokes the refresh token. Roles (student / instructor) are
  Cognito groups that only the API can assign.
- Local mode for development (API-issued RS256 tokens), with the same frontend.

---

## Screenshots

| Course page | Lesson player (audio mode) |
|---|---|
| ![Course page](docs/assets/screenshot-course.webp) | ![Lesson player](docs/assets/screenshot-learn.webp) |
| **My learning** | **Sign in** |
| ![Student dashboard](docs/assets/screenshot-dashboard.webp) | ![Sign in](docs/assets/screenshot-signin.webp) |

<img src="docs/assets/screenshot-mobile.webp" alt="Landing page on a phone" width="260">

---

## Architecture

```mermaid
flowchart LR
    B["Browser<br/>Next.js static site"] -->|"REST + Bearer token"| G[API Gateway]
    G --> A["Lambda: API<br/>FastAPI + Mangum"]
    A --> D[("DynamoDB<br/>users · courses · lessons<br/>enrollments · payments")]
    A <--> C[Amazon Cognito]
    A --> K[Secrets Manager]
    A <-->|"checkout · verify · webhook"| CH["Chapa<br/>Telebirr · CBE Birr · cards"]
    B -->|"pre-signed POST"| R[("S3 raw uploads<br/>private")]
    R -->|"ObjectCreated: videos/"| P["Lambda: processor<br/>FFmpeg"]
    P --> M[("S3 processed media<br/>private")]
    P --> D
    P -.->|"failed after retries"| Q[SQS dead-letter queue]
    B -->|"pre-signed GET · expires"| M
```

1. The instructor's browser asks the API for upload permission and sends the file **directly
   to S3** with a pre-signed POST (no size-limited server in between).
2. S3 triggers the **processor Lambda**: FFmpeg produces a fast-start 360p H.264 MP4 and a
   64 kbps mono MP3, writes them to a separate bucket and marks the lesson `READY`.
3. An enrolled student requests a lesson; the API checks the enrollment and returns a
   **pre-signed GET URL** that expires (15 minutes by default). Buckets are never public.

All infrastructure is Terraform (`infra/terraform/`). The same code runs on LocalStack and
on AWS; only configuration changes.

---

## Tech stack

| Layer | Technology |
|-------|------------|
| Frontend | Next.js 16 (static export), React 19, Tailwind CSS 4, TypeScript |
| API | Python 3.12, FastAPI, Mangum (Lambda adapter), Pydantic, PyJWT |
| Media processing | AWS Lambda + FFmpeg (static build via `imageio-ffmpeg`) |
| Data | Amazon DynamoDB (on-demand) |
| Storage | Amazon S3 (raw, processed, frontend, Lambda artifacts) |
| Auth | Amazon Cognito (AWS) · API-issued RS256 JWT (local) |
| Payments | Chapa (Telebirr, CBE Birr, cards) · mock gateway for local/test |
| Infrastructure | Terraform, API Gateway (REST), SQS, Secrets Manager, CloudWatch, AWS Budgets |
| Local cloud | LocalStack (Docker) |
| Tests | pytest + moto, LocalStack integration tests, `terraform test`, TypeScript |

---

## Repository layout

```
├── backend/                 FastAPI API (runs on uvicorn locally and on Lambda)
│   ├── app/                 routers · services · repositories · security
│   ├── tests/               unit/API tests against moto (S3, DynamoDB, Cognito)
│   └── lambda_api.py        Lambda entry point
├── processor/               S3-triggered FFmpeg Lambda (360p video + 64 kbps audio)
├── frontend/                Next.js app (static export)
│   ├── src/app/             pages: landing, catalog, course, learn, dashboards, auth
│   ├── src/components/      UI kit, header, landing sections, player pieces
│   └── public/images/       compressed student photos (+ CREDITS.md)
├── infra/terraform/         all AWS resources; environments/*.tfvars; tests/
├── scripts/                 build, LocalStack deploy, AWS deploy/destroy, secrets
├── tests/integration/       end-to-end tests against the stack on LocalStack
├── docs/                    AWS deployment guide, screenshots
└── docker-compose.yml       LocalStack (pinned version)
```

---

## Run it locally

Everything runs on your machine against **LocalStack** (an AWS emulator) — no AWS account
needed.

### Prerequisites

- Docker
- Python 3.12 and [uv](https://docs.astral.sh/uv/)
- Node.js 20+ and npm
- Terraform 1.7+ and `tflocal` (`pip install terraform-local`)
- A LocalStack auth token (the free Hobby plan is enough): <https://app.localstack.cloud>
- `ffmpeg` (only for the integration tests)

### 1. Install dependencies

```bash
cd backend   && uv venv --python 3.12 && uv pip install -r requirements-dev.lock && cd ..
cd processor && uv venv --python 3.12 && uv pip install -r requirements-dev.lock && cd ..
cd frontend  && npm ci && cd ..
```

### 2. Start LocalStack

```bash
export LOCALSTACK_AUTH_TOKEN=...        # never commit it
docker compose up -d localstack
```

> **Fedora / RHEL (SELinux):** use the compose file above rather than `lstk start`. LocalStack
> runs each Lambda in its own container through the Docker socket, and the compose file sets
> `label=disable` so SELinux allows that. Without it, Lambdas fail with "Docker not available".

### 3. Deploy the stack to LocalStack

```bash
scripts/deploy_local.sh
```

This builds both Lambda packages, creates a local JWT key in `.secrets/` (git-ignored),
applies Terraform to LocalStack and writes the API URL
(`http://localhost:4566/_aws/execute-api/<id>/local`) into `frontend/.env.local`.

### 4. Run the frontend

```bash
cd frontend && npm run dev              # http://localhost:3000
```

Create a student and an instructor account in the app (local mode needs no e-mail code),
upload a lecture as the instructor, publish, and enroll as the student. Payments use a
sandbox gateway locally — no real money moves.

> LocalStack keeps nothing when it stops. After a restart (`docker start edustream-localstack`),
> run `scripts/deploy_local.sh` again; it points the frontend at the new API URL for you.

### Faster backend loop (optional)

After a deploy, you can run just the API with auto-reload against the same LocalStack data:

```bash
cd backend
AWS_ENDPOINT_URL=http://localhost:4566 S3_PUBLIC_ENDPOINT_URL=http://localhost:4566 \
AWS_ACCESS_KEY_ID=test AWS_SECRET_ACCESS_KEY=test AWS_DEFAULT_REGION=us-east-1 \
JWT_PRIVATE_KEY_PEM="$(cat ../.secrets/jwt_private.pem)" \
.venv/bin/uvicorn app.main:app --reload --port 8000
```

Set `NEXT_PUBLIC_API_URL=http://localhost:8000` in `frontend/.env.local` while you do this.
Interactive API docs are then at <http://localhost:8000/docs>.

---

## Tests

| Suite | Command | What it covers |
|-------|---------|----------------|
| Backend (91 tests) | `cd backend && .venv/bin/python -m pytest` | API, auth (local and Cognito via moto), uploads, media links, payments, security |
| Backend lint | `cd backend && .venv/bin/ruff check .` | style and security rules |
| Processor (27 tests) | `cd processor && .venv/bin/python -m pytest` | FFmpeg commands, real transcodes, handler state machine |
| Integration (13 tests) | `backend/.venv/bin/python -m pytest tests/integration -c tests/integration/pytest.ini` | the deployed LocalStack stack end to end: upload → Lambda → playback, payments, retries → dead-letter queue, expired links (~4 min) |
| Infrastructure | `cd infra/terraform && terraform init && terraform test` | Terraform plan/apply with a mocked AWS provider (no account needed) |
| Frontend | `cd frontend && npm run typecheck && npm run build` | types and the static export |

---

## Deploy to AWS

Full guide, including **which credentials to prepare**, costs and troubleshooting:
**[docs/aws-deployment.md](docs/aws-deployment.md)**.

In short:

```bash
aws sso login --profile edustream && export AWS_PROFILE=edustream
cp infra/terraform/environments/staging.tfvars.example infra/terraform/environments/staging.tfvars
scripts/deploy_aws.sh staging      # shows the plan; applies only after you type "staging"
```

The script builds the Lambdas, applies Terraform (Cognito user pool, API Gateway, Lambdas,
S3, DynamoDB, IAM, Secrets Manager, optional budget alarm), asks for the Chapa keys with
hidden input and stores them in Secrets Manager, then checks `/health`.
`scripts/destroy_aws.sh staging` removes an environment.

---

## Configuration

The API reads environment variables (12-factor); Terraform sets them on AWS.

| Variable | Purpose | Default |
|----------|---------|---------|
| `AUTH_MODE` | `local` (API-issued tokens) or `cognito` | `local` |
| `COGNITO_USER_POOL_ID`, `COGNITO_APP_CLIENT_ID` | Cognito pool and public app client | — |
| `PAYMENT_GATEWAY` | `mock` (local/test only) or `chapa` | `mock` |
| `CHAPA_SECRET_KEY_SECRET_ID`, `CHAPA_WEBHOOK_SECRET_SECRET_ID` | Secrets Manager ids of the Chapa keys | — |
| `CORS_ORIGINS` | allowed browser origins (JSON list) | `["http://localhost:3000"]` |
| `FRONTEND_URL`, `PUBLIC_API_URL` | used in payment return and callback URLs | localhost |
| `MEDIA_URL_TTL_SECONDS` | lifetime of streaming links | `900` |
| `AWS_ENDPOINT_URL`, `S3_PUBLIC_ENDPOINT_URL` | LocalStack endpoints (unset on AWS) | — |

Frontend: `NEXT_PUBLIC_API_URL` in `frontend/.env.local` (see `frontend/.env.example`).

Secrets never live in the repository: the local JWT key is generated into `.secrets/`, Chapa
keys go to AWS Secrets Manager, and AWS credentials come from your AWS CLI profile.

---

## API overview

| Area | Endpoints |
|------|-----------|
| Auth | `POST /auth/register` · `/auth/confirm` · `/auth/resend-code` · `/auth/login` · `/auth/refresh` · `/auth/logout` · `/auth/forgot-password` · `/auth/reset-password` · `GET /auth/me` |
| Catalog | `GET /courses` · `GET /courses/{id}` · `GET /courses/{id}/lessons` |
| Instructor | `POST /courses` · `PATCH /courses/{id}` · `GET /instructor/courses` · `POST /courses/{id}/lessons` (upload grant) · `POST /courses/{id}/lessons/{lesson}/complete` |
| Learning | `POST /courses/{id}/enroll` · `GET /me/enrollments` · `GET /courses/{id}/lessons/{lesson}` · `GET /courses/{id}/lessons/{lesson}/media?mode=video\|audio\|document` |
| Payments | `POST /payments/checkout` · `GET /payments/{tx_ref}` · `POST /payments/{tx_ref}/verify` · `POST /payments/webhook/{provider}` |
| Ops | `GET /health` |

---

## Designed for low bandwidth

| | |
|---|---|
| 360p video | H.264, CRF 28, capped at 600 kbps + 64 kbps audio → **at most ~5 MB per minute** |
| Audio only | 64 kbps mono MP3 → **~0.48 MB per minute** |
| 1 GB bundle | ≥ 3 hours of 360p video, or ~34 hours of audio |
| Playback | fast-start MP4 (plays before the download finishes); position resumes after a link refresh |
| Website | static HTML on S3/CDN; landing page HTML ≈ 12 KB gzipped; one self-hosted font; icons and illustrations are inline SVG/CSS |
| Photos | WebP, mostly 13–46 KB, lazy-loaded; phones get small versions and never download photos hidden on small screens |

---

## Security

- All buckets private, Block Public Access on, HTTPS-only bucket policies, server-side
  encryption; media only through expiring pre-signed URLs.
- Least-privilege IAM role per Lambda.
- Roles enforced on every request by the API (signature, issuer, client id, token use,
  expiry, role group); tokens from other Cognito app clients are rejected.
- No account enumeration: identical answers for unknown e-mails and wrong passwords.
- Uploads: declared type and size limits in the pre-signed policy; PDFs checked by magic bytes.
- Payments: the return page proves nothing — the server verifies every transaction with
  the gateway; webhooks are HMAC-verified.
- Secrets in AWS Secrets Manager, never in Terraform state, Lambda environment or Git.

---

## Known limitations

Version 1 deliberately leaves these for later:

- **Frontend hosting on AWS** (CloudFront in front of the frontend bucket) is not set up yet;
  run the frontend locally or on any static host. With static hosting, the payment return
  URL should end in `/checkout/return/` (trailing slash).
- **Tokens in `localStorage`** (short-lived; logout revokes the refresh token). httpOnly
  cookies need the site and API on one domain.
- **Learning progress** is stored per device (no progress API yet).
- **Instructor payouts and analytics** are not implemented; payments go to the platform's
  Chapa account.
- **No lesson deletion or reordering**, and course thumbnails are generated illustrations.
- **One environment per AWS account** (DynamoDB table names are fixed).
- **LocalStack free plan:** no Cognito (local auth mode is used) and it serves anonymous reads
  on private buckets (an integration test marks this as expected; enforced on real AWS).
- The AWS deployment is defined and tested offline (`terraform test`, moto) but has not yet
  been run against a real account.

---

## Credits

- Student photos: free stock photos from [Pexels](https://www.pexels.com) — photographers and
  sources in [`frontend/public/images/students/CREDITS.md`](frontend/public/images/students/CREDITS.md).
  They are decorative and do not imply that the people pictured use or endorse EduStream.
- System documentation: [`EthioCloud_Low_Bandwidth_Courseware_System_Documentation.pdf`](EthioCloud_Low_Bandwidth_Courseware_System_Documentation.pdf).
