# Blanket Run — Deployment & Operations Guide

## 1. Local Development (No AWS Account Required)

```bash
git clone https://github.com/priyanselvaraj/Blanket-Run.git
cd Blanket-Run
npm install
npm run build
npm run start
```

Open http://localhost:3000. Leave `NEXT_PUBLIC_API_BASE` unset in `.env.local` to run in **`Mock Mode · Atomic Lock (Local)`**.

---

## 2. Environment Variables (`.env.example`)

Copy `.env.example` to `.env.local` (never commit `.env.local`):

| Variable | Mode | Description |
|---|---|---|
| `NEXT_PUBLIC_API_BASE` | AWS Production | Deployed API Gateway base URL (leave empty for local mock mode) |
| `NEXT_PUBLIC_ALLOWED_ORIGIN` | AWS Production | Production frontend origin for HTTP API CORS |
| `APP_MODE` | Optional | Set `aws` to enforce strict AWS mode (disables mock fallback & `/api/auth/demo`) |
| `AUTH_SECRET` | Production | 32+ char secret for signing HMAC session tokens |
| `AWS_REGION` | AWS Production | Target AWS region (default `ap-south-1`) |
| `TABLE_NAME` | AWS Production | Single-table DynamoDB name (default `BlanketRunTable`) |
| `NEXT_PUBLIC_COGNITO_USER_POOL_ID` | Optional | Cognito User Pool ID (plus Client ID, Domain, Region) |

---

## 3. Deploying Backend to AWS (SAM + Lambda + DynamoDB)

> **Prerequisite:** Valid AWS account credentials configured via `aws configure` or environment variables.

```powershell
# 1. Validate & build SAM application
sam validate -t infra/template.yaml --region ap-south-1
sam build -t infra/template.yaml

# 2. Deploy stack (creates BlanketRunTable, HTTP API, and 7 Lambda functions)
sam deploy --guided -t infra/template.yaml --parameter-overrides AllowedOrigin="https://<your-frontend-domain>" RequireVerifiedAuth="true" AuthSecret="<your-32-plus-char-secret>"

# 3. Seed hubs, shelters, donations, requests & logs
$env:AWS_REGION="ap-south-1"
$env:TABLE_NAME="BlanketRunTable"
node infra/seed.mjs
```

---

## 4. Deploying Frontend (AWS Amplify or Vercel)

- **AWS Amplify Hosting:** Connect GitHub repository; Amplify uses [amplify.yml](amplify.yml). Add `NEXT_PUBLIC_API_BASE`, `APP_MODE=aws`, `AUTH_SECRET`, and `NEXT_PUBLIC_ALLOWED_ORIGIN` in Amplify Environment Variables.
- **Vercel:** Import repo, set the same environment variables in Project Settings, and deploy.

---

## 5. Verification & Rollback

```powershell
# Automated local test suite
npm test
npm run typecheck

# Concurrency race test against local or live API
$env:NEXT_PUBLIC_API_BASE="https://<api-id>.execute-api.ap-south-1.amazonaws.com"
node scripts/race-test.mjs
```

**Rollback Guidance:**
- **SAM Stack Rollback:** Run `sam delete --stack-name <your-stack-name>` or roll back to the previous CloudFormation change set in the AWS Console.
- **Frontend Rollback:** Re-promote the previous deployment in AWS Amplify or Vercel.
- **Data Reset (Non-Destructive to Logs):** Run `node infra/seed.mjs --reset` to restore hubs and requests while preserving `LOG#` history.
