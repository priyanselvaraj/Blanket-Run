# Blanket Run — Security & Compliance Report

**Audit Date:** 2026-12-19  
**Scope:** Authentication, authorization, session lifecycle, input validation, data integrity, CORS, HTTP security headers, rate limiting, and logging.

---

## Security Controls Implemented

| Control | Implementation Details | Files |
|---|---|---|
| **Password Hashing** | Per-user 16-byte random salt (`crypto.randomBytes(16)`) + `crypto.scryptSync(..., 64)` + constant-time comparison (`crypto.timingSafeEqual`). | `lib/auth-store.ts` |
| **Cryptographic Session Tokens** | HMAC-SHA256 signed session tokens (`encodedPayload.signature`) with `iat` and `exp` (12-hour TTL), verified via `crypto.timingSafeEqual`. | `lib/session.ts`, `backend/handlers/_dynamo.mjs` |
| **HttpOnly Cookies** | Sessions issued via `HttpOnly; SameSite=Lax; Path=/` cookies (`Secure` added automatically over HTTPS) alongside signed Bearer headers. | `lib/session.ts`, `app/api/auth/*` |
| **Server-Side RBAC** | Every protected mutation calls `requireRole(request, [...])`. Raw client headers (`X-Actor-Role`) are never trusted; roles are derived strictly from verified token claims. | `lib/session.ts`, `app/api/**`, `backend/handlers/_dynamo.mjs` |
| **Privilege Escalation Prevention** | Public registration (`/api/auth/register`) rejects `admin` self-assignment; only `admin` users can promote accounts via `PATCH /api/users`. | `lib/auth-store.ts`, `app/api/auth/register/route.ts`, `app/api/users/route.ts` |
| **Auth Rate Limiting** | Sliding-window rate limiting on `/api/auth/login` (20 req/min/IP) and `/api/auth/register` (15 req/min/IP), returning HTTP `429`. | `lib/rate-limit.ts`, `app/api/auth/*` |
| **HTTP Security Headers** | Global headers `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Permissions-Policy`. | `next.config.mjs` |
| **CORS Origin Allowlist** | HTTP API CORS restricts `AllowOrigins` to `http://localhost:3000`, `http://127.0.0.1:3000`, and explicit `NEXT_PUBLIC_ALLOWED_ORIGIN` (no wildcard `*`). | `infra/template.yaml`, `backend/handlers/_dynamo.mjs` |
| **PII-Safe Structured Logging** | JSON logger redacts passwords, salts, hashes, authorization headers, tokens, AWS keys, and masks email local parts. | `lib/logger.ts` |
| **Non-Leaking Error Handling** | Internal `500` errors log internally and return generic error text externally; invalid logins return `401 Unauthorized` without revealing whether an email exists. | `lib/api-response.ts`, `lib/auth-store.ts` |
| **Negative Inventory Guard** | Both DynamoDB `ConditionExpression` (`blanketsQty >= :b`) and mock store validation prevent negative hub inventory. | `lib/mock-store.ts`, `lib/dynamo-store.ts`, `backend/handlers/*` |

---

## Production Hardening Recommendations (Before Live Cloud Launch)

1. **AWS Cognito / API Gateway JWT Authorizer:** Attach an API Gateway `JwtAuthorizer` backed by your Cognito User Pool and set `REQUIRE_VERIFIED_AUTH=true` + a strong `AUTH_SECRET` (32+ chars from AWS Secrets Manager) on Lambda functions.
2. **AWS WAF:** Attach AWS WAF rate-based rules in front of API Gateway and Amplify Hosting for distributed DDoS/brute-force protection (in-memory rate limiting is single-instance only).
3. **DynamoDB Point-in-Time Recovery (PITR) & Encryption:** Enable PITR on `BlanketRunTable` before production traffic.
