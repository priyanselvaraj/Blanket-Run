# Blanket Run — Final Re-Audit & Winter Hacks 2026 Readiness Report

**Audit Date:** 2026-12-19  
**Repository:** `https://github.com/priyanselvaraj/Blanket-Run`  
**Reviewer Posture:** Zero-assumption source inspection, automated tests, SAM build verification, security re-audit, and live HTTP verification against `http://localhost:3000`.

---

## 1. Overall Project Status

**GREEN locally · YELLOW for live AWS cloud deployment.**  
All core humanitarian workflows, atomic race-condition locks, server-side RBAC, horizontal ownership enforcement, ESLint 9 checks (`0` errors / `0` warnings), TypeScript checks (`0` errors), unit tests (`10/10`), SAM local validation/build (`7` Lambda functions), Next.js production build, and live HTTP integration suites pass locally. Live cloud execution against an AWS account remains unverified locally because AWS credentials are not configured in this environment.

---

## 2. Repository Structure

- **Frontend & API Routes (`app/`, `components/`):** Next.js 15 App Router with 13 pages (`/`, `/login`, `/register`, `/volunteer`, `/coordinator`, `/shelters`, `/inventory`, `/donations`, `/requests`, `/deliveries`, `/activity`, `/analytics`, `/profile`) and `/api/*` endpoints wrapped in `PlatformShell` / `ModulePageShell`.
- **Core Server & Client Libraries (`lib/`):** Single-table DynamoDB store (`dynamo-store.ts`), atomic in-memory mock store (`mock-store.ts`), mode router (`store.ts`), HMAC-SHA256 sessions & RBAC (`session.ts`), `scrypt` password registry (`auth-store.ts`), Haversine distance (`geo.ts`), analytics (`analytics.ts`), sliding-window rate limiter (`rate-limit.ts`), and PII-safe logger (`logger.ts`).
- **Authoritative AWS Serverless Backend (`infra/`, `backend/handlers/`):** AWS SAM template (`infra/template.yaml`) provisioning single-table `BlanketRunTable` (`PK`, `SK`, `GSI1`), `BlanketRunHttpApi`, and 7 Node.js 20+ Lambda handlers (`getState`, `upsertRequest`, `claimRequest`, `cancelClaim`, `deliverRequest`, `manageResources`, `resetState`), plus `infra/seed.mjs`.
- **Legacy Reference Backend (`backend/src/`, `backend/template.yaml`):** Earlier 2-table TypeScript SAM scaffolding retained only for reference and verified clean via `npm --prefix backend run typecheck`.

---

## 3. Features Verified (`GREEN` / `YELLOW` / `RED`)

| Feature | Classification | Evidence |
|---|---|---|
| Responsive 13-Page Dashboard & Sidebar | **GREEN** | `PlatformShell` responsive drawer + desktop sidebar; all 13 routes returned HTTP `200` on `http://localhost:3000`. |
| Volunteer Registration & Login | **GREEN** | `scrypt` + HMAC-SHA256 signed `HttpOnly` cookie & Bearer token; `POST /api/auth/register` (`201`), `/login` (`401` on bad password), `/me`, `/logout`. |
| Coordinator Dashboard & Mid-Route Edits | **GREEN** | Version-locked `POST /api/requests`, mid-route quantity/hub edits adjusting reserved inventory, inline cancel confirmation. |
| Admin Role Management | **GREEN** | `GET`/`PATCH /api/users` strictly enforces `admin` role (`403` for volunteer); `register` blocks `admin` escalation. |
| Role-Based & Horizontal Ownership AuthZ | **GREEN** | Server-side `requireRole` + verified-claim binding prevent volunteers from spoofing `claimedBy`/`actorName` (`409`/`403` verified live). |
| Shelter Management & Distance Calculation | **GREEN** | Shelter registration/edits, `sh-*` IDs, Haversine `haversineDistanceKm` verified in tests & live HTTP suite. |
| Blanket & Jacket Inventory Control | **GREEN** | Available vs reserved vs distributed tracking + negative-stock guard (`400` verified live & unit tested). |
| Donation Management | **GREEN** | Records incoming bundles (`DONATION#`) and credits collection hub stock (`201` verified live & unit tested). |
| Pickup Requests & Atomic Claiming | **GREEN** | Parallel claims via `node scripts/race-test.mjs` verified `[200, 409]` (`CLAIM_CONFLICT`) with single stock decrement; release/refund verified (`cancel-claim`). |
| Delivery Tracking | **GREEN** | En-route `CLAIMED` → `DELIVERED` transitions, release claim with stock refund, completed log timestamps. |
| Activity Logs | **GREEN** | Records requests, claims, claim releases, conflicts blocked (`CONFLICT_BLOCKED`), shelter/inventory/donation updates, and deliveries. |
| Impact Analytics | **GREEN** | Real computed collected, available, reserved, distributed, active volunteers, shelters supported, and blocked conflicts (`lib/analytics.ts`). |
| AWS SAM & Lambda Handler Code | **YELLOW** | `sam validate` and `sam build` succeeded for all 7 handlers; Node syntax verified; live cloud invoke not run (no AWS credentials). |
| Live Cloud DynamoDB Execution | **YELLOW** | Single-table `dynamo-store.ts`, `infra/seed.mjs`, and handlers unified on `BlanketRunTable`; live AWS execution blocked by missing AWS credentials. |
| Dependency Vulnerability Audit (`npm audit`) | **RED** (Network Policy Blocked) | `npm audit --omit=dev` failed with HTTP `403 Forbidden` against `registry.npmjs.org` from local environment policy; requires running in an unrestricted network. |

