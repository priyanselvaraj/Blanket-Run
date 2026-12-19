# Blanket Run — AWS Serverless Architecture

## Overview

Blanket Run is designed around a **single-table Amazon DynamoDB** architecture powered by **Amazon API Gateway (HTTP API v2)**, **AWS Lambda (Node.js 20+)**, **AWS SDK for JavaScript v3**, **Amazon CloudWatch**, and **AWS IAM** least-privilege policies defined in [infra/template.yaml](infra/template.yaml).

```mermaid
flowchart TB
  User[Volunteers, Coordinators & Admins] --> UI[Next.js App Router Frontend]
  UI -->|Mock Mode: NEXT_PUBLIC_API_BASE unset| NextAPI[Next.js /api/* Mock Store]
  UI -->|AWS Mode: NEXT_PUBLIC_API_BASE set| APIGW[Amazon API Gateway HTTP API]

  APIGW -->|GET /state| L_State[GetStateFunction]
  APIGW -->|POST /requests & DELETE /requests/id| L_Upsert[UpsertRequestFunction]
  APIGW -->|POST /requests/id/claim| L_Claim[ClaimRequestFunction]
  APIGW -->|POST /requests/id/cancel-claim| L_Cancel[CancelClaimFunction]
  APIGW -->|POST /requests/id/deliver| L_Deliver[DeliverRequestFunction]
  APIGW -->|POST /shelters, /inventory, /donations| L_Res[ManageResourcesFunction]
  APIGW -->|POST /reset| L_Reset[ResetStateFunction]

  L_State & L_Upsert & L_Claim & L_Cancel & L_Deliver & L_Res & L_Reset --> DDB[(Amazon DynamoDB: BlanketRunTable)]
  L_State & L_Upsert & L_Claim & L_Cancel & L_Deliver & L_Res & L_Reset --> CW[Amazon CloudWatch Logs]
```

---

## Single-Table DynamoDB Design (`BlanketRunTable`)

- **Billing Mode:** `PAY_PER_REQUEST` (On-Demand)
- **Primary Key:** `PK` (String, Partition Key) + `SK` (String, Sort Key)
- **Global Secondary Index (`GSI1`):** `GSI1PK` (String, HASH) + `GSI1SK` (String, RANGE), `ProjectionType: ALL`

| Entity | `PK` Pattern | `SK` Pattern | `GSI1PK` / `GSI1SK` | Key Attributes |
|---|---|---|---|---|
| **Collection Hub** | `HUB#<hubId>` | `META` | — | `hubId`, `name`, `location`, `blanketsQty`, `jacketsQty`, `lat`, `lng`, `updatedAt` |
| **Night Shelter** | `SHELTER#<shelterId>` | `META` | — | `shelterId`, `name`, `address`, `area`, `capacity`, `notes`, `lat`, `lng`, `updatedAt` |
| **Donation** | `DONATION#<donationId>` | `META` | — | `donationId`, `hubId`, `hubName`, `donorLabel`, `itemType`, `quantity`, `recordedBy`, `createdAt` |
| **Pickup Request** | `REQ#<reqId>` | `META` | `STATUS#<status>` / `<createdAt>#<reqId>` | `reqId`, `hubId`, `shelterId`, `shelterName`, `blanketsNeeded`, `jacketsNeeded`, `status`, `claimedBy`, `claimedAt`, `deliveredAt`, `idempotencyKey`, `version` |
| **Activity Audit Log** | `LOG#<YYYY-MM-DD>` | `TS#<iso>#<reqId>#<rand>` | — | `type`, `actor`, `reqId`, `hubId`, `message`, `timestamp` |

---

## Atomic Claim Transaction Sequence (`TransactWriteCommand`)

```mermaid
sequenceDiagram
  autonumber
  participant V1 as Volunteer Tab 1
  participant V2 as Volunteer Tab 2
  participant L as ClaimRequestFunction
  participant DDB as DynamoDB (BlanketRunTable)

  par Concurrent Claim Attempts
    V1->>L: POST /requests/del-101/claim (Rohan)
    V2->>L: POST /requests/del-101/claim (Ananya)
  end
  L->>DDB: TransactWriteCommand (1: REQ OPEN->CLAIMED, 2: HUB stock >= qty, 3: PUT LOG#)
  DDB-->>L: Success (Commit 1)
  L-->>V1: 200 OK (CLAIMED)
  L->>DDB: TransactWriteCommand (1: REQ OPEN->CLAIMED, 2: HUB stock >= qty, 3: PUT LOG#)
  DDB-->>L: TransactionCanceledException (ConditionalCheckFailed)
  L->>DDB: GetCommand (Latest REQ#del-101) + PutCommand (CONFLICT_BLOCKED LOG#)
  L-->>V2: 409 Conflict { error: "CLAIM_CONFLICT", claimedBy: "Rohan" }
```

---

## IAM Least-Privilege Scoping

Every Lambda function in [infra/template.yaml](infra/template.yaml) grants permissions **only** to `BlanketRunTable` (`!GetAtt BlanketRunTable.Arn`) and only the exact DynamoDB actions needed:
- `GetStateFunction`: `dynamodb:Scan`, `dynamodb:Query`, `dynamodb:GetItem` (read-only).
- `ClaimRequestFunction` & `DeliverRequestFunction` & `CancelClaimFunction`: `dynamodb:GetItem`, `dynamodb:PutItem`, `dynamodb:UpdateItem` (no `DeleteItem`, no `Scan`).
- `UpsertRequestFunction`: `dynamodb:GetItem`, `dynamodb:PutItem`, `dynamodb:UpdateItem`, `dynamodb:DeleteItem`.
- `ManageResourcesFunction`: `dynamodb:GetItem`, `dynamodb:PutItem`, `dynamodb:UpdateItem`.

---

## Execution Mode Isolation (`lib/store.ts`)

- **Local Development (`isMockMode() === true`):** Activated when `NEXT_PUBLIC_API_BASE` is unset and `APP_MODE !== "aws"` and `NEXT_PUBLIC_USE_MOCK !== "false"`. Uses `lib/mock-store.ts` with identical atomic conditional checks.
- **AWS Production (`isMockMode() === false`):** Activated when `APP_MODE=aws`, `NEXT_PUBLIC_USE_MOCK=false`, or `NEXT_PUBLIC_API_BASE` is set. **Never falls back silently to mock data**; missing AWS credentials or unreachable DynamoDB/API Gateway raises a structured `ConfigError` (`503 AWS_CONFIG_ERROR`).
