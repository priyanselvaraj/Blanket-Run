# Blanket Run — Winter Relief Coordination Platform

**Blanket Run** is a full-stack winter-relief coordination platform for **AWS Winter Hacks 2026** that connects volunteers, donation collection hubs, and night shelters to coordinate blanket and jacket distribution **without double-claiming bundles**.

---

## 1. Project Title
**Blanket Run** — Race-Safe Winter Blanket & Jacket Distribution Platform

## 2. Problem Statement
During winter cold waves, volunteer groups and night shelters coordinate urgent blanket and jacket pickups across city drop-off hubs using ad-hoc messaging apps and spreadsheets. Two volunteers frequently claim the same pickup simultaneously, causing duplicate trips, wasted transport, and oversold collection hub inventory.

## 3. Proposed Solution
Blanket Run replaces uncoordinated spreadsheets with a role-based dispatch platform backed by **atomic conditional transactions**:
- Every pickup claim executes an all-or-nothing transaction checking `status = OPEN` and `hubStock >= requestedQuantity`.
- Concurrent claim attempts return **`409 Conflict` (`CLAIM_CONFLICT`)**, immediately refreshing the losing tab's stock and recording a `CONFLICT_BLOCKED` audit entry.
- Coordinators manage shelters, inventory restocks, incoming donations, and mid-route request updates (`version`-locked).

## 4. Social Impact
- Prevents wasted volunteer fuel and time during time-critical winter nights.
- Ensures accurate hub inventory visibility so shelters receive promised thermal supplies on schedule.
- Provides transparent audit trails and impact metrics for civic and campus relief drives.

## 5. Key Features

### Implemented Features
- **13 Dedicated App Router Pages:** Overview & Live Dispatch (`/`), Login (`/login`), Register (`/register`), Volunteer Dashboard (`/volunteer`), Coordinator Console (`/coordinator`), Shelter Management (`/shelters`), Inventory Management (`/inventory`), Donation Management (`/donations`), Pickup Requests (`/requests`), Delivery Tracking (`/deliveries`), Activity History (`/activity`), Impact Analytics (`/analytics`), and Profile & Admin Role Management (`/profile`).
- **Atomic Race-Condition Protection:** Two-tab concurrent claims resolve cleanly with one `200 OK` (`CLAIMED`) and one `409 Conflict` (`CLAIM_CONFLICT`).
- **Claim Release & Stock Refund:** Volunteers or coordinators can release a `CLAIMED` pickup and atomically refund reserved hub inventory.
- **Distance-Aware Shelter Discovery:** Haversine distance calculation between collection hubs and registered shelters.
- **Security & RBAC:** `scrypt` password hashing, HMAC-SHA256 signed `HttpOnly` session cookies + Bearer tokens with 12h expiry, rate-limited auth endpoints, HTTP security headers, and strict server-side `VOLUNTEER` / `COORDINATOR` / `ADMIN` authorization.
- **Real Computed Impact Analytics:** Dynamically calculates collected, available, reserved, and distributed blankets/jackets, active volunteers, shelters supported, and blocked conflicts.

### Planned / Cloud-Pending Features
- Live AWS deployment of [infra/template.yaml](infra/template.yaml) (pending AWS account credentials; validated and built locally with AWS SAM CLI).
- Interactive map rendering (intentionally omitted until map provider credentials are configured).

## 6. Architecture

```mermaid
flowchart LR
  Browser[Volunteers & Coordinators] --> Next[Next.js App Router UI & API]
  Next -->|Local Dev: Mock Mode| Mock[Atomic In-Memory Store]
  Next -->|AWS Production: NEXT_PUBLIC_API_BASE| APIGW[Amazon API Gateway HTTP API]
  APIGW --> Lambdas[7 Node.js 20+ Lambda Handlers]
  Lambdas -->|TransactWriteCommand| DDB[(DynamoDB: BlanketRunTable)]
  Lambdas --> CW[Amazon CloudWatch Logs]
```

See [AWS_ARCHITECTURE.md](AWS_ARCHITECTURE.md) for the single-table DynamoDB schema, access patterns, and `TransactWriteCommand` sequence diagram.

## 7. Technology Stack
- **Frontend:** Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS v4, Lucide Icons
- **Backend & Infrastructure:** Node.js 20+, AWS SDK for JavaScript v3, AWS SAM, Next.js Route Handlers
- **Testing & Quality:** Node `node:test`, TypeScript (`tsc --noEmit`), AWS SAM CLI (`sam validate` / `sam build`), custom parallel concurrency test (`scripts/race-test.mjs`)

## 8. AWS Services
- **Amazon DynamoDB** (`BlanketRunTable` single-table design, `PAY_PER_REQUEST`, `GSI1`)
- **AWS Lambda** (7 Node.js 20+ handlers in `backend/handlers/`)
- **Amazon API Gateway** (HTTP API v2 with strict CORS allowlist)
- **AWS SAM** (`infra/template.yaml`)
- **AWS IAM** (least-privilege per-Lambda table policies)
- **Amazon CloudWatch** (structured JSON logging)
- **Optional:** AWS Cognito (`NEXT_PUBLIC_COGNITO_USER_POOL_ID`) & AWS Amplify Hosting (`amplify.yml`)

## 9. Application Views
*(No fabricated screenshots included; run locally at http://localhost:3000 to inspect all 13 pages live in **`Mock Mode · Atomic Lock (Local)`**.)*

## 10. Installation

```bash
git clone https://github.com/priyanselvaraj/Blanket-Run.git
cd Blanket-Run
npm install
```

## 11. Environment Setup
See [.env.example](.env.example). Leave `NEXT_PUBLIC_API_BASE` unset to run locally in **`Mock Mode · Atomic Lock (Local)`**.

## 12. Local Execution

```bash
npm run build
npm run start
```

- **Dashboard:** http://localhost:3000
- **Login:** http://localhost:3000/login (`rohan@blanketrun.in` / `volunteer123`, `meera@blanketrun.in` / `coordinator123`, `admin@blanketrun.in` / `admin1234`, or 1-click Demo roles)
- **Register:** http://localhost:3000/register

## 13. AWS Deployment
No live AWS deployment has been executed in this repository yet because AWS credentials are not configured locally. Complete step-by-step instructions are in [DEPLOYMENT_GUIDE.md](DEPLOYMENT_GUIDE.md).

## 14. Testing

```bash
npm run lint
npm test
npm run typecheck
npm run build
sam validate -t infra/template.yaml --region ap-south-1
node scripts/race-test.mjs
```

See [FINAL_AUDIT_REPORT.md](FINAL_AUDIT_REPORT.md), [TEST_REPORT.md](TEST_REPORT.md), [AUDIT_REPORT.md](AUDIT_REPORT.md), and [SECURITY_REPORT.md](SECURITY_REPORT.md).

## 15. Future Improvements
- Live Cognito JWKS verification and AWS WAF rate-based rules in front of API Gateway.
- Interactive shelter/hub routing map once map credentials are provisioned.
- Push/SMS notifications (Amazon SNS) when urgent cold-wave shelter requests are posted.

## 16. Contributors
- **Priya Selvaraj** (`priyanselvaraj`) — Blanket Run project author & Winter Hacks 2026 participant.

## 17. License
Built for AWS Winter Hacks 2026. Add an open-source license file (e.g., MIT) if distributing publicly.