---

## 4. Features Incomplete or Pending External Cloud Access

- Live cloud deployment (`sam deploy --guided -t infra/template.yaml`) and live AWS DynamoDB reads/writes (`node infra/seed.mjs` and cloud `scripts/race-test.mjs`) await AWS account credentials and user deployment approval.
- Live AWS Cognito User Pool sign-in (`NEXT_PUBLIC_COGNITO_USER_POOL_ID`) is implemented and configuration-gated (`CognitoSignInModal`), awaiting live Cognito pool values.
- Interactive geographic map rendering is intentionally omitted until map provider credentials are configured; coordinate-based Haversine distance calculation works out of the box.

---

## 5. Bugs Discovered During Re-Audit

1. **Broken ESLint Script (`npm run lint`):** `next lint` lacked an ESLint 9 config and attempted network auto-install of dev packages (failing with `E403`), plus 6 lint warnings existed (`DeleteCommand`/`UpdateCommand` unused imports in `lib/dynamo-store.ts` and unused `eslint-disable-next-line no-var` directives).
2. **Horizontal Impersonation on Delivery / Cancel Routes (`app/api/requests/[reqId]/deliver` & `cancel-claim`):** Non-privileged `volunteer` callers could supply `body.claimedBy` or `body.actorName` to act on another volunteer's claim.
3. **Lambda Auth & Coordinate Parity Gaps (`backend/handlers/`):** `claimRequest.mjs`, `deliverRequest.mjs`, and `resetState.mjs` omitted `getActorContext` / `REQUIRE_VERIFIED_AUTH` checks; `resetState.mjs` skipped restoring `shelters`/`donations`; `manageResources.mjs` dropped shelter `lat`/`lng`; `infra/template.yaml` omitted `AuthSecret` and `RequireVerifiedAuth` parameters.
4. **Incomplete `.env.example`:** Documentation referenced `APP_MODE`, `AUTH_SECRET`, `AWS_REGION`, `TABLE_NAME`, `NEXT_PUBLIC_USE_MOCK`, and `REQUIRE_VERIFIED_AUTH` which were absent from `.env.example`.
5. **Missing Confirmation on Cancel Open Request:** One-click cancel lacked an inline confirmation guard in `CoordinatorView.tsx` and `RequestsClient.tsx`.

---

## 6. Bugs Fixed

- Added ESLint 9 flat config (`eslint.config.mjs`), updated `package.json` `"lint": "eslint . --max-warnings=0"`, removed all 6 lint warnings (`0` errors, `0` warnings).
- Locked non-privileged `volunteer` callers to their verified session identity (`claims.name` / `actorCtx.actorId`) in `app/api/requests/[reqId]/deliver/route.ts`, `cancel-claim/route.ts`, `backend/handlers/claimRequest.mjs`, and `deliverRequest.mjs`.
- Added RBAC enforcement + `shelters`/`donations` restoration + structured `logLambda` logging to `resetState.mjs`, `lat`/`lng` persistence to `manageResources.mjs`, `logLambda` logging to `claimRequest.mjs`/`deliverRequest.mjs`/`upsertRequest.mjs`, and `AuthSecret` / `RequireVerifiedAuth` parameters to `infra/template.yaml`.
- Completed `.env.example` with all mode, signing, DynamoDB, and Cognito placeholders.
- Added non-blocking two-step inline confirmation (`Confirm Cancel` / `Keep`) to cancel buttons in `CoordinatorView.tsx` and `RequestsClient.tsx`.

---

## 7. Security Improvements

