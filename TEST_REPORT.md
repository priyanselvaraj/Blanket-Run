# Blanket Run — Automated Test & Verification Report

**Test Date:** 2026-12-19  
**Environment:** Local Windows (Node.js `v24.19.0`, AWS SAM CLI `1.175.0`, Next.js `15.5.31`)  
**Execution Scope:** Local Unit Tests, TypeScript Static Analysis, AWS SAM Local Validation/Build, Production Build, Concurrency Race Test, and Live HTTP RBAC Integration Suite.  
*(Note: No live AWS account credentials were present in this environment, so live cloud DynamoDB / Lambda API Gateway integration tests were not executed against AWS.)*

---

## Summary Matrix

| Check | Command | Scope | Result | Notes |
|---|---|---|---|---|
| Unit & Security Suite | `npm test` | Mock atomic store, claim cancel, shelters, inventory, donations, HMAC sessions, RBAC, mode switching | **PASSED (9/9)** | 336ms suite duration |
| TypeScript Check | `npm run typecheck` | All Next.js App Router pages, API routes, and `lib/*` | **PASSED (0 errors)** | Strict mode enabled |
| Lambda Syntax Check | `node --check backend/handlers/*.mjs` | All 7 Lambda handler modules | **PASSED (0 errors)** | Node.js 20+ ESM |
| SAM Template Validation | `sam validate -t infra/template.yaml --region ap-south-1` | Single-table DynamoDB + HTTP API + IAM | **PASSED** | Valid SAM template |
| SAM Local Build | `sam build -t infra/template.yaml` | All 7 Lambda functions (`GetState`, `UpsertRequest`, `ClaimRequest`, `DeliverRequest`, `CancelClaim`, `ManageResources`, `ResetState`) | **PASSED** | Built into `.aws-sam\build` |
| Production Build | `npm run build` | Next.js production bundle & static/dynamic route checks | **PASSED** | 34 routes compiled cleanly |
| Concurrency Race Test | `node scripts/race-test.mjs` | Authenticated parallel `POST /api/requests/{reqId}/claim` | **PASSED (`[200, 409]`)** | Verified `CLAIM_CONFLICT` & single stock decrement |
| Live HTTP Integration | `fullIntegration()` against `http://localhost:3000` | All 13 UI pages (`200`), `401` unauthenticated guard, `403` volunteer/coordinator RBAC boundaries, shelters, inventory, donations, admin `/api/users` | **PASSED** | Clean reset verified |

---

## Unit Test Breakdown (`tests/race-condition.test.ts`)

1. **Seed Data & Computed Analytics:** Verified 4 hubs, 4 shelters, 2 donations, 4 mixed-status deliveries, and computed totals (`228` blankets available, `151` jackets available).
2. **Double-Claim Blocking & Idempotency:** Verified first claim succeeds (`CLAIMED`), idempotent replay with matching `idempotencyKey` does not double-decrement stock, and second volunteer receives `409 ConflictError` (`CLAIM_CONFLICT`, `claimedBy` populated, `CONFLICT_BLOCKED` logged).
3. **Insufficient Hub Stock Guard:** Verified claiming fails with `409` (`hubStockInsufficient: true`) when remaining hub stock drops below requested quantity.
4. **Claim Release & Ownership Check:** Verified unauthorized volunteer receives `403 ForbiddenError`, while claiming volunteer or coordinator releases `CLAIMED` → `OPEN` and refunds hub stock atomically.
5. **Coordinator Mid-Route Edits & Delivery Completion:** Verified quantity adjustment on `CLAIMED` deliveries adjusts reserved stock atomically, `CLAIMED` → `DELIVERED` transitions cleanly, and `DELIVERED` / `CLAIMED` cannot be cancelled via `DELETE`.
6. **Shelters, Inventory, Donations & Distance:** Verified shelter registration/edits, Haversine distance calculation (`~4.9 km` between Central Metro Hub and Lodhi Road), negative-inventory rejection (`ValidationError`), and donation crediting hub stock.
7. **HMAC Sessions, Expiry & RBAC:** Verified HMAC-SHA256 signing/verification, tampered token rejection (`401`), expired token rejection (`401`), `volunteer` blocked from coordinator endpoints (`403`), wrong-password login rejection (`401`), self-registration `admin` blocking (`400`), and `admin` role promotion.
8. **Environment Mode Switching:** Verified `NEXT_PUBLIC_API_BASE` placeholder handling and explicit `Mock` vs `AWS` mode separation.
9. **Cognito Detection & Auth Headers:** Verified `NEXT_PUBLIC_COGNITO_USER_POOL_ID` detection and non-spoofable header emission.

---

## Cloud Integration Status

- **Local Open-Source Coverage:** 100% of unit, RBAC, build, race-condition, and SAM build checks passed locally.
- **AWS Cloud Execution:** Pending user's AWS account credentials (`sam deploy --guided`, `node infra/seed.mjs`, and `NEXT_PUBLIC_API_BASE=<api-gateway-url> node scripts/race-test.mjs`).
