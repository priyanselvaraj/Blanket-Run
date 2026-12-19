# Blanket Run — Winter Relief Coordination App (AWS Winter Hacks)

**Blanket Run** helps volunteer groups and shelter coordinators dispatch winter blankets and jackets from city collection hubs to nearby night shelters **without double-claiming bundles**.

> **Hackathon Environment Note (No Live AWS Account Required):**
> No live AWS account or paid cloud deployment was used for this submission. The running app on `http://localhost:3000` operates honestly in **`Mock Mode · Atomic Lock (Local)`**, faithfully mirroring the single-table DynamoDB atomic transaction semantics, while the full AWS SAM template ([infra/template.yaml](infra/template.yaml)), AWS SDK v3 Lambda handlers ([backend/handlers/](backend/handlers/)), and repeatable seed script ([infra/seed.mjs](infra/seed.mjs)) are included and validated locally with the open-source **AWS SAM CLI**.

---

## Quick Start (Runs Out of the Box — Zero Credentials)

```bash
npm install
npm run build
npm run start
```

Open http://localhost:3000 (or run `npm run dev` for development):
- **Home Dashboard:** http://localhost:3000
- **Login Page:** http://localhost:3000/login (pre-seeded `rohan@blanketrun.in` / `volunteer123` & `meera@blanketrun.in` / `coordinator123`, plus 1-click **Demo Volunteer** / **Demo Coordinator**)
- **Register Page:** http://localhost:3000/register (create Volunteer or Shelter Coordinator accounts)

---

## Open-Source AWS SAM & Local Architecture

```text
┌──────────────────────────────────┐
│  Next.js App Router Frontend     │
│  (Volunteer & Coordinator Views) │
│  Header: Mock Mode · Atomic Lock │
│          (Local)                 │
└───────────────┬──────────────────┘
                │ HTTP (/api/* local mock OR NEXT_PUBLIC_API_BASE)
                ▼
┌──────────────────────────────────┐
│  API Routes / SAM HttpApi Spec   │
│  - GET    /state                 │
│  - POST   /requests (+ DELETE)   │
│  - POST   /requests/{reqId}/claim│
│  - POST   /requests/{reqId}/deliver
│  - POST   /reset                 │
└───────────────┬──────────────────┘
                │ TransactWriteCommand / ConditionExpression
                ▼
┌──────────────────────────────────────────────────────┐
│  AWS SAM Single-Table Design (infra/template.yaml)   │
│  Table: BlanketRunTable (PK, SK, PAY_PER_REQUEST)    │
│  GSI1 : GSI1PK, GSI1SK (status queries)              │
│  - HUB#<hubId> / META  (blanketsQty, jacketsQty)     │
│  - REQ#<reqId> / META  (status, version, claimedBy)  │
│  - LOG#<day>   / TS#<iso>#<reqId>                    │
└──────────────────────────────────────────────────────┘
```

### Lambda Handler Design ([backend/handlers/](backend/handlers/))
All handlers target **Node.js 20+** and **AWS SDK v3** (`@aws-sdk/client-dynamodb`, `@aws-sdk/lib-dynamodb`):
- **`getState.mjs` (`GET /state`):** Public endpoint scanning `BlanketRunTable` and returning `hubs`, `requests` (`OPEN`, `CLAIMED`, `DELIVERED`), and `activityLog`.
- **`upsertRequest.mjs` (`POST /requests`, `DELETE /requests/{reqId}`):** Coordinator-gated (`X-Actor-Role`) request creation and mid-route editing of `blanketsNeeded`, `jacketsNeeded`, and `hubId` using a **conditional write on `version`** (plus atomic hub stock delta adjustment if `CLAIMED`).
- **`claimRequest.mjs` (`POST /requests/{reqId}/claim`):** Uses `TransactWriteCommand` (`TransactWriteItems`) to atomically:
  1. Transition `REQ#<reqId>/META` from `OPEN` → `CLAIMED` (`ConditionExpression: attribute_exists(PK) AND #status = :open`), setting `claimedBy`, `claimedAt`, `idempotencyKey`, and incrementing `version`.
  2. Decrement `HUB#<hubId>/META` `blanketsQty` and `jacketsQty` (`ConditionExpression: attribute_exists(PK) AND blanketsQty >= :b AND jacketsQty >= :j`).
  3. Append `LOG#<day>/TS#<iso>#<reqId>` with `type: "CLAIMED"`.
  - On `TransactionCanceledException`, fetches the latest `REQ` item and returns **`409 Conflict`** with `{ error: "CLAIM_CONFLICT", claimedBy, claimedAt, hubStockInsufficient }`, surfacing `"Blocked by atomic lock — already claimed by <volunteerId>"` in the UI banner and Live Activity Log.