- Password hashing via per-user random salt + `scryptSync` + `timingSafeEqual`.
- HMAC-SHA256 signed `HttpOnly; SameSite=Lax` cookies and Bearer tokens with 12-hour `exp` verification.
- Strict server-side RBAC + horizontal volunteer claim ownership checks (even against forged JSON body fields).
- Public self-registration blocks `admin`; `/api/auth/demo` blocks (`403`) when `APP_MODE=aws` or `NEXT_PUBLIC_USE_MOCK=false`.
- Global security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`), sliding-window rate limiting on login/register (`429`), strict HTTP API CORS allowlist, and PII-redacting structured logs.

---

## 8. AWS Integration Status

- **GREEN (Local SAM & Architecture):** Single-table `BlanketRunTable` (`PK`, `SK`, `GSI1`), least-privilege IAM per-function policies, `TransactWriteCommand` atomic locks, CloudWatch structured JSON logging, and strict `mock` vs `aws` separation (`ConfigError` `503` without silent fallback).
- **YELLOW (Cloud Execution Pending Credentials):** `sam deploy`, live DynamoDB seeding, and live API Gateway verification await configured AWS credentials.

---

## 9. Test Results

- `npm run lint` (`eslint . --max-warnings=0`): **PASSED (0 errors, 0 warnings)**.
- `npm run typecheck` (`tsc --noEmit`): **PASSED (0 errors)**.
- `npm --prefix backend run typecheck`: **PASSED (0 errors)**.
- `npm test`: **PASSED (10/10 tests, 0 failures, 0 skipped, `622.14ms`)**.
- `node --check backend/handlers/*.mjs`: **PASSED (0 errors)**.
- `node scripts/race-test.mjs`: **PASSED (`Parallel response statuses: [ 200, 409 ]`, single hub stock decrement verified)**.
- Live HTTP RBAC & Workflow Integration (`http://localhost:3000`): **PASSED** (all 13 routes `200`, security headers present, `401` unauth, `403` volunteer→coordinator/admin blocked, `409`/`403` horizontal spoof blocked, coordinator shelter/donation/negative-inventory verified, admin `/api/users` verified, clean reset `4` seed logs).
- `npm audit --omit=dev`: **BLOCKED (`403 Forbidden` to `registry.npmjs.org` by local network policy)**.

---

## 10. Build Results

- `npm run build` (Next.js `15.5.31`): **PASSED** (all routes built cleanly; shared First Load JS `103 kB`, max route `128 kB`).
- `sam validate -t infra/template.yaml --region ap-south-1`: **PASSED**.
- `sam build -t infra/template.yaml`: **PASSED** (`Build Succeeded` for all 7 Lambda functions into `.aws-sam\build`).

---

## 11. Deployment Status

- **Local Server:** **Running** on `http://localhost:3000` in **`Mock Mode · Atomic Lock (Local)`**.
- **Cloud Hosting & AWS Stack:** **Not deployed** (no AWS credentials locally; push/deploy held pending user approval per project rules).

---

## 12. Remaining Blockers

1. **AWS Account Credentials:** Required to execute `sam deploy`, `node infra/seed.mjs`, and cloud-targeted `scripts/race-test.mjs`.
2. **Unrestricted npm Registry Access:** Required to run `npm audit --omit=dev` cleanly outside the local proxy policy.
3. **Explicit User Approval:** Required before pushing final re-audit commits to GitHub or deploying cloud resources.

---

## 13. Winter Hacks 2026 Readiness Evaluation

- **Official Event Alignment:** According to public Winter Hacks / Bharat Builds Tour rules hosted with AWS Builder Center, the online build window runs **December 17–20, 2026** for Indian university students aged 18+ (teams of 1–4), requiring WeMakeDevs + AWS Builder Center profiles and SheerID student verification (before or after submission).
- **Criteria Assessment:**
  - *Idea & Social Impact (Strong):* Addresses real winter relief double-dispatch and stock exhaustion across Delhi/NCR collection hubs and night shelters.
  - *Innovation & Reliability (Strong):* Uses database-level DynamoDB `TransactWriteCommand` conditional locking (`OPEN` → `CLAIMED` + hub stock decrement + audit log) paired with coordinator optimistic `version` checks and atomic claim cancellation refunds.
  - *AWS Integration (Strong locally, Cloud pending):* Honest single-table SAM architecture ready for deployment; **must clearly disclose local mock execution vs live AWS** unless deployed to your AWS account before judging.
  - *Technical Execution & UX (Strong):* 13 clean App Router views, verified RBAC/horizontal security, zero lint/type/test/build errors.
  - *3-Minute Demo Readiness (Ready):* Timestamped script in [SUBMISSION.md](SUBMISSION.md) aligns 1:1 with the working app on `http://localhost:3000`.
- **Origin Transparency:** Preserves full repository history (initial MVP + single-table AWS architecture followed by comprehensive security, workflow, lint/test, and documentation hardening on 2026-12-19) with zero rewritten Git timestamps or fabricated deployments.

---

## 14. Exact Next Actions

1. Review local changes (`git status` / `git diff`) and push to GitHub once approved:
   ```powershell
   git add -A
   git commit -m "Final re-audit: ESLint 9 pass, horizontal authZ fixes, Lambda parity, and FINAL_AUDIT_REPORT"
   git push origin main
   ```
2. Record the `< 3:00` demo video using `http://localhost:3000` (follow [SUBMISSION.md](SUBMISSION.md)) showing two-tab atomic claim racing (`200` + `409`), Coordinator mid-route edits, Shelters/Inventory/Donations/Analytics views, and `infra/template.yaml`.
3. *(If deploying to AWS)* Configure AWS credentials, run `sam build -t infra/template.yaml && sam deploy --guided -t infra/template.yaml`, seed `BlanketRunTable` (`node infra/seed.mjs`), set `NEXT_PUBLIC_API_BASE` + `APP_MODE=aws` + `AUTH_SECRET`, and run `node scripts/race-test.mjs` against your live API URL.
4. Complete SheerID student verification on AWS Builder Center and submit on WeMakeDevs before the December 20, 2026 deadline.
