# Blanket Run — AWS Winter Hacks Submission

> **Race-safe winter relief dispatch.** Blanket Run coordinates winter blanket and jacket pickups between city collection hubs and nearby night shelters without double-claiming bundles or overselling hub inventory.

---

## Copy-Pasteable Hackathon Writeup

### Problem
During severe cold waves, volunteer groups and night shelters coordinate blanket and jacket pickups across multiple city collection hubs through chat messages and shared spreadsheets. When two volunteers click to claim the same urgent pickup at the same time, both think the bundle is available—leading to duplicate trips, wasted volunteer effort, and oversold collection hub stock.

### Solution & Architecture
**Blanket Run** is a full-stack Next.js (App Router + TypeScript + Tailwind CSS) coordination web app paired with an open-source **AWS SAM + Node.js 20+ Lambda + Amazon DynamoDB** single-table backend design:

- **Single-Table DynamoDB Schema ([infra/template.yaml](infra/template.yaml)):** `BlanketRunTable` (`PK`, `SK`, `BillingMode: PAY_PER_REQUEST`, plus `GSI1` on `GSI1PK`/`GSI1SK` for status queries) storing:
  - Collection hubs (`HUB#<hubId>/META` with `blanketsQty`, `jacketsQty`)
  - Shelter requests (`REQ#<reqId>/META` with `status`, `version`, `claimedBy`, `claimedAt`)
  - Audit logs (`LOG#<day>/TS#<iso>#<reqId>`)
- **Atomic Race-Condition Protection ([backend/handlers/claimRequest.mjs](backend/handlers/claimRequest.mjs)):** `POST /requests/{reqId}/claim` uses `TransactWriteCommand` (`TransactWriteItems`) to atomically:
  1. Transition `REQ#<reqId>/META` from `OPEN` → `CLAIMED` (`ConditionExpression: attribute_exists(PK) AND #status = :open`), setting `claimedBy`, `claimedAt`, `idempotencyKey`, and incrementing `version`.
  2. Decrement `HUB#<hubId>/META` `blanketsQty` and `jacketsQty` (`ConditionExpression: attribute_exists(PK) AND blanketsQty >= :b AND jacketsQty >= :j`).
  3. Append `LOG#<day>/TS#<iso>#<reqId>` with `type: "CLAIMED"`.
  - If `TransactionCanceledException` occurs, the handler fetches the latest `REQ` item and returns **`409 Conflict`** with `{ error: "CLAIM_CONFLICT", claimedBy, claimedAt, hubStockInsufficient }`. The UI displays `"Blocked by atomic lock — already claimed by <volunteerId>"` in the alert banner and logs `CONFLICT_BLOCKED` in the Live Activity Log.
- **Coordinator Optimistic Version Locking ([backend/handlers/upsertRequest.mjs](backend/handlers/upsertRequest.mjs)):** Shelter coordinators can post new requests and edit `blanketsNeeded`, `jacketsNeeded`, or `hubId` mid-route using conditional writes on `version` (with atomic hub inventory delta adjustments when `CLAIMED`).
- **Non-Blocking Role & Auth Flow ([lib/auth.ts](lib/auth.ts), [app/login/page.tsx](app/login/page.tsx), [app/register/page.tsx](app/register/page.tsx)):** Supports AWS Cognito (`NEXT_PUBLIC_COGNITO_USER_POOL_ID`) when configured, and instant 1-click **Demo Volunteer** / **Demo Coordinator** switching + local `/login` & `/register` accounts when unset. `GET /state` stays public; write mutations carry `Authorization`, `X-Actor-Id`, and `X-Actor-Role`.

### Honest Local Open-Source Disclosure
**No live AWS account or cloud deployment was used for this submission.** All AWS SAM templates (`infra/template.yaml`) and Node.js 20+ AWS SDK v3 Lambda handlers (`backend/handlers/*.mjs`) were validated and built locally using the open-source **AWS SAM CLI** (`sam validate` / `sam build`). The running application at `http://localhost:3000` operates transparently in **`Mock Mode · Atomic Lock (Local)`**, faithfully executing the same atomic check-and-decrement transaction semantics and verified via a two-tab browser race and `scripts/race-test.mjs`.

---

## Exact Local Verification Commands

```powershell
# 1. Run unit tests (atomic lock, stock guards, coordinator edits, auth/role checks)
npm test

# 2. Typecheck frontend & backend
npm run typecheck

# 3. Build Next.js production bundle
npm run build

# 4. Validate SAM single-table template locally (no AWS account needed)
sam validate -t infra/template.yaml --region ap-south-1

# 5. Run parallel 2-request race-condition test against localhost:3000/api
node scripts/race-test.mjs
```

---

## Under-3-Minute Demo Video Recording Checklist (`< 3:00`)

- [ ] **0:00 – 0:30 | Intro & Overview:** Open `http://localhost:3000`, highlight the **`Mock Mode · Atomic Lock (Local)`** badge, the 4 Indian winter collection hubs (`Central Metro Hub`, `Campus Student Union`, `Community Hall Sector 14`, `Old Town Drop-off`), summary stats bar, and non-blocking **Login** / **Register** + 1-click **Demo Volunteer** / **Demo Coordinator** bar.
- [ ] **0:30 – 1:30 | Two-Tab Race-Condition Demo:** Open `http://localhost:3000` in two browser tabs side by side. Click **Claim Pickup** on *Rain Basera Night Shelter #4 (ISBT)* in both tabs. Confirm Tab 1 (`Rohan Verma` → `200 OK`, hub blankets decrement `85 → 60`). Confirm Tab 2 (`Ananya Gupta` → `409 Conflict` banner `"Blocked by atomic lock — already claimed by Rohan Verma"`, `CONFLICT_BLOCKED` in Live Activity Log, and refreshed stock).
- [ ] **1:30 – 2:15 | Coordinator Mid-Route Edit & Delivery:** Switch to **Demo Coordinator**, open **Shelter / Coordinator**, post an urgent request, click **Edit Qty** on a `CLAIMED` request to update bundle count/hub mid-route (`version` conditional check), click **Mark Delivered** (`CLAIMED` → `DELIVERED`), and click **Reset Demo**.
- [ ] **2:15 – 2:50 | SAM Template, Lambda Handler & Script Proof:** Briefly show `infra/template.yaml` and `backend/handlers/claimRequest.mjs` (`TransactWriteCommand`), then run `node scripts/race-test.mjs` in terminal showing `Parallel response statuses: [ 200, 409 ]` and single stock decrement.

---

## Submission & Student Verification Reminders

- **Deadline:** Submit repo, writeup, and `< 3:00` demo video before **Sunday, Dec 20, 2026 at midnight IST**.
- **AWS Builder Center Student Verification (before or after submitting):**
  1. Go to [https://builder.aws.com](https://builder.aws.com) and sign in with your AWS Builder ID.
  2. Open your profile / student verification section and complete verification via **SheerID** with your university/college details and school email address.
