# Blanket Run — Automated Test & Verification Report

**Test Date:** 2026-12-19  
**Environment:** Local Windows (Node.js `v24.19.0`, AWS SAM CLI `1.175.0`, Next.js `15.5.31`)  
**Execution Scope:** ESLint 9, TypeScript Strict Check, Unit & Security Tests, Lambda Syntax Checks, AWS SAM Validation & Build, Next.js Production Build, Parallel Concurrency Race Test, and Live HTTP Integration Suite.  
*(Note: No live AWS account credentials were configured locally, so cloud DynamoDB / API Gateway execution tests remain pending AWS credentials. `npm audit --omit=dev` was blocked with `403 Forbidden` against `registry.npmjs.org` by local network/policy restrictions.)*

---

## Summary Matrix

| Check | Command | Scope | Result | Notes |
|---|---|---|---|---|
| ESLint Check | `npm run lint` (`eslint . --max-warnings=0`) | App Router pages, API routes, components, `lib/*`, `backend/handlers/*`, `tests/*` | **PASSED (0 errors, 0 warnings)** | Migrated to ESLint 9 flat config (`eslint.config.mjs`) |
| TypeScript Strict Check | `npm run typecheck` (`tsc --noEmit`) | Next.js frontend & server libraries | **PASSED (0 errors)** | Also verified `npm --prefix backend run typecheck` (`0 errors`) |
| Unit & Security Suite | `npm test` | Atomic lock, claim release, stock guards, RBAC, HMAC tokens, horizontal ownership, AWS mode isolation | **PASSED (10/10)** | 459.07ms suite (`622.14ms` total) |
| Lambda Syntax Check | `node --check` on `backend/handlers/*.mjs` | All Lambda handler modules & helpers | **PASSED (0 errors)** | Verified after latest auth/logging updates |
| SAM Template Validation | `sam validate -t infra/template.yaml --region ap-south-1` | `BlanketRunTable`, `GSI1`, `AuthSecret`, `RequireVerifiedAuth`, HTTP API, IAM | **PASSED** | Valid SAM template |
| SAM Local Build | `sam build -t infra/template.yaml` | 7 Lambda functions (`GetState`, `UpsertRequest`, `ClaimRequest`, `DeliverRequest`, `CancelClaim`, `ManageResources`, `ResetState`) | **PASSED** | Built into `.aws-sam\build` |
| Production Build | `npm run build` | Next.js App Router pages & API routes | **PASSED** | All routes compiled cleanly (`103–128 kB` First Load JS) |
| Concurrency Race Test | `node scripts/race-test.mjs` | Parallel `POST /api/requests/{reqId}/claim` | **PASSED (`[200, 409]`)** | Verified `CLAIM_CONFLICT` & single stock decrement |
| Live HTTP Integration | Node HTTP suite against `http://localhost:3000` | All 13 routes (`200`), security headers (`DENY`/`nosniff`), `401` unauth, `403` RBAC, `409`/`403` horizontal spoof checks, shelters/donations/negative-inventory, admin `/api/users`, clean reset | **PASSED** | Left cleanly at `4` seed logs (`228` blankets / `151` jackets) |

---

## Unit Test Breakdown (`tests/race-condition.test.ts`)

1. **Seed Data & Computed Analytics:** Verified 4 hubs, 4 shelters, 2 donations, 4 mixed-status deliveries, and computed totals (`228` blankets available, `151` jackets available).
2. **Double-Claim Blocking & Idempotency:** Verified first claim succeeds (`CLAIMED`), idempotent replay avoids double-decrementing, and second volunteer gets `409 ConflictError` (`CLAIM_CONFLICT`, `CONFLICT_BLOCKED` logged).
3. **Insufficient Hub Stock Guard:** Verified claiming fails with `409` (`hubStockInsufficient: true`) when remaining stock is below demand.
4. **Claim Release & Stock Refund:** Verified unauthorized user receives `403 ForbiddenError`, while claiming volunteer or coordinator reopens pickup and refunds hub stock atomically.
5. **Coordinator Mid-Route Edits & Delivery Completion:** Verified bundle quantity changes adjust reserved inventory atomically, `CLAIMED` → `DELIVERED` transitions cleanly, and `CLAIMED` / `DELIVERED` requests reject cancellation (`ConflictError`).
6. **Shelters, Inventory, Donations & Distance:** Verified shelter CRUD, Haversine distance (`4–6 km`), negative-inventory rejection (`ValidationError`), and donation crediting hub stock.
7. **HMAC Sessions, Expiry & RBAC:** Verified HMAC-SHA256 signing/verification, tampered/expired token rejection (`401`), `volunteer` blocked from coordinator routes (`403`), wrong-password rejection (`401`), `admin` self-registration block (`400`), and admin role promotion.
8. **Environment Mode Switching:** Verified `NEXT_PUBLIC_API_BASE` placeholder handling and explicit `Mock` vs `AWS` mode separation.
9. **Cognito Detection & Auth Headers:** Verified `NEXT_PUBLIC_COGNITO_USER_POOL_ID` detection and non-spoofable header emission.
10. **Horizontal Ownership & Strict AWS Mode Isolation:** Verified non-owner volunteer cannot cancel (`ForbiddenError`) or complete (`ConflictError`) another volunteer's claim, and `APP_MODE=aws` disables mock mode and raises `ConfigError` instead of falling back silently.
