# Blanket Run — AWS Winter Hacks 2026 Submission

## 1. Project Introduction
**Blanket Run** is a race-safe winter relief coordination platform built with Next.js (App Router), TypeScript, Tailwind CSS, Node.js 20+, AWS SAM, AWS Lambda, and Amazon DynamoDB (`BlanketRunTable`). It connects donation collection hubs, volunteers, and night shelters to deliver blankets and jackets reliably during cold waves.

## 2. Problem Being Solved
During winter relief drives, volunteer groups coordinate pickups from collection points to night shelters through informal chats and shared sheets. When multiple volunteers claim the same pickup simultaneously, bundles are double-booked, transport is wasted, and hub stock goes negative.

## 3. Why This Problem Matters
Every wasted trip during peak winter nights delays warmth reaching vulnerable people in night shelters and hospital attendant camps. Relief coordinators need real-time stock accuracy and guaranteed single-volunteer assignment without complex manual locking.

## 4. Target Users
- **Volunteers (`VOLUNTEER`):** Browse nearby open requests, claim pickups atomically, release claims if unable to complete, and mark deliveries completed.
- **Shelter Coordinators (`COORDINATOR`):** Register shelters, manage hub inventory, record incoming donations, dispatch urgent requests, edit quantities/hubs mid-route, and track analytics.
- **Administrators (`ADMIN`):** Manage user roles and review full system audit logs.

## 5. Proposed Solution
Blanket Run provides a 13-page humanitarian coordination portal featuring atomic pickup claiming, coordinator optimistic version locking, shelter & inventory management, donation tracking, computed impact analytics, and a real-time audit log.

## 6. Technical Implementation
- **Frontend:** Next.js 15 App Router + TypeScript + Tailwind CSS with `PlatformShell` sidebar navigation and dedicated dashboards.
- **Security:** `scrypt` password hashing, HMAC-SHA256 signed `HttpOnly` session cookies + Bearer tokens with expiration, server-side RBAC (`VOLUNTEER`, `COORDINATOR`, `ADMIN`), rate-limited auth endpoints, security headers, and PII-redacting structured JSON logs.
- **Honest Local Execution Disclosure:** No live AWS account or cloud deployment was used; the SAM template and Lambda handlers were validated and built locally with AWS SAM CLI (`sam validate`, `sam build`), while the live demo runs in **`Mock Mode · Atomic Lock (Local)`** mirroring the exact atomic transaction semantics.

## 7. AWS Service Integration
- **Amazon DynamoDB:** Single-table `BlanketRunTable` (`PK`, `SK`, `PAY_PER_REQUEST`, `GSI1`) storing `HUB#`, `SHELTER#`, `DONATION#`, `REQ#`, and `LOG#` entities.
- **AWS Lambda (Node.js 20+, AWS SDK v3):** 7 single-purpose handlers in `backend/handlers/` (`getState`, `upsertRequest`, `claimRequest`, `cancelClaim`, `deliverRequest`, `manageResources`, `resetState`).
- **Amazon API Gateway (HTTP API v2) & AWS SAM:** Defined in `infra/template.yaml` with least-privilege IAM policies scoped to `BlanketRunTable` and explicit CORS allowlist.
- **Amazon CloudWatch:** Structured JSON event logging.

## 8. Architecture Explanation
`POST /requests/{reqId}/claim` executes a single DynamoDB `TransactWriteCommand` that atomically transitions `REQ#<reqId>/META` (`OPEN` → `CLAIMED` with `ConditionExpression: attribute_exists(PK) AND #status = :open`), decrements `HUB#<hubId>/META` (`ConditionExpression: blanketsQty >= :b AND jacketsQty >= :j`), and appends an audit `LOG#` item. Concurrent claims fail with `TransactionCanceledException`, returning HTTP `409 Conflict` (`CLAIM_CONFLICT`) so the second tab immediately displays who claimed it and refreshes stock.

## 9. Innovation and Uniqueness
- **Database-Level Concurrency Safety:** Solves the double-claim TOCTOU race condition cleanly without heavyweight external distributed locks or queues.
- **Mid-Route Version Locking & Stock Refund:** Coordinators can adjust bundle quantities or reassign hubs mid-route with `version` checks, and releasing a claim refunds reserved stock atomically.
- **Zero-Friction Dual Mode:** Strict isolation between local open-source demo mode (`Mock Mode · Atomic Lock (Local)`) and AWS Production mode (`APP_MODE=aws`), with no silent mock fallback in production.

## 10. Social Impact
Eliminates duplicate volunteer trips, prevents over-promising scarce blankets/jackets, improves shelter visibility via distance-aware matching, and gives student/civic relief drives accountable impact metrics.

## 11. Challenges and Solutions
- **Challenge:** Client-supplied role headers (`X-Actor-Role`) allowed trivial privilege escalation.  
  **Solution:** Replaced raw header trust with server-issued HMAC-SHA256 signed `HttpOnly` cookies and Bearer tokens verified on every protected endpoint.
- **Challenge:** Keeping local mock behavior faithful to DynamoDB single-table transactions.  
  **Solution:** Built identical `TransactWriteCommand` condition checks, version locking, and `409 CLAIM_CONFLICT` payloads in both `lib/mock-store.ts` and `backend/handlers/claimRequest.mjs`.

## 12. Future Scope
- Live AWS SAM deployment with Cognito JWT Authorizer and AWS WAF rate limiting.
- Interactive shelter/hub map visualization once map API keys are provisioned.
- Cold-wave alert notifications via Amazon SNS.

---

## Three-Minute Demo Script (Using Actual Working Functionality)

- **0:00 – 0:25 | Problem Introduction:** Introduce Blanket Run and explain how volunteers double-claiming pickups on chat/sheets causes wasted winter trips and negative hub stock.
- **0:25 – 0:55 | Platform Overview:** Open `http://localhost:3000` showing the **`Mock Mode · Atomic Lock (Local)`** badge, the left sidebar navigation (13 pages), 4 Indian winter collection hubs, and the top Login/Register + 1-click **Volunteer / Coordinator / Admin** session bar.
- **0:55 – 1:35 | Volunteer & Coordinator Workflows:** Show `/shelters` (distance-aware shelter directory), `/inventory` (available vs reserved vs distributed stock), `/donations` (recording incoming bundles), and `/coordinator` (posting a request & editing quantity mid-route).
- **1:35 – 2:10 | Atomic Pickup Transaction (Two-Tab Race):** Open `http://localhost:3000` in two tabs side by side, click **Claim Pickup** on the same `OPEN` request in both tabs, confirm Tab 1 (`200 OK`, stock decremented) and Tab 2 (`409 Conflict` banner `"Blocked by atomic lock — already claimed by ..."` + `CONFLICT_BLOCKED` in Live Activity Log), then run `node scripts/race-test.mjs` in terminal showing `[200, 409]`.
- **2:10 – 2:35 | Impact Dashboard:** Open `/analytics` to show real calculated collected, available, reserved, and distributed blankets/jackets, active volunteers, shelters supported, and blocked conflicts.
- **2:35 – 3:00 | Innovation, Impact & Conclusion:** Show `infra/template.yaml` and `backend/handlers/claimRequest.mjs` (`TransactWriteCommand`), note honest local validation with AWS SAM CLI, and conclude.