- **`deliverRequest.mjs` (`POST /requests/{reqId}/deliver`):** Conditional transition `CLAIMED` → `DELIVERED` requiring `claimedBy` match + `LOG#` entry.
- **`resetState.mjs` (`POST /reset`):** Restores hubs and requests while preserving `LOG#` history unless `{ wipeLogs: true }` is passed.

---

## Local Verification & Open-Source Tooling Commands (No AWS Account Needed)

```powershell
# 1. Run unit tests (atomic lock, stock guards, coordinator edits, auth/role checks)
npm test

# 2. Typecheck Next.js & Lambda code
npm run typecheck

# 3. Validate & build the AWS SAM template locally with open-source SAM CLI
sam validate -t infra/template.yaml --region ap-south-1
sam build -t infra/template.yaml

# 4. Run the parallel 2-request concurrency race test against localhost:3000
node scripts/race-test.mjs
```

### Two-Tab Manual Race-Condition Demo
1. Open http://localhost:3000 in **two browser tabs** side by side.
2. Click **Claim Pickup** on the same `OPEN` shelter request in both tabs (e.g., *Rain Basera Night Shelter #4 (ISBT)*).
3. Submit **Confirm Pickup** in Tab 1 (`200 OK`, stock decremented, `PICKUP_CLAIMED` logged).
4. Submit **Confirm Pickup** in Tab 2 (`409 Conflict`, red banner `"Blocked by atomic lock — already claimed by ..."`, `CONFLICT_BLOCKED` logged, stock refreshed).

---

## Final Submission Checklist (Deadline: Sunday, Dec 20 at Midnight IST)

### 1. Repository
- [ ] Clean git status with `.env.local`, `node_modules`, `.next`, `.aws-sam`, and `.test-dist` excluded via `.gitignore`.
- [ ] `npm test`, `npm run typecheck`, `npm run build`, and `sam validate -t infra/template.yaml --region ap-south-1` all pass cleanly.
- [ ] `node scripts/race-test.mjs` passes (`[200, 409]` + single hub stock decrement) against `http://localhost:3000/api`.
- [ ] Header badge honestly reads **`Mock Mode · Atomic Lock (Local)`** when running locally without a live AWS account.

### 2. Hackathon Writeup
- [ ] **Problem:** Winter relief teams double-claim blanket/jacket pickups and oversell hub inventory when coordinating over chat/spreadsheets.
- [ ] **Solution & AWS Architecture:** Next.js App Router + AWS SAM ([infra/template.yaml](infra/template.yaml)) single-table `BlanketRunTable` + Node.js 20 Lambda handlers ([backend/handlers/](backend/handlers/)) using `TransactWriteCommand` conditional expressions (`#status = :open` and `blanketsQty >= :b AND jacketsQty >= :j`) to return `409 CLAIM_CONFLICT`.
- [ ] **Honest Disclosure:** Explicitly note that no live AWS account was used; all cloud templates and Lambda handlers were validated/built locally with open-source AWS SAM CLI, and the live UI demo runs in `Mock Mode · Atomic Lock (Local)` mirroring the exact conditional transaction logic.

### 3. Under-3-Minute Demo Video (< 3:00)
- [ ] **0:00–0:30 (Hook & Overview):** Show http://localhost:3000, the **`Mock Mode · Atomic Lock (Local)`** badge, 4 Indian winter collection hubs, and non-blocking 1-click **Demo Volunteer** / **Demo Coordinator** + `/login` & `/register`.
- [ ] **0:30–1:30 (2-Tab Race-Condition Demo):** Open two browser tabs side by side, claim the same bundle in Tab 1 (`200`) and Tab 2 (`409` conflict banner + `CONFLICT_BLOCKED` in the Live Activity Log).
- [ ] **1:30–2:15 (Coordinator & Delivery Flow):** Switch to **Demo Coordinator**, post a request, edit quantity/hub mid-route (`version` check), mark a claimed item **Delivered**, and click **Reset Demo**.
- [ ] **2:15–2:50 (Code & SAM Architecture Proof):** Briefly show [infra/template.yaml](infra/template.yaml), [backend/handlers/claimRequest.mjs](backend/handlers/claimRequest.mjs), and run `node scripts/race-test.mjs` in terminal showing `[200, 409]`.
